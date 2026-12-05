(async function () {
  var C = window.Cosmos, qs = new URLSearchParams(location.search), mode = qs.get('mode') === 'active' ? 'active' : 'funding', sm;
  try { var r = await fetch('/api/starmap?mode=' + mode); if (!r.ok) throw 0; sm = await r.json(); } catch (e) { sm = await (await fetch('../3d/fixtures/starmap-' + mode + '.json')).json(); sm._source = 'fixture'; }
  var w = C.buildWorld(sm), cv = document.getElementById('c'), g = cv.getContext('2d'), k = cv.width / C.L, sel = null;
  var home = C.pickHome(w, qs.get('home'), localStorage.getItem('hunt.home')).home;
  var hex = function (c) { return '#' + c.toString(16).padStart(6, '0'); };
  function draw() {
    g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
    g.lineWidth = 1;
    w.edges.forEach(function (e) { g.strokeStyle = e.kind === 'active' ? 'rgba(59,240,174,.35)' : 'rgba(58,123,213,.4)'; g.beginPath(); g.moveTo(e.a.x * k, e.a.y * k); g.lineTo((e.a.x + C.wdelta(e.a.x, e.b.x)) * k, (e.a.y + C.wdelta(e.a.y, e.b.y)) * k); g.stroke(); });
    w.nodes.forEach(function (n) {
      var r = Math.max(1.5, n.size * (n.type === 'eye' ? 3 : 1.6)), x = n.x * k, y = n.y * k;
      var gr = g.createRadialGradient(x, y, 0, x, y, r * 3); gr.addColorStop(0, hex(n.color)); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 3, 0, 7); g.fill();
      if (n.treasure && n.treasure.coins) { g.strokeStyle = '#ffd34d'; g.beginPath(); g.arc(x, y, 3 + Math.sqrt(n.treasure.coins) * 0.8, 0, 7); g.stroke(); }
    });
    g.strokeStyle = '#3bf0ae'; g.beginPath(); g.arc(home.x * k, home.y * k, C.SHOP_RADIUS * k, 0, 7); g.stroke(); g.fillStyle = '#3bf0ae'; g.fillText('🏠 ' + (home.name || C.short(home.address)), home.x * k + 6, home.y * k - 6);
    g.fillStyle = '#fff'; g.fillText('👁 Eye', w.eye.x * k + 8, w.eye.y * k - 8);
    if (sel) { g.strokeStyle = '#ffd75a'; g.strokeRect(sel.x * k - 6, sel.y * k - 6, 12, 12); }
  }
  cv.onclick = function (e) {
    var b = cv.getBoundingClientRect(), px = (e.clientX - b.left) / k, py = (e.clientY - b.top) / k, best = null;
    w.nodes.forEach(function (n) { var d = Math.hypot(C.wdelta(px, n.x), C.wdelta(py, n.y)); if (!best || d < best.d) best = { n: n, d: d }; });
    sel = best.n; var t = sel.treasure;
    document.getElementById('sel').innerHTML = globalThis.SpaceHuntI18n.t("m1557",{p0:(sel.name || C.short(sel.address)),p1:(sel.address),p2:(C.TYPE_RU[sel.type]),p3:(t ? globalThis.SpaceHuntI18n.t("m1556",{p0:(t.coins),p1:((t.share * 100).toFixed(1)),p2:(t.guards),p3:(t.perGuard)}) : ''),p4:(C.dist(home, sel).toFixed(0)),p5:(C.dist(w.eye, sel).toFixed(0))});
    draw();
  };
  var cnt = {}; w.nodes.forEach(function (n) { cnt[n.type] = (cnt[n.type] || 0) + 1; });
  document.getElementById('info').innerHTML = globalThis.SpaceHuntI18n.t("m1558",{p0:(w.ledger),p1:(w.source === 'live' ? globalThis.SpaceHuntI18n.t("m0071") : globalThis.SpaceHuntI18n.t("m1377")),p2:(w.mode),p3:(w.edges.length),p4:(w.treasures.length),p5:(C.POOL)});
  document.getElementById('leg').innerHTML = globalThis.SpaceHuntI18n.t("m1559",{p0:(Object.keys(C.COLORS).map(function (t) { return '<div><span class="sw" style="background:' + hex(C.COLORS[t]) + '"></span>' + C.TYPE_RU[t] + ' (' + (cnt[t] || 0) + ')</div>'; }).join(''))});
  draw();
})();
