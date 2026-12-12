// Cluster engine adapter for the deterministic live-rules hunt core (game/hunt-core.mjs).
// world = { h, paused, tick, endTick }. Inputs are journal ops [address, wireMsg] exactly as players sent them to the leader.
// No clone of the combat closure exists, so a follower steps its own world in place; on a hash mismatch it rebuilds its world
// from its own verified journal (replay from tick 0, ~0.1 s per 1000 ticks) and reports the leader as faulty.
import { createHash } from 'node:crypto';
import { createHunt, TICK_MS } from '../game/hunt-core.mjs';
import { attachParity } from '../game/parity.mjs';
import { makeEnrich } from './feed-extra.mjs';   // t2721: view-only feed enrichment (lootDenied d/pos, absolute phase end, serverNow)
import { refundRows } from './lead-policy.mjs';   // t2656   // t2290: display-only DO messages (clock-sync, spendDenied, clock, stats, hull, cluster-payout)
const wrap = h => ({ h, paused: false, get tick() { return h.room.tick; }, get endTick() { return h.room.phase === 'end' ? h.room.tick : Infinity; } });
export const huntInputDigest = (sid, inp) => createHash('sha256').update('SHEVR-IN2|' + sid + '|' + JSON.stringify([inp[0], inp[1]])).digest();
export function makeHuntEngine({ starmap, parity = true }) {
  // t2629s (Игра t2619 / captain t2629u): players must see the session as 'S'+sid (e.g. 'S114'), not '<seed>#1' — the client's revoke hold keys on it.
  // HASH-NEUTRAL on purpose: the core keeps room.session = '<seed>#1', because every folded event (phase/locked/reject/session-end, plasma 'round')
  // goes into the state hash (evh) that followers check against the leader every entry. Renaming it inside the core would split an old/new mixed
  // mesh and change the hashes of every replayed journal. Instead only what players SEE is renamed: the welcome view and the leader's event feed
  // (_onEvent strings, incl. display-only parity messages). Journal, state hash, R digest and session maps ('S'+sid already) are unchanged.
  const create = hunt => {
    const name = hunt.game && /^S\d+$/.test(String(hunt.game.sid || '')) ? String(hunt.game.sid) : null;
    let rw = null; const early = [];   // events folded while createHunt() starts (phase 'hunt') are held until the core's session name is known
    let wref = null; const enrich = makeEnrich(() => wref && wref.h.room, hunt._wall);   // t2721: the feed copy only; the core already folded the original string
    const feed = (tick, to, s) => { if (!hunt._onEvent) return; if (!rw) { early.push([tick, to, s]); return; } hunt._onEvent(tick, to, enrich(to, rw(s))); };
    const w = wrap(createHunt({ ...hunt.game, starmap, onEvent: feed, onNote: (kind, f) => { if (hunt._onNote) hunt._onNote(kind, f); } }));   // onNote: log-only drops (t2721)
    wref = w;   // _onEvent: gateway feed (leader only)
    const legacy = w.h.room.session, lq = JSON.stringify(legacy), nq = name ? JSON.stringify(name) : null;
    rw = nq && lq !== nq ? (s => typeof s === 'string' && s.includes(lq) ? s.split(lq).join(nq) : s) : (s => s);
    if (nq && lq !== nq) { const core = w.h.welcome; w.h.welcome = a => { const m = core(a); return m && m.session === legacy ? { ...m, session: name } : m; }; }   // view only (not hashed)
    { const core = w.h.welcome, wall = hunt._wall || (() => Date.now()); w.h.welcome = a => { const m = core(a); if (!m) return m; const now = wall(), r = w.h.room, left = r.phaseUntil ? Math.max(0, r.phaseUntil - r.tick * 50) : null; return { ...m, serverNow: now, ...(left !== null && (r.phase === 'hunt' || r.phase === 'extract') ? { phaseEndsAt: now + left } : {}) }; }; }   // t2721 view only (not hashed)
    for (const [t, to, s] of early.splice(0)) hunt._onEvent && hunt._onEvent(t, to, enrich(to, rw(s)));
    if (parity) w.parity = attachParity(w.h, (to, m) => hunt._onEvent && hunt._onEvent(w.h.room.tick, to, enrich(to, rw(JSON.stringify(m)))), hunt._parityExt || {});   // t2290: not hashed, not journaled
    if (hunt.game && Number.isInteger(hunt.game.refundNoJoinDrops) && hunt.game.refundNoJoinDrops > 0 && hunt.game.requireJoin === true) w.refundNoJoinDrops = hunt.game.refundNoJoinDrops;   // t2656 (not hashed: R rows only)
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
      // t2656: from game.requireJoinFromSid (session boundary) a paid seat that never joined (still in room.latePaid at the end) gets its ticket
      //   back as an R row (hook v0.7.6: R PAY rows may pay any seat <= the session bank; no hook change). Refunds first, winners scaled into the rest.
      if (w.refundNoJoinDrops > 0) return refundRows({ seats, latePaid: new Set([...w.h.room.latePaid, ...(w.h.room.noDock || [])]), balances: bal, refundDrops: w.refundNoJoinDrops, cap });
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
