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
// ===== t2228: decision delays cut (captain t2228u) =====
const DEGR_VT = { 0: NOW - 60, 1: NOW - 99_999, 2: NOW - 99_999, 3: NOW - 99_999, 4: NOW - 99_999 };   // only slot 0 signed recently -> DEGRADED
const LIVEPOL = { renewAtS: 43200, momMax: 24, maxReplacePerDay: 6, degraded: true, liv: 21600, dst: 43200, prb: 86400 };   // live v31..v35 ops: no collectMs
{ const c = cluster({ policy: { ...LIVEPOL, degradedCollectMs: 0 }, vt: DEGR_VT }); await c.nodes[0].tick(); await sleep(200);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('t2220 behaviour reproduced: degraded + no collect -> E relayed with 1 signature (keeps the cluster degraded, DAQ cap applies)', e.length === 1 && nsig(e[0].inv) === 1, e.map(x => nsig(x.inv)).join()); }
{ const c = cluster({ policy: LIVEPOL, vt: DEGR_VT }); await c.nodes[0].tick(); await sleep(300);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('t2228: degraded + live signers -> E waits (<= 4 s) and carries >= M signatures = normal mode', e.length === 1 && nsig(e[0].inv) >= 3, e.map(x => nsig(x.inv)).join()); }
{ const c = cluster({ policy: LIVEPOL, vt: DEGR_VT, down: [1, 2, 3, 4, 5] }); const t0 = Date.now(); await c.nodes[0].tick(); await sleep(4300);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('t2228: degraded and no live signer -> relays alone (1 signature), no extra wait beyond the window', e.length === 1 && nsig(e[0].inv) === 1 && Date.now() - t0 < 6000, e.map(x => nsig(x.inv)).join()); }
// A relay results (maybeRelay direct; offline)
const HOSTR = addressOfPub(KEYS[5].pubHex), LTK = 'AB'.repeat(32);
function aProp(n, { sigs = 3, M = 3 } = {}) { const roster = { keys: KEYS.slice(0, 5).map((k, i) => ({ slot: i, pubHex: k.pubHex })), M: 3 };
  const p = { kind: 'A', b: { host: HOSTR, lxp: NOW + 600, p: { ltk: LTK } }, digest: Buffer.alloc(32), memo: { memo: { Memo: { MemoData: '00' } } }, sigs: new Map(), M, roster, at: Date.now() - 10_000, at0: Date.now() - 10_000, akind: 'grow' };
  for (let i = 0; i < sigs; i++) p.sigs.set(i, '00'.repeat(64)); const k = 'A:' + HOSTR + ':' + (NOW + 600); n.props.set(k, p); return k; }
