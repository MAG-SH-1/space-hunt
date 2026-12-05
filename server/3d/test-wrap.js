// node test-wrap.js [YYYY-MM-DD] — детерминизм 3D-раскладки и совпадение с 2D-генератором
globalThis.SpaceGen = require('../gen.js');
const W = require('./world3d.js'), G = globalThis.SpaceGen;
const d = process.argv[2] || new Date().toISOString().slice(0, 10);
const a = W.layout(d), b = W.layout(d), g2 = G.genSector(d);
const same = JSON.stringify(a) === JSON.stringify(b);
const match2d = a.planets.every((p, i) => p.name === g2.planets[i].name && p.treasure === g2.planets[i].treasure && p.guard === g2.planets[i].guard);
const inCell = a.planets.every(p => Math.floor(p.px / W.L * a.chartW) === p.cx && Math.floor(p.py / W.L * a.chartH) === p.cy);
const wrapOk = W.wrap(W.L + 5) === 5 && W.wrap(-5) === W.L - 5 && W.wdelta(10, W.L - 10) === -20;
console.log('date', d, 'deterministic:', same, 'matches 2D gen:', match2d, 'planet at its chart coords:', inCell, 'wrap math:', wrapOk);
if (!(same && match2d && inCell && wrapOk)) process.exit(1);
