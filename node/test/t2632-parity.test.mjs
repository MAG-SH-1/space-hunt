// t2632 hash-neutrality (Lexx/Кластер): OLD = pristine cwqehrs tree (OLD_TREE, default /workspace/t2632-emptyend/base-cwqehrs), NEW = this tree.
//  a) flags OFF (defaults): the same scripted scenarios driven by OLD gateway+core and NEW gateway+core give identical journals, per-tick state hashes, core events and result.
//  b) replay of the OLD journals on the NEW core and on the NEW/OLD engine adapter: per-tick hash equal.
//  c) flag ON (idleDropMs): leader journal replayed on 3 fresh NEW cores AND on the OLD core (the only extra op is the old, legal unsigned {t:'_drop'}): per-tick hashes equal, hunt ends 'empty'.
//  d) lateWaitMs: absent == OLD byte-identical; ON changes state (documented: switch on only between sessions, on all nodes).
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
const OLD = process.env.OLD_TREE || '/workspace/t2632-emptyend/base-cwqehrs';
if (!existsSync(OLD + '/src/gateway.mjs')) { console.log('FAIL OLD_TREE missing: ' + OLD); process.exit(1); }
const sm = require('../game/live/3d/fixtures/starmap-active.json');
const load = async root => ({ sess: await import(root + '/src/session.mjs'), core: await import(root + '/game/hunt-core.mjs'), gw: await import(root + '/src/gateway.mjs'), eng: await import(root + '/src/engine-hunt.mjs') });
const NEW = await load(new URL('..', import.meta.url).pathname.replace(/\/$/, '')), OLDM = await load(OLD);
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const { C, TICK_MS } = NEW.core; const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address); const [A, B, D] = ravens;
const S = x => x * 1000, T = ms => Math.round(ms / TICK_MS), sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
const mkOpts = (players, extra = {}) => ({ sid: 'S1', ledgerHash: 'AB12', starmap: sm, players, treasureXah: 100, mode: 'hookG', huntMs: 90000, extractMs: 15000, requireJoin: true, keepEvents: true, ...extra });
// sim over a module set: records ops per tick and the state hash after every tick
import { generateKeyPairSync, sign as edSign } from 'node:crypto';
const KP = new Map(); const kpOf = a => { if (!KP.has(a)) { const k = generateKeyPairSync('ed25519'); KP.set(a, { priv: k.privateKey, pub33: Buffer.concat([Buffer.from([2]), k.publicKey.export({ format: 'der', type: 'spki' }).subarray(12)]) }); } return KP.get(a); };
function sim(M, { players = [A], timing = {}, game = {} } = {}) {
  const h = M.core.createHunt(mkOpts(players, game));
  const s = { sid: 1, cfg: { hunt: { game: {}, seats: [] } }, clients: [], node: { isLeader: () => true, world: { h }, journal: [], commitSeq: 0, leaderId: 0 } };
  const mgr = { sessions: new Map([[1, s]]), id: 0, timing, onLaunch: null }; const gw = new M.gw.PlayerGateway({ mgr, net: {} }); clearInterval(gw.watch);
  const journal = [], hashes = [], conns = new Map(); let tick = 0;
  const api = { h, gw, journal, hashes, conns,
    connect(a) { const c = { authed: true, sid: 1, address: a, pub: kpOf(a).pub33, view: true, live: true, sent: [], ws: { readyState: 1, send(x) { c.sent.push(x); }, close() { c.ws.readyState = 3; } } }; conns.set(a, c); gw.players.add(c); gw.admit(c); return c; },
    drop(a) { const c = conns.get(a); c.live = false; c.ws.readyState = 3; gw.players.delete(c); },
    op(a, m) { s.clients.push([a, m]); const c = conns.get(a); if (c && c.live) { c.opAt = Date.now(); if (gw.readmitIfAway) gw.readmitIfAway(c, s); } },
    // t2639: a REAL signed client op through gateway.onMsg('in') (ed25519 check + the gateway's whole op path), the same call on OLD and NEW
    sop(a, m) { const c = conns.get(a); const op = [a, m]; op.push(edSign(null, M.eng.huntInputDigest(s.cfg.hunt.sid, op), kpOf(a).priv).toString('hex')); return gw.onMsg(c, { t: 'in', ops: [op] }); },
    run(ms, { active = [] } = {}) { for (let i = 0, k = T(ms); i < k && h.room.phase !== 'end'; i++) {
      if (tick % 6 === 0) { gw.sweepGone(1e9 + tick * TICK_MS); if (gw.sendIdle) gw.sendIdle(1e9 + tick * TICK_MS); }
      if (tick % 10 === 0) for (const a of active) { const c = conns.get(a); if (c && c.live) { s.clients.push([a, { t: 'noop' }]); c.opAt = Date.now(); } }
      for (const c of conns.values()) if (c.live && c.sent.length && !c.joined) { c.joined = true; s.clients.push([c.address, { t: '_join', c: 'c0' }]); }
      const ops = s.clients.splice(0); journal.push(ops); h.step(ops); hashes.push(h.stateHash()); tick++; } return api; },
    start(ps) { for (const a of ps) api.connect(a); api.run(500); },
  };
  return api;
}
// scripted scenarios (only gateway/client behaviour, no assumptions about the core)
const SCEN = {
  'normal end: active player to the timer': (x, P) => { x.start(P); x.run(S(120), { active: P }); },
  'all seats Q': (x, P) => { x.start(P); x.run(S(8), { active: P }); for (const a of P) x.op(a, { t: '_leave', final: true }); x.run(S(3)); },
  'socket gone -> grace -> park -> empty end': (x, P) => { x.start(P); x.run(S(5), { active: P }); for (const a of P) x.drop(a); x.run(S(120)); },
  'reconnect inside the grace': (x, P) => { x.start(P); x.run(S(5), { active: P }); x.drop(P[0]); x.run(S(12), { active: P.slice(1) }); x.connect(P[0]); x.run(S(1)); x.op(P[0], { t: '_join', c: 'r1' }); x.run(S(60), { active: P }); },
  'mixed: Q, gone+back, silent open socket': (x, P) => { x.start(P); x.run(S(8), { active: P }); x.op(P[0], { t: '_leave', final: true }); x.drop(P[1]); x.run(S(10), { active: [P[2]] }); x.connect(P[1]); x.run(S(1)); x.op(P[1], { t: '_join', c: 'm1' }); x.run(S(20), { active: [P[1], P[2]] }); x.run(S(120)); },
  'silent open socket (flag off: stays until timer)': (x, P) => { x.start(P); x.run(S(130)); },
};
const evs = h => JSON.stringify(h.events), res = h => JSON.stringify(h.result);
const eqArr = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const oldJournals = {};
for (const [name, fn] of Object.entries(SCEN)) {
  const P = [A, B, D]; const o = sim(OLDM, { players: P }), w = sim(NEW, { players: P });
  fn(o, P); fn(w, P); oldJournals[name] = o.journal;
  ok(JSON.stringify(o.journal) === JSON.stringify(w.journal), `a [${name}] journal (ops per tick, gateway output) identical old vs new (flag off)`, `${o.journal.length} ticks, ${o.journal.flat().length} ops`);
  ok(eqArr(o.hashes, w.hashes) && o.hashes.length > 100, `a [${name}] state hash equal on EVERY tick`, `${o.hashes.length} ticks, last ${o.hashes[o.hashes.length - 1].slice(0, 12)}`);
  ok(evs(o.h) === evs(w.h) && res(o.h) === res(w.h) && o.h.room.phase === w.h.room.phase, `a [${name}] core events + result identical`, `phase ${w.h.room.phase} ${w.h.room.endReason || ''} events sha ${sha(evs(w.h))}`);
}
// b) replay of OLD journals on NEW core and on both engine adapters (per-tick hash)
for (const [name, journal] of Object.entries(oldJournals)) {
  const P = [A, B, D]; const o = sim(OLDM, { players: P }); SCEN[name](o, P);
  const rn = NEW.core.createHunt(mkOpts(P)); const hn = []; for (const ops of journal) { if (rn.room.phase === 'end') break; rn.step(ops); hn.push(rn.stateHash()); }
  ok(eqArr(hn, o.hashes) && evs(rn) === evs(o.h) && res(rn) === res(o.h), `b [${name}] old journal replayed on the NEW core: hash equal on every tick, events/result equal`);
  const eo = OLDM.eng.makeHuntEngine({ starmap: sm }), en = NEW.eng.makeHuntEngine({ starmap: sm }), g = mkOpts(P); const wo = eo.create({ game: g }), wn = en.create({ game: g });
  let same = true; for (const ops of journal) { if (wo.h.room.phase === 'end') break; eo.step(wo, ops); en.step(wn, ops); if (eo.hash(wo) !== en.hash(wn)) { same = false; break; } }
  ok(same && eo.hash(wo) === en.hash(wn), `b [${name}] engine adapter old vs new on the old journal: hash equal on every tick`);
}
// c) flag ON: new vs new (3 followers) and the OLD core replaying the new journal
{ const P = [A]; const x = sim(NEW, { players: P, timing: { idleDropMs: 90000 } }); SCEN['silent open socket (flag off: stays until timer)'](x, P);
  // 130 s of hunt is not enough for 90+20+60 s grace with huntMs 90 s: use a longer hunt
  const L = sim(NEW, { players: P, timing: { idleDropMs: 90000 }, game: { huntMs: 400000, extractMs: 15000 } }); L.start(P); L.run(S(250));
  ok(L.h.room.phase === 'end' && L.h.room.endReason === 'empty', 'c flag ON: silent open socket -> idle drop -> grace -> park -> hunt ended as empty (settle path ran)', `reason ${L.h.room.endReason} at ${Math.round(L.h.now() / 1000)} s`);
  const g = mkOpts(P, { huntMs: 400000, extractMs: 15000 });
  for (const [label, M] of [['NEW follower 1', NEW], ['NEW follower 2', NEW], ['NEW follower 3', NEW], ['OLD cwqehrs node', OLDM]]) {
    const r = M.core.createHunt(g); const hh = []; for (const ops of L.journal) { if (r.room.phase === 'end') break; r.step(ops); hh.push(r.stateHash()); }
    ok(eqArr(hh, L.hashes) && res(r) === res(L.h) && evs(r) === evs(L.h) && r.room.endReason === 'empty', `c ${label}: replay of the flag-ON leader journal: hash equal on every tick, same end (empty), same result`, `${hh.length} ticks`);
  }
  const off = sim(NEW, { players: P, game: { huntMs: 400000, extractMs: 15000 } }); off.start(P); off.run(S(250));
  ok(off.h.room.phase !== 'end', 'c flag OFF with the same silent socket: hunt keeps running (old behaviour)');
  const ds = L.journal.flat().filter(o => o[0] === '' && o[1].t === '_drop'); ok(ds.length >= 1 && ds.every(o => Object.keys(o[1]).length === 2), 'c the only new journal op is the existing unsigned {t:\'_drop\', a}', `${ds.length}`);
}
// c2) t2638 idle countdown field: flag ON vs OFF with an always-active player: idle messages + welcome field are sent, but the journal, per-tick hash, core events and result are identical
{ const P = [A, B]; const mk = timing => { const x = sim(NEW, { players: P, timing }); x.start(P); x.run(S(40), { active: P }); x.gw.admit(x.conns.get(A)); x.run(S(40), { active: P }); return x; };
  const on = mk({ idleDropMs: 90000 }), off = mk({});
  ok((on.gw.stats.idleMsgs || 0) > 20 && !off.gw.stats.idleMsgs, 'c2 idle messages sent with the flag ON (' + (on.gw.stats.idleMsgs || 0) + '), none with OFF');
  ok(on.conns.get(A).sent.some(m => /"idle":\{/.test(String(m))) && !off.conns.get(A).sent.some(m => /"idle":\{/.test(String(m))), 'c2 welcome carries the idle field only with the flag ON');
  ok(JSON.stringify(on.journal) === JSON.stringify(off.journal) && eqArr(on.hashes, off.hashes) && evs(on.h) === evs(off.h) && res(on.h) === res(off.h), 'c2 the idle field does not change journal, per-tick state hash, core events or result (ON == OFF, active player)', `${on.hashes.length} ticks`);
  const o = sim(OLDM, { players: P }); o.start(P); o.run(S(40), { active: P }); o.gw.admit(o.conns.get(A)); o.run(S(40), { active: P });
  ok(eqArr(o.hashes, on.hashes) && JSON.stringify(o.journal) === JSON.stringify(on.journal), 'c2 and equal to OLD cwqehrs on every tick');
}
// e) t2639 keep-alives through the REAL op path (signed 'in' messages): flag OFF, OLD cwqehrs gateway+core vs NEW gateway+core, same inputs
{ const P = [A, B, D], KS = { t: 'state', x: 10, y: 20, z: 30, yaw: 1, pitch: 0, eng: 0, alive: true };
  const scen = (x, ps) => { x.start(ps); for (let i = 0; i < 130; i++) { x.run(S(1), { active: [] });
    x.sop(ps[0], KS);                                    // A: standing still, unchanged keep-alive every second
    if (i % 5 === 0) x.sop(ps[0], { t: 'clock', clientAt: i });
    x.sop(ps[1], { ...KS, yaw: 1 + i / 100 });           // B: turning every second (changed state)
    if (i % 20 === 7) x.sop(ps[1], { t: 'fire', dx: 1, dy: 0, dz: 0 }); /* D: silent */ } };
  const o = sim(OLDM, { players: P }), w = sim(NEW, { players: P }); scen(o, P); scen(w, P);
  ok(o.journal.flat().length > 200 && JSON.stringify(o.journal) === JSON.stringify(w.journal), 'e signed keep-alive / changed-state / fire traffic: journal identical old vs new (flag off, nothing held)', `${o.journal.flat().length} ops`);
  ok(eqArr(o.hashes, w.hashes) && evs(o.h) === evs(w.h) && res(o.h) === res(w.h), 'e per-tick state hash, core events and result identical old vs new on every tick', `${o.hashes.length} ticks`);
  const r = NEW.core.createHunt(mkOpts(P)); const hh = []; for (const ops of o.journal) { if (r.room.phase === 'end') break; r.step(ops); hh.push(r.stateHash()); }
  ok(eqArr(hh, o.hashes), 'e replay of the OLD journal (with keep-alives) on the NEW core: hash equal on every tick');
  ok(!w.gw.stats.idleHeld && !w.gw.stats.idleDrops, 'e flag off: gateway holds nothing and drops nothing');
}
// e2) same traffic, flag ON, longer hunt: the keep-alive-only seat is dropped (so are the others once silent), the hunt ends empty; new vs new followers and the OLD core replay the journal
{ const P = [A], KS = { t: 'state', x: 10, y: 20, z: 30, yaw: 1, pitch: 0, eng: 0, alive: true };
  const L = sim(NEW, { players: P, timing: { idleDropMs: 90000 }, game: { huntMs: 400000, extractMs: 15000 } }); L.start(P);
  for (let i = 0; i < 260 && L.h.room.phase !== 'end'; i++) { L.run(S(1)); L.sop(A, KS); if (i % 5 === 0) L.sop(A, { t: 'clock', clientAt: i }); }
  ok(L.h.room.phase === 'end' && L.h.room.endReason === 'empty', 'e2 flag ON: a client sending only keep-alives is idle-dropped, hunt ended as empty', `reason ${L.h.room.endReason} at ${Math.round(L.h.now() / 1000)} s, held ${L.gw.stats.idleHeld}`);
  const noKA = sim(NEW, { players: P, timing: { idleDropMs: 0 }, game: { huntMs: 400000, extractMs: 15000 } }); noKA.start(P); for (let i = 0; i < 260; i++) { noKA.run(S(1)); noKA.sop(A, KS); }
  ok(noKA.h.room.phase !== 'end', 'e2 same keep-alives with the flag OFF: the hunt keeps running (the bug being fixed)');
  const g = mkOpts(P, { huntMs: 400000, extractMs: 15000 });
  for (const [label, M] of [['NEW follower 1', NEW], ['NEW follower 2', NEW], ['OLD cwqehrs node', OLDM]]) {
    const r = M.core.createHunt(g); const hh = []; for (const ops of L.journal) { if (r.room.phase === 'end') break; r.step(ops); hh.push(r.stateHash()); }
    ok(eqArr(hh, L.hashes) && res(r) === res(L.h) && evs(r) === evs(L.h) && r.room.endReason === 'empty', `e2 ${label}: replay of the flag-ON journal: hash equal on every tick, same end, same result`, `${hh.length} ticks`);
  }
  const ops = L.journal.flat(); ok(ops.every(o => o[0] === '' ? o[1].t === '_drop' || o[1].t === '_join' : true) && !ops.some(o => o[1] && o[1].idle), 'e2 no idle field or new op type in the journal (only the existing _drop)');
}
// d) lateWaitMs: off == OLD; on diverges from OLD (must be enabled between sessions on all nodes)
{ const P = [A, B, D]; const run = (M, game) => { const x = sim(M, { players: P, game }); x.start([A]); x.op(A, { t: '_leave', final: true }); x.run(S(80)); return x; };
  const o = run(OLDM, {}), w = run(NEW, {}), on = run(NEW, { lateWaitMs: 30000 });
  ok(eqArr(o.hashes, w.hashes) && evs(o.h) === evs(w.h) && !w.h.room.phase.startsWith('end'), 'd lateWaitMs absent: identical to old on every tick (unentered paid seats keep the hunt open)');
  ok(on.h.room.phase === 'end' && on.h.room.endReason === 'empty' && !eqArr(o.hashes, on.hashes), 'd lateWaitMs ON: hunt ends empty and the state differs from old (=> switch on only between sessions, all nodes at once)');
  // t2639 hole 2: through SessionManager.gameFor (NEW default 120 s). OFF switch (game.lateWaitMs 0) == OLD on every tick, also when an OLD node gets the same settings key
  const gfN = g => NEW.sess.SessionManager.prototype.gameFor.call({ game: g, volleyPlanFromSid: null }, 5);
  const long = (M, g) => { const x = sim(M, { players: P, game: { ...g, huntMs: 400000, extractMs: 15000 } }); x.start([A]); x.op(A, { t: '_leave', final: true }); x.run(S(150)); return x; };
  const off0 = run(NEW, gfN({ lateWaitMs: 0 })), oldK = run(OLDM, { lateWaitMs: 0 });
  ok(eqArr(o.hashes, off0.hashes) && evs(o.h) === evs(off0.h) && JSON.stringify(o.journal) === JSON.stringify(off0.journal), 'd2 package installed with game.lateWaitMs 0: identical to old cwqehrs on every tick + journal (hash-neutral OFF switch)');
  ok(eqArr(o.hashes, oldK.hashes), 'd2 an old node given the same settings key (lateWaitMs 0) ignores it: identical (settings can be set BEFORE the install)');
  const lo = long(OLDM, {}), dflt = long(NEW, gfN({ lateWaitMs: 120000 })), dOff = long(NEW, gfN({}));
  ok(eqArr(lo.hashes, dOff.hashes), 'd2 t2651 bundle default (no settings key): lateWait OFF, identical to old on every tick (hash-neutral install)');
  ok(dflt.h.room.phase === 'end' && dflt.h.room.endReason === 'empty' && dflt.h.now() >= 119000 && dflt.h.now() <= 123000 && lo.h.room.phase !== 'end' && !eqArr(lo.hashes, dflt.hashes), 'd2 ON lateWaitMs 120000: ends empty at ~120 s hunt time while old cwqehrs keeps the hunt open; NOT hash-neutral (state differs)', `${dflt.h.now()} ms`);
  const dn = [0, 1, 2].map(() => long(NEW, gfN({ lateWaitMs: 120000 }))); ok(dn.every(r => eqArr(r.hashes, dflt.hashes) && res(r.h) === res(dflt.h)), 'd2 default ON: new vs new identical on every tick (3 nodes), hunt ended empty');
}
console.log(`\nt2632-parity: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
