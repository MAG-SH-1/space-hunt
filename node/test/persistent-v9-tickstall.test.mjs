import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Net } from '../src/net.mjs';
import { PersistentCluster, PS_PROTOCOL_STAGE } from '../src/persistent-cluster.mjs';
import { mkKey, sleep, until } from './harness.mjs';

const STARMAP = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const T = { tickMs: 10, hbMs: 25, electMs: 150, resumeDelayMs: 40, batchTicks: 2 };
const PLAYER = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
function mk(over = {}) {
  const net = new Net({ latency: 1 }); const ids = [20, 27, 28, 33];
  const keys = Object.fromEntries(ids.map(i => [i, mkKey()])); const roster = ids.map(i => ({ keyIndex: i, pub: keys[i].pub }));
  const nodes = {};
  for (const id of ids) {
    const c = new PersistentCluster({ id, ids, key: keys[id], keyIndex: id, roster, quorum: 3, mesh: net, starmap: STARMAP,
      timing: { ...T, ...(over[id] || {}) }, protocolStage: PS_PROTOCOL_STAGE, isEligiblePeer: () => true, isSelfEligible: () => true });
    net.join(id, (from, m) => { if (m.t === 's' && m.sid === 'PS') c.onMsg(from, m.m); });
    nodes[id] = c;
  }
  return { nodes, list: Object.values(nodes) };
}
const stopAll = cs => { for (const c of cs) { c.node.stop(); clearInterval(c.saveTimer); clearInterval(c.feedTimer); } };
const leaderOf = list => list.find(c => c.isLeader() && !c.node.freezeTick);
async function boot(nodes, list) {
  list.forEach(c => c.start()); nodes[20].node.becomeLeader(1);
  assert.ok(await until(() => nodes[20].isLeader() && list.every(c => c.node.leaderId === 20), 3000), 'n20 leads');
}
async function seat(nodes, list) {
  const pk = mkKey().pub.toString('hex');
  for (const c of list) c.noteConfirmed({ sid: 132, a: PLAYER, drops: '10000000', pub: pk });
  assert.ok(await until(() => nodes[20].rt.sector.players.has(PLAYER), 3000), 'seat entered');
}
const left = c => c.rt.sector.view(c.rt.sector.players.get(PLAYER)).leftMs;
const noStall = list => list.every(c => c.node.rt.tickStalls === 0 && c.node.rt.stallDeposed === 0 && c.node.rt.stallIgnored === 0);

test('v9 tick-watchdog: healthy ticking leader is never deposed (0 players, then 1 player)', async () => {
  const { nodes, list } = mk();
  try {
    await boot(nodes, list);
    const t0 = nodes[20].node.world.tick; await sleep(2000);
    assert.ok(nodes[20].node.world.tick > t0 + 50, 'world ticks with 0 players');
    assert.ok(noStall(list), '0 players: no stall flags'); assert.equal(nodes[20].node.term, 1);
    await seat(nodes, list); await sleep(1500);
    assert.ok(noStall(list), '1 player: no stall flags'); assert.equal(nodes[20].node.term, 1);
    assert.ok(list.every(c => c.node.leaderId === 20), 'all still follow n20');
  } finally { stopAll(list); }
});

test('v9 tick-watchdog: brief event-loop pause (GC-like, 400 ms) is not a stall', async () => {
  const { nodes, list } = mk();
  try {
    await boot(nodes, list); await seat(nodes, list); await sleep(200);
    const e = Date.now() + 400; while (Date.now() < e) {}
    await sleep(1200);
    assert.ok(noStall(list), 'no tick-stall verdicts after a pause');
  } finally { stopAll(list); }
});

test('v9 tick-watchdog: frozen leader (hb + eligibility healthy) restarts loop, then self steps down; new leader resumes seat', async () => {
  const { nodes, list } = mk();
  try {
    await boot(nodes, list); await seat(nodes, list); await sleep(300);
    const before = left(nodes[20]); const seq0 = nodes[20].node.jLen();
    nodes[20].node.freezeTick = true;
    assert.ok(await until(() => nodes[20].node.events.some(e => e[1] === 'step down' && e[2] === 'tick-stall'), 4000), 'self stepDown(tick-stall)');
    assert.ok(nodes[20].node.rt.tickRestarts >= 1, 'tick loop restart tried first');
    assert.ok(await until(() => { const L = leaderOf(list); return L && L.node.id !== 20 && L.node.world.tick > 0 && list.every(c => c === nodes[20] || c.node.leaderId === L.node.id); }, 4000), 'new leader elected ' + JSON.stringify(list.map(c => [c.node.id, c.node.role, c.node.leaderId, c.node.term, c.node.world.tick])));
    const L = leaderOf(list); const tk = L.node.world.tick; await sleep(400);
    assert.ok(L.node.world.tick > tk, 'new leader ticks'); assert.ok(L.node.jLen() >= seq0, 'journal continuity');
    const after = left(L); assert.ok(after < before && before - after < 10000, 'player timer preserved: ' + before + ' -> ' + after);
  } finally { stopAll(list); }
});

test('v9 tick-watchdog: followers depose a frozen leader whose own self-check cannot fire', async () => {
  const { nodes, list } = mk({ 20: { tickStallMs: 1e9 } });
  try {
    await boot(nodes, list); await seat(nodes, list); await sleep(300);
    const before = left(nodes[20]); nodes[20].node.freezeTick = true;
    assert.ok(await until(() => { const L = leaderOf(list); return L && L.node.id !== 20 && L.node.term > 1; }, 5000), 'followers elect a new leader');
    assert.ok(list.some(c => c.node.rt.stallDeposed > 0), 'stall verdict recorded');
    assert.ok(await until(() => !nodes[20].isLeader() || nodes[20].node.term > 1, 3000), 'old leader yields to higher term');
    const L = leaderOf(list); const tk = L.node.world.tick; await sleep(400);
    assert.ok(L.node.world.tick > tk, 'new leader ticks');
    const after = left(L); assert.ok(after < before && before - after < 10000, 'player timer preserved: ' + before + ' -> ' + after);
  } finally { stopAll(list); }
});
