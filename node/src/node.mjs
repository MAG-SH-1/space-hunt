// SH+Evr cluster node (skeleton). Same code on all 5 Evernode instances.
//  - LEADER: players connect to it; it runs the real-time hunt (sim.step every tick), batches the applied player inputs into
//    journal entries {seq, term, fromTick, ticks:[inputs per tick], hash} and streams them + heartbeats to the followers.
//    Leader-only duties: Evergram signals, host search / lease commands, collecting result signatures and submitting the Invoke.
//  - FOLLOWER: replays every entry with the same deterministic rules and checks the state hash. A mismatch or a forged player
//    input marks the leader faulty: the follower refuses to sign anything from it and starts an election.
//  - LEADER LOSS: no heartbeat for electMs -> world paused; the lowest-id live node with the most complete journal asks for votes
//    (term + 1). Voters hand over journal entries the candidate lacks. Majority (3 of 5) => new leader, players reconnect to it,
//    world resumes from the last replicated tick: ships, guardians, their targets, attacks and plasma in flight are all in the state.
//  - END: every node computes the payouts from its own replayed world and signs the bank 'R' digest; the leader needs >= M (3).
import { createWorld, step as simStep, stateHash as simHash, clone, TICK_MS } from './sim.mjs';
import { computePayouts, resultDigest, signResult, verifySig, buildInvoke } from './result.mjs';
// Game engine interface (pluggable). Default = the Phase-1 skeleton sim; Phase 2 uses src/engine-hunt.mjs (live hunt rules).
export const simEngine = {
  tickMs: TICK_MS,
  create: hunt => createWorld(hunt),
  step: (w, inputs) => simStep(w, inputs),
  hash: w => simHash(w),
  applyEntry(w, ticks, hash) { const n = clone(w); for (const inputs of ticks) simStep(n, inputs); n.paused = w.paused; return simHash(n) === hash ? { ok: true, world: n } : { ok: false, world: w }; },
  payouts: (w, seats, cap) => computePayouts(w, seats, cap),
  inputDigest: (sid, inp) => inputDigest(sid, inp),
};
import { verify as edVerify, createPublicKey } from 'node:crypto';

export const inputDigest = (sid, inp) => Buffer.from(`SHEVR-IN1|${sid}|${inp.p}|${inp.t}|${inp.a}|${inp.dx | 0}|${inp.dy | 0}`);
const pubObj = pub33 => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub33).subarray(1)]), format: 'der', type: 'spki' });

