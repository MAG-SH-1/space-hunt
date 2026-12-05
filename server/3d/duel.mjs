// e2e дуэли: node serve.mjs 8090 &  PW=…/playwright-core node 3d/duel.mjs [http://localhost:8090]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const base = process.argv[2] || 'http://localhost:8090';
const out = new URL('./screens/', import.meta.url).pathname;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(String(e)));
await p.goto(base + '/3d/?start=1&solo=1&role=hunter');
await p.waitForFunction(() => window.__hunt, null, { timeout: 60000 });
const res = {};
res.consts = await p.evaluate(() => { const h = __hunt; return { PLAYER_HP: h.PLAYER_HP, hp: h.S.hp, GUARD_HP: h.GUARD_HP, DMG_OUT: h.DMG_OUT, DMG_IN: h.DMG_IN, R_HIT: h.R_HIT, R_AGGRO: h.R_AGGRO }; });
// телепорт к кладу с наибольшей охраной (≈80 ед.)
res.target = await p.evaluate(() => { const h = __hunt; const n = h.world.treasures.slice().sort((a, b) => b.treasure.guards - a.treasure.guards)[0];
  h.S.x = h.C.wrap(n.x + 80); h.S.y = n.y; h.S.z = n.z; h.S.target = n; h.S.yaw = Math.PI; h.sim(1.5); return { addr: n.address, guards: n.treasure.guards, coins: n.treasure.coins }; });
res.afterAggro = await p.evaluate(() => { const h = __hunt; return { chasing: [...h.chase.values()].map(e => e.guards.length), hp: h.S.hp, gshots: h.gshots.length }; });
await p.evaluate(() => __hunt.sim(0.15));
await p.screenshot({ path: out + '12-duel.png' });
// бой: стреляем, пока охрана жива (в пределах 40 залпов); бессмертие не включаем — считаем урон
res.fight = await p.evaluate(() => { const h = __hunt, n = h.S.target, log = [];
  for (let i = 0; i < 60 && n.treasure.guards > 0 && h.S.started; i++) { h.attack(); h.sim(0.35);
    if (i % 5 === 0) log.push([i, n.treasure.guards, (n.treasure.gs || []).map(g => g.hp).join('/'), h.S.hp, h.S.kills]); }
  return { log, guardsLeft: n.treasure.guards, hp: h.S.hp, kills: h.S.kills, dealt: h.S.dealt, taken: h.S.taken, hits: h.S.hits, lowWarns: h.S.lowWarns, deaths: h.S.deaths, started: h.S.started }; });
await p.screenshot({ path: out + '13-duel-after.png' });
// забор клада без охраны
res.loot = await p.evaluate(() => { const h = __hunt; if (!h.S.started) { h.startSession(); h.sim(0.1); }
  const n = h.world.treasures.find(x => x.treasure.coins > 0 && x.treasure.guards > 0);
  h.S.x = h.C.wrap(n.x + 40); h.S.y = n.y; h.S.z = n.z; h.S.vx = h.S.vy = h.S.vz = 0; h.sim(0.2);
  const t = n.treasure, c0 = t.coins; h.lootNearest(); const blocked = t.coins === c0;
  while (t.gs.length) h.C.hitGuard(t, t.gs[0], 10, 50);   // охрана сбита (имитация)
  h.sim(0.2); h.attack(); h.sim(0.8); const notBySpace = t.coins === c0;
  h.lootNearest(); h.sim(0.1); return { blockedWhileGuarded: blocked, plasmaDoesNotLoot: notBySpace, coinsAfterE: t.coins, cargo: h.S.cargo, balance: h.S.balance, auto: h.S.target && h.S.target.address === n.address }; });
// ЛКМ = плазма
res.lmb = await p.evaluate(() => { const h = __hunt, n0 = h.shots.length; const c = document.getElementById('gl'); c.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 600, clientY: 300, pointerId: 1, bubbles: true })); c.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 600, clientY: 300, pointerId: 1, bubbles: true })); return { shotsBefore: n0, shotsAfter: h.shots.length }; });
// предупреждение 25% и гибель → рестарт
res.low = await p.evaluate(() => { const h = __hunt; if (!h.S.started) { h.startSession(); h.sim(0.1); } h.S.hp = 42; h.damagePlayer(5, null); const a = [h.S.hp, h.S.lowWarned, h.S.lowWarns];
  h.damagePlayer(5, null); const b2 = h.S.lowWarns; h.S.hp = 150; h.sim(0.05); const re = !h.S.lowWarned; h.S.hp = 40; h.damagePlayer(5, null); return { a, noDouble: b2 === a[2], rearmed: re, again: h.S.lowWarns }; });
res.death = await p.evaluate(() => { const h = __hunt; h.S.hp = 5; h.damagePlayer(5, null); h.sim(0.1);
  return { started: h.S.started, hp: h.S.hp, deaths: h.S.deaths, modal: document.getElementById('start').style.display, msg: document.getElementById('homeMsg').textContent, chases: h.chase.size, treasuresGuardsFull: h.world.treasures.every(n => n.treasure.coins <= 0 || n.treasure.guards === n.treasure.guards0), cargo: h.S.cargo, balance: h.S.balance, bankPool: h.C.bankPool(h.bank) }; });
await p.screenshot({ path: out + '14-death-restart.png' });
res.restart = await p.evaluate(() => { const h = __hunt; document.getElementById('startBtn').click(); h.sim(0.2); return { started: h.S.started, hp: h.S.hp }; });
// без цели вдали — выстрел вперёд, урона нет
res.log = await p.evaluate(() => __hunt.S.log.map(l => l.m));
res.errs = errs;
console.log(JSON.stringify(res, null, 1));
await b.close();
