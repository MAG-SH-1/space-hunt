// t2632 (captain t2632u): an empty hunt ends early. Core + PlayerGateway driven on a VIRTUAL clock (tick*50 ms), no sockets, no wall clock.
// Gateway wall-time args are the virtual clock, the idle rule reads hunt time (h.now()), so the run is deterministic.
import { createRequire } from 'node:module';
import { createHunt, C, TICK_MS, RECONNECT_GRACE_MS, RESUME_GRACE_MS } from '../game/hunt-core.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
import { SessionManager, LATE_WAIT_DEFAULT_MS } from '../src/session.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const [A, B, D] = ravens, S = x => x * 1000, T = ms => Math.round(ms / TICK_MS);

// sim: one session, leader gateway, scripted clients. step(ms, act) advances game time; act = { active:Set (send noop every 500 ms) }.
function sim({ players = [A], idleDropMs, game = {}, hunt = {} } = {}) {
  const h = createHunt({ sid: 'S1', ledgerHash: 'AB12', starmap: sm, players, treasureXah: 100, mode: 'hookG', huntMs: 600000, extractMs: 30000, requireJoin: true, keepEvents: true, ...hunt, ...game });
  const s = { sid: 1, cfg: { hunt: { game: {}, seats: [] } }, clients: [], node: { isLeader: () => true, world: { h }, journal: [], commitSeq: 0, leaderId: 0 } };
  const mgr = { sessions: new Map([[1, s]]), id: 0, timing: { idleDropMs: idleDropMs === undefined ? 90000 : idleDropMs }   /* tests run with the proposed 90 s unless they say otherwise */, onLaunch: null };
  const gw = new PlayerGateway({ mgr, net: {} }); clearInterval(gw.watch);
  const journal = [], conns = new Map();
  const mkConn = a => { const c = { authed: true, sid: 1, address: a, view: true, live: true, sent: [], ws: { readyState: 1, send(x) { c.sent.push(JSON.parse(x)); }, close() { c.ws.readyState = 3; } } }; return c; };
  const api = {
    h, gw, s, journal, conns, tick: 0,
    connect(a) { const c = mkConn(a); conns.set(a, c); gw.players.add(c); gw.admit(c); return c; },
    drop(a) { const c = conns.get(a); c.live = false; c.ws.readyState = 3; gw.players.delete(c); },   // socket closed
    sendOp(a, m) { const c = conns.get(a); if (c && c.live) gw.ingest(c, s, [a, m, 'sig']); else s.clients.push([a, m]); },   // t2639: through the gateway's op path (signature check is the only part skipped)
    welcomes(a) { return conns.get(a).sent.filter(m => m.t === 'welcome').length; },
    // after a (re)welcome the real client signs a _join
    rejoin(a) { api.sendOp(a, { t: '_join', c: 'c-' + api.tick }); },
    run(ms, { active = [], keepalive = [], autoJoin = true } = {}) {
      const ticks = T(ms);
      for (let i = 0; i < ticks && h.room.phase !== 'end'; i++) {
        const vnow = 1e9 + api.tick * TICK_MS;
        if (api.tick % 6 === 0) { gw.sweepGone(vnow); gw.sendIdle(vnow); }   // 300 ms like checkRoles
        if (api.tick % 10 === 0) for (const a of active) api.sendOp(a, { t: 'noop' });   // real input every 500 ms
        // t2639: the client's own keep-alives of a standing-still player: unchanged 'state' ~1/s, 'clock' every 5 s
        if (api.tick % 20 === 0) for (const a of keepalive) api.sendOp(a, { t: 'state', x: 10, y: 20, z: 30, yaw: 1, pitch: 0, eng: 0, alive: true });
        if (api.tick % 100 === 0) for (const a of keepalive) api.sendOp(a, { t: 'clock', clientAt: api.tick });
        if (autoJoin) for (const c of conns.values()) if (c.live && c.sent.some(m => m.t === 'welcome') && !c.joined) { c.joined = true; s.clients.push([c.address, { t: '_join', c: 'c0' }]); }
        const ops = s.clients.splice(0); journal.push(ops); h.step(ops); api.tick++;
      }
      return api;
    },
    at: () => api.tick * TICK_MS, ended: () => h.room.phase === 'end', reason: () => h.room.endReason,
  };
  return api;
}
const startAll = (x, ps) => { for (const a of ps) x.connect(a); x.run(500); };

