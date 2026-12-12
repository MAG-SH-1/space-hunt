// t2835 item 2 (captain 00:47): ONE sign-in session per wallet. The Pages Function (spacehunt.space) issues stateless sh-session tokens
// {sub, sid, iat, aat, exp}; aat = time of the original Xaman sign-in (signed, refresh keeps it). The nodes keep the newest session per wallet:
//   record a -> {sid, aat, ended}. Order (commutative, so every node converges): higher aat wins; equal aat -> ended wins; then larger sid.
//   A token is CURRENT if there is no record, or record.sid === token.sid and not ended, or token.aat beats the record (= a newer sign-in: it
//   becomes the record). Otherwise it is REVOKED (superseded by a newer sign-in, or ended by /api/xaman-auth/end).
// Replication: mesh '_as' {k:'op', r} on change, {k:'dig', h} every tick -> a differing peer answers {k:'dump'}. File: <dir>/sessions.json.
// Records older than 8 days (Pages hard cap 7 days after sign-in) are dropped. Display/auth only: never part of hunt-core or the state hash.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
export const ASMSG = '_as', KEEP_S = 8 * 24 * 3600;
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, isAddr = a => typeof a === 'string' && R_ADDR.test(a);
const okSid = s => typeof s === 'string' && s.length > 0 && s.length <= 128;
const norm = r => r && isAddr(r.a) && okSid(r.sid) && Number.isFinite(+r.aat) && +r.aat > 0 ? { a: r.a, sid: r.sid, aat: Math.floor(+r.aat), ended: !!r.ended } : null;
export const beats = (x, cur) => !cur || x.aat > cur.aat || (x.aat === cur.aat && (x.ended && !cur.ended || (x.ended === cur.ended && x.sid > cur.sid)));
export class AuthSessions {
  constructor({ file = null, id = 0, now = () => Date.now(), log = () => {} } = {}) {
    Object.assign(this, { file, id, now, log }); this.recs = new Map(); this.listeners = new Set(); this.net = null; this.saveT = null;
    this.stats = { seen: 0, revokes: 0, ops: 0, dumpsIn: 0, dumpsOut: 0 };
    if (file) { try { const j = JSON.parse(readFileSync(file, 'utf8')); for (const r of (j && j.recs) || []) this.apply(r, { quiet: true, save: false, send: false }); } catch {} }
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(a, keepSid, endedSid = null) { this.stats.revokes++; for (const f of this.listeners) { try { f(a, keepSid, endedSid); } catch (e) { this.log('auth-sessions listener', e.message); } } }
  // -> true if the record changed. A change = every other sid of this wallet is revoked (listeners close their sockets).
  apply(r0, { quiet = false, save = true, send = true } = {}) {
    const r = norm(r0); if (!r || r.aat < Math.floor(this.now() / 1000) - KEEP_S) return false;
    const cur = this.recs.get(r.a); if (!beats(r, cur)) return false;
    this.recs.set(r.a, r); this.stats.ops++;
    if (save) this.saveSoon(); if (send) this.send({ k: 'op', r });
    if (!quiet) this.emit(r.a, r.ended ? null : r.sid, r.ended ? r.sid : null);   // ended: listeners get the signed-out sid (watch -> 'ended', not 'revoked')
    return true;
  }
  // status of a token: 'current' | 'revoked'. tok = {address, sid, aat}. A token without sid (Xaman OAuth) is never part of this rule.
  status(t) { if (!t || !isAddr(t.address) || !okSid(t.sid)) return 'current'; const cur = this.recs.get(t.address); if (!cur) return 'current';
    if (cur.sid === t.sid) return cur.ended ? 'revoked' : 'current';
    return Number.isFinite(+t.aat) && beats({ a: t.address, sid: t.sid, aat: Math.floor(+t.aat), ended: false }, cur) ? 'current' : 'revoked'; }
  // a verified token arrived on this node: register it (newer sign-in -> becomes current + revokes the rest). -> status after.
  see(t) { if (!t || !isAddr(t.address) || !okSid(t.sid) || !Number.isFinite(+t.aat)) return 'current'; this.stats.seen++;
    const st = this.status(t); if (st === 'current') this.apply({ a: t.address, sid: t.sid, aat: t.aat }); return st; }
  // only a still-current sid can be ended; the end record carries the token's aat (ended wins the tie, a later sign-in still beats it)
  end(t) { if (!t || !isAddr(t.address) || !okSid(t.sid) || this.status(t) !== 'current') return false; return this.apply({ a: t.address, sid: t.sid, aat: t.aat, ended: true }); }
  current(a) { const r = this.recs.get(a); return r && !r.ended ? r.sid : null; }
  gc() { const lim = Math.floor(this.now() / 1000) - KEEP_S; let n = 0; for (const [a, r] of this.recs) if (r.aat < lim) { this.recs.delete(a); n++; } if (n) this.saveSoon(); return n; }
  dump() { return { v: 1, recs: [...this.recs.values()] }; }
  digest() { const h = createHash('sha256'); for (const a of [...this.recs.keys()].sort()) { const r = this.recs.get(a); h.update(`${a}|${r.sid}|${r.aat}|${r.ended ? 1 : 0};`); } return h.digest('hex').slice(0, 32); }
  saveSoon() { if (!this.file || this.saveT) return; this.saveT = setTimeout(() => { this.saveT = null; this.save(); }, 500); if (this.saveT.unref) this.saveT.unref(); }
  save() { if (!this.file) return; try { mkdirSync(dirname(this.file), { recursive: true }); const t = this.file + '.tmp'; writeFileSync(t, JSON.stringify(this.dump()), { mode: 0o600 }); renameSync(t, this.file); } catch (e) { this.log('auth-sessions save', e.message); } }
  attach(net) { this.net = net; if (typeof net.tap === 'function') net.tap(ASMSG, (from, m) => this.onMsg(from, m)); return this; }
  send(body, to = null) { if (!this.net) return; const m = { t: ASMSG, ...body }; try { if (to == null) this.net.broadcast(this.id, m); else this.net.send(this.id, to, m); } catch {} }
  tick() { this.gc(); this.send({ k: 'dig', h: this.digest() }); }
  onMsg(from, m) {
    try {
      if (m.k === 'op' && m.r) this.apply(m.r, { send: false });
      else if (m.k === 'dig' && typeof m.h === 'string' && m.h !== this.digest()) { this.stats.dumpsOut++; this.send({ k: 'dump', d: this.dump() }, from); }
      else if (m.k === 'dump' && m.d && Array.isArray(m.d.recs)) { this.stats.dumpsIn++; for (const r of m.d.recs.slice(0, 20000)) this.apply(r, { send: false }); }
    } catch (e) { this.log('auth-sessions msg', e.message); }
  }
  info() { return { wallets: this.recs.size, digest: this.digest(), ...this.stats }; }
}
