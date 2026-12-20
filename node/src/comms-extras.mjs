// t2835 item 4 (captain 00:47): chat extras on the cluster, ported from DO comms-server.mjs (t1240u/t1248u/t1262u/t1263u): pictures, ideas + votes,
// support tickets, reports, mute, slow mode. Same routes / response shapes / codes as DO; English texts like the rest of the node chat API.
// State is replicated over the node mesh ('_cx'), no SQLite: every record is a last-writer-wins register {…, v} (v = ms version; tie -> larger JSON),
// so the order of delivery does not matter and all nodes converge (digest every tick, a differing peer sends a dump). Pictures: content-addressed WebP
// blobs (<dir>/img/<h>.webp + <h>-t.webp), pushed with the upload and pulled on demand ({k:'get'} / {k:'blob'}). Not part of hunt-core / state hash.
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { IMG, makeImage } from './avatar-codec.mjs';
export const CXMSG = '_cx', DAY = 24 * 3600 * 1000;
export const TICKET_CATS = { pay: 'Payment / ticket', nft: 'NFT ship', bug: 'Bug', other: 'Other' };
const TICKET_ST = ['open', 'waiting_staff', 'answered', 'closed'], IDEA_ST = ['new', 'accepted', 'rejected', 'done'];
const MAPS = ['ideas', 'votes', 'tickets', 'tmsgs', 'reports', 'mutes', 'slow', 'atts'];
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, isAddr = a => typeof a === 'string' && R_ADDR.test(a), H_RE = /^[0-9a-f]{32}$/;
const MAX_LEN = 500, MAX_LEN_STAFF = 4000, GAP_MS = 2000, EDIT_MS = 24 * 3600 * 1000, CAP = { ideas: 5000, tickets: 5000, tmsgs: 50000, reports: 20000, atts: 20000, votes: 100000, mutes: 5000, slow: 64 };
const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const J = o => JSON.stringify(o);
const newer = (x, cur) => !cur || x.v > cur.v || (x.v === cur.v && J(x) > J(cur));
export const tNo = id => '#ST-' + String(id).padStart(4, '0');
export class CommsExtras {
  constructor({ dir = null, id = 0, staff = new Set(), raven = async () => ({ has: false }), pub = a => ({ address: a }), ls = () => 0, rankOf = () => ({ id: 'pilot' }), now = () => Date.now(), log = () => {}, notify = () => {}, makeImg = makeImage } = {}) {
    Object.assign(this, { dir, id, staff, raven, pub, ls, rankOf, now, log, notify, makeImg }); this.m = Object.fromEntries(MAPS.map(k => [k, new Map()]));
    this.have = new Set(); this.want = new Map(); this.listeners = new Set(); this.net = null; this.saveT = null; this.lastId = 0; this.lastPost = new Map(); this.lastCh = new Map(); this._rr = 0;
    this.stats = { ops: 0, dumpsIn: 0, dumpsOut: 0, blobsIn: 0, blobsOut: 0, refused: 0, uploads: 0 };
    if (dir) { try { mkdirSync(join(dir, 'img'), { recursive: true }); for (const f of readdirSync(join(dir, 'img'))) { const x = /^([0-9a-f]{32})\.webp$/.exec(f); if (x && existsSync(join(dir, 'img', x[1] + '-t.webp'))) this.have.add(x[1]); } } catch {}
      try { this.applyDump(JSON.parse(readFileSync(join(dir, 'extras.json'), 'utf8')), false); } catch {} }
  }
  isStaff(a) { return this.staff.has(a); }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { for (const f of this.listeners) { try { f(ev); } catch (e) { this.log('cx listener', e.message); } } }
  nextId() { const base = Math.floor((this.now() - Date.UTC(2026, 10, 1)) / 1000) * 32 + (this.id & 31); const id = Math.max(base, this.lastId + 32); this.lastId = id; return id; }
  // ---- replicated registers ----
  valid(map, k, r) {
    if (!MAPS.includes(map) || !r || typeof r !== 'object' || !Number.isFinite(+r.v) || +r.v > this.now() + 10 * 60_000 || J(r).length > 16384) return false;
    if (map === 'mutes') return isAddr(k); if (map === 'slow') return typeof k === 'string' && k.length <= 24;
    if (map === 'votes' || map === 'reports') return /^\d+\|r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(k);
    if (map === 'atts') return H_RE.test(k) && isAddr(r.a) && (r.h == null || H_RE.test(r.h));
    return /^\d+$/.test(String(k)) && isAddr(r.a);
  }
  apply(map, k, r, { quiet = false, save = true } = {}) {
    k = String(k); if (!this.valid(map, k, r)) { this.stats.refused++; return false; }
    const M = this.m[map], cur = M.get(k); if (!newer(r, cur)) return false;
    M.set(k, r); this.stats.ops++; if (/^\d+$/.test(k) && Number(k) % 32 === (this.id & 31) && Number(k) > this.lastId) this.lastId = Number(k);
    if (map === 'atts' && r.h && !this.have.has(r.h)) this.want.set(r.h, this.want.get(r.h) || 0);
    if (M.size > (CAP[map] || 50000)) { const ks = [...M.keys()].sort((a, b) => (M.get(a).v - M.get(b).v)); for (const x of ks.slice(0, M.size - CAP[map])) M.delete(x); }
    if (save) this.saveSoon(); if (!quiet) this.emit({ map, k, r, cur });
    return true;
  }
  put(map, k, r, extra = null) { const cur = this.m[map].get(String(k)); r = { ...r, v: Math.max(this.now(), cur ? cur.v + 1 : 0) }; if (this.apply(map, k, r)) this.send({ k: 'op', map, key: String(k), r, ...(extra || {}) }); return r; }
  get(map, k) { return this.m[map].get(String(k)) || null; }
  dump() { return { v: 1, ...Object.fromEntries(MAPS.map(k => [k, Object.fromEntries(this.m[k])])) }; }
  applyDump(d, save = true) { let n = 0; if (!d || d.v !== 1) return 0; for (const map of MAPS) for (const [k, r] of Object.entries(d[map] || {})) n += this.apply(map, k, r, { quiet: !save, save: false }) ? 1 : 0; if (n && save) this.saveSoon(); return n; }
  digest() { const h = createHash('sha256'); for (const map of MAPS) for (const k of [...this.m[map].keys()].sort()) h.update(`${map}|${k}|${this.m[map].get(k).v};`); return h.digest('hex').slice(0, 32); }
  saveSoon() { if (!this.dir || this.saveT) return; this.saveT = setTimeout(() => { this.saveT = null; this.save(); }, 800); if (this.saveT.unref) this.saveT.unref(); }
  save() { if (!this.dir) return; try { const f = join(this.dir, 'extras.json'), t = f + '.tmp'; writeFileSync(t, J(this.dump()), { mode: 0o600 }); renameSync(t, f); } catch (e) { this.log('cx save', e.message); } }
  attach(net) { this.net = net; if (typeof net.tap === 'function') net.tap(CXMSG, (from, m) => this.onMsg(from, m)); return this; }
  send(body, to = null) { if (!this.net) return; const m = { t: CXMSG, ...body }; try { if (to == null) this.net.broadcast(this.id, m); else this.net.send(this.id, to, m); } catch {} }
  tick() { this.send({ k: 'dig', h: this.digest() }); this.askBlobs(); }
  askBlobs() { const peers = (this.net && typeof this.net.connected === 'function') ? this.net.connected() : []; if (!peers.length) return; let n = 0;
    for (const [h, tries] of this.want) { if (this.have.has(h)) { this.want.delete(h); continue; } if (tries > 20 || n >= 4) continue; this.want.set(h, tries + 1); this.send({ k: 'get', h }, peers[(this._rr++) % peers.length]); n++; } }
  onMsg(from, m) {
    try {
      if (m.k === 'op' && m.map) { if (m.f && m.r && m.r.h) this.blobIn(m.r.h, m.f); this.apply(m.map, m.key, m.r); }
      else if (m.k === 'dig' && typeof m.h === 'string' && m.h !== this.digest()) { this.stats.dumpsOut++; this.send({ k: 'dump', d: this.dump() }, from); }
      else if (m.k === 'dump' && m.d) { this.stats.dumpsIn++; this.applyDump(m.d); }
      else if (m.k === 'get' && H_RE.test(String(m.h)) && this.have.has(m.h)) { const f = this.readBlob(m.h, false), t = this.readBlob(m.h, true); if (f && t) { this.stats.blobsOut++; this.send({ k: 'blob', h: m.h, f: { full: f.toString('base64'), thumb: t.toString('base64') } }, from); } }
      else if (m.k === 'blob' && H_RE.test(String(m.h)) && m.f) this.blobIn(m.h, m.f);
    } catch (e) { this.log('cx msg', e.message); }
  }
  // ---- blobs ----
  blobPath(h, thumb) { return join(this.dir || '.', 'img', h + (thumb ? '-t' : '') + '.webp'); }
  readBlob(h, thumb) { if (!H_RE.test(h) || !this.have.has(h)) return null; try { return readFileSync(this.blobPath(h, thumb)); } catch { return null; } }
  static blobHash(full, thumb) { return createHash('sha256').update(full).update(thumb).digest('hex').slice(0, 32); }
  putBlob(h, full, thumb) {
    const webp = b => Buffer.isBuffer(b) && b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' && b.length <= 4 << 20;
    if (!webp(full) || !webp(thumb) || CommsExtras.blobHash(full, thumb) !== h) { this.stats.refused++; return false; }
    if (this.have.has(h)) return true; if (!this.dir) { this.have.add(h); return true; }
    try { for (const [b, t] of [[full, false], [thumb, true]]) { const f = this.blobPath(h, t), x = f + '.tmp'; writeFileSync(x, b, { mode: 0o600 }); renameSync(x, f); } } catch (e) { this.log('cx blob write', e.message); return false; }
    this.have.add(h); this.want.delete(h); return true;
  }
  blobIn(h, f) { try { if (this.putBlob(h, Buffer.from(String(f.full || ''), 'base64'), Buffer.from(String(f.thumb || ''), 'base64'))) this.stats.blobsIn++; } catch {} }
  gc() {   // DO keepDays 90 for closed-ticket pictures; pending (never attached) uploads go after 24 h. Blobs no record points to are removed.
    const t = this.now(); for (const [k, r] of this.m.atts) { if (r.del) continue; if (!r.used && t - r.at > DAY) this.put('atts', k, { ...r, del: true }); }
    if (!this.dir) return; const live = new Set([...this.m.atts.values()].filter(r => !r.del && r.h).map(r => r.h));
    for (const h of [...this.have]) if (!live.has(h)) { try { unlinkSync(this.blobPath(h, false)); unlinkSync(this.blobPath(h, true)); } catch {} this.have.delete(h); }
  }
  // ---- rules (DO perm / gate / body) ----
  mutedUntil(a) { const r = this.get('mutes', a); return r && r.until > this.now() ? r.until : 0; }
  slowOf(ch) { const r = this.get('slow', ch); return r ? Math.max(0, Math.min(600, r.sec | 0)) : 0; }
  async perm(a, need) { if (this.isStaff(a)) return null; if (need === 'staff') return { error: 'Crew only', code: 403 };
    const mu = this.mutedUntil(a); if (mu) return { error: 'Muted until ' + new Date(mu).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', code: 403 };
    if (need === 'raven' && !(await this.raven(a)).has) return { error: 'You need a Raven License to post', code: 403 }; return null; }
  async gate(a, { need = 'raven', ch = null } = {}) {
    const p = await this.perm(a, need); if (p) return p; const t = this.now();
    if (t - (this.lastPost.get(a) || 0) < GAP_MS) return { error: 'Max 1 message per 2 s', code: 429 };
    const slow = ch && !this.isStaff(a) ? this.slowOf(ch) : 0;
    if (slow * 1000 > GAP_MS) { const k = a + '|' + ch, left = Math.ceil((slow * 1000 - (t - (this.lastCh.get(k) || 0))) / 1000); if (left > 0) return { error: `Slow mode: next message in ${left} s`, code: 429 }; this.lastCh.set(k, t); if (this.lastCh.size > 20000) this.lastCh.clear(); }
    this.lastPost.set(a, t); if (this.lastPost.size > 10000) this.lastPost.delete(this.lastPost.keys().next().value); return null; }
  body(text, a, max = MAX_LEN, { allowEmpty = false } = {}) { const b = clean(text); if (!b) return allowEmpty ? { b: '' } : { error: 'Empty message' }; if (b.length > max) return { error: `Max ${max} characters` };
    if (!this.isStaff(a) && /(https?:\/\/|www\.)/i.test(b) && this.rankOf(this.ls(a)).id === 'cadet') return { error: 'Cadets cannot post links (tx hash is fine)' }; return { b }; }
  // ---- pictures ----
  attOut(r) { return { id: r.id, mime: 'image/webp', w: r.w, h: r.hh, tw: r.tw, th: r.th, size: r.size }; }
  attsOf(ids) { return (Array.isArray(ids) ? ids : []).map(i => this.get('atts', i)).filter(r => r && !r.del).map(r => this.attOut(r)); }
  async upload(a, buf, { ctx, ch, ticketId, chans = [] } = {}) {
    const st = this.isStaff(a);
    if (ctx === 'chat') { const c = chans.find(x => x.id === ch); if (!c || c.kind !== 'chat' || !c.images) return { error: 'Pictures are not allowed in this channel', code: 400 }; const p = await this.perm(a, c.write); if (p) return p; }
    else if (ctx === 'ticket') { if (ticketId) { const t = this.get('tickets', ticketId); if (!this.canSee(a, t)) return { error: 'No access', code: 404 }; } const p = await this.perm(a, 'any'); if (p) return p; }
    else return { error: 'bad ctx', code: 400 };
    if (!st) { const n = [...this.m.atts.values()].filter(r => r.a === a && r.at > this.now() - DAY).length; if (n >= IMG.perDay) return { error: `Limit: ${IMG.perDay} pictures per day`, code: 429 }; }
    if (this.m.atts.size >= CAP.atts) return { error: 'Image storage is full', code: 507 };
    const r = await this.makeImg(buf); if (r.error) { if (r.why) this.log('cx img', r.why); return { error: r.error, code: r.code || 415 }; }
    const h = CommsExtras.blobHash(r.out.full, r.out.thumb); if (!this.putBlob(h, r.out.full, r.out.thumb)) return { error: 'Could not save the image', code: 500 };
    const id = randomBytes(16).toString('hex'), rec = { id, a, h, w: r.out.w, hh: r.out.h, tw: r.out.tw, th: r.out.th, size: r.out.full.length, at: this.now(), ctx, ch: ctx === 'chat' ? ch : null, tid: ctx === 'ticket' ? (Number(ticketId) || null) : null, used: null, del: false };
    this.put('atts', id, rec, { f: { full: r.out.full.toString('base64'), thumb: r.out.thumb.toString('base64') } }); this.stats.uploads++;
    return { ok: true, att: this.attOut(rec) };
  }
  takeAtts(a, ids, { ctx, ch = null, ticketId = null } = {}) {
    if (ids == null) return { rows: [] }; if (!Array.isArray(ids)) return { error: 'bad attachments', code: 400 };
    if (ids.length > IMG.perMsg) return { error: `Max ${IMG.perMsg} pictures per message`, code: 400 };
    const rows = []; for (const i of ids) { const r = H_RE.test(String(i)) ? this.get('atts', i) : null;
      if (!r || r.del || r.a !== a || r.used || r.ctx !== ctx || (ctx === 'chat' && r.ch !== ch) || (ctx === 'ticket' && r.tid && ticketId && r.tid !== Number(ticketId))) return { error: 'Picture not found, attach it again', code: 400 };
      if (!this.have.has(r.h)) return { error: 'Picture not found, attach it again', code: 400 }; rows.push(r); }
    return { rows };
  }
  bind(rows, used, tid = null) { for (const r of rows) this.put('atts', r.id, { ...r, used, ...(tid != null ? { tid: Number(tid) } : {}) }); }
  canSeeAtt(a, r) { if (!r || r.del) return false; if (!r.used) return r.a === a || this.isStaff(a);
    if (r.ctx === 'ticket') { const m = /^tm(\d+)$/.exec(String(r.used)), tm = m ? this.get('tmsgs', m[1]) : null, t = this.get('tickets', tm ? tm.tid : r.tid); return this.canSee(a, t); } return true; }   // t2808: the ticket comes from the message that owns the picture (a picture attached while OPENING a ticket has tid=null)
  imgStatus(a, id, thumb) { const r = H_RE.test(String(id)) ? this.get('atts', id) : null; if (!this.canSeeAtt(a, r)) return { status: 'denied', data: null };
    const b = this.readBlob(r.h, thumb); if (b) return { status: 'ok', data: b };
    if (r.h && H_RE.test(r.h)) { this.want.set(r.h, 0); this.askBlobs(); }
    return { status: 'missing-blob', data: null }; }
  img(a, id, thumb) { return this.imgStatus(a, id, thumb).data; }
  // ---- ideas ----
  votesOf(id) { let n = 0; for (const [k, r] of this.m.votes) if (r.on && k.startsWith(id + '|')) n++; return n; }
  ideaOut(r, viewer = '') { return { id: Number(r.id), at: r.at, body: r.body, status: r.st || 'new', votes: this.votesOf(r.id), mine: !!(viewer && (this.get('votes', r.id + '|' + viewer) || {}).on), from: this.pub(r.a) }; }
  ideas(viewer, sort = 'top') { const l = [...this.m.ideas.values()].filter(r => !r.del).map(r => this.ideaOut(r, viewer));
    l.sort(sort === 'new' ? (x, y) => y.id - x.id : (x, y) => y.votes - x.votes || y.id - x.id); return l.slice(0, 200); }
  async addIdea(a, text) { const g = await this.gate(a); if (g) return g; const v = this.body(text, a); if (v.error) return { ...v, code: 400 };
    const id = this.nextId(), r = this.put('ideas', id, { id, a, body: v.b, at: this.now(), st: 'new', del: false }); const idea = this.ideaOut(r, a);
    this.notify('idea', { id, from: idea.from.name, text: v.b }); return { ok: true, idea }; }
  async vote(a, id, on) { if (!this.isStaff(a)) { if (!(await this.raven(a)).has) return { error: 'Only a pilot with a raven can vote', code: 403 }; if (this.mutedUntil(a)) return { error: 'Muted', code: 403 }; }
    const i = this.get('ideas', id); if (!i || i.del) return { error: 'No idea', code: 404 };
    this.put('votes', id + '|' + a, { a, on: !!on }); return { ok: true, idea: this.ideaOut(i, a) }; }
  ideaStatus(a, id, status) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; if (!IDEA_ST.includes(status)) return { error: 'bad status', code: 400 };
    const i = this.get('ideas', id); if (!i) return { error: 'No idea', code: 404 }; const r = this.put('ideas', id, { ...i, st: status }); return { ok: true, idea: this.ideaOut(r, a) }; }
  delIdea(a, id) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; const i = this.get('ideas', id); if (i && !i.del) this.put('ideas', id, { ...i, del: true }); return { ok: true }; }
  // ---- tickets ----
  canSee(a, t) { return !!(t && (t.a === a || this.isStaff(a))); }
  tOut(t) { const n = [...this.m.tmsgs.values()].filter(m => m.tid === Number(t.id)).length; return { id: Number(t.id), no: tNo(t.id), category: t.cat, catName: TICKET_CATS[t.cat] || t.cat, subject: t.subj, tx: t.tx || null, status: t.st, at: t.at, updated: t.up || t.at, from: this.pub(t.a), n }; }
  tmOut(m) { return { id: Number(m.id), at: m.at, body: m.del ? null : m.body, deleted: !!m.del, editedAt: m.edAt || null, editCount: m.ec || 0, staff: !!m.staff, from: this.pub(m.a), atts: m.del ? [] : this.attsOf(m.atts) }; }
  tickets(a, { status } = {}) { const st = this.isStaff(a), ord = { waiting_staff: 0, open: 1, answered: 2, closed: 3 };
    let l = [...this.m.tickets.values()].filter(t => st || t.a === a); if (status === 'active') l = l.filter(t => t.st !== 'closed'); else if (TICKET_ST.includes(status)) l = l.filter(t => t.st === status);
    return l.sort((x, y) => (ord[x.st] ?? 3) - (ord[y.st] ?? 3) || (y.up || y.at) - (x.up || x.at)).slice(0, 300).map(t => this.tOut(t)); }
  ticket(a, id) { const t = this.get('tickets', id); if (!this.canSee(a, t)) return { error: 'No access', code: 404 };
    return { ok: true, ticket: this.tOut(t), msgs: [...this.m.tmsgs.values()].filter(m => m.tid === Number(id)).sort((x, y) => x.id - y.id).map(m => this.tmOut(m)) }; }
  async openTicket(a, { category, subject, text, tx, atts } = {}) {
    const ta = this.takeAtts(a, atts, { ctx: 'ticket' }); if (ta.error) return ta; if (ta.rows.some(r => r.tid != null)) return { error: 'Picture not found, attach it again', code: 400 };
    const g = await this.gate(a, { need: 'any' }); if (g) return g;
    if (!TICKET_CATS[category]) category = 'other'; subject = clean(subject).replace(/\s+/g, ' ').slice(0, 80); if (subject.length < 3) return { error: 'Subject: at least 3 characters', code: 400 };
    const v = this.body(text, a, MAX_LEN, { allowEmpty: ta.rows.length > 0 }); if (v.error) return { ...v, code: 400 };
    tx = clean(tx); if (tx && !/^[0-9A-Fa-f]{64}$/.test(tx)) return { error: 'tx hash: 64 hex', code: 400 };
    const n = this.now(), id = this.nextId(), mid = this.nextId();
    const t = this.put('tickets', id, { id, a, cat: category, subj: subject, tx: tx ? tx.toUpperCase() : null, st: 'waiting_staff', at: n, up: n, closedAt: null });
    this.put('tmsgs', mid, { id: mid, tid: id, a, body: v.b, staff: this.isStaff(a), at: n, atts: ta.rows.map(r => r.id) }); this.bind(ta.rows, 'tm' + mid, id);
    if (!this.isStaff(a)) this.notify('ticket_new', { no: tNo(id), from: this.pub(a).name, cat: TICKET_CATS[category], subject, text: v.b, atts: ta.rows.length });
    this.emit({ t: 'ticketEv', id, extra: { new: true } }); return { ok: true, ticket: this.tOut(t) };
  }
  async replyTicket(a, id, text, atts) {
    const t = this.get('tickets', id); if (!this.canSee(a, t)) return { error: 'No access', code: 404 }; const st = this.isStaff(a);
    if (t.st === 'closed' && !st && this.now() - (t.closedAt || 0) > 2 * DAY) return { error: 'The ticket was closed more than 48 h ago, open a new one', code: 400 };
    const ta = this.takeAtts(a, atts, { ctx: 'ticket', ticketId: id }); if (ta.error) return ta;
    const g = await this.gate(a, { need: 'any' }); if (g) return g; const v = this.body(text, a, MAX_LEN, { allowEmpty: ta.rows.length > 0 }); if (v.error) return { ...v, code: 400 };
    const n = this.now(), mid = this.nextId(), status = st && t.a !== a ? 'answered' : 'waiting_staff';
    this.put('tmsgs', mid, { id: mid, tid: Number(id), a, body: v.b, staff: st, at: n, atts: ta.rows.map(r => r.id) }); this.bind(ta.rows, 'tm' + mid, Number(id));
    this.put('tickets', id, { ...t, st: status, up: n, closedAt: null }); this.emit({ t: 'ticketEv', id, extra: { reply: true, staff: st } });
    if (!st) this.notify('ticket_reply', { no: tNo(id), from: this.pub(a).name, text: v.b, atts: ta.rows.length });
    return this.ticket(a, id);
  }
  editTicketMsg(a, id, text) {
    const m = this.get('tmsgs', id); if (!m) return { error: 'No message', code: 404 }; if (m.del) return { error: 'Deleted', code: 400 };
    const t = this.get('tickets', m.tid); if (!this.canSee(a, t)) return { error: 'No access', code: 404 }; if (m.a !== a) return { error: 'Only the author can edit', code: 403 };
    const mu = this.mutedUntil(a); if (mu && !this.isStaff(a)) return { error: 'Muted until ' + new Date(mu).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', code: 403 };
    if (!this.isStaff(a) && this.now() - m.at > EDIT_MS) return { error: 'Editing is possible for 24 hours only', code: 400 };
    const v = this.body(text, a, this.isStaff(a) ? MAX_LEN_STAFF : MAX_LEN, { allowEmpty: (m.atts || []).length > 0 }); if (v.error) return { ...v, code: 400 };
    if (v.b === (m.body || '')) return { ok: true, m: this.tmOut(m), unchanged: true, ticket: this.tOut(t) };
    const hist = (m.hist || []).concat([{ at: this.now(), before: m.body || '', after: v.b }]).slice(-20);
    const r = this.put('tmsgs', id, { ...m, body: v.b, edAt: this.now(), ec: (m.ec || 0) + 1, hist }); const out = this.tmOut(r);
    this.emit({ t: 'tedit', ticketId: Number(t.id), owner: t.a, m: out }); return { ok: true, m: out, ticket: this.tOut(t) };
  }
  ticketStatus(a, id, status, { bug = false } = {}) {
    const t = this.get('tickets', id); if (!this.canSee(a, t)) return { error: 'No access', code: 404 }; const st = this.isStaff(a);
    if (status === 'closed') this.put('tickets', id, { ...t, st: 'closed', up: this.now(), closedAt: this.now() });
    else if (status === 'reopen') { if (!st && this.now() - (t.closedAt || 0) > 2 * DAY) return { error: 'Reopening is possible for 48 h', code: 400 }; this.put('tickets', id, { ...t, st: 'waiting_staff', up: this.now(), closedAt: null }); }
    else return { error: 'bad status', code: 400 };
    if (bug && st && t.cat === 'bug') this.put('tickets', id, { ...this.get('tickets', id), bug: true });
    this.emit({ t: 'ticketEv', id, extra: {} }); return this.ticket(a, id);
  }
  delTicketMsg(a, id) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; const m = this.get('tmsgs', id); if (!m || m.del) return { error: 'No message', code: 404 };
    const t = this.get('tickets', m.tid); this.put('tmsgs', id, { ...m, del: true, delAt: this.now(), delBy: a }); for (const i of m.atts || []) { const r = this.get('atts', i); if (r) this.put('atts', i, { ...r, del: true }); }
    this.emit({ t: 'tdel', id: Number(id), ticketId: m.tid, owner: t ? t.a : null }); return { ok: true }; }
  ticketEditHistory(a, id) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; const m = this.get('tmsgs', id); if (!m) return { error: 'No message', code: 404 };
    return { ok: true, id: Number(m.id), ticketId: m.tid, edits: (m.hist || []).map((x, i) => ({ id: i + 1, at: x.at, from: this.pub(m.a), before: x.before, after: x.after })) }; }
  unreadTickets(a) { return this.isStaff(a) ? [...this.m.tickets.values()].filter(t => t.st === 'waiting_staff').length : [...this.m.tickets.values()].filter(t => t.a === a && t.st === 'answered').length; }
  // ---- reports ----
  report(a, msg, reason) { if (!msg || msg.del) return { error: 'No message', code: 404 }; if (msg.a === a) return { error: 'You cannot report your own message', code: 400 };
    if (!this.isStaff(a) && this.mutedUntil(a)) return { error: 'Muted', code: 403 };
    if ([...this.m.reports.values()].filter(r => r.by === a && r.at > this.now() - DAY).length >= 20) return { error: 'Report limit for today', code: 429 };
    const k = msg.id + '|' + a, cur = this.get('reports', k); if (cur && cur.st === 'open') return { ok: true, already: true };
    this.put('reports', k, { msgId: Number(msg.id), by: a, a, reason: clean(reason).slice(0, 300), at: this.now(), body: String(msg.body || '').slice(0, 500), st: 'open' });
    this.notify('report', { from: this.pub(a).name, msgId: msg.id, author: this.pub(msg.a).name, ch: msg.ch, reason: clean(reason).slice(0, 120), snippet: String(msg.body || '').slice(0, 120) });
    this.emit({ t: 'report' }); return { ok: true, already: false }; }
  openReports() { return new Set([...this.m.reports.values()].filter(r => r.st === 'open').map(r => r.msgId)).size; }
  reportsList(a, msgOut) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; const g = new Map();
    for (const r of this.m.reports.values()) if (r.st === 'open') { const x = g.get(r.msgId) || { msgId: r.msgId, n: 0, first: r.at, last: r.at, bodyAtReport: r.body }; x.n++; x.first = Math.min(x.first, r.at); if (r.at >= x.last) { x.last = r.at; x.bodyAtReport = r.body; } g.set(r.msgId, x); }
    const rows = [...g.values()].sort((x, y) => y.last - x.last).slice(0, 100).map(x => ({ msgId: x.msgId, n: x.n, first: x.first, last: x.last, m: msgOut(x.msgId), bodyAtReport: x.bodyAtReport }));
    return { ok: true, n: rows.length, reports: rows }; }
  resolveReport(a, msgId, action, del) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 };
    if (action === 'delete') { const d = del(msgId); if (d && d.error) return d; } else if (action !== 'dismiss') return { error: 'bad action', code: 400 };
    for (const [k, r] of this.m.reports) if (r.msgId === Number(msgId) && r.st === 'open') this.put('reports', k, { ...r, st: action === 'delete' ? 'deleted' : 'dismissed', by2: a });
    this.emit({ t: 'report' }); return { ok: true }; }
  // ---- mute / slow ----
  mute(a, who, minutes, reason) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; if (!isAddr(who) || this.isStaff(who)) return { error: 'bad address', code: 400 };
    minutes = Math.max(0, Math.min(60 * 24 * 365, Math.floor(+minutes || 0))); const until = minutes ? this.now() + minutes * 60_000 : 0;
    this.put('mutes', who, { a: who, until, by: a, reason: clean(reason).slice(0, 200) }); return { ok: true }; }
  setSlow(a, ch, sec, chans = []) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; if (!chans.some(c => c.id === ch && c.kind === 'chat')) return { error: 'bad channel', code: 400 };
    sec = Math.max(0, Math.min(600, Math.floor(+sec || 0))); this.put('slow', ch, { a, sec }); return { ok: true, ch, sec }; }
  info() { const o = {}; for (const k of MAPS) o[k] = this.m[k].size; return { ...o, blobs: this.have.size, want: this.want.size, digest: this.digest(), ...this.stats }; }
}
