// e2e PvP в двух окнах headless Chrome: PW=/path/playwright-core node 3d/test-pvp-e2e.mjs http://localhost:PORT
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const base = process.argv[2] || 'http://localhost:8090';
const C = require('./cosmos.js'); const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const [ra, rb] = W.ravens, stranger = W.nodes.find(n => n.type === 'protocol');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const errs = [];
async function open(home) {
  const p = await b.newPage({ viewport: { width: 800, height: 480 } });
  p.on('pageerror', e => errs.push(home.slice(0, 6) + ': ' + e)); p.on('console', m => m.type() === 'error' && errs.push(home.slice(0, 6) + ': ' + m.text()));
  await p.goto(`${base}/3d/?home=${home}&start=1&role=hunter`); await p.waitForFunction(() => window.__hunt, null, { timeout: 180000 });
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const A = await open(ra.address), B = await open(rb.address);
await A.waitForFunction(() => __hunt.net.ok && __hunt.peers.size === 1, null, { timeout: 8000 }).catch(() => {});
ok(await A.evaluate(() => __hunt.net.ok && __hunt.peers.size === 1), 'A онлайн и видит B');
await B.waitForFunction(() => window.__hunt && __hunt.net.ok && __hunt.peers.size === 1, null, { timeout: 20000 }).catch(() => {});
ok(await B.evaluate(() => __hunt.net.ok && __hunt.peers.size === 1), 'B онлайн и видит A');
// встреча в открытом космосе: B в 120 ед. перед носом A
const tr = W.treasures[0], P = { x: C.wrap(tr.x + 600), y: tr.y, z: tr.z };
await A.evaluate(P => { const S = __hunt.S; Object.assign(S, { x: P.x, y: P.y, z: P.z, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0 }); }, P);
// камера за кораблём выше на 12 и смотрит на 40 вперёд → луч прицела чуть вниз: (78, 0, −12) через точку нос+40.
// Заряд летит по лучу прицела, попадание — по модели корабля (Box3), поэтому B ставим точно на луч (~120 ед.).
const AL = Math.hypot(78, 12);
await B.evaluate(([P, AL]) => { const S = __hunt.S; Object.assign(S, { x: P.x + 40 + 80 * 78 / AL, y: P.y, z: P.z - 80 * 12 / AL, vx: 0, vy: 0, vz: 0, yaw: Math.PI, pitch: 0 }); }, [P, AL]);
for (let i = 0; i < 8; i++) { await A.evaluate(() => __hunt.sim(0.15)); await B.evaluate(() => __hunt.sim(0.15)); await wait(80); }
if (process.env.DBG) console.log('dbg', await A.evaluate(() => JSON.stringify({ S: [__hunt.S.x, __hunt.S.y, __hunt.S.started], peers: [...__hunt.peers.values()].map(p => [p.alive, p.seen, p.x, p.y, p.tx]) })));
const warn = await A.evaluate(() => { const e = document.getElementById('pvpWarn'); return { vis: e.style.display, cls: e.className, txt: e.textContent }; });
ok(warn.vis === 'block' && /close/.test(warn.cls), '⚠ Ворон рядом у A: ' + warn.txt.replace(/\s+/g, ' ') + ' [' + warn.cls + ']');
ok(/Охотники-вороны онлайн: 2/.test(await A.evaluate(() => document.getElementById('hudtxt').textContent)), 'HUD: онлайн 2');
await A.screenshot({ path: new URL('./screens/pvp-01-near.png', import.meta.url).pathname });
// A стреляет по курсу — B получает урон
const hp0 = await B.evaluate(() => __hunt.S.hp);
for (let k = 0; k < 3; k++) { await A.evaluate(() => { __hunt.attack(); __hunt.sim(0.5); }); await wait(250); await B.evaluate(() => __hunt.sim(0.05)); }
const hp1 = await B.evaluate(() => __hunt.S.hp);
ok(hp1 < hp0, `B ранен плазмой A: ${hp0} → ${hp1}`);
await A.screenshot({ path: new URL('./screens/pvp-02-fire.png', import.meta.url).pathname });
// добить B → гибель и рестарт у B
for (let k = 0; k < 20 && !(await B.evaluate(() => __hunt.S.deaths > 0)); k++) { await A.evaluate(() => { __hunt.attack(); __hunt.sim(0.5); }); await wait(200); await B.evaluate(() => __hunt.sim(0.05)); }
ok(await B.evaluate(() => __hunt.S.deaths === 1 && __hunt.S.dead && __hunt.net.locked), 'B сбит вороном → выбыл до следующей сессии');
await wait(300);
const lockUi = await B.evaluate(() => ({ modal: document.getElementById('start').style.display, btn: document.getElementById('startBtn').style.display, msg: document.getElementById('homeMsg').textContent }));
ok(lockUi.modal === 'flex' && lockUi.btn === 'none' && /следующую сессию/.test(lockUi.msg) && /билет/.test(lockUi.msg), 'B: «Начать» нет, «ждём следующую сессию, нужен новый билет»');
ok(/Корпус уничтожен \(ворон/.test(await B.evaluate(() => __hunt.S.log.map(l => l.m).join('\n'))), 'лог B: убит вороном');
await A.evaluate(() => __hunt.sim(0.2)); await wait(300); await A.evaluate(() => __hunt.sim(0.2));
ok(await A.evaluate(() => document.getElementById('pvpWarn').style.display === 'none'), 'предупреждение A скрыто (B мёртв)');
// клад: охрана сбита у A → синхронно у B; E у A забирает, у B — нету
const T = await A.evaluate(() => { const n = __hunt.world.treasures.find(n => n.treasure && n.treasure.coins > 0 && !n.treasure.fromBank); return { address: n.address, x: n.x, y: n.y, z: n.z, coins: n.treasure.coins }; });
const addr = T.address;
// t661u: HP стражей клада решает сервер — попадание A по стражу видит B (даже зритель), сбитый страж уходит у обоих
await A.evaluate(P => { Object.assign(__hunt.S, { x: P.x, y: P.y, z: P.z + 60, vx: 0, vy: 0, vz: 0 }); __hunt.sendState(true); }, T);
await wait(300);
const g0 = await B.evaluate(a => { const t = __hunt.world.byAddr[a].treasure; return { n: t.guards, hp: __hunt.C.guardList(t).map(g => g.hp) }; }, addr);
await A.evaluate(a => __hunt.net.ws.send(JSON.stringify({ t: 'guard-hit', address: a, i: 0, dmg: 10 })), addr);
await wait(500); await A.evaluate(() => __hunt.sim(0.05)); await B.evaluate(() => __hunt.sim(0.05));
const g1A = await A.evaluate(a => __hunt.world.byAddr[a].treasure.gs.map(g => g.hp), addr), g1B = await B.evaluate(a => __hunt.world.byAddr[a].treasure.gs.map(g => g.hp), addr);
ok(g1B[0] === g0.hp[0] - 10 && JSON.stringify(g1A) === JSON.stringify(g1B), `HP стража общий: B видит попадание A (${g0.hp[0]} → ${g1B[0]}), у A то же`);
for (let k = 0; k < 12 && (await A.evaluate(a => __hunt.world.byAddr[a].treasure.guards, addr)) === g0.n; k++) { await A.evaluate(a => __hunt.net.ws.send(JSON.stringify({ t: 'guard-hit', address: a, i: 0, dmg: 20 })), addr); await wait(250); }
await wait(400);
const g2B = await B.evaluate(a => __hunt.world.byAddr[a].treasure.guards, addr), g2A = await A.evaluate(a => __hunt.world.byAddr[a].treasure.guards, addr);
ok(g2A === g0.n - 1 && g2B === g0.n - 1, `страж сбит сервером — охраны ${g0.n} → A ${g2A} / B ${g2B}`);
await A.evaluate(a => { const n = __hunt.world.byAddr[a]; const t = n.treasure; const gs = __hunt.C.guardList(t); gs.length = 0; t.guards = 0; }, addr);
await A.evaluate(a => { __hunt.net.ws.send(JSON.stringify({ t: 'guard', address: a, guards: 0 })); }, addr);
await wait(300);
ok(await B.evaluate(a => __hunt.world.byAddr[a].treasure.guards === 0, addr), 'B видит, что охрану клада сбили');
await A.evaluate(P => { Object.assign(__hunt.S, { x: P.x, y: P.y, z: P.z + 20, vx: 0, vy: 0, vz: 0 }); __hunt.sim(0.15); __hunt.lootNearest(); }, T);
await wait(400); await A.evaluate(() => __hunt.sim(0.05));
const cargo = await A.evaluate(() => __hunt.S.cargo);
ok(cargo === T.coins, `A взял клад ◉${cargo} через сервер`);
ok(await B.evaluate(a => __hunt.world.byAddr[a].treasure.coins === 0, addr), 'у B клад обнулён (looted)');
// чужак не входит
const X = await open(stranger.address);
await wait(1500);
ok(await X.evaluate(() => !__hunt.net.ok), 'не-ворон: онлайн закрыт (в ?home= его даже не выбрать — pickHome подставит ворона)');
// последний живой (A) гибнет → session-end у всех, остаток кладов — в банк
await A.evaluate(() => __hunt.damagePlayer(9999)); await wait(700);
const endA = await A.evaluate(() => ({ s: document.getElementById('summary').style.display, t: document.getElementById('sumtxt').textContent, over: __hunt.net.sessionOver }));
const endB = await B.evaluate(() => ({ s: document.getElementById('summary').style.display, over: __hunt.net.sessionOver }));
ok(endA.s === 'flex' && endA.over && endB.s === 'flex' && endB.over && /космический банк/.test(endA.t), 'все погибли → «Сессия окончена» у A и B, клады в банк');
await A.screenshot({ path: new URL('./screens/16-session-end.png', import.meta.url).pathname });
ok(errs.filter(e => !/Pointer Lock/.test(e)).length === 0, 'ошибок в консоли нет' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await b.close(); process.exit(fail ? 1 : 0);
