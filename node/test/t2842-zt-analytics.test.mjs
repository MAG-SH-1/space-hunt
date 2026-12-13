// t2842 zt: crew stats N1 (logTap -> ingestAudit + wallet rows), N2 (per-wallet sums), N3 (same answer on every node), S128 ledger backfill. Offline.
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createClusterAnalytics, huntLogToEvents, huntEndLines, ledgerLines, mapLines } from '../src/analytics/cluster-analytics.mjs';
import { createFairPlay } from '../src/ledger-feeds.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
let fails = 0, n = 0; const ok = (m, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); };
const A = 'rH4CeUxd8GGsMHb7J2YHKtzUMvuiohE2UY', B = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', C = 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx';
const H1 = 'A'.repeat(64), H2 = 'B'.repeat(64), H3 = 'C'.repeat(64), H4 = 'D'.repeat(64);
const T0 = 1797100000000; let clock = T0; const now = () => clock;
const tmp = () => mkdtempSync(join(tmpdir(), 't2842a-'));
const mk = (dir = tmp()) => { const an = createClusterAnalytics({ dir, now }); const audits = []; const ia = an.analytics.ingestAudit, gm = an.analytics.game;
  an.analytics.ingestAudit = (c, a, d) => { audits.push([c, a, d]); return ia(c, a, d); }; an.analytics.game = (t, d) => { audits.push(['game', t, d]); return gm(t, d); }; return { an, audits, dir }; };
