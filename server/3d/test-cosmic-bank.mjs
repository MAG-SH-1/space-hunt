// node 3d/test-cosmic-bank.mjs — серверный космический банк, модель сессий (капитан MAG, 2026-10-27):
// посреди сессии банк ничего не выпускает (живые книги Xahau — только отметка); трюмы погибших и остаток кладов после wipe
// выпадают кладами на карте СЛЕДУЮЩЕЙ сессии; состояние переживает рестарт сервера (JSON).
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRoom } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const file = join(mkdtempSync(join(tmpdir(), 'bank-')), 'cosmic-bank.json');
const quiet = () => {};
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const mkRoom = bank => createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: true });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const count = (p, t) => p.inbox.filter(m => m.t === t).length;
const MIN_E = C.MIN_EYE * Math.pow(0.9, 11);
function checkSites(world, sites, label) {
  const eye = world.eye; let good = sites.length > 0;
  for (const s of sites) { const n = world.byAddr[s.address]; if (!n || n.type === 'raven' || n.type === 'eye' || C.dist(n, eye) < MIN_E) good = false; }
  ok(good, `${label}: ${sites.length} клад(ов) на дальних звёздах (не доки, ≥${Math.round(MIN_E)} от Eye)`);
}

let bank = createBank({ file, log: quiet });
let R = mkRoom(bank);
const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb, rc] = w0.ravens;
const A = peer(), B = peer(), E = peer();
await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed }); await R.join(E, { address: rc.address, seed });
ok(last(A, 'welcome').bank && last(A, 'welcome').bank.pool === 0 && last(A, 'welcome').bank.model === 'session', 'welcome несёт статус банка (модель session)');
const W = R.room.world, tr = W.treasures[0], P = { x: tr.x + 400, y: tr.y, z: tr.z };

// 1) гибель B от охраны с трюмом 33 → банк (кап по трюму из state, один раз)
R.handle(B, { t: 'state', ...P, hp: 150, max: 150, cargo: 33, alive: true });
R.handle(B, { t: 'died', cargo: 999 }); R.handle(B, { t: 'died', cargo: 33 });
ok(bank.status().pool === 33, `died: взнос срезан до трюма и один раз — в банке ◉${bank.status().pool}`);
ok(last(A, 'bank') && last(A, 'bank').deposit === 33, 'взнос разослан онлайн (bank)');

// 2) PvP: A сбивает E с трюмом 20 → банк
R.handle(A, { t: 'state', ...P, hp: 150, max: 150, cargo: 0, alive: true });
R.handle(E, { t: 'state', x: P.x + 50, y: P.y, z: P.z, hp: 10, max: 150, cargo: 20, alive: true });
R.handle(A, { t: 'hit', target: rc.address, dmg: 10 });
R.handle(E, { t: 'died', cargo: 20 });
ok(last(A, 'kill') && bank.status().pool === 53, `PvP-килл → трюм ◉20 в банке (без удвоения), всего ◉${bank.status().pool}`);

// 3) живые книги Xahau посреди сессии — НИКАКОГО выпуска
const tBefore = R.room.treasures.size;
for (let i = 0; i <= 250; i++) R.onLedger(5000 + i);
ok(count(A, 'bank-release') === 0 && R.room.treasures.size === tBefore && bank.status().pool === 53, '250 книг посреди сессии — выпуска нет, банк держит ◉53');
ok(bank.status().lastLedger === 5250, 'последняя книга Xahau отмечена');

// 4) последний живой A гибнет с трюмом 50 → wipe: остаток кладов в банк
const leftOnMap = [...R.room.treasures.values()].reduce((a, t) => a + (t.local ? 0 : t.coins), 0);
R.handle(A, { t: 'state', ...P, hp: 150, max: 150, cargo: 50, alive: true });
R.handle(A, { t: 'died', cargo: 50 });
const se = last(B, 'session-end');
ok(se && se.reason === 'wipe' && se.banked === leftOnMap, `все погибли → session-end, остаток ◉${se && se.banked} (на карте было ◉${leftOnMap})`);
ok(R.room.world === null && R.room.peers.size === 0, 'сектор очищен');
const TOTAL = 53 + 50 + leftOnMap;
ok(bank.status().pool === TOTAL, `банк ждёт следующую сессию: ◉${bank.status().pool} = трюмы 103 + остаток ${leftOnMap}`);
const disk = JSON.parse(readFileSync(file, 'utf8'));
ok(disk.pending.reduce((a, p) => a + p.coins, 0) + disk.releases.reduce((a, p) => a + p.coins, 0) === TOTAL, 'банк сохранён в файл');

// 5) рестарт сервера + новая сессия: весь банк кладами на новую карту
bank = createBank({ file, log: quiet }); R = mkRoom(bank);
const seed2 = C.randomSeed(), D = peer();
await R.join(D, { address: rb.address, seed: seed2 });
const wd = last(D, 'welcome'), fb = wd ? wd.treasures.filter(t => t.fromBank) : [], fbSum = fb.reduce((a, t) => a + t.coins, 0);
ok(wd && wd.seed === seed2 && fbSum + bank.status().pool === TOTAL && fbSum > 0, `новая сессия: банк ◉${fbSum} выпал в welcome (${fb.length} клад(ов))` + (bank.status().pool ? `, не влезло ◉${bank.status().pool}` : ''));
checkSites(R.room.world, fb, 'выпуск на старте сессии');
ok(bank.status().released === fbSum, `выпущено ◉${bank.status().released}`);

console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
