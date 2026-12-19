// t2843 zu: A budget lost-slot path (header copied from t2838-zr harness). Original: t2838 zr node-outage fixes 1-5 (offline: in-process mesh, fake chain, fake relayer; nothing submitted to any network).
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

const MIN = 60_000, H = 3600_000, ago = ms => Date.now() - ms;
// ===== U: AcqBudget unit =====
{ const b = new AcqBudget({ maxAcquirePerDay: 4, maxReplacePerDay: 6 });
  ok('U1 fresh budget: repl via daily', b.allowedFor('repl', { lost: 0, hardCap: 9 }).via === 'daily');
  b.log.repl = [...Array(6)].map((_, i) => ago(5 * H + i));
  ok('U2 repl spent, lost 0: refused (runaway guard keeps the old behaviour)', b.allowedFor('repl', { lost: 0, hardCap: 9 }).ok === false && /no lost roster slot/.test(b.allowedFor('repl', { lost: 0, hardCap: 9 }).why));
  const v = b.allowedFor('repl', { lost: 1, hardCap: 9 }); ok('U3 repl spent, 1 slot lost (planned lease end): allowed via lost-slot', v.ok && v.via === 'lost-slot', v.why);
  ok('U4 same with legacy allowed() is still false (old API unchanged)', b.allowed('repl') === false);
  ok('U5 grow never gets the lost-slot path', (() => { b.log.grow = [...Array(4)].map(() => ago(H)); const g = b.allowedFor('grow', { lost: 3, hardCap: 9 }); return !g.ok && /growth never/.test(g.why); })());
  // one A per lost slot inside the cover window
  b.log.repl.push(ago(5 * MIN)); ok('U6 1 slot lost and a replacement A was sent 5 min ago: refused (no double A for one slot)', b.allowedFor('repl', { lost: 1, hardCap: 9 }).ok === false);
  ok('U7 2 slots lost, 1 A 5 min ago: the second slot is allowed', b.allowedFor('repl', { lost: 2, hardCap: 9 }).ok === true);
  b.log.repl = b.log.repl.filter(t => t < ago(H)); ok('U8 A older than the cover window no longer covers (host never answered -> retry)', b.allowedFor('repl', { lost: 1, hardCap: 9 }).ok === true);
  // hard cap = roster slots per 24 h
  b.log.exempt = [...Array(9)].map((_, i) => ago(2 * H + i)); const hc = b.allowedFor('repl', { lost: 5, hardCap: 9 });
  ok('U9 hard cap: 9 lost-slot A in 24 h (= roster slots) -> refused even with slots lost', !hc.ok && /hard cap 9\/9/.test(hc.why), hc.why);
  b.log.exempt = b.log.exempt.slice(0, 8); ok('U10 8/9 -> one more allowed', b.allowedFor('repl', { lost: 5, hardCap: 9 }).ok === true);
  b.log.exempt = [...Array(9)].map((_, i) => Date.now() - 25 * H - i); ok('U11 exempt stamps older than 24 h expire', b.allowedFor('repl', { lost: 5, hardCap: 9 }).ok === true);
  ok('U12 hardCap 0 / junk lost = never exempt', !b.allowedFor('repl', { lost: 3, hardCap: 0 }).ok && !b.allowedFor('repl', { lost: NaN, hardCap: 9 }).ok);
  const b2 = new AcqBudget({ maxAcquirePerDay: 4, maxReplacePerDay: 6 }); b2.note('repl', Date.now(), { exempt: true }); b2.note('repl');
  ok('U13 note(exempt) counts in repl AND exempt; plain note only in repl', b2.count('repl') === 2 && b2.count('exempt') === 1); }

// ===== C: coordinator (LeaseOps.tick) =====
const mkSim = ({ rows = 8, files = false } = {}) => { const c = cluster({ files, up: [0], staleKeys: [1, 2, 3, 4] }), n = c.nodes[0]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 2 * HOUR); c.st.rows = c.st.rows.slice(0, rows);
  n.secrets = { has: () => true, ask: () => {}, sec: {} }; n.pickHost = async () => ({ host: HOSTR, hostKey: KEYS[8].pubHex, ltk: 'AB'.repeat(32) }); return { c, n }; };
