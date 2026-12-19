// Session runner: the whole session life cycle decided inside the cluster (phase 3 + phase 4, full transition — no server key).
//   open  'O': no session on the ledger -> the coordinator proposes sid = last+1, CAP, DLN; nodes re-derive and sign (ops-policy.mjs)
//   lobby    : players buy tickets (memo = session key); any node authenticates them (gateway.mjs)
//   close 'K': lobby time over (own timer on every node) or full -> >= M signatures
//   bonus 'B': after K, all of G (whole XAH) into the session bank, >= M signatures; skipped when G < 1 XAH
//   start    : every node builds the hunt config itself (seed = hash of the K ledger), cfgHash agreed, one coordinator per session
//   hunt     : ClusterNode (leader/follower/election) on a session channel of the mesh; players feed the leader
//   result 'R': the ClusterNode leader collects >= M signatures and its relayer sends the Invoke
//   refund 'F': deadline passed without a result -> unsigned refund Invoke (hook refunds every seat)
// The coordinator = lowest-id node with a live mesh majority. Every op is re-checked by each node against its OWN ledger view.
import { ClusterNode } from './node.mjs';
import { createHuntLog } from './hunt-log.mjs';   // t2715: hash-neutral hunt log (node.log only)
import { opDigest, signResult, verifySig, buildOpInvoke } from './result.mjs';
import { ST } from './tickets.mjs';
import { leadCfg, LeadView, leadOrder, pickCoordinator, startReady, needJoin, salesGate, gateOf, spreadMsFor } from './lead-policy.mjs';   // t2656
import { kGate, heldView, presFresh } from './verify-guard.mjs';   // t2758 S124 verify loop
import { DEFAULT_OPS, proposeOpen, proposeBonus, checkOpen, checkBonus, checkClose, needsRefund, opParams, bonusAmount, windowInfo, lapsedEmpty } from './ops-policy.mjs';
export const LATE_WAIT_DEFAULT_MS = 120000;   // t2639: hunt time
export class LiveClients {   // the leader's input queue: ops arrive from player sockets, leaderTick drains them into the next tick
  constructor() { this.q = []; this.leader = null; }
  connect(id) { this.leader = id; }
  push(op) { this.q.push(op); }
  take() { return this.q.splice(0); }
}
class SessionNet {   // ClusterNode's net API on a session channel of the shared mesh
  constructor(mesh, sid) { this.mesh = mesh; this.sid = sid; this.h = null; }
  join(id, h) { this.h = h; }
  send(from, to, m) { this.mesh.send(from, to, { t: 's', sid: this.sid, m }); }
  broadcast(from, m) { this.mesh.broadcast(from, { t: 's', sid: this.sid, m }); }
}
export class SessionManager {
  // o: id, ids, key, roster[{keyIndex,pub}], net (WsNet), tickets (XahauTickets), relayer, engine, timing (ClusterNode timings),
  //    game {huntMs, extractMs}, lobbyMs, ops {cap, sessionLedgers, dlnSlack, restMs}, autoOpen, quorum, networkId, pollMs, log,
  //    funder (NodeFunder, optional: automatic node top-up), fundMs (default 60 s)
  constructor(o) {
    Object.assign(this, { verifyMs: 0, lobbyFrom: 'open', volleyPlanFromSid: null, quorum: 3, lobbyMs: 20000, pollMs: 500, networkId: 21337, persistentMode: false, game: {}, timing: {}, log: () => {}, slackMs: 3000, autoOpen: true, resendMs: 15000 }, o);
    this.ops = { ...DEFAULT_OPS, ...(o.ops || {}) };
    // t2656: lead policy (OFF unless settings cluster.session.lead.* turn it on). pubOk() = this node's player TLS is public (host-tls);
    //   presence() = this node's gateway: Map sid -> Set(address) of authenticated live player sockets (lobby or hunt).
    this.lead = leadCfg(o.lead); this.leadView = new LeadView({ selfId: this.id, selfOk: () => (typeof this.pubOk === 'function' ? this.pubOk() : false), freshMs: this.lead.freshMs }); this.leadView.selfTo = () => (typeof this.tlsTo === 'function' ? this.tlsTo() : null);
    this.pres = new Map(); this.leadStats = { gossipOut: 0, gossipIn: 0, presIn: 0, kHeld: 0, startHeld: 0, startRefused: 0, stepDowns: 0, gate: null };
    if (this.tickets && this.tickets.winHookHash == null && this.ops.win !== false && this.ops.winHookHash) this.tickets.winHookHash = this.ops.winHookHash;   // t2538: hash gate for WIN opens
    this.sessions = new Map(); this.props = new Map(); this.events = []; this.busy = false; this.stopped = false; this.goneAt = 0;
    this.net.join(this.id, (from, m) => this.onMsg(from, m).catch(e => this.ev('msg error', e.message)));
    this.onLaunch = null;   // gateway hook
    // t2124 stage 4: observe = follow sessions on the ledger, authenticate tickets, run hunts that the ledger already closed,
    // but never propose / sign / send any game op (O, K, B, F) and never send a result (R): no payouts. Default ON in production.
    this.observe = o.observe === true; this.stats = { observeSkips: 0 };
    // t2124 stage 5: bank hook v0.6 checks Sx[0] = LEDGER roster slot (0..4), not the node id. keyIndex = my slot (null = not in the
    //   roster: never sign), slotOf(nodeId) = that node's slot. Default (tests, mocks): slot = node id.
    this.keyIndex = o.keyIndex !== undefined ? o.keyIndex : this.id; this.slotOf = o.slotOf || (x => x);
  }
  summary() {   // public, for /api/hunt-room and /health
    const v = this.view || null, last = v && v.last, s = v && v.lastSid ? this.sessions.get(v.lastSid) : null;
    const phase = !last ? 'idle' : s && s.phase === 'running' ? 'hunt' : last.status === ST.OPEN ? 'lobby' : 'closed';
    let hl = {}; if (phase === 'hunt' && s && s.node && s.node.world && s.node.world.h) try { const h = s.node.world.h, rm = h.room; if (rm.phase === 'hunt' || rm.phase === 'extract') hl = { leftMs: Math.max(0, rm.phaseUntil - h.now()), huntPhase: rm.phase }; } catch {}   // t2350: hunt-phase clock from the core
    return { mode: this.observe ? 'observe' : 'ops', ledger: v ? v.ledger : null, sid: last ? v.lastSid : null, lastSid: v ? v.lastSid || null : null, status: last ? last.status : null, seats: last ? last.seats : 0, cap: last ? last.cap : 0,
      deadline: last ? last.deadline : null, bankXah: last ? Number(last.bank) / 1e6 : 0, gameXah: v ? Number(v.G) / 1e6 : null, phase, hunters: last && s && s.cfg ? s.cfg.pub.seats.length : 0,
      leader: s && s.node ? s.node.leaderId : null, coordinator: this.coordinator(), skips: this.stats.observeSkips, ...hl,
      ...(() => { const w = last && last.status === ST.OPEN && v && Number.isInteger(v.ledger) ? windowInfo(last.deadline, v.ledger, this.ops, this.lobbyMs, this.verifyMs, last.seats, last.mode) : null; const gi = this.gateNow(w);   // t2656: cluster.gate (primary for clients) + next leader; ALWAYS present (idle / lobby with leader:null / hunt)
        const g = this.salesGateNow(gi); if (g && last && last.status === ST.OPEN) return { ...gi, ...(w ? { window: w } : {}), sellable: false, windowReason: g.reason, salesGate: g.code };   // t2656: node-side gate (switch)
        return { ...gi, ...(w ? { window: w, sellable: w.sellable, ...(w.reason ? { windowReason: w.reason } : {}) } : {}) }; })(),   // t2400c5f2b4c: window left for a hunt + English reason
      ...(this.L().publicOnly ? (() => { const c = this.coord(); return { lead: { ok: c.leaderOk, coordinator: c.id, ...(c.why ? { why: c.why } : {}), publicNodes: [...new Set([this.id, ...(this.ids || []), ...this.net.connected()])].filter(i => this.LV().ok(i)).sort((x, y) => x - y) } }; })() : {}),   // t2656: client picks a public entry node
      refunds: this.refundsList(), connectSpreadMs: spreadMsFor(last ? last.seats : 0),   // t2656 (Игра t2655 (2)(3))
      ...this.dlnInfo(v, last, s, hl),   // t2641 hole 6: ledgersToDln (+ dlnAlert)
      ...(s && phase === 'lobby' && this.lobbyBase(s) != null ? { leftMs: Math.max(0, this.lobbyMs - (Date.now() - this.lobbyBase(s))) } : {}), ...(s && this.verifyLeft(s) > 0 ? { verifyLeftMs: this.verifyLeft(s) } : {}),
      ...(s ? this.timesOf(s) : { serverNow: Date.now() }), ...(Number.isFinite(hl.leftMs) ? { huntEndsAt: Date.now() + hl.leftMs } : {}) };   // t2283; t2721: absolute epoch-ms times
  }
  gateNow(w = null) { try { return gateOf({ coord: this.coord(), selfId: this.id, ids: this.ids || [], connected: this.net.connected(), info: i => this.LV().info(i), urls: this.urls || {}, window: w, quorum: this.quorum }); } catch (e) { return { gate: { ok: false, code: 'leader', reason: 'gate error' }, nextLeader: null, nextLeaderUrl: null, nextLeaderPublicOk: false }; } }
  // node-side sales gate (settings lead.salesGate + publicOnly): sellable=false with the gate reason whenever cluster.gate is not ok
  // t2656 (Игра t2655 (3)): per-seat ticket refunds of paid seats that never joined (R rows, game.requireJoinFromSid sessions only).
  //   state 'pending' until the session is gone from the ledger after this node's hunt finished ('paid'); txHash = this node's own accepted R
  //   submission if it had one (another node may have settled it: then null and the client finds the rshunt -> wallet payment of that R).
  refundsList() { const out = [];
    try { for (const s of [...this.sessions.values()].sort((a, b) => b.sid - a.sid).slice(0, 5)) {
      const n = s.node, w = n && n.world; if (!w || !(w.refundNoJoinDrops > 0) || !n.result || !w.h || !w.h.room) continue;
      const late = new Set([...w.h.room.latePaid, ...(w.h.room.noDock || [])]), seats = (s.cfg && s.cfg.pub && s.cfg.pub.seats) || [];
      for (const [idx, d] of n.result.rows) { const st = seats.find(x => x.idx === idx); if (!st || !late.has(st.address)) continue;
        const ok = s.rTx && s.rTx.hash && (s.rTx.ok === true || /^tes/.test(String(s.rTx.engine_result || s.rTx.engine || '')));
        out.push({ sid: s.sid, address: st.address, drops: String(d), amountXah: Number(d) / 1e6, txHash: ok ? s.rTx.hash : null, state: s.phase === 'done' ? 'paid' : 'pending', reason: 'no-join' }); } }
    } catch {} return out; }
  salesGateNow(gi = null) { try { if (!this.L().salesGate || !this.L().publicOnly) return null; const g = (gi || this.gateNow()).gate; if (g.ok) return null; if (g.code === 'playable') return null; return { code: g.code, reason: g.reason }; } catch { return null; } }
  leadHealth() { const c = this.coord(); return { cfg: this.L(), coordinator: c.id, leaderOk: c.leaderOk, why: c.why, eligible: this.LV().snapshot([...new Set([this.id, ...(this.ids || []), ...this.net.connected()])].sort((a, b) => a - b)), order: this.leadOrder(), gate: this.gateNow(), salesGate: this.salesGateNow(), stats: this.LS() }; }
  // t2641 hole 6 (node pkg B, read-only): the hook refuses R after DLN ('too late, use refund') -> F refunds every ticket and the loot goes back to G.
  // /health + /api/hunt-room get ledgersToDln (DLN - validated ledger; null without a DLN, e.g. a WIN session before its first ticket) and, for a
  // CLOSED session with seats (hunt running or R not settled yet), dlnAlert when the ledgers left minus the hunt still to run (in ledgers) drop
  // below ops.dlnAlertLedgers (default 60 = ~4 min). The alert is also logged once per sid ('ALERT dln'). No hook change, no tx, no SetHook.
  dlnInfo(v, last, s = null, hl = {}) {
    if (!v || !last || !Number.isInteger(last.deadline) || !Number.isInteger(v.ledger)) return {};
    const left = last.deadline - v.ledger, out = { ledgersToDln: left };
    // t2853 watchdog: a paid session (OPEN or CLOSED, seats > 0) still on the ledger ops.fOverdueLedgers (default 150 ~ 10 min) past its DLN = no F/R landed
    if (last.seats > 0 && last.mode !== 1 && left < 0 && -left >= this.fOverdueLedgers()) out.fOverdue = { sid: v.lastSid, ledgersPast: -left, status: last.status, seats: last.seats, fSent: !!(s && s.FTx && s.FTx.submitted), fResult: s && s.FTx ? (s.FTx.engine_result || s.FTx.refused || null) : null };
    if (last.status !== ST.CLOSED || !(last.seats > 0)) return out;
    const per = Number.isInteger(this.ops.ledgerMs) && this.ops.ledgerMs > 0 ? this.ops.ledgerMs : 4000, lim = Number.isInteger(this.ops.dlnAlertLedgers) ? this.ops.dlnAlertLedgers : 60;
    const huntL = Number.isFinite(hl.leftMs) ? Math.ceil(hl.leftMs / per) : 0, margin = left - huntL;
    if (margin >= lim) return out;
    const r = s && s.rTx, why = left < 0 ? 'past DLN: R will be refused, F refunds the tickets' : huntL > 0 ? 'hunt may end too close to DLN' : 'R not settled and DLN is near';
    out.dlnAlert = { sid: v.lastSid, ledgersLeft: left, huntLedgers: huntL, margin, limit: lim, rSent: !!(r && (r.submitted || r.ok)), why };
    const key = v.lastSid + '|' + (left < 0 ? 'late' : 'near'); if (this.dlnAlerted !== key) { this.dlnAlerted = key; this.ev('ALERT dln', v.lastSid, why, 'ledgersLeft', left, 'huntLedgers', huntL); }
    return out;
  }
  nextPollMs() {
    const slow = Number.isInteger(this.pollSlowMs) ? this.pollSlowMs : 5000, v = this.view;
    if (!v || !v.last || lapsedEmpty(v, v.last)) return Math.max(this.pollMs, slow);
    const s = this.sessions.get(v.lastSid), cur = v.last;
    if (cur.seats > 0 || (s && s.phase !== 'lobby' && s.phase !== 'gone')) return this.pollMs;
    if (Number.isInteger(cur.deadline) && Number.isInteger(v.ledger) && v.ledger > cur.deadline - 20) return this.pollMs;
    return Math.max(this.pollMs, slow);
  }
  ev(...a) { this.events.push([Date.now(), ...a]); this.log(...a); }
  huntLog() { return this.hl ||= createHuntLog({ log: (...a) => this.log(...a), id: this.id }); }   // t2715
  start() {
    // t2771 (Lexx 23:14): slower session polling while nothing waits on K/F: no session or an empty lobby -> pollSlowMs (default 5 s); a lobby with seats,
    // the K/bonus/start phases, a running hunt and any session past its deadline keep pollMs (2 s), so K and F are not delayed.
    const loop = async () => { if (this.stopped) return; try { await this.poll(); } catch (e) { this.ev('poll error', e.message); } this.timer = setTimeout(loop, this.nextPollMs()); };
    this.timer = setTimeout(loop, this.pollMs);
    this.kTimer = setInterval(() => this.kTick().catch(e => this.ev('k tick error', e.message)), this.kTickMs());   // t2834 (b): K + presence timer
    if (this.funder) this.fundTimer = setInterval(() => this.fundTick().catch(e => this.ev('fund error', e.message)), this.fundMs || 60_000);
  }
  // t1972: automatic node top-up (roster hook v2). Only the coordinator (leader of ops) triggers; one Invoke per due slot, each sent once
  // through this node's own relayer (it pays only the fee); the hook decides the amount and enforces every cap. NodeFunder rate-limits per slot.
  async fundTick() {
    if (this.stopped || !this.funder || this.funding || (!this.funder.selfPub && !this.isCoord())) return [];   // t2014u: self mode = every node, for itself
    this.funding = true;
    try {
      if (this.funder.rosterSource) this.funder.setRoster(await this.funder.rosterSource());
      const due = await this.funder.due(), out = [];
      for (const d of due) {
        const signed = await this.relayer.prepare({ ...d.invoke, NetworkID: this.networkId }), r = await this.relayer.submit(signed);
        this.ev('top-up invoke', d.slot, d.address, d.balance, r.submitted ? 'submitted ' + r.engine_result : r.refused);
        out.push({ slot: d.slot, address: d.address, hash: signed.hash, ...r });
      }
      return out;
    } finally { this.funding = false; }
  }
  stop() { this.stopped = true; clearTimeout(this.timer); clearInterval(this.fundTimer); clearInterval(this.kTimer); for (const s of this.sessions.values()) s.node && s.node.stop(); }
  // t2651 audit #1 (H1b): the session coordinator pays O/K/B/F fees -> lowest-id ROSTER node whose wallet holds >= ops.sessCoordMinDrops (default 1.5 XAH,
  // under the 3 XAH top-up floor so it does not flap at every top-up). Balances come from the lease-ops cache (same ledger reads on every node, <= 2 min old);
  // nothing known / nobody funded -> lowest id (the old rule). Signers accept op? from this coordinator OR the old lowest id (mixed versions during a rollout).
  legacyCoordinator() { return Math.min(this.id, ...this.net.connected()); }
  // t2656: tolerant accessors (tests drive SessionManager.prototype methods on plain objects without the constructor)
  L() { return this.lead || (this._leadOff ||= leadCfg()); }
  LV() { return this.leadView || (this._lvOff ||= new LeadView({ selfId: this.id })); }
  LS() { return this.leadStats || (this._lsOff ||= { gossipOut: 0, gossipIn: 0, presIn: 0, kHeld: 0, startHeld: 0, startRefused: 0, stepDowns: 0 }); }
  coordinator() { return this.coord().id; }
  // t2656: coord() = { id, leaderOk, why }. publicOnly off -> exactly the t2651 rule (leaderOk always true).
  coord() { const legacy = this.legacyCoordinator(), ids = [this.id, ...this.net.connected()];
    const min = Number.isInteger(this.ops.sessCoordMinDrops) ? this.ops.sessCoordMinDrops : 1_500_000;
    const funded = typeof this.walletOf !== 'function' ? (i => i === legacy) : (i => { let v = null; try { v = this.slotOf(i) != null ? this.walletOf(i) : null; } catch {} return v != null && v >= min; });
    return pickCoordinator({ ids, funded, eligible: i => this.LV().ok(i), legacy, publicOnly: this.L().publicOnly }); }
  eligible(i) { return !this.L().publicOnly || this.LV().ok(i); }
  leadOrder() { return leadOrder(this.ids || [this.id, ...this.net.connected()], i => this.eligible(i)); }
  presentCount(sid) { const m = (this.pres ||= new Map()).get(sid); if (!m) return 0; const t = Date.now(); let n = 0; for (const r of m.values()) if (t - r.at <= presFresh(this.L())) n++; return n; }   // t2758: fresh > 2 gossip cycles (was == gossipMs)
  ledgerHealthy(maxAgeMs = 60_000) {
    if (!this.tickets) return true;
    return !!(this.view && Number.isInteger(this.view.ledger) && Number.isFinite(this.viewAt) && (Date.now() - this.viewAt) <= maxAgeMs);
  }
  gossip() {   // t2656: publicOk (+ ledgerHealthy in persistentMode) + live player sockets per sid, every gossipMs
    const t = Date.now(); if (this.gossipAt && t - this.gossipAt < this.L().gossipMs) return; this.gossipAt = t;
    const pub = typeof this.pubOk === 'function' ? this.pubOk() === true : false;
    const ok = this.persistentMode ? (pub && this.ledgerHealthy()) : pub;
    let p = {}; try { const m = typeof this.presence === 'function' ? this.presence() : null; if (m) for (const [sid, set] of m) p[sid] = [...set].slice(0, 32); } catch {}
    this.mergePres(this.id, p); this.LS().gossipOut++;
    let to = null; try { to = typeof this.tlsTo === 'function' ? this.tlsTo() : null; } catch {}
    try { this.net.broadcast(this.id, { t: 'tlsok', ok, ...(to ? { to } : {}), pres: p }); } catch {} }
  mergePres(from, p) { const t = Date.now(); if (!p || typeof p !== 'object') return;
    for (const [k, list] of Object.entries(p)) { const sid = Number(k); if (!Number.isInteger(sid) || !Array.isArray(list)) continue; const m = (this.pres ||= new Map()).get(sid) || new Map(); (this.pres ||= new Map()).set(sid, m);
      for (const a of list.slice(0, 32)) if (typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a)) m.set(a, { node: from, at: t }); }
    for (const sid of [...(this.pres ||= new Map()).keys()]) if (this.view && Number.isInteger(this.view.lastSid) && sid < this.view.lastSid - 2) (this.pres ||= new Map()).delete(sid); }
  isCoord() { return this.coordinator() === this.id && this.net.connected().length + 1 >= this.quorum; }
  sess(sid) { if (!this.sessions.has(sid)) this.sessions.set(sid, { sid, phase: 'lobby', seenAt: Date.now(), acks: new Set(), ackedTo: null }); return this.sessions.get(sid); }
  // t2283 (settings-gated): lobbyFrom 'firstTicket' -> the lobby clock starts at the first seat seen on the ledger (DO: 90 s from the
  // first ticket); default 'open' = t2249 (from the moment this node first saw the session).
  lobbyBase(s) { return this.lobbyFrom === 'firstTicket' ? (s.firstSeatAt || null) : s.seenAt; }
  lobbyOver(s, v, slack = 0) { if (!v) return false; if (v.seats >= v.cap) return true; const b = this.lobbyBase(s); return b != null && Date.now() - b >= this.lobbyMs - slack; }
  // t2283: hunt config game options for a sid; volleyPlanOnJoin switches on at a session boundary (sid >= volleyPlanFromSid) on every node
  // t2639 hole 2 (captain «Ставь все 8 исправлений»): lateWaitMs ON by default = 120 s of HUNT time. NOT hash-neutral (it ends an empty hunt whose paid
  // seats never entered; an old node keeps it open) -> switch on strictly between sessions, on ALL nodes at once. Switches (cluster settings, game.*):
  //   game.lateWaitMs: 0           -> OFF (install the package with this set first, flip later);  a number -> that many ms
  //   game.lateWaitFromSid: N      -> the 120 s default applies only to sid >= N (a session boundary every node sees the same)
  gameFor(sid) {
    let g = this.game || {};
    if (g.lateWaitMs === undefined && Number.isInteger(g.lateWaitFromSid) && sid >= g.lateWaitFromSid) g = { ...g, lateWaitMs: LATE_WAIT_DEFAULT_MS };
    // t2656: game.requireJoinFromSid N -> from sid N every seat enters only by its own signed _join (core requireJoin, NOT hash-neutral: session
    // boundary on every node), and R pays the ticket back to every paid seat that never joined (refundNoJoinDrops, engine payouts)
    if (Number.isInteger(g.requireJoinFromSid) && sid >= g.requireJoinFromSid) { const rd = Number.isInteger(g.refundNoJoinDrops) ? g.refundNoJoinDrops : Number(this.tickets && this.tickets.ticketDrops) || 10_000_000; g = { ...g, requireJoin: true, refundNoJoinDrops: rd }; }
    { const { requireJoinFromSid, ...rest } = g; g = rest; }   // t2651 bundle: OFF unless settings set game.lateWaitMs or game.lateWaitFromSid (install hash-neutral; Lexx 19:38)
    return Number.isInteger(this.volleyPlanFromSid) && sid >= this.volleyPlanFromSid ? { ...g, volleyPlanOnJoin: true } : g;
  }
  // t2283: verify window (DO: 20 s 'checking' after sales close) before the coordinator proposes the start; 0 = t2249
  // t2721 (Lexx 08:40): ABSOLUTE times (epoch ms, this node's wall clock) next to the relative *Ms fields; view only (not hashed, not journaled).
  //   lobbyEndsAt  = lobby base + lobbyMs (base: first ticket or first sight, per lobbyFrom); verifyEndsAt = closedAt + verifyMs while the verify window runs;
  //   startAt      = earliest hunt start = verifyEndsAt once closed, else lobbyEndsAt + kLandMs + verifyMs (estimate: a full room closes earlier, the join gate may hold longer).
  // t2723 (Lexx 09:52, Игра): startAt now includes the K LANDING delay. Chain (this file): lobbyOver (lobbyMs, -slackMs 3 s once coordAsk) -> coordinator propose('K') -> >= M node signatures ->
  //   Invoke validated on a ledger (ops.ledgerMs 4000 default, ops-policy.mjs DEFAULT_OPS; 1-2 ledgers) -> next poll (pollMs 500) sees ST.CLOSED -> closedAt (tick, 'sales closed on ledger').
  //   There is no constant for it in code; kLandMs = this.ops.kLandMs (optional setting) else 10 s, measured live: S120 ticket 07:40:50 -> K 07:42:30 (lobby 90 s => K landed ~10 s late), S121 ~18 s.
  //   Once K is pending (lobby over, not closed yet) the estimate never lies in the past: kAt = max(lobbyEnd + kLandMs, now).
  kLandMs() { const k = this.ops && this.ops.kLandMs; return Number.isInteger(k) && k >= 0 && k <= 120000 ? k : 10_000; }
  timesOf(s) {
    const now = Date.now(), out = { serverNow: now }; if (!s || s.node || s.phase === 'running') return out;   // running hunt: only serverNow (+ huntEndsAt in summary)
    const b = this.lobbyBase(s), vl = this.verifyLeft(s), kl = this.kLandMs();
    if (b != null) out.lobbyEndsAt = b + this.lobbyMs;
    if (vl > 0) out.verifyEndsAt = s.closedAt + this.verifyMs;
    if (vl > 0) out.startAt = out.verifyEndsAt; else if (s.closedAt) out.startAt = s.closedAt; else if (b != null && (s.kHeld || this.kOverdue(s, b, now)) && now >= b + this.lobbyMs) { Object.assign(out, heldView({ held: s.kHeld || { code: 'k-submit', reason: 'K not on the ledger within kLandMs', since: b + this.lobbyMs + kl }, lobbyEndAt: b + this.lobbyMs, now, deadline: s.view && s.view.deadline, stallMs: Number.isInteger(this.L().stallMs) ? this.L().stallMs : undefined })); }   // t2758: K held -> fixed state, no countdown
    else if (b != null) { out.kLandMs = kl; out.startAt = Math.max(b + this.lobbyMs + kl, now) + (this.verifyMs > 0 ? this.verifyMs : 0); }
    return out;
  }
  // t2834 (b): lobby over + kLandMs passed, sales still OPEN with seats, K not seen -> the fixed k-submit view at once (no now+verify countdown in between)
  kOverdue(s, b, now) { const c = s.view; return !s.closedAt && !!c && c.status === ST.OPEN && c.seats > 0 && now >= b + this.lobbyMs + this.kLandMs(); }
  verifyLeft(s) { return this.verifyMs > 0 && s.closedAt ? Math.max(0, this.verifyMs - (Date.now() - s.closedAt)) : 0; }
  // t2283 observability: compact hunt-core view for /health (read-only; short addresses; no keys)
  coreSummary() {
    const v = this.view || null, s = v && v.lastSid && this.sessions.has(v.lastSid) ? this.sessions.get(v.lastSid) : [...this.sessions.values()].pop();
    if (!s) return null;
    const out = { sid: s.sid, phase: s.phase, firstSeatAt: s.firstSeatAt || null, closedAt: s.closedAt || null, firstSeatSrc: s.firstSeatSrc || null, closedSrc: s.closedSrc || null, verifyLeftMs: this.verifyLeft(s), volleyPlanOnJoin: !!this.gameFor(s.sid).volleyPlanOnJoin };
    const n = s.node; if (!n) return out;
    out.node = { role: n.role || null, term: n.term ?? null, leader: n.leaderId ?? null, journal: n.journal ? n.journal.length : null, commit: n.commitSeq ?? null, lag: n.journal && n.commitSeq != null ? n.journal.length - n.commitSeq : null };
    const h = n.world && n.world.h, room = h && h.room; if (!room) return out;
    const peers = [...room.peers.values()], short = a => String(a).slice(0, 6) + '…' + String(a).slice(-4);
    const tr = [...room.treasures.values()];
    out.hunt = { phase: room.phase, tick: room.tick, endReason: room.endReason || null, hunters: peers.filter(p => p.role === 'hunter').length,
      alive: peers.filter(p => p.alive && !p.dead).length, dead: room.dead ? room.dead.size : 0,
      players: peers.slice(0, 32).map(p => [short(p.address), p.hp, p.max, p.role, p.alive ? 1 : 0, p.cargo || 0, p.authority && p.authority.volleyCounts ? 1 : 0]),
      guards: { alive: tr.reduce((a, t) => a + (t.coins > 0 ? (t.guards | 0) : 0), 0), treasures: tr.length, open: tr.filter(t => t.coins > 0).length },
      roamers: room.roamers ? { total: room.roamers.length, alive: room.roamers.filter(r => !r.deadUntil).length } : null };
    return out;
  }

  // ---------- generic signed op: propose (coordinator) / check + sign (every node) / relay (coordinator) ----------
  setSlots({ keyIndex, slotOf, roster, quorum }) { this.keyIndex = keyIndex; this.slotOf = slotOf; this.roster = roster; if (quorum) this.quorum = quorum; }
  pkey(op, sid, body) { return op + ':' + sid + ':' + body.toString('hex'); }
  async propose(op, sid, body) {
    if (this.persistentMode) return null;
    if (this.observe) { this.stats.observeSkips++; return; }
    const k = this.pkey(op, sid, body); let p = this.props.get(k);
    if (!p) { p = { op, sid, body, sigs: new Map(), sentAt: 0 }; this.props.set(k, p); }
    if (!p.sigs.has(this.id)) { const why = await this.check(op, sid, body); if (why) { this.ev('own check refuses', op, sid, why); return; } if (this.keyIndex != null) p.sigs.set(this.id, signResult(this.key.priv, this.keyIndex, opDigest(this.tickets.pool, op, sid, body))); }
    this.net.broadcast(this.id, { t: 'op?', op, sid, body: body.toString('hex') });
    await this.relay(p);
  }
  async relay(p) {   // >= quorum signatures -> Invoke, signed locally by this node's relayer key; resent after resendMs if not yet effective
    const { op, sid, body } = p;
    if (p.sigs.size >= this.quorum && !p.relaying && Date.now() - p.sentAt > this.resendMs) {
      p.sentAt = Date.now(); p.relaying = true;
      try {
      const inv = buildOpInvoke({ relayer: this.relayer.address, poolAddress: this.tickets.poolAddress, op, sid, extra: opParams(op, body), sigs: [...p.sigs.values()].slice(0, this.quorum), networkId: this.networkId });
      const signed = await this.relayer.prepare(inv), r = await this.relayer.submit(signed);
      p.tx = { hash: signed.hash, ...r }; this.ev(op + ' invoke', sid, 'sigs', p.sigs.size, r.submitted ? 'submitted ' + r.engine_result : r.refused);
      if (op === 'K' && this.sessions.has(sid)) { const ss = this.sessions.get(sid); ss.kLast = { at: Date.now(), submitted: !!r.submitted, why: r.submitted ? String(r.engine_result || '') : String(r.refused || '') };
        if (!r.submitted && /ledger read failed|rate ?limit|timeout|quota/i.test(ss.kLast.why)) p.sentAt = Date.now() - this.resendMs + 10_000; }   // t2771: retry K ~10 s after a read error (was resendMs 60 s)
      if (op === 'O') this.openTx = p.tx; else if (this.sessions.has(sid)) this.sessions.get(sid)[op + 'Tx'] = p.tx;
      } finally { p.relaying = false; }
    }
  }
  async check(op, sid, body) {
    const v = op === 'K' && this.view && Number.isFinite(this.viewAt) && Date.now() - this.viewAt <= this.kViewMs() ? this.view : await this.tickets.opsView(),   /* t2834 (b): K check on the polled view when <= kViewMaxAgeMs old */ s = sid === v.lastSid ? v.last : await this.tickets.session(sid);
    if (op === 'O') return this.openUntilSid != null && sid > this.openUntilSid ? 'sales end after sid ' + this.openUntilSid : checkOpen(v, sid, body, this.ops);
    if (op === 'B') return checkBonus(v, sid, body, s);
    if (op === 'K') { if (body.length) return 'body'; const me = this.sess(sid); return checkClose(s, this.lobbyOver(me, s, me.coordAsk ? this.slackMs : 0), v, this.ops); }
    return 'op not allowed: ' + op;
  }
  rRankDelay(nd) {   // t2641 audit #1: a follower waits (its rank among the OTHER roster nodes) x ops.rRankMs after the leader, so one node submits first
    const L = nd.leaderId, ids = (this.ids || []).filter(i => i !== L && this.slotOf(i) != null).sort((a, b) => a - b), rank = Math.max(0, ids.indexOf(this.id)) + 1;
    return rank * (Number.isInteger(this.ops.rRankMs) ? this.ops.rRankMs : 30_000);
  }
  async rFunded() {   // t2641 audit #1: own relayer wallet >= ops.rMinDrops (default 3 XAH): this.walletOf (t2651) else read-only account_info, cached 30 s; unknown = not funded
    const t = Date.now(); if (this.rFund && t - this.rFund.at < 30_000) return this.rFund.ok;
    const min = Number.isInteger(this.ops.rMinDrops) ? this.ops.rMinDrops : 3_000_000;
    let ok = false; try { if (typeof this.walletOf === 'function') { const v = this.walletOf(this.id); ok = v != null && v >= min; } } catch {}   // t2651 walletOf (lease-ops cache, read-only) first; a miss/low value falls through to a fresh account_info
    if (!ok) try { const r = await this.tickets.rpc('account_info', { account: this.relayer.address, ledger_index: 'validated' }); ok = Number(r.account_data.Balance) >= min; } catch {}
    this.rFund = { at: t, ok }; return ok;
  }
  // t2853 (F replay b2): after the deadline the bank hook rejects R ('too late, use refund', bank-hook-v076.c:684), so a hunt that is still
  // 'running' (stalled leader / lost quorum, node.finished never set) can no longer pay out. Do not hold F for it beyond ops.fRunGraceLedgers
  // (default 4, 2..50) ledgers past the deadline; before that (and for a finished hunt or a non-running session) the rule is unchanged.
  fOverdueLedgers() { const n = this.ops && this.ops.fOverdueLedgers; return Number.isInteger(n) && n >= 10 && n <= 2000 ? n : 150; }
  fRunGraceLedgers() { const n = this.ops && this.ops.fRunGraceLedgers; return Number.isInteger(n) && n >= 2 && n <= 50 ? n : 4; }
  fRunOk(s, v, cur) { return s.phase !== 'running' || !!(s.node && s.node.finished) || (Number.isInteger(cur.deadline) && v.ledger > cur.deadline + this.fRunGraceLedgers()); }
  fBackupLedgers() { const n = this.ops && this.ops.fBackupLedgers; return Number.isInteger(n) && n >= 2 && n <= 100 ? n : 8; }
  fBackupRank() { const c = this.coordinator(), ids = (this.ids || []).filter(i => i !== c && typeof this.slotOf === 'function' && this.slotOf(i) != null).sort((a, b) => a - b); const r = ids.indexOf(this.id); return r < 0 ? ids.length + 1 : r + 1; }
  async relayUnsigned(op, sid) {   // 'F' needs no signature
    if (this.observe) { this.stats.observeSkips++; return { submitted: false, refused: 'observe' }; }
    const signed = await this.relayer.prepare(buildOpInvoke({ relayer: this.relayer.address, poolAddress: this.tickets.poolAddress, op, sid, sigs: [], networkId: this.networkId }));
    const r = await this.relayer.submit(signed); this.ev(op + ' invoke', sid, r.submitted ? 'submitted ' + r.engine_result : r.refused); return r;
  }

  // t2834 (captain 23:53 via Lexx, sid 126/127 sim t2833 s3c/s6): (b) K and presence on their OWN timer with a short RPC budget, so a slow
  // poll (rate-limited RPC: 5-12 s per poll) can neither delay K nor make timesOf() fall back to now+verify (the 20->18->20 startAt loop).
  //   kTick every ops.kTickMs (default 1000 ms): gossip() (presence; no RPC) + kStep() on the LAST polled view (ledger index advanced by wall time).
  //   kStep = the t2656/t2758/t2771 K logic moved out of pollSession unchanged in its gates; propose('K') runs under ops.kRpcBudgetMs (default 5000 ms),
  //   at most one K attempt in flight per sid; K retry after a read error stays ~10 s (t2771) and is now driven by the 1 s tick, not by the poll.
  //   k-submit kHeld keeps its first 'since' (it is no longer cleared and re-created on every poll); leader/presence holds clear on go as before.
  kTickMs() { const k = this.ops && this.ops.kTickMs; return Number.isInteger(k) && k >= 250 && k <= 5000 ? k : 1000; }
  kRpcMs() { const k = this.ops && this.ops.kRpcBudgetMs; return Number.isInteger(k) && k >= 1000 && k <= 30000 ? k : 5000; }
  kViewMs() { const k = this.ops && this.ops.kViewMaxAgeMs; return Number.isInteger(k) && k >= 0 && k <= 20000 ? k : 6000; }
  ledgerMsOps() { const m = this.ops && this.ops.ledgerMs; return Number.isInteger(m) && m > 0 ? m : 4000; }
  budget(p, ms, what) { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(what + ' rpc budget ' + ms + ' ms')), ms); if (t && t.unref) t.unref(); })]).finally(() => clearTimeout(t)); }
  viewNow(v) {   // the last polled view with the validated ledger advanced by wall time since the poll began (window checks only)
    const at = v && Number.isFinite(v.ledgerAt) ? v.ledgerAt : this.viewAt; if (!v || !Number.isInteger(v.ledger) || !Number.isFinite(at)) return v;
    const d = Math.max(0, Math.floor((Date.now() - at) / this.ledgerMsOps())); return d ? { ...v, ledger: v.ledger + d } : v; }
  async kTick() {
    if (this.persistentMode) { try { this.gossip(); } catch {} return; }
    if (this.stopped || this.kTicking) return; this.kTicking = true;
    try {
      try { this.gossip(); } catch {}   // presence: own timer (gossip() self-limits to gossipMs)
      const v = this.view; if (!v || !v.last || !Number.isInteger(v.lastSid)) return;
      const s = this.sessions.get(v.lastSid); if (!s || s.phase !== 'lobby' || !s.view) return;
      this.lobbyClock(s, s.view, v, true);
      await this.kStep(s, s.view, this.viewNow(v));
    } finally { this.kTicking = false; }
  }
  async kStep(s, cur, v) {
    if (s.kBusy || s.phase !== 'lobby' || !cur || cur.status !== ST.OPEN) return; s.kBusy = true;
    try {
      if (this.isCoord() && cur.seats > 0 && this.lobbyOver(s, cur) && !checkClose(cur, true, v, this.ops)) {
        // t2656: no K without a public leader, and (presenceGate) not before min(minJoin, seats) paid seats hold a live socket somewhere in the mesh.
        // A lobby whose players never connect stays open; at its deadline F refunds every ticket (hook, no leader needed).
        const c = this.coord(), present = this.presentCount(s.sid), b = this.lobbyBase(s), lobbyEndAt = b != null ? b + this.lobbyMs : null;
        const g = kGate({ cfg: this.L(), leaderOk: c.leaderOk, leaderWhy: c.why, present, seats: cur.seats, lobbyEndAt, now: Date.now(), requireJoin: this.gameFor(s.sid).requireJoin === true });   // t2758: bounded presence wait
        if (!g.go) { if (!s.kHeld || s.kHeld.code !== g.code) { s.kHeld = { code: g.code, reason: g.reason, since: Date.now() }; s.kHeldWhy = g.code; this.LS().kHeld++; this.ev('K held', s.sid, g.reason); } else s.kHeld.reason = g.reason; }
        else {
          if (g.code && s.kGoWhy !== g.code) { s.kGoWhy = g.code; this.ev('K', s.sid, g.reason); }
          if (s.kHeld && s.kHeld.code !== 'k-submit') s.kHeld = null;   // t2834: k-submit stays fixed until K is on the ledger
          s.kGoAt ||= Date.now();
          if (!s.kPending) {   // t2834 (b): one K attempt in flight; the caller waits at most kRpcBudgetMs
            s.kPending = Promise.resolve().then(() => this.propose('K', s.sid, Buffer.alloc(0))).catch(e => { s.kLast = { at: Date.now(), submitted: false, why: String(e && e.message || e).slice(0, 160) }; }).finally(() => { s.kPending = null; });
          }
          try { await this.budget(s.kPending || Promise.resolve(), this.kRpcMs(), 'K'); } catch (e) { if (!s.kLast || !s.kLast.submitted) s.kLast = { at: Date.now(), submitted: false, why: e.message }; }
        } }   // t2120i: no K near DLN
      // t2771 (sid 126): kGate passed but K not on the ledger within kLandMs (submit refused / read failed / not validated) -> fixed k-submit state, no moving startAt
      if (s.phase === 'lobby' && cur.status === ST.OPEN && cur.seats > 0 && !s.kGoAt && this.lobbyOver(s, cur) && !checkClose(cur, true, v, this.ops)) {   // t2771: followers see the same fixed state
        const b0 = this.lobbyBase(s), g0 = kGate({ cfg: this.L(), leaderOk: this.coord().leaderOk, leaderWhy: null, present: this.presentCount(s.sid), seats: cur.seats, lobbyEndAt: b0 != null ? b0 + this.lobbyMs : null, now: Date.now(), requireJoin: this.gameFor(s.sid).requireJoin === true });
        if (g0.go && !s.kHeld) s.kGoAt = Date.now(); }
      if (s.phase === 'lobby' && cur.status === ST.OPEN && cur.seats > 0 && s.kGoAt && !s.kHeld && Date.now() - Math.max(s.kGoAt, (this.lobbyBase(s) ?? 0) + this.lobbyMs) >= this.kLandMs()) {
        const kl = s.kLast, reason = kl && !kl.submitted ? 'K submit failed: ' + kl.why : kl ? 'K submitted (' + kl.why + ') but not on the ledger yet' : 'K not on the ledger within kLandMs';
        const b1 = this.lobbyBase(s), since = b1 != null ? Math.max(s.kGoAt, b1 + this.lobbyMs) + this.kLandMs() : Date.now();   // t2834: deterministic since (ledger lobby clock)
        s.kHeld = { code: 'k-submit', reason: reason.slice(0, 200), since: Math.min(since, Date.now()) }; s.kHeldWhy = 'k-submit'; this.LS().kHeld++; this.ev('K held', s.sid, 'k-submit', s.kHeld.reason); }
      else if (s.phase === 'lobby' && s.kHeld && s.kHeld.code === 'k-submit' && s.kLast) { const kl = s.kLast; s.kHeld.reason = (!kl.submitted ? 'K submit failed: ' + kl.why : 'K submitted (' + kl.why + ') but not on the ledger yet').slice(0, 200); }
    } finally { s.kBusy = false; }
  }
  // t2834 (a): the lobby clock (firstSeatAt -> lobbyEndsAt/leftMs/startAt, lobbyOver, K gate) and closedAt (verify window, start gate) come from the
  //   LEDGER, not from the moment this node's poll happened to see them, so every node shows and acts on the same instant (sim t2833 s3c: 2.7/14.4/7.6 s).
  //   firstSeatAt: bank v0.7.6 anchors DLN = first-ticket ledger + W (hook line 859) -> L1 = deadline - W (W = the session's window from mode 1 when seen,
  //     else ops.windowLedgers, the W every node checked at O). Until L1's close_time is read: estimate readAt - (validated - L1 + 0.5) x ledgerMs (never later
  //     than the local first sight). close_time read (rpc 'ledger', read-only, kRpcBudgetMs, retried every 3 s, max 20) -> firstSeatAt = close_time (ms).
  //   closedAt: first ledger in (last ledger seen OPEN, ledger seen CLOSED + 2] whose session state is CLOSED (= the K ledger, <= 10 reads), its close_time.
  //   Xahau close_time has 10 s resolution: the shared value may differ from the real instant by up to ~5 s, but it is the SAME on every node.
  //   Legacy DLN session (mode 0), implausible L1 or any read error -> the old local clock stays (src 'local'). /health huntCore: firstSeatSrc, closedSrc.
  winW(s) { if (Number.isInteger(s.winW) && s.winW > 0) return s.winW; const w = this.ops && this.ops.windowLedgers; return Number.isInteger(w) && w > 0 && w <= 20000 ? w : DEFAULT_OPS.windowLedgers; }
  async ledgerCloseMs(idx) {
    if (!this.tickets || typeof this.tickets.rpc !== 'function') throw new Error('no rpc');
    const r = await this.budget(this.tickets.rpc('ledger', { ledger_index: idx }), this.kRpcMs(), 'ledger'), l = r && (r.ledger || r), ct = Number(l && l.close_time);
    if (!Number.isFinite(ct) || ct <= 0) throw new Error('no close_time'); return (ct + 946684800) * 1000;
  }
  clockTry(s, key) { const t = Date.now(), st = (s.clk ||= {})[key] ||= { busy: false, at: 0, n: 0 }; if (st.busy || st.n >= 20 || t - st.at < 3000) return null; st.busy = true; st.at = t; st.n++; return st; }
  lobbyClock(s, cur, v, tickOnly = false) {
    if (!cur) return;
    if (cur.mode === 1 && Number.isInteger(cur.window) && cur.window > 0) s.winW = cur.window;
    if (!(cur.seats > 0)) return;
    const now = Date.now();
    if (!s.firstSeatAt) { if (tickOnly) return; s.firstSeatAt = now; s.firstSeatSrc = 'local'; s.firstSeenAt = now; this.ev('first seat', s.sid); }   // t2283 lobbyFrom firstTicket
    if (s.firstSeatSrc === 'ledger') return;
    const L1 = cur.mode === 2 && Number.isInteger(cur.deadline) ? cur.deadline - this.winW(s) : null;
    if (!Number.isInteger(L1) || L1 <= 0 || (cur.opened > 0 && L1 < cur.opened) || (v && Number.isInteger(v.ledger) && L1 > v.ledger + 2)) return;
    s.firstSeatLedger = L1;
    if (!tickOnly && s.firstSeatSrc === 'local' && v && Number.isInteger(v.ledger) && (Number.isFinite(v.ledgerAt) || Number.isFinite(this.viewAt))) {
      const est = (Number.isFinite(v.ledgerAt) ? v.ledgerAt : this.viewAt) - (Math.max(0, v.ledger - L1) + 0.5) * this.ledgerMsOps();   /* +0.5: the index is read on average half a ledger after it closed */ if (est < s.firstSeatAt) s.firstSeatAt = est; s.firstSeatSrc = 'ledger-est'; }
    const st = this.clockTry(s, 'first'); if (!st) return;
    this.ledgerCloseMs(L1).then(ms => {
      const t = Date.now(), seen = s.firstSeenAt || s.firstSeatAt || t, lo = seen - this.winW(s) * this.ledgerMsOps() * 1.5;
      if (ms > t + 15000 || ms < lo) { st.n = 99; this.ev('first seat ledger time implausible', s.sid, L1, new Date(ms).toISOString()); return; }
      s.firstSeatAt = ms; s.firstSeatSrc = 'ledger'; this.ev('first seat ledger time', s.sid, 'L' + L1, new Date(ms).toISOString());
    }, e => { s.clkErr = String(e && e.message || e).slice(0, 120); }).finally(() => { st.busy = false; });
  }
  closeClock(s) {
    if (s.closedSrc === 'ledger' || !this.tickets || typeof this.tickets.session !== 'function' || typeof this.tickets.rpc !== 'function') return;
    const hi = Number.isInteger(s.closedSeenLedger) ? s.closedSeenLedger + 2 : null; if (hi == null) return;
    const lo = Number.isInteger(s.lastOpenLedger) && s.lastOpenLedger < hi ? s.lastOpenLedger + 1 : hi - 9;
    const st = this.clockTry(s, 'close'); if (!st) return;
    (async () => {
      let Lc = null;
      for (let L = Math.max(lo, hi - 9); L <= hi; L++) { const x = await this.budget(this.tickets.session(s.sid, L), this.kRpcMs(), 'session@L'); if (x && x.status === ST.CLOSED) { Lc = L; break; } }
      if (Lc == null) { st.n = 99; return; }
      const ms = await this.ledgerCloseMs(Lc), t = Date.now();
      if (ms > t + 15000 || ms < (s.closedAt || t) - 120000) { st.n = 99; this.ev('K ledger time implausible', s.sid, Lc, new Date(ms).toISOString()); return; }
      s.closedAt = ms; s.closedSrc = 'ledger'; s.closedLedger = Lc; this.ev('K ledger time', s.sid, 'L' + Lc, new Date(ms).toISOString());
    })().catch(e => { s.clkErr = String(e && e.message || e).slice(0, 120); }).finally(() => { st.busy = false; });
  }

  async poll() {
    if (this.busy || this.stopped) return; this.busy = true;
    try {
      const t0 = Date.now(), v = await this.tickets.opsView(); this.view = v; this.viewAt = t0;   // t2834: viewAt = poll start (ledger-index clock estimate)
      this.gossip();   // t2656
      try { this.summary(); } catch {}   // t2641 hole 6: the 'ALERT dln' log fires even with nobody reading /health
      if (this.persistentMode) return;   // persistent sector: psCluster is sole owner of bank ops (O/R/F) and gameplay
      if (v.last && !this.sessions.has(v.lastSid)) { this.sess(v.lastSid).view = v.last; this.ev('session on ledger', v.lastSid, 'status', v.last.status, 'seats', v.last.seats + '/' + v.last.cap); }
      if (!v.last || lapsedEmpty(v, v.last)) {   // t2538: a lapsed EMPTY legacy session is passed by the next O (no F on empty sessions)
        if (!this.goneAt) this.goneAt = Date.now();
        let p = proposeOpen(v, this.ops);   // keep ONE body per sid while the nodes still accept it (DLN moves with the ledger)
        if (p && this.openProp && this.openProp.sid === p.sid && !checkOpen(v, p.sid, this.openProp.body, this.ops)) p = this.openProp; else this.openProp = p;
        if (this.autoOpen && p && (this.openUntilSid == null || p.sid <= this.openUntilSid) && this.isCoord() && Date.now() - this.goneAt >= this.ops.restMs) await this.propose(p.op, p.sid, p.body);   // t2120i: openUntilSid = one-shot sales (captain test)
      } else this.goneAt = 0;
      for (const s of this.sessions.values()) { await this.pollSession(s, v); if (s.closedAt && s.closedSrc === 'local' && s.phase !== 'gone') this.closeClock(s); }   // t2834: retry the K ledger time (3 s spacing)
    } finally { this.busy = false; }
  }
  async pollSession(s, v) {
    if (s.node && s.node.finished && !s.leadersDone && this.onHuntEnd) { s.leadersDone = true; try { this.onHuntEnd(s.sid, s.node.world); } catch (e) { this.ev('onHuntEnd error', e.message); } }   // t2290: leaders (display only)
    if (s.phase === 'gone' || s.phase === 'done') return;
    const cur = s.sid === v.lastSid ? v.last : await this.tickets.session(s.sid);
    if (!cur && s.phase !== 'running') { s.phase = 'gone'; return; }
    if (cur && cur.seats > 0 && cur.mode !== 1 && needsRefund(v, cur) && this.fRunOk(s, v, cur) && this.isCoord() && (!s.fAt || Date.now() - s.fAt > this.resendMs)) { s.fAt = Date.now(); s.FTx = await this.relayUnsigned('F', s.sid); return; }
    // t2771 backup F (Lexx 23:14): the coordinator has not landed F by deadline + rank x fBackupLedgers (default 8 ledgers ~ 30 s) -> the next ROSTER node
    // (this.slotOf set, not observe) submits F itself, staggered by rank like R (t2641). Only when needsRefund holds (ledger > deadline, seats > 0, OPEN/CLOSED)
    // and the session is not running (or its hunt finished). The session disappears from the ledger once F lands, so later backups find nothing; the hook rejects duplicates.
    if (cur && cur.seats > 0 && cur.mode !== 1 && needsRefund(v, cur) && this.fRunOk(s, v, cur) && !this.isCoord() && !this.observe
        && typeof this.slotOf === 'function' && this.slotOf(this.id) != null && v.ledger > cur.deadline + this.fBackupRank() * this.fBackupLedgers() && (!s.fAt || Date.now() - s.fAt > this.resendMs)) {
      s.fAt = Date.now(); this.ev('backup F', s.sid, 'rank', this.fBackupRank(), 'ledger', v.ledger, 'deadline', cur.deadline); s.FTx = await this.relayUnsigned('F', s.sid); return; }
    if (s.phase === 'lobby') {
      s.view = cur;
      this.lobbyClock(s, cur, v);   // t2834 (a): first-ticket clock from the ledger (same on every node)
      if (cur.status === ST.OPEN && cur.seats > 0 && !s.blockedLogged && this.lobbyOver(s, cur)) { const w = windowInfo(cur.deadline, v.ledger, this.ops, 0, 0, cur.seats); if (w && !w.canClose) { s.blockedLogged = true; this.ev('start blocked', s.sid, w.reason); } }   // t2400c5f2b4c: say why (K refused near DLN)
      if (cur.status === ST.OPEN && Number.isInteger(v.ledger)) s.lastOpenLedger = v.ledger;
      if (cur.status === ST.CLOSED) { s.phase = 'bonus'; s.closedAt = Date.now(); s.closedSrc = 'local'; s.closedSeenLedger = Number.isInteger(v.ledger) ? v.ledger : null; this.ev('sales closed on ledger', s.sid); this.closeClock(s); }   // t2834 (a): closedAt -> K ledger close_time
      else await this.kStep(s, cur, v);   // t2834 (b): same step also runs on its own timer (kTick), bounded by kRpcBudgetMs
    }
    if (s.phase === 'bonus') {
      const p = proposeBonus(v, s.sid, cur);
      if (!p) { s.phase = 'starting'; this.ev('treasure ready', s.sid, 'bank', Number(cur.bank) / 1e6, 'XAH'); }
      else if (this.isCoord()) await this.propose(p.op, p.sid, p.body);
    }
    if (s.phase === 'starting' || (s.phase === 'running' && this.isCoord())) {
      if (!s.cfg) {
        if (cur && cur.bonus === 0n && bonusAmount(v.G) > 0n) { s.phase = 'bonus'; return; }   // a node that saw no B yet waits for it
        const c = await this.tickets.huntConfig(s.sid, { game: this.gameFor(s.sid), relayer: this.relayer.address, networkId: this.networkId, mapDocks: this.mapDocks || null }); if (c.error) { this.ev('config not ready', s.sid, c.error); return; }
        s.cfg = c; this.ev('config', s.sid, c.cfgHash.slice(0, 12), 'seats', c.pub.seats.length, 'keys', Object.keys(c.pub.keys).length);
      }
      if (this.verifyLeft(s) > 0) return;   // t2283: verify window (only when verifyMs > 0)
      if (this.isCoord() && s.ackedTo === null && !s.node) {   // t2656: no start without a public leader / before players joined (or the join wait is over)
        const c = this.coord(), r = startReady({ cfg: this.L(), present: this.presentCount(s.sid), seats: s.cfg.pub.seats.length, closedAt: s.closedAt, verifyMs: this.verifyMs, now: Date.now() });
        if ((this.L().publicOnly && !c.leaderOk) || !r.ready) { if (s.startHeldWhy !== (c.leaderOk ? r.why : c.why)) { s.startHeldWhy = c.leaderOk ? r.why : c.why; this.LS().startHeld++; this.ev('start held', s.sid, s.startHeldWhy); } return; }
      }
      if (this.isCoord() && (s.ackedTo === null || s.ackedTo === this.id)) {
        s.ackedTo = this.id; s.acks.add(this.id);
        this.net.broadcast(this.id, { t: 'start?', sid: s.sid, cfgHash: s.cfg.cfgHash });   // repeated while running: late/lossy nodes join
        if (!s.node && s.acks.size >= this.quorum) this.launch(s, true);
      }
    }
    // t2124 stage 5: R is resent (fresh sequence) until the ledger drops the session; the hook settles once (2nd R: no session)
    // t2641 audit #1 (node pkg B): R is no longer leader-only / 6 tries. Anyone holding the verified invoke (the leader, or a FUNDED ROSTER follower after a rank delay)
    // submits it, retrying with backoff until the session is gone from the ledger (settled) or the DLN has passed (then F refunds). ops.rUntilDln=false = old
    // behaviour (leader only, rTries). Race/duplicate results (tefPAST_SEQ, tefALREADY, tecDUPLICATE, tefMAX_LEDGER, terPRE_SEQ) retry soon without growing the backoff.
    // Signing + submit stay in Relayer/GameRelayer (shape whitelist, kill switch, ledger re-check, min gap, hourly cap); nothing here signs or sends by itself.
    if (s.node) { s.node.succession = this.leadOrder();   // t2656: publicOk nodes campaign first at any re-election
      if (this.L().publicOnly && s.node.isLeader() && !s.node.finished && !this.LV().ok(this.id) && (this.ids || []).some(i => i !== this.id && this.LV().ok(i) && this.net.connected().includes(i))
        && typeof s.node.stepDown === 'function' && (!s.stepDownAt || Date.now() - s.stepDownAt > this.L().stepDownMs)) { s.stepDownAt = Date.now(); this.LS().stepDowns++; this.ev('step down', s.sid, 'not publicOk'); s.node.stepDown('not publicOk'); } }
    const rUntil = this.ops.rUntilDln !== false, nd = s.node, lead = !!(nd && nd.isLeader());
    if (s.phase === 'running' && nd && nd.invoke && (lead || (rUntil && !this.observe && this.keyIndex != null)) && (!s.rTx || (s.rTx.retryAt && Date.now() >= s.rTx.retryAt))) {
      if (!lead) { s.rFirstAt ||= Date.now() + this.rRankDelay(nd); if (Date.now() < s.rFirstAt) return; if (!(await this.rFunded())) { s.rFirstAt = Math.max(s.rFirstAt, Date.now() + 30_000); return; } }
      if (cur && Number.isInteger(cur.deadline) && v && Number.isInteger(v.ledger) && v.ledger > cur.deadline) { if (!s.rTx || !s.rTx.pastDln) { s.rTx = { pastDln: true, retryAt: 0 }; this.ev('R stopped: past DLN (F refunds)', s.sid); } return; }
      const prev = s.rTx; s.rTx = { pending: true };
      if (this.observe) { s.rTx = { skipped: 'observe: payouts off' }; this.stats.observeSkips++; this.ev('R not sent (observe, payouts off)', s.sid); s.phase = 'done'; return; }
      if (!cur) { s.rTx = { skipped: 'session already settled on ledger' }; s.phase = 'done'; this.ev('R skipped: already settled', s.sid); return; }
      let signed = null, r;
      try { signed = await this.relayer.prepare(nd.invoke); r = await this.relayer.submit(signed); } catch (e) { r = { submitted: false, refused: 'error: ' + e.message }; }
      const n = ((prev && prev.n) || 0) + 1, res = String(r.engine_result || ''), race = /^(tefPAST_SEQ|tefALREADY|tecDUPLICATE|tefMAX_LEDGER|terPRE_SEQ|telCAN_NOT_QUEUE)/.test(res);
      const fails = ((prev && prev.fails) || 0) + (r.ok || race ? 0 : 1), cap = rUntil ? Infinity : (this.rTries || 6);
      const wait = r.ok ? this.rWaitMs || 90_000 : race ? 20_000 : rUntil ? Math.min((this.resendMs || 60_000) * 2 ** Math.min(Math.max(fails - 1, 0), 4), 600_000) : this.resendMs;
      s.rTx = { hash: signed && signed.hash, ...r, n, fails, by: lead ? 'leader' : 'roster', retryAt: n < cap ? Date.now() + wait : 0 };
      this.ev('R invoke', s.sid, 'try', n, lead ? 'leader' : 'roster follower', 'sigs', nd.sigs ? nd.sigs.size : '?', r.submitted ? 'submitted ' + r.engine_result : r.refused);
    }
    if (s.phase === 'running' && s.node && s.node.finished && !cur) s.phase = 'done';
  }
  launch(s, leader) {
    if (s.node) return;
    const hunt = s.cfg.hunt, net = new SessionNet(this.net, s.sid);
    s.clients = new LiveClients(); s.net = net;
    s.node = new ClusterNode({ id: this.id, keyIndex: this.keyIndex, key: this.key, roster: this.roster, net, ids: this.ids, hunt, engine: this.engine, clients: s.clients, quorum: this.quorum, ...this.timing, ...(this.L().publicOnly ? { succession: this.leadOrder(), stuckFallback: true } : {}) });
    s.phase = 'running'; for (const [f, m] of (s.early || []).splice(0)) net.h && net.h(f, m);
    this.ev('launch', s.sid, leader ? 'as leader' : 'as follower');
    { const hl = this.huntLog(), g = hunt.game || {};   // t2715: the switches this hunt really runs with + endReason on every node at finish (read-only)
      hl.line(s.sid, 'launch', { role: leader ? 'leader' : 'follower', seats: Array.isArray(hunt.seats) ? hunt.seats.length : null, requireJoin: g.requireJoin === true, lateWaitMs: g.lateWaitMs || 0, refundNoJoinDrops: g.refundNoJoinDrops || 0, huntMs: g.huntMs || null }, true);
      s.node.onFinish = node => hl.end(s.sid, node); }
    this.onLaunch && this.onLaunch(s);
    s.node.start({ leader });
  }
  async onMsg(from, m) {
    if (this.stopped || !m) return;
    if (m.t === 's' && m.sid === 'PS') { if (this.psChannel) this.psChannel.onMsg(from, m.m); return; }   // persistent sector channel (only set when game.persistentSector === true)
    if (this.persistentMode && m.t !== 'tlsok') return;   // persistent sector: ignore legacy hunt/bank-op mesh traffic
    if (m.t === 's') { const s = this.sessions.get(m.sid); if (s && s.net && s.net.h) s.net.h(from, m.m); else if (s || m.sid > 0) (this.sess(m.sid).early ||= []).push([from, m.m]); return; }
    if (m.t === 'op?') {
      if (this.observe || this.keyIndex == null) return;   // observe / not in the ledger roster: never sign a game op
      if (from !== this.coordinator() && from !== this.legacyCoordinator()) return;   // only the current coordinator may ask (t2651: funded one, or the old lowest id)
      if (!['O', 'K', 'B'].includes(m.op) || !Number.isInteger(m.sid) || typeof m.body !== 'string' || m.body.length > 64) return;
      const body = Buffer.from(m.body, 'hex');
      if (m.op === 'K') this.sess(m.sid).coordAsk = true;
      const why = await this.check(m.op, m.sid, body);
      if (why) return this.ev('refuse', m.op, m.sid, 'from', from, why);
      this.net.send(this.id, from, { t: 'opSig', op: m.op, sid: m.sid, body: m.body, sig: signResult(this.key.priv, this.keyIndex, opDigest(this.tickets.pool, m.op, m.sid, body)).toString('hex') });
      return;
    }
    if (m.t === 'opSig') {
      const body = Buffer.from(String(m.body), 'hex'), p = this.props.get(this.pkey(m.op, m.sid, body)); if (!p) return;
      const sig = Buffer.from(m.sig, 'hex'), r = this.roster.find(k => k.keyIndex === sig[0] && k.keyIndex === this.slotOf(from));
      if (r && verifySig(r.pub, opDigest(this.tickets.pool, m.op, m.sid, body), sig.subarray(1))) { p.sigs.set(from, sig); await this.relay(p); }
      return;
    }
    if (m.t === 'tlsok') { this.LV().set(from, m.ok === true, null, m.to || null); this.LS().gossipIn++; if (m.pres) { this.LS().presIn++; this.mergePres(from, m.pres); } return; }   // t2656
    if (m.t === 'start?') {
      const s = this.sess(m.sid);
      if (this.L().publicOnly && s.ackedTo === null && !this.LV().ok(from) && (this.ids || []).some(i => this.LV().ok(i))) { this.LS().startRefused++; return this.ev('start refused: leader not public', m.sid, 'from', from); }   // t2656
      if (s.ackedTo !== null && s.ackedTo !== from) return;   // one coordinator per session
      if (!s.cfg) { const c = await this.tickets.huntConfig(m.sid, { game: this.gameFor(m.sid), relayer: this.relayer.address, networkId: this.networkId, mapDocks: this.mapDocks || null }); if (c.error) return this.ev('cannot verify start', m.sid, c.error); s.cfg = c; }
      if (s.cfg.cfgHash !== m.cfgHash) { this.ev('start refused: config mismatch', m.sid, 'from', from); if (!s.node) s.cfg = null; return; }
      s.ackedTo = from; this.net.send(this.id, from, { t: 'start!', sid: m.sid, cfgHash: m.cfgHash });
      if (!s.node) this.launch(s, false);
      return;
    }
    if (m.t === 'start!') { const s = this.sessions.get(m.sid); if (s && s.cfg && m.cfgHash === s.cfg.cfgHash) { s.acks.add(from); if (!s.node && s.acks.size >= this.quorum && s.ackedTo === this.id) this.launch(s, true); } }
  }
}

