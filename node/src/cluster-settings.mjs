// Cluster settings file (= cluster.json: peers, timings, session, ops) signed by the node MAJORITY, so the cluster can change its own
// member list without the owner's key. Envelope { settings, sigs: [{ slot, sig }] }; digest = sha512h("SHEVR-CLUSTER1" | canonical JSON).
// Valid when >= M distinct roster slots (the ON-LEDGER roster, read-only) signed it. A node adopts a valid envelope only if its v is
// higher than what it runs. Standby -> member: a standby node accepts POST /join with such an envelope that lists its own key,
// writes it next to its run dir and exits; the contract restarts it at the next round and it comes up as a mesh member.
import { createHash, sign as edSign, verify as edVerify } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { edPubKeyObject } from './lease-ops.mjs';
const SECRETY = /secret|seed|priv|password|mnemonic|token|apikey|api_key/i;
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
export const settingsDigest = s => createHash('sha512').update(Buffer.concat([Buffer.from('SHEVR-CLUSTER1'), Buffer.from(canon(s))])).digest().subarray(0, 32);
export function settingsWhy(s) {   // same shape rules as the contract's acceptConfig + a version
  if (!s || typeof s !== 'object') return 'not an object';
  const scan = o => typeof o === 'object' && o !== null && Object.entries(o).some(([k, v]) => SECRETY.test(k) || scan(v));
  if (scan(s)) return 'secret-looking field';
  if (!Number.isInteger(s.v) || s.v < 1) return 'v must be an integer >= 1';
  if (!Array.isArray(s.peers) || s.peers.length < 3 || s.peers.length > 9) return 'peers 3..9 required';
  const ids = new Set(), pubs = new Set();
  for (const p of s.peers) {
    if (!Number.isInteger(p.id) || typeof p.host !== 'string' || !Number.isInteger(p.port) || !/^ED[0-9A-F]{64}$/i.test(p.pub || '')) return 'bad peer ' + JSON.stringify(p).slice(0, 80);
    if (ids.has(p.id) || pubs.has(p.pub.toUpperCase())) return 'duplicate peer'; ids.add(p.id); pubs.add(p.pub.toUpperCase());
  }
  if (Buffer.byteLength(JSON.stringify(s)) > 16384) return 'too big';
  return null;
}
export const signSettings = (s, key, slot) => ({ slot, sig: edSign(null, settingsDigest(s), key.priv).toString('hex').toUpperCase() });
export function verifyEnvelope(env, roster) {
  if (!env || !env.settings || !Array.isArray(env.sigs)) return { ok: false, why: 'no envelope' };
  const why = settingsWhy(env.settings); if (why) return { ok: false, why };
  const d = settingsDigest(env.settings), seen = new Set(); let good = 0;
  for (const s of env.sigs) { if (seen.has(s.slot)) continue; const k = roster.keys.find(x => x.slot === s.slot); if (!k) continue;
    let ok = false; try { ok = edVerify(null, d, edPubKeyObject(k.pubHex), Buffer.from(s.sig, 'hex')); } catch {} if (ok) { seen.add(s.slot); good++; } }
  const M = Math.max(1, roster.M || 0);
  return good >= M ? { ok: true, settings: env.settings, good } : { ok: false, why: `${good}/${M} valid roster signatures` };
}
// what the node runs: the owner's cluster.json, or a signed envelope file with a higher v (verified when it was written)
export function loadSettings(clusterFile, signedFile) {
  const c = clusterFile && existsSync(clusterFile) ? JSON.parse(readFileSync(clusterFile, 'utf8')) : null;
  let s = null; try { s = signedFile && existsSync(signedFile) ? JSON.parse(readFileSync(signedFile, 'utf8')).settings : null; } catch {}
  if (s && !settingsWhy(s) && (!c || (s.v || 0) > (c.v || 0))) return { settings: s, from: 'signed' };
  return { settings: c, from: c ? 'owner' : null };
}
export function writeEnvelope(file, env) { const t = file + '.tmp'; writeFileSync(t, JSON.stringify(env)); renameSync(t, file); }
// coordinator proposal: current settings + one new peer (from a probed standby), v+1. Followers rebuild it the same way
// (the shrink rule is deterministic: it must not depend on a node's local mesh links, or the digest would split).
// t2294: when a new peer would exceed 9, drop ONLY peers whose pool lease token is already gone AND whose pub is
// not a roster key, one at a time, ascending id. If that is not enough, leave the list unshrunk so settingsWhy
// ('peers 3..9 required') fails and check('S') refuses. Never drop a live token or a roster key.
// PROTECT_PEER_IDS is kept as a leftover (t2220 used it as the shrink allow-list and dropped live signers). Do not
// use it to decide who is dropped.
export const PROTECT_PEER_IDS = [1, 3, 4];

