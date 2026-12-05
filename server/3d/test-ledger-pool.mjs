// node 3d/test-ledger-pool.mjs — пул ВСЕГДА с леджера (капитан MAG, 2026-10-30):
// LIVE: базовые клады мира не на карте; банк выпускается только в пределах баланса пула − резерв − долги;
// трюм не больше выданного сервером лута; выплата урезается до пула; tecUNFUNDED — финал без автоповтора.
import { createRequire } from 'node:module';
import { createRoom, ticketPrice, hullMaxFor, nftShipHp, baseShipHp } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
import { createTicketDesk } from '../xahau/desk.mjs';
import { createPayoutQueue } from '../xahau/payout-queue.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
const quiet = () => {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const price = ticketPrice();
let ledgerDrops = '50000000', ledgerDown = false;
globalThis.fetch = async (url, init) => {
  if (ledgerDown) throw new Error('fetch failed');
  const b = JSON.parse(init.body);
  if (b.method === 'account_info') return { ok: true, json: async () => ({ result: { account_data: { Balance: ledgerDrops }, ledger_index: 1 } }) };
  return { ok: true, json: async () => ({ result: {} }) };
};
const mkTickets = (openItems = []) => ({
  live: true, drops: '10000000', pool: 'rPool', rpc: 'http://ledger.test', network: 'testnet', mode: 'payment',
  queue: { open: () => openItems },
  lookup() { return null; }, remember() {}, admit(rec) { rec.admitted = true; },
  refundTicket() { return Promise.resolve({ ok: true }); }, planPayouts: r => r, payoutAll: r => Promise.resolve(r),
  offer: async () => ({ uuid: 'u' }),
});
async function liveSession({ seed, bankCoins, drops, down = false, owed = [] }) {
  ledgerDrops = drops; ledgerDown = down;
  const ravens = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const bank = createBank({ log: quiet }); if (bankCoins) bank.carry(bankCoins, 1, 'phantom');
  const R = createRoom({ loadWorld, bank, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets: mkTickets(owed), timings: { lobbyMs: 1000, verifyMs: 1000, huntMs: 600000, extractMs: 1000 } });
  const A = peer(), B = peer();
  await R.join(A, { address: ravens[0].address, seed });
  await R.join(B, { address: ravens[1].address, seed });
  const lobbyLoot = [...R.room.treasures.values()].reduce((a, t) => a + t.coins, 0);
  R.notePayment({ tx: 'T1', owner: A.cid, address: ravens[0].address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false });
  R.notePayment({ tx: 'T2', owner: B.cid, address: ravens[1].address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false });
  R.tick(R.room.phaseUntil); await sleep(30); R.tick(R.room.phaseUntil);
  return { R, A, B, ravens, bank, lobbyLoot };
}

// 1) пул 50 XAH, резерв 10 → покрытие ◉40; билеты 2×10; фантом банка ◉977 → выпуск ≤ ◉20, остальное аннулировано
{
  const { R, A, ravens, bank, lobbyLoot } = await liveSession({ seed: 'rnd:ledger0000001', bankCoins: 977, drops: '50000000' });
  ok(lobbyLoot > 0 && lobbyLoot <= 40, `LIVE лобби: клад из пула леджера сразу в лобби ◉${lobbyLoot} (≤ 50 − резерв 10)`);
  ok([...R.room.treasures.values()].every(t => t.fromTickets || t.fromBank), 'LIVE лобби: только обеспеченные клады (без базового POOL мира)');
  ok(R.room.phase === 'hunt', 'охота началась');
  const all = [...R.room.treasures.values()];
  const tick = all.filter(t => t.fromTickets).reduce((a, t) => a + t.coins, 0);
  const rel = all.filter(t => t.fromBank).reduce((a, t) => a + t.coins, 0);
  const bare = all.filter(t => !t.fromTickets && !t.fromBank).reduce((a, t) => a + t.coins, 0);
  ok(tick + rel === 40, `пул леджера на карте ◉${tick + rel} (билеты уже на пуле — не сверху)`);
  ok(bare === 0, `голых кладов мира ◉${bare}`);
  ok(tick + rel <= 40, `карта ◉${tick + rel} ≤ пул леджера 50 − резерв 10 = ◉40`);
  ok(bank.status().pool === 0 && bank.status().voided >= 937, `фантом банка аннулирован ◉${bank.status().voided}, в банке ◉${bank.status().pool}`);
  const st = last(A, 'stats');
  ok(st && st.bankSource === 'ledger' && st.bank === 50 && st.ledgerAvail === 40, `HUD: банк сессии ◉${st && st.bank} с леджера, покрытие ◉${st && st.ledgerAvail}`);
  // трюм: клиент шлёт 999 — сервер не верит
  const pA = R.room.peers.get(ravens[0].address);
  R.handle(A, { t: 'state', x: pA.x, y: pA.y, z: pA.z, hp: 150, max: 150, cargo: 999, alive: true });
  ok(pA.cargo === 0, `трюм от клиента ◉999 → сервер ◉${pA.cargo}`);
  // клад, которого нет на сервере (клиентский сид) — 0 монет
  const fake = R.room.world.nodes.find(n => !R.room.treasures.has(n.address) && n.address !== ravens[0].address);
  R.handle(A, { t: 'loot', address: fake.address, coins: 500 });
  const lt = A.inbox.filter(m => m.t === 'looted').pop();
  ok(lt && lt.coins === 0, `локальный клад без сервера → ◉${lt && lt.coins}`);
  // настоящий лут → трюм → выгрузка
  const t = all.find(x => (x.fromTickets || x.fromBank) && x.coins > 0); const node = R.room.world.byAddr[t.address];
  t.guards = 0; Object.assign(pA, { x: node.x, y: node.y, z: node.z });
  const got = t.coins; R.handle(A, { t: 'loot', address: t.address });
  const home = R.room.world.byAddr[ravens[0].address];
  R.handle(A, { t: 'state', x: home.x + 5, y: home.y, z: home.z, hp: 150, max: 150, cargo: got + 1000, alive: true });
  ok(pA.cargo === got, `после лута ◉${got} трюм = ◉${pA.cargo} (не ◉${got + 1000})`);
  R.handle(A, { t: 'unload' });
  ok(pA.balance === got && pA.held === 0, `выгрузка: баланс ◉${pA.balance}`);
  const before = bank.status().pool;
  const end = R.endSession('timeout');
  const funded = all.filter(x => x.fromTickets || x.fromBank).reduce((a, x) => a + 0, 0);
  ok(end.banked <= 40 - got && bank.status().pool - before === end.banked, `конец: в банк ◉${end.banked} (только обеспеченные)`);
  void funded;
}
// 2) леджер недоступен → банк не выпускается, только билеты
{
  const { R, bank } = await liveSession({ seed: 'rnd:ledger0000002', bankCoins: 300, drops: '50000000', down: true });
  const rel = [...R.room.treasures.values()].filter(t => t.fromBank).reduce((a, t) => a + t.coins, 0);
  ok(R.room.phase === 'hunt' && rel === 0, `нет связи с леджером → выпуск банка ◉${rel}`);
  const tk = [...R.room.treasures.values()].filter(t => t.fromTickets).reduce((a, t) => a + t.coins, 0);
  ok(tk === 2 * price, `нет связи с леджером → на карте только билеты ◉${tk}`);
  ok(bank.status().pool === 300 && ![...R.room.treasures.values()].some(t => t.fromBank), 'нет леджера → банк не выпускается (ждёт покрытия, на карту не идёт)');
  R.endSession('timeout');
}
// 3) долги очереди выплат уменьшают покрытие
{
  const { R } = await liveSession({ seed: 'rnd:ledger0000003', bankCoins: 500, drops: '100000000', owed: [{ balance: 60, status: 'pending' }] });
  const sum = [...R.room.treasures.values()].reduce((a, t) => a + t.coins, 0);
  ok(sum <= 100 - 10 - 60, `пул 100 − резерв 10 − долг 60 → на карте ◉${sum} ≤ ◉30`);
  R.endSession('timeout');
}
// 3b) капитан t627u: банк пуст, пул 891 XAH → клад из пула сразу в лобби; билет пополнил леджер → доливка; в охоте — без доливки
{
  ledgerDrops = '891000000'; ledgerDown = false;
  const seed = 'rnd:ledger0000005';
  const ravens = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const R = createRoom({ loadWorld, bank: createBank({ log: quiet }), log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: false, tickets: mkTickets(), timings: { lobbyMs: 1000, verifyMs: 1000, huntMs: 600000, extractMs: 1000 } });
  const A = peer(); await R.join(A, { address: ravens[0].address, seed });
  const sum = () => [...R.room.treasures.values()].reduce((a, t) => a + Math.max(0, t.coins), 0);
  const lobby = sum(), jp = [...R.room.treasures.values()].filter(t => t.jackpot);
  ok(lobby === 881 && R.room.treasures.size >= 5 && jp.length === 1 && jp[0].guardHp === 500, `пул 891 − резерв 10 → в лобби ◉${lobby} · кладов ${R.room.treasures.size} · джекпот ◉${jp[0] && jp[0].coins} (охрана ${jp[0] && jp[0].guardHp} HP)`);
  ledgerDrops = '901000000'; await R.refreshLedgerPool(true); R.tick(Date.now());
  ok(sum() === 891, `билет +10 XAH на пуле → доливка, на карте ◉${sum()}`);
  const cl = A.inbox.filter(m => m.t === 'clock' && m.treasures).pop();
  ok(cl && cl.treasures.reduce((a, t) => a + t.coins, 0) === 891, 'клиенты получили обновлённую карту кладов (clock + treasures)');
  R.notePayment({ tx: 'T9', owner: A.cid, address: ravens[0].address, session: R.room.session, kind: 'ticket', drops: '10000000', admitted: false });
  R.tick(R.room.phaseUntil); await sleep(30); R.tick(R.room.phaseUntil);
  ok(R.room.phase === 'hunt' && sum() === 891, `старт охоты: ◉${sum()} (без двойного счёта билета)`);
  ledgerDrops = '1001000000'; await R.refreshLedgerPool(true); R.tick(Date.now());
  ok(sum() === 891, `в охоте пул вырос — клад не доливается (◉${sum()})`);
  R.endSession('timeout');
}
// 4) NFT-корпус: HP = броня карточки
ok(nftShipHp(3) === 118 && hullMaxFor('rX', 3) === 118, `Scarab #3: HP ${hullMaxFor('rX', 3)} = броня 118`);
ok(hullMaxFor('rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', 0) === 86 && hullMaxFor('rX', 0) === 86 && baseShipHp({ BASE_SHIP_HP: 'legacy' }) === 0, 'без NFT: база Needlefly 86 у всех (капитан тоже); BASE_SHIP_HP=legacy — откат');
{
  const seed = 'rnd:ledger0000004';
  const ravens = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const asked = [];
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: true,
    shipOwnership: async (addr) => { asked.push(addr); return { ok: true, ids: addr === ravens[0].address ? [3] : [] }; } });
  const A = peer();
  await R.join(A, { address: ravens[0].address, seed, nft: 3 });
  const pA = R.room.peers.get(ravens[0].address);
  ok(pA.max === 118, `сервер: вход на Scarab → max ${pA.max}`);
  R.handle(A, { t: 'state', x: pA.x, y: pA.y, z: pA.z, hp: 164, max: 164, cargo: 0, nft: 3, alive: true });
  ok(pA.max === 118 && pA.hp <= 118, `клиент прислал 164 → сервер ${pA.hp}/${pA.max}`);
  ok(asked.includes(ravens[0].address), 'сервер проверил NFT по адресу ворона');
  // чужой корпус (#7 не в кошельке) — сервер не верит клиенту: остаётся Scarab
  R.handle(A, { t: 'state', x: pA.x, y: pA.y, z: pA.z, hp: 118, max: 999, cargo: 0, nft: 7, alive: true });
  await sleep(10);
  ok(pA.nft === 0 && pA.max === hullMaxFor(ravens[0].address, 0) && A.inbox.some(m => m.t === 'hull' && m.denied === 7), `чужой #7 → обычный ${pA.nft}/${pA.max}`);
  // второй ворон без NFT просит #3 при входе → обычный корабль + hull denied
  const B = peer();
  await R.join(B, { address: ravens[1].address, seed, nft: 3 });
  const pB = R.room.peers.get(ravens[1].address);
  ok(pB.nft === 0 && pB.max === hullMaxFor(ravens[1].address, 0) && B.inbox.some(m => m.t === 'hull' && m.denied === 3 && m.why === 'not-owned'), `без NFT вход на #3 → ${pB.nft}/${pB.max}`);
  R.endSession('timeout');
}
// нет проверки (shipOwnership не подключён) → NFT не даём; SHIP_OWN_STUB=all → даём
{
  const seed = 'rnd:ledger0000005';
  const ravens = C.buildWorld(structuredClone(sm), { seed }).ravens;
  const R = createRoom({ loadWorld, log: quiet, send: (p, m) => p.inbox.push(m), skipLobby: true });
  const A = peer();
  await R.join(A, { address: ravens[0].address, seed, nft: 3 });
  ok(R.room.peers.get(ravens[0].address).nft === 0, 'без проверки леджера корпус не даётся');
  process.env.SHIP_OWN_STUB = 'all';
  const v = await R.verifyHull(ravens[0].address, 5); delete process.env.SHIP_OWN_STUB;
  ok(v.nft === 5, 'SHIP_OWN_STUB=all → корпус разрешён (dev)');
  R.endSession('timeout');
}

