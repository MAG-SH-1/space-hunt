// Evergram signals. Only the LEADER emits (followers keep the same checks but stay silent), with a per-kind cooldown,
// so 5 nodes never send 5 copies. Delivery goes to the existing Evergram sidecar queue (evergram-bot/src/queue.mjs) — stubbed here.
export const SIGNALS = {
  EVR_LOW:        { level: 'warn',  cooldownMs: 6 * 3600e3, text: (d) => `EVR low on the bank: ${d.evr} EVR (< 5). Top up EVR.` },
  XAH_LOW:        { level: 'warn',  cooldownMs: 6 * 3600e3, text: (d) => `XAH bank free below 500: ${d.xah} XAH. Top up with memo tech.` },
  REJECT_STREAK:  { level: 'alert', cooldownMs: 3600e3,     text: (d) => `Host search stopped: ${d.n} rejections in a row. Last: ${d.reason}. Captain, please check.` },
  NODE_DOWN:      { level: 'warn',  cooldownMs: 600e3,      text: (d) => `Node ${d.node} down (${d.alive}/5 alive).` },
  QUORUM_LOST:    { level: 'alert', cooldownMs: 300e3,      text: (d) => `Less than 3 nodes alive (${d.alive}). Payouts are blocked until nodes return.` },
  LEASE_EXPIRING: { level: 'info',  cooldownMs: 3600e3,     text: (d) => `Lease on ${d.host} expires in ${d.min} min; extend command prepared.` },
  LEADER_CHANGE:  { level: 'info',  cooldownMs: 0,          text: (d) => `Leader changed: node ${d.from} -> node ${d.to} (term ${d.term}).` },
  KEY_ROTATION:   { level: 'alert', cooldownMs: 0,          text: (d) => `Roster change on the bank: ${d.what} (epoch ${d.epoch}).` },
  HOURLY_ONLINE:  { level: 'info',  cooldownMs: 3600e3,     text: (d) => `Cluster online: ${d.alive}/5 nodes, leader ${d.leader}, players ${d.players}, EVR ${d.evr}, XAH free ${d.xah}.` },
};
export class SignalBus {
  constructor({ sink = () => {} } = {}) { this.sink = sink; this.last = new Map(); this.sent = []; }
  emit(node, kind, data, now = Date.now()) {
    if (!node.isLeader()) return false;
    const def = SIGNALS[kind]; if (!def) throw new Error('unknown signal ' + kind);
    const l = this.last.get(kind) || 0; if (def.cooldownMs && now - l < def.cooldownMs) return false;
    this.last.set(kind, now); const m = { kind, level: def.level, text: def.text(data), from: node.id, at: now };
    this.sent.push(m); this.sink(m); return true;
  }
}
