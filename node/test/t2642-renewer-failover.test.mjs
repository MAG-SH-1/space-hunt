// t2642 (captain t2643u/t2644u): renewer failover scenarios on the REAL LeaseOps (in-process mesh, fake ledger that APPLIES successful extends,
// fake relayer; nothing reaches a network). Scenarios: renewer dies, renewer wallet dry, network split, two renewers at once, all wallets low,
// missed slot catch-up, stale renewer (ledger shift), duplicate reject is not 'dead', lease watch alerts.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { Net } from '../src/net.mjs';
import { LeaseOps } from '../src/lease-ops.mjs';
import { LeaseWatch } from '../src/lease-watch.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [mk(), mk(), mk(), mk(), mk()];
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const uri = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex'); };
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase();
const NOW = 848_000_000, H = 3600;
const POL = { collectMs: 60, renewAtS: 43200, momMax: 24, maxReplacePerDay: 6, degraded: true, liv: 3600, dst: 7200, prb: 86400, deadMs: 1e9, loopMs: 1e9, bridgeDelayMs: 1e9, resendMs: 1e9, acquire: false, rotate: false };
// fake ledger: hz per lease; a submitted E whose digest hz equals the ledger hz APPLIES (hz += MOM h), otherwise the hook rejects it.
function cluster({ policy = {}, left = { 2: 11 * H }, bal = null, engineOf = null } = {}) {
  const st = { now: NOW, E: 7, T: NOW - 90_000, roster: KEYS.map((k, i) => ({ slot: i, pubHex: k.pubHex })), pending: [],
    rows: [0, 1, 2, 3, 4].map(i => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i })),
    hz: Object.fromEntries([0, 1, 2, 3, 4].map(i => [LID(i), NOW + (left[i] ?? 20 * H)])) };
  const balances = Object.fromEntries(KEYS.map((k, i) => [addressOfPub(k.pubHex), (bal ? bal[i] : 9) * 1e6]));
  const chain = { now: async () => st.now, roster: async () => ({ keys: st.roster, M: 3, N: 5, E: st.E, T: st.T, RLT: 86400, pending: st.pending, P: 0, u: 0 }), table: async () => st.rows,
    prepaid: async lid => st.hz[lid] ?? 0, token: async () => ({ Owner: POOL, URI: uri(0.001) }), spentToday: async () => 0,
    hookParams: async () => ({ PPC: 0.011, DCP: 3, MXM: 24, MSZ: 3600, AHD: 86400 }), messageKey: async () => null, hostCheck: async () => ({ why: 'mock' }),
    hostDomain: async h20 => 'n.' + String(h20).slice(0, 4) + '.net', xahBalance: async a => balances[a] ?? 0,
    liveness: async () => st.vt };
  st.vt = Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 60]));
  const net = new Net({ latency: 2 }), sent = [], cut = new Set();   // cut: 'a-b' pairs that cannot talk (split)
  const peers = KEYS.map((k, id) => ({ id, pub: k.pubHex }));
  const P = inv => Object.fromEntries(inv.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString(), p.HookParameter.HookParameterValue]));
  const nodes = KEYS.map((key, id) => {
    const can = (a, b) => !net.down.has(a) && !net.down.has(b) && !cut.has(a + '-' + b) && !cut.has(b + '-' + a);
    const view = { join: (i, h) => net.join(i, h), send: (f, t, m) => { if (can(f, t)) net.send(f, t, m); }, broadcast: (f, m) => { for (const t of net.nodes.keys()) if (t !== f && can(f, t)) net.send(f, t, m); },
      connected: () => [...net.nodes.keys()].filter(x => x !== id && can(id, x)) };
    const relayer = { address: addressOfPub(key.pubHex), prepare: async inv => ({ tx: inv, hash: 'H' + id + '-' + sent.length }),
      submit: async s => { const p = P(s.tx); let engine = 'tesSUCCESS';
        if (p.LOP === '45') { const lid = p.LID, hzWas = st.hz[lid];
          if (engineOf) engine = engineOf(id, p) || engine;
          if (engine === 'tesSUCCESS') { if (s.tx.hzSeen !== undefined && s.tx.hzSeen !== hzWas) engine = 'tecHOOK_REJECTED'; else st.hz[lid] = hzWas + parseInt(p.MOM, 16) * H; } }
        if ((balances[addressOfPub(key.pubHex)] ?? 0) < 1e5) engine = 'tecUNFUNDED';
        sent.push({ by: id, p, engine }); return { submitted: true, ok: /^tes/.test(engine), engine_result: engine }; } };
    return new LeaseOps({ id, key, net: view, peers, chain, relayer, pool: POOL, policy: { ...POL, ...policy },
      settings: { v: 3, peers: KEYS.map((k, i) => ({ id: i, host: 'h' + i, port: 4000 + i, pub: k.pubHex })), candidates: [] }, probe: async () => null, push: async () => 'ok', onEnvelope: () => {} });
  });
  return { st, nodes, sent, net, cut, balances };
}
const E = c => c.sent.filter(s => s.p.LOP === '45');
const tickAll = async c => { for (const n of c.nodes) if (!c.net.down.has(n.id)) await n.tick(); await sleep(250); };
// S0 baseline
{ const c = cluster(); ok('S0 baseline: renewer = lowest live funded id 0; exactly one E for the due lease, applied on the ledger', (await c.nodes[0].coordId()) === 0 && (await tickAll(c), E(c).length === 1 && E(c)[0].by === 0 && c.st.hz[LID(2)] > NOW + 11 * H), JSON.stringify(E(c).map(x => x.by))); }
// S1 renewer dies (mesh heartbeat gone)
{ const c = cluster(); c.net.down.add(0); await tickAll(c);
  ok('S1 renewer dies: every live node elects node 1 (mesh view); node 1 extends, nobody else pays', E(c).length === 1 && E(c)[0].by === 1 && c.st.hz[LID(2)] > NOW + 11 * H, JSON.stringify(E(c).map(x => x.by)));
  ok('S1: the dead node alone (live 1 < M 3) does not renew', !(await c.nodes[0].isCoord(await c.nodes[0].chain.roster()))); }
