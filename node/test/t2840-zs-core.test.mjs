// t2840 zs: unload slack + unloadDenied replies + hunt-log lines + rosterSync on non-leaders + /health survivor (offline, no network).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHunt, C } from '../game/hunt-core.mjs';
import * as OLD from '../../../t2838-zr/tree/game/hunt-core.mjs';
import { createHuntLog } from '../src/hunt-log.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fails = 0, n = 0; const ok = (m, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const [A, B] = ravens;
function mk(core = { createHunt }, extra = {}) {
  const notes = [];
  const h = core.createHunt({ sid: 'S1', ledgerHash: 'AB12', starmap: sm, players: [A, B], treasureXah: 100, mode: 'hookG', huntMs: 600000, extractMs: 30000, requireJoin: false, keepEvents: true, onNote: (k, f) => notes.push([k, f]), ...extra });
  for (let i = 0; i < 400 && h.room.phase !== 'hunt'; i++) h.step([]);
  const seq = { [A]: 0, [B]: 0 };
  const send = (a, m) => { const p = h.room.peers.get(a); const ep = p && p.authority ? p.authority.epoch : undefined; seq[a] = (seq[a] || 0) + 1; const from = h.events.length; h.step([[a, { ...m, epoch: ep, seq: seq[a] }]]); return h.events.slice(from).filter(e => e[1] === a).map(e => e[2]); };
  return { h, notes, send };
}
const place = (h, a, d) => { const p = h.room.peers.get(a), home = h.room.world.byAddr[a]; const e = h.room.world.eye; p.x = home.x + d; p.y = home.y; p.z = home.z; return { p, home, eyeD: e ? C.dist(p, e) : Infinity }; };
const cargo = (p, c) => { p.cargo = c; p.held = c; };
{ const x = mk(); ok('setup: phase hunt, A seated + joined', x.h.room.phase === 'hunt' && !!x.h.room.peers.get(A)?.joined, x.h.room.phase); }
// 1. slack
{ const x = mk(), { p, eyeD } = place(x.h, A, C.SHOP_RADIUS + 40); cargo(p, 7);
  const r = x.send(A, { t: 'unload' }); ok('1a zs: unload at SHOP_RADIUS+40 -> unloaded (UNLOAD_SLACK 80)', r.some(m => m.t === 'unloaded' && m.coins === 7), JSON.stringify(r) + ' eyeD ' + Math.round(eyeD));
  ok('1a zs: onNote unload-ok', x.notes.some(([k, f]) => k === 'unload-ok' && f.a === A && f.coins === 7)); }
{ const x = mk(OLD), { p } = place(x.h, A, C.SHOP_RADIUS + 40); cargo(p, 7);
  const r = x.send(A, { t: 'unload' }); ok('1b zr (old core): same position -> unloadDenied dock (the bug)', r.some(m => m.t === 'unloadDenied' && m.why === 'dock'), JSON.stringify(r)); }
{ const x = mk(), { p } = place(x.h, A, C.SHOP_RADIUS + 80 + 30); cargo(p, 7);
  const r = x.send(A, { t: 'unload' }); ok('1c zs: beyond SHOP_RADIUS+80 -> unloadDenied dock', r.some(m => m.t === 'unloadDenied' && m.why === 'dock'), JSON.stringify(r));
  ok('1c zs: onNote unload-deny dock with d', x.notes.some(([k, f]) => k === 'unload-deny' && f.why === 'dock' && f.d > C.SHOP_RADIUS + 80)); }
{ const x = mk(), { p } = place(x.h, A, C.SHOP_RADIUS + 40); p.hp = Math.max(1, p.max - 10); p.balance = 1000;
  const r = x.send(A, { t: 'repair' }); ok('1d zs: repair also uses SHOP_RADIUS+UNLOAD_SLACK', r.some(m => m.t === 'repaired'), JSON.stringify(r)); }
{ const x = mk(), { p } = place(x.h, A, 0); cargo(p, 0);
  const r = x.send(A, { t: 'unload' }); ok('1e zs: empty hold -> unloadDenied empty (unchanged)', r.some(m => m.t === 'unloadDenied' && m.why === 'empty')); }