// t2360 phase 1: realtime timing defaults (were hb 1000 / elect 4000 / batch 4 / resume 2000). An explicit settings cluster.timing still wins.
//   hb 250 ms + elect 1000 ms (4 missed hb) -> leader loss seen in 1.0-1.25 s (watchdog runs every hbMs); batch 2 ticks = one entry per 100 ms;
//   resume 150 ms: the new leader starts ticking almost at once (its world is the replayed journal, already hot).
export const TIMING_RT = Object.freeze({ hbMs: 250, electMs: 1000, batchTicks: 2, resumeDelayMs: 150 });
export class ClusterNode {
  constructor(o) {
    Object.assign(this, { engine: o.engine || simEngine, tickMs: (o.engine || simEngine).tickMs, ...TIMING_RT, quorum: 3 }, o);
    // o: id, keyIndex, key{priv,pub}, roster[{keyIndex,pub}], net, ids[], hunt{sid,seed,players,guardians,ticks,treasure,seats,cap,pool,relayer,playerKeys}, clients, signals, log
    this.role = 'follower'; this.term = 0; this.leaderId = null; this.votedFor = {};
    this.world = this.engine.create(this.hunt); this.world.paused = true;
    this.journal = []; this.journalBase = 0; this.faulty = new Set(); this.lastSeen = new Map(); this.sigs = new Map(); this.invoke = null; this.result = null;
    this.events = []; this.pausedTicks = []; this.stopped = false;
    // phase 4: players only ever see COMMITTED entries (held by a majority incl. the leader). An entry the old leader streamed but no
    // majority stored could be replaced by the next leader -> a player mirror would diverge. acks carry the entry hash.
    this.acked = new Map(); this.commitSeq = 0; this.onCommit = null;
    this.net.join(this.id, (from, m) => this.onMsg(from, m));
    // t2360b: succession = preferred leader order (default ascending ids = the old lowest-alive rule; phase 4 sets it from RTT scores)
    this.isEligiblePeer = typeof o.isEligiblePeer === 'function' ? o.isEligiblePeer : (() => true);
    this.isSelfEligible = typeof o.isSelfEligible === 'function' ? o.isSelfEligible : (() => this.isEligiblePeer(this.id));
    this.protocolStage = o.protocolStage ?? null;
    this.peerSeq = new Map();
    this.rt = { prevotes: 0, preRefused: 0, campaigns: 0, wins: 0, voteRefused: 0, linkDown: 0, rollbacks: 0, ineligibleIgnored: 0, lastLostAt: null, lastWinMs: null };
    this.suspect = new Map();
    // v9 live-tick contract: a leader must keep its world clock moving. stallMs = self-check limit (restart loop, then step down at 2*stallMs); followers allow 2*stallMs + 2*electMs so self-stepdown wins.
    this.tickStallMs = Number.isInteger(o.tickStallMs) && o.tickStallMs > 0 ? o.tickStallMs : Math.max(4 * this.electMs, 16 * this.tickMs);
    this.tickProg = { lastStepAt: 0, lastWdAt: 0, restartAt: 0 };   // self (leader) progress
    this.leaderProg = null; this.stallCool = new Map();   // id -> until: tick-stalled nodes sit out leadership (part of the eligibility contract)                                         // follower view of the leader: { id, term, tick, at, stalled }
    Object.assign(this.rt, { tickStalls: 0, tickRestarts: 0, stallIgnored: 0, stallDeposed: 0 });
    this.offLink = this.net.onLink ? this.net.onLink((id, up) => this.onLink(id, up)) : null;
  }
  stallCooling(id, now = Date.now()) { const u = this.stallCool.get(id); if (u && now >= u) this.stallCool.delete(id); return !!u && now < u; }
  coolStalled(id, now = Date.now()) { this.stallCool.set(id, now + 10 * this.tickStallMs); }
  peerEligible(id) {
    if (this.faulty.has(id) || this.stallCooling(id)) return false;
    try { return this.isEligiblePeer(id) === true; } catch { return false; }
  }
  selfEligible() {
    if (this.faulty.has(this.id) || this.stallCooling(this.id)) return false;
    try { return this.isSelfEligible() === true; } catch { return false; }
  }
  // leader self-check: is my own simulation advancing? (paused/finished/lease-hold are legit non-ticking states)
  selfTickStalled(now = Date.now()) {
    if (!this.isLeader() || this.world.paused || this.finished || this.world.tick >= this.world.endTick || !this.tickProg.lastStepAt) return false;
    return now - this.tickProg.lastStepAt > this.tickStallMs;
  }
  // follower check: has the current leader's advertised world tick stopped moving while it still sends hb?
  noteLeaderProgress(from, m, now = Date.now()) {
    const p = this.leaderProg, live = !m.paused && !m.fin && Number.isInteger(m.tick);
    if (!p || p.id !== from || p.term !== m.term || !live || m.tick > p.tick) { this.leaderProg = { id: from, term: m.term, tick: m.tick | 0, at: now, stalled: false }; return; }
  }
  leaderStalled(now = Date.now()) {
    const p = this.leaderProg; if (!p || p.id !== this.leaderId || this.leaderId === this.id) return false;
    if (!p.stalled && now - p.at > 2 * this.tickStallMs + 2 * this.electMs) { p.stalled = true; this.rt.stallDeposed++; this.coolStalled(p.id, now); this.log('leader tick stall', p.id, 'tick', p.tick); }
    return p.stalled;
  }
  stageOk(m) { return this.protocolStage == null || (!!m && m.stage === this.protocolStage); }
  validLeaderMsg(from, m) { return this.peerEligible(from) && this.stageOk(m); }
  stageField() { return this.protocolStage != null ? { stage: this.protocolStage } : {}; }
  stopLeaderTimers() { clearInterval(this.tickTimer); clearTimeout(this.resumeTimer); }
  succ() { const s = Array.isArray(this.succession) ? this.succession.filter(i => this.ids.includes(i)) : []; return [...s, ...this.ids.filter(i => !s.includes(i)).sort((a, b) => a - b)]; }
  gone(i, now = Date.now()) { return i !== this.id && (this.faulty.has(i) || this.suspect.has(i) || now - (this.lastSeen.get(i) || 0) >= this.electMs); }
  leaderHealthy(now = Date.now()) {   // as a voter: do I still hear the current eligible leader (recently, link up)?
    const L = this.leaderId; if (L === null || !this.peerEligible(L)) return false; if (L === this.id) return this.isLeader() && this.selfEligible();
    return !this.suspect.has(L) && !this.leaderStalled(now) && now - (this.lastSeen.get(L) || 0) < this.electMs / 2;
  }
  standbyId(now = Date.now()) { const L = this.isLeader() ? this.id : this.leaderId; return this.succ().find(i => i !== L && !this.gone(i, now)) ?? null; }
  onLink(id, up) {
    if (this.stopped) return; if (up) { this.suspect.delete(id); return; }
    this.suspect.set(id, Date.now());
    if (id === this.leaderId && !this.isLeader() && !this.finished) { this.rt.linkDown++; this.log('leader link down', id); this.watchdog(); }
  }
  log(...a) { this.events.push([Date.now(), ...a]); if (this.verbose) console.log(`[n${this.id}]`, ...a); }
  isLeader() { return this.role === 'leader'; }
  majority() { return this.quorum; }
  alivePeers(now = Date.now()) { return this.ids.filter(i => i === this.id || (now - (this.lastSeen.get(i) || 0) < this.electMs)); }
  start({ leader = false } = {}) {
    const now = Date.now(); for (const i of this.ids) this.lastSeen.set(i, now);
    this.hbTimer = setInterval(() => this.heartbeat(), this.hbMs);
    this.watchTimer = setInterval(() => this.watchdog(), Math.max(5, this.hbMs));
    if (leader) this.becomeLeader(1);
  }
  stop() { this.offLink && this.offLink(); this.stopped = true; clearInterval(this.hbTimer); clearInterval(this.watchTimer); clearInterval(this.tickTimer); clearTimeout(this.resumeTimer); }
  jLen() { return this.journalBase + this.journal.length; }
  jAt(seq) { const i = seq - 1 - this.journalBase; return i >= 0 && i < this.journal.length ? this.journal[i] : null; }
  jSlice(fromSeq, limit = Infinity) { const start = Math.max(0, fromSeq - this.journalBase); return Number.isFinite(limit) ? this.journal.slice(start, start + limit) : this.journal.slice(start); }
  compactJournal(maxKeep = 500, keep = 250) {
    if (this.journal.length <= maxKeep) return 0;
    const maxDrop = Math.min(this.journal.length - keep, Math.max(0, this.commitSeq - this.journalBase));
    if (maxDrop <= 0) return 0;
    this.journal.splice(0, maxDrop);
    this.journalBase += maxDrop;
    return maxDrop;
  }
  syncReq(to) { if (!this.askSync()) return; const n = this.jLen(), last = n ? this.jAt(n) : null; this.net.send(this.id, to, { t: 'sync?', seq: n, hash: last ? last.hash : null }); }
  truncateTo(n, why) {   // t2360: drop journal entries after n (an orphan tail of a dead leader) and rebuild the world from the kept prefix
    if (n >= this.jLen() || n < this.journalBase || this.finished || this.isLeader()) return false;
    this.log('rollback tail', this.jLen(), '->', n, why); this.rollbacks = (this.rollbacks || 0) + 1; if (this.rt) this.rt.rollbacks++;
    const paused = this.world.paused; this.journal = this.journal.slice(0, n - this.journalBase);
    if (this.engine.rebuild) this.world = this.engine.rebuild(this.hunt, this.journal);
    else { const w = this.engine.create(this.hunt); for (const e of this.journal) for (const t of e.ticks) this.engine.step(w, t); this.world = w; }
    this.world.paused = paused; this.commitSeq = Math.min(this.commitSeq, n); return true;
  }
  heartbeat() {
    if (this.stopped) return;
    if (this.isLeader() && !this.selfEligible()) { this.stepDown('ineligible'); return; }
    this.net.broadcast(this.id, { t: 'hb', ...this.stageField(), term: this.term, role: this.role, seq: this.jLen(), tick: this.world.tick, paused: !!this.world.paused, fin: !!this.finished, commit: this.commitSeq });
    if (this.invoke && this.isLeader() && this.invMsg && (this.invN = (this.invN || 0) + 1) % 40 === 0) this.net.broadcast(this.id, this.invMsg);   // t2641 audit #1: re-offer the signed R sigs (late / restarted followers), every ~10 s
    // lossy links / leader change after the end: keep offering our result signature to the current leader until it has an Invoke
    if (this.finished && this.mySig && this.leaderId !== null && this.leaderId !== this.id && !this.faulty.has(this.leaderId) && !this.sigAcked) this.net.send(this.id, this.leaderId, this.mySig);
  }

