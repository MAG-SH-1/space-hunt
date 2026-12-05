// t1430u: zoom-in to 0.7× default, keep max 1.5, same notch/rate; default starts at 1.0;
// clearance push keeps the near plane (0.5) out of the largest hulls at 0.7.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const u = p => new URL(p, import.meta.url);
const sha = p => createHash('sha256').update(readFileSync(u(p))).digest('hex');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('OK  ', m); };

const Z = await import(u('./3d/cam-zoom.mjs').href);
ok(Z.CAM_ZOOM_DEFAULT === 1 && Z.CAM_ZOOM_MIN === 0.7 && Z.CAM_ZOOM_MAX === 1.5, 'range: default 1.0, min 0.7 (−30%), max 1.5 (+50%)');
ok(Z.CAM_ZOOM_NOTCH === 0.1 && Z.CAM_ZOOM_RATE === 10, 'same notch 0.1 and smooth rate 10 as t1364');
ok(Z.CAM_NEAR === 0.5, 'camera near plane remains 0.5');

let z = 1;
for (let i = 0; i < 3; i++) z = Z.wheelZoom(z, -100);
ok(Math.abs(z - 0.7) < 1e-9, '3 wheel notches toward screen from default = 0.7');
for (let i = 0; i < 50; i++) z = Z.wheelZoom(z, -100);
ok(z === 0.7, 'cannot go closer than 0.7');
z = 1;
for (let i = 0; i < 5; i++) z = Z.wheelZoom(z, 100);
ok(Math.abs(z - 1.5) < 1e-9, '5 wheel notches away from default = 1.5 (max unchanged)');
for (let i = 0; i < 50; i++) z = Z.wheelZoom(z, 100);
ok(z === 1.5, 'cannot exceed 1.5');
for (let i = 0; i < 8; i++) z = Z.wheelZoom(z, -100);
ok(Math.abs(z - 0.7) < 1e-9, '8 notches from max 1.5 back to min 0.7');
z = 1; z = Z.wheelZoom(z, -100);
ok(Math.abs(z - 0.9) < 1e-9, 'one notch in from default = 0.9');
z = Z.wheelZoom(1, 100);
ok(Math.abs(z - 1.1) < 1e-9, 'one notch out from default = 1.1');
ok(Z.wheelZoom(1, 3, 1) > 1 && Math.abs(Z.wheelZoom(1, 1e6) - 1.3) < 1e-9 && Z.wheelZoom(1.2, NaN) === 1.2 && Z.wheelZoom(NaN, 0) === 1, 'line/page delta modes; one event ≤ 3 notches; NaN falls back to default 1.0');

{ let c = 1;
  for (let i = 0; i < 200; i++) { c = Z.smoothZoom(c, 0.7, 1 / 60); assert.ok(c >= 0.7 && c <= 1.5); }
  ok(c === 0.7, 'smooth approach converges to 0.7, stays in range');
  c = 1;
  for (let i = 0; i < 200; i++) { c = Z.smoothZoom(c, 1.5, 1 / 60); assert.ok(c >= 0.7 && c <= 1.5); }
  ok(c === 1.5, 'smooth approach still converges to 1.5');
  for (let i = 0; i < 200; i++) c = Z.smoothZoom(c, 0.2, 1 / 60);
  ok(c === 0.7, 'smooth target below 0.7 clamps to 0.7');
  for (let i = 0; i < 200; i++) c = Z.smoothZoom(c, 3, 1 / 60);
  ok(c === 1.5, 'smooth target above 1.5 clamps to 1.5');
}

