// t1521u: dock display names (display only — never renames a profile).
// Priority per raven dock: captain dock → "MAG"; 1) game profile nickname; 2) public registry/explorer name
// (Odin's Eyes starmap name, then Xaman public account-meta: xrplexplorer.com (Bithomp) username, xumm.app alias, xrpl name);
// 3) nothing (client shows the short wallet). Explorer lookups: cached on disk, refreshed rarely, one request at a time,
// timeouts, silent fallback. No keys, read-only public GETs.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const DN_MAX = 24;
export const CAPTAIN_DOCK = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
export const CAPTAIN_LABEL = 'MAG';
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
export function cleanDockName(s) {
  if (typeof s !== 'string') return '';
  return s.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>&"'`\\]/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, DN_MAX).trim();
}
const SRC_ORDER = ['xrplexplorer.com', 'bithomp.com', 'xumm.app', 'xrpl'];
export function pickXaman(meta) {   // pure: best public name from Xaman account-meta
  if (!meta || typeof meta !== 'object') return null;
  const x = meta.xummProfile || {};
  const own = cleanDockName(x.accountAlias || '');
  if (own) return { name: own, src: 'xaman' };
  const list = Array.isArray(meta.thirdPartyProfiles) ? meta.thirdPartyProfiles : [];
  for (const s of SRC_ORDER) for (const p of list) {
    if (!p || p.source !== s) continue;
    const n = cleanDockName(p.accountAlias == null ? '' : String(p.accountAlias));
    if (n && n.toLowerCase() !== 'null') return { name: n, src: s };
  }
  return null;
}

export function createDockNames({ file = null, starmap = null, profileNameOf = () => null, fetchImpl = globalThis.fetch,
  ttlMs = 24 * 3600e3, failTtlMs = 6 * 3600e3, gapMs = 1500, timeoutMs = 8000, ravenListMs = 10 * 60e3,
  hideExplorer = [], now = Date.now, log = () => {} } = {}) {
  const hide = new Set(hideExplorer);
  const cache = new Map();   // addr → { name, src, at, ok }
  let ravens = new Map();    // addr → registry (starmap) name
  let ravensAt = 0, ravensBusy = null, queue = [], running = false, saveT = null, stopped = false;
  if (file) { try { const o = JSON.parse(readFileSync(file, 'utf8')); for (const [a, v] of Object.entries(o.cache || {})) if (isAddr(a) && v) cache.set(a, { name: cleanDockName(v.name || ''), src: String(v.src || '').slice(0, 24), at: +v.at || 0, ok: !!v.ok }); } catch (_) {} }
  function save() {
    if (!file || saveT) return;
    saveT = setTimeout(() => { saveT = null; try { mkdirSync(dirname(file), { recursive: true }); const tmp = file + '.tmp'; writeFileSync(tmp, JSON.stringify({ v: 1, cache: Object.fromEntries(cache) })); renameSync(tmp, file); } catch (e) { log('[dock-names] save: ' + String(e.message).slice(0, 80)); } }, 2000);
    if (saveT.unref) saveT.unref();
  }
  async function lookup(a) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetchImpl('https://xumm.app/api/v1/platform/account-meta/' + a, { signal: ctrl.signal, headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error('http ' + r.status);
      const txt = await r.text(); if (txt.length > 64000) throw new Error('too big');
      const p = pickXaman(JSON.parse(txt));
      cache.set(a, { name: p ? p.name : '', src: p ? p.src : '', at: now(), ok: true });
    } catch (e) {
      const old = cache.get(a);
      cache.set(a, { name: old ? old.name : '', src: old ? old.src : '', at: now() - ttlMs + failTtlMs, ok: false });
    } finally { clearTimeout(t); save(); }
  }
  async function pump() {
    if (running || stopped) return; running = true;
    try { while (queue.length && !stopped) { const a = queue.shift(); await lookup(a); if (queue.length) await new Promise(r => { const t = setTimeout(r, gapMs); if (t.unref) t.unref(); }); } }
    finally { running = false; }
  }
  function want(a) {
    if (!isAddr(a) || queue.includes(a)) return;
    const c = cache.get(a); if (c && now() - c.at < ttlMs) return;
    if (queue.length < 500) queue.push(a);
  }
  async function refreshRavens() {
    if (!starmap) return;
    if (ravensBusy) return ravensBusy;
    ravensBusy = (async () => {
      try {
        const sm = await starmap('funding');
        const m = new Map();
        for (const n of (sm && sm.nodes) || []) if (n && n.type === 'raven' && isAddr(n.address)) m.set(n.address, cleanDockName(n.name || ''));
        if (m.size) { ravens = m; ravensAt = now(); for (const a of m.keys()) want(a); pump(); }
      } catch (e) { log('[dock-names] ravens: ' + String(e.message).slice(0, 80)); }
      finally { ravensBusy = null; }
    })();
    return ravensBusy;
  }
  function nameOf(a) {
    if (a === CAPTAIN_DOCK) return { name: CAPTAIN_LABEL, src: 'captain' };
    let nick = ''; try { nick = cleanDockName(profileNameOf(a) || ''); } catch (_) {}
    if (nick) return { name: nick, src: 'nick' };
    if (hide.has(a)) return null;
    const reg = ravens.get(a); if (reg) return { name: reg, src: 'odinseyes' };
    const c = cache.get(a); if (c && c.name) return { name: c.name, src: c.src || 'explorer' };
    return null;
  }
  function names(extra = []) {   // public snapshot: only raven docks (+ given addresses, e.g. joined raven players)
    if (now() - ravensAt > ravenListMs) refreshRavens();
    const out = {};
    for (const a of new Set([...ravens.keys(), ...extra.filter(isAddr)])) { want(a); const n = nameOf(a); if (n) out[a] = n; }
    pump();
    return { v: 1, at: now(), names: out };
  }
  function seen(a) { want(a); pump(); }   // a raven player joined: look it up soon
  function stop() { stopped = true; }
  return { names, nameOf, seen, refreshRavens, stop, _cache: cache, _ravens: () => ravens };
}
