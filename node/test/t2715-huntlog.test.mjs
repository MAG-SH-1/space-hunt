// t2715 (Lexx 01:13 07.12): hash-neutral hunt presence log. Proves: (1) state hash / event digest identical with and without the log,
// (2) the S119-class paths each leave a distinct node.log trail (final leave -> 'empty' at once; socket drop -> grace -> park -> 'empty';
// never joined -> lateWait 'empty' + refund rows; death -> 'wipe'), (3) socket close code/reason, admit, auth lines, (4) flood guard, (5) no secrets.
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { generateKeyPairSync, sign as edSign } from 'node:crypto';
import { PlayerGateway, playAuthMsg } from '../src/gateway.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { createHuntLog } from '../src/hunt-log.mjs';
import { ClusterNode } from '../src/node.mjs';
import { C, TICK_MS } from '../game/hunt-core.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address), [A, B, D] = ravens;
const eng = makeHuntEngine({ starmap: sm }), T = ms => Math.round(ms / TICK_MS);
const GAME = { sid: 'S119', ledgerHash: 'AB12', players: [A], treasureXah: 91, mode: 'hookG', huntMs: 1500000, extractMs: 60000, requireJoin: true, refundNoJoinDrops: 10_000_000, lateWaitMs: 120000 };
// script: tick -> ops (what the leader gateway would journal)
function scenario(kind) {
  const s = new Map(), at = (ms, op) => { const t = T(ms); (s.get(t) || s.set(t, []).get(t)).push(op); };
  if (kind === 'never') return s;
  at(3000, [A, { t: '_join', c: 'c1' }]);
  for (let ms = 3500; ms < 39000; ms += 1000) at(ms, [A, { t: 'noop' }]);
  if (kind === 'final') at(39900, [A, { t: '_leave', final: true, c: 'c1' }]);
  if (kind === 'drop') at(39900 + 6000, ['', { t: '_drop', a: A }]);
  if (kind === 'leave') at(39900, [A, { t: '_leave', final: false, c: 'c1' }]);
  return s;
}
function run(kind, withLog, ms = 200000, game = GAME) {
  const lines = []; const gw = withLog ? new PlayerGateway({ mgr: { sessions: new Map(), id: 20, timing: {} }, net: {}, log: (...a) => lines.push(a.join(' ')) }) : null;
  if (gw) { clearInterval(gw.watch); clearInterval(gw.hbTimer); }
  let w = null; const hunt = { game, _onEvent: withLog ? (tick, to, str) => gw.hl.event(119, w && w.h, to, str) : undefined };
  w = eng.create(hunt); const sc = scenario(kind), hashes = [];
  for (let i = 0; i < T(ms) && w.h.room.phase !== 'end'; i++) { eng.step(w, structuredClone(sc.get(i + 1) || [])); if (gw) gw.hl.watch(119, w.h); hashes.push(w.h.stateHash()); }
  return { w, lines, hashes, gw };
}
// ---- 1. hash neutrality: every tick's state hash (incl. the event digest) equal with / without the log, for every path
for (const k of ['final', 'drop', 'leave', 'never']) {
  const a = run(k, false), b = run(k, true);
  ok(a.hashes.length === b.hashes.length && a.hashes.every((h, i) => h === b.hashes[i]) && a.w.h.room.endReason === b.w.h.room.endReason, `H-${k} state hash identical on all ${a.hashes.length} ticks with the log on`, a.w.h.room.endReason);
}
// ---- 2. trails
{ const r = run('final', true), L = r.lines.join('\n');
  ok(r.w.h.room.endReason === 'empty' && Math.abs(r.w.h.room.tick * TICK_MS - 39900) <= 100, 'P1 final _leave of the only hunter ends the hunt at once (S119 pattern: 39.9 s)', String(r.w.h.room.tick * TICK_MS));
  ok(/seat a=\S+ from=start to=notJoined/.test(L) && /join a=\S+ kind=lateAdmit/.test(L) && /seat a=\S+ from=notJoined to=hunter/.test(L), 'P2 log: notJoined -> lateAdmit join -> hunter');
  ok(/seat a=\S+ from=hunter to=final/.test(L) && /session-end reason=empty/.test(L), 'P3 log: hunter -> final + session-end reason=empty', L.split('\n').filter(x => /final|session-end/.test(x)).join(' | ')); }
{ const r = run('drop', true), L = r.lines.join('\n'), endMs = r.w.h.room.tick * TICK_MS;
  ok(r.w.h.room.endReason === 'empty' && endMs >= 39900 + 6000 + 20000 + 60000 - 100, 'P4 socket drop: grace 20 s + park 60 s before empty (cannot end at 40 s)', String(endMs));
  ok(/to=grace\(/.test(L) && /from=grace to=parked\(/.test(L) && /session-end reason=empty/.test(L), 'P5 log: hunter -> grace -> parked -> end'); }
{ const r = run('leave', true), endMs = r.w.h.room.tick * TICK_MS; ok(endMs >= 39900 + 80000 - 100, 'P6 non-final _leave (sign-out netClose) also keeps 80 s of grace', String(endMs)); }
{ const r = run('never', true), L = r.lines.join('\n'), endMs = r.w.h.room.tick * TICK_MS;
  ok(r.w.h.room.endReason === 'empty' && endMs >= 120000 - 100, 'P7 never joined: lateWait 120 s, never 40 s', String(endMs));
  const rows = eng.payouts(r.w, [{ idx: 0, address: A }], 91_000_000n); ok(rows.length === 1 && rows[0][1] === 10_000_000n, 'P8 never joined: refund row 10 XAH (S119 had none -> the seat had joined)'); }
// ---- 3. end line on every node via ClusterNode.finish -> onFinish (real engine payouts, real digest)
{ const r = run('final', false); const got = [];
  const hl = createHuntLog({ log: (...a) => got.push(a.join(' ')), id: 21 });
  const node = Object.assign(Object.create(ClusterNode.prototype), { finished: false, engine: eng, world: r.w, hunt: { pool: Buffer.alloc(20), sid: 119, seats: [{ idx: 0, address: A }], cap: 91_000_000n }, keyIndex: null, log() {}, leaderId: 20, isLeader: () => false });
  node.onFinish = x => hl.end(119, x); node.finish();
  ok(got.length === 1 && /S119 end reason=empty endTick=\d+ hms=399\d\d leader=20 me=follower seats=1 where=\[\S+:final\] latePaid=0 parked=1 dead=0 refundNoJoin=10000000 rows=\[\] paid=0/.test(got[0]), 'F1 finish() logs endReason, tick, where, rows on followers too', got[0] && got[0].replace(A, 'rA')); }
// ---- 4. gateway socket/auth/admit/op lines
{ const lines = []; const s = { sid: 119, cfg: { hunt: { sid: 'S119', game: {}, seats: [] } }, clients: [], node: null };
  const gw = new PlayerGateway({ mgr: { sessions: new Map([[119, s]]), id: 20, timing: {} }, net: {}, log: (...a) => lines.push(a.join(' ')) }); clearInterval(gw.watch); clearInterval(gw.hbTimer);
  const ws = Object.assign(new EventEmitter(), { readyState: 1, sent: [], send(x) { this.sent.push(x); }, close() {}, terminate() {} });
  const kp = generateKeyPairSync('ed25519'), raw = Buffer.from(kp.publicKey.export({ format: 'jwk' }).x, 'base64url'), pubHex = 'ed' + raw.toString('hex');
  gw.keysFor = async () => ({ [A]: pubHex });
  gw.onConn(ws); const nonce = JSON.parse(ws.sent[0]).nonce;
  const sig = edSign(null, playAuthMsg(119, 20, nonce, A), kp.privateKey).toString('hex');
  ws.emit('message', Buffer.from(JSON.stringify({ t: 'auth', sid: 119, address: A, sig, feed: 'view' }))); await new Promise(r => setTimeout(r, 50));
  const cc = [...gw.players][0];
  ok(!!cc && cc.authed && lines.some(x => /S119 auth a=\S+ view=true hold=false leaderHere=false/.test(x)), 'G0 auth line (address, feed kind, leader here?)');
  ws.emit('close', 1006, Buffer.from(''));
  const ws2 = Object.assign(new EventEmitter(), { readyState: 1, sent: [], send(x) { this.sent.push(x); }, close() {}, terminate() {} }); gw.onConn(ws2);
  ws2.emit('close', 1000, Buffer.from('not leader'));   // unauthenticated close: not logged
  const L = lines.join('\n');
  ok(/S119 admit a=\S+ to=lobby/.test(L), 'G1 admit outcome logged (lobby)');
  ok(lines.filter(x => x.includes('sock-close')).length === 1 && /sock-close a=\S+ code=1006 why=- live=false hold=false view=true ageMs=\d+ leaderHere=false/.test(L), 'G2 socket close of an authed player: code, reason, live/hold/view, age', lines.find(x => x.includes('sock-close')));
  ok(!L.includes(nonce), 'G3 no nonce in the log');
  const w = eng.create({ game: GAME }); s.node = { isLeader: () => true, world: w, journal: [], commitSeq: 0, leaderId: 20 };
  gw.ingest(cc, s, [A, { t: '_join', c: 'c1' }, 'SIGHEX'.repeat(20)]); gw.ingest(cc, s, [A, { t: '_leave', final: true, c: 'c1' }, 'SIGHEX'.repeat(20)]); gw.ingest(cc, s, [A, { t: 'state', x: 1 }, 'x']);
  const L2 = lines.join('\n');
  ok(/op-join a=\S+ final=- conn=c1/.test(L2) && /op-leave a=\S+ final=true conn=c1/.test(L2) && !/state/.test(L2.split('\n').filter(x => x.includes('op-')).join('')), 'G4 _join / _leave(final) ops logged, gameplay ops not', '');
  ok(!L2.includes('SIGHEX'), 'G5 signatures never logged');
  ok(s.clients.length === 3, 'G6 ops still forwarded unchanged (3/3)'); }
// ---- 5. flood guard
{ let t = 0; const got = []; const hl = createHuntLog({ log: (...a) => got.push(a.join(' ')), id: 1, now: () => t });
  for (let i = 0; i < 1000; i++) hl.line(1, 'sock-close', { a: 'rX' }); const n1 = got.length; t = 61000; hl.line(1, 'sock-close', { a: 'rX' });
  ok(n1 === 60 && got.some(x => /suppressed 940 lines for rX\|sock-close/.test(x)), 'L1 per-key budget 60/min, suppressed count reported', String(n1));
  hl.line(1, 'end', { reason: 'x' }, true); ok(got[got.length - 1].includes('end reason=x'), 'L2 end/launch lines are never dropped'); }
console.log(fail ? `t2715-huntlog: ${fail}/${n} FAIL` : `t2715-huntlog: ${n}/${n} passed`); process.exit(fail ? 1 : 0);
