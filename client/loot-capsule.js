// Капсула клада B «Кристалл» (t819u) — процедурный 3D-меш, без чужих ассетов.
// Вытянутая шестигранная чёрная рама (царапины, швы, болты, вставки) + золотые светящиеся
// кристаллические панели с гранями + острые золотые пирамиды-кристаллы на обоих торцах +
// монета со звездой в центре (две стороны). Ось капсулы — X, длина ≈ CAPSULE_LEN (ед. модели).
// Шаблон строится один раз; геометрии слиты по материалу (≈8 draw call на капсулу), клоны общие.
// API: lootCapsuleMesh(THREE, { renderer }) → Group (клон шаблона); updateLootCapsule(g, dt, t, camDist).

export const CAPSULE_LEN = 3.2;           // от кончика до кончика (ед. модели)
const R = 0.5;                            // описанный радиус рамы-шестигранника
const RC = 0.445;                         // кристалл внутри рамы
const HALF = 0.8;                         // полудлина корпуса (без пирамид)
const TAU = Math.PI * 2;

function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- текстуры ----------
function frameTexture(THREE) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), rnd = mulberry(819001);
  g.fillStyle = '#1b1c21'; g.fillRect(0, 0, S, S);
  const id = g.getImageData(0, 0, S, S), d = id.data;            // зерно металла
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n * 1.1; }
  g.putImageData(id, 0, 0);
  for (let i = 0; i < 70; i++) {                                    // пятна износа / сажи
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 60, gr = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() < 0.6; gr.addColorStop(0, dark ? 'rgba(0,0,0,0.35)' : 'rgba(120,120,135,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 2;               // швы панелей
  for (let i = 0; i < 9; i++) { const y = rnd() * S; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  for (let i = 0; i < 9; i++) { const x = rnd() * S; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
  g.strokeStyle = 'rgba(95,95,105,0.35)'; g.lineWidth = 1;           // светлая кромка шва
  for (let i = 0; i < 9; i++) { const y = rnd() * S + 2; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  for (let i = 0; i < 650; i++) {                                   // царапины
    const x = rnd() * S, y = rnd() * S, a = (rnd() < 0.6 ? 0.25 : rnd() * TAU) + (rnd() - 0.5) * 0.5, l = 4 + Math.pow(rnd(), 2) * 70;
    const v = 120 + rnd() * 110 | 0; g.strokeStyle = `rgba(${v},${v},${v + 8},${0.12 + rnd() * 0.4})`; g.lineWidth = rnd() < 0.85 ? 0.6 : 1.3;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rnd() - 0.5) * 6, y + Math.sin(a) * l * 0.5 + (rnd() - 0.5) * 6, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 40; i++) {                                    // сколы краски (светлый металл)
    const x = rnd() * S, y = rnd() * S; g.fillStyle = `rgba(150,150,160,${0.2 + rnd() * 0.3})`;
    g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, r = 1 + rnd() * 4; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  // рельеф: та же картинка в оттенках серого (царапины — вмятины)
  const b = document.createElement('canvas'); b.width = b.height = S; const bg = b.getContext('2d');
  bg.filter = 'grayscale(1) contrast(1.6)'; bg.drawImage(c, 0, 0); const bt = new THREE.CanvasTexture(b); bt.wrapS = bt.wrapT = THREE.RepeatWrapping;
  return { map: t, bump: bt };
}
// кристалл: сеть трещин/граней (ярко-белые жилы на золоте) — emissiveMap
function crystalTexture(THREE) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), rnd = mulberry(819002);
  const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#d08a10'); gr.addColorStop(0.5, '#ffb829'); gr.addColorStop(1, '#c47a08');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {                                    // светлые/тёмные «линзы» внутри
    const x = rnd() * S, y = rnd() * S, r = 15 + rnd() * 70, q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, rnd() < 0.55 ? 'rgba(255,240,170,0.45)' : 'rgba(120,60,0,0.4)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // точки + связи с ближайшими соседями = сеть граней (как триангуляция)
  const P = []; for (let i = 0; i < 60; i++) P.push([rnd() * S, rnd() * S]);
  for (let pass = 0; pass < 3; pass++) {                             // 3 копии по тору → бесшовно
    g.strokeStyle = pass === 0 ? 'rgba(255,200,80,0.35)' : pass === 1 ? 'rgba(255,236,160,0.75)' : 'rgba(255,255,235,0.95)';
    g.lineWidth = pass === 0 ? 6 : pass === 1 ? 2.2 : 0.8; if (pass === 0) g.filter = 'blur(3px)'; else g.filter = 'none';
    for (const [x, y] of P) {
      const near = []; for (const [u, v] of P) for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) { const uu = u + ox * S, vv = v + oy * S, dd = (uu - x) ** 2 + (vv - y) ** 2; if (dd > 1) near.push([dd, uu, vv]); }
      near.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x, y); g.lineTo(near[k][1], near[k][2]); g.stroke(); }
    }
  }
  g.filter = 'none';
  for (let i = 0; i < 260; i++) { const x = rnd() * S, y = rnd() * S, r = 0.5 + rnd() * 1.6; g.fillStyle = `rgba(255,255,230,${0.4 + rnd() * 0.6})`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }  // блёстки
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
// маленькая «студия» для отражений металла: тёмный купол + тёплые/холодные софтбоксы
function studioEnv(THREE, renderer) {
  const sc = new THREE.Scene(), B = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), B(0x07080d)));
  const box = (c, p, s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(...p); m.scale.set(...s); m.lookAt(0, 0, 0); sc.add(m); };
  box(0xffd070, [0, 6, 4], [8, 3, 1]); box(0x9fb4ff, [-7, 1, -3], [3, 6, 1]); box(0xffffff, [6, 3, -4], [2.5, 2.5, 1]); box(0x3a2a14, [0, -7, 0], [10, 10, 1]); box(0xc8d4ff, [3, -2, 7], [4, 1.2, 1]);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(sc, 0.03); pm.dispose(); return rt.texture;
}

