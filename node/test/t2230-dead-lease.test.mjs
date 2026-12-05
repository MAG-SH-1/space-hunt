// t2147 autonomy options 1+2, node side: policy helpers + LeaseOps integration (offline: in-process mesh, fake chain, fake relayer; nothing submitted).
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
// 1 extendRefused
{ const a = [{ type: 'evnAcquireSuccess', date: 1000 }, { type: 'evnExtendError', date: 990 }];
  ok('extendRefused: ExtendError right before/after our acquire success and no ExtendSuccess -> refused', !!extendRefused(a));
  ok('extendRefused: a later ExtendSuccess -> not refused', !extendRefused([{ type: 'evnExtendSuccess', date: 1200 }, ...a]));
  ok('extendRefused: an old ExtendError of a previous lease (before acquire - 15 min) -> not refused', !extendRefused([{ type: 'evnAcquireSuccess', date: 5000 }, { type: 'evnExtendError', date: 990 }]));
  ok('extendRefused: no acquire answer -> null', extendRefused([{ type: 'evnExtendError', date: 990 }]) === null); }
// 2 7 tokens, 1 dead: not live, but no 8th A (hook MXN counts owned tokens)
{ const c = cluster({ policy: SBPOL }); seven(c); const n = c.nodes[0]; n.lastTable = c.st.rows; n.markDead(LID(6), 'test: instance unreachable');
  const lc = n.leaseCounts(); ok('dead lease is not counted live (tokens 7, live 6, dead 1)', lc.tokens === 7 && lc.live === 6 && lc.dead === 1, JSON.stringify(lc));
  ok('7 owned tokens (one dead) -> needReplacement false (hook MXN 7 would reject an 8th A)', (await n.needReplacement([])) === false);
  const ch = await n.check('A', { host: HOSTR, lxp: NOW + 600, p: { ltk: LTK } }); ok('check(A) refuses at 7 tokens', ch && ch.why && /max nodes|MXN/.test(ch.why), ch && ch.why);
  const kinds = []; const op = n.propose.bind(n); n.propose = async (k, ...x) => { kinds.push(k); return op(k, ...x); };
  await n.tick(); ok('tick at 7 tokens (one dead): no A proposed', !kinds.includes('A'), kinds.join()); }
// 3 the dead token lapsed -> 6 tokens -> replacement allowed, never above 7
{ const c = cluster({ policy: SBPOL }); seven(c, 6); const n = c.nodes[0]; n.lastTable = c.st.rows;
  ok('6 tokens -> needReplacement true (refill to 7 = MXN)', (await n.needReplacement([])) === true);
  c.st.rows.push({ row: 6, lid: LID(6), host20: Buffer.alloc(20, 0x76).toString('hex').toUpperCase(), country: 'C6' });
  ok('7 tokens again -> false (never an 8th)', (await n.needReplacement([])) === false);
  n.chain.hookParams = async () => ({ PPC: 0.011, DCP: 3, MXM: 24, MSZ: 3600, AHD: 86400, MXN: 6 }); c.st.rows.pop();
  ok('hook MXN lower than maxLeases (6 tokens, MXN 6) -> false', (await n.needReplacement([])) === false); }
// 4 one A in flight
{ const c = cluster({ policy: SBPOL }); seven(c, 6); const n = c.nodes[0]; n.pickHost = async () => ({ host: HOSTR, hostKey: 'ED' + '00'.repeat(32), ltk: LTK });
  n.secrets = { has: () => true, ask: () => {}, sec: {} }; n.setPending({ host: HOSTR, reqHash: 'AA'.repeat(32), at: Date.now() }); n.chain.replyFor = async () => null; n.chain.txResult = async () => ({ validated: true, result: 'tesSUCCESS' });
  const kinds = []; const op = n.propose.bind(n); n.propose = async (k, ...x) => { kinds.push(k); return op(k, ...x); };
  await n.tick(); await n.tick(); ok('an A in flight (pending) -> no second A, even with a free row', !kinds.includes('A'), kinds.join()); }
