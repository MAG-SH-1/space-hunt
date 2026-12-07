// t2721: (1) hash neutrality of the feed enrichment + log-only notes: the SAME scripted hunt (join, fly to the jackpot guard, volleys faster than the
// 10/s fire cap, loot while guarded, loot from far) is run on the OLD tree (cwqehrzd, OLD=/workspace/t2720-logfix/tree) and on this tree. Every tick's
// state hash (which contains the event digest) must be identical; the new feed strings minus the added view fields must equal the old strings.
// (2) the new fields / log lines exist (lootDenied d+pos, absolute phase end, guard-drop why=rate, guard-pass, guardHit jackpot flag).
import { createRequire } from 'node:module';
import { createHuntLog } from '../src/hunt-log.mjs';
const OLD = process.env.OLD_TREE || '/workspace/t2720-logfix/tree';
const NEW = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const GAME = { sid: 'S120', ledgerHash: 'AB12', players: [], treasureXah: 150, mode: 'hookG', huntMs: 600000, extractMs: 30000, requireJoin: false };
async function run(dir, withLog) {
  const E = await import(dir + '/src/engine-hunt.mjs'), K = await import(dir + '/game/hunt-core.mjs'), eng = E.makeHuntEngine({ starmap: sm }), C = K.C;
  const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address), A = ravens[0];
  const evs = [], notes = [], lines = []; const hl = createHuntLog({ log: (...a) => lines.push(a.join(' ')), id: 21 });
  let w = null; const hunt = { game: { ...GAME, players: [A] }, _onEvent: (t, to, s) => { evs.push([t, to, s]); if (withLog) hl.event(120, w && w.h, to, s); }, _onNote: withLog ? (k, f) => { notes.push([k, f]); hl.line(120, k, f); } : undefined, _wall: () => 1800000000000 };
  w = eng.create(hunt); const hashes = []; let seq = 0, tgt = null, lootSent = 0;
  const step = ops => { eng.step(w, ops); hashes.push(w.h.stateHash()); };
  step([[A, { t: '_join', c: 'c1' }]]);
  const room = w.h.room, p = () => room.peers.get(A);
  const jack = [...room.treasures.values()].find(t => t.jackpot), node = room.world.byAddr[jack.address];
  let snap = null;
  for (let i = 0; i < 1400 && room.phase === 'hunt'; i++) {
    const ops = [];
    // learn guard 0 position from the last guard-snap (deterministic, identical in both runs)
    for (let j = evs.length - 1; j >= Math.max(0, evs.length - 12); j--) { const s = evs[j][2]; if (s.startsWith('{"t":"guard-snap"')) { const m = JSON.parse(s); const e = m.list.find(x => x.address === jack.address); if (e && e.guards[0]) snap = e.guards[0]; break; } }
    const P = p(); if (P && i > 0) P.hp = 1000;   // keep the shooter alive (identical mutation in every run)
    if (P && i === 10) { P.x = C.wrap(node.x + 600); P.y = node.y; P.z = node.z; }   // jump next to the jackpot chest so its guards appear in guard-snap
    if (P && snap && i > 30 && i < 1200) {
      // park 40 units from guard 0 and shoot it; volleys EVERY tick (20/s) = twice the 10/s cap
      const dx = C.wdelta(P.x, snap.x), dy = C.wdelta(P.y, snap.y), dz = snap.z - P.z, L = Math.hypot(dx, dy, dz) || 1;
      if (i === 31 || L > 120) { P.x = C.wrap(snap.x - 40 * dx / L); P.y = C.wrap(snap.y - 40 * dy / L); P.z = snap.z - 40 * dz / L; }
      const d2 = Math.hypot(C.wdelta(P.x, snap.x), C.wdelta(P.y, snap.y), snap.z - P.z) || 1, ux = C.wdelta(P.x, snap.x) / d2, uy = C.wdelta(P.y, snap.y) / d2, uz = (snap.z - P.z) / d2;
      P.yaw = Math.atan2(-uy, ux); P.pitch = Math.asin(Math.max(-1, Math.min(1, uz)));
      const a = P.authority; ops.push([A, { t: 'fire', seq: ++seq, dx: ux, dy: uy, dz: uz, volleyIndex: a ? a.volleyIndex : 0, epoch: a ? a.epoch : '', c: 'c1' }]);
      if (i % 40 === 0 && jack.guards > 0) ops.push([A, { t: 'loot', address: jack.address, seq: ++seq, epoch: a ? a.epoch : '', c: 'c1' }]);   // guarded -> lootDenied why=guarded
    }
    if (i === 1250) { jack.coins = Math.max(jack.coins, 5); jack.guards = 0; jack.ghp = []; const P2 = p(); P2.x = C.wrap(node.x + 5000); P2.y = node.y; P2.z = node.z; ops.push([A, { t: 'loot', address: jack.address, seq: ++seq, epoch: P2.authority.epoch, c: 'c1' }]); }   // far
    step(ops);
  }
  return { w, evs, notes, lines, hashes, room };
}
const strip = s => { try { const m = JSON.parse(s); if (m.t === 'lootDenied') for (const k of ['d', 'max', 'sp', 'lp']) delete m[k]; if (m.t === 'phase' || m.t === 'clock') { delete m.endsAt; delete m.serverNow; } if (m.t === 'welcome') { delete m.serverNow; delete m.phaseEndsAt; } return JSON.stringify(m); } catch { return s; } };
const o = await run(OLD, false), a = await run(NEW, false), b = await run(NEW, true);
const cnt = (r, t) => r.evs.filter(e => e[2].startsWith('{"t":"' + t + '"')).length;
ok(cnt(o, 'guard-hp') > 3, 'S0 scenario really hits the jackpot guard (old tree)', 'guard-hp=' + cnt(o, 'guard-hp') + ' guards=' + cnt(o, 'guards') + ' lootDenied=' + cnt(o, 'lootDenied') + ' ticks=' + o.hashes.length);
ok(o.hashes.length === a.hashes.length && o.hashes.every((h, i) => h === a.hashes[i]), `H1 state hash (event digest incl.) identical old vs new on all ${o.hashes.length} ticks (no log wiring)`);
ok(o.hashes.length === b.hashes.length && o.hashes.every((h, i) => h === b.hashes[i]), 'H2 state hash identical old vs new WITH notes + hunt-log wired');
ok(o.evs.length === a.evs.length && o.evs.every((e, i) => e[0] === a.evs[i][0] && e[1] === a.evs[i][1] && strip(a.evs[i][2]) === e[2]), 'H3 feed events: new minus the added view fields == old strings (same order, same recipients)', o.evs.length + ' events');
ok(o.room.endReason === b.room.endReason && o.room.tick === b.room.tick, 'H4 same end tick/reason', o.room.endReason + '@' + o.room.tick);
// ---- new content
const ld = b.evs.filter(e => e[2].startsWith('{"t":"lootDenied"')).map(e => JSON.parse(e[2]));
const far = ld.find(m => m.why === 'far'), gd = ld.find(m => m.why === 'guarded');
ok(!!far && Number.isFinite(far.d) && far.d > far.max && far.max === 1480 && Array.isArray(far.sp) && Array.isArray(far.lp), 'N1 lootDenied far carries d > max=1480, sp, lp', far && JSON.stringify(far).slice(0, 200));
ok(!!gd && Number.isFinite(gd.d) && gd.guards >= 1 && Array.isArray(gd.ghp), 'N2 lootDenied guarded carries d + guards + ghp', gd && JSON.stringify(gd).slice(0, 160));
const ph = b.evs.map(e => e[2]).filter(s => s.startsWith('{"t":"phase"')).map(s => JSON.parse(s)); 
const ck = b.evs.map(e => e[2]).filter(s => s.startsWith('{"t":"clock"')).map(s => JSON.parse(s));
ok(ph.length > 0 && ph.every(m => Number.isFinite(m.endsAt) && m.serverNow === 1800000000000) && ck.length > 0 && ck.every(m => m.endsAt === 1800000000000 + m.leftMs), 'N3 phase + clock events carry absolute endsAt + serverNow (epoch ms)', ph.length + ' phase, ' + ck.length + ' clock; hunt phase endsAt=' + (ph[0] && ph[0].endsAt));
const wl = b.evs.map(e => e[2]).filter(s => s.startsWith('{"t":"welcome"')).map(s => JSON.parse(s));
ok(wl.length > 0 && wl.every(m => m.serverNow === 1800000000000 && Number.isFinite(m.phaseEndsAt) && m.phaseEndsAt === 1800000000000 + m.leftMs), 'N4 welcome (feed copy) carries serverNow + phaseEndsAt', wl.length + ' welcome');
const wv = b.w.h.welcome(b.room.peers.keys().next().value); ok(wv && wv.serverNow > 0 && wv.phaseEndsAt > wv.serverNow - 1 && typeof wv.serverTime === 'number', 'N5 h.welcome() view carries serverNow/phaseEndsAt, core serverTime (tick clock) untouched', 'serverTime=' + (wv && wv.serverTime));
const L = b.lines.join('\n');
ok(/lootDenied a=\S+ why=far chest=\S+ d=\d+ max=1480 sp=\[\d+,\d+,\d+\] lp=\[\d+,\d+,\d+\]/.test(L), 'N6 hunt-log lootDenied why=far d/max/sp/lp', (L.match(/.*lootDenied.*why=far.*/) || [''])[0].slice(0, 220));
ok(/lootDenied a=\S+ why=guarded/.test(L), 'N7 hunt-log lootDenied why=guarded');
ok(/guardHit a=\S+ chest=\S+ i=\d+ jackpot=true hp=\d+ dmg=\d+/.test(L), 'N8 hunt-log guardHit with jackpot=true', (L.match(/.*guardHit.*/) || [''])[0].slice(0, 200));
ok(b.notes.some(([k, f]) => k === 'fire-drop' && f.why === 'rate'), 'N9 fire-drop why=rate noted (20 volleys/s vs 10/s cap)', 'n=' + b.notes.filter(x => x[0] === 'fire-drop').length);
ok(/fire-drop a=\S+ why=rate/.test(L), 'N10 hunt-log fire-drop why=rate line');
const gdr = b.notes.filter(([k]) => k === 'guard-drop');
ok(gdr.length === 0 || gdr.every(([, f]) => ['rate', 'role', 'unknown', 'empty', 'index'].includes(f.why)), 'N11 guard-drop only with a known why', 'drops=' + gdr.length + ' rate=' + gdr.filter(x => x[1].why === 'rate').length);
console.log('INFO notes by kind: ' + JSON.stringify(b.notes.reduce((m, [k]) => (m[k] = (m[k] || 0) + 1, m), {})) + ' guardHit/hp events=' + cnt(b, 'guard-hp') + ' guard-pass=' + b.notes.filter(x => x[0] === 'guard-pass').length);
console.log(`${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
