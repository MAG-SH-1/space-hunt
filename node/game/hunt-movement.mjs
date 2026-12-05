// t2370: movement envelope with a longer burst allowance. NEW overlay file; game/live/hunt-authority.mjs is NOT replaced.
// Same rules as hunt-authority.movement() (accept/reject, anchor, credit, velocity track) EXCEPT the credit cap:
//   old jitter = vmax*0.25 + 60 (about 276 u at x1): five bunched states (stall, TCP burst, leader tick lag) at boost speed were rejected, every
//   rejected state sent a 'correction' back to the stale anchor, and the client snapped back by up to ~1500 u.
//   new jitter = vmax*CREDIT_S + 60 (CREDIT_S = 1.0 s of top speed). Hard cap vmax*4+100 and the refill rate vmax/s are unchanged,
//   so the long-run speed limit is identical; only a one-second burst is tolerated.
// out (optional object) receives { d, allowed } on a reject, for the correction event / correctionRing.
import { newAuthority, noteRisk, finite, speedLimit, VEL_WIN_MIN, VEL_WIN_SHORT, VEL_WIN_MAX, VEL_TRACK } from './live/hunt-authority.mjs';
export const CREDIT_S = 1.0;
export function movement(p, m, { C, stats, now, pinned = false, log = () => {}, out = null }) {
  const a = p.authority || newAuthority(p, now);
  if (![m.x, m.y, m.z, m.yaw, m.pitch].every(finite) || Math.abs(m.x) > C.L * 2 || Math.abs(m.y) > C.L * 2 || Math.abs(m.z) > C.Z_SOFT + 3000 || Math.abs(m.pitch) > Math.PI / 2 + .1 || Math.abs(m.yaw) > 1e6) { noteRisk(p, 'invalid-position', 3, now, log); if (out) { out.d = null; out.allowed = null; } return false; }
  const dt = Math.max(0, now - a.at), vmax = speedLimit(p, stats, C.SPECTATOR_SPEED);
  const available = Math.min(vmax * 4 + 100, a.credit + vmax * dt / 1000), jitter = vmax * CREDIT_S + 60; a.at = now;
  const distance = Math.hypot(C.wdelta(a.anchor.x, m.x), C.wdelta(a.anchor.y, m.y), m.z - a.anchor.z);
  if ((pinned && distance > 2) || distance > available + 1) {
    a.credit = Math.min(jitter, available); noteRisk(p, 'movement-envelope', distance > vmax * 5 ? 3 : .5, now, log, { observed: Math.round(distance), allowed: Math.round(available) });
    if (out) { out.d = Math.round(distance); out.allowed = Math.round(available); } return false;
  }
  a.credit = Math.min(jitter, Math.max(0, available - distance));
  a.anchor = { x: C.wrap(m.x), y: C.wrap(m.y), z: m.z }; Object.assign(p, a.anchor, { yaw: m.yaw, pitch: m.pitch });
  shipVelocity(a, C, vmax, now); return true;
}
// verbatim copy of hunt-authority.shipVelocity (not exported there)
function shipVelocity(a, C, vmax, now) {
  let h = Array.isArray(a.track) ? a.track : (a.track = []); if (h.length && h.at(-1).t > now) h.length = 0;
  const s1 = { t: now, x: a.anchor.x, y: a.anchor.y, z: a.anchor.z }; h.push(s1);
  while (h.length > VEL_TRACK || (h.length > 2 && now - h[1].t > VEL_WIN_MAX)) h.shift();
  let s0 = null;
  for (let i = h.length - 2; i >= 0; i--) { const sp = now - h[i].t; if (sp >= VEL_WIN_MIN && sp <= VEL_WIN_MAX) { s0 = h[i]; break; } }
  if (!s0) for (let i = 0; i < h.length - 1; i++) { const sp = now - h[i].t; if (sp >= VEL_WIN_SHORT && sp < VEL_WIN_MIN) { s0 = h[i]; break; } }
  if (!s0 && h.length > 1 && now - h[0].t > VEL_WIN_MAX) s0 = h[0];
  if (!s0) return;
  const e = (now - s0.t) / 1000; let vx = C.wdelta(s0.x, s1.x) / e, vy = C.wdelta(s0.y, s1.y) / e, vz = (s1.z - s0.z) / e; const mm = Math.hypot(vx, vy, vz);
  if (mm > vmax) { vx *= vmax / mm; vy *= vmax / mm; vz *= vmax / mm; }
  a.vx = vx; a.vy = vy; a.vz = vz;
}