// S2 renewer wallet runs dry (below coordMinDrops) -> next funded
{ const c = cluster({ policy: { coordMinDrops: 3e6 }, bal: [1, 9, 9, 9, 9] }); await tickAll(c);
  const ids = await Promise.all(c.nodes.map(n => n.coordId()));
  ok('S2 wallet dry: all 5 nodes agree on node 1 (node 0 holds 1 XAH < 3), node 1 pays', ids.every(x => x === 1) && E(c).length === 1 && E(c)[0].by === 1, JSON.stringify({ ids, by: E(c).map(x => x.by) })); }
// S3 network split 2 | 3
{ const c = cluster(); for (const a of [0, 1]) for (const b of [2, 3, 4]) c.cut.add(a + '-' + b); await tickAll(c);
  ok('S3 split {0,1}|{2,3,4}: minority side does not renew (live 2 < M 3); majority elects node 2; exactly one E', E(c).length === 1 && E(c)[0].by === 2, JSON.stringify(E(c).map(x => x.by)));
  const r = await c.nodes[0].chain.roster(); ok('S3: node 0 (minority) is not renewer; node 2 is', !(await c.nodes[0].isCoord(r)) && (await c.nodes[2].isCoord(r))); }
// S4 two renewers at once (forced: both propose the same extend) -> one payment
{ const c = cluster(); const hz = c.st.hz[LID(2)], b = { lid: LID(2), mom: 13, lxp: NOW + 600, hz };
  await Promise.all([c.nodes[0].propose('E', { ...b }), c.nodes[1].propose('E', { ...b })]); await sleep(400);
  const ok1 = E(c).filter(x => x.engine === 'tesSUCCESS').length;
  ok('S4 two renewers at once: exactly ONE extend paid; the other is skipped by the on-chain prepaid re-check (or refused by signers)', ok1 === 1 && E(c).length === 1 && c.st.hz[LID(2)] === hz + 13 * H, JSON.stringify(E(c).map(x => x.by + ':' + x.engine)));
  ok('S4: no lease marked dead', !c.nodes[0].deadLids.has(LID(2)) && !c.nodes[1].deadLids.has(LID(2))); }
