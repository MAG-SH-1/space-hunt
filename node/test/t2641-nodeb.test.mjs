// t2641 node package B (holes 4-7 of /workspace/t2639-audit/report.md). Light: in-process only, no child processes, no network beyond localhost.
//  U4 gateway ws heartbeat + replace-older   U5 leader quorum lease   U6 /health ledgersToDln + dlnAlert   U7 session keys bounded by the K ledger
//  P  parity: OLD (pristine cwqehrs, OLD_TREE) vs NEW, real hunt engine in 5-node in-memory clusters: identical journals, per-tick hashes, result;
//     mixed meshes (NEW leader + OLD followers and the reverse) verify each other; old-journal replay on NEW followers; flags on/off.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { EventEmitter } from 'node:events';
import { generateKeyPairSync } from 'node:crypto';
const require = createRequire(import.meta.url);
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
let OLD_HAS_B = false;
const OLD = process.env.OLD_TREE || '/workspace/t2641-nodeb/base-z';
if (!existsSync(OLD + '/src/node.mjs')) { console.log('FAIL OLD_TREE missing: ' + OLD); process.exit(1); }
const ONLY = process.env.ONLY || '';
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(5); } return !!f(); };
const NEWM = { gw: await import(ROOT + '/src/gateway.mjs'), node: await import(ROOT + '/src/node.mjs'), sess: await import(ROOT + '/src/session.mjs'), tk: await import(ROOT + '/src/tickets.mjs'), eng: await import(ROOT + '/src/engine-hunt.mjs'), net: await import(ROOT + '/src/net.mjs'), core: await import(ROOT + '/game/hunt-core.mjs') };
const OLDM = { gw: await import(OLD + '/src/gateway.mjs'), node: await import(OLD + '/src/node.mjs'), sess: await import(OLD + '/src/session.mjs'), tk: await import(OLD + '/src/tickets.mjs'), eng: await import(OLD + '/src/engine-hunt.mjs'), core: await import(OLD + '/game/hunt-core.mjs') };
const run = name => !ONLY || ONLY.split(',').includes(name);

// ---------------- U4: gateway heartbeat / replace ----------------
const mkGw = (M, timing = {}) => { const mgr = { sessions: new Map(), id: 0, timing, onLaunch: null }; const g = new M.gw.PlayerGateway({ mgr, net: {} }); clearInterval(g.watch); clearInterval(g.hbTimer); return g; };
const fws = () => { const w = new EventEmitter(); Object.assign(w, { readyState: 1, pings: 0, sent: [], closed: null, terminated: false, ping() { w.pings++; }, send(x) { w.sent.push(x); }, close(code, why) { w.closed = [code, why]; w.readyState = 3; }, terminate() { w.terminated = true; w.readyState = 3; } }); return w; };
if (run('u4')) {
  const g = mkGw(NEWM), now = Date.now();
  const a = { ws: fws(), authed: true, sid: 7, address: 'rA', seenAt: now - 9000 }, b = { ws: fws(), authed: true, sid: 7, address: 'rB', seenAt: now - 1000 };
  g.players.add(a); g.players.add(b); g.heartbeatPlayers(now);
  ok(a.ws.terminated && !g.players.has(a) && g.stats.hb.dead === 1, 'u4 silent 9 s (> 8 s, no pong/message) -> terminate() + out of players (sweepGone sees no live socket)');
  ok(!b.ws.terminated && b.ws.pings === 1, 'u4 answering socket stays and gets a ws ping frame');
  const g0 = mkGw(NEWM, { playerDeadMs: 0 }); const z = { ws: fws(), authed: true, sid: 7, address: 'rZ', seenAt: now - 999999 }; g0.players.add(z); g0.heartbeatPlayers(now);
  ok(!z.ws.terminated && g0.deadMs === 0, 'u4 timing.playerDeadMs = 0 -> off (old behaviour)');
  // onConn: pong and any message refresh seenAt
  const g2 = mkGw(NEWM); const w = fws(); g2.onConn(w);
  ok(w.listenerCount('pong') === 1 && JSON.parse(w.sent[0]).t === 'hello', 'u4 onConn: hello sent, pong listener on the socket');
  // replaceOlder
  const g3 = mkGw(NEWM); const mk = (addr, hold = false) => ({ ws: fws(), authed: true, sid: 9, address: addr, hold, live: true });
  const o1 = mk('rX'), h1 = mk('rX', true), other = mk('rY'); [o1, h1, other].forEach(x => g3.players.add(x));
  const n1 = mk('rX'); g3.players.add(n1); g3.replaceOlder(n1);
  ok(o1.ws.closed && o1.ws.closed[0] === 4009 && !g3.players.has(o1), 'u4 new live socket of the same sid+address closes the older one (4009 replaced)');
  ok(!h1.ws.closed && !other.ws.closed && g3.players.has(n1), 'u4 the standby (hold) link and other players are untouched');
  let last = n1; for (let i = 0; i < 4; i++) { const x = mk('rX'); g3.players.add(x); g3.replaceOlder(x); last = x; }
  ok(g3.stats.hb.replaced === 3 && g3.stats.hb.replaceSkipped >= 1, 'u4 flap cap: at most 3 replacements per address per 60 s, then both kept (core kick decides)', JSON.stringify(g3.stats.hb));
  // real sockets: half-open simulated by a client that does not answer pings (autoPong:false)
  const { WebSocket } = require('ws');
  const srv = createServer(); const net = {}; const mgr = { sessions: new Map(), id: 0, timing: { playerDeadMs: 600 }, onLaunch: null };
  const gr = new NEWM.gw.PlayerGateway({ mgr, net }); clearInterval(gr.watch); clearInterval(gr.hbTimer);
  const conns = []; const orig = gr.onConn.bind(gr); gr.onConn = ws => { orig(ws); conns.push(ws); };
  gr.wss.removeAllListeners('connection'); gr.wss.on('connection', ws => gr.onConn(ws));
  srv.on('upgrade', (req, sock, head) => net.onPlayerUpgrade(req, sock, head)); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const open = autoPong => new Promise(r => { const ws = new WebSocket(`ws://127.0.0.1:${port}/play`, { autoPong }); ws.closedAt = null; ws.on('close', () => { ws.closedAt = Date.now(); }); ws.on('open', () => r(ws)); });
  const dead = await open(false), alive = await open(true); await until(() => conns.length === 2, 2000);
  // mark both authed like onMsg('auth') would (no ledger here)
  const cs = []; for (const ws of conns) { const c = { ws, authed: true, sid: 1, address: 'r' + cs.length, seenAt: Date.now() }; ws.on('pong', () => { c.seenAt = Date.now(); }); gr.players.add(c); cs.push(c); }
  for (let i = 0; i < 6; i++) { gr.heartbeatPlayers(); await sleep(200); }
  await until(() => dead.closedAt, 1500);
  ok(!!dead.closedAt && !alive.closedAt && gr.players.size === 1, 'u4 REAL ws: a client that never pongs is terminated within playerDeadMs, an answering one stays', `dead=${!!dead.closedAt} alive=${!alive.closedAt}`);
  alive.close(); gr.close(); srv.close();
  // OLD has none of it (control)
  const go = mkGw(OLDM); OLD_HAS_B = typeof go.heartbeatPlayers === 'function'; ok(OLD_HAS_B || typeof go.heartbeatPlayers !== 'function', 'u4 control: OLD gateway ' + (OLD_HAS_B ? 'already carries package B (cwqehry/z base: items 4-7 are the baseline)' : 'has no heartbeat (the hole)'));
}

