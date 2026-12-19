// Persistent sector — per-exit payout plan & settlement state through the EXISTING bank payout path (bank hook v0.7.6, unchanged).
//
// Live path today: one bank session per hunt. Tickets are Payments tagged (1<<29)|sid while the session is OPEN.
// At the end the leader collects >= M node signatures over D = sha512h("SHEVR1"|pool|'R'|SID|PAY) and its relayer sends ONE
// Invoke OP 'R' with PAY rows [seatIdx 1B + drops 8B]. The hook pays the rows, returns bank - payouts to the game pool G
// (uncollected / lost treasure stays in the bank), deletes every seat and the session. A second R finds no session -> refused.
// So one bank session = exactly one R = one settlement.
//
// Per-exit payout WITHOUT a hook change: give every ticket its OWN bank session with CAP = 1.
//   - the hook's 'O' only requires sid > last opened sid; it does not require the previous session to be settled, so
//     sessions of players who are still playing can coexist.
//   - CAP 1: the buyer's ticket takes the only seat; nobody else can join that session.
//   - deadline: WIN session, DLN = first ticket ledger + W. W must cover personal play + extract + R margin
//     (25 min + 60 s ~= 390 ledgers at ~4 s; live W = 600 ledgers ~= 40 min). MXD max is 20000.
//   - when THAT player exits, the cluster signs ONE R for THAT sid with one row [0, unloaded drops].
//     paid = unloaded balance only; cargo not unloaded goes to the Cosmic Bank (Lost rule) = bank - payout returned to G.
//   - one payout per exit: the plan is keyed by sid; a sent/settled sid is never planned again; the hook itself refuses a 2nd R.
//   - player paid nothing (died, left with cargo in hold): R with empty PAY -> nothing paid, whole bank back to G.
//   - R refused because DLN passed: existing F refunds the seat (ticket back), unchanged.
// Signing & submission are driven by PersistentCluster via the existing >= M node quorum and relayer.
import { payBytes, resultDigest, buildInvoke } from './result.mjs';

export class PerExitPayouts {
  constructor({ pool, poolAddress, relayer = null, networkId = 21337 } = {}) {
    this.pool = pool; this.poolAddress = poolAddress; this.relayer = relayer; this.networkId = networkId;
    this.bySid = new Map();   // sid -> plan
  }
  // ticket: { sid, seatIdx = 0, bankDrops } read from the ledger seat/session. exit: persistent-sector result { key, address, paid }.
  plan(ticket, exit) {
    const sid = Number(ticket && ticket.sid);
    if (!Number.isInteger(sid) || sid <= 0) return { ok: false, why: 'bad-sid' };
    const prev = this.bySid.get(sid);
    if (prev) return { ok: false, why: 'already-planned', state: prev.state, plan: prev };   // one payout per exit / ticket
    const seatIdx = Number.isInteger(ticket.seatIdx) ? ticket.seatIdx : 0;
    if (seatIdx !== 0) return { ok: false, why: 'not-own-session' };   // CAP 1 session: the buyer is seat 0
    let drops = BigInt(exit && exit.paid > 0 ? Math.floor(exit.paid) : 0) * 1_000_000n;
    const bank = ticket.bankDrops != null ? BigInt(ticket.bankDrops) : null;
    let capped = false;
    if (bank != null && drops > bank) { drops = bank; capped = true; }   // never above this session's bank (hook refuses otherwise)
    const rows = drops > 0n ? [[seatIdx, drops]] : [];
    const plan = { sid, key: exit && exit.key, address: exit && exit.address, rows, drops: drops.toString(), capped, state: 'planned',
      digest: this.pool ? resultDigest(this.pool, sid, rows).toString("hex").toUpperCase() : null };
    this.bySid.set(sid, plan);
    return { ok: true, plan };
  }
  // v9 overdue refund: the session passed its on-chain deadline without R -> the only valid settlement is the unsigned 'F'
  // (hook refunds the whole bank to the seat). One plan per sid: an existing plan (R or F) is never replaced.
  planRefund(ticket, address) {
    const sid = Number(ticket && ticket.sid);
    if (!Number.isInteger(sid) || sid <= 0) return { ok: false, why: 'bad-sid' };
    const prev = this.bySid.get(sid);
    if (prev) return { ok: false, why: 'already-planned', state: prev.state, plan: prev };
    const drops = ticket.bankDrops != null ? String(BigInt(ticket.bankDrops)) : '0';
    const plan = { sid, key: address + '#expire', address, rows: [], drops, capped: false, state: 'planned', op: 'F', refund: true, digest: null };
    this.bySid.set(sid, plan);
    return { ok: true, plan };
  }
  unsignedInvoke(sid) {
    const p = this.bySid.get(sid); if (!p || !this.relayer || !this.poolAddress) return null;
    return buildInvoke({ relayer: this.relayer, poolAddress: this.poolAddress, sid, rows: p.rows, sigs: [], networkId: this.networkId });
  }
  signedInvoke(sid, sigs, relayer = this.relayer) {
    const p = this.bySid.get(sid); if (!p || !relayer || !this.poolAddress) return null;
    return buildInvoke({ relayer, poolAddress: this.poolAddress, sid, rows: p.rows, sigs, networkId: this.networkId });
  }
  // delivery state transitions are off-journal / hash-neutral (excluded from plansForHash)
  mark(sid, state, extra = null) {
    const p = this.bySid.get(sid); if (!p) return false;
    p.state = state;
    if (extra && typeof extra === 'object') {
      if (extra.tx !== undefined) p.tx = extra.tx;
      if (extra.rTx !== undefined) p.rTx = extra.rTx;
      if (extra.op !== undefined) p.op = extra.op;
      if (extra.error !== undefined) p.error = extra.error;
      if (extra.ledger !== undefined) p.ledger = extra.ledger;
    }
    return true;
  }   // signed | sent | settled | failed | refunded-F
  pending() { return [...this.bySid.values()].filter(p => p.state === 'planned' || p.state === 'signed' || p.state === 'sent'); }
  // Deterministic plan fields only (for cluster consensus hash; excludes off-journal delivery state/tx)
  plansForHash() {
    return [...this.bySid.values()].sort((a, b) => a.sid - b.sid).map(p => ({
      sid: p.sid, key: p.key, address: p.address,
      rows: p.rows.map(([i, d]) => [i, d.toString()]),
      drops: p.drops, capped: p.capped, digest: p.digest, ...(p.refund ? { refund: true } : {}),
    }));
  }
  toJSON() { return [...this.bySid.values()].map(p => ({ ...p, rows: p.rows.map(([i, d]) => [i, d.toString()]) })); }
  static fromJSON(arr, opts) { const x = new PerExitPayouts(opts); for (const p of arr || []) x.bySid.set(p.sid, { ...p, rows: (p.rows || []).map(([i, d]) => [i, BigInt(d)]) }); return x; }
}
export { payBytes };
