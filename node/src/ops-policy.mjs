// Phase 4: the cluster's own session ops on the bank hook v0.6 — open 'O' and treasure 'B' (plus close 'K', timeout refund 'F').
// Same rules as the live server (xahau/shevr-desk.mjs), but decided by node majority: the coordinator PROPOSES, every node
// re-derives the proposal from its OWN read-only ledger view and signs only an exact match.
//   O : only when no session exists (the last one is settled / refunded), sid = last + 1, CAP = cfg.cap,
//       DLN = validated ledger + cfg.sessionLedgers (each node accepts +- cfg.dlnSlack ledgers). Signed body = CAP(1) | DLN(4).
//   B : once per session, after sales are closed (K): AMT = all of G in whole XAH, PRV = the session's bonus so far (0).
//       Signed body = AMT(8) | PRV(8). G < 1 XAH -> no B (with TKN = 0 the tickets alone are the treasure).
//   F : after the deadline, unsigned: anyone may send it (the hook refunds every seat); the coordinator's relayer does.
import { ST } from './tickets.mjs';
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(v)); return b; };
export const XAH = 1_000_000n;
export const DEFAULT_OPS = { cap: 16, sessionLedgers: 1200, dlnSlack: 30, restMs: 10_000, minLedgersLeft: 480, ledgerMs: 4000, windowLedgers: 600, win: true, winHookHash: '3E95B719B641F131FD7744821676A11C2D1651B03321FB30179EC2FE16DF8850' };   // t2538: windowLedgers = W of bank v0.7.6 (deadline = first ticket + W); W is used ONLY when rshunt slot 2 HookHash == winHookHash (v.winHook), else the legacy DLN path. win:false = kill switch. winHookHash = DRAFT v0.7.6 hash, set the final one (settings ops.winHookHash) before the hook install   // t2400c5f2b4c: minLedgersLeft 150 -> 480 (hunt 25 min + extract + R margin; sid 92 had 161 left at K = ~11 min -> no finish, F refund); ledgerMs = ledger time for the window estimate   // t2120i: K needs >= minLedgersLeft ledgers before DLN (hunt + R; the hook refuses R after DLN)
export const openBody = (cap, dln) => Buffer.concat([Buffer.from([cap]), u32(dln)]);
// t2538 (bank v0.7.6): O with WIN = window W; signed body CAP(1) | W(4) | 'W' (the hook appends 'W' to the signed message: a WIN signature never passes as DLN)
export const openBodyW = (cap, w) => Buffer.concat([Buffer.from([cap]), u32(w), Buffer.from('W')]);
export const isWinBody = body => !!body && body.length === 6 && body[5] === 0x57;
export const MXD = 20000;   // bank hook param MXD (live default); WIN must be 1..MXD
const winLedgers = cfg => cfg && Number.isInteger(cfg.windowLedgers) && cfg.windowLedgers > 0 && cfg.windowLedgers <= MXD ? cfg.windowLedgers : DEFAULT_OPS.windowLedgers;
export const winOn = (v, cfg) => !!(v && v.winHook) && !(cfg && cfg.win === false);
export const bonusBody = (amt, prv) => Buffer.concat([u64(amt), u64(prv)]);
// extra Invoke HookParameters for each op (besides OP, SID, S0..S4)
export function opParams(op, body) {
  if (op === 'O') return isWinBody(body) ? [['CAP', body.subarray(0, 1)], ['WIN', body.subarray(1, 5)]] : [['CAP', body.subarray(0, 1)], ['DLN', body.subarray(1, 5)]];
  if (op === 'B') return [['AMT', body.subarray(0, 8)]];
  if (op === 'R' && body.length) return [['PAY', body]];
  return [];
}
// ---- proposals (coordinator) ----
export function proposeOpen(v, cfg = DEFAULT_OPS) {
  if (blocksOpen(v)) return null;   // a session is still open / closed / unsettled on the ledger (t2538: a lapsed EMPTY legacy session does not block)
  if (winOn(v, cfg)) return { op: 'O', sid: v.lastSid + 1, body: openBodyW(cfg.cap, winLedgers(cfg)) };   // t2538: new hook on chain -> W (no deadline until the first ticket)
  return { op: 'O', sid: v.lastSid + 1, body: openBody(cfg.cap, v.ledger + cfg.sessionLedgers) };
}
export const bonusAmount = G => (G / XAH) * XAH;
export function proposeBonus(v, sid, s) {
  if (!s || s.status !== ST.CLOSED || s.bonus !== 0n) return null;
  const amt = bonusAmount(v.G); if (amt <= 0n) return null;
  return { op: 'B', sid, body: bonusBody(amt, s.bonus) };
}
// ---- checks (every node, own view) -> null = OK, else the reason it refuses to sign ----
export function checkOpen(v, sid, body, cfg = DEFAULT_OPS) {
  if (blocksOpen(v)) return 'a session already exists on the ledger (sid ' + v.lastSid + ')';
  if (sid !== v.lastSid + 1) return 'sid must be last + 1 (' + (v.lastSid + 1) + ')';
  if (isWinBody(body)) {   // t2538: exact W, no slack; only when this node sees the new hook hash itself
    if (!winOn(v, cfg)) return 'WIN open but this node does not see bank v0.7.6 on chain (or win is off)';
    if (body[0] !== cfg.cap) return 'cap ' + body[0] + ' != ' + cfg.cap;
    const w = body.readUInt32BE(1); return w === winLedgers(cfg) ? null : 'window ' + w + ' != ' + winLedgers(cfg);
  }
  if (body.length !== 5) return 'body';
  if (winOn(v, cfg)) return 'legacy DLN open refused: bank v0.7.6 is on chain, open with WIN';
  if (body[0] !== cfg.cap) return 'cap ' + body[0] + ' != ' + cfg.cap;
  const dln = body.readUInt32BE(1), want = v.ledger + cfg.sessionLedgers;
  if (Math.abs(dln - want) > cfg.dlnSlack) return 'deadline ' + dln + ' not within ' + cfg.dlnSlack + ' of ' + want;
  return null;
}
export function checkBonus(v, sid, body, s) {
  if (!s) return 'no session';
  if (s.status !== ST.CLOSED) return 'sales not closed';
  if (body.length !== 16) return 'body';
  const amt = body.readBigUInt64BE(0), prv = body.readBigUInt64BE(8);
  if (prv !== s.bonus) return 'PRV ' + prv + ' != bonus so far ' + s.bonus;
  if (s.bonus !== 0n) return 'bonus already added';
  if (amt !== bonusAmount(v.G) || amt <= 0n) return 'AMT ' + amt + ' != all of G in whole XAH ' + bonusAmount(v.G);
  return null;
}
export function checkClose(s, lobbyOver, v = null, cfg = DEFAULT_OPS) {
  if (!s) return 'no session';
  if (s.status !== ST.OPEN) return 'not open';
  if (s.seats < 1) return 'no seats';
  if (!lobbyOver) return 'lobby time not over';
  // t2120i: a hunt closed too near the deadline cannot be paid (bank hook: R after DLN = 'too late, use refund') -> let it lapse, F refunds every seat
  const minLeft = cfg && Number.isInteger(cfg.minLedgersLeft) ? cfg.minLedgersLeft : DEFAULT_OPS.minLedgersLeft;
  if (v && Number.isInteger(v.ledger) && Number.isInteger(s.deadline) && s.deadline - v.ledger < minLeft) return 'too close to the deadline (' + (s.deadline - v.ledger) + ' < ' + minLeft + ' ledgers)';
  return null;
}
// t2538 (Lexx/Банк 06:32): the cluster NEVER sends F on a session without tickets (nothing to refund) and never on a WIN session before its first ticket
// (mode 1: no deadline, the hook refuses F). F only refunds PAID seats after the deadline.
export const needsRefund = (v, s) => !!s && (s.status === ST.OPEN || s.status === ST.CLOSED) && s.seats > 0 && Number.isInteger(s.deadline) && v.ledger > s.deadline;
// t2538: an EMPTY legacy session past its DLN no longer blocks the next O (the hook only needs sid > last sid). Its S entry simply stays
// (no F fee, nothing locked); after bank v0.7.6 empty sessions never lapse, so this only covers the legacy DLN sessions (e.g. sid 93).
export const lapsedEmpty = (v, s) => !!s && s.status === ST.OPEN && s.seats === 0 && !s.mode && Number.isInteger(s.deadline) && !!v && Number.isInteger(v.ledger) && v.ledger > s.deadline;
const blocksOpen = v => !!v.last && !lapsedEmpty(v, v.last);

