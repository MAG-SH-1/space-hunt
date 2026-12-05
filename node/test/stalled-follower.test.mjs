// t2360b2: a follower with a BAD LINK must NOT depose a healthy leader (pre-vote).  Harness: 5 nodes, hb 10 ms, elect 80 ms.
// A: one follower fully cut from everyone 1 s (12x electMs), then back.  B: one follower 70% loss on all its links, 2 s.
// C: one-way loss (leader -> follower only), 1 s.  D: two followers cut at once (leader keeps 3/5).  E: CONTROL - leader really cut -> new leader.
import { setup, until, sleep } from './harness.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
async function scenario(name, drop, ms, { expectChange = false } = {}) {
  const S = setup({ ticks: 500 }); const { nodes, net } = S; let on = false;
  net.filter = (from, to) => !(on && drop(from, to));
  nodes.forEach((n, i) => n.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 60, 5000);
  const term0 = nodes[0].term; on = true; await sleep(ms); on = false;
  const healed = await until(() => nodes.some(n => n.isLeader()) && nodes.every(n => n.term === nodes.find(m => m.isLeader()).term), 3000);
  const L = nodes.find(n => n.isLeader());
  const info = `leader ${L && L.id}, terms ${nodes.map(n => n.term).join(',')} (was ${term0}), rollbacks ${nodes.map(n => n.rollbacks || 0).join(',')}`;
  if (expectChange) ok(`${name}: leader really unreachable -> a new leader is elected`, healed && L && L.id !== 0 && L.term > term0, info);
  else ok(`${name}: leader 0 stays, no term change, no campaign`, healed && L && L.id === 0 && nodes.every(n => n.term === term0) && nodes.every(n => !n.rt || n.rt.campaigns === 0), info);
  const live = nodes;   // E: the cut old leader must rejoin and catch up too (t2360a3 fix)
  const done = await until(() => live.every(n => n.finished && n.result), 20000);
  ok(`${name}: hunt finished, one hash on ${live.length} nodes (stalled/old leader caught up)`, done && new Set(live.map(n => n.result.hash)).size === 1 && live[0].result.hash === S.refHash);
  nodes.forEach(n => n.stop());
}
const touches = (k, f, t) => f === k || t === k;
await scenario('A follower 1 cut from all, 1 s', (f, t) => touches(1, f, t), 1000);
await scenario('B follower 2 at 70% loss on all links, 2 s', (f, t) => touches(2, f, t) && Math.random() < 0.7, 2000);
await scenario('C one-way loss leader->follower 3, 1 s', (f, t) => f === 0 && t === 3, 1000);
await scenario('D followers 1 and 4 cut at once, 1 s', (f, t) => touches(1, f, t) || touches(4, f, t), 1000);
await scenario('E CONTROL leader 0 cut from all, 1 s', (f, t) => touches(0, f, t), 1000, { expectChange: true });
console.log(fails ? `stalled-follower: ${fails} FAIL` : 'stalled-follower: all passed'); process.exit(fails ? 1 : 0);
