// Dishonest or failing leaders: wrong state, forged player input, quorum loss.
import { writeFileSync } from 'node:fs';
import { setup, until, sleep } from './harness.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };

// 1. leader credits a player in its own world (state hash no longer matches the replay)
{
  const S = setup(); const { nodes } = S;
  let done = false;
  nodes[0].tamperWorld = w => { if (!done && w.tick === 60) { w.ships[S.hunt.players[0]].banked += 30000000; done = true; } };
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes.slice(1).every(n => n.faulty.has(0)), 4000);
  ok('tampered state: every follower detects the hash mismatch and marks leader 0 faulty', nodes.slice(1).every(n => n.faulty.has(0)), nodes.slice(1).map(n => n.events.find(e => e[1] === 'FAULT leader')?.slice(1).join(' ')).join(' | '));
  const got = await until(() => nodes.slice(1).find(n => n.invoke), 10000);
  const L1 = nodes.slice(1).find(n => n.invoke);
  ok('an honest node takes over and finishes the hunt from the last good entry', got && L1.result.hash === S.refHash, L1 ? `leader ${L1.id}, final == reference: ${L1.result.hash === S.refHash}` : 'none');
  ok('the tampered result never gets a second signature (old leader alone < 3)', nodes[0].sigs.size <= 1 && (!nodes[0].invoke || nodes[0].result?.hash === S.refHash), `old leader sigs ${nodes[0].sigs.size}`);
  nodes.forEach(n => n.stop()); await sleep(20);
}
// 2. leader injects a player input that the player never signed
{
  const S = setup(); const { nodes } = S;
  nodes[0].tamperInputs = (tick, inputs) => { if (tick === 40) inputs.push({ p: S.hunt.players[1], a: 'loot', t: tick, sig: '00'.repeat(64) }); };
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes.slice(1).every(n => n.faulty.has(0)), 4000);
  ok('forged player input: followers reject the entry (player signature check) and drop the leader', nodes.slice(1).every(n => n.faulty.has(0) && n.events.some(e => e[1] === 'FAULT leader' && e[3] === 'forged-input')), '');
  const got = await until(() => nodes.slice(1).find(n => n.invoke), 10000);
  ok('hunt still ends with a majority-signed honest result', got && nodes.slice(1).find(n => n.invoke).result.hash === S.refHash, '');
  nodes.forEach(n => n.stop()); await sleep(20);
}
// 3. only 2 of 5 nodes alive: no leader, world stays paused, nothing can be paid, QUORUM_LOST once
{
  const S = setup(); const { nodes, net, sent } = S;
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes[1].world.tick >= 40, 4000);
  for (const i of [0, 1, 2]) { net.kill(i); nodes[i].stop(); }
  await sleep(400);
  const t3 = nodes[3].world.tick, t4 = nodes[4].world.tick;
  await sleep(200);
  ok('2 of 5 alive: no leader can be elected, world stays paused', !nodes[3].isLeader() && !nodes[4].isLeader() && nodes[3].world.paused && nodes[3].world.tick === t3 && nodes[4].world.tick === t4, `ticks ${t3}/${t4}`);
  ok('QUORUM_LOST signal sent once (cooldown), by the lowest live node only', sent.filter(m => m.kind === 'QUORUM_LOST').length === 1 && sent.find(m => m.kind === 'QUORUM_LOST').from === 3, JSON.stringify(sent.map(m => m.kind + '@' + m.from)));
  // a node comes back -> quorum again -> election -> resume
  net.revive(2); nodes[2].stopped = false; nodes[2].start();
  const back = await until(() => [2, 3, 4].some(i => nodes[i].isLeader() && !nodes[i].world.paused), 3000);
  ok('third node back: quorum restored, a leader is elected and the hunt resumes', back, [2, 3, 4].map(i => `${i}:${nodes[i].role}`).join(' '));
  nodes.forEach(n => n.stop()); await sleep(20);
}
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-tamper.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\ncluster tamper/quorum: ${pass}/${results.length} passed`);
process.exitCode = fails ? 1 : 0;
