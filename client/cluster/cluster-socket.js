// ClusterSocket (phase 4): a WebSocket look-alike for the 3D client (main.js) that talks to the CLUSTER instead of the server.
//   main.js keeps its live protocol; one line changes:  ws = CLUSTER ? SH_CLUSTER.socket(url) : new WebSocket(url)
//   - connects to a random node's wss /play, authenticates with the browser game key (game-key.js), view feed
//   - {t:'redirect'} -> reconnects to the leader; {t:'retry'} / close / error -> backoff and another node (leader election, node down)
//   - game messages from main.js (state/fire/loot/unload/repair/...) are re-sequenced to the cluster authority (epoch, seq from
//     welcome.authSeq), signed (SHEVR-IN2) and sent as {t:'in', ops:[[address, msg, sig]]}; fire-rejected.requestSeq is mapped back
//   - control messages (join / leave / ticket-request) never go to the nodes: join is answered by the cluster welcome, leave closes,
//     ticket-request goes to onControl (the page opens the Xaman ticket with the game key memo — ticket.js)
//   - leader events arrive as {t:'ev', list} and are delivered to main.js one by one, exactly like the live server's messages
// Works in browsers and in Node (tests inject WebSocketImpl and a game key). No secrets: the private key is a non-extractable CryptoKey.
import { createLabel } from '../session-flow.mjs?v=t2714u-flow-v2-t2721u-s121-v3-t2800-v4-t2801v3';   // t2721u: the authority label has ONE owner (session-flow createLabel)
const enc = new TextEncoder();
const hexOf = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
// t2350: sids the player finished (dock exit / "finish hunt" leave final, or the gateway said 'finished'); kept per tab session, newest 8
const FIN_KEY = 'hunt.finishedSids';
// t2802 item 2: the sh-session token rides in the hunt auth frame (optional field 'session'; nodes before cwqehrzo ignore it)
function sessionToken() { try { const p = globalThis.SHBoot && globalThis.SHBoot.state && globalThis.SHBoot.state.pkce; const t = p && p.bearer ? p.bearer() : null; return typeof t === 'string' && t.length < 4096 ? t : undefined; } catch { return undefined; } }
export function loadFinished(st = globalThis.sessionStorage) { try { return new Set((JSON.parse(st.getItem(FIN_KEY) || '[]') || []).map(Number).filter(Boolean)); } catch { return new Set(); } }
export function markFinished(sid, st = globalThis.sessionStorage) { const n = Number(sid); if (!n) return; const s = loadFinished(st); s.add(n); try { st.setItem(FIN_KEY, JSON.stringify([...s].slice(-8))); } catch {} }
const CONTROL = new Set(['join', 'leave', 'ticket-request', 'pay-next', 'spectate']);
const KEEP = new Set(['unload', 'repair', 'loot']);
const PS_KEEP = new Set(['loot', 'unload', 'dock', 'exit']);
const PS_PASS = new Set(['ps-state', 'ps-appear', 'ps-appear-list', 'ps-exit', 'ps-wait', 'ps-refused', 'payout', 'guard-snap', 'plasma', 'plasma-plan', 'plasma-rel', 'plasma-end', 'fire-rejected', 'authority-state', 'npc-fire', 'hurt', 'kill', 'hull']);   // t3052: node v16 hull reply {t:'hull', nft, max, hp, denied, why} reaches main.js case 'hull'   // t2803: actions that must reach the node: queued until the next welcome (no 3 s age, no 16 cap), one per kind/target
export const STATUS = ['connecting', 'lobby', 'live', 'leader-changed', 'reconnecting', 'node-unavailable', 'closed', 'auth-failed', 'leader-unreachable'];
// t2655 (hunt #115/#116, 06.12): a follower redirects to the leader's wss URL; if that socket never says hello (TLS refused: self-signed
//   leader cert, host down) the old client went follower -> redirect -> dead leader -> another follower ... for the whole hunt.
//   LEADER_HEALTH remembers leader URLs this tab could not open (per page, in memory). After BAD_AFTER failed opens the URL is
//   'unreachable': redirects to it are not followed for badLeaderMs (re-resolve through another follower with the bounded backoff
//   instead; a NEW leader URL is followed at once), the status 'leader-unreachable' is raised, and sh-cluster.js keeps ticket sales shut
//   (no QR) until a probe or a real hello from that URL clears it. Entries expire after LEADER_BAD_TTL_MS.
export const LEADER_BAD_AFTER = 2, LEADER_BAD_TTL_MS = 120000;
export const LEADER_HEALTH = { bad: new Map() };   // url -> { leader, fails, at }
export function markLeaderBad(url, leader = null, now = Date.now(), store = LEADER_HEALTH) {
  if (!url) return null; const r = store.bad.get(url) || { leader, fails: 0, at: now }; r.fails++; r.at = now; if (leader != null) r.leader = leader; store.bad.set(url, r); return r;
}
export function markLeaderOk(url, store = LEADER_HEALTH, now = Date.now()) { if (!url) return; store.bad.delete(url); (store.ok || (store.ok = new Map())).set(url, now); }
// t2655 B: a leader socket that delivered a message lately is proof enough that it works - the sales probe reuses it instead of opening another connection
export function leaderRecentlyOk(url, maxMs = 15000, now = Date.now(), store = LEADER_HEALTH) { const t = store.ok && store.ok.get(url); return !!t && now - t < maxMs; }
export function leaderUnreachable(now = Date.now(), store = LEADER_HEALTH) {
  let w = null;
  for (const [url, r] of store.bad) { if (now - r.at > LEADER_BAD_TTL_MS) { store.bad.delete(url); continue; } if (r.fails >= LEADER_BAD_AFTER && (!w || r.at > w.at)) w = { url, ...r }; }
  return w;
}
// t2283: object roamer -> DO compact array (arrays pass through unchanged). Node gives no velocity -> 0.
export function roamArr(list, now = Date.now()) {
  return list.map(r => Array.isArray(r) || !r || typeof r !== 'object' ? r : [r.k, +r.x || 0, +r.y || 0, +r.z || 0, +r.vx || 0, +r.vy || 0, +r.vz || 0, r.hp,
    r.deadUntil ? 0 : 1, r.target || null, r.deadUntil ? Math.max(0, Math.min(90000, r.deadUntil - now)) : 0]);
}
export class ClusterSocket {
  // o: nodes ['wss://host:port/play'], address, key {pubHex, sign(bytes) -> hex}, sid (optional: newest from hello), WebSocketImpl,
  //    subtle (WebCrypto), onControl(msg), onStatus(status, info), backoffMs, maxBackoffMs, silentMs (no message -> other node), rnd
  constructor(o) {
    // t2360c: liveSilentMs = silent-link limit while live in the hunt (leader streams every 100 ms); fastMs = first reconnect after losing a live link
    // t2655 B (many players): equal-jitter backoff; spread = random 0..N ms before following a redirect to a (new) leader, N = node hint (spreadMs / connectSpreadMs)
    //   else seats x spreadPerSeatMs (min spreadMinMs, cap spreadCapMs; liveSpreadCapMs while a hunt is running); retryAfterMs / retryAfter (s) from the node is honoured
    Object.assign(this, { spreadPerSeatMs: 25, spreadMinMs: 250, spreadCapMs: 4000, liveSpreadCapMs: 4000, seatsHint: 0, spreadHintMs: null, retryAfterCapMs: 30000, retryAfterAt: 0, jitter: true, badLeaderMs: 30000, leaderHealth: LEADER_HEALTH, backoffMs: 500, silentMs: 6000, liveSilentMs: 5000, fastMs: 60, holdWaitMs: 2500, standbyLink: true, maxBackoffMs: 8000, rnd: Math.random, onControl: () => {}, onStatus: () => {}, WebSocketImpl: globalThis.WebSocket, subtle: globalThis.crypto && globalThis.crypto.subtle }, o);
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.finished = loadFinished(); if (this.sid && this.finished.has(this.sid)) this.sid = null;   // t2350: a finished (final-left) hunt is never re-offered
    this.ws = null; this.closed = false; this.fails = 0; this.seqMap = new Map(); this.chain = Promise.resolve();
    this.label = createLabel({ conn: o.conn || hexOf((globalThis.crypto && globalThis.crypto.getRandomValues) ? globalThis.crypto.getRandomValues(new Uint8Array(8)) : Array.from({ length: 8 }, () => Math.floor(this.rnd() * 256))) });   // t834u: this window's id, signed into every op; t2721u: epoch/seq live in the same label
    this.hold = null; this.standby = null; this.queue = []; this.queueing = false; this.holdOff = false;   // t2360c
    this.feedSeq = 0; this.volleyMap = new Map(); this.leader = null; this.stats = { connects: 0, redirects: 0, retries: 0, sent: 0, delivered: 0 };
    this.connect(this.nodes[Math.floor(this.rnd() * this.nodes.length)]);
  }
  status(s, info) { try { this.onStatus(s, info || {}); } catch {} }
  setSeatsHint(n) { n = Number(n); if (Number.isFinite(n) && n >= 0) this.seatsHint = n; }
  noteHint(m) { const a = Number(m && (m.retryAfterMs != null ? m.retryAfterMs : (m.retryAfter != null ? m.retryAfter * 1000 : NaN))); if (Number.isFinite(a) && a > 0) this.retryAfterAt = Date.now() + Math.min(this.retryAfterCapMs, a); }
  spreadFor(m, live) {
    const raw = m && m.spreadMs != null ? m.spreadMs : m && m.connectSpreadMs != null ? m.connectSpreadMs : this.spreadHintMs, h = raw == null ? NaN : Number(raw);
    if (Number.isFinite(h) && h >= 0) return Math.min(30000, h);
    return Math.min(this.spreadCapMs, Math.max(this.spreadMinMs, this.seatsHint * this.spreadPerSeatMs));   // t2655 C: same clamp live or not (node spreadMs is authoritative when present)
  }
  connect(url) {
    if (this.closed) return; this.stats.connects++; this.url = url; this.status(this.stats.connects === 1 ? 'connecting' : 'reconnecting', { url });
    let ws; try { ws = new this.WebSocketImpl(url); } catch { const p0 = this.pendingLeader; if (p0 && p0.url === url) this.leaderFailed(p0); return this.later(); }
    this.attach(ws, url);
  }
  attach(ws, url) {   // t2360c: primary link handlers (also used when the standby link is promoted)
    this.ws = ws; this.url = url; this.lastMsg = Date.now(); const mine = () => this.ws === ws;
    clearInterval(this.dog); this.dog = setInterval(() => { if (mine() && Date.now() - this.lastMsg > (this.live ? this.liveSilentMs : this.silentMs)) { const was = this.live; this.ws = null; this.live = false; const p0 = this.pendingLeader; if (p0 && p0.url === url && !p0.got) this.leaderFailed(p0); try { ws.close(); } catch {} this.lost(was); } }, 250);   // half-open link / dead node
    const pl = this.pendingLeader && this.pendingLeader.url === url ? this.pendingLeader : null;   // t2655: this socket follows a redirect
    ws.onmessage = ev => { this.lastMsg = Date.now(); if (this.live) { const hs = this.leaderHealth; (hs.ok || (hs.ok = new Map())).set(url, this.lastMsg); } if (pl && !pl.got) { pl.got = true; markLeaderOk(url, this.leaderHealth); } if (mine()) this.onNode(JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data))).catch(() => {}); };
    ws.onclose = ev => { if (pl && !pl.got) this.leaderFailed(pl); if (!mine()) return; if (ev && ev.code === 4011) this.revoked({ t: 'revoked', reason: 'session-superseded' }); const was = this.live; this.ws = null; this.live = false; if (!this.closed) this.lost(was); };
    ws.onerror = () => {};
  }
  lost(wasLive) {   // t2360c: a live hunt link died -> wait for the warm standby link's welcome, else reconnect fast (standby node first)
    if (this.closed) return; if (!wasLive) return this.later();
    this.queueing = true; this.lostAt = Date.now(); this.status('reconnecting', { via: this.hold && this.hold.ready ? 'standby' : 'reconnect' });
    if (this.hold && this.hold.ready) { const h = this.hold; clearTimeout(this.holdT); this.holdT = setTimeout(() => { if (!this.live && !this.ws && this.hold === h) { this.dropHold(); this.fast(); } }, this.holdWaitMs); return; }
    this.fast();
  }
  fast() { if (this.closed || this.ws) return; const u = this.standby && this.standby.url && this.nodes.includes(this.standby.url) ? this.standby.url : null; setTimeout(() => { if (!this.ws && !this.live) u ? this.connect(u) : this.later(); }, this.fastMs + (this.seatsHint ? this.rnd() * Math.min(this.liveSpreadCapMs, this.seatsHint * this.spreadPerSeatMs) : 0)); }
  openHold(sb) {   // t2360c: warm standby link: authenticated with hold:true, the node welcomes it the moment it becomes the leader
    if (!this.standbyLink || this.holdOff || this.closed || !this.live || !sb || !sb.url || sb.url === this.url || !this.nodes.includes(sb.url)) return;
    if (this.hold && this.hold.url === sb.url) return;
    this.dropHold(); let ws; try { ws = new this.WebSocketImpl(sb.url); } catch { return; }
    const h = this.hold = { ws, url: sb.url, node: sb.node, ready: false }, mine = () => this.hold === h;
    ws.onmessage = ev => { if (!mine()) return; let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; } this.onHold(h, m).catch(() => {}); };
    ws.onclose = ev => { if (!mine()) return; if (ev && ev.code === 4011) this.revoked({ t: 'revoked', reason: 'session-superseded' }); this.hold = null; if (this.live && !this.closed) setTimeout(() => this.live && this.standby && this.openHold(this.standby), 2000); };
    ws.onerror = () => {};
  }
  leaderFailed(pl) {   // t2655: the redirect target closed before any message (TLS refused / down)
    if (pl.failed) return; pl.failed = true; if (this.pendingLeader === pl) this.pendingLeader = null;
    const r = markLeaderBad(pl.url, pl.leader, Date.now(), this.leaderHealth); this.stats.leaderFails = (this.stats.leaderFails || 0) + 1;
    if (r && r.fails >= LEADER_BAD_AFTER) this.status('leader-unreachable', { leader: pl.leader, url: pl.url, fails: r.fails });
  }

  // t2802 item 2 (CONTRACTS §2): the node revoked this sign-in (newer sign-in of the wallet) -> no reconnect, the page is told once
  //   (main.js 'kicked' + event 'sh-session-revoked' for sh-xaman-qr.js, the session owner). {t:'revoked', reason:'replaced'} = this
  //   socket was replaced by a newer socket of the same sid (4009, as before): nothing to do here.
  revoked(m) {
    if (m.t === 'revoked' && m.reason !== 'session-superseded') return;
    if (this.revokedOnce) return; this.revokedOnce = true;
    this.closed = true; clearInterval(this.dog); this.dropHold(); this.status('revoked', {});
    try { globalThis.dispatchEvent && globalThis.dispatchEvent(new CustomEvent('sh-session-revoked', { detail: { reason: 'superseded' } })); } catch {}
    const reason = (globalThis.SpaceHuntI18n && globalThis.SpaceHuntI18n.t && globalThis.SpaceHuntI18n.t('auth.loss.elsewhere')) || 'Signed in elsewhere.';
    this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'kicked', reason }) });
  }
  dropHold() { const h = this.hold; this.hold = null; clearTimeout(this.holdT); if (h) try { h.ws.onclose = null; h.ws.close(); } catch {} }
  async onHold(h, m) {
    if (m.t === 'hello') { const sig = await this.key.sign(enc.encode(`SHEVR-PLAY1|${this.sid}|${m.node}|${m.nonce}|${this.address}`)); try { h.ws.send(JSON.stringify({ t: 'auth', sid: this.sid, address: this.address, fromSeq: this.feedSeq, feed: 'view', hold: true, sig, session: sessionToken() })); } catch {} return; }
    if (m.t === 'hold') { h.ready = true; return; }
    if (m.t === 'revoked' || m.t === 'authRevoked') return this.revoked(m);   // t2802 item 2: standby link too
    if (m.t === 'welcome') {   // this node became the leader: promote the standby link to primary, drop the old one
      const old = this.ws; this.hold = null; clearTimeout(this.holdT); this.stats.promoted = (this.stats.promoted || 0) + 1;
      this.attach(h.ws, h.url); if (old && old !== h.ws) try { old.onclose = null; old.close(); } catch {}
      this.live = false; return this.onNode(m);
    }
    if (m.t === 'redirect' || m.t === 'retry' || m.t === 'lobby' || (m.t === 'error')) { if (m.t !== 'retry') this.holdOff = m.t !== 'lobby'; this.dropHold(); }   // node without hold support (redirects) -> no standby link
  }
  later() {   // backoff + a different node
    if (this.closed) return; this.fails++; this.stats.retries++;
    const others = this.nodes.filter(u => u !== this.url), next = others.length ? others[Math.floor(this.rnd() * others.length)] : this.url;
    if (this.fails >= this.nodes.length) this.status('node-unavailable', { fails: this.fails });
    const d = Math.min(this.maxBackoffMs, this.backoffMs * 2 ** Math.min(4, Math.floor(this.fails / this.nodes.length)));
    let delay = this.jitter ? d / 2 + this.rnd() * d / 2 : d;   // t2655 B: equal jitter (half fixed, half random), capped by maxBackoffMs
    const ra = this.retryAfterAt - Date.now(); if (ra > 0) delay = Math.max(delay, ra + this.rnd() * Math.min(1000, ra * 0.25));   // node said when to come back
    this.stats.lastBackoffMs = Math.round(delay);
    setTimeout(() => this.connect(next), delay);
  }
  async onNode(m) {
    if (m.t === 'hello') {
      if (this.spectator) { this.raw({ t: 'spectate', address: this.address || 'spectator' }); return; }
      this.finished = loadFinished();
      const sid = this.sid || (m.sessions || []).filter(s => !this.finished.has(Number(s.sid))).reduce((a, s) => Math.max(a, s.sid), 0);
      if (!sid) { this.status('lobby', { waiting: 'session' }); setTimeout(() => this.ws && this.ws.close(), 3000); return; }
      this.sid = sid;
      const sig = await this.key.sign(enc.encode(`SHEVR-PLAY1|${sid}|${m.node}|${m.nonce}|${this.address}`));
      this.raw({ t: 'auth', sid, address: this.address, fromSeq: this.feedSeq, feed: 'view', sig, session: sessionToken() });
      return;
    }
    if (m.t === 'error' && m.why === 'auth') { this.status('auth-failed', {}); return; }
    if (m.t === 'revoked' || m.t === 'authRevoked') return this.revoked(m);   // t2802 item 2
    if (m.t === 'redirect') { this.stats.redirects++; this.status('leader-changed', { leader: m.leader }); const w = this.ws; this.ws = null; try { w.close(); } catch {}
      if (!m.url) return this.later();
      // t2655: a leader URL this tab could not open recently is not followed again (no hammering a dead / TLS-refused leader): re-resolve
      //   through another follower with the bounded backoff; after badLeaderMs it is tried once more. A different (new) leader: at once.
      const bad = this.leaderHealth.bad.get(m.url);
      if (bad && bad.fails >= LEADER_BAD_AFTER && Date.now() - bad.at < this.badLeaderMs) { this.stats.badSkips = (this.stats.badSkips || 0) + 1; this.status('leader-unreachable', { leader: m.leader, url: m.url, fails: bad.fails }); this.noteHint(m); return this.later(); }
      this.pendingLeader = { url: m.url, leader: m.leader, at: Date.now(), got: false };
      this.noteHint(m); const dly = this.rnd() * this.spreadFor(m, !!this.live || !!this.lostAt) + Math.max(0, this.retryAfterAt - Date.now());   // t2655 C: wait random(0, spreadMs), honour retryAfterMs
      this.stats.lastSpreadMs = Math.round(dly); return setTimeout(() => this.connect(m.url), dly); }
    if (m.t === 'finished') { markFinished(m.sid || this.sid); this.deliver({ t: 'reject', code: 'session-finished', session: m.sid || this.sid, reason: 'You already finished this hunt. Your reward is paid when the session closes.' }); this.sid = null; return this.close(); }   // t2350: gateway refused to re-welcome a finished hunter
    if (m.t === 'retry') { this.noteHint(m); if (this.queueing && this.standby && this.standby.url) this.fastMs = Math.min(400, Math.max(60, +m.etaMs || 60)); return; }   // close follows -> lost()/later()
    if (m.t === 'lobby') { this.fails = 0; this.noteHint(m); this.open(); this.status('lobby', m); return; }
    if (m.t === 'welcome') {
      this.fails = 0; this.live = true; this.leader = m.node; this.feedSeq = m.seq || 0;
      this.label.welcomed(m);   // t2721u: the label owner (session-flow createLabel)
      this.open(); this.status('live', { node: m.node, sid: m.sid, you: m.you || null, session: m.session || null, seat: m.seat || null });   // t2655 C: you.address primary, seat.joined secondary
      this.deliver(m);
      this.join();   // stage 2: enter / reconnect / take the ship over in this window (t1378, t1331u H6, t833u, t834u)
      if (this.lostAt) { this.stats.lastSwitchMs = Date.now() - this.lostAt; this.lostAt = 0; }
      this.fastMs = 60; this.flushQueue();   // t2360c: inputs typed during the switch, re-sequenced to the new authority
      if (m.standby !== undefined) { this.standby = m.standby; if (m.standby && m.standby.url !== (this.hold && this.hold.url)) this.openHold(m.standby); }
      return;
    }
    if (m.t === 'ev') { this.feedSeq = Math.max(this.feedSeq, m.seq || 0); for (const x of m.list) this.deliver(x); return; }
    if (m.t === 'input-dropped') return this.deliver(m);   // t2721u v2 (node cwqehrze+): label/proto drop reply (<= 1/s)
    if (m.t === 'standby') { this.standby = m.standby || null; if (this.standby) this.openHold(this.standby); else this.dropHold(); return; }   // t2360c
    if (m.t === 'roamers' || m.t === 'pstate') return this.deliver(m);   // t2283 smooth: node ship snapshot with server velocity
    if (m.t === 'ps-welcome') {
      this.fails = 0; this.live = true; this.psMode = true; this.leader = m.node || this.leader;
      this.label.welcomed(m);
      this.open(); this.status('live', { node: m.node || null, sid: m.sid ?? this.sid, you: m.you || m.me || null, ps: true, spectator: !!m.spectator });
      this.deliver(m);
      if (this.lostAt) { this.stats.lastSwitchMs = Date.now() - this.lostAt; this.lostAt = 0; }
      this.queue = this.queue.filter(q => q.t !== 'ps:fire');
      this.fastMs = 60; this.flushQueue();
      try { const n = typeof globalThis.SH_NFT_ID === 'function' ? globalThis.SH_NFT_ID() : 0; if (n && !m.spectator) this.signed({ t: 'ps', k: 'hull', nft: n }); } catch {}   // t3052: tell the node v16 the selected NFT hull (v15 ignores it)
      return;
    }
    if (PS_PASS.has(m.t)) { if (m.t === 'ps-exit') this.psEnded = true; return this.deliver(m); }
  }
  open() { if (this.readyState === 1) return; this.readyState = 1; this.onopen && this.onopen({}); }
  deliver(m) {
    // t2283 guard fix: cluster hunt-core/gateway send roamers as objects {k,x,y,z,hp,deadUntil,target}; main.js applyRoamSnap
    // expects the DO compact snapshot [k,x,y,z,vx,vy,vz,hp,alive,target,respawnLeftMs] -> a[0] undefined -> roamer never placed (invisible).
    if (m.t === 'welcome' && Array.isArray(m.roamers)) m = { ...m, roamers: roamArr(m.roamers) };
    else if (m.t === 'roamers' && Array.isArray(m.list)) m = { ...m, list: roamArr(m.list) };
    if (m.t === 'kicked' && !this.label.kick(m)) return;   // t834u: a kick meant for another window of this seat
    if (m.t === 'input-dropped') { this.stats.inputDropped = (this.stats.inputDropped || 0) + 1; try { console.warn('[label] input dropped by the node', m.why, m.code || '', m.have || '', m.got || ''); } catch {}
      if (this.label.dropped(m) && this.live) this.join();   // re-sync: latest welcome now, a fresh welcome from the node next
      return; }   // display-only node reply: not a game message
    // t2283 (draft): cluster nodes send welcome.volleyPlan.counts=null until the first accepted fire (hunt-core welcome never calls
    // combat.plan) and main.js refuses to fire without a plan -> deadlock ("Waiting for the server to synchronize the volley").
    // Seed placeholder counts from the server's start index; the node uses its own count, so only the own predicted bolt count may differ.
    if ((m.t === 'welcome' || m.t === 'ps-welcome') && m.volleyPlan && !Array.isArray(m.volleyPlan.counts)) m = { ...m, volleyPlan: { start: m.volleyPlan.start || 0, counts: Array(64).fill(1) } };
    // node fire-rejected carries no plan -> resync main.js to the rejected index (the node's volleyIndex only advances on success)
    if (m.t === 'fire-rejected' && !m.plan && this.volleyMap.has(m.requestSeq)) m = { ...m, plan: { start: this.volleyMap.get(m.requestSeq), counts: Array(64).fill(1) } };
    if (m.t === 'fire-rejected' && this.seqMap.has(m.requestSeq)) m = { ...m, requestSeq: this.seqMap.get(m.requestSeq) };
    if (m.t === 'welcome') this.label.welcomed(m);   // t2721u (S120/S121): the core's ev-feed welcome after _join / resume carries the NEW epoch (makePeer: seat.n+1); it was skipped -> every input dropped by the node as 'connection-epoch' (hunt-authority.mjs:25), ship frozen on the node
    else this.label.noted(m);
    this.stats.delivered++; this.onmessage && this.onmessage({ data: JSON.stringify(m) });
  }
  raw(m) { try { this.ws && this.ws.readyState === 1 && this.ws.send(JSON.stringify(m)); } catch {} }
  // main.js -> cluster
  send(str) {
    let m; try { m = JSON.parse(str); } catch { return; }
    if (this.spectator) { if (m.t === 'leave') return this.close(); return; }
    if (CONTROL.has(m.t)) { if (m.t === 'leave') { if (this.psMode) { if (m.final && this.live) { this.signed({ t: 'ps', k: 'exit' }); this.leaving = this.chain; /* t3049: close() waits (max 1.5 s) for the signed exit; Q-exit closed the socket at once and the node kept the seat in play */ } return; } if (m.final) markFinished(this.sid); if (this.live) { this.signed({ t: '_leave', final: !!m.final, c: this.label.conn }); this.leaving = this.chain; return void this.chain.then(() => setTimeout(() => this.close(), 300)); } return this.close(); } if (m.t !== 'join') try { this.onControl(m); } catch {} return; }
    if (!this.live) {   // like the live server: no input before welcome. t2360c: during a leader switch keep the last 'state' and up to 16 inputs (max 3 s old); t2803: KEEP actions wait for the next welcome; t3053: persistent ps ops
      if (this.queueing && m.t) {
        if (m.t === 'ps' && m.k === 'fire') return;
        const now = Date.now();
        const tag = m.t === 'ps' && m.k ? 'ps:' + m.k : m.t;
        const k = m.t === 'ps' ? (PS_KEEP.has(m.k) ? tag + '|' + (m.address || '') : null) : (KEEP.has(m.t) ? m.t + '|' + (m.address || '') : null);
        const dedup = m.t === 'state' || tag === 'ps:move';
        this.queue = this.queue.filter(q => (q.k ? q.k !== k : now - q.at < 3000) && !(dedup && q.t === tag));
        if (k || this.queue.filter(q => !q.k).length < 17) this.queue.push({ t: tag, k, str, at: now });
      }
      return; }
    const theirs = m.seq; const out = { ...m };
    if (theirs != null || m.epoch != null) { Object.assign(out, this.label.next()); if (theirs != null) { this.seqMap.set(out.seq, theirs); if ((m.t === 'fire' || (m.t === 'ps' && m.k === 'fire')) && Number.isSafeInteger(m.volleyIndex)) { this.volleyMap.set(out.seq, m.volleyIndex); if (this.volleyMap.size > 512) this.volleyMap.delete(this.volleyMap.keys().next().value); } if (this.seqMap.size > 512) this.seqMap.delete(this.seqMap.keys().next().value); } }
    out.c = this.label.conn; this.signed(out); if (out.t === 'ps' && out.k === 'exit') this.leaving = this.chain;
  }
  flushQueue() { const q = this.queue, now = Date.now(); this.queue = []; this.queueing = false; for (const x of q) if (x.k || now - x.at < 3000) this.send(x.str); }
  // t2800 v3: the ONE builder of the signed _join (welcome + re-sync). nft = the selected NFT ship id (main.js SH_NFT_ID), omitted for the base ship; node cwqehrzi checks ownership (Issuer rMintN287…) and answers {t:'hull'}.
  join() { let n = 0; try { n = typeof globalThis.SH_NFT_ID === 'function' ? globalThis.SH_NFT_ID() : 0; } catch {} this.signed({ t: '_join', c: this.label.conn, ...(n ? { nft: n } : {}) }); }
  signed(out) {
    const sid = this.sid, address = this.address;
    this.chain = this.chain.then(async () => {
      const digest = await this.subtle.digest('SHA-256', enc.encode('SHEVR-IN2|' + sid + '|' + JSON.stringify([address, out])));
      const sig = await this.key.sign(new Uint8Array(digest));
      this.stats.sent++; this.raw({ t: 'in', ops: [[address, out, sig]] });
    }).catch(() => {});
  }
  // t2619: main.js finishDockExit sends leave final and closes at once. The signed _leave is async (SHA-256 + Ed25519 in the chain), so the
  //   old close() shut the node socket first and raw() dropped the leave: the node kept the seat (drop grace + resume), Q did not end the hunt.
  //   close() now waits for a pending leave (max 1.5 s) before the socket goes; no reconnect meanwhile (closed = true at once).
  close() {
    if (this.leaving) { const p = this.leaving; this.leaving = null; this.closed = true; clearInterval(this.dog);
      const fin = () => this.closeNow(); Promise.race([p, new Promise(r => setTimeout(r, 1500))]).then(() => setTimeout(fin, 30), fin); return; }
    this.closeNow();
  }
  closeNow() { if (this.closedNow) return; this.closedNow = true; this.closed = true; clearInterval(this.dog); this.dropHold(); this.readyState = 3; try { this.ws && this.ws.close(); } catch {} this.status('closed', {}); this.onclose && this.onclose({ code: 1000 }); }
}
// page glue: window.SH_CLUSTER = { socket(url) } — reads /cluster/nodes.json once (static list of node URLs), game key per wallet
export async function makeShCluster({ nodesUrl = '/cluster/nodes.json', address, keyStore, onControl, onStatus, fetchImpl = globalThis.fetch } = {}) {
  const { gameKey } = await import('./game-key.js');
  const cfg = await (await fetchImpl(nodesUrl, { cache: 'no-store' })).json();
  const key = await gameKey(address, { store: keyStore });
  return { cfg, key, socket: () => new ClusterSocket({ nodes: cfg.nodes, address, key, onControl, onStatus }) };
}
