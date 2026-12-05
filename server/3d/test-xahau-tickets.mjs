// node 3d/test-xahau-tickets.mjs — билет Xaman, проверка Payment, возврат и выплата.
// Сеть не нужна: Xumm и RPC подменены. SKIP_LOBBY без кассы по-прежнему пускает охотника.
import { createRoom, RECONNECT_GRACE_MS } from '../hunt-room.mjs';
import { ticketConfig, publicTicketInfo, coinDrops } from '../xahau/config.mjs';
import { buildTicketPayload, buildPoolPayment, destinationTag, kindOfTag } from '../xahau/memo.mjs';
import { verifyTicketTx } from '../xahau/verify.mjs';
import { refundDecision, payoutPlan } from '../xahau/policy.mjs';
import { presentPayload, createXumm } from '../xahau/xumm.mjs';
import { createTicketDesk } from '../xahau/desk.mjs';
import { createRequire } from 'node:module';
import { Wallet } from 'xrpl';

const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const quiet = () => {};
const poolW = Wallet.generate();
const playerW = Wallet.generate();
const pool = poolW.address;
const player = playerW.address;
const stranger = Wallet.generate().address;   // не ворон

ok(C.GUARD_FIRE === 0.45, 'GUARD_FIRE остаётся 0.45');

{
  const env = { TICKET_PRICE: '10', XAHAU_NETWORK: 'testnet' };
  ok(ticketConfig(env).ticketDrops === '10000000', '10 XAH = 10000000 drops');
  ok(coinDrops(18, env) === '18000000', 'выплата ◉18 = 18 XAH');
  const dust = { ...env, TICKET_DROPS: '10' };
  ok(ticketConfig(dust).ticketDrops === '10' && coinDrops(18, dust) === '18', 'TICKET_DROPS подменяет только леджер');
  const miss = ticketConfig({ LIVE_TICKETS: '1', XAHAU_NETWORK: 'testnet' });
  ok(!miss.live && miss.missing.includes('POOL_SEED') && miss.missing.includes('XUMM_API_KEY'), 'без секретов live выключен');
  const main = ticketConfig({
    LIVE_TICKETS: '1', XAHAU_NETWORK: 'mainnet', XUMM_API_KEY: 'k', XUMM_API_SECRET: 's',
    POOL_ADDRESS: pool, POOL_SEED: 'not-a-real-seed',
  });
  ok(!main.live && main.missing.includes('XAHAU_NETWORK=testnet'), 'mainnet для билетов не включается');
  const pub = publicTicketInfo({ ...main, seed: 'SECRETSEED', xummSecret: 'SECRETKEY' });
  ok(!JSON.stringify(pub).includes('SECRET'), 'публичный статус без сида и секрета Xumm');
}

const session = 'rnd:aabbccdd#1';
const payload = buildTicketPayload({ pool, drops: '10000000', networkId: 21338, session, address: player, kind: 'ticket' });
ok(payload.Destination === pool && payload.Amount === '10000000' && payload.NetworkID === 21338 && !payload.Account, 'payload билета: пул, drops, testnet, без Account');
ok(payload.DestinationTag === destinationTag('ticket', session, player), 'destination tag от сессии и адреса');
ok(!('Memos' in payload) && kindOfTag(payload.DestinationTag) === 'ticket', 'билет без мемо; вид ticket в теге');

function paidTx(over = {}) {
  return {
    validated: true,
    meta: { TransactionResult: 'tesSUCCESS' },
    ...payload,
    Account: player,
    hash: 'HASH1',
    ...over,
  };
}
ok(verifyTicketTx(paidTx(), { pool, drops: '10000000', session, address: player, kind: 'ticket', networkId: 21338 }).ok, 'проверенный платёж проходит');
ok(verifyTicketTx(paidTx({ Amount: '1' }), { pool, drops: '10000000', session, address: player, kind: 'ticket', networkId: 21338 }).why === 'amount', 'чужая сумма отвергается');
ok(verifyTicketTx(paidTx({ Destination: player }), { pool, drops: '10000000', session, address: player, kind: 'ticket', networkId: 21338 }).why === 'destination', 'чужой получатель отвергается');
ok(verifyTicketTx(paidTx({ Account: pool }), { pool, drops: '10000000', session, address: player, kind: 'ticket', networkId: 21338 }).why === 'account', 'чужой плательщик отвергается');
ok(verifyTicketTx(paidTx({ validated: false, meta: { TransactionResult: 'tecPATH_DRY' } }), { pool, drops: '10000000', session, address: player, kind: 'ticket', networkId: 21338 }).ok === false, 'неуспешный tx не билет');

