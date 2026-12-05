// t1813: persist deferred / final payout rows per hook SID so a restart can retry op R
// without double-paying. Atomic write (tmp + fsync + rename). Owner 995:986 mode 644 when permitted.
// No secrets or keys are stored — only sid, session id, addresses, drops and settlement state.
import { writeSync, readFileSync, mkdirSync, renameSync, chmodSync, chownSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATE_PAY_PENDING = 'pending';
export const STATE_PAY_SETTLED = 'settled';

export function defaultPayoutsPath(env = process.env) {
  if (env.SHEVR_PAYOUTS_FILE) return String(env.SHEVR_PAYOUTS_FILE);
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'shevr-payouts.json');
}

export function emptyPayoutStore() { return { version: 1, sids: {} }; }

function sidKey(sid) {
  const n = Number(sid);
  return Number.isInteger(n) && n > 0 ? String(n) : '';
}

function cleanRow(r) {
  if (!r || !r.address) return null;
  const out = { address: String(r.address) };
  if (r.balance != null) out.balance = Number(r.balance) || 0;
  if (r.drops != null) out.drops = String(r.drops);
  if (r.state) out.state = String(r.state);
  if (r.why != null) out.why = String(r.why);
  if (r.ok != null) out.ok = !!r.ok;
  if (r.pending != null) out.pending = !!r.pending;
  if (r.resultTx) out.resultTx = String(r.resultTx);
  if (r.txid) out.txid = String(r.txid);
  if (r.owedDrops != null) out.owedDrops = String(r.owedDrops);
  if (r.seat != null) out.seat = Number(r.seat);
  return out;
}

export function loadPayoutsSync(path, fs = { readFileSync }) {
  if (!path) return emptyPayoutStore();
  try {
    const raw = fs.readFileSync(path, 'utf8');
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || typeof o.sids !== 'object' || !o.sids) return emptyPayoutStore();
    return { version: 1, sids: { ...o.sids } };
  } catch (e) {
    if (e && e.code === 'ENOENT') return emptyPayoutStore();
    return emptyPayoutStore();
  }
}

export function savePayoutsSync(path, store, fs = { writeSync, mkdirSync, renameSync, chmodSync, chownSync, openSync, fsyncSync, closeSync, writeFileSync: null }) {
  if (!path) return;
  const dir = dirname(path);
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* exists */ }
  const body = JSON.stringify({ version: 1, sids: (store && store.sids) || {} }, null, 2);
  const tmp = path + '.tmp';
  if (typeof fs.openSync === 'function' && typeof fs.fsyncSync === 'function' && typeof fs.writeSync === 'function') {
    const fd = fs.openSync(tmp, 'w', 0o644);
    try {
      const buf = Buffer.from(body, 'utf8');
      let off = 0;
      while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  } else if (typeof fs.writeFileSync === 'function') {
    fs.writeFileSync(tmp, body, { encoding: 'utf8', mode: 0o644 });
  } else {
    throw new Error('savePayoutsSync: no write function');
  }
  fs.renameSync(tmp, path);
  try { fs.chmodSync(path, 0o644); } catch { /* ignore */ }
  try { if (typeof fs.chownSync === 'function') fs.chownSync(path, 995, 986); } catch { /* not root / tests */ }
}

export function payoutEntry(store, sid) {
  const k = sidKey(sid);
  return (store && store.sids && k) ? store.sids[k] || null : null;
}

export function isPayoutSettled(store, sid) {
  const e = payoutEntry(store, sid);
  return !!(e && e.state === STATE_PAY_SETTLED);
}

export function pendingPayouts(store) {
  const out = [];
  for (const [k, e] of Object.entries((store && store.sids) || {})) {
    if (e && e.state === STATE_PAY_PENDING) out.push({ sid: Number(k), ...e });
  }
  return out;
}

export function upsertPayout(store, sid, { state, session, rows, refunds, attempts, lastAttempt, lastResult, txid, reason, at } = {}) {
  const k = sidKey(sid);
  if (!k) return store;
  if (!store.sids) store.sids = {};
  const prev = store.sids[k] || {};
  if (prev.state === STATE_PAY_SETTLED && state && state !== STATE_PAY_SETTLED) return store; // never downgrade
  const next = { ...prev, at: at || Date.now() };
  if (state) next.state = state;
  if (session != null) next.session = session;
  if (rows) next.rows = rows.map(cleanRow).filter(Boolean);
  if (refunds) next.refunds = refunds.map(r => ({ address: String(r.address), drops: String(r.drops), why: r.why || null })).filter(r => r.address);
  if (attempts != null) next.attempts = Number(attempts) || 0;
  if (lastAttempt != null) next.lastAttempt = lastAttempt;
  if (lastResult != null) next.lastResult = String(lastResult);
  if (txid != null) next.txid = txid;
  if (reason != null) next.reason = reason;
  if (!next.state) next.state = STATE_PAY_PENDING;
  store.sids[k] = next;
  return store;
}
