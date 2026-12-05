// Стражи клада: процедурный 3D-корпус «Wardspike» (эскиз A, капитан 2026-10-31) — агрессивный био-мех страж.
// t1405u: палитра C — графитовый панцирь с бело-золотыми трещинами, золотые глаза-сенсоры,
// короткие боковые плавники, сегментированное сопло с золотым свечением. Корпус запаян (sewHoles) — сквозных дыр нет.
// Статы НЕ здесь: GUARD_HP 50 · DMG_GUARD 5 · GUARD_SPEED 42 — в main.js / cosmos.js.
// Помощники (Kit, hull, blade, sewHoles, текстуры) — копия из nft-ships.js (тот файл не трогаем: его правит работа по Needlefly).
// buildWardspike() → THREE.Group, нос +Z (под Object3D.lookAt), длина GUARD_LEN. guardMesh() — дешёвый клон шаблона (общие геометрии/материалы).
import * as THREE from 'three';
import { shotMaterial, shotTexture } from './nft-ships.js';

const TAU = Math.PI * 2, V2 = (x, y) => new THREE.Vector2(x, y), V3 = a => new THREE.Vector3(a[0], a[1], a[2]);
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// Отражения: без envMap металл в космосе выглядит чёрным. Своя маленькая «студийная» панорама (canvas, equirect) —
// three сам прогоняет её через PMREM. Действует только на материалы NFT-корпусов (scene.environment не трогаем).
let envT;
function envTex() {
  if (envT !== undefined) return envT;
  if (typeof document === 'undefined') return (envT = null);
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#c8d6f0'); sky.addColorStop(0.35, '#5a6a8c'); sky.addColorStop(0.5, '#2a3350'); sky.addColorStop(0.62, '#121828'); sky.addColorStop(1, '#05070d');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
  const box = (x, y, w, h, a, col = '255,255,255') => { const gr = g.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) / 1.4);
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - w, y - h, w * 3, h * 3); };
  box(60, 30, 90, 40, 1); box(300, 50, 120, 30, 0.8); box(420, 120, 60, 24, 0.5, '140,170,255'); box(190, 150, 80, 20, 0.35, '255,190,140');
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return (envT = t);
}
const withEnv = o => Object.assign({ envMap: envTex(), envMapIntensity: 0.9 }, o);
const std = (color, o) => new THREE.MeshStandardMaterial(withEnv(Object.assign({ color, metalness: 0.5, roughness: 0.45 }, o)));
const phys = (color, o) => new THREE.MeshPhysicalMaterial(withEnv(Object.assign({ color, metalness: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.2 }, o)));
const glowM = (color, i = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, metalness: 0.1, roughness: 0.4 });
const glassM = (color, o) => phys(color, Object.assign({ metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.7, emissive: color, emissiveIntensity: 0.25 }, o));
const membraneM = (color, opacity = 0.5, ei = 0.55) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: ei, metalness: 0.1, roughness: 0.35, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
const YUP = new THREE.Vector3(0, 1, 0);

