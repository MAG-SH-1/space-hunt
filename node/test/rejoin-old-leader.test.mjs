// t2360a3: the leader is cut from all nodes for 1 s (> electMs), a new leader takes over, the link heals (reconnect after link loss).
// Must hold every round: never two leaders in the SAME term (sampled every 2 ms from the cut to the end), hunt not halted,
// the old leader steps down, drops its old-term tail, resyncs, and all 5 finish with the reference hash. 8 rounds.
import { setup, until, sleep } from './harness.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
for (let k = 1; k <= 8; k++) {
  const S = setup({ ticks: 500 }); const { nodes, net } = S; let on = false, dual = 0, dualAt = '';
  net.filter = (f, t) => !(on && (f === 0 || t === 0));
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 60, 5000);
  const samp = setInterval(() => { const by = {}; for (const n of nodes) if (n.isLeader() && !n.stopped) (by[n.term] = by[n.term] || []).push(n.id);
    for (const [t, ids] of Object.entries(by)) if (ids.length > 1) { dual++; dualAt = dualAt || `term ${t}: ${ids}`; } }, 2);
  on = true; await sleep(1000); on = false;
  const four = await until(() => nodes.slice(1).every(n => n.finished && n.result), 15000);
  const five = four && await until(() => nodes[0].finished && nodes[0].result, 3000);
  clearInterval(samp);
  const same = five && new Set(nodes.map(n => n.result.hash)).size === 1 && nodes[1].result.hash === S.refHash;
  ok(`round ${k}: no dual leader, hunt not halted, old leader rejoined, 5/5 same hash = reference, no node marked faulty`, dual === 0 && four && five && same && nodes.every(n => n.faulty.size === 0),
    `dual samples ${dual}${dualAt ? ' (' + dualAt + ')' : ''}, four ${four} five ${five}, rollbacks ${nodes.map(n => n.rollbacks || 0).join(',')}`);
  nodes.forEach(n => n.stop()); await sleep(50);
}
console.log(fails ? `rejoin-old-leader: ${fails} FAIL` : 'rejoin-old-leader: all passed'); process.exit(fails ? 1 : 0);
