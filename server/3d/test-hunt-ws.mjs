// node 3d/test-hunt-ws.mjs — смоук онлайн-охоты: OFFLINE-сервер, два ворона, чужак, PvP, клад, охрана.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const WebSocket = require('../node_modules/ws');
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json'); let W = C.buildWorld(sm);
const port = 8097 + Math.floor(Math.random() * 50);
const srv = spawn(process.execPath, ['serve.mjs', String(port)], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', SKIP_LOBBY: '1', LIVE_TICKETS: '0', BANK_FILE: join(mkdtempSync(join(tmpdir(), 'huntws-')), 'bank.json') } });
let out = ''; srv.stdout.on('data', d => out += d); srv.stderr.on('data', d => out += d);
await new Promise(r => setTimeout(r, 900));
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/hunt`), inbox = [];
  ws.on('message', d => inbox.push(JSON.parse(d)));
  const wait = (t, f = () => true, ms = 3000) => new Promise((res, rej) => { const t0 = Date.now(); (function poll() { const i = inbox.findIndex(m => m.t === t && f(m)); if (i >= 0) return res(inbox.splice(i, 1)[0]); if (Date.now() - t0 > ms) return rej(new Error('timeout ' + t)); setTimeout(poll, 20); })(); });
  return { ws, inbox, wait, send: m => ws.send(JSON.stringify(m)), open: new Promise(r => ws.on('open', r)) };
}
try {
  // вселенная комнаты — серверная: пустой сектор → новый сид при каждом запросе; клиент строит мир по нему
  const h0 = await (await fetch(`http://127.0.0.1:${port}/api/hunt-room`)).json(), h0b = await (await fetch(`http://127.0.0.1:${port}/api/hunt-room`)).json();
  ok(C.isRandomSeed(h0.seed) && h0.online === 0 && h0.seed !== h0b.seed, 'пустой сектор: /api/hunt-room выдаёт новый случайный сид');
  W = C.buildWorld(sm, { seed: h0.seed });
  const [ra, rb] = W.ravens, stranger = W.nodes.find(n => n.type !== 'raven' && n.type !== 'eye');
  const X = client(); await X.open; X.send({ t: 'join', address: stranger.address, seed: W.seed, mode: 'funding' });
  const rj = await X.wait('reject'); ok(/ворон/.test(rj.reason), 'не-ворон отклонён: ' + rj.reason);
  const A = client(); await A.open; A.send({ t: 'join', address: ra.address, seed: W.seed, mode: 'funding' });
  const wa = await A.wait('welcome'); ok(wa.seed === h0.seed, 'первый вошедший задал вселенную комнаты');
  const h1 = await (await fetch(`http://127.0.0.1:${port}/api/hunt-room`)).json(); ok(h1.seed === h0.seed && h1.online === 1, 'пока ворон в секторе — refresh получает ту же вселенную');
  const jp0 = wa.treasures.find(t => t.jackpot);
  // t916u рычаг 2: пул < C.JACKPOT_MIN_POOL (100◉) — джекпот не выделяется; выше — корпус ×clamp(2..10, ◉/10)
  const tk = wa.treasures.filter(t => t.fromTickets), tkSum = tk.reduce((a, t) => a + t.coins, 0);
  ok(wa.treasures.length >= W.treasures.length && (tkSum < C.JACKPOT_MIN_POOL ? !jp0 : jp0 && jp0.guardHp === C.GUARD_HP * C.jackpotGuardHpX(jp0.coins)), `welcome A: кладов ${wa.treasures.length} (база ${W.treasures.length}), билеты ◉${tkSum}, джекпот ${jp0 ? jp0.guardHp + ' HP' : 'нет (пул < ' + C.JACKPOT_MIN_POOL + ')'}`);
  const B = client(); await B.open; B.send({ t: 'join', address: rb.address, seed: W.seed, mode: 'funding' });
  const wb = await B.wait('welcome'); ok(wb.peers.length === 1 && wb.peers[0].address === ra.address, 'B видит A в welcome');
  await A.wait('peer', m => m.address === rb.address); ok(true, 'A узнал о входе B');
  // встреча в открытом космосе (далеко от домов и Eye)
  const tr = W.treasures[0], P = { x: tr.x + 400, y: tr.y, z: tr.z };
  A.send({ t: 'state', ...P, yaw: 0, hp: 150, max: 150, cargo: 0, alive: true });
  B.send({ t: 'state', x: P.x + 50, y: P.y, z: P.z, yaw: 0, hp: 150, max: 150, cargo: 33, alive: true });
  await B.wait('peer', m => m.address === ra.address && m.alive); await A.wait('peer', m => m.address === rb.address && m.alive);
  A.send({ t: 'fire', ...P, dx: 1, dy: 0, dz: 0 }); const f = await B.wait('fire'); ok(f.from === ra.address, 'залп A ретранслирован B');
  A.send({ t: 'hit', target: rb.address, dmg: 999 }); const h = await B.wait('hurt'); ok(h.hp === 76 && h.dmg === 10, `урон срезан до 10: hp ${h.hp}`);
  for (let i = 0; i < 14; i++) { A.send({ t: 'hit', target: rb.address, dmg: 10 }); await new Promise(r => setTimeout(r, 130)); }
  const k = await B.wait('kill', () => true, 4000); ok(k.target === rb.address && k.by === ra.address && k.cargo === 33, `B сбит A, трюм ◉${k.cargo} обнулён`);
  // правило сессии: сбитый B выбыл до следующей сессии — «Начать» / переподключение не воскрешают
  await B.wait('locked'); ok(true, 'B получил locked (ждёт следующую сессию)');
  B.send({ t: 'state', x: rb.x + 30, y: rb.y, z: rb.z, hp: 150, max: 150, cargo: 0, alive: true });   // попытка «Начать» снова
  await new Promise(r => setTimeout(r, 200));
  ok(!A.inbox.some(m => m.t === 'peer' && m.address === rb.address && m.alive), 'state alive от выбывшего B игнорируется');
  B.ws.close(); await A.wait('gone', m => m.address === rb.address);
  const B2 = client(); await B2.open; B2.send({ t: 'join', address: rb.address, seed: W.seed, mode: 'funding' });
  const rjd = await B2.wait('reject'); ok(rjd.code === 'session-dead', 'перезаход B в ту же сессию отклонён: ' + rjd.reason);
  // третий ворон Cc — безопасная зона: Cc дома, A подлетает ≤200 — урона нет
  const rc = W.ravens[2];
  const Cc = client(); await Cc.open; Cc.send({ t: 'join', address: rc.address, seed: W.seed, mode: 'funding' }); await Cc.wait('welcome');
  Cc.send({ t: 'state', x: rc.x + 30, y: rc.y, z: rc.z, hp: 150, max: 150, cargo: 0, alive: true });
  A.send({ t: 'state', x: rc.x + 150, y: rc.y, z: rc.z, hp: 150, max: 150, cargo: 0, alive: true });
  await new Promise(r => setTimeout(r, 200)); A.inbox.length = 0;
  A.send({ t: 'hit', target: rc.address, dmg: 10 }); const ms = await A.wait('miss'); ok(ms.why === 'safe', 'в безопасной зоне ворона урона нет');
  // охрана и клад
  A.send({ t: 'state', x: tr.x + 20, y: tr.y, z: tr.z, hp: 150, cargo: 0, alive: true });
  A.send({ t: 'guard', address: tr.address, guards: 0 }); const g = await Cc.wait('guards', m => m.address === tr.address); ok(g.guards === 0, 'сбитая охрана синхронизирована');
  Cc.send({ t: 'state', x: tr.x - 20, y: tr.y, z: tr.z, hp: 150, cargo: 0, alive: true }); await new Promise(r => setTimeout(r, 150));
  A.send({ t: 'loot', address: tr.address }); Cc.send({ t: 'loot', address: tr.address });
  const la = await A.wait('looted'); const lb = await Cc.wait('looted'); const den = await Cc.wait('lootDenied');
  ok(la.by === ra.address && lb.by === ra.address && la.coins === tr.treasure.coins && den.why === 'empty', `клад ◉${la.coins} достался одному (A), Cc отказ`);
  // дубль адреса — старое окно выкинуто
  const A2 = client(); await A2.open; A2.send({ t: 'join', address: ra.address, seed: W.seed });
  await A.wait('kicked'); await A2.wait('welcome'); ok(true, 'дубль адреса: старое подключение выкинуто (сессия не кончилась)');
  // все живые гибнут → сессия окончена, остаток кладов в банк
  const leftCoins = wa.treasures.reduce((a, t) => a + (t.local ? 0 : t.coins), 0) - la.coins;
  Cc.send({ t: 'died', cargo: 0 }); await Cc.wait('locked');
  A2.send({ t: 'died', cargo: 0 });
  const se = await A2.wait('session-end'); const se2 = await Cc.wait('session-end');
  ok(se.reason === 'wipe' && se.banked === leftCoins && se2.banked === leftCoins, `все погибли → session-end, остаток ◉${se.banked} (ожидалось ◉${leftCoins}) в банк`);
  const h2 = await (await fetch(`http://127.0.0.1:${port}/api/hunt-room`)).json(); ok(h2.online === 0 && h2.seed !== h0.seed && h2.bank.queued >= leftCoins, `сессия окончена — новая вселенная, в очереди банка ◉${h2.bank.queued}`);
  // следующая сессия: погибший B снова может войти (новый билет), остаток кладов выпал на новой карте
  const B3 = client(); await B3.open; B3.send({ t: 'join', address: rb.address, seed: h2.seed, mode: 'funding' });
  const wb3 = await B3.wait('welcome'); const fb = wb3.treasures.filter(t => t.fromBank).reduce((a, t) => a + t.coins, 0);
  ok(wb3.session && wb3.session !== wa.session && fb > 0, `новая сессия: B вошёл снова, из банка на карте ◉${fb}`);
  for (const c of [B2, Cc, A2, B3]) try { c.ws.close(); } catch (_) {}
  await new Promise(r => setTimeout(r, 300));
  // HTTP жив
  const r = await fetch(`http://127.0.0.1:${port}/api/starmap`); ok(r.ok && (await r.json()).nodes.length > 0, 'HTTP /api/starmap работает');
  const r2 = await fetch(`http://127.0.0.1:${port}/3d/`); ok(r2.ok, 'HTTP /3d/ работает');
  for (const c of [X, A]) try { c.ws.close(); } catch (_) {}
} catch (e) { ok(false, String(e.stack || e)); }
srv.kill(); await new Promise(r => setTimeout(r, 100));
console.log('--- лог сервера ---\n' + out.trim());
process.exit(fail ? 1 : 0);
