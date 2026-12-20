// t2704u: pending paid seat in lobby / verify. Since t2655 C the bridge confirmed a seat only from you.address / seat.joined, which a node sends
// only in the welcome AFTER the hunt starts (NOTE-FOR-IGRA §9.4, gateway.mjs:166-177). The lobby message is {t:'lobby', sid, seats, cap}: no seat, no you.
// So ticket-ok never came before K and the window / countdown block never showed. Two per-wallet sources prove a PAID (pending) seat, both strict:
//   'ledger' - this wallet's own signed ticket tx, read from the public ledger: validated, tesSUCCESS, Payment, Account = wallet, Destination = pool,
//              Amount = ticket price, DestinationTag = (1<<29)|sid, memo SHEVR-SESS1|sid|<this tab's game key>.   (no node change)
//   'auth'   - a lobby message on a socket that this tab authenticated with its own game key for this sid: the node accepts that signature only
//              for a key it read from a validated ticket memo of this wallet (gateway.mjs keysFor/onMsg 'auth'). Sanity: lobby.seats is not 0.
// seatConfirmed / paid.joined (refund labels) stay on you.address / seat.joined and never read these.
import { sessionMemoData, SESSION_MEMO } from './ticket.js?v=t2129-t2805v1-t3050v1';
const hexUtf8 = s => [...new TextEncoder().encode(s)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
export const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
// lobby message -> { ok, src } | { ok:false }. Never ok for the 'waiting for session' pseudo-lobby (no sid), another sid, or seats === 0.
export function lobbySeatFromMsg(m, { address, sid } = {}) {
  if (!m || typeof m !== 'object' || m.waiting || (m.t && m.t !== 'lobby')) return { ok: false, why: 'not-lobby' };
  const ms = Number(String(m.sid == null ? '' : m.sid).replace(/^S/i, ''));
  if (!Number.isFinite(ms) || ms <= 0) return { ok: false, why: 'no-sid' };
  if (sid && Number(sid) !== ms) return { ok: false, why: 'other-sid' };
  if (m.seats === 0) return { ok: false, why: 'seats0' };
  if (m.seat && typeof m.seat === 'object') {   // future node field {address, role, joined}
    if (!address || m.seat.address !== address || m.seat.guest || m.seat.role === 'spectator') return { ok: false, why: 'seat-other' };
    if (m.seat.role === 'pending' || m.seat.role === 'hunter' || m.seat.joined === true) return { ok: true, src: 'seat' };
    return { ok: false, why: 'seat-role' };
  }
  return { ok: true, src: 'auth' };
}
// public-ledger tx result -> { ok, why }. r = result of the `tx` RPC (json form).
export function ticketTxMatches(r, { address, sid, pubHex, pool = POOL, drops = '10000000' } = {}) {
  if (!r || typeof r !== 'object') return { ok: false, why: 'no-tx' };
  const tx = r.tx_json && typeof r.tx_json === 'object' ? { ...r.tx_json, ...r } : r, meta = r.meta || r.metaData || tx.meta || null;
  if (r.validated !== true) return { ok: false, why: 'not-validated' };
  if (!meta || meta.TransactionResult !== 'tesSUCCESS') return { ok: false, why: 'not-success' };
  if (tx.TransactionType !== 'Payment') return { ok: false, why: 'type' };
  if (!address || tx.Account !== address) return { ok: false, why: 'account' };
  if (tx.Destination !== pool) return { ok: false, why: 'dest' };
  const amt = typeof meta.delivered_amount === 'string' ? meta.delivered_amount : tx.Amount;
  if (typeof amt !== 'string' || amt !== String(drops)) return { ok: false, why: 'amount' };
  if (!Number.isInteger(sid) || sid <= 0 || Number(tx.DestinationTag) !== (((1 << 29) | sid) >>> 0)) return { ok: false, why: 'tag' };
  const want = hexUtf8(sessionMemoData(sid, String(pubHex || '').toUpperCase())), typ = hexUtf8(SESSION_MEMO);
  const ok = (tx.Memos || []).some(x => { const mm = x && x.Memo; return mm && String(mm.MemoType || '').toUpperCase() === typ && String(mm.MemoData || '').toUpperCase() === want; });
  return ok ? { ok: true } : { ok: false, why: 'memo' };
}
// shared per-tab backoff: first read after ~5 s (the auth lobby message normally wins before), then x1.6, cap 12 s, +-30% jitter, at most `max` reads.
export function ledgerSchedule(n, rand = Math.random, { first = 5000, mult = 1.6, cap = 12000 } = {}) {
  const base = Math.min(cap, first * mult ** n); return Math.round(base * (0.7 + 0.6 * rand()));
}
