// SH+Evr keyless login + payment links (t1738). No Xaman API keys anywhere: the player pays a plain Xaman payment request.
//
// LOGIN: each browser gets a one-time 29-bit code (5 min, single use). It is shown as a QR / link for a 1-drop XAH Payment
//   to the bank pool with DestinationTag = (5<<29)|code. The bank hook (v0.4) checks the raven licence (RVG=1) and gives the
//   account a permanent player tag on its first login. This module watches the pool's validated account_tx, maps the code
//   to the sender address and reports it to xahau/auth.mjs exactly like a signed Xaman SignIn ({createSignIn, getPayload}).
//   auth.mjs then issues the session (sid) to the browser that holds the poll key; a newer login revokes older sessions.
// TICKET: payLinks() builds the same kind of link for the current ticket amount (default 10 XAH) with DestinationTag = (1<<29)|SID (see shevr-desk.mjs).
//
// Link format (verified in the Xaman app source, LinkingService.handleXrplDestination + ScanModal network switch):
//   https://xaman.app/detect/request:<pool>?amount=<XAH>&dt=<tag>&network=XAHAUTESTNET[&invoiceid=<64 hex>]
//   Xaman builds Payment{Destination, Amount = amount in drops, DestinationTag = dt, InvoiceID}; `network` is a Xaman
//   network key (XAHAU, XAHAUTESTNET in developer mode). xrpl:// is the wallet-neutral variant (no fallback page).
import { createRequire } from 'node:module';
import { rpcCall, NAMESPACE } from './shevr-bank.mjs';

