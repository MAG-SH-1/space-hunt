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
const CONTROL = new Set(['join', 'leave', 'ticket-request', 'pay-next', 'spectate']);
export const STATUS = ['connecting', 'lobby', 'live', 'leader-changed', 'reconnecting', 'node-unavailable', 'closed', 'auth-failed'];
export class ClusterSocket {
  // o: nodes ['wss://host:port/play'], address, key {pubHex, sign(bytes) -> hex}, sid (optional: newest from hello), WebSocketImpl,
  //    subtle (WebCrypto), onControl(msg), onStatus(status, info), backoffMs, maxBackoffMs, silentMs (no message -> other node), rnd
  constructor(o) {
    Object.assign(this, { backoffMs: 500, silentMs: 6000, maxBackoffMs: 8000, rnd: Math.random, onControl: () => {}, onStatus: () => {}, WebSocketImpl: globalThis.WebSocket, subtle: globalThis.crypto && globalThis.crypto.subtle }, o);
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.ws = null; this.closed = false; this.fails = 0; this.seqMap = new Map(); this.chain = Promise.resolve();
    this.conn = this.conn || hexOf((globalThis.crypto && globalThis.crypto.getRandomValues) ? globalThis.crypto.getRandomValues(new Uint8Array(8)) : Array.from({ length: 8 }, () => Math.floor(this.rnd() * 256)));   // t834u: this window's id, signed into every op
    this.auth = { epoch: null, seq: 0 }; this.feedSeq = 0; this.leader = null; this.stats = { connects: 0, redirects: 0, retries: 0, sent: 0, delivered: 0 };
    this.connect(this.nodes[Math.floor(this.rnd() * this.nodes.length)]);
  }
  status(s, info) { try { this.onStatus(s, info || {}); } catch {} }
  connect(url) {
    if (this.closed) return; this.stats.connects++; this.url = url; this.status(this.stats.connects === 1 ? 'connecting' : 'reconnecting', { url });
    let ws; try { ws = new this.WebSocketImpl(url); } catch { return this.later(); }
    this.ws = ws; this.lastMsg = Date.now(); const mine = () => this.ws === ws;
    clearInterval(this.dog); this.dog = setInterval(() => { if (mine() && Date.now() - this.lastMsg > this.silentMs) { this.ws = null; this.live = false; try { ws.close(); } catch {} this.later(); } }, 1000);   // half-open link / dead node
    ws.onmessage = ev => { this.lastMsg = Date.now(); if (mine()) this.onNode(JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data))).catch(() => {}); };
    ws.onclose = () => { if (!mine()) return; this.ws = null; this.live = false; if (!this.closed) this.later(); };
    ws.onerror = () => {};
  }
  later() {   // backoff + a different node
    if (this.closed) return; this.fails++; this.stats.retries++;
    const others = this.nodes.filter(u => u !== this.url), next = others.length ? others[Math.floor(this.rnd() * others.length)] : this.url;
    if (this.fails >= this.nodes.length) this.status('node-unavailable', { fails: this.fails });
    setTimeout(() => this.connect(next), Math.min(this.maxBackoffMs, this.backoffMs * 2 ** Math.min(4, Math.floor(this.fails / this.nodes.length))));
  }
  async onNode(m) {
    if (m.t === 'hello') {
      const sid = this.sid || (m.sessions || []).reduce((a, s) => Math.max(a, s.sid), 0);
      if (!sid) { this.status('lobby', { waiting: 'session' }); setTimeout(() => this.ws && this.ws.close(), 3000); return; }
      this.sid = sid;
      const sig = await this.key.sign(enc.encode(`SHEVR-PLAY1|${sid}|${m.node}|${m.nonce}|${this.address}`));
      this.raw({ t: 'auth', sid, address: this.address, fromSeq: this.feedSeq, feed: 'view', sig });
      return;
    }
    if (m.t === 'error' && m.why === 'auth') { this.status('auth-failed', {}); return; }
    if (m.t === 'redirect') { this.stats.redirects++; this.status('leader-changed', { leader: m.leader }); try { this.ws.close(); } catch {} this.ws = null; return m.url ? setTimeout(() => this.connect(m.url), 50) : this.later(); }
    if (m.t === 'retry') { return; }   // close follows -> later()
    if (m.t === 'lobby') { this.fails = 0; this.open(); this.status('lobby', m); return; }
    if (m.t === 'welcome') {
      this.fails = 0; this.live = true; this.leader = m.node; this.feedSeq = m.seq || 0;
      this.auth = { epoch: m.epoch, seq: m.authSeq || 0 };
      this.open(); this.status('live', { node: m.node, sid: m.sid }); this.deliver(m);
      this.signed({ t: '_join', c: this.conn });   // stage 2: enter / reconnect / take the ship over in this window (t1378, t1331u H6, t833u, t834u)
      return;
    }
    if (m.t === 'ev') { this.feedSeq = Math.max(this.feedSeq, m.seq || 0); for (const x of m.list) this.deliver(x); return; }
    if (m.t === 'roamers') return this.deliver(m);
  }
  open() { if (this.readyState === 1) return; this.readyState = 1; this.onopen && this.onopen({}); }
  deliver(m) {
    if (m.t === 'kicked' && m.conn && m.conn !== this.conn) return;   // t834u: a kick meant for another window of this seat
    if (m.t === 'fire-rejected' && this.seqMap.has(m.requestSeq)) m = { ...m, requestSeq: this.seqMap.get(m.requestSeq) };
    if (m.epoch != null && m.t !== 'welcome') this.auth.epoch = m.epoch;
    this.stats.delivered++; this.onmessage && this.onmessage({ data: JSON.stringify(m) });
  }
  raw(m) { try { this.ws && this.ws.readyState === 1 && this.ws.send(JSON.stringify(m)); } catch {} }
  // main.js -> cluster
  send(str) {
    let m; try { m = JSON.parse(str); } catch { return; }
    if (CONTROL.has(m.t)) { if (m.t === 'leave') { if (this.live) { this.signed({ t: '_leave', final: !!m.final, c: this.conn }); return void this.chain.then(() => setTimeout(() => this.close(), 300)); } return this.close(); } if (m.t !== 'join') try { this.onControl(m); } catch {} return; }
    if (!this.live) return;   // like the live server: no input before welcome / during a leader change (main.js re-sends state)
    const theirs = m.seq; const out = { ...m };
    if (theirs != null || m.epoch != null) { out.epoch = this.auth.epoch; out.seq = ++this.auth.seq; if (theirs != null) { this.seqMap.set(out.seq, theirs); if (this.seqMap.size > 512) this.seqMap.delete(this.seqMap.keys().next().value); } }
    out.c = this.conn; this.signed(out);
  }
  signed(out) {
    const sid = this.sid, address = this.address;
    this.chain = this.chain.then(async () => {
      const digest = await this.subtle.digest('SHA-256', enc.encode('SHEVR-IN2|' + sid + '|' + JSON.stringify([address, out])));
      const sig = await this.key.sign(new Uint8Array(digest));
      this.stats.sent++; this.raw({ t: 'in', ops: [[address, out, sig]] });
    }).catch(() => {});
  }
  close() { this.closed = true; clearInterval(this.dog); this.readyState = 3; try { this.ws && this.ws.close(); } catch {} this.status('closed', {}); this.onclose && this.onclose({ code: 1000 }); }
}
// page glue: window.SH_CLUSTER = { socket(url) } — reads /cluster/nodes.json once (static list of node URLs), game key per wallet
export async function makeShCluster({ nodesUrl = '/cluster/nodes.json', address, keyStore, onControl, onStatus, fetchImpl = globalThis.fetch } = {}) {
  const { gameKey } = await import('./game-key.js');
  const cfg = await (await fetchImpl(nodesUrl, { cache: 'no-store' })).json();
  const key = await gameKey(address, { store: keyStore });
  return { cfg, key, socket: () => new ClusterSocket({ nodes: cfg.nodes, address, key, onControl, onStatus }) };
}
