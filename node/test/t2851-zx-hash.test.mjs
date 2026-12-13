// t2851 zx: HASH-NEUTRAL proof. (1) the state-hash closure (core + engine + consensus node/result/sim, all their relative imports) is byte-identical to zw AND zs (the live-hash baseline)
// and contains none of the zx changed files; (2) the whole non-test tree differs from zw in exactly the changed files; (3) game/* is identical to zw.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), ZX = resolve(HERE, '..'), ZW = resolve(HERE, '../../../t2850-zw/tree'), ZS = resolve(HERE, '../../../t2840-zs/tree');
let fails = 0, n = 0; const ok = (m, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); };
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const CHANGED = ['scripts/node-main.mjs', 'src/analytics/ack-sync.mjs', 'src/analytics/analytics-http.mjs', 'src/analytics/cluster-analytics.mjs', 'src/analytics/review-acks.mjs', 'src/ledger-feeds.mjs'];
function closure(roots) { const seen = new Set(), todo = [...roots];
  while (todo.length) { const rel = todo.pop(); if (seen.has(rel)) continue; seen.add(rel); const abs = join(ZX, rel); if (!existsSync(abs) || !/\.(m?js|cjs)$/.test(rel)) continue;
    const src = readFileSync(abs, 'utf8');
    for (const m of src.matchAll(/(?:import\s[^'"]*?from\s*|import\s*\(\s*|require\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) todo.push(join(dirname(rel), m[1]).replace(/\\/g, '/')); }
  return [...seen].sort(); }
const cl = closure(['game/hunt-core.mjs', 'src/engine-hunt.mjs', 'src/node.mjs', 'src/result.mjs', 'src/sim.mjs']);
ok('C1 hashed closure found (' + cl.length + ' files incl. game/*)', cl.length >= 8 && cl.includes('game/hunt-core.mjs') && cl.includes('game/parity.mjs'), cl.join(','));
ok('C2 no zx changed file is in the hashed closure', CHANGED.every(f => !cl.includes(f)), CHANGED.filter(f => cl.includes(f)).join(','));
ok('C3 no zx changed file is under game/', CHANGED.every(f => !f.startsWith('game/')));
const dW = cl.filter(f => existsSync(join(ZX, f)) && (!existsSync(join(ZW, f)) || sha(join(ZX, f)) !== sha(join(ZW, f))));
ok('C4 every hashed-closure file byte-identical to zw', dW.length === 0, dW.join(','));
const dS = cl.filter(f => existsSync(join(ZX, f)) && (!existsSync(join(ZS, f)) || sha(join(ZX, f)) !== sha(join(ZS, f))));
ok('C5 every hashed-closure file byte-identical to zs (the live-hash baseline)', dS.length === 0, dS.join(','));
function walk(d, out = []) { for (const e of readdirSync(d)) { if (e === 'node_modules' || e === 'test') continue; const p = join(d, e), st = statSync(p); if (st.isDirectory()) walk(p, out); else out.push(relative(ZX, p).replace(/\\/g, '/')); } return out; }
const all = walk(ZX), diff = all.filter(f => !existsSync(join(ZW, f)) || sha(join(ZX, f)) !== sha(join(ZW, f))).sort();
ok('C6 the whole non-test tree differs from zw in exactly the 6 changed files', diff.join() === CHANGED.slice().sort().join(), diff.join(','));
const gone = walk(ZW).filter(f => !existsSync(join(ZX, f)));
ok('C6b no file of zw was removed', gone.length === 0, gone.join(','));
ok('C7 game/* identical to zw (' + all.filter(f => f.startsWith('game/')).length + ' files)', all.filter(f => f.startsWith('game/')).every(f => existsSync(join(ZW, f)) && sha(join(ZX, f)) === sha(join(ZW, f))));
const nm = readFileSync(join(ZX, 'scripts/node-main.mjs'), 'utf8');
ok("C8 parity.stage bumped to 't2400c5f2b4cwqehrzx' (display string, not hashed)", nm.includes("stage: 't2400c5f2b4cwqehrzx'") && !nm.includes("stage: 't2400c5f2b4cwqehrzv'"));
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + n); process.exit(fails ? 1 : 0);
