// node 3d/test-session-resume.mjs — t833u: дыры 1/3/4/6 — уход охотника (трюм → банк), возврат по resumeKey,
// обрыв (старое соединение молчит) ≠ второе окно, выход в доке (leave final), вход в экстракт «весь клад собран»
import { createRequire } from 'node:module';
import { createRoom, STALE_MS } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() { this.closed = true; } });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const T = { lobbyMs: 1000, verifyMs: 0, huntMs: 25 * 60000, extractMs: 60000 };
// комната с лобби (не skipLobby): вход в идущую охоту без возврата — зритель
async function huntRoom() {
  const bank = createBank({ log: () => {} });
  const R = createRoom({ loadWorld, bank, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: T });
  const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb, rc] = w0.ravens;
  const A = peer(), B = peer();
  await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed });
  R.tick(R.room.phaseUntil + 1);
  return { R, bank, seed, ra, rb, rc, A, B };
}
const lootOne = (R, P, addr) => {
  const t = [...R.room.treasures.values()].find(x => !x.local && x.coins > 0); const n = R.room.world.byAddr[t.address]; t.guards = 0;
  R.handle(P, { t: 'state', x: n.x + 10, y: n.y, z: n.z, hp: 60, max: 150, cargo: 0, alive: true });
  R.handle(P, { t: 'loot', address: t.address });
  R.handle(P, { t: 'state', x: n.x + 10, y: n.y, z: n.z, hp: 60, max: 150, cargo: t.coins0, alive: true });
  return t.coins0;
};

