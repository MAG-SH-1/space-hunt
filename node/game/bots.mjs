// Synthetic hunters for tests: deterministic scripted clients that read the (leader's) game state like a real client
// would read the server feed, and emit the same wire messages (state / fire / loot / unload / repair) with epoch+seq.
// The emitted ops are recorded as the journal; replays never consult the bots again.
import { C, createHunt } from './hunt-core.mjs';
import { speedLimit } from './live/hunt-authority.mjs';
import { weaponStats } from './live/hunt-combat.mjs';
const unit = (dx, dy, dz) => { const l = Math.hypot(dx, dy, dz) || 1; return [dx / l, dy / l, dz / l]; };
export function makeBots(h, { style = 'mixed', seedNum = 1 } = {}) {
  const bots = [];
  let k = 0;
  for (const p of h.room.peers.values()) {
    const kind = style === 'mixed' ? ['raider', 'careful', 'pvp', 'kamikaze', 'raider'][k % 5] : style;
    bots.push({ address: p.address, kind, seq: 0, goal: null, idx: k++, repairTried: false, fireCd: 0 });
  }
  function msgBase(b) { const p = h.peer(b.address); return { epoch: p.authority.epoch, seq: ++b.seq }; }
  function think(b, tick) {
    const p = h.peer(b.address), w = h.room.world, ops = [];
    if (!p || !p.alive || p.dead || h.room.phase === 'end') return ops;
    const home = w.byAddr[p.address];
    const stats = { ...weaponStats(p.nft) }, vmax = speedLimit(p, stats);
    const open = h.treasures().filter(t => t.coins > 0).sort((a, b2) => C.dist(p, w.byAddr[a.address]) - C.dist(p, w.byAddr[b2.address]));
    const goHome = b.kind !== 'kamikaze' && b.kind !== 'hoarder' && (p.held || 0) > 0 && (open.length === 0 || h.room.phase === 'extract' || (p.held >= (b.kind === 'careful' ? 12 : 30)) || p.hp < p.max * 0.35);
    let tgt;
    if (goHome) tgt = home;
    else if (b.kind === 'pvp' && tick % 400 < 200) { const others = [...h.room.peers.values()].filter(q => q !== p && q.alive); tgt = others[0] || (open[0] && w.byAddr[open[0].address]) || home; }
    else tgt = open[0] ? w.byAddr[open[0].address] : home;
    // movement every 2 ticks (100 ms), at 0.7 of the authoritative speed limit, stop near the goal
    if (tick % 2 === 0) {
      const dx = C.wdelta(p.x, tgt.x), dy = C.wdelta(p.y, tgt.y), dz = tgt.z - p.z, d = Math.hypot(dx, dy, dz);
      const stop = goHome ? 600 : b.kind === 'kamikaze' ? 300 : 900, stepLen = Math.min(Math.max(0, d - stop), vmax * 0.7 * 0.1);
      const [ux, uy, uz] = unit(dx, dy, dz);
      const m = { t: 'state', ...msgBase(b), x: C.wrap(p.x + ux * stepLen), y: C.wrap(p.y + uy * stepLen), z: p.z + uz * stepLen, yaw: Math.atan2(-uy, ux), pitch: Math.asin(Math.max(-1, Math.min(1, uz))), eng: stepLen > 0 ? 1 : 0 };
      ops.push([b.address, m]);
    }
    // fire at the nearest guard / roamer / target hunter in range, every 6 ticks (300 ms)
    if (tick % 6 === b.idx % 6 && b.kind !== 'kamikaze') {
      let aim = null, best = 1100;
      for (const e of h.combat.snap(p)) for (const g of e.guards) { const d = C.dist(p, g); if (d < best) { best = d; aim = g; } }
      for (const r of h.room.roamers || []) if (!r.deadUntil) { const d = C.dist(p, r); if (d < best) { best = d; aim = r; } }
      if (b.kind === 'pvp') for (const q of h.room.peers.values()) if (q !== p && q.alive) { const d = C.dist(p, q); if (d < best) { best = d; aim = q; } }
      if (aim) {
        const [ux, uy, uz] = unit(C.wdelta(p.x, aim.x), C.wdelta(p.y, aim.y), aim.z - p.z);
        ops.push([b.address, { t: 'state', ...msgBase(b), x: p.x, y: p.y, z: p.z, yaw: Math.atan2(-uy, ux), pitch: Math.asin(Math.max(-1, Math.min(1, uz))) }]);
        h.combat.plan(p);
        ops.push([b.address, { t: 'fire', ...msgBase(b), volleyIndex: p.authority.volleyIndex, dx: ux, dy: uy, dz: uz }]);
      }
    }
    // loot / unload / repair attempts (the server decides)
    if (tick % 10 === 3) {
      const t = open.find(t => t.guards === 0 && C.dist(p, w.byAddr[t.address]) < C.SHOP_RADIUS);
      if (t && h.room.phase === 'hunt') ops.push([b.address, { t: 'loot', ...msgBase(b), address: t.address }]);
      if (C.unloadDock(w, p, home, C.SHOP_RADIUS)) {
        if ((p.held || 0) > 0) ops.push([b.address, { t: 'unload', ...msgBase(b) }]);
        if (p.hp < p.max && (p.balance || 0) >= 5 && !p.repairUsed) ops.push([b.address, { t: 'repair', ...msgBase(b) }]);
      }
    }
    return ops;
  }
  return { bots, think };
}
// Run a hunt with bots and record the journal: [{tick, ops}]
export function recordSession(cfg, { maxTicks = Infinity, style } = {}) {
  const h = createHunt(cfg), { bots, think } = makeBots(h, { style }), journal = [], hashes = [];
  // bots decide on the state at the end of tick t → their ops are applied at tick t+1 (the next journal slot)
  while (h.room.phase !== 'end' && h.room.tick < maxTicks) {
    const ops = []; for (const b of bots) ops.push(...think(b, h.room.tick));
    if (ops.length) journal.push({ tick: h.room.tick + 1, ops: structuredClone(ops) });
    h.step(ops); hashes.push(h.stateHash());
  }
  return { journal, hashes, result: h.result, hunt: h };
}
