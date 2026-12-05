// t1781u: smooth remote-ship motion under bursty/jittery packet arrival.
// Old updatePeers() exp-chased the LAST received position (k=10/s) with no velocity: any arrival gap >~150 ms made the
// remote ship decelerate and stop in world space, and the next (bunched) packet made it lurch forward ("halt → teleport").
// Here: dead reckoning with a velocity estimated over a ≥250 ms window of arrivals (robust to bunched packets),
// feed-forward motion along that velocity, bounded extrapolation (EXTRAP_MAX) and a soft error correction toward
// the predicted pose. Pure module: no THREE/DOM; torus via C.wdelta/C.wrap. Visual only — no effect on server authority,
// hitboxes, plasma or damage (the server sweeps against its own positions).
export const PM = Object.freeze({
  EXTRAP_MAX: 0.6,   // s: keep moving along the last velocity this long without a packet, then hold
  VEL_WIN: 0.25,     // s: min arrival span for the velocity chord (several 100 ms packets → bunching averages out)
  VEL_WIN_MAX: 1.2,  // s: ignore older samples
  VEL_MIN_SPAN: 0.06,// s: floor for a short chord (just after spawn)
  CORR: 7,           // 1/s: error correction rate toward the predicted pose
  CORR_BACK: 2.5,    // 1/s: same, when the correction points against the motion
  ROT: 10,           // 1/s: yaw/pitch chase (same as before)
  SNAP: 1200,        // world units: larger error = respawn/handover → snap
  VMAX: 4000,        // world units/s: sanity cap on the estimated velocity
  HIST: 16,
});
const wd = (C, a, b) => (C && C.wdelta ? C.wdelta(a, b) : b - a);
const wr = (C, v) => (C && C.wrap ? C.wrap(v) : v);
// Feed a received position. t = arrival time in seconds (performance.now()/1000).
export function pmSample(p, m, t, C) {
  let s = p.pm;
  if (!s || p.pmReset) { s = p.pm = { h: [], vx: 0, vy: 0, vz: 0, lt: t, lx: m.x, ly: m.y, lz: m.z }; p.pmReset = false; }
  const h = s.h;
  if (h.length && t < h[h.length - 1].t) h.length = 0;   // monotonic guard
  h.push({ t, x: m.x, y: m.y, z: m.z });
  while (h.length > PM.HIST || (h.length > 2 && t - h[0].t > PM.VEL_WIN_MAX)) h.shift();
  // newest sample at least VEL_WIN old; else the oldest one if it spans ≥ VEL_MIN_SPAN; else keep previous velocity
  let s0 = null;
  for (let i = h.length - 2; i >= 0; i--) if (t - h[i].t >= PM.VEL_WIN) { s0 = h[i]; break; }
  if (!s0 && h.length > 1 && t - h[0].t >= PM.VEL_MIN_SPAN) s0 = h[0];
  if (s0) {
    const e = t - s0.t; let vx = wd(C, s0.x, m.x) / e, vy = wd(C, s0.y, m.y) / e, vz = (m.z - s0.z) / e;
    const v = Math.hypot(vx, vy, vz); if (v > PM.VMAX) { vx *= PM.VMAX / v; vy *= PM.VMAX / v; vz *= PM.VMAX / v; }
    s.vx = vx; s.vy = vy; s.vz = vz;
  }
  s.lt = t; s.lx = m.x; s.ly = m.y; s.lz = m.z;
  return s;
}
// Predicted pose at time t (bounded extrapolation from the last sample).
export function pmPredict(s, t, C) {
  const e = Math.max(0, Math.min(PM.EXTRAP_MAX, t - s.lt));
  return { x: wr(C, s.lx + s.vx * e), y: wr(C, s.ly + s.vy * e), z: s.lz + s.vz * e, moving: t - s.lt < PM.EXTRAP_MAX };
}
// Advance the rendered pose p.x/y/z by dt toward the prediction. Returns true if it snapped.
export function pmStep(p, dt, t, C) {
  const s = p.pm; if (!s) return false;
  const T = pmPredict(s, t, C);
  let ex = wd(C, p.x, T.x), ey = wd(C, p.y, T.y), ez = T.z - p.z;
  if (Math.hypot(ex, ey, ez) > PM.SNAP) { p.x = T.x; p.y = T.y; p.z = T.z; return true; }
  if (T.moving) { p.x += s.vx * dt; p.y += s.vy * dt; p.z += s.vz * dt; ex -= s.vx * dt; ey -= s.vy * dt; ez -= s.vz * dt; }   // feed-forward: no lag, no halt
  // pulling BACK against the motion (prediction overshot during a gap) is done gently, so the ship eases instead of braking
  const back = T.moving && ex * s.vx + ey * s.vy + ez * s.vz < 0, k = 1 - Math.exp(-(back ? PM.CORR_BACK : PM.CORR) * dt);
  p.x = wr(C, p.x + ex * k); p.y = wr(C, p.y + ey * k); p.z += ez * k;
  return false;
}
