// t2852 zy: n23 extend / TLS-doom / reputation hysteresis / watchdog / overlap tests (unit level, LeaseOps with stub chain; Date.now is simulated)
import { LeaseOps, OPS_DEFAULTS } from '../src/lease-ops.mjs';
import { acqCap, HARD_MAX_OVERLAP } from '../src/selfheal-policy.mjs';
let fails = 0, n = 0; const ok = (m, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); };
const realNow = Date.now; let T = realNow(); Date.now = () => T; const adv = ms => { T += ms; };
const H = 3600_000, LID = i => 'L' + String(i).padStart(7, '0'), H20 = i => 'H' + i;
function mk({ rows = [0, 1, 2], hz = {}, rep = {}, pol = {}, idle = null, peers = null, mxn = 9 } = {}) {
  const st = { ledger: 1000, hz: { ...hz }, rep: { ...rep } };
  const chain = { now: async () => st.ledger, table: async () => rows.map(i => ({ lid: LID(i), host20: H20(i), country: 'C' + i, host: 'h' + i })), prepaid: async l => st.hz[l] || 0,
    hostRep: async h => (h in st.rep ? st.rep[h] : 250), hostDomain: async h => 'n' + h.slice(1) + '.example', hookParams: async () => ({ MXN: mxn }), roster: async () => ({ keys: [], standby: [], M: 3 }) };
  const o = new LeaseOps({ id: 1, key: { priv: null, pubHex: '00' }, net: { handler: null, join() {}, connected: () => [2, 3, 4] }, peers: [], chain, pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL', idle,
    settings: { peers: peers || rows.map(i => ({ id: 20 + i, host: 'n' + i + '.example', port: 1000 + i, pub: 'ED' + i })) },
    policy: { ...OPS_DEFAULTS, autoReplace: true, extend: true, renewAtS: 64800, passiveMs: 0, tlsDoom: false, ...pol }, log: () => {} });
  return { o, st };
}
const PS = o => { o.passiveAt = 0; if (o.repScanAt && o.repScanAt <= Date.now() + 1) o.repScanAt = 0; o.tickNo = (o.tickNo || 0) + 1; return o.passiveScans(); };

// ---- 3. reputation hysteresis (3 checks over >= 2 h, clear after 3 OK, rep 0 / failed read = unknown) ----
{ const { o, st } = mk({ rep: { H0: 191 } });
  for (let i = 0; i < 3; i++) { await PS(o); adv(10 * 60_000); }
  ok('H1 3 low checks over 20 min: NOT doomed', !o.doomedLids().has(LID(0)));
  adv(100 * 60_000); await PS(o);
  ok('H2 same streak, 2 h passed: DOOMED', o.doomedLids().has(LID(0)), 'n=' + o.repLow.get(LID(0)).n);
  st.rep.H0 = 250; await PS(o); ok('H3 1 OK check: still doomed', o.doomedLids().has(LID(0)));
  adv(6 * 60_000); await PS(o); ok('H4 2 OK checks: still doomed', o.doomedLids().has(LID(0)));
  st.rep.H0 = 190; adv(6 * 60_000); await PS(o); st.rep.H0 = 250; adv(6 * 60_000); await PS(o); adv(6 * 60_000); await PS(o);
  ok('H5 a low check resets the OK count (2 OK after it: still doomed)', o.doomedLids().has(LID(0)));
  adv(6 * 60_000); await PS(o); ok('H6 3 OK checks in a row: cleared', !o.doomedLids().has(LID(0)));
}
{ const { o, st } = mk({ rep: { H1: 150 } });
  await PS(o); adv(60 * 60_000); await PS(o); st.rep.H1 = 250; adv(10 * 60_000); await PS(o); st.rep.H1 = 150; adv(10 * 60_000); await PS(o);
  ok('H7a a good check before doom reset the streak: not doomed 1 h after the restart of the streak', !o.doomedLids().has(LID(1)));
  adv(65 * 60_000); await PS(o); adv(65 * 60_000); await PS(o);
  ok('H7 doomed only after 2 h of the NEW streak', o.doomedLids().has(LID(1)) && Date.now() - o.repLow.get(LID(1)).first >= 2 * H);
}
{ const { o, st } = mk({ rep: { H0: 0, H1: null } });
  for (let i = 0; i < 40; i++) { await PS(o); adv(10 * 60_000); }
  ok('H8 rep 0 and a failed read (null) for 6 h: unknown, never doomed', o.doomedLids().size === 0 && !(o.repLow && o.repLow.size));
}
{ const { o } = mk({ rep: { H0: 150 }, pol: { repHoldMs: 0, repExitReads: 1, repCheckGapMs: 0, doomMs: 0 } });
  await PS(o); await PS(o); await PS(o); ok('H9 policy repHoldMs 0 / gap 0 = old rule (3 reads doom at once)', o.doomedLids().has(LID(0))); }
{ const { o } = mk({ rep: { H0: 150 }, pol: { doomMs: 0 } });
  o.noteRep(LID(0), true); adv(1000); o.noteRep(LID(0), true); o.noteRep(LID(0), true); ok('H10 gap: repeated reads inside one gap count once', o.repLow.get(LID(0)).n === 1); }

