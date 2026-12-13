// t2842 zt: HASH-NEUTRAL proof. (1) the state-hash closure (core + engine + consensus node/result/sim, all their relative imports) is byte-identical to zs and
// contains none of the zt changed files; (2) a session RECORDED with the live zs engine replays on the zt engine with the zt gateway analytics tap attached
// (leader + follower, follower rebuild) to the identical per-checkpoint state hashes, final hash and core event digest.
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
import { createClusterAnalytics } from '../src/analytics/cluster-analytics.mjs';
const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url)), ZT = resolve(HERE, '..'), ZS = resolve(HERE, '../../../t2840-zs/tree');
let fails = 0, n = 0; const ok = (m, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); };
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const CHANGED = ['scripts/node-main.mjs', 'src/gateway.mjs', 'src/ledger-feeds.mjs', 'src/analytics/cluster-analytics.mjs', 'src/analytics/wallet-events.mjs'];
// ---- (1) closure
function closure(roots) {
  const seen = new Set(), todo = [...roots];
  while (todo.length) { const rel = todo.pop(); if (seen.has(rel)) continue; seen.add(rel); const abs = join(ZT, rel); if (!existsSync(abs) || !/\.(m?js|cjs)$/.test(rel)) continue;
    const src = readFileSync(abs, 'utf8');
    for (const m of src.matchAll(/(?:import\s[^'"]*?from\s*|import\s*\(\s*|require\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) { const r = join(dirname(rel), m[1]).replace(/\\/g, '/'); todo.push(r); } }
  return [...seen].sort();
}
const ROOTS = ['game/hunt-core.mjs', 'src/engine-hunt.mjs', 'src/node.mjs', 'src/result.mjs', 'src/sim.mjs'];
const cl = closure(ROOTS);
ok('C1 hashed closure found (' + cl.length + ' files incl. game/*)', cl.length >= 8 && cl.includes('game/hunt-core.mjs') && cl.includes('game/parity.mjs'), cl.join(','));
ok('C2 no zt changed file is in the hashed closure', CHANGED.every(f => !cl.includes(f)));
ok('C3 no zt changed file is under game/', CHANGED.every(f => !f.startsWith('game/')));
const diff = cl.filter(f => existsSync(join(ZT, f)) && (!existsSync(join(ZS, f)) || sha(join(ZT, f)) !== sha(join(ZS, f))));
ok('C4 every hashed-closure file byte-identical to zs', diff.length === 0, diff.join(','));
// ---- (2) recorded session
const rec = JSON.parse(readFileSync(join(HERE, 'fixtures/t2842-recorded-session-zs.json'), 'utf8'));
const sm = require('../game/live/3d/fixtures/starmap-active.json');
const strip = str => String(str).replace(/:1\d{12}\b/g, ':<wall-ms>');   // view-only wall-clock ms fields of the feed copy (feed-extra serverNow/endsAt/...), not core state
function run({ leader, rebuildAt = null, dir }) {
  const an = createClusterAnalytics({ dir, now: () => 1797100000000 });
  const mgr = { id: leader ? 20 : 21, timing: {} }, net = {};
  const gw = new PlayerGateway({ mgr, net, log: () => {} }); gw.atap = a => an.tapLog(a);
  const eng = makeHuntEngine({ starmap: sm }), evh = createHash('sha256');
  const s = { sid: 900, cfg: { hunt: { game: rec.game } }, node: { isLeader: () => leader, world: null, rt: null, hbMs: 1, electMs: 1, batchTicks: 1, resumeDelayMs: 1 } };
  mgr.onLaunch(s); const gwOn = s.cfg.hunt._onEvent; s.cfg.hunt._onEvent = (t, to, str) => { evh.update(t + '|' + to + '|' + strip(str) + '\n'); gwOn(t, to, str); };
  let w = eng.create(s.cfg.hunt); s.node.world = w; const cps = {}, journal = [];
  for (let tick = 0; tick < rec.journal.length; tick++) { eng.step(w, rec.journal[tick]); journal.push({ ticks: [rec.journal[tick]] });
    if (rebuildAt === tick) { w = eng.rebuild(s.cfg.hunt, journal); s.node.world = w; }
    if (tick % 250 === 0) cps[tick] = eng.hash(w); }
  an.huntEnd(900, w, mgr.id); an.flush(); gw.close();
  return { cps, final: eng.hash(w), an, ev: evh.digest('hex') };
}
const L = run({ leader: true, dir: mkdtempSync(join(tmpdir(), 't2842h-'))}), F = run({ leader: false, rebuildAt: 3000, dir: mkdtempSync(join(tmpdir(), 't2842h-')) });
const cpOk = r => Object.entries(rec.checkpoints).every(([t, h]) => r.cps[t] === h);
ok('H1 zt leader (gateway + analytics tap on): every checkpoint hash == recorded zs', cpOk(L), Object.keys(rec.checkpoints).length + ' checkpoints');
ok('H2 zt leader final state hash == recorded zs final', L.final === rec.final, L.final.slice(0, 16) + ' / ' + rec.final.slice(0, 16));
ok('H3 zt follower (tap on, rebuild at tick 3000): checkpoints + final == recorded zs', cpOk(F) && F.final === rec.final);
{ const Z = await import(join(ZS, 'src/engine-hunt.mjs')); const e = Z.makeHuntEngine({ starmap: sm }), evz = createHash('sha256'); const w = e.create({ game: rec.game, _onEvent: (t, to, str) => evz.update(t + '|' + to + '|' + strip(str) + '\n') }); for (const i of rec.journal) e.step(w, i);
  ok('H4 feed event stream (wall-clock view fields stripped): zt leader with tap == zs engine', L.ev === evz.digest('hex'), L.ev.slice(0, 16));
  ok('H5 sanity: zs engine replays the fixture to the same final hash', e.hash(w) === rec.final); }
{ const q = r => { const x = r.an.walletQuery('wallets', { limit: 200 }); return JSON.stringify(x.wallets.map(({ lastAt, ...k }) => k)); };
  ok('H6 analytics after the recorded session: leader == follower (despite the follower rebuild replay)', q(L) === q(F), q(L).slice(0, 160)); }
console.log(fails ? 'FAILED ' + fails + '/' + n : 'ALL ' + n + ' OK'); process.exit(fails ? 1 : 0);