// ---------- геометрия ----------
// слияние BufferGeometry (non-indexed: position/normal/uv)
function merge(THREE, list) {
  let n = 0; const gs = list.map(g => { const q = g.index ? g.toNonIndexed() : g; if (!q.attributes.normal) q.computeVertexNormals(); n += q.attributes.position.count; return q; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
  for (const q of gs) { const c = q.attributes.position.count; pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3);
    if (q.attributes.uv) uv.set(q.attributes.uv.array, o * 2); o += c; }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  m.computeBoundingSphere(); return m;
}
// точка сечения: угол θ (0 → +Z, грань), радиус r, позиция x
const P3 = (THREE, x, th, r) => new THREE.Vector3(x, r * Math.sin(th), r * Math.cos(th));
const VTX = k => Math.PI / 6 + k * Math.PI / 3;      // вершины шестигранника
const FACE = k => k * Math.PI / 3;                   // центры граней

// Матрица «локальная плита → грань k»: локально X вдоль оси, Y поперёк грани, Z наружу (нормаль)
function faceMatrix(THREE, k, apo) {
  const th = FACE(k), n = new THREE.Vector3(0, Math.sin(th), Math.cos(th)), t = new THREE.Vector3(0, Math.cos(th), -Math.sin(th));
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), t, n); m.setPosition(n.clone().multiplyScalar(apo)); return m;
}
// контур со скошенными углами (окно/вставка)
function chamfer(THREE, x0, y0, x1, y1, c, hole) {
  const pts = [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]];
  const s = hole ? new THREE.Path() : new THREE.Shape(); s.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) s.lineTo(...pts[i]); s.closePath(); return s;
}
// кристаллическая грань: сетка с джиттером, нормали плоские (фасетки), чуть выпуклая
function facetSheet(THREE, w, l, nx, ny, rnd, bulge) {
  const V = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const edge = i === 0 || j === 0 || i === nx || j === ny, x = (i / nx - 0.5) * l + (edge ? 0 : (rnd() - 0.5) * l / nx * 0.7), y = (j / ny - 0.5) * w + (edge ? 0 : (rnd() - 0.5) * w / ny * 0.7);
    V.push([x, y, edge ? 0 : bulge * (0.4 + rnd() * 0.6)]); }
  const pos = [], uv = [];
  const push = (a) => { pos.push(...V[a]); uv.push(V[a][0] * 0.9 + 0.5, V[a][1] * 0.9 + 0.5); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (rnd() < 0.5) { push(a); push(b); push(d); push(a); push(d); push(c); } else { push(a); push(b); push(c); push(b); push(d); push(c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
// гранёная пирамида-кристалл: основание шестигранник r, длина h, промежуточные кольца с джиттером
function crystalSpike(THREE, r, h, dir, x0, rnd) {
  const rings = [[r, 0], [r * 0.82, h * 0.28], [r * 0.5, h * 0.62], [0.0, h]], pos = [], uv = [];
  const ring = rings.map(([rr, hh], i) => { const pts = []; for (let k = 0; k < 6; k++) { const j = i === 0 || i === 3 ? 0 : (rnd() - 0.5) * 0.12; const p = P3(THREE, x0 + dir * hh * (1 + (i && i < 3 ? (rnd() - 0.5) * 0.08 : 0)), VTX(k) + j * 0.4, rr * (1 + j)); pts.push(p); } return pts; });
  const push = (p, u, v) => { pos.push(p.x, p.y, p.z); uv.push(u, v); };
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) { const a = ring[i][k], b = ring[i][(k + 1) % 6], c = ring[i + 1][k], d = ring[i + 1][(k + 1) % 6], u0 = k / 6, u1 = (k + 1) / 6, v0 = i / 3, v1 = (i + 1) / 3;
    if (dir < 0) { push(a, u0, v0); push(b, u1, v0); push(d, u1, v1); push(a, u0, v0); push(d, u1, v1); push(c, u0, v1); }
    else { push(a, u0, v0); push(d, u1, v1); push(b, u1, v0); push(a, u0, v0); push(c, u0, v1); push(d, u1, v1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
// шестигранное кольцо-бандаж вдоль X: внешний радиус ro, внутренний ri, ширина w, фаска b
function hexRing(THREE, x, ro, ri, w, b) {
  const sh = new THREE.Shape(), hole = new THREE.Path();
  for (let k = 0; k <= 6; k++) { const a = VTX(k % 6); const f = k ? 'lineTo' : 'moveTo'; sh[f](-ro * Math.cos(a), ro * Math.sin(a)); hole[f](-ri * Math.cos(a), ri * Math.sin(a)); }
  sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth: w - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -(w - 2 * b) / 2); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); return g;
}
const box = (THREE, sx, sy, sz, m) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.applyMatrix4(m); return g; };
// гранёная звезда: вершина в центре, 10 граней-«лучей» с ребром по середине (как чеканка на эскизе)
function facetStar(THREE, ro, ri, h) { const pos = [], O = [0, 0, h];
  const pt = i => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? ri : ro; return [Math.cos(a) * r, Math.sin(a) * r, 0]; };
  for (let i = 0; i < 10; i++) { const a = pt(i), b = pt(i + 1); pos.push(...O, ...a, ...b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g; }
function ravenShape(THREE, R) { const P = [[0.78,0.42],[0.5,0.5],[0.42,0.66],[0.28,0.72],[0.12,0.66],[0.04,0.5],[-0.1,0.4],[-0.4,0.28],[-0.62,0.1],[-0.95,-0.32],[-0.7,-0.3],[-0.5,-0.22],[-0.3,-0.22],[-0.12,-0.3],[-0.06,-0.55],[-0.14,-0.66],[0.12,-0.66],[0.06,-0.5],[0.08,-0.3],[0.2,-0.52],[0.32,-0.62],[0.3,-0.48],[0.22,-0.28],[0.3,-0.05],[0.3,0.2],[0.44,0.36]]; const s = new THREE.Shape(); P.forEach(([x, y], i) => i ? s.lineTo(x * R, y * R) : s.moveTo(x * R, y * R)); s.closePath(); return s; }
function ravenGeo(THREE, R, h) { const g = new THREE.ExtrudeGeometry(ravenShape(THREE, R), { depth: h, bevelEnabled: true, bevelThickness: h * 0.4, bevelSize: R * 0.025, bevelSegments: 2 }); return g; }
function starShape(THREE, ro, ri) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? ri : ro; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; }

let TEMPLATE = null, ENV = null;
function build(THREE, opts) {
  const rnd = mulberry(819819), M4 = () => new THREE.Matrix4(), v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const ft = frameTexture(THREE), ct = crystalTexture(THREE);
  if (!ENV && opts.renderer) { try { ENV = studioEnv(THREE, opts.renderer); } catch (_) { ENV = null; } }
  ft.map.repeat.set(1.6, 1.6); ft.bump.repeat.set(1.6, 1.6);
  const mat = {
    frame: new THREE.MeshStandardMaterial({ color: 0xd0d0da, map: ft.map, bumpMap: ft.bump, bumpScale: 0.014, metalness: 0.75, roughness: 0.42, envMap: ENV, envMapIntensity: 1.5 }),
    inset: new THREE.MeshStandardMaterial({ color: 0x55565e, map: ft.map, bumpMap: ft.bump, bumpScale: 0.02, metalness: 0.7, roughness: 0.65, envMap: ENV, envMapIntensity: 0.8 }),
    bolt: new THREE.MeshStandardMaterial({ color: 0x8e8f98, metalness: 0.95, roughness: 0.32, envMap: ENV, envMapIntensity: 1.3 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0xffc23a, map: ct, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 1.15, metalness: 0.35, roughness: 0.18, flatShading: true, envMap: ENV, envMapIntensity: 1.6 }),
    spike: new THREE.MeshPhysicalMaterial({ color: 0xffcf55, map: ct, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 0.95, metalness: 0.2, roughness: 0.08, flatShading: true, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.9, envMap: ENV, envMapIntensity: 2.0 }),
    core: new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    coin: new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xc98a10, emissiveIntensity: 0.75, metalness: 0.85, roughness: 0.3, envMap: ENV, envMapIntensity: 1.8 }),
    star: new THREE.MeshStandardMaterial({ color: 0x120c06, emissive: 0x000000, emissiveIntensity: 0, metalness: 0.5, roughness: 0.35, envMap: ENV, envMapIntensity: 2.2 }),
    trim: new THREE.MeshBasicMaterial({ color: 0xffd34d }),
    edges: new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  const G = { frame: [], inset: [], bolt: [], crystal: [], spike: [], core: [], coin: [], star: [], trim: [] }, edgeGeo = [];
  const apoF = R * Math.cos(Math.PI / 6), apoC = RC * Math.cos(Math.PI / 6), faceW = R, faceWC = RC, T = 0.055;   // толщина плиты рамы
  const coinFaces = [0, 3];

  // 1) кристаллическое ядро: 6 гранёных листов
  for (let k = 0; k < 6; k++) { const g = facetSheet(THREE, faceWC, HALF * 2, 10, 3, rnd, 0.028); g.applyMatrix4(faceMatrix(THREE, k, apoC)); G.crystal.push(g); }
  { const g = new THREE.CylinderGeometry(RC * 0.7, RC * 0.7, HALF * 2.05, 6, 1); g.rotateZ(-Math.PI / 2); G.core.push(g); }   // внутреннее свечение

  // 2) плиты рамы на гранях с окнами
  for (let k = 0; k < 6; k++) {
    const sh = chamfer(THREE, -HALF, -faceW / 2, HALF, faceW / 2, 0.0, false), big = coinFaces.includes(k), hw = faceW / 2 - 0.07;
    const holes = big ? [chamfer(THREE, -0.4, -hw, 0.4, hw, 0.12, true), chamfer(THREE, -0.72, -hw + 0.04, -0.52, hw - 0.04, 0.05, true), chamfer(THREE, 0.52, -hw + 0.04, 0.72, hw - 0.04, 0.05, true)]
                      : [chamfer(THREE, -0.7, -hw, -0.12, hw, 0.08, true), chamfer(THREE, 0.12, -hw, 0.7, hw, 0.08, true)];
    sh.holes.push(...holes);
    const g = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1, curveSegments: 1 });
    g.applyMatrix4(faceMatrix(THREE, k, apoF - T)); G.frame.push(g);
    // вставки на плите (как на эскизе: прямоугольные утопленные пластины, решётки)
    const fm = faceMatrix(THREE, k, apoF + 0.004);
    for (const sx of [-1, 1]) {
      if (big) { G.inset.push(box(THREE, 0.07, 0.11, 0.012, M4().multiplyMatrices(fm, M4().makeTranslation(sx * 0.46, hw * 0.55, 0))));
                 G.inset.push(box(THREE, 0.07, 0.11, 0.012, M4().multiplyMatrices(fm, M4().makeTranslation(sx * 0.46, -hw * 0.55, 0)))); }
      else G.inset.push(box(THREE, 0.16, 0.05, 0.012, M4().multiplyMatrices(fm, M4().makeTranslation(sx * 0.41, faceW * 0.38, 0))));
    }
    // золотые светящиеся кромки окон (тонкие полосы у краёв = «свет течёт из щели»)
    const lip = (x0, x1, y) => G.trim.push(box(THREE, x1 - x0, 0.006, 0.006, M4().multiplyMatrices(faceMatrix(THREE, k, apoF - T * 0.5), M4().makeTranslation((x0 + x1) / 2, y, 0))));
    if (big) { lip(-0.28, 0.28, hw + 0.002); lip(-0.28, 0.28, -hw - 0.002); } else { lip(-0.62, -0.2, hw + 0.002); lip(0.2, 0.62, hw + 0.002); }
  }
  // 3) угловые балки на рёбрах (с фаской) + заклёпки вдоль
  for (let k = 0; k < 6; k++) {
    const th = VTX(k), m = M4().makeRotationX(Math.PI / 2 - th); m.setPosition(P3(THREE, 0, th, R - 0.02));
    G.frame.push(box(THREE, HALF * 2, 0.085, 0.1, m));
    G.inset.push(box(THREE, HALF * 1.7, 0.03, 0.03, M4().multiplyMatrices(M4().makeTranslation(0, 0, 0).setPosition(P3(THREE, 0, th, R + 0.045)), M4().makeRotationX(Math.PI / 2 - th))));
    for (let i = 0; i < 7; i++) { const x = -0.6 + i * 0.2; if (Math.abs(x) < 0.05) continue; const bg = new THREE.CylinderGeometry(0.014, 0.016, 0.02, 6); bg.applyMatrix4(M4().makeRotationX(Math.PI / 2 - th)); bg.translate(x, ...[P3(THREE, 0, th, R + 0.052)].map(p => [p.y, p.z]).flat()); G.bolt.push(bg); }
  }
  // 4) бандажи: два торцевых воротника (толстые) + два тонких пояса у центрального окна
  const collar = (x, s) => {
    G.frame.push(hexRing(THREE, x, R + 0.075, RC * 0.98, 0.17, 0.02));
    G.inset.push(hexRing(THREE, x + s * 0.1, R + 0.035, RC * 0.9, 0.05, 0.008));          // ступенька к пирамиде
    G.trim.push(hexRing(THREE, x - s * 0.088, R + 0.04, R + 0.025, 0.008, 0));            // золотая нить на стыке
    for (let k = 0; k < 6; k++) {                                                          // накладки + болты на гранях воротника
      const fm = faceMatrix(THREE, k, (R + 0.075) * Math.cos(Math.PI / 6) + 0.006);
      G.inset.push(box(THREE, 0.1, 0.16, 0.014, M4().multiplyMatrices(fm, M4().makeTranslation(x, 0, 0))));
      G.frame.push(box(THREE, 0.05, 0.08, 0.018, M4().multiplyMatrices(fm, M4().makeTranslation(x, 0, 0.01))));
      for (const dy of [-0.2, 0.2]) { const bg = new THREE.CylinderGeometry(0.017, 0.019, 0.025, 6); bg.rotateX(Math.PI / 2); bg.applyMatrix4(M4().multiplyMatrices(fm, M4().makeTranslation(x, dy, 0.008))); G.bolt.push(bg); }
    }
  };
  collar(-HALF - 0.04, -1); collar(HALF + 0.04, 1);
  for (const x of [-0.45, 0.45]) {
    G.frame.push(hexRing(THREE, x, R + 0.045, RC * 0.98, 0.09, 0.014));
    for (let k = 0; k < 6; k++) { const fm = faceMatrix(THREE, k, (R + 0.045) * Math.cos(Math.PI / 6) + 0.004); const bg = new THREE.CylinderGeometry(0.013, 0.015, 0.02, 6); bg.rotateX(Math.PI / 2); bg.applyMatrix4(M4().multiplyMatrices(fm, M4().makeTranslation(x, 0, 0))); G.bolt.push(bg); }
  }
  // 5) пирамиды-кристаллы на торцах (+ внутренняя светящаяся сердцевина, + яркие рёбра)
  for (const s of [-1, 1]) {
    const x0 = s * (HALF + 0.13), sp = crystalSpike(THREE, RC * 0.98, 0.7, s, x0, rnd); G.spike.push(sp);
    edgeGeo.push(new THREE.EdgesGeometry(sp, 12));
    const cg = new THREE.ConeGeometry(RC * 0.5, 0.55, 6, 1); cg.rotateZ(s > 0 ? -Math.PI / 2 : Math.PI / 2); cg.translate(x0 + s * 0.26, 0, 0); G.core.push(cg);
  }
  // яркие рёбра граней ядра
  for (const g of G.crystal) edgeGeo.push(new THREE.EdgesGeometry(g, 8));
  // 6) монета со звездой — на двух противоположных гранях (видна с обеих сторон)
  for (const k of coinFaces) {
    const fm = faceMatrix(THREE, k, apoC + 0.012);
    const disc = new THREE.CylinderGeometry(0.175, 0.175, 0.028, 48); disc.rotateX(Math.PI / 2); disc.translate(0, 0, 0.014); disc.applyMatrix4(fm); G.coin.push(disc);
    const rim = new THREE.TorusGeometry(0.168, 0.012, 8, 48); rim.translate(0, 0, 0.03); rim.applyMatrix4(fm); G.coin.push(rim);
    const rim2 = new THREE.TorusGeometry(0.138, 0.005, 6, 48); rim2.translate(0, 0, 0.03); rim2.applyMatrix4(fm); G.coin.push(rim2);
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, n = new THREE.BoxGeometry(0.006, 0.016, 0.01); n.rotateZ(a); n.translate(Math.cos(a) * 0.153, Math.sin(a) * 0.153, 0.03); n.applyMatrix4(fm); G.coin.push(n); }   // насечки
    const st = ravenGeo(THREE, 0.13, 0.02); st.translate(0, 0, 0.03); st.applyMatrix4(fm); G.star.push(st);
  }
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  for (const [k, list] of Object.entries(G)) { if (!list.length) continue; const m = new THREE.Mesh(merge(THREE, list), mat[k]); m.name = 'capsule-' + k; if (k === 'core') m.renderOrder = 1; if (k === 'spike') m.renderOrder = 2; body.add(m); }
  { let n = 0; for (const e of edgeGeo) n += e.attributes.position.count; const a = new Float32Array(n * 3); let o = 0; for (const e of edgeGeo) { a.set(e.attributes.position.array, o * 3); o += e.attributes.position.count; }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(a, 3)); const ln = new THREE.LineSegments(eg, mat.edges); ln.renderOrder = 3; ln.name = 'capsule-edges'; body.add(ln); }
  body.scale.setScalar(1 / CAPSULE_LEN);       // шаблон: длина = 1 ед.
  root.name = 'loot-capsule-B'; root.userData = { capsule: true, mats: mat };
  return root;
}