  // ---------------- leader ----------------
  becomeLeader(term) {
    if (!this.selfEligible()) { this.log('refuse becomeLeader: ineligible'); return; }
    const prev = this.lastLeader ?? null;
    this.role = 'leader'; this.term = term; this.leaderId = this.id; this.lastLeader = this.id; this.acked = new Map();
    this.ackAt = new Map(); this.leaseFrom = Date.now(); this.leaseLostAt = null;   // t2641 hole 5: lease clock starts at the takeover
    this.batch = { fromTick: this.world.tick, ticks: [] };
    this.log('leader', term, 'from tick', this.world.tick, 'seq', this.jLen());
    this.net.broadcast(this.id, { t: 'leader', ...this.stageField(), term, seq: this.jLen() });
    if (this.finished && this.mySig) this.onSig(this.id, this.mySig);   // t2641 audit #6: a node that becomes leader AFTER its own finish() keeps its own result signature (was lost: only followers' sigs counted -> exactly M signers => no R). Not state, not journal: hash-neutral
    if (this.signals && prev !== null && prev !== this.id) this.signals.emit(this, 'LEADER_CHANGE', { from: prev, to: this.id, term });
    // players reconnect to the new leader; the world stays paused until then (nothing moves, timer stopped)
    const pausedAt = this.world.tick;
    this.resumeTimer = setTimeout(() => {
      if (this.stopped || !this.isLeader()) return;
      this.pausedTicks.push(pausedAt); this.world.paused = false; this.leaseFrom = Date.now();
      this.clients && this.clients.connect(this.id);
      this.tickProg.lastStepAt = Date.now(); this.tickProg.restartAt = 0;
      this.tickTimer = setInterval(() => this.leaderTick(), this.tickMs);
      if (term > 1 && this.rt.lastLostAt) this.rt.lastWinMs = Date.now() - this.rt.lastLostAt;
      this.onLeader && this.onLeader(term);   // t2360b: gateway welcomes its 'hold' players at once
    }, term === 1 ? 0 : this.resumeDelayMs);
  }
  leaderTick() {
    if (this.stopped || !this.isLeader() || this.world.paused) return;
    if (!this.selfEligible()) { this.stepDown('ineligible'); return; }
    if (this.leaseHold()) { this.tickProg.lastStepAt = Date.now(); return; }   // t2641 hole 5: no quorum -> no tick (hunt time stops, nothing journaled)
    if (this.world.tick >= this.world.endTick) { this.flushBatch(); clearInterval(this.tickTimer); this.finish(); return; }
    const inputs = this.clients ? this.clients.take(this.id, this.world.tick) : [];
    if (this.tamperInputs) this.tamperInputs(this.world.tick, inputs);
    if (this.freezeTick) return;   // test hook: simulates a hung simulation (timer alive, world clock frozen)
    this.engine.step(this.world, inputs.map(x => x)); this.tickProg.lastStepAt = Date.now();
    if (this.tamperWorld) this.tamperWorld(this.world);
    this.batch.ticks.push(inputs);
    if (this.batch.ticks.length >= this.batchTicks) this.flushBatch();
  }
  // t2641 hole 5 (node pkg B): leader quorum lease. A leader that has no ack from >= quorum-1 followers within leaseMs (timing.leaseMs,
  // default 2 x electMs; 0 = off) skips its ticks, like the election pause: hunt time (tick-based) stops, nothing new is journaled, so
  // there is no uncommittable tail and no view events of a minority leader. It resumes on the first tick that has fresh acks again.
  // Hash-neutral: followers never look at it; entries/ticks/hash are unchanged (a pause is the same as a slower leader).
  leaseHold(now = Date.now()) {
    const L = this.leaseMs ?? 2 * this.electMs, need = this.quorum - 1;
    if (!(L > 0) || need <= 0) { this.leaseLostAt = null; return false; }
    let fresh = 0; for (const i of this.ids) if (i !== this.id && now - Math.max(this.leaseFrom || 0, (this.ackAt && this.ackAt.get(i)) || 0) < L) fresh++;
    if (fresh >= need) { if (this.leaseLostAt) { this.rt.leaseResumes = (this.rt.leaseResumes || 0) + 1; this.log('lease back at tick', this.world.tick, 'after', now - this.leaseLostAt, 'ms'); this.leaseLostAt = null; } return false; }
    if (!this.leaseLostAt) { this.flushBatch(); this.leaseLostAt = now;   // journal the partial batch: world.tick must equal the journal end, else the step-down resync stalls ('tick')
      this.rt.leasePauses = (this.rt.leasePauses || 0) + 1; this.log('lease lost: fresh acks', fresh, '<', need, 'pause at tick', this.world.tick); }
    return true;
  }
  flushBatch() {
    if (!this.batch.ticks.length) return;
    const e = { seq: this.jLen() + 1, term: this.term, fromTick: this.batch.fromTick, ticks: this.batch.ticks, hash: this.engine.hash(this.world) };
    this.journal.push(e); this.batch = { fromTick: this.world.tick, ticks: [] };
    this.net.broadcast(this.id, { t: 'entry', ...this.stageField(), term: this.term, e, commit: this.commitSeq });
    this.onEntry && this.onEntry(e);   // leader-local hook (gateway buffers this entry's events)
    this.advanceCommit();
  }
  ack(to) { const n = this.jLen(), last = n ? this.jAt(n) : null; if (to !== null && to !== this.id) this.net.send(this.id, to, { t: 'ack', term: this.term, seq: n, hash: last ? last.hash : null }); }
  onAck(from, m) {
    if (this.isLeader() && m.term === this.term) (this.ackAt ||= new Map()).set(from, Date.now());   // t2641 hole 5: a follower of this term answered
    if (!this.isLeader() || m.term !== this.term || !Number.isInteger(m.seq) || m.seq < 1 || m.seq > this.jLen()) return;
    const cur = this.jAt(m.seq); if (cur && cur.hash !== m.hash) return;   // a divergent tail does not count
    if ((this.acked.get(from) || 0) < m.seq) { this.acked.set(from, m.seq); this.advanceCommit(); }
  }
  advanceCommit() {
    if (!this.isLeader()) return;
    const need = this.quorum - 1, seqs = [...this.acked.values()].sort((a, b) => b - a), len = this.jLen();
    const c = need <= 0 ? len : (seqs.length >= need ? Math.min(seqs[need - 1], len) : 0);
    while (this.commitSeq < c) { this.commitSeq++; const je = this.jAt(this.commitSeq); if (je && this.onCommit) this.onCommit(je); }
  }

