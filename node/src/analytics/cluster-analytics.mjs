// t2835 item 6 (captain 00:47): staff analytics on the cluster nodes = DO analytics/ (server-analytics, analytics-http, release-history, review-acks,
// suspect-review, wallet-events) + the two cluster adapters below: clusterProbe (hunt room/summary -> analytics sample) and a wallet query built from
// this node's own wallet-events.jsonl (kills/deaths/docks/combat from the hunt log). Read-only toward the ledger; staff-auth only (analytics-http:
// verified bearer -> req._shAuth, live session in AuthSessions, exact two-wallet allowlist). Never part of hunt-core or the state hash.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createServerAnalytics } from './server-analytics.mjs';
import { createAnalyticsRoutes } from './analytics-http.mjs';
import { createReviewAcks } from './review-acks.mjs';
import { createSuspectReviews } from './suspect-review.mjs';
import { createWalletEvents, isAddr, rotatedPaths } from './wallet-events.mjs';

const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
// summary() = session manager summary (phase idle|lobby|hunt|closed), room() = the running core room or null
export function clusterProbe(summary, room) {
  return () => {
    let s = null, rm = null; try { s = summary ? summary() : null; } catch {} try { rm = room ? room() : null; } catch {}
    if (!s && !rm) return null;
    let hunters = 0, spectators = 0;
    if (rm && rm.peers) for (const p of rm.peers.values()) { if (p && !p.sessionDead && p.role !== 'spectator') hunters++; else spectators++; }
    const ph = rm && (rm.phase === 'hunt' || rm.phase === 'extract' || rm.phase === 'end') ? rm.phase : s ? (s.phase === 'closed' ? 'end' : s.phase) : null;
    return { phase: ph, session: s && s.sid ? 'S' + s.sid : null, online: rm && rm.peers ? rm.peers.size : 0, hunters, spectators,
      paid: s ? num(s.seats) : null, seatLimit: s ? num(s.cap) : null, bank: s ? { value: num(s.bankXah), unit: 'XAH', source: 'hook' } : null,
      guards: null, bullets: null, risks: [] };
  };
}
// "hunt-log n20 S119 death a=r... by=r... kind=pvp cargo=3" -> wallet event (kill for the killer, death for the victim)
export function huntLogToEvents(args) {
  const a = Array.isArray(args) ? args.map(String) : String(args || '').split(' ');
  const i = a.indexOf('hunt-log'); if (i < 0) return [];
  const sid = a[i + 2], kind = a[i + 3], f = {};
  for (const w of a.slice(i + 4).join(' ').split(/\s+/)) { const m = /^([a-zA-Z]+)=(.*)$/.exec(w); if (m) f[m[1]] = m[2]; }
  if (kind !== 'death' || !isAddr(f.a)) return [];
  const killer = isAddr(f.by) ? f.by : null, kt = killer ? 'player' : (f.kind === 'roamer' ? 'roamer' : 'guard');
  const out = [['death', { address: f.a, session: sid, killer, killerType: kt, cargo: Number(f.cargo) || 0 }]];
  if (killer) out.push(['kill', { address: killer, session: sid, target: f.a, targetType: 'player' }]);
  return out;
}
export function createWalletQuery({ file, nameOf = null, now = () => Date.now(), maxRows = 50_000 } = {}) {
  function load() {
    const rows = [];
    for (const p of rotatedPaths(file, 2).reverse()) { if (!existsSync(p)) continue;
      for (const l of readFileSync(p, 'utf8').split('\n')) { if (!l) continue; try { const r = JSON.parse(l); if (r && isAddr(r.address)) rows.push(r); } catch {} } }
    return rows.slice(-maxRows);
  }
  const blank = a => ({ address: a, short: a.slice(0, 6) + '…' + a.slice(-4), name: null, sessions: 0, collected: 0, unloaded: 0, lost: 0, tickets: 0, ticketDrops: 0, payouts: 0, payoutDrops: 0,
    refunds: 0, refundDrops: 0, kills: 0, deaths: 0, lastAt: 0, ship: null });
  return (section, q = {}) => {
    const t = now(), base = { ok: true, generatedAt: t, readOnly: true, section, label: 'cluster' }, rows = load(), map = new Map(), sess = new Map();
    for (const r of rows) { const w = map.get(r.address) || blank(r.address); map.set(r.address, w);
      if (r.action === 'kill') w.kills++; else if (r.action === 'death') { w.deaths++; w.lost += Number(r.cargo) || 0; }
      if (r.session) { const k = r.address; (sess.get(k) || sess.set(k, new Set()).get(k)).add(r.session); }
      w.lastAt = Math.max(w.lastAt, Number(r.t) || 0); }
    for (const [a, s] of sess) map.get(a).sessions = s.size;
    if (typeof nameOf === 'function') for (const w of map.values()) { try { w.name = nameOf(w.address) || null; } catch {} }
    const limit = Math.max(1, Math.min(200, Math.floor(Number(q.limit) || 50))), offset = Math.max(0, Math.min(100000, Math.floor(Number(q.offset) || 0)));
    if (section === 'accuracy') return { ...base, accuracy: { sessions: 0, touch: { shots: 0, hits: 0, acc: null }, mouse: { shots: 0, hits: 0, acc: null }, unknown: { shots: 0, hits: 0, acc: null } } };
    if (section === 'wallets') { const needle = String(q.q || '').slice(0, 48).toLowerCase();
      let list = [...map.values()]; if (needle) list = list.filter(w => w.address.toLowerCase().includes(needle) || String(w.name || '').toLowerCase().includes(needle));
      const sort = ['lastAt', 'kills', 'deaths', 'sessions', 'lost', 'name'].includes(q.sort) ? q.sort : 'lastAt';
      list.sort((x, y) => sort === 'name' ? String(x.name || '').localeCompare(String(y.name || '')) || x.address.localeCompare(y.address) : (y[sort] || 0) - (x[sort] || 0) || x.address.localeCompare(y.address));
      return { ...base, total: list.length, offset, limit, sort, q: needle, wallets: list.slice(offset, offset + limit) }; }
    if (section === 'wallet') { const a = isAddr(q.address) ? q.address : null; if (!a) return { ok: false, error: 'bad-address' };
      const kind = ['kill', 'death', 'dock', 'hull', 'combat'].includes(q.kind) ? q.kind : null, before = Number.isFinite(Number(q.before)) && q.before !== undefined && q.before !== '' ? Number(q.before) : null;
      const ev = rows.filter(r => r.address === a && (!kind || (kind === 'combat' ? r.action === 'session-combat' : r.action === kind)) && (before == null || r.t < before)).sort((x, y) => y.t - x.t);
      const page = ev.slice(0, limit).map(({ address: _a, ts: _ts, ...rest }) => ({ ...rest, kind: rest.action === 'session-combat' ? 'combat' : rest.action }));
      const w = map.get(a) || blank(a); if (!w.name && typeof nameOf === 'function') { try { w.name = nameOf(a) || null; } catch {} }
      return { ...base, found: map.has(a), wallet: { ...w, mints: 0, mintDrops: 0, ownedHulls: 0, mintFailed: 0, mintRefunded: 0, mintError: null, mintItems: [] }, kind: kind || '', total: ev.length, limit, log: page, nextBefore: page.length === limit ? page[page.length - 1].t : null }; }
    return { ok: false, error: 'bad-section' };
  };
}
// sessions = AuthSessions (newest sign-in per wallet). A Xaman-token identity (sid 'xaman') is live while its token verifies.
export function sessionLiveFrom(sessions) {
  return (a, sid) => { if (!isAddr(a) || !sid) return false; if (!sessions || sid === 'xaman') return true;
    const r = sessions.recs && sessions.recs.get(a); if (!r) return true; return r.sid === sid && !r.ended; };
}
export function createClusterAnalytics({ dir, sessions = null, summary = null, room = null, nameOf = null, log = () => {}, now = () => Date.now() } = {}) {
  const analytics = createServerAnalytics({ file: join(dir, 'analytics.json'), probe: clusterProbe(summary, room), log, label: 'cluster', now });
  const walletEvents = createWalletEvents({ file: join(dir, 'wallet-events.jsonl'), log, now });
  const reviewAcks = createReviewAcks({ file: join(dir, 'review-acks.json') }), suspectReviews = createSuspectReviews({ file: join(dir, 'suspect-reviews.json'), audit: (act, d) => log('[analytics] audit', act, d && d.address || '') });
  const walletQuery = createWalletQuery({ file: walletEvents.file, nameOf, now });
  const routes = createAnalyticsRoutes({ analytics, sessionLive: sessionLiveFrom(sessions), nameOf, queue: null, review: null, reviewAcks, suspectReviews, walletQuery, now, log });
  const tapLog = args => { try { for (const [act, d] of huntLogToEvents(args)) walletEvents.record(act, d); } catch {} };
  return { analytics, routes, walletEvents, walletQuery, tapLog, handle: (q, s, u) => routes.handle(q, s, u), start: () => { try { analytics.start(); } catch (e) { log('[analytics] start', e.message); } },
    info: () => { try { const s = analytics.stats(); return { samples: s.raw, rounds: s.rounds, dropped: s.dropped, probeErrors: s.probeErrors }; } catch { return null; } } };
}
