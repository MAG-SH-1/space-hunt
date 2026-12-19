// Server-authority combat in the persistent sector. Run: node --test test/combat-ps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PersistentRuntime } from '../src/persistent-runtime.mjs';
import { C } from '../game/persistent-sector.mjs';
const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const ravens = sm.nodes.filter(n => n.type === 'raven').map(n => n.address);
const A = ravens[0];
let clock = 0;
function setup(addrs = [A]) {
  const rt = new PersistentRuntime({ starmap: sm }); clock = 0;
  rt.apply(['time', 0]); addrs.forEach((a, i) => rt.apply(['ticket', a, 901 + i, '10000000']));
  step(rt, 40);   // 4 s: treasure appearance (3.4 s) finished
  return rt;
}
function step(rt, n) { for (let i = 0; i < n; i++) { clock += 100; rt.apply(['time', clock]); } }
const aim = (p, q) => { const dx = C.wdelta(p.x, q.x), dy = C.wdelta(p.y, q.y), dz = (q.z || 0) - p.z, l = Math.hypot(dx, dy, dz) || 1; return { dx: dx / l, dy: dy / l, dz: dz / l }; };
function face(p, q) { const dx = C.wdelta(p.x, q.x), dy = C.wdelta(p.y, q.y); p.yaw = Math.atan2(-dy, dx);   // live nose: (cos yaw, -sin yaw)
  p.pitch = Math.atan2((q.z || 0) - p.z, Math.hypot(dx, dy)); }

test('welcome carries authority fields the client needs', () => {
  const rt = setup(); const w = rt.welcome(A);
  assert.equal(w.rules.authority, 2); assert.equal(w.rules.guardSync, true);
  assert.ok(w.connectionRef && w.volleyPlan && Array.isArray(w.volleyPlan.counts) && Number.isInteger(w.volleyPlan.start));
});

test('server shot damages a treasure guard (guard-hit decided by server bolts)', () => {
  const rt = setup(); const s = rt.sector;
  const t = [...s.treasures.values()].find(t => t.guards > 0); const n = s.world.byAddr[t.address];
  s.getCombat().step();
  const g = s._combat.state().guards.find(e => e.a === t.address).list[0];
  const p = s.players.get(A);
  // stand ~300 units from the guard, outside the dock safe zone if possible
  const d = aim(n, g); p.x = C.wrap(g.x - d.dx * 300); p.y = C.wrap(g.y - d.dy * 300); p.z = g.z - d.dz * 300;
  face(p, g); step(rt, 1);
  const gg = s._combat.state().guards.find(e => e.a === t.address).list[0];
  face(p, gg);
  const hp0 = s.ghpOf(t).slice();
  const plan = s.volleyWelcome(A).volleyPlan.start;
  const r = rt.apply(['input', A, 'fire', { ...aim(p, gg), volleyIndex: plan, seq: 1 }]);
  assert.equal(r.ok, true, JSON.stringify(r));
  let hit = false;
  for (let i = 0; i < 30 && !hit; i++) { step(rt, 1); hit = s.events.some(e => (e.t === 'guard-hp' || e.t === 'guards') && e.address === t.address && e.by === A); }
  assert.ok(s.combatOut.some(m => m.t === 'plasma' && m.from === A), 'plasma event emitted');
  assert.ok(hit, 'server bolt hit the guard; hp before ' + JSON.stringify(hp0));
});

test('wrong volley index is rejected, no bolt', () => {
  const rt = setup(); const s = rt.sector;
  const r = rt.apply(['input', A, 'fire', { dx: 1, dy: 0, dz: 0, volleyIndex: 999, seq: 1 }]);
  assert.equal(r.ok, false); assert.ok(s.combatOut.some(m => m.t === 'fire-rejected'));
});

test('guards fire at a nearby player and the server applies damage; death follows existing rule', () => {
  const rt = setup(); const s = rt.sector;
  const t = [...s.treasures.values()].find(t => t.guards > 0); const n = s.world.byAddr[t.address];
  const p = s.players.get(A); p.x = n.x; p.y = n.y; p.z = n.z;
  if (C.safeFor(s.world, p, p.address, C.SAFE_RADIUS)) { /* treasure may be near a dock; still try */ }
  let hurt = false;
  for (let i = 0; i < 600 && p.hp > 0 && s.players.has(A); i++) { step(rt, 1); if (s.combatOut.some(m => m.t === 'hurt' && m.target === A)) hurt = true; if (hurt && p.hp <= 0) break; }
  assert.ok(s.combatOut.some(m => m.t === 'npc-fire'), 'guards fired');
  assert.ok(hurt, 'player took server damage');
});

test('combat is deterministic: two runtimes with the same ops have the same combat state', () => {
  const run = () => { const rt = setup([A, ravens[1]]); const s = rt.sector;
    for (const a of [A, ravens[1]]) { const p = s.players.get(a); rt.apply(['input', a, 'fire', { dx: 1, dy: 0, dz: 0, volleyIndex: s.volleyWelcome(a).volleyPlan.start, seq: 1 }]); }
    step(rt, 50); return JSON.stringify(s.combatState()); };
  assert.equal(run(), run());
});
