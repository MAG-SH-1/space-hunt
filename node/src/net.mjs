// In-process network for local tests: async delivery with latency, kill/revive, drop. The real transport between Evernode
// instances is HotPocket NPL (node-party-line) messages + a direct WebSocket mesh on the lease gp ports; same send/on API.
export class Net {
  constructor({ latency = 5 } = {}) { this.nodes = new Map(); this.down = new Set(); this.latency = latency; this.sent = 0; this.filter = null; }
  join(id, handler) { this.nodes.set(id, handler); }
  kill(id) { this.down.add(id); }
  revive(id) { this.down.delete(id); }
  send(from, to, msg) {
    if (this.down.has(from) || this.down.has(to)) return;
    if (this.filter && !this.filter(from, to, msg)) return;
    this.sent++;
    const h = this.nodes.get(to); if (!h) return;
    const m = JSON.parse(JSON.stringify(msg));
    setTimeout(() => { if (!this.down.has(to) && !this.down.has(from)) h(from, m); }, this.latency);
  }
  broadcast(from, msg) { for (const id of this.nodes.keys()) if (id !== from) this.send(from, id, msg); }
}
