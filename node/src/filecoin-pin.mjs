// t2192: Filecoin Pin / Warm Storage uploader + bank Invoke OP 'P' (backup CID).
// Off unless cluster.ops.filecoinPin === true. The root Filecoin Pay key never goes on a node.
// Session key (Create data set + Add pieces, 365 days) lives in a 0600 file next to cluster keys, never in settings.
// This module must not sign Xahau SetHook, must not print secrets, must not include .env or private keys in a pack.
import { createHash, sign as edSign, verify as edVerify, createPublicKey, createPrivateKey } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { accountIdOf } from './xahau.mjs';

export const POOL_DEFAULT = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
export const COPIES_DEFAULT = 2;
export const TICK_MS = 6 * 60 * 60 * 1000; // every 6 hours + after a propose file / hunt R
export const PREFIX = 'SHEVR-BKP1';
export const CID_LEN = 36; // raw CIDv1 sha256 (0x01 + codec + 0x12 0x20 + 32)
export const BANK_NS = createHash('sha256').update('sh-evr-bank').digest('hex').toUpperCase();
export const MSG = 'bk';

export function isEnabled(ops = {}) {
  return ops.filecoinPin === true && typeof ops.filecoinSession === 'string' && /^0x[0-9a-fA-F]{40}$/.test(ops.filecoinSession);
}

