// t2247 link-stability rule tests (offline; nothing submitted). Harness copied from t2230-dead-lease.test.mjs.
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
const S = 1000, MIN = 60 * S, T0 = 1_800_000_000_000;
const full = ids => new Map(ids.map(i => [i, ids.filter(j => j !== i)]));
// views with pair(s) dropped: drop = [[a,b], ...] (both sides lose each other)
const views = (ids, drop = []) => { const m = full(ids); for (const [a, b] of drop) { m.set(a, m.get(a).filter(x => x !== b)); m.set(b, m.get(b).filter(x => x !== a)); } return m; };
const IDS = [1, 3, 4, 11, 12, 14, 15];
// run samples every 20 s from t0 to t1, dropping per fn(t)
const run = (w, t0, t1, fn) => { for (let t = t0; t <= t1; t += 20 * S) w.observe(t, views(IDS, fn(t))); return t1; };
// 1 a 5 s gap is ignored (even many of them)
{ const w = new LinkWatch({ now: T0 }); let t = T0;
  for (let i = 0; i < 40; i++) { w.observe(t, views(IDS, [[4, 11]])); w.observe(t + 5 * S, views(IDS)); t += 20 * S; }
  const v = w.verdict(t); ok('t2247 5 s gaps (40 of them in 13 min) do not count: no unstable pair, nothing marked', v.unstable.length === 0 && v.marked === null && w.counted(t).length === 0, JSON.stringify(v.unstable)); }
// 1b a 40 s gap does not count; a 60 s+ gap counts
{ const w = new LinkWatch({ now: T0 }); const end = run(w, T0, T0 + 3 * MIN, t => (t >= T0 + 20 * S && t <= T0 + 60 * S) ? [[4, 11]] : []);
  ok('t2247 gap missing over 40 s of samples does not count', w.counted(end).length === 0);
  const w2 = new LinkWatch({ now: T0 }); const e2 = run(w2, T0, T0 + 3 * MIN, t => (t >= T0 + 20 * S && t <= T0 + 80 * S) ? [[4, 11]] : []);
  ok('t2247 gap missing over 60 s of samples counts once', w2.counted(e2).length === 1); }
// 2 three gaps >= 60 s in 15 min -> unstable; worse endpoint = node that also lost another peer
{ const w = new LinkWatch({ now: T0 });
  const gap = t => { const r = (t - T0) % (4 * MIN); return r >= 20 * S && r <= 100 * S; };
  const end = run(w, T0, T0 + 12 * MIN, t => gap(t) ? ((t - T0) < 4 * MIN ? [[4, 11], [11, 12]] : [[4, 11]]) : []);
  const v = w.verdict(end); const p = v.unstable.find(x => x.a === 4 && x.b === 11);
  ok('t2247 3 gaps of >= 60 s on 4-11 within 15 min -> pair unstable', !!p && p.n >= 3, JSON.stringify(v.unstable));
  ok('t2247 worse endpoint = 11 (also lost 12): marked 11, not 4', v.marked === 11, JSON.stringify(v.scores));
  ok('t2247 never both of a pair: only one host marked', v.marked !== 4); }
// 2b cumulative >= 5 min (one long gap) -> unstable
{ const w = new LinkWatch({ now: T0 }); const end = run(w, T0, T0 + 8 * MIN, t => (t >= T0 + MIN && t <= T0 + 7 * MIN) ? [[4, 11], [11, 14]] : []);
  const v = w.verdict(end); ok('t2247 one gap of 6 min (cum >= 5 min) -> unstable, 11 marked (2 peers lost)', v.unstable.some(x => x.a === 4 && x.b === 11) && v.marked === 11, JSON.stringify(v)); }
// 3 equal pair -> neither
{ const w = new LinkWatch({ now: T0 }); const gap = t => { const r = (t - T0) % (4 * MIN); return r >= 20 * S && r <= 100 * S; };
  const end = run(w, T0, T0 + 12 * MIN, t => gap(t) ? [[4, 11]] : []);
  const v = w.verdict(end); ok('t2247 only 4-11 flaps, both look equal -> pair unstable but NEITHER marked', v.unstable.length === 1 && v.unstable[0].worse === null && v.marked === null, JSON.stringify(v)); }
