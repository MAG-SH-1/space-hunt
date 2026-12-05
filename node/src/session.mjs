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
import { opDigest, signResult, verifySig, buildOpInvoke } from './result.mjs';
import { ST } from './tickets.mjs';
import { DEFAULT_OPS, proposeOpen, proposeBonus, checkOpen, checkBonus, checkClose, needsRefund, opParams, bonusAmount, windowInfo, lapsedEmpty } from './ops-policy.mjs';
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
    Object.assign(this, { verifyMs: 0, lobbyFrom: 'open', volleyPlanFromSid: null, quorum: 3, lobbyMs: 20000, pollMs: 500, networkId: 21337, game: {}, timing: {}, log: () => {}, slackMs: 3000, autoOpen: true, resendMs: 15000 }, o);
    this.ops = { ...DEFAULT_OPS, ...(o.ops || {}) };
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
      ...(() => { const w = last && last.status === ST.OPEN && v && Number.isInteger(v.ledger) ? windowInfo(last.deadline, v.ledger, this.ops, this.lobbyMs, this.verifyMs, last.seats, last.mode) : null; return w ? { window: w, sellable: w.sellable, ...(w.reason ? { windowReason: w.reason } : {}) } : {}; })(),   // t2400c5f2b4c: window left for a hunt + English reason
      ...(s && phase === 'lobby' && this.lobbyBase(s) != null ? { leftMs: Math.max(0, this.lobbyMs - (Date.now() - this.lobbyBase(s))) } : {}), ...(s && this.verifyLeft(s) > 0 ? { verifyLeftMs: this.verifyLeft(s) } : {}) };   // t2283
  }
  ev(...a) { this.events.push([Date.now(), ...a]); this.log(...a); }
  start() {
    this.timer = setInterval(() => this.poll().catch(e => this.ev('poll error', e.message)), this.pollMs);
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
  stop() { this.stopped = true; clearInterval(this.timer); clearInterval(this.fundTimer); for (const s of this.sessions.values()) s.node && s.node.stop(); }
  coordinator() { return Math.min(this.id, ...this.net.connected()); }
  isCoord() { return this.coordinator() === this.id && this.net.connected().length + 1 >= this.quorum; }
  sess(sid) { if (!this.sessions.has(sid)) this.sessions.set(sid, { sid, phase: 'lobby', seenAt: Date.now(), acks: new Set(), ackedTo: null }); return this.sessions.get(sid); }
  // t2283 (settings-gated): lobbyFrom 'firstTicket' -> the lobby clock starts at the first seat seen on the ledger (DO: 90 s from the
  // first ticket); default 'open' = t2249 (from the moment this node first saw the session).
  lobbyBase(s) { return this.lobbyFrom === 'firstTicket' ? (s.firstSeatAt || null) : s.seenAt; }
  lobbyOver(s, v, slack = 0) { if (!v) return false; if (v.seats >= v.cap) return true; const b = this.lobbyBase(s); return b != null && Date.now() - b >= this.lobbyMs - slack; }
  // t2283: hunt config game options for a sid; volleyPlanOnJoin switches on at a session boundary (sid >= volleyPlanFromSid) on every node
  gameFor(sid) { return Number.isInteger(this.volleyPlanFromSid) && sid >= this.volleyPlanFromSid ? { ...this.game, volleyPlanOnJoin: true } : this.game; }
  // t2283: verify window (DO: 20 s 'checking' after sales close) before the coordinator proposes the start; 0 = t2249
  verifyLeft(s) { return this.verifyMs > 0 && s.closedAt ? Math.max(0, this.verifyMs - (Date.now() - s.closedAt)) : 0; }
  // t2283 observability: compact hunt-core view for /health (read-only; short addresses; no keys)
  coreSummary() {
    const v = this.view || null, s = v && v.lastSid && this.sessions.has(v.lastSid) ? this.sessions.get(v.lastSid) : [...this.sessions.values()].pop();
    if (!s) return null;
    const out = { sid: s.sid, phase: s.phase, firstSeatAt: s.firstSeatAt || null, closedAt: s.closedAt || null, verifyLeftMs: this.verifyLeft(s), volleyPlanOnJoin: !!this.gameFor(s.sid).volleyPlanOnJoin };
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
      if (op === 'O') this.openTx = p.tx; else if (this.sessions.has(sid)) this.sessions.get(sid)[op + 'Tx'] = p.tx;
      } finally { p.relaying = false; }
    }
  }
  async check(op, sid, body) {
    const v = await this.tickets.opsView(), s = sid === v.lastSid ? v.last : await this.tickets.session(sid);
    if (op === 'O') return this.openUntilSid != null && sid > this.openUntilSid ? 'sales end after sid ' + this.openUntilSid : checkOpen(v, sid, body, this.ops);
    if (op === 'B') return checkBonus(v, sid, body, s);
    if (op === 'K') { if (body.length) return 'body'; const me = this.sess(sid); return checkClose(s, this.lobbyOver(me, s, me.coordAsk ? this.slackMs : 0), v, this.ops); }
    return 'op not allowed: ' + op;
  }
  async relayUnsigned(op, sid) {   // 'F' needs no signature
    if (this.observe) { this.stats.observeSkips++; return { submitted: false, refused: 'observe' }; }
    const signed = await this.relayer.prepare(buildOpInvoke({ relayer: this.relayer.address, poolAddress: this.tickets.poolAddress, op, sid, sigs: [], networkId: this.networkId }));
    const r = await this.relayer.submit(signed); this.ev(op + ' invoke', sid, r.submitted ? 'submitted ' + r.engine_result : r.refused); return r;
  }

  async poll() {
    if (this.busy || this.stopped) return; this.busy = true;
    try {
      const v = await this.tickets.opsView(); this.view = v;
      if (v.last && !this.sessions.has(v.lastSid)) { this.sess(v.lastSid).view = v.last; this.ev('session on ledger', v.lastSid, 'status', v.last.status, 'seats', v.last.seats + '/' + v.last.cap); }
      if (!v.last || lapsedEmpty(v, v.last)) {   // t2538: a lapsed EMPTY legacy session is passed by the next O (no F on empty sessions)
        if (!this.goneAt) this.goneAt = Date.now();
        let p = proposeOpen(v, this.ops);   // keep ONE body per sid while the nodes still accept it (DLN moves with the ledger)
        if (p && this.openProp && this.openProp.sid === p.sid && !checkOpen(v, p.sid, this.openProp.body, this.ops)) p = this.openProp; else this.openProp = p;
        if (this.autoOpen && p && (this.openUntilSid == null || p.sid <= this.openUntilSid) && this.isCoord() && Date.now() - this.goneAt >= this.ops.restMs) await this.propose(p.op, p.sid, p.body);   // t2120i: openUntilSid = one-shot sales (captain test)
      } else this.goneAt = 0;
      for (const s of this.sessions.values()) await this.pollSession(s, v);
    } finally { this.busy = false; }
  }
  async pollSession(s, v) {
    if (s.node && s.node.finished && !s.leadersDone && this.onHuntEnd) { s.leadersDone = true; try { this.onHuntEnd(s.sid, s.node.world); } catch (e) { this.ev('onHuntEnd error', e.message); } }   // t2290: leaders (display only)
    if (s.phase === 'gone' || s.phase === 'done') return;
    const cur = s.sid === v.lastSid ? v.last : await this.tickets.session(s.sid);
    if (!cur && s.phase !== 'running') { s.phase = 'gone'; return; }
    if (cur && cur.seats > 0 && cur.mode !== 1 && needsRefund(v, cur) && (s.phase !== 'running' || (s.node && s.node.finished)) && this.isCoord() && (!s.fAt || Date.now() - s.fAt > this.resendMs)) { s.fAt = Date.now(); s.FTx = await this.relayUnsigned('F', s.sid); return; }
    if (s.phase === 'lobby') {
      s.view = cur;
      if (cur.seats > 0 && !s.firstSeatAt) { s.firstSeatAt = Date.now(); this.ev('first seat', s.sid); }   // t2283 lobbyFrom firstTicket
      if (cur.status === ST.OPEN && cur.seats > 0 && !s.blockedLogged && this.lobbyOver(s, cur)) { const w = windowInfo(cur.deadline, v.ledger, this.ops, 0, 0, cur.seats); if (w && !w.canClose) { s.blockedLogged = true; this.ev('start blocked', s.sid, w.reason); } }   // t2400c5f2b4c: say why (K refused near DLN)
      if (cur.status === ST.CLOSED) { s.phase = 'bonus'; s.closedAt = Date.now(); this.ev('sales closed on ledger', s.sid); }
      else if (this.isCoord() && cur.seats > 0 && this.lobbyOver(s, cur) && !checkClose(cur, true, v, this.ops)) await this.propose('K', s.sid, Buffer.alloc(0));   // t2120i: no K near DLN
    }
    if (s.phase === 'bonus') {
      const p = proposeBonus(v, s.sid, cur);
      if (!p) { s.phase = 'starting'; this.ev('treasure ready', s.sid, 'bank', Number(cur.bank) / 1e6, 'XAH'); }
      else if (this.isCoord()) await this.propose(p.op, p.sid, p.body);
    }
    if (s.phase === 'starting' || (s.phase === 'running' && this.isCoord())) {
      if (!s.cfg) {
        if (cur && cur.bonus === 0n && bonusAmount(v.G) > 0n) { s.phase = 'bonus'; return; }   // a node that saw no B yet waits for it
        const c = await this.tickets.huntConfig(s.sid, { game: this.gameFor(s.sid), relayer: this.relayer.address, networkId: this.networkId }); if (c.error) { this.ev('config not ready', s.sid, c.error); return; }
        s.cfg = c; this.ev('config', s.sid, c.cfgHash.slice(0, 12), 'seats', c.pub.seats.length, 'keys', Object.keys(c.pub.keys).length);
      }
      if (this.verifyLeft(s) > 0) return;   // t2283: verify window (only when verifyMs > 0)
      if (this.isCoord() && (s.ackedTo === null || s.ackedTo === this.id)) {
        s.ackedTo = this.id; s.acks.add(this.id);
        this.net.broadcast(this.id, { t: 'start?', sid: s.sid, cfgHash: s.cfg.cfgHash });   // repeated while running: late/lossy nodes join
        if (!s.node && s.acks.size >= this.quorum) this.launch(s, true);
      }
    }
    // t2124 stage 5: R is resent (fresh sequence) until the ledger drops the session; the hook settles once (2nd R: no session)
    if (s.phase === 'running' && s.node && s.node.invoke && s.node.isLeader() && (!s.rTx || (s.rTx.retryAt && Date.now() >= s.rTx.retryAt))) {
      const prev = s.rTx; s.rTx = { pending: true };
      if (this.observe) { s.rTx = { skipped: 'observe: payouts off' }; this.stats.observeSkips++; this.ev('R not sent (observe, payouts off)', s.sid); s.phase = 'done'; return; }
      if (!cur) { s.rTx = { skipped: 'session already settled on ledger' }; s.phase = 'done'; this.ev('R skipped: already settled', s.sid); return; }
      let signed = null, r;
      try { signed = await this.relayer.prepare(s.node.invoke); r = await this.relayer.submit(signed); } catch (e) { r = { submitted: false, refused: 'error: ' + e.message }; }
      const n = ((prev && prev.n) || 0) + 1;
      s.rTx = { hash: signed && signed.hash, ...r, n, retryAt: n < (this.rTries || 6) ? Date.now() + (r.ok ? this.rWaitMs || 90_000 : this.resendMs) : 0 };
      this.ev('R invoke', s.sid, 'try', n, 'sigs', s.node.sigs.size, r.submitted ? 'submitted ' + r.engine_result : r.refused);
    }
    if (s.phase === 'running' && s.node && s.node.finished && !cur) s.phase = 'done';
  }
  launch(s, leader) {
    if (s.node) return;
    const hunt = s.cfg.hunt, net = new SessionNet(this.net, s.sid);
    s.clients = new LiveClients(); s.net = net;
    s.node = new ClusterNode({ id: this.id, keyIndex: this.keyIndex, key: this.key, roster: this.roster, net, ids: this.ids, hunt, engine: this.engine, clients: s.clients, quorum: this.quorum, ...this.timing });
    s.phase = 'running'; for (const [f, m] of (s.early || []).splice(0)) net.h && net.h(f, m);
    this.ev('launch', s.sid, leader ? 'as leader' : 'as follower');
    this.onLaunch && this.onLaunch(s);
    s.node.start({ leader });
  }
  async onMsg(from, m) {
    if (this.stopped || !m) return;
    if (m.t === 's') { const s = this.sessions.get(m.sid); if (s && s.net && s.net.h) s.net.h(from, m.m); else if (s || m.sid > 0) (this.sess(m.sid).early ||= []).push([from, m.m]); return; }
    if (m.t === 'op?') {
      if (this.observe || this.keyIndex == null) return;   // observe / not in the ledger roster: never sign a game op
      if (from !== this.coordinator()) return;   // only the current coordinator may ask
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
    if (m.t === 'start?') {
      const s = this.sess(m.sid);
      if (s.ackedTo !== null && s.ackedTo !== from) return;   // one coordinator per session
      if (!s.cfg) { const c = await this.tickets.huntConfig(m.sid, { game: this.gameFor(m.sid), relayer: this.relayer.address, networkId: this.networkId }); if (c.error) return this.ev('cannot verify start', m.sid, c.error); s.cfg = c; }
      if (s.cfg.cfgHash !== m.cfgHash) { this.ev('start refused: config mismatch', m.sid, 'from', from); if (!s.node) s.cfg = null; return; }
      s.ackedTo = from; this.net.send(this.id, from, { t: 'start!', sid: m.sid, cfgHash: m.cfgHash });
      if (!s.node) this.launch(s, false);
      return;
    }
    if (m.t === 'start!') { const s = this.sessions.get(m.sid); if (s && s.cfg && m.cfgHash === s.cfg.cfgHash) { s.acks.add(from); if (!s.node && s.acks.size >= this.quorum && s.ackedTo === this.id) this.launch(s, true); } }
  }
}

