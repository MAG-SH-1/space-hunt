// t2758 (Игра contract 11.12, item 2): payout status for the players of a finished cluster hunt. DISPLAY ONLY, HASH-NEUTRAL:
// nothing here is journaled, folded into the core digest, signed or sent to the ledger. Read-only RPC (the node's own account_tx view of rshunt).
//  - sessionEndView(str, rowsFn): the leader's feed COPY of the core 'session-end' gets payouts[i] += { amount (XAH), status:'pending' } (core string untouched)
//  - settle(s): once the session is gone from the ledger, find the settling Invoke (OP R or F, SID) and the hook-emitted Payments it caused
//    -> [{ t:'payout', sid, session, address, amount (XAH), status:'paid'|'failed', tx (player Payment hash|null), rTx (R/F Invoke hash), op }]  (failed = refunded by F / not paid by R)
import { strOf } from './xahau.mjs';
export function sessionEndView(s) {
  try {
    if (typeof s !== 'string' || !s.startsWith('{"t":"session-end"')) return s;
    const m = JSON.parse(s); if (!Array.isArray(m.payouts)) return s;
    return JSON.stringify({ ...m, payouts: m.payouts.map(r => ({ ...r, amount: Math.max(0, Number(r.balance) || 0), status: 'pending' })) });
  } catch { return s; }
}
const opOf = tx => { const p = Object.fromEntries((tx.HookParameters || []).map(x => [strOf(x.HookParameter.HookParameterName), x.HookParameter.HookParameterValue])); return { op: p.OP ? strOf(p.OP) : null, sid: p.SID ? parseInt(p.SID, 16) : null }; };
// txs: validated tesSUCCESS rshunt txs (XahauTickets.poolTxs shape: tx fields + hash + ledger_index), rows: [[seatIdx, drops]], seats: [{idx,address}]
export function settleFromTxs({ sid, session, txs, rows, seats, pool }) {
  const settle = (txs || []).find(t => t.TransactionType === 'Invoke' && t.Destination === pool && (() => { const o = opOf(t); return o.sid === sid && (o.op === 'R' || o.op === 'F'); })());
  if (!settle) return null;
  const op = opOf(settle).op, byIdx = new Map((seats || []).map(x => [x.idx, x.address])), out = [];
  const emitted = (txs || []).filter(t => t.TransactionType === 'Payment' && t.Account === pool && t.EmitDetails && String(t.EmitDetails.EmitParentTxnID || '').toUpperCase() === String(settle.hash).toUpperCase());
  for (const [idx, d] of rows || []) {
    const address = byIdx.get(idx); if (!address) continue;
    const pay = emitted.find(t => t.Destination === address);
    out.push({ t: 'payout', sid: 'S' + sid, session, address, amount: Number(BigInt(d)) / 1e6, status: op === 'R' && pay ? 'paid' : 'failed', tx: pay ? pay.hash : null, rTx: settle.hash, op });   // tx = the rshunt -> player Payment (what the client used to find in account_tx); rTx = the settling R/F Invoke
  }
  return { op, tx: settle.hash, ledger: settle.ledger_index, notices: out };
}
// gateway side: called from checkRoles (every 300 ms); one bounded account_tx scan per finished session, never twice in parallel
export function createPayoutNotices({ mgr, sendTo, log = () => {}, retryMs = 5000, maxTries = 12 }) {
  return function tick(now = Date.now()) {
    for (const s of mgr.sessions.values()) {
      const n = s.node; if (s.phase !== 'done' || !n || !n.result || !s.cfg || s.payoutNote === 'sent' || s.payoutBusy) continue;
      if (s.payoutNoteAt && now - s.payoutNoteAt < retryMs) continue; if ((s.payoutTries || 0) >= maxTries) continue;
      s.payoutBusy = true; s.payoutNoteAt = now; s.payoutTries = (s.payoutTries || 0) + 1;
      Promise.resolve().then(() => mgr.tickets.poolTxs(Number(s.cfg.pub.ledgerIndex) || -1)).then(txs => {
        const r = settleFromTxs({ sid: s.sid, session: (s.cfg.hunt && s.cfg.hunt.game && s.cfg.hunt.game.sid) || 'S' + s.sid, txs, rows: n.result.rows, seats: s.cfg.pub.seats, pool: mgr.tickets.poolAddress });
        if (!r) return;
        s.payoutNote = 'sent'; s.payoutInfo = { op: r.op, tx: r.tx, ledger: r.ledger, at: now };
        for (const m of r.notices) sendTo(s.sid, m.address, m);
        log('payout notice', s.sid, r.op, String(r.tx).slice(0, 12), 'rows', r.notices.length);
      }).catch(() => {}).finally(() => { s.payoutBusy = false; });
    }
  };
}
