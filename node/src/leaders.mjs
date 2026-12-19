// t2290 parity: live hunt leaderboard on the cluster (DO leaders.mjs shape, /api/leaders).
// Seed = DO table frozen at migration (src/public-api-snapshot.json leaders.rows). Every node adds each finished cluster hunt
// from its OWN deterministic world (same journal -> same rows on every node; no mesh traffic, no ledger writes).
// collected = treasure looted into the hold, unloaded = coins banked at the dock (= the R payout balance), lost = collected - unloaded (>=0).
// One count per sid (lastSessions); file written atomically with a 1 s delay.
// t2300 (display only): + per-sid deltas (bySid) so a node that missed a hunt can take it from its peers (src/leaders-sync.mjs),
//   canonical sha (no wall-clock / names), adopt() with a backup of the old file (leaders.json.bak-*), restoreBackup().
//   File format stays {v:1, src, rows, sids} (+ bySid); t2290/t2293 read the same file and ignore bySid.
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, copyFileSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { createHash } from 'node:crypto';
const isAddr = a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(a || ''));
const sidRe = /^S\d{1,9}$/;
export const BACKUPS_KEPT = 5;
// canonical form: rows sorted by address with only the counted numbers; sids as a sorted set; deltas sorted. No 'at', no names.
export function leadersCanon({ rows = {}, sids = [], bySid = {} } = {}) {
  const r = Object.values(rows).filter(x => x && isAddr(x.address)).map(x => [x.address, +x.unloaded || 0, +x.collected || 0, +x.lost || 0, +x.sessions || 0, x.lastSession || null])
    .sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const s = [...new Set(sids)].sort();
  const d = Object.keys(bySid).filter(k => s.includes(k)).sort().map(k => [k, Object.keys(bySid[k] || {}).sort().map(a => [a, ...(bySid[k][a] || []).slice(0, 3).map(v => +v || 0)])]);
  return JSON.stringify({ r, s, d });
}
export const leadersSha = st => createHash('sha256').update(leadersCanon(st)).digest('hex');
export function createClusterLeaders({ file = null, seed = null, names = () => null, now = () => Date.now(), log = () => {} } = {}) {
  let rows = {}, sids = [], bySid = {};
  for (const r of (seed && seed.rows) || []) if (isAddr(r.address)) rows[r.address] = { address: r.address, name: r.name || null, unloaded: +r.unloaded || 0, collected: +r.collected || 0, lost: +r.lost || 0, sessions: +r.sessions || 0, lastSession: null, at: +r.at || 0 };
  const load = () => { if (!file) return false; try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && j.rows) { rows = j.rows; sids = j.sids || []; bySid = j.bySid && typeof j.bySid === 'object' ? j.bySid : {}; return true; } } catch {} return false; };
  load();
  let timer = null;
  const flush = () => { if (!file) return; try { mkdirSync(dirname(file), { recursive: true }); const t = file + '.tmp'; writeFileSync(t, JSON.stringify({ v: 1, src: 'cluster', rows, sids, bySid })); renameSync(t, file); } catch {} };
  const save = () => { if (!file || timer) return; timer = setTimeout(() => { timer = null; flush(); }, 1000); timer.unref && timer.unref(); };
  const row = a => rows[a] || (rows[a] = { address: a, name: null, unloaded: 0, collected: 0, lost: 0, sessions: 0, lastSession: null, at: 0 });
  const stamp = () => new Date(now()).toISOString().replace(/[-:]/g, '').replace(/\..*$/, '');
  const backups = () => { if (!file) return []; try { const b = basename(file) + '.bak-'; return readdirSync(dirname(file)).filter(f => f.startsWith(b)).sort(); } catch { return []; } };
  function backup(why) {   // copy of the current file before it is replaced; newest BACKUPS_KEPT kept
    if (!file) return null; if (timer) { clearTimeout(timer); timer = null; }
    flush(); if (!existsSync(file)) return null;
    const name = basename(file) + '.bak-' + stamp() + '-' + leadersSha({ rows, sids, bySid }).slice(0, 8);
    try { copyFileSync(file, join(dirname(file), name)); } catch (e) { log('leaders backup failed', e.message); return null; }
    const all = backups(); for (const f of all.slice(0, Math.max(0, all.length - BACKUPS_KEPT))) try { unlinkSync(join(dirname(file), f)); } catch {}
    log('leaders backup', name, why || ''); return name;
  }
  const api = {
    // h = finished hunt-core instance (node world.h); counted once per sid
    recordHunt(sid, h) {
      const key = 'S' + sid; if (!h || !h.result || sids.includes(key)) return false;
      const paid = new Map((h.result.payouts || []).map(p => [p.address, p.balance || 0]));
      const delta = {};
      for (const p of h.room.peers.values()) {
        if (!isAddr(p.address) || !(h.room.seats ? h.room.seats.has(p.address) : true)) continue;
        const r = row(p.address), col = Math.floor(p.looted || 0), un = Math.floor(paid.get(p.address) || 0);
        r.collected += col; r.unloaded += un; r.lost += Math.max(0, col - un); if (r.lastSession !== key) { r.lastSession = key; r.sessions++; }
        delta[p.address] = [col, un, Math.max(0, col - un)];
        const n = names(p.address); if (n) r.name = String(n).slice(0, 24); r.at = now();
      }
      bySid[key] = delta;
      sids.push(key); if (sids.length > 500) sids = sids.slice(-500);
      for (const k of Object.keys(bySid)) if (!sids.includes(k)) delete bySid[k];
      save(); return true;
    },
    // persistent sector: one player's exit counted once (key 'S<bankSid>' of the ticket's own bank session (same form as hunt keys, so leaders sync accepts it)).
    // Same counters as recordHunt: collected = looted into hold, unloaded = paid, lost = collected - unloaded; sessions = entries.
    recordExit(key, res) {
      key = String(key || ''); if (!/^S\d{1,9}$/.test(key) || !res || !isAddr(res.address) || sids.includes(key)) return false;
      const r = row(res.address), col = Math.max(0, Math.floor(res.collected || 0)), un = Math.max(0, Math.floor(res.paid || 0));
      r.collected += col; r.unloaded += un; r.lost += Math.max(0, col - un); if (r.lastSession !== key) { r.lastSession = key; r.sessions++; }
      const n = names(res.address); if (n) r.name = String(n).slice(0, 24); r.at = now();
      bySid[key] = { [res.address]: [col, un, Math.max(0, col - un)] };
      sids.push(key); if (sids.length > 500) sids = sids.slice(-500);
      for (const k of Object.keys(bySid)) if (!sids.includes(k)) delete bySid[k];
      save(); return true;
    },
    top(limit = 20) {
      limit = Math.max(1, Math.min(100, Math.floor(+limit || 20)));
      const all = Object.values(rows).filter(r => r.sessions || r.collected || r.unloaded || r.lost)
        .sort((a, b) => b.unloaded - a.unloaded || b.collected - a.collected || a.lost - b.lost || b.sessions - a.sessions || a.address.localeCompare(b.address));
      return { ok: true, source: 'cluster:hunt-core', total: all.length, sort: 'unloaded',
        rows: all.slice(0, limit).map((r, i) => ({ place: i + 1, address: r.address, name: names(r.address) || r.name, unloaded: r.unloaded, collected: r.collected, lost: r.lost, sessions: r.sessions, at: r.at })) };
    },
    sha: () => leadersSha({ rows, sids, bySid }),
    sids: () => sids.slice(),
    state: () => ({ rows: structuredClone(rows), sids: sids.slice(), bySid: structuredClone(bySid) }),
    // public summary (/api/leaders-state): no wall-clock fields needed to compare nodes
    summary: () => ({ ok: true, v: 1, sha: leadersSha({ rows, sids, bySid }), sids: [...sids].sort((a, b) => +a.slice(1) - +b.slice(1)), deltas: Object.keys(bySid).length, rows: Object.keys(rows).length, backups: backups().length }),
    // replace the whole table (peer majority state). The old file is backed up first.
    adopt(st, why) {
      if (!st || !st.rows || !Array.isArray(st.sids) || !st.sids.every(s => sidRe.test(s))) return false;
      for (const r of Object.values(st.rows)) if (!r || !isAddr(r.address)) return false;
      backup(why || 'adopt');
      rows = structuredClone(st.rows); sids = st.sids.slice(-500); bySid = structuredClone(st.bySid || {});
      flush(); log('leaders adopted', leadersSha({ rows, sids, bySid }).slice(0, 12), why || ''); return true;
    },
    // add hunts I missed from their per-sid deltas (only sids I do not have)
    applyDeltas(deltas, why) {
      const add = Object.keys(deltas || {}).filter(k => sidRe.test(k) && !sids.includes(k)); if (!add.length) return 0;
      backup(why || 'deltas');
      for (const k of add.sort((a, b) => +a.slice(1) - +b.slice(1))) {
        const d = deltas[k] || {};
        for (const [a, v] of Object.entries(d)) { if (!isAddr(a) || !Array.isArray(v)) continue; const r = row(a), [c, u, l] = v.map(x => Math.max(0, Math.floor(+x || 0)));
          r.collected += c; r.unloaded += u; r.lost += l; r.sessions++; if (!r.lastSession || +k.slice(1) > +String(r.lastSession).slice(1)) r.lastSession = k; const n = names(a); if (n) r.name = String(n).slice(0, 24); r.at = now(); }
        bySid[k] = structuredClone(d); sids.push(k);
      }
      flush(); log('leaders deltas applied', add.join(','), why || ''); return add.length;
    },
    backups,
    restoreBackup(name = null) {   // settings leadersSync:'restore' -> newest (or the named) backup becomes leaders.json again
      const all = backups(), f = name ? all.find(x => x === name) : all[all.length - 1]; if (!f) return null;
      try { if (timer) { clearTimeout(timer); timer = null; } copyFileSync(join(dirname(file), f), file); load(); log('leaders restored from', f); return f; } catch (e) { log('leaders restore failed', e.message); return null; }
    },
    flush, _rows: () => rows, _sids: () => sids, _bySid: () => bySid,
  };
  return api;
}
