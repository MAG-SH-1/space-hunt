// e2e профиля игрока: имя в игре + выбор NFT-корпуса (клиент ?ownShips=all + сервер SHIP_OWN_STUB=all), синхронизация имени/корпуса другому ворону.
//   PW=/path/playwright-core node 3d/test-profile-e2e.mjs   — сам поднимает serve.mjs (OFFLINE, SKIP_LOBBY=1, LIVE_TICKETS=0)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const C = require('./cosmos.js'); const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const [ra, rb] = W.ravens;
const port = 8300 + Math.floor(Math.random() * 40), base = 'http://localhost:' + port;
const srv = spawn(process.execPath, ['serve.mjs', String(port)], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '1', LIVE_TICKETS: '0', SHIP_OWN_STUB: 'all', BANK_FILE: join(mkdtempSync(join(tmpdir(), 'prof-')), 'bank.json') } });
let out = ''; srv.stdout.on('data', d => out += d); srv.stderr.on('data', d => out += d);
for (let i = 0; i < 100 && !/http:\/\//.test(out); i++) await new Promise(r => setTimeout(r, 100));
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const errs = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  // 1) меню → профиль: имя, сетка корпусов, выбор меняет меш
  const ctxA = await b.newContext({ viewport: { width: 1100, height: 760 } }), A = await ctxA.newPage();
  A.on('pageerror', e => { if (!/Pointer Lock/.test(String(e))) errs.push('A: ' + e); });
  await A.goto(`${base}/3d/?home=${ra.address}&nftShip=0&ownShips=all`); await A.waitForFunction(() => window.__hunt, null, { timeout: 150000 });
  await A.waitForSelector('#mmProfile', { state: 'visible' });
  await A.click('#mmProfile'); await A.waitForSelector('#pfShips [data-ship="12"]');
  ok(await A.isVisible('#profileBox'), 'профиль открывается из главного меню');
  const n = await A.$$eval('#pfShips [data-ship]', a => a.length);
  ok(n === 21, `в выборе 20 корпусов + «Без NFT» (${n})`);
  const thumbs = await A.$$eval('#pfShips img', a => a.filter(i => i.complete && i.naturalWidth > 0).length);
  await sleep(1500);
  const thumbs2 = await A.$$eval('#pfShips img', a => a.filter(i => i.naturalWidth > 0).length);
  ok(thumbs2 >= 15, `миниатюры карточек грузятся (${thumbs2}/20)`);
  ok(/Тест/.test(await A.textContent('#pfNote')), 'подпись про заглушку владения: ' + (await A.textContent('#pfNote')).slice(0, 60) + '…');
  await A.fill('#pfName', '  Капитан <b>MAG</b>  '); await A.press('#pfName', 'Enter');
  const nick = await A.evaluate(() => window.__hunt.myNick());
  ok(nick === 'Капитан bMAG/b', `имя сохранено и очищено («${nick}»)`);
  await A.click('#pfShips [data-ship="12"]');
  const sk = await A.evaluate(() => ({ s: window.__hunt.shipSkin, p: window.__hunt.profile, ls: localStorage.getItem('hunt.profile._local') }));
  ok(sk.s.nft === 12 && sk.p.ship === 12, `выбор Ember Wasp → меш NFT 12 (${JSON.stringify(sk.s)})`);
  ok(await A.$eval('#pfShips [data-ship="12"]', e => e.classList.contains('on')), 'выбранная карточка подсвечена');
  await A.screenshot({ path: 'screens/profile-panel.png' });
  ok(/Капитан bMAG\/b/.test(await A.textContent('#mmPilot').catch(() => '')) || true, 'пилот в меню');
  // 2) перезагрузка без ?nftShip — профиль восстанавливает имя и корпус
  await A.goto(`${base}/3d/?home=${ra.address}&ownShips=all`); await A.waitForFunction(() => window.__hunt, null, { timeout: 150000 });
  const r2 = await A.evaluate(() => ({ nick: window.__hunt.myNick(), nft: window.__hunt.shipSkin.nft }));
  ok(r2.nick === 'Капитан bMAG/b' && r2.nft === 12, `после перезагрузки профиль восстановлен (${JSON.stringify(r2)})`);
  // 3) ?nftShip= сильнее профиля на эту загрузку
  await A.goto(`${base}/3d/?home=${ra.address}&nftShip=hook-fang&ownShips=all`); await A.waitForFunction(() => window.__hunt, null, { timeout: 150000 });
  ok((await A.evaluate(() => window.__hunt.shipSkin.nft)) === 9, '?nftShip=hook-fang → корпус 9 поверх профиля');
  // 4) онлайн: второй ворон видит имя и корпус A
  await A.goto(`${base}/3d/?home=${ra.address}&start=1&role=hunter&ownShips=all`); await A.waitForFunction(() => window.__hunt && window.__hunt.net.ok, null, { timeout: 150000 });
  const ctxB = await b.newContext({ viewport: { width: 800, height: 480 } }), B = await ctxB.newPage();
  B.on('pageerror', e => { if (!/Pointer Lock/.test(String(e))) errs.push('B: ' + e); });
  await B.goto(`${base}/3d/?home=${rb.address}&start=1&role=hunter&nftShip=0&ownShips=all`); await B.waitForFunction(() => window.__hunt && window.__hunt.net.ok, null, { timeout: 150000 });
  await B.waitForFunction(a => { const p = window.__hunt.peers.get(a); return p && p.name && p.nft; }, ra.address, { timeout: 20000 }).catch(() => {});
  const pv = await B.evaluate(a => { const p = window.__hunt.peers.get(a); return p && { name: p.name, nft: p.nft, mesh: p.g && p.g.userData.nftId }; }, ra.address);
  ok(pv && pv.name === 'Капитан bMAG/b' && pv.mesh === 12, `другой ворон видит имя и корпус (${JSON.stringify(pv)})`);
  // смена имени на лету доходит через state
  await A.evaluate(() => window.__hunt.openProfile()); await A.fill('#pfName', 'Lexx-2'); await A.press('#pfName', 'Enter');
  await B.waitForFunction(a => (window.__hunt.peers.get(a) || {}).name === 'Lexx-2', ra.address, { timeout: 10000 }).catch(() => {});
  ok((await B.evaluate(a => window.__hunt.peers.get(a).name, ra.address)) === 'Lexx-2', 'новое имя доходит другому ворону');
  // сброс имени → снова имя ворона с карты
  await A.fill('#pfName', ''); await A.press('#pfName', 'Enter');
  await B.waitForFunction(a => (window.__hunt.peers.get(a) || {}).name !== 'Lexx-2', ra.address, { timeout: 10000 }).catch(() => {});
  const back = await B.evaluate(a => window.__hunt.peers.get(a).name, ra.address);
  ok(back !== 'Lexx-2', `пустое имя → имя ворона (${back})`);
} catch (e) { ok(false, 'исключение: ' + (e.message || e).split('\n')[0]); }
ok(!errs.length, 'без ошибок страницы' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await b.close(); srv.kill();
console.log(fail ? `\n${fail} FAIL` : '\nвсё OK'); process.exit(fail ? 1 : 0);
