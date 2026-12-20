// Persistent sector on the cluster: one ClusterNode (leader / followers / journal / acks / commit / election)
// on the mesh channel sid 'PS' (SessionManager routes it there only when game.persistentSector === true).
// Journal persistence: every applied entry is appended to a journal file; on boot the file is replayed, then the node syncs
// missing entries from peers through the normal ClusterNode sync. All nodes down -> sector restored from the saved journal.
// Bank sessions & per-exit payouts: leader coordinates >= M node signatures for one-seat CAP=1 bank sessions ('O') and
// per-exit settlements ('R', plus unsigned 'F' after deadline), submits via the node's relayer, and emits {t:'payout'} notices.
import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { ClusterNode } from './node.mjs';
import { LiveClients } from './session.mjs';
import { makePersistentEngine, PS_CHANNEL } from './persistent-engine.mjs';
import { PS_WINDOW_LEDGERS, planOpens, checkPsOpen, salesSession, confirmedTickets, scanLedger, newScanCache } from './persistent-bank.mjs';
import { payBytes } from './persistent-payout.mjs';
import { opDigest, signResult, verifySig, buildInvoke, buildOpInvoke } from './result.mjs';
import { opParams } from './ops-policy.mjs';
import { settleFromTxs } from './payout-notice.mjs';
import { ST } from './tickets.mjs';

export const PS_PROTOCOL_STAGE = 'shevr-persistent-v8';

