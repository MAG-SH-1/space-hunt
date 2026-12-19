// Player gateway (phase 3), on the node's own port: wss://<node>/play (the mesh uses '/').
//   server -> {t:'hello', node, nonce}
//   client -> {t:'auth', sid, address, fromSeq, sig}   sig = ed25519(session key, "SHEVR-PLAY1|sid|node|nonce|address")
//             the session key is the one the player put in the memo of its ticket (or a later login) Payment — every node reads it
//             from the ledger itself, so any node can authenticate any player, before and after a failover.
//   lobby   : server -> {t:'lobby', sid, seats, cap}  (until the session starts)
//   running : on the LEADER -> {t:'welcome', sid, game, seats, me:{idx}, seq} then {t:'entry', e} for every journal entry from fromSeq
//             (only entries COMMITTED by a node majority are streamed; the verified journal IS the feed: the client replays it with the same rules and checks the state hash);
//             on a FOLLOWER -> {t:'redirect', leader, url} (or {t:'retry'} during an election) and close.
//   view feed (phase 4, 3D client, auth.feed = 'view'): instead of the journal the leader sends the live-protocol messages
//             {t:'welcome', cluster:true, ...hunt.welcome(address), sid, node, seq} then {t:'ev', list:[liveMsg...]} per journal entry
//             (only the messages addressed to this player: '*', '!other', own address) and {t:'roamers', list} every 10 entries.
//             The browser trusts the leader for display only; payouts still need >= M node signatures over the replayed result.
//   keepalive: server -> {t:'ping', at} every 2 s to every authenticated player
//   inputs  : client -> {t:'in', ops:[[address, wireMsg, sig]]}  sig = ed25519(session key, huntInputDigest(sid, [address, wireMsg]))
//             the leader accepts only ops of the authenticated address with a valid signature and queues them for its next tick;
//             followers re-check every signature in the journal (a leader cannot forge inputs).
import { createPayoutNotices, sessionEndView } from './payout-notice.mjs';   // t2758: display-only payout status (hash-neutral)
import { WebSocketServer } from 'ws';
import { randomBytes, verify as edVerify, createPublicKey } from 'node:crypto';
import { huntInputDigest } from './engine-hunt.mjs';
import { RM } from '../game/hunt-core.mjs';
import { TIMING_RT } from './node.mjs';   // t2360: effective timing on /health (play.timing)   // t2283 smooth: DO-format roamer rows (RM.snap)
import { createHuntLog } from './hunt-log.mjs';   // t2715: hash-neutral hunt presence log (node.log only)
// t2641 (hole 4, node pkg B): ws-level heartbeat. ping() every PLAYER_PING_MS; a socket that answers nothing (no pong, no message) for
// timing.playerDeadMs (default 8 s, 0 = off) is terminate()d -> the usual close -> sweepGone/_drop path (half-open TCP, phone sleep). Gateway only:
// no core op, no journal change (hash-neutral). REPLACE_*: a newer authed socket of the same sid+address(+hold kind) closes the older one (4009 'replaced'),
// at most REPLACE_MAX times per address per REPLACE_WIN_MS (two live tabs must not flap; the core's conn takeover/kick still decides). LEASE_KICK_MS: hole 5.
const PLAYER_PING_MS = 2000, PLAYER_DEAD_MS = 8000, REPLACE_MAX = 3, REPLACE_WIN_MS = 60000, LEASE_KICK_MS = 3000;
const pubObj = pub33 => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub33).subarray(1)]), format: 'der', type: 'spki' });
export const playAuthMsg = (sid, node, nonce, address) => Buffer.from(`SHEVR-PLAY1|${sid}|${node}|${nonce}|${address}`);
const edOk = (pub, msg, sigHex) => { try { return edVerify(null, msg, pubObj(pub), Buffer.from(String(sigHex), 'hex')); } catch { return false; } };
const DROP_AFTER_MS = 6000;   // first _drop after this long (past the core STALE_MS of 5 s, so the first emit is accepted)
const DROP_RETRY_MS = 10000;  // re-emit only if the core still lists the peer after this
const DROP_MAX = 10;          // cap, including the first emit
// t2632 (captain t2632u): a seat whose socket stays open but sends NO signed input (menu reconnected after a lost Q leave, sign-out reload,
// hidden tab, half-open TCP) was 'present' forever -> an empty hunt ran to its timer. The leader now treats IDLE_DROP_MS of REAL input silence
// (hunt time h.now(); real input = changed state / explicit action, NOT the client's keep-alives, see ingest()) like a closed socket: it queues the core's own
// ['', {t:'_drop', a}] op. The core re-checks STALE_MS on its replicated state and runs the unchanged DO rules (RECONNECT_GRACE -> park
// RESUME_GRACE -> last one out = endSession('empty')). Leader-only + journaled -> followers replay the same op, no hashed rule changes.
// cluster.timing.idleDropMs enables it (0 / absent = off = old behaviour, the default; proposed value 90000). A player who sends input again while blipped/parked is re-welcomed
// (view feed) so its client signs a fresh _join (core: blip cleared / resumed), exactly the reconnect path.
const IDLE_DROP_MS = 0;   // OFF by default (hash-neutral: no extra journal ops, byte-identical to cwqehrs). Enable with settings cluster.timing.idleDropMs; 90000 is the value to enable (captain t2638u).
const READMIT_MS = 2000;
const IDLE_QUIET_MS = 6000;   // t2639: this long before the idle limit the leader stops forwarding a silent seat's keep-alives, so the core's STALE_MS (5 s) holds when _drop arrives
const TAKEOVER_GRACE_MS = 15000;   // t2400c5f2: peers seeded at a leader takeover are not swept before this long after the takeover (clients need up to ~8.5 s to reach the new leader after SIGSTOP / kill)
const AEV = /^\{"t":"(welcome|kill|unloaded|session-end)"/;   // t2842 zt: the only core events crew stats need (join, death, unload, end)
export class PlayerGateway {
  // urls: { nodeId: 'wss://host:port/play' } (public addresses of all nodes, for redirects)
  constructor({ mgr, net, urls = {}, maxOpsPerMsg = 8, snapMs = 100, deliver = 'flush', log = () => {}, persistent = null }) {
    Object.assign(this, { mgr, net, urls, maxOpsPerMsg, snapMs, deliver, log, persistent });
    { const v = mgr && mgr.timing ? Number(mgr.timing.idleDropMs) : NaN; this.idleDropMs = Number.isFinite(v) && v >= 0 ? v : IDLE_DROP_MS; }   // t2632   // t2360: snapMs 200 -> 100 (10 Hz pstate/roamers); deliver 'flush' = view events go out when the leader streams the entry, not after the quorum ack   // t2283: snapMs = min gap between view snapshots per session
    this.stats = { conns: 0, authOk: 0, authFail: 0, redirects: 0, opsIn: 0, opsRejected: 0, corrections: 0, correctionRing: [], timing: { ...TIMING_RT, ...((mgr && mgr.timing) || {}), snapMs, deliver } };   // t2360: timing = effective node timing (settings cluster.timing overrides the code defaults)   // t2350: corrections = {t:'correction'} events sent to players (count + last 100: sid, who, reason, at)
    this.players = new Set();
    this.hl = createHuntLog({ log: (...a) => this.log(...a), id: mgr && mgr.id });   // t2715
    // t2842 zt (crew stats N1/N3): the SAME core event feed, on EVERY node (leader and followers replay the identical hashed events), formatted by a second
    //   hunt-log instance without flood limits and handed to this.atap (node-main: analytics logTap) only - never node.log. Read-only: the strings were
    //   already folded into the state hash by the core; nothing here writes journal ops, core state or events. tick = the emitting world's tick (also right
    //   during a follower rebuild), so replays give the same keys and the analytics dedupe drops them.
    this.atap = null; this.hla = createHuntLog({ log: (...a) => { if (this.atap) try { this.atap(a); } catch {} }, id: mgr && mgr.id, perKeyMax: Number.MAX_SAFE_INTEGER, globalMax: Number.MAX_SAFE_INTEGER });
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 64 << 10 });
    this.wss.on('connection', ws => this.onConn(ws));
    net.onPlayerUpgrade = (req, sock, head) => this.wss.handleUpgrade(req, sock, head, ws => this.wss.emit('connection', ws, req));
    mgr.onLaunch = s => {
      s.evBuf = []; s.entries = 0; s.evBySeq = new Map();
      s.cfg.hunt._onEvent = (tick, to, str) => { if (this.atap && typeof str === 'string' && AEV.test(str)) try { this.hla.event(s.sid, { room: { tick } }, to, str); } catch {} if (s.node && s.node.isLeader()) { if (this.payoutStatus) str = sessionEndView(str); if (s.evBuf.length < 20000) s.evBuf.push([to, str]); this.hl.event(s.sid, s.node.world && s.node.world.h, to, str); } };   // t2715: + read-only log of a few core event types
      s.cfg.hunt._onNote = (kind, fl) => { if (!(s.node && s.node.isLeader())) return; if (kind === 'state-ok' || kind === 'state-rej' || kind === 'in-label' || kind === 'in-proto') return this.inNote(s, kind, fl); this.hl.line(s.sid, kind, fl); };   // t2721: log-only drops (guard-drop, roam-drop, fire-drop, guard-pass); never an event, never hashed
      // t2360: view clients (3D browser) get the events of an entry as soon as the leader streams it (deliver-on-flush): no wait for the
      // 2 follower acks (was ~RTT to the 2nd-fastest follower + up to one batch). Display only; money still needs the >= M replayed result.
      // Journal clients ('entry' feed, they replay + check the hash) still get COMMITTED entries only.
      s.node.onEntry = e => { const evs = s.evBuf.splice(0); if (this.deliver === 'flush') this.onEntry(s, e, evs, 'view'); else s.evBySeq.set(e.seq, evs); };
      s.node.onLeader = () => { for (const c of this.players) if (c.sid === s.sid && c.holding) this.admit(c); };   // t2360b: warm standby links become live at once
      this.stats.rt = s.node.rt;   // t2360b: election counters on /health play.rt
      s.node.onCommit = e => this.onEntry(s, e, null, this.deliver === 'flush' ? 'journal' : 'all');
      { const n = s.node; this.stats.timing = { hbMs: n.hbMs, electMs: n.electMs, batchTicks: n.batchTicks, resumeDelayMs: n.resumeDelayMs, snapMs: this.snapMs, deliver: this.deliver }; } for (const c of this.players) if (c.sid === s.sid) this.admit(c); };
    // t2758: settings cluster.timing.payoutStatus === true -> session-end payouts[] + {amount,status:'pending'} and a {t:'payout'} per row after R/F validates.
    //   Absent/false -> no change at all (old behaviour, the client keeps scanning account_tx).
    this.payoutStatus = !!(mgr && mgr.timing && mgr.timing.payoutStatus === true);
    this.payoutTick = this.payoutStatus ? createPayoutNotices({ mgr, log: (...a) => this.log(...a), sendTo: (sid, address, m) => { for (const c of this.players) if (c.authed && c.sid === sid && c.address === address) this.send(c, m); this.hl.line(sid, 'payout', { a: address, amount: m.amount, status: m.status, tx: String(m.tx || '').slice(0, 16) }); } }) : null;
    this.watch = setInterval(() => this.checkRoles(), 300);
    { const t = (mgr && mgr.timing) || {}, v = Number(t.playerDeadMs); this.deadMs = Number.isFinite(v) && v >= 0 ? v : PLAYER_DEAD_MS; }   // t2641
    this.stats.hb = { deadMs: this.deadMs, dead: 0, replaced: 0, replaceSkipped: 0, leaseKicks: 0 }; this.replaced = new Map();
    this.hbTimer = setInterval(() => this.heartbeatPlayers(), PLAYER_PING_MS);
  }
  leaderHere(sid) { try { const s = this.mgr.sessions.get(sid); return !!(s && s.node && s.node.isLeader()); } catch { return false; } }   // t2715
  close() { clearInterval(this.watch); clearInterval(this.hbTimer); for (const c of this.players) try { c.ws.terminate(); } catch {} this.wss.close(); }
  send(c, m) { try { c.ws.readyState === 1 && c.ws.send(JSON.stringify(m)); } catch {} }
  heartbeatPlayers(now = Date.now()) {   // t2641 hole 4 (+ hole 5: lease kick)
    if (this.deadMs > 0) for (const c of [...this.players]) {
      if (now - (c.seenAt || now) >= this.deadMs) { this.stats.hb.dead++; if (c.authed) this.hl.line(c.sid, 'hb-dead', { a: c.address, live: !!c.live, silentMs: now - (c.seenAt || now) }); this.players.delete(c); c.live = false; c.holding = false; try { c.ws.terminate(); } catch {} continue; }
      try { c.ws.readyState === 1 && typeof c.ws.ping === 'function' && c.ws.ping(); } catch {}
    }
    // hole 5: the leader lost its quorum lease (node.leaseLostAt) for LEASE_KICK_MS -> its live players get 'retry' (as in an election) and reconnect
    for (const c of [...this.players]) { if (!c.live) continue; const s = this.mgr.sessions.get(c.sid), n = s && s.node;
      if (n && n.isLeader() && n.leaseLostAt && now - n.leaseLostAt >= LEASE_KICK_MS) { this.stats.hb.leaseKicks++; this.hl.line(c.sid, 'lease-kick', { a: c.address }); this.send(c, { t: 'retry', etaMs: 1000 }); c.live = false; this.players.delete(c); try { c.ws.close(1000, 'no quorum'); } catch {} } }
    for (const [k, a] of this.replaced) if (!a.some(t => now - t < REPLACE_WIN_MS)) this.replaced.delete(k);
  }
  replaceOlder(c, now = Date.now()) {   // t2641 hole 4: a newer socket of the same seat replaces the older one(s) of the same kind (live/hold) on this node
    for (const o of [...this.players]) {
      if (o === c || o.sid !== c.sid || o.address !== c.address || !!o.hold !== !!c.hold) continue;
      const k = c.sid + '|' + c.address, a = (this.replaced.get(k) || []).filter(t => now - t < REPLACE_WIN_MS);
      if (a.length >= REPLACE_MAX) { this.stats.hb.replaceSkipped++; this.replaced.set(k, a); continue; }
      a.push(now); this.replaced.set(k, a); this.stats.hb.replaced++; this.hl.line(c.sid, 'replaced', { a: c.address, hold: !!c.hold });
      this.players.delete(o); o.live = false; o.holding = false; this.send(o, { t: 'revoked', reason: 'replaced' }); try { o.ws.close(4009, 'replaced'); } catch {}   // t2835 item 2: + revoked
    }
  }
  // t2835 item 2: a newer sign-in of this wallet (auth-sessions) -> every hunt socket bound to another sign-in gets revoked (+ DO authRevoked) and closes 4011.
  //   Sockets without a session token (older clients) are left to replaceOlder. Gateway only: a closed socket is an ordinary disconnect (hash-neutral).
  revokeWallet(a, keepSid) { let n = 0; for (const c of [...this.players]) if (c.address === a && c.authSid && c.authSid !== keepSid) { n++; this.hl.line(c.sid, 'auth-revoked', { a });
      this.send(c, { t: 'revoked', reason: 'session-superseded' }); this.send(c, { t: 'authRevoked', reason: 'Вход этим кошельком выполнен на другом устройстве' }); this.players.delete(c); c.live = false;
      setTimeout(() => { try { c.ws.close(4011, 'revoked'); } catch {} }, 200); }
    return n; }
  onConn(ws) {
    const c = { ws, nonce: randomBytes(16).toString('hex'), authed: false, seenAt: Date.now(), at0: Date.now() }; this.stats.conns++;
    ws.on('pong', () => { c.seenAt = Date.now(); });   // t2641: browsers answer ws ping frames by themselves
    this.send(c, { t: 'hello', node: this.mgr.id, nonce: c.nonce, sessions: this.sessionList() });
    ws.on('message', raw => { c.seenAt = Date.now(); let m; try { m = JSON.parse(raw); } catch { return; } this.onMsg(c, m).catch(e => this.hl.line(c.sid ?? 0, 'gw-error', { a: c.address || null, msg: String(e && e.message || e).slice(0, 80) })); });
    ws.on('close', (code, reason) => { this.players.delete(c); if (c.authed) this.hl.line(c.sid, 'sock-close', { a: c.address, code, why: String(reason || '').slice(0, 40) || null, live: !!c.live, hold: !!c.hold, view: !!c.view, ageMs: Date.now() - c.at0, leaderHere: this.leaderHere(c.sid) }); });   // t2715
    setTimeout(() => { if (!c.authed) try { ws.close(4001, 'auth timeout'); } catch {} }, 10000);
  }
  // t2656: live authenticated player sockets per sid on THIS node (lobby, hold or live). SessionManager gossips it ('tlsok'.pres) so the
  //   coordinator knows how many paid seats are really connected anywhere in the mesh before K / start. Read-only, no state, hash-neutral.
  presence() { const m = new Map(); for (const c of this.players) if (c.authed && c.address && Number.isInteger(c.sid) && c.ws && c.ws.readyState === 1) { let set = m.get(c.sid); if (!set) m.set(c.sid, set = new Set()); set.add(c.address); } return m; }
  sessionList() { return [...this.mgr.sessions.values()].filter(s => !['gone', 'done'].includes(s.phase)).map(s => ({ sid: s.sid, phase: s.phase, seats: s.view ? s.view.seats : null, cap: s.view ? s.view.cap : null })); }
  async keysFor(sid) {
    if (this.persistent) {   // persistent sector: concurrent CAP=1 sessions; resolve from psCluster or directly from ledger (never gated on legacy mgr.sessions)
      const pc = this.psCluster;
      if (pc && pc.ledgerView && pc.ledgerView.keysOf && pc.ledgerView.keysOf.has(sid)) {
        const ks = pc.ledgerView.keysOf.get(sid);
        if (ks && Object.keys(ks).length) return ks;
      }
      if (pc && pc.confirmed && pc.confirmed.has(sid)) {
        const t = pc.confirmed.get(sid);
        if (t && t.a && t.pub) return { [t.a]: t.pub };
      }
      if (this.mgr && this.mgr.tickets) {
        this._psKeyCache ||= new Map();
        const hit = this._psKeyCache.get(sid);
        if (hit && Date.now() - hit.at <= 2000) return hit.keys;
        const v = await this.mgr.tickets.session(sid); if (!v) return null;
        const seats = await this.mgr.tickets.seats(sid, v.seats);
        const txs = await this.mgr.tickets.poolTxs(v.opened > 0 ? v.opened : -1);
        const keys = await this.mgr.tickets.sessionKeys(sid, seats.map(x => x.address), txs);
        this._psKeyCache.set(sid, { at: Date.now(), keys });
        return keys;
      }
    }
    const s = this.mgr.sessions.get(sid); if (!s) return null;
    if (s.cfg) return s.cfg.pub.keys;
    if (!s.lobbyKeys || Date.now() - s.lobbyKeys.at > 2000) {   // lobby: read seats + memos from the ledger (read-only)
      const v = await this.mgr.tickets.session(sid); if (!v) return null;
      const seats = await this.mgr.tickets.seats(sid, v.seats), txs = await this.mgr.tickets.poolTxs(v.opened > 0 ? v.opened : -1);  // t2141: same window as huntConfig
      s.lobbyKeys = { at: Date.now(), keys: await this.mgr.tickets.sessionKeys(sid, seats.map(x => x.address), txs), seats: seats.length, cap: v.cap };
    }
    return s.lobbyKeys.keys;
  }
  async onMsg(c, m) {
    if (this.persistent && !c.authed && (m.t === 'spectate' || (m.t === 'auth' && m.role === 'spectator'))) {
      const addr = typeof m.address === 'string' && m.address ? m.address.slice(0, 48) : 'spectator';
      Object.assign(c, { authed: true, spectator: true, sid: 0, address: addr, pub: null, fromSeq: 0, view: true, hold: false });
      this.stats.authOk++; this.hl.line(0, 'auth', { a: addr, role: 'spectator' });
      this.players.add(c); return this.psAdmit(c);
    }
    if (m.t === 'auth' && !c.authed) {
      const sid = Number(m.sid), keys = await this.keysFor(sid), pub = keys && keys[m.address];
      if (!pub || !edOk(Buffer.from(pub, 'hex'), playAuthMsg(sid, this.mgr.id, c.nonce, m.address), m.sig)) { this.stats.authFail++; this.hl.line(sid, 'auth-fail', { a: typeof m.address === 'string' ? m.address.slice(0, 36) : null, keys: !!keys }); this.send(c, { t: 'error', why: 'auth' }); return c.ws.close(4003, 'auth'); }
      // t2835 item 2: optional sh-session token in the auth frame -> this socket belongs to that sign-in; an older sign-in of the wallet is closed (4011)
      if (typeof m.session === 'string' && m.session && this.auth) { let v = null; try { v = await this.auth.verify(m.session); } catch {}
        if (v && v.address === m.address && v.sid) { c.authSid = v.sid; if (this.sessions && this.sessions.see(v) === 'revoked') { this.stats.revoked = (this.stats.revoked || 0) + 1; this.hl.line(sid, 'auth-revoked', { a: m.address }); this.send(c, { t: 'revoked', reason: 'session-superseded' }); return c.ws.close(4011, 'revoked'); } } }
      Object.assign(c, { authed: true, sid, address: m.address, pub: Buffer.from(pub, 'hex'), fromSeq: Math.max(0, m.fromSeq | 0), view: m.feed === 'view', hold: m.hold === true }); this.stats.authOk++; this.hl.line(sid, 'auth', { a: m.address, view: m.feed === 'view', hold: m.hold === true, leaderHere: this.leaderHere(sid) });   // t2715   // t2360b: hold = warm standby link
      this.players.add(c); this.replaceOlder(c); return this.admit(c);
    }
    if (m.t === 'in' && c.authed && c.live && this.persistent) return this.psInput(c, m);   // persistent sector inputs
    if (m.t === 'in' && c.authed && c.live) {
      const s = this.mgr.sessions.get(c.sid); if (!s || !s.node || !s.node.isLeader() || !Array.isArray(m.ops)) return;
      for (const op of m.ops.slice(0, this.maxOpsPerMsg)) {
        const good = Array.isArray(op) && op.length === 3 && op[0] === c.address && op[1] && typeof op[1] === 'object' && edOk(c.pub, huntInputDigest(s.cfg.hunt.sid, op), op[2]);
        if (!good) { this.stats.opsRejected++; continue; }
        this.ingest(c, s, op);
      }
    }
  }
  // t2639 (Lexx audit hole #1): the client's own keep-alives ('state' about once a second while standing still, 'clock' every 5 s) refresh the core's
  // peer.lastIn, so lastIn can NOT measure idleness. With idleDropMs > 0 the leader gateway keeps its own real-input clock per seat (hunt time,
  // gateway memory only: not in the core, the journal, core events or the state hash):
  //   real input = a 'state' whose [x,y,z,yaw,pitch,eng] differs from the previous 'state' of that seat, or an explicit action (fire, loot, unload,
  //   repair, pay-next, noop = the client's keep-alive that is sent ONLY on a real key/pointer event while the countdown is visible).
  //   NOT input: an unchanged 'state', 'clock', '_join', '_leave', guard-* / hit / died / roam-hit etc. (consequences, not the player).
  // From (idleDropMs - IDLE_QUIET_MS) of real silence the leader stops forwarding the seat's unchanged 'state' and 'clock' to the core, so the core's
  // lastIn ages and its own STALE_MS check accepts the later ['', {t:'_drop'}] (an unmodified core, replay-safe on old nodes too).
  // idleDropMs 0 (default): none of this runs and every op is forwarded exactly as before.
  inputRec(s, addr, h) { const m = (s.inp ||= new Map()); let r = m.get(addr); if (!r) { r = { t: typeof h.now === 'function' ? h.now() : h.room.tick * 50, k: null }; m.set(addr, r); } return r; }
  realInput(r, m) {
    switch (m.t) {
      case 'state': { const k = [m.x, m.y, m.z, m.yaw, m.pitch, m.eng].join('|'); const ch = r.k !== null && k !== r.k; r.k = k; return ch; }
      case 'noop': case 'fire': case 'loot': case 'unload': case 'repair': case 'pay-next': return true;
      default: return false;
    }
  }
  ingest(c, s, op) {
    this.stats.opsIn++;
    if (op[1] && (op[1].t === '_join' || op[1].t === '_leave')) { const h0 = s.node && s.node.world && s.node.world.h; this.hl.line(s.sid, op[1].t === '_join' ? 'op-join' : 'op-leave', { a: op[0], final: op[1].t === '_leave' ? !!op[1].final : undefined, conn: op[1].c == null ? null : String(op[1].c).slice(0, 12), tick: h0 && h0.room ? h0.room.tick : null }); }   // t2715
    const h = this.idleDropMs > 0 && s.node && s.node.world && s.node.world.h;
    if (!h || !h.room || !op[1] || typeof op[1] !== 'object') { s.clients.push([op[0], op[1], op[2]]); c.opAt = Date.now(); return; }
    const r = this.inputRec(s, c.address, h), m = op[1], gnow = typeof h.now === 'function' ? h.now() : h.room.tick * 50, real = this.realInput(r, m);
    if (real) r.t = gnow;
    else if ((m.t === 'state' || m.t === 'clock') && gnow - r.t >= this.idleDropMs - IDLE_QUIET_MS) { this.stats.idleHeld = (this.stats.idleHeld || 0) + 1; return; }   // keep-alive of a silent seat: not forwarded
    s.clients.push([op[0], op[1], op[2]]);
    if (real) { c.opAt = Date.now(); if (c.view) this.readmitIfAway(c, s); }   // an away (blipped / parked) seat is re-welcomed only by REAL input, never by a keep-alive
  }
  // ---- persistent sector (protocol shevr-persistent-1) ----
  // Auth already proved the ticket: keysFor(sid) reads the session key from the player's validated ticket payment memo on the ledger.
  psAdmit(c) {
    const ps = this.persistent, sid = c.sid, a = c.address;
    if (this.psCluster && !this.psCluster.isLeader()) {   // players & spectators talk to the persistent-sector leader only
      const L = this.psCluster.node.leaderId; this.stats.redirects++;
      return this.send(c, L === null || L === this.mgr.id ? { t: 'retry', etaMs: 300 } : { t: 'redirect', leader: L, url: this.urls[L] || null });
    }
    if (c.spectator) {
      c.live = true; c.psSeq = 0;
      this.hl.line(0, 'admit', { a, to: 'persistent-spectator' });
      return this.send(c, { ...ps.welcome(null), sid: 0, spectator: true, me: null, you: null });
    }
    if (!this.psCluster && !ps.bySid.has(sid)) {   // standalone unit-test mode only; cluster mode admits only ledger-confirmed journaled tickets
      const r = ps.apply(['ticket', a, sid, null]);
      if (r && r.ok === false && r.why !== 'ticket-already-applied') { this.hl.line(sid, 'ps-refused', { a, why: r.why }); this.send(c, { t: 'ps-refused', sid, why: r.why, limit: r.limit }); c.live = false; return; }
    }
    if (this.psCluster && !ps.bySid.has(sid)) { c.psWait = true; return this.send(c, { t: 'ps-wait', sid, why: 'ticket confirmation is being journaled' }); }
    c.live = true; c.psSeq = 0;
    this.hl.line(sid, 'admit', { a, to: 'persistent' });
    return this.send(c, { ...ps.welcome(a), sid });
  }
  psInput(c, m) {
    if (c.spectator || !c.pub || !Array.isArray(m.ops)) return;   // spectators are strictly read-only
    const ps = this.persistent;
    for (const op of m.ops.slice(0, this.maxOpsPerMsg)) {
      const good = Array.isArray(op) && op.length === 3 && op[0] === c.address && op[1] && typeof op[1] === 'object' && edOk(c.pub, huntInputDigest(c.sid, op), op[2]);
      if (!good) { this.stats.opsRejected++; continue; }
      const w = op[1];
      if (w.t !== 'ps') continue;
      if (this.psCluster) { if (this.psCluster.isLeader()) this.psCluster.pushInput([op[0], op[1], op[2]]); continue; }   // journaled by the leader, replayed by followers
      if (w.k === 'move' && [w.x, w.y].every(Number.isFinite)) ps.apply(['input', c.address, 'move', w.x, w.y, Number.isFinite(w.z) ? w.z : 0]);
      else if (w.k === 'loot' && typeof w.a === 'string') ps.apply(['input', c.address, 'loot', w.a]);
      else if (w.k === 'unload') ps.apply(['input', c.address, 'unload']);
      else if (w.k === 'dock') ps.apply(['input', c.address, 'dock']);
      else if (w.k === 'exit') ps.apply(['input', c.address, 'exit']);
      else if (w.k === 'guard-hit' && typeof w.a === 'string') ps.apply(['input', c.address, 'guard-hit', w.a, Math.floor(+w.i)]);
      else if (w.k === 'roam-hit' && Number.isInteger(w.i)) ps.apply(['input', c.address, 'roam-hit', w.i, Number.isFinite(w.dmg) ? w.dmg : undefined]);
      else if (w.k === 'fire') ps.apply(['input', c.address, 'fire', { dx: w.dx, dy: w.dy, dz: w.dz, volleyIndex: w.volleyIndex, seq: w.seq }]);
    }
  }
  // called by node-main every tick: state + appearance events to every persistent player & spectator
  psBroadcast() {
    const ps = this.persistent; if (!ps) return;
    if (this.psCluster) for (const c of this.players) if (c.psWait && c.authed && !c.spectator && ps.bySid.has(c.sid)) { c.psWait = false; c.live = true; this.send(c, { ...ps.welcome(c.address), sid: c.sid }); }
    const ev = ps.drainEvents();
    const cb = ps.drainCombat ? ps.drainCombat() : [];
    for (const c of this.players) {
      if (!c.live || !c.authed) continue;
      this.send(c, ps.snapshotFor(c.spectator ? null : c.address));
      if (ev.length) this.send(c, { t: 'ps-appear-list', list: ev });
      for (const m of cb) if (!m.to || (!c.spectator && m.to === c.address)) { const { to, ...rest } = m; this.send(c, rest); }
      if (c.spectator || c.psEnded) continue;
      const p = ps.sector.players.get(c.address);
      if (!p) {
        const res = [...ps.sector.results].reverse().find(r => { const t = ps.tickets.get(r.key); return t && t.sid === c.sid && r.address === c.address; });
        if (res) { c.psEnded = true; const t = ps.tickets.get(res.key); const plan = t ? ps.payouts.bySid.get(t.sid) : null;
          this.send(c, { t: 'ps-exit', sid: c.sid, reason: res.reason, paid: res.paid, lost: res.lost, collected: res.collected, payout: plan ? { drops: plan.drops, state: plan.state, ...(plan.tx !== undefined ? { tx: plan.tx } : {}), ...(plan.rTx !== undefined ? { rTx: plan.rTx } : {}) } : null }); }
      }
    }
  }
  psPayoutNotice(m) {
    if (!m) return;
    const numSid = Number(m.psSid != null ? m.psSid : String(m.sid || '').replace(/^S/i, ''));
    const out = { t: 'payout', sid: m.sid || (numSid ? 'S' + numSid : null), address: m.address, status: m.status, amount: m.amount, tx: m.tx || null, ...(m.rTx ? { rTx: m.rTx } : {}), ...(m.op ? { op: m.op } : {}) };
    for (const c of this.players) {
      if (!c.authed) continue;
      if (c.address === m.address && (!numSid || c.sid === numSid)) this.send(c, out);
    }
    this.hl.line(numSid || 0, 'ps-payout', { a: m.address, amount: m.amount, status: m.status, tx: String(m.tx || '').slice(0, 16) });
  }
  admit(c) {
    if (this.persistent) return this.psAdmit(c);   // persistent sector (only when node-main attached a runtime; default null = unchanged hunt flow)
    const s = this.mgr.sessions.get(c.sid);
    if (!s || !s.node) { const lk = s && s.lobbyKeys; this.hl.line(c.sid, 'admit', { a: c.address, to: 'lobby' }); return this.send(c, { t: 'lobby', sid: c.sid, seats: lk ? lk.seats : null, cap: lk ? lk.cap : null, ...(typeof this.mgr.timesOf === 'function' ? this.mgr.timesOf(s) : {}) }); }   // t2721: + serverNow / lobbyEndsAt / verifyEndsAt / startAt (epoch ms, view only)
    const n = s.node;
    if (!n.isLeader()) { this.hl.line(c.sid, 'admit', { a: c.address, to: c.hold ? 'hold' : 'redirect', leader: n.leaderId ?? null }); return c.hold ? this.holdOn(c, n) : this.redirect(c, n); }
    c.holding = false;
    { const pk = n.world.h.room.parked.get(c.address);   // t2350: finished (final-left) player is never re-welcomed into this sid
      if (pk && pk.until === 0) { this.hl.line(c.sid, 'admit', { a: c.address, to: 'finished' }); this.send(c, { t: 'finished', sid: c.sid }); c.live = false; try { c.ws.close(1000, 'finished'); } catch {} return; } }
    c.live = true; const h = s.cfg.hunt;
    if (c.view) { const h = n.world.h, w = h.welcome(c.address), rs = h.room.roamers;   // t2283: roamers as DO rows + grid (view only; core welcome untouched -> state hash unchanged)
      const idl = this.idleInfo(s, h, c.address);   // t2638: node's real idle countdown (hunt time), gateway-level only: not in the core welcome, hash, core events or journal
      // t2656 (Игра t2655 (4)(5)): you.role only when the core already has the seat as a peer (= its own signed _join arrived over an authenticated
      //   socket); seat {address, role, joined} always. role: hunter | pending (paid, not joined yet) | parked | spectator. Display only, not hashed.
      const rm = h.room, role = rm.peers.has(c.address) ? 'hunter' : rm.latePaid.has(c.address) ? 'pending' : rm.parked.has(c.address) ? 'parked' : rm.seats.has(c.address) ? 'pending' : rm.noDock && rm.noDock.has(c.address) ? 'no-dock' : 'spectator';   // t2835: no-dock = paid, no dock on the map (refund)
      this.hl.line(c.sid, 'admit', { a: c.address, to: 'welcome', role, tick: rm.tick, phase: rm.phase });   // t2715
      const seatInfo = { seat: { address: c.address, role, joined: role === 'hunter' }, ...(w && w.you ? { you: { ...w.you, address: w.you.address || c.address, role } } : {}) };
      this.send(c, { ...w, ...seatInfo, docks: (s.cfg.hunt.game && s.cfg.hunt.game.docks) || [],   /* t2835: temporary docks of THIS session (game/temp-docks.mjs) */ ...(rs ? { roamers: RM.snap(rs, h.now()), roamRules: { grid: rs.grid || Math.round(Math.sqrt(rs.length)) } } : {}), ...(idl ? { idle: idl } : {}), sid: c.sid, node: this.mgr.id, seq: this.deliver === 'flush' ? n.journal.length : n.commitSeq, ...this.standbyOf(n) });
      // t2360: one-shot 'hull' (game/parity.mjs, emitted once at the peer's first tick) can be streamed before this socket is live now that
      // events go out at flush; re-send it from the peer state on every view welcome (display only: nft authority + hp/max, idempotent in main.js)
      const p = h.room.peers.get(c.address); if (p) this.send(c, { t: 'ev', seq: n.journal.length, list: [{ t: 'hull', nft: p.nft || 0, max: p.max, hp: p.hp, denied: 0 }] });
      return; }
    { const me = h.seats.find(x => x.address === c.address); this.send(c, { t: 'welcome', sid: c.sid, node: this.mgr.id, game: h.game, seats: h.seats, me, you: { address: c.address, role: me ? 'hunter' : 'spectator' }, seq: n.commitSeq, ...this.standbyOf(n) }); }   // t2656: you (Игра t2655 (4))
    for (const e of n.journal.slice(c.fromSeq, n.commitSeq)) this.send(c, { t: 'entry', e });   // committed entries only
  }
  // t2638 (captain t2638u): the seat's idle countdown for the client (pause menu always, HUD banner at <= 30 s). Derived from the core's existing
  // the gateway's real-input clock (t2639; NOT peer.lastIn, keep-alives refresh that) -> same value the idle drop uses. Sent only to the seat itself, only as a view message ({t:'ev', list:[{t:'idle'}]},
  // like the one-shot 'hull'): never written to the core, the journal, core events or the state hash. idleDropMs 0 (default) -> nothing is sent.
  idleInfo(s, h, addr) {
    const p = h && h.room && h.room.peers.get(addr);
    if (!(this.idleDropMs > 0) || !h || !p) return null;
    const at = typeof h.now === 'function' ? h.now() : h.room.tick * 50, quiet = Math.max(0, at - this.inputRec(s, addr, h).t);   // t2639: real-input clock, not lastIn
    return { limitMs: this.idleDropMs, leftMs: p.blip ? 0 : Math.max(0, Math.round(this.idleDropMs - quiet)), at };
  }
  sendIdle(now) {   // called with the sweep clock; one message per second per seat (and at once when a reset moves the whole-second value)
    if (!(this.idleDropMs > 0)) return;
    for (const c of this.players) {
      if (!c.live || !c.view || !c.address) continue;
      const s = this.mgr.sessions.get(c.sid); if (!s || !s.node || !s.node.isLeader() || !s.node.world || !s.node.world.h) continue;
      const h = s.node.world.h, room = h.room; if (!room || room.phase === 'end' || !room.world || (room.phase !== 'hunt' && room.phase !== 'extract')) continue;
      const info = this.idleInfo(s, h, c.address); if (!info) continue;
      const key = Math.ceil(info.leftMs / 1000);
      if (key === c.idleKey && now - (c.idleAt || 0) < 5000) continue;
      c.idleKey = key; c.idleAt = now; this.stats.idleMsgs = (this.stats.idleMsgs || 0) + 1;
      this.send(c, { t: 'ev', seq: s.node.journal ? s.node.journal.length : 0, list: [{ t: 'idle', ...info }] });
    }
  }
  // t2721 (Lexx 08:47): per-player input trace, ~1 line/s: node ship pos vs the client's last 'state' pos + how many state/gameplay messages were applied (ok),
  // dropped for a connection-label mismatch (label, hunt-core 'm.c !== p.conn'), refused by protocol() (proto: epoch/seq/rate) or refused by movement() (rej).
  // On a label/proto drop the client ALSO gets a display-only reply {t:'input-dropped'} (<= 1/s per player). Gateway-level only: the core event stream, journal and hash are untouched.
  inNote(s, kind, fl) {
    const now = Date.now(), a = fl.a, r1 = v => Math.round(+v), rp = v => Array.isArray(v) ? v.map(r1) : v; if (!a) return;
    const m = s.posAgg || (s.posAgg = new Map()); let g = m.get(a); if (!g) { g = { at: 0, ok: 0, rej: 0, label: 0, proto: 0, why: null, have: null, got: null, node: null, client: null, st: null, r: { 'in-label': { at: 0, n: 0 }, 'in-proto': { at: 0, n: 0 } } }; m.set(a, g); }
    if (kind === 'state-ok') { g.ok++; g.st = 'ok'; g.node = fl.node; g.client = fl.client; }
    else if (kind === 'state-rej') { g.rej++; g.st = 'rej'; g.why = fl.why; g.node = fl.node; g.client = fl.client; }
    else if (kind === 'in-label') { g.label++; g.st = 'label'; g.have = fl.have; g.got = fl.got; g.why = 'label:' + fl.t; g.r['in-label'].n++; }
    else { g.proto++; g.st = 'proto'; g.why = fl.why; g.r['in-proto'].n++; }
    const rr = g.r[kind];
    if (rr && rr.n && now - rr.at >= 1000) {   // reply to the client (+ one hunt-log line with both labels), at most 1/s per player
      const reply = kind === 'in-label' ? { t: 'input-dropped', why: 'label', msg: fl.t, have: fl.have, got: fl.got, n: rr.n } : { t: 'input-dropped', why: 'proto', code: fl.why, msg: fl.t, n: rr.n, haveEp: fl.haveEp, gotEp: fl.gotEp, haveSeq: fl.haveSeq, gotSeq: fl.gotSeq };   // t2723: code is explicit (connection-epoch | replayed-sequence | invalid-sequence | message-rate | action-rate) + have/got epoch prefix and seq
      this.hl.line(s.sid, kind === 'in-label' ? 'label-drop' : 'proto-drop', { a, msg: fl.t, ...(kind === 'in-label' ? { have: fl.have, got: fl.got } : { code: fl.why, haveEp: fl.haveEp, gotEp: fl.gotEp, haveSeq: fl.haveSeq, gotSeq: fl.gotSeq }), n: rr.n, tick: fl.tick }, true);
      for (const c of this.players) if (c.sid === s.sid && c.address === a && c.live && c.view) this.send(c, reply);
      rr.at = now; rr.n = 0;
    }
    if (now - g.at >= 1000) {
      if (g.at) { const n = g.node, c = g.client; this.hl.line(s.sid, 'pos', { a, node: rp(n), client: rp(c), d: n && c ? r1(Math.hypot(n[0] - c[0], n[1] - c[1], n[2] - c[2])) : null, st: g.st, k: g.ok + '/' + g.rej + '/' + g.label + '/' + g.proto, ...(g.why ? { why: g.why } : {}), tick: fl.tick }, true); }
      g.at = now; g.ok = g.rej = g.label = g.proto = 0; g.why = null;
    }
  }
  readmitIfAway(c, s) {   // t2632: input from a seat the core holds as blipped (reconnect grace) or parked (resume grace) -> re-welcome -> signed _join
    const h = s.node && s.node.world && s.node.world.h, room = h && h.room; if (!room || room.phase === 'end') return;
    const p = room.peers.get(c.address), pk = room.parked.get(c.address);
    if (!((p && p.blip) || (!p && pk && pk.until !== 0))) return;
    const t = Date.now(); if (t - (c.readmitAt || 0) < READMIT_MS) return; c.readmitAt = t;
    this.stats.readmits = (this.stats.readmits || 0) + 1; this.hl.line(c.sid, 'readmit', { a: c.address, tick: room.tick, blip: !!(p && p.blip), parked: !!pk }); this.admit(c);
  }
  spreadMs(sid) { const s = this.mgr && this.mgr.sessions && this.mgr.sessions.get(sid); const n = s && s.cfg && s.cfg.pub ? s.cfg.pub.seats.length : (s && s.view ? s.view.seats : 0); return Math.max(250, Math.min(4000, (n | 0) * 25)); }
  standbyOf(n) { const id = n.standbyId ? n.standbyId() : null; return { standby: id === null ? null : { node: id, url: this.urls[id] || null } }; }
  holdOn(c, n) {   // t2360b: a player's second (standby) link on a follower: kept open, welcomed the moment this node becomes the leader
    c.live = false; c.holding = true; const L = n.leaderId;
    this.send(c, { t: 'hold', sid: c.sid, node: this.mgr.id, leader: L, url: L === null ? null : this.urls[L] || null });
  }
  redirect(c, n) {
    this.stats.redirects++;
    if (c.authed && c.live) this.hl.line(c.sid, 'redirect', { a: c.address, leader: n.leaderId ?? null });   // t2715: a live player moved off this node (leader change)
    const L = n.leaderId;
    this.send(c, L === null || L === this.mgr.id ? { t: 'retry', etaMs: 300, spreadMs: this.spreadMs(c.sid) } : { t: 'redirect', leader: L, url: this.urls[L] || null, spreadMs: this.spreadMs(c.sid) });   // t2656: spreadMs = reconnect jitter window (Игра t2655 (2))   // t2360b: etaMs = election in progress
    c.live = false; try { c.ws.close(1000, 'not leader'); } catch {}
  }
  onEntry(s, e, flushed = null, who = 'all') {   // t2360: who = 'view' (at flush) | 'journal' (at commit) | 'all' (t2370 behaviour)
    if (!s.node.isLeader()) { s.evBuf = []; return; }
    if (who === 'journal') { for (const c of this.players) if (c.live && c.sid === s.sid && !c.view) this.send(c, { t: 'entry', e }); return; }
    let evs; if (flushed) evs = flushed; else { evs = s.evBySeq.get(e.seq) || []; s.evBySeq.delete(e.seq); } ++s.entries;
    if (s.node.world && s.node.world.h) this.hl.watch(s.sid, s.node.world.h);   // t2715: seat transitions (read-only)
    for (const x of evs) if (typeof x[1] === 'string' && x[1].startsWith('{"t":"correction"')) { this.stats.corrections++; try { const r = JSON.parse(x[1]); this.stats.correctionRing.push(/* t2370: [at, sid, who, reason, d, allowed] */ [Date.now(), s.sid, String(x[0]).slice(0, 8), r.reason || null, r.d ?? null, r.allowed ?? null]); if (this.stats.correctionRing.length > 100) this.stats.correctionRing.shift(); } catch {} }
    // t2283 smooth: view snapshots (display only, NOT part of the journal / state hash) at most every snapMs per session, built once
    // and sent to every view client: roamers in the DO format [k,x,y,z,vx,vy,vz,hp,alive,target,respawnLeftMs] + grid (was objects
    // without velocity every 10 entries = ~2 s), and 'pstate' rows [address,x,y,z,vx,vy,vz,yaw,pitch] of live ships (server velocity).
    const t = Date.now(), snap = t - (s.snapAt || 0) >= this.snapMs ? this.viewSnap(s, t) : null; if (snap) s.snapAt = t;
    for (const c of this.players) {
      if (!c.live || c.sid !== s.sid) continue;
      if (!c.view) { if (who === 'all') this.send(c, { t: 'entry', e }); continue; }
      const mine = evs.filter(([to]) => to === '*' || to === c.address || (to[0] === '!' && to.slice(1) !== c.address)).map(x => x[1]);
      if (mine.length) try { c.ws.readyState === 1 && c.ws.send('{"t":"ev","seq":' + (e.seq ?? 0) + ',"list":[' + mine.join(',') + ']}'); } catch {}
      if (snap) for (const str of snap) try { c.ws.readyState === 1 && c.ws.send(str); } catch {}
    }
  }
  viewSnap(s, t) {
    const h = s.node.world.h, room = h.room, out = [], r1 = v => Math.round((+v || 0) * 10) / 10, r3 = v => Math.round((+v || 0) * 1000) / 1000;
    const rs = room.roamers; if (rs && rs.length) out.push(JSON.stringify({ t: 'roamers', at: t, grid: rs.grid || Math.round(Math.sqrt(rs.length)), list: RM.snap(rs, h.now()) }));
    const ps = []; for (const p of room.peers.values()) if (p.alive && !p.dead) { const a = p.authority || {}; ps.push([p.address, r1(p.x), r1(p.y), r1(p.z), r1(a.vx), r1(a.vy), r1(a.vz), r3(p.yaw), r3(p.pitch)]); }
    if (ps.length) out.push(JSON.stringify({ t: 'pstate', at: t, list: ps }));
    return out;
  }
  checkRoles() {
    const now = Date.now(); if (this.payoutTick) try { this.payoutTick(now); } catch {}   // keepalive: clients switch node after a silent link (half-open TCP, dead node)
    for (const c of this.players) if (!c.pingAt || now - c.pingAt > 2000) { c.pingAt = now; this.send(c, { t: 'ping', at: now }); }
    for (const c of this.players) { const s = c.live && this.mgr.sessions.get(c.sid); if (s && s.node && !s.node.isLeader()) this.redirect(c, s.node); }
    for (const c of this.players) { if (!c.holding) continue; const s = this.mgr.sessions.get(c.sid); if (s && s.node && s.node.isLeader()) this.admit(c); }   // t2360b: fallback if onLeader was missed
    for (const s of this.mgr.sessions.values()) { if (!s.node || !s.node.isLeader() || !s.node.standbyId) continue;   // t2360b: tell live players when the standby changes
      const sb = this.standbyOf(s.node).standby, k = sb ? sb.node : null; if (k === s.sbSent) continue; s.sbSent = k;
      for (const c of this.players) if (c.live && c.sid === s.sid) this.send(c, { t: 'standby', sid: s.sid, standby: sb }); }
    this.sweepGone(now); this.sendIdle(now); }
  // t2360a5: a player whose socket is gone is never reported to the core (there was no _drop producer), so an empty hunt ran to its end.
  // The leader queues the core's own presence op ['', {t:'_drop', a}] once per address per disconnect, after DROP_AFTER_MS with no live socket.
  // It re-emits only if the core still lists the peer after DROP_RETRY_MS, up to DROP_MAX times. A reconnect clears the record.
  // The core applies _drop only after STALE_MS of silence (a connected / menu-only player keeps its socket), then the DO rules run:
  // RECONNECT_GRACE (ship stays) -> park RESUME_GRACE -> last one out = endSession('empty') (leftover treasure -> bank, owed -> payout rows).
  // t2632: open socket, no input for idleDropMs of hunt time -> same _drop as a closed socket (emit cadence/cap as for gone sockets).
  sweepIdle(s, room, addr, now) {
    if (!(this.idleDropMs > 0)) return;
    const h = s.node.world.h, p = room.peers.get(addr); if (!p) return;
    const gnow = typeof h.now === 'function' ? h.now() : room.tick * 50, quiet = gnow - this.inputRec(s, addr, h).t;   // t2639: real-input clock
    const idle = (s.idle ||= new Map());
    if (p.blip || quiet < this.idleDropMs) { if (!p.blip) idle.delete(addr); return; }   // active again (or already in the core's grace)
    const r = idle.get(addr) || { sent: 0, n: 0 }; idle.set(addr, r);
    if (r.n >= DROP_MAX || (r.n > 0 && now - r.sent < DROP_RETRY_MS)) return;
    r.sent = now; r.n++; this.stats.idleDrops = (this.stats.idleDrops || 0) + 1; this.stats.drops = (this.stats.drops || 0) + 1;
    s.clients.push(['', { t: '_drop', a: addr }]); this.hl.line(s.sid, 'drop-emit', { a: addr, why: 'idle', n: r.n, quietMs: quiet, tick: room.tick });
  }
  sweepGone(now) {
    for (const s of this.mgr.sessions.values()) {
      if (s.node && !s.node.isLeader()) s.seeded = false;   // t2400c5f: leader tenure ends, the next takeover seeds again
      if (!s.node || !s.clients || !s.node.isLeader() || !s.node.world || !s.node.world.h) continue;
      const room = s.node.world.h.room; if (!room || room.phase === 'end' || !room.world) continue;
      const gone = (s.gone ||= new Map());
      // t2400c5f/f2: leader change while players are leaving. 'seen' is per gateway, so a NEW leader never saw the peers that left and never emitted
      // _drop -> the hunt never ended. Every peer in the core's room entered by its own _join (cluster, requireJoin) = it was connected at some point:
      // at takeover seed 'seen' from the core's peers. f2: seeded peers get a disconnect record that starts TAKEOVER_GRACE_MS after the takeover
      // (since = now + TAKEOVER_GRACE_MS - DROP_AFTER_MS), so clients still reconnecting to the new leader are not dropped on the 6 s clock. A reconnect
      // clears the record as usual; the emit cadence and cap are unchanged. A never-entered paid seat is in latePaid, not in peers.
      if (!s.seeded) { s.seeded = true; s.seen ||= new Set(); for (const [a, p] of room.peers) { if (this.mgr && this.mgr.lead && this.mgr.lead.presenceGate && !(p && p.conn)) continue;   /* t2656: never seed a seat that never sent anything (S115/S116 fast drop) */ s.seen.add(a); if (!gone.has(a)) gone.set(a, { since: now + TAKEOVER_GRACE_MS - DROP_AFTER_MS, sent: 0, n: 0 }); } this.hl.line(s.sid, 'seed', { peers: room.peers.size, seen: s.seen.size, tick: room.tick }); }
      for (const addr of room.peers.keys()) {
        let live = false; for (const c of this.players) if (c.sid === s.sid && c.address === addr && c.live && c.ws.readyState === 1) { live = true; break; }
        if (live) { gone.delete(addr); (s.seen ||= new Set()).add(addr); this.sweepIdle(s, room, addr, now); continue; }   // reconnect starts a fresh disconnect record
        if (!s.seen || !s.seen.has(addr)) continue;   // never connected = a paid seat still to arrive (DO: latePaid keeps waiting), not a leaver
        const g = gone.get(addr); if (!g) { gone.set(addr, { since: now, sent: 0, n: 0 }); continue; }
        if (g.n >= DROP_MAX) continue;
        const wait = g.n === 0 ? DROP_AFTER_MS : DROP_RETRY_MS;
        const t0 = g.n === 0 ? g.since : g.sent;
        if (now - t0 >= wait) { g.sent = now; g.n++; this.stats.drops = (this.stats.drops || 0) + 1; s.clients.push(['', { t: '_drop', a: addr }]); this.hl.line(s.sid, 'drop-emit', { a: addr, why: 'gone', n: g.n, goneMs: now - g.since, tick: room.tick }); }
      }
      for (const addr of [...gone.keys()]) if (!room.peers.has(addr)) gone.delete(addr);
      if (s.idle) for (const addr of [...s.idle.keys()]) if (!room.peers.has(addr)) s.idle.delete(addr);   // t2632
    }
  }
}
