// t2091 (PLAN §19.2): signed list of player entry nodes, so a static page (Cloudflare Pages / IPFS) finds live nodes without a server.
// Record (deterministic from the running settings, so every node signs the SAME bytes without a negotiation round):
//   { f:'shevr-peers', v:1, sv:<settings v>, n:[[id, host, port], ...] sorted by id }
// digest = sha512h("SHEVR-PEERS1" | canonical JSON)[0..32]; each roster node signs it with its node key (= its roster slot key).
// Valid in a browser when >= M distinct ON-LEDGER roster slots signed it (roster read from rshunt bank namespace, like the hooks).
// Distribution: (a) GET /peers on every node, (b) a memo 'shevr-peers' on the coordinator's next pool transaction (off by
// default: cluster.ops.publishPeers; the relayer allow-list is NOT changed in this build), (c) baked into the static bundle.
import { createHash, sign as edSign, verify as edVerify } from 'node:crypto';
import { edPubKeyObject } from './lease-ops.mjs';
export const PEERS_MEMO_TYPE = 'shevr-peers';
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
export const canonJson = canon;
export function peersRecord(settings) {
  const n = (settings.peers || []).filter(p => p.player !== false).map(p => [p.id, String(p.host).toLowerCase(), p.port]).sort((a, b) => a[0] - b[0]);
  return { f: PEERS_MEMO_TYPE, v: 1, sv: settings.v || 0, n };
}
export const peersDigest = rec => createHash('sha512').update(Buffer.concat([Buffer.from('SHEVR-PEERS1'), Buffer.from(canon(rec))])).digest().subarray(0, 32);
export const signPeers = (rec, key, slot) => ({ s: slot, g: edSign(null, peersDigest(rec), key.priv).toString('hex').toUpperCase() });
export function recordWhy(rec) {
  if (!rec || rec.f !== PEERS_MEMO_TYPE || rec.v !== 1 || !Number.isInteger(rec.sv) || !Array.isArray(rec.n)) return 'shape';
  if (rec.n.length < 1 || rec.n.length > 9) return 'node count';
  for (const x of rec.n) if (!Array.isArray(x) || x.length !== 3 || !Number.isInteger(x[0]) || !/^[a-z0-9.-]{3,253}$/.test(x[1]) || !Number.isInteger(x[2]) || x[2] < 1 || x[2] > 65535) return 'bad node';
  return null;
}
export function verifyPeers(env, roster) {
  if (!env || !env.r || !Array.isArray(env.sg)) return { ok: false, why: 'no envelope' };
  const why = recordWhy(env.r); if (why) return { ok: false, why };
  const d = peersDigest(env.r), seen = new Set();
  for (const s of env.sg) { if (seen.has(s.s)) continue; const k = roster.keys.find(x => x.slot === s.s); if (!k) continue;
    let ok = false; try { ok = edVerify(null, d, edPubKeyObject(k.pubHex), Buffer.from(s.g, 'hex')); } catch {} if (ok) seen.add(s.s); }
  const M = Math.max(1, roster.M || 0);
  return seen.size >= M ? { ok: true, good: seen.size } : { ok: false, why: `${seen.size}/${M} valid roster signatures` };
}
// memo for an Xahau tx (hex fields). Only M signatures are carried, keeps it < 1 KB.
export function peersMemo(env, M) {
  const body = JSON.stringify({ r: env.r, sg: env.sg.slice(0, Math.max(1, M || env.sg.length)) });
  const hex = s => Buffer.from(s).toString('hex').toUpperCase();
  if (Buffer.byteLength(body) > 1000) throw new Error('peers memo too big');
  return { Memo: { MemoType: hex(PEERS_MEMO_TYPE), MemoFormat: hex('application/json'), MemoData: hex(body) } };
}
// mesh exchange: every node signs the record of the settings it runs and broadcasts {t:'peersSig'}; signatures for other digests
// are ignored (a node with older/newer settings simply does not count until it runs the same v).
export class PeersBook {
  constructor({ id, key, net, settings, slotOf, log = () => {} }) {
    Object.assign(this, { id, key, net, log, slotOf }); this.rec = peersRecord(settings); this.d = peersDigest(this.rec).toString('hex'); this.sigs = new Map();
  }
  attach() { const prev = this.net.handler; this.net.handler = (from, m) => { if (m && m.t === 'peersSig') return this.onSig(from, m); if (prev) prev(from, m); }; return this; }
  async signOwn() {
    const slot = await this.slotOf(this.key.pubHex); if (slot === null || slot === undefined) return null;
    const s = signPeers(this.rec, this.key, slot); this.sigs.set(slot, s.g);
    this.net.broadcast ? this.net.broadcast(this.id, { t: 'peersSig', d: this.d, ...s }) : null; return s;
  }
  onSig(from, m) { if (m.d !== this.d || !Number.isInteger(m.s) || !/^[0-9A-F]{128}$/i.test(m.g || '')) return; this.sigs.set(m.s, String(m.g).toUpperCase()); }
  envelope() { return { r: this.rec, sg: [...this.sigs.entries()].sort((a, b) => a[0] - b[0]).map(([s, g]) => ({ s, g })) }; }
  start(everyMs = 10 * 60_000) { const run = () => this.signOwn().catch(e => this.log('peers sign', e.message)); setTimeout(run, 3000).unref?.(); this.timer = setInterval(run, everyMs); this.timer.unref?.(); return this; }
  stop() { clearInterval(this.timer); }
}