// 1+3) уход с трюмом → банк, баланс → долг; возврат по ключу — охотник, баланс назад, трюм 0
{
  const { R, bank, seed, ra, A } = await huntRoom();
  ok(R.room.phase === 'hunt' && R.room.peers.get(ra.address).role === 'hunter', 'охота: A охотник');
  const key = last(A, 'welcome').resumeKey;
  ok(typeof key === 'string' && key.length > 8, 'welcome отдаёт resumeKey');
  const pA = R.room.peers.get(ra.address); pA.balance = 9; pA.repairUsed = true;
  const got = lootOne(R, A);
  const b0 = bank.status().pool;
  R.leave(A);
  ok(bank.status().pool - b0 === got && got > 0, `дыра 3: трюм ◉${got} ушедшего → банк (как гибель)`);
  ok(R.room.owed.get(ra.address) === 9, 'баланс ◉9 → долг (owed)');
  ok(R.room.parked.has(ra.address), 'охотник припаркован для возврата');
  ok(R.info({ resume: key }).resumable === true && R.info({ resume: 'чужой' }).resumable === false, '/api/hunt-room?resume=ключ → resumable');
  const X = peer(); await R.join(X, { address: ra.address, seed });
  ok(last(X, 'welcome').you.role === 'spectator', 'без ключа — как раньше зритель');
  R.leave(X);
  const A2 = peer(); await R.join(A2, { address: ra.address, seed, resumeKey: key });
  const w = last(A2, 'welcome');
  ok(w.you.role === 'hunter', 'дыра 1: вход с ключом — снова охотник');
  ok(w.you.balance === 9 && !R.room.owed.has(ra.address), 'баланс ◉9 вернулся, долг снят');
  ok(w.you.cargo === 0 && w.resumed && w.resumed.cargoBanked === got, `трюм 0, resumed.cargoBanked ◉${got}`);
  ok(w.you.hp === 60 && w.you.repairUsed === true, 'HP 60 и «ремонт использован» сохранены');
  ok(!R.room.parked.has(ra.address), 'парковка снята');
  ok(w.resumeKey && w.resumeKey !== key, 'новый ключ на следующий обрыв');
}
// обрыв, сервер ещё не видел close: старое соединение молчит ≥ STALE_MS → обычный уход + возврат, не «второе окно»
{
  const { R, bank, seed, ra, A } = await huntRoom();
  const key = last(A, 'welcome').resumeKey;
  const pA = R.room.peers.get(ra.address); pA.balance = 5;
  const got = lootOne(R, A); const b0 = bank.status().pool;
  pA.lastSeen = Date.now() - STALE_MS - 100;
  const A2 = peer(); await R.join(A2, { address: ra.address, seed, resumeKey: key });
  const w = last(A2, 'welcome');
  ok(w && w.you.role === 'hunter' && w.you.balance === 5, 'обрыв (старое молчит) → возврат охотником, баланс ◉5 цел');
  ok(bank.status().pool - b0 === got, `трюм ◉${got} в банк`);
  ok(A.closed && last(A, 'kicked'), 'старое соединение закрыто');
  // живое второе окно (старое шлёт пакеты) — t834u дыра 2: перехват, охотник с тем же балансом
  const A3 = peer(); await R.join(A3, { address: ra.address, seed, resumeKey: w.resumeKey });
  ok(last(A3, 'welcome').you.role === 'hunter' && last(A3, 'welcome').you.balance === 5 && !R.room.owed.has(ra.address), 'дыра 2 (живое второе окно) — t834u: охотник, баланс ◉5 перешёл, долга нет');
}
// grace: единственный охотник оборвался, зритель остался — wipe ждёт 60 с; выход в доке (final) — сразу
{
  const { R, seed, ra, rb, A, B } = await huntRoom();
  R.handle(B, { t: 'died', cargo: 0 });
  ok(R.room.world && R.room.peers.get(rb.address).sessionDead, 'B погиб, A единственный живой');
  R.leave(A);
  ok(R.room.world && !last(B, 'session-end'), 'A оборвался — wipe ждёт возврата');
  R.tick(Date.now() + 30000);
  ok(R.room.world && !last(B, 'session-end'), '30 с — ещё ждём');
  R.tick(Date.now() + 61000);
  ok(last(B, 'session-end') && last(B, 'session-end').reason === 'wipe', '60 с прошло — wipe');
}
{
  const { R, ra, rb, A, B } = await huntRoom();
  R.handle(B, { t: 'died', cargo: 0 });
  const pA = R.room.peers.get(ra.address); pA.balance = 4;
  R.handle(A, { t: 'leave', final: true });
  const se = last(B, 'session-end');
  ok(se && se.reason === 'wipe' && se.payouts.some(p => p.address === ra.address && p.balance === 4), 'дыра 4: leave final (док) — сервер сразу снял охотника, wipe, выплата ◉4');
}
{   // последний оборвался — сектор держим, вернулся в ту же вселенную
  const { R, seed, ra, rb, A, B } = await huntRoom();
  const kA = last(A, 'welcome').resumeKey;
  R.leave(B); R.leave(A);
  ok(R.room.world && R.room.peers.size === 0, 'оба оборвались — сектор держим');
  ok(R.info({}).seed === seed && R.info({ resume: kA }).resumable, 'info: тот же сид, A может вернуться');
  const A2 = peer(); await R.join(A2, { address: ra.address, seed, resumeKey: kA });
  ok(last(A2, 'welcome').seed === seed && last(A2, 'welcome').you.role === 'hunter', 'A вернулся в ту же вселенную охотником');
}
// дыра 6: вход/переподключение в экстракт «весь клад собран»
{
  const R = createRoom({ loadWorld, bank: createBank({ log: () => {} }), log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: true });
  const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb] = w0.ravens;
  const A = peer(), B = peer();
  await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed });
  const kB = last(B, 'welcome').resumeKey;
  const trs = [...R.room.treasures.values()].filter(t => !t.local && t.coins > 0);
  for (const t of trs) { const n = R.room.world.byAddr[t.address]; t.guards = 0;
    R.handle(A, { t: 'state', x: n.x + 10, y: n.y, z: n.z, hp: 150, max: 150, cargo: 0, alive: true }); R.handle(A, { t: 'loot', address: t.address }); }
  R.handle(A, { t: 'state', x: 0, y: 0, z: 0, hp: 150, max: 150, cargo: 99999, alive: true });
  ok(R.room.phase === 'extract' && R.room.endReason === 'cleared', 'весь клад собран → экстракт cleared');
  R.leave(B);
  const B2 = peer(); await R.join(B2, { address: rb.address, seed, resumeKey: kB });
  const w = last(B2, 'welcome');
  ok(w && w.phase === 'extract' && w.warn === 'cleared' && w.reason === 'cleared', 'дыра 6: welcome в экстракте — warn/reason cleared');
  R.tick(Date.now() + 16000);
  const ck = last(B2, 'clock');
  ok(ck && ck.reason === 'cleared', 'clock в экстракте несёт reason cleared');
}
console.log(fail ? `\n${fail} FAIL` : '\nвсе проверки OK'); process.exit(fail ? 1 : 0);