const RA = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', RB = 'rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp';
// ---- касса: выплата ≤ пул леджера, tecUNFUNDED — финал ----
{
  const cfg = { pool: 'rTESTNETPOOLAAAAAAAAAAAAAAAAA', networkId: 21338, dropsPerCoin: '1000000', price: 10, ticketDrops: '10000000', rpc: null };
  const sent = [];
  let bal = 100_000_000n;
  const q = createPayoutQueue(null);
  const desk = createTicketDesk({ cfg, xumm: {}, payoutQueue: q, log: quiet, poolBalance: async () => { if (bal == null) throw new Error('Connection failed.'); return bal; }, reserveDrops: 10_000_000n,
    submit: async tx => { sent.push(tx.Amount); return { ok: true, txid: 'H' + sent.length, result: 'tesSUCCESS' }; } });
  const r1 = await desk.payoutAll([{ address: RA, balance: 1015 }], 's1');
  ok(sent[0] === '90000000' && r1[0].ok && q.all()[0].requested === 1015, `выплата ◉1015 при пуле 100 − резерв 10 → отправлено ${sent[0]} drops`);
  bal = null;
  const r2 = await desk.payoutAll([{ address: RB, balance: 5 }], 's2');
  ok(sent.length === 1 && !r2[0].ok && q.get('s2|' + RB).status !== 'done' && q.open().length === 1, 'нет связи с леджером — не платим вслепую, ждём повтор');
  bal = 5_000_000n;
  const r3 = await desk.flushPending();
  ok(sent.length === 1 && q.get('s2|' + RB).status === 'unfunded' && q.open().length === 0, `пул ≤ резерва → unfunded, без автоповтора (${r3.length})`);
}
{
  const cfg = { pool: 'rTESTNETPOOLAAAAAAAAAAAAAAAAA', networkId: 21338, dropsPerCoin: '1000000', price: 10, ticketDrops: '10000000', rpc: null };
  let n = 0; const q = createPayoutQueue(null);
  const desk = createTicketDesk({ cfg, xumm: {}, payoutQueue: q, log: quiet, poolBalance: async () => 500_000_000n,
    submit: async () => { n++; return { ok: false, txid: 'X', result: 'tecUNFUNDED_PAYMENT' }; } });
  await desk.payoutAll([{ address: RA, balance: 20 }], 's3');
  await desk.flushPending(); await desk.flushPending();
  ok(n === 1 && q.get('s3|' + RA).status === 'unfunded' && !q.open().length, `tecUNFUNDED_PAYMENT → unfunded, отправок ${n} (нет бесконечных повторов)`);
}

console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
