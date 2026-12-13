// t2843 zu: HASH-NEUTRAL proof. (1) the state-hash closure (core + engine + consensus node/result/sim, all their relative imports) is byte-identical to zt AND zs
// and contains none of the zu changed files; (2) every non-test file of the tree outside the 3 changed files is byte-identical to zt; (3) zu's changed files do not touch game/*.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), ZU = resolve(HERE, '..'), ZT = resolve(HERE, '../../../t2842-zt/tree'), ZS = resolve(HERE, '../../../t2840-zs/tree');
let fails = 0, n = 0; const ok = (m, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); };
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const CHANGED = ['scripts/node-main.mjs', 'src/autonomy-policy.mjs', 'src/lease-ops.mjs'];
function closure(roots) { const seen = new Set(), todo = [...roots];
  while (todo.length) { const rel = todo.pop(); if (seen.has(rel)) continue; seen.add(rel); const abs = join(ZU, rel); if (!existsSync(abs) || !/\.(m?js|cjs)$/.test(rel)) continue;
    const src = readFileSync(abs, 'utf8');
    for (const m of src.matchAll(/(?:import\s[^'"]*?from\s*|import\s*\(\s*|require\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) todo.push(join(dirname(rel), m[1]).replace(/\\/g, '/')); }
  return [...seen].sort(); }
const cl = closure(['game/hunt-core.mjs', 'src/engine-hunt.mjs', 'src/node.mjs', 'src/result.mjs', 'src/sim.mjs']);
ok('C1 hashed closure found (' + cl.length + ' files incl. game/*)', cl.length >= 8 && cl.includes('game/hunt-core.mjs') && cl.includes('game/parity.mjs'), cl.join(','));
ok('C2 no zu changed file is in the hashed closure', CHANGED.every(f => !cl.includes(f)));
ok('C3 no zu changed file is under game/', CHANGED.every(f => !f.startsWith('game/')));
const dT = cl.filter(f => existsSync(join(ZU, f)) && (!existsSync(join(ZT, f)) || sha(join(ZU, f)) !== sha(join(ZT, f))));
ok('C4 every hashed-closure file byte-identical to zt', dT.length === 0, dT.join(','));
const dS = cl.filter(f => existsSync(join(ZU, f)) && (!existsSync(join(ZS, f)) || sha(join(ZU, f)) !== sha(join(ZS, f))));
ok('C5 every hashed-closure file byte-identical to zs (the live-hash baseline)', dS.length === 0, dS.join(','));
function walk(d, out = []) { for (const e of readdirSync(d)) { if (e === 'node_modules' || e === 'test') continue; const p = join(d, e), st = statSync(p); if (st.isDirectory()) walk(p, out); else out.push(relative(ZU, p).replace(/\\/g, '/')); } return out; }
const all = walk(ZU), diff = all.filter(f => !existsSync(join(ZT, f)) || sha(join(ZU, f)) !== sha(join(ZT, f))).sort();
ok('C6 the whole non-test tree differs from zt in exactly the 3 changed files', diff.join() === CHANGED.slice().sort().join(), diff.join(','));
ok('C7 game/* identical to zt (' + all.filter(f => f.startsWith('game/')).length + ' files)', all.filter(f => f.startsWith('game/')).every(f => existsSync(join(ZT, f)) && sha(join(ZU, f)) === sha(join(ZT, f))));
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + n); process.exit(fails ? 1 : 0);