ok(verifyTicketTx(paidTx({ validated: false }), { pool, drops: '10000000', session, address: player, kind: 'ticket', networkId: 21338 }).why === 'unvalidated', 'provisional tesSUCCESS (не в закрытом леджере) — ещё не билет');
ok(refundDecision({ phase: 'lobby', admitted: false }) === 'left-before-start', 'ушёл до старта — возврат');
ok(refundDecision({ phase: 'hunt', admitted: false }) === 'missed-window', 'оплата после старта — возврат');
ok(refundDecision({ phase: 'hunt', admitted: true }) === null, 'охотник вышел из идущей охоты — без возврата');
ok(refundDecision({ phase: 'hunt', admitted: false, holdingForNext: true }) === null, 'билет на следующую сессию не возвращаем посреди этой');
const plan = payoutPlan([{ address: player, balance: 18 }, { address: pool, balance: 0 }], '1000000');
ok(plan.length === 1 && plan[0].address === player && plan[0].drops === '18000000', 'в выплату только ненулевой баланс');

{
  const shown = presentPayload({ uuid: 'abc', next: { always: 'https://xumm.app/sign/abc' }, refs: { qr_png: 'https://xumm.app/sign/abc_q.png', websocket_status: 'wss://xumm.app/sign/abc' } });
  ok(shown.deeplink === 'xumm://xumm.app/sign/abc' && shown.qr.endsWith('_q.png') && shown.web.includes('/sign/abc'), 'deep link и QR одного payload');
  let seenKey = '';
  const xumm = createXumm({
    key: 'test-key', secret: 'test-secret',
    fetchImpl: async (url, init) => {
      seenKey = init.headers['X-API-Key'];
      const body = JSON.parse(init.body);
      ok(body.txjson.NetworkID === 21338 && body.options.submit === true, 'SignRequest несёт NetworkID и submit');
      return { ok: true, text: async () => JSON.stringify({ uuid: 'u42', next: { always: 'https://xumm.app/sign/u42' }, refs: { qr_png: 'https://xumm.app/sign/u42_q.png' } }) };
    },
  });
  const created = await xumm.createPayload(payload);
  ok(created.uuid === 'u42' && created.deeplink.startsWith('xumm://') && seenKey === 'test-key', 'клиент Xumm возвращает uuid и deep link');
  ok(created.raw && created.raw.uuid === 'u42' && !JSON.stringify(created.raw).includes('test-secret'), 'сырой ответ Xumm без секрета');
}

{
  const cfg = ticketConfig({
    LIVE_TICKETS: '1', XAHAU_NETWORK: 'testnet', XAHAU_RPC: 'https://xahau-test.net',
    XUMM_API_KEY: 'k', XUMM_API_SECRET: 's', POOL_ADDRESS: pool, POOL_SEED: 'not-used', TICKET_PRICE: '10',
  });
  const box = { signed: false };
  const xumm = {
    async createPayload() {
      return { uuid: 'desk-1', web: 'https://xumm.app/sign/desk-1', qr: 'https://xumm.app/sign/desk-1_q.png', deeplink: 'xumm://xumm.app/sign/desk-1' };
    },
    async getPayload() {
      if (!box.signed) return { meta: { signed: false } };
      return { meta: { signed: true, resolved: true }, response: { txid: 'HASH1', account: player } };
    },
  };
  const sent = [];
  const desk = createTicketDesk({
    cfg, xumm, log: quiet, pollMs: 60000, expireMs: 1000,
    fetchTx: async () => paidTx(),
    submit: async (tx) => { sent.push(tx); return { ok: true, txid: 'CHAIN' + sent.length }; },
  });
  const offer = await desk.offer({ address: player, session, kind: 'ticket' });
  ok(offer.deeplink === 'xumm://xumm.app/sign/desk-1' && offer.qr.includes('desk-1_q.png'), 'касса отдаёт QR и deep link');
  ok(await desk.pull(offer.uuid) === null, 'пока не подписано — билета нет');
  box.signed = true;
  const rec = await desk.pull(offer.uuid);
  ok(rec && rec.tx === 'HASH1' && rec.drops === '10000000' && !rec.admitted, 'после подписи tx проверен и запомнен');
  const again = await desk.refundTicket(rec, 'left-before-start');
  ok(again.ok && sent[0].Account === pool && sent[0].Destination === player && sent[0].Amount === '10000000', 'возврат: пул → игрок, та же сумма');
  ok(!('Memos' in sent[0]) && kindOfTag(sent[0].DestinationTag) === 'refund', 'возврат без мемо, тег refund');
  ok((await desk.refundTicket(rec, 'left-before-start')).why === 'already', 'повторный возврат не шлёт второй платёж');
  rec.admitted = true;
  const rows = await desk.payoutAll([{ address: player, balance: 18 }], session);
  ok(rows[0].ok && rows[0].drops === '18000000' && sent[1].Amount === '18000000' && sent[1].Destination === player, 'выплата ◉18 отдельным Payment');
  ok(!('Memos' in sent[1]) && sent[1].DestinationTag === destinationTag('payout', session, player), 'выплата без мемо, тег payout|сессия|плательщик');
}

