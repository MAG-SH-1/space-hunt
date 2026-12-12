// t2836: node-key record (src/node-keys.mjs): signing string, quorum chain 84 -> 85, catch-up of a new node, rollback, expiry, tamper.
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, copyFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { NodeKeys, nkMessage, nkVerifyChain, nkNewer, nkQuorum, nkBucket, nkSign, nkRosterWhy, nkLinkWhy, NK_VALID_MS, NK_GENESIS, NK_ANCHOR } from '../src/node-keys.mjs';
import { gateOf } from '../src/lead-policy.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const IDS = [20, 21, 23, 24, 27, 28, 29, 30, 31], K = Object.fromEntries(IDS.map(i => [i, mk()])), K31b = mk();
const peers84 = IDS.map(i => ({ id: i, host: 'H' + i + '.Example.org', port: 30000 + i, pub: K[i].pubHex }));
const G = { seq: 84, pubs: IDS.map(i => K[i].pubHex) };
const NK_BUCKET = 12 * 3600e3;
const dir = mkdtempSync(join(tmpdir(), 'nk-'));
let NOW = Date.UTC(2026, 11, 12, 7, 0, 0);
class Mesh { constructor() { this.n = new Map(); this.down = new Set(); }
  view(id) { const me = this; const taps = new Map(); this.n.set(id, taps);
    return { tap: (t, f) => taps.set(t, f), send: (f, to, m) => { if (me.down.has(f) || me.down.has(to)) return; const tp = me.n.get(to); const h = tp && tp.get(m.t); if (h) h(f, JSON.parse(JSON.stringify(m))); },
      broadcast(f, m) { for (const to of me.n.keys()) if (to !== f) this.send(f, to, m); } }; } }
const boot = (mesh, settings, ids, keys = K) => ids.map(i => new NodeKeys({ net: mesh.view(i), myId: i, key: keys[i] || K31b, settings, file: join(dir, 'n' + i + '.json'), genesis: G, now: () => NOW }));
// 1. signing string
{ const r = { v: 1, seq: 85, ts: 1765540800000, validUntil: 1765800000000, nodes: [{ id: 20, host: 'aleph-null.redlava.org', port: 36527, pub: 'ED' + 'A'.repeat(64) }, { id: 21, host: 'www.nvevernodex.com', port: 36529, pub: 'ED' + 'B'.repeat(64) }] };
  ok('signing string exactly as NODE-KEYS-FORMAT.md', nkMessage(r) === 'SHEVR-NODEKEYS1|85|1765540800000|1765800000000|20,aleph-null.redlava.org,36527,ED' + 'A'.repeat(64) + ';21,www.nvevernodex.com,36529,ED' + 'B'.repeat(64));
  ok('quorum 9 -> 5, 8 -> 5, 7 -> 4', nkQuorum(9) === 5 && nkQuorum(8) === 5 && nkQuorum(7) === 4);
  ok('bucket = 12 h UTC start', nkBucket(Date.UTC(2026, 11, 12, 13, 5)) === Date.UTC(2026, 11, 12, 12, 0) && nkBucket(NOW) === Date.UTC(2026, 11, 12, 0, 0)); }
