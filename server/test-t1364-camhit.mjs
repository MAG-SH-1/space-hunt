// t1364u/t1430u: CPU-only. (1) Wheel view scale: 1.0 = live camera distance, min 0.7 (−30%), max 1.5 (+50%).
// (2) Hit zones ×2 linear for every ship (box ± HB_PAD) and guard sphere; client segHitsShip == server shipSegmentHit.
// Visual sizes untouched: hunt-hull-boxes.json, HULL_DIAG, GUARD_HIT_R/GUARD_DIAG geometry, plasma speeds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url), u = p => new URL(p, import.meta.url);
const sha = p => createHash('sha256').update(readFileSync(u(p))).digest('hex');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('OK  ', m); };
// ---- (1) zoom ----
const Z = await import(u('./3d/cam-zoom.mjs').href);
ok(Z.CAM_ZOOM_MIN === 0.7 && Z.CAM_ZOOM_MAX === 1.5 && Z.CAM_ZOOM_DEFAULT === 1, 'zoom range 0.7…1.5, default 1.0');
let z = 1; for (let i = 0; i < 3; i++) z = Z.wheelZoom(z, -100); ok(Math.abs(z - 0.7) < 1e-9, '3 wheel notches toward screen from default = 0.7');
for (let i = 0; i < 50; i++) z = Z.wheelZoom(z, -100); ok(z === 0.7, 'cannot go closer than 0.7');
z = 1; for (let i = 0; i < 5; i++) z = Z.wheelZoom(z, 100); ok(Math.abs(z - 1.5) < 1e-9, '5 wheel notches away = 1.5 (+50%)');
for (let i = 0; i < 50; i++) z = Z.wheelZoom(z, 100); ok(z === 1.5, 'cannot exceed 1.5');
for (let i = 0; i < 5; i++) z = Z.wheelZoom(z, -100); ok(Math.abs(z - 1) < 1e-9, 'wheel back returns to 1.0 default');
ok(Z.wheelZoom(1, 3, 1) > 1 && Math.abs(Z.wheelZoom(1, 1e6) - 1.3) < 1e-9 && Z.wheelZoom(1.2, NaN) === 1.2 && Z.wheelZoom(NaN, 0) === 1, 'line/page delta modes; one event ≤ 3 notches; NaN ignored');
{ let c = 1; for (let i = 0; i < 200; i++) { c = Z.smoothZoom(c, 1.5, 1 / 60); assert.ok(c >= 1 && c <= 1.5); } ok(c === 1.5, 'smooth approach converges to target, stays in range');
  for (let i = 0; i < 200; i++) c = Z.smoothZoom(c, 0.2, 1 / 60); ok(c === 0.7, 'smooth target below 0.7 clamps to 0.7'); }
