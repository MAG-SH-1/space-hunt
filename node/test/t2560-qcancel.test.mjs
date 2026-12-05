// t2147 autonomy options 1+2, node side: policy helpers + LeaseOps integration (offline: in-process mesh, fake chain, fake relayer; nothing submitted).
import { createHash, generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net } from '../src/net.mjs';
import { LeaseOps, edPubKeyObject, pendDigest, extendRefused, AVOID_T2230, qCancelDigest, qCancelInvoke } from '../src/lease-ops.mjs';
import { mainnetKind } from '../src/relayer.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
import { brandOf, extendPlan, extendVerdict, AcqBudget, HostPenalty, hostFilter, degradedState, pendingTarget, standbyVerdict } from '../src/autonomy-policy.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
  const chain = { now: async () => st.now, roster: async () => ({ keys: st.roster, M: 3, N: 5, E: st.E, T: st.T, RLT: 86400, pending: st.pending, P: 0, u: 0 }), table: async () => st.rows,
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
const HOSTR = addressOfPub(KEYS[5].pubHex), LTK = 'AB'.repeat(32);

// ===== t2560 mini-B: live cluster cancels a pending captain restore request (lease v5q QOP C) =====
const T1 = NOW - 600;
const withQ = (c, qp) => c.nodes.forEach(n => { n.chain.qPending = async () => qp; });
// 1 digest + invoke shape matches the hook (SHEVR-LEASEQC | pool20 | t1 BE)
{ const d = qCancelDigest(P20, T1), u = Buffer.alloc(4); u.writeUInt32BE(T1);
  ok('qCancelDigest = sha512h(SHEVR-LEASEQC|pool20|t1)', d.equals(createHash('sha512').update(Buffer.concat([Buffer.from('SHEVR-LEASEQC'), P20, u])).digest().subarray(0, 32)));
  const inv = qCancelInvoke({ pool: POOL, relayer: 'rX', sigs: [{ index: 0, sigHex: 'AA'.repeat(64) }, { index: 0x10, sigHex: 'BB'.repeat(64) }, { index: 3, sigHex: 'CC'.repeat(64) }] });
  const pp = params(inv);
  ok('qCancelInvoke: LOP=Q QOP=C, pending-key sigs dropped, S = keyIndex+sig', pp.LOP === '51' && pp.QOP === '43' && pp.S0 === '00' + 'AA'.repeat(64) && pp.S1 === '03' + 'CC'.repeat(64) && !pp.S2, JSON.stringify(Object.keys(pp))); }
// 2 no pending Q1 -> nothing proposed
{ const c = cluster({ policy: NEWPOL }); withQ(c, null); await c.nodes[0].tick(); await sleep(150);
  ok('no QP on ledger -> no cancel', !c.sent.some(s => params(s.inv).LOP === '51')); }
// 3 pending Q1, cluster alive -> coordinator collects >= M signatures and relays one QOP C
{ const c = cluster({ policy: NEWPOL }); withQ(c, { t1: T1, epoch: 0 }); await c.nodes[0].tick(); await sleep(300);
  const q = c.sent.filter(s => params(s.inv).LOP === '51');
  const pp = q[0] && params(q[0].inv); const sk = pp ? Object.keys(pp).filter(n => /^S[0-4]$/.test(n)) : [];
  const d = qCancelDigest(P20, T1);
  const sigsOk = sk.length >= 3 && sk.every(n => { const ki = parseInt(pp[n].slice(0, 2), 16); return edVerify(null, d, edPubKeyObject(KEYS[ki].pubHex), Buffer.from(pp[n].slice(2), 'hex')); });
  ok('pending Q1 + live cluster -> exactly one QOP C relayed with >= 3 valid roster signatures', q.length === 1 && pp.QOP === '43' && sigsOk, 'n=' + q.length + ' sigs=' + sk.length);
  ok('relayed cancel is an allowed mainnet kind Q for the relayer policy', mainnetKind({ ...q[0].inv, NetworkID: 21337, Fee: '20' }, { url: 'https://xahau.network', pool: POOL, maxFeeDrops: 250000 }) === 'Q'); }
// 4 follower refuses when the ledger shows a different t1 (stale / forged proposal)
{ const c = cluster({ policy: NEWPOL }); withQ(c, { t1: T1, epoch: 0 }); const r = await c.nodes[1].check('X', { t1: T1 + 5 });
  ok('check(X) refuses a t1 that is not the ledger QP', !r.digest && /no pending Q1/.test(r.why), r.why); }
// 5 mesh below M (cluster really dying) -> no cancel, restore may proceed
{ const c = cluster({ policy: NEWPOL, down: [1, 2, 3, 4, 5] }); withQ(c, { t1: T1, epoch: 0 }); const r = await c.nodes[0].check('X', { t1: T1 });
  ok('check(X) refuses when the mesh is below roster M', !r.digest && /below roster M/.test(r.why), r.why); }
// 6 kill switch
{ const c = cluster({ policy: { ...NEWPOL, qCancel: false } }); withQ(c, { t1: T1, epoch: 0 }); await c.nodes[0].tick(); await sleep(150);
  ok('ops.qCancel=false -> no cancel', !c.sent.some(s => params(s.inv).LOP === '51')); }
// 7 relayer policy edge cases
{ const pol = { url: 'https://xahau.network', pool: POOL, maxFeeDrops: 250000 }, P = (n, v) => ({ HookParameter: { HookParameterName: Buffer.from(n).toString('hex').toUpperCase(), HookParameterValue: v } });
  const base = { TransactionType: 'Invoke', Account: 'rX', Destination: POOL, NetworkID: 21337, Fee: '20' }, S = i => P('S' + i, '0' + i + 'AB'.repeat(64));
  ok('relayer: QOP C with 2 sigs refused', mainnetKind({ ...base, HookParameters: [P('LOP', '51'), P('QOP', '43'), S(0), S(1)] }, pol) === null);
  ok('relayer: QOP 1 (captain request) never relayed by nodes', mainnetKind({ ...base, HookParameters: [P('LOP', '51'), P('QOP', '31'), S(0), S(1), S(2)] }, pol) === null);
  ok('relayer: QOP C with an extra param refused', mainnetKind({ ...base, HookParameters: [P('LOP', '51'), P('QOP', '43'), P('HST', 'AA'.repeat(20)), S(0), S(1), S(2)] }, pol) === null);
  ok('relayer: QOP C to another account refused', mainnetKind({ ...base, Destination: 'rOther', HookParameters: [P('LOP', '51'), P('QOP', '43'), S(0), S(1), S(2)] }, pol) === null);
  ok('relayer: qCancel=false policy refuses', mainnetKind({ ...base, HookParameters: [P('LOP', '51'), P('QOP', '43'), S(0), S(1), S(2)] }, { ...pol, qCancel: false }) === null); }
// 8 heartbeat: lease liveness keepalive still fires (restorers read L'V); unchanged t2147 path
{ const c = cluster({ policy: { ...NEWPOL, extend: true, liv: 3600 }, vt: Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 3000])) }); withQ(c, null);
  c.st.hz = Object.fromEntries(c.st.rows.map(r => [r.lid, NOW + 20 * 3600])); await c.nodes[0].tick(); await sleep(300);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('heartbeat: stale LV (> LIV/2) -> keepalive extend with >= 3 signatures (refreshes LV for restorers)', e.length === 1 && nsig(e[0].inv) >= 3, 'n=' + e.length); }
console.log(fails ? 'FAILS ' + fails : 'ALL OK', results.length);
process.exit(fails ? 1 : 0);
