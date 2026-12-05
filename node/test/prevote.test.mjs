// t2360b: (1) a node that stops hearing a HEALTHY leader (one bad link / stall) must not depose it: pre-vote refused, no term change.
// (2) a real leader loss still elects the next node in succession order, (3) succession order is honoured (custom list).
import { setup, until, sleep } from './harness.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
{ const S = setup({ ticks: 400 }); const { nodes, net } = S; let cut = false;
  net.filter = (from, to) => !(cut && ((from === 0 && to === 1) || (from === 1 && to === 0)));
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 60, 5000);
  const terms0 = nodes.map(n => n.term).join(','); cut = true; await sleep(400); cut = false;
  await sleep(100);
  ok('link 0<->1 cut for 400 ms (5x electMs): node 1 asked (pre-vote) but nobody changed term, leader stays 0', nodes[0].isLeader() && nodes.every(n => n.term === nodes[0].term) && nodes[1].rt.prevotes > 0 && nodes[1].rt.campaigns === 0,
    `terms before ${terms0} after ${nodes.map(n => n.term).join(',')}, node1 prevotes ${nodes[1].rt.prevotes} campaigns ${nodes[1].rt.campaigns}, refused ${nodes.slice(2).map(n => n.rt.preRefused).join(',')}`);
  const done = await until(() => nodes.every(n => n.finished && n.result), 15000);
  ok('hunt finished on all 5 with one hash (node 1 caught up after the cut)', done && new Set(nodes.map(n => n.result.hash)).size === 1);
  nodes.forEach(n => n.stop()); }
{ const S = setup({ ticks: 400 }); const { nodes, net } = S;
  nodes.forEach(n => { n.succession = [3, 2, 1, 0, 4]; });
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 60, 5000);
  const t0 = Date.now(); net.kill(0); nodes[0].stop();
  const el = await until(() => nodes.slice(1).some(n => n.isLeader()), 3000, 1); const L = nodes.slice(1).find(n => n.isLeader());
  ok('leader killed: next live node in the succession list (3) wins after a pre-vote', el && L.id === 3 && L.rt.prevotes >= 1 && L.rt.wins === 1, `leader ${L && L.id} after ${Date.now() - t0} ms (electMs 80)`);
  const done = await until(() => nodes.slice(1).every(n => n.finished && n.result), 15000);
  ok('hunt finished on the 4 live nodes, same hash; R invoke >= 3 sigs', done && new Set(nodes.slice(1).map(n => n.result.hash)).size === 1 && await until(() => L.invoke && L.sigs.size >= 3, 4000));
  nodes.forEach(n => n.stop()); }
console.log(fails ? `prevote: ${fails} FAIL` : 'prevote: all passed'); process.exit(fails ? 1 : 0);