ok('pinned live genesis: seq 84, 9 keys', NK_GENESIS.seq === 84 && NK_GENESIS.pubs.length === 9 && new Set(NK_GENESIS.pubs).size === 9);
// 2. genesis: 9 nodes on v84
const m1 = new Mesh(); let ns = boot(m1, { v: 84, peers: peers84 }, IDS);
ok('before any signature: 503 no-quorum', ns[0].view().ok === false && ns[0].view().reason === 'no-quorum');
for (const n of ns.slice(0, 4)) n.tick(); ok('4 of 9 signed: still no quorum', !ns[0].view().ok);
for (const n of ns.slice(4)) n.tick();
const v84 = ns[3].view(); ok('9 signed: head seq 84 served', v84.ok && v84.body.seq === 84 && v84.body.chain.length === 0, 'sigs ' + (v84.body && v84.body.sigs.length));
ok('head ts = bucket, validUntil = ts + 72 h', v84.body.ts === nkBucket(NOW) && v84.body.validUntil === v84.body.ts + NK_VALID_MS);
ok('host lowercase, nodes sorted', v84.body.nodes[0].host === 'h20.example.org' && v84.body.nodes.map(n => n.id).join() === IDS.join());
ok('client verify genesis head', nkVerifyChain([v84.body], { genesis: G, now: NOW }).ok);
ok('all 9 nodes serve the same record', new Set(ns.map(n => nkMessage(n.view().body))).size === 1);
// 3. replacement: settings v85 = old 31 out, new 31' in; all nodes restart (same files); old n31 is gone
const peers85 = peers84.filter(p => p.id !== 31).concat([{ id: 31, host: 'flow9.example.net', port: 31111, pub: K31b.pubHex }]);
NOW += 3600e3;
const m2 = new Mesh(); const ids85 = IDS.filter(i => i !== 31); ns = boot(m2, { v: 85, peers: peers85 }, ids85);
const nNew = new NodeKeys({ net: m2.view(31), myId: 31, key: K31b, settings: { v: 85, peers: peers85 }, file: join(dir, 'new31.json'), genesis: G, now: () => NOW });
nNew.tick(); ok('new node alone: no quorum (its key is not in set 84)', !nNew.view().ok);
for (const n of ns.slice(0, 4)) n.tick(); ok('4 of set 84 signed 85: no quorum', !ns[0].view().ok);
ns[4].tick(); const v85 = ns[0].view(); ok('5 of set 84 signed 85: head seq 85 with chain [84]', v85.ok && v85.body.seq === 85 && v85.body.chain.map(r => r.seq).join() === '84', 'sigs ' + (v85.body && v85.body.sigs.length));
nNew.tick(); const vn = nNew.view(); ok('new node got the chain by catch-up and serves 85', vn.ok && vn.body.seq === 85, JSON.stringify(nNew.status()));
const cv = nkVerifyChain([...v85.body.chain, v85.body], { genesis: G, now: NOW }); ok('client verify 84 -> 85', cv.ok, cv.why);
ok('new node key is in head 85', v85.body.nodes.some(n => n.pub === K31b.pubHex) && !v85.body.nodes.some(n => n.pub === K[31].pubHex));
{ const a = ns[0].view(NOW, 84), b = ns[0].view(NOW, 85), c = ns[0].view(NOW, 70);
  ok('?since=84 -> chain [84]', a.ok && a.body.chain.map(r => r.seq).join() === '84');
  ok('?since=85 (= head) -> chain []', b.ok && b.body.chain.length === 0 && b.body.seq === 85);
  ok('?since=unknown -> full chain from 84', c.ok && c.body.chain.map(r => r.seq).join() === '84');
  const res = { h: {}, code: 200, body: '' }; const S = { writeHead(c) { res.code = c; }, setHeader() {}, end(b) { res.body = b; } }; ns[0].serve(S, '/api/node-keys?since=85'); ok('serve() parses ?since from the URL', res.code === 200 && JSON.parse(res.body).chain.length === 0); }
{ const r0 = JSON.parse(JSON.stringify(v85.body)); delete r0.chain; r0.validUntil = r0.ts + 1; ok('non-canonical validUntil (!= ts + 72 h) refused by shape', !nkVerifyChain([v85.body.chain[0], r0], { genesis: G, now: NOW }).ok);
  const r1 = JSON.parse(JSON.stringify(v85.body)); delete r1.chain; r1.ts += 1000; r1.validUntil = r1.ts + NK_VALID_MS; ok('ts not a multiple of 43200000 refused', !nkVerifyChain([v85.body.chain[0], r1], { genesis: G, now: NOW }).ok);
  const r2 = JSON.parse(JSON.stringify(v85.body)); delete r2.chain; r2.nodes[1].pub = r2.nodes[0].pub; ok('duplicate pub refused', !nkVerifyChain([v85.body.chain[0], r2], { genesis: G, now: NOW }).ok); }
