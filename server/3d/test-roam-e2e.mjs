import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const C = require('./cosmos.js'); const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const [ra, rb] = W.ravens; const base = process.argv[2] || 'http://localhost:8090';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const errs = []; const wait = ms => new Promise(r => setTimeout(r, ms));
async function open(home) { const p = await b.newPage({ viewport: { width: 800, height: 480 } });
  p.on('pageerror', e => { if (!/Pointer Lock/.test(String(e))) errs.push(home.slice(0, 6) + ': ' + e); });
  await p.goto(`${base}/3d/?home=${home}&start=1&role=hunter`); await p.waitForFunction(() => window.__hunt, null, { timeout: 180000 }); return p; }
const A = await open(ra.address), B = await open(rb.address);
await wait(3000);   // B может перезагрузиться на сид комнаты
await B.waitForFunction(() => window.__hunt && __hunt.net.ok && __hunt.roamNet && __hunt.peers.size === 1, null, { timeout: 60000 }).catch(() => {});
await A.waitForFunction(() => __hunt.net.ok && __hunt.roamNet && __hunt.peers.size === 1, null, { timeout: 30000 }).catch(() => {});
ok(await A.evaluate(() => __hunt.roamNet) && await B.evaluate(() => __hunt.roamNet), 'оба клиента: бродячие с сервера');
await wait(1500);
const pos = p => p.evaluate(() => { __hunt.sim(0.05); return __hunt.roamers.map(o => [o.n.x, o.n.y]); });
const pa = await pos(A), pb = await pos(B);
const md = Math.max(...pa.map((a, i) => Math.hypot(C.wdelta(a[0], pb[i][0]), C.wdelta(a[1], pb[i][1]))));
ok(md < 40, 'позиции бродячих у A и B совпадают (макс. расхождение ' + md.toFixed(1) + ')');
// A подлетает к бродячему #k
const k = await A.evaluate(() => { const o = __hunt.roamers.find(o => !o.deadUntil); return o.k; });
for (let i = 0; i < 12; i++) { await A.evaluate(k => { const n = __hunt.roamers[k].n, S = __hunt.S; Object.assign(S, { x: C2(n.x + 150), y: n.y, z: n.z, vx: 0, vy: 0, vz: 0 }); function C2(v) { return __hunt.C.wrap(v); } __hunt.sendState(true); __hunt.sim(0.05); }, k); await wait(300); }
const st = await A.evaluate(k => { const o = __hunt.roamers[k], e = __hunt.chase.get(o.n.address); return { target: o.target, me: __hunt.net.me, active: !!(e && e.active), safe: __hunt.safe, hp: __hunt.S.hp }; }, k);
ok(st.target === st.me && st.active, 'сервер выбрал A целью, у A страж атакует ' + JSON.stringify(st));
const bt = await B.evaluate(k => __hunt.roamers[k].target, k);
ok(bt === st.me, 'B видит, что страж атакует A');
// t661u: выстрелы бродячего видят ВСЕ — B рядом (в прорисовке, вне агро) рисует те же заряды по A; у A — заряды с уроном
await B.evaluate(k => { const n = __hunt.roamers[k].n; Object.assign(__hunt.S, { x: __hunt.C.wrap(n.x - 1200), y: n.y, z: n.z, vx: 0, vy: 0, vz: 0 }); __hunt.sendState(true); }, k);
const f0A = await A.evaluate(() => ({ f: __hunt.net.roamFires || 0, m: __hunt.net.roamBoltsMine || 0 })), f0B = await B.evaluate(() => ({ f: __hunt.net.roamFires || 0, s: __hunt.net.roamBoltsSeen || 0 }));
let visMax = 0;
for (let i = 0; i < 10; i++) {
  await A.evaluate(k => { const n = __hunt.roamers[k].n, S = __hunt.S; Object.assign(S, { x: __hunt.C.wrap(n.x + 150), y: n.y, z: n.z, vx: 0, vy: 0, vz: 0, hp: Math.max(S.hp, 60) }); __hunt.sendState(true); __hunt.sim(0.1); }, k);
  visMax = Math.max(visMax, await B.evaluate(k => { const n = __hunt.roamers[k].n; Object.assign(__hunt.S, { x: __hunt.C.wrap(n.x - 1200), y: n.y, z: n.z, vx: 0, vy: 0, vz: 0 }); __hunt.sendState(true); __hunt.sim(0.1); return __hunt.gshots.filter(b => b.vis && b.kind === 'roam').length; }, k));
  await wait(300);
}
const f1A = await A.evaluate(() => ({ f: __hunt.net.roamFires || 0, m: __hunt.net.roamBoltsMine || 0 })), f1B = await B.evaluate(() => ({ f: __hunt.net.roamFires || 0, s: __hunt.net.roamBoltsSeen || 0 }));
const dfA = f1A.f - f0A.f, dfB = f1B.f - f0B.f;
ok(dfA > 3 && Math.abs(dfA - dfB) <= Math.max(3, dfA * 0.12), `roam-fire приходит обоим: A ${dfA}, B ${dfB}`);
ok(f1A.m - f0A.m > 0, `у цели A заряды бродячего с уроном (${f1A.m - f0A.m})`);
ok(f1B.s - f0B.s > 0 && visMax > 0, `зритель B видит заряды бродячего по A (${f1B.s - f0B.s} шт., на экране до ${visMax})`);
await B.screenshot({ path: new URL('./screens/roam-net-onlooker.png', import.meta.url).pathname });
// A бьёт: шлём roam-hit напрямую (баллистику проверяет PvP e2e)
for (let i = 0; i < 6; i++) { await A.evaluate(k => { const n = __hunt.roamers[k].n; __hunt.S.x = __hunt.C.wrap(n.x + 100); __hunt.S.y = n.y; __hunt.S.z = n.z; __hunt.sendState(true); __hunt.net.ws.send(JSON.stringify({ t: 'roam-hit', k, dmg: 10 })); }, k); await wait(200); }
await wait(500);
const dA = await A.evaluate(k => ({ dead: !!__hunt.roamers[k].deadUntil, kills: __hunt.S.kills }), k), dB = await B.evaluate(k => !!__hunt.roamers[k].deadUntil, k);
ok(dA.dead && dB && dA.kills >= 1, 'страж сбит — мёртв у A и у B, A засчитан kill ' + JSON.stringify(dA));
// гибель от бродячего — тот же путь, что от стражей клада: died → locked → зритель до следующей сессии (t660u)
await A.evaluate(k => { const n = __hunt.roamers[(k + 1) % 16].n; __hunt.S.hp = 3; __hunt.damagePlayer(5, n); }, k);
await A.waitForFunction(() => __hunt.S.role === 'spectator' && __hunt.S.dead, null, { timeout: 8000 }).catch(() => {});
const dd = await A.evaluate(() => ({ role: __hunt.S.role, dead: __hunt.S.dead, started: __hunt.S.started }));
ok(dd.role === 'spectator' && dd.dead, 'A убит бродячим → зритель, в охоту не вернулся ' + JSON.stringify(dd));
await A.screenshot({ path: new URL('./screens/roam-net-01.png', import.meta.url).pathname });
ok(!errs.length, 'нет ошибок страниц ' + errs.join(' | '));
await b.close(); process.exit(fail ? 1 : 0);
