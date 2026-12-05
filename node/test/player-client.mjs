// Test player: connects to ANY node's /play, follows redirects to the leader, authenticates with its session key, replays the
// streamed journal with the same rules (mirror world, hash-checked), and plays as a bot on the mirror. After a leader failure it
// reconnects (round robin) and continues from its last applied entry.
import WebSocket from 'ws';
import { sign as edSign } from 'node:crypto';
import { createHunt, C } from '../game/hunt-core.mjs';
import { makeBots } from '../game/bots.mjs';
import { huntInputDigest } from '../src/engine-hunt.mjs';
import { playAuthMsg } from '../src/gateway.mjs';
export class PlayerClient {
  constructor({ address, key, sid, urls, starmap, start = 0, forge = false }) {
    Object.assign(this, { address, key, sid, urls, starmap, forge });
    this.at = start % urls.length; this.prefer = null; this.applied = 0; this.mirror = null; this.bot = null;
    this.st = { connects: 0, redirects: 0, retries: 0, welcomes: 0, leaders: new Set(), lobby: 0, entries: 0, hashOk: 0, hashBad: 0, opsSent: 0, errors: [], opsBy: {} };
    this.stopped = false;
  }
  start() { this.connect(); return this; }
  stop() { this.stopped = true; try { this.ws && this.ws.terminate(); } catch {} }
  connect() {
    if (this.stopped) return;
    const url = this.prefer || this.urls[this.at++ % this.urls.length]; this.prefer = null; this.st.connects++;
    const ws = this.ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 2000 });   // test: nodes use ephemeral TLS certs
    let next = null;
    ws.on('message', raw => { const m = JSON.parse(raw); next = this.onMsg(m) ?? next; });
    ws.on('error', () => {});
    ws.on('close', () => { if (this.ws === ws) setTimeout(() => this.connect(), next === 'now' ? 50 : 400); });
  }
  send(m) { try { this.ws.readyState === 1 && this.ws.send(JSON.stringify(m)); } catch {} }
  onMsg(m) {
    switch (m.t) {
      case 'hello': this.send({ t: 'auth', sid: this.sid, address: this.address, fromSeq: this.applied, sig: edSign(null, playAuthMsg(this.sid, m.node, m.nonce, this.address), this.key.priv).toString('hex') }); break;
      case 'lobby': this.st.lobby++; break;
      case 'redirect': this.st.redirects++; if (m.url) this.prefer = m.url; return 'now';
      case 'retry': this.st.retries++; break;
      case 'error': this.st.errors.push(m.why); break;
      case 'welcome':
        this.st.welcomes++; this.st.leaders.add(m.node); this.leader = m.node;
        if (!this.mirror) { this.mirror = createHunt({ ...m.game, starmap: this.starmap }); const mr = this.mirror, view = { room: mr.room, peer: a => mr.peer(a), treasures: () => mr.treasures(), combat: { snap: p => mr.combat.snap(p), plan: () => {} } };   // read-only view: the mirror must stay identical to the nodes
          const B = makeBots(view); this.think = B.think; this.bot = B.bots.find(b => b.address === this.address); }
        break;
      case 'entry': this.onEntry(m.e); break;
    }
  }
  onEntry(e) {
    if (!this.mirror || e.seq !== this.applied + 1) return;
    for (const t of e.ticks) { for (const op of t) this.st.opsBy[op[0]] = (this.st.opsBy[op[0]] || 0) + 1; this.mirror.step(t); }
    this.applied = e.seq; this.st.entries++;
    if (this.mirror.stateHash() === e.hash) this.st.hashOk++; else this.st.hashBad++;
    if (!this.bot || this.mirror.room.phase === 'end') return;
    // decide on the mirror (one movement message per entry, plus fire / loot / unload / repair)
    const T = this.mirror.room.tick, ops = []; let lastState = null;
    for (let t = T - e.ticks.length + 1; t <= T; t++) for (const op of this.think(this.bot, t)) { if (op[1].t === 'state') lastState = op; else { if (op[1].t === 'fire') op[1].volleyIndex = this.mirror.peer(this.address).authority.volleyIndex ?? 0; ops.push(op); } }
    if (lastState) {   // the bot plans 100 ms steps; one movement message per entry (4 ticks = 200 ms) -> scale the step to the entry
      const p = this.mirror.peer(this.address), k = e.ticks.length / 2, m = lastState[1];
      if (p && m.eng) { m.x = C.wrap(p.x + C.wdelta(p.x, m.x) * k); m.y = C.wrap(p.y + C.wdelta(p.y, m.y) * k); m.z = p.z + (m.z - p.z) * k; }
      ops.unshift(lastState);
    }
    for (const op of ops) op[1].seq = ++this.bot.seq;   // the server needs strictly increasing seq in SEND order
    const signed = ops.map(([a, msg]) => [a, msg, edSign(null, huntInputDigest(this.sid, [a, msg]), this.key.priv).toString('hex')]);
    if (this.forge && signed.length) signed[0][2] = '00'.repeat(64);   // test: a forged op must be dropped by the gateway
    this.st.opsSent += signed.length;
    if (signed.length) this.send({ t: 'in', ops: signed });
  }
  leaveOp(final) { if (!this.bot) return; const msg = { t: '_leave', final: !!final, seq: ++this.bot.seq }, op = [this.address, msg, edSign(null, huntInputDigest(this.sid, [this.address, msg]), this.key.priv).toString('hex')]; this.send({ t: 'in', ops: [op] }); }   // t2400c5f2 test: leave (final or not) WITHOUT closing the socket
  leaveFinal() { if (!this.bot) return; const msg = { t: '_leave', final: true, seq: ++this.bot.seq }, op = [this.address, msg, edSign(null, huntInputDigest(this.sid, [this.address, msg]), this.key.priv).toString('hex')]; this.send({ t: 'in', ops: [op] }); }   // t2360a5 test: a bot leaves to the lobby like the browser's final leave
  get hash() { return this.mirror ? this.mirror.stateHash() : null; }
}