const spyA = n => { const seen = []; const op = n.propose.bind(n); n.propose = async (k, b, ...x) => { if (k === 'A') { seen.push({ exempt: !!n.nextExempt, akind: x[0] }); return null; } return op(k, b, ...x); }; return seen; };
const spend = n => { n.budget.log.repl = [...Array(6)].map((_, i) => Date.now() - 5 * HOUR - i); };
{ const { n } = mkSim({ rows: 7 }); spend(n); const seen = spyA(n); await n.tick();
  ok('C1 repl budget 6/6 spent + 2 slots lost (7 of 9 rows): A IS proposed (lost-slot, exempt flag set)', seen.length === 1 && seen[0].exempt === true && seen[0].akind === 'repl', JSON.stringify(seen) + ' ' + skips(n).slice(-1)[0]);
  const s = n.selfhealStatus(); ok('C2 /health selfheal.acqBudget shows lost 2, via lost-slot, hardCap 18 (t3043 burst), exempt count', s.acqBudget.lost === 2 && s.acqBudget.via === 'lost-slot' && s.acqBudget.hardCap === 18 && s.acqBudget.exempt === 0 && s.aSkip === null, JSON.stringify(s.acqBudget)); }
{ const { n } = mkSim({ rows: 9 }); spend(n); const seen = spyA(n); await n.tick();   // all 9 rows owned, none dead flagged: no lost slot
  ok('C3 runaway guard: budget spent and NO lost slot (9/9 rows live) -> no A, reason in /health aSkip', seen.length === 0 && /budget\.allowed false \(repl\).*no lost roster slot/.test(n.selfhealStatus().aSkip?.why || ''), n.selfhealStatus().aSkip?.why); }
{ const { n } = mkSim({ rows: 7 }); spend(n); n.budget.log.exempt = [...Array(18)].map((_, i) => Date.now() - 3 * HOUR - i); const seen = spyA(n); await n.tick();
  ok('C4 runaway guard (t3043): 18 lost-slot A already in 24 h (burst hard cap = 2*9) -> no A even with 2 slots lost', seen.length === 0 && /hard cap 18\/18/.test(n.selfhealStatus().aSkip?.why || ''), n.selfhealStatus().aSkip?.why); }
{ const { n } = mkSim({ rows: 7 }); spend(n); n.budget.log.repl.push(Date.now() - 2 * MIN); n.budget.log.repl.push(Date.now() - 3 * MIN); const seen = spyA(n); await n.tick();
  ok('C5 2 slots lost and 2 replacement A sent 2-3 min ago: no third A for the same slots', seen.length === 0 && /already covered/.test(n.selfhealStatus().aSkip?.why || ''), n.selfhealStatus().aSkip?.why); }
{ const { n } = mkSim({ rows: 7 }); const seen = spyA(n); await n.tick();   // budget NOT spent: unchanged daily path, not exempt
  ok('C6 budget not spent: A via the daily budget, not flagged exempt (old behaviour unchanged)', seen.length === 1 && seen[0].exempt === false); }
{ const { n } = mkSim({ rows: 8 }); n.markDead && n.markDead(n.lastTable?.[0]?.lid || '', 'x'); spend(n); const seen = spyA(n); await n.tick();
  ok('C7 planned lease end: 8 of 9 rows (n31 row burned), budget spent -> A proposed once', seen.length === 1 && seen[0].exempt === true, skips(n).slice(-1)[0]); }
// restart: lost-slot counters + lapse log persist; lapse tracking
{ const { c, n } = (() => { const c = cluster({ files: true, up: [0], staleKeys: [1, 2, 3, 4] }); return { c, n: c.nodes[0] }; })();
  n.budget.note('repl', Date.now(), { exempt: true }); n.lapseLog = [Date.now() - H]; n.saveAcq(); const n2 = c.make(0);
  ok('C8 restart keeps exempt log (1) and lapse log (1)', n2.budget.count('exempt') === 1 && n2.lapsedRecent() === 1);
  const n3 = c.make(0); n3.trackLapses(c.st.rows); n3.trackLapses(c.st.rows.slice(0, 8)); ok('C9 trackLapses: a row that disappears from the table is logged once', n3.lapsedRecent() === 2); n3.trackLapses(c.st.rows.slice(0, 8)); ok('C9b no new lapse when nothing changed', n3.lapsedRecent() === 2); }

// ===== S: signer own-view limit =====
{ const c = cluster({ up: [0] }), n = c.nodes[0]; c.chain.hostCheck = async () => ({ why: 'STUB hostCheck reached' }); const now = await c.chain.now(); const mkB = () => ({ host: HOSTR, lxp: now + 600, p: {} });
  n.acqLog = [...Array(10)].map((_, i) => Date.now() - 4 * HOUR - i);   // maxAcquirePerDay 4 + maxReplacePerDay 6 = 10 signed already
  c.st.rows = c.st.rows.slice(0, 9); let r0 = await n.check('A', mkB()); ok('S1 signer: 10 signed, 0 lost slots (9 rows) -> refused (MXN 9 / max nodes gate, before the limit)', /acquire\+replace limit per 24h reached/.test(r0.why || '') || /max nodes|MXN/.test(r0.why || ''), r0.why);
  c.st.rows = c.st.rows.slice(0, 7); const r1 = await n.check('A', mkB()); ok('S2 signer: 10 signed but 2 slots lost in MY view -> the limit does not stop it (next gate is a later one)', r1.why === 'STUB hostCheck reached', r1.why);
  n.acqLog = [...Array(10 + 18)].map((_, i) => Date.now() - 4 * HOUR - i); const r2 = await n.check('A', mkB()); ok('S3 signer (t3043): 28 signed (limit 10 + burst hard cap 18) -> refused even with slots lost', /acquire\+replace limit per 24h reached .*hard cap 18/.test(r2.why || ''), r2.why); }

writeFileSync(new URL('./results-t2843-zu.json', import.meta.url), JSON.stringify({ fails, results }, null, 1));
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
