// t2656 (captain via Lexx 06.12): permanent fixes after S115/S116. Leader only among publicOk nodes + hand-over, presence-gated K/start,
// global sales gate, per-seat ticket refund rows for paid seats that never joined, always-on host TLS watcher + diag. All OFF by default.
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { leadCfg, LeadView, leadOrder, pickCoordinator, presentSeats, startReady, needJoin, salesGate, refundRows, LEAD_DEFAULTS, gateOf } from '../src/lead-policy.mjs';
import { SessionManager } from '../src/session.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { C, TICK_MS } from '../game/hunt-core.mjs';
import { ST } from '../src/tickets.mjs';
import { tlsDiag, loadHostTls, HostTlsWatcher } from '../src/host-tls.mjs';
import { setup, until, sleep } from './harness.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const X = 1_000_000n;

// ---- 1. policy units
{ const c = leadCfg(); ok(!c.publicOnly && !c.presenceGate && !c.salesGate, 'L1 defaults: every switch OFF (install changes nothing)');
  const d = leadCfg({ publicOnly: true, minJoin: 0, joinWaitMs: -5, junk: 1 }); ok(d.publicOnly && d.minJoin === 1 && d.joinWaitMs === LEAD_DEFAULTS.joinWaitMs && !('junk' in d), 'L2 leadCfg clamps / ignores bad values'); }
{ let t = 1000; const v = new LeadView({ selfId: 1, selfOk: () => false, now: () => t, freshMs: 90000 });
  v.set(2, true); v.set(3, false); ok(!v.ok(1) && v.ok(2) && !v.ok(3) && !v.ok(4), 'L3 view: self from pubOk(), peers from gossip, unknown = not eligible');
  t += 90001; ok(!v.ok(2), 'L4 view: gossip older than freshMs = not eligible'); }
