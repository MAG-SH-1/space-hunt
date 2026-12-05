// t1274: one-off TESTNET refund of Nathan's 3 uncredited ticket payments (Xaman rewrote LastLedgerSequence).
// Run from /opt/space-hunt with: node --env-file=.env tools/t1274-refund.mjs [--dry]
// At-most-once: the prepared hash is written to the review journal BEFORE broadcast; a rerun checks the ledger first.
import { ticketConfig } from '../xahau/config.mjs';
import { buildPoolPayment, destinationTag } from '../xahau/memo.mjs';
import { submitPoolPayment, auditPayment } from '../xahau/submit.mjs';
import { fetchTx } from '../xahau/verify.mjs';
import { createReceiptReview } from '../xahau/receipt-review.mjs';
import { appendFileSync } from 'node:fs';

const DRY = process.argv.includes('--dry');
const PLAYER = 'rTESTPLAYERAAAAAAAAAAAAAAAAAA';
const ORIGINALS = [
  'D860A88167F6D1D15B8D3B8984FF762AEAC0F5ABAAD6145C5EC2A2EC4922C299',
  'BC0D69C628F5D1A010E16707FA8ADA41A39E02126B6B634CCEC9C0B6954B5562',
  'FCB37B1A14C82CCF651B0F16909310A28A71F60029B7377508FD53C510D3C894',
];
const cfg = ticketConfig(process.env);
if (cfg.network !== 'testnet' || cfg.networkId !== 21338 || !/xahau-test\.net/.test(cfg.wss) || !/xahau-test\.net/.test(cfg.rpc)) throw Error('refuse: not testnet');
if (cfg.pool !== 'rTESTNETPOOLAAAAAAAAAAAAAAAAA') throw Error('refuse: unexpected pool');
const review = createReceiptReview({ file: process.env.TICKET_REVIEW_FILE || '.data/receipt-review.json' });
const rpc = async (method, params) => { const r = await fetch(cfg.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }) }); return (await r.json()).result; };

// ledger guard: no outgoing payment pool → player exists yet (any earlier refund would show here)
const pt = await rpc('account_tx', { account: PLAYER, ledger_index_min: -1, ledger_index_max: -1, limit: 200 });
const outgoing = (pt.transactions || []).map(x => x.tx || x.tx_json).filter(t => t.TransactionType === 'Payment' && t.Account === cfg.pool && t.Destination === PLAYER);
const tagsDone = new Set(outgoing.map(t => Number(t.DestinationTag)));
for (const h of ORIGINALS) {
  const raw = await fetchTx(cfg.rpc, h);
  const r = raw.result || raw, t = r.tx_json || r;
  if (r.validated !== true || r.meta?.TransactionResult !== 'tesSUCCESS' || t.Account !== PLAYER || t.Destination !== cfg.pool || t.Amount !== '10000000' || r.meta.delivered_amount !== '10000000') throw Error('original mismatch ' + h);
  const tag = destinationTag('refund', h, PLAYER);
  let item = review.get(h);
  if (!item) item = review.hold({ hash: h, from: PLAYER, drops: '10000000', tag: Number(t.DestinationTag), ledger: Number(r.ledger_index), reason: 'xaman-lls-rewrite', note: 't1274: signed game Xaman payload; Xaman rewrote LastLedgerSequence; server rejected window; refunded by captain order' });
  if (item.status === 'refunded') { console.log('already refunded', h.slice(0, 8), item.refund?.hash); continue; }
  if (tagsDone.has(tag)) throw Error('ledger already has a refund with this tag for ' + h + ' — reconcile manually, not sending');
  if (item.refund?.attempts?.length) {
    // earlier attempt with unknown outcome: never re-sign blindly
    for (const a of item.refund.attempts) { try { const x = await fetchTx(cfg.rpc, a.hash); const xr = x.result || x; if (xr.validated && xr.meta?.TransactionResult === 'tesSUCCESS') { review.refunded(h, { hash: a.hash, ledger: Number(xr.ledger_index), drops: '10000000', tag }); console.log('found earlier attempt validated', a.hash); } } catch {} }
    if (review.get(h).status === 'refunded') continue;
    throw Error('earlier attempt unresolved for ' + h + ' — not re-sending');
  }
  const tx = buildPoolPayment({ pool: cfg.pool, to: PLAYER, drops: '10000000', networkId: cfg.networkId, kind: 'refund', session: h, address: PLAYER });
  if (DRY) { console.log('DRY would send', JSON.stringify({ ...tx })); continue; }
  const res = await submitPoolPayment({ wss: cfg.wss, seed: cfg.seed, tx, beforeSubmit: async a => { review.attempt(h, { hash: a.hash, firstLedger: a.firstLedger, lastLedger: a.lastLedger, fee: a.fee }); } });
  auditPayment(process.env.XAHAU_AUDIT || 'data/xahau-payments.jsonl', { at: new Date().toISOString(), why: 'refund:t1274-manual-review', to: tx.Destination, drops: tx.Amount, ok: !!res.ok, txid: res.txid, result: res.result });
  if (res.ok && res.validated) {
    review.refunded(h, { hash: res.txid, ledger: res.ledgerIndex, drops: '10000000', tag, fee: res.fee });
    appendFileSync(process.env.OPS_AUDIT_FILE || 'data/ops-audit.jsonl', JSON.stringify({ ts: new Date().toISOString(), action: 'ticket-refund', address: PLAYER, tx: h, drops: '10000000', session: null, why: 'xaman-lls-rewrite (t1274, captain order)', ok: true, refundTx: res.txid }) + '\n');
    console.log('refunded', h.slice(0, 8), '->', res.txid, 'ledger', res.ledgerIndex);
  } else { console.log('NOT confirmed', h.slice(0, 8), res.result, res.txid); process.exitCode = 2; break; }
}