class Kit {
  constructor(root, rec) { this.root = root; this.rec = rec || { engines: [] }; }
  group(p, r) { const g = new THREE.Group(); if (p) g.position.set(...p); if (r) g.rotation.set(...r); this.root.add(g); return new Kit(g, this.rec); }
  add(geo, mat, p, r, s) {
    const m = new THREE.Mesh(geo, mat); if (p) m.position.set(...p); if (r) m.rotation.set(...r);
    if (s != null) typeof s === 'number' ? m.scale.setScalar(s) : m.scale.set(...s);
    m.frustumCulled = false; this.root.add(m); return m;
  }
  // тело вращения вдоль Z: prof = [[радиус, z], …] от носа (−z) к корме (+z). o: seg, sx, sy, p, r, phi0, phi
  lathe(prof, mat, o = {}) {
    const g = new THREE.LatheGeometry(prof.map(([r, z]) => V2(Math.max(1e-4, r), z)), o.seg || 24, o.phi0 || 0, o.phi || TAU);
    g.rotateX(Math.PI / 2); g.scale(o.sx || 1, o.sy || 1, 1); const m = this.add(g, mat, o.p, o.r, o.s); if (o.sew && !(o.phi < TAU)) m.userData.sew = o.sew; return m;
  }
  // тело вращения вокруг Y (для дисков/наростов): prof = [[r, y]] снизу вверх
  latheY(prof, mat, o = {}) { const g = new THREE.LatheGeometry(prof.map(([r, y]) => V2(Math.max(1e-4, r), y)), o.seg || 24); return this.add(g, mat, o.p, o.r, o.s); }
  // плоская пластина в плоскости XZ по контуру [[x, z]], толщина t по Y
  plate(pts, t, mat, o = {}) {
    const sh = new THREE.Shape(pts.map(([x, z]) => V2(x, z))), b = o.bevel || 0;
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 10 });
    g.translate(0, 0, -t / 2); g.rotateX(Math.PI / 2); return this.add(g, mat, o.p, o.r, o.s);
  }
  // вертикальная пластина (киль) в плоскости YZ: pts = [[y, z]]
  fin(pts, t, mat, o = {}) { const m = this.plate(pts.map(([y, z]) => [y, z]), t, mat, Object.assign({}, o, { p: null, r: null })); m.geometry.rotateZ(Math.PI / 2); if (o.p) m.position.set(...o.p); if (o.r) m.rotation.set(...o.r); return m; }
  sheet(pts, mat, o = {}) { const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => V2(x, z))), 12); g.rotateX(Math.PI / 2); return this.add(g, mat, o.p, o.r, o.s); }
  // изогнутый конус-рог по точкам (r0 у основания → r1 на кончике)
  horn(pts, r0, r1, mat, o = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map(V3)), seg = o.seg || 20, rs = o.rs || 8;
    const g = new THREE.TubeGeometry(curve, seg, 1, rs, false), pos = g.attributes.position, P = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= seg; i++) { const t = i / seg; curve.getPointAt(t, P); const r = r0 + (r1 - r0) * Math.pow(t, o.pow || 1);
      for (let j = 0; j <= rs; j++) { const k = i * (rs + 1) + j; v.fromBufferAttribute(pos, k).sub(P).multiplyScalar(r).add(P); pos.setXYZ(k, v.x, v.y, v.z); } }
    g.computeVertexNormals(); const m = this.add(g, mat, o.p, o.r, o.s); if (o.sew !== false) m.userData.sew = 'all'; return m;
  }
  // конус-шип из точки base по направлению dir
  spike(base, dir, len, r, mat, seg = 6) {
    const g = new THREE.ConeGeometry(r, len, seg); g.translate(0, len / 2, 0);
    const m = this.add(g, mat, base); m.quaternion.setFromUnitVectors(YUP, V3(dir).normalize()); return m;
  }
  // вытянутый кристалл (бипирамида)
  gem(r, len, mat, o = {}) { const f = o.front ?? 0.5; return this.lathe([[0, -len * f], [r, 0], [r * (o.waist ?? 0.85), len * (1 - f) * 0.4], [0, len * (1 - f)]], mat, Object.assign({ seg: o.seg || 6 }, o)); }
  ring(R, tube, mat, o = {}) { return this.add(new THREE.TorusGeometry(R, tube, o.rs || 8, o.ts || 40, o.arc || TAU), mat, o.p, o.r, o.s); }
  box(w, h, d, mat, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), mat, o.p, o.r, o.s); }
  ball(r, mat, o = {}) { return this.add(new THREE.SphereGeometry(r, o.ws || 20, o.hs || 14, o.phi0 || 0, o.phi || TAU, o.th0 || 0, o.th || Math.PI), mat, o.p, o.r, o.s); }
  cyl(r0, r1, h, mat, o = {}) { return this.add(new THREE.CylinderGeometry(r0, r1, h, o.seg || 12, 1, !!o.open), mat, o.p, o.r, o.s); }
  glow(color, size, p, opacity = 0.85) {
    const s = new THREE.Sprite(shotMaterial('glow', color, opacity)); s.scale.setScalar(size); if (p) s.position.set(...p); this.root.add(s); return s;
  }
  // сопло: металлический раструб + светящийся диск + ореол; смотрит в +Z
  engine(p, r, color, shell) {
    const len = r * 1.4, ni = this.rec.engines.length;
    const nse = (x) => { const y = Math.sin(x * 12.9898) * 43758.5453; return y - Math.floor(y); };
    const metal = (shell ? shell.clone() : std(0x30343c, { metalness: 0.9, roughness: 0.35 })); metal.side = THREE.DoubleSide;
    this.lathe([[r * 0.75, -len * 0.5], [r, 0], [r * 1.05, len * 0.35], [r * 0.92, len * 0.5]], metal, { p, seg: 16, sew: 'front' });
    // t1612: opaque throat + variant B idle (guards have no driveEngines; this is the standing look)
    { const g = new THREE.LatheGeometry([[0, len * 0.08], [r * 0.60, len * 0.08], [r * 0.83, len * 0.30], [r * 0.91, len * 0.50]].map(([rr, z]) => V2(rr, z)), 16);
      g.rotateX(Math.PI / 2);
      for (const a of [g.attributes.position, g.attributes.normal]) for (let j = 0; j < 4; j++) a.setXYZ(16 * 4 + j, a.getX(j), a.getY(j), a.getZ(j));
      const cup = this.add(g, std(0x10151c, { metalness: 0.25, roughness: 0.8, side: THREE.DoubleSide }), p);
      cup.userData.cap = true; cup.userData.nozzleInterior = true; cup.userData.nozzle = ni;
    }
    this.ring(r * 0.9, r * 0.08, std(0x777e8a, { metalness: 1, roughness: 0.25 }), { p: [p[0], p[1], p[2] + len * 0.45], ts: 24 }).userData.nozzle = ni;
    { const idleMat = (op, c) => new THREE.MeshBasicMaterial({ map: shotTexture('glow'), color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const lite = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex(); // guard flame = engine colour (GOLD 0xffe08a)
      const mark = m => { m.userData.nozzle = ni; m.userData.cap = true; m.userData.fxOnly = true; return m; };
      mark(this.add(new THREE.CircleGeometry(r * 0.90, 24), std(0x0a0c12, { metalness: 0.55, roughness: 0.7, side: THREE.DoubleSide }), [p[0], p[1], p[2] + len * 0.38]));
      const glow = mark(this.add(new THREE.CircleGeometry(r * 0.86, 24), idleMat(0.85, color), [p[0], p[1], p[2] + len * 0.40]));
      glow.userData.t1612idle = true;
      const ring = mark(this.ring(r * 0.62, r * 0.04, idleMat(0.95, lite), { p: [p[0], p[1], p[2] + len * 0.44], ts: 28 }));
      ring.userData.t1612idle = true;
      const vibe = (m) => { // t1613 C on existing meshes; no driveEngines, no extra draw
        m.userData.t1612op = m.material.opacity;
        m.userData.t1613s0 = m.scale.clone();
        m.onBeforeRender = function() {
          const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
          const amp = 0.28, jamp = 0.055;
          const seed = (this.userData.nozzle || 0) + (this.geometry && this.geometry.type === 'TorusGeometry' ? 0.53 : 0);
          const n1 = nse(t * 23.1 + seed * 19.7), n2 = nse(t * 41.3 + seed * 7.1), n3 = nse(t * 11.9 + seed * 13.3);
          const flk = (n1 - 0.5) * 1.15 + (n2 - 0.5) * 0.7;
          let jx = 1 + jamp * (nse(t * 29.0 + seed * 4.2) - 0.5) * 2;
          let jy = 1 + jamp * (nse(t * 31.5 + seed * 9.8) - 0.5) * 2 * 1.7;
          const h = 1 + 0.035 * (n3 - 0.5) * 2; jx *= h; jy *= (2 - h);
          this.material.opacity = Math.max(0.18, Math.min(1.15, this.userData.t1612op * (1 + flk * amp)));
          const s0 = this.userData.t1613s0;
          this.scale.set(s0.x * jx, s0.y * jy, s0.z);
        };
      };
      vibe(glow); vibe(ring);
    }
    this.glow(color, r * 4, [p[0], p[1], p[2] + len * 0.6], 0.7);
    const wp = new THREE.Vector3(p[0], p[1], p[2] + len * 0.5); this.root.updateWorldMatrix(true, false);
    this.rec.engines.push({ obj: this.root, local: wp, color, r });
  }
  mirror(f) { f(1); f(-1); }
}

const ptexCache = new Map();
function ptexCanvas(kind) {
  if (ptexCache.has(kind)) return ptexCache.get(kind);
  if (typeof document === 'undefined') { ptexCache.set(kind, null); return null; }
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = rng(kind.length * 977 + kind.charCodeAt(0));
  const noise = (n, a, lo, hi) => { for (let i = 0; i < n; i++) { const v = lo + r() * (hi - lo) | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3); } };
  if (kind === 'panel' || kind === 'panelB') {   // бронепанели: швы, фаски, заклёпки, царапины (серое: map/bump/roughness)
    g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, S, S); noise(9000, 0.25, 60, 200);
    for (let i = 0; i < 40; i++) { const x = r() * S, y = r() * S, rr = 20 + r() * 70, v = 110 + r() * 60 | 0, gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.35)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
    let y = 0; while (y < S) { const h = 40 + r() * 90; let x = -r() * 60;
      while (x < S) { const w = 50 + r() * 120;
        g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.05 + r() * 0.08})`; g.fillRect(x + 3, y + 3, w - 6, h - 6);
        g.strokeStyle = '#2a2a2a'; g.lineWidth = 3; g.strokeRect(x, y, w, h); g.strokeStyle = 'rgba(210,210,210,0.6)'; g.lineWidth = 1; g.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
        if (r() < 0.6) for (let t = 8; t < w - 4; t += 11) { for (const yy of [y + 6, y + h - 6]) { g.fillStyle = '#d8d8d8'; g.beginPath(); g.arc(x + t, yy, 1.6, 0, TAU); g.fill(); g.fillStyle = '#3a3a3a'; g.beginPath(); g.arc(x + t + 0.7, yy + 0.7, 1.1, 0, TAU); g.fill(); } }
        if (r() < 0.25) { g.fillStyle = '#3a3a3a'; for (let t = 0; t < 5; t++) g.fillRect(x + 10, y + 12 + t * 7, w * 0.4, 3); }   // решётка
        x += w; }
      y += h; }
    g.strokeStyle = 'rgba(230,230,230,0.35)'; for (let i = 0; i < 160; i++) { g.lineWidth = 0.5 + r(); const x = r() * S, yy = r() * S, a = r() * TAU, l = 4 + r() * 30; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + Math.cos(a) * l, yy + Math.sin(a) * l); g.stroke(); }
  } else if (kind === 'rust') {   // окисленное железо + рыжие пятна ржавчины, питтинг, потёки (цвет)
    g.fillStyle = '#3b3632'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { const x = r() * S, y = r() * S, rr = 6 + r() * 60, col = [[120, 62, 28], [92, 50, 26], [150, 80, 36], [60, 40, 30], [70, 66, 62]][r() * 5 | 0], gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(${col},${0.35 + r() * 0.4})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
    for (let i = 0; i < 12000; i++) { const t = r(); g.fillStyle = t < 0.5 ? `rgba(20,14,10,${0.2 + r() * 0.5})` : t < 0.8 ? `rgba(170,92,40,${0.15 + r() * 0.3})` : `rgba(150,145,140,${0.1 + r() * 0.25})`; g.fillRect(r() * S, r() * S, 1 + r() * 2.5, 1 + r() * 2.5); }
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S; g.fillStyle = 'rgba(12,8,6,0.8)'; g.beginPath(); g.arc(x, y, 0.8 + r() * 2.6, 0, TAU); g.fill(); }   // каверны
    for (let i = 0; i < 40; i++) { const x = r() * S, y = r() * S, l = 20 + r() * 80, gr = g.createLinearGradient(x, y, x, y + l); gr.addColorStop(0, 'rgba(110,55,22,0.45)'); gr.addColorStop(1, 'rgba(110,55,22,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 4, l); }
    g.strokeStyle = 'rgba(160,150,140,0.25)'; for (let i = 0; i < 80; i++) { g.lineWidth = 0.6; const x = r() * S, y = r() * S, a = r() * TAU, l = 5 + r() * 25; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  } else if (kind === 'cracks') {   // светящиеся трещины (emissiveMap): чёрное поле + рваные ветвящиеся линии
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.lineCap = 'round'; g.lineJoin = 'round';
    const walk = (x, y, a, n, w, depth) => { g.beginPath(); g.moveTo(x, y);
      for (let i = 0; i < n; i++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * (5 + r() * 9); y += Math.sin(a) * (5 + r() * 9); g.lineTo(x, y);
        if (depth < 2 && r() < 0.12) { g.stroke(); walk(x, y, a + (r() < 0.5 ? 1 : -1) * (0.6 + r()), n * 0.5 | 0, w * 0.6, depth + 1); g.beginPath(); g.moveTo(x, y); } }
      g.lineWidth = w; g.stroke(); };
    for (let pass = 0; pass < 2; pass++) { const rr2 = rng(4242); 
      g.shadowColor = '#40ff60'; g.shadowBlur = pass ? 2 : 10; g.strokeStyle = pass ? '#e8ffd8' : '#4cff5a';
      for (let i = 0; i < 16; i++) { const x = rr2() * S, y = rr2() * S, a = rr2() * TAU; walk(x, y, a, 8 + rr2() * 18 | 0, pass ? 0.8 : 2.6, 0); } }
  }
  ptexCache.set(kind, c); return c;
}
function ptex(kind, rx = 1, ry = 1, color = false) {
  const c = ptexCanvas(kind); if (!c) return null;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
}
// точки дуги эллиптического сечения (соглашение k.lathe: x = r·sx·sin φ, y = −r·sy·cos φ; φ=π — верх)
const arcPts = (r, sx, sy, z, a0, a1, n = 12, dy = 0) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push([r * sx * Math.sin(a), -r * sy * Math.cos(a) + dy, z]); } return p; };const xtexCache = new Map();
function xtexCanvas(kind) {
  if (xtexCache.has(kind)) return xtexCache.get(kind);
  if (typeof document === 'undefined') { xtexCache.set(kind, null); return null; }
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = rng(kind.length * 131 + kind.charCodeAt(1) * 7);
  const blob = (x, y, rr, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); };
  const speck = (n, cols, s0, s1) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[r() * cols.length | 0]; g.fillRect(r() * S, r() * S, s0 + r() * s1, s0 + r() * s1); } };
  const walk = (x, y, a, n, w, col, depth, br = 0.12, step = 7) => { g.strokeStyle = col; g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < n; i++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * step * (0.6 + r()); y += Math.sin(a) * step * (0.6 + r()); g.lineTo(x, y);
      if (depth < 3 && r() < br) { g.lineWidth = w; g.stroke(); walk(x, y, a + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.8), n * 0.6 | 0, w * 0.6, col, depth + 1, br, step * 0.8); g.strokeStyle = col; g.beginPath(); g.moveTo(x, y); } }
    g.lineWidth = w; g.stroke(); };
  g.lineCap = g.lineJoin = 'round';
  if (kind === 'bone') {   // кость: тёплая слоновая кость, поры, борозды
    g.fillStyle = '#ddd3bd'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 120; i++) blob(r() * S, r() * S, 10 + r() * 50, ['150,130,100', '245,238,222', '190,170,140'][r() * 3 | 0], 0.35);
    for (let i = 0; i < 60; i++) walk(r() * S, r() * S, r() * TAU, 10 + r() * 20 | 0, 1 + r() * 2, 'rgba(110,90,65,0.45)', 2, 0.1, 6);
    for (let i = 0; i < 700; i++) { const x = r() * S, y = r() * S, rr = 0.8 + Math.pow(r(), 3) * 7; g.fillStyle = 'rgba(60,45,30,0.75)'; g.beginPath(); g.ellipse(x, y, rr, rr * (0.6 + r() * 0.6), r() * TAU, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,250,235,0.35)'; g.beginPath(); g.arc(x - rr * 0.3, y - rr * 0.3, rr * 0.5, 0, TAU); g.fill(); }
    speck(6000, ['rgba(90,70,50,0.25)', 'rgba(255,255,240,0.25)'], 1, 2);
  } else if (kind === 'veins') {   // перепонка: светлое поле + тёмные ветвящиеся жилки (тонировать color/emissive)
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 50; i++) blob(r() * S, r() * S, 20 + r() * 80, r() < 0.5 ? '255,255,255' : '120,120,120', 0.3);
    for (let i = 0; i < 14; i++) walk(r() * S, r() * S, r() * TAU, 30, 3, 'rgba(30,30,30,0.85)', 0, 0.25, 9);
    for (let i = 0; i < 90; i++) walk(r() * S, r() * S, r() * TAU, 8, 1, 'rgba(40,40,40,0.6)', 1, 0.2, 6);
  } else if (kind === 'rock') {   // камень/реголит: кратеры, зерно
    g.fillStyle = '#7a7a78'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 300; i++) blob(r() * S, r() * S, 5 + r() * 60, ['40,40,42', '150,150,148', '95,92,90'][r() * 3 | 0], 0.35);
    for (let i = 0; i < 120; i++) { const x = r() * S, y = r() * S, rr = 2 + Math.pow(r(), 2) * 22; g.fillStyle = 'rgba(25,25,28,0.6)'; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); g.strokeStyle = 'rgba(200,200,198,0.5)'; g.lineWidth = 1 + rr * 0.12; g.beginPath(); g.arc(x - rr * 0.1, y - rr * 0.1, rr, Math.PI * 0.9, Math.PI * 1.9); g.stroke(); }
    speck(16000, ['rgba(20,20,22,0.5)', 'rgba(210,210,205,0.35)'], 1, 2.5);
  } else if (kind === 'ice') {   // лёд/иней: штрихи, разводы
    g.fillStyle = '#c8d6e4'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 160; i++) blob(r() * S, r() * S, 10 + r() * 60, r() < 0.5 ? '255,255,255' : '120,150,185', 0.35);
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, a = -0.6 + r() * 0.3, l = 20 + r() * 120; g.strokeStyle = `rgba(${r() < 0.5 ? '255,255,255' : '80,110,150'},${0.25 + r() * 0.35})`; g.lineWidth = 0.6 + r() * 1.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    for (let i = 0; i < 25; i++) walk(r() * S, r() * S, r() * TAU, 10, 1, 'rgba(60,90,130,0.5)', 1, 0.2, 8);
  } else if (kind === 'cracksW') {   // белые светящиеся трещины на чёрном (emissiveMap, тонировать emissive)
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (let pass = 0; pass < 2; pass++) { g.shadowColor = '#fff'; g.shadowBlur = pass ? 2 : 9;
      for (let i = 0; i < 18; i++) walk(r() * S, r() * S, r() * TAU, 10 + r() * 16 | 0, pass ? 0.9 : 2.8, pass ? '#fff' : 'rgba(255,255,255,0.7)', 0, 0.12, 8); }
  } else if (kind === 'planks') {   // доски обшивки призрачной галеры
    g.fillStyle = '#9aa7c0'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 21) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '40,50,70'},${0.06 + r() * 0.1})`; g.fillRect(0, y, S, 21); g.fillStyle = 'rgba(30,40,60,0.7)'; g.fillRect(0, y, S, 2);
      for (let x = r() * 120; x < S; x += 90 + r() * 140) { g.fillStyle = 'rgba(30,40,60,0.7)'; g.fillRect(x, y, 2, 21); g.fillStyle = 'rgba(230,240,255,0.5)'; g.beginPath(); g.arc(x + 6, y + 10, 1.3, 0, TAU); g.fill(); } }
    for (let i = 0; i < 200; i++) { g.strokeStyle = 'rgba(60,70,95,0.25)'; g.lineWidth = 0.6; const x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + r() * 60, y + (r() - 0.5) * 2); g.stroke(); }
  }
  xtexCache.set(kind, c); return c;
}
function xtex(kind, rx = 1, ry = 1, color = false) { const c = xtexCanvas(kind); if (!c) return null; const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; }
const PTEX_K = { panel: 1, panelB: 1, rust: 1, cracks: 1 };
const tx = (kind, rx, ry, color) => PTEX_K[kind] ? ptex(kind, rx, ry, color) : xtex(kind, rx, ry, color);
// текстурированный материал: map + bump (+ остальное как у phys); bs — сила рельефа
const tmat = (color, kind, rx = 1, ry = 1, o = {}) => { const { bs = 2, ...rest } = o; return phys(color, Object.assign({ map: tx(kind, rx, ry, true), bumpMap: tx(kind, rx, ry), bumpScale: bs, side: THREE.DoubleSide }, rest)); };
const edgeGlow = (k, mesh, color, opacity = 0.8, ang = 25) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, ang), new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  l.position.copy(mesh.position); l.quaternion.copy(mesh.quaternion); l.scale.copy(mesh.scale); k.root.add(l); return l; };
// параметрическая поверхность f(u,v) → [x,y,z]
function surf(k, f, nu, nv, mat, o = {}) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p[0], p[1], p[2]); uv.push(i / nu * (o.ru || 1), j / nv * (o.rv || 1)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (o.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = k.add(g, mat, o.p, o.r, o.s); if (o.sew) m.userData.sew = o.sew; return m;
}
// шпангоуты: S = [[z, halfW, top, bot, yc, e]] — плавная (Catmull-Rom) интерполяция; e — суперэллипс (2 эллипс, 4 «коробка», 1.3 ромб)
function stn(S, z) {
  const n = S.length; if (z <= S[0][0]) return S[0].slice(1); if (z >= S[n - 1][0]) return S[n - 1].slice(1);
  let i = 0; while (z > S[i + 1][0]) i++;
  const p0 = S[Math.max(0, i - 1)], p1 = S[i], p2 = S[i + 1], p3 = S[Math.min(n - 1, i + 2)], t = (z - p1[0]) / (p2[0] - p1[0]);
  return p1.slice(1).map((_, j) => { const a = p0[j + 1], b = p1[j + 1], c = p2[j + 1], d = p3[j + 1]; return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t); });
}
// точка на корпусе: a=0 — спина, a=π/2 — борт +x, a=π — киль; s — масштаб «наружу»
function hullPt(S, z, a, s = 1) {
  const [w, t, b, yc, e] = stn(S, z), sn = Math.sin(a), cs = Math.cos(a), pe = 2 / (e || 2);
  return [Math.sign(sn) * Math.pow(Math.abs(sn), pe) * Math.max(0, w) * s, yc + (cs >= 0 ? Math.pow(cs, pe) * Math.max(0, t) : -Math.pow(-cs, pe) * Math.max(0, b)) * s, z];
}
function hullN(S, z, a) { const p = V3(hullPt(S, z, a)), pa = V3(hullPt(S, z, a + 0.01)), pz = V3(hullPt(S, z + 0.01, a));
  const n = pa.sub(p).cross(pz.sub(p)).normalize(); const yc = stn(S, z)[3]; if (n.dot(new THREE.Vector3(p.x, p.y - yc, 0)) < 0) n.negate(); return n; }