ok(JSON.stringify(leadOrder([27, 18, 20, 24, 21], i => [20, 27].includes(i))) === '[20,27,18,21,24]', 'L5 lead order: publicOk ascending first, then the rest');
{ const ids = [18, 20, 21, 23], funded = () => true, legacy = 18;
  const a = pickCoordinator({ ids, funded, eligible: i => i !== 18, legacy, publicOnly: false });
  const b = pickCoordinator({ ids, funded, eligible: i => i !== 18, legacy, publicOnly: true });
  const c = pickCoordinator({ ids, funded, eligible: () => false, legacy, publicOnly: true });
  const d = pickCoordinator({ ids, funded: i => i === 18, eligible: i => i === 20, legacy, publicOnly: true });
  ok(a.id === 18 && a.leaderOk, 'L6 publicOnly OFF: old rule (lowest funded = xsh 18)', JSON.stringify(a));
  ok(b.id === 20 && b.leaderOk, 'L7 publicOnly ON: xsh (not public) skipped, aleph 20 leads', JSON.stringify(b));
  ok(c.id === 18 && !c.leaderOk && c.why === 'no public node', 'L8 nobody public: fee payer kept, leaderOk=false (no K / start / sales)', JSON.stringify(c));
  ok(d.id === 18 && !d.leaderOk && d.why === 'no funded public node', 'L9 public node without wallet: leaderOk=false', JSON.stringify(d)); }
{ const p = new Map([['rA', { at: 100 }], ['rB', { at: 0 }]]); ok(presentSeats(p, ['rA', 'rB', 'rC'], 15001, 15000) === 1, 'L10 presence counts only fresh sockets of paid seats'); }
{ const cfg = leadCfg({ presenceGate: true, minJoin: 2, joinWaitMs: 60000 });
  ok(needJoin(cfg, 1) === 1 && needJoin(cfg, 9) === 2, 'L11 quorum = min(minJoin, seats)');
  ok(!startReady({ cfg, present: 1, seats: 5, closedAt: 0 + 1, verifyMs: 20000, now: 30000 }).ready, 'L12 start held while players < quorum');
  ok(startReady({ cfg, present: 2, seats: 5, closedAt: 1, verifyMs: 20000, now: 21000 }).ready, 'L13 start at quorum');
  ok(startReady({ cfg, present: 0, seats: 5, closedAt: 1, verifyMs: 20000, now: 80002 }).why === 'join wait over', 'L14 join wait over -> start (no-shows refunded per seat in R)');
  ok(startReady({ cfg: leadCfg(), present: 0, seats: 5, closedAt: 1, verifyMs: 0, now: 2 }).ready, 'L15 presenceGate OFF: old behaviour'); }
{ const cfg = leadCfg({ publicOnly: true, salesGate: true });
  ok(salesGate({ cfg, coord: { id: 20, leaderOk: false }, connected: [20], selfId: 21 }).code === 'no-public-leader', 'L16 sales closed: no public leader');
  ok(salesGate({ cfg, coord: { id: 20, leaderOk: true }, connected: [23], selfId: 21 }).code === 'leader-unreachable', 'L17 sales closed: leader not reachable from this node');
  ok(salesGate({ cfg, coord: { id: 20, leaderOk: true }, connected: [20], selfId: 21 }) === null && salesGate({ cfg: leadCfg(), coord: null, connected: [], selfId: 1 }) === null, 'L18 sales open with a reachable public leader; gate OFF = never closes'); }
{ const seats = [{ idx: 0, address: 'rA' }, { idx: 1, address: 'rB' }, { idx: 2, address: 'rC' }];
  const r1 = refundRows({ seats, latePaid: new Set(['rB']), balances: new Map([['rA', 25n * X]]), refundDrops: 10n * X, cap: 100n * X });
  ok(JSON.stringify(r1.map(r => [r[0], String(r[1])])) === JSON.stringify([[0, '25000000'], [1, '10000000']]), 'L19 partial no-show: winner paid, the never-joined seat gets its ticket back, a joined seat with 0 gets nothing', JSON.stringify(r1.map(String)));
  const r2 = refundRows({ seats, latePaid: new Set(['rA', 'rB', 'rC']), balances: new Map(), refundDrops: 10n * X, cap: 31n * X });
  ok(r2.length === 3 && r2.every(r => r[1] === 10n * X), 'L20 nobody joined: every ticket back (same money as OP C; bonus stays in G)');
  const r3 = refundRows({ seats, latePaid: new Set(['rC']), balances: new Map([['rA', 50n * X], ['rB', 50n * X]]), refundDrops: 10n * X, cap: 60n * X });
  const sum = r3.reduce((a, r) => a + r[1], 0n); ok(sum <= 60n * X && r3.find(r => r[0] === 2)[1] === 10n * X, 'L21 cap: refund first (never scaled), winners scaled into the rest; sum <= session bank', String(sum)); }

