// t2249 captain no-extend node 12 takeme2 tests (offline; nothing submitted). Harness copied from t2247-link.test.mjs.
import { createHash, generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net } from '../src/net.mjs';
import { LeaseOps, edPubKeyObject, pendDigest, extendRefused, AVOID_T2230 } from '../src/lease-ops.mjs';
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
// ===== t2230: a never-joined / refused lease is DEAD, not live; replacement only within hook MXN 7; one A in flight =====
const SBPOL = { renewAtS: 43200, momMax: 24, maxReplacePerDay: 6, degraded: true, liv: 21600, dst: 43200, prb: 86400, standby: 2, maxNodes: 5, target: 5, acquire: true, autoReplace: true };
function seven(c, n = 7) { c.st.rows = [...Array(n).keys()].map(i => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i }));
  for (const r of c.st.rows) c.st.hz[r.lid] ??= NOW + 20 * 3600; c.nodes.forEach(n => { n.chain.hookParams = async () => ({ PPC: 0.011, DCP: 3, MXM: 24, MSZ: 3600, AHD: 86400, MXN: 7 }); }); }
import { LinkWatch } from '../src/link-watch.mjs';
const spy = n => { const kinds = []; const op = n.propose.bind(n); n.propose = async (k, ...x) => { kinds.push(k); return op(k, ...x); }; return kinds; };
import { readFileSync } from 'node:fs';
const { CAPTAIN_NO_EXTEND_T2248, captainNoExtend, AVOID_T2248 } = await import('../src/lease-ops.mjs');
const h20 = a => Buffer.from(accountIdOf(a)).toString('hex').toUpperCase();
const V = CAPTAIN_NO_EXTEND_T2248[0], H = CAPTAIN_NO_EXTEND_T2248[1], T = CAPTAIN_NO_EXTEND_T2248[2];
ok('t2249 list has node 12 takeme2 with full 16-hex LID and its host', CAPTAIN_NO_EXTEND_T2248.length === 4 /* t2380: + t2313 node25 FE07D355 */ && T.node === 12 && T.lid === 'B3C3360FA23DA1DA' && T.host === 'rP9EWDmjjtSdkfG4wZeJTqvuHKYY8nLa3W' && T.domain === 'takeme2.runonevernode.cloud');
ok('t2249 AVOID has virtum, host77, takeme2 hosts and flow12', ['rGxiAftATBvdWJ67ZfyexPskA5vWcyDQ6N', 'rJQRAR2ifB6ePdhc5fBsvqpwPazgw8gNok', 'rP9EWDmjjtSdkfG4wZeJTqvuHKYY8nLa3W', 'r4tE21yiiL53tPwkvP8FHvwbXgH38JZxiL'].every(a => AVOID_T2248.has(a)) && AVOID_T2248.size === 5 /* t2380: + node25 host (t2313) */);
// real ledger lease table read 30.11 11:40 Kyiv (table-before.json): exactly 4, 11, 12 match
{ const tb = JSON.parse(readFileSync(new URL('../../table-before.json', import.meta.url), 'utf8'));
  const m = tb.rows.filter(r => captainNoExtend(r)).map(r => r.lid.slice(0, 8)).sort();
  ok('t2249 live table: matched exactly F7A4F97C, F6240768, B3C3360F', m.join() === 'B3C3360F,F6240768,F7A4F97C' && tb.rows.length === 7, m.join());
  const t = tb.rows.find(r => r.lid.startsWith('B3C3360F'));
  ok('t2249 live table: B3C3360F host20 == rP9EWDmjjt… account id', t && t.host20 === h20(T.host) && t.host === T.host); }
ok('t2249 typo safety: takeme2 LID with another host / another LID with takeme2 host -> no match',
  !captainNoExtend({ lid: T.lid + '0'.repeat(48), host20: h20(V.host) }) && !captainNoExtend({ lid: 'FE07D355E418AAB6' + '0'.repeat(48), host20: h20(T.host) }) && !captainNoExtend({ lid: 'B3C3360FA23DA1DB' + '0'.repeat(48), host20: h20(T.host) }));
