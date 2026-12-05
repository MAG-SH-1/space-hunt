// node 3d/test-session-rules.mjs — пул 80/20 и джекпот ×10, ремонт один раз с баланса,
// таймаут → банк, зритель в середине охоты, ровная рассадка воронов,
// допуск: клиент не летает до лобби+проверки, охота только для подтверждённых платежей (room.paid).
// Лобби в этих проверках крутится часами createRoom({ timings }), без SKIP_LOBBY.
// Старые тесты гоняют skipLobby:true / SKIP_LOBBY=1 — охота сразу, опоздавшие всё ещё охотники.
import { createRequire } from 'node:module';
import { createRoom, ticketPoolSplit, repairPrice, ticketPrice } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const quiet = () => {};

// ---- вороны на равных дистанциях (только rnd:-вселенная; книга-хеш не двигаем) ----
{
  const seed = 'rnd:aabbccdd11223344';
  const w = C.buildWorld(structuredClone(sm), { seed }), w2 = C.buildWorld(structuredClone(sm), { seed });
  const sp = C.ravenSpacing(w.ravens);
  ok(w.eye && w.eye.x === C.L / 2 && w.eye.y === C.L / 2 && w.eye.z === 0, 'Eye остаётся в центре');
  ok(sp.n >= 8 && sp.ratio >= 0.55 && sp.min > 1500, `вороны ровно: min ${sp.min.toFixed(0)} / median ${sp.median.toFixed(0)} = ${sp.ratio.toFixed(2)}`);
  ok(w.ravens.every(r => { const q = w2.byAddr[r.address]; return q.x === r.x && q.y === r.y && q.z === r.z; }), 'та же rnd-вселенная — те же места воронов');
  const ledger = C.buildWorld(structuredClone(sm));
  const a = ledger.ravens[0], p = C.position(a.address);
  ok(a.x === p.x && a.y === p.y, 'книга без rnd: ворон на хеше адреса, не на сетке сессии');
}

const seed = 'rnd:rules000011112222';
const preview = C.buildWorld(structuredClone(sm), { seed });
const ravens = preview.ravens.slice(0, 6);