{
  // касса: подпись есть, tx ещё не validated → не допуск, но и не «провал»: следующий опрос добирает билет
  const cfg = ticketConfig({
    LIVE_TICKETS: '1', XAHAU_NETWORK: 'testnet', XAHAU_RPC: 'https://xahau-test.net',
    XUMM_API_KEY: 'k', XUMM_API_SECRET: 's', POOL_ADDRESS: pool, POOL_SEED: 'not-used', TICKET_PRICE: '10',
  });
  let validated = false, rejected = false;
  const xumm = {
    async createPayload() { return { uuid: 'prov-1', web: 'w', qr: 'q', deeplink: 'd' }; },
    async getPayload() { return rejected ? { meta: { cancelled: true } } : { meta: { signed: true }, response: { txid: 'HASHP', account: player } }; },
  };
  const desk = createTicketDesk({ cfg, xumm, log: quiet, pollMs: 60000, expireMs: 1000, fetchTx: async () => paidTx({ hash: 'HASHP', validated }), submit: async () => ({ ok: true }) });
  const o = await desk.offer({ address: player, session, kind: 'ticket' });
  ok(await desk.pull(o.uuid) === null && desk.lookup('HASHP') === null, 'подписано, но tx не validated — билета нет');
  validated = true;
  const r2 = await desk.pull(o.uuid);
  ok(r2 && r2.tx === 'HASHP' && desk.lookup('HASHP') === r2, 'после закрытия леджера тот же payload даёт билет');
  const o2 = await desk.offer({ address: player, session, kind: 'ticket' });
  rejected = true;
  const c2 = await desk.pull(o2.uuid);
  ok(c2 && c2.cancelled === true && c2.why === 'cancelled' && c2.uuid === o2.uuid && !c2.tx, 'отменённый в Xaman SignRequest — не билет, а { cancelled, why, uuid }');
  ok((await desk.pull(o2.uuid)).cancelled === true, 'повторный опрос отменённого — тот же отказ, без нового запроса Xaman');
}

{
  // t989u: старый QR подписан в последнюю секунду, игрок запросил новый — старый платёж проводится, не теряется
  const cfg = ticketConfig({
    LIVE_TICKETS: '1', XAHAU_NETWORK: 'testnet', XAHAU_RPC: 'https://xahau-test.net',
    XUMM_API_KEY: 'k', XUMM_API_SECRET: 's', POOL_ADDRESS: pool, POOL_SEED: 'not-used', TICKET_PRICE: '10',
  });
  let n = 0; const signed = new Set(), deleted = [];
  const xumm = {
    async createPayload() { n++; return { uuid: 'sup-' + n, web: 'w', qr: 'q', deeplink: 'd' }; },
    async getPayload(u) { return signed.has(u) ? { meta: { signed: true }, response: { txid: 'HSUP', account: player } } : { meta: { signed: false } }; },
    async deletePayload(u) { deleted.push(u); },
  };
  const got = [];
  const desk = createTicketDesk({ cfg, xumm, log: quiet, pollMs: 60000, expireMs: 60000, fetchTx: async () => paidTx({ hash: 'HSUP' }), submit: async () => ({ ok: true }) });
  const o1 = await desk.offer({ address: player, session, kind: 'ticket', owner: 'c1', onSigned: r => got.push(r) });
  signed.add(o1.uuid);
  await desk.offer({ address: player, session, kind: 'ticket', owner: 'c1', onSigned: r => got.push(r) });
  ok(got.length === 1 && got[0].tx === 'HSUP' && !deleted.includes(o1.uuid), 'supersede: подписанный старый uuid проведён (notePayment), не удалён');
  const o3 = await desk.offer({ address: player, session, kind: 'ticket', owner: 'c2' });
  await desk.offer({ address: player, session, kind: 'ticket', owner: 'c2' });
  ok(deleted.includes(o3.uuid), 'supersede: неподписанный старый uuid удаляется как раньше');
}

