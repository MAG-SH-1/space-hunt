// t2124 stage 3: chat state replicated over the node mesh (no SQLite, no server). Ops are idempotent and order-free:
//   msg   insert-once by id;  edit  newer edAt wins;  del  sticky tombstone;  pin  newer pinAt wins;
//   react per (id,address,emoji) newer at wins;  read  per (address,channel) max.
// Message ids: numeric (the chat client uses +id, |0 and id< paging), unique per node without coordination:
//   id = (seconds since EPOCH) * 32 + nodeId, strictly increasing per node. Fits 31 bits until ~Dec 2028 (then widen).
// Old DO ids (1..41) stay as they are and sort before all new ids.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
export const EPOCH = Date.UTC(2026, 10, 1), MSG = '_cm';
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
const s = (v, n) => typeof v === 'string' ? v.slice(0, n) : null;
const normMsg = m => ({ id: +m.id, ch: s(m.ch, 24), a: m.a, body: s(m.body, 4000) || '', at: +m.at || 0, reply: Number.isInteger(m.reply) ? m.reply : null,
  men: Array.isArray(m.men) ? m.men.filter(isAddr).slice(0, 10) : [], kind: s(m.kind, 24), edAt: +m.edAt || 0, ec: +m.ec || 0, edBy: isAddr(m.edBy) ? m.edBy : null,
  pinOn: !!m.pinOn, pinAt: +m.pinAt || 0, pinBy: isAddr(m.pinBy) ? m.pinBy : null, del: !!m.del, delAt: +m.delAt || 0,
  ...(Array.isArray(m.atts) && m.atts.length ? { atts: m.atts.filter(x => typeof x === 'string' && /^[0-9a-f]{32}$/.test(x)).slice(0, 3) } : {}) });   // t2835 item 4: picture ids (comms-extras)
