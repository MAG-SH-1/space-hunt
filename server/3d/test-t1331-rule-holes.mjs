// node 3d/test-t1331-rule-holes.mjs — t1331u: шесть дыр в правилах охоты после аудита t1330 (капитан «Делай»).
// H1 перезагрузка / повторное открытие после старта — оплативший входит охотником (info() говорит только про своё место)
// H2 зритель / wipe не укорачивают окно не вошедшего оплатившего: ждём до конца охоты/экстракта
// H3 билет на следующую / перенесённый — то же ожидание PAYER_RETURN_MS, держатель входит охотником (не зрителем)
// H4 лобби после idle сменило session — ticket-ok не теряется (клиент берёт session из phase/clock этого сокета)
// H5 срок ожидания оплатившего переживает рестарт (журнал мест, waitUntil), балансы не трогаем
// H6 короткий обрыв посреди охоты — RECONNECT_GRACE_MS: трюм, позиция, HP целы; потом правило t833u; явный выход — сразу
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as HR from '../hunt-room.mjs';
const { createRoom, PAYER_RETURN_MS, PAYER_BACK_LOBBY_MS, RESUME_GRACE_MS } = HR, RECONNECT_GRACE_MS = HR.RECONNECT_GRACE_MS ?? 20000;
import { createTicketSeats } from '../xahau/ticket-seats.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
const HERE = dirname(fileURLToPath(import.meta.url));
let fail = 0, pass = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); c ? pass++ : fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = (ver) => ({ inbox: [], _verAddr: ver || null, close(code) { this.closed = code || true; } });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const T = { lobbyMs: 30000, verifyMs: 20000, huntMs: 25 * 60000, extractMs: 60000 };
let txn = 0;
const SID = a => 'sid-' + a;

function liveRoom({ file = null, withSeats = true, grace } = {}) {
  const calls = [], logs = [];
  const seatFile = file || join(mkdtempSync(join(tmpdir(), 't1331-')), 'seats.json');
  const seats = withSeats ? createTicketSeats({ file: seatFile }) : null;
  const byTx = new Map();
  let deposited = 0;
  const bank = { deposit(c) { deposited += c; calls.push(['bank', c]); return c; }, status: () => ({ deposited }), carry: () => 0, takeForSession: () => 0, hold() {}, released() {}, ledger: () => ({}), drop() {} };
  const tickets = {
    live: true, drops: '10000000', pool: 'rPoolXXXXXXXXXXXXXXXXXXXXXXXXXXXX', network: 'testnet', mode: 'payment', seats,
    lookup: tx => byTx.get(tx) || null, remember() {}, stageReceipt() {}, acceptReceipt() {},
    admit(rec) { rec.admitted = true; calls.push(['admit', rec.address]); },
    queueRefund(rec, why) { calls.push(['refund', rec.address, why]); if (seats) seats.release(rec.tx, why); return { queued: false, refundStatus: 'queued' }; },
    refundTicket(rec, why) { if (!seats) calls.push(['refund', rec.address, why]); return Promise.resolve({ ok: true }); },
    planPayouts: rows => rows, payoutAll: rows => { calls.push(['payout', rows]); return Promise.resolve(rows); },
    offer: async ({ kind }) => ({ uuid: 'u-' + kind, web: 'w', qr: 'q', deeplink: 'xumm://x', kind }),
  };
  if (!seats) delete tickets.queueRefund;
  const R = createRoom({ loadWorld, log: m => logs.push(m), send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, bank, timings: T,
    authLive: (a, sid) => sid === SID(a), ...(grace != null ? { reconnectGraceMs: grace } : {}) });
  const pay = (address, owner, kind = 'ticket') => {
    const rec = { tx: 'TX' + (++txn).toString(16).toUpperCase().padStart(8, '0'), address, payer: address, session: R.room.session, kind, drops: '10000000', admitted: false, open: true, owner: owner ? owner.cid : 999999, uuid: 'u-' + kind, validatedTicket: true, seatRound: seats ? seats.view(kind === 'next' ? 'next' : 'ticket').round : undefined };
    byTx.set(rec.tx, rec); R.notePayment(rec); return rec;
  };
  return { R, calls, logs, seats, seatFile, pay, byTx, deposited: () => deposited };
}
const ravens = seed => C.buildWorld(structuredClone(sm), { seed }).ravens.map(r => r.address);
const joinAs = async (R, a, seed, extra = {}) => { const p = peer(a); await R.join(p, { address: a, authAddress: a, sid: SID(a), seed, ...extra }); return p; };
const toHunt = R => { for (let i = 0; i < 6 && R.room.phase !== 'hunt'; i++) R.tick(R.room.phaseUntil + 1); };

