// node 3d/test-t1274-payments.mjs — t1274u: Xaman LastLedgerSequence rewrite, manual payments, crew review list,
// carry-over to the next lobby, idempotency, and replay of Nathan's 3 real testnet payments (must stay refunded).
// No network: Xumm and RPC are mocked; the 3 real txs come from fixtures-t1274/nathan-txs.json (validated ledger JSON).
import { createTicketDesk, LLS_SLACK, MANUAL_GRACE } from '../xahau/desk.mjs';
import { createTicketSeats } from '../xahau/ticket-seats.mjs';
import { createPoolAccounting } from '../xahau/pool-accounting.mjs';
import { createReceiptReview } from '../xahau/receipt-review.mjs';
import { destinationTag } from '../xahau/memo.mjs';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let fail = 0, pass = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); c ? pass++ : fail++; };
const POOL = 'rTESTNETPOOLAAAAAAAAAAAAAAAAA';
const NATHAN = 'rTESTPLAYERAAAAAAAAAAAAAAAAAA';
const CAPTAIN = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
const OTHER = 'rTESTPLAYERBBBBBBBBBBBBBBBBBB';
const STRANGER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const cfg = { live: true, network: 'testnet', networkId: 21338, rpc: 'mock', pool: POOL, ticketDrops: '10000000', price: 10, dropsPerCoin: '1000000' };
let hn = 0; const H = () => (++hn).toString(16).toUpperCase().padStart(64, 'A');
function raw({ hash = H(), account, amount = '10000000', tag, ledger, lls, delivered = amount, flags = 0 }) {
  return { hash, ledger_index: ledger, validated: true, TransactionType: 'Payment', Account: account, Destination: POOL, Amount: amount, ...(tag == null ? {} : { DestinationTag: tag }), ...(lls == null ? {} : { LastLedgerSequence: lls }), NetworkID: 21338, Flags: flags,
    meta: { TransactionResult: 'tesSUCCESS', delivered_amount: delivered, AffectedNodes: [{ ModifiedNode: { LedgerEntryType: 'AccountRoot', FinalFields: { Account: POOL, Balance: '410000000' }, PreviousFields: { Balance: '400000000' } } }] } };
}
const proofOf = r => ({ hash: r.hash, ledger: r.ledger_index, delta: '10000000', tx: r, meta: r.meta });

function harness({ pendingRows = null, review = true, anchor = 13900000, ledger = 13910000, seatsInit = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 't1274-'));
  let cur = ledger;
  const files = { seats: join(dir, 'seats.json'), acc: join(dir, 'acc.json'), pend: join(dir, 'pend.json'), review: join(dir, 'review.json'), q: join(dir, 'q.json') };
  writeFileSync(files.acc, JSON.stringify({ v: 1, pool: POOL, anchor: { ledger: anchor, balance: '400000000' }, events: {}, holds: {}, scan: null, status: 'ready', lastError: null }));
  const seats = createTicketSeats({ file: files.seats });
  const session = 'rnd:test#1'; seats.bind(session, { seed: 'rnd:test' });
  if (seatsInit) seatsInit(seats, files);
  if (pendingRows) writeFileSync(files.pend, JSON.stringify({ v: 2, rows: pendingRows(seats), intents: [], recoveryCursor: 0, pollCursor: 0 }));
  const rpc = async (method) => { if (method === 'account_info') return { validated: true, ledger_index: cur, account_data: { Balance: '400000000' } }; throw Error('rpc ' + method); };
  const accounting = createPoolAccounting({ file: files.acc, pool: POOL, rpc });
  const payloads = new Map(); let n = 0; const txs = new Map();
  const xumm = { createPayload: async (txjson) => { const uuid = 'u-' + (++n); payloads.set(uuid, { txjson, meta: { signed: false } }); return { uuid, web: 'w', qr: 'q', deeplink: 'd' }; },
    getPayload: async uuid => payloads.get(uuid), deletePayload: async () => ({ result: { cancelled: true } }) };
  const rv = review ? createReceiptReview({ file: files.review }) : null;
  const sent = [], unmatched = [], receipts = [];
  const desk = createTicketDesk({ cfg, xumm, fetchTx: async h => { if (!txs.has(h)) { const e = Error('nf'); e.code = 'txnNotFound'; throw e; } return txs.get(h); },
    submit: async tx => { sent.push(tx); return { ok: false, result: 'test-no-send' }; }, log: () => {}, pollMs: 1e9, expireMs: 120000,
    seats, accounting, pendingFile: files.pend, review: rv, staff: [CAPTAIN], payoutQueue: undefined });
  desk.setUnmatchedHandler(x => unmatched.push(x));
  desk.setReceiptHandler(async rec => { receipts.push(rec); const d = seats.claim(rec); if (['accepted', 'consumed'].includes(d.status)) desk.acceptReceipt(rec); });
  return { desk, seats, accounting, payloads, txs, sent, unmatched, receipts, rv, session, files, setLedger: l => { cur = l; } };
}