export function decodeCidv1(s) {
  if (typeof s !== 'string' || s.length < 8) throw new Error('CID string');
  const ALPH = 'abcdefghijklmnopqrstuvwxyz234567';
  const inv = Object.fromEntries([...ALPH].map((c, i) => [c, i]));
  const body = s[0] === 'b' ? s.slice(1).toLowerCase() : s.toLowerCase();
  let bits = '';
  for (const c of body) {
    if (inv[c] == null) throw new Error('CID base32');
    bits += inv[c].toString(2).padStart(5, '0');
  }
  const n = Math.floor(bits.length / 8);
  const raw = Buffer.alloc(n);
  for (let i = 0; i < n; i++) raw[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  if (raw.length !== CID_LEN) throw new Error('CID must decode to 36 bytes (CIDv1 sha256), got ' + raw.length);
  if (raw[0] !== 0x01 || raw[2] !== 0x12 || raw[3] !== 0x20) throw new Error('CID is not CIDv1 sha256');
  return raw;
}

export function contentCid36(buf) {
  const h = createHash('sha256').update(buf).digest();
  return Buffer.concat([Buffer.from([0x01, 0x55, 0x12, 0x20]), h]);
}

export function parsePropose(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('propose not an object');
  const sha = String(obj.sha256 || obj.sha || '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error('propose SHA must be 32 bytes hex');
  const sha32 = Buffer.from(sha, 'hex');
  let cid36;
  if (obj.contentCidHex || obj.cidHex) cid36 = Buffer.from(String(obj.contentCidHex || obj.cidHex).replace(/^0x/i, ''), 'hex');
  else if (obj.contentCid || obj.cid) cid36 = decodeCidv1(String(obj.contentCid || obj.cid));
  else throw new Error('propose CID missing');
  if (cid36.length !== CID_LEN) throw new Error('propose CID must be 36 bytes');
  if (cid36[0] !== 0x01 || cid36[2] !== 0x12 || cid36[3] !== 0x20) throw new Error('propose CID is not CIDv1 sha256');
  return { sha32, cid36, sha256: sha, pieceCid: obj.pieceCid || null };
}

export function bkDigest({ pool20, sha32, cid36, nep }) {
  const nepB = Buffer.alloc(4); nepB.writeUInt32BE(nep >>> 0, 0);
  return createHash('sha512').update(Buffer.concat([Buffer.from(PREFIX), pool20, sha32, cid36, nepB])).digest().subarray(0, 32);
}

export function hookParam(name, value) {
  return { HookParameter: { HookParameterName: Buffer.from(name).toString('hex').toUpperCase(), HookParameterValue: Buffer.from(value).toString('hex').toUpperCase() } };
}

export function signBk(priv, keyIndex, digest) {
  return Buffer.concat([Buffer.from([keyIndex]), edSign(null, digest, priv)]);
}

export function buildBkInvoke({ relayer, pool = POOL_DEFAULT, networkId = 21337, sha32, cid36, nep, signatures = [] } = {}) {
  if (!Buffer.isBuffer(sha32) || sha32.length !== 32) throw new Error('SHA 32');
  if (!Buffer.isBuffer(cid36) || cid36.length !== CID_LEN) throw new Error('CID 36');
  const ps = [hookParam('OP', 'P'), hookParam('SHA', sha32), hookParam('CID', cid36), hookParam('NEP', (() => { const b = Buffer.alloc(4); b.writeUInt32BE(nep >>> 0, 0); return b; })())];
  signatures.forEach((s, i) => {
    if (!Buffer.isBuffer(s) || s.length !== 65) throw new Error('S' + i + ' must be 65 bytes (key index + ed25519 sig)');
    ps.push(hookParam('S' + i, s));
  });
  return {
    TransactionType: 'Invoke',
    Account: relayer,
    Destination: pool,
    HookParameters: ps,
    NetworkID: networkId,
  };
}

export const EXCLUDES = ['.env', '*.pem', '*.secret', 'auth-sessions', 'pending-payouts', 'shevr-payouts', 'ticket-*', '.data', 'review-acks', 'suspect-reviews', 'filecoin-pay.secret', 'session-key.secret', 'owner-user-key.json', 'filecoin-session.json'];

export function encryptArgs(inPath, outPath, passFile) {
  return ['openssl', 'enc', '-aes-256-cbc', '-pbkdf2', '-iter', '600000', '-md', 'sha256', '-salt', '-in', inPath, '-out', outPath, '-pass', 'file:' + passFile];
}
export function decryptArgs(inPath, outPath, passFile) {
  return ['openssl', 'enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '600000', '-md', 'sha256', '-in', inPath, '-out', outPath, '-pass', 'file:' + passFile];
}

export const keyBk = () => { const b = Buffer.alloc(32); b[0] = 0x42; b[1] = 0x4B; return b; };
export const keyBc = () => { const b = Buffer.alloc(32); b[0] = 0x42; b[1] = 0x43; return b; };

export async function hookState(rpc, account, keyBuf, ns = BANK_NS) {
  try {
    const r = await rpc('ledger_entry', { hook_state: { account, key: keyBuf.toString('hex').toUpperCase(), namespace_id: ns }, ledger_index: 'validated' });
    return Buffer.from(r.node.HookStateData, 'hex');
  } catch (e) {
    if (/entryNotFound|entry not found/i.test(String(e.message || e)) || e.rpc === 'entryNotFound') return null;
    throw e;
  }
}

export function sessionPath(keyDir) {
  return join(String(keyDir || '').replace(/\/+$/, '') + '-cluster', 'filecoin-session.json');
}
export function loadSession(keyDir) {
  const f = sessionPath(keyDir); if (!existsSync(f)) return null;
  if ((statSync(f).mode & 0o077) !== 0) chmodSync(f, 0o600);
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; }
}
export function saveSession(keyDir, obj) {
  const f = sessionPath(keyDir), d = dirname(f);
  mkdirSync(d, { recursive: true, mode: 0o700 }); chmodSync(d, 0o700);
  const t = f + '.tmp'; writeFileSync(t, JSON.stringify(obj), { mode: 0o600 }); chmodSync(t, 0o600); renameSync(t, f); return f;
}

const ownerKeyObj = ownerPriv => createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(String(ownerPriv).replace(/^ed/i, ''), 'hex').subarray(0, 32)]), format: 'der', type: 'pkcs8' });
const ownerPubObj = ownerPub => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(String(ownerPub || '').replace(/^ed/i, ''), 'hex')]), format: 'der', type: 'spki' });