// 1. every seat leaves by Q (final leave) -> ends at once, settled as 'empty'
{ const x = sim({ players: [A, B, D] }); startAll(x, [A, B, D]);
  ok(x.h.room.peers.size === 3, '1 setup: three hunters in');
  x.run(S(10), { active: [A, B, D] }); for (const a of [A, B, D]) x.sendOp(a, { t: '_leave', final: true }); const t0 = x.at(); x.run(S(2));
  ok(x.ended() && x.reason() === 'empty' && x.at() - t0 <= 200, '1 all three seats left by Q -> hunt ended at once (reason empty)', `${x.at() - t0} ms, ${x.reason()}`);
  ok(x.h.result && x.h.result.endTick > 0 && Array.isArray(x.h.result.payouts), '1 result built (settle path ran)');
}
// 2. one seat: socket gone -> _drop 6 s -> reconnect grace 20 s -> park 60 s -> end
{ const x = sim(); startAll(x, [A]); x.run(S(5), { active: [A] }); x.drop(A); const t0 = x.at(); x.run(S(120));
  const dt = x.at() - t0;
  ok(x.ended() && x.reason() === 'empty', '2 closed socket: hunt ended after the existing grace', `${dt} ms`);
  ok(dt >= 6000 + RECONNECT_GRACE_MS + RESUME_GRACE_MS - 1000 && dt <= 6000 + 5000 + RECONNECT_GRACE_MS + RESUME_GRACE_MS + 2000, '2 timing = drop 6 s + 20 s reconnect + 60 s resume (not earlier, not later)');
}
// 3. reconnect within grace -> hunt continues
{ const x = sim(); startAll(x, [A]); x.run(S(5), { active: [A] }); x.drop(A); x.run(S(12)); ok(!x.ended() && x.h.peer(A) && x.h.peer(A).blip, '3 after 12 s the seat is in reconnect grace');
  const c = x.connect(A); x.run(S(1)); x.rejoin(A); x.run(S(130), { active: [A] });
  ok(!x.ended() && x.h.peer(A) && !x.h.peer(A).blip, '3 reconnected inside the grace -> blip cleared, hunt continues 130 s later');
  x.drop(A); x.run(S(15)); const c2 = x.connect(A); x.run(S(70), { autoJoin: false }); ok(!x.ended(), '3 (after park window start) still open before resume window ends');
}
// 4. open socket, NO input -> idle drop (90 s) -> grace -> park -> end + settle
{ const x = sim({ idleDropMs: 90000 }); startAll(x, [A]); x.run(S(5), { active: [A] }); const t0 = x.at();
  x.run(S(85)); ok(!x.ended() && x.h.peer(A) && !x.h.peer(A).blip, '4 85 s of silence on an open socket: still present (idle limit 90 s)');
  x.run(S(20)); ok(!x.ended() && x.h.peer(A).blip, '4 ~105 s: idle drop applied -> reconnect grace running', `blip ${x.h.peer(A) && x.h.peer(A).blip}`);
  x.run(S(120)); const dt = x.at() - t0;
  ok(x.ended() && x.reason() === 'empty', '4 hunt ended (reason empty) with the socket still open', `${dt} ms`);
  ok(dt >= 90000 + RECONNECT_GRACE_MS + RESUME_GRACE_MS - 2000 && dt <= 90000 + 5000 + RECONNECT_GRACE_MS + RESUME_GRACE_MS + 3000, '4 timing = 90 s idle + 20 s + 60 s');
  ok(x.gw.stats.idleDrops >= 1, '4 stats.idleDrops counted', String(x.gw.stats.idleDrops));
}
// 4b. idleDropMs = 0 -> old behaviour (an open silent socket keeps the hunt alive)
{ const x = sim({ idleDropMs: 0 }); startAll(x, [A]); x.run(S(400)); ok(!x.ended() && x.h.peer(A) && !x.h.peer(A).blip, '4b idleDropMs=0: open silent socket never dropped (old behaviour)'); }
// 4c. default value when nothing configured
{ const mgr = { sessions: new Map(), id: 0, timing: {}, onLaunch: null }; const g0 = new PlayerGateway({ mgr, net: {} }); clearInterval(g0.watch);
  const mgr2 = { sessions: new Map(), id: 0, timing: { idleDropMs: 90000 }, onLaunch: null }; const g1 = new PlayerGateway({ mgr: mgr2, net: {} }); clearInterval(g1.watch);
  ok(g0.idleDropMs === 0 && g1.idleDropMs === 90000, '4c default idleDropMs = 0 (OFF); timing.idleDropMs 90000 enables the proposed value'); }