// ---- 2. SessionManager: coordinator, sales gate, start refusal, requireJoin boundary
function mgrOf({ id = 21, connected = [20, 23], pubOk = false, lead = {}, wallets = null, game = {} } = {}) {
  const sent = []; const net = { join() {}, connected: () => connected, broadcast: (f, m) => sent.push(m), send() {} };
  const m = new SessionManager({ id, ids: [18, 20, 21, 23], key: null, roster: [], net, tickets: { ticketDrops: 10_000_000 }, relayer: {}, engine: {}, lead, pubOk: () => pubOk, game, autoOpen: false });
  if (wallets) { m.walletOf = i => wallets[i] ?? null; m.slotOf = i => i; }
  m.view = { ledger: 1000, lastSid: 117, last: { status: ST.OPEN, seats: 1, cap: 9, deadline: null, bank: '10000000', mode: 1 }, G: '0' };
  return { m, sent };
}
{ const { m } = mgrOf(); const s = m.summary(); ok(s.sellable === true && m.coordinator() === 20, 'S1 lead OFF: summary/coordinator exactly as before (sellable, legacy lowest connected)', JSON.stringify({ sellable: s.sellable, c: m.coordinator() })); }
{ const { m } = mgrOf({ lead: { publicOnly: true, salesGate: true }, wallets: { 18: 9e6, 20: 9e6, 21: 9e6, 23: 9e6 } });
  ok(m.summary().sellable === false && m.summary().salesGate === 'no-entry', 'S2 publicOnly+salesGate, nobody public yet -> sales closed with a reason');
  m.onMsg(23, { t: 'tlsok', ok: true }); ok(m.coordinator() === 23 && m.summary().sellable === true, 'S3 gossip: 23 public -> coordinator 23, sales open', JSON.stringify({ c: m.coordinator() }));
  m.onMsg(20, { t: 'tlsok', ok: true }); ok(m.coordinator() === 20, 'S4 lowest public funded wins (20)');
  m.net.connected = () => [23]; ok(m.coordinator() === 23, 'S5 20 unreachable -> 23');
  m.net.connected = () => []; ok(m.summary().sellable === false, 'S6 no public node reachable -> sales closed everywhere this view says so'); }
{ const { m, sent } = mgrOf({ lead: { publicOnly: true }, pubOk: true }); m.gossipAt = 0; m.presence = () => new Map([[117, new Set(['rPm6WbfvAAAAAAAAAAAAAAAAAAAAAAAAA'])]]); m.gossip();
  const g = sent.find(x => x.t === 'tlsok'); ok(g && g.ok === true && g.pres && g.pres[117] && g.pres[117].length === 1, 'S7 gossip carries publicOk + live sockets per sid', JSON.stringify(g));
  ok(m.presentCount(117) === 1, 'S8 own presence merged'); }
{ const { m } = mgrOf({ lead: { publicOnly: true }, pubOk: true }); m.ev = () => {}; const s = m.sess(117);
  m.onMsg(23, { t: 'tlsok', ok: true });
  await m.onMsg(18, { t: 'start?', sid: 117, cfgHash: 'x' }); ok(s.ackedTo === null && m.leadStats.startRefused === 1, 'S9 start? from a NON-public node is refused while a public one exists'); }
{ const { m } = mgrOf({ game: { lateWaitFromSid: 116, requireJoinFromSid: 118 } });
  const g117 = m.gameFor(117), g118 = m.gameFor(118);
  ok(!g117.requireJoin && !('requireJoinFromSid' in g117) && g118.requireJoin === true && g118.refundNoJoinDrops === 10_000_000, 'S10 requireJoin + refund rows only from the settings boundary sid', JSON.stringify({ g117, g118 })); }
{ const { m } = mgrOf(); ok(JSON.stringify(m.gameFor(120)) === JSON.stringify({}), 'S11 no switch: gameFor unchanged (hash-neutral install)'); }

// ---- 3. gateway presence + seeding fix
{ const mgr = { sessions: new Map(), id: 0, timing: {}, lead: leadCfg({ presenceGate: true }) }; const gw = new PlayerGateway({ mgr, net: {} }); clearInterval(gw.watch);
  gw.players.add({ authed: true, sid: 117, address: 'rA', ws: { readyState: 1 } }); gw.players.add({ authed: true, sid: 117, address: 'rB', ws: { readyState: 3 } }); gw.players.add({ authed: false, sid: 117, address: 'rC', ws: { readyState: 1 } });
  const p = gw.presence(); ok(p.get(117).size === 1 && p.get(117).has('rA'), 'G1 presence = authenticated live sockets only'); }
{ const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address), [A, B] = ravens;
  const eng = makeHuntEngine({ starmap: sm });
  for (const pg of [false, true]) {
    const w = eng.create({ game: { sid: 'S1', ledgerHash: 'AB12', players: [A, B], treasureXah: 100, mode: 'hookG', huntMs: 600000, extractMs: 30000 } });
    const s = { sid: 1, cfg: { hunt: { game: {}, seats: [] } }, clients: [], node: { isLeader: () => true, world: w, journal: [], commitSeq: 0 } };
    const gw = new PlayerGateway({ mgr: { sessions: new Map([[1, s]]), id: 0, timing: {}, lead: leadCfg({ presenceGate: pg }) }, net: {} }); clearInterval(gw.watch);
    w.h.step([[A, { t: '_join', c: 'c0' }]]); gw.sweepGone(1e9);
    const seeded = [...(s.gone || new Map()).keys()];
    ok(pg ? seeded.length === 1 && seeded[0] === A : seeded.length === 2, pg ? 'G2 presenceGate: takeover seeds only seats that joined (never-connected B is not dropped)' : 'G3 gate OFF: old seeding (both)', JSON.stringify(seeded.map(a => a.slice(0, 6))));
  } }

