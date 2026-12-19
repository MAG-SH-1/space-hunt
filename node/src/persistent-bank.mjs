// Persistent sector bank sessions: ONE bank session per ticket, CAP = 1 (bank hook v0.7.6 unchanged).
// Read-only ledger view in, unsigned op proposals out. Nothing here signs or submits.
//
// Hook facts used (bank-hook-v076.c):
//   'O' requires only sid > last opened sid (L); it does not require earlier sessions to be settled -> sessions coexist.
//   WIN open: deadline = first ticket ledger + W. W must cover 25 min + 60 s + R margin (~400 ledgers); max MXD 20000.
//   ticket Payment tag (1<<29)|sid is accepted only while that session is OPEN, not full, not past its deadline.
//   'R' pays PAY rows, returns bank - payouts to G (Lost rule), deletes seats + session; a 2nd R finds no session.
//   after the deadline 'R' is refused ('too late, use refund'); unsigned 'F' refunds the seats.
// Node policy today (ops-policy blocksOpen) refuses 'O' while the LAST sid still exists: that is a node-only rule.
import { openBodyW, opParams } from './ops-policy.mjs';
import { buildOpInvoke, opDigest } from './result.mjs';
import { ST } from './tickets.mjs';

export const PS_CAP = 1;
export const PS_WINDOW_LEDGERS = 600;   // ~40 min at ~4 s / ledger, same as live windowLedgers

// sessions: Map sid -> session view ({status, cap, seats, mode, deadline}) for every sid that may still exist.
// salesSid: the sid currently offered to the next buyer (kept while OPEN with 0 seats).
export function planOpens({ lastSid, sessions, windowLedgers = PS_WINDOW_LEDGERS }) {
  const last = lastSid ? sessions.get(lastSid) : null;
  if (last && last.status === ST.OPEN && last.cap === PS_CAP && last.seats === 0) return null;   // a free one-seat session is already on sale
  const sid = (lastSid || 0) + 1;
  return { op: 'O', sid, body: openBodyW(PS_CAP, windowLedgers) };
}
export function checkPsOpen({ lastSid, sessions, windowLedgers = PS_WINDOW_LEDGERS }, sid, body) {
  if (sid !== (lastSid || 0) + 1) return 'sid must be last + 1';
  const want = openBodyW(PS_CAP, windowLedgers);
  return Buffer.compare(Buffer.from(body), want) === 0 ? null : 'body != CAP 1 | W | W-marker';

}
// the session a new buyer must pay: OPEN, CAP 1, no seat yet, not past deadline
export function salesSession({ lastSid, sessions, ledger }) {
  for (let sid = lastSid || 0; sid > 0 && sid > (lastSid || 0) - 50; sid--) {
    const s = sessions.get(sid); if (!s) continue;
    if (s.status === ST.OPEN && s.cap === PS_CAP && s.seats === 0 && !(s.deadline != null && ledger > s.deadline)) return sid;
  }
  return null;
}
// confirmed tickets: seats of CAP 1 sessions, with the session bank (drops). txs: pool txs for session keys (pub from memo).
export function confirmedTickets({ sessions, seatsOf, keysOf = null }) {
  const out = [];
  for (const [sid, s] of [...sessions.entries()].sort((a, b) => a[0] - b[0])) {
    if (!s || s.cap !== PS_CAP || s.seats < 1) continue;
    const seat = (seatsOf.get(sid) || [])[0]; if (!seat) continue;
    out.push({ sid, a: seat.address, drops: String(s.bank ?? seat.drops ?? 0), seatIdx: 0, status: s.status, deadline: s.deadline, pub: keysOf ? (keysOf.get(sid) || {})[seat.address] || null : null });
  }
  return out;
}
export function unsignedOpInvoke({ relayer, poolAddress, op, sid, body, networkId = 21337 }) {
  return buildOpInvoke({ relayer, poolAddress, op, sid, extra: opParams(op, body), sigs: [], networkId });
}
export { opDigest };

// Read-only scan of a BOUNDED tail: [max(1, fromSid, lastSid - lookback + 1) .. lastSid].
// fromSid omitted -> only the tail of lookback sids (default 16), never the whole history.
// cache (optional, kept by the caller across ticks): { done: Set<sid>, maxScanned } - sids that are deleted
// or not CAP 1 (and are not lastSid) are never queried again, so steady-state ticks cost ~1-3 RPCs.
export const PS_SCAN_LOOKBACK = 16;
export function newScanCache() { return { done: new Set(), maxScanned: 0 }; }
export async function scanLedger(tickets, { fromSid = null, lookback = PS_SCAN_LOOKBACK, cache = null } = {}) {
  const v = await tickets.opsView();
  const lastSid = v.lastSid || 0;
  const sessions = new Map(), seatsOf = new Map(), keysOf = new Map();
  const lb = Math.max(1, Number(lookback) || PS_SCAN_LOOKBACK);
  const lo = Math.max(1, fromSid == null ? 1 : fromSid, lastSid - lb + 1);
  let txs = null;
  for (let sid = lo; sid <= lastSid; sid++) {
    if (cache && sid !== lastSid && cache.done.has(sid)) continue;
    const s = await tickets.session(sid);
    if (!s || s.cap !== PS_CAP) { if (cache && sid !== lastSid) cache.done.add(sid); if (!s) continue; }
    sessions.set(sid, s);
    if (s.cap === PS_CAP && s.seats >= 1) {
      const seats = await tickets.seats(sid, s.seats); seatsOf.set(sid, seats);
      try { txs ||= await tickets.poolTxs(); keysOf.set(sid, await tickets.sessionKeys(sid, seats.map(x => x.address), txs)); } catch { /* key stays null: player cannot sign inputs until read */ }
    }
  }
  if (cache) { cache.maxScanned = Math.max(cache.maxScanned, lastSid); for (const d of cache.done) if (d < lo) cache.done.delete(d); }
  return { ledger: v.ledger, lastSid, sessions, seatsOf, keysOf, view: v };
}
