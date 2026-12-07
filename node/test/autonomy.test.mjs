// t2147 autonomy options 1+2, node side: policy helpers + LeaseOps integration (offline: in-process mesh, fake chain, fake relayer; nothing submitted).
import { createHash, generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net } from '../src/net.mjs';
import { LeaseOps, edPubKeyObject, pendDigest } from '../src/lease-ops.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
import { brandOf, extendPlan, extendVerdict, AcqBudget, HostPenalty, hostFilter, degradedState, pendingTarget, standbyVerdict } from '../src/autonomy-policy.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// ---------- unit ----------
ok('brandOf: host125.evrnode.fun -> evrnode.fun, x.y.co.uk -> y.co.uk, IP stays', brandOf('host125.evrnode.fun') === 'evrnode.fun' && brandOf('host71.EVRNODE.fun:443') === 'evrnode.fun' && brandOf('a.y.co.uk') === 'y.co.uk' && brandOf('1.2.3.4') === '1.2.3.4');
{ const pen = new HostPenalty(); pen.noteLoss('rBURN', { leasedAtS: Date.now() / 1000 - 3600 });
  const hs = [{ address: 'r1', domain: 'host71.evrnode.fun' }, { address: 'r2', domain: 'n1.other.net' }, { address: 'rBURN', domain: 'x.burn.io' }, { address: 'r3', domain: 'host9.evrnode.fun' }];
  const f = hostFilter(hs, { leasedBrands: ['host125.evrnode.fun'], penalty: pen });
  ok('hostFilter: no second evrnode.fun lease, penalised host out', f.length === 1 && f[0].address === 'r2', f.map(h => h.address).join()); }
ok('extendPlan: left 13 h > renewAt 12 h -> not due', !extendPlan({ hz: 1000 + 13 * 3600, now: 1000, ahd: 86400, mxm: 24, renewAtS: 43200, momMax: 24 }).due);
{ const p = extendPlan({ hz: 1000 + 11 * 3600, now: 1000, ahd: 86400, mxm: 24, renewAtS: 43200, momMax: 24 }); ok('extendPlan: left 11 h -> MOM 13 (fills the 24 h AHD window)', p.due && p.mom === 13, JSON.stringify(p)); }
{ const p = extendPlan({ hz: 1000 + 600, now: 1000, ahd: 7200, mxm: 1, renewAtS: 1500, momMax: 1 }); ok('extendPlan: legacy params (AHD 2 h, MXM 1) -> MOM 1', p.due && p.mom === 1); }
ok('extendVerdict: tecHOOK_REJECTED = dead, tesSUCCESS = ok, telINSUF = retry', extendVerdict({ engine_result: 'tecHOOK_REJECTED' }) === 'dead' && extendVerdict({ engine_result: 'tesSUCCESS' }) === 'ok' && extendVerdict({ engine_result: 'telINSUF_FEE_P' }) === 'retry');
{ const b = new AcqBudget({ maxAcquirePerDay: 2, maxReplacePerDay: 6 }); b.note('grow'); b.note('grow');
  ok('AcqBudget: growth cap 2 reached, replacements still allowed (own cap 6)', !b.allowed('grow') && b.allowed('repl'));
  for (let i = 0; i < 6; i++) b.note('repl'); ok('AcqBudget: 6 replacements per day -> 7th refused', !b.allowed('repl'));
  const l = new AcqBudget({ maxAcquirePerDay: 2, maxReplacePerDay: 0 }); l.note('repl'); l.note('repl'); ok('AcqBudget legacy (maxReplacePerDay 0): one shared budget', !l.allowed('grow') && !l.allowed('repl')); }
{ const dir = mkdtempSync(join(tmpdir(), 'pen-')), file = join(dir, 'p.json'), now = 2e9;
  const p = new HostPenalty({ file }); ok('HostPenalty: a lease that lived 10 days is no burn', p.noteLoss('rA', { leasedAtS: now - 10 * 86400, nowS: now }) === false && !p.blocked('rA', now));
  p.noteLoss('rB', { leasedAtS: now - 3600, nowS: now }); ok('HostPenalty: early loss -> blocked 3 days, then allowed', p.blocked('rB', now + 86400) && !p.blocked('rB', now + 4 * 86400));
  p.noteLoss('rB', { leasedAtS: now + 5 * 86400 - 60, nowS: now + 5 * 86400 }); const q = new HostPenalty({ file });
  ok('HostPenalty: 2 early losses in 30 days -> banned; persisted across restart', q.blocked('rB', now + 20 * 86400) && q.score('rB', now + 6 * 86400) === 2); }
{ const roster = { keys: [0, 1, 2, 3, 4].map(slot => ({ slot, pubHex: 'K' + slot })), M: 3, pending: [{ slot: 2, pubHex: 'Q2', at: 100 }] }, now = 20000;
  const d1 = degradedState({ vt: { 0: now - 60, 1: now - 100, 2: now - 200 }, roster, now }), d2 = degradedState({ vt: { 0: now - 60, 1: now - 9000 }, roster, now });
  ok('degradedState: 3 fresh = normal (need M), 1 fresh = degraded (need 1)', !d1.degraded && d1.need === 3 && d2.degraded && d2.need === 1 && d2.liveK === 1);
  ok('pendingTarget: slot 1 dead >= DST and no pending -> 1; slot 2 has a live pending key -> skipped', pendingTarget({ vt: { 0: now - 60, 1: now - 9000, 0x12: now - 30 }, roster, now }) === 1);
  ok('pendingTarget: all alive -> none', pendingTarget({ vt: { 0: now, 1: now, 2: now, 3: now, 4: now }, roster: { ...roster, pending: [] }, now }) === null); }
