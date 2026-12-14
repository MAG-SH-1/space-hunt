// t2380 step-1 self-healing, local 7-node cluster (in-process mesh, mock read-only ledger, no tx anywhere):
// op C dead-peer cleanup (1 per window, quorum floor, signer never removed, idle-only, zombie, partition), t2313 doomed-E refusal,
// t2250 acqCap / needReplacement, idle-gated adoption (idleAdopter). Settings = the LIVE v56 shape (ops/session/web) with test keys.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net } from '../src/net.mjs';
import { LeaseOps } from '../src/lease-ops.mjs';
import { verifyEnvelope, settingsDigest, settingsWhy } from '../src/cluster-settings.mjs';
import { withoutPeer, acqCap, sessionIdle, idleAdopter, cleanupPolicy } from '../src/selfheal-policy.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [mk(), mk(), mk(), mk(), mk(), mk(), mk()];   // ids 0..4 = roster slots 0..4 (M 3), ids 5, 6 = non-roster mesh peers (like live 7-node v56)
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase();
const H20 = i => Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase();
const NOW = 849_600_000, HOUR = 3600_000;
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const uri = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex'); };
const live56 = JSON.parse(readFileSync('/workspace/t2370-install/settings/settings-v56-drop-19-22.json', 'utf8')); const L56 = live56.settings || live56;
const SETTINGS = () => ({ ...JSON.parse(JSON.stringify(L56)), v: 56, peers: KEYS.map((k, id) => ({ id, host: 'h' + id + '.test', port: 4000 + id, pub: k.pubHex })) });
function world() {
  const st = { now: NOW, roster: KEYS.slice(0, 5).map((k, i) => ({ slot: i, pubHex: k.pubHex })), standby: [], pending: [],
    rows: [0, 1, 2, 3, 4, 5, 6].map(i => ({ row: i, lid: LID(i), host20: H20(i), country: 'C' + i })), rep: {}, mxn: 7 };
  const chain = { now: async () => st.now, roster: async () => ({ keys: st.roster, standby: st.standby, pending: st.pending, M: 3, N: 5, E: 7, T: NOW - 90_000, RLT: 86400 }),
    table: async () => st.rows.map(r => ({ ...r })), hostDomain: async h20 => { const i = st.rows.find(r => r.host20 === h20); return i ? 'h' + i.row + '.test' : null; },
    prepaid: async lid => NOW + 2 * 3600, token: async lid => ({ Owner: POOL, URI: uri(0.011) }), spentToday: async () => 0,
    hookParams: async () => ({ PPC: 0.011, DCP: 3, MXM: 24, MSZ: 3600, AHD: 86400, MXN: st.mxn }), messageKey: async () => null, hostRep: async h20 => st.rep[h20] ?? 250 };
  return { st, chain };
}
// cluster: down = ids off the mesh (their /health does not answer unless zombie), idle per node, unseen ms per peer id
function cluster({ down = [], zombie = [], idle = () => true, unseen = {}, policy = {}, files = false } = {}) {
  const net = new Net({ latency: 2 }), w = world(), adopted = [], dir = files ? mkdtempSync(join(tmpdir(), 't2380-')) : null;
  for (const d of down) net.kill(d);
  const view = id => ({ send: (f, t, m) => net.send(f, t, m), broadcast: (f, m) => net.broadcast(f, m), join: (i, h) => net.join(i, h),
    connected: () => [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id)) });
  const health = id => (net.down.has(id) && !zombie.includes(id)) ? null : { pub: KEYS[id].pubHex, links: [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id)) };
  const probe = async (h) => { const id = Number(/^h(\d+)\.test$/.exec(h)?.[1]); return Number.isInteger(id) ? health(id) : null; };
  const nodes = KEYS.map((key, id) => new LeaseOps({ id, key, net: view(id), peers: KEYS.map((k, i) => ({ id: i, pub: k.pubHex })), chain: w.chain, pool: POOL,
    relayer: { address: addressOfPub(key.pubHex), prepare: async x => ({ tx: x }), submit: async () => ({ submitted: false, refused: 'test' }) },
    policy: { ...L56.ops, coordOrder: [], loopMs: 1e9,   /* live coordOrder [1..5] matches no live id (15..25) -> lowest live id coordinates; same here */ linkWatch: false, extend: false, acquire: false, rotate: false, activate: false, deadFile: dir ? join(dir, 'dead-' + id + '.json') : null, ...policy },
    settings: SETTINGS(), probe, idle: () => idle(id), onEnvelope: env => adopted.push({ id, v: env.settings.v, peers: env.settings.peers.map(p => p.id) }) }));
  for (const n of nodes) for (const [pid, ms] of Object.entries(unseen)) n.seenAt.set(Number(pid), Date.now() - ms);
  return { net, w, nodes, adopted, dir };
}
const relayedC = c => c.nodes.flatMap(n => n.events.filter(e => /^peer cleanup: settings v/.test(e[1])).map(e => ({ by: n.id, msg: e[1], sig: e[2] })));
const envOf = c => { const e = c.adopted.find(a => a.v === 57); return e; };
// 0. pure helpers
{ const s = SETTINGS(), n = withoutPeer(s, 6);
  ok('live v56 shape (ops/session/web) passes settingsWhy; withoutPeer -> v57, 6 peers, ops untouched', !settingsWhy(s) && !settingsWhy(n) && n.v === 57 && n.peers.length === 6 && JSON.stringify(n.ops) === JSON.stringify(s.ops));
  const cp = cleanupPolicy(L56.ops); ok('defaults: on, token-gone 30 min, silence 6 h, cooldown 6 h, minLive 5 (no settings change needed)', cp.on && cp.goneMs === 30 * 60_000 && cp.silenceMs === 6 * HOUR && cp.cooldownMs === 6 * HOUR && cp.minLive === 5, JSON.stringify(cp));
  ok('sessionIdle: idle/empty lobby yes; hunt, extract, seats>0, hunters>0, unknown -> no',
    sessionIdle({ phase: 'idle', seats: 0, hunters: 0 }) && sessionIdle({ phase: 'lobby', seats: 0, hunters: 0 }) && sessionIdle({ phase: 'closed', seats: 0, hunters: 0 })
    && !sessionIdle({ phase: 'hunt', seats: 0, hunters: 0 }) && !sessionIdle({ phase: 'lobby', seats: 2, hunters: 0 }) && !sessionIdle({ phase: 'closed', seats: 3, hunters: 0 })
    && !sessionIdle({ phase: 'lobby', seats: 0, hunters: 1 }) && !sessionIdle({ phase: 'lobby', seats: 0, hunters: 0, huntPhase: 'extract' }) && !sessionIdle(null)); }