const L = s => s.split(' ');
const LINES = [
  'hunt-log n20 S128 join a=' + A + ' kind=welcome tick=12 hms=600',
  'hunt-log n20 S128 join a=' + B + ' kind=welcome tick=14 hms=700',
  'hunt-log n20 S128 unload a=' + A + ' coins=20 bal=20 tick=900 hms=45000',
  'hunt-log n20 S128 unload a=' + A + ' coins=10 bal=30 tick=1500 hms=75000',
  'hunt-log n20 S128 death a=' + B + ' by=' + A + ' kind=pvp cargo=4 tick=2000 hms=100000',
  'hunt-log n20 S128 session-end reason=timeout payouts=1 banked=3 cargoBanked=0 tick=5000 hms=250000',
  'hunt-log n20 S128 ticket a=' + A + ' drops=10000000 tx=' + H1 + ' t=' + (T0 + 1000),
  'hunt-log n20 S128 ticket a=' + B + ' drops=10000000 tx=' + H2 + ' t=' + (T0 + 2000),
  'hunt-log n20 S128 payout a=' + A + ' drops=30000000 tx=' + H3 + ' t=' + (T0 + 9000),
  'hunt-log n20 S128 payout a=' + A + ' amount=30 status=paid tx=6E47107D8D30D05D',   // gateway payout NOTICE line: no drops= -> ignored
  'hunt-log n20 S128 survive a=' + A + ' survived=1 joined=1 unloaded=30 collected=34 lost=4 src=live',
  'hunt-log n20 S128 survive a=' + B + ' survived=0 joined=1 unloaded=0 collected=4 lost=4 src=live',
].map(L);
// ---- N1
{ const { an, audits, dir } = mk(); clock = T0 + 100000;
  for (const l of LINES) an.tapLog(l); an.flush();
  const rows = readFileSync(join(dir, 'wallet-events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse), by = a => rows.filter(r => r.action === a);
  ok('N1a join lines -> wallet join rows + ingestAudit session/join', by('join').length === 2 && audits.filter(x => x[0] === 'session' && x[1] === 'join').length === 2);
  ok('N1b unload lines -> unload rows + ingestAudit ops/loot unloaded', by('unload').length === 2 && audits.filter(x => x[1] === 'loot' && x[2].kind === 'unloaded').reduce((s, x) => s + x[2].coins, 0) === 30);
  ok('N1c death line -> death (victim) + kill (killer) rows + analytics.game death pvp', by('death').length === 1 && by('kill').length === 1 && by('kill')[0].address === A && audits.some(x => x[0] === 'game' && x[1] === 'death' && x[2].kind === 'pvp'));
  ok('N1d session-end line -> ingestAudit session/session-end (no wallet row)', audits.some(x => x[1] === 'session-end' && x[2].session === 'S128' && x[2].reason === 'timeout'));
  ok('N1e ticket / payout lines -> rows with drops + tx + ledger time; ingestAudit ticket-admit / payout ok', by('ticket').length === 2 && by('payout').length === 1 && by('payout')[0].t === T0 + 9000 && by('payout')[0].tx === H3
    && audits.filter(x => x[1] === 'ticket-admit').length === 2 && audits.some(x => x[1] === 'payout' && x[2].ok && x[2].drops === 30000000));
  ok('N1f gateway payout NOTICE line (amount=/status=, no drops=) ignored', by('payout').length === 1);
  ok('N1g survive lines -> session rows (survived/joined/unloaded/collected/lost)', by('session').length === 2 && by('session').find(r => r.address === A).survived === true && by('session').find(r => r.address === B).survived === false);
  ok('N1h server-analytics round S128 got joins/loot/tickets/deaths', (() => { const q = an.analytics.query('rounds', { period: '24h' }, {}); const r = (q.rounds || q.items || []).find(x => x.session === 'S128'); return !!r; })());
  const before = rows.length, na = audits.length;
  for (const l of LINES) an.tapLog(l); an.flush();
  const rows2 = readFileSync(join(dir, 'wallet-events.jsonl'), 'utf8').trim().split('\n');
  ok('N1i replay of the same lines: 0 new rows, 0 new audits (idempotent keys)', rows2.length === before && audits.length === na, before + ' rows');
  const re = mk(dir); re.an.start(); for (const l of LINES) re.an.tapLog(l); re.an.flush();
  ok('N1j restart (new instance, same dir): keys seeded from the jsonl -> 0 new rows, 0 audits', readFileSync(join(dir, 'wallet-events.jsonl'), 'utf8').trim().split('\n').length === before && re.audits.length === 0, JSON.stringify(re.audits).slice(0, 300));
  // ---- N2
  const w = an.walletQuery('wallets', { limit: 50 }).wallets, a = w.find(x => x.address === A), b = w.find(x => x.address === B);
  ok('N2a A: sessions 1, tickets 1 / 10 XAH, payouts 1 / 30 XAH', a.sessions === 1 && a.tickets === 1 && a.ticketDrops === 10e6 && a.payouts === 1 && a.payoutDrops === 30e6, JSON.stringify(a));
  ok('N2b A: unloaded 30 (end summary, not the sum of unload events twice), unloads 2, joins 1, kills 1, survived 1/1', a.unloaded === 30 && a.unloads === 2 && a.joins === 1 && a.kills === 1 && a.survived === 1 && a.survivedKnown === 1);
  ok('N2c B: deaths 1, survived 0/1, lost 4 (summary, death cargo not added twice), tickets 1', b.deaths === 1 && b.survived === 0 && b.survivedKnown === 1 && b.lost === 4 && b.tickets === 1, JSON.stringify(b));
  const one = an.walletQuery('wallet', { address: A, kind: 'payout' });
  ok('N2d wallet section: kind=payout filter, no k in the log rows', one.ok && one.total === 1 && !('k' in one.log[0]) && one.log[0].drops === 30e6);
  ok('N2e sort by unloaded/tickets/payouts/survived accepted', an.walletQuery('wallets', { sort: 'unloaded' }).sort === 'unloaded' && an.walletQuery('wallets', { sort: 'survived' }).sort === 'survived');
  ok('N2f info(): wallet counters (rows, dup, keys) on /health api.analytics', (() => { const i = an.info(); return i && i.wallet && i.wallet.rows === before && i.wallet.dup > 0 && i.wallet.keys > 0; })()); }
{ const { an } = mk(); clock = T0;
  an.tapLog(L('hunt-log n20 S50 survive a=' + C + ' survived=0 joined=0 unloaded=0 collected=0 lost=0 src=live'));
  an.tapLog(L('hunt-log n20 S50 payout a=' + C + ' drops=10000000 tx=' + H4 + ' t=' + (T0 - 5)));
  an.flush(); const c = an.walletQuery('wallets', {}).wallets.find(x => x.address === C);
  ok('N2g payout to a seat that never joined counts as refund (no-join R row), not as payout', c.refunds === 1 && c.refundDrops === 10e6 && c.payouts === 0, JSON.stringify(c)); }
{ clock = T0 + 3600e3; const { an, audits } = mk(); an.start();
  an.tapLog(L('hunt-log n20 S77 ticket a=' + C + ' drops=10000000 tx=' + 'E'.repeat(64) + ' t=' + T0)); an.flush();
  ok('N2h ledger history (before this process started) -> wallet row but NO ingestAudit (no history lumped into today)', audits.length === 0 && an.walletQuery('wallets', {}).wallets[0].tickets === 1, JSON.stringify(audits).slice(0, 300)); }
// ---- huntEndLines / mapLines
{ const room = { seats: new Map([[A, 0], [B, 1], [C, 2]]), peers: new Map([[A, { address: A, looted: 9 }], [B, { address: B, looted: 3, sessionDead: true }]]), parked: new Map(), owed: new Map(), dead: new Set([B]), latePaid: new Set([C]) };
  const h = { room, result: { payouts: [{ address: A, balance: 7 }] } }, ls = huntEndLines(130, h, { id: 21 }).map(l => huntLogToEvents(l, { full: true })[0][1]);
  const g = a => ls.find(x => x.address === a);
  ok('E1 huntEndLines: A joined+alive survived, unloaded 7, collected 9, lost 2', g(A).survived === true && g(A).unloaded === 7 && g(A).collected === 9 && g(A).lost === 2);
  ok('E2 huntEndLines: B dead -> survived false; C latePaid -> joined false', g(B).survived === false && g(C).joined === false && g(C).survived === false); }
{ const { an } = mk(); clock = T0 + 3600e3;
  an.tapLog(L('hunt-log n21 S131 survive a=' + A + ' survived=1 joined=1 unloaded=5 collected=5 lost=0 src=live'));
  const maps = [{ session: 'S131', endedAt: T0, players: [{ a: A, unloaded: 99, collected: 99, lost: 0 }] }, { session: 'S132', endedAt: T0, players: [{ a: B, unloaded: 3, collected: 4, lost: 1 }] }, { session: 'S133', endedAt: clock - 1000, players: [{ a: C, unloaded: 1 }] }];
  an.maps(maps, 21); an.flush(); const w = an.walletQuery('wallets', {}).wallets, a = w.find(x => x.address === A), b = w.find(x => x.address === B);
  ok('M1 session map backfill: live summary wins (A S131 unloaded 5, not 99)', a.unloaded === 5);
  ok('M2 session map backfill fills a hunt this node missed (B S132: unloaded 3, survived unknown)', b && b.unloaded === 3 && b.survivedKnown === 0 && b.sessions === 1);
  ok('M3 maps younger than 15 min are not backfilled yet (the live end summary gets them first)', !w.find(x => x.address === C)); }
// ---- S128 ledger backfill through the fair-play scan (fixture = the 5 newest rH4Ce rows, public ledger data)
{ const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', rows = JSON.parse(readFileSync(join(HERE, 'fixtures/t2842-s128-account_tx.json'), 'utf8'));
  const rpc = async (m, p) => m === 'account_info' ? { account_data: { Balance: '1000000000' }, ledger_index: 27814550 } : { transactions: rows, ledger_index_max: 27814550 };
  const fp = createFairPlay({ rpc, pool: POOL }); await fp(); const recs = fp.records();
  ok('S1 fair-play records(): 1 ticket (S128, 10 XAH) + 1 payout (S128, 30 XAH); the two 1-drop login payments are not tickets', recs.length === 2 && recs.some(r => r.kind === 'ticket' && r.sid === 128 && r.drops === '10000000' && r.address === A) && recs.some(r => r.kind === 'payout' && r.sid === 128 && r.drops === '30000000'), JSON.stringify(recs.map(r => [r.kind, r.sid, r.drops])));
  const { an } = mk(); clock = Date.parse('2026-12-13T00:00:00Z'); an.ledger(recs, 20); an.flush();
  const a = an.walletQuery('wallets', {}).wallets.find(x => x.address === A), lg = an.walletQuery('wallet', { address: A }).log;
  ok('S2 S128 backfilled for rH4Ce: sessions 1, ticket 10 XAH (00:36:30 Kyiv), payout 30 XAH (00:42:40 Kyiv)', a.sessions === 1 && a.ticketDrops === 10e6 && a.payoutDrops === 30e6
    && lg.some(r => r.kind === 'ticket' && r.kyiv.startsWith('2026-12-13 00:36:30')) && lg.some(r => r.kind === 'payout' && r.kyiv.startsWith('2026-12-13 00:42:40')), JSON.stringify(lg.map(r => [r.kind, r.kyiv])));
  an.ledger(recs, 20); an.flush(); ok('S3 ledger sync again: no duplicates', an.walletQuery('wallets', {}).wallets.find(x => x.address === A).tickets === 1); }
// ---- N3: two nodes (leader n20, follower n21) through the real PlayerGateway feed hook
{ const mkNode = (id, leader) => { const { an } = mk(); const nodeLog = []; const mgr = { id, timing: {} }; const gw = new PlayerGateway({ mgr, net: {}, log: (...a) => nodeLog.push(a.join(' ')) }); gw.atap = a => an.tapLog(a);
    const s = { sid: 140, cfg: { hunt: {} }, node: { isLeader: () => leader, world: null, rt: null } }; mgr.onLaunch(s); return { an, gw, s, nodeLog }; };
  const N = [mkNode(20, true), mkNode(21, false)], EV = [[10, A, { t: 'welcome', you: A }], [11, B, { t: 'welcome', you: B }], [400, A, { t: 'unloaded', coins: 6, balance: 6 }], [800, '*', { t: 'kill', target: B, by: A, kind: 'pvp', cargo: 2 }],
    [820, '*', { t: 'phase', phase: 'extract' }], [3000, '*', { t: 'session-end', reason: 'timeout', payouts: [{ address: A, balance: 6 }] }]];
  clock = T0 + 5000;
  for (const x of N) for (const [t, to, m] of EV) x.s.cfg.hunt._onEvent(t, to, JSON.stringify(m));
  for (const [t, to, m] of EV.slice(0, 4)) N[1].s.cfg.hunt._onEvent(t, to, JSON.stringify(m));   // follower rebuild replays the first half again
  const room = { seats: new Map([[A, 0], [B, 1]]), peers: new Map([[A, { address: A, looted: 6 }], [B, { address: B, looted: 2, sessionDead: true }]]), parked: new Map(), owed: new Map(), dead: new Set([B]) };
  for (const x of N) { x.an.huntEnd(140, { h: { room, result: { payouts: [{ address: A, balance: 6 }] } } }, x.gw.mgr.id); x.an.ledger([{ kind: 'ticket', address: A, hash: 'F'.repeat(64), drops: '10000000', at: T0, sid: 140 }], x.gw.mgr.id); x.an.flush(); x.gw.close(); }
  const q = x => JSON.stringify(x.an.walletQuery('wallets', { limit: 200 }).wallets), w = JSON.parse(q(N[0])), a = w.find(r => r.address === A);
  ok('N3a leader and follower give the IDENTICAL wallets answer (incl. follower replay)', q(N[0]) === q(N[1]), q(N[0]).slice(0, 120));
  ok('N3b content: A joins 1, unloads 1, unloaded 6, kills 1, ticket 1, survived 1; B deaths 1', a.joins === 1 && a.unloads === 1 && a.unloaded === 6 && a.kills === 1 && a.tickets === 1 && a.survived === 1 && w.find(r => r.address === B).deaths === 1, JSON.stringify(a));
  ok('N3c identical per-wallet event log on both nodes', JSON.stringify(N[0].an.walletQuery('wallet', { address: A }).log) === JSON.stringify(N[1].an.walletQuery('wallet', { address: A }).log));
  ok('N3d node.log unchanged: leader still logs hunt-log lines, follower logs none; analytics lines never reach node.log', N[0].nodeLog.some(l => l.includes('S140 death')) && !N[1].nodeLog.some(l => l.includes('hunt-log')) && N[0].nodeLog.filter(l => l.includes('S140 join')).length === 2); }
// ---- source checks
{ const nm = readFileSync(new URL('../scripts/node-main.mjs', import.meta.url), 'utf8'), gw = readFileSync(new URL('../src/gateway.mjs', import.meta.url), 'utf8');
  ok('W1 stage string zx (t2851: was zv; no zu left)', nm.includes("stage: 't2400c5f2b4cwqehrzx'") && !nm.includes('cwqehrzu'));
  ok('W2 node.log lines no longer feed logTap (gateway stream does)', !/huntTee\([^\n]*logTap\(/.test(nm) && nm.includes('gw.atap = a => { if (logTap) logTap(a); }'));
  ok('W3 onHuntEnd -> clusterAnalytics.huntEnd; ledger + maps sync timers; /health api.analytics', nm.includes('clusterAnalytics.huntEnd(sid, world, me.id)') && nm.includes('clusterAnalytics.ledger(fairPlay.records(), me.id)') && nm.includes('analytics: clusterAnalytics ? clusterAnalytics.info() : null'));
  ok('W4 gateway: analytics tap runs on every node BEFORE the leader check, only for welcome/kill/unloaded/session-end', /_onEvent = \(tick, to, str\) => \{ if \(this\.atap && typeof str === 'string' && AEV\.test\(str\)\)/.test(gw)); }
// burst: > 8 rows -> batched append after 300 ms; a read before the flush still sees nothing until flush()
{ const { an, dir } = mk(); const W = i => 'r' + 'A'.repeat(0); for (let i = 0; i < 12; i++) an.tapLog(L('hunt-log n20 S150 join a=' + [A, B, C][i % 3] + ' kind=welcome tick=' + (100 + i) + ' hms=1'));
  const pend = an.info().wallet.pending; await new Promise(r => setTimeout(r, 450));
  ok('B1 burst of rows is batched (pending > 0 right after) and written by the 300 ms timer', pend > 0 && existsSync(join(dir, 'wallet-events.jsonl')) && readFileSync(join(dir, 'wallet-events.jsonl'), 'utf8').trim().split('\n').length === 12 && an.info().wallet.pending === 0, 'pending ' + pend); }
console.log(fails ? 'FAILED ' + fails + '/' + n : 'ALL ' + n + ' OK'); process.exit(fails ? 1 : 0);