{
  // касса: отказ → новый offer (новый uuid) → подпись → билет; истёкший без подписи → why 'expired'
  const cfg = ticketConfig({
    LIVE_TICKETS: '1', XAHAU_NETWORK: 'testnet', XAHAU_RPC: 'https://xahau-test.net',
    XUMM_API_KEY: 'k', XUMM_API_SECRET: 's', POOL_ADDRESS: pool, POOL_SEED: 'not-used', TICKET_PRICE: '10',
  });
  let n = 0; const state = {};
  const xumm = {
    async createPayload() { const uuid = 'retry-' + (++n); state[uuid] = 'open'; return { uuid, web: 'w/' + uuid, qr: 'q/' + uuid, deeplink: 'd/' + uuid }; },
    async getPayload(uuid) {
      const s = state[uuid];
      if (s === 'cancel') return { meta: { cancelled: true } };
      if (s === 'expire') return { meta: { expired: true, signed: false } };
      if (s === 'signed') return { meta: { signed: true }, response: { txid: 'HASHR', account: player } };
      return { meta: { signed: false } };
    },
  };
  const desk = createTicketDesk({ cfg, xumm, log: quiet, pollMs: 60000, expireMs: 1000, fetchTx: async () => paidTx({ hash: 'HASHR' }), submit: async () => ({ ok: true }) });
  const a = await desk.offer({ address: player, session, kind: 'ticket' });
  state[a.uuid] = 'cancel';
  const ca = await desk.pull(a.uuid);
  ok(ca && ca.cancelled && ca.address === player && ca.kind === 'ticket', 'отказ несёт адрес и kind для комнаты');
  const b = await desk.offer({ address: player, session, kind: 'ticket' });
  ok(b.uuid !== a.uuid && b.qr !== a.qr, 'повторная оплата — новый payload Xaman и новый QR');
  state[b.uuid] = 'signed';
  const rb = await desk.pull(b.uuid);
  ok(rb && rb.tx === 'HASHR' && !rb.cancelled, 'после отказа новый payload подписан — билет есть');
  const e = await desk.offer({ address: player, session, kind: 'next' });
  state[e.uuid] = 'expire';
  const ce = await desk.pull(e.uuid);
  ok(ce && ce.cancelled && ce.why === 'expired' && ce.kind === 'next', 'истёк без подписи — why expired, kind next');
  // watch: отказ приходит в onCancelled, а не в onSigned
  const desk2 = createTicketDesk({ cfg, xumm, log: quiet, pollMs: 20, expireMs: 5000, fetchTx: async () => paidTx({ hash: 'HASHR' }), submit: async () => ({ ok: true }) });
  let signedCalls = 0, cancelled = null;
  const w = await desk2.offer({ address: player, session, kind: 'ticket', onSigned: () => signedCalls++, onCancelled: c => { cancelled = c; } });
  state[w.uuid] = 'cancel';
  await new Promise(r => setTimeout(r, 120));
  ok(cancelled && cancelled.uuid === w.uuid && signedCalls === 0, 'фоновый опрос: отказ → onCancelled, не onSigned');
}

{
  // открытый билет: мемо ticket|сессия|*, ворон = Account; не-ворон → отказ + возврат (то же правило, что у будущего хука)
  const open = buildTicketPayload({ pool, drops: '10000000', networkId: 21338, session, address: '*', kind: 'ticket' });
  ok(!('Memos' in open) && open.DestinationTag === destinationTag('ticket', session, '*'), 'открытый билет: без мемо, тег ticket|сессия|*');
  const openTx = (acc) => ({ validated: true, meta: { TransactionResult: 'tesSUCCESS' }, ...open, Account: acc, hash: 'HO' });
  const ravens = new Set([player]);
  const exp = { pool, drops: '10000000', session, address: '*', kind: 'ticket', networkId: 21338, isRaven: a => ravens.has(a) };
  ok(verifyTicketTx(openTx(player), exp).ok, 'открытый билет от ворона проходит');
  ok(verifyTicketTx(openTx(pool), exp).why === 'not-raven', 'открытый билет от аккаунта без ворона — not-raven');
  ok(verifyTicketTx(paidTx(), exp).why === 'tag', 'личный билет не годится как открытый (тег)');
  const cfg = ticketConfig({
    LIVE_TICKETS: '1', XAHAU_NETWORK: 'testnet', XAHAU_RPC: 'https://xahau-test.net',
    XUMM_API_KEY: 'k', XUMM_API_SECRET: 's', POOL_ADDRESS: pool, POOL_SEED: 'not-used', TICKET_PRICE: '10',
  });
  let signer = player, made = null;
  const xumm = {
    async createPayload(txjson, opts) { made = { txjson, opts }; return { uuid: 'open-' + signer.slice(1, 5), web: 'w', qr: 'q', deeplink: 'd' }; },
    async getPayload() { return { meta: { signed: true }, response: { txid: 'HO' + signer.slice(1, 4), account: signer } }; },
  };
  const sent = [];
  const desk = createTicketDesk({ cfg, xumm, log: quiet, pollMs: 60000, expireMs: 1000, fetchTx: async () => openTx(signer), submit: async (tx) => { sent.push(tx); return { ok: true, txid: 'R' + sent.length }; } });
  const o = await desk.offer({ address: 'guest:x', session, kind: 'ticket', open: true, owner: 7, isRaven: a => ravens.has(a) });
  ok(o.open && !('Memos' in made.txjson) && made.txjson.DestinationTag === destinationTag('ticket', session, '*') && !made.txjson.Account, 'касса: открытый SignRequest без мемо, без Account и без адреса ворона');
  const r = await desk.pull(o.uuid);
  ok(r && r.address === player && r.owner === 7 && r.open, 'касса: адрес ворона = подписант платежа');
  signer = stranger;
  const o2 = await desk.offer({ address: 'guest:y', session, kind: 'ticket', open: true, owner: 8, isRaven: a => ravens.has(a) });
  const r2 = await desk.pull(o2.uuid);
  ok(r2 && r2.rejected && r2.why === 'not-raven' && r2.owner === 8 && r2.payer === stranger, 'касса: подписал не-ворон → rejected not-raven');
  ok(sent.length === 1 && sent[0].Destination === stranger && !('Memos' in sent[0]), 'касса: не-ворону деньги назад на адрес плательщика (без мемо)');
}