// 5. input resumes during grace / park -> re-welcome -> the seat is back
{ const x = sim(); startAll(x, [A]); x.run(S(100)); ok(x.h.peer(A) && x.h.peer(A).blip, '5 setup: idle-dropped, in reconnect grace');
  const w0 = x.welcomes(A); x.sendOp(A, { t: 'noop' }); ok(x.welcomes(A) === w0 + 1, '5 input during reconnect grace -> re-welcome sent');
  x.run(S(1)); x.rejoin(A); x.run(S(1)); ok(x.h.peer(A) && !x.h.peer(A).blip && !x.ended(), '5 signed _join after re-welcome clears the grace');
  x.sendOp(A, { t: 'noop' }); x.sendOp(A, { t: 'noop' }); ok(x.welcomes(A) === w0 + 1, '5 re-welcome is rate-limited (no storm), none while present');
  x.run(S(95), { active: [A] }); ok(!x.ended() && !x.h.peer(A).blip, '5 active again -> no further idle drop');
  // park path
  const y = sim(); startAll(y, [A]); y.run(S(125)); ok(!y.h.peer(A) && y.h.room.parked.get(A) && y.h.room.parked.get(A).until > y.h.now(), '5 park: seat parked (resume window open)');
  const wy = y.welcomes(A); y.sendOp(A, { t: 'noop' }); ok(y.welcomes(A) === wy + 1, '5 input while parked -> re-welcome'); y.run(S(1)); y.rejoin(A); y.run(S(1));
  ok(y.h.peer(A) && !y.ended(), '5 resumed from park by the signed _join', `balance ${y.h.peer(A) && y.h.peer(A).balance}`);
  // a FINAL leave is never re-welcomed
  const z = sim(); startAll(z, [A, B]); z.sendOp(A, { t: '_leave', final: true }); z.run(S(2)); const wz = z.welcomes(A); z.sendOp(A, { t: 'noop' }); ok(z.welcomes(A) === wz, '5 final-left seat is not re-welcomed');
}
// 6. mixed: A final Q, B closed socket (back in 10 s), C goes silent -> ends only after C's idle + grace + park
{ const x = sim({ players: [A, B, D] }); startAll(x, [A, B, D]); x.run(S(10), { active: [A, B, D] });
  x.sendOp(A, { t: '_leave', final: true }); x.drop(B); x.run(S(10), { active: [D] }); x.connect(B); x.run(S(1)); x.rejoin(B);
  ok(!x.ended() && x.h.peer(B) && x.h.peer(D), '6 A left by Q, B reconnected, C present -> hunt continues');
  x.run(S(40), { active: [B, D] }); ok(!x.ended(), '6 B and C active -> still running');
  const t0 = x.at(); x.run(S(300), { active: [] }); const dt = x.at() - t0;
  ok(x.ended() && x.reason() === 'empty' && dt >= 90000 + 80000 - 3000 && dt <= 90000 + 85000 + 8000, '6 both silent -> ended after idle 90 s + 20 s + 60 s (the last grace)', `${dt} ms`);
  ok(x.h.room.parked.get(A) && x.h.room.parked.get(A).until === 0, '6 A stays final-left');
}
// 7. lateWaitMs ON / OFF (settings-gated)
for (const [lw, label] of [[undefined, 'OFF'], [30000, 'ON']]) {
  { const x = sim({ players: [A, B, D], game: lw ? { lateWaitMs: lw } : {} }); startAll(x, [A]); x.sendOp(A, { t: '_leave', final: true }); x.run(S(100));
    if (lw) ok(x.ended() && x.reason() === 'empty' && x.at() < S(40), `7 lateWait ${label}: A left by Q, B/D never entered -> ended after ${lw} ms of hunt time`, `${x.at()} ms`);
    else ok(!x.ended(), `7 lateWait ${label}: unentered paid seats keep the hunt open (t1331u H2, old behaviour)`); }
  { const x = sim({ players: [A, B], game: lw ? { lateWaitMs: lw } : {} }); x.run(S(100));
    if (lw) ok(x.ended() && x.reason() === 'empty', `7 lateWait ${label}: nobody ever entered -> ended`, `${x.at()} ms`); else ok(!x.ended(), `7 lateWait ${label}: nobody entered -> open (old)`); }
  if (lw) { const x = sim({ players: [A, B], game: { lateWaitMs: lw } }); x.run(S(10)); x.connect(B); x.run(S(1)); ok(x.h.peer(B) && !x.ended(), '7 lateWait ON: a late payer entering inside the window still joins'); }
}
// 8. determinism / parity: the leader's journal (incl. gateway _drop ops) replayed on fresh cores gives the same hash + result on every "node"
{ const x = sim({ idleDropMs: 90000 }); startAll(x, [A]); x.run(S(300));
  const hashes = [0, 1, 2].map(() => { const r = createHunt({ sid: 'S1', ledgerHash: 'AB12', starmap: sm, players: [A], treasureXah: 100, mode: 'hookG', huntMs: 600000, extractMs: 30000, requireJoin: true, keepEvents: true }); for (const ops of x.journal) { if (r.room.phase === 'end') break; r.step(ops); } return [r.stateHash(), JSON.stringify(r.result), r.room.tick]; });
  ok(x.ended() && hashes.every(h => h[0] === x.h.stateHash() && h[1] === JSON.stringify(x.h.result) && h[2] === x.h.room.tick), '8 three replays of the leader journal: same state hash, same result, same end tick as the leader', x.h.stateHash().slice(0, 16));
  const drops = x.journal.flat().filter(o => o[0] === '' && o[1].t === '_drop'); ok(drops.length >= 1 && drops.every(o => Object.keys(o[1]).length === 2 && typeof o[1].a === 'string'), '8 the only extra op is the core\'s own unsigned {t:\'_drop\', a} (inputMeta sys-op shape)', `${drops.length} drop(s)`);
}
// 9. settle equals the existing rules: same events ended by idle drop vs by closed socket vs by explicit final leave -> same payout rows
{ const prep = x => { startAll(x, [A]); x.run(S(5), { active: [A] }); const p = x.h.peer(A); p.balance = 7; p.held = 3; p.cargo = 3; };   // unloaded balance 7 + cargo 3 in the hold
  const ix = sim({ idleDropMs: 90000 }); prep(ix); ix.run(S(300));
  const cx = sim(); prep(cx); cx.drop(A); cx.run(S(300));
  const lx = sim(); prep(lx); lx.sendOp(A, { t: '_leave', final: true }); lx.run(S(5));
  const rows = x => JSON.stringify(x.h.result && x.h.result.payouts), brief = x => JSON.stringify([x.h.result.payouts, x.h.result.banked, x.h.result.leaveBanked, x.h.result.deathBanked, x.h.result.toNextHunt]);
  ok(ix.ended() && cx.ended() && lx.ended(), '9 all three paths ended', [ix, cx, lx].map(x => x.reason()).join('/'));
  ok(rows(ix) === rows(cx) && rows(cx) === rows(lx) && ix.h.result.payouts[0] && ix.h.result.payouts[0].balance === 7, '9 payout rows identical (balance 7 to the player) idle vs socket-gone vs Q', rows(ix));
  ok(brief(ix) === brief(cx) && brief(cx) === brief(lx), '9 banked / leaveBanked / toNextHunt identical (hold 3 -> bank in all paths)', brief(ix));
}
// 10. normal end unchanged: a present, active player until the timer -> identical hash with the rule on and off
{ const one = idle => { const x = sim({ idleDropMs: idle, hunt: { huntMs: 60000, extractMs: 10000 } }); startAll(x, [A]); x.run(S(100), { active: [A] }); return [x.ended(), x.reason(), x.h.stateHash(), JSON.stringify(x.h.result)]; };
  const a = one(90000), b = one(0); ok(a[0] && a[1] !== 'empty' && a[2] === b[2] && a[3] === b[3], '10 normal end (timer): state hash + result identical with idle-drop on vs off', String(a[1]));
}
// 11. t2638: idle countdown for the client (node's real remaining time, view message + welcome field, only when the flag is on)
{ const idleMsgs = (x, a) => x.conns.get(a).sent.flatMap(m => m.t === 'ev' ? m.list.filter(e => e.t === 'idle') : []);
  const x = sim({ idleDropMs: 90000 }); startAll(x, [A]); x.run(S(2), { active: [A] }); x.run(S(30)); const m = idleMsgs(x, A);
  ok(m.length >= 28 && m.length <= 36, '11 idle message about once per second while silent (30 s -> ' + m.length + ' msgs)');
  ok(m.every(e => e.limitMs === 90000 && Number.isInteger(e.leftMs) && e.leftMs >= 0 && e.leftMs <= 90000 && typeof e.at === 'number'), '11 message = {t:idle, limitMs 90000, leftMs, at (hunt time)}');
  const last = m[m.length - 1]; ok(last.leftMs >= 57000 && last.leftMs <= 60500 && m[0].leftMs > last.leftMs, '11 leftMs counts down in hunt time (node value, ~60 s after 30 s of silence)', `${m[0].leftMs} -> ${last.leftMs}`);
  x.sendOp(A, { t: 'noop' }); x.run(S(1.5)); const m2 = idleMsgs(x, A); ok(m2[m2.length - 1].leftMs >= 88000, '11 any signed input resets the node value to the full limit at once', String(m2[m2.length - 1].leftMs));
  x.gw.admit(x.conns.get(A)); const w = x.conns.get(A).sent.filter(e => e.t === 'welcome').pop(); ok(w.idle && w.idle.limitMs === 90000 && w.idle.leftMs > 0 && w.idle.leftMs <= 90000, '11 view welcome carries idle {limitMs,leftMs,at}', JSON.stringify(w.idle));
  const y = sim({ idleDropMs: 90000 }); startAll(y, [A]); y.run(S(100)); const my = idleMsgs(y, A); ok(y.h.peer(A) && y.h.peer(A).blip && my[my.length - 1].leftMs === 0, '11 in reconnect grace the node reports leftMs 0');
  const off = sim({ idleDropMs: 0 }); startAll(off, [A]); off.run(S(30)); const wo = off.conns.get(A).sent.filter(e => e.t === 'welcome').pop(); off.gw.admit(off.conns.get(A)); const wo2 = off.conns.get(A).sent.filter(e => e.t === 'welcome').pop();
  ok(idleMsgs(off, A).length === 0 && !wo.idle && !wo2.idle, '11 flag OFF (default): no idle message, no welcome field (old clients/nodes see nothing)');
}
// 12. t2639 (Lexx audit hole #1): the client's keep-alives must NOT count as input. Real input = changed state or an explicit action.
{ const KA = a => ({ keepalive: [a] });
  const idleMsgs = (x, a) => x.conns.get(a).sent.flatMap(m => m.t === 'ev' ? m.list.filter(e => e.t === 'idle') : []);
  // 12a. unchanged 'state' ~1/s + 'clock' every 5 s for > 90 s, flag on -> dropped at ~90 s of real silence, then the normal grace and end
  const x = sim({ idleDropMs: 90000 }); startAll(x, [A]); x.run(S(2), { active: [A] }); const t0 = x.at();
  x.run(S(80), KA(A)); ok(!x.ended() && x.h.peer(A) && !x.h.peer(A).blip, '12a 80 s of unchanged keep-alives: still seated (< 90 s)');
  const lm = idleMsgs(x, A).pop(); ok(lm && lm.leftMs >= 8000 && lm.leftMs <= 11500, '12a countdown runs on the real-input clock, keep-alives do not reset it', `leftMs ${lm && lm.leftMs}`);
  x.run(S(20), KA(A)); ok(!x.ended() && x.h.peer(A) && x.h.peer(A).blip, '12a ~100 s of keep-alives only: idle drop applied (reconnect grace running)', `blip ${x.h.peer(A) && x.h.peer(A).blip}`);
  ok(x.gw.stats.idleDrops >= 1 && x.gw.stats.idleHeld > 0, '12a keep-alives of the silent seat held back at the gateway (idleHeld ' + x.gw.stats.idleHeld + ')');
  const w0 = x.welcomes(A); x.run(S(10), KA(A)); ok(x.welcomes(A) === w0 && x.h.peer(A).blip, '12a keep-alives after the drop do NOT re-admit the seat');
  x.run(S(120), KA(A)); const dt = x.at() - t0; ok(x.ended() && x.reason() === 'empty' && dt >= 90000 + 80000 - 4000 && dt <= 90000 + 85000 + 12000, '12a keep-alives alone -> hunt ended as empty after 90 s + 20 s + 60 s', `${dt} ms`);
  // 12a2. the same keep-alives with the flag OFF: old behaviour (seat stays, nothing held, nothing dropped)
  const off = sim({ idleDropMs: 0 }); startAll(off, [A]); off.run(S(300), KA(A)); ok(!off.ended() && off.h.peer(A) && !off.h.peer(A).blip && !off.gw.stats.idleHeld && !off.gw.stats.idleDrops, '12a2 flag OFF: keep-alives forwarded as before, no drop, no hold');
  // 12b. changed input resets the timer (turn the ship every 60 s for 300 s -> never dropped; then silence -> dropped 90 s after the LAST change)
  const y = sim({ idleDropMs: 90000 }); startAll(y, [A]); y.run(S(1), { active: [A] });
  let yaw = 1; for (let i = 0; i < 5; i++) { y.run(S(60), KA(A)); yaw += 0.1; y.sendOp(A, { t: 'state', x: 10, y: 20, z: 30, yaw, pitch: 0, eng: 0, alive: true }); }
  ok(!y.ended() && y.h.peer(A) && !y.h.peer(A).blip, '12b changed state (yaw) every 60 s for 300 s: never dropped');
  const lm2 = (y.run(S(1), KA(A)), idleMsgs(y, A).pop()); ok(lm2 && lm2.leftMs >= 88000, '12b a changed state resets the node countdown to the full limit', `leftMs ${lm2 && lm2.leftMs}`);
  const tl = y.at(); y.run(S(85), KA(A)); ok(y.h.peer(A) && !y.h.peer(A).blip, '12b 85 s after the last change: still seated'); y.run(S(12), KA(A)); ok(y.h.peer(A).blip, '12b ~97 s after the last change: dropped', `${y.at() - tl} ms`);
  // 12b2. every kind of real input resets: engine change, explicit actions, noop; clock / unchanged state / _join do not
  const z = sim({ idleDropMs: 90000 }); startAll(z, [A]); z.run(S(1), { active: [A] });
  const left = () => { z.run(S(1.5)); return idleMsgs(z, A).pop().leftMs; };
  z.run(S(40)); const base = left();
  z.sendOp(A, { t: 'clock', clientAt: 1 }); z.sendOp(A, { t: 'state', x: 10, y: 20, z: 30, yaw: 1, pitch: 0, eng: 0, alive: true }); z.sendOp(A, { t: 'state', x: 10, y: 20, z: 30, yaw: 1, pitch: 0, eng: 0, alive: true }); z.sendOp(A, { t: 'hit' }); z.sendOp(A, { t: 'guard-hit' });
  const l1 = left(); ok(l1 < base, '12b2 clock / unchanged state / hit / guard-hit are not input', `${base} -> ${l1}`);
  z.sendOp(A, { t: 'state', x: 10, y: 20, z: 30, yaw: 1, pitch: 0, eng: 1, alive: true }); ok(left() >= 88000, '12b2 engine change (eng 0 -> 1) is input');
  for (const op of [{ t: 'fire', dx: 1, dy: 0, dz: 0 }, { t: 'loot', address: 'rX' }, { t: 'unload' }, { t: 'repair' }, { t: 'pay-next' }, { t: 'noop' }]) { z.run(S(20)); const b = left(); z.sendOp(A, op); const a = left(); ok(a >= 88000 && a > b, '12b2 ' + op.t + ' is input', `${b} -> ${a}`); }
  // 12c. real input after the drop re-admits the seat (blipped), keep-alives did not
  const r = sim({ idleDropMs: 90000 }); startAll(r, [A]); r.run(S(105), KA(A)); ok(r.h.peer(A).blip, '12c setup: dropped under keep-alives'); const wr = r.welcomes(A);
  r.sendOp(A, { t: 'noop' }); r.run(S(1)); ok(r.welcomes(A) === wr + 1, '12c a real key press re-welcomes the dropped seat'); r.rejoin(A); r.run(S(5), KA(A)); ok(!r.h.peer(A).blip, '12c _join -> back in the hunt');
  r.run(S(60), KA(A)); ok(!r.ended() && !r.h.peer(A).blip, '12c and the clock restarted from the real input (no instant second drop)');
  // 12d. hash-neutral: keep-alive-held ops change only the journal of the flag-ON run; the new view fields never touch the core. Flag ON + a really active player == flag OFF
  const run = (idle, mode) => { const q = sim({ idleDropMs: idle, hunt: { huntMs: 60000, extractMs: 10000 } }); startAll(q, [A]); q.run(S(100), mode === 'active' ? { active: [A] } : {}); return JSON.stringify([q.h.stateHash ? q.h.stateHash() : null, q.journal]); };
  ok(run(90000, 'active') === run(0, 'active'), '12d flag ON with a really active player: journal + state hash identical to flag OFF');
}
// 12e. why lastIn cannot be used: keep-alives pushed STRAIGHT to the core (as the old gateway forwarded them) refresh peer.lastIn and the core refuses every _drop
{ const x = sim({ idleDropMs: 90000 }); startAll(x, [A]); x.run(S(2), { active: [A] });
  for (let i = 0; i < 150; i++) { x.run(S(1)); x.s.clients.push([A, { t: 'state', x: 10, y: 20, z: 30, yaw: 1, pitch: 0, eng: 0, alive: true }]); }
  ok(!x.ended() && x.h.peer(A) && !x.h.peer(A).blip && x.gw.stats.idleDrops >= 1, '12e unfiltered keep-alives for 150 s: gateway emitted _drop (' + x.gw.stats.idleDrops + 'x) but the core ignored it (lastIn kept fresh) -> the real-input filter is what makes the drop work'); }