const mj = readFileSync(u('./3d/main.js'), 'utf8');
ok(mj.includes('const CAM_BACK = 20, CAM_BACK_BOOST = 12;') && mj.includes('const CAM_UP_IDLE = 11, CAM_UP_MOVE = 13, CAM_UP_BOOST = 14, CAM_LOOK = 48;'), 'live camera constants unchanged (zoom 1.0 = old view)');
ok((mj.match(/\(camRel\.x \+ camLag\.x\) \* camZoom/g) || []).length === 2 && mj.includes('f.x * CAM_LOOK * camZoom') && mj.includes('(f.z * CAM_LOOK - lookDrop) * camZoom'), 'camera offset + look point scaled by camZoom about the ship (frame + keepShipInFrame)');
ok(/addEventListener\('wheel', e => \{\n  if \(e\.ctrlKey[^\n]*\n  if \(!\(e\.target === canvas \|\| canvasLocked\(\)\)\) return;/.test(mj) && mj.includes("from './cam-zoom.mjs?v=t1364-camhit-v1-t1430-zoomin-v1'"), 'wheel only over 3D canvas (not menus/badges), cache-busted import');
ok(!/localStorage[^\n]*camZoom|camZoom[^\n]*localStorage/.test(mj), 'session-only (no saved setting)');
// ---- (2) hit zones ----
globalThis.window = globalThis; const C = require('./3d/cosmos.js');
ok(C.HIT_ZONE_MULT === 2, 'C.HIT_ZONE_MULT = 2 (shared client/server)');
const HB = JSON.parse(readFileSync(u('./hunt-hull-boxes.json'), 'utf8'));
ok(HB.pad === 1.5 && sha('./hunt-hull-boxes.json') === '22d978bfe78a93212d0398a0d4563ea4a07d6231bf854a27d5233e61bff1989e', 'hunt-hull-boxes.json (visual hull boxes) unchanged, pad 1.5');
const { shipSegmentHit } = await import(u('./hunt-authority.mjs').href);
const hc = readFileSync(u('./hunt-combat.mjs'), 'utf8');
ok(hc.includes('const GUARD_HIT_R=14.38;') && hc.includes('const GUARD_HIT_ZONE=GUARD_HIT_R*(C.HIT_ZONE_MULT||1);') && (hc.match(/<=GUARD_HIT_ZONE\)/g) || []).length === 2 && !/<=GUARD_HIT_R\)/.test(hc), 'server guard sphere = 14.38 × 2 = 28.76 (treasure + roaming)');
ok(mj.includes('GUARD_HIT = GUARD_HIT_R * HIT_ZONE') && mj.includes('const HIT_ZONE = (C && C.HIT_ZONE_MULT) || 1;'), 'client guard sphere = GUARD_HIT_R × HIT_ZONE');
ok(mj.includes('const lo = (box.min[k] - pad) * HIT_ZONE, hi = (box.max[k] + pad) * HIT_ZONE') && mj.includes('(root === ship ? GBOLT_HIT : PVP_HIT) * HIT_ZONE') && mj.includes('<= PVP_HIT * HIT_ZONE) return p;'), 'client ship box (± HB_PAD) and fallback radii ×HIT_ZONE');
const gs = readFileSync(u('./3d/guard-ships.js'), 'utf8');
ok(gs.includes('export const GUARD_HIT_R = 14.38;'), 'guard-ships.js geometry constant unchanged (visual size unchanged)');
// client segHitsShip, evaluated from main.js source with THREE
const threeUrl = u('./3d/vendor/three.module.js').href, THREE = await import(threeUrl);
const body = mj.slice(mj.indexOf('function segHitsShip('), mj.indexOf('// ближайшая точка отрезка'));
const mk = new Function('THREE', 'C', 'HIT_ZONE', 'HB_PAD', 'GBOLT_HIT', 'PVP_HIT', 'segDist', 'shipBox', 'ship', 'const _hbQ=new THREE.Quaternion(),_hbA=new THREE.Vector3(),_hbD=new THREE.Vector3();' + body + ';return segHitsShip;');
let rnd = 12345; const R = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
const rows = [];
for (const id of Object.keys(HB.boxes)) {
  const hb = HB.boxes[id], box = new THREE.Box3(new THREE.Vector3(...hb.min), new THREE.Vector3(...hb.max));
  const cli = k => mk(THREE, C, k, 1.5, 6, 12, null, () => box, null);
  const segC = cli(2), segC1 = cli(1);
  let agree = 0, hits2 = 0, hits1 = 0, onlyNew = 0, beyond = 0;
  for (let t = 0; t < 4000; t++) {
    const p = { x: 1000 + R() * 10, y: 2000 + R() * 10, z: R() * 100, yaw: (R() - .5) * 12, pitch: (R() - .5) * 2.8 };
    const root = new THREE.Object3D(); root.position.set(p.x, p.z, p.y);
    const f = { x: Math.cos(p.yaw) * Math.cos(p.pitch), y: Math.sin(-p.yaw) * Math.cos(p.pitch), z: Math.sin(p.pitch) };
    root.lookAt(p.x - f.x, p.z - f.z, p.y - f.y); root.updateMatrixWorld();
    const ext = Math.hypot(...hb.max) + 1.5, rr = ext * (0.3 + R() * 2.6), a = R() * 6.283, e = Math.acos(2 * R() - 1);
    const b = { x: p.x + rr * Math.sin(e) * Math.cos(a), y: p.y + rr * Math.sin(e) * Math.sin(a), z: p.z + rr * Math.cos(e) };
    const L = 0.05 + R() * 3, d = [(R() - .5) * L, (R() - .5) * L, (R() - .5) * L];
    const s = shipSegmentHit(C, b, d[0], d[1], d[2], p, hb, HB.pad), s1 = shipSegmentHit(C, b, d[0], d[1], d[2], p, hb, HB.pad, 1);
    const c = segC(root, b.x, b.y, b.z, d[0], d[1], d[2], p.x, p.y, p.z), c1 = segC1(root, b.x, b.y, b.z, d[0], d[1], d[2], p.x, p.y, p.z);
    if (s === c && s1 === c1) agree++; hits2 += s; hits1 += s1; if (s && !s1) onlyNew++; if (s1 && !s) beyond++;
  }
  assert.ok(agree >= 3996, `hull ${id}: client/server agree ${agree}/4000`); assert.equal(beyond, 0, `hull ${id}: ×2 zone contains ×1 zone`); assert.ok(onlyNew > 0);
  // axis probes: a stationary point at (half+pad)×k along each local axis — inside iff k ≤ 2
  rows.push({ id: +id, before: hb.max.map(v => +(2 * (v + 1.5)).toFixed(2)), after: hb.max.map(v => +(4 * (v + 1.5)).toFixed(2)), agree, hits1, hits2 });
}
ok(rows.length === 21, `21 hulls: client segHitsShip == server shipSegmentHit (×2 and ×1) on 4000 random segments each`);
{ // exact linear doubling on local axes (server)
  for (const id of [0, 7, 15]) { const hb = HB.boxes[id], p = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    const basis = [[0, 1, 0], [0, 0, 1], [-1, 0, 0]];   // yaw 0, pitch 0 rows of shipSegmentHit
    for (let k = 0; k < 3; k++) { const ext = (hb.max[k] + 1.5);
      const at = q => shipSegmentHit(C, { x: basis[k][0] * q, y: basis[k][1] * q, z: basis[k][2] * q }, 0, 0, 0, p, hb, 1.5);
      assert.ok(at(ext * 2 - 1e-6) && !at(ext * 2 + 1e-6) && at(ext * 1.5), `hull ${id} axis ${k}: edge at 2×(half+pad)`); } }
  ok(true, 'axis edges at exactly 2×(half-extent + HB_PAD) — linear ×2, not volume');
}
ok(C.R_HIT === 1200 && C.PVP_HIT === 12, 'fire range R_HIT 1200 (t1381u) and base PVP_HIT 12 unchanged (only multiplied at hit test)');
// plasma speeds untouched
const nf = readFileSync(u('./3d/nft-ships.js'), 'utf8');
ok(mj.includes('const BOLT_SPEED = 600, BOLT_LIFE = R_HIT / BOLT_SPEED,') && mj.includes('const GBOLT_SPEED = 260,') && hc.includes('bs=600*Math.max(.9,Math.min(1.1,1+(s.speed-100)*.003))') && hc.includes('life:C.R_HIT/bs*') && hc.includes('vx:v.x/length*260') && nf.includes('boltSpeedMult: Math.max(0.9, Math.min(1.1, 1 + (s.speed - 100) * 0.003))'), 'plasma speeds unchanged (600 ±10% / guards 260)');
const pick = i => rows.find(r => r.id === i);
console.log('zones (full padded box X×Y×Z) before→after:', JSON.stringify({ needlefly0: pick(0), amberBeetle7: pick(7), ironChrysalis15: pick(15) }));
console.log(`PASS t1364 camhit: ${n} checks; zoom 0.7–1.5 default 1.0; hit zones ×${C.HIT_ZONE_MULT} client=server; guard ${14.38}→${(14.38 * 2).toFixed(2)}`);