function solo(engine, txr = null, pf = null) { const sent = [];
  const chain = { roster: async () => ({ keys: [], M: 3 }), txResult: txr };
  const relayer = { address: addressOfPub(KEYS[0].pubHex), prepare: async inv => ({ tx: inv, hash: 'HASH' + sent.length }), submit: async s => { sent.push(s.tx); return { submitted: true, ok: /^(tes|terQUEUED)/.test(engine), engine_result: engine }; } };
  const view = { join: () => {}, send: () => {}, broadcast: () => {}, connected: () => [1, 2, 3, 4] };
  const n = new LeaseOps({ id: 0, key: KEYS[0], net: view, peers: KEYS.map((k, id) => ({ id, pub: k.pubHex })), chain, relayer, pool: POOL, policy: { loopMs: 1e9, resendMs: 1e9, pendingFile: pf } });
  return { n, sent }; }
{ const { n, sent } = solo('tecHOOK_REJECTED'); const k = aProp(n); await n.maybeRelay(k);
  ok('t2228/t1758: tecHOOK_REJECTED A -> NO 20-min pending, host skipped, backoff 0, ledger reason queued', sent.length === 1 && n.pending === null && n.skipped(HOSTR) && n.acqBackoff === 0 && n.acqCheck && n.acqCheck.host === HOSTR);
  ok('t2228: the skipped host is also hidden from the picker (hostFilter penalty wrapper)', hostFilter([{ address: HOSTR, domain: 'a.x.io' }, { address: 'rOther', domain: 'b.y.io' }], { penalty: n.pickPenalty() }).map(h => h.address).join() === 'rOther');
  n.onAcqResult(n.acqCheck, { validated: true, result: 'tecHOOK_REJECTED', hookReturn: 'LEASE: degraded: acquire cap DAQ per day reached' });
  ok('t2228: DAQ reason -> degraded-only cap until next 00:00 UTC (A with < M sigs blocked, normal-mode A allowed)', n.capActive(false) && !n.capActive(true) && new Date(n.capBlock.until).getUTCHours() === 0); }
{ const { n, sent } = solo('tesSUCCESS'); n.capBlock = { until: Date.now() + 3600_000, degradedOnly: true, why: 'DAQ' }; const k = aProp(n, { sigs: 1, M: 1 }); n.props.get(k).at = 0; await n.maybeRelay(k);
  ok('t2228: DAQ cap active and only 1 signature -> A NOT relayed (fee saved), retry later', sent.length === 0 && n.acqBackoff > Date.now() + 9 * 60_000); }
{ const { n, sent } = solo('tesSUCCESS'); const k = aProp(n); await n.maybeRelay(k);
  ok('t2228: tesSUCCESS A -> pending (wait for the host reply), 5 min reply timeout by default', sent.length === 1 && n.pending && n.pending.host === HOSTR && n.policy.replyTimeoutMs === 5 * 60_000); }
{ const dir = mkdtempSync(join(tmpdir(), 'pend-')), pf = join(dir, 'acq-pending.json');
  const a = solo('terQUEUED', null, pf); const k = aProp(a.n); await a.n.maybeRelay(k);
  const b = solo('tesSUCCESS', null, pf);
  ok('t2228: in-flight A survives a restart (pending file) -> no 2nd A while the host may still reply', b.n.pending && b.n.pending.reqHash === a.n.pending.reqHash); }
{ let res = { validated: true, result: 'tecHOOK_REJECTED', hookReturn: 'LEASE: degraded: acquire cap DAQ per day reached' };
  const { n } = solo('terQUEUED', async () => res); n.chain.now = async () => NOW; n.chain.liveness = null; n.isCoord = async () => true; n.chain.table = async () => []; n.policy.extend = false; n.policy.autoReplace = false;
  n.setPending({ host: HOSTR, reqHash: 'Q1', at: Date.now() }); await n.tick();
  ok('t2228: queued A that fails on the ledger (terQUEUED -> tecHOOK_REJECTED, as 16:07 UTC) -> pending cleared at the next tick, host skipped, cap noted', n.pending === null && n.skipped(HOSTR) && n.capBlock && /DAQ/.test(n.capBlock.why)); }
{ const { n } = solo('tesSUCCESS'); ok('t2228: retry below maxLeases 60 s; recover 2 min; verify 10 min; doom 2 min; fast tick 15 s; boot tick 10 s',
  n.acqBackoffMs() === 60_000 && n.policy.recoverMs === 120_000 && n.policy.verifyMs === 600_000 && n.policy.doomMs === 120_000 && n.policy.fastMs === 15_000 && n.policy.bootTickMs === 10_000); }
{ const { n } = solo('tesSUCCESS'); let runs = 0, inside = 0, maxIn = 0; n.tick = async () => { runs++; inside++; maxIn = Math.max(maxIn, inside); await sleep(50); inside--; return []; };
  n.runTick(); n.runTick(); n.runTick(); await sleep(120); ok('t2228: ticks never overlap (busy guard: no 2 A from 2 ticks)', runs === 1 && maxIn === 1); }
{ const c = cluster({ policy: NEWPOL }); const n0 = c.nodes[0]; const h20 = c.st.rows[2].host20; n0.pending = { host: (await import('../src/xahau.mjs')).addressOfId(Buffer.from(h20, 'hex')), reqHash: 'R', at: Date.now() };
  n0.chain.replyFor = async () => null; await n0.tick(); await sleep(200);
  ok('t2228b: no extend of a lease whose host has not answered our acquire yet (no evnExtendError fee)', c.sent.filter(s => params(s.inv).LOP === '45').length === 0); }
console.log(JSON.stringify({ test: 't2228-timing', pass: results.filter(r => r.pass).length, fail: fails }));
writeFileSync(new URL('./results-t2228.json', import.meta.url), JSON.stringify(results, null, 1));
process.exit(fails ? 1 : 0);