ok('t2249 the four extended live LIDs never match any listed host', ['F7EDE82CD9FCB5C5', 'FE07D355E418AAB6', 'FA238901B810EDF0', 'FD16127D54B1C56E'].every(l => CAPTAIN_NO_EXTEND_T2248.every(x => !captainNoExtend({ lid: l + '0'.repeat(48), host20: h20(x.host) }))));
const setup = () => { const c = cluster({ policy: SBPOL }); seven(c);
  c.st.rows[3] = { ...c.st.rows[3], lid: V.lid + 'A'.repeat(48), host20: h20(V.host) }; c.st.rows[4] = { ...c.st.rows[4], lid: H.lid + 'B'.repeat(48), host20: h20(H.host) };
  c.st.rows[5] = { ...c.st.rows[5], lid: T.lid + 'C'.repeat(48), host20: h20(T.host) };
  for (const r of c.st.rows) c.st.hz[r.lid] = NOW + 11 * 3600;
  c.nodes.forEach(x => { x.lastTable = c.st.rows; }); return c; };
{ const c = setup(), n = c.nodes[0]; const props = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { props.push([k, b && b.lid]); return op(k, b, ...x); };
  await n.tick(); const eL = props.filter(p => p[0] === 'E').map(p => p[1]);
  ok('t2249 tick: no E for virtum, host77, takeme2', ![3, 4, 5].some(i => eL.includes(c.st.rows[i].lid)), eL.map(l => l.slice(0, 6)).join());
  ok('t2249 tick: the other four leases still get E', [0, 1, 2, 6].every(i => eL.includes(c.st.rows[i].lid)), eL.length + ' E');
  ok('t2249 tick: no A at 7 tokens / MXN 7', !props.some(p => p[0] === 'A'));
  ok('t2249 not dead: deadLids empty, tokens 7 live 4', n.deadLids.size === 0 && n.leaseCounts().tokens === 7 && n.leaseCounts().live === 4, JSON.stringify(n.leaseCounts()));
  ok('t2249 needReplacement false with 7 tokens', (await n.needReplacement([])) === false); }
{ // takeme2 host reputation read fails (null) -> the rep guard would let E through; the captain list still blocks it
  const c = setup(), n = c.nodes[0]; c.nodes.forEach(x => { x.chain.hostRep = async () => null; });
  const props = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { props.push([k, b && b.lid]); return op(k, b, ...x); };
  await n.tick(); ok('t2249 hostRep null: still no E for takeme2', !props.some(p => p[0] === 'E' && p[1] === c.st.rows[5].lid)); }
{ const c = setup(), s2 = c.nodes[2];
  const r5 = await s2.check('E', { lid: c.st.rows[5].lid, mom: 1, lxp: NOW + 600, hz: c.st.hz[c.st.rows[5].lid] });
  const rk = await s2.check('E', { lid: c.st.rows[5].lid, mom: 1, lxp: NOW + 600, hz: c.st.hz[c.st.rows[5].lid], keepalive: true });
  const r2 = await s2.check('E', { lid: c.st.rows[2].lid, mom: 1, lxp: NOW + 600, hz: c.st.hz[c.st.rows[2].lid] });
  ok('t2249 follower check(E) refuses takeme2 (normal and keepalive)', r5.why === 'lease abandoned by owner' && rk.why === 'lease abandoned by owner', r5.why + ' / ' + rk.why);
  ok('t2249 follower check(E) still signs another lease', !!r2.digest, JSON.stringify(r2.why)); }
{ // keepalive: takeme2 most due -> not picked
  const c = setup(), n = c.nodes[0]; for (const r of c.st.rows) c.st.hz[r.lid] = NOW + 20 * 3600; c.st.hz[c.st.rows[5].lid] = NOW + 13 * 3600; c.st.hz[c.st.rows[1].lid] = NOW + 15 * 3600;
  n.chain.liveness = async () => Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 15_000]));
  const props = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { props.push([k, b && b.lid, b && b.keepalive]); return op(k, b, ...x); };
  await n.tick(); const ka = props.filter(p => p[0] === 'E');
  ok('t2249 keepalive skips takeme2 (most due) and picks the next lease', ka.length > 0 && ka.every(p => p[1] !== c.st.rows[5].lid) && ka.some(p => p[2] && p[1] === c.st.rows[1].lid), JSON.stringify(ka.map(p => [String(p[1]).slice(0, 6), !!p[2]]))); }
{ // after the three lapse (4 tokens): A path runs; picker excludes all three brands + hosts
  const c1 = setup(); c1.st.rows.splice(3, 3); const n1 = c1.nodes[0]; n1.lastTable = c1.st.rows; n1.pickHost = async o => { n1.seenPick = o; return null; }; n1.secrets = { has: () => true, ask: () => {}, sec: {} };
  spy(n1); await n1.tick(); const p = n1.seenPick;
  ok('t2249 after lapse: A path excludes runonevernode.cloud brand + takeme2 host (and virtum, host77, flow12)', !!p && ['node15.evernodebyvirtum.xyz', 'host77.evrnode.fun', 'takeme2.runonevernode.cloud'].every(d => p.leasedBrands.includes(d))
    && [V.host, H.host, T.host, 'r4tE21yiiL53tPwkvP8FHvwbXgH38JZxiL'].every(a => p.penalty.blocked(a)) && p.leasedBrands.map(brandOf).includes('runonevernode.cloud'), JSON.stringify(p && p.leasedBrands)); }
console.log(`\nt2249-noext: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);
