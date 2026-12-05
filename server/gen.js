// Космическая охота — генератор вселенной v2 (в стиле Elite 1984: три 16-битных семени + twist).
// Это воссоздание опубликованного алгоритма (разбор: elite.bbcelite.com), а не официальная Elite.
// Работает и в браузере (window.SpaceGen), и в Node (require).
(function (root) {
  'use strict';
  var SALT = 'XAH-HUNT-v2';
  var SIZE = 8;                 // логическая сетка сектора 8×8 (для 2D-подсказок и 3D-клеток)
  var SYSTEMS = 64;             // систем в секторе дня
  var CHART_W = 256, CHART_H = 128; // галактическая карта Elite: x = s1_hi (0..255), y = s0_hi>>1 (0..127)
  var ELITE_GALAXY1 = [0x5A4A, 0x0248, 0xB753]; // классика (Tibedied) — только для самопроверки алгоритма

  // ---------- хэш и ГСЧ (для соли дня и косметики, не для данных системы) ----------
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rngFor(key) { return mulberry32(fnv1a(key)); }

  // ---------- семена Elite ----------
  // twist (TT54): s0' = s1, s1' = s2, s2' = (s0 + s1 + s2) mod 65536
  function twist(s) { return [s[1], s[2], (s[0] + s[1] + s[2]) & 0xFFFF]; }
  function hi(w) { return (w >>> 8) & 0xFF; }
  function lo(w) { return w & 0xFF; }
  function hex4(w) { return ('000' + w.toString(16).toUpperCase()).slice(-4); }

  // Базовые семена дня. Своя «галактика», не Lave/Tibedied:
  //   h1 = FNV1a("XAH-HUNT-v2|<дата>|s01"), h2 = FNV1a("XAH-HUNT-v2|<дата>|s2")
  //   s0 = h1 & 0xFFFF, s1 = h1 >>> 16, s2 = h2 & 0xFFFF
  // Если случайно совпали с классикой Elite или все нули — h2 >>> 16 подмешивается в s2.
  function baseSeeds(date) {
    var h1 = fnv1a(SALT + '|' + date + '|s01'), h2 = fnv1a(SALT + '|' + date + '|s2');
    var s = [h1 & 0xFFFF, h1 >>> 16, h2 & 0xFFFF];
    if ((s[0] | s[1] | s[2]) === 0 || (s[0] === ELITE_GALAXY1[0] && s[1] === ELITE_GALAXY1[1] && s[2] === ELITE_GALAXY1[2]))
      s[2] = (s[2] ^ (h2 >>> 16) ^ 0x5A5A) & 0xFFFF;
    return s;
  }

  // Двухбуквенные токены QQ16 (128..159). 0 = пропуск; '?' не печатается (как в Elite: «A?» → «A»).
  var QQ16 = 'ALLEXEGEZACEBISOUSESARMAINDIREA?ERATENBERALAVETIEDORQUANTEISRION';

  // Имя (cpl): бит 6 s0_lo → 4 пары, иначе 3; каждая пара — биты 0-4 s2_hi, между парами twist.
  function systemName(seeds) {
    var s = seeds.slice(), pairs = (lo(s[0]) & 0x40) ? 4 : 3, out = '';
    for (var i = 0; i < pairs; i++) {
      var t = hi(s[2]) & 31;
      if (t) out += QQ16.substr(t * 2, 2);
      s = twist(s);
    }
    out = out.replace(/\?/g, '');
    return out.charAt(0) + out.slice(1).toLowerCase();
  }

  var ECONOMY = ['Богатая промышленная', 'Средняя промышленная', 'Бедная промышленная', 'В основном промышленная',
    'В основном аграрная', 'Богатая аграрная', 'Средняя аграрная', 'Бедная аграрная'];
  var GOVERNMENT = ['Анархия', 'Феодализм', 'Мультиправительство', 'Диктатура',
    'Коммунизм', 'Конфедерация', 'Демократия', 'Корпоративное государство'];
  // Охрана по типу власти: анархия — пираты, корпорация — турели и т.д.
  var GUARD_BY_GOV = ['Пираты', 'Наёмники барона', 'Рой жуков', 'Механоиды диктатора',
    'Дроны-сборщики', 'Кибер-богомолы', 'Мутанты', 'Охранные турели'];
  var SURF = ['Ледяная пустошь', 'Кислотные болота', 'Пепельные равнины', 'Кристаллический лес',
    'Океан ртути', 'Мёртвый город', 'Газовый гигант', 'Ржавые каньоны', 'Грибные джунгли',
    'Лавовые поля', 'Обломки флота', 'Пылевые бури', 'Солевые озёра', 'Вечная ночь', 'Песчаные моря', 'Сады астероидов'];
  // Вид обитателей (TT25), переведено
  var SP_SIZE = ['Крупные', 'Свирепые', 'Мелкие'];
  var SP_COLOR = ['зелёные', 'красные', 'жёлтые', 'синие', 'чёрные', 'безобидные'];
  var SP_TRAIT = ['слизистые', 'пучеглазые', 'рогатые', 'костлявые', 'толстые', 'пушистые'];
  var SP_KIND = ['грызуны', 'лягушки', 'ящеры', 'омары', 'птицы', 'гуманоиды', 'кошачьи', 'насекомые'];

  function species(s) {
    if (!(lo(s[2]) & 0x80)) return 'Люди-колонисты';
    var a = [], v;
    v = (hi(s[2]) >> 2) & 7; if (v < 3) a.push(SP_SIZE[v]);
    v = (hi(s[2]) >> 5) & 7; if (v < 6) a.push(SP_COLOR[v]);
    var t = (hi(s[0]) ^ hi(s[1])) & 7; if (t < 6) a.push(SP_TRAIT[t]);
    v = (t + (hi(s[2]) & 3)) & 7; a.push(SP_KIND[v]);
    var str = a.join(' ');
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  var PROD_MIN = 96, PROD_MAX = 62480;

  // Данные системы (TT24) из её семян.
  function systemData(seeds) {
    var s0 = seeds[0], s1 = seeds[1], s2 = seeds[2];
    var gov = (lo(s1) >> 3) & 7;
    var eco = hi(s0) & 7;
    if (gov <= 1) eco |= 2;                       // анархия/феодализм не бывают богатыми
    var flipped = eco ^ 7;
    var tech = flipped + (hi(s1) & 3) + ((gov + 1) >> 1);   // 0..14 (деление с округлением вверх, как LSR+ADC)
    var pop = tech * 4 + eco + gov + 1;           // население ×10 млрд, 1..71
    var prod = (flipped + 3) * (gov + 4) * pop * 8; // 96..62480 млн кр
    var radius = ((hi(s2) & 15) + 11) * 256 + hi(s1);
    return { economy: eco, government: gov, tech: tech, population: pop, productivity: prod, radiusKm: radius,
      chartX: hi(s1), chartY: hi(s0) >> 1 };
  }

  // Галактика дня: SYSTEMS систем, следующая система = 4 twist.
  function genSystems(base, count) {
    var s = base.slice(), list = [];
    for (var i = 0; i < count; i++) {
      list.push({ index: i, seeds: s.slice() });
      s = twist(twist(twist(twist(s))));
    }
    return list;
  }

  function genSector(date, opts) {
    opts = opts || {};
    var base = opts.base || baseSeeds(date);
    var count = opts.count || SYSTEMS;
    var planets = genSystems(base, count).map(function (sys) {
      var s = sys.seeds, d = systemData(s);
      var id = 'S' + sys.index;
      // Статический вес богатства W (0..1) из продуктивности Elite. Живой клад потом = W × пул P (сервер).
      var weight = (d.productivity - PROD_MIN) / (PROD_MAX - PROD_MIN);
      // Косметика и MVP-клад — из отдельного потока от семян системы (не ломает алгоритм Elite).
      var r = rngFor(SALT + '|sys|' + hex4(s[0]) + hex4(s[1]) + hex4(s[2]));
      var surface = SURF[(lo(s[2]) ^ hi(s[1])) & 15];
      // baseTreasure — ЗАГЛУШКА для офлайн-MVP. В живой игре монеты = доля W в пуле P (растёт от билетов
      // и магазина, падает от добычи). Здесь: 35% планет пустые, остальным 1..45 по весу W.
      var treasure = 0;
      if (r() >= 0.35) treasure = Math.max(1, Math.min(45, Math.round(1 + Math.pow(weight, 0.6) * 38 + r() * 6)));
      else r();
      // Охрана растёт с кладом и W; анархия злее, корпоративное государство — спокойнее.
      var govMod = [4, 3, 2, 2, 1, 1, 0, 0][d.government];
      var guard = treasure === 0 ? 0 : Math.round(2 + treasure * 0.9 + weight * 6 + govMod + r() * 2);
      return {
        id: id, index: sys.index, name: systemName(s),
        seeds: s.map(hex4).join(' '),
        cx: d.chartX, cy: d.chartY,                         // координаты на карте Elite
        x: Math.floor(d.chartX * SIZE / CHART_W),           // клетка 8×8 (для подсказок)
        y: Math.floor(d.chartY * SIZE / CHART_H),
        economy: d.economy, economyName: ECONOMY[d.economy],
        government: d.government, governmentName: GOVERNMENT[d.government],
        tech: d.tech, techLevel: d.tech + 1, population: d.population, productivity: d.productivity,
        radiusKm: d.radiusKm, species: species(s),
        weight: +weight.toFixed(4), baseTreasure: treasure,
        surface: surface, treasure: treasure, guard: guard,
        guardType: treasure === 0 ? '—' : GUARD_BY_GOV[d.government]
      };
    });
    return { date: date, base: base, seed: base.map(hex4).join(' '), size: SIZE,
      chartW: CHART_W, chartH: CHART_H, planets: planets };
  }

  function genPlanet(date, index) { return genSector(date).planets[index]; }

  // ---------- корабли и бой (без изменений с v1) ----------
  var SHIPS = {
    sloop:   { id: 'sloop',   name: 'Шлюп',   weapon: 6,  armor: 4,  hp: 10, price: 0,  repairFull: 3 },
    corvette:{ id: 'corvette',name: 'Корвет', weapon: 12, armor: 8,  hp: 16, price: 25, repairFull: 5 },
    frigate: { id: 'frigate', name: 'Фрегат', weapon: 22, armor: 14, hp: 26, price: 60, repairFull: 8 }
  };
  var MIN_HP_FRACTION = 0.3;
  function power(ship) { return ship.weapon + ship.armor; }
  function fight(date, planet, ship, attempt) {
    var r = rngFor(SALT + '|fight|' + date + '|' + planet.id + '|' + attempt);
    var p = power(ship), g = planet.guard;
    var chance = Math.min(0.95, Math.max(0.05, p / (p + g)));
    var win = r() < chance;
    var absorb = 1 - ship.armor / (ship.armor + 20);
    var base = win ? g * 0.1 : g * 0.35;
    var dmg = Math.max(win ? 0 : 1, Math.ceil(base * absorb * (0.7 + r() * 0.6)));
    return { win: win, chance: chance, damage: dmg, power: p, guard: g };
  }
  function repairCost(ship, hpNow) {
    var missing = ship.hp - hpNow;
    if (missing <= 0) return 0;
    return Math.ceil(ship.repairFull * missing / ship.hp);
  }
  function canFly(ship, hpNow) { return hpNow >= Math.ceil(ship.hp * MIN_HP_FRACTION); }

  var api = { fnv1a: fnv1a, mulberry32: mulberry32, twist: twist, baseSeeds: baseSeeds, systemName: systemName,
    systemData: systemData, genSystems: genSystems, genSector: genSector, genPlanet: genPlanet,
    ECONOMY: ECONOMY, GOVERNMENT: GOVERNMENT, ELITE_GALAXY1: ELITE_GALAXY1, QQ16: QQ16,
    SHIPS: SHIPS, MIN_HP_FRACTION: MIN_HP_FRACTION, power: power, fight: fight,
    repairCost: repairCost, canFly: canFly, SALT: SALT, SIZE: SIZE, SYSTEMS: SYSTEMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SpaceGen = api;
})(typeof window !== 'undefined' ? window : globalThis);
