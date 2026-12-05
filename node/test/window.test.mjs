// t2400c5f2b4c: session-window guard (sid 92: O at 04:39:50, first ticket 05:48, K with 161 ledgers left -> no finish, F refund).
// DLN is fixed by the bank hook at O and cannot move; the node side guards K (minLedgersLeft 480) and tells the client why (summary.window / windowReason).
import { DEFAULT_OPS, checkClose, windowInfo, proposeOpen, checkOpen } from '../src/ops-policy.mjs';
import { ST } from '../src/tickets.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };

ok('DEFAULT_OPS.minLedgersLeft = 480, sessionLedgers unchanged (1200), ledgerMs 4000', DEFAULT_OPS.minLedgersLeft === 480 && DEFAULT_OPS.sessionLedgers === 1200 && DEFAULT_OPS.ledgerMs === 4000, JSON.stringify(DEFAULT_OPS));
const open = (deadline, seats = 1) => ({ status: ST.OPEN, cap: 16, seats, deadline });
const at = (left, seats) => ({ s: open(1000 + left, seats), v: { ledger: 1000 } });
// K guard thresholds
{ const a = at(479, 1), b = at(480, 1), c = at(481, 1), d = at(161, 1);
  ok('K refused with 479 ledgers left', /too close to the deadline \(479 < 480 ledgers\)/.test(checkClose(a.s, true, a.v, DEFAULT_OPS) || ''));
  ok('K allowed with 480 and 481 ledgers left', checkClose(b.s, true, b.v, DEFAULT_OPS) === null && checkClose(c.s, true, c.v, DEFAULT_OPS) === null);
  ok('sid 92 case: 161 ledgers left at K is refused under 480 (was allowed to start under 150: 161 >= 150)', checkClose(d.s, true, d.v, DEFAULT_OPS) !== null && checkClose(d.s, true, d.v, { ...DEFAULT_OPS, minLedgersLeft: 150 }) === null);
  ok('settings override (ops.minLedgersLeft) still wins', checkClose(d.s, true, d.v, { ...DEFAULT_OPS, minLedgersLeft: 100 }) === null && checkClose(b.s, true, b.v, { ...DEFAULT_OPS, minLedgersLeft: 600 }) !== null); }
// window info: empty lobby (seats 0) -> needSale = 480 + lobby(+verify); with a seat -> needClose = 480
{ const lobbyMs = 90_000, verifyMs = 20_000, lobbyL = Math.ceil(110_000 / 4000);   // 28 ledgers
  const need = 480 + lobbyL;
  const below = windowInfo(1000 + need - 1, 1000, DEFAULT_OPS, lobbyMs, verifyMs, 0), exact = windowInfo(1000 + need, 1000, DEFAULT_OPS, lobbyMs, verifyMs, 0), above = windowInfo(1000 + need + 50, 1000, DEFAULT_OPS, lobbyMs, verifyMs, 0);
  ok('empty lobby, ' + (need - 1) + ' left (just below ' + need + '): not sellable + English reason', below && !below.sellable && /^Not enough time left in this session window/.test(below.reason) && /Tickets are not sold now/.test(below.reason) && below.ledgersLeft === need - 1, below && below.reason);
  ok('empty lobby, exactly ' + need + ' and above: sellable, no reason', exact.sellable && exact.reason === null && above.sellable && above.reason === null);
  const seatLow = windowInfo(1000 + 479, 1000, DEFAULT_OPS, lobbyMs, verifyMs, 1), seatOk = windowInfo(1000 + 480, 1000, DEFAULT_OPS, lobbyMs, verifyMs, 1);
  ok('with a seat: 479 -> cannot start + refund reason; 480 -> ok', !seatLow.canClose && /^This hunt cannot start: the session window is too short/.test(seatLow.reason) && /refunded automatically/.test(seatLow.reason) && seatOk.canClose && seatOk.reason === null, seatLow.reason);
  ok('minutes are about ledgers x 4 s (161 left ~ 11 min, need 480 ~ 32 min)', windowInfo(1161, 1000, DEFAULT_OPS, 0, 0, 1).minutesLeft === 11 && /about 11 min left, a hunt needs about 32 min/.test(windowInfo(1161, 1000, DEFAULT_OPS, 0, 0, 1).reason));
  ok('no window info without integer ledgers', windowInfo(null, 1000) === null && windowInfo(1200, undefined) === null); }

// O unchanged: DLN = ledger + 1200 (hook-owned, cannot be anchored to the first ticket)
{ const v = { ledger: 5000, lastSid: 91, last: null }, p = proposeOpen(v, DEFAULT_OPS);
  ok('O: DLN = validated ledger + 1200 (set at open by the coordinator, checked +-30 by every node; the hook stores it)', p && p.op === 'O' && p.sid === 92 && p.body.readUInt32BE(1) === 6200 && checkOpen(v, 92, p.body, DEFAULT_OPS) === null); }

