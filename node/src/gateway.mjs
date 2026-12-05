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
import { WebSocketServer } from 'ws';
import { randomBytes, verify as edVerify, createPublicKey } from 'node:crypto';
import { huntInputDigest } from './engine-hunt.mjs';
import { RM } from '../game/hunt-core.mjs';
import { TIMING_RT } from './node.mjs';   // t2360: effective timing on /health (play.timing)   // t2283 smooth: DO-format roamer rows (RM.snap)
const pubObj = pub33 => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub33).subarray(1)]), format: 'der', type: 'spki' });
export const playAuthMsg = (sid, node, nonce, address) => Buffer.from(`SHEVR-PLAY1|${sid}|${node}|${nonce}|${address}`);
const edOk = (pub, msg, sigHex) => { try { return edVerify(null, msg, pubObj(pub), Buffer.from(String(sigHex), 'hex')); } catch { return false; } };
const DROP_AFTER_MS = 6000;   // first _drop after this long (past the core STALE_MS of 5 s, so the first emit is accepted)
const DROP_RETRY_MS = 10000;  // re-emit only if the core still lists the peer after this
const DROP_MAX = 10;          // cap, including the first emit
const TAKEOVER_GRACE_MS = 15000;   // t2400c5f2: peers seeded at a leader takeover are not swept before this long after the takeover (clients need up to ~8.5 s to reach the new leader after SIGSTOP / kill)
export class PlayerGateway {
  // urls: { nodeId: 'wss://host:port/play' } (public addresses of all nodes, for redirects)
  constructor({ mgr, net, urls = {}, maxOpsPerMsg = 8, snapMs = 100, deliver = 'flush', log = () => {} }) {
    Object.assign(this, { mgr, net, urls, maxOpsPerMsg, snapMs, deliver, log });   // t2360: snapMs 200 -> 100 (10 Hz pstate/roamers); deliver 'flush' = view events go out when the leader streams the entry, not after the quorum ack   // t2283: snapMs = min gap between view snapshots per session
    this.stats = { conns: 0, authOk: 0, authFail: 0, redirects: 0, opsIn: 0, opsRejected: 0, corrections: 0, correctionRing: [], timing: { ...TIMING_RT, ...((mgr && mgr.timing) || {}), snapMs, deliver } };   // t2360: timing = effective node timing (settings cluster.timing overrides the code defaults)   // t2350: corrections = {t:'correction'} events sent to players (count + last 100: sid, who, reason, at)
    this.players = new Set();
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 64 << 10 });
    this.wss.on('connection', ws => this.onConn(ws));
    net.onPlayerUpgrade = (req, sock, head) => this.wss.handleUpgrade(req, sock, head, ws => this.wss.emit('connection', ws, req));
    mgr.onLaunch = s => {
      s.evBuf = []; s.entries = 0; s.evBySeq = new Map();
      s.cfg.hunt._onEvent = (tick, to, str) => { if (s.node && s.node.isLeader() && s.evBuf.length < 20000) s.evBuf.push([to, str]); };
      // t2360: view clients (3D browser) get the events of an entry as soon as the leader streams it (deliver-on-flush): no wait for the
      // 2 follower acks (was ~RTT to the 2nd-fastest follower + up to one batch). Display only; money still needs the >= M replayed result.
      // Journal clients ('entry' feed, they replay + check the hash) still get COMMITTED entries only.
      s.node.onEntry = e => { const evs = s.evBuf.splice(0); if (this.deliver === 'flush') this.onEntry(s, e, evs, 'view'); else s.evBySeq.set(e.seq, evs); };
      s.node.onLeader = () => { for (const c of this.players) if (c.sid === s.sid && c.holding) this.admit(c); };   // t2360b: warm standby links become live at once
      this.stats.rt = s.node.rt;   // t2360b: election counters on /health play.rt
      s.node.onCommit = e => this.onEntry(s, e, null, this.deliver === 'flush' ? 'journal' : 'all');
      { const n = s.node; this.stats.timing = { hbMs: n.hbMs, electMs: n.electMs, batchTicks: n.batchTicks, resumeDelayMs: n.resumeDelayMs, snapMs: this.snapMs, deliver: this.deliver }; } for (const c of this.players) if (c.sid === s.sid) this.admit(c); };
    this.watch = setInterval(() => this.checkRoles(), 300);
  }
  close() { clearInterval(this.watch); for (const c of this.players) try { c.ws.terminate(); } catch {} this.wss.close(); }
  send(c, m) { try { c.ws.readyState === 1 && c.ws.send(JSON.stringify(m)); } catch {} }
  onConn(ws) {
    const c = { ws, nonce: randomBytes(16).toString('hex'), authed: false }; this.stats.conns++;
    this.send(c, { t: 'hello', node: this.mgr.id, nonce: c.nonce, sessions: this.sessionList() });
    ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } this.onMsg(c, m).catch(e => this.log('gateway', e.message)); });
    ws.on('close', () => this.players.delete(c));
    setTimeout(() => { if (!c.authed) try { ws.close(4001, 'auth timeout'); } catch {} }, 10000);
  }
  sessionList() { return [...this.mgr.sessions.values()].filter(s => !['gone', 'done'].includes(s.phase)).map(s => ({ sid: s.sid, phase: s.phase, seats: s.view ? s.view.seats : null, cap: s.view ? s.view.cap : null })); }
  async keysFor(sid) {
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
    if (m.t === 'auth' && !c.authed) {
      const sid = Number(m.sid), keys = await this.keysFor(sid), pub = keys && keys[m.address];
      if (!pub || !edOk(Buffer.from(pub, 'hex'), playAuthMsg(sid, this.mgr.id, c.nonce, m.address), m.sig)) { this.stats.authFail++; this.send(c, { t: 'error', why: 'auth' }); return c.ws.close(4003, 'auth'); }
      Object.assign(c, { authed: true, sid, address: m.address, pub: Buffer.from(pub, 'hex'), fromSeq: Math.max(0, m.fromSeq | 0), view: m.feed === 'view', hold: m.hold === true }); this.stats.authOk++;   // t2360b: hold = warm standby link
      this.players.add(c); return this.admit(c);
    }
    if (m.t === 'in' && c.authed && c.live) {
      const s = this.mgr.sessions.get(c.sid); if (!s || !s.node || !s.node.isLeader() || !Array.isArray(m.ops)) return;
      for (const op of m.ops.slice(0, this.maxOpsPerMsg)) {
        const good = Array.isArray(op) && op.length === 3 && op[0] === c.address && op[1] && typeof op[1] === 'object' && edOk(c.pub, huntInputDigest(s.cfg.hunt.sid, op), op[2]);
        if (!good) { this.stats.opsRejected++; continue; }
        this.stats.opsIn++; s.clients.push([op[0], op[1], op[2]]);
      }
    }
  }
  admit(c) {
    const s = this.mgr.sessions.get(c.sid);
    if (!s || !s.node) { const lk = s && s.lobbyKeys; return this.send(c, { t: 'lobby', sid: c.sid, seats: lk ? lk.seats : null, cap: lk ? lk.cap : null }); }
    const n = s.node;
    if (!n.isLeader()) return c.hold ? this.holdOn(c, n) : this.redirect(c, n);
    c.holding = false;
    { const pk = n.world.h.room.parked.get(c.address);   // t2350: finished (final-left) player is never re-welcomed into this sid
      if (pk && pk.until === 0) { this.send(c, { t: 'finished', sid: c.sid }); c.live = false; try { c.ws.close(1000, 'finished'); } catch {} return; } }
    c.live = true; const h = s.cfg.hunt;
    if (c.view) { const h = n.world.h, w = h.welcome(c.address), rs = h.room.roamers;   // t2283: roamers as DO rows + grid (view only; core welcome untouched -> state hash unchanged)
      this.send(c, { ...w, ...(rs ? { roamers: RM.snap(rs, h.now()), roamRules: { grid: rs.grid || Math.round(Math.sqrt(rs.length)) } } : {}), sid: c.sid, node: this.mgr.id, seq: this.deliver === 'flush' ? n.journal.length : n.commitSeq, ...this.standbyOf(n) });
      // t2360: one-shot 'hull' (game/parity.mjs, emitted once at the peer's first tick) can be streamed before this socket is live now that
      // events go out at flush; re-send it from the peer state on every view welcome (display only: nft authority + hp/max, idempotent in main.js)
      const p = h.room.peers.get(c.address); if (p) this.send(c, { t: 'ev', seq: n.journal.length, list: [{ t: 'hull', nft: p.nft || 0, max: p.max, hp: p.hp, denied: 0 }] });
      return; }
    this.send(c, { t: 'welcome', sid: c.sid, node: this.mgr.id, game: h.game, seats: h.seats, me: h.seats.find(x => x.address === c.address), seq: n.commitSeq, ...this.standbyOf(n) });
    for (const e of n.journal.slice(c.fromSeq, n.commitSeq)) this.send(c, { t: 'entry', e });   // committed entries only
  }
  standbyOf(n) { const id = n.standbyId ? n.standbyId() : null; return { standby: id === null ? null : { node: id, url: this.urls[id] || null } }; }
  holdOn(c, n) {   // t2360b: a player's second (standby) link on a follower: kept open, welcomed the moment this node becomes the leader
    c.live = false; c.holding = true; const L = n.leaderId;
    this.send(c, { t: 'hold', sid: c.sid, node: this.mgr.id, leader: L, url: L === null ? null : this.urls[L] || null });
  }
  redirect(c, n) {
    this.stats.redirects++;
    const L = n.leaderId;
    this.send(c, L === null || L === this.mgr.id ? { t: 'retry', etaMs: 300 } : { t: 'redirect', leader: L, url: this.urls[L] || null });   // t2360b: etaMs = election in progress
    c.live = false; try { c.ws.close(1000, 'not leader'); } catch {}
  }
  onEntry(s, e, flushed = null, who = 'all') {   // t2360: who = 'view' (at flush) | 'journal' (at commit) | 'all' (t2370 behaviour)
    if (!s.node.isLeader()) { s.evBuf = []; return; }
    if (who === 'journal') { for (const c of this.players) if (c.live && c.sid === s.sid && !c.view) this.send(c, { t: 'entry', e }); return; }
    let evs; if (flushed) evs = flushed; else { evs = s.evBySeq.get(e.seq) || []; s.evBySeq.delete(e.seq); } ++s.entries;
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
    const now = Date.now();   // keepalive: clients switch node after a silent link (half-open TCP, dead node)
    for (const c of this.players) if (!c.pingAt || now - c.pingAt > 2000) { c.pingAt = now; this.send(c, { t: 'ping', at: now }); }
    for (const c of this.players) { const s = c.live && this.mgr.sessions.get(c.sid); if (s && s.node && !s.node.isLeader()) this.redirect(c, s.node); }
    for (const c of this.players) { if (!c.holding) continue; const s = this.mgr.sessions.get(c.sid); if (s && s.node && s.node.isLeader()) this.admit(c); }   // t2360b: fallback if onLeader was missed
    for (const s of this.mgr.sessions.values()) { if (!s.node || !s.node.isLeader() || !s.node.standbyId) continue;   // t2360b: tell live players when the standby changes
      const sb = this.standbyOf(s.node).standby, k = sb ? sb.node : null; if (k === s.sbSent) continue; s.sbSent = k;
      for (const c of this.players) if (c.live && c.sid === s.sid) this.send(c, { t: 'standby', sid: s.sid, standby: sb }); }
    this.sweepGone(now); }
  // t2360a5: a player whose socket is gone is never reported to the core (there was no _drop producer), so an empty hunt ran to its end.
  // The leader queues the core's own presence op ['', {t:'_drop', a}] once per address per disconnect, after DROP_AFTER_MS with no live socket.
  // It re-emits only if the core still lists the peer after DROP_RETRY_MS, up to DROP_MAX times. A reconnect clears the record.
  // The core applies _drop only after STALE_MS of silence (a connected / menu-only player keeps its socket), then the DO rules run:
  // RECONNECT_GRACE (ship stays) -> park RESUME_GRACE -> last one out = endSession('empty') (leftover treasure -> bank, owed -> payout rows).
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
      if (!s.seeded) { s.seeded = true; s.seen ||= new Set(); for (const a of room.peers.keys()) { s.seen.add(a); if (!gone.has(a)) gone.set(a, { since: now + TAKEOVER_GRACE_MS - DROP_AFTER_MS, sent: 0, n: 0 }); } }
      for (const addr of room.peers.keys()) {
        let live = false; for (const c of this.players) if (c.sid === s.sid && c.address === addr && c.live && c.ws.readyState === 1) { live = true; break; }
        if (live) { gone.delete(addr); (s.seen ||= new Set()).add(addr); continue; }   // reconnect starts a fresh disconnect record
        if (!s.seen || !s.seen.has(addr)) continue;   // never connected = a paid seat still to arrive (DO: latePaid keeps waiting), not a leaver
        const g = gone.get(addr); if (!g) { gone.set(addr, { since: now, sent: 0, n: 0 }); continue; }
        if (g.n >= DROP_MAX) continue;
        const wait = g.n === 0 ? DROP_AFTER_MS : DROP_RETRY_MS;
        const t0 = g.n === 0 ? g.since : g.sent;
        if (now - t0 >= wait) { g.sent = now; g.n++; this.stats.drops = (this.stats.drops || 0) + 1; s.clients.push(['', { t: '_drop', a: addr }]); }
      }
      for (const addr of [...gone.keys()]) if (!room.peers.has(addr)) gone.delete(addr);
    }
  }
}