// 1. all 7 live -> nobody removed
{ const c = cluster(); for (const n of c.nodes) await n.tick(); await sleep(40);
  ok('7/7 live: no C proposed, no settings change', relayedC(c).length === 0 && c.adopted.length === 0); }
// 2. non-roster node 6 dead, lease token gone, unseen 31 min -> C by the coordinator (id 0), >= 3 roster sigs, all 6 live adopt v57 without 6
{ const c = cluster({ down: [6], unseen: { 6: 31 * 60_000 } }); c.w.st.rows = c.w.st.rows.filter(r => r.row !== 6);
  await c.nodes[0].tick(); await sleep(60);
  const r = relayedC(c); ok('token gone + 31 min off mesh: exactly one C relayed, by coordinator 0', r.length === 1 && r[0].by === 0, JSON.stringify(r));
  const got = [0, 1, 2, 3, 4, 5].map(i => c.adopted.find(a => a.id === i && a.v === 57));
  ok('all 6 live nodes got v57 = peers 0..5 (node 6 removed, one peer only)', got.every(a => a && JSON.stringify(a.peers) === '[0,1,2,3,4,5]'), JSON.stringify(c.adopted));
  const p = [...c.nodes[0].props.values()].find(x => x.kind === 'C'); const env = { settings: p.next, sigs: [...p.sigs].map(([slot, sig]) => ({ slot, sig })) };
  const v = verifyEnvelope(env, { keys: c.w.st.roster, M: 3 }); ok('envelope valid against the on-ledger roster (>= M=3 roster sigs; non-roster 5 did not sign)', v.ok && v.good >= 3 && !env.sigs.some(s => s.slot >= 5), v.good + ' sigs');
  ok('digest = settingsDigest(withoutPeer(v56, 6)) (deterministic on every signer)', settingsDigest(withoutPeer(SETTINGS(), 6)).equals(p.digest)); }
