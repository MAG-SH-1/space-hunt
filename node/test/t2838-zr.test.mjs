// t2838 zr: node-outage fixes 1-5 (offline: in-process mesh, fake chain, fake relayer; nothing submitted to any network).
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

// ===== (1) survivor mode / aloneMin =====
{ const c = cluster({ up: [0] }), n = c.nodes[0], ro = await c.chain.roster();
  ok('(1) survivorOk: healthy ledger (not degraded, n 5) -> false', n.survivorOk(ro) === false);
  n.degr = { degraded: true }; ok('(1) survivorOk: lease hook degraded -> true', n.survivorOk(ro) === true);
  n.degr = null; ok('(1) survivorOk: roster shrunk by DEATH (n 2) -> true', n.survivorOk({ ...ro, keys: ro.keys.slice(0, 2), M: 2 }) === true);
  n.policy.survivorMode = false; n.degr = { degraded: true }; ok('(1) survivorMode false = kill switch', n.survivorOk(ro) === false); n.policy.survivorMode = undefined; }
{ const c = cluster({ up: [0] }), n = c.nodes[0]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 2 * HOUR); const ro = await c.chain.roster();
  n.degr = { degraded: false }; ok('(1) alone, ledger NOT degraded (partition possible) -> nobody dead (aloneMin kept)', (await n.deadPeers(ro)).length === 0);
  n.degr = { degraded: true }; const d = await n.deadPeers(ro); ok('(1) alone + ledger degraded -> the 8 silent peers are dead (1 vote = all live nodes)', d.length === 8, d.map(p => p.id).join());
  n.probe = async (h) => (h === DOM(3) ? { pub: KEYS[3].pubHex } : null); const d2 = await n.deadPeers(ro); ok('(1) a peer answering /health with its key is never dead', d2.length === 7 && !d2.some(p => p.id === 3)); }
{ const c = cluster({ up: [0, 1] }), n = c.nodes[0]; age(n, [2, 3, 4, 5, 6, 7, 8], 2 * HOUR); n.degr = { degraded: true };
  n.probe = async (h, p) => (h === DOM(1) ? { pub: KEYS[1].pubHex, links: [0] } : null);
  const d = await n.deadPeers(await c.chain.roster()); ok('(1) two survivors: dead needs BOTH live votes (votes = min(3, live 2))', d.length === 7, String(d.length));
  n.probe = async (h, p) => (h === DOM(1) ? { pub: KEYS[1].pubHex, links: [0, 4] } : null);
  const d2 = await n.deadPeers(await c.chain.roster()); ok('(1) two survivors: peer 4 still linked from node 1 -> not dead', !d2.some(p => p.id === 4) && d2.length === 6); }
{ const nm = readFileSync(new URL('../scripts/node-main.mjs', import.meta.url), 'utf8'), lp = readFileSync(new URL('../src/lead-policy.mjs', import.meta.url), 'utf8');
  ok('(1) game quorum untouched: node-main quorum max(3, M)', /quorum: Math\.max\(3, Number\(r\.M\) \|\| 3\)/.test(nm));
  ok('(1) zq sales gate untouched: gateOf no-quorum', /no-quorum/.test(lp));
  ok('(1) stage string zx (t2851: was zv)', nm.includes("stage: 't2400c5f2b4cwqehrzx'") && !nm.includes('cwqehrzq')); }

// ===== SIM A: one-node survivor, ROSTER key (n27-type) =====
{ const c = cluster({ up: [0], staleKeys: [1, 2, 3, 4] }), n = c.nodes[0]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 2 * HOUR);
  c.st.rows = c.st.rows.slice(0, 7);   // two dead hosts' tokens lapsed -> 7 tokens, MXN 9: a row is free
  n.secrets = { has: () => true, ask: () => {}, sec: {} }; n.pickHost = async () => ({ host: HOSTR, hostKey: KEYS[8].pubHex, ltk: 'AB'.repeat(32), price: 0.011, ceiling: 0.011 });
  const kinds = spy(n); await n.tick();
  ok('SIM A roster survivor: ledger degraded -> coordinates alone', !!(n.degr && n.degr.degraded) && n.lastCoord === 0);
  ok('SIM A: A proposed (replacement, 1-signer degraded mode)', kinds.includes('A'), kinds.join());
  const eLids = kinds.filter(k => k.startsWith('E:')).map(k => k.slice(2));
  ok('SIM A (5): E only for its own live lease, none for the 6 dead peers', eLids.length === 1 && eLids[0] === LID(0).slice(0, 6), eLids.join());
  ok('SIM A: replacement counted as repl (dead roster nodes known)', (await n.deadRosterPeers(await c.chain.roster())).length === 6); }
