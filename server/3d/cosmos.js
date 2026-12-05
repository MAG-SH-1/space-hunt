// Космическая охота · мир из starmap Odin's Eye (данные/вдохновение: https://odinseyes.io/cosmos).
// Чистая логика без Three.js: позиции звёзд, клад, охрана, бой, доки. Работает в браузере и в Node (require).
(function (root) {
  'use strict';
  var L = 48000;                // сторона плоского тора ×20 (ещё ×2; капитан)
  var Z_SOFT = 12000;           // высота сектора (±); с миром ×2
  var EYE = 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb';
  var DEFAULT_HOME = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
  var SHOP_RADIUS = 1400;       // t980u: док; Eye ≈8×ворон (~1232), запас снаружи (?shopRadius=)
  var AGGRO_RADIUS = 1200;      // агро = R_HIT, до корпуса стража (равнозначно огню) (?aggroRadius=); t1381u: 420→1200
  var GUARD_SPEED = 42;         // скорость подхода после агро (½ от прежних 85) (?guardSpeed=)
  // t1405u: лёгкий боковой зигзаг стража в бою. Амплитуда 12–20, смена стороны каждые ≈0.8–1.2 с.
  // Треугольник, не синус: пиковая скорость 2·amp/half не выше GUARD_SPEED (для amp 20 half ≥ 0.95 с).
  var GUARD_JINK_AMP_MIN = 12, GUARD_JINK_AMP_MAX = 20, GUARD_JINK_HALF_MIN = 0.8, GUARD_JINK_HALF_MAX = 1.2;
  // t1407u: при агро стая расходится — кольцо стойки 120–180, равные слоты 2π·i/N, медленное вращение 0.35 рад/с. Зигзаг t1405 как был.
  var GUARD_STANDOFF_MIN = 120, GUARD_STANDOFF_STEP = 30, GUARD_STANDOFF_MAX = 180, GUARD_SLOT_SPIN = 0.35;
  function guardStandoff(i) { return GUARD_STANDOFF_MIN + ((i || 0) % 3) * GUARD_STANDOFF_STEP; }
  function guardSlotAngle(i, n, t) { n = Math.max(1, n || 1); return (Math.PI * 2 * (i || 0)) / n + (t || 0) * GUARD_SLOT_SPIN; }
  function guardChasePose(i, n, t, jit, speed) {
    var ang = guardSlotAngle(i, n, t), rr = guardStandoff(i), j = guardJink(ang, jit, i, t, speed);
    return { ang: ang, rr: rr, x: Math.cos(ang) * rr + j.x, y: Math.sin(ang) * rr + j.y, z: Math.sin(ang * 2) * 14 + j.z, j: j };
  }
  function guardJink(ang, jit, i, t, speed) {
    speed = speed > 0 ? speed : GUARD_SPEED;
    var u = (((jit || 0) / (Math.PI * 2)) + (i || 0) * 0.17) % 1; if (u < 0) u += 1;
    var amp = GUARD_JINK_AMP_MIN + ((u * 3.1) % 1) * (GUARD_JINK_AMP_MAX - GUARD_JINK_AMP_MIN);
    var half = Math.max(GUARD_JINK_HALF_MIN, (2 * amp) / speed);
    var slack = GUARD_JINK_HALF_MAX - half; if (slack > 0) half += ((u * 5.7) % 1) * slack;
    var period = 2 * half, phase = (t + (jit || 0)) % period; if (phase < 0) phase += period;
    var w = phase <= half ? (-1 + 2 * (phase / half)) : (1 - 2 * ((phase - half) / half));
    var s = amp * w;
    return { x: -Math.sin(ang) * s, y: Math.cos(ang) * s, z: 0, amp: amp, half: half };
  }
  // t1426u: патруль стражей клада — ровная орбита вокруг капсулы, нос по касательной.
  // Радиус: половина ореола/капсулы + длина Wardspike + зазор, не меньше 72.
  // Скорость по дуге = GUARD_SPEED*0.55, угловая ω = v/r одна на всех (и на одного стража).
  var GUARD_HULL_LEN = 8.5;
  var GUARD_PATROL_SPEED = GUARD_SPEED * 0.55;
  var GUARD_PATROL_MIN_R = 72;
  var GUARD_PATROL_CLEAR = 40;
  function lootCapsuleSize(coins) { coins = Math.max(0, +coins || 0); return (6 + Math.sqrt(coins) * 2.2) * 1.6; }
  function guardPatrolRadius(t) {
    var coins = (t && (t.coins0 != null ? t.coins0 : t.coins)) || 0;
    var sz = lootCapsuleSize(coins);
    var half = Math.max(sz * 0.85 / 2, sz / 2);
    return Math.max(GUARD_PATROL_MIN_R, half + GUARD_HULL_LEN + GUARD_PATROL_CLEAR);
  }
  function guardPatrolOmega(rr) { rr = rr > 1 ? rr : GUARD_PATROL_MIN_R; return GUARD_PATROL_SPEED / rr; }
  function guardPatrolSlot(i, n, rot) { n = Math.max(1, n || 1); return (Math.PI * 2 * (i || 0)) / n - (rot || 0); }
  function guardPatrolPose(cx, cy, cz, i, n, rot, rr) {
    var a = guardPatrolSlot(i, n, rot);
    return { a: a, rr: rr, x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr, z: cz, tx: Math.sin(a), ty: -Math.cos(a), tz: 0 };
  }
  var CONTACT_RANGE = 12;       // (устар.) касание стража — тарана больше нет, урон только плазмой
  var GUARD_RESPAWN = 8;        // (устар.) сбитые стражи больше не возвращаются
  // ---- дуэль плазмой: обе стороны бьют зарядами на дистанции до R_HIT ----
  var PLAYER_MAX_HP = 150;      // корпус стартового корабля (?playerHp=)
  var GUARD_HP = 50;            // корпус каждого стража (?guardHp=)
  var DMG_PLAYER = 10;          // урон одного моего заряда по стражу (?dmgOut=)
  var DMG_GUARD = 5;            // урон одного заряда стража по мне (?dmgIn=)
  var R_HIT = 1200;             // урон / PvP до исчезновения плазмы (скорость×жизнь заряда) (?hitRadius=); t1381u: 420→1200, жизнь заряда = R_HIT / скорость
  var GUARD_FIRE = 0.45;        // сек между выстрелами стража (±20% в бою) (?guardFire=)
  var LOW_HP_FRACTION = 0.25;   // предупреждение: осталось ≤25% корпуса
  var POOL = 1000;              // общий виртуальный пул монет на сессию (книгу)
  var TREASURE_STARS = 24;      // сколько звёзд получают долю клада (меньше — зато далеко друг от друга)
  // ---- безопасная зона, трюм и космический банк ----
  var SAFE_RADIUS = 1500;       // t980u: ≥ поверхности Eye (~1232) + запас; охрана не атакует (?safeRadius=)
  var BANK_BOOKS = 100;         // УСТАРЕЛО (2026-10-27): банк больше не выпускает по книгам — только на старте следующей сессии. Оставлено для совместимости.
  // ---- разброс кладов (тор L=24000, ~35 доков): минимумы ×10 вместе с картой ----
  var MIN_EYE = 5000;           // клад не ближе 5000 к Eye
  var MIN_RAVEN = 3000;         // и не ближе 3000 к любому ворону
  var MIN_GAP = 3800;           // цель: клады не ближе ~3800 друг к другу
  var LIVE_MAX_GAP = 12000;     // t916u рычаг 3: LIVE (пул билетов/леджера) — до ближайшего клада не дальше ~12k (иначе 16–31k пустоты)
  // ---- PvP воронов (онлайн-охота, сервер /ws/hunt) ----
  var PVP_DMG = DMG_PLAYER;     // урон заряда по чужому ворону = урон по стражу (10); сервер режет до этого значения
  // t1364u: зона поражения ВСЕХ кораблей и стражей ×2 по линейному размеру (коробка корпуса + HB_PAD, сфера стража, запасные радиусы).
  // Только попадание: меши, HULL_DIAG, масштаб редкости, размер стража и hunt-hull-boxes.json не меняются. Клиент (main.js) и сервер (hunt-authority / hunt-combat) берут это число.
  var HIT_ZONE_MULT = 2;
  var PVP_HIT = 12;             // заряд попал в корабль ворона, если прошёл ≤12 ед. от корпуса (корабль крупнее стража)
  // ---- личный био-корабль капитана MAG (2026-10-27); попадания — по модели корабля (у всех) ----
  // t1360u: надбавку корпуса сняли. Био-корабль капитана имеет то же max HP, что любой другой игрок на том же
  // корпусе. t1361u: увеличенный размер тоже снят — CAPTAIN_SIZE = 1 (визуал и хитбокс без ×1.5).
  // isCaptainShip остаётся только для выбора био-модели (?baseShip=legacy); скорость и урон не трогали.
  var CAPTAIN_SHIP_ADDR = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
  var CAPTAIN_SIZE = 1;         // t1361u: было 1.5 (био ×1.5); капитан убрал надбавку размера
  var CAPTAIN_HP_MULT = 1;      // t1360u: было 1.25 (Шлюп 150→188); капитан убрал надбавку HP
  function isCaptainShip(a, addr) { addr = addr || CAPTAIN_SHIP_ADDR; return !!a && (addr === 'any' || a === addr); }
  function shipMaxHp(hp, a, addr) { return isCaptainShip(a, addr) ? Math.round(hp * CAPTAIN_HP_MULT) : hp; }
  var WARN_NEAR = 1400;         // предупреждение «⚠ Ворон рядом» с этой дистанции (?warnNear=)
  var WARN_CLOSE = 600;         // ближе — мигает быстрее и ярче
  var COLORS = { eye: 16777215, protocol: 4168703, raven: 3932014, blacklist: 2230538, softflag: 16750120, trusted: 10127103, unchecked: 6977160 };
  var TYPE_RU = { eye: 'Око (Eye)', protocol: 'протокол', raven: 'ворон', blacklist: 'чёрный список (дыра)', softflag: 'мягкий флаг', trusted: 'доверенный', unchecked: 'не проверен' };
  // вес выбора звезды под клад (ворон и Eye — доки, клада нет; чёрный список — реже)
  var TREASURE_W = { unchecked: 1, protocol: 1.6, trusted: 0.8, softflag: 0.6, blacklist: 0.25 };

  function fnv1a(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
  function mix(h) { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function rngFor(key) { return mulberry32(mix(fnv1a(key))); }
  function u01(addr, axis) { return mix(fnv1a('cosmos-pos-v1|' + axis + '|' + addr)) / 4294967296; }

  function wrap(v) { if (v >= 0 && v < L) return v; v = ((v % L) + L) % L; return v >= L ? 0 : v; }
  function wdelta(a, b) { var d = b - a; d -= L * Math.round(d / L); return d; }
  function dist(a, b) { return Math.hypot(wdelta(a.x, b.x), wdelta(a.y, b.y), (b.z || 0) - (a.z || 0)); }

  // Позиция = хеш адреса. Один и тот же адрес — всегда одно место. Eye — маяк в центре сектора.
  function position(addr) {
    if (addr === EYE) return { x: L / 2, y: L / 2, z: 0 };
    return { x: u01(addr, 'x') * L, y: u01(addr, 'y') * L, z: (u01(addr, 'z') - 0.5) * 2 * Z_SOFT };
  }
  // Равномерный разброс по высоте: слои от −Z_SOFT до +Z_SOFT (и вверх, и вниз), лёгкий джиттер от адреса.
  // Eye остаётся на z=0. Детерминировано: сортировка по адресу.
  function spreadHeights(nodes) {
    var list = nodes.filter(function (n) { return n.address !== EYE; })
      .slice().sort(function (a, b) { return a.address < b.address ? -1 : a.address > b.address ? 1 : 0; });
    var n = list.length; if (!n) return;
    for (var i = 0; i < n; i++) {
      var slot = (i + 0.5) / n;                         // равномерные слои 0..1
      var jit = (u01(list[i].address, 'zjit') - 0.5) / n; // не сбивает соседние слои
      var t = Math.max(0, Math.min(1, slot + jit));
      list[i].z = (t - 0.5) * 2 * Z_SOFT;
    }
    var eye = nodes.filter(function (n) { return n.address === EYE; })[0];
    if (eye) eye.z = 0;
  }
  // ---- случайная вселенная: каждый запуск — свой сид 'rnd:…' → новые XYZ всех звёзд и новые клады ----
  // Раскладка детерминирована от сида (сервер /ws/hunt с тем же сидом строит ту же карту), но сид — свежий случайный.
  var MIN_SEP = 350;            // звёзды не слипаются
  var DOCK_SEP = 900;           // между воронами; от Eye — отдельно MIN_EYE_DOCK
  var MIN_EYE_DOCK = 3500;      // t980u: центр Eye → док ворона не ближе (капитан)
  // ---- сессия: лобби, охота, экстракт, зритель, билет (клиент и сервер читают одни числа) ----
  var LOBBY_MS = 30000;         // окно оплаты билета
  var VERIFY_MS = 20000;        // проверка / допуск перед стартом
  var HUNT_MS = 25 * 60 * 1000; // жёсткий потолок охоты
  var EXTRACT_MS = 60000;       // после нуля — только док и выгрузка
  var CLOCK_WARN_5_MS = 5 * 60 * 1000;
  var SPECTATOR_SPEED = 9;      // зритель и выбывший: ускорение ×9 (было ×3, капитан × ещё 3)
  var TICKET_PRICE = 10;        // вход, если сервер не задал TICKET_PRICE
  var REPAIR_FRACTION = 0.5;    // ремонт один раз за сессию = половина билета
  var JACKPOT_GUARD_HP_X = 10;  // потолок множителя корпуса стража джекпота
  // ---- t916u баланс клад/стражи ----
  var COINS_PER_GUARD = 13;     // рычаг 1: guards = clamp(1..GUARDS_MAX, round(coins / 13))
  var GUARDS_MAX = 8;
  var JACKPOT_MIN_POOL = 100;   // рычаг 2: пул < 100◉ → джекпот не выделяется, всё в мелкие клады
  var JACKPOT_COINS_PER_X = 10; // рычаг 2: множитель корпуса стража джекпота = clamp(2..10, round(jackCoins / 10))
  var JACKPOT_GUARD_HP_X_MIN = 2;
  function jackpotGuardHpX(coins, cap) {
    cap = cap > 0 ? cap : JACKPOT_GUARD_HP_X;
    return Math.max(Math.min(JACKPOT_GUARD_HP_X_MIN, cap), Math.min(cap, Math.round((+coins || 0) / JACKPOT_COINS_PER_X)));
  }
  function sessionRepairCost(price) {
    var p = price == null ? TICKET_PRICE : Math.max(0, Math.floor(+price || 0));
    return Math.ceil(p * REPAIR_FRACTION);
  }
  function randomSeed() {
    var a = new Uint32Array(2), c = (typeof globalThis !== 'undefined' && globalThis.crypto) || null;
    if (c && c.getRandomValues) c.getRandomValues(a); else { a[0] = (Math.random() * 4294967296) >>> 0; a[1] = (Date.now() ^ (Math.random() * 4294967296)) >>> 0; }
    return 'rnd:' + a[0].toString(16).padStart(8, '0') + a[1].toString(16).padStart(8, '0');
  }
  function isRandomSeed(seed) { return typeof seed === 'string' && seed.indexOf('rnd:') === 0; }
  // Равномерные места воронов на торе: farthest-point по сетке. Eye не трогаем (центр).
  // Высота — узкая полоса, чтобы ближайший сосед считался почти в плоскости и зазоры не «плыли».
  function evenRavenSpots(n, seed) {
    var spots = [];
    if (!(n > 0)) return spots;
    var rng = rngFor('raven-even|' + seed);
    var G = 48, eye = { x: L / 2, y: L / 2, z: 0 }, cands = [], ix, iy;
    for (ix = 0; ix < G; ix++) for (iy = 0; iy < G; iy++) {
      var c = { x: (ix + 0.5) / G * L, y: (iy + 0.5) / G * L, z: 0 };
      if (dist(c, eye) < MIN_EYE_DOCK) continue;
      cands.push(c);
    }
    for (var s = cands.length - 1; s > 0; s--) {
      var j = Math.floor(rng() * (s + 1)), tmp = cands[s]; cands[s] = cands[j]; cands[j] = tmp;
    }
    var chosen = [], zAmp = Math.min(350, L / Math.sqrt(n) * 0.06);
    while (chosen.length < n && cands.length) {
      var bi = 0, bg = -1, i;
      for (i = 0; i < cands.length; i++) {
        var g;
        if (!chosen.length) g = dist(cands[i], eye);
        else {
          g = Infinity;
          for (var k = 0; k < chosen.length; k++) { var d = dist(cands[i], chosen[k]); if (d < g) g = d; }
        }
        if (g > bg) { bg = g; bi = i; }
      }
      var pick = cands.splice(bi, 1)[0];
      pick.z = (rng() - 0.5) * 2 * zAmp;
      chosen.push(pick);
    }
    return chosen;
  }
  // min / median ближайшего соседа среди воронов. ratio ≈ 1 — ровная рассадка, маленький ratio — комки.
  function ravenSpacing(ravens) {
    var gaps = [], i, j;
    for (i = 0; i < ravens.length; i++) {
      var m = Infinity;
      for (j = 0; j < ravens.length; j++) if (i !== j) { var d = dist(ravens[i], ravens[j]); if (d < m) m = d; }
      if (m < Infinity) gaps.push(m);
    }
    gaps.sort(function (a, b) { return a - b; });
    var min = gaps.length ? gaps[0] : 0, median = gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : 0, max = gaps.length ? gaps[gaps.length - 1] : 0;
    return { n: ravens.length, min: min, median: median, max: max, ratio: median > 0 ? min / median : 1 };
  }
  function scatterLayout(nodes, seed) {
    var r = rngFor('layout|' + seed);
    var eye = nodes.filter(function (n) { return n.address === EYE; })[0];
    if (eye) { eye.x = L / 2; eye.y = L / 2; eye.z = 0; }
    // t1233u: docks with a persistent registry slot (dockSlot) are laid out LAST into the largest free gaps, so adding one
    // never moves the bootstrap docks/other nodes of this seed (each round's seed stays random, as before).
    var isLate = function (n) { return n.type === 'raven' && typeof n.dockSlot === 'number' && isFinite(n.dockSlot) && n.address !== EYE; };
    var late = nodes.filter(isLate).sort(function (a, b) { return a.dockSlot - b.dockSlot || (a.address < b.address ? -1 : a.address > b.address ? 1 : 0); });
    var ravens = nodes.filter(function (n) { return n.type === 'raven' && !isLate(n); })
      .slice().sort(function (a, b) { return a.address < b.address ? -1 : a.address > b.address ? 1 : 0; });
    // a late dock that upstream lists as another node type (dockFrom) keeps consuming that node's place in the rest sequence
    // (its rest position is computed and then replaced), so converting it never reshuffles the other nodes of this seed.
    var rest = nodes.filter(function (n) { return n.address !== EYE && (n.type !== 'raven' || (isLate(n) && typeof n.dockFrom === 'string')); })
      .slice().sort(function (a, b) { return a.address < b.address ? -1 : a.address > b.address ? 1 : 0; });
    var spots = evenRavenSpots(ravens.length, seed);
    var placed = eye ? [eye] : [], i, j;
    for (i = 0; i < ravens.length; i++) {
      var sp = spots[i] || { x: r() * L, y: r() * L, z: 0 };
      ravens[i].x = sp.x; ravens[i].y = sp.y; ravens[i].z = sp.z;
      placed.push(ravens[i]);
    }
    var n = rest.length, order = [];
    for (i = 0; i < n; i++) order.push(i);
    for (i = n - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); var t = order[i]; order[i] = order[j]; order[j] = t; }
    for (i = 0; i < n; i++) {
      var nd = rest[i];
      var slot = n ? (order[i] + 0.5) / n : 0.5, jit = n ? (r() - 0.5) / n : 0;
      nd.z = (Math.max(0, Math.min(1, slot + jit)) - 0.5) * 2 * Z_SOFT;
      var best = null, bestGap = -1;
      for (var k = 0; k < 40; k++) {
        var c = { x: r() * L, y: r() * L, z: nd.z }, gap = Infinity, ok = true;
        for (j = 0; j < placed.length; j++) {
          var q = placed[j], need = (q.type === 'raven' || q.type === 'eye') ? DOCK_SEP : MIN_SEP, d = dist(c, q);
          if (d - need < gap) gap = d - need;
          if (d < need) ok = false;
        }
        if (ok) { best = c; break; }
        if (gap > bestGap) { bestGap = gap; best = c; }
      }
      nd.x = best.x; nd.y = best.y; placed.push(nd);
    }
    placeLateDocks(late, placed, seed);
  }
  // t1233u: deterministic farthest-point placement of slotted docks on the same grid as evenRavenSpots, measured to every
  // dock already placed (bootstrap ravens, Eye, earlier slots). Earlier coordinates are never renormalized.
  function placeLateDocks(late, placed, seed) {
    if (!late.length) return;
    var G = 48, eye = { x: L / 2, y: L / 2, z: 0 }, docks = placed.filter(function (q) { return q.type === 'raven' || q.type === 'eye'; }), cands = [], ix, iy, i, k;
    for (ix = 0; ix < G; ix++) for (iy = 0; iy < G; iy++) { var c = { x: (ix + 0.5) / G * L, y: (iy + 0.5) / G * L, z: 0 }; if (dist(c, eye) >= MIN_EYE_DOCK) cands.push(c); }
    for (i = 0; i < late.length; i++) {
      var bi = -1, bg = -1;
      for (k = 0; k < cands.length; k++) { var g = Infinity; for (var j = 0; j < docks.length; j++) { var d = dist(cands[k], docks[j]); if (d < g) g = d; } if (g > bg) { bg = g; bi = k; } }
      var pick = bi >= 0 ? cands.splice(bi, 1)[0] : { x: L / 4, y: L / 4, z: 0 };
      late[i].x = pick.x; late[i].y = pick.y; late[i].z = 0; docks.push(late[i]); placed.push(late[i]);
    }
  }
  function short(a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : '—'; }

  // Сид клада: хеш закрытой книги (если сервер его достал), иначе nowLedger + mode.
  function seedOf(sm) { return sm._ledgerHash ? 'ledger:' + sm._ledgerHash : 'ledger:' + sm.nowLedger + '|' + sm.mode; }

  function docksOf(nodes) { return nodes.filter(function (n) { return n.type === 'raven' || n.type === 'eye'; }); }
  function minDistTo(n, list) { var m = Infinity; for (var i = 0; i < list.length; i++) { var d = dist(n, list[i]); if (d < m) m = d; } return m; }
  // кандидаты под клад: не док, не ближе minEye к Eye и minRaven к воронам. Если мест мало — минимумы мягко ослабляются.
  function treasureCandidates(nodes, need, opts) {
    opts = opts || {}; var docks = docksOf(nodes), eyes = docks.filter(function (d) { return d.type === 'eye'; }), ravens = docks.filter(function (d) { return d.type === 'raven'; });
    var mE = opts.minEye != null ? opts.minEye : MIN_EYE, mR = opts.minRaven != null ? opts.minRaven : MIN_RAVEN;
    var base = nodes.filter(function (n) { return TREASURE_W[n.type] > 0 && !(opts.exclude && opts.exclude(n)); }).slice().sort(function (a, b) { return a.address < b.address ? -1 : 1; });
    for (var k = 0; k < 12; k++) {
      var c = base.filter(function (n) { return minDistTo(n, eyes) >= mE && minDistTo(n, ravens) >= mR; });
      if (c.length >= need * 1.5 || k === 11) return { list: c, minEye: mE, minRaven: mR };
      mE *= 0.9; mR *= 0.9;
    }
  }
  // жадный farthest-point: каждый следующий клад — там, где дальше всего до уже выбранных (и до доков), с лёгким шумом книги
  // t916u рычаг 3: opts.maxGap — «окно» соседства [MIN_GAP … maxGap]: после первого клада следующий берётся среди звёзд,
  // у которых ближайший клад в этом окне (дальше всего внутри окна); нет таких — прежний farthest-point. Доводка окна не ломает.
  function spreadPick(cand, K, r, taken, docks, opts) {
    var maxGap = opts && opts.maxGap > 0 ? opts.maxGap : 0, minGap = opts && opts.minGap != null ? opts.minGap : MIN_GAP;
    var inWin = function (d) { return d >= minGap && d <= maxGap; };
    var keyed = cand.map(function (n) { return { n: n, k: Math.pow(r(), 1 / TREASURE_W[n.type]), dT: Infinity, dD: minDistTo(n, docks) }; });
    var pick = [], fixed = (taken || []).slice();
    keyed.forEach(function (o) { o.dT = minDistTo(o.n, fixed); });
    while (pick.length < K && keyed.length) {
      var bi = -1, bs = -1, any = pick.length || fixed.length, win = !!(maxGap && any);
      if (win) { win = false; for (var w = 0; w < keyed.length; w++) if (inWin(keyed[w].dT)) { win = true; break; } }
      for (var i = 0; i < keyed.length; i++) { var o = keyed[i];
        if (win && !inWin(o.dT)) continue;
        var sc = (any ? Math.min(o.dT, o.dD * 1.6) : o.dD) * (0.85 + 0.3 * o.k);
        if (sc > bs) { bs = sc; bi = i; } }
      var p = keyed.splice(bi, 1)[0]; pick.push(p.n);
      keyed.forEach(function (o) { var d = dist(o.n, p.n); if (d < o.dT) o.dT = d; });
    }
    // доводка: самый «тесный» клад переносим на свободную звезду, если от этого растёт минимальный зазор
    var rest = keyed.map(function (o) { return o.n; });
    for (var it = 0; it < 120 && pick.length > 1 && rest.length; it++) {
      var all = fixed.concat(pick), wi = -1, wd = Infinity;
      pick.forEach(function (n, i) { var d = minDistTo(n, all.filter(function (q) { return q !== n; })); if (d < wd) { wd = d; wi = i; } });
      var others = all.filter(function (q) { return q !== pick[wi]; }), bj = -1, bd = wd;
      // окно maxGap: после переноса у каждого клада сосед ≤ maxGap (иначе перенос не берём)
      var keepsWin = function (n) { if (!maxGap) return true; var set = others.concat([n]); if (set.length < 2) return true;
        for (var q = 0; q < set.length; q++) { if (fixed.indexOf(set[q]) >= 0) continue; if (minDistTo(set[q], set.filter(function (x) { return x !== set[q]; })) > maxGap) return false; } return true; };
      rest.forEach(function (n, j) { var dn = minDistTo(n, others); if (maxGap && dn > maxGap) return; var d = Math.min(dn, minDistTo(n, docks) * 2.5); if (d > bd + 1 && keepsWin(n)) { bd = d; bj = j; } });
      if (bj < 0) break;
      var tmp = pick[wi]; pick[wi] = rest[bj]; rest[bj] = tmp;
    }
    return pick;
  }
  function makeTreasure(n, c, pool, avg) {
    // t916u (рычаг 1): стражи от абсолютной суммы монет, не от доли раскладки → ~12–15◉ на стража, 1…8 на клад.
    var guards = Math.max(1, Math.min(GUARDS_MAX, Math.round(c / COINS_PER_GUARD)));
    var per = n.type === 'blacklist' ? 5 : n.type === 'softflag' ? 4 : 3;     // пираты чёрного списка злее
    n.treasure = { coins: c, coins0: c, share: c / pool, guards: guards, guards0: guards, perGuard: per + Math.floor(c / 60), attempts: 0 };
    return n.treasure;
  }
  function splitCoins(pool, n, r) {
    var raw = []; for (var i = 0; i < n; i++) { var x = r(); raw.push(0.15 + x * x * x * 4); } // тяжёлый хвост: немного жирных кладов
    var sum = raw.reduce(function (a, b) { return a + b; }, 0);
    var exact = raw.map(function (w) { return w / sum * pool; }), coins = exact.map(Math.floor);
    var rest = pool - coins.reduce(function (a, b) { return a + b; }, 0);
    exact.map(function (e, i) { return { i: i, f: e - coins[i] }; }).sort(function (a, b) { return b.f - a.f; }).slice(0, rest).forEach(function (o) { coins[o.i]++; });
    return coins;
  }
  function assignTreasure(nodes, seed, opts) {
    opts = opts || {}; var pool = opts.pool || POOL, K = opts.stars || TREASURE_STARS;
    var r = rngFor('treasure|' + seed);
    var cc = treasureCandidates(nodes, K, opts);
    var pick = spreadPick(cc.list, Math.min(K, cc.list.length), r, null, docksOf(nodes));
    var coins = splitCoins(pool, pick.length, r), avg = pool / pick.length;
    pick.forEach(function (n, i) { makeTreasure(n, coins[i], pool, avg); });
    pick._minEye = cc.minEye; pick._minRaven = cc.minRaven;
    return pick;
  }
  // фактические минимумы раскладки (для HUD/тестов)
  function placementStats(world, list) {
    list = list || world.treasures.filter(function (n) { return n.treasure && n.treasure.coins > 0; });
    var docks = docksOf(world.nodes), eyes = docks.filter(function (d) { return d.type === 'eye'; }), ravens = docks.filter(function (d) { return d.type === 'raven'; });
    var gap = Infinity, me = Infinity, mr = Infinity;
    list.forEach(function (n, i) { me = Math.min(me, minDistTo(n, eyes)); mr = Math.min(mr, minDistTo(n, ravens)); for (var j = i + 1; j < list.length; j++) gap = Math.min(gap, dist(n, list[j])); });
    return { count: list.length, minGap: gap, minEye: me, minRaven: mr };
  }
  // ---- безопасная зона ----
  function safeAt(world, pos, home, radius) {
    radius = radius || SAFE_RADIUS;
    if (home && dist(pos, home) <= radius) return { node: home, isHome: true, d: dist(pos, home) };
    if (world.eye && dist(pos, world.eye) <= radius) return { node: world.eye, isEye: true, d: dist(pos, world.eye) };
    return null;
  }
  // разгрузка трюма: только у родного ворона или Eye (в радиусе дока)
  function unloadDock(world, pos, home, radius) {
    radius = radius || SHOP_RADIUS; var a = home ? dist(pos, home) : Infinity, b = world.eye ? dist(pos, world.eye) : Infinity;
    if (a > radius && b > radius) return null;
    return a <= b ? { node: home, isHome: true, d: a } : { node: world.eye, isEye: true, d: b };
  }
  // ---- космический банк ----
  // bank = { pending: [{ coins, atBook }], books: N, lastLedger } — books растёт на 1 за каждую новую закрытую книгу Xahau (bankLedger, живой поток)
  function newBank() { return { pending: [], books: 0, released: 0, lastLedger: null }; }
  function bankDeposit(bank, coins) { if (coins > 0) bank.pending.push({ coins: coins, atBook: bank.books }); return coins; }
  function bankPool(bank) { return bank.pending.reduce(function (a, p) { return a + p.coins; }, 0); }
  function bankCloseBook(bank, n) { bank.books += n == null ? 1 : n; return bank.books; }
  // живой пульс Xahau: новая закрытая (validated) книга index → books += сколько новых книг закрылось с прошлого раза.
  // Первый вызов только запоминает номер. Возвращает число добавленных книг.
  function bankLedger(bank, index) {
    index = Number(index); if (!(index > 0)) return 0;
    var last = Number(bank.lastLedger);
    if (!(last > 0)) { bank.lastLedger = index; return 0; }
    var d = index - last; if (d <= 0) return 0;
    bank.lastLedger = index; bank.books += d; return d;
  }
  // сколько книг до ближайшего выпуска (null — банк пуст)
  function bankNextIn(bank, books) {
    books = books || BANK_BOOKS; if (!bank.pending.length) return null;
    var first = Math.min.apply(null, bank.pending.map(function (p) { return p.atBook; }));
    return Math.max(0, books - (bank.books - first));
  }
  // созревшие (≥ books книг) взносы → сумма к раздаче; убирает их из pending
  function bankDue(bank, books) {
    books = books || BANK_BOOKS; var due = 0;
    bank.pending = bank.pending.filter(function (p) { if (bank.books - p.atBook >= books) { due += p.coins; return false; } return true; });
    return due;
  }
  // раздать монеты банка на новые дальние звёзды (без живого клада, вдали от доков и других кладов)
  function releaseBank(world, coins, seed, opts) {
    if (!(coins > 0)) return [];
    opts = opts || {};
    var live = world.treasures.filter(function (n) { return n.treasure && n.treasure.coins > 0; });
    var sites = Math.max(1, Math.min(opts.maxSites || 4, Math.floor(coins / 25) || 1));
    var cc = treasureCandidates(world.nodes, sites, { minEye: opts.minEye, minRaven: opts.minRaven, exclude: function (n) { return n.treasure && n.treasure.coins > 0; } });
    var r = rngFor('bank|' + seed + '|' + coins);
    var pick = spreadPick(cc.list, Math.min(sites, cc.list.length), r, live, docksOf(world.nodes));
    if (!pick.length) return [];
    var cs = splitCoins(coins, pick.length, r), avg = POOL / TREASURE_STARS;
    pick.forEach(function (n, i) { makeTreasure(n, cs[i], POOL, avg); n.treasure.fromBank = true; if (world.treasures.indexOf(n) < 0) world.treasures.push(n); });
    return pick;
  }
  // Пул билетов на карту: 80% — несколько мелких кладов, 20% — один джекпот (корпус стража × guardHpX).
  // Монеты, которым не нашлось звезды, дописываются на уже поставленный клад пула, чтобы сумма не терялась.
  function placeTicketPool(world, split, seed, opts) {
    opts = opts || {};
    split = split || {};
    var smallCoins = Math.max(0, Math.floor(+split.small || 0));
    var jackCoins = Math.max(0, Math.floor(+split.jackpot || 0));
    // t916u рычаг 2: малый пул — без джекпота (иначе 2◉ под 3×500 HP); выше порога — корпус от монет джекпота.
    if (jackCoins && smallCoins + jackCoins < (opts.jackpotMinPool != null ? opts.jackpotMinPool : JACKPOT_MIN_POOL)) { smallCoins += jackCoins; jackCoins = 0; }
    var guardHpX = jackpotGuardHpX(jackCoins, opts.guardHpX || JACKPOT_GUARD_HP_X);   // opts.guardHpX — потолок
    var pool = smallCoins + jackCoins || 1;
    var out = { small: [], jackpot: null, placed: 0, unplaced: smallCoins + jackCoins, guardHpX: 0 };
    function takeSites(coins, count, tag) {
      if (!(coins > 0) || !(count > 0)) return [];
      var live = world.treasures.filter(function (n) { return n.treasure && n.treasure.coins > 0; });
      var cc = treasureCandidates(world.nodes, count, { exclude: function (n) { return !!(n.treasure && n.treasure.coins > 0); } });
      var r = rngFor('tickets|' + seed + '|' + tag + '|' + coins);
      var pick = spreadPick(cc.list, Math.min(count, cc.list.length), r, live, docksOf(world.nodes), { maxGap: opts.maxGap != null ? opts.maxGap : LIVE_MAX_GAP });
      if (!pick.length) return [];
      var cs = splitCoins(coins, pick.length, r), avg = coins / pick.length;
      pick.forEach(function (n, i) {
        makeTreasure(n, cs[i], pool, avg);
        n.treasure.fromTickets = true;
        if (world.treasures.indexOf(n) < 0) world.treasures.push(n);
      });
      return pick;
    }
    // t916u рычаг 3: при малом пуле — больше мелких кладов (было 1–2 клада на 1–4 билета): ≥8◉ → 2, ≥16◉ → 3…6 (~12◉ на клад), ≥80◉ → 6…12.
    var nSmall = 1;
    if (smallCoins >= 80) nSmall = Math.min(12, Math.max(6, Math.round(smallCoins / 40)));
    else if (smallCoins >= 16) nSmall = Math.min(6, Math.max(3, Math.round(smallCoins / 12)));
    else if (smallCoins >= 8) nSmall = 2;
    nSmall = Math.max(1, Math.min(nSmall, smallCoins || 1));
    out.small = smallCoins ? takeSites(smallCoins, nSmall, 'small') : [];
    var jack = jackCoins ? takeSites(jackCoins, 1, 'jackpot') : [];
    if (jack.length) {
      var jt = jack[0].treasure;
      jt.jackpot = true;
      jt.guardHp = GUARD_HP * guardHpX;
      jt.guards = jt.guards0 = Math.max(1, jt.guards);
      jt.gs = null;
      out.jackpot = jack[0]; out.guardHpX = guardHpX;
    }
    var got = out.small.reduce(function (a, n) { return a + n.treasure.coins; }, 0) + (out.jackpot ? out.jackpot.treasure.coins : 0);
    var host = out.jackpot || out.small[0];
    if (host && got < smallCoins + jackCoins) {
      var add = smallCoins + jackCoins - got;
      host.treasure.coins += add; host.treasure.coins0 += add; got += add;
    }
    out.placed = got;
    out.unplaced = Math.max(0, smallCoins + jackCoins - got);
    return out;
  }
  function guardPower(t) { return t.guards * t.perGuard; }

  // ---- краска воронов из NFT-лицензий Odin (https://odinseyes.io/api/registry/licenses) ----
  // У владельца может быть несколько лицензий: основная = самая новая (больший licenseNo) → eyeHex/bgFamily/n.color;
  // остальные (до 5) идут в n.paint как доп. пятна. Новый минт → следующая сессия со свежими starmap+licenses.
  // bgFamily → 3 цвета фона (база, тень, свет): подобраны по названиям фонов Odin.
  var BG_PALETTE = {
    aurora: ['#1f7f86', '#3a2a7a', '#2bd99f'], bronze: ['#8a5a2b', '#4a2e16', '#d9a35f'], ember: ['#c2441c', '#5a1a0c', '#ffb347'],
    cobalt: ['#1f4fd1', '#0b1f5e', '#5b8cff'], indigo: ['#2a3290', '#141246', '#4a6cd4'], moonstone: ['#8a97b3', '#4a5268', '#e6ecfa'],
    blood: ['#8a0f1c', '#3a050c', '#d12b3a'], violet: ['#6a34c4', '#2e1260', '#b48cff'], verdigris: ['#3a9886', '#1a4e44', '#8fd8c0'],
    acid: ['#7fc214', '#2f5200', '#e4ff5a'], frost: ['#8fc8ea', '#3f78a8', '#f0faff'], peacock: ['#0f8a8a', '#173f8f', '#2fd1a0'],
    rose: ['#e0628f', '#7a2042', '#ffc1d6'], plum: ['#6b1f5e', '#2e0b28', '#b0559a'], mint: ['#5fd8aa', '#1f7a5e', '#d4ffef'],
    runemoon: ['#383d6e', '#16172e', '#d6c27a'], ocean: ['#0f5f9f', '#05284a', '#2fb3d9'], emerald: ['#129e5a', '#064a28', '#4fe895'],
    sunset: ['#e8663a', '#8a2a5a', '#ffd166'], void: ['#1a0e2a', '#05030a', '#6a34a8']
  };
  var FALLBACK_PAINT = ['#24785e', '#0f3a2e', '#3bf0ae'];   // ворон без лицензии (EXTRA/TEST)
  function hexToInt(h) { var m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); return m ? parseInt(m[1], 16) : null; }
  // sm.nodes воронов ← поля лицензии по owner === address. Мутирует sm, возвращает число совпавших.
  function mergeLicenses(sm, lic) {
    var list = lic && (Array.isArray(lic) ? lic : lic.licenses);
    if (!sm || !Array.isArray(sm.nodes) || !Array.isArray(list)) return 0;
    var by = {};
    list.forEach(function (l) { if (l && l.owner && hexToInt(l.eyeHex) != null) (by[l.owner] = by[l.owner] || []).push(l); });
    var hit = 0;
    sm.nodes.forEach(function (n) {
      if (!n || n.type !== 'raven') return;
      var ls = by[n.address]; if (!ls) return;
      ls.sort(function (a, b) { return (b.licenseNo || 0) - (a.licenseNo || 0); });
      var m = ls[0];
      n.eye = m.eye || null; n.eyeHex = m.eyeHex; n.bg = m.bg || null; n.bgFamily = m.bgFamily || null; n.licenseNo = m.licenseNo || null;
      n.paint = ls.slice(1, 6).map(function (l) { return { eyeHex: l.eyeHex, bgFamily: l.bgFamily || null }; });
      hit++;
    });
    sm._licenses = hit;
    return hit;
  }
  // палитра пятен планеты ворона: { base:[фон…], accent:[глаза…] } — hex-строки '#rrggbb'
  function ravenPaint(n) {
    var base = [], accent = [];
    var fam = n && n.bgFamily && BG_PALETTE[n.bgFamily];
    if (fam) base = fam.slice(); else base = FALLBACK_PAINT.slice();
    if (n && hexToInt(n.eyeHex) != null) accent.push(n.eyeHex); else accent.push(FALLBACK_PAINT[2]);
    ((n && n.paint) || []).forEach(function (p) {
      if (p && hexToInt(p.eyeHex) != null && accent.indexOf(p.eyeHex) < 0) accent.push(p.eyeHex);
      var f = p && p.bgFamily && BG_PALETTE[p.bgFamily]; if (f && base.indexOf(f[0]) < 0) base.push(f[0]);
    });
    return { base: base, accent: accent, licensed: !!(n && n.eyeHex) };
  }

  function buildWorld(sm, opts) {
    opts = opts || {};
    var byAddr = {};
    var nodes = sm.nodes.map(function (n) {
      var p = position(n.address);
      var o = { address: n.address, type: n.type, size: n.size || 1, name: n.name || null, vig: n.vig, backed: n.backed, x: p.x, y: p.y, z: p.z, color: COLORS[n.type] != null ? COLORS[n.type] : COLORS.unchecked, treasure: null };
      if (n.type === 'raven' && typeof n.dockSlot === 'number' && isFinite(n.dockSlot)) { o.dockSlot = n.dockSlot; if (typeof n.dockFrom === 'string') o.dockFrom = n.dockFrom; }   // t1233u: persistent late-dock slot
      if (n.type === 'raven') {   // краска планеты из NFT-лицензии Odin (eyeHex + bgFamily); нет лицензии → зелёный ворона
        o.typeColor = o.color;
        var ec = hexToInt(n.eyeHex); if (ec != null) o.color = ec;
        o.eye = n.eye || null; o.eyeHex = n.eyeHex || null; o.bg = n.bg || null; o.bgFamily = n.bgFamily || null;
        o.paint = Array.isArray(n.paint) ? n.paint.slice(0, 6) : [];
      }
      byAddr[o.address] = o; return o;
    });
    var seed = opts.seed || (opts.random ? randomSeed() : seedOf(sm));
    if (isRandomSeed(seed)) scatterLayout(nodes, seed); else spreadHeights(nodes);   // rnd: — новая вселенная; ledger: — прежняя фикс. карта
    var edges = buildEdges(sm, byAddr);
    var treasures = assignTreasure(nodes, seed, opts);
    var ravens = nodes.filter(function (n) { return n.type === 'raven'; });
    return { L: L, Z_SOFT: Z_SOFT, nodes: nodes, byAddr: byAddr, edges: edges, ravens: ravens, eye: byAddr[sm.eye || EYE] || byAddr[EYE] || null,
      treasures: treasures, seed: seed, ledger: sm.nowLedger, ledgerHash: sm._ledgerHash || null, mode: sm.mode, network: sm.network, source: sm._source || 'live' };
  }
  function buildEdges(sm, byAddr) {
    return (sm.edges || []).filter(function (e) { return byAddr[e.from] && byAddr[e.to]; })
      .map(function (e) { return { a: byAddr[e.from], b: byAddr[e.to], kind: e.kind, weight: e.weight || 1, live: e.live || 0, count: e.count || 0, lastLedger: e.lastLedger || 0 }; });
  }

  // t1227u: identity of a BUILT world (client and server compute the same string from the same input+seed).
  // Coordinates rounded to 0.01 (all layout math is integer hashing × constants — no trig), treasure placement
  // at build time, edge endpoints. Two 32-bit FNV lanes → 16 hex. Not a secret; equality check only.
  var WORLD_SIG_V = 'ws1';
  function worldSig(w) {
    if (!w || !Array.isArray(w.nodes)) return null;
    var r = function (v) { return typeof v === 'number' && isFinite(v) ? Math.round(v * 100) : 'x'; };
    var parts = [WORLD_SIG_V, String(w.seed), String(w.ledger), String(w.mode), String(w.nodes.length)];
    for (var i = 0; i < w.nodes.length; i++) { var n = w.nodes[i]; parts.push(n.address + ':' + n.type + ':' + r(n.x) + ':' + r(n.y) + ':' + r(n.z)); }
    var ts = (w.treasures || []).map(function (n) { return n.address + '=' + (n.treasure ? (n.treasure.coins0 | 0) + '/' + (n.treasure.guards0 | 0) : '-'); });
    parts.push('T' + ts.join(','));
    parts.push('E' + (w.edges || []).length + ':' + (w.edges || []).map(function (e) { return e.a.address.slice(1, 7) + e.b.address.slice(1, 7); }).join(''));
    var str = parts.join('|');
    var a = fnv1a(str), b = fnv1a('b|' + str + '|' + str.length);
    return ('0000000' + a.toString(16)).slice(-8) + ('0000000' + b.toString(16)).slice(-8);
  }
  // только аккаунты-вороны (type === 'raven' на карте Odin) могут войти в онлайн-охоту
  function isRaven(world, addr) { var n = addr && world.byAddr[addr]; return !!(n && n.type === 'raven'); }
  // безопасная зона чужого ворона: ≤ radius от его родного ворона (= адрес аккаунта) или Eye
  function safeFor(world, pos, homeAddr, radius) { return safeAt(world, pos, homeAddr ? world.byAddr[homeAddr] : null, radius); }

  function pickHome(world, wanted, stored) {
    var ok = function (a) { var n = a && world.byAddr[a]; return n && n.type === 'raven' ? n : null; };
    var w = ok(wanted);
    if (w) return { home: w, msg: null };
    var msg = wanted ? (world.byAddr[wanted] ? 'Адрес ' + short(wanted) + ' — не ворон (' + (TYPE_RU[world.byAddr[wanted].type] || world.byAddr[wanted].type) + '). Выбери ворона.' : 'Адрес ' + short(wanted) + ' не найден на карте. Выбери ворона.') : null;
    return { home: ok(stored) || ok(DEFAULT_HOME) || world.ravens[0] || null, msg: msg, forcePick: !!wanted };
  }

  // ---- корабль, магазин, бой ----
  var HULLS = [
    { id: 'sloop', name: 'Шлюп', weapon: 8, armor: 6, hp: PLAYER_MAX_HP, price: 0 },
    { id: 'corvette', name: 'Корвет', weapon: 14, armor: 10, hp: 200, price: 60 },
    { id: 'frigate', name: 'Фрегат', weapon: 24, armor: 16, hp: 260, price: 150 }
  ];
  var MIN_HP_FRACTION = 0.3;
  function shipPower(h) { return h.weapon + h.armor; }
  function canFight(h, hp) { return hp >= Math.ceil(h.hp * MIN_HP_FRACTION); }
  function lowHpLine(h) { return Math.floor(h.hp * LOW_HP_FRACTION); }            // 150 → 37
  function isLowHp(h, hp) { return hp > 0 && hp <= lowHpLine(h); }
  // корпуса стражей клада: массив { hp } длиной t.guards (лениво, сбрасывается resetTreasure)
  function guardList(t, hp) { hp = hp || (t && t.guardHp) || GUARD_HP; if (!t.gs || t.gs.length !== t.guards || (t.gs[0] && t.gs[0].max !== hp)) { t.gs = []; for (var i = 0; i < t.guards; i++) t.gs.push({ hp: hp, max: hp }); } return t.gs; }
  // попадание моего заряда в стража: урон только если страж в пределах дальности
  function hitGuard(t, g, dmg, d, range) {
    if (d > (range || R_HIT)) return { dmg: 0, killed: false, out: true };
    g.hp = Math.max(0, g.hp - (dmg || DMG_PLAYER)); var killed = g.hp <= 0;
    if (killed) { var i = t.gs.indexOf(g); if (i >= 0) t.gs.splice(i, 1); t.guards = t.gs.length; }
    return { dmg: dmg || DMG_PLAYER, killed: killed, out: false };
  }
  // клад без охраны забирается целиком
  function lootFree(t) { if (!t || t.guards > 0 || t.coins <= 0) return 0; var c = t.coins; t.coins = 0; return c; }
  function resetTreasure(t, hp) { t.coins = t.coins0; t.guards = t.guards0; t.attempts = 0; t.gs = null; guardList(t, hp); }
  function repairCost(h, hp, atEye) { var m = h.hp - hp; return m <= 0 ? 0 : Math.ceil(m * (atEye ? 0.5 : 0.7)); }
  function upgradePrice(h, atEye) { return Math.ceil(h.price * (atEye ? 1 : 1.2)); }
  // Один раунд автобоя против охраны звезды. Детерминирован: сид книги + адрес + номер попытки.
  function fight(seed, node, hull, attempt) {
    var t = node.treasure, r = rngFor('fight|' + seed + '|' + node.address + '|' + attempt);
    var p = shipPower(hull), g = guardPower(t);
    var chance = Math.min(0.95, Math.max(0.05, p / (p + g)));
    var win = r() < chance, absorb = 1 - hull.armor / (hull.armor + 20);
    var dmg = Math.max(win ? 0 : 1, Math.ceil((win ? g * 0.08 : g * 0.3) * absorb * (0.7 + r() * 0.6)));
    var killed = win ? Math.max(1, Math.ceil(t.guards / 2)) : 0;
    var guardsLeft = t.guards - killed;
    var loot = !win ? 0 : guardsLeft <= 0 ? t.coins : Math.max(1, Math.floor(t.coins * killed / (t.guards + 1)));
    return { win: win, chance: chance, damage: dmg, power: p, guard: g, killed: killed, loot: loot };
  }
  // Стражи гонятся, если у звезды есть клад и живые стражи, а игрок ближе aggro-радиуса.
  function shouldAggro(node, d, radius) { var t = node && node.treasure; return !!(t && t.coins > 0 && t.guards > 0 && d <= (radius || AGGRO_RADIUS)); }
  // Удар стража при касании: малый «чип» по шкале охраны, броня гасит как в бою.
  function contactDamage(t, hull) { return Math.max(1, Math.round(t.perGuard * 0.6 * (1 - hull.armor / (hull.armor + 20)))); }
  function applyFight(node, f) { var t = node.treasure; t.attempts++; t.guards -= f.killed; t.coins -= f.loot; if (t.guards < 0) t.guards = 0; }

  // Док: ворон или Eye в пределах радиуса. Выход — только родной ворон или Eye.
  function dockAt(world, pos, home, radius) {
    var best = null;
    world.nodes.forEach(function (n) {
      if (n.type !== 'raven' && n.type !== 'eye') return;
      var d = dist(pos, n); if (d <= radius && (!best || d < best.d)) best = { n: n, d: d };
    });
    if (!best) return null;
    var n = best.n;
    return { node: n, d: best.d, isEye: n.type === 'eye', isHome: home && n.address === home.address, canExit: n.type === 'eye' || (home && n.address === home.address),
      canUpgrade: true, fullShop: n.type === 'eye' };
  }

  // ---- допуск к полёту на клиенте (капитан MAG, 2026-10-27): лобби → проверка → охота только по серверу ----
  // Вход: офлайн ?solo=1 (или ?skipLobby=1 без сервера) — сразу охота; иначе лобби, игрок pending у дока.
  function sessionEntry(o) {
    o = o || {};
    var spect = o.intent === 'spectator';
    if (o.solo || (o.skipLobby && o.noServer)) return { phase: 'hunt', role: spect ? 'spectator' : 'hunter', clockMs: HUNT_MS, local: true };
    return { phase: 'idle', role: spect ? 'spectator' : 'pending', clockMs: 0, local: false };   // t1095u: до welcome сервера — без ложного лобби-отсчёта
  }
  // 'free' — свободный полёт охотника; 'float' — парение зрителя ×SPECTATOR_SPEED; 'pinned' — стоит в доке (обзор можно);
  // 'off' — сессии нет. Игрок с намерением «охотник» в лобби/проверке стоит в доке даже с ролью spectator (билет не подтверждён).
  function flightMode(s) {
    if (!s || !s.started || s.ended) return 'off';
    if (s.role === 'hunter' && (s.phase === 'hunt' || s.phase === 'extract') && !s.dead) return 'free';
    if (s.dead) return 'float';
    if (s.role !== 'spectator') return 'pinned';
    if (s.intent === 'hunter' && (s.phase === 'lobby' || s.phase === 'verify')) return 'pinned';
    return 'float';
  }
  var api = { BG_PALETTE: BG_PALETTE, FALLBACK_PAINT: FALLBACK_PAINT, hexToInt: hexToInt, mergeLicenses: mergeLicenses, ravenPaint: ravenPaint,
    sessionEntry: sessionEntry, flightMode: flightMode, L: L, Z_SOFT: Z_SOFT, EYE: EYE, DEFAULT_HOME: DEFAULT_HOME, SHOP_RADIUS: SHOP_RADIUS, POOL: POOL, TREASURE_STARS: TREASURE_STARS,
    COLORS: COLORS, TYPE_RU: TYPE_RU, fnv1a: fnv1a, mulberry32: mulberry32, rngFor: rngFor, wrap: wrap, wdelta: wdelta, dist: dist,
    position: position, spreadHeights: spreadHeights, randomSeed: randomSeed, isRandomSeed: isRandomSeed, scatterLayout: scatterLayout, short: short, seedOf: seedOf, assignTreasure: assignTreasure, guardPower: guardPower, buildWorld: buildWorld, buildEdges: buildEdges, worldSig: worldSig, WORLD_SIG_V: WORLD_SIG_V,
    pickHome: pickHome, HULLS: HULLS, MIN_HP_FRACTION: MIN_HP_FRACTION, shipPower: shipPower, canFight: canFight, repairCost: repairCost,
    upgradePrice: upgradePrice, fight: fight, PLAYER_MAX_HP: PLAYER_MAX_HP, GUARD_HP: GUARD_HP, DMG_PLAYER: DMG_PLAYER, DMG_GUARD: DMG_GUARD,
    R_HIT: R_HIT, GUARD_FIRE: GUARD_FIRE, LOW_HP_FRACTION: LOW_HP_FRACTION, lowHpLine: lowHpLine, isLowHp: isLowHp, guardList: guardList,
    hitGuard: hitGuard, lootFree: lootFree, resetTreasure: resetTreasure, shouldAggro: shouldAggro, contactDamage: contactDamage,
    AGGRO_RADIUS: AGGRO_RADIUS, GUARD_SPEED: GUARD_SPEED, GUARD_STANDOFF_MIN: GUARD_STANDOFF_MIN, GUARD_STANDOFF_STEP: GUARD_STANDOFF_STEP, GUARD_STANDOFF_MAX: GUARD_STANDOFF_MAX, GUARD_SLOT_SPIN: GUARD_SLOT_SPIN, guardStandoff: guardStandoff, guardSlotAngle: guardSlotAngle, guardChasePose: guardChasePose, GUARD_HULL_LEN: GUARD_HULL_LEN, GUARD_PATROL_SPEED: GUARD_PATROL_SPEED, GUARD_PATROL_MIN_R: GUARD_PATROL_MIN_R, GUARD_PATROL_CLEAR: GUARD_PATROL_CLEAR, lootCapsuleSize: lootCapsuleSize, guardPatrolRadius: guardPatrolRadius, guardPatrolOmega: guardPatrolOmega, guardPatrolSlot: guardPatrolSlot, guardPatrolPose: guardPatrolPose, GUARD_JINK_AMP_MIN: GUARD_JINK_AMP_MIN, GUARD_JINK_AMP_MAX: GUARD_JINK_AMP_MAX, GUARD_JINK_HALF_MIN: GUARD_JINK_HALF_MIN, GUARD_JINK_HALF_MAX: GUARD_JINK_HALF_MAX, guardJink: guardJink, CONTACT_RANGE: CONTACT_RANGE, GUARD_RESPAWN: GUARD_RESPAWN, applyFight: applyFight, dockAt: dockAt,
    SAFE_RADIUS: SAFE_RADIUS, BANK_BOOKS: BANK_BOOKS, MIN_EYE: MIN_EYE, MIN_EYE_DOCK: MIN_EYE_DOCK, DOCK_SEP: DOCK_SEP, MIN_RAVEN: MIN_RAVEN, MIN_GAP: MIN_GAP, LIVE_MAX_GAP: LIVE_MAX_GAP, TREASURE_W: TREASURE_W,
    treasureCandidates: treasureCandidates, spreadPick: spreadPick, placementStats: placementStats, safeAt: safeAt, unloadDock: unloadDock,
    PVP_DMG: PVP_DMG, PVP_HIT: PVP_HIT, HIT_ZONE_MULT: HIT_ZONE_MULT, CAPTAIN_SHIP_ADDR: CAPTAIN_SHIP_ADDR, CAPTAIN_SIZE: CAPTAIN_SIZE, CAPTAIN_HP_MULT: CAPTAIN_HP_MULT, isCaptainShip: isCaptainShip, shipMaxHp: shipMaxHp, WARN_NEAR: WARN_NEAR, WARN_CLOSE: WARN_CLOSE, isRaven: isRaven, safeFor: safeFor,
    newBank: newBank, bankDeposit: bankDeposit, bankPool: bankPool, bankCloseBook: bankCloseBook, bankLedger: bankLedger, bankNextIn: bankNextIn, bankDue: bankDue, releaseBank: releaseBank,
    evenRavenSpots: evenRavenSpots, ravenSpacing: ravenSpacing, placeTicketPool: placeTicketPool,
    LOBBY_MS: LOBBY_MS, VERIFY_MS: VERIFY_MS, HUNT_MS: HUNT_MS, EXTRACT_MS: EXTRACT_MS,
    CLOCK_WARN_5_MS: CLOCK_WARN_5_MS, SPECTATOR_SPEED: SPECTATOR_SPEED,
    TICKET_PRICE: TICKET_PRICE, REPAIR_FRACTION: REPAIR_FRACTION, JACKPOT_GUARD_HP_X: JACKPOT_GUARD_HP_X, JACKPOT_MIN_POOL: JACKPOT_MIN_POOL, JACKPOT_COINS_PER_X: JACKPOT_COINS_PER_X, jackpotGuardHpX: jackpotGuardHpX, COINS_PER_GUARD: COINS_PER_GUARD, GUARDS_MAX: GUARDS_MAX, sessionRepairCost: sessionRepairCost };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Cosmos = api;
})(typeof window !== 'undefined' ? window : globalThis);