function hull(k, S, mat, o = {}) {
  const z0 = S[0][0], z1 = S[S.length - 1][0];
  return surf(k, (u, v) => hullPt(S, z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(Math.PI * v)), u * TAU, o.sc || 1), o.nu || 32, o.nv || 48, mat, Object.assign({ flip: true, sew: 'all' }, o));
}
// линия по поверхности корпуса: zf(t), af(t) → трубка (канты, рёбра, швы)
function hullLine(k, S, zf, af, r, mat, o = {}) { const n = o.n || 24, P = []; for (let i = 0; i <= n; i++) { const t = i / n; P.push(hullPt(S, zf(t), af(t), o.s || 1.02)); }
  return k.horn(P, r, o.r1 ?? r, mat, { rs: o.rs || 5, seg: n * 2 }); }
// накладная бронеплита на корпусе (угол может «закручиваться» по длине): лифт, выпуклость, опционально кромка-трубка
function hullPatch(k, S, z0, z1, a0, a1, mat, o = {}) {
  const A0 = typeof a0 === 'function' ? a0 : () => a0, A1 = typeof a1 === 'function' ? a1 : () => a1;
  const P = (u, v) => { const z = z0 + (z1 - z0) * v, a = A0(v) + (A1(v) - A0(v)) * u; return hullPt(S, z, a, 1 + (o.lift ?? 0.04) + (o.liftV || 0) * v + (o.bulge || 0) * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.15))); };
  const m = surf(k, P, o.nu || 14, o.nv || 12, mat, o);
  if (o.rim) { const e = []; for (let i = 0; i <= 12; i++) e.push(P(i / 12, 1)); k.horn(e, o.rim, o.rim, o.rimMat || mat, { rs: 5, seg: 24 }); }
  return m;
}
// клинок/коготь: трубка по кривой с эллиптическим сечением (r — в плоскости изгиба, r·flat — поперёк)
function blade(k, pts, r0, r1, flat, mat, o = {}) {
  const C = new THREE.CatmullRomCurve3(pts.map(V3)), nv = o.seg || 32, F = C.computeFrenetFrames(nv, false);
  return surf(k, (u, v) => { const i = Math.round(v * nv), P = C.getPointAt(v), r = r0 + (r1 - r0) * Math.pow(v, o.pow || 1), a = u * TAU, N = F.normals[i], B = F.binormals[i], cn = Math.cos(a) * r, sn = Math.sin(a) * r * flat;
    return [P.x + N.x * cn + B.x * sn, P.y + N.y * cn + B.y * sn, P.z + N.z * cn + B.z * sn]; }, o.rs || 10, nv, mat, Object.assign({ sew: 'all' }, o));
}
// перепонка между кривыми A и B (по u), с провисом bulge и «фестоном» к точке pull
function membrane(k, A, B, mat, o = {}) {
  const CA = new THREE.CatmullRomCurve3(A.map(V3)), CB = new THREE.CatmullRomCurve3(B.map(V3)), bv = o.bulge || [0, 0, 0], sc = o.scallop || 0, pl = o.pull;
  return surf(k, (u, v) => { const a = CA.getPointAt(u), b = CB.getPointAt(u), f = Math.sin(Math.PI * v); let p = a.lerp(b, v).add(new THREE.Vector3(...bv).multiplyScalar(f * Math.sin(Math.PI * Math.min(1, u * 1.1))));
    if (pl && sc) p.lerp(V3(pl), sc * f * Math.pow(u, 3)); return [p.x, p.y, p.z]; }, o.nu || 20, o.nv || 8, mat, o);
}
// прижать меш к нормали n (ось меша axis → n)
const stick = (m, n, axis = [0, 1, 0]) => { m.quaternion.setFromUnitVectors(V3(axis).normalize(), n.clone().normalize()); return m; };
const smooth01 = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
function sewHoles(root) {
  root.traverse(m => {
    const mode = m.isMesh && m.userData.sew, g = m.geometry; if (!mode || !g.index) return;
    const mt = m.material; if (!mt || (mt.transparent && mt.opacity < 0.95) || mt.blending === THREE.AdditiveBlending) return;
    const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv, n0 = pos.count, idx = g.index.array;
    if (!g.boundingBox) g.computeBoundingBox(); const eps = g.boundingBox.getSize(new THREE.Vector3()).length() * 1e-5 + 1e-7;
    const key = new Map(), wid = new Int32Array(n0), P = [], rep0 = [];
    for (let i = 0; i < n0; i++) { const k = Math.round(pos.getX(i) / eps) + ',' + Math.round(pos.getY(i) / eps) + ',' + Math.round(pos.getZ(i) / eps); if (!key.has(k)) { key.set(k, P.length); P.push(new THREE.Vector3().fromBufferAttribute(pos, i)); rep0.push(i); } wid[i] = key.get(k); }
    const E = new Map(), nb = new Map();
    for (let t = 0; t < idx.length; t += 3) { const a = wid[idx[t]], b = wid[idx[t + 1]], c = wid[idx[t + 2]]; if (a === b || b === c || a === c) continue;
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = x < y ? x + '_' + y : y + '_' + x; E.set(k, (E.get(k) || 0) + 1); (nb.get(x) || nb.set(x, new Set()).get(x)).add(y); } }
    const adj = new Map(); for (const [k, c] of E) if (c === 1) { const [a, b] = k.split('_').map(Number); (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); }
    const loops = [], seen = new Set();
    for (const s of adj.keys()) { if (seen.has(s)) continue; const L = [s]; seen.add(s); let prev = -1, cur = s, ok = true;
      for (;;) { const nx = (adj.get(cur) || []).filter(x => x !== prev); if (adj.get(cur).length !== 2) { ok = false; } const n = nx.find(x => !seen.has(x)); if (n == null) break; prev = cur; cur = n; seen.add(n); L.push(n); }
      if (ok && L.length >= 3) loops.push(L); }
    if (!loops.length) return;
    const cz = L => L.reduce((s, i) => s + P[i].z, 0) / L.length;
    let pick = loops;
    if (mode === 'front' || mode === 'back') { const s = loops.slice().sort((a, b) => cz(a) - cz(b)); pick = [mode === 'front' ? s[0] : s[s.length - 1]]; }
    const NP = [], NN = [], NU = [], NI = []; let base = n0;
    for (const L of pick) {
      const c = new THREE.Vector3(); L.forEach(i => c.add(P[i])); c.multiplyScalar(1 / L.length);
      const n = new THREE.Vector3(); for (let i = 0; i < L.length; i++) { const a = P[L[i]].clone().sub(c), b = P[L[(i + 1) % L.length]].clone().sub(c); n.add(a.cross(b)); }
      if (n.lengthSq() < 1e-14) continue; n.normalize();
      // наружу = прочь от тела: сравнить с соседями края, не лежащими на краю
      const inn = new THREE.Vector3(); let cnt = 0; for (const i of L) for (const j of nb.get(i) || []) if (!adj.has(j)) { inn.add(P[j]); cnt++; }
      if (cnt && inn.multiplyScalar(1 / cnt).sub(c).dot(n) > 0) n.negate();
      const order = n.clone().dot(P[L[0]].clone().sub(c).cross(P[L[1]].clone().sub(c))) > 0;
      const cu = uv ? L.reduce((s, i) => [s[0] + uv.getX(rep0[i]) / L.length, s[1] + uv.getY(rep0[i]) / L.length], [0, 0]) : [0, 0];
      NP.push(c.x, c.y, c.z); NN.push(n.x, n.y, n.z); NU.push(cu[0], cu[1]); const ci = base++;
      const first = base; for (const i of L) { NP.push(P[i].x, P[i].y, P[i].z); NN.push(n.x, n.y, n.z); NU.push(uv ? uv.getX(rep0[i]) : 0, uv ? uv.getY(rep0[i]) : 0); base++; }
      for (let i = 0; i < L.length; i++) { const a = first + i, b = first + (i + 1) % L.length; order ? NI.push(ci, a, b) : NI.push(ci, b, a); }
    }
    if (!NI.length) return;
    const cat = (attr, add, sz) => { const A = new Float32Array(attr.array.length + add.length); A.set(attr.array); A.set(add, attr.array.length); return new THREE.BufferAttribute(A, sz); };
    g.setAttribute('position', cat(pos, NP, 3)); if (nrm) g.setAttribute('normal', cat(nrm, NN, 3)); if (uv) g.setAttribute('uv', cat(uv, NU, 2));
    g.setIndex(Array.from(idx).concat(NI)); g.computeBoundingBox(); g.computeBoundingSphere();
    if (g.groups.length) g.clearGroups();
  });
}

