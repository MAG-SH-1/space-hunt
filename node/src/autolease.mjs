// t1998u option A: the cluster leases, reads the host reply and installs its own bundle on the new instance — no server.
//   pickHostVia : evernode.app list (verified evrPanel first, HostPicker) -> on-ledger checks (registry, MessageKey, offer) -> {host, hostKey, ltk}
//   replyInfo   : the host's evnAcquireSuccess memo to rshunt, decrypted with the CLUSTER MessageKey -> instance {domain, user_port, gp_tcp_port, pubkey}
//   contractZip : this node's own contract files with launch.json { owner = cluster owner key, port = new gp_tcp_port } and
//                 hp.cfg.override unl = [new instance pubkey]; pure-JS zip (no zip tool on hosts)
//   uploadBundle: HotPocket user connection with the cluster owner key: 'upload' zip, then every payload chunk, then 'status'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { decryptReply } from './lease-crypto.mjs';
export const EVT_KEY = '4556520100000000000000000000000000000000000000000000000000000003';   // Evernode PARAM_EVENT_DATA_KEY
// ---------- host pick ----------
// t2123: hosts never leased again (domain globs, '*' = one label part, or r-addresses). evernode*.zerp.network: two zerp hosts burned our leases on extend.
import { hostFilter } from './autonomy-policy.mjs';   // t2147
export const EXCLUDE_HOSTS = Object.freeze(['evernode*.zerp.network', 'rJbhgpnn9tFPAcdrBDZniK79u6s542s5By']);   // t2764: captain's blacklisted host, also in code
const globRe = g => new RegExp('^' + String(g).split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^.]*') + '$', 'i');
export function hostExcluded(h, list = EXCLUDE_HOSTS) {
  const res = list.filter(x => typeof x === 'string' && !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(x)).map(globRe), addrs = new Set(list.filter(x => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(x))));
  return addrs.has(h && h.address) || res.some(r => r.test(String((h && (h.domain || h.host)) || '')));
}
export async function pickHostVia({ fetchHosts, picker, chain, leasedHosts = [], leasedCountries = [], tries = 6, minRep = 200, minAgeDays = 30, exclude = [], leasedBrands = [], penalty = null }) {
  const ex = [...EXCLUDE_HOSTS, ...(Array.isArray(exclude) ? exclude : [])];
  // t2147: one lease per host brand (registrable domain) and no penalised host (burned a lease early / instance never came up)
  const got = await fetchHosts(), all = hostFilter((Array.isArray(got) ? got : (got && got.hosts) || []).filter(h => !hostExcluded(h, ex)), { leasedBrands, penalty });
  // t2061u: good history first. Drop flagged / reported hosts and hosts registered < minAgeDays; the rest are ranked by history score.
  const nowS = Date.now() / 1000, age = h => h.registrationTimestamp ? (nowS - Number(h.registrationTimestamp)) / 86400 : null;
  const bad = h => String(h.flagged) === '1' || String(h.reported) === '1' || Number(h.reportCount || 0) > 0 || String(h.reputedOnHeartbeat) === '0' || (age(h) !== null && age(h) < minAgeDays);
  const hist = h => Math.min(age(h) ?? 0, 365) / 365 * 10 + (h.usability_status === 'usable' ? 5 : 0) + (String(h.clusterable) === '1' ? 5 : 0);
  const good = all.filter(h => !bad(h)), raw = (good.length ? good : all).slice().sort((a, b) => hist(b) - hist(a));
  // t2764: the live lease hook PPC caps the escalation (a host above PPC would be refused on chain anyway)
  let ppc = null; try { if (chain.hookParams) { const hp = await chain.hookParams(); if (Number(hp && hp.PPC) > 0) ppc = Number(hp.PPC); } } catch {}
  const leased = leasedHosts.map((a, i) => ({ address: a, country: leasedCountries[i] }));
  // t2055u: every candidate is re-checked ON THE LEDGER (registry reputation >= MRP 200, heartbeat, version, slot, price <= hook PPC);
  // the API's hostReputation is only a pre-filter. t2764: of the hosts that pass, the CHEAPEST wins (ties: higher on-ledger reputation, then picker order).
  // If none passes at this ceiling, the next escalation step is tried (up to min(2 x hardCap, 0.022, PPC)).
  let best = null, r = null, step = 0;
  const checkFail = [];
  for (let guard = 0; guard < 8 && !best; guard++) {
    r = picker.pick(raw, { want: tries, leased, ppc, minStep: step });
    picker.lastPick = { stopped: !!r.stopped, picks: (r.picks || []).length, eligible: r.eligible, reasons: r.reasons, source: (got && got.source) || null, filtered: all.length, raw: raw.length,
      ceiling: r.ceiling ?? null, step: r.step ?? 0, escalated: !!r.escalated, ceilings: r.ceilings || null, ppc };
    for (const h of r.picks || []) {
      const c = await chain.hostCheck(h.address);
      if (c.why) { picker.record(h, { ok: false, reason: c.why }); checkFail.push((h.domain || h.address) + ': ' + c.why); continue; }
      if (typeof c.rep === 'number' && c.rep < minRep) { picker.record(h, { ok: false, reason: 'host reputation too low' }); checkFail.push((h.domain || h.address) + ': host reputation too low'); continue; }
      const sc = (c.rep ?? 0) + hist(raw.find(x => x.address === h.address) || {});   // on-ledger reputation + history bonus (<= 20)
      const pr = Number.isFinite(h.price) ? h.price : Infinity, dp = best ? (pr === best.price ? 0 : pr - best.price) : -1;   // unknown price = last; equal price -> higher score
      if (!best || dp < -1e-12 || (Math.abs(dp) <= 1e-12 && sc > best.score))
        best = { score: sc, price: pr, ceiling: r.ceiling ?? null, escalated: !!r.escalated, host: h.address, hostKey: c.messageKey, ltk: c.ltk, country: c.country, verified: !!h.verified, domain: h.domain || null, rep: c.rep ?? null };
    }
    if (best || r.stopped || !Array.isArray(r.ceilings) || (r.step ?? 0) >= r.ceilings.length - 1) break;
    step = (r.step ?? 0) + 1;
  }
  if (checkFail.length) picker.lastPick.checkFail = checkFail;
  return best;
}
// ---------- reply ----------
export function replyInfo(tx, msgPriv) {
  const memo = tx && tx.Memos && tx.Memos[0] && tx.Memos[0].Memo; if (!memo) return { ok: false, why: 'no memo' };
  const type = Buffer.from(memo.MemoType || '', 'hex').toString(), data = Buffer.from(memo.MemoData || '', 'hex').toString();
  if (type === 'evnAcquireError') return { ok: false, why: 'host refused: ' + data.slice(0, 120), final: true };
  if (type !== 'evnAcquireSuccess') return { ok: false, why: 'memo ' + type };
  let info; try { info = decryptReply(msgPriv, data); } catch (e) { return { ok: false, why: 'decrypt: ' + e.message, final: true }; }
  const content = info.content || info;   // evernode-js-client wraps { content } in some versions
  const port = Number(content.gp_tcp_port), uport = Number(content.user_port);
  if (!content.domain || !/^ed[0-9a-f]{64}$/i.test(content.pubkey || '') || !(uport > 0) || !(port > 0)) return { ok: false, why: 'reply fields missing', final: true };
  return { ok: true, host: tx.Account, instance: { domain: String(content.domain), user_port: uport, gp_tcp_port: port, pubkey: String(content.pubkey).toLowerCase(), name: content.name || null } };
}
// ---------- zip (store/deflate, CRC32) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32 = b => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export function zip(files) {   // files: [{ name, data: Buffer, mode }]
  const loc = [], cen = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), comp = deflateRawSync(f.data), crc = crc32(f.data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(0, 10);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    loc.push(h, name, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x0314, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(0, 12);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(((f.mode || 0o644) & 0xFFFF) << 16 >>> 0, 38); c.writeUInt32LE(off, 42); cen.push(c, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
}
// ---------- contract files for a new instance (from this node's own contract dir) ----------
const CONTRACT_TOP = ['index.js', 'install.sh', 'hp.cfg.override', 'payload-manifest.json'];
export const FALLBACK = { 'install.sh': '#!/bin/bash\necho "Prerequisite installer script"\nexit 0',
  'hp.cfg.override': JSON.stringify({ contract: { bin_path: '/usr/bin/node', bin_args: 'index.js', consensus: { roundtime: 2000 } } }, null, 4) };
export function contractFiles(contractDir, { owner, port, unl }) {
  const out = [];
  // t2057: the host deletes install.sh (and may drop hp.cfg.override) after installing, so a LIVE node's own contract dir lacks them:
  // fall back to the bundle's fixed contents (build.mjs) instead of failing the upload of a replacement node.
  for (const n of CONTRACT_TOP) { let data = existsSync(join(contractDir, n)) ? readFileSync(join(contractDir, n)) : FALLBACK[n] ? Buffer.from(FALLBACK[n]) : null;
    if (!data) throw new Error('contract file missing: ' + n); out.push({ name: n, data, mode: n === 'install.sh' ? 0o755 : 0o644 }); }
  const walk = d => { for (const n of readdirSync(d).sort()) { const p = join(d, n), s = statSync(p); if (s.isDirectory()) walk(p); else if (s.isFile()) out.push({ name: relative(contractDir, p), data: readFileSync(p), mode: s.mode & 0o777 }); } };
  if (existsSync(join(contractDir, 'node_modules'))) walk(join(contractDir, 'node_modules'));
  const o = JSON.parse(out.find(f => f.name === 'hp.cfg.override').data); o.contract = o.contract || {}; o.contract.unl = [String(unl).toLowerCase()];
  out.find(f => f.name === 'hp.cfg.override').data = Buffer.from(JSON.stringify(o, null, 4));
  const old = existsSync(join(contractDir, 'launch.json')) ? JSON.parse(readFileSync(join(contractDir, 'launch.json'), 'utf8')) : {};
  const launch = { port: Number(port), host: '0.0.0.0', owner: String(owner).toLowerCase() }; for (const k of Object.keys(old)) if (!(k in launch) && !/key|secret|priv/i.test(k)) launch[k] = old[k];
  out.push({ name: 'launch.json', data: Buffer.from(JSON.stringify(launch, null, 1)), mode: 0o644 });
  return out;
}
const frame = (h, d = Buffer.alloc(0)) => { const hb = Buffer.from(JSON.stringify(h)); const l = Buffer.alloc(4); l.writeUInt32BE(hb.length); return Buffer.concat([l, hb, d]); };
// hp: async connect(url, ownerPriv) -> { submit(Buffer) -> 'accepted'|reason, serialize(obj) -> Buffer (bson), close() }
export async function uploadBundle({ hp, instance, ownerPriv, owner, contractDir, payloadDir = null, gapMs = 2500, log = () => {} }) {
  const PD = payloadDir || join(contractDir, 'payload');   // t2057: on a live node the payload stays in HotPocket's contract dir (SHEVR_PAYLOAD_DIR)
  const manifest = JSON.parse(readFileSync(join(contractDir, 'payload-manifest.json'), 'utf8'));
  const z = zip(contractFiles(contractDir, { owner, port: instance.gp_tcp_port, unl: instance.pubkey }));
  if (z.length > 10 * 1024 * 1024) throw new Error('contract zip above 10 MiB');
  const c = await hp.connect(`wss://${instance.domain}:${instance.user_port}`, ownerPriv);
  const sub = async (b, what) => { const r = await c.submit(b); if (r !== 'accepted') throw new Error(what + ' rejected: ' + r); };
  try {
    await sub(c.serialize({ type: 'upload', content: z }), 'contract upload'); log('contract zip uploaded', z.length, 'bytes');
    await new Promise(r => setTimeout(r, gapMs * 2));
    let n = 0;
    for (const [name, f] of Object.entries(manifest.files)) { const b = readFileSync(join(PD, name));
      for (let i = 0; i < f.chunks.length; i++) { await sub(frame({ type: 'chunk', name, idx: i }, b.subarray(i * manifest.chunkSize, (i + 1) * manifest.chunkSize)), 'chunk ' + name + '#' + i); n++; await new Promise(r => setTimeout(r, gapMs)); } }
    await sub(frame({ type: 'status' }), 'status'); log('payload uploaded', n, 'chunks');
    return { ok: true, zip: z.length, chunks: n };
  } finally { try { await c.close(); } catch {} }
}
// production HotPocket adapter (hotpocket-js-client + bson in the app's node_modules); the owner key stays inside this call
export async function hotpocketAdapter() {
  const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url);
  // t2020b: hotpocket-js-client ships libsodium-wrappers 0.7.9 that loads the top-level libsodium 0.7.16 -> 'libsodium was not correctly initialized';
  // alias its nested copy to the app's top-level libsodium-wrappers (same API) before loading the client.
  try { const hpDir = dirname(require.resolve('hotpocket-js-client/package.json')), nested = require.resolve('libsodium-wrappers', { paths: [hpDir] }), top = require.resolve('libsodium-wrappers');
    if (nested !== top) { const m = require(top); await m.ready; require.cache[nested] = require.cache[top]; } } catch {}
  const HP = require('hotpocket-js-client'), bson = require('bson');
  return { connect: async (url, ownerPriv) => {
    const keys = await HP.generateKeys(ownerPriv); let c = null;
    for (let i = 0; i < 3 && !c; i++) { const x = await HP.createClient([url], keys, { protocol: HP.protocols.bson, connectionTimeoutMs: 30000 });   // t2020e: far hosts need > 5 s
      if (await x.connect()) c = x; else { try { await x.close(); } catch {} await new Promise(r => setTimeout(r, 5000)); } }
    if (!c) throw new Error('connect failed ' + url);
    return { serialize: o => Buffer.from(bson.serialize(o)), submit: async b => { const s = await c.submitContractInput(b); const r = await s.submissionStatus; return r.status === 'accepted' ? 'accepted' : (r.reason || r.status); }, close: () => c.close() };
  } };
}
export const newRequirement = (owner, image) => ({ owner_pubkey: String(owner).toLowerCase(), contract_id: randomUUID(), image: image || 'evernode/sashimono:hp.0.6.4-ubt.20.04-njs.20', config: {} });
