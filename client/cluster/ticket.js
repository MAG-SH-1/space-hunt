// Ticket Payment for a cluster session (phase 4). The player's wallet (Xaman) signs it; the memo carries the browser game key.
//   Payment -> rshunt, Amount = ticket price, DestinationTag = (1 << 29) | sid (bank hook v0.6 "ticket" kind),
//   Memo { MemoType "sh-evr/session", MemoData "SHEVR-SESS1|<sid>|ED<pub>" }  (same format as cluster/src/tickets.mjs reads)
export const SESSION_MEMO = 'sh-evr/session';
const hexUtf8 = s => [...new TextEncoder().encode(s)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
export const sessionMemoData = (sid, pubHex) => `SHEVR-SESS1|${sid}|${pubHex}`;
export function ticketTxjson({ sid, pubHex, pool = 'rshuntDAo3451etRiKw18juAknirjTtsnL', priceDrops = '10000000', account, networkId = 21337 } = {}) {
  if (!Number.isInteger(sid) || sid <= 0 || sid >= (1 << 29)) throw new Error('bad sid');
  if (!/^ED[0-9A-F]{64}$/.test(pubHex)) throw new Error('bad game key');
  const tx = { TransactionType: 'Payment', Destination: pool, Amount: String(priceDrops), DestinationTag: ((1 << 29) | sid) >>> 0,
    Memos: [{ Memo: { MemoType: hexUtf8(SESSION_MEMO), MemoData: hexUtf8(sessionMemoData(sid, pubHex)) } }, { Memo: { MemoType: hexUtf8('spacehunt/ticket'), MemoData: hexUtf8(`Space Hunt: ticket, round ${sid}`) } }] };   // t2805: human-readable memo SECOND; the session memo stays first
  if (networkId) tx.NetworkID = networkId;   // t2129: Xahau mainnet 21337 (as the old server's ticket payloads; Xaman 630 without it)
  if (account) tx.Account = account;   // Xaman fills Account/Fee/Sequence itself when absent
  return tx;
}
// a later "login" (re-key) Payment: 1 drop, kind-5 tag, same memo — for a player who lost the browser key mid-lobby
export function rekeyTxjson({ sid, pubHex, pool = 'rshuntDAo3451etRiKw18juAknirjTtsnL', code = 7 } = {}) {
  const t = ticketTxjson({ sid, pubHex, pool, priceDrops: '1' }); t.DestinationTag = ((5 << 29) >>> 0) + code; return t;
}