export class PersistentCluster {
  constructor({ id, ids, key, keyIndex = null, roster = [], quorum = 3, mesh, starmap, cfg = {}, leaders = null, payouts = null,
    tickets = null, relayer = null, pool = null, poolAddress = null, networkId = 21337, slotOf = null, observe = false,
    onPayout = null, onEvent = null, fromSid = null, lookback = undefined, windowLedgers = PS_WINDOW_LEDGERS, resendMs = 15_000, settleMs = 500, rMaxTries = 6, confirmMaxTries = 12,
    isEligiblePeer = null, isSelfEligible = null, ledgerMaxAgeMs = 60_000, protocolStage = PS_PROTOCOL_STAGE,
    timing = {}, dir = null, log = () => {} }) {
    Object.assign(this, { id, ids, key, keyIndex, roster, quorum, mesh, tickets, relayer, pool, poolAddress, networkId, observe,
      onPayout, fromSid, lookback, windowLedgers, resendMs, settleMs, rMaxTries, confirmMaxTries, ledgerMaxAgeMs, protocolStage, log, dir });
    this._extEligiblePeer = typeof isEligiblePeer === 'function' ? isEligiblePeer : (() => true);
    this._extSelfEligible = typeof isSelfEligible === 'function' ? isSelfEligible : (() => this._extEligiblePeer(this.id));
    this.ledgerOkAt = 0; this.ledgerFailCount = 0;
    this.scanCache = newScanCache(); this.syncInFlight = false; this.syncSkipped = 0;
    this.slotOf = slotOf || (peerId => { const r = (this.roster || []).find(x => x.keyIndex === peerId); return r ? r.keyIndex : peerId; });
    this.confirmedTickets = new Map();   // sid -> { a, drops } confirmed on this node's own ledger view
    this.engine = makePersistentEngine({ starmap, cfg, leaders, payouts, onEvent, confirmed: m => { const c = this.confirmedTickets.get(m.sid); return !!c && c.a === m.a; },
      overdue: m => this.expireOk(m) });
    this.file = dir ? dir + '/persistent-journal.jsonl' : null;
    this.maxJournalEntries = Math.max(64, Number(cfg.maxJournalEntries) || 500);
    this.keepJournalEntries = Math.max(32, Math.min(this.maxJournalEntries - 16, Number(cfg.keepJournalEntries) || Math.floor(this.maxJournalEntries / 2)));
    this.maxRestoreLines = Math.max(500, Number(cfg.maxRestoreLines) || 2000);
    const net = { join: (i, h) => { this.h = h; }, send: (f, to, m) => mesh.send(f, to, { t: 's', sid: PS_CHANNEL, m }), broadcast: (f, m) => mesh.broadcast(f, { t: 's', sid: PS_CHANNEL, m }) };
    this.net = net;
    this.clients = new LiveClients();
    this.hunt = { sid: PS_CHANNEL, playerKeys: this.engine.players, seats: [], cap: 0 };
    this.node = new ClusterNode({
      id, ids, key, keyIndex, roster, quorum, net, hunt: this.hunt, engine: this.engine, clients: this.clients,
      protocolStage: this.protocolStage,
      isSelfEligible: () => this.selfEligible(),
      isEligiblePeer: peerId => this.peerEligible(peerId),
      ...timing
    });
    this.queuedTickets = new Map();
    this.expireSent = new Map();       // sid -> last time the leader journaled _psExpire (retry after resendMs if the entry was lost)
    this.noQuorumSeen = new Map();     // sid -> first time seen overdue while noQuorum() (rank stagger for 2 survivors)
    this.startedAt = Date.now();
    this.noQuorumGraceMs ??= 2 * (this.node ? this.node.electMs : 1000);
    this.expireGraceLedgers ??= 4; this.expireLagLedgers ??= 30;
    this.props = new Map();            // 'O'|'R':sid:bodyHex -> { op, sid, body, sigs: Map<from, sigBuf>, sentAt, relaying, tries, tx }
    this.fState = new Map();           // sid -> { sentAt, tries, relaying, tx }
    this.confirmTries = new Map();     // sid -> number of poolTxs polls after session vanished
    this.notified = new Set();         // sids whose final {t:'payout'} notice was already emitted
    this.ledgerView = null;
    this.bankPlan = null;
    this.settling = false;
    this.saved = 0;
    this.restore();
    this.node.onEntry = () => this.persist();
    const prevCommit = this.node.onCommit; this.node.onCommit = e => { this.persist(); if (prevCommit) prevCommit(e); };
  }
  setSlots({ keyIndex, slotOf, roster, quorum }) {
    this.keyIndex = keyIndex;
    if (slotOf) this.slotOf = slotOf;
    if (roster) this.roster = roster;
    if (quorum) this.quorum = quorum;
    if (this.node) {
      this.node.keyIndex = keyIndex;
      if (roster) this.node.roster = roster;
      if (quorum) this.node.quorum = quorum;
    }
  }
  onMsg(from, m) {
    if (!m) return;
    if (m.t === 'ps-op?' || m.t === 'ps-opSig') { void this.onPsOpMsg(from, m).catch(e => this.log('ps-op error', e.message)); return; }
    if (this.h) this.h(from, m);
  }
  restore() {
    if (!this.file || !existsSync(this.file)) return 0;
    const raw = readFileSync(this.file, 'utf8');
    const lines = raw.split('\n').filter(l => l.trim().length > 0);
    if (lines.length > this.maxRestoreLines) {
      // Rotate oversized legacy v6 journal (e.g. 90k+ lines) so startup never hangs in restore()
      const bak = this.file + '.legacy-' + Date.now();
      try { renameSync(this.file, bak); } catch {}
      this.saved = 0;
      this.log('persistent journal rotated oversized legacy file', lines.length, '->', bak);
      return 0;
    }
    let n = 0; this.engine.restoring = true;
    for (const line of lines) {
      let e; try { e = JSON.parse(line); } catch { break; }
      if (e && e._snapshot === 1) {
        if (Number.isInteger(e.journalBase) && e.journalBase > 0) this.node.journalBase = e.journalBase;
        if (Number.isInteger(e.commitSeq) && e.commitSeq > 0) this.node.commitSeq = e.commitSeq;
        continue;
      }
      if (this.node.apply(e, this.id) !== 'ok') break;
      n++;
    }
    this.engine.restoring = false;
    this.saved = this.node.jLen();
    this.log('persistent journal restored', n);
    return n;
  }
  compact() {
    const dropped = this.node.compactJournal(this.maxJournalEntries, this.keepJournalEntries);
    if (dropped > 0) {
      this._needsRewrite = true;
      this.log('persistent journal compacted', dropped, 'kept', this.node.journal.length, 'base', this.node.journalBase);
    }
    return dropped;
  }
  persist() {
    this.compact();
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const j = this.node.journal, total = this.node.jLen();
      if (this._needsRewrite || total < this.saved) {
        const tmp = this.file + '.tmp';
        const header = this.node.journalBase > 0 ? JSON.stringify({ _snapshot: 1, journalBase: this.node.journalBase, commitSeq: this.node.commitSeq, tick: this.node.world.tick, hash: this.engine.hash(this.node.world) }) + '\n' : '';
        writeFileSync(tmp, header + j.map(e => JSON.stringify(e)).join('\n') + (j.length ? '\n' : ''));
        renameSync(tmp, this.file);
        this.saved = total;
        this._needsRewrite = false;
        return;
      }
      if (total > this.saved) {
        const newCount = total - this.saved;
        appendFileSync(this.file, j.slice(-newCount).map(e => JSON.stringify(e)).join('\n') + '\n');
        this.saved = total;
      }
    } catch (e) { this.log('persistent journal save error', e.message); }
  }
  start() {
    this.startedAt = Date.now();
    this.node.start(); this.clients.connect(this.id);
    this.saveTimer = setInterval(() => this.persist(), 500); this.saveTimer.unref && this.saveTimer.unref();
    this.feedTimer = setInterval(() => { try { this.feedTickets(); } catch (e) { this.log('persistent feed error', e.message); } }, 250); this.feedTimer.unref && this.feedTimer.unref();
    if (this.tickets || this.relayer) {
      this.settleTimer = setInterval(() => { void this.settleTick().catch(e => this.log('persistent settle error', e.message)); }, this.settleMs);
      this.settleTimer.unref && this.settleTimer.unref();
    }
    return this;
  }
  stop() {
    this.node.stop();
    if (this.saveTimer) clearInterval(this.saveTimer);
    if (this.feedTimer) clearInterval(this.feedTimer);
    if (this.settleTimer) clearInterval(this.settleTimer);
  }
  get rt() { return this.node.world.rt; }
  isLeader() { return this.node.isLeader(); }
  noteConfirmed(t) { this.confirmedTickets.set(t.sid, { a: t.a, drops: t.drops, deadline: Number.isInteger(t.deadline) ? t.deadline : null }); if (!this.rt.bySid.has(t.sid)) this.queuedTickets.set(t.sid, t); else if (t.pub) this.engine.players.set(t.a, String(t.pub).toUpperCase()); }
  feedTickets() {
    if (!this.isLeader()) return 0;
    let n = 0;
    for (const [sid, t] of [...this.queuedTickets].sort((a, b) => a[0] - b[0])) {
      if (this.rt.bySid.has(sid)) { this.queuedTickets.delete(sid); continue; }
      if (this.isOverdue(t.deadline)) continue;   // past its deadline: never enters; the expire path refunds it with F
      this.clients.push(['', { t: '_psTicket', a: t.a, sid, drops: t.drops ?? null, pub: t.pub ?? null }, 'ledger']); n++;
      this.queuedTickets.delete(sid);
    }
    return n;
  }
  // ---- v9 overdue sessions: a paid CAP 1 session past its on-chain deadline (no R landed) is settled by the unsigned 'F' ----
  //   leader: journals ['', {t:'_psExpire', sid, a, drops}] once ledger > deadline + expireGraceLedgers -> every node ends the seat
  //   (if still playing) and holds one F plan for the sid; settleTick submits it. Followers accept the entry only for a sid/address
  //   they confirmed themselves whose deadline their own view also sees (near-)passed (expireLagLedgers tolerance for view lag).
  isOverdue(deadline, ledger = this.ledgerView && this.ledgerView.ledger, slack = this.expireGraceLedgers) {
    return Number.isInteger(deadline) && Number.isInteger(ledger) && ledger > deadline + slack;
  }
  expireOk(m) {
    const c = this.confirmedTickets.get(m.sid);
    return !!c && c.a === m.a && Number.isInteger(c.deadline) && this.isOverdue(c.deadline, undefined, -this.expireLagLedgers);
  }
  feedExpiries(L = this.ledgerView, now = Date.now()) {
    if (!this.isLeader() || !L || !L.sessions) return 0;
    let n = 0;
    for (const t of confirmedTickets(L)) {
      if (t.status !== ST.OPEN && t.status !== ST.CLOSED) continue;
      if (!this.isOverdue(t.deadline, L.ledger)) continue;
      if (this.rt.payouts.bySid.has(t.sid)) continue;   // R or F already planned: settleTick owns it (overdue R plans go F there)
      const at = this.expireSent.get(t.sid); if (at && now - at < this.resendMs) continue;
      this.expireSent.set(t.sid, now);
      this.clients.push(['', { t: '_psExpire', sid: t.sid, a: t.a, drops: t.drops ?? null }, 'ledger']); n++;
      this.log('ps expire', t.sid, 'deadline', t.deadline, 'ledger', L.ledger);
    }
    return n;
  }
  // The leader journals only inputs that pass the same check followers run (engine.checkInputs); otherwise one forged input
  // would make followers mark the honest leader faulty and block the next election.
  pushInput(op) {
    const w = this.node.world;
    if (this.engine.checkInputs && !this.engine.checkInputs({ ticks: [[op]] }, w)) { this.rejectedInputs = (this.rejectedInputs || 0) + 1; return false; }
    this.clients.push(op); return true;
  }

  // ---- Quorum signing & relayer submission for CAP=1 bank sessions ('O') and per-exit payouts ('R' / 'F') ----
  _poolBuf() { return this.pool || (this.rt && this.rt.payouts && this.rt.payouts.pool) || null; }
  _poolAddr() { return this.poolAddress || (this.rt && this.rt.payouts && this.rt.payouts.poolAddress) || (this.tickets && this.tickets.poolAddress) || null; }
  _pkey(op, sid, body) { return op + ':' + sid + ':' + body.toString('hex'); }

  async _checkPsOp(op, sid, body) {
    if (op === 'O') {
      if (!this.tickets) return 'no-tickets';
      const L = await scanLedger(this.tickets, { fromSid: this.fromSid, lookback: this.lookback, cache: this.scanCache });
      this.ledgerView = L;
      return checkPsOpen({ lastSid: L.lastSid, sessions: L.sessions, windowLedgers: this.windowLedgers }, sid, body);
    }
    if (op === 'R') {
      const plan = this.rt && this.rt.payouts ? this.rt.payouts.bySid.get(sid) : null;
      if (!plan) return 'no-payout-plan';
      const want = payBytes(plan.rows);
      return Buffer.compare(Buffer.from(body), want) === 0 ? null : 'pay-rows-mismatch';
    }
    return 'op-not-allowed:' + op;
  }

  async onPsOpMsg(from, m) {
    const pool = this._poolBuf();
    if (!pool) return;
    if (m.t === 'ps-op?') {
      if (this.observe || this.keyIndex == null || !this.key) return;
      if (!['O', 'R'].includes(m.op) || !Number.isInteger(m.sid) || typeof m.body !== 'string' || m.body.length > 128) return;
      const body = Buffer.from(m.body, 'hex');
      const why = await this._checkPsOp(m.op, m.sid, body);
      if (why) { this.log('ps-op refuse', m.op, m.sid, 'from', from, why); return; }
      const sig = signResult(this.key.priv, this.keyIndex, opDigest(pool, m.op, m.sid, body)).toString('hex');
      this.net.send(this.id, from, { t: 'ps-opSig', op: m.op, sid: m.sid, body: m.body, sig });
      return;
    }
    if (m.t === 'ps-opSig') {
      if (!['O', 'R'].includes(m.op) || !Number.isInteger(m.sid) || typeof m.body !== 'string' || typeof m.sig !== 'string') return;
      const body = Buffer.from(m.body, 'hex');
      const p = this.props.get(this._pkey(m.op, m.sid, body));
      if (!p) return;
      const sig = Buffer.from(m.sig, 'hex');
      const expectedSlot = this.slotOf ? this.slotOf(from) : null;
      const r = (this.roster || []).find(k => k.keyIndex === sig[0] && (expectedSlot == null || k.keyIndex === expectedSlot));
      if (r && verifySig(r.pub, opDigest(pool, m.op, m.sid, body), sig.subarray(1))) {
        p.sigs.set(from, sig);
        await this._relayPsOp(p);
      }
    }
  }

  async proposePsOp(op, sid, body) {
    if (this.observe || !this.isLeader()) return null;
    const pool = this._poolBuf();
    if (!pool) return null;
    const k = this._pkey(op, sid, body);
    let p = this.props.get(k);
    if (!p) { p = { op, sid, body, sigs: new Map(), sentAt: 0, relaying: false, tries: 0, tx: null }; this.props.set(k, p); }
    if (!p.sigs.has(this.id)) {
      const why = await this._checkPsOp(op, sid, body);
      if (why) { this.log('ps-op own check refuses', op, sid, why); return null; }
      if (this.keyIndex != null && this.key) p.sigs.set(this.id, signResult(this.key.priv, this.keyIndex, opDigest(pool, op, sid, body)));
    }
    this.net.broadcast(this.id, { t: 'ps-op?', op, sid, body: body.toString('hex') });
    await this._relayPsOp(p);
    return p;
  }

  async _relayPsOp(p) {
    const { op, sid, body } = p;
    if (p.sigs.size < this.quorum) return;
    if (op === 'R') {
      const plan = this.rt.payouts.bySid.get(sid);
      if (plan && plan.state === 'planned') this.rt.payouts.mark(sid, 'signed');
    }
    if (this.observe || !this.relayer || p.relaying || Date.now() - p.sentAt < this.resendMs) return;
    const poolAddress = this._poolAddr();
    if (!poolAddress) return;
    p.sentAt = Date.now(); p.relaying = true; p.tries++;
    try {
      const sigs = [...p.sigs.values()].slice(0, this.quorum);
      let inv;
      if (op === 'R') {
        const plan = this.rt.payouts.bySid.get(sid);
        if (!plan) return;
        inv = buildInvoke({ relayer: this.relayer.address, poolAddress, sid, rows: plan.rows, sigs, networkId: this.networkId });
      } else {
        inv = buildOpInvoke({ relayer: this.relayer.address, poolAddress, op, sid, extra: opParams(op, body), sigs, networkId: this.networkId });
      }
      let signed = null, r;
      try { signed = await this.relayer.prepare(inv); r = await this.relayer.submit(signed); }
      catch (e) { r = { submitted: false, refused: 'error: ' + e.message }; }
      p.tx = { hash: signed && signed.hash, ...r };
      this.log('ps ' + op + ' invoke', sid, 'sigs', p.sigs.size, r.submitted ? 'submitted ' + r.engine_result : r.refused);
      if (op === 'R') {
        const plan = this.rt.payouts.bySid.get(sid);
        if (!plan) return;
        if (r.submitted && r.ok) {
          this.rt.payouts.mark(sid, 'sent', { rTx: signed ? signed.hash : null, op: 'R' });
        } else {
          const res = String(r.engine_result || '');
          const race = /^(tefPAST_SEQ|tefALREADY|tecDUPLICATE|tefMAX_LEDGER|terPRE_SEQ|telCAN_NOT_QUEUE)/.test(res);
          if (!race && p.tries >= this.rMaxTries) {
            this.rt.payouts.mark(sid, 'failed', { rTx: signed ? signed.hash : null, op: 'R', error: r.refused || r.engine_result || 'submit-failed' });
            this._emitPayout({ sid, address: plan.address, amount: Number(BigInt(plan.drops)) / 1e6, status: 'failed', tx: null, rTx: signed ? signed.hash : null, op: 'R' });
          }
        }
      }
    } finally { p.relaying = false; }
  }

  // t3043 Item 4 Fix 1: detect no-quorum state (1-2 survivors: leader in leaseHold, or no healthy leader with alive < quorum after boot grace)
  noQuorum(now = Date.now()) {
    if (!this.node) return false;
    if (this.node.isLeader()) return this.node.leaseHold(now);
    if (this.node.leaderHealthy(now)) return false;
    if (this.noQuorumGraceMs > 0 && now - (this.startedAt || 0) < this.noQuorumGraceMs) return false;
    const alive = this.node.ids.filter(i => !this.node.gone(i, now));
    return alive.length < this.node.quorum;
  }

  // t3043 Item 4 Fix 1: permissionless unsigned OP='F' fallback when quorum < 3 (1-2 surviving nodes)
  // Submits F directly for expired OPEN/CLOSED sessions past deadline + expireGraceLedgers without waiting for Raft quorum.
  // Deterministic survivor rank stagger + fState idempotency/rate-limit prevent duplicate spam.
  async fallbackExpiredF(L = this.ledgerView, now = Date.now()) {
    if (this.observe || !this.relayer || !L || !L.sessions) return 0;
    if (!this.noQuorum(now)) { this.noQuorumSeen.clear(); return 0; }
    if (!this.ledgerHealthy(now)) return 0;
    const alive = this.node.ids.filter(i => !this.node.gone(i, now)).sort((a, b) => a - b);
    const rank = Math.max(0, alive.indexOf(this.id));
    let n = 0;
    for (const t of confirmedTickets(L)) {
      if (t.status !== ST.OPEN && t.status !== ST.CLOSED) continue;
      if (!this.isOverdue(t.deadline, L.ledger)) continue;
      let first = this.noQuorumSeen.get(t.sid);
      if (!first) { first = now; this.noQuorumSeen.set(t.sid, first); }
      if (rank > 0 && now - first < rank * this.resendMs) continue;
      const st = this.fState.get(t.sid);
      if (st && (st.done || st.relaying || st.tries >= this.rMaxTries || now - st.sentAt < this.resendMs)) continue;
      const existing = this.rt && this.rt.payouts ? this.rt.payouts.bySid.get(t.sid) : null;
      if (existing) await this._relayUnsignedF(existing, { direct: false });
      else await this._relayUnsignedF({ sid: t.sid, address: t.a, drops: t.drops ?? '0', rows: [] }, { direct: true });
      n++;
    }
    return n;
  }

  async _relayUnsignedF(plan, { direct = false } = {}) {
    const sid = plan.sid;
    if (this.observe || !this.relayer) return;
    const poolAddress = this._poolAddr();
    if (!poolAddress) return;
    let st = this.fState.get(sid);
    if (!st) { st = { sentAt: 0, tries: 0, relaying: false, done: false, tx: null }; this.fState.set(sid, st); }
    if (st.done || st.relaying || st.tries >= this.rMaxTries || Date.now() - st.sentAt < this.resendMs) return;
    st.sentAt = Date.now(); st.relaying = true; st.tries++;
    try {
      const inv = buildOpInvoke({ relayer: this.relayer.address, poolAddress, op: 'F', sid, sigs: [], networkId: this.networkId });
      let signed = null, r;
      try { signed = await this.relayer.prepare(inv); r = await this.relayer.submit(signed); }
      catch (e) { r = { submitted: false, refused: 'error: ' + e.message }; }
      st.tx = { hash: signed && signed.hash, ...r };
      this.log(direct ? 'ps F invoke (no-quorum)' : 'ps F invoke', sid, r.submitted ? 'submitted ' + r.engine_result : r.refused);
      const hasPlan = !direct && this.rt && this.rt.payouts && this.rt.payouts.bySid.has(sid);
      if (r.submitted && r.ok) {
        st.done = true;
        if (hasPlan) this.rt.payouts.mark(sid, 'sent', { rTx: signed ? signed.hash : null, op: 'F' });
      } else if (st.tries >= this.rMaxTries) {
        if (hasPlan) {
          this.rt.payouts.mark(sid, 'failed', { rTx: signed ? signed.hash : null, op: 'F', error: r.refused || r.engine_result || 'f-submit-failed' });
          this._emitPayout({ sid, address: plan.address, amount: Number(BigInt(plan.drops)) / 1e6, status: 'failed', tx: null, rTx: signed ? signed.hash : null, op: 'F' });
        }
      }
    } finally { st.relaying = false; }
  }

  _emitPayout({ sid, address, amount, status, tx = null, rTx = null, op = 'R' }) {
    if (this.notified.has(sid)) return;
    this.notified.add(sid);
    const msg = { t: 'payout', sid: 'S' + sid, psSid: sid, address, amount, status, tx, rTx, op };
    if (typeof this.onPayout === 'function') {
      try { this.onPayout(msg); } catch (e) { this.log('onPayout error', e.message); }
    }
  }

  async syncLedger() {
    if (!this.tickets) return null;
    if (this.syncInFlight) { this.syncSkipped++; return null; }   // never overlap scans
    this.syncInFlight = true;
    try {
      const res = await this._syncLedgerOnce();
      this.ledgerFailCount = 0;
      return res;
    } catch (e) {
      this.ledgerFailCount++;
      throw e;
    } finally { this.syncInFlight = false; }
  }
  ledgerHealthy(now = Date.now()) {
    if (!this.tickets) return true;
    if (this.ledgerOkAt === 0) return this.ledgerFailCount === 0;
    return !!(this.ledgerView && Number.isInteger(this.ledgerView.ledger) && (now - this.ledgerOkAt) <= this.ledgerMaxAgeMs);
  }
  selfEligible() {
    try { return this._extSelfEligible() === true && this.ledgerHealthy(); } catch { return false; }
  }
  peerEligible(peerId) {
    if (peerId === this.id) return this.selfEligible();
    try { return this._extEligiblePeer(peerId) === true; } catch { return false; }
  }
  async _syncLedgerOnce() {
    const L = await scanLedger(this.tickets, { fromSid: this.fromSid, lookback: this.lookback, cache: this.scanCache });
    this.ledgerView = L;
    if (L && Number.isInteger(L.ledger)) this.ledgerOkAt = Date.now();
    for (const t of confirmedTickets(L)) this.noteConfirmed(t);
    this.feedExpiries(L);
    await this.fallbackExpiredF(L);
    const open = planOpens({ lastSid: L.lastSid, sessions: L.sessions, windowLedgers: this.windowLedgers });
    this.bankPlan = { ledger: L.ledger, lastSid: L.lastSid, salesSid: salesSession(L), open, at: new Date().toISOString() };
    if (open && this.isLeader() && !this.observe && this.relayer) {
      await this.proposePsOp(open.op, open.sid, open.body);
    }
    await this.settleTick();
    return L;
  }

  async settleTick() {
    if (this.settling || !this.tickets) return;
    const pending = this.rt && this.rt.payouts ? this.rt.payouts.pending() : [];
    if (!pending.length) return;
    this.settling = true;
    try {
      const v = await this.tickets.opsView();
      const poolAddress = this._poolAddr();
      for (const plan of pending) {
        const sid = plan.sid;
        const s = await this.tickets.session(sid);
        if (!s) {
          // Session is gone from the ledger -> inspect poolTxs to confirm R or F settlement
          let txs = [];
          try { txs = await this.tickets.poolTxs(); } catch { txs = []; }
          const r = settleFromTxs({ sid, session: 'S' + sid, txs, rows: plan.rows, seats: [{ idx: 0, address: plan.address }], pool: poolAddress });
          if (r) {
            const amt = Number(BigInt(plan.drops)) / 1e6;
            if (plan.rows.length > 0) {
              const notice = r.notices[0];
              if (r.op === 'R' && notice && notice.status === 'paid') {
                this.rt.payouts.mark(sid, 'settled', { op: 'R', tx: notice.tx, rTx: r.tx, ledger: r.ledger });
                this._emitPayout({ sid, address: plan.address, amount: notice.amount, status: 'paid', tx: notice.tx, rTx: r.tx, op: 'R' });
              } else {
                const stName = r.op === 'F' ? 'refunded-F' : 'failed';
                this.rt.payouts.mark(sid, stName, { op: r.op, tx: notice ? notice.tx : null, rTx: r.tx, ledger: r.ledger });
                this._emitPayout({ sid, address: plan.address, amount: amt, status: 'failed', tx: notice ? notice.tx : null, rTx: r.tx, op: r.op });
              }
            } else {
              // 0-payout (empty PAY): R returns bank to G; F refunds seat
              if (r.op === 'R') {
                this.rt.payouts.mark(sid, 'settled', { op: 'R', tx: null, rTx: r.tx, ledger: r.ledger });
                this._emitPayout({ sid, address: plan.address, amount: 0, status: 'paid', tx: null, rTx: r.tx, op: 'R' });
              } else {
                this.rt.payouts.mark(sid, 'refunded-F', { op: 'F', tx: null, rTx: r.tx, ledger: r.ledger });
                this._emitPayout({ sid, address: plan.address, amount: 0, status: 'failed', tx: null, rTx: r.tx, op: 'F' });
              }
            }
          } else {
            const n = (this.confirmTries.get(sid) || 0) + 1;
            this.confirmTries.set(sid, n);
            if (n >= this.confirmMaxTries) {
              this.rt.payouts.mark(sid, 'failed', { error: 'settlement-tx-not-found' });
              this._emitPayout({ sid, address: plan.address, amount: Number(BigInt(plan.drops)) / 1e6, status: 'failed', tx: null, rTx: plan.rTx || null, op: plan.op || 'R' });
            }
          }
          continue;
        }
        // Session still exists on the ledger
        if (!this.isLeader() || this.observe) continue;
        if (Number.isInteger(s.deadline) && Number.isInteger(v.ledger) && v.ledger > s.deadline) {
          await this._relayUnsignedF(plan);
        } else {
          await this.proposePsOp('R', sid, payBytes(plan.rows));
        }
      }
    } finally { this.settling = false; }
  }

  status() { return { leader: this.node.leaderId, role: this.node.role, eligible: this.selfEligible(), stage: this.protocolStage, seq: this.node.jLen(), commit: this.node.commitSeq, tick: this.node.world.tick, hash: this.engine.hash(this.node.world), players: this.rt.sector.activeShips().length, pendingPayouts: this.rt.payouts.pending().length }; }
}