// Sealed to the node's ed25519 key, signed by the cluster owner. Body never logged.
export async function filecoinSessionSeedBody(nodePubHex, ownerPriv, obj) {
  const { sealTo } = await import('./cluster-secrets.mjs');
  const box = await sealTo(nodePubHex, obj);
  const sig = edSign(null, Buffer.from('shevr-fcs:v1:' + createHash('sha256').update(box).digest('hex')), ownerKeyObj(ownerPriv)).toString('hex');
  return { box, sig };
}
export async function acceptFilecoinSession({ key, ops, keyDir }, body) {
  const have = loadSession(keyDir);
  if (have && have.sessionKey && have.passphrase && have.authorizedOnChain !== false && String(have.address || '').toLowerCase() === String(ops.filecoinSession || '').toLowerCase()) return 'already have filecoin session';
  const ownerPub = ownerPubObj(ops.owner);
  let okSig = false;
  try { okSig = edVerify(null, Buffer.from('shevr-fcs:v1:' + createHash('sha256').update(String(body.box)).digest('hex')), ownerPub, Buffer.from(String(body.sig), 'hex')); } catch {}
  if (!okSig) return 'refused: not signed by the cluster owner key';
  const { openSealed } = await import('./cluster-secrets.mjs');
  let s; try { s = await openSealed(key, body.box); } catch { return 'refused: box is not for this node'; }
  if (!s || typeof s.sessionKey !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(s.sessionKey)) return 'refused: session key missing';
  if (ops.filecoinSession && String(s.address || '').toLowerCase() !== String(ops.filecoinSession).toLowerCase()) return 'refused: session address does not match settings';
  const stored = { v: 1, address: s.address, rootAddress: s.rootAddress || ops.filecoinRoot || null, sessionKey: s.sessionKey, authorizedOnChain: s.authorizedOnChain !== false, validityDays: s.validityDays || 365 };
  if (typeof s.passphrase === 'string' && s.passphrase) stored.passphrase = s.passphrase;
  saveSession(keyDir, stored);
  return 'stored';
}

export function loadProposeFile(p) {
  if (!p || !existsSync(p)) return null;
  try { return parsePropose(JSON.parse(readFileSync(p, 'utf8'))); } catch { return null; }
}

/**
 * FilecoinPin — idle job. start() from node-main when ops.filecoinPin is on.
 * Upload (Synapse) is optional (this.upload); OP P quorum runs from a propose file or a successful upload.
 */
