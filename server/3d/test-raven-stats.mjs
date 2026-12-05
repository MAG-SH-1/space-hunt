// node 3d/test-raven-stats.mjs — статистика ворона за все сессии из account_tx (xahau/history.mjs), без сети.
import { summarizeRavenTxs, fetchAccountTxs, createRavenStats } from '../xahau/history.mjs';
import { buildTicketPayload, buildPoolPayment } from '../xahau/memo.mjs';
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const POOL = 'rTESTNETPOOLAAAAAAAAAAAAAAAAA', ME = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh', OTHER = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const row = (tx, hash, res = 'tesSUCCESS', date = 800000000) => ({ validated: true, meta: { TransactionResult: res, delivered_amount: tx.Amount }, tx: { ...tx, hash, date } });
const t1 = row({ ...buildTicketPayload({ pool: POOL, drops: '10000000', networkId: 21338, session: 's1', address: ME, kind: 'ticket' }), Account: ME }, 'A1');
const t2 = row({ ...buildTicketPayload({ pool: POOL, drops: '10000000', networkId: 21338, session: 's2', address: ME, kind: 'next' }), Account: ME }, 'A2', 'tesSUCCESS', 800000100);
const rf = row(buildPoolPayment({ pool: POOL, to: ME, drops: '10000000', networkId: 21338, kind: 'refund', session: 's2', address: ME, extra: 'left-before-start' }), 'A3');
const po = row(buildPoolPayment({ pool: POOL, to: ME, drops: '37000000', networkId: 21338, kind: 'payout', session: 's1', address: ME, extra: '37' }), 'A4', 'tesSUCCESS', 800000200);
const failed = row({ ...buildTicketPayload({ pool: POOL, drops: '10000000', networkId: 21338, session: 's3', address: ME, kind: 'ticket' }), Account: ME }, 'A5', 'tecUNFUNDED_PAYMENT');
const plain = row({ TransactionType: 'Payment', Account: OTHER, Destination: ME, Amount: '5000000' }, 'A6');
const fake = row({ ...buildPoolPayment({ pool: POOL, to: ME, drops: '99000000', networkId: 21338, kind: 'payout', session: 's1', address: ME, extra: '99' }), Account: OTHER }, 'A7');
const s = summarizeRavenTxs([t1, t2, rf, po, failed, plain, fake, t1], { address: ME, pool: POOL, dropsPerCoin: '1000000' });
ok(s.tickets.count === 1 && s.tickets.xah === 10, 'билет на вход: 1 · 10 XAH (дубль hash и неуспешный tx не считаются)');
ok(s.next.count === 1 && s.spentXah === 20, 'потрачено на вход всего 20 XAH (ticket + next)');
ok(s.refunds.count === 1 && s.refunds.xah === 10, 'возврат 10 XAH');
ok(s.payouts.count === 1 && s.lootWithdrawnCoins === 37 && s.payouts.xah === 37, 'выплата клада ◉37 = 37 XAH; платёж «выплаты» не с пула отброшен');
ok(s.netXah === 27 && s.sessions === 2, `итог +27 XAH, сессий 2 (${s.netXah}, ${s.sessions})`);
ok(s.first && s.last && s.first < s.last && s.recent[0].hash === 'A4', 'даты первого/последнего платежа, свежие сверху');
const e = summarizeRavenTxs([], { address: ME, pool: POOL });
ok(e.spentXah === 0 && e.payouts.count === 0 && e.sessions === 0, 'пустая история — честные нули');

// постраничный account_tx + actNotFound
const pages = [{ transactions: [t1, t2], marker: 'm1' }, { transactions: [po] }];
let calls = 0;
const fetchImpl = async (url, init) => { const b = JSON.parse(init.body); calls++;
  if (b.params[0].account === OTHER) return { ok: true, json: async () => ({ result: { error: 'actNotFound' } }) };
  const pg = b.params[0].marker ? pages[1] : pages[0]; return { ok: true, json: async () => ({ result: pg }) }; };
const f = await fetchAccountTxs('http://rpc', ME, { fetchImpl });
ok(f.rows.length === 3 && f.complete && calls === 2, 'account_tx: 2 страницы по marker');
const nf = await fetchAccountTxs('http://rpc', OTHER, { fetchImpl });
ok(nf.notFound && nf.rows.length === 0, 'аккаунта нет в сети → notFound, пусто');
const rs = createRavenStats({ cfg: { rpc: 'http://rpc', network: 'testnet', networkId: 21338, pool: POOL, dropsPerCoin: '1000000' }, fetchImpl });
const v = await rs(ME);
ok(v.ok && v.source === 'chain:account_tx' && v.tickets.count === 1 && v.lootWithdrawnCoins === 37, '/api/raven-stats: ok, источник chain:account_tx');
ok((await rs('not-an-address')).error === 'bad-address', 'кривой адрес отклонён');
const bad = createRavenStats({ cfg: { rpc: 'http://rpc', pool: POOL }, fetchImpl: async () => { throw new Error('down'); } });
const vb = await bad(ME);
ok(!vb.ok && vb.error === 'down' && vb.tickets === undefined, 'RPC упал → ok:false без цифр');
// старые tx с мемо (до отказа) всё ещё читаются
const legacyMemo = (k) => [{ Memo: { MemoType: Buffer.from('hunt').toString('hex'), MemoData: Buffer.from(k).toString('hex') } }];
const old = row({ TransactionType: 'Payment', Account: POOL, Destination: ME, Amount: '4000000', DestinationTag: 5, Memos: legacyMemo('payout|s0|' + ME + '|4') }, 'L1');
const sl = summarizeRavenTxs([t1, po, old], { address: ME, pool: POOL, dropsPerCoin: '1000000' });
ok(!('Memos' in t1.tx) && !('Memos' in po.tx) && sl.payouts.count === 2 && sl.lootWithdrawnCoins === 41, 'новые tx без мемо (по тегу) + старые с мемо считаются вместе');
console.log(fail ? `\n${fail} FAIL` : '\nвсе проверки статистики ворона прошли'); process.exit(fail ? 1 : 0);