// S4b both already submitted: the second is rejected by the hook -> NOT dead (ledger shows it moved)
{ const c = cluster({ engineOf: (id) => id === 1 ? 'tecHOOK_REJECTED' : null }); const hz = c.st.hz[LID(2)];
  c.st.hz[LID(2)] = hz;   // node 1 races: simulate node 0's E landing between node 1's pre-check and submit
  const n1 = c.nodes[1]; const real = n1.relayer.submit; n1.relayer.submit = async s => { c.st.hz[LID(2)] = hz + 13 * H; return real(s); };
  await n1.propose('E', { lid: LID(2), mom: 13, lxp: NOW + 600, hz }); await sleep(400);
  ok('S4b duplicate reject (other renewer landed first): lease NOT marked dead, extends continue', E(c).some(x => x.by === 1 && x.engine === 'tecHOOK_REJECTED') && !n1.deadLids.has(LID(2)), JSON.stringify(E(c).map(x => x.by + ':' + x.engine))); }
// S4c genuine reject marked dead, then ledger moves within dupCheckMs -> un-marked
{ const c = cluster({ policy: { dupCheckMs: 100, rejReadGapMs: 5 }, engineOf: () => 'tecHOOK_REJECTED' }); const hz = c.st.hz[LID(2)];
  for (const n of c.nodes) n.chain.txResult = async () => ({ validated: true, result: 'tecHOOK_REJECTED', hookReturn: 'LEASE: E: lease URIToken not found (expired?)' });   // t2651: only a permanent reason marks dead
  await c.nodes[0].propose("E", { lid: LID(2), mom: 13, lxp: NOW + 600, hz }); for (let i = 0; i < 40 && !E(c).length; i++) await sleep(25);
  await sleep(60); const deadNow = c.nodes[0].deadLids.has(LID(2)); c.st.hz[LID(2)] = hz + 13 * H; await sleep(300);
  ok('S4c permanent reject (t2651: token gone) with unchanged ledger -> dead at once; ledger moved within dupCheckMs -> un-marked', deadNow && !c.nodes[0].deadLids.has(LID(2))); }
// S5 all wallets low -> renewer still chosen (fallback order), alerts fire
{ const c = cluster({ policy: { coordMinDrops: 3e6 }, bal: [1, 1, 1, 1, 1] }); const id = await c.nodes[3].coordId();
  const logs = []; const lw = new LeaseWatch({ chain: c.nodes[3].chain, ops: c.nodes[3], policy: { ...POL, coordMinDrops: 3e6 }, log: (...a) => logs.push(a.join(' ')) }); const s = await lw.update();
  ok('S5 all wallets low: election falls back to the plain order (node 0) instead of nobody', id === 0);
  ok('S5: /health alerts ALL_WALLETS_LOW + WALLET_LOW per node + NO_FUNDED_COORD, logged once as LEASE ALERT', s.alerts.includes('ALL_WALLETS_LOW') && s.alerts.filter(a => a.startsWith('WALLET_LOW:')).length === 5 && s.alerts.includes('NO_FUNDED_COORD:0') && logs.filter(l => l.startsWith('LEASE ALERT')).length === s.alerts.length, JSON.stringify(s.alerts)); }
// S6 missed slot catch-up: a lease 5 h from expiry (slot missed 7 h ago) is extended at the next tick; watch flagged it before
{ const c = cluster({ policy: { renewStaleS: 0 }, left: { 2: 5 * H } }); const lw = new LeaseWatch({ chain: c.nodes[0].chain, ops: c.nodes[0], policy: POL }); const s0 = await lw.update();
  await tickAll(c); const s1 = await lw.update();
  ok('S6 catch-up: overdue lease (5 h left) flagged LEASE_LOW + EXTEND_OVERDUE, then extended at the next tick by the renewer, alerts clear', s0.alerts.includes('LEASE_LOW:' + LID(2).slice(0, 8)) && s0.alerts.includes('EXTEND_OVERDUE:' + LID(2).slice(0, 8)) && E(c).length === 1 && c.st.hz[LID(2)] > NOW + 12 * H && !s1.alerts.some(a => a.includes(LID(2).slice(0, 8))), JSON.stringify({ a0: s0.alerts, a1: s1.alerts, e: E(c).length })); }
