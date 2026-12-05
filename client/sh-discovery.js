// t2091 (PLAN §19.2) Space Hunt node discovery for the static page (Cloudflare Pages / IPFS). Browser + Node (tests).
// Order of sources, first VERIFIED wins (verify = >= M on-ledger roster signatures over the record, like the nodes do):
//   1) ledger: newest 'shevr-peers' memo in rshunt account_tx (public Xahau RPC, CORS *);
//   2) any known node's GET /peers (known = seed list baked into the bundle + last good list in localStorage);
//   3) last good list from localStorage (verified earlier, <= 7 days old);
//   4) the seed list baked into the bundle (same origin as the page = trusted as the page itself).
// The roster (keys + M) comes from the ledger (rshunt bank namespace). If no RPC answers, the roster snapshot baked into the
// bundle is used (signatures still checked; after a key rotation such a check simply fails -> next source).
// Then every node of the chosen list is probed (GET https://host:port/health, needs a CA cert = browser accepts it) and the list
// is ordered: answering + tls.publicOk first, then by latency.
export const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
export const RPCS = ['https://xahau.network', 'https://xahau.org'];
export const BANK_NS = '';   // filled from config (sha256('sh-evr-bank')), see build
const MEMO_TYPE = 'shevr-peers';
const te = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
const unhex = h => new Uint8Array(String(h).match(/../g).map(x => parseInt(x, 16)));
const strOfHex = h => new TextDecoder().decode(unhex(h));
export const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
export function recordWhy(rec) {
  if (!rec || rec.f !== MEMO_TYPE || rec.v !== 1 || !Number.isInteger(rec.sv) || !Array.isArray(rec.n)) return 'shape';
  if (rec.n.length < 1 || rec.n.length > 9) return 'node count';
  for (const x of rec.n) if (!Array.isArray(x) || x.length !== 3 || !Number.isInteger(x[0]) || !/^[a-z0-9.-]{3,253}$/.test(x[1]) || !Number.isInteger(x[2]) || x[2] < 1 || x[2] > 65535) return 'bad node';
  return null;
}
export async function peersDigest(rec, subtle) { const m = te.encode('SHEVR-PEERS1' + canon(rec)); return new Uint8Array(await subtle.digest('SHA-512', m)).slice(0, 32); }
export async function verifyEnvelope(env, roster, subtle = globalThis.crypto.subtle) {
  if (!env || !env.r || !Array.isArray(env.sg)) return { ok: false, why: 'no envelope' };
  const why = recordWhy(env.r); if (why) return { ok: false, why };
  const d = await peersDigest(env.r, subtle), seen = new Set();
  for (const s of env.sg) {
    if (seen.has(s.s)) continue; const k = roster.keys.find(x => x.slot === s.s); if (!k || !/^[0-9A-F]{128}$/i.test(s.g || '')) continue;
    let ok = false; try { const key = await subtle.importKey('raw', unhex(k.pubHex.slice(2)), { name: 'Ed25519' }, false, ['verify']); ok = await subtle.verify({ name: 'Ed25519' }, key, unhex(s.g), d); } catch { ok = false; }
    if (ok) seen.add(s.s);
  }
  const M = Math.max(1, roster.M || 0);
  return seen.size >= M ? { ok: true, good: seen.size } : { ok: false, why: `${seen.size}/${M} valid roster signatures` };
}
export async function ed25519Supported(subtle = globalThis.crypto && globalThis.crypto.subtle) {
  try { await subtle.importKey('raw', new Uint8Array(32).fill(1), { name: 'Ed25519' }, false, ['verify']); return true; } catch { return false; }
}
// roster from the bank namespace, same layout as src/bootstrap-lease.mjs rosterOf (keys 'K''k'..slot, M, N)
export function rosterOf(entries) {
  const m = new Map(entries.map(e => [e.HookStateKey.toUpperCase(), e.HookStateData.toUpperCase()]));
  const k = (c, i = 0) => '4B' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0') + '00'.repeat(29) + i.toString(16).toUpperCase().padStart(2, '0');
  const keys = []; for (let i = 0; i < 5; i++) { const v = m.get(k('k', i)); if (v && v.length === 66) keys.push({ slot: i, pubHex: v }); }
  const M = m.has(k('M')) ? parseInt(m.get(k('M')), 16) : 0;
  return { keys, M };
}
export function makeRpc(urls, fetchImpl, timeoutMs = 6000) {
  return async (method, params) => {
    let last; for (const u of urls) {
      try { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
        const r = await fetchImpl(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }), signal: ac.signal }); clearTimeout(t);
        const j = await r.json(); if (j && j.result && j.result.status !== 'error') return j.result; last = new Error((j && j.result && j.result.error) || 'rpc'); } catch (e) { last = e; }
    }
    throw last || new Error('no rpc');
  };
}
export async function ledgerRoster(rpc, ns) { let out = [], marker; do { const r = await rpc('account_namespace', { account: POOL, namespace_id: ns, ledger_index: 'validated', ...(marker ? { marker } : {}) }); out = out.concat(r.namespace_entries || []); marker = r.marker; } while (marker); return rosterOf(out); }
// newest shevr-peers memo in the pool's history (pages of 200 tx, at most maxPages)
export async function ledgerPeers(rpc, { maxPages = 3 } = {}) {
  let marker, found = [];
  for (let i = 0; i < maxPages; i++) {
    const r = await rpc('account_tx', { account: POOL, limit: 200, forward: false, ...(marker ? { marker } : {}) });
    for (const x of r.transactions || []) { const tx = x.tx || x.tx_json || {}; if (!x.validated || !x.meta || x.meta.TransactionResult !== 'tesSUCCESS') continue;
      for (const m of tx.Memos || []) { try { if (strOfHex(m.Memo.MemoType || '') !== MEMO_TYPE) continue; const env = JSON.parse(strOfHex(m.Memo.MemoData || '')); found.push({ env, ledger: tx.ledger_index || x.ledger_index, hash: tx.hash || x.hash }); } catch {} } }
    if (found.length || !r.marker) break; marker = r.marker;
  }
  return found;   // newest first
}
const urlsOf = rec => rec.n.map(([id, host, port]) => ({ id, host, port, base: `https://${host}:${port}`, ws: `wss://${host}:${port}` }));
export async function probe(node, fetchImpl, timeoutMs = 3500) {
  const t0 = Date.now(); try { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
    const r = await fetchImpl(node.base + '/health', { cache: 'no-store', signal: ac.signal }); clearTimeout(t); const h = await r.json();
    return { ...node, up: r.ok, ms: Date.now() - t0, publicOk: !!(h.tls && h.tls.publicOk), state: h.state, sv: h.v }; }
  catch { return { ...node, up: false, ms: Infinity }; }
}
// o: { fetchImpl, subtle, storage, seed:{r,sg}|null, rosterSeed:{keys,M}, ns, rpcs, log, now }
export async function discover(o = {}) {
  const fetchImpl = o.fetchImpl || globalThis.fetch.bind(globalThis), subtle = o.subtle || globalThis.crypto.subtle, log = o.log || (() => {}), now = o.now || Date.now;
  const st = o.storage || null, rpc = makeRpc(o.rpcs || RPCS, fetchImpl);
  const trace = [];
  let roster = null; try { roster = await ledgerRoster(rpc, o.ns); trace.push('roster: ledger ' + roster.keys.length + ' keys M ' + roster.M); } catch (e) { roster = o.rosterSeed || null; trace.push('roster: ledger failed, ' + (roster ? 'bundle snapshot' : 'none')); }
  const canVerify = roster && roster.keys.length && await ed25519Supported(subtle);
  if (!canVerify) trace.push('verify: unavailable (' + (roster ? 'no Ed25519 in this browser' : 'no roster') + ')');
  let chosen = null, from = null;
  const tryEnv = async (env, src) => { if (chosen || !env) return; if (!canVerify) return; const v = await verifyEnvelope(env, roster, subtle); trace.push(src + ': ' + (v.ok ? 'ok ' + v.good + ' sigs, settings v' + env.r.sv : v.why));
    if (v.ok) { chosen = env; from = src; } };
  // 1) ledger memo
  try { const l = await ledgerPeers(rpc); for (const x of l) { await tryEnv(x.env, 'ledger ' + x.ledger); if (chosen) break; } if (!l.length) trace.push('ledger: no shevr-peers memo yet'); } catch { trace.push('ledger: rpc failed'); }
  // 2) nodes' /peers (seed + cached), highest settings v wins among the valid ones
  if (!chosen) {
    let cached = null; try { cached = st && JSON.parse(st.getItem('sh-peers') || 'null'); } catch {}
    const known = new Map(); for (const env of [o.seed, cached && cached.env]) if (env && !recordWhy(env.r)) for (const n of urlsOf(env.r)) known.set(n.base, n);
    const got = await Promise.all([...known.values()].map(async n => { try { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 3500); const r = await fetchImpl(n.base + '/peers', { cache: 'no-store', signal: ac.signal }); clearTimeout(t); return r.ok ? await r.json() : null; } catch { return null; } }));
    const valid = []; for (const env of got) { if (!env || recordWhy(env.r) || !canVerify) continue; const v = await verifyEnvelope(env, roster, subtle); if (v.ok) valid.push(env); }
    trace.push('nodes /peers: ' + valid.length + ' valid of ' + got.filter(Boolean).length + ' answers');
    if (valid.length) { valid.sort((a, b) => b.r.sv - a.r.sv); chosen = valid[0]; from = 'node /peers'; }
    // 3) cached
    if (!chosen && cached && cached.env && now() - (cached.at || 0) < 7 * 86400e3) { chosen = cached.env; from = 'cache'; trace.push('cache: used'); }
  }
  // 4) bundle seed
  if (!chosen && o.seed) { chosen = o.seed; from = 'bundle'; trace.push('bundle seed: used'); }
  if (!chosen) return { nodes: [], from: null, trace };
  if (st && from !== 'bundle' && from !== 'cache') try { st.setItem('sh-peers', JSON.stringify({ env: chosen, at: now() })); } catch {}
  const probed = await Promise.all(urlsOf(chosen.r).map(n => probe(n, fetchImpl)));
  probed.sort((a, b) => (b.up - a.up) || (b.publicOk - a.publicOk) || (a.ms - b.ms));
  log('discovery', from, trace);
  return { nodes: probed, from, sv: chosen.r.sv, trace };
}