// 13. t2639 hole 2: lateWaitMs ON by default (120 s hunt time) through SessionManager.gameFor; switches: game.lateWaitMs 0 / number, game.lateWaitFromSid
{ const gf = (game, sid = 5, volleyPlanFromSid = null) => SessionManager.prototype.gameFor.call({ game, volleyPlanFromSid }, sid);
  ok(LATE_WAIT_DEFAULT_MS === 120000 && gf({}).lateWaitMs === undefined, '13 default (t2651 bundle): lateWait OFF unless settings set game.lateWaitMs or lateWaitFromSid (hash-neutral install)');
  ok(gf({ lateWaitMs: 0 }).lateWaitMs === 0 && gf({ lateWaitMs: 45000 }).lateWaitMs === 45000, '13 switch: game.lateWaitMs 0 = OFF, a number overrides');
  ok(gf({ lateWaitFromSid: 10 }, 9).lateWaitMs === undefined && gf({ lateWaitFromSid: 10 }, 10).lateWaitMs === 120000, '13 game.lateWaitFromSid: default applies only from that session on');
  ok(gf({}, 5, 3).volleyPlanOnJoin === true && gf({}, 5, 3).lateWaitMs === undefined && gf({}, 5, 9).volleyPlanOnJoin === undefined, '13 volleyPlan switch unchanged');
  const g0 = { a: 1 }; gf(g0); ok(g0.lateWaitMs === undefined, '13 the settings object is not mutated');
  const g = gf({ lateWaitMs: 120000 }), x = sim({ players: [A, B, D], game: g }); startAll(x, [A]); x.sendOp(A, { t: '_leave', final: true }); x.run(S(110));
  ok(!x.ended(), '13 ON (lateWaitMs 120000): B/D never entered -> hunt still open at 110 s of hunt time'); x.run(S(15));
  ok(x.ended() && x.reason() === 'empty' && x.at() >= S(119) && x.at() <= S(123), '13 ON (lateWaitMs 120000): ended as empty at ~120 s of hunt time', `${x.at()} ms`);
  const y = sim({ players: [A, B, D], game: gf({ lateWaitMs: 0 }) }); startAll(y, [A]); y.sendOp(A, { t: '_leave', final: true }); y.run(S(200));
  ok(!y.ended(), '13 switch OFF (lateWaitMs 0): unentered paid seats keep the hunt open, as cwqehrs');
}
console.log(`\nt2632-emptyend: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
