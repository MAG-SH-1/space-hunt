// SH+Evr ticket desk (feature flag SHEVR=1). Replaces the legacy POOL_SEED desk (xahau/desk.mjs createLiveDesk).
// - Tickets: the player pays the pool a Payment tagged (ticket<<29)|SID. The bank hook checks it and records the seat.
//   This desk only WATCHES hook state (account_namespace) and seats the player in the room. It never signs a pool tx.
// - Sessions: room session string → on-ledger SID. Open (O), close sales at hunt start (K), result (R), cancel (C),
//   house bonus (B) are oracle-signed Invokes submitted by the relayer (fee money only).
// - Payouts: the hook emits them. Mid-session payouts (players who left early) are deferred into the single final result.
import { payoutPlan } from './policy.mjs';
import { createXumm } from './xumm.mjs';
import { payLinks, qrDataUrl } from './shevr-login.mjs';   // t1738: keyless ticket link (Xaman payment request, no API)
import { feeReserveDrops, bonusAllowance, reserveStatus, deriveBuckets, gamePoolXah, dropsToXah, T_LOW_DROPS } from './shevr-reserve.mjs';   // t1755 v0.4 reserve; v0.5 T/G buckets
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defaultConsumedPath, loadConsumedSync, saveConsumedSync, markSid, planRecoverOrphans, STATE_OPENED, STATE_PAID_OPEN, STATE_CONSUMED, STATE_SETTLED } from './shevr-consumed.mjs';   // t1803: never auto-refund consumed hunt seats
import { defaultPayoutsPath, loadPayoutsSync, savePayoutsSync, upsertPayout, pendingPayouts, isPayoutSettled, STATE_PAY_PENDING, STATE_PAY_SETTLED } from './shevr-payouts.mjs';   // t1813: persist and retry op R
import { expiredAction } from './shevr-bank.mjs';   // t2538
import { TESTNET_ID, MAINNET_ID, networkAllowed, tagFor, opTx, openBody, payBody, u64, readBank, readPoolHooks, isBankHookV05, BANK_HOOK_V05_HASH, submitWith, warmSubmit, rpcCall, loadKeyFile, accHex, libs, emittedTxnIds} from './shevr-bank.mjs';
import { ticketDropsOf, DROPS_PER_XAH } from './config.mjs';   // t1909: default ticket 10 XAH; 1 ◉ = 1 XAH
import { emitSessionCancel } from '../evergram-emit.mjs';   // t1861: Evergram only, no new mail

export function shevrConfig(env = process.env) {
  const networkId = Number(env.SHEVR_NETWORK_ID || TESTNET_ID);
  const mainnet = networkId === MAINNET_ID;   // t1762: mainnet needs SHEVR_MAINNET=1 too (checked in createShevrDesk / submitWith)
  const rpc = env.SHEVR_RPC || (mainnet ? 'https://xahau.network' : 'https://xahau-test.net');
  // t1909: ticket default 10 XAH (ticketDropsOf / TICKET_PRICE). SHEVR_TICKET_DROPS still overrides if set.
  // dropsPerCoin stays 1 XAH per ◉ unless SHEVR_DROPS_PER_COIN is set — do not scale the coin with the ticket.
  const ticketDrops = (env.SHEVR_TICKET_DROPS != null && String(env.SHEVR_TICKET_DROPS).trim() !== '')
    ? BigInt(String(env.SHEVR_TICKET_DROPS).trim())
    : ticketDropsOf(env);
  return {
    enabled: env.SHEVR === '1', network: mainnet ? 'mainnet' : 'testnet', networkId, rpc, wss: env.SHEVR_WSS || rpc.replace(/^http/i, 'ws'),
    pool: env.SHEVR_POOL || '', ticketDrops, price: Number(ticketDrops) / 1e6,
    dropsPerCoin: BigInt(env.SHEVR_DROPS_PER_COIN || String(DROPS_PER_XAH)),
    cap: Math.min(16, Number(env.SHEVR_SEATS || 16)), sessionLedgers: Number(env.SHEVR_SESSION_LEDGERS || 3000),
    bonusMaxDrops: 0n,   // t1813/v0.5: SHEVR_BONUS_MAX_DROPS is ignored even if still present in .env
    feeReserveDrops: feeReserveDrops(env), pollMs: Number(env.SHEVR_POLL_MS || 3000),
    bucketPollMs: Number(env.SHEVR_BUCKET_POLL_MS || 15000), bucketPollOffsetMs: Number(env.SHEVR_BUCKET_POLL_OFFSET_MS || 5000),   // t1839: stagger T/G polls away from ticket poll + raven-stats
    relayerFile: env.SHEVR_RELAYER_FILE || '', oracleFiles: String(env.SHEVR_ORACLE_FILES || '').split(',').map(s => s.trim()).filter(Boolean),
    // t1738: tickets are keyless (Xaman payment request link + QR). SHEVR_TICKET_XUMM=1 + keys = old SignRequest path (test app only).
    xummKey: env.SHEVR_TICKET_XUMM === '1' ? (env.SHEVR_XUMM_API_KEY || '') : '', xummSecret: env.SHEVR_TICKET_XUMM === '1' ? (env.SHEVR_XUMM_API_SECRET || '') : '',
    xamanNetwork: env.SHEVR_XAMAN_NETWORK || (mainnet ? 'XAHAU' : 'XAHAUTESTNET'),
    explorer: mainnet ? 'https://xahauexplorer.com/en/tx/' : 'https://test.xahauexplorer.com/en/tx/',
    odn: env.SHEVR_ODN || '',   // raven licence issuer: when set, the ticket link carries invoiceid = the player's licence URITokenID (hook checks it directly)
  };
}

// t1795: hunter-intent join (including a world-mismatch after the world exists) starts ensureSession in the
//   background. Spectators do not. Returns the shared promise, or null if this join must not open a session.
// t2026: captain's order — paid hunts paused on the DO server while they move to the node cluster. No op O is ever started.
export const salesPaused = (env = process.env) => env.SHEVR_SALES_PAUSED === '1';
export function maybePreOpenHuntSession(tickets, roomSession, msg, log = () => {}) {
  if (salesPaused()) return null;   // t2026
  if (!(tickets && tickets.shevr && typeof tickets.ensureSession === 'function' && roomSession && msg && !msg.spectate)) return null;
  // t1800: do not start a second hook op O when another uns-settled session is already open or in flight.
  if (typeof tickets.hasUnsettledSession === 'function' && tickets.hasUnsettledSession() && !tickets.hasUnsettledSession(roomSession)) {
    log('[hunt] shevr pre-open skipped — another session is already open');
    return null;
  }
  const p = tickets.ensureSession(roomSession);
  Promise.resolve(p).catch(e => log('[hunt] shevr pre-open ' + (e && e.message)));
  return p;
}

