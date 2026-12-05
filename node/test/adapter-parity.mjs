// t2290: a main.js stand-in on the LIVE Pages adapter (site/cluster/cluster-socket.js of deploy 9608306b) that exercises the
// DO protocol parity: clock -> clock-sync, spend -> spendDenied, stats/clock/hull feed, real volley plan in welcome,
// valid fires with the plan's volleyIndex (resync from fire-rejected.plan like main.js), cluster-payout at the end.
import WS from 'ws';
import { ClusterSocket } from '../client-live/cluster-socket.js';
class TestWS extends WS { constructor(u) { super(u, { rejectUnauthorized: false, handshakeTimeout: 2000 }); } }
export class ParityPlayer {
  constructor({ address, key, urls, sid = null }) {
    this.address = address;
    this.st = { welcomes: 0, realPlan: 0, placeholderPlan: 0, nodes: new Set(), types: {}, clockSync: 0, clockRtt: [], spendDenied: 0, stats: null, statsN: 0, clockN: 0, hull: 0,
      fires: 0, fireRejected: 0, rejAt: [], rejLog: [], killedAt: null, rejWithPlan: 0, payout: null, sessionEnd: null, sent: 0 };
    this.mySeq = 0; this.myEpoch = null; this.pos = null; this.vi = null; this.n = 0;
    this.sock = new ClusterSocket({ nodes: urls, address, key, sid, WebSocketImpl: TestWS, backoffMs: 200, onStatus: () => {}, onControl: () => {} });
    this.sock.onopen = () => this.sock.send(JSON.stringify({ t: 'join', protocol: 2, address }));
    this.sock.onmessage = ev => this.onMsg(JSON.parse(ev.data));
    this.timer = setInterval(() => this.tick(), 250);
  }
  onMsg(m) {
    this.st.types[m.t] = (this.st.types[m.t] || 0) + 1;
    if (m.t === 'welcome') { this.st.welcomes++; if (m.node != null) this.st.nodes.add(m.node);
      if (m.epoch != null && m.epoch !== this.myEpoch) { this.myEpoch = m.epoch; this.mySeq = 0; }
      if (m.you) this.pos = { x: m.you.x, y: m.you.y, z: m.you.z };
      const vp = m.volleyPlan; if (vp && Array.isArray(vp.counts)) { const real = vp.counts.some(c => c !== 1); if (real) this.st.realPlan++; else this.st.placeholderPlan++; this.vi = vp.start; } }
    else if (m.t === 'clock-sync') { this.st.clockSync++; this.st.clockRtt.push(Date.now() - m.clientAt); }
    else if (m.t === 'spendDenied') this.st.spendDenied++;
    else if (m.t === 'stats') { this.st.stats = m; this.st.statsN++; }
    else if (m.t === 'clock') this.st.clockN++;
    else if (m.t === 'hull' && m.denied === 0) this.st.hull++;
    else if (m.t === 'fire-rejected') { this.st.fireRejected++; this.st.rejAt.push(Date.now()); this.st.rejLog.push([this.vi, m.plan && m.plan.start, m.requestSeq, m.plan && m.plan.counts && m.plan.counts.some(c => c !== 1) ? 'node-plan' : 'client-fallback']); if (m.plan && Number.isFinite(m.plan.start)) { this.st.rejWithPlan++; this.vi = m.plan.start; } }
    else if (m.t === 'cluster-payout') this.st.payout = m;
    else if ((m.t === 'kill' && m.target === this.address) || (m.t === 'locked' && m.role === 'spectator')) { if (!this.st.killedAt) this.st.killedAt = Date.now(); this.dead = true; }   // main.js: spectator cannot fire
    else if (m.t === 'session-end') this.st.sessionEnd = m;
  }
  tick() {
    if (!this.pos || !this.sock.live) return; this.n++;
    const send = m => { this.sock.send(JSON.stringify({ ...m, epoch: this.myEpoch, seq: ++this.mySeq })); this.st.sent++; return this.mySeq; };
    if (this.n % 8 === 0) this.sock.send(JSON.stringify({ t: 'clock', clientAt: Date.now() }));   // main.js: no epoch/seq on clock
    if (this.n === 12) send({ t: 'spend', what: 'hull' });
    if (this.n % 4 === 2 && this.vi != null && !this.dead) { send({ t: 'fire', dx: 1, dy: 0, dz: 0, volleyIndex: this.vi }); this.vi++; this.st.fires++; }   // main.js predicts the next index
    else send({ t: 'state', x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: 0, pitch: 0, eng: 0 });
  }
  stop() { clearInterval(this.timer); this.sock.close(); }
}
