// t1022u e2e: вход с любого нового устройства выбивает все прочие (два браузерных контекста = два устройства).
//   PW=/tmp/pw/node_modules/playwright-core node 3d/test-auth-kick-e2e.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const C = require('./cosmos.js');
const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const raven = W.ravens[3].address;
const port = 8400 + Math.floor(Math.random() * 40);
const cwd = new URL('..', import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), 'kick-'));
let out = '';
const srv = spawn(process.execPath, ['serve.mjs', String(port)], { cwd, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '0', LIVE_TICKETS: '0', LOBBY_MS: '30000', VERIFY_MS: '6000', BANK_FILE: join(tmp, 'bank.json'), AUTH_SESSIONS_FILE: join(tmp, 'auth.json'), MOCK_TICKETS: '1', MOCK_AUTH: '1', MOCK_AUTH_ACCOUNT: raven } });
srv.stdout.on('data', d => out += d); srv.stderr.on('data', d => out += d);
await new Promise(r => setTimeout(r, 1500));
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const dev = async name => { const ctx = await b.newContext({ viewport: { width: 800, height: 480 } }); const p = await ctx.newPage(); p.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) console.log(name, 'pageerror', String(e)); }); return p; };
const signedIn = p => p.waitForFunction(() => window.__hunt && __hunt.AUTH && __hunt.AUTH.sid, null, { timeout: 180000 });
const sidOf = p => p.evaluate(() => __hunt.AUTH && __hunt.AUTH.sid);
// выбитое окно reload'ится с ?revoked=1 на экран входа; mock Xaman подписывает сразу — блокируем опрос SignIn у выбитого (иначе пинг-понг)
const hold = async p => { await p.route('**/api/xaman-auth?uuid=*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"live":true,"status":"pending"}' })); };
const free = p => p.unroute('**/api/xaman-auth?uuid=*');
const kicked = async (p, ms) => { const t = Date.now(); const u = await p.waitForURL(/revoked=1/, { timeout: ms, waitUntil: 'commit' }).then(() => true, () => false); if (!u) return false; const dt = Date.now() - t; const scr = await p.waitForFunction(() => getComputedStyle(document.getElementById('authBox')).display === 'flex' && !localStorage.getItem('hunt.auth'), null, { timeout: 180000 }).then(() => true, () => false); console.log('   kick→reload ' + dt + ' мс, экран входа: ' + scr); return scr; };
try {
  const pc = await dev('pc'); await pc.goto(`http://127.0.0.1:${port}/3d/`, { waitUntil: 'commit' }); await signedIn(pc); const sPc = await sidOf(pc); console.log('pc signed', sPc);
  await hold(pc);
  const tab = await dev('tab'); await tab.goto(`http://127.0.0.1:${port}/3d/`, { waitUntil: 'commit' }); await signedIn(tab); console.log('tab signed');
  let t = Date.now(); ok(await kicked(pc, 8000), `планшет вошёл → ПК на экране входа Xaman (${Date.now() - t} мс)`);
  ok(!(await tab.evaluate(() => location.search.includes('revoked'))), 'планшет остался в игре');
  // ПК входит снова → планшет выбит
  await hold(tab); await free(pc); await pc.reload(); await signedIn(pc); const sPc2 = await sidOf(pc); ok(sPc2 && sPc2 !== sPc, 'ПК: новый SignIn → новый sid');
  t = Date.now(); ok(await kicked(tab, 8000), `ПК вошёл снова → планшет выбит (${Date.now() - t} мс)`);
  // ПК в фоне (hidden): планшет входит → ПК выбит (WS-пуш, не только опрос)
  await pc.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); });
  await hold(pc); await free(tab); await tab.reload(); await signedIn(tab);
  t = Date.now(); ok(await kicked(pc, 8000), `планшет вошёл снова → ПК выбит (${Date.now() - t} мс)`);
  // третье устройство со старым sid ПК — сразу экран входа, планшет цел
  const old = await dev('old'); await hold(old); await old.addInitScript(s => { if (!localStorage.getItem('x')) { localStorage.setItem('x', 1); localStorage.setItem('hunt.auth', JSON.stringify({ address: s.a, hasRaven: true, sid: s.sid, at: Date.now() })); } }, { a: raven, sid: sPc2 });
  await old.goto(`http://127.0.0.1:${port}/3d/`, { waitUntil: 'commit' });
  ok(await old.waitForFunction(() => getComputedStyle(document.getElementById('authBox')).display === 'flex' && !(window.__hunt && __hunt.AUTH), null, { timeout: 30000 }).then(() => true, () => false), 'старый sid → экран входа');
  await tab.waitForTimeout(2500); ok(!(await tab.evaluate(() => location.search.includes('revoked'))), 'планшет не выбит старым sid');
} catch (e) { console.log('ERR', e.message); fail++; }
await b.close(); srv.kill();
console.log(out.split('\n').filter(l => /\[auth\]/.test(l)).join('\n'));
console.log(fail ? `FAIL ${fail}` : 'auth kick e2e OK'); process.exit(fail ? 1 : 0);
