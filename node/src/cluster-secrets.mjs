// t1998u option A: CLUSTER-ONLY keys held by the roster nodes (never rshunt / main wallet keys):
//   owner  = ed25519 HotPocket user key of the cluster: uploads the bundle to new instances, signs contract updates (launch.owner)
//   msg    = secp256k1 cluster MessageKey: decrypts the hosts' lease replies (rshunt's MessageKey is switched to it by one AccountSet)
// Stored next to the node key dir in its own 0700 dir, file 0600 (<keyDir>-cluster/cluster-secrets.json). Never logged, never in
// settings (settings carry only the PUBLIC parts: ops.owner, ops.messageKey). Distribution: a node that lacks them asks over the
// authenticated node mesh; a holder answers ONLY if the asker's node key is a CURRENT on-ledger roster key, with a libsodium sealed
// box to the asker's node key (ed25519 -> curve25519). The receiver accepts only if the public parts match its settings.
import sodiumMod from 'libsodium-wrappers';
import { createECDH, createPublicKey, createPrivateKey, randomBytes } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, chmodSync, statSync } from 'node:fs';
import { join } from 'node:path';
const sodium = sodiumMod.default || sodiumMod;
export const secretsDir = keyDir => keyDir.replace(/\/+$/, '') + '-cluster';
export const secretsFile = keyDir => join(secretsDir(keyDir), 'cluster-secrets.json');
// public parts of a secrets object
export function publicOf(sec) {
  const seed = Buffer.from(String(sec.ownerPriv).replace(/^ed/i, ''), 'hex').subarray(0, 32);
  const pk = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
  const owner = 'ed' + Buffer.from(createPublicKey(pk).export({ format: 'jwk' }).x, 'base64url').toString('hex');
  const e = createECDH('secp256k1'); e.setPrivateKey(Buffer.from(String(sec.msgPriv).replace(/^00(?=[0-9a-fA-F]{64}$)/, ''), 'hex'));
  return { owner, messageKey: e.getPublicKey('hex', 'compressed').toUpperCase() };
}
export function secretsWhy(sec, ops = {}) {
  if (!sec || !sec.ownerPriv || !sec.msgPriv) return 'incomplete';
  let p; try { p = publicOf(sec); } catch { return 'malformed'; }
  if (!ops.owner || p.owner !== String(ops.owner).toLowerCase()) return 'owner key does not match settings.ops.owner';
  if (!ops.messageKey || p.messageKey !== String(ops.messageKey).toUpperCase()) return 'MessageKey does not match settings.ops.messageKey';
  return null;
}
// new cluster keys (tests, or the one-time generation on a trusted machine; caller writes them 0600 and prints only publicOf)
export function newClusterSecrets() {
  const seed = randomBytes(32);
  const pk = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
  const pub = Buffer.from(createPublicKey(pk).export({ format: 'jwk' }).x, 'base64url');
  const e = createECDH('secp256k1'); e.generateKeys();
  return { v: 1, ownerPriv: 'ed' + Buffer.concat([seed, pub]).toString('hex'), msgPriv: '00' + e.getPrivateKey('hex').padStart(64, '0') };
}
export function saveSecrets(keyDir, sec) {
  const d = secretsDir(keyDir); mkdirSync(d, { recursive: true, mode: 0o700 }); chmodSync(d, 0o700);
  const f = secretsFile(keyDir), t = f + '.tmp'; writeFileSync(t, JSON.stringify(sec), { mode: 0o600 }); chmodSync(t, 0o600); renameSync(t, f); return f;
}
export function loadSecrets(keyDir) {
  const f = secretsFile(keyDir); if (!existsSync(f)) return null;
  if ((statSync(f).mode & 0o077) !== 0) chmodSync(f, 0o600);
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; }
}
// sealed box to a node key (ED + 32B) / open with the node's own ed25519 KeyObject
export async function sealTo(nodePubHex, obj) {
  await sodium.ready; const pk = sodium.crypto_sign_ed25519_pk_to_curve25519(Buffer.from(String(nodePubHex).replace(/^ED/i, ''), 'hex'));
  return Buffer.from(sodium.crypto_box_seal(Buffer.from(JSON.stringify(obj)), pk)).toString('base64');
}
export async function openSealed(nodeKey, b64) {
  await sodium.ready;
  const seed = Buffer.from(nodeKey.priv.export({ format: 'jwk' }).d, 'base64url'), pub = Buffer.from(nodeKey.pubHex.replace(/^ED/i, ''), 'hex');
  const cpk = sodium.crypto_sign_ed25519_pk_to_curve25519(pub), csk = sodium.crypto_sign_ed25519_sk_to_curve25519(Buffer.concat([seed, pub]));
  return JSON.parse(Buffer.from(sodium.crypto_box_seal_open(Buffer.from(b64, 'base64'), cpk, csk)).toString());
}
// mesh sync: ask (no secrets yet) / serve (holder, asker must be a current roster key) / accept (public parts must match settings)
export class SecretsSync {
  // o: id, key (node key), keyDir, net (send/broadcast), peers [{id,pub}], ops (settings.ops), roster async () -> {keys}, log
  constructor(o) { Object.assign(this, { log: () => {}, askMs: 60_000, serveGapMs: 30_000 }, o); this.sec = loadSecrets(this.keyDir); if (this.sec && secretsWhy(this.sec, this.ops)) { this.log('stored cluster keys do not match settings; ignored'); this.sec = null; } this.served = new Map(); }
  has() { return !!this.sec; }
  ask() { if (!this.sec) this.net.broadcast(this.id, { t: 'sec?' }); }
  async onMsg(from, m) {
    if (m.t === 'sec?') {
      if (!this.sec) return;
      const p = this.peers.find(x => x.id === from); if (!p) return;
      const r = await this.roster(); if (!r.keys.some(k => k.pubHex === String(p.pub).toUpperCase())) { this.log('cluster keys refused to node', from, '(not a roster key)'); return; }
      if (Date.now() - (this.served.get(from) || 0) < this.serveGapMs) return; this.served.set(from, Date.now());
      this.net.send(this.id, from, { t: 'sec!', box: await sealTo(p.pub, this.sec) }); this.log('cluster keys sent (sealed) to roster node', from);
    } else if (m.t === 'sec!') {
      if (this.sec) return;
      let s; try { s = await openSealed(this.key, m.box); } catch { this.log('sealed box from', from, 'did not open'); return; }
      const why = secretsWhy(s, this.ops); if (why) { this.log('cluster keys from', from, 'refused:', why); return; }
      saveSecrets(this.keyDir, s); this.sec = s; this.log('cluster keys received from', from, 'and stored 0600');
    }
  }
}
// first seeding (once, from the trusted machine that generated the keys): body { box: sealTo(nodePub, secrets), sig } where
// sig = ed25519 by the CLUSTER OWNER key over "shevr-keys:v1:" + sha256(box). The node accepts it if the box opens with its own node key,
// the public parts match settings.ops, and sig verifies with settings.ops.owner. Delivered by POST /keys (plain body; only the node can open it).
import { createHash as _h, sign as _s, verify as _v } from 'node:crypto';
const ownerKeyObj = ownerPriv => createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(String(ownerPriv).replace(/^ed/i, ''), 'hex').subarray(0, 32)]), format: 'der', type: 'pkcs8' });
export async function seedBody(nodePubHex, sec) { const box = await sealTo(nodePubHex, sec); return { box, sig: _s(null, Buffer.from('shevr-keys:v1:' + _h('sha256').update(box).digest('hex')), ownerKeyObj(sec.ownerPriv)).toString('hex') }; }
export async function acceptSeed(sync, body) {
  if (sync.sec) return 'already have cluster keys';
  const ownerPub = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(String(sync.ops.owner || '').replace(/^ed/i, ''), 'hex')]), format: 'der', type: 'spki' });
  let okSig = false; try { okSig = _v(null, Buffer.from('shevr-keys:v1:' + _h('sha256').update(String(body.box)).digest('hex')), ownerPub, Buffer.from(String(body.sig), 'hex')); } catch {}
  if (!okSig) return 'refused: not signed by the cluster owner key';
  let s; try { s = await openSealed(sync.key, body.box); } catch { return 'refused: box is not for this node'; }
  const why = secretsWhy(s, sync.ops); if (why) return 'refused: ' + why;
  saveSecrets(sync.keyDir, s); sync.sec = s; sync.log('cluster keys seeded by the owner and stored 0600'); return 'stored';
}
