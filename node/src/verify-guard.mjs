// t2758 (Lexx 14:45, hunt #154 = S124, 11.12 01:51 Kyiv): "ПРОВЕРКА БИЛЕТОВ" 20 -> 17 -> 20 loop, 3rd prep step (sector sync) never ticks.
// Ledger facts: ticket 23:51:30Z (L27776204), NO 'K' for S124 ever, F refund 00:34:50Z (L27776806, ~43 min = window W 600 ledgers).
// Mechanism (code): lobby over + K not landed -> timesOf() startAt = max(lobbyEnd + kLand, NOW) + verifyMs = now + 20 s on every poll, so the
// client's start estimate restarts at 20 s forever; sector sync waits for the leader's hunt welcome, which needs K -> config -> start.
// K itself has gates WITHOUT a time bound (start has one: startReady joinWaitMs): presenceGate 'players connected x/need' and publicOnly 'no
// public leader'. Presence is also flaky by construction: presFreshMs 15 s == gossipMs 15 s (gossip runs inside a poll that first awaits RPC,
// so the real interval is > 15 s and a present player reads as 0 for part of every cycle; one slow/failed RPC poll = 0 for a whole cycle).
// Fix: (1) presence freshness > 2 gossip intervals; (2) the K presence wait is bounded like the start wait: after lobby end + joinWaitMs K goes on
//      when requireJoin is on for the sid (a seat that never joins gets its ticket back in R, refundNoJoin); (3) while K is held the node reports
//      a FIXED state {kHeld:{code,reason,since,stalled}} and NO moving startAt; past stallMs it says stalled + the refund ledger (DLN+1) so the
//      client shows a final 'start failed - automatic refund' instead of a countdown.
export const STALL_MS_DEFAULT = 120_000;
export const presFresh = cfg => Math.max(Number(cfg && cfg.presFreshMs) || 0, 2 * (Number(cfg && cfg.gossipMs) || 15000) + 5000);
const needJoinOf = (cfg, seats) => Math.min(Math.max(1, cfg.minJoin | 0), seats);
// -> { go, code, reason }
export function kGate({ cfg, leaderOk, leaderWhy = null, present, seats, lobbyEndAt, now, requireJoin }) {
  if (cfg.publicOnly && !leaderOk) return { go: false, code: 'leader', reason: leaderWhy || 'no public leader' };
  if (cfg.presenceGate) {
    const need = needJoinOf(cfg, seats);
    if (present >= need) return { go: true, code: null, reason: null };
    const wait = Number.isInteger(cfg.kJoinWaitMs) ? cfg.kJoinWaitMs : cfg.joinWaitMs;
    if (requireJoin && Number.isFinite(lobbyEndAt) && now - lobbyEndAt >= wait) return { go: true, code: 'join-wait-over', reason: 'players connected ' + present + '/' + need + ', join wait over (no-join seats are refunded in R)' };
    return { go: false, code: 'presence', reason: 'players connected ' + present + '/' + need };
  }
  return { go: true, code: null, reason: null };
}
// view while K is held (display only): no startAt, a stable reason; stalled after stallMs past the lobby end
export function heldView({ held, lobbyEndAt, now, deadline = null, stallMs = STALL_MS_DEFAULT }) {
  if (!held) return null;
  const since = held.since || lobbyEndAt, stalled = Number.isFinite(lobbyEndAt) && now - lobbyEndAt >= stallMs;
  return { kHeld: { code: held.code, reason: held.reason, since, stalled, ...(stalled && Number.isInteger(deadline) ? { refundAtLedger: deadline + 1 } : {}) } };
}
