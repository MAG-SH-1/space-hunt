// Deterministic hunt simulation (skeleton stand-in for hunt-room.mjs / hunt-combat.mjs).
// Rules that make replay identical on every node: fixed tick (250 ms like ROAM_TICK_MS), integer math only (milli-units),
// seeded PRNG (xorshift32) stored IN the state, inputs applied in journal order, no Date.now / Math.random / timers inside step().
import { createHash } from 'node:crypto';
export const TICK_MS = 250;
const W = 100000, H = 100000;                       // world size in milli-units
const rnd = s => { let x = s.rng >>> 0; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; s.rng = x; return x; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function createWorld({ seed = 1, players = [], guardians = 3, treasure = 0, ticks = 240 } = {}) {
  const s = { tick: 0, rng: seed >>> 0 || 1, endTick: ticks, paused: false, ships: {}, guardians: [], plasma: [], nextPlasma: 1, treasure, cargoPool: treasure };
  players.forEach((p, i) => { s.ships[p] = { x: 10000 + i * 20000, y: 10000, vx: 0, vy: 0, hp: 100, cargo: 0, banked: 0, alive: true, repairUsed: false }; });
  for (let i = 0; i < guardians; i++) s.guardians.push({ id: i, x: 50000 + (rnd(s) % 30000) - 15000, y: 60000 + (rnd(s) % 20000), hp: 200, cd: 0, target: null });
  return s;
}
// input: { p: player, a: 'thrust'|'fire'|'loot'|'unload'|'repair', dx, dy }
export function step(s, inputs) {
  if (s.tick >= s.endTick) return s;
  for (const inp of inputs) {
    const sh = s.ships[inp.p]; if (!sh || !sh.alive) continue;
    if (inp.a === 'thrust') { sh.vx = clamp(sh.vx + (inp.dx | 0), -900, 900); sh.vy = clamp(sh.vy + (inp.dy | 0), -900, 900); }
    else if (inp.a === 'fire') s.plasma.push({ id: s.nextPlasma++, owner: inp.p, x: sh.x, y: sh.y, vx: (inp.dx | 0) * 3, vy: (inp.dy | 0) * 3, ttl: 12 });
    else if (inp.a === 'loot' && s.cargoPool > 0) { const take = Math.min(s.cargoPool, 1000000); s.cargoPool -= take; sh.cargo += take; }
    else if (inp.a === 'unload') { sh.banked += sh.cargo; sh.cargo = 0; }
    else if (inp.a === 'repair' && !sh.repairUsed && sh.banked >= 5000000) { sh.banked -= 5000000; sh.repairUsed = true; sh.hp = 100; }
  }
  for (const id of Object.keys(s.ships).sort()) { const sh = s.ships[id]; if (!sh.alive) continue; sh.x = clamp(sh.x + sh.vx, 0, W); sh.y = clamp(sh.y + sh.vy, 0, H); }
  for (const g of s.guardians) {
    if (g.hp <= 0) continue;
    let best = null, bd = 0;
    for (const id of Object.keys(s.ships).sort()) { const sh = s.ships[id]; if (!sh.alive) continue; const d = Math.abs(sh.x - g.x) + Math.abs(sh.y - g.y); if (best === null || d < bd) { best = id; bd = d; } }
    g.target = best;
    if (best && bd < 40000) { if (g.cd <= 0) { const t = s.ships[best]; s.plasma.push({ id: s.nextPlasma++, owner: 'g' + g.id, x: g.x, y: g.y, vx: Math.sign(t.x - g.x) * 1500, vy: Math.sign(t.y - g.y) * 1500, ttl: 16 }); g.cd = 6 + (rnd(s) % 4); } else g.cd--; }
  }
  const keep = [];
  for (const pl of s.plasma) {
    pl.x += pl.vx; pl.y += pl.vy; pl.ttl--;
    let hit = false;
    if (pl.owner[0] === 'g') { for (const id of Object.keys(s.ships).sort()) { const sh = s.ships[id]; if (sh.alive && Math.abs(sh.x - pl.x) + Math.abs(sh.y - pl.y) < 2500) { sh.hp -= 10; if (sh.hp <= 0) { sh.alive = false; s.cargoPool += sh.cargo; sh.cargo = 0; } hit = true; break; } } }
    else { for (const g of s.guardians) if (g.hp > 0 && Math.abs(g.x - pl.x) + Math.abs(g.y - pl.y) < 3000) { g.hp -= 25; hit = true; break; } }
    if (!hit && pl.ttl > 0) keep.push(pl);
  }
  s.plasma = keep;
  s.tick++;
  return s;
}
export const canon = s => JSON.stringify(s, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v);
export const stateHash = s => createHash('sha256').update(canon({ ...s, paused: false })).digest('hex');   // 'paused' is local, not game state
export const clone = s => JSON.parse(JSON.stringify(s));
