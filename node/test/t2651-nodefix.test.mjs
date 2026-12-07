// t2651 copy of the t2642 harness. Original header: t2642 (captain t2643u/t2644u): renewer failover scenarios on the REAL LeaseOps (in-process mesh, fake ledger that APPLIES successful extends,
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
function cluster({ policy = {}, left = { 2: 11 * H }, bal = null, engineOf = null, rep = null, txResult = null, rosterIdx = [0, 1, 2, 3, 4] } = {}) {
  const st0 = { rep, txResult };
  const st = { now: NOW, E: 7, T: NOW - 90_000, roster: rosterIdx.map((i, s) => ({ slot: s, pubHex: KEYS[i].pubHex })), pending: [],
    rows: [0, 1, 2, 3, 4].map(i => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i })),
    hz: Object.fromEntries([0, 1, 2, 3, 4].map(i => [LID(i), NOW + (left[i] ?? 20 * H)])) };
  const balances = Object.fromEntries(KEYS.map((k, i) => [addressOfPub(k.pubHex), (bal ? bal[i] : 9) * 1e6]));
  const chain = { now: async () => st.now, roster: async () => ({ keys: st.roster, M: 3, N: 5, E: st.E, T: st.T, RLT: 86400, pending: st.pending, P: 0, u: 0 }), table: async () => st.rows,
    prepaid: async lid => st.hz[lid] ?? 0, token: async () => ({ Owner: POOL, URI: uri(0.001) }), spentToday: async () => 0,
    hookParams: async () => ({ PPC: 0.011, DCP: 3, MXM: 24, MSZ: 3600, AHD: 86400 }), messageKey: async () => null, hostCheck: async () => ({ why: 'mock' }),
    hostDomain: async h20 => 'h' + (parseInt(String(h20).slice(0, 2), 16) - 0x70), ...(st0.rep ? { hostRep: async h20 => st0.rep(parseInt(String(h20).slice(0, 2), 16) - 0x70) } : {}), ...(st0.txResult ? { txResult: async h => st0.txResult(h) } : {}), xahBalance: async a => balances[a] ?? 0,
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

const POLA = { autoReplace: true, acquire: false, rotate: false, activate: false };
const L8 = i => LID(i).slice(0, 8);
// T1 baseline unchanged (hash-neutral, no settings): main coordinator = extend renewer = lowest funded roster node 0; ONE E
{ const c = cluster(); await tickAll(c); const m = await Promise.all(c.nodes.map(n => n.coordId())), e = await Promise.all(c.nodes.map(n => n.extCoordId()));
  ok('T1 baseline: all 5 agree main=0 and renewer=0; exactly one E, applied', m.every(x => x === 0) && e.every(x => x === 0) && E(c).length === 1 && E(c)[0].by === 0 && c.st.hz[LID(2)] > NOW + 11 * H, JSON.stringify({ m, e, by: E(c).map(x => x.by) })); }
// T2 #3 doomed own lease (flow24 case): node 0's host rep 0 < MRP -> dropped from the payer order at once by EVERY node (ledger), node 1 renews
{ const c = cluster({ policy: POLA, rep: i => i === 0 ? 0 : 250 }); const m = await Promise.all(c.nodes.map(n => n.coordId()));
  await tickAll(c);
  ok('T2 #3 doomed own lease: all nodes drop node 0 at once (rep 0 on the ledger), node 1 is main+renewer and extends the due lease; node 0 pays nothing', m.every(x => x === 1) && E(c).length === 1 && E(c)[0].by === 1, JSON.stringify({ m, by: E(c).map(x => x.by) })); }
// T2b own lease nearly lapsed (< 2 h) while others are healthy -> dropped; ALL leases low (catch-up) -> nobody dropped
{ const c = cluster({ left: { 0: 1 * H, 2: 11 * H } }); const m = await Promise.all(c.nodes.map(n => n.coordId()));
  const c2 = cluster({ left: { 0: 1 * H, 1: 1 * H, 2: 1 * H, 3: 1 * H, 4: 1 * H } }); const m2 = await Promise.all(c2.nodes.map(n => n.coordId()));
  ok('T2b own lease < 2 h left -> payer moves to node 1; cluster-wide catch-up (all < 2 h) -> no one dropped (node 0 stays)', m.every(x => x === 1) && m2.every(x => x === 0), JSON.stringify({ m, m2 })); }
// T3 #3 transient hook reject (DCP cap) -> NOT dead, backoff, alert, retry after the backoff lands
{ let rej = true; const c = cluster({ policy: { rejReadGapMs: 5, extBackoffMs: 1500 }, engineOf: () => rej ? 'tecHOOK_REJECTED' : null, txResult: () => ({ validated: true, result: 'tecHOOK_REJECTED', hookReturn: 'LEASE: daily cap DCP exceeded' }) });
  await tickAll(c); await sleep(200); const n0 = c.nodes[0], dead = n0.deadLids.has(LID(2)), bo = n0.extBackoffStatus();
  const lw = new LeaseWatch({ chain: n0.chain, ops: n0, policy: POL }); const s = await lw.update();
  const before = E(c).length; await tickAll(c); const during = E(c).length - before;
  rej = false; await sleep(1600); c.nodes.forEach(n => { n.done.clear(); n.props.clear(); }); await tickAll(c);
  ok('T3 #3 transient reject (DCP): lease NOT dead, backoff set, EXTEND_BACKOFF alert, no resend during backoff, extended after it', !dead && bo.length === 1 && s.alerts.includes('EXTEND_BACKOFF:' + L8(2)) && during === 0 && c.st.hz[LID(2)] > NOW + 11 * H, JSON.stringify({ dead, bo, a: s.alerts, during, sent: E(c).map(x => x.by + ':' + x.engine) })); }
// T4 permanent reject (token gone) -> dead (old rule kept for real losses)
{ const c = cluster({ policy: { rejReadGapMs: 5 }, engineOf: () => 'tecHOOK_REJECTED', txResult: () => ({ validated: true, result: 'tecHOOK_REJECTED', hookReturn: 'LEASE: E: lease URIToken not found (expired?)' }) });
  await tickAll(c); await sleep(200);
  ok('T4 permanent reject ("URIToken not found") -> lease marked dead, replacement path as before', c.nodes[0].deadLids.has(LID(2)), JSON.stringify(E(c).map(x => x.engine))); }
// T5 reject reason unreadable, token still ours -> transient
{ const c = cluster({ policy: { rejReadGapMs: 5, rejReadTries: 1 }, engineOf: () => 'tecHOOK_REJECTED' });
  await tickAll(c); await sleep(200);
  ok('T5 reject, reason unreadable, token still ours -> NOT dead, backoff', !c.nodes[0].deadLids.has(LID(2)) && c.nodes[0].extBackoffStatus().length === 1); }
// T6 #4 stale shift is E-only and deterministic: lease 3 h past its slot -> renewer moves 2 places, main coordinator stays
{ const c = cluster({ left: { 2: 12 * H - 2 * 5400 - 60 } }); const m = await Promise.all(c.nodes.map(n => n.coordId())), e = await Promise.all(c.nodes.map(n => n.extCoordId()));
  c.nodes[0].relayer.submit = async () => ({ submitted: false, refused: 'broken' }); await tickAll(c);
  ok('T6 #4 stale: all 5 agree main=0 (no shift) and renewer=2 (shift 2); node 2 pays the E', m.every(x => x === 0) && e.every(x => x === 2) && E(c).length === 1 && E(c)[0].by === 2, JSON.stringify({ m, e, by: E(c).map(x => x.by) })); }
// T7 #4 a DEAD peer's overdue lease does not shift the renewer (extend-loop exclusion: its node is off the mesh)
{ const c = cluster({ left: { 4: 12 * H - 3 * 5400 } }); c.net.down.add(4); const e = await Promise.all([0, 1, 2, 3].map(i => c.nodes[i].extCoordId()));
  ok('T7 #4 dead node 4 with an overdue lease: shift stays 0, renewer 0 on every live node (no thrash)', e.every(x => x === 0), JSON.stringify(e)); }
// T7b rep-low (doomed) lease overdue does not shift either
{ const c = cluster({ policy: POLA, left: { 3: 12 * H - 3 * 5400 } , rep: i => i === 3 ? 10 : 250 }); const e = await Promise.all(c.nodes.map(n => n.extCoordId()));
  ok('T7b #4 overdue lease whose host rep < MRP (not extendable): no shift; renewer = first non-doomed node 0', e.every(x => x === 0), JSON.stringify(e)); }
// T7c a raised renew window (renewAtS 18 h) does not count as stale
{ const c = cluster({ policy: { renewAtS: 64800 }, left: { 2: 13 * H } }); const e = await Promise.all(c.nodes.map(n => n.extCoordId()));
  ok('T7c renewAtS 18 h, lease 13 h left (due, not stale): shift 0', e.every(x => x === 0), JSON.stringify(e)); }
// T8 #4 roster holders first: node 0 is NOT in the roster -> main and renewer = node 1
{ const c = cluster({ rosterIdx: [1, 2, 3, 4] }); const m = await Promise.all(c.nodes.map(n => n.coordId()));
  ok('T8 #4 roster first: non-roster node 0 (lowest id) is not payer; all agree on node 1', m.every(x => x === 1), JSON.stringify(m)); }
// T9 #5 nobody funded -> highest balance pays (was: lowest id)
{ const c = cluster({ policy: { coordMinDrops: 3e6 }, bal: [1, 2, 0.5, 2.6, 1] }); const m = await Promise.all(c.nodes.map(n => n.coordId())); await tickAll(c);
  ok('T9 #5 all below 3 XAH: all agree on node 3 (2.6 XAH, highest) and it pays the E', m.every(x => x === 3) && E(c).length === 1 && E(c)[0].by === 3, JSON.stringify({ m, by: E(c).map(x => x.by) })); }
// T10 #9 stagger: 3 leases due in the same tick -> ONE E per tick, most due first; expiries kept >= 30 min apart
{ const c = cluster({ left: { 1: 11 * H, 2: 10 * H, 3: 11 * H + 600 } }); await tickAll(c); await sleep(300);
  const ends0 = [1, 2, 3].map(i => c.st.hz[LID(i)]).sort((a, b) => a - b), gaps0 = ends0.slice(1).map((v, i) => v - ends0[i]);
  ok('T10a #9 default (extPerTick unlimited): all 3 due leases extended in ONE tick, MOM trimmed so new expiries are >= 30 min apart', E(c).length === 3 && gaps0.every(g => g >= 1800), JSON.stringify({ n: E(c).length, gapsMin: gaps0.map(g => g / 60) })); }
{ const c = cluster({ policy: { extPerTick: 1 }, left: { 1: 11 * H, 2: 10 * H, 3: 11 * H + 600 } });
  await tickAll(c); await sleep(300); const first = E(c).map(x => x.p.LID); await tickAll(c); await sleep(300); await tickAll(c); await sleep(300);
  const ends = [1, 2, 3].map(i => c.st.hz[LID(i)]).sort((a, b) => a - b), gaps = ends.slice(1).map((v, i) => v - ends[i]);
  ok('T10b #9 optional extPerTick 1: one E per tick, most-due first (lease 2), all three done in 3 ticks, new expiries >= 30 min apart', first.length === 1 && first[0] === LID(2) && E(c).length === 3 && gaps.every(g => g >= 1800), JSON.stringify({ n: E(c).length, gapsMin: gaps.map(g => g / 60) })); }
// T11 shrink to ONE node with the new payer order (doomed own-lease filter on, roster first)
for (const alive of [4, 3, 2, 1]) { const c = cluster({ policy: POLA, rep: () => 250 }); const dead = [0, 1, 2, 3, 4].slice(0, 5 - alive); for (const d of dead) { c.net.down.add(d); c.st.vt[d] = NOW - 2 * 3600; }
  await tickAll(c);
  ok(`T11 shrink to ${alive}: lowest live node ${5 - alive} renews (${alive >= 3 ? 'M-of-N' : 'degraded 1-sig'}), exactly one E`, E(c).length === 1 && E(c)[0].by === 5 - alive && E(c)[0].engine === 'tesSUCCESS', JSON.stringify(E(c).map(x => x.by + ':' + x.engine))); }
// T12 #5 non-roster top-up: live non-roster peer at 0 XAH gets ONE 2 XAH activation from the main coordinator; not repeated; roster peers never
{ const c = cluster({ policy: { autoReplace: true, acquire: false, rotate: false, activate: false, coordMinDrops: 3e6, topUpFile: null }, rosterIdx: [0, 1, 2, 3], bal: [9, 9, 9, 9, 0] });
  const acts = []; for (const n of c.nodes) n.relayer.activate = async d => { acts.push({ by: n.id, d }); return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: 'P' }; };
  for (const n of c.nodes) n.liveSince = new Map(n.live().map(i => [i, Date.now() - 3600_000]));
  await tickAll(c); await tickAll(c);
  ok('T12 #5 non-roster node 4 (0 XAH) topped up once with 2 XAH by the main coordinator 0; not repeated next tick', acts.length === 1 && acts[0].by === 0 && acts[0].d === addressOfPub(KEYS[4].pubHex), JSON.stringify(acts)); }
