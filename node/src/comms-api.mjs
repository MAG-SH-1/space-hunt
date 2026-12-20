// t2124 stage 3: chat (/api/comms/*, /ws/comms) served by every node; state in CommsStore, replicated over the mesh.
// Same response shapes as the old DO comms server so site-out/comms/* works unchanged (except the WS auth frame, see sh-boot).
// Auth: comms token = b64u({a,sid,exp,v:2,n}) "." b64u(ed25519 sig by node n's key) — any node checks it against the roster.
//   Issued by POST /api/comms/game-token for a verified Xaman bearer (or a still-valid comms token as {refresh}).
// Not in stage 3 (answer 501 / hidden channels): chat images, tickets, ideas, reports, mute, slow mode.
// t2300c: profile avatars like DO t1244u (POST /avatar raw body, /avatar/remove, /mod/avatar-remove, GET /av/<h>-<256|64>.webp), state in avatar-store.mjs.
import { sign, verify, createPublicKey } from 'node:crypto';
import { STAFF } from './player-store.mjs';
import { bearerOf, isAddr } from './player-auth.mjs';
import { AV as AVL, IMG } from './avatar-codec.mjs';
import { TICKET_CATS, tNo } from './comms-extras.mjs';   // t2835 item 4
const AV_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const RANKS = [
  { min: 5000, id: 'legend', glyph: '☄', name: 'Legend' }, { min: 1000, id: 'commander', glyph: '✶', name: 'Commander' },
  { min: 250, id: 'ace', glyph: '✦', name: 'Ace' }, { min: 50, id: 'pilot', glyph: '◆', name: 'Pilot' }, { min: 0, id: 'cadet', glyph: '◇', name: 'Cadet' }];
export const rankOf = ls => RANKS.find(r => (ls || 0) >= r.min);
export const CHANNELS = [
  { id: 'news', icon: '📢', name: 'News', desc: 'updates and maintenance · crew only', kind: 'chat', write: 'staff' },
  { id: 'general', icon: '💬', name: 'General', desc: 'all pilots of the sector', kind: 'chat', write: 'raven' },
  { id: 'bugs', icon: '🐞', name: 'Bugs', desc: 'public bug reports with screenshots · ▲ me too', kind: 'chat', write: 'raven', images: true, votes: true },
  { id: 'ideas', icon: '💡', name: 'Ideas', desc: 'suggestions and votes ▲', kind: 'ideas', write: 'raven' },   // t2835 item 4
  { id: 'trophies', icon: '🏆', name: 'Hunts & trophies', desc: 'treasures, wins and ships · screenshots', kind: 'chat', write: 'raven', images: true },
  { id: 'ships', icon: '🚀', name: 'Ships & NFT', desc: 'ships, mint, trade, Raven License', kind: 'chat', write: 'raven' },
  { id: 'help', icon: '❓', name: 'Help', desc: 'questions from new pilots · FAQ', kind: 'chat', write: 'raven', faq: true },
  { id: 'tickets', icon: '🎫', name: 'Tickets', desc: 'support · only you and the crew see it', kind: 'tickets', write: 'any', images: true }];   // t2835 item 4 (DO: last in the list)
