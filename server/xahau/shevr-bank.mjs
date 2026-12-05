// SH+Evr: client side of the on-ledger bank hook (hooks/bank-hook.c in the SH+Evr repo).
// Encodes session ops, signs them with the oracle ed25519 key(s), submits them through the relayer account.
// The relayer holds only fee money; neither key can move pool funds outside the hook rules.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const NAMESPACE = createHash('sha256').update('sh-evr-bank').digest('hex').toUpperCase();
export const TAG = { ticket: 1, next: 2, refund: 3, payout: 4 };
export const TESTNET_ID = 21338;
export const MAINNET_ID = 21337;   // t1762: mainnet only with the explicit gate SHEVR_MAINNET=1 (captain's order t1761u)
export const networkAllowed = (id, env = process.env) => Number(id) === TESTNET_ID || (Number(id) === MAINNET_ID && env.SHEVR_MAINNET === '1');
export const tagFor = (kind, sid) => ((TAG[kind] << 29) >>> 0) + (sid & 0x1FFFFFFF);
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); return b; };
const sha512h = b => createHash('sha512').update(b).digest().subarray(0, 32);
const hex = s => Buffer.from(String(s), 'utf8').toString('hex').toUpperCase();

export async function libs() {
  const xrpl = await import('xrpl');
  const codec = await import('ripple-binary-codec');
  const keypairs = await import('ripple-keypairs');
  const addr = await import('ripple-address-codec');
  return { xrpl: xrpl.default || xrpl, codec: codec.default || codec, keypairs: keypairs.default || keypairs, addr: addr.default || addr };
}
// key file: { address?, publicKey, seed, oracleIndex? } (0600). Seed never logged.
export function loadKeyFile(path) {
  if (!path) return null;
  const j = JSON.parse(readFileSync(path, 'utf8'));
  if (!j.seed || !j.publicKey) throw new Error('key file without seed/publicKey: ' + path);
  return j;
}
export async function accHex(a) { const { addr } = await libs(); return Buffer.from(addr.decodeAccountID(a)).toString('hex').toUpperCase(); }
const param = (name, valueHex) => ({ HookParameter: { HookParameterName: hex(name), HookParameterValue: String(valueHex).toUpperCase() } });

export async function signOp(pool, op, sid, body, oracles) {
  const { keypairs } = await libs();
  const d = sha512h(Buffer.concat([Buffer.from('SHEVR1'), Buffer.from(await accHex(pool), 'hex'), Buffer.from(op), u32(sid), body]));
  return oracles.map((k, i) => {
    const kp = keypairs.deriveKeypair(k.seed);
    const idx = Number.isInteger(k.oracleIndex) ? k.oracleIndex : i;
    return Buffer.concat([Buffer.from([idx]), Buffer.from(keypairs.sign(d.toString('hex'), kp.privateKey), 'hex')]).toString('hex');
  });
}
export async function opTx(pool, op, sid, { body = Buffer.alloc(0), fields = {}, oracles = [] } = {}) {
  const ps = [param('OP', hex(op)), param('SID', u32(sid).toString('hex'))];
  for (const [k, v] of Object.entries(fields)) ps.push(param(k, Buffer.isBuffer(v) ? v.toString('hex') : v));
  if (oracles.length) (await signOp(pool, op, sid, body, oracles)).forEach((s, i) => ps.push(param('S' + i, s)));
  return { TransactionType: 'Invoke', Destination: pool, HookParameters: ps };
}
export const openBody = (cap, deadline) => Buffer.concat([Buffer.from([cap]), u32(deadline)]);
export const payBody = rows => Buffer.concat(rows.map(r => Buffer.concat([Buffer.from([r.seat]), u64(r.drops)])));
export { u64 };