{
  const tx = buildPoolPayment({ pool, to: player, drops: '10000000', networkId: 21338, kind: 'refund', session, address: player, extra: 'left-before-start' });
  tx.Fee = '12'; tx.Sequence = 1;
  const signed = poolW.sign(tx);
  ok(typeof signed.tx_blob === 'string' && signed.tx_blob.length > 40 && signed.hash, 'локальная подпись Payment пула (без сети)');
}

{
  const R = createRoom({ loadWorld, bank: null, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: true });
  const A = peer();
  const w = C.buildWorld(structuredClone(sm), { seed: 'rnd:skiplobby0001' });
  await R.join(A, { address: w.ravens[0].address, seed: 'rnd:skiplobby0001' });
  ok(last(A, 'welcome').you.role === 'hunter' && R.room.phase === 'hunt', 'SKIP_LOBBY без кассы — охотник сразу');
}

{
  const calls = [];
  let R;
  const tickets = {
    live: true, drops: '10000000', pool, network: 'testnet', mode: 'payment',
    lookup(tx) {
      if (tx !== 'TXOK' || !R) return null;
      return { tx, address: playerAddr, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, stub: false };
    },
    remember() {},
    admit(rec) { rec.admitted = true; calls.push(['admit', rec.address]); },
    planPayouts: rows => payoutPlan(rows, '1000000'),
    refundTicket(rec, why) { calls.push(['refund', rec.address, why]); rec.refunded = true; return Promise.resolve({ ok: true, txid: 'RFD' }); },
    payoutAll(rows, sess) { calls.push(['payout', rows.map(r => r.address + ':' + r.drops).join('|'), sess]); return Promise.resolve(rows.map(r => ({ ...r, ok: true, txid: 'PO' }))); },
    offer: async ({ kind }) => ({ uuid: 'off-1', web: 'https://xumm.app/sign/off-1', qr: 'https://xumm.app/sign/off-1_q.png', deeplink: 'xumm://xumm.app/sign/off-1', kind }),
  };
  R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: { lobbyMs: 3000, verifyMs: 1000, huntMs: 60000, extractMs: 1000 } });
  const preview = C.buildWorld(structuredClone(sm), { seed: 'rnd:live00001111' });
  const aAddr = preview.ravens[0].address;
  const bAddr = preview.ravens[1].address;
  const playerAddr = aAddr;
  const A = peer();
  const B = peer();
  await R.join(A, { address: aAddr, seed: 'rnd:live00001111' });
  ok(last(A, 'welcome').you.role === 'spectator' && last(A, 'welcome').youNeedTicket === true && R.room.phase === 'lobby', 'live без билета — зритель в лобби, не отказ');
  ok(/^guest:/.test(A.address) && last(A, 'welcome').you.guest === true && !R.room.peers.has(aAddr), 'live: до оплаты — гость, ворон не выбирается из списка');
  R.handle(A, { t: 'ticket-request', kind: 'ticket' });
  await new Promise(r => setTimeout(r, 20));
  const offer = last(A, 'ticket-offer');
  ok(offer && offer.qr.endsWith('_q.png') && offer.deeplink.startsWith('xumm://'), 'сервер шлёт QR и deep link');
  // отказ в Xaman → ticket-cancelled с canRetry → повторный ticket-request даёт новый offer, роль не hunter
  R.noteCancel({ cancelled: true, why: 'cancelled', uuid: 'off-1', address: '*', owner: A.cid, session: R.room.session, kind: 'ticket' });
  const cx = last(A, 'ticket-cancelled');
  ok(cx && cx.why === 'cancelled' && cx.uuid === 'off-1' && cx.canRetry === true && cx.kind === 'ticket', 'отказ в лобби — клиенту ticket-cancelled, можно оплатить снова');
  ok(A.role === 'spectator' && !R.room.paid.has(aAddr) && !R.room.paid.has(A.address), 'после отказа — не оплачен, зритель');
  R.noteCancel({ cancelled: true, why: 'cancelled', uuid: 'off-1', address: '*', owner: A.cid, session: R.room.session, kind: 'ticket' });
  ok(A.inbox.filter(m => m.t === 'ticket-cancelled').length === 1, 'тот же отказ не шлётся дважды');
  const offers0 = A.inbox.filter(m => m.t === 'ticket-offer').length;
  R.handle(A, { t: 'ticket-request', kind: 'ticket' });
  await new Promise(r => setTimeout(r, 20));
  ok(A.inbox.filter(m => m.t === 'ticket-offer').length === offers0 + 1 && !last(A, 'ticket-denied'), '«Оплатить снова» — новый ticket-offer');
  R.notePayment({ tx: 'LATE', address: bAddr, session: 'other', kind: 'ticket', drops: '10000000', admitted: false });
  ok(calls.some(c => c[0] === 'refund' && c[2] === 'missed-window'), 'чужая сессия / закрытое окно — возврат');
  calls.length = 0;
  // открытый билет подписан аккаунтом без ворона → отказ + возврат, остаётся гостем
  calls.length = 0;
  const strayRec = { tx: 'STRAY', address: pool, payer: pool, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: A.cid, uuid: 'off-9' };
  R.notePayment(strayRec);
  const rj = last(A, 'ticket-rejected');
  ok(rj && rj.why === 'not-raven' && rj.reason === 'У этого аккаунта нет ворона — вход запрещён' && rj.canRetry === true, 'плательщик не ворон → «У этого аккаунта нет ворона — вход запрещён»');
  ok(calls.some(c => c[0] === 'refund' && c[1] === pool && c[2] === 'not-raven') && !R.room.paid.has(pool) && /^guest:/.test(A.address), 'не-ворон: возврат, без допуска, всё ещё гость');
  calls.length = 0;
  R.notePayment({ tx: 'NOW', address: aAddr, payer: aAddr, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: A.cid, uuid: 'off-2' });
  const okm = last(A, 'ticket-ok');
  ok(R.room.peers.get(aAddr) === A && A.address === aAddr && A.role === 'pending' && !A.guest, 'оплата в лобби: гость стал вороном-подписантом, pending');
  ok(okm && okm.address === aAddr && okm.you && okm.you.address === aAddr, 'ticket-ok несёт адрес ворона из платежа');
  R.leave(A, false, false, { cancel: true });   // t1328u: явный выход из лобби (обрыв WS место держит — test-t1328-xaman-return)
  ok(calls.some(c => c[0] === 'refund' && c[1] === aAddr && c[2] === 'left-before-start'), 'вышел до старта — возврат билета');
  ok(!calls.some(c => c[0] === 'payout'), 'до охоты выплат нет');
}

