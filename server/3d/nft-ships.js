// NFT-корабли охоты: 20 процедурных 3D-корпусов (Three.js) + профили выстрела + мягкие модификаторы статов.
// Источник правды — nft-ships/catalog.json; ниже его копия (офлайн, без fetch). Синхронизация: node nft-ships/sync-catalog.mjs
// Оси как у shipDefault в main.js: нос −Z, корма +Z, верх +Y.
import * as THREE from 'three';

// <catalog>
export const CATALOG = {
 "version": 1,
 "baseline": {
  "armor": 100,
  "weapon": 100,
  "speed": 100
 },
 "notes": "Сумма статов растёт с редкостью, но специализация всегда тянет другую ось вниз. Макс. отклонение одной оси ~+28 у Legendary. Визуальная масса растёт с редкостью.",
 "rarity": {
  "common": {
   "weight": 40,
   "frame": "#9CA3AF",
   "label_ru": "Обычный",
   "mass": 0.85
  },
  "uncommon": {
   "weight": 28,
   "frame": "#22C55E",
   "label_ru": "Необычный",
   "mass": 1
  },
  "rare": {
   "weight": 18,
   "frame": "#3B82F6",
   "label_ru": "Редкий",
   "mass": 1.15
  },
  "epic": {
   "weight": 10,
   "frame": "#A855F7",
   "label_ru": "Эпический",
   "mass": 1.35
  },
  "legendary": {
   "weight": 4,
   "frame": "#F59E0B",
   "label_ru": "Легендарный",
   "mass": 1.55
  }
 },
 "base": {
  "id": 0,
  "name": "Needlefly",
  "name_ru": "Иглокрыл",
  "rarity": "starter",
  "rarity_info": {
   "frame": "#64748B",
   "label_ru": "Стартовый",
   "mass": 0.85
  },
  "mintable": false,
  "role": "starter",
  "armor": 86,
  "weapon": 88,
  "speed": 88,
  "shot": {
   "id": "pale_twin",
   "label_ru": "Двойные бледные струи",
   "style": "twin_stream",
   "color": "#CFE8FF",
   "length": 0.7,
   "shape": "stream"
  },
  "sketch": "base-sketches/C-needlefly.jpg",
  "blurb_ru": "Базовый корабль для воронов без NFT. Тонкий тёмный корпус-игла, прозрачные крылья-обрубки, двойные бледные струи. Не минтится."
 },
 "ships": [
  {
   "id": 1,
   "name": "Bonewing",
   "name_ru": "Костекрыл",
   "rarity": "uncommon",
   "role": "balanced",
   "armor": 104,
   "weapon": 102,
   "speed": 106,
   "shot": {
    "id": "bone_shard",
    "label_ru": "Костяные осколки",
    "style": "short_bolt",
    "color": "#7EC8FF",
    "length": 0.55,
    "shape": "shard"
   },
   "sketch": "2ff7315886189c32591cefc081f4f04e3e86bcba6cb60a999cd10fd74bff4e17.jpg",
   "blurb_ru": "Универсал. Чуть быстрее базы. Короткие синие осколки."
  },
  {
   "id": 2,
   "name": "Raven Needle",
   "name_ru": "Игла Ворона",
   "rarity": "rare",
   "role": "weapon",
   "armor": 96,
   "weapon": 128,
   "speed": 108,
   "shot": {
    "id": "gold_needle",
    "label_ru": "Золотые иглы",
    "style": "long_lance",
    "color": "#FFD700",
    "length": 1.35,
    "shape": "needle"
   },
   "sketch": "c547eb568929580ff3554649d46558dc82ab20ce1853424c3835fafeed630da4.jpg",
   "blurb_ru": "Дальний укол. Тонкий корпус — броня ниже."
  },
  {
   "id": 3,
   "name": "Scarab",
   "name_ru": "Скарабей",
   "rarity": "uncommon",
   "role": "armor",
   "armor": 118,
   "weapon": 98,
   "speed": 92,
   "shot": {
    "id": "emerald_orb",
    "label_ru": "Изумрудные сферы",
    "style": "orb",
    "color": "#2DD4BF",
    "length": 0.4,
    "shape": "sphere"
   },
   "sketch": "3df8da15a282aa9f5698f270c0a2317866b0e5ea526a43931dfbc779a4fb5d20.jpg",
   "blurb_ru": "Панцирь. Медленнее. Шаровые залпы."
  },
  {
   "id": 4,
   "name": "Twinfin",
   "name_ru": "Двухкиль",
   "rarity": "common",
   "role": "speed",
   "armor": 90,
   "weapon": 96,
   "speed": 114,
   "shot": {
    "id": "twin_violet",
    "label_ru": "Двойной след",
    "style": "twin_stream",
    "color": "#A78BFA",
    "length": 0.7,
    "shape": "twin"
   },
   "sketch": "b224be30ef2222a9947b9cd4d8918e0f9222fddaf291be64d4e6aa8d48a29581.jpg",
   "blurb_ru": "Лёгкий курьер. Скорость выше, броня тоньше."
  },
  {
   "id": 5,
   "name": "Drift Manta",
   "name_ru": "Дрейф-Манта",
   "rarity": "uncommon",
   "role": "speed",
   "armor": 94,
   "weapon": 100,
   "speed": 118,
   "shot": {
    "id": "arc_wave",
    "label_ru": "Дуговая волна",
    "style": "arc_wave",
    "color": "#60A5FA",
    "length": 0.85,
    "shape": "arc"
   },
   "sketch": "8c1ee23fe61e66e89f70c53a641ca93c3838d5abddaa66db0f2fef82370d8c86.jpg",
   "blurb_ru": "Широкий скат. Быстрый. Мягкая дуга плазмы."
  },
  {
   "id": 6,
   "name": "Odin Spike",
   "name_ru": "Шип Одина",
   "rarity": "epic",
   "role": "weapon",
   "armor": 112,
   "weapon": 142,
   "speed": 94,
   "shot": {
    "id": "rune_ice",
    "label_ru": "Рунный лёд",
    "style": "long_lance",
    "color": "#93C5FD",
    "length": 1.45,
    "shape": "spear"
   },
   "sketch": "2bc552529375d054b83c12e2f7e91842b28aa51e99c75b99c28024f65cc7bfe6.jpg",
   "blurb_ru": "Ледяные копья. Мощь высокая, ход тяжёлый."
  },
  {
   "id": 7,
   "name": "Amber Beetle",
   "name_ru": "Янтарный Жук",
   "rarity": "common",
   "role": "armor",
   "armor": 112,
   "weapon": 94,
   "speed": 90,
   "shot": {
    "id": "amber_glob",
    "label_ru": "Янтарные капли",
    "style": "orb",
    "color": "#F59E0B",
    "length": 0.35,
    "shape": "drop"
   },
   "sketch": "5f54dff1906c3bcb9f06f72d70c903a019477d995668ae938403df4004b48699.jpg",
   "blurb_ru": "Плотный купол. Медленный. Короткие капли."
  },
  {
   "id": 8,
   "name": "Ghost Trireme",
   "name_ru": "Призрачная Трирема",
   "rarity": "rare",
   "role": "balanced",
   "armor": 112,
   "weapon": 110,
   "speed": 104,
   "shot": {
    "id": "ghost_trail",
    "label_ru": "Призрачный след",
    "style": "ghost_trail",
    "color": "#E0E7FF",
    "length": 1.1,
    "shape": "wispy"
   },
   "sketch": "1da285a8e18bdb81b7531d1ac905060d0eb66a9e7c4fce910f6b7b991fe0ffb6.jpg",
   "blurb_ru": "Ровный профиль. Полупрозрачные длинные следы."
  },
  {
   "id": 9,
   "name": "Hook Fang",
   "name_ru": "Крюк-Клык",
   "rarity": "legendary",
   "role": "weapon",
   "armor": 126,
   "weapon": 154,
   "speed": 88,
   "shot": {
    "id": "claw_burst",
    "label_ru": "Коготь-вспышка",
    "style": "short_bolt",
    "color": "#EF4444",
    "length": 0.5,
    "shape": "claw"
   },
   "sketch": "35586578822c662d00e8fbbe1edd75bf518f000f24ef4e1e7b95e2707f0c080d.jpg",
   "blurb_ru": "Грозный хищник. Удар сильнейший. Ход тяжёлый."
  },
  {
   "id": 10,
   "name": "Crystal Lance",
   "name_ru": "Кристальное Копьё",
   "rarity": "uncommon",
   "role": "weapon",
   "armor": 92,
   "weapon": 116,
   "speed": 104,
   "shot": {
    "id": "crystal_shard",
    "label_ru": "Кристальный луч",
    "style": "long_lance",
    "color": "#C4B5FD",
    "length": 1.25,
    "shape": "crystal"
   },
   "sketch": "9f222b42d3b645b0524db57d0b7f21e757c95729a75f5f654f020b3cf7e2d03b.jpg",
   "blurb_ru": "Острый нос. Длинный кристальный выстрел."
  },
  {
   "id": 11,
   "name": "Ring Diver",
   "name_ru": "Кольцевой Ныряльщик",
   "rarity": "rare",
   "role": "speed",
   "armor": 100,
   "weapon": 108,
   "speed": 124,
   "shot": {
    "id": "plasma_ring",
    "label_ru": "Плазменные кольца",
    "style": "ring",
    "color": "#38BDF8",
    "length": 0.75,
    "shape": "ring"
   },
   "sketch": "b4efa674f5d85a30a223209fde327c33d7a9458d467091eedfda0db725c1c583.jpg",
   "blurb_ru": "Быстрый нырок. Кольца энергии вместо болтов."
  },
  {
   "id": 12,
   "name": "Ember Wasp",
   "name_ru": "Угольная Оса",
   "rarity": "common",
   "role": "weapon",
   "armor": 88,
   "weapon": 110,
   "speed": 102,
   "shot": {
    "id": "ember_sting",
    "label_ru": "Угольные жала",
    "style": "short_bolt",
    "color": "#FB923C",
    "length": 0.45,
    "shape": "sting"
   },
   "sketch": "2005d9e52a85897f32b3a4a116e781cec34a91a8655fd3cb0ec815d09c1f111a.jpg",
   "blurb_ru": "Хрупкая оса. Короткие огненные уколы."
  },
  {
   "id": 13,
   "name": "Void Catamaran",
   "name_ru": "Пустотный Катамаран",
   "rarity": "rare",
   "role": "balanced",
   "armor": 108,
   "weapon": 114,
   "speed": 110,
   "shot": {
    "id": "dual_orb",
    "label_ru": "Двойные сферы",
    "style": "orb",
    "color": "#C084FC",
    "length": 0.5,
    "shape": "dual_sphere"
   },
   "sketch": "9b618cd98f21afe9bb12652774b8bb8c4efc690e8e5d1e13fc100b718eb82446.jpg",
   "blurb_ru": "Два корпуса. Парные пурпурные сферы."
  },
  {
   "id": 14,
   "name": "Stalker Ray",
   "name_ru": "Сталкер-Скат",
   "rarity": "epic",
   "role": "speed",
   "armor": 98,
   "weapon": 116,
   "speed": 134,
   "shot": {
    "id": "hunt_laser",
    "label_ru": "Охотничий луч",
    "style": "long_lance",
    "color": "#F87171",
    "length": 1.5,
    "shape": "laser"
   },
   "sketch": "9821bbe3685e85a33778f058e474fbccde380c190edb8a9deffe5a6b7e068fc6.jpg",
   "blurb_ru": "Очень быстрый. Длинный красный луч. Броня средняя."
  },
  {
   "id": 15,
   "name": "Iron Chrysalis",
   "name_ru": "Железная Куколка",
   "rarity": "legendary",
   "role": "armor",
   "armor": 158,
   "weapon": 116,
   "speed": 94,
   "shot": {
    "id": "iron_shell",
    "label_ru": "Железные снаряды",
    "style": "shell",
    "color": "#F08A3C",
    "length": 0.4,
    "shape": "shell"
   },
   "sketch": "579f4e53111649fd2ea384bfdcdf501b7adec15f75b45f09c08e5397976c70fe.jpg",
   "blurb_ru": "Танк охоты. Макс. броня. Тяжёлые короткие снаряды."
  },
  {
   "id": 16,
   "name": "Plasma Arrow",
   "name_ru": "Плазменная Стрела",
   "rarity": "common",
   "role": "speed",
   "armor": 86,
   "weapon": 100,
   "speed": 116,
   "shot": {
    "id": "pink_arrow",
    "label_ru": "Розовая стрела",
    "style": "long_lance",
    "color": "#F472B6",
    "length": 1.2,
    "shape": "arrow"
   },
   "sketch": "e132d9e9364bbbe1a7c88e5d0ff49e33ac388271ab11d59550a9c5b829e758ac.jpg",
   "blurb_ru": "Лёгкая стрела. Длинный розовый болт. Мало брони."
  },
  {
   "id": 17,
   "name": "Moon Barnacle",
   "name_ru": "Лунный Усоног",
   "rarity": "common",
   "role": "armor",
   "armor": 110,
   "weapon": 92,
   "speed": 94,
   "shot": {
    "id": "moon_blob",
    "label_ru": "Лунные сгустки",
    "style": "orb",
    "color": "#F8FAFC",
    "length": 0.4,
    "shape": "blob"
   },
   "sketch": "c0df00754d69bf403851da87487d7494ce6d50c52bd0d0906bf24b71bb88978e.jpg",
   "blurb_ru": "Наросты-щит. Мягкие белые шары."
  },
  {
   "id": 18,
   "name": "Forked Spear",
   "name_ru": "Раздвоенное Копьё",
   "rarity": "rare",
   "role": "weapon",
   "armor": 100,
   "weapon": 126,
   "speed": 102,
   "shot": {
    "id": "fork_spear",
    "label_ru": "Вилка-копьё",
    "style": "fork",
    "color": "#67E8F9",
    "length": 1.3,
    "shape": "fork"
   },
   "sketch": "e8b1b4b6c14e70d7955ace4cbfe3fee738c8362571a8993dcc38b85714fc3b46.jpg",
   "blurb_ru": "Два острия. Раздвоенный длинный залп."
  },
  {
   "id": 19,
   "name": "Softshell",
   "name_ru": "Мягкий Панцирь",
   "rarity": "common",
   "role": "balanced",
   "armor": 102,
   "weapon": 98,
   "speed": 100,
   "shot": {
    "id": "green_bubble",
    "label_ru": "Зелёные пузыри",
    "style": "orb",
    "color": "#4ADE80",
    "length": 0.35,
    "shape": "bubble"
   },
   "sketch": "67c17339ec99521459db7139f37ee0b13f5ab742c48137a7186e2559da8dabde.jpg",
   "blurb_ru": "Спокойный старт. Короткие зелёные пузыри."
  },
  {
   "id": 20,
   "name": "Orbit Disc",
   "name_ru": "Орбитальный Диск",
   "rarity": "epic",
   "role": "armor",
   "armor": 140,
   "weapon": 110,
   "speed": 98,
   "shot": {
    "id": "orbit_disc",
    "label_ru": "Орбитальные диски",
    "style": "ring",
    "color": "#FB923C",
    "length": 0.65,
    "shape": "disc"
   },
   "sketch": "3d0e13a7c10ae104010b4dc3e288a328ed1ba16603bc51b50a892ea5a88b4d84.jpg",
   "blurb_ru": "Массивный диск. Крепкая броня. Оранжевые диски-снаряды."
  }
 ]
};
// </catalog>

// ---------- статы карточки = статы в игре (капитан MAG, 2026-10-30) ----------
// Было: мягкие множители ×0.5 вокруг базы 150 HP → Scarab (броня 118) летал со 164 HP. Теперь цифры карточки NFT — буквально:
//   Броня  → макс. HP корпуса = броня (Scarab 118 → 118/118; Iron Chrysalis 150 → 150)
//   Мощь   → урон заряда по стражам = round(10 × мощь/100) (Scarab 98 → 10; Hook Fang 148 → 15)
//   Скорость → тяга/крейсер × скорость/100 (Scarab 92 → ×0.92); скорость заряда как раньше ±10% (дальность PvP).
// PvP-урон не меняется (сервер режет до C.PVP_DMG). Сервер берёт HP корпуса из nft-ships/catalog.json (hunt-room.mjs nftShipHp).
export const NFT_WEIGHT = 1;
const lin = v => (+v || 100) / 100;
export function listShips() { return CATALOG.ships.slice(); }
export const slugOf = s => String(s.name || s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// id: 1…20, «9», «hook-fang», «Hook Fang» → def | null
export function getShip(q) {
  if (q == null || q === '' || q === 0 || q === '0' || q === 'none' || q === 'default') return null;
  const n = +q; if (Number.isInteger(n)) return CATALOG.ships.find(s => s.id === n) || null;
  const k = slugOf(String(q)); return CATALOG.ships.find(s => slugOf(s) === k) || null;
}
// ---------- базовый корабль Needlefly (эскиз C, капитан 2026-10-31): у кого нет NFT корабля. Не минтится, в ships не входит. ----------
// Статы ниже всех NFT: броня 86 · мощь 88 · скорость 88. Ключ 'base' (или 'needlefly') в statsOf / shotProfile / buildNftShip.
export const BASE_SHIP = CATALOG.base;
export const BASE_ID = 'base';
export const isBase = q => q === BASE_ID || q === 'needlefly' || (BASE_SHIP && q === BASE_SHIP);
const defOf = q => isBase(q) ? BASE_SHIP : getShip(q);
const rarityInfo = s => s ? (CATALOG.rarity[s.rarity] || s.rarity_info || {}) : {};
export function rarityOf(id) { const s = defOf(id); return s ? Object.assign({ id: s.rarity }, rarityInfo(s)) : null; }
export function statsOf(id) {
  const s = defOf(id); if (!s) return null;
  return { id: s.id, name: s.name, rarity: s.rarity, armor: s.armor, weapon: s.weapon, speed: s.speed,
    hp: Math.max(1, Math.round(+s.armor || 100)),
    hpMult: lin(s.armor), dmgMult: lin(s.weapon), speedMult: lin(s.speed),
    boltSpeedMult: Math.max(0.9, Math.min(1.1, 1 + (s.speed - 100) * 0.003)) };   // заряд — не стат карточки: ±10%, чтобы не ломать дальность PvP
}

// ---------- выстрел: визуальный профиль по catalog.shot ----------
// Логика попадания одна для всех: style меняет только картинку (размер, хвост, текстура) и чуть-чуть дальность (lifeScale ±12%).
// countHint 2 = ровно 2 заряда (средний залп базы — тоже 2: случайно 1–3), 0 = как у базы.
const STYLE = {
  short_bolt:  { sizeScale: 0.8,  lifeScale: 0.92, trail: 2, spacing: 1.6, tex: 'spark', core: true },
  long_lance:  { sizeScale: 0.72, lifeScale: 1.12, trail: 6, spacing: 2.4, tex: 'glow',  core: true },
  orb:         { sizeScale: 1.55, lifeScale: 0.95, trail: 1, spacing: 2.0, tex: 'glow',  core: true, pulse: 1 },
  twin_stream: { sizeScale: 0.75, lifeScale: 1.0,  trail: 4, spacing: 2.0, tex: 'glow',  core: true, countHint: 2, spread: 2.4 },
  arc_wave:    { sizeScale: 1.7,  lifeScale: 1.0,  trail: 1, spacing: 2.6, tex: 'crescent', spin: 0 },
  ring:        { sizeScale: 1.5,  lifeScale: 1.0,  trail: 2, spacing: 3.2, tex: 'ring', spin: 6, core: true },
  ghost_trail: { sizeScale: 0.95, lifeScale: 1.05, trail: 8, spacing: 2.0, tex: 'glow',  wobble: 1, fade: 0.8 },
  shell:       { sizeScale: 1.35, lifeScale: 0.9,  trail: 1, spacing: 1.8, tex: 'shell', core: true, spin: 3 },
  fork:        { sizeScale: 0.7,  lifeScale: 1.06, trail: 5, spacing: 2.2, tex: 'glow',  core: true, countHint: 2, spread: 3.2 },
  needle:      { sizeScale: 0.55, lifeScale: 1.1,  trail: 6, spacing: 2.6, tex: 'glow',  core: true },
};
const SHAPE_TEX = { shard: 'spark', claw: 'spark', crystal: 'spark', sting: 'spark', bubble: 'bubble', disc: 'ring', ring: 'ring', arc: 'crescent', shell: 'shell' };
// t698u: форма заряда по иконке выстрела на NFT-карточке. Только картинка — точка попадания та же (центр группы).
// q — текстура, вытянутая ПО КУРСУ (меш-плашка, крутится вокруг оси полёта к камере); len/wid — в долях base (×lengthScale для len);
// lead — насколько кончик впереди точки попадания (доля len); head — головное свечение (доля sz, 0 = нет); coreQ — белая сердцевина по всей длине;
// trail — переопределить бусины хвоста; disc — наклонная вращающаяся тарелка; rings — кольца поперёк курса; link — перемычка пары; flicker — кадры молний.
const SHAPE_FX = {
  stream:  { q: 'stream',  len: 2.8, wid: 0.5,  lead: 0.06, head: 0.55, coreQ: 0.45, trail: 0 },
  twin:    { q: 'stream',  len: 3.2, wid: 0.5,  lead: 0.06, head: 0.55, coreQ: 0.45, trail: 0 },
  shard:   { q: 'shard',   abs: true, len: 1.7, wid: 0.5,  lead: 0.3,  head: 0.45, trail: 0, core: false },
  needle:  { q: 'needle',  len: 5.0, wid: 0.34, lead: 0.03, head: 0.6,  coreQ: 0.4, trail: 0 },
  arc:     { q: 'crescent',len: 1.1, wid: 1.9,  lead: 0.0,  head: 0,    trail: 0, flat: true },
  spear:   { q: 'spear',   len: 4.8, wid: 0.95, lead: 0.04, head: 0.6,  coreQ: 0.3, trail: 0 },
  claw:    { q: 'claw',    len: 1.6, wid: 1.3,  lead: 0.0,  head: 0,    trail: 0, core: false, flat: true },
  crystal: { q: 'crystal', len: 4.2, wid: 0.62, lead: 0.04, head: 0.55, trail: 0 },
  ring:    { q: 'comet',   len: 3.0, wid: 0.95, lead: 0.12, head: 0,    trail: 0, rings: 2, flicker: 3 },
  sting:   { q: 'sting',   abs: true, len: 3.2, wid: 0.55, lead: 0.05, head: 0.55, trail: 3 },
  laser:   { q: 'laser',   len: 8.0, wid: 0.26, lead: 0.02, head: 0.55, coreQ: 0.45, trail: 0 },
  shell:   { q: 'bullet',  len: 1.7, wid: 0.62, lead: 0.3,  head: 0,    trail: 1, core: false, flat: true },
  arrow:   { q: 'arrow',   len: 4.4, wid: 0.8,  lead: 0.03, head: 0.45, trail: 0 },
  fork:    { q: 'lance',   len: 4.6, wid: 0.36, lead: 0.03, head: 0.55, coreQ: 0.45, trail: 0 },
  wispy:   { q: 'wisp',    len: 3.2, wid: 0.8,  lead: 0.1 },
  disc:    { disc: 1.25, trail: 0 },
  dual_sphere: { link: true, spread: 4.4, sizeScale: 1.1 },
};
export function shotProfile(id) {
  const s = defOf(id); if (!s) return null;
  const sh = s.shot || {}, st = STYLE[sh.style] || STYLE.short_bolt;
  const lengthScale = +sh.length || 1, fx = SHAPE_FX[sh.shape] || null;
  const P = Object.assign({ countHint: 0, spread: 0.9, spin: 0, pulse: 0, wobble: 0, fade: 0.65 }, st, {
    id: sh.id, style: sh.style || 'short_bolt', shape: sh.shape || '', label_ru: sh.label_ru || '',
    color: new THREE.Color(sh.color || '#66e0ff').getHex(), lengthScale,
    tex: SHAPE_TEX[sh.shape] || st.tex,
    countHint: sh.shape === 'dual_sphere' ? 2 : (st.countHint || 0),
    trail: Math.max(0, Math.round((st.trail || 0) * Math.min(1.4, Math.max(0.6, lengthScale)))),
    spacing: st.spacing * Math.max(0.6, lengthScale),
    fx,
  });
  if (fx) { if (fx.trail != null) P.trail = fx.trail; if (fx.core != null) P.core = fx.core; if (fx.spread) P.spread = fx.spread; if (fx.sizeScale) P.sizeScale = fx.sizeScale; if (fx.link) P.link = true; }
  P.abreast = P.countHint >= 2;   // пары (twin / fork / dual) летят рядом, без задержки 0.04 с
  return P;
}

// текстуры зарядов (canvas, кэш). Без document (node-тесты) — null: спрайт рисуется без карты.
const texCache = new Map();
export function shotTexture(kind = 'glow') {
  if (texCache.has(kind)) return texCache.get(kind);
  if (typeof document === 'undefined') { texCache.set(kind, null); return null; }
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), h = N / 2;
  const rad = (r0, r1, stops) => { const gr = g.createRadialGradient(h, h, r0, h, h, r1); for (const [o, a] of stops) gr.addColorStop(o, `rgba(255,255,255,${a})`); return gr; };
  if (kind === 'ring' || kind === 'bubble') {
    g.fillStyle = rad(0, h, kind === 'ring' ? [[0, 0], [0.55, 0], [0.72, 1], [0.82, 0.9], [1, 0]] : [[0, 0.15], [0.6, 0.25], [0.8, 1], [1, 0]]); g.fillRect(0, 0, N, N);
    if (kind === 'bubble') { g.fillStyle = rad(0, 12, [[0, 0.9], [1, 0]]); g.translate(-18, -18); g.fillRect(0, 0, N, N); g.setTransform(1, 0, 0, 1, 0, 0); }
  } else if (kind === 'crescent') {
    g.fillStyle = rad(0, h, [[0, 1], [0.6, 0.7], [1, 0]]); g.beginPath(); g.arc(h, h, h * 0.95, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = rad(0, h * 0.85, [[0, 1], [0.8, 1], [1, 0]]);
    g.translate(0, h * 0.42); g.fillRect(0, 0, N, N); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over';
  } else if (kind === 'spark') {
    g.fillStyle = rad(0, h, [[0, 1], [0.2, 0.8], [0.5, 0.15], [1, 0]]); g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'lighter';
    for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
      const w = a % (Math.PI / 2) ? 3 : 6; g.save(); g.translate(h, h); g.rotate(a);
      const lg = g.createLinearGradient(-h, 0, h, 0); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.95)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(-h, 0); g.lineTo(0, -w); g.lineTo(h, 0); g.lineTo(0, w); g.fill(); g.restore();
    }
  } else if (kind === 'shell') {
    g.fillStyle = rad(0, h, [[0, 1], [0.3, 0.95], [0.45, 0.35], [0.62, 0.8], [0.72, 0.2], [1, 0]]); g.fillRect(0, 0, N, N);
  } else { g.fillStyle = rad(0, h, [[0, 1], [0.25, 0.85], [0.55, 0.25], [1, 0]]); g.fillRect(0, 0, N, N); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texCache.set(kind, t); return t;
}
const smCache = new Map();
export function shotMaterial(kind, color, opacity = 1) {
  const k = kind + '|' + color + '|' + opacity; if (smCache.has(k)) return smCache.get(k);
  const m = new THREE.SpriteMaterial({ map: shotTexture(kind), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  smCache.set(k, m); return m;
}

// ---- t698u: текстуры, вытянутые по курсу (x → вперёд, кончик справа) + плоские (диск, кольцо) ----
const AX_SIZE = { laser: [512, 32], needle: [512, 32], lance: [256, 32], stream: [256, 64], spear: [256, 64], crystal: [256, 64], arrow: [256, 64],
  comet: [256, 64], sting: [256, 64], shard: [256, 64], wisp: [256, 64], bullet: [256, 96], crescent: [128, 128], claw: [128, 128], disc: [128, 128], ering: [128, 128] };
const atexCache = new Map();
export function axisTexture(kind) {
  if (atexCache.has(kind)) return atexCache.get(kind);
  if (typeof document === 'undefined') { atexCache.set(kind, null); return null; }
  const base = kind.replace(/\d+$/, ''), vari = +(kind.match(/\d+$/) || [0])[0];
  const [W, H] = AX_SIZE[base] || [256, 64], c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), h = H / 2, R = rng(0x5eed + vari * 977 + base.length * 31);
  const wa = a => `rgba(255,255,255,${a})`;
  const lin = (x0, x1, stops) => { const gr = g.createLinearGradient(x0, 0, x1, 0); for (const [o, a] of stops) gr.addColorStop(o, wa(a)); return gr; };
  const halo = (cx, cy, rx, ry, a) => { g.save(); g.translate(cx, cy); g.scale(rx / ry, 1); const gr = g.createRadialGradient(0, 0, 0, 0, 0, ry); gr.addColorStop(0, wa(a)); gr.addColorStop(1, wa(0)); g.fillStyle = gr; g.fillRect(-ry, -ry, ry * 2, ry * 2); g.restore(); };
  const glowOn = (b = 6) => { g.shadowColor = wa(1); g.shadowBlur = b; }, glowOff = () => { g.shadowBlur = 0; };
  // ломаная с сужением: pts [[x,y]], ширина и альфа линейно w0→w1, a0→a1
  const taper = (pts, w0, w1, a0, a1, cap = 'round') => { g.lineCap = cap; for (let i = 1; i < pts.length; i++) { const k = i / (pts.length - 1);
    g.strokeStyle = wa(a0 + (a1 - a0) * k); g.lineWidth = Math.max(0.5, w0 + (w1 - w0) * k); g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke(); } };
  const poly = (pts, fill, stroke, lw = 2) => { g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  const bolt = (x0, y0, x1, y1, n, amp, w, a) => { const pts = [[x0, y0]]; for (let i = 1; i < n; i++) { const k = i / n; pts.push([x0 + (x1 - x0) * k + (R() - 0.5) * amp * 0.4, y0 + (y1 - y0) * k + (R() - 0.5) * amp]); } pts.push([x1, y1]);
    g.lineJoin = 'miter'; g.strokeStyle = wa(a); g.lineWidth = w; g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.stroke(); };
  g.globalCompositeOperation = 'lighter';
  if (base === 'laser' || base === 'lance' || base === 'needle') {
    halo(W * 0.62, h, W * 0.42, h, 0.35);
    const n = 24, pts = []; for (let i = 0; i <= n; i++) pts.push([W * 0.02 + (W * 0.96) * i / n, h]);
    glowOn(base === 'laser' ? 5 : 4);
    if (base === 'laser') taper(pts, H * 0.1, H * 0.16, 0.05, 1, 'butt');
    else if (base === 'lance') { for (let i = 1; i <= n; i++) { const k = i / n, sw = Math.sin(Math.PI * Math.min(1, k * 1.15)); g.strokeStyle = wa(0.15 + 0.85 * k); g.lineWidth = Math.max(0.6, H * 0.2 * sw); g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke(); } }
    else { for (let i = 1; i <= n; i++) { const k = i / n, sw = k < 0.85 ? 0.3 + 0.7 * k / 0.85 : (1 - k) / 0.15; g.strokeStyle = wa(0.1 + 0.9 * k); g.lineWidth = Math.max(0.6, H * 0.22 * sw); g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke(); } }
    glowOff(); halo(W * 0.96, h, H * 0.9, h * 0.9, 0.9);
  } else if (base === 'stream') {
    halo(W * 0.6, h, W * 0.45, h * 0.6, 0.3); glowOn(5);
    for (const [ph, amp, w, a] of [[0, 0.22, 0.09, 1], [1.7, 0.3, 0.04, 0.6], [3.4, 0.16, 0.03, 0.5]]) {
      const pts = []; for (let i = 0; i <= 40; i++) { const k = i / 40; pts.push([W * (0.04 + 0.86 * k), h + Math.sin(k * 9 + ph) * H * amp * (1 - k * 0.8)]); }
      taper(pts, H * w * 0.4, H * w * 1.3, 0.05, a);
    }
    glowOff(); halo(W * 0.9, h, H * 0.6, h * 0.6, 0.9);
  } else if (base === 'spear') {
    halo(W * 0.62, h, W * 0.42, h * 0.7, 0.3); glowOn(4);
    for (const [dy, a, w] of [[0, 1, 0.12], [-0.28, 0.75, 0.07], [0.28, 0.75, 0.07], [-0.5, 0.45, 0.05], [0.5, 0.45, 0.05]]) {
      const pts = []; for (let i = 0; i <= 16; i++) { const k = i / 16; pts.push([W * (0.04 + 0.93 * k + (dy ? -Math.abs(dy) * 0.12 : 0)), h + dy * H * 0.5 * (1 - k)]); }
      taper(pts, H * w * 0.4, H * w, 0.08, a);
    }
    // ледяные шипы-грани у острия
    for (const s of [-1, 1]) poly([[W * 0.7, h], [W * 0.8, h + s * H * 0.26], [W * 0.97, h]], wa(0.35), wa(0.9), 1.4);
    glowOff(); halo(W * 0.96, h, H * 0.6, h * 0.6, 0.8);
  } else if (base === 'crystal') {
    halo(W * 0.6, h, W * 0.45, h * 0.8, 0.3);
    const P = [[W * 0.02, h], [W * 0.72, h - H * 0.34], [W * 0.98, h], [W * 0.72, h + H * 0.34]];
    const fillG = lin(0, W, [[0, 0.05], [0.7, 0.5], [1, 0.8]]); glowOn(5); poly(P, fillG, wa(0.95), 2); glowOff();
    g.lineWidth = 1.2; for (const [a, b, al] of [[P[0], P[2], 0.8], [P[1], [W * 0.5, h + H * 0.12], 0.5], [P[3], [W * 0.5, h - H * 0.12], 0.5], [P[1], [W * 0.86, h + H * 0.1], 0.6], [P[3], [W * 0.86, h - H * 0.1], 0.6], [[W * 0.3, h - H * 0.14], [W * 0.45, h + H * 0.2], 0.35]]) {
      g.strokeStyle = wa(al); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
    halo(W * 0.97, h, H * 0.5, h * 0.5, 0.9);
  } else if (base === 'arrow') {   // t702u Plasma Arrow: энергобол-стрела — узкий мягкий наконечник, оперение лишь намёком
    halo(W * 0.6, h, W * 0.44, h * 0.55, 0.3);
    // единый силуэт: тонкое древко → плавное расширение → узкий дротик-нос (без бородок/выреза), края мягкие
    const prof = [[0.03, 0.025], [0.3, 0.035], [0.62, 0.055], [0.7, 0.09], [0.78, 0.15], [0.83, 0.16], [0.9, 0.11], [0.95, 0.06], [0.985, 0.0]];
    const P = prof.map(([x, w]) => [W * x, h - H * w]).concat(prof.slice().reverse().map(([x, w]) => [W * x, h + H * w]));
    g.lineJoin = 'round'; glowOn(10); poly(P, lin(0, W, [[0, 0.05], [0.45, 0.35], [0.75, 0.6], [0.92, 0.85], [1, 0.9]])); glowOff();
    // ядро по оси — одна градиентная полоса (без «бусин»)
    g.fillStyle = lin(0, W, [[0.08, 0], [0.6, 0.6], [0.95, 1]]); glowOn(4); g.fillRect(W * 0.08, h - H * 0.022, W * 0.88, H * 0.044); glowOff();
    // сзади — короткие слабые энергошлейфы, прижатые к оси (вместо перьев)
    for (const s of [-1, 1]) { g.strokeStyle = lin(W * 0.02, W * 0.2, [[0, 0], [1, 0.22]]); g.lineWidth = H * 0.03; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(W * 0.02, h + s * H * 0.13); g.quadraticCurveTo(W * 0.1, h + s * H * 0.06, W * 0.2, h + s * H * 0.01); g.stroke(); }
    halo(W * 0.86, h, H * 0.7, h * 0.5, 0.55);
  } else if (base === 'comet') {   // Ring Diver: вытянутая плазменная комета с молниями (иконка «Plasma rings»)
    halo(W * 0.62, h, W * 0.4, h * 0.85, 0.45);
    const hw = k => H * 0.3 * (k < 0.78 ? Math.pow(k / 0.78, 1.5) : Math.pow((1 - k) / 0.22, 0.8));   // наконечник острый, как на иконке
    const P = []; for (let i = 0; i <= 30; i++) { const k = i / 30; P.push([W * (0.04 + 0.92 * k), h - hw(k)]); }
    for (let i = 30; i >= 0; i--) { const k = i / 30; P.push([W * (0.04 + 0.92 * k), h + hw(k)]); }
    glowOn(6); poly(P, lin(0, W, [[0, 0], [0.6, 0.45], [0.93, 1], [1, 1]])); glowOff();
    glowOn(3); for (let j = 0; j < 5; j++) { const y0 = h + (R() - 0.5) * H * 0.6, x0 = W * (0.12 + R() * 0.3); bolt(x0, y0, W * (0.84 + R() * 0.06), h + (R() - 0.5) * H * 0.12, 9, H * 0.16, 0.8 + R() * 0.7, 0.5 + R() * 0.4); } glowOff();
    halo(W * 0.8, h, H * 0.7, h * 0.5, 1);
  } else if (base === 'sting') {   // Ember Wasp: огненное жало — раскалённый наконечник + рваный огненный хвост
    halo(W * 0.55, h, W * 0.45, h * 0.6, 0.35);
    for (let j = 0; j < 9; j++) { const pts = [], dy = (R() - 0.5) * H * 0.35, ph = R() * 6; for (let i = 0; i <= 18; i++) { const k = i / 18; pts.push([W * (0.02 + 0.66 * k), h + dy * (1 - k) + Math.sin(k * 10 + ph) * H * 0.06 * (1 - k)]); }
      taper(pts, 0.6, H * (0.05 + R() * 0.05), 0, 0.35 + R() * 0.35); }
    glowOn(6); poly([[W * 0.6, h - H * 0.17], [W * 0.82, h - H * 0.12], [W * 0.99, h], [W * 0.82, h + H * 0.12], [W * 0.6, h + H * 0.17], [W * 0.56, h]], lin(W * 0.55, W, [[0, 0.5], [1, 1]])); glowOff();
    g.strokeStyle = wa(0.35); g.lineWidth = 1.2; for (const x of [0.63, 0.69, 0.75]) { g.beginPath(); g.ellipse(W * x, h, W * 0.012, H * 0.15, 0, -Math.PI / 2, Math.PI / 2); g.stroke(); }
    halo(W * 0.93, h, H * 0.5, h * 0.5, 0.9);
  } else if (base === 'shard') {   // Bonewing: костяной осколок — стержень с «мыщелками» сзади, острый спереди
    halo(W * 0.55, h, W * 0.42, h * 0.55, 0.3); glowOn(5);
    const pts = []; for (let i = 0; i <= 12; i++) pts.push([W * (0.14 + 0.72 * i / 12), h + Math.sin(i / 12 * Math.PI) * H * 0.04]); taper(pts, H * 0.12, H * 0.1, 0.8, 1);
    poly([[W * 0.84, h - H * 0.08], [W * 0.985, h], [W * 0.84, h + H * 0.08]], wa(1));
    for (const s of [-1, 1]) { g.fillStyle = wa(0.9); g.beginPath(); g.arc(W * 0.12, h + s * H * 0.1, H * 0.11, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.arc(W * 0.48, h, H * 0.09, 0, Math.PI * 2); g.fill();
    glowOff(); taper([[W * 0.0, h], [W * 0.1, h]], 1, H * 0.1, 0, 0.3);
  } else if (base === 'wisp') {   // Ghost Trireme: призрачные пряди, сходятся в острый наконечник
    halo(W * 0.6, h, W * 0.45, h * 0.7, 0.3); glowOn(3);
    for (let j = 0; j < 8; j++) { const pts = [], dy = (R() - 0.5) * H * 0.8, ph = R() * 6; for (let i = 0; i <= 24; i++) { const k = i / 24; pts.push([W * (0.04 + 0.88 * k), h + dy * (1 - k) * (1 - k) + Math.sin(k * 12 + ph) * H * 0.05 * (1 - k)]); }
      taper(pts, 0.6, 1.8, 0.02, 0.5 + R() * 0.4); }
    glowOff(); halo(W * 0.9, h, H * 0.5, h * 0.4, 0.9);
  } else if (base === 'bullet') {   // Iron Chrysalis: тяжёлый бронзовый снаряд, раскалённый обод, пояски, искры
    const P = [], x0 = W * 0.18, x1 = W * 0.7, r = H * 0.22;
    P.push([x0, h - r]); P.push([x1, h - r]); for (let i = 1; i <= 10; i++) { const a = i / 10 * Math.PI / 2; P.push([x1 + (W * 0.27) * Math.sin(a), h - r * Math.cos(a)]); }
    for (let i = 9; i >= 0; i--) { const a = i / 10 * Math.PI / 2; P.push([x1 + (W * 0.27) * Math.sin(a), h + r * Math.cos(a)]); } P.push([x0, h + r]);
    for (let j = 0; j < 7; j++) { const dy = (R() - 0.5) * r * 1.8; taper([[W * 0.0, h + dy * 1.3], [x0 + 4, h + dy]], 0.8, 2.2, 0, 0.5); }
    glowOn(7); poly(P, lin(x0, W, [[0, 0.22], [0.6, 0.35], [1, 0.75]]), wa(1), 2.5); glowOff();
    g.lineWidth = 2; for (const x of [0.3, 0.38, 0.62]) { g.strokeStyle = wa(0.7); g.beginPath(); g.moveTo(W * x, h - r); g.lineTo(W * x, h + r); g.stroke(); }
    g.strokeStyle = wa(0.4); g.lineWidth = 1; for (const x of [0.46, 0.54]) { g.beginPath(); g.moveTo(W * x, h - r); g.lineTo(W * x, h + r); g.stroke(); }
    halo(W * 0.92, h, H * 0.3, h * 0.35, 0.9);
    for (let j = 0; j < 10; j++) { g.fillStyle = wa(0.5 + R() * 0.5); g.beginPath(); g.arc(W * (0.05 + R() * 0.5), h + (R() - 0.5) * H * 0.9, 0.8 + R() * 1.3, 0, Math.PI * 2); g.fill(); }
  } else if (base === 'crescent') {   // Drift Manta: дуга выпуклостью вперёд (по курсу), рога назад-в стороны
    g.globalCompositeOperation = 'source-over'; glowOn(8);
    g.fillStyle = wa(1); g.beginPath(); g.arc(W * 0.3, h, W * 0.48, -1.12, 1.12); g.arc(W * 0.18, h, W * 0.45, 1.02, -1.02, true); g.closePath(); g.fill(); glowOff();
    g.globalCompositeOperation = 'lighter'; glowOn(14); g.strokeStyle = wa(0.35); g.lineWidth = 6; g.beginPath(); g.arc(W * 0.3, h, W * 0.46, -1.0, 1.0); g.stroke(); glowOff();
  } else if (base === 'claw') {   // Hook Fang: три изогнутых когтя-разреза
    glowOn(6);
    for (const [dy, a] of [[-0.26, 0.85], [0, 1], [0.26, 0.85]]) {
      const pts = []; for (let i = 0; i <= 16; i++) { const k = i / 16; pts.push([W * (0.12 + 0.8 * k), h + H * (dy + 0.28 - 0.56 * k + Math.sin(k * Math.PI) * -0.14)]); }
      for (let i = 1; i < pts.length; i++) { const k = i / (pts.length - 1); g.strokeStyle = wa(a * (0.4 + 0.6 * Math.sin(k * Math.PI))); g.lineWidth = Math.max(0.6, H * 0.075 * Math.sin(k * Math.PI)); g.lineCap = 'round'; g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke(); }
    }
    glowOff();
  } else if (base === 'disc') {   // Orbit Disc: тарелка — горящий обод, внутренние кольца, вспышка в центре, метки на ободе (видно вращение)
    const ring = (r, w, a) => { g.strokeStyle = wa(a); g.lineWidth = w; g.beginPath(); g.arc(h, h, r, 0, Math.PI * 2); g.stroke(); };
    g.fillStyle = wa(0.12); g.beginPath(); g.arc(h, h, H * 0.46, 0, Math.PI * 2); g.fill();
    glowOn(6); ring(H * 0.43, 5, 1); glowOff(); ring(H * 0.3, 1.5, 0.45); ring(H * 0.19, 1.5, 0.5);
    glowOn(4); g.lineWidth = 6; for (let j = 0; j < 3; j++) { const a = j * Math.PI * 2 / 3; g.strokeStyle = wa(1); g.beginPath(); g.arc(h, h, H * 0.43, a, a + 0.5); g.stroke(); } glowOff();
    const gr = g.createRadialGradient(h, h, 0, h, h, H * 0.2); gr.addColorStop(0, wa(1)); gr.addColorStop(1, wa(0)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  } else if (base === 'ering') {   // Ring Diver: энергетическое кольцо с молниями по ободу
    glowOn(6); g.strokeStyle = wa(0.95); g.lineWidth = 3.5; g.beginPath(); g.arc(h, h, H * 0.4, 0, Math.PI * 2); g.stroke(); glowOff();
    glowOn(3); for (let j = 0; j < 7; j++) { const a0 = R() * Math.PI * 2, a1 = a0 + 0.5 + R() * 0.9, pts = []; for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * i / 8, rr = H * (0.4 + (R() - 0.5) * 0.12); pts.push([h + Math.cos(a) * rr, h + Math.sin(a) * rr]); }
      g.strokeStyle = wa(0.6 + R() * 0.4); g.lineWidth = 1 + R(); g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.stroke(); } glowOff();
    const gr = g.createRadialGradient(h, h, H * 0.3, h, h, H * 0.5); gr.addColorStop(0, wa(0)); gr.addColorStop(0.5, wa(0.3)); gr.addColorStop(1, wa(0)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  // края плашки гасим в ноль — без «обрезанного» квадрата/торца на кромке
  g.globalCompositeOperation = 'destination-in'; g.shadowBlur = 0;
  for (const [x1, y1, n] of [[W, 0, W], [0, H, H]]) { const gr = g.createLinearGradient(0, 0, x1, y1), e = Math.min(0.12, 6 / n); gr.addColorStop(0, wa(0)); gr.addColorStop(e, wa(1)); gr.addColorStop(1 - e, wa(1)); gr.addColorStop(1, wa(0)); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; atexCache.set(kind, t); return t;
}
const mmCache = new Map();
function meshMaterial(kind, color, opacity = 1) {
  const k = kind + '|' + color + '|' + opacity; if (mmCache.has(k)) return mmCache.get(k);
  const m = new THREE.MeshBasicMaterial({ map: axisTexture(kind), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  mmCache.set(k, m); return m;
}
const QUAD = new THREE.PlaneGeometry(1, 1);
const _ab = { p: new THREE.Vector3(), c: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() };
// плашка вдоль оси (по курсу или по перемычке): X = ось, нормаль — к камере вокруг оси (цилиндрический билборд). Матрица — прямо перед отрисовкой.
function axisBillboard(renderer, scene, camera) {
  const u = this.userData.ax, G = this.parent, fx = G && G.userData.fx; if (!fx) return;
  const X = _ab.x.copy(u.axis || fx.dir), e = G.matrixWorld.elements;
  const P = _ab.p.set(e[12], e[13], e[14]).addScaledVector(X, u.off * u.len); if (u.shift) P.add(u.shift);
  const ce = camera.matrixWorld.elements, Z = _ab.z.set(ce[12], ce[13], ce[14]).sub(P);
  Z.addScaledVector(X, -Z.dot(X)); if (Z.lengthSq() < 1e-8) Z.set(X.y, -X.x, 0).lengthSq() < 1e-8 && Z.set(0, 1, 0); Z.normalize();
  const Y = _ab.y.crossVectors(Z, X);
  this.matrixWorld.makeBasis(X.multiplyScalar(u.len), Y.multiplyScalar(u.wid), Z).setPosition(P);
}
function axisQuad(kind, color, opacity, len, wid, off) {
  const m = new THREE.Mesh(QUAD, meshMaterial(kind, color, opacity)); m.frustumCulled = false; m.matrixAutoUpdate = false;
  m.userData.ax = { len, wid, off, max: len }; m.onBeforeRender = axisBillboard; return m;
}
// плоский меш, ориентированный по курсу (диск/кольцо): basis вычисляется в updateBoltFx
function flatMesh(kind, color, opacity) { const m = new THREE.Mesh(QUAD, meshMaterial(kind, color, opacity)); m.frustumCulled = false; m.matrixAutoUpdate = false; return m; }

// Визуал заряда: Group (голова + ядро + хвост + t698u-формы). Позиция группы = позиция заряда (= точка попадания); хвост тянется назад по скорости.
// base — базовый размер спрайта (как в main: 4…6.5).
export function makeBoltFx(prof, base = 5) {
  const G = new THREE.Group(), F = prof.fx || {}, sz = base * prof.sizeScale;
  let head = null;
  if (!F.q && !F.disc || F.head) { head = new THREE.Sprite(shotMaterial(F.q || F.disc ? 'glow' : prof.tex, prof.color, 1)); head.scale.setScalar(F.head ? sz * F.head : sz); G.add(head); }
  let core = null; if (prof.core) {
    // ring/disc: дырка в текстуре — центр подсвечиваем цветом плазмы (зона урона = центр снаряда)
    const ringish = prof.style === 'ring' || prof.tex === 'ring';
    core = new THREE.Sprite(shotMaterial('glow', ringish ? prof.color : 0xffffff, ringish ? 0.95 : 0.9));
    core.scale.setScalar(sz * (ringish ? 0.52 : 0.38) * (F.q && !ringish ? 0.8 : 1)); G.add(core);
  }
  const quads = [];
  if (F.q) {
    const L = base * F.len * (F.flat || F.abs ? 1 : prof.lengthScale), Wd = base * F.wid, off = -0.5 + (F.lead || 0);
    const frames = F.flicker ? Array.from({ length: F.flicker }, (_, i) => meshMaterial(F.q + i, prof.color, 1)) : null;
    const q = axisQuad(frames ? F.q + '0' : F.q, prof.color, 1, L, Wd, off); if (frames) q.userData.frames = frames; q.userData.ax.fixed = !!F.flat; G.add(q); quads.push(q);
    if (F.coreQ) { const c2 = axisQuad(F.q, 0xffffff, 0.55, L, Wd * F.coreQ, off); c2.userData.ax.fixed = !!F.flat; G.add(c2); quads.push(c2); }
  }
  const rings = [];
  if (F.rings) for (let i = 0; i < F.rings; i++) { const r = flatMesh('ering' + (i % 2), prof.color, 0.9 - i * 0.25); r.userData.back = base * (0.55 + i * 0.75) * prof.lengthScale; r.userData.d = sz * (0.95 - i * 0.12); r.userData.spin = (i % 2 ? -1 : 1) * (5 + i * 2); G.add(r); rings.push(r); }
  let disc = null; if (F.disc) { disc = flatMesh('disc', prof.color, 1); disc.userData.d = sz * F.disc; G.add(disc); }
  let link = null; if (F.link) { link = axisQuad('lance', prof.color, 0.85, 1, sz * 0.22, 0); link.userData.ax.axis = new THREE.Vector3(); link.userData.ax.shift = new THREE.Vector3(); link.visible = false; G.add(link); }
  const tail = [];
  for (let i = 1; i <= prof.trail; i++) {
    const k = i / (prof.trail + 1), op = +(Math.pow(1 - k, 1.2) * prof.fade).toFixed(2);
    const tk = F.q === 'sting' ? 'spark' : prof.style === 'ghost_trail' ? 'glow' : (prof.tex === 'ring' || prof.tex === 'crescent' || prof.tex === 'shell' ? 'glow' : prof.tex);
    const s = new THREE.Sprite(shotMaterial(tk, prof.color, Math.max(0.05, op)));
    s.scale.setScalar(sz * (1 - k * 0.6) * (prof.tex === 'ring' ? 0.5 : 1) * (F.q === 'bullet' ? 0.6 : F.q === 'sting' ? 0.45 : 1)); s.userData.k = i; G.add(s); tail.push(s);
  }
  G.userData.fx = { prof, head, core, tail, quads, rings, disc, link, sz, base, t: 0, seed: Math.random() * 10, dir: new THREE.Vector3(0, 0, -1), ang: Math.random() * 6.28 };
  return G;
}
// пара «катамаран»: перемычка от этого заряда к соседу (dx,dy,dz — оси Three, сосед летит параллельно)
export function linkBolt(G, dx, dy, dz) {
  const fx = G && G.userData.fx; if (!fx || !fx.link) return; const L = Math.hypot(dx, dy, dz); if (L < 1e-6) return;
  const u = fx.link.userData.ax; u.axis.set(dx / L, dy / L, dz / L); u.shift.set(dx / 2, dy / 2, dz / 2); u.len = L; fx.link.visible = true;
}
const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
// vx,vy,vz — скорость в осях Three (X, Y=высота, Z); travelled — сколько пролетел (хвост не длиннее пути)
export function updateBoltFx(G, dt, vx, vy, vz, travelled = 1e9) {
  const fx = G.userData.fx; if (!fx) return; fx.t += dt; const p = fx.prof;
  _v.set(vx, vy, vz); const L = _v.length() || 1; _v.multiplyScalar(1 / L); fx.dir.copy(_v);
  if (p.pulse && fx.head) fx.head.scale.setScalar(fx.sz * (1 + 0.18 * Math.sin(fx.t * 22 + fx.seed)));
  for (const s of fx.tail) {
    const d = Math.min(s.userData.k * p.spacing, travelled);
    s.position.set(-_v.x * d, -_v.y * d, -_v.z * d);
    if (p.wobble) { const w = Math.sin(fx.t * 14 + s.userData.k * 0.9 + fx.seed) * 0.5 * s.userData.k * 0.35; s.position.x += w * _v.z; s.position.z -= w * _v.x; s.position.y += w * 0.6; }
  }
  // вытянутые формы: длина растёт с пройденным путём (не торчат назад из носа), кадры молний мигают
  for (const q of fx.quads) { const u = q.userData.ax; if (!u.fixed) u.len = Math.min(u.max, Math.max(2, (travelled + 2) / Math.max(0.3, 0.5 - u.off)));
    if (q.userData.frames && Math.floor(fx.t * 18 + fx.seed) !== q.userData.fi) { q.userData.fi = Math.floor(fx.t * 18 + fx.seed); q.material = q.userData.frames[q.userData.fi % q.userData.frames.length]; } }
  if (fx.rings.length || fx.disc) {
    // базис по курсу: s — вбок, u — «вверх» относительно полёта
    _s.crossVectors(_v, _UP); if (_s.lengthSq() < 1e-6) _s.set(1, 0, 0); _s.normalize(); _u.crossVectors(_s, _v);
    fx.ang += dt * (fx.disc ? 7 : 1);
    for (const r of fx.rings) { const d = r.userData.d * (1 + 0.12 * Math.sin(fx.t * 25 + fx.seed + r.userData.back)), back = Math.min(r.userData.back, travelled), a = fx.ang * r.userData.spin, c = Math.cos(a), sn = Math.sin(a);
      _a.copy(_s).multiplyScalar(c).addScaledVector(_u, sn).multiplyScalar(d); _b.copy(_u).multiplyScalar(c).addScaledVector(_s, -sn).multiplyScalar(d);
      r.matrix.makeBasis(_a, _b, _v).setPosition(-_v.x * back, -_v.y * back, -_v.z * back); }
    if (fx.disc) { const T = 0.5, ct = Math.cos(T), st = Math.sin(T), d = fx.disc.userData.d, a = fx.ang, c = Math.cos(a), sn = Math.sin(a);
      // тарелка лежит в плоскости (вбок, вперёд), нос задран на ~29°: из погони — наклонный эллипс; крутится вокруг своей нормали
      _n.copy(_v).multiplyScalar(ct).addScaledVector(_u, st);   // «вперёд» в плоскости диска
      const nn = _b.crossVectors(_s, _n);                     // нормаль диска
      _a.copy(_s).multiplyScalar(c).addScaledVector(_n, sn).multiplyScalar(d); _u.copy(_n).multiplyScalar(c).addScaledVector(_s, -sn).multiplyScalar(d);
      fx.disc.matrix.makeBasis(_a, _u, nn).setPosition(0, 0, 0); }
  }
}

// ---------- 3D-корпуса ----------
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
  constructor(root, rec) { this.root = root; this.rec = rec || { engines: [], nozzles: [] }; if (!this.rec.nozzles) this.rec.nozzles = []; }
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
  engineGlow(...args) { const o = this.glow(...args); o.userData.engineFx = true; return o; }
  // t1355/t1356: плоский ореол-накладка вместо камерного спрайта у самой поверхности — спрайт резался корпусом и «плыл» под углом.
  //   Тот же радиальный glow-текстур, цвет, непрозрачность и аддитив; лежит в плоскости, нормаль n; s = [ширина, высота] или число; помечен cap (addDetail не видит).
  flatGlow(color, s, p, n, opacity = 0.85, up) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), new THREE.MeshBasicMaterial({ map: shotTexture('glow'), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    const N = V3(n).normalize(), U = up ? V3(up) : (Math.abs(N.y) > 0.9 ? V3([0, 0, 1]) : V3([0, 1, 0])); U.addScaledVector(N, -U.dot(N)).normalize(); const E = new THREE.Vector3().crossVectors(U, N);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(E, U, N)); if (p) m.position.set(...p); const ss = Array.isArray(s) ? s : [s, s]; m.scale.set(ss[0], ss[1], 1);
    m.userData.cap = true; m.userData.flatGlow = true; m.userData.fxOnly = true; m.renderOrder = 2; this.root.add(m); return m;
  }
  // сопло: металлический раструб + светящийся диск + ореол; смотрит в +Z
  engine(p, r, color, shell, o = {}) {
    const len = r * 1.4, ni = this.rec.nozzles.length;   // t1131u: детали сопла помечены его индексом (аудит видимости среза)
    if (o.energyCore) this.energyOutlet(p, r, o.energyCore, ni);
    else {
      const metal = (shell ? shell.clone() : std(0x30343c, { metalness: 0.9, roughness: 0.35 })); metal.side = THREE.DoubleSide;
      this.lathe([[r * 0.75, -len * 0.5], [r, 0], [r * 1.05, len * 0.35], [r * 0.92, len * 0.5]], metal, { p, seg: 16, sew: 'front' }).userData.nozzle = ni;
      { const disc = this.add(new THREE.CircleGeometry(r * 0.85, 16), glowM(color, 2.2), [p[0], p[1], p[2] + len * 0.3]); disc.userData.nozzle = ni; disc.userData.engineDisc = true; }
      { // t1612: opaque throat on every Kit.engine (one cup; former recess:true ships keep a single cup)
        const g = new THREE.LatheGeometry([[0, len * 0.08], [r * 0.60, len * 0.08], [r * 0.83, len * 0.30], [r * 0.91, len * 0.50]].map(([rr, z]) => V2(rr, z)), 16);
        g.rotateX(Math.PI / 2);
        for (const a of [g.attributes.position, g.attributes.normal]) for (let j = 0; j < 4; j++) a.setXYZ(16 * 4 + j, a.getX(j), a.getY(j), a.getZ(j));
        const cup = this.add(g, o.matchMetal ? metal : std(0x10151c, { metalness: 0.25, roughness: 0.8, side: THREE.DoubleSide }), p);
        cup.userData.nozzle = ni; cup.userData.nozzleInterior = true; cup.userData.cap = true;
      }
      this.ring(r * 0.9, r * 0.08, std(0x777e8a, { metalness: 1, roughness: 0.25 }), { p: [p[0], p[1], p[2] + len * 0.45], ts: 24 }).userData.nozzle = ni;
      if (!o.buried) { // t1612 B: dark backplate + quiet authored-colour glow + thin hot ring; fades in driveEngines
        const idleMat = (op, c) => new THREE.MeshBasicMaterial({ map: shotTexture('glow'), color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
        const lite = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex();
        const mark = m => { m.userData.nozzle = ni; m.userData.cap = true; m.userData.fxOnly = true; return m; };
        mark(this.add(new THREE.CircleGeometry(r * 0.90, 24), std(0x0a0c12, { metalness: 0.55, roughness: 0.7, side: THREE.DoubleSide }), [p[0], p[1], p[2] + len * 0.38]));
        const glow = mark(this.add(new THREE.CircleGeometry(r * 0.86, 24), idleMat(0.85, color), [p[0], p[1], p[2] + len * 0.40]));
        glow.userData.t1612idle = true;
        const ring = mark(this.ring(r * 0.62, r * 0.04, idleMat(0.95, lite), { p: [p[0], p[1], p[2] + len * 0.44], ts: 28 }));
        ring.userData.t1612idle = true;
      }
      { const gs = this.glow(color, r * 4, [p[0], p[1], p[2] + len * 0.6], 0.7); gs.userData.engineFx = true; gs.userData.nozzle = ni; }   // t1066: ореол сопла — только в движении
    }
    const wp = new THREE.Vector3(p[0], p[1], p[2] + len * 0.5); this.root.updateWorldMatrix(true, false);
    this.rec.engines.push({ obj: this.root, local: wp, color, r });
    // t1131u: настоящее сопло → своя точка выхлопа: плоскость светящегося диска внутри раструба, ось = локальная +Z группы сопла
    this.rec.nozzles.push({ obj: this.root, local: new THREE.Vector3(p[0], p[1], p[2] + len * 0.3), kind: 'round', rx: r * 0.85, ry: r * 0.85, r, buried: !!o.buried });
  }
  // Moon Barnacle only: persistent crystal energy, NOT a motion-gated exhaust emitter.
  // Fit the core into the actual aft rock surface while keeping the original plume anchor.
  energyOutlet(p, r, color, ni) {
    this.root.updateWorldMatrix(true, true);
    const hull = []; this.root.traverse(m => { if (m.isMesh && m.material.visible && !m.material.transparent && m.userData.nozzle === undefined && !m.userData.fxOnly) hull.push(m); });
    const M = this.root.matrixWorld, origin = V3([p[0], p[1], p[2] + 8]).applyMatrix4(M), dir = V3([0, 0, -1]).transformDirection(M);
    const hit = new THREE.Raycaster(origin, dir).intersectObjects(hull, false)[0];
    if (!hit) throw new Error('Moon Barnacle energy outlet has no rock attachment');
    const surface = hit.point.clone().applyMatrix4(M.clone().invert()), outletZ = p[2] + r * 1.4 * 0.3;
    const centerZ = (surface.z + outletZ) * 0.5, halfDepth = Math.abs(outletZ - surface.z) * 0.5 + r * 0.8;
    const core = this.ball(r * 1.15, glowM(color, 2), { p: [p[0], p[1], centerZ], s: [1, 1, halfDepth / (r * 1.15)], ws: 16, hs: 10 });
    core.userData.energyCore = true; core.userData.nozzle = ni; core.userData.energySurface = surface.toArray(); core.userData.cap = true;
    const halo = this.glow(color, r * 3.2, [p[0], p[1], outletZ - r * 0.3], 0.65);
    halo.userData.energyCoreHalo = true; halo.userData.nozzle = ni;
  }
  // t1131u: щелевое сопло без раструба (срез кормы) — точка выхлопа и полуоси эллипса сечения, ось +Z
  slot(p, rx, ry, r) { this.rec.nozzles.push({ obj: this.root, local: new THREE.Vector3(p[0], p[1], p[2]), kind: 'slot', rx, ry, r: r || Math.max(rx, ry) }); }
  // t737u: точка игрового факела (спрайт flame в main.js) — по оси нужного сопла, а не в центре bbox корабля
  flameAt(p) { this.root.updateWorldMatrix(true, false); this.rec.flame = { obj: this.root, local: new THREE.Vector3(p[0], p[1], p[2]) }; }
  mirror(f) { f(1); f(-1); }
}

const SHIPS = {};
// ---- процедурные текстуры для детальных легенд (canvas, кэш; без document → null) ----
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
const arcPts = (r, sx, sy, z, a0, a1, n = 12, dy = 0) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push([r * sx * Math.sin(a), -r * sy * Math.cos(a) + dy, z]); } return p; };


// ======== v3 · детальные корпуса 1–8, 10–14, 16–20: общие помощники (поверхности, шпангоуты, текстуры) ========
const xtexCache = new Map();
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
  } else if (kind === 't1447hexCol') {   // t1448u / t1447u: albedo — почти чёрный хитин с едва заметной чешуёй
    g.fillStyle = '#14100e'; g.fillRect(0, 0, S, S);
    const rowH = 16, colW = 20;
    const around = (fn) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.save(); g.translate(dx, dy); fn(); g.restore(); } };
    for (let row = -1; row < S / rowH + 2; row++) {
      const odd = row & 1;
      for (let col = -1; col < S / colW + 2; col++) {
        const x = col * colW + (odd ? colW * 0.5 : 0), y = row * rowH;
        const v = 16 + Math.abs((row * 11 + col * 5) % 7) * 3;
        around(() => {
          g.fillStyle = `rgb(${v},${v - 2},${v - 4})`; g.beginPath(); g.ellipse(x, y, colW * 0.5, rowH * 0.7, 0, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(6,5,4,0.85)'; g.lineWidth = 1.1; g.beginPath(); g.ellipse(x, y, colW * 0.5, rowH * 0.7, 0, 0, TAU); g.stroke();
        });
      }
    }
    speck(4000, ['rgba(0,0,0,0.3)', 'rgba(40,28,20,0.2)'], 1, 1.5);
  } else if (kind === 't1447combo') {   // t1448u / t1447u: bump — плиты + мелкая чешуя + утопленные жилки
    g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
    const rows = 8, cols = 6, rh = S / rows, cw = S / cols;
    for (let j = 0; j < rows; j++) {
      const off = (j % 2) * 0.38;
      for (let i = 0; i < cols; i++) {
        const x = ((i + off) % cols) * cw, y = j * rh, w = cw - 3, h = rh - 3;
        g.fillStyle = '#888888'; g.fillRect(x + 2, y + 2, w, h);
        g.strokeStyle = '#202020'; g.lineWidth = 3; g.strokeRect(x + 2, y + 2, w, h);
        g.strokeStyle = 'rgba(230,230,230,0.5)'; g.lineWidth = 1.15; g.strokeRect(x + 4.5, y + 4.5, w - 5, h - 5);
      }
    }
    const rowH = 16, colW = 20;
    for (let row = 0; row < S / rowH + 1; row++) for (let col = 0; col < S / colW + 1; col++) {
      const x = col * colW + (row & 1 ? colW * 0.5 : 0), y = row * rowH;
      g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 0.7; g.beginPath(); g.ellipse(x, y, colW * 0.46, rowH * 0.62, 0, 0, TAU); g.stroke();
    }
    for (let i = 0; i < 140; i++) { const x = r() * S, y = r() * S, rr = 1 + r() * 3; g.fillStyle = 'rgba(10,10,10,0.65)'; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); }
    for (let pass = 0; pass < 2; pass++) { g.shadowColor = '#000'; g.shadowBlur = pass ? 0 : 4;
      for (let i = 0; i < 16; i++) walk(r() * S, r() * S, r() * TAU, 10 + r() * 16 | 0, pass ? 1.1 : 2.6, pass ? 'rgba(8,8,8,0.95)' : 'rgba(12,12,12,0.8)', 0, 0.12, 8); }
    g.shadowBlur = 0; speck(2500, ['rgba(0,0,0,0.18)', 'rgba(255,255,255,0.08)'], 1, 1.4);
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
// 1 · Bonewing — костяной череп-биомеханоид: пористый панцирь-кость, янтарный самоцвет на темени, клюв, свисающие когти, синие перепончатые крылья вверх-назад
SHIPS[1] = k => {
  const R = rng(101), PI = Math.PI;
  const bone = tmat(0xfff0d2, 'bone', 2, 2, { metalness: 0.12, roughness: 0.62, clearcoat: 0.25, bs: 4 });
  const boneD = tmat(0xd9c9aa, 'bone', 1, 3, { metalness: 0.12, roughness: 0.7, clearcoat: 0.1, bs: 3 });
  // поры/глазницы — сплошная тёмная кость (раньше почти чёрный диск читался как сквозная дыра)
  const hole = tmat(0x5a4630, 'bone', 1, 1, { metalness: 0.08, roughness: 0.85, clearcoat: 0, bs: 2 }), pit = tmat(0x7a6448, 'bone', 1, 1, { metalness: 0.08, roughness: 0.8, clearcoat: 0, bs: 3 });
  const mem = new THREE.MeshStandardMaterial({ color: 0x6cc4ff, map: xtex('veins', 1.5, 1.5, true), emissive: 0x2a7cff, emissiveIntensity: 0.9, emissiveMap: xtex('veins', 1.5, 1.5, true),
    metalness: 0.1, roughness: 0.4, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false });
  const amberG = phys(0xffa424, { metalness: 0.2, roughness: 0.06, emissive: 0xff7000, emissiveIntensity: 0.9 }), amb = glowM(0xffb040, 2.4);
  // череп: тупая широкая макушка, сужение к клюву, корма в хвост
  const S = [[-8.6, 0.02, 0.02, 0.02, -0.42, 1.5], [-7.6, 0.32, 0.62, 0.16, -0.36, 1.7], [-6.2, 0.8, 0.98, 0.42, -0.24, 1.9], [-4.7, 1.35, 1.05, 0.75, -0.12, 2.2], [-2.5, 1.95, 1.5, 0.95, 0.05, 2.4], [0.2, 2.1, 1.55, 1.0, 0.1, 2.4], [2.6, 1.75, 1.25, 0.85, 0.1, 2.2], [4.4, 1.05, 0.85, 0.55, 0.1, 2], [5.6, 0.25, 0.3, 0.2, 0.15, 2]];
  hull(k, S, bone, { nu: 40, nv: 56 });
  // поры-перфорации: тёмные провалы с костяным валиком
  for (let i = 0; i < 46; i++) { const z = -5.2 + R() * 9.8, a = (R() - 0.5) * 2 * (PI * 0.75), n = hullN(S, z, a), p = hullPt(S, z, a, 1.0), rr = 0.16 + Math.pow(R(), 1.5) * 0.42;
    stick(k.ring(rr, rr * 0.38, bone, { p, s: [1, 0.75, 1], ts: 14, rs: 6 }), n, [0, 0, 1]); const pm = stick(k.ball(rr * 0.93, pit, { p: p.map((c, j) => c + n.getComponent(j) * 0.01), s: [1, 0.75, 0.14], ws: 14, hs: 8 }), n, [0, 0, 1]); pm.userData.cap = true; }
  // костяные арки-рёбра поверх черепа и диагональная «решётка»
  for (const z of [-3.9, -2.6, 1.0, 2.3, 3.5]) hullLine(k, S, () => z, t => -PI * 0.62 + t * PI * 1.24, 0.13, boneD, { s: 1.02 });
  k.mirror(sx => { for (let i = 0; i < 3; i++) hullLine(k, S, t => -4.8 + i * 1.2 + t * 7.5, t => sx * (0.35 + t * 1.0 + i * 0.15), 0.09, boneD, { s: 1.025 }); });
  // гребень-позвонки по спине
  for (let i = 0; i < 9; i++) { const z = -4.6 + i * 1.15, p = hullPt(S, z, 0, 0.98); if (Math.abs(z + 1.8) < 1.0) continue;
    k.spike(p, [0, 1, 0.7 + i * 0.05], 0.7 + 0.35 * Math.sin(i * 1.7) ** 2, 0.17, boneD, 5); }
  // янтарный самоцвет в костяной оправе на темени
  { const p = hullPt(S, -1.8, 0, 1.0); k.ball(1, amberG, { p: [0, p[1] - 0.05, -1.8], s: [0.95, 0.55, 1.55], ws: 28, hs: 18 }); k.ball(0.45, amb, { p: [0, p[1] + 0.05, -1.8], s: [1, 0.7, 1.6] });
    k.ring(1, 0.16, boneD, { p: [0, p[1] - 0.05, -1.8], r: [PI / 2, 0, 0], s: [1.05, 1.65, 1], ts: 36 }); k.glow(0xffa030, 4.2, [0, p[1] + 0.4, -1.8], 0.65);
    k.mirror(sx => { for (let i = 0; i < 4; i++) k.horn([[sx * 0.9, p[1] - 0.1, -2.9 + i * 0.75], [sx * 1.25, p[1] + 0.3, -2.6 + i * 0.8], [sx * 1.15, p[1] + 0.65, -1.9 + i * 0.85]], 0.11, 0.02, bone, { rs: 5 }); }); }   // v5e: рожки у самоцвета загнуты назад
  // клюв и жвалы, надбровные рога, глазницы
  // v5b: острый клюв-нос вперёд + гребень-кант по верху клюва
  // v5c: клюв с горбинкой — спинка выгибается дугой вверх и плавно опускается к острию
  blade(k, [[0, 0.3, -5.8], [0, 0.52, -7.2], [0, 0.28, -8.6], [0, -0.28, -9.7], [0, -0.9, -10.4]], 0.46, 0.01, 0.75, bone, { seg: 32, rs: 10, pow: 0.75 });
  k.horn([[0, 0.98, -5.6], [0, 0.95, -7.0], [0, 0.6, -8.5], [0, -0.02, -9.6], [0, -0.78, -10.35]], 0.08, 0.01, boneD, { rs: 5, seg: 24 });
  k.mirror(sx => k.horn([[sx * 0.38, -0.3, -6.2], [sx * 0.3, -0.18, -7.6], [sx * 0.16, -0.38, -9.0], [sx * 0.04, -0.8, -10.2]], 0.06, 0.01, boneD, { rs: 5, seg: 20 }));
  k.mirror(sx => {
    k.horn([[sx * 0.45, -0.45, -5.0], [sx * 0.62, -0.95, -6.3], [sx * 0.3, -1.45, -7.0]], 0.26, 0.02, boneD, { rs: 6 });
    k.horn([[sx * 0.65, 0.7, -4.3], [sx * 1.05, 1.4, -3.5], [sx * 0.95, 1.95, -2.3]], 0.2, 0.02, bone, { rs: 6 });   // v5e: надбровные рога загнуты назад
    k.horn([[sx * 1.0, 0.4, -3.6], [sx * 1.7, 0.95, -2.9], [sx * 1.9, 1.2, -1.8]], 0.17, 0.02, bone, { rs: 6 });
    const e = hullPt(S, -4.4, sx * 1.15, 1.0); k.ball(0.3, hole, { p: e, s: [1, 0.8, 1.3] }); k.ball(0.11, amb, { p: [e[0] + sx * 0.08, e[1], e[2] - 0.1] }); k.glow(0xffaa44, 1.1, e, 0.8);
  });
  k.mirror(sx => { for (let i = 0; i < 4; i++) { const z = -4.9 + i * 0.7, b = hullPt(S, z, sx * (0.35 + i * 0.12), 0.97);
    k.horn([b, [b[0] + sx * 0.25, b[1] + 0.5, z + 0.55], [b[0] + sx * 0.35, b[1] + 0.75, z + 1.45 - i * 0.1]], 0.3 - i * 0.03, 0.03, i % 2 ? boneD : bone, { rs: 6 }); } });   // v5e: верхние шипы развёрнуты назад
  // v5e: шипы-колючки по тыльной (задней) стороне лапок, загнуты назад-вниз, к концу лапки мельче
  const legSpikes = (P, sx, L) => { const C = new THREE.CatmullRomCurve3(P.map(V3));
    [0.22, 0.4, 0.57, 0.72, 0.85].forEach((t, j) => { const q = C.getPointAt(t), tg = C.getTangentAt(t), r = 0.48 + (0.04 - 0.48) * t;
      const d = new THREE.Vector3(sx * 0.35, 0, 1).addScaledVector(tg, 0.35).normalize(), len = (0.7 - j * 0.1) * Math.max(0.5, L);
      k.spike([q.x + d.x * r * 0.55, q.y + d.y * r * 0.55, q.z + d.z * r * 0.55], [d.x, d.y, d.z], len, Math.max(0.05, r * 0.32), j % 2 ? bone : boneD, 5); }); };
  // свисающие изогнутые когти-«рёбра» под брюхом (загнуты вперёд)
  k.mirror(sx => { for (let i = 0; i < 4; i++) { const z = -4.0 + i * 1.75, b = hullPt(S, z, sx * (PI * 0.72), 0.95), L = 1 - i * 0.12;
    const LP = [b, [b[0] + sx * 0.55, b[1] - 1.3 * L, z + 0.2], [b[0] + sx * 0.7, b[1] - 2.6 * L, z - 0.4], [b[0] + sx * 0.4, b[1] - 3.3 * L, z - 1.4 * L]];
    blade(k, LP, 0.48, 0.04, 0.7, i % 2 ? boneD : bone, { seg: 24, rs: 8 });
    legSpikes(LP, sx, L); } });
  for (let i = 0; i < 2; i++) { const VP = [[0, -0.7, -3.4 + i * 2.6], [0, -2.0, -3.2 + i * 2.6], [0, -2.9, -4.0 + i * 2.6], [0, -3.1, -5.0 + i * 2.6]];
    blade(k, VP, 0.28, 0.03, 0.6, boneD, { seg: 20, rs: 8 }); legSpikes(VP, 0, 0.6); }
  // крылья летучей мыши: плечо → локоть → 4 пальца, фестонная перепонка
  k.mirror(sx => {
    // v5: крыло — скруглённая дуга, загнутая назад: пальцы выгнуты (вверх-вперёд в середине), концы уходят далеко за корму
    const root = [sx * 1.2, 1.1, -0.4], E = [sx * 2.2, 3.3, 0.9];
    k.horn([root, [sx * 1.9, 2.7, 0.1], E], 0.34, 0.2, bone, { rs: 8 }); k.ball(0.32, boneD, { p: E });
    const tips = [[sx * 2.7, 6.3, 4.4], [sx * 3.5, 5.5, 7.6], [sx * 3.9, 3.9, 10.0], [sx * 3.5, 2.0, 11.0]];
    const bows = [[0.15, 1.3, -1.6], [0.35, 1.4, -1.5], [0.45, 1.2, -1.2], [0.4, 0.9, -0.8]];
    const F = tips.map((t, i) => { const b = bows[i], L = (f, w) => [E[0] + (t[0] - E[0]) * f + sx * b[0] * w, E[1] + (t[1] - E[1]) * f + b[1] * w, E[2] + (t[2] - E[2]) * f + b[2] * w]; return [E, L(0.3, 0.8), L(0.65, 0.85), t]; });
    F.forEach((f, i) => { k.horn(f, 0.17, 0.025, i ? boneD : bone, { rs: 6 }); k.spike(f[2], [f[2][0] - E[0], f[2][1] - E[1], f[2][2] - E[2]], 0.6, 0.05, boneD, 5); });
    for (let i = 0; i < 3; i++) membrane(k, F[i], F[i + 1], mem, { nu: 18, nv: 8, scallop: 0.28, pull: E, bulge: [sx * 0.15, 0, 0.1] });
    membrane(k, F[3], [root, [sx * 1.6, 1.2, 3.0], [sx * 1.4, 1.0, 6.4], [sx * 1.3, 0.9, 8.4]], mem, { nu: 16, nv: 6, bulge: [0, -0.15, 0] });
    k.horn([[sx * 1.6, 0.9, -1.4], E], 0.08, 0.05, boneD, { rs: 5 });   // передняя кромка-сухожилие
    membrane(k, [[sx * 1.6, 0.9, -1.4], E], [[sx * 1.3, 1.0, -0.6], [sx * 2.3, 3.0, 0.3]], mem, { nu: 6, nv: 4 });
  });
  // хвост: костяные шипы и синий выхлоп
  k.horn([[0, 0.3, 5.0], [0, 0.6, 6.4], [0, 1.4, 7.3]], 0.3, 0.02, boneD, { rs: 6 });
  k.mirror(sx => { k.horn([[sx * 0.6, 0.1, 4.8], [sx * 1.3, 0.3, 6.0], [sx * 1.9, 0.9, 6.6]], 0.18, 0.02, bone, { rs: 6 }); k.engine([sx * 0.45, -0.15, 5.4], 0.32, 0x66ccff, boneD); });
  for (const z of [-0.6, 1.4, 3.0]) k.mirror(sx => { const p = hullPt(S, z, sx * 1.35, 1.0); k.ball(0.16, amb, { p }); k.glow(0xffaa44, 1.4, p, 0.7); });
};
// 2 · Raven Needle — связка изогнутых чёрных клинков-сабель с золотыми кантами: длинные нижние жала, ярусы лезвий над корпусом, веер кормовых перьев, оранжевые двигатели
SHIPS[2] = k0 => {
  const k = k0.group(); k.root.scale.set(1.12, 1.25, 0.85);
  const PI = Math.PI;
  const blk = tmat(0x24242c, 'panel', 5, 1, { metalness: 0.8, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, flatShading: true, bs: 1.2 });
  const blkD = tmat(0x16161c, 'panel', 3, 1, { metalness: 0.8, roughness: 0.36, clearcoat: 0.8, flatShading: true, bs: 1.2 });
  const gold = std(0xe2ac4a, { metalness: 1, roughness: 0.25 }), gG = glowM(0xff9a30, 2.4);
  const goldDS = std(0xe2ac4a, { metalness: 1, roughness: 0.25, side: THREE.DoubleSide });   // t1344u: раструбы видны и изнутри
  const t1344cap = f => { const n0 = k.root.children.length; f(); for (const o of k.root.children.slice(n0)) if (o.isMesh) o.userData.cap = true; };   // t1344u: новые детали не участвуют в лучах addDetail — клёпки/плиты/решётки остаются на прежних местах
  const saber = (p, r, z0, z1, w, t, b, lift, mat, sides = true) => {
    const g = k.group(p, r), L = z1 - z0; w *= 1.35; t *= 1.55; b *= 1.4;
    const S = [0, 0.07, 0.25, 0.5, 0.75, 0.9, 1].map(f => { const z = z0 + L * f, sh = f < 0.07 ? 0.04 : Math.min(1, Math.pow(f / 0.55, 0.75)) * (f > 0.8 ? 1 - (f - 0.8) * 2.2 : 1);
      return [z, Math.max(0.02, w * sh), Math.max(0.02, t * sh), Math.max(0.02, b * sh), lift * f * f, 1.3]; });
    hull(g, S, mat, { nu: 8, nv: 40 });
    hullLine(g, S, q => z0 + L * (0.03 + q * 0.9), () => 0, 0.02, gold, { n: 28, s: 1.01 });
    if (sides) g.mirror(sx => hullLine(g, S, q => z0 + L * (0.06 + q * 0.8), () => sx * 1.5, 0.016, gold, { n: 24, s: 1.01 }));
    return g;
  };
  // ядро
  saber([0, 0, 0], null, -9.5, 6.6, 1.05, 0.95, 0.6, 0.6, blk);
  k.mirror(sx => {
    saber([sx * 1.6, -0.55, 0], [0.035, -sx * 0.035, sx * 0.18], -12.6, 3.6, 0.44, 0.62, 0.32, 1.0, blkD);   // нижние длинные жала
    saber([sx * 0.95, 0.4, 0], [0.02, -sx * 0.02, sx * 0.3], -10.6, 5.2, 0.38, 0.78, 0.3, 1.1, blk);          // средние клинки
    saber([sx * 0.42, 1.05, 0], [-0.06, -sx * 0.012, sx * 0.4], -6.8, 6.9, 0.3, 0.88, 0.22, 1.9, blkD);       // верхние лезвия, корма вверх
    saber([sx * 2.5, -0.15, 1.5], [0.06, -sx * 0.22, sx * 0.35], -7.5, 3.6, 0.42, 0.42, 0.2, 0.7, blkD, false); // крылья-сабли
    saber([sx * 2.2, 0.55, 3.0], [-0.1, -sx * 0.3, sx * 0.6], -4.5, 3.4, 0.3, 0.5, 0.15, 1.2, blk, false);
    // веер кормовых перьев вверх-назад
    for (let i = 0; i < 3; i++) { const fg = k.group([sx * (0.5 + i * 0.35), 0.8 + i * 0.1, 1.5 + i * 0.6], [0, 0, -sx * (0.25 + i * 0.22)]);
      fg.fin([[0, 0], [0.5, 1.0], [2.8 - i * 0.4, 4.4], [2.9 - i * 0.4, 5.3], [0.4, 4.2], [0, 3.6]], 0.1, i % 2 ? blk : blkD, { bevel: 0.03 });
      fg.horn([[0, 0.55, 1.0], [0, 2.85 - i * 0.4, 4.6]], 0.022, 0.015, gold, { rs: 4, seg: 6 }); }
    // гондолы и оранжевые сопла (t981u: свечение только из сопла, без огромных спрайтов сверху корпуса)
    k.lathe([[0.3, 2.4], [0.55, 3.4], [0.6, 6.2], [0.52, 7.0]], blkD, { sew: 'all', seg: 8, p: [sx * 1.0, -0.35, 0] });
    for (const z of [3.6, 4.6, 5.6]) k.ring(0.6, 0.04, gold, { p: [sx * 1.0, -0.35, z], ts: 8 });
    // t1344u: раструб утоплен в гондолу (передний срез внутри неё), стенки видны изнутри, на дне — тёмная чаша (не пустое кольцо)
    t1344cap(() => { k.lathe([[0.5, 6.85], [0.56, 7.0], [0.52, 7.06]], gold, { seg: 16, p: [sx * 1.0, -0.35, 0] }).userData.nozzleMount = true; });   // золотой воротник гондола → раструб
    k.engine([sx * 1.0, -0.35, 7.15], 0.48, 0xff8a24, goldDS, { recess: true });
    // тонкие жаровые полосы только на нижней кромке гондолы (не на верху корпуса)
    for (let i = 0; i < 3; i++) k.box(0.04, 0.05, 0.35, gG, { p: [sx * 1.0, -0.55, 4.2 + i * 0.85] });
  });
  k.gem(0.28, 3.2, glassM(0xffb84a, { emissiveIntensity: 1.0 }), { p: [0, 0.82, -3.4], sy: 0.5, seg: 6 });
  // центральное сопло ниже киля — факел из среза, не с верхней палубы
  // t1344u: центральное сопло висело за кормой без корпуса (только золотое кольцо, раструб односторонний → «пустое кольцо»); боковые гондолы отделены от ядра щелью.
  //   Подбрюшный кормовой обтекатель связывает ядро и три гондолы; у центра — своя гондола; раструбы двусторонние с тёмной чашей внутри. Позиции сопел и факела прежние.
  t1344cap(() => { const AF = [[2.0, 0.35, 0.25, 0.3, 0.05, 2.6], [3.2, 1.35, 0.55, 0.55, -0.1, 3], [6.0, 1.45, 0.62, 0.6, -0.18, 3], [6.8, 1.35, 0.55, 0.52, -0.22, 3]];
    hull(k, AF, blkD, { nu: 32, nv: 24 }).userData.nozzleMount = true;
    k.mirror(sx => hullLine(k, AF, q => 2.6 + q * 4.15, () => sx * 1.57, 0.022, gold, { n: 24, s: 1.01 }));   // золотой кант по борту обтекателя
    hullLine(k, AF, () => 6.78, q => q * TAU, 0.03, gold, { n: 40, s: 1.0 });                                  // золотая кромка кормового среза
    k.lathe([[0.3, 2.6], [0.5, 3.6], [0.54, 6.2], [0.5, 6.95]], blkD, { sew: 'all', seg: 8, p: [0, -0.45, 0] }).userData.nozzleMount = true;
    k.lathe([[0.48, 6.75], [0.54, 6.9], [0.5, 6.98]], gold, { seg: 16, p: [0, -0.45, 0] }).userData.nozzleMount = true; });
  k.engine([0, -0.45, 7.05], 0.52, 0xff8a24, goldDS, { recess: true });
  k.flameAt([0, -0.45, 7.55]);
};
// t1601u C: тонкая плоская врезная световая полоса (кольца сопел/гондол), без торчащих брусков
function t1601InsetBand(kit, R, tube, glow, z, ts) {
  const m = kit.ring(R - tube * 0.72, Math.max(0.008, tube * 0.15), glow, { p: [0, 0, z], ts: ts || 28, rs: 8 });
  m.userData.cap = true; m.userData.fxOnly = true; return m;
}

// 3 · Scarab (v5) — бронежук-танк по эскизу: длинный яйцевидный панцирь из выпуклых бирюзовых плит в широких бронзовых ремнях (дуги сходятся к тупому носу), бронзовая юбка, передние турбины-заборники, серповидные когти под носом, стреловидные кормовые крылья, кормовые гондолы с бирюзовыми кольцами
SHIPS[3] = k => {
  const PI = Math.PI;
  const teal = phys(0x1c4f4a, { metalness: 0.55, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3, emissive: 0x03201c, emissiveIntensity: 0.6, bumpMap: xtex('rock', 2, 2), bumpScale: 0.7, side: THREE.DoubleSide });
  const tealD = phys(0x16403c, { metalness: 0.55, roughness: 0.34, clearcoat: 0.8, emissive: 0x021512, emissiveIntensity: 0.5, side: THREE.DoubleSide });
  const bronze = tmat(0xc98a4c, 'panel', 2, 2, { metalness: 0.9, roughness: 0.3, clearcoat: 0.4, bs: 1.2 }), bronzeD = tmat(0x6a4426, 'panel', 3, 3, { metalness: 0.85, roughness: 0.42, bs: 1.8 });
  const tg = glowM(0x2df4cf, 2.4), gun = std(0x23282a, { metalness: 0.85, roughness: 0.4 });
  // панцирь: вытянутое яйцо, тупой нос клонится вниз, горб на ~40% длины, низкая юбка
  const S = [[-5.7, 0.25, 0.25, 0.2, -0.75, 2], [-5.3, 1.5, 1.3, 0.55, -0.55, 2.1], [-4.2, 2.4, 2.25, 0.75, -0.25, 2.2], [-2.0, 2.9, 2.95, 0.85, 0, 2.3], [0.8, 3.05, 3.1, 0.9, 0.05, 2.3], [3.4, 2.8, 2.6, 0.85, 0.05, 2.25], [5.0, 2.0, 1.7, 0.7, 0.05, 2.2], [5.9, 0.7, 0.6, 0.35, 0.05, 2]];
  hull(k, S, bronzeD, { nu: 56, nv: 64 });
  // t1557u: opaque under-shell near plate height so rib/plate seams do not show sky at the silhouette
  hullPatch(k, S, -5.55, 5.8, -2.08, 2.08, bronzeD, { lift: 0.03, nu: 36, nv: 48 });
  // plity: extend under the bronze belts (was z inset 0.15 / angle 0.075) so seams stay closed
  const Zb = [-5.45, -4.55, -3.35, -1.95, -0.45, 1.05, 2.5, 3.85, 4.95, 5.75];
  const Afull = [-1.98, -1.48, -0.98, -0.49, 0, 0.49, 0.98, 1.48, 1.98], Anose = [-1.98, -0.98, 0, 0.98, 1.98];
  for (let r = 0; r < Zb.length - 1; r++) { const A = r < 2 || r === Zb.length - 2 ? Anose : Afull;
    for (let c = 0; c < A.length - 1; c++) { const a0 = A[c], a1 = A[c + 1];
      hullPatch(k, S, Zb[r] + 0.08, Zb[r + 1] - 0.08, a0 + 0.03, a1 - 0.03, (r + c) % 3 ? teal : tealD, { lift: 0.04, bulge: 0.025, nu: 8, nv: 8 }); } }
  // приподнятые бронзовые ремни: поперечные дуги + продольные
  for (let r = 1; r < Zb.length - 1; r++) hullPatch(k, S, Zb[r] - 0.12, Zb[r] + 0.12, -2.02, 2.02, bronze, { lift: 0.07, nu: 30, nv: 2, rim: 0.035 });
  for (const a of [-1.48, -0.98, -0.49, 0, 0.49, 0.98, 1.48]) { const full = Math.abs(a) < 0.01 || Math.abs(Math.abs(a) - 0.98) < 0.01; hullPatch(k, S, full ? -5.4 : Zb[2], full ? 5.7 : Zb[8], a - 0.06, a + 0.06, bronze, { lift: 0.068, nu: 2, nv: 48 }); }
  for (const z of Zb.slice(1, -1)) for (const a of [-1.48, -0.98, -0.49, 0, 0.49, 0.98, 1.48, -1.98, 1.98]) k.ball(0.09, bronzeD, { p: hullPt(S, z, a, 1.08), ws: 6, hs: 5 });
  for (let r = 0; r < Zb.length - 1; r++) for (const a of [-1.73, -1.23, -0.74, -0.25, 0.25, 0.74, 1.23, 1.73]) k.ball(0.05, bronzeD, { p: hullPt(S, Zb[r + 1] - 0.24, a, 1.055), ws: 5, hs: 4 });
  // толстый кант юбки и бронзовое брюхо
  k.mirror(sx => hullLine(k, S, t => -5.35 + t * 11.0, () => sx * 2.0, 0.14, bronze, { s: 1.05, n: 44 }));
  hullPatch(k, S, -5.3, 5.7, PI - 1.1, PI + 1.1, gun, { lift: 0.02, nu: 12, nv: 24 });
  for (const z of [-3.5, -1.2, 1.2, 3.5]) hullLine(k, S, () => z, t => PI - 1.0 + t * 2.0, 0.07, bronzeD, { s: 1.04, n: 12 });
  // нос: бронзовая «маска» с бирюзовыми щелями-глазами
  hullPatch(k, S, -5.62, -4.75, -1.6, 1.6, bronze, { lift: 0.06, bulge: 0.03, nu: 14, nv: 8 });
  k.mirror(sx => {   // t1601u C: плоская врезная щель вместо торчащего бруска-глаза
    const n = hullN(S, -5.25, sx * 0.85);
    const e = hullPt(S, -5.25, sx * 0.85, 1.008);
    const sl = k.box(0.52, 0.016, 0.07, tg, { p: e, r: [0.4, sx * 0.6, 0] }); sl.userData.cap = true; sl.userData.fxOnly = true;
    k.flatGlow(0x2dd4bf, [0.62, 0.16], e, n.toArray(), 0.45);
  });
  k.mirror(sx => {
    // серповидные когти под носом (загнуты вниз-назад) и под передней юбкой
    blade(k, [[sx * 0.6, -0.95, -5.0], [sx * 0.95, -1.35, -6.1], [sx * 0.75, -2.1, -6.6], [sx * 0.4, -2.8, -6.2]], 0.36, 0.03, 0.55, bronze, { seg: 26, rs: 9 });
    for (let i = 0; i < 3; i++) { const z = -3.6 + i * 1.5, b = hullPt(S, z, sx * (PI * 0.62), 0.98), L = 1 - i * 0.14;
      blade(k, [b, [b[0] + sx * 0.45, b[1] - 0.9 * L, z - 0.15], [b[0] + sx * 0.35, b[1] - 1.9 * L, z + 0.25], [b[0] - sx * 0.05, b[1] - 2.4 * L, z + 0.95 * L]], 0.3, 0.03, 0.6, i % 2 ? bronzeD : bronze, { seg: 22, rs: 8 }); }
    // передние турбины-заборники под кромкой юбки (смотрят вперёд)
    { const g = k.group([sx * 2.15, -0.75, -3.2]);
      g.lathe([[0.62, -1.0], [0.72, -0.85], [0.75, 0.6], [0.6, 1.3], [0.3, 1.6]], bronzeD, { seg: 18, sew: 'all' });
      for (const z of [-0.55, -0.15, 0.25]) t1601InsetBand(g, 0.76, 0.05, tg, z, 24);   // t1601u C
      g.ring(0.66, 0.08, bronze, { p: [0, 0, -0.98], ts: 24 });
      // t1553u: opaque throat inside the gear socket; soft additive glow sits inside, not a clipped flat disc or camera sprite
      g.add(new THREE.CircleGeometry(0.58, 18), gun, [0, 0, -0.72], [0, PI, 0]);
      g.cyl(0.16, 0.22, 0.3, gun, { p: [0, 0, -1.0], r: [PI / 2, 0, 0] });
      for (let i = 0; i < 6; i++) g.box(0.06, 0.5, 0.04, gun, { p: [0, 0, -0.95], r: [0, 0, i / 6 * PI] });
      g.flatGlow(0x2dd4bf, 1.1, [0, 0, -0.82], [0, 0, -1], 0.9); }
    // стреловидные кормовые крылья: бронзовая рама + бирюзовая плита + огни по кромке
    k.plate([[sx * 2.3, 0.6], [sx * 5.3, 3.9], [sx * 6.2, 5.5], [sx * 4.9, 5.2], [sx * 2.4, 4.7]], 0.2, bronzeD, { bevel: 0.05, p: [0, -0.35, 0] });
    k.plate([[sx * 2.7, 1.6], [sx * 4.9, 4.0], [sx * 5.3, 4.8], [sx * 2.8, 4.3]], 0.08, teal, { p: [0, -0.2, 0] });
    { const ln = k.horn([[sx * 2.95, -0.168, 2.22], [sx * 3.6, -0.168, 2.92], [sx * 4.2, -0.168, 3.54], [sx * 4.85, -0.168, 4.18]], 0.018, 0.012, tg, { rs: 5, seg: 14 });
      ln.userData.cap = true; ln.userData.fxOnly = true; }   // t1601u C: одна сплошная линия по крылу
    k.horn([[sx * 2.3, -0.3, 0.6], [sx * 5.3, -0.3, 3.9], [sx * 6.2, -0.3, 5.5]], 0.06, 0.03, bronze, { rs: 5, seg: 10 });
    // кормовые гондолы (верх-бок): бронза, бирюзовые кольца, сопло
    { const g = k.group([sx * 1.95, 1.05, 3.0], [0.05, 0, 0]);
      g.lathe([[0.25, -2.2], [0.6, -1.9], [0.78, -1.2], [0.8, 2.0], [0.68, 2.6]], bronze, { seg: 18, sew: 'all' });   // t1552u: cap gondola ends so space does not show through
      for (const z of [-0.9, -0.3, 0.3, 0.9, 1.5]) t1601InsetBand(g, 0.82, 0.055, tg, z, 24);   // t1601u C
      g.engine([0, 0, 2.75], 0.55, 0x2dd4bf, bronzeD, { recess: true }); }
    // нижние кормовые гондолы под крыльями
    { const g = k.group([sx * 3.0, -0.75, 2.6]);
      g.lathe([[0.2, -1.4], [0.45, -1.2], [0.55, -0.6], [0.55, 1.4], [0.46, 1.8]], bronzeD, { seg: 16, sew: 'all' });   // t1552u
      for (const z of [-0.8, 0.6]) t1601InsetBand(g, 0.56, 0.05, tg, z, 20);   // t1601u C
      g.add(new THREE.CircleGeometry(0.34, 14), tg, [0, 0, -1.38], [0, PI, 0]); g.engine([0, 0, 1.9], 0.38, 0x2dd4bf, bronzeD, { recess: true }); }
  });
  for (const z of [4.4, 5.1]) k.mirror(sx => { const p = hullPt(S, z, sx * 1.25, 1.08); k.ball(0.13, tg, { p }); k.glow(0x2dd4bf, 1.0, p, 0.8); });
  k.engine([0, -0.1, 5.95], 0.45, 0x2dd4bf, bronzeD, { recess: true });   // t1552u: dark throat on the centre nozzle
  // t1599u C: галтели крыльев, сопел и боковых стволов. Новое — cap+fxOnly, хитбокс прежний.
  {
    const F = { gond: 0.36, low: 0.22, wing: 0.38, tub: 0.36, collar: 0.24 };
    const mark = m => { if (m) { m.userData.cap = true; m.userData.fxOnly = true; } return m; };
    k.mirror(sx => {
      mark(surf(k, (u, v) => {
        const a = u * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const gpx = sx * 1.95 + ca * 0.82, gpy = 1.05 + sa * 0.82, gpz = 2.45 + 0.15 * sa;
        const ha = Math.atan2(gpx, Math.max(0.08, gpy - 0.05));
        const h = hullPt(S, 2.35, ha, 1.015);
        const t = v, b = Math.sin(Math.PI * t) * F.gond;
        return [h[0] + (gpx - h[0]) * t + ca * b * 0.45, h[1] + (gpy - h[1]) * t + sa * b * 0.45, h[2] + (gpz - h[2]) * t + b * 0.1];
      }, 28, 7, bronze));
      mark(k.horn([
        [sx * 1.10, 0.72, 1.20],
        [sx * 1.55, 0.95, 2.10],
        [sx * 1.95, 1.05, 3.05],
        [sx * 1.95, 1.05, 4.00]
      ], 0.58 + F.gond * 0.9, 0.78, bronze, { rs: 10, seg: 22 }));
      mark(k.horn([
        [sx * 2.00, -0.40, 1.15],
        [sx * 2.55, -0.62, 1.90],
        [sx * 3.00, -0.75, 2.60],
        [sx * 3.00, -0.75, 3.35]
      ], 0.28 + F.low, 0.50, bronzeD, { rs: 8, seg: 18 }));
      mark(k.horn([
        [sx * 1.20, -0.10, 0.05],
        [sx * 2.05, -0.28, 0.55],
        [sx * 2.90, -0.35, 1.40],
        [sx * 3.85, -0.35, 2.35]
      ], 0.16 + F.wing * 0.55, 0.08, bronzeD, { rs: 8, seg: 18 }));
      const wingA = [], hullA = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, z = 0.25 + t * 3.6, xw = 2.25 + t * 1.9;
        wingA.push([sx * xw, -0.22, z]);
        hullA.push(hullPt(S, z, sx * (1.05 + t * 0.22), 1.02));
      }
      mark(membrane(k, hullA, wingA, bronze, { bulge: [sx * F.wing * 0.35, F.wing * 0.7, 0], nu: 10, nv: 10 }));
      mark(surf(k, (u, v) => {
        const t = u, z = 0.35 + t * 2.8;
        const h = hullPt(S, z, sx * (1.15 + t * 0.12), 1.02);
        const w = [sx * (2.35 + t * 1.2), -0.23, z + 0.15];
        const s = v, b = Math.sin(Math.PI * s) * F.wing;
        return [h[0] + (w[0] - h[0]) * s + sx * b * 0.25, h[1] + (w[1] - h[1]) * s + b * 0.4, h[2] + (w[2] - h[2]) * s];
      }, 12, 8, bronzeD));
      mark(k.horn([
        hullPt(S, -2.15, sx * 1.45, 1.015),
        hullPt(S, -2.70, sx * 1.75, 1.03),
        [sx * 2.15, -0.42, -3.10],
        [sx * 2.15, -0.58, -3.70],
        [sx * 2.15, -0.68, -4.20]
      ], 0.38 + F.tub * 0.7, 0.70, bronze, { rs: 10, seg: 24 }));
      const rimA = [], tubA = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, z = -2.20 - t * 1.85;
        rimA.push(hullPt(S, z, sx * (1.55 + t * 0.35), 1.04));
        tubA.push([sx * 2.15 + sx * 0.02, -0.75 + 0.32 * (1 - t * 0.35), -2.85 - t * 1.20]);
      }
      mark(membrane(k, rimA, tubA, bronze, { bulge: [sx * F.collar * 0.2, F.collar * 1.1, 0], nu: 10, nv: 10 }));
      mark(surf(k, (u, v) => {
        const a = (-0.2 + u * 1.4) * Math.PI;
        const ca = Math.cos(a), sa = Math.sin(a);
        const r = 0.76;
        const h = hullPt(S, -2.95, sx * (1.85 + u * 0.15), 1.03);
        const t = v, b = Math.sin(Math.PI * t) * F.tub;
        const px = h[0] + (sx * 2.15 + ca * r * 0.15 - h[0]) * t;
        const py = h[1] + (-0.75 + Math.max(0.15, sa) * r - h[1]) * t + b * 0.35;
        const pz = h[2] + (-3.25 - h[2]) * t;
        return [px, py, pz];
      }, 14, 7, bronze));
    });
  }
};
// 4 · Twinfin (v5) — серебряный курьер по эскизу: длинный плоский корпус-дротик с иглой-носом, поднятый спинной «верхний ярус» с узким фонарём, плоские боковые наплывы-чайны, две плоские гондолы по бортам, на гондолах два высоких узких сильно стреловидных киля, фиолетовые сопла
SHIPS[4] = k => {
  const PI = Math.PI;
  const sil = tmat(0xe8ebf0, 'panel', 4, 1, { metalness: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, bs: 0.6, emissive: 0x3a3e48, emissiveIntensity: 1 });
  const silD = tmat(0xc2c8d2, 'panel', 3, 1, { metalness: 0.6, roughness: 0.32, bs: 0.6, emissive: 0x2a2e36, emissiveIntensity: 1 });
  const dark = std(0x1a1d24, { metalness: 0.7, roughness: 0.4 }), seam = std(0x4a505c, { metalness: 0.6, roughness: 0.5 }), vio = glowM(0xb794ff, 2.2);
  // t1354u: боковые раструбы были из одностороннего dark без чаши — в покое (диск выхлопа скрыт) внутренняя стенка отсекалась и сопло читалось пустой трубой насквозь.
  //   Тот же металл, двусторонний, + непрозрачная чаша-горловина того же металла (Kit.engine recess). Позиции/радиусы прежние.
  const darkDS = std(0x1a1d24, { metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide });
  // основной корпус: линза, игла-нос чуть опущена
  const S = [[-8.7, 0.06, 0.04, 0.03, -0.5, 1.7], [-8.0, 0.48, 0.22, 0.16, -0.42, 1.7], [-5.8, 1.08, 0.5, 0.34, -0.25, 1.9], [-3.0, 1.55, 0.72, 0.48, -0.1, 2.0], [0, 1.78, 0.82, 0.55, 0, 2.1], [3, 1.84, 0.82, 0.56, 0, 2.2], [5.2, 1.64, 0.7, 0.52, 0, 2.2], [5.9, 1.32, 0.55, 0.45, 0, 2.2]];   // v5c: шире ~15%
  hull(k, S, sil, { nu: 40, nv: 60 });
  // спинной ярус: обтекатель от фонаря до кормы
  const D = [[-6.2, 0.02, 0.02, 0.02, 0.2, 2], [-5.0, 0.4, 0.28, 0.18, 0.45, 2], [-2.2, 0.75, 0.55, 0.3, 0.68, 2.2], [1.8, 0.85, 0.62, 0.3, 0.76, 2.4], [4.8, 0.75, 0.52, 0.3, 0.72, 2.4], [5.95, 0.58, 0.4, 0.25, 0.66, 2.4]];
  hull(k, D, silD, { nu: 28, nv: 44 });
  hullPatch(k, D, -5.0, -2.9, -0.75, 0.75, glassM(0x2a2350, { opacity: 0.94, emissive: 0x5b4bd0, emissiveIntensity: 0.35 }), { lift: 0.03, nu: 8, nv: 8 });
  hullLine(k, D, t => -5.1 + t * 10.9, () => 0, 0.03, seam, { s: 1.03, n: 30 });
  k.mirror(sx => hullLine(k, D, t => -4.9 + t * 10.6, () => sx * 1.15, 0.025, seam, { s: 1.02, n: 30 }));
  // панельные швы корпуса: поперечные и продольные
  for (const z of [-6.6, -4.6, -2.4, -0.4, 1.6, 3.6]) hullLine(k, S, () => z, t => -2.6 + t * 5.2, 0.016, seam, { s: 1.005, n: 22 });
  k.mirror(sx => { hullLine(k, S, t => -8.2 + t * 14, () => sx * 1.35, 0.02, seam, { s: 1.006, n: 36 }); hullLine(k, S, t => -7.0 + t * 12.8, () => sx * 0.75, 0.016, seam, { s: 1.006, n: 32 });
    hullLine(k, S, t => -6.0 + t * 11.5, () => sx * 1.62, 0.024, vio, { s: 1.012, n: 30 }); });
  k.mirror(sx => {
    // плоский наплыв-чайна вдоль нижнего борта, расширяется к корме
    k.plate([[sx * 0.2, -7.6], [sx * 1.5, -5.0], [sx * 2.55, -1.6], [sx * 3.35, 2.4], [sx * 3.45, 5.3], [sx * 1.3, 5.6], [sx * 0.55, -5.2]], 0.07, silD, { bevel: 0.02, p: [0, -0.3, 0] });
    for (const z of [-3.4, -0.6, 2.2, 4.4]) k.box(0.03, 0.03, 0.6, seam, { p: [sx * 2.3, -0.23, z], r: [0, sx * 0.35, 0] });
    // плоская гондола-двигатель по борту
    const N = [[-2.3, 0.62, 0.56, 0.5, 0, 4], [-1.9, 0.68, 0.62, 0.54, 0, 3.6], [1.0, 0.76, 0.7, 0.6, 0, 3.2], [4.8, 0.78, 0.7, 0.6, 0, 3.2], [5.9, 0.7, 0.62, 0.54, 0, 3.2]];
    const g = k.group([sx * 2.5, -0.12, 0]); hull(g, N, sil, { nu: 24, nv: 32, sew: 'back' });   // нос гондолы — открытый заборник (задумано), корма зашита
    // v5d: квадратное входное сопло заподлицо — сам торец гондолы квадратный и открытый, внутри утопленная тёмная горловина
    { const blk = std(0x07080b, { roughness: 1, side: THREE.DoubleSide });
      hull(g, [[-2.3, 0.6, 0.54, 0.48, 0, 4], [-1.5, 0.56, 0.5, 0.44, 0, 4]], blk, { sc: 0.985, nu: 24, nv: 4, flip: false, sew: false });   // внутренние стенки канала
      g.box(1.1, 0.94, 0.05, blk, { p: [0, 0, -1.55] });                                                            // дно горловины
      g.box(0.035, 0.9, 0.7, seam, { p: [0, 0, -1.92] });                                                            // утопленная перегородка
      hullLine(g, N, () => -2.26, t => t * TAU, 0.018, silD, { s: 1.0, n: 40 }); }                                   // тонкая кромка по контуру корпуса for (const z of [-0.4, 2.0, 4.0]) hullLine(g, N, () => z, t => -2.6 + t * 5.2, 0.016, seam, { s: 1.01, n: 18 });
    hullLine(g, N, t => -1.8 + t * 7.5, () => sx * 1.55, 0.02, seam, { s: 1.01, n: 20 });
    g.lathe([[0.52, 5.7], [0.62, 6.1], [0.58, 6.5]], dark, { seg: 16 }); g.engine([0, 0, 6.4], 0.55, 0xa78bfa, darkDS, { recess: true, matchMetal: true }); g.engineGlow(0xb794ff, 3.4, [0, 0, 7.1], 0.65);
    // высокий узкий стреловидный киль на гондоле, лёгкий развал наружу
    const fg = k.group([sx * 2.5, 0.5, 0], [0, 0, -sx * 0.1]);
    fg.fin([[0, 0.6], [0.32, 1.0], [4.08, 6.4], [4.28, 7.2], [4.12, 7.45], [0.32, 5.0], [0, 5.3]], 0.15, sil, { bevel: 0.04 });   // v5f: высота −20% (стреловидность по z прежняя)
    for (const [y, z0, z1] of [[1.2, 2.4, 5.4], [2.32, 4.0, 6.0], [3.36, 5.5, 6.7]]) fg.box(0.19, 0.025, z1 - z0, seam, { p: [0, y, (z0 + z1) / 2] });
    fg.box(0.19, 0.9, 0.03, seam, { p: [0, 1.76, 4.9], r: [0.95, 0, 0] });
    fg.horn([[0, 0.4, 0.75], [0, 4.2, 6.5]], 0.022, 0.018, vio, { rs: 4, seg: 8 }); fg.ball(0.07, vio, { p: [0, 4.24, 7.3] }); fg.glow(0xb794ff, 0.8, [0, 4.24, 7.4], 0.8);
  });
  // v5c: квадратные боковые воздухозаборники фюзеляжа
  k.mirror(sx => { const a0 = sx > 0 ? 1.45 : -2.05, a1 = sx > 0 ? 2.05 : -1.45;   // v5d: утопленные заподлицо панели-заборники
    hullPatch(k, S, -3.9, -2.9, a0, a1, std(0x07080b, { roughness: 1 }), { lift: 0.004, nu: 6, nv: 4 });
    for (const z of [-3.9, -2.9]) hullLine(k, S, () => z, t => a0 + t * (a1 - a0), 0.012, seam, { s: 1.006, n: 6 });
    for (const a of [a0, a1]) hullLine(k, S, t => -3.9 + t, () => a, 0.012, seam, { s: 1.006, n: 4 }); });
  // t1344u: корма — вместо плоской тёмной плашки 3.1×0.9 серебристый обтекатель продолжает корпус от шпангоута 5.9 и сходится в утопленное щелевое сопло
  const t1344cap = f => { const n0 = k.root.children.length; f(); for (const o of k.root.children.slice(n0)) if (o.isMesh) o.userData.cap = true; };   // t1344u: новые детали не участвуют в лучах addDetail — клёпки/плиты/решётки остаются на прежних местах
  t1344cap(() => { const SF = [[5.9, 1.32, 0.55, 0.45, 0, 2.2], [6.02, 1.33, 0.44, 0.38, 0.03, 2.3], [6.12, 1.3, 0.34, 0.3, 0.05, 2.4]];
    hull(k, SF, sil, { nu: 40, nv: 6, sew: false }).userData.nozzleMount = true;
    const SR = [[5.92, 1.02, 0.19, 0.17, 0.05, 2.4], [6.02, 1.18, 0.26, 0.23, 0.05, 2.4], [6.12, 1.3, 0.34, 0.3, 0.05, 2.4]];   // горловина: стенки уходят внутрь до торца корпуса
    hull(k, SR, std(0x3a3f4a, { metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide }), { nu: 40, nv: 6, sew: false }).userData.nozzleMount = true;
    hullLine(k, SF, () => 6.12, t => t * TAU, 0.045, silD, { s: 1.0, n: 48 }).userData.nozzleMount = true;   // кромка среза
    hullLine(k, SR, () => 6.0, t => t * TAU, 0.018, seam, { s: 1.0, n: 48 });
    k.add(new THREE.CircleGeometry(1, 40), glowM(0x8a6ae8, 0.9), [0, 0.05, 5.925], null, [1.03, 0.2, 1]); });   // дно щели: постоянное фиолетовое свечение (как огни килей), закрывает горловину
  // t737u: центральный факел — соосно среднему соплу-срезу кормы (центр [0, 0.05]); был в центре bbox (y +2.04 из-за высоких килей) → висел выше сопла
  k.flameAt([0, 0.05, 6.01]);
  k.slot([0, 0.05, 6.01], 1.25, 0.3, 0.5);   // t1131u: тот же срез — третье (щелевое) сопло со своим факелом
};
// 5 · Drift Manta — живой скат: широкие крылья с опущенными загнутыми концами, светлое брюхо, головные лопасти, голубые глаза и жабры, длинный хлыст
SHIPS[5] = k => {
  const PI = Math.PI, W = 8;
  const top = tmat(0x4a505a, 'rock', 2, 1, { metalness: 0.35, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.3, bs: 1.4, sheen: 0.6, sheenColor: new THREE.Color(0x3a5a9a) });
  const belly = tmat(0xc8d2e0, 'rock', 2, 1, { metalness: 0.1, roughness: 0.55, clearcoat: 0.3, bs: 0.6 }), bl = glowM(0x5fb0ff, 2.4);
  const zle = s => -3.0 - 1.2 * Math.sin(PI * Math.min(1, s / 0.42)) + 6.4 * Math.pow(s, 2.2), zte = s => 3.8 - 0.6 * s - 1.7 * Math.sin(PI * s);
  const thick = (s, v) => (1.05 * Math.pow(1 - s, 1.5) + 0.05) * Math.pow(Math.sin(PI * v), 0.6) * (1 - 0.25 * v);
  const droop = s => 3.6 * s * (1 - s) - 2.4 * Math.pow(s, 3);
  const P = (u, v, sgn) => { const x = (u * 2 - 1) * W, s = Math.abs(x) / W, z = zle(s) + (zte(s) - zle(s)) * v, t = thick(s, v); return [x, droop(s) + (sgn > 0 ? t : -t * 0.55), z]; };
  surf(k, (u, v) => P(u, v, 1), 64, 24, top); surf(k, (u, v) => P(u, v, -1), 64, 24, belly, { flip: true });
  for (const u of [0, 1]) surf(k, (w, v) => { const a = P(u, v, 1), b = P(u, v, -1); return a.map((c, j) => c + (b[j] - c) * w); }, 1, 24, belly).userData.cap = true;   // зашивка щели между спинкой и брюхом на законцовках
  // светлая кромка-«губа» по передней кромке снизу
  k.mirror(sx => { const e = []; for (let i = 0; i <= 24; i++) { const s = 0.1 + i / 24 * 0.88, x = sx * s * W; e.push([x, droop(s) - 0.02, zle(s) + 0.05]); } k.horn(e, 0.07, 0.03, belly, { rs: 5, seg: 48 }); });
  { const s0 = 0.0, s1 = 0.96;   // t1600u C: перо кромки светлой плиты к корпусу
    const st = (u, v) => {
      const s = s0 + u * (s1 - s0), x = s * W, vv = v * 0.24, th = thick(s, vv);
      let lift = 0.025;
      const featherS = 0.15;
      if (s < s0 + featherS) lift *= Math.max(0, (s - s0) / featherS);
      lift *= Math.min(1, (v + 0.002) / 0.07);
      return [x, droop(s) + th + lift, zle(s) + (zte(s) - zle(s)) * vv];
    };
    k.mirror(sx => { const m = surf(k, (u, v) => { const p = st(u, v); return [p[0] * sx, p[1], p[2]]; }, 40, 6, belly); m.userData.cap = true; }); }
  // спинной горб и гребень
  const B = [[-4.28, 0.012, 0.016, 0.012, 0.14, 2], [-3.70, 0.30, 0.28, 0.16, 0.18, 2], [-2.4, 1.0, 0.75, 0.3, 0.35, 2.2], [0.5, 1.35, 0.95, 0.3, 0.45, 2.2], [3.2, 0.9, 0.6, 0.3, 0.4, 2], [4.55, 0.20, 0.16, 0.14, 0.24, 2], [4.85, 0.07, 0.07, 0.07, 0.18, 2]];   // t1600u C: округлый нос-капля
  hull(k, B, top, { nu: 28, nv: 36 }); hullLine(k, B, t => -2.6 + t * 6.6, () => 0, 0.07, belly, { s: 1.0, n: 20 });
  // t1585u B: врезной свет по поверхности (кромка, сплошная жаберная линия, жила); без торчащих брусков
  const onW = (sx, s, v, lift = 0.007) => {
    const u = 0.5 + 0.5 * sx * s;
    const p = V3(P(u, v, 1));
    const du = V3(P(u + 0.002 * sx, v, 1)).sub(p);
    const dv = V3(P(u, Math.min(0.998, v + 0.002), 1)).sub(p);
    const n = new THREE.Vector3().crossVectors(du, dv).normalize(); if (n.y < 0) n.negate();
    return p.addScaledVector(n, lift).toArray();
  };
  const vAt = (s, z) => { const d = zte(s) - zle(s); return Math.max(0.02, Math.min(0.98, (z - zle(s)) / Math.max(0.2, d))); };
  const glowLine = (sx, s0, s1, vf, r0, r1, nseg = 28, lift = 0.007) => {
    const e = []; for (let i = 0; i <= nseg; i++) { const t = i / nseg, s = s0 + (s1 - s0) * t; e.push(onW(sx, s, typeof vf === 'function' ? vf(s, t) : vf, lift)); }
    const m = k.horn(e, r0, r1, bl, { rs: 5, seg: nseg * 2 }); m.userData.cap = true; m.userData.fxOnly = true; return m;
  };
  // головные лопасти (цефалические плавники) — плоские, загнуты внутрь
  k.mirror(sx => { blade(k, [[sx * 1.2, 0.3, -3.7], [sx * 1.5, 0.25, -4.7], [sx * 1.25, 0.0, -5.4], [sx * 0.85, -0.15, -5.6]], 0.38, 0.06, 0.3, top, { seg: 24, rs: 10 });
    const e = [sx * 1.35, 0.55, -3.3]; k.ball(0.17, bl, { p: e, s: [1.3, 0.7, 1] });
    // t1551u: свечение у корня головных лопастей — плоская накладка на поверхности с мягким затуханием (спрайт резался корпусом)
    { const sG = 1.35 / W, vG = (-3.3 - zle(sG)) / (zte(sG) - zle(sG)), uG = 0.5 + sx * sG / 2;
      const p0 = P(uG, vG, 1), pu = P(uG + 0.002 * sx, vG, 1), pv = P(uG, vG + 0.002, 1);
      const nG = V3([(pu[1] - p0[1]) * (pv[2] - p0[2]) - (pu[2] - p0[2]) * (pv[1] - p0[1]), (pu[2] - p0[2]) * (pv[0] - p0[0]) - (pu[0] - p0[0]) * (pv[2] - p0[2]), (pu[0] - p0[0]) * (pv[1] - p0[1]) - (pu[1] - p0[1]) * (pv[0] - p0[0])]).normalize(); if (nG.y < 0) nG.negate();
      const pG = V3(p0).addScaledVector(nG, 0.08);
      k.flatGlow(0x7cc4ff, 2.6, pG.toArray(), nG.toArray(), 0.9); }
    glowLine(sx, 0.10, 0.97, 0.03, 0.020, 0.010, 36, 0.006);
    glowLine(sx, 0.14, 0.40, (s) => vAt(s, zle(s) + 1.6), 0.018, 0.013, 24, 0.006);
    glowLine(sx, 0.16, 0.36, (s) => Math.min(0.7, vAt(s, zle(s) + 1.6) + 0.10), 0.012, 0.009, 20, 0.006);
    glowLine(sx, 0.14, 0.90, 0.30, 0.016, 0.010, 32, 0.007);
    k.glow(0x60a5fa, 1.4, [sx * 7.6, droop(0.95), zle(0.95) + 0.3], 0.6);
  });
  // хлыст-хвост
  k.horn([[0, 0.25, 3.6], [0, 0.2, 5.6], [0.1, -0.1, 8.0], [0.4, -0.6, 10.2]], 0.26, 0.02, top, { rs: 7, seg: 40 });
  k.mirror(sx => k.engine([sx * 0.7, 0.15, 3.9], 0.32, 0x60a5fa, belly));
  k.rec.fx = { kind: 'manta-wave', amp: 0.32, period: 3.2, cycles: 1.15, ready: false };   // t1585u B: визуальное покачивание крыльев, хитбокс от покоя
  // t1600u C: галтели стыков кормы, крыльев и рогов; нос-капля. Новые обтекатели — cap+fxOnly.
  {
    const F = { fillet: 0.22, hornR0: 0.40, hornR1: 0.34, pylZ: 1.45, pylR0: 0.42, pylY: 0.28, nose: 0.22 };
    const cap = m => { if (m) { m.userData.cap = true; m.userData.fxOnly = true; } return m; };
    const zClamp = z => Math.max(B[0][0] + 0.04, Math.min(B[B.length - 1][0] - 0.04, z));
    k.mirror(sx => cap(surf(k, (u, v) => {
      const z = zClamp(-3.35 + 7.7 * u);
      const a = sx * (PI * 0.58 + 0.50 * (1 - v));
      const h = hullPt(B, z, a, 1);
      const s = Math.min(0.98, Math.max(0.02, Math.abs(h[0]) / W));
      const w = P(0.5 + 0.5 * sx * s, vAt(s, z), 1);
      const t = v;
      const bulge = Math.sin(Math.PI * t) * F.fillet * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.05)));
      return [h[0] + (w[0] - h[0]) * t + sx * bulge * 0.45, h[1] + (w[1] - h[1]) * t + bulge * 0.30, h[2] + (w[2] - h[2]) * t];
    }, 28, 8, top)));
    k.mirror(sx => {
      cap(k.horn([
        [sx * 0.40, 0.20, -3.10],
        [sx * 0.80, 0.28, -3.40],
        [sx * 1.20, 0.30, -3.70],
        [sx * 1.42, 0.26, -4.25]
      ], F.hornR0, F.hornR1, top, { rs: 8, seg: 22 }));
      const alongW = [], alongH = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, s = 0.08 + t * 0.22, z = zle(s) + 0.15 + t * 0.55;
        alongW.push(P(0.5 + 0.5 * sx * s, vAt(s, z), 1));
        alongH.push([sx * (1.15 + t * 0.25), 0.30 - t * 0.08, -3.65 - t * 0.70]);
      }
      cap(membrane(k, alongW, alongH, top, { bulge: [sx * 0.04, F.fillet * 0.6, 0], nu: 8, nv: 10 }));
    });
    k.mirror(sx => {
      const ex = sx * 0.7, ey = 0.15, ez = 3.9, er = 0.32, len = er * 1.4, zLip = ez - len * 0.5;
      cap(k.horn([
        [ex * 0.12, ey + F.pylY, ez - F.pylZ],
        [ex * 0.45, ey + F.pylY * 0.55, ez - F.pylZ * 0.62],
        [ex * 0.85, ey + 0.04, zLip - 0.05],
        [ex, ey, zLip + 0.10],
        [ex, ey, ez + 0.02]
      ], F.pylR0, er * 0.92, top, { rs: 8, seg: 24 }));
      cap(k.horn([
        [ex * 0.20, ey - 0.08, ez - F.pylZ * 0.70],
        [ex * 0.70, ey - 0.04, zLip],
        [ex, ey, ez]
      ], F.pylR0 * 0.72, er * 0.80, belly, { rs: 6, seg: 16 }));
    });
    cap(k.horn([
      [0, 0.42, 3.15],
      [0, 0.30, 3.55],
      [0, 0.22, 4.15],
      [0, 0.16, 5.20]
    ], 0.36, 0.16, top, { rs: 7, seg: 18 }));
    cap(k.ball(0.14 + F.nose * 0.35, top, { p: [0, 0.13, B[0][0] + 0.06], s: [1.05, 0.95, 1.45 + F.nose] }));
  }
};
// 6 · Odin Spike — ледяное копьё: связка гранёных ледяных стволов, обросших шипами назад, лучистая корона с синей эмблемой, оранжевые руны, синие двигатели
SHIPS[6] = k0 => {
  const k = k0.group(); k.root.scale.set(0.92, 0.88, 1.18);   // v5: утончённый — уже и длиннее
  const R = rng(606), PI = Math.PI;
  const ice = tmat(0xeaf4ff, 'ice', 2, 3, { metalness: 0.25, roughness: 0.28, flatShading: true, bs: 2 });
  const iceB = tmat(0xb9d4f2, 'ice', 1, 2, { metalness: 0.3, roughness: 0.3, flatShading: true, bs: 2 });
  const blueG = glowM(0x3f8dff, 2.2), rune = glowM(0xff8a2a, 2.0), steel = std(0x5c6878, { metalness: 0.9, roughness: 0.3 });
  const P = [[0, -8.4], [0.5, -6.2], [1.15, -3], [1.55, 0], [1.6, 2.5], [1.3, 4.6], [0.85, 5.6]];
  const rad = z => { for (let i = 0; i < P.length - 1; i++) if (z <= P[i + 1][1]) { const t = (z - P[i][1]) / (P[i + 1][1] - P[i][1]); return P[i][0] + (P[i + 1][0] - P[i][0]) * t; } return 0.7; };
  k.lathe(P, ice, { sew: 'all', seg: 6, sy: 0.75 });
  // связка стволов-кристаллов
  for (const [x, y, l, r] of [[1.0, 0.4, 10.5, 0.45], [-1.0, 0.4, 10.5, 0.45], [0.8, -0.55, 9.5, 0.38], [-0.8, -0.55, 9.5, 0.38], [0, 0.95, 11.5, 0.45], [1.6, -0.1, 8, 0.32], [-1.6, -0.1, 8, 0.32]])
    k.gem(r, l, x % 2 ? iceB : ice, { p: [x, y, 0.6 - l * 0.12], front: 0.75, seg: 5 });
  // копейный пучок на носу
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.gem(0.16, 3.2 + R() * 1.4, ice, { p: [Math.cos(a) * 0.35, Math.sin(a) * 0.28, -7.2], front: 0.85, seg: 4, r: [Math.sin(a) * 0.08, -Math.cos(a) * 0.08, 0] }); }
  // шипы, заломленные назад
  for (let i = 0; i < 60; i++) { const z = -5.6 + Math.pow(R(), 0.8) * 10.4, a = (R() - 0.5) * 2 * PI * 0.88, rr = rad(z), sn = Math.sin(a), cs = Math.cos(a);
    const base = [sn * rr * 1.05, cs * rr * 0.8, z], len = 0.7 + R() * 0.8 + (z + 6) * 0.07, sw = 1.9 + R() * 0.9;
    k.spike(base, [sn * 0.8, cs * 0.75 + 0.1, sw], len, 0.18 + R() * 0.12, R() < 0.3 ? iceB : ice, 4); }
  // крупные боковые лезвия
  k.mirror(sx => { for (let i = 0; i < 4; i++) k.spike([sx * 1.45, -0.1 + i * 0.1, -3.4 + i * 2.1], [sx * 0.6, 0.18, 1.9], 2.6 + i * 0.45, 0.34, iceB, 4); });
  // корона-нимб с эмблемой
  const cr = k.group([0, 2.2, 3.0], [-0.15, 0, 0]); cr.root.scale.setScalar(0.8);
  for (let i = 0; i < 17; i++) { const a = -PI * 0.62 + i / 16 * PI * 1.24, L = 1.2 + (i % 2 ? 0.7 : 1.4) * (1 - Math.abs(a) / PI * 0.6);
    cr.spike([Math.sin(a) * 0.9, Math.cos(a) * 0.9, 0], [Math.sin(a), Math.cos(a), 0.12], L, 0.16, i % 2 ? iceB : ice, 4); }
  cr.ring(0.95, 0.12, steel, { ts: 32 }); cr.ring(0.72, 0.07, blueG, { ts: 32 });
  cr.add(new THREE.CircleGeometry(0.66, 32), phys(0x1a4fb8, { metalness: 0.4, roughness: 0.2, emissive: 0x2a6cff, emissiveIntensity: 0.9, side: THREE.DoubleSide }), [0, 0, 0.02]);
  cr.gem(0.22, 0.5, blueG, { seg: 6, p: [0, 0, -0.1] }); cr.glow(0x5aa0ff, 3.2, [0, 0, -0.2], 0.55);
  k.horn([[0, 1.0, 2.2], [0, 1.7, 2.7], [0, 1.6, 3.0]], 0.3, 0.22, iceB);
  // оранжевые руны-трещины
  k.mirror(sx => { for (let i = 0; i < 6; i++) { const z = -4 + i * 1.5, rr = rad(z); k.horn([[sx * rr * 0.98, 0.6, z], [sx * rr * 1.02, 0.2, z + 0.4], [sx * rr * 0.98, 0.5, z + 0.8], [sx * rr, 0.1, z + 1.0]], 0.07, 0.07, rune, { rs: 4, seg: 8 }); } });
  // корма и двигатели
  k.lathe([[0.9, 5.2], [1.05, 5.8], [0.85, 6.3]], steel, { sew: 'all', seg: 6, sy: 0.75 });
  k.engine([0, 0, 6.5], 0.55, 0x4a9cff); k.mirror(sx => k.engine([sx * 0.95, -0.25, 6.2], 0.38, 0x4a9cff));
};
// 7 · Amber Beetle — «яйцо»: глянцевый янтарный купол, тёмно-бронзовая резная рама спереди/снизу, янтарные иллюминаторы, большой фронтальный глаз-фара
SHIPS[7] = k0 => {
  const k = k0.group(); k.root.scale.set(1.08, 1.08, 0.8);
  const PI = Math.PI;
  const amber = phys(0xffad2a, { metalness: 0.55, roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.28, emissive: 0x6a3000, emissiveIntensity: 0.35, map: tx('panel', 4, 3, true), bumpMap: tx('panel', 4, 3), bumpScale: 1.7 });   // t1554u: panel seams/rivet bump like the bronze frame; less plastic gloss
  const bronze = tmat(0x9a7040, 'panel', 3, 2, { metalness: 0.6, roughness: 0.35, bs: 2 }), bronzeD = std(0x5a3e1e, { metalness: 0.7, roughness: 0.35 });
  const lamp = glowM(0xffa020, 2.4), port = phys(0xffb030, { metalness: 0.2, roughness: 0.05, emissive: 0xff8a00, emissiveIntensity: 1.3 });
  const S = [[-5.4, 0.05, 0.05, 0.05, -0.2, 2], [-5.0, 1.3, 1.2, 1.1, -0.2, 2], [-3.6, 2.2, 2.0, 1.7, -0.1, 2], [-1, 2.6, 2.45, 1.95, 0, 2], [1.8, 2.5, 2.4, 1.85, 0.05, 2], [3.8, 1.9, 1.85, 1.4, 0.1, 2], [5.0, 0.9, 0.9, 0.7, 0.1, 2], [5.4, 0.1, 0.1, 0.1, 0.1, 2]];
  hull(k, S, amber, { nu: 48, nv: 48 });
  // граница рамы: спереди охватывает всё, к корме — только низ (диагональ)
  const c = v => 0.04 + 0.7 * PI * smooth01(v * 1.6);
  hullPatch(k, S, -5.35, 5.0, v => c(v), v => TAU - c(v), bronze, { lift: 0.035, nu: 48, nv: 40 });
  k.mirror(sx => {
    hullLine(k, S, t => -5.2 + t * 10.1, t => sx * c(t), 0.12, bronzeD, { s: 1.05, n: 40 });
    // завитки-рёбра на раме
    for (let i = 0; i < 4; i++) hullLine(k, S, t => -4.3 + i * 1.6 + t * 2.2, t => sx * (c((i * 1.6 + 0.9) / 10) + 0.15 + t * (0.9 - i * 0.05) + 0.3 * Math.sin(t * PI)), 0.07, bronzeD, { s: 1.06, n: 16 });
    hullLine(k, S, t => -4.6 + t * 8.8, () => sx * PI * 0.8, 0.09, bronzeD, { s: 1.055, n: 30 });
    // иллюминаторы
    for (let i = 0; i < 4; i++) { const z = -3.4 + i * 1.5, a = sx * (PI * 0.6 + (i % 2) * 0.14), p = hullPt(S, z, a, 1.04), n = hullN(S, z, a);
      stick(k.ring(0.5, 0.12, bronzeD, { p, ts: 20 }), n, [0, 0, 1]); k.ball(0.4, port, { p, s: [1, 1, 1] }).userData.noDetail = true; }   // t1556u: procedural rivets must not sit on the orange ports
    // подкрылки-упоры
    k.horn([[sx * 1.6, -1.5, -2.5], [sx * 2.3, -1.9, -1.5], [sx * 2.4, -2.0, 0.5]], 0.18, 0.1, bronzeD);
  });
  // большой глаз-фара
  const e = k.group([0, -0.05, -5.35]);
  for (const [R0, t] of [[1.2, 0.13], [0.95, 0.1], [0.7, 0.08]]) e.ring(R0, t, R0 > 1 ? bronzeD : bronze, { ts: 32 });
  e.ball(0.6, port, { s: [1, 1, 0.6] }); e.ball(0.3, lamp, { p: [0, 0, -0.25] }); e.glow(0xffa030, 3.4, [0, 0, -0.5], 0.7);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; e.box(0.12, 0.35, 0.2, bronzeD, { p: [Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0.1], r: [0, 0, a + PI / 2] }); }
  // корма
  const mount = k.lathe([[0.95, 4.9], [0.85, 5.6], [0.6, 5.9]], bronzeD, { sew: 'all', seg: 20 });
  const ports = [[0.55, -0.2, 5.8, 0.38], [-0.55, -0.2, 5.8, 0.38], [0, 0.55, 5.7, 0.3]];
  // The mounting cone/cap crosses all three openings. Recess only that hidden mount area,
  // after sewing/detail placement, so the hull, outer bells and procedural decorations stay put.
  k.rec.recessMount = { mesh: mount, ports };
  for (const [x, y, z, r] of ports) k.engine([x, y, z], r, 0xffa030, undefined, { recess: true });
};
// 8 · Ghost Trireme — призрачная галера: полупрозрачный резной корпус с привальными брусами и завитками, решётчатый фальшборт, кормовая надстройка с арочными окнами, нос-волюта с головой, три ряда вёсел, зелёное сияние снизу
SHIPS[8] = k => {
  const R = rng(808), PI = Math.PI;
  const gh = new THREE.MeshPhysicalMaterial({ color: 0xa8f0ff, map: xtex('planks', 1, 6, true), bumpMap: xtex('planks', 1, 6), bumpScale: 3, emissive: 0x1a9ab8, emissiveIntensity: 0.6, emissiveMap: xtex('planks', 1, 6, true),
    metalness: 0.1, roughness: 0.45, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  const ghIn = new THREE.MeshStandardMaterial({ color: 0x1a5a6a, emissive: 0x2a9ab0, emissiveIntensity: 0.6, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  const gl = new THREE.MeshStandardMaterial({ color: 0xd0fbff, emissive: 0x4ad8e8, emissiveIntensity: 0.75, transparent: true, opacity: 0.85, metalness: 0.1, roughness: 0.4, side: THREE.DoubleSide });
  const glS = new THREE.MeshStandardMaterial({ color: 0xa0ffe0, emissive: 0x40f0c0, emissiveIntensity: 1.1, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  const line = glowM(0x6effe0, 2.2), win = glowM(0xb8fff0, 2.0);
  const S = [[-6.4, 0.1, 0.2, 0.3, 1.9, 3], [-5.7, 0.7, 0.2, 1.6, 1.2, 3], [-3.8, 1.35, 0.2, 2.1, 0.5, 3], [0, 1.55, 0.2, 2.2, 0.2, 3], [3, 1.4, 0.2, 2.0, 0.4, 3], [4.8, 0.95, 0.2, 1.5, 0.9, 3], [5.8, 0.3, 0.2, 0.8, 1.5, 3]];
  hull(k, S, gh, { nu: 36, nv: 56 }); hull(k, S, ghIn, { nu: 24, nv: 36, sc: 0.95 });
  const top = z => { const s = stn(S, z); return s[3] + s[1] * 0.98; }, wd = z => stn(S, z)[0];
  k.mirror(sx => {
    // привальные брусы (wales) и резные завитки
    for (let i = 0; i < 4; i++) hullLine(k, S, t => -5.5 + t * 11, () => sx * (PI * 0.5 + 0.12 + i * 0.13), 0.07 - i * 0.008, gl, { s: 1.03, n: 40 });
    for (let i = 0; i < 5; i++) { const z0 = -3.4 + i * 1.7, pts = []; for (let j = 0; j <= 14; j++) { const t = j / 14, a = t * PI * 2.2, rr = 0.35 * (1 - t * 0.7); const p = hullPt(S, z0 + Math.cos(a) * rr, sx * (PI * 0.5 + 0.35 + Math.sin(a) * rr * 0.25), 1.04); pts.push(p); }
      k.horn(pts, 0.035, 0.02, line, { seg: 30, rs: 4 }); }
    // решётчатый фальшборт: балясины, поручни, Х-решётка
    const rail = [], low = []; for (let i = 0; i <= 40; i++) { const z = -5.7 + i * 0.27, x = sx * wd(z) * 0.98; rail.push([x, top(z) + 0.62, z]); low.push([x, top(z) + 0.08, z]);
      if (z < 5.2) k.cyl(0.03, 0.03, 0.56, gl, { p: [x, top(z) + 0.34, z], seg: 5 }); }
    k.horn(rail, 0.065, 0.065, gl, { seg: 80 }); k.horn(low, 0.05, 0.05, gl, { seg: 80 });
    for (let i = 0; i < 18; i++) { const z = -5.0 + i * 0.55, x = sx * wd(z) * 0.98, x2 = sx * wd(z + 0.55) * 0.98;
      k.horn([[x, top(z) + 0.1, z], [x2, top(z + 0.55) + 0.6, z + 0.55]], 0.018, 0.018, gl, { rs: 3, seg: 2 }); k.horn([[x, top(z) + 0.6, z], [x2, top(z + 0.55) + 0.1, z + 0.55]], 0.018, 0.018, gl, { rs: 3, seg: 2 }); }
    for (let i = 0; i < 9; i++) { const z = -3.6 + i * 0.85; const sh = k.add(new THREE.CircleGeometry(0.17, 14), gl, [sx * (wd(z) + 0.05), top(z) + 0.3, z]); sh.rotation.y = sx * PI / 2; k.ring(0.17, 0.025, line, { p: [sx * (wd(z) + 0.07), top(z) + 0.3, z], r: [0, PI / 2, 0], ts: 16 }); }
    // вёсла: три яруса, с портами
    for (let b = 0; b < 3; b++) for (let i = 0; i < 11; i++) { const z = -4.0 + i * 0.75 + b * 0.18, w = wd(z), y0 = stn(S, z)[3] - 0.15 - b * 0.42;
      const p0 = [sx * w, y0, z], p1 = [sx * (w + 2.6 + b * 0.3), y0 - 2.6 - b * 0.15, z + 3.4];
      k.ring(0.09, 0.025, line, { p: [sx * (w + 0.02), y0, z], r: [0, PI / 2, 0], ts: 10, rs: 4 });
      k.horn([p0, p1], 0.04, 0.03, gl, { rs: 4, seg: 2 }); k.horn([p1, [p1[0] + sx * 0.45, p1[1] - 0.45, p1[2] + 0.6]], 0.08, 0.05, glS, { rs: 4, seg: 2 }); }
    k.horn(Array.from({ length: 21 }, (_, i) => { const z = -5.5 + i * 0.52; return hullPt(S, z, sx * PI * 0.62, 1.02); }), 0.06, 0.06, line, { seg: 60 });
    // глаза-апотропеи на носу
    { const p = hullPt(S, -5.2, sx * PI * 0.55, 1.05); k.ring(0.22, 0.04, line, { p, r: [0, sx * PI / 2.4, 0], ts: 16 }); k.ball(0.1, win, { p }); }
    // кормовые рулевые вёсла
    k.horn([[sx * 0.9, top(4.6) + 0.3, 4.6], [sx * 1.3, -1.0, 5.4], [sx * 1.4, -2.0, 5.6]], 0.07, 0.05, gl); k.box(0.06, 1.0, 0.5, glS, { p: [sx * 1.4, -2.2, 5.6] });
  });
  surf(k, (u, v) => { const z = -5.6 + v * 10.8, w = wd(z) * 0.97; return [(u * 2 - 1) * w, top(z) + 0.02, z]; }, 6, 30, gh);
  for (let i = 0; i < 16; i++) { const z = -4.8 + i * 0.6; k.box(wd(z) * 1.9, 0.04, 0.06, gl, { p: [0, top(z) + 0.05, z] }); }
  // Continuous forefoot: overlap the three unchanged ram roots and bury the rear inside the hull.
  k.fin([[-1.13, -5.64], [-0.27, -5.64], [-0.28, -4.65], [-0.86, -4.65]], 0.34, gh).userData.ramMount = true;
  // нос: трёхзубый таран, волюта с головой
  for (const dy of [-0.25, 0, 0.25]) k.spike([0, -0.7 + dy, -5.6], [0, 0.03, -1], 1.7 - Math.abs(dy) * 2, 0.16, gl, 4);
  k.horn([[0, 1.8, -6.3], [0, 2.8, -6.9], [0, 4.2, -6.9], [0, 4.9, -6.3], [0, 4.6, -5.7], [0, 4.1, -5.9], [0, 4.25, -6.25]], 0.34, 0.08, gh, { seg: 40 });
  k.ball(0.38, gh, { p: [0, 4.95, -6.75], s: [0.7, 0.8, 1.2] }); k.spike([0, 4.95, -7.1], [0, -0.2, -1], 0.6, 0.2, gh, 6); k.ball(0.07, win, { p: [0.2, 5.05, -6.95] }); k.ball(0.07, win, { p: [-0.2, 5.05, -6.95] });
  k.fin([[1.4, -6.1], [3.8, -6.7], [3.0, -5.6], [1.4, -5.2]], 0.12, gh);
  k.box(1.8, 0.6, 1.2, gh, { p: [0, top(-4.5) + 0.3, -4.6] }); k.box(2.0, 0.08, 1.4, gl, { p: [0, top(-4.5) + 0.62, -4.6] });
  // корма: завиток, двухъярусная надстройка с арочными окнами
  k.horn([[0, 1.5, 5.6], [0, 2.6, 6.3], [0, 3.8, 6.1], [0, 4.1, 5.3], [0, 3.6, 4.9], [0, 3.3, 5.2]], 0.32, 0.08, gh, { seg: 36 });
  const sy = top(4);
  k.box(2.2, 1.0, 2.0, gh, { p: [0, sy + 0.5, 4.0] }); k.box(2.5, 0.1, 2.3, gl, { p: [0, sy + 1.05, 4.0] });
  k.box(1.6, 0.7, 1.3, gh, { p: [0, sy + 1.45, 4.2] }); k.box(1.8, 0.08, 1.5, gl, { p: [0, sy + 1.82, 4.2] });
  k.mirror(sx => { for (let i = 0; i < 3; i++) { k.box(0.03, 0.42, 0.3, win, { p: [sx * 1.11, sy + 0.5, 3.4 + i * 0.6] }); k.ball(0.15, win, { p: [sx * 1.11, sy + 0.72, 3.4 + i * 0.6], s: [0.2, 1, 1] }); }
    for (let i = 0; i < 4; i++) k.cyl(0.03, 0.03, 0.4, gl, { p: [sx * 0.85, sy + 2.05, 3.7 + i * 0.35], seg: 5 }); });
  for (let i = 0; i < 4; i++) k.box(0.3, 0.4, 0.03, win, { p: [-0.6 + i * 0.4, sy + 0.5, 5.02] });
  for (const z of [-2, 1]) { k.cyl(0.08, 0.06, 2.6, gl, { p: [0, top(z) + 1.3, z], seg: 6 }); k.box(1.6, 0.06, 0.06, gl, { p: [0, top(z) + 2.3, z] }); }
  for (let i = 0; i < 7; i++) k.glow(0x5affd0, 4, [0, -1.5, -4.5 + i * 1.5], 0.24);
  // t1546u: сопло на голографической проекции снято — внутри есть настоящий корабль со своими соплами.
};

// t1390 staging: производные карты швов из того же canvas 'panel' (без новой геометрии, только Hook Fang redP).
const hfSeamCache = new Map();
function hfSeamCanvas(mode) {
  if (hfSeamCache.has(mode)) return hfSeamCache.get(mode);
  const src = ptexCanvas('panel');
  if (!src) { hfSeamCache.set(mode, null); return null; }
  const S = src.width, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  const clamp = v => v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0;
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i];
    let v;
    if (mode === 'emPlate') {
      // плиты ~1, швы ~0.06: свечение обводит панели, канавки почти не светятся
      const t = (lum - 48) / 107; const u = t < 0 ? 0 : t > 1 ? 1 : t;
      v = clamp(16 + u * 239);
    } else if (mode === 'emSeam') {
      // швы яркие, плиты тусклые (пол ~0.18, чтобы плиты G не погасли)
      const t = (100 - lum) / 58; const u = t < 0 ? 0 : t > 1 ? 1 : t;
      v = clamp(46 + u * 209);
    } else if (mode === 'mapHi') {
      // тот же рисунок, швы темнее, плиты чуть светлее — больше контраста в albedo
      v = clamp(18 + (lum - 42) * 1.55);
    } else v = lum;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  hfSeamCache.set(mode, c); return c;
}
function hfSeamTex(mode, rx = 1, ry = 1, color = false) {
  const c = hfSeamCanvas(mode); if (!c) return null;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
}
// 9 · Hook Fang (легенда) — тяжёлый бронежук-хищник: гранёный (8-гранный) сегментный панцирь, рваные алые бронеплиты, четыре серпа-клешни (клинки, а не трубы)
SHIPS[9] = k0 => {
  const k = k0.group(); k.root.scale.set(1, 1, 0.8);   // коренастее, как на эскизе
  const R = rng(909), PI = Math.PI, SX = 1.28, SY = 0.86, Vc = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const pt = (rx, ry) => ptex('panel', rx, ry, true), pb = (rx, ry) => ptex('panel', rx, ry);
  const arm = phys(0x2a2b30, { metalness: 0.8, roughness: 0.52, clearcoat: 0.5, clearcoatRoughness: 0.35, map: pt(3, 1.5), roughnessMap: pb(3, 1.5), bumpMap: pb(3, 1.5), bumpScale: 3, flatShading: true, side: THREE.DoubleSide });
  const armD = phys(0x17181c, { metalness: 0.75, roughness: 0.55, clearcoat: 0.4, map: pt(2, 2), bumpMap: pb(2, 2), bumpScale: 2.5, flatShading: true, side: THREE.DoubleSide });
  const clawM = phys(0x1b1c20, { metalness: 0.85, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.25, map: pt(1, 3), bumpMap: pb(1, 3), bumpScale: 2, side: THREE.DoubleSide });
  // t1390 staging вариант C: сильнее bump (4.2) + чуть светлее albedo плит и слабее emissive, чтобы свет показал рельеф. Волна как есть.
  // t1406u: аура ×2 — EI и амплитуда волны удвоены (цвета, швы C bump 4.2, волна G 2.4с/30% без изменений). Сопла не тронуты.
  const redP = phys(0x9a1018, { metalness: 0.5, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.18, emissive: 0x9a0c16, emissiveIntensity: 1.48, map: pt(1, 1), bumpMap: pb(1, 1), bumpScale: 4.2, roughnessMap: pb(1, 1), side: THREE.DoubleSide });
  const red = glowM(0xff1028, 6.90), redS = glowM(0xff2430, 8.10), gun = std(0x2c2e34, { metalness: 0.95, roughness: 0.3 });
  // ---- корпус: гранёное тело, тупой бронированный лоб, толстая середина, корма чуть сужена ----
  const prof = [[0, -7.3], [0.95, -7.2], [1.5, -6.85], [1.85, -6.2], [2.05, -5.0], [2.15, -3.0], [2.2, -0.5], [2.15, 2.0], [2.0, 4.2], [1.75, 5.8], [1.45, 6.8], [1.2, 7.2]];
  const rAt = z => { if (z <= prof[0][1]) return 0; for (let i = 1; i < prof.length; i++) if (z <= prof[i][1]) { const [r0, z0] = prof[i - 1], [r1, z1] = prof[i]; return r0 + (r1 - r0) * (z - z0) / (z1 - z0); } return prof[prof.length - 1][0]; };
  const UP5 = { seg: 5, sx: SX, sy: SY, phi0: 3 * PI / 8, phi: 5 * PI / 4 };   // верхние 5 граней (борт-диагональ-спина-диагональ-борт)
  k.lathe(prof, armD, { sew: 'all', seg: 8, sx: SX, sy: SY, phi0: PI / 8 });
  // накладка на грань f (0 — киль, 2 — борт +x, 4 — спина, 6 — борт −x) в точке z; s — масштаб радиуса поверхности
  const faceAt = (z, f, s) => { const r = rAt(z) * s, a1 = f * PI / 4 - PI / 8, a2 = a1 + PI / 4;
    const v1 = Vc(r * SX * Math.sin(a1), -r * SY * Math.cos(a1), z), v2 = Vc(r * SX * Math.sin(a2), -r * SY * Math.cos(a2), z);
    return { c: v1.clone().add(v2).multiplyScalar(0.5), e: v2.clone().sub(v1) }; };
  const basis = (m, E, N, A) => m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(E, N, A));
  const decal = (z, f, len, wid, th, mat, s = 1, lat = 0) => {
    const F = faceAt(z, f, s), A = faceAt(z + 0.25, f, s).c.sub(faceAt(z - 0.25, f, s).c).normalize();
    let E = F.e.clone().normalize(); A.addScaledVector(E, -A.dot(E)).normalize(); let N = Vc().crossVectors(A, E);
    if (N.dot(Vc(F.c.x, F.c.y, 0)) < 0) { E.negate(); N.negate(); }
    const m = k.box(Math.min(wid, F.e.length() * 0.92), th, len, mat); m.position.copy(F.c).addScaledVector(E, lat * F.e.length()).addScaledVector(N, th * 0.35); basis(m, E, N, A); return m; };
  // ---- налегающие тергиты: 10 гранёных колец с приподнятой задней губой (черепица) ----
  const T = [-6.7, -5.45, -4.2, -2.75, -1.35, 0.1, 1.5, 2.9, 4.3, 5.6, 6.9], S = [];
  for (let i = 0; i < T.length - 1; i++) {
    const za = T[i] - 0.18, zb = T[i + 1] + 0.08, zm = (za + zb) / 2, s = 1.055 + 0.02 * Math.sin(i * 1.9) + (i > 1 && i < 7 ? 0.02 : 0); S.push(s);
    k.lathe([[rAt(za) * 0.99, za], [rAt(za + 0.12) * (s - 0.02), za + 0.12], [rAt(zm) * s, zm], [rAt(zb) * (s + 0.04), zb - 0.14], [rAt(zb) * (s + 0.035), zb - 0.05], [rAt(zb) * 0.98, zb]], i % 3 === 1 ? armD : arm, UP5);
    // рваные алые бронеплиты и тёмные накладки — разного размера, не полосами
    for (const f of [2, 3, 4]) {
      const fs = f === 4 ? [4] : [f, 8 - f];
      if (R() < (f === 4 ? 0.3 : 0.42)) { const len = (zb - za) * (0.3 + R() * 0.45), wid = 0.35 + R() * 0.9, z = za + 0.2 + R() * (zb - za - 0.4 - len) + len / 2, lat = (R() - 0.5) * 0.3;
        for (const ff of fs) { decal(z, ff, len, wid, 0.07, redP, s + 0.01, lat); if (R() < 0.35) decal(z - len * 0.5 - 0.06, ff, 0.05, wid * 0.8, 0.08, red, s + 0.012, lat); } }
      else if (R() < 0.5) { const len = (zb - za) * (0.25 + R() * 0.4), wid = 0.3 + R() * 0.7, z = za + 0.25 + R() * (zb - za - 0.5 - len) + len / 2, lat = (R() - 0.5) * 0.3;
        for (const ff of fs) decal(z, ff, len, wid, 0.12, armD, s + 0.01, lat); }
    }
  }
  // t1370u: снята висевшая под корпусом килевая плита (k.plate под днищем, чуть отставала от панциря).
  //   Нижние грани базового лата (sew:'all', 8 граней) уже закрывают брюхо — дыры нет, заглушка не нужна. Клешни, сопла, фонари, масштаб/хитбокс не тронуты.
  // ---- надстройка: гранёная палуба с поперечными рёбрами, хребет, кормовые плавники ----
  const dk = [[0, -5.4], [0.55, -5.2], [0.9, -4.4], [1.05, -2.5], [1.1, 1.5], [1.05, 4.4], [0.85, 5.9], [0.45, 6.5]], DY = 1.5;
  const dAt = z => { if (z <= dk[0][1]) return 0; for (let i = 1; i < dk.length; i++) if (z <= dk[i][1]) { const [r0, z0] = dk[i - 1], [r1, z1] = dk[i]; return r0 + (r1 - r0) * (z - z0) / (z1 - z0); } return dk[dk.length - 1][0]; };
  k.lathe(dk, arm, { seg: 8, phi0: PI / 8, sx: 1.2, sy: 0.55, p: [0, DY, 0] });
  for (let z = -4.3, i = 0; z < 5.6; z += 0.4, i++) { const r = dAt(z), y = DY + r * 0.55 * 0.92 + 0.04;
    k.box(r * 1.2 * 1.45, 0.1, 0.2, i % 6 === 2 ? redP : armD, { p: [0, y, z], r: [0.08, 0, 0] }); }
  k.mirror(sx => { k.box(0.16, 0.22, 8.4, armD, { p: [sx * dAt(0) * 1.2 * 0.86, DY + 0.32, 0.4] }); k.box(0.05, 0.05, 6.0, red, { p: [sx * dAt(0) * 1.2 * 0.94, DY + 0.38, 0.6] }); });
  k.box(0.34, 0.3, 7.6, armD, { p: [0, DY + 0.72, 0.2] }); k.box(0.12, 0.06, 6.4, redP, { p: [0, DY + 0.88, 0.2] });
  for (let i = 0; i < 6; i++) k.spike([0, DY + 0.84, -3 + i * 1.3], [0, 1, 1.4], 0.55 + 0.12 * (i % 2), 0.12, clawM, 4);
  k.mirror(sx => { const th = -sx * 0.38, p = [sx * 0.7, DY + 0.25, 0], o = 0.1 * sx;
    k.fin([[0, 3.4], [0.7, 4.5], [1.3, 6.1], [1.7, 7.5], [0.9, 7.0], [0, 6.7]], 0.18, armD, { bevel: 0.04, p, r: [0, 0, th] });
    k.fin([[0.25, 4.4], [0.75, 5.2], [1.25, 6.5], [0.8, 6.45], [0.25, 6.3]], 0.05, redP, { p: [p[0] + o * Math.cos(th), p[1] + o * Math.sin(th), 0], r: [0, 0, th] });
    k.fin([[0, 4.4], [0.6, 5.5], [1.0, 7.1], [0.5, 6.9], [0, 6.8]], 0.12, armD, { p: [sx * 1.9, 0.95, 0], r: [0, 0, -sx * 0.95] }); });
  // ---- борта: бронированные спонсоны с алыми прорезями, плечевые блоки клешней ----
  k.mirror(sx => {
    const g = k.group([sx * 2.78, -0.45, 1.6], [0, sx * 0.03, sx * 0.12]);
    g.box(0.7, 0.85, 5.4, arm); g.box(0.5, 0.5, 5.0, armD, { p: [sx * 0.28, -0.15, 0] });
    for (let i = 0; i < 5; i++) g.box(0.06, 0.1, 0.55, i === 2 ? redS : redP, { p: [sx * 0.37, 0.2 - (i % 2) * 0.22, 0.9 + i * 0.4] });
    for (let i = 0; i < 3; i++) g.box(0.08, 0.6, 0.1, gun, { p: [sx * 0.37, -0.05, -2.0 + i * 0.35] });
    k.box(1.1, 1.2, 1.9, arm, { p: [sx * 2.4, 0.15, -3.55], r: [0, -sx * 0.18, sx * 0.25] }); k.box(0.5, 0.7, 1.3, redP, { p: [sx * 2.9, 0.35, -3.6], r: [0, -sx * 0.18, sx * 0.25] });
    k.box(1.0, 1.1, 1.7, arm, { p: [sx * 2.65, 0.3, -0.55], r: [0, sx * 0.1, sx * 0.25] });
    k.box(0.8, 0.9, 1.3, arm, { p: [sx * 2.2, 0.8, 3.3], r: [0, 0, sx * 0.4] });
  });
  // ---- голова: тупой бронелоб, бровь, алый визор, сенсоры, малые жвалы, стволы ----
  k.lathe([[1.2, -7.05], [1.62, -6.6], [1.95, -5.8], [2.1, -4.8]].map(([r, z]) => [r * 1.08, z]), arm, UP5);
  k.lathe([[0.7, -7.32], [1.25, -7.2], [1.6, -6.9]], armD, { sew: 'all', seg: 8, sx: SX, sy: SY, phi0: PI / 8, p: [0, 0.05, 0] });
  decal(-6.55, 4, 0.14, 1.3, 0.05, redS, 1.1); decal(-6.5, 3, 0.12, 0.6, 0.05, redS, 1.1); decal(-6.5, 5, 0.12, 0.6, 0.05, redS, 1.1);
  let visorHalo; const eyeHalos = [];
  // t1356u: ореолы фонарей были камерными спрайтами, наполовину ушедшими в лоб (визор — в бровь, внешние сенсоры — целиком внутри брони): корпус резал квадрат спрайта,
  //   свечение под углом сплющивалось и «текло». Теперь — плоские ореолы-накладки на самой грани (тот же цвет/непрозрачность), у утопленных сенсоров ореола нет.
  { const F = faceAt(-6.55, 4, 1.1), A = faceAt(-6.3, 4, 1.1).c.sub(faceAt(-6.8, 4, 1.1).c).normalize(), N = Vc().crossVectors(A, F.e.clone().normalize()); if (N.y < 0) N.negate();
    visorHalo = k.flatGlow(0xff1830, [1.9, 0.75], F.c.clone().addScaledVector(N, 0.07).toArray(), N.toArray(), 1.8, A.toArray()); }
  k.mirror(sx => { for (let i = 0; i < 3; i++) { const p = [sx * (0.45 + i * 0.32), 0.5 - i * 0.12, -7.25 + i * 0.22]; k.ball(0.08 + (i === 0 ? 0.04 : 0), redS, { p, ws: 10, hs: 8 }); if (i === 0) eyeHalos.push(k.flatGlow(0xff1428, 0.8, [p[0], p[1], -7.345], [sx * 0.08, 0.06, -1], 1.96)); }
    k.horn([[sx * 0.5, -0.8, -6.8], [sx * 1.0, -1.15, -7.7], [sx * 0.4, -1.3, -8.3]], 0.24, 0.02, clawM, { rs: 6, seg: 16 });
    k.cyl(0.13, 0.16, 1.4, gun, { p: [sx * 1.05, -0.85, -6.7], r: [PI / 2, 0, 0], seg: 10 }); k.ball(0.1, redS, { p: [sx * 1.05, -0.85, -7.42], ws: 8, hs: 6 }); });
  // ---- клешня-серп: клинок ромбического сечения — чёрный тупой обух снаружи, алая заточенная внутренняя фаска, зубцы, суставы ----
  const blade = (pts, w0, th0, teeth) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(V3)), n = 56, P = [], Tg = [];
    for (let i = 0; i <= n; i++) { P.push(curve.getPointAt(i / n)); Tg.push(curve.getTangentAt(i / n)); }
    const C = Vc(); P.forEach(p => C.add(p)); C.multiplyScalar(1 / P.length);
    const N = P[n >> 1].clone().sub(P[0]).cross(P[n].clone().sub(P[n >> 1])).normalize();
    const rows = [], frames = [];
    for (let i = 0; i <= n; i++) { const t = i / n, W = Vc().crossVectors(N, Tg[i]).normalize(); if (W.dot(C.clone().sub(P[i])) < 0) W.negate();
      const w = (t < 0.12 ? w0 * (0.85 + t / 0.12 * 0.15) : w0 * Math.pow((1 - t) / 0.88, 0.85)) + 0.012, th = th0 * (1 - 0.88 * t) + 0.01;
      const p = P[i], O = p.clone().addScaledVector(W, -w * 0.12), I = p.clone().addScaledVector(W, w * 0.88), M = p.clone().addScaledVector(W, w * 0.08), Q = p.clone().addScaledVector(W, w * 0.3);
      rows.push([O, M.clone().addScaledVector(N, th), Q.clone().addScaledVector(N, th * 0.8), I, Q.clone().addScaledVector(N, -th * 0.8), M.clone().addScaledVector(N, -th)]); frames.push({ p, W, T: Tg[i], w, th, I }); }
    const strip = (pairs, mat) => { const pos = [], idx = []; let base = 0;
      for (const [a, b] of pairs) { for (let i = 0; i <= n; i++) pos.push(...rows[i][a].toArray(), ...rows[i][b].toArray());
        for (let i = 0; i < n; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } base += (n + 1) * 2; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const uv = []; for (let s = 0; s < pairs.length; s++) for (let i = 0; i <= n; i++) uv.push(0, i / n * 3, 1, i / n * 3); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return k.add(g, mat); };
    strip([[0, 1], [1, 2], [4, 5], [5, 0]], clawM); strip([[2, 3], [3, 4]], redP);
    { const pos = [], idx = []; for (const i of [0, n]) { const r = rows[i], c = Vc(); r.forEach(q => c.add(q)); c.multiplyScalar(1 / 6); const b0 = pos.length / 3; pos.push(...c.toArray()); r.forEach(q => pos.push(...q.toArray())); for (let j = 0; j < 6; j++) idx.push(b0, b0 + 1 + j, b0 + 1 + (j + 1) % 6); }   // зашивка торцов клинка (основание и кончик)
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0.5), 2)); g.setIndex(idx); g.computeVertexNormals(); k.add(g, clawM).userData.cap = true; }
    k.horn(frames.filter((_, i) => i > 2 && i < n * 0.92).filter((_, i) => i % 3 === 0).map(f => f.I.toArray()), 0.06, 0.02, red, { rs: 4, seg: 40 });   // тлеющая кромка лезвия
    for (let j = 0; j < teeth; j++) { const f = frames[Math.round((0.2 + j / teeth * 0.6) * n)];   // зазубрины внутренней кромки
      k.spike(f.I.clone().addScaledVector(f.W, -0.05).toArray(), f.W.clone().addScaledVector(f.T, 0.9).toArray(), f.w * 0.28 + 0.12, f.th * 0.55 + 0.03, clawM, 4); }
    for (const t of [0.22, 0.42]) { const f = frames[Math.round(t * n)];   // суставы: бронекольцо-кастет + алый шов
      const m = k.box(f.w * 0.62, f.th * 2.3, 0.22, armD); m.position.copy(f.p).addScaledVector(f.W, f.w * 0.15); basis(m, f.W, N, f.T);
      const m2 = k.box(f.w * 0.5, f.th * 2.0, 0.04, redP); m2.position.copy(m.position).addScaledVector(f.T, 0.16); basis(m2, f.W, N, f.T);
      k.spike(f.p.clone().addScaledVector(f.W, -f.w * 0.1).toArray(), f.W.clone().negate().addScaledVector(f.T, 0.8).toArray(), 0.3, 0.08, clawM, 4); }
    const b = frames[0]; k.ball(w0 * 0.45, arm, { p: b.p.toArray(), ws: 8, hs: 6, s: [1, 0.85, 1.1] }); k.ring(w0 * 0.4, 0.04, redP, { p: b.p.toArray(), r: [0, PI / 2, 0], ts: 24 });
  };
  const X = 1.1; k.mirror(sx0 => { const sx = sx0 * X;
    blade([[sx * 2.1, 0.4, -3.6], [sx * 3.1, 1.8, -4.3], [sx * 3.9, 2.1, -5.8], [sx * 4.0, 1.0, -7.6], [sx * 3.3, -0.7, -8.8], [sx * 2.2, -1.7, -9.1]], 2.5, 0.78, 9);   // передняя — над лбом и вперёд-вниз
    blade([[sx * 2.4, 0.5, -0.6], [sx * 3.7, 2.2, -0.9], [sx * 4.8, 2.4, -2.4], [sx * 5.2, 0.8, -4.3], [sx * 4.7, -1.1, -5.6], [sx * 3.8, -2.0, -6.0]], 2.3, 0.72, 9);   // средняя — дугой через борт
    blade([[sx * 1.9, 0.8, 3.3], [sx * 2.9, 2.1, 3.5], [sx * 3.8, 2.6, 4.7], [sx * 4.1, 1.9, 6.3], [sx * 3.8, 0.7, 7.1]], 1.55, 0.5, 5);   // задний крюк — вверх и назад
  });
  // ---- корма: гондолы и сопла ----
  // t1344u: раструбы были из одностороннего gun — внутренняя стенка и заглушка переднего среза (смотрит вперёд) отсекались, сбоку/сзади сопло читалось пустым кольцом насквозь.
  //   Тот же металл, но двусторонний, и тёмная непрозрачная чаша-горловина внутри (Kit.engine recess). Позиции/радиусы сопел прежние.
  const gunDS = std(0x2c2e34, { metalness: 0.95, roughness: 0.3, side: THREE.DoubleSide });
  k.mirror(sx => { k.lathe([[0.5, 4.6], [0.72, 5.3], [0.76, 6.6], [0.66, 7.1]], arm, { sew: 'all', seg: 8, phi0: PI / 8, p: [sx * 1.45, -0.35, 0] });
    k.ring(0.75, 0.05, red, { p: [sx * 1.45, -0.35, 6.2], ts: 8, r: [0, 0, PI / 8] }); k.engine([sx * 1.45, -0.35, 7.25], 0.55, 0xff3a2a, gunDS, { recess: true }); });
  k.lathe([[0.85, 5.8], [1.05, 6.4], [1.0, 7.25]], arm, { sew: 'all', seg: 8, phi0: PI / 8, p: [0, 0.3, 0] });
  k.engine([0, 0.3, 7.4], 0.8, 0xff2a2a, gunDS, { recess: true });
  // t1539u: заглушка кормового торца основного лата. После выреза окна рубки (t1408Cut) меш теряет index, sewHoles не закрывает открытый профиль (r=1.2, z=7.2).
  //   Между соплами была видна внутренняя сторона панциря и рубка. Панель в материале корпуса, заподлицо с торцом; килевую плиту t1370 не возвращаем.
  { const zC = 7.2, rC = 1.2, th = 0.08, sh = new THREE.Shape();
    for (let i = 0; i < 8; i++) { const a = PI / 8 + i * PI / 4, x = rC * SX * Math.sin(a), y = -rC * SY * Math.cos(a); i ? sh.lineTo(x, y) : sh.moveTo(x, y); }
    sh.closePath();
    const cg = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, curveSegments: 1 });
    cg.translate(0, 0, zC - th);
    k.add(cg, armD).userData.cap = true; }
  const hullSpr = k.glow(0xff0818, 9, [0, 0.4, -1], 0.48);
  // t1388 staging: красные поверхности в бегущую волну 2.4 с, полоса 30% длины, нос→корма. Сопла и чёрный корпус не входят.
  { const fx = k.rec.fx || (k.rec.fx = { kind: 'hookfang-red', t: 0, wave: true });
    hookFangWaveInit(fx);
    const reds = [];
    const add = (mat, prop, base, amp, extra) => { if (mat && !reds.some(g => g.mat === mat && g.prop === prop)) { const g = { mat, prop, base, amp, ...(extra || {}) }; reds.push(g); hookFangWaveAttach(mat, fx, g); } };
    add(redP, 'emissiveIntensity', 1.48, 0.36);
    add(red, 'emissiveIntensity', 6.90, 0.32);
    add(redS, 'emissiveIntensity', 8.10, 0.30);
    if (visorHalo && visorHalo.material) add(visorHalo.material, 'opacity', 1.8, 0.24);
    for (const h of eyeHalos) if (h && h.material) add(h.material, 'opacity', 1.96, 0.2);
    if (hullSpr && hullSpr.material) { const c = hullSpr.material.clone(); hullSpr.material = c; add(c, 'opacity', 0.48, 0.4); }
    fx.red = reds; hookFangRedPulse(fx, 0); }
};

// 10 · Crystal Lance — длинный гранёный бирюзовый кристалл-копьё с внутренним свечением, боковые осколки, тёмное кормовое крепление с ветвящимися шипами
SHIPS[10] = k => {
  const R = rng(1010), PI = Math.PI;
  const cry = new THREE.MeshPhysicalMaterial({ color: 0x48e8d8, emissive: 0x0b8f86, emissiveIntensity: 0.55, metalness: 0.15, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.8, flatShading: true, side: THREE.DoubleSide, envMap: envTex(), envMapIntensity: 1.2 });
  const core = glowM(0x8cfff0, 1.6), dark = tmat(0x1d2a2e, 'panel', 2, 2, { metalness: 0.85, roughness: 0.35, bs: 1 }), darkS = std(0x162024, { metalness: 0.8, roughness: 0.4 });
  const main = k.lathe([[0, -11.5], [0.7, -8], [1.5, -3.5], [1.9, 0.2], [1.5, 3.4], [0.7, 5.2]], cry, { seg: 7, sy: 0.9 });
  edgeGlow(k, main, 0xb0fff4, 0.7, 15);
  const rod = k.lathe([[0, -9], [0.45, -3], [0.6, 1], [0.3, 4.3]], core, { sew: 'all', seg: 6, sy: 0.8 });
  { const fx = k.rec.fx || (k.rec.fx = { kind: 'crystal-lance-rod', t: 0, uT: { value: 0 } });
    crystalLanceRodInit(rod, fx, 'rod'); crystalLanceRodInit(main, fx, 'hull'); }
  k.glow(0x7affee, 6, [0, 0, -1], 0.35);
  // боковые осколки
  k.mirror(sx => { for (const [x, y, z, r, l, ry] of [[1.7, 0.2, -0.5, 0.55, 5.2, 0.07], [1.4, -0.7, 1.4, 0.45, 4.0, 0.1], [0.9, 1.0, 1.8, 0.4, 3.4, 0.05]]) {
    const g = k.gem(r, l, cry, { p: [sx * x, y, z], front: 0.72, seg: 5, r: [0, sx * ry, 0] }); edgeGlow(k, g, 0xb0fff4, 0.5, 15); } });
  // кормовое крепление: тёмные когти, обхватывающие кристалл
  const darkC = tmat(0x141c20, 'panel', 1, 3, { metalness: 0.85, roughness: 0.3, bs: 1 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3, c = Math.cos(a), s2 = Math.sin(a), rr = 2.35;
    const P0 = [s2 * 1.2, c * 1.1, 5.4], P1 = [s2 * rr, c * rr * 0.9, 2.5], P2 = [s2 * rr * 1.05, c * rr * 0.95, -0.5], P3 = [s2 * 1.6, c * 1.4, -3.4];
    blade(k, [P0, P1, P2, P3], 0.34, 0.04, 0.5, darkC, { seg: 28 }); k.horn([P1, [s2 * 3.0, c * 2.6, 1.8], [s2 * 3.2, c * 2.9, 0.4]], 0.09, 0.01, darkS, { rs: 4 });
    k.add(new THREE.SphereGeometry(0.08, 6, 4), glowM(0x5affe8, 2), [s2 * rr * 1.08, c * rr * 0.97, 1]); }
  k.lathe([[0.8, 4.6], [1.4, 5.2], [1.3, 6.3], [0.8, 6.9]], dark, { sew: 'all', seg: 8, sy: 0.9 });
  k.mirror(sx => { k.box(0.25, 0.4, 2.0, darkS, { p: [sx * 0.85, 0, 5.6], r: [0, sx * 0.1, 0] });
    for (let i = 0; i < 4; i++) { const y = -0.6 + i * 0.4, a = [sx * 0.9, y, 5.8], b = [sx * (2.0 + i * 0.3), y * 1.6, 7.6 + i * 0.3], c = [sx * (3.0 + i * 0.4), y * 2.0 + 0.2, 9.0 + i * 0.4];
      k.horn([a, b, c], 0.09, 0.015, darkS, { rs: 5 }); k.horn([b, [b[0] + sx * 0.9, b[1] - 0.3, b[2] + 0.6]], 0.05, 0.01, darkS, { rs: 4, seg: 3 }); } });
  k.horn([[0, 0.6, 5.6], [0, 1.4, 7.0], [0, 1.6, 8.6]], 0.1, 0.015, darkS);
  k.horn([[0, -0.6, 5.6], [0, -1.4, 7.2], [0, -1.5, 8.4]], 0.09, 0.015, darkS);
  k.engine([0, 0, 7.0], 0.45, 0x5affe8); k.mirror(sx => k.engine([sx * 0.55, -0.1, 6.7], 0.28, 0x5affe8, undefined, { buried: true }));   // t1131u: боковые выходы перекрыты креплением (часть оболочки/кромки видима), без факела и ореола
  crystalLanceArcsInit(k, k.rec.fx);
};
// Ring Diver: перестроить ломаную молнии L в момент t (локальные координаты кольца: тор в XY, радиус ~6.2, |z| ≲ 0.9)
function ringBolt(L, t, Rr = 6.2) {
  const b = L.userData.bolt, pos = L.geometry.attributes.position, n = b.n, s = b.seed;
  const jit = (i, f) => Math.sin(i * 12.9898 + s * 78.233 + Math.floor(t * f) * 3.7) * 43758.5453 % 1;   // «шум» с шагом по времени — дёрганье молнии
  for (let i = 0; i < n; i++) { const u = i / (n - 1), a = b.a0 + u * b.len, end = i === 0 || i === n - 1 ? 0.35 : 1;
    const rr = Rr + (Math.sin(u * 9 + t * 7 + s) * 0.35 + jit(i, 18) * 0.55) * end;
    const z = (Math.sin(u * 7.3 - t * 9 + s * 2) * 0.4 + jit(i + 31, 22) * 0.45) * end;
    pos.setXYZ(i, Math.cos(a) * rr, Math.sin(a) * rr, Math.max(-0.9, Math.min(0.9, z))); }
  pos.needsUpdate = true;
}
// t1357u: Iron Chrysalis — бегущий пульсирующий огонь по носовому обручу (два сгустка навстречу хвостом, общее «дыхание» горна)
const HOOP_C = new THREE.Color(0xff7a22);
function hoopLight(fx, t) {
  const col = fx.mesh.geometry.attributes.color, a = col.array, S = fx.segs, R = fx.ring, br = 0.7 + 0.3 * Math.sin(t * 5.2), base = 0.012 + 0.018 * (0.5 + 0.5 * Math.sin(t * 1.7));
  for (let i = 0; i <= S; i++) { const u = i / S; let I = base;
    for (const h0 of [0, 0.5]) { const h = (h0 + t * 0.3) % 1, d = ((h - u) % 1 + 1) % 1; if (d < 0.13) I += (1 - d / 0.13) ** 2 * 1.0 * br; else if (d > 0.985) I += (1 - (1 - d) / 0.015) * 0.95 * br; }
    I = Math.min(1.2, I); for (let j = 0; j <= R - 1; j++) { const v = (i * R + j) * 3; a[v] = HOOP_C.r * I; a[v + 1] = HOOP_C.g * I; a[v + 2] = HOOP_C.b * I; } }
  col.needsUpdate = true;
}
// анимация FX NFT-корпуса (вызывается каждый кадр из main.js); без fx — ничего
// t1371u: импульсное свечение с затуханием всех зелёных поверхностей Iron Chrysalis (все вместе, не бегущая волна).
//   Период 2 с (в диапазоне 1.5–2.5), короткий фронт, плавный спад (ease-out). Янтарный обруч не тронут.
function chrysalisGreenPulse(fx, t) {
  const T = 2, u = ((t % T) + T) % T / T, p = u < 0.12 ? u / 0.12 : Math.pow((1 - u) / 0.88, 1.65);
  for (const g of fx.green || []) g.mat[g.prop] = g.base * (g.lo + (g.hi - g.lo) * p);
}

// t1513u: дыхание кормовых лепестков Iron Chrysalis — покачивание вокруг корня (вес 0 у крепления, 1 у кончика).
// t1516u: только наружу от покоя (угол в [0, amp] после запечённого покоя), кончики не заходят в цилиндры сопел.
// t1518u: покой раздвигают (угол, иначе радиальный сдвиг кончика), зазор ≥ PETAL_CLEAR; дыхание возвращают, если зазор позволяет.
const PETAL_PERIOD = 3.6, PETAL_AMP = 8 * Math.PI / 180, PETAL_W = Math.PI * 2 / PETAL_PERIOD, PETAL_MARGIN = 0.08, PETAL_CLEAR = 0.05, PETAL_MAX_OPEN = 28 * Math.PI / 180;
const PETAL_AMP_L = [PETAL_AMP, PETAL_AMP, PETAL_AMP];   // t1532u: амплитуда по слоям (наружный, средний, внутренний)
const _pbV = new THREE.Vector3(), _pbQ = new THREE.Quaternion(), _pbW = new THREE.Vector3(), _pbD = new THREE.Vector3(), _pbR = new THREE.Vector3();
function chrysalisNozzleCyls(root) {
  let stern = null; root.traverse(o => { if (o.name === 'chrysalis-stern') stern = o; });
  if (!stern) return [];
  stern.updateWorldMatrix(true, true);
  const sc = stern.getWorldScale(new THREE.Vector3()).x;
  // главное сопло: гильза r 0.90; боковые гондолы r 0.36 (раструб 0.32) на всём теле, не только на колоколе.
  const specs = [
    { p: [0, 0, 7.6], r: 0.90, z0: 6.70 - 7.6, z1: 8.15 - 7.6 },
    { p: [1.35, -0.4, 7.0], r: 0.36, z0: 6.50 - 7.0, z1: 7.35 - 7.0 },
    { p: [-1.35, -0.4, 7.0], r: 0.36, z0: 6.50 - 7.0, z1: 7.35 - 7.0 }
  ];
  return specs.map(s => {
    const origin = new THREE.Vector3(s.p[0], s.p[1], s.p[2]).applyMatrix4(stern.matrixWorld);
    const axis = new THREE.Vector3(0, 0, 1).transformDirection(stern.matrixWorld).normalize();
    return { origin, axis, r: s.r * sc, rKeep: (s.r + PETAL_MARGIN) * sc, z0: s.z0 * sc, z1: s.z1 * sc };
  });
}
function chrysalisCylClear(p, c, keep) {
  const t = _pbD.copy(p).sub(c.origin).dot(c.axis);
  if (t < c.z0 || t > c.z1) return Infinity;
  const rad = _pbR.copy(p).sub(c.origin).addScaledVector(c.axis, -t).length();
  return rad - (keep ? c.rKeep : c.r);
}
function chrysalisPetalClear(p, ang, cyls, keep) {
  if (!cyls.length) return Infinity;
  const P = p.mesh.geometry.attributes.position, W = p.mesh.geometry.attributes.petalW, rest = p.rest;
  p.mesh.updateWorldMatrix(true, false);
  let min = Infinity;
  for (let i = 0; i < P.count; i++) {
    const w = W.getX(i);
    _pbV.fromArray(rest, i * 3);
    if (w > 1e-5 && ang) { _pbQ.setFromAxisAngle(p.axis, ang * w); _pbV.sub(p.pivot).applyQuaternion(_pbQ).add(p.pivot); }
    _pbW.copy(_pbV).applyMatrix4(p.mesh.matrixWorld);
    for (const c of cyls) { const d = chrysalisCylClear(_pbW, c, keep); if (d < min) min = d; }
  }
  return min;
}
function chrysalisPetalBakeAngle(p, ang) {
  const P = p.mesh.geometry.attributes.position, W = p.mesh.geometry.attributes.petalW, rest = p.rest;
  for (let i = 0; i < P.count; i++) {
    const w = W.getX(i);
    _pbV.fromArray(rest, i * 3);
    if (w > 1e-5 && ang) { _pbQ.setFromAxisAngle(p.axis, ang * w); _pbV.sub(p.pivot).applyQuaternion(_pbQ).add(p.pivot); }
    rest[i * 3] = _pbV.x; rest[i * 3 + 1] = _pbV.y; rest[i * 3 + 2] = _pbV.z;
    P.setXYZ(i, _pbV.x, _pbV.y, _pbV.z);
  }
  P.needsUpdate = true;
}
function chrysalisLocalCyls(mesh, cyls) {
  mesh.updateWorldMatrix(true, false);
  const inv = mesh.matrixWorld.clone().invert(), sc = mesh.getWorldScale(new THREE.Vector3()).x || 1;
  return cyls.map(c => ({
    origin: c.origin.clone().applyMatrix4(inv),
    axis: c.axis.clone().transformDirection(inv).normalize(),
    r: c.r / sc, z0: c.z0 / sc, z1: c.z1 / sc
  }));
}
function chrysalisPetalBakeRadial(p, cyls, target) {
  const P = p.mesh.geometry.attributes.position, W = p.mesh.geometry.attributes.petalW, rest = p.rest;
  const sc = p.mesh.getWorldScale(new THREE.Vector3()).x || 1, tgt = target / sc, local = chrysalisLocalCyls(p.mesh, cyls);
  const lift = new THREE.Vector3().crossVectors(p.axis, new THREE.Vector3().fromArray(rest, 0).sub(p.pivot));
  // stable outward lift from pivot→a mid-weight vert
  { const Wattr = W; let n = 0; lift.set(0, 0, 0); const mid = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) if (Wattr.getX(i) >= 0.5) { mid.fromArray(rest, i * 3).sub(p.pivot); lift.add(new THREE.Vector3().crossVectors(p.axis, mid)); n++; }
    if (lift.lengthSq() < 1e-10) lift.crossVectors(p.axis, mid);
    if (lift.lengthSq() > 1e-10) lift.normalize(); else lift.set(0, 1, 0);
  }
  let moved = 0;
  for (let i = 0; i < P.count; i++) {
    const w = W.getX(i); if (w <= 1e-5) continue;
    _pbV.fromArray(rest, i * 3);
    _pbD.set(0, 0, 0);
    let worst = 0;
    for (const c of local) {
      const t = _pbR.copy(_pbV).sub(c.origin).dot(c.axis);
      if (t < c.z0 || t > c.z1) continue;
      _pbR.copy(_pbV).sub(c.origin).addScaledVector(c.axis, -t);
      const rad = _pbR.length(), need = (c.r + tgt) - rad;
      if (need > worst) worst = need;
      if (need > 0) {
        if (rad > 1e-6) _pbD.addScaledVector(_pbR, need * 1.1 / rad);
        else if (lift.lengthSq() > 0) _pbD.addScaledVector(lift, need * 1.1);
      }
    }
    if (worst > 0 && _pbD.lengthSq() < 1e-10 && lift.lengthSq() > 0) _pbD.addScaledVector(lift, worst * 1.1);
    // if still inside, also shorten slightly toward the pivot (root stays put)
    if (worst > 0) {
      _pbR.copy(_pbV).sub(p.pivot);
      const len = _pbR.length();
      if (len > 1e-5) _pbD.addScaledVector(_pbR, -Math.min(0.08, worst * 0.35) * w / len);
    }
    if (_pbD.lengthSq() < 1e-12) continue;
    if (_pbD.length() > 0.5) _pbD.setLength(0.5);
    _pbV.add(_pbD);
    rest[i * 3] = _pbV.x; rest[i * 3 + 1] = _pbV.y; rest[i * 3 + 2] = _pbV.z;
    P.setXYZ(i, _pbV.x, _pbV.y, _pbV.z);
    moved++;
  }
  if (moved) P.needsUpdate = true;
  return moved;
}
function chrysalisPetalInit(root, fx) {
  const petals = [];
  root.traverse(o => {
    const u = o.userData && o.userData.chrysalisPetal; if (!o.isMesh || !u) return;
    const g = o.geometry, P = g.attributes.position, W = g.attributes.petalW; if (!P || !W) return;
    const rest = new Float32Array(P.array), roots = [], tips = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const w = W.getX(i);
      if (w <= 0.08) roots.push(v.clone());
      if (w >= 0.85) tips.push(v.clone());
    }
    if (roots.length < 2 || !tips.length) return;
    const pivot = new THREE.Vector3(); for (const p of roots) pivot.add(p); pivot.multiplyScalar(1 / roots.length);
    const tipC = new THREE.Vector3(); for (const p of tips) tipC.add(p); tipC.multiplyScalar(1 / tips.length);
    let maxD = -1, iA = 0, iB = 1;
    for (let i = 0; i < roots.length; i++) for (let j = i + 1; j < roots.length; j++) {
      const d = roots[i].distanceToSquared(roots[j]); if (d > maxD) { maxD = d; iA = i; iB = j; }
    }
    const axis = roots[iB].clone().sub(roots[iA]).normalize();
    const mid = tipC.clone().sub(pivot);
    const lift = new THREE.Vector3().crossVectors(axis, mid);
    if (!g.attributes.normal) g.computeVertexNormals();
    const N = g.attributes.normal, nAvg = new THREE.Vector3(); let nn = 0;
    for (let i = 0; i < P.count; i++) if (W.getX(i) >= 0.5) { nAvg.x += N.getX(i); nAvg.y += N.getY(i); nAvg.z += N.getZ(i); nn++; }
    if (nn) nAvg.multiplyScalar(1 / nn).normalize();
    if (lift.dot(nAvg) < 0) axis.negate();
    petals.push({ mesh: o, rest, pivot, axis, phase: u.phase || 0, amp: PETAL_AMP, ang0: 0 });
  });
  fx.petals = petals;
}
function chrysalisPetalRestFit(root, fx, target) {
  const petals = fx.petals; if (!petals || !petals.length) return;
  root.updateMatrixWorld(true);
  const cyls = chrysalisNozzleCyls(root);
  fx.nozzleCyls = cyls;
  const tgt = target == null ? PETAL_CLEAR : target, NA = 22, NS = 12;
  for (const p of petals) {
    let bestA = 0, bestC = chrysalisPetalClear(p, 0, cyls, false), got = bestC >= tgt;
    if (!got) {
      for (let k = 1; k <= NA; k++) {
        const a = PETAL_MAX_OPEN * k / NA, c = chrysalisPetalClear(p, a, cyls, false);
        if (c > bestC) { bestC = c; bestA = a; }
        if (c >= tgt) { bestA = a; bestC = c; got = true; break; }
      }
    }
    if (bestA) chrysalisPetalBakeAngle(p, bestA);
    let radMoved = 0, radIters = 0;
    for (let it = 0; it < 16 && chrysalisPetalClear(p, 0, cyls, false) < tgt; it++) {
      const n = chrysalisPetalBakeRadial(p, cyls, tgt); radIters++; radMoved += n;
      if (!n) break;
    }
    p.radMoved = radMoved; p.radIters = radIters;
    p.ang0 = 0;
    p.open = bestA;
    const cl0 = chrysalisPetalClear(p, 0, cyls, false);
    p.restClear = cl0;
    let k1 = 0;
    if (cl0 >= tgt) {
      for (let k = 1; k <= NS; k++) {
        if (chrysalisPetalClear(p, PETAL_AMP * k / NS, cyls, false) < tgt) break;
        k1 = k;
      }
    }
    p.amp = PETAL_AMP * k1 / NS;
    p.mesh.geometry.computeVertexNormals();
    p.mesh.geometry.computeBoundingBox();
    p.mesh.geometry.computeBoundingSphere();
  }
}
function chrysalisPetalBreath(fx, t) {
  const petals = fx.petals; if (!petals) return;
  for (const p of petals) {
    const ang = p.ang0 + 0.5 * (Math.sin(t * PETAL_W + p.phase) + 1) * p.amp;
    const P = p.mesh.geometry.attributes.position, W = p.mesh.geometry.attributes.petalW, rest = p.rest;
    for (let i = 0; i < P.count; i++) {
      const w = W.getX(i);
      _pbV.fromArray(rest, i * 3);
      if (w > 1e-5 && ang) { _pbQ.setFromAxisAngle(p.axis, ang * w); _pbV.sub(p.pivot).applyQuaternion(_pbQ).add(p.pivot); }
      P.setXYZ(i, _pbV.x, _pbV.y, _pbV.z);
    }
    P.needsUpdate = true;
    p.mesh.geometry.computeVertexNormals();
  }
}
// t1388 staging: бегущая волна алого свечения нос→корма (не ставится в игру этим файлом).
// Дешёво: один общий шейдерный uniform на уже существующих красных материалах, без новой геометрии и без клонирования материалов.
const HF_WAVE_T = 2.4, HF_WAVE_BAND = 0.30;
const _hfLin = (hex, ei) => {
  const c = new THREE.Color(hex);
  if (THREE.ColorManagement && THREE.ColorManagement.enabled) c.convertSRGBToLinear();
  if (ei != null) c.multiplyScalar(ei);
  return new THREE.Vector3(c.r, c.g, c.b);
};
function hookFangWaveInit(fx) {
  if (fx.uWave) return;
  fx.wave = true;
  fx.uWave = { value: 0 };
  fx.uShipInv = { value: new THREE.Matrix4() };
  fx.uZMin = { value: -8 };
  fx.uZMax = { value: 8 };
  fx.uBand = { value: HF_WAVE_BAND };
  fx._boundsReady = false;
}
function hookFangWaveBounds(outer, fx) {
  if (!outer) return;
  outer.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(outer.matrixWorld).invert();
  const v = new THREE.Vector3();
  let zMin = Infinity, zMax = -Infinity;
  outer.traverse(o => {
    if (!(o.isMesh || o.isSprite)) return;
    const mats = [].concat(o.material || []);
    if (!mats.some(m => m && m.userData && m.userData._hfWave)) return;
    o.updateWorldMatrix(true, false);
    if (o.geometry) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox, min = b.min, max = b.max;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
        v.applyMatrix4(o.matrixWorld).applyMatrix4(inv);
        if (v.z < zMin) zMin = v.z; if (v.z > zMax) zMax = v.z;
      }
    } else {
      v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
      if (v.z < zMin) zMin = v.z; if (v.z > zMax) zMax = v.z;
    }
  });
  if (!(zMax > zMin)) { zMin = -1; zMax = 1; }
  fx.uZMin.value = zMin; fx.uZMax.value = zMax; fx._boundsReady = true;
}
const HF_WAVE_GLSL_PARS = [
  'uniform float uWave;',
  'uniform float uZMin;',
  'uniform float uZMax;',
  'uniform float uBand;',
  'uniform float uAmp;',
  'uniform float uOpBase;',
  'uniform vec3 uEm0;',
  'uniform vec3 uEm1;',
  'uniform float uUseColor;',
  'varying float vHullZ;',
  'float hfWaveEnv(float z) {',
  '  float zn = (z - uZMin) / max(1e-4, uZMax - uZMin);',
  '  float d = abs(zn - uWave);',
  '  d = min(d, 1.0 - d);',
  '  float halfW = uBand * 0.5;',
  '  return 1.0 - smoothstep(halfW * 0.22, halfW, d);',
  '}',
  'float hfWaveMul(float env) { float lo = 0.50; float hi = 1.0 + max(uAmp * 2.2, 0.48); return lo + (hi - lo) * env; }'
].join('\n');
const HF_WAVE_GLSL_APPLY_EM = [
  '{ float env = hfWaveEnv(vHullZ); float mul = hfWaveMul(env);',
  '  if (uUseColor > 0.5) totalEmissiveRadiance = mix(uEm0, uEm1, env) * mul;',
  '  else totalEmissiveRadiance *= mul; }'
].join('\n');
const HF_WAVE_GLSL_APPLY_OP = [
  '{ float env = hfWaveEnv(vHullZ); float mul = hfWaveMul(env);',
  '  diffuseColor.a *= mul;',
  '  if (uUseColor > 0.5) { vec3 den = max(uEm0, vec3(1e-5)); diffuseColor.rgb *= mix(vec3(1.0), uEm1 / den, env); } }'
].join('\n');
function hookFangWaveAttach(mat, fx, g) {
  if (!mat || mat.userData._hfWave) return;
  hookFangWaveInit(fx);
  const useColor = (g.em0 != null && g.em1 != null) || (g.col0 != null && g.col1 != null);
  const c0 = g.em0 != null ? g.em0 : g.col0;
  const c1 = g.em1 != null ? g.em1 : g.col1;
  const isOp = g.prop === 'opacity';
  const u = {
    uWave: fx.uWave, uShipInv: fx.uShipInv, uZMin: fx.uZMin, uZMax: fx.uZMax, uBand: fx.uBand,
    uAmp: { value: g.amp },
    uOpBase: { value: g.base },
    uEm0: { value: useColor ? _hfLin(c0, isOp ? null : g.base) : new THREE.Vector3() },
    uEm1: { value: useColor ? _hfLin(c1, isOp ? null : g.base) : new THREE.Vector3() },
    uUseColor: { value: useColor ? 1 : 0 }
  };
  mat.userData._hfWave = u;
  const isSprite = !!mat.isSpriteMaterial;
  const key = 'hf-wave-v1' + (useColor ? '-col' : '') + (isOp ? '-op' : '-em') + (isSprite ? '-spr' : '');
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nuniform mat4 uShipInv;\nvarying float vHullZ;'
    );
    if (isSprite) {
      shader.vertexShader = shader.vertexShader.replace(
        'vec4 mvPosition = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );',
        'vec4 mvPosition = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );\nvHullZ = (uShipInv * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z;'
      );
    } else {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvHullZ = (uShipInv * vec4((modelMatrix * vec4(transformed, 1.0)).xyz, 1.0)).z;'
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\n' + HF_WAVE_GLSL_PARS
    );
    if (isOp || isSprite || mat.isMeshBasicMaterial) {
      if (shader.fragmentShader.indexOf('#include <color_fragment>') >= 0) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' + HF_WAVE_GLSL_APPLY_OP
        );
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n' + HF_WAVE_GLSL_APPLY_OP
        );
      }
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' + HF_WAVE_GLSL_APPLY_EM
      );
    }
  };
  mat.needsUpdate = true;
}
// t1388: если fx.wave — сдвиг мягкой полосы (30% длины корпуса) по оси нос(−Z)→корма(+Z), период 2.4 с, с кольцевым переходом. Иначе прежний равномерный синус (живой B).
function hookFangRedPulse(fx, t, outer) {
  const T = HF_WAVE_T, u = ((t % T) + T) % T / T;
  if (!fx.wave) {
    const s = Math.sin(u * Math.PI * 2);
    for (const g of fx.red || []) g.mat[g.prop] = g.base * (1 + g.amp * s);
    return;
  }
  hookFangWaveInit(fx);
  if (outer && !fx._boundsReady) hookFangWaveBounds(outer, fx);
  if (outer) { outer.updateMatrixWorld(true); fx.uShipInv.value.copy(outer.matrixWorld).invert(); }
  fx.uWave.value = u;
}

// t1417u / t1421u / t1423u: качание кольца Ring Diver. Только кватернион/позиция родителя (дешёво, без новой геометрии).
// Молнии и ореолы — дети кольца и едут с ним.
// t1423u: диск Эйлера без затухания — постоянный крен 10°, ось крена вращается вокруг нормали кольца,
// нижняя точка обода идёт по кругу с постоянной скоростью и амплитудой. Вертикального хода нет. Наклон покоя якоря сохранён.
const _rdAx = new THREE.Vector3();
const T1423_PICK = Object.freeze({ 11: 'E25' });
const T1423V = () => T1423_PICK[11] || 'E25';
const T1423_WOBBLE = Object.freeze({
  E20: { kind: 'precess', amp: 10 * Math.PI / 180, period: 2.0, bob: 0 },  // проба: быстрее, 2.0 с
  E25: { kind: 'precess', amp: 10 * Math.PI / 180, period: 2.5, bob: 0 }   // установка: диск Эйлера, 10°, 2.5 с
});
function ringDiverWobble(fx, t) {
  const hold = fx.wobble, w = fx.wobbleCfg; if (!hold) return;
  if (!w || w.kind === 'bob') {
    hold.quaternion.identity();
    const ph = w && w.bob ? ((t / (w.period || 6)) % 1 + 1) % 1 * Math.PI * 2 : 0;
    if (fx.anchor) fx.anchor.position.y = fx.anchorY + (w && w.bob ? w.bob * Math.sin(ph) : 0);
    return;
  }
  const ph = ((t / w.period) % 1 + 1) % 1 * Math.PI * 2;
  if (w.kind === 'tilt') hold.quaternion.setFromAxisAngle(_rdAx.set(1, 0, 0), w.amp * Math.sin(ph));
  else hold.quaternion.setFromAxisAngle(_rdAx.set(Math.cos(ph), Math.sin(ph), 0), w.amp);
  if (fx.anchor) fx.anchor.position.y = fx.anchorY + (w.bob ? w.bob * Math.sin(ph) : 0);
}
// t1550u / t1558u / t1560u: бегущая цветовая волна Crystal Lance, основание +Z ⇄ кончик −Z.
//   t1558u: яркость импульса ×4 к t1550; волна по всей длине кристалла (z 5.2 → −11.5), также на гранях внешней оболочки (аддитивно, покой корпуса не гаснет). Без новых источников света.
//   t1560u: пинг-понг, без обрыва у носа: 0.5-0.5*cos, один ход 2.5 с, полный цикл 5 с (к носу и обратно к корме).
const CL_ROD_T = 2.5, CL_Z0 = 5.2, CL_Z1 = -11.5;
function crystalLanceRodInit(mesh, fx, kind) {
  kind = kind || 'rod';
  let mat = mesh.material; if (!mat) return;
  if (kind === 'hull' && !mat.userData._clRod) { mat = mat.clone(); mesh.material = mat; }
  if (mat.userData._clRod) return;
  const uT = fx.uT || (fx.uT = { value: 0 }), u = { uRodPulse: uT, uClHull: { value: kind === 'hull' ? 1 : 0 } };
  mat.userData._clRod = u;
  mat.customProgramCacheKey = () => 'cl-lance-pingpong-v1-' + kind;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nvarying float vRodZ;'
    ).replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvRodZ = transformed.z;'
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform float uRodPulse;\nuniform float uClHull;\nvarying float vRodZ;'
    ).replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n' +
      '{ float zn = clamp((vRodZ - 5.2) / (-11.5 - 5.2), 0.0, 1.0); float pulse = 0.5 - 0.5 * cos(uRodPulse * 6.28318530718); float d = zn - pulse; float env = exp(-d * d * 18.0);' +
      ' if (uClHull > 0.5) { totalEmissiveRadiance += vec3(0.55, 1.40, 1.45) * env * 3.6; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 1.0, 1.05), env * 0.55); }' +
      ' else { totalEmissiveRadiance *= 0.40 + 11.2 * env; totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.90, 1.25, 1.30), env * 0.90); } }'
    );
  };
  mat.needsUpdate = true;
}
// t1565u / t1567u: молнии Crystal Lance между концами шести когтей — та же техника, что у Odin Spike
//   (odinBoltShape / odinArcs): тонкие ломаные ленты и маленькие круглые мягкие точки на концах (shotTexture('glow')), без квадратных спрайтов.
//   Цвет цианово-белый. На гранях — приглушённые блики и мягкая каустика под волной. Только этот корпус.
function lanceBoltPick(fx, b) {
  const R = fx.R, N = fx.nT, i = Math.floor(R() * N), j = (i + (R() < 0.22 ? 2 : 1)) % N;
  b.i = i; b.j = j; b.life = 0; b.ttl = 0.08 + R() * 0.18; b.gap = 0.08 + R() * 0.55; b.bow = 0.03 + R() * 0.09; odinBoltShape(fx, b);
}
function crystalLanceSurfaceInit(root, fx) {
  let hull = null;
  root.traverse(o => { const u = o.isMesh && o.material && o.material.userData && o.material.userData._clRod; if (u && u.uClHull && u.uClHull.value > 0.5) hull = o; });
  if (!hull || hull.material.userData._clSurf) return;
  const mat = hull.material, prev = mat.onBeforeCompile, uTime = fx.uSkTime || (fx.uSkTime = { value: 0 }), u = { uSkTime: uTime };
  mat.userData._clSurf = u;
  const keyBase = (mat.customProgramCacheKey && mat.customProgramCacheKey()) || 'cl-hull';
  mat.customProgramCacheKey = () => keyBase + '-t1567-arcs-v2';
  mat.onBeforeCompile = shader => {
    if (prev) prev(shader);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader.replace(
      'varying float vRodZ;',
      'varying float vRodZ;\nvarying vec3 vSkP;\nvarying vec3 vSkN;'
    ).replace(
      'vRodZ = transformed.z;',
      'vRodZ = transformed.z;\nvSkP = transformed;\nvSkN = normalize(transformedNormal);'
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      'varying float vRodZ;',
      'varying float vRodZ;\nvarying vec3 vSkP;\nvarying vec3 vSkN;\nuniform float uSkTime;'
    ).replace(
      'env * 0.90); } }',
      'env * 0.90); } }\n' +
      '{ float pulse = 0.5 - 0.5 * cos(uRodPulse * 6.28318530718);' +
      ' vec3 N = normalize(vSkN); float ndv = abs(dot(N, normalize(vViewPosition))); float fres = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.6);' +
      ' vec3 gp = floor(vSkP * 7.5); float h = fract(sin(dot(gp, vec3(12.9898, 78.233, 45.164))) * 43758.5453);' +
      ' float tw = pow(0.5 + 0.5 * sin(uSkTime * 18.0 + h * 50.0), 3.0); float sp = step(0.88, h) * pow(max(ndv, 0.2), 8.0) * tw;' +
      ' float caust = 0.22 * exp(-pow((clamp((vSkP.z - 5.2) / (-11.5 - 5.2), 0.0, 1.0) - pulse) * 4.0, 2.0));' +
      ' float cell = abs(sin(vSkP.x * 11.0 + pulse * 8.0)) * abs(sin(vSkP.y * 9.0 - pulse * 6.0)); caust *= smoothstep(0.55, 0.95, cell);' +
      ' totalEmissiveRadiance += vec3(0.7, 1.15, 1.2) * sp * 1.8 + vec3(0.3, 0.95, 1.05) * (caust * 0.7 + fres * 0.28);' +
      ' diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 1.0, 1.04), sp * 0.22 + fres * 0.08); }'
    );
  };
  mat.needsUpdate = true;
}
function crystalLanceArcsInit(k, fx) {
  if (!fx || fx.arcs) return;
  const tips = [], out = [];
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3, c = Math.cos(a), s2 = Math.sin(a); tips.push(new THREE.Vector3(s2 * 1.6, c * 1.4, -3.4)); out.push(new THREE.Vector3(s2, c, 0).normalize()); }
  const NB = 6, NS = 14, maxV = NB * NS * 4 * 6, geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.userData.fxOnly = true; mesh.userData.cap = true; k.root.add(mesh);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(tips.flatMap(v => v.toArray()), 3));
  pg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(tips.length * 3), 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: shotTexture('glow'), size: 0.42, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  pts.frustumCulled = false; pts.renderOrder = 5; pts.userData.fxOnly = true; pts.userData.cap = true; k.root.add(pts);
  const arcs = {
    t: 0, R: rng(15671), tips, out, geo, pts, maxV, center: false, nT: 6, wCore: 0.014, wGlow: 0.08,
    core: new THREE.Color(0xe8fffc), glowC: new THREE.Color(0x5ad8ff), spark: new THREE.Color(0xb8fff8),
    bolts: [], pick: lanceBoltPick, crackleT: 0, crackleNext: 1.4
  };
  for (let i = 0; i < NB; i++) { const b = { pts: Array.from({ length: NS + 1 }, () => new THREE.Vector3()), fr: -1 }; lanceBoltPick(arcs, b); b.life = arcs.R() * (b.ttl + b.gap); arcs.bolts.push(b); }
  fx.uSkTime = fx.uSkTime || { value: 0 }; fx.arcs = arcs;
  odinArcs(arcs, 0);
  crystalLanceSurfaceInit(k.root, fx);
}
function crystalLanceArcsUpdate(fx, dt) {
  const A = fx.arcs; if (!A) return;
  if (fx.uSkTime) fx.uSkTime.value = fx.t;
  A.crackleT += dt;
  if (A.crackleT > A.crackleNext) {
    A.crackleT = 0; A.crackleNext = 1.8 + A.R() * 2.5;
    for (let i = 0; i < A.bolts.length; i++) {
      const b = A.bolts[i]; b.i = i % 6; b.j = (i + 1) % 6; b.life = 0; b.ttl = 0.10 + A.R() * 0.08; b.gap = 0; b.bow = 0.02 + A.R() * 0.05; odinBoltShape(A, b);
    }
  }
  odinArcs(A, dt);
}


function mantaWaveInit(fx, outer) {
  const inner = outer.children[0];
  inner.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(inner.matrixWorld).invert();
  const meshes = [], sprites = [], objs = [];
  inner.traverse(o => objs.push(o));
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4();
  for (const o of objs) {
    if (o.userData && (o.userData.engineFx || o.userData.engineDisc || o.userData.nozzle !== undefined || o.userData.sharedFx || o.userData.t1585hide)) continue;
    if (o.isSprite) {
      v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
      if (o.parent !== inner) inner.add(o);
      o.position.copy(v);
      o.userData.mantaRestPos = v.clone();
      sprites.push(o);
      continue;
    }
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) continue;
    if (o.material && o.material.visible === false) continue;
    m4.multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry.clone(), pos = g.attributes.position, rest = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m4); rest[i * 3] = v.x; rest[i * 3 + 1] = v.y; rest[i * 3 + 2] = v.z; pos.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); pos.needsUpdate = true;
    o.geometry = g;
    if (o.parent !== inner) inner.add(o);
    o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); o.updateMatrix();
    o.userData.mantaRest = rest; meshes.push(o);
  }
  fx.meshes = meshes; fx.sprites = sprites; fx.ready = true; fx.W = 8;
}
function mantaWave(fx, outer, t) {
  if (!fx.ready) mantaWaveInit(fx, outer);
  const w = Math.PI * 2 / fx.period, k = fx.cycles * Math.PI * 2, amp = fx.amp, W = fx.W;
  const zle = s => -3.0 - 1.2 * Math.sin(Math.PI * Math.min(1, s / 0.42)) + 6.4 * Math.pow(s, 2.2);
  const zte = s => 3.8 - 0.6 * s - 1.7 * Math.sin(Math.PI * s);
  const waveY = (x, z) => {
    const s = Math.min(1, Math.abs(x) / W);
    const env = Math.pow(Math.max(0, s - 0.10) / 0.90, 1.15);
    const span = Math.max(0.25, zte(s) - zle(s));
    const trail = 0.42 + 0.58 * Math.max(0, Math.min(1, (z - zle(s)) / span));
    return amp * env * trail * Math.sin(k * s - w * t);
  };
  for (const o of fx.meshes) {
    const rest = o.userData.mantaRest, pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2]; pos.setXYZ(i, x, y + waveY(x, z), z); }
    pos.needsUpdate = true; o.geometry.computeVertexNormals();
  }
  for (const o of fx.sprites) { const p = o.userData.mantaRestPos; o.position.set(p.x, p.y + waveY(p.x, p.z), p.z); }
}

// t1696u/t1701u: Orbit Disc classic UFO underside lights, variant B (warm-white).
// t1702u: lamp glow was a horizontal disc at y=-0.80; the dish belly drops toward the centre
//   (hull y≈-0.76 at r=3.24, y≈-0.86 at the inner halo), so depth-test clipped the halo on the
//   centre side. Glow discs now lie in the local tangent plane, offset along the outward
//   (underside) normal. Rim-runner sprites use depthTest:false so the hull lip does not cut
//   their halo. Timing, colours, brightness and directions are unchanged.
const UFO_N = 8, UFO_R = 3.24, UFO_T_LAMP = 3, UFO_T_RIM = 2.5, UFO_IDLE = 0.5, UFO_HW = 1.2;
const UFO_RIM_R = 6.02, UFO_RIM_Y = 0.01, UFO_TRAIL = 24 * Math.PI / 180, UFO_TRAIL_N = 14;
const UFO_LAMP_CORE = 0xfffcf2, UFO_LAMP_MID = 0xffe6b8, UFO_LAMP_HALO = 0xffc780;   // variant B
const UFO_DOT_CORE = 0xfffff8, UFO_DOT_HALO = 0xff6614;   // white-hot core, orange halo
const UFO_OP_CORE = 1.0, UFO_OP_MID = 0.92, UFO_OP_HALO = 0.85;
// Underside lathe of Orbit Disc (same stations as SHIPS[20] k.latheY, rimward to the equator).
const UFO_HULL = [[0.01, -1.0], [2.8, -0.85], [4.8, -0.45], [5.8, -0.08], [6.0, 0]];
function ufoHullAt(r) {
  const P = UFO_HULL;
  if (r <= P[0][0]) return { y: P[0][1], dy: (P[1][1] - P[0][1]) / (P[1][0] - P[0][0]) };
  for (let i = 0; i < P.length - 1; i++) if (r <= P[i + 1][0]) {
    const t = (r - P[i][0]) / (P[i + 1][0] - P[i][0]);
    return { y: P[i][1] + t * (P[i + 1][1] - P[i][1]), dy: (P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]) };
  }
  const n = P.length - 1;
  return { y: P[n][1], dy: (P[n][1] - P[n - 1][1]) / (P[n][0] - P[n - 1][0]) };
}
function ufoNormal(a, r) {
  const h = ufoHullAt(r);
  return new THREE.Vector3(Math.sin(a) * h.dy, -1, Math.cos(a) * h.dy).normalize();
}
// axis: 'z' for CircleGeometry (default +Z), 'y' for cylinder/torus already standing on Y.
function ufoOrient(m, a, r, along, axis) {
  const h = ufoHullAt(r), n = ufoNormal(a, r);
  m.position.set(Math.sin(a) * r, h.y, Math.cos(a) * r).addScaledVector(n, along);
  m.quaternion.setFromUnitVectors(axis === 'y' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, 1), n);
  return m;
}
function ufoMark(m) { m.userData.cap = true; m.userData.fxOnly = true; m.userData.ufoLight = true; m.frustumCulled = false; m.renderOrder = 3; return m; }
function ufoGlowMat(color, op) {
  return new THREE.MeshBasicMaterial({ map: shotTexture('glow'), color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
function ufoSprite(color, size, p, op) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: shotTexture('glow'), color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  s.scale.setScalar(size); if (p) s.position.set(...p); return ufoMark(s);
}
function orbitDiscUfoLights(k) {
  const wellM = std(0x0c0a08, { metalness: 0.25, roughness: 0.75 }), lipM = std(0x786448, { metalness: 0.35, roughness: 0.5 });
  const lamps = [];
  for (let i = 0; i < UFO_N; i++) {
    const a = i / UFO_N * TAU, x = Math.sin(a) * UFO_R, z = Math.cos(a) * UFO_R;   // i=0 at +Z stern
    const well = ufoMark(k.cyl(0.10, 0.08, 0.03, wellM, { p: [x, 0, z], seg: 16 })); well.renderOrder = 1; ufoOrient(well, a, UFO_R, 0.002, 'y');
    const lip = ufoMark(k.ring(0.105, 0.012, lipM, { p: [x, 0, z], ts: 20, rs: 5 })); lip.renderOrder = 1; ufoOrient(lip, a, UFO_R, 0.012, 'z');   // torus default axis +Z, lie in the tangent plane
    const core = ufoMark(k.add(new THREE.CircleGeometry(0.5, 28), ufoGlowMat(UFO_LAMP_CORE, UFO_OP_CORE), [x, 0, z], null, 0.28));
    const mid  = ufoMark(k.add(new THREE.CircleGeometry(0.5, 28), ufoGlowMat(UFO_LAMP_MID,  UFO_OP_MID),  [x, 0, z], null, 0.62));
    const halo = ufoMark(k.add(new THREE.CircleGeometry(0.5, 32), ufoGlowMat(UFO_LAMP_HALO, UFO_OP_HALO), [x, 0, z], null, 1.15));
    ufoOrient(core, a, UFO_R, 0.040, 'z'); ufoOrient(mid, a, UFO_R, 0.058, 'z'); ufoOrient(halo, a, UFO_R, 0.078, 'z');
    lamps.push({ a, core, mid, halo, c0: 0.28, m0: 0.62, h0: 1.15 });
  }
  const trail = [];
  for (let j = 0; j <= UFO_TRAIL_N; j++) {
    trail.push({
      k: j / UFO_TRAIL_N,
      core: ufoSprite(UFO_DOT_CORE, 0.32, [UFO_RIM_R, UFO_RIM_Y, 0], UFO_OP_CORE),
      halo: ufoSprite(UFO_DOT_HALO, 0.85, [UFO_RIM_R, UFO_RIM_Y, 0], UFO_OP_HALO)
    });
    k.root.add(trail[j].core); k.root.add(trail[j].halo);
  }
  k.rec.fx = { kind: 'orbit-disc-ufo', lamps, trail };
}
function orbitDiscUfoUpdate(fx, t) {
  const peakA = -TAU * ((t / UFO_T_LAMP) % 1), step = TAU / UFO_N;   // CCW = decreasing azimuth
  for (const L of fx.lamps) {
    let d = (L.a - peakA) / step; d = (d + UFO_N * 1000 + UFO_N * 0.5) % UFO_N - UFO_N * 0.5;
    const u = Math.abs(d) / UFO_HW, pulse = u >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * u));
    const inten = UFO_IDLE + (1 - UFO_IDLE) * pulse, sc = 0.92 + 0.16 * pulse;
    L.core.material.opacity = UFO_OP_CORE * inten; L.mid.material.opacity = UFO_OP_MID * inten; L.halo.material.opacity = UFO_OP_HALO * inten;
    L.core.scale.set(L.c0 * sc, L.c0 * sc, 1); L.mid.scale.set(L.m0 * (0.94 + 0.10 * pulse), L.m0 * (0.94 + 0.10 * pulse), 1);
    L.halo.scale.set(L.h0 * (0.96 + 0.08 * pulse), L.h0 * (0.96 + 0.08 * pulse), 1);
  }
  const aHead = -Math.PI / 2 + TAU * ((t / UFO_T_RIM) % 1);   // CW from port / screen-left (9 o'clock)
  for (const S of fx.trail) {
    const a = aHead - S.k * UFO_TRAIL, fade = Math.pow(1 - S.k, 1.25), head = S.k === 0;
    const x = Math.sin(a) * UFO_RIM_R, z = Math.cos(a) * UFO_RIM_R;
    S.core.position.set(x, UFO_RIM_Y, z); S.halo.position.set(x, UFO_RIM_Y, z);
    S.core.material.opacity = UFO_OP_CORE * (head ? 1 : 0.75) * fade;
    S.halo.material.opacity = UFO_OP_HALO * fade;
    S.core.scale.setScalar((head ? 0.34 : 0.22) * (0.5 + 0.5 * fade));
    S.halo.scale.setScalar((head ? 0.90 : 0.62) * (0.55 + 0.45 * fade));
  }
}

export function updateNftShipFx(outer, dt, t) {
  if (outer && outer.userData && outer.userData.bridgeLife) t1437BridgeLife(outer.userData.bridgeLife, dt, t);   // t1437u/t1438u: жизнь рубок (экипаж, экраны, цикл с паузой)
  const fx = outer && outer.userData && outer.userData.fx; if (!fx) return;
  if (fx.kind === 'orbit-disc-ufo') { orbitDiscUfoUpdate(fx, t); return; }   // t1696u/t1701u: Orbit Disc UFO lamps + rim runner
  if (fx.kind === 'manta-wave') { mantaWave(fx, outer, t); return; }
  if (fx.kind === 'odin-arcs' || fx.kind === 'ember-arcs') { odinArcs(fx, dt); return; }   // t1408u: молнии короны Odin Spike; t1434u: Ember Wasp, кончики лап
  if (fx.kind === 'ghost-holo') { fx.t += dt; fx.uT.value = fx.t; return; }   // t1408u: развёртка голограммы Ghost Trireme
  if (fx.kind === 'crystal-lance-rod') { fx.t += dt; fx.uT.value = ((fx.t / (CL_ROD_T * 2)) % 1 + 1) % 1; crystalLanceArcsUpdate(fx, dt); return; }
  if (fx.kind === 'hookfang-red') { fx.t += dt; hookFangRedPulse(fx, fx.t, outer); return; }
  if (fx.kind === 'chrysalis-ring') { fx.t += dt; if (fx.mesh) hoopLight(fx, fx.t); if (fx.green) chrysalisGreenPulse(fx, fx.t); if (fx.petals) chrysalisPetalBreath(fx, fx.t); return; }
  if (fx.kind === 'ring-diver') {
    fx.ring.rotation.z += fx.spin * dt;
    ringDiverWobble(fx, t);
    for (const L of fx.bolts.children) { const b = L.userData.bolt; if (!b) continue;
      b.life += dt; b.a0 += b.drift * dt;
      if (b.life > b.ttl) { b.life = 0; b.ttl = 0.2 + Math.random() * 0.7; b.seed = Math.random() * 100; b.len = 0.4 + Math.random() * 0.7; b.drift = (Math.random() - 0.5) * 1.8;
        if (Math.random() < 0.6) b.a0 = Math.random() * TAU; else b.a0 += (Math.random() - 0.5) * 0.8; }   // перескок в новое место кольца
      ringBolt(L, t, fx.R);
      const k = b.life / b.ttl; L.material.opacity = b.base * Math.min(1, k * 6) * (1 - k * k) * (0.6 + 0.4 * Math.abs(Math.sin(t * 40 + b.seed))); }
  }
}
// 11 · Ring Diver — хромированная «капля» из крупных отдельных крюковидных чешуй внахлёст, тёмные щели с синими окнами, шипы-плавники снизу, наклонное электрическое кольцо
SHIPS[11] = k => {
  const R = rng(1111), PI = Math.PI;
  const chrome = phys(0xd0d5de, { metalness: 0.9, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, bumpMap: tx('panel', 2, 2), bumpScale: 0.8, side: THREE.DoubleSide });
  const chromeD = phys(0x8a929e, { metalness: 0.9, roughness: 0.28, clearcoat: 0.6, bumpMap: tx('panel', 2, 2), bumpScale: 0.8, side: THREE.DoubleSide });
  const dark = tmat(0x14171e, 'panel', 4, 3, { metalness: 0.6, roughness: 0.45, bs: 1 }), win = glowM(0x6ab0ff, 1.8), bl = glowM(0x3a8cff, 2.6);
  const S = [[-4.8, 0.05, 0.05, 0.05, 0, 2], [-4.2, 1.5, 1.1, 0.85, 0, 2], [-2.4, 2.7, 1.85, 1.3, 0.05, 2.2], [0, 3.05, 2.05, 1.4, 0.1, 2.3], [2.4, 2.6, 1.75, 1.2, 0.1, 2.2], [4.2, 1.6, 1.05, 0.8, 0.1, 2], [5.3, 0.7, 0.5, 0.45, 0.1, 2]];
  hull(k, S, dark, { nu: 36, nv: 44 });
  hullPatch(k, S, -4.8, -3.3, 0, TAU, chrome, { lift: 0.07, nu: 28, nv: 8, rim: 0.07, rimMat: dark });
  const scale = (z0, z1, A0, A1, L, LV, mat, sw) => {
    const P = (u, v, f = 1) => hullPt(S, z0 + (z1 - z0) * v + sw * Math.pow(u, 1.6), A0(v) + (A1(v) - A0(v)) * u, 1 + (L + LV * Math.pow(v, 1.3) * (0.4 + 0.6 * u) + 0.07 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.2))) * f);
    surf(k, (u, v) => P(u, v), 16, 12, mat, {});
    surf(k, (u, w) => P(u, 1, 1 - w * 0.9), 16, 2, chromeD, {});
    k.horn(Array.from({ length: 15 }, (_, i) => P(i / 14, 1, 1.02)), 0.05, 0.05, dark, { rs: 5, seg: 28 });
    k.horn(Array.from({ length: 9 }, (_, i) => P(0.15 + i / 8 * 0.7, 0.45, 1.06)), 0.025, 0.025, dark, { rs: 4, seg: 16 });
    return P; };
  k.mirror(sx => { for (let i = 0; i < 7; i++) { const z0 = -4.2 + i * 1.25, z1 = z0 + 2.2, o = (i % 2) * 0.15;
    const A0 = v => sx * (0.04 + o + v * 0.1), A1 = v => sx * (1.75 + v * 0.35 - (i === 0 ? 0.3 : 0));
    const P = scale(z0, z1, A0, A1, 0.03 + (6 - i) * 0.006, 0.3, (i + (sx > 0 ? 0 : 1)) % 3 ? chrome : chromeD, 1.6);
    const p = P(1, 1, 1.0), q = P(0.85, 0.7), nn = hullN(S, Math.min(5, z1 + 1.6), sx * 1.9);
    blade(k, [q, p, [p[0] + nn.x * 0.45, p[1] + nn.y * 0.45, p[2] + 0.8], [p[0] + nn.x * 1.0, p[1] + nn.y * 1.0, p[2] + 1.1]], i === 6 ? 0.36 : 0.45, 0.05, 0.35, chromeD, { seg: 16 });   // t1134u: корень крюка последней чешуи тоньше (0.45→0.36) — не задевает край центральной струи; кончик/габарит прежние
    const pw = hullPt(S, z1 + 0.2, sx * 1.0, 1.03); stick(k.box(0.4, 0.1, 0.05, win, { p: pw }), hullN(S, z1 + 0.2, sx * 1.0), [0, 0, 1]); } });
  // шипы-плавники снизу
  k.mirror(sx => { for (let i = 0; i < 3; i++) { const z = -2 + i * 1.9, p = hullPt(S, z, sx * PI * 0.8, 1.0);
    blade(k, [p, [p[0] + sx * 0.9, p[1] - 0.9, p[2] + 0.8], [p[0] + sx * 1.1, p[1] - 2.0, p[2] + 2.0]], 0.35, 0.03, 0.3, chromeD, { seg: 16 }); } });
  k.ball(0.6, glassM(0x5a8cff, { opacity: 0.85 }), { p: [0, 1.8, -2.5], s: [1, 0.5, 1.5] });
  // электрическое кольцо
  // t1417u: якорь (наклон покоя) → качание (матрица) → спин; молнии и ореолы — дети кольца и едут с ним
  const anchor = k.group([0, 0.2, 0.4], [PI / 2 - 0.32, 0.18, 0.15]); anchor.root.name = 'ring-diver-anchor';
  const hold = anchor.group(); hold.root.name = 'ring-diver-wobble';
  const rg = hold.group();
  rg.ring(6.2, 0.13, bl, { ts: 128 }); rg.ring(6.2, 0.5, membraneM(0x2a7cff, 0.2, 1.3), { ts: 128, rs: 10 }); rg.ring(5.8, 0.04, glowM(0x9ccaff, 2), { ts: 128 }); rg.ring(6.6, 0.03, glowM(0x6aa8ff, 1.6), { ts: 128 });
  // анимированные молнии внутри контура кольца (updateNftShipFx): ломаные Line, ползут и перескакивают по кольцу
  const bolts = new THREE.Group(); bolts.name = 'ring-diver-bolts'; rg.root.add(bolts);
  for (let j = 0; j < 13; j++) { const n = 10 + (j % 5), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.LineBasicMaterial({ color: j % 3 ? 0xd8eaff : 0x9ccaff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const L = new THREE.Line(g, m); L.frustumCulled = false; L.renderOrder = 2;
    L.userData.bolt = { n, a0: R() * TAU, len: 0.5 + R() * 0.6, drift: (R() - 0.5) * 1.6, seed: R() * 100, life: R() * 0.6, ttl: 0.25 + R() * 0.6, base: 0.6 + R() * 0.4 };
    const tw = new THREE.Line(g, m); tw.position.set(0.04, -0.03, 0.06); tw.frustumCulled = false; tw.renderOrder = 2; L.add(tw);   // «двойник» на той же геометрии — толще и ярче (линии в WebGL всегда 1px)
    bolts.add(L); ringBolt(L, 0); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; rg.glow(0x4a9cff, 2.4, [Math.cos(a) * 6.2, Math.sin(a) * 6.2, 0], 0.5); }
  { const wKind = T1423V(), wCfg = T1423_WOBBLE[wKind] || null;
    k.rec.fx = { kind: 'ring-diver', ring: rg.root, wobble: hold.root, anchor: anchor.root, bolts, spin: 0.7, R: 6.2, wobbleKind: wKind, wobbleCfg: wCfg, anchorY: anchor.root.position.y }; }
  // t1134u: кормовой обтекатель сужен за срезами боковых сопел (было [0.95, 5.2]) — горб больше не лежит в струе; центральное сопло держится как прежде
  k.lathe([[0.7, 4.6], [0.95, 4.95], [0.8, 5.3], [0.75, 5.6]], chromeD, { sew: 'all', seg: 20 });
  // t1134u: боковые гондолы опущены на 0.5 (y −0.35 → −0.85) из-под линии крюков задних чешуй 5–6: струя свободна на тяге и форсаже, кольцо/силуэт/габарит не меняются
  k.engine([0, 0.1, 5.6], 0.5, 0x4a9cff); k.mirror(sx => { k.engine([sx * 0.95, -0.85, 5.0], 0.36, 0x4a9cff);
    k.horn([[sx * 0.55, -0.45, 4.8], [sx * 0.84, -0.74, 4.92]], 0.13, 0.11, chromeD, { rs: 8, seg: 2 }); });   // t1134u: пилон гондолы к обтекателю (целиком перед срезом, в струю не входит)
};
// t1448u: Ember Wasp вариант D — плиты + гребни/киль/рёбра + мелкие шипы, жилки глубже и ярче.
// Мелкие шипы, кольца бёдер и плиты одного материала слиты в несколько сеток (чтобы не плодить draw calls).
function t1448Buf() { return { pos: [], uv: [], idx: [] }; }
function t1448Append(buf, f, nu, nv, ru, rv) {
  const base = buf.pos.length / 3;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, p = f(u, v);
    buf.pos.push(p[0], p[1], p[2]); buf.uv.push(u * (ru || 1), v * (rv || 1));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    buf.idx.push(a, b, c, b, d, c);
  }
}
function t1448AppendGeo(buf, geo, mtx) {
  if (mtx) { geo = geo.clone(); geo.applyMatrix4(mtx); }
  const pos = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index;
  if (!pos || !idx) return;
  const base = buf.pos.length / 3;
  for (let i = 0; i < pos.count; i++) {
    buf.pos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    buf.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
  }
  for (let i = 0; i < idx.count; i++) buf.idx.push(idx.getX(i) + base);
}
function t1448Add(k, buf, mat, tag) {
  if (!buf.idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  g.setIndex(buf.idx); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
  const m = k.add(g, mat); m.userData.t1448 = tag || true; m.userData.cap = true; return m;
}
function t1448LerpProf(prof, z) {
  if (z <= prof[0][1]) return prof[0][0];
  if (z >= prof[prof.length - 1][1]) return prof[prof.length - 1][0];
  for (let i = 1; i < prof.length; i++) if (z <= prof[i][1]) {
    const z0 = prof[i - 1][1], z1 = prof[i][1], r0 = prof[i - 1][0], r1 = prof[i][0];
    return r0 + (r1 - r0) * (z - z0) / (z1 - z0);
  }
  return prof[prof.length - 1][0];
}
function t1448PlateRing(buf, rFn, z0, z1, o = {}) {
  const n = o.n || 6, nu = o.nu || 8, nv = o.nv || 5, sy = o.sy || 0.9;
  const lift = o.lift || 0.048, gap = o.gap || 0.045, bulge = o.bulge || 0.018;
  const a0 = o.a0 ?? 0, aSpan = o.aSpan ?? TAU, phi0 = o.phi0 || 0, yOff = o.yOff || 0;
  const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  for (let i = 0; i < n; i++) {
    const A0 = phi0 + a0 + (i / n) * aSpan + gap, A1 = phi0 + a0 + ((i + 1) / n) * aSpan - gap;
    if (A1 <= A0) continue;
    t1448Append(buf, (u, v) => {
      const z = z0 + (z1 - z0) * v, a = A0 + (A1 - A0) * u;
      const e = sm(Math.min(1, Math.min(u, 1 - u, v, 1 - v) / 0.2));
      const s = 1 + lift * e + bulge * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      const r = rFn(z) * s;
      return [r * Math.sin(a), -r * sy * Math.cos(a) + yOff, z];
    }, nu, nv, o.ru || 1, o.rv || 1);
  }
}
function t1448GrooveRing(buf, rFn, zJ, o = {}) {
  const sy = o.sy || 0.9, yOff = o.yOff || 0, dip = o.dip || 0.055, hw = o.hw || 0.07, nu = o.nu || 24, nv = o.nv || 4;
  t1448Append(buf, (u, v) => {
    const a = u * TAU, z = zJ - hw + v * hw * 2, d = Math.sin(Math.PI * v) * dip;
    const r = rFn(z) * (1 - d);
    return [r * Math.sin(a), -r * sy * Math.cos(a) + yOff, z];
  }, nu, nv, 2, 0.3);
}
function t1448Ridge(buf, rFn, z0, z1, a, o = {}) {
  const n = o.n || 16, sy = o.sy || 0.9, w = o.w || 0.07, h = o.h || 0.055, yOff = o.yOff || 0;
  t1448Append(buf, (u, v) => {
    const z = z0 + (z1 - z0) * v, rr = Math.max(0.25, rFn(z));
    const aa = a + (u - 0.5) * w / rr, s = 1 + h * Math.sin(Math.PI * u);
    const r = rr * s;
    return [r * Math.sin(aa), -r * sy * Math.cos(aa) + yOff, z];
  }, 5, n, 1, 2);
}
function t1448Spike(buf, base, dir, len, r, seg = 4) {
  const g = new THREE.ConeGeometry(r, len, seg); g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(YUP, V3(dir).normalize());
  t1448AppendGeo(buf, g, new THREE.Matrix4().compose(V3(base), q, new THREE.Vector3(1, 1, 1)));
}
function t1448Torus(buf, R, tube, p, dir, axis, o = {}) {
  const g = new THREE.TorusGeometry(R, tube, o.rs || 6, o.ts || 14, o.arc || TAU);
  const q = new THREE.Quaternion().setFromUnitVectors(V3(axis || [0, 0, 1]).normalize(), V3(dir).normalize());
  const s = o.s ? (typeof o.s === 'number' ? new THREE.Vector3(o.s, o.s, o.s) : V3(o.s)) : new THREE.Vector3(1, 1, 1);
  t1448AppendGeo(buf, g, new THREE.Matrix4().compose(V3(p), q, s));
}
function t1448Horn(buf, pts, r0, r1, o = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(V3)), seg = o.seg || 20, rs = o.rs || 5;
  const g = new THREE.TubeGeometry(curve, seg, 1, rs, false), pos = g.attributes.position, P = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const t = i / seg; curve.getPointAt(t, P); const r = r0 + (r1 - r0) * Math.pow(t, o.pow || 1);
    for (let j = 0; j <= rs; j++) { const k = i * (rs + 1) + j; v.fromBufferAttribute(pos, k).sub(P).multiplyScalar(r).add(P); pos.setXYZ(k, v.x, v.y, v.z); } }
  t1448AppendGeo(buf, g);
}
function t1448HullPatch(buf, S, z0, z1, a0, a1, o = {}) {
  const lift = o.lift ?? 0.04, bulge = o.bulge || 0, nu = o.nu || 14, nv = o.nv || 12;
  t1448Append(buf, (u, v) => {
    const z = z0 + (z1 - z0) * v, a = a0 + (a1 - a0) * u;
    return hullPt(S, z, a, 1 + lift + bulge * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.15)));
  }, nu, nv, o.ru || 1, o.rv || 1);
}
function t1448EmberArmorD(k, ab, o) {
  const { chitD, chitF, HD, rs } = o;
  const PI = Math.PI;
  const abProfOf = (r, z0) => z => {
    const t = z - z0;
    if (t < 0) return r * 0.75;
    if (t < 0.3) return r * (0.75 + (1 - 0.75) * t / 0.3);
    if (t < 0.72) return r * (1 + (0.96 - 1) * (t - 0.3) / 0.42);
    if (t < 1.0) return r * (0.96 + (0.72 - 0.96) * (t - 0.72) / 0.28);
    return r * 0.72;
  };
  const thorProf = [[0.5, -4.8], [1.25, -4.2], [1.45, -3.0], [1.25, -1.9], [0.7, -1.4]];
  const thorR = z => t1448LerpProf(thorProf, z);
  const abR = z => { const i = Math.max(0, Math.min(rs.length - 1, Math.round(z / 0.95))); return abProfOf(rs[i], i * 0.95)(z); };
  // брюшко: плиты, гребни, рёбра и все новые шипы — одна сетка chitD
  const abArmor = t1448Buf(), abGrooves = t1448Buf();
  rs.forEach((r, i) => {
    const z = i * 0.95, rFn = abProfOf(r, z);
    t1448PlateRing(abArmor, rFn, z + 0.08, z + 0.80, { n: 6, nu: 8, nv: 5, sy: 0.9, lift: 0.055, gap: 0.042, bulge: 0.02, ru: 1, rv: 1 });
    t1448GrooveRing(abGrooves, rFn, z + 0.02, { sy: 0.9, dip: 0.07, hw: 0.075, nu: 24, nv: 4 });
    t1448Append(abArmor, (u, v) => {
      const a = (0.15 + u * 0.7) * TAU, s = 1 + 0.05 * Math.sin(Math.PI * v);
      const zz = z + 0.3 - 0.06 + v * 0.12, rr = rFn(zz) * s;
      return [rr * Math.sin(a), -rr * 0.9 * Math.cos(a), zz];
    }, 16, 3, 2, 0.4);
    if (i !== 0) t1448Spike(abArmor, [0, r * 0.9 * 0.92, z + 0.4], [0, 1, 0.35], 0.28 * r, 0.055 * r, 4);
    for (const a of [-0.95, -0.25, 0.25, 0.95]) t1448Spike(abArmor, [Math.sin(a) * r * 0.98, Math.cos(a) * r * 0.88, z + 0.55], [Math.sin(a) * 0.6, Math.cos(a) * 0.6, 0.15], 0.16 * r, 0.04 * r, 4);
  });
  t1448Ridge(abArmor, abR, 0.15, 8.2, PI, { n: 22, sy: 0.9, w: 0.09, h: 0.07 });
  t1448Ridge(abArmor, abR, 0.2, 8.0, PI - 0.7, { n: 20, sy: 0.9, w: 0.07, h: 0.05 });
  t1448Ridge(abArmor, abR, 0.2, 8.0, PI + 0.7, { n: 20, sy: 0.9, w: 0.07, h: 0.05 });
  t1448Add(ab, abArmor, chitD, 'armor-ab'); t1448Add(ab, abGrooves, chitF, 'grooves-ab');
  // грудь, голова, кольца бёдер и канты — одна сетка chitD
  const thArmor = t1448Buf(), thGrooves = t1448Buf();
  t1448PlateRing(thArmor, thorR, -4.55, -3.25, { n: 6, nu: 8, nv: 5, sy: 0.95, yOff: 0.2, lift: 0.05, gap: 0.04 });
  t1448PlateRing(thArmor, thorR, -3.15, -1.85, { n: 6, nu: 8, nv: 5, sy: 0.95, yOff: 0.2, lift: 0.05, gap: 0.04, phi0: 0.2 });
  t1448GrooveRing(thGrooves, thorR, -3.22, { sy: 0.95, yOff: 0.2, dip: 0.05, hw: 0.08, nu: 24, nv: 4 });
  t1448Ridge(thArmor, thorR, -4.7, -1.5, PI, { n: 14, sy: 0.95, yOff: 0.2, w: 0.1, h: 0.065 });
  t1448Ridge(thArmor, thorR, -4.5, -1.55, PI - 0.85, { n: 12, sy: 0.95, yOff: 0.2, w: 0.07, h: 0.045 });
  t1448Ridge(thArmor, thorR, -4.5, -1.55, PI + 0.85, { n: 12, sy: 0.95, yOff: 0.2, w: 0.07, h: 0.045 });
  for (const sx of [-1, 1]) for (const z of [-4.3, -3.4, -2.4]) t1448Spike(thArmor, [sx * 1.15, 1.15, z], [sx * 0.25, 1, 0.15], 0.22, 0.05, 4);
  t1448HullPatch(thArmor, HD, -8.05, -6.55, -0.55, 0.55, { lift: 0.055, bulge: 0.035, nu: 8, nv: 8 });
  for (const sx of [-1, 1]) t1448HullPatch(thArmor, HD, -7.15, -4.55, sx * 1.55, sx * 2.45, { lift: 0.045, bulge: 0.03, nu: 6, nv: 8 });
  for (const a of [0.45, -0.45]) {
    const n = 16, P = []; for (let i = 0; i <= n; i++) { const t = i / n; P.push(hullPt(HD, -8.4 + t * 3.8, a, 1.03)); }
    t1448Horn(thArmor, P, 0.04, 0.04, { rs: 5, seg: n * 2 });
  }
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const z = -4.2 + i * 1.1, hip = [sx * 0.95, -0.55, z], knee = [sx * (2.5 + i * 0.25), -0.4 - i * 0.2, z - 0.8 + i * 0.3];
    const mid = [(hip[0] + knee[0]) * 0.5, (hip[1] + knee[1]) * 0.5, (hip[2] + knee[2]) * 0.5];
    const mid2 = [hip[0] + (knee[0] - hip[0]) * 0.72, hip[1] + (knee[1] - hip[1]) * 0.72, hip[2] + (knee[2] - hip[2]) * 0.72];
    const dir = V3([knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]]);
    t1448Torus(thArmor, 0.36, 0.032, mid, dir, [0, 0, 1], { ts: 14, rs: 6 });
    t1448Torus(thArmor, 0.32, 0.028, mid2, dir, [0, 0, 1], { ts: 14, rs: 6 });
  }
  t1448Add(k, thArmor, chitD, 'armor-th'); t1448Add(k, thGrooves, chitF, 'grooves-th');
}

// 12 · Ember Wasp — чёрная хитиновая оса в раскалённых трещинах: рогатая голова, жвала, сегментированное брюшко с огненными поясами и шипами, жало, большие жилковатые огненные крылья, толстые шипастые лапы
SHIPS[12] = k => {
  const PI = Math.PI;
  const chit = tmat(0x1a1210, 'cracksW', 2, 2, { metalness: 0.6, roughness: 0.3, emissive: 0xff5000, emissiveIntensity: 1.6, emissiveMap: tx('cracksW', 2, 2, true), bs: 2.5 });
  const chitD = tmat(0x120c0a, 'cracksW', 1, 3, { metalness: 0.65, roughness: 0.32, emissive: 0xff4000, emissiveIntensity: 0.9, emissiveMap: tx('cracksW', 1, 3, true), bs: 2 });
  const band = glowM(0xff5a00, 2.8), hot = glowM(0xffa040, 3.0);
  const eye = phys(0xff6a10, { metalness: 0.2, roughness: 0.15, emissive: 0xff4a00, emissiveIntensity: 1.5, flatShading: true });
  const wingM = new THREE.MeshStandardMaterial({ color: 0xffa040, map: xtex('veins', 1, 2, true), emissive: 0xff5a00, emissiveIntensity: 1.15, emissiveMap: xtex('veins', 1, 2, true), metalness: 0.1, roughness: 0.4, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false });
  const vein = glowM(0xff7a20, 1.8);
  // голова с рогами
  // v5: голова — не шар, а заострённый гранёный клин-прова (ромбовидное сечение), гребни и шипы назад
  const chitF = tmat(0x1a1210, 'cracksW', 2, 2, { metalness: 0.6, roughness: 0.3, emissive: 0xff5000, emissiveIntensity: 1.5, emissiveMap: tx('cracksW', 2, 2, true), bs: 2.5, flatShading: true });
  // t1448u: вариант D — комбинированная броня, сильнее свечение жилок, шершавый хитин
  { const hexC = xtex('t1447hexCol', 5, 5, true), comboB = xtex('t1447combo', 3, 3);
    const em = tx('cracksW', 2, 2, true), emD = tx('cracksW', 1, 3, true);
    const apply = (mat, emap, ei) => { mat.map = hexC; mat.bumpMap = comboB; mat.bumpScale = 5.2; mat.emissiveMap = emap; mat.metalness = 0.4; mat.roughness = 0.48; mat.clearcoat = 0.55; mat.clearcoatRoughness = 0.4; mat.emissiveIntensity = ei; };
    apply(chit, em, 2.05); apply(chitD, emD, 1.25); apply(chitF, em, 1.95); }
  const HD = [[-8.9, 0.01, 0.01, 0.01, 0.0, 1.2], [-8.1, 0.2, 0.16, 0.12, 0.08, 1.2], [-7.2, 0.45, 0.36, 0.26, 0.2, 1.25], [-6.2, 0.78, 0.66, 0.44, 0.32, 1.35], [-5.3, 1.0, 0.92, 0.6, 0.38, 1.5], [-4.6, 0.92, 0.85, 0.6, 0.32, 1.7], [-4.2, 0.6, 0.55, 0.45, 0.25, 1.8]];
  hull(k, HD, chitF, { nu: 16, nv: 28 });
  hullLine(k, HD, t => -8.6 + t * 4.0, () => 0, 0.05, chitD, { s: 1.02, n: 18 });   // килевой гребень сверху
  k.mirror(sx => { hullLine(k, HD, t => -8.3 + t * 3.8, () => sx * 1.57, 0.045, chitD, { s: 1.02, n: 18 });   // острые скулы
    const e = hullPt(HD, -5.9, sx * 1.05, 1.0); k.gem(0.3, 1.3, eye, { p: e, front: 0.6, seg: 5, sx: 0.8, sy: 1.0, r: [0.1, sx * 0.25, 0] });
    k.horn([[sx * 0.3, 1.15, -5.6], [sx * 0.8, 2.2, -6.6], [sx * 1.0, 2.6, -8.0], [sx * 1.4, 2.4, -8.8]], 0.08, 0.025, chitD);
    for (let i = 0; i < 4; i++) k.spike(hullPt(HD, -6.8 + i * 0.6, sx * (0.35 + i * 0.12), 0.98), [sx * 0.35, 1, 1.3], 0.75 - i * 0.08, 0.1, chitD, 4);   // шипы-корона назад
    for (let i = 0; i < 3; i++) k.spike(hullPt(HD, -7.2 + i * 0.8, sx * 1.4, 0.98), [sx * 1, 0.1, 0.9], 0.55, 0.08, chitD, 4);   // боковые шипы скул
    blade(k, [[sx * 0.3, -0.05, -7.2], [sx * 0.75, -0.35, -8.2], [sx * 0.55, -0.75, -9.1], [sx * 0.15, -1.0, -9.5]], 0.2, 0.01, 0.45, chitD, { seg: 16 }); });   // жвала-иглы
  // грудь с бронеплитами
  k.lathe([[0.5, -4.8], [1.25, -4.2], [1.45, -3.0], [1.25, -1.9], [0.7, -1.4]], chit, { seg: 22, sy: 0.95, p: [0, 0.2, 0] });
  const TH = [[-4.6, 1.35, 1.35, 1.35, 0.2, 2], [-1.6, 1.15, 1.15, 1.15, 0.2, 2]];
  hullPatch(k, TH, -4.5, -3.2, -0.9, 0.9, chitD, { lift: 0.1, bulge: 0.08, rim: 0.05, rimMat: band }); hullPatch(k, TH, -3.1, -1.8, -1.0, 1.0, chitD, { lift: 0.1, bulge: 0.08, rim: 0.05, rimMat: band });
  // брюшко: сегменты с поясами и шипами
  const ab = k.group([0, 0, -1.5], [0.32, 0, 0]);
  const rs = [0.95, 1.25, 1.4, 1.4, 1.3, 1.15, 0.95, 0.75, 0.55];
  rs.forEach((r, i) => { const z = i * 0.95; ab.lathe([[r * 0.75, z], [r, z + 0.3], [r * 0.96, z + 0.72], [r * 0.72, z + 1.0]], chit, { sew: 'all', seg: 22, sy: 0.9 });
    ab.lathe([[r * 0.8, z + 0.86], [r * 0.84, z + 0.93], [r * 0.8, z + 1.0]], band, { seg: 22, sy: 0.9 });
    for (const a of [-0.5, 0, 0.5]) ab.spike([Math.sin(a) * r * 0.95, Math.cos(a) * r * 0.86, z + 0.55], [Math.sin(a), Math.cos(a), 1.2], 0.35 * r, 0.08 * r, chitD, 4); });
  // No tail spike through the nozzle aperture; retain the original driven halo.
  ab.engineGlow(0xff7020, 3, [0, 0, 8.6], 0.65);
  // t1344u: сопло жала было ниже оси брюшка (y −0.25 при радиусе среза 0.36), а игровой факел — на высоте центра bbox (flameY 0) → струя висела в стороне от кормы.
  // Сопло соосно последнему сегменту (ось [0, 0, z]), утоплено в хитиновый воротник-обтекатель; факел — на той же оси. Невидимый старый шлейф не трогаем (габарит/масштаб те же).
  ab.lathe([[0.4, 8.42], [0.405, 8.56], [0.37, 8.68], [0.3, 8.74]], chit, { seg: 22, sy: 0.9 }).userData.nozzleMount = true;
  ab.ring(0.36, 0.035, band, { p: [0, 0, 8.7], s: [1, 0.9, 1], ts: 22 }).userData.nozzleMount = true;
  ab.engine([0, 0, 8.72], 0.3, 0xff5a00, std(0x241815, { metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide })); ab.flameAt([0, 0, 8.93]);
  (k.rec.retiredExhaust ||= []).push(ab.horn([[0, -0.25, 9.2], [0, -0.3, 12]], 0.3, 0.03, membraneM(0xff6a10, 0.5, 2), { rs: 10, seg: 10 }));
  // крылья: две пары, сеть жилок
  k.mirror(sx => { for (const [z0, L, W, d] of [[-3.8, 8.0, 2.0, [0.45, 0.75, 0.48]], [-2.6, 6.5, 1.6, [0.62, 0.52, 0.6]]]) {
    const D = V3([sx * d[0], d[1], d[2]]).normalize(), C = V3([0, -0.35, 1]).normalize(), r0 = V3([sx * 0.55, 1.2, z0]);
    const P = (u, v) => { const w = W * Math.sin(PI * Math.pow(u, 0.6)) * (1 - 0.15 * u), q = r0.clone().addScaledVector(D, u * L).addScaledVector(C, (v - 0.35) * 2 * w); return [q.x, q.y, q.z]; };
    surf(k, P, 28, 8, wingM);
    k.horn(Array.from({ length: 15 }, (_, i) => P(i / 14, 0)), 0.07, 0.02, chitD, { seg: 36 }); k.horn(Array.from({ length: 15 }, (_, i) => P(i / 14, 1)), 0.035, 0.015, chitD, { seg: 36 });
    for (const v of [0.18, 0.38, 0.58, 0.8]) k.horn(Array.from({ length: 10 }, (_, i) => P(0.04 + i / 9 * 0.86, v)), 0.028, 0.008, vein, { seg: 22, rs: 4 });
    for (let c = 0; c < 9; c++) { const u = 0.12 + c * 0.09; k.horn([P(u, 0.02), P(u + 0.03, 0.4), P(u + 0.05, 0.95)], 0.018, 0.01, vein, { seg: 8, rs: 3 }); } } });
  // лапы: 3 пары, толстые, шипастые, тянутся вперёд-вниз
  k.mirror(sx => { for (let i = 0; i < 3; i++) { const z = -4.2 + i * 1.1, hip = [sx * 0.95, -0.55, z], knee = [sx * (2.5 + i * 0.25), -0.4 - i * 0.2, z - 0.8 + i * 0.3],
      ank = [sx * (2.3 + i * 0.4), -3.0 - i * 0.3, z - 2.0 + i * 0.7], foot = [sx * (1.9 + i * 0.4), -4.3 - i * 0.3, z - 3.2 + i * 0.9];
    k.horn([hip, knee], 0.42, 0.3, chit, { rs: 7, seg: 4 }); k.horn([knee, [(knee[0] + ank[0]) / 2 + sx * 0.25, (knee[1] + ank[1]) / 2, (knee[2] + ank[2]) / 2], ank], 0.3, 0.17, chitD, { rs: 7, seg: 10 });
    k.horn([ank, foot], 0.17, 0.04, chitD, { rs: 6, seg: 6 });
    for (const t of [0.35, 0.65]) k.spike([knee[0] + (ank[0] - knee[0]) * t, knee[1] + (ank[1] - knee[1]) * t, knee[2] + (ank[2] - knee[2]) * t], [sx * 0.3, 0.2, -1], 0.35, 0.07, chitD, 4);
    k.ball(0.32, chitD, { p: knee, ws: 10, hs: 8 }); k.ball(0.22, chitD, { p: ank, ws: 8, hs: 6 }); k.ring(0.3, 0.05, band, { p: knee, ts: 12 }); } });
  t1448EmberArmorD(k, ab, { chitD, chitF, HD, rs });
};
// 13 · Void Catamaran — два длинных плоских тёмных корпуса-клина, центральный мост с приподнятой рубкой, палубные плиты, фиолетовые огни и двигатели
SHIPS[13] = k => {
  const PI = Math.PI;
  const dk = tmat(0x3a3e4a, 'panel', 5, 1, { metalness: 0.7, roughness: 0.35, bs: 1.5 }), dkB = tmat(0x23262e, 'panel', 3, 2, { metalness: 0.75, roughness: 0.4, bs: 1.5 });
  const pu = glowM(0xb44cff, 2.4), glass = glassM(0x5a3aa0, { opacity: 0.9 });
  const H = [[-7.2, 0.05, 0.05, 0.05, -0.15, 4], [-6.4, 0.55, 0.3, 0.3, 0, 4], [-4.2, 0.95, 0.5, 0.5, 0.05, 4], [2.5, 1.0, 0.55, 0.55, 0.05, 4], [5.6, 0.95, 0.55, 0.5, 0.05, 4], [6.2, 0.85, 0.5, 0.45, 0.05, 4]];
  k.mirror(sx => { const g = k.group([sx * 2.8, -0.2, 0]); hull(g, H, dk, { nu: 24, nv: 40 });
    hullPatch(g, H, -5.8, 5.8, -0.55, 0.55, dkB, { lift: 0.05, nu: 6, nv: 16 });
    for (let i = 0; i < 5; i++) g.box(1.3, 0.12, 0.9, dkB, { p: [0, 0.62, -3.6 + i * 2.0] });
    hullLine(g, H, t => -6.3 + t * 12, () => sx * PI * 0.5, 0.025, glowM(0x8a3cd0, 1.0), { s: 1.03, n: 30 });
    g.fin([[0.5, 3.0], [1.4, 4.6], [1.4, 5.6], [0.5, 5.8]], 0.12, dkB);
    for (const dx of [-0.45, 0.45]) g.engine([dx, 0, 6.4], 0.38, 0xb44cff);
    g.box(0.1, 0.1, 0.1, pu, { p: [0, 0.2, -6.6] }); g.glow(0xb44cff, 0.9, [0, 0.2, -6.7], 0.8); });
  // мост между корпусами
  k.plate([[-2.0, -2.2], [2.0, -2.2], [2.2, 3.2], [-2.2, 3.2]], 0.35, dkB, { p: [0, 0.05, 0] });
  for (const z of [-1.2, 0.6, 2.4]) k.box(4.6, 0.25, 0.35, dk, { p: [0, 0.3, z] });
  // рубка: вытянутый клин с остеклением
  const B = [[-6.6, 0.05, 0.05, 0.05, 1.3, 3], [-5.8, 0.5, 0.25, 0.2, 1.3, 3], [-3.0, 1.05, 0.55, 0.4, 1.35, 3], [1.2, 1.25, 0.7, 0.45, 1.4, 3], [4.6, 1.05, 0.55, 0.4, 1.35, 3], [5.4, 0.9, 0.45, 0.35, 1.35, 3]];
  hull(k, B, dk, { nu: 24, nv: 32 });
  hullPatch(k, B, -4.4, -2.0, -0.6, 0.6, glass, { lift: 0.04, nu: 8, nv: 6 });
  k.box(1.6, 0.45, 3.0, dkB, { p: [0, 2.2, 1.4] }); k.box(1.1, 0.3, 1.6, dk, { p: [0, 2.55, 1.8] });
  for (const z of [-2.5, 0, 2.5]) k.mirror(sx => { const m = k.box(0.3, 1.0, 0.6, dkB, { p: [sx * 0.9, 0.7, z] }); m.material = m.material.clone(); m.material.visible = false; });   // t1598u: бруски скрыты, в хитбоксе остаются
  k.cyl(0.04, 0.04, 1.2, dkB, { p: [0.3, 3.1, 2.0] }); k.ball(0.06, pu, { p: [0.3, 3.7, 2.0] });
  k.mirror(sx => { k.box(0.06, 0.06, 2.2, pu, { p: [sx * 1.1, 1.6, 0.8] }); for (let i = 0; i < 4; i++) k.box(0.1, 0.1, 0.1, pu, { p: [sx * 2.2, 0.25, -1.8 + i * 1.4] }); });
  // t1422u: среднее сопло центральной гондолы — непрозрачная чаша-горловина (recess) и двусторонний диск свечения,
  // чтобы с кормы не было видно внутренности / звёзд. Боковые сопла не трогаем.
  k.engine([0, 1.35, 5.6], 0.45, 0xb44cff, undefined, { recess: true });
  { const midNi = k.rec.nozzles.length - 1;
    k.root.traverse(o => { if (o.userData && o.userData.engineDisc && o.userData.nozzle === midNi) { o.material.side = THREE.DoubleSide; } }); }
  // Заглушка кормового среза гондолы: вырез мостика (t1412Win) снимает index с корпуса, sewHoles торец больше не закрывает.
  { const N = 32, z = 5.385, pos = [0, 1.35, z], nrm = [0, 0, 1], uv = [0.5, 0.5], idx = [];
    for (let i = 0; i < N; i++) { const p = hullPt(B, 5.4, i / N * TAU, 0.995); pos.push(p[0], p[1], z); nrm.push(0, 0, 1); uv.push(0.5 + p[0], 0.5 + p[1] - 1.35); idx.push(0, i + 1, (i + 1) % N + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const cap = k.add(g, dk); cap.userData.cap = true; cap.userData.t1422aftCap = true; cap.material = cap.material.clone(); cap.material.side = THREE.DoubleSide; }
  // t1598u B: конусные опоры посажены в палубу, галтели перемычки, обтекатель сопла. Новое — cap+fxOnly, хитбокс прежний.
  {
    const F = { foot: 0.28, top: 0.18, fil: 0.20, cowl: 0.20, beam: 0.10 };
    const mark = m => { if (m) { m.userData.cap = true; m.userData.fxOnly = true; } return m; };
    const ext = k.plate([[-2.0, -2.95], [2.0, -2.95], [2.05, -2.15], [-2.05, -2.15]], 0.35, dkB, { p: [0, 0.05, 0] });
    mark(ext);
    for (const z of [-2.5, 0, 2.5]) k.mirror(sx => {
      const x = sx * 0.9;
      mark(k.horn([[x, -0.02, z], [x, 0.28, z], [x, 0.72, z], [x, 1.12, z]], F.foot, F.top, dkB, { rs: 8, seg: 14 }));
      mark(k.horn([[x, 0.04, z], [x, 0.20, z], [x, 0.34, z]], F.foot * 1.35, F.foot * 0.85, dk, { rs: 8, seg: 10 }));
      mark(k.horn([[x, 0.82, z], [x, 0.98, z], [x, 1.16, z]], F.top * 1.15, F.top * 1.55, dk, { rs: 8, seg: 10 }));
    });
    k.mirror(sx => {
      const alongS = [], alongH = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16, z = -2.3 + t * 5.4;
        alongS.push([sx * 1.65, 0.22, z]);
        const hp = hullPt(H, z, -sx * PI * 0.5, 1.0);
        alongH.push([hp[0] + sx * 2.8, hp[1] - 0.2, hp[2]]);
      }
      mark(membrane(k, alongS, alongH, dkB, { bulge: [sx * F.fil * 0.25, F.fil * 0.85, 0], nu: 16, nv: 8 }));
    });
    for (const z of [-1.2, 0.6, 2.4]) {
      mark(k.horn([[-2.25, 0.42, z], [0, 0.44, z], [2.25, 0.42, z]], 0.06 + F.beam * 0.5, 0.06 + F.beam * 0.5, dk, { rs: 6, seg: 16 }));
      mark(k.horn([[-2.25, 0.18, z], [0, 0.20, z], [2.25, 0.18, z]], 0.05 + F.beam * 0.4, 0.05 + F.beam * 0.4, dkB, { rs: 6, seg: 16 }));
      k.mirror(sx => mark(k.horn([
        [sx * 1.7, 0.30, z],
        [sx * 2.05, 0.28, z],
        [sx * 2.35, 0.10, z]
      ], 0.10 + F.beam, 0.08, dkB, { rs: 6, seg: 10 })));
    }
    mark(k.horn([
      [0, 1.35, 4.55],
      [0, 1.35, 5.10],
      [0, 1.35, 5.42],
      [0, 1.35, 5.72]
    ], 0.72 + F.cowl * 0.4, 0.46, dk, { rs: 12, seg: 18 }));
    mark(k.horn([
      [0, 1.35, 5.05],
      [0, 1.35, 5.35],
      [0, 1.35, 5.58]
    ], 0.58 + F.cowl * 0.25, 0.44, dkB, { rs: 10, seg: 14 }));
    k.mirror(sx => {
      const g = k.group([sx * 2.8, -0.2, 0]); g.root.userData.fxOnly = true; g.root.userData.cap = true;
      for (const dx of [-0.45, 0.45]) {
        mark(g.horn([
          [dx, 0, 5.55],
          [dx, 0, 6.05],
          [dx, 0, 6.45]
        ], 0.50 + F.cowl * 0.25, 0.36, dk, { rs: 10, seg: 12 }));
      }
    });
  }
};

// 14 · Stalker Ray (v5) — фиолетовый хищник по эскизу: длинный узкий гранёный корпус с ребристым фонарём, два длинных клыка-жвала впереди носа, серповидные крылья-полумесяцы с вогнутой задней кромкой и острыми концами назад-наружу, от передней кромки крыла вперёд вдоль корпуса тянутся длинные косы-серпы, жало-хвост
SHIPS[14] = k => {
  const PI = Math.PI;
  const pur = tmat(0x3f2d5a, 'panel', 4, 3, { metalness: 0.55, roughness: 0.42, clearcoat: 0.4, bs: 1.4 }), purD = tmat(0x251b38, 'panel', 2, 3, { metalness: 0.6, roughness: 0.38, bs: 1.4 });
  const red = glowM(0xff2a2a, 2.6), edge = glowM(0x8a5cff, 0.9), glass = glassM(0x1a1226, { opacity: 0.95, emissive: 0x3a1a4a, emissiveIntensity: 0.3 });
  // крыло-полумесяц: s — доля размаха; передняя кромка уходит назад к концу, задняя вогнута; концы сходятся в острие
  const W = 8.6, zle = s => -2.6 + 7.8 * Math.pow(s, 1.45), zte = s => Math.max(zle(s) + 0.05, 4.2 + 1.0 * s - 2.0 * Math.sin(PI * Math.pow(s, 0.8)) * (1 - 0.2 * s));
  const dro = s => 0.35 * s - 0.9 * s * s, th = (s, v) => 0.42 * Math.pow(1 - s, 1.2) * Math.sin(PI * v) + 0.01;
  const wp = (sg, s, v, side) => { const z = zle(s) + (zte(s) - zle(s)) * v; return [sg * (0.6 + s * (W - 0.6)), dro(s) + side * th(s, v), z]; };
  const S = [[-10.4, 0.02, 0.02, 0.02, -0.2, 1.4], [-8.6, 0.3, 0.22, 0.18, -0.12, 1.4], [-7.2, 0.5, 0.36, 0.28, -0.06, 1.45], [-5.2, 0.72, 0.5, 0.36, 0, 1.5], [-2.0, 0.98, 0.72, 0.45, 0.1, 1.6], [1.2, 1.02, 0.74, 0.45, 0.1, 1.6], [3.8, 0.78, 0.52, 0.38, 0.05, 1.6], [5.8, 0.22, 0.18, 0.15, 0, 1.5]];
  k.mirror(sx => {
    surf(k, (u, v) => wp(sx, u, v, 1), 48, 12, pur, { flip: sx < 0 }); surf(k, (u, v) => wp(sx, u, v, -1), 48, 12, purD, { flip: sx > 0 });
    k.horn(Array.from({ length: 31 }, (_, i) => wp(sx, 0.05 + i / 30 * 0.95, 0, 0)), 0.07, 0.015, purD, { seg: 80, rs: 5 });
    k.horn(Array.from({ length: 31 }, (_, i) => wp(sx, 0.05 + i / 30 * 0.95, 1, 0)), 0.04, 0.012, edge, { seg: 80, rs: 4 });
    // рельефные жилы-рёбра по крылу
    for (let j = 0; j < 5; j++) k.horn(Array.from({ length: 12 }, (_, i) => { const s = 0.06 + i / 11 * (0.8 - j * 0.08), p = wp(sx, s, 0.15 + j * 0.16, 1); return [p[0], p[1] + 0.03, p[2]]; }), 0.045, 0.012, purD, { seg: 30, rs: 4 });
    for (let j = 0; j < 6; j++) { const s = 0.12 + j * 0.12; k.horn([wp(sx, s, 0.05, 1), wp(sx, s + 0.04, 0.5, 1), wp(sx, s + 0.02, 0.95, 1)].map(p => [p[0], p[1] + 0.025, p[2]]), 0.025, 0.01, purD, { seg: 10, rs: 3 }); }
    // v5b: клыки-косы растут из корня крыла и борта корпуса: перепонка-наплыв плавно сужается, передняя треть свободна
    const P0 = wp(sx, 0.3, 0.02, 0), PC = new THREE.CatmullRomCurve3([P0, [sx * 2.6, -0.02, -3.0], [sx * 2.2, -0.15, -5.6], [sx * 1.6, -0.32, -8.4], [sx * 1.15, -0.5, -10.9]].map(V3));
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const web = side => (u, v) => { const c = PC.getPointAt(u), vm = sm(0.3, 0.72, u), vv = vm + (1 - vm) * v, h = hullPt(S, Math.max(-9.0, c.z), sx * PI * 0.55, 0.96);
      const t = (0.2 * (1 - u) + 0.03) * Math.sin(PI * Math.min(1, vv * 0.5 + 0.5)) * (vv < 0.999 ? 1 : 0.6);
      return [h[0] + (c.x - h[0]) * vv, h[1] + (c.y - h[1]) * vv + side * t, c.z]; };
    surf(k, web(1), 40, 10, pur, { flip: sx < 0 }); surf(k, web(-1), 40, 10, purD, { flip: sx > 0 });
    blade(k, PC.getPoints(10).map(p => [p.x, p.y, p.z]), 0.26, 0.015, 0.45, pur, { seg: 40, rs: 10, pow: 0.8 });
    k.horn(PC.getPoints(14).map(p => [p.x + sx * 0.04, p.y + 0.08, p.z]).slice(0, 14), 0.03, 0.008, edge, { seg: 30, rs: 4 });
    // рельефные жилы перепонки — продолжают рёбра крыла на клык
    for (const f of [0.35, 0.65]) k.horn(Array.from({ length: 12 }, (_, i) => { const u = i / 11 * 0.75, p = web(1)(u, f); return [p[0], p[1] + 0.025, p[2]]; }), 0.03, 0.01, purD, { seg: 24, rs: 4 });
  });
  // корпус: длинный узкий гранёный
  hull(k, S, pur, { nu: 28, nv: 50 });
  hullLine(k, S, t => -9.9 + t * 15.3, () => 0, 0.06, purD, { s: 1.03, n: 40 });
  k.mirror(sx => { hullLine(k, S, t => -8.0 + t * 13, () => sx * 1.1, 0.05, purD, { s: 1.03, n: 30 }); hullLine(k, S, t => -7.0 + t * 11, () => sx * 1.9, 0.04, purD, { s: 1.03, n: 26 }); });
  for (let i = 0; i < 7; i++) { const z = -6.6 + i * 1.6; hullLine(k, S, () => z, t => -1.5 + t * 3.0, 0.03, purD, { s: 1.025, n: 12 }); }
  // ребристый фонарь сверху
  const C = [[-5.4, 0.02, 0.02, 0.02, 0.4, 2], [-4.4, 0.32, 0.25, 0.1, 0.55, 2], [-2.4, 0.5, 0.45, 0.1, 0.7, 2.2], [-0.4, 0.45, 0.4, 0.1, 0.72, 2.2], [0.8, 0.2, 0.15, 0.1, 0.65, 2]];
  hull(k, C, glass, { nu: 20, nv: 24 });
  for (let i = 0; i < 9; i++) { const z = -4.6 + i * 0.6; hullLine(k, C, () => z, t => -1.3 + t * 2.6, 0.035, purD, { s: 1.03, n: 10 }); }
  hullLine(k, C, t => -5.0 + t * 5.6, () => 0, 0.05, purD, { s: 1.04, n: 20 });
  k.mirror(sx => {
    // красные глаза и огни
    const e = hullPt(S, -6.4, sx * 1.2, 1.02); k.ball(0.15, red, { p: e, s: [1, 0.6, 1.6], ws: 10, hs: 8 }); k.glow(0xff3030, 1.2, e, 0.85);
    for (const z of [-3.4, -0.4]) { const p = hullPt(S, z, sx * 1.5, 1.03); k.box(0.06, 0.06, 0.5, red, { p }); k.glow(0xff3030, 0.7, p, 0.6); }
    k.engine([sx * 0.5, 0.05, 5.2], 0.3, 0xff3a3a);
  });
  // жало-хвост
  k.horn([[0, 0.05, 5.4], [0, 0.0, 7.2], [0, 0.2, 9.4]], 0.24, 0.02, purD, { rs: 6, seg: 20 });
};

// t1544u (вариант C): слоистая чешуя на зелёном слое под лепестками Iron Chrysalis — bump + emissiveMap (холст 512×256), слой непрозрачный и тусклее, рельеф читается
function t1544ScaleTex() {
  const W = 512, H = 256, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const b = mk(), e = mk(), gb = b.getContext('2d'), ge = e.getContext('2d');
  gb.fillStyle = '#808080'; gb.fillRect(0, 0, W, H); ge.fillStyle = '#b4b4b4'; ge.fillRect(0, 0, W, H);
  const rw = 32, rh = 28;
  for (let row = -1; row < H / rh + 1; row++) for (let col = -1; col < W / rw + 1; col++) { const cx = col * rw + (row % 2 ? rw / 2 : 0), cy = row * rh;
    for (const [g, inner, outer] of [[gb, '#e6e6e6', '#404040'], [ge, '#ffffff', '#5a5a5a']]) { const gr = g.createRadialGradient(cx, cy, 2, cx, cy, rw * 0.62); gr.addColorStop(0, inner); gr.addColorStop(0.8, inner); gr.addColorStop(1, outer);
      g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rw * 0.62, 0, Math.PI); g.closePath(); g.fill(); } }
  const tx = c => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1); t.anisotropy = 8; return t; };
  return { b: tx(b), e: tx(e) };
}
// t1544u: толстая кромка лепестка — полоса от бокового и концевого края внутрь к оси (у корня тоньше: зазоры там малы) (часть геометрии лепестка: дышит вместе с ним; группа материала 1)
function t1544Rim(pm, depth, rimMat) {
  const g = pm.geometry, P = g.attributes.position, UV = g.attributes.uv, Wt = g.attributes.petalW, nu = 16, NR = 15, cols = nu + 1;
  const loop = []; for (let iv = 0; iv < NR; iv++) loop.push(iv * cols); for (let iu = 1; iu <= nu; iu++) loop.push((NR - 1) * cols + iu); for (let iv = NR - 2; iv >= 0; iv--) loop.push(iv * cols + nu);
  const pos = Array.from(P.array), uv = Array.from(UV.array), ww = Array.from(Wt.array), idx = Array.from(g.index.array), base = P.count, n0 = idx.length;
  loop.forEach(vi => { const x = P.getX(vi), y = P.getY(vi), z = P.getZ(vi), l = Math.hypot(x, y) || 1; const dd = depth * Math.min(1, Math.max(0.3, (Wt.getX(vi) - 0.05) / 0.45)); pos.push(x - x / l * dd, y - y / l * dd, z); uv.push(UV.getX(vi), UV.getY(vi) + 0.02); ww.push(Wt.getX(vi)); });
  for (let k = 0; k < loop.length - 1; k++) { const a = loop[k], b = loop[k + 1], c = base + k, d = base + k + 1; idx.push(a, b, c, b, d, c); }
  const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ng.setAttribute('petalW', new THREE.Float32BufferAttribute(ww, 1));
  ng.setIndex(idx); ng.addGroup(0, n0, 0); ng.addGroup(n0, idx.length - n0, 1); ng.computeVertexNormals(); g.dispose(); pm.geometry = ng; pm.material = [pm.material, rimMat];
}
// 15 · Iron Chrysalis (легенда) — ржавый кованый кокон-семя: тупой купол-нос, толстая передняя треть, волнистый контур из налегающих пластин, мягкий зелёный свет в швах, слоистые лепестки кормы
SHIPS[15] = k => {
  const R = rng(1515), SX = 1.0, SY = 1.08, BELLY = 0.84, PI = Math.PI;
  const yS = y => y < 0 ? y * BELLY : y;   // яйцевидное сечение: спина выпуклая, брюхо приплюснуто
  const squash = m => { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, yS(p.getY(i))); m.geometry.computeVertexNormals(); return m; };
  const prof = [[0, -7.1], [1.3, -6.88], [2.2, -6.25], [2.8, -5.2], [3.15, -3.8], [3.3, -2.3], [3.25, -0.5], [3.05, 1.4], [2.7, 3.1], [2.25, 4.5], [1.8, 5.5]];
  const rAt = z => { if (z <= prof[0][1]) return 0; for (let i = 1; i < prof.length; i++) if (z <= prof[i][1]) { const [r0, z0] = prof[i - 1], [r1, z1] = prof[i]; return r0 + (r1 - r0) * (z - z0) / (z1 - z0); } return prof[prof.length - 1][0]; };
  const plateM = phys(0xb88468, { metalness: 0.45, roughness: 0.85, clearcoat: 0, map: ptex('rust', 1, 1, true), bumpMap: ptex('rust'), bumpScale: 6,
    emissive: 0x3a8a40, emissiveIntensity: 0.006, emissiveMap: ptex('cracks', 0.25, 0.25), side: THREE.DoubleSide });
  const plateD = phys(0x8a705c, { metalness: 0.55, roughness: 0.75, clearcoat: 0, map: ptex('rust', 1, 1, true), bumpMap: ptex('rust'), bumpScale: 5, side: THREE.DoubleSide });
  const core = std(0x0c3a14, { emissive: 0x3ce05a, emissiveIntensity: 0.22, metalness: 0.1, roughness: 0.8, side: THREE.DoubleSide });   // t1610: inner core was FrontSide — far wall culled through plate gaps
  const iron = std(0x3c3836, { metalness: 0.9, roughness: 0.55, map: ptex('rust', 2, 2, true), bumpMap: ptex('rust', 2, 2), bumpScale: 3 });
  const seamM = new THREE.MeshBasicMaterial({ color: 0x5ad86a, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false });
  const hazeM = new THREE.MeshBasicMaterial({ color: 0x2cc850, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false });
  // светящееся ядро под бронёй — видно в щелях между пластинами
  squash(k.lathe(prof.map(([r, z]) => [r * 0.9, z]), core, { seg: 48, sx: SX, sy: SY }));
  // пластина-чешуя: неровные края, «бочка» по длине (волнистый силуэт), выпуклость, поджатая передняя кромка, толстая задняя губа; tip — сужение в язык-лепесток
  const patch = (Rf, z0, z1, a0, a1, o, mat) => {
    const RR = o.rand || R, nu = 16, nv = 12, pos = [], uv = [], idx = [], ph = [RR() * TAU, RR() * TAU, RR() * TAU, RR() * TAU], uo = RR(), vo = RR();
    const wob = (v, s) => (0.5 + 0.5 * Math.sin(v * 7.3 + ph[s]) * Math.sin(v * 3.1 + ph[s + 2])) * o.jit;
    const rows = nv + 2, tip = o.tip || 0, barrel = o.barrel || 0;
    for (let iv = 0; iv <= rows; iv++) {
      const lip = iv > nv, v = Math.min(1, iv / nv), z = lip ? z1 + (iv - nv) * 0.05 : z0 + (z1 - z0) * v;
      let aL = a0 + o.gap + wob(v, 0), aR = a1 - o.gap - wob(v, 1); const nar = tip * Math.pow(v, 2.2) * (aR - aL) * 0.5; aL += nar; aR -= nar;
      const rz = Rf(z), w = (aR - aL) * rz;
      for (let iu = 0; iu <= nu; iu++) {
        const u = iu / nu, a = aL + (aR - aL) * u, dE = Math.min(u, 1 - u) * w, dipU = Math.max(0, 1 - dE / 0.16);
        let f = 1 + o.lift0 + o.liftV * v + barrel * Math.sin(PI * Math.min(1, v * 1.08)) + o.bulge * Math.sin(PI * u) * Math.sin(PI * Math.min(1, v * 1.2)) + (RR() - 0.5) * 0.014;
        f -= dipU * dipU * 0.045 + Math.max(0, 1 - v * (z1 - z0) / 0.35) * 0.07;
        if (lip) f = o.lipD ? (iv === nv + 1 ? f - o.lipD * 0.45 : f - o.lipD) : iv === nv + 1 ? f - 0.04 : 0.94 + o.lift0 * 0.5;   // t1532: у лепестков кормы — мелкая губа (без глубокой плиты внутрь)
        const rr = rz * f; pos.push(rr * SX * Math.sin(a), yS(-rr * SY * Math.cos(a)), z);
        uv.push(uo + u * w / 4.5, vo + v * (z1 - z0) / 4.5);
      } }
    for (let iv = 0; iv < rows; iv++) for (let iu = 0; iu < nu; iu++) { const a = iv * (nu + 1) + iu, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return k.add(g, mat);
  };
  const arc = (r, z, a0, a1, n = 18) => arcPts(r, SX, SY, z, a0, a1, n).map(([x, y, zz]) => [x, yS(y), zz]);
  // мягкий шов: тонкая яркая нить + широкий полупрозрачный ореол (additive)
  const seam = (r, z, a0, a1) => { const p = arc(r, z, a0, a1, Math.max(6, Math.round((a1 - a0) * 6)));
    k.horn(p, 0.028, 0.028, seamM, { rs: 5, seg: p.length * 2 }); k.horn(p, 0.11, 0.11, hazeM, { rs: 6, seg: p.length * 2 }); };
  // ряды черепицы от купола-носа к корме: у носа — концентрические колпаки, дальше — сегменты; часть стыков с зазором (там светится ядро)
  const Z = [-7.1, -6.3, -5.5, -4.6, -3.7, -2.75, -1.8, -0.85, 0.1, 1.05, 2.0, 2.9, 3.7, 4.4];
  for (let i = 0; i < Z.length - 1; i++) {
    const n = i === 0 ? 1 : i === 1 ? 4 : 7 + (R() * 3 | 0), off = R() * TAU, bounds = [], open = i > 0 && i % 3 === 1;
    for (let j = 0; j <= n; j++) bounds.push(off + (j + (j % n ? (R() - 0.5) * 0.55 : 0)) / n * TAU);
    const lift = 0.03 + R() * 0.03 + (i >= 2 && i <= 4 ? 0.02 : 0);
    for (let j = 0; j < n; j++) patch(rAt, open ? Z[i] + 0.1 : Z[i] - 0.32 - (i ? R() * 0.2 : 0), Z[i + 1] + 0.02 + (i < Z.length - 2 ? (R() - 0.5) * 0.4 : 0), bounds[j], bounds[j + 1],
      { gap: 0.004 + R() * 0.005, jit: 0.006 + R() * 0.014, lift0: lift, liftV: 0.04 + i * 0.004, bulge: 0.02 + R() * 0.02, barrel: 0.035 + R() * 0.02 }, (i * 3 + j) % 4 === 1 ? plateD : plateM);
    if (open) { const a = R() * TAU; seam(rAt(Z[i]) * 0.985, Z[i] + 0.04, a, a + PI * (0.7 + R() * 0.6)); seam(rAt(Z[i]) * 0.985, Z[i] + 0.04, a + PI * 1.4, a + PI * 1.9); }
  }
  // длинный продольный шов по борту (как на эскизе): зелёная нить вдоль фланга
  k.mirror(sx => { const p = []; for (let z = -4.8; z <= 3.6; z += 0.4) { const r = rAt(z) * 1.045, a = sx * (PI * 0.62 + 0.05 * Math.sin(z * 1.3)); p.push([r * SX * Math.sin(a), yS(-r * SY * Math.cos(a)), z]); }
    k.horn(p, 0.022, 0.022, seamM, { rs: 4, seg: 60 }); k.horn(p, 0.09, 0.09, hazeM, { rs: 6, seg: 60 }); });
  // t1544u (вариант C): зелёный слой под лепестками кормы — свой непрозрачный материал с чешуёй (такт импульса прежний), у лепестков толстая ржавая кромка
  const coreS = (() => { const tx = t1544ScaleTex(); return std(0x0f4a1c, { emissive: 0x3ce05a, emissiveIntensity: 0.1, emissiveMap: tx.e, bumpMap: tx.b, bumpScale: 7, metalness: 0.25, roughness: 0.5, side: THREE.DoubleSide }); })(), RIM_D = 0.055, CORE_IN = [0.02, 0.035, 0.02];   // CORE_IN: конусы света опущены под толстую кромку (по слоям); t1610: DoubleSide
  // корма: три слоя язычковых лепестков, раскрытых наружу, со светом между ними
  // t1532u: слои вложены без пересечений (проверено по реальным вершинам на всём периоде дыхания): внутренний слой короче (до z 6.62, не доходит до шлака/гильзы сопла),
  //   в слоях 2–3 у боковых гондол — прорези (лепестки обходят гондолы и пилоны), ядро-свет каждого слоя лежит между своим слоем и следующим, губа лепестка мелкая.
  //   Лепестки строятся на своём генераторе RP; R() прокручивается на прежнее число вызовов — остальной корпус (ореолы, детали) прежний.
  { const RP = rng(15532), AG = Math.atan2(1.35 / SX, 0.4 / (SY * BELLY));   // угол гондолы в параметре лепестка
    const cut = (n, a0, a1) => { const out = []; for (let j = 0; j < n; j++) out.push([a0 + (a1 - a0) * j / n, a0 + (a1 - a0) * (j + 1) / n]); return out; };
    const slots = (h, nb, nt) => [...cut(nb, -AG + h, AG - h), ...cut(nt, AG + h, TAU - AG - h)];   // низ между гондолами + верх
    const layers = [
      { za: 4.2, zb: 6.1, r0: 2.35, sl: 0.22, liftV: 0.14, iv: cut(7, 0.21, 0.21 + TAU), core: [[2.15, 4.45], [2.17, 5.5], [2.12, 6.0]] },
      { za: 4.9, zb: 6.75, r0: 1.9, sl: 0.3, liftV: 0.11, iv: slots(0.36, 2, 4), core: [[1.72, 5.15], [1.7, 5.9], [1.55, 6.3], [1.45, 6.55]] },
      { za: 5.6, zb: 6.62, prof: [[5.6, 1.5], [5.9, 1.42], [6.3, 1.2], [6.62, 1.06]], liftV: 0.08, iv: slots(0.42, 2, 3), core: [[1.33, 6.0], [1.2, 6.3], [1.1, 6.55]] }   // внутренний: профиль вдоль переборки
    ];
    const lin = pr => z => { if (z <= pr[0][0]) return pr[0][1]; for (let i = 1; i < pr.length; i++) if (z <= pr[i][0]) { const [z0, r0] = pr[i - 1], [z1, r1] = pr[i]; return r0 + (r1 - r0) * (z - z0) / (z1 - z0); } return pr[pr.length - 1][1]; };
    layers.forEach(({ za, zb, r0, sl, prof: pr, liftV, iv, core: cp }, L) => { const Rf = pr ? lin(pr) : z => r0 - (z - za) * sl;
      iv.forEach(([a0, a1], j) => {
        const pm = patch(Rf, za, zb, a0 + 0.02, a1 - 0.02, { gap: 0.03, jit: 0.04, lift0: 0.04, liftV, bulge: 0.05, barrel: 0.04, tip: 0.55, lipD: 0.06, rand: RP }, (L + j) % 3 ? plateM : plateD);
        const Pw = pm.geometry.attributes.position, ww = [], span = Math.max(1e-4, zb - za);
        for (let i = 0; i < Pw.count; i++) ww.push(Math.max(0, Math.min(1, (Pw.getZ(i) - za) / span)));
        pm.geometry.setAttribute('petalW', new THREE.Float32BufferAttribute(ww, 1));
        pm.userData.chrysalisPetal = { layer: L, index: j, phase: (a0 + a1) * 0.5 + L * 0.45 };
        t1544Rim(pm, RIM_D, plateD);
        const a = (a0 + a1) / 2, r = Rf((za + zb) / 2) * 0.95; k.glow(0x66ff70, 0.9, [r * Math.sin(a), yS(-r * Math.cos(a)), (za + zb) / 2 + 0.4], 0.35); });
      squash(k.lathe(cp.map(([r, z]) => [r - CORE_IN[L], z]), coreS, { seg: 32, sx: SX, sy: SY }));
        { // t1610: cap open ends of the scale shells so plate-gap rims do not show stars
          const z0 = cp[0][1], r0 = Math.max(0.02, cp[0][0] - CORE_IN[L]);
          const z1 = cp[cp.length - 1][1], r1 = Math.max(0.02, cp[cp.length - 1][0] - CORE_IN[L]);
          const cap = (z, rr) => { const m = squash(k.lathe([[0, z], [rr, z], [rr, z + 0.012]], coreS, { seg: 32, sx: SX, sy: SY })); m.userData.cap = true; m.userData.t1610cap = true; return m; };
          cap(z0, r0); cap(z1, r1);
        }
      });
    for (let i = 0; i < 3 + 18 * 261; i++) R(); }   // прежний расход R(): 3 смещения слоёв + 18 лепестков × 261
  // t1324: глухая кормовая переборка — раньше корма была открытой трубой (ядро и пластины без дна), в погоне сквозь центр было видно нутро корпуса.
  // Кованый купол из того же ржавого железа (двусторонний) сидит под лепестками третьего слоя и закрывает торец ядра (r 1.62 на z 5.5) до оси.
  const ironDS = std(0x3c3836, { metalness: 0.9, roughness: 0.55, map: ptex('rust', 2, 2, true), bumpMap: ptex('rust', 2, 2), bumpScale: 3, side: THREE.DoubleSide });
  const bulk = squash(k.lathe([[1.66, 5.3], [1.5, 5.6], [1.24, 6.05], [1.06, 6.5], [0.86, 6.9], [0.62, 7.14], [0.3, 7.24], [0, 7.26]], ironDS, { seg: 40, sx: SX, sy: SY }));
  bulk.userData.sternBulkhead = true;
  // t1324: центральное сопло — гильза закрыта фланцем до раструба (кольцевой щели в корпус больше нет), стык с переборкой — кованое кольцо
  const sleeve = k.lathe([[0.7, 6.75], [0.9, 7.3], [0.82, 7.6], [0.6, 7.6]], ironDS, { seg: 24 }); sleeve.userData.nozzleMount = true;
  k.ring(0.84, 0.07, ironDS, { p: [0, 0, 7.1], ts: 28 }).userData.nozzleMount = true;
  k.engine([0, 0, 7.6], 0.62, 0x7dff6a, ironDS);
  // t1324: боковые сопла — в гондолах, утопленных под лепестки второго слоя, и на пилонах к переборке (раньше висели в воздухе среди лепестков)
  k.mirror(sx => { const ex = sx * 1.35, ey = -0.4;
    k.lathe([[0.12, 5.45], [0.3, 5.8], [0.36, 6.25], [0.33, 6.65], [0.3, 6.8]], ironDS, { p: [ex, ey, 0], seg: 20 }).userData.nozzleMount = true;
    k.ring(0.3, 0.045, ironDS, { p: [ex, ey, 6.8], ts: 20 }).userData.nozzleMount = true;
    k.horn([[sx * 0.55, -0.22, 6.0], [sx * 0.95, -0.34, 6.15], [ex, ey, 6.3]], 0.24, 0.17, ironDS, { rs: 10, seg: 10 }).userData.nozzleMount = true;
    k.engine([ex, ey, 7.0], 0.32, 0x9fe870, ironDS); });
  // утопленные стволы «железных снарядов» под брюхом + клёпаные бандажи
  k.mirror(sx => { const g = k.group([sx * 1.35, -2.75, -3.2], [0.05, 0, 0]);
    g.cyl(0.32, 0.4, 3.2, iron, { p: [0, 0, 0], r: [PI / 2, 0, 0], seg: 20 }); g.ring(0.36, 0.07, iron, { p: [0, 0, -1.55], ts: 20 });
    g.cyl(0.22, 0.22, 0.1, core, { p: [0, 0, -1.6], r: [PI / 2, 0, 0], seg: 16 }); g.glow(0x8dff70, 0.8, [0, 0, -1.7], 0.4); });
  // слабые зелёные ореолы в швах — «свет сочится» наружу
  for (let i = 0; i < 12; i++) { const z = -5 + R() * 9.5, a = R() * TAU, rr = rAt(z) * 1.04; k.glow(0x55e070, 0.8 + R() * 0.6, [rr * SX * Math.sin(a), yS(-rr * SY * Math.cos(a)), z], 0.1); }
  // ---- t1344/t1349: кованая детализация по выбору капитана (клёпки и скобы, обруч на носу, шлак и жар у сопел, шипы-корни, кованый киль) ----
  // Всё строится ПОСЛЕ основного кода и на своём генераторе Q: R() не вызывается, поэтому пластины, швы, ореолы и стволы — прежние, зелёный свет не тронут.
  // Посадка — лучом на реальную поверхность пластин; габарит (хитбокс #15) не выходит за прежний: |x| ≤ 3.68, −3.42 ≤ y ≤ 4.05.
  { const Q = rng(15349), XM = 3.68, YM = -3.42, YT = 4.05, Vz = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    k.root.updateMatrixWorld(true);
    const shell = []; k.root.traverse(m => { if (m.isMesh && (m.material === plateM || m.material === plateD)) shell.push(m); });
    const rc = new THREE.Raycaster();
    const surf15 = (z, a) => { const o = Vz(8 * SX * Math.sin(a), yS(-8 * SY * Math.cos(a)), z); rc.set(o, Vz(0, 0, z).sub(o).normalize());
      const h = rc.intersectObjects(shell, false)[0]; if (!h) return null; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (n.dot(Vz(h.point.x, h.point.y, 0)) < 0) n.negate(); return { p: h.point, n }; };
    const frame = (h, along = Vz(0, 0, 1)) => { const N = h.n.clone().normalize(), A = along.clone().addScaledVector(N, -along.dot(N)).normalize(), E = Vz().crossVectors(N, A); return new THREE.Matrix4().makeBasis(E, N, A); };
    const fitX = (p, r) => Math.abs(p.x) + r <= XM && p.y - r >= YM && p.y + r <= YT;
    const forged = std(0x4a3e36, { metalness: 0.9, roughness: 0.5, map: ptex('rust', 1, 1, true), bumpMap: ptex('rust', 1, 1), bumpScale: 2.5 });
    const rivet = (p, n, r = 0.055) => { if (!fitX(p, r)) return; k.ball(r, forged, { p: p.clone().addScaledVector(n, 0.012).toArray(), s: [1, 1, 1], ws: 7, hs: 5 }); };
    // 1 · клёпки рядами у кромок пластин и кованые скобы через стыки (только закрытые стыки — над открытыми зелёными швами скоб нет)
    for (let i = 2; i <= 11; i++) { const open = i % 3 === 1, off = Q() * TAU, n = 7;
      for (let j = 0; j < n; j++) { const a = off + (j + (Q() - 0.5) * 0.3) / n * TAU;
        if (!open && j % 2 === 0) { const h = surf15(Z[i], a); if (!h || !fitX(h.p, 0.2)) continue;
          const m = k.box(0.17, 0.06, 0.62, forged); m.quaternion.setFromRotationMatrix(frame(h)); m.position.copy(h.p).addScaledVector(h.n, 0.045);
          for (const dz of [-0.2, 0.2]) { const q = surf15(Z[i] + dz, a); if (q) rivet(q.p.clone().addScaledVector(q.n, 0.05), q.n, 0.045); } }
        else for (let t = -1; t <= 1; t++) { const h = surf15(Z[i] + (open ? 0.42 : 0.24), a + t * 0.06); if (h) rivet(h.p, h.n); } } }
    // 2 · кованый обруч на носу: лента по реальному сечению купола + клёпки
    { const z = -6.12, pts = []; let rf = 0;
      for (let j = 0; j < 36; j++) { const a = j / 36 * TAU, h = surf15(z, a); if (h) rf = Math.max(rf, Math.hypot(h.p.x / SX, (h.p.y < 0 ? h.p.y / BELLY : h.p.y) / SY) / Math.max(1e-3, rAt(z))); }
      const rr = rAt(z) * rf + 0.02; for (let j = 0; j <= 48; j++) { const a = j / 48 * TAU; pts.push([rr * SX * Math.sin(a), yS(-rr * SY * Math.cos(a)), z]); }
      k.horn(pts, 0.15, 0.15, forged, { rs: 6, seg: 96 }); k.horn(pts.map(([x, y]) => [x * 1.02, y * 1.02, z - 0.15]), 0.04, 0.04, forged, { rs: 5, seg: 96 }); k.horn(pts.map(([x, y]) => [x * 1.02, y * 1.02, z + 0.15]), 0.04, 0.04, forged, { rs: 5, seg: 96 });
      for (let j = 0; j < 10; j++) { const a = (j + 0.5) / 10 * TAU, f = 1.03; rivet(Vz(rr * f * SX * Math.sin(a), yS(-rr * f * SY * Math.cos(a)), z), Vz(Math.sin(a), -Math.cos(a), 0), 0.06); }
      // t1357u: бегущий кузнечный огонь по переднему краю обруча — тонкая янтарная жила по внутренней кромке, по ней бегут два пульсирующих «раскалённых» сгустка.
      //   Аддитив, без записи глубины; лежит в габарите обруча (не выходит за кромку). Анимация — updateNftShipFx (kind 'chrysalis-ring'); зелёные швы не тронуты.
      { const rq = rr * 0.975, zq = z - 0.168, P = []; for (let j = 0; j < 64; j++) { const a = j / 64 * TAU; P.push(Vz(rq * SX * Math.sin(a), yS(-rq * SY * Math.cos(a)), zq)); }
        const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, true), 256, 0.034, 6, true), n = tg.attributes.position.count;
        tg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        const hm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        const m = k.add(tg, hm); m.userData.cap = true; m.userData.fxOnly = true; m.userData.hoopLight = true; m.renderOrder = 2;
        k.rec.fx = { kind: 'chrysalis-ring', mesh: m, segs: 256, ring: 7, t: 0 }; hoopLight(k.rec.fx, 0); 
      // t1357s5990: нутро обруча — все шесть пунктов капитана одной композицией: тёмная линза в центре завитка поверх утопленной шахты с тусклым ядром,
      //   кованые спицы от обруча к линзе, малый внутренний обруч, секторные плиты между спицами, клёпки по внутренней кромке обруча.
      //   Зелёная щель купола (стык единственной носовой пластины) не закрыта: спицы стоят симметрично от неё, у плит/обруча/клёпок в её створе — зазор.
      //   Свой генератор (rng 15357), Q()/R() не вызываются; всё внутри обруча и не впереди прежнего носа (габарит/хитбокс прежние); cap — вне addDetail.
      { const n0 = k.root.children.length, W = rng(15357), ironF = std(0x3a302a, { metalness: 0.9, roughness: 0.5, map: ptex('rust', 1, 1, true), bumpMap: ptex('rust', 1, 1), bumpScale: 2.5, side: THREE.DoubleSide });
        const dome = shell.filter(m => { const b = (m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox)); return b.min.z < -6.9; });
        const nose = dome[0], np = nose.geometry.attributes.position, sl = []; for (let iv = 3; iv <= 10; iv++) { const i = iv * 17; const x = np.getX(i), y = np.getY(i); sl.push(Math.atan2(x / SX, -(y < 0 ? y / BELLY : y) / SY)); }
        const slit = Math.atan2(sl.reduce((a, v) => a + Math.sin(v), 0), sl.reduce((a, v) => a + Math.cos(v), 0));   // угол зелёной щели (кромка носовой пластины)
        const dA = a => { const d = ((a - slit) % TAU + TAU) % TAU; return Math.min(d, TAU - d); };
        let zMin = Infinity; { const bb = new THREE.Box3(); k.root.traverse(o => { if (o.isMesh) bb.expandByObject(o); }); zMin = bb.min.z; }
        const rin = rr - 0.16, dc = new THREE.Raycaster();
        const dh = (rho, a) => { const x = rho * rin * SX * Math.sin(a), y = yS(-rho * rin * SY * Math.cos(a)); dc.set(Vz(x, y, -20), Vz(0, 0, 1)); const h = dc.intersectObjects(dome, false)[0];
          if (!h) return null; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.z > 0) n.negate(); return { p: h.point, n }; };
        const on = (rho, a, off) => { const h = dh(rho, a); return h ? h.p.clone().addScaledVector(h.n, off) : null; };
        // 1+5 · линза и шахта: кованый бандаж по краю, тёмная шахта вглубь купола, на дне тусклое ядро, сверху тёмное стекло заподлицо
        const c0 = dh(0.001, 0), RL = 0.36; let zc = c0 ? c0.p.z : -7.1; zc += Math.max(0, zMin + 0.005 - (zc - 0.275));   // не впереди прежнего носа
        k.ring(RL + 0.04, 0.07, ironF, { p: [0, 0, zc - 0.2], ts: 32 });                                                                  // кованый бандаж-устье
        k.cyl(RL + 0.02, RL + 0.06, 0.26, ironF, { p: [0, 0, zc - 0.07], r: [PI / 2, 0, 0], seg: 28 });                                     // гильза шахты, сидит в куполе
        k.cyl(RL - 0.01, RL - 0.01, 0.24, std(0x0c0b0a, { metalness: 0.6, roughness: 0.7, side: THREE.DoubleSide }), { p: [0, 0, zc - 0.08], r: [PI / 2, 0, 0], seg: 28, open: true });   // тёмная шахта
        k.add(new THREE.CircleGeometry(RL - 0.01, 28), std(0x0b2a12, { emissive: 0x3ce05a, emissiveIntensity: 0.18, metalness: 0.2, roughness: 0.8, side: THREE.DoubleSide }), [0, 0, zc + 0.035], [PI, 0, 0]).userData.dimCore = true;   // тусклое ядро на дне
        k.add(new THREE.CircleGeometry(RL * 0.55, 20), new THREE.MeshBasicMaterial({ color: 0x1a5a26, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }), [0, 0, zc + 0.03], [PI, 0, 0]).userData.greenPulse = true;
        k.ball(RL * 0.98, phys(0x07090c, { metalness: 0.2, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.72, emissive: 0x061008, emissiveIntensity: 0.3 }), { p: [0, 0, zc - 0.19], s: [1, 1, 0.22], ws: 28, hs: 12 }).userData.noseLens = true;   // тёмная линза в устье
        // 2 · спицы: шесть, щель ровно посередине между двумя соседними
        const NS = 6, sp = []; for (let j = 0; j < NS; j++) sp.push(slit + (j + 0.5) / NS * TAU);
        for (const a of sp) { const pts = []; for (let t = 0; t <= 10; t++) { const q = on(0.2 + t / 10 * 0.76, a, 0.05); if (q) pts.push(q.toArray()); }
          if (pts.length > 3) k.horn(pts, 0.085, 0.06, ironF, { rs: 4, seg: 24 });
          const q = on(0.62, a, 0.1); if (q) k.ball(0.075, forged, { p: q.toArray(), ws: 7, hs: 5 }); }
        // 3 · малый внутренний обруч (ρ 0.62) с зазором в створе щели
        { const G = 0.16, pts = []; for (let t = 0; t <= 72; t++) { const a = slit + G + t / 72 * (TAU - 2 * G), q = on(0.62, a, 0.06); if (q) pts.push(q.toArray()); } k.horn(pts, 0.07, 0.07, forged, { rs: 6, seg: 144 }); }
        // 4 · секторные плиты между спицами (кольцо ρ 0.66…0.9), в секторе со щелью — две половины с зазором
        const plate = (r0, r1, a0, a1) => { const nu = 10, nv = 4, pos = [], idx = [], uv = [];
          for (let iv = 0; iv <= nv; iv++) for (let iu = 0; iu <= nu; iu++) { const rho = r0 + (r1 - r0) * iv / nv, a = a0 + (a1 - a0) * iu / nu, q = on(rho, a, 0.035 + 0.012 * Math.sin(Math.PI * iu / nu) * Math.sin(Math.PI * iv / nv)) || Vz(0, 0, zc); pos.push(q.x, q.y, q.z); uv.push(iu / nu, iv / nv); }
          for (let iv = 0; iv < nv; iv++) for (let iu = 0; iu < nu; iu++) { const a = iv * (nu + 1) + iu, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return k.add(g, ironF); };
        for (let j = 0; j < NS; j++) { const a0 = sp[j] + 0.1, a1 = sp[(j + 1) % NS] + (j === NS - 1 ? TAU : 0) - 0.1;
          const mid = (a0 + a1) / 2; if (dA(mid) < 0.3) { plate(0.68, 0.9, a0, slit - 0.13 + (slit < a0 ? TAU : 0)); plate(0.68, 0.9, slit + 0.13 + (slit < a0 ? TAU : 0), a1); } else plate(0.68, 0.9, a0, a1); }
        // 6 · клёпки по внутренней кромке обруча (кроме створа щели)
        for (let j = 0; j < 28; j++) { const a = (j + 0.5) / 28 * TAU + W() * 0.02; if (dA(a) < 0.14) continue; const q = on(0.965, a, 0.025); if (q) rivet(q, Vz(0, 0, -1), 0.05); }
        for (const o of k.root.children.slice(n0)) if (o.isMesh) o.userData.cap = true; } } }
    // 3 · шлак и цвета побежалости у сопел: соломенно-синий отпуск на гильзе и гондолах, тёмные натёки-окалина у срезов
    const temper = std(0x5a4a6e, { metalness: 0.95, roughness: 0.38, emissive: 0x2a0c04, emissiveIntensity: 0.6, map: ptex('rust', 2, 1, true), side: THREE.DoubleSide });
    const straw = std(0x8a6a3a, { metalness: 0.95, roughness: 0.42, emissive: 0x401a06, emissiveIntensity: 0.5, side: THREE.DoubleSide });
    const slag = phys(0x1c1714, { metalness: 0.3, roughness: 0.35, clearcoat: 0.7, flatShading: true, emissive: 0x5a1a04, emissiveIntensity: 0.35 });
    k.lathe([[0.86, 7.15], [0.915, 7.3], [0.905, 7.42]], straw, { seg: 24 }); k.lathe([[0.905, 7.42], [0.875, 7.52], [0.84, 7.6]], temper, { seg: 24 });
    const lump = (p, r) => { const g = new THREE.IcosahedronGeometry(r, 1), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const f = 0.7 + Q() * 0.5; q.setXYZ(i, q.getX(i) * f, q.getY(i) * f * 0.7, q.getZ(i) * f * 1.3); } g.computeVertexNormals(); return k.add(g, slag, p); };
    for (let j = 0; j < 9; j++) { const a = j / 9 * TAU + Q() * 0.4, z = 7.0 + Q() * 0.35, r = 0.86 + (z - 6.75) * 0.25; lump([r * Math.sin(a), r * Math.cos(a), z], 0.07 + Q() * 0.06); }
    k.mirror(sx => { const ex = sx * 1.35, ey = -0.4;
      k.lathe([[0.355, 6.3], [0.345, 6.55], [0.315, 6.78]], temper, { p: [ex, ey, 0], seg: 20 });
      for (let j = 0; j < 5; j++) { const a = j / 5 * TAU + Q(); lump([ex + 0.33 * Math.sin(a), ey + 0.33 * Math.cos(a), 6.55 + Q() * 0.2], 0.05 + Q() * 0.04); } });
    // 4 · короткие шипы-корни по бокам: редкие, гнутые назад, с отростком (семя/кокон, не когти)
    k.mirror(sx => { for (const [z, da] of [[-4.9, 0.08], [-2.2, -0.1], [0.7, 0.06], [3.0, -0.05]]) { const a = sx * (PI * 0.47 + da), h = surf15(z, a); if (!h) continue;
      const base = h.p.clone().addScaledVector(h.n, -0.08), out = h.n.clone().setZ(0).normalize(), len = 0.75 + Q() * 0.2;
      const pts = [base, h.p.clone().addScaledVector(out, 0.12).add(Vz(0, -0.04, 0.18)), h.p.clone().addScaledVector(out, 0.2).add(Vz(0, -0.14, len * 0.6)), h.p.clone().addScaledVector(out, 0.17).add(Vz(0, -0.26, len))];
      for (const q of pts) { const lim = XM - 0.18; if (Math.abs(q.x) > lim) q.x = Math.sign(q.x) * lim; }
      k.horn(pts.map(v => v.toArray()), 0.16, 0.02, forged, { rs: 7, seg: 14, pow: 0.8 });
      const m = pts[1].clone().lerp(pts[2], 0.4); k.horn([m.toArray(), m.clone().addScaledVector(out, 0.06).add(Vz(0, 0.12, 0.28)).toArray()], 0.045, 0.01, forged, { rs: 5, seg: 6 }); } });
    // 5 · кованый киль по брюху между стволами снарядов (x = 0; стволы на x ±1.35 не закрыты): гребень в корпусе, нижняя кромка не ниже прежнего габарита, бандажи с клёпками
    { const top = [], bot = []; for (let z = -5.6; z <= 3.61; z += 0.46) { const h = surf15(z, 0); if (!h) continue; const y = h.p.y;
        top.push([y + 0.45, z]); bot.push([Math.max(y - 0.24 * Math.sin(PI * Math.min(1, (z + 5.6) / 9.2) ** 0.7), YM + 0.015), z]); }
      const pts = [...top, ...bot.reverse()]; k.fin(pts, 0.16, forged, { bevel: 0.03 });
      for (let i = 1; i < bot.length - 1; i += 3) { const [y, z] = bot[i], yt = top[top.length - 1 - i][0];
        k.box(0.3, Math.max(0.05, yt - y - 0.3), 0.12, forged, { p: [0, (y + yt - 0.3) / 2, z] }); rivet(Vz(0.16, y + 0.1, z), Vz(1, 0, 0), 0.04); rivet(Vz(-0.16, y + 0.1, z), Vz(-1, 0, 0), 0.04); } } }
  // t1371u: собрать все зелёные поверхности (швы, ядро, трещины пластин, ореолы, тусклое ядро/дымка носа) в один импульс. Сопла и янтарный обруч не входят.
  { const fx = k.rec.fx || (k.rec.fx = { kind: 'chrysalis-ring', t: 0 });
    const green = [], GLOW = new Set([0x66ff70, 0x8dff70, 0x55e070]), clones = new Map();
    const GLH = new Map([[0x66ff70, [1.5, 2.85]], [0x8dff70, [1.2, 2.45]], [0x55e070, [2.5, 8]]]);   // t1380 C: lo/hi ореолов по цвету (стволы 0x8dff70 упираются в opacity 1)
    const add = (mat, prop, base, lo, hi) => { if (mat && !green.some(g => g.mat === mat)) green.push({ mat, prop, base, lo, hi }); };
    add(core, 'emissiveIntensity', 0.22, 1.8, 5);   // t1380 C: ярче
    add(coreS, 'emissiveIntensity', 0.1, 1.8, 5);   // t1544u: зелёный слой кормы — тот же такт
    add(plateM, 'emissiveIntensity', 0.15, 1, 4);   // t1380 C: трещины пластин видны (база была 0.006)
    add(seamM, 'opacity', 0.26, 1.7, 3.8);
    add(hazeM, 'opacity', 0.06, 2, 6);
    k.root.traverse(o => { const m = o.material; if (!m) return;
      if (o.userData && o.userData.dimCore) { add(m, 'emissiveIntensity', m.emissiveIntensity, 1.8, 5); return; }
      if (o.userData && o.userData.greenPulse) { add(m, 'opacity', m.opacity, 1.2, 1.95); return; }
      if (o.isSprite && !o.userData.engineFx && m.color && GLOW.has(m.color.getHex())) {
        if (!clones.has(m)) { const c = m.clone(), [lo, hi] = GLH.get(m.color.getHex()); clones.set(m, c); add(c, 'opacity', c.opacity, lo, hi); } o.material = clones.get(m); } });
    fx.green = green; chrysalisGreenPulse(fx, 0); }
  // t1379u: дуговой изгиб хребта как на карточке NFT (кешью/кокон): спина выпуклая, нос и корма опущены, нос ниже кормы.
  //   Всё выше построено в прямой оси Z (лучи деталей, швы, обруч, переборка); здесь каждая вершина переносится на дугу радиуса BEND_R в плоскости YZ.
  //   Ноль касательной — Z0 (спина там горизонтальна); на отрезке [ZA, ZB] — дуга, за его концами — жёсткое продолжение по касательной (нос-купол, кормовой узел).
  //   Нормали поворачиваются на тот же угол. Сопла (всё с userData.nozzle) не гнутся, а переносятся в кормовую группу с жёстким поворотом конца дуги:
  //   их ось +Z (факел, rec.nozzles/rec.engines) идёт по новой касательной кормы. R()/Q()/W() не вызываются — пластины прежние.
  { const BEND_R = 12.9, Z0 = 0.4, ZA = -7.1, ZB = 5.3, root = k.root;
    const spine = z => { const zc = Math.min(ZB, Math.max(ZA, z)), f = (zc - Z0) / BEND_R; return { zc, c: Math.cos(f), s: Math.sin(f), py: -BEND_R * (1 - Math.cos(f)), pz: Z0 + BEND_R * Math.sin(f) }; };
    const bend = v => { const b = spine(v.z), y = v.y, dz = v.z - b.zc; v.set(v.x, b.py + y * b.c - dz * b.s, b.pz + y * b.s + dz * b.c); return b; };
    root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), done = new Set();
    const nozzleObjs = [], meshes = [], sprites = []; root.traverse(o => { if (o === root) return; if (o.userData.nozzle !== undefined && o.parent === root) nozzleObjs.push(o); else if (o.isSprite) sprites.push(o); else if (o.isMesh) meshes.push(o); });
    const inNozzle = o => { for (let p = o; p && p !== root; p = p.parent) if (p.userData.nozzle !== undefined) return true; return false; };
    for (const m of meshes) { if (inNozzle(m)) continue; M.multiplyMatrices(inv, m.matrixWorld); let g = m.geometry; if (done.has(g)) g = m.geometry = g.clone(); done.add(g);
      g.applyMatrix4(M); const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const b = bend(v); P.setXYZ(i, v.x, v.y, v.z);
        if (N) { n.fromBufferAttribute(N, i); N.setXYZ(i, n.x, n.y * b.c - n.z * b.s, n.y * b.s + n.z * b.c); } }
      P.needsUpdate = true; if (N) N.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
      m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); if (m.parent !== root) root.add(m); }
    for (const sp of sprites) { if (inNozzle(sp)) continue; v.setFromMatrixPosition(M.multiplyMatrices(inv, sp.matrixWorld)); bend(v); sp.position.copy(v); if (sp.parent !== root) root.add(sp); }
    for (const o of root.children.slice()) if (o.isGroup && !o.children.length) root.remove(o);
    // кормовой узел сопел: жёсткий поворот конца дуги (rotation.x = угол касательной в ZB)
    const e = spine(ZB), stern = new THREE.Group(); stern.name = 'chrysalis-stern'; stern.rotation.x = Math.atan2(e.s, e.c); stern.position.set(0, e.py + ZB * e.s, e.pz - ZB * e.c); root.add(stern);
    for (const o of nozzleObjs) stern.add(o);
    for (const r of k.rec.nozzles) if (r.obj === root) r.obj = stern;
    for (const r of k.rec.engines) if (r.obj === root) r.obj = stern;
    root.updateMatrixWorld(true);
    const fxPetal = k.rec.fx || (k.rec.fx = { kind: 'chrysalis-ring', t: 0 });
    chrysalisPetalInit(root, fxPetal); }
};
// 16 · Plasma Arrow — белый гранёный «бумажный самолётик»: два крыла-грани, киль-складка, вырез сзади, розовый плазменный двигатель и шлейф
SHIPS[16] = k => {
  const paper = phys(0xffffff, { metalness: 0.05, roughness: 0.4, clearcoat: 0.6, flatShading: true, side: THREE.DoubleSide, emissive: 0x3a3a44, emissiveIntensity: 1 }), paperS = phys(0xd8dce6, { metalness: 0.05, roughness: 0.45, flatShading: true, side: THREE.DoubleSide, emissive: 0x24242c, emissiveIntensity: 1 });
  const pink = 0xff3ec8, crease = std(0x9aa0b0, { metalness: 0.2, roughness: 0.5 });
  const tri = (A, B, C, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...B, ...C], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); g.computeVertexNormals(); return k.add(g, m); };
  const N = [0, 0.15, -7.5], C = [0, 0.3, 2.6], K = [0, -1.1, 2.2];
  k.mirror(sx => { const T = [sx * 3.6, 0.55, 3.6], Nt = [sx * 1.3, 0.38, 2.1], M = [sx * 1.15, 0.42, -1.2];
    tri(N, M, C, paper); tri(N, T, M, paper); tri(M, T, Nt, paper); tri(M, Nt, C, paper); tri(N, C, K, paperS);
    const L = [[N, T], [M, Nt], [N, C]]; for (const [a, b] of L) k.horn([a.map((c, j) => c + (j === 1 ? 0.02 : 0)), b.map((c, j) => c + (j === 1 ? 0.02 : 0))], 0.012, 0.012, crease, { rs: 4, seg: 2 });
    k.horn([N, T], 0.03, 0.02, glowM(pink, 1.0), { rs: 4, seg: 2 }); });
  k.horn([[0, 0.32, -7.2], [0, 0.32, 2.5]], 0.03, 0.02, crease, { rs: 5, seg: 2 });
  // v5: швы по корпусу — параллельные кромке и поперечные панельные стыки на каждой грани
  const seamM = std(0xaab0bf, { metalness: 0.25, roughness: 0.5, emissive: 0x22242c, emissiveIntensity: 1 }), lp = (a, b, t) => a.map((c, j) => c + (b[j] - c) * t), up = (p, d = 0.018) => [p[0], p[1] + d, p[2]];
  const seam = (a, b, r = 0.0065) => k.horn([up(a), up(b)], r, r, seamM, { rs: 4, seg: 2 });
  k.mirror(sx => { const T = [sx * 3.6, 0.55, 3.6], Nt = [sx * 1.3, 0.38, 2.1], M = [sx * 1.15, 0.42, -1.2];
    for (const f of [0.42, 0.72]) seam(lp(N, M, f), lp(N, T, f));                          // поперечные стыки внешней грани
    for (const f of [0.38, 0.68]) seam(lp(N, C, f), lp(N, M, f));                          // поперечные стыки внутренней грани
    seam(lp(N, M, 0.15), lp(M, T, 0.5)); seam(lp(N, C, 0.12), lp(M, C, 0.5)); seam(lp(M, T, 0.5), lp(Nt, T, 0.4));   // продольные
    seam(lp(M, Nt, 0.5), lp(C, Nt, 0.5)); for (const f of [0.35, 0.7]) k.box(0.025, 0.01, 0.2, seamM, { p: up(lp(lp(N, M, f), lp(N, T, f), 0.5), 0.02), r: [0, -sx * 0.45, 0] });   // лючки
  });
  // v5: вытянутый хвост-древко за бородками: гранёный ромб, сужается в острие
  const TL = [[1.6, 0.6, 0.12, 0.18, 0.3, 1.2], [3.0, 0.62, 0.22, 0.3, 0.26, 1.2], [5.5, 0.42, 0.18, 0.24, 0.22, 1.2], [8.5, 0.2, 0.1, 0.12, 0.18, 1.2], [10.6, 0.02, 0.02, 0.02, 0.15, 1.2]];
  hull(k, TL, paper, { nu: 4, nv: 30 });
  for (const z of [4.2, 6.4, 8.6]) hullLine(k, TL, () => z, t => -2.6 + t * 5.2, 0.006, seamM, { s: 1.015, n: 10 });
  hullLine(k, TL, t => 2.0 + t * 8.4, () => 0, 0.01, glowM(pink, 1.0), { s: 1.02, n: 16 });
  k.mirror(sx => { hullLine(k, TL, t => 2.2 + t * 7.6, () => sx * 1.57, 0.007, seamM, { s: 1.02, n: 16 }); k.plate([[sx * 0.4, 5.6], [sx * 1.1, 7.4], [sx * 0.9, 7.6], [sx * 0.2, 7.2]], 0.04, paperS, { p: [0, 0.2, 0] }); });
  // плазменный двигатель под бородками и шлейф под хвостом
  // t1344u: гондола была графитовой 0x2a2c34 (и раструб тёмный) — под белой бумагой читалась как чёрное пятно. Форма прежняя, материал — бумага, розовый кант
  const podM = phys(0xe6e9f0, { metalness: 0.08, roughness: 0.42, clearcoat: 0.6, flatShading: true, emissive: 0x2e2e38, emissiveIntensity: 1 });
  k.lathe([[0.3, 1.2], [0.5, 1.8], [0.55, 2.6], [0.5, 3.0]], podM, { sew: 'all', seg: 14, p: [0, -0.42, 0] });
  k.ring(0.52, 0.025, glowM(pink, 1.0), { p: [0, -0.42, 2.85], ts: 24 }).userData.cap = true;
  k.engine([0, -0.42, 3.1], 0.46, pink, std(0xb4bac8, { metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }));
  // t1169: old baked pink trail is superseded by the rarity-colored driven nozzle plume.
  k.rec.retiredExhaust = [
    k.horn([[0, -0.42, 3.7], [0, -0.5, 7.5], [0, -0.6, 12]], 0.4, 0.04, membraneM(pink, 0.55, 2.0), { rs: 12, seg: 24 }),
    k.horn([[0, -0.42, 3.7], [0, -0.5, 9.5]], 0.16, 0.02, glowM(0xffb0ec, 2.6), { rs: 8, seg: 8 })];
  for (let i = 0; i < 4; i++) k.rec.retiredExhaust.push(k.glow(pink, 2.6 - i * 0.4, [0, -0.48, 4.4 + i * 1.8], 0.55));
};
// 17 · Moon Barnacle — тёплый серый каменный ком, обросший кустами гофрированных ракушек и конусов-балянусов, фиолетовые кристаллы и свечение в расщелинах
SHIPS[17] = k0 => {
  const k = k0.group(); k.root.scale.set(1.1, 0.95, 1.2);
  const R = rng(1717), PI = Math.PI;
  const rock = tmat(0x5a5048, 'rock', 2, 2, { metalness: 0.0, roughness: 0.95, clearcoat: 0, flatShading: true, bs: 5, envMapIntensity: 0.05, emissive: 0x1a1410, emissiveIntensity: 0.4 });
  const shM = c => new THREE.MeshStandardMaterial({ color: c, bumpMap: tx('rock', 3, 3), bumpScale: 8, metalness: 0, roughness: 1, emissive: 0x5a4a36, emissiveIntensity: 0.55, side: THREE.DoubleSide, envMap: envTex(), envMapIntensity: 0.05 });
  const sh = [shM(0xfff2dc), shM(0xeadcc4), shM(0xd2c2aa)], vio = glowM(0x9a48ff, 1.3);
  const cry = phys(0xc890ff, { metalness: 0.1, roughness: 0.1, emissive: 0x9a40ff, emissiveIntensity: 1.3, flatShading: true });
  const nz = (x, y, z) => Math.sin(x * 1.7 + y * 0.6) * 0.5 + Math.sin(y * 2.3 - z * 1.1) * 0.35 + Math.sin(z * 2.9 + x * 1.3) * 0.25;
  const rad = d => 3.0 * (1 + 0.2 * nz(d.x * 2.5, d.y * 2.5, d.z * 2.5) + 0.06 * nz(d.x * 7, d.y * 7, d.z * 7));
  const g = new THREE.IcosahedronGeometry(1, 4), pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).normalize(); v.multiplyScalar(rad(v)); pos.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); k.add(g, rock);
  const wav = (geo, f) => { const pp = geo.attributes.position; for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), an = Math.atan2(z, x), [m, dy] = f(an, y); pp.setXYZ(i, x * m, y + dy, z * m); } geo.computeVertexNormals(); return geo; };
  const place = (geo, m, p, n) => { const mm = k.add(geo, m, p); stick(mm, n); return mm; };
  const cone = (p, n, r, h) => { const ph = R() * TAU, geo = wav(new THREE.LatheGeometry([[r, 0], [r * 0.92, h * 0.25], [r * 0.7, h * 0.6], [r * 0.5, h * 0.9], [r * 0.42, h], [r * 0.3, h * 0.94], [r * 0.2, h * 0.5]].map(([a, b]) => V2(a, b)), 12),
      (an, y) => [1 + 0.1 * Math.sin(an * 6 + ph) * (1 - y / h * 0.4) + 0.04 * Math.sin(an * 17), 0]);
    place(geo, sh[(R() * 3) | 0], p, n); k.add(new THREE.CircleGeometry(r * 0.18, 8), vio, p.map((c, j) => c + n.getComponent(j) * h * 0.6)).quaternion.setFromUnitVectors(V3([0, 0, 1]), n); };
  const cup = (p, n, r, h) => { const ph = R() * TAU, geo = wav(new THREE.LatheGeometry([[r * 0.3, 0], [r * 0.5, h * 0.3], [r * 0.85, h * 0.68], [r * 1.35, h * 0.95], [r * 1.25, h], [r * 0.8, h * 0.82], [r * 0.4, h * 0.6]].map(([a, b]) => V2(a, b)), 18),
      (an, y) => { const t = Math.pow(Math.max(0, y / h), 1.5); return [1 + 0.16 * Math.sin(an * 7 + ph) * t + 0.06 * Math.sin(an * 15) * t, 0.07 * h * Math.sin(an * 6 + ph) * t]; });
    place(geo, sh[(R() * 2) | 0], p, n); k.add(new THREE.CircleGeometry(r * 0.3, 10), vio, p.map((c, j) => c + n.getComponent(j) * h * 0.65)).quaternion.setFromUnitVectors(V3([0, 0, 1]), n); };
  const cauli = (p, r) => { const gg = new THREE.IcosahedronGeometry(r, r > 0.7 ? 5 : 4), pp = gg.attributes.position, w = new THREE.Vector3(), o = R() * 10;
    for (let i = 0; i < pp.count; i++) { w.fromBufferAttribute(pp, i); const d = w.clone().normalize(), m = 1 + 0.22 * Math.abs(nz(d.x * 3 + o, d.y * 3, d.z * 3)) + 0.16 * Math.abs(nz(d.x * 7, d.y * 7 + o, d.z * 7)) + 0.09 * Math.abs(nz(d.x * 16, d.y * 16, d.z * 16 + o)) + 0.04 * nz(d.x * 31, d.y * 31 + o, d.z * 31); w.multiplyScalar(m); pp.setXYZ(i, w.x, w.y, w.z); }
    gg.computeVertexNormals(); k.add(gg, sh[(R() * 3) | 0], p);
    if (r > 0.5) for (let j = 0; j < 7; j++) { const d = V3([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]).normalize(), rr = 0.1 + R() * 0.12; cone(V3(p).addScaledVector(d, r * 1.12).toArray(), d, rr, rr * 1.2); } };
  const jit = (n, a) => n.clone().add(V3([(R() - 0.5) * a, (R() - 0.5) * a, (R() - 0.5) * a])).normalize();
  const centers = [];
  for (let c = 0; c < 17; c++) { const d = V3([R() * 2 - 1, R() * 1.6 - 0.5, R() * 2 - 1]).normalize(); centers.push(d);
    const base = d.clone().multiplyScalar(rad(d) * 0.97), big = 0.8 + R() * 0.7;
    cauli(base.clone().addScaledVector(d, big * 0.4).toArray(), big * 0.95);
    const n2 = 5 + (R() * 4 | 0);
    for (let j = 0; j < n2; j++) { const dd = jit(d, 0.7), rr = 0.22 + R() * 0.38, b2 = dd.clone().multiplyScalar(rad(dd) * 0.97 + big * (0.5 + R() * 0.8));
      const q = R(); if (q < 0.2) cup(b2.toArray(), jit(dd, 0.6), rr, rr * 1.1); else if (q < 0.6) cone(b2.toArray(), jit(dd, 0.6), rr, rr * (0.8 + R() * 0.6)); else cauli(b2.toArray(), rr * 1.1); } }
  // фиолетовые кристаллы в расщелинах
  for (let i = 0; i < 30; i++) { const d = V3([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]).normalize(), b = d.clone().multiplyScalar(rad(d) * 0.98);
    for (let j = 0; j < 3; j++) { const n = jit(d, 0.9), l = 0.4 + R() * 0.6; const m = k.gem(0.1 + R() * 0.08, l, cry, { seg: 5, front: 0.7 }); m.position.copy(b); m.quaternion.setFromUnitVectors(V3([0, 0, -1]), n); }
    if (i % 2 === 0) k.glow(0xa050ff, 1.4 + R() * 1.2, b.clone().multiplyScalar(1.05).toArray(), 0.55); }
  k.mirror(sx => k.engine([sx * 1.0, -0.4, 3.5], 0.42, 0xb05cff, undefined, { energyCore: 0x9a40ff }));
};
// 18 · Forked Spear — две длинные параллельные гранёные пики-корпуса с хребтом и синими боковыми огнями, налегающие плиты, кормовые блоки с тремя гондолами на каждой пике, перемычка
SHIPS[18] = k => {
  const PI = Math.PI;
  const nv = tmat(0x47536e, 'panel', 6, 1, { metalness: 0.72, roughness: 0.3, flatShading: true, bs: 1.2 }), nvD = tmat(0x262e42, 'panel', 3, 1, { metalness: 0.75, roughness: 0.34, flatShading: true, bs: 1.2 });
  const bl = glowM(0x58b4ff, 2.2), blS = glowM(0x58b4ff, 1.3), gun = std(0x2a3040, { metalness: 0.9, roughness: 0.3 });
  const S = [[-13, 0.02, 0.02, 0.02, 0, 1.3], [-10, 0.36, 0.48, 0.26, 0, 1.3], [-5, 0.74, 0.95, 0.5, 0.05, 1.35], [-1, 0.98, 1.22, 0.64, 0.1, 1.4], [2.5, 1.08, 1.32, 0.72, 0.1, 1.5], [5, 1.02, 1.22, 0.72, 0.1, 1.6], [6, 0.92, 1.08, 0.68, 0.1, 1.6]];
  k.mirror(sx => { const g = k.group([sx * 1.6, 0, 0]);   // t1545u: оба корпуса в одном z — зеркальная симметрия (раньше правый был на −0.9)
    hull(g, S, nv, { nu: 8, nv: 56 });
    for (let i = 0; i < 7; i++) { const z0 = -9 + i * 2.1, z1 = z0 + 2.4;
      hullPatch(g, S, z0, z1, 0.12, 1.15, i % 2 ? nvD : nv, { lift: 0.035 + 0.012 * (i % 2), liftV: 0.03, nu: 6, nv: 6, rim: 0.025, rimMat: nvD });
      hullPatch(g, S, z0 + 0.6, z1 + 0.6, -1.15, -0.12, i % 2 ? nv : nvD, { lift: 0.035 + 0.012 * ((i + 1) % 2), liftV: 0.03, nu: 6, nv: 6, rim: 0.025, rimMat: nvD }); }
    hullLine(g, S, t => -11.5 + t * 16.5, () => 0, 0.045, nvD, { s: 1.06, n: 40 });
    g.mirror(ss => { hullLine(g, S, t => -10.2 + t * 6, () => ss * 1.52, 0.03, bl, { s: 1.03, n: 16 }); hullLine(g, S, t => -3.6 + t * 7.5, () => ss * 1.52, 0.03, bl, { s: 1.03, n: 16 });
      hullLine(g, S, t => -7 + t * 11, () => ss * 2.2, 0.02, blS, { s: 1.03, n: 16 });
      for (let i = 0; i < 8; i++) { const p = hullPt(S, -6 + i * 1.3, ss * 1.85, 1.04); g.box(0.04, 0.05, 0.35, blS, { p }); } });
    // кормовой блок: три гондолы
    for (const [dx, dy, r] of [[-0.55, -0.4, 0.55], [0.55, -0.4, 0.55], [0, 0.55, 0.5]]) {
      g.lathe([[r * 0.5, 1.6], [r, 2.6], [r * 1.05, 5.9], [r * 0.92, 6.6]], nvD, { sew: 'all', seg: 8, p: [dx, dy, 0] });
      for (const z of [3.2, 4.4, 5.6]) g.ring(r * 1.06, 0.035, gun, { p: [dx, dy, z], ts: 8 });
      g.engine([dx, dy, 6.75], r * 0.8, 0x58b4ff); }
    g.fin([[-0.6, -4], [-1.4, 1.5], [-1.3, 4.5], [-0.6, 5.0]], 0.08, nvD);
    // v5: острые элементы у двигателей — спинные лезвия-плавники с завалом назад, боковые шипы-клинки, ступенчатые клиновые плиты, жала над гондолами
    for (const [z, h] of [[-3.0, 0.7], [-1.4, 0.95], [0.2, 1.2], [1.8, 1.0], [3.3, 0.8]]) { const p = hullPt(S, z, 0, 1.0);
      g.fin([[0, 0], [h, 2.4], [h * 0.7, 2.45], [0, 1.5]], 0.05, nv, { p: [0, p[1] - 0.06, z - 0.6] });
      g.horn([[0, p[1] + 0.02, z - 0.55], [0, p[1] + h - 0.02, z + 1.8]], 0.018, 0.012, blS, { rs: 3, seg: 2 }); }
    g.mirror(ss => {
      for (let i = 0; i < 8; i++) { const z = -3.6 + i * 1.0, a = ss * (0.75 + (i % 2) * 0.55), b = hullPt(S, z, a, 0.98), n = hullN(S, z, a);
        g.spike(b, [n.x * 0.9, n.y * 0.6, 1.5], 1.2 + (i % 3) * 0.35, 0.15, i % 2 ? nv : nvD, 3); }
      for (let i = 0; i < 3; i++) { const z = -1.8 + i * 2.0, b = hullPt(S, z, ss * 1.55, 1.02);
        g.plate([[0, -0.9], [ss * 0.55, 0.9], [ss * 0.05, 0.6]], 0.07, nvD, { p: [b[0], b[1], z], bevel: 0.01 }); }
      for (const [dx, dy] of [[-0.55, -0.4], [0.55, -0.4]]) if (Math.sign(dx) === ss) g.spike([dx + ss * 0.45, dy - 0.25, 2.2], [ss * 0.6, -0.5, 1.6], 1.3, 0.12, nvD, 4);
    });
    for (const [dx, dy, r] of [[-0.55, -0.4, 0.55], [0.55, -0.4, 0.55], [0, 0.55, 0.5]]) { g.spike([dx, dy + r * 0.9, 2.4], [dx * 0.3, 0.55, 1.4], 1.4, 0.11, nv, 4); g.spike([dx, dy, 1.65], [0, 0, -1], 0.9, r * 0.5, nvD, 6); }
  });
  // перемычка
  const B = [[-1.2, 0.3, 0.35, 0.3, 0, 2.4], [1, 0.9, 0.45, 0.4, 0, 2.6], [5, 1.0, 0.45, 0.4, 0, 2.6], [5.8, 0.8, 0.4, 0.35, 0, 2.4]];
  hull(k, B, nvD, { nu: 16, nv: 20 });
  for (const z of [0.5, 2.2, 3.9]) k.box(3.0, 0.18, 0.35, gun, { p: [0, 0.35, z] });
  // t1545u: снята голубая «капля» (стеклянный шар только на правом корпусе, [1.6, 1.2, −3.2]).
};
// 19 · Softshell — «черепаха-машинка»: зелёный выпуклый панцирь из плит с канавками, кремовый пояс-брюшко и бампер-мордочка с круглыми глазами, большой бирюзовый фонарь кабины, люк, бирюзовая подсветка снизу
SHIPS[19] = k => {
  const PI = Math.PI;
  const gr = phys(0x86b886, { metalness: 0.05, roughness: 0.45, clearcoat: 0.5, side: THREE.DoubleSide }), grD = std(0x3c5a42, { metalness: 0.05, roughness: 0.6 });
  const cr = phys(0xfff2d4, { metalness: 0.02, roughness: 0.5, clearcoat: 0.4, side: THREE.DoubleSide }), dk = std(0x2a3a30, { metalness: 0.2, roughness: 0.5 });
  const glass = phys(0x5ad8c8, { metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.75, emissive: 0x2ab8a8, emissiveIntensity: 0.45 }), tq = glowM(0x4af0d8, 2);
  const S = [[-4.6, 0.6, 0.5, 0.5, -0.3, 2.4], [-4.0, 2.1, 1.5, 1.0, -0.2, 2.6], [-1.5, 2.6, 2.3, 1.1, 0, 2.7], [1.5, 2.6, 2.6, 1.1, 0.05, 2.7], [3.6, 2.3, 2.3, 1.0, 0.05, 2.6], [4.6, 1.5, 1.4, 0.75, 0.05, 2.4]];
  hull(k, S, grD, { nu: 36, nv: 40 }).userData.sewMat = cr;   // корма зашита кремовым (раньше сквозь открытый торец был виден кремовый пояс изнутри)
  // плиты панциря
  const cols = [[-1.35, -0.5], [-0.45, 0.45], [0.5, 1.35]], rows = [[-4.1, -2.0], [-1.9, 0.2]];
  for (const [a0, a1] of cols) for (const [z0, z1] of rows) hullPatch(k, S, z0 + 0.06, z1 - 0.06, a0 + 0.05, a1 - 0.05, gr, { lift: 0.035, bulge: 0.06, nu: 10, nv: 10 });
  k.mirror(sx => { hullPatch(k, S, 0.3, 4.4, sx > 0 ? 0.75 : -1.4, sx > 0 ? 1.4 : -0.75, gr, { lift: 0.035, bulge: 0.05, nu: 8, nv: 12 }); });
  // кремовый пояс
  hullPatch(k, S, -4.4, 4.5, 1.45, TAU - 1.45, cr, { lift: 0.05, bulge: 0.03, nu: 24, nv: 30 });
  k.mirror(sx => hullLine(k, S, t => -4.3 + t * 8.7, () => sx * 1.45, 0.09, cr, { s: 1.06, n: 30 }));
  // мордочка-бампер и глаза
  k.ball(1.0, cr, { p: [0, -0.3, -4.4], s: [2.2, 1.15, 0.85], ws: 28, hs: 18 });
  k.mirror(sx => { k.ball(0.55, gr, { p: [sx * 1.05, -0.05, -5.05], s: [1, 1, 0.6] }); k.ball(0.32, dk, { p: [sx * 1.05, -0.05, -5.3], s: [1, 1, 0.5] }); k.ball(0.08, std(0xffffff, { roughness: 0.2 }), { p: [sx * 0.95, 0.05, -5.45] }); });
  // фонарь кабины
  k.ball(1.6, glass, { p: [0, 2.15, 1.3], s: [1.2, 0.95, 1.6], th: PI * 0.55 });
  for (const a of [-0.9, -0.3, 0.3, 0.9]) { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10 * PI * 0.55; pts.push([Math.sin(a) * Math.sin(t) * 1.6 * 1.22, 2.15 + Math.cos(t) * 1.6 * 0.95 + 0.02, 1.3 + Math.cos(a) * Math.sin(t) * -1.6 * 1.55]); } k.horn(pts, 0.06, 0.06, gr, { seg: 20, rs: 5 }); }
  k.ring(1.75, 0.14, gr, { p: [0, 2.2, 1.3], r: [PI / 2, 0, 0], s: [1.05, 1.42, 1], ts: 40 });
  k.cyl(0.6, 0.7, 0.3, gr, { p: [0, 3.65, 1.6] }); k.cyl(0.42, 0.45, 0.1, glass, { p: [0, 3.82, 1.6] });
  // лапки-опоры и подсветка
  // t1355u: подсветка лапок и брюха была камерными спрайтами в 0.05 под подошвой — квадрат спрайта резался лапкой/брюхом, ореол был полукругом и смещался под углом.
  //   Теперь плоские ореолы в плоскости подошв (нормаль вниз), соосно лапкам; тот же цвет и непрозрачность.
  k.mirror(sx => { for (const z of [-2.5, 2.5]) { k.cyl(0.35, 0.45, 0.6, cr, { p: [sx * 1.8, -1.1, z] }); k.flatGlow(0x4af0d8, 1.4, [sx * 1.8, -1.415, z], [0, -1, 0], 0.6); } });
  k.flatGlow(0x4af0d8, 5, [0, -1.42, 0], [0, -1, 0], 0.3);
  // t1344u: брюхо-пластрон — щитки как у черепахи (в тон поясу), швы цвета панциря, килевой шов, бирюзовые огни и утопленные решётки у кормы.
  //   Только поверх кремового пояса (|a−π| ≤ 0.62, z −3.6…3.9): лапки-сопла (x ±1.8), мордочка, глаза и панцирь не тронуты; ниже лап не выходит — габарит прежний.
  const t1344cap = f => { const n0 = k.root.children.length; f(); for (const o of k.root.children.slice(n0)) if (o.isMesh) o.userData.cap = true; };   // t1344u: новые детали не участвуют в лучах addDetail — клёпки/плиты/решётки остаются на прежних местах
  t1344cap(() => { const crB = phys(0xf3e4c0, { metalness: 0.02, roughness: 0.55, clearcoat: 0.3, side: THREE.DoubleSide }), sm = std(0x5f7f63, { metalness: 0.05, roughness: 0.6 });
    const ZB = [[-3.6, -1.85], [-1.7, 0.05], [0.2, 2.0], [2.15, 3.9]], AB = [[PI - 0.44, PI - 0.04], [PI + 0.04, PI + 0.44]];
    for (const [z0, z1] of ZB) for (const [a0, a1] of AB) hullPatch(k, S, z0 + 0.05, z1 - 0.05, a0, a1, crB, { lift: 0.075, bulge: 0.035, nu: 8, nv: 8 });
    hullLine(k, S, t => -3.6 + t * 7.5, () => PI, 0.028, sm, { s: 1.065, n: 30 });                                           // килевой шов
    for (const [z] of ZB.slice(1)) hullLine(k, S, () => z - 0.075, t => PI - 0.44 + t * 0.88, 0.018, sm, { s: 1.065, n: 14 });   // поперечные швы щитков
    k.mirror(sx => hullLine(k, S, t => -3.55 + t * 7.4, () => PI - sx * 0.46, 0.022, sm, { s: 1.062, n: 30 }));                // кант пластрона вдоль лап
    for (const z of [-2.75, -0.82, 1.1]) { const q = hullPt(S, z, PI, 1.085); k.ball(0.09, tq, { p: q, s: [1, 0.45, 1.6], ws: 10, hs: 6 }); }   // бирюзовые ходовые огни по килю
    k.mirror(sx => { for (let i = 0; i < 3; i++) { const z = 2.75 + i * 0.3, q = hullPt(S, z, PI - sx * 0.25, 1.08);       // кормовые жабры-решётки
      k.box(0.4, 0.03, 0.09, dk, { p: q, r: [0, 0, -sx * 0.12] }); } }); });
  k.mirror(sx => k.engine([sx * 0.8, -0.1, 4.8], 0.38, 0x4af0d8, undefined, { recess: true, matchMetal: true }));
  // t1355u: мордочка — сдержанная детализация в языке пластрона: кант-бампер и щиток-«лоб» швами цвета панциря, бирюзовые «ноздри» как ходовые огни киля,
  //   кремовые жаберки-решётки на щеках, кант по стыку морды с панцирем. Глаза, силуэт, лапки и панцирь не тронуты; всё на поверхности мордочки (габарит прежний).
  t1344cap(() => { const C = [0, -0.3, -4.4], AX = [2.2, 1.15, 0.85], sm = std(0x5f7f63, { metalness: 0.05, roughness: 0.6 }), crT = phys(0xe9d8b2, { metalness: 0.02, roughness: 0.55, clearcoat: 0.3 });
    const fp = (al, be, s = 1) => { const d = [Math.sin(al) * Math.cos(be), Math.sin(be), -Math.cos(al) * Math.cos(be)]; return d.map((v, j) => C[j] + v * AX[j] * s); };
    const fn = (al, be) => { const d = [Math.sin(al) * Math.cos(be), Math.sin(be), -Math.cos(al) * Math.cos(be)]; return d.map((v, j) => v / AX[j]); };
    const arc = (f, n, r, mat, s = 1.008) => k.horn(Array.from({ length: n + 1 }, (_, i) => f(i / n)).map(([al, be]) => fp(al, be, s)), r, r, mat, { rs: 5, seg: n * 2 });
    arc(t => [-1.25 + t * 2.5, -0.5], 40, 0.026, sm);                                                    // кант-бампер под глазами
    arc(t => [-1.25 + t * 2.5, -0.62], 40, 0.016, sm);                                                   // второй тонкий шов бампера
    arc(t => [-0.38 + t * 0.76, 0.62 + 0.1 * Math.sin(t * Math.PI)], 16, 0.018, sm);                       // щиток-лоб: верхний шов
    for (const a of [-0.38, 0.38]) arc(t => [a, 0.62 - t * 0.5], 8, 0.018, sm);                         // боковые швы щитка
    for (const a of [-0.12, 0.12]) { const q = fp(a, -0.3, 1.0); const n = fn(a, -0.3); const m = k.ball(0.07, tq, { p: q, s: [1, 1, 0.5], ws: 10, hs: 6 }); m.lookAt(q[0] + n[0], q[1] + n[1], q[2] + n[2]); }   // «ноздри»-огни
    k.mirror(sx => { for (let i = 0; i < 3; i++) { const al = sx * 0.98, be = -0.18 - i * 0.13, q = fp(al, be, 1.0), n = fn(al, be);   // жаберки на щеках
      const m = k.box(0.3, 0.05, 0.04, dk, { p: q }); m.lookAt(q[0] + n[0], q[1] + n[1], q[2] + n[2]); m.rotateZ(sx * 0.15); } });
    for (const be of [0.25, 0.45]) { const q = fp(0, be, 1.0), n = fn(0, be); const m = k.ball(0.05, crT, { p: q, ws: 8, hs: 6 }); }   // две кремовые заклёпки на щитке
  });
};
// 20 · Orbit Disc — матово-чёрная ступенчатая тарелка с радиальными и кольцевыми швами, тонкий оранжевый ободок, тёмный стеклянный купол, слабая подсветка снизу
SHIPS[20] = k => {
  const PI = Math.PI;
  const blk = tmat(0x0e0f12, 'panel', 6, 2, { metalness: 0.4, roughness: 0.55, clearcoat: 0.2, bs: 0.8 }), blkD = std(0x0c0d10, { metalness: 0.5, roughness: 0.6 }), or = glowM(0xff5a12, 2.6);
  k.latheY([[0.01, -1.0], [2.8, -0.85], [4.8, -0.45], [5.8, -0.08], [6.0, 0], [5.8, 0.12], [4.6, 0.38], [4.4, 0.48], [2.8, 0.7], [2.6, 0.78], [1.6, 0.85], [0.01, 0.86]], blk, { seg: 64 });
  k.ring(5.98, 0.035, or, { p: [0, 0.01, 0], r: [PI / 2, 0, 0], ts: 128, rs: 6 });
  k.ring(5.7, 0.05, blkD, { p: [0, 0.14, 0], r: [PI / 2, 0, 0], ts: 96 });
  for (const [R0, y] of [[4.5, 0.47], [2.7, 0.76], [3.6, 0.6]]) k.ring(R0, 0.035, blkD, { p: [0, y, 0], r: [PI / 2, 0, 0], ts: 96, rs: 5 });
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, c = Math.cos(a), s2 = Math.sin(a); k.add(new THREE.BoxGeometry(0.05, 0.05, 1.7), blkD, [s2 * 3.6, 0.6, c * 3.6]).rotation.set(0, a, 0, 'YXZ');  }
  
  // купол
  k.ball(1.55, phys(0x1e2430, { metalness: 0.3, roughness: 0.08, transparent: true, opacity: 0.92, emissive: 0x101826, emissiveIntensity: 0.6 }), { p: [0, 0.8, 0], s: [1, 0.62, 1.15], th: PI / 2, ws: 32, hs: 16 });
  k.ring(1.6, 0.08, blkD, { p: [0, 0.85, 0], r: [PI / 2, 0, 0], s: [1, 1.15, 1], ts: 48 });
  // низ и подсветка
  k.ring(2.4, 0.05, glowM(0xff8a2a, 1.2), { p: [0, -0.86, 0], r: [PI / 2, 0, 0], ts: 64 });
  // t1344u: подсветка была спрайтом 5×5 в 0.2 под днищем — спрайт всегда повёрнут к камере и при пологом взгляде снизу протыкал выпуклое днище:
  //   светилась только половина круга с кривой границей («перекос»). Теперь свечение лежит на самом днище (тот же профиль конуса, 64 сегмента), радиально и соосно кольцу.
  { const n = 16, prof = [], col = [];
    for (let i = 0; i <= n; i++) { const r = 0.01 + 2.79 * i / n; prof.push(V2(Math.max(1e-4, r), -1.0 + 0.15 * (r - 0.01) / 2.79)); }
    const g = new THREE.LatheGeometry(prof, 64), pos = g.attributes.position, c = new THREE.Color(0xff8a2a);
    for (let j = 0; j < pos.count; j++) { const r = Math.hypot(pos.getX(j), pos.getZ(j)) / 2.8, f = 0.1 * Math.pow(Math.max(0, 1 - r), 1.2); col.push(c.r * f, c.g * f, c.b * f); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = k.add(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.userData.underGlow = true; }
  // Drop the cosmetic bells below the lower disc; short embedded saddles join them to the hull.
  k.mirror(sx => {
    k.box(0.34, 0.44, 0.4, blkD, { p: [sx * 1.4, -0.44, 4.76] }).userData.nozzleMount = true;
    k.engine([sx * 1.4, -0.35, 5.0], 0.28, 0xff8a2a, undefined, { recess: true });
  });
  // Defer the cosmetic drop until after original detail rays, preserving all rivets/vents.
  k.rec.nozzleDrop = { root: k.root, y: -0.33 };
  orbitDiscUfoLights(k);   // t1696u/t1701u: warm-white UFO lamps + CW rim runner
};
// 0 · Needlefly (база, эскиз C) — тонкий тёмно-графитовый насекомый фюзеляж-игла, тупой ЗАПАЯННЫЙ нос (без сквозных отверстий),
// фиолетовая щель кабины по бортам, спинной горб с тёмным стеклом, сегментированное «брюшко», боковые трубы-магистрали,
// два коротких прозрачных бледно-голубых крыла-обрубка в рамке, две крошечные кормовые дюзы. Все тела замкнуты (концы шпангоутов → 0).
SHIPS[0] = k => {
  const PI = Math.PI;
  const gm = tmat(0x41444c, 'panel', 7, 1, { metalness: 0.82, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.14, bs: 0.7, emissive: 0x15171c, emissiveIntensity: 1 });
  const gmD = tmat(0x2a2c33, 'panelB', 4, 1, { metalness: 0.85, roughness: 0.36, clearcoat: 0.8, bs: 0.8, emissive: 0x0d0e12, emissiveIntensity: 1 });
  const gmL = tmat(0x5a5e68, 'panel', 3, 1, { metalness: 0.8, roughness: 0.28, clearcoat: 1, bs: 0.5, emissive: 0x1a1c22, emissiveIntensity: 1 });
  const seam = std(0x0c0d10, { metalness: 0.6, roughness: 0.6 }), chrome = std(0x9da3ae, { metalness: 1, roughness: 0.2 });
  const vio = glowM(0xa874ff, 2.8), pale = glowM(0xbfe4ff, 2.2);
  const wingM = new THREE.MeshPhysicalMaterial({ color: 0x9fd0ff, map: xtex('veins', 1.2, 1.2, true), emissive: 0x3c8cff, emissiveIntensity: 0.55, emissiveMap: xtex('veins', 1.2, 1.2, true),
    metalness: 0.1, roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
  const dkGlass = glassM(0x1c2a48, { opacity: 0.95, emissive: 0x3a5fd0, emissiveIntensity: 0.3 });
  // фюзеляж-игла: нос −Z тупой и закрытый (радиус → 0.02), корма тоже сводится в точку внутри дюзового блока
  const S = [[-8.7, 0.02, 0.02, 0.02, 0.02, 2], [-8.55, 0.24, 0.24, 0.22, 0.02, 2], [-8.1, 0.42, 0.4, 0.36, 0.03, 2], [-6.6, 0.66, 0.62, 0.52, 0.06, 2.1], [-4.2, 0.9, 0.86, 0.66, 0.1, 2.2],
    [-1.4, 1.08, 1.02, 0.78, 0.14, 2.3], [1.4, 1.14, 1.06, 0.84, 0.15, 2.3], [3.6, 1.04, 0.98, 0.8, 0.13, 2.3], [5.2, 0.8, 0.76, 0.66, 0.12, 2.2], [6.0, 0.4, 0.38, 0.34, 0.12, 2.1], [6.3, 0.02, 0.02, 0.02, 0.12, 2]];
  hull(k, S, gm, { nu: 44, nv: 72 });
  // нос: хромированный обод-манжета + запаянный купол-наконечник (сплошная сфера, без отверстий)
  k.ring(0.39, 0.045, chrome, { p: [0, 0.03, -8.1], ts: 32, rs: 8 }); k.ring(0.5, 0.03, seam, { p: [0, 0.04, -7.6], ts: 32 });
  k.ball(0.27, gmL, { p: [0, 0.03, -8.5], s: [1, 0.96, 0.9], ws: 24, hs: 16 });
  hullPatch(k, S, -8.0, -6.9, -PI, PI, gmD, { lift: 0.025, nu: 32, nv: 6 });   // носовая обойма — сплошная лента по всему кругу
  // спинной горб-обтекатель кабины с тёмным стеклом
  const D = [[-6.4, 0.02, 0.02, 0.02, 0.35, 2], [-5.6, 0.34, 0.24, 0.16, 0.5, 2], [-3.4, 0.56, 0.44, 0.26, 0.7, 2.2], [-0.4, 0.62, 0.5, 0.28, 0.82, 2.4], [2.6, 0.56, 0.42, 0.26, 0.82, 2.4], [4.4, 0.3, 0.22, 0.16, 0.74, 2.2], [5.0, 0.02, 0.02, 0.02, 0.7, 2]];
  hull(k, D, gmD, { nu: 28, nv: 48 });
  hullPatch(k, D, -5.2, -3.0, -0.8, 0.8, dkGlass, { lift: 0.03, bulge: 0.03, nu: 10, nv: 10, rim: 0.03, rimMat: chrome });
  for (const z of [-4.5, -3.8]) hullLine(k, D, () => z, t => -0.85 + t * 1.7, 0.016, seam, { s: 1.05, n: 10 });
  hullLine(k, D, t => -2.8 + t * 7.4, () => 0, 0.03, seam, { s: 1.02, n: 30 });
  k.mirror(sx => hullLine(k, D, t => -5.3 + t * 9.8, () => sx * 1.2, 0.02, seam, { s: 1.02, n: 30 }));
  // фиолетовая щель кабины по бортам носа (утопленная тёмная полоса + светящаяся нить)
  k.mirror(sx => { const a0 = sx * 1.45, a1 = sx * 1.75;
    hullPatch(k, S, -7.0, -4.4, Math.min(a0, a1), Math.max(a0, a1), std(0x08070c, { roughness: 1 }), { lift: 0.008, nu: 4, nv: 12 });
    hullLine(k, S, t => -6.9 + t * 2.4, () => sx * 1.6, 0.045, vio, { s: 1.012, n: 16 });
    k.glow(0xa874ff, 1.1, [sx * 0.72, 0.02, -5.6], 0.55);
    for (const z of [-7.0, -4.4]) hullLine(k, S, () => z, t => Math.min(a0, a1) + t * 0.3, 0.012, chrome, { s: 1.015, n: 4 }); });
  // панельные швы: поперечные кольца + продольные стрингеры
  for (const z of [-7.2, -6.0, -4.8, -3.4, -2.0, -0.6, 0.8]) hullLine(k, S, () => z, t => PI * 0.25 + t * PI * 1.5, 0.014, seam, { s: 1.004, n: 30 });
  k.mirror(sx => { for (const a of [0.55, 1.15, 2.1, 2.7]) hullLine(k, S, t => -7.8 + t * 13.2, () => sx * a, 0.013, seam, { s: 1.004, n: 44 }); });
  // накладные бронепластины с кантом
  k.mirror(sx => { const A = a => sx > 0 ? a : -a;
    hullPatch(k, S, -6.8, -4.9, Math.min(A(0.62), A(1.1)), Math.max(A(0.62), A(1.1)), gmL, { lift: 0.03, bulge: 0.025, nu: 8, nv: 8, rim: 0.016, rimMat: seam });
    hullPatch(k, S, -3.3, -0.8, Math.min(A(1.2), A(2.05)), Math.max(A(1.2), A(2.05)), gmD, { lift: 0.03, bulge: 0.03, nu: 10, nv: 10, rim: 0.018, rimMat: seam });
    hullPatch(k, S, -0.5, 2.0, Math.min(A(2.15), A(2.75)), Math.max(A(2.15), A(2.75)), gmL, { lift: 0.028, bulge: 0.02, nu: 8, nv: 10, rim: 0.016, rimMat: seam }); });
  // насекомое «брюшко»: валики-сегменты к корме
  for (let i = 0; i < 6; i++) { const z = 1.9 + i * 0.62; hullLine(k, S, () => z, t => t * TAU, 0.05 - i * 0.004, gmD, { s: 1.01, n: 40 }); hullLine(k, S, () => z + 0.18, t => t * TAU, 0.012, seam, { s: 1.004, n: 40 }); }
  // брюшной киль и пара маленьких брюшных лапок-килей
  k.fin([[0, -1.5], [-0.32, -0.6], [-0.36, 2.6], [0, 3.4]], 0.09, gmD, { bevel: 0.025, p: [0, -0.62, 0] });
  k.mirror(sx => { const g = k.group([sx * 0.45, -0.66, 3.6], [0, 0, sx * 0.55]); g.fin([[0, 0], [-0.55, 0.6], [-0.62, 1.7], [0, 1.4]], 0.08, gmD, { bevel: 0.02 });
    g.horn([[0, -0.5, 0.65], [0, -0.58, 1.6]], 0.02, 0.015, pale, { rs: 4, seg: 6 }); });
  // боковые трубы-магистрали (как на эскизе): от воздухозаборника у корня крыла к дюзовому блоку, закрыты колпаками
  k.mirror(sx => {
    const P = [[sx * 1.08, -0.02, -2.6], [sx * 1.24, -0.06, -0.8], [sx * 1.2, -0.04, 1.6], [sx * 0.94, 0.08, 4.4]];
    k.horn(P, 0.17, 0.13, gmL, { seg: 28, rs: 12 }); k.ball(0.19, chrome, { p: P[0], s: [1, 1, 1.25], ws: 16, hs: 12 });
    k.ball(0.15, gmD, { p: P[3], ws: 12, hs: 10 });
    for (const t of [0.18, 0.42, 0.66]) { const c = new THREE.CatmullRomCurve3(P.map(V3)), q = c.getPointAt(t), d = c.getTangentAt(t);
      stick(k.ring(0.19, 0.03, chrome, { p: q.toArray(), ts: 18, rs: 6 }), d, [0, 0, 1]); }
    // короткая пушка-жало под трубой (ствол закрыт сферой)
    k.cyl(0.07, 0.1, 1.6, gmD, { p: [sx * 0.78, -0.42, -4.4], r: [PI / 2, 0, 0], seg: 10 }); k.ball(0.075, pale, { p: [sx * 0.78, -0.42, -5.2], ws: 10, hs: 8 });
  });
  // крылья-обрубки: прозрачная бледно-голубая перепонка в графитовой рамке, умеренная стреловидность, лёгкий V
  k.mirror(sx => {
    const g = k.group([sx * 0.92, 0.14, 0.2], [0, 0, sx * 0.22]), X = x => sx * x;
    const out = [[0, -1.3], [3.9, 2.0], [4.25, 2.55], [4.05, 3.35], [0, 2.3]];
    g.plate(out.map(([x, z]) => [X(x), z]), 0.035, wingM);
    const E = (a, b) => g.horn([[X(a[0]), 0, a[1]], [X((a[0] + b[0]) / 2), 0.015, (a[1] + b[1]) / 2], [X(b[0]), 0, b[1]]], 0.055, 0.045, gm, { rs: 6, seg: 8 });
    for (let i = 0; i < out.length; i++) E(out[i], out[(i + 1) % out.length]);
    for (const f of [0.3, 0.55, 0.8]) E([3.9 * f, -1.3 + 3.3 * f], [4.05 * f, 2.3 + 1.05 * f]);   // нервюры
    E([0.2, 0.4], [4.1, 2.9]);   // лонжерон
    g.plate([[X(0), -1.6], [X(0.9), -0.4], [X(1.0), 2.2], [X(0), 2.6]], 0.2, gmD, { bevel: 0.04 });   // корневой наплыв
    g.ball(0.09, chrome, { p: [X(4.2), 0, 2.95], ws: 10, hs: 8 }); g.glow(0xbfe4ff, 0.9, [X(4.25), 0, 3.0], 0.7);
  });
  // кормовой дюзовый блок: две маленькие гондолы, каждая замкнута спереди и сзади (дюза сидит на сплошном теле)
  k.mirror(sx => {
    const N = [[2.4, 0.02, 0.02, 0.02, 0, 2], [2.9, 0.26, 0.26, 0.24, 0, 2], [4.2, 0.36, 0.36, 0.33, 0, 2.2], [5.9, 0.36, 0.36, 0.33, 0, 2.2], [6.55, 0.3, 0.3, 0.28, 0, 2.1], [6.75, 0.02, 0.02, 0.02, 0, 2]];
    const g = k.group([sx * 0.46, 0.5, 0]); hull(g, N, gmL, { nu: 20, nv: 28 });
    for (const z of [3.6, 4.6, 5.6]) hullLine(g, N, () => z, t => t * TAU, 0.022, chrome, { s: 1.02, n: 24 });
    hullLine(g, N, t => 3.0 + t * 3.3, () => sx * 1.5, 0.016, seam, { s: 1.01, n: 14 });
    g.engine([0, 0, 6.75], 0.26, 0xbfe4ff, std(0x2a2c32, { metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide }));
    g.engineGlow(0xbfe4ff, 2.2, [0, 0, 7.3], 0.55);
  });
  k.box(0.72, 0.42, 1.8, gmD, { p: [0, 0.42, 5.3] });   // перемычка между гондолами
  k.fin([[0, 3.2], [0.45, 4.0], [1.0, 5.6], [0.95, 6.1], [0, 5.6]], 0.08, gmD, { bevel: 0.02, p: [0, 0.8, 0] });   // малый спинной киль
  k.horn([[0, 1.25, 4.0], [0, 1.78, 5.6]], 0.02, 0.016, vio, { rs: 4, seg: 6 });
  k.engineGlow(0xbfe4ff, 4, [0, 0.5, 7.4], 0.35);
};
// v4 · поверхностная детализация: лучами находим реальную поверхность корпуса и сажаем на неё накладные плиты, клёпки, вентиляционные решётки и огни
function addDetail(id, o) {
  const base = SHIPS[id];
  SHIPS[id] = k => {
    base(k);
    const R = rng(id * 7919 + 13), root = k.root; root.updateWorldMatrix(true, true);
    const inv = root.matrixWorld.clone().invert(), nm = new THREE.Matrix3().getNormalMatrix(inv);
    const meshes = [], blocked = [];
    root.traverse(m => {
      if (m.isMesh && m.userData && m.userData.noDetail) { const p = new THREE.Vector3(); m.getWorldPosition(p); const r = (m.geometry.parameters && m.geometry.parameters.radius) || 0.4; blocked.push({ p, r: r * 1.25 + 0.12 }); }
      if (m.isMesh && m.material && !m.material.transparent && m.material.blending !== THREE.AdditiveBlending && m.geometry.attributes.position.count > 30 && !m.userData.cap && !m.userData.noDetail) meshes.push(m);
    });
    const blockedHit = h => { if (!blocked.length) return false; const wp = h.p.clone().applyMatrix4(root.matrixWorld); return blocked.some(b => wp.distanceTo(b.p) < b.r); };
    const box = new THREE.Box3(); meshes.forEach(m => box.expandByObject(m)); if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), L = Math.max(sz.x, sz.y, sz.z), rc = new THREE.Raycaster();
    const accent = o.accent ?? (k.rec.engines[0] ? k.rec.engines[0].color : 0x66ccff);
    const gun = std(o.gun ?? 0x34363c, { metalness: 0.85, roughness: 0.4 }), dark = std(o.dark ?? 0x0e0f12, { metalness: 0.5, roughness: 0.7 }), lit = glowM(accent, 2.2);
    const hit = () => { for (let t = 0; t < 6; t++) {
      const z = box.min.z + sz.z * (0.06 + R() * 0.88), a = (o.a0 ?? -2.3) + R() * ((o.a1 ?? 2.3) - (o.a0 ?? -2.3));
      const dir = new THREE.Vector3(-Math.sin(a), -Math.cos(a), (R() - 0.5) * 0.3).normalize(), org = new THREE.Vector3(c.x, c.y, z).addScaledVector(dir, -L * 1.5);
      rc.set(org, dir); const h = rc.intersectObjects(meshes, false)[0]; if (!h || !h.face) continue;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(dir) > 0) n.negate(); if (-n.dot(dir) < 0.65) continue;
      const p = h.point.clone().applyMatrix4(inv), nl = n.clone().applyMatrix3(nm).normalize();
      return { p, n: nl, mat: h.object.material }; } return null; };
    const put = (mesh, h, off) => { mesh.position.copy(h.p).addScaledVector(h.n, off); const Y = h.n.clone().normalize(), Z = new THREE.Vector3(0, 0, 1).addScaledVector(Y, -Y.z); if (Z.lengthSq() < 1e-4) Z.set(1, 0, 0); Z.normalize(); const X = new THREE.Vector3().crossVectors(Y, Z);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); return mesh; };
    const PI = Math.PI, s = o.s ?? 1;
    const _hide = o.hide ? (m => { if (m && m.material) { m.material = m.material.clone(); m.material.visible = false; } return m; }) : (m => m);
    for (let i = 0; i < (o.plates ?? 50); i++) { const h = hit(); if (!h) continue; const w = (0.2 + R() * 0.3) * s, d = (0.35 + R() * 0.5) * s;
      const m = put(k.box(w, 0.05 * s, d, Array.isArray(h.mat) ? gun : h.mat), h, 0.02 * s); m.rotation.set(m.rotation.x, m.rotation.y, m.rotation.z);
      if (R() < 0.5) for (let j = 0; j < 4; j++) { const r = k.ball(0.035 * s, gun, { ws: 5, hs: 4 }); r.position.set((j & 1 ? 0.4 : -0.4) * w, 0.04 * s, (j & 2 ? 0.4 : -0.4) * d).applyMatrix4(new THREE.Matrix4().compose(m.position, m.quaternion, new THREE.Vector3(1, 1, 1))); } }
    for (let i = 0; i < (o.rivets ?? 60); i++) { let h = null; for (let t = 0; t < 8 && !h; t++) { const c = hit(); if (c && !blockedHit(c)) h = c; } if (!h) continue; put(k.ball(0.045 * s, gun, { ws: 5, hs: 4 }), h, 0.01); }   // t1556u: also skip hits that land behind a noDetail mesh (ports)
    for (let i = 0; i < (o.vents ?? 10); i++) { const h = hit(); if (!h) continue; const m = _hide(put(k.box(0.5 * s, 0.05 * s, 0.32 * s, dark), h, 0.02 * s));
      for (let j = 0; j < 4; j++) { const b = _hide(k.box(0.42 * s, 0.03 * s, 0.03 * s, j === 1 && o.ventGlow ? lit : gun)); b.position.set(0, 0.035 * s, (-0.12 + j * 0.08) * s).applyMatrix4(new THREE.Matrix4().compose(m.position, m.quaternion, new THREE.Vector3(1, 1, 1))); b.quaternion.copy(m.quaternion); } }
    for (let i = 0; i < (o.lights ?? 14); i++) { const h = hit(); if (!h) continue; const m = _hide(put(k.box(0.08 * s, 0.05 * s, (0.25 + R() * 0.4) * s, lit), h, 0.03 * s));  }
    for (let i = 0; i < (o.spikes ?? 0); i++) { const h = hit(); if (!h) continue; const dd = h.n.clone().add(new THREE.Vector3(0, 0, 0.8)).normalize(); k.spike(h.p.toArray(), dd.toArray(), (0.3 + R() * 0.5) * s, 0.07 * s, o.spikeMat === 'host' ? h.mat : gun, 5); }
  };
}
addDetail(1, { plates: 0, rivets: 0, vents: 0, lights: 0, spikes: 40, spikeMat: 'host' });
addDetail(2, { plates: 25, rivets: 0, vents: 4, lights: 8, gun: 0x1a1a20, s: 0.8 });
addDetail(3, { plates: 0, rivets: 30, vents: 0, lights: 0 });   // t1601u / t1590u: две верхние светящиеся черты сняты
addDetail(4, { plates: 18, rivets: 30, vents: 4, lights: 8, s: 0.8 });
addDetail(5, { plates: 0, rivets: 0, vents: 6, lights: 16, ventGlow: true, hide: true });   // t1585u: вставки/бруски addDetail не рисуются, в хитбоксе остаются
addDetail(6, { plates: 30, rivets: 40, vents: 4, lights: 14 });
addDetail(7, { plates: 0, rivets: 25, vents: 0, lights: 6, gun: 0x2a2620 });
addDetail(10, { plates: 0, rivets: 30, vents: 0, lights: 10 });
addDetail(13, { plates: 60, rivets: 70, vents: 12, lights: 18, ventGlow: true });
addDetail(14, { plates: 10, rivets: 20, vents: 2, lights: 6, s: 0.8 });
addDetail(16, { plates: 0, rivets: 0, vents: 3, lights: 8, s: 0.8, dark: 0xd4d8e2, gun: 0x9aa0b0 });   // t1344u: решётки на белой бумаге были почти чёрными (0x0e0f12) — «чёрная метка» на хвосте; места те же, цвет бумаги/шва
addDetail(18, { plates: 40, rivets: 40, vents: 8, lights: 10, s: 0.8 });
addDetail(19, { plates: 0, rivets: 40, vents: 4, lights: 0 });
addDetail(20, { plates: 0, rivets: 60, vents: 6, lights: 0, gun: 0x222428 });
addDetail(0, { plates: 34, rivets: 60, vents: 6, lights: 4, s: 0.55, gun: 0x2c2e34, accent: 0xbfe4ff });   // Needlefly (база)

// ---------- t1408u: мостики с экипажем, корабль внутри призрака, молнии короны Odin Spike (STAGING, не установлено) ----------
// Интерьеры — запечённый свет (MeshBasic + цвет вершин, свет считается на CPU один раз при сборке): ни одного нового THREE.Light в сцене,
//   шейдер дешёвый, на освещение остального мира не влияет. Всё одного материала слито в один меш: ~3–4 draw call на мостик.
// Интерьер висит в THREE.LOD (t1443u: порог 6 диагоналей, было 3; свой корабль всегда виден, чужие — 6/7.2 с гистерезисом; updateBridgeLod после финальной камеры).
// Детали интерьера помечены cap (addDetail их не видит) и вставляются ПОСЛЕ addDetail — клёпки/плиты остаются на прежних местах.
// t1408: варианты мостиков выбраны капитаном (t1408s6301) и зафиксированы в коде
const T1408_PICK = Object.freeze({ 19: 'B', 8: 'B', 6: 'B', 20: 'A', 15: 'B', 9: 'B' });
const T1408V = () => T1408_PICK;
let brAtlasTex = null;
const BR_CELLS = 4;   // атлас 4×4 экранов
function brAtlas() {
  if (brAtlasTex !== null) return brAtlasTex;
  if (typeof document === 'undefined') return (brAtlasTex = undefined) || null;
  const N = 1024, C = N / BR_CELLS, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
  const R = rng(14080), cy = '#00c4e8', cyL = '#7ef4ff', am = '#ffb43a', rd = '#ff3b4a', gn = '#5dff8a', vi = '#b07cff';
  const frame = (x, y, col = cy) => { g.fillStyle = '#04101a'; g.fillRect(x, y, C, C);
    const bg = g.createRadialGradient(x + C / 2, y + C / 2, 10, x + C / 2, y + C / 2, C * 0.75); bg.addColorStop(0, 'rgba(0,90,120,0.35)'); bg.addColorStop(1, 'rgba(0,10,20,0)'); g.fillStyle = bg; g.fillRect(x, y, C, C);
    g.strokeStyle = col; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, C - 12, C - 12); g.lineWidth = 1.5; g.strokeRect(x + 13, y + 13, C - 26, C - 26);
    g.fillStyle = col; g.fillRect(x + 6, y + 6, 40, 8); g.fillRect(x + C - 46, y + C - 14, 40, 8); };
  const label = (x, y, t, col = cyL, sz = 18) => { g.fillStyle = col; g.font = `bold ${sz}px monospace`; g.fillText(t, x, y); };
  const glyphs = (x, y, w, rows, col, lh = 13) => { g.fillStyle = col; for (let r = 0; r < rows; r++) { let cx = x; const lw = w * (0.4 + R() * 0.6); while (cx < x + lw) { const ww = 3 + R() * 14; g.fillRect(cx, y + r * lh, ww, 6); cx += ww + 4; } } };
  const cell = (i, f) => { const x = (i % BR_CELLS) * C, y = Math.floor(i / BR_CELLS) * C; g.save(); g.beginPath(); g.rect(x, y, C, C); g.clip(); f(x, y); g.restore(); };
  // 0 радар
  cell(0, (x, y) => { frame(x, y); const cx = x + C / 2, cyy = y + C / 2 + 8, r = C * 0.36; g.strokeStyle = 'rgba(0,196,232,0.7)'; g.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(cx, cyy, r * i / 4, 0, TAU); g.stroke(); }
    g.beginPath(); g.moveTo(cx - r, cyy); g.lineTo(cx + r, cyy); g.moveTo(cx, cyy - r); g.lineTo(cx, cyy + r); g.stroke();
    for (let i = 0; i < 40; i++) { const a = -0.9 - i * 0.02; g.strokeStyle = `rgba(0,255,220,${0.5 * (1 - i / 40)})`; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cyy); g.lineTo(cx + Math.cos(a) * r, cyy + Math.sin(a) * r); g.stroke(); }
    for (let i = 0; i < 9; i++) { const a = R() * TAU, d = R() * r * 0.9; g.fillStyle = i < 2 ? rd : (i < 4 ? am : gn); g.beginPath(); g.arc(cx + Math.cos(a) * d, cyy + Math.sin(a) * d, 5, 0, TAU); g.fill(); }
    label(x + 22, y + 38, 'SCAN · 1200'); });
  // 1 звёздная карта с маршрутом
  cell(1, (x, y) => { frame(x, y); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(220,240,255,${0.3 + R() * 0.7})`; g.fillRect(x + 20 + R() * (C - 40), y + 40 + R() * (C - 70), 2, 2); }
    const pts = [[0.15, 0.8], [0.32, 0.55], [0.55, 0.62], [0.7, 0.35], [0.86, 0.22]].map(([a, b]) => [x + a * C, y + b * C]);
    g.strokeStyle = am; g.lineWidth = 3; g.setLineDash([10, 6]); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); g.setLineDash([]);
    pts.forEach((p, i) => { g.fillStyle = i === pts.length - 1 ? rd : cyL; g.beginPath(); g.arc(p[0], p[1], i === pts.length - 1 ? 9 : 6, 0, TAU); g.fill(); });
    const pl = g.createRadialGradient(x + C * 0.3, y + C * 0.3, 4, x + C * 0.3, y + C * 0.3, 34); pl.addColorStop(0, '#ffd28a'); pl.addColorStop(1, '#7a3a10'); g.fillStyle = pl; g.beginPath(); g.arc(x + C * 0.3, y + C * 0.3, 30, 0, TAU); g.fill();
    label(x + 22, y + 38, 'NAV · SECTOR 7'); });
  // 2 схема корабля + статус
  cell(2, (x, y) => { frame(x, y); g.strokeStyle = cyL; g.lineWidth = 2.5; const cx = x + C * 0.38, c0 = y + C * 0.55;
    g.beginPath(); g.ellipse(cx, c0, 34, 86, 0, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(cx - 34, c0 + 20); g.lineTo(cx - 74, c0 + 70); g.lineTo(cx - 30, c0 + 60); g.moveTo(cx + 34, c0 + 20); g.lineTo(cx + 74, c0 + 70); g.lineTo(cx + 30, c0 + 60); g.stroke();
    g.fillStyle = 'rgba(93,255,138,0.45)'; g.fillRect(cx - 20, c0 - 40, 40, 30); g.fillStyle = 'rgba(255,59,74,0.6)'; g.fillRect(cx - 60, c0 + 50, 22, 14);
    for (let i = 0; i < 5; i++) { const v = 0.3 + R() * 0.7; g.fillStyle = '#0a2a36'; g.fillRect(x + C * 0.66, y + 60 + i * 34, 64, 14); g.fillStyle = v < 0.45 ? rd : (v < 0.7 ? am : gn); g.fillRect(x + C * 0.66, y + 60 + i * 34, 64 * v, 14); }
    label(x + 22, y + 38, 'HULL 98%'); });
  // 3 осциллограммы
  cell(3, (x, y) => { frame(x, y, vi); const cols = [cyL, vi, am]; for (let k2 = 0; k2 < 3; k2++) { g.strokeStyle = cols[k2]; g.lineWidth = 2.5; g.beginPath();
      const f = 2 + k2 * 1.7, ph = R() * 6; for (let i = 0; i <= 200; i++) { const t = i / 200, yy = y + 70 + k2 * 60 + Math.sin(t * f * TAU + ph) * 18 * (0.6 + 0.4 * Math.sin(t * 9)); i ? g.lineTo(x + 20 + t * (C - 40), yy) : g.moveTo(x + 20, yy); } g.stroke(); }
    label(x + 22, y + 38, 'FLUX', '#d8c0ff'); });
  // 4 столбики + цифры
  cell(4, (x, y) => { frame(x, y); for (let i = 0; i < 12; i++) { const h = 30 + R() * 140; g.fillStyle = i % 4 === 3 ? am : cy; g.fillRect(x + 24 + i * 18, y + C - 30 - h, 12, h); }
    label(x + 22, y + 38, 'XAH 0.1.8'); label(x + 130, y + 38, '+12.4', gn, 16); });
  // 5 лог
  cell(5, (x, y) => { frame(x, y); label(x + 22, y + 38, 'COMMS LOG'); glyphs(x + 22, y + 60, C - 44, 13, 'rgba(126,244,255,0.85)'); g.fillStyle = am; g.fillRect(x + 22, y + 60 + 13 * 6, 8, 8); });
  // 6 прицел
  cell(6, (x, y) => { frame(x, y, rd); const cx = x + C / 2, c0 = y + C / 2 + 10; g.strokeStyle = rd; g.lineWidth = 3;
    g.beginPath(); g.arc(cx, c0, 70, 0, TAU); g.stroke(); g.beginPath(); g.arc(cx, c0, 30, 0, TAU); g.stroke();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(cx + a * 40, c0 + b * 40); g.lineTo(cx + a * 95, c0 + b * 95); g.stroke(); }
    g.fillStyle = 'rgba(255,59,74,0.35)'; g.beginPath(); g.moveTo(cx, c0 - 18); g.lineTo(cx + 22, c0 + 14); g.lineTo(cx - 22, c0 + 14); g.fill();
    label(x + 22, y + 38, 'LOCK · GUARD', '#ff9aa2'); });
  // 7 скан планеты
  cell(7, (x, y) => { frame(x, y, am); const cx = x + C / 2, c0 = y + C / 2 + 12, r = 78; const pg = g.createRadialGradient(cx - 25, c0 - 25, 8, cx, c0, r); pg.addColorStop(0, '#ffcf7a'); pg.addColorStop(0.7, '#b0501a'); pg.addColorStop(1, '#3a1206');
    g.fillStyle = pg; g.beginPath(); g.arc(cx, c0, r, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,230,180,0.5)'; g.lineWidth = 1.2;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.ellipse(cx, c0, r, Math.abs(i) * 11 + 2, 0, 0, TAU); g.stroke(); }
    g.strokeStyle = am; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, c0, r * 1.4, 22, -0.3, 0, TAU); g.stroke(); label(x + 22, y + 38, 'PLANET SCAN', '#ffd9a0'); });
  // 8 тактическая гекс-сетка
  cell(8, (x, y) => { frame(x, y); const s = 18; for (let r2 = 0; r2 < 11; r2++) for (let c2 = 0; c2 < 8; c2++) { const hx = x + 30 + c2 * s * 1.75 + (r2 % 2) * s * 0.87, hy = y + 60 + r2 * s * 1.5 * 0.95;
      g.beginPath(); for (let k2 = 0; k2 < 6; k2++) { const a = k2 / 6 * TAU + PI6; g.lineTo(hx + Math.cos(a) * s * 0.9, hy + Math.sin(a) * s * 0.9); } g.closePath();
      const v = R(); g.fillStyle = v < 0.07 ? 'rgba(255,59,74,0.7)' : v < 0.16 ? 'rgba(255,180,58,0.55)' : v < 0.4 ? 'rgba(0,196,232,0.28)' : 'rgba(0,196,232,0.07)'; g.fill(); g.strokeStyle = 'rgba(0,196,232,0.6)'; g.lineWidth = 1; g.stroke(); }
    label(x + 22, y + 38, 'TACTICAL'); });
  // 9 циферблаты двигателей
  cell(9, (x, y) => { frame(x, y, am); for (let i = 0; i < 3; i++) { const cx = x + 50 + i * 78, c0 = y + 120; g.strokeStyle = '#3a2a10'; g.lineWidth = 9; g.beginPath(); g.arc(cx, c0, 30, PI * 0.75, PI * 2.25); g.stroke();
      const v = 0.3 + R() * 0.65; g.strokeStyle = v > 0.8 ? rd : am; g.beginPath(); g.arc(cx, c0, 30, PI * 0.75, PI * 0.75 + PI * 1.5 * v); g.stroke(); label(cx - 16, c0 + 6, String(Math.round(v * 99)), '#ffe0b0', 16); }
    glyphs(x + 22, y + 175, C - 44, 5, 'rgba(255,200,120,0.8)'); label(x + 22, y + 38, 'ENGINES', '#ffd9a0'); });
  // 10 тревога
  cell(10, (x, y) => { g.fillStyle = '#1a0306'; g.fillRect(x, y, C, C); for (let i = -6; i < 14; i++) { g.fillStyle = i % 2 ? '#5a0a12' : '#2a0408'; g.beginPath(); g.moveTo(x + i * 30, y + C); g.lineTo(x + i * 30 + 15, y + C); g.lineTo(x + i * 30 + 15 + C, y); g.lineTo(x + i * 30 + C, y); g.fill(); }
    g.fillStyle = 'rgba(10,0,2,0.75)'; g.fillRect(x + 20, y + 90, C - 40, 76); g.strokeStyle = rd; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, C - 12, C - 12); label(x + 50, y + 142, 'ALERT', '#ff5a68', 44); });
  // 11 связь: силуэт + волна
  cell(11, (x, y) => { frame(x, y, gn); g.fillStyle = 'rgba(93,255,138,0.25)'; g.beginPath(); g.arc(x + 80, y + 105, 30, 0, TAU); g.fill(); g.beginPath(); g.ellipse(x + 80, y + 185, 52, 40, 0, PI, TAU); g.fill();
    g.strokeStyle = gn; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 60; i++) { const t = i / 60, yy = y + 140 + Math.sin(t * 30) * 26 * Math.sin(t * PI); i ? g.lineTo(x + 140 + t * 95, yy) : g.moveTo(x + 140, yy); } g.stroke(); label(x + 22, y + 38, 'HAIL · MAG', '#b8ffcc'); });
  // 12 компас
  cell(12, (x, y) => { frame(x, y); const cx = x + C / 2, c0 = y + C / 2 + 12; g.strokeStyle = cy; g.lineWidth = 2; g.beginPath(); g.arc(cx, c0, 80, 0, TAU); g.stroke();
    for (let i = 0; i < 36; i++) { const a = i / 36 * TAU, l = i % 9 === 0 ? 16 : 7; g.beginPath(); g.moveTo(cx + Math.cos(a) * 80, c0 + Math.sin(a) * 80); g.lineTo(cx + Math.cos(a) * (80 - l), c0 + Math.sin(a) * (80 - l)); g.stroke(); }
    g.fillStyle = am; g.beginPath(); g.moveTo(cx, c0 - 64); g.lineTo(cx + 12, c0); g.lineTo(cx - 12, c0); g.fill(); g.fillStyle = cy; g.beginPath(); g.moveTo(cx, c0 + 64); g.lineTo(cx + 12, c0); g.lineTo(cx - 12, c0); g.fill(); label(x + 22, y + 38, 'HDG 214°'); });
  // 13 щиты
  cell(13, (x, y) => { frame(x, y, gn); const cx = x + C / 2, c0 = y + C / 2 + 14; for (let i = 0; i < 6; i++) { const a0 = i / 6 * TAU + 0.06, a1 = (i + 1) / 6 * TAU - 0.06;
      g.strokeStyle = i === 4 ? am : gn; g.lineWidth = 14; g.beginPath(); g.arc(cx, c0, 70, a0, a1); g.stroke(); } g.fillStyle = 'rgba(93,255,138,0.2)'; g.beginPath(); g.arc(cx, c0, 52, 0, TAU); g.fill(); label(cx - 30, c0 + 8, '86%', '#c8ffd8', 24); label(x + 22, y + 38, 'SHIELDS', '#b8ffcc'); });
  // 14 главный обзорный: туманность и цель
  cell(14, (x, y) => { const bg = g.createLinearGradient(x, y, x + C, y + C); bg.addColorStop(0, '#061428'); bg.addColorStop(0.6, '#2a1a4a'); bg.addColorStop(1, '#a04a9a'); g.fillStyle = bg; g.fillRect(x, y, C, C);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + R() * 0.7})`; g.fillRect(x + R() * C, y + R() * C, 2, 2); }
    g.strokeStyle = cy; g.lineWidth = 2; g.strokeRect(x + C * 0.55, y + C * 0.35, 54, 40); g.fillStyle = '#9ad8ff'; g.beginPath(); g.moveTo(x + C * 0.55 + 27, y + C * 0.35 + 10); g.lineTo(x + C * 0.55 + 42, y + C * 0.35 + 30); g.lineTo(x + C * 0.55 + 12, y + C * 0.35 + 30); g.fill();
    g.strokeStyle = cy; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, C - 12, C - 12); label(x + 22, y + 38, 'TARGET · 840 m'); });
  // 15 клавиатура
  cell(15, (x, y) => { g.fillStyle = '#060b10'; g.fillRect(x, y, C, C); const cols = [cy, am, gn, rd, vi, '#e8f4ff']; for (let r2 = 0; r2 < 8; r2++) for (let c2 = 0; c2 < 8; c2++) { g.fillStyle = cols[Math.floor(R() * cols.length)]; g.globalAlpha = 0.35 + R() * 0.65; g.fillRect(x + 14 + c2 * 30, y + 14 + r2 * 30, 24, 24); } g.globalAlpha = 1; });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; return (brAtlasTex = t);
}
const PI6 = Math.PI / 6;
// Сборщик интерьера: примитивы → три слитых меша (корпус/мебель/экипаж — запечённый свет; экраны — атлас; свечения — аддитив).
class BrB {
  constructor(o = {}) { this.lamps = o.lamps || []; this.amb = o.amb ?? 0.3; this.sky = o.sky ?? 0x8ab0d0; this.B = { P: [], C: [] }; this.S = { P: [], U: [], C: [] }; this.G = { P: [], C: [] }; this.M = new THREE.Matrix4(); this.st = []; this.tris = 0; }
  push(p, r, s) { this.st.push(this.M.clone()); const m = new THREE.Matrix4().compose(V3(p || [0, 0, 0]), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]), 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : V3(s || [1, 1, 1])); this.M.multiply(m); return this; }
  pop() { this.M = this.st.pop(); return this; }
  _m(p, r, s) { return this.M.clone().multiply(new THREE.Matrix4().compose(V3(p || [0, 0, 0]), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]), 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : V3(s || [1, 1, 1]))); }
  _shade(px, nn, col, emit) {
    const c = new THREE.Color(col), o = [0, 0, 0], sky = new THREE.Color(this.sky);
    const hemi = this.amb * (0.55 + 0.45 * nn.y); o[0] = c.r * sky.r * hemi; o[1] = c.g * sky.g * hemi; o[2] = c.b * sky.b * hemi;
    for (const L of this.lamps) { const dx = L.p[0] - px.x, dy = L.p[1] - px.y, dz = L.p[2] - px.z, d = Math.hypot(dx, dy, dz) + 1e-6, nd = (nn.x * dx + nn.y * dy + nn.z * dz) / d;
      const w = Math.max(0, (nd + (L.wrap ?? 0.25)) / (1 + (L.wrap ?? 0.25))), at = Math.pow(Math.max(0, 1 - d / L.r), 2) * L.i; const lc = L.cc || (L.cc = new THREE.Color(L.c));
      o[0] += c.r * lc.r * w * at; o[1] += c.g * lc.g * w * at; o[2] += c.b * lc.b * w * at; }
    if (emit) { o[0] += c.r * emit; o[1] += c.g * emit; o[2] += c.b * emit; }
    return o;
  }
  geo(g, col, p, r, s, o = {}) {
    const G = g.index ? g.toNonIndexed() : g; G.applyMatrix4(this._m(p, r, s)); if (!G.attributes.normal) G.computeVertexNormals();
    const pos = G.attributes.position, nor = G.attributes.normal, v = new THREE.Vector3(), n = new THREE.Vector3(), dst = o.to === 'glow' ? this.G : this.B;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i).normalize(); dst.P.push(v.x, v.y, v.z);
      if (o.to === 'glow') { const c = new THREE.Color(col); const a = o.a ?? 1; dst.C.push(c.r * a, c.g * a, c.b * a); } else dst.C.push(...this._shade(v, n, col, o.emit || 0)); }
    this.tris += pos.count / 3; if (G !== g) g.dispose(); return this;
  }
  box(w, h, d, col, p, r, o) { return this.geo(new THREE.BoxGeometry(w, h, d), col, p, r, null, o); }
  cyl(r0, r1, h, col, p, r, o = {}) { return this.geo(new THREE.CylinderGeometry(r0, r1, h, o.seg || 10, 1, !!o.open), col, p, r, o.s, o); }
  ball(rad, col, p, s, o = {}) { return this.geo(new THREE.SphereGeometry(rad, o.ws || 10, o.hs || 8, 0, TAU, o.th0 || 0, o.th || PI), col, p, null, s, o); }
  // цилиндр-сегмент между двумя точками (в текущей системе push)
  seg(a, b, r0, r1, col, o = {}) { const A = V3(a), Bv = V3(b), d = Bv.clone().sub(A), L = d.length(); if (L < 1e-5) return this;
    const g = new THREE.CylinderGeometry(r1, r0, L, o.seg || 8, 1, false); g.translate(0, L / 2, 0); const q = new THREE.Quaternion().setFromUnitVectors(YUP, d.normalize());
    g.applyQuaternion(q); g.translate(A.x, A.y, A.z); return this.geo(g, col, null, null, null, o); }
  screen(w, h, cellI, p, r, o = {}) {
    const g = new THREE.PlaneGeometry(w, h); g.applyMatrix4(this._m(p, r)); const pos = g.attributes.position, uv = g.attributes.uv, cx = cellI % BR_CELLS, cy2 = Math.floor(cellI / BR_CELLS), b = o.b ?? 1, ins = 0.004;
    const idx = g.index.array; for (const i of idx) { this.S.P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); const u = uv.getX(i), vv = uv.getY(i);
      this.S.U.push((cx + ins + u * (1 - 2 * ins)) / BR_CELLS, 1 - (cy2 + ins + (1 - vv) * (1 - 2 * ins)) / BR_CELLS); this.S.C.push(b, b, b); }
    this.tris += 2; g.dispose();
    if (o.halo !== false) { const hc = o.halo || 0x00c4e8; this.geo(new THREE.PlaneGeometry(w * 1.14, h * 1.14).translate(0, 0, -Math.max(w, h) * 0.02), hc, p, r, null, { to: 'glow', a: o.ha ?? 0.16 }); }
    return this;
  }
  glow(geoOrSize, col, p, r, a = 1) { const g = Array.isArray(geoOrSize) ? new THREE.PlaneGeometry(geoOrSize[0], geoOrSize[1]) : geoOrSize; return this.geo(g, col, p, r, null, { to: 'glow', a }); }
  build(o = {}) {
    const grp = new THREE.Group(); grp.name = o.name || 't1408-interior';
    const mk = (P, extra) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); for (const [k2, v, n] of extra) g.setAttribute(k2, new THREE.Float32BufferAttribute(v, n)); g.computeBoundingBox(); g.computeBoundingSphere(); return g; };
    if (this.B.P.length) { const m = new THREE.Mesh(mk(this.B.P, [['color', this.B.C, 3]]), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.userData.cap = true; m.userData.interior = 'body'; grp.add(m); }
    if (this.S.P.length) { const m = new THREE.Mesh(mk(this.S.P, [['uv', this.S.U, 2], ['color', this.S.C, 3]]), new THREE.MeshBasicMaterial({ map: brAtlas(), vertexColors: true, toneMapped: false, side: THREE.DoubleSide }));
      m.userData.cap = true; m.userData.interior = 'screens'; grp.add(m); }
    if (this.G.P.length) { const m = new THREE.Mesh(mk(this.G.P, [['color', this.G.C, 3]]), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.userData.cap = true; m.userData.fxOnly = true; m.userData.interior = 'glow'; m.renderOrder = 1; grp.add(m); }
    grp.userData.tris = Math.round(this.tris); grp.userData.drawCalls = grp.children.length; grp.traverse(x => { x.frustumCulled = false; }); return grp;
  }
}
// t1443u: интерьер LOD. Native/fallback порог — 6 диагоналей корпуса (было 3).
// Свой корабль: рубка всегда видна и анимируется (форсаж и зум не прячут).
// Чужие: показать ближе 6 диагоналей, спрятать дальше 7.2 — гистерезис, без мерцания у порога.
const BR_LOD_DIAG = 6, BR_LOD_PEER_SHOW = 6, BR_LOD_PEER_HIDE = 7.2;
const _brLodWp = new THREE.Vector3();
export function updateBridgeLod(outer, cam, isOwn) {
  if (!outer || !cam) return;
  const diag = (outer.userData && outer.userData.hullDiag) || TARGET_LEN;
  const cp = cam.position;
  outer.traverse(o => {
    if (!o.isLOD || !o.userData || !o.userData.lodDiag) return;
    o.autoUpdate = false;
    let on;
    if (isOwn) on = true;
    else {
      o.getWorldPosition(_brLodWp);
      const d = _brLodWp.distanceTo(cp);
      const showD = diag * (o.userData.lodPeerShow ?? BR_LOD_PEER_SHOW);
      const hideD = diag * (o.userData.lodPeerHide ?? BR_LOD_PEER_HIDE);
      on = o.userData.lodOn;
      if (on === undefined) on = d <= showD;
      else if (on && d > hideD) on = false;
      else if (!on && d <= showD) on = true;
    }
    o.userData.lodOn = on;
    if (o.levels[0] && o.levels[0].object) o.levels[0].object.visible = on;
    if (o.levels[1] && o.levels[1].object) o.levels[1].object.visible = !on;
  });
}
// LOD-обёртка: уровень 0 — интерьер, дальше — пусто. dist — в диагоналях корпуса (buildNftShip переводит в мировые единицы).
function brLOD(root, grp, at, diagK = BR_LOD_DIAG) { const L = new THREE.LOD(); L.addLevel(grp, 0); L.addLevel(new THREE.Object3D(), 1e9); L.autoUpdate = false; L.userData.lodDiag = diagK; L.userData.lodOn = true; L.userData.cap = true; L.userData.fxOnly = true;
  if (at) L.position.set(...at); root.add(L); return L; }
// ---- мебель и экипаж (единица = рост стоящего человека) ----
const BR_SUITS = { cap: [0xf2f0ea, 0xd8a838], ops: [0x1e6a8a, 0x00c4e8], eng: [0xc8641e, 0xffb43a], sec: [0x8a1a22, 0xff3b4a], sci: [0x4a3a8a, 0xb07cff], med: [0xe8eef2, 0x5dff8a], blk: [0x22252c, 0x00c4e8] };
const BR_SKIN = [0xf1c8a8, 0xc8916a, 0x8a5a3a, 0x5a3a26, 0xe0b090, 0xb8d8a0];
function brChair(B, o = {}) { const c = o.col ?? 0x2a2e36, a = o.acc ?? 0x00c4e8, big = o.big ? 1.25 : 1;
  B.cyl(0.025, 0.035, 0.22, 0x4a4e58, [0, 0.11, 0]); for (let i = 0; i < 5; i++) { const t = i / 5 * TAU; B.box(0.025, 0.02, 0.15, 0x3a3e46, [Math.sin(t) * 0.07, 0.012, Math.cos(t) * 0.07], [0, t, 0]); }
  B.box(0.26 * big, 0.05, 0.25, c, [0, 0.25, 0.02]); B.box(0.24 * big, 0.36 * big, 0.05, c, [0, 0.44 + (big - 1) * 0.15, -0.12], [-0.14, 0, 0]);
  B.box(0.16 * big, 0.09, 0.05, c, [0, 0.66 + (big - 1) * 0.3, -0.15], [-0.14, 0, 0]); B.box(0.2 * big, 0.012, 0.012, a, [0, 0.28, 0.145], null, { emit: 1.4 });
  for (const sx of [-1, 1]) { B.box(0.04, 0.03, 0.22, c, [sx * 0.15 * big, 0.37, 0.02]); B.box(0.035, 0.11, 0.035, 0x3a3e46, [sx * 0.15 * big, 0.31, -0.06]);
    if (o.big) { B.box(0.07, 0.02, 0.14, 0x14181e, [sx * 0.19 * big, 0.39, 0.05]); B.screen(0.06, 0.1, sx > 0 ? 15 : 12, [sx * 0.19 * big, 0.402, 0.05], [-PI / 2, 0, 0], { b: 1.1, halo: false }); } } }
// t1408u v2: экипаж — человекоподобные роботы в духе Optimus: белые/серебристые панели, чёрное глянцевое лицо-визор,
//   тонкие конечности с тёмными шарнирами, узкий торс. Роль — цветной акцент (полоса на груди, кант плеч, огонёк визора).
//   Низкополигонально: шарниры 8×6, конечности 6 граней, голова 10×8 (~700 треугольников на робота).
const BR_CHASSIS = [0xeef1f4, 0xeef1f4, 0xc4cad2, 0xeef1f4, 0x8a929c];
function brCrew(B, o = {}) {
  const acc = BR_SUITS[o.role || 'ops'][1], sit = o.pose === 'sit', h0 = sit ? 0.33 : 0.55;
  const W = o.chassis ?? BR_CHASSIS[(o.seed ?? (o.role || 'ops').length) % BR_CHASSIS.length], J = 0x16181d, Vz = 0x05070a, S6 = { seg: 6 }, J8 = { ws: 8, hs: 6 };
  const limb = (a, b, r0, r1) => B.seg(a, b, r0, r1, W, S6);
  // ноги: бедро/голень белые, колено и голеностоп — тёмные шарниры, стопа чёрная
  for (const sx of [-1, 1]) { let hip, knee, ank;
    if (sit) { hip = [sx * 0.06, 0.31, 0]; knee = [sx * 0.07, 0.31, 0.22]; ank = [sx * 0.07, 0.06, 0.25]; }
    else { const st = o.pose === 'lean' ? sx * 0.03 : (o.pose === 'step' ? (sx > 0 ? 0.06 : -0.03) : 0); hip = [sx * 0.06, 0.5, 0]; knee = [sx * 0.065, 0.26, 0.01 + (o.pose === 'step' && sx > 0 ? 0.06 : 0)]; ank = [sx * 0.065, 0.05, st]; }
    B.ball(0.036, J, hip, null, J8); limb(hip, knee, 0.042, 0.033); B.ball(0.03, J, knee, null, J8); limb(knee, ank, 0.032, 0.022); B.ball(0.022, J, ank, null, J8);
    B.box(0.055, 0.035, 0.12, Vz, [ank[0], 0.02, ank[2] + 0.03]); }
  // таз: белая пластина + тёмная поясница
  B.box(0.17, 0.07, 0.1, W, [0, h0 - 0.03, 0]);
  const lean = o.pose === 'lean' ? 0.12 : 0; B.push([0, h0, 0], [lean, 0, 0]);
  B.cyl(0.05, 0.06, 0.09, J, [0, 0.04, 0], null, { s: [1.1, 1, 0.8], seg: 8 });   // поясница
  B.cyl(0.095, 0.06, 0.17, W, [0, 0.165, 0], null, { s: [1.25, 1, 0.72], seg: 8 });   // грудная панель (узкая)
  B.box(0.11, 0.012, 0.012, J, [0, 0.12, 0.066]); B.box(0.008, 0.11, 0.012, J, [0, 0.19, 0.071]);   // швы панелей
  B.box(0.05, 0.014, 0.01, acc, [-0.045, 0.215, 0.074], null, { emit: 1.8 }); if (o.role === 'cap') B.box(0.05, 0.014, 0.01, 0xffd860, [0.045, 0.215, 0.074], null, { emit: 1.8 });
  B.box(0.06, 0.03, 0.05, J, [0, 0.235, -0.07]);   // «рюкзак»-батарея
  // руки
  const arm = (sx, e, w) => { const s0 = [sx * 0.125, 0.23, 0]; B.ball(0.04, J, s0, null, J8); B.ball(0.045, W, [sx * 0.13, 0.25, 0], [1, 0.7, 1], J8);
    limb(s0, e, 0.03, 0.024); B.ball(0.023, J, e, null, J8); limb(e, w, 0.024, 0.018); B.box(0.032, 0.05, 0.022, J, [w[0], w[1] - 0.012, w[2]]); };
  const P = o.arms || (sit ? 'console' : 'side');
  for (const sx of [-1, 1]) { const right = sx > 0;
    if (P === 'console') arm(sx, [sx * 0.16, 0.07, 0.1], [sx * 0.11, 0.06, 0.27]);
    else if (P === 'point' && right) arm(sx, [sx * 0.18, 0.27, 0.15], [sx * 0.22, 0.33, 0.33]);
    else if (P === 'tablet') arm(sx, [sx * 0.16, 0.07, 0.04], [sx * 0.07, 0.11, 0.19]);
    else if (P === 'hips') arm(sx, [sx * 0.21, 0.11, -0.03], [sx * 0.1, 0.01, 0.02]);
    else if (P === 'ear' && right) arm(sx, [sx * 0.19, 0.13, 0.05], [sx * 0.085, 0.35, 0.04]);
    else if (P === 'type') arm(sx, [sx * 0.17, 0.08, 0.12], [sx * 0.09, 0.12, 0.29]);
    else if (P === 'wave' && right) arm(sx, [sx * 0.24, 0.35, 0.02], [sx * 0.26, 0.5, 0.05]);
    else arm(sx, [sx * 0.15, 0.08, -0.01], [sx * 0.15, -0.07, 0.03]); }
  if (P === 'tablet') { B.box(0.12, 0.085, 0.01, 0x14181e, [0, 0.13, 0.21], [-0.7, 0, 0]); B.screen(0.105, 0.07, [2, 8, 13][(o.seed || 0) % 3], [0, 0.135, 0.217], [-0.7, 0, 0], { b: 1.2, halo: false }); }
  // шея и голова: белый гладкий шлем-яйцо, чёрный глянцевый визор во всё лицо, тонкая полоска-огонёк роли
  B.push([0, 0.3, 0], [o.nod || 0, o.turn || 0, 0]);
  B.cyl(0.018, 0.024, 0.06, J, [0, 0.02, 0], null, { seg: 6 });
  B.ball(0.066, W, [0, 0.105, -0.004], [0.86, 1.12, 1.0], { ws: 10, hs: 8 });
  B.ball(0.062, Vz, [0, 0.1, 0.012], [0.8, 0.86, 0.9], { ws: 10, hs: 6, th0: 0, th: PI });   // визор
  B.box(0.06, 0.006, 0.006, acc, [0, 0.112, 0.068], null, { emit: 1.4 });   // огонёк визора
  B.ball(0.008, 0xffffff, [0.02, 0.135, 0.062], null, { ws: 4, hs: 3, emit: 0.6 });   // блик глянца
  B.pop(); B.pop();
}
// пульт: оператор со стороны −z, экраны на задней кромке смотрят на оператора; top — наклонная панель с кнопками
function brConsole(B, o = {}) { const w = o.w ?? 0.5, h = o.h ?? 0.4, dd = o.d ?? 0.26, c = o.col ?? 0x262a32, a = o.acc ?? 0x00c4e8, R = rng(o.seed ?? 7);
  B.box(w, h * 0.92, dd * 0.7, c, [0, h * 0.46, dd * 0.12]); B.box(w * 1.02, 0.025, dd, 0x30343c, [0, h, 0], [0.32, 0, 0]);
  B.box(w * 0.98, 0.012, 0.012, a, [0, h * 0.2, -dd * 0.24], null, { emit: 1.4 });   // световая кромка у ног
  // кнопки и тумблеры: сетка на наклонной панели
  B.push([0, h + 0.015, 0], [0.32, 0, 0]);
  const cols = [0x00c4e8, 0xffb43a, 0x5dff8a, 0xff3b4a, 0xe8f4ff, 0xb07cff], nx = Math.max(4, Math.round(w / 0.045));
  for (let r = 0; r < 3; r++) for (let i = 0; i < nx; i++) { if (R() < 0.18) continue; const x = -w * 0.44 + (i + 0.5) * (w * 0.88 / nx), z = -dd * 0.38 + r * 0.04;
    if (R() < 0.75) B.box(0.026, 0.01, 0.026, cols[Math.floor(R() * cols.length)], [x, 0.005, z], null, { emit: 1.2 + R() * 1.2 }); else B.cyl(0.011, 0.013, 0.02, 0x8a929e, [x, 0.01, z], null, { seg: 8 }); }
  if (o.panel !== false) B.screen(w * 0.36, dd * 0.36, o.panel ?? 15, [w * 0.2, 0.004, dd * 0.18], [-PI / 2, 0, 0], { b: 1.1, halo: false });
  for (let i = 0; i < 3; i++) { B.box(0.008, 0.006, 0.07, 0x101216, [-w * 0.35 + i * 0.03, 0.004, dd * 0.16]); B.box(0.018, 0.016, 0.016, 0xd8e0ea, [-w * 0.35 + i * 0.03, 0.012, dd * 0.16 + (R() - 0.5) * 0.05]); }   // фейдеры
  B.pop();
  // экраны на задней кромке
  const sc = o.screens || [0]; const sw = Math.min(0.3, w / sc.length * 0.9);
  sc.forEach((cell, i) => { const x = (i - (sc.length - 1) / 2) * (w / sc.length), yaw = -x * (o.wrap ?? 1.4); const H = sw * 0.72;
    B.box(sw + 0.02, H + 0.02, 0.02, 0x14181e, [x, h + 0.06 + H / 2, dd * 0.48], [-0.12, yaw, 0]); B.box(0.02, 0.06, 0.02, 0x30343c, [x, h + 0.03, dd * 0.48]);
    B.screen(sw, H, cell, [x - Math.sin(yaw) * 0.012, h + 0.06 + H / 2, dd * 0.48 - 0.012], [0.12, yaw + PI, 0], { b: 1.15, halo: a });
    if (o.rear) B.screen(sw * 0.8, H * 0.7, (cell + 5) % 16 === 10 ? 13 : (cell + 5) % 16, [x + Math.sin(yaw) * 0.012, h + 0.06 + H / 2, dd * 0.48 + 0.012], [-0.12, yaw, 0], { b: 1.0, halo: a, ha: 0.1 }); });   // двусторонний монитор: со стороны окна — статус
}
// голостол: пьедестал, светящийся диск и голограмма (планета с кольцом либо схема корабля)
function brHolo(B, o = {}) { const r = o.r ?? 0.16, a = o.col ?? 0x00c4e8;
  B.cyl(r * 0.6, r * 0.8, 0.32, 0x262a32, [0, 0.16, 0]); B.cyl(r * 1.05, r * 0.95, 0.04, 0x30343c, [0, 0.34, 0], null, { seg: 20 }); B.cyl(r * 0.95, r * 0.95, 0.006, a, [0, 0.362, 0], null, { seg: 24, emit: 1.6 });
  B.glow(new THREE.CylinderGeometry(r * 0.9, r * 0.55, 0.3, 20, 1, true), a, [0, 0.52, 0], null, 0.22);
  if (o.kind === 'ship') { B.glow(new THREE.ConeGeometry(0.05, 0.22, 4), a, [0, 0.55, 0], [PI / 2, 0, 0], 0.9); B.glow(new THREE.BoxGeometry(0.2, 0.01, 0.06), a, [0, 0.55, 0.03], null, 0.7); }
  else { B.glow(new THREE.SphereGeometry(r * 0.42, 14, 10), o.planet ?? 0xffb43a, [0, 0.56, 0], null, 0.75); B.glow(new THREE.TorusGeometry(r * 0.7, 0.006, 4, 40), a, [0, 0.56, 0], [PI / 2 - 0.35, 0, 0], 1);
    B.glow(new THREE.TorusGeometry(r * 0.9, 0.004, 4, 40), a, [0, 0.56, 0], [PI / 2 + 0.5, 0.4, 0], 0.8); for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; B.glow(new THREE.SphereGeometry(0.012, 6, 4), i % 2 ? 0xff3b4a : 0x7ef4ff, [Math.cos(t) * r * 0.8, 0.56 + Math.sin(t * 2) * 0.05, Math.sin(t) * r * 0.8], null, 1); } }
}
// голографический экран в воздухе (без рамки, аддитив + экран атласа)
function brFloat(B, w, h, cell, p, r, col = 0x00c4e8) { B.screen(w, h, cell, p, r, { b: 0.95, halo: col, ha: 0.12 }); B.glow([w * 1.02, 0.006], col, [p[0], p[1] - h * 0.52, p[2]], r, 0.9); }

// кольцо приборных стоек по эллипсу (лицом к центру), gaps — углы проходов
function brRing(B, rx, rz, n, o = {}) { const gaps = o.gaps || [], cells = o.cells || [0, 1, 2, 3, 4, 5, 7, 8, 9, 11, 12, 13];
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * TAU; if (gaps.some(([a, w]) => { const d = Math.abs(((t - a) % TAU + TAU + PI) % TAU - PI); return d < w; })) continue;
    const seg = 2 * PI * Math.sqrt((rx * rx + rz * rz) / 2) / n;
    B.push([Math.sin(t) * rx, 0, Math.cos(t) * rz], [0, t, 0], o.s); brConsole(B, { w: seg / o.s * 0.92, h: o.h ?? 0.34, d: 0.22, screens: [cells[i % cells.length], cells[(i * 5 + 3) % cells.length]], seed: 100 + i, acc: o.acc, wrap: 0.6, panel: i % 3 ? 15 : (i % 2 ? 12 : 4) }); B.pop(); } }
// люстра экранов под верхним люком купола
function brChandelier(B, p, r, n, o = {}) { B.push(p); B.cyl(0.03, 0.03, o.len ?? 0.2, 0x3a3e46, [0, (o.len ?? 0.2) / 2, 0]); B.cyl(r * 0.5, r * 0.6, 0.04, 0x2a2e36, [0, 0, 0], null, { seg: 16 });
  B.glow(new THREE.RingGeometry(r * 0.48, r * 0.56, 24).rotateX(PI / 2), o.acc ?? 0x00c4e8, [0, -0.021, 0], null, 0.9);
  for (let i = 0; i < n; i++) { const t = i / n * TAU; B.push([Math.sin(t) * r, -0.06, Math.cos(t) * r], [0.55, t, 0]); B.box(o.w + 0.015, o.h + 0.015, 0.012, 0x14181e, [0, 0, -0.008]); B.screen(o.w, o.h, (o.cells || [0, 8, 13, 2, 1, 6, 9, 3])[i % 8], [0, 0, 0], null, { b: 1.15, halo: o.acc }); B.pop(); }
  B.pop(); }
// t1408 v2: объёмная комната-лофт. st = [{z, w, yF, yC}] по оси z; пол, потолок, наклонные борта (6-угольное сечение со скосами), нормали внутрь
function brRoom(B, st, o = {}) { const quads = [], sec = s => { const c = (s.yC - s.yF) * 0.22, wb = s.w * 0.88; return [[-wb, s.yF], [wb, s.yF], [s.w, s.yF + c], [s.w, s.yC - c], [s.w * 0.8, s.yC], [-s.w * 0.8, s.yC], [-s.w, s.yC - c], [-s.w, s.yF + c]]; };
  const cols = [o.floor, o.wall, o.wall, o.wall2 ?? o.wall, o.ceil ?? o.wall, o.wall2 ?? o.wall, o.wall, o.wall];
  for (let i = 0; i + 1 < st.length; i++) { const A = sec(st[i]), Bq = sec(st[i + 1]), za = st[i].z, zb = st[i + 1].z, cy = (st[i].yF + st[i].yC) / 2;
    for (let j = 0; j < 8; j++) { if (o.openCeil && j === 4) continue; const j2 = (j + 1) % 8, P = [[...A[j], za], [...A[j2], za], [...Bq[j2], zb], [...Bq[j], zb]];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...P[0], ...P[1], ...P[2], ...P[0], ...P[2], ...P[3]], 3)); g.computeVertexNormals();
      const n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0), c = new THREE.Vector3((P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2, 0);
      if (n.x * c.x + n.y * (c.y - cy) > 0) { const nn = g.attributes.normal; for (let q = 0; q < nn.count; q++) nn.setXYZ(q, -nn.getX(q), -nn.getY(q), -nn.getZ(q)); }
      B.geo(g, cols[j]); } }
  // рёбра-шпангоуты по сечениям
  if (o.ribs) for (let i = 1; i < st.length - 1; i++) { const S = sec(st[i]); for (let j = 1; j < 8; j++) { if (j === 0 || (o.openCeil && j === 4)) continue; const a = S[j], b = S[(j + 1) % 8], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      B.box(L, 0.035, 0.05, o.ribs, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, st[i].z], [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]); } }
  return sec; }
// интерполяция параметров лофта по z
function brAt(st, z, key) { if (z <= Math.min(st[0].z, st[st.length - 1].z) || z >= Math.max(st[0].z, st[st.length - 1].z)) { const e = Math.abs(z - st[0].z) < Math.abs(z - st[st.length - 1].z) ? st[0] : st[st.length - 1]; return e[key]; }
  for (let i = 0; i + 1 < st.length; i++) { const a = st[i], b = st[i + 1]; if ((z - a.z) * (z - b.z) <= 0) { const t = (z - a.z) / (b.z - a.z || 1); return a[key] + (b[key] - a[key]) * t; } } return st[0][key]; }
// проверка: углы сечений лофта (в координатах root) лежат внутри брони — луч от оси наружу должен встретить корпус дальше угла
function brRoomCheck(root, st, axisXY, skip) { const hull = []; root.traverse(o => { if (o.isMesh && o.visible && o.material && !o.material.transparent && !o.userData.fxOnly && !skip.some(s => s === o || (s.getObjectById && s.getObjectById(o.id)))) hull.push(o); });
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), rc = new THREE.Raycaster(), sides = hull.map(m => m.material.side); hull.forEach(m => { m.material.side = THREE.DoubleSide; });
  let worst = 9, bad = 0; for (const S of st) { const c = (S.yC - S.yF) * 0.22; for (const [x, y] of [[S.w * 0.88, S.yF], [S.w, S.yF + c], [S.w, S.yC - c], [S.w * 0.8, S.yC]]) for (const sx of [-1, 1]) {
      const o0 = new THREE.Vector3(axisXY[0], axisXY[1], S.z), p = new THREE.Vector3(sx * x, y, S.z), d = p.clone().sub(o0), L = d.length(); d.normalize();
      rc.set(o0.clone().applyMatrix4(root.matrixWorld), d.clone().transformDirection(root.matrixWorld)); const h = rc.intersectObjects(hull, false)[0];
      const r = h ? h.point.clone().applyMatrix4(inv).sub(o0).length() - L : -1; worst = Math.min(worst, r); if (r < 0.02) bad++; } }
  hull.forEach((m, i) => { m.material.side = sides[i]; }); return { minClearance: +worst.toFixed(3), cornersTooClose: bad }; }
// подогнать сечения лофта под броню: каждый угол не ближе margin к корпусу (лучи от оси наружу), сечение масштабируется целиком
function brRoomFit(root, st, axisXY, margin = 0.08) { const hull = []; root.traverse(o => { if (o.isMesh && o.visible && o.material && !o.material.transparent && !o.userData.fxOnly) hull.push(o); });
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), rc = new THREE.Raycaster(), sides = hull.map(m => m.material.side); hull.forEach(m => { m.material.side = THREE.DoubleSide; });
  for (const S of st) { let f = 1; const c = (S.yC - S.yF) * 0.22;
    for (const [x, y] of [[S.w * 0.88, S.yF], [S.w, S.yF + c], [S.w, S.yC - c], [S.w * 0.8, S.yC]]) for (const sx of [-1, 1]) {
      const o0 = new THREE.Vector3(axisXY[0], axisXY[1], S.z), d = new THREE.Vector3(sx * x - axisXY[0], y - axisXY[1], 0), L = d.length(); d.normalize();
      rc.set(o0.clone().applyMatrix4(root.matrixWorld), d.clone().transformDirection(root.matrixWorld)); const h = rc.intersectObjects(hull, false)[0];
      if (h) f = Math.min(f, (h.point.clone().applyMatrix4(inv).sub(o0).length() - margin) / L); }
    if (f < 1) { S.w = axisXY[0] + (S.w) * f; S.yC = axisXY[1] + (S.yC - axisXY[1]) * f; S.yF = axisXY[1] + (S.yF - axisXY[1]) * f; S.fit = +f.toFixed(3); } }
  hull.forEach((m, i) => { m.material.side = sides[i]; }); return st; }

// навесить сборку ПОСЛЕ базового корпуса и addDetail (порядок R() и лучей деталей не меняется)
function t1408After(id, f) { const base = SHIPS[id]; SHIPS[id] = k => { base(k); const n0 = k.root.children.length; f(k); for (const o of k.root.children.slice(n0)) o.traverse(x => { if (x.isMesh || x.isPoints) x.userData.cap = true; }); }; }
// вырезать окно: всё, что внутри выпуклой призмы planes (в координатах root: n·p + d ≤ 0 внутри), удаляется из непрозрачных мешей-детей root
function t1408Cut(root, planes, keep = () => true) {
  const out = []; const bbP = new THREE.Box3();
  for (const m of root.children.slice()) { if (!m.isMesh || !m.geometry || !keep(m)) continue; const mt = m.material; if (!mt || mt.transparent || mt.blending === THREE.AdditiveBlending) continue;
    m.updateMatrix(); const M = m.matrix, e = M.elements, g = m.geometry, names = Object.keys(g.attributes).filter(n => ['position', 'normal', 'uv'].includes(n));
    const LP = planes.map(([nx, ny, nz, d]) => [e[0] * nx + e[1] * ny + e[2] * nz, e[4] * nx + e[5] * ny + e[6] * nz, e[8] * nx + e[9] * ny + e[10] * nz, nx * e[12] + ny * e[13] + nz * e[14] + d]);
    const pos = g.attributes.position, idx = g.index ? g.index.array : null, nT = idx ? idx.length / 3 : pos.count / 3, W = names.map(n => g.attributes[n].itemSize);
    const vtx = i => names.flatMap((n, k2) => { const a = g.attributes[n]; const r = []; for (let c = 0; c < W[k2]; c++) r.push(a.array[i * W[k2] + c]); return r; });
    const dist = (v, P) => P[0] * v[0] + P[1] * v[1] + P[2] * v[2] + P[3];
    let touched = false; const polys = [];
    for (let t = 0; t < nT; t++) { const tri = [0, 1, 2].map(j => vtx(idx ? idx[t * 3 + j] : t * 3 + j));
      // быстрый отказ: треугольник целиком снаружи одной плоскости
      if (LP.some(P => tri.every(v => dist(v, P) > 0))) { polys.push(tri); continue; }
      touched = true; let inside = tri;
      for (const P of LP) { const ins = [], outs = []; for (let i = 0; i < inside.length; i++) { const a = inside[i], b = inside[(i + 1) % inside.length], da = dist(a, P), db = dist(b, P);
          (da <= 0 ? ins : outs).push(a); if ((da <= 0) !== (db <= 0)) { const tt = da / (da - db), q = a.map((v, k2) => v + (b[k2] - v) * tt); ins.push(q); outs.push(q); } }
        if (outs.length >= 3) polys.push(outs); inside = ins; if (inside.length < 3) break; } }
    if (!touched) continue;
    const data = names.map(() => []);
    for (const poly of polys) for (let i = 1; i + 1 < poly.length; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) { let off = 0; W.forEach((w, k2) => { data[k2].push(...v.slice(off, off + w)); off += w; }); }
    const ng = new THREE.BufferGeometry(); names.forEach((n, k2) => ng.setAttribute(n, new THREE.Float32BufferAttribute(data[k2], W[k2])));
    if (ng.attributes.normal) ng.normalizeNormals(); ng.computeBoundingBox(); ng.computeBoundingSphere(); m.geometry = ng; m.userData.t1408cut = true; out.push(m); }
  return out;
}
// призма по многоугольнику [[x,y]] в плоскости XY, z0…z1
function t1408Prism(poly, z0, z1) { let ar = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; ar += a[0] * b[1] - b[0] * a[1]; } const ccw = ar > 0, P = [];
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; let nx = b[1] - a[1], ny = -(b[0] - a[0]); if (!ccw) { nx = -nx; ny = -ny; } const l = Math.hypot(nx, ny); nx /= l; ny /= l; P.push([nx, ny, 0, -(nx * a[0] + ny * a[1])]); }
  P.push([0, 0, -1, z0], [0, 0, 1, -z1]); return P; }
const brLamps = (pal, list) => list.map(([p, key, i, r]) => ({ p, c: pal[key], i, r }));
const BR_PAL = {
  A: { key: 0xcfefff, acc: 0x00c4e8, warm: 0x7ef4ff, floor: 0x2c323c, wall: 0x262c36, trim: 0x00c4e8, alert: 0x00c4e8, amb: 0.34, sky: 0x9ab8d8 },
  B: { key: 0xffd2a0, acc: 0xffb43a, warm: 0xff6a3a, floor: 0x30282a, wall: 0x2c2426, trim: 0xff8a3a, alert: 0xff3b4a, amb: 0.3, sky: 0xd8a890 },
  G: { key: 0xd8ffd8, acc: 0x5dff8a, warm: 0x9fe870, floor: 0x262c26, wall: 0x22281f, trim: 0x5dff8a, alert: 0x5dff8a, amb: 0.3, sky: 0xa8d8a8 },
  F: { key: 0xffc890, acc: 0xffb43a, warm: 0xff7a2a, floor: 0x2e2620, wall: 0x2a221c, trim: 0xff8a2a, alert: 0xff5a12, amb: 0.3, sky: 0xd8b088 },
  R: { key: 0xffb0b0, acc: 0xff3b4a, warm: 0xff2a3a, floor: 0x2a2224, wall: 0x241c1e, trim: 0xff2a3a, alert: 0xff2a3a, amb: 0.28, sky: 0xd89898 },
  C: { key: 0xd8f6ff, acc: 0x00c4e8, warm: 0x7ef4ff, floor: 0x2a3038, wall: 0x232a33, trim: 0x00c4e8, alert: 0xff2a3a, amb: 0.34, sky: 0xa0c0e0 },
};
// станция: кресло + член экипажа + пульт перед ним; локально лицом к +z, s — рост
function brStation(B, at, yaw, s, o = {}) {
  const bag = o.bag || B.bag;
  if (bag && o.crew !== false) { const p = new THREE.Vector3(at[0], at[1], at[2]).applyMatrix4(B.M); bag.push(Object.assign({ at: [p.x, p.y, p.z], yaw, s, pose: o.stand ? 'stand' : ((o.crew && o.crew.pose) || 'sit') }, o.crew || {})); }
  B.push(at, [0, yaw, 0], s);
  if (o.chair !== false) brChair(B, { big: o.big, acc: o.acc }); if (o.crew !== false && !bag) brCrew(B, Object.assign({ pose: o.stand ? 'stand' : 'sit' }, o.crew || {}));
  if (o.console !== false) { B.push([0, 0, o.cz ?? 0.5], [0, PI, 0]); brConsole(B, Object.assign({ acc: o.acc }, o.console || {})); B.pop(); }
  B.pop(); }
function brLive(bag, B, at, yaw, s, crew) { const p = new THREE.Vector3(at[0], at[1], at[2]).applyMatrix4(B.M); bag.push(Object.assign({ at: [p.x, p.y, p.z], yaw, s }, crew)); }
const PI = Math.PI;

// ===== 19 · Softshell: мостик под стеклянным куполом =====
// t1445u: экраны и приборы держатся внутри купола (кольцо 1.32×1.775, парящие экраны ближе к центру).
t1408After(19, k => {
  const V = T1408V()[19] || 'A', pal = BR_PAL[V === 'B' ? 'B' : 'A'];
  // купол прозрачнее: видно мостик. depthWrite false — не режет аддитив интерьера; renderOrder после интерьера
  k.root.traverse(m => { if (m.isMesh && m.material && m.material.transparent && m.material.opacity === 0.75 && m.material.emissive && m.material.emissive.getHex() === 0x2ab8a8) {
    if (!m.material.userData.t1408) { m.material = m.material.clone(); m.material.userData.t1408 = true; m.material.opacity = 0.2; m.material.emissiveIntensity = 0.12; m.material.roughness = 0.02; m.material.depthWrite = false; m.material.envMapIntensity = 1.4; } m.renderOrder = 3; } });
  const F = [0, 2.72, 1.3], s = 0.52;   // пол мостика, рост экипажа
  const B = new BrB({ amb: pal.amb, sky: pal.sky, lamps: brLamps(pal, [[[0, 3.35, 1.3], 'key', 1.3, 2.3], [[0, 3.05, -0.2], 'acc', 0.9, 1.3], [[-1.25, 3.0, 0.6], 'warm', 0.7, 1.1], [[1.25, 3.0, 0.6], 'warm', 0.7, 1.1], [[0, 3.0, 2.6], 'acc', 0.7, 1.2]]) });
  B.bag = []; B.push(F);
  // палуба: эллипс, ступень-подиум капитана, кольцевые швы, плинтус до корпуса
  B.geo(new THREE.CircleGeometry(1, 48).rotateX(-PI / 2), pal.floor, [0, 0, 0], null, [1.82, 1, 2.42]);
  B.geo(new THREE.CylinderGeometry(1, 1, 0.7, 48, 1, true), pal.wall, [0, -0.35, 0], null, [1.8, 1, 2.4]);
  for (let i = 0; i < 12; i++) { const t = i / 12 * TAU; B.box(0.012, 0.004, 1.0, 0x3a424e, [Math.sin(t) * 0.85, 0.003, Math.cos(t) * 1.25], [0, t, 0]); }   // радиальные швы палубы
  // t1445u: кольцо пультов вписано в эллипсоид купола (центр [0,2.15,1.3], полуоси 1.92/1.52/2.56, запас ~0.06) — мониторы больше не выходят сквозь стекло
  brRing(B, 1.32, 1.775, 16, { s, acc: pal.acc, gaps: [[PI, 0.32], [0, 0.22]] });
  brChandelier(B, [0, 0.66, 0], 0.26, 8, { w: 0.15, h: 0.1, acc: pal.acc, len: 0.24 });
  for (const rr of [0.55, 1.15]) B.glow(new THREE.RingGeometry(rr - 0.012, rr, 48).rotateX(-PI / 2), pal.trim, [0, 0.004, 0], null, 0.55);
  B.geo(new THREE.CylinderGeometry(0.42, 0.46, 0.06, 32), 0x3a404a, [0, 0.03, 0.15]); B.glow(new THREE.RingGeometry(0.44, 0.455, 32).rotateX(-PI / 2), pal.acc, [0, 0.064, 0.15], null, 1);
  for (let i = 0; i < 14; i++) { const t = (i + 0.5) / 14 * TAU; B.box(0.06, 0.012, 0.025, pal.trim, [Math.sin(t) * 1.68, 0.008, Math.cos(t) * 2.24], [0, t, 0], { emit: 1.6 }); }
  // передний ряд: пилот, штурман, связист
  brStation(B, [0, 0, -1.05], PI, s, { acc: pal.acc, crew: { role: 'ops', hair: 'helmet', headset: true, skin: BR_SKIN[1] }, console: { w: 0.7, screens: [14, 0, 12], seed: 1, panel: 15 } });
  brStation(B, [-0.62, 0, -0.85], PI + 0.45, s, { acc: pal.acc, crew: { role: 'sci', hair: 'bun', skin: BR_SKIN[0], hairCol: 0x8a3a1a, turn: 0.3 }, console: { w: 0.55, screens: [1, 7], seed: 2 } });
  brStation(B, [0.62, 0, -0.85], PI - 0.45, s, { acc: pal.acc, crew: { role: 'eng', hair: 'short', headset: true, skin: BR_SKIN[3], arms: 'type' }, console: { w: 0.55, screens: [5, 11], seed: 3 } });
  // голоэкраны над передним пультом
  // t1445u: парящие экраны над передним пультом опущены и сдвинуты к центру, размер прежний
  brFloat(B, 0.42, 0.24, 8, [0, 0.50, -1.22], [-0.15, PI, 0], pal.acc); brFloat(B, 0.26, 0.17, 3, [-0.40, 0.48, -1.15], [-0.12, PI + 0.5, 0], pal.acc); brFloat(B, 0.26, 0.17, 6, [0.40, 0.48, -1.15], [-0.12, PI - 0.5, 0], 0xff3b4a);
  // капитан на подиуме
  B.push([0, 0.06, 0.2], [0, PI, 0], s); brChair(B, { big: true, acc: 0xd8a838 }); B.pop();
  brLive(B.bag, B, [0, 0.06, 0.2], PI, s, { pose: 'sit', role: 'cap', hair: 'short', hairCol: 0xb8b8c0, skin: BR_SKIN[4], arms: 'point' });
  // бортовые посты: тактика (стоя) слева, инженер справа
  brStation(B, [-1.25, 0, 0.35], -PI / 2, s, { stand: true, chair: false, acc: pal.acc, cz: 0.32, crew: { role: 'sec', hair: 'mohawk', skin: BR_SKIN[2], arms: 'type' }, console: { w: 0.6, h: 0.55, screens: [6, 8, 13], seed: 4 } });
  brStation(B, [1.25, 0, 0.45], PI / 2, s, { acc: pal.acc, crew: { role: 'eng', hair: 'robot', arms: 'console' }, console: { w: 0.6, screens: [9, 2, 4], seed: 5 } });
  // кормовой голостол: учёный-пришелец и медик с планшетом
  B.push([0, 0, 1.25], null, s); brHolo(B, { r: 0.2, col: pal.acc, planet: V === 'B' ? 0xff6a3a : 0xffb43a }); B.pop();
  brLive(B.bag, B, [0.33, 0, 1.25], -PI / 2 - 0.3, s, { pose: 'stand', role: 'sci', hair: 'alien', skin: BR_SKIN[5], arms: 'point' });
  brLive(B.bag, B, [-0.33, 0, 1.3], PI / 2 + 0.4, s, { pose: 'stand', role: 'med', hair: 'long', hairCol: 0x1a1210, skin: BR_SKIN[2], arms: 'tablet', seed: 2 });
  // кормовая стойка с экранами
    B.pop();
  const g = B.build({ name: 't1408-softshell-bridge' }); const L = brLOD(k.root, g, null);
  t1438AttachLife(k.rec, g, L, { amb: B.amb, sky: B.sky, lamps: B.lamps }, B.bag);
  k.rec.t1408 = Object.assign(k.rec.t1408 || {}, { bridge: { tris: g.userData.tris, dc: g.userData.drawCalls }, anchor: [0, 2.95, 1.3], crew: B.bag.length });
});

// ===== 20 · Orbit Disc: мостик под тёмным куполом тарелки =====
t1408After(20, k => {
  const V = T1408V()[20] || 'A', pal = BR_PAL[V === 'B' ? 'C' : 'F'];
  k.root.traverse(m => { if (m.isMesh && m.material && m.material.transparent && Math.abs(m.material.opacity - 0.92) < 1e-6) {
    m.material = m.material.clone(); m.material.opacity = V === 'B' ? 0.16 : 0.3; m.material.color.setHex(V === 'B' ? 0x24303e : 0x2a2a30); m.material.emissiveIntensity = 0.1; m.material.depthWrite = false; m.material.roughness = 0.03; m.material.envMapIntensity = 1.5; m.renderOrder = 3; } });
  const s = 0.42;
  const B = new BrB({ amb: pal.amb, sky: pal.sky, lamps: brLamps(pal, [[[0, 1.5, 0], 'key', 1.2, 1.8], [[0, 1.0, -1.2], 'acc', 0.9, 1.0], [[-1.1, 1.0, 0.1], 'warm', 0.6, 0.9], [[1.1, 1.0, 0.1], 'warm', 0.6, 0.9], [[0, 1.05, 1.3], 'acc', 0.6, 0.9]]) });
  B.bag = []; B.push([0, 0.872, 0]);
  B.geo(new THREE.CircleGeometry(1, 48).rotateX(-PI / 2), pal.floor, [0, 0, 0], null, [1.55, 1, 1.78]);
  for (const rr of [0.45, 0.95, 1.38]) B.glow(new THREE.RingGeometry(rr - 0.01, rr, 48).rotateX(-PI / 2), pal.trim, [0, 0.003, 0], null, 0.5);
  brRing(B, 1.36, 1.58, 18, { s: s * 0.85, h: 0.3, acc: pal.acc, gaps: [[PI, 0.26], [0, 0.2]] });
  brChandelier(B, [0, 0.62, 0.0], 0.22, 8, { w: 0.13, h: 0.085, acc: pal.acc, len: 0.25 });
  // центральная колонна-голопроектор и кольцевой поручень
  B.push([0, 0, 0.5], null, s); brHolo(B, { r: 0.22, col: pal.acc, kind: 'ship' }); B.pop();
  B.geo(new THREE.CylinderGeometry(0.3, 0.33, 0.05, 32), 0x3a3a42, [0, 0.025, -0.05]);
  B.push([0, 0.05, -0.05], [0, PI, 0], s); brChair(B, { big: true, acc: 0xd8a838 }); B.pop();
  brLive(B.bag, B, [0, 0.05, -0.05], PI, s, { pose: 'sit', role: 'cap', hair: 'long', hairCol: 0xe8e0d0, skin: BR_SKIN[0], arms: 'console', nod: 0.1 });
  // передний пост пилотов
  brStation(B, [-0.3, 0, -0.72], PI, s, { acc: pal.acc, crew: { role: 'blk', hair: 'helmet', headset: true, skin: BR_SKIN[1] }, console: { w: 0.62, screens: [14, 12], seed: 11 } });
  brStation(B, [0.3, 0, -0.72], PI, s, { acc: pal.acc, crew: { role: 'ops', hair: 'short', skin: BR_SKIN[3], turn: -0.4, arms: 'type' }, console: { w: 0.62, screens: [0, 1], seed: 12 } });
  // кольцо бортовых постов лицом наружу
  const ring = [[-0.78, -0.3, -PI / 2 - 0.25, 'sec', 'mohawk', [6, 8]], [0.78, -0.3, PI / 2 + 0.25, 'sci', 'alien', [7, 3]], [-0.75, 0.55, -PI / 2 + 0.45, 'eng', 'bun', [9, 2]], [0.75, 0.55, PI / 2 - 0.45, 'med', 'robot', [13, 5]]];
  ring.forEach(([x, z, yaw, role, hair, scr], i) => brStation(B, [x, 0, z], yaw, s, { acc: pal.acc, cz: 0.42, crew: { role, hair, skin: BR_SKIN[(i * 2 + 1) % 6], hairCol: [0x2a1a10, 0x6a3a1a, 0xd8c070, 0x101010][i], headset: i % 2 === 0, arms: i === 2 ? 'ear' : 'console' }, console: { w: 0.55, h: 0.36, screens: scr, seed: 20 + i } }));
  // кормовой стоячий пост: инженер у щитовой
  brStation(B, [0, 0, 1.0], 0, s, { stand: true, chair: false, acc: pal.acc, cz: 0.3, crew: { role: 'eng', hair: 'short', hairCol: 0x8a8a8a, skin: BR_SKIN[2], arms: 'type' }, console: { w: 0.9, h: 0.5, screens: [10, 4, 11], seed: 30 } });
  // светящиеся полосы по стыку купола и пола
  for (let i = 0; i < 32; i++) { const t = (i + 0.5) / 32 * TAU; B.box(0.07, 0.01, 0.02, pal.trim, [Math.sin(t) * 1.48, 0.006, Math.cos(t) * 1.7], [0, t, 0], { emit: 1.8 }); }
  B.pop();
  const g = B.build({ name: 't1408-orbitdisc-bridge' }); const L = brLOD(k.root, g, null);
  t1438AttachLife(k.rec, g, L, { amb: B.amb, sky: B.sky, lamps: B.lamps }, B.bag);
  k.rec.t1408 = { bridge: { tris: g.userData.tris, dc: g.userData.drawCalls }, anchor: [0, 1.1, 0], crew: B.bag.length };
});


// t1444u: свет рубки Hook Fang, вариант D с эскиза t1442. Только этот корпус; Iron Chrysalis не меняется.
//   5 заливок i 0.72 r 2.00, существующие лампы ×1.20, ambient pal.amb×1.90, небо #d8e4ee,
//   4 циан зоны (#7eefff / #00c4e8 / #5ad8f0), циан ленты на потолке и в проходе и 3 коротких зоны.
//   Красная заливка по-прежнему отрезана (t1440ClipRoomSprites). Снаружи корпус прежний.
function t1444HfZones(lamps, z0, z1, yC, yF, wA) {
  const zMid = (z0 + z1) / 2;
  const cols = [0x7eefff, 0x00c4e8, 0x5ad8f0];
  const pts = [
    { p: [0, yC(z0 + 0.55) - 0.15, z0 + 0.55], c: cols[0], i: 1.05, r: 2.25, wrap: 0.6 },
    { p: [-Math.min(0.7, wA(zMid) * 0.5), (yF(zMid) + yC(zMid)) * 0.5, zMid], c: cols[1], i: 0.9, r: 2.0, wrap: 0.55 },
    { p: [ Math.min(0.7, wA(zMid) * 0.5), (yF(zMid) + yC(zMid)) * 0.5, zMid], c: cols[1], i: 0.9, r: 2.0, wrap: 0.55 },
    { p: [0, yC(z1 - 0.65) - 0.15, z1 - 0.65], c: cols[2], i: 0.85, r: 2.05, wrap: 0.55 }
  ];
  for (const L of pts) lamps.push(L);
  return pts;
}
function t1444HfDecor(B, z0, z1, yF, yC, wA) {
  let n = 0;
  const zMid = (z0 + z1) / 2, len = Math.max(1.0, z1 - z0 - 0.45);
  const accent = 0x00c4e8, body = 0xf0f4f8;
  B.box(0.16, 0.012, len, body, [0, yC(zMid) - 0.008, zMid], null, { emit: 1.7 }); n++;
  for (const sx of [-1, 1]) {
    B.box(0.06, 0.01, len, accent, [sx * Math.min(0.58, wA(zMid) * 0.42), yC(zMid) - 0.009, zMid], null, { emit: 1.55 }); n++;
    B.glow([0.022, len * 0.96], accent, [sx * 0.20, yF(zMid) + 0.007, zMid], [-PI / 2, 0, 0], 0.8); n++;
  }
  for (const z of [z0 + 0.7, zMid, z1 - 0.7]) {
    B.box(Math.min(1.2, wA(z) * 1.15), 0.01, 0.08, accent, [0, yC(z) - 0.01, z], null, { emit: 1.8 }); n++;
  }
  return n;
}

// t1452u: свет рубки Iron Chrysalis, вариант D с эскиза t1442. Только этот корпус; Hook Fang не меняется.
//   3 заливки i 0.76 r 1.95, существующие лампы ×1.20, ambient pal.amb×2.20, небо #eedcc4,
//   4 янтарные зоны (#ffd08a / #ffb43a / #ffc878), янтарные ленты на потолке и в проходе и 3 коротких зоны.
function t1452IcZones(lamps, z0, z1, yC, yF, wA) {
  const zMid = (z0 + z1) / 2;
  const cols = [0xffd08a, 0xffb43a, 0xffc878];
  const pts = [
    { p: [0, yC(z0 + 0.55) - 0.15, z0 + 0.55], c: cols[0], i: 1.05, r: 2.25, wrap: 0.6 },
    { p: [-Math.min(0.7, wA(zMid) * 0.5), (yF(zMid) + yC(zMid)) * 0.5, zMid], c: cols[1], i: 0.9, r: 2.0, wrap: 0.55 },
    { p: [ Math.min(0.7, wA(zMid) * 0.5), (yF(zMid) + yC(zMid)) * 0.5, zMid], c: cols[1], i: 0.9, r: 2.0, wrap: 0.55 },
    { p: [0, yC(z1 - 0.65) - 0.15, z1 - 0.65], c: cols[2], i: 0.85, r: 2.05, wrap: 0.55 }
  ];
  for (const L of pts) lamps.push(L);
  return pts;
}
function t1452IcDecor(B, z0, z1, yF, yC, wA) {
  let n = 0;
  const zMid = (z0 + z1) / 2, len = Math.max(1.0, z1 - z0 - 0.45);
  const accent = 0xffb43a, body = 0xf6e6c8;
  B.box(0.16, 0.012, len, body, [0, yC(zMid) - 0.008, zMid], null, { emit: 1.7 }); n++;
  for (const sx of [-1, 1]) {
    B.box(0.06, 0.01, len, accent, [sx * Math.min(0.58, wA(zMid) * 0.42), yC(zMid) - 0.009, zMid], null, { emit: 1.55 }); n++;
    B.glow([0.022, len * 0.96], accent, [sx * 0.20, yF(zMid) + 0.007, zMid], [-PI / 2, 0, 0], 0.8); n++;
  }
  for (const z of [z0 + 0.7, zMid, z1 - 0.7]) {
    B.box(Math.min(1.2, wA(z) * 1.15), 0.01, 0.08, accent, [0, yC(z) - 0.01, z], null, { emit: 1.8 }); n++;
  }
  return n;
}

// t1440u/t1441u: мягкая запечённая заливка рубки. Только в bake (вершинный цвет), без runtime-огоньков и без новой геометрии сцены.
function t1440SoftFill(lamps, z0, z1, yCn, col, i = 0.42, r = 1.85) {
  const n = Math.max(3, Math.round((z1 - z0) / 2.4)), added = [];
  for (let k = 0; k < n; k++) {
    const z = z0 + 0.45 + (k + 0.5) / n * (z1 - z0 - 0.8);
    const L = { p: [0, yCn(z) - 0.1, z], c: col, i, r, wrap: 0.5 };
    lamps.push(L); added.push({ p: L.p, i, r, c: col });
  }
  return added;
}
// t1440u: красный аддитивный спрайт корпуса (hullSpr, размер 9) оказался внутри углублённой рубки и заливал её алым.
//   Фрагменты внутри объёма рубки отбрасываются; центр и размер не меняются — снаружи красная аура B прежняя. Волна t1377/t1389 сохраняется (onBeforeCompile сцеплен).
function t1440ClipRoomSprites(root, z0, z1, y0, y1, xMax) {
  const clipped = [];
  root.traverse(o => {
    if (!o.isSprite || (o.userData && o.userData.engineFx)) return;
    const p = o.position, reach = Math.max(o.scale.x || 1, o.scale.y || 1) * 0.55;
    if (p.z + reach < z0 || p.z - reach > z1) return;
    if (p.y - reach > y1 + 0.3 || p.y + reach < y0 - 0.3) return;
    if ((o.scale.x || 1) < 2 && p.z < z0 + 0.8) return;
    const mat = o.material = o.material.clone();
    const uCamWorld = { value: new THREE.Matrix4() }, uRoomInv = { value: new THREE.Matrix4() };
    const uZ0 = { value: z0 }, uZ1 = { value: z1 }, uY0 = { value: y0 - 0.08 }, uY1 = { value: y1 + 0.12 }, uX = { value: xMax + 0.2 };
    const prevCompile = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
    mat.userData.t1440clip = true;
    mat.customProgramCacheKey = () => prevKey + '|t1440-clip';
    mat.onBeforeCompile = (sh, renderer) => {
      if (prevCompile) prevCompile(sh, renderer);
      Object.assign(sh.uniforms, { uCamWorld, uRoomInv, uZ0, uZ1, uY0, uY1, uX });
      if (sh.vertexShader.indexOf('vRoomP') < 0) {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCamWorld;\nuniform mat4 uRoomInv;\nvarying vec3 vRoomP;')
          .replace('gl_Position = projectionMatrix * mvPosition;', 'gl_Position = projectionMatrix * mvPosition;\nvRoomP = (uRoomInv * uCamWorld * mvPosition).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uZ0; uniform float uZ1; uniform float uY0; uniform float uY1; uniform float uX; varying vec3 vRoomP;')
          .replace('#include <map_fragment>', '#include <map_fragment>\nif (vRoomP.z > uZ0 && vRoomP.z < uZ1 && vRoomP.y > uY0 && vRoomP.y < uY1 && abs(vRoomP.x) < uX) discard;');
      }
    };
    mat.needsUpdate = true;
    o.onBeforeRender = (renderer, scene, camera) => { root.updateWorldMatrix(true, false); uRoomInv.value.copy(root.matrixWorld).invert(); uCamWorld.value.copy(camera.matrixWorld); };
    o.userData.t1440clipped = true;
    clipped.push({ at: [p.x, p.y, p.z], size: o.scale.x });
  });
  return clipped;
}

// ===== 9 · Hook Fang: ниша под глазами, наружное стекло, ГЛУБОКИЙ мостик внутри (t1439u: глубина ×5, стоп у брони) =====
t1408After(9, k0 => {
  const V = T1408V()[9] || 'A', pal = BR_PAL[V === 'B' ? 'C' : 'R'];
  const k = new Kit(k0.root.children.find(c => c.isGroup), k0.rec), root = k.root;
  const AP = [[-0.55, 0.22], [0.55, 0.22], [0.72, 0.05], [0.68, -0.42], [0.6, -0.5], [-0.6, -0.5], [-0.68, -0.42], [-0.72, 0.05]];
  const ZF = -7.335, ZW = -7.2; let YF = -0.47;   // как живая рубка после brRoomFit: ровный пол, выше кромки окна
  const cut = t1408Cut(root, t1408Prism(AP, -7.7, ZW + 0.005));
  const DEPTH0 = 2.6, WANT_D = DEPTH0 * 5, AXIS = [0, -0.1];   // t1439u: цель — глубина рубки ×5 (13 единиц), стоп у брони
  const hullM = []; root.traverse(o => { if (o.isMesh && o.visible && o.material && !o.material.transparent && o.material.blending !== THREE.AdditiveBlending && !o.userData.fxOnly) hullM.push(o); });
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), rc = new THREE.Raycaster(), sides = hullM.map(m => m.material.side); hullM.forEach(m => { m.material.side = THREE.DoubleSide; });
  const clear = (x, y, z) => { const o0 = new THREE.Vector3(AXIS[0], AXIS[1], z), d = new THREE.Vector3(x - AXIS[0], y - AXIS[1], 0), L = d.length(); d.normalize();
    rc.set(o0.clone().applyMatrix4(root.matrixWorld), d.clone().transformDirection(root.matrixWorld)); rc.far = 50;
    const h = rc.intersectObjects(hullM, false)[0]; return h ? h.point.clone().applyMatrix4(inv).sub(o0).length() / L : 9; };
  const ahead = z => { const o0 = new THREE.Vector3(AXIS[0], AXIS[1], z);
    rc.set(o0.clone().applyMatrix4(root.matrixWorld), new THREE.Vector3(0, 0, 1).transformDirection(root.matrixWorld)); rc.far = 30;
    const h = rc.intersectObjects(hullM, false)[0]; return h ? h.point.clone().applyMatrix4(inv).sub(o0).length() : 9; };
  const wantAt = z => {
    const d = z - ZW;
    const w = d <= 0.45 ? 1.0 + d / 0.45 * 0.28 : d <= 1.2 ? 1.28 + (d - 0.45) / 0.75 * 0.17 : d <= 1.9 ? 1.45 + (d - 1.2) / 0.7 * 0.05 : Math.min(1.68, 1.5 + (d - 1.9) * 0.03);
    const yC = d <= 0.45 ? 0.32 + d / 0.45 * 0.18 : d <= 1.2 ? 0.5 + (d - 0.45) / 0.75 * 0.1 : Math.min(0.72, 0.62 + (d - 1.9) * 0.015);
    return { z, w, yF: YF, yC };
  };
  const ST = [];
  for (let z = ZW; z <= ZW + WANT_D + 1e-6; z += 0.34) {
    const want = wantAt(z), c = (want.yC - want.yF) * 0.22;
    const corners = [[want.w * 0.88, want.yF], [want.w, want.yF + c], [want.w, want.yC - c], [want.w * 0.8, want.yC]];
    let f = 1, hits = 0;
    for (const [x, y] of corners) for (const sx of [-1, 1]) { const cl = clear(sx * x, y, z); if (cl < 8) hits++; f = Math.min(f, cl - 0.08 / Math.hypot(sx * x - AXIS[0], y - AXIS[1])); }
    if (z > ZW + 0.4 && (hits < 6 || f < 0.55 || ahead(z) < 0.22)) break;
    f = Math.min(1, Math.max(0, f));
    const w = want.w * f, yC = AXIS[1] + (want.yC - AXIS[1]) * f, yFl = want.yF;   // пол зафиксирован, чтобы не закрыть окно
    if (z > ZW + 0.4 && (clear(-w * 0.88, yFl, z) < 1.02 || clear(w * 0.88, yFl, z) < 1.02)) break;
    ST.push({ z, w, yF: yFl, yC, f: +f.toFixed(3) }); }
  hullM.forEach((m, i) => { m.material.side = sides[i]; });
  if (ST.length < 3) return;
  const D1 = ST[ST.length - 1].z, s = 0.52, ZB = D1;
  const yFn = z => brAt(ST, z, 'yF'), wA = z => brAt(ST, z, 'w'), yC = z => brAt(ST, z, 'yC');
  const lampList = [[[0, 0.3, -6.85], 'key', 1.25, 1.3], [[0, -0.3, -7.1], 'acc', 0.8, 0.7]];
  const nL = Math.max(4, Math.round((D1 - ZW) / 1.05));
  for (let i = 0; i < nL; i++) { const z = ZW + 0.55 + (i + 0.5) / nL * (D1 - ZW - 0.85), sx = i % 2 ? 1 : -1;
    lampList.push([[sx * Math.min(1.1, wA(z) * 0.65), 0.1, z], 'warm', 0.7, 0.9]); if (i % 2 === 0) lampList.push([[0, yC(z) - 0.12, z], 'key', 0.75, 1.15]); }
  lampList.push([[0, 0.35, D1 - 0.35], 'acc', 0.55, 1.0]);
  const FILL_HF = 0xe6eef4;   // t1441u: холодный белый, не красный; t1444u: заливка D, без красного
  const lampsHF = brLamps(pal, lampList);
  lampsHF.forEach(L => { L.i *= 1.2; });   // t1444u: вариант D, существующие лампы ×1.20
  const fillHF = t1440SoftFill(lampsHF, ZW, D1, yC, FILL_HF, 0.72, 2.00);
  const zonesHF = t1444HfZones(lampsHF, ZW, D1, yC, yFn, wA);
  const ambHF = pal.amb * 1.90, skyHF = 0xd8e4ee;
  const B = new BrB({ amb: ambHF, sky: skyHF, lamps: lampsHF });
  B.bag = [];
  const lit = { amb: ambHF, sky: skyHF, lamps: B.lamps };
  const inst = { hang: 0, racks: 0, gauges: 0, holo: 0, consoles: 0, strips: 0, lamps: 0 };
  // тоннель окна сквозь лобовую плиту + световая кромка
  for (let i = 0; i < AP.length; i++) { const a = AP[i], b = AP[(i + 1) % AP.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const pg = new THREE.PlaneGeometry(L + 0.01, ZW - ZF + 0.03); pg.rotateX(PI / 2); pg.rotateZ(ang); pg.translate(mx, my, (ZF + ZW) / 2); B.geo(pg, 0x1a1b20);
    B.box(L, 0.018, 0.018, pal.trim, [mx, my, ZF - 0.002], [0, 0, ang], { emit: 2.2 }); }
  { const sec0 = [[-0.88, YF], [0.88, YF], [1.0, YF + 0.19], [1.0, 0.13], [0.8, 0.32], [-0.8, 0.32], [-1.0, 0.13], [-1.0, YF + 0.19]];
    const sh = new THREE.Shape(sec0.map(([x, y]) => V2(x, y))); sh.holes.push(new THREE.Path(AP.map(([x, y]) => V2(x, y)))); B.geo(new THREE.ShapeGeometry(sh), pal.wall, [0, 0, ZW + 0.002]); }
  brRoom(B, ST, { floor: pal.floor, wall: pal.wall, wall2: 0x30343c, ceil: 0x1c1e24, ribs: 0x3a3e46 });
  { const S = ST[ST.length - 1]; B.box(S.w * 2, S.yC - S.yF, 0.03, pal.wall, [0, (S.yF + S.yC) / 2, ZB]); }
  // пол: решётчатые настилы и световые дорожки вглубь
  { const nG = Math.max(9, Math.round((D1 - ZW) / 0.28));
    for (let i = 0; i < nG; i++) { const z = ZW + 0.15 + i * (D1 - ZW - 0.25) / Math.max(1, nG - 1); B.box(Math.min(1.7, wA(z) * 1.2), 0.006, 0.012, 0x3a3e46, [0, YF + 0.004, z]); } }
  for (const sx of [-1, 1]) B.glow([0.012, Math.max(0.4, D1 - ZW - 0.3)], pal.trim, [sx * 0.32, YF + 0.006, (ZW + D1) / 2], [-PI / 2, 0, 0], 0.8);
  // потолок: световые панели, кабель-каналы
  { const nCeil = Math.max(6, Math.round((D1 - ZW) / 0.42)); inst.lamps = nCeil;
    for (let i = 0; i < nCeil; i++) { const z = ZW + 0.25 + i * (D1 - ZW - 0.4) / Math.max(1, nCeil - 1), e = 1.9 - Math.min(1.2, i * 0.1); B.box(0.55, 0.008, 0.07, pal.key, [0, yC(z) - 0.012, z], null, { emit: e }); } }
  { const zMid = (ZW + D1) / 2, len = Math.max(1.2, D1 - ZW - 0.5);
    for (const sx of [-1, 1]) B.cyl(0.018, 0.018, len, 0x2a2c32, [sx * Math.min(0.62, wA(zMid) * 0.45), yC(zMid) - 0.03, zMid], [PI / 2, 0, 0], { seg: 6 }); }
  for (let z = ZW + 0.8; z < D1 - 0.25; z += 1.15) { B.box(wA(z) * 1.5, 0.03, 0.05, 0x2a2c32, [0, yC(z) - 0.03, z]); B.box(0.03, 0.04, 0.9, 0x2a2c32, [-wA(z) * 0.35, yC(z) - 0.035, z + 0.4]); inst.strips++; }
  // подвесные экраны, стойки, циферблаты
  { const nHang = Math.max(2, Math.round((D1 - ZW) / 1.05));
    for (let i = 0; i < nHang; i++) { const z = ZW + 0.7 + i * (D1 - ZW - 1.0) / Math.max(1, nHang - 1), x = (i % 2 ? 0.38 : -0.38) * Math.min(1, wA(z) / 1.2), y = yC(z) - 0.04;
      B.cyl(0.007, 0.007, 0.14, 0x3a3e46, [x, y - 0.05, z]); B.box(0.04, 0.02, 0.04, 0x2a2e32, [x, y, z]);
      brFloat(B, 0.30, 0.17, (i * 3 + 1) % 15, [x, y - 0.16, z], [0.18, i % 2 ? 0.22 : -0.22, 0], pal.acc); inst.hang++; } }
  { const nRack = Math.max(2, Math.round((D1 - ZW - 1.6) / 1.15));
    for (let i = 0; i < nRack; i++) { const z = ZW + 1.7 + i * Math.max(0.9, (D1 - ZW - 2.2) / Math.max(1, nRack - 1)); if (z > D1 - 0.4) break;
      for (const sx of (i % 2 ? [1] : [-1])) { const x = sx * (wA(z) - 0.07), y0 = yFn(z);
        B.box(0.09, 0.72, 0.24, 0x1a1c20, [x, y0 + 0.38, z]); B.box(0.095, 0.02, 0.26, 0x2e2824, [x, y0 + 0.02, z]); B.box(0.095, 0.02, 0.26, 0x2e2824, [x, y0 + 0.74, z]);
        for (let r = 0; r < 5; r++) { B.box(0.08, 0.016, 0.22, 0x2a2e32, [x, y0 + 0.14 + r * 0.12, z]); B.box(0.06, 0.04, 0.18, r % 2 ? 0x16181c : 0x1c2228, [x - sx * 0.01, y0 + 0.17 + r * 0.12, z]); }
        B.screen(0.07, 0.09, (i * 5 + 4) % 16 === 10 ? 13 : (i * 5 + 4) % 16, [x - sx * 0.05, y0 + 0.58, z], [0, -sx * PI / 2, 0], { b: 1.12, halo: pal.acc, ha: 0.1 }); inst.racks++; } } }
  { const nG = Math.max(4, Math.round((D1 - ZW) / 0.85));
    for (let i = 0; i < nG; i++) { const z = ZW + 0.95 + i * (D1 - ZW - 1.3) / Math.max(1, nG - 1), sx = i % 2 ? 1 : -1, x = sx * (wA(z) - 0.03), y = 0.18 + (i % 3) * 0.12;
      B.cyl(0.05, 0.05, 0.02, 0x202428, [x, y, z], [0, 0, PI / 2], { seg: 14 }); B.cyl(0.038, 0.038, 0.006, pal.acc, [x - sx * 0.012, y, z], [0, 0, PI / 2], { seg: 14, emit: 0.9 });
      B.box(0.006, 0.028, 0.004, 0xffd8a0, [x - sx * 0.016, y + 0.008, z], [0, 0, 0.4 + i * 0.5], { emit: 1.2 }); inst.gauges++; } }
  // ряд 1 (у стекла): пилот и два стрелка, лицом наружу
  brStation(B, [0, YF, -6.9], PI, s, { acc: pal.acc, cz: 0.44, crew: { role: V === 'B' ? 'ops' : 'blk', seed: 4 }, console: { w: 0.62, h: 0.34, screens: [6, 0], seed: 41, rear: true } }); inst.consoles++;
  brStation(B, [-0.55, YF, -6.85], PI + 0.2, s, { acc: pal.acc, cz: 0.44, crew: { role: 'sec', arms: 'type', seed: 0 }, console: { w: 0.46, h: 0.34, screens: [8], seed: 42, rear: true } }); inst.consoles++;
  brStation(B, [0.55, YF, -6.85], PI - 0.2, s, { acc: pal.acc, cz: 0.44, crew: { role: 'sec', seed: 2 }, console: { w: 0.46, h: 0.34, screens: [12], seed: 43, rear: true } }); inst.consoles++;
  // ряд 2: подиум капитана, бортовые посты на наклонных стенах
  B.box(0.9, 0.05, 0.7, 0x30343c, [0, YF + 0.025, -6.1]); B.glow([0.9, 0.01], pal.acc, [0, YF + 0.052, -6.45], null, 0.9);
  B.push([0, YF + 0.05, -6.05], [0, PI, 0], s); brChair(B, { big: true, acc: 0xd8a838 }); B.pop();
  brLive(B.bag, B, [0, YF + 0.05, -6.05], PI, s, { pose: 'sit', role: 'cap', arms: 'point', seed: 0 });
  brLive(B.bag, B, [-0.42, YF + 0.05, -6.2], PI + 0.6, s, { pose: 'stand', role: 'sci', arms: 'tablet', seed: 2 });
  for (const sx of [-1, 1]) { const x = sx * (brAt(ST, -6.25, 'w') - 0.32); brStation(B, [x, YF, -6.25], sx * PI / 2, s, { acc: pal.acc, cz: 0.4, crew: { role: sx > 0 ? 'eng' : 'ops', arms: sx > 0 ? 'ear' : 'console', seed: sx > 0 ? 3 : 1 }, console: { w: 0.5, h: 0.38, screens: sx > 0 ? [9, 2] : [1, 7], seed: 45 + sx } }); inst.consoles++; }
  // наклонные борта у окна: экраны на двух передних глубинах
  for (const sx of [-1, 1]) for (const [z, c] of [[-6.6, sx > 0 ? 5 : 1], [-5.75, sx > 0 ? 0 : 7]]) { const w = brAt(ST, z, 'w') - 0.02;
    B.box(0.02, 0.22, 0.36, 0x111317, [sx * w, 0.18, z]); B.screen(0.34, 0.2, c, [sx * (w - 0.015), 0.18, z], [0, -sx * PI / 2, 0], { b: 1.05, halo: pal.acc }); }
  // ряд 3 и дальше: дополнительные пульты по длине углублённой рубки (шаг шире — экипаж крупнее, чем у Chrysalis)
  const ROLES = ['sci', 'sec', 'eng', 'ops', 'med', 'sci'], ARMS = ['type', 'console', 'tablet', 'hips', 'type', 'console'];
  let rowI = 0;
  for (let z = -5.4; z < D1 - 0.55; z += 1.05, rowI++) {
    for (const sx of [-1, 1]) {
      const x = sx * Math.max(0.42, wA(z) - 0.28), stand = (rowI + (sx > 0 ? 1 : 0)) % 3 === 0;
      const ri = (rowI * 2 + (sx > 0 ? 1 : 0));
      brStation(B, [x, YF, z], sx * PI / 2, s, { stand, chair: !stand, acc: pal.acc, cz: stand ? 0.3 : 0.42, crew: { role: ROLES[ri % ROLES.length], arms: stand ? (ri % 2 ? 'tablet' : 'type') : ARMS[ri % ARMS.length], seed: 5 + ri, pose: stand ? 'stand' : 'sit' }, console: { w: 0.52, h: stand ? 0.52 : 0.36, screens: [(ri * 3) % 15, (ri * 3 + 7) % 15 === 10 ? 13 : (ri * 3 + 7) % 15], seed: 60 + ri } }); inst.consoles++;
    }
    for (const [zzOff, cell] of [[-0.35, (rowI * 2 + 5) % 16], [0.35, (rowI * 2 + 7) % 16]]) {
      const zz = z + zzOff; if (zz < -5.2 || zz > D1 - 0.2) continue;
      const sx = rowI % 2 ? 1 : -1, w = wA(zz) - 0.02;
      B.box(0.02, 0.18, 0.3, 0x111317, [sx * w, 0.12, zz]); B.screen(0.28, 0.16, cell === 10 ? 13 : cell, [sx * (w - 0.015), 0.12, zz], [0, -sx * PI / 2, 0], { b: 1.05, halo: pal.acc }); }
  }
  // корма: пульт-стена, инженер, обзорный экран
  { const z = D1 - 0.32, w = wA(z); B.push([0, YF, z], null, s); brConsole(B, { w: Math.min(2.2, w * 2 / s * 0.8), h: 0.5, screens: [10, 9, 13, 2], seed: 49, acc: pal.acc }); B.pop(); inst.consoles++;
    brLive(B.bag, B, [-0.45, YF, z - 0.2], 0, s, { pose: 'stand', role: 'eng', arms: 'type', seed: 2 });
    if (wA(z) > 0.9) brLive(B.bag, B, [0.32, YF, z - 0.18], 0.2, s, { pose: 'stand', role: 'sci', arms: 'tablet', seed: 8 });
    const S = ST[ST.length - 1]; B.box(Math.min(1.5, S.w * 1.6), 0.48, 0.03, 0x111317, [0, 0.12, ZB + 0.03]);
    B.screen(Math.min(1.42, S.w * 1.5), 0.42, 14, [0, 0.12, ZB + 0.05], [0, PI, 0], { b: 1.05, halo: pal.acc, ha: 0.18 });
    B.screen(Math.min(1.42, S.w * 1.5), 0.42, 14, [0, 0.12, ZB + 0.05], null, { b: 1.05, halo: false }); }
  // индикаторы: отдельные точки, мигают по своему ритму
  { const cols = [0xff3b4a, 0xffb43a, 0x5dff8a, 0x00c4e8, 0xb07cff, 0xff6ad0];
    for (let i = 0, z = ZW + 0.35; z < D1 - 0.15; z += 0.22, i++) {
      for (const sx of [-1, 1]) { B.box(0.012, 0.012, 0.012, cols[i % cols.length], [sx * Math.min(0.22 + (i % 5) * 0.08, wA(z) * 0.7), yC(z) - 0.04, z], null, { to: 'glow', a: 0.95 }); inst.strips++; }
      B.box(0.01, 0.01, 0.01, cols[(i + 2) % cols.length], [((i % 7) - 3) * 0.12, YF + 0.02, z], null, { to: 'glow', a: 0.85 }); } }

  const decorHF = t1444HfDecor(B, ZW, D1, yFn, yC, wA);
  const g = B.build({ name: 't1439-hookfang-bridge' }); const L = brLOD(root, g, null);
  const holoSpin = [];
  // голостолы — отдельные вращающиеся группы
  { const holos = [[0.42, YF, -5.3]];
    if (D1 - ZW > 4) holos.push([-0.4, YF, ZW + 3.1]);
    if (D1 - ZW > 6.5) holos.push([0.35, YF, ZW + 5.2]);
    if (D1 - ZW > 9) holos.push([-0.32, YF, ZW + 8.0]);
    for (const p of holos) { if (p[2] > D1 - 0.5 || p[2] < ZW + 1.4) continue;
      const Hb = new BrB({ amb: lit.amb, sky: lit.sky, lamps: lit.lamps });
      Hb.push(p, null, s * 0.85); brHolo(Hb, { r: 0.18, col: pal.acc, kind: 'ship' }); Hb.pop();
      const hg = Hb.build({ name: 't1439-holo' });
      const wrap = new THREE.Group(); wrap.position.set(p[0], p[1], p[2]);
      const invH = new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]);
      hg.traverse(m => { if (m.geometry) { m.geometry.applyMatrix4(invH); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere(); } m.userData.cap = true; m.userData.fxOnly = true; });
      wrap.add(hg); g.add(wrap); holoSpin.push(wrap); inst.holo++; } }
  // ходящий экипаж по проходу
  let walkers = 0;
  { const zA = -4.85, zB = Math.max(zA + 1.2, D1 - 0.7);
    if (zB - zA > 1.0) {
      B.bag.push({ at: [0.22, YF, zA], yaw: 0, s, pose: 'step', role: 'ops', arms: 'tablet', seed: 11, walk: true, z0: zA, z1: zB, wWalk: 0.16 }); walkers++;
      if (zB - zA > 2.2) { B.bag.push({ at: [-0.20, YF, (zA + zB) / 2], yaw: Math.PI, s, pose: 'step', role: 'med', arms: 'hips', seed: 14, walk: true, z0: zA + 0.3, z1: zB - 0.2, wWalk: 0.13 }); walkers++; }
    } }
  const life = t1438AttachLife(k0.rec, g, L, lit, B.bag, { holo: holoSpin });
  const glass = phys(V === 'B' ? 0x9adfff : 0xff9aa0, { metalness: 0.05, roughness: 0.03, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide });
  const gm = k.add(new THREE.ShapeGeometry(new THREE.Shape(AP.map(([x, y]) => V2(x, y)))), glass, [0, 0, ZF - 0.004]); gm.renderOrder = 3; gm.userData.cap = true; gm.userData.t1408glass = true;
  const yCmax = Math.max(...ST.map(s => s.yC)), xMax = Math.max(...ST.map(s => s.w));
  const clippedSpr = t1440ClipRoomSprites(root, ZW, D1, YF, yCmax, xMax);
  k0.rec.t1408 = { bridge: { tris: g.userData.tris, dc: g.userData.drawCalls + 1 + (life.crew || []).length * 4 + holoSpin.length }, cutMeshes: cut.length, anchor: [0, -0.15, -7.3], groupScale: root.scale.toArray(), roomCheck: brRoomCheck(root, ST, [0, -0.1], [g, gm]), roomDepth: +(D1 - ZW).toFixed(3), wantDepth: WANT_D, depth0: DEPTH0, room: ST.map(o => ({ z: +o.z.toFixed(2), w: +o.w.toFixed(2), yF: +o.yF.toFixed(2), yC: +o.yC.toFixed(2), f: o.f })), crew: (life.crew || []).length, walkers, instruments: inst, t1440: { fill: fillHF, fillN: fillHF.length, fillI: 0.72, fillR: 2.00, fillColor: FILL_HF, amb: ambHF, sky: skyHF, lamps: lampsHF.length, clippedSprites: clippedSpr }, t1444: { v: 'D', fillN: fillHF.length, fillI: 0.72, fillR: 2.00, fillColor: FILL_HF, amb: ambHF, sky: skyHF, lamps: lampsHF.length, zones: (zonesHF || []).length, decor: decorHF, baseLampK: 1.2, ambK: 1.90 } };
});

// t1437u/t1438u: живой экипаж рубки — тело запечено, голова и руки в дочерних группах. t1438u: цикл жестов/шага с паузой, на всех рубках с экипажем.
function t1437BakePart(fn, at, yaw, s, lit) {
  const B = new BrB({ amb: lit.amb, sky: lit.sky, lamps: lit.lamps });
  B.push(at, [0, yaw, 0], s); fn(B); B.pop();
  const g = B.build({ name: 't1437-part' });
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
  const inv = new THREE.Matrix4().compose(V3(at), q, new THREE.Vector3(s, s, s)).invert();
  g.traverse(m => { if (m.geometry) { m.geometry.applyMatrix4(inv); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere(); } m.userData.cap = true; m.userData.fxOnly = true; });
  return g;
}
function t1437LiveCrew(parent, o, lit) {
  const s = o.s ?? 0.34, at = o.at, yaw = o.yaw || 0, sit = o.pose === 'sit', h0 = sit ? 0.33 : 0.55;
  const acc = BR_SUITS[o.role || 'ops'][1], W = o.chassis ?? BR_CHASSIS[(o.seed ?? 0) % BR_CHASSIS.length], J = 0x16181d, Vz = 0x05070a, S6 = { seg: 6 }, J8 = { ws: 8, hs: 6 };
  const lean = o.pose === 'lean' ? 0.12 : 0, P = o.arms || (sit ? 'console' : 'side');
  const limb = (B, a, b, r0, r1) => B.seg(a, b, r0, r1, W, S6);
  const root = new THREE.Group(); root.name = 't1437-crew'; root.position.set(at[0], at[1], at[2]); root.rotation.y = yaw; root.scale.setScalar(s);
  const body = t1437BakePart(B => {
    for (const sx of [-1, 1]) { let hip, knee, ank;
      if (sit) { hip = [sx * 0.06, 0.31, 0]; knee = [sx * 0.07, 0.31, 0.22]; ank = [sx * 0.07, 0.06, 0.25]; }
      else { const st = o.pose === 'lean' ? sx * 0.03 : (o.pose === 'step' ? (sx > 0 ? 0.06 : -0.03) : 0); hip = [sx * 0.06, 0.5, 0]; knee = [sx * 0.065, 0.26, 0.01 + (o.pose === 'step' && sx > 0 ? 0.06 : 0)]; ank = [sx * 0.065, 0.05, st]; }
      B.ball(0.036, J, hip, null, J8); limb(B, hip, knee, 0.042, 0.033); B.ball(0.03, J, knee, null, J8); limb(B, knee, ank, 0.032, 0.022); B.ball(0.022, J, ank, null, J8);
      B.box(0.055, 0.035, 0.12, Vz, [ank[0], 0.02, ank[2] + 0.03]); }
    B.box(0.17, 0.07, 0.1, W, [0, h0 - 0.03, 0]);
    B.push([0, h0, 0], [lean, 0, 0]);
    B.cyl(0.05, 0.06, 0.09, J, [0, 0.04, 0], null, { s: [1.1, 1, 0.8], seg: 8 });
    B.cyl(0.095, 0.06, 0.17, W, [0, 0.165, 0], null, { s: [1.25, 1, 0.72], seg: 8 });
    B.box(0.11, 0.012, 0.012, J, [0, 0.12, 0.066]); B.box(0.008, 0.11, 0.012, J, [0, 0.19, 0.071]);
    B.box(0.05, 0.014, 0.01, acc, [-0.045, 0.215, 0.074], null, { emit: 1.8 }); if (o.role === 'cap') B.box(0.05, 0.014, 0.01, 0xffd860, [0.045, 0.215, 0.074], null, { emit: 1.8 });
    B.box(0.06, 0.03, 0.05, J, [0, 0.235, -0.07]);
    if (P === 'tablet') { B.box(0.12, 0.085, 0.01, 0x14181e, [0, 0.13, 0.21], [-0.7, 0, 0]); B.screen(0.105, 0.07, [2, 8, 13][(o.seed || 0) % 3], [0, 0.135, 0.217], [-0.7, 0, 0], { b: 1.2, halo: false }); }
    B.pop();
  }, at, yaw, s, lit);
  root.add(body);
  const neck = new THREE.Vector3(0, 0.3, 0).applyEuler(new THREE.Euler(lean, 0, 0)).add(new THREE.Vector3(0, h0, 0));
  const headWrap = new THREE.Group(); headWrap.name = 't1437-head'; headWrap.position.copy(neck);
  const head = t1437BakePart(B => {
    B.push([0, h0, 0], [lean, 0, 0]); B.push([0, 0.3, 0], [o.nod || 0, o.turn || 0, 0]);
    B.cyl(0.018, 0.024, 0.06, J, [0, 0.02, 0], null, { seg: 6 });
    B.ball(0.066, W, [0, 0.105, -0.004], [0.86, 1.12, 1.0], { ws: 10, hs: 8 });
    B.ball(0.062, Vz, [0, 0.1, 0.012], [0.8, 0.86, 0.9], { ws: 10, hs: 6, th0: 0, th: PI });
    B.box(0.06, 0.006, 0.006, acc, [0, 0.112, 0.068], null, { emit: 1.4 });
    B.ball(0.008, 0xffffff, [0.02, 0.135, 0.062], null, { ws: 4, hs: 3, emit: 0.6 });
    B.pop(); B.pop();
  }, at, yaw, s, lit);
  head.traverse(m => { if (m.geometry) { m.geometry.translate(-neck.x, -neck.y, -neck.z); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere(); } });
  headWrap.add(head); root.add(headWrap);
  const armAt = (sx) => { const s0 = [sx * 0.125, 0.23, 0], right = sx > 0; let e, w;
    if (P === 'console') { e = [sx * 0.16, 0.07, 0.1]; w = [sx * 0.11, 0.06, 0.27]; }
    else if (P === 'point' && right) { e = [sx * 0.18, 0.27, 0.15]; w = [sx * 0.22, 0.33, 0.33]; }
    else if (P === 'tablet') { e = [sx * 0.16, 0.07, 0.04]; w = [sx * 0.07, 0.11, 0.19]; }
    else if (P === 'hips') { e = [sx * 0.21, 0.11, -0.03]; w = [sx * 0.1, 0.01, 0.02]; }
    else if (P === 'ear' && right) { e = [sx * 0.19, 0.13, 0.05]; w = [sx * 0.085, 0.35, 0.04]; }
    else if (P === 'type') { e = [sx * 0.17, 0.08, 0.12]; w = [sx * 0.09, 0.12, 0.29]; }
    else if (P === 'wave' && right) { e = [sx * 0.24, 0.35, 0.02]; w = [sx * 0.26, 0.5, 0.05]; }
    else { e = [sx * 0.15, 0.08, -0.01]; w = [sx * 0.15, -0.07, 0.03]; }
    return { s0, e, w }; };
  const mkArm = (sx) => {
    const sh = new THREE.Vector3(sx * 0.125, 0.23, 0).applyEuler(new THREE.Euler(lean, 0, 0)).add(new THREE.Vector3(0, h0, 0));
    const wrap = new THREE.Group(); wrap.name = sx < 0 ? 't1437-armL' : 't1437-armR'; wrap.position.copy(sh);
    const g = t1437BakePart(B => {
      B.push([0, h0, 0], [lean, 0, 0]);
      const { s0, e, w } = armAt(sx);
      B.ball(0.04, J, s0, null, J8); B.ball(0.045, W, [sx * 0.13, 0.25, 0], [1, 0.7, 1], J8);
      limb(B, s0, e, 0.03, 0.024); B.ball(0.023, J, e, null, J8); limb(B, e, w, 0.024, 0.018); B.box(0.032, 0.05, 0.022, J, [w[0], w[1] - 0.012, w[2]]);
      B.pop();
    }, at, yaw, s, lit);
    g.traverse(m => { if (m.geometry) { m.geometry.translate(-sh.x, -sh.y, -sh.z); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere(); } });
    wrap.add(g); root.add(wrap); return wrap;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  parent.add(root);
  const ph = (o.seed ?? 0) * 1.173 + (o.role || 'ops').length * 0.31;
  const move = o.move || (o.walk && o.z0 != null && o.z1 != null ? Math.max(4.2, Math.abs(o.z1 - o.z0) / 0.22) : 5.2 + (o.seed ?? 0) % 6 * 0.3);
  const pause = o.pause || (1.2 + (o.seed ?? 0) % 5 * 0.16);
  return { root, head: headWrap, armL, armR, ph, type: P === 'type' || P === 'console', walk: !!o.walk, x: at[0], y: at[1], z0: o.z0, z1: o.z1,
    wY: 0.35 + (o.seed ?? 0) * 0.037 % 0.25, wX: 0.27 + (o.seed ?? 1) * 0.029 % 0.2, wA: (P === 'type' || P === 'console' ? 1.1 : 0.55) + (o.seed ?? 0) % 5 * 0.08,
    aY: 0.22, aX: 0.08, aA: P === 'type' || P === 'console' ? 0.18 : 0.1, wWalk: o.wWalk || 0.18, baseYaw: yaw, move, pause };
}
function t1437HueAttach(mesh) {
  const mat = mesh.material = mesh.material.clone(), uT = { value: 0 };
  mat.userData.uLifeT = uT;
  mat.onBeforeCompile = sh => { sh.uniforms.uLifeT = uT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLifeP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLifeP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uLifeT; varying vec3 vLifeP;
vec3 lifeHue(float t){ float k=mod(t,5.0); vec3 a,b; float f;
  if(k<1.0){a=vec3(0.45,0.95,1.00);b=vec3(0.40,1.00,0.55);f=k;}
  else if(k<2.0){a=vec3(0.40,1.00,0.55);b=vec3(1.00,0.78,0.32);f=k-1.0;}
  else if(k<3.0){a=vec3(1.00,0.78,0.32);b=vec3(0.78,0.48,1.00);f=k-2.0;}
  else if(k<4.0){a=vec3(0.78,0.48,1.00);b=vec3(1.00,0.48,0.68);f=k-3.0;}
  else {a=vec3(1.00,0.48,0.68);b=vec3(0.45,0.95,1.00);f=k-4.0;}
  return mix(a,b,smoothstep(0.0,1.0,f)); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n { float ph = fract(vLifeP.z * 0.27 + vLifeP.x * 0.19 + vLifeP.y * 0.13); vec3 tint = lifeHue(uLifeT * 0.15 + ph * 5.0); diffuseColor.rgb *= mix(vec3(1.0), tint, 0.62); }'); };
  mat.customProgramCacheKey = () => 't1437hue-v1'; mat.needsUpdate = true; return uT;
}
function t1437BlinkAttach(mesh) {
  const mat = mesh.material = mesh.material.clone(), uT = { value: 0 };
  mat.userData.uLifeT = uT;
  mat.onBeforeCompile = sh => { sh.uniforms.uLifeT = uT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLifeP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLifeP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLifeT; varying vec3 vLifeP;')
      .replace('#include <color_fragment>', `#include <color_fragment>
 { float h = fract(sin(dot(vLifeP, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
   float rate = 1.2 + h * 3.4; float blink = 0.35 + 0.65 * smoothstep(0.35, 0.85, 0.5 + 0.5 * sin(uLifeT * rate + h * 6.28318));
   diffuseColor.rgb *= blink; }`); };
  mat.customProgramCacheKey = () => 't1437blink-v1'; mat.needsUpdate = true; return uT;
}
function t1438Ease(u) { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); }
function t1438Kf(p, keys) {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (p <= keys[i][0]) {
    const a = keys[i - 1], b = keys[i], u = t1438Ease((p - a[0]) / (b[0] - a[0] || 1));
    return a[1] + (b[1] - a[1]) * u;
  }
  return keys[keys.length - 1][1];
}
function t1437BridgeLife(life, dt, t) {
  if (!life) return;
  const lod = life.lod;
  if (lod && lod.levels && lod.levels[0] && lod.levels[0].object && lod.levels[0].object.visible === false) return;
  life.t = (life.t || 0) + dt; const T = life.t;
  if (life.uHue) life.uHue.value = T; if (life.uBlink) life.uBlink.value = T;
  for (const c of life.crew || []) {
    const move = c.move || 5.5, pause = c.pause || 1.4, ph = c.ph;
    if (c.walk && c.root) {
      const one = move, per = one * 2 + pause, u = ((T + ph) % per + per) % per;
      let z, going, moving = true, gait = 0;
      if (u < one) { const e = t1438Ease(u / one); z = c.z0 + e * (c.z1 - c.z0); going = 1; gait = u / one; }
      else if (u < one * 2) { const e = t1438Ease((u - one) / one); z = c.z1 + e * (c.z0 - c.z1); going = -1; gait = (u - one) / one; }
      else { z = c.z0; going = 1; moving = false; gait = 0; }
      c.root.position.set(c.x, c.y + (moving ? Math.abs(Math.sin(gait * Math.PI * 2)) * 0.014 : 0), z);
      c.root.rotation.y = (going >= 0 ? 0 : Math.PI) + (moving ? Math.sin(gait * Math.PI * 2) * 0.05 : 0);
      c.root.rotation.z = moving ? Math.sin(gait * Math.PI * 2) * 0.06 : 0;
      if (c.head) { c.head.rotation.y = moving ? Math.sin(gait * Math.PI * 2) * 0.08 : 0; c.head.rotation.x = 0; }
      if (c.armL) c.armL.rotation.x = moving ? Math.sin(gait * Math.PI * 2) * 0.22 : 0;
      if (c.armR) c.armR.rotation.x = moving ? Math.sin(gait * Math.PI * 2 + Math.PI) * 0.22 : 0;
    } else {
      const per = move + pause, u = ((T + ph) % per + per) % per, moving = u < move, p = moving ? u / move : 0;
      const hy = t1438Kf(p, [[0, 0], [0.16, 0.28], [0.30, 0.26], [0.46, 0], [0.62, -0.24], [0.78, -0.08], [1, 0]]);
      const hx = t1438Kf(p, [[0, 0], [0.12, 0.07], [0.22, 0], [0.52, 0.03], [0.68, -0.05], [0.82, 0.08], [1, 0]]);
      const typ = c.type;
      const aL = t1438Kf(p, typ
        ? [[0, 0], [0.10, 0.16], [0.22, -0.10], [0.36, 0.18], [0.50, -0.08], [0.64, 0.15], [0.80, -0.06], [1, 0]]
        : [[0, 0], [0.20, 0.08], [0.45, -0.05], [0.70, 0.10], [1, 0]]);
      const aR = t1438Kf(p, typ
        ? [[0, 0], [0.08, -0.10], [0.20, 0.18], [0.34, -0.08], [0.50, 0.16], [0.66, -0.10], [0.82, 0.12], [1, 0]]
        : [[0, 0], [0.25, 0.06], [0.55, 0.12], [0.80, -0.04], [1, 0]]);
      if (c.head) { c.head.rotation.y = hy; c.head.rotation.x = hx; }
      if (c.armL) c.armL.rotation.x = aL * (typ ? 1 : 0.7);
      if (c.armR) c.armR.rotation.x = aR * (typ ? 1.15 : 0.7);
      if (c.root) c.root.rotation.z = moving ? t1438Kf(p, [[0, 0], [0.4, 0.03], [0.7, -0.025], [1, 0]]) : 0;
    }
  }
  for (const h of life.holo || []) h.rotation.y += dt * 0.4;
  if (life.corePulse) {
    const cp = life.corePulse, per = cp.period || 2.5, u = ((T % per) + per) % per / per, s = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
    if (cp.core && cp.core.material) cp.core.material.emissiveIntensity = cp.ei0 + (cp.ei1 - cp.ei0) * s;
    if (cp.glow && cp.glow.material) cp.glow.material.opacity = cp.op0 + (cp.op1 - cp.op0) * s;
    if (cp.wash && cp.wash.material) cp.wash.material.opacity = cp.wo0 + (cp.wo1 - cp.wo0) * s;   // t1533u: стены ниши светятся в такт
  }
}
function t1438AttachLife(rec, g, L, lit, specs, o = {}) {
  let uHue = null, uBlink = null;
  g.traverse(m => { if (m.userData.interior === 'screens') uHue = t1437HueAttach(m); if (m.userData.interior === 'glow') uBlink = t1437BlinkAttach(m); });
  const liveRoot = o.liveRoot || g, lifeCrew = [];
  for (const sp of specs) lifeCrew.push(t1437LiveCrew(liveRoot, sp, lit));
  const life = { lod: L, t: 0, uHue, uBlink, crew: lifeCrew, holo: o.holo || [] };
  rec.bridgeLife = life;
  return life;
}

// ===== 15 · Iron Chrysalis: иллюминатор в ступице носового колеса, рубка за стеклом =====
t1408After(15, k => {
  const V = T1408V()[15] || 'A', pal = BR_PAL[V === 'B' ? 'F' : 'G'], root = k.root;
  let lens = null, core = null, pulse = null, shaft = null; root.traverse(o => { if (o.userData.noseLens) lens = o; if (o.userData.dimCore) core = o; if (o.userData.greenPulse && o.geometry && o.geometry.type === 'CircleGeometry' && !pulse) pulse = o; });
  if (!lens) return;
  // ось иллюминатора после изгиба t1379: центр и нормаль ядра на дне шахты
  const cen = new THREE.Vector3(), nrm = new THREE.Vector3(); { const p = core.geometry.attributes.position, n = core.geometry.attributes.normal; core.updateMatrix(); const nm = new THREE.Matrix3().getNormalMatrix(core.matrix);
    for (let i = 0; i < p.count; i++) { cen.add(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(core.matrix)); nrm.add(new THREE.Vector3().fromBufferAttribute(n, i).applyMatrix3(nm)); } cen.multiplyScalar(1 / p.count); nrm.normalize(); }
  const ax = nrm.z > 0 ? nrm.clone() : nrm.clone().negate();   // внутрь корабля (+z)
  const lc = new THREE.Vector3(); { const p = lens.geometry.attributes.position; lens.updateMatrix(); for (let i = 0; i < p.count; i++) lc.add(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(lens.matrix)); lc.multiplyScalar(1 / p.count); }
  root.traverse(o => { if (o.isMesh && o.geometry && o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.openEnded && Math.abs(o.geometry.parameters.radiusTop - 0.35) < 1e-3) shaft = o; });
  lens.visible = false; core.visible = false; if (pulse) pulse.visible = false; if (shaft) shaft.visible = false;
  const U = new THREE.Vector3(0, 1, 0).addScaledVector(ax, -ax.y).normalize(), Rv = new THREE.Vector3().crossVectors(U, ax).normalize();
  const basis = new THREE.Matrix4().makeBasis(Rv, U, ax); const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  // рамка координат: начало в центре линзы, +z внутрь корабля
  const RL = 0.35, NP = [];   // прорезь: 20-угольник чуть уже бандажа
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; const d = new THREE.Vector3().addScaledVector(Rv, Math.cos(a)).addScaledVector(U, Math.sin(a)); NP.push([d.x, d.y, d.z, -(d.dot(lc)) - (RL - 0.03)]); }
  NP.push([-ax.x, -ax.y, -ax.z, ax.dot(lc) - 0.6], [ax.x, ax.y, ax.z, -ax.dot(lc) - 0.45]);
  const cut = t1408Cut(root, NP, m => !m.userData.t1408 && m.userData.nozzle === undefined);
  // v2: объёмная рубка-лофт вглубь корпуса. Сечения подбираются лучами изнутри: каждый угол сечения не ближе 0.1 к броне.
  const hullM = []; root.traverse(o => { if (o.isMesh && o.visible && o.material && !o.material.transparent && o.material.blending !== THREE.AdditiveBlending && !o.userData.fxOnly && o.userData.nozzle === undefined) hullM.push(o); });
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), rc = new THREE.Raycaster(), sides = hullM.map(m => m.material.side); hullM.forEach(m => { m.material.side = THREE.DoubleSide; });
  const toR = (x, y, z) => lc.clone().addScaledVector(Rv, x).addScaledVector(U, y).addScaledVector(ax, z);
  const clear = (x, y, z) => { const o0 = toR(0, 0, z), d = toR(x, y, z).sub(o0), L = d.length(); d.normalize(); rc.set(o0.clone().applyMatrix4(root.matrixWorld), d.clone().transformDirection(root.matrixWorld)); rc.far = 50;
    const h = rc.intersectObjects(hullM, false)[0]; return h ? h.point.clone().applyMatrix4(inv).sub(o0).length() / L : 9; };
  const ahead = z => { const o0 = toR(0, 0, z); rc.set(o0.clone().applyMatrix4(root.matrixWorld), ax.clone().transformDirection(root.matrixWorld)); rc.far = 20;
    const h = rc.intersectObjects(hullM, false)[0]; return h ? h.point.clone().applyMatrix4(inv).sub(o0).length() : 0; };
  // глубина горловины: поверхность носа по кольцу r 0.9
  let dMax = 0; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; const o0 = toR(Math.cos(a) * 0.96, Math.sin(a) * 0.96, -3); rc.set(o0.clone().applyMatrix4(root.matrixWorld), ax.clone().transformDirection(root.matrixWorld)); rc.far = 10;
    const h = rc.intersectObjects(hullM, false)[0]; if (h) dMax = Math.max(dMax, h.point.clone().applyMatrix4(inv).sub(lc).dot(ax)); }
  const D0 = Math.min(1.1, Math.max(0.3, dMax + 0.08)), ST = [], WANT_D = 3.4 * 5;   // t1437u: цель — глубина рубки ×5 (17 единиц), стоп у брони
  for (let z = D0; z <= D0 + WANT_D + 1e-6; z += 0.34) {
    const want = { z, w: 1.15 + Math.min(0.45, (z - D0) * 0.18), yF: -0.5, yC: 0.62 + Math.min(0.22, (z - D0) * 0.08) };
    const c = (want.yC - want.yF) * 0.22, corners = [[want.w * 0.88, want.yF], [want.w, want.yF + c], [want.w, want.yC - c], [want.w * 0.8, want.yC]]; let f = 1, hits = 0;
    for (const [x, y] of corners) for (const sx of [-1, 1]) { const cl = clear(sx * x, y, z); if (cl < 8) hits++; f = Math.min(f, (cl - 0.1 / Math.hypot(x, y))); }
    if (hits < 6 || f < 0.55 || ahead(z) < 0.22) break;
    f = Math.min(1, f); ST.push({ z, w: want.w * f, yF: want.yF * f, yC: want.yC * f, f: +f.toFixed(3) }); }
  hullM.forEach((m, i) => { m.material.side = sides[i]; });
  if (ST.length < 3) return;
  const D1 = ST[ST.length - 1].z, s = 0.34, yF = z => brAt(ST, z, 'yF'), wA = z => brAt(ST, z, 'w'), yC = z => brAt(ST, z, 'yC');
  const lampList = [[[0, 0.45, D0 + 0.45], 'key', 1.25, 1.2], [[0, -0.15, D0 + 0.15], 'acc', 0.8, 0.7]];
  const nL = Math.max(4, Math.round((D1 - D0) / 1.05));
  for (let i = 0; i < nL; i++) { const z = D0 + 0.55 + (i + 0.5) / nL * (D1 - D0 - 0.85), sx = i % 2 ? 1 : -1;
    lampList.push([[sx * Math.min(0.85, wA(z) * 0.55), 0.18, z], 'warm', 0.7, 1.05]); if (i % 2 === 0) lampList.push([[0, 0.52, z], 'key', 0.75, 1.15]); }
  lampList.push([[0, 0.4, D1 - 0.4], 'acc', 0.55, 0.9]);
  const FILL_IC = 0xf0e6d4;   // t1441u: мягкий тёплый белый, экипаж читается; t1452u: заливка D, янтарные зоны
  const lampsIC = brLamps(pal, lampList);
  lampsIC.forEach(L => { L.i *= 1.2; });   // t1452u: вариант D, существующие лампы ×1.20
  const fillIC = t1440SoftFill(lampsIC, D0, D1, yC, FILL_IC, 0.76, 1.95);
  const zonesIC = t1452IcZones(lampsIC, D0, D1, yC, yF, wA);
  const ambIC = pal.amb * 2.20, skyIC = 0xeedcc4;
  const B = new BrB({ amb: ambIC, sky: skyIC, lamps: lampsIC });
  const lit = { amb: ambIC, sky: skyIC, lamps: B.lamps };
  // горловина и передняя стена с проёмом иллюминатора
  B.geo(new THREE.CylinderGeometry(RL - 0.005, RL - 0.005, D0 + 0.02, 24, 1, true).rotateX(PI / 2), 0x2a2420, [0, 0, D0 / 2 + 0.01]);
  B.glow(new THREE.TorusGeometry(RL - 0.015, 0.004, 4, 32), pal.trim, [0, 0, D0 - 0.01], null, 0.45);
  { const S = ST[0], c = (S.yC - S.yF) * 0.22, sec0 = [[-S.w * 0.88, S.yF], [S.w * 0.88, S.yF], [S.w, S.yF + c], [S.w, S.yC - c], [S.w * 0.8, S.yC], [-S.w * 0.8, S.yC], [-S.w, S.yC - c], [-S.w, S.yF + c]];
    const sh = new THREE.Shape(sec0.map(([x, y]) => V2(x, y))); sh.holes.push(new THREE.Path().absarc(0, 0, RL - 0.005, 0, TAU, true)); B.geo(new THREE.ShapeGeometry(sh, 24), pal.wall, [0, 0, D0 + 0.002]); }
  brRoom(B, ST, { floor: pal.floor, wall: pal.wall, wall2: 0x2e2a26, ceil: 0x1a1a16, ribs: 0x3a302a });
  // t1517u: торец рубки — окно в раме (вместо глухой плиты), за стеклом пульсирует зелёное ядро.
  const SEnd = ST[ST.length - 1], wallW = SEnd.w * 2, wallH = SEnd.yC - SEnd.yF, wallY = (SEnd.yF + SEnd.yC) / 2;
  const winW = Math.min(1.1, SEnd.w * 1.5, wallW - 0.16), winH = Math.min(0.36 * Math.min(1, SEnd.w), wallH - 0.16), winY = wallY + 0.12;
  { const sh = new THREE.Shape();
    sh.moveTo(-wallW / 2, SEnd.yF); sh.lineTo(wallW / 2, SEnd.yF); sh.lineTo(wallW / 2, SEnd.yC); sh.lineTo(-wallW / 2, SEnd.yC); sh.closePath();
    const rr = Math.min(0.07, winW * 0.12, winH * 0.22), x0 = -winW / 2, y0 = winY - winH / 2, x1 = winW / 2, y1 = winY + winH / 2;
    const hole = new THREE.Path();
    hole.moveTo(x0 + rr, y0); hole.absarc(x0 + rr, y0 + rr, rr, -PI / 2, -PI, true); hole.lineTo(x0, y1 - rr);
    hole.absarc(x0 + rr, y1 - rr, rr, PI, PI / 2, true); hole.lineTo(x1 - rr, y1);
    hole.absarc(x1 - rr, y1 - rr, rr, PI / 2, 0, true); hole.lineTo(x1, y0 + rr);
    hole.absarc(x1 - rr, y0 + rr, rr, 0, -PI / 2, true); hole.closePath();
    sh.holes.push(hole);
    B.geo(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false, curveSegments: 8 }), pal.wall, [0, 0, D1 - 0.015]);
    const fw = 0.045, fd = 0.05;
    B.box(winW + fw * 2, fw, fd, 0x3a302a, [0, winY + winH / 2 + fw * 0.5, D1 - 0.01]);
    B.box(winW + fw * 2, fw, fd, 0x3a302a, [0, winY - winH / 2 - fw * 0.5, D1 - 0.01]);
    B.box(fw, winH, fd, 0x3a302a, [-(winW / 2 + fw * 0.5), winY, D1 - 0.01]);
    B.box(fw, winH, fd, 0x3a302a, [winW / 2 + fw * 0.5, winY, D1 - 0.01]);
    B.glow(new THREE.PlaneGeometry(winW + 0.02, 0.008), pal.trim, [0, winY + winH / 2 + 0.012, D1 - 0.03], null, 0.55);
    B.glow(new THREE.PlaneGeometry(winW + 0.02, 0.008), pal.trim, [0, winY - winH / 2 - 0.012, D1 - 0.03], null, 0.55);
    /* t1533u: плоская тёмная труба за окном заменена объёмной нишей (см. ниже) */ }
  // t1533u: ниша ядра за окном — глубина по лучам до брони (не выходит из корпуса), стены сходятся к задней стенке (перспектива),
  //   два кованых ребра по глубине, ядро на подвесах в середине ниши (параллакс), стены подсвечены пульсом ядра аддитивным слоем (без источников света).
  const niche = (() => {
    const sd = hullM.map(m => m.material.side); hullM.forEach(m => { m.material.side = THREE.DoubleSide; });
    let free = 9; for (const [x, y] of [[-winW / 2, winY - winH / 2], [winW / 2, winY - winH / 2], [-winW / 2, winY + winH / 2], [winW / 2, winY + winH / 2], [0, winY]]) {
      const o0 = toR(x, y, D1); rc.set(o0.clone().applyMatrix4(root.matrixWorld), ax.clone().transformDirection(root.matrixWorld)); rc.far = 5;
      const h = rc.intersectObjects(hullM, false)[0]; if (h) free = Math.min(free, h.point.clone().applyMatrix4(inv).sub(o0).length()); }
    hullM.forEach((m, i) => { m.material.side = sd[i]; });
    const dep = Math.max(0.14, Math.min(0.42, free - 0.05)), z0 = D1 + 0.016, z1 = D1 + dep, hw = winW / 2 + 0.012, hh = winH / 2 + 0.012, tp = 0.8, cy = winY;
    const cz = z0 + (z1 - z0) * 0.55, cr = Math.min(0.11, hh * 0.55, dep * 0.3);
    const C = (x, y, t) => [x * (1 + (tp - 1) * t), cy + y * (1 + (tp - 1) * t), z0 + (z1 - z0) * t];
    const walls = [   // [A, B, C, D] — A,B у окна, C,D у задней стенки
      [C(-hw, -hh, 0), C(hw, -hh, 0), C(hw, -hh, 1), C(-hw, -hh, 1)], [C(-hw, hh, 0), C(hw, hh, 0), C(hw, hh, 1), C(-hw, hh, 1)],
      [C(-hw, -hh, 0), C(-hw, hh, 0), C(-hw, hh, 1), C(-hw, -hh, 1)], [C(hw, -hh, 0), C(hw, hh, 0), C(hw, hh, 1), C(hw, -hh, 1)],
      [C(-hw, -hh, 1), C(hw, -hh, 1), C(hw, hh, 1), C(-hw, hh, 1)]];
    const mid = new THREE.Vector3(0, cy, (z0 + z1) / 2), core = new THREE.Vector3(0, cy, cz), P = [], N = [];
    const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
    for (const [a, b, c, d] of walls) { const A = v3(a), Bv = v3(b), Cv = v3(c), Dv = v3(d), n = Bv.clone().sub(A).cross(Dv.clone().sub(A)).normalize(); if (n.dot(mid.clone().sub(A)) < 0) n.negate();
      const at = (u, v) => A.clone().lerp(Bv, u).lerp(Dv.clone().lerp(Cv, u), v), nu = 6, nv = 4;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)];
        for (const k2 of [0, 1, 2, 0, 2, 3]) { P.push(q[k2].x, q[k2].y, q[k2].z); N.push(n.x, n.y, n.z); } } }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    B.geo(wg.clone(), 0x2a2622, null);
    // световой слой: зелёный, сильнее у ядра (1/(1+(d/R)²)), чуть внутрь от стены
    const pos = wg.attributes.position, nor = wg.attributes.normal, col = [], v = new THREE.Vector3(), nn = new THREE.Vector3(), Rl = Math.max(0.08, dep * 0.55), gc = new THREE.Color(0x46f06a);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); nn.fromBufferAttribute(nor, i); const d = v.distanceTo(core), f = 1 / (1 + (d / Rl) * (d / Rl)), fac = Math.max(0, nn.dot(core.clone().sub(v).normalize()));
      const I = f * (0.35 + 0.65 * fac); col.push(gc.r * I, gc.g * I, gc.b * I); pos.setXYZ(i, v.x + nn.x * 0.002, v.y + nn.y * 0.002, v.z + nn.z * 0.002); }
    wg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); wg.deleteAttribute('normal'); wg.computeBoundingSphere();
    // рёбра по глубине и задняя рамка — тёмное кованое железо (силуэт на светящихся стенах)
    for (const t of [0.34, 0.68, 0.995]) { const [x0, y0, z] = C(hw, hh, t), w2 = Math.abs(x0), h2 = Math.abs(y0 - cy), th = 0.014;
      B.box(w2 * 2, th, th, 0x3a302a, [0, cy + h2 - th / 2, z]); B.box(w2 * 2, th, th, 0x3a302a, [0, cy - h2 + th / 2, z]);
      B.box(th, h2 * 2, th, 0x3a302a, [w2 - th / 2, cy, z]); B.box(th, h2 * 2, th, 0x3a302a, [-(w2 - th / 2), cy, z]); }
    // подвесы ядра сверху и снизу
    { const hT = Math.abs(C(0, hh, 0.55)[1] - cy); B.cyl(0.008, 0.008, hT - cr, 0x3a302a, [0, cy + (hT + cr) / 2, cz], null, { seg: 6 }); B.cyl(0.008, 0.008, hT - cr, 0x3a302a, [0, cy - (hT + cr) / 2, cz], null, { seg: 6 });
      B.cyl(0.026, 0.026, 0.012, 0x3a302a, [0, cy + cr + 0.004, cz], null, { seg: 10 }); B.cyl(0.026, 0.026, 0.012, 0x3a302a, [0, cy - cr - 0.004, cz], null, { seg: 10 }); }
    return { dep, free, cz, cr, wash: wg };
  })();
  for (let i = 0; i < ST.length; i++) { const z = ST[i].z + 0.17; if (z > D1 - 0.1) break; B.box(ST[i].w * 1.4, 0.005, 0.01, 0x3a3e2e, [0, yF(z) + 0.004, z]); }
  for (const sx of [-1, 1]) B.glow([0.01, Math.max(0.4, D1 - D0 - 0.3)], pal.trim, [sx * 0.28, yF((D0 + D1) / 2) + 0.006, (D0 + D1) / 2], [-PI / 2, 0, 0], 0.8);
  { const nCeil = Math.max(6, Math.round((D1 - D0) / 0.65));
    for (let i = 0; i < nCeil; i++) { const z = D0 + 0.3 + i * (D1 - D0 - 0.5) / Math.max(1, nCeil - 1), e = 1.7 - Math.min(0.9, i * 0.08); B.box(0.4, 0.008, 0.06, pal.key, [0, yC(z) - 0.012, z], null, { emit: e }); } }
  // приборы: подвесные экраны, стойки, циферблаты, кабель-каналы, индикаторные полосы
  const inst = { hang: 0, racks: 0, gauges: 0, holo: 0, consoles: 0, strips: 0 };
  { const nHang = Math.max(2, Math.round((D1 - D0) / 1.05));
    for (let i = 0; i < nHang; i++) { const z = D0 + 0.7 + i * (D1 - D0 - 1.0) / Math.max(1, nHang - 1), x = (i % 2 ? 0.38 : -0.38) * Math.min(1, wA(z) / 1.2), y = yC(z) - 0.04;
      B.cyl(0.007, 0.007, 0.14, 0x3a3e46, [x, y - 0.05, z]); B.box(0.04, 0.02, 0.04, 0x2a2e32, [x, y, z]);
      brFloat(B, 0.30, 0.17, (i * 3 + 1) % 15, [x, y - 0.16, z], [0.18, i % 2 ? 0.22 : -0.22, 0], pal.acc); inst.hang++; } }
  { const nRack = Math.max(2, Math.round((D1 - D0 - 1.6) / 1.15));
    for (let i = 0; i < nRack; i++) { const z = D0 + 1.7 + i * Math.max(0.9, (D1 - D0 - 2.2) / Math.max(1, nRack - 1)); if (z > D1 - 0.4) break;
      for (const sx of (i % 2 ? [1] : [-1])) { const x = sx * (wA(z) - 0.07), y0 = yF(z);
        B.box(0.09, 0.72, 0.24, 0x1a1c20, [x, y0 + 0.38, z]); B.box(0.095, 0.02, 0.26, 0x2e2824, [x, y0 + 0.02, z]); B.box(0.095, 0.02, 0.26, 0x2e2824, [x, y0 + 0.74, z]);
        for (let r = 0; r < 5; r++) { B.box(0.08, 0.016, 0.22, 0x2a2e32, [x, y0 + 0.14 + r * 0.12, z]); B.box(0.06, 0.04, 0.18, r % 2 ? 0x16181c : 0x1c2228, [x - sx * 0.01, y0 + 0.17 + r * 0.12, z]); }
        B.screen(0.07, 0.09, (i * 5 + 4) % 16 === 10 ? 13 : (i * 5 + 4) % 16, [x - sx * 0.05, y0 + 0.58, z], [0, -sx * PI / 2, 0], { b: 1.12, halo: pal.acc, ha: 0.1 }); inst.racks++; } } }
  { const nG = Math.max(4, Math.round((D1 - D0) / 0.85));
    for (let i = 0; i < nG; i++) { const z = D0 + 0.95 + i * (D1 - D0 - 1.3) / Math.max(1, nG - 1), sx = i % 2 ? 1 : -1, x = sx * (wA(z) - 0.03), y = 0.22 + (i % 3) * 0.12;
      B.cyl(0.05, 0.05, 0.02, 0x202428, [x, y, z], [0, 0, PI / 2], { seg: 14 }); B.cyl(0.038, 0.038, 0.006, pal.acc, [x - sx * 0.012, y, z], [0, 0, PI / 2], { seg: 14, emit: 0.9 });
      B.box(0.006, 0.028, 0.004, 0xffd8a0, [x - sx * 0.016, y + 0.008, z], [0, 0, 0.4 + i * 0.5], { emit: 1.2 }); inst.gauges++; } }
  for (let z = D0 + 0.8; z < D1 - 0.25; z += 1.15) { B.box(wA(z) * 1.6, 0.03, 0.05, 0x2a2622, [0, yC(z) - 0.03, z]); B.box(0.03, 0.04, 0.9, 0x2a2622, [-wA(z) * 0.35, yC(z) - 0.035, z + 0.4]); inst.strips++; }
  // станции и экипаж: передние ряды как раньше, дальше — дополнительные пульты по длине углублённой рубки
  const stations = [];
  const addSt = (at, yaw, opt) => { brStation(B, at, yaw, s, Object.assign({ acc: pal.acc, chair: !opt.stand, crew: false }, opt, { crew: false })); stations.push({ at, yaw, stand: !!opt.stand, crew: opt.crew || {}, cz: opt.cz }); inst.consoles++; };
  addSt([0, yF(D0 + 0.42), D0 + 0.42], PI, { cz: 0.45, crew: { role: V === 'B' ? 'eng' : 'med', seed: 0, pose: 'sit', arms: 'console' }, console: { w: 0.6, h: 0.36, screens: [0, 12], seed: 51, rear: true } });
  addSt([-0.45, yF(D0 + 0.75), D0 + 0.75], PI + 0.35, { cz: 0.42, crew: { role: 'sci', seed: 2, pose: 'sit', arms: 'console' }, console: { w: 0.44, h: 0.36, screens: [1], seed: 52, rear: true } });
  addSt([0.45, yF(D0 + 0.75), D0 + 0.75], PI - 0.35, { cz: 0.42, crew: { role: 'eng', arms: 'type', seed: 4, pose: 'sit' }, console: { w: 0.44, h: 0.36, screens: [9], seed: 53, rear: true } });
  { const z = D0 + 1.35, y = yF(z); B.box(0.6, 0.04, 0.5, 0x3a3630, [0, y + 0.02, z]); B.glow([0.6, 0.008], pal.acc, [0, y + 0.042, z - 0.25], null, 0.9);
    stations.push({ at: [0, y + 0.04, z], yaw: PI, stand: false, crew: { pose: 'sit', role: 'cap', arms: 'point', seed: 0 }, chairBuilt: true, big: true });
    B.push([0, y + 0.04, z], [0, PI, 0], s); brChair(B, { big: true, acc: 0xd8a838 }); B.pop();
    inst.holo++;
    stations.push({ at: [0.6, y, z + 0.45], yaw: PI * 1.25, stand: true, crew: { pose: 'stand', role: 'ops', arms: 'tablet', seed: 2 } }); }
  const ROLES = ['sci', 'sec', 'eng', 'ops', 'med', 'sci'], ARMS = ['type', 'console', 'tablet', 'hips', 'type', 'console'];
  let rowI = 0;
  for (let z = D0 + 2.05; z < D1 - 0.55; z += 0.78, rowI++) {
    for (const sx of [-1, 1]) {
      const x = sx * Math.max(0.42, wA(z) - 0.28), stand = (rowI + (sx > 0 ? 1 : 0)) % 3 === 0;
      const ri = (rowI * 2 + (sx > 0 ? 1 : 0));
      addSt([x, yF(z), z], sx * PI / 2, { stand, chair: !stand, cz: stand ? 0.3 : 0.42, crew: { role: ROLES[ri % ROLES.length], arms: stand ? (ri % 2 ? 'tablet' : 'type') : ARMS[ri % ARMS.length], seed: 5 + ri, pose: stand ? 'stand' : 'sit' }, console: { w: 0.52, h: stand ? 0.52 : 0.36, screens: [ (ri * 3) % 15, (ri * 3 + 7) % 15 === 10 ? 13 : (ri * 3 + 7) % 15 ], seed: 60 + ri } });
    }
    for (const [zzOff, cell] of [[-0.35, (rowI * 2 + 5) % 16], [0.35, (rowI * 2 + 7) % 16]]) {
      const zz = z + zzOff; if (zz < D0 + 1.6 || zz > D1 - 0.2) continue;
      const sx = rowI % 2 ? 1 : -1, w = wA(zz) - 0.02;
      B.box(0.02, 0.18, 0.3, 0x111317, [sx * w, 0.12, zz]); B.screen(0.28, 0.16, cell === 10 ? 13 : cell, [sx * (w - 0.015), 0.12, zz], [0, -sx * PI / 2, 0], { b: 1.05, halo: pal.acc }); }
  }
  { const z = D1 - 0.32, w = wA(z); B.push([0, yF(z), z], null, s); brConsole(B, { w: Math.min(2.2, w * 2 / s * 0.8), h: 0.5, screens: [10, 9, 13], seed: 59, acc: pal.acc }); B.pop(); inst.consoles++;
    stations.push({ at: [-0.28, yF(z - 0.18), z - 0.22], yaw: 0, stand: true, crew: { pose: 'stand', role: 'eng', arms: 'type', seed: 3 } });
    if (wA(z) > 0.9) stations.push({ at: [0.32, yF(z - 0.18), z - 0.18], yaw: 0.2, stand: true, crew: { pose: 'stand', role: 'sci', arms: 'tablet', seed: 8 } });
    /* t1517u: экран 14 на торце заменён окном на ядро */ }
  // индикаторы: отдельные точки, мигают по своему ритму
  { const cols = [0x00c4e8, 0xffb43a, 0x5dff8a, 0xff3b4a, 0xb07cff, 0xff6ad0];
    for (let i = 0, z = D0 + 0.35; z < D1 - 0.15; z += 0.22, i++) {
      for (const sx of [-1, 1]) { B.box(0.012, 0.012, 0.012, cols[i % cols.length], [sx * Math.min(0.22 + (i % 5) * 0.08, wA(z) * 0.7), yC(z) - 0.04, z], null, { to: 'glow', a: 0.95 }); inst.strips++; }
      B.box(0.01, 0.01, 0.01, cols[(i + 2) % cols.length], [((i % 7) - 3) * 0.12, yF(z) + 0.02, z], null, { to: 'glow', a: 0.85 }); } }

  const decorIC = t1452IcDecor(B, D0, D1, yF, yC, wA);
  const g = B.build({ name: 't1437-chrysalis-bridge' });
  let uHue = null, uBlink = null;
  g.traverse(m => { if (m.userData.interior === 'screens') uHue = t1437HueAttach(m); if (m.userData.interior === 'glow') uBlink = t1437BlinkAttach(m); });
  const L = brLOD(root, g, lc.toArray()); L.quaternion.copy(q);
  const lifeCrew = [], holoSpin = [];
  const liveRoot = g;
  for (const st of stations) {
    const c = t1437LiveCrew(liveRoot, Object.assign({ at: st.at, yaw: st.yaw, s, pose: st.stand ? (st.crew.pose || 'stand') : (st.crew.pose || 'sit') }, st.crew), lit);
    lifeCrew.push(c);
  }
  // голостолы — отдельные вращающиеся группы
  { const holos = [[0.42, yF(D0 + 1.35), D0 + 1.6]];
    if (D1 - D0 > 4) holos.push([ -0.4, yF(D0 + 3.1), D0 + 3.1 ]);
    if (D1 - D0 > 6.5) holos.push([ 0.35, yF(D0 + 5.2), D0 + 5.2 ]);
    for (const p of holos) { if (p[2] > D1 - 0.5) continue;
      const Hb = new BrB({ amb: lit.amb, sky: lit.sky, lamps: lit.lamps });
      Hb.push(p, null, s * 0.85); brHolo(Hb, { r: 0.18, col: pal.acc, planet: V === 'B' ? 0xffb43a : 0x5dff8a }); Hb.pop();
      const hg = Hb.build({ name: 't1437-holo' });
      const wrap = new THREE.Group(); wrap.position.set(p[0], p[1], p[2]);
      const invH = new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]);
      hg.traverse(m => { if (m.geometry) { m.geometry.applyMatrix4(invH); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere(); } m.userData.cap = true; m.userData.fxOnly = true; });
      wrap.add(hg); liveRoot.add(wrap); holoSpin.push(wrap); inst.holo++; } }
  // ходящий экипаж по проходу
  { const zA = D0 + 1.85, zB = Math.max(zA + 1.2, D1 - 0.7);
    if (zB - zA > 1.0) {
      lifeCrew.push(t1437LiveCrew(liveRoot, { at: [0.22, yF((zA + zB) / 2), zA], yaw: 0, s, pose: 'step', role: 'ops', arms: 'tablet', seed: 11, walk: true, z0: zA, z1: zB, wWalk: 0.16 }, lit));
      if (zB - zA > 2.2) lifeCrew.push(t1437LiveCrew(liveRoot, { at: [-0.20, yF((zA + zB) / 2), (zA + zB) / 2], yaw: Math.PI, s, pose: 'step', role: 'med', arms: 'hips', seed: 14, walk: true, z0: zA + 0.3, z1: zB - 0.2, wWalk: 0.13 }, lit));
    } }
  const glass = phys(V === 'B' ? 0xffe0b0 : 0xc8ffd0, { metalness: 0.05, roughness: 0.02, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, envMapIntensity: 1.8, side: THREE.DoubleSide });
  const gm = k.add(new THREE.SphereGeometry(RL * 0.98, 28, 10, 0, TAU, 0, PI / 2), glass); gm.position.copy(lc).addScaledVector(ax, 0.02); gm.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, 0))); gm.scale.set(1, 0.22, 1); gm.renderOrder = 3; gm.userData.t1408glass = true;
  // t1517u: стекло окна и зелёное ядро (пульс 2.5 с) — отдельные меши, чтобы не слить в атлас экранов.
  const glassMat = phys(V === 'B' ? 0xffe0b0 : 0xc8ffd0, { metalness: 0.05, roughness: 0.02, transparent: true, opacity: 0.15, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide });
  const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(winW * 0.98, winH * 0.98), glassMat);
  winGlass.position.set(0, winY, D1 + 0.005); winGlass.renderOrder = 2; winGlass.userData.cap = true; winGlass.frustumCulled = false; g.add(winGlass);
  const coreMat = phys(0x0c3a14, { emissive: 0x3ce05a, emissiveIntensity: 1.6, metalness: 0.12, roughness: 0.7, toneMapped: false });
  const coreBall = new THREE.Mesh(new THREE.SphereGeometry(niche.cr, 20, 16), coreMat);
  coreBall.position.set(0, winY, niche.cz);   // t1533u: ядро в нише, на подвесах coreBall.userData.cap = true; coreBall.frustumCulled = false; g.add(coreBall);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x5dff8a, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(niche.cr * 1.3, 16, 12), glowMat);
  coreGlow.position.copy(coreBall.position); coreGlow.renderOrder = 1; coreGlow.userData.cap = true; coreGlow.userData.fxOnly = true; coreGlow.frustumCulled = false; g.add(coreGlow);
  const washMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const wash = new THREE.Mesh(niche.wash, washMat); wash.renderOrder = 1; wash.userData.cap = true; wash.userData.fxOnly = true; wash.frustumCulled = false; g.add(wash);   // t1533u: свет ядра на стенах ниши
  const life = { lod: L, t: 0, uHue, uBlink, crew: lifeCrew, holo: holoSpin, corePulse: { core: coreBall, glow: coreGlow, ei0: 1.15, ei1: 2.55, op0: 0.06, op1: 0.24, period: 2.5, wash, wo0: 0.25, wo1: 1.0 } };
  k.rec.bridgeLife = life;
  k.rec.t1408 = { bridge: { tris: g.userData.tris, dc: g.userData.drawCalls + 1 + lifeCrew.length * 4 + holoSpin.length }, cutMeshes: cut.length, anchor: lc.toArray(), axis: ax.toArray(), depth: D0, roomDepth: D1 - D0, t1533: { nicheDepth: +niche.dep.toFixed(3), free: +niche.free.toFixed(3) }, wantDepth: WANT_D, room: ST.map(o => ({ z: +o.z.toFixed(2), w: +o.w.toFixed(2), yF: +o.yF.toFixed(2), yC: +o.yC.toFixed(2), f: o.f })), crew: lifeCrew.length, instruments: inst, t1440: { fill: fillIC, fillN: fillIC.length, fillI: 0.76, fillR: 1.95, fillColor: FILL_IC, amb: ambIC, sky: skyIC, lamps: lampsIC.length }, t1452: { v: 'D', fillN: fillIC.length, fillI: 0.76, fillR: 1.95, fillColor: FILL_IC, amb: ambIC, sky: skyIC, lamps: lampsIC.length, zones: (zonesIC || []).length, decor: decorIC, baseLampK: 1.2, ambK: 2.20 } };
});

// слить детей группы по материалу (меньше draw call): геометрии переводятся в систему группы, без индексов
function t1408Merge(grp) {
  grp.updateMatrixWorld(true); const inv = grp.matrixWorld.clone().invert(), by = new Map();
  grp.traverse(o => { if (!o.isMesh || o === grp) return; const arr = by.get(o.material) || by.set(o.material, []).get(o.material); arr.push(o); });
  const out = [];
  for (const [mat, list] of by) { const P = [], N = [], U = [];
    for (const m of list) { let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(inv.clone().multiply(m.matrixWorld)); if (!g.attributes.normal) g.computeVertexNormals();
      P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); if (g.attributes.uv) U.push(...g.attributes.uv.array); else U.push(...new Array(g.attributes.position.count * 2).fill(0)); g.dispose(); m.geometry.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeBoundingBox(); g.computeBoundingSphere();
    const mm = new THREE.Mesh(g, mat); mm.frustumCulled = false; mm.userData.cap = true; mm.renderOrder = list[0].renderOrder; out.push(mm); }
  for (const c of grp.children.slice()) grp.remove(c); for (const m of out) grp.add(m); return out;
}

// ===== 8 · Ghost Trireme: настоящий корабль внутри, призрак — голограмма вокруг него =====
function ghostHoloAttach(mat, fx, kind) {
  mat.userData.t1408holo = kind; mat.depthWrite = false;
  mat.onBeforeCompile = sh => { sh.uniforms.uHoloT = fx.uT; sh.uniforms.uHoloK = { value: kind === 'hull' ? 1 : 0.6 };
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uHoloT; uniform float uHoloK;\nvoid main() {')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { float fr = 1.0 - abs(dot(normalize(vViewPosition), normal)); fr = pow(clamp(fr, 0.0, 1.0), 1.6);
        float sl = 0.62 + 0.38 * smoothstep(0.35, 0.65, fract(gl_FragCoord.y * 0.25 - uHoloT * 2.2));
        float band = smoothstep(0.0, 0.08, abs(fract(gl_FragCoord.y * 0.004 - uHoloT * 0.35) - 0.5));
        float fl = 0.92 + 0.08 * sin(uHoloT * 37.0) * sin(uHoloT * 13.0);
        gl_FragColor.rgb = gl_FragColor.rgb * (0.65 + 0.9 * fr) * fl + vec3(0.25, 0.95, 1.0) * fr * 0.55 * uHoloK + vec3(0.2, 0.7, 0.8) * (1.0 - band) * 0.35;
        gl_FragColor.a = clamp(gl_FragColor.a * (0.28 + 0.95 * fr) * sl, 0.0, 1.0); }`); };
  mat.customProgramCacheKey = () => 't1408holo-' + kind; mat.needsUpdate = true;
}
t1408After(8, k => {
  const V = T1408V()[8] || 'A', root = k.root;
  // призрачные материалы корпуса: прозрачнее; внутренний дубль корпуса (ghIn) скрыт — внутри теперь настоящий корабль
  const mats = new Map(); root.traverse(m => { if (m.isMesh && m.material && m.material.transparent && !m.userData.t1408) mats.set(m.material, (mats.get(m.material) || 0) + 1); });
  let fx = null; if (V === 'B') fx = k.rec.fx = { kind: 'ghost-holo', t: 0, uT: { value: 0 } };
  for (const [mt] of mats) { const op = mt.opacity;
    if (Math.abs(op - 0.35) < 1e-6 && mt.color.getHex() === 0x1a5a6a) { root.traverse(m => { if (m.material === mt) m.visible = false; }); continue; }
    if (V === 'B') ghostHoloAttach(mt, fx, mt.map ? 'hull' : 'trim'); else { mt.opacity = mt.map ? 0.3 : Math.min(op, 0.5); mt.depthWrite = false; } }
  // настоящий корабль: «Shade» — тёмный воронёный корвет, янтарная кабина, две гондолы, ряды окон
  const kg = k.group([0, -0.8, 0.1]), PIh = Math.PI / 2;
  const hullM = tmat(0x7a8490, 'panel', 5, 1, { metalness: 0.7, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, bs: 1.0, emissive: 0x1a1e24, emissiveIntensity: 1, transparent: false, depthWrite: true, side: THREE.FrontSide });   // t1549u: корпус внутреннего корабля непрозрачный, внутренние грани не видны
  const darkM = std(0x3a2a1c, { metalness: 0.8, roughness: 0.4, emissive: 0x120a04, emissiveIntensity: 1 }), trimM = std(0x8a929e, { metalness: 0.95, roughness: 0.25 });
  const amb = glowM(0xffb43a, 2.4), cyan = glowM(0x6effe0, 2.6), winM = glowM(0xffe2a8, 1.8), redL = glowM(0xff3b4a, 2.6);
  const canM = phys(0x2a1a08, { metalness: 0.2, roughness: 0.05, emissive: 0xff9a2a, emissiveIntensity: 0.55, clearcoat: 1 });
  const juncM = std(0x2a3038, { metalness: 0.92, roughness: 0.32, side: THREE.DoubleSide, transparent: false, depthWrite: true });   // t1559u: opaque junction collars at nozzle-hull joins
  kg.lathe([[0.02, -4.3], [0.3, -3.8], [0.55, -2.7], [0.7, -1.2], [0.74, 0.6], [0.7, 2.2], [0.6, 3.3], [0.5, 3.9]], hullM, { seg: 8, sx: 1.0, sy: 0.8, phi0: PI / 8, sew: 'all' });   // t1559u: cap nose and open stern of the inner hull
  kg.lathe([[0.5, 3.7], [0.62, 3.95], [0.5, 4.2]], darkM, { seg: 8, sy: 0.62, phi0: PI / 8, sew: 'front' });   // t1559u: cap collar's forward opening (aft stays open around the nozzle)
  kg.lathe([[0.34, 4.18], [0.54, 4.18], [0.54, 4.22], [0.34, 4.22], [0.34, 4.18]], juncM, { seg: 16, sy: 0.62, phi0: PI / 8 });   // t1559u: washer at centre nozzle-hull join (inner hole stays open for the throat)
  kg.ball(0.42, canM, { p: [0, 0.42, -2.2], s: [0.85, 0.55, 1.9], ws: 20, hs: 10, th: PI * 0.5 });
  kg.ring(0.42, 0.04, trimM, { p: [0, 0.42, -2.2], r: [PIh, 0, 0], s: [0.85, 1.9, 1], ts: 32 });
  kg.box(0.34, 0.22, 3.2, hullM, { p: [0, 0.52, 0.9] }); kg.box(0.12, 0.05, 3.0, amb, { p: [0, 0.645, 0.9] });   // хребет с янтарной жилой
  kg.fin([[0.5, 0.9], [0.95, 2.6], [0.92, 3.4], [0.5, 3.3]], 0.08, darkM, { p: [0, 0, 0] });   // спинной киль
  kg.fin([[0.05, -0.5], [-0.8, 1.8], [-0.78, 2.6], [0.05, 2.6]], 0.08, darkM, { p: [0, 0, 0] });   // брюшной киль (t1548u: корень утоплен в корпус, пластина не висит)
  k.mirror(sx => {
    kg.box(0.5, 0.1, 1.2, hullM, { p: [sx * 0.72, -0.08, 1.4], r: [0, 0, sx * 0.12] });   // пилон
    kg.lathe([[0.05, -0.2], [0.26, 0.3], [0.32, 1.4], [0.3, 2.6], [0.26, 3.2]], hullM, { p: [sx * 1.0, -0.15, 0], seg: 10, sew: 'front' });   // гондола, t1559u: cap nose
    kg.lathe([[0, 3.00], [0.28, 3.00]], hullM, { p: [sx * 1.0, -0.15, 0], seg: 10, sew: 'all' });   // t1559u: bulkhead just forward of the gondola nozzle so the housing is not see-through
    kg.lathe([[0.16, 3.18], [0.30, 3.18], [0.30, 3.22], [0.16, 3.22], [0.16, 3.18]], juncM, { p: [sx * 1.0, -0.15, 0], seg: 16 });   // t1559u: washer at gondola nozzle-hull join
    kg.ring(0.31, 0.03, trimM, { p: [sx * 1.0, -0.15, 1.2], ts: 20 }); kg.ring(0.31, 0.03, trimM, { p: [sx * 1.0, -0.15, 2.2], ts: 20 });
    // t1547u: flat discs removed; bells are added after merge so engine sprites survive
    kg.box(0.05, 0.05, 1.0, amb, { p: [sx * 1.0, 0.17, 1.4] }); kg.box(0.03, 0.04, 6.2, amb, { p: [sx * 0.62, 0.3, -0.6], r: [0, -sx * 0.04, 0] });   // янтарные бортовые жилы
    for (let i = 0; i < 9; i++) kg.box(0.03, 0.07, 0.12, winM, { p: [sx * 0.69, 0.1, -1.3 + i * 0.36] });   // ряд окон
    for (let i = 0; i < 6; i++) kg.box(0.03, 0.05, 0.09, winM, { p: [sx * 0.67, -0.14, -0.8 + i * 0.42] });
    kg.ball(0.05, sx > 0 ? cyan : redL, { p: [sx * 1.0, -0.15, -0.22] });   // ходовые огни
    kg.box(0.6, 0.03, 0.5, darkM, { p: [sx * 0.55, -0.4, -3.0], r: [0, sx * 0.4, 0] });   // носовые канарды
    for (const z of [-1.6, -0.4, 0.8]) kg.box(0.5, 0.03, 0.04, trimM, { p: [sx * 0.55, 0.38, z], r: [0, 0, -sx * 0.5] });   // поперечные шпангоуты на спине
  });
  kg.ball(0.06, amb, { p: [0, 0.05, -4.28] });   // носовой огонь
  // голопроекторы: линзы на корпусе; в варианте B — бледные лучи к оболочке-призраку
  const emit = [[0, 0.66, -0.6, [0, 1, 0]], [0, -0.62, 0.6, [0, -1, 0]], [0.74, 0.0, -0.2, [1, 0, 0]], [-0.74, 0.0, -0.2, [-1, 0, 0]], [0, 0.1, -3.9, [0, 0.3, -1]]];
  for (const [x, y, z, n] of emit) { kg.ball(0.07, cyan, { p: [x, y, z], ws: 10, hs: 8 }); kg.ring(0.085, 0.02, trimM, { p: [x, y, z], r: [n[1] ? PIh : 0, n[0] ? PIh : 0, 0], ts: 16 }); }
  sewHoles(kg.root);   // t1559u: cap marked lathe ends before merge (merge drops index and sew flags)
  const merged = t1408Merge(kg.root);
  // t1547u / t1546-holonozzle-v1: nozzles replace the old stern discs — bell, dark throat, rim; same size and place
  const nozShell = std(0x2a3038, { metalness: 0.92, roughness: 0.32, side: THREE.DoubleSide });
  kg.engine([0, 0, 4.2], 0.4, 0x6effe0, nozShell, { recess: true });
  k.mirror(sx => { kg.engine([sx * 1.0, -0.15, 3.2], 0.22, 0x6effe0, nozShell, { recess: true }); });
  if (V === 'B') { const beamM = new THREE.MeshBasicMaterial({ color: 0x6effe0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const bg = []; for (const [x, y, z, n] of emit) { const L = n[2] ? 1.9 : (n[1] > 0 ? 0.45 : (n[1] < 0 ? 0.85 : 0.7)), c = new THREE.ConeGeometry(L * 0.7, L, 18, 1, true); c.translate(0, -L / 2, 0); c.rotateX(PI);
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(YUP, V3(n).normalize())); c.translate(x, y - 0.8, z + 0.1); bg.push(c); }
    const P = []; for (const g of bg) { const q = g.toNonIndexed(); P.push(...q.attributes.position.array); }
    const gb = new THREE.BufferGeometry(); gb.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const bm = new THREE.Mesh(gb, beamM); bm.userData.cap = true; bm.userData.fxOnly = true; bm.renderOrder = 2; bm.frustumCulled = false; root.add(bm); }
  let tris = 0; for (const m of merged) tris += m.geometry.attributes.position.count / 3;
  k.rec.t1408 = { bridge: { tris: Math.round(tris), dc: merged.length + (V === 'B' ? 1 : 0) }, anchor: [0, -0.3, 0] };
});

// ===== 6 · Odin Spike: молнии по кончикам шипов короны =====
function odinBoltShape(fx, b) { const A = fx.tips[b.i], Bp = fx.tips[b.j], R = fx.R, n = b.pts.length - 1, d = Bp.clone().sub(A), L = d.length();
  const out = fx.out[b.i].clone().add(fx.out[b.j]).normalize(), side = new THREE.Vector3().crossVectors(d, out).normalize();
  for (let s = 0; s <= n; s++) { const t = s / n, env = Math.sin(PI * t), p = A.clone().addScaledVector(d, t).addScaledVector(out, env * L * b.bow);
    if (s > 0 && s < n) p.addScaledVector(out, (R() - 0.5) * L * 0.16 * Math.sqrt(env)).addScaledVector(side, (R() - 0.5) * L * 0.16 * Math.sqrt(env)); b.pts[s].copy(p); } }
function odinBoltPick(fx, b) { const R = fx.R, N = fx.nT; let i, j;
  if (fx.center && R() < 0.14) { i = Math.floor(R() * N); j = N; } else { i = Math.floor(R() * (N - 1)); j = Math.min(N - 1, i + (R() < 0.55 ? 2 : 1)); if (i === j) j = i - 1; }
  b.i = i; b.j = j; b.life = 0; b.ttl = 0.08 + R() * 0.2; b.gap = R() < 0.3 ? R() * 0.2 : 0; b.bow = 0.03 + R() * 0.09; odinBoltShape(fx, b); }
function odinArcs(fx, dt) { fx.t += dt; const pos = fx.geo.attributes.position.array, col = fx.geo.attributes.color.array, cc = fx.core, cg = fx.glowC; let w = 0;
  const _d = new THREE.Vector3(), _n1 = new THREE.Vector3(), _n2 = new THREE.Vector3(), _c = new THREE.Vector3();
  const quad = (a, b2, n, wd, c, k2) => { const v = [a.clone().addScaledVector(n, -wd), a.clone().addScaledVector(n, wd), b2.clone().addScaledVector(n, wd), b2.clone().addScaledVector(n, -wd)];
    for (const q of [0, 1, 2, 0, 2, 3]) { pos[w * 3] = v[q].x; pos[w * 3 + 1] = v[q].y; pos[w * 3 + 2] = v[q].z; col[w * 3] = c.r * k2; col[w * 3 + 1] = c.g * k2; col[w * 3 + 2] = c.b * k2; w++; } };
  const tipB = new Float32Array(fx.tips.length + 1);
  for (const b of fx.bolts) { b.life += dt; if (b.life > b.ttl + b.gap) (fx.pick || odinBoltPick)(fx, b);
    if (Math.floor(fx.t * 30) !== b.fr) { b.fr = Math.floor(fx.t * 30); odinBoltShape(fx, b); }
    if (b.life > b.ttl) continue; const k2 = Math.min(1, (1 - b.life / b.ttl) * 1.6) * (0.75 + 0.25 * fx.R()); tipB[b.i] = Math.max(tipB[b.i], k2); tipB[b.j] = Math.max(tipB[b.j], k2);
    for (let s = 0; s < b.pts.length - 1; s++) { const a = b.pts[s], c2 = b.pts[s + 1]; _d.copy(c2).sub(a).normalize(); _c.copy(a).add(c2).multiplyScalar(0.5);
      _n1.copy(fx.out[b.i]).cross(_d).normalize(); _n2.crossVectors(_d, _n1).normalize();
      quad(a, c2, _n1, fx.wCore, cc, k2); quad(a, c2, _n2, fx.wCore, cc, k2); quad(a, c2, _n1, fx.wGlow, cg, k2 * 0.4); quad(a, c2, _n2, fx.wGlow, cg, k2 * 0.4); } }
  for (; w < fx.maxV; w++) { pos[w * 3] = pos[w * 3 + 1] = pos[w * 3 + 2] = 0; }
  fx.geo.attributes.position.needsUpdate = true; fx.geo.attributes.color.needsUpdate = true;
  const pc = fx.pts.geometry.attributes.color.array; for (let i = 0; i < fx.tips.length; i++) { const k2 = 0.28 + 0.72 * tipB[i] + 0.06 * Math.sin(fx.t * 9 + i * 1.7); pc[i * 3] = fx.spark.r * k2; pc[i * 3 + 1] = fx.spark.g * k2; pc[i * 3 + 2] = fx.spark.b * k2; }
  fx.pts.geometry.attributes.color.needsUpdate = true; }
t1408After(6, k0 => {
  const V = T1408V()[6] || 'A', g = k0.root.children.find(c => c.isGroup);
  const cr = g.children.find(c => c.isGroup && Math.abs(c.position.y - 2.2) < 1e-6 && Math.abs(c.position.z - 3.0) < 1e-6); if (!cr) return;
  const tips = [], out = [];
  for (let i = 0; i < 17; i++) { const a = -PI * 0.62 + i / 16 * PI * 1.24, L = 1.2 + (i % 2 ? 0.7 : 1.4) * (1 - Math.abs(a) / PI * 0.6), d = V3([Math.sin(a), Math.cos(a), 0.12]).normalize();
    tips.push(V3([Math.sin(a) * 0.9, Math.cos(a) * 0.9, 0]).addScaledVector(d, L + 0.03)); out.push(V3([Math.sin(a), Math.cos(a), 0]).normalize()); }
  const cB = V === 'B'; if (cB) { tips.push(V3([0, 0, -0.25])); out.push(V3([0, 0, -1])); }
  const NB = cB ? 9 : 8, NS = 14, maxV = NB * NS * 4 * 6, geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.frustumCulled = false; m.renderOrder = 2; m.userData.cap = true; m.userData.fxOnly = true; m.userData.odinArcs = true; cr.root ? cr.root.add(m) : cr.add(m);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(tips.slice(0, 17).flatMap(v => v.toArray()), 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(17 * 3), 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: shotTexture('glow'), size: 0.55, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  pts.frustumCulled = false; pts.renderOrder = 2; pts.userData.cap = true; pts.userData.fxOnly = true; cr.add(pts);
  const fx = { kind: 'odin-arcs', t: 0, R: rng(6061), tips, out, geo, pts, maxV, center: cB, nT: 17, wCore: 0.014, wGlow: 0.08,
    core: new THREE.Color(cB ? 0xf0e4ff : 0xe8f4ff), glowC: new THREE.Color(cB ? 0x9a6aff : 0x3f8dff), spark: new THREE.Color(cB ? 0xc8a8ff : 0x8ac4ff), bolts: [] };
  for (let i = 0; i < NB; i++) { const b = { pts: Array.from({ length: NS + 1 }, () => new THREE.Vector3()), fr: -1 }; odinBoltPick(fx, b); b.life = fx.R() * b.ttl; fx.bolts.push(b); }
  k0.rec.fx = fx; odinArcs(fx, 0);
  k0.rec.t1408 = { bridge: { tris: NB * NS * 8, dc: 2 }, anchor: null, crown: true };
});

// ---------- t1412u: мостики с экипажем — Void Catamaran (#13) и Ring Diver (#11) ----------
// t1412: варианты мостиков выбраны капитаном (t1415s6336) и зафиксированы в коде
// Как t1408: запечённый свет, слитые меши, LOD (t1443u: 6 диагоналей / гистерезис), роботы-Optimus, объёмная рубка. Существующие мостики t1408 не трогаем.
const T1412_PICK = Object.freeze({ 13: 'C', 11: 'B' });
const T1412V = () => T1412_PICK;
BR_PAL.V = { key: 0xe8d0ff, acc: 0xb44cff, warm: 0xff9ad8, floor: 0x2a2432, wall: 0x241e2a, trim: 0xb44cff, alert: 0xff6ad0, amb: 0.33, sky: 0xc8b0e0 };
BR_PAL.D = { key: 0xd0e8ff, acc: 0x3a8cff, warm: 0x7ef0ff, floor: 0x222830, wall: 0x1c222a, trim: 0x6ab0ff, alert: 0x4a9cff, amb: 0.34, sky: 0xa8c8e8 };
function t1412Hide(root, pred) { let n = 0; root.traverse(o => { if ((o.isMesh || o.isSprite || o.isLine) && pred(o)) { o.visible = false; o.userData.t1412hide = true; n++; } }); return n; }
function t1412AtC(st, z, key) { if (z <= st[0].z || z >= st[st.length - 1].z) { const e = Math.abs(z - st[0].z) < Math.abs(z - st[st.length - 1].z) ? st[0] : st[st.length - 1]; return e[key]; }
  for (let i = 0; i + 1 < st.length; i++) { const a = st[i], b = st[i + 1]; if ((z - a.z) * (z - b.z) <= 0) { const t = (z - a.z) / (b.z - a.z || 1); return a[key] + (b[key] - a[key]) * t; } } return st[0][key]; }
// капля-фонарь: сечения {z,y,h,w} — основание на спине корпуса (y), высота h, полуширина w; u=0…1 от левого борта через темя к правому
function t1412CanopyGeo(st, nu = 20, nv = 28) {
  const pos = [], uv = [], idx = [];
  const P = (u, v) => { const t = v * (st.length - 1), i = Math.min(st.length - 2, Math.floor(t)), f = t - i, a = st[i], b = st[i + 1];
    const z = a.z + (b.z - a.z) * f, y = a.y + (b.y - a.y) * f, h = Math.max(0.01, a.h + (b.h - a.h) * f), w = Math.max(0.01, a.w + (b.w - a.w) * f);
    const ang = u * PI; return [Math.cos(ang) * w, y + Math.sin(ang) * h, z]; };
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = P(i / nu, j / nv); pos.push(p[0], p[1], p[2]); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function t1412CanopyFrame(k, st, mat, glowCol, o = {}) {
  const nR = o.ribs ?? 6, nH = o.hoops ?? 5, rr = o.r ?? 0.018, pts = (u) => st.map(s => { const a = u * PI; return [Math.cos(a) * s.w, s.y + Math.sin(a) * s.h, s.z]; });
  k.horn(pts(0.5), rr * 1.15, rr * 0.9, mat, { rs: 5, seg: 28 });   // хребет
  k.horn(pts(0.08), rr * 0.9, rr * 0.7, mat, { rs: 5, seg: 24 }); k.horn(pts(0.92), rr * 0.9, rr * 0.7, mat, { rs: 5, seg: 24 });   // пороговые рельсы
  for (let i = 1; i < nR; i++) { const u = i / nR; if (Math.abs(u - 0.5) < 0.08) continue; k.horn(pts(u), rr * 0.7, rr * 0.55, mat, { rs: 4, seg: 20 }); }
  for (let i = 1; i < nH; i++) { const t = i / nH, z = st[0].z + (st[st.length - 1].z - st[0].z) * t, y = t1412AtC(st, z, 'y'), h = t1412AtC(st, z, 'h'), w = t1412AtC(st, z, 'w');
    const ring = []; for (let j = 0; j <= 16; j++) { const a = j / 16 * PI; ring.push([Math.cos(a) * w, y + Math.sin(a) * h, z]); }
    k.horn(ring, rr * 0.6, rr * 0.6, mat, { rs: 4, seg: 16 }); }
  if (glowCol != null) { const ridge = pts(0.5).map((p, i) => i === 0 || i === pts(0.5).length - 1 ? p : [p[0], p[1] + 0.01, p[2]]); k.horn(ridge, 0.008, 0.006, glowM(glowCol, 1.8), { rs: 4, seg: 24 }); }
}
function t1412Glass(k, st, col, opacity, ei = 0.08) {
  const mat = phys(col, { metalness: 0.05, roughness: 0.02, transparent: true, opacity, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, envMapIntensity: 1.8, emissive: col, emissiveIntensity: ei, side: THREE.DoubleSide });
  const m = k.add(t1412CanopyGeo(st, 22, 32), mat); m.renderOrder = 3; m.userData.cap = true; m.userData.t1412glass = true; return m;
}
function t1412KeepHull(m, colors) { if (m.userData.cap || m.userData.nozzle !== undefined || !m.material || m.material.transparent || m.material.blending === THREE.AdditiveBlending) return false;
  if (m.geometry && m.geometry.type === 'TorusGeometry') return false; const c = m.material.color && m.material.color.getHex(); return colors.includes(c); }
function t1412Win(root, st, colors, o = {}) {
  const z0 = st[0].z, z1 = st[st.length - 1].z, L = z1 - z0, za = z0 + L * (o.zPad ?? 0.20), zb = z1 - L * (o.zPad ?? 0.20);
  const midW = Math.max(...st.map(s => s.w)) * (o.wK ?? 0.68), y0 = Math.min(...st.map(s => s.y)) - (o.yDrop ?? 0.22);
  return t1408Cut(root, t1408Prism([[-midW, y0], [midW, y0], [midW, 4.2], [-midW, 4.2]], za, zb), m => m.parent === root && t1412KeepHull(m, colors));
}

// ===== 13 · Void Catamaran: один обтекаемый мостик вместо рубки из прямоугольников =====
t1408After(13, k => {
  const V = T1412V()[13] || 'A', pal = BR_PAL[V === 'C' ? 'V' : (V === 'B' ? 'C' : 'V')], root = k.root;
  // снять два блока, антенну и детали, попавшие в их объём (клёпки на спине корпуса под новой рубкой всё равно скрыты фонарём)
  const inVol = p => (Math.abs(p.x) <= 0.88 && p.y >= 1.96 && p.y <= 2.50 && p.z >= -0.18 && p.z <= 2.98) || (Math.abs(p.x) <= 0.63 && p.y >= 2.36 && p.y <= 2.78 && p.z >= 0.92 && p.z <= 2.68)
    || (Math.abs(p.x - 0.3) <= 0.12 && p.y >= 2.45 && p.y <= 3.85 && Math.abs(p.z - 2) <= 0.12);
  const hid = t1412Hide(root, o => {
    const g = o.geometry, p = o.position, par = (g && g.parameters) || {};
    if (g && g.type === 'BoxGeometry' && Math.abs(p.x) < 1e-3 && ((Math.abs(p.y - 2.2) < 1e-3 && Math.abs(p.z - 1.4) < 1e-3 && Math.abs(par.width - 1.6) < 1e-3) || (Math.abs(p.y - 2.55) < 1e-3 && Math.abs(p.z - 1.8) < 1e-3 && Math.abs(par.width - 1.1) < 1e-3))) return true;
    if (g && g.type === 'CylinderGeometry' && Math.abs(p.x - 0.3) < 1e-3 && Math.abs(p.y - 3.1) < 1e-3 && Math.abs(p.z - 2) < 1e-3) return true;
    if (g && g.type === 'SphereGeometry' && Math.abs(p.x - 0.3) < 1e-3 && Math.abs(p.y - 3.7) < 1e-3 && Math.abs(p.z - 2) < 1e-3) return true;
    return inVol(p) && p.y >= 1.96;
  });
  // сечения фонаря: основание = спина центральной рубки B; варианты — длина/высота/профиль
  const st = V === 'B'
    ? [{ z: -0.15, y: 2.04, h: 0.04, w: 0.10 }, { z: 0.25, y: 2.06, h: 0.70, w: 0.42 }, { z: 0.85, y: 2.09, h: 1.22, w: 0.68 }, { z: 1.45, y: 2.10, h: 1.32, w: 0.74 }, { z: 2.05, y: 2.08, h: 1.05, w: 0.62 }, { z: 2.65, y: 2.04, h: 0.45, w: 0.32 }, { z: 3.05, y: 2.01, h: 0.05, w: 0.08 }]
    : V === 'C'
    ? [{ z: -1.15, y: 2.00, h: 0.04, w: 0.08 }, { z: -0.55, y: 2.03, h: 0.42, w: 0.38 }, { z: 0.15, y: 2.07, h: 0.82, w: 0.62 }, { z: 1.05, y: 2.10, h: 1.08, w: 0.72 }, { z: 1.95, y: 2.08, h: 0.98, w: 0.66 }, { z: 2.75, y: 2.04, h: 0.58, w: 0.42 }, { z: 3.45, y: 1.98, h: 0.05, w: 0.08 }]
    : [{ z: -1.05, y: 2.00, h: 0.04, w: 0.08 }, { z: -0.45, y: 2.03, h: 0.48, w: 0.40 }, { z: 0.25, y: 2.07, h: 0.88, w: 0.60 }, { z: 1.15, y: 2.10, h: 1.02, w: 0.68 }, { z: 2.05, y: 2.08, h: 0.86, w: 0.58 }, { z: 2.85, y: 2.03, h: 0.42, w: 0.30 }, { z: 3.45, y: 1.98, h: 0.05, w: 0.08 }];
  const cut = t1412Win(root, st, [0x3a3e4a], { zPad: 0.16, wK: 0.70, yDrop: 0.20 });
  // объёмная рубка: пол чуть ниже спины корпуса (через вырез), потолок под стеклом. Подгонка ДО рамки/стекла — иначе рельсы жмут сечение.
  const ST = st.map(s => ({ z: s.z, w: Math.max(0.16, s.w * 0.86), yF: 1.16, yC: s.y + 0.05 }));  // стены только до спины корпуса — под стеклом открытый объём
  brRoomFit(root, ST, [0, 1.55], 0.07);
  const yF = z => brAt(ST, z, 'yF'), wA = z => brAt(ST, z, 'w'), s = V === 'B' ? 0.52 : 0.48;
  const zm = (ST[0].z + ST[ST.length - 1].z) / 2;
  const frameMat = std(V === 'C' ? 0x2a2432 : 0x23262e, { metalness: 0.75, roughness: 0.35 });
  { const fg = k.group(); t1412CanopyFrame(fg, st, frameMat, V === 'B' ? 0x00c4e8 : 0xb44cff, { ribs: V === 'C' ? 8 : (V === 'B' ? 5 : 6), hoops: V === 'C' ? 6 : 4, r: V === 'C' ? 0.022 : 0.016 }); t1408Merge(fg.root); }
  const gCol = V === 'B' ? 0xc8e8ff : (V === 'C' ? 0xd8b0ff : 0xc8b0ee), gOp = V === 'B' ? 0.12 : (V === 'C' ? 0.15 : 0.13), gEi = V === 'C' ? 0.10 : 0.06;
  t1412Glass(k, st, gCol, gOp, gEi);
  const aft = st[st.length - 2], ay = aft.y + aft.h, tipY = 3.7;   // та же высота, что у старой мачты — хитбокс/масштаб не плывут
  if (V === 'B') { k.fin([[0.02, aft.z - 0.12], [tipY - 0.12 - aft.y, aft.z + 0.02], [tipY - aft.y, aft.z + 0.22], [0.02, aft.z + 0.18]], 0.04, frameMat, { p: [0, aft.y, 0] }); k.ball(0.05, glowM(0xb44cff, 2.2), { p: [0, tipY, aft.z + 0.20] }); }
  else { const mh = tipY - ay; k.cyl(0.028, 0.022, mh, frameMat, { p: [0, ay + mh / 2, aft.z - 0.05] }); k.ball(0.05, glowM(0xb44cff, 2.4), { p: [0, tipY, aft.z - 0.05] }); }
  const B = new BrB({ amb: pal.amb * 1.15, sky: pal.sky, lamps: brLamps(pal, [[[0, t1412AtC(st, zm, 'y') + 0.55, zm], 'key', 1.8, 2.2], [[0, 2.4, ST[0].z + 0.6], 'acc', 1.2, 1.4], [[-0.4, 2.15, zm], 'warm', 1.0, 1.2], [[0.4, 2.15, zm], 'warm', 1.0, 1.2], [[0, 2.2, ST[ST.length - 1].z - 0.5], 'acc', 1.0, 1.3]]) });
  B.bag = [];
  brRoom(B, ST, { floor: pal.floor, wall: pal.wall, wall2: 0x2e2836, ceil: 0x1a1620, ribs: 0x3a3444, openCeil: true });
  { const S0 = ST[0], S1 = ST[ST.length - 1]; B.box(S0.w * 2, S0.yC - S0.yF, 0.03, pal.wall, [0, (S0.yF + S0.yC) / 2, S0.z]); B.box(S1.w * 2, S1.yC - S1.yF, 0.03, pal.wall, [0, (S1.yF + S1.yC) / 2, S1.z]); }
  for (let i = 1; i < ST.length - 1; i++) B.box(ST[i].w * 1.6, 0.006, 0.012, pal.trim, [0, ST[i].yF + 0.004, ST[i].z], null, { emit: 0.8 });
  for (let i = 0; i + 1 < ST.length; i++) { const a = ST[i], b = ST[i + 1], z = (a.z + b.z) / 2, L = Math.abs(b.z - a.z), y = (a.yC + b.yC) / 2, w = (a.w + b.w) / 2;
    for (const sx of [-1, 1]) B.box(0.03, 0.04, L, pal.trim, [sx * w, y, z], null, { emit: 1.1 }); }   // комингс по кромке выреза
  const midZ = ST[Math.floor(ST.length / 2)].z;
  brStation(B, [0, yF(ST[0].z + 0.55), ST[0].z + 0.55], PI, s, { acc: pal.acc, cz: 0.42, crew: { role: 'ops', seed: 0 }, console: { w: 0.62, screens: [14, 0, 12], seed: 131, rear: true } });
  brStation(B, [-wA(ST[0].z + 0.95) * 0.45, yF(ST[0].z + 0.95), ST[0].z + 0.95], PI + 0.4, s, { acc: pal.acc, cz: 0.38, crew: { role: 'sci', seed: 2 }, console: { w: 0.46, screens: [1, 7], seed: 132 } });
  brStation(B, [wA(ST[0].z + 0.95) * 0.45, yF(ST[0].z + 0.95), ST[0].z + 0.95], PI - 0.4, s, { acc: pal.acc, cz: 0.38, crew: { role: 'eng', arms: 'type', seed: 4 }, console: { w: 0.46, screens: [9, 5], seed: 133 } });
  { const z = midZ, y = yF(z); B.box(0.55, 0.05, 0.45, 0x322836, [0, y + 0.025, z]); B.glow([0.55, 0.008], pal.acc, [0, y + 0.055, z - 0.2], null, 0.9);
    B.push([0, y + 0.05, z], [0, PI, 0], s); brChair(B, { big: true, acc: 0xd8a838 }); B.pop();
    brLive(B.bag, B, [0, y + 0.05, z], PI, s, { pose: 'sit', role: 'cap', arms: 'point', seed: 0 });
    B.push([0.38, y, z + 0.28], null, s * 0.9); brHolo(B, { r: 0.16, col: pal.acc, planet: 0xb44cff }); B.pop(); }
  if (V !== 'B') brLive(B.bag, B, [0.32, yF(midZ + 0.15), midZ + 0.35], -PI / 2 - 0.2, s, { pose: 'stand', role: 'ops', arms: 'tablet', seed: 2 });
  { const z = ST[ST.length - 1].z - 0.55, y = yF(z), w = wA(z);
    brStation(B, [-w * 0.35, y, z], PI / 2 + 0.2, s, { stand: true, chair: false, acc: pal.acc, cz: 0.32, crew: { role: 'sec', arms: 'type', seed: 1 }, console: { w: 0.5, h: 0.50, screens: [6, 8], seed: 134 } });
    brStation(B, [w * 0.35, y, z], -PI / 2 - 0.2, s, { acc: pal.acc, cz: 0.38, crew: { role: 'eng', seed: 3 }, console: { w: 0.5, screens: [2, 4], seed: 135 } });
    B.screen(Math.min(0.9, w * 1.6), 0.28, 14, [0, (y + brAt(ST, z, 'yC')) / 2 + 0.05, ST[ST.length - 1].z - 0.03], [0, PI, 0], { b: 1.05, halo: pal.acc, ha: 0.18 }); }
  if (V === 'C') brChandelier(B, [0, t1412AtC(st, midZ, 'y') + t1412AtC(st, midZ, 'h') * 0.62, midZ], 0.22, 6, { w: 0.13, h: 0.09, acc: pal.acc, len: 0.16 });
  { const zA = midZ + 0.55, zB = ST[ST.length - 1].z - 0.85; if (zB - zA >= 1.0) B.bag.push({ at: [0.16, yF((zA + zB) / 2), zA], yaw: 0, s, pose: 'step', role: 'ops', arms: 'tablet', seed: 21, walk: true, z0: zA, z1: zB }); }
  const g = B.build({ name: 't1412-voidcat-bridge' }); const L = brLOD(root, g, null);
  t1438AttachLife(k.rec, g, L, { amb: B.amb, sky: B.sky, lamps: B.lamps }, B.bag);
  k.rec.t1412 = { v: V, hide: hid, cutMeshes: cut.length, bridge: { tris: g.userData.tris, dc: g.userData.drawCalls }, anchor: [0, 2.55, 1.4], room: ST.map(o => ({ z: +o.z.toFixed(2), w: +o.w.toFixed(2), yF: +o.yF.toFixed(2), yC: +o.yC.toFixed(2), fit: o.fit })), crew: B.bag.length };
});

// ===== 11 · Ring Diver: мостик с экипажем вместо голубой капли на спине (кольцо и молнии не трогаем) =====
t1408After(11, k => {
  const V = T1412V()[11] || 'A', pal = BR_PAL[V === 'B' ? 'C' : 'D'], root = k.root;
  const hid = t1412Hide(root, o => o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' && o.material && o.material.transparent && Math.abs(o.position.x) < 1e-3 && Math.abs(o.position.y - 1.8) < 1e-3 && Math.abs(o.position.z + 2.5) < 1e-3 && Math.abs((o.scale.z || 1) - 1.5) < 1e-3);
  const st = V === 'B'
    ? [{ z: -3.55, y: 1.42, h: 0.04, w: 0.10 }, { z: -3.05, y: 1.68, h: 0.50, w: 0.52 }, { z: -2.35, y: 1.90, h: 0.74, w: 0.70 }, { z: -1.55, y: 2.04, h: 0.80, w: 0.74 }, { z: -0.75, y: 2.11, h: 0.64, w: 0.58 }, { z: -0.15, y: 2.14, h: 0.28, w: 0.28 }, { z: 0.25, y: 2.15, h: 0.04, w: 0.08 }]
    : V === 'C'
    ? [{ z: -3.70, y: 1.32, h: 0.04, w: 0.10 }, { z: -3.25, y: 1.58, h: 0.62, w: 0.55 }, { z: -2.70, y: 1.80, h: 1.18, w: 0.82 }, { z: -2.15, y: 1.94, h: 1.28, w: 0.88 }, { z: -1.60, y: 2.02, h: 0.95, w: 0.70 }, { z: -1.10, y: 2.08, h: 0.40, w: 0.32 }, { z: -0.70, y: 2.10, h: 0.05, w: 0.08 }]
    : [{ z: -3.75, y: 1.32, h: 0.04, w: 0.10 }, { z: -3.20, y: 1.60, h: 0.58, w: 0.54 }, { z: -2.55, y: 1.85, h: 0.94, w: 0.78 }, { z: -1.90, y: 1.99, h: 1.00, w: 0.82 }, { z: -1.25, y: 2.08, h: 0.78, w: 0.64 }, { z: -0.70, y: 2.11, h: 0.38, w: 0.32 }, { z: -0.25, y: 2.13, h: 0.05, w: 0.08 }];
  const cut = t1412Win(root, st, [0x14171e], { zPad: 0.20, wK: 0.62, yDrop: 0.18 });
  const ST = st.map(s => ({ z: s.z, w: Math.max(0.18, s.w * 0.84), yF: 0.72, yC: s.y + 0.05 }));  // стены только до спины корпуса — под стеклом открытый объём
  brRoomFit(root, ST, [0, 1.2], 0.08);
  const yF = z => brAt(ST, z, 'yF'), wA = z => brAt(ST, z, 'w'), s = V === 'C' ? 0.52 : (V === 'B' ? 0.46 : 0.50);
  const zm = (ST[0].z + ST[ST.length - 1].z) / 2;
  const frameMat = phys(0xb8c0cc, { metalness: 0.9, roughness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.1 });
  { const fg = k.group(); t1412CanopyFrame(fg, st, frameMat, V === 'B' ? 0x9ccaff : 0x3a8cff, { ribs: V === 'B' ? 8 : (V === 'C' ? 5 : 6), hoops: V === 'B' ? 7 : 4, r: V === 'B' ? 0.016 : 0.018 }); t1408Merge(fg.root); }
  const gCol = V === 'B' ? 0xd0e8ff : (V === 'C' ? 0x6aa8ff : 0x8ec4ff), gOp = V === 'B' ? 0.12 : (V === 'C' ? 0.16 : 0.13), gEi = V === 'C' ? 0.16 : 0.07;
  t1412Glass(k, st, gCol, gOp, gEi);
  const B = new BrB({ amb: pal.amb * 1.15, sky: pal.sky, lamps: brLamps(pal, [[[0, t1412AtC(st, zm, 'y') + 0.5, zm], 'key', 1.85, 2.2], [[0, 1.9, ST[0].z + 0.5], 'acc', 1.25, 1.4], [[-0.45, 1.6, zm], 'warm', 1.0, 1.2], [[0.45, 1.6, zm], 'warm', 1.0, 1.2], [[0, 1.8, ST[ST.length - 1].z - 0.4], 'acc', 1.0, 1.3]]) });
  B.bag = [];
  brRoom(B, ST, { floor: pal.floor, wall: pal.wall, wall2: 0x263040, ceil: 0x14181e, ribs: 0x3a4650, openCeil: true });
  { const S0 = ST[0], S1 = ST[ST.length - 1]; B.box(S0.w * 2, S0.yC - S0.yF, 0.03, pal.wall, [0, (S0.yF + S0.yC) / 2, S0.z]); B.box(S1.w * 2, S1.yC - S1.yF, 0.03, pal.wall, [0, (S1.yF + S1.yC) / 2, S1.z]); }
  for (let i = 1; i < ST.length - 1; i++) B.box(ST[i].w * 1.6, 0.006, 0.012, pal.trim, [0, ST[i].yF + 0.004, ST[i].z], null, { emit: 0.9 });
  for (let i = 0; i + 1 < ST.length; i++) { const a = ST[i], b = ST[i + 1], z = (a.z + b.z) / 2, L = Math.abs(b.z - a.z), y = (a.yC + b.yC) / 2, w = (a.w + b.w) / 2;
    for (const sx of [-1, 1]) B.box(0.03, 0.04, L, pal.trim, [sx * w, y, z], null, { emit: 1.2 }); }
  brStation(B, [0, yF(ST[0].z + 0.55), ST[0].z + 0.55], PI, s, { acc: pal.acc, cz: 0.42, crew: { role: 'ops', seed: 0 }, console: { w: 0.64, screens: [14, 0, 12], seed: 111, rear: true } });
  brStation(B, [-wA(ST[0].z + 1.0) * 0.42, yF(ST[0].z + 1.0), ST[0].z + 1.0], PI + 0.45, s, { acc: pal.acc, cz: 0.38, crew: { role: 'sci', seed: 2 }, console: { w: 0.48, screens: [1, 7], seed: 112 } });
  brStation(B, [wA(ST[0].z + 1.0) * 0.42, yF(ST[0].z + 1.0), ST[0].z + 1.0], PI - 0.45, s, { acc: pal.acc, cz: 0.38, crew: { role: 'eng', arms: 'type', seed: 4 }, console: { w: 0.48, screens: [9, 3], seed: 113 } });
  { const z = zm, y = yF(z); B.box(0.58, 0.05, 0.48, 0x2a3038, [0, y + 0.025, z]); B.glow([0.58, 0.008], pal.acc, [0, y + 0.055, z - 0.22], null, 0.95);
    B.push([0, y + 0.05, z], [0, PI, 0], s); brChair(B, { big: true, acc: 0xd8a838 }); B.pop();
    brLive(B.bag, B, [0, y + 0.05, z], PI, s, { pose: 'sit', role: 'cap', arms: 'point', seed: 0 });
    B.push([-0.40, y, z + 0.22], null, s * 0.88); brHolo(B, { r: 0.17, col: pal.acc, planet: 0x4a9cff }); B.pop();
    brLive(B.bag, B, [0.36, y, z + 0.28], -PI / 2, s, { pose: 'stand', role: 'ops', arms: 'tablet', seed: 2 }); }
  { const z = ST[ST.length - 1].z - 0.50, y = yF(z), w = wA(z);
    brStation(B, [0, y, z], 0, s, { stand: V !== 'C', acc: pal.acc, cz: 0.36, crew: { role: 'eng', arms: 'type', seed: 3 }, console: { w: Math.min(0.8, w * 1.6), h: 0.42, screens: [2, 4, 13], seed: 114 } });
    B.screen(Math.min(0.95, w * 1.7), 0.30, 8, [0, (y + brAt(ST, z, 'yC')) / 2 + 0.08, ST[ST.length - 1].z - 0.03], [0, PI, 0], { b: 1.05, halo: pal.acc, ha: 0.2 }); }
  if (V === 'C' || V === 'A') brChandelier(B, [0, t1412AtC(st, zm, 'y') + t1412AtC(st, zm, 'h') * 0.55, zm], 0.20, V === 'C' ? 8 : 6, { w: 0.12, h: 0.08, acc: pal.acc, len: 0.14 });
  { const zA = zm + 0.55, zB = ST[ST.length - 1].z - 0.80; if (zB - zA >= 1.0) B.bag.push({ at: [-0.16, yF((zA + zB) / 2), zA], yaw: 0, s, pose: 'step', role: 'med', arms: 'hips', seed: 22, walk: true, z0: zA, z1: zB }); }
  const g = B.build({ name: 't1412-ringdiver-bridge' }); const L = brLOD(root, g, null);
  t1438AttachLife(k.rec, g, L, { amb: B.amb, sky: B.sky, lamps: B.lamps }, B.bag);
  k.rec.t1412 = { v: V, hide: hid, cutMeshes: cut.length, bridge: { tris: g.userData.tris, dc: g.userData.drawCalls }, anchor: [0, 2.2, -2.2], room: ST.map(o => ({ z: +o.z.toFixed(2), w: +o.w.toFixed(2), yF: +o.yF.toFixed(2), yC: +o.yC.toFixed(2), fit: o.fit })), crew: B.bag.length };
});


// t1433u: Plasma Arrow look A+B+C together + t1408-style crew in the canopy.
// New meshes live in a fxOnly group so HULL_DIAG, hb0 and hunt-hull-boxes stay unchanged.
function t1433ArrowLook(k) {
  const PINK = 0xff3ec8, N = [0, 0.15, -7.5], C0 = [0, 0.3, 2.6];
  const g = new THREE.Group(); g.name = 't1433-arrow-look'; g.userData.cap = true; g.userData.fxOnly = true; g.userData.t1433 = true;
  k.root.add(g);
  const kit = new Kit(g, k.rec);
  const paper = phys(0xffffff, { metalness: 0.05, roughness: 0.4, clearcoat: 0.6, flatShading: true, side: THREE.DoubleSide, emissive: 0x3a3a44, emissiveIntensity: 1 });
  const paperS = phys(0xd8dce6, { metalness: 0.05, roughness: 0.45, flatShading: true, side: THREE.DoubleSide, emissive: 0x24242c, emissiveIntensity: 1 });
  const darkP = phys(0xc8ccd6, { side: THREE.DoubleSide, emissive: 0x2a2a32, emissiveIntensity: 0.9, roughness: 0.5 });
  const bevelMat = phys(0xf4f6fb, { flatShading: true, roughness: 0.28, clearcoat: 0.8, emissive: 0x33333c, emissiveIntensity: 1 });
  const wash = phys(0xf2e6f4, { side: THREE.DoubleSide, emissive: PINK, emissiveIntensity: 0.22, roughness: 0.35, clearcoat: 0.5 });
  const accent = phys(0xb8bcc8, { side: THREE.DoubleSide, emissive: 0x2a2c34, emissiveIntensity: 0.7, roughness: 0.5 });
  const seamM = std(0x8a90a0, { metalness: 0.3, roughness: 0.48, emissive: 0x1a1c22, emissiveIntensity: 0.8 });
  const pinkG = glowM(PINK, 1.15);
  const lerp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
  const tri = (a, b, c, m) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    geo.computeVertexNormals();
    return kit.add(geo, m);
  };
  const quad = (a, b, c, d, m) => { tri(a, b, c, m); tri(a, c, d, m); };
  const thick = (pts, up, dn, mat) => {
    const A = pts[0], B = pts[1], C = pts[2];
    const lift = p => [p[0], p[1] + up, p[2]], drop = p => [p[0], p[1] - dn, p[2]];
    const Au = lift(A), Bu = lift(B), Cu = lift(C), Ad = drop(A), Bd = drop(B), Cd = drop(C);
    tri(Au, Bu, Cu, mat); tri(Ad, Cd, Bd, mat);
    quad(Au, Ad, Bd, Bu, mat); quad(Bu, Bd, Cd, Cu, mat); quad(Cu, Cd, Ad, Au, mat);
  };
  const tube = (pts, r0, r1, mat, seg = 10, rs = 6) => kit.horn(pts, r0, r1, mat, { seg, rs, sew: false });
  // A: wing thickness, inward bevel on the existing leading edge, deeper grooves and hatches
  for (const sx of [1, -1]) {
    const T = [sx * 3.6, 0.55, 3.6], Nt = [sx * 1.3, 0.38, 2.1], M = [sx * 1.15, 0.42, -1.2];
    thick([N, M, C0], 0.025, 0.08, paper);
    thick([N, T, M], 0.006, 0.03, paper);
    thick([M, T, Nt], 0.02, 0.06, paper);
    thick([M, Nt, C0], 0.03, 0.08, paper);
    const upN = [0, 0.24, -7.48], upT = [sx * 3.50, 0.545, 3.50];
    const dnN = [0, 0.06, -7.48], dnT = [sx * 3.50, 0.40, 3.50];
    const edgeN = [0, 0.15, -7.5], edgeT = [sx * 3.58, 0.545, 3.58];
    tri(upN, upT, edgeT, bevelMat); tri(upN, edgeT, edgeN, bevelMat);
    tri(edgeN, edgeT, dnT, bevelMat); tri(edgeN, dnT, dnN, bevelMat);
    tube([edgeN, lerp(edgeN, edgeT, 0.5), edgeT], 0.026, 0.02, pinkG, 10, 6);
    const groove = (a, b) => tube([a, b], 0.011, 0.011, seamM, 6, 5);
    for (const f of [0.28, 0.48, 0.68, 0.84]) {
      const p0 = lerp(N, M, f), p1 = lerp(N, T, f);
      groove([p0[0], p0[1] + 0.05, p0[2]], [p1[0], p1[1] + 0.055, p1[2]]);
    }
    for (const f of [0.32, 0.58, 0.8]) groove(lerp(N, C0, f).map((c, i) => i === 1 ? c + 0.055 : c), lerp(N, M, f).map((c, i) => i === 1 ? c + 0.055 : c));
    const hatch = (p, w, h, yaw) => { const m = kit.box(w, 0.02, h, seamM, { p: [p[0], p[1] + 0.06, p[2]], r: [0, yaw, 0] }); m.userData.cap = true; };
    hatch(lerp(lerp(N, M, 0.45), lerp(N, T, 0.45), 0.55), 0.22, 0.38, -sx * 0.45);
    hatch(lerp(lerp(N, M, 0.75), lerp(N, T, 0.75), 0.5), 0.16, 0.26, -sx * 0.45);
    // C: magenta wash, graphite inset, underside pinstripe — stay on the wing, not past the tips
    const up = p => [p[0], p[1] + 0.02, p[2]];
    const N1 = lerp(N, T, 0.02), T1 = lerp(N, T, 0.22), M1 = lerp(N, M, 0.22);
    tri(up(N1), up(T1), up(M1), wash);
    const A = lerp(lerp(N, M, 0.55), lerp(N, T, 0.55), 0.25);
    const B = lerp(lerp(N, M, 0.55), lerp(N, T, 0.55), 0.7);
    const Cc = lerp(lerp(N, M, 0.82), lerp(N, T, 0.82), 0.7);
    const Dd = lerp(lerp(N, M, 0.82), lerp(N, T, 0.82), 0.25);
    tri(up(A), up(B), up(Cc), accent); tri(up(A), up(Cc), up(Dd), accent);
    tube([[sx * 0.15, 0.0, -6.2], [sx * 1.6, 0.12, 0.6], [sx * 3.35, 0.28, 3.2]], 0.012, 0.01, pinkG, 10, 5);
    // C: nav lights on the existing wingtips (stay inside the current AABB)
    const navP = [sx * 3.42, 0.47, 3.40];
    kit.ball(0.055, glowM(PINK, 2.6), { p: navP, ws: 12, hs: 10 });
    const halo = kit.ball(0.085, new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), { p: navP, ws: 10, hs: 8 });
    halo.userData.fxOnly = true;
  }
  tube([[0, 0.22, -6.8], [0, 0.30, -3.7]], 0.03, 0.04, darkP, 8, 6);   // spine fairing stops at the canopy
  tube([[0, 0.28, 0.45], [0, 0.34, 2.4]], 0.035, 0.05, darkP, 8, 6);
  tube([[0, -0.12, -5.5], [0, -0.5, 0.6], [0, -0.8, 2.15]], 0.028, 0.07, paperS, 10, 6);
  // C: tail tip light + magenta ribs on the boom (inside existing tail radius)
  kit.ball(0.08, glowM(0xffb0ec, 2.4), { p: [0, 0.12, 10.45], ws: 12, hs: 10 });
  const tailHalo = kit.ball(0.15, new THREE.MeshBasicMaterial({ color: 0xffb0ec, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }), { p: [0, 0.12, 10.45], ws: 10, hs: 8 });
  tailHalo.userData.fxOnly = true;
  for (const z of [4.2, 6.4, 8.6]) {
    const r = 0.15 - (z - 4.2) * 0.012;
    kit.ring(r, 0.012, glowM(PINK, 0.9), { p: [0, 0.22, z], r: [Math.PI / 2, 0, 0], ts: 16, rs: 6 });
  }
  // B: teardrop canopy on the spine (low enough to stay inside the current AABB)
  const canMat = glassM(0x2a1830, { color: 0x3a2048, opacity: 0.28, transparent: true, transmission: 0.45, thickness: 0.12, emissive: 0xff3ec8, emissiveIntensity: 0.10, depthWrite: false, side: THREE.DoubleSide, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.08 });
  canMat.userData.t1433glass = true;
  const canPts = [[0.02, -3.4], [0.16, -3.15], [0.28, -2.65], [0.32, -1.95], [0.30, -1.15], [0.20, -0.45], [0.10, 0.1], [0.02, 0.38]];
  const can = new THREE.LatheGeometry(canPts.map(([r, z]) => new THREE.Vector2(r, z)), 20);
  can.rotateX(Math.PI / 2);
  const canMesh = kit.add(can, canMat, [0, 0.275, 0], null, [1.0, 0.92, 1]);
  canMesh.renderOrder = 3;
  const frame = glowM(PINK, 0.85);
  for (const z of [-3.15, -2.4, -1.5, -0.65, 0.05]) {
    const r = z < -3.0 ? 0.15 : z < -2 ? 0.28 : z < -1 ? 0.30 : 0.18;
    const hoop = kit.add(new THREE.TorusGeometry(r, 0.010, 8, 24), frame, [0, 0.28, z], null, [1.0, 0.95, 1]);
    hoop.userData.cap = true;
  }
  tube([[0, 0.28, -3.35], [0, 0.50, -2.15], [0, 0.48, -1.0], [0, 0.32, 0.25]], 0.009, 0.009, frame, 12, 6);
  for (const sx of [1, -1]) tube([[sx * 0.02, 0.28, -3.35], [sx * 0.24, 0.40, -2.15], [sx * 0.22, 0.38, -0.75], [sx * 0.06, 0.28, 0.25]], 0.008, 0.008, frame, 10, 5);
  // C: frame ring at the canopy base (compact blister cue)
  kit.ring(0.30, 0.013, glowM(PINK, 0.9), { p: [0, 0.28, -1.5], r: [Math.PI / 2 - 0.12, 0, 0], ts: 24, rs: 8 });
  // cockpit deck so the crew sit on the spine
  kit.box(0.40, 0.03, 2.3, std(0x2a2e36, { metalness: 0.35, roughness: 0.5, emissive: 0x12141a, emissiveIntensity: 0.8 }), { p: [0, 0.175, -1.7] });
  // B: engine — intake fan, twin pink throats, cooling rings (inside the existing pod)
  const podY = -0.42, podZ = 3.1;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI * 2 / 8;
    const vane = kit.box(0.04, 0.26, 0.08, std(0xb0b6c2, { metalness: 0.7, roughness: 0.25, flatShading: true }), { p: [Math.cos(a) * 0.13, podY + Math.sin(a) * 0.13, podZ - 0.15], r: [0, 0, a] });
    vane.userData.cap = true;
  }
  const core = kit.add(new THREE.CircleGeometry(0.18, 24), glowM(0xffb0ec, 2.2), [0, podY, podZ + 0.12]);
  core.userData.cap = true;
  for (const sx of [-1, 1]) {
    const th = kit.cyl(0.10, 0.08, 0.16, glowM(PINK, 2.0), { p: [sx * 0.12, podY, podZ + 0.05], r: [Math.PI / 2, 0, 0], seg: 16, open: true });
    th.userData.cap = true;
    const eye = kit.add(new THREE.CircleGeometry(0.08, 16), glowM(0xffe8fb, 2.8), [sx * 0.12, podY, podZ + 0.13]);
    eye.userData.cap = true;
  }
  for (const z of [1.55, 2.15, 2.55]) {
    kit.ring(0.52, 0.016, glowM(PINK, z > 2.4 ? 1.35 : 0.55), { p: [0, podY, z], ts: 24, rs: 8 });
  }
  const scoop = kit.cyl(0.10, 0.16, 0.55, phys(0xe6e9f0, { side: THREE.DoubleSide, roughness: 0.35 }), { p: [0, 0.22, 1.25], r: [Math.PI / 2, 0, 0], seg: 10, open: true });
  scoop.userData.cap = true;
  // t1408 crew: two Optimus-style robots in tandem (pilot + engineer), same brCrew / brStation language as other bridges
  const pal = { key: 0xffe8fb, acc: PINK, warm: 0x00c4e8, amb: 0.5, sky: 0xf2f6fb };
  const B = new BrB({ amb: pal.amb, sky: pal.sky, lamps: brLamps(pal, [
    [[0, 0.58, -2.3], 'key', 2.0, 1.5],
    [[0, 0.55, -1.2], 'acc', 1.5, 1.3],
    [[0, 0.22, -1.7], 'warm', 1.0, 1.2]
  ]) });
  B.bag = [];
  const sPilot = 0.42, sCop = 0.40;
  brStation(B, [0, 0.19, -2.50], Math.PI, sPilot, { acc: pal.acc, cz: 0.38, crew: { role: 'ops', seed: 16, headset: true }, console: { w: 0.44, h: 0.28, d: 0.18, screens: [14, 0], seed: 160, panel: 15 } });
  brStation(B, [0, 0.19, -1.25], Math.PI, sCop, { acc: pal.acc, cz: 0.36, crew: { role: 'eng', seed: 17, arms: 'type' }, console: { w: 0.40, h: 0.26, d: 0.16, screens: [9, 2], seed: 161 } });
  const interior = B.build({ name: 't1433-arrow-crew' });
  const L = brLOD(g, interior, null);
  t1438AttachLife(k.rec, interior, L, { amb: B.amb, sky: B.sky, lamps: B.lamps }, B.bag);
  k.rec.t1433 = { look: 'A+B+C', crew: B.bag.length, anchor: [0, 0.36, -1.9] };
}

t1408After(16, t1433ArrowLook);

// t1436u: one more engine on the underside of the hull beneath each wing (two nacelles).
// Same style as the centre pod: paper lathe, pink ring, pink nozzle, intake fan, twin throats, cooling rings.
// New meshes live in an fxOnly group so HULL_DIAG, hb0 and hunt-hull-boxes stay unchanged (12.40).
function t1436ArrowEngines(k) {
  const PINK = 0xff3ec8, s = 0.68, y = -0.16, z0 = 0.58, xOff = 2.18;
  const g = new THREE.Group(); g.name = 't1436-arrow-engines'; g.userData.cap = true; g.userData.fxOnly = true; g.userData.t1436 = true;
  k.root.add(g);
  const kit = new Kit(g, k.rec);
  const podM = phys(0xe6e9f0, { metalness: 0.08, roughness: 0.42, clearcoat: 0.6, flatShading: true, emissive: 0x2e2e38, emissiveIntensity: 1 });
  const shell = std(0xb4bac8, { metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide });
  const vaneM = std(0xb0b6c2, { metalness: 0.7, roughness: 0.25, flatShading: true });
  for (const sx of [1, -1]) {
    const x = sx * xOff;
    // short paper pylon from the wing underside down to the nacelle crown
    const teZ = 2.1 + ((xOff - 1.3) / (3.6 - 1.3)) * (3.6 - 2.1);
    const wingY = 0.38 + ((xOff - 1.3) / (3.6 - 1.3)) * (0.55 - 0.38) - 0.06;
    const podTop = y + 0.55 * s;
    const midZ = z0 + 2.05 * s;
    kit.cyl(0.055, 0.075, Math.max(0.08, wingY - podTop), podM, { p: [x, (wingY + podTop) / 2, midZ], seg: 10 });
    kit.ring(0.08, 0.014, glowM(PINK, 0.9), { p: [x, wingY - 0.01, midZ], r: [Math.PI / 2, 0, 0], ts: 16, rs: 6 });
    kit.lathe([[0.3 * s, 1.2 * s], [0.5 * s, 1.8 * s], [0.55 * s, 2.6 * s], [0.5 * s, 3.0 * s]], podM, { sew: 'all', seg: 14, p: [x, y, z0] });
    const lip = kit.ring(0.52 * s, 0.025 * s, glowM(PINK, 1.0), { p: [x, y, z0 + 2.85 * s], ts: 24 });
    lip.userData.cap = true;
    kit.engine([x, y, z0 + 3.1 * s], 0.46 * s, PINK, shell);
    const podY = y, podZ = z0 + 3.1 * s;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI * 2 / 8;
      const vane = kit.box(0.04 * s, 0.26 * s, 0.08 * s, vaneM, { p: [x + Math.cos(a) * 0.13 * s, podY + Math.sin(a) * 0.13 * s, podZ - 0.15 * s], r: [0, 0, a] });
      vane.userData.cap = true;
    }
    const core = kit.add(new THREE.CircleGeometry(0.18 * s, 24), glowM(0xffb0ec, 2.2), [x, podY, podZ + 0.12 * s]);
    core.userData.cap = true;
    for (const tx of [-1, 1]) {
      const th = kit.cyl(0.10 * s, 0.08 * s, 0.16 * s, glowM(PINK, 2.0), { p: [x + tx * 0.12 * s, podY, podZ + 0.05 * s], r: [Math.PI / 2, 0, 0], seg: 16, open: true });
      th.userData.cap = true;
      const eye = kit.add(new THREE.CircleGeometry(0.08 * s, 16), glowM(0xffe8fb, 2.8), [x + tx * 0.12 * s, podY, podZ + 0.13 * s]);
      eye.userData.cap = true;
    }
    for (const z of [1.55, 2.15, 2.55]) {
      kit.ring(0.52 * s, 0.016 * s, glowM(PINK, z > 2.4 ? 1.35 : 0.55), { p: [x, podY, z0 + z * s], ts: 24, rs: 8 });
    }
  }
  k.rec.t1436 = { engines: 2, scale: s, x: xOff, y, z0 };
}

t1408After(16, t1436ArrowEngines);

const TARGET_LEN = 13;   // длина «обычного» корабля до множителя массы (shipDefault ~13.7)
// t1352u: размер по редкости. Масштаб корпуса задаётся ДИАГОНАЛЬЮ коробки хитбокса (те же меши, что hullBox() в main.js),
// равномерно (силуэт не меняется). Полосы редкости не перекрываются ни по диагонали, ни по ∛объёма коробки:
// самый мелкий корпус редкости N+1 ≥ ×1.08 самого крупного редкости N по обоим. Пол полос: обычный 11, далее ×1.22 за ступень.
// Плоские/тонкие корпуса (Stalker Ray, Forked Spear, Crystal Lance, Odin Spike) внутри полосы длиннее — иначе их ∛объёма меньше нижней редкости.
// Таблица: /workspace/t1352-rarity-scale/plan.mjs (T0=11, ступень 1.22, зазор 1.08); Plasma Arrow поднята до 12.40 (была мелкой, запас до необычных остаётся ≥×1.08). После правки мешей — перегенерировать.
// ---------- t1434u: Ember Wasp (#12) — мостик с экипажем в глазах (сквозной обзор) и молнии по кончикам лап ----------
// Глаза становятся оранжевым стеклом; в голове рубка с экипажем; из одного глаза видно мостик и второй глаз.
// Вырез — овальный тоннель; непрозрачные заглушки торцов (как t1422) сидят ВНУТРИ хитина, снаружи куба нет. Хитбокс не меняем (cap/fxOnly).
// Молнии — тот же odinArcs (кадры, ttl, аддитивные квады), кончики лап вместо шипов короны, огненный цвет осы.
function emberBoltPick(fx, b) {
  const R = fx.R, nL = 6, r = R(); let i, j;
  if (r < 0.48) { const leg = Math.floor(R() * nL); i = leg * 2; j = i + 1; }   // вдоль острия лапы
  else if (r < 0.82) { const side = R() < 0.5 ? 0 : 3, a = Math.floor(R() * 2); i = (side + a) * 2; j = (side + a + 1) * 2; }   // соседние лапы одной стороны
  else { const k2 = Math.floor(R() * 3); i = k2 * 2; j = (k2 + 3) * 2; }   // пара левая-правая
  b.i = i; b.j = j; b.life = 0; b.ttl = 0.08 + R() * 0.2; b.gap = R() < 0.3 ? R() * 0.2 : 0; b.bow = 0.03 + R() * 0.09; odinBoltShape(fx, b);
}
function t1434OvalPlanes(yC, zC, ry, rz, x0, x1, n = 20) {
  const P = [[1, 0, 0, -x1], [-1, 0, 0, x0]];
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, y1 = yC + Math.cos(a0) * ry, z1 = zC + Math.sin(a0) * rz, y2 = yC + Math.cos(a1) * ry, z2 = zC + Math.sin(a1) * rz;
    let ny = z2 - z1, nz = -(y2 - y1); if (ny * (yC - y1) + nz * (zC - z1) > 0) { ny = -ny; nz = -nz; }
    const l = Math.hypot(ny, nz) || 1; ny /= l; nz /= l; P.push([0, ny, nz, -(ny * y1 + nz * z1)]);
  }
  return P;
}
function t1434EyeCap(B, x, cy, cz, ry, rz, pad, col) {
  // эллиптическая рамка: кольцо из квадов, отверстие всегда сквозное (без Shape.holes)
  const n = 28, pos = [], nrm = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a);
    pos.push(x, cy + c * (ry + pad), cz + s * (rz + pad), x, cy + c * ry, cz + s * rz);
    const nx = x >= 0 ? 1 : -1; nrm.push(nx, 0, 0, nx, 0, 0);
  }
  for (let i = 0; i < n; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx); B.geo(g, col);
}
function t1446HullAtYZ(S, y, z, sx, s = 1) {
  const [w, t, b, yc] = stn(S, z), top = yc + Math.max(0, t), bot = yc - Math.max(0, b);
  if (!(y < top - 1e-4 && y > bot + 1e-4)) return null;
  let lo = 0, hi = Math.PI;
  for (let i = 0; i < 48; i++) { const mid = (lo + hi) * 0.5, q = hullPt(S, z, sx > 0 ? mid : -mid, 1); if (q[1] > y) lo = mid; else hi = mid; }
  return hullPt(S, z, sx > 0 ? (lo + hi) * 0.5 : -(lo + hi) * 0.5, s);
}
function t1446QuadStrip(A, B, n) {
  const pos = [];
  for (let i = 0; i < n; i++) { const a0 = A[i], a1 = A[i + 1], b0 = B[i], b1 = B[i + 1]; pos.push(...a0, ...a1, ...b0, ...b0, ...a1, ...b1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function t1446EyeSeal(B, root, HD, yE, zE, ry, rz, xW, wall) {
  // гильза рубки до хитина + кромка на поверхности: щель с изнанкой корпуса закрыта, сквозной обзор глаз сохранён
  const n = 32, pad = 0.07, sOut = 1.012, fPos = [], fNrm = [], fUv = [];
  for (const sx of [-1, 1]) {
    const inner = [], rim = [], flap = [];
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), y = yE + c * ry, z = zE + s * rz;
      inner.push([sx * (xW - 0.012), y, z]);
      const pR = t1446HullAtYZ(HD, y, z, sx, sOut) || t1446HullAtYZ(HD, y, z, sx, 1);
      rim.push(pR);
      let pO = null, yO = yE + c * (ry + pad), zO = zE + s * (rz + pad);
      for (let k = 1; k >= 0.15 && !pO; k -= 0.15) pO = t1446HullAtYZ(HD, yE + c * (ry + pad * k), zE + s * (rz + pad * k), sx, sOut);
      flap.push(pO || pR);
    }
    B.geo(t1446QuadStrip(inner, rim, n), wall, null, null, null, { emit: 0.28 });
    for (let i = 0; i < n; i++) {
      const a0 = rim[i], a1 = rim[i + 1], b0 = flap[i], b1 = flap[i + 1], u0 = i / n, u1 = (i + 1) / n;
      const face = (p, q, r, ua, va, ub, vb, uc, vc) => {
        fPos.push(...p, ...q, ...r); fUv.push(ua, va, ub, vb, uc, vc);
        const nx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]);
        const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
        const nz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        let nl = Math.hypot(nx, ny, nz) || 1; let nnx = nx / nl, nny = ny / nl, nnz = nz / nl;
        if (nnx * sx + nny * (p[1] - yE) * 0 + nnz * 0 < 0 && nnx * sx < 0) { nnx = -nnx; nny = -nny; nnz = -nnz; }
        // нормаль наружу: от оси головы
        const cx = (p[0] + q[0] + r[0]) / 3; if (nnx * cx + nny * ((p[1] + q[1] + r[1]) / 3 - 0.35) < 0) { nnx = -nnx; nny = -nny; nnz = -nnz; }
        fNrm.push(nnx, nny, nnz, nnx, nny, nnz, nnx, nny, nnz);
      };
      face(a0, a1, b0, u0, 0, u1, 0, u0, 1); face(b0, a1, b1, u0, 1, u1, 0, u1, 1);
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  fg.setAttribute('normal', new THREE.Float32BufferAttribute(fNrm, 3));
  fg.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  const fMat = tmat(0x1a1210, 'cracksW', 2, 2, { metalness: 0.6, roughness: 0.3, emissive: 0xff5000, emissiveIntensity: 1.5, emissiveMap: tx('cracksW', 2, 2, true), bs: 2.5, flatShading: true, side: THREE.DoubleSide });
  const fm = new THREE.Mesh(fg, fMat); fm.userData.cap = true; fm.userData.t1446flange = true; fm.frustumCulled = false; root.add(fm);
}
t1408After(12, k0 => {
  const pal = BR_PAL.F, root = k0.root, HD = [[-8.9, 0.01, 0.01, 0.01, 0.0, 1.2], [-8.1, 0.2, 0.16, 0.12, 0.08, 1.2], [-7.2, 0.45, 0.36, 0.26, 0.2, 1.25], [-6.2, 0.78, 0.66, 0.44, 0.32, 1.35], [-5.3, 1.0, 0.92, 0.6, 0.38, 1.5], [-4.6, 0.92, 0.85, 0.6, 0.32, 1.7], [-4.2, 0.6, 0.55, 0.45, 0.25, 1.8]];
  const eR = hullPt(HD, -5.9, 1.05, 1.0), yE = eR[1], zE = -5.9, ry = 0.20, rz = 0.32;
  const yF = 0.34, yC = 0.82, z0 = -6.20, z1 = -5.58, xW = 0.36;   // рубка строго внутри ромба головы (min hull x ≈ 0.33 у потолка)
  // глаза: гранёные кристаллы → прозрачное оранжевое стекло, тон и силуэт сохранены
  const eyes = []; root.traverse(m => { if (m.isMesh && m.material && m.material.color && m.material.color.getHex() === 0xff6a10 && m.material.emissive && m.material.emissive.getHex() === 0xff4a00 && m.geometry && m.geometry.type === 'LatheGeometry') eyes.push(m); });
  const glass = phys(0xff7a28, { metalness: 0.05, roughness: 0.04, transparent: true, opacity: 0.11, emissive: 0xff4a00, emissiveIntensity: 0.22, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false, envMapIntensity: 1.3, side: THREE.DoubleSide, flatShading: true });
  glass.userData.t1434glass = true;
  for (const m of eyes) { m.material = glass; m.renderOrder = 3; m.userData.cap = true; m.userData.t1434eye = true; }
  // овальный сквозной тоннель в голове между глазами
  const cut = t1408Cut(root, t1434OvalPlanes(yE, zE, ry, rz, -1.15, 1.15, 20), m => !m.userData.t1434eye);
  const B = new BrB({ amb: pal.amb * 1.8, sky: 0xffd0a8, lamps: brLamps(pal, [[[0, 0.70, zE], 'key', 3.2, 1.5], [[-0.22, 0.62, zE], 'warm', 2.4, 1.15], [[0.22, 0.62, zE], 'warm', 2.4, 1.15], [[0, 0.58, z0 + 0.10], 'acc', 2.0, 1.0], [[0, 0.58, z1 - 0.10], 'acc', 1.8, 1.0]]) });
  B.bag = [];
  const wall = pal.wall, floor = pal.floor, ceilC = 0x221c18;
  // слегка трапеция: пол шире, потолок уже — не вылезает из ромба
  const xF = 0.48, xC = 0.28;
  B.box(xF * 2, 0.024, z1 - z0, floor, [0, yF - 0.012, (z0 + z1) / 2], null, { emit: 0.35 });
  B.box(xC * 2, 0.020, z1 - z0, ceilC, [0, yC + 0.010, (z0 + z1) / 2], null, { emit: 0.25 });
  // t1446u: передняя стенка (к носу) сужена к потолку — иначе верх торчит из хитина (xHull ≈ 0.33 при y=0.82, z=-6.20).
  { const pTop = t1446HullAtYZ(HD, yC, z0, 1, 1), pBot = t1446HullAtYZ(HD, yF, z0, 1, 1);
    const xTop = Math.min(xC + 0.02, Math.abs(pTop[0]) - 0.045), xBot = Math.min(xF, Math.abs(pBot[0]) - 0.04);
    const sh = new THREE.Shape([new THREE.Vector2(-xBot, yF), new THREE.Vector2(xBot, yF), new THREE.Vector2(xTop, yC), new THREE.Vector2(-xTop, yC)]);
    B.geo(new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: false }).translate(0, 0, -0.012), wall, [0, 0, z0], null, null, { emit: 0.28 }); }
  B.box(xF * 2, yC - yF, 0.024, wall, [0, (yF + yC) / 2, z1], null, { emit: 0.28 });
  // наклонные борта-заглушки с овальными окнами (внутри хитина)
  t1434EyeCap(B, -xW, yE, zE, ry * 0.92, rz * 0.92, 0.10, wall);
  t1434EyeCap(B, xW, yE, zE, ry * 0.92, rz * 0.92, 0.10, wall);
  t1446EyeSeal(B, root, HD, yE, zE, ry, rz, xW, wall);   // t1446u: гильза и кромка до корпуса, изнанка не видна
  // световая кромка окон изнутри
  for (const sx of [-1, 1]) { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; B.box(0.01, 0.01, 0.01, pal.trim, [sx * xW, yE + Math.cos(a) * ry * 0.95, zE + Math.sin(a) * rz * 0.95], null, { emit: 2.4 }); } }
  for (const z of [-6.08, -5.89, -5.70]) B.box(xF * 1.5, 0.004, 0.008, 0x3a322c, [0, yF + 0.004, z]);
  for (const sx of [-1, 1]) B.glow([0.008, z1 - z0 - 0.10], pal.trim, [sx * 0.16, yF + 0.005, (z0 + z1) / 2], [-PI / 2, 0, 0], 0.85);
  for (let i = 0; i < 3; i++) { const z = z0 + 0.12 + i * 0.18; B.box(0.22, 0.005, 0.04, pal.key, [0, yC - 0.008, z], null, { emit: 2.0 - i * 0.25 }); }
  const s = 0.38;
  brStation(B, [-0.14, yF, -5.84], PI, s, { acc: pal.acc, cz: 0.28, crew: { role: 'cap', pose: 'sit', arms: 'console', seed: 1 }, console: { w: 0.32, h: 0.24, d: 0.16, screens: [6, 0], seed: 61, rear: true } });
  brStation(B, [0.14, yF, -5.84], PI, s, { acc: pal.acc, cz: 0.28, crew: { role: 'ops', pose: 'sit', arms: 'type', seed: 3 }, console: { w: 0.32, h: 0.24, d: 0.16, screens: [0, 8], seed: 62, rear: true } });
  brLive(B.bag, B, [0.0, yF, -5.66], PI * 0.08, s * 0.92, { pose: 'stand', role: 'eng', arms: 'tablet', seed: 2 });
  const g = B.build({ name: 't1434-emberwasp-bridge' }); const L = brLOD(root, g, null);
  t1438AttachLife(k0.rec, g, L, { amb: B.amb, sky: B.sky, lamps: B.lamps }, B.bag);
  // молнии по кончикам шести лап (тот же стиль и темп, что у короны Odin Spike)
  const tips = [], out = [];
  for (const sx of [1, -1]) for (let i = 0; i < 3; i++) {
    const z = -4.2 + i * 1.1, ank = V3([sx * (2.3 + i * 0.4), -3.0 - i * 0.3, z - 2.0 + i * 0.7]), foot = V3([sx * (1.9 + i * 0.4), -4.3 - i * 0.3, z - 3.2 + i * 0.9]);
    const d = foot.clone().sub(ank), L = d.length(), dir = d.normalize();
    tips.push(foot.clone().addScaledVector(dir, 0.04)); out.push(dir.clone());
    tips.push(ank.clone().addScaledVector(dir, L * 0.72)); out.push(dir.clone().add(new THREE.Vector3(sx * 0.35, 0.15, 0)).normalize());
  }
  const NB = 9, NS = 14, maxV = NB * NS * 4 * 6, geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(maxV * 3), 3));
  const arcM = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  arcM.frustumCulled = false; arcM.renderOrder = 2; arcM.userData.cap = true; arcM.userData.fxOnly = true; arcM.userData.emberArcs = true; root.add(arcM);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(tips.flatMap(v => v.toArray()), 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(tips.length * 3), 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: shotTexture('glow'), size: 0.42, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  pts.frustumCulled = false; pts.renderOrder = 2; pts.userData.cap = true; pts.userData.fxOnly = true; root.add(pts);
  const fx = { kind: 'ember-arcs', t: 0, R: rng(14341), tips, out, geo, pts, maxV, center: false, nT: tips.length, wCore: 0.016, wGlow: 0.09,
    core: new THREE.Color(0xfff2c0), glowC: new THREE.Color(0xff5a00), spark: new THREE.Color(0xff8030), bolts: [], pick: emberBoltPick };
  for (let i = 0; i < NB; i++) { const b = { pts: Array.from({ length: NS + 1 }, () => new THREE.Vector3()), fr: -1 }; emberBoltPick(fx, b); b.life = fx.R() * b.ttl; fx.bolts.push(b); }
  k0.rec.fx = fx; odinArcs(fx, 0);
  k0.rec.t1434 = { bridge: { tris: g.userData.tris, dc: g.userData.drawCalls + 2 }, cutMeshes: cut.length, eyes: eyes.length, anchor: [0, yE, zE], crew: B.bag.length };
});

const HULL_DIAG = { 0: 11.00, 1: 13.88, 2: 17.27, 3: 13.42, 4: 11.00, 5: 15.42, 6: 26.18, 7: 11.00, 8: 17.27, 9: 34.42, 10: 15.99, 11: 17.27, 12: 11.00, 13: 17.27, 14: 31.87, 15: 34.42, 16: 12.40, 17: 11.00, 18: 20.41, 19: 11.00, 20: 23.98 };
// buildNftShip(id) → THREE.Group: нос −Z, корма +Z, масштаб = HULL_DIAG[id] по диагонали хитбокса (t1352u; раньше TARGET_LEN × mass).
// userData: { nftId, name, rarity, mass, flameZ, flameColor, engines: [{x,y,z,color}] }
// «зашивка» сквозных дыр: открытые торцы трубок/корпусов/клинков/сопел закрываются заглушкой из того же материала.
// Ничего не двигает и не меняет форму — только веер треугольников по краю отверстия (контур остаётся тем же).
// userData.sew: 'all' — все края; 'front' / 'back' — только торец с меньшим / большим локальным z.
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
    if (m.userData.sewMat) {   // заглушка своим материалом — отдельный меш с той же трансформацией
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(NP, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(NU, 2)); cg.setIndex(NI.map(i => i - n0));
      const cm = new THREE.Mesh(cg, m.userData.sewMat); cm.position.copy(m.position); cm.quaternion.copy(m.quaternion); cm.scale.copy(m.scale); cm.frustumCulled = false; cm.userData.cap = true; m.parent.add(cm); return; }
    const cat = (attr, add, sz) => { const A = new Float32Array(attr.array.length + add.length); A.set(attr.array); A.set(add, attr.array.length); return new THREE.BufferAttribute(A, sz); };
    g.setAttribute('position', cat(pos, NP, 3)); if (nrm) g.setAttribute('normal', cat(nrm, NN, 3)); if (uv) g.setAttribute('uv', cat(uv, NU, 2));
    g.setIndex(Array.from(idx).concat(NI)); g.computeBoundingBox(); g.computeBoundingSphere();
    if (g.groups.length) g.clearGroups();
  });
}
// Amber Beetle only: remove mounting metal inside the recessed chambers, not the outer hull.
// Split triangles against convex 16-sided aperture prisms; retain interpolated surface normals/UVs.
// Runs once at model construction, after the original cap sewing and decorative ray placement.
function recessEngineMount({ mesh, ports }) {
  const g = mesh.geometry, attrs = ['position', 'normal', 'uv'], widths = [3, 3, 2];
  const vertex = i => attrs.flatMap((a, k) => Array.from({ length: widths[k] }, (_, c) => g.attributes[a].array[i * widths[k] + c]));
  const cut = (poly, plane) => {
    const inside = [], outside = [], distance = v => plane[0] * v[0] + plane[1] * v[1] + plane[2] * v[2] + plane[3];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = distance(a), db = distance(b), ai = da <= 0, bi = db <= 0;
      (ai ? inside : outside).push(a);
      if (ai !== bi) { const t = da / (da - db), p = a.map((v, k) => v + (b[k] - v) * t); inside.push(p); outside.push(p); }
    }
    return [inside, outside];
  };
  let polys = [];
  for (let i = 0; i < g.index.count; i += 3) polys.push([0, 1, 2].map(j => vertex(g.index.array[i + j])));
  for (const [x, y, z, r] of ports) {
    const planes = [[0, 0, -1, z + r * 1.4 * 0.08]];
    for (let i = 0; i < 16; i++) { const a = TAU * i / 16, c = Math.cos(a), s = Math.sin(a); planes.push([c, s, 0, -c * x - s * y - r * 0.94]); }
    const keep = [];
    for (const poly of polys) {
      let inside = poly;
      for (const plane of planes) {
        const [a, b] = cut(inside, plane); if (b.length >= 3) keep.push(b); inside = a;
        if (inside.length < 3) break;
      }
    }
    polys = keep;
  }
  const data = attrs.map(() => []);
  for (const poly of polys) for (let i = 1; i + 1 < poly.length; i++) {
    const tri = [poly[0], poly[i], poly[i + 1]], a = V3(tri[0]), b = V3(tri[1]), c = V3(tri[2]);
    if (b.sub(a).cross(c.sub(a)).lengthSq() < 1e-20) continue;
    for (const v of tri) { let off = 0; widths.forEach((w, k) => { data[k].push(...v.slice(off, off + w)); off += w; }); }
  }
  const out = new THREE.BufferGeometry(); attrs.forEach((a, k) => out.setAttribute(a, new THREE.Float32BufferAttribute(data[k], widths[k])));
  out.normalizeNormals(); out.computeBoundingBox(); out.computeBoundingSphere();
  mesh.geometry = out; mesh.userData.recessedEngineMount = true; g.dispose();
}

export function buildNftShip(id) {
  const def = defOf(id); if (!def) throw new Error('nft ship not found: ' + id);
  const outer = new THREE.Group(), inner = new THREE.Group(); outer.add(inner);
  const rec = { engines: [], nozzles: [] }; SHIPS[def.id](new Kit(inner, rec));
  sewHoles(inner); if (rec.recessMount) recessEngineMount(rec.recessMount);
  if (rec.nozzleDrop) {
    const { root, y } = rec.nozzleDrop;
    root.traverse(o => { if (o.userData.nozzle !== undefined) o.position.y += y; });
    for (const n of rec.nozzles) if (n.obj === root) n.local.y += y;
    for (const e of rec.engines) if (e.obj === root) e.local.y += y;
  }
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3(); inner.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  const sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  // t1352u: k = HULL_DIAG / диагональ «хитбокс-коробки» без масштаба (видимые меши, без fxOnly/спрайтов/заглушенных сопел — как hullBox()).
  const hb0 = new THREE.Box3(), _t = new THREE.Box3();
  (function walk(o) { for (const ch of o.children) { if (!ch.visible || ch.userData.fxOnly || (ch.userData.engineFx && rec.nozzles[ch.userData.nozzle]?.buried)) continue;
    if (ch.isMesh && !ch.isSprite && ch.geometry) hb0.union(_t.copy(ch.geometry.boundingBox).applyMatrix4(ch.matrixWorld)); walk(ch); } })(inner);
  const mass = rarityInfo(def).mass || 1, diag = HULL_DIAG[def.id];
  const k = diag ? diag / hb0.getSize(new THREE.Vector3()).length() : TARGET_LEN / Math.max(sz.z, sz.x * 0.85) * mass;
  inner.position.set(-c.x * k, -c.y * k, -c.z * k); inner.scale.setScalar(k); inner.updateMatrixWorld(true);
  // t1532u: лепестки построены с зазором (без запекания покоя по цилиндрам t1518); амплитуда дыхания — по слою (PETAL_AMP_L)
  if (rec.fx && rec.fx.petals) for (const p of rec.fx.petals) { p.ang0 = 0; p.open = 0; p.amp = PETAL_AMP_L[p.mesh.userData.chrysalisPetal.layer] ?? PETAL_AMP; }
  const engines = rec.engines.map(e => { const p = e.local.clone().applyMatrix4(e.obj.matrixWorld); return { x: p.x, y: p.y, z: p.z, color: e.color, r: e.r * k }; });
  const main = engines.reduce((a, e) => (!a || e.r > a.r ? e : a), null);
  const fl = rec.flame ? rec.flame.local.clone().applyMatrix4(rec.flame.obj.matrixWorld) : null;   // t737u: явная ось факела (Twinfin)
  outer.userData = { nftId: def.id, base: def === BASE_SHIP, name: def.name, rarity: def.rarity, mass, scale: k, hullDiag: diag || null, engines,
    flameZ: main ? Math.max(...engines.map(e => e.z)) + 0.4 : (box.max.z - c.z) * k, flameColor: main ? main.color : 0x66ccff, flameX: fl ? fl.x : 0, flameY: fl ? fl.y : 0,
    length: sz.z * k, width: sz.x * k, fx: rec.fx || null };
  outer.userData.t1408 = rec.t1408 || null;   // t1408u: мостик/интерьер — цена и якорь камеры
  outer.userData.t1412 = rec.t1412 || null;   // t1412u: мостики Void Catamaran / Ring Diver
  outer.userData.t1434 = rec.t1434 || null;   // t1434u: мостик в глазах Ember Wasp + молнии лап
  outer.userData.bridgeLife = rec.bridgeLife || null;   // t1437u: жизнь рубки Iron Chrysalis
  inner.traverse(o => { if (o.isLOD && o.userData.lodDiag) { o.autoUpdate = false; o.levels[1].distance = (diag || TARGET_LEN) * o.userData.lodDiag; } });   // t1443u: порог 6 диагоналей (fallback); видимость — updateBridgeLod
  { const fx = []; inner.traverse(o => { if (o.userData && o.userData.engineFx) { if (rec.nozzles[o.userData.nozzle]?.buried) o.visible = false; else fx.push(o); } }); outer.userData.engineFx = fx; }
  // Keep original geometry/transforms for normalization AND collision bounds; retire render only.
  outer.userData.retiredExhaust = rec.retiredExhaust || [];
  for (const o of outer.userData.retiredExhaust) { if (o.isSprite) o.visible = false; else { o.material = o.material.clone(); o.material.visible = false; } }
  outer.userData.engineDiscs = []; inner.traverse(o => { if (o.userData.engineDisc) outer.userData.engineDiscs.push(o); });
  attachPlumes(outer, inner, def, rec);   // t1131u: после нормализации — не влияет на масштаб/габарит/хитбокс корпуса
  outer.name = def === BASE_SHIP ? 'base-ship-needlefly' : 'nft-ship-' + def.id;
  return outer;
}
export function disposeShip(g) { g.traverse(o => { if ((o.isMesh || o.isLine) && !o.userData.sharedFx) { o.geometry.dispose(); const m = o.material; (Array.isArray(m) ? m : [m]).forEach(x => x && x.dispose()); } }); }

// t1066u: пламя/ореол сопел NFT — только при движении
export function setEngineFx(g, on) { driveEngines(g, on ? 1 : 0, null, 0); }

// ---------- t1131u: факел каждого сопла — цвет редкости, длина по тяге, форсаж вытягивает пламя ----------
// Источник точек — rec.nozzles (записываются самим k.engine()/k.slot() при постройке меша), а не bbox/таблица.
// Каждый факел — дочерний объект группы своего сопла: следует повороту/масштабу корпуса (локальный, пир, превью).
export const PLUME = Object.freeze({ LEN: 5, SLOT_LEN: 5, SIDE: 0.6, BOOST: 1.8, BOOST_LEN: 3.6, RATE_UP: 12, RATE_DOWN: 7, FLICKER: 0.05, MIN: 0.01 });
// t1409u: форсаж ×2 по длине факела (1.8 → 3.6 длины круиза); круиз/холостой, ширина, цвет, яркость и сетевой код (BOOST) — без изменений
export const plumeLen = c => c <= 1 ? c : 1 + (c - 1) * (PLUME.BOOST_LEN - 1) / (PLUME.BOOST - 1);
// доля форсажа 0…1 (для спрайтовых факелов: хвост-удлинитель)
export const boostShare = c => Math.max(0, Math.min(1, (c - 1) / (PLUME.BOOST - 1)));
// ведущий цвет: редкость NFT = рамка карточки (CATALOG.rarity[*].frame); база без NFT — её штатный бледный цвет дюз
export function engineColorOf(id) {
  const s = defOf(id); if (!s) return null;
  if (s === BASE_SHIP) return BASE_ENGINE_COLOR;
  const f = CATALOG.rarity[s.rarity] && CATALOG.rarity[s.rarity].frame; return f ? parseInt(String(f).replace('#', ''), 16) : BASE_ENGINE_COLOR;
}
const BASE_ENGINE_COLOR = 0xbfe4ff;
// Actual post-collision displacement; a held control cannot light a stationary/pinned ship.
export function motionEngineTarget(active, speed, boost) {
  return active && Number.isFinite(speed) && speed > 0.1 ? (boost ? PLUME.BOOST : 1) : 0;
}
// цель длины по фактическому управлению шага физики: th — тяга вперёд/назад (−1…1), st — стрейф, boost — форсаж (действует только при тяге)
export function engineTarget(th, st, boost) {
  th = +th || 0; st = +st || 0; if (!th && !st) return 0;
  const lvl = th > 0 ? PLUME.SIDE + (1 - PLUME.SIDE) * Math.min(1, th) : PLUME.SIDE;
  return lvl * (boost ? PLUME.BOOST : 1);
}
// сетевое визуальное состояние пира: 0 — нет тяги, 1 — тяга, 2 — форсаж
export const engineWire = v => !(v > 0) ? 0 : v > 1.0001 ? 2 : 1;
export const engineFromWire = e => e === 2 ? PLUME.BOOST : e === 1 ? 1 : 0;
let PLUME_GEO = null; const plumeMats = new Map();
function plumeGeometry() {
  if (PLUME_GEO) return PLUME_GEO;
  // открытый конус длиной 1 по +Z, радиус 1 у среза → 0 на конце; без торцов
  const prof = [[1, 0], [0.97, 0.08], [0.86, 0.25], [0.66, 0.48], [0.4, 0.72], [0.16, 0.9], [0.001, 1]];
  const g = new THREE.LatheGeometry(prof.map(([r, z]) => V2(r, z)), 14); g.rotateX(Math.PI / 2); g.computeBoundingSphere();
  return (PLUME_GEO = g);
}
function plumeMaterial(color) {
  let m = plumeMats.get(color); if (m) return m;
  m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uBoost: { value: 0 } },
    vertexShader: 'varying float vT; varying vec3 vN; varying vec3 vV;\n' +
      'void main(){ vT = clamp(position.z, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uTime, uBoost; varying float vT; varying vec3 vN; varying vec3 vV;\n' +
      'void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float core = pow(f, 2.2);\n' +
      ' float fade = pow(1.0 - vT, 1.35); float a = fade * (0.28 + 0.72 * core);\n' +
      ' vec3 c = mix(uColor, vec3(1.0), core * 0.5 * (1.0 - vT));\n' +
      ' if (uBoost > 0.01) {\n' +
      '   float wave = vT * 8.0 - uTime * 6.0;\n' +
      '   float lobe = pow(0.5 + 0.5 * sin(wave), 3.2) * (1.0 - vT * 0.55) * uBoost;\n' +
      '   float hot = pow(0.5 + 0.5 * sin(wave), 8.0) * core * (1.0 - vT * 0.4) * uBoost;\n' +
      '   c = mix(c, mix(uColor, vec3(1.0), 0.88), clamp(lobe * 0.95 + hot, 0.0, 1.0));\n' +
      '   a = min(1.0, a + lobe * 0.75 + hot * 0.45);\n' +
      ' }\n' +
      ' gl_FragColor = vec4(c, a);\n #include <colorspace_fragment>\n }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  m.userData.sharedFx = true; plumeMats.set(color, m); return m;
}
function attachPlumes(outer, inner, def, rec) {
  const color = engineColorOf(def === BASE_SHIP ? BASE_ID : def.id), geo = plumeGeometry(), mat = plumeMaterial(color), list = [];
  const glowMat = shotMaterial('glow', color, 0.7);
  for (const o of outer.userData.engineDiscs) { o.material.color.setHex(color); o.material.emissive.setHex(color); o.userData.driveable = !rec.nozzles[o.userData.nozzle]?.buried; }
  for (const o of outer.userData.engineFx) o.material = glowMat;   // ореол сопла — тот же цвет редкости
  outer.updateMatrixWorld(true);
  const toOuter = new THREE.Matrix4().copy(outer.matrixWorld).invert();
  rec.nozzles.forEach((n, i) => {
    if (n.buried) { list.push({ i, kind: n.kind, buried: true, anchor: null, plume: null }); return; }   // индексы = индексам engines[]
    const a = new THREE.Object3D(); a.name = 'nozzle-' + i; a.position.copy(n.local); n.obj.add(a);
    const len = n.r * (n.kind === 'slot' ? PLUME.SLOT_LEN : PLUME.LEN);
    const m = new THREE.Mesh(geo, mat); m.name = 'plume-' + i; m.scale.set(n.rx, n.ry, len); m.visible = false; m.frustumCulled = false; m.renderOrder = 3;
    m.userData.fxOnly = true; m.userData.sharedFx = true; m.userData.plumeT = 0; m.userData.plumeBoost = 0;
    m.onBeforeRender = function(){ const un = this.material && this.material.uniforms; if (!un) return; if (un.uTime) un.uTime.value = this.userData.plumeT || 0; if (un.uBoost) un.uBoost.value = this.userData.plumeBoost || 0; };   // t1564u: per-mesh uniforms (shared material by colour)
    a.add(m);
    a.updateMatrixWorld(true);
    const M = new THREE.Matrix4().multiplyMatrices(toOuter, a.matrixWorld), p = new THREE.Vector3().setFromMatrixPosition(M);
    const dir = new THREE.Vector3(0, 0, 1).transformDirection(M), sc = new THREE.Vector3().setFromMatrixScale(M);
    list.push({ i, kind: n.kind, anchor: a, plume: m, baseLen: len, x: p.x, y: p.y, z: p.z, dir: { x: dir.x, y: dir.y, z: dir.z },
      rx: n.rx * sc.x, ry: n.ry * sc.y, len: len * sc.z, color });
  });
  outer.userData.nozzleAudit = list; outer.userData.nozzles = list.filter(n => !n.buried); outer.userData.plumeColor = color; outer.userData.drive = { cur: 0, target: 0 };
  driveEngines(outer, 0, null); // never flash an idle emitter on initial construction/model switch
}
// каждый кадр: target — PLUME-длина (0 = нет тяги, 1 — круиз, PLUME.BOOST — форсаж); dt=null — мгновенно (тесты/превью)
export function driveEngines(g, target, dt, t = 0) {
  const u = g && g.userData; if (!u || !u.nozzles) return;
  const d = u.drive; target = Math.max(0, +target || 0); d.target = target;
  if (target === 0 || dt == null) d.cur = target; else { const k = 1 - Math.exp(-(target > d.cur ? PLUME.RATE_UP : PLUME.RATE_DOWN) * Math.max(0, dt)); d.cur += (target - d.cur) * k; }
  if (target === 0 && d.cur < PLUME.MIN) d.cur = 0;
  const on = d.cur >= PLUME.MIN;
  const b = boostShare(d.cur);   // t1564u B: Mach diamonds + light flicker on boost only; cruise flicker unchanged
  const nse = (x) => { const y = Math.sin(x * 12.9898) * 43758.5453; return y - Math.floor(y); };
  for (const n of u.nozzles) { n.plume.visible = on; if (!on) continue;
    let fl = 1;
    if (dt != null) {
      if (b > 0.01) { const n1 = nse(t * 16 + n.i); fl = 1 + (0.08 * Math.sin(t * Math.PI * 2 * 14 + n.i) + 0.05 * (n1 - 0.5)) * b; }
      else fl = 1 + PLUME.FLICKER * Math.sin(t * 29 + n.i * 2.3) * Math.sin(t * 17.3 + n.i);
    }
    n.plume.scale.z = n.baseLen * plumeLen(d.cur) * fl;
    n.plume.userData.plumeT = t; n.plume.userData.plumeBoost = b;
    const un = n.plume.material && n.plume.material.uniforms;
    if (un) { if (un.uTime) un.uTime.value = t; if (un.uBoost) un.uBoost.value = b; }
  }
  if (u.engineFx) for (const o of u.engineFx) o.visible = on;
  for (const o of u.engineDiscs || []) { o.material.visible = on && o.userData.driveable; o.material.emissiveIntensity = 2.2 * d.cur; }
  { const fade = 1 - Math.min(1, d.cur);
    const flame = u.plumeColor; // t1613/t1614: live thrust colour (engineColorOf / rarity frame)
    const amp = 0.28, jamp = 0.055; // t1613 C: ±28% intensity, ±5.5% scale, anisotropic heat-haze
    g.traverse(o => {
      if (!o.userData || !o.userData.t1612idle || !o.material) return;
      if (o.userData.t1612op == null) o.userData.t1612op = o.material.opacity;
      if (!o.userData.t1613s0) o.userData.t1613s0 = o.scale.clone();
      if (flame != null && !o.userData.t1613col) {
        const isRing = !!(o.geometry && o.geometry.type === 'TorusGeometry');
        const c = new THREE.Color(flame);
        if (isRing) c.lerp(new THREE.Color(0xffffff), 0.35);
        o.material.color.setHex(c.getHex());
        o.userData.t1613col = true;
      }
      let flk = 0, jx = 1, jy = 1;
      if (fade > 0) {
        const ni = (o.userData.nozzle || 0) + (o.geometry && o.geometry.type === 'TorusGeometry' ? 0.53 : 0);
        const n1 = nse(t * 23.1 + ni * 19.7), n2 = nse(t * 41.3 + ni * 7.1), n3 = nse(t * 11.9 + ni * 13.3);
        flk = (n1 - 0.5) * 1.15 + (n2 - 0.5) * 0.7; // irregular hash, not a sine
        jx = 1 + jamp * (nse(t * 29.0 + ni * 4.2) - 0.5) * 2;
        jy = 1 + jamp * (nse(t * 31.5 + ni * 9.8) - 0.5) * 2 * 1.7;
        const h = 1 + 0.035 * (n3 - 0.5) * 2; jx *= h; jy *= (2 - h);
      }
      o.material.opacity = Math.max(0.18, Math.min(1.15, o.userData.t1612op * fade * (1 + flk * amp)));
      const s0 = o.userData.t1613s0;
      o.scale.set(s0.x * jx, s0.y * jy, s0.z);
    }); }
}
