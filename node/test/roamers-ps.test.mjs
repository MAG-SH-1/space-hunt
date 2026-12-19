// Roaming Wardspike guards in the persistent sector (captain 18.12 18:43). Run: node --test test/roamers-ps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PersistentSector, C } from '../game/persistent-sector.mjs';
const RM = createRequire(import.meta.url)('../game/live/3d/roamers.js');
const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const ravens = sm.nodes.filter(n => n.type === 'raven').map(n => n.address);

function run(seedCfg = {}) {
  const s = new PersistentSector(sm, seedCfg);
  s.buyTicket(ravens[0], 0);
  let now = 0; const step = () => { now += 100; s.tick(now); };
  for (let i = 0; i < 20; i++) step();
  const o = s.roamers[3];
  const died = { x: o.x, y: o.y, z: o.z };
  let killed = false; while (!killed) killed = s.killRoamer(3, 1000).killed;
  const tKill = now;
  let back = null;
  for (let i = 0; i < 1200 && !back; i++) { step(); const e = s.events.find(e => e.t === 'roam-appear' && e.k === 3); if (e) back = { e, at: now }; }
  return { s, o, died, tKill, back };
}

test('killed roaming guard is gone for the existing 90 s, then reappears', () => {
  assert.equal(RM.RESPAWN_MS, 90000);
  const { s, o, tKill, back } = run();
  assert.ok(back, 'reappeared');
  const dt = back.at - tKill;
  assert.ok(dt >= 90000 && dt <= 90200, 'delay ' + dt);
  assert.equal(o.deadUntil, 0); assert.equal(o.hp, o.max);
});

test('reappears in a different place: away from death place, players, treasures and docks; variant 2 event', () => {
  for (const seed of ['persistent-1', 'seed-b', 'seed-c']) {
    const { s, o, died, back } = run({ seed });
    const p = { x: o.x, y: o.y };
    assert.ok(C.dist(p, died) >= s.cfg.screenUnits * 3, seed + ' death dist ' + C.dist(p, died));
    const ships = s.activeShips();
    if (ships.length) assert.ok(Math.min(...ships.map(q => C.dist(p, q))) >= s.minSpawnDist, seed + ' ship');
    const tr = [...s.treasures.values()].map(t => s.world.byAddr[t.address]);
    if (tr.length) assert.ok(Math.min(...tr.map(q => C.dist(p, q))) >= 1500, seed + ' treasure');
    const docks = s.world.nodes.filter(n => n && (n.type === 'raven' || n.type === 'eye'));
    assert.ok(Math.min(...docks.map(q => C.dist(p, q))) >= 1500, seed + ' dock');
    assert.equal(back.e.effect, 'variant2-particles');
  }
});

test('deterministic: same journal of time steps gives the same roamers', () => {
  const a = run(), b = run();
  assert.deepEqual(a.s.roamSnap(), b.s.roamSnap());
});

test('player death rules unchanged: sector die() still ends the player with the Lost rule', () => {
  const s = new PersistentSector(sm); s.buyTicket(ravens[0], 0);
  const p = s.players.get(ravens[0]); p.cargo = 3;
  const res = s.die(ravens[0], 1000);
  assert.equal(res.reason, 'death'); assert.equal(res.lost, 3); assert.equal(s.players.has(ravens[0]), false);
});