export class CommsStore {
  constructor({ file = null, id = 0, seed = null, now = () => Date.now(), log = () => {}, maxMsgs = 20000 } = {}) {
    Object.assign(this, { file, id, now, log, maxMsgs });
    this.msgs = new Map(); this.reacts = new Map(); this.reads = new Map(); this.cprof = new Map(); this.lastId = 0; this.listeners = new Set(); this.net = null;
    this.stats = { ops: 0, dumpsIn: 0, dumpsOut: 0 }; this.saveT = null;
    if (seed) this.loadSeed(seed);
    if (file) { try { this.applyDump(JSON.parse(readFileSync(file, 'utf8')), false); } catch {} }
  }
  loadSeed(d) {   // DO export (read-only copy): { msgs:[rows], reactions:[rows], profiles:[{address,name,ls}] }
    for (const p of d.profiles || []) if (isAddr(p.address)) this.cprof.set(p.address, { name: s(p.name, 24), ls: +p.ls || 0 });
    for (const r of d.msgs || []) if (isAddr(r.address) && Number.isInteger(r.id)) this.apply({ o: 'msg', m: { id: r.id, ch: r.channel, a: r.address, body: r.body || '', at: r.created_at, reply: r.reply_to || null, men: r.mentions ? JSON.parse(r.mentions) : [], kind: r.kind || null,
      edAt: r.edited_at || 0, ec: r.edit_count || 0, pinOn: !!r.pinned_at, pinAt: r.pinned_at || 0, pinBy: r.pinned_by || null, del: !!r.deleted, delAt: r.deleted ? (r.created_at || 0) : 0 } }, { quiet: true });
    for (const x of d.reactions || []) this.apply({ o: 'react', id: x.msg_id, a: x.address, e: x.emoji, on: true, at: x.at || 0 }, { quiet: true });
  }
  nextId() { const base = Math.floor((this.now() - EPOCH) / 1000) * 32 + (this.id & 31); let id = Math.max(base, this.lastId + 32); this.lastId = id; return id; }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { for (const f of this.listeners) { try { f(ev); } catch (e) { this.log('comms listener', e.message); } } }
  // -> true if state changed. Emits events for local sockets unless quiet.
  apply(op, { quiet = false, save = true } = {}) {
    let ch = false;
    if (op.o === 'msg' && op.m && Number.isInteger(+op.m.id) && isAddr(op.m.a)) {
      const m = normMsg(op.m), cur = this.msgs.get(m.id);
      if (!cur) { this.msgs.set(m.id, m); ch = true; if (m.id % 32 === (this.id & 31) && m.id > this.lastId) this.lastId = m.id; if (!quiet) this.emit({ t: 'msg', id: m.id }); }
      else {   // merge a full record (dump)
        if (m.edAt > cur.edAt) { Object.assign(cur, { body: m.body, men: m.men, edAt: m.edAt, ec: m.ec, edBy: m.edBy }); ch = true; if (!quiet) this.emit({ t: 'edit', id: m.id }); }
        if (m.pinAt > cur.pinAt) { Object.assign(cur, { pinOn: m.pinOn, pinAt: m.pinAt, pinBy: m.pinBy }); ch = true; if (!quiet) this.emit({ t: 'pin', id: m.id }); }
        if (m.atts && m.atts.length && !(cur.atts && cur.atts.length)) { cur.atts = m.atts; ch = true; }   // t2835: a copy that passed an older node first
        if (m.del && !cur.del) { cur.del = true; cur.delAt = m.delAt; ch = true; if (!quiet) this.emit({ t: 'del', id: m.id }); }
      }
    } else if (op.o === 'edit') { const cur = this.msgs.get(+op.id); if (cur && +op.at > cur.edAt) { Object.assign(cur, { body: s(op.body, 4000) || '', men: (op.men || []).filter(isAddr).slice(0, 10), edAt: +op.at, ec: cur.ec + 1, edBy: isAddr(op.by) ? op.by : null }); ch = true; if (!quiet) this.emit({ t: 'edit', id: cur.id, newMen: op.newMen || [], by: op.by }); } }
    else if (op.o === 'del') { const cur = this.msgs.get(+op.id); if (cur && !cur.del) { cur.del = true; cur.delAt = +op.at || 0; ch = true; if (!quiet) this.emit({ t: 'del', id: cur.id }); } }
    else if (op.o === 'pin') { const cur = this.msgs.get(+op.id); if (cur && +op.at > cur.pinAt) { Object.assign(cur, { pinOn: !!op.on, pinAt: +op.at, pinBy: isAddr(op.by) ? op.by : null }); ch = true; if (!quiet) this.emit({ t: 'pin', id: cur.id }); } }
    else if (op.o === 'react' && isAddr(op.a) && typeof op.e === 'string' && op.e.length <= 8) {
      const k = op.id + '|' + op.a + '|' + op.e, cur = this.reacts.get(k);
      if (!cur || +op.at > cur.at) { this.reacts.set(k, { on: !!op.on, at: +op.at || 0 }); ch = true; if (!quiet) this.emit({ t: 'react', id: +op.id, who: op.a, emoji: op.e, on: !!op.on }); }
    } else if (op.o === 'read' && isAddr(op.a) && typeof op.ch === 'string') { const k = op.a + '|' + op.ch.slice(0, 24), cur = this.reads.get(k) || 0, v = Math.max(0, Number(op.last) || 0); if (v > cur) { this.reads.set(k, v); ch = true; } }
    if (ch) { this.stats.ops++; if (save) this.saveSoon(); }
    return ch;
  }
  // local write: apply + replicate
  commit(op) { const ch = this.apply(op); if (ch) this.send({ k: 'op', op }); return ch; }
  dump() { return { msgs: [...this.msgs.values()], reacts: Object.fromEntries(this.reacts), reads: Object.fromEntries(this.reads) }; }
  applyDump(d, save = true) {
    let n = 0;
    for (const m of (d && d.msgs) || []) n += this.apply({ o: 'msg', m }, { quiet: !save, save: false }) ? 1 : 0;
    for (const [k, v] of Object.entries((d && d.reacts) || {})) { const [id, a, e] = k.split('|'); n += this.apply({ o: 'react', id: +id, a, e, on: v.on, at: v.at }, { quiet: !save, save: false }) ? 1 : 0; }
    for (const [k, v] of Object.entries((d && d.reads) || {})) { const [a, ch] = k.split('|'); n += this.apply({ o: 'read', a, ch, last: v }, { save: false }) ? 1 : 0; }
    if (n && save) this.saveSoon(); this.trim(); return n;
  }
  trim() { if (this.msgs.size <= this.maxMsgs) return; const ids = [...this.msgs.keys()].sort((a, b) => a - b); for (const id of ids.slice(0, ids.length - this.maxMsgs)) this.msgs.delete(id); }
  digest() { const h = createHash('sha256'); for (const id of [...this.msgs.keys()].sort((a, b) => a - b)) { const m = this.msgs.get(id); h.update(`${id}|${m.edAt}|${m.pinAt}|${m.del ? 1 : 0};`); }
    for (const k of [...this.reacts.keys()].sort()) { const r = this.reacts.get(k); h.update(`${k}|${r.at}|${r.on ? 1 : 0};`); }
    for (const k of [...this.reads.keys()].sort()) h.update(`${k}|${this.reads.get(k)};`);
    return h.digest('hex').slice(0, 32); }
  saveSoon() { if (!this.file || this.saveT) return; this.saveT = setTimeout(() => { this.saveT = null; this.save(); }, 500); if (this.saveT.unref) this.saveT.unref(); }
  save() { if (!this.file) return; try { mkdirSync(dirname(this.file), { recursive: true }); const t = this.file + '.tmp'; writeFileSync(t, JSON.stringify(this.dump())); renameSync(t, this.file); } catch (e) { this.log('comms save', e.message); } }
  // mesh
  attach(net) { this.net = net; if (typeof net.tap === 'function') net.tap(MSG, (from, m) => this.onMsg(from, m)); }
  send(body, to = null) { if (!this.net) return; const m = { t: MSG, ...body }; if (to == null) this.net.broadcast(this.id, m); else this.net.send(this.id, to, m); }
  tick() { this.send({ k: 'dig', h: this.digest() }); }
  onMsg(from, m) {
    try {
      if (m.k === 'op' && m.op) this.apply(m.op);
      else if (m.k === 'dig' && typeof m.h === 'string' && m.h !== this.digest()) { this.stats.dumpsOut++; this.send({ k: 'dump', d: this.dump() }, from); }
      else if (m.k === 'dump' && m.d) { this.stats.dumpsIn++; this.applyDump(m.d); }
      else if (m.k === 'pres') this.emit({ t: '_pres', from, list: m.list });
    } catch (e) { this.log('comms msg', e.message); }
  }
  info() { return { msgs: this.msgs.size, reacts: this.reacts.size, digest: this.digest(), ...this.stats }; }
}
