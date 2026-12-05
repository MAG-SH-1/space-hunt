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
const enc = new TextEncoder();
const hexOf = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
// t2350: sids the player finished (dock exit / "finish hunt" leave final, or the gateway said 'finished'); kept per tab session, newest 8
const FIN_KEY = 'hunt.finishedSids';
export function loadFinished(st = globalThis.sessionStorage) { try { return new Set((JSON.parse(st.getItem(FIN_KEY) || '[]') || []).map(Number).filter(Boolean)); } catch { return new Set(); } }
export function markFinished(sid, st = globalThis.sessionStorage) { const n = Number(sid); if (!n) return; const s = loadFinished(st); s.add(n); try { st.setItem(FIN_KEY, JSON.stringify([...s].slice(-8))); } catch {} }
const CONTROL = new Set(['join', 'leave', 'ticket-request', 'pay-next', 'spectate']);
export const STATUS = ['connecting', 'lobby', 'live', 'leader-changed', 'reconnecting', 'node-unavailable', 'closed', 'auth-failed'];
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
    Object.assign(this, { backoffMs: 500, silentMs: 6000, liveSilentMs: 1500, fastMs: 60, holdWaitMs: 2500, standbyLink: true, maxBackoffMs: 8000, rnd: Math.random, onControl: () => {}, onStatus: () => {}, WebSocketImpl: globalThis.WebSocket, subtle: globalThis.crypto && globalThis.crypto.subtle }, o);
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.finished = loadFinished(); if (this.sid && this.finished.has(this.sid)) this.sid = null;   // t2350: a finished (final-left) hunt is never re-offered
    this.ws = null; this.closed = false; this.fails = 0; this.seqMap = new Map(); this.chain = Promise.resolve();
    this.conn = this.conn || hexOf((globalThis.crypto && globalThis.crypto.getRandomValues) ? globalThis.crypto.getRandomValues(new Uint8Array(8)) : Array.from({ length: 8 }, () => Math.floor(this.rnd() * 256)));   // t834u: this window's id, signed into every op
    this.hold = null; this.standby = null; this.queue = []; this.queueing = false; this.holdOff = false;   // t2360c
    this.auth = { epoch: null, seq: 0 }; this.feedSeq = 0; this.volleyMap = new Map(); this.leader = null; this.stats = { connects: 0, redirects: 0, retries: 0, sent: 0, delivered: 0 };
    this.connect(this.nodes[Math.floor(this.rnd() * this.nodes.length)]);
  }
  status(s, info) { try { this.onStatus(s, info || {}); } catch {} }
  connect(url) {
    if (this.closed) return; this.stats.connects++; this.url = url; this.status(this.stats.connects === 1 ? 'connecting' : 'reconnecting', { url });
    let ws; try { ws = new this.WebSocketImpl(url); } catch { return this.later(); }
    this.attach(ws, url);
  }
  attach(ws, url) {   // t2360c: primary link handlers (also used when the standby link is promoted)
    this.ws = ws; this.url = url; this.lastMsg = Date.now(); const mine = () => this.ws === ws;
    clearInterval(this.dog); this.dog = setInterval(() => { if (mine() && Date.now() - this.lastMsg > (this.live ? this.liveSilentMs : this.silentMs)) { const was = this.live; this.ws = null; this.live = false; try { ws.close(); } catch {} this.lost(was); } }, 250);   // half-open link / dead node
    ws.onmessage = ev => { this.lastMsg = Date.now(); if (mine()) this.onNode(JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data))).catch(() => {}); };
    ws.onclose = () => { if (!mine()) return; const was = this.live; this.ws = null; this.live = false; if (!this.closed) this.lost(was); };
    ws.onerror = () => {};
  }
  lost(wasLive) {   // t2360c: a live hunt link died -> wait for the warm standby link's welcome, else reconnect fast (standby node first)
    if (this.closed) return; if (!wasLive) return this.later();
    this.queueing = true; this.lostAt = Date.now(); this.status('reconnecting', { via: this.hold && this.hold.ready ? 'standby' : 'reconnect' });
    if (this.hold && this.hold.ready) { const h = this.hold; clearTimeout(this.holdT); this.holdT = setTimeout(() => { if (!this.live && !this.ws && this.hold === h) { this.dropHold(); this.fast(); } }, this.holdWaitMs); return; }
    this.fast();
  }
  fast() { if (this.closed || this.ws) return; const u = this.standby && this.standby.url && this.nodes.includes(this.standby.url) ? this.standby.url : null; setTimeout(() => { if (!this.ws && !this.live) u ? this.connect(u) : this.later(); }, this.fastMs); }
  openHold(sb) {   // t2360c: warm standby link: authenticated with hold:true, the node welcomes it the moment it becomes the leader
    if (!this.standbyLink || this.holdOff || this.closed || !this.live || !sb || !sb.url || sb.url === this.url || !this.nodes.includes(sb.url)) return;
    if (this.hold && this.hold.url === sb.url) return;
    this.dropHold(); let ws; try { ws = new this.WebSocketImpl(sb.url); } catch { return; }
    const h = this.hold = { ws, url: sb.url, node: sb.node, ready: false }, mine = () => this.hold === h;
    ws.onmessage = ev => { if (!mine()) return; let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; } this.onHold(h, m).catch(() => {}); };
    ws.onclose = () => { if (!mine()) return; this.hold = null; if (this.live && !this.closed) setTimeout(() => this.live && this.standby && this.openHold(this.standby), 2000); };
    ws.onerror = () => {};
  }
  dropHold() { const h = this.hold; this.hold = null; clearTimeout(this.holdT); if (h) try { h.ws.onclose = null; h.ws.close(); } catch {} }
  async onHold(h, m) {
    if (m.t === 'hello') { const sig = await this.key.sign(enc.encode(`SHEVR-PLAY1|${this.sid}|${m.node}|${m.nonce}|${this.address}`)); try { h.ws.send(JSON.stringify({ t: 'auth', sid: this.sid, address: this.address, fromSeq: this.feedSeq, feed: 'view', hold: true, sig })); } catch {} return; }
    if (m.t === 'hold') { h.ready = true; return; }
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
    setTimeout(() => this.connect(next), Math.min(this.maxBackoffMs, this.backoffMs * 2 ** Math.min(4, Math.floor(this.fails / this.nodes.length))));
  }
  async onNode(m) {
    if (m.t === 'hello') {
      this.finished = loadFinished();
      const sid = this.sid || (m.sessions || []).filter(s => !this.finished.has(Number(s.sid))).reduce((a, s) => Math.max(a, s.sid), 0);
      if (!sid) { this.status('lobby', { waiting: 'session' }); setTimeout(() => this.ws && this.ws.close(), 3000); return; }
      this.sid = sid;
      const sig = await this.key.sign(enc.encode(`SHEVR-PLAY1|${sid}|${m.node}|${m.nonce}|${this.address}`));
      this.raw({ t: 'auth', sid, address: this.address, fromSeq: this.feedSeq, feed: 'view', sig });
      return;
    }
    if (m.t === 'error' && m.why === 'auth') { this.status('auth-failed', {}); return; }
    if (m.t === 'redirect') { this.stats.redirects++; this.status('leader-changed', { leader: m.leader }); const w = this.ws; this.ws = null; try { w.close(); } catch {} return m.url ? setTimeout(() => this.connect(m.url), 50) : this.later(); }
    if (m.t === 'finished') { markFinished(m.sid || this.sid); this.deliver({ t: 'reject', code: 'session-finished', session: m.sid || this.sid, reason: 'You already finished this hunt. Your reward is paid when the session closes.' }); this.sid = null; return this.close(); }   // t2350: gateway refused to re-welcome a finished hunter
    if (m.t === 'retry') { if (this.queueing && this.standby && this.standby.url) this.fastMs = Math.min(400, Math.max(60, +m.etaMs || 60)); return; }   // close follows -> lost()/later()
    if (m.t === 'lobby') { this.fails = 0; this.open(); this.status('lobby', m); return; }
    if (m.t === 'welcome') {
      this.fails = 0; this.live = true; this.leader = m.node; this.feedSeq = m.seq || 0;
      this.auth = { epoch: m.epoch, seq: m.authSeq || 0 };
      this.open(); this.status('live', { node: m.node, sid: m.sid }); this.deliver(m);
      this.signed({ t: '_join', c: this.conn });   // stage 2: enter / reconnect / take the ship over in this window (t1378, t1331u H6, t833u, t834u)
      if (this.lostAt) { this.stats.lastSwitchMs = Date.now() - this.lostAt; this.lostAt = 0; }
      this.fastMs = 60; this.flushQueue();   // t2360c: inputs typed during the switch, re-sequenced to the new authority
      if (m.standby !== undefined) { this.standby = m.standby; if (m.standby && m.standby.url !== (this.hold && this.hold.url)) this.openHold(m.standby); }
      return;
    }
    if (m.t === 'ev') { this.feedSeq = Math.max(this.feedSeq, m.seq || 0); for (const x of m.list) this.deliver(x); return; }
    if (m.t === 'standby') { this.standby = m.standby || null; if (this.standby) this.openHold(this.standby); else this.dropHold(); return; }   // t2360c
    if (m.t === 'roamers' || m.t === 'pstate') return this.deliver(m);   // t2283 smooth: node ship snapshot with server velocity
  }
  open() { if (this.readyState === 1) return; this.readyState = 1; this.onopen && this.onopen({}); }
  deliver(m) {
    // t2283 guard fix: cluster hunt-core/gateway send roamers as objects {k,x,y,z,hp,deadUntil,target}; main.js applyRoamSnap
    // expects the DO compact snapshot [k,x,y,z,vx,vy,vz,hp,alive,target,respawnLeftMs] -> a[0] undefined -> roamer never placed (invisible).
    if (m.t === 'welcome' && Array.isArray(m.roamers)) m = { ...m, roamers: roamArr(m.roamers) };
    else if (m.t === 'roamers' && Array.isArray(m.list)) m = { ...m, list: roamArr(m.list) };
    if (m.t === 'kicked' && m.conn && m.conn !== this.conn) return;   // t834u: a kick meant for another window of this seat
    // t2283 (draft): cluster nodes send welcome.volleyPlan.counts=null until the first accepted fire (hunt-core welcome never calls
    // combat.plan) and main.js refuses to fire without a plan -> deadlock ("Waiting for the server to synchronize the volley").
    // Seed placeholder counts from the server's start index; the node uses its own count, so only the own predicted bolt count may differ.
    if (m.t === 'welcome' && m.volleyPlan && !Array.isArray(m.volleyPlan.counts)) m = { ...m, volleyPlan: { start: m.volleyPlan.start || 0, counts: Array(64).fill(1) } };
    // node fire-rejected carries no plan -> resync main.js to the rejected index (the node's volleyIndex only advances on success)
    if (m.t === 'fire-rejected' && !m.plan && this.volleyMap.has(m.requestSeq)) m = { ...m, plan: { start: this.volleyMap.get(m.requestSeq), counts: Array(64).fill(1) } };
    if (m.t === 'fire-rejected' && this.seqMap.has(m.requestSeq)) m = { ...m, requestSeq: this.seqMap.get(m.requestSeq) };
    if (m.epoch != null && m.t !== 'welcome') this.auth.epoch = m.epoch;
    this.stats.delivered++; this.onmessage && this.onmessage({ data: JSON.stringify(m) });
  }
  raw(m) { try { this.ws && this.ws.readyState === 1 && this.ws.send(JSON.stringify(m)); } catch {} }
  // main.js -> cluster
  send(str) {
    let m; try { m = JSON.parse(str); } catch { return; }
    if (CONTROL.has(m.t)) { if (m.t === 'leave') { if (m.final) markFinished(this.sid); if (this.live) { this.signed({ t: '_leave', final: !!m.final, c: this.conn }); return void this.chain.then(() => setTimeout(() => this.close(), 300)); } return this.close(); } if (m.t !== 'join') try { this.onControl(m); } catch {} return; }
    if (!this.live) {   // like the live server: no input before welcome. t2360c: during a leader switch keep the last 'state' and up to 16 actions (max 3 s old)
      if (this.queueing && m.t) { const now = Date.now(); this.queue = this.queue.filter(q => now - q.at < 3000 && !(m.t === 'state' && q.t === 'state')); if (this.queue.length < 17) this.queue.push({ t: m.t, str, at: now }); }
      return; }
    const theirs = m.seq; const out = { ...m };
    if (theirs != null || m.epoch != null) { out.epoch = this.auth.epoch; out.seq = ++this.auth.seq; if (theirs != null) { this.seqMap.set(out.seq, theirs); if (m.t === 'fire' && Number.isSafeInteger(m.volleyIndex)) { this.volleyMap.set(out.seq, m.volleyIndex); if (this.volleyMap.size > 512) this.volleyMap.delete(this.volleyMap.keys().next().value); } if (this.seqMap.size > 512) this.seqMap.delete(this.seqMap.keys().next().value); } }
    out.c = this.conn; this.signed(out);
  }
  flushQueue() { const q = this.queue, now = Date.now(); this.queue = []; this.queueing = false; for (const x of q) if (now - x.at < 3000) this.send(x.str); }
  signed(out) {
    const sid = this.sid, address = this.address;
    this.chain = this.chain.then(async () => {
      const digest = await this.subtle.digest('SHA-256', enc.encode('SHEVR-IN2|' + sid + '|' + JSON.stringify([address, out])));
      const sig = await this.key.sign(new Uint8Array(digest));
      this.stats.sent++; this.raw({ t: 'in', ops: [[address, out, sig]] });
    }).catch(() => {});
  }
  close() { this.closed = true; clearInterval(this.dog); this.dropHold(); this.readyState = 3; try { this.ws && this.ws.close(); } catch {} this.status('closed', {}); this.onclose && this.onclose({ code: 1000 }); }
}
// page glue: window.SH_CLUSTER = { socket(url) } — reads /cluster/nodes.json once (static list of node URLs), game key per wallet
export async function makeShCluster({ nodesUrl = '/cluster/nodes.json', address, keyStore, onControl, onStatus, fetchImpl = globalThis.fetch } = {}) {
  const { gameKey } = await import('./game-key.js');
  const cfg = await (await fetchImpl(nodesUrl, { cache: 'no-store' })).json();
  const key = await gameKey(address, { store: keyStore });
  return { cfg, key, socket: () => new ClusterSocket({ nodes: cfg.nodes, address, key, onControl, onStatus }) };
}
