import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sign as edSign } from 'node:crypto';
import { Net } from '../src/net.mjs';
import { PersistentCluster } from '../src/persistent-cluster.mjs';
import { huntInputDigest } from '../src/engine-hunt.mjs';
import { mkKey, sleep, until } from './harness.mjs';

const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const ravens = sm.nodes.filter(n => n.type === 'raven').map(n => n.address);
const T = { tickMs: 5, hbMs: 20, electMs: 150, resumeDelayMs: 100, batchTicks: 2 };

function mkNodes(net, ids, dirs = {}) {
  const keys = mkNodes.keys || (mkNodes.keys = ids.map(() => mkKey()));
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  return ids.map((id, i) => {
    const c = new PersistentCluster({ id, ids, key: keys[i], keyIndex: i, roster, quorum: 2, mesh: net, starmap: sm, timing: T, dir: dirs[id] || null });
    net.join(id, (from, m) => { if (m.t === 's' && m.sid === 'PS') c.onMsg(from, m.m); });
    return c;
  });
}
const stopAll = cs => { for (const c of cs) { c.node.stop(); clearInterval(c.saveTimer); clearInterval(c.feedTimer); } };
const hashes = cs => cs.map(c => c.status().hash);

test('3 nodes replicate the persistent sector through the cluster journal; leader loss keeps it', async () => {
  mkNodes.keys = null;
  const net = new Net({ latency: 2 });
  const cs = mkNodes(net, [0, 1, 2]);
  cs.forEach(c => c.start());
  cs[0].node.becomeLeader(1);
  assert.ok(await until(() => cs.every(c => c.node.leaderId === 0), 3000), 'leader 0');
  const pk = mkKey();
  for (const c of cs) c.noteConfirmed({ sid: 901, a: ravens[0], drops: '10000000', pub: pk.pub.toString('hex') });
  assert.ok(await until(() => cs.every(c => c.rt.bySid.has(901)), 3000), 'ticket on every node');
  assert.ok(cs.every(c => c.rt.sector.players.has(ravens[0])), 'ticket entered on every node');
  const msg = { t: 'ps', k: 'move', x: 1234, y: 2345, z: 0 };
  const sig = edSign(null, huntInputDigest(901, [ravens[0], msg]), pk.priv).toString('hex');
  cs[0].pushInput([ravens[0], msg, sig]);
  assert.ok(await until(() => cs.every(c => c.rt.sector.players.get(ravens[0]).x === 1234), 3000), 'signed move applied on every node');
  // forged move with another key must not be applied
  const bad = mkKey(); const m2 = { t: 'ps', k: 'move', x: 999, y: 999, z: 0 };
  cs[0].pushInput([ravens[0], m2, edSign(null, huntInputDigest(901, [ravens[0], m2]), bad.priv).toString('hex')]);
  await sleep(400);
  assert.ok(cs.every(c => c.rt.sector.players.get(ravens[0]).x === 1234), 'forged input rejected');
  await sleep(200);
  const jh = cs.map(c => c.node.journal.map(e => e.hash).join(',')); assert.equal(jh[0], jh[1]); assert.equal(jh[1], jh[2]);   // same committed journal
  const rh = cs.map(c => c.engine.hash(c.engine.rebuild(null, c.node.journal))); assert.equal(rh[0], rh[1]); assert.equal(rh[1], rh[2]);   // replay to the journal end = same sector
  const lead = cs.find(c => c.isLeader()); net.kill(lead.id);
  const alive = cs.filter(c => c.id !== lead.id);
  const el = await until(() => alive.some(c => c.isLeader()), 6000); assert.ok(el, 'new leader elected');
  assert.ok(alive.every(c => c.rt.bySid.has(901) && c.rt.sector.players.get(ravens[0]).x === 1234), 'sector survived leader loss');
  net.revive(lead.id);
  stopAll(cs);
});

test('all nodes down: sector restored from the saved journal', async () => {
  mkNodes.keys = null;
  const dir = mkdtempSync(join(tmpdir(), 'psj-'));
  const net = new Net({ latency: 2 });
  let cs = mkNodes(net, [0, 1, 2], { 0: dir + '/0', 1: dir + '/1', 2: dir + '/2' });
  cs.forEach(c => c.start()); cs[0].node.becomeLeader(1);
  await until(() => cs.every(c => c.node.leaderId === 0), 3000);
  for (const c of cs) c.noteConfirmed({ sid: 902, a: ravens[1], drops: '10000000', pub: null });
  await until(() => cs.every(c => c.rt.bySid.has(902)), 3000);
  await sleep(800);
  const seq = cs[1].node.journal.length;
  stopAll(cs);
  const net2 = new Net({ latency: 2 });
  cs = mkNodes(net2, [0, 1, 2], { 0: dir + '/0', 1: dir + '/1', 2: dir + '/2' });
  assert.ok(seq > 0 && cs.every(c => c.node.journal.length > 0), 'journal restored from file ' + seq + ' -> ' + cs.map(c => c.node.journal.length));
  assert.ok(cs.every(c => c.rt.bySid.has(902)), 'ticket present after restart');
  stopAll(cs);
});
