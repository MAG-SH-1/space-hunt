import {localeMessage} from '../locales/server.mjs';
// Касса билетов: SignRequest → проверка tx на testnet → допуск.
// Возврат и выплата — Payment с пула (тот же интерфейс, что позже заменит хук).
import { buildTicketPayload, buildPoolPayment, destinationTag, huntMemo } from './memo.mjs';
import { verifyTicketTx, fetchTx } from './verify.mjs';
import { payoutPlan } from './policy.mjs';
import { createXumm } from './xumm.mjs';
import { submitPoolPayment, auditPayment } from './submit.mjs';
import { ticketConfig } from './config.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import{randomUUID}from'node:crypto';
import { createPayoutQueue } from './payout-queue.mjs';
import {durableJson} from './durable-json.mjs';
import{createTicketSeats}from'./ticket-seats.mjs';
import{createRefundWorker,knownUnbroadcast}from'./refund-worker.mjs';
import{refundProof}from'./refund-proof.mjs';
import{createPoolAccounting,ledgerRecord}from'./pool-accounting.mjs';
import { fetchAccountTxs, fetchAccountBalance } from './history.mjs';
import { createReceiptReview } from './receipt-review.mjs';
// t1274u: Xaman may rewrite LastLedgerSequence (seen: signing ledger + 143) although the docs say it is passed through.
// A signed invoice is therefore accepted when it validates within [minLedger, maxLedger + LLS_SLACK]; the Xaman txid / tag
// still bind it to the invoice. MANUAL_GRACE: a payment the player builds by hand (same address, exact amount) is matched to
// their latest request for this long after that request's window.
export const LLS_SLACK = 300, MANUAL_GRACE = 1200;

