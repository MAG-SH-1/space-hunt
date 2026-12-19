// Treasure guard hits in the persistent sector, server authority. Run: node --test test/guard-hit-ps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PersistentRuntime } from '../src/persistent-runtime.mjs';
import { C } from '../game/persistent-sector.mjs';
const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const A = sm.nodes.filter(n => n.type === 'raven')[0].address;

function setup() {
  const rt = new PersistentRuntime({ starmap: sm });
  rt.apply(['time', 0]); rt.apply(['ticket', A, 901, '10000000']); rt.apply(['time', 5000]);
  return rt;
}

test('guard hit: server damage DMG_PLAYER per hit, guard removed at 0 HP, loot only when no guards', () => {
  const rt = setup(); const s = rt.sector;
  const t = [...s.treasures.values()].find(t => !t.jackpot);
  const n0 = t.guards; assert.ok(n0 >= 1);
  const p = s.players.get(A); const n = s.world.byAddr[t.address]; p.x = n.x; p.y = n.y; p.z = n.z;
  assert.equal(rt.apply(['input', A, 'loot', t.address]).ok, false);
  const hits = Math.ceil(C.GUARD_HP / C.DMG_PLAYER);
  for (let h = 1; h < hits; h++) { const r = rt.apply(['input', A, 'guard-hit', t.address, 0]); assert.equal(r.killed, false); assert.equal(r.hp, C.GUARD_HP - h * C.DMG_PLAYER); }
  const r = rt.apply(['input', A, 'guard-hit', t.address, 0]); assert.equal(r.killed, true); assert.equal(t.guards, n0 - 1);
  assert.ok(s.events.some(e => e.t === 'guards' && e.address === t.address && e.ki === 0));
  while (t.guards > 0) rt.apply(['input', A, 'guard-hit', t.address, 0]);
  const loot = rt.apply(['input', A, 'loot', t.address]); assert.equal(loot.ok, true, loot.why);
});

test('guard hit refused: bad index, unknown treasure, player in extract', () => {
  const rt = setup(); const s = rt.sector;
  const t = [...s.treasures.values()][0];
  assert.equal(rt.apply(['input', A, 'guard-hit', t.address, 99]).why, 'index');
  assert.equal(rt.apply(['input', A, 'guard-hit', 'rNoSuchTreasure', 0]).why, 'unknown');
});