// t2538: what the desk may do with an on-ledger session at ledger cur. The cluster owns sessions; the desk only refunds PAID seats after the deadline.
//   'F'          seats > 0 and cur > deadline (legacy or anchored)
//   'skip-win'   bank v0.7.6 WIN session without tickets: no deadline exists, the hook refuses F (each try burns ~0.23 XAH)
//   'skip-empty' no tickets: never F (nothing to refund) and never C (the desk key is not the cluster roster)
//   null         not expired / no session
export function expiredAction(st, cur) {
  if (!st) return null;
  if (st.mode === 1 || st.deadline == null) return 'skip-win';
  if (!st.deadline || !(Number(cur) > st.deadline)) return null;
  return (Number(st.seats) || 0) > 0 ? 'F' : 'skip-empty';
}
export async function rpcCall(rpc, method, params, fetchImpl = globalThis.fetch) {
  const r = await fetchImpl(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }), signal: AbortSignal.timeout(10000) });
  return (await r.json()).result;
}
// Bank hook v0.5 (T/G buckets). Slot-2 HookHash on the pool. Call B only when this matches.
export const BANK_HOOK_V05_HASH = '91B70A71E8C2B7EA9A15CC07819AD30FF5013708866EF2E65CBEB4E977F3405F';
export const isBankHookV05 = hash => String(hash || '').replace(/^0x/i, '').toUpperCase() === BANK_HOOK_V05_HASH;
// t1914: Payment hashes the hook emitted (HookEmissions.EmittedTxnID). The Invoke hash is not the payout Payment.
export function emittedTxnIds(meta) {
  return (meta && meta.HookEmissions || []).map(e => e && e.HookEmission && e.HookEmission.EmittedTxnID).filter(Boolean).map(s => String(s).toUpperCase());
}
export const hookHashesOf = objects => {
  const hooks = ((objects && objects.account_objects) || []).find(o => o && Array.isArray(o.Hooks)) || ((objects && objects.account_objects) || [])[0] || {};
  const rows = hooks.Hooks || [];
  return rows.map(row => {
    const h = (row && row.Hook) || row || {};
    return h.HookHash ? String(h.HookHash).replace(/^0x/i, '').toUpperCase() : null;
  });
};
export async function readPoolHooks(rpc, pool, fetchImpl = globalThis.fetch) {
  const r = await rpcCall(rpc, 'account_objects', { account: pool, type: 'hook', ledger_index: 'validated' }, fetchImpl);
  const hashes = hookHashesOf(r);
  return { hashes, slot2: hashes[2] || null, v05: isBankHookV05(hashes[2]) };
}

// hook state of the pool → { lastSid, locked, g, tLow, sessions, seats, owed }
export async function readBank(rpc, pool, fetchImpl = globalThis.fetch) {
  const out = { lastSid: 0, locked: 0n, g: null, tLow: null, sessions: new Map(), seats: new Map(), owed: new Map() };
  let marker;
  for (let page = 0; page < 20; page++) {
    const r = await rpcCall(rpc, 'account_namespace', { account: pool, namespace_id: NAMESPACE, ledger_index: 'validated', ...(marker ? { marker } : {}) }, fetchImpl);
    if (!r || r.error) { if (r && (r.error === 'actNotFound' || r.error === 'entryNotFound' || r.error === 'namespaceNotFound')) return out;   /* t1790: fresh mainnet pool has no hook state yet */ throw new Error((r && r.error) || 'account_namespace failed'); }
    for (const e of r.namespace_entries || []) {
      const k = Buffer.from(e.HookStateKey, 'hex'), v = Buffer.from(e.HookStateData, 'hex');
      if (k[0] === 0x47 && k[31] === 0x4C) out.lastSid = v.readUInt32BE(0);
      else if (k[0] === 0x47 && k[31] === 0x42) out.locked = v.readBigUInt64BE(0);
      else if (k[0] === 0x47 && k[31] === 0x47 && v.length >= 8) out.g = v.readBigUInt64BE(0);          // v0.5 stored game pool G
      else if (k[0] === 0x47 && k[31] === 0x59 && v.length >= 1) out.tLow = v[0] === 1;                 // v0.5 T-low flag
      else if (k[0] === 0x53) { const mode = v[3] <= 2 ? v[3] : 0;   // t2538 bank v0.7.6: [3] 0 legacy DLN | 1 WIN not anchored ([4..7] = W, NO deadline) | 2 anchored at the first ticket
        out.sessions.set(k.readUInt32BE(28), { status: v[0], cap: v[1], seats: v[2], mode, deadline: mode === 1 ? null : v.readUInt32BE(4), window: mode === 1 ? v.readUInt32BE(4) : null, bank: v.readBigUInt64BE(8), opened: v.readUInt32BE(16), bonus: v.length >= 28 ? v.readBigUInt64BE(20) : 0n }); }
      else if (k[0] === 0x45) { const sid = k.readUInt32BE(27); if (!out.seats.has(sid)) out.seats.set(sid, new Map()); out.seats.get(sid).set(k[31], { account: v.subarray(0, 20).toString('hex').toUpperCase(), drops: v.readBigUInt64BE(20) }); }
      else if (k[0] === 0x4F) out.owed.set(k.subarray(1, 21).toString('hex').toUpperCase(), v.readBigUInt64BE(0));
    }
    marker = r.marker; if (!marker) break;
  }
  return out;
}

