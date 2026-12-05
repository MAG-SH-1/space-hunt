// node 3d/test-loot-fog.mjs http://localhost:PORT — t839u: стражи клада и всё, что выдаёт клад, — в тумане LOOT_FOG_U=10000.
// Орбиты стражей в 3D, корпуса стражей (не в бою), радар/миникарта (через guardSeen), Tab-цель, строка цели.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright-core');
const base = process.argv[2] || 'http://localhost:8093';
const C = require('./cosmos.js'); const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const errs = [];
const p = await b.newPage({ viewport: { width: 800, height: 480 } });
p.on('pageerror', e => { if (!/Pointer Lock/.test(e)) errs.push('' + e); });   // pointer lock без жеста — артефакт headless
await p.goto(`${base}/3d/?home=${W.ravens[0].address}&start=1&role=hunter`); await p.waitForFunction(() => window.__hunt, null, { timeout: 180000 });
const r = await p.evaluate(() => {
  const H = window.__hunt, { S, C, world, chase } = H, out = {};
  const n = world.treasures.find(t => t.treasure.coins > 0 && t.treasure.guards > 0);
  const put = d => { S.x = C.wrap(n.x + d); S.y = n.y; S.z = n.z; S.pin = { x: S.x, y: S.y, z: S.z }; S.vx = S.vy = S.vz = 0; S.tgtManual = false; S.target = null; };
  // орбиты: читаем через orbiters видимость (holder.children)
  const orbs = () => { const res = [], w = new H.camera.position.constructor(); H.scene.traverse(o => { if (o.userData && o.userData.spin && o.children.length && o.children[0].isSprite && o.visible) { o.getWorldPosition(w); const d = Math.hypot(w.x - S.x, w.z - S.y, w.y - S.z); if (d < H.camera.far) res.push(d); } }); return res; };
  put(15000); H.sim(0.1);
  out.chaseFar = chase.has(n.address);
  out.orbFar = orbs().filter(d => d > 10000).length; out.orbFarN = orbs().filter(d => d > 10000 + 400).length;
  // Tab за туманом
  for (const t of world.treasures) if (t !== n) { const d = Math.hypot(C.wdelta(S.x, t.x), C.wdelta(S.y, t.y), t.z - S.z); if (d <= 10000) { t.treasure.coins = 0; H.lootCaps; } }
  document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true })); out.tabFar = S.target ? S.target.address : null;
  put(8000); H.sim(0.1);
  out.orbNear = orbs().filter(d => d < 8600 && d > 7400).length; out.orbLeak = orbs().filter(d => d > 10400).length;
  document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true })); out.tabNear = S.target === n;
  // корпуса стражей: в прорисовке (≤5000), не в бою → видны; оттащим их за туман вручную → скрыты; в бою → видны
  put(3000); H.sim(0.1); const e = chase.get(n.address); out.spawned = !!e;
  if (e) { out.visNear = e.guards.every(g => g.s.visible);
    for (const g of e.guards) { g.ox -= 12000; } put(3000); H.sim(0.02); const e2 = chase.get(n.address); out.visFogInactive = e2 ? e2.guards.some(g => g.s.visible) : 'gone';
  }
  out.seenActive = H.guardSeen({ active: true, n }, 20000); out.seenRoam = H.guardSeen({ active: false, n: { roam: true } }, 20000);
  out.seenIdle = H.guardSeen({ active: false, n }, 10001); out.seenIdleIn = H.guardSeen({ active: false, n }, 9999); out.fog = H.LOOT_FOG_U;
  out.fn = typeof H.S === 'object';
  return out;
});
console.log(JSON.stringify(r));
ok(r.orbFarN === 0 && r.orbLeak === 0, 'орбиты стражей клада в 3D не видны дальше 10 000 (ни одна)');
ok(r.orbNear > 0, 'орбиты видны ближе 10 000 (8 000)');
ok(r.tabFar === null, 'Tab не берёт клад за туманом');
ok(r.tabNear === true, 'Tab берёт клад в тумане');
ok(r.spawned && r.visNear, 'корпуса стражей видны в прорисовке');
ok(r.visFogInactive === false || r.visFogInactive === 'gone', 'страж не в бою за туманом скрыт');
ok(r.seenActive && r.seenRoam && !r.seenIdle && r.seenIdleIn && r.fog === 10000, 'guardSeen: бой/бродяга — видны всегда; страж клада — только ≤10 000');
ok(!errs.length, 'без ошибок страницы ' + errs.join(' | '));
await b.close(); process.exit(fail ? 1 : 0);