// ---- 2. extend watchdog ----
{ const { o, st } = mk({ hz: { [LID(0)]: 1000 + 5 * 3600, [LID(1)]: 1000 + 20 * 3600, [LID(2)]: 1000 + 12 * 3600 } });
  await PS(o); ok('W1 lease with 5 h left (not extended) is watched, healthy ones are not', o.wdLids.join() === LID(0));
  ok('W2 watched lease counts as doomed for the replacement path, but signers still extend it', o.doomedLids().has(LID(0)) && !o.doomedLids(false).has(LID(0)));
  st.hz[LID(0)] = 1000 + 20 * 3600; adv(6 * 60_000); await PS(o); ok('W4 extended (> 7 h): watchdog released', o.wdLids.length === 0);
  const { o: o2 } = mk({ hz: { [LID(0)]: 1000 + 5 * 3600 }, pol: { renewAtS: 0 } }); await PS(o2); ok('W5 watchdog off while renewAtS is 0 (old tests / non-autonomous)', o2.wdLids.length === 0);
}

// ---- 1. overlap slot vs hook MXN 9 ----
{ ok('O1 HARD_MAX_OVERLAP is 1', HARD_MAX_OVERLAP === 1);
  ok('O2 MXN 9, target 7, spare 2, 2 doomed, 7 tokens: ONE overlap only (cap 8)', (x => x.cap === 8 && x.free)(acqCap({ tokens: 7, doomed: 2, mxn: 9, maxLeases: 7, spare: 2, leaseRows: 9 })));
  ok('O3 two doomed, 8 tokens: no second overlap', !acqCap({ tokens: 8, doomed: 2, mxn: 9, maxLeases: 7, spare: 2, leaseRows: 9 }).free);
  ok('O4 LIVE case: target 7 + standby 2 = 9 = MXN 9: tokens 9 -> no 10th row, no A before the lapse', !acqCap({ tokens: 9, doomed: 2, mxn: 9, maxLeases: 9, spare: 2, leaseRows: 9 }).free && acqCap({ tokens: 9, doomed: 2, mxn: 9, maxLeases: 9, spare: 2, leaseRows: 9 }).cap === 9);
  ok('O5 same cluster after the doomed token lapses (8 tokens, 1 doomed): A allowed', acqCap({ tokens: 8, doomed: 1, mxn: 9, maxLeases: 9, spare: 2, leaseRows: 9 }).free);
  const { o } = mk({ rows: [0, 1, 2, 3, 4, 5, 6, 7, 8], pol: { standby: 2, maxNodes: 7, target: 7, spare: 2, leaseRows: 9 } }); o.lastTable = await o.chain.table(); await o.needReplacement([]); const s = o.overlapStatus();
  ok('O6 overlapStatus: 9 tokens, MXN 9, no free row', s.tokens === 9 && s.mxn === 9 && s.freeRow === false && s.max === 1, JSON.stringify(s));
}

