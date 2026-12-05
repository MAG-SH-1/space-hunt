// t875u: смоук взрыва стража. node serve.mjs 8095 &  node 3d/test-guard-boom-t875.mjs [http://localhost:8095] → 3d/screens/t875/boom-*.png
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/tmp/pw/node_modules/playwright-core');
const out = '/workspace/pwa-space-hunt/3d/screens/t875/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto((process.argv[2] || 'http://localhost:8095') + '/3d/?boomSlow=40');
await p.waitForFunction(() => window.__hunt, null, { timeout: 90000 });
await p.addStyleTag({ content: '.modal,#hubBg,#loadScreen{display:none!important}' });
await p.waitForTimeout(1500);
const r = { shots: [] };
await p.evaluate(() => { window.__b = __hunt.boomAhead(380); });
const targets = [0.12, 0.3, 0.55, 0.8];
for (const T of targets) {
  await p.waitForFunction(T => window.__b.t >= T, T, { timeout: 120000, polling: 50 });
  const t = await p.evaluate(() => window.__b.t);
  await p.screenshot({ path: out + `boom-${String(Math.round(T*1000)).padStart(4,'0')}ms.png` }); r.shots.push(+t.toFixed(3));
}
await p.waitForFunction(() => __hunt.booms.length === 0, null, { timeout: 120000 });
r.cleaned = true; r.errs = errs; console.log(JSON.stringify(r)); await b.close();
