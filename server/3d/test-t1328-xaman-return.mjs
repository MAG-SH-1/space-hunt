// node 3d/test-t1328-xaman-return.mjs — t1328u: игрок оплачивает билет в Xaman (планшет/телефон), WS рвётся, пока он в кошельке.
// 1) обрыв гостя до оплаты → оплата приходит без него → лобби ждёт возврата (PAYER_RETURN_MS), вернулся — pending → hunter
// 2) обрыв оплатившего в лобби — место и билет целы (без возврата); явный выход (cancel) — как раньше: место снято + возврат
// 3) вернулся после старта охоты — ОХОТНИК (не зритель), полный корпус у своего дока; явный зритель — зритель; без оплаты — зритель
// 4) парковка/возврат по resumeKey без изменений; погибший — отказ как раньше; заглушка (не live) — уход из лобби снимает место как раньше
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRoom, PAYER_RETURN_MS, PAYER_BACK_LOBBY_MS, RESUME_GRACE_MS, RECONNECT_GRACE_MS } from '../hunt-room.mjs';
import { createTicketSeats } from '../xahau/ticket-seats.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0, pass = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); c ? pass++ : fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close(code) { this.closed = code || true; } });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const T = { lobbyMs: 30000, verifyMs: 20000, huntMs: 25 * 60000, extractMs: 60000 };
const quiet = () => {};
let txn = 0;

// live room; withSeats=true — production-like seat journal (.data/ticket-seats.json semantics), else legacy live desk
function liveRoom({ withSeats = true } = {}) {
  const calls = [], logs = [];
  const seats = withSeats ? createTicketSeats({ file: join(mkdtempSync(join(tmpdir(), 't1328-')), 'seats.json') }) : null;
  const byTx = new Map();
  let R;
  const tickets = {
    live: true, drops: '10000000', pool: 'rPoolXXXXXXXXXXXXXXXXXXXXXXXXXXXX', network: 'testnet', mode: 'payment', seats,
    lookup: tx => byTx.get(tx) || null, remember() {}, stageReceipt() {}, acceptReceipt() {},
    admit(rec) { rec.admitted = true; calls.push(['admit', rec.address]); },
    queueRefund(rec, why) { calls.push(['refund', rec.address, why]); if (seats) seats.release(rec.tx, why); return { queued: false, refundStatus: 'queued' }; },
    refundTicket(rec, why) { if (!seats) calls.push(['refund', rec.address, why]); return Promise.resolve({ ok: true }); },
    planPayouts: rows => rows, payoutAll: rows => Promise.resolve(rows),
    offer: async ({ kind }) => ({ uuid: 'u-' + kind, web: 'w', qr: 'q', deeplink: 'xumm://x', kind }),
  };
  if (!seats) delete tickets.queueRefund;
  R = createRoom({ loadWorld, log: m => logs.push(m), send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: T });
  const pay = (address, owner) => {
    const rec = { tx: 'TX' + (++txn).toString(16).toUpperCase().padStart(8, '0'), address, payer: address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false, open: true, owner: owner ? owner.cid : 999999, uuid: 'u-ticket', validatedTicket: true, seatRound: seats ? seats.view().round : undefined };
    byTx.set(rec.tx, rec); R.notePayment(rec); return rec;
  };
  return { R, calls, logs, seats, pay };
}
const ravens = seed => C.buildWorld(structuredClone(sm), { seed }).ravens.map(r => r.address);

