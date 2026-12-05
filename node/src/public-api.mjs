// t2120 (PLAN §19.10, stage 1): player-facing public read API on the node's own port (https://<node>:<port>/api/*).
// Read-only. No keys, no signing, no player data. Data = public snapshot taken from the DO server's public endpoints
// (public-api-snapshot.json) + a maintenance state: until the hunt runs on the cluster the game shows its EN/RU
// maintenance page (mode 'maintenance', gameOpen false). Player endpoints (profiles, names, chat, entry) answer
// 401 auth-required like the DO server does for a visitor without a session; they arrive in later stages.
import { readFileSync } from 'node:fs';
const SNAP = JSON.parse(readFileSync(new URL('./public-api-snapshot.json', import.meta.url), 'utf8'));
export const API_STAGE = 'stage4';
export const DEFAULT_MAINTENANCE = Object.freeze({ mode: 'maintenance', gameOpen: false, newHunts: false, salesPaused: true, reason: 'migration' });
const AUTH = new Set(['/api/player-language', '/api/player-faq', '/api/player-profile', '/api/player-dock', '/api/comms/game-token', '/api/comms/me',
  '/api/comms/profile', '/api/comms/info', '/api/comms/avatar', '/api/comms', '/api/raven-sessions', '/api/raven-session-map']);
const SINK = new Set(['/api/csp-report', '/api/game-telemetry']);   // accepted and dropped (no storage on the node)
export function maintenanceState(web) {
  const m = web && web.maintenance && typeof web.maintenance === 'object' ? web.maintenance : null;
  const s = { ...DEFAULT_MAINTENANCE, ...(m || {}) };
  if (typeof s.mode !== 'string') s.mode = 'maintenance';
  s.gameOpen = s.gameOpen === true; s.newHunts = s.newHunts === true; s.salesPaused = s.salesPaused !== false;
  return { mode: s.mode, gameOpen: s.gameOpen, newHunts: s.newHunts, salesPaused: s.salesPaused, reason: String(s.reason || ''), since: s.since || SINCE };
}
const SINCE = new Date().toISOString();
const hits = Object.create(null);
export function apiStats() { return { stage: API_STAGE, snapshotAt: SNAP.at, hits: { ...hits } }; }
// returns true when the request was answered. headers content-type / cache-control are already set by the caller (CORS too).
const safe = f => { try { return f(); } catch { return null; } };
export function handlePublicApi(q, s, opts = {}) {
  const { web } = opts;
  const u = new URL(q.url || '/', 'https://node.invalid'), p = u.pathname.replace(/\/+$/, '') || '/';
  if (!p.startsWith('/api/') && p !== '/api') return false;
  hits[p] = (hits[p] || 0) + 1;
  const send = (code, obj) => { s.writeHead(code); return s.end(q.method === 'HEAD' ? undefined : JSON.stringify(obj)), true; };
  if (SINK.has(p)) { if (q.method === 'POST') { q.resume(); s.writeHead(204); s.end(); return true; } return send(405, { error: 'method' }); }
  if (q.method !== 'GET' && q.method !== 'HEAD') { q.resume(); return send(503, { error: 'maintenance', stage: API_STAGE }); }
  const mt = maintenanceState(web);
  // t2283 (draft): raven lifetime stats from the ledger (read-only account_tx), same shape as DO /api/raven-stats
  if (p === '/api/raven-stats' && typeof opts.ravenStats === 'function') {
    const addr = String(u.searchParams.get('address') || '').trim();
    Promise.resolve().then(() => opts.ravenStats(addr)).catch(() => ({ ok: false, address: addr, error: 'ledger-unavailable' }))
      .then(v => { try { send(v && v.error === 'bad-address' ? 400 : 200, v); } catch {} });
    return true;
  }
  switch (p) {
    case '/api/maintenance': return send(200, mt);
    case '/api/version': return send(200, SNAP.version);
    case '/api/leaders': return send(200, opts.leaders ? safe(() => opts.leaders.top(u.searchParams.get('limit') || 20)) || SNAP.leaders : SNAP.leaders);   // t2290: live cluster table (seeded from DO)
    case '/api/dock-names': return send(200, SNAP.dockNames);
    case '/api/licenses': return send(200, SNAP.licenses);
    case '/api/tickets': return send(200, { ...SNAP.tickets, live: false, liveWanted: false });
    case '/api/bank': return send(200, SNAP.bank);
    case '/api/hunt-room': { const h = typeof opts.hunt === 'function' ? safe(opts.hunt) : null;   // t2124 stage 4: live view of the cluster session runner (ledger, read-only)
      const base = { ...SNAP.huntRoom, online: 0, hunters: 0, spectators: 0, phase: 'idle', maintenance: { mode: mt.mode, newHunts: mt.newHunts }, salesPaused: mt.salesPaused };
      if (!h) return send(200, base);
      const cap = h.cap || base.seatLimit, seats = h.seats || 0;
      return send(200, { ...base, phase: h.phase, session: h.sid ? 'S' + h.sid : null, seatLimit: cap, capacity: { seatLimit: cap, paidSeats: seats, available: Math.max(0, cap - seats), full: seats >= cap, kind: 'ticket' },
        leftMs: h.leftMs || 0, hunters: h.hunters || 0, serverTime: Date.now(), ...(h.huntPhase === 'extract' ? { phase: 'extract' } : {}), cluster: h }); }
    case '/api/shevr/status': return send(200, { ok: true, stage: API_STAGE, maintenance: mt.mode });
  }
  if (AUTH.has(p) || p.startsWith('/api/comms/')) return send(401, { error: 'auth-required' });
  return send(501, { error: 'not-on-cluster-yet', path: p, stage: API_STAGE });
}