const qrcode = createRequire(import.meta.url)('./vendor/qrcode-generator.cjs');
export const LOGIN_KIND = 5;
export const loginTag = code => ((LOGIN_KIND << 29) >>> 0) + (code & 0x1FFFFFFF);
export const kindOf = tag => (Number(tag) >>> 29) & 7;
const RIPPLE_EPOCH = 946684800;
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export function dropsToXah(drops) {
  const d = BigInt(drops), w = d / 1000000n, f = (d % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
  return f ? `${w}.${f}` : `${w}`;
}
export function payLinks({ pool, drops, tag, network = 'XAHAUTESTNET', invoiceId = null }) {
  if (!R_ADDR.test(pool)) throw new Error('bad pool address');
  const q = new URLSearchParams({ amount: dropsToXah(drops), dt: String(tag >>> 0), network });
  if (invoiceId && /^[0-9A-F]{64}$/i.test(invoiceId)) q.set('invoiceid', invoiceId.toUpperCase());
  const qs = q.toString();
  return { web: `https://xaman.app/detect/request:${pool}?${qs}`, xrpl: `xrpl://${pool}?${qs}` };
}
export function qrDataUrl(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(q.createSvgTag({ cellSize: 4, margin: 3, scalable: true }));
}

// pool: bank pool address; rpc: public JSON-RPC (testnet). Returns the auth.mjs Xumm-compatible adapter plus helpers.
export function createLedgerSignIn({ pool, rpc = 'https://xahau-test.net', loginDrops = 1n, network = 'XAHAUTESTNET', ttlMs = 5 * 60 * 1000,
  pollMs = 3000, fetchImpl = globalThis.fetch, log = () => {}, rpcFn = null, now = () => Date.now(), graceMs = 15000,
  wss = rpc ? rpc.replace(/^http/, 'ws') : null, WebSocketImpl = globalThis.WebSocket, xaman = null, networkId = null, lateMs = 120000 } = {}) {
  if (!R_ADDR.test(pool)) throw new Error('SH+Evr login: pool address required');
  const call = rpcFn || ((m, p) => rpcCall(rpc, m, p, fetchImpl));
  const pending = new Map();            // uuid → { code, tag, at, exp, done, rejected }
  const byTag = new Map();              // tag → uuid
  const registered = new Map();         // address → player tag (from hook state / successful logins)
  let timer = null, minLedger = -1, scanning = null, n = 0;
  const rnd = k => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(k)), b => b.toString(16).padStart(2, '0')).join('');
  const newCode = () => { for (;;) { const c = globalThis.crypto.getRandomValues(new Uint32Array(1))[0] & 0x1FFFFFFF; if (c && !byTag.has(loginTag(c))) return c; } };
  const gc = () => {
    const t = now();
    for (const [u, r] of pending) if (t - r.at > ttlMs + Math.max(60000, graceMs + lateMs + 30000)) { pending.delete(u); byTag.delete(r.tag); }
    if (![...pending.values()].some(r => !r.done && !r.rejected && !r.late && t <= r.exp + graceMs + lateMs) && timer) { clearInterval(timer); timer = null; stopStream(); }   // t1791: also the late window
  };
  const start = () => { startStream(); if (!timer) { timer = setInterval(() => { void scan().catch(e => log('[shevr-login] scan ' + e.message)); }, pollMs); if (timer.unref) timer.unref(); } };

  // one validated Payment → maybe a login result for a pending code
  function consider(x, m, validated, closeIso, h) {
    if (!validated || x.TransactionType !== 'Payment' || x.Destination !== pool) return;
    const tag = Number(x.DestinationTag);
    if (!Number.isInteger(tag) || kindOf(tag) !== LOGIN_KIND) return;
    const uuid = byTag.get(tag >>> 0), rec = uuid && pending.get(uuid);
    if (!rec || rec.done || rec.cancelled) return;   // t1879u: cancelled / replaced by New QR — do not sign in
    const amount = x.Amount ?? x.DeliverMax;
    if (typeof amount !== 'string' || BigInt(amount) !== BigInt(loginDrops)) return;
    const closeMs = x.date != null ? (Number(x.date) + RIPPLE_EPOCH) * 1000 : (closeIso ? Date.parse(closeIso) : now());
    if (closeMs < rec.at - 30000) return;   // code paid before it was issued
    // t1791 fix 4: the bank hook accepts any login tag (it keeps no code list) and returns the drop. A payment after the code expired
    //   never signs in; it is flagged so the browser that still holds this code is told why instead of waiting in silence.
    if (closeMs > rec.exp + graceMs) {
      if (!rec.late && m.TransactionResult === 'tesSUCCESS') { rec.late = { account: x.Account, txid: x.hash || h }; log(`[shevr-login] ${x.Account.slice(0, 6)}… paid code ${rec.code} after it expired — not signed in ${x.hash || h}`); }
      return;
    }
    const hash = x.hash || h;
    const hookMsg = (m.HookExecutions || []).map(e => Buffer.from(e.HookExecution.HookReturnString || '', 'hex').toString().replace(/\0+$/, '')).join(' | ');
    if (m.TransactionResult === 'tesSUCCESS') {
      const ptag = (m.HookExecutions || []).map(e => parseInt(e.HookExecution.HookReturnCode, 16)).find(v => Number.isFinite(v) && v > 0) || null;
      rec.done = { account: x.Account, txid: hash, playerTag: ptag, hook: hookMsg };
      if (ptag) registered.set(x.Account, ptag);
      log(`[shevr-login] ${x.Account.slice(0, 6)}… logged in (code ${rec.code}, tag ${ptag}) ${hash}`);
    } else if (!rec.rejected) {
      rec.rejected = { account: x.Account, txid: hash, result: m.TransactionResult, hook: hookMsg };
      log(`[shevr-login] ${x.Account.slice(0, 6)}… login rejected ${m.TransactionResult} [${hookMsg}] ${hash}`);
    }
  }
  // A hook-rejected payment (tecHOOK_REJECTED, e.g. no raven licence) does not touch the pool account, so the pool's account_tx never
  // lists it. While codes are pending, also watch the public validated transaction stream for payments to the pool.
  let ws = null, wsRetry = null;
  function startStream() {
    if (ws || !wss || typeof WebSocketImpl !== 'function') return;
    try { ws = new WebSocketImpl(wss); } catch (e) { log('[shevr-login] stream ' + e.message); ws = null; return; }
    const me = ws;
    me.onopen = () => me.send(JSON.stringify({ id: 1, command: 'subscribe', streams: ['transactions'] }));
    me.onmessage = ev => {
      let j; try { j = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; }
      if (j.type !== 'transaction' || !j.validated) return;
      const x = j.transaction || j.tx_json || {};
      if (x.Destination === pool) consider({ ...x, hash: x.hash || j.hash }, j.meta || {}, true, j.close_time_iso, j.hash);
    };
    me.onclose = () => { if (ws === me) { ws = null; if (timer && !wsRetry) { wsRetry = setTimeout(() => { wsRetry = null; if (timer) startStream(); }, 3000); if (wsRetry.unref) wsRetry.unref(); } } };
    me.onerror = () => { try { me.close(); } catch {} };
  }
  function stopStream() { const w = ws; ws = null; if (w) try { w.close(); } catch {} }

  async function scan() {
    if (scanning) return scanning;
    scanning = (async () => {
      gc();
      if (!byTag.size) return;
      let marker, newest = minLedger;
      const rows = [];
      for (let page = 0; page < 5; page++) {
        const r = await call('account_tx', { account: pool, ledger_index_min: minLedger, ledger_index_max: -1, limit: 200, forward: false, ...(marker ? { marker } : {}) });
        if (!r || r.error) throw new Error((r && r.error) || 'account_tx failed');
        if (Number.isFinite(r.ledger_index_max)) newest = Math.max(newest, r.ledger_index_max);
        rows.push(...(r.transactions || []));
        marker = r.marker; if (!marker) break;
      }
      for (const t of rows.reverse()) consider(t.tx || t.tx_json || {}, t.meta || {}, t.validated !== false, t.close_time_iso, t.hash);   // oldest first: the first valid payment wins
      if (newest > 0) minLedger = Math.max(1, newest - 2);
    })().finally(() => { scanning = null; });
    return scanning;
  }

  async function createSignIn({ expire = 5 } = {}) {
    gc();
    const code = newCode(), tag = loginTag(code), at = now();
    const uuid = 'shevr-login-' + (++n).toString(36) + '-' + rnd(6);
    const links = payLinks({ pool, drops: loginDrops, tag, network });
    // t1790: a plain detect/request link lets Xaman stay on (or show) XRPL. With the game's Xaman app keys the QR is a Xaman
    // payload: Payment of loginDrops to the pool with the login tag, NetworkID and options.force_network, so Xaman opens it on
    // Xahau. The server still learns the payer only from the validated ledger. No keys → old link (fallback).
    let web = links.web;
    if (xaman && xaman.createPayload && Number.isFinite(networkId)) {
      try {
        const p = await xaman.createPayload({ TransactionType: 'Payment', Destination: pool, Amount: String(loginDrops), DestinationTag: tag >>> 0, NetworkID: networkId },
          { instruction: 'Space Hunt sign-in: send ' + dropsToXah(loginDrops) + ' XAH to the bank. The bank hook returns it.', expire: Math.max(1, Math.min(5, expire)), forceNetwork: network });
        if (p && p.web) web = p.web;
      } catch (e) { log('[shevr-login] Xaman payload: ' + e.message + ' (plain link used)'); }
    }
    pending.set(uuid, { code, tag, at, exp: at + Math.min(ttlMs, Math.max(1, expire) * 60000), done: null, rejected: null, cancelled: false });
    byTag.set(tag, uuid);
    if (minLedger < 0) { try { const l = await call('ledger_current', {}); minLedger = Math.max(1, Number(l.ledger_current_index) - 5); } catch { minLedger = -1; } }
    start();
    return { uuid, web, deeplink: web, xrpl: links.xrpl, qr: qrDataUrl(web), code, tag, pool, drops: String(loginDrops), amount: dropsToXah(loginDrops), network, expiresAt: at + ttlMs, keyless: true };
  }
  // Same shape as the Xaman payload API that auth.mjs expects.
  async function getPayload(uuid) {
    const rec = pending.get(String(uuid || ''));
    if (!rec) return { meta: { expired: true, resolved: true, signed: false } };
    if (rec.cancelled) return { meta: { cancelled: true, resolved: true, signed: false } };   // t1879u
    if (!rec.done && !rec.rejected && !rec.late && now() <= rec.exp + graceMs + lateMs) { try { await scan(); } catch (e) { log('[shevr-login] ' + e.message); } }   // t1791: scan through the late window too
    if (rec.done) return { meta: { signed: true, resolved: true }, response: { account: rec.done.account, txid: rec.done.txid }, application: {}, shevr: rec.done };
    if (rec.rejected) return { meta: { signed: false, resolved: true }, reason: /licence/i.test(rec.rejected.hook) ? 'This wallet has no raven licence — login refused by the bank hook.' : 'The bank hook refused this login (' + (rec.rejected.hook || rec.rejected.result) + ').', shevr: rec.rejected };
    if (rec.late) return { meta: { signed: false, resolved: true }, reason: 'Your payment arrived after this code expired, so it did not sign you in. The bank hook already returned the drop.', shevr: { late: true, txid: rec.late.txid } };   // t1791 fix 4
    if (now() > rec.exp) return { meta: { expired: true, resolved: true, signed: false }, lateWatch: now() <= rec.exp + graceMs + lateMs };
    return { meta: { signed: false, opened: false } };
  }
  // permanent player tags from hook state ('P' + AccountID → 4-byte tag)
  async function refreshRegistered() {
    const { encodeAccountID } = await import('ripple-address-codec');
    let marker;
    for (let page = 0; page < 20; page++) {
      const r = await call('account_namespace', { account: pool, namespace_id: NAMESPACE, ledger_index: 'validated', ...(marker ? { marker } : {}) });
      if (!r || r.error) break;
      for (const e of r.namespace_entries || []) {
        const k = Buffer.from(e.HookStateKey, 'hex');
        if (k[0] === 0x50 && k.subarray(21).every(b => b === 0)) registered.set(encodeAccountID(k.subarray(1, 21)), Buffer.from(e.HookStateData, 'hex').readUInt32BE(0));
      }
      marker = r.marker; if (!marker) break;
    }
    return registered;
  }
  function cancel(uuid) {   // t1879u: New QR — drop the old dest tag so a late payment cannot sign in
    const rec = pending.get(String(uuid || ''));
    if (!rec || rec.done) return false;
    rec.cancelled = true;
    byTag.delete(rec.tag);
    return true;
  }
  return { createSignIn, getPayload, cancel, scan, stop: () => { if (timer) clearInterval(timer); timer = null; stopStream(); }, refreshRegistered, playerTagOf: a => registered.get(a) || null, registered: () => [...registered.keys()], keyless: true, pool, _pending: pending };
}
