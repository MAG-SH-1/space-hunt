// t1803: persist which hook SIDs were already consumed in a hunt, so startup recovery
// never auto-cancels or refunds those seats. No amounts, wallets or payout data is stored.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATE_OPENED = 'opened';
export const STATE_PAID_OPEN = 'paid-open';
export const STATE_CONSUMED = 'consumed';
export const STATE_SETTLED = 'settled';

export function defaultConsumedPath(env = process.env) {
  if (env.SHEVR_CONSUMED_FILE) return String(env.SHEVR_CONSUMED_FILE);
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'shevr-consumed.json');
}

export function emptyStore() { return { version: 1, sids: {} }; }

export function loadConsumedSync(path, fs = { readFileSync }) {
  if (!path) return emptyStore();
  try {
    const raw = fs.readFileSync(path, 'utf8');
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || typeof o.sids !== 'object' || !o.sids) return emptyStore();
    return { version: 1, sids: { ...o.sids } };
  } catch (e) {
    if (e && e.code === 'ENOENT') return emptyStore();
    return emptyStore();
  }
}

export function saveConsumedSync(path, store, fs = { writeFileSync, mkdirSync }) {
  if (!path) return;
  const dir = dirname(path);
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* exists */ }
  const body = JSON.stringify({ version: 1, sids: store.sids || {} }, null, 2);
  fs.writeFileSync(path, body, { encoding: 'utf8', mode: 0o644 });
}

function sidKey(sid) {
  const n = Number(sid);
  return Number.isInteger(n) && n > 0 ? String(n) : '';
}

const RANK = { [STATE_OPENED]: 1, [STATE_PAID_OPEN]: 2, [STATE_CONSUMED]: 3, [STATE_SETTLED]: 3 };

export function markSid(store, sid, { state, reason, session, at } = {}) {
  const k = sidKey(sid);
  if (!k || !state) return store;
  if (!store.sids) store.sids = {};
  const prev = store.sids[k];
  const prevRank = prev ? (RANK[prev.state] || 0) : 0;
  const nextRank = RANK[state] || 0;
  if (prev && prevRank >= 3 && nextRank < 3) return store; // never downgrade consumed/settled
  if (prev && nextRank < prevRank) return store;
  store.sids[k] = { state, reason: reason || state, session: session || (prev && prev.session) || null, at: at || Date.now() };
  return store;
}

export function sidEntry(store, sid) {
  const k = sidKey(sid);
  return (store && store.sids && k) ? store.sids[k] || null : null;
}

export function isConsumed(store, sid) {
  const e = sidEntry(store, sid);
  return !!(e && (e.state === STATE_CONSUMED || e.state === STATE_SETTLED));
}

export function isKnownUnpaidOut(store, sid) {
  const e = sidEntry(store, sid);
  return !!(e && (e.state === STATE_OPENED || e.state === STATE_PAID_OPEN) && !isConsumed(store, sid));
}

// Decide what startup recovery may do. When unsure, skip (do not cancel or refund).
export function recoveryDecision({ sid, status, seats, isMine = false, store = emptyStore() } = {}) {
  if (isMine) return { action: 'skip', reason: 'opened-by-this-process' };
  const seatsN = Math.max(0, Number(seats) || 0);
  // t1813: an empty hook session (0 seats) is safe to cancel — nothing to refund. Do this before the
  // consumed check so a leftover closed-empty sid (the sid 5 case) does not block a new hunt.
  if (seatsN <= 0) return { action: 'cancel', reason: 'empty-auto-C' };
  if (isConsumed(store, sid)) return { action: 'skip', reason: 'consumed-admitted' };
  const st = Number(status);
  // Closed with seats means a hunt started — never auto-refund with F; payout retry is separate (t1813).
  if (st === 2) return { action: 'skip', reason: 'closed-manual-review' };
  // Open with seats: auto-cancel only when we persisted this sid as unpaid-out (opened/paid, never admitted).
  if (st === 1 && isKnownUnpaidOut(store, sid)) return { action: 'cancel', reason: 'orphaned-unpaid-out' };
  return { action: 'skip', reason: 'unsure-manual-review' };
}

export function planRecoverOrphans({ bankSessions = [], mine = new Set(), store = emptyStore() } = {}) {
  const plans = [];
  for (const item of bankSessions) {
    const sid = Array.isArray(item) ? item[0] : item.sid;
    const v = Array.isArray(item) ? item[1] : item;
    const d = recoveryDecision({ sid, status: v.status, seats: v.seats, isMine: mine.has(sid), store });
    plans.push({ sid, status: v.status, seats: v.seats, deadline: v.deadline, ...d });
  }
  return plans;
}