// T13 #7 lease-watch format stable + new fields; LEASE_LOW at 10 h
{ const c = cluster({ left: { 2: 9 * H } }); const lw = new LeaseWatch({ chain: c.nodes[0].chain, ops: c.nodes[0], policy: POL }); const s = await lw.update();
  const keys = ['coordinator', 'coordXah', 'minLeftH', 'alerts', 'wallets'].every(k => k in s) && s.wallets.every(w => 'id' in w && 'xah' in w && 'low' in w) && Array.isArray(s.alerts) && s.alerts.every(a => typeof a === 'string');
  ok('T13 #7/#9 /health.leaseWatch keeps {coordinator,coordXah,minLeftH,alerts[str],wallets[{id,xah,low}]}; LEASE_LOW at 9 h left (threshold 10 h); alertsSince added; 3 h past slot -> extendRenewer 2, renewerShift 2', keys && s.lowS === 36000 && s.alerts.includes('LEASE_LOW:' + L8(2)) && s.alertsSince && s.alertsSince['LEASE_LOW:' + L8(2)] && s.extendRenewer === 2 && s.renewerShift === 2, JSON.stringify({ alerts: s.alerts, lowS: s.lowS, er: s.extendRenewer })); }
// T14 #1 session coordinator funded: lowest-id ROSTER node with >= 1.5 XAH; unknown balances -> old rule
{ const { SessionManager } = await import('../src/session.mjs'); const mgr = Object.create(SessionManager.prototype);
  Object.assign(mgr, { id: 0, net: { connected: () => [1, 2, 3, 4] }, ops: {}, slotOf: i => i === 1 ? null : i });
  const legacy = mgr.coordinator(); mgr.walletOf = i => ({ 0: 1e6, 1: 9e6, 2: 9e6, 3: 9e6, 4: 9e6 })[i];
  const funded = mgr.coordinator(); mgr.walletOf = () => null; const unknown = mgr.coordinator();
  ok('T14 #1 session coordinator: old rule 0; node 0 at 1 XAH and node 1 non-roster -> node 2; balances unknown -> 0 (old rule)', legacy === 0 && funded === 2 && unknown === 0, JSON.stringify({ legacy, funded, unknown })); }
// T15 funder trigger 6 XAH, overridable, 6 h pause after a hook reject
{ const { NodeFunder } = await import('../src/node-funder.mjs'); let t = 1e9; const pub = KEYS[0].pubHex;
  const f = new NodeFunder({ pool: POOL, selfPub: pub, roster: [{ slot: 0, pubHex: pub }], balanceOf: async () => 5_000_000, minIntervalMs: 3600_000, now: () => t });
  const d1 = await f.due(); f.refused(d1[0]); t += 2 * 3600_000; const d2 = await f.due(); t += 4 * 3600_000 + 1; const d3 = await f.due();
  const f3 = new NodeFunder({ pool: POOL, selfPub: pub, roster: [{ slot: 0, pubHex: pub }], balanceOf: async () => 5_000_000, floDrops: 3_000_000 });
  ok('T15 funder: 5 XAH < 6 XAH trigger -> F; after a hook reject no retry for 6 h; override 3 XAH -> no F', d1.length === 1 && d2.length === 0 && d3.length === 1 && (await f3.due()).length === 0, JSON.stringify([d1.length, d2.length, d3.length])); }
console.log(fails ? fails + ' FAIL' : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
