// Player clients for local tests. Inputs follow a script keyed by tick (so a failover run can be compared with an uninterrupted
// reference run). A client only feeds the leader it is connected to; after a leader change it reconnects (connect(newLeader)).
// Each input is signed with the player's session key (followers reject forged inputs from a dishonest leader).
import { sign as edSign } from 'node:crypto';
import { inputDigest } from './node.mjs';
export class Clients {
  constructor({ sid, script, keys }) { this.sid = sid; this.script = script; this.keys = keys; this.leader = null; }
  connect(leaderId) { this.leader = leaderId; }
  take(leaderId, tick) {
    if (leaderId !== this.leader) return [];
    return (this.script[tick] || []).map(i => ({ ...i, t: tick, sig: this.keys ? edSign(null, inputDigest(this.sid, { ...i, t: tick }), this.keys[i.p].priv).toString('hex') : undefined }));
  }
}
export function makeScript(players, ticks, seed = 7) {
  let x = seed; const r = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
  const s = {};
  for (let t = 0; t < ticks; t++) {
    const a = [];
    for (const p of players) {
      const k = r() % 10;
      if (k < 4) a.push({ p, a: 'thrust', dx: (r() % 301) - 150, dy: (r() % 301) - 150 });
      else if (k < 6) a.push({ p, a: 'fire', dx: (r() % 3) - 1 || 1, dy: (r() % 3) - 1 });
      else if (k >= 6 && t % 8 === 0) a.push({ p, a: 'loot' });
      else if (t % 12 === 6) a.push({ p, a: 'unload' });
    }
    if (t === 150) a.push({ p: players[0], a: 'repair' });
    s[t] = a;
  }
  return s;
}