{
  const calls = [];
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: { lobbyMs: 1000, verifyMs: 0, huntMs: 5000, extractMs: 1000 }, tickets: {
    live: true, drops: '10000000', pool, network: 'testnet', mode: 'payment',
    lookup() { return null; }, remember() {}, admit(rec) { rec.admitted = true; },
    planPayouts: rows => payoutPlan(rows, '1000000'),
    refundTicket(rec, why) { calls.push(['refund', why, rec.admitted]); return Promise.resolve({ ok: true }); },
    payoutAll(rows) { calls.push(['payout', rows[0] && rows[0].address, rows[0] && rows[0].drops]); return Promise.resolve(rows); },
  } });
  const preview = C.buildWorld(structuredClone(sm), { seed: 'rnd:huntleave0001' });
  const addr = preview.ravens[2].address;
  const other = preview.ravens[3].address;
  const A = peer();
  const B = peer();
  await R.join(A, { address: addr, seed: 'rnd:huntleave0001' });
  await R.join(B, { address: other, seed: 'rnd:huntleave0001' });
  R.notePayment({ tx: 'IN', address: addr, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: A.cid });
  R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt' && R.room.peers.get(addr).role === 'hunter' && R.room.paid.get(addr).admitted === true, 'допущенный в охоте — hunter');
  R.room.peers.get(addr).balance = 18;
  R.leave(A);
  ok(!calls.some(c => c[0] === 'refund'), 'выход из идущей охоты билет не возвращает');
  R.tick(Date.now() + RECONNECT_GRACE_MS + 1);   // t1331u H6: сначала короткое ожидание переподключения (трюм/позиция целы)
  R.tick(Date.now() + RECONNECT_GRACE_MS + 61000);   // t833u: сектор ждёт оборвавшегося охотника 60 с, затем конец сессии и выплата
  ok(calls.some(c => c[0] === 'payout' && c[1] === addr && c[2] === '18000000'), 'конец сессии ставит выплату ◉18');
}

