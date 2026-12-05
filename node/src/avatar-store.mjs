// t2300c (display only): profile avatars replicated over the node mesh, like DO comms-server t1244u but without SQLite/disk of one server.
//   blob   content-addressed: h = sha256(webp256 || webp64).slice(0,32) (the DO hash rule) -> <dir>/<h>-256.webp, <h>-64.webp.
//          Any node checks h and the WebP shape (checkAvatarWebp) before storing a blob it got from a peer.
//   assign per wallet last-writer-wins register {h|null, at, by}; newer at wins, tie -> larger h (null < hash). null = removed.
//   hist   the change log used for the daily limit (DO avatar_log: by=a AND address=a within 24 h, set + remove), kept 48 h, merged as a set.
// Mesh '_av': {k:'op', op, f?:{256,64} (base64)} on a change; {k:'dig', h} every tick -> a differing peer answers {k:'dump'};
//   a node missing a blob asks {k:'get', h} one peer at a time and gets {k:'blob', h, f}. Unknown to t2293/t2294 nodes (ignored).
// Not part of hunt-core / the state hash.
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { checkAvatarWebp } from './avatar-codec.mjs';
export const AVMSG = '_av', DAY = 24 * 3600 * 1000, SIZES = [256, 64];
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, isAddr = a => typeof a === 'string' && R_ADDR.test(a), H_RE = /^[0-9a-f]{32}$/;
export const avHash = (b256, b64) => createHash('sha256').update(b256).update(b64).digest('hex').slice(0, 32);
const newer = (x, cur) => !cur || x.at > cur.at || (x.at === cur.at && String(x.h || '') > String(cur.h || ''));
export class AvatarStore {
  constructor({ dir, id = 0, seed = null, seedDir = null, staff = new Set(), now = () => Date.now(), log = () => {}, maxBlobs = 5000, futureMs = 10 * 60 * 1000, pin = null } = {}) {
    Object.assign(this, { dir, id, staff, now, log, maxBlobs, futureMs, pin });   // pin: optional (h, {256,64}) => Promise, e.g. a Filecoin/IPFS pin of a new upload; OFF (null) in node-main
    this.assign = new Map(); this.hist = new Map(); this.have = new Set(); this.want = new Map(); this.peers = new Set(); this.listeners = new Set(); this.net = null; this.saveT = null; this._rr = 0;
    this.stats = { ops: 0, blobsIn: 0, blobsOut: 0, refused: 0, dumpsIn: 0, dumpsOut: 0, gc: 0, asks: 0 };
    if (dir) { mkdirSync(dir, { recursive: true }); for (const f of readdirSync(dir)) { const m = /^([0-9a-f]{32})-256\.webp$/.exec(f); if (m && existsSync(join(dir, m[1] + '-64.webp'))) this.have.add(m[1]); } }
    if (seed && seed.v === 1 && seed.avatars) for (const [a, r] of Object.entries(seed.avatars)) {   // migration seed (DO comms.db avatars row + its two files)
      if (!isAddr(a) || !r || !H_RE.test(r.h)) continue;
      if (!this.have.has(r.h) && seedDir) { try { this.putBlob(r.h, readFileSync(join(seedDir, r.h + '-256.webp')), readFileSync(join(seedDir, r.h + '-64.webp'))); } catch (e) { log('[avatar] seed blob ' + e.message); } }
      this.apply({ o: 'set', a, h: r.h, at: +r.at || 0, by: a, seed: true }, { quiet: true, save: false, noHist: true });
    }
    if (dir) { try { const j = JSON.parse(readFileSync(join(dir, 'avatars.json'), 'utf8')); this.applyDump(j, false); } catch {} }
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { for (const f of this.listeners) { try { f(ev); } catch (e) { this.log('[avatar] listener ' + e.message); } } }
  hashOf(a) { const r = this.assign.get(a); return r && r.h && this.have.has(r.h) ? r.h : null; }
  urlOf(a) { const h = this.hashOf(a); return h ? '/api/comms/av/' + h : null; }
  assigned(h) { for (const r of this.assign.values()) if (r.h === h) return true; return false; }
  file(h, z) { return join(this.dir, h + '-' + z + '.webp'); }
  read(h, z) { if (!H_RE.test(h) || !SIZES.includes(+z) || !this.have.has(h)) return null; try { return readFileSync(this.file(h, z)); } catch { return null; } }
  putBlob(h, b256, b64) {
    if (!H_RE.test(h) || !checkAvatarWebp(b256, 256) || !checkAvatarWebp(b64, 64) || avHash(b256, b64) !== h) { this.stats.refused++; return false; }
    if (this.have.has(h)) return true;
    try { for (const [z, b] of [[256, b256], [64, b64]]) { const f = this.file(h, z), t = f + '.tmp'; writeFileSync(t, b, { mode: 0o600 }); renameSync(t, f); } } catch (e) { this.log('[avatar] write ' + e.message); return false; }
    this.have.add(h); this.want.delete(h);
    for (const [a, r] of this.assign) if (r.h === h) this.emit({ t: 'avatar', address: a, avatar: this.urlOf(a) });   // a late blob makes an assignment visible
    return true;
  }
  full() { return this.have.size >= this.maxBlobs; }
  validOp(op) { return !!(op && op.o === 'set' && isAddr(op.a) && isAddr(op.by) && (op.h === null || H_RE.test(op.h)) && Number.isFinite(+op.at) && +op.at > 0 && +op.at <= this.now() + this.futureMs
    && (op.by === op.a || (this.staff.has(op.by) && op.h === null))); }
  // -> true if the visible state changed
  apply(op, { quiet = false, save = true, noHist = false } = {}) {
    if (!this.validOp(op)) { this.stats.refused++; return false; }
    const x = { h: op.h || null, at: +op.at, by: op.by }; let ch = false;
    if (!noHist) { const l = this.hist.get(op.by) || []; const k = op.a + '|' + x.at + '|' + (x.h || '-'); if (!l.some(e => e.k === k)) { l.push({ k, a: op.a, at: x.at }); this.hist.set(op.by, l); ch = true; } }
    const cur = this.assign.get(op.a);
    if (newer(x, cur)) { const before = this.urlOf(op.a); this.assign.set(op.a, x); ch = true; if (x.h && !this.have.has(x.h)) this.want.set(x.h, this.want.get(x.h) || 0);
      const after = this.urlOf(op.a); if (!quiet && before !== after) this.emit({ t: 'avatar', address: op.a, avatar: after }); }
    if (ch) { this.stats.ops++; if (save) this.saveSoon(); }
    return ch;
  }
  changes(a) { const t = this.now() - DAY; return (this.hist.get(a) || []).filter(e => e.a === a && e.at > t).length; }   // DO avChanges
  // local writes (comms-api checks auth, raven, limit first)
  set(a, out) {
    const h = avHash(out[256], out[64]); if (!this.putBlob(h, out[256], out[64])) return null;
    const cur = this.assign.get(a), op = { o: 'set', a, h, at: Math.max(this.now(), cur ? cur.at + 1 : 0), by: a };
    this.apply(op); this.send({ k: 'op', op, f: { 256: out[256].toString('base64'), 64: out[64].toString('base64') } });
    if (this.pin) Promise.resolve().then(() => this.pin(h, out)).catch(e => this.log('[avatar] pin ' + (e && e.message)));   // best effort, never blocks or changes the result
    return h;
  }
  remove(a, by = a) { const cur = this.assign.get(a); if (!cur || !cur.h) return false; const op = { o: 'set', a, h: null, at: Math.max(this.now(), cur.at + 1), by }; this.apply(op); this.send({ k: 'op', op }); return true; }
  dump() { return { v: 1, assign: Object.fromEntries(this.assign), hist: Object.fromEntries([...this.hist].map(([b, l]) => [b, l.map(e => [e.a, e.at, e.k.split('|')[2]])])) }; }
  applyDump(d, save = true) {
    let n = 0; if (!d || d.v !== 1) return 0;
    for (const [b, l] of Object.entries(d.hist || {})) if (Array.isArray(l)) for (const e of l.slice(-200)) if (Array.isArray(e) && isAddr(e[0]) && isAddr(b)) {
      const h = e[2] === '-' ? null : e[2]; if (h !== null && !H_RE.test(String(h))) continue; const k = e[0] + '|' + (+e[1]) + '|' + (h || '-'); const L = this.hist.get(b) || [];
      if (!L.some(x => x.k === k) && +e[1] > this.now() - 2 * DAY && +e[1] <= this.now() + this.futureMs) { L.push({ k, a: e[0], at: +e[1] }); this.hist.set(b, L); n++; } }
    for (const [a, r] of Object.entries(d.assign || {})) if (r) n += this.apply({ o: 'set', a, h: r.h || null, at: +r.at, by: r.by }, { quiet: !save, save: false, noHist: true }) ? 1 : 0;
    if (n && save) this.saveSoon(); return n;
  }
  digest() { const h = createHash('sha256'); for (const a of [...this.assign.keys()].sort()) { const r = this.assign.get(a); h.update(`${a}|${r.h || '-'}|${r.at}|${r.by};`); }
    const t = this.now() - DAY; for (const b of [...this.hist.keys()].sort()) for (const k of this.hist.get(b).filter(e => e.at > t).map(e => e.k).sort()) h.update(`${b}|${k};`);
    return h.digest('hex').slice(0, 32); }
  prune() { const t = this.now() - 2 * DAY; for (const [b, l] of this.hist) { const k = l.filter(e => e.at > t); if (k.length) this.hist.set(b, k); else this.hist.delete(b); } }
  gc(minAgeMs = DAY) {   // unassigned blobs older than a day (DO drops them at once; the delay covers replication races)
    if (!this.dir) return 0; let n = 0; const used = new Set([...this.assign.values()].map(r => r.h).filter(Boolean));
    for (const h of [...this.have]) { if (used.has(h)) continue; let age = 0; try { age = this.now() - statSync(this.file(h, 256)).mtimeMs; } catch {} if (age < minAgeMs) continue;
      for (const z of SIZES) { try { unlinkSync(this.file(h, z)); } catch {} } this.have.delete(h); n++; }
    this.stats.gc += n; return n; }
  saveSoon() { if (!this.dir || this.saveT) return; this.saveT = setTimeout(() => { this.saveT = null; this.save(); }, 500); if (this.saveT.unref) this.saveT.unref(); }
  save() { if (!this.dir) return; try { this.prune(); const f = join(this.dir, 'avatars.json'), t = f + '.tmp'; writeFileSync(t, JSON.stringify(this.dump())); renameSync(t, f); } catch (e) { this.log('[avatar] save ' + e.message); } }
  // mesh
  attach(net) { this.net = net; if (typeof net.tap === 'function') net.tap(AVMSG, (from, m) => this.onMsg(from, m)); return this; }
  send(body, to = null) { if (!this.net) return; const m = { t: AVMSG, ...body }; try { if (to == null) this.net.broadcast(this.id, m); else this.net.send(this.id, to, m); } catch {} }
  tick() {
    this.send({ k: 'dig', h: this.digest() });
    const peers = [...this.peers]; let n = 0;
    for (const h of [...this.want.keys()]) { if (this.have.has(h) || !this.assigned(h)) { this.want.delete(h); continue; } if (!peers.length || n >= 5) break;
      const to = peers[(this._rr++) % peers.length]; this.send({ k: 'get', h }, to); this.stats.asks++; n++; }
  }
  onMsg(from, m) {
    try {
      if (!m || typeof m !== 'object') return; this.peers.add(from);
      if (m.k === 'op' && m.op) { if (m.f && m.op.h && !this.have.has(m.op.h)) this.blobIn(m.op.h, m.f); this.apply(m.op); }
      else if (m.k === 'dig' && typeof m.h === 'string' && m.h !== this.digest()) { this.stats.dumpsOut++; this.send({ k: 'dump', d: this.dump() }, from); }
      else if (m.k === 'dump' && m.d) { this.stats.dumpsIn++; this.applyDump(m.d); }
      else if (m.k === 'get' && H_RE.test(String(m.h)) && this.have.has(m.h)) { const a = this.read(m.h, 256), b = this.read(m.h, 64); if (a && b) { this.stats.blobsOut++; this.send({ k: 'blob', h: m.h, f: { 256: a.toString('base64'), 64: b.toString('base64') } }, from); } }
      else if (m.k === 'blob' && H_RE.test(String(m.h)) && m.f) this.blobIn(m.h, m.f);
    } catch (e) { this.log('[avatar] msg ' + e.message); }
  }
  blobIn(h, f) { if (typeof f[256] !== 'string' || typeof f[64] !== 'string' || f[256].length > 700000 || f[64].length > 700000) { this.stats.refused++; return false; }
    const ok = this.putBlob(h, Buffer.from(f[256], 'base64'), Buffer.from(f[64], 'base64')); if (ok) this.stats.blobsIn++; return ok; }
  info() { return { avatars: [...this.assign.values()].filter(r => r.h).length, blobs: this.have.size, missing: [...this.want.keys()].filter(h => this.assigned(h) && !this.have.has(h)).length, digest: this.digest(), ...this.stats }; }
}
