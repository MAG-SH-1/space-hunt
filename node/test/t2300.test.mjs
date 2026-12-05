// t2300 unit/parity tests (box only, no network): session maps, leaders deltas/adopt/restore, mesh leaders sync (7 in-memory nodes),
// parity API (DO status codes/bodies), fair-play + tx-feed against the DO modules on the same mock JSON-RPC, raven-check, dock watch.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { C, createHunt, TICK_MS } from '../game/hunt-core.mjs';
import { makeBots } from '../game/bots.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { createClusterLeaders, leadersSha } from '../src/leaders.mjs';
import { createSessionMaps, recordFromHunt, stampTimes, recordSha } from '../src/session-maps.mjs';
import { LeadersSync } from '../src/leaders-sync.mjs';
import { createParityApi } from '../src/parity-api.mjs';
import { createLedgerHash, ledgerIndexOf, createTxFeed, createFairPlay, createRavenCheck, closeMsOf } from '../src/ledger-feeds.mjs';
import { createDockWatch } from '../src/dock-watch.mjs';
import { rpcClient } from '../src/xahau.mjs';
const DO = '/workspace/t2270-analysis/do-code';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let n = 0, fail = 0; const results = []; const ok = (m, c, x = '') => { n++; results.push({ m, pass: !!c, x }); console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keysDeep = (v, p = '') => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().flatMap(k => [p + k, ...keysDeep(v[k], p + k + '.')]) : Array.isArray(v) && v.length && typeof v[0] === 'object' ? keysDeep(v[0], p + '[].') : [];
const world = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' });
const ravens = world.ravens.map(r => r.address), players = ravens.slice(18, 34);
const game = { sid: 'S29', ledgerHash: '7E57', starmap: sm, players, treasureXah: 170, mode: 'hookG', huntMs: 120000, extractMs: 20000, requireJoin: true, volleyPlanOnJoin: true };
function recordJournal() {
  const h = createHunt({ ...game }), journal = [];
  const j1 = players.map(a => [a, { t: '_join', c: 'c-' + a.slice(1, 5) }]); journal.push({ tick: 1, ops: j1 }); h.step(j1);
  const { bots, think } = makeBots(h, { style: 'mixed' });
  while (h.room.phase !== 'end') { const ops = []; for (const b of bots) ops.push(...think(b, h.room.tick)); if (ops.length) journal.push({ tick: h.room.tick + 1, ops: structuredClone(ops) }); h.step(ops); }
  return { journal, h };
}
const rec0 = recordJournal();
const replay = () => { const E = makeHuntEngine({ starmap: sm }), w = E.create({ game: { ...game, starmap: undefined } }), by = new Map(rec0.journal.map(e => [e.tick, e.ops]));
  while (w.h.room.phase !== 'end') E.step(w, structuredClone(by.get(w.h.room.tick + 1) || [])); return w; };
const wA = replay(), wB = replay();
ok('fixture: 16-hunter hunt recorded and replayed twice to the same final state hash', wA.h.stateHash() === wB.h.stateHash() && wA.h.stateHash() === rec0.h.stateHash(), `ticks ${wA.h.room.tick} payouts ${wA.h.result.payouts.length}`);
// ---------- session maps ----------
const hBefore = wA.h.stateHash();
const rA = recordFromHunt(29, wA.h, { tickMs: TICK_MS, closeLedger: 27563000 }), rB = recordFromHunt(29, wB.h, { tickMs: TICK_MS, closeLedger: 27563000 });
ok('session map: building the record does not change the hunt state hash', wA.h.stateHash() === hBefore);
const CLOSE = Date.parse('2026-12-01T07:00:00Z');
stampTimes(rA, CLOSE, 1); stampTimes(rB, CLOSE, 2);
ok('session map: two nodes replaying the same journal build byte-identical records (times from the close ledger)', JSON.stringify(rA) === JSON.stringify(rB) && recordSha(rA) === recordSha(rB), `${JSON.stringify(rA).length} B, players ${rA.players.length}, treasures ${rA.treasures.length}, stars ${rA.stars.length}`);
const rC = stampTimes(structuredClone(rB), null, 123456789);
ok('session map: wall-clock fallback marks tApprox and keeps the content sha', rC.tApprox === true && recordSha(rC) === recordSha(rA));
const paidMap = new Map(wA.h.result.payouts.map(p => [p.address, Math.floor(p.balance)]));
ok('session map: per player unloaded = paid balance, collected = looted, lost = collected - unloaded', rA.players.every(p => p.unloaded === (paidMap.get(p.a) || 0) && p.collected === Math.floor(wA.h.peer(p.a).looted || 0) && p.lost === Math.max(0, p.collected - p.unloaded)));
const tmp = mkdtempSync(join(tmpdir(), 't2300-'));
const mine = createSessionMaps({ file: join(tmp, 'session-maps.json') }); mine.record(rA);
const { createSessionMaps: doMaps } = await import(DO + '/session-maps.mjs');
const theirs = doMaps({ file: join(tmp, 'do-session-maps.json') }); theirs.record(structuredClone(rA));
const p0 = rA.players[0].a, outsider = ravens[0];
ok('raven-sessions: node listFor == DO listFor for every player', rA.players.every(p => eq(mine.listFor(p.a), theirs.listFor(p.a))), JSON.stringify(mine.listFor(p0)[0]));
ok('raven-session-map: node mapFor == DO mapFor (view, forbidden, not-found)', rA.players.every(p => eq(mine.mapFor(p.a, 'S29'), theirs.mapFor(p.a, 'S29'))) && eq(mine.mapFor(outsider, 'S29'), theirs.mapFor(outsider, 'S29')) && mine.mapFor(outsider, 'S29').error === 'forbidden' && mine.mapFor(p0, 'S1').error === 'not-found');
const reload = createSessionMaps({ file: join(tmp, 'session-maps.json') });
ok('session map: persisted and reloaded (atomic file)', reload.has('S29') && recordSha(reload.get('S29')) === recordSha(rA));
ok('session map: invalid records refused', !mine.record({ v: 1, session: '../x', players: [], treasures: [], stars: [] }) && !mine.record({ v: 1, session: 'S5', players: [{ a: 'bad' }], treasures: [], stars: [] }));
// ---------- leaders ----------
const seed = JSON.parse(readFileSync(new URL('../src/leaders-seed.json', import.meta.url), 'utf8'));
const mk = (d, name = 'leaders.json') => createClusterLeaders({ file: join(d, name), seed });
const d1 = mkdtempSync(join(tmpdir(), 'ld1-')), L1 = mk(d1);
L1.recordHunt(28, wB.h); L1.recordHunt(29, wA.h); L1.flush();
const j1 = JSON.parse(readFileSync(join(d1, 'leaders.json'), 'utf8'));
ok('leaders: file keeps the t2290 fields (v, rows, sids) + bySid deltas', j1.v === 1 && j1.rows && eq(j1.sids, ['S28', 'S29']) && Object.keys(j1.bySid).length === 2);
const d2 = mkdtempSync(join(tmpdir(), 'ld2-')), L2 = mk(d2); L2.recordHunt(28, wB.h); L2.flush();
const L2b = mk(d2);
const viaDeltas = L2b.applyDeltas({ S29: L1.state().bySid.S29 });
ok('leaders: adding a missed hunt from its delta == recording it', viaDeltas === 1 && L2b.sha() === L1.sha(), L1.sha().slice(0, 12));
const d3 = mkdtempSync(join(tmpdir(), 'ld3-')), L3 = mk(d3); L3.recordHunt(28, wB.h); L3.flush(); const old3 = L3.sha();
L3.adopt(L1.state(), 'test');
const bak = readdirSync(d3).filter(f => f.startsWith('leaders.json.bak-'));
ok('leaders: adopt() backs up the old file first, then takes the table', L3.sha() === L1.sha() && bak.length === 1 && bak[0].endsWith(old3.slice(0, 8)), bak[0]);
const L3r = mk(d3); const rf = L3r.restoreBackup();
ok('leaders: restoreBackup() brings the old table back', rf === bak[0] && L3r.sha() === old3);
const t2290 = (await import('/workspace/t2290-full-parity/work/src/leaders.mjs')).createClusterLeaders({ file: join(d1, 'leaders.json'), seed });
ok('leaders: the t2290/t2293 module reads the t2300 file (rollback-safe)', eq(t2290.top(50), L1.top(50)));
ok('leaders: canonical sha ignores wall-clock "at" and names', (() => { const s = L1.state(); for (const r of Object.values(s.rows)) { r.at = 1; r.name = 'x'; } return leadersSha(s) === L1.sha(); })());
// ---------- mesh sync: 7 in-memory nodes ----------
function mesh(ids) { const taps = new Map(ids.map(i => [i, new Map()])), q = [];
  const net = i => ({ tap: (t, f) => taps.get(i).set(t, f), send: (from, to, m) => q.push([from, to, structuredClone(m)]), broadcast: (from, m) => { for (const j of ids) if (j !== from) q.push([from, j, structuredClone(m)]); } });
  const pump = () => { let k = 0; while (q.length && k++ < 10000) { const [from, to, m] = q.shift(); const f = taps.get(to) && taps.get(to).get(m.t); if (f) f(from, m); } };
  return { net, pump, q }; }
function cluster(spec, { quorum, idle = () => true, settings } = {}) {
  const ids = spec.map((_, i) => i + 1), M = mesh(ids), nodes = [];
  spec.forEach((s, i) => { const d = mkdtempSync(join(tmpdir(), 'ls-')), L = mk(d), S = createSessionMaps({ file: join(d, 'session-maps.json') });
    for (const [sid, w] of s.hunts || []) { L.recordHunt(sid, w.h); } if (s.noDelta) for (const k of s.noDelta) delete L._bySid()[k]; L.flush();
    for (const r of s.maps || []) S.record(structuredClone(r));
    const sync = new LeadersSync({ id: ids[i], net: M.net(ids[i]), leaders: L, maps: S, idle, settings: settings ?? (quorum ? { quorum } : undefined) }).attach();
    nodes.push({ id: ids[i], d, L, S, sync }); });
  const round = () => { for (const x of nodes) x.sync.tick(); M.pump(); for (const x of nodes) x.sync.decide(); M.pump(); };
  return { nodes, round, M };
}
// S29 recorded by t2293 (no delta) on 4 healthy nodes; nodes 4/11/12 missed it: two with older files, one replacement with the seed only
const H = { hunts: [[28, wB], [29, wA]], noDelta: ['S28', 'S29'], maps: [] }, Lag = { hunts: [[28, wB]], noDelta: ['S28'] }, Fresh = {};
let K = cluster([H, H, Lag, H, Lag, Fresh, H]);
const good = K.nodes[0].L.sha();
K.round(); K.round();
ok('sync: 3 lagging nodes (2 missed S29, 1 replacement on the seed) adopt the majority table', K.nodes.every(x => x.L.sha() === good), K.nodes.map(x => x.L.sha().slice(0, 6)).join(' '));
ok('sync: backups only on the nodes that changed; healthy nodes untouched', K.nodes.map(x => readdirSync(x.d).filter(f => f.includes('.bak-')).length).join('') === '0010110');
ok('sync: /api/leaders top() equal on all 7 after sync', new Set(K.nodes.map(x => JSON.stringify(x.L.top(50).rows.map(r => [r.address, r.unloaded, r.collected, r.lost, r.sessions])))).size === 1);
K = cluster([H, H, Lag, Lag, Lag, Lag, Fresh]);
K.round(); K.round();
ok('sync: only 2 peers have S29 (< quorum 3): nobody adopts it', K.nodes.slice(2).every(x => !x.L.sids().includes('S29')) && K.nodes[0].L.sids().includes('S29'));
K = cluster([H, H, Lag, Lag, Lag, Lag, Fresh], { quorum: 2 });
K.round(); K.round();
ok('sync: quorum is a setting (leadersSync.quorum=2 -> the same case converges)', K.nodes.every(x => x.L.sids().includes('S29')));
K = cluster([H, Lag, Lag, Lag, Lag, Lag, Fresh], { settings: { from: 1 } });
K.round(); K.round(); K.round();
ok("sync: leadersSync.from=<healthy peer id> copies that one peer's table (manual copy, no quorum)", K.nodes.every(x => x.L.sha() === good), K.nodes.map(x => x.L.sha().slice(0, 6)).join(' '));
K = cluster([Lag, H, H, H, Lag, Lag, Lag], { settings: { from: 1 } });
K.round(); K.round();
ok('sync: from=<peer> never takes a smaller/non-superset table (node 1 itself keeps its own; others still use the quorum)', K.nodes.every(x => x.L.sha() === good));
const Hd = { hunts: [[28, wB], [29, wA]] }, Div = { hunts: [[28, wB], [30, wA]] };
K = cluster([Hd, Hd, Hd, Div, Hd, Hd, Hd]);
K.round(); K.round();
const dv = K.nodes[3].L;
ok('sync: diverged node (has S30 nobody else has) adds the missing S29 from its delta and keeps S30', dv.sids().includes('S29') && dv.sids().includes('S30') && K.nodes[0].L.sids().join() === 'S28,S29');
ok('sync: a sid only one node has does not spread', K.nodes.filter(x => x.L.sids().includes('S30')).length === 1);
K = cluster([Lag, Lag, Lag, Lag, Lag, Lag, Lag]);
const liar = K.nodes[0]; const fake = mk(mkdtempSync(join(tmpdir(), 'fk-'))); fake.recordHunt(28, wB.h); fake.recordHunt(77, wA.h);
K.M.net(1).broadcast(1, { t: '_ld', sha: fake.sha(), sids: fake.sids(), maps: {} }); K.M.pump(); for (const x of K.nodes) x.sync.decide(); K.M.pump();
ok('sync: one peer claiming a bigger table is ignored (below quorum)', K.nodes.slice(1).every(x => !x.L.sids().includes('S77')));
K = cluster([H, H, H, Lag, H, Lag, Lag]);
for (const x of K.nodes) x.sync.tick(); K.M.pump(); for (const x of K.nodes.slice(3)) x.sync.decide();
const forged = K.M.q.filter(m => m[2].t === '_ld?');
for (const [from, to] of forged) { const st = K.nodes[0].L.state(); st.rows[players[0]] = { ...(st.rows[players[0]] || { address: players[0] }), unloaded: 999999 }; K.nodes[from - 1].sync.onAnswer(to, { t: '_ld!', leaders: st }); }
K.M.q.length = 0;
ok('sync: an answer whose sha differs from the quorum sha is refused', forged.length === 3 && [3, 5, 6].every(i => !K.nodes[i].L.sids().includes('S29') && K.nodes[i].sync.stats.refused > 0), 'asks ' + forged.length);
let running = true; K = cluster([H, H, Lag, H, Lag, Fresh, H], { idle: () => !running });
K.round();
ok('sync: does nothing while a hunt is running', K.nodes[2].L.sids().length === 1 && K.M.q.length === 0);
running = false; K.round(); K.round();
ok('sync: resumes at idle', K.nodes.every(x => x.L.sha() === good));
// maps
const Hm = { hunts: [[29, wA]], maps: [rA] }, Nm = { hunts: [[29, wA]] };
K = cluster([Hm, Hm, Hm, Nm, Hm, Nm, Nm]);
K.round(); K.round(); K.round(); K.round();
ok('sync: session map S29 copied to the 3 nodes without it (same record sha)', K.nodes.every(x => x.S.has('S29') && recordSha(x.S.get('S29')) === recordSha(rA)));
K = cluster([Hm, Hm, Hm, Nm, Hm, Nm, Nm]);
for (const x of K.nodes) x.sync.tick(); K.M.pump(); for (const x of K.nodes) x.sync.decide();
const asks = K.M.q.filter(m => m[2].t === '_ld?' && m[2].want === 'map'); K.M.q.length = 0;
for (const [from, to] of asks) { const bad = structuredClone(rA); bad.players[0].unloaded += 100; K.nodes[from - 1].sync.onAnswer(to, { t: '_ld!', map: bad }); }
ok('sync: a tampered session map answer is refused', asks.length === 3 && K.nodes.filter(x => x.S.has('S29')).length === 4 && [3, 5, 6].every(i => K.nodes[i].sync.stats.refused > 0), 'asks ' + asks.length);
// settings: off / restore
const dOff = cluster([Lag], { settings: false }).nodes[0];
ok('sync: leadersSync=false -> no taps, no traffic', dOff.sync.mode === 'off');
{ const d = mkdtempSync(join(tmpdir(), 'rs-')), L = mk(d); L.recordHunt(28, wB.h); L.flush(); const s0 = L.sha(); L.adopt(L1.state(), 'x'); const L2r = mk(d);
  const S = new LeadersSync({ id: 1, net: mesh([1]).net(1), leaders: L2r, settings: 'restore' }).attach();
  ok("sync: leadersSync='restore' -> newest backup restored at boot, sync stays off", S.stats.restored && L2r.sha() === s0 && S.mode === 'restore', S.stats.restored); }
// ---------- mock JSON-RPC (shared by node and DO modules) ----------
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', A1 = players[0], A2 = players[1];
const nowMs = Date.parse('2026-12-01T09:00:00Z'), rdate = ms => Math.floor(ms / 1000) - 946684800;
const tag = (kind, low) => ((kind << 29) | low) >>> 0;
const H64 = i => createHash('sha256').update('tx' + i).digest('hex').toUpperCase();
const ptx = (i, o) => ({ tx: { TransactionType: 'Payment', hash: H64(i), ledger_index: 1000 + i, Amount: o.amt, ...o.tx }, meta: { TransactionResult: o.res || 'tesSUCCESS', delivered_amount: o.amt }, validated: true });
const TXS = [
  ptx(1, { amt: '11000000', tx: { Account: POOL, Destination: A1, DestinationTag: tag(4, 7), date: rdate(nowMs - 3600e3) } }),
  ptx(2, { amt: '959000000', tx: { Account: POOL, Destination: A2, DestinationTag: tag(4, 8), date: rdate(nowMs - 3 * 86400e3) } }),
  ptx(3, { amt: '10000000', tx: { Account: POOL, Destination: A1, DestinationTag: tag(3, 9), date: rdate(nowMs - 5 * 86400e3) } }),
  ptx(4, { amt: '10000000', tx: { Account: A1, Destination: POOL, DestinationTag: tag(1, 29), date: rdate(nowMs - 7200e3) } }),
  ptx(5, { amt: '5000000', tx: { Account: POOL, Destination: A2, DestinationTag: tag(4, 1), date: rdate(nowMs - 100e3) }, res: 'tecUNFUNDED' }),
  ptx(6, { amt: '3000000', tx: { Account: POOL, Destination: A2, date: rdate(nowMs - 40 * 86400e3), Memos: [{ Memo: { MemoType: Buffer.from('hunt').toString('hex'), MemoData: Buffer.from('payout|S9|x|3').toString('hex') } }] } }),
];
const mapNodes = world.nodes.map(n => n.address);
const LEDGERS = new Map(); for (let i = 27563940; i <= 27564010; i++) LEDGERS.set(i, { ledger_index: String(i), ledger_hash: createHash('sha256').update('L' + i).digest('hex').toUpperCase(), closed: true, close_time_iso: new Date(Date.parse('2026-12-01T08:00:00Z') + (i - 27563990) * 4000).toISOString().replace('.000', ''),
  transactions: i % 3 ? [{ ...ptx(100 + i, { amt: '1000000', tx: { Account: mapNodes[i % 50], Destination: mapNodes[(i * 7) % 50] } }).tx, metaData: {} }, { ...ptx(200 + i, { amt: '1', tx: { Account: mapNodes[1], Destination: 'rrrrrrrrrrrrrrrrrrrrrhoLvTp' } }).tx }, { TransactionType: 'OfferCreate', hash: H64(300 + i), Account: mapNodes[2] }] : [] });
let validated = 27564000, rpcCalls = 0;
const answer = (method, p) => { rpcCalls++;
  if (method === 'account_info') return { account_data: { Account: p.account, Balance: '730796185' }, ledger_index: validated, validated: true };
  if (method === 'account_tx') { const off = p.marker ? Number(p.marker) : 0, page = TXS.slice(off, off + 4); return { account: p.account, transactions: page, ...(off + 4 < TXS.length ? { marker: String(off + 4) } : {}) }; }
  if (method === 'ledger') { const i = p.ledger_index === 'validated' ? validated : Number(p.ledger_index); const l = LEDGERS.get(i); if (!l) return { status: 'error', error: 'lgrNotFound' };
    return { ledger: p.transactions ? l : { ...l, transactions: undefined }, ledger_index: i, validated: true }; }
  return { status: 'error', error: 'unknownCmd' }; };
const srv = createServer((q, s) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { const j = JSON.parse(b); s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ result: answer(j.method, (j.params || [])[0] || {}) })); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const RPCURL = 'http://127.0.0.1:' + srv.address().port;
const rpc = rpcClient(RPCURL);
// fair-play: node vs DO module on the same RPC
const { createFairPlayPublic } = await import(DO + '/xahau/fair-play-public.mjs');
const rulesNode = { ticketPriceXah: 10, lobbyMs: 90000, verifyMs: 20000, huntMs: 1500000, extractMs: 60000, jackpotShare: 0.2, jackpotMinPoolXah: 100, reserveXah: 10 };
const fpN = await createFairPlay({ rpc, pool: POOL, rules: () => rulesNode, now: () => nowMs })();
const fpDo = await createFairPlayPublic({ getPublicTickets: () => ({ network: 'mainnet', networkId: 21337, rpc: RPCURL, pool: POOL, price: 10 }), now: () => nowMs }).snapshot();
const strip = o => { const c = structuredClone(o); delete c.rules; return c; };
const stripBank108 = o => { const c = strip(o); if (c.bank) { c.bank.balanceXah = c.bank.accountXah ?? c.bank.balanceXah; delete c.bank.accountXah; delete c.bank.balanceSource; } return c; };   // t2560 bug4
ok('fair-play: node snapshot == DO module snapshot on the same ledger data (except rules; node bank.balanceXah is the game bank, raw account is accountXah)', eq(stripBank108(fpN), strip(fpDo)) && fpN.bank.accountXah === fpDo.bank.balanceXah && fpN.bank.balanceXah === null, `paid ${fpN.paid.allTimeXah} XAH, 24h ${fpN.paid.hours24Xah}, refunds30d ${fpN.refunds30d.count}, recent ${fpN.recentPayouts.length}`);
ok('fair-play: rules = what the cluster runs (lobby 90 s from settings, verify 20 s, hunt 25 min, extract 60 s, ticket 10 XAH)', fpN.rules.lobbyMs === 90000 && fpN.rules.verifyMs === 20000 && fpN.rules.huntMs === 1500000 && fpN.rules.ticketPriceXah === 10);
const doFp = JSON.parse(readFileSync('/workspace/t2300-post-s29/do-shapes/fair-play.json.txt', 'utf8').split('\nHTTP')[0]);
ok('fair-play: field tree = LIVE DO /api/fair-play (30.11) plus t2560 bank.accountXah/balanceSource', eq(keysDeep(fpN).filter(k => !/^bank\.(accountXah|balanceSource)$/.test(k)), keysDeep(doFp)) && keysDeep(fpN).includes('bank.accountXah') && keysDeep(fpN).includes('bank.balanceSource'), keysDeep(fpN).length + ' keys');
// ledger
const lh = createLedgerHash({ rpc });
const lv = await lh('validated'), l1 = await lh(27563995), lbad = ledgerIndexOf('abc'), lmiss = await lh(5);
const doL = JSON.parse(readFileSync('/workspace/t2300-post-s29/do-shapes/shapes.txt', 'utf8').split('== /api/ledger\n')[1].split('\n')[0]);
ok('ledger: {index, hash, closeTime} like DO; bad index -> null (400), unknown -> null (502)', lv.index === validated && eq(Object.keys(lv), Object.keys(doL)) && l1.hash === LEDGERS.get(27563995).ledger_hash && lbad === null && lmiss === null, JSON.stringify(lv));
ok('ledger: close time in ms for session maps', (await closeMsOf(lh, 27563995)) === Date.parse('2026-12-01T08:00:20Z'));
// tx-feed: node vs DO ledger-feed on the same RPC + the same starmap nodes
process.env.XAHAU_LEDGER_RPC = RPCURL;
const { startLedgerFeed } = await import(DO + '/ledger-feed.mjs');
const doFeed = startLedgerFeed({ starmap: async () => ({ nodes: world.nodes }) });
const nf = createTxFeed({ rpc, addrs: () => new Set(mapNodes), pollMs: 2500 }); nf.touch();
await sleep(3000); validated = 27564008;
for (let t = 0; t < 60 && !(doFeed.status().lastIndex === validated && nf.status().lastIndex === validated); t++) { await sleep(1000); nf.touch(); }
const norm = a => a.map(t => ({ ...t, ts: 0 }));
const nTx = nf.since(0), dTx = doFeed.since(0);
ok('tx-feed: node comets == DO ledger-feed comets (same ledgers, same map; ts excluded)', nTx.length > 0 && eq(norm(nTx), norm(dTx)), `${nTx.length} comets, node status ${JSON.stringify({ v: nf.status().validated, last: nf.status().lastIndex })} DO ${JSON.stringify({ v: doFeed.status().validated, last: doFeed.status().lastIndex })}`);
ok('tx-feed: status has validated + lastIndex (bank pulse / since cursor used by main.js)', nf.status().validated === doFeed.status().validated && nf.status().lastIndex === doFeed.status().lastIndex);
const doTxItem = JSON.parse(readFileSync('/workspace/t2300-post-s29/do-shapes/shapes.txt', 'utf8').split('== /api/tx-feed?since=0\n')[1].split('\n')[0].replace(/,\{"hash[^]*$/, ']}').replace(/^(.*?"txs":\[)/, '$1') + '').txs[0];
ok('tx-feed: comet item has the LIVE DO field set', eq(Object.keys(nTx[0]).sort(), Object.keys(doTxItem).sort()), Object.keys(doTxItem).join(','));
doFeed.stop();
let lz = 0; const lrpc = (m, p) => { lz++; return rpc(m, p); };
const lazy = createTxFeed({ rpc: lrpc, addrs: () => new Set(mapNodes), pollMs: 100, idleMs: 300 }); const c0 = lz; await sleep(600);
ok('tx-feed: no RPC while nobody polls (lazy)', lz === c0 && c0 === 0 && lazy.status().running === false);
lazy.touch(); await sleep(250); const c1 = lz; await sleep(900); const c2 = lz; await sleep(400);
ok('tx-feed: polls while touched, stops after idleMs', c1 > 0 && lazy.status().running === false && lz === c2, `${c1}/${c2 - c1}/${lz - c2}`);
nf.stop(); lazy.stop();
// ---------- parity API (status codes / bodies) ----------
const isDockSet = new Set(world.nodes.filter(x => C.isRaven(world, x.address)).map(x => x.address));
const LS = mk(mkdtempSync(join(tmpdir(), 'api-'))); LS.recordHunt(29, wA.h);
const api = createParityApi({ who: async q => q.headers.authorization === 'Bearer good.' + p0 ? { address: p0 } : null, maps: mine, fairPlay: createFairPlay({ rpc, pool: POOL, rules: () => rulesNode, now: () => nowMs }), txFeed: createTxFeed({ rpc, addrs: () => new Set(mapNodes) }), ledgerHash: lh, ledgerIndexOf,
  ravenCheck: createRavenCheck({ isDock: a => isDockSet.has(a) }), leaders: LS, dockWatch: { status: () => ({ ok: true }) } });
const call = async (url, { method = 'GET', auth } = {}) => { const res = { code: 0, body: '', headers: {} }; const s = { headersSent: false, setHeader: (k, v) => res.headers[k] = v, writeHead: c => { res.code = c; s.headersSent = true; }, end: b => { res.body = b ? JSON.parse(b) : null; } };
  const handled = await api.handle({ url, method, headers: auth ? { authorization: auth } : {} }, s); return { handled, ...res }; };
const AUTHOK = 'Bearer good.' + p0;
let r = await call('/api/raven-sessions?address=' + p0 + '&sid=x');
ok('raven-sessions: no token -> 401 auth-required (DO body)', r.code === 401 && eq(r.body, { error: 'auth-required' }));
r = await call('/api/raven-sessions?address=' + players[2], { auth: AUTHOK });
ok('raven-sessions: token of another wallet -> 401', r.code === 401);
r = await call('/api/raven-sessions?address=bad', { auth: AUTHOK });
ok('raven-sessions: bad address -> 400 bad-address', r.code === 400 && r.body.error === 'bad-address');
r = await call('/api/raven-sessions?address=' + p0, { method: 'POST', auth: AUTHOK });
ok('raven-sessions: POST -> 405', r.code === 405);
r = await call('/api/raven-sessions?address=' + p0, { auth: AUTHOK });
ok('raven-sessions: 200 {ok, sessions:[...]} == DO listFor', r.code === 200 && r.body.ok === true && eq(r.body.sessions, theirs.listFor(p0)), JSON.stringify(r.body.sessions[0]));
r = await call('/api/raven-session-map?address=' + p0 + '&session=S29', { auth: AUTHOK });
ok('raven-session-map: 200 view == DO mapFor', r.code === 200 && eq(r.body, theirs.mapFor(p0, 'S29')), `treasures ${r.body.treasures.length} stars ${r.body.stars.length}`);
r = await call('/api/raven-session-map?address=' + p0 + '&session=S3', { auth: AUTHOK });
ok('raven-session-map: unknown session -> 404 not-found', r.code === 404 && eq(r.body, { ok: false, error: 'not-found' }));
r = await call('/api/raven-session-map?address=' + p0, { auth: AUTHOK });
ok('raven-session-map: no session -> 400 bad-session', r.code === 400 && r.body.error === 'bad-session');
r = await call('/api/fair-play');
ok('fair-play: 200 + nosniff; POST 405', r.code === 200 && r.body.ok === true && r.headers['x-content-type-options'] === 'nosniff' && (await call('/api/fair-play', { method: 'POST' })).code === 405);
r = await call('/api/ledger?index=abc'); const r2 = await call('/api/ledger?index=5'), r3 = await call('/api/ledger');
ok('ledger: 400 bad-index / 502 no ledger / 200', r.code === 400 && eq(r.body, { error: 'bad-index' }) && r2.code === 502 && eq(r2.body, { error: 'no ledger' }) && r3.code === 200 && r3.body.index === validated);
r = await call('/api/tx-feed?since=0');
ok('tx-feed: 200 {ok, since, txs, status}', r.code === 200 && eq(Object.keys(r.body), ['ok', 'since', 'txs', 'status']));
const dock = [...isDockSet][0];
r = await call('/api/raven-check?address=' + dock); const rl = await call('/api/raven-check?address=rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto'), rb = await call('/api/raven-check?address=bad');
ok('raven-check: dock on the cluster map -> hasRaven true; non-dock false; bad -> 400 (DO bodies)', r.code === 200 && eq(r.body, { address: dock, hasRaven: true }) && rl.body.hasRaven === false && rb.code === 400 && eq(rb.body, { address: 'bad', error: 'bad-address' }));
r = await call('/api/leaders-state');
ok('leaders-state: public sha + sids (no wall-clock data)', r.code === 200 && r.body.sha === LS.sha() && eq(r.body.sids, ['S29']));
r = await call('/api/player-profile?address=' + p0);
ok('other paths fall through to player-api/public-api', r.handled === false);
// ---------- dock watch ----------
const upstream = { nodes: [...world.nodes.filter(x => isDockSet.has(x.address)).map(x => ({ address: x.address, type: 'raven' })), { address: 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto', type: 'raven' }, { address: 'rrrrrrrrrrrrrrrrrrrrBZbvji', type: 'raven' }] };
const dw = createDockWatch({ mapDocks: () => new Set([...isDockSet].filter(a => world.byAddr[a].type === 'raven')), fetchImpl: async () => ({ ok: true, json: async () => upstream }) });
const dst = await dw.pollOnce();
ok('dock watch: lists upstream ravens that are not docks on the cluster map; never touches the map', dst.ok && dst.notOnMap.length === 2 && dst.notOnMap.includes('rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto'), JSON.stringify({ mapDocks: dst.mapDocks, up: dst.upstreamRavens, notOnMap: dst.notOnMap.length }));
const dw2 = createDockWatch({ mapDocks: () => new Set(), fetchImpl: async () => { throw new Error('down'); } }); const e2 = await dw2.pollOnce();
ok('dock watch: upstream down -> error recorded, no throw', e2.ok === false && e2.fails === 1);

// ---------- t2300b: migrated DO session maps (src/session-maps-seed.json = DO data/session-maps.json, read-only copy 30.11) ----------
{
  const SEEDF = new URL('../src/session-maps-seed.json', import.meta.url), seedRaw = readFileSync(SEEDF), seedJ = JSON.parse(seedRaw);
  const seedSha = createHash('sha256').update(seedRaw).digest('hex');
  ok('migration: seed file is the DO file 8b969157 with 8 maps', seedSha.startsWith('8b969157') && Object.keys(seedJ.maps).length === 8, seedSha.slice(0, 12));
  const TXT = seedRaw.toString('utf8');
  ok('migration: seed holds no secrets (no family seeds/keys/tokens/xumm)', !/\bs[1-9A-HJ-NP-Za-km-z]{28,}\b|sEd[1-9A-HJ-NP-Za-km-z]{20,}|BEGIN |Bearer |secret|token|xumm|privateKey|password|\.env/i.test(TXT));
  const allowed = new Set(['v', 'session', 'seed', 'ledger', 'mapId', 'worldSig', 'L', 'startedAt', 'huntAt', 'endedAt', 'endReason', 'players', 'docks', 'treasures', 'stars']);
  ok('migration: only session-map fields (no money/profile/payout data)', Object.values(seedJ.maps).every(r => Object.keys(r).every(k => allowed.has(k)) && r.players.every(p => Object.keys(p).every(k => ['a', 'n', 'dock', 'collected', 'unloaded', 'lost'].includes(k)))));
  const NOW = Date.parse('2026-12-01T07:00:00Z'), dS = mkdtempSync(join(tmpdir(), 'mig-'));
  writeFileSync(join(dS, 'do.json'), seedRaw);
  const nodeA = createSessionMaps({ file: join(dS, 'a.json'), seed: structuredClone(seedJ), now: () => NOW });
  const nodeB = createSessionMaps({ file: join(dS, 'b.json'), seed: structuredClone(seedJ), now: () => NOW + 5000 });
  const doM = doMaps({ file: join(dS, 'do.json'), now: () => NOW });
  ok('migration: every node loads all 8 maps from the seed', nodeA.size() === 8 && Object.keys(seedJ.maps).every(k => nodeA.has(k)));
  ok('migration: same seed -> same map summary (record shas) on every node', eq(nodeA.summary(), nodeB.summary()) && Object.keys(nodeA.summary()).length === 8);
  const addrs = [...new Set(Object.values(seedJ.maps).flatMap(r => r.players.map(p => p.a)))];
  const stranger = 'rHb9CJAWyB4rj91VRWn96DbukG4bwdtyTh';
  ok('migration: /api/raven-sessions rows == DO listFor for every seeded wallet', addrs.length > 0 && addrs.every(a => eq(nodeA.listFor(a), doM.listFor(a))), addrs.map(a => a.slice(0, 7) + ':' + nodeA.listFor(a).length).join(' '));
  ok('migration: /api/raven-session-map views == DO mapFor for every seeded session (owner, outsider 403)', Object.values(seedJ.maps).every(r => r.players.every(p => eq(nodeA.mapFor(p.a, r.session), doM.mapFor(p.a, r.session))) && eq(nodeA.mapFor(stranger, r.session), doM.mapFor(stranger, r.session)) && nodeA.mapFor(stranger, r.session).error === 'forbidden'));
  nodeA.record(structuredClone(rA));
  const nodeA2 = createSessionMaps({ file: join(dS, 'a.json'), seed: structuredClone(seedJ), now: () => NOW });
  ok('migration: cluster maps (S29) and seeded DO maps live side by side and survive reload', nodeA2.size() === 9 && nodeA2.has('S29') && recordSha(nodeA2.get('S29')) === recordSha(rA));
  const own = Object.values(seedJ.maps)[0].players[0].a, k0 = Object.keys(seedJ.maps)[0];
  const apiM = createParityApi({ who: async q => q.headers.authorization === 'Bearer mig.' + own ? { address: own } : null, maps: nodeA, fairPlay: { snapshot: async () => ({}) }, txFeed: { since: () => [] }, ledgerHash: lh, ledgerIndexOf, ravenCheck: createRavenCheck({ isDock: () => false }), leaders: LS, dockWatch: { status: () => ({}) } });
  const callM = async url => { const res = { code: 0, body: null }; const s = { headersSent: false, setHeader: () => {}, writeHead: c => { res.code = c; s.headersSent = true; }, end: b => { res.body = b ? JSON.parse(b) : null; } };
    await apiM.handle({ url, method: 'GET', headers: { authorization: 'Bearer mig.' + own } }, s); return res; };
  let q = await callM('/api/raven-sessions?address=' + own);
  ok('migration API: raven-sessions lists the DO sessions == DO listFor', q.code === 200 && eq(q.body.sessions, doM.listFor(own)), q.body.sessions.length + ' rows');
  q = await callM('/api/raven-session-map?address=' + own + '&session=' + encodeURIComponent(k0));
  ok('migration API: raven-session-map ' + k0 + ' (key with #, URL-encoded) == DO mapFor', q.code === 200 && eq(q.body, doM.mapFor(own, k0)), `treasures ${q.body.treasures && q.body.treasures.length} stars ${q.body.stars && q.body.stars.length}`);
  const late = createSessionMaps({ seed: structuredClone(seedJ), now: () => Date.parse('2027-03-01T00:00:00Z') }); late.prune();
  ok('migration: 90-day retention like DO (pruned by 01.03.2027)', late.size() === 0);
  ok('migration: hunt state hash untouched by the seed', wA.h.stateHash() === hBefore);
  // a node whose file lost some DO maps (or a node without the seed) gets them from >= 3 peers over the mesh, sha-checked
  const recs = Object.values(seedJ.maps).map(r => structuredClone(r));
  const Kd = cluster([{ maps: recs }, { maps: recs }, { maps: recs }, { maps: recs }, {}, { maps: recs.slice(0, 4) }, { maps: recs }]);
  for (let i = 0; i < 4; i++) Kd.round();
  ok('migration sync: rnd:<hex>#n keys are accepted by the mesh repair (missing DO maps fetched, sha-checked)', Kd.nodes.every(x => eq(x.S.summary(), Kd.nodes[0].S.summary())) && Kd.nodes[4].S.size() === 8, 'node5 ' + Kd.nodes[4].S.size() + ' node6 ' + Kd.nodes[5].S.size());
}
srv.close();
writeFileSync(new URL('./results-t2300.json', import.meta.url), JSON.stringify({ fail, results }, null, 1));
console.log(`\nt2300: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
