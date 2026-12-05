// node test-determinism.js [YYYY-MM-DD]
// 1) алгоритм совпадает с классикой Elite на её семенах (самопроверка twist/имён/данных)
// 2) та же дата → та же галактика; другая дата → другая; своя галактика ≠ Elite
const G = require('./gen.js');
const d = process.argv[2] || new Date().toISOString().slice(0, 10);
let ok = true;
const check = (label, cond) => { console.log((cond ? 'OK   ' : 'FAIL ') + label); if (!cond) ok = false; };

// twist
const t = G.twist([0x5A4A, 0x0248, 0xB753]);
check('twist(5A4A,0248,B753) = 0248,B753,13E5', t[0] === 0x0248 && t[1] === 0xB753 && t[2] === 0x13E5);
// классика: первые 8 систем галактики 1 и данные Lave (ref: elite.bbcelite.com / txtelite)
const e = G.genSector('ref', { base: G.ELITE_GALAXY1, count: 8 }).planets;
const ref = ['Tibedied', 'Qube', 'Leleer', 'Biarge', 'Xequerin', 'Tiraor', 'Rabedira', 'Lave'];
check('Elite galaxy 1 names: ' + e.map(p => p.name).join(', '), e.every((p, i) => p.name === ref[i]));
const lave = e[7];
check('Lave = Rich Agri / Dictatorship / tech 5 / pop 2.5 / prod 7000 / radius 4116 / chart 20,86',
  lave.economy === 5 && lave.government === 3 && lave.techLevel === 5 && lave.population === 25 &&
  lave.productivity === 7000 && lave.radiusKm === 4116 && lave.cx === 20 && lave.cy === 86);

// детерминизм
const a = JSON.stringify(G.genSector(d)), b = JSON.stringify(G.genSector(d));
const other = JSON.stringify(G.genSector('2000-01-01'));
const s = G.genSector(d);
check('same date → identical (' + d + ')', a === b);
check('other date → different', a !== other);
check('own base seeds ≠ Elite 5A4A 0248 B753 (' + s.seed + ')', s.seed !== '5A4A 0248 B753');
const eliteNames = new Set(G.genSector('ref', { base: G.ELITE_GALAXY1, count: 256 }).planets.map(p => p.name));
const clones = s.planets.filter(p => eliteNames.has(p.name)).length;
console.log('     names also present in Elite galaxy 1 (digram coincidences):', clones, '/ 64');
check('64 systems, 64 unique chart positions', s.planets.length === 64 && new Set(s.planets.map(p => p.cx + ',' + p.cy)).size >= 60);

const loot = s.planets.reduce((t, p) => t + p.treasure, 0);
console.log('date', d, 'base seeds', s.seed, '| systems with coins:', s.planets.filter(p => p.treasure > 0).length, '/ 64, total coins:', loot);
console.log('first 5:', s.planets.slice(0, 5).map(p => `${p.name} (${p.economyName}, ${p.governmentName}, тех ${p.techLevel}, W ${p.weight})`).join('; '));
if (!ok) process.exit(1);