// 3b two candidates with equal score -> none
{ const w = new LinkWatch({ now: T0 }); const gap = t => { const r = (t - T0) % (4 * MIN); return r >= 20 * S && r <= 100 * S; };
  const end = run(w, T0, T0 + 12 * MIN, t => gap(t) ? [[4, 11], [4, 12], [14, 15], [14, 1]] : []);
  const v = w.verdict(end); ok('t2247 two different worse nodes with equal score -> none marked (no guessing)', v.marked === null, JSON.stringify(v.scores)); }
// 3c old gaps leave the 15 min window
{ const w = new LinkWatch({ now: T0 }); const gap = t => { const r = (t - T0) % (4 * MIN); return r >= 20 * S && r <= 100 * S; };
  run(w, T0, T0 + 12 * MIN, t => gap(t) ? [[4, 11], [11, 12]] : []); const end = run(w, T0 + 12 * MIN + 20 * S, T0 + 30 * MIN, () => []);
  ok('t2247 after 15 min without counted gaps nothing is marked', w.verdict(end).marked === null); }
// 3d persistence: closed gaps survive a restart, open gaps do not; other version ignored
{ const dir = mkdtempSync(join(tmpdir(), 't2247-')), file = join(dir, 'link-watch.json');
  const w = new LinkWatch({ now: T0, file }); const gap = t => { const r = (t - T0) % (4 * MIN); return r >= 20 * S && r <= 100 * S; };
  const end = run(w, T0, T0 + 12 * MIN, t => gap(t) ? [[4, 11], [11, 12]] : []); w.save();
  const w2 = new LinkWatch({ now: end + 10 * S, file }); ok('t2247 restart keeps the closed gaps of the window (no fresh start needed for a real problem)', w2.closed.length === w.closed.length && w2.open.size === 0);
  writeFileSync(file, JSON.stringify({ ver: 'other', closed: w.closed })); const w3 = new LinkWatch({ now: end, file }); ok('t2247 a file of another version is ignored', w3.closed.length === 0);
  const w4 = new LinkWatch({ now: T0 + 2 * 3600_000, file: join(dir, 'none.json') }); ok('t2247 no file -> empty history (window starts at code start)', w4.closed.length === 0 && w4.verdict(T0 + 2 * 3600_000).marked === null); }

// ===== LeaseOps integration =====
// cluster(): ids 0..5, settings peers 0..4, roster = keys 0..4 slots 0..4. Mark node 3 via a stubbed link watch verdict.
const markOn = (n, id) => { n.linkWatch.verdict = () => ({ marked: id, why: 'test', unstable: [{ a: id, b: 4, n: 3, cumMs: 4 * MIN, worse: id }], scores: {} }); };
const spy = n => { const kinds = []; const op = n.propose.bind(n); n.propose = async (k, ...x) => { kinds.push(k); return op(k, ...x); }; return kinds; };
// 4 at MXN 7/7: no A, no N, no B; only a log line
{ const c = cluster({ policy: SBPOL }); seven(c); const n = c.nodes[0]; markOn(n, 3);
  n.pickHost = async () => ({ host: HOSTR, hostKey: 'ED' + '00'.repeat(32), ltk: LTK }); n.secrets = { has: () => true, ask: () => {}, sec: {} };
  const ls = await n.linkState(); ok('t2247 7 tokens / MXN 7: marked host, slotFree false', ls && ls.peer.id === 3 && ls.slotFree === false, JSON.stringify({ t: ls && ls.tokens, m: ls && ls.mxn }));
  const kinds = spy(n); const bs = []; const op3 = n.propose; n.propose = async (k, b, ...x) => { if (k === 'B') bs.push(b.newKey); return op3(k, b, ...x); }; await n.tick(); await n.tick();
  const c0 = cluster({ policy: SBPOL }); seven(c0); const n0 = c0.nodes[0]; n0.pickHost = n.pickHost; n0.secrets = n.secrets; const k0 = spy(n0); await n0.tick(); await n0.tick();
  ok('t2247 at MXN: tick proposes no A and no N; same op kinds as without a mark', !kinds.includes('A') && !kinds.includes('N') && kinds.join() === k0.join(), kinds.join() + ' vs ' + k0.join());
  ok('t2247 at MXN: the (pre-existing) standby B is for spare peer 5, never the marked node 3', bs.every(k => k === KEYS[5].pubHex), bs.length + ' B');
  ok('t2247 at MXN: the marked host is logged as link-unstable, log only', n.events.some(e => /link-unstable host: node 3 .*no replacement: no free lease slot \(7\/7\), log only/.test(e.slice(1).join(' '))));
  ok('t2247 at MXN: needReplacement(replRoster with marked) false', (await n.needReplacement([{ id: 3 }])) === false);
  const chA = await n.check('A', { host: HOSTR, lxp: NOW + 600, p: { ltk: LTK } }); ok('t2247 at MXN: signer check(A) still refuses', !!(chA && chA.why), chA && chA.why); }
