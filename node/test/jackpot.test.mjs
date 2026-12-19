// Jackpot reserve tests (captain 18.12 18:42). Run: node --test test/jackpot.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PersistentSector, C } from '../game/persistent-sector.mjs';

const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const ravens = sm.nodes.filter(n => n.type === 'raven').map(n => n.address);
const mk = () => new PersistentSector(sm, { playerLimit: 64 });
// one ticket = one entry; the player leaves at once so the next ticket can be bought by the same raven
function ticket(s, i, now) { const a = ravens[i % ravens.length]; if (s.players.has(a)) s.exit(a, now); const r = s.buyTicket(a, now); assert.ok(r.ok, r.why); return r; }
const live = s => [...s.treasures.values()];
const total = s => live(s).reduce((a, t) => a + t.coins, 0);

test('reserve: 20% of each ticket (2 of 10), other 8 placed, uneven split', () => {
  const s = mk(); const r = ticket(s, 0, 0);
  assert.equal(s.bank.jackpotReserve, 2);
  const own = live(s).filter(t => !t.jackpot);
  assert.equal(own.reduce((a, t) => a + t.coins, 0), 8);
  assert.equal(r.treasure.reduce((a, t) => a + t.coins, 0), 8);
});

test('jackpot appears when reserve reaches 20 (after 10 tickets), once, then reserve restarts', () => {
  const s = mk();
  for (let i = 0; i < 9; i++) { ticket(s, i, i * 1000); assert.equal(s.bank.jackpotReserve, 2 * (i + 1)); assert.equal(live(s).filter(t => t.jackpot).length, 0); }
  ticket(s, 9, 9000);
  const j = live(s).filter(t => t.jackpot);
  assert.equal(j.length, 1); assert.equal(j[0].coins, 20); assert.equal(s.bank.jackpotReserve, 0);
  assert.ok(s.events.some(e => e.t === 'treasure-appear' && e.jackpot && e.effect === 'variant2-particles'));
  for (let i = 10; i < 19; i++) ticket(s, i, i * 1000);
  assert.equal(live(s).filter(t => t.jackpot).length, 1); assert.equal(s.bank.jackpotReserve, 18);
  ticket(s, 19, 19000);
  assert.equal(live(s).filter(t => t.jackpot).length, 2); assert.equal(s.bank.jackpotReserve, 0);
});

test('coin conservation: reserve + placed treasures = ticket coins', () => {
  const s = mk();
  for (let i = 0; i < 25; i++) {
    ticket(s, i, i * 1000);
    assert.equal(s.bank.jackpotReserve + total(s), 10 * (i + 1), 'ticket ' + (i + 1));
    assert.equal(s.bank.placed, total(s));
  }
});

test('jackpot guards: old jackpotGuardHpX rule (20 coins -> x2), stronger than normal guards', () => {
  const s = mk(); for (let i = 0; i < 10; i++) ticket(s, i, i * 1000);
  const j = live(s).find(t => t.jackpot); const n = s.world.byAddr[j.address];
  assert.equal(j.guardHpX, C.jackpotGuardHpX(20)); assert.equal(j.guardHpX, 2);
  assert.equal(n.treasure.jackpot, true); assert.equal(n.treasure.guardHp, C.GUARD_HP * 2);
  assert.ok(j.guards >= 1);
  for (const t of live(s).filter(t => !t.jackpot)) assert.ok(!s.world.byAddr[t.address].treasure.guardHp);
});

test('jackpot placed away from players like other new treasure', () => {
  const s = mk(); for (let i = 0; i < 10; i++) ticket(s, i, i * 1000);
  const j = live(s).find(t => t.jackpot);
  if (!j.relaxed) assert.ok(j.minShipDist >= s.minSpawnDist, String(j.minShipDist));
});
