// Бродячие стражи Wardspike — общая логика сервера hunt-room (авторитет) и справка для клиента.
// Капитан 2026-10-31 (t658u/t659u/t660u): 16 штук, сетка 4×4 на торе L (шаг L/4 = 12000), по одному на ячейку.
// Сервер ведёт позиции, HP, смерть/возврат и цель агро; клиенты только рисуют и стреляют по ним.
// Без лута. В безопасной зоне не атакуют. Убийство игрока — обычная гибель сессии (выбыл до следующей).
(function (root) {
  'use strict';
  var C = (typeof module !== 'undefined' && module.exports) ? require('./cosmos.js') : root.Cosmos;
  // t916u рычаг 3: сетка от числа охотников — ≤ HUNTERS_SMALL (4) охотников → 3×3 = 9 бродяг (шаг 16000), больше → 4×4 = 16.
  // env ROAM_N=3|4 фиксирует сетку (ROAM_N=4 — прежнее поведение). N/STEP/COUNT ниже — справочные для сетки 4×4.
  var HUNTERS_SMALL = 4, N_SMALL = 3, N_BIG = 4;
  var envN = (typeof process !== 'undefined' && process.env) ? Math.floor(Number(process.env.ROAM_N)) : NaN;
  function gridFor(hunters) { if (envN >= 1 && envN <= 8) return envN; return (+hunters || 0) <= HUNTERS_SMALL ? N_SMALL : N_BIG; }
  var N = 4, STEP = C.L / N, AMP = 0.3, ZJ = 0.2, LEASH = 2500, RESPAWN_MS = 90000;
  var HP = C.GUARD_HP, SPEED = C.GUARD_SPEED, WANDER = C.GUARD_SPEED * 0.45, AGGRO = C.AGGRO_RADIUS || 1200;   // t1381u: 1200 → SPOT 1860, LOSE 2232
  // t865u (капитан): «замечать игрока чуть раньше и сразу выдвигаться в нападение».
  // SPOT — радиус обнаружения (только бродячие) ≈1.55×AGGRO: заметил → сразу цель и полный ход SPEED к игроку;
  // огонь — только когда цель ≤ AGGRO (дальность плазмы), первый выстрел сразу при входе (cd 0). env ROAM_SPOT / C.ROAM_SPOT.
  var envSpot = (typeof process !== 'undefined' && process.env) ? Number(process.env.ROAM_SPOT) : NaN;
  var SPOT = Math.max(AGGRO, Number.isFinite(envSpot) && envSpot > 0 ? envSpot : (C.ROAM_SPOT || Math.round(AGGRO * 1.55)));
  var STANDOFF = 70, LOSE = Math.max(AGGRO * 1.6, Math.round(SPOT * 1.2)), HOME_OK = 120, MAX_HIT_DMG = C.DMG_PLAYER * 2;
  // огонь (t661u): каденс как у стража клада (C.GUARD_FIRE ±20%), первый выстрел сразу с агро; разброс как GUARD_SPREAD клиента.
  // Сервер решает КОГДА страж стреляет и с каким разбросом → 'roam-fire' всем: цель и зрители рисуют один и тот же заряд.
  var FIRE = C.GUARD_FIRE || 0.45, SPREAD = 0.16, MAX_FIRE_PER_STEP = 6;
  var idOf = function (k) { return 'wardspike#' + (k < 9 ? '0' : '') + (k + 1); };
  // seed — сид комнаты: у всех клиентов этой сессии одна и та же раскладка (и она же на сервере)
  function make(seed, grid) {
    var list = [], N = grid >= 1 ? Math.floor(grid) : 4, STEP = C.L / N;
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
      var k = i * N + j, r = C.rngFor('wardspike-roam|' + (seed || '') + '|' + k);
      var A = AMP * STEP, w = WANDER / A;
      var o = { k: k, id: idOf(k), name: 'Wardspike ' + (k + 1), cx: (i + 0.5) * STEP, cy: (j + 0.5) * STEP, cz: (r() - 0.5) * 2 * C.Z_SOFT * ZJ,
        A: A, wx: w * (0.8 + r() * 0.2), wy: w * (0.55 + r() * 0.2), wz: w * 0.3, px: r() * 6.283, py: r() * 6.283, pz: r() * 6.283,
        clk: r() * 1000, jit: r() * 6.283, hp: HP, max: HP, deadUntil: 0, target: null, returning: false, x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 0, vx: 0, vy: 0, vz: 0 };
      anchor(o); o.x = o.ax; o.y = o.ay; o.z = o.az;
      list.push(o);
    }
    list.grid = N; list.step = STEP;
    return list;
  }
  // точка патруля (Лиссажу в своей ячейке, ±AMP·шаг) — замирает, пока страж в бою
  function anchor(o) {
    o.ax = C.wrap(o.cx + Math.sin(o.clk * o.wx + o.px) * o.A);
    o.ay = C.wrap(o.cy + Math.sin(o.clk * o.wy + o.py) * o.A);
    o.az = o.cz + Math.sin(o.clk * o.wz + o.pz) * o.A * 0.08;
  }
  function moveTo(o, tx, ty, tz, sp, dt) {
    var dx = C.wdelta(o.x, tx), dy = C.wdelta(o.y, ty), dz = tz - o.z, d = Math.hypot(dx, dy, dz), s = Math.min(d, sp * dt);
    if (d > 1e-3) { o.vx = dx / d * s / dt; o.vy = dy / d * s / dt; o.vz = dz / d * s / dt; o.x = C.wrap(o.x + dx / d * s); o.y = C.wrap(o.y + dy / d * s); o.z += dz / d * s; }
    else { o.vx = o.vy = o.vz = 0; }
    return d;
  }
  var leashD = function (o) { return Math.hypot(C.wdelta(o.ax, o.x), C.wdelta(o.ay, o.y), o.z - o.az); };
  // один шаг сервера. hunters — живые охотники [{ address, x, y, z }], safe(p) — в безопасной зоне.
  // → события [{ t: 'aggro'|'calm'|'spawn'|'fire', k, target?, in?, j? }]
  // fire: in — сдвиг выстрела внутри шага (сек от начала шага), j — разброс [jx,jy,jz] (одинаковый у всех клиентов)
  function step(list, dt, now, hunters, safe, rnd) {
    var ev = []; rnd = rnd || Math.random;
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.deadUntil) {
        if (now < o.deadUntil) continue;
        o.deadUntil = 0; o.hp = o.max; o.target = null; o.returning = false; anchor(o); o.x = o.ax; o.y = o.ay; o.z = o.az;
        ev.push({ t: 'spawn', k: o.k }); continue;
      }
      var tgt = null;
      if (o.target) for (var h = 0; h < hunters.length; h++) if (hunters[h].address === o.target) { tgt = hunters[h]; break; }
      if (o.target && (!tgt || safe(tgt) || C.dist(o, tgt) > LOSE || leashD(o) > LEASH)) {
        if (tgt && leashD(o) > LEASH) o.returning = true;
        ev.push({ t: 'calm', k: o.k, target: o.target, why: !tgt ? 'gone' : safe(tgt) ? 'safe' : o.returning ? 'leash' : 'lost' });
        o.target = null; tgt = null;
      }
      if (!o.target && !o.returning) {   // ближайший охотник в радиусе обнаружения SPOT (t865u), не в безопасной зоне
        var best = null, bd = SPOT;
        for (var q = 0; q < hunters.length; q++) { var p = hunters[q]; if (safe(p)) continue; var d = C.dist(o, p); if (d <= bd) { bd = d; best = p; } }
        if (best) { o.target = best.address; tgt = best; o.cd = 0; ev.push({ t: 'aggro', k: o.k, target: best.address }); }
      }
      if (tgt) {   // заметил → полным ходом SPEED к цели, на подходе — кружит на STANDOFF, как страж клада
        var a = o.jit + now / 1000 * 0.35;
        moveTo(o, C.wrap(tgt.x + Math.cos(a) * STANDOFF), C.wrap(tgt.y + Math.sin(a) * STANDOFF), (tgt.z || 0) + Math.sin(a * 2) * 14, SPEED, dt);
        // вне дальности огня (SPOT…AGGRO) — только сближение, без выстрелов; cd 0 → первый залп сразу при входе в AGGRO
        if (C.dist(o, tgt) > AGGRO) { o.cd = 0; continue; }
        // залпы этого шага: первый — сразу после входа в AGGRO (cd 0), дальше каденс FIRE ±20%
        var tf = Math.max(0, o.cd || 0), nf = 0;
        while (tf <= dt && nf < MAX_FIRE_PER_STEP) {
          var r3 = function () { return Math.round((rnd() - 0.5) * SPREAD * 1000) / 1000; };
          ev.push({ t: 'fire', k: o.k, target: o.target, in: tf, j: [r3(), r3(), r3()] });
          tf += FIRE * (0.8 + rnd() * 0.4); nf++;
        }
        o.cd = Math.max(0, tf - dt);
      } else {
        o.cd = 0;
        var far = leashD(o) > HOME_OK;
        if (!far) { o.returning = false; o.clk += dt; anchor(o); }
        moveTo(o, o.ax, o.ay, o.az, far ? SPEED * 0.55 : Math.max(WANDER * 1.5, 1), dt);
      }
    }
    return ev;
  }
  // попадание игрока: { ok, hp, killed } | { ok:false, why }
  function hit(o, dmg, now) {
    if (!o || o.deadUntil) return { ok: false, why: 'dead' };
    dmg = Math.max(1, Math.min(MAX_HIT_DMG, Math.floor(+dmg || C.DMG_PLAYER)));
    o.hp = Math.max(0, o.hp - dmg);
    if (o.hp > 0) return { ok: true, hp: o.hp, dmg: dmg, killed: false };
    o.deadUntil = now + RESPAWN_MS; o.cd = 0; o.target = null; o.returning = false; o.vx = o.vy = o.vz = 0;
    return { ok: true, hp: 0, dmg: dmg, killed: true, respawnMs: RESPAWN_MS };
  }
  var r1 = function (v) { return Math.round(v * 10) / 10; };
  // компактный снимок: [k, x, y, z, vx, vy, vz, hp, alive(0/1), target|null, respawnLeftMs]
  function snap(list, now) {
    return list.map(function (o) { return [o.k, r1(o.x), r1(o.y), r1(o.z), r1(o.vx), r1(o.vy), r1(o.vz), o.hp, o.deadUntil ? 0 : 1, o.target, o.deadUntil ? Math.max(0, o.deadUntil - now) : 0]; });
  }
  var api = { N: N, COUNT: N * N, STEP: STEP, LEASH: LEASH, RESPAWN_MS: RESPAWN_MS, HP: HP, SPEED: SPEED, AGGRO: AGGRO, SPOT: SPOT, LOSE: LOSE, STANDOFF: STANDOFF, MAX_HIT_DMG: MAX_HIT_DMG, FIRE: FIRE, SPREAD: SPREAD,
    HUNTERS_SMALL: HUNTERS_SMALL, gridFor: gridFor, idOf: idOf, make: make, anchor: anchor, step: step, hit: hit, snap: snap, leashD: leashD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Roamers = api;
})(typeof window !== 'undefined' ? window : globalThis);