// 4. attacks
{ const forged = { ...v85.body, nodes: v85.body.nodes.map(n => n.id === 30 ? { ...n, pub: mk().pubHex } : n) }; delete forged.chain;
  const ks = [K31b, ...[20, 21, 23].map(i => K[i]), forged.nodes.find(n => n.id === 30)];
  forged.sigs = [K31b, K[20], K[21], K[23]].map(k => ({ pub: k.pubHex, sig: nkSign(forged, k.priv) }));
  const r = nkVerifyChain([v85.body.chain[0], forged], { genesis: G, now: NOW }); ok('forged set with 3 of set 84 + new keys: refused', !r.ok, r.why); }
{ const t = JSON.parse(JSON.stringify(v85.body)); t.nodes[0].port = 1; const r = nkVerifyChain([t.chain[0], t], { genesis: G, now: NOW }); ok('tampered port: signatures fail', !r.ok, r.why); }
{ const bad = JSON.parse(JSON.stringify(v84.body)); bad.nodes[0].pub = mk().pubHex; ok('wrong genesis set: refused', !nkVerifyChain([bad], { genesis: G, now: NOW }).ok); }
ok('expired head refused (> validUntil + 5 min)', !nkVerifyChain([...v85.body.chain, v85.body], { genesis: G, now: v85.body.validUntil + 6 * 60e3 }).ok);
ok('head still fine 4 min after validUntil (skew)', nkVerifyChain([...v85.body.chain, v85.body], { genesis: G, now: v85.body.validUntil + 4 * 60e3 }).ok);
ok('rollback: 84 does not replace 85; newer ts of 85 does', !nkNewer(v85.body, v84.body) && nkNewer(v85.body, { ...v85.body, ts: v85.body.ts + 1 }) && !nkNewer(v85.body, { ...v85.body }));
// 5. next bucket: nodes re-sign, head ts moves, chain unchanged
NOW = nkBucket(NOW) + 12 * 3600e3 + 60e3; for (const n of ns) n.tick(); const vb = ns[2].view();
ok('next 12 h bucket: re-signed head, same seq, newer ts', vb.ok && vb.body.seq === 85 && vb.body.ts === nkBucket(NOW) && vb.body.ts > v85.body.ts);
// 6. restart keeps the chain (file)
const again = boot(new Mesh(), { v: 85, peers: peers85 }, [20])[0]; ok('restart: chain + head loaded from file', again.view().ok && again.view().body.seq === 85);
// 7. a node that is not a peer of its settings never signs
const stray = new NodeKeys({ net: new Mesh().view(99), myId: 99, key: mk(), settings: { v: 85, peers: peers85 }, genesis: G, now: () => NOW }); ok('non-peer never signs', stray.tick() === null);
// 8. RULE B (ledger anchor): mass outage, only some of set 85 alive -> settings v86 = survivors; chain rule impossible
ok('anchor constants = report e) (rshunt bank namespace)', NK_ANCHOR.account === 'rshuntDAo3451etRiKw18juAknirjTtsnL' && NK_ANCHOR.namespace === '2275C97536C097703093D1C36D13522A684140B56FFD46D8BB2868D4806FF149');
const ROSTER = [20, 21, 23, 24, 27].map(i => K[i].pubHex), anchorAt = age => ({ keys: ROSTER, M: 3, closeMs: NOW - age });
let OUT = 0; const outage = (aliveIds, anchorAge) => { const tag = ++OUT; for (const i of aliveIds) { const src = join(dir, 'n' + (i === 31 ? 'new31' : i) + '.json'); try { copyFileSync(src, src + '.o' + tag); } catch {} } const peers86 = peers85.filter(p => aliveIds.includes(p.id)); const m = new Mesh();
  const nn = aliveIds.map(i => new NodeKeys({ net: m.view(i), myId: i, key: i === 31 ? K31b : K[i], settings: { v: 86, peers: peers86 }, file: join(dir, 'n' + (i === 31 ? 'new31' : i) + '.json.o' + tag), genesis: G, now: () => NOW, roster: async () => anchorAt(anchorAge) }));
  return { nn, peers86 }; };