{
  // отказ, оплаты нет, охота стартовала → зритель; поздний отказ — canRetry false
  const polls = [];
  const tickets = {
    live: true, drops: '10000000', pool, network: 'testnet', mode: 'payment',
    lookup() { return null; }, remember() {}, admit(rec) { rec.admitted = true; },
    planPayouts: rows => rows, refundTicket() { return Promise.resolve({ ok: true }); }, payoutAll() { return Promise.resolve([]); },
    offer: async ({ kind }) => ({ uuid: 'x-' + kind, kind }),
    pull: async (uuid) => { polls.push(uuid); return { cancelled: true, why: 'expired', uuid, address: '*', owner: A.cid, session: R.room.session, kind: 'ticket' }; },
  };
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: { lobbyMs: 1000, verifyMs: 0, huntMs: 5000, extractMs: 1000 } });
  const preview = C.buildWorld(structuredClone(sm), { seed: 'rnd:cancelhunt01' });
  const addr = preview.ravens[5].address;
  const A = peer(), B = peer();
  await R.join(A, { address: addr, seed: 'rnd:cancelhunt01' });
  await R.join(B, { address: preview.ravens[6].address, seed: 'rnd:cancelhunt01' });
  R.handle(A, { t: 'ticket-poll', uuid: 'x-ticket' });
  await new Promise(r => setTimeout(r, 20));
  const c1 = last(A, 'ticket-cancelled');
  ok(polls[0] === 'x-ticket' && c1 && c1.why === 'expired' && c1.canRetry === true, 'ticket-poll: истёк без подписи → ticket-cancelled (expired)');
  R.notePayment({ tx: 'BPAID', address: preview.ravens[6].address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: B.cid });
  R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt' && A.role === 'spectator' && B.role === 'hunter', 'отказ без повторной оплаты → в охоте зритель');
  R.noteCancel({ cancelled: true, why: 'cancelled', uuid: 'x-late', address: '*', owner: A.cid, session: R.room.session, kind: 'ticket' });
  ok(last(A, 'ticket-cancelled').canRetry === false, 'после старта охоты повтор билета на ЭТУ сессию закрыт');
  R.noteCancel({ cancelled: true, why: 'cancelled', uuid: 'x-next', address: '*', owner: A.cid, session: R.room.session, kind: 'next' });
  ok(last(A, 'ticket-cancelled').kind === 'next' && last(A, 'ticket-cancelled').canRetry === true, 'отказ билета на следующую — можно оплатить снова');
}

{
  let R;
  const tickets = {
    live: true, drops: '10000000', pool, mode: 'payment', network: 'testnet',
    lookup(tx) {
      if (tx !== 'TXOK') return null;
      return { tx, address: addr, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, stub: false };
    },
    remember() {}, admit(rec) { rec.admitted = true; },
    planPayouts: rows => rows, refundTicket() { return Promise.resolve({ ok: true }); }, payoutAll() { return Promise.resolve([]); },
    offer: async () => ({}),
  };
  R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: true, tickets });
  const preview = C.buildWorld(structuredClone(sm), { seed: 'rnd:liveskip0001' });
  const addr = preview.ravens[3].address;
  const S = peer();
  const H = peer();
  await R.join(S, { address: preview.ravens[4].address, seed: 'rnd:liveskip0001' });
  ok(last(S, 'welcome').you.role === 'spectator' && R.room.phase === 'lobby', 'SKIP_LOBBY + live без билета не открывает охоту');
  await R.join(H, { address: addr, seed: 'rnd:liveskip0001', ticket: { tx: 'TXOK' } });
  ok(last(H, 'welcome').you.role === 'hunter' && R.room.phase === 'hunt', 'SKIP_LOBBY + проверенный билет — охотник');
}

