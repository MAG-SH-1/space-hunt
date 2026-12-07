// t2570 EVR caps: policy defaults, spend scan, alarms, /health status, LeaseOps guards (offline: fake RPC, in-process mesh, fake relayer; nothing submitted).
// mesh/chain helper copied from t2560-qcancel.test.mjs
import { createHash, generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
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
import { EvrCaps, capsPolicy, evrDelta, spendRows, evaluate, sumSince, CAP_DEFAULTS, EVR_ISSUER } from '../src/evr-caps.mjs';
const RE = 946684800, DAYMS = 86400_000;
// account_tx entry: pool sends a tx whose meta changes the pool<->issuer EVR line by -evr (pool low side unless hi)
const etx = ({ evr, at, ledger, acct = POOL, type = 'URITokenBuy', res = 'tesSUCCESS', hi = false, hash }) => {
  const b = v => ({ currency: 'EVR', issuer: 'rrrrrrrrrrrrrrrrrrrrBZbvji', value: String(v) });
  const before = 200, after = 200 - evr, s = hi ? -1 : 1;
  return { tx: { Account: acct, TransactionType: type, date: Math.floor(at / 1000) - RE, hash: hash || ('T' + ledger + '_' + evr), ledger_index: ledger },
    meta: { TransactionResult: res, AffectedNodes: [{ ModifiedNode: { LedgerEntryType: 'RippleState', PreviousFields: { Balance: b(s * before) },
      FinalFields: { Balance: b(s * after), LowLimit: { issuer: hi ? EVR_ISSUER : POOL }, HighLimit: { issuer: hi ? POOL : EVR_ISSUER } } } }] } };
};
function fakeRpc({ bal = 261.8, txs = [], cur = 1000, pageSize = 200, fail = null } = {}) {
  const st = { bal, txs, cur, calls: [] };
  st.rpc = async (m, p) => { st.calls.push([m, p]); if (fail && fail(m)) throw new Error('rpc down');
    if (m === 'account_lines') return { lines: st.bal === null ? [] : [{ account: EVR_ISSUER, currency: 'EVR', balance: String(st.bal) }] };
    if (m === 'ledger') return { ledger: { ledger_index: st.cur } };
    if (m === 'account_tx') { const all = st.txs.filter(e => e.tx.ledger_index >= p.ledger_index_min && e.tx.ledger_index <= p.ledger_index_max).sort((a, b) => a.tx.ledger_index - b.tx.ledger_index);
      const off = p.marker || 0, page = all.slice(off, off + Math.min(p.limit, pageSize)); return { transactions: page, ...(off + page.length < all.length ? { marker: off + page.length } : {}) }; }
    throw new Error('unexpected ' + m); };
  return st;
}
const T0 = Date.UTC(2026, 11, 5, 0, 0, 0);

// ---- 1 policy defaults / settings / off ----
{ const d = capsPolicy({}); ok('defaults = approved values (1/25/3/9/90/50/100) when fields absent', JSON.stringify({ ...d, source: undefined }) === JSON.stringify({ ...CAP_DEFAULTS, source: undefined }) && Object.values(d.source).every(s => s === 'default'));
  const s = capsPolicy({ leaseAlarmEvrPerDay: 2, rshuntFloorEvr: 0, restorerMaxLeases: 'x', rshuntAlarmEvr: -1 });
  ok('settings value wins, 0 kept (= off), bad / negative -> default', s.leaseAlarmEvrPerDay === 2 && s.source.leaseAlarmEvrPerDay === 'settings' && s.rshuntFloorEvr === 0 && s.restorerMaxLeases === 9 && s.source.restorerMaxLeases === 'default' && s.rshuntAlarmEvr === 100);
  ok('null ops -> defaults', capsPolicy(null).rshuntFloorEvr === 50); }
// ---- 2 evrDelta / spendRows ----
{ ok('evrDelta pool low side: -0.264', Math.abs(evrDelta(etx({ evr: 0.264, at: T0, ledger: 5 }).meta, POOL) + 0.264) < 1e-9);
  ok('evrDelta pool high side: -0.5', Math.abs(evrDelta(etx({ evr: 0.5, at: T0, ledger: 5, hi: true }).meta, POOL) + 0.5) < 1e-9);
  ok('evrDelta other line -> null', evrDelta(etx({ evr: 1, at: T0, ledger: 5 }).meta, 'rOther') === null);
  const rows = spendRows([etx({ evr: 0.264, at: T0, ledger: 5 }), etx({ evr: 9, at: T0, ledger: 6, acct: 'rHost' }), etx({ evr: 3, at: T0, ledger: 7, res: 'tecHOOK_REJECTED' }), etx({ evr: -2, at: T0, ledger: 8 })], POOL);
  ok('spendRows: only pool-sent, tesSUCCESS, EVR outflow', rows.length === 1 && rows[0].evr === 0.264 && rows[0].at === T0, JSON.stringify(rows));
  ok('sumSince window', sumSince([{ at: T0 - 2 * DAYMS, evr: 5 }, { at: T0 - 1000, evr: 0.5 }], T0 - DAYMS) === 0.5); }
// ---- 3 evaluate: each limit ----
{ const pol = capsPolicy({});
  ok('leaseAlarmEvrPerDay: 1.01/24h -> LEASE_DAY, 1.0 -> none', evaluate({ pol, balance: 200, spend24h: 1.01, spend30d: 2 }).alarms.join() === 'LEASE_DAY' && evaluate({ pol, balance: 200, spend24h: 1, spend30d: 2 }).alarms.length === 0);
  ok('leaseAlarmEvr30d: 25.5 -> LEASE_30D', evaluate({ pol, balance: 200, spend24h: 0, spend30d: 25.5 }).alarms.join() === 'LEASE_30D');
  ok('rshuntAlarmEvr: 99 -> RSHUNT_LOW, leases still ok', (() => { const v = evaluate({ pol, balance: 99, spend24h: 0, spend30d: 0 }); return v.alarms.join() === 'RSHUNT_LOW' && v.leaseOk; })());
  ok('rshuntFloorEvr: 49.9 -> RSHUNT_FLOOR and RSHUNT_LOW both fire, acquireOk false, extendOk true', (() => { const v = evaluate({ pol, balance: 49.9, spend24h: 0, spend30d: 0 }); return v.alarms.includes('RSHUNT_FLOOR') && v.alarms.includes('RSHUNT_LOW') && v.alarms.filter(a=>a==='RSHUNT_FLOOR').length===1 && !v.acquireOk && v.extendOk && !v.leaseOk; })());
  ok('unknown balance / spend -> no alarm, leases ok (no-op)', (() => { const v = evaluate({ pol, balance: null, spend24h: null, spend30d: null }); return !v.alarms.length && v.leaseOk; })());
  ok('floor 0 = off', evaluate({ pol: capsPolicy({ rshuntFloorEvr: 0 }), balance: 1, spend24h: 0, spend30d: 0 }).leaseOk); }
// ---- 4 EvrCaps: balance, coordinator spend scan, incremental + file, alarms log once, health status ----
{ const dir = mkdtempSync(join(tmpdir(), 'evrcaps-')), file = join(dir, 'evr-spend.json'); let now = T0; const logs = [];
  const f = fakeRpc({ bal: 261.8, cur: 1000, txs: [etx({ evr: 0.3, at: T0 - 3600_000, ledger: 900 }), etx({ evr: 0.8, at: T0 - 2 * 3600_000, ledger: 901 }), etx({ evr: 20, at: T0 - 10 * DAYMS, ledger: 902 }), etx({ evr: 50, at: T0 - 40 * DAYMS, ledger: 903 })] });
  const c = new EvrCaps({ rpc: f.rpc, pool: POOL, ops: {}, isCoord: async () => true, file, log: (...a) => logs.push(a.join(' ')), now: () => now });
  const s = await c.update();
  ok('balance read (account_lines peer = EVR issuer)', s.balanceEvr === 261.8 && f.calls.some(([m, p]) => m === 'account_lines' && p.peer === EVR_ISSUER));
  ok('spend 24h = 1.1 -> LEASE_DAY alarm; 30d = 21.1 (40-day-old row ignored)', s.spend24h === 1.1 && s.spend30d === 21.1 && s.alarms.join() === 'LEASE_DAY', JSON.stringify(s));
  ok('alarm logged once with EVR ALARM prefix', logs.filter(l => l.startsWith('EVR ALARM LEASE_DAY')).length === 1);
  ok('/health status shape: caps, source, alarms, acquireOk/extendOk, restorer note', s.caps.rshuntFloorEvr === 50 && s.source.rshuntFloorEvr === 'default' && s.acquireOk === true && s.extendOk === true && s.leaseOk === true && /restorer-a/.test(s.restorerCaps) && s.spendComplete === true);
  await c.update(); ok('no repeat log while alarm stays', logs.filter(l => l.startsWith('EVR ALARM LEASE_DAY')).length === 1);
  const j = JSON.parse(readFileSync(file, 'utf8')); ok('spend file persisted (rows, lastLedger = current)', j.lastLedger === 1000 && j.rows.length >= 3);
  // incremental: new tx at ledger 1005; restart from file must not double count
  f.cur = 1010; f.txs.push(etx({ evr: 0.1, at: T0 + 60_000, ledger: 1005 })); now = T0 + 120_000;
  const c2 = new EvrCaps({ rpc: f.rpc, pool: POOL, ops: {}, isCoord: async () => true, file, log: () => {}, now: () => now });
  f.calls.length = 0; const s2 = await c2.update();
  ok('restart: resumes from lastLedger+1, no double count (24h 1.2)', s2.spend24h === 1.2 && f.calls.find(([m]) => m === 'account_tx')[1].ledger_index_min === 1001, JSON.stringify(s2.spend24h));
  // spend later drops: alarm cleared
  now = T0 + 2 * DAYMS; f.cur = 1100; const s3 = await c2.update();
  ok('alarm clears after 24h window passes', !s3.alarms.includes('LEASE_DAY') && s3.spend24h === 0);
  // balance falls: low, then floor -> guard refuses
  f.bal = 80; await c.update(); ok('balance 80 -> RSHUNT_LOW, guard still ok', c.status().alarms.includes('RSHUNT_LOW') && c.leaseGuard('A').ok);
  f.bal = 40; await c.update(); const gA = c.leaseGuard('A'), gE = c.leaseGuard('E');
  ok('balance 40 -> RSHUNT_FLOOR and RSHUNT_LOW logged separately; A refused, E allowed', !gA.ok && /below rshuntFloorEvr 50/.test(gA.why) && /no A/.test(gA.why) && gE.ok && logs.some(l => /EVR ALARM RSHUNT_FLOOR/.test(l)) && logs.some(l => /EVR ALARM RSHUNT_LOW/.test(l)), gA.why);
  f.bal = 120; await c.update(); ok('balance back 120 -> both alarms cleared + A ok', c.leaseGuard('A').ok && logs.some(l => /cleared RSHUNT_FLOOR/.test(l)) && logs.some(l => /cleared RSHUNT_LOW/.test(l))); }
// ---- 5 follower does not scan (scanAll:false; the t2570r default scans on every node: see t2570r-evr-rpc.test.mjs); RPC down -> no block; stale balance -> no block ----
{ const f = fakeRpc({ bal: 10 }); let now = T0; const c = new EvrCaps({ rpc: f.rpc, pool: POOL, isCoord: async () => false, scanAll: false, now: () => now });   // t2570r: scanAll:false = the old coordinator-only mode
  const s = await c.update(); ok('follower (scanAll:false / ops.evrCapsScanAll=false): balance yes, no account_tx scan, spend null', s.balanceEvr === 10 && !f.calls.some(([m]) => m === 'account_tx') && s.spend24h === null);
  ok('follower still enforces floor on its own signature', !c.leaseGuard('A').ok);
  now = T0 + 2 * 3600_000; ok('balance older than max(3 x every, 1 h) -> unknown -> no block', c.leaseGuard('A').ok);
  const f2 = fakeRpc({ fail: () => true }); const c2 = new EvrCaps({ rpc: f2.rpc, pool: POOL, isCoord: async () => true });
  const s2 = await c2.update(); ok('RPC down: error in status, guard ok (no-op)', /balance: rpc down/.test(s2.error) && c2.leaseGuard('E').ok); }
// ---- 6 backfill bounded by pages; resumes ----
{ const txs = []; for (let i = 0; i < 50; i++) txs.push(etx({ evr: 0.01, at: T0 - 1000 * i, ledger: 500 + i }));
  const f = fakeRpc({ txs, cur: 600, pageSize: 10 }); const c = new EvrCaps({ rpc: f.rpc, pool: POOL, isCoord: async () => true, backfillPages: 2, now: () => T0 });
  await c.update(); ok('backfill limited to 2 pages, spendComplete false', c.status().spendComplete === false && f.calls.filter(([m]) => m === 'account_tx').length === 2 && c.rows.length === 20);
  for (let k = 0; k < 3; k++) await c.update(); ok('later runs complete the scan without duplicates (50 rows, 0.5 EVR)', c.status().spendComplete === true && c.rows.length === 50 && sumSince(c.rows, 0) === 0.5, c.rows.length + ' ' + sumSince(c.rows, 0)); }
// ---- 7 maxLeasesGuard ----
{ const c = new EvrCaps({ rpc: fakeRpc().rpc, pool: POOL });
  ok('restorerMaxLeases 9: 8 tokens ok, 9 refused', c.maxLeasesGuard(8).ok && !c.maxLeasesGuard(9).ok && /restorerMaxLeases 9/.test(c.maxLeasesGuard(9).why));
  ok('restorerMaxLeases 0 = off', new EvrCaps({ rpc: fakeRpc().rpc, pool: POOL, ops: { restorerMaxLeases: 0 } }).maxLeasesGuard(20).ok); }
// ---- 8 LeaseOps integration: floor blocks E relays and A signatures, restorerMaxLeases blocks A ----
const capsWith = async bal => { const c = new EvrCaps({ rpc: fakeRpc({ bal }).rpc, pool: POOL, isCoord: async () => false }); await c.update(); return c; };
const relE = c => c.sent.filter(s => params(s.inv).LOP === '45').length;
{ const c = cluster({ policy: NEWPOL }); await c.nodes[0].tick(); await sleep(300);
  ok('baseline (no caps): extend of lease 2 relayed', relE(c) >= 1, String(relE(c))); }
{ const c = cluster({ policy: NEWPOL }); const caps = await capsWith(200); c.nodes.forEach(n => { n.caps = caps; }); await c.nodes[0].tick(); await sleep(300);
  ok('caps, balance 200: extend still relayed', relE(c) >= 1); }
{ const c = cluster({ policy: NEWPOL }); const caps = await capsWith(40); c.nodes.forEach(n => { n.caps = caps; }); await c.nodes[0].tick(); await sleep(300);
  ok('caps, balance 40 < floor: extend still relayed (E allowed)', relE(c) >= 1, String(relE(c))); }
{ const c = cluster({ policy: { ...NEWPOL, autoReplace: true } }), n = c.nodes[1]; const b = { host: HOSTR, lxp: NOW + 300, p: { ltk: LTK, lxp: NOW + 300 } };
  n.caps = await capsWith(40); let r = await n.check('A', b); ok('A refused below floor (signer side)', /rshuntFloorEvr/.test(r.why || ''), r.why);
  n.caps = await capsWith(200); c.st.rows = Array.from({ length: 9 }, (_, i) => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i }));
  r = await n.check('A', b); ok('A refused at 9 lease tokens (restorerMaxLeases)', /restorerMaxLeases 9/.test(r.why || ''), r.why);
  c.st.rows = c.st.rows.slice(0, 5); r = await n.check('A', b); ok('A with 5 tokens: not refused by caps (other checks decide)', !/restorerMaxLeases|rshuntFloorEvr/.test(r.why || ''), r.why);
  n.caps = null; r = await n.check('A', b); ok('no caps object (old wiring) -> unchanged behaviour', !/restorerMaxLeases|rshuntFloorEvr/.test(r.why || ''), r.why); }
writeFileSync(new URL('./results-t2570-evr-caps.json', import.meta.url), JSON.stringify({ results, fails }, null, 1));
console.log(fails ? fails + ' FAIL' : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
