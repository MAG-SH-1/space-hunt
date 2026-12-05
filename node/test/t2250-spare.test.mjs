// t2250 offline: swap seats (acqCap) and needReplacement with MXN 9. Nothing on chain.
import { acqCap, LeaseOps } from '../src/lease-ops.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const ML = 7;
// spare 0 (default) = t2249: never above 7 tokens, whatever MXN says
for (const mxn of [7, 9]) for (let t = 5; t <= 9; t++) for (let d = 0; d <= 3 && d <= t; d++) {
  const a = acqCap({ tokens: t, doomed: d, mxn, maxLeases: ML }), old = t < ML && t - d < ML && t < mxn; if (a.free !== old) ok('spare0 == old rule t=' + t + ' d=' + d + ' mxn=' + mxn, false); }
ok('spare 0: identical to t2249 for MXN 7 and 9 (t 5..9, doomed 0..3)', true);
ok('MXN 9, spare 0, 7 tokens, 3 no-extend: no A (t2247/t2249 behaviour)', !acqCap({ tokens: 7, doomed: 3, mxn: 9, maxLeases: ML }).free);
ok('MXN 9, spare 2, leaseRows 7 (hook v4): no A at 7 tokens', !acqCap({ tokens: 7, doomed: 3, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 7 }).free);
ok('MXN 9, spare 2, rows 9: A at 7 tokens with 3 doomed', acqCap({ tokens: 7, doomed: 3, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 9 }).free);
ok('MXN 9, spare 2, rows 9: A at 8 tokens with 3 doomed (live 5)', acqCap({ tokens: 8, doomed: 3, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 9 }).free);
ok('cap 9: no 10th token', !acqCap({ tokens: 9, doomed: 3, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 9 }).free);
ok('healthy 7, no doomed: no 8th (does not fill to 9)', !acqCap({ tokens: 7, doomed: 0, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 9 }).free);
ok('1 doomed: only 1 swap seat (cap 8)', acqCap({ tokens: 7, doomed: 1, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 9 }).free && !acqCap({ tokens: 8, doomed: 1, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 9 }).free);
ok('8 tokens, 1 doomed (live 7): no A', !acqCap({ tokens: 8, doomed: 1, mxn: 9, maxLeases: ML, spare: 2, leaseRows: 9 }).free);
ok('spare clamps to 2', acqCap({ tokens: 9, doomed: 5, mxn: 20, maxLeases: ML, spare: 9, leaseRows: 20 }).cap === 9);
ok('MXN unknown -> cap 7', acqCap({ tokens: 7, doomed: 3, mxn: null, maxLeases: ML, spare: 2, leaseRows: 9 }).cap === 7);
// needReplacement on a fake LeaseOps (standby 2, target 5)
const fake = (n, doomedN, mxn, pol = {}) => Object.assign(Object.create(LeaseOps.prototype), { policy: { target: 5, standby: 2, ...pol },
  chain: { table: async () => Array.from({ length: n }, (_, i) => ({ lid: 'L' + i })), hookParams: async () => ({ MXN: mxn }) },
  doomedLids: () => new Set(Array.from({ length: doomedN }, (_, i) => 'L' + i)) });
ok('needReplacement t2247-like: MXN 9, 7 tokens, 3 doomed -> false', !(await fake(7, 3, 9).needReplacement([])));
ok('needReplacement spare 2 rows 9: MXN 9, 7 tokens, 3 doomed -> true', await fake(7, 3, 9, { spare: 2, leaseRows: 9 }).needReplacement([]));
ok('needReplacement spare 2 rows 9: but MXN 7 on ledger -> false', !(await fake(7, 3, 7, { spare: 2, leaseRows: 9 }).needReplacement([])));
ok('needReplacement 6 tokens, 0 doomed (fill to 7) -> true', await fake(6, 0, 9, { spare: 2, leaseRows: 9 }).needReplacement([]));
console.log(fails ? 'FAIL ' + fails : 'PASS all'); process.exit(fails ? 1 : 0);
