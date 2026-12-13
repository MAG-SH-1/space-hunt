// t2844 zv: new-instance bring-up (standby TLS check on the user port, soft/hard verdict, revive of a wrongly dead lease). Harness copied from t2838-zr.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { writeFileSync, readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net } from '../src/net.mjs';
import { AcqBudget } from '../src/autonomy-policy.mjs';
import { LeaseOps } from '../src/lease-ops.mjs';
import { planOps } from '../src/roster-auto.mjs';
import { cleanupPolicy } from '../src/selfheal-policy.mjs';
import { RIPPLE_EPOCH } from '../src/bootstrap-lease.mjs';
import { addressOfPub } from '../src/xahau.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [...Array(9)].map(mk);   // 0-4 roster, 5-6 standby, 7-8 off-roster (n29 / n31 type)
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const uri = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex'); };
const LID = i => createHash('sha256').update('zr-lid' + i).digest('hex').toUpperCase();
const H20 = i => Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase();
const DOM = i => 'n' + i + '.brand' + i + '.net';
const HOSTR = addressOfPub(mk().pubHex);
const NOW = 848_000_000, HOUR = 3600_000;
const POL = { renewAtS: 43200, momMax: 24, maxReplacePerDay: 6, maxAcquirePerDay: 4, degraded: true, liv: 21600, dst: 43200, prb: 86400, standby: 2, maxNodes: 7, target: 7, spare: 2, leaseRows: 9,
  acquire: true, autoReplace: true, extend: true, deadMs: 10 * 60_000, loopMs: 1e9, bridgeDelayMs: 1e9, resendMs: 1e9, collectMs: 0, degradedCollectMs: 0, linkWatch: false, tlsDoom: false };
function cluster({ policy = {}, up = [0, 1, 2, 3, 4, 5, 6, 7, 8], staleKeys = [], rosterKeys = [0, 1, 2, 3, 4], M = 3, dgp = { daq: 2, ddc: 1, acq: 0, spent: 0 }, hb = {}, files = false } = {}) {
  const st = { now: NOW, E: 30, rows: [...Array(9).keys()].map(i => ({ row: i, lid: LID(i), host20: H20(i), country: 'C' + i })), hz: Object.fromEntries([...Array(9).keys()].map(i => [LID(i), NOW + 6 * 3600])), dgp, hb };
  const roster = () => ({ keys: rosterKeys.map(i => ({ slot: i, pubHex: KEYS[i].pubHex })), standby: [5, 6].filter(i => !rosterKeys.includes(i)).map((i, j) => ({ sslot: j, pubHex: KEYS[i].pubHex, at: NOW - 86400 })), pending: [], M, N: rosterKeys.length, E: st.E, T: NOW - 90_000, RLT: 21600, RLB: 3600, SBA: 3600, C: 4, U: 0, P: 0, u: 0 });
  const vt = () => Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, staleKeys.includes(i) ? NOW - 30 * 3600 : NOW - 60]));
  const dom = Object.fromEntries(st.rows.map((r, i) => [r.host20, DOM(i)]));
  const chain = { now: async () => st.now, roster: async () => roster(), table: async () => st.rows, tableAll: async () => st.rows, prepaid: async lid => st.hz[lid] ?? 0,
    token: async () => ({ Owner: POOL, URI: uri(0.001) }), spentToday: async () => 0, hookParams: async () => ({ PPC: 0.022, DCP: 5, MXM: 24, MSZ: 3600, AHD: 86400, MXN: 9, HBW: 7200 }),
    hostDomain: async h20 => dom[String(h20).toUpperCase()] || null, liveness: async () => vt(), hostRep: async () => 250,
    degradedCaps: async () => ({ on: true, liv: 21600, ddc: st.dgp.ddc, daq: st.dgp.daq, spent: st.dgp.spent, acq: st.dgp.acq }),
    hostHeartbeat: async h20 => (h20 in st.hb ? st.hb[h20] : NOW + RIPPLE_EPOCH - 300) };
  const net = new Net({ latency: 1 }), sent = [];
  for (let i = 0; i < 9; i++) if (!up.includes(i)) net.down.add(i);
  const peers = KEYS.map((k, id) => ({ id, pub: k.pubHex }));
  const dir = files ? mkdtempSync(join(tmpdir(), 't2838-')) : null;
  const make = id => { const key = KEYS[id];
    const view = { join: (i, h) => net.join(i, h), send: (f, t, m) => net.send(f, t, m), broadcast: (f, m) => net.broadcast(f, m), connected: () => [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id)) };
    const relayer = { address: 'r' + id, prepare: async inv => ({ tx: inv, hash: 'H' + sent.length }), submit: async s => { sent.push({ by: id, inv: s.tx }); return { submitted: true, ok: true, engine_result: 'tesSUCCESS' }; } };
    return new LeaseOps({ id, key, net: view, peers, chain, relayer, pool: POOL, policy: { ...POL, ...(dir ? { deadFile: join(dir, 'n' + id + '-lease-dead.json'), acqFile: join(dir, 'n' + id + '-acq-budget.json') } : { acqFile: null }), ...policy },
      settings: { v: 84, peers: KEYS.map((k, i) => ({ id: i, host: DOM(i), port: 4000 + i, pub: k.pubHex })), candidates: [] }, probe: async () => null, push: async () => 'ok', onEnvelope: () => {}, idle: () => true }); };
  const nodes = KEYS.map((_, id) => make(id));
  return { st, nodes, sent, net, dir, make, chain };
}
const age = (n, ids, ms) => { for (const i of ids) n.seenAt.set(i, Date.now() - ms); };
const spy = n => { const kinds = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { kinds.push(k + (b && b.lid ? ':' + b.lid.slice(0, 6) : '')); return k === 'A' ? null : op(k, b, ...x); }; return kinds; };
const skips = n => n.events.filter(e => e[1] === 'A skip').map(e => e.slice(2).join(' '));

