// t2300 (display only): per-hunt sector maps for /api/raven-sessions and /api/raven-session-map on the cluster nodes.
// Port of DO session-maps.mjs (same record + same player views). The record is built from the node's OWN finished hunt-core world
// (same journal -> same record on every node), never from the network, and nothing here feeds back into the hunt or the state hash.
// Times: from the sales-close ledger's close_time (same on every node) + hunt ticks; wall clock only when that ledger read fails (tApprox).
// DO-only parts not ported: backfill rows from DO analytics/ops-audit files (those files are DO server state), treasure 'lost' flag
// (hunt-core keeps no per-treasure loss; 'collected' is used), analytics-only 403 (no analytics admins on the cluster).
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
// t2300b: session keys = cluster 'S<sid>' or migrated DO room keys 'rnd:<16 hex>#<n>' (src/session-maps-seed.json, DO data/session-maps.json 30.11)
export const SESSION_RE = /^(S\d{1,9}|rnd:[0-9a-f]{16}#\d{1,6})$/;
export const RETAIN_MS = 90 * 24 * 60 * 60 * 1000;
export const TYPE_INDEX = Object.freeze({ eye: 0, protocol: 1, raven: 2, unchecked: 3, trusted: 4, blacklist: 5, softflag: 6 });
const isAddr = a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(a || ''));
const r1 = v => Math.round((+v || 0) * 10) / 10;
const typ = t => (TYPE_INDEX[t] != null ? TYPE_INDEX[t] : 3);
const TIME_KEYS = new Set(['startedAt', 'huntAt', 'endedAt', 'tApprox']);
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
// sha over the record without the time fields (names come from the replicated player store and may lag by a few seconds: excluded too)
export const recordSha = rec => createHash('sha256').update(canon({ ...Object.fromEntries(Object.entries(rec || {}).filter(([k]) => !TIME_KEYS.has(k))), players: (rec && rec.players || []).map(p => ({ ...p, n: '' })) })).digest('hex');
// rec from a finished hunt-core instance h (world.h). sid = cluster sid (number); tickMs = hunt-core TICK_MS.
export function recordFromHunt(sid, h, { tickMs = 50, closeLedger = null, profileNameOf = null } = {}) {
  const room = h && h.room; if (!room || !room.world || !h.result) return null;
  const w = room.world, nodes = Array.isArray(w.nodes) ? w.nodes : [], byAddr = w.byAddr || {};
  const treasures = [];
  for (const t of room.treasures.values()) {
    if (!t || t.local) continue;
    const n = byAddr[t.address] || t, coins0 = Math.max(0, Math.floor(+((t.coins0 != null ? t.coins0 : t.coins) || 0)));
    if (!coins0 && !t.by) continue;
    treasures.push({ a: String(t.address || ''), x: r1(n.x), y: r1(n.y), z: r1(n.z), c: coins0, g: Math.max(0, Math.floor(+(t.guards0 != null ? t.guards0 : t.guards) || 0)),
      by: isAddr(t.by) ? t.by : null, lost: false, src: t.jackpot ? 'jackpot' : t.fromBank ? 'bank' : t.fromTickets ? 'ticket' : 'map' });
  }
  treasures.sort((a, b) => a.a < b.a ? -1 : a.a > b.a ? 1 : 0);
  const docks = [];
  for (const n of nodes) if (n && (n.type === 'raven' || n.type === 'eye')) docks.push({ a: n.address, x: r1(n.x), y: r1(n.y), z: r1(n.z), eye: n.type === 'eye' });
  const stars = nodes.map(n => [r1(n.x), r1(n.y), typ(n.type)]);
  const paid = new Map((h.result.payouts || []).map(p => [p.address, Math.floor(p.balance || 0)]));
  const players = [];
  // t2560 bug3: a hunter who ended his session early (dock exit / leave) is no longer in room.peers but is paid from room.owed
  //   (and parked with his looted count) -> his row was missing from /api/raven-sessions. Same deterministic hunt-core state on every node.
  const rows = new Map();
  for (const p of room.peers.values()) if (p && isAddr(p.address)) rows.set(p.address, { address: p.address, looted: p.looted || 0 });
  for (const [a, pk] of (room.parked instanceof Map ? room.parked : new Map())) if (isAddr(a) && !rows.has(a)) rows.set(a, { address: a, looted: (pk && pk.looted) || 0 });
  for (const a of (room.owed instanceof Map ? room.owed.keys() : [])) if (isAddr(a) && !rows.has(a)) rows.set(a, { address: a, looted: 0 });
  for (const p of rows.values()) {
    if (!p || !isAddr(p.address) || (room.seats && !room.seats.has(p.address))) continue;
    const un = paid.get(p.address) || 0, col = Math.max(Math.floor(p.looted || 0), un);
    players.push({ a: p.address, n: String((profileNameOf && profileNameOf(p.address)) || '').slice(0, 24), dock: byAddr[p.address] && (byAddr[p.address].type === 'raven' || byAddr[p.address].type === 'eye') ? p.address : null,
      collected: col, unloaded: un, lost: Math.max(0, col - un) });
  }
  players.sort((a, b) => a.a < b.a ? -1 : a.a > b.a ? 1 : 0);
  if (!players.length && !treasures.length) return null;
  const huntTicks = Math.max(0, (room.result.endTick || room.tick || 0) - (h.startTick || 0));
  return { v: 1, session: 'S' + sid, seed: room.seed != null ? String(room.seed) : null, ledger: closeLedger, mapId: (w.roomMap && w.roomMap.mapId) || null,
    worldSig: (w.roomMap && w.roomMap.worldSig) || null, L: w.L || 48000, startedAt: null, huntAt: null, endedAt: null, huntMs: huntTicks * tickMs,
    endReason: room.result.reason || room.endReason || null, players, docks, treasures, stars };
}
// fill the time fields: closeMs = close_time of the sales-close ledger (ms) or null -> wall clock (tApprox)
export function stampTimes(rec, closeMs, wallNow) {
  if (!rec) return rec;
  if (Number.isFinite(closeMs) && closeMs > 0) { rec.huntAt = closeMs; rec.startedAt = closeMs; rec.endedAt = closeMs + (rec.huntMs || 0); delete rec.tApprox; }
  else { rec.endedAt = wallNow; rec.huntAt = wallNow - (rec.huntMs || 0); rec.startedAt = rec.huntAt; rec.tApprox = true; }
  return rec;
}
function statusFor(t, address) { if (t.by === address && t.lost) return 'bank'; if (t.by === address) return 'collected'; return 'left'; }
function playerView(rec, address) {
  if (!rec || !isAddr(address)) return null;
  const pl = (rec.players || []).find(p => p.a === address); if (!pl) return null;
  const treasures = (rec.treasures || []).map(t => ({ x: t.x, y: t.y, c: t.c, s: statusFor(t, address) }));
  const docks = (rec.docks || []).map(d => ({ x: d.x, y: d.y, home: !!(pl.dock && d.a === pl.dock), eye: !!d.eye }));
  let left = 0; for (const t of rec.treasures || []) if (statusFor(t, address) === 'left') left += t.c || 0;
  return { ok: true, hasMap: true, session: rec.session, seed: rec.seed, startedAt: rec.startedAt, endedAt: rec.endedAt, endReason: rec.endReason, L: rec.L || 48000,
    summary: { collected: pl.collected || 0, unloaded: pl.unloaded || 0, lost: pl.lost || 0, left, treasures: treasures.length }, docks, treasures, stars: rec.stars || [] };
}
function listRowFromMap(rec, address) {
  const pl = (rec.players || []).find(p => p.a === address); if (!pl) return null;
  return { session: rec.session, at: rec.huntAt || rec.startedAt || rec.endedAt, endedAt: rec.endedAt || null, collected: pl.collected || 0, unloaded: pl.unloaded || 0, lost: pl.lost || 0, hasMap: true };
}
export function createSessionMaps({ file = null, seed = null, now = () => Date.now(), log = () => {} } = {}) {
  const maps = new Map();
  const take = raw => { if (raw && raw.v === 1 && raw.maps && typeof raw.maps === 'object') for (const [s, rec] of Object.entries(raw.maps)) if (rec && rec.session === s) maps.set(s, rec); };
  if (seed) take(seed);   // t2300b: migration seed = the 8 DO maps (same on every node; a node's own file wins per key)
  if (file && existsSync(file)) { try { take(JSON.parse(readFileSync(file, 'utf8'))); } catch (e) { log('[sessmap] load ' + e.message); } }
  function prune(t = now()) { const cut = t - RETAIN_MS; let n = 0; for (const [s, rec] of maps) { const at = rec.endedAt || rec.startedAt || 0; if (at && at < cut) { maps.delete(s); n++; } } return n; }
  function flush() { if (!file) return; try { mkdirSync(dirname(file), { recursive: true }); const tmp = file + '.tmp'; writeFileSync(tmp, JSON.stringify({ v: 1, maps: Object.fromEntries(maps) })); renameSync(tmp, file); } catch (e) { log('[sessmap] save ' + (e && e.message)); } }
  const validRec = rec => !!(rec && rec.v === 1 && typeof rec.session === 'string' && SESSION_RE.test(rec.session) && Array.isArray(rec.players) && rec.players.every(p => p && isAddr(p.a)) && Array.isArray(rec.treasures) && Array.isArray(rec.stars));
  function record(rec) { if (!validRec(rec)) return false; prune(); maps.set(rec.session, rec); flush(); return true; }
  function listFor(address) {
    if (!isAddr(address)) return [];
    const rows = []; for (const rec of maps.values()) { const row = listRowFromMap(rec, address); if (row) rows.push(row); }
    return rows.sort((a, b) => (b.at || 0) - (a.at || 0) || String(b.session).localeCompare(String(a.session)));
  }
  function mapFor(address, session) {
    if (!isAddr(address) || !session) return { ok: false, error: 'not-found' };
    const rec = maps.get(String(session));
    if (rec) { const view = playerView(rec, address); return view || { ok: false, error: 'forbidden' }; }
    return { ok: false, error: 'not-found' };
  }
  return { record, listFor, mapFor, prune, flush, has: s => maps.has(s), get: s => maps.get(s) || null,
    summary: () => Object.fromEntries([...maps.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([s, r]) => [s, recordSha(r)])), validRec, size: () => maps.size, _maps: () => maps };
}
