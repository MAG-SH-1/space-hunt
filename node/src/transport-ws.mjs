// Real network transport between cluster nodes: WebSocket over TLS 1.3, node-key authentication bound to the TLS session.
//  - every node listens on its port (wss, ephemeral self-signed Ed25519 cert from tls-cert.mjs);
//  - node i dials every j > i (one link per pair);
//  - t2293: redial on error and whenever there is no live authed link (periodic watchdog, not only on close);
//    single close handler after the socket is open; heartbeat tolerates hbMissMax (default 3) missed pongs;
//    backoff 250 ms → 4 s with jitter; /health via health() reports per-peer dial counters.
//  - auth: both sides send hello{id, nonce}; each side then signs
//        "SHEVR-NET1|" + TLS-exporter(32, "EXPORTER-shevr-node-auth") + "|" + fromId + "|" + toId + "|" + peerNonce
//    with its node key; the receiver checks the claimed id against the roster public key. The exporter value is unique to this
//    TLS session, so a relayed/MITM'd handshake fails, and the nonce makes every auth fresh. No app frame flows before auth;
//  - same API as the in-process Net (join / send / broadcast);
//  - optional impairment for tests: latency + jitter (per-link FIFO, like TCP) and application-level message loss.
import { WebSocketServer, WebSocket } from 'ws';
import https from 'node:https';
import { randomBytes, sign as edSign, verify as edVerify, createPublicKey, X509Certificate } from 'node:crypto';
import { selfSignedEd25519 } from './tls-cert.mjs';
const EXPORTER = 'EXPORTER-shevr-node-auth';
const BACKOFF_MIN = 250;
const BACKOFF_CAP = 4000;
const HB_MISS_MAX = 3;          // 3 missed pongs at hbMs=1000 ≈ 3 s; survives a short stall, still well under typical NAT idle
const DIAL_STALE_MS = 10000;    // handshakeTimeout 3 s + auth 5 s + slack
export const TRANSPORT_VERSION = 't2293';
const pubObj = pub33 => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub33).subarray(1)]), format: 'der', type: 'spki' });
const transcript = (ekm, from, to, nonce) => Buffer.from(`SHEVR-NET1|${ekm}|${from}|${to}|${nonce}`);

export class WsNet {
  // o: { id, port, host='0.0.0.0', key:{priv,pub}, tls:{cert,key} PEM (optional), peers:[{id, host, port, pub}], hbMs=1000, hbMissMax=3, impair, log }
  constructor(o) {
    Object.assign(this, { host: '0.0.0.0', hbMs: 1000, hbMissMax: HB_MISS_MAX, impair: null, log: () => {}, backoffMin: BACKOFF_MIN, backoffCap: BACKOFF_CAP }, o);
    this.links = new Map(); this.handler = null; this.stopped = false;
    this.stats = { sent: 0, dropped: 0, recv: 0, authFail: 0, connects: 0 };
    this.peerStats = new Map();
    this.inflight = new Map();   // id -> { ws, at }
    this.redialTimer = new Map();
    this.fifo = new Map();
    let x = (this.impair && this.impair.seed) || (this.id + 1) * 2654435761;
    this.rand = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
    this.roster = new Map(this.peers.map(p => [p.id, p]));
  }
  // t2360b: link listeners (ClusterNode: a closed link to the leader = leader loss now, not after electMs). fn(peerId, up)
  onLink(fn) { (this.linkFns ||= new Set()).add(fn); return () => this.linkFns.delete(fn); }
  emitLink(id, up) { for (const f of this.linkFns || []) try { f(id, up); } catch {} }
  tap(type, fn) { (this.taps || (this.taps = new Map())).set(type, fn); }
  join(id, handler) { if (id !== this.id) throw new Error('WsNet serves only its own node'); this.handler = handler; }