// 5 host answer scan marks the refused lease DEAD; dead survives a restart (deadFile)
{ const dir = mkdtempSync(join(tmpdir(), 't2230-')), deadFile = join(dir, 'lease-dead.json');
  const c = cluster({ policy: { ...SBPOL, deadFile } }); seven(c); const n = c.nodes[0];
  const { addressOfId } = await import('../src/xahau.mjs'); const a6 = addressOfId(Buffer.from(c.st.rows[6].host20, 'hex'));
  n.chain.hostAnswers = async () => [{ host: a6, type: 'evnAcquireSuccess', date: NOW - 600 }, { host: a6, type: 'evnExtendError', date: NOW - 610 }];
  await n.tick(); ok('evnExtendError on our new lease -> lease DEAD', n.deadLids.has(LID(6)));
  ok('the other 6 leases stay live', [0, 1, 2, 3, 4, 5].every(i => !n.deadLids.has(LID(i))));
  const n2 = new LeaseOps({ id: 0, key: KEYS[0], net: { join() {}, send() {}, broadcast() {}, connected: () => [] }, peers: n.peers, chain: n.chain, relayer: n.relayer, pool: POOL, policy: { ...n.policy }, settings: n.settings, probe: async () => null, push: async () => 'ok', onEnvelope: () => {} });
  ok('dead lease restored after restart (deadFile)', n2.deadLids.has(LID(6)));
  ok('dead host penalised in both forms (hex + r-address) -> picker never takes it again', n.pickPenalty().blocked(a6) === true); }
// 6 avoid list
ok('hosts the hook refused today are never picked (r4erpJv, UAE18 host)', AVOID_T2230.has('r4erpJvAxQASQGmvcW5Uo23ryEF9NtrmEa') && AVOID_T2230.has('rUffVVxfuo2ccyGCnzrYrrrYWXueJ7QByn'));
// 7 liveness: a normal-mode E carries every live roster signature (slot 1 'L''V' was stale since 27.11 because E/A stopped at M=3)
{ const c = cluster({ policy: { renewAtS: 43200, momMax: 24, maxReplacePerDay: 6, degraded: true, liv: 21600, dst: 43200, prb: 86400 } }); await c.nodes[0].tick(); await sleep(400);
  const e = c.sent.filter(s => params(s.inv).LOP === '45'); ok('normal-mode E waits briefly and carries all 5 live roster signatures', e.length === 1 && nsig(e[0].inv) === 5, e.map(x => nsig(x.inv)).join()); }
// 8 a node whose lease is dead (or whose token is gone) gets no standby slot, no activation, no promotion
{ const c = cluster({ policy: { ...SBPOL, activateStandby: true } }); seven(c, 6); const n = c.nodes[0];
  n.settings = { ...n.settings, peers: [...n.settings.peers, { id: 5, host: 'n5.brand5.net', port: 4005, pub: KEYS[5].pubHex }] };
  c.dom[c.st.rows[5].host20] = 'n5.brand5.net'; n.lastTable = c.st.rows;
  ok('leaseOk: node 5 with a live lease -> ok', await n.leaseOk({ host: 'n5.brand5.net' }));
  n.markDead(LID(5), 'test'); ok('leaseOk: node 5 lease DEAD -> veto', !(await n.leaseOk({ host: 'n5.brand5.net' })));
  ok('leaseOk: a peer with no lease row at all (token burned) -> veto', !(await n.leaseOk({ host: 'gone.example.net' })));
  ok('leaseOk: a peer without host (unknown) -> no veto', await n.leaseOk({ id: 9 }));
  const r = await n.check('B', { slot: 0x10, newKey: KEYS[5].pubHex, epoch: undefined }); ok('check(B) refuses a standby whose lease is dead', r && /dead or gone/.test(r.why || ''), r && r.why); }
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
