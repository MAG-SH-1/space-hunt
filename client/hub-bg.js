// t707u: живой космос за хабом / меню / гибелью / итогами — пока игрок не летит охоту.
// Тихо: туманность, далёкие звёзды с медленным дрейфом, тёмная планета с ободом, слабый «Eye» вдали.
// Свой canvas #hubBg (2D, ≤30 fps, DPR ≤1.5); вне меню — скрыт и rAF остановлен. Без ассетов.
(function () {
  const c = document.getElementById('hubBg'); if (!c) return;
  let ctx = null;
  const OUT = ['mainMenu', 'roleBox', 'soundBox', 'statsBox', 'profileBox', 'authBox', 'ticketBox', 'start', 'summary', 'deathBox', 'mintBox', 'mintReveal'];   // t751u + t973u ticketBox
  let W = 0, H = 0, dpr = 1, neb = null, stars = [], on = false, raf = 0, last = 0, t = 0, shoot = null, nextShoot = 6;
  const rnd = (a, b) => a + Math.random() * (b - a);
  // t1882u: after Xaman / backgrounding the 2D context or bitmap can be lost and paint mid-grey.
  // Re-acquire, resize and restart the loop; if the context is gone, hide the canvas so the dark CSS fallback shows.
  function acquire() {
    try {
      if (ctx && !(ctx.isContextLost && ctx.isContextLost())) return ctx;
    } catch (_) {}
    ctx = null;
    try { ctx = c.getContext('2d'); } catch (_) { ctx = null; }
    try { if (ctx && ctx.isContextLost && ctx.isContextLost()) ctx = null; } catch (_) { ctx = null; }
    return ctx;
  }
  function hideBitmap() { c.style.visibility = 'hidden'; }
  function showBitmap() { c.style.visibility = ''; }
  function buildNebula() {
    const s = 0.5, w = Math.max(2, (W * s) | 0), h = Math.max(2, (H * s) | 0);
    neb = document.createElement('canvas'); neb.width = w; neb.height = h;
    const g = neb.getContext('2d');
    if (!g) { neb = null; return; }
    const blobs = [[0.22, 0.30, 0.55, '0,122,40', 0.13], [0.70, 0.22, 0.50, '0,111,135', 0.22], [0.55, 0.70, 0.60, '15,35,40', 0.30],   // t712u X3: Xahau grn2 / teal2 / ink
      [0.12, 0.78, 0.40, '0,122,40', 0.10], [0.86, 0.60, 0.35, '0,196,232', 0.08], [0.40, 0.48, 0.30, '232,244,246', 0.04]];
    for (const [x, y, r, col, a] of blobs) {
      const R = r * Math.max(w, h), gr = g.createRadialGradient(x * w, y * h, 0, x * w, y * h, R);
      gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.5, `rgba(${col},${a * 0.45})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    // пыль-волокна: мелкие полупрозрачные пятна вдоль диагонали
    for (let i = 0; i < 140; i++) {
      const k = Math.random(), x = (0.05 + 0.9 * k) * w + rnd(-0.12, 0.12) * w, y = (0.85 - 0.6 * k) * h + rnd(-0.1, 0.1) * h, r = rnd(6, 40) * s * 2;
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(160,200,255,0.025)'); gr.addColorStop(1, 'rgba(160,200,255,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  function buildStars() {
    stars = []; const n = Math.min(420, Math.round(W * H / 3800));
    for (let i = 0; i < n; i++) { const z = Math.random(); stars.push({ x: Math.random() * W, y: Math.random() * H, z, r: 0.35 + z * z * 1.3, a: 0.25 + z * 0.65, tw: rnd(0.4, 1.6), ph: rnd(0, 6.28), hue: Math.random() < 0.12 ? (Math.random() < 0.5 ? '255,220,170' : '170,210,255') : '235,242,255' }); }
  }
  function viewSize() {   // t1466u: CSS-пиксели видимой области, не меньше самого canvas
    const vv = window.visualViewport;
    const w = Math.max(innerWidth || 0, c.clientWidth || 0, vv ? Math.round(vv.width) : 0);
    const h = Math.max(innerHeight || 0, c.clientHeight || 0, vv ? Math.round(vv.height) : 0);
    return [Math.max(1, w), Math.max(1, h)];
  }
  function resize(force) {   // t1466u: setTransform каждый вызов — контекст 2D сбрасывается после Xaman/фона
    if (!acquire()) { hideBitmap(); return false; }
    const nextDpr = Math.min(devicePixelRatio || 1, 1.5);
    const [nextW, nextH] = viewSize();
    const bw = Math.round(nextW * nextDpr), bh = Math.round(nextH * nextDpr);
    const sizeChanged = force || c.width !== bw || c.height !== bh;
    dpr = nextDpr; W = nextW; H = nextH;
    if (sizeChanged) { c.width = bw; c.height = bh; if (!acquire()) { hideBitmap(); return false; } buildNebula(); buildStars(); }
    try {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#03080a';
      ctx.fillRect(0, 0, W, H);
      showBitmap();
      return true;
    } catch (_) {
      ctx = null;
      hideBitmap();
      return false;
    }
  }
  function recover() {   // t1882u: new 2D context, new bitmap, restart the draw loop
    ctx = null; neb = null; W = 0;
    const ok = resize(true);
    if (ok && on) { last = 0; if (!raf) raf = requestAnimationFrame(draw); }
    return ok;
  }
  function planet() {
    const R = Math.max(W, H) * 0.34, cx = W * 0.86, cy = H * 1.02 - Math.sin(t * 0.02) * 4;
    ctx.save();
    const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R);
    body.addColorStop(0, '#0f2328'); body.addColorStop(0.7, '#071418'); body.addColorStop(1, '#03080a');
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    // обод — свет звезды слева сверху
    ctx.globalCompositeOperation = 'lighter';
    const rim = ctx.createRadialGradient(cx + R * 0.18, cy + R * 0.22, R * 0.92, cx, cy, R * 1.04);
    rim.addColorStop(0, 'rgba(0,196,232,0)'); rim.addColorStop(0.8, 'rgba(0,196,232,0.10)'); rim.addColorStop(1, 'rgba(0,196,232,0)');
    ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(cx, cy, R * 1.05, 0, Math.PI * 2); ctx.fill();
    // кольцо
    ctx.strokeStyle = 'rgba(138,160,168,0.10)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, cy, R * 1.55, R * 0.22, -0.28, Math.PI * 0.98, Math.PI * 2.02); ctx.stroke();
    ctx.strokeStyle = 'rgba(138,160,168,0.05)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(cx, cy, R * 1.42, R * 0.19, -0.28, Math.PI * 0.98, Math.PI * 2.02); ctx.stroke();
    ctx.restore();
  }
  function eye() {   // далёкий Eye — слабое кольцо с «зрачком», медленно пульсирует
    const x = W * 0.16, y = H * 0.2, r = Math.min(W, H) * 0.035, p = 0.75 + 0.25 * Math.sin(t * 0.6);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 4); halo.addColorStop(0, `rgba(255,215,90,${0.10 * p})`); halo.addColorStop(1, 'rgba(255,215,90,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,220,130,${0.22 * p})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.45, t * 0.05, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(255,240,200,${0.45 * p})`; ctx.beginPath(); ctx.arc(x, y, r * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function draw(now) {
    raf = on ? requestAnimationFrame(draw) : 0;
    if (!on) return;
    try {
      if (!acquire()) { hideBitmap(); return; }
      if (now - last < 33) return;
      if (!resize()) return;
      const dt = Math.min(0.1, (now - last) / 1000 || 0.033); last = now; t += dt;
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#03080a'); bg.addColorStop(1, '#050d10');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      if (neb) {   // туманность медленно «дышит» и смещается
        const ox = Math.sin(t * 0.013) * W * 0.03, oy = Math.cos(t * 0.011) * H * 0.02, k = 1.08 + 0.02 * Math.sin(t * 0.02);
        ctx.save(); ctx.globalAlpha = 0.9 + 0.1 * Math.sin(t * 0.05);
        ctx.drawImage(neb, -W * (k - 1) / 2 + ox, -H * (k - 1) / 2 + oy, W * k, H * k); ctx.restore();
      }
      for (const s of stars) {
        s.x -= (2 + s.z * 7) * dt; if (s.x < -2) { s.x = W + 2; s.y = Math.random() * H; }
        const a = s.a * (0.75 + 0.25 * Math.sin(t * s.tw + s.ph));
        ctx.fillStyle = `rgba(${s.hue},${a.toFixed(3)})`;
        if (s.r > 1.1) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(s.x, s.y, s.r * 1.6, s.r * 1.6);
      }
      eye(); planet();
      // редкая тихая падающая звезда
      nextShoot -= dt;
      if (!shoot && nextShoot <= 0) { shoot = { x: rnd(0.3, 0.9) * W, y: rnd(0, 0.35) * H, vx: -rnd(260, 380), vy: rnd(60, 120), life: 0.9 }; nextShoot = rnd(10, 18); }
      if (shoot) {
        shoot.life -= dt; shoot.x += shoot.vx * dt; shoot.y += shoot.vy * dt;
        const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18);
        g.addColorStop(0, `rgba(220,240,255,${0.5 * Math.max(0, shoot.life)})`); g.addColorStop(1, 'rgba(220,240,255,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18); ctx.stroke();
        if (shoot.life <= 0) shoot = null;
      }
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
      showBitmap();
    } catch (_) {
      ctx = null;
      hideBitmap();
      raf = 0;
    }
  }
  const vis = id => { const e = document.getElementById(id); return !!e && e.style.display !== 'none' && e.style.display !== ''; };
  // t1296u: окна поверх лобби — тоже фон хаба (dock-wait, FAQ, сектор полон, выход, «What's new» на атрибуте hidden)
  const OUT2 = ['dockWaitBox', 'sectorFullBox', 'leaveBox'], OUTH = ['faqBox', 'whatsNewBox'];
  const visH = id => { const e = document.getElementById(id); return !!e && !e.hidden && e.style.display !== 'none'; };
  function want() {
    const h = window.__hunt, S = h && h.S;
    const live = !!(S && S.started && !S.ended && !S.dead);
    if (live && typeof h.seatConfirmed === 'function' && h.seatConfirmed()) return false;   // t2631b: confirmed seat in flight — never the lobby cover
    if (document.body.classList.contains('loading')) return true;   // t746u: экран загрузки — тот же фон
    if (document.body.classList.contains('buyticket')) return true;   // t1799: unpaid ticket cover keeps the lobby bg even if the modal is mid-update
    if (vis('authBox')) return true;
    if (vis('ticketBox')) return true;   // t973u: любой билет — хаб-фон, без проблеска 3D
    if (!(S && S.started && !S.ended)) return true;   // t1296u: вне сессии всегда фон лобби — сектор/HUD не видны до «Играть»
    if (!OUT.some(vis) && !OUT2.some(vis) && !OUTH.some(visH)) return false;
    return !live;   // ☰ меню во время живой охоты — без фона, видно сектор
  }
  function set(v) {
    if (v === on) return; on = v;
    document.body.classList.toggle('hubbg', on);
    if (on) { recover(); }
    else { if (raf) { try { cancelAnimationFrame(raf); } catch (_) {} raf = 0; } }
  }
  function onView(forceRecover) {
    if (!on) { W = 0; return; }
    if (forceRecover) recover();
    else { resize(); if (on && !raf) raf = requestAnimationFrame(draw); }
  }
  addEventListener('resize', () => onView(false));
  addEventListener('orientationchange', () => setTimeout(() => onView(true), 120));
  addEventListener('pageshow', () => onView(true));
  addEventListener('focus', () => onView(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) onView(true); });
  if (window.visualViewport) visualViewport.addEventListener('resize', () => onView(false));
  c.addEventListener('contextlost', ev => { try { ev.preventDefault(); } catch (_) {} ctx = null; hideBitmap(); W = 0; raf = 0; });
  c.addEventListener('contextrestored', () => recover());
  set(want());   // t746u: сразу, без задержки 150 мс — фон под логотипом с первого кадра
  setInterval(() => set(want()), 150);
  window.__hubBg = { get on() { return on; }, set, want, recover };
})();
