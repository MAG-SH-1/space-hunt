// t2656 (captain via Lexx 06.12: permanent root-cause fixes after S115/S116): who may LEAD a hunt, when tickets are sellable, when a
// lobby may close, and the per-seat refund rows for paid seats that never joined. Pure functions + one small view class (unit-tested).
// Everything here is OFF unless settings turn it on (cluster.session.lead.publicOnly / presenceGate / salesGate, game.requireJoinFromSid),
// so installing the package changes nothing until the owner publishes the switch (between sessions, all 8 nodes on the package first).
//
// publicOk = the node's player TLS is a CA certificate for its own host (host-tls.mjs). A node whose browsers cannot open wss://host:port/play
// must never lead: every player is redirected to the leader (gateway.mjs redirect), so a non-public leader = nobody can play (S115/S116, xsh).
export const LEAD_DEFAULTS = Object.freeze({ publicOnly: false, presenceGate: false, salesGate: false, minJoin: 1, joinWaitMs: 60000, freshMs: 90000, gossipMs: 15000, presFreshMs: 15000, stepDownMs: 60000 });
export function leadCfg(o) {
  const c = { ...LEAD_DEFAULTS }; if (!o || typeof o !== 'object') return c;
  for (const k of ['publicOnly', 'presenceGate', 'salesGate']) if (typeof o[k] === 'boolean') c[k] = o[k];
  for (const k of ['minJoin', 'joinWaitMs', 'freshMs', 'gossipMs', 'presFreshMs', 'stepDownMs', 'kJoinWaitMs', 'stallMs']) if (Number.isInteger(o[k]) && o[k] >= 0 && o[k] <= 3_600_000) c[k] = o[k];
  if (c.minJoin < 1) c.minJoin = 1; if (c.minJoin > 16) c.minJoin = 16;
  return c;
}
// gossiped publicOk of every peer: { t:'tlsok', ok, fp } every gossipMs and on change; stale (> freshMs) = unknown = NOT eligible
export class LeadView {
  constructor({ selfId, selfOk = () => false, now = () => Date.now(), freshMs = LEAD_DEFAULTS.freshMs } = {}) { Object.assign(this, { selfId, selfOk, now, freshMs }); this.m = new Map(); }
  set(id, ok, fp = null, to = null) { this.m.set(id, { ok: ok === true, fp: typeof fp === 'string' ? fp.slice(0, 120) : null, to: typeof to === 'string' ? to.slice(0, 40) : null, at: this.now() }); }
  // t2656 gate: { known, ok, to } of one node (self: pubOk() + selfTo())
  info(id) { if (id === this.selfId) { let to = null; try { to = this.selfTo ? this.selfTo() : null; } catch {} return { known: true, ok: this.ok(id), to }; }
    const r = this.m.get(id); if (!r || this.now() - r.at > this.freshMs) return { known: false, ok: false, to: null }; return { known: true, ok: r.ok, to: r.to }; }
  ok(id) { if (id === this.selfId) { try { return this.selfOk() === true; } catch { return false; } } const r = this.m.get(id); return !!(r && r.ok && this.now() - r.at <= this.freshMs); }
  snapshot(ids) { return Object.fromEntries(ids.map(i => [i, this.ok(i)])); }
}
// deterministic order: eligible (publicOk) ids ascending, then the rest ascending. Used as ClusterNode.succession (who campaigns first)
export function leadOrder(ids, eligible) { const a = [...new Set(ids)].sort((x, y) => x - y); return [...a.filter(i => eligible(i)), ...a.filter(i => !eligible(i))]; }
// coordinator = session leader at launch (session.mjs launch(s, true)). t2651 rule: lowest-id ROSTER node with wallet >= min, else legacy.
// t2656 publicOnly: the same rule over ELIGIBLE nodes only. No eligible funded node -> the old rule picks the fee payer, but leaderOk=false:
// no K, no start, no sales (variant N1 'closed when nobody is public'); F refunds still run (they need no leader).
export function pickCoordinator({ ids, funded, eligible, legacy, publicOnly }) {
  const s = [...new Set(ids)].sort((a, b) => a - b);
  const base = s.find(i => funded(i)); const old = base !== undefined ? base : legacy;
  if (!publicOnly) return { id: old, leaderOk: true, why: null };
  const e = s.find(i => funded(i) && eligible(i));
  if (e !== undefined) return { id: e, leaderOk: true, why: null };
  return { id: old, leaderOk: false, why: s.some(i => eligible(i)) ? 'no funded public node' : 'no public node' };
}
// lobby presence: map addr -> { node, at } merged from every node's gateway ('pres' gossip); count paid seats with a fresh live socket
export function presentSeats(pres, seatAddrs, now, freshMs = LEAD_DEFAULTS.presFreshMs) {
  if (!pres) return 0; let n = 0; for (const a of seatAddrs) { const r = pres.get(a); if (r && now - r.at <= freshMs) n++; } return n;
}
// K gate: close sales only when enough paid seats are connected (min(minJoin, seats)); start gate: launch when they are, or after joinWaitMs
export const needJoin = (cfg, seats) => Math.max(1, Math.min(cfg.minJoin, seats | 0));
export function startReady({ cfg, present, seats, closedAt, verifyMs, now }) {
  if (!cfg.presenceGate) return { ready: true, why: null };
  if (present >= needJoin(cfg, seats)) return { ready: true, why: null };
  if (closedAt && now - closedAt >= (verifyMs | 0) + cfg.joinWaitMs) return { ready: true, why: 'join wait over' };
  return { ready: false, why: 'waiting for players ' + present + '/' + needJoin(cfg, seats) };
}
// sales gate (global, every node answers the same for the same view): sellable only with an eligible coordinator that this node reaches
export const SALES_CLOSED_REASON = 'No public game server can lead the hunt right now. Ticket sales are paused and reopen by themselves.';
export function salesGate({ cfg, coord, connected, selfId }) {
  if (!cfg.salesGate || !cfg.publicOnly) return null;
  if (!coord || !coord.leaderOk) return { code: 'no-public-leader', reason: SALES_CLOSED_REASON };
  if (coord.id !== selfId && !(connected || []).includes(coord.id)) return { code: 'leader-unreachable', reason: SALES_CLOSED_REASON };
  return null;
}
// R rows (engine payouts): winners' balances + the ticket back for every paid seat that never joined (room.latePaid at the end).
// Refund rows come first and are never scaled; winners are scaled into what is left of the cap (hook: sum <= session bank).
export function refundRows({ seats, latePaid, balances, refundDrops, cap }) {
  const sorted = [...seats].sort((a, b) => a.idx - b.idx), capN = BigInt(cap), rd = BigInt(refundDrops || 0);
  const ref = [], win = [];
  for (const s of sorted) { const b = balances.get(s.address); if (b && b > 0n) win.push([s.idx, b]); else if (rd > 0n && latePaid.has(s.address)) ref.push([s.idx, rd]); }
  let refSum = ref.reduce((a, r) => a + r[1], 0n); if (refSum > capN) { const each = capN / BigInt(ref.length || 1); for (const r of ref) r[1] = each; refSum = each * BigInt(ref.length); }
  const left = capN - refSum, wsum = win.reduce((a, r) => a + r[1], 0n);
  const w2 = wsum > left ? win.map(([i, d]) => [i, wsum ? d * left / wsum : 0n]).filter(r => r[1] > 0n) : win;
  return [...ref, ...w2].filter(r => r[1] > 0n).sort((a, b) => a[0] - b[0]);
}