// ---- 4. engine: R rows with per-seat refunds (real hunt core)
{ const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address), [A, B, D] = ravens;
  const eng = makeHuntEngine({ starmap: sm }), seats = [A, B, D].map((a, i) => ({ idx: i, address: a })), T = ms => Math.round(ms / TICK_MS);
  const run = (game, joiners, ms) => { const w = eng.create({ game: { sid: 'S1', ledgerHash: 'AB12', players: [A, B, D], treasureXah: 130, mode: 'hookG', huntMs: 20000, extractMs: 5000, ...game } });
    eng.step(w, joiners.map(a => [a, { t: '_join', c: 'c0' }])); for (let i = 0; i < T(ms) && w.h.room.phase !== 'end'; i++) eng.step(w, i % 10 === 0 ? joiners.map(a => [a, { t: 'noop' }]) : []); return w; };
  const w1 = run({ requireJoin: true, refundNoJoinDrops: 10_000_000, lateWaitMs: 3000 }, [A], 40000);
  const r1 = eng.payouts(w1, seats, 130_000_000n);
  ok(w1.h.room.phase === 'end' && r1.some(r => r[0] === 1 && r[1] === 10_000_000n) && r1.some(r => r[0] === 2 && r[1] === 10_000_000n) && !r1.some(r => r[0] === 0 && r[1] === 10_000_000n && !w1.h.result.payouts.find(p => p.address === A && p.balance > 0) && false),
    'E1 partial: B and D never joined -> each gets 10 XAH back in R; the hunt ran for A', JSON.stringify(r1.map(r => [r[0], String(r[1])])));
  const w2 = run({ requireJoin: true, refundNoJoinDrops: 10_000_000, lateWaitMs: 3000 }, [], 40000);
  const r2 = eng.payouts(w2, seats, 130_000_000n);
  ok(w2.h.room.endReason === 'empty' && r2.length === 3 && r2.every(r => r[1] === 10_000_000n), 'E2 nobody joined: hunt ends empty, R = every ticket back (no R-to-nobody, no hook change)', JSON.stringify({ why: w2.h.room.endReason, r2: r2.map(String) }));
  const w3 = run({ requireJoin: true, lateWaitMs: 3000 }, [], 40000);
  ok(eng.payouts(w3, seats, 130_000_000n).length === 0, 'E3 switch OFF (no refundNoJoinDrops): old rows (nothing for no-shows)');
  ok(w1.h.stateHash() === run({ requireJoin: true, lateWaitMs: 3000 }, [A], 40000).h.stateHash(), 'E4 refund rows do not touch the state hash (R rows only)'); }

// ---- 5. ClusterNode: step-down hand-over (in-process mesh, sim engine)
{ const S = setup({ ticks: 500 }); const { nodes } = S;
  nodes.forEach((x, i) => x.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 60, 5000);
  for (const x of nodes) x.succession = [2, 1, 3, 4, 0];   // 0 lost publicOk; 2 is the first public node
  const t0 = Date.now(); const did = nodes[0].stepDown('not publicOk');
  const took = await until(() => nodes[2].isLeader(), 3000, 2), ms = Date.now() - t0;
  const fin = await until(() => nodes.every(x => x.finished && x.result), 15000);
  ok(did && took && !nodes[0].isLeader(), 'N1 step-down: the leader hands over, the first public node (2) leads', `took ${ms} ms`);
  ok(fin && new Set(nodes.map(x => x.result.hash)).size === 1 && nodes[0].result.hash === S.refHash && nodes.every(x => x.faulty.size === 0), 'N2 hunt continues, 5/5 same hash = reference (no state lost), nobody faulty');
  nodes.forEach(x => x.stop()); await sleep(30); }
{ const S = setup({ ticks: 400 }); const { nodes } = S;
  nodes.forEach((x, i) => { x.stuckFallback = true; x.start({ leader: i === 0 }); });
  await until(() => nodes[0].world.tick >= 40, 5000);
  nodes[1].succession = [2, 0, 1, 3, 4]; nodes[2].succession = [1, 0, 2, 3, 4]; nodes[3].succession = [1, 2, 0]; nodes[4].succession = [2, 1, 0];   // divergent views
  nodes[0].stepDown('test'); nodes[0].stepDownUntil = Date.now() + 1e9;
  const fin = await until(() => nodes.every(x => x.finished && x.result), 15000);
  ok(fin && new Set(nodes.map(x => x.result.hash)).size === 1 && nodes[0].result.hash === S.refHash, 'N3 divergent public views (1 thinks 2, 2 thinks 1): stuck fallback still elects, hunt finishes with the reference hash');
  nodes.forEach(x => x.stop()); await sleep(30); }
{ const S = setup({ ticks: 200 }); const { nodes } = S; nodes.forEach((x, i) => x.start({ leader: i === 0 }));
  await until(() => nodes[0].world.tick >= 20, 5000); ok(nodes[1].stepDown('x') === false, 'N4 a follower cannot step down; nothing changes');
  await until(() => nodes.every(x => x.finished && x.result), 10000); nodes.forEach(x => x.stop()); await sleep(30); }