// t2400c5f2b4c: how much of the session window (DLN is fixed by the hook at O and cannot move) is left for a hunt. needClose = minLedgersLeft at K;
// needSale = minLedgersLeft + the lobby (+ verify) that still runs after the first ticket. 'sellable' false -> a ticket bought now would be refunded at DLN.
export function windowInfo(deadline, ledger, cfg = DEFAULT_OPS, lobbyMs = 0, verifyMs = 0, seats = 0, mode = 0) {
  if (mode === 1 && Number.isInteger(ledger)) return { ledgersLeft: null, needLedgers: 0, minutesLeft: null, sellable: true, canClose: true, reason: null, anchored: false };   // t2538: WIN session before the first ticket: no clock yet
  if (!Number.isInteger(deadline) || !Number.isInteger(ledger)) return null;
  const per = cfg && Number.isInteger(cfg.ledgerMs) && cfg.ledgerMs > 0 ? cfg.ledgerMs : DEFAULT_OPS.ledgerMs;
  const minLeft = cfg && Number.isInteger(cfg.minLedgersLeft) ? cfg.minLedgersLeft : DEFAULT_OPS.minLedgersLeft;
  const lobbyL = Math.ceil((Math.max(0, lobbyMs | 0) + Math.max(0, verifyMs | 0)) / per);
  const left = deadline - ledger, needClose = minLeft, needSale = minLeft + lobbyL, min = n => Math.max(0, Math.round(n * per / 60000));
  const canClose = left >= needClose, sellable = left >= needSale;
  let reason = null;
  if (seats > 0 && !canClose) reason = 'This hunt cannot start: the session window is too short (about ' + min(left) + ' min left, a hunt needs about ' + min(needClose) + ' min). All tickets are refunded automatically when the session expires.';
  else if (seats <= 0 && !sellable) reason = 'Not enough time left in this session window to run a full hunt (about ' + min(left) + ' min left, a hunt needs about ' + min(needSale) + ' min). Tickets are not sold now; a new session opens when this one expires.';
  return { ledgersLeft: left, needLedgers: seats > 0 ? needClose : needSale, minutesLeft: min(left), sellable, canClose, reason };
}