  // ---------------- follower: replay + verify ----------------
  checkInputs(e) {
    if (this.engine.checkInputs) return this.engine.checkInputs(e, this.world);   // persistent sector: keys/sids per ticket, held in the replayed world
    if (!this.hunt.playerKeys) return true;
    for (const tick of e.ticks) for (const inp of tick) {
      const meta = this.engine.inputMeta ? this.engine.inputMeta(inp) : inp;   // sim: {p, sig}; hunt: [address, msg, sig]
      if (meta.sys) continue;   // t2360a5: the leader's unsigned presence op ['', {t:'_drop', a}] (socket gone); the core applies it only after STALE_MS of silence from that seat
      const pk = this.hunt.playerKeys[meta.p];
      if (!pk || !meta.sig) return false;
      try { if (!edVerify(null, this.engine.inputDigest(this.hunt.sid, inp), pubObj(pk), Buffer.from(meta.sig, 'hex'))) return false; } catch { return false; }
    }
    return true;
  }
  apply(e, from) {
    if (e.seq !== this.jLen() + 1) return 'gap';
    if (e.fromTick !== this.world.tick) return 'tick';
    if (!this.checkInputs(e)) return 'forged-input';
    const r = this.engine.applyEntry(this.world, e.ticks, e.hash, this.journal, this.hunt);
    this.world = r.world;
    if (!r.ok) return 'hash';
    this.journal.push(e); return 'ok';
  }
  markFaulty(id, why) {
    if (this.faulty.has(id)) return;
    this.faulty.add(id); this.log('FAULT leader', id, why);
    this.net.broadcast(this.id, { t: 'fault', who: id, why });
    if (this.leaderId === id) { this.leaderId = null; this.role = 'follower'; this.world.paused = true; this.lastSeen.set(id, 0); }
  }

