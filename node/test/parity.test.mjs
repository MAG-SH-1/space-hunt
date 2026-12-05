// t2290 unit tests: (1) the display-only parity layer never changes the state hash (journal replay with/without it is identical
// on every tick) and produces the DO messages; (2) the t2283r volley plan at _join (settings-gated, deterministic); (3) leaders table.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { C, createHunt } from '../game/hunt-core.mjs';
import { makeBots } from '../game/bots.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { createClusterLeaders } from '../src/leaders.mjs';
import { createHunt as createHuntOld } from './_old/hunt-core.t2249.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let n = 0, fail = 0; const ok = (m, c, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const players = ravens.slice(18, 34);
const game = { sid: 'par-1', ledgerHash: '7E57', starmap: sm, players, treasureXah: 170, mode: 'hookG', huntMs: 120000, extractMs: 20000, requireJoin: true, volleyPlanOnJoin: true };   // t2283r gate ON (sid >= volleyPlanFromSid)
// record a 16-hunter journal: everyone _joins at tick 1, bots afterwards, plus clock/spend ops like main.js
function record(mk) {
  const h = mk({ ...game }), journal = [];
  const j1 = players.map(a => [a, { t: '_join', c: 'c-' + a.slice(1, 5) }]); journal.push({ tick: 1, ops: j1 }); h.step(j1);
  const { bots, think } = makeBots(h, { style: 'mixed' });
  while (h.room.phase !== 'end') { const ops = []; for (const b of bots) ops.push(...think(b, h.room.tick));
    if (h.room.tick % 100 === 7) ops.push([players[0], { t: 'clock', clientAt: 1000 + h.room.tick }]);
    if (h.room.tick === 300) ops.push([players[1], { t: 'spend', epoch: h.peer(players[1]).authority.epoch, seq: 99999 }]);
    if (ops.length) journal.push({ tick: h.room.tick + 1, ops: structuredClone(ops) }); h.step(ops); }
  return { journal, h };
}
const rec = record(createHunt);
ok('16 hunters recorded through the end', rec.h.room.phase === 'end' && rec.h.room.peers.size === 16, `ticks ${rec.h.room.tick}, payouts ${rec.h.result.payouts.length}, fires ${[...rec.h.room.peers.values()].reduce((a, p) => a + (p.shotsFired || 0), 0)}`);
// replay through the engine with and without parity
function run(parity) {
  const E = makeHuntEngine({ starmap: sm, parity }), evs = [], hunt = { game: { ...game, starmap: undefined }, _onEvent: (t, to, s) => evs.push([t, to, JSON.parse(s)]) };
  const w = E.create(hunt), by = new Map(rec.journal.map(e => [e.tick, e.ops])), hashes = [];
  while (w.h.room.phase !== 'end') { E.step(w, structuredClone(by.get(w.h.room.tick + 1) || [])); hashes.push(E.hash(w)); }
  return { hashes, evs, w };
}
const A = run(true), B = run(false);
ok('parity ON vs OFF: identical state hash on every tick (display-only layer)', A.hashes.length === B.hashes.length && A.hashes.every((x, i) => x === B.hashes[i]), `${A.hashes.length} ticks`);
ok('replay == recording (final hash)', A.hashes.at(-1) === rec.h.stateHash());
const t = A.evs.map(e => e[2].t), extra = new Set(t.filter(x => !B.evs.some(e => e[2].t === x)));
ok('parity adds exactly the DO messages: clock-sync, spendDenied, clock, stats, hull, cluster-payout', ['clock-sync', 'spendDenied', 'clock', 'stats', 'hull', 'cluster-payout'].every(x => extra.has(x)), [...extra].join(','));
const cs = A.evs.find(e => e[2].t === 'clock-sync'); ok('clock-sync goes to the asker only, serverTime = tick clock', cs && cs[1] === players[0] && cs[2].serverTime === cs[0] * 50, JSON.stringify(cs && cs[2]));
const sd = A.evs.find(e => e[2].t === 'spendDenied'); ok('spendDenied {why:disabled, balance} to the asker', sd && sd[1] === players[1] && sd[2].why === 'disabled');
const hulls = A.evs.filter(e => e[2].t === 'hull'); ok('hull once per ship, denied 0', hulls.length === 16 && hulls.every(e => e[2].denied === 0));
const stats = A.evs.filter(e => e[2].t === 'stats').map(e => e[2]), last = stats.at(-1);
ok('stats: bank = placed = hunt-start treasure (DO t1152u), collected grows, ravens = live hunters', stats.length > 10 && stats.every(s => s.bank === s.placed && s.bankSource === 'hunt-start') && last.collected >= stats[0].collected, `n ${stats.length} placed ${last.placed} collected ${last.collected} ravens ${stats[0].ravens}`);
const clocks = A.evs.filter(e => e[2].t === 'clock'); ok('clock every 15 s with phase/leftMs/session/treasures/pool', clocks.length >= 6 && clocks.every(e => e[2].treasures && e[2].pool && Number.isFinite(e[2].leftMs)), `n ${clocks.length}`);
const cp = A.evs.find(e => e[2].t === 'cluster-payout'); ok('cluster-payout once at the end = result.payouts', cp && A.evs.filter(e => e[2].t === 'cluster-payout').length === 1 && JSON.stringify(cp[2].rows) === JSON.stringify(A.w.h.result.payouts.map(p => ({ address: p.address, balance: p.balance }))), cp ? `rows ${cp[2].rows.length} paid ${cp[2].paid}` : '');
// volley plan at _join
const wel = A.evs.filter(e => e[2].t === 'welcome' && e[2].lateAdmit); ok('welcome after _join carries a real volley plan for all 16 (DO welcome: combat.plan)', wel.length === 16 && wel.every(e => Array.isArray(e[2].volleyPlan.counts) && e[2].volleyPlan.counts.length === 64), `${wel.length}`);
const evOld = []; const ho2 = createHuntOld({ ...game, onEvent: (t, to, s) => evOld.push(JSON.parse(s)) }); ho2.step(rec.journal[0].ops);
ok('t2249 core (before): same _join -> welcome volleyPlan.counts null (the S27 deadlock root)', evOld.filter(m => m.t === 'welcome').every(m => m.volleyPlan.counts === null) && evOld.some(m => m.t === 'welcome'));
const hn = createHunt({ ...game }); hn.step(rec.journal[0].ops);
ok('t2283r gate ON changes the hash vs t2249 (rng draw at _join) -> it must switch at a session boundary on all nodes (volleyPlanFromSid)', hn.stateHash() !== ho2.stateHash(), `${hn.stateHash().slice(0, 10)} vs ${ho2.stateHash().slice(0, 10)}`);
const hn2 = createHunt({ ...game, volleyPlanOnJoin: undefined }); hn2.step(rec.journal[0].ops);
ok('gate OFF (default) = byte-identical t2249 hash -> rolling node-by-node install is hash-safe', hn2.stateHash() === ho2.stateHash());
// determinism of the new core across independent instances
const r2 = record(createHunt); ok('new core deterministic: two independent recordings, identical journal + final hash', JSON.stringify(r2.journal) === JSON.stringify(rec.journal) && r2.h.stateHash() === rec.h.stateHash());
// leaders
const dir = mkdtempSync(join(tmpdir(), 'lead-')), f = join(dir, 'leaders.json');
const seed = { rows: [{ address: 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', name: 'MAG', unloaded: 975, collected: 1000, lost: 25, sessions: 6 }] };
const L = createClusterLeaders({ file: f, seed, names: a => a === players[0] ? 'Raven0' : null });
ok('leaders: seed row present', L.top().rows[0].name === 'MAG' && L.top().total === 1);
ok('leaders: hunt counted once per sid', L.recordHunt(77, A.w.h) === true && L.recordHunt(77, A.w.h) === false);
const top = L.top(100), hs = top.rows.filter(r => players.includes(r.address));
ok('leaders: 16 hunters, sessions 1, unloaded = paid, lost = collected - unloaded', hs.length === 16 && hs.every(r => { const p = A.w.h.peer(r.address), pd = (A.w.h.result.payouts.find(x => x.address === r.address) || { balance: 0 }).balance; return r.sessions === 1 && r.unloaded === Math.floor(pd) && r.collected === Math.floor(p.looted || 0) && r.lost === Math.max(0, r.collected - r.unloaded); }));
ok('leaders: name from the replicated player store', top.rows.find(r => r.address === players[0]).name === 'Raven0');
ok('leaders: sorted by unloaded desc (DO order)', top.rows.every((r, i) => i === 0 || top.rows[i - 1].unloaded >= r.unloaded));
L.flush(); const L2 = createClusterLeaders({ file: f, seed });
ok('leaders: persisted, reload keeps rows and the sid guard (no double count after restart)', L2.top(100).total === top.total && L2.recordHunt(77, A.w.h) === false);
console.log(`\nparity: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