{
  // капитан платит своим аккаунтом → база/био без надбавки HP (t1360u); второй гость тем же вороном — already-paid
  const capW = C.buildWorld(structuredClone(sm), { seed: 'rnd:captain00001' });
  const cap = C.CAPTAIN_SHIP_ADDR;
  const capIsRaven = C.isRaven(capW, cap);
  const calls = [];
  const tickets = {
    live: true, drops: '10000000', pool, network: 'testnet', mode: 'payment',
    lookup() { return null; }, remember() {}, admit(rec) { rec.admitted = true; },
    planPayouts: rows => rows, refundTicket(rec, why) { calls.push([rec.tx, why]); rec.refunded = true; return Promise.resolve({ ok: true }); }, payoutAll() { return Promise.resolve([]); },
    offer: async () => ({ uuid: 'c1' }),
  };
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: { lobbyMs: 5000, verifyMs: 1000, huntMs: 5000, extractMs: 1000 } });
  const A = peer(), B = peer();
  await R.join(A, { address: '', seed: 'rnd:captain00001' });
  await R.join(B, { address: '', seed: 'rnd:captain00001' });
  const who = capIsRaven ? cap : capW.ravens[0].address;
  R.notePayment({ tx: 'CAP', address: who, payer: who, session: R.room.session, kind: 'ticket', drops: '10000000', open: true, owner: A.cid });
  ok(A.address === who && A.max === 86, capIsRaven ? `капитан по подписи без NFT — база Needlefly HP ${A.max}` : `капитана нет на фикстуре — обычный ворон, база Needlefly HP ${A.max}`);
  R.notePayment({ tx: 'CAP2', address: who, payer: who, session: R.room.session, kind: 'ticket', drops: '10000000', open: true, owner: B.cid });
  ok(/^guest:/.test(B.address) && last(B, 'ticket-rejected').why === 'already-paid' && calls.some(c => c[0] === 'CAP2' && c[1] === 'already-paid'), 'второй платёж тем же вороном — отказ и возврат');
}

{
  // ПРАВИЛО ВЫПЛАТЫ: адрес, который оплатил билет (Account в леджере), = адрес выплаты и возврата. Мемо нет.
  const cfg = ticketConfig({
    LIVE_TICKETS: '1', XAHAU_NETWORK: 'testnet', XAHAU_RPC: 'https://xahau-test.net',
    XUMM_API_KEY: 'k', XUMM_API_SECRET: 's', POOL_ADDRESS: pool, POOL_SEED: 'not-used', TICKET_PRICE: '10',
  });
  const sid = 'payer-sess';
  const open = buildTicketPayload({ pool, drops: '10000000', networkId: 21338, session: sid, address: '*', kind: 'ticket' });
  const xumm = {
    async createPayload() { return { uuid: 'pp-1', web: 'w', qr: 'q', deeplink: 'd' }; },
    // Xaman сообщает «account» другой (подмена ответа) — верим леджеру (tx.Account)
    async getPayload() { return { meta: { signed: true }, response: { txid: 'HPP', account: stranger } }; },
  };
  const sent = [];
  const desk = createTicketDesk({ cfg, xumm, log: quiet, pollMs: 60000, expireMs: 1000, strictPayer: true,
    fetchTx: async () => ({ validated: true, meta: { TransactionResult: 'tesSUCCESS' }, ...open, Account: player, hash: 'HPP' }),
    submit: async (tx) => { sent.push(tx); return { ok: true, txid: 'P' + sent.length }; } });
  await desk.offer({ address: 'guest:p', session: sid, kind: 'ticket', open: true, owner: 1, isRaven: () => true });
  const rec = await desk.pull('pp-1');
  ok(rec && rec.address === player && rec.payer === player, 'плательщик = Account платежа в леджере, не ответ Xaman');
  ok(desk.payerOf(player, sid) === player && desk.payerOf(stranger, sid) === null, 'payerOf: только тот, кто платил');
  const rows = await desk.payoutAll([{ address: player, balance: 5 }, { address: stranger, balance: 7 }], sid);
  ok(rows.length === 2 && rows.find(r => r.address === stranger).why === 'no-ticket', 'строка без оплаченного билета — не платим (strictPayer)');
  ok(sent.length === 1 && sent[0].Destination === player && sent[0].Account === pool && sent[0].Amount === '5000000' && !('Memos' in sent[0]), 'выплата только плательщику, без мемо');
  let threw = false; try { buildPoolPayment({ pool, to: pool, drops: '1', networkId: 21338, kind: 'payout', session: sid }); } catch { threw = true; }
  ok(threw, 'выплата пул → пул запрещена');
  ok(kindOfTag(destinationTag('payout', sid, player)) === 'payout' && kindOfTag(destinationTag('next', sid, '*')) === 'next', 'вид платежа читается из тега');
}

console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