ok('standbyVerdict: matching /health = ok, silent < 20 min = wait, > 20 min = failed', standbyVerdict({ pub: 'ED01', at: 0 }, { pub: 'ed01' }, { nowMs: 1 }) === 'ok' && standbyVerdict({ at: 0 }, null, { nowMs: 60_000 }) === 'wait' && standbyVerdict({ at: 0 }, null, { nowMs: 21 * 60_000 }) === 'failed');
// ---------- LeaseOps integration ----------
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', P20 = accountIdOf(POOL);
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [mk(), mk(), mk(), mk(), mk(), mk()];
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const uri = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex'); };
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase();
const NOW = 848_000_000;
const NEWPOL = { collectMs: 60, renewAtS: 43200, momMax: 24, maxReplacePerDay: 6, degraded: true, liv: 3600, dst: 7200, prb: 86400 };
function cluster({ policy = {}, vt = null, engine = 'tesSUCCESS', down = [] } = {}) {
  const st = { now: NOW, E: 7, T: NOW - 90_000, roster: KEYS.slice(0, 5).map((k, i) => ({ slot: i, pubHex: k.pubHex })), pending: [],
    rows: [0, 1, 2, 3, 4].map(i => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i })),
    hz: Object.fromEntries([0, 1, 2, 3, 4].map(i => [LID(i), NOW + (i === 2 ? 11 * 3600 : 20 * 3600)])) };   // only lease 2 is inside the 12 h renew window
  const dom = Object.fromEntries(st.rows.map((r, i) => [r.host20, i === 0 ? 'host125.evrnode.fun' : 'n' + i + '.brand' + i + '.net']));
  const chain = { txResult: async () => ({ validated: true, result: 'tecHOOK_REJECTED', hookReturn: 'LEASE: E: lease URIToken not found (expired?)' }), now: async () => st.now, roster: async () => ({ keys: st.roster, M: 3, N: 5, E: st.E, T: st.T, RLT: 86400, pending: st.pending, P: 0, u: 0 }), table: async () => st.rows,
    prepaid: async lid => st.hz[lid] ?? 0, token: async () => ({ Owner: POOL, URI: uri(0.001) }), spentToday: async () => 0,
    hookParams: async () => ({ PPC: 0.011, DCP: 3, MXM: 24, MSZ: 3600, AHD: 86400 }), messageKey: async () => null, hostCheck: async () => ({ why: 'mock: host check reached' }),
    hostDomain: async h20 => dom[h20] || dom[String(h20).toUpperCase()] || null,
    liveness: async () => vt || Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 60])) };
  const net = new Net({ latency: 2 }), sent = [];
  for (const d of down) net.down.add(d);
  const peers = KEYS.map((k, id) => ({ id, pub: k.pubHex }));
  const nodes = KEYS.map((key, id) => {
    const view = { join: (i, h) => net.join(i, h), send: (f, t, m) => net.send(f, t, m), broadcast: (f, m) => net.broadcast(f, m), connected: () => [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id)) };
    const relayer = { address: addressOfPub(key.pubHex), prepare: async inv => ({ tx: inv, hash: 'H' + sent.length }), submit: async s => { sent.push({ by: id, inv: s.tx }); return { submitted: true, ok: /^tes/.test(engine), engine_result: engine }; } };
    return new LeaseOps({ id, key, net: view, peers, chain, relayer, pool: POOL, policy: { deadMs: 1e9, loopMs: 1e9, bridgeDelayMs: 1e9, resendMs: 1e9, ...policy },
      settings: { v: 3, peers: KEYS.slice(0, 5).map((k, i) => ({ id: i, host: 'h' + i, port: 4000 + i, pub: k.pubHex })), candidates: [] }, probe: async () => null, push: async () => 'ok', onEnvelope: () => {} });
  });
  return { st, nodes, sent, net, dom };
}
const params = inv => Object.fromEntries(inv.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString(), p.HookParameter.HookParameterValue]));
const nsig = inv => Object.keys(params(inv)).filter(n => /^S[0-4]$/.test(n)).length;
{ const c = cluster({ policy: NEWPOL }); await c.nodes[0].tick(); await sleep(200);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('long early renew: only the lease inside the 12 h window is extended, MOM 13 (fills AHD 24 h), all 5 signatures included (liveness)', e.length === 1 && params(e[0].inv).LID === LID(2) && params(e[0].inv).MOM === '0D' && nsig(e[0].inv) === 5, e.map(x => params(x.inv).MOM + '/' + nsig(x.inv)).join()); }
{ const c = cluster({ policy: { ...NEWPOL, rejReadGapMs: 5 }, engine: 'tecHOOK_REJECTED' }); await c.nodes[0].tick(); await sleep(400);
  const n0 = c.nodes[0]; ok('first tecHOOK_REJECTED on an extend with a PERMANENT reason (t2651: token gone) -> lease marked DEAD at once (counted as doomed, backoff cleared)', n0.deadLids.has(LID(2)) && n0.doomedLids().has(LID(2)) && n0.acqBackoff === 0);
  n0.done.clear(); n0.props.clear(); const before = c.sent.length; await n0.tick(); await sleep(200);
  ok('dead lease is never extended again (no repeated Invokes)', c.sent.slice(before).filter(s => params(s.inv).LID === LID(2)).length === 0, String(c.sent.length - before));
  const why = (await c.nodes[1].check('E', { lid: LID(2), mom: 1, lxp: NOW + 600, hz: NOW + 11 * 3600 })).why;
  ok('follower that saw nothing still signs, the coordinator (which saw the reject) does not', !why && (await n0.check('E', { lid: LID(2), mom: 1, lxp: NOW + 600, hz: NOW + 11 * 3600 })).why === 'lease marked dead or doomed (low rep / let-lapse)' /* t2380/t2313 wording */); }
{ const old = Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 4 * 3600]));   // healthy cluster, last M-signed op 4 h ago (> LIV/2 = 3 h)
  const c = cluster({ policy: { ...NEWPOL, liv: 21600 }, vt: old }); c.st.hz[LID(2)] = NOW + 20 * 3600; await c.nodes[0].tick(); await sleep(200);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('KEEPALIVE: no lease due, but liveness older than LIV/2 -> one M-signed extend of the most-due lease (keeps the 1-signer mode closed)', e.length === 1 && nsig(e[0].inv) >= 3 && parseInt(params(e[0].inv).MOM, 16) >= 1, e.map(x => params(x.inv).LID.slice(0, 6) + '/' + params(x.inv).MOM).join()); }
{ const stale = Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 5 * 3600]));
  const off = cluster({ policy: {}, vt: stale, down: [1, 2, 3, 4] }); await off.nodes[0].tick(); await sleep(200);
  ok('old policy, 4 of 5 nodes dead -> nothing happens (the deadlock of 24-25.11)', off.sent.length === 0);
  const c = cluster({ policy: NEWPOL, vt: stale, down: [1, 2, 3, 4] }); await c.nodes[0].tick(); await sleep(200);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('DEGRADED: lone live node coordinates and extends with 1 signature (lease v4 accepts it under DDC)', c.nodes[0].degr?.degraded && e.length === 1 && nsig(e[0].inv) === 1, JSON.stringify(c.sent.map(s => params(s.inv).LOP || params(s.inv).OP))); }
{ const vt = { 0: NOW - 60, 1: NOW - 5 * 3600, 2: NOW - 5 * 3600, 3: NOW - 5 * 3600, 4: NOW - 5 * 3600 };
  const c = cluster({ policy: { ...NEWPOL, extend: false }, vt, down: [1, 2, 3, 4] }); await c.nodes[0].tick(); await sleep(200);
  const q = c.sent.find(s => params(s.inv).NPD === '01');
  const p = q ? params(q.inv) : {}, s0 = q ? Buffer.from(p.S0, 'hex') : null;
  const okSig = q && edVerify(null, pendDigest(P20, 1, KEYS[5].pubHex, 0), edPubKeyObject(KEYS[0].pubHex), s0.subarray(1));
  ok('DEGRADED: live spare peer 5 becomes PENDING key of dead slot 1 (OP N + NPD, 1 valid signature, counter 0)', q && p.NSL === '01' && p.NKY === KEYS[5].pubHex && okSig, JSON.stringify(p).slice(0, 120)); }
{ const c = cluster({ policy: { ...NEWPOL, standby: 2, acquire: true, autoReplace: true } });
  const brandWhy = (await c.nodes[1].check('A', { host: addressOfPub(KEYS[5].pubHex), lxp: NOW + 600, p: {} })).why;
  c.dom[accountIdOf(addressOfPub(KEYS[5].pubHex)).toString('hex').toUpperCase()] = 'host71.evrnode.fun';
  const brandWhy2 = (await c.nodes[1].check('A', { host: addressOfPub(KEYS[5].pubHex), lxp: NOW + 600, p: {} })).why;
  ok('follower refuses an acquire on a second host of the same brand (host71 next to host125.evrnode.fun)', /brand already leased/.test(brandWhy2 || '') && !/brand/.test(brandWhy || ''), brandWhy + ' | ' + brandWhy2); }
const pass = results.filter(r => r.pass).length;
writeFileSync(new URL('./results-autonomy.json', import.meta.url), JSON.stringify({ test: 'autonomy t2147', pass, total: results.length, results }, null, 1));
console.log(`autonomy: ${pass}/${results.length} passed`); process.exitCode = fails ? 1 : 0; setTimeout(() => process.exit(process.exitCode), 50);