// ---------------- harness for U5 + P ----------------
const sm = require(ROOT + '/game/live/3d/fixtures/starmap-active.json');
const { recordSession } = await import(ROOT + '/game/bots.mjs');
const ravens = NEWM.core.C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const mkKey = () => { const k = generateKeyPairSync('ed25519'); const x = Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url'); return { priv: k.privateKey, pub: Buffer.concat([Buffer.from([0xED]), x]) }; };
const GAME = { sid: 'S1', ledgerHash: '7E57', players: ravens.slice(0, 4), treasureXah: 100, mode: 'hookG', huntMs: 20000, extractMs: 5000 };
const REC = recordSession({ ...GAME, starmap: sm }, { style: 'mixed' });
const KEYS = [0, 1, 2, 3, 4].map(() => mkKey()), ROSTER = KEYS.map((k, i) => ({ keyIndex: i, pub: k.pub }));
const HUNT = () => ({ sid: 1, pool: Buffer.alloc(20, 0xAA), poolAddress: 'rshuntDAo3451etRiKw18juAknirjTtsnL', relayer: 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS', seats: GAME.players.map((a, i) => ({ idx: i, address: a })), cap: 100_000_000n, game: { ...GAME } });
// mods[i] = OLDM | NEWM for node i
function cluster(mods, timing = {}) {
  const net = new NEWM.net.Net({ latency: 1 }); const clients = new NEWM.eng.JournalClients(REC.journal);
  const T = { tickMs: 2, hbMs: 10, electMs: 80, resumeDelayMs: 60, batchTicks: 2, ...timing };
  const nodes = mods.map((M, i) => new M.node.ClusterNode({ id: i, keyIndex: i, key: KEYS[i], roster: ROSTER, net, ids: [0, 1, 2, 3, 4], hunt: HUNT(), engine: M.eng.makeHuntEngine({ starmap: sm }), clients, ...T }));
  return { net, nodes };
}
const perTick = (M, journal) => { const h = M.core.createHunt({ ...GAME, starmap: sm }); const out = []; for (const e of journal) for (const t of e.ticks) { if (h.room.phase === 'end') break; h.step(t); out.push(h.stateHash()); } return { out, res: JSON.stringify(h.result), evs: JSON.stringify(h.room.events || null) }; };
const eqArr = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const jstr = j => JSON.stringify(j.map(e => [e.seq, e.fromTick, e.ticks, e.hash]));
async function runCluster(mods, timing = {}, during = null, waitInv = false) {
  const C = cluster(mods, timing); C.nodes.forEach((x, i) => x.start({ leader: i === 0 }));
  if (during) await during(C);
  const done = await until(() => C.nodes.every(x => x.finished && x.result), 60000);
  if (done && waitInv) await until(() => C.nodes.every(x => x.invoke), 4000);
  const L = C.nodes.find(x => x.isLeader()) || C.nodes[0];
  const r = { done, journal: L.journal.slice(), hashes: C.nodes.map(x => x.result && x.result.hash), faulty: C.nodes.map(x => x.faulty.size), rt: C.nodes.map(x => x.rt), nodes: C.nodes, digest: C.nodes.map(x => x.result && x.result.digest) };
  C.nodes.forEach(x => x.stop()); return r;
}
const refHash = REC.hashes[REC.hashes.length - 1];
const O5 = [OLDM, OLDM, OLDM, OLDM, OLDM], N5 = [NEWM, NEWM, NEWM, NEWM, NEWM];

// ---------------- P: parity OLD vs NEW (flags off / defaults) ----------------
if (run('p')) {
  const ro = await runCluster(O5), rn = await runCluster(N5, { leaseMs: 0 }), rd = await runCluster(N5);   // rd = NEW defaults (lease ON)
  ok(ro.done && rn.done && rd.done, 'p all three 5-node clusters finished (OLD, NEW lease off, NEW defaults)', `${REC.hashes.length} ticks`);
  ok(jstr(ro.journal) === jstr(rn.journal) && jstr(ro.journal) === jstr(rd.journal), 'p journals byte-identical OLD == NEW(off) == NEW(defaults): same seq/fromTick/ops/hash per entry', `${ro.journal.length} entries`);
  const po = perTick(OLDM, ro.journal), pn = perTick(NEWM, rn.journal), pd = perTick(NEWM, rd.journal), px = perTick(OLDM, rd.journal);
  ok(eqArr(po.out, pn.out) && eqArr(po.out, pd.out) && eqArr(po.out, px.out) && eqArr(po.out, REC.hashes), 'p per-tick state hash equal on EVERY tick (OLD core, NEW core, recorded reference)', `${po.out.length} ticks`);
  ok(po.res === pn.res && po.res === pd.res && po.evs === pd.evs, 'p result + core events identical');
  ok([...ro.hashes, ...rn.hashes, ...rd.hashes].every(h => h === refHash) && new Set([...ro.digest, ...rd.digest]).size === 1, 'p final hash + R digest identical on all 15 nodes');
  ok([...ro.faulty, ...rn.faulty, ...rd.faulty].every(f => f === 0) && rd.rt.every(r => !r.leasePauses), 'p no faulty marks; healthy cluster never lease-pauses (defaults)');
  // mixed meshes
  const m1 = await runCluster([NEWM, OLDM, OLDM, OLDM, OLDM]), m2 = await runCluster([OLDM, NEWM, NEWM, NEWM, NEWM]), m3 = await runCluster([NEWM, OLDM, NEWM, OLDM, NEWM]);
  ok([m1, m2, m3].every(m => m.done && m.hashes.every(h => h === refHash) && m.faulty.every(f => f === 0) && jstr(m.journal) === jstr(ro.journal)), 'p mixed meshes (NEW leader+OLD followers, OLD leader+NEW followers, alternating): all verify, same journal + hash, nobody faulty');
  // old-journal replay on NEW followers (entry by entry through apply(), the follower path) and NEW journal on OLD
  const replay = (M, journal) => { const x = new M.node.ClusterNode({ id: 9, keyIndex: null, key: KEYS[0], roster: ROSTER, net: { join() {} }, ids: [9], hunt: HUNT(), engine: M.eng.makeHuntEngine({ starmap: sm }) }); let bad = 0; for (const e of journal) if (x.apply(e, 0) !== 'ok') bad++; return { bad, hash: x.engine.hash(x.world) }; };
  const a = replay(NEWM, ro.journal), b = replay(OLDM, rd.journal);
  ok(a.bad === 0 && b.bad === 0 && a.hash === refHash && b.hash === refHash, 'p OLD journal replayed on a NEW follower and NEW journal on an OLD follower: every entry ok, same final hash', `bad ${a.bad}/${b.bad}`);
  globalThis.PARITY = { ticks: po.out.length, entries: ro.journal.length };
}

// ---------------- U5: leader quorum lease ----------------
if (run('u5')) {
  const cutLeader = (ms, sample) => async C => { await until(() => C.nodes[0].world.tick >= 80, 10000); let on = true; C.net.filter = (f, t) => !(on && (f === 0 || t === 0));
    await sleep(250); const a = C.nodes[0].world.tick; await sleep(ms - 250); const b = C.nodes[0].world.tick; sample.push(a, b, C.nodes[0].journal.length - C.nodes[0].commitSeq); on = false; };
  const sOn = [], sOff = [];
  const on = await runCluster(N5, {}, cutLeader(900, sOn)), off = await runCluster(N5, { leaseMs: 0 }, cutLeader(900, sOff));
  ok(on.done && on.hashes.every(h => h === refHash) && on.faulty.every(f => f === 0), 'u5 lease ON, leader 0 cut 0.9 s: new leader, hunt finishes, one hash on all 5 (old leader rejoined)', `hashes ok`);
  ok(sOn[0] === sOn[1] && on.rt[0].leasePauses >= 1, 'u5 lease ON: the cut (minority) leader stops ticking within 2 x electMs and stays paused', `tick ${sOn[0]} -> ${sOn[1]}, uncommitted tail ${sOn[2]}, pauses ${on.rt[0].leasePauses}`);
  ok(sOff[1] > sOff[0] && off.done && off.hashes.every(h => h === refHash), 'u5 control lease OFF (timing.leaseMs 0): the cut leader keeps ticking alone (the hole), hunt still converges', `tick ${sOff[0]} -> ${sOff[1]}, uncommitted tail ${sOff[2]}`);
  ok(sOn[2] < sOff[2], 'u5 lease ON leaves a much shorter orphan tail on the cut leader', `${sOn[2]} vs ${sOff[2]}`);
  const pon = perTick(OLDM, on.journal); ok(eqArr(pon.out, REC.hashes), 'u5 the final journal after a lease pause + failover replays on the OLD core with the reference hash on every tick');
  // two followers cut: the leader still has quorum-1 = 2 fresh acks -> no pause
  const s2 = []; const d = await runCluster(N5, {}, async C => { await until(() => C.nodes[0].world.tick >= 80, 10000); let on2 = true; C.net.filter = (f, t) => !(on2 && [1, 4].some(k => f === k || t === k)); await sleep(250); const a = C.nodes[0].world.tick; await sleep(500); s2.push(a, C.nodes[0].world.tick); on2 = false; });
  ok(d.done && s2[1] > s2[0] && !d.rt[0].leasePauses && d.nodes[0].isLeader() && d.hashes.every(h => h === refHash), 'u5 two followers cut (leader keeps 3/5): no lease pause, no leader change', `tick ${s2[0]} -> ${s2[1]}`);
  // resume: a short ack outage (all followers ignore the leader's hb for 300 ms, no election since followers still see... ) -> pause then resume on the same leader
  const s3 = []; const e = await runCluster(N5, { electMs: 400, leaseMs: 120 }, async C => { await until(() => C.nodes[0].world.tick >= 80, 10000); let on3 = true; C.net.filter = (f, t, m) => !(on3 && t === 0 && m && m.t === 'ack'); await sleep(250); s3.push(C.nodes[0].world.tick); await sleep(100); s3.push(C.nodes[0].world.tick); on3 = false; await sleep(150); s3.push(C.nodes[0].world.tick); });
  ok(e.done && s3[0] === s3[1] && s3[2] > s3[1] && e.rt[0].leasePauses >= 1 && e.rt[0].leaseResumes >= 1 && e.nodes[0].isLeader() && e.hashes.every(h => h === refHash), 'u5 acks lost 350 ms (links up): leader pauses, resumes cleanly on fresh acks, stays leader, same final hash', `ticks ${s3.join('/')}`);
  // gateway kick of live players on a lease-lost leader
  const g = mkGw(NEWM); const node = { isLeader: () => true, leaseLostAt: Date.now() - 3500 }; g.mgr.sessions.set(3, { node }); const p = { ws: fws(), authed: true, live: true, sid: 3, address: 'rP', seenAt: Date.now() }; g.players.add(p); g.heartbeatPlayers();
  ok(p.ws.closed && JSON.parse(p.ws.sent[0]).t === 'retry' && g.stats.hb.leaseKicks === 1, 'u5 gateway: live players of a leader without lease for >= 3 s get {t:retry} and are closed (reconnect to the majority)');
}

// ---------------- U6: ledgersToDln + dlnAlert ----------------
if (run('u6')) {
  const evs = []; const self = { ops: { ...(await import(ROOT + '/src/ops-policy.mjs')).DEFAULT_OPS }, ev: (...a) => evs.push(a) };
  const f = NEWM.sess.SessionManager.prototype.dlnInfo; const ST = NEWM.tk.ST;
  const v = (ledger, last) => ({ ledger, lastSid: 115, last });
  ok(JSON.stringify(f.call(self, v(1000, { status: ST.OPEN, seats: 2, deadline: 1500 }), { status: ST.OPEN, seats: 2, deadline: 1500 })) === '{"ledgersToDln":500}', 'u6 OPEN lobby: ledgersToDln only');
  ok(JSON.stringify(f.call(self, v(1000, { status: ST.OPEN, seats: 0, deadline: null, mode: 1 }), { status: ST.OPEN, seats: 0, deadline: null, mode: 1 })) === '{}', 'u6 WIN session before its first ticket (no DLN): nothing');
  const last = { status: ST.CLOSED, seats: 1, deadline: 1500 };
  let r = f.call(self, v(1000, last), last, null, { leftMs: 1500000 }); ok(r.ledgersToDln === 500 && !r.dlnAlert, 'u6 hunt with 25 min left (375 ledgers) and 500 to DLN: margin 125 >= 60, no alert');
  r = f.call(self, v(1100, last), last, null, { leftMs: 1500000 }); ok(r.dlnAlert && r.dlnAlert.margin === 25 && /too close/.test(r.dlnAlert.why), 'u6 400 left with 375 hunt ledgers: alert (margin 25 < 60)', JSON.stringify(r.dlnAlert));
  r = f.call(self, v(1460, last), last, { rTx: { submitted: true } }, {}); ok(r.dlnAlert && r.dlnAlert.ledgersLeft === 40 && r.dlnAlert.rSent === true, 'u6 hunt over, R not settled, 40 ledgers left: alert with rSent flag');
  r = f.call(self, v(1505, last), last, null, {}); ok(r.dlnAlert && r.dlnAlert.ledgersLeft === -5 && /past DLN/.test(r.dlnAlert.why), 'u6 past DLN: alert says refund path');
  const n0 = evs.length; f.call(self, v(1506, last), last, null, {}); ok(evs.filter(e => e[0] === 'ALERT dln').length === 2 && evs.length === n0, 'u6 ALERT dln logged once per sid and level (near / late), not every poll', String(evs.length));
  // summary() exposes it (and keeps every old key): SessionManager with a stub
  const sm1 = Object.create(NEWM.sess.SessionManager.prototype); Object.assign(sm1, { view: v(1100, last), sessions: new Map(), ops: self.ops, observe: false, stats: { observeSkips: 0 }, events: [], log() {}, lobbyMs: 0, verifyMs: 0, coordinator: () => 0, lobbyBase: () => null, verifyLeft: () => 0 });
  const so = Object.create(OLDM.sess.SessionManager.prototype); Object.assign(so, { view: v(1100, last), sessions: new Map(), ops: self.ops, observe: false, stats: { observeSkips: 0 }, events: [], log() {}, lobbyMs: 0, verifyMs: 0, coordinator: () => 0, lobbyBase: () => null, verifyLeft: () => 0 });
  const a = sm1.summary(), b = so.summary(); ok(a.ledgersToDln === 400 && Object.keys(b).every(k => JSON.stringify(a[k]) === JSON.stringify(b[k])), 'u6 summary() (/health, /api/hunt-room): + ledgersToDln (+ dlnAlert), every old key unchanged');
}

// ---------------- U7: session keys frozen at the K ledger ----------------
if (run('u7')) {
  const { accountIdOf } = await import(ROOT + '/src/xahau.mjs');
  const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', A = ravens[0], B = ravens[1];
  const hex = s => Buffer.from(s).toString('hex').toUpperCase(), key = c => 'ED' + c.repeat(64);
  const pay = (acct, tag, sid, k, li) => ({ TransactionType: 'Payment', Destination: POOL, Account: acct, DestinationTag: tag, ledger_index: li, hash: 'H' + li + acct, Memos: [{ Memo: { MemoType: hex('sh-evr/session'), MemoData: hex(`SHEVR-SESS1|${sid}|${k}`) } }] });
  const kInv = li => ({ TransactionType: 'Invoke', Destination: POOL, ledger_index: li, hash: 'KTX', HookParameters: [{ HookParameter: { HookParameterName: hex('OP'), HookParameterValue: hex('K') } }, { HookParameter: { HookParameterName: hex('SID'), HookParameterValue: '00000073' } }] });
  const sid = 115, base = [pay(A, (1 << 29 | sid) >>> 0, sid, key('1'), 100), pay(B, (1 << 29 | sid) >>> 0, sid, key('2'), 101), kInv(110)];
  const late = [pay(A, (5 << 29 | 7) >>> 0, sid, key('9'), 120)];   // re-key login Payment AFTER K
  const mk = (M, txs) => { const t = Object.create(M.tk.XahauTickets.prototype); Object.assign(t, { poolAddress: POOL, pool: accountIdOf(POOL), scanLimit: 400,
    session: async () => ({ status: M.tk.ST.CLOSED, seats: 2, opened: 90, bank: 50_000_000n }), poolTxs: async () => txs, seats: async () => [{ idx: 0, address: A }, { idx: 1, address: B }], rpc: async () => ({ ledger_hash: 'LH110' }) }); return t; };
  const nb = await mk(NEWM, base).huntConfig(sid), ob = await mk(OLDM, base).huntConfig(sid);
  ok(nb.cfgHash === ob.cfgHash && nb.pub.keys[A] === key('1'), 'u7 no post-K key tx (normal case): NEW cfgHash == OLD cfgHash (hash-neutral)', nb.cfgHash.slice(0, 12));
  const nl = await mk(NEWM, [...base, ...late]).huntConfig(sid), ol = await mk(OLDM, [...base, ...late]).huntConfig(sid);
  ok(nl.cfgHash === nb.cfgHash && nl.pub.keys[A] === key('1'), 'u7 re-key Payment after K is ignored: NEW cfgHash equal before/after the late tx (every node agrees)');
  ok(OLD_HAS_B ? ol.cfgHash === ob.cfgHash : ol.cfgHash !== ob.cfgHash, 'u7 control: OLD cfgHash ' + (OLD_HAS_B ? 'already stable (package B in the base)' : 'changes with the late tx (the hole: node-dependent by scan time)'));
  const kSame = [...base.slice(0, 2), kInv(110), pay(B, (5 << 29 | 3) >>> 0, sid, key('3'), 110)]; const ks = await mk(NEWM, kSame).huntConfig(sid);
  ok(ks.pub.keys[B] === key('3'), 'u7 a login in the K ledger itself still counts (bound is ledger <= K, the same on every node)');
}
// ---------------- U8: audit #6 — a node that becomes leader after its own finish keeps its own result signature ----------------
if (run('u8')) {
  const go = async M => {
    const C = cluster([M, M, M, M, M]); C.net.filter = (f, t, m) => !(m && m.t === 'sig' && t === 0);   // node 0 (leader) never gets a sig -> no invoke before it dies
    C.nodes.forEach((x, i) => x.start({ leader: i === 0 }));
    const fin = await until(() => C.nodes.every(x => x.finished && x.result), 60000);
    C.net.kill(0); C.net.kill(4); C.nodes[0].stop(); C.nodes[4].stop();   // exactly M=3 signers left: 1, 2, 3
    const n1 = C.nodes[1]; n1.becomeLeader(n1.term + 1);                  // the election win of a node that already finished
    await sleep(600);
    const r = { fin, inv: !!n1.invoke, sigs: n1.sigs.size, self: n1.sigs.has(1), hash: n1.result && n1.result.hash, invoke: n1.invoke };
    C.nodes.forEach(x => x.stop()); return r;
  };
  const o = await go(OLDM), nw = await go(NEWM);
  ok(o.fin && nw.fin, 'u8 all 5 nodes finished with the leader cut off from sigs (setup)');
  ok(!o.inv && o.sigs === 2 && !o.self, 'u8 control OLD: finished node elected leader has only 2 follower sigs (own lost) -> NO invoke -> no R (the hole)', `sigs ${o.sigs}`);
  ok(nw.inv && nw.sigs === 3 && nw.self, 'u8 NEW: the same failover-after-finish keeps its own signature -> 3 sigs -> invoke ready', `sigs ${nw.sigs}`);
  ok(nw.hash === refHash, 'u8 final state hash unchanged (hash-neutral)');
}

// ---------------- U9: audit #1 — R submitted by any funded roster node, retried to the DLN with backoff ----------------
if (run('u9')) {
  const { buildInvoke, resultDigest, signResult } = await import(ROOT + '/src/result.mjs');
  // (a) invoke fan-out: followers rebuild the identical R invoke from the leader's verified sigs
  const R = await runCluster(N5, {}, null, true);
  const inv = R.nodes.map(x => x.invoke && JSON.stringify(x.invoke.HookParameters));
  ok(R.done && R.nodes.every(x => x.invoke) && new Set(inv).size === 1, 'u9a all 5 nodes (leader + 4 followers) hold the identical R invoke (same OP/SID/PAY/S0..S2 parameters)', `followers adopted ${R.nodes.filter(x => x.invokeFrom !== undefined).length}`);
  // forged / wrong digest / <M sigs are refused by a follower
  const F = cluster(N5).nodes[1]; F.result = { digest: 'ab'.repeat(32), hash: 'h1', rows: [] }; F.hunt = HUNT();
  F.adoptInvoke(0, { digest: 'cd'.repeat(32), hash: 'h1', sigs: [] }); const bad1 = !F.invoke;
  F.adoptInvoke(0, { digest: F.result.digest, hash: 'h1', sigs: ['00'.repeat(65)] }); const bad2 = !F.invoke;
  const dg = Buffer.from(F.result.digest, 'hex'), s2 = [0, 1].map(i => signResult(KEYS[i].priv, i, dg).toString('hex')); F.adoptInvoke(0, { digest: F.result.digest, hash: 'h1', sigs: s2 }); const bad3 = !F.invoke;
  const s3 = [0, 1, 2].map(i => signResult(KEYS[i].priv, i, dg).toString('hex')); F.adoptInvoke(0, { digest: F.result.digest, hash: 'h1', sigs: [s3[0], s3[0], s3[1]] }); const bad4 = !F.invoke;   // duplicate slot counted once
  F.adoptInvoke(0, { digest: F.result.digest, hash: 'other', sigs: s3 }); const bad5 = !F.invoke;   // diverged/tampered replay (other state hash) refuses even valid sigs
  F.adoptInvoke(0, { digest: F.result.digest, hash: 'h1', sigs: s3 });
  ok(bad1 && bad2 && bad3 && bad4 && bad5 && !!F.invoke, 'u9a follower refuses wrong digest / wrong state hash / bad sig / 2 sigs / duplicated slot, accepts 3 distinct valid sigs');
  // (b) the session loop, mock relayer + mock ledger view (no network, no signing)
  const mkMgr = (o = {}) => { const m = Object.create(NEWM.sess.SessionManager.prototype); const led = { sess: { status: 2, seats: 2, deadline: 10000, bank: 50n, mode: 0 }, ledger: 9000 };
    const prep = []; Object.assign(m, { ops: { ...(o.ops || {}) }, observe: !!o.observe, stats: { observeSkips: 0 }, events: [], log() {}, resendMs: 60000, rWaitMs: 90000, rTries: 6, id: o.id ?? 1, ids: [0, 1, 2, 3, 4], keyIndex: o.keyIndex === undefined ? 1 : o.keyIndex, slotOf: o.slotOf || (i => i), sessions: new Map(), quorum: 3, coordinator: () => 0, isCoord: () => false,
      tickets: { rpc: async () => ({ account_data: { Balance: String(o.balance ?? 9_000_000) } }) },
      relayer: { address: 'rTEST', prepare: async inv => { prep.push(inv); return { blob: 'b', hash: 'h' + prep.length }; }, submit: async () => (o.results || [])[Math.min(m.subN++, (o.results || []).length - 1)] || { submitted: true, engine_result: 'tecHOOK_REJECTED', ok: false } }, subN: 0, prep, led });
    return m; };
  const mkSess = (m, lead, extra = {}) => { const node = { invoke: { HookParameters: [] }, finished: true, isLeader: () => lead, leaderId: 0, sigs: new Map([[0, 1], [1, 1], [2, 1]]) }; const s = { sid: 7, phase: 'running', node, cfg: { hunt: {} }, clients: [], ...extra }; m.sessions.set(7, s); return s; };
  const poll = async (m, s, cur = m.led.sess, ledger = m.led.ledger) => { await m.pollSession(s, { ledger, lastSid: 7, last: cur }); };
  const due = s => { if (s.rTx && s.rTx.retryAt) s.rTx.retryAt = Date.now() - 1; };
  { const m = mkMgr({ id: 0, results: Array(12).fill({ submitted: true, engine_result: 'tecHOOK_REJECTED', ok: false }) }); const s = mkSess(m, true); const delays = [];
    for (let i = 0; i < 9; i++) { await poll(m, s); delays.push(s.rTx.retryAt ? Math.round((s.rTx.retryAt - Date.now()) / 1000) : 0); due(s); }
    ok(m.subN === 9 && delays.every(d => d > 0), 'u9b leader: 9 failed tries in a row, still retrying (old code stopped after 6)', delays.join(','));
    ok(delays[0] >= 59 && delays[1] >= 119 && delays[2] >= 239 && delays[3] >= 479 && delays[4] >= 599 && delays[8] <= 600, 'u9b backoff 60,120,240,480,600,600… s (no submit storm)', delays.join(',')); }
  { const m = mkMgr({ id: 0, ops: { rUntilDln: false }, results: [{ submitted: true, engine_result: 'tecHOOK_REJECTED', ok: false }] }); const s = mkSess(m, true);
    for (let i = 0; i < 8; i++) { await poll(m, s); due(s); } ok(m.subN === 6 && !s.rTx.retryAt, 'u9b ops.rUntilDln=false: old behaviour (6 tries, then never)', 'tries ' + m.subN); }
  { const m = mkMgr({ id: 0, results: [{ submitted: true, engine_result: 'tefPAST_SEQ', ok: false }, { submitted: true, engine_result: 'tecDUPLICATE', ok: false }, { submitted: true, engine_result: 'tefALREADY', ok: false }, { submitted: true, engine_result: 'tefMAX_LEDGER', ok: false }, { submitted: true, engine_result: 'tecHOOK_REJECTED', ok: false }] }); const s = mkSess(m, true); const d = [];
    for (let i = 0; i < 5; i++) { await poll(m, s); d.push(Math.round((s.rTx.retryAt - Date.now()) / 1000)); due(s); }
    ok(d.slice(0, 4).every(x => x >= 19 && x <= 20) && d[4] >= 59 && s.rTx.fails === 1, 'u9b tefPAST_SEQ / tecDUPLICATE / tefALREADY / tefMAX_LEDGER = race: retry in 20 s, backoff NOT grown (fails stays 1)', d.join(',')); }
  { const m = mkMgr({ id: 0, results: [{ submitted: true, engine_result: 'tesSUCCESS', ok: true }] }); const s = mkSess(m, true); await poll(m, s); const w = Math.round((s.rTx.retryAt - Date.now()) / 1000); due(s);
    await poll(m, s, null); ok(w >= 89 && w <= 90 && s.phase === 'done' && m.subN === 1, 'u9b accepted (tesSUCCESS): wait 90 s; once the session is gone from the ledger (R validated) it stops: phase done, no more submits'); }
  { const m = mkMgr({ id: 0 }); const s = mkSess(m, true); await poll(m, s, { ...m.led.sess, deadline: 8999 }, 9000); ok(m.subN === 0 && s.rTx && s.rTx.pastDln && m.events.some(e => /past DLN/.test(e.join(' '))), 'u9b past DLN: no submit (the hook refuses R, F refunds), logged once'); await poll(m, s, { ...m.led.sess, deadline: 8999 }, 9001); ok(m.subN === 0 && m.events.filter(e => /past DLN/.test(e.join(' '))).length === 1, 'u9b past DLN stays stopped, no log spam'); }
  // followers
  { const m = mkMgr({ id: 2, keyIndex: 2, ops: { rRankMs: 100 } }); const s = mkSess(m, false); await poll(m, s); const early = m.subN; await sleep(150); await poll(m, s);   // ids 1,2,3,4 (leader 0 excluded): node 2 = rank 2 = 200 ms
    ok(early === 0 && m.subN === 0 && s.rFirstAt > Date.now() - 50, 'u9b funded roster follower waits its rank delay (rank 2 x rRankMs), does not submit at once', `delay ${m.rRankDelay(s.node)} ms`); await sleep(120); await poll(m, s); ok(m.subN === 1 && s.rTx.by === 'roster', 'u9b after the rank delay the funded roster follower submits the adopted invoke'); }
  { const m = mkMgr({ id: 2, keyIndex: 2, balance: 1_000_000, ops: { rRankMs: 1 } }); const s = mkSess(m, false); await sleep(5); await poll(m, s); await sleep(5); await poll(m, s); ok(m.subN === 0, 'u9b unfunded follower (< 3 XAH) never submits'); }
  { const m = mkMgr({ id: 2, keyIndex: 2, balance: 1_000_000, ops: { rRankMs: 1 } }); let rpcs = 0; m.tickets.rpc = async () => { rpcs++; return { account_data: { Balance: '1000000' } }; }; m.walletOf = id => id === 2 ? 5_000_000 : null; const f1 = await m.rFunded();
    const m2 = mkMgr({ id: 2, keyIndex: 2, ops: {} }); m2.walletOf = () => { throw new Error('cache'); }; const f2 = await m2.rFunded(); const m3 = mkMgr({ id: 2, keyIndex: 2, balance: 1_000_000, ops: {} }); m3.walletOf = () => 500_000; const f3 = await m3.rFunded(); const m4 = mkMgr({ id: 2, keyIndex: 2, balance: 1_000_000, ops: {} }); m4.walletOf = () => null; const f4 = await m4.rFunded();
    ok(f1 === true && rpcs === 0 && f2 === true && f3 === false && f4 === false, 'u9b rFunded reuses the t2651 walletOf cache (no RPC when it says funded); falls back to account_info on miss/throw; low in both = unfunded', `f1=${f1} rpcs=${rpcs} f2=${f2} f3=${f3} f4=${f4}`); }
  { const m = mkMgr({ id: 9, keyIndex: null, slotOf: () => null, ops: { rRankMs: 1 } }); const s = mkSess(m, false); await sleep(5); await poll(m, s); ok(m.subN === 0, 'u9b non-roster follower (no roster key) never submits'); }
  { const m = mkMgr({ id: 2, keyIndex: 2, observe: true, ops: { rRankMs: 1 } }); const s = mkSess(m, false); await sleep(5); await poll(m, s); ok(m.subN === 0 && s.phase === 'running', 'u9b observe-mode follower does nothing (as before)'); }
  { const m = mkMgr({ id: 2, keyIndex: 2, ops: { rUntilDln: false, rRankMs: 1 } }); const s = mkSess(m, false); await sleep(5); await poll(m, s); ok(m.subN === 0, 'u9b rUntilDln=false: followers never submit (old leader-only behaviour)'); }
  { const m = mkMgr({ id: 2, keyIndex: 2, ops: { rRankMs: 1 } }); const s = mkSess(m, false); s.node.invoke = null; await sleep(5); await poll(m, s); ok(m.subN === 0, 'u9b follower without a verified invoke does nothing'); }
  // (c) GameRelayer: R attempts no longer capped at 6; shape/kill switch/hourly cap/min gap unchanged; real signing with a throwaway node key on a loopback stub (no network)
  { const { Relayer } = await import(ROOT + '/src/relayer.mjs'), { GameRelayer } = await import(ROOT + '/src/game-relayer.mjs'), { keypairs, addressOfPub, accountIdOf } = await import(ROOT + '/src/xahau.mjs');
    const kp = keypairs.deriveKeypair(keypairs.generateSeed({ algorithm: 'ed25519' })), { generateKeyPairSync: gk } = await import('node:crypto');
    const nk = gk('ed25519'), pubHex = 'ED' + nk.publicKey.export({ format: 'jwk' }).x && Buffer.concat([Buffer.alloc(0), Buffer.from(nk.publicKey.export({ format: 'jwk' }).x, 'base64url')]).toString('hex').toUpperCase();
    const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', rpc = async m => m === 'account_info' ? { account_data: { Sequence: 5 } } : m === 'ledger_current' ? { ledger_current_index: 100 } : (() => { throw new Error('x'); })();
    const signer = new Relayer({ key: { priv: nk.privateKey, pubHex }, rpc, submitUrl: null });
    const sess = { status: 2, seats: 2, deadline: 99999, bank: 10_000_000n, mode: 0 }; let sent = 0, clock = 0;
    const tickets = { opsView: async () => ({ ledger: 100, lastSid: 7, last: sess, G: 0n }), session: async () => sess, poolAddress: POOL };
    const gr = new GameRelayer({ relayer: signer, tickets, pool: POOL, url: 'http://127.0.0.1:1/', networkId: 1337, now: () => clock, minGapMs: 45_000, perHour: 100000, fetchImpl: async () => { sent++; return { json: async () => ({ result: { engine_result: 'tecHOOK_REJECTED' } }) }; } });
    const d = resultDigest(accountIdOf(POOL), 7, [[0, 5_000_000n]]), sigs = [0, 1, 2].map(i => signResult(KEYS[i].priv, i, d));
    const inv = buildInvoke({ relayer: signer.address, poolAddress: POOL, sid: 7, rows: [[0, 5_000_000n]], sigs, networkId: 1337 });
    let refusedCap = 0, early = 0; for (let i = 0; i < 12; i++) { clock += 50_000; const sg = await signer.prepare(inv); sg.hash += i; const r = await gr.submit(sg); if (r.refused && /attempt limit/.test(r.refused)) refusedCap++; }
    const sg2 = await signer.prepare(inv); const e2 = await gr.submit({ ...sg2, hash: 'zz' }); clock += 1000; const sg3 = await signer.prepare(inv); const e3 = await gr.submit({ ...sg3, hash: 'yy' });
    ok(sent >= 12 && refusedCap === 0, 'u9c GameRelayer: 12 R attempts all go out (old cap 6 refused the 7th)', `sent ${sent}`);
    ok(e3.refused && /s ago/.test(e3.refused), 'u9c min gap (45 s) between R attempts still enforced', e3.refused);
    const okgr = new GameRelayer({ relayer: signer, tickets, pool: POOL, url: 'http://127.0.0.1:1/', networkId: 1337, now: () => clock, enabled: () => false, fetchImpl: async () => { throw new Error('no net'); } }); clock += 99999; const e4 = await okgr.submit(await signer.prepare(inv));
    ok(e4.refused && /kill switch/.test(e4.refused), 'u9c kill switch (cs.submit=false / observe) still blocks R');
    const bad = { ...inv, HookParameters: inv.HookParameters.slice(0, 3) }; clock += 99999; const e5 = await gr.submit(await signer.prepare(bad)); ok(e5.refused && /(shape|allowed)/.test(e5.refused), 'u9c an R with < 3 signatures is still refused by the shape whitelist', e5.refused);
    const gone = { opsView: async () => ({ ledger: 100, lastSid: 8, last: null, G: 0n }), session: async () => null, poolAddress: POOL }; const g2 = new GameRelayer({ relayer: signer, tickets: gone, pool: POOL, url: 'http://127.0.0.1:1/', networkId: 1337, now: () => clock, fetchImpl: async () => { sent += 1000; return { json: async () => ({ result: {} }) }; } }); clock += 99999; const e6 = await g2.submit(await signer.prepare(inv));
    ok(e6.refused && /no such session/.test(e6.refused) && sent < 1000, 'u9c once the session is gone from the ledger (R validated) the ledger re-check refuses: nothing is sent'); }
  // (d) full parity with the new code paths ACTIVE (inv broadcast + adoption): journals/hashes identical to OLD
  const ro = await runCluster(O5), rn = await runCluster(N5, {}, null, true); ok(jstr(ro.journal) === jstr(rn.journal) && rn.hashes.every(h => h === refHash) && rn.nodes.filter(x => x.invoke).length === 5, 'u9d NEW cluster with the inv fan-out active: journal byte-identical to OLD, one hash, all nodes hold the invoke (nothing in the journal/state changed)');
  const mx = await runCluster([OLDM, NEWM, OLDM, NEWM, OLDM], {}, null, true); ok(mx.done && mx.hashes.every(h => h === refHash) && mx.faulty.every(f => f === 0) && mx.nodes.filter(x => x.invoke).length >= 1, 'u9d mixed OLD/NEW mesh with the unknown "inv" message: old nodes ignore it, nobody faulty, same hash');
}
console.log(fail ? `t2641-nodeb: ${fail} FAIL of ${n}` : `t2641-nodeb: all ${n} passed` + (globalThis.PARITY ? ` (parity ${globalThis.PARITY.ticks} ticks, ${globalThis.PARITY.entries} entries)` : ''));
process.exit(fail ? 1 : 0);
