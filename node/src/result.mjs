// Hunt result -> bank hook v0.6 op 'R' (format unchanged since v0.3): PAY = n * (seatIdx 1B + drops 8B BE),
// signed digest D = sha512h("SHEVR1" | pool(20) | 'R' | SID(4) | PAY), Sx = keyIndex(1) + ed25519 sig(64).
import { createHash, sign as edSign, verify as edVerify, createPublicKey } from 'node:crypto';
export const sha512h = b => createHash('sha512').update(b).digest().subarray(0, 32);
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); return b; };
// seats: [{ idx, address }] from the bank state; world: final sim state (banked coins = drops); cap = session bank (tickets + treasure)
export function computePayouts(world, seats, cap) {
  const rows = [];
  for (const s of [...seats].sort((a, b) => a.idx - b.idx)) { const sh = world.ships[s.address]; if (sh && sh.banked > 0) rows.push([s.idx, BigInt(sh.banked)]); }
  let sum = rows.reduce((a, r) => a + r[1], 0n);
  if (sum > BigInt(cap)) { const scaled = rows.map(([i, d]) => [i, d * BigInt(cap) / sum]); return scaled.filter(r => r[1] > 0n); }   // never above the session bank
  return rows;
}
export const payBytes = rows => Buffer.concat(rows.map(([i, d]) => Buffer.concat([Buffer.from([i]), u64(d)])));
export const resultDigest = (pool, sid, rows) => sha512h(Buffer.concat([Buffer.from('SHEVR1'), pool, Buffer.from('R'), u32(sid), payBytes(rows)]));
export const signResult = (privKey, keyIndex, digest) => Buffer.concat([Buffer.from([keyIndex]), edSign(null, digest, privKey)]);
export function verifySig(pub33, digest, sig64) {
  const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub33.subarray(1)]), format: 'der', type: 'spki' });
  try { return edVerify(null, digest, key, sig64); } catch { return false; }
}
// UNSIGNED Invoke (the relayer of the leader signs + submits it; any account may, authority = node signatures)
export function buildInvoke({ relayer, poolAddress, sid, rows, sigs, networkId = 21337 }) {
  const hp = (name, val) => ({ HookParameter: { HookParameterName: Buffer.from(name).toString('hex').toUpperCase(), HookParameterValue: val.toString('hex').toUpperCase() } });
  const params = [hp('OP', Buffer.from('R')), hp('SID', u32(sid))];
  if (rows.length) params.push(hp('PAY', payBytes(rows)));
  sigs.slice(0, 5).forEach((s, i) => params.push(hp('S' + i, s)));
  return { TransactionType: 'Invoke', Account: relayer, Destination: poolAddress, HookParameters: params, NetworkID: networkId };
}
// Phase 3: any signed session op (K close sales, C cancel, R result). D = sha512h("SHEVR1" | pool | OP | SID | body)
export const opDigest = (pool, op, sid, body = Buffer.alloc(0)) => sha512h(Buffer.concat([Buffer.from('SHEVR1'), pool, Buffer.from(op), u32(sid), body]));
export function buildOpInvoke({ relayer, poolAddress, op, sid, extra = [], sigs, networkId = 21337 }) {
  const hp = (name, val) => ({ HookParameter: { HookParameterName: Buffer.from(name).toString('hex').toUpperCase(), HookParameterValue: val.toString('hex').toUpperCase() } });
  const params = [hp('OP', Buffer.from(op)), hp('SID', u32(sid)), ...extra.map(([n, v]) => hp(n, v))];
  sigs.slice(0, 5).forEach((s, i) => params.push(hp('S' + i, s)));
  return { TransactionType: 'Invoke', Account: relayer, Destination: poolAddress, HookParameters: params, NetworkID: networkId };
}