// ---------- Wardspike ----------
export const GUARD_LEN = 8.5;   // корабль игрока ~13.7, старый конус-страж 6.5
// t1358u: страж «средней категории» — диагональ коробки корпуса = медиана редких t1352 (17.27; было 10.81 при GUARD_LEN 8.5).
// Масштаб равномерный, пропорции Wardspike те же. Коробка — видимые меши без fxOnly/спрайтов, как hullBox() в main.js.
export const GUARD_DIAG = 17.27;
// Хит-сфера стража растёт тем же множителем (9 × 17.27 / 10.81 = 14.38): прежний запас r / полудиагональ = 1.665 сохранён. Те же 14.38 в hunt-combat.mjs и main.js GUARD_HIT.
export const GUARD_HIT_R = 14.38;
const PI = Math.PI;
// поверхностные мелочи: лучами находим реальную поверхность и сажаем клёпки, накладки, решётки, огни (как addDetail у NFT)
function surfaceDetail(k, o) {
  const R = rng(o.seed || 77), root = k.root; root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), nm = new THREE.Matrix3().getNormalMatrix(inv);
  const meshes = []; root.traverse(m => { if (m.isMesh && m.userData.host) meshes.push(m); });
  const box = new THREE.Box3(); meshes.forEach(m => box.expandByObject(m)); if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), L = Math.max(sz.x, sz.y, sz.z), rc = new THREE.Raycaster();
  const hit = () => { for (let t = 0; t < 8; t++) {
    const z = box.min.z + sz.z * (0.08 + R() * 0.84), a = -2.4 + R() * 4.8;
    const dir = new THREE.Vector3(-Math.sin(a), -Math.cos(a), (R() - 0.5) * 0.3).normalize(), org = new THREE.Vector3(c.x, c.y, z).addScaledVector(dir, -L * 1.5);
    rc.set(org, dir); const h = rc.intersectObjects(meshes, false)[0]; if (!h || !h.face) continue;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(dir) > 0) n.negate(); if (-n.dot(dir) < 0.6) continue;
    return { p: h.point.clone().applyMatrix4(inv), n: n.applyMatrix3(nm).normalize(), mat: h.object.material }; } return null; };
  const put = (mesh, h, off) => { mesh.position.copy(h.p).addScaledVector(h.n, off); const Y = h.n.clone(), Z = new THREE.Vector3(0, 0, 1).addScaledVector(Y, -Y.z); if (Z.lengthSq() < 1e-4) Z.set(1, 0, 0); Z.normalize();
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z)); return mesh; };
  const at = (m, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(new THREE.Matrix4().compose(m.position, m.quaternion, new THREE.Vector3(1, 1, 1)));
  for (let i = 0; i < o.plates; i++) { const h = hit(); if (!h) continue; const w = 0.18 + R() * 0.26, d = 0.3 + R() * 0.45;
    const m = put(k.box(w, 0.045, d, o.plateMat), h, 0.02);
    if (R() < 0.6) for (let j = 0; j < 4; j++) k.ball(0.03, o.gun, { ws: 5, hs: 4, p: at(m, (j & 1 ? 0.4 : -0.4) * w, 0.035, (j & 2 ? 0.4 : -0.4) * d).toArray() }); }
  for (let i = 0; i < o.rivets; i++) { const h = hit(); if (h) put(k.ball(0.04, o.gun, { ws: 5, hs: 4 }), h, 0.01); }
  for (let i = 0; i < o.vents; i++) { const h = hit(); if (!h) continue; const m = put(k.box(0.42, 0.045, 0.28, o.dark), h, 0.02);
    for (let j = 0; j < 4; j++) { const b = k.box(0.36, 0.03, 0.028, j === 1 ? o.lit : o.gun); b.position.copy(at(m, 0, 0.03, -0.1 + j * 0.067)); b.quaternion.copy(m.quaternion); } }
  for (let i = 0; i < o.lights; i++) { const h = hit(); if (h) put(k.box(0.07, 0.045, 0.2 + R() * 0.3, o.lit), h, 0.03); }
  for (let i = 0; i < o.spikes; i++) { const h = hit(); if (!h) continue; const dd = h.n.clone().add(new THREE.Vector3(0, 0, 0.9)).normalize(); k.spike(h.p.toArray(), dd.toArray(), 0.22 + R() * 0.4, 0.06, o.spikeMat, 5); }
}