// DAQ read from the hook: current limits (DAQ 2) vs new (DAQ 4)
{ const c = cluster({ up: [0], staleKeys: [1, 2, 3, 4], dgp: { daq: 2, ddc: 1, acq: 2, spent: 0.05 } }), n = c.nodes[0]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 2 * HOUR); c.st.rows = c.st.rows.slice(0, 7);
  n.secrets = { has: () => true, ask: () => {}, sec: {} }; n.pickHost = async () => ({ host: HOSTR, hostKey: KEYS[8].pubHex, ltk: 'AB'.repeat(32) });
  const kinds = spy(n); await n.tick();
  ok('DAQ 2 (live hook), 2 degraded A today -> no A (fee saved), reason from the hook', !kinds.includes('A') && skips(n).some(s => /DAQ 2\/day/.test(s)), skips(n).slice(-1)[0]);
  c.st.dgp = { daq: 4, ddc: 3, acq: 2, spent: 0.05 }; n.dcCache = null; n.acqBackoff = 0; const k2 = spy(n); await n.tick();
  ok('DAQ 4 (new SetHook), same day -> A allowed again (limits not hard-coded)', k2.includes('A'), k2.join());
  c.st.dgp = { daq: 4, ddc: 3, acq: 0, spent: 3 }; n.dcCache = null; n.acqBackoff = 0; n.done.clear(); n.props.clear(); const k3 = spy(n); await n.tick();
  ok('DDC used up (3 of 3 EVR) -> no degraded A and no degraded E', !k3.includes('A') && !k3.some(k => k.startsWith('E')), k3.join()); }

// ===== SIM B: one-node survivor OFF-roster (n29 / n31 type) =====
{ const c = cluster({ up: [7], staleKeys: [0, 1, 2, 3, 4] }), n = c.nodes[7]; age(n, [0, 1, 2, 3, 4, 5, 6, 8], 2 * HOUR);
  n.secrets = { has: () => false, ask: () => {}, sec: {} }; n.pickHost = async () => ({ host: HOSTR, hostKey: KEYS[8].pubHex, ltk: 'AB'.repeat(32) });
  await n.tick(); await new Promise(r => setTimeout(r, 20));
  ok('SIM B off-roster survivor: no key in the roster -> signs nothing, sends no tx (hook would reject; no SetHook path)', c.sent.length === 0, String(c.sent.length));
  const snap = { dth: { flg: 3 }, E: 30, roster: [0, 1, 2, 3, 4].map(i => ({ slot: i, pubHex: KEYS[i].pubHex, dead: true, why: 'expired' })), standby: [5, 6].map((i, j) => ({ sslot: j, pubHex: KEYS[i].pubHex, dead: true, why: 'expired', at: NOW - 86400 })), pending: [], binding: () => ({ lid: null }), tok: async () => null, rows: [], now: NOW, sba: 3600 };
  const ops = await planOps(snap, { pubHex: KEYS[7].pubHex });
  ok('SIM B: off-roster survivor still plans DEATH-ops (no signature) for dead roster + standby keys', ops.filter(o => o.kind === 'D').length === 3 && ops[0].nsl === 0x40, ops.map(o => o.kind + o.nsl.toString(16)).join());
  ok('SIM B: no TAKEOVER for an off-roster node (hook needs a standby key) -> captain path', !ops.some(o => o.kind === 'O'));
  const rs = n.rosterSyncOf(await c.chain.roster()); ok('(3) rosterSync status: off-roster live [7], 7 dead slots', rs.offRosterLive.join() === '7' && rs.deadSlots.length === 7, JSON.stringify(rs)); }