export function createTicketDesk({
  cfg,
  xumm,
  fetchTx: fetchTxImpl,
  submit,
  log = () => {},
  pollMs = 2000,
  expireMs = 120000,
  auditFile = null,
  payoutQueue = null,
  checkPaid: checkPaidImpl = null,
  strictPayer = false,   // live: выплата только аккаунту, который оплатил билет (запись byTx)
  // баланс пула с леджера (drops, BigInt|строка). null — без проверки (тесты). Пул ВСЕГДА с леджера: выплата ≤ баланс − резерв.
  poolBalance = null,
  reserveDrops = 10_000_000n,
  seats = null, refundCheck = null, accounting = null,
  pendingFile = null,   // t975u: uuid→session на диск — после рестарта serve ticket-poll всё ещё находит оплату
  review = null, staff = [],   // t1274u: unmatched incoming payments → crew review list (never auto-refunded)
} = {}) {
  if (!cfg) throw new Error('ticket cfg');
  const byTx = new Map();
  const byUuid = new Map(),byIntent=new Map(),recentProofs=new Map();let recoveryCursor=0,pollCursor=0;
  const inflight = new Set();
  const queue = payoutQueue || createPayoutQueue(null);
  let flushTimer = null;
  const checkPaid = checkPaidImpl || defaultCheckPaid;
  const pendPath = pendingFile || null;let poolTail=Promise.resolve(),receiptHandler=null,prepareRecovery=null,ravenChecker=null,unmatchedHandler=null;const staffSet=new Set(staff||[]);const refundListeners=new Set();
  function savePending() {
    if (!pendPath) return;
    try {
      mkdirSync(dirname(pendPath), { recursive: true });
      const rows = [];
      for (const [uuid, p] of byUuid) {
        if (p.done && !p.rec&&(!accounting||!p.maxLedger||(accounting.quote().checkpointLedger||0)>p.maxLedger+MANUAL_GRACE)) continue;
        rows.push({
          uuid, address: p.address, session: p.session, kind: p.kind, drops: p.drops,
          open: !!p.open, owner: p.owner || null, done: !!p.done,
          seatRound:p.seatRound||null,paySession:p.paySession||null,rec:seats&&p.rec?{...p.rec}:null,minLedger:p.minLedger||null,maxLedger:p.maxLedger||null,deadline:p.deadline||null,state:p.state||null,
          tx: p.rec && p.rec.tx || null, at: p.at || Date.now(),
        });
      }
      if(seats)durableJson(pendPath,{v:2,rows,intents:[...byIntent.values()],recoveryCursor,pollCursor});else writeFileSync(pendPath, JSON.stringify({ v: 1, rows }, null, 0));
    } catch (e) { if(seats)throw e;log('[xahau] pending save: ' + (e && e.message)); }
  }
  function loadPending() {
    if (!pendPath) return;
    try {
      const j = JSON.parse(readFileSync(pendPath, 'utf8'));recoveryCursor=Number(j.recoveryCursor)||0;pollCursor=Number(j.pollCursor)||0;
      let draftCount=0;if(seats&&j.intents){if(!Array.isArray(j.intents))throw Error('Invalid invoice intents');for(const it of j.intents){if(!it?.id||!it.seatRound)throw Error('Invalid invoice intent');if(accounting&&it.state==='draft'){draftCount++;continue;}byIntent.set(it.id,it);}}
      for (const r of j.rows || []) {
        if (!r || !r.uuid || byUuid.has(r.uuid)) continue;
        const pending = {
          address: r.address, session: r.session, kind: r.kind || 'ticket', drops: r.drops || cfg.ticketDrops,
          seatRound:r.seatRound||null,paySession:r.paySession||null,minLedger:r.minLedger||null,maxLedger:r.maxLedger||null,deadline:r.deadline||null,state:r.state||null,
          done: !!r.done, open: !!r.open, owner: r.owner || null, isRaven: null, at: r.at || Date.now(),
        };
        if (r.tx) {
          const rec = {
            tx: r.tx, address: r.open ? null : r.address, payer: r.address, session: r.session,
            kind: pending.kind, drops: pending.drops, xah: cfg.price, admitted: false, uuid: r.uuid,
            stub: false, owner: r.owner, open: !!r.open,
          };
          // address for open filled on next pull from ledger; keep stub for remember
          pending.rec = seats&&r.seatRound&&r.rec?{...r.rec}:rec; pending.done = true; byTx.set(r.tx, pending.rec);
        }
        byUuid.set(r.uuid, pending);
      }
      if (byUuid.size) log('[xahau] pending tickets restored: ' + byUuid.size);if(draftCount){log('[invoice recovery] discarded local-only pre-provider drafts: '+draftCount);savePending();}
    } catch (e) {
      if(seats&&e?.code!=='ENOENT')throw e;
      if (e && e.code !== 'ENOENT') log('[xahau] pending load: ' + (e && e.message));
    }
  }
  loadPending();
  if(seats&&!seats.initialized&&(byIntent.size||[...byUuid.values()].some(p=>p.seatRound)||queue.all().some(it=>it.kind==='refund')))throw Error('Missing seat journal with existing financial history; recovery required');

  if(accounting&&!accounting.quote().known&&([...byIntent.values()].some(p=>p.state!=='draft')||[...byUuid.values()].some(p=>p.seatRound)||queue.all().some(it=>it.kind==='refund')))throw Error('Missing accounting anchor with enrolled history; explicit recovery required');

  // уже в леджере? (прошлая попытка с неизвестным исходом или рестарт посреди отправки)
  async function defaultCheckPaid(it) {
    if (!cfg.rpc || !fetchTxImpl) return null;
    for (const h of it.txids || []) {
      let raw = null;
      try { raw = await fetchTxImpl(h); } catch (e) { if (e && e.code !== 'txnNotFound') throw e; }
      const tx = raw && (raw.tx_json || raw);
      const code = raw && raw.meta && raw.meta.TransactionResult;
      if (raw && raw.validated && code === 'tesSUCCESS' && tx.Destination === it.address) return h;
    }
    const { rows } = await fetchAccountTxs(cfg.rpc, it.address, { maxPages: 3 });
    for (const row of rows || []) {
      const tx = (row && (row.tx_json || row.tx)) || row || {};
      const meta = (row && (row.meta || row.metaData)) || {};
      if (tx.TransactionType !== 'Payment' || tx.Account !== cfg.pool || tx.Destination !== it.address) continue;
      if (meta.TransactionResult !== 'tesSUCCESS' || row.validated === false) continue;
      // без мемо: выплату сессии узнаём по DestinationTag(payout, сессия, адрес); старые tx — по legacy-мемо
      if (tx.DestinationTag != null && Number(tx.DestinationTag) === destinationTag('payout', it.session, it.address)) return tx.hash || row.hash || 'ledger';
      const m = huntMemo(tx.Memos);
      if (m && m.kind === 'payout' && m.session === it.session && m.address === it.address) return tx.hash || row.hash || 'ledger';
    }
    return null;
  }

  async function payOne(row, session, { quiet = false } = {}) {
    const it = queue.add({ session, address: row.address, balance: row.balance, drops: row.drops, prepared:!!accounting });
    if (it.status === 'done') return { ...row, ok: false, why: 'already', txid: it.txid };
    if (it.status === 'unfunded' || it.status === 'failed' || it.status === 'cancelled') return { ...row, ok: false, why: it.status };
    if (inflight.has(it.id)) return { ...row, ok: false, why: 'inflight' };
    inflight.add(it.id);
    try {
      if(accounting)return await payKnown(row,session,it);
      // No financial hold is created by an unfunded or unresolved invoice.
      if (it.tries > 0 || it.status !== 'pending') {
        let hit = null;
        try { hit = await checkPaid(it); }
        catch (e) { log('[xahau] payout проверка леджера ' + row.address + ': ' + e.message + ' — повтор позже'); return { ...row, ok: false, why: 'check' }; }
        if (hit) { queue.done(it.id, hit); log(`[xahau] payout ${row.address} уже в леджере ${hit}`); return { ...row, ok: true, txid: hit, already: true }; }
      }
      // обеспечено ли пулом на леджере? нет связи — не шлём вслепую (повтор позже); пусто — финал unfunded
      if (poolBalance) {
        let bal;
        try { bal = BigInt(String(await poolBalance())); }
        catch (e) { log('[xahau] payout ' + row.address + ': баланс пула недоступен (' + e.message + ') — повтор позже'); queue.attempt(it.id, { ok: false, why: 'pool-balance: ' + e.message }); return { ...row, ok: false, why: 'pool-balance', queued: true }; }
        const per = BigInt(cfg.dropsPerCoin || '1000000');
        const refundDebt=queue.refundLiabilityDrops?.()||0n;const availCoins = bal > reserveDrops+refundDebt ? (bal - reserveDrops-refundDebt) / per : 0n;
        const want = BigInt(String(it.drops || row.drops || '0'));
        if(refundDebt>0n&&want>availCoins*per)return{...row,ok:false,queued:true,why:'refund-liability'};
        if (availCoins <= 0n) {
          queue.close(it.id, 'unfunded', `пул ${bal} drops ≤ резерв ${reserveDrops}`);
          log(`[xahau] payout ${row.address} ◉${it.balance}: пул на леджере пуст (${bal} drops) — НЕ платим, unfunded`);
          return { ...row, ok: false, why: 'unfunded', unfunded: true };
        }
        if (want > availCoins * per) {
          const coins = Number(availCoins), drops = (availCoins * per).toString();
          log(`[xahau] payout ${row.address}: ◉${it.balance} > пула на леджере ◉${coins} (резерв ${reserveDrops} drops) — урезано до ◉${coins}`);
          queue.resize(it.id, coins, drops, `урезано до пула леджера: было ◉${it.balance}`);
          row = { ...row, balance: coins, drops };
        } else row = { ...row, balance: it.balance, drops: String(it.drops) };
      }
      const tx = buildPoolPayment({
        pool: cfg.pool, to: row.address, drops: row.drops, networkId: cfg.networkId,
        kind: 'payout', session, address: row.address,
      });
      let res = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        queue.mark(it.id, 'sending');   // на диске: рестарт посреди отправки → перед повтором проверка леджера
        try { res = await sendPool(tx, 'payout' + (it.tries || attempt > 1 ? ':retry' + (it.tries + attempt) : '')); }
        catch (e) { res = { ok: false, result: e.message, retryable: false, unknown: true }; log('[xahau] payout попытка ' + attempt + ': ' + e.message); }
        if (res && res.ok) break;
        if (res && /^tec/.test(String(res.result || ''))) { res.unknown = false; break; }   // в леджере, но без оплаты — исход известен
        if (!res || !res.retryable) { if (res && !res.retryable) res.unknown = true; break; }   // результат неизвестен — сейчас второй раз не платим
      }
      queue.attempt(it.id, res);
      // tecUNFUNDED_PAYMENT и прочие tec — финал: автоповтор не жжёт комиссию бесконечно
      const code = String((res && res.result) || '');
      if (!(res && res.ok) && /^tec/.test(code)) {
        queue.close(it.id, /UNFUNDED|INSUF/.test(code) ? 'unfunded' : 'failed', code);
        log(`[xahau] payout ${row.address} ◉${row.balance}: ${code} — закрыто без повтора`);
        return { ...row, ok: false, txid: res.txid, result: code, unfunded: /UNFUNDED|INSUF/.test(code) };
      }
      if (!quiet || (res && res.ok)) log(`[xahau] payout ${row.address} ◉${row.balance} → ${row.drops} drops ${res && res.ok ? res.txid : 'fail ' + (res && res.result || '') + ' — в очереди, повтор автоматически'}`);
      return { ...row, ok: !!(res && res.ok), txid: res && res.txid, result: res && res.result, queued: !(res && res.ok) };
    } catch (e) {
      if(accounting){if(queue.poisoned)throw e;const current=queue.get(it.id);if(knownUnbroadcast(current))queue.updateRefund(it.id,{status:'pending',submissionState:'unprepared',lastResult:String(e.message).slice(0,160)});else if(current?.attempts?.length)queue.updateRefund(it.id,{status:'unknown',lastResult:String(e.message).slice(0,160)});return{...row,ok:false,why:e.message,queued:true};}
      queue.attempt(it.id, { ok: false, why: e.message, unknown: true });
      log('[xahau] payout error ' + e.message + ' — в очереди');
      return { ...row, ok: false, why: e.message, queued: true };
    } finally { inflight.delete(it.id); }
  }

  // Плательщик билета этого ворона (Account платежа в леджере). Сначала билет этой сессии, потом любой непогашенный.
  function payerOf(address, session = null) {
    let any = null;
    for (const rec of byTx.values()) {
      if (!rec || rec.refunded || rec.stub || rec.address !== address) continue;
      const payer = rec.payer || rec.address;
      if (session == null || rec.session === session) return payer;
      any = any || payer;
    }
    return any;
  }

  async function sendPool(tx, why, beforeSubmit=null) {
    const run=async()=>submit?await submit(tx,{beforeSubmit}):await submitPoolPayment({wss:cfg.wss,seed:cfg.seed,tx,beforeSubmit});
    const job=poolTail.then(run,run);poolTail=job.catch(()=>{});const res=await job;
    auditPayment(auditFile, { at: new Date().toISOString(), why, to: tx.Destination, drops: tx.Amount, ok: !!(res && res.ok), txid: res && res.txid, result: res && res.result });
    return res || { ok: false, txid: null };
  }

  const refunds=seats?createRefundWorker({queue,send:(tx,before)=>sendPool(tx,'refund',before),build:it=>buildPoolPayment({pool:cfg.pool,to:it.address,drops:it.drops,networkId:cfg.networkId,kind:'refund',session:it.originalTx,address:it.address}),check:refundCheck||((attempt,it)=>refundProof({attempt,it,lookup:hash=>recentProofs.get(hash)||fetchTxImpl(hash),pool:cfg.pool,tag:destinationTag('refund',it.originalTx,it.address),coverage:async()=>{const response=await fetch(cfg.rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({method:'server_info',params:[{}]}),signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('RPC unavailable');const j=await response.json(),info=j.result?.info;return{validatedLedger:info?.validated_ledger?.seq,completeLedgers:info?.complete_ledgers};}})),onPrepared:(it,a)=>accounting?.reserve('fee:'+it.id,a.fee||'0'),onFailed:it=>{if(accounting){if(!it.proof)throw Error('Missing failed refund proof');accounting.complete(null,it.proof,{feeId:'fee:'+it.id});}},onDone:it=>{if(accounting){if(!it.proof)throw Error('Missing outgoing ledger proof');accounting.complete({tx:it.originalTx},it.proof,{feeId:'fee:'+it.id});}seats.refunded(it.originalTx);},onStatus:s=>{for(const fn of refundListeners)try{fn(s);}catch{}}}):null;
  function queueRefund(rec,why){if(!refunds||!rec?.validatedTicket||!rec.seatRound)return{ok:false,why:'legacy-review',refundStatus:'review-required'};const known=seats.lookup(rec.tx);if(known?.status==='refunded'){const r=refunds.state(rec.tx);return r?{...r,ok:r.refundStatus==='validated',validated:r.refundStatus==='validated',txid:r.refundTx}:{refundStatus:'review-required'};}if(known?.status==='consumed'||rec.admitted)return{ok:false,why:'admitted',refundStatus:'not-refundable'};if(!known)seats.claim(rec,{rejectReason:why});if(!seats.release(rec.tx,why))return{ok:false,why:'admitted',refundStatus:'not-refundable'};accounting?.refund(rec);refunds.enqueue(rec,why);return{ok:false,queued:true,...refunds.state(rec.tx)};}
  async function refundTicket(rec, why) {
    if(seats){const state=queueRefund(rec,why);if(state.queued){const r=await refunds.run('refund:'+rec.tx);if(r.refundStatus==='validated'){rec.refunded=true;rec.refundTx=r.refundTx;return{...r,ok:true,validated:true,txid:r.refundTx};}return r;}return state;}
    if (!rec || rec.stub || !rec.tx) return { ok: false, why: 'stub' };
    if (rec.admitted) return { ok: false, why: 'admitted' };
    if (rec.refunded) return { ok: false, why: 'already' };
    if (rec.refunding) return { ok: false, why: 'inflight' };
    // возврат — ТОЛЬКО на Account платежа билета (rec.payer из леджера)
    const to = rec.payer || rec.address;
    if (!to || to === cfg.pool) return { ok: false, why: 'no-payer' };
    rec.refunding = true;
    try {
      const tx = buildPoolPayment({
        pool: cfg.pool, to, drops: rec.drops, networkId: cfg.networkId,
        kind: 'refund', session: rec.session, address: to,
      });
      const res = await sendPool(tx, 'refund:' + why);
      if (res && res.ok) { rec.refunded = true; rec.refundTx = res.txid; }
      else rec.refunding = false;
      log(`[xahau] refund ${rec.address} ${why} ${res && res.ok ? res.txid : "fail " + (res && res.result || "")}`);
      return { ...res, why };
    } catch (e) {
      rec.refunding = false;
      log('[xahau] refund error ' + e.message);
      return { ok: false, why: e.message };
    }
  }

  // A validated pool transfer is matched only to an issued, ledger-bounded server intent.
  // No historical sweep, client amount/address, or provider timeout can create a receipt.
  // t1274u: a receipt for a round that already started (or closed) is carried to the next open lobby instead of refunded.
  // Deterministic per tx: a tx the seat journal already knows keeps its recorded round.
  function retarget(rec){
    if(!seats?.openRounds)return rec;const prior=seats.lookup(rec.tx);if(prior)return{...rec,seatRound:prior.round,kind:prior.kind||rec.kind};
    const o=seats.openRounds();if(o.recovery)return rec;
    if(rec.seatRound===o.next.id||(rec.seatRound===o.current.id&&!o.current.started))return rec;
    const to=o.current.started?{kind:'next',seatRound:o.next.id}:{kind:'ticket',seatRound:o.current.id};
    log(`[xahau] receipt ${rec.tx} for a closed/started round → carried to the ${to.kind==='next'?'next':'current'} lobby`);
    return{...rec,...to,carriedFrom:rec.seatRound};
  }
  const inSignedWindow=(p,ledger,lls)=>!!p.minLedger&&ledger>=p.minLedger&&ledger<=p.maxLedger+LLS_SLACK&&(lls==null||Number(lls)>=p.minLedger);
  function holdUnmatched(t,proof,reason,invoice=null){
    const staffTransfer=staffSet.has(t.Account);
    const item={hash:proof.hash,from:t.Account,drops:typeof t.Amount==='string'?t.Amount:null,tag:t.DestinationTag??null,ledger:proof.ledger,reason:staffTransfer?'crew-transfer':reason,status:staffTransfer?'info':'held',invoice};
    try{if(review){if(review.get(proof.hash))return;review.hold(item);}}catch(e){log('[receipt review] journal: '+e.message);}
    log(`[receipt review] ${staffTransfer?'crew transfer':'UNMATCHED payment held for crew'} ${proof.hash} from ${t.Account} ${item.drops||'?'} drops tag ${item.tag??'-'} (${item.reason})`);
    if(!staffTransfer&&unmatchedHandler)try{unmatchedHandler(item);}catch{}
  }
  // A validated pool transfer is matched only to an issued, ledger-bounded server intent.
  // No historical sweep, client amount/address, or provider timeout can create a receipt.
  async function classifyLedgerRow(raw,proof){
    recentProofs.set(proof.hash,raw);while(recentProofs.size>512)recentProofs.delete(recentProofs.keys().next().value);
    const t=proof.tx;if(proof.meta.TransactionResult!=='tesSUCCESS'||t.TransactionType!=='Payment'||t.Destination!==cfg.pool||t.Account===cfg.pool)return;
    // t1274u: settled by crew (refunded/credited/dismissed) → never a ticket again (idempotent by tx hash)
    if(review?.settled(proof.hash)){log('[receipt review] '+proof.hash+' already settled ('+review.get(proof.hash).status+') — not credited again');return;}
    {const prior=seats.lookup(proof.hash);if(prior){accounting.record({hash:proof.hash,ledger:proof.ledger,delta:proof.delta});if(['accepted','consumed'].includes(prior.status))accounting.accept({tx:proof.hash});return;}if(byTx.has(proof.hash))return;}   // known tx: never a second credit
    const contexts=[...byUuid.entries()].map(([uuid,p])=>({...p,uuid})).concat([...byIntent.values()]).filter(p=>p.state!=='draft'&&p.seatRound&&p.minLedger);
    // t1678u: only an OPEN game-issued request can admit: a request already paid, refunded (wrong account), cancelled or expired
    // never takes a second payment (the per-session tag repeats, so a re-sent/"repeat" Xaman payment carries the same tag).
    const openCtx=p=>!p.done&&!p.rec&&!p.cancel;
    const tagged=contexts.filter(p=>inSignedWindow(p,proof.ledger,t.LastLedgerSequence)&&Number(t.DestinationTag)===destinationTag(p.kind,p.paySession,p.address));
    let matches=tagged.filter(openCtx),via='invoice';
    if(!matches.length&&tagged.length){holdUnmatched(t,proof,'request-already-used',tagged[0].uuid||tagged[0].id||null);return;}
    const xah=typeof t.Amount==='string'&&!(Number(t.Flags||0)&0x20000)&&(proof.meta.delivered_amount==null||proof.meta.delivered_amount===t.Amount)&&(t.NetworkID==null||Number(t.NetworkID)===Number(cfg.networkId));
    if(!matches.length){
      // t1274u: manual payment — from the address of a signed-in player's bound request, exact amount, during or after that request
      const mine=contexts.filter(p=>!p.open&&p.address===t.Account&&proof.ledger>=p.minLedger&&proof.ledger<=p.maxLedger+LLS_SLACK);   // t1678u: only while the game's request is still open (was +MANUAL_GRACE)
      const exact=xah?mine.filter(p=>t.Amount===String(p.drops)):[];
      const free=exact.filter(openCtx).sort((a,b)=>b.minLedger-a.minLedger);
      if(!free.length){const anyCtx=contexts.some(p=>p.address===t.Account);holdUnmatched(t,proof,!xah?'not-xah-or-partial':exact.length?'request-already-paid':mine.length?'wrong-amount':anyCtx?'no-open-request':'unknown-sender',mine[0]?.uuid||null);return;}
      matches=[free[0]];via='manual';
    }
    const p=matches[0],minimal={hash:proof.hash,ledger:proof.ledger,delta:proof.delta};
    if(!xah||t.Amount!==String(p.drops)){holdUnmatched(t,proof,'wrong-amount',p.uuid||p.id||null);return;}
    let rec={tx:proof.hash,payer:t.Account,address:p.open?t.Account:p.address,session:p.session,kind:p.kind,drops:p.drops,xah:cfg.price,seatRound:p.seatRound,validatedTicket:true,admitted:false,uuid:p.uuid||p.id,owner:p.owner||null,open:!!p.open,poolProof:minimal,via};
    rec=retarget(rec);
    if(via==='manual')log(`[xahau] manual payment ${proof.hash} from ${t.Account} matched to request ${rec.uuid} (${rec.kind})`);
    accounting.stage(rec,minimal);
    if(new Set(matches.map(x=>x.seatRound)).size!==1){log('[receipt review] ambiguous issued tag; actual receipt held, no admission/refund');return;}
    byTx.set(rec.tx,rec);const context=byUuid.get(p.uuid);if(context){context.rec=rec;context.done=true;}else if(p.id){byUuid.set('ledger:'+p.id,{...p,rec,done:true});byIntent.delete(p.id);}
    savePending();
    if(t.Account!==rec.address||ravenChecker&&!ravenChecker(t.Account))queueRefund(rec,t.Account!==rec.address?'wrong-account':'not-raven');
    else if(receiptHandler)await receiptHandler(rec);
  }
  async function coverage(){const response=await fetch(cfg.rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({method:'server_info',params:[{}]}),signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('RPC unavailable');const j=await response.json(),i=j.result?.info;return{validatedLedger:i?.validated_ledger?.seq,completeLedgers:i?.complete_ledgers};}
  const payoutWorker=accounting?createRefundWorker({kind:'payout',queue,send:(tx,before)=>sendPool(tx,'payout',before),build:it=>buildPoolPayment({pool:cfg.pool,to:it.address,drops:it.drops,networkId:cfg.networkId,kind:'payout',session:it.session,address:it.address}),check:(a,it)=>refundProof({attempt:a,it,lookup:hash=>recentProofs.get(hash)||fetchTxImpl(hash),pool:cfg.pool,tag:destinationTag('payout',it.session,it.address),coverage}),onPrepared:(it,a)=>accounting.reserve('payout:'+it.id,BigInt(it.drops)+BigInt(a.fee||0)),onDone:it=>{if(!it.proof)throw Error('Missing payout ledger proof');accounting.complete(null,it.proof,{holdId:'payout:'+it.id});},onFailed:it=>{if(!it.proof)throw Error('Missing failed payout proof');accounting.record(it.proof);accounting.reserve('payout:'+it.id,it.drops);}}):null;
  async function payKnown(row,session,it){
    if(queue.poisoned)throw Error('Payout journal requires recovery');
    await accounting.ensure();
    // A legacy disk pending/tries0 can already have broadcast: old save() swallowed failures. Never infer provenance from empty fields, nor settle on a weak checkPaid hint. Legacy prepared attempts can only reconcile through the worker's full recipient/amount/tag/window proof.
    if(!it.attempts?.length&&!knownUnbroadcast(it)){if(!accounting.hasHold('payout:'+it.id))accounting.reserve('payout:'+it.id,it.drops);return{...row,ok:false,queued:true,why:'legacy-outgoing-review'};}
    if(BigInt(accounting.quote('payout:'+it.id).drops)-reserveDrops<BigInt(it.drops))return{...row,ok:false,queued:true,why:'known-funds'};
    if(!it.kind)queue.updateRefund(it.id,{kind:'payout',attempts:it.attempts||[]});accounting.reserve('payout:'+it.id,BigInt(it.drops)+(it.attempts||[]).filter(a=>!a.terminal).reduce((n,a)=>n+BigInt(a.fee||0),0n));
    const s=await payoutWorker.run(it.id);return{...row,ok:s.refundStatus==='validated',txid:s.refundTx,queued:s.refundStatus!=='validated',why:s.refundStatus};
  }
  // Repair split-journal crash windows before publishing known funding or restoring admission.
  if(accounting&&accounting.quote().known){
    const restore=seats.restore();for(const rec of [...byTx.values(),...restore.current,...restore.next,...seats.pendingRefunds()]){if(!rec.poolProof)continue;const d=seats.lookup(rec.tx);if(!d)continue;accounting.record(rec.poolProof);if(['accepted','consumed'].includes(d.status))accounting.accept(rec);else if(d.status==='refund-required')accounting.refund(rec);}
    for(const it of queue.all())if(it.proof&&['done','failed'].includes(it.status)){if(it.kind==='refund'){if(it.status==='done')accounting.complete({tx:it.originalTx},it.proof,{feeId:'fee:'+it.id});else accounting.complete(null,it.proof,{feeId:'fee:'+it.id});}else if(it.kind==='payout'){if(it.status==='done')accounting.complete(null,it.proof,{holdId:'payout:'+it.id});else{accounting.record(it.proof);accounting.reserve('payout:'+it.id,it.drops);}}}
  }
  const rotate=(rows,index)=>{if(!rows.length)return rows;const at=index%rows.length;return rows.slice(at).concat(rows.slice(0,at));};
  function hasUnclassifiedReceipts(){return !!seats&&(byIntent.size>0||[...byUuid.values()].some(p=>p.seatRound&&(!p.done||(p.rec&&!seats.lookup(p.rec.tx)))));}
  async function recoverReceipts(){if(!seats||!receiptHandler)return;if(accounting)await accounting.ensure();if(prepareRecovery)await prepareRecovery();if(accounting)await accounting.refresh(classifyLedgerRow);const recoveryStart=Date.now();for(const [id,intent]of rotate([...byIntent],recoveryCursor++).slice(0,4)){if(Date.now()-recoveryStart>250)break;if(intent.state==='draft')continue;if(accounting&&intent.maxLedger&&accounting.quote().checkpointLedger>intent.maxLedger+LLS_SLACK){byIntent.delete(id);savePending();continue;}try{const j=await xumm.getPayloadByCustomIdentifier?.(id),uuid=j?.meta?.uuid;if(!uuid||j?.custom_meta?.identifier!==id)continue;byUuid.set(uuid,{...intent,done:false,isRaven:null});byIntent.delete(id);savePending();}catch(e){log('[invoice recovery] '+e.message);}}let checked=0;for(const [uuid,p]of rotate([...byUuid],pollCursor++)){if(accounting&&p.maxLedger&&!p.rec&&accounting.quote().checkpointLedger>p.maxLedger+LLS_SLACK){p.done=true;p.state='expired-proven';continue;}if(!p.seatRound||(p.rec&&seats.lookup(p.rec.tx))||(p.done&&!p.rec))continue;if(++checked>4||Date.now()-recoveryStart>250)break;try{const rec=await pull(uuid);if(rec&&!rec.cancelled&&!rec.rejected)await receiptHandler(rec);}catch(e){log('[receipt recovery] '+e.message);}}savePending();}

  async function pull(uuid) {
    const pending = byUuid.get(uuid);
    if (!pending) return null;
    if(seats&&!pending.seatRound)return pending.rec?{...pending.rec,legacyReview:true}:null;
    if (pending.rec) return pending.rec;
    if (pending.done) return pending.cancel || null;
    const j = await xumm.getPayload(uuid);
    const meta = j.meta || {};
    // отклонён в Xaman или истёк без подписи — не билет, но и не тишина: комната скажет игроку «Оплатить снова»
    if ((meta.cancelled || meta.expired) && !meta.signed) {
      pending.done = true; pending.error = 'cancelled';
      pending.cancel = { cancelled: true, why: meta.cancelled ? 'cancelled' : 'expired', uuid, address: pending.address, owner: pending.owner, session: pending.session, kind: pending.kind };
      savePending();
      return pending.cancel;
    }
    if (!meta.signed) return null;
    pending.signed = true;
    const rawHash=j.response&&j.response.txid;const txid=seats&&typeof rawHash==='string'?rawHash.toUpperCase():rawHash;
    const signer = j.response && j.response.account;
    if (!txid) return null;
    if(seats&&!/^[0-9A-F]{64}$/.test(txid)){pending.done=true;pending.error='invalid-hash';savePending();return null;}
    let raw;
    try { raw = await fetchTxImpl(txid); }
    catch (e) { pending.error = e.message; return null; }
    if(accounting){if((raw?.result||raw)?.validated!==true){pending.error='unvalidated';return null;}const proof=ledgerRecord(raw,cfg.pool);if(!inSignedWindow(pending,proof.ledger,proof.tx.LastLedgerSequence)){pending.error='outside-issued-ledger-window';return null;}if(review?.settled(proof.hash)){pending.done=true;pending.error='settled-by-crew';savePending();return null;}}
    const verdict = verifyTicketTx(raw, {
      pool: cfg.pool, drops: pending.drops, session: pending.paySession||pending.session, address: pending.address,
      kind: pending.kind, networkId: cfg.networkId, isRaven: pending.isRaven||ravenChecker,
    });
    // подписано, но ещё не в закрытом леджере — не допуск и не отказ: следующий опрос проверит снова
    if (!verdict.ok && verdict.why === 'unvalidated') { pending.error = 'unvalidated'; return null; }
    pending.done = true;
    if(seats){const t=raw?.tx_json||raw?.result?.tx_json||raw?.result||raw,r=raw?.result||raw;const validTransfer=r?.validated===true&&r.meta?.TransactionResult==='tesSUCCESS'&&t.TransactionType==='Payment'&&t.Amount===String(pending.drops)&&Number.isInteger(Number(t.Flags||0))&&(Number(t.Flags||0)&0x00020000)===0&&(r.meta.delivered_amount==null||r.meta.delivered_amount===String(pending.drops))&&(r.meta.DeliveredAmount==null||r.meta.DeliveredAmount===String(pending.drops))&&(!cfg.networkId||t.NetworkID==null||Number(t.NetworkID)===Number(cfg.networkId))&&t.Destination===cfg.pool&&Number(t.DestinationTag)===destinationTag(pending.kind,pending.paySession,pending.address)&&(!(r.hash||t.hash)||String(r.hash||t.hash).toUpperCase()===txid)&&t.Account===signer;if(!validTransfer){pending.error='invalid-transfer-proof';savePending();return null;}}
    if (!verdict.ok) {
      pending.error = verdict.why;
      const payer = verdict.account || (raw && (raw.Account || (raw.result && raw.result.Account) || (raw.tx_json && raw.tx_json.Account))) || signer;
      if (payer && payer !== pending.address && (verdict.why === 'account' || verdict.why === 'tag')) {
        const stray = { tx: txid, address: pending.address, payer, session: pending.session, kind: pending.kind, drops: pending.drops, admitted: false,...(seats?{seatRound:pending.seatRound,validatedTicket:true}:{} ) };
        await refundTicket(stray, 'wrong-account');
      }
      if (verdict.why === 'not-raven' && payer) {
        // открытый билет от аккаунта без ворона: деньги назад, игроку отказ (то же правило — для будущего хука)
        const stray = { tx: txid, address: payer, payer, session: pending.session, kind: pending.kind, drops: pending.drops, admitted: false,...(seats?{seatRound:pending.seatRound,validatedTicket:true}:{} ) };
        await refundTicket(stray, 'not-raven');
        log(`[xahau] билет от ${payer}: нет ворона на карте — возврат`);
        pending.cancel = { rejected: true, why: 'not-raven', uuid, payer, txid, owner: pending.owner, session: pending.session, kind: pending.kind, refunded: !!stray.refunded };
        return pending.cancel;
      }
      log(`[xahau] билет ${pending.address} не прошёл проверку: ${verdict.why}`);
      return null;
    }
    if (byTx.has(txid)){pending.rec=byTx.get(txid);savePending();return pending.rec;}
    const account = (raw && (raw.Account || (raw.result && raw.result.Account) || (raw.tx_json && raw.tx_json.Account))) || signer;
    const rec = {
      // открытый билет: адрес ворона = подписант платежа
      // payer = Account платежа в леджере: на него и только на него идут возврат и выплата
      ...(seats?{seatRound:pending.seatRound,validatedTicket:true}:{}),...(accounting?{poolProof:(()=>{const p=ledgerRecord(raw,cfg.pool);return{hash:p.hash,ledger:p.ledger,delta:p.delta};})()}:{}),
      tx: txid, address: pending.open ? account : pending.address, payer: account || signer || pending.address, session: pending.session,
      kind: pending.kind, drops: pending.drops, xah: cfg.price, admitted: false, uuid, stub: false, owner: pending.owner, open: !!pending.open,
    };
    if(seats){const moved=retarget(rec);if(moved!==rec){Object.assign(rec,moved);}}
    if(accounting)accounting.stage(rec,rec.poolProof);
    byTx.set(txid, rec);
    pending.rec = rec;
    savePending();
    return rec;
  }

  function watch(uuid, onSigned, onCancelled) {
    let stop = false;
    const done = (rec) => {
      stop = true; clearInterval(timer); clearTimeout(kill);
      if (rec.cancelled || rec.rejected) { if (onCancelled) onCancelled(rec); }
      else onSigned(rec);
    };
    const timer = setInterval(async () => {
      if (stop) return;
      try {
        const rec = await pull(uuid);
        if (rec && !stop) done(rec);
      } catch (e) { log('[xahau] poll ' + e.message); }
    }, pollMs);
    // окно payload кончилось: последний опрос; без подписи — «истёк», чтобы игрок мог запросить новый
    const kill = setTimeout(async () => {
      if (stop) return;
      stop = true; clearInterval(timer);
      let rec = null;
      try { rec = await pull(uuid); } catch (_) {}
      const pending = byUuid.get(uuid);
      if (!seats && !rec && pending && !pending.rec && !pending.done && pending.error !== 'unvalidated') {
        pending.done = true; pending.error = 'cancelled';
        rec = pending.cancel = { cancelled: true, why: 'expired', uuid, address: pending.address, owner: pending.owner, session: pending.session, kind: pending.kind };
      }
      if (rec) { if (rec.cancelled || rec.rejected) { if (onCancelled) onCancelled(rec); } else onSigned(rec); }
    }, expireMs + pollMs);
    return () => { stop = true; clearInterval(timer); clearTimeout(kill); };
  }

  return {
    live: true,
    network: cfg.network,
    networkId: cfg.networkId,
    rpc: cfg.rpc,
    pool: cfg.pool,
    drops: cfg.ticketDrops,
    price: cfg.price,
    mode: cfg.settlement || 'payment',
    seats,accounting,stageReceipt:rec=>{if(accounting&&rec.poolProof){if(seats.lookup(rec.tx)?.status==='refunded')accounting.record(rec.poolProof);else accounting.stage(rec,rec.poolProof);}},acceptReceipt:rec=>accounting?.accept(rec),ledgerBudget:accounting?async()=>{await accounting.ensure();await accounting.refresh(classifyLedgerRow);return accounting.quote();}:null,balanceObligationCovered:id=>!!accounting?.hasHold(id),hasUnclassifiedReceipts,balanceLedgerFloor:()=>Math.max(0,...queue.all().filter(it=>it.kind==='refund'&&it.status==='done').map(it=>Number(it.ledgerIndex)||0)),refundsFor:address=>[...byIntent.values(),...byUuid.values()].filter(p=>p.address===address&&p.state==='issued'&&!p.rec).slice(-4).map(p=>({refundStatus:'invoice-unknown',reason:'invoice-unknown',payer:address,kind:p.kind})).concat(queue.all().filter(it=>it.kind==='refund'&&it.address===address).slice(-8).map(it=>refunds.state(it.originalTx))),setRavenChecker:fn=>{ravenChecker=fn;},setUnmatchedHandler:fn=>{unmatchedHandler=fn;},review,_classifyLedgerRow:classifyLedgerRow,setReceiptHandler:(fn,prepare)=>{receiptHandler=fn;prepareRecovery=prepare||null;},recoverReceipts,queueRefund,refundState:tx=>refunds?.state(tx)||null,onRefund:fn=>{refundListeners.add(fn);return()=>refundListeners.delete(fn);},
    lookup(tx) { return byTx.get(tx) || null; },
    // t1193u maintenance: issued modern invoices whose outcome is still unknown (not paid, not cancelled/expired). Read-only.
    openInvoiceCount() { return byIntent.size + [...byUuid.values()].filter(p => p.seatRound && !p.done && !p.rec).length; },
    // t1193u: an invoice was created at the provider but NOT shown (mode flipped while createPayload was in flight).
    // Ask Xaman to cancel it (same DELETE as the t975u cleanup). Payment state is NEVER decided here: the existing
    // watch→pull→verify path still resolves it — cancelled/expired → done; signed anyway (e.g. push) → onSigned →
    // the room refunds it (reason maintenance). Nothing is removed from the pending journal by this call.
    async withdraw(uuid) {
      const p = byUuid.get(uuid);
      if (!p) return { state: 'unknown' };
      if (p.done || p.rec || p.signed) return { state: 'kept', why: p.rec ? 'paid' : p.signed ? 'signed' : 'resolved' };
      if (!xumm.deletePayload) return { state: 'kept', why: 'no-cancel-api' };
      let r; try { r = await xumm.deletePayload(uuid); } catch (e) { return { state: 'kept', why: 'cancel-failed' }; }
      const c = r && r.result && r.result.cancelled === true;
      return { state: c ? 'cancel-requested' : 'kept', why: c ? null : String(r && r.result && r.result.reason || 'not-cancelled').slice(0, 40) };
    },
    remember(rec) { if (rec && rec.tx) byTx.set(rec.tx, rec); return rec; },
    admit(rec) { if (rec) rec.admitted = true; },
    planPayouts(rows) { return payoutPlan(rows, cfg.dropsPerCoin); },
    // open: true — открытый билет (тег от адреса «*»): ворон = аккаунт, который подпишет; isRaven(a) — проверка по карте
    async offer({ address, session, kind, onSigned, onCancelled, open = false, owner = null, isRaven = null, userToken = null, instructionLanguage='en' }) {
      const k = kind === 'next' ? 'next' : 'ticket';
      if (open) address = '*';
      if(seats&&[...byUuid.values()].filter(p=>!p.done).length+byIntent.size>=512)throw Error('Pending invoice capacity');
      const seatRound=seats?seats.enroll(k,session):null,view=seats?.view(k,address);if(view?.full&&!view.own){const e=Error('sector-full');e.code='sector-full';e.capacity=view;throw e;}if(view?.own){const e=Error('already-paid');e.code='already-paid';throw e;}
      const paySession=seatRound?session+'~seat:'+seatRound:session;
      const txjson = buildTicketPayload({
        pool: cfg.pool, drops: cfg.ticketDrops, networkId: cfg.networkId, session:paySession, address, kind: k,
      });
      const identifier=seats?'sh:'+randomUUID():null;let window={};
      if(identifier){byIntent.set(identifier,{id:identifier,address,session,seatRound,paySession,kind:k,drops:cfg.ticketDrops,open:!!open,owner,at:Date.now(),state:accounting?'draft':'issued'});savePending();}
      if(accounting){try{window=await accounting.invoiceWindow();}catch(e){byIntent.delete(identifier);savePending();throw e;}txjson.LastLedgerSequence=window.maxLedger;const i=byIntent.get(identifier);Object.assign(i,window,{deadline:Date.now()+expireMs,state:'issued'});savePending();}
      const created = await xumm.createPayload(txjson, {identifier,
        instruction: localeMessage(k==='next'?'xaman.ticket.next':open?'xaman.ticket.open':'xaman.ticket.bound',{p0:cfg.price,p1:address},instructionLanguage),
        expire: accounting?Math.max(1,Math.ceil(expireMs/60000)):Math.max(30, Math.round(expireMs / 1000)),
        userToken: userToken || null,
      });
      const pending = { ...window,deadline:Date.now()+expireMs,state:'issued',address, session, seatRound,paySession, kind: k, drops: cfg.ticketDrops, done: false, open: !!open, owner, isRaven, at: Date.now(), onSigned: onSigned || null, onCancelled: onCancelled || null };
      byUuid.set(created.uuid, pending);if(identifier)byIntent.delete(identifier);
      savePending();
      if (onSigned || onCancelled) watch(created.uuid, onSigned || (() => {}), onCancelled);
      const out = {
        uuid: created.uuid, web: created.web, qr: created.qr, deeplink: created.deeplink, ws: created.ws,
        drops: cfg.ticketDrops, xah: cfg.price, destination: cfg.pool, networkId: cfg.networkId, kind: k, open: !!open,
        pushed: !!created.pushed, payer: open ? null : address,
      };
      // t1116u: cleanup старых QR того же owner — в фоне ПОСЛЕ отдачи нового QR (раньше await pull×N блокировал ticket-offer)
      // Правила оплаты те же: подписанный старый uuid всё ещё подхватывается pull→onSigned; неудалённый не теряется.
      if (owner && !seats) {
        void (async () => {
          for (const [u, oldP] of [...byUuid]) {
            if (u === created.uuid || oldP.done || oldP.owner !== owner) continue;
            if (oldP.kind !== k) continue;
            let prev = null;
            try { prev = await pull(u); } catch (e) { log('[xahau] supersede pull ' + (e && e.message)); }
            if (prev && !prev.cancelled && !prev.rejected) {
              log(`[xahau] старый uuid ${u} уже оплачен (${prev.tx}) — проводим, не удаляем`);
              try { if (oldP.onSigned) oldP.onSigned(prev); } catch (e) { log('[xahau] supersede note ' + (e && e.message)); }
              continue;
            }
            if (prev && prev.rejected) { try { if (oldP.onCancelled) oldP.onCancelled(prev); } catch (_) {} continue; }
            if (!prev && (oldP.error === 'unvalidated' || oldP.signed)) { log(`[xahau] старый uuid ${u} подписан, ждёт леджер — оставляем`); continue; }
            oldP.done = true; oldP.error = 'superseded';
            try { if (xumm.deletePayload) await xumm.deletePayload(u); } catch (_) {}
            byUuid.delete(u);
          }
          savePending();
        })();
      }
      return out;
    },
    pull,
    refundTicket,
    payOne,
    // выплата сессии: все строки сначала в очередь на диск, потом Payment по одной
    payerOf,
    async payoutAll(rows, session) {
      const plan = [];
      const out = [];
      for (const row of payoutPlan(rows, cfg.dropsPerCoin)) {
        const payer = payerOf(row.address, session);
        if (strictPayer && !payer) {
          log(`[xahau] payout ${row.address} ◉${row.balance}: нет оплаченного билета от этого адреса — не платим`);
          out.push({ ...row, ok: false, why: 'no-ticket' });
          continue;
        }
        if (payer && payer !== row.address) log(`[xahau] payout ${row.address}: адрес выплаты = плательщик билета ${payer}`);
        plan.push(payer ? { ...row, address: payer } : row);
      }
      for (const row of plan) queue.add({ session, address: row.address, balance: row.balance, drops: row.drops, prepared:!!accounting });
      for (const row of plan) out.push(await payOne(row, session));
      return out;
    },
    queue,
    // повторить всё, что в очереди не «done» (старт serve и таймер) — без участия капитана
    async flushPending({ minAgeMs = 0, now = Date.now() } = {}) {
      const out = [];
      await recoverReceipts();
      if(refunds){for(const rec of seats.pendingRefunds())refunds.enqueue(rec,rec.reason);for(const it of queue.all().filter(x=>x.kind==='refund'&&x.status!=='done'))out.push({...await refunds.run(it.id),kind:'refund'});}
      const t = now;
      for (const it of queue.open()) {
        if(it.kind==='refund')continue;
        const age = t - Date.parse(it.updated || it.created || 0);
        if (minAgeMs && age < minAgeMs) continue;
        // исход прошлой отправки неизвестен и tx ещё может закрыться (LastLedgerSequence ~1 мин) — подождём таймер
        if ((it.status === 'sending' || it.status === 'unknown') && age < 120000) continue;
        out.push(await payOne({ address: it.address, balance: it.balance, drops: it.drops }, it.session, { quiet: true }));
      }
      return out;
    },
    startAutoFlush(intervalMs = 180000) {
      if (flushTimer) return flushTimer;
      const run = () => this.flushPending({ minAgeMs: 120000 }).catch(e => log('[xahau] очередь выплат: ' + e.message));
      flushTimer = setInterval(run, intervalMs);
      if (flushTimer.unref) flushTimer.unref();
      return flushTimer;
    },
    stopAutoFlush() { if (flushTimer) clearInterval(flushTimer); flushTimer = null; },
  };
}

export function createLiveDesk({ env = process.env, log = console.log, fetchImpl, auditFile, queueFile = null, pendingFile = null } = {}) {
  throw new Error('SH+Evr: legacy POOL_SEED desk removed — set SHEVR=1 (xahau/shevr-desk.mjs)');
  const cfg = ticketConfig(env);
  if (!cfg.live) {
    const err = new Error('live tickets off: ' + (cfg.missing.join(', ') || cfg.network));
    err.missing = cfg.missing;
    throw err;
  }
  const xumm = createXumm({ key: cfg.xummKey, secret: cfg.xummSecret, fetchImpl });
  const fetchTxBound = (hash) => fetchTx(cfg.rpc, hash, fetchImpl);
  const rpc=async(method,params)=>{const f=fetchImpl||globalThis.fetch;const response=await f(cfg.rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({method,params:[params]}),signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('Accounting RPC unavailable');const j=await response.json();if(j.result?.error)throw Error(j.result.error);return j.result||j;};
  const accounting=createPoolAccounting({file:env.TICKET_ACCOUNTING_FILE||'.data/ticket-accounting.json',pool:cfg.pool,rpc,log});
  const pend = pendingFile || (env.TICKET_PENDING_FILE || '.data/ticket-pending.json');
  return createTicketDesk({
    cfg, accounting, xumm, fetchTx: fetchTxBound, log, auditFile,
    review: createReceiptReview({ file: env.TICKET_REVIEW_FILE || '.data/receipt-review.json' }),
    staff: String(env.COMMS_STAFF || 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN,rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto').split(/[\s,]+/).filter(Boolean), payoutQueue: createPayoutQueue(queueFile,{strict:true}), strictPayer: true, pendingFile: pend,seats:createTicketSeats({file:env.TICKET_SEATS_FILE||'.data/ticket-seats.json'}),
    poolBalance: async () => (await fetchAccountBalance(cfg.rpc, cfg.pool, fetchImpl ? { fetchImpl } : {})).drops,
    reserveDrops: BigInt(Math.round((Number.isFinite(Number(env.POOL_RESERVE_XAH)) && env.POOL_RESERVE_XAH !== '' ? Number(env.POOL_RESERVE_XAH) : 10) * 1e6)),
    submit: (tx,opts={}) => submitPoolPayment({ wss: cfg.wss, seed: cfg.seed, tx,beforeSubmit:opts.beforeSubmit }),
  });
}
