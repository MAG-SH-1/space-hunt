// Persistent sector as a ClusterNode engine (same interface as engine-hunt.mjs), so the sector runs on the EXISTING
// cluster journal / leader / follower / election machinery on its own session channel ('PS').
//   world = { rt, tick, paused, endTick: Infinity }  (the sector never ends by itself)
//   one journal tick = PS_TICK_MS of sector time; time is tick-based (no wall clock), so every node replays to the same state.
//   journal inputs:
//     [address, { t: 'ps', k, ... }, sig]                  player input, signed with the session key of the player's ticket (checked by ClusterNode)
//     ['', { t: '_psTicket', a, sid, drops, pub }, 'ledger'] confirmed ticket (leader read it from the ledger; every follower re-checks it
//                                                          against its OWN ledger scan before accepting the entry)
import { createHash } from 'node:crypto';
import { PersistentRuntime } from './persistent-runtime.mjs';
import { huntInputDigest } from './engine-hunt.mjs';
import { verify as edVerify, createPublicKey } from 'node:crypto';
const pubObj = pub33 => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub33.subarray(1)]), format: 'der', type: 'spki' });   // same SHEVR-IN2 digest the client already signs for hunt inputs

export const PS_TICK_MS = 100;
export const PS_CHANNEL = 'PS';
export const psInputDigest = (sid, inp) => createHash('sha256').update('SHEVR-PSIN1|' + sid + '|' + JSON.stringify([inp[0], inp[1]])).digest();
const canon = v => v instanceof Map ? '{' + [...v.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map(([k, x]) => JSON.stringify(String(k)) + ':' + canon(x)).join(',') + '}'
  : v instanceof Set ? '[' + [...v].map(String).sort().map(x => JSON.stringify(x)).join(',') + ']'
  : typeof v === 'bigint' ? JSON.stringify(v.toString())
  : Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
  : JSON.stringify(v === undefined ? null : v);

export function makePersistentEngine({ starmap, cfg = {}, leaders = null, payouts = null, confirmed = null, overdue = null, onEvent = null }) {
  const players = new Map();   // shared with hunt.playerKeys: address -> session pub hex (latest ticket)
  const create = () => {
    const rt = new PersistentRuntime({ starmap, cfg, leaders, payouts, onEvent });
    players.clear();
    return { rt, tick: 0, paused: false, endTick: Infinity, players };
  };
  const applyInput = (w, inp) => {
    if (!Array.isArray(inp)) return;
    const [a, m] = inp;
    if (a === '' && m && m.t === '_psTicket') {
      w.rt.apply(['ticket', m.a, m.sid, m.drops ?? null, m.drops != null ? Math.floor(Number(m.drops) / 1e6) : null]);
      if (m.pub) players.set(m.a, String(m.pub).toUpperCase());
      return;
    }
    if (a === '' && m && m.t === '_psExpire') { w.rt.apply(['expire', m.sid, m.a, m.drops ?? null]); return; }
    if (!m || m.t !== 'ps') return;
    if (m.k === 'move' && [m.x, m.y].every(Number.isFinite)) w.rt.apply(['input', a, 'move', m.x, m.y, Number.isFinite(m.z) ? m.z : 0, Number.isFinite(m.yaw) ? m.yaw : undefined, Number.isFinite(m.pitch) ? m.pitch : undefined]);
    else if (['loot', 'unload', 'dock', 'exit'].includes(m.k)) w.rt.apply(['input', a, m.k, m.a]);
    else if (m.k === 'guard-hit' && typeof m.a === 'string') w.rt.apply(['input', a, 'guard-hit', m.a, Math.floor(+m.i)]);
    else if (m.k === 'fire') w.rt.apply(['input', a, 'fire', { dx: m.dx, dy: m.dy, dz: m.dz, volleyIndex: m.volleyIndex, seq: m.seq }]);
    else if (m.k === 'roam-hit' && Number.isInteger(m.i)) w.rt.apply(['input', a, 'roam-hit', m.i, Number.isFinite(m.dmg) ? m.dmg : undefined]);
  };
  const step = (w, inputs) => {
    for (const inp of inputs || []) applyInput(w, inp);
    w.tick++;
    w.rt.apply(['time', w.tick * PS_TICK_MS]);
  };
  const hash = w => {
    const s = w.rt.sector;
    const body = canon({ tick: w.tick, now: s.now, players: s.players, treasures: s.treasures, tempDocks: s.tempDocks, results: s.results, bank: s.bank,
      ticketN: s.ticketN, combat: s.combatState(), roamers: s.roamers, jackpotN: s.jackpotN, roamSeq: s.roamSeq, tickets: w.rt.tickets, keys: players, payouts: w.rt.payouts.plansForHash ? w.rt.payouts.plansForHash() : w.rt.payouts.toJSON(), exits: w.rt.exits });
    return createHash('sha256').update(body).digest('hex');
  };
  const rebuild = (hunt, journal) => { const w = create(hunt); for (const e of journal) for (const t of e.ticks) step(w, t); return w; };
  return {
    tickMs: PS_TICK_MS,
    create, step, rebuild, hash, players,
    inputDigest: huntInputDigest,
    inputMeta: inp => ({ p: inp[0], sig: inp[2], sys: inp[0] === '' && !!inp[1] && (inp[1].t === '_psTicket' || inp[1].t === '_psExpire') }),
    applyEntry(w, ticks, h, journal) {
      // follower: every ticket in the entry must be confirmed on THIS node's own ledger view
      if (confirmed && !this.restoring) for (const t of ticks) for (const inp of t) if (inp && inp[0] === '' && inp[1] && inp[1].t === '_psTicket' && !confirmed(inp[1])) return { ok: false, world: w, why: 'ticket-not-confirmed' };
      if (overdue && !this.restoring) for (const t of ticks) for (const inp of t) if (inp && inp[0] === '' && inp[1] && inp[1].t === '_psExpire' && !overdue(inp[1])) return { ok: false, world: w, why: 'expire-not-overdue' };
      // O(1) incremental step on current world w (matching engine-hunt.mjs); rebuild() ONLY on hash mismatch
      for (const t of ticks) step(w, t);
      if (hash(w) === h) return { ok: true, world: w };
      // Hash mismatch: rebuild clean previous world so w is never left corrupted, then reject or adopt
      const prev = rebuild(null, journal);
      prev.paused = w.paused;
      const n = rebuild(null, journal);
      for (const t of ticks) step(n, t);
      n.paused = w.paused;
      return hash(n) === h ? { ok: true, world: n } : { ok: false, world: prev };
    },
    checkInputs(e, w) {
      const rt = w.rt;
      for (const tick of e.ticks) for (const inp of tick) {
        if (!Array.isArray(inp)) return false;
        if (inp[0] === '' && inp[1] && (inp[1].t === '_psTicket' || inp[1].t === '_psExpire')) continue;
        const ks = [...rt.tickets.entries()].filter(([key]) => key.startsWith(inp[0] + '#')); const k = ks.length ? ks[ks.length - 1] : null;
        const sid = k ? rt.tickets.get(k[0]).sid : null;
        const pub = players.get(inp[0]);
        if (sid == null || !pub || !inp[2]) return false;
        try { if (!edVerify(null, huntInputDigest(sid, inp), pubObj(Buffer.from(pub, 'hex')), Buffer.from(inp[2], 'hex'))) return false; } catch { return false; }
      }
      return true;
    },
    payouts: () => [],   // the sector never finishes; per-exit R plans are in rt.payouts
  };
}
