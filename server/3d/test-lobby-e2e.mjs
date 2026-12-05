// e2e допуска (headless Chrome): вход игроком НЕ даёт летать до лобби → проверки → охоты.
//   PW=/path/playwright-core node 3d/test-lobby-e2e.mjs   — сам поднимает serve.mjs (OFFLINE, LIVE_TICKETS=0, SKIP_LOBBY=0, лобби 8 с + проверка 6 с)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const C = require('./cosmos.js');
const port = 8150 + Math.floor(Math.random() * 40);
const srv = spawn(process.execPath, ['serve.mjs', String(port)], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '0', LIVE_TICKETS: '0', LOBBY_MS: '8000', VERIFY_MS: '6000', BANK_FILE: join(mkdtempSync(join(tmpdir(), 'lobby-')), 'bank.json') } });
let out = ''; srv.stdout.on('data', d => out += d); srv.stderr.on('data', d => out += d);
// второй сервер: фальшивая касса Xaman (OFFLINE + MOCK_TICKETS) — окно оплаты должно открыться сразу после выбора «Игрок»
const port2 = port + 50;
const srv2 = spawn(process.execPath, ['serve.mjs', String(port2)], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '0', LIVE_TICKETS: '0', MOCK_TICKETS: '1', LOBBY_MS: '30000', VERIFY_MS: '6000', BANK_FILE: join(mkdtempSync(join(tmpdir(), 'lobby2-')), 'bank.json') } });
srv2.stdout.on('data', d => out += d); srv2.stderr.on('data', d => out += d);
// третий: фальшивый Xaman, первый payload «отклонён» — кнопка «Оплатить снова» и новый QR
const port3 = port + 100;
const srv3 = spawn(process.execPath, ['serve.mjs', String(port3)], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '0', LIVE_TICKETS: '0', MOCK_TICKETS: '1', MOCK_TICKET_CANCEL: '1', LOBBY_MS: '30000', VERIFY_MS: '6000', BANK_FILE: join(mkdtempSync(join(tmpdir(), 'lobby3-')), 'bank.json') } });
srv3.stdout.on('data', d => out += d); srv3.stderr.on('data', d => out += d);
// четвёртый/пятый: фальшивый Xaman «подписывает» ворон W.ravens[3] / аккаунт без ворона (Eye) — личность по оплате
const W0 = C.buildWorld(require('./fixtures/starmap-funding.json'));
const payRaven = W0.ravens[3].address, payStranger = W0.eye.address;
const port4 = port + 150, port5 = port + 200;
const mk = (pt, payer) => spawn(process.execPath, ['serve.mjs', String(pt)], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '0', LIVE_TICKETS: '0', MOCK_TICKETS: '1', MOCK_TICKET_PAYER: payer, LOBBY_MS: '30000', VERIFY_MS: '6000', BANK_FILE: join(mkdtempSync(join(tmpdir(), 'lobby' + pt + '-')), 'bank.json') } });
const srv4 = mk(port4, payRaven), srv5 = mk(port5, payStranger);
for (const x of [srv4, srv5]) { x.stdout.on('data', d => out += d); x.stderr.on('data', d => out += d); }
await new Promise(r => setTimeout(r, 1000));
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const home = W.ravens[0].address;
try {
  const p = await b.newPage({ viewport: { width: 800, height: 480 } });
  p.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push(String(e)); });
  await p.goto(`http://127.0.0.1:${port}/3d/?home=${home}&start=1&role=hunter`);
  await p.waitForFunction(() => window.__hunt && window.__hunt.S.started, null, { timeout: 60000 });
  const s0 = await p.evaluate(() => ({ phase: __hunt.S.phase, role: __hunt.S.role }));
  ok(s0.phase === 'lobby' && s0.role !== 'hunter', `сразу после входа: фаза ${s0.phase}, роль ${s0.role} — не охота`);
  const clk = () => p.evaluate(() => { const e = document.getElementById('sessionClock'); if (!e) return null; const r = e.getBoundingClientRect(); return { d: getComputedStyle(e).display, t: e.textContent, fs: parseFloat(getComputedStyle(e.querySelector('.tm')).fontSize), cx: r.left + r.width / 2, top: r.top, w: innerWidth }; });
  await p.waitForFunction(() => /ДО СТАРТА/.test((document.getElementById('sessionClock') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const c0 = await clk();
  ok(c0 && c0.d === 'flex' && /^ДО СТАРТА\s*\d\d:\d\d$/.test(c0.t), `пилюля-таймер по центру сверху: «${c0 && c0.t}»`);
  ok(c0 && c0.fs >= 18 && Math.abs(c0.cx - c0.w / 2) < 4 && c0.top < 40, `таймер крупный (${c0 && c0.fs}px), по центру (${c0 && c0.cx.toFixed(0)}/${c0 && c0.w / 2}), сверху (${c0 && c0.top.toFixed(0)}px)`);
  await p.waitForTimeout(1300);
  const c1 = await clk();
  ok(c1 && c1.t !== c0.t, `таймер идёт: ${c0 && c0.t} → ${c1 && c1.t}`);
  ok(await p.evaluate(() => getComputedStyle(document.getElementById('ticketBox')).display) === 'none', 'LIVE_TICKETS=0: окно Xaman само не открывается');
  const pos = () => p.evaluate(() => { const S = __hunt.S; return { x: S.x, y: S.y, z: S.z, phase: S.phase, role: S.role, cross: getComputedStyle(document.getElementById('cross')).display }; });
  const a = await pos();
  await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft'); await p.evaluate(() => __hunt.sim(1, 0.05)); await p.keyboard.up('ShiftLeft'); await p.keyboard.up('KeyW');
  const a2 = await pos();
  ok(Math.hypot(a2.x - a.x, a2.y - a.y, a2.z - a.z) < 1 && (a2.phase === 'lobby' || a2.phase === 'verify'), `W+Shift в лобби: корабль в доке (сдвиг ${Math.hypot(a2.x - a.x, a2.y - a.y, a2.z - a.z).toFixed(2)}), фаза ${a2.phase}, роль ${a2.role}`);
  ok(a2.cross === 'none', 'прицела в лобби нет');
  await p.waitForFunction(() => __hunt.S.phase === 'verify', null, { timeout: 15000, polling: 100 });
  const v = await pos();
  await p.keyboard.down('KeyW'); await p.evaluate(() => __hunt.sim(0.3, 0.05)); await p.keyboard.up('KeyW');
  const v2 = await pos();
  ok(/^ДО СТАРТА/.test((await clk()).t), `таймер в проверке: «${(await clk()).t}»`);
  ok(v.phase === 'verify' && Math.hypot(v2.x - v.x, v2.y - v.y) < 1, `проверка: полёта нет (фаза ${v2.phase}, роль ${v2.role})`);
  await p.waitForFunction(() => __hunt.S.phase === 'hunt', null, { timeout: 10000 });
  await p.waitForFunction(() => getComputedStyle(document.getElementById('cross')).display === 'block', null, { timeout: 8000 }).catch(() => {});
  const h = await pos();
  ok(h.role === 'hunter' && h.cross === 'block', `сервер открыл охоту: роль ${h.role}, прицел ${h.cross}`);
  ok(/^ДО КОНЦА\s*\d\d:\d\d$/.test((await clk()).t), `таймер в охоте: «${(await clk()).t}»`);
  await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft'); await p.evaluate(() => __hunt.sim(1, 0.05)); await p.keyboard.up('ShiftLeft'); await p.keyboard.up('KeyW');
  const h2 = await pos();
  ok(Math.hypot(h2.x - h.x, h2.y - h.y, h2.z - h.z) > 20, `в охоте летим (сдвиг ${Math.hypot(h2.x - h.x, h2.y - h.y, h2.z - h.z).toFixed(0)})`);
  await p.close();
  // офлайн-тренировка ?solo=1 — по-прежнему сразу охота без билетов
  const q = await b.newPage({ viewport: { width: 800, height: 480 } });
  q.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push('solo: ' + e); });
  await q.goto(`http://127.0.0.1:${port}/3d/?home=${home}&start=1&role=hunter&solo=1`);
  await q.waitForFunction(() => window.__hunt && window.__hunt.S.started, null, { timeout: 60000 });
  const so = await q.evaluate(() => ({ phase: __hunt.S.phase, role: __hunt.S.role }));
  ok(so.phase === 'hunt' && so.role === 'hunter', `?solo=1: офлайн-охота сразу (${so.phase}/${so.role})`);
  ok(await q.evaluate(() => getComputedStyle(document.getElementById('sessionClock')).display) === 'flex', '?solo=1: таймер охоты виден');
  await q.close();
  // живые билеты (фальшивый Xaman): меню → Новая игра → Игрок → Войти — окно оплаты сразу, без WASD/мыши/pointer lock
  const r = await b.newPage({ viewport: { width: 800, height: 480 } });
  r.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push('pay: ' + e); });
  await r.goto(`http://127.0.0.1:${port2}/3d/?home=${home}`);
  await r.waitForFunction(() => window.__hunt && getComputedStyle(document.getElementById('mainMenu')).display === 'flex', null, { timeout: 60000 });
  await r.waitForFunction(() => getComputedStyle(document.getElementById('sessionClock')).display === 'flex', null, { timeout: 8000 }).catch(() => {});
  { const hc = await r.evaluate(() => ({ d: getComputedStyle(document.getElementById('sessionClock')).display, t: document.getElementById('sessionClock').textContent })); ok(hc.d === 'flex' && /^(СЕКТОР СВОБОДЕН|ДО СТАРТА|ИДЁТ ОХОТА)/.test(hc.t), `в хабе до входа — пилюля сектора: «${hc.t}»`); }
  await r.waitForFunction(() => /оплатить/.test(document.getElementById('startBtn').textContent), null, { timeout: 8000 }).catch(() => {});
  await r.evaluate(() => document.getElementById('mmNew').click());
  await r.evaluate(() => document.getElementById('roleHunter').click());
  await r.evaluate(() => document.getElementById('startBtn').click());
  const box0 = await r.evaluate(() => { const b = document.getElementById('ticketBox'); return { d: getComputedStyle(b).display, st: b.dataset.state, txt: document.getElementById('ticketText').textContent }; });
  ok(box0.d === 'flex', `окно оплаты сразу после «Войти игроком» (${box0.st}: ${box0.txt.slice(0, 40)}…), без единого движения`);
  await r.waitForFunction(() => document.getElementById('ticketBox').dataset.state === 'offer', null, { timeout: 8000 }).catch(() => {});
  const box1 = await r.evaluate(() => ({ st: document.getElementById('ticketBox').dataset.state, qr: getComputedStyle(document.getElementById('ticketQr')).display, web: document.getElementById('ticketWeb').href, deep: document.getElementById('ticketDeep').href }));
  ok(box1.st === 'offer' && box1.qr === 'block' && /xumm\.app\/sign\/mock-/.test(box1.web) && /mock-/.test(box1.deep), `QR и ссылка Xaman пришли без ввода (${box1.web})`);
  const rs = await r.evaluate(() => ({ phase: __hunt.S.phase, role: __hunt.S.role, clock: document.getElementById('sessionClock').textContent }));
  ok(rs.phase === 'lobby' && rs.role !== 'hunter' && /^ДО СТАРТА/.test(rs.clock), `без подписи — лобби, не охотник (${rs.role}), таймер «${rs.clock}»`);
  await r.close();
  // прямой вход ?start=1&role=hunter (как после пересинхронизации вселенной): окно оплаты без движения
  const d = await b.newPage({ viewport: { width: 800, height: 480 } });
  d.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push('direct: ' + e); });
  await d.goto(`http://127.0.0.1:${port2}/3d/?home=${W.ravens[2].address}&start=1&role=hunter`);
  await d.waitForFunction(() => window.__hunt && __hunt.S.started, null, { timeout: 60000 });
  await d.waitForFunction(() => document.getElementById('ticketBox').dataset.state === 'offer', null, { timeout: 8000 }).catch(() => {});
  ok(await d.evaluate(() => getComputedStyle(document.getElementById('ticketBox')).display === 'flex' && document.getElementById('ticketBox').dataset.state === 'offer'), '?start=1&role=hunter: QR оплаты открылся сам');
  await d.close();
  // отклонил в Xaman → «Оплатить снова» → новый QR (mock-2), всё ещё лобби и не охотник
  const x = await b.newPage({ viewport: { width: 800, height: 480 } });
  x.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push('retry: ' + e); });
  await x.goto(`http://127.0.0.1:${port3}/3d/?home=${home}&start=1&role=hunter`);
  await x.waitForFunction(() => window.__hunt && __hunt.S.started, null, { timeout: 60000 });
  await x.waitForFunction(() => document.getElementById('ticketBox').dataset.state === 'cancelled', null, { timeout: 15000 }).catch(() => {});
  const xc = await x.evaluate(() => ({ st: document.getElementById('ticketBox').dataset.state, txt: document.getElementById('ticketText').textContent, btn: getComputedStyle(document.getElementById('ticketRetry')).display }));
  ok(xc.st === 'cancelled' && /Отклонено в Xaman\. Можно оплатить снова, пока идёт лобби\/проверка\./.test(xc.txt) && xc.btn !== 'none', `отказ в Xaman: «${xc.txt}», кнопка ${xc.btn}`);
  await x.evaluate(() => document.getElementById('ticketRetry').click());
  await x.waitForFunction(() => document.getElementById('ticketBox').dataset.state === 'offer' && /mock-2/.test(document.getElementById('ticketWeb').href), null, { timeout: 8000 }).catch(() => {});
  const xo = await x.evaluate(() => ({ st: document.getElementById('ticketBox').dataset.state, web: document.getElementById('ticketWeb').href, qr: getComputedStyle(document.getElementById('ticketQr')).display, btn: getComputedStyle(document.getElementById('ticketRetry')).display, role: __hunt.S.role, phase: __hunt.S.phase }));
  ok(xo.st === 'offer' && /mock-2/.test(xo.web) && xo.qr === 'block' && xo.btn === 'none', `«Оплатить снова» — новый QR (${xo.web})`);
  ok(xo.phase === 'lobby' && xo.role !== 'hunter', `после отказа без оплаты — не охотник (${xo.role})`);
  await x.close();
  // личность по оплате: меню без списка воронов; подписал ворон → он и есть HOME
  const y = await b.newPage({ viewport: { width: 800, height: 480 } });
  y.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push('payer: ' + e); });
  await y.goto(`http://127.0.0.1:${port4}/3d/`);
  await y.waitForFunction(() => window.__hunt && getComputedStyle(document.getElementById('mainMenu')).display === 'flex', null, { timeout: 60000 });
  await y.evaluate(() => document.getElementById('mmNew').click());
  await y.evaluate(() => document.getElementById('roleHunter').click());
  ok(await y.evaluate(() => getComputedStyle(document.getElementById('homeSel')).display === 'none'), 'вход игроком: списка воронов (homeSel) нет');
  await y.evaluate(() => document.getElementById('startBtn').click());
  await y.waitForFunction(() => __hunt.net.ok, null, { timeout: 15000 }).catch(() => {});
  ok(await y.evaluate(() => /^guest:/.test(__hunt.net.me || '')), 'до оплаты сервер держит гостя, не выбранного ворона');
  await y.waitForFunction(pr => __hunt.HOME.address === pr && __hunt.S.role === 'pending', payRaven, { timeout: 15000 }).catch(() => {});
  const ys = await y.evaluate(() => ({ home: __hunt.HOME.address, me: __hunt.net.me, role: __hunt.S.role, box: getComputedStyle(document.getElementById('ticketBox')).display }));
  ok(ys.home === payRaven && ys.me === payRaven && ys.role === 'pending' && ys.box === 'none', `оплатил ворон ${payRaven.slice(0, 8)}… → HOME=${ys.home.slice(0, 8)}…, роль ${ys.role}`);
  await y.close();
  // подписал аккаунт без ворона → отказ, не охотник
  const z = await b.newPage({ viewport: { width: 800, height: 480 } });
  z.on('pageerror', e => { if (!/Pointer Lock|NotSupportedError/.test(String(e))) errs.push('stranger: ' + e); });
  await z.goto(`http://127.0.0.1:${port5}/3d/?start=1&role=hunter`);
  await z.waitForFunction(() => window.__hunt && __hunt.S.started, null, { timeout: 60000 });
  await z.waitForFunction(() => document.getElementById('ticketBox').dataset.state === 'cancelled', null, { timeout: 15000 }).catch(() => {});
  const zs = await z.evaluate(() => ({ txt: document.getElementById('ticketText').textContent, role: __hunt.S.role, me: __hunt.net.me, btn: getComputedStyle(document.getElementById('ticketRetry')).display }));
  ok(/У этого аккаунта нет ворона — вход запрещён/.test(zs.txt) && zs.role !== 'hunter' && zs.role !== 'pending' && /^guest:/.test(zs.me || ''), `не-ворон: «${zs.txt.slice(0, 60)}…», роль ${zs.role}`);
  await z.close();
  // зритель на том же сервере: окно оплаты само не открывается
  const sp = await b.newPage({ viewport: { width: 800, height: 480 } });
  await sp.goto(`http://127.0.0.1:${port2}/3d/?home=${W.ravens[1].address}&start=1&role=spectator`);
  await sp.waitForFunction(() => window.__hunt && __hunt.net.ok, null, { timeout: 60000 });
  await sp.waitForTimeout(1500);
  ok(await sp.evaluate(() => getComputedStyle(document.getElementById('ticketBox')).display) === 'none', 'зритель: окно оплаты не открывается');
  await sp.close();
} catch (e) { ok(false, 'исключение: ' + e.message); }
ok(!errs.length, 'без ошибок страницы' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await b.close(); srv.kill(); srv2.kill(); srv3.kill(); srv4.kill(); srv5.kill();
if (fail) console.log(out.split('\n').filter(l => /hunt/.test(l)).slice(-12).join('\n'));
console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