// ---- 4. TLS self-check: scans on every node, A gate (idle, blackout 21:05-22:15 Kyiv, V/U/K pending) ----
{ const { o } = mk({ rows: [0, 1, 2], hz: { [LID(0)]: 1000 + 15 * 3600 }, pol: { tlsDoom: true, tlsProbeMs: 0, tlsDoomChecks: 3, tlsDoomMs: 30 * 60_000, aloneMin: 3 } });
  o.probe = async (host) => ({ pub: 'ED' + host.slice(1, 2), tls: { publicOk: host === 'n0.example' ? false : true, source: 'ephemeral', why: '/contract/cfg/tlscert.pem: EACCES' } });
  for (let i = 0; i < 6; i++) { await PS(o); adv(10 * 60_000); }
  const armed = [...(o.tlsLow || new Map())].filter(([, e]) => e.armed).map(([l]) => l);
  ok('T1 a node that is NOT coordinator / renewer arms the TLS doom on its own (passive scan)', armed.join() === LID(0), armed.join() + ' status=' + JSON.stringify(o.tlsStatus()));
  ok('T2 signer refuses E of the TLS-doomed lease (survives a renewer change / restart of another node)', o.doomedLids(false).has(LID(0)));
  o.lastTable = await o.chain.table();
  T = new Date('2026-12-14T10:00:00Z').getTime(); ok('T3 gate: 12:00 Kyiv, idle -> TLS replacement allowed', o.tlsAGateWhy([]) === null, String(o.tlsAGateWhy([])));
  T = new Date('2026-12-14T19:30:00Z').getTime(); ok('T4 gate: 21:30 Kyiv -> blocked (21:05-22:15)', /21:05/.test(String(o.tlsAGateWhy([]))), String(o.tlsAGateWhy([])));
  T = new Date('2026-12-14T20:20:00Z').getTime(); ok('T4b gate: 22:20 Kyiv -> allowed again', o.tlsAGateWhy([]) === null);
  T = new Date('2026-12-14T10:00:00Z').getTime(); o.idle = () => false; ok('T5 gate: game not idle -> blocked', /idle/.test(String(o.tlsAGateWhy([]))));
  o.idle = () => true; o.props.set('U:x', { kind: 'U', relayed: false }); ok('T6 gate: U pending -> blocked', /V\/U\/K/.test(String(o.tlsAGateWhy([]))));
  o.props.clear(); o.deadLids.add('LDEAD'); ok('T7 a dead lease: gate does not apply (urgent replacement)', o.tlsAGateWhy([]) === null);
  o.deadLids.clear(); o.lapsedRecent = () => 1; ok('T8 after a lapse (lost slot) the gate no longer applies', o.tlsAGateWhy([]) === null);
}

// ---- renewer shift must not rotate for a deliberately not-extended lease ----
{ const { o } = mk({ rows: [0, 1], peers: [{ id: 2, host: 'n0.example', port: 1, pub: 'ED0' }, { id: 3, host: 'n1.example', port: 2, pub: 'ED1' }], hz: { [LID(0)]: 1000 + 8 * 3600, [LID(1)]: 1000 + 20 * 3600 } });
  o.repLow = new Map([[LID(0), { first: T - 5 * H, n: 9, at: T, armed: true }]]);
  const v = await o.staleShift(); ok('S1 staleShift ignores a doomed (TLS / rep) lease: renewer not rotated for it', v === 0, 'shift=' + v);
  o.repLow = new Map(); o.staleCache = null; const v2 = await o.staleShift(); ok('S2 a healthy overdue lease still rotates the renewer (watchdog: retry from another wallet)', v2 >= 1, 'shift=' + v2);
}
Date.now = realNow;
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + n); process.exit(fails ? 1 : 0);