  // t2656: hand the lead over (session.mjs: this node lost publicOk while a public peer is alive). The partial batch is journaled first
  //   (world.tick == journal end), ticking stops, followers that get 'stepdown' from their leader clear it and elect the next in succession
  //   (publicOk first). Players follow the existing failover path (gateway redirect / hold link). Old nodes ignore 'stepdown' and see a lost
  //   leader after electMs (no heartbeat with role leader) - the same result, just slower. Hash-neutral: no state, journal content unchanged.
  stepDown(why = '') {
    if (!this.isLeader() || this.finished || this.stopped) return false;
    this.flushBatch(); clearInterval(this.tickTimer); clearTimeout(this.resumeTimer);
    this.role = 'follower'; this.leaderId = null; this.world.paused = true; this.stepDownUntil = Date.now() + 3 * this.electMs; this.rt.lastLostAt = Date.now();
    this.rt.stepDowns = (this.rt.stepDowns || 0) + 1; this.log('step down', why, 'term', this.term, 'seq', this.jLen());
    this.net.broadcast(this.id, { t: 'stepdown', ...this.stageField(), term: this.term, seq: this.jLen(), ...(why === 'tick-stall' ? { stall: true } : {}) });
    return true;
  }
  // ---------------- election ----------------
  watchdog() {
    if (this.stopped) return;
    const now = Date.now();
    if (this.isLeader() && !this.selfEligible()) { this.stepDown('ineligible'); return; }
    // event-loop gap (GC pause / host stall) => our own clocks are not evidence; rebase baselines instead of judging anyone
    const gap = this.tickProg.lastWdAt && now - this.tickProg.lastWdAt > this.tickStallMs / 2; this.tickProg.lastWdAt = now;
    if (gap) { if (this.tickProg.lastStepAt) this.tickProg.lastStepAt = now; if (this.leaderProg && !this.leaderProg.stalled) this.leaderProg.at = now; }
    if (this.selfTickStalled(now)) {
      this.rt.tickStalls++;
      if (!this.tickProg.restartAt) { this.tickProg.restartAt = now; this.tickProg.restartTick = this.world.tick; this.tickProg.lastStepAt = now; this.rt.tickRestarts++; this.log('tick stall: restart tick loop');
        clearInterval(this.tickTimer); this.tickTimer = setInterval(() => this.leaderTick(), this.tickMs); }
      else { this.coolStalled(this.id, now); this.stepDown('tick-stall'); return; }
    } else if (this.tickProg.restartAt && this.world.tick > this.tickProg.restartTick) this.tickProg.restartAt = 0;   // hysteresis: only real progress clears it
    const leaderOk = (this.isLeader() && this.selfEligible()) || (this.leaderId !== null && this.peerEligible(this.leaderId) && !this.leaderStalled(now) && now - (this.lastSeen.get(this.leaderId) || 0) < this.electMs);
    if (leaderOk || this.finished) return;
    if (!this.world.paused) { this.world.paused = true; this.log('pause at tick', this.world.tick); }
    if (this.leaderId !== null) { this.log('leader lost', this.leaderId); this.rt.lastLostAt = now; this.leaderId = null; }
    if (!this.selfEligible()) return;   // ineligible node never campaigns
    const alive = this.ids.filter(i => !this.gone(i, now));   // t2360b: a suspected (link closed) node is not alive
    // Eligible peers only; prefer highest known journal seq (tie-break: succession / lowest id) so active seats resume without loss
    const baseOrder = this.succ().filter(i => alive.includes(i) && this.peerEligible(i) && !(i === this.id && this.stepDownUntil && now < this.stepDownUntil));
    const seqOf = i => i === this.id ? this.jLen() : (this.peerSeq.get(i) ?? 0);
    const rank = new Map(baseOrder.map((id, idx) => [id, idx]));
    const order = [...baseOrder].sort((a, b) => (seqOf(b) - seqOf(a)) || ((rank.get(a) ?? 0) - (rank.get(b) ?? 0)));
    const lostFor = this.rt.lastLostAt ? now - this.rt.lastLostAt : 0, stuck = this.stuckFallback === true && lostFor > 4 * this.electMs;
    const asc = [...baseOrder].sort((x, y) => x - y), cand = stuck && asc.length ? asc[(Math.floor(lostFor / (4 * this.electMs)) - 1) % asc.length] : order[0];
    if (alive.length < this.quorum) { this.signals && cand === this.id && this.signals.emit({ id: this.id, isLeader: () => true }, 'QUORUM_LOST', { alive: alive.length }); return; }
    if (cand !== this.id) return;
    if (this.campaignAt && now - this.campaignAt < Math.max(2 * this.hbMs, 400)) return;
    // t2360b pre-vote: no term change until >= quorum-1 others also lost the leader (a stalled node or one bad link can't depose a healthy leader)
    if (this.preAt && now - this.preAt < Math.max(this.hbMs, 200)) return;
    this.preAt = now; this.preTerm = this.term + 1; this.preVotes = new Set([this.id]); this.rt.prevotes++;
    this.net.broadcast(this.id, { t: 'pre?', ...this.stageField(), term: this.preTerm, seq: this.jLen() });
  }
  onPreReq(from, m) {
    const seqOk = !Number.isInteger(m.seq) || m.seq >= this.jLen();
    const ok = !this.isLeader() && Number.isInteger(m.term) && m.term > this.term && !this.leaderHealthy() && this.validLeaderMsg(from, m) && seqOk && !this.faulty.has(this.id);
    if (!ok) { this.rt.preRefused++; if (!this.validLeaderMsg(from, m)) this.rt.ineligibleIgnored++; }
    this.net.send(this.id, from, { t: 'pre', ...this.stageField(), term: m.term, granted: ok });
  }
  onPre(from, m) {
    if (!m.granted || !this.preVotes || m.term !== this.preTerm || m.term !== this.term + 1 || this.isLeader() || !this.selfEligible() || this.faulty.has(from) || !this.stageOk(m)) return;
    this.preVotes.add(from); if (this.preVotes.size >= this.quorum) { this.preVotes = null; this.campaign(); }
  }
  campaign() {
    if (!this.selfEligible()) return;
    const now = Date.now(); this.campaignAt = now; this.rt.campaigns++;
    const term = this.term + 1; this.term = term; this.votedFor[term] = this.id;
    this.votes = new Set([this.id]); this.campaignTerm = term;
    this.log('campaign term', term, 'seq', this.jLen());
    this.net.broadcast(this.id, { t: 'vote?', ...this.stageField(), term, seq: this.jLen(), faulty: [...this.faulty] });
  }
  lowestAlive(alive) { return Math.min(...alive) === this.id; }
  onVoteReq(from, m) {
    if (!this.validLeaderMsg(from, m)) { this.rt.ineligibleIgnored++; this.rt.voteRefused++; return this.net.send(this.id, from, { t: 'vote', ...this.stageField(), term: m.term, granted: false }); }
    if (Number.isInteger(m.seq) && m.seq < this.jLen()) { this.rt.voteRefused++; return this.net.send(this.id, from, { t: 'vote', ...this.stageField(), term: m.term, granted: false }); }
    if (m.term <= this.term && this.votedFor[m.term] !== from) return this.net.send(this.id, from, { t: 'vote', ...this.stageField(), term: m.term, granted: false });
    if ((m.faulty || []).includes(this.id)) return;   // the cluster has excluded me: I take no part in the election
    if (this.isLeader() && this.selfEligible()) return;   // a healthy eligible leader does not step down for a partitioned node
    if (this.leaderHealthy() && this.leaderId !== from) { this.rt.voteRefused++; return this.net.send(this.id, from, { t: 'vote', ...this.stageField(), term: m.term, granted: false }); }   // t2360b: I still hear the leader
    this.term = Math.max(this.term, m.term); this.votedFor[m.term] = from;
    for (const f of m.faulty || []) this.faulty.add(f);
    const missing = this.jSlice(m.seq, 64);   // bounded handover (no multi-MB flood)
    this.net.send(this.id, from, { t: 'vote', ...this.stageField(), term: m.term, granted: true, missing });
  }
  onVote(from, m) {
    if (this.campaignTerm !== m.term || this.isLeader() || !this.selfEligible() || !m.granted || this.faulty.has(from) || !this.stageOk(m)) return;
    for (const e of m.missing || []) { if (e.seq === this.jLen() + 1) { const r = this.apply(e, from); if (r !== 'ok') this.log('handover entry rejected', r); } }
    this.votes.add(from);
    if (this.votes.size >= this.quorum) { this.rt.wins++; this.becomeLeader(m.term); }
  }

