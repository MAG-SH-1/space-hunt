// node test-t1361-captain-size.mjs — t1361u: капитан убрал увеличенный размер био-корабля (CAPTAIN_SIZE 1.5 → 1).
// Проверяет: CAPTAIN_SIZE = 1, CAPTAIN_HP_MULT = 1; main.js не масштабирует корабль/хитбокс капитана сверх ×1;
// капитан на Needlefly (nftShip=0) и NFT-корпусах — та же модель и та же коробка хитбокса, что у остальных;
// размеры NFT (Needlefly #0, Scarab #3, Iron Chrysalis #15) = hunt-hull-boxes.json (без изменений).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
globalThis.document ??= { createElement: () => { const ctx = new Proxy({}, { get: (t,k)=> k==='createRadialGradient'||k==='createLinearGradient'||k==='createPattern' ? ()=>({addColorStop(){}}) : k==='getImageData'? ()=>({data:new Uint8ClampedArray(4)}) : k==='measureText'?()=>({width:1}) : (typeof k==='string'? (t[k]??(()=>{})) : undefined), set:(t,k,v)=>{t[k]=v;return true;} }); return { width:0, height:0, getContext: () => ctx, style:{} }; } };
const require = createRequire(import.meta.url);
const C = require('./3d/cosmos.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails++; };
const sha = p => createHash('sha256').update(readFileSync(new URL(p, import.meta.url))).digest('hex');

ok(C.CAPTAIN_SIZE === 1, `CAPTAIN_SIZE ${C.CAPTAIN_SIZE} (было 1.5)`);
ok(C.CAPTAIN_HP_MULT === 1, `CAPTAIN_HP_MULT ${C.CAPTAIN_HP_MULT} (t1360u, без изменений)`);
ok(C.isCaptainShip(C.CAPTAIN_SHIP_ADDR) && !C.isCaptainShip('rOther'), 'isCaptainShip жив (только выбор био-модели)');

const main = readFileSync(new URL('./3d/main.js', import.meta.url), 'utf8');
const capSizeUses = main.split('\n').filter(l => /CAPTAIN_SIZE/.test(l));
ok(capSizeUses.length === 1 && /const BIO_SIZE = C\.CAPTAIN_SIZE \?\? 1;/.test(capSizeUses[0]), 'main.js: CAPTAIN_SIZE используется только в BIO_SIZE (без запасного 1.5)');
ok(!/CAPTAIN_SIZE\s*\|\|\s*1\.5/.test(main), 'main.js: нет fallback «|| 1.5»');
const BIO_SIZE = C.CAPTAIN_SIZE ?? 1, BIO_SCALE = 0.75 * BIO_SIZE;
ok(/const BIO_SCALE = 0\.75 \* BIO_SIZE, BIO_FLAME_Z = 7\.3 \* BIO_SIZE;/.test(main) && BIO_SCALE === 0.75, `био: BIO_SCALE ${BIO_SCALE} (было 1.125)`);
ok((main.match(/BIO_SCALE/g) || []).length === 3 && /pivot\.scale\.setScalar\(BIO_SCALE\)/.test(main) && /HB_PAD, BIO_SCALE,/.test(main), 'BIO_SCALE: определение + pivot.scale модели био + отладочный __hunt — нигде к хитбоксу/камере');
ok((main.match(/isCaptainShip\(/g) || []).length === 3 && /LEGACY_BASE && isCaptainShip\(p\.address\)/.test(main) && /isCaptainShip\(HOME\.address\)\) && !nftDef && LEGACY_BASE/.test(main),
  'isCaptainShip в main.js — только выбор био-модели на ?baseShip=legacy (не масштаб, не хитбокс)');
ok(/function hullBox\(root\)/.test(main) && !/function hullBox[^\n]*CAPTAIN/.test(main) && !/function shipBox[^\n]*(CAPTAIN|isCaptain)/.test(main), 'hullBox/shipBox не знают про капитана: коробка = видимые меши');

// био GLB: размер коробки до/после
{ const d = readFileSync(new URL('./3d/models/bio-ship.glb', import.meta.url)), l = d.readUInt32LE(12), j = JSON.parse(d.subarray(20, 20 + l).toString());
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const m of j.meshes) for (const p of m.primitives) { const a = j.accessors[p.attributes.POSITION]; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], a.min[i]); mx[i] = Math.max(mx[i], a.max[i]); } }
  const s = mx.map((v, i) => v - mn[i]), f = k => s.map(v => (v * k).toFixed(2)).join('×');
  ok(Math.abs(s[0] * BIO_SCALE - 13.35) < 0.1, `био-корабль капитана (legacy): было ${f(1.125)} ед., стало ${f(BIO_SCALE)} ед. (L×H×W GLB)`); }

