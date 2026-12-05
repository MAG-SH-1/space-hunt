// Планета Eye: детальная «меркурианская» поверхность (t803u) — процедурно, без чужих ассетов.
// Референс Pixabay GIF «Mercury» — только для глаз. Сине-стальные равнины + светлые охристые плато,
// сотни кратеров с лучами, большой бассейн-«глаз» (кольца + зрачок) — идентичность Eye.
// Карта цвета + карта высот (bump) + френелевская атмосфера + медленное вращение.

function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// 3D value noise (без швов на сфере)
function makeNoise(rnd) {
  const P = new Uint8Array(512), V = new Float32Array(256);
  for (let i = 0; i < 256; i++) { P[i] = i; V[i] = rnd(); }
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const t = P[i]; P[i] = P[j]; P[j] = t; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const h = (x, y, z) => V[P[P[P[x & 255] + (y & 255)] + (z & 255)]];
  const f = t => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi, u = f(xf), v = f(yf), w = f(zf);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
             l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
  };
}

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x;

let cache = null;
/** {map, bumpMap} — CanvasTexture'ы; THREE передаётся, чтобы модуль не тянул импорт. */
export function eyeSurfaceTextures(THREE, opts = {}) {
  if (cache) return cache;
  const W = opts.w || 2048, H = W / 2, NW = W / 2, NH = H / 2;
  const rnd = mulberry(803013188);
  const n1 = makeNoise(rnd), n2 = makeNoise(rnd);
  const fbm = (n, x, y, z, o) => { let s = 0, a = 0.5, fr = 1; for (let i = 0; i < o; i++) { s += a * n(x * fr, y * fr, z * fr); fr *= 2.03; a *= 0.5; } return s; };
  // палитра: сталь-синий (низины) → серо-голубой → слоновая кость/охра (плато) — ближе к белому Eye
  const DEEP = [38, 58, 118], BLUE = [78, 104, 168], GREY = [150, 158, 176], TAN = [206, 178, 128], IVORY = [236, 226, 200];
  // 1) базовый слой: шум на сфере в половинном разрешении
  const base = document.createElement('canvas'); base.width = NW; base.height = NH;
  const bh = document.createElement('canvas'); bh.width = NW; bh.height = NH;
  const id = base.getContext('2d').createImageData(NW, NH), hd = bh.getContext('2d').createImageData(NW, NH);
  for (let j = 0; j < NH; j++) {
    const lat = (0.5 - (j + 0.5) / NH) * Math.PI, cl = Math.cos(lat), y = Math.sin(lat);
    for (let i = 0; i < NW; i++) {
      const lon = ((i + 0.5) / NW) * Math.PI * 2, x = cl * Math.cos(lon), z = cl * Math.sin(lon);
      const warp = fbm(n2, x * 2 + 7, y * 2, z * 2, 3) * 1.6;
      const m = fbm(n1, x * 2.2 + warp, y * 2.2 + warp, z * 2.2, 6);          // крупные провинции
      const d = fbm(n2, x * 14, y * 14, z * 14, 4);                           // мелкая фактура
      const mm = fbm(n1, x * 6 + 3, y * 6, z * 6, 4);                         // средние пятна
      const t = sat((m - 0.36) * 2.6 + (mm - 0.5) * 0.9);
      let c = t < 0.35 ? mix(DEEP, BLUE, t / 0.35) : t < 0.6 ? mix(BLUE, GREY, (t - 0.35) / 0.25) : t < 0.85 ? mix(GREY, TAN, (t - 0.6) / 0.25) : mix(TAN, IVORY, (t - 0.85) / 0.15);
      const k = 0.7 + d * 0.6;
      const p = (j * NW + i) * 4;
      id.data[p] = c[0] * k; id.data[p + 1] = c[1] * k; id.data[p + 2] = c[2] * k; id.data[p + 3] = 255;
      const hv = 90 + m * 80 + d * 60; hd.data[p] = hd.data[p + 1] = hd.data[p + 2] = hv; hd.data[p + 3] = 255;
    }
  }
  base.getContext('2d').putImageData(id, 0, 0); bh.getContext('2d').putImageData(hd, 0, 0);
  const col = document.createElement('canvas'); col.width = W; col.height = H;
  const hgt = document.createElement('canvas'); hgt.width = W; hgt.height = H;
  const g = col.getContext('2d'), gh = hgt.getContext('2d');
  g.imageSmoothingQuality = gh.imageSmoothingQuality = 'high';
  g.drawImage(base, 0, 0, W, H); gh.drawImage(bh, 0, 0, W, H);
  // 2) кратеры: эллипс по широте (компенсация растяжения равнопромежуточной проекции), с переносом через край
  const ell = (ctx, x, y, rx, ry, fill) => { for (const ox of [-W, 0, W]) { ctx.beginPath(); ctx.ellipse(x + ox, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); } };
  const radial = (ctx, x, y, r, stops) => { for (const ox of [-W, 0, W]) { const gr = ctx.createRadialGradient(x + ox, y, 0, x + ox, y, r); for (const [o, c] of stops) gr.addColorStop(o, c); ctx.fillStyle = gr; ctx.fillRect(x + ox - r, y - r, r * 2, r * 2); } };
  const crater = (x, y, r, bright, rays) => {
    const lat = (0.5 - y / H) * Math.PI, sx = 1 / Math.max(0.18, Math.cos(lat));
    g.save(); g.translate(x, y); g.scale(sx, 1); gh.save(); gh.translate(x, y); gh.scale(sx, 1);
    if (rays) {   // светлые лучи выброса (как у молодых кратеров Меркурия)
      const nr = 10 + (rnd() * 14 | 0);
      for (let k = 0; k < nr; k++) {
        const a = rnd() * Math.PI * 2, len = r * (3 + rnd() * 6), w = r * (0.12 + rnd() * 0.25);
        const gr = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
        gr.addColorStop(0, `rgba(240,240,255,${0.35 * bright})`); gr.addColorStop(1, 'rgba(240,240,255,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(Math.cos(a + 1.57) * w, Math.sin(a + 1.57) * w); g.lineTo(Math.cos(a) * len, Math.sin(a) * len); g.lineTo(Math.cos(a - 1.57) * w, Math.sin(a - 1.57) * w); g.fill();
      }
      radial(g, 0, 0, r * 2.4, [[0, `rgba(235,240,255,${0.5 * bright})`], [1, 'rgba(235,240,255,0)']]);
    }
    const off = r * 0.18;   // свет сверху-слева: тень на дне у верхнего-левого вала, блик на нижнем-правом
    radial(g, 0, 0, r * 1.3, [[0, 'rgba(14,18,36,0.18)'], [0.7, 'rgba(14,18,36,0.12)'], [0.86, `rgba(250,244,226,${0.16 * bright + 0.05})`], [1, 'rgba(0,0,0,0)']]);
    radial(g, -off, -off, r * 0.9, [[0, 'rgba(8,10,24,0.28)'], [0.8, 'rgba(8,10,24,0.18)'], [1, 'rgba(8,10,24,0)']]);
    radial(g, off * 1.6, off * 1.6, r * 0.75, [[0.55, 'rgba(255,248,230,0)'], [0.85, `rgba(255,248,230,${0.22 * bright})`], [1, 'rgba(255,248,230,0)']]);
    radial(gh, 0, 0, r * 1.3, [[0, 'rgba(50,50,50,0.5)'], [0.6, 'rgba(70,70,70,0.4)'], [0.82, 'rgba(225,225,225,0.55)'], [1, 'rgba(128,128,128,0)']]);
    if (r > 10) { radial(g, off, off, r * 0.2, [[0, 'rgba(255,250,235,0.3)'], [1, 'rgba(255,250,235,0)']]); radial(gh, 0, 0, r * 0.2, [[0, 'rgba(200,200,200,0.5)'], [1, 'rgba(128,128,128,0)']]); }   // центральная горка
    g.restore(); gh.restore();
  };
  const sizes = [[2600, 0.8, 2.5], [900, 2.5, 6], [260, 6, 14], [60, 14, 30], [10, 30, 70]];
  for (const [cnt, rmin, rmax] of sizes) for (let i = 0; i < cnt * W / 2048; i++) {
    const y = H * (0.06 + rnd() * 0.88), r = (rmin + rnd() * (rmax - rmin)) * W / 2048;
    crater(rnd() * W, y, r * (0.6 + rnd() * rnd() * 1.2), 0.3 + rnd() * 0.7, r > 3 && rnd() < 0.1);
  }
  // 3) бассейн-«Глаз»: светлое кольцевое плато (как Калорис на референсе) + тёмный зрачок
  const ex = W * 0.3, ey = H * 0.4, er = W * 0.05;
  g.save(); g.translate(ex, ey); g.scale(1 / Math.cos((0.5 - 0.4) * Math.PI), 1);
  gh.save(); gh.translate(ex, ey); gh.scale(1 / Math.cos((0.5 - 0.4) * Math.PI), 1);
  radial(g, 0, 0, er * 1.5, [[0, 'rgba(240,222,180,0.7)'], [0.5, 'rgba(226,200,150,0.5)'], [1, 'rgba(226,200,150,0)']]);
  for (const [k, a] of [[1.05, 0.2], [0.82, 0.16], [0.6, 0.14]]) {   // концентрические валы
    g.lineWidth = er * 0.025; g.strokeStyle = `rgba(255,248,226,${a})`; g.beginPath(); g.arc(0, 0, er * k, 0, Math.PI * 2); g.stroke();
    gh.lineWidth = er * 0.05; gh.strokeStyle = `rgba(230,230,230,${a})`; gh.beginPath(); gh.arc(0, 0, er * k, 0, Math.PI * 2); gh.stroke();
  }
  radial(g, 0, 0, er * 0.36, [[0, 'rgba(18,28,70,0.92)'], [0.6, 'rgba(40,62,130,0.7)'], [1, 'rgba(60,90,160,0)']]);   // зрачок
  radial(g, -er * 0.1, -er * 0.12, er * 0.07, [[0, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);            // блик
  radial(gh, 0, 0, er * 0.36, [[0, 'rgba(30,30,30,0.8)'], [1, 'rgba(128,128,128,0)']]);
  g.restore(); gh.restore();
  for (let i = 0; i < 160; i++) {   // мелкие кратеры поверх бассейна
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * er * 1.3; crater(ex + Math.cos(a) * d * 1.05, ey + Math.sin(a) * d, (1 + rnd() * 3) * W / 2048, 0.6, false);
  }
  { // мелкое зерно реголита (светлые/тёмные точки) — детализация вблизи
    const im = g.getImageData(0, 0, W, H), D = im.data;
    for (let p = 0; p < D.length; p += 4) { const v = (rnd() - 0.5) * 34 + (rnd() < 0.004 ? 70 : 0); D[p] = sat((D[p] + v) / 255) * 255; D[p + 1] = sat((D[p + 1] + v) / 255) * 255; D[p + 2] = sat((D[p + 2] + v * 1.1) / 255) * 255; }
    g.putImageData(im, 0, 0);
  }
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(hgt);
  for (const t of [map, bumpMap]) { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; }
  cache = { map, bumpMap };
  return cache;
}

/** Френелевская атмосфера: тонкий светящийся ободок (бело-голубой), прозрачный в центре. */
export function eyeAtmosphereMaterial(THREE, color = 0xbcd2ff, power = 4.2, strength = 0.9, edgeSoft = 0) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPow: { value: power }, uStr: { value: strength }, uEdge: { value: edgeSoft } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPow; uniform float uStr; uniform float uEdge; varying vec3 vN; varying vec3 vV;
      void main(){ float ndv = abs(dot(normalize(vN), normalize(vV))); float f = pow(1.0 - ndv, uPow); float edge = uEdge > 1e-5 ? smoothstep(0.0, uEdge, ndv) : 1.0; gl_FragColor = vec4(uColor, f*uStr*edge); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
  });
}