// 3. token gone but off mesh only 10 min -> kept
{ const c = cluster({ down: [6], unseen: { 6: 10 * 60_000 } }); c.w.st.rows = c.w.st.rows.filter(r => r.row !== 6); await c.nodes[0].tick(); await sleep(40);
  ok('token gone, off mesh 10 min (< 30) -> kept', relayedC(c).length === 0 && c.nodes[0].events.some(e => /node 6 .* kept: not dead long enough/.test(e[1]))); }
// 4. token LIVE (zombie host path), off mesh 2 h -> kept; 6 h 5 min -> removed, its lease marked dead (no more extends)
{ let c = cluster({ down: [6], unseen: { 6: 2 * HOUR } }); await c.nodes[0].tick(); await sleep(40);
  ok('lease token live, off mesh 2 h (< 6 h) -> kept', relayedC(c).length === 0);
  c = cluster({ down: [6], unseen: { 6: 6 * HOUR + 5 * 60_000 } }); await c.nodes[0].tick(); await sleep(60);
  ok('lease token live, silent 6 h 5 min -> removed (silence path)', relayedC(c).length === 1 && c.adopted.filter(a => a.v === 57).length === 6);
  ok('removed peer\'s live lease is marked dead on coordinator + followers (no more extends -> normal replacement)', [0, 1, 2].every(i => c.nodes[i].deadLids.has(LID(6))));
  c.nodes[1].policy.extend = true; const e = await c.nodes[1].check('E', { lid: LID(6), mom: 1, lxp: NOW + 300, hz: NOW + 7200 });
  ok('t2313: a signer refuses E for that dead lease', /dead or doomed/.test(e.why || ''), e.why); }
// 5. signer never removed: roster node 2 dead 7 h, token gone -> no C (rotation N handles it); standby / pending keys too
{ const c = cluster({ down: [2], unseen: { 2: 7 * HOUR } }); c.w.st.rows = c.w.st.rows.filter(r => r.row !== 2); await c.nodes[0].tick(); await sleep(40);
  ok('roster key (signer) dead 7 h, token gone -> never C', relayedC(c).length === 0 && c.nodes[0].events.some(e => /node 2 .* kept: roster key/.test(e[1])));
  const c2 = cluster({ down: [6], unseen: { 6: 7 * HOUR } }); c2.w.st.standby = [{ sslot: 0, pubHex: KEYS[6].pubHex, at: 0 }]; await c2.nodes[0].tick(); await sleep(40);
  ok('standby roster key dead 7 h -> never C', relayedC(c2).length === 0 && c2.nodes[0].events.some(e => /kept: standby \/ pending/.test(e[1])));
  const c3 = cluster({ down: [1], unseen: { 1: 7 * HOUR } }); c3.w.st.rows = c3.w.st.rows.filter(r => r.row !== 1);
  c3.net.broadcast(0, { t: 'lops?', kind: 'C', b: { drop: { id: 1, host: 'h1.test', pub: KEYS[1].pubHex }, v: 57 } }); await sleep(40);
  ok('forged C against a roster key -> every signer refuses', [2, 3, 4].every(i => c3.nodes[i].events.some(e => e[1] === 'refuse' && e[2] === 'C' && /roster key/.test(e[3])))); }