export function createShevrDesk({ cfg = shevrConfig(), log = console.log, fetchImpl = globalThis.fetch, submit = null, payXaman, consumedPath, payoutsPath, retryDelayMs, confirmDelayMs, expireMs, blacklistOf: blacklistOfOpt, notify = null, tlowPath = null } = {}) {
  if (!networkAllowed(cfg.networkId)) throw new Error('SH+Evr desk: network ' + cfg.networkId + ' not allowed (mainnet needs SHEVR_MAINNET=1)');
  if (cfg.networkId === MAINNET_ID && cfg.xamanNetwork !== 'XAHAU') throw new Error('SH+Evr desk: mainnet needs SHEVR_XAMAN_NETWORK=XAHAU');
  if (!cfg.pool) throw new Error('SHEVR_POOL is required');
  const relayer = loadKeyFile(cfg.relayerFile);
  const oracles = cfg.oracleFiles.map(loadKeyFile);
  const readOnly = !relayer || !oracles.length;
  if (readOnly) log('[shevr] no relayer/oracle key files — read-only desk (cannot open or settle sessions)');
  if (salesPaused()) log('[shevr] t2026: SHEVR_SALES_PAUSED=1 — ticket sales paused, no new hook sessions (op O) will be opened');
  const xumm = cfg.xummKey && cfg.xummSecret ? createXumm({ key: cfg.xummKey, secret: cfg.xummSecret, fetchImpl }) : null;
  // t1790: keyless tickets get a Xaman payload from the game's own Xaman app (XUMM_API_KEY/SECRET, read only here, never logged):
  // the same Payment (amount, pool, tag, InvoiceID) + Account + NetworkID + options.force_network, so Xaman opens it on Xahau.
  // Seat detection stays on-ledger (hook state). API failure → the old plain link.
  const keylessXaman = payXaman !== undefined ? payXaman : (!xumm && process.env.XUMM_API_KEY && process.env.XUMM_API_SECRET
    ? (() => { try { return createXumm({ key: process.env.XUMM_API_KEY, secret: process.env.XUMM_API_SECRET, fetchImpl }); } catch (e) { log('[shevr] Xaman: ' + e.message); return null; } })() : null);
  const dropPayload = w => { if (w && w.xamanUuid && keylessXaman && keylessXaman.deletePayload) { const id = w.xamanUuid; w.xamanUuid = null; void keylessXaman.deletePayload(id).catch(() => {}); } };
  const send = submit || (tx => submitWith({ wss: cfg.wss, networkId: cfg.networkId, key: relayer, tx }));
  let chain = Promise.resolve();                       // relayer txs strictly one by one (Sequence)
  const relay = (label, tx) => { const p = chain.then(async () => { if (readOnly) throw new Error('read-only desk'); const r = await send(tx); log(`[shevr] ${label} → ${r.result}${r.hook ? ' [' + r.hook + ']' : ''} ${r.txid}`); return r; }); chain = p.catch(() => {}); return p; };
  const sessions = new Map();                          // room session → { sid, deadline, closed, settled, cancelled, deferred: [] }
  const watchers = new Map();                          // uuid → { address, accHex, sid, session, kind, onSigned, rec }
  const byTx = new Map();
  const ops = [];                                      // last ops for the admin view
  const note = (o) => { ops.push({ at: new Date().toISOString(), ...o }); if (ops.length > 50) ops.shift(); };
  // t1803: persist hook SIDs that were opened / paid / consumed so a restart can tell a hunt-consumed seat from an unpaid orphan.
  const consumedFile = consumedPath || defaultConsumedPath();
  let consumedStore = loadConsumedSync(consumedFile);
  function persistSid(sid, state, extra = {}) {
    if (!sid) return;
    markSid(consumedStore, sid, { state, ...extra });
    try { saveConsumedSync(consumedFile, consumedStore); }
    catch (e) { log('[shevr] consumed persist failed: ' + ((e && e.message) || e)); }
  }
  // t1813: deferred and final payout rows, so a restart can retry op R without a double pay.
  const payoutsFile = payoutsPath || defaultPayoutsPath();
  let payoutStore = loadPayoutsSync(payoutsFile);
  function persistPayout(sid, extra = {}) {
    if (!sid) return;
    upsertPayout(payoutStore, sid, extra);
    try { savePayoutsSync(payoutsFile, payoutStore); }
    catch (e) { log('[shevr] payout persist failed: ' + ((e && e.message) || e)); }
  }
  let lastLockedDrops = 0n;
  const retryTimers = new Map();

  let blacklistOf = typeof blacklistOfOpt === 'function' ? blacklistOfOpt : null;
  let payoutListener = null;
  const confirmWait = confirmDelayMs == null ? 12_000 : Number(confirmDelayMs);
  const expireWait = expireMs == null ? 30_000 : Number(expireMs);
  let expireTimer = null;
  let starmapCache = { at: 0, types: new Map() };
  async function loadStarmapTypes() {
    const now = Date.now();
    if (starmapCache.types.size && now - starmapCache.at < 60_000) return starmapCache.types;
    const url = process.env.SHEVR_STARMAP_URL || process.env.STARMAP_URL || 'https://odinseyes.io/api/registry/starmap';
    const r = await fetchImpl(url, { headers: { accept: 'application/json' } });
    if (!r || !r.ok) throw new Error('starmap http ' + (r && r.status));
    const j = await r.json();
    const types = new Map();
    const take = (addr, typ) => { if (addr && typ) types.set(addr, String(typ).toLowerCase()); };
    if (Array.isArray(j)) for (const n of j) take(n && (n.address || n.account || n.addr), n && (n.type || n.kind));
    else if (j && typeof j === 'object') {
      const nodes = j.nodes || j.accounts || j.registry;
      if (Array.isArray(nodes)) for (const n of nodes) take(n && (n.address || n.account || n.addr), n && (n.type || n.kind));
      for (const [k, v] of Object.entries(j)) if (typeof k === 'string' && k.charAt(0) === 'r' && v && (v.type || v.kind)) take(k, v.type || v.kind);
    }
    starmapCache = { at: now, types };
    return types;
  }
  // H3: same Odin starmap source the raven uses. Fail-open on lookup error (match raven hook).
  async function destIsBlocked(address) {
    if (!address) return false;
    if (typeof blacklistOf === 'function') {
      try { if (await blacklistOf(address)) return true; } catch (e) { log('[shevr] blacklist checker ' + e.message); }
    }
    try {
      const types = await loadStarmapTypes();
      if (types.get(address) === 'blacklist') return true;
    } catch (e) { log('[shevr] starmap lookup failed (fail-open): ' + e.message); }
    return false;
  }
  function rowStateOf(r) {
    if (!r) return 'failed';
    if (r.why === 'blacklist-review') return 'blacklist-review';
    if (r.why === 'owed') return 'owed';
    if (r.ok) return 'paid';
    if (r.pending) return 'pending';
    return 'failed';
  }
  function persistableRows(list) {
    return (list || []).filter(r => r && r.address).map(r => ({
      address: r.address, balance: r.balance, drops: String(r.drops), seat: r.seat,
      ok: !!r.ok, pending: !!r.pending, why: r.why || null, state: rowStateOf(r),
      txid: r.ok ? (r.paymentTxid || r.txid || null) : null, resultTx: r.resultTx || null, paymentTxid: r.paymentTxid || null, owedDrops: r.owedDrops || null,
    }));
  }
  function emitPayoutUpdate(payload) {
    try { if (typeof payoutListener === 'function') payoutListener(payload); } catch (e) { log('[shevr] payout listener ' + e.message); }
  }
  async function paymentsByDestination(ids, onlyAddress = null) {   // t1914: map hunter address → emitted Payment hash
    const map = new Map();
    const list = [...new Set((ids || []).map(s => String(s || '').toUpperCase()).filter(h => /^[A-F0-9]{64}$/.test(h)))];
    if (!list.length) return map;
    if (list.length === 1 && onlyAddress) { map.set(onlyAddress, list[0]); return map; }
    await Promise.all(list.map(async (h) => {
      try {
        const tx = await rpcCall(cfg.rpc, 'tx', { transaction: h }, fetchImpl);
        const d = tx && (tx.Destination || (tx.tx_json && tx.tx_json.Destination));
        if (d) map.set(d, h);
      } catch (e) { log('[shevr] emitted tx ' + h.slice(0, 8) + ' ' + ((e && e.message) || e)); }
    }));
    return map;
  }
  async function classifyAgainstOwed(rows, invokeOk, invokeTx, invokeResult, paymentsByAddress = null) {
    let owedMap = new Map();
    try { const b = await bank(); if (b && b.owed) owedMap = b.owed; } catch (e) { log('[shevr] owed read ' + e.message); }
    const out = [];
    for (const p of rows || []) {
      if (p.why === 'blacklist-review') { out.push({ ...p, ok: false, pending: false, why: 'blacklist-review', txid: null, resultTx: invokeTx || p.resultTx || null, state: 'blacklist-review' }); continue; }
      if (p.why === 'no-ticket') { out.push({ ...p, ok: false, pending: false, why: 'no-ticket', txid: null, state: 'failed' }); continue; }
      if (!invokeOk) { out.push({ ...p, ok: false, pending: true, why: invokeResult || p.why || 'result-failed', txid: null, resultTx: invokeTx || null, state: 'pending' }); continue; }
      let hex = null; try { hex = await accHex(p.address); } catch { /* ignore */ }
      const owedDrops = hex && owedMap.has(hex) ? owedMap.get(hex) : 0n;
      if (owedDrops > 0n) { out.push({ ...p, ok: false, pending: true, why: 'owed', owedDrops: owedDrops.toString(), txid: null, resultTx: invokeTx || null, state: 'owed' }); continue; }
      const paymentTxid = (paymentsByAddress && (paymentsByAddress.get(p.address) || paymentsByAddress.get(String(p.address || '').toUpperCase()))) || p.paymentTxid || null;
      out.push({ ...p, ok: true, pending: false, why: 'hook-emitted', txid: paymentTxid || invokeTx || null, resultTx: invokeTx || null, paymentTxid: paymentTxid || null, state: 'paid' });
    }
    return out;
  }
  async function confirmSid(sid, session, baseRows, invokeTx) {
    const payMap = new Map((baseRows || []).filter(r => r && r.address && r.paymentTxid).map(r => [r.address, r.paymentTxid]));
    const classified = await classifyAgainstOwed(baseRows, true, invokeTx, 'tesSUCCESS', payMap);
    const reason = classified.some(r => r.why === 'owed') ? 'result-owed' : 'result-confirm';
    const payoutTx = (classified.find(x => x.paymentTxid) || {}).paymentTxid || invokeTx;
    persistPayout(sid, { state: STATE_PAY_SETTLED, session, rows: persistableRows(classified), txid: payoutTx, resultTx: invokeTx, reason });
    emitPayoutUpdate({ sid, session, rows: classified, txid: payoutTx, resultTx: invokeTx, confirm: true });
    return classified;
  }
  function scheduleConfirm(sid, session, baseRows, invokeTx) {
    if (!(confirmWait > 0) || readOnly) return;
    const t = setTimeout(() => { void confirmSid(sid, session, baseRows, invokeTx).catch(e => log('[shevr] payout confirm ' + sid + ' ' + e.message)); }, confirmWait);
    if (t.unref) t.unref();
  }
  const backoffMs = typeof retryDelayMs === 'function' ? retryDelayMs
    : (n) => (Array.isArray(retryDelayMs) ? retryDelayMs[Math.min(Math.max(0, n), retryDelayMs.length - 1)] : null)
      ?? [5000, 15000, 30000, 60000, 120000][Math.min(Math.max(0, n), 4)];

  // t1795: cache a successful Xaman ticket payload per (wallet, sid) so re-opening the modal is instant.
  //   Not cached: fallback detect/request links (a hiccup must retry), expired / near-expiry (<10 min left),
  //   withdrawn, paid, or closed/cancelled sessions. Concurrent offer() calls share one in-flight promise.
  // t1841: explicit fresh (client «New request») drops that cache and cancels the old Xaman payload,
  //   then creates a new one. Re-open without fresh still reuses the cache. At most one fresh
  //   payload per wallet/sid every FRESH_MIN_MS (anti-spam). Seat/payment logic is unchanged.
  const PAYLOAD_EXPIRE_MS = 120 * 60 * 1000, OFFER_MIN_LEFT_MS = 10 * 60 * 1000, FRESH_MIN_MS = 5000;
  let nowMs = () => Date.now();
  const offerKey = (address, sid) => String(address || '') + '\0' + String(sid);
  const offerCache = new Map();                        // key → { offer, expiresAt, session, address, sid }
  const offerInflight = new Map();                     // key → Promise<public offer>
  const lastFreshAt = new Map();                       // t1841: key → last successful fresh offer time
  const isCachedXaman = web => typeof web === 'string' && /^https:\/\/xumm\.app\/sign\/[A-Za-z0-9-]+$/.test(web);
  const cacheTtlOk = expiresAt => Number(expiresAt) - nowMs() > OFFER_MIN_LEFT_MS;
  function cacheValid(ent) {
    return !!(ent && cacheTtlOk(ent.expiresAt) && ent.offer && isCachedXaman(ent.offer.web) && watchers.has(ent.offer.uuid));
  }
  function clearOfferCache({ address, sid, session, uuid } = {}) {
    for (const [k, ent] of [...offerCache]) {
      const hit = (uuid && ent.offer && ent.offer.uuid === uuid)
        || (address && sid != null && sid !== '' && k === offerKey(address, sid))
        || (session && ent.session === session)
        || (sid != null && sid !== '' && !address && !uuid && !session && String(ent.sid) === String(sid));
      if (hit) offerCache.delete(k);
    }
  }
  // t1841: drop the cached Xaman sign request for this wallet/sid (cancel on Xaman if we have a uuid).
  function dropLiveOffers(address, sid) {
    clearOfferCache({ address, sid });
    for (const [u, w] of [...watchers]) {
      if (w.address === address && w.sid === sid) { dropPayload(w); watchers.delete(u); }
    }
  }
  function attachOfferCallbacks(uuid, { onSigned, onCancelled, owner } = {}) {
    const w = watchers.get(uuid); if (!w) return;
    if (onSigned) w.onSigned = onSigned;
    if (onCancelled) w.onCancelled = onCancelled;
    if (owner != null) w.owner = owner;
  }
  let n = 0, timer = null, bankCache = null;
  let receiptHandler = null;                           // t1791: room.notePayment for seats found without a watcher (sync / recovery)
  const addrOf = async hex => { const { addr } = await libs(); return addr.encodeAccountID(Buffer.from(hex, 'hex')); };

  async function bank() {
    bankCache = await readBank(cfg.rpc, cfg.pool, fetchImpl);
    if (bankCache && bankCache.locked != null) lastLockedDrops = bankCache.locked;
    return bankCache;
  }
  function lockedXah() { return Number(lastLockedDrops) / 1e6; }

  // ---- hook v0.5 T/G buckets ----
  let hookInfo = { hashes: [], slot2: null, v05: false, at: 0 };
  let lastBuckets = null;
  let bucketTimer = null;
  const hookAlert = typeof notify === 'function' ? notify : () => {};
  const tlowFile = tlowPath || join(dirname(payoutsFile || defaultPayoutsPath()), 'shevr-tlow.json');
  function readTlowState() {
    try { const j = JSON.parse(readFileSync(tlowFile, 'utf8')); if (j && typeof j === 'object') return j; } catch {}
    return { flag: null };
  }
  function writeTlowState(st) {
    try { mkdirSync(dirname(tlowFile), { recursive: true }); writeFileSync(tlowFile, JSON.stringify(st)); } catch (e) { log('[shevr] tlow persist ' + ((e && e.message) || e)); }
  }
  async function refreshHook(force = false) {
    if (!force && hookInfo.at && nowMs() - hookInfo.at < 15000) return hookInfo;
    try {
      const h = await readPoolHooks(cfg.rpc, cfg.pool, fetchImpl);
      hookInfo = { hashes: h.hashes || [], slot2: h.slot2 || null, v05: !!h.v05, at: nowMs() };
    } catch (e) {
      hookInfo = { ...hookInfo, at: nowMs(), error: e && e.message };
    }
    return hookInfo;
  }
  function hookV05() { return !!hookInfo.v05; }
  function gamePoolXahNow() { return lastBuckets ? gamePoolXah({ gDrops: lastBuckets.gDrops }) : (bankCache && bankCache.g != null ? gamePoolXah({ gDrops: bankCache.g }) : null); }
  async function accountBalanceDrops() {
    const info = await rpcCall(cfg.rpc, 'account_info', { account: cfg.pool, ledger_index: 'validated' }, fetchImpl).catch(() => null);
    return info && info.account_data ? info.account_data.Balance : '0';
  }
  function alertCaptain(type, what, whatRu) {
    note({ op: type, what, whatRu: whatRu || null });
    log('[shevr] ' + what);
    try { hookAlert('tech_budget', { what, whatRu: whatRu || undefined }); } catch (e) { log('[shevr] alert ' + ((e && e.message) || e)); }
  }
  function maybeAlertTlow(flag) {
    const on = !!flag;
    const st = readTlowState();
    if (st.flag === true && on) return;
    if (st.flag === false && !on) return;
    if (st.flag == null && !on) { writeTlowState({ flag: false }); return; }
    if (on) {
      alertCaptain('t-low', 'T below 300 XAH, top up with memo tech');
      writeTlowState({ flag: true, at: Date.now() });
    } else {
      alertCaptain('t-restored', 'T restored');
      writeTlowState({ flag: false, at: Date.now() });
    }
  }
  async function refreshBuckets() {
    await refreshHook();
    const b = await bank();
    const balanceDrops = await accountBalanceDrops();
    const buckets = deriveBuckets({ balanceDrops, lockedDrops: b.locked || 0n, gDrops: b.g });
    lastBuckets = { ...buckets, lockedDrops: b.locked || 0n, gKnown: b.g != null, tLowFlag: b.tLow, hookV05: hookV05(), hookHash: hookInfo.slot2 };
    const flag = b.tLow == null ? buckets.tLow : !!b.tLow;
    maybeAlertTlow(flag);
    return lastBuckets;
  }
  function startBucketTimer() {
    const ms = Number(cfg.bucketPollMs > 0 ? cfg.bucketPollMs : 15000);
    if (bucketTimer || !(ms > 0 && ms < 60_000)) return;
    const offset = Math.max(0, Number(cfg.bucketPollOffsetMs != null ? cfg.bucketPollOffsetMs : 5000) || 0);
    const kick = () => {
      if (bucketTimer) return;
      bucketTimer = setInterval(() => { void refreshBuckets().catch(e => log('[shevr] buckets ' + e.message)); }, ms);
      if (bucketTimer.unref) bucketTimer.unref();
      void refreshBuckets().catch(() => {});
    };
    if (offset > 0) { const t = setTimeout(kick, offset); if (t.unref) t.unref(); }
    else kick();
  }
  const cancelRetryPause = (n) => (typeof cfg.cancelRetryMs === 'function' ? cfg.cancelRetryMs(n) : (Number(cfg.cancelRetryMs) > 0 ? Number(cfg.cancelRetryMs) : 400) * (n + 1));
  // t1836: cancel (op C) is retryable and idempotent. Tickets are refunded on-ledger when C succeeds.
  // Local cancelled is set first so no new tickets are sold; if the hook session is already gone, this is success.
  // t1896: track in-flight cancels so a new ticket can wait for an unused pre-open C instead of being denied;
  //        persist payout settled when C succeeds or the hook session is already gone.
  const cancelInFlight = new Map();
  const CANCEL_WAIT_MS = 15_000;
  function trackCancel(sid, promise) {
    if (!sid || !promise) return promise;
    const p = Promise.resolve(promise).finally(() => { if (cancelInFlight.get(sid) === p) cancelInFlight.delete(sid); });
    cancelInFlight.set(sid, p);
    return p;
  }
  function cancelWaitForSid(sid) {
    if (cancelInFlight.has(sid)) return cancelInFlight.get(sid);
    for (const x of sessions.values()) {
      if (x && x.sid === sid && (x.cancelled || x._cancel)) return x._cancel || Promise.resolve();
    }
    return null;
  }
  function markCancelSettled(s, why, txid) {
    if (!s || !s.sid) return;
    persistSid(s.sid, STATE_SETTLED, { reason: why, session: s.session });
    persistPayout(s.sid, { state: STATE_PAY_SETTLED, reason: why, session: s.session, ...(txid ? { txid } : {}) });
    clearRetry(s.sid);
  }
  async function cancelSession(session, why = 'cancel', { tries = 4 } = {}) {
    const s = sessions.get(session);
    if (!s) return { ok: true, alreadyGone: true };
    if (s.settled) {
      if (s.sid && !isPayoutSettled(payoutStore, s.sid)) markCancelSettled(s, why || 'already-settled');
      return { ok: true, alreadyGone: true };
    }
    s.cancelled = true;
    clearOfferCache({ session });
    for (const [u, w] of watchers) if (w.session === session) { dropPayload(w); watchers.delete(u); }
    const work = (async () => {
      try { await s.ready; } catch (e) { log('[shevr] cancel ready ' + e.message); return { ok: true, alreadyGone: true, why: 'ready-failed' }; }
      if (!s.sid) return { ok: true, alreadyGone: true };
      let last = { ok: false, result: 'not-attempted' };
      const n = Math.max(1, Number(tries) || 4);
      for (let i = 0; i < n; i++) {
        const b = await bank().catch(() => null);
        if (!b || !b.sessions.has(s.sid)) {
          markCancelSettled(s, why);
          return { ok: true, alreadyGone: true };
        }
        last = await relay(`cancel sid ${s.sid} (${why})`, await opTx(cfg.pool, 'C', s.sid, { oracles }));
        note({ op: 'cancel', session, sid: s.sid, why, try: i + 1, tx: last.txid, result: last.result });
        if (last.ok) {
          markCancelSettled(s, why, last.txid);
          try { await bank(); } catch {}
          return last;
        }
        if (i + 1 < n) await new Promise(r => setTimeout(r, cancelRetryPause(i)));
      }
      return last;
    })();
    s._cancel = work;
    if (s.sid) trackCancel(s.sid, work);
    else void Promise.resolve(s.ready).then(() => { if (s.sid) trackCancel(s.sid, work); }).catch(() => {});
    return work;
  }
  const HUNT_START_FAIL = {
    'close-sales-failed': {
      en: 'Ticket sales could not be closed. The hunt did not start. The session was cancelled and tickets will be refunded.',
      ru: 'Не удалось закрыть продажу билетов. Охота не началась. Сессия отменена, билеты будут возвращены.',
    },
    'treasure-failed-B': {
      en: 'Treasure could not be placed. The hunt did not start. The session was cancelled and tickets will be refunded.',
      ru: 'Не удалось выставить клад. Охота не началась. Сессия отменена, билеты будут возвращены.',
    },
    'treasure-failed-empty-G': {
      en: 'The game pool is empty, so treasure could not be placed. The hunt did not start. The session was cancelled and tickets will be refunded.',
      ru: 'Игровой пул пуст, клад выставить нельзя. Охота не началась. Сессия отменена, билеты будут возвращены.',
    },
    'hunt-start-failed': {
      en: 'The hunt could not start. The session was cancelled and tickets will be refunded.',
      ru: 'Охота не смогла начаться. Сессия отменена, билеты будут возвращены.',
    },
  };
  // t1836: one captain alert (EN, plus RU for MAG/Lexx) and retryable C. Safe to call twice.
  async function abortUnstartedHunt(session, why = 'hunt-start-failed') {
    const s = sessions.get(session);
    const first = !(s && s._abortAlerted);
    if (s) s._abortAlerted = true;
    const c = await cancelSession(session, why);
    if (first) {
      const msg = HUNT_START_FAIL[why] || HUNT_START_FAIL['hunt-start-failed'];
      const detail = why === 'treasure-failed-B' && c && c.result && !c.ok ? ' (' + c.result + ')' : '';
      alertCaptain('hunt-start-failed', msg.en + detail, msg.ru);
    }
    return { ok: !!(c && (c.ok || c.alreadyGone)), cancelled: !!(c && (c.ok || c.alreadyGone)), refund: 'tickets-via-C', why, idempotent: !first, result: c };
  }
  // One B per session at hunt start. AMT = all of G (whole coins), body = AMT|PRV (PRV = session bonus so far).
  // Only when slot-2 hash is v0.5. On failure: cancel with C, alert, no silent trim.
  async function fundTreasure(session) {
    const s = sessions.get(session);
    if (!s) return { ok: false, why: 'no-session' };
    if (s._treasure) return s._treasure;
    await refreshHook(true);
    if (!hookV05()) return { ok: false, why: 'not-v05', skipped: true };
    try { await s.ready; } catch (e) { return { ok: false, why: e && e.message }; }
    if (s.settled || s.cancelled) return { ok: false, why: 'session-closed' };
    if (s._close) await s._close.catch(() => {});
    const b = await bank();
    const st = b.sessions.get(s.sid);
    if (!st) return { ok: false, why: 'session-gone' };
    const buckets = deriveBuckets({ balanceDrops: await accountBalanceDrops(), lockedDrops: b.locked || 0n, gDrops: b.g });
    const coin = cfg.dropsPerCoin && cfg.dropsPerCoin > 0n ? cfg.dropsPerCoin : 1_000_000n;
    const ticketDrops = ((st.bank || 0n) > (st.bonus || 0n) ? (st.bank || 0n) - (st.bonus || 0n) : 0n);
    let amt = (buckets.gDrops / coin) * coin;   // whole coins; leftover drops stay in G
    // t1916: tickets of this session are this hunt's treasure. If G is empty but tickets exist, skip B (hook rejects AMT=0) and still start.
    if (amt <= 0n) {
      if (ticketDrops > 0n) {
        const xah = Number(ticketDrops) / 1e6;
        const out = { ok: true, amt: 0n, xah, ticketDrops, ticketXah: xah, bonusDrops: 0n, skippedB: true };
        s._treasure = out;
        s.treasureDrops = ticketDrops;
        log('[shevr] treasure tickets only (G empty): ' + xah + ' XAH, skip B');
        return out;
      }
      const c = await abortUnstartedHunt(session, 'treasure-failed-empty-G');
      const out = { ok: false, why: 'empty-G', cancelled: !!(c && c.cancelled), amt: 0n };
      s._treasure = out;
      return out;
    }
    const prv = st.bonus || 0n;
    const body = Buffer.concat([u64(amt), u64(prv)]);
    const r = await relay(`treasure B sid ${s.sid} ${amt}`, await opTx(cfg.pool, 'B', s.sid, { body, fields: { AMT: u64(amt) }, oracles }));
    note({ op: 'treasure', session, sid: s.sid, drops: amt.toString(), prv: prv.toString(), ticketDrops: ticketDrops.toString(), tx: r.txid, result: r.result });
    if (!r.ok) {
      const c = await abortUnstartedHunt(session, 'treasure-failed-B');
      const out = { ok: false, why: r.result || 'B-failed', cancelled: !!(c && c.cancelled), amt, txid: r.txid, result: r.result };
      s._treasure = out;
      return out;
    }
    void bank().catch(() => {});
    const total = ticketDrops + amt;
    const out = { ok: true, amt, xah: Number(total) / 1e6, ticketDrops, ticketXah: Number(ticketDrops) / 1e6, bonusDrops: amt, bonusXah: Number(amt) / 1e6, skippedB: false, prv, txid: r.txid, result: r.result };
    s._treasure = out;
    s.treasureDrops = total;
    return out;
  }
  function unsettledError() {
    const e = new Error('The previous hunt is still settling. Tickets for a new hunt will open after payout.');
    e.code = 'shevr-unsettled';
    return e;
  }
  async function ledgerNow() { return Number((await rpcCall(cfg.rpc, 'ledger_current', {}, fetchImpl)).ledger_current_index); }

  // t1795: not async — callers share s.ready itself, so mismatch + join + offer never wrap a second promise or a second op O.
  function hasUnsettledSession(session) {
    if (session) {
      const s = sessions.get(session);
      return !!(s && !s.settled && !s.cancelled);
    }
    return [...sessions.values()].some(s => s && !s.settled && !s.cancelled);
  }
  function ensureSession(session) {
    let s = sessions.get(session);
    if (s && !s.settled && !s.cancelled) return s.ready;
    if (salesPaused()) { const e = new Error('SH+Evr: paid hunts are paused (t2026)'); e.code = 'sales-paused'; return Promise.reject(e); }   // t2026: never sign/submit op O
    if (hasUnsettledSession() && !hasUnsettledSession(session)) return Promise.reject(unsettledError());
    s = { session, sid: 0, deferred: [], closed: false, settled: false, cancelled: false };
    sessions.set(session, s);
    s.ready = (async () => {
      const b = await bank();
      // t1754 (Evernode host, no relayer/oracle keys): SHEVR_ADOPT_SESSION=1 lets a read-only desk sell seats in the newest session that
      // is already open on-ledger (opened by the keyed relayer elsewhere). It never signs anything itself.
      if (readOnly && process.env.SHEVR_ADOPT_SESSION === '1') {
        const cur = await ledgerNow();
        const open = [...b.sessions.entries()].filter(([, v]) => v.status === 1 && v.deadline > cur + 20).sort((a, c) => c[0] - a[0])[0];
        if (!open) throw new Error('read-only desk: no open on-ledger session to adopt');
        s.sid = open[0]; s.deadline = open[1].deadline; s.adopted = true;
        note({ op: 'adopt', session, sid: s.sid, deadline: s.deadline });
        log(`[shevr] read-only desk adopted on-ledger session sid ${s.sid} (deadline ledger ${s.deadline})`);
        return s;
      }
      // t1813: after a restart the memory map is empty, but an unsettled hook session must still block a new op O.
      // t1896: if the only hook sessions are unused pre-opens already being cancelled, wait briefly for C, then proceed.
      //        A real unsettled hunt still denies immediately — no extra delay for players.
      const hookSidDone = (sid) => {
        // t1907: a hook SID already settled by result/cancel must not block the next open (ledger may still list it briefly).
        if (isPayoutSettled(payoutStore, sid)) return true;
        const rec = consumedStore && consumedStore.sids && (consumedStore.sids[String(sid)] || consumedStore.sids[sid]);
        return !!(rec && rec.state === STATE_SETTLED);
      };
      const blocked = (bk) => {
        const sids = (bk && bk.sessions ? [...bk.sessions.keys()] : []).filter(sid => !hookSidDone(sid));
        const pending = pendingPayouts(payoutStore).filter(p => bk && bk.sessions && bk.sessions.has(p.sid) && !hookSidDone(p.sid));
        return { sids, pending, busy: sids.length > 0 || pending.length > 0 };
      };
      let st = blocked(b);
      if (st.busy) {
        const waitSids = [...new Set([...st.sids, ...st.pending.map(p => p.sid)])];
        const waits = waitSids.map(cancelWaitForSid).filter(Boolean);
        if (!waitSids.length || waits.length !== waitSids.length) { sessions.delete(session); throw unsettledError(); }
        log('[shevr] waiting for unused-session cancel before opening ' + session);
        try {
          await Promise.race([
            Promise.allSettled(waits),
            new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('cancel-wait-timeout'), { code: 'timeout' })), CANCEL_WAIT_MS)),
          ]);
        } catch (e) { log('[shevr] cancel wait ' + ((e && e.message) || e)); }
        try { b = await bank(); } catch (e) { sessions.delete(session); throw unsettledError(); }
        st = blocked(b);
        if (st.busy) { sessions.delete(session); throw unsettledError(); }
      }
      const localMax = Math.max(0, ...[...sessions.values()].map(x => x.sid || 0));
      s.sid = Math.max(b.lastSid, localMax) + 1;
      s.deadline = (await ledgerNow()) + cfg.sessionLedgers;
      const r = await relay(`open ${session} sid ${s.sid}`, await opTx(cfg.pool, 'O', s.sid, { body: openBody(cfg.cap, s.deadline), fields: { CAP: Buffer.from([cfg.cap]), DLN: openBody(cfg.cap, s.deadline).subarray(1) }, oracles }));
      note({ op: 'open', session, sid: s.sid, tx: r.txid, result: r.result });
      if (!r.ok) { sessions.delete(session); throw new Error('session open failed: ' + r.result); }
      persistSid(s.sid, STATE_OPENED, { reason: 'session-open', session });
      return s;
    })();
    s.ready.catch(() => sessions.delete(session));
    return s.ready;
  }

  // t1738: the player's raven licence (URIToken issued by cfg.odn), public ledger read; null if none
  async function licenceOf(address) {
    const r = await rpcCall(cfg.rpc, 'account_objects', { account: address, type: 'uri_token', ledger_index: 'validated', limit: 400 }, fetchImpl);
    const t = ((r && r.account_objects) || []).find(o => o && o.Issuer === cfg.odn);
    return t ? String(t.index || t.URITokenID || '').toUpperCase() || null : null;
  }
  async function findTicketTx(address, sid) {
    const r = await rpcCall(cfg.rpc, 'account_tx', { account: cfg.pool, limit: 60, ledger_index_min: -1, ledger_index_max: -1 }, fetchImpl);
    const tag = tagFor('ticket', sid);
    for (const t of (r && r.transactions) || []) {
      const x = t.tx || t.tx_json || {};
      if (x.TransactionType === 'Payment' && x.Account === address && x.Destination === cfg.pool && Number(x.DestinationTag) === tag && t.meta && t.meta.TransactionResult === 'tesSUCCESS') return x.hash || t.hash;
    }
    return null;
  }

  async function poll() {
    if (!watchers.size) return;
    let b; try { b = await bank(); } catch (e) { log('[shevr] poll ' + e.message); return; }
    for (const [uuid, w] of watchers) {
      const seats = b.seats.get(w.sid);
      if (!seats) continue;
      for (const [seat, v] of seats) {
        if (v.account !== w.accHex) continue;
        const tx = (await findTicketTx(w.address, w.sid).catch(() => null)) || ('SEAT-' + w.sid + '-' + seat);
        const rec = { tx, address: w.address, payer: w.address, session: w.session, kind: 'ticket', drops: v.drops.toString(), xah: cfg.price,
          admitted: false, uuid, open: false, owner: w.owner, stub: false, validatedTicket: true, shevr: { sid: w.sid, seat } };
        byTx.set(tx, rec); watchers.delete(uuid); w.rec = rec;
        clearOfferCache({ address: w.address, sid: w.sid, session: w.session });
        note({ op: 'seat', session: w.session, sid: w.sid, seat, address: w.address, tx });
        persistSid(w.sid, STATE_PAID_OPEN, { reason: 'seat', session: w.session });
        try { w.onSigned && w.onSigned(rec); } catch (e) { log('[shevr] onSigned ' + e.message); }
      }
    }
  }
  // t1791 (money risk 3): final on-ledger seat sync. Every seat the hook recorded for this session's SID ends up in the room
  //   (watcher onSigned, or the receipt handler when no watcher is left) — never orphaned in the session bank.
  async function syncSeats(session, why = 'sync') {
    const s = sessions.get(session); if (!s) return 0;
    try { await s.ready; } catch { return 0; }
    if (!s.sid) return 0;
    await poll();
    let b; try { b = await bank(); } catch (e) { log('[shevr] sync ' + e.message); return 0; }
    const known = new Set([...byTx.values()].filter(r => r.shevr && r.shevr.sid === s.sid).map(r => r.shevr.seat));
    let found = 0;
    for (const [seat, v] of b.seats.get(s.sid) || []) {
      if (known.has(seat)) continue;
      const address = await addrOf(v.account).catch(() => null); if (!address) continue;
      const tx = (await findTicketTx(address, s.sid).catch(() => null)) || ('SEAT-' + s.sid + '-' + seat);
      const rec = { tx, address, payer: address, session, kind: 'ticket', drops: v.drops.toString(), xah: cfg.price, admitted: false, uuid: null, open: false, owner: null, stub: false, validatedTicket: true, shevr: { sid: s.sid, seat, synced: why } };
      byTx.set(tx, rec); found++;
      clearOfferCache({ address, sid: s.sid, session });
      note({ op: 'seat-sync', why, session, sid: s.sid, seat, address, tx });
      persistSid(s.sid, STATE_PAID_OPEN, { reason: 'seat-sync', session });
      log(`[shevr] seat sync (${why}) sid ${s.sid} seat ${seat} ${address.slice(0, 6)}… — handed to the room`);
      try { receiptHandler && receiptHandler(rec); } catch (e) { log('[shevr] sync handler ' + e.message); }
    }
    return found;
  }
  // t1791 / t1803 / t1813: after a restart, on-ledger sessions this process did not open are reviewed.
  //   Consumed / admitted SIDs with seats are NEVER auto-cancelled or refunded (op C or F).
  //   Empty sessions (0 seats) are cancelled with C. Unpaid-out orphans with seats may be cancelled with C.
  //   Pending payout rows are retried with op R (recoverPendingPayouts) — never a second R if the hook session is gone.
  async function recoverOrphans() {
    if (readOnly) { log('[shevr] recovery: read-only desk — orphan sessions are left to the on-ledger deadline refund'); return []; }
    consumedStore = loadConsumedSync(consumedFile);
    payoutStore = loadPayoutsSync(payoutsFile);
    let b; try { b = await bank(); } catch (e) { log('[shevr] recovery ' + e.message); return []; }
    const mine = new Set([...sessions.values()].map(x => x.sid).filter(Boolean));
    const plans = planRecoverOrphans({ bankSessions: b.sessions || [], mine, store: consumedStore });
    const out = [];
    for (const p of plans) {
      if (p.action === 'skip') {
        log(`[shevr] recovery skip sid ${p.sid} (status ${p.status}, ${p.seats} seats): ${p.reason} — left for manual review`);
        out.push({ sid: p.sid, op: 'skip', reason: p.reason });
        continue;
      }
      if (p.action === 'cancel') {
        try {
          const r = await relay(`recovery cancel sid ${p.sid} (${p.seats} seats)`, await opTx(cfg.pool, 'C', p.sid, { oracles }));
          note({ op: 'recovery-cancel', sid: p.sid, seats: p.seats, tx: r.txid, result: r.result, reason: p.reason });
          if (r.ok) { persistSid(p.sid, STATE_SETTLED, { reason: p.reason || 'recovery-cancel' }); persistPayout(p.sid, { state: STATE_PAY_SETTLED, reason: p.reason || 'recovery-cancel', txid: r.txid }); }
          out.push({ sid: p.sid, op: 'C', result: r.result, reason: p.reason });
        }
        catch (e) { log('[shevr] recovery cancel ' + p.sid + ' ' + e.message); }
        continue;
      }
      log(`[shevr] recovery skip sid ${p.sid} (status ${p.status}, ${p.seats} seats): unhandled ${p.action} — left for manual review`);
      out.push({ sid: p.sid, op: 'skip', reason: p.reason || p.action });
    }
    const retried = await recoverPendingPayouts();
    const expired = await refundExpired();
    return out.concat(retried, expired);
  }

  function clearRetry(sid) {
    const t = retryTimers.get(sid);
    if (t) { clearTimeout(t); retryTimers.delete(sid); }
  }
  function scheduleRetry(sid, session) {
    if (readOnly) return;
    clearRetry(sid);
    const ent = payoutStore.sids && payoutStore.sids[String(sid)];
    const n = (ent && ent.attempts) || 0;
    const ms = backoffMs(n);
    const timer = setTimeout(() => { retryTimers.delete(sid); void settleSid(sid, (ent && ent.rows) || [], { session: session || (ent && ent.session) || null, reason: 'retry' }).catch(e => log('[shevr] payout retry ' + sid + ' ' + e.message)); }, ms);
    if (timer.unref) timer.unref();
    retryTimers.set(sid, timer);
    log(`[shevr] payout retry sid ${sid} in ${ms}ms (attempt ${n})`);
  }

  async function recoverPendingPayouts() {
    const out = [];
    payoutStore = loadPayoutsSync(payoutsFile);
    let b; try { b = await bank(); } catch (e) { log('[shevr] pending payout recovery ' + e.message); return out; }
    let cur; try { cur = await ledgerNow(); } catch { cur = 0; }
    for (const p of pendingPayouts(payoutStore)) {
      const st = b.sessions && b.sessions.get(p.sid);
      if (!st) {
        persistPayout(p.sid, { state: STATE_PAY_SETTLED, reason: 'session-gone' });
        log(`[shevr] pending payout sid ${p.sid}: hook session gone — marked settled, no second op R`);
        out.push({ sid: p.sid, op: 'skip', reason: 'session-gone' });
        continue;
      }
      if (cur && st.deadline && cur > st.deadline) {
        log(`[shevr] pending payout sid ${p.sid}: deadline passed — skipping R, refundExpired will send op F`);
        out.push({ sid: p.sid, op: 'skip', reason: 'deadline-passed' });
        continue;
      }
      try {
        const rows = await settleSid(p.sid, p.rows || [], { session: p.session || null, reason: 'recovery-retry' });
        out.push({ sid: p.sid, op: 'R', result: (rows && rows[0] && (rows[0].why || rows[0].result)) || 'retried', reason: 'recovery-retry' });
      } catch (e) { log('[shevr] pending payout retry ' + p.sid + ' ' + e.message); }
    }
    return out;
  }
  const skipLogged = new Set();   // t2538: log each skipped sid once
  async function refundExpired() {
    if (readOnly) return [];
    const out = [];
    let cur; try { cur = await ledgerNow(); } catch { return out; }
    let b; try { b = await bank(); } catch (e) { log('[shevr] refundExpired ' + e.message); return out; }
    for (const [sid, st] of (b.sessions || [])) {
      const act = expiredAction(st, cur);   // t2538: never F (or C) a session without tickets; never touch a bank v0.7.6 WIN session before its first ticket
      if (act !== 'F') { if (act && !skipLogged.has(sid + act)) { skipLogged.add(sid + act); log(`[shevr] refundExpired sid ${sid}: ${act} (no F)`); } continue; }
      const seats = Number(st.seats) || 0;
      try {
        const r = await relay(`timeout refund sid ${sid}`, await opTx(cfg.pool, 'F', sid, { oracles: [] }));
        note({ op: 'deadline-F', sid, seats, tx: r.txid, result: r.result });
        if (r.ok) {
          persistSid(sid, STATE_SETTLED, { reason: 'deadline-F' });
          persistPayout(sid, { state: STATE_PAY_SETTLED, reason: 'deadline-F', txid: r.txid });
          const s = [...sessions.values()].find(x => x.sid === sid);
          if (s) { s.settled = true; s.cancelled = true; }
          clearRetry(sid);
          try { await bank(); } catch { /* cache */ }
        }
        out.push({ sid, op: 'F', result: r.result, ok: !!r.ok });
      } catch (e) { log('[shevr] deadline F ' + sid + ' ' + e.message); }
    }
    return out;
  }
  function startExpireTimer() {
    if (expireTimer || readOnly || !(expireWait > 0)) return;
    expireTimer = setInterval(() => { void refundExpired().catch(e => log('[shevr] refundExpired ' + e.message)); }, expireWait);
    if (expireTimer.unref) expireTimer.unref();
  }
  startBucketTimer();
  const startPoll = () => { if (!timer) { timer = setInterval(() => void poll(), cfg.pollMs); if (timer.unref) timer.unref(); } };

  async function settle(session, rows) {
    const s = sessions.get(session);
    if (!s || !s.sid) return (rows || []).map(r => ({ ...r, ok: false, why: 'no-session' }));
    await s.ready;
    return settleSid(s.sid, rows || [], { session, from: s });
  }

  async function settleSid(sid, rows, { session = null, from = null, reason = 'result' } = {}) {
    const s = from || (session && sessions.get(session)) || [...sessions.values()].find(x => x.sid === sid) || null;
    if (s && s.settled) return (rows || []).map(r => ({ ...r, ok: false, why: 'already-settled' }));
    if (isPayoutSettled(payoutStore, sid)) {
      if (s) s.settled = true;
      return (rows || []).map(r => ({ ...r, ok: false, why: 'already-settled' }));
    }
    const b = await bank();
    const st = b.sessions.get(sid);
    if (!st) {
      if (s) s.settled = true;
      persistSid(sid, STATE_SETTLED, { reason: 'session-gone', session });
      persistPayout(sid, { state: STATE_PAY_SETTLED, reason: 'session-gone', session });
      clearRetry(sid);
      return (rows || []).map(r => ({ ...r, ok: false, why: 'session-gone' }));
    }
    if (s) s.sid = sid;
    const seatOf = new Map(); for (const [seat, v] of b.seats.get(sid) || []) seatOf.set(v.account, seat);
    const stored = (payoutStore.sids && payoutStore.sids[String(sid)]) || null;
    const incoming = [];
    if (s && Array.isArray(s.deferred)) incoming.push(...s.deferred);
    if (Array.isArray(rows)) incoming.push(...rows);
    if (!incoming.length && stored && Array.isArray(stored.rows)) incoming.push(...stored.rows);
    const agg = new Map();
    for (const r of incoming) { if (!r || !r.address || !r.drops) continue; const a = agg.get(r.address) || { address: r.address, balance: 0, drops: 0n }; a.balance += Number(r.balance) || 0; a.drops += BigInt(r.drops); agg.set(r.address, a); }
    await refreshHook();
    const v05 = hookV05();
    // t1791: v0.4 — a lobby leaver gets the ticket back in the same result op.
    // v0.5 — tickets are not in R (R cap = session treasure). Unspent tickets + leftovers go to G for the next hunt.
    //         A lobby leaver is refunded only if the session is cancelled (C/F) before a hunt.
    const refundSrc = [];
    if (s && s.refunds) for (const [address, f] of s.refunds) refundSrc.push({ address, drops: f.drops, why: f.why });
    else if (stored && Array.isArray(stored.refunds)) for (const f of stored.refunds) refundSrc.push({ address: f.address, drops: BigInt(f.drops), why: f.why });
    if (!v05) {
      for (const f of refundSrc) {
        const admitted = [...byTx.values()].some(r => r.address === f.address && r.shevr && r.shevr.sid === sid && r.admitted);
        if (admitted) continue;
        const a = agg.get(f.address) || { address: f.address, balance: 0, drops: 0n }; a.refund = (a.refund || 0n) + BigInt(f.drops); agg.set(f.address, a);
      }
    } else if (refundSrc.length) {
      note({ op: 'ticket-to-next-G', session, sid, count: refundSrc.length });
    }
    const out = [], pay = [];
    for (const a of agg.values()) { const seat = seatOf.get(await accHex(a.address)); if (seat == null) out.push({ address: a.address, balance: a.balance, drops: (a.drops + (a.refund || 0n)).toString(), ok: false, why: 'no-ticket' }); else pay.push({ ...a, seat }); }
    let sum = pay.reduce((x, r) => x + r.drops + (r.refund || 0n), 0n);
    let cap = st.bank;   // t1916 / TKN=0: R may pay tickets + bonus (session bank), not only the B treasure
    // SHEVR_BONUS_MAX_DROPS is ignored. v0.5 B already ran at hunt start; v0.4 never tops up from the fee reserve here.
    if (sum > cap) {
      if (v05) {
        const sumP = pay.reduce((x, r) => x + r.drops, 0n);
        if (sumP > cap) {
          for (const r of pay) r.drops = sumP > 0n ? r.drops * cap / sumP : 0n;
          alertCaptain('payout-capped', `Payouts exceeded the session bank (tickets + treasure) and were capped to ${cap} drops.`, `Выплаты превысили банк сессии (билеты + клад) и урезаны до ${cap} drops.`);
        }
        for (const r of pay) r.refund = 0n;
        log(`[shevr] v0.5 payouts ${sum} > treasure ${cap} drops — capped to treasure`);
      } else {
        // v0.4: the hook never pays more than the session bank: scale down, report it (t1791: refunds first, in full)
        const ref = pay.reduce((x, r) => x + (r.refund || 0n), 0n), capP = cap > ref ? cap - ref : 0n, sumP = sum - ref;
        for (const r of pay) { if (ref > cap && r.refund) r.refund = r.refund * cap / ref; r.drops = sumP > 0n ? r.drops * capP / sumP : 0n; }
        log(`[shevr] payouts ${sum} > bank ${cap} drops — scaled down`);
      }
      sum = pay.reduce((x, r) => x + r.drops + (r.refund || 0n), 0n);
    }
    if (!v05) for (const r of pay) if (r.refund) { r.drops += r.refund; note({ op: 'refund-in-result', session, sid, address: r.address, drops: r.refund.toString() }); }
    // H3: drop Odin-blacklisted destinations from PAY. Their share stays in the session bank and unlocks
    // to the free pool when R closes the session. The row is not marked paid — it goes to admin review.
    const blocked = [];
    const allowed = [];
    for (const p of pay) {
      let bad = false;
      try { bad = await destIsBlocked(p.address); } catch { bad = false; }
      if (bad) blocked.push(p); else allowed.push(p);
    }
    if (blocked.length) note({ op: 'payout-blacklist', session, sid, count: blocked.length, addresses: blocked.map(x => x.address) });
    const rowsOn = allowed.filter(r => r.drops > 0n);
    sum = rowsOn.reduce((x, r) => x + r.drops, 0n);
    const persistRows = [...rowsOn, ...blocked].map(r => ({ address: r.address, balance: r.balance, drops: r.drops.toString(), why: blocked.includes(r) ? 'blacklist-review' : null }));
    persistPayout(sid, { state: STATE_PAY_PENDING, session, rows: persistRows, refunds: refundSrc, reason: reason || 'result' });
    // Idempotent: re-read hook state immediately before R. If the session is already gone, do not submit a second R.
    const fresh = await bank();
    if (!fresh.sessions.get(sid)) {
      if (s) s.settled = true;
      persistSid(sid, STATE_SETTLED, { reason: 'session-gone', session });
      persistPayout(sid, { state: STATE_PAY_SETTLED, reason: 'session-gone', session });
      clearRetry(sid);
      return (rows || []).map(r => ({ ...r, ok: false, why: 'session-gone' }));
    }
    const body = payBody(rowsOn.map(r => ({ seat: r.seat, drops: r.drops })));
    const r = await relay(`result sid ${sid} (${rowsOn.length} payees, ${sum} drops)`, await opTx(cfg.pool, 'R', sid, { body, fields: { PAY: body }, oracles }));
    note({ op: 'result', session, sid, payees: rowsOn.length, drops: sum.toString(), tx: r.txid, result: r.result, blocked: blocked.length });
    const attempts = ((payoutStore.sids && payoutStore.sids[String(sid)] && payoutStore.sids[String(sid)].attempts) || 0) + 1;
    for (const p of blocked) out.push({ address: p.address, balance: p.balance, drops: p.drops.toString(), ok: false, pending: false, why: 'blacklist-review', state: 'blacklist-review', txid: null, resultTx: r.txid || null, seat: p.seat });
    if (r.ok) {
      if (s) s.settled = true;
      persistSid(sid, STATE_SETTLED, { reason: 'result', session });
      clearRetry(sid);
      const payMap = await paymentsByDestination(r.emitted || [], rowsOn.length === 1 ? rowsOn[0].address : null);   // t1914
      const classified = await classifyAgainstOwed(rowsOn.map(p => ({ address: p.address, balance: p.balance, drops: p.drops.toString(), seat: p.seat })), true, r.txid, r.result, payMap);
      out.push(...classified);
      const allRows = [...out.filter(x => x.why === 'blacklist-review'), ...classified];
      const payoutTx = (classified.find(x => x.paymentTxid) || {}).paymentTxid || r.txid;
      persistPayout(sid, { state: STATE_PAY_SETTLED, reason: allRows.some(x => x.why === 'owed') ? 'result-owed' : (reason || 'result'), session, rows: persistableRows(allRows), txid: payoutTx, resultTx: r.txid, lastResult: r.result, attempts, lastAttempt: Date.now() });
      try { await bank(); } catch { /* locked cache refresh */ }
      scheduleConfirm(sid, session, rowsOn.map(p => ({ address: p.address, balance: p.balance, drops: p.drops.toString(), seat: p.seat, paymentTxid: payMap.get(p.address) })), r.txid);
      emitPayoutUpdate({ sid, session, rows: allRows, txid: payoutTx, resultTx: r.txid, confirm: false });
    } else {
      persistPayout(sid, { state: STATE_PAY_PENDING, reason: 'result-failed', session, lastResult: r.result, attempts, lastAttempt: Date.now(), txid: r.txid || null });
      scheduleRetry(sid, session);
      for (const p of rowsOn) out.push({ address: p.address, balance: p.balance, drops: p.drops.toString(), ok: false, pending: true, why: r.result, state: 'pending', txid: null, resultTx: r.txid || null, seat: p.seat });
    }
    if (!pay.length && !blocked.length) out.push({ ok: !!r.ok, txid: r.ok ? r.txid : null, resultTx: r.txid, why: r.ok ? 'hook-emitted' : r.result, empty: true });
    return out;
  }

  async function maybeCancelEmpty(session) {
    const s = sessions.get(session);
    if (!s || !s.sid || s.settled || s.cancelled) return null;
    const b = await bank();
    const st = b.sessions.get(s.sid);
    if (!st || Number(st.seats) > 0) return null;
    const r = await relay(`cancel empty sid ${s.sid}`, await opTx(cfg.pool, 'C', s.sid, { oracles }));
    note({ op: 'cancel-empty', session, sid: s.sid, tx: r.txid, result: r.result });
    if (r.ok) {
      s.cancelled = true;
      persistSid(s.sid, STATE_SETTLED, { reason: 'cancel-empty-op-C', session });
      persistPayout(s.sid, { state: STATE_PAY_SETTLED, reason: 'cancel-empty-op-C', session, txid: r.txid });
      try { emitSessionCancel({ sid: s.sid, why: 'empty session cancelled', tx: r.txid }); } catch {}
      clearRetry(s.sid);
      try { await bank(); } catch { /* locked cache refresh */ }
    }
    return r;
  }

  const desk = {
    shevr: true, live: true, mode: 'hook', network: cfg.network, networkId: cfg.networkId, rpc: cfg.rpc, pool: cfg.pool,
    drops: cfg.ticketDrops.toString(), price: cfg.price, seats: null, accounting: null, ledgerBudget: null,
    queue: { open: () => [], all: () => [], poisoned: false },
    async offer({ address, session, kind = 'ticket', onSigned, onCancelled, open, owner, userToken, isRaven, fresh } = {}) {
      if (kind === 'next') { const e = new Error('Tickets for the next hunt are not available yet. Buy a ticket when the next lobby opens.'); e.code = 'shevr-next'; throw e; }
      if (open || !address) { const e = new Error('SH+Evr: sign in with the wallet first (no open QR tickets)'); e.code = 'shevr-wallet'; throw e; }
      const s = await ensureSession(session);
      const st = sessions.get(session);
      if (!st || st.cancelled || st.closed || st.settled) { const e = new Error('SH+Evr: session is not open for tickets'); e.code = 'shevr-session'; throw e; }
      const key = offerKey(address, s.sid);
      const take = pub => { attachOfferCallbacks(pub.uuid, { onSigned, onCancelled, owner }); return { ...pub }; };
      // t1841: «New request» (fresh) drops the cached payload unless a fresh one was just created.
      if (fresh) {
        const last = lastFreshAt.get(key) || 0;
        if (nowMs() - last < FRESH_MIN_MS) {
          const hit = offerCache.get(key);
          if (cacheValid(hit) && hit.session === session) return take(hit.offer);
          if (offerInflight.has(key)) return take(await offerInflight.get(key));
        } else {
          dropLiveOffers(address, s.sid);
        }
      }
      const cached = offerCache.get(key);
      if (cacheValid(cached) && cached.session === session) return take(cached.offer);
      if (cached) offerCache.delete(key);
      if (offerInflight.has(key)) return take(await offerInflight.get(key));
      let resolve, reject;
      const inflight = new Promise((res, rej) => { resolve = res; reject = rej; });
      offerInflight.set(key, inflight);
      try {
        const txjson = { TransactionType: 'Payment', Destination: cfg.pool, Amount: cfg.ticketDrops.toString(), DestinationTag: tagFor('ticket', s.sid), NetworkID: cfg.networkId };
        const uuid0 = 'shevr-' + s.sid + '-' + (++n);
        let offer = { uuid: uuid0, web: null, qr: null, deeplink: null, manual: true };
        if (!xumm) {   // t1738 keyless: plain Xaman payment request, the hook binds the seat to the sender (REG=1: sender must have logged in)
          const lic = cfg.odn ? await licenceOf(address).catch(() => null) : null;
          const links = payLinks({ pool: cfg.pool, drops: cfg.ticketDrops, tag: txjson.DestinationTag, network: cfg.xamanNetwork, invoiceId: lic });
          if (lic) txjson.InvoiceID = lic;
          let web = links.web, xamanUuid = null;
          if (keylessXaman && keylessXaman.createPayload) {
            try {
              const p = await keylessXaman.createPayload({ ...txjson, Account: address }, { instruction: 'Space Hunt ticket: ' + cfg.price + ' XAH to the bank. The bank hook records the seat for this wallet.', expire: 120, forceNetwork: cfg.xamanNetwork });
              if (p && p.web) { web = p.web; xamanUuid = p.uuid || null; }
            } catch (e) { log('[shevr] ticket Xaman payload: ' + e.message + ' (plain link used)'); }
          }
          offer = { uuid: uuid0, web, deeplink: web, xrpl: links.xrpl, qr: qrDataUrl(web), manual: true, keyless: true, xamanUuid };
        } else { const p = await xumm.createPayload({ ...txjson, Account: address }, { userToken, identifier: uuid0 }); offer = { uuid: p.uuid, web: p.web, qr: p.qr, deeplink: p.deeplink, ws: p.ws, pushed: p.pushed, manual: false }; }
        const expiresAt = nowMs() + PAYLOAD_EXPIRE_MS;
        watchers.set(offer.uuid, { address, accHex: await accHex(address), sid: s.sid, session, kind, onSigned, onCancelled, owner, xamanUuid: offer.xamanUuid || null });
        const xamanOk = isCachedXaman(offer.web) && !!(offer.xamanUuid || (!offer.keyless && offer.uuid));
        delete offer.xamanUuid;
        startPoll();
        note({ op: 'offer', session, sid: s.sid, address, uuid: offer.uuid, cached: false });
        const pub = { ...offer, kind, drops: cfg.ticketDrops.toString(), amount: cfg.price, pool: cfg.pool, destinationTag: txjson.DestinationTag, sid: s.sid, txjson, network: cfg.xamanNetwork, destination: cfg.pool, networkId: cfg.networkId, expiresAt };
        if (xamanOk) offerCache.set(key, { offer: pub, expiresAt, session, address, sid: s.sid });
        if (fresh) lastFreshAt.set(key, nowMs());
        resolve(pub);
        return take(pub);
      } catch (e) { reject(e); throw e; }
      finally { offerInflight.delete(key); }
    },
    async pull(uuid) { await poll(); for (const r of byTx.values()) if (r.uuid === uuid) return r; return null; },
    lookup(tx) { return byTx.get(tx) || null; },
    remember(rec) { if (rec && rec.tx) byTx.set(rec.tx, rec); return rec; },
    admit(rec) {
      if (!rec) return;
      rec.admitted = true;
      const sid = rec.shevr && rec.shevr.sid;
      if (sid) persistSid(sid, STATE_CONSUMED, { reason: 'admitted', session: rec.session || null });
    },
    planPayouts(rows) { return payoutPlan(rows, cfg.dropsPerCoin); },
    payerOf(address) { return address; },
    async payoutAll(rows, session, opts = {}) {
      const s = sessions.get(session);
      if (!opts.final) {
        if (s) {
          s.deferred.push(...(rows || []));
          if (s.sid) persistPayout(s.sid, { state: STATE_PAY_PENDING, session, rows: s.deferred, reason: 'deferred' });
        }
        return (rows || []).map(r => ({ ...r, ok: false, queued: true, why: 'shevr-deferred-to-session-end' }));
      }
      return settle(session, rows || []);
    },
    closeSales(session) {
      const s = sessions.get(session); if (!s) return Promise.resolve();
      if (s.closed) return s._close || Promise.resolve();
      s.closed = true;
      clearOfferCache({ session });
      if (s.sid) persistSid(s.sid, STATE_CONSUMED, { reason: 'close-sales', session });
      for (const r of byTx.values()) {
        const sid = r && r.shevr && r.shevr.sid;
        if (!sid) continue;
        if (r.admitted || r.session === session || sid === s.sid) persistSid(sid, STATE_CONSUMED, { reason: 'close-sales', session });
      }
      s._close = s.ready.then(async () => {
        let r = { ok: false, result: 'not-attempted' };
        for (let i = 0; i < 4; i++) {
          r = await relay(`close sales sid ${s.sid}`, await opTx(cfg.pool, 'K', s.sid, { oracles }));
          note({ op: 'close', session, sid: s.sid, try: i + 1, tx: r.txid, result: r.result });
          if (r.ok) break;
          if (i < 3) await new Promise(res => setTimeout(res, cancelRetryPause(i)));
        }
        if (!r.ok) return r;
        // t1905: do not block treasure B on seat sync / empty-cancel reads
        void syncSeats(session, 'close-sales').then(() => maybeCancelEmpty(session)).catch(e => log('[shevr] close follow-up ' + ((e && e.message) || e)));
        return r;
      }).catch(e => { log('[shevr] close ' + e.message); return { ok: false, result: String(e && e.message || e) }; });
      return s._close;
    },
    // session ended without a hunt: refund every seat on-ledger (oracle-signed cancel)
    // t1896: use cancelSession so a successful (or already-gone) C is marked settled in the payout store,
    //        and a new ticket can wait on the in-flight cancel instead of being denied.
    abandon(session) {
      const s = sessions.get(session); if (!s || s.settled || s.cancelled || s.closed) return;
      void cancelSession(session, 'abandon-unused').catch(e => log('[shevr] cancel ' + (e && e.message || e)));
    },
    // t1795: cancel a pre-opened idle session only when nothing used it (no QR watcher, no paid seat, not closed/settled).
    //   Never cancels a live hunt (closeSales already ran) or a session the player may still pay into (open watcher).
    abandonIfUnused(session) {
      const s = sessions.get(session);
      if (!s || s.settled || s.cancelled || s.closed) return false;
      for (const w of watchers.values()) if (w.session === session) return false;
      for (const r of byTx.values()) if (r.session === session || (r.shevr && r.shevr.sid === s.sid)) return false;
      this.abandon(session);
      return true;
    },
    // single-ticket refunds do not exist on-ledger: the hook already rejects late/duplicate/over-cap tickets,
    // and a session that never hunts is cancelled as a whole (abandon) or refunded by anyone after its deadline.
    // t1791: a lobby leaver's ticket is refunded inside the session's result op (see settle); a session without a hunt is cancelled whole.
    queueRefund(rec, why) {
      const s = rec && rec.shevr && sessions.get(rec.session);
      if (s && !s.settled && !s.cancelled && rec.address && rec.drops) {
        if (!s.refunds) s.refunds = new Map();
        s.refunds.set(rec.address, { drops: BigInt(rec.drops), why, seat: rec.shevr.seat });
        persistPayout(s.sid, { state: STATE_PAY_PENDING, session: rec.session, refunds: [...s.refunds].map(([address, f]) => ({ address, drops: f.drops.toString(), why: f.why })), reason: 'refund-queued' });
        note({ op: 'refund-queued', session: rec.session, sid: s.sid, address: rec.address, why });
        log(`[shevr] refund ${why} ${rec.address.slice(0, 6)}… — paid back in the session result (or by cancel if no hunt)`);
        return { queued: false, refundStatus: 'shevr-refund-at-session-end' };
      }
      log(`[shevr] refund request ${why} ${rec && rec.address} — handled per session on-ledger`); return { queued: false, refundStatus: 'shevr-session-refund' };
    },
    async refundTicket(rec, why) { return { ok: false, refundStatus: 'shevr-session-refund', why }; },
    async flushPending() { return []; }, startAutoFlush() {}, stopAutoFlush() {},
    setRavenChecker() {}, setUnmatchedHandler() {}, setReceiptHandler(fn) { receiptHandler = typeof fn === 'function' ? fn : null; },
    setBlacklistChecker(fn) { blacklistOf = typeof fn === 'function' ? fn : null; },
    setPayoutListener(fn) { payoutListener = typeof fn === 'function' ? fn : null; },
    onRefund() { return () => {}; },
    stageReceipt() {}, acceptReceipt() {}, recoverReceipts: () => recoverOrphans(), hasUnclassifiedReceipts: () => false, syncSeats,   // t1791
    balanceObligationCovered: () => true, balanceLedgerFloor: () => 0, refundsFor: () => [], refundState: () => null,
    openInvoiceCount() { return watchers.size; },
    async withdraw(uuid) {
      const w = watchers.get(uuid);
      if (w) clearOfferCache({ address: w.address, sid: w.sid, session: w.session, uuid });
      dropPayload(w); watchers.delete(uuid); return { state: 'cancel-requested' };
    },
    ensureSession,   // t1795: shared in-flight promise; hunter-intent pre-open + offer + later joins await the same op O
    hasUnsettledSession,   // t1800
    lockedXah,   // t1813: hook-locked XAH of unsettled sessions, for spendable pool
    hookV05, gamePoolXah: gamePoolXahNow, fundTreasure, abortUnstartedHunt, cancelSession, refreshBuckets,
    // t1905: open the relayer socket during lobby (no tx). Op K still submits only when verify starts.
    async warmRelayer() {
      try { const r = await warmSubmit({ wss: cfg.wss, networkId: cfg.networkId }); log('[shevr] relayer warm ok'); return r; }
      catch (e) { log('[shevr] relayer warm ' + ((e && e.message) || e)); return { ok: false, why: (e && e.message) || e }; }
    },
    async status() {
      await refreshBuckets().catch(() => {});
      const b = await bank().catch(e => ({ error: e.message }));
      const info = await rpcCall(cfg.rpc, 'account_info', { account: cfg.pool, ledger_index: 'validated' }, fetchImpl).catch(() => null);
      const { keypairs } = await libs();
      return { variant: 'SH+Evr', pool: cfg.pool, network: cfg.network, networkId: cfg.networkId, explorer: cfg.explorer, readOnly,
        relayer: relayer ? keypairs.deriveAddress(relayer.publicKey) : null, oracles: oracles.map(o => o.publicKey),
        balanceDrops: info && info.account_data ? info.account_data.Balance : null,
        lockedDrops: b.locked != null ? b.locked.toString() : null, lastSid: b.lastSid,
        hookHash: hookInfo.slot2, hookV05: hookV05(),
        gamePoolDrops: (lastBuckets || deriveBuckets({ balanceDrops: info && info.account_data ? info.account_data.Balance : 0, lockedDrops: b.locked || 0n, gDrops: b.g })).gDrops.toString(),
        techBudgetDrops: (lastBuckets || deriveBuckets({ balanceDrops: info && info.account_data ? info.account_data.Balance : 0, lockedDrops: b.locked || 0n, gDrops: b.g })).tDrops.toString(),
        tLow: b.tLow == null ? !!(lastBuckets && lastBuckets.tLow) : !!b.tLow,
        gMigrated: b.g != null,
        ...reserveStatus({ balanceDrops: info && info.account_data ? info.account_data.Balance : 0, lockedDrops: b.locked || 0n, reserveDrops: cfg.feeReserveDrops }),
        onLedgerSessions: b.sessions ? [...b.sessions].map(([sid, v]) => ({ sid, status: v.status, seats: v.seats, cap: v.cap, deadline: v.deadline, bank: v.bank.toString(), bonus: v.bonus.toString(), treasure: v.bonus.toString() })) : [],
        owed: b.owed ? [...b.owed].map(([a, d]) => ({ accountHex: a, drops: d.toString() })) : [],
        roomSessions: [...sessions.values()].map(s => ({ session: s.session, sid: s.sid, closed: s.closed, settled: s.settled, cancelled: s.cancelled, deferred: s.deferred.length })),
        payoutReview: Object.entries((payoutStore && payoutStore.sids) || {}).flatMap(([sid, e]) => (e.rows || []).filter(r => r && (r.state === 'owed' || r.state === 'blacklist-review' || r.state === 'pending' || r.why === 'owed' || r.why === 'blacklist-review')).map(r => ({ sid: Number(sid), address: r.address, drops: r.drops, state: r.state || r.why, why: r.why || r.state, txid: r.resultTx || e.txid || null, ok: false }))),
        watchers: watchers.size, recentOps: ops.slice(-20) };
    },
    _poll: poll, _sessions: sessions, _offerCache: offerCache, _setNow: fn => { nowMs = fn; },
    _freshMinMs: FRESH_MIN_MS, _lastFreshAt: lastFreshAt, _watchers: watchers,
    _payoutStore: () => payoutStore, _settleSid: settleSid, _clearRetries: () => { for (const sid of [...retryTimers.keys()]) clearRetry(sid); },
    _refundExpired: refundExpired, _confirmSid: confirmSid, _destIsBlocked: destIsBlocked,
    _refreshHook: refreshHook, _refreshBuckets: refreshBuckets, _hookInfo: () => hookInfo, _tlowFile: tlowFile,
  };
  startExpireTimer();
  return desk;
}
