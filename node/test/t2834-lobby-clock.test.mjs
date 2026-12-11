// t2834 (captain 23:53 via Lexx, 11.12): (a) lobby clock firstSeatAt/closedAt from the LEDGER close_time (first-ticket ledger, K ledger), same on every node;
// (b) K + presence on their own timer (kTick) with a short RPC budget: a slow poll can neither delay K nor produce the 20->18->20 startAt loop.
import { ST, XahauTickets } from '../src/tickets.mjs';
import { SessionManager } from '../src/session.mjs';
let fails = 0, n = 0; const ok = (name, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RE = 946684800;
// fake ledger: L1 = first-ticket ledger 5000 (W 600 -> deadline 5600), close_time(L) = (now - 200 s) + (L - 5000) * 4 (ripple s)
const BASE_CT = Math.floor(Date.now() / 1000) - RE - 200; const keep = setInterval(() => {}, 1000); const CT = L => BASE_CT + (L - 5000) * 4, msOf = L => (CT(L) + RE) * 1000;
function mkMgr({ id = 1, coord = 1, rpc = null, session = null, now0 = null, ops = {} } = {}) {
  const m = Object.create(SessionManager.prototype); const sent = [];
  Object.assign(m, { id, ids: [1, 2, 3], quorum: 1, lobbyMs: 90_000, lobbyFrom: 'firstTicket', verifyMs: 20_000, pollMs: 2000, networkId: 21338, game: {}, timing: {}, ops: { windowLedgers: 600, ...ops }, sessions: new Map(), props: new Map(), events: [],
    resendMs: 60_000, slackMs: 3000, keyIndex: 0, observe: false, log: () => {}, stats: { observeSkips: 0 }, leadStats: null });
  m.slotOf = i => i - 1; m.coord = () => ({ id: coord, leaderOk: true, why: null }); m.net = { connected: () => [1, 2, 3].filter(i => i !== id), broadcast: () => {} };
  m.L = () => ({}); m.presentCount = () => 1; m.gossipCalls = 0; m.gossip = () => { m.gossipCalls++; };
  m.tickets = { rpc: rpc || (async (meth, p) => ({ ledger: { ledger_index: String(p.ledger_index), close_time: CT(p.ledger_index) } })), session: session || (async () => null), huntConfig: async () => ({ error: 'test stub' }) }; m.relayer = { address: 'rTest' };
  m.propose = async (op, sid) => { sent.push([op, sid, Date.now()]); };
  return { m, sent };
}
const cur = (o = {}) => ({ status: ST.OPEN, seats: 1, cap: 16, mode: 2, deadline: 5600, opened: 4900, bonus: 0n, bank: 10_000_000n, ...o });
const view = (ledger, o = {}, at = Date.now()) => ({ ledger, ledgerAt: at, lastSid: 126, last: cur(o), G: 0n });
const flush = async () => { for (let i = 0; i < 5; i++) await sleep(5); };

// ---- (a) first-ticket clock ----
{ // two nodes see the first seat at very different moments / ledgers -> same firstSeatAt (close_time of L1 = deadline - W)
  const A = mkMgr({ id: 1 }).m, B = mkMgr({ id: 2 }).m;
  const sa = A.sess(126), sb = B.sess(126);
  A.viewAt = Date.now(); await A.pollSession(sa, view(5001)); B.viewAt = Date.now(); await B.pollSession(sb, view(5004));
  ok('first seen: provisional ledger-index estimate (src ledger-est), never later than local sight', sa.firstSeatSrc === 'ledger-est' || sa.firstSeatSrc === 'ledger', sa.firstSeatSrc);
  await flush();
  ok('firstSeatAt = close_time of the first-ticket ledger (deadline - W) on node A', sa.firstSeatSrc === 'ledger' && sa.firstSeatAt === msOf(5000) && sa.firstSeatLedger === 5000, JSON.stringify({ src: sa.firstSeatSrc, at: sa.firstSeatAt, want: msOf(5000) }));
  ok('two nodes (seen at L5001 and L5004, different poll times) -> identical firstSeatAt', sa.firstSeatAt === sb.firstSeatAt && sb.firstSeatSrc === 'ledger', sa.firstSeatAt + ' ' + sb.firstSeatAt);
  const ta = A.timesOf(sa), tb = B.timesOf(sb); ok('identical lobbyEndsAt / startAt on both nodes', ta.lobbyEndsAt === tb.lobbyEndsAt && ta.startAt === tb.startAt && ta.lobbyEndsAt === msOf(5000) + 90_000, JSON.stringify([ta, tb]));
  const c = A.coreSummary.call(Object.assign(A, { view: view(5004) })); ok('/health huntCore carries firstSeatSrc (ledger)', c && c.firstSeatSrc === 'ledger' && c.closedSrc === null, JSON.stringify(c)); }
{ // W from the mode-1 view (not ops) when the node saw the session before its first ticket
  const { m } = mkMgr({ ops: { windowLedgers: 999 } }); const s = m.sess(126); m.viewAt = Date.now();
  await m.pollSession(s, view(4990, { seats: 0, mode: 1, deadline: null, window: 600 })); await m.pollSession(s, view(5002)); await flush();
  ok('W taken from the session (mode 1 window 600), not ops.windowLedgers 999', s.firstSeatLedger === 5000 && s.firstSeatAt === msOf(5000), String(s.firstSeatLedger)); }
{ // legacy DLN session (mode 0): no anchor -> local clock stays
  const { m } = mkMgr(); const s = m.sess(126); const t = Date.now(); await m.pollSession(s, view(5002, { mode: 0, deadline: 9999 })); await flush();
  ok('legacy mode 0: local first-sight clock (no ledger anchor)', s.firstSeatSrc === 'local' && s.firstSeatAt >= t, s.firstSeatSrc); }
{ // read error -> estimate stays, retry after 3 s, then ledger
  let calls = 0, fail = true; const { m } = mkMgr({ rpc: async (meth, p) => { calls++; if (fail) throw new Error('rate limit'); return { ledger: { close_time: CT(p.ledger_index) } }; } });
  const s = m.sess(126); m.viewAt = Date.now(); await m.pollSession(s, view(5002)); await flush();
  ok('close_time read fails -> provisional estimate kept (ledger-est), error noted', s.firstSeatSrc === 'ledger-est' && /rate limit/.test(s.clkErr || ''), s.firstSeatSrc + ' ' + s.clkErr);
  await m.pollSession(s, view(5002)); await flush(); ok('no retry inside 3 s', calls === 1, String(calls));
  fail = false; s.clk.first.at -= 3001; await m.kTick.call(Object.assign(m, { view: view(5003) })); await flush();
  ok('retry after 3 s (also from the K timer) -> ledger close_time', s.firstSeatSrc === 'ledger' && s.firstSeatAt === msOf(5000) && calls === 2, s.firstSeatSrc + ' ' + calls); }
{ // implausible close_time (far in the future) rejected
  const { m } = mkMgr({ rpc: async () => ({ ledger: { close_time: Math.floor(Date.now() / 1000) - RE + 3600 } }) }); const s = m.sess(126); m.viewAt = Date.now(); await m.pollSession(s, view(5002)); await flush();
  ok('implausible close_time (+1 h) ignored, no further reads', s.firstSeatSrc !== 'ledger' && s.clk.first.n === 99, s.firstSeatSrc); }
{ // estimate: readAt - (validated - L1 + 0.5) x ledgerMs
  const { m } = mkMgr({ rpc: () => new Promise(() => {}) , ops: { kRpcBudgetMs: 1000 } }); const s = m.sess(126); const at = Date.now() - 100; m.viewAt = at;
  await m.pollSession(s, view(5003, {}, at)); ok('ledger-index estimate = ledgerAt - 3.5 ledgers x 4 s', s.firstSeatAt === at - 14_000 && s.firstSeatSrc === 'ledger-est', String(at - s.firstSeatAt)); }

// ---- (a) K ledger clock ----
{ const sess = async (sid, L) => ({ status: L >= 5030 ? ST.CLOSED : ST.OPEN, seats: 2 });
  const A = mkMgr({ id: 1, session: sess }).m, B = mkMgr({ id: 2, session: sess }).m;
  for (const M of [A, B]) { const s = M.sess(126); M.viewAt = Date.now(); await M.pollSession(s, view(5020)); await flush(); }
  await A.pollSession(A.sessions.get(126), view(5028)); await B.pollSession(B.sessions.get(126), view(5024));   // last OPEN seen: A 5028, B 5024
  await A.pollSession(A.sessions.get(126), view(5031, { status: ST.CLOSED })); await B.pollSession(B.sessions.get(126), view(5033, { status: ST.CLOSED })); await flush();
  const a = A.sessions.get(126), b = B.sessions.get(126);
  ok('closedAt = close_time of the first CLOSED ledger (K ledger 5030) on both nodes', a.closedSrc === 'ledger' && b.closedSrc === 'ledger' && a.closedAt === msOf(5030) && b.closedAt === a.closedAt && a.closedLedger === 5030, JSON.stringify([a.closedAt, b.closedAt, msOf(5030), a.closedSrc, b.closedSrc]));
  const ta = A.timesOf(a), tb = B.timesOf(b); ok('verifyEndsAt identical on both nodes', ta.verifyEndsAt === tb.verifyEndsAt || (ta.verifyEndsAt === undefined && tb.verifyEndsAt === undefined), JSON.stringify([ta.verifyEndsAt, tb.verifyEndsAt])); }
{ const { m } = mkMgr({ session: async () => { throw new Error('rate limit'); } }); const s = m.sess(126); await m.pollSession(s, view(5020)); await m.pollSession(s, view(5031, { status: ST.CLOSED })); const t0 = s.closedAt; await flush();
  ok('K ledger search fails -> local closedAt kept', s.closedSrc === 'local' && s.closedAt === t0, s.closedSrc); }

// ---- (b) timesOf: no now-based countdown after lobby end + kLandMs, even without a poll ----
{ const { m } = mkMgr({ id: 2, coord: 1 }); const s = m.sess(126); s.view = cur(); s.firstSeatAt = Date.now() - 95_000; s.firstSeatSrc = 'ledger';
  const t1 = m.timesOf(s); await sleep(40); const t2 = m.timesOf(s);
  ok('lobby over, inside kLandMs: startAt fixed (lobbyEnd + kLand + verify), not now + x', t1.startAt === s.firstSeatAt + 90_000 + 10_000 + 20_000 && t2.startAt === t1.startAt, JSON.stringify([t1.startAt, t2.startAt]));
  s.firstSeatAt = Date.now() - 101_000; const t3 = m.timesOf(s); await sleep(40); const t4 = m.timesOf(s);
  ok('past lobbyEnd + kLandMs with no poll since: fixed k-submit view at once, no startAt', t3.startAt === undefined && t3.kHeld && t3.kHeld.code === 'k-submit' && t4.kHeld.since === t3.kHeld.since && t3.kHeld.since === s.firstSeatAt + 100_000, JSON.stringify(t3)); }
// ---- (b) kStep / kTick ----
{ const { m, sent } = mkMgr(); const s = m.sess(126); s.view = cur(); s.firstSeatAt = Date.now() - 91_000; m.view = view(5010); m.viewAt = Date.now(); m.busy = true;   // a poll is stuck in RPC
  await m.kTick(); ok('K timer proposes K while the poll is stuck (busy)', sent.length === 1 && sent[0][0] === 'K', JSON.stringify(sent));
  ok('K timer also runs presence gossip', m.gossipCalls >= 1, String(m.gossipCalls)); }
{ let inflight = 0, calls = 0; const { m } = mkMgr({ ops: { kRpcBudgetMs: 1000 } }); m.propose = () => { calls++; inflight++; return new Promise(() => {}); };
  const s = m.sess(126); s.view = cur(); s.firstSeatAt = Date.now() - 91_000; m.view = view(5010); m.viewAt = Date.now();
  const t = Date.now(); await m.kTick(); const dt = Date.now() - t; await m.kTick(); await m.kTick();
  ok('K propose hangs -> kTick returns within kRpcBudgetMs (1 s)', dt >= 900 && dt < 1600, dt + ' ms');
  ok('only one K attempt in flight across ticks', calls === 1, String(calls));
  ok('kLast records the budget timeout', s.kLast && s.kLast.submitted === false && /rpc budget/.test(s.kLast.why), JSON.stringify(s.kLast)); }
{ const { m } = mkMgr(); m.propose = async (op, sid) => { m.sessions.get(sid).kLast = { at: Date.now(), submitted: false, why: 'ledger read failed: rate limit' }; };
  const s = m.sess(126); s.view = cur(); s.firstSeatAt = Date.now() - 105_000; s.firstSeatSrc = "ledger"; s.kGoAt = s.firstSeatAt + 90_500; m.view = view(5010); m.viewAt = Date.now();
  await m.kTick(); const k1 = s.kHeld && { ...s.kHeld }; await sleep(20); await m.kTick(); await m.pollSession(s, view(5011)); const k2 = s.kHeld;
  ok('k-submit set once, since fixed across ticks and polls (no clear/re-create)', k1 && k1.code === 'k-submit' && k2.code === 'k-submit' && k2.since === k1.since && /rate limit/.test(k2.reason), JSON.stringify([k1, k2]));
  ok('k-submit since = max(K go, lobby end) + kLandMs (fixed, not the poll time)', k1.since === s.firstSeatAt + 100_500, String(k1.since - s.firstSeatAt)); }
{ const { m } = mkMgr(); const s = m.sess(126); s.view = cur(); s.firstSeatAt = Date.now() - 91_000; s.kHeld = { code: 'presence', reason: 'players connected 0/1', since: 1 }; m.view = view(5010); m.viewAt = Date.now();
  await m.kTick(); ok('presence hold clears on go (as before)', s.kHeld === null || s.kHeld === undefined, JSON.stringify(s.kHeld)); }
{ const { m, sent } = mkMgr({ id: 2, coord: 1 }); const s = m.sess(126); s.view = cur(); s.firstSeatAt = Date.now() - 91_000; m.view = view(5010); m.viewAt = Date.now();
  await m.kTick(); ok('follower kTick never proposes K', sent.length === 0 && !!s.kGoAt, JSON.stringify(sent)); }
{ const { m, sent } = mkMgr(); const s = m.sess(126); s.view = cur({ status: ST.CLOSED }); s.firstSeatAt = Date.now() - 91_000; m.view = view(5010, { status: ST.CLOSED }); m.viewAt = Date.now();
  await m.kTick(); ok('no K when the polled view is CLOSED', sent.length === 0); }
{ const { m, sent } = mkMgr(); const s = m.sess(126); s.view = cur(); s.firstSeatAt = Date.now() - 80_000; m.view = view(5010); m.viewAt = Date.now();
  await m.kTick(); ok('no K before lobby end', sent.length === 0); }
{ // check('K') uses the polled view when fresh, a fresh read when stale
  const { m } = mkMgr(); let reads = 0; m.tickets.opsView = async () => { reads++; return view(5010); }; const s = m.sess(126); s.firstSeatAt = Date.now() - 95_000;
  m.view = view(5010); m.viewAt = Date.now() - 1000; const r1 = await SessionManager.prototype.check.call(m, 'K', 126, Buffer.alloc(0));
  m.viewAt = Date.now() - 10_000; const r2 = await SessionManager.prototype.check.call(m, 'K', 126, Buffer.alloc(0));
  ok('K check: polled view <= 6 s old used (no RPC), older -> fresh opsView', reads === 1 && r1 === r2, JSON.stringify([reads, r1, r2])); }
{ // viewNow advances the ledger by wall time
  const { m } = mkMgr(); m.viewAt = Date.now() - 9000; const v = m.viewNow({ ledger: 100, ledgerAt: Date.now() - 9000 }); ok('viewNow: ledger + floor(9 s / 4 s) = 102', v.ledger === 102, String(v.ledger)); }
{ // tickets.opsView exposes ledgerAt
  const t = new XahauTickets({ rpc: async (meth, p) => meth === 'ledger' ? { ledger_index: 77 } : (() => { const e = new Error('nf'); e.rpc = 'entryNotFound'; throw e; })(), poolAddress: 'rshuntDAo3451etRiKw18juAknirjTtsnL' });
  const a = Date.now(), v = await t.opsView(); ok('opsView: ledgerAt = time the validated index was read', v.ledger === 77 && v.ledgerAt >= a && v.ledgerAt <= Date.now(), JSON.stringify({ l: v.ledger, at: v.ledgerAt - a })); }
{ // start() installs the K timer, stop() clears it
  const { m } = mkMgr(); m.funder = null; m.poll = async () => {}; m.kTick = async () => { m.ticks = (m.ticks || 0) + 1; }; m.ops.kTickMs = 250; SessionManager.prototype.start.call(m); await sleep(700); m.stop.call(Object.assign(m, { sessions: new Map() }));
  const t = m.ticks; await sleep(400); ok('start(): K timer every kTickMs; stop() clears it', t >= 2 && m.ticks === t, String(t)); }
clearInterval(keep); console.log(`t2834-lobby-clock: ${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
