import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Net } from '../src/net.mjs';
import { PersistentCluster, PS_PROTOCOL_STAGE } from '../src/persistent-cluster.mjs';
import { PersistentRuntime } from '../src/persistent-runtime.mjs';
import { PerExitPayouts } from '../src/persistent-payout.mjs';
import { accountIdOf } from '../src/xahau.mjs';
import { mkKey, sleep, until } from './harness.mjs';

const STARMAP = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const POOL_BUF = accountIdOf(POOL);
const T = { tickMs: 10, hbMs: 25, electMs: 150, resumeDelayMs: 40, batchTicks: 2 };
const stopAll = cs => { for (const c of cs) { c.node.stop(); clearInterval(c.saveTimer); clearInterval(c.feedTimer); } };

test('v8: ineligible peer (ledger:null / eligible:false) and mismatched-stage peer cannot steal leadership or freeze active seat', async () => {
  const net = new Net({ latency: 1 });
  const ids = [20, 21, 27, 28, 33];
  const keys = Object.fromEntries(ids.map(i => [i, mkKey()]));
  const roster = ids.map(i => ({ keyIndex: i, pub: keys[i].pub }));
  const eligibleSet = new Set([20, 27, 28, 33]);   // n21 is ineligible (e.g. Xahau RPC timeout / ledger: null)
  const nodes = {};
  for (const id of [20, 27, 28, 33]) {
    const c = new PersistentCluster({
      id, ids, key: keys[id], keyIndex: id, roster, quorum: 3, mesh: net, starmap: STARMAP,
      timing: T, protocolStage: PS_PROTOCOL_STAGE,
      isEligiblePeer: peerId => eligibleSet.has(peerId),
      isSelfEligible: () => eligibleSet.has(id),
    });
    net.join(id, (from, m) => { if (m.t === 's' && m.sid === 'PS') c.onMsg(from, m.m); });
    nodes[id] = c;
  }
  const list = Object.values(nodes);
  try {
    list.forEach(c => c.start());
    nodes[20].node.becomeLeader(1);
    assert.ok(await until(() => nodes[20].isLeader() && nodes[27].node.leaderId === 20, 3000), 'n20 elected leader');
    const player = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
    const pk = mkKey().pub.toString('hex');
    for (const c of list) c.noteConfirmed({ sid: 132, a: player, drops: '10000000', pub: pk });
    assert.ok(await until(() => nodes[20].rt.sector.players.has(player), 3000), 'seat entered on n20');
    const leftBefore = nodes[20].rt.sector.view(nodes[20].rt.sector.players.get(player)).leftMs;
    // Rogue ineligible node 21 sends higher-term leader hb, leader announce, and vote?
    for (const c of list) {
      c.node.onMsg(21, { t: 'hb', stage: PS_PROTOCOL_STAGE, term: 99, role: 'leader', seq: 0, tick: 0, commit: 0 });
      c.node.onMsg(21, { t: 'leader', stage: PS_PROTOCOL_STAGE, term: 99, seq: 0 });
      c.node.onMsg(21, { t: 'vote?', stage: PS_PROTOCOL_STAGE, term: 100, seq: 0, faulty: [] });
    }
    // Old-stage (v6/v7) peer sends mismatched or missing stage leader hb
    nodes[20].node.onMsg(27, { t: 'hb', stage: 'legacy-v6', term: 99, role: 'leader', seq: 0, tick: 0, commit: 0 });
    nodes[20].node.onMsg(27, { t: 'hb', term: 99, role: 'leader', seq: 0, tick: 0, commit: 0 });
    await sleep(220);
    assert.equal(nodes[20].isLeader(), true, 'n20 stayed leader');
    assert.equal(nodes[20].node.term, 1, 'term unchanged by ineligible/old-stage peers');
    assert.equal(nodes[27].node.leaderId, 20, 'n27 still follows n20');
    assert.equal(nodes[28].node.leaderId, 20, 'n28 still follows n20');
    assert.equal(nodes[33].node.leaderId, 20, 'n33 still follows n20');
    assert.ok(nodes[20].node.rt.ineligibleIgnored >= 3, 'ineligible/mismatched messages ignored');
    const leftAfter = nodes[20].rt.sector.view(nodes[20].rt.sector.players.get(player)).leftMs;
    assert.ok(leftAfter < leftBefore, 'player timer kept ticking: ' + leftBefore + ' -> ' + leftAfter);
  } finally {
    stopAll(list);
  }
});

