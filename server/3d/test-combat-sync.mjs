// node 3d/test-combat-sync.mjs — t661u: всё боевое синхронно у всех онлайн (комната без сокетов, 3 игрока).
// Бродячие: выстрелы roam-fire всем (одинаковый пакет, каденс ≈ GUARD_FIRE), нет цели / сейф-зона — нет огня.
// Охрана клада: HP стражей у сервера (guard-hit → guard-hp / guards всем), лут под охраной — отказ,
// погоня/выстрелы стражей по одному ворону видят остальные (guard-aggro / guard-fire), PvP и лут — как были.
import { createRequire } from 'node:module';
import { createRoom } from '../hunt-room.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js'), RM = require('./roamers.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const all = (p, t) => p.inbox.filter(m => m.t === t);
const R = createRoom({ loadWorld, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: true });
const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb, rc] = w0.ravens;
const A = peer(), B = peer(), Cc = peer();
await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed }); await R.join(Cc, { address: rc.address, seed });
ok(last(A, 'welcome').roamRules.fireSync === 1 && last(A, 'welcome').rules.guardSync === 1, 'welcome: fireSync + guardSync (клиент знает, что сервер решает огонь и HP)');
const P = a => R.room.peers.get(a), WB = last(B, 'welcome');
const st = (p, pos, hp = 86) => R.handle(p, { t: 'state', ...pos, hp, max: 86, cargo: 0, alive: true });
const notSafe = pos => [ra, rb, rc].every(r => !C.safeFor(R.room.world, pos, r.address, C.SAFE_RADIUS));
let t = Date.now(); R.room.roamAt = t; const tick = ms => { t += ms; return R.roamTick(t); };

// ---------- 1. бродячие: выстрелы видят все ----------
const o = R.room.roamers.find(r => notSafe({ x: r.x + 200, y: r.y, z: r.z }));
const far = { x: C.wrap(o.x + 9000), y: o.y, z: o.z };
st(B, far); st(Cc, { x: C.wrap(o.x - 9000), y: o.y, z: o.z }); st(A, far);
for (let i = 0; i < 8; i++) tick(250);
ok(!all(A, 'roam-fire').length && !all(B, 'roam-fire').length, 'без цели — бродячие не стреляют');
const PA = { x: C.wrap(o.x + 200), y: o.y, z: o.z };
A.inbox.length = B.inbox.length = Cc.inbox.length = 0;
for (let i = 0; i < 40; i++) { st(A, PA); tick(250); }   // 10 с боя
const fa = all(A, 'roam-fire').filter(m => m.k === o.k), fb = all(B, 'roam-fire').filter(m => m.k === o.k), fc = all(Cc, 'roam-fire').filter(m => m.k === o.k);
ok(o.target === ra.address && fa.length > 0, `A под огнём: roam-fire ×${fa.length} за 10 с`);
ok(fb.length === fa.length && fc.length === fa.length, `зрители B и C получили те же выстрелы (${fb.length}/${fc.length})`);
ok(JSON.stringify(fa) === JSON.stringify(fb) && JSON.stringify(fa) === JSON.stringify(fc), 'пакеты roam-fire одинаковы у всех (разброс j, сдвиг in, точки)');
const exp = 10 / RM.FIRE; ok(fa.length >= exp * 0.7 && fa.length <= exp * 1.35 + 1, `каденс как у стража клада: ${fa.length} ≈ ${exp.toFixed(1)} (FIRE ${RM.FIRE} с ±20%)`);
ok(fa.every(m => m.target === ra.address && Array.isArray(m.j) && m.j.length === 3 && m.j.every(v => Math.abs(v) <= RM.SPREAD / 2 + 1e-9) && m.in >= 0 && m.in <= 250), 'цель A, разброс в пределах SPREAD, in в пределах шага');
ok(fa.every(m => Math.hypot(C.wdelta(m.tx, PA.x), C.wdelta(m.ty, PA.y)) < 1 && C.dist(m, PA) < 500), 'в пакете позиция стража и цели (для зрителей, которые ещё не видят ворона)');
ok(R.room.peers.get(ra.address).hp === 86, 'сервер сам урон не наносит (урон — заряд у цели, без двойного урона)');
// сейф-зона: стражи замолкают
const home = R.room.world.byAddr[ra.address]; st(A, { x: home.x, y: home.y, z: home.z }); tick(250);
const n0 = all(B, 'roam-fire').length; for (let i = 0; i < 8; i++) { st(A, { x: home.x, y: home.y, z: home.z }); tick(250); }
ok(all(B, 'roam-fire').length === n0, 'A в безопасной зоне — огня нет');
// гибель цели — огонь прекращается
o.x = PA.x; o.y = PA.y; o.z = PA.z; o.target = null; o.returning = false; st(A, PA); tick(250);
const n1 = all(B, 'roam-fire').length; ok(o.target === ra.address && n1 > n0, 'снова агро — первый выстрел сразу');
R.handle(A, { t: 'died', cargo: 0, roamer: o.k }); tick(250); tick(250);
ok(all(B, 'roam-fire').length === n1 && o.target !== ra.address, 'A убит бродячим — выстрелов по нему больше нет');