// t1905: keep a warmed websocket + definitions so op K/B at hunt start skip the connect cost. No signing here.
const SUBMIT_POLL_MS = 200;
const SUBMIT_POLL_MAX = 150;   // 30 s, same budget as the old 60 × 1 s loop
let warmClient = null;

export async function warmSubmit({ wss, networkId }) {
  if (!networkAllowed(networkId)) throw new Error('SH+Evr: network ' + networkId + ' not allowed (testnet 21338, or mainnet 21337 with SHEVR_MAINNET=1)');
  const { xrpl, codec } = await libs();
  if (warmClient && warmClient.wss === wss && warmClient.client && warmClient.client.isConnected()) return { ok: true, warmed: true };
  if (warmClient && warmClient.client) { try { await warmClient.client.disconnect(); } catch { /* */ } }
  warmClient = null;
  const client = new xrpl.Client(wss);
  await client.connect();
  const defs = new codec.XrplDefinitions((await client.request({ command: 'server_definitions' })).result);
  warmClient = { client, defs, wss, networkId };
  return { ok: true, warmed: true };
}

async function submitClient(wss) {
  const { xrpl, codec } = await libs();
  if (warmClient && warmClient.wss === wss && warmClient.client && warmClient.client.isConnected()) {
    return { client: warmClient.client, defs: warmClient.defs, owned: false };
  }
  const client = new xrpl.Client(wss);
  await client.connect();
  const defs = new codec.XrplDefinitions((await client.request({ command: 'server_definitions' })).result);
  return { client, defs, owned: true };
}

// Signs with `key` (relayer or test wallet) and submits; waits for validation. Testnet, or mainnet when SHEVR_MAINNET=1 (t1762).
export async function submitWith({ wss, networkId, key, tx, wait = true }) {
  if (!networkAllowed(networkId)) throw new Error('SH+Evr: network ' + networkId + ' not allowed (testnet 21338, or mainnet 21337 with SHEVR_MAINNET=1)');
  const { codec, keypairs } = await libs();
  const { client, defs, owned } = await submitClient(wss);
  try {
    const address = keypairs.deriveAddress(key.publicKey);
    const info = await client.request({ command: 'account_info', account: address, ledger_index: 'current' });
    const cur = await client.request({ command: 'ledger_current' });
    const prepared = { ...tx, Account: address, NetworkID: Number(networkId), Sequence: info.result.account_data.Sequence,
      LastLedgerSequence: Number(cur.result.ledger_current_index) + 20, SigningPubKey: key.publicKey, Fee: '0' };
    const feeRes = await client.request({ command: 'fee', tx_blob: codec.encode(prepared, defs) });
    const need = BigInt((feeRes.result.drops && (feeRes.result.drops.base_fee || feeRes.result.drops.open_ledger_fee)) || '12');
    prepared.Fee = (need + need / 5n + 10n).toString();
    prepared.TxnSignature = keypairs.sign(codec.encodeForSigning(prepared, defs), keypairs.deriveKeypair(key.seed).privateKey);
    const blob = codec.encode(prepared, defs);
    const hash = createHash('sha512').update(Buffer.concat([Buffer.from('54584E00', 'hex'), Buffer.from(blob, 'hex')])).digest('hex').slice(0, 64).toUpperCase();
    const sub = await client.request({ command: 'submit', tx_blob: blob });
    const pre = sub.result && sub.result.engine_result;
    if (pre && /^(tel|tem|tef)/.test(pre)) return { ok: false, txid: hash, result: pre };
    if (!wait) return { ok: null, txid: hash, result: pre };
    for (let i = 0; i < SUBMIT_POLL_MAX; i++) {
      await new Promise(r => setTimeout(r, SUBMIT_POLL_MS));
      let t = null;
      try { t = await client.request({ command: 'tx', transaction: hash }); } catch { /* not yet */ }
      if (t && t.result && t.result.validated) {
        const m = t.result.meta || {};
        const hook = (m.HookExecutions || []).map(h => Buffer.from(h.HookExecution.HookReturnString || '', 'hex').toString().replace(/\0+$/, '')).join(' | ');
        const emitted = emittedTxnIds(m);
        return { ok: m.TransactionResult === 'tesSUCCESS', txid: hash, result: m.TransactionResult, ledger: t.result.ledger_index, hook, emitted };
      }
    }
    return { ok: false, txid: hash, result: 'timeout ' + (pre || '') };
  } finally { if (owned) { try { await client.disconnect(); } catch { /* */ } } }
}
