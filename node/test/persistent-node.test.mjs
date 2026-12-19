import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PersistentRuntime, persistentEnabled } from '../src/persistent-runtime.mjs';
import { PerExitPayouts } from '../src/persistent-payout.mjs';
import { createClusterLeaders } from '../src/leaders.mjs';
import { resultDigest, payBytes } from '../src/result.mjs';
import { accountIdOf } from '../src/xahau.mjs';

const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const ravens = sm.nodes.filter(n => n.type === 'raven').map(n => n.address);
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const MIN = 25 * 60 * 1000;
const mk = () => { const leaders = createClusterLeaders({}); const payouts = new PerExitPayouts({ pool: accountIdOf(POOL), poolAddress: POOL }); return { rt: new PersistentRuntime({ starmap: sm, leaders, payouts }), leaders, payouts }; };

test('flag off by default', () => { assert.equal(persistentEnabled({}), false); assert.equal(persistentEnabled({ game: {} }), false); assert.equal(persistentEnabled({ game: { persistentSector: true } }), true); });

test('confirmed ticket enters at once; own bank session recorded', () => {
  const { rt } = mk();
  const r = rt.apply(['ticket', ravens[0], 501, null]);
  assert.equal(r.ok, true);
  assert.equal(rt.sector.players.get(ravens[0]).state, 'play');
  assert.equal(rt.bySid.get(501), ravens[0] + '#1');
  assert.equal(rt.apply(['ticket', ravens[0], 501, null]).why, 'ticket-already-applied');
});

test('personal timers 25 min + 60 s extract, exit counted once in crew stats, one payout plan', () => {
  const { rt, leaders, payouts } = mk();
  rt.apply(['ticket', ravens[0], 601, null]);
  const p = rt.sector.players.get(ravens[0]);
  p.balance = 7; p.looted = 9; p.cargo = 2;   // unloaded 7, 2 still in hold -> Lost
  rt.apply(['time', rt.sector.now + MIN + 1000]);
  assert.equal(rt.sector.players.get(ravens[0]).state, 'extract');
  const out = rt.apply(['time', rt.sector.now + 61000]);
  assert.equal(rt.sector.players.has(ravens[0]), false);
  const res = rt.sector.results.at(-1);
  assert.equal(res.paid, 7); assert.equal(res.lost, 2);
  const top = leaders.top(20).rows.find(x => x.address === ravens[0]);
  assert.equal(top.unloaded, 7); assert.equal(top.collected, 9); assert.equal(top.lost, 2); assert.equal(top.sessions, 1);
  assert.equal(leaders.sids().includes('S601'), true);
  rt.afterExits(); rt.afterExits();
  assert.equal(leaders.top(20).rows.find(x => x.address === ravens[0]).sessions, 1);   // not counted twice
  assert.equal(payouts.bySid.size, 1);
  const plan = payouts.bySid.get(601);
  assert.deepEqual(plan.rows, [[0, 7000000n]]);
  assert.equal(payouts.plan({ sid: 601 }, res).why, 'already-planned');   // no double payout
});

test('payout digest and unsigned R use the existing format', () => {
  const payouts = new PerExitPayouts({ pool: accountIdOf(POOL), poolAddress: POOL, relayer: ravens[1] });
  const r = payouts.plan({ sid: 700, bankDrops: '10000000' }, { key: 'a#1', address: ravens[0], paid: 3 });
  assert.equal(r.ok, true);
  assert.equal(r.plan.digest, resultDigest(accountIdOf(POOL), 700, [[0, 3000000n]]).toString('hex').toUpperCase());
  const tx = payouts.unsignedInvoke(700);
  assert.equal(tx.TransactionType, 'Invoke');
  const names = tx.HookParameters.map(h => Buffer.from(h.HookParameter.HookParameterName, 'hex').toString());
  assert.deepEqual(names, ['OP', 'SID', 'PAY']);
  assert.equal(tx.HookParameters[2].HookParameter.HookParameterValue, payBytes([[0, 3000000n]]).toString('hex').toUpperCase());
  const z = payouts.plan({ sid: 701 }, { key: 'b#1', address: ravens[2], paid: 0 });
  assert.deepEqual(z.plan.rows, []);   // nothing unloaded: R with empty PAY, bank back to G
  const cap = payouts.plan({ sid: 702, bankDrops: '2000000' }, { key: 'c#1', address: ravens[3], paid: 5 });
  assert.equal(cap.plan.drops, '2000000'); assert.equal(cap.plan.capped, true);
});

test('two players, different bank sessions, separate exits', () => {
  const { rt, payouts } = mk();
  rt.apply(['ticket', ravens[0], 801, null]);
  rt.apply(['ticket', ravens[1], 802, null]);
  rt.sector.players.get(ravens[1]).balance = 4;
  rt.apply(['input', ravens[1], 'exit']);
  rt.apply(['input', ravens[1], 'exit']);
  assert.equal(rt.sector.players.has(ravens[0]), true);
  assert.equal(payouts.bySid.size, 1); assert.equal(payouts.bySid.get(802).drops, '4000000');
});

test('welcome carries personal timers and warnings config', () => {
  const { rt } = mk();
  rt.apply(['ticket', ravens[0], 901, null]);
  const w = rt.welcome(ravens[0]);
  assert.equal(w.protocol, 'shevr-persistent-1'); assert.equal(w.timers.playMs, MIN); assert.equal(w.timers.extractMs, 60000); assert.deepEqual(w.timers.warnMs, [300000, 60000]);
  assert.equal(w.you.address, ravens[0]);
});