// 4b unknown MXN -> not free (fail closed)
{ const c = cluster({ policy: SBPOL }); seven(c, 6); const n = c.nodes[0]; markOn(n, 3); n.chain.hookParams = async () => { throw new Error('rpc down'); };
  const ls = await n.linkState(); ok('t2247 hook params unreadable -> slotFree false', ls && ls.slotFree === false); }
// 5 a reachable marked node is NOT dead: its lease is still extended, it still signs E, no markDead, not in deadRosterPeers
{ const c = cluster({ policy: SBPOL }); seven(c); for (const r of c.st.rows) c.st.hz[r.lid] = NOW + 11 * 3600;   // every lease due
  c.nodes.forEach(x => markOn(x, 3)); const n = c.nodes[0];
  c.nodes.forEach(x => { x.chain.hostDomain = async h20 => { const i = c.st.rows.findIndex(r => r.host20 === h20); return i === 3 ? 'h3' : 'n' + i + '.brand' + i + '.net'; }; });
  n.policy.extPerTick = 99;   // t2651: default is one E per tick (stagger); this test checks the exclusion set, so allow all
  const kinds = spy(n); const props = []; const op2 = n.propose; n.propose = async (k, b, ...x) => { props.push([k, b && b.lid]); return op2(k, b, ...x); };
  await n.tick();
  ok('t2247 marked node 3 not dead: deadRosterPeers empty', (await n.deadRosterPeers(await n.chain.roster())).length === 0);
  ok('t2247 marked node 3: its lease (host h3) is still proposed for E', props.some(([k, lid]) => k === 'E' && lid === LID(3)), JSON.stringify(props.map(p => p[0] + ':' + String(p[1]).slice(0, 6))));
  ok('t2247 marked node 3: no lease marked dead', n.deadLids.size === 0 && c.nodes[3].deadLids.size === 0);
  const ce = await c.nodes[3].check('E', { lid: LID(2), mom: 1, lxp: NOW + 600, hz: NOW + 11 * 3600 });
  ok('t2247 the marked node itself still signs E (check gives a digest)', !!(ce && ce.digest), JSON.stringify(ce && ce.why)); }