for (const withSeats of [true, false]) {
  const tag = withSeats ? '[seats] ' : '[legacy] ';

  // ---------- 1) incident t1326: guest drops before payment, payment lands, payer returns during the wait ----------
  {
    const { R, calls, seats, pay } = liveRoom({ withSeats });
    const seed = C.randomSeed(), [a] = ravens(seed);
    const G = peer(); await R.join(G, { address: a, seed });
    ok(/^guest:/.test(G.address) && G.role === 'spectator' && R.room.phase === 'idle', tag + 'вход до оплаты — гость-зритель, idle');
    R.handle(G, { t: 'leave' });   // beforeunload/deep link or WS close
    ok(G.closed === 4005, tag + 'leave-сообщение закрывает сокет (живая вкладка переподключится)');
    const t0 = Date.now();
    const rec = pay(a, G);
    ok(R.room.phase === 'lobby' && R.room.paid.has(a) && R.room.peers.size === 0, tag + 'оплата без игрока: лобби, место за ним, онлайн 0');
    const lobbyEnd = R.room.phaseUntil;
    R.tick(lobbyEnd + 1);
    ok(R.room.phase === 'lobby' && R.room.phaseUntil > lobbyEnd + 1, tag + 'лобби кончилось — НЕ проверка: ждём оплатившего');
    ok(R.room.phaseUntil <= t0 + PAYER_RETURN_MS - T.verifyMs + 50 && R.room.phaseUntil >= t0 + PAYER_RETURN_MS - T.verifyMs - 1000, tag + `лобби продлено до ~${PAYER_RETURN_MS / 1000}с от оплаты минус проверка`);
    const back = t0 + 100000;   // вернулся через 100 с из Xaman
    const A = peer(); await R.join(A, { address: a, seed });
    const w = last(A, 'welcome');
    ok(w.you.role === 'pending' && w.youNeedTicket === false && R.room.peers.get(a) === A, tag + 'вернулся во время ожидания — pending (оплаченный охотник), билет не просят');
    if (withSeats) ok(R.room.phase === 'lobby' && R.room.phaseUntil <= Date.now() + PAYER_BACK_LOBBY_MS + 50, tag + `вернулся — лобби ещё ≤${PAYER_BACK_LOBBY_MS / 1000}с, потом обычная проверка`);
    else ok(R.room.phase === 'lobby' && R.room.phaseUntil <= Date.now() + T.lobbyMs + 50 && R.room.paid.has(a), tag + 'без журнала мест пустой сектор пересобран (как раньше) — место сохранено, обычное лобби');
    R.tick(R.room.phaseUntil + 1); ok(R.room.phase === 'verify', tag + 'затем проверка допуска');
    R.tick(R.room.phaseUntil + 1);
    ok(R.room.phase === 'hunt' && A.role === 'hunter' && A.alive === true, tag + 'старт охоты — он охотник');
    ok(!calls.some(c => c[0] === 'refund'), tag + 'никаких возвратов');
    if (seats) ok(seats.lookup(rec.tx).status === 'consumed', tag + 'место в журнале мест — consumed на старте');
    void back;
  }

  // ---------- 2) paid player drops during lobby (Xaman switch after acceptance) ----------
  {
    const { R, calls, seats, pay } = liveRoom({ withSeats });
    const seed = C.randomSeed(), [a, b] = ravens(seed);
    const G = peer(); await R.join(G, { address: a, seed });
    const rec = pay(a, G);
    ok(G.address === a && G.role === 'pending' && last(G, 'ticket-ok'), tag + 'оплата при живом сокете — ticket-ok, pending');
    R.leave(G);   // ws close
    ok(R.room.paid.get(a) === rec && R.room.phase === 'lobby' && !!R.room.world, tag + 'обрыв в лобби — место и лобби целы');
    ok(!calls.some(c => c[0] === 'refund'), tag + 'обрыв в лобби — без возврата (билет не сгорает, игрок может вернуться)');
    if (seats) ok(seats.lookup(rec.tx).status === 'accepted', tag + 'журнал мест: accepted (не release)');
    const G2 = peer(); await R.join(G2, { address: a, seed });
    ok(last(G2, 'welcome').you.role === 'pending', tag + 'вернулся — снова pending');
    // explicit cancel keeps the old policy
    R.handle(G2, { t: 'leave', cancel: true });
    ok(!R.room.paid.has(a) && calls.some(c => c[0] === 'refund' && c[1] === a && c[2] === 'left-before-start'), tag + 'явный выход (cancel) — место снято, возврат left-before-start как раньше');
    if (seats) ok(seats.lookup(rec.tx).status === 'refund-required', tag + 'журнал мест: refund-required после явного выхода');
    // drop of a paid player in verify, other player present
    const { R: R2, calls: c2, pay: pay2 } = liveRoom({ withSeats });
    const s2 = C.randomSeed(), [x, y] = ravens(s2);
    const X = peer(), Y = peer(); await R2.join(X, { address: x, seed: s2 }); await R2.join(Y, { address: y, seed: s2 });
    pay2(x, X); pay2(y, Y);
    R2.tick(R2.room.phaseUntil + 1); ok(R2.room.phase === 'verify', tag + 'два оплативших: проверка');
    R2.leave(X);
    ok(R2.room.paid.has(x) && R2.room.phase === 'verify' && !c2.some(c => c[0] === 'refund'), tag + 'обрыв в проверке — место цело, без возврата');
    R2.tick(R2.room.phaseUntil + 1);
    ok(R2.room.phase === 'verify', tag + 'проверка ждёт оборвавшегося оплатившего (в пределах окна от оплаты)');
    R2.tick(Date.now() + PAYER_RETURN_MS + 1);
    ok(R2.room.phase === 'hunt' && Y.role === 'hunter', tag + 'окно ожидания кончилось — охота стартует без него (сектор не висит)');
    const X2 = peer(); await R2.join(X2, { address: x, seed: s2 });
    ok(last(X2, 'welcome').you.role === 'hunter', tag + 'оборвавшийся в проверке вернулся в охоту — охотник');
    void b;
  }

  // ---------- 3) payer never returns in time → hunt starts; returns after start → hunter, not spectator ----------
  {
    const { R, calls, pay } = liveRoom({ withSeats });
    const seed = C.randomSeed(), [a, s, u] = ravens(seed);
    const G = peer(); await R.join(G, { address: a, seed }); R.leave(G);
    const t0 = Date.now(); pay(a, G);
    R.tick(R.room.phaseUntil + 1); ok(R.room.phase === 'lobby', tag + 'ждём оплатившего');
    R.tick(R.room.phaseUntil + 1); ok(R.room.phase === 'verify', tag + 'окно почти истекло — обычная проверка');
    R.tick(R.room.phaseUntil + 1);
    ok(R.room.phase === 'hunt' && R.room.huntStartedAt >= t0 + PAYER_RETURN_MS - 1000, tag + `охота стартовала не раньше ~${PAYER_RETURN_MS / 1000}с от оплаты`);
    ok(R.room.paid.get(a).admitted === true, tag + 'билет допущен в охоту (как раньше)');
    // a spectator comes and goes — absent payer keeps the sector (RESUME_GRACE_MS)
    const S = peer(); await R.join(S, { address: s, seed, spectate: true }); R.leave(S);
    ok(!!R.room.world && R.room.phase === 'hunt', tag + 'зритель ушёл — сектор держим для не вошедшего оплатившего');
    // unpaid mid-hunt join → spectator
    const U = peer(); await R.join(U, { address: u, seed });
    ok(last(U, 'welcome').you.role === 'spectator', tag + 'без оплаты в идущую охоту — зритель (как раньше)');
    // explicit spectate by the payer → spectator
    const AS = peer(); await R.join(AS, { address: a, seed, spectate: true });
    ok(last(AS, 'welcome').you.role === 'spectator', tag + 'оплативший, но явно «смотреть» — зритель');
    R.leave(AS);
    // payer returns without resumeKey → hunter
    const A = peer(); await R.join(A, { address: a, seed });
    const w = last(A, 'welcome'), home = R.room.world.byAddr[a];
    ok(w.you.role === 'hunter' && w.youNeedTicket === false, tag + 'вернулся после старта БЕЗ resumeKey — ОХОТНИК, билет не просят');
    ok(A.alive === true && A.hp === A.max && A.hp > 0 && !A.sessionDead, tag + 'жив, полный корпус');
    ok(Math.hypot(A.x - home.x, A.y - home.y, A.z - home.z) < 400, tag + 'появился у своего дока (как на старте)');
    ok(!calls.some(c => c[0] === 'refund'), tag + 'возвратов нет');
    // now he drops mid-hunt → normal parking with the NEW key (unchanged t833u path)
    const key = w.resumeKey; R.leave(A);
    R.tick(Date.now() + RECONNECT_GRACE_MS + 1);   // t1331u H6: короткий обрыв сначала ждёт переподключения, затем правило t833u
    ok(R.room.parked.has(a), tag + 'обрыв уже в охоте — после срока переподключения обычная парковка');
    const A2 = peer(); await R.join(A2, { address: a, seed });
    ok(last(A2, 'welcome').you.role === 'spectator', tag + 'припаркованный без ключа — зритель (t833u без изменений)');
    R.leave(A2);
    const A3 = peer(); await R.join(A3, { address: a, seed, resumeKey: key });
    ok(last(A3, 'welcome').you.role === 'hunter' && last(A3, 'welcome').resumed, tag + 'с ключом — возврат охотником (t833u без изменений)');
  }

  // ---------- 4) latePaid hold expires → deferred wipe; dead stays rejected ----------
  {
    const { R, pay } = liveRoom({ withSeats });
    const seed = C.randomSeed(), [a, b] = ravens(seed);
    const B = peer(); await R.join(B, { address: b, seed }); pay(b, B);
    const G = peer(); await R.join(G, { address: a, seed }); pay(a, G); R.leave(G);
    for (let i = 0; i < 4 && R.room.phase !== 'hunt'; i++) R.tick(R.room.phaseUntil + 1);
    ok(R.room.phase === 'hunt' && B.role === 'hunter', tag + 'B охотник, A не вернулся');
    R.room.dead.add(b); B.sessionDead = true; B.role = 'spectator'; B.alive = false;   // B погиб (markDead effects)
    R.tick(R.room.huntStartedAt + 1000);
    ok(R.room.phase === 'hunt' && !!R.room.world, tag + 'пока A в окне ожидания — сессия не закрыта');
    R.tick(R.room.huntStartedAt + RESUME_GRACE_MS + 1000);
    ok(R.room.phase === 'hunt' && !!R.room.world && !last(B, 'session-end'), tag + 't1331u H2: A (оплатил, допущен, не вошёл) может войти до конца охоты — зритель/гибель B не закрывают сектор через 60 с');
  }
}

// ---------- 5) stub (not live) — leave in lobby still drops the seat (unchanged) ----------
{
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: T });
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const A = peer(), B = peer(); await R.join(A, { address: a, seed }); await R.join(B, { address: b, seed });
  ok(R.room.phase === 'lobby' && R.room.paid.has(a), 'заглушка: в лобби с билетом-заглушкой');
  R.leave(A);
  ok(!R.room.paid.has(a), 'заглушка: уход из лобби снимает место (без изменений)');
  R.tick(R.room.phaseUntil + 1); R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt', 'заглушка: охота без ожидания (нет живой оплаты)');
  const A2 = peer(); await R.join(A2, { address: a, seed });
  ok(last(A2, 'welcome').you.role === 'spectator', 'заглушка: вход в идущую охоту без места — зритель (без изменений)');
}

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
