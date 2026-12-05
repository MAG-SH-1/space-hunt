// Lease request encryption on the nodes (Phase 2, task 5): the Evernode acquire memo, encrypted to the host's MessageKey,
// byte-compatible with evernode-js-client 0.6.x (EncryptionHelper + HostClient acquire):
//   memo = { MemoType "evnAcquireLease", MemoFormat "base64", MemoData = ascii(base64(0x01 || encrypted(JSON(requirement)))) }
//   ed25519 MessageKey (33 B, 0xED prefix): libsodium sealed box to crypto_sign_ed25519_pk_to_curve25519(key[1:])
//   secp256k1 MessageKey (33/65 B): eccrypto ECIES: ephemPub(65) | iv(16) | HMAC-SHA256(32) | AES-256-CBC ciphertext
// Determinism for the cluster: the leader draws the ephemeral material (32-byte seed for ed25519, 32-byte key + 16-byte iv for
// secp256k1) and sends it to the followers over the authenticated node channel; every node rebuilds the same memo bytes and only
// signs the lease 'A' digest if its own bytes hash to the same sha512h(Memos) — so a dishonest leader cannot slip in another
// requirement (e.g. a foreign owner key) under the cluster's signatures. The ephemeral material is never written to disk.
import { createHash, createHmac, createCipheriv, createECDH, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sodiumP = (async () => { const s = require('libsodium-wrappers'); await s.ready; return s; })();
export const sha512h = b => createHash('sha512').update(b).digest().subarray(0, 32);
const VL = n => n <= 192 ? Buffer.from([n]) : (n -= 193, Buffer.from([193 + (n >> 8), n & 255]));
export const keyType = hex => { const b = Buffer.from(hex, 'hex'); return b.length === 33 && b[0] === 0xED ? 'ed25519' : 'secp256k1'; };

// libsodium crypto_box_seal, with the ephemeral key pair from a seed (crypto_box_seal_open-compatible)
export async function sealEd25519(hostKey, msg, seed32) {
  const s = await sodiumP;
  const rpk = s.crypto_sign_ed25519_pk_to_curve25519(Buffer.from(hostKey, 'hex').subarray(1));
  const ek = s.crypto_box_seed_keypair(seed32);
  const nonce = s.crypto_generichash(24, Buffer.concat([ek.publicKey, rpk]));
  return Buffer.concat([ek.publicKey, s.crypto_box_easy(msg, nonce, rpk, ek.privateKey)]);
}
// eccrypto.encrypt(publicKeyTo, msg, { iv, ephemPrivateKey }) re-done with node:crypto (byte-identical)
export function encryptSecp256k1(hostKey, msg, { iv, ephemPrivateKey }) {
  const ecdh = createECDH('secp256k1'); ecdh.setPrivateKey(ephemPrivateKey);
  const ephemPub = ecdh.getPublicKey(null, 'uncompressed');
  let px = ecdh.computeSecret(Buffer.from(hostKey, 'hex')); let z = 0; while (z < px.length - 1 && px[z] === 0) z++; px = px.subarray(z);   // BN.toArray() drops leading zeros
  const h = createHash('sha512').update(px).digest(), encKey = h.subarray(0, 32), macKey = h.subarray(32);
  const c = createCipheriv('aes-256-cbc', encKey, iv); const ct = Buffer.concat([c.update(msg), c.final()]);
  const mac = createHmac('sha256', macKey).update(Buffer.concat([iv, ephemPub, ct])).digest();
  return Buffer.concat([ephemPub, iv, mac, ct]);
}
export function newEphemeral(hostKey) { return keyType(hostKey) === 'ed25519' ? { seed: randomBytes(32).toString('hex') } : { ephemPrivateKey: randomBytes(32).toString('hex'), iv: randomBytes(16).toString('hex') }; }
export async function encryptRequirement(hostKey, requirement, eph) {
  const msg = Buffer.from(JSON.stringify(requirement));
  const enc = keyType(hostKey) === 'ed25519' ? await sealEd25519(hostKey, msg, Buffer.from(eph.seed, 'hex'))
    : encryptSecp256k1(hostKey, msg, { iv: Buffer.from(eph.iv, 'hex'), ephemPrivateKey: Buffer.from(eph.ephemPrivateKey, 'hex') });
  return Buffer.concat([Buffer.from([0x01]), enc]).toString('base64');
}
// serialized Memo object (inner, EA … E1) exactly as the lease hook v2 hashes it: sha512h(EA 7C type 7D data 7E format E1)
export function memoObject(dataB64) {
  const t = Buffer.from('evnAcquireLease'), d = Buffer.from(dataB64, 'ascii'), f = Buffer.from('base64');
  return Buffer.concat([Buffer.from([0xEA, 0x7C]), VL(t.length), t, Buffer.from([0x7D]), VL(d.length), d, Buffer.from([0x7E]), VL(f.length), f, Buffer.from([0xE1])]);
}
export async function buildAcquireMemo(hostKey, requirement, eph) {
  if (!/^(ED[0-9A-F]{64}|0[23][0-9A-F]{64}|04[0-9A-F]{128})$/i.test(hostKey)) throw new Error('host MessageKey not set or invalid — refuse to send an unencrypted lease request');
  const data = await encryptRequirement(hostKey, requirement, eph);
  const obj = memoObject(data);
  if (obj.length > 1200) throw new Error('acquire memo too big for the lease hook (MEMO_MAX 1200): ' + obj.length);
  const hex = s => Buffer.from(s).toString('hex').toUpperCase();
  return { data, memo: { Memo: { MemoType: hex('evnAcquireLease'), MemoData: hex(data), MemoFormat: hex('base64') } }, memoObj: obj, memoHash: sha512h(obj) };
}
// lease hook v2 'A' digest: sha512h("SHEVR-LEASE1" | pool(20) | 'A' | HST(20) | LTK(32) | LXP(4) | sha512h(Memos))
export function leaseAcquireDigest({ pool, host20, ltk, lxp, memoHash }) {
  const x = Buffer.alloc(4); x.writeUInt32BE(lxp >>> 0);
  return sha512h(Buffer.concat([Buffer.from('SHEVR-LEASE1'), pool, Buffer.from('A'), host20, ltk, x, memoHash]));
}
// cluster flow: leader proposes (with the ephemeral material, sent only over the authenticated node mesh), followers verify
export async function proposeAcquire({ hostKey, requirement, pool, host20, ltk, lxp }) {
  const eph = newEphemeral(hostKey);
  const m = await buildAcquireMemo(hostKey, requirement, eph);
  return { proposal: { t: 'lease?', hostKey, requirement, host20: host20.toString('hex'), ltk: ltk.toString('hex'), lxp, eph, memoHash: m.memoHash.toString('hex') }, memo: m, digest: leaseAcquireDigest({ pool, host20, ltk, lxp, memoHash: m.memoHash }) };
}
export async function verifyAcquire(p, { pool, expectOwner, hostKeyFromLedger }) {
  if (hostKeyFromLedger && hostKeyFromLedger.toUpperCase() !== p.hostKey.toUpperCase()) return { ok: false, why: 'host key differs from the ledger MessageKey' };
  if (expectOwner && p.requirement.owner_pubkey !== expectOwner) return { ok: false, why: 'requirement owner is not the cluster owner key' };
  const m = await buildAcquireMemo(p.hostKey, p.requirement, p.eph);
  if (m.memoHash.toString('hex') !== p.memoHash) return { ok: false, why: 'memo bytes differ' };
  return { ok: true, digest: leaseAcquireDigest({ pool, host20: Buffer.from(p.host20, 'hex'), ltk: Buffer.from(p.ltk, 'hex'), lxp: p.lxp, memoHash: m.memoHash }), memo: m };
}
// read-only: the host's MessageKey from the ledger (account_info); null when the host has none set
export async function fetchMessageKey(host, rpc = 'https://xahau.network') {
  const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'account_info', params: [{ account: host, ledger_index: 'validated' }] }) });
  const j = await r.json(); return (j.result && j.result.account_data && j.result.account_data.MessageKey) || null;
}
// t1974: tenant side — decrypt the host's reply (evnAcquireSuccess / evnExtendSuccess memo) with the bank's MessageKey private part.
// eccrypto ECIES (secp256k1): ephemPub(65) | iv(16) | mac(32) | ct ; private key format '00' + 32-byte hex (evernode-js-client style).
import { createDecipheriv, timingSafeEqual } from 'node:crypto';
export function decryptSecp256k1(privHex, enc) {
  const priv = Buffer.from(String(privHex).replace(/^00(?=[0-9a-fA-F]{64}$)/, ''), 'hex');
  const ephemPub = enc.subarray(0, 65), iv = enc.subarray(65, 81), mac = enc.subarray(81, 113), ct = enc.subarray(113);
  const ecdh = createECDH('secp256k1'); ecdh.setPrivateKey(priv);
  let px = ecdh.computeSecret(ephemPub); let z = 0; while (z < px.length - 1 && px[z] === 0) z++; px = px.subarray(z);
  const h = createHash('sha512').update(px).digest(), encKey = h.subarray(0, 32), macKey = h.subarray(32);
  const want = createHmac('sha256', macKey).update(Buffer.concat([iv, ephemPub, ct])).digest();
  if (!timingSafeEqual(want, mac)) throw new Error('bad MAC (not for this key)');
  const d = createDecipheriv('aes-256-cbc', encKey, iv); return Buffer.concat([d.update(ct), d.final()]);
}
// memo data (base64 ascii) -> JSON; prefix 0x01 = encrypted, 0x00 = plain
export function decryptReply(privHex, dataB64) {
  const raw = Buffer.from(dataB64, 'base64');
  if (raw[0] === 0) return JSON.parse(raw.subarray(1).toString());
  if (raw[0] !== 1) throw new Error('unknown reply prefix ' + raw[0]);
  return JSON.parse(decryptSecp256k1(privHex, raw.subarray(1)).toString());
}
export function newMessageKey() { const e = createECDH('secp256k1'); e.generateKeys(); return { publicKey: e.getPublicKey('hex', 'compressed').toUpperCase(), privateKey: '00' + e.getPrivateKey('hex').padStart(64, '0') }; }
