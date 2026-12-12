// t2836 node keys (captain 08:16 12.12 via Lexx «Да, делай автоматические ключи узлов"). Format + client rules: t2836-tls/NODE-KEYS-FORMAT.md.
// Every node signs the record of the settings it RUNS (seq = settings v, nodes = settings peers) for the current 12 h UTC bucket, gossips the
// signatures on the mesh ('_nk'), keeps the quorum-signed records per seq (SHEVR_KEY_DIR/node-keys.json) and serves GET /api/node-keys.
// Trust = quorum chain from the pinned genesis (seq 84 = the 9 keys the client already holds): record seq N needs >= floor(n/2)+1 signatures of
// the nodes of the previous record. No tx, no SetHook, no settings change, no game input (hash-neutral). Never logs keys or secrets.
import { sign as edSign, verify as edVerify, createPublicKey } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
export const NK_BUCKET_MS = 12 * 3600e3, NK_VALID_MS = 72 * 3600e3, NK_SKEW_MS = 5 * 60e3, NK_LEDGER_MAX_AGE_MS = 5 * 60e3;
// rule B anchor (Lexx 08:33): roster keys 'K''k'0..4 + 'K''M' in this hook-state namespace of the pool account (read-only)
export const NK_ANCHOR = Object.freeze({ account: 'rshuntDAo3451etRiKw18juAknirjTtsnL', namespace: '2275C97536C097703093D1C36D13522A684140B56FFD46D8BB2868D4806FF149' });
export const NK_GENESIS = Object.freeze({ seq: 84, pubs: Object.freeze([
  'ED686FBF486C7D2F7FC52A8782A15E1C5D60E5EA75106DC9C5BF4DDD9F838BDBE2', 'ED2527E2BDFD1960304277E5EDF04383D2BE939EB479CC953CD462C333373A551A',
  'EDEE61F45EB09191EA1301905E71DDCD93544AF75FF68A0515F9F2905E5B1EF7B5', 'EDC80B7340005594FBF719F6A79F7135E29AFD225D11F4D89CA9C4F785C55B2B37',
  'ED579C8CDB4A5E62F06348BE5EC6136764C5B42819F4138D2EAAB3DB68412A1D66', 'EDF2FB7B190D927E3FABB5FE5900A66079AFA0A46EBF3A99460E4790283B9828A0',
  'ED6686DCEFDA292B97A57592635AF9B93842E8CAE6B57BE84182B1C03F0E6053C8', 'EDD6784A94D177E9DC84BADB63BE145C55AC7CF81977553F768E6E529BEEB3DDA3',
  'ED76408545E1936ECD8245EE17DFA136AE3EE965D2D1644C63661FB6EF10FF9837']) });