// ---- лобби → пул 80/20 → джекпот ----
{
  const bank = createBank({ log: quiet });
  bank.deposit(77, 'seed');
  const R = createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: { lobbyMs: 4000, verifyMs: 1000, huntMs: 6 * 60 * 1000, extractMs: 3000 } });
  const peers = ravens.slice(0, 5).map(() => peer());
  for (let i = 0; i < 5; i++) await R.join(peers[i], { address: ravens[i].address, seed });
  ok(R.room.phase === 'lobby' && !R.room.pool, 'после входа фаза lobby, пул ещё не разложен');
  ok(last(peers[0], 'welcome').you.role === 'pending', 'оплативший в лобби ждёт старт (pending)');
  R.leave(peers[4]); // вышел до старта — билет не в пуле
  ok(!R.room.paid.has(ravens[4].address), 'выход из лобби снимает билет с этой сессии');
  R.tick(R.room.phaseUntil);
  ok(R.room.phase === 'verify', 'по концу оплаты — проверка');
  R.tick(R.room.phaseUntil);
  ok(R.room.phase === 'hunt', 'после проверки — охота');
  const split = ticketPoolSplit(4 * ticketPrice());
  const entries = [...R.room.treasures.values()];
  const jack = entries.find(t => t.jackpot);
  const small = entries.filter(t => t.fromTickets && !t.jackpot);
  const smallSum = small.reduce((a, t) => a + t.coins, 0);
  ok(R.room.pool && R.room.pool.hunters === 4 && R.room.pool.small === split.small && R.room.pool.jackpot === split.jackpot && R.room.pool.reserve === 0, `пул 4×${ticketPrice()} → ${split.small}/${split.jackpot}/0`);
  // t916u рычаг 2: пул 40 < 100 — джекпот не выделяется, всё в мелкие
  ok(split.jackpot === 0 && !jack, `пул ◉${4 * ticketPrice()} < ${C.JACKPOT_MIN_POOL}: джекпота нет, всё в мелкие`);
  { const w2 = C.buildWorld(structuredClone(sm), { seed: 'rnd:t916jackpot0001' }); w2.treasures.forEach(n => n.treasure = null); w2.treasures = [];
    const sp2 = ticketPoolSplit(200), pl2 = C.placeTicketPool(w2, sp2, 't916', { guardHpX: 10 }), jt = pl2.jackpot && pl2.jackpot.treasure;
    ok(sp2.jackpot === 40 && jt && jt.guardHp === C.GUARD_HP * 4 && pl2.guardHpX === 4 && jt.guards === 3, `пул 200: джекпот ◉${jt && jt.coins}, ${jt && jt.guards}×${jt && jt.guardHp} HP (×${pl2.guardHpX})`); }
  ok(smallSum === split.small, `мелкие клады суммой ◉${smallSum}`);
  const fb = entries.filter(t => t.fromBank).reduce((a, t) => a + t.coins, 0);
  ok(fb + bank.status().pool === 77 && fb > 0, `банк сессии выпущен на старте охоты ◉${fb}`);
  const huntUntil = R.room.phaseUntil;
  R.tick(huntUntil - C.CLOCK_WARN_5_MS);
  ok(last(peers[0], 'clock') && last(peers[0], 'clock').warn === '5m', 'предупреждение за 5 мин');
  R.tick(huntUntil - 60 * 1000);
  ok(!peers[0].inbox.some(m => m.t === 'clock' && m.warn === '1m'), 't908u: предупреждения за 1 мин нет');
  // зритель в уже идущую охоту
  const S = peer();
  await R.join(S, { address: ravens[5].address, seed });
  const sw = last(S, 'welcome');
  ok(sw && sw.you.role === 'spectator' && sw.rules.spectatorSpeed === C.SPECTATOR_SPEED, `mid-join роль spectator, скорость ×${sw && sw.rules.spectatorSpeed}`);
  R.handle(peers[0], { t: 'state', x: ravens[0].x + 30, y: ravens[0].y, z: ravens[0].z, hp: 150, max: 150, cargo: 0, alive: true });
  R.handle(S, { t: 'state', x: ravens[0].x + 40, y: ravens[0].y, z: ravens[0].z, hp: 150, max: 150, cargo: 9, alive: true });
  ok(R.room.peers.get(ravens[5].address).alive === false && R.room.peers.get(ravens[5].address).cargo === 0, 'зритель не становится живым охотником и не везёт трюм');
  const fires = peers[0].inbox.filter(m => m.t === 'fire').length;
  R.handle(S, { t: 'fire', x: 0, y: 0, z: 0, dx: 1, dy: 0, dz: 0 });
  R.handle(S, { t: 'hit', target: ravens[0].address, dmg: 10 });
  R.handle(S, { t: 'loot', address: entries[0].address });
  ok(peers[0].inbox.filter(m => m.t === 'fire').length === fires && !last(peers[0], 'hurt'), 'зритель не стреляет и не бьёт PvP');
  ok(last(S, 'lootDenied') && last(S, 'lootDenied').why === 'role', 'зрителю лут закрыт');
  R.handle(S, { t: 'pay-next', ticket: { stub: true } });
  ok(!!last(S, 'pay-next-ok'), 'зритель может заглушкой оплатить следующую сессию');
}

// ---- ремонт: один раз, половина билета, только баланс ----
{
  const bank = createBank({ log: quiet });
  const R = createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: true });
  const A = peer();
  await R.join(A, { address: ravens[0].address, seed: 'rnd:repair00001111' });
  const home = R.room.world.byAddr[ravens[0].address];
  const at = { x: home.x + 15, y: home.y, z: home.z };
  R.handle(A, { t: 'state', ...at, hp: 40, max: 150, cargo: 80, alive: true });
  R.handle(A, { t: 'repair' });
  const denied = last(A, 'repairDenied');
  ok(denied && denied.why === 'balance' && denied.cargo === 80 && R.room.peers.get(ravens[0].address).cargo === 80 && R.room.peers.get(ravens[0].address).hp === 40, 'ремонт не берёт трюм: отказ balance, корпус и трюм на месте');
  R.handle(A, { t: 'unload' });
  ok(last(A, 'unloaded') && last(A, 'unloaded').balance === 80 && R.room.peers.get(ravens[0].address).cargo === 0, 'выгрузка в доке: трюм → баланс');
  const cost = repairPrice();
  ok(cost === Math.ceil(ticketPrice() * 0.5), `ремонт = половина билета (${cost})`);
  R.handle(A, { t: 'repair' });
  const done = last(A, 'repaired');
  const hunter = R.room.peers.get(ravens[0].address);
  ok(done && done.cost === cost && done.balance === 80 - cost && done.hp === 86 && hunter.cargo === 0 && hunter.repairUsed, `ремонт −${cost} с баланса, корпус полный, трюм не тронут`);
  R.handle(A, { t: 'state', ...at, hp: 30, max: 150, cargo: 0, alive: true });
  R.handle(A, { t: 'repair' });
  ok(last(A, 'repairDenied').why === 'used' && hunter.balance === 80 - cost && hunter.hp === 86, 'второй ремонт отклонён, баланс не списан повторно');
}

