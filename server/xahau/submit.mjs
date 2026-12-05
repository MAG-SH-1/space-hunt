import{broadcastPrepared}from'./prepared-broadcast.mjs';
import{ledgerRecord}from'./pool-accounting.mjs';
// Подпись и отправка Payment с пула. submit можно подменить в тестах.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function auditPayment(file, row) {
  if (!file) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const safe = { ...row };
    delete safe.seed;
    delete safe.secret;
    appendFileSync(file, JSON.stringify(safe) + '\n');
  } catch { /* журнал не должен ронять выплату */ }
}

export async function submitPoolPayment({ wss, seed, tx, walletSign, clientFactory, beforeSubmit = null }) {
  // SH+Evr: the pool never signs. Payouts and refunds are emitted by the bank hook (xahau/shevr-desk.mjs).
  if (!walletSign && !clientFactory) throw new Error('SH+Evr: pool signing (POOL_SEED) is disabled — the bank hook emits payouts');
  if (walletSign) return walletSign(tx);
  if (!seed) throw new Error('POOL_SEED is not set');
  const xrpl = await import('xrpl');
  let wallet = xrpl.Wallet.fromSeed(seed);
  // xrpl.js 4 по умолчанию берёт ed25519; классические seed «s…» (faucet, Xaman) — secp256k1
  if (tx.Account && tx.Account !== wallet.address && !/^sEd/.test(seed)) {
    const alt = xrpl.Wallet.fromSeed(seed, { algorithm: 'secp256k1' });
    if (alt.address === tx.Account) wallet = alt;
  }
  if (tx.Account && tx.Account !== wallet.address) {
    throw new Error('POOL_SEED does not match POOL_ADDRESS');
  }
  const connect = clientFactory || (async () => {
    const client = new xrpl.Client(wss);
    await client.connect();
    return client;
  });
  const client = await connect();
  try {
    const firstProof=beforeSubmit?await client.request({command:'ledger',ledger_index:'validated'}):null;
    const prepared = await client.autofill({ ...tx, Account: wallet.address });
    if (tx.NetworkID) prepared.NetworkID = tx.NetworkID;
    // Xahau: комиссия зависит от размера tx (мемо) и хуков — autofill xrpl.js ставит базовые 10–12 drops,
    // сеть отвечает telINSUF_FEE_P и платёж висит до LastLedgerSequence. Точную комиссию даёт `fee` с tx_blob.
    prepared.Fee = await xahauFee(client, xrpl, prepared, wallet);
    const signed = wallet.sign(prepared);
    if(beforeSubmit)await beforeSubmit({hash:signed.hash,firstLedger:Number(firstProof?.result?.ledger_index),lastLedger:Number(prepared.LastLedgerSequence),sequence:prepared.Sequence,fee:prepared.Fee});
    const broadcast=await broadcastPrepared(client,signed);if(broadcast.known){const k=broadcast.known,p=ledgerRecord(k,wallet.address);return{ok:k.meta?.TransactionResult==='tesSUCCESS',validated:true,ledgerIndex:p.ledger,proof:{hash:p.hash,ledger:p.ledger,delta:p.delta},txid:signed.hash,result:k.meta?.TransactionResult};}
    const sub=broadcast.response;
    const pre = sub && sub.result && sub.result.engine_result;
    // tel/tem/tef — в леджер не попадёт: сразу ошибка (повтор безопасен), без ожидания LastLedgerSequence
    if (pre && /^(tel|tem|tef)/.test(pre)) return { ok: false, txid: signed.hash, result: pre, retryable: true, fee: prepared.Fee };
    const last = prepared.LastLedgerSequence;
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 1000));
      let t = null;
      try { t = await client.request({ command: 'tx', transaction: signed.hash }); } catch { /* ещё не найден */ }
      if (t && t.result && t.result.validated) {
        const code = t.result.meta && t.result.meta.TransactionResult;
        let proof=null;try{const p=ledgerRecord(t.result,wallet.address);proof={hash:p.hash,ledger:p.ledger,delta:p.delta};}catch{}
        return { ok: code === 'tesSUCCESS',proof, validated:true,ledgerIndex:Number(t.result.ledger_index)||null, txid: signed.hash, result: code || null, fee: prepared.Fee };
      }
      if (last) {
        const li = await client.request({ command: 'ledger', ledger_index: 'validated' }).catch(() => null);
        const seq = li && li.result && Number(li.result.ledger_index);
        if (seq && seq > last) return { ok: false, txid: signed.hash, result: pre || 'expired', retryable: true, fee: prepared.Fee };
      }
    }
    return { ok: false, txid: signed.hash, result: 'timeout ' + (pre || ''), retryable: false, fee: prepared.Fee };
  } finally {
    try { await client.disconnect(); } catch { /* уже закрыт */ }
  }
}

// Комиссия Xahau для конкретной tx: fee(tx_blob).base_fee (+20% запаса), не меньше autofill.
export async function xahauFee(client, xrpl, prepared, wallet) {
  const auto = BigInt(prepared.Fee || '12');
  try {
    const blob = xrpl.encode({ ...prepared, Fee: '0', SigningPubKey: wallet ? wallet.publicKey : '' });
    const r = await client.request({ command: 'fee', tx_blob: blob });
    const d = r && r.result && r.result.drops;
    const need = BigInt((d && (d.base_fee || d.open_ledger_fee)) || '0');
    const fee = need + need / 5n + 1n;
    return (fee > auto ? fee : auto).toString();
  } catch {
    return (auto > 100n ? auto : 100n).toString();   // сервер без fee(tx_blob): берём заведомо достаточную
  }
}