// 6. zombie: off mesh 7 h but /health answers with its key -> kept; wrong key on that host -> removable
{ const c = cluster({ down: [6], zombie: [6], unseen: { 6: 7 * HOUR } }); await c.nodes[0].tick(); await sleep(40);
  ok('zombie (off mesh 7 h, /health answers its key) -> kept', relayedC(c).length === 0 && c.nodes[0].events.some(e => /kept: peer answers my \/health probe/.test(e[1])));
  const c2 = cluster({ down: [6], unseen: { 6: 7 * HOUR } }); const real = c2.nodes.map(n => n.probe);
  c2.nodes.forEach(n => { const p0 = n.probe; n.probe = async (h, p) => h === 'h6.test' ? { pub: KEYS[5].pubHex, links: [] } : p0(h, p); });
  await c2.nodes[0].tick(); await sleep(60);
  ok('host answers with a different key (instance replaced/burned) -> removed', relayedC(c2).length === 1); }
// 7. 1 per window: nodes 5 and 6 both dead 7 h -> only the lowest id (5) this window; a C for 6 is refused by signers in cooldown;
//    after the cooldown the second removal passes (v58)
{ const dir = mkdtempSync(join(tmpdir(), 't2380-cool-'));
  const c = cluster({ down: [5, 6], unseen: { 5: 7 * HOUR, 6: 7 * HOUR }, files: true, policy: { peerCleanupMinLive: 3 } }); await c.nodes[0].tick(); await sleep(60);
  const a57 = c.adopted.filter(a => a.v === 57); ok('two dead peers: one C, lowest id 5 removed, 6 still listed', relayedC(c).length === 1 && a57.length === 5 && a57.every(a => JSON.stringify(a.peers) === '[0,1,2,3,4,6]'), JSON.stringify(a57[0]));
  // next window: nodes run v57 (restart) -> same cluster with v57 settings; signers' cooldown file survives the restart
  const s57 = withoutPeer(SETTINGS(), 5); for (const n of c.nodes) { n.settings = s57; n.cleanup = new (n.cleanup.constructor)(n.cleanup.file); n.props.clear(); n.done.clear(); n.events.length = 0; }
  await c.nodes[0].tick(); await sleep(60);
  ok('second removal inside the 6 h cooldown -> refused (own check + signers), nothing relayed', relayedC(c).length === 0 && c.nodes[0].events.some(e => /kept: cleanup cooldown/.test(e[1])), (c.nodes[0].events.find(e => /kept/.test(e[1])) || [])[1]);
  c.net.broadcast(1, { t: 'lops?', kind: 'C', b: { drop: { id: 6, host: 'h6.test', pub: KEYS[6].pubHex }, v: 58 } }); await sleep(40);
  ok('a forged second C from another proposer is refused by cooled signers', [0, 2, 3, 4].every(i => c.nodes[i].events.some(e => e[1] === 'refuse' && e[2] === 'C' && /cooldown/.test(e[3]))));
  for (const n of c.nodes) { if (n.cleanup.s.signed) { n.cleanup.s.signed.at -= 6 * HOUR + 60_000; n.cleanup.save(); } n.props.clear(); n.done.clear(); }
  await c.nodes[0].tick(); await sleep(60);
  ok('after the cooldown: node 6 removed (v58 = peers 0..4)', c.adopted.some(a => a.v === 58 && JSON.stringify(a.peers) === '[0,1,2,3,4]')); }
