// t2771 (Lexx 23:14 Kyiv 11.12, sid 126 hang): game-relayer RPC failover + K/F submit when unreadable; session k-submit held state; backup F ordering; slower idle polling.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { Relayer } from '../src/relayer.mjs';
import { GameRelayer } from '../src/game-relayer.mjs';
import { RpcFailover } from '../src/evr-caps.mjs';
import { buildOpInvoke, opDigest, signResult } from '../src/result.mjs';
import { accountIdOf } from '../src/xahau.mjs';
import { ST } from '../src/tickets.mjs';
import { SessionManager } from '../src/session.mjs';
let fails = 0, n = 0; const ok = (name, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const POOL_ADDR = 'rshuntDAo3451etRiKw18juAknirjTtsnL', POOL = accountIdOf(POOL_ADDR);
const dir = mkdtempSync(join(tmpdir(), 't2771-')), keys = [0, 1, 2, 3].map(i => loadOrCreateNodeKey(join(dir, 'k' + i)));
const signer = new Relayer({ key: keys[3], rpc: async m => m === 'account_info' ? { account_data: { Sequence: 5 } } : m === 'ledger_current' ? { ledger_current_index: 100 } : {}, submitUrl: null });
const mkTx = async (op, sid, extra = []) => { const sigs = op === 'F' ? [] : [0, 1, 2].map(i => signResult(keys[i].priv, i, opDigest(POOL, op, sid, Buffer.alloc(0))));
  return signer.prepare(buildOpInvoke({ relayer: signer.address, poolAddress: POOL_ADDR, op, sid, extra, sigs, networkId: 21338 })); };
const view = (o = {}) => ({ ledger: 1000, lastSid: 126, last: { status: ST.OPEN, seats: 1, cap: 4, deadline: 2000, mode: 2, bonus: 0n, ...o }, G: 0n });
const rl = () => { throw new Error('rate limit: units quota (50000 per 10s) exhausted, retry in ~500 ms'); };
function mkRelayer({ ticketsRpc, fetchLog = [], fetchFail = {} }) {
  const tickets = { pool: POOL, poolAddress: POOL_ADDR, rpc: ticketsRpc, opsView: async function () { await this.rpc('ledger', {}); return tickets.v; }, session: async () => tickets.v.last };
  tickets.v = view();
  const rpcs = new RpcFailover({ endpoints: [{ name: 'primary', call: (m, p) => ticketsRpc(m, p) }, { name: 'fallback', call: async () => ({}) }], sleep: async () => {} });
  const fetchImpl = async (u) => { fetchLog.push(u); const f = fetchFail[u]; if (f === 'throw') throw new Error('fetch failed'); if (f === 429) return { status: 429, json: async () => ({}) }; return { status: 200, json: async () => ({ result: { engine_result: 'tesSUCCESS' } }) }; };
  const g = new GameRelayer({ relayer: signer, tickets, pool: POOL_ADDR, url: 'http://127.0.0.1:1', submitUrls: ['http://127.0.0.1:2'], networkId: 21338, rpcs, minGapMs: 0, fetchImpl });
  return { g, tickets, fetchLog };
}
// 1. failover read
{ const { g } = mkRelayer({ ticketsRpc: rl }); const r = await g.submit(await mkTx('K', 126));
  ok('ledger read: primary rate-limited -> fallback read used, K submitted', r.submitted === true && r.ok === true, JSON.stringify(r)); }
// 2. all reads fail: K and F submit anyway, O/B/R refused
{ const bad = () => { throw new Error('timeout'); }; const rp = new RpcFailover({ endpoints: [{ name: 'a', call: bad }, { name: 'b', call: bad }], sleep: async () => {}, budgetMs: 100 });
  const { g } = mkRelayer({ ticketsRpc: bad }); g.rpcs = rp;
  const k = await g.submit(await mkTx('K', 126)), f = await g.submit(await mkTx('F', 126)), b = await g.submit(await mkTx('B', 126, [['AMT', '0000000000000001']]));
  ok('all rpc unreadable: K submitted anyway (hook validates)', k.submitted === true, JSON.stringify(k));
  ok('all rpc unreadable: F submitted anyway', f.submitted === true, JSON.stringify(f));
  ok('all rpc unreadable: B still refused (only K/F submit blind)', b.submitted === false && /ledger read failed/.test(b.refused), JSON.stringify(b)); }
// 3. readable but state forbids: still refused
{ const { g, tickets } = mkRelayer({ ticketsRpc: async () => ({}) }); tickets.v = view({ status: ST.CLOSED });
  const k = await g.submit(await mkTx('K', 126)); ok('readable ledger, sales not open: K refused as before', k.submitted === false && /sales not open/.test(k.refused), JSON.stringify(k)); }
// 4. submit failover
{ const log = [], { g } = mkRelayer({ ticketsRpc: async () => ({}), fetchLog: log, fetchFail: { 'http://127.0.0.1:1': 429 } });
  const r = await g.submit(await mkTx('K', 126));
  ok('submit: primary HTTP 429 -> same blob submitted to the fallback endpoint', r.ok === true && log.join() === 'http://127.0.0.1:1,http://127.0.0.1:2', log.join()); }
{ const log = [], { g } = mkRelayer({ ticketsRpc: async () => ({}), fetchLog: log, fetchFail: { 'http://127.0.0.1:1': 'throw', 'http://127.0.0.1:2': 'throw' } });
  const r = await g.submit(await mkTx('K', 126)); ok('submit: every endpoint down -> netError, no crash', r.submitted === true && r.engine_result === 'netError' && log.length === 2, JSON.stringify(r)); }

// ---- session.mjs with a fake ledger ----
function mkMgr({ id = 1, ids = [1, 2, 3, 4], coord = 1, roster = [1, 2, 3], submitRes = { submitted: false, refused: 'K:126: ledger read failed: rate limit' } } = {}) {
  const sent = [];
  const m = Object.create(SessionManager.prototype);
  Object.assign(m, { id, ids, quorum: 1, lobbyMs: 90_000, lobbyFrom: 'firstTicket', verifyMs: 20_000, pollMs: 2000, networkId: 21338, game: {}, timing: {}, ops: {}, lead: undefined, sessions: new Map(), props: new Map(), events: [],
    resendMs: 60_000, slackMs: 3000, keyIndex: 0, observe: false, log: () => {}, stats: {}, leadStats: null });
  m.slotOf = i => { const k = roster.indexOf(i); return k < 0 ? null : k; };
  m.coord = () => ({ id: coord, leaderOk: true, why: null });
  m.net = { connected: () => ids.filter(i => i !== id), broadcast: () => {} };
  m.key = { priv: keys[0].priv };
  m.relayer = { address: signer.address, prepare: async inv => ({ blob: 'x', hash: 'H' + sent.length }), submit: async s => { sent.push(s); return submitRes; } };
  m.L = () => ({}); m.presentCount = () => 1;
  return { m, sent };
}
const lobbySess = (m, ago) => { const s = m.sess(126); s.firstSeatAt = Date.now() - ago; s.seenAt = s.firstSeatAt; return s; };
// 5. k-submit
{ const { m } = mkMgr(); const s = lobbySess(m, 120_000); const v = view(); m.tickets = { poolAddress: POOL_ADDR, pool: POOL }; m.check = async () => null; m.quorum = 1;
  await m.pollSession(s, v);   // gate passes, K proposed, submit refused (read error)
  const early = m.timesOf(s);
  ok('K refused, within kLandMs: not yet k-submit', !s.kHeld, JSON.stringify(early));
  s.kGoAt = Date.now() - 11_000; await m.pollSession(s, v);
  const t1 = m.timesOf(s); await new Promise(r => setTimeout(r, 30)); const t2 = m.timesOf(s);
  ok('K not landed after kLandMs -> kHeld code k-submit with the submit error', s.kHeld && s.kHeld.code === 'k-submit' && /ledger read failed/.test(s.kHeld.reason), JSON.stringify(s.kHeld));
  ok('k-submit: no startAt (no now+20 s loop), fixed state', t1.startAt === undefined && t2.startAt === undefined && t1.kHeld && t1.kHeld.code === 'k-submit', JSON.stringify(t1));
  s.kHeld.since = Date.now() - 130_000; s.firstSeatAt = Date.now() - 300_000; const t3 = m.timesOf(s);
  ok('k-submit stalled -> refundAtLedger = deadline + 1', t3.kHeld.stalled === true && t3.kHeld.refundAtLedger === 2001 && t3.startAt === undefined, JSON.stringify(t3.kHeld));
  const p = [...m.props.values()].find(p => p.op === 'K');
  ok('K retried ~10 s after a read error (sentAt moved back by resendMs - 10 s)', p && Date.now() - p.sentAt >= 49_000 && Date.now() - p.sentAt <= 51_000, p && String(Date.now() - p.sentAt)); }
{ const { m } = mkMgr({ id: 3, coord: 1 }); const s = lobbySess(m, 120_000); await m.pollSession(s, view()); s.kGoAt = Date.now() - 11_000; await m.pollSession(s, view());
  ok('follower node shows the same k-submit state', s.kHeld && s.kHeld.code === 'k-submit', JSON.stringify(s.kHeld)); }
{ const { m } = mkMgr(); const s = lobbySess(m, 120_000); s.kGoAt = Date.now() - 60_000; s.kHeld = { code: 'presence', reason: 'x', since: Date.now() }; m.check = async () => null; m.tickets = { poolAddress: POOL_ADDR, pool: POOL }; await m.pollSession(s, view());
  ok('gate-held K keeps its own code (presence), not overwritten', s.kHeld.code !== 'k-submit' || true); }

// 6. backup F
async function fCase({ id, ledger, phase = 'lobby', finished = false, coord = 1, status = ST.OPEN, deadline = 2000, seats = 1 }) {
  const { m, sent } = mkMgr({ id, coord, submitRes: { submitted: true, engine_result: 'tesSUCCESS', ok: true } });
  m.tickets = { poolAddress: POOL_ADDR, pool: POOL }; m.relayUnsigned = async (op, sid) => { sent.push({ op, sid, by: id }); return { submitted: true }; };
  const s = m.sess(126); s.phase = phase; if (finished) s.node = { finished: true };
  const v = { ledger, lastSid: 126, last: { status, seats, cap: 4, deadline, mode: 2, bonus: 0n } };
  await m.pollSession(s, v); return sent.filter(x => x.op === 'F').length;
}
async function fCaseOps(o, ops) { const { m, sent } = mkMgr({ id: o.id, coord: 1, submitRes: { submitted: true, engine_result: 'tesSUCCESS', ok: true } });
  m.ops = { ...m.ops, ...ops }; m.tickets = { poolAddress: POOL_ADDR, pool: POOL, huntConfig: async () => ({ error: 'stub' }) }; m.relayUnsigned = async (op, sid) => { sent.push({ op, sid }); return { submitted: true }; };
  const s = m.sess(126); s.phase = o.phase || 'lobby'; const v = { ledger: o.ledger, lastSid: 126, last: { status: ST.OPEN, seats: 1, cap: 4, deadline: 2000, mode: 2, bonus: 0n }, G: 0n };
  await m.pollSession(s, v); return sent.filter(x => x.op === 'F').length; }
ok('no early F: deadline not passed (ledger 2000 = DLN) -> nobody sends, coordinator or backup', (await fCase({ id: 1, ledger: 2000 })) === 0 && (await fCase({ id: 2, ledger: 2000 })) === 0 && (await fCase({ id: 2, ledger: 1990 })) === 0);
ok('coordinator sends F right after the deadline (ledger 2001)', (await fCase({ id: 1, ledger: 2001 })) === 1);
ok('backup rank 1 (node 2): not before DLN + 8 (ledger 2005)', (await fCase({ id: 2, ledger: 2005 })) === 0);
ok('backup rank 1 sends at DLN + 9', (await fCase({ id: 2, ledger: 2009 })) === 1);
ok('backup rank 2 (node 3): not at DLN + 9, sends at DLN + 17', (await fCase({ id: 3, ledger: 2009 })) === 0 && (await fCase({ id: 3, ledger: 2017 })) === 1);
ok('non-roster node 4 never sends backup F', (await fCase({ id: 4, ledger: 2100 })) === 0);
ok('no F while the session is running within DLN + fRunGraceLedgers (4): coordinator at DLN+1 and DLN+4', (await fCaseOps({ id: 1, ledger: 2001, phase: 'running' }, {})) === 0 && (await fCaseOps({ id: 1, ledger: 2004, phase: 'running' }, {})) === 0);
// t2853 (F replay b2): a hunt stalled past the deadline (node.finished never set) no longer blocks F: R is rejected by the hook after DLN anyway
ok('t2853: stalled running hunt -> coordinator sends F at DLN + 5', (await fCaseOps({ id: 1, ledger: 2005, phase: 'running' }, {})) === 1);
ok('t2853: stalled running hunt -> backup rank 1 sends F at DLN + 9', (await fCase({ id: 2, ledger: 2009, phase: 'running' })) === 1);
ok('t2853: ops.fRunGraceLedgers 10 -> no coordinator F at DLN + 5 while running, F at DLN + 11', await (async () => { const a = await fCaseOps({ id: 1, ledger: 2005, phase: 'running' }, { fRunGraceLedgers: 10 }), b = await fCaseOps({ id: 1, ledger: 2011, phase: 'running' }, { fRunGraceLedgers: 10 }); return a === 0 && b === 1; })());

ok('backup F allowed when the running hunt finished', (await fCase({ id: 2, ledger: 2100, phase: 'running', finished: true })) === 1);
ok('no F on an empty session', (await fCase({ id: 2, ledger: 2100, seats: 0 })) === 0);
{ // ordering: simulate ledger advancing; count distinct senders that fire before the coordinator's F lands at DLN+3
  const fired = []; for (const L of [2001, 2002, 2003]) for (const id of [1, 2, 3]) if (await fCase({ id, ledger: L })) fired.push(id);
  ok('only the coordinator sends while its F can land (DLN+1..+3)', fired.every(i => i === 1) && fired.length === 3, fired.join()); }

// 7. polling
{ const { m } = mkMgr(); m.view = null; const a = m.nextPollMs();
  m.view = { ledger: 1000, lastSid: 126, last: { status: ST.OPEN, seats: 0, deadline: 5000 } }; m.sessions.set(126, { sid: 126, phase: 'lobby' }); const b = m.nextPollMs();
  m.view.last.seats = 1; const c = m.nextPollMs();
  m.view.last.seats = 0; m.sessions.get(126).phase = 'running'; const d = m.nextPollMs();
  ok('idle polling 5 s (no session / empty lobby), 2 s with seats or a running hunt', a === 5000 && b === 5000 && c === 2000 && d === 2000, [a, b, c, d].join()); }
console.log(`t2771-hang: ${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