const MIN = 60_000, H = 3600_000;
const sbH = { pub: mk().pubHex, state: 'standby' };
const mkC = (x = {}) => ({ host: 'new9.brandx.net', port: 36715, uport: 26581, ref: 'RR', at: Date.now() - 20 * MIN, ...x });
const mkNode = (tv, extra = {}) => { const c = cluster({ up: [0], staleKeys: [1, 2, 3, 4], policy: { tlsDoom: true } }), n = c.nodes[0]; n.tlsVerify = tv; n.secrets = { has: () => true, ask: () => {}, sec: {} }; Object.assign(n, extra); return { c, n }; };
const calls = []; const tvOf = map => async (h, p) => { calls.push(p); return map[p] ?? { ok: null, code: 'timeout' }; };   // map: port -> result
// ===== T: candTlsWhy =====
{ const { n } = mkNode(tvOf({ 36715: { ok: null, code: 'ERR_SSL_WRONG_VERSION_NUMBER' }, 26581: { ok: true, code: null } }));
  const c = mkC(); calls.length = 0; const w = await n.candTlsWhy(c, sbH);
  ok('T1 standby serves plain http on the gp port (old check: wrong version number = never passes): now verified on the USER port -> null (joins)', w === null && calls.join() === '26581' && /cert ok/.test(c.tlsHow), c.tlsHow);
  const w2 = await n.candTlsWhy(mkC({ uport: 0 }), sbH); ok('T4 no user port known (settings candidate) -> null, tlsScan checks after the join', w2 === null); }
{ const { n } = mkNode(tvOf({ 26581: { ok: false, code: 'CERT_HAS_EXPIRED' } })); const c = mkC(); const w = await n.candTlsWhy(c, sbH);
  ok('T2 real cert error on the user port -> hard reason, not soft', /TLS verify CERT_HAS_EXPIRED/.test(w) && c.tlsSoft === false, w); }
{ const { n } = mkNode(tvOf({ 26581: { ok: null, code: 'ECONNRESET' } })); const c = mkC(); const w = await n.candTlsWhy(c, sbH);
  ok('T3a standby, user port does not answer -> SOFT (unverifiable, never a dead mark)', /not verifiable now/.test(w) && c.tlsSoft === true, w);
  c.tlsSoftAt = Date.now() - 31 * MIN; ok('T3b soft for 30 min -> joins (tlsScan checks the cert after the join)', (await n.candTlsWhy(c, sbH)) === null); }
{ const { n } = mkNode(tvOf({ 36715: { ok: null, code: 'ERR_SSL_WRONG_VERSION_NUMBER' } })); const c = mkC(); const w = await n.candTlsWhy(c, { pub: KEYS[8].pubHex, state: 'mesh' });
  ok('T5 a non-standby candidate keeps the old gp-port check (hard)', /TLS verify ERR_SSL_WRONG_VERSION_NUMBER/.test(w) && c.tlsSoft === false, w); }
{ const { n } = mkNode(tvOf({})); const w = await n.candTlsWhy(mkC(), { pub: 'x', state: 'standby', tls: { publicOk: false, why: 'EACCES' } }); ok('T6 standby health that reports its own tls.publicOk false (new code) -> hard', /not usable/.test(w), w); }
// ===== K: coordinator tick with a candidate =====
const tickWith = async (cand, tv) => { const { c, n } = mkNode(tv); n.probe = async (h, p) => (h === cand.host ? sbH : null); n.localCands = [cand]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 2 * HOUR); c.st.rows = c.st.rows.slice(0, 8);
  const kinds = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { kinds.push(k + (b && b.cand ? ':' + b.cand.host : '')); return k === 'S' || k === 'A' ? null : op(k, b, ...x); }; await n.tick(); return { n, kinds }; };
{ const cand = mkC({ tlsBadAt: Date.now() - 20 * MIN, tlsTries: 5 }); const { n, kinds } = await tickWith(cand, tvOf({ 36715: { ok: null, code: 'ERR_SSL_WRONG_VERSION_NUMBER' }, 26581: { ok: true } }));
  ok('K1 the 12.12/13.12 case: standby candidate 20 min old, cert fine on the user port -> S proposed, NOT dead, not dropped', kinds.includes('S:new9.brandx.net') && n.localCands.includes(cand) && n.deadLids.size === 0, kinds.join()); }
{ const cand = mkC({ tlsBadAt: Date.now() - 20 * MIN, tlsTries: 1 }); const { n, kinds } = await tickWith(cand, tvOf({ 26581: { ok: false, code: 'CERT_HAS_EXPIRED' } }));
  ok('K2 real cert error but only 2 checks so far (< 3 tries) -> still waiting, not dead', !kinds.includes('S:new9.brandx.net') && n.localCands.includes(cand) && n.deadLids.size === 0, 'tries ' + cand.tlsTries); }
{ const cand = mkC({ tlsBadAt: Date.now() - 20 * MIN, tlsTries: 3 }); const { n } = await tickWith(cand, tvOf({ 26581: { ok: false, code: 'CERT_HAS_EXPIRED' } }));
  ok('K3 real cert error, >= 3 checks over >= 15 min -> candidate dropped (host penalised) as before', !n.localCands.includes(cand), 'cands ' + n.localCands.length); }
{ const cand = mkC({ tlsBadAt: Date.now() - 60 * MIN, tlsTries: 9 }); const { n } = await tickWith(cand, tvOf({ 26581: { ok: null, code: 'ECONNRESET' } }));
  ok('K4 user port silent for an hour (soft) -> NOT dropped / not dead (before: dead after 15 min)', n.localCands.includes(cand) && n.deadLids.size === 0); }