// (3) roster sync: standby / rotation candidate = live non-roster peer with the LONGEST own lease
{ const c = cluster({}), n = c.nodes[0]; n.lastTable = c.st.rows; c.st.hz[LID(7)] = NOW + 30 * 3600; c.st.hz[LID(8)] = NOW + 2 * 3600;
  const order = (await n.byLease([n.peers[7], n.peers[8]])).map(p => p.id); ok('(3) byLease: node 7 (30 h left) before node 8 (2 h left; old rule = highest id 8)', order.join() === '7,8', order.join());
  c.st.hz[LID(7)] = NOW + 2 * 3600; c.st.hz[LID(8)] = NOW + 2 * 3600; ok('(3) equal leases -> highest id (old order kept)', (await n.byLease([n.peers[7], n.peers[8]]))[0].id === 8); }

// ===== (2) restart mid-recovery: budget persisted =====
{ const c = cluster({ files: true, policy: { maxReplacePerDay: 3 } }), n = c.nodes[0];
  n.budget.note('repl'); n.budget.note('repl'); n.budget.note('grow'); n.acqCount(); n.acqLog.push(Date.now()); (n.acqTagT ||= new Map()).set('rHost:1', Date.now()); n.acqTags = new Set(['rHost:1']); n.saveAcq();
  const f = join(c.dir, 'n0-acq-budget.json'); ok('(2) budget file written atomically', existsSync(f) && !existsSync(f + '.tmp'));
  const n2 = c.make(0); ok('(2) after restart: repl 2, grow 1, signer log 1 restored', n2.budget.count('repl') === 2 && n2.budget.count('grow') === 1 && n2.acqCount() === 1 && n2.acqTags.has('rHost:1'));
  n2.budget.note('repl'); const n3 = c.make(0); ok('(2) restart again: repl budget 3/3 -> no more replacement A (was reset to 0 before)', n3.budget.allowed('repl') === false);
  writeFileSync(f, JSON.stringify({ repl: [Date.now() - 25 * HOUR, Date.now() + 99 * HOUR], grow: 'x', sign: [1] })); const n4 = c.make(0);
  ok('(2) entries > 24 h dropped, future stamp clamped, junk ignored', n4.budget.count('repl') === 1 && n4.budget.count('grow') === 0 && n4.acqCount() === 0);
  writeFileSync(f, '{bad json'); let thrown = false; try { c.make(0); } catch { thrown = true; } ok('(2) unreadable file = empty budget, no crash', !thrown); }
// ===== SIM C: double outage within 24 h + restart =====
{ const c = cluster({ files: true, up: [0], staleKeys: [1, 2, 3, 4] }), n = c.nodes[0]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 2 * HOUR); c.st.rows = c.st.rows.slice(0, 7);
  n.secrets = { has: () => true, ask: () => {}, sec: {} }; n.pickHost = async () => ({ host: HOSTR, hostKey: KEYS[8].pubHex, ltk: 'AB'.repeat(32) });
  for (let i = 0; i < 6; i++) n.budget.note('repl');   // outage 1 used the whole repl budget (6/24 h)
  const n2 = c.make(0); age(n2, [1, 2, 3, 4, 5, 6, 7, 8], 2 * HOUR); n2.secrets = n.secrets; n2.pickHost = n.pickHost; const kinds = spy(n2); await n2.tick();
  /* t2843 zu: the 6 stamps are 'now' (just sent) and cover the 2 lost slots inside the 20 min cover window; the restart does not reset the counter */ ok('SIM C (zu): outage 2 right after a restart -> repl budget still spent (not reset), the 6 A just sent cover the 2 lost slots: no A', !kinds.includes('A') && skips(n2).some(s => /budget\.allowed false \(repl\)/.test(s)), skips(n2).slice(-1)[0]); }

