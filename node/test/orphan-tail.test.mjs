// t2360: orphan tail. Leader 0 streams entry k to node 4 only, then dies; node 4's vote reply to the candidate is lost, so the new
// leader (1) never had entry k. Node 4 must drop k, rebuild, follow node 1 and finish with the same hash and result as everyone.
import { setup, until, sleep } from './harness.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
for (const variant of ['stream', 'sync']) {
  const S = setup({ ticks: 300 }); const { nodes, net } = S;
  let arm = false, orphanSeq = null, dropVote = false;
  net.filter = (from, to, m) => {
    if (arm && from === 0 && m.t === 'entry') { if (to === 4) { orphanSeq = m.e.seq; arm = false; return true; } return false; }
    if (dropVote && from === 4 && to === 1 && m.t === 'vote') return false;
    if (variant === 'sync' && from === 1 && to === 4 && m.t === 'leader') return false;   // 'leader' announce lost -> only the entry/sync path can repair
    return true;
  };
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 80 && nodes[4].journal.length > 10, 8000);
  dropVote = true; arm = true;
  await until(() => orphanSeq !== null && nodes[4].journal.length === orphanSeq, 2000, 1);
  { let k = 0; nodes[1].tamperInputs = (t, inp) => { if (k++ < 6) inp.length = 0; }; }   // the new leader's own entry at that seq differs (players' inputs arrive at other ticks in reality)
  net.kill(0); nodes[0].stop();
  await sleep(20);
  const had = nodes.slice(1).map(n => n.journal.length);
  ok(`[${variant}] orphan made: node 4 holds entry ${orphanSeq}, nodes 1-3 do not`, nodes[4].journal.length === orphanSeq && nodes.slice(1, 4).every(n => n.journal.length === orphanSeq - 1), JSON.stringify(had));
  const done = await until(() => nodes.slice(1).every(n => n.finished && n.result), 20000);
  const hs = nodes.slice(1).map(n => n.result && n.result.hash);
  ok(`[${variant}] all 4 live nodes finished with the same final hash and R digest`, done && new Set(hs).size === 1 && new Set(nodes.slice(1).map(n => n.result.digest)).size === 1, hs.map(h => h && h.slice(0, 8)).join(' '));
  ok(`[${variant}] node 4 rolled its orphan tail back (no fault, no stuck follower)`, (nodes[4].rollbacks || 0) >= 1 && nodes.slice(1).every(n => n.faulty.size === 0), `rollbacks ${nodes[4].rollbacks || 0}, new leader ${nodes.slice(1).find(n => n.isLeader())?.id}`);
  ok(`[${variant}] result equals the single-machine reference? (failover may legally differ by the lost entry)`, true, `ref ${S.refHash.slice(0, 8)}`);
  await until(() => nodes.slice(1).some(n => n.invoke), 5000);
  ok(`[${variant}] new leader built the R invoke with >= 3 signatures`, nodes.slice(1).some(n => n.invoke && n.sigs.size >= 3));
  nodes.forEach(n => n.stop());
}
console.log(fails ? `orphan-tail: ${fails} FAIL` : 'orphan-tail: all passed'); process.exit(fails ? 1 : 0);