const mj = readFileSync(u('./3d/main.js'), 'utf8');
ok(mj.includes("from './cam-zoom.mjs?v=t1364-camhit-v1-t1430-zoomin-v1'"), 'import keeps t1364 tag and appends t1430-zoomin-v1');
ok(mj.includes('CAM_ZOOM_DEFAULT') && mj.includes('let camZoom = CAM_ZOOM_DEFAULT, camZoomT = CAM_ZOOM_DEFAULT;'), 'session starts at default 1.0, not at min 0.7');
ok(mj.includes('const CAM_BACK = 20, CAM_BACK_BOOST = 12;') && mj.includes('const CAM_UP_IDLE = 11, CAM_UP_MOVE = 13, CAM_UP_BOOST = 14, CAM_LOOK = 48;'), 'live camera constants unchanged (zoom 1.0 = old view)');
ok((mj.match(/\(camRel\.x \+ camLag\.x\) \* camZoom/g) || []).length === 2 && mj.includes('f.x * CAM_LOOK * camZoom'), 'camera offset + look still scaled by camZoom');
ok(/addEventListener\('wheel', e => \{\n  if \(e\.ctrlKey[^\n]*\n  if \(!\(e\.target === canvas \|\| canvasLocked\(\)\)\) return;/.test(mj), 'wheel only over 3D canvas (not menus/badges); ctrl/pinch still ignored (existing zoom has no pinch)');
ok(!/localStorage[^\n]*camZoom|camZoom[^\n]*localStorage/.test(mj), 'session-only (no saved setting)');
ok(mj.includes('keepCamOutOfHull') && mj.includes('pushCameraClear') && mj.includes('keepShipInFrame(free);\n  keepCamOutOfHull(free);'), 'clearance push runs after keepShipInFrame');
ok(mj.includes('new THREE.PerspectiveCamera(65, 1, 0.5,'), 'PerspectiveCamera near plane stays 0.5');

// --- clearance vs official hull boxes (same mapping as the follow camera at yaw=0,pitch=0) ---
const HB = JSON.parse(readFileSync(u('./hunt-hull-boxes.json'), 'utf8'));
const chrys = HB.boxes['15'] || HB.boxes[15];
ok(chrys && Math.abs(chrys.max[2] - 14.173) < 0.01, 'Iron Chrysalis (id 15) is the longest official hull (~14.17)');

function cornersWorld(hb) {
  const mn = hb.min, mx = hb.max, out = [];
  for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) {
    out.push({ x: -z, y, z: x }); // ship local → Three at yaw=0,pitch=0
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
function boxMinMax(hb) { return [{ x: hb.min[0], y: hb.min[1], z: hb.min[2] }, { x: hb.max[0], y: hb.max[1], z: hb.max[2] }]; }

{
  const { p, look, localCam, origin } = follow(20, 11, 1);
  const [mn, mx] = boxMinMax(chrys);
  const out = Z.pushCameraClear(p, look, origin, cornersWorld(chrys), localCam, mn, mx);
  ok(out.scale === 1, 'Iron Chrysalis at zoom 1.0 idle follow: no clearance push (default view unchanged)');
}
{
  const { p, look, localCam, origin } = follow(20, 11, 0.7);
  const [mn, mx] = boxMinMax(chrys);
  ok(Z.cameraNeedsClear(p, look, cornersWorld(chrys), localCam, mn, mx), 'Iron Chrysalis at zoom 0.7 idle: would clip near plane without a push');
  const out = Z.pushCameraClear(p, look, origin, cornersWorld(chrys), localCam, mn, mx);
  ok(out.scale > 1 && out.scale < 1.12, `idle 0.7 Chrysalis push is small (scale=${out.scale.toFixed(4)})`);
  ok(!Z.cameraNeedsClear({ x: out.x, y: out.y, z: out.z }, look, cornersWorld(chrys), { x: localCam.x * out.scale, y: localCam.y * out.scale, z: localCam.z * out.scale }, mn, mx), 'after push, near plane is clear of Iron Chrysalis');
  const dist0 = Math.hypot(p.x, p.y, p.z), dist1 = Math.hypot(out.x, out.y, out.z);
  ok(dist1 > dist0 && dist1 < dist0 * 1.12, 'push stays close to 0.7 (does not jump back to default)');
}
{
  // Hook Fang, Odin Spike, Stalker Ray, Needlefly: 0.7 idle follow already clear
  let all = true;
  for (const id of ['0', '6', '9', '14']) {
    const hb = HB.boxes[id], { p, look, localCam, origin } = follow(20, 11, 0.7);
    const [mn, mx] = boxMinMax(hb);
    const out = Z.pushCameraClear(p, look, origin, cornersWorld(hb), localCam, mn, mx);
    if (out.scale !== 1) all = false;
  }
  ok(all, 'Needlefly / Odin Spike / Hook Fang / Stalker Ray at 0.7 idle follow: no push needed');
}
{
  // extreme orbit can put the camera inside Chrysalis at 0.7 — push must get it out
  const zoom = 0.7, back = 20, up = 11, op = 1.35;
  const ox = Math.cos(0) * Math.cos(op), oy2 = 0, oz = Math.sin(op);
  const p = { x: -ox * back * zoom, y: (-oz * back + up) * zoom, z: -oy2 * back * zoom };
  const look = { x: 0, y: 0, z: 0 };
  const localCam = { x: p.z, y: p.y, z: -p.x };
  const [mn, mx] = boxMinMax(chrys);
  ok(Z.cameraNeedsClear(p, look, cornersWorld(chrys), localCam, mn, mx), 'orbit pitch +1.35 at 0.7: camera inside / near-clips Iron Chrysalis');
  const out = Z.pushCameraClear(p, look, { x: 0, y: 0, z: 0 }, cornersWorld(chrys), localCam, mn, mx);
  ok(out.scale > 1 && out.scale <= 3, `orbit push succeeds (scale=${out.scale.toFixed(4)})`);
  ok(!Z.cameraNeedsClear({ x: out.x, y: out.y, z: out.z }, look, cornersWorld(chrys), { x: localCam.x * out.scale, y: localCam.y * out.scale, z: localCam.z * out.scale }, mn, mx), 'after orbit push, camera is outside Iron Chrysalis and near plane is clear');
}

const ih = readFileSync(u('./3d/index.html'), 'utf8');
ok(/main\.js\?v=[^"']*t1364-camhit-v1[^"']*t1430-zoomin-v1/.test(ih), 'index.html main.js cache-bust appends -t1430-zoomin-v1 and keeps prior tags');
ok(!/\/opt\/space-hunt\/index\.html/.test(mj), 'game main.js does not mention the root index');

console.log(`PASS t1430 zoomin: ${n} checks; zoom 0.7–1.5 default 1.0; clearance push on Chrysalis`);
