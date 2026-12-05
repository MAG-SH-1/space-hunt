// node 3d/test-session-stats.mjs — статистика сессии для HUD (банк, собрано, вороны, наблюдатели)
// и выбор роли: наблюдатель (spectate) не получает билет, игрок в live получает youNeedTicket → ticket-offer.
import { createRequire } from 'node:module';
import { createRoom, ticketPrice } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const quiet = () => {};
const price = ticketPrice();

// ---- заглушка билетов: лобби → охота → лут ----
{
  const seed = 'rnd:stats00001111';
  const ravens = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const bank = createBank({ log: quiet }); bank.deposit(50, 'seed');
  const R = createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, timings: { lobbyMs: 3000, verifyMs: 1000, huntMs: 600000, extractMs: 1000 } });
  const A = peer(), B = peer(), S = peer();
  await R.join(A, { address: ravens[0].address, seed });
  await R.join(B, { address: ravens[1].address, seed });
  await R.join(S, { address: ravens[2].address, seed, spectate: true });
  const ws = last(S, 'welcome');
  ok(ws.you.role === 'spectator' && !R.room.paid.has(ravens[2].address), 'наблюдатель в лобби: роль spectator, билет не взят');
  ok(!S.inbox.some(m => m.t === 'ticket-offer'), 'наблюдателю окно билета не открывается');
  ok(ws.stats && ws.stats.ravens === 2 && ws.stats.spectators === 1 && ws.stats.expected && ws.stats.bank === 2 * price, `welcome.stats лобби: банк ◉${ws.stats && ws.stats.bank} (ожид.), вороны 2, наблюдатели 1`);
  const sa = last(A, 'stats');
  ok(sa && sa.ravens === 2 && sa.spectators === 1, 'A получил обновление stats при входе наблюдателя');
  R.tick(R.room.phaseUntil); R.tick(R.room.phaseUntil);
  ok(R.room.phase === 'hunt', 'охота');
  const st = last(A, 'stats');
  const ticketCoins = [...R.room.treasures.values()].filter(t => t.fromTickets).reduce((a, t) => a + t.coins, 0);
  const bankCoins = [...R.room.treasures.values()].filter(t => t.fromBank).reduce((a, t) => a + t.coins, 0);
  ok(st && !st.expected && st.bank === ticketCoins + bankCoins && st.tickets === ticketCoins && st.collected === 0, `stats охоты: банк ◉${st && st.bank} = билеты ◉${ticketCoins} + выпуск ◉${bankCoins}, собрано 0`);
  ok(st.ravens === 2 && st.spectators === 1, 'в охоте: вороны = живые охотники, наблюдатель отдельно');
  // A лутает клад из пула билетов (охрану снимаем как будто сбита)
  const t = [...R.room.treasures.values()].find(x => x.fromTickets && x.coins > 0);
  const node = R.room.world.byAddr[t.address];
  t.guards = 0; Object.assign(R.room.peers.get(ravens[0].address), { x: node.x, y: node.y, z: node.z });
  R.handle(A, { t: 'loot', address: t.address });
  const st2 = last(B, 'stats');
  ok(st2 && st2.collected === t.coins0 && st2.bank === st.bank, `после лута собрано ◉${st2 && st2.collected} из ◉${st2 && st2.bank}`);
  ok(R.room.peers.get(ravens[0].address).looted === t.coins0, `«я собрал» A на сервере ◉${R.room.peers.get(ravens[0].address).looted} (welcome.you.looted)`);
  R.handle(B, { t: 'died', cargo: 0 });
  const st3 = last(A, 'stats');
  ok(st3 && st3.ravens === 1 && st3.spectators === 2, 'гибель охотника: ворон −1, наблюдатель +1');
  ok(R.info().stats && R.info().stats.collected === t.coins0, '/api/hunt-room info() отдаёт stats');
  R.endSession('timeout');
}

// ---- live-билеты: наблюдатель не получает youNeedTicket, игрок — получает и может запросить offer ----
{
  const seed = 'rnd:stats0000live';
  const ravens = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const offers = [];
  const tickets = {
    live: true, drops: '10000000', pool: 'rPool', network: 'testnet', mode: 'payment',
    lookup() { return null; }, remember() {}, admit(rec) { rec.admitted = true; },
    refundTicket() { return Promise.resolve({ ok: true }); }, planPayouts: r => r, payoutAll: r => Promise.resolve(r),
    offer: async ({ address, kind }) => { offers.push([address, kind]); return { uuid: 'u1', web: 'w', qr: 'q_q.png', deeplink: 'xumm://x', kind }; },
  };
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets, timings: { lobbyMs: 3000, verifyMs: 1000, huntMs: 60000, extractMs: 1000 } });
  const P = peer(), S = peer();
  await R.join(S, { address: ravens[0].address, seed, spectate: true });
  await R.join(P, { address: ravens[1].address, seed });
  const wsS = last(S, 'welcome'), wsP = last(P, 'welcome');
  ok(wsS.you.role === 'spectator' && wsS.youNeedTicket === false, 'live: наблюдатель — youNeedTicket=false (клиент билет не откроет)');
  ok(wsP.you.role === 'spectator' && wsP.youNeedTicket === true, 'live: игрок без оплаты — youNeedTicket=true');
  ok(wsP.stats.ravens === 1 && wsP.stats.spectators === 1 && wsP.stats.paid === 0, 'live лобби: выбравший «Игрок» считается вороном, наблюдатель — наблюдателем');
  await new Promise(r => setTimeout(r, 10));
  ok(offers.length === 0, 'без ticket-request касса не дёргается');
  R.handle(P, { t: 'ticket-request', kind: 'ticket' });
  await new Promise(r => setTimeout(r, 20));
  ok(offers.length === 1 && offers[0][1] === 'ticket' && last(P, 'ticket-offer'), 'игрок запросил — ticket-offer пришёл');
  R.notePayment({ tx: 'T1', address: ravens[1].address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false });
  const st = last(S, 'stats');
  ok(st && st.paid === 1 && st.ravens === 1 && st.bank === price, `оплата: банк ◉${st && st.bank} (ожид.), оплат 1`);
}

console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
