// Documents lease-ops.coordId: already filters coordOrder to live, then sorted leftovers. No network.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/lease-ops.mjs', import.meta.url), 'utf8');
const m = src.match(/async coordSeq\(\) \{ const l = this\.live\(\), ord = Array\.isArray\(this\.policy\.coordOrder\) \? this\.policy\.coordOrder : \[\];\s*let seq = \[\.\.\.ord\.filter\(id => l\.includes\(id\)\), \.\.\.l\.filter\(id => !ord\.includes\(id\)\)\.sort/);   // t2651: the base order now lives in coordSeq (then roster-first, doomed dropped, funded)
const ok = (n, c, x = '') => { console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!c) process.exitCode = 1; };
ok('coordSeq (t2651) still filters coordOrder to live then appends sorted leftovers', !!m);

function coordSeq(ord, l) {
  return [...ord.filter(id => l.includes(id)), ...l.filter(id => !ord.includes(id)).sort((a, b) => a - b)];
}
const STALE = [1, 2, 3, 4, 5], V56 = [15, 18, 20, 21, 23, 24, 25];
const seq = coordSeq(STALE, V56);
ok('v56 + stale coordOrder: first coordinator is 15 (flow24)', seq[0] === 15 && seq.join() === V56.join(), JSON.stringify(seq));
ok('a member still in coordOrder keeps priority (15 first if listed)', coordSeq([20, 1], V56)[0] === 20);

console.log(process.exitCode ? 'FAIL' : 'OK  3 tests');
process.exit(process.exitCode || 0);
