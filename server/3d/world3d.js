// Раскладка сектора в 3D поверх ../gen.js (системы Elite-style; добавлены только 3D-координаты по карте cx/cy).
// Плоский тор: x,y ∈ [0, L) с заворотом по модулю. Z — свободная мягкая полоса.
(function (root) {
  'use strict';
  var G = root.SpaceGen || (typeof require !== 'undefined' ? require('../gen.js') : null);
  var CELL = 120;               // размер клетки 8×8 в единицах мира
  var L = CELL * 8;             // размер сектора = 960
  var Z_SOFT = 160;             // мягкая полоса по высоте (без стены)

  function wrap(v) { if (v >= 0 && v < L) return v; v = ((v % L) + L) % L; return v >= L ? 0 : v; }
  // кратчайшая разница на торе (minimum image)
  function wdelta(a, b) { var d = b - a; d -= L * Math.round(d / L); return d; }

  function layout(date) {
    var s = G.genSector(date);
    s.planets.forEach(function (p) {
      // отдельный поток для 3D, чтобы не трогать поля 2D-генератора
      var r = G.mulberry32(G.fnv1a(G.SALT + '|pos3d|' + date + '|' + p.id));
      // позиция по координатам карты Elite (x 0..255, y 0..127), растянута на квадратный тор L×L
      p.px = wrap((p.cx + 0.15 + r() * 0.7) / s.chartW * L);
      p.py = wrap((p.cy + 0.15 + r() * 0.7) / s.chartH * L);
      p.pz = (r() - 0.5) * 120;
      p.radius = 7 + r() * 9 + p.treasure * 0.12;
      p.hue = r();
    });
    s.L = L; s.CELL = CELL;
    return s;
  }
  var api = { CELL: CELL, L: L, Z_SOFT: Z_SOFT, wrap: wrap, wdelta: wdelta, layout: layout };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SpaceWorld3D = api;
})(typeof window !== 'undefined' ? window : globalThis);