function wardspike(k) {
  const R = rng(4242);
  const GOLD = 0xffe08a;   // t1405u палитра C (белое золото)
  // панцирь: тёплый графит, рельеф панелей + золотые трещины
  const shell = tmat(0x4a4840, 'panel', 2, 3, { metalness: 0.55, roughness: 0.5, clearcoat: 0.5, bs: 3, emissive: GOLD, emissiveMap: xtex('cracksW', 1, 1.5), emissiveIntensity: 0.51 });
  const plate = tmat(0x36342c, 'panelB', 1.5, 1.5, { metalness: 0.6, roughness: 0.42, clearcoat: 0.7, bs: 3, emissive: GOLD, emissiveMap: xtex('cracksW', 1, 1), emissiveIntensity: 0.374 });
  const obsid = tmat(0x1a1812, 'rock', 1, 4, { metalness: 0.35, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, bs: 1.5, emissive: GOLD, emissiveMap: xtex('cracksW', 1, 3), emissiveIntensity: 0.425 });
  const under = tmat(0x2c2a24, 'rust', 1, 3, { metalness: 0.7, roughness: 0.55, clearcoat: 0.2, bs: 2 });
  const gun = std(0x4a4840, { metalness: 0.9, roughness: 0.35 }), dark = std(0x12110e, { metalness: 0.5, roughness: 0.7 });
  const socket = tmat(0x1c1a16, 'rock', 1, 1, { metalness: 0.3, roughness: 0.6, clearcoat: 0.3, bs: 1 });
  const eye = phys(0xfff2c0, { metalness: 0.1, roughness: 0.05, emissive: 0xffd060, emissiveIntensity: 3.12 }), lit = glowM(GOLD, 2.4), pupil = glowM(0xfff8e8, 3);

  // корпус: длинный острый нос (ромбовидное сечение) → массивная грудь → сужение к соплу
  const S = [[-5.7, 0.02, 0.02, 0.02, -0.25, 1.4], [-5.0, 0.3, 0.26, 0.2, -0.22, 1.5], [-3.9, 0.78, 0.66, 0.5, -0.12, 1.8], [-2.6, 1.22, 1.02, 0.78, -0.02, 2.1],
    [-1.1, 1.62, 1.3, 0.98, 0.08, 2.4], [0.5, 1.78, 1.38, 1.05, 0.12, 2.5], [2.0, 1.6, 1.24, 0.98, 0.12, 2.4], [3.3, 1.12, 0.96, 0.84, 0.08, 2.2], [4.3, 0.86, 0.8, 0.72, 0.05, 2], [4.8, 0.3, 0.3, 0.3, 0.05, 2]];
  const body = hull(k, S, shell, { nu: 44, nv: 64 }); body.userData.host = true;
  // накладной панцирь: черепица из выпуклых плит с кантами (спина + борта)
  const scales = [[-5.0, -2.9, 0.95], [-3.4, -1.0, 1.1], [-1.5, 0.9, 1.2], [0.4, 2.6, 1.15], [2.1, 4.1, 0.95]];
  scales.forEach(([z0, z1, w], i) => { const m = hullPatch(k, S, z0, z1, -w, w, plate, { lift: 0.05 + i * 0.008, bulge: 0.07, nu: 18, nv: 12, rim: 0.035, rimMat: obsid }); m.userData.host = true; });
  k.mirror(sx => {
    [[-3.6, -1.2], [-1.4, 1.2], [1.0, 3.4]].forEach(([z0, z1], i) => { const m = hullPatch(k, S, z0, z1, sx * 1.15, sx * 2.0, plate, { lift: 0.05, bulge: 0.06, nu: 12, nv: 10, rim: 0.03, rimMat: obsid }); m.userData.host = true; });
  });
  // брюхо: тёмный механический киль-пластрон + трубопроводы
  const belly = hullPatch(k, S, -3.8, 3.6, PI - 0.75, PI + 0.75, under, { lift: 0.04, bulge: 0.05, nu: 14, nv: 22 }); belly.userData.host = true;
  k.mirror(sx => { hullLine(k, S, t => -3.2 + t * 6.6, () => PI - sx * 0.95, 0.07, gun, { s: 1.07, n: 30 }); hullLine(k, S, t => -2.0 + t * 5.0, () => PI - sx * 0.55, 0.05, gun, { s: 1.07, n: 24 }); });
  // рёбра-шпангоуты поверх спины и хребтовый гребень
  for (const z of [-4.2, -2.6, -0.6, 1.4, 3.0]) hullLine(k, S, () => z, t => -1.25 + t * 2.5, 0.055, obsid, { s: 1.075 });
  hullLine(k, S, t => -5.4 + t * 9.4, () => 0, 0.07, obsid, { s: 1.09, n: 40 });
  for (let i = 0; i < 7; i++) { const z = -3.8 + i * 1.1, p = hullPt(S, z, 0, 1.08); k.spike(p, [0, 1, 0.9], 0.35 + (i % 2) * 0.18, 0.08, obsid, 5); }

  // главные гребни-серпы: два больших обсидиановых клинка со спины вверх-назад (как на эскизе)
  k.mirror(sx => {
    blade(k, [[sx * 0.55, 1.1, -2.2], [sx * 1.0, 2.1, -0.9], [sx * 1.4, 3.0, 1.0], [sx * 1.55, 3.55, 3.4], [sx * 1.4, 3.7, 5.8]], 0.75, 0.02, 0.17, obsid, { seg: 44, rs: 12, pow: 1.5 });
    blade(k, [[sx * 1.2, 0.8, -0.6], [sx * 1.9, 1.5, 0.7], [sx * 2.6, 2.05, 2.4], [sx * 3.0, 2.3, 4.2]], 0.55, 0.018, 0.18, obsid, { seg: 36, rs: 12, pow: 1.4 });
    // передние жвалы: серпы вдоль носа, остриями вперёд-вниз
    blade(k, [[sx * 1.45, -0.2, -0.6], [sx * 1.95, -0.55, -2.4], [sx * 1.7, -1.0, -4.3], [sx * 1.0, -1.45, -6.2]], 0.6, 0.02, 0.2, obsid, { seg: 40, rs: 12, pow: 1.4 });
    blade(k, [[sx * 0.85, -0.7, -2.0], [sx * 1.1, -1.15, -3.3], [sx * 0.7, -1.6, -4.8]], 0.3, 0.012, 0.3, obsid, { seg: 24, rs: 10, pow: 1.2 });
    // нижние серпы: вниз-назад
    blade(k, [[sx * 1.0, -0.8, 0.6], [sx * 1.6, -1.6, 1.7], [sx * 1.95, -2.6, 3.3], [sx * 1.75, -3.2, 5.0]], 0.55, 0.018, 0.18, obsid, { seg: 36, rs: 12, pow: 1.4 });
    // короткие боковые плавники-обрубки
    const fin = k.plate([[1.4, 0.4], [2.8, 1.0], [3.15, 1.7], [2.9, 2.6], [1.5, 2.9]].map(([x, z]) => [sx * x, z]), 0.12, plate, { bevel: 0.04, p: [0, -0.05, 0], r: [0, 0, sx * 0.18] }); fin.userData.host = true;
    k.horn([[sx * 1.5, 0.0, 0.5], [sx * 2.75, 0.22, 1.05], [sx * 3.25, 0.3, 1.7], [sx * 3.7, 0.35, 2.6]], 0.08, 0.012, obsid, { rs: 6, seg: 16 });
    for (let j = 0; j < 3; j++) k.box(0.9, 0.04, 0.05, lit, { p: [sx * 2.2, 0.12, 1.3 + j * 0.45], r: [0, 0, sx * 0.18] });
    // боковые шипы вдоль бортов (назад)
    for (let j = 0; j < 4; j++) { const z = -2.8 + j * 1.5, p = hullPt(S, z, sx * 1.55, 1.04); k.spike(p, [sx * 0.8, -0.15, 1], 0.5 + R() * 0.25, 0.1, obsid, 6); }
  });
  // клыки под подбородком
  for (let i = 0; i < 6; i++) { const z = -4.4 + i * 0.45; k.mirror(sx => { const p = hullPt(S, z, PI - sx * (0.35 + i * 0.04), 1.02); k.spike(p, [sx * 0.15, -0.6, -1], 0.28 + i * 0.05, 0.06, obsid, 5); }); }
  // глаза-сенсоры: главная пара на «скулах» + 2 малые пары; гнездо (кольцо + запаянное дно) — без дыр
  const eyes = [[-2.0, 1.0, 0.36], [-3.3, 0.72, 0.18], [-0.8, 0.46, 0.2], [-4.1, 0.95, 0.13]];
  k.mirror(sx => eyes.forEach(([z, a, r], i) => {
    const A = sx * a, n = hullN(S, z, A), p = hullPt(S, z, A, 1.0);
    stick(k.ring(r * 1.15, r * 0.32, socket, { p, ts: 20, rs: 8 }), n, [0, 0, 1]);
    stick(k.ball(r * 1.05, socket, { p, s: [1, 1, 0.35], ws: 16, hs: 10 }), n, [0, 0, 1]);
    const ep = p.map((c, j) => c + n.getComponent(j) * r * 0.25);
    k.ball(r * 0.82, eye, { p: ep, ws: 16, hs: 12 });
    k.ball(r * 0.3, pupil, { p: ep.map((c, j) => c + n.getComponent(j) * r * 0.62), ws: 10, hs: 8 });
    if (i < 2) k.glow(0xffe08a, r * 5.5, ep.map((c, j) => c + n.getComponent(j) * r * 0.6), 0.75);
  }));
  // нос: обсидиановое острие-таран (сплошное)
  k.gem(0.24, 1.6, obsid, { p: [0, -0.25, -6.0], front: 0.6, seg: 6 });
  // корма: сегментированный двигательный отсек (кольца-сегменты, патрубки) + золотое сопло
  for (let i = 0; i < 4; i++) { const z = 3.6 + i * 0.45; k.cyl(0.84 - i * 0.03, 0.84 - i * 0.03, 0.32, i % 2 ? gun : under, { p: [0, 0.05, z], r: [PI / 2, 0, 0], seg: 20 });
    k.ring(0.86 - i * 0.03, 0.045, obsid, { p: [0, 0.05, z + 0.18], ts: 28 }); }
  k.mirror(sx => { k.horn([[sx * 0.7, 0.55, 2.6], [sx * 0.95, 0.65, 3.6], [sx * 0.9, 0.5, 5.0]], 0.09, 0.09, gun, { rs: 6, seg: 12 });
    k.cyl(0.24, 0.3, 0.9, under, { p: [sx * 1.05, -0.2, 4.5], r: [PI / 2, 0, 0], seg: 12 });
    k.engine([sx * 1.05, -0.2, 5.05], 0.22, GOLD); });
  k.engine([0, 0.05, 5.5], 0.62, GOLD);
  k.ball(0.5, glowM(0xffe9a0, 2.8), { p: [0, 0.05, 5.6], s: [1, 1, 0.4] });
  k.glow(0xffe08a, 2.6, [0, 0.05, 6.3], 0.6);
  k.glow(0xfff6d8, 1.6, [0, 0.05, 6.0], 0.9);

  surfaceDetail(k, { seed: 9091, plates: 46, rivets: 80, vents: 8, lights: 14, spikes: 18, plateMat: plate, gun, dark, lit, spikeMat: obsid });
}