  peerStat(id) {
    if (!this.peerStats.has(id)) this.peerStats.set(id, { attempts: 0, success: 0, lastError: null, lastErrorAt: null, lastConnectAt: null, lastCloseAt: null, lastDialAt: null });
    return this.peerStats.get(id);
  }
  isLive(id) {
    const l = this.links.get(id);
    return !!(l && l.authed && l.ws && l.ws.readyState === 1);
  }
  cleanupZombie(id) {
    const l = this.links.get(id);
    if (!l) return false;
    if (l.authed && l.ws && l.ws.readyState === 1) return false;
    this.links.delete(id);
    try { l.ws && l.ws.terminate(); } catch {}
    const st = this.peerStat(id);
    st.lastCloseAt = new Date().toISOString();
    if (!st.lastError) { st.lastError = 'zombie'; st.lastErrorAt = st.lastCloseAt; }
    return true;
  }
  shouldDial(p) { return !this.stopped && p && p.id !== this.id && p.id > this.id; }
  clearRedial(id) { const t = this.redialTimer.get(id); if (t) clearTimeout(t); this.redialTimer.delete(id); }
  backoffWait(prev) {
    const cap = this.backoffCap, min = this.backoffMin;
    const wait = Math.min(cap, prev || min);
    const jittered = Math.max(Math.floor(min / 5), Math.floor(wait * (0.5 + this.rand() * 0.5)));
    return { wait: Math.min(cap, jittered), next: Math.min(cap, wait * 2) };
  }
  armRedial(p, backoff) {
    if (!this.shouldDial(p) || this.redialTimer.has(p.id) || this.isLive(p.id) || this.inflight.has(p.id)) return;
    const { wait, next } = this.backoffWait(backoff);
    const t = setTimeout(() => { this.redialTimer.delete(p.id); this.dial(p, next); }, wait);
    this.redialTimer.set(p.id, t);
  }
  watchPeers() {
    if (this.stopped) return;
    for (const p of this.peers) {
      if (p.id === this.id) continue;
      if (this.isLive(p.id)) continue;
      this.cleanupZombie(p.id);
      if (!this.shouldDial(p)) continue;
      const inf = this.inflight.get(p.id);
      if (inf) {
        if (Date.now() - inf.at > DIAL_STALE_MS) {
          try { inf.ws.terminate(); } catch {}
          this.inflight.delete(p.id);
          const st = this.peerStat(p.id);
          st.lastError = 'stale dial'; st.lastErrorAt = new Date().toISOString();
          this.armRedial(p, this.backoffMin);
        }
        continue;
      }
      if (this.redialTimer.has(p.id)) continue;
      this.dial(p, this.backoffMin);
    }
  }

