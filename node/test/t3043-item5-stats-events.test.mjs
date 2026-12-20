// t3043 Item 5 (Bug 1): Persistent sector analytics events & probe (red before fix, green after)
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PersistentRuntime } from '../src/persistent-runtime.mjs';
import { makePersistentEngine } from '../src/persistent-engine.mjs';
import { createClusterAnalytics } from '../src/analytics/cluster-analytics.mjs';

const starmap = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const ravens = starmap.nodes.filter(n => n.type === 'raven').map(n => n.address);
const P1 = ravens[0];
const P2 = ravens[1];
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

const dir = mkdtempSync(join(tmpdir(), 't3043-stats-'));
try {
  // 1. State hash invariance: engine with onEvent vs without onEvent must produce identical state hash
  const captured = [];
  const ePlain = makePersistentEngine({ starmap, cfg: { seed: 42 } });
  const eObs = makePersistentEngine({ starmap, cfg: { seed: 42 }, onEvent: ev => captured.push(ev) });
  const w1 = ePlain.create(), w2 = eObs.create();
  const ticketInp = ['', { t: '_psTicket', a: P1, sid: 132, drops: '10000000', pub: 'ED' + '11'.repeat(32) }, 'ledger'];
  ePlain.step(w1, [ticketInp]);
  eObs.step(w2, [ticketInp]);
  ok(ePlain.hash(w1) === eObs.hash(w2), 'engine state hash identical with and without onEvent');
  ok(captured.some(e => e.kind === 'ps-join' && e.address === P1 && e.sid === 132), 'onEvent emits ps-join on ticket');

  // 2. PersistentRuntime emits loot, unload, exit, death, expire events
  const evs = [];
  const rt = new PersistentRuntime({ starmap, cfg: { seed: 42 }, onEvent: ev => evs.push(ev) });
  rt.apply(['ticket', P1, 132, '10000000', 10]);
  rt.apply(['time', 30_000]);
  const [trAddr, tr] = [...rt.sector.treasures.entries()][0] || [];
  if (trAddr && tr) {
    tr.guards = 0;
    const node = rt.sector.world.byAddr[trAddr];
    const p1 = rt.sector.players.get(P1);
    p1.x = node.x; p1.y = node.y; p1.z = node.z || 0;
    rt.apply(['input', P1, 'loot', trAddr]);
    rt.apply(['input', P1, 'dock']);
    rt.apply(['input', P1, 'unload']);
  }
  rt.apply(['input', P1, 'exit']);
  rt.apply(['ticket', P2, 133, '10000000', 10]);
  rt.apply(['input', P2, 'death']);
  rt.apply(['expire', 134, P2, '10000000']);

  ok(evs.some(e => e.kind === 'ps-join' && e.address === P1 && e.sid === 132), 'rt emits ps-join');
  ok(evs.some(e => e.kind === 'ps-loot' && e.address === P1 && e.coins > 0), 'rt emits ps-loot');
  ok(evs.some(e => e.kind === 'ps-unload' && e.address === P1 && e.coins > 0), 'rt emits ps-unload');
  ok(evs.some(e => e.kind === 'ps-exit' && e.address === P1 && e.reason === 'exit'), 'rt emits ps-exit');
  ok(evs.some(e => e.kind === 'ps-death' && e.address === P2 && e.sid === 133), 'rt emits ps-death');
  ok(evs.some(e => e.kind === 'ps-expire' && e.address === P2 && e.sid === 134), 'rt emits ps-expire');

  // 3. clusterAnalytics.psEvent records into S.events, S.rounds, S.econ, walletEvents and is idempotent
  const ca = createClusterAnalytics({
    dir,
    summary: () => ({ phase: 'idle', seats: 0, cap: 8, sid: null }),
    room: () => null,
    presence: () => 2,
    ps: () => ({ active: 1, bankXah: 55 })
  });
  ok(typeof ca.psEvent === 'function', 'clusterAnalytics exposes psEvent()');
  if (typeof ca.psEvent === 'function') {
    for (const e of evs) ca.psEvent(e);
    ca.flush();
    const q1 = ca.analytics.query('events', { period: '24h', limit: 100 });
    const kinds = new Set((q1.events || []).map(x => x.kind));
    ok(kinds.has('ps-join'), 'Statistics -> Events contains ps-join');
    ok(kinds.has('ps-unload'), 'Statistics -> Events contains ps-unload');
    ok(kinds.has('ps-death'), 'Statistics -> Events contains ps-death');
    ok(kinds.has('ps-exit'), 'Statistics -> Events contains ps-exit');
    ok(kinds.has('ps-expire'), 'Statistics -> Events contains ps-expire');

    const countBefore = (q1.events || []).length;
    // Replay same events (simulating restart/journal restore) -> must NOT duplicate
    for (const e of evs) ca.psEvent(e);
    ca.flush();
    const q2 = ca.analytics.query('events', { period: '24h', limit: 100 });
    ok((q2.events || []).length === countBefore, 'psEvent replay is idempotent (no duplicate events)');

    const wq = ca.walletQuery('wallet', { address: P1, period: '24h' });
    ok(wq && wq.ok && wq.wallet && wq.wallet.unloads > 0 && wq.wallet.unloaded > 0, 'walletQuery reflects persistent-sector unload for P1');
  }

  // 4. clusterProbe reflects live persistent sector state instead of legacy idle
  ca.analytics.sample();
  const ov = ca.analytics.query('overview', { period: '24h' });
  const live = ov && ov.current;
  ok(live && live.phase === 'hunt' && live.hunters === 1 && live.session === 'PS', 'clusterProbe reports live persistent sector phase=hunt hunters=1 session=PS');
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}
process.exit(fails ? 1 : 0);