// ---- без NFT все (и капитан) на базе Needlefly: корпус = броня 86; ремонт до своего max ----
{
  const bank = createBank({ log: quiet });
  const R = createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: true });
  const cap = C.CAPTAIN_SHIP_ADDR, other = ravens.find(r => r.address !== cap).address;
  const M = peer(), O = peer();
  await R.join(M, { address: cap, seed: 'rnd:captain0011223344' }); await R.join(O, { address: other, seed: 'rnd:captain0011223344' });
  const pm = R.room.peers.get(cap), po = R.room.peers.get(other), capMax = 86;
  ok(pm.hp === capMax && pm.max === capMax && last(M, 'welcome').you.max === capMax, `капитан входит с корпусом ${pm.hp}/${pm.max}`);
  ok(po.hp === 86 && po.max === 86, `остальные вороны — ${po.hp}/${po.max}`);
  const home = R.room.world.byAddr[cap], at = { x: home.x + 15, y: home.y, z: home.z };
  R.handle(M, { t: 'state', ...at, hp: 50, max: capMax, cargo: 90, alive: true }); R.handle(M, { t: 'unload' });
  R.handle(M, { t: 'repair' });
  ok(last(M, 'repaired') && pm.hp === capMax && last(M, 'repaired').max === capMax, `ремонт капитана до ${capMax}`);
}

// ---- 0 на часах → extract → timeout: клады и трюм в банк, баланс остаётся ----
{
  const bank = createBank({ log: quiet });
  const R = createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: { lobbyMs: 1000, verifyMs: 0, huntMs: 5000, extractMs: 2000 } });
  const A = peer(), B = peer();
  await R.join(A, { address: ravens[0].address, seed: 'rnd:timeout00112233' });
  await R.join(B, { address: ravens[1].address, seed: 'rnd:timeout00112233' });
  R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt', 'короткие лобби+проверка одним тиком открывают охоту');
  const homeA = R.room.world.byAddr[ravens[0].address];
  const far = R.room.world.treasures.find(n => n.treasure && n.treasure.coins > 0) || R.room.world.nodes.find(n => n.type === 'protocol');
  R.handle(A, { t: 'state', x: homeA.x + 12, y: homeA.y, z: homeA.z, hp: 150, max: 150, cargo: 18, alive: true });
  R.handle(A, { t: 'unload' });
  R.handle(B, { t: 'state', x: far.x, y: far.y, z: far.z, hp: 150, max: 150, cargo: 23, alive: true });
  const mapLeft = [...R.room.treasures.values()].reduce((s, t) => s + (t.local ? 0 : t.coins), 0);
  const huntUntil = R.room.phaseUntil;
  R.tick(huntUntil);
  ok(R.room.phase === 'extract', 'ноль охоты → окно экстракта');
  R.handle(B, { t: 'loot', address: far.address });
  R.handle(B, { t: 'fire', x: far.x, y: far.y, z: far.z, dx: 1, dy: 0, dz: 0 });
  ok(last(B, 'lootDenied') && last(B, 'lootDenied').why === 'extract' && !last(A, 'fire'), 'в экстракте нельзя лутать и стрелять');
  R.handle(A, { t: 'state', x: homeA.x + 12, y: homeA.y, z: homeA.z, hp: 150, max: 150, cargo: 0, alive: true });
  const extractUntil = R.room.phaseUntil;
  R.tick(extractUntil);
  const se = last(A, 'session-end');
  ok(se && se.reason === 'timeout' && se.banked === mapLeft && se.cargoBanked === 23, `timeout: клады ◉${se && se.banked} и трюм B ◉${se && se.cargoBanked} в банк`);
  ok(se && se.payouts.some(p => p.address === ravens[0].address && p.balance === 18) && !se.payouts.some(p => p.address === ravens[1].address), 'выгруженный баланс A сохранён к выплате, баланс B пуст');
  ok(bank.status().pool === mapLeft + 23, `банк держит клады+трюм ◉${bank.status().pool}, баланс туда не попал`);
  // билет зрителя переносится: здесь A оплатил следующую через pay-next быть не может (сессия кончилась).
  // Отдельный заход: carried из pay-next предыдущего блока уже мог осесть, если адреса совпали — комнаты разные.
}