// ---------- 2. охрана клада: HP общий ----------
const T = [...R.room.treasures.values()].find(x => x.coins > 0 && x.guards >= 2 && notSafe(R.room.world.byAddr[x.address]));
const node = R.room.world.byAddr[T.address], near = { x: C.wrap(node.x + 30), y: node.y, z: node.z };
st(B, near); st(Cc, { x: C.wrap(node.x - 30), y: node.y, z: node.z });
ok(Array.isArray(WB.treasures.find(x => x.address === T.address).ghp), 'welcome: HP стражей (ghp) в списке кладов');
const g0 = T.guards, hp0 = T.guardHp || C.GUARD_HP;
P(rb.address).hits.tokens = 8; R.handle(B, { t: 'guard-hit', address: T.address, i: 1, dmg: 10 });
const gh = last(Cc, 'guard-hp'), ghB = last(B, 'guard-hp');
ok(gh && ghB && gh.i === 1 && gh.hp === hp0 - 10 && gh.by === rb.address && gh.ghp[1] === hp0 - 10 && gh.ghp[0] === hp0, 'попадание B по стражу №2 — C и сам B видят HP с сервера');
R.handle(Cc, { t: 'loot', address: T.address });
ok(last(Cc, 'lootDenied') && last(Cc, 'lootDenied').why === 'guarded' && T.coins > 0, 'клад под охраной сервер не отдаёт (guarded)');
// добиваем слот 1 вдвоём (B и C) — HP один на всех
let k = 0; while (T.guards === g0 && k++ < 50) { const who = k % 2 ? Cc : B, pp = P(who === B ? rb.address : rc.address); pp.hits.tokens = 8; R.handle(who, { t: 'guard-hit', address: T.address, i: 1, dmg: 10 }); }
const gk = last(B, 'guards');
ok(T.guards === g0 - 1 && gk && gk.ki === 1 && gk.ghp.length === g0 - 1 && last(Cc, 'guards').ki === 1, `двое добили одного стража (${k} попаданий) — guards{ki:1} у всех`);
ok(k === Math.ceil((hp0 - 10) / 10), 'урон обоих суммировался на одном HP (не отдельные копии)');
P(rb.address).hits.tokens = 8; R.handle(B, { t: 'guard-hit', address: T.address, i: 999, dmg: 10 });
ok(last(B, 'guard-miss') && last(B, 'guard-miss').why === 'slot' && Array.isArray(last(B, 'guard-miss').ghp), 'неверный слот — guard-miss с актуальным ghp (ресинк)');
P(rb.address).hits.tokens = 8; R.handle(B, { t: 'guard-hit', address: T.address, i: 0, dmg: 999 });
ok(last(Cc, 'guard-hp').dmg === RM.MAX_HIT_DMG, 'урон по стражу обрезан до ' + RM.MAX_HIT_DMG);
// остальные стражи
k = 0; while (T.guards > 0 && k++ < 400) { P(rb.address).hits.tokens = 8; R.handle(B, { t: 'guard-hit', address: T.address, i: 0, dmg: 20 }); }
ok(T.guards === 0 && last(Cc, 'guards').guards === 0, 'охрана сбита — у всех 0');
const coins = T.coins; R.handle(Cc, { t: 'loot', address: T.address }); R.handle(B, { t: 'loot', address: T.address });
ok(last(B, 'looted') && last(B, 'looted').by === rc.address && last(B, 'looted').coins === coins && last(B, 'lootDenied').why === 'empty', 'клад забрал первый (C) — looted у всех, B отказ empty');
// ---------- 3. погоня и выстрелы стражей клада видят зрители ----------
const T2 = [...R.room.treasures.values()].find(x => x.coins > 0 && x.guards > 0 && x !== T);
const n2 = R.room.world.byAddr[T2.address]; st(B, { x: C.wrap(n2.x + 40), y: n2.y, z: n2.z });
R.handle(B, { t: 'guard-aggro', address: T2.address, on: 1 });
ok(last(Cc, 'guard-aggro') && last(Cc, 'guard-aggro').target === rb.address && last(Cc, 'guard-aggro').on === 1 && !all(B, 'guard-aggro').length, 'guard-aggro B → C видит, за кем гонится охрана');
R.handle(B, { t: 'guard-fire', address: T2.address, i: 0, x: C.wrap(n2.x + 60), y: n2.y, z: n2.z, vx: -260, vy: 0, vz: 0 });
const gf = last(Cc, 'guard-fire'); ok(gf && gf.target === rb.address && gf.vx === -260 && !all(B, 'guard-fire').length, 'guard-fire B → C рисует заряд стража (себе не эхо)');
R.handle(B, { t: 'guard-fire', address: T2.address, i: 0, x: C.wrap(n2.x + 20000), y: n2.y, z: n2.z, vx: -260, vy: 0, vz: 0 });
ok(all(Cc, 'guard-fire').length === 1, 'заряд далеко от ворона — отброшен');
// ---------- 4. PvP — как было: сервер решает, все видят ----------
const pvp = { x: C.wrap(n2.x + 5000), y: C.wrap(n2.y + 5000), z: 0 };
if (notSafe(pvp)) { st(B, pvp); st(Cc, { x: C.wrap(pvp.x + 20), y: pvp.y, z: 0 });
  P(rc.address).hits.tokens = 8; R.handle(Cc, { t: 'hit', target: rb.address, dmg: 10 });
  ok(last(B, 'hurt') && last(B, 'hurt').target === rb.address && last(Cc, 'hurt').hp === last(B, 'hurt').hp, 'PvP: hurt у цели и стрелка одинаковый'); }
console.log(fail ? `\n${fail} FAIL` : '\nвсе OK'); process.exit(fail ? 1 : 0);