// ===== R: revive =====
const reviveSim = async ({ why = 'new instance player TLS not browser-trusted: TLS verify ERR_SSL_WRONG_VERSION_NUMBER', hz = 6, probe = sbH, tv = tvOf({ 26581: { ok: true } }), tries = 0 } = {}) => {
  const { c, n } = mkNode(tv); const lid = LID(0); c.st.hz[lid] = NOW + hz * 3600; c.chain.replyFromHost = async () => ({ Account: 'rHost', hash: 'RH', Memos: [] });
  n.replyInfoFn = () => ({ ok: true, host: 'rHost', instance: { domain: 'n0.brand0.net', user_port: 26581, gp_tcp_port: 36715 } }); n.probe = async () => probe;
  n.deadLids.add(lid); n.deadMeta = { [lid]: { why, at: Date.now() - H } }; if (tries) (n.reviveN ||= new Map()).set(lid, tries);
  n.penalty.noteLoss(H20(0), { why: 'x' }); await n.reviveTick(); return { n, lid, st: [...(n.reviveState || new Map()).values()][0] }; };
{ const { n, lid, st } = await reviveSim(); ok('R1 lease marked dead for a failed bring-up, instance is alive (standby) and the host cert is ok -> REVIVED (no longer dead, candidate again, health shows it)',
    !n.deadLids.has(lid) && n.localCands.some(c => c.host === 'n0.brand0.net' && c.revived) && st.result === 'REVIVED' && n.selfhealStatus().bringUp.revive[0].result === 'REVIVED', st && st.result);
  ok('R1b host penalty of the false mark undone', n.penalty.score(H20(0)) === 0); }
{ const { n, lid, st } = await reviveSim({ why: 'host refused our extend (evnExtendError), host-side expiry ~x' }); ok('R2 other dead reasons (host refused our extend) are never revived', n.deadLids.has(lid) && !st); }
{ const { n, lid, st } = await reviveSim({ hz: 1 }); ok('R3 less than 2 h prepaid left -> not revived', n.deadLids.has(lid) && /less than 2 h/.test(st.result), st.result); }
{ const { n, lid, st } = await reviveSim({ probe: null }); ok('R4 instance does not answer -> stays dead, reason in /health', n.deadLids.has(lid) && /does not answer/.test(st.result), st.result); }
{ const { n, lid, st } = await reviveSim({ tv: tvOf({ 26581: { ok: false, code: 'CERT_HAS_EXPIRED' } }) }); ok('R5 instance alive but host cert really bad -> stays dead', n.deadLids.has(lid) && /still not ok/.test(st.result), st.result); }
{ const { n, lid, st } = await reviveSim({ tries: 6 }); ok('R6 bounded: after reviveMax (6) tries no more', n.deadLids.has(lid) && /gave up/.test(st.result), st.result); }
{ const { n, lid } = await reviveSim({ probe: { pub: 'AB', state: 'mesh' } }); ok('R7 instance already in a mesh (not standby) is not touched', n.deadLids.has(lid)); }
{ const { n, lid } = await reviveSim(); n.reviveAt = Date.now() + 5 * MIN; n.deadLids.add(lid); n.deadMeta[lid] = { why: 'new instance never answered', at: 1 }; await n.reviveTick(); ok('R8 rate limit: reviveTick runs at most every 10 min', n.deadLids.has(lid)); }

writeFileSync(new URL('./results-t2844-zv.json', import.meta.url), JSON.stringify({ fails, results }, null, 1));
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