// 2. silent return -> explicit reply
{ const x = mk(), p = x.h.room.peers.get(A); p.joined = false;
  const r = x.send(A, { t: 'unload' }); ok('2a zs: seated but not joined -> unloadDenied not-joined', r.some(m => m.t === 'unloadDenied' && m.why === 'not-joined'), JSON.stringify(r));
  ok('2a zs: onNote unload-deny not-joined', x.notes.some(([k, f]) => k === 'unload-deny' && f.why === 'not-joined')); }
{ const x = mk(OLD), p = x.h.room.peers.get(A); p.joined = false; const r = x.send(A, { t: 'unload' }); ok('2b zr (old core): not joined -> silence (the bug)', !r.some(m => /^unload/.test(m.t)), JSON.stringify(r)); }
{ const x = mk(), p = x.h.room.peers.get(A); x.h.room.phase = 'end';
  const r = x.send(A, { t: 'unload' }); ok('2c zs: after session end -> unloadDenied ended', r.some(m => m.t === 'unloadDenied' && m.why === 'ended'), JSON.stringify(r)); }
{ const x = mk(), from = x.h.events.length; x.h.step([['rNotSeatedXXXXXXXXXXXXXXXXXXXXXXX', { t: 'unload', seq: 1 }]]);
  ok('2d zs: unseated address -> no reply, no fold (no digest spam)', !x.h.events.slice(from).some(e => e[2].t === 'unloadDenied')); }
{ const x = mk(), p = x.h.room.peers.get(A); p.joined = false; const h0 = x.h.stateHash(); x.send(A, { t: 'fire', dx: 1, dy: 0, dz: 0 });
  ok('2e zs: other inputs from a not-joined seat stay silent', x.h.events.slice(-1)[0]?.[2]?.t !== 'unloadDenied'); }
// hash: sessions without these inputs give the identical state hash on zr and zs cores
{ const run = core => { const x = mk(core); const { p } = place(x.h, A, 0); cargo(p, 5); x.send(A, { t: 'unload' }); x.send(B, { t: 'fire', dx: 1, dy: 0, dz: 0 }); for (let i = 0; i < 200; i++) x.h.step([]); return x.h.stateHash(); };
  const a = run({ createHunt }), b = run(OLD); ok('H1 normal session (unload at the dock, fire, 200 ticks): zs hash == zr hash', a === b, a.slice(0, 12) + ' ' + b.slice(0, 12)); }
{ const run = core => { const x = mk(core); const { p } = place(x.h, A, C.SHOP_RADIUS + 40); cargo(p, 5); x.send(A, { t: 'unload' }); return x.h.stateHash(); };
  ok('H2 unload in the slack band: zs hash != zr hash (NOT hash-neutral for such sessions)', run({ createHunt }) !== run(OLD)); }
// 3. hunt-log
{ const lines = []; const hl = createHuntLog({ log: (...a) => lines.push(a.join(' ')), id: 20 }); const room = { tick: 10, phase: 'hunt' };
  hl.event(127, { room }, A, JSON.stringify({ t: 'unloaded', coins: 7, balance: 12, cargo: 0 }));
  hl.event(127, { room }, A, JSON.stringify({ t: 'unloadDenied', why: 'ended', balance: 0 }));
  ok('3a hunt-log: unload line', lines.some(l => l.includes('S127 unload a=' + A) && l.includes('coins=7')), lines[0]);
  ok('3b hunt-log: unloadDenied line with why', lines.some(l => l.includes('S127 unloadDenied') && l.includes('why=ended')), lines[1]); }
// 4. stage + health wiring (source checks)
{ const nm = readFileSync(new URL('../scripts/node-main.mjs', import.meta.url), 'utf8'), lo = readFileSync(new URL('../src/lease-ops.mjs', import.meta.url), 'utf8');
  ok('4a stage string zt (t2842: was zs)', nm.includes("stage: 't2400c5f2b4cwqehrzt'") && !nm.includes('cwqehrzs'));
  ok('4b /health.survivor defined', /defineProperty\(health, 'survivor'/.test(nm));
  const ti = lo.indexOf('async tick() {'), rs = lo.indexOf('this.rsync = this.rosterSyncOf(roster)', ti), ex = lo.indexOf('if (!doMain && !doExt) return [];', ti);
  ok('4c rosterSync computed BEFORE the non-coordinator early return (once)', rs > 0 && ex > 0 && rs < ex && lo.split('this.rsync = this.rosterSyncOf').length === 2); }
console.log('RESULT ' + (n - fails) + '/' + n + (fails ? ' FAIL' : ' PASS'));
process.exit(fails ? 1 : 0);
