// node 3d/test-t1678-unsolicited.mjs — t1678u: a payment the game did NOT request (re-sent / "repeat" in Xaman, duplicate of a paid
// or refunded request, late after the request window) is held for crew review: no seat, no refund, no session start.
import { createTicketDesk, LLS_SLACK } from '../xahau/desk.mjs';
import { createTicketSeats } from '../xahau/ticket-seats.mjs';
import { createPoolAccounting } from '../xahau/pool-accounting.mjs';
import { createReceiptReview } from '../xahau/receipt-review.mjs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let fail = 0, pass = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); c ? pass++ : fail++; };
const POOL = 'rTESTNETPOOLAAAAAAAAAAAAAAAAA', HUNTER = 'rTESTPLAYERBBBBBBBBBBBBBBBBBB', WRONG = 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx';
const cfg = { live: true, network: 'testnet', networkId: 21338, rpc: 'mock', pool: POOL, ticketDrops: '10000000', price: 10, dropsPerCoin: '1000000' };
let hn = 0; const H = () => (++hn).toString(16).toUpperCase().padStart(64, 'B');
const raw = ({ hash = H(), account, amount = '10000000', tag, ledger, lls }) => ({ hash, ledger_index: ledger, validated: true, TransactionType: 'Payment', Account: account, Destination: POOL, Amount: amount, ...(tag == null ? {} : { DestinationTag: tag }), ...(lls == null ? {} : { LastLedgerSequence: lls }), NetworkID: 21338, Flags: 0,
  meta: { TransactionResult: 'tesSUCCESS', delivered_amount: amount, AffectedNodes: [{ ModifiedNode: { LedgerEntryType: 'AccountRoot', FinalFields: { Account: POOL, Balance: '410000000' }, PreviousFields: { Balance: '400000000' } } }] } });