/** Клон шаблона капсулы (длина 1 ед. по X). Масштабируй снаружи. */
export function lootCapsuleMesh(THREE, opts = {}) {
  if (!TEMPLATE) TEMPLATE = build(THREE, opts);
  const g = TEMPLATE.clone(); g.userData = { capsule: true, phase: Math.random() * TAU, spin: 0.35 + Math.random() * 0.1 };
  g.rotation.set(0, Math.random() * TAU, 0.22);
  return g;
}
/** Анимация: медленное вращение вокруг оси капсулы + покачивание. */
export function updateLootCapsule(g, dt, t) {
  const u = g.userData, b = g.children[0]; if (!b) return;
  b.rotation.x += u.spin * dt;                        // крутится вокруг длинной оси — грани ловят свет
  g.rotation.y += 0.12 * dt;
  g.position.y = (u.baseY || 0) + Math.sin(t * 0.9 + u.phase) * (u.bob || 0);
}
/** Общий пульс свечения граней (вызывать раз в кадр). */
export function pulseLootCapsules(t) { if (!TEMPLATE) return; const m = TEMPLATE.userData.mats, p = 0.5 + 0.5 * Math.sin(t * 2.2);
  m.crystal.emissiveIntensity = 1.0 + 0.3 * p; m.spike.emissiveIntensity = 0.85 + 0.3 * p; m.core.opacity = 0.45 + 0.2 * p; m.edges.opacity = 0.65 + 0.3 * p; }