const PUB_RE = /^ED[0-9A-F]{64}$/, SIG_RE = /^[0-9a-f]{128}$/i;
export const nkBucket = now => Math.floor(now / NK_BUCKET_MS) * NK_BUCKET_MS;
export const nkQuorum = n => Math.floor(n / 2) + 1;
export const nkNodes = peers => (peers || []).map(p => ({ id: Number(p.id), host: String(p.host || '').toLowerCase(), port: Number(p.port), pub: String(p.pub || '').toUpperCase() })).sort((a, b) => a.id - b.id);
export const nkMessage = r => 'SHEVR-NODEKEYS1|' + r.seq + '|' + r.ts + '|' + r.validUntil + '|' + r.nodes.map(n => n.id + ',' + n.host + ',' + n.port + ',' + n.pub).join(';');
export const nkBody = r => ({ v: 1, seq: r.seq, ts: r.ts, validUntil: r.validUntil, nodes: r.nodes.map(n => ({ id: n.id, host: n.host, port: n.port, pub: n.pub })) });
const spki = hex => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(String(hex).slice(2), 'hex')]), format: 'der', type: 'spki' });
export function nkSign(r, priv) { return edSign(null, Buffer.from(nkMessage(r), 'utf8'), priv).toString('hex'); }
export function nkSigOk(r, pub, sig) { try { return PUB_RE.test(pub) && SIG_RE.test(sig) && edVerify(null, Buffer.from(nkMessage(r), 'utf8'), spki(pub), Buffer.from(sig, 'hex')); } catch { return false; } }
export function nkShapeWhy(r) {
  if (!r || typeof r !== 'object') return 'not an object';
  if (r.v !== 1) return 'v';
  if (!Number.isSafeInteger(r.seq) || r.seq < 0) return 'seq';
  if (!Number.isSafeInteger(r.ts) || r.ts % NK_BUCKET_MS !== 0 || r.validUntil !== r.ts + NK_VALID_MS) return 'ts/validUntil';   // ts = 12 h bucket start, validUntil = ts + 72 h
  if (!Array.isArray(r.nodes) || r.nodes.length < 1 || r.nodes.length > 16) return 'nodes';
  for (let i = 0; i < r.nodes.length; i++) { const n = r.nodes[i];
    if (!n || !Number.isSafeInteger(n.id) || (i && n.id <= r.nodes[i - 1].id)) return 'nodes order/id';
    if (typeof n.host !== 'string' || !/^[a-z0-9.-]{1,253}$/.test(n.host)) return 'host';
    if (!Number.isSafeInteger(n.port) || n.port < 1 || n.port > 65535) return 'port';
    if (!PUB_RE.test(n.pub)) return 'pub'; }
  if (new Set(r.nodes.map(n => n.pub)).size !== r.nodes.length) return 'duplicate pub';
  if (r.sigs !== undefined && !Array.isArray(r.sigs)) return 'sigs';
  return null;
}
// distinct valid signers of r whose pub is in allowed
export function nkGood(r, allowed) { const ok = new Set((allowed || []).map(x => String(x).toUpperCase())), seen = new Set();
  for (const s of (r.sigs || [])) { const p = String((s && s.pub) || '').toUpperCase(); if (seen.has(p) || !ok.has(p)) continue; if (nkSigOk(r, p, String(s.sig || ''))) seen.add(p); }
  return seen; }
