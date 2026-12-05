import { destinationTag } from './memo.mjs';
import { ticketAdmission, OPEN_ADDRESS } from './policy.mjs';

function txBody(tx) {
  if (!tx) return null;
  if (tx.result && (tx.result.TransactionType || tx.result.tx_json)) return tx.result.tx_json || tx.result;
  return tx.tx_json || tx;
}

export function verifyTicketTx(raw, expect) {
  const tx = txBody(raw);
  if (!tx) return { ok: false, why: 'empty' };
  const validated = raw && (raw.validated === true || (raw.result && raw.result.validated === true) || tx.validated === true);
  const meta = (raw && (raw.meta || (raw.result && raw.result.meta))) || tx.meta || {};
  const result = meta.TransactionResult || tx.TransactionResult || (raw && raw.engine_result);
  // Допуск только по ЗАКРЫТОМУ леджеру: provisional tesSUCCESS из open ledger ещё может не попасть в книгу.
  if (!validated) return { ok: false, why: 'unvalidated' };
  if (result && result !== 'tesSUCCESS') return { ok: false, why: 'result:' + result };
  if (tx.TransactionType !== 'Payment') return { ok: false, why: 'type' };
  if (typeof tx.Amount !== 'string') return { ok: false, why: 'amount-type' };
  if (tx.Amount !== String(expect.drops)) return { ok: false, why: 'amount' };
  if (tx.Destination !== expect.pool) return { ok: false, why: 'destination' };
  const open = expect.address === OPEN_ADDRESS;
  if (!open && tx.Account !== expect.address) return { ok: false, why: 'account' };
  if (expect.networkId && tx.NetworkID != null && Number(tx.NetworkID) !== Number(expect.networkId)) return { ok: false, why: 'network' };
  // Без мемо: сессию и вид билета подтверждает DestinationTag из нашего же SignRequest (Xaman payload).
  const kind = expect.kind === 'next' ? 'next' : 'ticket';
  if (tx.DestinationTag == null) return { ok: false, why: 'tag-missing' };
  if (Number(tx.DestinationTag) !== destinationTag(kind, expect.session, expect.address)) return { ok: false, why: 'tag' };
  // открытый билет: тот, кто подписал, и есть ворон — но только если он ворон на текущей карте
  if (open) { const a = ticketAdmission({ account: tx.Account, isRaven: expect.isRaven }); if (!a.ok) return { ok: false, why: a.why, account: tx.Account }; }
  return { ok: true, account: tx.Account, drops: tx.Amount, hash: tx.hash || (raw && raw.hash) || null };
}

export async function fetchTx(rpc, hash, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'space-hunt-ticket' },
    body: JSON.stringify({ method: 'tx', params: [{ transaction: hash, binary: false }] }),
  });
  if (!res.ok) throw new Error('RPC HTTP ' + res.status);
  const json = await res.json();
  if (json.result && json.result.error) {
    const err = new Error(json.result.error_message || json.result.error);
    err.code = json.result.error;
    throw err;
  }
  return json.result || json;
}