// ===== (5) dead lease gets no E =====
{ const c = cluster({ policy: { renewStaleS: 0 } }), n = c.nodes[0]; c.st.hb[H20(3)] = NOW + RIPPLE_EPOCH - 5 * 3600;   // host 3 heartbeat 5 h old > HBW 2 h
  const kinds = spy(n); await n.tick(); const e = kinds.filter(k => k.startsWith('E:')).map(k => k.slice(2));
  ok('(5) heartbeat older than HBW -> that lease gets no E (hook would reject)', !e.includes(LID(3).slice(0, 6)) && e.length === 8, e.length + '');
  ok('(5) logged once', n.events.filter(x => /not extending: host heartbeat/.test(x[1])).length === 1);
  c.st.hb[H20(3)] = NOW + RIPPLE_EPOCH - 60; n.hbCache = null; n.done.clear(); n.props.clear(); const k2 = spy(n); await n.tick();
  ok('(5) heartbeat fresh again -> E resumes (reversible)', k2.includes('E:' + LID(3).slice(0, 6))); }
{ const c = cluster({ up: [0, 1, 2, 3, 4, 5, 6, 7], policy: { renewStaleS: 0 } }), n = c.nodes[0]; age(n, [8], 2 * HOUR);   // off-roster node 8 dead, majority of the cluster alive
  n.probe = async (h) => { const i = Number(String(h).slice(1, 2)); return i === 8 ? null : { pub: KEYS[i].pubHex, links: [0, 1, 2, 3, 4, 5, 6, 7] }; };
  const kinds = spy(n); await n.tick(); const e = kinds.filter(k => k.startsWith('E:')).map(k => k.slice(2));
  ok('(5) dead OFF-roster peer (majority unreachable) -> its lease gets no E (was extended before zr)', !e.includes(LID(8).slice(0, 6)) && e.length === 8, e.length + ''); }

// ===== (4) minLive / cleanup in a ledger outage =====
{ const cp = cleanupPolicy({}); ok('(4) defaults: minLive 5, outage cooldown 30 min', cp.minLive === 5 && cp.outageCooldownMs === 30 * 60_000); }
{ const c = cluster({ up: [0], rosterKeys: [0], M: 1 }), n = c.nodes[0]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 7 * HOUR);   // after DEATH-ops: n 1, M 1
  const r = await n.cleanupCheck(n.settings.peers[8], { coord: true }); ok('(4) survivor (roster shrunk to 1 by DEATH): dead peer removable, floor max(M,1) not minLive 5', !!r.digest && !r.why, r.why || 'ok'); }
{ const c = cluster({ up: [0] }), n = c.nodes[0]; age(n, [1, 2, 3, 4, 5, 6, 7, 8], 7 * HOUR);
  const r = await n.cleanupCheck(n.settings.peers[8], { coord: true }); ok('(4) no ledger outage, alone -> still refused (partition guard kept)', /minority/.test(r.why || ''), r.why); }
{ const c = cluster({ up: [0, 1, 2, 3] }), n = c.nodes[0]; age(n, [4, 5, 6, 7, 8], 7 * HOUR); n.probe = async h => { const i = Number(String(h).slice(1, 2)); return i <= 3 ? { pub: KEYS[i].pubHex, links: [0, 1, 2, 3] } : null; };
  const r = await n.cleanupCheck(n.settings.peers[8], { coord: true }); ok('(4) healthy ledger, 4 live: minLive 5 still applies (normal mode unchanged)', /live peers left 4 < 5/.test(r.why || ''), r.why); }
// DEATH-ops automatic: lone roster survivor plans D for every dead key (lowest slot first), standby dead too
{ const snap = { dth: { flg: 3 }, E: 30, roster: [0, 1, 2, 3, 4].map(i => ({ slot: i, pubHex: KEYS[i].pubHex, dead: i !== 0, why: 'burned' })), standby: [], pending: [], binding: () => ({ lid: null }), tok: async () => null, rows: [], now: NOW, sba: 3600 };
  const ops = await planOps(snap, { pubHex: KEYS[0].pubHex }); ok('(4) DEATH-ops: lone roster survivor plans D for slot 1 first (hook proof), never itself', ops.length === 1 && ops[0].kind === 'D' && ops[0].nsl === 0x41, ops.map(o => o.kind + o.nsl.toString(16)).join()); }

writeFileSync(new URL('./results-t2838-zr.json', import.meta.url), JSON.stringify({ fails, results }, null, 1));
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
