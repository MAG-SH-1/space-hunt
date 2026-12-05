// SetHook / Invoke с аккаунта пула. xrpl.js не знает типов Xahau (SetHook, Invoke, HookParameters),
// поэтому кодируем по определениям самой сети (server_definitions) и подписываем ripple-keypairs.
// Комиссию берём из `fee` по tx_blob (хуки и размер wasm делают её большой), как xahauFee для Payment.
import { createHash } from 'node:crypto';
import { decodeAccountID } from 'ripple-address-codec';

export const HOOK_NAMESPACE_SEED = 'space-hunt-pool';
export const hookNamespace = (seed = HOOK_NAMESPACE_SEED) => createHash('sha256').update(seed).digest('hex').toUpperCase();
export const HOOK_ON_ALL = '0'.repeat(64);   // все tx, кроме SetHook (бит SetHook инвертирован)
export const MAX_RAVENS_PER_INVOKE = 8;      // = MAX_RAVENS_PER_INVOKE в pool-hook.c

export const hex = s => Buffer.from(String(s), 'utf8').toString('hex').toUpperCase();
export const accountIdHex = a => Buffer.from(decodeAccountID(a)).toString('hex').toUpperCase();
export const ravenStateKey = a => ('0'.repeat(24) + accountIdHex(a));   // 12 нулей + AccountID = ключ в pool-hook.c

// Invoke-пачки синхронизации реестра: OP=A|D, R0..R7 = AccountID
export function ravenInvokes({ pool, networkId, add = [], del = [] }) {
  const out = [];
  for (const [op, list] of [['A', add], ['D', del]]) {
    for (let i = 0; i < list.length; i += MAX_RAVENS_PER_INVOKE) {
      const part = list.slice(i, i + MAX_RAVENS_PER_INVOKE);
      out.push({
        TransactionType: 'Invoke', Account: pool, NetworkID: networkId,
        HookParameters: [
          { HookParameter: { HookParameterName: hex('OP'), HookParameterValue: hex(op) } },
          ...part.map((a, j) => ({ HookParameter: { HookParameterName: hex('R' + j), HookParameterValue: accountIdHex(a) } })),
        ],
        _ravens: part, _op: op,
      });
    }
  }
  return out;
}

export function setHookTx({ pool, networkId, wasm }) {
  return {
    TransactionType: 'SetHook', Account: pool, NetworkID: networkId,
    Hooks: [{ Hook: { CreateCode: Buffer.from(wasm).toString('hex').toUpperCase(), HookOn: HOOK_ON_ALL, HookNamespace: hookNamespace(), HookApiVersion: 0, Flags: 1 } }],
  };
}

// wasm, собранный с RAVEN_GATE=1, импортирует state() — по этому отличаем сборку с включённым гейтом
export function wasmGateOn(wasm) {
  const m = new WebAssembly.Module(wasm);
  return WebAssembly.Module.imports(m).some(i => i.name === 'state');
}

export async function submitXahauTx({ wss, seed, tx, wait = true, log = () => {} }) {
  if (!seed) throw new Error('POOL_SEED is not set');
  const xrpl = await import('xrpl');
  const codec = await import('ripple-binary-codec');
  const keypairs = await import('ripple-keypairs');
  let wallet = xrpl.Wallet.fromSeed(seed);
  if (tx.Account && tx.Account !== wallet.address && !/^sEd/.test(seed)) {
    const alt = xrpl.Wallet.fromSeed(seed, { algorithm: 'secp256k1' });
    if (alt.address === tx.Account) wallet = alt;
  }
  if (tx.Account && tx.Account !== wallet.address) throw new Error('POOL_SEED does not match POOL_ADDRESS');
  const client = new xrpl.Client(wss);
  await client.connect();
  try {
    const defsRes = await client.request({ command: 'server_definitions' });
    const defs = new codec.XrplDefinitions(defsRes.result);
    const clean = Object.fromEntries(Object.entries(tx).filter(([k]) => !k.startsWith('_')));
    const info = await client.request({ command: 'account_info', account: wallet.address, ledger_index: 'current' });
    const cur = await client.request({ command: 'ledger_current' });
    const prepared = {
      ...clean, Account: wallet.address, Sequence: info.result.account_data.Sequence,
      LastLedgerSequence: Number(cur.result.ledger_current_index) + 20, SigningPubKey: wallet.publicKey, Fee: '0',
    };
    const feeRes = await client.request({ command: 'fee', tx_blob: codec.encode(prepared, defs) });
    const need = BigInt((feeRes.result.drops && (feeRes.result.drops.base_fee || feeRes.result.drops.open_ledger_fee)) || '0');
    prepared.Fee = (need + need / 5n + 1n).toString();
    prepared.TxnSignature = keypairs.sign(codec.encodeForSigning(prepared, defs), wallet.privateKey);
    const blob = codec.encode(prepared, defs);
    const hash = createHash('sha512').update(Buffer.concat([Buffer.from('54584E00', 'hex'), Buffer.from(blob, 'hex')])).digest('hex').slice(0, 64).toUpperCase();
    const sub = await client.request({ command: 'submit', tx_blob: blob });
    const pre = sub.result && sub.result.engine_result;
    log(`[hook-tx] ${tx.TransactionType} ${hash} fee ${prepared.Fee} prelim ${pre}`);
    if (pre && /^(tel|tem|tef)/.test(pre)) return { ok: false, txid: hash, result: pre, fee: prepared.Fee };
    if (!wait) return { ok: null, txid: hash, result: pre, fee: prepared.Fee };
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 1000));
      let t = null;
      try { t = await client.request({ command: 'tx', transaction: hash }); } catch { /* ещё нет */ }
      if (t && t.result && t.result.validated) {
        const code = t.result.meta && t.result.meta.TransactionResult;
        return { ok: code === 'tesSUCCESS', txid: hash, result: code, fee: prepared.Fee, ledger: t.result.ledger_index };
      }
    }
    return { ok: false, txid: hash, result: 'timeout ' + (pre || ''), fee: prepared.Fee };
  } finally { try { await client.disconnect(); } catch { /* */ } }
}

// Текущий реестр воронов в state хука (account_namespace). Возвращает Set ключей (hex, 64 символа).
export async function readHookState({ rpc, pool, fetchImpl = globalThis.fetch }) {
  const keys = new Set(); let marker;
  for (let page = 0; page < 50; page++) {
    const r = await fetchImpl(rpc, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method: 'account_namespace', params: [{ account: pool, namespace_id: hookNamespace(), ledger_index: 'validated', ...(marker ? { marker } : {}) }] }) });
    const j = (await r.json()).result || {};
    if (j.error) { if (j.error === 'actNotFound' || j.error === 'entryNotFound') return keys; throw new Error(j.error_message || j.error); }
    for (const e of j.namespace_entries || []) if (e.HookStateKey) keys.add(String(e.HookStateKey).toUpperCase());
    marker = j.marker; if (!marker) break;
  }
  return keys;
}
