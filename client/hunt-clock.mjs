// t2370: ONE clock helper for every hunt / lobby / verify display (HUD chip, hub bar, ticket/load modal) and for the cluster bridge.
// Rule: show the server's phase-left time (server leftMs minus the age of the answer); never add the extract minute in one place and not in another.
export const AGE_CAP_MS = 3000;   // never trust a wall-clock offset: only the measured network age of the answer, capped
export const ckLeft = (ck, nowMono) => ck ? Math.max(0, (+ck.left || 0) - (nowMono - (ck.at ?? nowMono))) : 0;
export const ageOf = (t0, t1) => Math.max(0, Math.min(AGE_CAP_MS, (t1 - t0) / 2));   // half the round trip
export const leftAfterAge = (leftMs, ageMs) => Math.max(0, (+leftMs || 0) - (ageMs || 0));
// hub bar / ticket modal for a running hunt = the same number as the HUD 'ДО КОНЦА' (hunt phase left, extraction NOT added)
export const huntShownMs = leftMs => Math.max(0, +leftMs || 0);
// the room view's clock for a phase: lobby -> cluster.leftMs (fixRoom), verify ('closed') -> cluster.verifyLeftMs, hunt -> leftMs
export function roomPhaseLeft(h) {
  if (!h) return 0; const c = h.cluster || {};
  if (h.phase === 'closed' || h.phase === 'verify') return Number.isFinite(+c.verifyLeftMs) ? Math.max(0, +c.verifyLeftMs) : 0;   // t2497 v7: the hub's root.fetch patch renames closed->verify before the bridge reads it
  return Math.max(0, +h.leftMs || 0);
}
// a poll answer: { phase, session, end } where end = wall-clock ms when the phase ends; re-send the phase message when it moved
export const clockPoint = (phase, session, leftMs, ageMs, nowWall) => ({ phase, session: session || null, end: nowWall + leftAfterAge(leftMs, ageMs), has: (+leftMs || 0) > 0 });
export function clockMoved(prev, next, tolMs = 1500) {
  if (!next) return false; if (!prev) return true;
  if (prev.phase !== next.phase || prev.session !== next.session) return true;
  if (next.has !== prev.has) return true;
  return next.has && Math.abs(next.end - prev.end) > tolMs;
}
