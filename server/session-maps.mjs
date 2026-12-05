// t1626u: compact per-round sector maps for raven statistics.
// One record is written at hunt end (~15–20 KB). 90-day prune on write.
// Backfill list (no map) is read from analytics + ops-audit; those files are never written.
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

export const RETAIN_MS = 90 * 24 * 60 * 60 * 1000;
export const TYPE_INDEX = Object.freeze({ eye: 0, protocol: 1, raven: 2, unchecked: 3, trusted: 4, blacklist: 5, softflag: 6 });
const isAddr = a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(a || ''));
const r1 = v => Math.round((+v || 0) * 10) / 10;
const typ = t => (TYPE_INDEX[t] != null ? TYPE_INDEX[t] : 3);

function readJson(file, fallback) {
  if (!file || !existsSync(file)) return fallback;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}
function readJsonl(file) {
  if (!file || !existsSync(file)) return [];
  try {
    return readFileSync(file, 'utf8').split('\n').map(l => l.trim()).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

/** Build a compact disk record from the live room (call BEFORE sweepTreasures). */
export function snapshotFromRoom(room, { reason = 'end', now = Date.now(), profileNameOf = null } = {}) {
  if (!room || !room.world || !room.session) return null;
  const w = room.world;
  const nodes = Array.isArray(w.nodes) ? w.nodes : [];
  const byAddr = w.byAddr || {};
  const treasures = [];
  const src = room.treasures && typeof room.treasures.values === 'function' ? [...room.treasures.values()] : [];
  for (const t of src) {
    if (!t || t.local) continue;
    const n = byAddr[t.address] || nodes.find(x => x.address === t.address) || t;
    const coins0 = Math.max(0, Math.floor(+((t.coins0 != null ? t.coins0 : t.coins) || 0)));
    if (!coins0 && !t.by) continue;
    treasures.push({
      a: String(t.address || n.address || ''),
      x: r1(n.x), y: r1(n.y), z: r1(n.z),
      c: coins0,
      g: Math.max(0, Math.floor(+(t.guards0 != null ? t.guards0 : t.guards) || 0)),
      by: isAddr(t.by) ? t.by : null,
      lost: !!t.lost,
      src: t.jackpot ? 'jackpot' : t.fromBank ? 'bank' : t.fromTickets ? 'ticket' : 'map',
    });
  }
  const docks = [];
  for (const n of nodes) {
    if (!n || (n.type !== 'raven' && n.type !== 'eye')) continue;
    docks.push({ a: n.address, x: r1(n.x), y: r1(n.y), z: r1(n.z), eye: n.type === 'eye' });
  }
  const stars = nodes.map(n => [r1(n.x), r1(n.y), typ(n.type)]);
  const stats = room.hunterStats instanceof Map ? room.hunterStats : new Map();
  const players = [];
  const seen = new Set();
  const addP = (addr, extra = {}) => {
    if (!isAddr(addr) || seen.has(addr)) return;
    seen.add(addr);
    const st = stats.get(addr) || {};
    const name = (extra.n || st.n || (profileNameOf && profileNameOf(addr)) || '').toString().slice(0, 24);
    players.push({
      a: addr,
      n: name,
      dock: extra.dock || st.dock || (byAddr[addr] && byAddr[addr].type === 'raven' ? addr : null),
      collected: Math.max(0, Math.floor(+(extra.collected != null ? extra.collected : st.collected) || 0)),
      unloaded: Math.max(0, Math.floor(+(extra.unloaded != null ? extra.unloaded : st.unloaded) || 0)),
      lost: Math.max(0, Math.floor(+(extra.lost != null ? extra.lost : st.lost) || 0)),
    });
  };
  for (const a of stats.keys()) addP(a);
  if (room.paid && typeof room.paid.keys === 'function') for (const a of room.paid.keys()) addP(a);
  if (room.peers && typeof room.peers.values === 'function') {
    for (const p of room.peers.values()) {
      if (p && p.role === 'hunter' && p.address) addP(p.address, { n: p.nick || p.name, collected: p.looted, unloaded: p.unloaded, lost: p.lost });
    }
  }
  for (const t of treasures) if (t.by) addP(t.by);

  if (!players.length && !treasures.length) return null;

  const huntAt = room.huntStartedAt || 0;
  return {
    v: 1,
    session: String(room.session),
    seed: room.seed != null ? String(room.seed) : null,
    ledger: room.ledger != null ? room.ledger : null,
    mapId: (w.roomMap && w.roomMap.mapId) || null,
    worldSig: (w.roomMap && w.roomMap.worldSig) || null,
    L: w.L || 48000,
    startedAt: huntAt || now,
    huntAt: huntAt || null,
    endedAt: now,
    endReason: reason || null,
    players,
    docks,
    treasures,
    stars,
  };
}

function statusFor(t, address) {
  if (t.by === address && t.lost) return 'bank';
  if (t.by === address) return 'collected';
  return 'left';
}

function playerView(rec, address) {
  if (!rec || !isAddr(address)) return null;
  const pl = (rec.players || []).find(p => p.a === address);
  if (!pl) return null;
  const treasures = (rec.treasures || []).map(t => ({
    x: t.x, y: t.y, c: t.c, s: statusFor(t, address),
  }));
  const docks = (rec.docks || []).map(d => ({
    x: d.x, y: d.y, home: !!(pl.dock && d.a === pl.dock), eye: !!d.eye,
  }));
  let left = 0;
  for (const t of rec.treasures || []) if (statusFor(t, address) === 'left') left += t.c || 0;
  return {
    ok: true,
    hasMap: true,
    session: rec.session,
    seed: rec.seed,
    startedAt: rec.startedAt,
    endedAt: rec.endedAt,
    endReason: rec.endReason,
    L: rec.L || 48000,
    summary: {
      collected: pl.collected || 0,
      unloaded: pl.unloaded || 0,
      lost: pl.lost || 0,
      left,
      treasures: treasures.length,
    },
    docks,
    treasures,
    stars: rec.stars || [],
  };
}

function listRowFromMap(rec, address) {
  const pl = (rec.players || []).find(p => p.a === address);
  if (!pl) return null;
  return {
    session: rec.session,
    at: rec.huntAt || rec.startedAt || rec.endedAt,
    endedAt: rec.endedAt || null,
    collected: pl.collected || 0,
    unloaded: pl.unloaded || 0,
    lost: pl.lost || 0,
    hasMap: true,
  };
}

function lootIndex(opsRows) {
  const m = new Map(); // session + '\n' + addr -> {collected,unloaded,lost,at}
  for (const o of opsRows) {
    if (o.action !== 'loot') continue;
    const kind = o.kind;
    if (kind !== 'collected' && kind !== 'unloaded' && kind !== 'lost') continue;
    const addr = o.address, sess = o.session;
    if (!isAddr(addr) || !sess) continue;
    const k = sess + '\n' + addr;
    const r = m.get(k) || { collected: 0, unloaded: 0, lost: 0, at: 0 };
    r[kind] += Math.max(0, Math.floor(+o.coins || 0));
    const ts = o.ts ? Date.parse(o.ts) : 0;
    if (ts) r.at = r.at ? Math.min(r.at, ts) : ts;
    m.set(k, r);
  }
  return m;
}

function backfillFor(address, analytics, lootMap) {
  if (!isAddr(address)) return [];
  const out = [];
  const seen = new Set();
  const rounds = (analytics && Array.isArray(analytics.rounds)) ? analytics.rounds : [];
  for (const r of rounds) {
    const sess = r && r.session;
    if (!sess) continue;
    const hunters = Array.isArray(r.hunters) ? r.hunters : [];
    if (!hunters.includes(address)) continue;
    // skip idle shells with no hunt and no tickets
    if (!r.phases?.hunt && !(r.tickets) && !((r.loot || {}).collected || (r.loot || {}).unloaded || (r.loot || {}).lost)) continue;
    const L = lootMap.get(sess + '\n' + address);
    const solo = hunters.length === 1;
    const loot = r.loot || {};
    const row = {
      session: sess,
      at: r.phases?.hunt || r.startedAt || (L && L.at) || 0,
      endedAt: r.endedAt || null,
      collected: L ? L.collected : (solo ? (loot.collected || 0) : 0),
      unloaded: L ? L.unloaded : (solo ? (loot.unloaded || 0) : 0),
      lost: L ? L.lost : (solo ? (loot.lost || 0) : 0),
      hasMap: false,
    };
    out.push(row);
    seen.add(sess);
  }
  for (const [k, L] of lootMap) {
    const i = k.indexOf('\n');
    const sess = k.slice(0, i), addr = k.slice(i + 1);
    if (addr !== address || seen.has(sess)) continue;
    out.push({ session: sess, at: L.at || 0, endedAt: null, collected: L.collected, unloaded: L.unloaded, lost: L.lost, hasMap: false });
  }
  return out;
}

export function createSessionMaps({ file = null, analyticsFile = null, opsFile = null, now = () => Date.now(), log = () => {} } = {}) {
  let maps = new Map(); // session -> rec
  if (file) {
    const raw = readJson(file, null);
    if (raw && raw.v === 1 && raw.maps && typeof raw.maps === 'object') {
      for (const [s, rec] of Object.entries(raw.maps)) if (rec && rec.session) maps.set(s, rec);
    }
  }
  let analyticsCache = { at: 0, mtime: -1, data: null };
  let opsCache = { at: 0, mtime: -1, data: new Map() };

  function analytics() {
    if (!analyticsFile) return analyticsCache.data;
    let mtime = 0;
    try { mtime = statSync(analyticsFile).mtimeMs; } catch { return analyticsCache.data; }
    if (analyticsCache.data && analyticsCache.mtime === mtime) return analyticsCache.data;
    analyticsCache = { at: now(), mtime, data: readJson(analyticsFile, null) };
    return analyticsCache.data;
  }
  function lootMap() {
    if (!opsFile) return opsCache.data;
    let mtime = 0;
    try { mtime = statSync(opsFile).mtimeMs; } catch { return opsCache.data; }
    if (opsCache.data && opsCache.mtime === mtime) return opsCache.data;
    opsCache = { at: now(), mtime, data: lootIndex(readJsonl(opsFile)) };
    return opsCache.data;
  }

  function prune(t = now()) {
    const cut = t - RETAIN_MS;
    let n = 0;
    for (const [s, rec] of maps) {
      const at = rec.endedAt || rec.startedAt || 0;
      if (at && at < cut) { maps.delete(s); n++; }
    }
    return n;
  }
  function flush() {
    if (!file) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      writeFileSync(tmp, JSON.stringify({ v: 1, maps: Object.fromEntries(maps) }));
      renameSync(tmp, file);
    } catch (e) { log('[sessmap] save ' + (e && e.message)); }
  }

  function record(rec) {
    if (!rec || !rec.session) return false;
    prune();
    maps.set(String(rec.session), rec);
    flush();
    return true;
  }

  function listFor(address) {
    if (!isAddr(address)) return [];
    const bySess = new Map();
    for (const row of backfillFor(address, analytics(), lootMap())) bySess.set(row.session, row);
    for (const rec of maps.values()) {
      const row = listRowFromMap(rec, address);
      if (row) bySess.set(row.session, row);
    }
    return [...bySess.values()].sort((a, b) => (b.at || 0) - (a.at || 0) || String(b.session).localeCompare(String(a.session)));
  }

  function mapFor(address, session) {
    if (!isAddr(address) || !session) return { ok: false, error: 'not-found' };
    const rec = maps.get(String(session));
    if (rec) {
      const view = playerView(rec, address);
      if (!view) return { ok: false, error: 'forbidden' };
      return view;
    }
    const rows = listFor(address);
    if (rows.some(r => r.session === session)) return { ok: true, hasMap: false, session: String(session) };
    return { ok: false, error: 'not-found' };
  }

  return {
    record,
    snapshotFromRoom: (room, opts) => snapshotFromRoom(room, opts),
    listFor,
    mapFor,
    prune,
    flush,
    size: () => maps.size,
    _maps: () => maps,
  };
}
