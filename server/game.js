(function () {
  'use strict';
  var G = window.SpaceGen;
  var $ = function (id) { return document.getElementById(id); };
  var S; // состояние сессии

  function todayUTC() { return new Date().toISOString().slice(0, 10); }

  function newSession(date) {
    S = { date: date, sector: G.genSector(date), shipId: 'sloop', hp: G.SHIPS.sloop.hp,
      balance: 0, earned: 0, spent: 0, wins: 0, losses: 0, looted: {}, attempts: {},
      selected: null, ended: false, log: [] };
    $('date').value = date;
    $('seedinfo').textContent = globalThis.SpaceHuntI18n.t("m1531",{p0:(S.sector.seed),p1:(G.SALT),p2:(date)});
    log(globalThis.SpaceHuntI18n.t("m1532",{p0:(date)}));
    render();
  }

  function ship() { return G.SHIPS[S.shipId]; }
  function log(msg, cls) { S.log.unshift({ msg: msg, cls: cls || '' }); }
  function planetById(id) { return S.sector.planets.find(function (p) { return p.id === id; }); }
  function coinsLeft(p) { return S.looted[p.id] ? 0 : p.treasure; }

  function guardColor(g) {
    if (!g) return '#3a4363';
    var t = Math.min(1, g / 55);
    var h = 130 - 130 * t; // зелёный -> красный
    return 'hsl(' + h + ',75%,50%)';
  }

  function renderMap() {
    var m = $('map'); m.innerHTML = '';
    S.sector.planets.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'cell' + (S.looted[p.id] ? ' looted' : '') + (S.selected === p.id ? ' sel' : '');
      b.title = globalThis.SpaceHuntI18n.t("m1533",{p0:(p.name),p1:(p.economyName),p2:(p.governmentName),p3:(p.techLevel)});
      b.style.left = (100 * (p.cx + 0.5) / S.sector.chartW) + '%';
      b.style.top = (100 * (p.cy + 0.5) / S.sector.chartH) + '%';
      b.dataset.id = p.id;
      var dot = document.createElement('span'); dot.className = 'dot';
      dot.style.background = guardColor(S.looted[p.id] ? 0 : p.guard);
      b.appendChild(dot);
      if (coinsLeft(p) > 0) { var c = document.createElement('span'); c.className = 'c'; c.textContent = p.treasure; b.appendChild(c); }
      if (S.selected === p.id) { var n = document.createElement('span'); n.className = 'n'; n.dataset.userContent=''; n.textContent = p.name; b.appendChild(n); }
      b.onclick = function () { S.selected = p.id; render(); };
      m.appendChild(b);
    });
  }

  function renderShip() {
    var sh = ship(), minHp = Math.ceil(sh.hp * G.MIN_HP_FRACTION);
    $('shipstats').innerHTML =
      globalThis.SpaceHuntI18n.t("m1534",{p0:(sh.name),p1:(sh.weapon),p2:(sh.armor),p3:(G.power(sh)),p4:(S.hp),p5:(sh.hp),p6:(minHp),p7:(S.balance)});
    $('hpbar').style.width = (100 * S.hp / sh.hp) + '%';
    $('hpbar').style.background = G.canFly(sh, S.hp) ? 'var(--green)' : 'var(--red)';
    var cost = G.repairCost(sh, S.hp);
    if (!G.canFly(sh, S.hp)) {
      $('flywarn').textContent = cost <= S.balance ? globalThis.SpaceHuntI18n.t("m1535",{p0:(cost)})
        : globalThis.SpaceHuntI18n.t("m1051");
    } else $('flywarn').textContent = '';
  }

  function renderPlanet() {
    var p = S.selected && planetById(S.selected);
    var btn = $('attack');
    if (!p) { $('planet').textContent = globalThis.SpaceHuntI18n.t("m1033"); btn.disabled = true; return; }
    var left = coinsLeft(p);
    var html = globalThis.SpaceHuntI18n.t("m1537",{p0:(p.name),p1:(p.index),p2:(p.cx),p3:(p.cy),p4:(p.economyName),p5:(p.governmentName),p6:(p.techLevel),p7:((p.population / 10).toFixed(1)),p8:(p.species),p9:(p.productivity),p10:(p.weight.toFixed(3)),p11:(p.surface),p12:(left),p13:(S.looted[p.id] ? " "+globalThis.SpaceHuntI18n.t("m1062") : ''),p14:(left ? globalThis.SpaceHuntI18n.t("m1536",{p0:(p.guardType),p1:(p.guard)}) : globalThis.SpaceHuntI18n.t("m1065"))});
    if (left) {
      var f = G.fight(S.date, p, ship(), 0);
      html += globalThis.SpaceHuntI18n.t("m1538",{p0:(Math.round(f.chance * 100))});
    }
    html += '</div>';
    $('planet').innerHTML = html;
    btn.textContent = left ? globalThis.SpaceHuntI18n.t("m1034") : globalThis.SpaceHuntI18n.t("m1067");
    btn.disabled = S.ended || !left || !G.canFly(ship(), S.hp);
  }

  function renderShop() {
    var sh = ship(), cost = G.repairCost(sh, S.hp);
    var r = $('repair');
    r.textContent = cost ? globalThis.SpaceHuntI18n.t("m1539",{p0:(cost)}) : globalThis.SpaceHuntI18n.t("m1069");
    r.disabled = S.ended || !cost || cost > S.balance;
    var box = $('shop'); box.innerHTML = '';
    ['corvette', 'frigate'].forEach(function (id) {
      var s = G.SHIPS[id];
      var d = document.createElement('div'); d.className = 'ship';
      d.innerHTML = globalThis.SpaceHuntI18n.t("m1540",{p0:(s.name),p1:(s.weapon),p2:(s.armor),p3:(s.hp),p4:(s.repairFull)});
      var b = document.createElement('button');
      var owned = S.shipId === id, worse = s.price <= sh.price;
      b.textContent = owned ? globalThis.SpaceHuntI18n.t("m1074") : globalThis.SpaceHuntI18n.t("m1541",{p0:(s.price)});
      b.disabled = S.ended || owned || worse || s.price > S.balance;
      b.id = 'buy-' + id;
      b.onclick = function () { buy(id); };
      d.appendChild(b); box.appendChild(d);
    });
  }

  function renderLog() {
    $('log').innerHTML = S.log.slice(0, 80).map(function (l) {
      return '<div class="' + l.cls + '">' + l.msg + '</div>';
    }).join('');
  }

  function render() { renderMap(); renderShip(); renderPlanet(); renderShop(); renderLog(); $('end').disabled = S.ended; }

  function attack() {
    var p = planetById(S.selected); if (!p || !coinsLeft(p) || !G.canFly(ship(), S.hp)) return;
    var n = S.attempts[p.id] || 0; S.attempts[p.id] = n + 1;
    var f = G.fight(S.date, p, ship(), n);
    S.hp = Math.max(0, S.hp - f.damage);
    if (f.win) {
      S.looted[p.id] = true; S.balance += p.treasure; S.earned += p.treasure; S.wins++;
      log(globalThis.SpaceHuntI18n.t("m1542",{p0:(p.name),p1:(p.treasure),p2:(f.damage)}), 'win');
    } else {
      S.losses++;
      log(globalThis.SpaceHuntI18n.t("m1543",{p0:(p.name),p1:(p.guardType),p2:(f.damage)}), 'lose');
    }
    render();
  }

  function repair() {
    var c = G.repairCost(ship(), S.hp); if (!c || c > S.balance) return;
    S.balance -= c; S.spent += c; S.hp = ship().hp;
    log(globalThis.SpaceHuntI18n.t("m1544",{p0:(c)}), 'gold'); render();
  }

  function buy(id) {
    var s = G.SHIPS[id]; if (s.price > S.balance || s.price <= ship().price) return;
    S.balance -= s.price; S.spent += s.price; S.shipId = id; S.hp = s.hp;
    log(globalThis.SpaceHuntI18n.t("m1545",{p0:(s.name),p1:(s.price)}), 'gold'); render();
  }

  function endSession() {
    S.ended = true;
    $('summary').innerHTML =
      globalThis.SpaceHuntI18n.t("m1546",{p0:(S.date),p1:(S.wins),p2:(S.losses),p3:(S.earned),p4:(S.spent),p5:(S.balance),p6:(ship().name),p7:(S.hp),p8:(ship().hp)});
    $('overlay').style.display = 'flex';
    log(globalThis.SpaceHuntI18n.t("m1547",{p0:(S.balance)})); render();
  }

  $('attack').onclick = attack;
  $('repair').onclick = repair;
  $('end').onclick = endSession;
  $('restart').onclick = function () { $('overlay').style.display = 'none'; newSession(S.date); };
  $('regen').onclick = function () { var d = $('date').value || todayUTC(); newSession(d); };

  var q = new URLSearchParams(location.search).get('date');
  newSession(/^\d{4}-\d{2}-\d{2}$/.test(q || '') ? q : todayUTC());
  window.__S = function () { return S; }; // для автотеста
})();