// 1. Root cause reproduction: Xaman-signed payload, but the tx carries LastLedgerSequence = ledger + 143 (> maxLedger)
{
  const h = harness();
  const offer = await h.desk.offer({ address: NATHAN, session: h.session, kind: 'ticket' });
  const p = h.payloads.get(offer.uuid);
  const maxL = p.txjson.LastLedgerSequence, minL = maxL - 59;
  ok(maxL === 13910060, 'invoice window is ledger+60 (' + maxL + ')');
  const r = raw({ account: NATHAN, tag: p.txjson.DestinationTag, ledger: minL + 12, lls: minL + 12 + 143 });
  ok(r.LastLedgerSequence > maxL, 'fixture: Xaman-rewritten LLS lies beyond the issued maxLedger (old code rejected this)');
  h.txs.set(r.hash, r); Object.assign(p, { meta: { signed: true }, response: { txid: r.hash, account: NATHAN } });
  await h.desk.accounting.ensure();
  const rec = await h.desk.pull(offer.uuid);
  ok(rec && rec.tx === r.hash && rec.kind === 'ticket', 'signed payload with rewritten LLS is credited as the ticket');
  const d = h.seats.claim(rec); ok(d.status === 'accepted', 'seat accepted for the payer');
  await h.desk._classifyLedgerRow(r, proofOf(r));
  ok(h.receipts.length === 0, 'the same tx seen again in the ledger scan is NOT credited a second time');
  ok(h.unmatched.length === 0 && h.sent.length === 0, 'no review hold, no refund');
}
// 1b. tag matches but validated far beyond the slack → not a signed-window receipt; falls back to manual-match
{
  const h = harness();
  const offer = await h.desk.offer({ address: NATHAN, session: h.session, kind: 'ticket' });
  const p = h.payloads.get(offer.uuid), maxL = p.txjson.LastLedgerSequence;
  await h.desk.accounting.ensure();
  const late = raw({ account: NATHAN, tag: p.txjson.DestinationTag, ledger: maxL + MANUAL_GRACE + 5, lls: maxL + MANUAL_GRACE + 10 });
  await h.desk._classifyLedgerRow(late, proofOf(late));
  ok(h.receipts.length === 0 && h.unmatched.length === 1 && h.unmatched[0].reason === 'no-open-request', 'payment after the manual grace is held for crew, not credited, not refunded');
  ok(h.rv.get(late.hash).status === 'held' && h.sent.length === 0, 'held in review journal; no automatic refund');
}
// 2. Manual payment: no tag, exact amount, from the signed-in player's address, after the Xaman request expired
{
  const h = harness();
  const offer = await h.desk.offer({ address: NATHAN, session: h.session, kind: 'ticket' });
  const p = h.payloads.get(offer.uuid), maxL = p.txjson.LastLedgerSequence;
  p.meta = { expired: true, signed: false };
  const cancel = await h.desk.pull(offer.uuid); ok(cancel && cancel.cancelled && cancel.why === 'expired', 'Xaman request expired unsigned');
  await h.desk.accounting.ensure();
  const m = raw({ account: NATHAN, ledger: maxL + 100 });
  await h.desk._classifyLedgerRow(m, proofOf(m));
  // t1678u: captain's rule — no OPEN game request → pending review (was: credited after expiry, t1274u)
  ok(h.receipts.length === 0 && h.unmatched.length === 1 && h.rv.get(m.hash).status === 'held' && h.sent.length === 0, 'manual payment after the request expired is held for review (t1678u), not credited, not refunded');
  await h.desk._classifyLedgerRow(m, proofOf(m));
  ok(h.receipts.length === 0 && h.unmatched.length === 1, 'manual payment replay is idempotent (by tx hash)');
  const m2 = raw({ account: NATHAN, ledger: maxL + 110 });
  await h.desk._classifyLedgerRow(m2, proofOf(m2));
  ok(h.receipts.length === 0 && h.unmatched.length === 2, 'second manual payment is also held for crew (no credit)');
  // manual with a random tag still matches (players sometimes type any tag)
  const h2 = harness(); const o2 = await h2.desk.offer({ address: OTHER, session: h2.session, kind: 'ticket' }); await h2.desk.accounting.ensure();
  const mt = raw({ account: OTHER, tag: 12345, ledger: h2.payloads.get(o2.uuid).txjson.LastLedgerSequence - 10 });
  await h2.desk._classifyLedgerRow(mt, proofOf(mt));
  ok(h2.receipts.length === 1 && h2.receipts[0].via === 'manual', 'manual payment with a foreign tag during the open request is credited');
}
// 3. Unmatched: wrong amount, unknown sender, crew transfer
{
  const h = harness();
  const offer = await h.desk.offer({ address: NATHAN, session: h.session, kind: 'ticket' });
  const maxL = h.payloads.get(offer.uuid).txjson.LastLedgerSequence; await h.desk.accounting.ensure();
  const w = raw({ account: NATHAN, amount: '9000000', ledger: maxL - 5 });
  await h.desk._classifyLedgerRow(w, proofOf(w));
  ok(h.receipts.length === 0 && h.unmatched[0]?.reason === 'wrong-amount', 'wrong amount → held for crew (wrong-amount)');
  const wt = raw({ account: NATHAN, amount: '11000000', tag: h.payloads.get(offer.uuid).txjson.DestinationTag, ledger: maxL - 4 });
  await h.desk._classifyLedgerRow(wt, proofOf(wt));
  ok(h.receipts.length === 0 && h.unmatched[1]?.reason === 'wrong-amount', 'game tag but wrong amount → held, not silently dropped');
  const s = raw({ account: STRANGER, ledger: maxL - 3 });
  await h.desk._classifyLedgerRow(s, proofOf(s));
  ok(h.unmatched[2]?.reason === 'unknown-sender', 'unknown sender → held (unknown-sender)');
  const c = raw({ account: CAPTAIN, amount: '50000000', ledger: maxL - 2 });
  await h.desk._classifyLedgerRow(c, proofOf(c));
  ok(h.unmatched.length === 3 && h.rv.get(c.hash)?.status === 'info' && h.rv.get(c.hash)?.reason === 'crew-transfer', 'crew top-up is listed as info, no alert');
  ok(h.sent.length === 0, 'nothing auto-refunded');
  ok(h.rv.summary().held === 3 && h.rv.summary().heldDrops === String(9000000 + 11000000 + 10000000), 'review summary: 3 held, drops summed');
  const again = raw({ ...w, hash: w.hash, account: NATHAN, amount: '9000000', ledger: maxL - 5 });
  await h.desk._classifyLedgerRow(again, proofOf(again));
  ok(h.unmatched.length === 3, 'replayed unmatched row is not alerted twice');
}
// 4. Late receipt while the hunt is running → carried to the NEXT lobby (no mid-hunt admission, no refund)
{
  const h = harness();
  const offer = await h.desk.offer({ address: NATHAN, session: h.session, kind: 'ticket' });
  const p = h.payloads.get(offer.uuid); await h.desk.accounting.ensure();
  h.seats.start();   // hunt started
  const r = raw({ account: NATHAN, tag: p.txjson.DestinationTag, ledger: p.txjson.LastLedgerSequence + 20, lls: p.txjson.LastLedgerSequence + 150 });
  await h.desk._classifyLedgerRow(r, proofOf(r));
  const nextRound = h.seats.openRounds().next.id;
  ok(h.receipts.length === 1 && h.receipts[0].kind === 'next' && h.receipts[0].seatRound === nextRound, 'late ticket during a running hunt → next-session ticket');
  ok(h.seats.lookup(r.hash)?.status === 'accepted' && h.seats.lookup(r.hash).round === nextRound, 'seat journal: accepted in the next round');
  ok(h.sent.length === 0, 'no refund');
}
// 5. Replay of Nathan's 3 real payments (real ledger JSON, real context: round 44a34d13…, tag 693086887)
const fx = JSON.parse(readFileSync(new URL('./fixtures-t1274/nathan-txs.json', import.meta.url)));
const HASHES = ['D860A88167F6D1D15B8D3B8984FF762AEAC0F5ABAAD6145C5EC2A2EC4922C299', 'BC0D69C628F5D1A010E16707FA8ADA41A39E02126B6B634CCEC9C0B6954B5562', 'FCB37B1A14C82CCF651B0F16909310A28A71F60029B7377508FD53C510D3C894'];
const REFUNDS = ['7B057C53DAB6E24AA9BE915A1ADE7C86F74C83B92B425479C1DB37C367BF320E', '0E04ACD149DD11D8D9C4BBE10D6FEF6004949830D43A9891983466C0535A1FFF', 'F58089FA671188BD7A97FD98EAC87F7F98D010EB81617EC85EA2578D21C43C1C'];
const ROUND = '44a34d13-980e-4e90-b58e-84734da712b5', SESSION = 'rnd:2d21bdbc76527ebd#4';
ok(destinationTag('ticket', SESSION + '~seat:' + ROUND, NATHAN) === 693086887, 'tag 693086887 = game ticket tag for round 44a34d13… and r9gv (game-generated, not typed)');
// real payloads: f2d187ff LLS 13910126, f0ad8d77 LLS 13910152, 33496a52 LLS 13910414 (window = LLS-59..LLS)
const CTX = [['f2d187ff-345d-4f98-b781-0141f85bf48e', 13910126, HASHES[0]], ['f0ad8d77-9a35-44b1-b518-95351a1a8772', 13910152, HASHES[1]], ['33496a52-540c-4129-b372-39601a2e0308', 13910414, HASHES[2]]];
const rows = () => CTX.map(([uuid, max]) => ({ uuid, address: NATHAN, session: SESSION, kind: 'ticket', drops: '10000000', open: false, owner: 1, done: false, seatRound: ROUND, paySession: SESSION + '~seat:' + ROUND, rec: null, minLedger: max - 59, maxLedger: max, deadline: 0, state: 'issued', tx: null, at: 0 }));
for (const [i, h] of HASHES.entries()) { const r = fx[h]; ok(r && r.Account === NATHAN && r.DestinationTag === 693086887 && r.LastLedgerSequence === r.ledger_index + 143 && r.ledger_index >= CTX[i][1] - 59 && r.ledger_index <= CTX[i][1] && r.LastLedgerSequence > CTX[i][1], `Nathan tx ${h.slice(0, 8)}: validated inside its invoice window, only LLS was rewritten (+143 > maxLedger ${CTX[i][1]})`); }
{ // control: without the crew settlement record the fixed desk WOULD credit them (proves the fix catches this case)
  const h = harness({ pendingRows: rows, review: true });
  await h.accounting.ensure();
  await h.desk._classifyLedgerRow(fx[HASHES[0]], { ...proofOf(fx[HASHES[0]]), tx: fx[HASHES[0]] });
  ok(h.receipts.length === 1 && h.receipts[0].tx === HASHES[0], 'control: unsettled replay of D860A881 is now recognized as Nathan\'s ticket');
}
{ // real state: the 3 are settled as refunded in the review journal → replay through BOTH paths credits nothing
  const h = harness({ pendingRows: rows, review: true });
  for (const [i, x] of HASHES.entries()) { h.rv.hold({ hash: x, from: NATHAN, drops: '10000000', tag: 693086887, ledger: fx[x].ledger_index, reason: 'xaman-lls-rewrite' }); h.rv.refunded(x, { hash: REFUNDS[i], drops: '10000000' }); }
  await h.accounting.ensure();
  for (const x of HASHES) await h.desk._classifyLedgerRow(fx[x], proofOf(fx[x]));
  ok(h.receipts.length === 0, 'ledger-scan replay: 0 of 3 credited (recognized as refunded)');
  for (const [uuid, , x] of CTX) { h.payloads.set(uuid, { meta: { signed: true }, response: { txid: x, account: NATHAN } }); h.txs.set(x, fx[x]); }
  // pending rows are loaded with the desk; pull them like recovery does
  let credited = 0; for (const [uuid] of CTX) { const r = await h.desk.pull(uuid); if (r && !r.cancelled) credited++; }
  ok(credited === 0, 'Xaman-payload replay (pull): 0 of 3 credited');
  ok(HASHES.every(x => !h.seats.lookup(x)), 'no seat receipt created for any of the 3');
  ok(h.sent.length === 0, 'no second refund sent');
  ok(HASHES.every(x => h.rv.get(x).status === 'refunded'), 'review journal still shows all 3 as refunded');
  const snap = h.accounting.snapshot(); ok(Object.keys(snap.holds).length === 0, 'accounting: no incoming hold created for the refunded txs');
}
// 6. ordinary in-window Xaman flow unchanged
{
  const h = harness();
  const offer = await h.desk.offer({ address: OTHER, session: h.session, kind: 'ticket' });
  const p = h.payloads.get(offer.uuid); await h.desk.accounting.ensure();
  const r = raw({ account: OTHER, tag: p.txjson.DestinationTag, ledger: p.txjson.LastLedgerSequence - 30, lls: p.txjson.LastLedgerSequence });
  h.txs.set(r.hash, r); Object.assign(p, { meta: { signed: true }, response: { txid: r.hash, account: OTHER } });
  const rec = await h.desk.pull(offer.uuid);
  ok(rec && rec.kind === 'ticket' && rec.seatRound === h.seats.openRounds().current.id, 'normal signed payload (exact LLS) still credited to the current lobby');
  const bad = raw({ account: OTHER, tag: p.txjson.DestinationTag, ledger: p.txjson.LastLedgerSequence + LLS_SLACK + 1, lls: p.txjson.LastLedgerSequence + LLS_SLACK + 5 });
  const o2 = await h.desk.offer({ address: OTHER, session: h.session, kind: 'next' }); const p2 = h.payloads.get(o2.uuid);
  h.txs.set(bad.hash, bad); Object.assign(p2, { meta: { signed: true }, response: { txid: bad.hash, account: OTHER } });
  ok((await h.desk.pull(o2.uuid)) === null, 'payload txid validated outside window+slack is not credited via pull');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