export class FilecoinPin {
  constructor({
    ops = {}, sessionKeyHex = null, authorizedOnChain = false,
    passFile = null, buildArchive = null, upload = null,
    relayer = null, pool = POOL_DEFAULT, selfId = null, coordOrder = [], liveIds = null,
    tickMs = TICK_MS, log = () => {},
    key = null, net = null, rpc = null, roster = null, proposeFile = null, keyDir = null,
    fallbackMs = 180_000, networkId = 21337,
  } = {}) {
    this.ops = ops;
    this.sessionKeyHex = sessionKeyHex;
    this.authorizedOnChain = authorizedOnChain;
    this.passFile = passFile;
    this.buildArchive = buildArchive;
    this.upload = upload;
    this.relayer = relayer;
    this.pool = pool;
    this.pool20 = accountIdOf(pool);
    this.selfId = selfId;
    this.coordOrder = coordOrder;
    this.liveIds = liveIds;   // t2410: array or fn; stale coordOrder [1,2,3,4,5] must not silence every live node
    this.tickMs = tickMs;
    this.rawLog = log; this.lastMsg = new Map();   // t2197: low logging: the same message is written at most once per 30 min
    this.log = (m, ...r) => { const k = String(m); const t = Date.now(), e = this.lastMsg.get(k); if (e && t - e < 30 * 60_000) return; this.lastMsg.set(k, t); if (this.lastMsg.size > 200) this.lastMsg.clear(); log(m, ...r); };
    this.key = key;
    this.net = net;
    this.rpc = rpc;
    this.roster = roster;
    this.proposeFile = proposeFile;
    this.keyDir = keyDir;
    this.fallbackMs = fallbackMs;
    this.networkId = networkId;
    this.timer = null;
    this.watcher = null;
    this.busy = false;
    this.collected = new Map(); // k -> Map(ki -> sig)
  }
  readySession() {
    if (this.sessionKeyHex && this.authorizedOnChain) return true;
    const s = this.keyDir ? loadSession(this.keyDir) : null;
    if (s && s.sessionKey) {
      this.sessionKeyHex = s.sessionKey;
      this.authorizedOnChain = s.authorizedOnChain !== false;
      return isEnabled(this.ops) && this.authorizedOnChain;
    }
    return false;
  }
  pinOn() { return this.ops && this.ops.filecoinPin === true; }
  attach() {
    if (!this.net) return this;
    const on = (from, m) => this.onMsg(from, m).catch(e => this.log('filecoin-pin msg: ' + e.message));
    if (typeof this.net.tap === 'function') this.net.tap(MSG, on);
    else {
      const prev = this.net.handler;
      this.net.handler = (from, m) => { if (m && m.t === MSG) return on(from, m); if (prev) prev(from, m); };
    }
    return this;
  }
  start() {
    if (this.timer) return this;
    this.attach();
    const go = () => this.tick().catch(e => this.log('filecoin-pin: ' + e.message));
    this.timer = setInterval(go, 30_000); // collect OP P quickly; upload cadence is still tickMs via lastOk
    setTimeout(go, 20_000);
    // t2197: NO fs.watch (t2192a watched the dir that holds node.log: every log line re-triggered tick -> log line -> loop, 2.6 GB log).
    // The 30 s timer is the only trigger; the propose file lives in its own folder (filecoin/) next to nothing else.
    return this;
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    try { if (this.watcher) this.watcher.close(); } catch {}
    this.watcher = null;
  }
  proposeNow() { return loadProposeFile(this.proposeFile); }
  async readCounter() {
    const b = await hookState(this.rpc, this.pool, keyBc());
    return b && b.length >= 4 ? b.readUInt32BE(0) : 0;
  }
  async readRecord() {
    const b = await hookState(this.rpc, this.pool, keyBk());
    if (!b || b.length < 76) return null;
    return { ts: b.readUInt32BE(4), sha32: b.subarray(8, 40), cid36: b.subarray(40, 76) };
  }
  async mySlot() {
    if (!this.roster || !this.key) return null;
    const r = await this.roster();
    const pub = String(this.key.pubHex).toUpperCase();
    const k = (r.keys || []).find(x => String(x.pubHex || x.pub || '').toUpperCase() === pub);
    return k ? (k.slot ?? k.keyIndex) : null;
  }
  ck(p, nep) { return p.sha256 + ':' + p.cid36.toString('hex') + ':' + (nep >>> 0); }
  async onMsg(from, m) {
    if (!m || m.t !== MSG || !this.pinOn()) return;
    const p = parsePropose({ sha256: m.sha256, contentCidHex: m.cidHex });
    const nep = Number(m.nep);
    const k = this.ck(p, nep);
    if (m.op === 'ask') {
      const sig = await this.signPropose(p, nep);
      if (sig && this.net && this.selfId != null) this.net.send(this.selfId, from, { t: MSG, op: 'sig', sha256: p.sha256, cidHex: p.cid36.toString('hex'), nep, ki: sig[0], sigHex: sig.toString('hex') });
      return;
    }
    if (m.op === 'sig') {
      const sig = Buffer.from(String(m.sigHex), 'hex');
      if (sig.length !== 65) return;
      const d = bkDigest({ pool20: this.pool20, sha32: p.sha32, cid36: p.cid36, nep });
      const r = await this.roster();
      const ki = sig[0];
      const rk = (r.keys || []).find(x => (x.slot ?? x.keyIndex) === ki);
      if (!rk) return;
      const pub = Buffer.from(String(rk.pubHex || rk.pub).replace(/^ED/i, ''), 'hex');
      const pk = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub]), format: 'der', type: 'spki' });
      if (!edVerify(null, d, pk, sig.subarray(1))) return;
      const bag = this.collected.get(k) || new Map();
      bag.set(ki, sig);
      this.collected.set(k, bag);
    }
  }
  async signPropose(p, nep) {
    const ki = await this.mySlot();
    if (ki == null || ki > 4) return null;
    return signBk(this.key.priv, ki, bkDigest({ pool20: this.pool20, sha32: p.sha32, cid36: p.cid36, nep }));
  }
  // t2410: filter coordOrder to live ids; if none remain, use sorted live ids. Deterministic across nodes.
  order() {
    const raw = typeof this.liveIds === 'function' ? this.liveIds() : this.liveIds;
    const live = Array.isArray(raw) && raw.length ? raw : null;
    const ord = Array.isArray(this.coordOrder) ? this.coordOrder : [];
    if (live && live.length) return [...ord.filter(id => live.includes(id)), ...live.filter(id => !ord.includes(id)).sort((a, b) => a - b)];
    return [...ord];
  }
  delay() {
    const order = this.order();
    const i = order.indexOf(this.selfId);
    if (i < 0) {
      this.log('filecoin-pin: not in rotation, no-fire', 'selfId', this.selfId, 'order', order);
      return null;
    }
    return i * this.fallbackMs;
  }
  async tick() {
    if (!this.pinOn()) { this.log('filecoin-pin: skipped (pin off)'); return { skipped: true }; }
    if (this.busy) return { skipped: true, busy: true };
    this.busy = true;
    try {
      const p = this.proposeNow();
      if (!p) { this.log('filecoin-pin: no propose yet (session ' + (this.readySession() ? 'ready' : 'absent') + ')'); return { skipped: true, waiting: true }; }
      const pk = p.sha256 + ':' + p.cid36.toString('hex');
      if (this.doneKey === pk && Date.now() - (this.doneAt || 0) < this.tickMs) return { skipped: true, already: true };   // t2197: recorded -> no ledger read for tickMs
      const rec = this.rpc ? await this.readRecord() : null;
      if (rec && rec.sha32.equals(p.sha32) && rec.cid36.equals(p.cid36)) { this.doneKey = pk; this.doneAt = Date.now(); this.log('filecoin-pin: BK already records this CID'); return { skipped: true, already: true }; }
      if (!this.relayer || !this.rpc || !this.key) { this.log('filecoin-pin: propose present, relayer not wired'); return { skipped: true, waiting: true }; }
      const nep = await this.readCounter();
      const k = this.ck(p, nep);
      const own = await this.signPropose(p, nep);
      const bag = this.collected.get(k) || new Map();
      if (own) bag.set(own[0], own);
      this.collected.set(k, bag);
      if (this.net && this.selfId != null) this.net.broadcast(this.selfId, { t: MSG, op: 'ask', sha256: p.sha256, cidHex: p.cid36.toString('hex'), nep });
      const dly = this.delay();
      if (dly == null) return { skipped: true, notCoord: true };
      const waitMs = Math.max(25_000, dly || 0);
      await new Promise(r => setTimeout(r, Math.min(waitMs, this.fallbackMs * 6)));
      const rec2 = await this.readRecord();
      if (rec2 && rec2.sha32.equals(p.sha32) && rec2.cid36.equals(p.cid36)) { this.doneKey = pk; this.doneAt = Date.now(); return { skipped: true, already: true }; }
      const nep2 = await this.readCounter();
      if (nep2 !== nep) return { skipped: true, nepMoved: true };
      const bag2 = this.collected.get(this.ck(p, nep)) || bag;
      const sigs = [...bag2.values()];
      if (sigs.length < 3) { this.log('filecoin-pin: waiting for majority signatures (' + sigs.length + '/3)'); return { skipped: false, waiting: true, sigs: sigs.length }; }
      const tx = buildBkInvoke({ relayer: this.relayer.address, pool: this.pool, networkId: this.networkId, sha32: p.sha32, cid36: p.cid36, nep, signatures: sigs.slice(0, 5) });
      const sg = await this.relayer.prepare(tx);
      const r = await this.relayer.submit(sg);
      this.log('filecoin-pin OP P', r.submitted ? ((r.engine_result || '') + ' ' + (sg.hash || r.hash || '')) : (r.refused || r.error || 'not submitted'));
      return { submitted: !!r.submitted, engine_result: r.engine_result, hash: sg.hash || r.hash, refused: r.refused, sigs: sigs.length };
    } finally { this.busy = false; }
  }
}
