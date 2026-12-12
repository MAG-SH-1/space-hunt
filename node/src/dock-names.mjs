// t2835 item 7: dock display names refresh on the cluster (port of DO dock-names.mjs t1521u; display only, never renames a profile).
// Priority per raven dock: captain dock -> "MAG" (src 'captain'); 1) game profile nickname (src 'game', as the cluster API already used);
// 2) public registry name from the Odin starmap the dock watch polls (src 'odinseyes'); 3) Xaman public account-meta (xumm.app alias,
// xrplexplorer.com / Bithomp username, xrpl name) cached on disk, refreshed every 24 h, ONE request at a time with a gap, timeouts, silent
// fallback; 4) the frozen DO snapshot name; 5) nothing (client shows the short wallet). No keys, public GETs only. Not part of the hunt.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
export const DN_MAX = 24, CAPTAIN_DOCK = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', CAPTAIN_LABEL = 'MAG';
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
export function cleanDockName(s) {
  if (typeof s !== 'string') return '';
  return s.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, DN_MAX).trim();
}
const SRC_ORDER = ['xrplexplorer.com', 'bithomp.com', 'xumm.app', 'xrpl'];
export function pickXaman(meta) {   // pure (DO): best public name from Xaman account-meta
  if (!meta || typeof meta !== 'object') return null;
  const own = cleanDockName((meta.xummProfile || {}).accountAlias || ''); if (own) return { name: own, src: 'xaman' };
  const list = Array.isArray(meta.thirdPartyProfiles) ? meta.thirdPartyProfiles : [];
  for (const s of SRC_ORDER) for (const p of list) { if (!p || p.source !== s) continue; const n = cleanDockName(p.accountAlias == null ? '' : String(p.accountAlias)); if (n && n.toLowerCase() !== 'null') return { name: n, src: s }; }
  return null;
}
// docks(): Set/array of addresses to name (map docks + temp docks of the running session); registry(): Map address -> Odin name (dock watch);
// snapshot: {names:{a:{name,src}}} (DO export). profileNameOf(a) -> game nickname.
export function createDockNames({ file = null, docks = () => [], registry = () => new Map(), snapshot = null, profileNameOf = () => null, fetchImpl = globalThis.fetch,
  ttlMs = 24 * 3600e3, failTtlMs = 6 * 3600e3, gapMs = 1500, timeoutMs = 8000, now = Date.now, log = () => {} } = {}) {
  const cache = new Map(); let queue = [], running = false, saveT = null, stopped = false; const stats = { lookups: 0, fails: 0 };
  if (file) { try { const o = JSON.parse(readFileSync(file, 'utf8')); for (const [a, v] of Object.entries(o.cache || {})) if (isAddr(a) && v) cache.set(a, { name: cleanDockName(v.name || ''), src: String(v.src || '').slice(0, 24), at: +v.at || 0, ok: !!v.ok }); } catch {} }
  const snap = (snapshot && snapshot.names) || {};
  function save() { if (!file || saveT) return; saveT = setTimeout(() => { saveT = null; try { mkdirSync(dirname(file), { recursive: true }); const t = file + '.tmp'; writeFileSync(t, JSON.stringify({ v: 1, cache: Object.fromEntries(cache) })); renameSync(t, file); } catch (e) { log('dock-names save', String(e.message).slice(0, 80)); } }, 2000); if (saveT.unref) saveT.unref(); }
  async function lookup(a) {
    stats.lookups++;
    try { const r = await fetchImpl('https://xumm.app/api/v1/platform/account-meta/' + a, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error('http ' + r.status); const txt = await r.text(); if (txt.length > 64000) throw new Error('too big');
      const p = pickXaman(JSON.parse(txt)); cache.set(a, { name: p ? p.name : '', src: p ? p.src : '', at: now(), ok: true }); }
    catch { stats.fails++; const old = cache.get(a); cache.set(a, { name: old ? old.name : '', src: old ? old.src : '', at: now() - ttlMs + failTtlMs, ok: false }); }
    finally { save(); }
  }
  async function pump() { if (running || stopped) return; running = true;
    try { while (queue.length && !stopped) { const a = queue.shift(); await lookup(a); if (queue.length) await new Promise(r => { const t = setTimeout(r, gapMs); if (t.unref) t.unref(); }); } } finally { running = false; } }
  function want(a) { if (!isAddr(a) || queue.includes(a)) return; const c = cache.get(a); if (c && now() - c.at < ttlMs) return; if (queue.length < 500) queue.push(a); }
  function nameOf(a) {
    if (a === CAPTAIN_DOCK) return { name: CAPTAIN_LABEL, src: 'captain' };
    let nick = ''; try { nick = cleanDockName(profileNameOf(a) || ''); } catch {} if (nick) return { name: nick, src: 'game' };
    let reg = ''; try { const m = registry(); reg = cleanDockName((m && m.get && m.get(a)) || ''); } catch {} if (reg) return { name: reg, src: 'odinseyes' };
    const c = cache.get(a); if (c && c.name) return { name: c.name, src: c.src || 'xaman' };
    const s = snap[a]; if (s && cleanDockName(s.name || '')) return { name: cleanDockName(s.name), src: String(s.src || 'snapshot').slice(0, 24) };
    return null;
  }
  function list() { const out = new Set(Object.keys(snap)); try { for (const a of docks() || []) out.add(a); } catch {} try { const m = registry(); if (m && m.keys) for (const a of m.keys()) out.add(a); } catch {} return [...out].filter(isAddr); }
  function names() { const out = {}; for (const a of list()) { want(a); const n = nameOf(a); if (n) out[a] = n; } pump(); return { v: 1, at: now(), names: out }; }
  function refresh() { for (const a of list()) want(a); pump(); }
  return { names, nameOf, refresh, stop() { stopped = true; }, info: () => ({ cached: cache.size, queue: queue.length, ...stats }) };
}