  // ---------------- messages ----------------
  onMsg(from, m) {
    if (this.stopped) return;
    this.lastSeen.set(from, Date.now()); if (this.suspect.size) this.suspect.delete(from);
    switch (m.t) {
      case 'pre?': this.onPreReq(from, m); break;
      case 'pre': this.onPre(from, m); break;
      case 'ack': this.onAck(from, m); break;
      case 'hb': {
        if (this.stageOk(m) && this.peerEligible(from) && Number.isInteger(m.seq)) this.peerSeq.set(from, m.seq);
        if (m.role !== 'leader') break;
        if (!this.validLeaderMsg(from, m)) { this.rt.ineligibleIgnored++; break; }
        if (m.term < this.term) break;
        if (from !== this.id) { this.noteLeaderProgress(from, m); if (from === this.leaderId && this.leaderStalled()) { this.rt.stallIgnored++; break; } }
        this.ack(from);
        const jlen = this.jLen();
        if (Number.isInteger(m.commit) && !this.isLeader() && this.journal.length && (this.journal[this.journal.length - 1].term | 0) === (m.term | 0)) this.commitSeq = Math.max(this.commitSeq, Math.min(m.commit, jlen));
        if (this.leaderId !== from) this.log('follow', from, 'term', m.term);
        this.leaderId = from; this.lastLeader = from; this.term = m.term;
        if (this.isLeader() && from !== this.id) { this.stopLeaderTimers(); this.role = 'follower'; }
        if (from === this.leaderId && Number.isInteger(m.seq) && m.seq > jlen) this.syncReq(from);
        break;
      }
      case 'leader': {
        if (!this.validLeaderMsg(from, m)) { this.rt.ineligibleIgnored++; break; }
        if (m.term < this.term) break;
        this.term = m.term; this.leaderId = from;
        if (from !== this.id && this.isLeader()) this.stopLeaderTimers();
        this.role = from === this.id ? 'leader' : 'follower'; this.campaignTerm = null;
        if (from !== this.id && Number.isInteger(m.seq) && m.seq >= this.journalBase && m.seq < this.jLen()) {
          const nextE = this.jAt(m.seq + 1);
          if (nextE && nextE.term < m.term) this.truncateTo(m.seq, 'new leader seq ' + m.seq);
        }
        break;
      }
      case 'entry': {
        if (!this.validLeaderMsg(from, m)) { this.rt.ineligibleIgnored++; return; }
        if (m.term < this.term) return;
        if (this.isLeader() && from !== this.id) { this.log('step down: entry from leader', from, 'term', m.term); this.stopLeaderTimers(); this.role = 'follower'; }   // t2360a3: two leaders in one term deadlocked the hunt
        this.leaderId = from; this.lastLeader = from; this.term = m.term;
        { const e = m.e, mine = e && Number.isInteger(e.seq) && e.seq >= 1 ? this.jAt(e.seq) : null;   // t2360: an entry we already hold at this seq
          if (mine && mine.hash === e.hash && mine.fromTick === e.fromTick) { this.ack(from); break; }       // duplicate (sync overlap): skip
          if (mine && (e.term | 0) >= (mine.term | 0)) this.truncateTo((mine.term | 0) < (e.term | 0) ? Math.min(e.seq - 1, this.commitSeq) : e.seq - 1, 'conflict at seq ' + e.seq); }   // different entry from a same/newer-term leader: our tail is an orphan
        const lastE = this.journal.length ? this.journal[this.journal.length - 1] : null;
        const oldTail = this.jLen() > this.commitSeq && lastE && (lastE.term | 0) < (m.term | 0);   // t2360a3: rejoined old leader / partitioned follower
        const r = this.apply(m.e, from);
        if (r === 'hash' && oldTail) { this.truncateTo(this.commitSeq, 'diverged old-term tail at seq ' + (m.e && m.e.seq)); this.rt && (this.rt.resyncs = (this.rt.resyncs || 0) + 1); this.syncAt = 0; this.syncReq(from); break; }
        if ((r === 'ok' || (r === 'gap' && this.journal.length && (this.journal[this.journal.length - 1].term | 0) === (m.term | 0))) && Number.isInteger(m.commit) && !this.isLeader()) this.commitSeq = Math.max(this.commitSeq, Math.min(m.commit, this.jLen()));   // a new leader starts streaming from here
        if (r === 'hash' || r === 'forged-input') this.markFaulty(from, r);
        else if (r === 'gap') this.syncReq(from);
        else if (r === 'ok') { this.world.paused = false; this.ack(from); if (this.world.tick >= this.world.endTick) this.finish(); }
        break;
      }
      case 'sync?': { if (this.faulty.has(from) || !this.isLeader()) break; const jlen = this.jLen(); let at = Math.max(this.journalBase, m.seq | 0);
        const atE = at > 0 ? this.jAt(at) : null;
        if (at > this.journalBase && (at > jlen || (m.hash && atE && atE.hash !== m.hash))) at = Math.max(this.journalBase, Math.min(at, jlen) - 16);   // t2360: follower's tail differs -> step back 16 entries
        const SYNC_CHUNK = 64;   // bounded chunk per sync? request (never flood multi-MB synchronously)
        for (const e of this.jSlice(at, SYNC_CHUNK)) this.net.send(this.id, from, { t: 'entry', ...this.stageField(), term: this.term, e }); break; }
      case 'fault': if (!this.faulty.has(m.who)) { this.faulty.add(m.who); if (this.leaderId === m.who) { this.leaderId = null; this.world.paused = true; } } break;
      case 'stepdown': if (m.stall === true && from !== this.id && this.stageOk(m)) this.coolStalled(from);
        if (from === this.leaderId && from !== this.id && !this.faulty.has(from)) { this.leaderId = null; this.world.paused = true; this.rt.lastLostAt = Date.now(); this.log('leader stepped down', from); this.watchdog(); } break;   // t2656
      case 'vote?': this.onVoteReq(from, m); break;
      case 'vote': this.onVote(from, m); break;
      case 'sig': this.onSig(from, m); break;
      case 'inv': this.adoptInvoke(from, m); break;   // t2641 audit #1 (old nodes ignore unknown types)
    }
  }