// t2656 (Игра t2655 client, Lexx 06.12 14:49): PRIMARY client sales gate = cluster.gate {ok, code, reason}, always present (lobby with leader:null
// too) and about the NEXT hunt's leader (= coord(): who will launch it). Codes (client localizes by code; reason is English fallback):
//   no-entry  no node with a public certificate is known -> a browser cannot connect anywhere
//   leader    public nodes exist but none can lead (no funded public node / no quorum)
//   tls       the next leader's player TLS is not public (self-signed / EACCES / unknown: no fresh gossip from it)
//   cert      the next leader's public certificate expires within certMarginMs (default 2 h): a hunt could outlive it
//   unreach   the next leader is not connected to this node (mesh link down)
//   playable  the session window cannot fit a hunt any more (ops-policy windowInfo: sellable false)
// nextLeader / nextLeaderUrl (wss) / nextLeaderPublicOk describe that node. Read-only, hash-neutral (no state, journal or tx).
export const GATE_REASONS = Object.freeze({
  'no-entry': 'No game server with a public certificate is reachable. Ticket sales are paused and reopen by themselves.',
  leader: 'No game server can lead the hunt right now. Ticket sales are paused and reopen by themselves.',
  tls: 'The game server that would lead the next hunt has no public certificate. Ticket sales are paused and reopen by themselves.',
  cert: 'The game server that would lead the next hunt has a certificate about to expire. Ticket sales are paused and reopen by themselves.',
  unreach: 'The game server that would lead the next hunt is not reachable. Ticket sales are paused and reopen by themselves.',
  'no-quorum': 'Too few game servers are online to run a hunt. Ticket sales are paused and reopen by themselves.',   // t2836 (Lexx 08:33)
});
export function gateOf({ coord, selfId, ids = [], connected = [], info, urls = {}, now = Date.now(), certMarginMs = 2 * 3600e3, window = null, quorum = 0 }) {   // t2836: quorum = max(3, M) (node-main slots), 0 = off
  const all = [...new Set([selfId, ...ids, ...connected])].filter(Number.isInteger).sort((a, b) => a - b), reach = i => i === selfId || connected.includes(i);
  const pub = all.filter(i => reach(i) && info(i).ok);
  const id = coord && Number.isInteger(coord.id) ? coord.id : null, ni = id === null ? { known: false, ok: false, to: null } : info(id);
  const base = { nextLeader: id, nextLeaderUrl: id === null ? null : (urls[id] || null), nextLeaderPublicOk: id === null ? false : ni.ok === true };
  const no = (code, reason) => ({ ...base, gate: { ok: false, code, reason: reason || GATE_REASONS[code], retryAfterMs: GATE_RETRY_MS[code] || 15000 } });
  if (quorum > 0 && 1 + connected.filter(i => i !== selfId).length < quorum) return no('no-quorum', GATE_REASONS['no-quorum'] + ' (' + (1 + connected.filter(i => i !== selfId).length) + '/' + quorum + ' on the mesh)');   // t2836: same notion as isCoord / node-main quorum
  if (!pub.length) return no('no-entry');
  if (id === null || (coord && coord.leaderOk === false)) return no('leader');
  if (!ni.ok) return no('tls', ni.known ? null : GATE_REASONS.tls + ' (no fresh status from it)');
  { const t = Date.parse(ni.to || ''); if (Number.isFinite(t) && t - now < certMarginMs) return no('cert'); }
  if (!reach(id)) return no('unreach');
  if (window && window.sellable === false) return no('playable', window.reason || 'The session window cannot fit a hunt any more.');
  return { ...base, gate: { ok: true, code: null, reason: null } };
}
// t2656 (Игра t2655 (1)): when to poll again after ok:false (gossip period 15 s; cert/no-entry need a host fix -> 60 s)
export const GATE_RETRY_MS = Object.freeze({ 'no-quorum': 30000, 'no-entry': 60000, leader: 15000, tls: 30000, cert: 60000, unreach: 15000, playable: 30000 });
// t2656 (Игра t2655 (2)): reconnect jitter window to a new leader = seats x 25 ms, 250 ms .. 4 s (same rule as the client default)
export const spreadMsFor = seats => Math.max(250, Math.min(4000, (Number(seats) | 0) * 25));
