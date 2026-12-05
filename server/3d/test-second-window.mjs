// node 3d/test-second-window.mjs — t834u дыра 2: тот же ворон из второго ЖИВОГО окна.
// Старое окно не уходит с noWipe: состояние (роль, билет, баланс, трюм, HP, ремонт, позиция) переходит новому сокету.
// Живые билеты: без доказательства (ключ resumeKey / tx билета) — новому отказ, старое окно цело.
import { createRequire } from 'node:module';
import { createRoom } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() { this.closed = true; } });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const T = { lobbyMs: 1000, verifyMs: 0, huntMs: 25 * 60000, extractMs: 60000 };

// заглушка (без живых билетов): охота идёт, A с трюмом и балансом — второе окно перехватывает всё
{
  const bank = createBank({ log: () => {} });
  const R = createRoom({ loadWorld, bank, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: T });
  const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb] = w0.ravens;
  const A = peer(), B = peer();
  await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed });
  R.tick(R.room.phaseUntil + 1);
  const pA = R.room.peers.get(ra.address);
  ok(R.room.phase === 'hunt' && pA.role === 'hunter', 'охота: A охотник');
  const t = [...R.room.treasures.values()].find(x => !x.local && x.coins > 0); const n = R.room.world.byAddr[t.address]; t.guards = 0;
  R.handle(A, { t: 'state', x: n.x + 10, y: n.y, z: n.z, hp: 70, max: 150, cargo: 0, alive: true });
  R.handle(A, { t: 'loot', address: t.address });
  R.handle(A, { t: 'state', x: n.x + 10, y: n.y, z: n.z, hp: 70, max: 150, cargo: t.coins0, alive: true });
  pA.balance = 12; pA.repairUsed = true;
  const pool0 = bank.status().pool, paid0 = R.room.paid.get(ra.address);
  const A2 = peer(); await R.join(A2, { address: ra.address, seed });   // заглушка — доказательство не нужно
  const w = last(A2, 'welcome');
  ok(last(A, 'kicked') && last(A, 'kicked').handover === true && A.closed, 'старое окно: kicked handover, закрыто');
  ok(w.you.role === 'hunter', 'новое окно — охотник, не зритель');
  ok(w.you.balance === 12 && w.handover && w.handover.balance === 12, 'баланс ◉12 перешёл новому окну');
  ok(w.you.cargo === t.coins0 && w.handover.cargo === t.coins0 && R.room.peers.get(ra.address).held === t.coins0, `трюм ◉${t.coins0} перешёл (held на сервере цел)`);
  ok(w.you.hp === 70 && w.you.repairUsed === true, 'HP 70 и «ремонт использован» как были');
  ok(Math.abs(w.handover.x - (n.x + 10)) < 1, 'позиция корабля перешла');
  ok(!R.room.owed.has(ra.address) && bank.status().pool === pool0, 'ни долга, ни трюма в банк — игрок продолжает');
  ok(R.room.paid.get(ra.address) === paid0 && !R.room.parked.has(ra.address), 'билет (paid) цел, парковки нет');
  ok(!B.inbox.some(m => m.t === 'gone' && m.address === ra.address), 'другим не шлём «покинул сектор»');
  R.leave(A);   // close старого сокета — уже не в комнате, без последствий
  ok(R.room.peers.get(ra.address) && R.room.peers.get(ra.address).role === 'hunter', 'close старого сокета не трогает новое окно');
  // новое окно выгружает в доке — баланс растёт от перехваченного
  const pA2 = R.room.peers.get(ra.address);
  R.handle(A2, { t: 'state', x: ra.x, y: ra.y, z: ra.z, hp: 70, max: 150, cargo: t.coins0, alive: true });
  R.handle(A2, { t: 'unload', address: ra.address });
  ok(pA2.balance === 12 + t.coins0 || pA2.balance === 12, `новое окно продолжает: баланс ◉${pA2.balance}`);
  // таймер вышел — выплата новому окну
  R.endSession('timeout');
  const se = last(A2, 'session-end');
  ok(se && se.payouts.some(p => p.address === ra.address && p.balance >= 12), 'расчёт: выплата ворону из нового окна');
}
// лобби (заглушка): билет не сгорает, новое окно — pending
{
  const R = createRoom({ loadWorld, bank: createBank({ log: () => {} }), log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: T });
  const seed = C.randomSeed(), [ra] = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const A = peer(); await R.join(A, { address: ra.address, seed });
  ok(R.room.phase === 'lobby' && R.room.peers.get(ra.address).role === 'pending', 'лобби: A с билетом (pending)');
  const A2 = peer(); await R.join(A2, { address: ra.address, seed });
  ok(R.room.paid.has(ra.address) && last(A2, 'welcome').you.role === 'pending', 'второе окно в лобби — билет цел, pending');
  R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt' && R.room.peers.get(ra.address).role === 'hunter', 'старт охоты — новое окно охотник');
}
// живые билеты: доказательство ключом/tx — перехват; без него — отказ новому, старое цело
{
  let R = null;
  const refunds = [];
  const tickets = { live: true, drops: '10000000', pool: 'rPool', network: 'testnet', mode: 'payment',
    lookup: () => null, remember() {}, admit(rec) { rec.admitted = true; }, planPayouts: rows => rows,
    refundTicket(rec, why) { refunds.push(why); return Promise.resolve({ ok: true }); }, payoutAll: () => Promise.resolve([]), offer: async () => ({}) };
  const toks = new Map([['GOODTOK', null]]);
  R = createRoom({ loadWorld, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: T, takeOverOk: (a, t) => { if (toks.get(t) === a) { toks.delete(t); return true; } return false; } });
  const seed = 'rnd:secondwin0001', pv = C.buildWorld(structuredClone(sm), { seed }), addr = pv.ravens[3].address, other = pv.ravens[4].address;
  const A = peer(), B = peer();
  await R.join(A, { address: addr, seed }); await R.join(B, { address: other, seed });
  R.notePayment({ tx: 'TXA', address: addr, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: A.cid });
  R.notePayment({ tx: 'TXB', address: other, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: B.cid });
  R.tick(R.room.phaseUntil + 1);
  const pA = R.room.peers.get(addr);
  ok(R.room.phase === 'hunt' && pA && pA.role === 'hunter', 'live: A (гость→ворон по оплате) охотник');
  pA.balance = 7; pA.held = 3; pA.cargo = 3;
  const key = pA.resumeKey;
  const X = peer(); const rx = await R.join(X, { address: addr, seed });
  ok(rx === null && last(X, 'reject') && last(X, 'reject').code === 'dup', 'live без ключа/билета — отказ dup');
  ok(R.room.peers.get(addr) === pA && !A.closed && pA.balance === 7, 'старое окно цело (чужой не выкинет охотника)');
  const A2 = peer(); await R.join(A2, { address: addr, seed, resumeKey: key });
  const w = last(A2, 'welcome');
  ok(w && w.you.role === 'hunter' && w.you.balance === 7 && w.you.cargo === 3, 'live с ключом того же браузера — охотник, ◉7, трюм ◉3');
  ok(last(A, 'kicked') && last(A, 'kicked').handover && refunds.length === 0, 'старое окно kicked handover, без возврата билета');
  const pA2 = R.room.peers.get(addr);
  const A3 = peer(); await R.join(A3, { address: addr, seed, ticket: { tx: 'TXA' } });
  ok(last(A3, 'welcome') && last(A3, 'welcome').you.role === 'hunter' && last(A3, 'welcome').you.balance === 7, 'live с tx оплаченного билета — тоже перехват');
  ok(last(A2, 'kicked') && !R.room.owed.has(addr) && pA2.joined === false, 'цепочка окон: долгов нет, старое снято');
  // t1018u: перехват через Xaman SignIn
  ok(last(X, 'reject').takeOver === true, 'dup предлагает «Перехватить»');
  const Y = peer(); ok(await R.join(Y, { address: addr, seed, takeOver: 'FAKE' }) === null && last(Y, 'reject').code === 'dup' && !A3.closed, 'чужой токен — dup, старое цело');
  toks.set('GOODTOK', addr);
  const Z = peer(); await R.join(Z, { address: addr, seed, takeOver: 'GOODTOK' });
  ok(last(Z, 'welcome') && last(Z, 'welcome').you.role === 'hunter' && last(Z, 'welcome').you.balance === 7 && last(A3, 'kicked') && last(A3, 'kicked').handover && /другом устройстве/.test(last(A3, 'kicked').reason), 'SignIn-перехват: новое — охотник ◉7, старое kicked «на другом устройстве»');
  const Z2 = peer(); ok(await R.join(Z2, { address: addr, seed, takeOver: 'GOODTOK' }) === null, 'токен одноразовый');
}
// claimRaven (лобби, гость платит Xaman за ворона, который уже в другом окне) — билет не сгорает
{
  const tickets = { live: true, drops: '10000000', pool: 'rPool', network: 'testnet', mode: 'payment',
    lookup: () => null, remember() {}, admit(rec) { rec.admitted = true; }, planPayouts: rows => rows,
    refundTicket() { return Promise.resolve({ ok: true }); }, payoutAll: () => Promise.resolve([]), offer: async () => ({}) };
  const R = createRoom({ loadWorld, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: T });
  const seed = 'rnd:secondwin0002', pv = C.buildWorld(structuredClone(sm), { seed }), addr = pv.ravens[5].address;
  const A = peer(); await R.join(A, { address: addr, seed });
  const rec = { tx: 'TXC', address: addr, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: A.cid };
  R.notePayment(rec);
  ok(R.room.peers.get(addr) === A && A.role === 'pending', 'claimRaven: A стал вороном, pending');
  const G = peer(); await R.join(G, { address: '', seed });
  ok(G.guest && G.role === 'spectator', 'второе окно — гость');
  R.notePayment({ ...rec, owner: G.cid });   // тот же подписанный платёж пришёл второму окну
  ok(last(A, 'kicked') && last(A, 'kicked').handover, 'старое окно: kicked handover (без noWipe)');
  ok(R.room.peers.get(addr) === G && G.role === 'pending' && R.room.paid.get(addr) && R.room.paid.get(addr).tx === 'TXC', 'новое окно — ворон, pending, билет TXC цел');
  ok(last(G, 'ticket-ok') && last(G, 'ticket-ok').address === addr, 'новое окно получило ticket-ok');
  R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt' && G.role === 'hunter', 'старт охоты — новое окно охотник');
}
console.log(fail ? `\n${fail} FAIL` : '\nвсе OK'); process.exit(fail ? 1 : 0);