// ---- билет зрителя на следующую сессию делает его охотником лобби ----
{
  const bank = createBank({ log: quiet });
  const R = createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: { lobbyMs: 2000, verifyMs: 0, huntMs: 60000, extractMs: 1000 } });
  const A = peer(), B = peer();
  await R.join(A, { address: ravens[0].address, seed: 'rnd:nextpay00001111' });
  R.tick(R.room.phaseUntil + 1);
  await R.join(B, { address: ravens[1].address, seed: 'rnd:nextpay00001111' });
  ok(last(B, 'welcome').you.role === 'spectator', 'вход в hunt без билета этой сессии — зритель');
  R.handle(B, { t: 'pay-next', ticket: { tx: 'NEXT' } });
  R.handle(A, { t: 'state', x: 1, y: 1, z: 1, hp: 10, max: 150, cargo: 0, alive: true });
  R.handle(A, { t: 'died', cargo: 0 });
  ok(last(A, 'session-end') && last(A, 'session-end').reason === 'wipe', 'последний охотник погиб — сессия закрыта, зритель её не держит');
  const B2 = peer();
  await R.join(B2, { address: ravens[1].address, seed: 'rnd:nextpay00002222' });
  ok(last(B2, 'welcome') && last(B2, 'welcome').you.role === 'pending' && R.room.paid.has(ravens[1].address), 'оплаченный заранее билет пускает в лобби следующей сессии');
}