test('v8: leader losing eligibility steps down immediately; eligible peer with longest journal resumes seat without reset', async () => {
  const net = new Net({ latency: 1 });
  const ids = [20, 27, 28, 33];
  const keys = Object.fromEntries(ids.map(i => [i, mkKey()]));
  const roster = ids.map(i => ({ keyIndex: i, pub: keys[i].pub }));
  const eligibleSet = new Set([20, 27, 28, 33]);
  const nodes = {};
  for (const id of ids) {
    const c = new PersistentCluster({
      id, ids, key: keys[id], keyIndex: id, roster, quorum: 3, mesh: net, starmap: STARMAP,
      timing: T, protocolStage: PS_PROTOCOL_STAGE,
      isEligiblePeer: peerId => eligibleSet.has(peerId),
      isSelfEligible: () => eligibleSet.has(id),
    });
    net.join(id, (from, m) => { if (m.t === 's' && m.sid === 'PS') c.onMsg(from, m.m); });
    nodes[id] = c;
  }
  const list = Object.values(nodes);
  try {
    list.forEach(c => c.start());
    nodes[20].node.becomeLeader(1);
    assert.ok(await until(() => nodes[20].isLeader() && nodes[27].node.leaderId === 20, 3000), 'n20 starts as leader');
    const player = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
    const pk = mkKey().pub.toString('hex');
    for (const c of list) c.noteConfirmed({ sid: 132, a: player, drops: '10000000', pub: pk });
    assert.ok(await until(() => nodes[27].rt.sector.players.has(player) && nodes[20].node.jLen() >= 3, 3000), 'seat replicated');
    const leftBeforeFailover = nodes[27].rt.sector.view(nodes[27].rt.sector.players.get(player)).leftMs;
    // Leader n20 loses eligibility (e.g. Xahau RPC fails)
    eligibleSet.delete(20);
    assert.ok(await until(() => !nodes[20].isLeader(), 2000), 'n20 stepped down immediately');
    assert.ok(await until(() => [27, 28, 33].some(id => nodes[id].isLeader()), 4000), 'eligible peer took over');
    const newLeaderId = [27, 28, 33].find(id => nodes[id].isLeader());
    assert.equal(newLeaderId, 27, 'lowest eligible id with full journal (n27) became leader');
    assert.ok(nodes[newLeaderId].rt.sector.players.has(player), 'active paid seat preserved across failover');
    await sleep(220);
    const leftAfterFailover = nodes[newLeaderId].rt.sector.view(nodes[newLeaderId].rt.sector.players.get(player)).leftMs;
    assert.ok(leftAfterFailover < leftBeforeFailover, 'seat resumed ticking: ' + leftBeforeFailover + ' -> ' + leftAfterFailover);
    assert.ok(leftAfterFailover > 1_400_000, 'seat leftMs preserved, not reset');
  } finally {
    stopAll(list);
  }
});

test('v8: collecting ALL treasure does NOT trigger legacy 1-min extract; exit pays immediately & allows instant re-entry', async () => {
  const payouts = new PerExitPayouts({ pool: POOL_BUF, poolAddress: POOL, relayer: POOL, networkId: 21337 });
  const rt = new PersistentRuntime({ starmap: STARMAP, payouts });
  const addr = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
  const ent = rt.apply(['ticket', addr, 140, '10000000']);
  assert.equal(ent.ok, true, 'ticket admitted immediately');
  assert.ok(rt.sector.treasures.size > 0, 'ticket added treasure to sector');
  for (const [tAddr, tr] of [...rt.sector.treasures.entries()]) {
    tr.guards = 0;
    const node = rt.sector.world.byAddr[tAddr];
    rt.apply(['input', addr, 'move', node.x, node.y, node.z || 0]);
    const lr = rt.apply(['input', addr, 'loot', tAddr]);
    assert.equal(lr.ok, true, 'loot succeeded');
  }
  assert.equal(rt.sector.treasures.size, 0, 'ALL treasure in sector collected');
  rt.apply(['time', rt.sector.now + 5000]);
  const p = rt.sector.players.get(addr);
  assert.equal(p.state, 'play', 'state stays play after collecting all treasure (no 1-min extract!)');
  const view = rt.sector.view(p);
  assert.ok(view.leftMs > 24 * 60_000, 'personal 25-min timer intact: ' + view.leftMs);
  rt.apply(['input', addr, 'dock']);
  const unl = rt.apply(['input', addr, 'unload']);
  assert.equal(unl.ok, true, 'unload at dock succeeded');
  assert.ok((unl.amount || unl.balance) > 0, 'coins credited to balance');
  const ex = rt.apply(['input', addr, 'exit']);
  assert.ok(Array.isArray(ex) && ex.length === 1, 'voluntary exit succeeded');
  assert.equal(rt.sector.players.has(addr), false, 'seat removed on exit');
  assert.equal(rt.payouts.pending().length, 1, 'Space Bank payout planned immediately');
  assert.equal(rt.payouts.pending()[0].sid, 140);
  const ent2 = rt.apply(['ticket', addr, 141, '10000000']);
  assert.equal(ent2.ok, true, 'instant re-entry on new ticket succeeded');
  const v2 = rt.sector.view(rt.sector.players.get(addr));
  assert.equal(v2.state, 'play');
  assert.ok(v2.leftMs >= rt.sector.cfg.playMs - 1000, 'fresh personal timer granted');
});