// ledger: { table: [{ domain|dom, host20 }], roster: { keys: [{ slot, pubHex|pub, vt }], vt?, M }, hostOf? }
export function peerDropWhy(p, ledger) {
  if (!ledger || !Array.isArray(ledger.table)) return 'no ledger view (refuse shrink)';
  const pub = String(p.pub || '').toUpperCase();
  const rosterPubs = new Set((ledger.roster?.keys || []).map(k => String(k.pubHex || k.pub || '').toUpperCase()).filter(Boolean));
  if (pub && rosterPubs.has(pub)) return 'roster key';
  const host = String(p.host || '').toLowerCase();
  const domains = new Set();
  const host20s = new Set();
  for (const r of ledger.table) {
    const d = String((typeof ledger.hostOf === 'function' ? ledger.hostOf(r) : null) || r.domain || r.dom || '').toLowerCase();
    if (d) domains.add(d);
    if (r.host20) host20s.add(String(r.host20).toUpperCase());
  }
  if (host && domains.has(host)) return 'lease token still in table';
  if (p.host20 && host20s.has(String(p.host20).toUpperCase())) return 'lease token still in table';
  return null;
}

export function liveRosterSignersInPeers(peers, roster, now, liv) {
  const pubs = new Set((peers || []).map(p => String(p.pub || '').toUpperCase()));
  return (roster?.keys || []).filter(k => {
    const pub = String(k.pubHex || k.pub || '').toUpperCase();
    if (!pub || !pubs.has(pub)) return false;
    const vt = k.vt ?? (roster.vt && (Array.isArray(roster.vt) ? roster.vt[k.slot] : roster.vt[k.slot]));
    if (vt == null || liv == null || now == null) return true;
    return (now - vt) <= liv;
  });
}

export function sGuardWhy(next, roster, now, liv) {
  const why = settingsWhy(next);
  if (why) return 'next settings invalid: ' + why;
  const M = roster?.M || 0;
  const live = liveRosterSignersInPeers(next.peers, roster, now, liv);
  if (live.length < M) return 'S would leave live roster signers ' + live.length + ' < M ' + M;
  return null;
}

export function withNewPeer(cur, cand, keep = null, ledger = null) {
  const id = Math.max(...cur.peers.map(p => p.id)) + 1;
  let peers = [...cur.peers.filter(p => p.pub.toUpperCase() !== String(cand.pub).toUpperCase()), { id, host: cand.host, port: cand.port, pub: String(cand.pub).toUpperCase() }];
  if (peers.length > 9) {
    const droppable = peers
      .filter(p => p.id !== id && !peerDropWhy(p, ledger))
      .sort((a, b) => a.id - b.id);
    const drop = new Set();
    for (const p of droppable) {
      if (peers.length - drop.size <= 9) break;
      drop.add(p.id);
    }
    if (peers.length - drop.size <= 9) peers = peers.filter(p => !drop.has(p.id));
  }
  return { ...cur, v: (cur.v || 0) + 1, peers, candidates: (cur.candidates || []).filter(c => !(c.host === cand.host && c.port === cand.port)) };
}
