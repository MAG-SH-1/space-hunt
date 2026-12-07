// t2723 (Lexx 09:52 / Игра): protocol rejects 'connection-epoch' and 'replayed-sequence' (game/live/hunt-authority.mjs:25,27) are logged AND answered with
// {t:'input-dropped', why:'proto', code, haveEp, gotEp, haveSeq, gotSeq} (<= 1/s per player), hash-neutral (state hash identical on every tick OLD vs NEW),
// and the node-side mechanism behind "the client keeps an old epoch after a re-welcome" is reproduced on the real core:
//   A) final=false leave beyond the reconnect grace -> parked -> rejoin = makePeer() => NEW epoch (seat.n+1) and seq 0; the client keeps sending the OLD epoch -> connection-epoch
//   B) reconnect inside the grace / second window (same peer) => SAME epoch, a.seq stays high; a window that restarts its seq at 1 -> replayed-sequence
// plus session.timesOf(): startAt includes the K landing delay.
import { createRequire } from 'node:module';
import { PlayerGateway } from '../src/gateway.mjs';
import { SessionManager } from '../src/session.mjs';
const OLD = process.env.OLD_TREE || '/workspace/t2720-logfix/tree';
const NEW = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
async function run(dir, notes) {
  const E = await import(dir + '/src/engine-hunt.mjs'), K = await import(dir + '/game/hunt-core.mjs'), eng = E.makeHuntEngine({ starmap: sm }), C = K.C;
  const A = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens[0].address;
  const w = eng.create({ game: { sid: 'S121', ledgerHash: 'CD34', players: [A], treasureXah: 91, mode: 'hookG', huntMs: 600000, extractMs: 30000, reconnectGraceMs: 100, resumeGraceMs: 60000 }, _onNote: notes ? (k, f) => notes.push([k, f]) : undefined });
  const hashes = [], step = o => { eng.step(w, o); hashes.push(w.h.stateHash()); };
  const trace = {};
  step([[A, { t: '_join', c: 'c1' }]]); let P = w.h.room.peers.get(A); const ep1 = P.authority.epoch; trace.ep1 = ep1;
  let seq = 0; const st = (ep, sq, c = 'c1') => [A, { t: 'state', x: P.x + 1, y: P.y, z: P.z, yaw: 0, pitch: 0, seq: sq, epoch: ep, c }];
  step([]); for (let i = 0; i < 30; i++) step([st(ep1, ++seq)]);                           // normal play: 30 accepted states
  // B) a second window (same peer, same epoch) restarts its seq at 1: replayed-sequence, haveSeq = 30
  step([[A, { t: '_join', c: 'c2' }]]); P = w.h.room.peers.get(A); trace.ep2 = P.authority.epoch;
  for (let i = 1; i <= 5; i++) step([st(ep1, i, 'c2')]);
  trace.seqAfterB = P.authority.seq; for (let i = 0; i < 5; i++) step([st(ep1, 100 + i, 'c2')]);   // after it catches up: accepted
  // A) final=false leave, grace (100 ms) expires at the next presenceClock -> parked; rejoin => makePeer(): new epoch
  step([[A, { t: '_leave', final: false, c: 'c2' }]]); for (let i = 0; i < 25; i++) step([]);   // presenceClock runs every 20 ticks
  trace.parked = w.h.room.parked.has(A) && !w.h.room.peers.has(A);
  step([[A, { t: '_join', c: 'c3' }]]); P = w.h.room.peers.get(A); trace.ep3 = P && P.authority.epoch; trace.seq3 = P && P.authority.seq;
  if (P) { for (let i = 0; i < 5; i++) step([st(ep1, 200 + i, 'c3')]); for (let i = 0; i < 5; i++) step([st(trace.ep3, 1 + i, 'c3')]); }   // old epoch (rejected) then the new one (accepted)
  trace.phase = w.h.room.phase; return { hashes, w, A, trace };
}
const nn = []; const o = await run(OLD, null), a = await run(NEW, nn);
console.log('INFO ' + JSON.stringify({ ...a.trace, ep1: a.trace.ep1.slice(0, 4), ep2: String(a.trace.ep2).slice(0, 4), ep3: String(a.trace.ep3).slice(0, 4) }));
ok(o.hashes.length === a.hashes.length && o.hashes.every((h, i) => h === a.hashes[i]), `H1 state hash identical old vs new on all ${o.hashes.length} ticks (epoch/seq drops traced)`);
ok(a.trace.ep2 === a.trace.ep1 && a.trace.parked && a.trace.ep3 && a.trace.ep3 !== a.trace.ep1 && a.trace.seq3 === 0, 'M1 core: a second window / blip reconnect keeps the SAME epoch (and a.seq); a parked rejoin gets a NEW epoch and seq 0 (hunt-core.mjs join()/makePeer())');
const ip = nn.filter(([k]) => k === 'in-proto').map(x => x[1]);
const rs = ip.filter(f => f.why === 'replayed-sequence'), ce = ip.filter(f => f.why === 'connection-epoch');
ok(rs.length >= 5 && rs.every(f => f.haveSeq === 30 && f.gotSeq >= 1 && f.gotSeq <= 5 && f.haveEp === f.gotEp), 'N1 replayed-sequence: code + haveSeq (30) / gotSeq, same epoch prefix', JSON.stringify(rs[0]));
ok(ce.length >= 5 && ce.every(f => f.haveEp === a.trace.ep3.slice(0, 4) && f.gotEp === a.trace.ep1.slice(0, 4) && f.haveEp !== f.gotEp && f.haveSeq === 0), 'N2 connection-epoch: haveEp (new) != gotEp (old, kept by the client), haveSeq 0', JSON.stringify(ce[0]));
ok(!ip.some(f => (f.haveEp || '').length > 4 || (f.gotEp || '').length > 4), 'N3 only a 4-hex epoch PREFIX is ever put in a note (never the 24-hex token)');
ok(a.w.h.room.peers.get(a.A) && a.w.h.room.peers.get(a.A).authority.seq === 5, 'M2 after the client adopts the new epoch its states are accepted again (a.seq=5)');
// ---- gateway: hunt.log line + reply, 1/s per player
let T = 2000000; const realNow = Date.now; Date.now = () => T;
const lines = []; const gw = new PlayerGateway({ mgr: { sessions: new Map(), id: 20, timing: {} }, net: {}, log: (...x) => lines.push(x.join(' ')) }); clearInterval(gw.watch); clearInterval(gw.hbTimer);
const sent = []; gw.send = (c, m) => sent.push(JSON.parse(JSON.stringify(m))); gw.players.add({ sid: 121, address: a.A, live: true, view: true, ws: {} });
const s = { sid: 121 };
for (let i = 0; i < 100; i++) { T += 50; for (const [k, f] of nn.filter(x => x[0] === 'in-proto')) gw.inNote(s, k, { ...f, a: a.A }); }   // 5 s of wall clock, both codes interleaved
const rp = sent.filter(m => m.t === 'input-dropped'), pd = lines.filter(x => / proto-drop /.test(x));
ok(rp.length >= 4 && rp.length <= 6, 'G1 input-dropped reply is rate-limited to ~1/s per player', 'n=' + rp.length + ' in 5 s');
const both = rp.filter(m => m.why === 'proto' && m.code && 'haveEp' in m && 'gotEp' in m && 'haveSeq' in m && 'gotSeq' in m);
ok(both.length === rp.length && rp.every(m => ['connection-epoch', 'replayed-sequence'].includes(m.code)), 'G2 every reply: why=proto + explicit code + haveEp/gotEp/haveSeq/gotSeq', JSON.stringify(rp[0]));
ok(pd.length === rp.length && /proto-drop a=\S+ msg=state code=(connection-epoch|replayed-sequence) haveEp=\w{4} gotEp=\w{4} haveSeq=\d+ gotSeq=\d+ n=\d+/.test(pd[0]), 'G3 hunt.log proto-drop line has code + have/got epoch/seq', pd[0]);
// the epoch codes alternate across seconds? send one burst per code to prove each code gets its own reply when it is the only one dropped
sent.length = 0; lines.length = 0; T += 5000; const g2 = new PlayerGateway({ mgr: { sessions: new Map(), id: 20, timing: {} }, net: {}, log: (...x) => lines.push(x.join(' ')) }); clearInterval(g2.watch); clearInterval(g2.hbTimer); g2.send = gw.send; g2.players.add({ sid: 121, address: a.A, live: true, view: true, ws: {} });
g2.inNote(s, 'in-proto', { ...ce[0], a: a.A }); T += 1100; g2.inNote(s, 'in-proto', { ...rs[0], a: a.A });
ok(sent.length === 2 && sent[0].code === 'connection-epoch' && sent[1].code === 'replayed-sequence', 'G4 connection-epoch and replayed-sequence each produce a reply');
ok(!/sig|seed|secret|token|-----|nonce/i.test(lines.join('\n') + JSON.stringify(sent)), 'G5 no secrets in lines/replies');
// ---- startAt includes the K landing delay
const mk = (extra = {}) => { const m = Object.create(SessionManager.prototype); Object.assign(m, { lobbyMs: 90000, verifyMs: 20000, ops: {}, ...extra }); m.lobbyBase = s => s.base ?? null; return m; };
T = 5000000; const m1 = mk(), t0 = T;
let o1 = m1.timesOf({ base: t0, phase: 'lobby' });
ok(o1.lobbyEndsAt === t0 + 90000 && o1.kLandMs === 10000 && o1.startAt === t0 + 90000 + 10000 + 20000, 'S1 startAt = lobbyEnd + K landing (10 s) + verify (20 s)', JSON.stringify(o1));
o1 = mk({ ops: { kLandMs: 6000 } }).timesOf({ base: t0, phase: 'lobby' }); ok(o1.startAt === t0 + 90000 + 6000 + 20000 && o1.kLandMs === 6000, 'S2 ops.kLandMs overrides', String(o1.startAt - t0));
o1 = mk({ ops: { kLandMs: -5 } }).timesOf({ base: t0, phase: 'lobby' }); ok(o1.kLandMs === 10000, 'S3 bad kLandMs falls back to 10 s');
T = t0 + 95000; o1 = m1.timesOf({ base: t0, phase: 'lobby' }); ok(o1.startAt === t0 + 100000 + 20000, 'S4a lobby over, K pending, inside the K-landing window: lobbyEnd + 10 s + verify', String(o1.startAt - t0));
T = t0 + 105000; o1 = m1.timesOf({ base: t0, phase: 'lobby' }); ok(o1.startAt === T + 20000, 'S4b K later than estimated: never in the past (now + verify)', String(o1.startAt - T));
T = t0 + 100000; m1.verifyLeft = s => Math.max(0, 20000 - (T - s.closedAt)); const closedAt = t0 + 100000; o1 = m1.timesOf({ base: t0, closedAt, phase: 'bonus' });
ok(o1.verifyEndsAt === closedAt + 20000 && o1.startAt === o1.verifyEndsAt && o1.kLandMs === undefined, 'S5 K landed (closedAt): startAt = closedAt + verify exactly (no estimate left)');
o1 = m1.timesOf({ node: {}, phase: 'running' }); ok(Object.keys(o1).join() === 'serverNow', 'S6 running hunt: only serverNow');
Date.now = realNow;
console.log(`${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
