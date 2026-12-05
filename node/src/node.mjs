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
    this.journal = []; this.faulty = new Set(); this.lastSeen = new Map(); this.sigs = new Map(); this.invoke = null; this.result = null;
    this.events = []; this.pausedTicks = []; this.stopped = false;
    // phase 4: players only ever see COMMITTED entries (held by a majority incl. the leader). An entry the old leader streamed but no
    // majority stored could be replaced by the next leader -> a player mirror would diverge. acks carry the entry hash.
    this.acked = new Map(); this.commitSeq = 0; this.onCommit = null;
    this.net.join(this.id, (from, m) => this.onMsg(from, m));
    // t2360b: succession = preferred leader order (default ascending ids = the old lowest-alive rule; phase 4 sets it from RTT scores)
    this.rt = { prevotes: 0, preRefused: 0, campaigns: 0, wins: 0, voteRefused: 0, linkDown: 0, rollbacks: 0, lastLostAt: null, lastWinMs: null };
    this.suspect = new Map();
    this.offLink = this.net.onLink ? this.net.onLink((id, up) => this.onLink(id, up)) : null;
  }
  succ() { const s = Array.isArray(this.succession) ? this.succession.filter(i => this.ids.includes(i)) : []; return [...s, ...this.ids.filter(i => !s.includes(i)).sort((a, b) => a - b)]; }
  gone(i, now = Date.now()) { return i !== this.id && (this.faulty.has(i) || this.suspect.has(i) || now - (this.lastSeen.get(i) || 0) >= this.electMs); }
  leaderHealthy(now = Date.now()) {   // as a voter: do I still hear the current leader (recently, link up)?
    const L = this.leaderId; if (L === null || this.faulty.has(L)) return false; if (L === this.id) return this.isLeader();
    return !this.suspect.has(L) && now - (this.lastSeen.get(L) || 0) < this.electMs / 2;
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
  syncReq(to) { if (!this.askSync()) return; const n = this.journal.length; this.net.send(this.id, to, { t: 'sync?', seq: n, hash: n ? this.journal[n - 1].hash : null }); }
  truncateTo(n, why) {   // t2360: drop journal entries after n (an orphan tail of a dead leader) and rebuild the world from the kept prefix
    if (n >= this.journal.length || this.finished || this.isLeader()) return false;
    this.log('rollback tail', this.journal.length, '->', n, why); this.rollbacks = (this.rollbacks || 0) + 1; if (this.rt) this.rt.rollbacks++;
    const paused = this.world.paused; this.journal = this.journal.slice(0, n);
    if (this.engine.rebuild) this.world = this.engine.rebuild(this.hunt, this.journal);
    else { const w = this.engine.create(this.hunt); for (const e of this.journal) for (const t of e.ticks) this.engine.step(w, t); this.world = w; }
    this.world.paused = paused; this.commitSeq = Math.min(this.commitSeq, n); return true;
  }
  heartbeat() {
    if (this.stopped) return; this.net.broadcast(this.id, { t: 'hb', term: this.term, role: this.role, seq: this.journal.length, tick: this.world.tick, commit: this.commitSeq });
    // lossy links / leader change after the end: keep offering our result signature to the current leader until it has an Invoke
    if (this.finished && this.mySig && this.leaderId !== null && this.leaderId !== this.id && !this.faulty.has(this.leaderId) && !this.sigAcked) this.net.send(this.id, this.leaderId, this.mySig);
  }

  // ---------------- leader ----------------
  becomeLeader(term) {
    const prev = this.lastLeader ?? null;
    this.role = 'leader'; this.term = term; this.leaderId = this.id; this.lastLeader = this.id; this.acked = new Map();
    this.batch = { fromTick: this.world.tick, ticks: [] };
    this.log('leader', term, 'from tick', this.world.tick, 'seq', this.journal.length);
    this.net.broadcast(this.id, { t: 'leader', term, seq: this.journal.length });
    if (this.signals && prev !== null && prev !== this.id) this.signals.emit(this, 'LEADER_CHANGE', { from: prev, to: this.id, term });
    // players reconnect to the new leader; the world stays paused until then (nothing moves, timer stopped)
    const pausedAt = this.world.tick;
    this.resumeTimer = setTimeout(() => {
      if (this.stopped || !this.isLeader()) return;
      this.pausedTicks.push(pausedAt); this.world.paused = false;
      this.clients && this.clients.connect(this.id);
      this.tickTimer = setInterval(() => this.leaderTick(), this.tickMs);
      if (term > 1 && this.rt.lastLostAt) this.rt.lastWinMs = Date.now() - this.rt.lastLostAt;
      this.onLeader && this.onLeader(term);   // t2360b: gateway welcomes its 'hold' players at once
    }, term === 1 ? 0 : this.resumeDelayMs);
  }
  leaderTick() {
    if (this.stopped || !this.isLeader() || this.world.paused) return;
    if (this.world.tick >= this.world.endTick) { this.flushBatch(); clearInterval(this.tickTimer); this.finish(); return; }
    const inputs = this.clients ? this.clients.take(this.id, this.world.tick) : [];
    if (this.tamperInputs) this.tamperInputs(this.world.tick, inputs);
    this.engine.step(this.world, inputs.map(x => x));
    if (this.tamperWorld) this.tamperWorld(this.world);
    this.batch.ticks.push(inputs);
    if (this.batch.ticks.length >= this.batchTicks) this.flushBatch();
  }
  flushBatch() {
    if (!this.batch.ticks.length) return;
    const e = { seq: this.journal.length + 1, term: this.term, fromTick: this.batch.fromTick, ticks: this.batch.ticks, hash: this.engine.hash(this.world) };
    this.journal.push(e); this.batch = { fromTick: this.world.tick, ticks: [] };
    this.net.broadcast(this.id, { t: 'entry', term: this.term, e, commit: this.commitSeq });
    this.onEntry && this.onEntry(e);   // leader-local hook (gateway buffers this entry's events)
    this.advanceCommit();
  }
  ack(to) { const n = this.journal.length; if (to !== null && to !== this.id) this.net.send(this.id, to, { t: 'ack', term: this.term, seq: n, hash: n ? this.journal[n - 1].hash : null }); }
  onAck(from, m) {
    if (!this.isLeader() || m.term !== this.term || !Number.isInteger(m.seq) || m.seq < 1 || m.seq > this.journal.length) return;
    if (this.journal[m.seq - 1].hash !== m.hash) return;   // a divergent tail does not count
    if ((this.acked.get(from) || 0) < m.seq) { this.acked.set(from, m.seq); this.advanceCommit(); }
  }
  advanceCommit() {
    if (!this.isLeader()) return;
    const need = this.quorum - 1, seqs = [...this.acked.values()].sort((a, b) => b - a);
    const c = need <= 0 ? this.journal.length : (seqs.length >= need ? Math.min(seqs[need - 1], this.journal.length) : 0);
    while (this.commitSeq < c) { this.commitSeq++; this.onCommit && this.onCommit(this.journal[this.commitSeq - 1]); }
  }

  // ---------------- follower: replay + verify ----------------
  checkInputs(e) {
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
    if (e.seq !== this.journal.length + 1) return 'gap';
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

  // ---------------- election ----------------
  watchdog() {
    if (this.stopped) return;
    const now = Date.now();
    const leaderOk = this.isLeader() || (this.leaderId !== null && !this.faulty.has(this.leaderId) && now - (this.lastSeen.get(this.leaderId) || 0) < this.electMs);
    if (leaderOk || this.finished) return;
    if (!this.world.paused) { this.world.paused = true; this.log('pause at tick', this.world.tick); }
    if (this.leaderId !== null) { this.log('leader lost', this.leaderId); this.rt.lastLostAt = now; this.leaderId = null; }
    const alive = this.ids.filter(i => !this.gone(i, now));   // t2360b: a suspected (link closed) node is not alive
    const cand = this.succ().find(i => alive.includes(i));
    if (alive.length < this.quorum) { this.signals && cand === this.id && this.signals.emit({ id: this.id, isLeader: () => true }, 'QUORUM_LOST', { alive: alive.length }); return; }
    if (cand !== this.id) return;
    if (this.campaignAt && now - this.campaignAt < Math.max(2 * this.hbMs, 400)) return;
    // t2360b pre-vote: no term change until >= quorum-1 others also lost the leader (a stalled node or one bad link can't depose a healthy leader)
    if (this.preAt && now - this.preAt < Math.max(this.hbMs, 200)) return;
    this.preAt = now; this.preTerm = this.term + 1; this.preVotes = new Set([this.id]); this.rt.prevotes++;
    this.net.broadcast(this.id, { t: 'pre?', term: this.preTerm, seq: this.journal.length });
  }
  onPreReq(from, m) {
    const ok = !this.isLeader() && Number.isInteger(m.term) && m.term > this.term && !this.leaderHealthy() && !this.faulty.has(from) && !(this.faulty.has(this.id));
    if (!ok) this.rt.preRefused++;
    this.net.send(this.id, from, { t: 'pre', term: m.term, granted: ok });
  }
  onPre(from, m) {
    if (!m.granted || !this.preVotes || m.term !== this.preTerm || m.term !== this.term + 1 || this.isLeader() || this.faulty.has(from)) return;
    this.preVotes.add(from); if (this.preVotes.size >= this.quorum) { this.preVotes = null; this.campaign(); }
  }
  campaign() {
    const now = Date.now(); this.campaignAt = now; this.rt.campaigns++;
    const term = this.term + 1; this.term = term; this.votedFor[term] = this.id;
    this.votes = new Set([this.id]); this.campaignTerm = term;
    this.log('campaign term', term, 'seq', this.journal.length);
    this.net.broadcast(this.id, { t: 'vote?', term, seq: this.journal.length, faulty: [...this.faulty] });
  }
  lowestAlive(alive) { return Math.min(...alive) === this.id; }
  onVoteReq(from, m) {
    if (m.term <= this.term && this.votedFor[m.term] !== from) return this.net.send(this.id, from, { t: 'vote', term: m.term, granted: false });
    if ((m.faulty || []).includes(this.id)) return;   // the cluster has excluded me: I take no part in the election
    if (this.isLeader() && !this.faulty.has(this.id)) return;   // a healthy leader does not step down for a partitioned node
    if (this.leaderHealthy() && this.leaderId !== from) { this.rt.voteRefused++; return this.net.send(this.id, from, { t: 'vote', term: m.term, granted: false }); }   // t2360b: I still hear the leader
    this.term = Math.max(this.term, m.term); this.votedFor[m.term] = from;
    for (const f of m.faulty || []) this.faulty.add(f);
    const missing = this.journal.slice(m.seq);   // hand over what the candidate lacks (longest journal wins)
    this.net.send(this.id, from, { t: 'vote', term: m.term, granted: true, missing });
  }
  onVote(from, m) {
    if (this.campaignTerm !== m.term || this.isLeader() || !m.granted || this.faulty.has(from)) return;
    for (const e of m.missing || []) { if (e.seq === this.journal.length + 1) { const r = this.apply(e, from); if (r !== 'ok') this.log('handover entry rejected', r); } }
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
      case 'hb': if (m.role === 'leader' && m.term >= this.term && !this.faulty.has(from)) { this.ack(from); if (Number.isInteger(m.commit) && !this.isLeader() && this.journal.length && (this.journal[this.journal.length - 1].term | 0) === (m.term | 0)) this.commitSeq = Math.max(this.commitSeq, Math.min(m.commit, this.journal.length)); if (this.leaderId !== from) this.log('follow', from, 'term', m.term); this.leaderId = from; this.lastLeader = from; this.term = m.term; if (this.isLeader() && from !== this.id) this.role = 'follower'; if (from === this.leaderId && m.seq > this.journal.length) this.syncReq(from); } break;   // lost tail entry: catch up from the heartbeat
      case 'leader': if (m.term >= this.term && !this.faulty.has(from)) { this.term = m.term; this.leaderId = from; this.role = from === this.id ? 'leader' : 'follower'; this.campaignTerm = null;
        if (from !== this.id && Number.isInteger(m.seq) && m.seq >= 0 && m.seq < this.journal.length && this.journal[m.seq].term < m.term) this.truncateTo(m.seq, 'new leader seq ' + m.seq); } break;   // t2360: our tail beyond the new leader's journal is an orphan
      case 'entry': {
        if (this.faulty.has(from) || m.term < this.term) return;
        if (this.isLeader() && from !== this.id) { this.log('step down: entry from leader', from, 'term', m.term); this.role = 'follower'; }   // t2360a3: two leaders in one term deadlocked the hunt
        this.leaderId = from; this.lastLeader = from; this.term = m.term;
        { const e = m.e, mine = e && Number.isInteger(e.seq) && e.seq >= 1 ? this.journal[e.seq - 1] : null;   // t2360: an entry we already hold at this seq
          if (mine && mine.hash === e.hash && mine.fromTick === e.fromTick) { this.ack(from); break; }       // duplicate (sync overlap): skip
          if (mine && (e.term | 0) >= (mine.term | 0)) this.truncateTo((mine.term | 0) < (e.term | 0) ? Math.min(e.seq - 1, this.commitSeq) : e.seq - 1, 'conflict at seq ' + e.seq); }   // different entry from a same/newer-term leader: our tail is an orphan
        const oldTail = this.journal.length > this.commitSeq && (this.journal[this.journal.length - 1].term | 0) < (m.term | 0);   // t2360a3: rejoined old leader / partitioned follower
        const r = this.apply(m.e, from);
        if (r === 'hash' && oldTail) { this.truncateTo(this.commitSeq, 'diverged old-term tail at seq ' + (m.e && m.e.seq)); this.rt && (this.rt.resyncs = (this.rt.resyncs || 0) + 1); this.syncAt = 0; this.syncReq(from); break; }
        if ((r === 'ok' || (r === 'gap' && this.journal.length && (this.journal[this.journal.length - 1].term | 0) === (m.term | 0))) && Number.isInteger(m.commit) && !this.isLeader()) this.commitSeq = Math.max(this.commitSeq, Math.min(m.commit, this.journal.length));   // a new leader starts streaming from here
        if (r === 'hash' || r === 'forged-input') this.markFaulty(from, r);
        else if (r === 'gap') this.syncReq(from);
        else if (r === 'ok') { this.world.paused = false; this.ack(from); if (this.world.tick >= this.world.endTick) this.finish(); }
        break;
      }
      case 'sync?': { if (this.faulty.has(from) || !this.isLeader()) break; let at = Math.max(0, m.seq | 0);
        if (at > 0 && (at > this.journal.length || (m.hash && this.journal[at - 1].hash !== m.hash))) at = Math.max(0, Math.min(at, this.journal.length) - 16);   // t2360: follower's tail differs -> step back 16 entries
        for (const e of this.journal.slice(at)) this.net.send(this.id, from, { t: 'entry', term: this.term, e }); break; }
      case 'fault': if (!this.faulty.has(m.who)) { this.faulty.add(m.who); if (this.leaderId === m.who) { this.leaderId = null; this.world.paused = true; } } break;
      case 'vote?': this.onVoteReq(from, m); break;
      case 'vote': this.onVote(from, m); break;
      case 'sig': this.onSig(from, m); break;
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
    if (this.keyIndex == null) return;   // t2124: not in the ledger roster -> computes the result, never signs it
    this.mySig = { t: 'sig', digest: this.result.digest, sig: sig.toString('hex') };
    const to = this.leaderId;
    if (to === this.id) this.onSig(this.id, { digest: this.result.digest, sig: sig.toString('hex') });
    else if (to !== null && !this.faulty.has(to)) this.net.send(this.id, to, { t: 'sig', digest: this.result.digest, sig: sig.toString('hex') });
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
      this.onInvoke && this.onInvoke(this.invoke);   // phase 3: handed to the relayer (local sign; mainnet submit is disabled)
    }
  }
}