  askSync(now = Date.now()) { if (this.syncAt && now - this.syncAt < this.hbMs * 2) return false; this.syncAt = now; return true; }   // one catch-up request in flight, no storms

  // ---------------- end of hunt: majority-signed result ----------------
  finish() {
    if (this.finished) return; this.finished = true;
    const rows = this.engine.payouts(this.world, this.hunt.seats, this.hunt.cap);
    const d = resultDigest(this.hunt.pool, this.hunt.sid, rows);
    this.result = { rows, digest: d.toString('hex'), hash: this.engine.hash(this.world) };
    const sig = this.keyIndex == null ? null : signResult(this.key.priv, this.keyIndex, d);
    this.log('result', this.result.digest.slice(0, 16), 'rows', rows.length);
    if (this.onFinish) try { this.onFinish(this); } catch {}   // t2715: node.log endReason line (read-only, hash-neutral)
    if (this.pendingInv) { const p = this.pendingInv; this.pendingInv = null; this.adoptInvoke(p[0], p[1]); }   // t2641 audit #1
    if (this.keyIndex == null) return;   // t2124: not in the ledger roster -> computes the result, never signs it
    this.mySig = { t: 'sig', digest: this.result.digest, sig: sig.toString('hex') };
    const to = this.leaderId;
    if (to === this.id) this.onSig(this.id, { digest: this.result.digest, sig: sig.toString('hex') });
    else if (to !== null && !this.faulty.has(to)) this.net.send(this.id, to, { t: 'sig', digest: this.result.digest, sig: sig.toString('hex') });
  }
  // t2641 audit #1: the leader's collected result signatures, verified here against OUR OWN replayed result digest (same check as onSig), rebuild the
  // same R invoke on a follower. The Account/Sequence are filled by the submitting node's relayer, so any node holding the invoke can send it.
  adoptInvoke(from, m) {
    if (this.invoke || this.faulty.has(from) || !m || typeof m.digest !== 'string' || !Array.isArray(m.sigs) || m.sigs.length > 5) return;
    if (!this.result) { this.pendingInv = [from, m]; return; }
    if (m.digest !== this.result.digest || m.hash !== this.result.hash) return;   // a node whose own replay ended on another state hash (tampered/diverged) never adopts
    const ok = new Map();
    for (const h of m.sigs) { if (typeof h !== 'string' || !/^[0-9a-f]{130}$/i.test(h)) continue; const s = Buffer.from(h, 'hex'), r = this.roster.find(k => k.keyIndex === s[0]); if (r && !ok.has(s[0]) && verifySig(r.pub, Buffer.from(m.digest, 'hex'), s.subarray(1))) ok.set(s[0], s); }
    if (ok.size < this.quorum) return;
    this.invoke = buildInvoke({ relayer: this.hunt.relayer, poolAddress: this.hunt.poolAddress, sid: this.hunt.sid, rows: this.result.rows, sigs: [...ok.values()], networkId: this.hunt.networkId });
    this.invokeAt = Date.now(); this.invokeFrom = from; this.log('invoke adopted from', from, 'sigs', ok.size);
  }
  onSig(from, m) {
    if (!this.isLeader() || this.invoke) return;
    if (!this.result) { (this.pendingSigs ||= []).push([from, m]); return; }
    for (const [f, x] of (this.pendingSigs || []).splice(0)) this.onSig(f, x);
    if (m.digest !== this.result.digest) { this.log('sig for another result from', from); return; }
    const s = Buffer.from(m.sig, 'hex'); const r = this.roster.find(k => k.keyIndex === s[0]);
    if (!r || !verifySig(r.pub, Buffer.from(m.digest, 'hex'), s.subarray(1))) { this.log('bad sig from', from); return; }
    this.sigs.set(s[0], s);
    if (this.sigs.size >= this.quorum) {
      this.invoke = buildInvoke({ relayer: this.hunt.relayer, poolAddress: this.hunt.poolAddress, sid: this.hunt.sid, rows: this.result.rows, sigs: [...this.sigs.values()], networkId: this.hunt.networkId });
      this.log('invoke ready with', this.sigs.size, 'signatures');
      this.invMsg = { t: 'inv', digest: this.result.digest, hash: this.result.hash, sigs: [...this.sigs.values()].map(x => x.toString('hex')) }; this.net.broadcast(this.id, this.invMsg);   // t2641 audit #1: followers rebuild the same R invoke -> any funded roster node can submit it
      this.onInvoke && this.onInvoke(this.invoke);   // phase 3: handed to the relayer (local sign; mainnet submit is disabled)
    }
  }
}
