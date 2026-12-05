// Cluster engine adapter for the deterministic live-rules hunt core (game/hunt-core.mjs).
// world = { h, paused, tick, endTick }. Inputs are journal ops [address, wireMsg] exactly as players sent them to the leader.
// No clone of the combat closure exists, so a follower steps its own world in place; on a hash mismatch it rebuilds its world
// from its own verified journal (replay from tick 0, ~0.1 s per 1000 ticks) and reports the leader as faulty.
import { createHash } from 'node:crypto';
import { createHunt, TICK_MS } from '../game/hunt-core.mjs';
import { attachParity } from '../game/parity.mjs';   // t2290: display-only DO messages (clock-sync, spendDenied, clock, stats, hull, cluster-payout)
const wrap = h => ({ h, paused: false, get tick() { return h.room.tick; }, get endTick() { return h.room.phase === 'end' ? h.room.tick : Infinity; } });
export const huntInputDigest = (sid, inp) => createHash('sha256').update('SHEVR-IN2|' + sid + '|' + JSON.stringify([inp[0], inp[1]])).digest();
export function makeHuntEngine({ starmap, parity = true }) {
  const create = hunt => { const w = wrap(createHunt({ ...hunt.game, starmap, onEvent: (tick, to, s) => hunt._onEvent && hunt._onEvent(tick, to, s) }));   // _onEvent: gateway feed (leader only)
    if (parity) w.parity = attachParity(w.h, (to, m) => hunt._onEvent && hunt._onEvent(w.h.room.tick, to, JSON.stringify(m)), hunt._parityExt || {});   // t2290: not hashed, not journaled
    return w; };
  const stepW = (w, inputs) => { if (w.h.room.phase !== 'end') { w.parity && w.parity.before(inputs); w.h.step(inputs); w.parity && w.parity.after(); } };
  const rebuild = (hunt, journal) => { const w = create(hunt); for (const e of journal) for (const t of e.ticks) stepW(w, t); return w; };
  return {
    tickMs: TICK_MS,
    create, step: stepW, rebuild,   // t2360: node.truncateTo() rebuilds a follower world from its kept journal prefix
    hash: w => w.h.stateHash(),
    applyEntry(w, ticks, hash, journal, hunt) {
      for (const t of ticks) stepW(w, t);
      if (w.h.stateHash() === hash) return { ok: true, world: w };
      const back = rebuild(hunt, journal); back.paused = w.paused;   // undo: our verified prefix only
      return { ok: false, world: back };
    },
    // bank 'R' rows: [seatIdx, drops], balances are XAH coins (1 coin = 1 XAH) → drops; never above the session bank cap
    payouts(w, seats, cap) {
      const res = w.h.result; if (!res) return [];
      const bal = new Map(res.payouts.map(p => [p.address, BigInt(Math.round(p.balance * 1e6))]));
      const rows = []; for (const s of [...seats].sort((a, b) => a.idx - b.idx)) { const d = bal.get(s.address); if (d && d > 0n) rows.push([s.idx, d]); }
      const sum = rows.reduce((a, r) => a + r[1], 0n);
      if (sum > BigInt(cap)) return rows.map(([i, d]) => [i, d * BigInt(cap) / sum]).filter(r => r[1] > 0n);
      return rows;
    },
    // phase 3: a journal op is [address, wireMsg, sig?]; the player's session key signs [address, wireMsg] (sig excluded)
    inputDigest: (sid, inp) => huntInputDigest(sid, inp),
    inputMeta: inp => ({ p: inp[0], sig: inp[2], sys: inp[0] === '' && !inp[2] && !!inp[1] && inp[1].t === '_drop' && typeof inp[1].a === 'string' && Object.keys(inp[1]).length === 2 }),   // t2360a5: only {t:'_drop', a} is a system op
  };
}
// Players for local tests: a recorded bot journal keyed by tick (ops for the step from tick t to t+1 sit at t+1).
export class JournalClients {
  constructor(journal) { this.script = new Map(journal.map(e => [e.tick, e.ops])); this.leader = null; }
  connect(id) { this.leader = id; }
  take(leaderId, tick) { return leaderId === this.leader ? structuredClone(this.script.get(tick + 1) || []) : []; }
}
