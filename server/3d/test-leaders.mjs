// node 3d/test-leaders.mjs — t842u: таблица лидеров (leaders.mjs + учёт в hunt-room): Собрано / Выгружено / Потеряно / Сессий.
import { createRequire } from 'node:module';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRoom } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
import { createLeaders } from '../leaders.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const quiet = () => {};
const file = join(mkdtempSync(join(tmpdir(), 'lb-')), 'leaders.json');
const L = createLeaders({ file });
{
  const seed = 'rnd:leaders00001';
  const ravens = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const bank = createBank({ log: quiet }); bank.deposit(50, 'seed');
  const R = createRoom({ loadWorld, bank, log: quiet, leaders: L, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: { lobbyMs: 3000, verifyMs: 1000, huntMs: 600000, extractMs: 1000 } });
  const A = peer(), B = peer(), S = peer();
  const a = ravens[0].address, b = ravens[1].address;
  await R.join(A, { address: a, seed, nick: 'Альфа' });
  await R.join(B, { address: b, seed });
  await R.join(S, { address: ravens[2].address, seed, spectate: true });
  R.tick(R.room.phaseUntil); R.tick(R.room.phaseUntil);
  ok(R.room.phase === 'hunt', 'охота');
  let t1 = L.top();
  ok(t1.rows.length === 2 && t1.rows.every(r => r.sessions === 1), 'старт охоты: 2 охотника × 1 сессия, наблюдатель не в таблице');
  const ts = [...R.room.treasures.values()].filter(x => x.fromTickets && x.coins > 0);
  const t = ts[0], node = R.room.world.byAddr[t.address], coins = t.coins;
  t.guards = 0; const pa = R.room.peers.get(a); Object.assign(pa, { x: node.x, y: node.y, z: node.z });
  R.handle(A, { t: 'loot', address: t.address });
  ok(L.top().rows.find(r => r.address === a).collected === coins, `лут A: Собрано ◉${coins}`);
  const home = R.room.world.byAddr[a]; Object.assign(pa, { x: home.x, y: home.y, z: home.z, cargo: coins });
  R.handle(A, { t: 'unload' });
  const ra = L.top().rows.find(r => r.address === a);
  ok(ra.unloaded === coins && ra.name === 'Альфа', `выгрузка A: Выгружено ◉${ra.unloaded}, имя ${ra.name}`);
  // B лутает и гибнет с трюмом
  const t2 = ts[1], n2 = R.room.world.byAddr[t2.address], c2 = t2.coins; t2.guards = 0;
  const pb = R.room.peers.get(b); Object.assign(pb, { x: n2.x, y: n2.y, z: n2.z });
  R.handle(B, { t: 'loot', address: t2.address }); pb.cargo = c2;
  R.handle(B, { t: 'died', cargo: c2 });
  const rb = L.top().rows.find(r => r.address === b);
  ok(rb.collected === c2 && rb.lost === c2 && rb.unloaded === 0, `гибель B: Собрано ◉${rb.collected}, Потеряно ◉${rb.lost}`);
  const top = L.top();
  ok(top.rows[0].address === a && top.rows[0].place === 1 && top.rows[1].place === 2, 'сортировка по Выгружено ↓: A первый');
  R.handle(A, { t: 'loot', address: t.address });   // повторный — пустой, сессия не удваивается
  ok(L.top().rows.find(r => r.address === a).sessions === 1, 'сессия засчитана один раз');
  R.endSession('timeout');
}
L.flush();
ok(existsSync(file), 'файл data/leaders.json записан');
const L2 = createLeaders({ file });
ok(JSON.stringify(L2.top()) === JSON.stringify(L.top()), 'перезапуск сервера: таблица восстановлена из файла');
ok(createLeaders().top().rows.length === 0, 'пустая таблица: rows []');
console.log(fail ? `FAIL ${fail}` : 'ALL OK'); process.exit(fail ? 1 : 0);