// SessionManager: empty lobby for a long time, then the first ticket (stubbed ledger)
{ const { SessionManager } = await import('../src/session.mjs');
  let view = { ledger: 1000, lastSid: 92, last: { status: ST.OPEN, cap: 16, seats: 0, deadline: 2200, bank: 0n, opened: 1000, bonus: 0n }, G: 0n };
  const proposed = [], mk = (ops) => new SessionManager({ id: 0, ids: [0, 1, 2], key: {}, roster: [], net: { join() {}, connected: () => [1, 2], broadcast() {} }, tickets: { opsView: async () => view, session: async () => view.last }, relayer: { address: 'rTEST' }, quorum: 3, networkId: 21337, lobbyMs: 90_000, verifyMs: 20_000, lobbyFrom: 'firstTicket', ops, autoOpen: false });
  const m = mk({}); m.propose = async (op, sid) => { proposed.push(op + sid); };
  const sum = async () => { await m.poll(); return m.summary(); };
  // t0: fresh session, 1200 left, empty
  let s = await sum();
  ok('fresh empty session (1200 ledgers left): sellable, no reason', s.window && s.window.ledgersLeft === 1200 && s.sellable === true && s.windowReason === undefined, JSON.stringify(s.window));
  // long empty lobby: 100 minutes ~ 1500 ledgers too much; use 700 ledgers later -> 500 left (< 508 needSale)
  view = { ...view, ledger: 1000 + 700 }; s = await sum();
  ok('empty lobby for ~47 min (500 left, needs 508 to sell): sellable false + English windowReason', s.sellable === false && /^Not enough time left in this session window/.test(s.windowReason) && s.window.ledgersLeft === 500 && s.window.needLedgers === 508, s.windowReason);
  view = { ...view, ledger: 1000 + 692 }; s = await sum();
  ok('empty lobby, 508 left (exactly the sale threshold): sellable', s.sellable === true && s.windowReason === undefined && s.window.ledgersLeft === 508);
  // first ticket arrives with only 161 left (sid 92): lobby over -> K must NOT be proposed, reason is exposed and logged
  view = { ...view, ledger: 2039, last: { ...view.last, seats: 1, bank: 10_000_000n } };
  await m.poll(); const ss = m.sessions.get(92); ss.firstSeatAt = Date.now() - 100_000;   // lobby over (90 s)
  proposed.length = 0; m.goneAt = 0; await m.poll(); s = m.summary();
  ok('first ticket with 161 left: K not proposed, windowReason says the hunt cannot start + refund', proposed.length === 0 && /^This hunt cannot start/.test(s.windowReason || '') && s.window.ledgersLeft === 161 && s.sellable === false, s.windowReason);
  ok('"start blocked" event logged once with the reason', m.events.filter(e => e[1] === 'start blocked').length === 1 && /refunded automatically/.test(m.events.find(e => e[1] === 'start blocked')[3] || ''));
  await m.poll(); ok('start blocked event is not repeated', m.events.filter(e => e[1] === 'start blocked').length === 1);
  // enough window: first ticket with 600 left -> K proposed after the lobby
  view = { ledger: 1000, lastSid: 93, last: { status: ST.OPEN, cap: 16, seats: 1, deadline: 1600, bank: 10_000_000n, opened: 900, bonus: 0n }, G: 0n };
  const m2 = mk({}); const prop2 = []; m2.propose = async (op, sid) => { prop2.push(op + sid); };
  await m2.poll(); m2.sessions.get(93).firstSeatAt = Date.now() - 100_000; await m2.poll();
  ok('first ticket with 600 left (>= 480): K is proposed after the lobby', prop2.includes('K93') && m2.summary().windowReason === undefined, prop2.join());
  // settings can lower it (ops.minLedgersLeft = 150 like before)
  view = { ledger: 2039, lastSid: 94, last: { status: ST.OPEN, cap: 16, seats: 1, deadline: 2200, bank: 10_000_000n, opened: 900, bonus: 0n }, G: 0n };
  const m3 = mk({ minLedgersLeft: 150 }); const prop3 = []; m3.propose = async (op, sid) => { prop3.push(op + sid); };
  await m3.poll(); m3.sessions.get(94).firstSeatAt = Date.now() - 100_000; await m3.poll();
  ok('settings ops.minLedgersLeft = 150 (old value) still allows K at 161 left', prop3.includes('K94'), prop3.join());
  m.stop(); m2.stop(); m3.stop(); }

console.log('\nwindow: ' + (fails ? fails + ' FAILED' : 'all passed'));
process.exit(fails ? 1 : 0);