// ================= H1: reload / reopen after the start → hunter =================
for (const withSeats of [true, false]) {
  const tag = (withSeats ? '[seats] ' : '[legacy] ') + 'H1 ';
  const { R, calls, pay } = liveRoom({ withSeats });
  const seed = C.randomSeed(), [a, b, u] = ravens(seed);
  const G = await joinAs(R, a, seed); pay(a, G); R.leave(G);   // paid, went to Xaman, tab died
  toHunt(R);
  ok(R.room.phase === 'hunt' && R.room.paid.get(a).admitted, tag + 'охота стартовала без оплатившего, билет допущен');
  const iMine = R.info({ address: a, sid: SID(a) });
  ok(iMine.paidHunter === true, tag + 'info() по своей живой сессии: paidHunter=true (клиент идёт путём охотника, не «смотреть»)');
  ok(R.info({ address: a, sid: 'wrong' }).paidHunter === undefined, tag + 'чужой/старый sid — ничего про место не говорим');
  ok(R.info({}).paidHunter === undefined && R.info({ address: a }).paidHunter === undefined, tag + 'без sid — поле отсутствует (чужие места не раскрываем)');
  ok(R.info({ address: u, sid: SID(u) }).paidHunter === false, tag + 'неоплативший со своей сессией — paidHunter=false');
  ok(!JSON.stringify(R.info({ address: u, sid: SID(u) })).includes(a) && !JSON.stringify(R.info({})).includes(a), tag + 'ответ другому игроку / без входа не содержит адрес оплатившего');
  const S = await joinAs(R, a, seed, { spectate: true });
  ok(last(S, 'welcome').you.role === 'spectator', tag + 'явный «смотреть» — зритель (без изменений)');
  R.leave(S);
  const U = await joinAs(R, u, seed);
  ok(last(U, 'welcome').you.role === 'spectator', tag + 'без оплаты в идущую охоту — зритель (без изменений)');
  const A = await joinAs(R, a, seed, { resumeKey: 'stale-key-from-old-session' });   // reload: localStorage still has an old key
  const w = last(A, 'welcome');
  ok(w.you.role === 'hunter' && w.youNeedTicket === false && A.alive, tag + 'перезагрузка/новое открытие (путь охотника, старый ключ) — ОХОТНИК, билет не просят (окно билета закрыто, t1318)');
  ok(R.info({ address: a, sid: SID(a) }).paidHunter === false, tag + 'уже в секторе — paidHunter=false (второе окно идёт обычным путём перехвата)');
  ok(!calls.some(c => c[0] === 'refund'), tag + 'возвратов нет');
  // parked resumeKey path unchanged
  const key = w.resumeKey; R.leave(A, false, false, { cancel: true });   // explicit menu exit mid-hunt — immediate t833u park
  ok(R.room.parked.has(a) && R.info({ resume: key }).resumable === true && R.info({ address: a, sid: SID(a) }).paidHunter === false, tag + 'припаркованный — resumable по ключу (t833u), paidHunter=false');
  void b;
}
// client wiring (static: the browser part has no unit harness)
{
  const js = readFileSync(join(HERE, 'main.js'), 'utf8');
  ok(/ck\.resumable \|\| ck\.paidHunter/.test(js), 'H1 клиент: precheckHunt берёт путь охотника при paidHunter');
  ok(/'x-hunt-sid': sid/.test(js) && /address=' \+ encodeURIComponent\(a\)/.test(js), 'H1 клиент: /api/hunt-room с адресом и x-hunt-sid (sid не в URL)');
  ok(/hunt\.info\(\{ resume: [^\n]*sid: String\(req\.headers\['x-hunt-sid'\]/.test(readFileSync(join(HERE, '..', 'serve.mjs'), 'utf8')), 'H1 serve.mjs: info получает address + sid из заголовка');
}

// ================= H2: spectator / wipe do not shorten the absent payer's window =================
{
  const tag = 'H2 ';
  const { R, pay } = liveRoom();
  const seed = C.randomSeed(), [a, s] = ravens(seed);
  const G = await joinAs(R, a, seed); pay(a, G); R.leave(G);
  const Sp = await joinAs(R, s, seed, { spectate: true });
  toHunt(R);
  const t0 = R.room.huntStartedAt;
  ok(R.room.phase === 'hunt' && R.room.peers.size === 1, tag + 'старт: оплативший отсутствует, в секторе только зритель');
  R.tick(t0 + RESUME_GRACE_MS + 1000);
  ok(R.room.phase === 'hunt' && !!R.room.world && !last(Sp, 'session-end'), tag + '+61 с со зрителем — сессия НЕ закрыта (было: wipe через 60 с)');
  R.tick(t0 + 20 * 60000);
  ok(R.room.phase === 'hunt', tag + '+20 мин — всё ещё охота (то же окно, что без зрителей)');
  R.leave(Sp);
  ok(!!R.room.world && R.room.phase === 'hunt', tag + 'зритель ушёл — сектор держим');
  const A = await joinAs(R, a, seed);
  ok(last(A, 'welcome').you.role === 'hunter', tag + 'оплативший вернулся на 20-й минуте — охотник');
  R.tick(R.room.phaseUntil + 1); ok(R.room.phase === 'extract', tag + 'таймер охоты → экстракт как обычно');
  R.tick(R.room.phaseUntil + 1); ok(R.room.phase == null && last(A, 'session-end')?.reason === 'timeout', tag + 'конец по таймеру');
}
{
  const tag = 'H2 ';
  const { R, pay, calls } = liveRoom();
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const B = await joinAs(R, b, seed); pay(b, B);
  const G = await joinAs(R, a, seed); pay(a, G); R.leave(G);
  toHunt(R);
  R.room.dead.add(b); B.sessionDead = true; B.role = 'spectator'; B.alive = false;
  R.tick(R.room.huntStartedAt + RESUME_GRACE_MS + 5000);
  ok(R.room.phase === 'hunt', tag + 'живой охотник погиб, оплативший A не входил — wipe не через 60 с');
  ok(!calls.some(c => c[0] === 'refund'), tag + 'допущенный билет не возвращаем, чтобы закончить пустую охоту');
  const A = await joinAs(R, a, seed);
  ok(last(A, 'welcome').you.role === 'hunter', tag + 'A вошёл позже — охотник');
}
{
  const tag = 'H2 ';   // no eligible payer left → old wipe rule
  const { R, pay } = liveRoom();
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const A = await joinAs(R, a, seed); pay(a, A); const B = await joinAs(R, b, seed); pay(b, B);
  toHunt(R);
  R.room.dead.add(b); B.sessionDead = true; B.role = 'spectator'; B.alive = false;
  R.room.dead.add(a); A.sessionDead = true; A.role = 'spectator'; A.alive = false;
  R.tick(R.room.huntStartedAt + 1000);
  // markDead path calls checkWipe; emulate with a tick-driven leave of a spectator
  R.leave(B);
  ok(R.room.phase == null && last(A, 'session-end')?.reason === 'wipe', tag + 'нет ни живых, ни ждущих оплативших — wipe как раньше');
}
{
  const tag = 'H2 ';   // parked hunter (t833u) with nobody else → empty sector after RESUME_GRACE_MS, unchanged
  const { R, pay } = liveRoom({ grace: 0 });
  const seed = C.randomSeed(), [a] = ravens(seed);
  const A = await joinAs(R, a, seed); pay(a, A); toHunt(R);
  R.leave(A);
  ok(R.room.parked.has(a) && !!R.room.world, tag + 'единственный охотник оборвался — паркуем, ждём 60 с (t833u)');
  R.tick(Date.now() + RESUME_GRACE_MS + 1000);
  ok(!R.room.world, tag + 'срок t833u истёк, ждать некого — сектор пуст, сброс (без изменений)');
}

// ================= H3: next ticket / carried seat =================
{
  const tag = 'H3 ';
  const { R, pay, seats, calls } = liveRoom();
  const seed = C.randomSeed(), [x, h, st] = ravens(seed);
  const X = await joinAs(R, x, seed); pay(x, X); toHunt(R);
  const H = await joinAs(R, h, seed, { spectate: true });
  const nrec = pay(h, H, 'next');
  ok(R.room.nextPaid.has(h) && last(H, 'pay-next-ok'), tag + 'зритель купил билет на следующую');
  R.tick(R.room.phaseUntil + 1); R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase == null && last(H, 'session-end'), tag + 'охота кончилась, держатель на экране итогов (сокет закрыт)');
  const t0 = Date.now();
  const Sx = await joinAs(R, st, seed);   // a stranger opens the game → lobby with the carried seat
  ok(R.room.phase === 'lobby' && R.room.paid.has(h) && !R.room.peers.has(h), tag + 'чужой открыл игру: лобби с перенесённым местом, держателя нет');
  const j = seats.lookup(nrec.tx);
  ok(j.status === 'accepted' && j.waitUntil >= t0 + PAYER_RETURN_MS - 50 && j.waitUntil <= Date.now() + PAYER_RETURN_MS + 50, tag + `журнал мест: waitUntil ≈ открытие лобби + ${PAYER_RETURN_MS / 1000} с`);
  const lobbyEnd = R.room.phaseUntil; R.tick(lobbyEnd + 1);
  ok(R.room.phase === 'lobby' && R.room.phaseUntil > lobbyEnd + 1000, tag + 'лобби не 30 с: ждём держателя (как свежую оплату)');
  ok(R.info({ address: h, sid: SID(h) }).paidSeat === true, tag + 'info() держателю: paidSeat=true (экран итогов сам войдёт в лобби охотником)');
  R.tick(R.room.phaseUntil + 1); R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt' && R.room.huntStartedAt >= t0 + PAYER_RETURN_MS - 1000, tag + 'не вернулся — охота стартует не раньше ~180 с');
  ok(R.info({ address: h, sid: SID(h) }).paidHunter === true, tag + 'info() держателю в охоте: paidHunter=true (не авто-зритель)');
  R.tick(R.room.huntStartedAt + RESUME_GRACE_MS + 1000);
  ok(R.room.phase === 'hunt', tag + 'только чужой онлайн, +61 с — сектор не закрыт (H2)');
  const H2p = await joinAs(R, h, seed);
  ok(last(H2p, 'welcome').you.role === 'hunter', tag + 'держатель вошёл после старта — ОХОТНИК');
  ok(!calls.some(c => c[0] === 'refund'), tag + 'возвратов нет');
  void Sx;
}
{
  const tag = 'H3 ';   // holder returns to the lobby during the wait → short lobby (t1328 payerBack)
  const { R, pay } = liveRoom();
  const seed = C.randomSeed(), [x, h, st] = ravens(seed);
  const X = await joinAs(R, x, seed); pay(x, X); toHunt(R);
  const H = await joinAs(R, h, seed, { spectate: true }); pay(h, H, 'next');
  R.tick(R.room.phaseUntil + 1); R.tick(R.room.phaseUntil + 1);
  await joinAs(R, st, seed); R.tick(R.room.phaseUntil + 1);
  const Hb = await joinAs(R, h, seed);
  ok(last(Hb, 'welcome').you.role === 'pending' && R.room.phaseUntil <= Date.now() + PAYER_BACK_LOBBY_MS + 50, tag + 'держатель вернулся в лобби — pending, лобби ещё ≤10 с');
  R.tick(R.room.phaseUntil + 1); R.tick(R.room.phaseUntil + 1);
  ok(R.room.phase === 'hunt' && Hb.role === 'hunter', tag + 'старт — он охотник');
}
{
  const js = readFileSync(join(HERE, 'main.js'), 'utf8');
  const watch = js.slice(js.indexOf('function startResultsHuntWatch'), js.indexOf('function softResetAfterSession'));
  ok(/info\.paidHunter \|\| info\.resumable\) enterPaidSeat/.test(watch) && /info\.paidSeat/.test(watch), 'H3 клиент: экран итогов — держатель места входит охотником (не spectate:true)');
  const fn = js.slice(js.indexOf('function enterPaidSeat'), js.indexOf('function enterPaidSeat') + 700);
  ok(/ROLE = 'hunter'/.test(fn) && /hunt\.resuming/.test(fn) && !/ROLE = 'spectator'/.test(fn), 'H3 клиент: enterPaidSeat — роль hunter, без окна оплаты');
  ok(/enterPaidSeat\('new-hunt'\)/.test(js), 'H3 клиент: phase hunt на экране итогов тоже проверяет своё место');
}

// ================= H4: lobby → idle → new payment bumps room.session; ticket-ok must reach the payer =================
{
  const tag = 'H4 ';
  const { R, pay, calls } = liveRoom();
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const A = await joinAs(R, a, seed); pay(a, A);
  const Bg = peer(); await R.join(Bg, { address: b, seed });   // guest in the sector (not signed in → guest)
  const s1 = last(Bg, 'welcome').session;
  R.handle(A, { t: 'leave', cancel: true });
  ok(R.room.phase === 'idle' && calls.some(c => c[0] === 'refund' && c[1] === a), tag + 'A вышел через меню — возврат, сектор idle');
  const before = Bg.inbox.length;
  pay(b, Bg);
  const after = Bg.inbox.slice(before);
  const ph = after.findIndex(m => m.t === 'phase' && m.phase === 'lobby'), tk = after.findIndex(m => m.t === 'ticket-ok');
  ok(R.room.session !== s1 && after[tk]?.session === R.room.session, tag + 'session сменилась (#1 → #2), ticket-ok несёт новую');
  ok(ph >= 0 && ph < tk && after[ph].session === R.room.session, tag + 'phase lobby с новой session приходит ДО ticket-ok на тот же сокет');
  // client rule (main.js): adoptNetSession on phase/clock, ticket-ok never dropped by session
  let netSession = s1, dropped = false, accepted = false;
  for (const m of after) { if ((m.t === 'phase' || m.t === 'clock') && m.session) netSession = m.session; if (m.t === 'ticket-ok') { if (m.session !== netSession) dropped = true; else accepted = true; } }
  ok(accepted && !dropped, tag + 'клиентская модель: ticket-ok принят (не отброшен)');
  ok(Bg.role === 'pending' && R.room.paid.has(b), tag + 'место за B, роль pending');
  const js = readFileSync(join(HERE, 'main.js'), 'utf8');
  const tok = js.slice(js.indexOf("case 'ticket-ok': {"), js.indexOf("case 'ticket-ok': {") + 400);
  ok(/adoptNetSession\(m\)/.test(tok) && !/m\.session !== net\.session\) return/.test(tok), 'H4 клиент: ticket-ok больше не отбрасывается по старой session');
  ok(/case 'clock': adoptNetSession\(m\); applyNetClock\(m\)/.test(js), 'H4 клиент: phase/clock обновляют net.session');
  ok(/rememberTicketAdmission\('ticket', m\.session \|\| net\.session, true\)/.test(js), 'H4 клиент: окно QR закрывается «оплата получена» даже со старой session окна');
}

// ================= H5: the 180 s wait survives a restart =================
{
  const tag = 'H5 ';
  const L1 = liveRoom();
  const seed = C.randomSeed(), [a, s] = ravens(seed);
  const G = await joinAs(L1.R, a, seed); const t0 = Date.now(); const rec = L1.pay(a, G); L1.R.leave(G);
  const waitUntil = L1.seats.lookup(rec.tx).waitUntil;
  ok(Number.isFinite(waitUntil) && Math.abs(waitUntil - (t0 + PAYER_RETURN_MS)) < 1000, tag + 'срок ожидания записан в журнал мест (waitUntil)');
  const raw = readFileSync(L1.seatFile, 'utf8');
  ok(!/sid|secret|token|seed"\s*:\s*"s[A-Za-z0-9]{20}/i.test(raw.replace(/"seed":"[^"]*"/g, '')), tag + 'в журнале нет sid/секретов (только поля места + waitUntil)');
  // "restart": a new process reads the same journal file
  const L2 = liveRoom({ file: L1.seatFile });
  ok(L2.seats.lookup(rec.tx).waitUntil === waitUntil && L2.seats.lookup(rec.tx).status === 'accepted', tag + 'после рестарта журнал отдаёт то же место и тот же срок');
  const Sp = await joinAs(L2.R, s, seed, { spectate: true });   // first visitor rebuilds the world
  ok(L2.R.room.phase === 'lobby' && L2.R.room.paid.has(a), tag + 'восстановленное лобби с оплаченным местом');
  L2.R.tick(L2.R.room.phaseUntil + 1);
  ok(L2.R.room.phase === 'lobby' && Math.abs(L2.R.room.phaseUntil - (waitUntil - T.verifyMs)) < 1500, tag + 'лобби продлено до ОСТАТКА срока (waitUntil − проверка), не новые 180 с и не голые 30+20');
  L2.R.tick(L2.R.room.phaseUntil + 1); L2.R.tick(L2.R.room.phaseUntil + 1);
  ok(L2.R.room.phase === 'hunt', tag + 'затем охота');
  const A = await joinAs(L2.R, a, seed);
  ok(last(A, 'welcome').you.role === 'hunter', tag + 'оплативший вошёл после старта — охотник');
  ok(!L2.calls.some(c => c[0] === 'refund' || c[0] === 'payout'), tag + 'никаких возвратов/выплат от восстановления');
  void Sp;
}
{
  const tag = 'H5 ';   // expired wait in the journal → plain lobby after restart (no new 180 s)
  const L1 = liveRoom();
  const seed = C.randomSeed(), [a, s] = ravens(seed);
  const G = await joinAs(L1.R, a, seed); const rec = L1.pay(a, G); L1.R.leave(G);
  L1.seats.wait(rec.tx, Date.now() - 1000);
  const L2 = liveRoom({ file: L1.seatFile });
  await joinAs(L2.R, s, seed, { spectate: true });
  const end = L2.R.room.phaseUntil; L2.R.tick(end + 1);
  ok(L2.R.room.phase === 'verify', tag + 'срок уже истёк до рестарта — обычное лобби → проверка');
  ok(L1.seats.wait('nope', Date.now()) === false, tag + 'seats.wait неизвестного tx — ничего не пишет');
}

// ================= H6: short mid-hunt blip =================
{
  const tag = 'H6 ';
  const { R, pay, calls, deposited } = liveRoom();
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const A = await joinAs(R, a, seed); pay(a, A); const B = await joinAs(R, b, seed); pay(b, B);
  toHunt(R);
  ok(A.role === 'hunter' && A.alive, tag + 'A охотник');
  A.held = 40; A.cargo = 40; A.x += 1234; A.y -= 777; A.hp = A.max - 7; A.balance = 15;
  const pos = { x: A.x, y: A.y, z: A.z }, key = last(A, 'welcome').resumeKey;
  R.leave(A);   // WS close (phone call / Xaman / Wi-Fi handover)
  ok(R.room.peers.get(a) === A && !R.room.parked.has(a) && deposited() === 0 && A.held === 40, tag + `обрыв — корабль в секторе ${RECONNECT_GRACE_MS / 1000} с, трюм ◉40 НЕ в банке, не парковали`);
  ok(!B.inbox.some(m => m.t === 'gone' && m.address === a), tag + 'другие не видят «ушёл» во время ожидания');
  R.tick(Date.now() + RECONNECT_GRACE_MS - 2000);
  ok(R.room.peers.get(a) === A, tag + 'до конца срока — всё ещё ждём');
  const A2 = await joinAs(R, a, seed, { resumeKey: key });
  const w = last(A2, 'welcome');
  ok(w.you.role === 'hunter' && A2.alive && A2.held === 40 && A2.cargo === 40, tag + 'вернулся в срок — тот же охотник, трюм ◉40');
  ok(A2.x === pos.x && A2.y === pos.y && A2.z === pos.z && A2.hp === A.max - 7 && A2.balance === 15, tag + 'позиция, HP и баланс как были');
  ok(w.handover && w.handover.reconnect === true && !w.resumed, tag + 'welcome: handover.reconnect (клиент пишет «снова в охоте», не «другое окно»)');
  // second blip, grace expires → t833u rule
  const key2 = w.resumeKey; R.leave(A2);
  R.tick(Date.now() + RECONNECT_GRACE_MS + 1);
  ok(R.room.parked.has(a) && !R.room.peers.has(a) && deposited() === 40, tag + 'срок истёк — правило t833u: трюм ◉40 → банк, парковка');
  ok(B.inbox.some(m => m.t === 'gone' && m.address === a), tag + 'после срока другие видят уход');
  const A3 = await joinAs(R, a, seed, { resumeKey: key2 });
  const w3 = last(A3, 'welcome');
  ok(w3.you.role === 'hunter' && A3.cargo === 0 && A3.hp === A.max - 7 && w3.resumed && w3.resumed.cargoBanked === 40, tag + 'возврат по ключу после срока — охотник, трюм 0, тот же HP (t833u)');
  // explicit dock exit (final) — no grace
  A3.held = 5; A3.cargo = 5;
  R.handle(A3, { t: 'leave', final: true });
  ok(R.room.parked.has(a) && R.room.parked.get(a).until === 0 && deposited() === 45, tag + 'выход в доке (final) — сразу, без ожидания (как раньше)');
  ok(!calls.some(c => c[0] === 'refund'), tag + 'возвратов нет');
}
{
  const tag = 'H6 ';
  const { R, pay, deposited } = liveRoom();
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const A = await joinAs(R, a, seed); pay(a, A); const B = await joinAs(R, b, seed); pay(b, B);
  toHunt(R);
  A.held = 12; A.cargo = 12;
  R.handle(A, { t: 'leave', cancel: true });   // explicit menu exit mid-hunt
  ok(R.room.parked.has(a) && deposited() === 12, tag + 'выход через меню (cancel) — сразу трюм → банк, парковка (без ожидания)');
  // half-open socket (no close seen) + reconnect with key → handover with cargo
  B.held = 30; B.cargo = 30; B.lastSeen = Date.now() - 10000;
  const kb = last(B, 'welcome').resumeKey;
  const B2 = await joinAs(R, b, seed, { resumeKey: kb });
  ok(last(B2, 'welcome').you.role === 'hunter' && B2.held === 30 && deposited() === 12, tag + 'полуоткрытый сокет (сервер не видел close) + ключ — переподключение с трюмом ◉30');
  // blip, reconnect WITHOUT key → old t833u rule (cargo to bank, spectator)
  R.leave(B2);
  const B3 = await joinAs(R, b, seed);
  ok(last(B3, 'welcome').you.role === 'spectator' && R.room.parked.has(b) && deposited() === 42, tag + 'без ключа во время ожидания — как раньше: трюм → банк, парковка, зритель');
}
{
  const tag = 'H6 ';
  const { R, pay } = liveRoom();
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const A = await joinAs(R, a, seed); pay(a, A); const B = await joinAs(R, b, seed); pay(b, B);
  toHunt(R);
  R.leave(A);
  R.room.dead.add(b); B.sessionDead = true; B.role = 'spectator'; B.alive = false;
  R.leave(B);
  ok(R.room.phase === 'hunt' && !!R.room.world, tag + 'оборвавшийся охотник в срок ожидания — живой, wipe нет');
  A.hp = 1; R.room.dead.add(a); A.sessionDead = true; A.dead = true; A.role = 'spectator'; A.alive = false;   // shot down while disconnected
  const A2 = peer(a); await R.join(A2, { address: a, authAddress: a, sid: SID(a), seed, resumeKey: last(A, 'welcome').resumeKey });
  ok(last(A2, 'reject')?.code === 'session-dead' && !last(A2, 'welcome'), tag + 'сбит во время обрыва — погиб по обычным правилам (возврат: session-dead)');
}
{
  const tag = 'H6 ';
  const { R, pay } = liveRoom();
  const seed = C.randomSeed(), [a] = ravens(seed);
  const A = await joinAs(R, a, seed); pay(a, A); toHunt(R);
  const key = last(A, 'welcome').resumeKey;
  R.leave(A);
  ok(!!R.room.world && R.room.peers.has(a), tag + 'единственный охотник оборвался — сектор не пуст во время ожидания');
  ok(R.info({ resume: key }).resumable === true, tag + 'перезагрузка во время ожидания: info resumable по ключу (клиент идёт путём охотника)');
  ok(R.info({ address: a, sid: SID(a) }).paidHunter === true && R.info({ address: a, sid: 'x' }).paidHunter === undefined, tag + 'другое устройство (своя сессия Xaman) во время ожидания — paidHunter=true');
  R.handle(A, { t: 'state' });   // stray: closed socket, nothing happens
  R.leave(A);   // second close of the same socket
  ok(R.room.peers.get(a) === A && !R.room.parked.has(a), tag + 'повторный close того же сокета не паркует раньше срока');
  R.tick(Date.now() + RECONNECT_GRACE_MS + 1);
  ok(R.room.parked.has(a) && !!R.room.world, tag + 'срок истёк — парковка, сектор ждёт ещё RESUME_GRACE_MS (t833u)');
}
{
  const tag = 'H6 ';   // stub mode: same grace
  const R = createRoom({ loadWorld, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: T });
  const seed = C.randomSeed(), [a, b] = ravens(seed);
  const A = peer(), B = peer(); await R.join(A, { address: a, seed }); await R.join(B, { address: b, seed });
  toHunt(R);
  R.leave(A);
  ok(R.room.peers.get(a) === A && !R.room.parked.has(a), tag + 'заглушка: тоже ждём переподключения');
  const Rn = createRoom({ loadWorld, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: T, reconnectGraceMs: 0 });
  const A0 = peer(), B0 = peer(); await Rn.join(A0, { address: a, seed }); await Rn.join(B0, { address: b, seed }); toHunt(Rn);
  Rn.leave(A0);
  ok(Rn.room.parked.has(a), tag + 'RECONNECT_GRACE_MS=0 — прежнее поведение (сразу парковка)');
}

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