// 8. quorum floor: live peers left < max(M, minLive 5) -> refused; partition (live < aloneMin 3) -> refused
{ const c = cluster({ down: [5, 6], unseen: { 5: 7 * HOUR, 6: 7 * HOUR } }); c.net.kill(4); await c.nodes[0].tick(); await sleep(40);
  ok('4 live peers left < minLive 5 -> no C', relayedC(c).length === 0 && c.nodes[0].events.some(e => /live peers left 4 < 5/.test(e[1])));
  const c2 = cluster({ down: [2, 3, 4, 5, 6], unseen: { 6: 7 * HOUR } }); c2.nodes[0].degr = { degraded: true }; await c2.nodes[0].cleanupTick(); await sleep(40);
  ok('partition: 2 live (< aloneMin 3) -> no C', relayedC(c2).length === 0 && c2.nodes[0].events.some(e => /minority on my mesh/.test(e[1])));
  const c3 = cluster({ down: [3, 4, 6], unseen: { 6: 7 * HOUR }, policy: { peerCleanupMinLive: 3 } }); await c3.nodes[0].tick(); await sleep(60);
  ok('only 2 live roster signers (0,1,2 live = 3 = M) still reaches M=3 -> C ok; with 2 live signers no quorum', relayedC(c3).length === 1);
  const c4 = cluster({ down: [2, 3, 4, 6], unseen: { 6: 7 * HOUR }, policy: { peerCleanupMinLive: 3, aloneMin: 3 } }); await c4.nodes[0].cleanupTick(); await sleep(60);
  ok('2 live roster signers (< M) -> no envelope (quorum M on-ledger)', relayedC(c4).length === 0 && c4.adopted.length === 0); }
// 9. idle-only: coordinator not idle -> no proposal; signers not idle -> refuse
{ const c = cluster({ down: [6], unseen: { 6: 7 * HOUR }, idle: id => id !== 0 }); await c.nodes[0].tick(); await sleep(40);
  ok('coordinator sees a game running -> no C', relayedC(c).length === 0 && c.nodes[0].events.some(e => /kept: game not idle/.test(e[1])));
  const c2 = cluster({ down: [6], unseen: { 6: 7 * HOUR }, idle: id => id === 0 || id === 1 }); await c2.nodes[0].tick(); await sleep(60);
  ok('signers 2,3,4 see a game -> refuse, no quorum, no envelope', relayedC(c2).length === 0 && [2, 3, 4].every(i => c2.nodes[i].events.some(e => e[1] === 'refuse' && /not idle/.test(e[3])))); }
// 10. self-exclusion + tamper
{ const c = cluster({ down: [6], unseen: { 6: 7 * HOUR } });
  const r = await c.nodes[5].check('C', { drop: { id: 5, host: 'h5.test', pub: KEYS[5].pubHex }, v: 57 }); ok('a node never signs its own removal', /never remove myself/.test(r.why || ''), r.why);
  const r2 = await c.nodes[1].check('C', { drop: { id: 6, host: 'h6.test', pub: KEYS[6].pubHex }, v: 58 }); ok('wrong version -> refused', /version/.test(r2.why || ''));
  const r3 = await c.nodes[1].check('C', { drop: { id: 6, host: 'evil.test', pub: KEYS[6].pubHex }, v: 57 }); ok('host mismatch -> refused', /not a current settings peer/.test(r3.why || ''));
  const bad = { settings: { ...withoutPeer(SETTINGS(), 6), peers: withoutPeer(SETTINGS(), 6).peers.filter(p => p.id !== 5) }, sigs: [] };
  const good = await c.nodes[1].check('C', { drop: { id: 6, host: 'h6.test', pub: KEYS[6].pubHex }, v: 57 });
  bad.sigs = [1, 2, 3].map(i => ({ slot: i, sig: c.nodes[i].sign(good.digest) }));
  ok('signatures over "drop 6" do not validate an envelope that drops 5 and 6', !verifyEnvelope(bad, { keys: c.w.st.roster, M: 3 }).ok); }