const CHAT = new Set(CHANNELS.filter(c => c.kind === 'chat').map(c => c.id)), chOf = id => CHANNELS.find(c => c.id === id) || null;
export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '🎯', '🚀'], VOTE = '▲';
const MAX_LEN = 500, MAX_LEN_STAFF = 4000, GAP_MS = 2000, EDIT_MS = 24 * 3600 * 1000, TOKEN_TTL = 12 * 3600 * 1000, PRES_FRESH = 45_000;
const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const short = a => String(a).slice(0, 6) + '…' + String(a).slice(-4);
const b64u = b => Buffer.from(b).toString('base64url');
const pubKeyOf = raw => { const b = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'hex'); return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b.subarray(b.length - 32).toString('base64url') }, format: 'jwk' }); };
export class CommsTokens {
  constructor({ id, priv, roster = [], now = () => Date.now() }) { this.id = id; this.priv = priv; this.now = now; this.pubs = new Map(roster.map(p => [p.id, pubKeyOf(p.pub)])); }
  issue(a, sid = '') { const body = b64u(JSON.stringify({ a, sid: String(sid).slice(0, 64), exp: this.now() + TOKEN_TTL, v: 2, n: this.id })); return body + '.' + b64u(sign(null, Buffer.from('shcomms1:' + body), this.priv)); }
  check(tok) {
    if (typeof tok !== 'string' || tok.length > 600) return null; const [body, sig, extra] = tok.split('.'); if (!body || !sig || extra !== undefined) return null;
    let j; try { j = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
    if (!j || j.v !== 2 || !isAddr(j.a) || !(j.exp > this.now())) return null; const k = this.pubs.get(j.n); if (!k) return null;
    try { if (!verify(null, Buffer.from('shcomms1:' + body), k, Buffer.from(sig, 'base64url'))) return null; } catch { return null; }
    return { address: j.a, sid: j.sid || '', exp: j.exp, node: j.n };
  }
}
export class CommsApi {
  constructor({ store, tokens, auth, players = null, licenses = async () => null, now = () => Date.now(), log = () => {}, presMs = 15_000, avatars = null, makeAvatar = null, sessions = null, extras = null, notify = null }) {
    Object.assign(this, { store, tokens, auth, players, licenses, now, log, avatars, makeAvatar, sessions, extras, notify });
    if (extras) extras.on(ev => this.onExtrasEvent(ev));   // t2835 item 4
    this.upHits = new Map(); this.encBusy = 0; this.encQ = [];
    if (avatars) avatars.on(ev => { if (ev.t === 'avatar') this.bcast({ t: 'avatar', address: ev.address, avatar: ev.avatar || null }); }); this.clients = new Set(); this.remotePres = new Map(); this.lastPost = new Map(); this.wss = null;
    this.stats = { tokens: 0, posts: 0, ws: 0, wsAuthFail: 0 };
    store.on(ev => this.onStoreEvent(ev));
    this.presT = setInterval(() => this.sendPresence(), presMs); if (this.presT.unref) this.presT.unref();
  }
  close() { clearInterval(this.presT); for (const c of this.clients) try { c.ws.terminate(); } catch {} }
  isStaff(a) { return STAFF.has(a); }
  async lic() { try { const l = await this.licenses(); return l && Array.isArray(l.licenses) ? l.licenses : []; } catch { return []; } }
  async raven(a) { const l = (await this.lic()).filter(x => x.owner === a).sort((x, y) => (x.licenseNo || 0) - (y.licenseNo || 0))[0]; return l ? { has: true, licenseNo: l.licenseNo || null, tier: l.tier || null, eyeHex: l.eyeHex || null } : { has: false, licenseNo: null, tier: null, eyeHex: null }; }
  nameOf(a) { const p = this.players && this.players.get(a); if (p && p.name) return p.name; const c = this.store.cprof.get(a); return c && c.name ? c.name : null; }
  pub(a) { const n = this.nameOf(a), c = this.store.cprof.get(a) || {}, r = rankOf(c.ls), eye = this._eye && this._eye.get(a);
    return { address: a, name: n || short(a), custom: !!n, ls: c.ls || 0, rank: { id: r.id, glyph: r.glyph, name: r.name }, staff: this.isStaff(a), eyeHex: eye || null, avatar: this.av(a) }; }
  av(a) { return this.avatars ? this.avatars.urlOf(a) : null; }
  async refreshEyes() { const m = new Map(); for (const l of await this.lic()) if (l.owner && l.eyeHex && !m.has(l.owner)) m.set(l.owner, l.eyeHex); this._eye = m; }
  reactsOf(id, viewer = '') { const agg = new Map(); for (const [k, v] of this.store.reacts) { if (!v.on) continue; const [mid, a, e] = k.split('|'); if (+mid !== id) continue; const x = agg.get(e) || { e, n: 0, mine: false }; x.n++; if (a === viewer) x.mine = true; agg.set(e, x); }
    return [...agg.values()].sort((a, b) => a.e === VOTE ? -1 : b.e === VOTE ? 1 : REACTIONS.indexOf(a.e) - REACTIONS.indexOf(b.e)); }
  replyOut(id) { const r = id ? this.store.msgs.get(id) : null; if (!r) return null; return { id: r.id, deleted: r.del, name: this.pub(r.a).name, snippet: r.del ? null : r.body.slice(0, 90), atts: r.atts ? r.atts.length : 0 }; }
  msgOut(r, viewer = '') { return { id: r.id, ch: r.ch, at: r.at, body: r.del ? null : r.body, deleted: r.del, from: this.pub(r.a), kind: r.kind || null, reply: r.reply ? this.replyOut(r.reply) : null, pinned: r.pinOn && !r.del,
    mentions: r.men, mnames: r.men.map(a => this.nameOf(a)).filter(Boolean), editedAt: r.edAt || null, editCount: r.ec || 0, atts: this.extras && r.atts && !r.del ? this.extras.attsOf(r.atts) : [], reactions: r.del ? [] : this.reactsOf(r.id, viewer) }; }
  chMsgs(ch) { return [...this.store.msgs.values()].filter(m => m.ch === ch && !m.del).sort((a, b) => a.id - b.id); }
  history(ch, before, limit = 60, viewer = '') { limit = Math.max(1, Math.min(200, limit | 0 || 60)); let l = this.chMsgs(ch); if (before) l = l.filter(m => m.id < before); return l.slice(-limit).map(m => this.msgOut(m, viewer)); }
  nameRows() { const out = [], seen = new Set(); const add = (a, n) => { if (!n || seen.has(a)) return; seen.add(a); out.push({ address: a, name: n, lo: n.toLowerCase(), ls: (this.store.cprof.get(a) || {}).ls || 0 }); };
    if (this.players) for (const a of this.players.profiles.keys()) add(a, this.nameOf(a)); for (const a of this.store.cprof.keys()) add(a, this.nameOf(a)); return out; }
  mentionsIn(text) { const s = String(text || ''), out = new Set();
    for (const m of s.matchAll(/(^|[^\p{L}\p{N}_])@(r[1-9A-HJ-NP-Za-km-z]{24,34})(?![\p{L}\p{N}_])/gu)) { if (isAddr(m[2])) out.add(m[2]); if (out.size >= 10) return [...out]; }
    let rows = null;
    for (const m of s.matchAll(/(^|[^\p{L}\p{N}_])@(?=[\p{L}\p{N}_])/gu)) { rows = rows || this.nameRows(); const at = m.index + m[0].length, seg = s.slice(at, at + 24).toLowerCase();
      if (/^r[1-9a-hj-np-z]{24,34}/i.test(seg)) continue; let best = null; for (const x of rows) if (seg.startsWith(x.lo) && (!best || x.lo.length > best.lo.length) && !/[\p{L}\p{N}_]/u.test(seg[x.lo.length] || '')) best = x;
      if (best) out.add(best.address); if (out.size >= 10) break; }
    return [...out]; }
  async perm(a, need) { if (this.isStaff(a)) return null; if (need === 'staff') return { error: 'Crew only', code: 403 }; if (need === 'raven' && !(await this.raven(a)).has) return { error: 'You need a Raven License to post', code: 403 }; return null; }
  body(text, a, max, allowEmpty = false) { const b = clean(text); if (!b) return allowEmpty ? { b: '' } : { error: 'Empty message' }; if (b.length > max) return { error: `Max ${max} characters` };
    if (!this.isStaff(a) && /(https?:\/\/|www\.)/i.test(b) && rankOf((this.store.cprof.get(a) || {}).ls).id === 'cadet') return { error: 'Cadets cannot post links (tx hash is fine)' }; return { b }; }
  async me(a) { const rv = await this.raven(a), st = this.isStaff(a), p = this.players && this.players.get(a), lang = st && p && p.language === 'ru' ? 'ru' : 'en';
    const mu = this.extras ? this.extras.mutedUntil(a) : 0; return { ...this.pub(a), hasRaven: rv.has, language: lang, canChooseLanguage: st, canPost: (rv.has || st) && !mu, mutedUntil: mu || null, licenseNo: rv.licenseNo }; }
  async post(a, ch, text, { replyTo = null, atts = null } = {}) {
    const c = chOf(ch); if (!c || c.kind !== 'chat') return { error: 'Read-only channel', code: 400 };
    const ta = this.extras ? this.extras.takeAtts(a, atts, { ctx: 'chat', ch }) : { rows: [] }; if (ta.error) return ta;   // t2835 item 4: pictures
    const pre = this.extras ? await this.extras.perm(a, c.write) : await this.perm(a, c.write); if (pre) return pre;
    const v = this.body(text, a, this.isStaff(a) ? MAX_LEN_STAFF : MAX_LEN, ta.rows.length > 0); if (v.error) return { ...v, code: 400 };
    let rt = null; if (replyTo) { const r = this.store.msgs.get(Number(replyTo) || 0); if (!r || r.del || r.ch !== ch) return { error: 'Reply target not found', code: 400 }; rt = r.id; }
    const t = this.now();
    if (this.extras) { const g = await this.extras.gate(a, { need: c.write, ch }); if (g) return g; }   // t2835: mute + slow mode + 1 msg / 2 s (DO gate)
    else { if (t - (this.lastPost.get(a) || 0) < GAP_MS) return { error: 'Max 1 message per 2 s', code: 429 }; this.lastPost.set(a, t); }
    const men = this.mentionsIn(v.b), m = { id: this.store.nextId(), ch, a, body: v.b, at: t, reply: rt, men, ...(ta.rows.length ? { atts: ta.rows.map(r => r.id) } : {}) };
    this.store.commit({ o: 'msg', m }); this.stats.posts++; if (ta.rows.length) this.extras.bind(ta.rows, 'm' + m.id);
    if (this.notify && !this.isStaff(a)) { const crew = men.filter(x => this.isStaff(x)); if (ch === 'bugs') this.notify('bug', { id: m.id, from: this.pub(a).name, text: v.b, atts: ta.rows.length }); if (crew.length) this.notify('crew_mention', { id: m.id, ch, from: this.pub(a).name, crew: crew.map(x => this.nameOf(x) || short(x)), text: v.b }); }
    return { ok: true, m: this.msgOut(this.store.msgs.get(m.id), a) };
  }
  edit(a, id, text) { const r = this.store.msgs.get(Number(id) || 0); if (!r || r.del) return { error: 'No message', code: 404 };
    const st = this.isStaff(a); if (r.a !== a) return { error: 'Only your own messages', code: 403 }; if (!st && this.now() - r.at > EDIT_MS) return { error: 'Editing is possible for 24 hours only', code: 400 };
    const v = this.body(text, a, st ? MAX_LEN_STAFF : MAX_LEN); if (v.error) return { ...v, code: 400 }; if (v.b === r.body) return { ok: true, m: this.msgOut(r, a) };
    const men = this.mentionsIn(v.b), newMen = men.filter(x => !r.men.includes(x)); this.store.commit({ o: 'edit', id: r.id, body: v.b, men, newMen, at: Math.max(this.now(), r.edAt + 1), by: a });
    return { ok: true, m: this.msgOut(r, a) }; }
  del(a, id) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; const r = this.store.msgs.get(Number(id) || 0); if (!r || r.del) return { error: 'No message', code: 404 }; this.store.commit({ o: 'del', id: r.id, at: this.now(), by: a }); return { ok: true }; }
  async react(a, id, emoji, on) { const r = this.store.msgs.get(Number(id) || 0); if (!r || r.del) return { error: 'No message', code: 404 }; const c = chOf(r.ch);
    if (!(emoji === VOTE ? c && c.votes : REACTIONS.includes(emoji))) return { error: 'Reaction not allowed', code: 400 }; const pre = await this.perm(a, 'raven'); if (pre) return pre;
    const k = r.id + '|' + a + '|' + emoji, cur = this.store.reacts.get(k); this.store.commit({ o: 'react', id: r.id, a, e: emoji, on: !!on, at: Math.max(this.now(), cur ? cur.at + 1 : 0) });
    return { ok: true, id: r.id, reactions: this.reactsOf(r.id, a) }; }
  pin(a, id, on) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; const r = this.store.msgs.get(Number(id) || 0); if (!r || r.del) return { error: 'No message', code: 404 };
    if (on && !r.pinOn && this.chMsgs(r.ch).filter(m => m.pinOn).length >= 20) return { error: 'Max 20 pins per channel', code: 400 };
    this.store.commit({ o: 'pin', id: r.id, on: !!on, at: Math.max(this.now(), r.pinAt + 1), by: a }); return { ok: true }; }
  pins(ch, viewer) { return CHAT.has(ch) ? this.chMsgs(ch).filter(m => m.pinOn).sort((a, b) => b.pinAt - a.pinAt).slice(0, 20).map(m => this.msgOut(m, viewer)) : []; }
  unread(a) { const out = {}; for (const c of CHANNELS) { if (c.kind === 'tickets') { out[c.id] = this.extras ? Math.min(99, this.extras.unreadTickets(a)) : 0; continue; }
    if (c.kind === 'ideas') { const last = this.store.reads.get(a + '|' + c.id) || 0; out[c.id] = this.extras ? Math.min(99, [...this.extras.m.ideas.values()].filter(r => !r.del && r.a !== a && Number(r.id) > last).length) : 0; continue; }
    const l = this.chMsgs(c.id), k = a + '|' + c.id; if (!this.store.reads.has(k)) this.store.commit({ o: 'read', a, ch: c.id, last: l.length ? l[l.length - 1].id : 1 });
    const last = this.store.reads.get(k) || 0; out[c.id] = Math.min(99, l.filter(m => m.id > last && m.a !== a).length); } return out; }
  markRead(a, ch, id) { if (!chOf(ch)) return { error: 'bad channel', code: 400 }; this.store.commit({ o: 'read', a, ch, last: Math.max(0, Number(id) | 0) }); return { ok: true }; }
  suggest(a, q = '', ch = '') { q = clean(q).replace(/^@/, '').replace(/\s+/g, ' ').slice(0, 16); const lo = q.toLowerCase(), addrQ = /^r[1-9A-HJ-NP-Za-km-z]{3,33}$/.test(q) ? q : null; const recent = new Map();
    if (ch && CHAT.has(ch)) { const seen = new Set(); const l = this.chMsgs(ch).filter(m => !m.kind).reverse(); for (const m of l) if (!seen.has(m.a)) { seen.add(m.a); recent.set(m.a, recent.size); } }
    const rows = this.nameRows().filter(x => x.address !== a && (x.lo.startsWith(lo) || (addrQ && x.address.startsWith(addrQ))));
    const pri = x => recent.has(x.address) ? recent.get(x.address) : this.isStaff(x.address) ? 1000 : 2000;
    rows.sort((x, y) => pri(x) - pri(y) || y.ls - x.ls || x.lo.localeCompare(y.lo));
    return { ok: true, q, items: rows.slice(0, 8).map(x => { const p = this.pub(x.address); return { name: x.name, rank: p.rank, staff: p.staff, eyeHex: p.eyeHex, avatar: p.avatar, recent: recent.has(x.address) }; }) }; }
  // ---- presence (cluster-wide: local sockets + what other nodes announce) ----
  localPres() { const t0 = this.now(), best = new Map(); for (const c of this.clients) { const st = c.gotActivity && (c.visible === false || t0 - c.lastInput > 180_000) ? 'away' : 'online'; const cur = best.get(c.address); if (!cur || (cur.st === 'away' && st === 'online')) best.set(c.address, { a: c.address, st, seen: c.lastSeen }); } return [...best.values()]; }
  sendPresence() { this.store.send({ k: 'pres', list: this.localPres() }); }
  allPres() { const t0 = this.now(), m = new Map(); const add = x => { if (!x || !isAddr(x.a)) return; const cur = m.get(x.a); if (!cur || (cur.st === 'away' && x.st === 'online')) m.set(x.a, { a: x.a, st: x.st === 'away' ? 'away' : 'online', seen: +x.seen || 0 }); };
    for (const x of this.localPres()) add(x); for (const [, v] of this.remotePres) if (t0 - v.at < PRES_FRESH) for (const x of v.list) add(x); return [...m.values()]; }
  presenceList() { const all = this.allPres(); const players = all.map(x => { const p = this.pub(x.a); return { address: x.a, name: p.name, custom: p.custom, rank: p.rank, staff: p.staff, avatar: p.avatar, eyeHex: p.eyeHex, status: 'chat', leftMs: 0, left: null }; }).sort((a, b) => String(a.name).localeCompare(String(b.name), 'en'));
    const roster = all.map(x => { const p = this.pub(x.a); return { address: x.a, name: p.custom ? p.name : short(x.a), rating: p.ls, status: x.st, lastSeen: x.seen || null }; }).sort((a, b) => (a.status === b.status ? 0 : a.status === 'online' ? -1 : 1) || String(a.name).localeCompare(String(b.name), 'en'));
    return { n: all.length, phase: null, players, roster, onlineN: roster.filter(r => r.status === 'online').length, awayN: roster.filter(r => r.status === 'away').length }; }
  online() { return this.allPres().length; }
  bcast(m, f = () => true) { const s = JSON.stringify(m); for (const c of this.clients) if (f(c)) try { if (c.ws.readyState === 1) c.ws.send(s); } catch {} }
  bPresence() { const t0 = this.now(); if (t0 - (this._presAt || 0) < 800) return; this._presAt = t0; this.bcast({ t: 'online', n: this.online() }); this.bcast({ t: 'presence', ...this.presenceList() }); }
  onStoreEvent(ev) {
    if (ev.t === '_pres') { if (Array.isArray(ev.list)) { this.remotePres.set(ev.from, { at: this.now(), list: ev.list.slice(0, 2000) }); this.bPresence(); } return; }
    const r = this.store.msgs.get(ev.id); if (!r) return;
    if (ev.t === 'msg') { const m = this.msgOut(r); this.bcast({ t: 'msg', m }); if (r.men.length) this.bcast({ t: 'mention', ch: r.ch, id: r.id, from: m.from.name }, c => r.men.includes(c.address) && c.address !== r.a); }
    else if (ev.t === 'edit') { const m = this.msgOut(r); this.bcast({ t: 'edit', m }); const nm = (ev.newMen || []).filter(isAddr); if (nm.length) this.bcast({ t: 'mention', ch: r.ch, id: r.id, from: m.from.name, edit: true }, c => nm.includes(c.address) && c.address !== r.a); }
    else if (ev.t === 'del') this.bcast({ t: 'del', id: r.id, ch: r.ch });
    else if (ev.t === 'pin') this.bcast({ t: 'pin', ch: r.ch, id: r.id, on: r.pinOn });
    else if (ev.t === 'react') this.bcast({ t: 'react', id: r.id, ch: r.ch, reactions: this.reactsOf(r.id).map(x => ({ e: x.e, n: x.n })), who: ev.who, emoji: ev.emoji, on: ev.on });
  }
  // t2835 item 4: every node turns replicated extras changes into the DO WS events for its own sockets (crew / owner filters as DO)
  onExtrasEvent(ev) {
    const x = this.extras; if (!ev || !ev.map || !x) return; const { map, r, cur } = ev; const own = a => c => c.staff || c.address === a;
    try {
      if (map === 'ideas') { if (r.del) { if (!cur || !cur.del) this.bcast({ t: 'ideaDel', id: Number(r.id) }); } else this.bcast({ t: 'idea', idea: { ...x.ideaOut(r), mine: false } }); }
      else if (map === 'votes') { const id = Number(ev.k.split('|')[0]); this.bcast({ t: 'vote', id, votes: x.votesOf(id) }); }
      else if (map === 'tickets') this.bcast({ t: 'ticket', id: Number(r.id), status: r.st, no: tNo(r.id), ...(cur ? {} : { new: true }) }, own(r.a));
      else if (map === 'tmsgs') { const t = x.get('tickets', r.tid); if (!t) return;
        if (r.del && (!cur || !cur.del)) this.bcast({ t: 'tdel', id: Number(r.id), ticketId: r.tid }, own(t.a));
        else if (cur && r.edAt && r.edAt !== cur.edAt) this.bcast({ t: 'tedit', ticketId: r.tid, m: x.tmOut(r) }, own(t.a));
        else if (!cur) this.bcast({ t: 'ticket', id: Number(t.id), status: t.st, no: tNo(t.id), reply: true, staff: !!r.staff }, own(t.a)); }
      else if (map === 'reports') this.bcast({ t: 'report', n: x.openReports() }, c => c.staff);
      else if (map === 'mutes') this.bcast({ t: 'mute', address: r.a, until: r.until || 0 });
      else if (map === 'slow') this.bcast({ t: 'slow', ch: ev.k, sec: r.sec | 0 });
    } catch (e) { this.log('extras event', e.message); }
  }
  modEdit(a, id, text) { if (!this.isStaff(a)) return { error: 'Crew only', code: 403 }; const r = this.store.msgs.get(Number(id) || 0); if (!r || r.del) return { error: 'No message', code: 404 };
    const v = this.body(text, a, MAX_LEN_STAFF, !!(r.atts && r.atts.length)); if (v.error) return { ...v, code: 400 }; if (v.b === r.body) return { ok: true, m: this.msgOut(r, a) };
    const men = this.mentionsIn(v.b); this.store.commit({ o: 'edit', id: r.id, body: v.b, men, newMen: men.filter(x => !r.men.includes(x)), at: Math.max(this.now(), r.edAt + 1), by: a }); return { ok: true, m: this.msgOut(r, a) }; }
  // ---- auth ----
  // t2835 item 2: single sign-in session per wallet (auth-sessions.mjs): comms tokens carry the sid they were issued for; a sid that is no longer the wallet's
  //   current sign-in is refused (401) and its sockets are closed ({t:'session-ended'} + 4401, as DO comms revoke).
  sessOk(a) { return !this.sessions || !a || !a.sid || this.sessions.status({ address: a.address, sid: a.sid }) === 'current'; }
  async xamanWho(t) { const v = await this.auth.verify(t); if (!v || !isAddr(v.address)) return null; if (this.sessions && v.via === 'sh-session' && this.sessions.see(v) === 'revoked') return null; return v; }
  revoke(a, keepSid) { let n = 0; for (const c of [...this.clients]) if (c.address === a && c.sid && c.sid !== keepSid) { try { c.ws.send('{"t":"session-ended"}'); } catch {} try { c.ws.close(4401, 'session-ended'); } catch {} this.clients.delete(c); n++; } return n; }
  async authOf(q) { const h = String(q.headers.authorization || ''); if (!h.startsWith('Bearer ')) return null; const t = h.slice(7).trim();
    const c = this.tokens.check(t); if (c) return this.sessOk(c) ? c : null; if (bearerOf(q)) { const v = await this.xamanWho(t); if (v) return { address: v.address, sid: v.sid || '', exp: v.exp || this.now() + 600_000, xaman: true }; } return null; }
  async gameToken(q, B) { let who = null;
    const xb = bearerOf(q); if (xb) { const v = await this.xamanWho(xb); if (v && (!B.address || B.address === v.address)) who = { address: v.address, sid: v.via === 'sh-session' && v.sid ? v.sid : String(B.sid || 'xaman') }; }   // t2835: sh-session sid (signed) wins over a claimed one   // chat client needs a non-empty sid (matches hunt.auth when present)
    if (!who && typeof B.refresh === 'string') { const r = this.tokens.check(B.refresh); if (r && this.sessOk(r)) who = { address: r.address, sid: r.sid }; }
    if (!who) { const h = String(q.headers.authorization || ''); const r = h.startsWith('Bearer ') ? this.tokens.check(h.slice(7).trim()) : null; if (r && this.sessOk(r)) who = { address: r.address, sid: r.sid }; }
    if (!who) return [401, { error: 'Sign in with Xaman in the game lobby first', code: 401 }];
    this.stats.tokens++; return [200, { ok: true, commsToken: this.tokens.issue(who.address, who.sid), address: who.address }]; }
  // -> true when answered
  async handle(q, s) {
    const u = new URL(q.url || '/', 'https://node.invalid'); if (!u.pathname.startsWith('/api/comms/')) return false;
    const p = u.pathname.slice('/api/comms'.length), M = q.method;
    const J = (code, obj) => { if (!s.headersSent) s.writeHead(code); s.end(JSON.stringify(obj)); return true; };
    const out = v => J(v && v.error ? (typeof v.code === 'number' ? v.code : 400) : 200, v);
    if (p.startsWith('/av/') && this.avatars && (M === 'GET' || M === 'HEAD')) {   // t2300c: by content hash, no token (<img src>), only currently assigned
      const m = /^\/av\/([0-9a-f]{32})-(256|64)\.webp$/.exec(p), data = m && this.avatars.assigned(m[1]) ? this.avatars.read(m[1], m[2]) : null;
      if (!data) return J(404, { error: 'No image', code: 404 });
      // DO sends cross-origin-resource-policy: same-origin; the page is on spacehunt.space and the node on its own host, so cross-origin here
      s.writeHead(200, { 'content-type': 'image/webp', 'content-length': data.length, 'cache-control': 'public, max-age=31536000, immutable', etag: '"' + m[1] + '-' + m[2] + '"', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline', 'cross-origin-resource-policy': 'cross-origin' });
      s.end(M === 'HEAD' ? undefined : data); return true;
    }
    if (p.startsWith('/av/')) return J(404, { error: 'No image', code: 404 });
    if (p === '/img' && (M === 'GET' || M === 'HEAD')) {   // t2835 item 4 + t3043: chat / ticket picture (503 when authorized blob is still syncing so client fails over to another node)
      const a = this.extras ? await this.authOf(q) : null; if (!a) return J(this.extras ? 401 : 404, this.extras ? { error: 'Sign in with Xaman', code: 401 } : { error: 'No image', code: 404 });
      const st = typeof this.extras.imgStatus === 'function' ? this.extras.imgStatus(a.address, String(u.searchParams.get('id') || ''), u.searchParams.get('thumb') === '1') : { status: 'ok', data: this.extras.img(a.address, String(u.searchParams.get('id') || ''), u.searchParams.get('thumb') === '1') };
      if (st.status === 'missing-blob') { if (!s.headersSent) s.writeHead(503, { 'content-type': 'application/json', 'retry-after': '2' }); s.end(JSON.stringify({ error: 'Image syncing', code: 503, retry: true })); return true; }
      const data = st.data; if (!data) return J(404, { error: 'No image', code: 404 });
      s.writeHead(200, { 'content-type': 'image/webp', 'content-length': data.length, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline', 'cross-origin-resource-policy': 'cross-origin' });
      s.end(M === 'HEAD' ? undefined : data); return true; }
    if (p === '/upload' && M === 'POST') return this.imgUpload(q, s, J, u);   // t2835 item 4: raw body, before the JSON parse
    if (p === '/avatar' && M === 'POST') return this.avatarUpload(q, s, J);   // raw body, before the JSON parse
    let B = {};
    if (M === 'POST') { try { B = await new Promise((ok, no) => { let t = ''; q.setEncoding('utf8'); q.on('data', d => { t += d; if (t.length > 16384) { no(new Error('big')); q.destroy(); } }); q.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { ok({}); } }); q.on('error', no); }); } catch { return J(413, { error: 'too big' }); } if (!B || typeof B !== 'object' || Array.isArray(B)) B = {}; }
    if (p === '/game-token' && M === 'POST') { const [c, o] = await this.gameToken(q, B); return J(c, o); }
    if (p === '/info') return J(200, { ok: true, name: 'Chat', channels: CHANNELS.map(c => ({ ...c, slow: this.extras && c.kind === 'chat' ? this.extras.slowOf(c.id) : 0 })), ranks: RANKS, cats: this.extras ? TICKET_CATS : [], maxLen: MAX_LEN, editMaxLenStaff: MAX_LEN_STAFF, editWindowMs: EDIT_MS, gapMs: GAP_MS, historyDays: 0, online: this.online(), reactions: REACTIONS,
      avatar: this.avatars && this.makeAvatar ? { types: AV_TYPES, maxBytes: AVL.maxBytes, sizes: AVL.sizes, perDay: AVL.perDay, enabled: true } : { types: [], maxBytes: 0, sizes: [], perDay: 0, enabled: false }, img: this.extras ? { types: IMG.types, maxBytes: IMG.maxBytes, perMsg: IMG.perMsg, perDay: IMG.perDay, maxSide: IMG.maxSide, max: IMG.maxSide, thumb: IMG.thumb, enabled: true } : { types: [], maxBytes: 0, perMsg: 0, perDay: 0, maxSide: 0, max: 0, thumb: 0, enabled: false }, extras: !!this.extras, presence: true });
    const a = await this.authOf(q); if (!a) return J(401, { error: 'Sign in with Xaman', code: 401 });
    const addr = a.address, id = Number(u.searchParams.get('id') || B.id) || 0;
    if (!this._eye || this.now() - (this._eyeAt || 0) > 300_000) { this._eyeAt = this.now(); await this.refreshEyes(); }
    if (p === '/me' && M === 'GET') return J(200, { ok: true, me: await this.me(addr), exp: a.exp });
    if (p === '/me/name' && M === 'POST') return out({ error: 'The name is set in the game profile' });
    if (p === '/me/sync-name' && M === 'POST') return J(200, { ok: true, name: this.pub(addr).name });   // names live in the player profile (stage 2), replicated
    if (p === '/presence') return J(200, { ok: true, ...this.presenceList() });
    if (p === '/name-check' && M === 'POST') { const n = String(B.name || '').trim(); if (!n) return out({ error: 'Empty name' }); const lo = n.toLowerCase(); const hit = this.nameRows().find(x => x.lo === lo && x.address !== addr); return hit ? J(409, { error: 'This name is taken', code: 'name-taken' }) : J(200, { ok: true, norm: lo }); }
    if (p === '/profile') { const who = u.searchParams.get('address'); if (!isAddr(who)) return J(400, { error: 'bad address' }); const rv = await this.raven(who); return J(200, { ok: true, profile: { ...this.pub(who), hasRaven: rv.has, licenseNo: rv.licenseNo, tier: rv.tier, lsBy: [] } }); }
    if (p === '/history') { const ch = u.searchParams.get('ch') || 'general'; if (!CHAT.has(ch)) return J(400, { error: 'bad channel' }); return J(200, { ok: true, ch, slow: this.extras ? this.extras.slowOf(ch) : 0, msgs: this.history(ch, Number(u.searchParams.get('before')) || 0, Number(u.searchParams.get('limit')) || 60, addr) }); }
    if (p === '/suggest' && M === 'GET') return out(this.suggest(addr, u.searchParams.get('q') || '', u.searchParams.get('ch') || ''));
    if (p === '/send' && M === 'POST') { if (B.atts && B.atts.length && !this.extras) return J(501, { error: 'Images are not available yet', code: 501 }); return out(await this.post(addr, B.ch || 'general', B.body, { replyTo: B.replyTo || null, atts: B.atts || null })); }
    if (p === '/edit' && M === 'POST') return out(this.edit(addr, id, B.body));
    if (p === '/mod/delete' && M === 'POST') return out(B.ticket && this.extras ? this.extras.delTicketMsg(addr, id) : this.del(addr, id));
    if (p === '/react' && M === 'POST') return out(await this.react(addr, id, String(B.emoji || ''), B.on !== false));
    if (p === '/pins' && M === 'GET') return J(200, { ok: true, pins: this.pins(u.searchParams.get('ch') || '', addr) });
    if (p === '/pin' && M === 'POST') return out(this.pin(addr, id, B.on !== false));
    if (p === '/unread' && M === 'GET') return J(200, { ok: true, unread: this.unread(addr), reports: this.isStaff(addr) ? (this.extras ? this.extras.openReports() : 0) : undefined });
    if (p === '/read' && M === 'POST') return out(this.markRead(addr, B.ch, B.last));
    if (this.avatars && p === '/avatar/remove' && M === 'POST') return out(this.avatarRemove(addr, addr));
    if (this.avatars && p === '/mod/avatar-remove' && M === 'POST') return out(this.isStaff(addr) ? this.avatarRemove(addr, B.address) : { error: 'Crew only', code: 403 });
    if (this.extras) { const x = this.extras, ix = this.isStaff(addr);   // t2835 item 4: DO comms-server routes (ideas, tickets, reports, mute, slow mode)
      if (p === '/report' && M === 'POST') return out(x.report(addr, this.store.msgs.get(id) || null, B.reason));
      if (p === '/mod/reports' && M === 'GET') return out(x.reportsList(addr, mid => { const r = this.store.msgs.get(mid); return r ? this.msgOut(r, addr) : null; }));
      if (p === '/mod/report' && M === 'POST') return out(x.resolveReport(addr, id, B.action, mid => this.del(addr, mid)));
      if (p === '/mod/slow' && M === 'POST') return out(x.setSlow(addr, B.ch, B.sec, CHANNELS));
      if (p === '/mod/mute' && M === 'POST') return out(x.mute(addr, B.address, B.minutes, B.reason));
      if (p === '/mod/edit' && M === 'POST') return out(this.modEdit(addr, id, B.body));
      if (p === '/mod/edits' && M === 'GET') return out(u.searchParams.get('ticket') ? x.ticketEditHistory(addr, id) : ix ? { ok: true, id, edits: [] } : { error: 'Crew only', code: 403 });
      if (p === '/mod/deletes' && M === 'GET') return out(ix ? { ok: true, deletes: [] } : { error: 'Crew only', code: 403 });
      if (p === '/ideas' && M === 'GET') return J(200, { ok: true, ideas: x.ideas(addr, u.searchParams.get('sort')) });
      if (p === '/ideas' && M === 'POST') return out(await x.addIdea(addr, B.body));
      if (p === '/ideas/vote' && M === 'POST') return out(await x.vote(addr, id, B.on !== false));
      if (p === '/ideas/status' && M === 'POST') return out(x.ideaStatus(addr, id, B.status));
      if (p === '/ideas/delete' && M === 'POST') return out(x.delIdea(addr, id));
      if (p === '/tickets' && M === 'GET') return J(200, { ok: true, staff: ix, tickets: x.tickets(addr, { status: u.searchParams.get('status') }) });
      if (p === '/tickets' && M === 'POST') return out(await x.openTicket(addr, { category: B.category, subject: B.subject, text: B.body, tx: B.tx, atts: B.atts || null }));
      if (p === '/ticket' && M === 'GET') return out(x.ticket(addr, id));
      if (p === '/ticket/reply' && M === 'POST') return out(await x.replyTicket(addr, id, B.body, B.atts || null));
      if (p === '/ticket/edit' && M === 'POST') return out(x.editTicketMsg(addr, id, B.body));
      if (p === '/ticket/status' && M === 'POST') return out(x.ticketStatus(addr, id, B.status, { bug: !!B.bug }));
    }
    if (/^\/(upload|avatar|avatar\/remove|report|mod\/|ideas|tickets|ticket)/.test(p)) return J(501, { error: 'Not available yet on the new servers', code: 501 });
    return J(404, { error: 'not found' });
  }
  // ---- avatars (t2300c, DO t1244u limits) ----
  upLimited(key, max) { const t = this.now(), a = (this.upHits.get(key) || []).filter(x => t - x < 600_000); if (a.length >= max) { this.upHits.set(key, a); return true; } a.push(t); this.upHits.set(key, a);
    if (this.upHits.size > 5000) for (const [k, v] of this.upHits) if (!v.length || t - v[v.length - 1] > 600_000) this.upHits.delete(k); return false; }
  encAcquire() { if (this.encBusy < 1) { this.encBusy++; return Promise.resolve(true); } if (this.encQ.length >= 4) return Promise.resolve(false);
    return new Promise(res => { const w = { res }; w.t = setTimeout(() => { this.encQ = this.encQ.filter(x => x !== w); res(false); }, 20_000); this.encQ.push(w); }); }
  encRelease() { const w = this.encQ.shift(); if (w) { clearTimeout(w.t); w.res(true); } else this.encBusy = Math.max(0, this.encBusy - 1); }
  readRaw(q, max) { return new Promise((ok, no) => { const parts = []; let n = 0, done = false; const tm = setTimeout(() => { if (done) return; done = true; const e = new Error('timeout'); e.code = 408; no(e); try { q.destroy(); } catch {} }, 60_000);
    q.on('data', d => { if (done) return; n += d.length; if (n > max) { done = true; clearTimeout(tm); const e = new Error('big'); e.code = 413; no(e); q.resume(); return; } parts.push(d); });
    q.on('end', () => { if (done) return; done = true; clearTimeout(tm); ok(Buffer.concat(parts)); }); q.on('error', e => { if (done) return; done = true; clearTimeout(tm); no(e); }); }); }
  async imgUpload(q, s, J, u) {   // t2835 item 4: DO /upload (raw body <= 5 MB, rate limits per IP / wallet before reading)
    const drain = () => { try { q.resume(); } catch {} };
    if (!this.extras) { drain(); return J(501, { error: 'Not available yet on the new servers', code: 501 }); }
    const a = await this.authOf(q); if (!a) { drain(); return J(401, { error: 'Sign in with Xaman', code: 401 }); }
    const addr = a.address, len = Number(q.headers['content-length'] || 0);
    if (len > IMG.maxBytes) { drain(); return J(413, { error: 'Image is larger than 5 MB', code: 413 }); }
    const ip = String((q.socket && q.socket.remoteAddress) || '');
    if (!this.isStaff(addr) && (this.upLimited('ip:' + ip, 30) || this.upLimited('a:' + addr, 20))) { drain(); return J(429, { error: 'Too many uploads, wait 10 minutes', code: 429 }); }
    let buf; try { buf = await this.readRaw(q, IMG.maxBytes); } catch (e) { if (e.code === 413 || e.code === 408) s.setHeader('connection', 'close'); return J(e.code || 400, { error: e.code === 413 ? 'Image is larger than 5 MB' : e.code === 408 ? 'Upload timed out' : 'Upload failed', code: e.code || 400 }); }
    if (!(await this.encAcquire())) return J(503, { error: 'Server busy, try again in a few seconds', code: 503 });
    let r; try { r = await this.extras.upload(addr, buf, { ctx: u.searchParams.get('ctx'), ch: u.searchParams.get('ch'), ticketId: Number(u.searchParams.get('ticket')) || null, chans: CHANNELS }); } finally { this.encRelease(); }
    return J(r && r.error ? (typeof r.code === 'number' ? r.code : 400) : 200, r);
  }
  async avatarUpload(q, s, J) {
    const drain = () => { try { q.resume(); } catch {} };
    if (!this.avatars || !this.makeAvatar) { drain(); return J(501, { error: 'Not available yet on the new servers', code: 501 }); }
    const a = await this.authOf(q); if (!a) { drain(); return J(401, { error: 'Sign in with Xaman', code: 401 }); }
    const addr = a.address, len = Number(q.headers['content-length'] || 0);
    if (len > AVL.maxBytes) { drain(); return J(413, { error: 'Image is larger than 5 MB', code: 413 }); }
    const ip = String((q.socket && q.socket.remoteAddress) || '');
    if (!this.isStaff(addr) && (this.upLimited('ip:' + ip, 30) || this.upLimited('a:' + addr, 20))) { drain(); return J(429, { error: 'Too many uploads, wait 10 minutes', code: 429 }); }
    const pre = await this.perm(addr, 'raven'); if (pre) { drain(); return J(pre.code || 403, pre); }
    if (!this.isStaff(addr) && this.avatars.changes(addr) >= AVL.perDay) { drain(); return J(429, { error: `Limit: ${AVL.perDay} avatar changes per day`, code: 429 }); }
    if (this.avatars.full()) { drain(); return J(507, { error: 'Image storage is full', code: 507 }); }
    let buf; try { buf = await this.readRaw(q, AVL.maxBytes); } catch (e) { if (e.code === 413 || e.code === 408) s.setHeader('connection', 'close'); return J(e.code || 400, { error: e.code === 413 ? 'Image is larger than 5 MB' : e.code === 408 ? 'Upload timed out' : 'Upload failed', code: e.code || 400 }); }
    if (!(await this.encAcquire())) return J(503, { error: 'Server busy, try again in a few seconds', code: 503 });
    let r; try { r = await this.makeAvatar(buf); } finally { this.encRelease(); }
    if (r.error) { if (r.why) this.log('avatar', r.why); return J(r.code || 400, { error: r.error, code: r.code || 400 }); }
    if (!this.isStaff(addr) && this.avatars.changes(addr) >= AVL.perDay) return J(429, { error: `Limit: ${AVL.perDay} avatar changes per day`, code: 429 });   // a parallel upload won
    const h = this.avatars.set(addr, r.out); if (!h) return J(500, { error: 'Could not save the image', code: 500 });
    this.stats.avatars = (this.stats.avatars || 0) + 1;
    return J(200, { ok: true, avatar: '/api/comms/av/' + h, sizes: AVL.sizes, left: this.isStaff(addr) ? null : Math.max(0, AVL.perDay - this.avatars.changes(addr)) });
  }
  avatarRemove(address, who) {   // own: always; someone else's: crew only (DO avatarRemove)
    who = who || address;
    if (who !== address && !this.isStaff(address)) return { error: 'Crew only', code: 403 };
    if (!isAddr(who)) return { error: 'bad address', code: 400 };
    if (!this.avatars.hashOf(who) && !(this.avatars.assign.get(who) || {}).h) return { ok: true, avatar: null, already: true };
    this.avatars.remove(who, address); return { ok: true, avatar: null };
  }
  // ---- WS /ws/comms: browsers cannot set headers on WebSocket -> first frame {t:'auth', token} within 5 s ----
  async upgrade(req, sock, head) {
    if (!this.wss) { const { WebSocketServer } = await import('ws'); this.wss = new WebSocketServer({ noServer: true, maxPayload: 4096 }); }
    this.wss.handleUpgrade(req, sock, head, ws => {
      let c = null; const t0 = this.now();
      const kill = setTimeout(() => { if (!c) { this.stats.wsAuthFail++; try { ws.close(4401, 'auth-timeout'); } catch {} } }, 5000);
      ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; if (c) c.lastSeen = this.now(); });
      ws.on('message', async raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
        if (!c) { if (m.t !== 'auth' || this._authBusy && this._authBusy.has(ws)) return; (this._authBusy = this._authBusy || new WeakSet()).add(ws);
          const tok = String(m.token || m.bearer || ''); let a = this.tokens.check(tok); if (a && !this.sessOk(a)) a = null; else if (!a && tok.split('.').length === 3) { const v = await this.xamanWho(tok); if (v) a = { address: v.address, sid: v.sid || '', exp: v.exp || this.now() + 600_000 }; }
          if (!a) { clearTimeout(kill); this.stats.wsAuthFail++; try { ws.close(4401, 'auth'); } catch {} return; }
          clearTimeout(kill); c = { ws, address: a.address, sid: a.sid, staff: this.isStaff(a.address), exp: a.exp, visible: true, lastInput: t0, lastSeen: this.now(), gotActivity: false }; this.clients.add(c); this.stats.ws++;
          if (!this._eye) await this.refreshEyes();
          try { ws.send(JSON.stringify({ t: 'hello', address: c.address, staff: c.staff, online: this.online() })); } catch {} this._presAt = 0; this.bPresence(); this.sendPresence(); return; }
        c.lastSeen = this.now();
        if (m.t === 'ping') { try { ws.send('{"t":"pong"}'); } catch {} return; }
        if (m.t === 'activity') { c.gotActivity = true; if (typeof m.visible === 'boolean') c.visible = m.visible; if (m.input === true) c.lastInput = this.now(); this.bPresence(); }
      });
      ws.on('close', () => { clearTimeout(kill); if (c) { this.clients.delete(c); this._presAt = 0; this.bPresence(); this.sendPresence(); } });
      ws.on('error', () => {});
    });
  }
  heartbeat() { for (const c of [...this.clients]) { if (c.exp < this.now() || !c.ws.isAlive) { try { c.ws.terminate(); } catch {} this.clients.delete(c); continue; } c.ws.isAlive = false; try { c.ws.ping(); } catch {} } this.bPresence(); }
  info() { return { ...this.stats, clients: this.clients.size, online: this.online(), store: this.store.info(), avatars: this.avatars ? this.avatars.info() : null }; }
}