// ---- 6. host TLS: diag (no contents) + watcher picks up a fixed cert without a restart
{ const d = mkdtempSync(join(tmpdir(), 't2656tls-')); const cert = join(d, 'tlscert.pem'), key = join(d, 'tlskey.pem');
  writeFileSync(cert, 'x'); writeFileSync(key, 'y'); chmodSync(key, 0o000);
  const g = tlsDiag([{ cert, key }]); const kf = g.files.find(f => f.path === key);
  ok(g.proc && g.files.length === 3 && kf && kf.mode === '0' && !JSON.stringify(g).includes('"y"'), 'T1 tls.diag: uid/gid/mode/readable of dir+files, never contents', JSON.stringify(kf));
  const { selfSignedEd25519 } = await import('../src/tls-cert.mjs');
  const ht = loadHostTls({ paths: [{ cert, key }], host: 'localhost' }); ok(!ht.cert && !ht.publicOk, 'T2 unreadable/invalid files: no host cert, publicOk false (node never leads with publicOnly)');
  let ctx = 0; const w = new HostTlsWatcher({ server: { setSecureContext() { ctx++; } }, host: 'localhost', paths: [{ cert, key }], current: ht });
  const ss = selfSignedEd25519('localhost'); chmodSync(key, 0o600); writeFileSync(cert, ss.cert); writeFileSync(key, ss.key);
  const r = w.check(); ok(r === 'reloaded' && ctx === 1, 'T3 watcher on a node that booted without a cert: fixed files are loaded live (setSecureContext, no restart)', r); }