const samePubs = (nodes, pubs) => { const a = nodes.map(n => n.pub).sort().join(), b = [...pubs].map(x => String(x).toUpperCase()).sort().join(); return a === b; };
// THE quorum rule (one place, used by the chain check and by the node itself): may record r follow record prev?
//   now: >= floor(n/2)+1 distinct valid signatures of prev's nodes. An extra recovery rule for a mass outage (1-4 of 9 survivors) goes HERE only.
export function nkLinkWhy(prev, r) {
  if (!(r.seq > prev.seq)) return 'seq not increasing at ' + r.seq;
  const k = nkQuorum(prev.nodes.length), g = nkGood(r, prev.nodes.map(n => n.pub)).size;
  return g >= k ? null : 'seq ' + r.seq + ': ' + g + '/' + k + ' signatures of seq ' + prev.seq;
}
// RULE B (ledger anchor, Lexx 08:33 within the captain's 08:16 order; no tx, no SetHook): a record is also accepted if >= max(1, M) DISTINCT current
//   roster keys (hook state 'K''k'0..4 / 'K''M' of NK_ANCHOR, read from a validated ledger whose close_time is <= 5 min old) signed the same
//   SHEVR-NODEKEYS1 string AND are in the record's nodes. Canon, expiry and anti-rollback as for the chain. anchor = { keys:[pubHex], M, closeMs }.
//   stored = the newest record already accepted (anti-rollback: seq must grow; same seq only as a refresh = same nodes, newer ts).
const nodesStr = r => r.nodes.map(n => n.id + ',' + n.host + ',' + n.port + ',' + n.pub).join(';');
export function nkRosterWhy(r, anchor, { now = Date.now(), stored = null, genesisSeq = 84 } = {}) {
  const w = nkShapeWhy(r); if (w) return 'shape: ' + w;
  if (r.seq < genesisSeq) return 'seq below genesis';
  if (stored && (r.seq < stored.seq || (r.seq === stored.seq && !(r.ts > stored.ts && nodesStr(r) === nodesStr(stored))))) return 'rollback (stored seq ' + stored.seq + ')';
  if (now > r.validUntil + NK_SKEW_MS) return 'expired';
  if (!anchor || !Number.isFinite(anchor.closeMs)) return 'no ledger anchor';
  if (now - anchor.closeMs > NK_LEDGER_MAX_AGE_MS || anchor.closeMs - now > NK_SKEW_MS) return 'stale ledger (close_time ' + Math.round((now - anchor.closeMs) / 1000) + ' s old)';
  const R = [...new Set((anchor.keys || []).map(x => String(x).toUpperCase()).filter(x => PUB_RE.test(x)))], M = Number(anchor.M);
  if (!R.length || !Number.isInteger(M) || M < 0 || M > R.length) return 'roster anchor not usable';
  const inNodes = new Set(r.nodes.map(n => n.pub)), need = Math.max(1, M), good = nkGood(r, R.filter(x => inNodes.has(x))).size;
  return good >= need ? null : 'roster anchor: ' + good + '/' + need + ' roster signatures';
}
// one place for "may this record be accepted": chain rule (link to prev) OR rule B (anchor)
export function nkAcceptWhy(prev, r, { anchor = null, now = Date.now(), stored = null, genesisSeq = 84 } = {}) {
  const a = prev ? nkLinkWhy(prev, r) : 'no previous record'; if (!a) return null;
  const b = nkRosterWhy(r, anchor, { now, stored, genesisSeq }); return b ? a + '; ' + b : null;
}
// What the client / worker does: recs = [genesis, ...chain, head] (oldest first). Genesis = pinned pub set; every later record needs a quorum of the previous one.
export function nkVerifyChain(recs, { genesis = NK_GENESIS, now = Date.now(), checkHead = true, anchor = null } = {}) {
  if (!Array.isArray(recs) || !recs.length) return { ok: false, why: 'empty' };
  if (anchor) { const c = nkVerifyChain(recs, { genesis, now, checkHead }); if (c.ok) return c; const h = recs[recs.length - 1], b = nkRosterWhy(h, anchor, { now, genesisSeq: genesis.seq }); return b ? { ok: false, why: c.why + '; ' + b } : { ok: true, head: h, via: 'roster' }; }
  for (const r of recs) { const w = nkShapeWhy(r); if (w) return { ok: false, why: 'shape: ' + w + ' (seq ' + (r && r.seq) + ')' }; }
  const g = recs[0]; if (g.seq !== genesis.seq || !samePubs(g.nodes, genesis.pubs)) return { ok: false, why: 'genesis mismatch' };
  for (let i = 1; i < recs.length; i++) { const w = nkLinkWhy(recs[i - 1], recs[i]); if (w) return { ok: false, why: w }; }
  const head = recs[recs.length - 1];
  if (checkHead && now > head.validUntil + NK_SKEW_MS) return { ok: false, why: 'head expired' };
  return { ok: true, head };
}
// anti-rollback (client side): true if b may replace a (higher seq, or same seq and newer ts)
export const nkNewer = (a, b) => !a || b.seq > a.seq || (b.seq === a.seq && b.ts > a.ts);
export class NodeKeys {
  // o: { net (tap/send/broadcast), myId, key {priv, pubHex}, settings {v, peers}, file, genesis, now, log, everyMs }
  constructor(o) {
    Object.assign(this, { genesis: NK_GENESIS, now: () => Date.now(), log: () => {}, everyMs: 60_000, file: null, roster: null }, o); this.anchor = null;   // roster: async () => { keys, M, closeMs } (rule B, read-only)
    this.pub = String(this.key.pubHex).toUpperCase(); this.seq = Number(this.settings && this.settings.v) || 0;
    this.chain = new Map(); this.cands = new Map(); this.stats = { signed: 0, gossip: 0, bad: 0, catchup: 0 };
    if (this.file && existsSync(this.file)) try { const j = JSON.parse(readFileSync(this.file, 'utf8')); for (const r of (j.chain || [])) if (!nkShapeWhy(r)) this.chain.set(r.seq, r); } catch {}
    if (this.net && typeof this.net.tap === 'function') {
      this.net.tap('_nk', (from, m) => { if (m && m.r && Array.isArray(m.sigs)) for (const s of m.sigs) this.add(m.r, s && s.pub, s && s.sig); });
      this.net.tap('_nk?', (from) => { const ch = [...this.chain.values()].sort((a, b) => a.seq - b.seq); if (ch.length) this.net.send(this.myId, from, { t: '_nk!', chain: ch }); });
      this.net.tap('_nk!', (from, m) => this.takeChain(m && m.chain)); }
  }
  save() { if (!this.file) return; try { const t = this.file + '.tmp'; writeFileSync(t, JSON.stringify({ chain: [...this.chain.values()].sort((a, b) => a.seq - b.seq) })); renameSync(t, this.file); } catch (e) { this.log('node-keys: file not written', e.message); } }
  mine(now = this.now()) { const ts = nkBucket(now); return { v: 1, seq: this.seq, ts, validUntil: ts + NK_VALID_MS, nodes: nkNodes(this.settings && this.settings.peers) }; }
  // the pubs allowed to sign seq: the nodes of the highest stored record below it (genesis: its own pinned set); null = unknown (catch-up needed)
  prevPubs(seq) { const p = this.prevRec(seq); return p ? p.nodes.map(n => n.pub) : null; }
  add(r0, pub, sig) {
    if (nkShapeWhy(r0)) { this.stats.bad++; return false; } const r = nkBody(r0); if (r.seq < this.genesis.seq || r.seq > this.seq) return false;   // only the chain up to what I run
    if (r.seq === this.genesis.seq && !samePubs(r.nodes, this.genesis.pubs)) { this.stats.bad++; return false; }
    pub = String(pub || '').toUpperCase(); sig = String(sig || ''); if (!nkSigOk(r, pub, sig)) { this.stats.bad++; return false; }
    const k = nkMessage(r); let c = this.cands.get(k); if (!c) { c = { r, sigs: new Map() }; this.cands.set(k, c); } if (c.sigs.has(pub)) return false; c.sigs.set(pub, sig);
    this.promote(c); this.prune(); return true; }
  prevRec(seq) { if (seq === this.genesis.seq) return { seq: seq - 1, nodes: this.genesis.pubs.map(pub => ({ pub })) };   // genesis: signed by its own pinned set
    let best = null; for (const r of this.chain.values()) if (r.seq < seq && (!best || r.seq > best.seq)) best = r; return best && best.seq >= this.genesis.seq ? best : null; }
  newest() { let b = null; for (const r of this.chain.values()) if (!b || r.seq > b.seq) b = r; return b; }
  promote(c) { const prev = this.prevRec(c.r.seq), full = { ...c.r, sigs: [...c.sigs].map(([pub, sig]) => ({ pub, sig })) };
    const st = this.newest(), stored = st && st.seq >= c.r.seq ? st : null;
    if (prev && !nkLinkWhy(prev, full)) { const good = nkGood(full, prev.nodes.map(n => n.pub)); full.sigs = full.sigs.filter(s => good.has(s.pub)); }
    else if (!nkRosterWhy(full, this.anchor, { now: this.now(), stored: stored && stored.seq === c.r.seq && stored.ts >= c.r.ts ? stored : (stored && stored.seq > c.r.seq ? stored : null), genesisSeq: this.genesis.seq })) {
      const R = new Set((this.anchor.keys || []).map(x => String(x).toUpperCase())); full.via = 'roster'; full.sigs = full.sigs.filter(s => nkSigOk(full, s.pub, s.sig) && (R.has(s.pub) || (prev && prev.nodes.some(n => n.pub === s.pub)))); }
    else return false;
    const good = new Set(full.sigs.map(s => s.pub));
    full.sigs = full.sigs.filter(s => good.has(s.pub)).sort((a, b) => a.pub < b.pub ? -1 : 1); delete full.via;
    const cur = this.chain.get(c.r.seq);
    if (!cur || c.r.ts > cur.ts || (c.r.ts === cur.ts && full.sigs.length > cur.sigs.length && nkMessage(cur) === nkMessage(full))) { this.chain.set(c.r.seq, full); this.save(); }
    return true; }
  prune() { const lo = nkBucket(this.now()) - NK_BUCKET_MS; for (const [k, c] of this.cands) if (c.r.ts < lo || c.r.seq < this.seq - 8) this.cands.delete(k); }
  takeChain(ch) { if (!Array.isArray(ch) || !ch.length) return; const recs = ch.filter(r => r && !nkShapeWhy(r)).map(r => ({ ...nkBody(r), sigs: r.sigs || [] })).sort((a, b) => a.seq - b.seq);
    const gi = recs.findIndex(r => r.seq === this.genesis.seq); if (gi < 0) return; const v = nkVerifyChain(recs.slice(gi), { genesis: this.genesis, checkHead: false });
    if (!v.ok) { this.stats.bad++; return; } let n = 0; for (const r of recs.slice(gi)) { if (r.seq > this.seq) break; const cur = this.chain.get(r.seq); if (!cur || r.ts > cur.ts) { this.chain.set(r.seq, r); n++; } }
    if (n) { this.stats.catchup += n; this.save(); this.log('node-keys: chain catch-up', n, 'record(s)'); } }
  async refreshAnchor() { if (!this.roster) return null; try { const a = await this.roster(); if (a && Array.isArray(a.keys) && Number.isFinite(a.closeMs)) { this.anchor = { keys: a.keys.map(x => String(x).toUpperCase()), M: Number(a.M), closeMs: a.closeMs }; this.stats.anchorAt = new Date(a.closeMs).toISOString(); } } catch (e) { this.stats.anchorErr = String(e.message || e).slice(0, 80); }
    for (const c of this.cands.values()) this.promote(c); return this.anchor; }
  tick() { const now = this.now(); if (this.seq < this.genesis.seq) return null; const r = this.mine(now);
    if (!r.nodes.some(n => n.pub === this.pub)) return null;   // not a peer of the settings I run: never sign
    if (this.roster) this.refreshAnchor().catch(() => {});   // rule B anchor (read-only ledger), re-checks pending records
    if (!this.prevPubs(r.seq) && this.net) { this.stats.catchup++; this.net.broadcast(this.myId, { t: '_nk?' }); }
    const sig = nkSign(r, this.key.priv); this.add(r, this.pub, sig); this.stats.signed++;
    const c = this.cands.get(nkMessage(r)); const sigs = c ? [...c.sigs].map(([pub, s]) => ({ pub, sig: s })) : [{ pub: this.pub, sig }];
    if (this.net) { this.net.broadcast(this.myId, { t: '_nk', r, sigs }); this.stats.gossip++; }
    return r; }
  start() { const t = () => { try { this.tick(); } catch (e) { this.log('node-keys tick error', e.message); } };
    this.timer = setInterval(t, this.everyMs); this.timer.unref?.(); this.first = setTimeout(t, Math.min(5_000, this.everyMs)); this.first.unref?.(); return this; }
  stop() { clearInterval(this.timer); clearTimeout(this.first); }
  // head = the stored quorum record of the seq I run (still valid); chain = stored records from genesis up to it
  view(now = this.now(), since = null) { const h = this.chain.get(this.seq); if (!h) return { ok: false, reason: this.seq < this.genesis.seq ? 'booting' : 'no-quorum' };
    if (now > h.validUntil) return { ok: false, reason: 'no-quorum' };
    const chain = [...this.chain.values()].filter(r => r.seq >= this.genesis.seq && r.seq < h.seq).sort((a, b) => a.seq - b.seq);
    const v = nkVerifyChain([...chain, h], { genesis: this.genesis, now, anchor: this.anchor }); if (!v.ok) return { ok: false, reason: 'no-quorum', why: v.why };
    // ?since=<seq>: chain from the stored record with that seq (oldest first, head not repeated); unknown seq -> full chain from genesis
    const si = Number.isSafeInteger(since) ? chain.findIndex(r => r.seq === since) : -1;
    return { ok: true, body: { ...h, chain: since === h.seq ? [] : si >= 0 ? chain.slice(si) : chain } }; }
  serve(s, url = '') { let since = null; { const m = /[?&]since=(\d{1,9})(?:&|$)/.exec(String(url || '')); if (m) since = Number(m[1]); } const v = this.view(this.now(), since); if (!v.ok) { s.writeHead(503); return s.end(JSON.stringify({ error: 'node-keys not ready', reason: v.reason })); } s.setHeader('cache-control', 'no-store'); return s.end(JSON.stringify(v.body)); }
  status() { const h = this.chain.get(this.seq); return { seq: this.seq, head: h ? { ts: h.ts, sigs: h.sigs.length } : null, chain: [...this.chain.keys()].sort((a, b) => a - b), ...this.stats }; }
}
