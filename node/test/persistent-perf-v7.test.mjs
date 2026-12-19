import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { makePersistentEngine } from '../src/persistent-engine.mjs';
import { PersistentCluster } from '../src/persistent-cluster.mjs';
import { ClusterNode } from '../src/node.mjs';

const require = createRequire(import.meta.url);
const STARMAP = require('../game/live/3d/fixtures/starmap-active.json');

test('persistent-engine applyEntry runs 2000+ consecutive ticks in O(N) (<1000ms, not O(N^2))', () => {
  const leaderEng = makePersistentEngine({ starmap: STARMAP });
  const followerEng = makePersistentEngine({ starmap: STARMAP });
  const lw = leaderEng.create();
  let fw = followerEng.create();
  const journal = [];

  const t0 = performance.now();
  const ENTRIES = 1000;
  for (let seq = 1; seq <= ENTRIES; seq++) {
    const ticks = [[], []];
    for (const t of ticks) leaderEng.step(lw, t);
    const h = leaderEng.hash(lw);
    const r = followerEng.applyEntry(fw, ticks, h, journal);
    assert.equal(r.ok, true);
    fw = r.world;
    journal.push({ seq, term: 1, fromTick: (seq - 1) * 2, ticks, hash: h });
  }
  const ms = performance.now() - t0;
  assert.ok(ms < 1000, '2000 ticks took ' + Math.round(ms) + 'ms (must be O(N), not O(N^2))');
  assert.equal(fw.tick, 2000);
});

test('ClusterNode compactJournal bounds memory and sync? chunks to <=64 entries', () => {
  const sent = [];
  const eng = makePersistentEngine({ starmap: STARMAP });
  const net = { send: (from, to, m) => sent.push([to, m]), broadcast: () => {}, connected: () => [1, 2, 3], join: () => {} };
  const n = new ClusterNode({ id: 1, ids: [1, 2, 3], quorum: 2, net, engine: eng, hunt: { seed: 'p', seats: [], cap: 1, pool: Buffer.alloc(20), sid: 1, endTick: Infinity } });
  n.role = 'leader'; n.term = 1; n.leaderId = 1;

  for (let i = 0; i < 600; i++) {
    eng.step(n.world, []);
    const seq = n.jLen() + 1;
    n.journal.push({ seq, term: 1, fromTick: i, ticks: [[]], hash: eng.hash(n.world) });
  }
  n.commitSeq = 600;

  sent.length = 0;
  n.onMsg(2, { t: 'sync?', seq: 0, hash: null });
  assert.equal(sent.length, 64, 'sync? bounded to 64 entries per request');

  const dropped = n.compactJournal(500, 250);
  assert.equal(dropped, 350);
  assert.equal(n.journal.length, 250);
  assert.equal(n.journalBase, 350);
  assert.equal(n.jLen(), 600);
});

test('PersistentCluster restore() rotates oversized legacy v6 journal instantly without hanging', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-v7-rot-'));
  try {
    const jf = join(dir, 'persistent-journal.jsonl');
    const huge = Array.from({ length: 2500 }, (_, i) => JSON.stringify({ seq: i + 1, term: 1, fromTick: i * 2, ticks: [[], []], hash: '00' })).join('\n') + '\n';
    writeFileSync(jf, huge);
    const mesh = { send: () => {}, broadcast: () => {}, connected: () => [1, 2, 3] };
    const t0 = performance.now();
    const pc = new PersistentCluster({ id: 1, ids: [1, 2, 3], key: { priv: Buffer.alloc(32), pubHex: 'AA'.repeat(32) }, mesh, starmap: STARMAP, dir, cfg: { maxRestoreLines: 2000 } });
    const ms = performance.now() - t0;
    assert.ok(ms < 500, 'oversized legacy rotation took ' + Math.round(ms) + 'ms');
    assert.equal(pc.node.journal.length, 0);
    assert.ok(!existsSync(jf), 'oversized legacy file moved aside');
    assert.ok(readdirSync(dir).some(f => f.startsWith('persistent-journal.jsonl.legacy-')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('transport-ws.mjs uses 10000ms handshakeTimeout', () => {
  const src = readFileSync(new URL('../src/transport-ws.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('handshakeTimeout: 10000'));
});
