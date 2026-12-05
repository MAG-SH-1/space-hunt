// Test stand-in for the 3D client (main.js) using the REAL browser adapter client/cluster-socket.js + client/game-key.js
// (WebCrypto Ed25519, non-extractable key). It behaves like main.js: sends 'join' on open, keeps its own epoch/seq numbering,
// sends 'state' every 250 ms from the welcome position, one bad 'fire' (expects fire-rejected mapped back to ITS seq).
import WS from 'ws';
import { ClusterSocket } from '../client/cluster-socket.js';
class TestWS extends WS { constructor(u) { super(u, { rejectUnauthorized: false, handshakeTimeout: 2000 }); } }   // nodes use ephemeral test certs
export class AdapterPlayer {
  constructor({ address, key, urls, sid = null }) {
    this.st = { welcomes: 0, nodes: new Set(), evs: 0, types: new Set(), statuses: [], controls: [], fireRejectedOk: 0, fireSeq: null, sent: 0, clusterWelcome: false, roamers: 0 };
    this.mySeq = 0; this.myEpoch = null; this.pos = null;
    this.sock = new ClusterSocket({ nodes: urls, address, key, sid, WebSocketImpl: TestWS, backoffMs: 200, onStatus: s => this.st.statuses.push(s), onControl: m => this.st.controls.push(m.t) });
    this.sock.onopen = () => { this.sock.send(JSON.stringify({ t: 'join', protocol: 2, address })); this.sock.send(JSON.stringify({ t: 'ticket-request', sid })); };
    this.sock.onmessage = ev => this.onMsg(JSON.parse(ev.data));
    this.timer = setInterval(() => this.tick(), 250);
  }
  onMsg(m) {
    this.st.types.add(m.t);
    if (m.t === 'welcome') { this.st.welcomes++; this.st.nodes.add(m.node); this.st.clusterWelcome = m.cluster === true && !!m.you; if (m.epoch !== this.myEpoch) { this.myEpoch = m.epoch; this.mySeq = 0; } this.pos = m.you && { x: m.you.x, y: m.you.y, z: m.you.z }; return; }
    if (m.t === 'roamers') this.st.roamers++;
    else this.st.evs++;
    if (m.t === 'fire-rejected' && m.requestSeq === this.st.fireSeq) this.st.fireRejectedOk++;
  }
  tick() {
    if (!this.pos || !this.sock.live) return;
    const send = m => { this.sock.send(JSON.stringify({ ...m, epoch: this.myEpoch, seq: ++this.mySeq })); this.st.sent++; return this.mySeq; };   // main.js netSend
    if (this.st.sent === 6) this.st.fireSeq = send({ t: 'fire', dx: 'bad', dy: 0, dz: 1, volleyIndex: 0 });
    else send({ t: 'state', x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: 0, pitch: 0, eng: 0 });
  }
  stop() { clearInterval(this.timer); this.sock.close(); }
}
