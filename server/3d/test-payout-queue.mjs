// node 3d/test-payout-queue.mjs — очередь выплат на диске: рестарт serve не теряет выплату, дубля нет.
import { createTicketDesk } from '../xahau/desk.mjs';
import { createPayoutQueue } from '../xahau/payout-queue.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Wallet } from 'xrpl';

let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const pool = Wallet.generate().address, player = Wallet.generate().address;
const cfg = { live: true, pool, networkId: 21338, dropsPerCoin: '1000000', ticketDrops: '10000000', price: 10, rpc: null };
const file = join(mkdtempSync(join(tmpdir(), 'pq-')), 'pending-payouts.json');
const S = 'rnd:aa#1';
const desk = (submit, checkPaid = null) => createTicketDesk({ cfg, xumm: {}, fetchTx: async () => null, submit, checkPaid, payoutQueue: createPayoutQueue(file) });

// 1. сеть отвергла (tel*) — запись остаётся pending на диске
let calls = 0;
let rows = await desk(async () => { calls++; return { ok: false, txid: 'BAD' + calls, result: 'telINSUF_FEE_P', retryable: true }; }).payoutAll([{ address: player, balance: 136 }], S);
ok(!rows[0].ok && rows[0].queued && calls === 3, 'отказ сети: 3 попытки, выплата в очереди');
let disk = JSON.parse(readFileSync(file, 'utf8')).items;
ok(disk.length === 1 && disk[0].status === 'pending' && disk[0].drops === '136000000' && disk[0].id === S + '|' + player, 'на диске pending 136000000 drops');

// 2. «рестарт»: новый desk с тем же файлом сам доплачивает
calls = 0;
let checked = 0;
const d2 = desk(async (tx) => { calls++; return { ok: true, txid: 'GOOD', result: 'tesSUCCESS', to: tx.Destination }; }, async () => { checked++; return null; });
ok(d2.queue.open().length === 1, 'после рестарта очередь загружена');
rows = await d2.flushPending();
ok(rows[0].ok && rows[0].txid === 'GOOD' && calls === 1 && checked === 1, 'flush: проверка леджера, затем Payment tesSUCCESS');
disk = JSON.parse(readFileSync(file, 'utf8')).items;
ok(disk[0].status === 'done' && disk[0].txid === 'GOOD', 'на диске done + txid');

// 3. идемпотентность: та же сессия ещё раз — не платим
calls = 0;
const d3 = desk(async () => { calls++; return { ok: true, txid: 'DUP' }; });
rows = await d3.payoutAll([{ address: player, balance: 136 }], S);
ok(rows[0].why === 'already' && calls === 0, 'повтор payoutAll той же сессии — без второго Payment');
ok((await d3.flushPending()).length === 0, 'flush пуст после оплаты');

// 4. неизвестный исход (таймаут) → перед повтором леджер; там уже есть — done без Payment
const S2 = 'rnd:bb#2';
calls = 0;
await desk(async () => { calls++; return { ok: false, txid: 'T1', result: 'timeout', retryable: false }; }).payoutAll([{ address: player, balance: 5 }], S2);
ok(calls === 1 && createPayoutQueue(file).get(S2 + '|' + player).status === 'unknown', 'таймаут: одна попытка, статус unknown');
calls = 0;
ok((await desk(async () => { calls++; return { ok: true }; }).flushPending()).length === 0 && calls === 0, 'unknown моложе 2 мин — сразу не трогаем');
rows = await desk(async () => { calls++; return { ok: true, txid: 'X' }; }, async (it) => it.txids.includes('T1') ? 'T1' : null).flushPending({ now: Date.now() + 130000 });
ok(rows[0].ok && rows[0].txid === 'T1' && calls === 0, 'unknown: найдено в леджере — второй раз не платим');

// 5. леджер недоступен — не платим вслепую, остаётся в очереди
const S3 = 'rnd:cc#3';
const q = createPayoutQueue(file);
q.add({ session: S3, address: player, balance: 7, drops: '7000000' }); q.mark(S3 + '|' + player, 'sending');
const later = { now: Date.now() + 130000 };
calls = 0;
rows = await desk(async () => { calls++; return { ok: true, txid: 'Y' }; }, async () => { throw new Error('rpc down'); }).flushPending(later);
ok(calls === 0 && rows[0].why === 'check' && createPayoutQueue(file).get(S3 + '|' + player).status !== 'done', 'рестарт посреди отправки + леджер недоступен — ждём, без дубля');
rows = await desk(async () => { calls++; return { ok: true, txid: 'Y' }; }, async () => null).flushPending(later);
ok(calls === 1 && rows[0].ok, 'леджер ответил «нет» — доплата');

console.log(fail ? fail + ' FAIL' : 'все проверки очереди выплат OK');
process.exit(fail ? 1 : 0);
