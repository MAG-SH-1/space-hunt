// e2e трюм / выгрузка / банк / безопасная зона: node serve.mjs 8090 &  PW=…/playwright-core node 3d/cargo.mjs [http://localhost:8090]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const base = process.argv[2] || 'http://localhost:8090';
const out = new URL('./screens/', import.meta.url).pathname;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(String(e)));
await p.goto(base + '/3d/?start=1&solo=1&role=hunter&bankBooks=2&bankReset=1');
await p.waitForFunction(() => window.__hunt, null, { timeout: 60000 });
const res = await p.evaluate(() => {
  const h = __hunt, S = h.S, C = h.C, W = h.world, r = {}; h.sim(0.2);
  r.consts = { R_SAFE: h.R_SAFE, BANK_BOOKS: h.BANK_BOOKS, treasures: W.treasures.length, stats: C.placementStats(W, W.treasures) };
  r.safeAtSpawn = !!h.safe;
  // 1) клад → трюм
  const n = W.treasures.slice().sort((a, b) => b.treasure.guards - a.treasure.guards)[0], t = n.treasure, c0 = t.coins;
  while (t.gs.length) C.hitGuard(t, t.gs[0], 10, 50);
  S.x = C.wrap(n.x + 40); S.y = n.y; S.z = n.z; S.vx = S.vy = S.vz = 0; h.sim(0.2); h.lootNearest();
  r.loot = { cargo: S.cargo, balance: S.balance, c0, safe: !!h.safe };
  // 2) у Eye — выгрузка
  S.x = W.eye.x + 40; S.y = W.eye.y; S.z = 0; h.sim(0.2); h.lootNearest();
  r.unloadEye = { cargo: S.cargo, balance: S.balance, safe: h.safe && h.safe.isEye };
  // 3) безопасная зона: охрана рядом с зоной не атакует
  const g = W.treasures.find(x => x.treasure.coins > 0 && x.treasure.guards > 0);
  S.x = C.wrap(g.x + 60); S.y = g.y; S.z = g.z; h.sim(1.0); r.openSpace = { chase: [...h.chase.values()].filter(e => e.active).length, safe: !!h.safe };
  const hp0 = S.hp; h.S.x = h.HOME.x + 120; S.y = h.HOME.y; S.z = h.HOME.z;   // «прыжок» домой: погоня обрывается
  h.sim(2.0); r.inSafe = { safe: !!h.safe, activeChase: [...h.chase.values()].filter(e => e.active).length, hpLost: hp0 - S.hp };
  const hpS = S.hp; h.damagePlayer(5, null); r.inSafe.directDmgApplied = hpS - S.hp;   // прямой вызов (без проверки зоны) — для учёта
  // 4) трюм → гибель → банк
  const n2 = W.treasures.find(x => x.treasure.coins > 0 && x.treasure.guards > 0), t2 = n2.treasure; while (t2.gs.length) C.hitGuard(t2, t2.gs[0], 10, 50);
  S.x = C.wrap(n2.x + 30); S.y = n2.y; S.z = n2.z; h.sim(0.1); h.lootNearest(); const cargo = S.cargo, bal = S.balance;
  S.hp = 5; h.damagePlayer(5, null); h.sim(0.1);
  r.death = { cargoBefore: cargo, cargoAfter: S.cargo, balanceKept: S.balance === bal, pool: C.bankPool(h.bank), books: h.bank.books, n2coins: t2.coins, msg: document.getElementById('homeMsg').textContent };
  document.getElementById('startBtn').click(); h.sim(0.1);
  // 5) ещё одна гибель → 2 книги (?bankBooks=2) → выпуск
  const nT = W.treasures.length; S.hp = 5; h.damagePlayer(5, null); h.sim(0.1);
  r.release = { pool: C.bankPool(h.bank), books: h.bank.books, released: h.bank.released, newSites: W.treasures.filter(x => x.treasure.fromBank && x.treasure.coins > 0).map(x => ({ c: x.treasure.coins, g: x.treasure.guards, eye: +C.dist(x, W.eye).toFixed(0) })), treasuresBefore: nT, after: W.treasures.length };
  r.log = S.log.map(l => l.m); r.hud = document.getElementById('hudtxt').innerText;
  return r;
});
res.errs = errs;
await p.evaluate(() => { document.getElementById('startBtn').click(); __hunt.sim(0.3); });
await p.screenshot({ path: out + '15-cargo-safe.png' });
console.log(JSON.stringify(res, null, 1));
await b.close();
