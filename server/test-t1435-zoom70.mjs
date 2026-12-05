// t1435u: zoom-in to 0.3× default (70% closer), keep max 1.5, same notch/rate; default starts at 1.0;
// clearance push keeps the near plane (0.5) out of every official hull at 0.3 (long hulls get a higher effective min).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const u = p => new URL(p, import.meta.url);
const sha = p => createHash('sha256').update(readFileSync(u(p))).digest('hex');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('OK  ', m); };

const Z = await import(u('./3d/cam-zoom.mjs').href);
ok(Z.CAM_ZOOM_DEFAULT === 1 && Z.CAM_ZOOM_MIN === 0.3 && Z.CAM_ZOOM_MAX === 1.5, 'range: default 1.0, min 0.3 (−70%), max 1.5 (+50%)');
ok(Z.CAM_ZOOM_NOTCH === 0.1 && Z.CAM_ZOOM_RATE === 10, 'same notch 0.1 and smooth rate 10 as t1364/t1430');
ok(Z.CAM_NEAR === 0.5, 'camera near plane remains 0.5 (no z-fighting change at far~60k)');
ok(Z.CAM_PUSH_MAX >= 8, 'push max scale raised so orbit at 0.3 can clear the longest hull');
ok(typeof Z.distToBox === 'function' && Z.distToBox({ x: 0, y: 0, z: 0 }, { x: -1, y: -1, z: -1 }, { x: 1, y: 1, z: 1 }) === 0, 'distToBox is 0 inside the AABB');
ok(Math.abs(Z.distToBox({ x: 0, y: 2, z: 0 }, { x: -1, y: -1, z: -1 }, { x: 1, y: 1, z: 1 }) - 1) < 1e-12, 'distToBox is the axis gap when outside');

let z = 1;
for (let i = 0; i < 3; i++) z = Z.wheelZoom(z, -100);
ok(Math.abs(z - 0.7) < 1e-9, '3 wheel notches toward screen from default = 0.7 (same as t1430)');
z = 1;
for (let i = 0; i < 7; i++) z = Z.wheelZoom(z, -100);
ok(Math.abs(z - 0.3) < 1e-9, '7 wheel notches toward screen from default = 0.3');
for (let i = 0; i < 50; i++) z = Z.wheelZoom(z, -100);
ok(z === 0.3, 'cannot go closer than 0.3');
z = 1;
for (let i = 0; i < 5; i++) z = Z.wheelZoom(z, 100);
ok(Math.abs(z - 1.5) < 1e-9, '5 wheel notches away from default = 1.5 (max unchanged)');
for (let i = 0; i < 50; i++) z = Z.wheelZoom(z, 100);
ok(z === 1.5, 'cannot exceed 1.5');
for (let i = 0; i < 12; i++) z = Z.wheelZoom(z, -100);
ok(Math.abs(z - 0.3) < 1e-9, '12 notches from max 1.5 back to min 0.3');
z = 1; z = Z.wheelZoom(z, -100);
ok(Math.abs(z - 0.9) < 1e-9, 'one notch in from default = 0.9');
z = Z.wheelZoom(1, 100);
ok(Math.abs(z - 1.1) < 1e-9, 'one notch out from default = 1.1');
ok(Z.wheelZoom(1, 3, 1) > 1 && Math.abs(Z.wheelZoom(1, 1e6) - 1.3) < 1e-9 && Z.wheelZoom(1.2, NaN) === 1.2 && Z.wheelZoom(NaN, 0) === 1, 'line/page delta modes; one event ≤ 3 notches; NaN falls back to default 1.0');

{ let c = 1;
  for (let i = 0; i < 400; i++) { c = Z.smoothZoom(c, 0.3, 1 / 60); assert.ok(c >= 0.3 && c <= 1.5); }
  ok(c === 0.3, 'smooth approach converges to 0.3, stays in range');
  c = 1;
  for (let i = 0; i < 200; i++) { c = Z.smoothZoom(c, 1.5, 1 / 60); assert.ok(c >= 0.3 && c <= 1.5); }
  ok(c === 1.5, 'smooth approach still converges to 1.5');
  for (let i = 0; i < 400; i++) c = Z.smoothZoom(c, 0.05, 1 / 60);
  ok(c === 0.3, 'smooth target below 0.3 clamps to 0.3');
  for (let i = 0; i < 200; i++) c = Z.smoothZoom(c, 3, 1 / 60);
  ok(c === 1.5, 'smooth target above 1.5 clamps to 1.5');
}

