// node 3d/test-session-wipe.mjs — правила сессии (капитан MAG, 2026-10-27), фейковая комната без сокетов:
// гибель = выбыл до следующей сессии (повторный вход отклонён); все погибли → session-end, остаток кладов в банк,
// комната очищена, следующий вход — новая вселенная с этими кладами; живой ушёл, остались только мёртвые — тоже конец.
import { createRequire } from 'node:module';
import { createRoom, ticketPoolSplit } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const bank = createBank({ log: () => {} });   // без файла
const R = createRoom({ loadWorld, bank, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: true });
const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb] = w0.ravens;

// сессия 1: два ворона, A сбивает B (PvP), затем A гибнет от охраны
const A = peer(), B = peer();
await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed });
const s1 = last(A, 'welcome').session; ok(!!s1, 'welcome несёт id сессии');
const tr = R.room.world.treasures[0], P = { x: tr.x + 400, y: tr.y, z: tr.z };
R.handle(A, { t: 'state', ...P, hp: 150, max: 150, cargo: 0, alive: true });
R.handle(B, { t: 'state', x: P.x + 50, y: P.y, z: P.z, hp: 10, max: 150, cargo: 12, alive: true });
R.handle(A, { t: 'hit', target: rb.address, dmg: 10 });
ok(last(B, 'locked') && R.room.world, 'B сбит → locked, сессия продолжается (A жив)');
R.handle(B, { t: 'state', x: P.x, y: P.y, z: P.z, hp: 150, max: 150, cargo: 0, alive: true });
ok(!R.room.peers.get(rb.address).alive, '«Начать» после гибели не воскрешает B');
R.leave(B); const B2 = peer(); await R.join(B2, { address: rb.address, seed });
ok(last(B2, 'reject') && last(B2, 'reject').code === 'session-dead', 'B не может перезайти в ту же сессию');
const B3 = peer(); await R.join(B3, { address: rb.address, seed });   // и не может вернуться, пока A один жив
const left = [...R.room.treasures.values()].reduce((a, t) => a + t.coins, 0);
R.handle(A, { t: 'died', cargo: 0 });
const se = last(A, 'session-end');
ok(se && se.reason === 'wipe' && se.banked === left, `последний живой погиб → session-end, остаток ◉${se && se.banked} из ◉${left} в банк`);
ok(R.room.world === null && R.room.peers.size === 0 && R.room.treasures.size === 0, 'комната очищена');
ok(bank.status().queued === left && bank.status().pool === left + 12, `банк: остаток ◉${bank.status().queued} + PvP-трюм ◉12 ждут следующую сессию`);

// сессия 2: новая вселенная, B снова может войти (новый билет), остаток кладов на карте
const seed2 = C.randomSeed(), B4 = peer();
await R.join(B4, { address: rb.address, seed: seed2 });
const w2 = last(B4, 'welcome'), fb = w2 ? w2.treasures.filter(t => t.fromBank).reduce((a, t) => a + t.coins, 0) : 0;
ok(w2 && w2.session !== s1 && w2.seed === seed2, 'следующая сессия: новая вселенная, B снова в игре');
ok(fb + bank.status().pool === left + 12, `остаток прошлой сессии выпал кладами на новой карте ◉${fb}`);

// живой ушёл, в секторе остались только погибшие → тоже конец сессии
const A2 = peer(); await R.join(A2, { address: ra.address, seed: seed2 });
R.handle(B4, { t: 'state', ...P, hp: 150, max: 150, cargo: 0, alive: true });
R.handle(B4, { t: 'died', cargo: 0 });
ok(R.room.world && !last(A2, 'session-end'), 'B погиб, A2 ещё жив — сессия идёт');
R.leave(A2);
ok(R.room.world && !last(B4, 'session-end'), 't833u: живой A2 оборвался — сектор ждёт возврата (grace)');
R.tick(Date.now() + 61000);
ok(last(B4, 'session-end') && R.room.world === null, 'живой A2 ушёл, остались только погибшие → session-end');

// t831u: последний подключённый ушёл посреди охоты (сектор пуст) → остаток кладов в банк, выгруженный баланс к выплате
{
  const bk = createBank({ log: () => {} });
  const R2 = createRoom({ loadWorld, bank: bk, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: true });
  const sd = C.randomSeed(), wE = C.buildWorld(structuredClone(sm), { seed: sd });
  const E = peer(); await R2.join(E, { address: wE.ravens[0].address, seed: sd });
  ok(R2.room.phase === 'hunt', 'пустой сектор: охота идёт');
  const q0 = bk.status().queued;
  const rest = [...R2.room.treasures.values()].filter(t => !t.local).reduce((a, t) => a + t.coins, 0);
  R2.room.peers.get(wE.ravens[0].address).balance = 7;
  R2.leave(E);
  ok(R2.room.world && R2.room.parked.size === 1, 't833u: последний оборвался — сектор держим до 60 с');
  R2.tick(Date.now() + 61000);
  ok(rest > 0 && bk.status().queued - q0 === rest, `последний ушёл → остаток кладов ◉${bk.status().queued - q0} из ◉${rest} в банк`);
  ok(R2.room.world === null && R2.room.peers.size === 0 && R2.room.owed.size === 0, 'сектор пуст: комната сброшена, owed выплачен');
}

// билет: заглушка; TICKET_REQUIRED=1 без ticket.tx — отказ
process.env.TICKET_REQUIRED = '1';
const T = peer(); await R.join(T, { address: ra.address, seed: C.randomSeed() });
ok(last(T, 'reject') && last(T, 'reject').code === 'ticket', 'TICKET_REQUIRED=1: вход без билета отклонён');
const T2 = peer(); await R.join(T2, { address: ra.address, seed: C.randomSeed(), ticket: { tx: 'STUB' } });
ok(!!last(T2, 'welcome'), 'с билетом (заглушка tx) — вход');
delete process.env.TICKET_REQUIRED;

const sp = ticketPoolSplit(100); ok(sp.small === 80 && sp.jackpot === 20 && sp.reserve === 0, 'пул билетов 100 → 80 мелкие / 20 джекпот / 0 резерв');
console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
