// t2120 stage 2: player profiles (name, hull, language, FAQ flag) + unique names, replicated over the node mesh.
// Writes come only from a node that verified the player's Xaman token (player-api.mjs); mesh links are node-key authenticated.
// Merge rules (same result on every node, any order):
//   profile (per address): newer (at, by) wins.
//   name claim (per normalized name): two different live owners -> the earlier claim (since, then address) keeps it;
//   otherwise (same owner / a release) the newer (at, by) wins.
// Anti-entropy: every node broadcasts a digest each syncMs; a peer with another digest gets our full dump (small: few hundred rows).
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { normalizeName, reservedNorms } from './name-norm.mjs';
import { isAddr } from './player-auth.mjs';
export const NAME_MAX = 24, MSG = '_pl';
export const STAFF = new Set(['rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto']);   // captain + Lexx (may use reserved names, choose RU)
export const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
const newer = (a, b) => (a.at - b.at) || ((a.by || 0) - (b.by || 0));   // >0: a newer
export function mergeName(cur, inc) {
  if (!cur) return inc;
  if (cur.address && inc.address && cur.address !== inc.address) return ((inc.since - cur.since) || (inc.address < cur.address ? -1 : 1)) < 0 ? inc : cur;
  return newer(inc, cur) > 0 ? inc : cur;
}
const cleanProfile = v => {
  const o = { name: cleanName(v.name), ship: v.ship == null || v.ship === '' || !Number.isFinite(+v.ship) ? null : Math.max(0, Math.floor(+v.ship)), at: +v.at || 0, by: +v.by || 0 };
  if (v.language === 'en' || v.language === 'ru') o.language = v.language;
  if (typeof v.faqHidden === 'boolean') o.faqHidden = v.faqHidden;
  return o;
};
export class PlayerStore {
  constructor({ file = null, id = 0, seed = null, now = () => Date.now(), log = () => {} } = {}) {
    Object.assign(this, { file, id, now, log }); this.profiles = new Map(); this.names = new Map(); this.reserved = reservedNorms(); this.net = null; this.stats = { applied: 0, dumpsIn: 0, dumpsOut: 0 };
    if (seed) this.applyDump(seed.dump || this.seedDump(seed), false);
    if (file) { try { this.applyDump(JSON.parse(readFileSync(file, 'utf8')), false); } catch {} }
  }
  seedDump(seed) {   // DO export: { names:[{norm,address,display,source,at}], profiles:{addr:{name,ship,at,language,faqHidden}} }
    const profiles = {}, names = {};
    for (const [a, v] of Object.entries(seed.profiles || {})) if (isAddr(a) && v) profiles[a] = { ...cleanProfile(v), by: 0 };
    for (const n of seed.names || []) if (n && isAddr(n.address) && n.norm) names[n.norm] = { address: n.address, display: cleanName(n.display), since: +n.at || 0, at: +n.at || 0, by: 0, src: n.source === 'chat' ? 'chat' : 'game' };
    return { profiles, names };
  }
  dump() { return { profiles: Object.fromEntries(this.profiles), names: Object.fromEntries(this.names) }; }
  digest() { const d = this.dump(); const h = createHash('sha256');
    for (const k of Object.keys(d.profiles).sort()) h.update(k + JSON.stringify(d.profiles[k]));
    for (const k of Object.keys(d.names).sort()) h.update(k + JSON.stringify(d.names[k]));
    return h.digest('hex').slice(0, 32); }
  applyDump(d, save = true) {
    let ch = 0;
    for (const [a, v] of Object.entries((d && d.profiles) || {})) if (isAddr(a) && v && typeof v === 'object') ch += this.putProfile(a, cleanProfile(v));
    for (const [k, v] of Object.entries((d && d.names) || {})) if (typeof k === 'string' && k.length <= 96 && v && typeof v === 'object') ch += this.putName(k, { address: isAddr(v.address) ? v.address : null, display: cleanName(v.display), since: +v.since || 0, at: +v.at || 0, by: +v.by || 0, src: v.src === 'chat' ? 'chat' : 'game' });
    if (ch && save) this.save(); return ch;
  }
  putProfile(a, p) { const cur = this.profiles.get(a); if (cur && newer(p, cur) <= 0) return 0; this.profiles.set(a, p); this.stats.applied++; return 1; }
  putName(k, n) { const cur = this.names.get(k), m = mergeName(cur, n); if (m === cur) return 0; this.names.set(k, m); this.stats.applied++; return 1; }
  save() { if (!this.file) return; try { mkdirSync(dirname(this.file), { recursive: true }); const t = this.file + '.tmp'; writeFileSync(t, JSON.stringify(this.dump())); renameSync(t, this.file); } catch (e) { this.log('players save', e.message); } }
  ownerOf(norm) { const n = this.names.get(norm); return n && n.address ? n : null; }
  get(address) {
    if (!isAddr(address)) return null;
    const p = this.profiles.get(address), nm = p && p.name ? this.ownerOf(normalizeName(p.name)) : null;
    const name = p && p.name && (!nm || nm.address === address) ? p.name : '';   // lost a concurrent claim -> no name shown
    return { address, name, ship: p ? p.ship : null, at: p ? p.at : 0, language: p && p.language, faqHidden: p && p.faqHidden, canChooseLanguage: STAFF.has(address) };
  }
  // local write (already authenticated). -> { ok, profile } | { error, code }
  set(address, patch = {}) {
    if (!isAddr(address)) return { error: 'bad-address' };
    const t = Math.max(this.now(), ((this.profiles.get(address) || {}).at || 0) + 1);
    const cur = this.profiles.get(address) || { name: '', ship: null, at: 0, by: 0 }, next = { ...cur, at: t, by: this.id }, upd = [];
    if ('name' in patch) {
      const name = cleanName(patch.name), norm = normalizeName(name), oldNorm = cur.name ? normalizeName(cur.name) : '';
      if (name && !norm) return { error: 'bad-name', code: 'bad-name' };
      if (norm && this.reserved.has(norm) && !STAFF.has(address)) return { error: 'name-taken', code: 'name-taken' };
      const own = norm ? this.ownerOf(norm) : null;
      if (own && own.address !== address) return { error: 'name-taken', code: 'name-taken' };
      if (oldNorm && oldNorm !== norm) { const o = this.names.get(oldNorm); if (o && o.address === address) upd.push([oldNorm, { ...o, address: null, at: t, by: this.id }]); }
      if (norm) upd.push([norm, { address, display: name, since: own ? own.since : t, at: t, by: this.id, src: 'game' }]);
      next.name = name;
    }
    if ('ship' in patch) next.ship = patch.ship == null || patch.ship === '' ? null : Math.max(0, Math.floor(+patch.ship) || 0);
    if ('language' in patch) next.language = patch.language === 'ru' ? 'ru' : 'en';
    if ('faqHidden' in patch) next.faqHidden = patch.faqHidden === true;
    const d = { profiles: { [address]: next }, names: Object.fromEntries(upd) };
    this.applyDump(d); this.send({ k: 'up', d });
    return { ok: true, profile: this.get(address) };
  }
  names4dock() { const o = {}; for (const [a] of this.profiles) { const g = this.get(a); if (g.name) o[a] = g.name; } return o; }
  // mesh
  attach(net, ids) {
    this.net = net; this.ids = ids;
    if (typeof net.tap === 'function') net.tap(MSG, (from, m) => this.onMsg(from, m));
    else { const prev = net.handler; net.handler = (from, m) => { if (m && m.t === MSG) return this.onMsg(from, m); if (prev) prev(from, m); }; }
  }
  send(body, to = null) { if (!this.net) return; const m = { t: MSG, ...body }; if (to == null) this.net.broadcast(this.id, m); else this.net.send(this.id, to, m); }
  tick() { this.send({ k: 'dig', h: this.digest() }); }
  onMsg(from, m) {
    try {
      if (m.k === 'up' && m.d) this.applyDump(m.d);
      else if (m.k === 'dig' && typeof m.h === 'string' && m.h !== this.digest()) { this.stats.dumpsOut++; this.send({ k: 'dump', d: this.dump() }, from); }
      else if (m.k === 'dump' && m.d) { this.stats.dumpsIn++; this.applyDump(m.d); }
    } catch (e) { this.log('players msg', e.message); }
  }
  info() { return { profiles: this.profiles.size, names: [...this.names.values()].filter(n => n.address).length, digest: this.digest(), ...this.stats }; }
}
