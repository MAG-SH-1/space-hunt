// t2835 item 6 (captain 00:47): staff analytics on the cluster nodes = DO analytics/ (server-analytics, analytics-http, release-history, review-acks,
// suspect-review, wallet-events) + the two cluster adapters below: clusterProbe (hunt room/summary -> analytics sample) and a wallet query built from
// this node's own wallet-events.jsonl (kills/deaths/docks/combat from the hunt log). Read-only toward the ledger; staff-auth only (analytics-http:
// verified bearer -> req._shAuth, live session in AuthSessions, exact two-wallet allowlist). Never part of hunt-core or the state hash.
import { readFileSync, existsSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServerAnalytics } from './server-analytics.mjs';
import { createAnalyticsRoutes } from './analytics-http.mjs';
import { createReviewAcks, applyReviewAcks } from './review-acks.mjs';
import { AMM_DEFAULT } from '../quote.mjs';
import { createSuspectReviews } from './suspect-review.mjs';
import { createWalletEvents, isAddr, rotatedPaths } from './wallet-events.mjs';

const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
// summary() = session manager summary (phase idle|lobby|hunt|closed), room() = the running core room or null
// t2856 zz: presence() = mesh-wide online count (comms presence of every node, same number as /health api.comms.online); without it the old per-node room peer count.
export function clusterProbe(summary, room, presence = null, ps = null) {
  return () => {
    let mesh = null; try { mesh = presence ? num(presence()) : null; } catch {}
    let pv = null; try { pv = ps ? ps() : null; } catch {}
    if (pv && typeof pv === 'object') {
      const active = num(pv.active) || 0;
      return { phase: active > 0 ? 'hunt' : 'lobby', session: 'PS', online: mesh != null ? mesh : active, hunters: active, spectators: 0,
        paid: active, seatLimit: null, bank: pv.bankXah != null ? { value: num(pv.bankXah), unit: 'XAH', source: 'hook' } : null,
        guards: null, bullets: null, risks: [] };
    }
    let s = null, rm = null; try { s = summary ? summary() : null; } catch {} try { rm = room ? room() : null; } catch {}
    if (!s && !rm) return null;
    let hunters = 0, spectators = 0;
    if (rm && rm.peers) for (const p of rm.peers.values()) { if (p && !p.sessionDead && p.role !== 'spectator') hunters++; else spectators++; }
    const ph = rm && (rm.phase === 'hunt' || rm.phase === 'extract' || rm.phase === 'end') ? rm.phase : s ? (s.phase === 'closed' ? 'end' : s.phase) : null;
    return { phase: ph, session: s && s.sid ? 'S' + s.sid : null, online: mesh != null ? mesh : rm && rm.peers ? rm.peers.size : 0, hunters, spectators,
      paid: s ? num(s.seats) : null, seatLimit: s ? num(s.cap) : null, bank: s ? { value: num(s.bankXah), unit: 'XAH', source: 'hook' } : null,
      guards: null, bullets: null, risks: [] };
  };
}
// "hunt-log n20 S119 death a=r... by=r... kind=pvp cargo=3" -> wallet event (kill for the killer, death for the victim)
// t2842 zt (captain 11:54 12.12 via Lexx, crew stats): + join / unload / session-end (hunt event stream, every node), ticket / payout / refund
//   (ledger, pool account_tx), survive (per-wallet end summary). Each item = [action|null, walletData|null, audit|null]; audit = [channel, action, data]
//   for server-analytics ingestAudit ('game' -> analytics.game). Items carry k = idempotency key (same input -> same key on every node).
export function huntLogToEvents(args, { full = false } = {}) {
  const a = Array.isArray(args) ? args.map(String) : String(args || '').split(' ');
  const i = a.indexOf('hunt-log'); if (i < 0) return [];
  const sidW = a[i + 2], kind = a[i + 3], f = {};
  for (const w of a.slice(i + 4).join(' ').split(/\s+/)) { const m = /^([a-zA-Z]+)=(.*)$/.exec(w); if (m) f[m[1]] = m[2]; }
  const sid = /^S\d{1,9}$/.test(String(sidW)) ? sidW : null, tick = /^\d+$/.test(String(f.tick)) ? Number(f.tick) : null;
  const tl = /^\d{10,14}$/.test(String(f.t)) ? Number(f.t) : null, bf = f.bf === '1', nat = v => /^\d+$/.test(String(v)) ? Number(v) : 0;
  const key = (...p) => p.map(x => x == null ? '-' : String(x)).join('|');
  const out = [];
  if (kind === 'death') {
    if (!isAddr(f.a)) return [];
    const killer = isAddr(f.by) ? f.by : null, kt = killer ? 'player' : (f.kind === 'roamer' ? 'roamer' : 'guard'), k = sid && tick != null ? key(sid, 'death', f.a, tick) : null;
    out.push(['death', { address: f.a, session: sid, killer, killerType: kt, cargo: Number(f.cargo) || 0, tick, k }, ['game', 'death', { session: sid, kind: killer ? 'pvp' : 'pve' }]]);
    if (killer) out.push(['kill', { address: killer, session: sid, target: f.a, targetType: 'player', tick, k: k ? k + '|kill' : null }, null]);
    return full ? out : out.map(x => [x[0], Object.fromEntries(Object.entries(x[1]).filter(([q, v]) => q !== 'tick' && q !== 'k' && v !== undefined))]);   // old 2-tuple shape for old callers
  }
  if (!full) return [];
  if (kind === 'join' && sid && isAddr(f.a)) out.push(['join', { address: f.a, session: sid, kind: f.kind || 'welcome', tick, k: key(sid, 'join', f.a, tick, f.kind) }, ['session', 'join', { session: sid, address: f.a, role: 'hunter', resumed: f.kind === 'resumed' || f.kind === 'reconnect' }]]);
  else if (kind === 'unload' && sid && isAddr(f.a)) out.push(['unload', { address: f.a, session: sid, coins: nat(f.coins), bal: nat(f.bal), tick, k: key(sid, 'unload', f.a, tick, f.coins) }, ['ops', 'loot', { session: sid, kind: 'unloaded', coins: nat(f.coins) }]]);
  else if (kind === 'session-end' && sid) out.push([null, null, ['session', 'session-end', { session: sid, reason: f.reason && f.reason !== '-' ? f.reason : '' }], key(sid, 'end')]);
  else if ((kind === 'ticket' || kind === 'payout' || kind === 'refund') && isAddr(f.a) && /^\d+$/.test(String(f.drops))) {   // ledger lines (drops=); the gateway payout NOTICE line (amount=/status=) has no drops -> ignored
    const tx = /^[A-F0-9]{64}$/i.test(String(f.tx)) ? f.tx.toUpperCase() : null, d = { address: f.a, session: sid, drops: nat(f.drops), tx, t: tl, bf, k: tx ? 'tx|' + tx : key(sid, kind, f.a) };
    const audit = kind === 'ticket' ? ['ops', 'ticket-admit', { session: sid, address: f.a, drops: nat(f.drops) }] : kind === 'payout' ? ['ops', 'payout', { session: sid, address: f.a, ok: true, drops: nat(f.drops) }]
      : ['ops', 'ticket-refund', { session: sid, address: f.a, ok: true, drops: nat(f.drops), why: 'refund' }];
    out.push([kind, d, audit]);
  } else if (kind === 'survive' && sid && isAddr(f.a)) {
    const b = v => v === '1' ? true : v === '0' ? false : null;
    out.push(['session', { address: f.a, session: sid, survived: b(f.survived), joined: b(f.joined), unloaded: nat(f.unloaded), collected: nat(f.collected), lost: nat(f.lost), src: f.src === 'map' ? 'map' : 'live', bf, k: key(sid, 'session', f.a) }, null]);
  }
  return out;
}
// t2842 zt: per-wallet end summary of one finished hunt from the replicated (state-hashed) world, read-only -> 'survive' lines. Same on every node.
export function huntEndLines(sid, h, { id = null } = {}) {
  const room = h && h.room; if (!room || !room.seats) return [];
  const paid = new Map(((h.result && h.result.payouts) || (room.result && room.result.payouts) || []).map(p => [p.address, Math.floor(p.balance || 0)]));
  const looted = a => { const p = room.peers && room.peers.get(a), pk = room.parked instanceof Map ? room.parked.get(a) : null; return Math.floor((p && p.looted) || (pk && pk.looted) || 0); };
  const dead = a => { const p = room.peers && room.peers.get(a); return !!((p && (p.sessionDead || p.dead)) || (room.dead && room.dead.has && room.dead.has(a))); };
  const out = [];
  for (const a of room.seats.keys()) { if (!isAddr(a)) continue;
    const joined = !!((room.peers && room.peers.has(a)) || (room.parked instanceof Map && room.parked.has(a)) || (room.owed instanceof Map && room.owed.has(a)) || (room.dead && room.dead.has && room.dead.has(a)));
    const un = paid.get(a) || 0, col = Math.max(looted(a), un);
    out.push(['hunt-log', 'n' + id, 'S' + sid, 'survive', 'a=' + a, 'survived=' + (joined && !dead(a) ? 1 : 0), 'joined=' + (joined ? 1 : 0), 'unloaded=' + un, 'collected=' + col, 'lost=' + Math.max(0, col - un), 'src=live']); }
  return out;
}
// t2842 zt: ledger records (createFairPlay().records(): pool tickets in, payouts / refunds out) -> hunt-log style lines with t= (ledger close ms)
export function ledgerLines(recs = [], { id = null } = {}) {
  const out = [];
  for (const r of recs || []) { if (!r || !isAddr(r.address) || !['ticket', 'payout', 'refund'].includes(r.kind) || !/^[A-F0-9]{64}$/i.test(String(r.hash))) continue;
    out.push(['hunt-log', 'n' + id, Number.isInteger(r.sid) ? 'S' + r.sid : 'S-', r.kind, 'a=' + r.address, 'drops=' + String(r.drops), 'tx=' + r.hash, ...(Number.isFinite(r.at) ? ['t=' + r.at] : [])]); }
  return out;
}
// t2842 zt: session maps (replicated + repaired over the mesh by leaders-sync) -> 'survive' lines for hunts this node did not run (survived unknown)
export function mapLines(maps, { id = null, now = Date.now(), minAgeMs = 15 * 60_000 } = {}) {
  const out = [];
  for (const rec of maps || []) { if (!rec || !/^S\d+$/.test(String(rec.session)) || !Array.isArray(rec.players)) continue;
    const at = rec.endedAt || rec.startedAt || 0; if (at && now - at < minAgeMs) continue;
    for (const p of rec.players) if (p && isAddr(p.a)) out.push(['hunt-log', 'n' + id, rec.session, 'survive', 'a=' + p.a, 'survived=-', 'joined=1', 'unloaded=' + Math.floor(p.unloaded || 0), 'collected=' + Math.floor(p.collected || 0), 'lost=' + Math.floor(p.lost || 0), 'src=map', 'bf=1']); }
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
    refunds: 0, refundDrops: 0, kills: 0, deaths: 0, survived: 0, survivedKnown: 0, joins: 0, unloads: 0, lastAt: 0, ship: null });   // t2842 zt: + survived, survivedKnown, joins, unloads
  return (section, q = {}) => {
    const t = now(), base = { ok: true, generatedAt: t, readOnly: true, section, label: 'cluster' }, rows = load(), map = new Map(), sess = new Map();
    // t2842 zt: sums. A session row (end summary) is authoritative for unloaded/collected/lost of that session; death cargo counts as lost only
    //   for sessions without one (old zs rows). A payout to a seat whose session row says joined=false is the no-join ticket refund (R row).
    const seen = new Set(), srow = new Map();
    for (const r of rows) if (r.action === 'session' && r.session) srow.set(r.address + '|' + r.session, r);
    for (const r of rows) { if (r.k) { if (seen.has(r.k)) continue; seen.add(r.k); }
      const w = map.get(r.address) || blank(r.address); map.set(r.address, w); const sr = r.session ? srow.get(r.address + '|' + r.session) : null;
      if (r.action === 'kill') w.kills++; else if (r.action === 'death') { w.deaths++; if (!sr) w.lost += Number(r.cargo) || 0; }
      else if (r.action === 'join') w.joins++;
      else if (r.action === 'unload') w.unloads++;
      else if (r.action === 'ticket') { w.tickets++; w.ticketDrops += Number(r.drops) || 0; }
      else if (r.action === 'payout') { if (sr && sr.joined === false) { w.refunds++; w.refundDrops += Number(r.drops) || 0; } else { w.payouts++; w.payoutDrops += Number(r.drops) || 0; } }
      else if (r.action === 'refund') { w.refunds++; w.refundDrops += Number(r.drops) || 0; }
      else if (r.action === 'session' && sr === r) { w.unloaded += Number(r.unloaded) || 0; w.collected += Number(r.collected) || 0; w.lost += Number(r.lost) || 0; if (r.survived !== null && r.survived !== undefined) { w.survivedKnown++; if (r.survived) w.survived++; } }
      if (r.session && /^S\d+$/.test(r.session) && r.action !== 'refund') { const k = r.address; (sess.get(k) || sess.set(k, new Set()).get(k)).add(r.session); }
      w.lastAt = Math.max(w.lastAt, Number(r.t) || 0); }
    for (const [a, s] of sess) map.get(a).sessions = s.size;
    if (typeof nameOf === 'function') for (const w of map.values()) { try { w.name = nameOf(w.address) || null; } catch {} }
    const limit = Math.max(1, Math.min(200, Math.floor(Number(q.limit) || 50))), offset = Math.max(0, Math.min(100000, Math.floor(Number(q.offset) || 0)));
    if (section === 'accuracy') return { ...base, accuracy: { sessions: 0, touch: { shots: 0, hits: 0, acc: null }, mouse: { shots: 0, hits: 0, acc: null }, unknown: { shots: 0, hits: 0, acc: null } } };
    if (section === 'wallets') { const needle = String(q.q || '').slice(0, 48).toLowerCase();
      let list = [...map.values()]; if (needle) list = list.filter(w => w.address.toLowerCase().includes(needle) || String(w.name || '').toLowerCase().includes(needle));
      const sort = ['lastAt', 'kills', 'deaths', 'sessions', 'lost', 'name', 'unloaded', 'tickets', 'payouts', 'payoutDrops', 'survived'].includes(q.sort) ? q.sort : 'lastAt';
      list.sort((x, y) => sort === 'name' ? String(x.name || '').localeCompare(String(y.name || '')) || x.address.localeCompare(y.address) : (y[sort] || 0) - (x[sort] || 0) || x.address.localeCompare(y.address));
      return { ...base, total: list.length, offset, limit, sort, q: needle, wallets: list.slice(offset, offset + limit) }; }
    if (section === 'wallet') { const a = isAddr(q.address) ? q.address : null; if (!a) return { ok: false, error: 'bad-address' };
      const kind = ['kill', 'death', 'dock', 'hull', 'combat', 'join', 'unload', 'ticket', 'payout', 'refund', 'session'].includes(q.kind) ? q.kind : null, before = Number.isFinite(Number(q.before)) && q.before !== undefined && q.before !== '' ? Number(q.before) : null;
      const ev = rows.filter(r => r.address === a && (!kind || (kind === 'combat' ? r.action === 'session-combat' : r.action === kind)) && (before == null || r.t < before)).sort((x, y) => y.t - x.t);
      const page = ev.slice(0, limit).map(({ address: _a, ts: _ts, k: _k, ...rest }) => ({ ...rest, kind: rest.action === 'session-combat' ? 'combat' : rest.action }));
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
// t2851 zx: wallets whose untagged payments to the bank are SERVICE transfers, never queued for staff review: the AMM (XAH returns of the EVR swap, hook: credited to T),
// the relayer rG9iDYF..., the coordinator / aleph rHAEf1... (node-main adds every settings node wallet = the roster signer keys, via nodeWallets()).
// NOT excluded on purpose: the captain's own wallets (rGCGLNV..., rMAGjhT...): his deposits are exactly what the queue is for.
export const SERVICE_WALLETS = [AMM_DEFAULT, 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS', 'rHAEf1KENtwee28yuUaAfGxduzrjoPSVXy'];
export const REVIEW_LOOKBACK_MS = 30 * 86400_000;   // fallback horizon when settings have no autonomousSince
export const AUTH_EVENT_MAX_AGE_MS = 15 * 60_000;   // t2856 zz: a sign-in older than this arriving in a peer dump (after a restart) is not logged as news
export function createClusterAnalytics({ dir, sessions = null, summary = null, room = null, presence = null, ps = null, nameOf = null, log = () => {}, now = () => Date.now(), nodeWallets = () => [], reviewSince = () => null, serviceWallets = SERVICE_WALLETS } = {}) {
  // t2856 zz (captain 14.12 11:17 Kyiv: "Сбор с 10:13", Events empty, 1 online): analytics.json lives in <plDir>/analytics (outside the code dir the update replaces)
  //   but was never LOADED on the cluster, and the first save 60 s after start overwrote it with the fresh state -> history reset on every install/restart.
  //   Now start() loads it first (ledgerPart persisted too, so the ledger economy is not counted twice), then samples/saves.
  const analytics = createServerAnalytics({ file: join(dir, 'analytics.json'), probe: clusterProbe(summary, room, presence, ps), log, label: 'cluster', now });
  // t2856 zz: sign-in / sign-out events from the mesh-replicated AuthSessions (every node applies every sign-in) -> Events is cluster-wide, not only this node's sockets
  const authSeen = new Set();
  if (sessions && typeof sessions.on === 'function') sessions.on((a, keepSid, endedSid) => { try {
    const sid = keepSid || endedSid; if (!isAddr(a) || !sid) return;
    const k = a + '|' + sid + '|' + (keepSid ? 's' : 'e'); if (authSeen.has(k)) return; authSeen.add(k); if (authSeen.size > 2000) authSeen.delete(authSeen.values().next().value);
    const r = sessions.recs && sessions.recs.get ? sessions.recs.get(a) : null, at = r && Number.isFinite(+r.aat) ? +r.aat * 1000 : null;
    if (keepSid && at != null && now() - at > AUTH_EVENT_MAX_AGE_MS) return;
    analytics.event(keepSid ? 'signin' : 'signout', { address: a }); } catch {} });
  const walletEvents = createWalletEvents({ file: join(dir, 'wallet-events.jsonl'), log, now });
  const reviewAcks = createReviewAcks({ file: join(dir, 'review-acks.json') }), suspectReviews = createSuspectReviews({ file: join(dir, 'suspect-reviews.json'), audit: (act, d) => log('[analytics] audit', act, d && d.address || '') });
  const walletQuery = createWalletQuery({ file: walletEvents.file, nameOf, now });
  // t2851 zx: Economy -> "Payments to review" = untagged incoming bank payments from the pool ledger records (kind 'untagged', same on every node), newest first,
  //   service wallets and anything before the horizon (settings autonomousSince, else 30 d) left out. Staff ticks = review-acks.json (display only, replicated by ack-sync).
  //   Ticking never credits, refunds or edits anything (the bank hook already took the payment into G / T).
  let lastRecs = [];   // last pool ledger records (payout queue snapshot + review queue)
  const reviewView = () => {
    const svc = new Set(serviceWallets), t = now(); let nw = []; try { nw = nodeWallets() || []; } catch {} for (const a of nw) svc.add(a);
    let from = null; try { const v = reviewSince(); const n = typeof v === 'number' ? v : Date.parse(v); from = Number.isFinite(n) ? n : null; } catch {} if (from == null) from = t - REVIEW_LOOKBACK_MS;
    const all = lastRecs.filter(r => r && r.kind === 'untagged' && !svc.has(r.address) && Number.isFinite(r.at) && r.at >= from).sort((a, b) => b.at - a.at || (a.hash < b.hash ? -1 : 1))
      .map(r => ({ hash: r.hash, from: r.address, drops: String(r.drops), tag: null, ledger: r.ledger, reason: 'no-tag', status: 'held', at: r.at }));
    const v = applyReviewAcks({ items: all.slice(0, 50), _heldAll: all }, reviewAcks);
    return { held: v.held, heldDrops: v.heldDrops, total: all.length, items: v.items };
  };
  const routes = createAnalyticsRoutes({ analytics, sessionLive: sessionLiveFrom(sessions), nameOf, queue: async () => analytics.ledgerQueue(lastRecs), review: reviewView, reviewAcks, suspectReviews, walletQuery, now, log });
  // t2842 zt (N1-N3): every hunt-log style line (hunt event stream of EVERY node via the gateway, ledger tickets/payouts, end summaries) goes through
  //   tapLog -> idempotent wallet rows (key k; replays / follower rebuilds / restarts / backfill never double count) + server-analytics ingestAudit
  //   (only for NEW keys, and for ledger rows only if they happened after this process started: no history lumped into today's economy).
  //   Rows are appended in batches off the game loop. Memory: key set capped at keyCap (oldest dropped), rows live in the rotated jsonl files.
  const keyCap = 100_000, seen = new Set(), startedAt = now(); let queue = [], flushT = null, seeded = false;
  const BATCH_AT = 8; let winAt = 0, winN = 0;   // bursts (>= BATCH_AT new rows within 1 s, e.g. hunt start / end) -> one batched append 300 ms later, off the tick; otherwise written at once
  const st = { lines: 0, rows: 0, dup: 0, audits: 0, auditErrors: 0, ledgerAt: null, ledgerRecs: 0, mapsAt: null, huntEnds: 0 };
  const remember = k => { seen.add(k); if (seen.size > keyCap) seen.delete(seen.values().next().value); };
  // keys without a wallet row (session-end) persist in a small side file (last 300), so a restart + journal replay does not end a round twice
  const endFile = join(dir, 'ended-sessions.json'); let ended = [];
  const saveEnded = () => { try { mkdirSync(dir, { recursive: true }); writeFileSync(endFile + '.tmp', JSON.stringify(ended.slice(-300))); renameSync(endFile + '.tmp', endFile); } catch (e) { log('[analytics] ended file', e.message); } };
  function seed() { if (seeded) return; seeded = true;
    try { if (existsSync(endFile)) { ended = JSON.parse(readFileSync(endFile, 'utf8')).filter(k => typeof k === 'string').slice(-300); for (const k of ended) remember(k); } } catch {}
    try { for (const p of rotatedPaths(walletEvents.file, 2).reverse()) { if (!existsSync(p)) continue;
      for (const l of readFileSync(p, 'utf8').split('\n')) { const i = l.indexOf('"k":"'); if (i < 0) continue; try { const r = JSON.parse(l); if (r && r.k) remember(r.k); } catch {} } } } catch (e) { log('[analytics] seed', e.message); } }
  const flush = () => { flushT = null; const q = queue; queue = []; if (q.length) st.rows += walletEvents.recordMany(q); };
  const audit = (au, live) => { if (!au || !live) return; try { st.audits++; if (au[0] === 'game') analytics.game(au[1], au[2]); else analytics.ingestAudit(au[0], au[1], au[2]); } catch { st.auditErrors++; } };
  const tapLog = args => { try { seed(); st.lines++;
    const q0 = queue.length;
    for (const it of huntLogToEvents(args, { full: true })) { const [act, d, au, k0] = it, k = (d && d.k) || k0 || null;
      if (k) { if (seen.has(k)) { st.dup++; continue; } remember(k); if (!act && k0) { ended.push(k); saveEnded(); } }
      if (act && d) queue.push([act, d]);
      audit(au, !(d && d.t) && !(act === 'ticket' || act === 'payout' || act === 'refund')); }   // t2845 zw: ledger tickets/payouts/refunds -> analytics.ledgerEconomy (ledger time, every sync), not live audit
    const added = queue.length - q0;
    { const t1 = now(); if (t1 - winAt >= 1000) { winAt = t1; winN = 0; } winN += added; }
    if (queue.length >= BATCH_AT || (flushT && queue.length) || winN >= BATCH_AT) { if (!flushT) { flushT = setTimeout(flush, 300); if (flushT.unref) flushT.unref(); } } else if (queue.length && !flushT) flush(); } catch {} };
  const huntEnd = (sid, world, id = null) => { try { st.huntEnds++; for (const l of huntEndLines(sid, world && world.h ? world.h : world, { id })) tapLog(l); } catch (e) { log('[analytics] huntEnd', e.message); } };
  const ledger = (recs, id = null) => { try { st.ledgerAt = now(); st.ledgerRecs = (recs || []).length; lastRecs = recs || []; for (const l of ledgerLines(recs, { id })) tapLog(l); try { analytics.ledgerEconomy(lastRecs); } catch (e) { log('[analytics] ledgerEconomy', e.message); } } catch (e) { log('[analytics] ledger', e.message); } };
  const maps = (recs, id = null) => { try { st.mapsAt = now(); for (const l of mapLines(recs, { id, now: now() })) tapLog(l); } catch (e) { log('[analytics] maps', e.message); } };
  // t3043 Item 5: persistent-sector gameplay events -> S.events + S.rounds/S.econ + walletEvents (idempotent by ev.key so journal replays never double-count)
  const psEvent = ev => { try { if (!ev || typeof ev.kind !== 'string') return; seed();
    const k = typeof ev.key === 'string' && ev.key ? ev.key : null;
    if (k) { if (seen.has(k)) { st.dup++; return; } remember(k); }
    const sid = ev.sid != null ? 'S' + ev.sid : null, addr = isAddr(ev.address) ? ev.address : null, q0 = queue.length;
    if (ev.kind === 'ps-join' && addr) {
      queue.push(['join', { address: addr, session: sid, kind: 'persistent', k }]);
      audit(['session', 'join', { session: sid, address: addr, role: 'hunter', resumed: false }], true);
      analytics.event('ps-join', { session: sid, address: addr, msg: 'persistent sector entry' + (sid ? ' · ' + sid : '') });
    } else if (ev.kind === 'ps-loot' && addr) {
      const c = Math.max(0, Math.floor(Number(ev.coins) || 0));
      if (c > 0) audit(['ops', 'loot', { session: sid, kind: 'collected', coins: c }], true);
    } else if (ev.kind === 'ps-unload' && addr) {
      const c = Math.max(0, Math.floor(Number(ev.coins) || 0)), bal = Math.max(0, Math.floor(Number(ev.bal) || 0));
      queue.push(['unload', { address: addr, session: sid, coins: c, bal, k }]);
      if (c > 0) audit(['ops', 'loot', { session: sid, kind: 'unloaded', coins: c }], true);
      analytics.event('ps-unload', { session: sid, address: addr, msg: 'unloaded ' + c + ' XAH' + (sid ? ' · ' + sid : '') });
    } else if (ev.kind === 'ps-death' && addr) {
      const cargo = Math.max(0, Math.floor(Number(ev.cargo) || 0));
      queue.push(['death', { address: addr, session: sid, killer: null, killerType: 'guard', cargo, k }]);
      audit(['game', 'death', { session: sid, kind: 'pve' }], true);
      if (cargo > 0) audit(['ops', 'loot', { session: sid, kind: 'lost', coins: cargo }], true);
      analytics.event('ps-death', { level: 'warn', session: sid, address: addr, msg: 'pilot lost' + (cargo ? ' · lost ' + cargo + ' XAH' : '') });
    } else if (ev.kind === 'ps-exit' && addr) {
      const un = Math.max(0, Math.floor(Number(ev.unloaded) || 0)), col = Math.max(0, Math.floor(Number(ev.collected) || 0)), lost = Math.max(0, Math.floor(Number(ev.lost) || 0));
      queue.push(['session', { address: addr, session: sid, survived: !!ev.survived, joined: true, unloaded: un, collected: col, lost, src: 'live', k }]);
      audit(['session', 'session-end', { session: sid, reason: String(ev.reason || 'exit') }], true);
      analytics.event('ps-exit', { session: sid, address: addr, msg: String(ev.reason || 'exit') + ' · unloaded ' + un + ' XAH' });
    } else if (ev.kind === 'ps-expire') {
      if (k) { ended.push(k); saveEnded(); }
      analytics.event('ps-expire', { level: 'warn', session: sid, address: addr, msg: 'overdue ticket refund plan' + (sid ? ' · ' + sid : '') });
    }
    const added = queue.length - q0;
    if (added) { const t = now(); if (t - winAt > 1000) { winAt = t; winN = 0; } winN += added;
      if (winN < BATCH_AT) { if (flushT) { clearTimeout(flushT); flushT = null; } flush(); }
      else if (!flushT) { flushT = setTimeout(flush, 300); if (flushT.unref) flushT.unref(); } }
  } catch (e) { log('[analytics] psEvent', e && e.message); } };
  return { analytics, routes, reviewAcks, review: reviewView, walletEvents, walletQuery, tapLog, psEvent, huntEnd, ledger, maps, flush, handle: (q, s, u) => routes.handle(q, s, u),
    start: () => { try { seed(); } catch {}
      // t2856 zz: load the saved history BEFORE the sampler/save timers start (a save before load would overwrite the file with the fresh state)
      let p; try { p = Promise.resolve(analytics.load()); } catch (e) { p = Promise.resolve('error'); }
      return p.catch(e => { log('[analytics] load', e && e.message); return 'error'; }).then(stLoad => {
        try { analytics.event('node-start', { level: stLoad === 'loaded' || stLoad === 'fresh' ? 'info' : 'warn', msg: 'процесс узла запущен · история: ' + stLoad }); } catch {}
        try { analytics.start(); } catch (e) { log('[analytics] start', e.message); } return stLoad; }); },
    info: () => { try { const s = analytics.stats(); return { load: s.loadState, since: (() => { try { return analytics._state().since; } catch { return null; } })(), samples: s.raw, rounds: s.rounds, dropped: s.dropped, probeErrors: s.probeErrors, wallet: { ...st, keys: seen.size, pending: queue.length } }; } catch { return null; } } };
}
