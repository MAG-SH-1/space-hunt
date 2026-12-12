// t2803: the ONE unload path while online. main.js unloadCargo -> start(coins): send {t:'unload'}, wait for 'unloaded' / 'unloadDenied' (~1.2 s),
//   resend once (idempotent: the node answers 'empty' the second time), then tell the player ("Unload not delivered").
//   Replaces the old fire-and-forget netSend: a lost unload (socket blip, leader switch, an older node that answers nothing) is never silent.
export const UNLOAD_ACK_MS = 1200;
// node 'unloadDenied' why -> catalog key. Unknown codes are shown as "Unload refused: <code>".
const KNOWN = Object.freeze({ dock: 'm0415', empty: 'm0043', ended: 'unload.ended', phase: 'unload.phase', role: 'unload.role', 'not-joined': 'unload.notJoined' });   // node codes: role, phase, dock, empty, ended, not-joined
const tr = (k, p) => globalThis.SpaceHuntI18n.t(k, p);
// why == null -> the unload got no answer at all.
export function unloadDenyText(why, t = tr) {
  if (why == null) return t('unload.lost');
  const w = String(why);
  if (Object.prototype.hasOwnProperty.call(KNOWN, w)) return t(KNOWN[w]);
  return t('unload.refused', { p0: w.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 24) || '?' });
}
// send(msg): netSend. onLost(): no answer after the resend. settle() on 'unloaded' / 'unloadDenied' -> { pending, resent }.
export function createUnloadAck({ send, onLost, ms = UNLOAD_ACK_MS, setTimer = (f, d) => setTimeout(f, d), clearTimer = id => clearTimeout(id) } = {}) {
  let msg = null, tries = 0, timer = null;
  const arm = () => { timer = setTimer(() => { timer = null; if (!msg) return; if (tries < 2) { tries++; send(msg); arm(); } else { msg = null; try { onLost && onLost(); } catch (_) {} } }, ms); };
  return {
    start(coins) { if (msg) return false; msg = { t: 'unload', coins }; tries = 1; send(msg); arm(); return true; },
    settle() { const r = { pending: !!msg, resent: tries > 1 }; if (timer != null) clearTimer(timer); timer = null; msg = null; tries = 0; return r; },
    pending: () => !!msg,
  };
}
