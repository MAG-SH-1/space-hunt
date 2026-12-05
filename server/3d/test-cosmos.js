// node 3d/test-cosmos.js [--live] — мир из starmap: детерминизм позиций, дом, Eye, клад/охрана, бой, доки.
// Без флага — фикстура 3d/fixtures/*.json (офлайн). С --live — живой API odinseyes.io (нужен интернет).
const C = require('./cosmos.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails++; };
(async () => {
  let sm = require('./fixtures/starmap-funding.json'), sa = require('./fixtures/starmap-active.json');
  if (process.argv.includes('--live')) {
    const get = m => fetch('https://odinseyes.io/api/registry/starmap?mode=' + m).then(r => r.json());
    sm = await get('funding'); sa = await get('active'); console.log('live ledger', sm.nowLedger);
  }
  const w = C.buildWorld(sm), w2 = C.buildWorld(JSON.parse(JSON.stringify(sm)));
  const cnt = {}; w.nodes.forEach(n => cnt[n.type] = (cnt[n.type] || 0) + 1);
  console.log('nodes', w.nodes.length, JSON.stringify(cnt), 'edges funding', w.edges.length, 'active', C.buildEdges(sa, w.byAddr).length);
  ok(w.nodes.length >= 300, 'starmap ~400 звёзд');
  ok(w.eye && w.eye.address === C.EYE && w.eye.type === 'eye', 'Eye присутствует');
  ok(w.ravens.length > 0, 'есть вороны: ' + w.ravens.length);
  ok(w.nodes.every((n, i) => n.x === w2.nodes[i].x && n.y === w2.nodes[i].y && n.z === w2.nodes[i].z), 'позиции детерминированы');
  const p1 = C.position('rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN'), p2 = C.position('rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN');
  ok(p1.x === p2.x && p1.y === p2.y && p1.x >= 0 && p1.x < C.L && Math.abs(p1.z) <= C.Z_SOFT, 'адрес → всегда то же место внутри тора');
  // разброс: не «комок»
  let s = 0; for (const a of w.nodes) { let m = 1e9; for (const b of w.nodes) if (a !== b) m = Math.min(m, C.dist(a, b)); s += m; }
  ok(s / w.nodes.length > 60, 'средняя дистанция до соседа ' + (s / w.nodes.length).toFixed(0) + ' ед.');
  ok(C.wrap(C.L + 5) === 5 && C.wrap(-5) === C.L - 5 && C.wdelta(10, C.L - 10) === -20, 'математика тора');
  // дом
  const h = C.pickHome(w, null, null); ok(h.home && h.home.type === 'raven', 'дом по умолчанию — ворон ' + (h.home && h.home.address));
  ok(C.pickHome(w, C.EYE).forcePick && C.pickHome(w, C.EYE).home.type === 'raven', '?home=Eye (не ворон) → принудительный выбор ворона');
  ok(C.pickHome(w, 'rXXXX').msg, '?home=неизвестный → сообщение');
  // клад
  const sumC = w.treasures.reduce((a, n) => a + n.treasure.coins, 0);
  ok(sumC === C.POOL, 'пул клада = ' + sumC);
  ok(w.treasures.every(n => n.type !== 'raven' && n.type !== 'eye'), 'у доков нет клада');
  const sorted = w.treasures.slice().sort((a, b) => a.treasure.coins - b.treasure.coins);
  ok(sorted[sorted.length - 1].treasure.guards >= sorted[0].treasure.guards && C.guardPower(sorted.at(-1).treasure) > C.guardPower(sorted[0].treasure), 'больше доля → больше охраны');
  const wB = C.buildWorld({ ...sm, _ledgerHash: 'DEADBEEF' + (sm._ledgerHash || '') });
  ok(wB.treasures.map(n => n.address).join() !== w.treasures.map(n => n.address).join(), 'другая книга → другая раскладка клада');
  ok(C.buildWorld(sm).treasures.map(n => n.address + n.treasure.coins).join() === w.treasures.map(n => n.address + n.treasure.coins).join(), 'та же книга → тот же клад');
  // бой
  const n = sorted[Math.floor(sorted.length / 2)], hull = C.HULLS[0]; let bal = 0, hp = hull.hp;
  for (let i = 0; i < 20 && n.treasure.coins > 0 && C.canFight(hull, hp); i++) { const f = C.fight(w.seed, n, hull, n.treasure.attempts); C.applyFight(n, f); bal += f.loot; hp -= f.damage; }
  ok(bal + n.treasure.coins === n.treasure.coins0, 'бой: монеты переходят со звезды на баланс (' + bal + ')');
  // агро охраны
  ok(C.AGGRO_RADIUS === 1200, 'агро-радиус по умолчанию 1200 (дальность плазмы, t1381u)');
  const tg = w.treasures.find(x => x.treasure.coins > 0 && x.treasure.guards > 0) || w.treasures[0];
  ok(C.shouldAggro(tg, 300) && C.shouldAggro(tg, 1200) && !C.shouldAggro(tg, 1201), 'стражи гонятся в пределах 1200, дальше — нет');
  ok(C.shouldAggro(tg, 260, 300) && !C.shouldAggro(tg, 500, 300), '?aggroRadius= меняет порог');
  ok(!C.shouldAggro(w.ravens[0], 10) && !C.shouldAggro(w.eye, 10), 'у доков стражей нет');
  ok(!C.shouldAggro({ treasure: { coins: 0, guards: 3 } }, 10) && !C.shouldAggro({ treasure: { coins: 5, guards: 0 } }, 10), 'разграбленная/без стражей звезда не агрится');
  const cd = C.contactDamage(tg.treasure, C.HULLS[0]); ok(cd >= 1 && cd < C.HULLS[0].hp / 2, 'удар стража — малый чип: ' + cd + ' HP');
  ok(C.contactDamage(tg.treasure, C.HULLS[2]) <= cd, 'броня Фрегата гасит удар');
  // дуэль плазмой
  ok(C.PLAYER_MAX_HP === 150 && C.HULLS[0].hp === 150, 'корпус игрока 150');
  ok(C.CAPTAIN_SIZE === 1 && C.CAPTAIN_HP_MULT === 1, 'био капитана без надбавки размера (t1361u) и HP (t1360u)');
  ok(C.shipMaxHp(C.PLAYER_MAX_HP, C.CAPTAIN_SHIP_ADDR) === C.PLAYER_MAX_HP && C.shipMaxHp(150, 'rOther') === 150 && C.shipMaxHp(200, C.CAPTAIN_SHIP_ADDR) === 200, 'shipMaxHp одинаков у капитана и остальных');
  ok(C.isCaptainShip(C.CAPTAIN_SHIP_ADDR) && !C.isCaptainShip('rOther'), 'isCaptainShip по адресу жив');
  ok(C.GUARD_HP === 50 && C.DMG_PLAYER === 10 && C.DMG_GUARD === 5 && C.R_HIT === 1200 && C.GUARD_FIRE === 0.45, 'страж 50 HP, мой заряд 10, их 5, дальность 1200, каденс 0.45 с');
  ok(C.lowHpLine(C.HULLS[0]) === 37 && C.isLowHp(C.HULLS[0], 37) && !C.isLowHp(C.HULLS[0], 38), 'предупреждение при ≤37/150 (25%)');
  { const t = { coins: 50, coins0: 50, guards: 2, guards0: 2, attempts: 0 }, gs = C.guardList(t);
    ok(gs.length === 2 && gs[0].hp === 50, 'у каждого стража корпус 50');
    ok(C.hitGuard(t, gs[0], 10, 1201).out && gs[0].hp === 50, 'дальше 1200 — урона нет');
    let k = 0; for (let i = 0; i < 5; i++) if (C.hitGuard(t, gs[0], 10, 150).killed) k++;
    ok(k === 1 && t.guards === 1 && t.gs.length === 1, '5 попаданий по 10 сбивают стража');
    ok(C.lootFree(t) === 0, 'клад под охраной не забрать');
    C.hitGuard(t, t.gs[0], 10, 50); C.hitGuard(t, t.gs[0], 10, 50); C.hitGuard(t, t.gs[0], 10, 50); C.hitGuard(t, t.gs[0], 10, 50); C.hitGuard(t, t.gs[0], 10, 50);
    ok(t.guards === 0 && C.lootFree(t) === 50 && t.coins === 0, 'охрана сбита → клад забран целиком');
    C.resetTreasure(t); ok(t.coins === 50 && t.guards === 2 && t.gs.every(g => g.hp === 50), 'рестарт: клад и охрана восстановлены'); }
  // доки
  const home = h.home, R = C.SHOP_RADIUS;
  const atHome = C.dockAt(w, { x: home.x + 30, y: home.y, z: home.z }, home, R);
  ok(atHome && atHome.isHome && atHome.canExit, 'у родного ворона: док + выход');
  const other = w.ravens.find(r => r !== home && !w.ravens.some(q => q !== r && C.dist(q, r) < R));
  const atOther = C.dockAt(w, { x: other.x + 20, y: other.y, z: other.z }, home, R);
  ok(atOther && !atOther.canExit && !atOther.isEye, 'у чужого ворона: ремонт, выхода нет');
  const atEye = C.dockAt(w, { x: w.eye.x, y: w.eye.y + 50, z: 0 }, home, R);
  ok(atEye && atEye.isEye && atEye.canExit && atEye.fullShop, 'Eye: главный магазин + выход');
  ok(!C.dockAt(w, { x: home.x + R + 400, y: home.y + R + 400, z: home.z }, home, 5), 'вне радиуса — дока нет');
  // разброс кладов: далеко от Eye/воронов и друг от друга
  { const ps = C.placementStats(w, w.treasures); console.log('раскладка', JSON.stringify({ n: ps.count, gap: +ps.minGap.toFixed(0), eye: +ps.minEye.toFixed(0), raven: +ps.minRaven.toFixed(0) }));
    ok(ps.count === C.TREASURE_STARS, 'кладов ' + ps.count);
    ok(ps.minEye >= C.MIN_EYE, 'клад ≥' + C.MIN_EYE + ' от Eye (' + ps.minEye.toFixed(0) + ')');
    ok(ps.minRaven >= C.MIN_RAVEN, 'клад ≥' + C.MIN_RAVEN + ' от любого ворона (' + ps.minRaven.toFixed(0) + ')');
    ok(ps.minGap >= 350, 'клады ≥350 друг от друга (' + ps.minGap.toFixed(0) + ')');
    const pB = C.placementStats(wB); ok(pB.minGap >= 350 && pB.minEye >= C.MIN_EYE && pB.minRaven >= C.MIN_RAVEN, 'другая книга: минимумы тоже держатся (' + pB.minGap.toFixed(0) + ')');
    ok(w.treasures.every(n => !C.safeAt(w, n, home, C.SAFE_RADIUS)), 'ни один клад не в безопасной зоне дома/Eye'); }
  // безопасная зона 300
  ok(C.SAFE_RADIUS === 480, 'безопасная зона 480');
  ok(C.safeAt(w, { x: home.x + 400, y: home.y, z: home.z }, home) && C.safeAt(w, { x: home.x + 400, y: home.y, z: home.z }, home).isHome, 'у дома ≤480 — безопасно');
  ok(C.safeAt(w, { x: w.eye.x, y: w.eye.y + 400, z: 0 }, home).isEye, 'у Eye ≤480 — безопасно');
  ok(!C.safeAt(w, { x: w.eye.x, y: w.eye.y + 500, z: 0 }, home), 'дальше 480 от Eye — небезопасно');
  ok(!C.safeAt(w, { x: other.x + 5, y: other.y, z: other.z }, home) || C.dist(other, w.eye) <= C.SAFE_RADIUS || C.dist(other, home) <= C.SAFE_RADIUS, 'чужой ворон — не безопасная зона');
  // трюм → выгрузка → гибель → банк → 10 книг → новый клад
  { const ww = C.buildWorld(sm), t = ww.treasures[0].treasure; t.guards = 0; let cargo = 0, balance = 0;
    cargo += C.lootFree(t); ok(cargo === t.coins0 && t.coins === 0 && balance === 0, 'клад идёт в трюм, не в баланс (' + cargo + ')');
    ok(!C.unloadDock(ww, { x: ww.treasures[0].x, y: ww.treasures[0].y, z: ww.treasures[0].z }, home, R), 'у звезды клада выгрузки нет');
    const ud = C.unloadDock(ww, { x: home.x + 40, y: home.y, z: home.z }, home, R); ok(ud && ud.isHome, 'у родного ворона — выгрузка');
    ok(C.unloadDock(ww, { x: ww.eye.x + 40, y: ww.eye.y, z: 0 }, home, R).isEye, 'у Eye — выгрузка');
    ok(!C.unloadDock(ww, { x: other.x + 5, y: other.y, z: other.z }, home, R), 'у чужого ворона — выгрузки нет');
    balance += cargo; cargo = 0; ok(balance === t.coins0, 'выгружено в баланс: ' + balance);
    const t2 = ww.treasures[1].treasure; t2.guards = 0; cargo = C.lootFree(t2);
    const bank = C.newBank(); C.bankDeposit(bank, cargo); C.bankCloseBook(bank); cargo = 0;
    ok(C.bankPool(bank) === t2.coins0 && balance === t.coins0, 'гибель: трюм в банк (' + C.bankPool(bank) + '), баланс цел');
    for (let i = 0; i < 8; i++) C.bankCloseBook(bank);
    ok(C.bankDue(bank, 10) === 0 && C.bankPool(bank) === t2.coins0, '9 книг — ещё в банке');
    C.bankCloseBook(bank); const due = C.bankDue(bank, 10); ok(due === t2.coins0 && C.bankPool(bank) === 0, '10 книг — банк выпускает ' + due);
    const n0 = ww.treasures.length, sites = C.releaseBank(ww, due, 'test');
    ok(sites.length >= 1 && sites.reduce((a, n) => a + n.treasure.coins, 0) === due && sites.every(n => n.treasure.guards >= 1), 'банк → ' + sites.length + ' новых клада с охраной');
    ok(sites.every(n => C.dist(n, ww.eye) >= C.MIN_EYE * 0.9 && ww.ravens.every(r => C.dist(n, r) >= C.MIN_RAVEN * 0.9)), 'новые клады банка вдали от Eye и воронов');
    const live = ww.treasures.filter(n => n.treasure.coins > 0 && !sites.includes(n));
    ok(sites.every(s => live.every(n => C.dist(s, n) >= 200)), 'новые клады банка не рядом с живыми (' + Math.min(...sites.map(s => Math.min(...live.map(n => C.dist(s, n))))).toFixed(0) + ')');
    ok(ww.treasures.length >= n0, 'карта кладов пополнена'); }
  // краска воронов из NFT-лицензий Odin
  { const sl = JSON.parse(JSON.stringify(require('./fixtures/starmap-funding.json'))), lic = require('./fixtures/licenses.json');
    const hit = C.mergeLicenses(sl, lic), wl = C.buildWorld(sl), mag = wl.byAddr[C.DEFAULT_HOME];
    ok(hit >= 30 && hit === wl.ravens.filter(r => r.eyeHex).length, 'лицензии склеены с воронами: ' + hit + '/' + wl.ravens.length);
    ok(mag && mag.eye === 'Frostwake' && mag.color === 0x39d6c8 && mag.bgFamily === 'indigo', 'MAG: Frostwake #39d6c8 · indigo');
    const pm = C.ravenPaint(mag); ok(pm.licensed && pm.accent[0] === '#39d6c8' && pm.base[0] === C.BG_PALETTE.indigo[0], 'палитра MAG: глаз + indigo');
    const bare = wl.ravens.find(r => !r.eyeHex) || { type: 'raven' }; const pb = C.ravenPaint(bare);
    ok(!pb.licensed && pb.base[0] === C.FALLBACK_PAINT[0], 'ворон без лицензии → запасная палитра');
    ok(lic.licenses.every(l => C.BG_PALETTE[l.bgFamily]), 'у всех bgFamily лицензий есть палитра');
    const fake = { nodes: [{ address: 'rNEW', type: 'raven' }] }; C.mergeLicenses(fake, { licenses: [{ owner: 'rNEW', licenseNo: 999, eyeHex: '#ff0000', bgFamily: 'void' }] });
    ok(C.buildWorld(fake).byAddr.rNEW.color === 0xff0000, 'новый минт → цвет без правок кода'); }
  console.log('дом→Eye', C.dist(home, w.eye).toFixed(0), 'ед.; кладов', w.treasures.length, '; сид', w.seed);
  process.exit(fails ? 1 : 0);
})();