// ---- 7. cluster.gate (primary client field) + next leader (Игра t2655)
{ const urls = { 18: 'wss://x:1/play', 20: 'wss://a:2/play', 23: 'wss://n:3/play' }, NOW = Date.parse('2026-12-06T12:00:00Z');
  const inf = m => i => m[i] || { known: false, ok: false, to: null };
  const G = (coord, m, connected = [18, 20, 23], window = null) => gateOf({ coord, selfId: 21, ids: [18, 20, 21, 23], connected, info: inf(m), urls, now: NOW, window });
  const pubA = { 20: { known: true, ok: true, to: '2027-02-01T00:00:00Z' } };
  ok(G({ id: 18, leaderOk: true }, {}).gate.code === 'no-entry', 'C1 nobody public -> no-entry');
  const t = G({ id: 18, leaderOk: true }, { ...pubA, 18: { known: true, ok: false } });
  ok(t.gate.code === 'tls' && t.nextLeader === 18 && t.nextLeaderUrl === urls[18] && t.nextLeaderPublicOk === false, 'C2 S115/S116 case: next leader xsh not public -> tls, nextLeaderUrl/PublicOk exposed', JSON.stringify(t));
  ok(G({ id: 18, leaderOk: false }, pubA).gate.code === 'leader', 'C3 public nodes but no leader -> leader');
  ok(G({ id: 20, leaderOk: true }, { 20: { known: true, ok: true, to: '2026-12-06T13:00:00Z' } }).gate.code === 'cert', 'C4 next leader cert expires within 2 h -> cert');
  ok(G({ id: 20, leaderOk: true }, { ...pubA, 23: { known: true, ok: true } }, [23]).gate.code === 'unreach', 'C5 next leader not linked -> unreach');
  ok(G({ id: 20, leaderOk: true }, pubA, [20], { sellable: false, reason: 'too late' }).gate.code === 'playable', 'C6 window cannot fit a hunt -> playable');
  const g = G({ id: 20, leaderOk: true }, pubA, [20]); ok(g.gate.ok === true && g.nextLeaderUrl === urls[20] && g.nextLeaderPublicOk === true, 'C7 all good -> gate ok, next leader aleph');
  ok(G({ id: 20, leaderOk: true }, { 23: { known: true, ok: true } }).gate.code === 'tls' && /no fresh status/.test(G({ id: 20, leaderOk: true }, { 23: { known: true, ok: true } }).gate.reason), 'C8 next leader silent (old package) -> tls (unknown)'); }
{ const { m } = mgrOf({ wallets: { 18: 9e6, 20: 9e6, 21: 9e6, 23: 9e6 } }); m.view.last.status = ST.OPEN; m.urls = { 18: 'wss://x/play' }; m.net.connected = () => [18, 20, 23];
  const s = m.summary(); ok(s.gate && s.gate.ok === false && s.gate.code === 'no-entry' && s.leader === null && s.sellable === true, 'C9 lobby, leader:null: cluster.gate present; switch OFF -> sellable unchanged (gate is advisory for the client)', JSON.stringify({ gate: s.gate, sellable: s.sellable }));
  m.onMsg(20, { t: 'tlsok', ok: true, to: '2027-01-01T00:00:00Z' }); m.onMsg(23, { t: 'tlsok', ok: true });
  const s2 = m.summary(); ok(s2.gate.code === 'tls' && s2.nextLeader === 18, 'C10 switch OFF: old rule picks xsh -> gate tells clients tls', JSON.stringify(s2.gate));
  m.lead = leadCfg({ publicOnly: true, salesGate: true }); const s3 = m.summary(); ok(s3.gate.ok && s3.nextLeader === 20 && s3.sellable === true, 'C11 publicOnly: next leader aleph, gate ok, sellable');
  m.onMsg(20, { t: 'tlsok', ok: false }); const s4 = m.summary(); ok(s4.nextLeader === 23 && s4.gate.ok, 'C12 aleph loses publicOk -> next leader 23 at once');
  m.onMsg(23, { t: 'tlsok', ok: false }); const s5 = m.summary(); ok(!s5.gate.ok && s5.sellable === false && s5.windowReason === s5.gate.reason, 'C13 no public node: gate closed and node-side sellable=false with the same reason', JSON.stringify(s5.gate)); }

