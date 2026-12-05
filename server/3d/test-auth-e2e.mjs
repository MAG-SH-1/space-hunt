// e2e входа Xaman (headless Chrome): SignIn → меню; без ворона — «Игрок»/«оплатить билет» погашены.
//   PW=/path/playwright-core node 3d/test-auth-e2e.mjs — сам поднимает serve.mjs (OFFLINE + MOCK_TICKETS + MOCK_AUTH)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const C = require('./cosmos.js');
const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const raven = W.ravens[3].address, eye = W.eye.address;
const base = 8300 + Math.floor(Math.random() * 40);
const cwd = new URL('..', import.meta.url).pathname;
let out = '';
const mk = (pt, env) => { const x = spawn(process.execPath, ['serve.mjs', String(pt)], { cwd, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '0', LIVE_TICKETS: '0', LOBBY_MS: '30000', VERIFY_MS: '6000', BANK_FILE: join(mkdtempSync(join(tmpdir(), 'auth' + pt + '-')), 'bank.json'), ...env } }); x.stdout.on('data', d => out += d); x.stderr.on('data', d => out += d); return x; };
const srv = [
  mk(base, { MOCK_TICKETS: '1', MOCK_AUTH: '1', MOCK_AUTH_ACCOUNT: raven }),
  mk(base + 50, { MOCK_TICKETS: '1', MOCK_AUTH: '1', MOCK_AUTH_ACCOUNT: eye }),
  mk(base + 100, { MOCK_TICKETS: '1', MOCK_AUTH: '1', MOCK_AUTH_REJECT: '1' }),
  mk(base + 150, {}),
];
await new Promise(r => setTimeout(r, 1200));
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
const page = async () => { const p = await b.newPage({ viewport: { width: 800, height: 480 } }); p.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push(String(e)); }); return p; };
const disp = (p, id) => p.evaluate(i => getComputedStyle(document.getElementById(i)).display, id);
try {
  // ворон: окно входа → подпись → меню, HOME = подписант, «Игрок» доступен
  const a = await page();
  await a.goto(`http://127.0.0.1:${base}/3d/`);
  await a.waitForFunction(() => window.__hunt && (getComputedStyle(document.getElementById('authBox')).display === 'flex' || __hunt.AUTH), null, { timeout: 60000 });
  await a.waitForFunction(() => getComputedStyle(document.getElementById('mainMenu')).display === 'flex', null, { timeout: 15000 }).catch(() => {});
  const as = await a.evaluate(() => ({ auth: __hunt.AUTH, home: __hunt.HOME.address, rh: document.getElementById('roleHunter').disabled, raven: document.getElementById('mmRaven').textContent, auth_d: getComputedStyle(document.getElementById('authBox')).display }));
  ok(as.auth && as.auth.address === raven && as.auth.hasRaven === true && as.auth_d === 'none', 'SignIn ворона → AUTH, окно входа закрыто');
  ok(await disp(a, 'mainMenu') === 'flex' && as.home === raven, `после входа — главное меню, HOME = ${raven.slice(0, 8)}… (ворон «${as.raven}»)`);
  ok(!as.rh, 'ворон: «Игрок» доступен');
  await a.close();
  // не-ворон: меню открыто, «Игрок» погашен, причина видна; через ?role=hunter — «оплатить» тоже погашен
  const n = await page();
  await n.goto(`http://127.0.0.1:${base + 50}/3d/?role=hunter`);
  await n.waitForFunction(() => window.__hunt && getComputedStyle(document.getElementById('mainMenu')).display === 'flex', null, { timeout: 60000 });
  await n.waitForFunction(() => __hunt.ticketGated(), null, { timeout: 8000 }).catch(() => {});
  const ns = await n.evaluate(() => ({ auth: __hunt.AUTH, gated: __hunt.ticketGated(), rh: document.getElementById('roleHunter').disabled, cls: document.getElementById('roleHunter').className, note: document.querySelector('#mainMenu .gateNote').textContent, raven: document.getElementById('mmRaven').textContent }));
  ok(ns.auth && ns.auth.hasRaven === false && ns.gated && ns.rh && /gated/.test(ns.cls), 'не-ворон: «Игрок» disabled + .gated (без подсветки)');
  ok(/нет ворона на карте — билет недоступен/.test(ns.note) && /без ворона/.test(ns.raven), `причина: «${ns.note.slice(0, 60)}…», ворон: ${ns.raven}`);
  await n.evaluate(() => document.getElementById('mmNew').click());
  const st = await n.evaluate(() => ({ d: getComputedStyle(document.getElementById('roleBox')).display, s: getComputedStyle(document.getElementById('start')).display, dis: document.getElementById('roleHunter').disabled }));
  ok(st.d === 'flex' && st.s === 'none' && st.dis, '«Играть» → выбор роли (без «Начать»), «Игрок» погашен');
  await n.evaluate(() => document.getElementById('roleSpectator').click());
  ok(await n.evaluate(() => __hunt.S.started && getComputedStyle(document.getElementById('start')).display === 'none'), 'наблюдатель доступен — вход сразу после выбора роли');
  await n.waitForTimeout(2500);
  ok(await disp(n, 'ticketBox') === 'none', 'наблюдатель без ворона: окна оплаты нет');
  await n.close();
  // отказ в Xaman: меню не открывается, есть «Войти снова»
  const r = await page();
  await r.goto(`http://127.0.0.1:${base + 100}/3d/`);
  await r.waitForFunction(() => window.__hunt && getComputedStyle(document.getElementById('authRetry')).display !== 'none', null, { timeout: 60000 }).catch(() => {});
  ok(await disp(r, 'authBox') === 'flex' && await disp(r, 'authRetry') !== 'none' && await disp(r, 'mainMenu') === 'none', 'отказ: окно входа + «Войти снова», меню закрыто');
  await r.close();
  // Xaman выключен (заглушка): сразу меню, без входа
  const o = await page();
  await o.goto(`http://127.0.0.1:${base + 150}/3d/`);
  await o.waitForFunction(() => window.__hunt && getComputedStyle(document.getElementById('mainMenu')).display === 'flex', null, { timeout: 60000 }).catch(() => {});
  ok(await disp(o, 'mainMenu') === 'flex' && await disp(o, 'authBox') === 'none' && !(await o.evaluate(() => __hunt.AUTH)), 'офлайн/заглушка: меню без SignIn');
  await o.close();
} catch (e) { ok(false, 'исключение: ' + e.message); }
ok(!errs.length, 'без ошибок страницы' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await b.close(); for (const x of srv) x.kill();
if (fail) console.log(out.split('\n').filter(l => /auth|hunt/.test(l)).slice(-12).join('\n'));
console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
