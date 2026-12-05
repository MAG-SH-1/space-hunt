// node 3d/test-roamers.mjs — бродячие Wardspike на сервере hunt-room (капитан t659u/t660u):
// 16 на сетке 4×4 общие для всех, снимок 'roamers' всем, агро по ближайшему, попадания/убийство видят все,
// возврат через 90 с, сейф-зона без атаки, гибель от бродячего = выбыл до следующей сессии.
import { createRequire } from 'node:module';
import { createRoom } from '../hunt-room.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js'), RM = require('./roamers.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const R = createRoom({ loadWorld, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: true });
const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb, rc] = w0.ravens;
const A = peer(), B = peer();
await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed });
const wa = last(A, 'welcome'), wb = last(B, 'welcome');
// t916u рычаг 3: ≤4 охотников — сетка 3×3 (9, шаг 16000), больше — 4×4 (16, шаг 12000)
ok(RM.gridFor(0) === 3 && RM.gridFor(4) === 3 && RM.gridFor(5) === 4 && RM.make('x', 4).length === 16 && RM.make('x', 3).length === 9, 'сетка бродячих: ≤4 охотн. → 3×3, больше → 4×4');
const G = RM.gridFor(2), GS = C.L / G;
ok(wa.roamers && wa.roamers.length === G * G && wa.roamRules.count === G * G && wa.roamRules.grid === G && wa.roamRules.step === GS, `welcome: ${G * G} бродячих, сетка ${G}×${G} шаг ${GS}`);
ok(JSON.stringify(wa.roamers) === JSON.stringify(wb.roamers), 'оба игрока получили одинаковых бродячих');
const cells = new Set(R.room.roamers.map(o => Math.floor(o.cx / GS) + ',' + Math.floor(o.cy / GS)));
ok(cells.size === G * G, `по одному в каждой ячейке ${G}×${G}`);
let t = Date.now(); R.room.roamAt = t;
const tick = (ms) => { t += ms; return R.roamTick(t); };
const o0 = R.room.roamers[5], x0 = o0.x;
for (let i = 0; i < 40; i++) tick(250);
ok(o0.x !== x0 && !o0.target, 'без игроков рядом — патрулируют (позиция меняется на сервере)');
const snapA = last(A, 'roamers'), snapB = last(B, 'roamers');
ok(snapA && snapB && JSON.stringify(snapA.list) === JSON.stringify(snapB.list), 'снимок roamers одинаковый у всех');
// A подлетает к бродячему (не в сейф-зоне): агро на A, B тоже видит
const o = R.room.roamers.find(r => !C.safeFor(R.room.world, { x: r.x + 200, y: r.y, z: r.z }, ra.address, C.SAFE_RADIUS) && !C.safeFor(R.room.world, { x: r.x + 200, y: r.y, z: r.z }, rb.address, C.SAFE_RADIUS));
const st = (p, pos, hp = 86) => R.handle(p, { t: 'state', ...pos, hp, max: 86, cargo: 0, alive: true });
const PA = { x: C.wrap(o.x + 200), y: o.y, z: o.z };
st(A, PA); st(B, { x: C.wrap(o.x + 9000), y: o.y, z: o.z });
tick(250);
ok(o.target === ra.address && last(B, 'roam-aggro') && last(B, 'roam-aggro').target === ra.address, 'агро на A, B видит roam-aggro');
for (let i = 0; i < 20; i++) { st(A, PA); tick(250); }
ok(C.dist(o, PA) < 150, `сервер ведёт стража к цели (≈${Math.round(C.dist(o, PA))} ед.)`);
// попадания A: B видит roam-hurt, на 5-м — roam-kill
for (let i = 0; i < 5; i++) { R.room.peers.get(ra.address).hits.tokens = 8; R.handle(A, { t: 'roam-hit', k: o.k, dmg: 10 }); }
ok(last(B, 'roam-hurt') && last(B, 'roam-hurt').by === ra.address, 'B видит попадания A');
ok(last(B, 'roam-kill') && last(B, 'roam-kill').k === o.k && o.deadUntil > 0, 'A сбил — roam-kill у всех');
R.handle(A, { t: 'roam-hit', k: o.k, dmg: 10 });
ok(last(A, 'roam-miss') && last(A, 'roam-miss').why === 'dead', 'по мёртвому — промах');
ok(!R.room.peers.get(ra.address).looted, 'лута нет');
tick(250); ok(last(B, 'roamers').list[o.k][8] === 0, 'в снимке мёртв');
t += RM.RESPAWN_MS; tick(250);
ok(last(B, 'roam-spawn') && last(B, 'roam-spawn').k === o.k && o.hp === 50, 'через 90 с вернулся (roam-spawn всем, HP 50)');
// урон с лимитом и дальностью
R.room.peers.get(ra.address).hits.tokens = 8; R.handle(A, { t: 'roam-hit', k: o.k, dmg: 999 });
ok(o.hp === 50 - RM.MAX_HIT_DMG || last(A, 'roam-miss'), 'урон обрезан до ' + RM.MAX_HIT_DMG);
const far = R.room.roamers[(o.k + 5) % R.room.roamers.length]; R.handle(A, { t: 'roam-hit', k: far.k, dmg: 10 });
ok(last(A, 'roam-miss').why === 'range', 'далеко — roam-miss range');
// сейф-зона: в доке A не цель
const home = R.room.world.byAddr[ra.address]; const near = R.room.roamers[0];
near.x = C.wrap(home.x + 150); near.y = home.y; near.z = home.z; near.target = null; near.returning = false; near.deadUntil = 0;
st(A, { x: home.x, y: home.y, z: home.z });
tick(250); ok(near.target !== ra.address, 'в безопасной зоне не агрится');
// гибель от бродячего = обычная: выбыл до следующей сессии
o.target = rb.address; st(B, { x: C.wrap(o.x + 100), y: o.y, z: o.z }, 5);
R.handle(B, { t: 'died', cargo: 0, roamer: o.k });
ok(last(B, 'locked') && R.room.peers.get(rb.address).sessionDead && o.target !== rb.address, 'B убит бродячим → locked, зритель, страж снял цель');
st(B, { x: C.wrap(o.x + 100), y: o.y, z: o.z }, 86);
ok(!R.room.peers.get(rb.address).alive, 'B не возвращается в охоту');
tick(250); ok(o.target !== rb.address, 'мёртвый B не цель');
console.log(fail ? `\n${fail} FAIL` : '\nвсе OK'); process.exit(fail ? 1 : 0);