// 6 slot free: marked roster node -> promotion N allowed only with a live SBA-old standby; signers re-check with their own mark
{ const c = cluster({ policy: SBPOL }); seven(c, 6); c.st.standby = [];
  const n = c.nodes[0]; markOn(n, 3);
  const ls = await n.linkState(); ok('t2247 6 tokens / MXN 7: slotFree true', ls && ls.slotFree === true);
  const r = await n.chain.roster(); r.standby = [{ sslot: 0, pubHex: KEYS[5].pubHex, at: NOW - 7200 }]; r.SBA = 3600;
  c.nodes.forEach(x => { x.chain.roster = async () => r; });
  const s2 = c.nodes[2]; const noMark = await s2.check('N', { slot: 3, newKey: KEYS[5].pubHex, epoch: r.E });
  ok('t2247 signer WITHOUT its own mark refuses N of the alive node 3', noMark && noMark.why === 'current slot node is alive', JSON.stringify(noMark));
  markOn(s2, 3); const withMark = await s2.check('N', { slot: 3, newKey: KEYS[5].pubHex, epoch: r.E });
  ok('t2247 signer WITH its own mark and a free slot signs the promotion N', !!(withMark && withMark.digest), JSON.stringify(withMark && withMark.why));
  seven(c, 7); c.nodes.forEach(x => { x.chain.roster = async () => r; });
  const full7 = await s2.check('N', { slot: 3, newKey: KEYS[5].pubHex, epoch: r.E });
  ok('t2247 same signer at 7/7 refuses that N', full7 && full7.why === 'current slot node is alive', JSON.stringify(full7)); }
// 7 sampleLinks reads only live settings peers on their known port; wrong pub ignored
{ const c = cluster({ policy: SBPOL }); const n = c.nodes[0]; const asked = [];
  n.probe = async (h, p) => { asked.push(h + ':' + p); const id = Number(h.slice(1)); return { pub: id === 2 ? 'ED00' : KEYS[id].pubHex, links: [0, 1, 2, 3, 4].filter(x => x !== id) }; };
  const v = await n.sampleLinks(); ok('t2247 sampleLinks probes only live settings peers on their settings port', asked.sort().join() === 'h1:4001,h2:4002,h3:4003,h4:4004', asked.join());
  ok('t2247 a /health with another pub is not used as that peer\'s view', v && !v.has(2) && v.has(1) && v.has(0)); }

