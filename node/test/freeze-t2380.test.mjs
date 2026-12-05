// t2360a3: deterministic repro of the LIVE t2380 hunt freeze after a leader link loss + reconnect.
// 1) leader 0 cut from all 1 s -> node 1 leads term 2.  2) link comes back first only for 1->0 'entry' messages (300 ms):
//    t2380: the stale leader 0 adopts term 2 but stays 'leader', heartbeats as leader in term 2, the real leader 1 steps down -> nobody leads -> FREEZE.
//    t2360a3: 0 steps down on the newer-term entry, drops its old-term tail, resyncs.  3) full heal. The hunt must finish on all 5 with the reference hash.
import { setup, until, sleep } from './harness.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
for (let k = 1; k <= 3; k++) {
  const S = setup({ ticks: 500 }); const { nodes, net } = S; let mode = 'open';
  net.filter = (f, t, m) => mode === 'open' || !(f === 0 || t === 0) || (mode === 'entries' && f === 1 && t === 0 && m && m.t === 'entry');
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 60, 5000);
  mode = 'cut'; await sleep(1000);
  const newL = nodes.find(n => n !== nodes[0] && n.isLeader());
  mode = 'entries'; await sleep(300); mode = 'open';
  const four = await until(() => nodes.slice(1).every(n => n.finished && n.result), 15000);
  const five = four && await until(() => nodes[0].finished && nodes[0].result, 3000);
  const st = nodes.map(n => `${n.id}:${n.role[0]}${n.term}/L${n.leaderId}/tk${n.world.tick}`).join(' ');
  ok(`round ${k}: new leader ${newL && newL.id} after the cut; stale leader reconnects -> hunt NOT frozen, 5/5 finish, hash = reference`,
    !!newL && four && five && new Set(nodes.map(n => n.result.hash)).size === 1 && nodes[1].result.hash === S.refHash, `end ${st}`);
  nodes.forEach(n => n.stop()); await sleep(50);
}
console.log(fails ? `freeze-t2380: ${fails} FAIL` : 'freeze-t2380: all passed'); process.exit(fails ? 1 : 0);