let TEMPLATE = null;
// buildWardspike(): полная постройка (≈ сотни мешей). Нос +Z, центр в 0, диагональ коробки GUARD_DIAG (t1358u; раньше длина GUARD_LEN).
export function buildWardspike() {
  const outer = new THREE.Group(), turn = new THREE.Group(), inner = new THREE.Group();
  outer.add(turn); turn.add(inner); turn.rotation.y = PI;   // строим носом в −Z (как NFT-корпуса) → разворот: нос +Z для lookAt
  const rec = { engines: [] }; wardspike(new Kit(inner, rec));
  sewHoles(inner); inner.updateMatrixWorld(true);
  const box = new THREE.Box3(); inner.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  const hb0 = new THREE.Box3(), _t = new THREE.Box3();   // t1358u: диагональ по правилам hullBox()
  (function walk(o) { for (const ch of o.children) { if (!ch.visible || ch.userData.fxOnly) continue; if (ch.isMesh && !ch.isSprite && ch.geometry) hb0.union(_t.copy(ch.geometry.boundingBox).applyMatrix4(ch.matrixWorld)); walk(ch); } })(inner);
  const sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), k = GUARD_DIAG / hb0.getSize(new THREE.Vector3()).length();
  inner.position.set(-c.x * k, -c.y * k, -c.z * k); inner.scale.setScalar(k);
  outer.name = 'guard-wardspike'; outer.userData = { guard: 'wardspike', length: sz.z * k, width: sz.x * k, height: sz.y * k };
  return outer;
}
// guardMesh(): клон общего шаблона — геометрии/материалы общие, постройка один раз на сессию
export function guardMesh() { if (!TEMPLATE) TEMPLATE = buildWardspike(); const g = TEMPLATE.clone(); g.userData = Object.assign({}, TEMPLATE.userData); return g; }