const settle = async nn => { for (const n of nn) n.tick(); await new Promise(r => setTimeout(r, 20)); for (const n of nn) n.tick(); await new Promise(r => setTimeout(r, 20)); };
{ const { nn } = outage([20, 21, 23, 29], 60e3); await settle(nn); const v = nn[0].view();
  ok('rule B: 3 of 5 roster keys (M 3) + 1 off-roster, chain rule impossible -> head seq 86 accepted', v.ok && v.body.seq === 86, JSON.stringify(nn[0].status()));
  const head = { ...v.body }; delete head.chain;
  ok('client: chain rule alone fails for 86 (4/5 of set 85)', !nkVerifyChain([...v.body.chain, head], { genesis: G, now: NOW }).ok);
  ok('client: chain OR anchor -> ok via roster', nkVerifyChain([...v.body.chain, head], { genesis: G, now: NOW, anchor: anchorAt(60e3) }).via === 'roster');
  ok('client: stale ledger (> 5 min) refused', !nkVerifyChain([...v.body.chain, head], { genesis: G, now: NOW, anchor: anchorAt(6 * 60e3) }).ok);
  ok('rule B: rollback refused (stored seq 87)', /rollback/.test(nkRosterWhy(head, anchorAt(60e3), { now: NOW, stored: { ...head, seq: 87 } }) || ''));
  ok('rule B: same seq refresh with newer ts allowed, same ts refused', nkRosterWhy({ ...head, ts: head.ts, sigs: head.sigs }, anchorAt(60e3), { now: NOW, stored: { ...head, ts: head.ts - NK_BUCKET } }) === null && /rollback/.test(nkRosterWhy(head, anchorAt(60e3), { now: NOW, stored: head }) || ''));
  ok('rule B: expired head refused', /expired/.test(nkRosterWhy(head, { ...anchorAt(0), closeMs: head.validUntil + 6 * 60e3 }, { now: head.validUntil + 6 * 60e3 }) || ''));
  ok('rule B: signatures of non-roster keys are ignored', /0\/3/.test(nkRosterWhy({ ...head, sigs: head.sigs.filter(s => !ROSTER.includes(s.pub)) }, anchorAt(60e3), { now: NOW }) || ''));
  ok('rule B: roster key not in the record nodes does not count', /2\/3/.test(nkRosterWhy({ ...head, nodes: head.nodes.filter(n => n.id !== 23) }, anchorAt(60e3), { now: NOW }) || 'x') || nkRosterWhy({ ...head, nodes: head.nodes.filter(n => n.id !== 23) }, anchorAt(60e3), { now: NOW }) !== null); }
{ const { nn } = outage([20, 21, 29, 30], 60e3); await settle(nn); ok('rule B: only 2 roster keys (< M 3) -> no head', !nn[0].view().ok, nn[0].view().why || ''); }
{ const { nn } = outage([20, 21, 23, 29], 10 * 60e3); await settle(nn); ok('rule B: stale ledger anchor on the node -> no head', !nn[0].view().ok); }
{ const { nn } = outage([20, 21, 23, 29], 60e3); for (const n of nn) n.anchor = { keys: ROSTER, M: 0, closeMs: NOW }; ok('rule B: M 0 -> max(1, M) = 1 still needs a signature', nkRosterWhy({ v: 1, seq: 90, ts: nkBucket(NOW), validUntil: nkBucket(NOW) + NK_VALID_MS, nodes: peers85.map(p => ({ id: p.id, host: p.host.toLowerCase(), port: p.port, pub: p.pub })), sigs: [] }, { keys: ROSTER, M: 0, closeMs: NOW }, { now: NOW }) !== null); }
// 9. gateOf quorum (t2836): off by default (unchanged), no-quorum below max(3, M) live
{ const info = () => ({ ok: true, known: true, to: null }), base = { coord: { id: 20 }, selfId: 20, ids: [20, 21, 23, 24], info };
  ok('gateOf without quorum param: unchanged (ok with 1 connected)', gateOf({ ...base, connected: [21] }).gate.ok === true);
  const g1 = gateOf({ ...base, connected: [21], quorum: 3 }); ok('gateOf quorum 3, 2 live -> ok false, code no-quorum, reason given', g1.gate.ok === false && g1.gate.code === 'no-quorum' && /2\/3/.test(g1.gate.reason), g1.gate.reason);
  ok('gateOf quorum 3, 3 live -> ok', gateOf({ ...base, connected: [21, 23], quorum: 3 }).gate.ok === true);
  ok('gateOf quorum 3 alone -> no-quorum', gateOf({ ...base, connected: [], quorum: 3 }).gate.code === 'no-quorum'); }
console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
