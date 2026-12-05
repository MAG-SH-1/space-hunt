// Скриншоты + e2e-проверка в headless Chrome. Нужен запущенный сервер и playwright-core:
//   node serve.mjs 8090 &   PW=/path/to/node_modules/playwright-core node 3d/shot.mjs [http://localhost:8090]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const base = process.argv[2] || 'http://localhost:8090';
const out = new URL('./screens/', import.meta.url).pathname;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(String(e)));
const res = {};
await p.goto(base + '/3d/');
await p.waitForFunction(() => window.__hunt, null, { timeout: 60000 });
await p.evaluate(() => __hunt.sim(0.3));
await p.screenshot({ path: out + '01-start-pick-home.png' });
res.defaultHome = await p.evaluate(() => __hunt.HOME.address);
await p.click('#mmNew'); await p.click('#roleHunter');   // хаб → Играть → Игрок (t704u: без «Начать»)
await p.evaluate(() => __hunt.sim(0.5));
await p.screenshot({ path: out + '02-home-dock.png' });
res.dockAtHome = await p.evaluate(() => { const d = __hunt.dock; return d && { home: d.isHome, exit: d.canExit }; });
// цель — ближайший клад, автопилот, атака до победы/пробоя
await p.keyboard.press('Tab'); await p.keyboard.press('KeyP');
for (let i = 0; i < 40 && await p.evaluate(() => !!__hunt.S.auto); i++) await p.evaluate(() => __hunt.sim(1, 1 / 30));
await p.evaluate(() => __hunt.sim(0.2));
await p.screenshot({ path: out + '03-treasure-target.png' });
res.chaseOnArrive = await p.evaluate(() => ({ chasing: [...__hunt.chase.values()].map(e => [e.n.address.slice(0, 6), e.active, e.guards.length]), hp: __hunt.S.hp, hits: __hunt.S.hits }));
res.fight = [];
for (let i = 0; i < 6; i++) {
  const r = await p.evaluate(() => { const s = __hunt.S; const c = s.target.treasure.coins; __hunt.attack(); __hunt.sim(0.08); return { c, shots: __hunt.shots.length, volley: !!__hunt.volley }; });
  if (i === 0) await p.screenshot({ path: out + '03b-impulses.png' });
  await p.evaluate(() => __hunt.sim(0.6));
  const after = await p.evaluate(() => { const s = __hunt.S; return [s.target.treasure.coins, s.target.treasure.guards, s.hp, s.balance, s.hits]; });
  res.fight.push([r.c, r.shots, ...after]);
  if (!after[0]) break;
}
await p.evaluate(() => __hunt.sim(0.2));
await p.screenshot({ path: out + '04-after-fight.png' });
// чужой ворон: выхода нет
res.foreign = await p.evaluate(() => { const h = __hunt; const o = h.world.ravens.find(r => r !== h.HOME); h.S.x = o.x + 20; h.S.y = o.y + 20; h.S.z = o.z; h.sim(0.2); const d = h.dock; return d && { addr: d.node.address, exit: d.canExit, home: d.isHome }; });
await p.screenshot({ path: out + '05-foreign-raven-dock.png' });
// Eye: магазин и выход
await p.keyboard.press('KeyO');
for (let i = 0; i < 60 && await p.evaluate(() => !!__hunt.S.auto); i++) await p.evaluate(() => __hunt.sim(1, 1 / 30));
await p.evaluate(() => __hunt.sim(0.2));
res.eye = await p.evaluate(() => { const d = __hunt.dock; return d && { eye: d.isEye, exit: d.canExit }; });
await p.screenshot({ path: out + '06-eye-dock.png' });
res.exited = await p.evaluate(() => __hunt.clickDock('exit'));
await p.screenshot({ path: out + '07-summary.png' });
// ?home= не ворон, ?shopRadius=
await p.goto(base + '/3d/?home=rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb&shopRadius=150&mode=active');
await p.waitForFunction(() => window.__hunt, null, { timeout: 60000 });
res.badHome = await p.evaluate(() => ({ msg: document.getElementById('homeMsg').textContent, modal: document.getElementById('start').style.display, R: __hunt.R_SHOP, mode: __hunt.world.mode, edges: __hunt.world.edges.length }));
await p.goto(base + '/3d/?home=rTESTPLAYERAAAAAAAAAAAAAAAAAA&start=1&solo=1&role=hunter');
await p.waitForFunction(() => window.__hunt, null, { timeout: 60000 });
await p.evaluate(() => { __hunt.S.pitch = -0.35; __hunt.S.z += 120; __hunt.sim(0.3); });
await p.screenshot({ path: out + '08-overview-other-home.png' });
res.otherHome = await p.evaluate(() => ({ home: __hunt.HOME.address, started: __hunt.S.started, dockHome: __hunt.dock && __hunt.dock.isHome }));
await p.goto(base + '/chart/'); await p.waitForTimeout(1500); await p.screenshot({ path: out + '09-chart-2d.png' });
res.errs = errs;
console.log(JSON.stringify(res, null, 1));
await b.close();