// 11. lease (b): t2313 doomed E refusal + t2250 acqCap / needReplacement
{ const c = cluster(); const n = c.nodes[2]; n.policy.extend = true; n.policy.autoReplace = true; const b = { lid: LID(3), mom: 1, lxp: NOW + 300, hz: NOW + 7200 };
  n.policy.abandonLids = [LID(3).slice(0, 8)]; let r = await n.check('E', b); ok('E refused: lease abandoned (let-lapse)', /abandoned/.test(r.why || ''), r.why); n.policy.abandonLids = [];
  c.w.st.rep[H20(3)] = 120; r = await n.check('E', b); ok('E refused by a signer: host rep 120 < MRP 200 (t2313)', /reputation 120 < MRP/.test(r.why || ''), r.why);
  delete c.w.st.rep[H20(3)]; n.repLow = new Map([[LID(3), { first: Date.now() - 3 * 3600_000, n: 5 }]]); r = await n.check('E', b); ok('E refused: doomed (low-rep history) (t2313)', /dead or doomed/.test(r.why || ''), r.why);
  n.repLow = new Map(); r = await n.check('E', b); ok('healthy lease is not refused for dead/doomed/rep reasons', !/dead|doomed|reputation|abandon/.test(r.why || ''), r.why || 'digest');
  ok('acqCap v4 (MXN 7, leaseRows 7, spare 0): tokens 7 doomed 1 -> no A (as t2370)', !acqCap({ tokens: 7, doomed: 1, mxn: 7, maxLeases: 7 }).free);
  ok('acqCap v5 (MXN 9, leaseRows 9, spare 2): tokens 7 doomed 1 -> A (cap 8)', (x => x.free && x.cap === 8)(acqCap({ tokens: 7, doomed: 1, mxn: 9, maxLeases: 7, spare: 2, leaseRows: 9 })));
  ok('acqCap v5: doomed 0 -> never grow past 7', !acqCap({ tokens: 7, doomed: 0, mxn: 9, maxLeases: 7, spare: 2, leaseRows: 9 }).free);
  ok('acqCap: spare 2 but leaseRows 7 (hook v4) -> no A', !acqCap({ tokens: 7, doomed: 2, mxn: 7, maxLeases: 7, spare: 2, leaseRows: 7 }).free);
  n.policy.standby = 2; n.deadLids.add(LID(4)); ok('needReplacement at MXN 7 with a dead token -> false (waits for lapse; v5 changes this)', (await n.needReplacement([])) === false);
  c.w.st.mxn = 9; n.policy.spare = 2; n.policy.leaseRows = 9; ok('needReplacement at MXN 9 + spare 2 + leaseRows 9 + dead token -> true (replacement before lapse)', (await n.needReplacement([])) === true); }
// 12. idle-gated adoption (node-main uses idleAdopter): adopt at once when idle; defer during a hunt; adopt at the first idle check; newest wins
{ let idle = false; const done = [];
  const ad = idleAdopter({ idle: () => idle, everyMs: 20, adopt: async e => { done.push(e.v); return 'adopted v' + e.v; }, check: async e => (e.v > 56 ? { v: e.v } : { why: 'not newer' }) });
  ok('not newer -> refused', /refused/.test(await ad.offer({ v: 56 })));
  const r1 = await ad.offer({ v: 57 }); ok('hunt running -> deferred, nothing adopted (no restart)', /deferred v57/.test(r1) && done.length === 0 && ad.status().v === 57);
  await ad.offer({ v: 58 }); await sleep(80); ok('still in the hunt after 80 ms -> still waiting', done.length === 0 && ad.status().v === 58);
  idle = true; await sleep(60); ok('game idle -> newest envelope (v58) adopted once', JSON.stringify(done) === '[58]' && ad.status() === null);
  const r2 = await ad.offer({ v: 59 }); ok('idle -> adopt at once', r2 === 'adopted v59'); ad.stop();
  let thrown = 0; const ad2 = idleAdopter({ idle: () => { throw new Error('x'); }, everyMs: 10, adopt: async () => { thrown++; }, check: async e => ({ v: e.v }) });
  await ad2.offer({ v: 60 }); await sleep(40); ok('idle check error -> fail closed (no adoption)', thrown === 0); ad2.stop(); }
writeFileSync(new URL('./results-peer-cleanup.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), fails, results }, null, 1));
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
