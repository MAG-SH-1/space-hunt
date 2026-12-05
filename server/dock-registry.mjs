// t1233u: persistent dock registry (ONE server-side writer).
// Contract (captain): docks that already exist stay; a NEW dock appears ONLY after its owner's AUTHENTICATED sign-in plus a fresh
// validated-ledger licence proof. Concretely:
//  * bootstrap = the EXACT pinned migration baseline (dock-baseline.mjs: 41 ravens incl. the bank dock + Eye), never the current API;
//  * every other raven the upstream map shows is HIDDEN until activated: demoted to a plain node (HIDDEN_TYPE), never a dock;
//    on activation that node keeps its place in the layout sequence (dockFrom) so no other node moves — no automatic/legacy visibility;
//  * an activated dock is permanent (no revocation/removal: its slot keeps the layout of all later docks stable);
//  * public reads (overlay/isVisible/verify) never write; only activate({authenticated:true}) and the bounded background poll
//    (hidden templates + cursor) write; writes are atomic (durableJson) with a checksum; a corrupt file FAILS CLOSED (never rewritten,
//    map = baseline only, no activation until operator review).
// Licence proof (all reads pinned to ONE validated ledger hash on ONE RPC server; evidence t1232/evidence/odin-snapshot.json, 47/47):
//  hook state 0x05+accountID(20)+zeros(11) of the registry account (namespace NS) must exist, and
//   bound format (>=38 B): bytes 6..37 = URITokenID; that URIToken: Owner == account, Issuer == registry account, URI 'odinseyes:raven:v2:…'
//     (on-ledger proof is sufficient; the official index is metadata only and can never overrule it);
//   legacy format (6 B): the official ACTIVE list must name this owner, and the EXACT nftId of that active entry must be owned on the
//     same ledger (issuer/URI checks, URI equal to the listed one). Another (inactive) owned licence never counts.
import { durableJson } from './xahau/durable-json.mjs';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
export const REGISTRY_V = 2;
export const ODIN_REGISTRY = 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb';
export const ODIN_NS = '344273669F1DD5813CBB3BB508BCE812D13037EEC3E6B17885545DE7ABBA2159';
export const LICENCE_URI_PREFIX = 'odinseyes:raven:v2:';
export const HIDDEN_TYPE = 'unchecked';   // plain, non-dock node type (cosmos COLORS.unchecked)
const ALPHA = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
export function accountIdHex(addr) {   // classic r-address → 20-byte account id (hex), checksum verified; null if invalid
  if (typeof addr !== 'string' || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(addr)) return null;
  let n = 0n; for (const ch of addr) { const i = ALPHA.indexOf(ch); if (i < 0) return null; n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex; let b = Buffer.from(hex, 'hex'); for (const ch of addr) { if (ch === 'r') b = Buffer.concat([Buffer.from([0]), b]); else break; }
  if (b.length !== 25 || b[0] !== 0) return null;
  const chk = crypto.createHash('sha256').update(crypto.createHash('sha256').update(b.subarray(0, 21)).digest()).digest().subarray(0, 4);
  return chk.equals(b.subarray(21)) ? b.subarray(1, 21).toString('hex').toUpperCase() : null;
}
export const ravenFlagKey = addr => { const id = accountIdHex(addr); return id ? '05' + id + '00'.repeat(11) : null; };
export function parseRavenFlag(hex) {
  if (typeof hex !== 'string' || !/^([0-9A-Fa-f]{2})+$/.test(hex) || hex.length < 12) return null;
  const b = Buffer.from(hex, 'hex'), out = { klass: b[0], useType: b[1], licensedLedger: b.readUInt32BE(2), boundToken: null };
  if (b.length >= 38) { const t = b.subarray(6, 38); if (t.some(x => x)) out.boundToken = t.toString('hex').toUpperCase(); }
  return out;
}
const uriText = hex => { try { return Buffer.from(String(hex || ''), 'hex').toString('utf8'); } catch { return ''; } };
const isHash = h => typeof h === 'string' && /^[0-9A-Fa-f]{64}$/.test(h);
const PAINT = ['eye', 'eyeHex', 'bg', 'bgFamily', 'licenseNo'];
const paintOf = l => Object.fromEntries(PAINT.filter(k => l && l[k] != null).map(k => [k, l[k]]));
const retry = m => Object.assign(Error(m), { retryable: true });
export function checkBaseline(b) {
  const ok = b && b.eyeNode && typeof b.eyeNode === 'object' && Array.isArray(b.ravens) && b.ravens.length > 0 && new Set(b.ravens).size === b.ravens.length && b.ravens.every(a => accountIdHex(a)) && accountIdHex(b.eye) && b.nodes && typeof b.nodes === 'object' && typeof b.id === 'string';
  if (!ok) throw Error('dock baseline invalid'); return b;
}
// New docks enter the world ONLY between hunts: the pinned map is dropped (the next build refetches + overlays it); an immediate rebuild
// happens only in an idle room without any paid/next seat. lobby/verify/hunt/extract keep their world untouched.
// t1839: same activation as a completed Xaman SignIn. Never throws; a failure must not block login.
export async function activateOnAuthenticatedLogin(reg, addr, { log = () => {}, label = 'sign-in' } = {}) {
  if (!reg || typeof reg.activate !== 'function' || !addr) return { state: 'skipped' };
  try {
    const r = await reg.activate(addr, { authenticated: true });
    if (r && r.state && r.state !== 'existing') log('[docks] ' + label + ' ' + String(addr).slice(0, 6) + '… → ' + r.state + (r.reason ? ' (' + r.reason + ')' : ''));
    return r || { state: 'ok' };
  } catch (e) {
    log('[docks] activate ' + ((e && e.message) || e));
    return { state: 'activate-error', reason: String((e && e.message) || e) };
  }
}
export function applyBetweenHunts(hunt) {
  try { hunt?.invalidatePin?.(); } catch {}
  const r = hunt?.room; if (!r || !r.world) return 'next-build';
  if ((r.phase === 'idle' || r.phase == null) && !r.paid?.size && !r.nextPaid?.size) { void Promise.resolve(hunt.reloadWorld('dock-activated')).catch(() => {}); return 'rebuild-now'; }
  return 'deferred-to-next-build';
}
export function createDockRegistry({ file, baseline, rpc = ['https://xahau.network'], fetchJson, now = Date.now, log = () => {}, licencesUrl = 'https://odinseyes.io/api/registry/licenses',
  pollMs = 5 * 60e3, maxBackoffMs = 30 * 60e3, rpcTimeoutMs = 8000, licTimeoutMs = 10000, maxListed = 5000, maxNewTemplatesPerPoll = 200, onActivated = () => {} } = {}) {
  checkBaseline(baseline);
  let status = 'uninitialized', reason = null, doc = null, licCache = null, timer = null, stopped = true, failures = 0, polling = null;
  const flights = new Map(), base = new Set(baseline.ravens);
  function commit(fn) {
    if (status !== 'ready' && status !== 'bootstrapping') throw Error('dock registry not writable (' + status + ')');
    const c = structuredClone(doc); delete c.sha; const r = fn(c); c.sha = sha(canon(c)); durableJson(file, c); doc = c; return r;
  }
  function load() {
    let raw = null; try { raw = readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') { status = 'failed'; reason = 'unreadable: ' + e.message; } }
    if (raw != null) {
      try { const d = JSON.parse(raw), { sha: s, ...body } = d;
        if (d.v !== REGISTRY_V || s !== sha(canon(body)) || !d.bootstrap || !Array.isArray(d.bootstrap.ravens) || !d.entries || typeof d.entries !== 'object' || typeof d.seq !== 'number') throw Error('schema/checksum');
        if (Object.values(d.entries).some(e => !e || !['template', 'active'].includes(e.state) || (e.state === 'active' && !(e.order > 0)))) throw Error('entry schema');
        doc = d; status = 'ready'; reason = null; }
      catch (e) { status = 'failed'; reason = 'corrupt: ' + e.message; doc = null; }
    } else if (status !== 'failed') {   // first boot of this code: durable bootstrap from the PINNED baseline only (atomic tmp+rename)
      status = 'bootstrapping'; doc = { v: REGISTRY_V };
      try { commit(c => Object.assign(c, { createdAt: new Date(now()).toISOString(), seq: 0, entries: {}, cursor: null,
          bootstrap: { baselineId: baseline.id, ledger: baseline.ledger || null, eye: baseline.eye, eyeNode: structuredClone(baseline.eyeNode || {}), ravens: [...baseline.ravens], nodes: structuredClone(baseline.nodes) } }));
        status = 'ready'; log(`[docks] bootstrap from pinned baseline ${baseline.id}: ${baseline.ravens.length} existing docks + Eye`); }
      catch (e) { status = 'failed'; reason = 'bootstrap write failed: ' + e.message; doc = null; }
    }
    if (status === 'failed') log('[docks] registry FAILED CLOSED (' + reason + ') — file untouched; map = pinned baseline only; no activation until operator review');
    return status;
  }
  const bootSet = () => doc ? new Set(doc.bootstrap.ravens) : base;
  const isDock = a => bootSet().has(a) || !!(doc && doc.entries[a] && doc.entries[a].state === 'active');
  function overlay(sm) {   // pure: never writes. existing docks re-added; every other raven hidden; activated docks get their permanent slot
    if (!sm || !Array.isArray(sm.nodes)) return sm;
    const boot = bootSet(), nodesOf = doc ? doc.bootstrap.nodes : baseline.nodes;
    const by = new Map(sm.nodes.filter(Boolean).map(n => [n.address, n]));
    for (const n of by.values()) if (n.type === 'raven' && !isDock(n.address) && n.address !== (doc ? doc.bootstrap.eye : baseline.eye)) { n.type = HIDDEN_TYPE; for (const k of ['odinNft', 'classLabel', 'guard', 'licenseNo', 'eye', 'eyeHex', 'bg', 'bgFamily', 'paint']) delete n[k]; }   // hidden: plain node, no dock/licence styling
    { const ea = doc ? doc.bootstrap.eye : baseline.eye, en = by.get(ea);   // the Eye is an existing dock too: never dropped/retyped by upstream
      if (!en) { const m = { address: ea, type: 'eye', size: 3.8, status: 4, ...structuredClone((doc && doc.bootstrap.eyeNode) || baseline.eyeNode || {}) }; sm.nodes.push(m); by.set(ea, m); }
      else if (en.type !== 'eye') { en.type = 'eye'; delete en.dockSlot; delete en.dockFrom; }
      if (!sm.eye) sm.eye = ea; }
    for (const a of boot) { const n = by.get(a); if (!n) { const m = { address: a, type: 'raven', size: 2, status: 4, ...structuredClone(nodesOf[a] || {}) }; sm.nodes.push(m); by.set(a, m); } else if (n.type !== 'raven') n.type = 'raven'; }
    if (doc) for (const [a, e] of Object.entries(doc.entries)) { if (e.state !== 'active' || boot.has(a)) continue;
      let n = by.get(a); if (!n) { n = { address: a, type: 'raven', size: 2, status: 4, classLabel: 'odin-licence', guard: 'v5', odinNft: true, ...structuredClone(e.node || {}) }; sm.nodes.push(n); by.set(a, n); }
      else if (!n.dockFrom) n.dockFrom = n.type === 'raven' ? HIDDEN_TYPE : n.type;   // listed upstream: keep its plain-node place in the layout sequence
      n.type = 'raven'; n.dockSlot = e.order; }
    sm._dockRegistry = { v: REGISTRY_V, status, seq: doc ? doc.seq : null, docks: boot.size + (doc ? Object.values(doc.entries).filter(e => e.state === 'active').length : 0) };
    return sm;
  }
  // ---- validated-ledger proof: ONE server, ONE validated ledger hash for every read of one proof ----
  async function call(url, method, params) {
    let j; try { j = await fetchJson(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }) }, rpcTimeoutMs); }
    catch (e) { throw retry('rpc transport: ' + String(e.message).slice(0, 60)); }   // timeouts, 429/5xx, DNS: never a negative proof
    const r = j && j.result; if (!r || typeof r !== 'object') throw retry('no result'); return r;
  }
  async function onLedger(fn) {
    let last = null;
    for (const url of rpc) {
      try {
        const L0 = await call(url, 'ledger', { ledger_index: 'validated' });
        const L = { hash: L0.ledger_hash || (L0.ledger && L0.ledger.ledger_hash), index: Number(L0.ledger_index ?? (L0.ledger && L0.ledger.ledger_index)) };
        if (L0.error || L0.validated !== true || !isHash(L.hash) || !Number.isInteger(L.index)) throw retry('no validated ledger anchor');
        const anchored = r => (isHash(r.ledger_hash) && r.ledger_hash.toUpperCase() === L.hash.toUpperCase()) || (r.ledger_hash == null && Number(r.ledger_index) === L.index);
        const q = async params => { const r = await call(url, 'ledger_entry', { ...params, ledger_hash: L.hash });
          if (r.error === 'entryNotFound') { if (!anchored(r)) throw retry('negative proof not anchored to the validated ledger'); return { notFound: true }; }   // negative proof only on the SAME ledger
          if (r.error) throw retry('rpc error ' + String(r.error).slice(0, 40));
          if (r.validated !== true || !anchored(r)) throw retry('answer not from the anchored validated ledger');
          return r; };
        return await fn(q, L);
      } catch (e) { if (!e.retryable) throw e; last = e; }
    }
    throw retry('rpc-unavailable: ' + (last ? last.message : 'no server'));
  }
  async function licences(fresh) {
    if (!fresh && licCache && now() - licCache.at < pollMs) return licCache;
    const [all, act] = await Promise.all([fetchJson(licencesUrl, {}, licTimeoutMs), fetchJson(licencesUrl + '?active=1', {}, licTimeoutMs)]);
    if (!all || !Array.isArray(all.licenses) || !act || !Array.isArray(act.licenses) || all.licenses.length > maxListed || act.licenses.length > maxListed) throw Error('licence registry malformed/oversized');
    licCache = { at: now(), all: all.licenses, active: act.licenses, byToken: new Map(all.licenses.filter(l => l && l.nftId).map(l => [String(l.nftId).toUpperCase(), l])) }; return licCache;
  }
  async function token(q, id, addr, wantUri) {
    const r = await q({ uri_token: id }); if (r.notFound) return { ok: false, why: 'token-not-found' };
    const n = r.node || {}, uri = uriText(n.URI);
    if (n.LedgerEntryType !== 'URIToken' || n.Issuer !== ODIN_REGISTRY || !uri.startsWith(LICENCE_URI_PREFIX)) return { ok: false, why: 'not-a-raven-licence' };
    if (wantUri && wantUri !== uri) return { ok: false, why: 'uri-mismatch' };
    if (n.Owner !== addr) return { ok: false, why: 'not-owner' };
    return { ok: true, uri };
  }
  async function verify(addr) {   // read-only; never mutates the registry
    const key = ravenFlagKey(addr); if (!key) return { ok: false, reason: 'bad-address' };
    let legacyList = null;
    try {
      return await onLedger(async (q, L) => {
        const at = { ledger: L.index, ledgerHash: L.hash };
        const h = await q({ hook_state: { account: ODIN_REGISTRY, key, namespace_id: ODIN_NS } });
        if (h.notFound) return { ok: false, reason: 'not-activated', ...at };
        const f = parseRavenFlag(h.node && h.node.HookStateData); if (!f) return { ok: false, reason: 'flag-malformed', ...at };
        if (f.boundToken) {
          const t = await token(q, f.boundToken, addr, null); if (!t.ok) return { ok: false, reason: 'bound-' + t.why, ...at };
          let meta = null; try { meta = (await licences(false)).byToken.get(f.boundToken) || null; } catch {}   // metadata only (paint/number); a stale/missing index never rejects
          return { ok: true, format: 'bound', nftId: f.boundToken, licenseNo: meta ? meta.licenseNo : null, uri: t.uri, licence: meta, ...at };
        }
        if (!legacyList) { try { legacyList = await licences(true); } catch { throw retry('registry-unavailable-legacy'); } }
        const act = legacyList.active.filter(l => l && l.owner === addr && l.nftId);
        if (!act.length) return { ok: false, reason: 'legacy-not-active-in-registry', ...at };
        for (const l of act) { const id = String(l.nftId).toUpperCase(), t = await token(q, id, addr, typeof l.uri === 'string' ? l.uri : null);
          if (t.ok) return { ok: true, format: 'legacy', nftId: id, licenseNo: l.licenseNo, uri: t.uri, licence: l, ...at }; }
        return { ok: false, reason: 'legacy-active-token-not-owned', ...at };
      });
    } catch (e) { return { ok: false, reason: String(e.message).slice(0, 80), retryable: !!e.retryable }; }
  }
  async function activate(addr, { authenticated = false } = {}) {   // ONLY from a completed Xaman SignIn of this account
    if (authenticated !== true) throw Error('activation requires an authenticated session');
    if (flights.has(addr)) return flights.get(addr);
    const job = (async () => {
      if (status !== 'ready') return { state: 'registry-' + status };
      if (isDock(addr)) return { state: 'existing' };
      const v = await verify(addr);
      if (!v.ok) return { state: v.retryable ? 'retry-later' : 'denied', reason: v.reason };   // a failure never changes any stored entry
      if (status !== 'ready') return { state: 'registry-' + status };
      commit(c => { const prev = c.entries[addr] || {};
        c.entries[addr] = { state: 'active', order: ++c.seq, activatedAt: new Date(now()).toISOString(), nftId: v.nftId, licenseNo: v.licenseNo, format: v.format,
          node: { ...(prev.node || {}), ...paintOf(v.licence), ...(v.licenseNo != null ? { licenseNo: v.licenseNo } : {}) }, proof: { ledger: v.ledger, ledgerHash: v.ledgerHash, uri: v.uri } }; });
      log(`[docks] dock activated (authenticated, licence #${v.licenseNo} ${v.format}, slot ${doc.entries[addr].order}, ledger ${v.ledger})`);
      try { onActivated(addr); } catch (e) { log('[docks] onActivated ' + e.message); }
      return { state: 'activated', slot: doc.entries[addr].order };
    })();
    flights.set(addr, job); try { return await job; } finally { flights.delete(addr); }
  }
  async function pollOnce() {   // discovery only: hidden templates for listed ACTIVE licensees without a dock + cursor. Never touches docks.
    if (polling) return polling;
    polling = (async () => {
      if (status !== 'ready') return { status };
      const lic = await licences(true);
      const tpl = [...new Set(lic.active.filter(l => l && accountIdHex(l.owner) && !isDock(l.owner) && !doc.entries[l.owner]).map(l => l.owner))].slice(0, maxNewTemplatesPerPoll);
      const byOwner = new Map(lic.active.filter(l => l && l.owner).map(l => [l.owner, l]));
      commit(c => { for (const a of tpl) { const l = byOwner.get(a); c.entries[a] = { state: 'template', licenseNo: l.licenseNo ?? null, nftId: l.nftId ? String(l.nftId).toUpperCase() : null, node: paintOf(l), discoveredAt: new Date(now()).toISOString() }; }
        c.cursor = { at: new Date(now()).toISOString(), licences: lic.all.length, active: lic.active.length, templatesAdded: tpl.length }; });
      return { added: tpl.length };
    })();
    try { const r = await polling; failures = 0; return r; } catch (e) { failures++; throw e; } finally { polling = null; }
  }
  function schedule(ms) { if (stopped) return; timer = setTimeout(async () => { try { await pollOnce(); } catch (e) { log('[docks] poll: ' + String(e.message).slice(0, 80)); } schedule(failures ? Math.min(maxBackoffMs, pollMs * 2 ** Math.min(failures, 6)) : pollMs); }, ms); if (timer.unref) timer.unref(); }
  return { load, overlay, verify, activate, pollOnce,
    start(delay = 15000) { if (!stopped) return; stopped = false; schedule(delay); }, stop() { stopped = true; clearTimeout(timer); },
    isVisible: a => status === 'ready' ? isDock(a) : base.has(a),
    status: () => ({ status, reason, seq: doc ? doc.seq : null, bootstrap: doc ? doc.bootstrap.ravens.length : baseline.ravens.length,
      entries: doc ? Object.values(doc.entries).reduce((m, e) => (m[e.state] = (m[e.state] || 0) + 1, m), {}) : {}, cursor: doc ? doc.cursor : null, failures }),
    _doc: () => doc && structuredClone(doc) };
}
