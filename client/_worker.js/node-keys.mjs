// t2802 v5: the cluster's node keys. ONE module: the seed (genesis, settings v84) and the quorum-chain check of a signed GET /api/node-keys record
//   (NODE-KEYS-FORMAT.md, t2836). The Pages worker (_worker.js/node-keys.mjs, a byte copy) is the verifier that matters; the browser verifies the same way
//   before it caches or sends a record. Pure: Ed25519 comes from WebCrypto (subtle is injectable).
// The seed is the ONLY place the 9 node public keys are written. It is the root of trust and the fallback when no valid record is presented.
export const SEED = Object.freeze({ seq: 84, ts: null, nodes: Object.freeze([
  { id: 20, pub: "ED686FBF486C7D2F7FC52A8782A15E1C5D60E5EA75106DC9C5BF4DDD9F838BDBE2" },
  { id: 21, pub: "ED2527E2BDFD1960304277E5EDF04383D2BE939EB479CC953CD462C333373A551A" },
  { id: 23, pub: "EDEE61F45EB09191EA1301905E71DDCD93544AF75FF68A0515F9F2905E5B1EF7B5" },
  { id: 24, pub: "EDC80B7340005594FBF719F6A79F7135E29AFD225D11F4D89CA9C4F785C55B2B37" },
  { id: 27, pub: "ED579C8CDB4A5E62F06348BE5EC6136764C5B42819F4138D2EAAB3DB68412A1D66" },
  { id: 28, pub: "EDF2FB7B190D927E3FABB5FE5900A66079AFA0A46EBF3A99460E4790283B9828A0" },
  { id: 29, pub: "ED6686DCEFDA292B97A57592635AF9B93842E8CAE6B57BE84182B1C03F0E6053C8" },
  { id: 30, pub: "EDD6784A94D177E9DC84BADB63BE145C55AC7CF81977553F768E6E529BEEB3DDA3" },
  { id: 31, pub: "ED76408545E1936ECD8245EE17DFA136AE3EE965D2D1644C63661FB6EF10FF9837" },
].map(Object.freeze)) });
// Rule B (ledger anchor, zq): a record that FAILS the quorum chain may still be accepted when >= max(1, M) of the rshunt hook's roster keys signed it.
//   The roster = hook state 'K''k'0..4 (node keys) + 'K''M' (threshold) of ANCHOR_ACCOUNT, read from a public Xahau JSON-RPC (reads only). Only the worker
//   reads it (makeAnchor), and only when a link actually needs B. LIMIT: the hook state is current-state only, so a link is judged against TODAY's roster;
//   an old B-only link can fail once the roster changes - the result is then the seed fallback, never a hard error.
export const XAHAU_RPCS = Object.freeze(['https://xahau.network', 'https://xahau.org']);
export const ANCHOR_ACCOUNT = 'rshuntDAo3451etRiKw18juAknirjTtsnL', ANCHOR_NAMESPACE = '2275C97536C097703093D1C36D13522A684140B56FFD46D8BB2868D4806FF149';
export const ANCHOR_SLOTS = 5, ANCHOR_FRESH_MS = 5 * 60e3, ANCHOR_MEMO_MS = 60e3, ANCHOR_TIMEOUT_MS = 3000, RIPPLE_EPOCH_S = 946684800;
export const anchorKey = i => '4B6B' + '00'.repeat(29) + i.toString(16).padStart(2, '0').toUpperCase();   // 'K''k' + i, 32 bytes
export const ANCHOR_KEY_M = '4B4D' + '00'.repeat(30);                                                    // 'K''M'
export const BUCKET_MS = 43200000, MAX_VALID_MS = 72 * 3600000;
export const SKEW_MS = 5 * 60e3, MAX_CHAIN = 64, MAX_NODES = 64;
const PUB_RE = /^ED[0-9A-F]{64}$/, SIG_RE = /^[0-9a-fA-F]{128}$/, HOST_RE = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;
const isInt = v => Number.isSafeInteger(v);
const hex = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
const same = (a, b) => a.length === b.length && a.every(x => b.some(y => y.pub === x.pub));
// The exact string the nodes sign. Strict: a record that is not already canonical (ascending id, lowercase host, uppercase pub) is rejected, never repaired.
export function canonical(r) {
  if (!r || r.v !== 1 || !isInt(r.seq) || r.seq < 1 || !isInt(r.ts) || r.ts < 0 || !isInt(r.validUntil) || r.validUntil <= r.ts) throw new Error('bad-record');
  if (r.ts % BUCKET_MS !== 0 || r.validUntil - r.ts > MAX_VALID_MS) throw new Error('bad-record');   // Кластер: ts on the 12 h grid, validUntil - ts <= 72 h
  if (!Array.isArray(r.nodes) || !r.nodes.length || r.nodes.length > MAX_NODES) throw new Error('bad-record');
  let last = -1; const seen = new Set();
  for (const n of r.nodes) {
    if (!n || typeof n !== 'object' || !isInt(n.id) || n.id <= last || typeof n.host !== 'string' || !HOST_RE.test(n.host) || !isInt(n.port) || n.port < 1 || n.port > 65535 || typeof n.pub !== 'string' || !PUB_RE.test(n.pub) || seen.has(n.pub)) throw new Error('bad-record');
    last = n.id; seen.add(n.pub);
  }
  if (!Array.isArray(r.sigs) || r.sigs.length > MAX_NODES * 2) throw new Error('bad-record');
  return 'SHEVR-NODEKEYS1|' + r.seq + '|' + r.ts + '|' + r.validUntil + '|' + r.nodes.map(n => n.id + ',' + n.host + ',' + n.port + ',' + n.pub).join(';');
}
async function sigOk(subtle, pub, sig, msg) {
  try { return await subtle.verify({ name: 'Ed25519' }, await subtle.importKey('raw', hex(pub.slice(2)), { name: 'Ed25519' }, false, ['verify']), hex(sig), new TextEncoder().encode(msg)); } catch { return false; }
}
// distinct pubs of r.sigs that are in prev.nodes and sign canonical(r) validly
async function quorum(subtle, r, prev) {
  const msg = canonical(r), ok = new Set();
  for (const s of r.sigs) {
    if (!s || typeof s.pub !== 'string' || typeof s.sig !== 'string' || !SIG_RE.test(s.sig) || ok.has(s.pub) || !prev.nodes.some(n => n.pub === s.pub)) continue;
    if (await sigOk(subtle, s.pub, s.sig, msg)) ok.add(s.pub);
  }
  return { have: ok.size, need: Math.floor(prev.nodes.length / 2) + 1 };
}
// rule B for one record: anchor() -> {ok:true, R:[pub...], M} | {ok:false, why}. Applies only with R non-empty, M present and M <= |R|.
//   good = DISTINCT pubs in r.sigs that are in R, are listed in r.nodes, and sign canonical(r) validly; accept when good >= max(1, M).
async function anchorAccepts(subtle, r, anchor) {
  const a = await anchor();
  if (!a || !a.ok) return { ok: false, why: a && a.why || 'anchor-unavailable' };
  if (!a.R.length || !Number.isInteger(a.M) || a.M > a.R.length) return { ok: false, why: 'anchor-not-applicable' };
  const msg = canonical(r), seen = new Set();
  for (const s of r.sigs) {
    if (!s || typeof s.pub !== 'string' || typeof s.sig !== 'string' || !SIG_RE.test(s.sig) || seen.has(s.pub) || !a.R.includes(s.pub) || !r.nodes.some(n => n.pub === s.pub)) continue;
    if (await sigOk(subtle, s.pub, s.sig, msg)) seen.add(s.pub);
  }
  return seen.size >= Math.max(1, a.M) ? { ok: true } : { ok: false, why: 'anchor-short' };
}
// The roster reader (worker only). fetchImpl = fetch. One check = 1 'ledger' + 6 'ledger_entry' (5 slots + M) on ONE endpoint; a dead endpoint costs one failed
//   'ledger' probe, then the next endpoint is used (worst case 8 calls). The validated ledger's close_time must be <= 5 min old when used; the roster is memoised
//   <= 60 s (freshness is re-checked on every use). Any failure -> {ok:false, why} (the record then counts as invalid -> seed).
export function makeAnchor({ fetchImpl = (...a) => globalThis.fetch(...a), now = () => Date.now(), rpcs = XAHAU_RPCS } = {}) {
  let memo = null;
  const rpc = async (url, method, params) => {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ANCHOR_TIMEOUT_MS);
    try {
      const r = await fetchImpl(url, { method: 'POST', signal: ac.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }) });
      if (!r.ok) throw new Error('http-' + r.status);
      const j = await r.json(); return j && j.result ? j.result : j;
    } finally { clearTimeout(t); }
  };
  const entry = async (url, key) => {
    const x = await rpc(url, 'ledger_entry', { hook_state: { account: ANCHOR_ACCOUNT, key, namespace_id: ANCHOR_NAMESPACE }, ledger_index: 'validated' });
    if (x.error === 'entryNotFound') return null;                        // an empty / missing slot
    if (x.status !== 'success' || !x.node) throw new Error('rpc-' + String(x.error || x.status));
    return typeof x.node.HookStateData === 'string' ? x.node.HookStateData.toUpperCase() : null;
  };
  const read = async () => {
    let lastErr = 'anchor-unavailable';
    for (const url of rpcs) {
      try {
        const L = await rpc(url, 'ledger', { ledger_index: 'validated' });
        const ct = L && L.ledger && Number(L.ledger.close_time);
        if (L.status !== 'success' || !L.validated || !Number.isFinite(ct)) throw new Error('bad-ledger');
        const slots = await Promise.all([...Array(ANCHOR_SLOTS).keys()].map(i => entry(url, anchorKey(i))).concat(entry(url, ANCHOR_KEY_M)));
        const R = [...new Set(slots.slice(0, ANCHOR_SLOTS).filter(d => d && /^ED[0-9A-F]{64}$/.test(d)))];
        const m = slots[ANCHOR_SLOTS];
        return { ok: true, R, M: m && /^[0-9A-F]{2}$/.test(m) ? parseInt(m, 16) : null, closeMs: (ct + RIPPLE_EPOCH_S) * 1000, at: now() };
      } catch (e) { lastErr = 'anchor-rpc-error'; }
    }
    return { ok: false, why: lastErr };
  };
  return async () => {
    if (!memo || now() - memo.at > ANCHOR_MEMO_MS) memo = await read();
    if (!memo.ok) { const w = memo; memo = null; return w; }              // a failure is never memoised
    if (now() - memo.closeMs > ANCHOR_FRESH_MS) { memo = null; return { ok: false, why: 'anchor-stale-ledger' }; }   // nor a stale ledger
    return memo;
  };
}
// rec = a /api/node-keys body ({...head, chain:[older records, oldest first]}). floor = {seq, ts} already accepted (browser) or null.
// -> {ok:true, seq, ts, validUntil, nodes:[{id,pub,...}], head} | {ok:false, why}. Any failure means: use SEED.
export async function verifyRecord(rec, { now = Date.now(), subtle = globalThis.crypto && globalThis.crypto.subtle, floor = null, anchor = null } = {}) {
  try {
    if (!subtle) return { ok: false, why: 'no-webcrypto' };
    if (!rec || typeof rec !== 'object') return { ok: false, why: 'bad-record' };
    const chain = rec.chain === undefined ? [] : rec.chain;
    if (!Array.isArray(chain) || chain.length > MAX_CHAIN) return { ok: false, why: 'bad-chain' };
    const { chain: _c, ...head } = rec, list = [...chain, head];
    let prev = SEED;
    for (let i = 0; i < list.length; i++) {
      const r = list[i], last = i === list.length - 1;
      canonical(r);
      if (i === 0 && !last && r.seq === SEED.seq && same(r.nodes, SEED.nodes)) continue;   // the genesis as the nodes serve it: equal key set, nothing to sign
      const sameSeq = r.seq === prev.seq;
      if (!(r.seq > prev.seq || (sameSeq && last && same(r.nodes, prev.nodes)))) return { ok: false, why: i === 0 ? 'bad-genesis' : 'chain-order' };   // a later refresh of the same keys is allowed only as the head
      if (prev.ts !== null && !(sameSeq ? r.ts > prev.ts : r.ts >= prev.ts)) return { ok: false, why: 'chain-order' };
      const q = await quorum(subtle, r, prev);
      if (q.have < q.need) {   // the chain rule failed: rule B (ledger anchor) is the only other way in, and only where an anchor reader was given (the worker)
        const b = anchor ? await anchorAccepts(subtle, r, anchor) : { ok: false, why: 'no-anchor' };
        if (!b.ok) return { ok: false, why: 'no-quorum', anchorWhy: b.why };
      }
      prev = r;
    }
    if (now > prev.validUntil + SKEW_MS) return { ok: false, why: 'expired' };
    if (prev.ts > now + SKEW_MS) return { ok: false, why: 'from-the-future' };
    if (floor && (prev.seq < floor.seq || (prev.seq === floor.seq && prev.ts < floor.ts))) return { ok: false, why: 'rollback' };
    return { ok: true, seq: prev.seq, ts: prev.ts, validUntil: prev.validUntil, nodes: prev.nodes, head: head };
  } catch (e) { return { ok: false, why: e && e.message === 'bad-record' ? 'bad-record' : 'error' }; }
}
// the keys a proof may be signed by: the verified record's nodes, else the seed
export const keysOf = v => (v && v.ok ? v.nodes : SEED.nodes);
// does this key set differ from the seed's? (a record that adds nothing need not travel)
export const beyondSeed = v => !!(v && v.ok && v.head && !same(v.nodes, SEED.nodes));
