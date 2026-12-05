// Roster hook on-chain signal decoder (no evergram-bot imports: ships in the node bundle).
export const MAIN_WALLET = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';   // captain's main wallet (roster hook param ALR)
// Decode the roster hook's on-chain signal (a validated tx from rshunt): tag (6<<29)|(X<<28)|(n<<24)|(slot<<20)|epoch, memo sh-evr/roster
export function decodeRosterSignal(tx, { pool = 'rshuntDAo3451etRiKw18juAknirjTtsnL', to = MAIN_WALLET } = {}) {
  if (!tx || tx.TransactionType !== 'Payment' || tx.Account !== pool || tx.Destination !== to || String(tx.Amount) !== '1') return null;
  const tag = tx.DestinationTag >>> 0; if ((tag >>> 29) !== 6) return null;
  const memo = (tx.Memos || []).map(m => m.Memo).find(m => Buffer.from(m.MemoType || '', 'hex').toString() === 'sh-evr/roster');
  if (!memo) return null;
  const n = (tag >>> 24) & 0xF, cold = !!((tag >>> 28) & 1), slot = (tag >>> 20) & 0xF, epoch = tag & 0xFFFFF;
  return { cold, n, slot, epoch, m: Math.floor(n / 2) + 1, text: Buffer.from(memo.MemoData || '', 'hex').toString(), tx: tx.hash || null };
}
