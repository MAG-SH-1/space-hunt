// node 3d/test-menu-music.mjs http://localhost:PORT — t841u: музыка меню «Глубина» стартует сразу.
// A) автоплей разрешён → играет без жеста. B) нужен жест → трек уже декодирован до жеста, после первого клика/клавиши/тапа (не по меню) — сразу.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const base = process.argv[2] || 'http://localhost:8090';
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
async function run(policy, opts, fn) {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [...args, '--autoplay-policy=' + policy] });
  const p = await b.newPage(Object.assign({ viewport: { width: 800, height: 480 } }, opts));
  await p.goto(`${base}/3d/`); await p.waitForFunction(() => window.__hunt && window.Sfx, null, { timeout: 180000 });
  try { await fn(p); } finally { await b.close(); }
}
const st = p => p.evaluate(() => ({ state: window.Sfx.state, m: window.Sfx.menuMusicState }));
const waitPlay = (p, ms) => p.waitForFunction(() => window.Sfx.state === 'running' && window.Sfx.menuMusicState.playing && window.Sfx.menuMusicState.level > 0, null, { timeout: ms }).then(() => true, () => false);
await run('no-user-gesture-required', {}, async p => {
  ok(await waitPlay(p, 15000), 'A: автоплей разрешён — «Глубина» играет без жеста');
  const s = await st(p); ok(s.m.file && /glubina/.test(s.m.file), 'A: файл ' + s.m.file);
});
await run('document-user-activation-required', {}, async p => {
  await p.waitForFunction(() => window.Sfx.menuMusicState.loaded, null, { timeout: 8000 }).catch(() => {});
  const s = await st(p); ok(s.m.loaded && !s.m.playing && s.state !== 'running', `B: до жеста трек декодирован (${s.m.loaded}), молчит (state=${s.state})`);
  await p.mouse.click(5, 470);   // клик в пустое место, не по кнопке меню
  const t0 = Date.now(); ok(await waitPlay(p, 1500), `B: после первого клика играет за ${Date.now() - t0} мс`);
});
await run('document-user-activation-required', {}, async p => {
  await p.waitForTimeout(1500); await p.keyboard.press('Shift');
  ok(await waitPlay(p, 1500), 'C: первая клавиша — играет');
});
await run('document-user-activation-required', { hasTouch: true, isMobile: true }, async p => {
  await p.waitForTimeout(1500); await p.touchscreen.tap(5, 470);
  ok(await waitPlay(p, 1500), 'D: первый тап (touch) — играет');
});
// t843u: ушёл со страницы — тишина, вернулся — играет дальше
const fake = (p, hidden, focus) => p.evaluate(([h, f]) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.hasFocus = () => f;
}, [hidden, focus]);
const waitState = (p, s, ms) => p.waitForFunction(x => window.Sfx.state === x, s, { timeout: ms }).then(() => true, () => false);
await run('no-user-gesture-required', {}, async p => {
  ok(await waitPlay(p, 15000), 'E: играет');
  await fake(p, true, false); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  ok(await waitState(p, 'suspended', 2000), 'E: вкладка скрыта — звук стоп (suspended)');
  await p.waitForTimeout(1200); ok(await p.evaluate(() => window.Sfx.state) === 'suspended', 'E: и не воскресает сам в фоне');
  await fake(p, false, true); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  ok(await waitPlay(p, 2000), 'E: вкладка видна — «Глубина» снова играет');
  await fake(p, false, false); await p.evaluate(() => dispatchEvent(new Event('blur')));
  ok(await waitState(p, 'suspended', 2000), 'F: окно без фокуса (другое приложение) — стоп');
  await fake(p, false, true); await p.evaluate(() => dispatchEvent(new Event('focus')));
  ok(await waitPlay(p, 2000), 'F: фокус вернулся — играет');
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  ok(await waitState(p, 'suspended', 2000), 'G: pagehide (bfcache) — стоп');
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  ok(await waitPlay(p, 2000), 'G: pageshow — играет');
});
await run('document-user-activation-required', {}, async p => {
  await p.mouse.click(5, 470); ok(await waitPlay(p, 3000), 'H: после клика играет');
  await fake(p, true, false); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  ok(await waitState(p, 'suspended', 2000), 'H: скрыта — стоп');
  await fake(p, false, true); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  ok(await waitPlay(p, 2000), 'H: вернулся — играет без нового клика (sticky activation)');
});
console.log(fail ? `FAIL ${fail}` : 'ALL OK'); process.exit(fail ? 1 : 0);