const proofOf = r => ({ hash: r.hash, ledger: r.ledger_index, delta: '10000000', tx: r, meta: r.meta });
function harness() {
  const dir = mkdtempSync(join(tmpdir(), 't1678-'));
  const f = { seats: join(dir, 's.json'), acc: join(dir, 'a.json'), pend: join(dir, 'p.json'), review: join(dir, 'r.json') };
  writeFileSync(f.acc, JSON.stringify({ v: 1, pool: POOL, anchor: { ledger: 13900000, balance: '400000000' }, events: {}, holds: {}, scan: null, status: 'ready', lastError: null }));
  const seats = createTicketSeats({ file: f.seats }); const session = 'rnd:test#7'; seats.bind(session, { seed: 'rnd:test' });
  const rpc = async m => { if (m === 'account_info') return { validated: true, ledger_index: 13910000, account_data: { Balance: '400000000' } }; throw Error('rpc ' + m); };
  const accounting = createPoolAccounting({ file: f.acc, pool: POOL, rpc });
  const payloads = new Map(); let n = 0; const txs = new Map();
  const xumm = { createPayload: async txjson => { const uuid = 'u-' + (++n); payloads.set(uuid, { txjson, meta: { signed: false } }); return { uuid, web: 'w', qr: 'q', deeplink: 'd' }; }, getPayload: async u => payloads.get(u), deletePayload: async () => ({ result: { cancelled: true } }) };
  const rv = createReceiptReview({ file: f.review }); const sent = [], unmatched = [], receipts = [];
  const desk = createTicketDesk({ cfg, xumm, fetchTx: async h => { if (!txs.has(h)) { const e = Error('nf'); e.code = 'txnNotFound'; throw e; } return txs.get(h); },
    submit: async tx => { sent.push(tx); return { ok: false, result: 'test-no-send' }; }, log: () => {}, pollMs: 1e9, expireMs: 120000, seats, accounting, pendingFile: f.pend, review: rv, staff: [] });
  desk.setUnmatchedHandler(x => unmatched.push(x));
  desk.setReceiptHandler(async rec => { receipts.push(rec); const d = seats.claim(rec); if (['accepted', 'consumed'].includes(d.status)) desk.acceptReceipt(rec); });
  return { desk, seats, payloads, txs, sent, unmatched, receipts, rv, session };
}
const sign = (h, uuid, r, account) => { h.txs.set(r.hash, r); Object.assign(h.payloads.get(uuid), { meta: { signed: true }, response: { txid: r.hash, account } }); };
// A. captain's case: request #1 signed by the WRONG account (refunded), request #2 paid by the hunter, then the hunter "repeats" the payment in Xaman
{
  const h = harness(); await h.desk.accounting.ensure();
  const o1 = await h.desk.offer({ address: HUNTER, session: h.session, kind: 'ticket' }); const p1 = h.payloads.get(o1.uuid), max1 = p1.txjson.LastLedgerSequence;
  const w = raw({ account: WRONG, tag: p1.txjson.DestinationTag, ledger: max1 - 50, lls: max1 }); sign(h, o1.uuid, w, WRONG);
  await h.desk.pull(o1.uuid);
  const o2 = await h.desk.offer({ address: HUNTER, session: h.session, kind: 'ticket' }); const p2 = h.payloads.get(o2.uuid), max2 = p2.txjson.LastLedgerSequence;
  ok(p1.txjson.DestinationTag === p2.txjson.DestinationTag, 'fixture: both requests of the same hunter/session carry the same tag');
  const good = raw({ account: HUNTER, tag: p2.txjson.DestinationTag, ledger: max2 - 40, lls: max2 }); sign(h, o2.uuid, good, HUNTER);
  const rec = await h.desk.pull(o2.uuid); await h.desk._classifyLedgerRow(good, proofOf(good));
  ok(rec && rec.tx === good.hash, 'the requested payment is credited');
  const before = h.receipts.length, sentBefore = h.sent.length;
  const rep = raw({ account: HUNTER, tag: p2.txjson.DestinationTag, ledger: max2 + 150, lls: max2 + 170 });
  await h.desk._classifyLedgerRow(rep, proofOf(rep));
  ok(h.receipts.length === before, 'repeated payment (same tag, inside the slack window) is NOT credited / no seat');
  ok(h.rv.get(rep.hash)?.status === 'held' && h.unmatched.at(-1)?.hash === rep.hash, 'repeated payment is held for crew review: ' + (h.rv.get(rep.hash)?.reason));
  ok(h.sent.length === sentBefore, 'no automatic refund for the repeated payment');
  await h.desk._classifyLedgerRow(rep, proofOf(rep)); ok(h.unmatched.filter(x => x.hash === rep.hash).length === 1, 'replay of the held payment is idempotent');
}
// B. no request ever issued for this sender
{
  const h = harness(); await h.desk.accounting.ensure();
  const r = raw({ account: HUNTER, tag: 926049341, ledger: 13910010 }); await h.desk._classifyLedgerRow(r, proofOf(r));
  ok(h.receipts.length === 0 && h.rv.get(r.hash)?.status === 'held' && h.sent.length === 0, 'payment without any game request → review, no seat, no refund');
}
// C. open request + payment without tag within the window → still credited (manual within the open request)
{
  const h = harness(); await h.desk.accounting.ensure();
  const o = await h.desk.offer({ address: HUNTER, session: h.session, kind: 'ticket' }); const max = h.payloads.get(o.uuid).txjson.LastLedgerSequence;
  const r = raw({ account: HUNTER, ledger: max - 10 }); await h.desk._classifyLedgerRow(r, proofOf(r));
  ok(h.receipts.length === 1 && h.receipts[0].via === 'manual', 'manual payment while the game request is open is credited');
  const late = raw({ account: HUNTER, ledger: max + LLS_SLACK + 50 }); await h.desk._classifyLedgerRow(late, proofOf(late));
  ok(h.receipts.length === 1 && h.rv.get(late.hash)?.status === 'held', 'late payment after the request window → review');
}
// D. a normal signed request still works when the ledger row arrives first
{
  const h = harness(); await h.desk.accounting.ensure();
  const o = await h.desk.offer({ address: HUNTER, session: h.session, kind: 'ticket' }); const p = h.payloads.get(o.uuid), max = p.txjson.LastLedgerSequence;
  const r = raw({ account: HUNTER, tag: p.txjson.DestinationTag, ledger: max - 30, lls: max }); await h.desk._classifyLedgerRow(r, proofOf(r));
  ok(h.receipts.length === 1 && h.receipts[0].via === 'invoice', 'ledger-first receipt of an open request is credited');
  sign(h, o.uuid, r, HUNTER); const rec = await h.desk.pull(o.uuid); ok(rec && rec.tx === r.hash && h.receipts.length === 1, 'then the Xaman poll returns the same receipt (no double)');
}
console.log(`\n${pass} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