// S7 stale renewer: alive on the mesh but not extending (e.g. its submit path is broken) -> ledger-based shift, every node agrees
{ const c = cluster({ left: { 2: 12 * H - 2 * 5400 - 60 } });   // 3 h past the slot -> shift 2 with renewStaleS 5400
  const ids = await Promise.all(c.nodes.map(n => n.extCoordId()));
  ok('S7 stale renewer: lease ' + Math.round((2 * 5400 + 60) / 60) + ' min past its slot -> all nodes move the EXTEND renewer (t2651: main coordinator unshifted) 2 places (0 -> 2) from the same ledger view', ids.every(x => x === 2), JSON.stringify(ids));
  c.nodes[0].relayer.submit = async () => ({ submitted: false, refused: 'broken' }); await tickAll(c);
  ok('S7: node 2 extends; the stale node 0 no longer acts as renewer', E(c).length === 1 && E(c)[0].by === 2, JSON.stringify(E(c).map(x => x.by)));
  c.nodes.forEach(n => { n.staleCache = null; }); const ids2 = await Promise.all(c.nodes.map(n => n.extCoordId()));
  ok('S7: after the extend lands the shift returns to 0 (renewer 0 again, deterministic)', ids2.every(x => x === 0), JSON.stringify(ids2)); }
// S8 dead + stale: renewer dies AND lease overdue -> shift applies over the LIVE funded order
{ const c = cluster({ policy: { coordMinDrops: 3e6 }, bal: [9, 1, 9, 9, 9], left: { 2: 12 * H - 5400 - 60 } }); c.net.down.add(0);
  const ids = await Promise.all([1, 2, 3, 4].map(i => c.nodes[i].extCoordId()));
  ok('S8 renewer dead + next wallet dry + 1 stale step: live funded order [2,3,4] shifted by 1 -> node 3, all agree', ids.every(x => x === 3), JSON.stringify(ids)); }
// S9 shrink path down to ONE node (captain t2645u): peers die one by one; a peer counts as DEAD only when the LEDGER says so
// (its roster key stopped signing for > LIV: lease v4 'L''V' liveness, the hook's own degraded rule). Unreachable-but-fresh peers still count.
for (const alive of [4, 3, 2, 1]) {
  const c = cluster(); const dead = [0, 1, 2, 3, 4].slice(0, 5 - alive); for (const d of dead) { c.net.down.add(d); c.st.vt[d] = NOW - 2 * 3600; }   // dead: down AND stale on the ledger (> LIV 1 h)
  await tickAll(c); const ids = [...new Set(E(c).map(x => x.by))];
  ok(`S9 shrink to ${alive} live node(s): ${alive >= 3 ? 'normal M-of-N' : 'ledger-confirmed DEGRADED (1-signature)'} renewal by the lowest live node ${5 - alive}, exactly one E`, E(c).length === 1 && ids[0] === 5 - alive && E(c)[0].engine === 'tesSUCCESS' && c.st.hz[LID(2)] > NOW + 11 * H, JSON.stringify(E(c).map(x => x.by + ':' + x.engine)) + ' degraded=' + !!(c.nodes[5 - alive].degr && c.nodes[5 - alive].degr.degraded)); }
// S10 unreachable but ALIVE on the ledger (fresh liveness = the other side of a split): no solo renewal on the minority side
{ const c = cluster(); for (const d of [0, 1, 2, 3]) c.net.down.add(d);   // node 4 alone on the mesh, the others still sign on the ledger
  await c.nodes[4].tick(); await sleep(250);
  ok('S10 node 4 alone on the mesh, the 4 others UNREACHABLE but fresh on the ledger: not degraded, no solo renewal', E(c).length === 0 && !(c.nodes[4].degr && c.nodes[4].degr.degraded), JSON.stringify(E(c).map(x => x.by))); }
// S11 split 2|3 that lasts: majority keeps signing (fresh liveness), so the minority never turns degraded and never renews alone
{ const c = cluster(); for (const a of [0, 1]) for (const b of [2, 3, 4]) c.cut.add(a + '-' + b); c.st.vt[0] = NOW - 2 * 3600; c.st.vt[1] = NOW - 2 * 3600;   // minority keys stale (they could not sign), majority fresh
  await tickAll(c);
  ok('S11 long split {0,1}|{2,3,4}: minority sees >= M fresh keys on the ledger -> not degraded, does not renew; majority renews once', E(c).length === 1 && E(c)[0].by === 2 && !(c.nodes[0].degr && c.nodes[0].degr.degraded), JSON.stringify(E(c).map(x => x.by))); }
console.log(fails ? fails + ' FAIL' : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