const mj = readFileSync(u('./3d/main.js'), 'utf8');
ok(mj.includes("from './cam-zoom.mjs?v=t1364-camhit-v1-t1430-zoomin-v1-t1435-zoom70-v1'"), 'import keeps prior tags and appends t1435-zoom70-v1');
ok(mj.includes('CAM_ZOOM_DEFAULT') && mj.includes('let camZoom = CAM_ZOOM_DEFAULT, camZoomT = CAM_ZOOM_DEFAULT;'), 'session starts at default 1.0, not at min 0.3');
ok(mj.includes('const CAM_BACK = 20, CAM_BACK_BOOST = 12;') && mj.includes('const CAM_UP_IDLE = 11, CAM_UP_MOVE = 13, CAM_UP_BOOST = 14, CAM_LOOK = 48;'), 'live camera constants unchanged (zoom 1.0 = old view)');
ok((mj.match(/\(camRel\.x \+ camLag\.x\) \* camZoom/g) || []).length === 2 && mj.includes('f.x * CAM_LOOK * camZoom'), 'camera offset + look still scaled by camZoom');
ok(/addEventListener\('wheel', e => \{\n  if \(e\.ctrlKey[^\n]*\n  if \(!\(e\.target === canvas \|\| canvasLocked\(\)\)\) return;/.test(mj), 'wheel only over 3D canvas (not menus/badges); ctrl/pinch still ignored');
ok(!/localStorage[^\n]*camZoom|camZoom[^\n]*localStorage/.test(mj), 'session-only (no saved setting)');
ok(mj.includes('keepCamOutOfHull') && mj.includes('pushCameraClear') && mj.includes('keepShipInFrame(free);\n  keepCamOutOfHull(free);'), 'clearance push runs after keepShipInFrame');
ok(mj.includes('CAM_NEAR, CAM_CLEAR_PAD, CAM_PUSH_MAX') && mj.includes('_camLook.set(') && mj.includes('origin.x + (look.x - origin.x) * out.scale'), 'push uses raised max scale and rescales the look point with the camera');
ok(mj.includes('new THREE.PerspectiveCamera(65, 1, 0.5,'), 'PerspectiveCamera near plane stays 0.5');

const HB = JSON.parse(readFileSync(u('./hunt-hull-boxes.json'), 'utf8'));
const NAMES = { 0:'Needlefly',1:'Bonewing',2:'Raven Needle',3:'Scarab',4:'Twinfin',5:'Drift Manta',6:'Odin Spike',7:'Amber Beetle',8:'Ghost Trireme',9:'Hook Fang',10:'Crystal Lance',11:'Ring Diver',12:'Ember Wasp',13:'Void Catamaran',14:'Stalker Ray',15:'Iron Chrysalis',16:'Plasma Arrow',17:'Moon Barnacle',18:'Forked Spear',19:'Softshell',20:'Orbit Disc' };
const chrys = HB.boxes['15'] || HB.boxes[15];
ok(chrys && Math.abs(chrys.max[2] - 14.173) < 0.01, 'Iron Chrysalis (id 15) is the longest official hull (~14.17)');
ok(Object.keys(HB.boxes).length === 21, 'all 21 official hull boxes present (base + NFT)');

function cornersWorld(hb) {
  const mn = hb.min, mx = hb.max, out = [];
  for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) {
    out.push({ x: -z, y, z: x });
  }
  return out;
}
function follow(back, up, zoom, lookDrop = 7.5) {
  const p = { x: -back * zoom, y: up * zoom, z: 0 };
  const look = { x: 48 * zoom, y: -lookDrop * zoom, z: 0 };
  const localCam = { x: 0, y: up * zoom, z: back * zoom };
  const origin = { x: 0, y: 0, z: 0 };
  return { p, look, localCam, origin };
}
function orbit(back, up, zoom, pitch, yaw = 0) {
  const op = pitch, oy = yaw;
  const ox = Math.cos(oy) * Math.cos(op), oy2 = Math.sin(-oy) * Math.cos(op), oz = Math.sin(op);
  const p = { x: -ox * back * zoom, y: (-oz * back + up) * zoom, z: -oy2 * back * zoom };
  const look = { x: 0, y: 0, z: 0 };
  const localCam = { x: p.z, y: p.y, z: -p.x };
  return { p, look, localCam, origin: { x: 0, y: 0, z: 0 } };
}
function boxMinMax(hb) { return [{ x: hb.min[0], y: hb.min[1], z: hb.min[2] }, { x: hb.max[0], y: hb.max[1], z: hb.max[2] }]; }
function apply(hb, pose) {
  const [mn, mx] = boxMinMax(hb);
  const c = cornersWorld(hb);
  const out = Z.pushCameraClear(pose.p, pose.look, pose.origin, c, pose.localCam, mn, mx);
  const lookS = Z.scaleLook(pose.look, pose.origin, out.scale);
  const locS = { x: pose.localCam.x * out.scale, y: pose.localCam.y * out.scale, z: pose.localCam.z * out.scale };
  const pos = { x: out.x, y: out.y, z: out.z };
  const need = Z.cameraNeedsClear(pos, lookS, c, locS, mn, mx);
  const dist = Z.distToBox(locS, mn, mx);
  return { scale: out.scale, need, dist, cap: out.scale >= Z.CAM_PUSH_MAX - 1e-9 };
}

{
  const { p, look, localCam, origin } = follow(20, 11, 1);
  const [mn, mx] = boxMinMax(chrys);
  const out = Z.pushCameraClear(p, look, origin, cornersWorld(chrys), localCam, mn, mx);
  ok(out.scale === 1, 'Iron Chrysalis at zoom 1.0 idle follow: no clearance push (default view unchanged)');
}
{
  const { p, look, localCam, origin } = follow(20, 11, 0.7);
  const [mn, mx] = boxMinMax(chrys);
  ok(Z.cameraNeedsClear(p, look, cornersWorld(chrys), localCam, mn, mx), 'Iron Chrysalis at zoom 0.7 idle: still needs a small push (same as t1430)');
  const out = Z.pushCameraClear(p, look, origin, cornersWorld(chrys), localCam, mn, mx);
  ok(out.scale > 1 && out.scale < 1.12, `idle 0.7 Chrysalis push is small (scale=${out.scale.toFixed(4)})`);
}

const idleMins = [];
let allClear = true, anyCap = false, zoom1dirty = false;
for (const id of Object.keys(HB.boxes)) {
  const hb = HB.boxes[id], name = NAMES[id] || id;
  for (const [pname, pose] of [
    ['idle1', follow(20, 11, 1)],
    ['idle03', follow(20, 11, 0.3)],
    ['boost03', follow(12, 14, 0.3, 9)],
    ['orbitUp03', orbit(20, 11, 0.3, 1.35)],
    ['orbitDn03', orbit(20, 11, 0.3, -1.35)],
  ]) {
    const r = apply(hb, pose);
    if (pname === 'idle1' && r.scale !== 1) zoom1dirty = true;
    if (r.need) { allClear = false; console.log('STILL DIRTY', name, pname, r); }
    if (r.cap) { anyCap = true; console.log('HIT CAP', name, pname, r); }
  }
  const r = apply(hb, follow(20, 11, 0.3));
  idleMins.push({ id, name, zEff: +(0.3 * r.scale).toFixed(5), scale: +r.scale.toFixed(5) });
}
ok(!zoom1dirty, 'every official hull at zoom 1.0 idle follow: no clearance push');
ok(allClear && !anyCap, 'every official hull is clear after push at 0.3 (idle/boost/orbit), no scale cap');
idleMins.sort((a, b) => b.zEff - a.zEff);
const long = idleMins.filter(r => r.zEff > 0.3);
ok(long[0].id === '15' || long[0].id === 15, `longest effective idle min is Iron Chrysalis (got ${long[0].name} ${long[0].zEff})`);
ok(long[0].zEff > 0.65 && long[0].zEff < 0.75, `Iron Chrysalis idle effective min ~0.69 (got ${long[0].zEff})`);
const needle = idleMins.find(r => String(r.id) === '0');
ok(needle && needle.zEff === 0.3, 'Needlefly idle follow reaches the full 0.3× zoom');
console.log('effective idle mins (only hulls that cannot sit at 0.3):');
for (const r of long) console.log(`  ${r.id} ${r.name}: ${r.zEff}`);

{
  const zoom = 0.3, back = 20, up = 11, op = 1.35;
  const { p, look, localCam, origin } = orbit(back, up, zoom, op);
  const [mn, mx] = boxMinMax(chrys);
  ok(Z.cameraNeedsClear(p, look, cornersWorld(chrys), localCam, mn, mx), 'orbit pitch +1.35 at 0.3: camera inside / near-clips Iron Chrysalis');
  const out = Z.pushCameraClear(p, look, origin, cornersWorld(chrys), localCam, mn, mx);
  ok(out.scale > 1 && out.scale < Z.CAM_PUSH_MAX, `orbit push succeeds without hitting cap (scale=${out.scale.toFixed(4)})`);
  const r = apply(chrys, { p, look, localCam, origin });
  ok(!r.need && r.dist >= Z.CAM_NEAR + Z.CAM_CLEAR_PAD - 1e-6, 'after orbit push, camera is outside Iron Chrysalis by at least near+pad');
}

const ih = readFileSync(u('./3d/index.html'), 'utf8');
ok(/main\.js\?v=[^"']*t1430-zoomin-v1[^"']*t1435-zoom70-v1/.test(ih) || /main\.js\?v=[^"']*t1435-zoom70-v1/.test(ih), 'index.html main.js cache-bust appends -t1435-zoom70-v1 and keeps prior tags');
ok(!/\/opt\/space-hunt\/index\.html/.test(mj), 'game main.js does not mention the root index');

console.log(`PASS t1435 zoom70: ${n} checks; zoom 0.3–1.5 default 1.0; clearance push; Chrysalis idle min ${long[0].zEff}`);
