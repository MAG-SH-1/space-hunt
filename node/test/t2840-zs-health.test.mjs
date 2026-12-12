// t2840 zs (harness copied from t2838 zr): rosterSync on non-coordinators + survivor field (offline: in-process mesh, fake chain, fake relayer; nothing submitted to any network).
import { createHash, generateKeyPairSync } from 'node:crypto';
import { writeFileSync, readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net } from '../src/net.mjs';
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


// ===== t2840 zs: rosterSync on non-coordinators + survivor {on, since, reason} =====
{ const c = cluster(); const non = c.nodes.find(x => true && x.id === 8), coord = c.nodes[0];
  coord.secrets = non.secrets = { has: () => true, ask: () => {}, sec: {} };
  const kinds = spy(non); const out = await non.tick();
  ok('zs-1 non-coordinator tick returns early (no proposals)', Array.isArray(out) && out.length === 0 && kinds.length === 0, kinds.join());
  const st = non.selfhealStatus();
  ok('zs-2 non-coordinator: selfheal.rosterSync filled (was null)', !!st.rosterSync && Array.isArray(st.rosterSync.offRosterLive), JSON.stringify(st.rosterSync));
  ok('zs-3 off-roster live nodes listed (7, 8)', JSON.stringify([...st.rosterSync.offRosterLive].sort()) === '[7,8]', JSON.stringify(st.rosterSync.offRosterLive));
  ok('zs-4 survivor shape {on:false, since:number, reason:null} on a healthy ledger', st.survivor && st.survivor.on === false && typeof st.survivor.since === 'number' && st.survivor.reason === null, JSON.stringify(st.survivor));
  ok('zs-5 survivorStatus() === selfheal.survivor (same object for /health.survivor)', JSON.stringify(non.survivorStatus()) === JSON.stringify(st.survivor)); }
{ const c = cluster(), n = c.nodes[8], ro = await c.chain.roster();
  ok('zs-6 before any tick: survivor {on:false, since:null, reason:null}', JSON.stringify(n.survivorStatus()) === '{"on":false,"since":null,"reason":null}');
  n.degr = { degraded: true }; n.survNote(ro); const s1 = n.survivorStatus();
  ok('zs-7 degraded ledger -> on:true reason hook-degraded', s1.on === true && s1.reason === 'hook-degraded', JSON.stringify(s1));
  await new Promise(r => setTimeout(r, 5)); n.survNote(ro); ok('zs-8 since kept while the state is unchanged', n.survivorStatus().since === s1.since);
  n.degr = null; n.survNote({ ...ro, keys: ro.keys.slice(0, 2) }); ok('zs-9 roster shrunk -> reason roster-shrunk', n.survivorStatus().reason === 'roster-shrunk' && n.survivorStatus().on);
  n.policy.survivorMode = false; n.survNote(ro); ok('zs-10 kill switch -> on:false reason disabled', n.survivorStatus().on === false && n.survivorStatus().reason === 'disabled'); n.policy.survivorMode = undefined; }
{ const c = cluster(), coord = c.nodes[0]; coord.secrets = { has: () => true, ask: () => {}, sec: {} }; coord.pickHost = async () => null; const kinds = spy(coord); await coord.tick();
  ok('zs-11 coordinator still runs the main path past the early return (A decision reached)', coord.lastCoord === 0 && coord.events.some(e => e[1] === 'A skip'), 'lastCoord ' + coord.lastCoord + ' kinds ' + kinds.join() + ' ev ' + coord.events.slice(-4).map(e => e.slice(1).join(' ')).join(' | '));
  ok('zs-12 coordinator rosterSync filled too', !!coord.selfhealStatus().rosterSync); }
console.log('RESULT ' + results.filter(r => r.pass).length + '/' + results.length + (fails ? ' FAIL' : ' PASS'));
process.exit(fails ? 1 : 0);