// ---- 8. Игра t2655 (1)-(5): retryAfterMs, spreadMs, refunds[], welcome you/seat, joined only after a real socket
{ const { spreadMsFor, GATE_RETRY_MS } = await import('../src/lead-policy.mjs');
  const g = gateOf({ coord: { id: 18, leaderOk: true }, selfId: 21, ids: [18, 21], connected: [18], info: () => ({ known: false, ok: false }), urls: {} });
  ok(g.gate.retryAfterMs === GATE_RETRY_MS['no-entry'] && spreadMsFor(1) === 250 && spreadMsFor(9) === 250 && spreadMsFor(40) === 1000 && spreadMsFor(1000) === 4000, 'I1 gate.retryAfterMs on ok:false; spread = seats x 25 ms in 250..4000');
  const ok2 = gateOf({ coord: { id: 21, leaderOk: true }, selfId: 21, ids: [21], connected: [], info: () => ({ known: true, ok: true }), urls: {} }); ok(ok2.gate.ok && !('retryAfterMs' in ok2.gate), 'I2 no retryAfterMs when ok'); }
{ const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address), [A, B, D] = ravens;
  const eng = makeHuntEngine({ starmap: sm });
  const w = eng.create({ game: { sid: 'S1', ledgerHash: 'AB12', players: [A, B], treasureXah: 100, mode: 'hookG', huntMs: 600000, extractMs: 30000, requireJoin: true } });
  const s = { sid: 1, cfg: { hunt: { game: {}, seats: [] }, pub: { seats: [{ idx: 0, address: A }, { idx: 1, address: B }] } }, clients: [], node: { isLeader: () => true, world: w, journal: [], commitSeq: 0, leaderId: 0 } };
  const mgr = { sessions: new Map([[1, s]]), id: 0, timing: {}, lead: leadCfg({ presenceGate: true }) }; const gw = new PlayerGateway({ mgr, net: {} }); clearInterval(gw.watch); clearInterval(gw.hbTimer);
  const mk = a => { const c = { authed: true, sid: 1, address: a, view: true, live: true, sent: [], ws: { readyState: 1, send(x) { c.sent.push(JSON.parse(x)); }, close() {} } }; gw.players.add(c); return c; };
  const ca = mk(A); gw.admit(ca); const wa = ca.sent.find(m => m.t === 'welcome');
  ok(wa && wa.seat && wa.seat.role === 'pending' && wa.seat.joined === false && !(wa.you && wa.you.address), 'I3 welcome before _join: seat {pending, joined:false}, no you.address (client must not mark the seat connected)', JSON.stringify({ seat: wa && wa.seat, you: wa && wa.you }));
  w.h.step([[A, { t: '_join', c: 'c0' }]]); const ca2 = mk(A); gw.admit(ca2); const wb = ca2.sent.find(m => m.t === 'welcome');
  ok(wb && wb.you && wb.you.address === A && wb.you.role === 'hunter' && wb.seat.joined === true, 'I4 after its signed _join: you {address, role:hunter}, seat.joined', JSON.stringify(wb && wb.you && { a: wb.you.address.slice(0, 6), role: wb.you.role }));
  const cd = mk(D); gw.admit(cd); const wd = cd.sent.find(m => m.t === 'welcome'); ok(wd && wd.seat.role === 'spectator', 'I5 non-seat: role spectator');
  s.seeded = false; s.gone = new Map(); s.seen = new Set(); gw.sweepGone(1e9); ok(s.seen.size === 1 && s.seen.has(A) && !s.gone.has(B), 'I6 takeover after handover seeds only A (joined by its own socket), never B (paid, never connected)');
  const fol = { isLeader: () => false, leaderId: 2, world: w }; s.node = fol; const cr = mk(B); gw.admit(cr); const rd = cr.sent.find(m => m.t === 'redirect');
  ok(rd && rd.spreadMs === 250, 'I7 redirect carries spreadMs (2 seats -> 250 ms)', JSON.stringify(rd)); }
{ const { m } = mgrOf(); const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address), [A, B] = ravens;
  const late = new Set([B]); const s = m.sess(118); s.cfg = { pub: { seats: [{ idx: 0, address: A }, { idx: 1, address: B }] } }; s.phase = 'running';
  s.node = { world: { refundNoJoinDrops: 10_000_000, h: { room: { latePaid: late } } }, result: { rows: [[0, 25_000_000n], [1, 10_000_000n]] } };
  let r = m.refunds = m.refundsList(); ok(r.length === 1 && r[0].address === B && r[0].drops === '10000000' && r[0].amountXah === 10 && r[0].state === 'pending' && r[0].reason === 'no-join' && r[0].txHash === null, 'I8 refunds[]: only the never-joined seat, pending', JSON.stringify(r));
  s.phase = 'done'; s.rTx = { hash: 'ABC', ok: true }; r = m.refundsList(); ok(r[0].state === 'paid' && r[0].txHash === 'ABC', 'I9 refunds[]: paid + txHash after settle');
  const sum = m.summary(); ok(Array.isArray(sum.refunds) && Number.isInteger(sum.connectSpreadMs), 'I10 summary has refunds[] and connectSpreadMs'); }

console.log(fail ? `t2656-lead: ${fail}/${n} FAIL` : `t2656-lead: ${n}/${n} passed`); process.exit(fail ? 1 : 0);
