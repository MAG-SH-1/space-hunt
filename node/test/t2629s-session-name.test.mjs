// t2629s: players see the session as 'S'+sid (welcome + event feed), while the core state hash, journal replay and old/new mixed-mesh checks stay identical.
// Old engine = cwqehrb src/engine-hunt.mjs (test/_old/engine-hunt.cwqehrb.mjs), same hunt-core.
import { createRequire } from 'node:module';
import { C, createHunt } from '../game/hunt-core.mjs';
import { makeBots } from '../game/bots.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { makeHuntEngine as makeOld } from './_old/engine-hunt.cwqehrb.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let n = 0, fail = 0; const ok = (m, c, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const players = ravens.slice(18, 26);
const mkGame = sid => ({ sid, ledgerHash: '7E57AB', players, treasureXah: 120, mode: 'hookG', huntMs: 90000, extractMs: 20000, requireJoin: true, volleyPlanOnJoin: true });
function record(game) { const h = createHunt({ ...game, starmap: sm }), journal = [];
  const j1 = players.map(a => [a, { t: '_join', c: 'c-' + a.slice(1, 5) }]); journal.push({ tick: 1, ops: j1 }); h.step(j1);
  const { bots, think } = makeBots(h, { style: 'mixed' });
  while (h.room.phase !== 'end') { const ops = []; for (const b of bots) ops.push(...think(b, h.room.tick)); if (h.room.tick === 200) ops.push([players[2], { t: 'leave', final: true }]);
    if (ops.length) journal.push({ tick: h.room.tick + 1, ops: structuredClone(ops) }); h.step(ops); }
  return { journal, h }; }
function run(mk, game, journal) { const E = mk({ starmap: sm, parity: true }), evs = [], hunt = { game: { ...game }, _onEvent: (t, to, s) => evs.push([t, to, s]) };
  const w = E.create(hunt), by = new Map(journal.map(e => [e.tick, e.ops])), hashes = []; let welcome = null;
  while (w.h.room.phase !== 'end') { E.step(w, structuredClone(by.get(w.h.room.tick + 1) || [])); hashes.push(E.hash(w)); if (w.h.room.tick === 50) welcome = w.h.welcome(players[0]); }
  return { E, hunt, w, evs, hashes, welcome }; }

for (const sid of ['S114', 'S7']) {
  const game = mkGame(sid), rec = record(game);
  const A = run(makeHuntEngine, game, rec.journal), B = run(makeOld, game, rec.journal), legacy = B.w.h.room.session;
  ok(sid + ': core room.session unchanged (' + legacy + '), so nothing hashed changes', A.w.h.room.session === legacy && /#1$/.test(legacy));
  ok(sid + ': state hash identical to the old engine on EVERY tick', A.hashes.length === B.hashes.length && A.hashes.every((x, i) => x === B.hashes[i]), A.hashes.length + ' ticks');
  ok(sid + ': replay == recording (final hash)', A.hashes.at(-1) === rec.h.stateHash());
  ok(sid + ': welcome.session = ' + sid + ' (old engine: ' + B.welcome.session + ')', A.welcome.session === sid && B.welcome.session === legacy);
  const sess = A.evs.map(e => JSON.parse(e[2])).filter(m => 'session' in m);
  ok(sid + ': every feed message with a session field says ' + sid + ' (phase/locked/reject/session-end/clock/cluster-payout)', sess.length > 3 && sess.every(m => m.session === sid), sess.length + ' msgs: ' + [...new Set(sess.map(m => m.t))].join(','));
  ok(sid + ': first phase "hunt" message (emitted inside createHunt) is renamed too', JSON.parse(A.evs[0][2]).t === 'phase' && JSON.parse(A.evs[0][2]).session === sid, A.evs[0][2].slice(0, 80));
  const rounds = A.evs.map(e => JSON.parse(e[2])).filter(m => 'round' in m); ok(sid + ': plasma "round" = ' + sid + ' (matches the session the client holds)', rounds.length > 0 && rounds.every(m => m.round === sid), rounds.length + ' plasma msgs');
  const lq = JSON.stringify(legacy), nq = JSON.stringify(sid);
  ok(sid + ': feed = old feed with only the session token renamed (same count, order, recipients)', A.evs.length === B.evs.length && A.evs.every((e, i) => e[0] === B.evs[i][0] && e[1] === B.evs[i][1] && e[2] === B.evs[i][2].split(lq).join(nq)));
  ok(sid + ': no legacy name leaks to players', !A.evs.some(e => e[2].includes(lq)));
  // mixed mesh: entries produced by one version are accepted by the other (applyEntry hash check), both ways
  const chunks = []; for (let i = 0; i < rec.journal.length; i++) chunks.push(rec.journal[i]);
  const cross = (Lmk, Fmk) => { const L = run(Lmk, game, rec.journal), F = Fmk({ starmap: sm }), fh = { game: { ...game } }; let fw = F.create(fh), okAll = true, t = 0;
    const by = new Map(rec.journal.map(e => [e.tick, e.ops])), jr = [];
    while (fw.h.room.phase !== 'end' && t < L.hashes.length) { const ticks = []; for (let k = 0; k < 25 && t < L.hashes.length; k++, t++) ticks.push(structuredClone(by.get(fw.h.room.tick + 1 + k) || []));
      const r = F.applyEntry(fw, ticks, L.hashes[t - 1], jr, fh); jr.push({ ticks }); if (!r.ok) { okAll = false; break; } fw = r.world; }
    return okAll && t === L.hashes.length; };
  ok(sid + ': mixed mesh: NEW leader entries verify on an OLD follower', cross(makeHuntEngine, makeOld));
  ok(sid + ': mixed mesh: OLD leader entries verify on a NEW follower', cross(makeOld, makeHuntEngine));
  const rb = A.E.rebuild(A.hunt, rec.journal.reduce((acc, e) => acc, []).length ? [] : []); ok(sid + ': rebuild() works (fresh world, renamed feed)', rb.h.room.tick === 0 && rb.h.welcome(players[0]).session === sid);
}
// sid not of the 'S<digits>' form (tests, sims): untouched
{ const game = mkGame('par-1'), rec = record(game); const A = run(makeHuntEngine, game, rec.journal), B = run(makeOld, game, rec.journal);
  ok('non-S sid: feed and welcome identical to the old engine', A.evs.length === B.evs.length && A.evs.every((e, i) => e[2] === B.evs[i][2]) && A.welcome.session === B.welcome.session && A.hashes.at(-1) === B.hashes.at(-1)); }
{ const E = makeHuntEngine({ starmap: sm }); const w = E.create({ game: { ...mkGame('S9') } }); ok('no _onEvent set (follower): create works, welcome still renamed', w.h.welcome(players[0]).session === 'S9'); }
console.log(fail ? fail + ' FAIL' : 'ALL OK ' + n); process.exit(fail ? 1 : 0);