// ---- допуск к охоте: клиент не летает до лобби + проверки платежа (капитан MAG, 2026-10-27) ----
{
  const e1 = C.sessionEntry({ intent: 'hunter' });
  ok(e1.phase === 'lobby' && e1.role === 'pending' && !e1.local && e1.clockMs === C.LOBBY_MS, 'клиент: вход игроком — лобби, роль pending, не охота');
  const e2 = C.sessionEntry({ intent: 'spectator' });
  ok(e2.phase === 'lobby' && e2.role === 'spectator' && !e2.local, 'клиент: наблюдатель тоже ждёт в лобби');
  ok(!C.sessionEntry({ intent: 'hunter', skipLobby: true }).local, 'клиент: ?skipLobby=1 при живом сервере не изображает охоту');
  const e3 = C.sessionEntry({ intent: 'hunter', skipLobby: true, noServer: true }), e4 = C.sessionEntry({ intent: 'hunter', solo: true });
  ok(e3.local && e3.phase === 'hunt' && e3.role === 'hunter' && e4.local && e4.role === 'hunter', 'клиент: охота сразу — только ?solo=1 или ?skipLobby=1 без сервера');
  const fm = (role, phase, intent = 'hunter', x = {}) => C.flightMode({ started: true, ended: false, dead: false, role, phase, intent, ...x });
  ok(fm('pending', 'lobby') === 'pinned' && fm('pending', 'verify') === 'pinned', 'клиент: pending в лобби/проверке стоит в доке');
  ok(fm('spectator', 'lobby') === 'pinned' && fm('spectator', 'verify') === 'pinned', 'клиент: «Игрок» без подтверждённого билета в лобби/проверке тоже в доке');
  ok(fm('hunter', 'lobby') === 'pinned' && fm('pending', 'hunt') === 'pinned', 'клиент: ложная «охота» без фазы сервера и pending в hunt — не летают');
  ok(fm('spectator', 'lobby', 'spectator') === 'float' && fm('spectator', 'hunt') === 'float', 'клиент: наблюдатель и неоплативший в охоте парят ×3');
  ok(fm('hunter', 'hunt') === 'free' && fm('hunter', 'extract') === 'free', 'клиент: полёт охотника — только hunt/extract и роль hunter');
  ok(C.flightMode({ started: false, role: 'hunter', phase: 'hunt' }) === 'off', 'клиент: до входа полёта нет');
}
{
  const calls = [];
  let rid = 0;
  const tickets = {
    live: true, drops: '10000000', pool: 'rPOOL', network: 'testnet', mode: 'payment',
    lookup() { return null; }, remember() {}, admit(rec) { rec.admitted = true; calls.push(['admit', rec.address]); },
    planPayouts: rows => rows,
    refundTicket(rec, why) { calls.push(['refund', rec.address, why]); return Promise.resolve({ ok: true }); },
    payoutAll(rows) { return Promise.resolve(rows); },
    offer: async ({ kind }) => ({ uuid: 'u' + (++rid), kind }),
  };
  const T = { lobbyMs: 90000, verifyMs: 20000, huntMs: 60000, extractMs: 1000 };
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: T });
  const sd = 'rnd:gate00001111aaaa';
  const [ra, rb, rc] = C.buildWorld(structuredClone(sm), { seed: sd }).ravens;
  const A = peer(), B = peer(), V = peer();
  await R.join(A, { address: ra.address, seed: sd });
  await R.join(B, { address: rb.address, seed: sd });
  await R.join(V, { address: rc.address, seed: sd, spectate: true });
  const wa = last(A, 'welcome');
  ok(R.room.phase === 'lobby' && wa.phase === 'lobby' && wa.leftMs > 0 && wa.you.role === 'spectator' && wa.youNeedTicket, 'live: игрок без билета в лобби — не охотник, нужен билет');
  R.handle(A, { t: 'ticket-request', kind: 'ticket' });
  await new Promise(r => setTimeout(r, 10));
  ok(last(A, 'ticket-offer') && !R.room.paid.has(ra.address) && !last(A, 'ticket-ok'), 'live: SignRequest создан — это ещё НЕ оплата (paid пуст)');
  const t0 = R.room.phaseUntil;
  R.handle(A, { t: 'state', x: ra.x + 500, y: ra.y, z: ra.z, hp: 150, max: 150, cargo: 5, alive: true });
  R.handle(A, { t: 'fire', x: 0, y: 0, z: 0, dx: 1, dy: 0, dz: 0 });
  R.handle(A, { t: 'loot', address: [...R.room.treasures.keys()][0] });
  ok(!A.alive && !last(B, 'fire') && last(A, 'lootDenied').why === 'role', 'live: в лобби нет живого корабля, стрельбы и лута');
  R.tick(t0 - 1);
  ok(R.room.phase === 'lobby', 'live: до конца 90 с лобби охоты нет');
  R.tick(t0);
  ok(R.room.phase === 'verify' && last(A, 'phase').phase === 'verify' && R.room.phaseUntil === t0 + T.verifyMs, 'live: после лобби — проверка 20 с, не охота');
  const rec = { open: true, owner: A.cid, tx: 'TXA', address: ra.address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, stub: false };
  R.notePayment(rec);
  ok(R.room.paid.has(ra.address) && R.room.peers.get(ra.address).role === 'pending' && last(A, 'ticket-ok').role === 'pending', 'live: платёж, подтверждённый во время проверки, допускает (pending)');
  const okN = A.inbox.filter(m => m.t === 'ticket-ok').length;
  R.notePayment(rec);
  ok(A.inbox.filter(m => m.t === 'ticket-ok').length === okN && !calls.some(c => c[0] === 'refund'), 'live: повторный опрос того же tx — без дубля и без возврата');
  ok(B.role === 'spectator' && !R.room.paid.has(rb.address), 'live: B без оплаты остаётся зрителем в проверке');
  R.tick(t0 + T.verifyMs - 1);
  ok(R.room.phase === 'verify', 'live: до конца проверки охоты нет');
  R.tick(t0 + T.verifyMs);
  const ph = last(A, 'phase');
  const role = a => (ph.roles.find(r => r.address === a) || {}).role;
  ok(R.room.phase === 'hunt' && ph.phase === 'hunt' && role(ra.address) === 'hunter', 'live: охота стартует после лобби+проверки, оплативший — hunter');
  ok(role(B.address) === 'spectator' && role(V.address) === 'spectator' && /^guest:/.test(B.address), 'live: неоплативший к старту и наблюдатель — зрители');
  ok(rec.admitted && calls.some(c => c[0] === 'admit' && c[1] === ra.address), 'live: билет допущен (admitted) на старте');
  R.notePayment(rec);
  ok(!calls.some(c => c[0] === 'refund' && c[1] === ra.address), 'live: опрос допущенного билета после старта не шлёт ложный возврат');
  R.notePayment({ open: true, owner: B.cid, tx: 'TXB', address: rb.address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false });
  ok(calls.some(c => c[0] === 'refund' && c[1] === rb.address && c[2] === 'missed-window') && B.role === 'spectator' && last(B, 'ticket-refund'), 'live: платёж после старта — возврат, B остаётся зрителем');
  R.handle(B, { t: 'state', x: rb.x + 10, y: rb.y, z: rb.z, hp: 150, max: 150, cargo: 0, alive: true });
  ok(!B.alive, 'live: неоплативший не становится живым кораблём в охоте');
}
{
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: { lobbyMs: 1000, verifyMs: 1000, huntMs: 60000, extractMs: 1000 },
    tickets: { live: true, lookup() { return null; }, remember() {}, admit() {}, refundTicket: () => Promise.resolve({ ok: true }), offer: async () => ({ uuid: 'x' }) } });
  const sd = 'rnd:nopaid0000111122';
  const [ra] = C.buildWorld(structuredClone(sm), { seed: sd }).ravens;
  const A = peer();
  await R.join(A, { address: ra.address, seed: sd });
  R.tick(R.room.phaseUntil); R.tick(R.room.phaseUntil);
  const s0 = R.room.session;
  const V = peer();
  await R.join(V, { address: ra.address, seed: sd, spectate: true });
  R.tick(R.room.phaseUntil); R.tick(R.room.phaseUntil);
  const rc = last(A, 'session-recycle'), w2 = last(A, 'welcome');
  ok(!A.inbox.some(m => m.t === 'phase' && m.phase === 'hunt') && !A.inbox.some(m => m.t === 'session-end'), 'live: никто не оплатил к концу проверки — охоты нет и нет session-end (не выкидываем)');
  ok(rc && rc.reason === 'nopaid' && rc.prev === s0 && rc.session !== s0 && R.room.session === rc.session, 'live: nopaid → session-recycle на новую сессию');
  ok(R.room.phase === 'lobby' && R.room.peers.size === 2 && A.joined && V.joined && R.room.phaseUntil > Date.now(), 'live: снова лобби, зрители остались в секторе, таймер лобби заново');
  ok(w2 && w2.session === rc.session && w2.phase === 'lobby' && w2.youNeedTicket === true && /^guest:/.test(w2.you.address) && w2.stats && w2.stats.session === rc.session, 'live: welcome нового лобби, гость-«Игрок» снова получает предложение билета');
  ok(last(V, 'welcome').youNeedTicket === false && last(V, 'welcome').you.role === 'spectator', 'live: наблюдатель остаётся наблюдателем без билета');
  // билет на следующую, оплаченный в прошлом лобби, переходит в новое; QR старой сессии, подписанный после рециркла, принимается
  R.room.nextPaid.set(ra.address, { tx: 'TXN', address: ra.address, kind: 'next' });
  const s1 = R.room.session;
  R.tick(R.room.phaseUntil); R.tick(R.room.phaseUntil);
  ok(R.room.session !== s1 && R.room.phase === 'lobby' && R.room.paid.has(ra.address), 'live: nextPaid переносится в paid нового лобби');
  const rb = C.buildWorld(structuredClone(sm), { seed: sd }).ravens[1];
  R.notePayment({ open: true, owner: A.cid, tx: 'TXA2', address: rb.address, session: s1, kind: 'ticket', drops: '10000000', admitted: false });
  ok(!last(A, 'ticket-refund') && last(A, 'ticket-ok') && A.address === rb.address && R.room.paid.has(rb.address), 'live: подпись QR прошлого (перезапущенного) лобби принимается в новом лобби');
  R.leave(A); R.leave(V);
  ok(!R.room.world && !R.room.session, 'пустой сектор — сброс как раньше');
}

console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