// ===== t2248: captain no-extend list (node 4 virtum, node 11 host77) =====
{ const { CAPTAIN_NO_EXTEND_T2248, captainNoExtend } = await import('../src/lease-ops.mjs');
  const h20 = a => Buffer.from(accountIdOf(a)).toString('hex').toUpperCase();
  const V = CAPTAIN_NO_EXTEND_T2248[0], H = CAPTAIN_NO_EXTEND_T2248[1];
  const setup = () => { const c = cluster({ policy: SBPOL }); seven(c);
    c.st.rows[3] = { ...c.st.rows[3], lid: V.lid + 'A'.repeat(48), host20: h20(V.host) }; c.st.rows[4] = { ...c.st.rows[4], lid: H.lid + 'B'.repeat(48), host20: h20(H.host) };
    for (const r of c.st.rows) c.st.hz[r.lid] = NOW + 11 * 3600;   // all inside the renew window
    c.nodes.forEach(x => { x.lastTable = c.st.rows; }); return c; };
  { const c = setup(), n = c.nodes[0]; n.policy.extPerTick = 99; const props = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { props.push([k, b && b.lid]); return op(k, b, ...x); };
    await n.tick(); const eL = props.filter(p => p[0] === 'E').map(p => p[1]);
    ok('t2248 tick: no E for the virtum and host77 leases', !eL.includes(c.st.rows[3].lid) && !eL.includes(c.st.rows[4].lid), eL.map(l => l.slice(0, 6)).join());
    ok('t2248 tick: the other five leases still get E', [0, 1, 2, 5, 6].every(i => eL.includes(c.st.rows[i].lid)), eL.length + ' E');
    ok('t2248 tick: no A at 7 tokens / MXN 7', !props.some(p => p[0] === 'A'));
    ok('t2248 not dead: deadLids empty, leaseCounts tokens 7 live 5', n.deadLids.size === 0 && n.leaseCounts().tokens === 7 && n.leaseCounts().live === 5, JSON.stringify(n.leaseCounts()));
    ok('t2248 needReplacement false with 7 tokens', (await n.needReplacement([])) === false); }
  { const c = setup(), s2 = c.nodes[2];
    const r3 = await s2.check('E', { lid: c.st.rows[3].lid, mom: 1, lxp: NOW + 600, hz: c.st.hz[c.st.rows[3].lid] });
    const r4 = await s2.check('E', { lid: c.st.rows[4].lid, mom: 1, lxp: NOW + 600, hz: c.st.hz[c.st.rows[4].lid] });
    const r2 = await s2.check('E', { lid: c.st.rows[2].lid, mom: 1, lxp: NOW + 600, hz: c.st.hz[c.st.rows[2].lid] });
    ok('t2248 follower check(E) refuses virtum and host77', r3.why === 'lease abandoned by owner' && r4.why === 'lease abandoned by owner', r3.why + ' / ' + r4.why);
    ok('t2248 follower check(E) still signs another lease', !!r2.digest, JSON.stringify(r2.why));
    const rk = await s2.check('E', { lid: c.st.rows[3].lid, mom: 1, lxp: NOW + 600, hz: c.st.hz[c.st.rows[3].lid], keepalive: true });
    ok('t2248 follower refuses a keepalive E for them too', rk.why === 'lease abandoned by owner'); }
  { // keepalive: liveness old, nothing extended this tick -> keepalive picks the most-due NON-captain lease
    const c = setup(), n = c.nodes[0]; for (const r of c.st.rows) c.st.hz[r.lid] = NOW + 20 * 3600; c.st.hz[c.st.rows[3].lid] = NOW + 13 * 3600; c.st.hz[c.st.rows[4].lid] = NOW + 13 * 3600; c.st.hz[c.st.rows[1].lid] = NOW + 15 * 3600;
    n.chain.liveness = async () => Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 15_000]));
    const props = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { props.push([k, b && b.lid, b && b.keepalive]); return op(k, b, ...x); };
    await n.tick(); const ka = props.filter(p => p[0] === 'E');
    ok('t2248 keepalive does not pick virtum/host77 (most due) but the next lease', ka.length > 0 && ka.every(p => p[1] !== c.st.rows[3].lid && p[1] !== c.st.rows[4].lid) && ka.some(p => p[2] && p[1] === c.st.rows[1].lid), JSON.stringify(ka.map(p => [String(p[1]).slice(0, 6), !!p[2]]))); }
  ok('t2248 typo safety: right LID prefix but another host -> not matched', !captainNoExtend({ lid: V.lid + '00', host20: h20(H.host) }) && !captainNoExtend({ lid: 'F7EDE82C' + '0'.repeat(56), host20: h20(V.host) }));
  ok('t2248 the five other live LIDs are never matched', ['F7EDE82CD9FCB5C5', 'B3C3360FA23DA1DA', 'FE07D355E418AAB6', 'FA238901B810EDF0', 'FD16127D54B1C56E'].every(l => !captainNoExtend({ lid: l + '0'.repeat(48), host20: h20(V.host) }) && !captainNoExtend({ lid: l + '0'.repeat(48), host20: h20(H.host) })));
  { const c = setup(), n = c.nodes[2]; c.st.rows.splice(3, 1); n.lastTable = c.st.rows; n.pickHost = async o => { n.seenPick = o; return null; }; n.secrets = { has: () => true, ask: () => {}, sec: {} };
    await n.tick(); const isCoord = !!n.seenPick; const c1 = setup(); c1.st.rows.splice(3, 1); const n1 = c1.nodes[0]; n1.lastTable = c1.st.rows; n1.pickHost = async o => { n1.seenPick = o; return null; }; n1.secrets = n.secrets;
    const kinds = spy(n1); await n1.tick();
    ok('t2248 after virtum lapses (6 tokens): A path runs and excludes the virtum + host77 brands and hosts', !!n1.seenPick && n1.seenPick.leasedBrands.includes('node15.evernodebyvirtum.xyz') && n1.seenPick.leasedBrands.includes('host77.evrnode.fun') && n1.seenPick.penalty.blocked(V.host) && n1.seenPick.penalty.blocked(H.host) && n1.seenPick.penalty.blocked('r4tE21yiiL53tPwkvP8FHvwbXgH38JZxiL'), JSON.stringify(n1.seenPick && n1.seenPick.leasedBrands)); void isCoord; }
}
console.log(`\nt2247-link: ${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);