// NFT/база: модель и коробка не зависят от адреса (капитан = остальные), равны hunt-hull-boxes.json
const src = readFileSync(new URL('./3d/nft-ships.js', import.meta.url), 'utf8');
ok(!/captain|CAPTAIN|isCaptain/i.test(src), 'nft-ships.js не содержит капитанского масштаба');
const threeUrl = new URL('./3d/vendor/three.module.js', import.meta.url).href;
const THREE = await import(threeUrl), NFT = await import('data:text/javascript;base64,' + Buffer.from(src.replace("from 'three'", `from '${threeUrl}'`)).toString('base64'));
const HB = JSON.parse(readFileSync(new URL('./hunt-hull-boxes.json', import.meta.url), 'utf8'));
ok(!/captain/i.test(JSON.stringify(HB)), 'hunt-hull-boxes.json без капитанских коробок');
function box(id) {
  const g = NFT.buildNftShip(id || NFT.BASE_ID), root = new THREE.Group(); root.add(g); root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), b = new THREE.Box3(), t = new THREE.Box3(), M = new THREE.Matrix4();
  (function walk(o) { for (const c of o.children) { if (!c.visible || c.userData.fxOnly) continue; if (c.isMesh && !c.isSprite && c.geometry) { if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); t.copy(c.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(inv, c.matrixWorld)); b.union(t); } walk(c); } })(root);
  return { b, name: g.userData.name || id, diag: g.userData.hullDiag };
}
for (const [id, nm] of [[0, 'Needlefly (nftShip=0)'], [3, 'Scarab #3'], [15, 'Iron Chrysalis #15']]) {
  const cap = box(id), oth = box(id), hb = HB.boxes[id], s = cap.b.getSize(new THREE.Vector3());
  const same = cap.b.equals(oth.b), eqJson = [0, 1, 2].every(i => Math.abs(hb.min[i] - cap.b.min.getComponent(i)) < 1e-6 && Math.abs(hb.max[i] - cap.b.max.getComponent(i)) < 1e-6);
  ok(same && eqJson, `${nm}: капитан = остальные ${s.x.toFixed(2)}×${s.y.toFixed(2)}×${s.z.toFixed(2)} (diag ${s.length().toFixed(2)}), = hunt-hull-boxes.json`);
}
ok(sha('./hunt-hull-boxes.json') === '22d978bfe78a93212d0398a0d4563ea4a07d6231bf854a27d5233e61bff1989e', 'hunt-hull-boxes.json не изменён');
ok(sha('./3d/nft-ships.js') === 'd0e4dcfddc4d54c8308f74a89ee6660807cfa3183476d5bd12d1b93141d814b1', 'nft-ships.js не изменён');
ok(sha('./3d/guard-ships.js') === '7f712b70d86c1b6974efcec3604a46d094866e2bf781f56fd10db727d13e38e9', 'guard-ships.js не изменён');
ok(sha('./3d/bank-badge.js') === '9067438eb3b9d7159ba3bae6874ea48a2021c1234f62977700604878e90fc464', 'bank-badge.js не изменён');
const { hullMaxFor } = await import('./hunt-room.mjs');
ok(hullMaxFor(C.CAPTAIN_SHIP_ADDR, 0) === 86 && hullMaxFor('rOther', 0) === 86 && hullMaxFor(C.CAPTAIN_SHIP_ADDR, 3) === hullMaxFor('rOther', 3) && hullMaxFor(C.CAPTAIN_SHIP_ADDR, 15) === hullMaxFor('rOther', 15), 'HP: капитан = остальные (86 / Scarab / Chrysalis)');
console.log(fails ? `FAIL t1361: ${fails}` : 'PASS t1361 captain size = others');
process.exit(fails ? 1 : 0);