  async listen() {
    const tlsc = this.tls && this.tls.cert && this.tls.key ? this.tls : selfSignedEd25519('shevr-node-' + this.id);
    this.https = https.createServer({ cert: tlsc.cert, key: tlsc.key, minVersion: this.tls ? 'TLSv1.2' : 'TLSv1.3' });
    try { const x = new X509Certificate(tlsc.cert); this.tlsInfo = { source: this.tls ? 'provided' : 'ephemeral', subject: x.subject, subjectAltName: x.subjectAltName || null, issuer: x.issuer, validTo: x.validTo, fingerprint256: x.fingerprint256 }; } catch { this.tlsInfo = { source: this.tls ? 'provided' : 'ephemeral' }; }
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 8 << 20 });
    this.wss.on('connection', (ws, req) => this.attach(ws, req.socket, null));
    this.https.on('upgrade', (req, sock, head) => {
      const path = (req.url || '/').split('?')[0];
      if (path === '/play' && this.onPlayerUpgrade) { if (this.originOk && !this.originOk(req.headers.origin)) { this.stats.originRefused = (this.stats.originRefused || 0) + 1; try { sock.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); } catch {} return sock.destroy(); } return this.onPlayerUpgrade(req, sock, head); }
      if (path === '/ws/comms' && this.onCommsUpgrade) { if (this.originOk && !this.originOk(req.headers.origin)) { this.stats.originRefused = (this.stats.originRefused || 0) + 1; try { sock.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); } catch {} return sock.destroy(); } return void Promise.resolve(this.onCommsUpgrade(req, sock, head)).catch(() => { try { sock.destroy(); } catch {} }); }
      if (path !== '/') return sock.destroy();
      this.wss.handleUpgrade(req, sock, head, ws => this.wss.emit('connection', ws, req));
    });
    await new Promise((res, rej) => { this.https.once('error', rej); this.https.listen(this.port, this.host, res); });
    for (const p of this.peers) if (p.id > this.id) this.dial(p, this.backoffMin);
    this.pingTimer = setInterval(() => {
      for (const [id, l] of this.links) {
        if (!this.isLive(id)) { this.cleanupZombie(id); continue; }
        if (!l.alive) {
          l.missed = (l.missed || 0) + 1;
          if (l.missed >= this.hbMissMax) { try { l.ws.terminate(); } catch {} continue; }
        } else {
          l.missed = 0;
        }
        l.alive = false;
        try { l.ws.ping(); } catch {}
      }
      this.watchPeers();
    }, this.hbMs);
    return this;
  }

  dial(p, backoff) {
    if (!this.shouldDial(p)) return;
    if (this.isLive(p.id)) { this.clearRedial(p.id); return; }
    this.cleanupZombie(p.id);
    if (this.inflight.has(p.id)) return;
    this.clearRedial(p.id);
    const st = this.peerStat(p.id);
    st.attempts++;
    st.lastDialAt = new Date().toISOString();
    let finished = false;
    const ws = new WebSocket(`wss://${p.host}:${p.port}/`, { rejectUnauthorized: false, maxPayload: 8 << 20, handshakeTimeout: 10000 });
    this.inflight.set(p.id, { ws, at: Date.now() });
    const fail = why => {
      if (finished) return;
      finished = true;
      const cur = this.inflight.get(p.id);
      if (cur && cur.ws === ws) this.inflight.delete(p.id);
      if (this.links.get(p.id) && this.links.get(p.id).ws === ws) this.links.delete(p.id);
      st.lastError = String(why || 'close').slice(0, 160);
      st.lastErrorAt = new Date().toISOString();
      st.lastCloseAt = st.lastErrorAt;
      if (!this.stopped && !this.isLive(p.id)) this.armRedial(p, backoff);
    };
    const onErr = e => fail((e && e.message) ? e.message : 'error');
    const onClose = () => fail('close');
    ws.once('error', onErr);
    ws.once('close', onClose);
    ws.once('open', () => {
      if (finished) return;
      ws.off('error', onErr);
      ws.off('close', onClose);
      this.attach(ws, ws._socket, p.id);
    });
  }

  attach(ws, sock, expectId) {
    const ekm = sock.exportKeyingMaterial(32, EXPORTER).toString('hex');
    const st = { ws, nonce: randomBytes(16).toString('hex'), peer: null, authed: false, alive: true, sentAuth: false, missed: 0, ended: false };
    ws.on('pong', () => { st.alive = true; st.missed = 0; });
    const end = why => {
      if (st.ended) return;
      st.ended = true;
      if (st.peer == null) return;
      const inf = this.inflight.get(st.peer);
      if (inf && inf.ws === ws) this.inflight.delete(st.peer);
      const ps = this.peerStat(st.peer);
      ps.lastCloseAt = new Date().toISOString();
      if (why && why !== 'close') { ps.lastError = String(why).slice(0, 160); ps.lastErrorAt = ps.lastCloseAt; }
      if (this.links.get(st.peer) === st || (this.links.get(st.peer) && this.links.get(st.peer).ws === ws)) {
        this.links.delete(st.peer);
        this.log('link down', st.peer); this.emitLink(st.peer, false);
      }
      const p = this.roster.get(st.peer);
      if (p && this.shouldDial(p) && !this.isLive(st.peer) && !this.inflight.has(st.peer)) this.armRedial(p, this.backoffMin);
    };
    ws.once('close', () => end('close'));
    ws.send(JSON.stringify({ t: '_hello', id: this.id, nonce: st.nonce }));
    const fail = why => { this.stats.authFail++; this.log('auth fail', why); try { ws.close(4001, 'auth'); } catch {} };
    const timer = setTimeout(() => { if (!st.authed) fail('timeout'); }, 5000);
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      st.alive = true; st.missed = 0;
      if (!st.authed) {
        if (m.t === '_hello' && st.peer === null) {
          const r = this.roster.get(m.id);
          if (!r || m.id === this.id || (expectId !== null && m.id !== expectId) || typeof m.nonce !== 'string' || m.nonce.length !== 32) return fail('unknown peer ' + m.id);
          st.peer = m.id; st.peerNonce = m.nonce;
          ws.send(JSON.stringify({ t: '_auth', sig: edSign(null, transcript(ekm, this.id, m.id, m.nonce), this.key.priv).toString('hex') })); st.sentAuth = true;
          return;
        }
        if (m.t === '_auth' && st.peer !== null) {
          let good = false; try { good = edVerify(null, transcript(ekm, st.peer, this.id, st.nonce), pubObj(this.roster.get(st.peer).pub), Buffer.from(m.sig, 'hex')); } catch {}
          if (!good) return fail('bad signature from ' + st.peer);
          clearTimeout(timer); st.authed = true; this.stats.connects++;
          const old = this.links.get(st.peer); if (old && old.ws !== ws) try { old.ws.terminate(); } catch {}
          this.links.set(st.peer, st);
          const inf = this.inflight.get(st.peer);
          if (inf && inf.ws === ws) this.inflight.delete(st.peer);
          this.clearRedial(st.peer);
          const ps = this.peerStat(st.peer);
          ps.success++; ps.lastConnectAt = new Date().toISOString();
          this.log('link up', st.peer); this.emitLink(st.peer, true);
          return;
        }
        return;
      }
      this.stats.recv++;
      if (m && typeof m === 'object' && this.taps && typeof m.t === 'string' && this.taps.has(m.t)) { try { this.taps.get(m.t)(st.peer, m); } catch {} return; }
      if (this.handler && m && typeof m === 'object') this.handler(st.peer, m);
    });
  }

  send(from, to, msg) {
    if (this.stopped || to === this.id) return;
    const l = this.links.get(to); if (!l || l.ws.readyState !== 1) return;
    const im = this.impair;
    if (im && im.loss && this.rand() < im.loss) { this.stats.dropped++; return; }
    const data = JSON.stringify(msg); this.stats.sent++;
    if (!im || (!im.latencyMs && !im.jitterMs)) return l.ws.send(data);
    const now = Date.now(), at = Math.max(this.fifo.get(to) || 0, now + (im.latencyMs || 0) + this.rand() * (im.jitterMs || 0));
    this.fifo.set(to, at);
    setTimeout(() => { if (l.ws.readyState === 1) l.ws.send(data); }, at - now);
  }
  broadcast(from, msg) { for (const p of this.peers) if (p.id !== this.id) this.send(from, p.id, msg); }
  connected() { return [...this.links.keys()].sort(); }
  health() {
    const out = [];
    for (const p of this.peers) {
      if (p.id === this.id) continue;
      const s = this.peerStat(p.id);
      out.push({
        id: p.id, live: this.isLive(p.id), role: p.id > this.id ? 'out' : 'in',
        attempts: s.attempts, success: s.success,
        lastError: s.lastError, lastErrorAt: s.lastErrorAt,
        lastConnectAt: s.lastConnectAt, lastCloseAt: s.lastCloseAt,
      });
    }
    return out;
  }
  close() {
    this.stopped = true;
    clearInterval(this.pingTimer);
    for (const t of this.redialTimer.values()) clearTimeout(t);
    this.redialTimer.clear();
    this.inflight.clear();
    for (const l of this.links.values()) try { l.ws.terminate(); } catch {}
    try { this.wss.close(); this.https.close(); } catch {}
  }
}
