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
  BUF: 0.11,         // s: t2350 render delay: ships are shown 110 ms in the past, interpolated between real samples (no extrapolation jitter)
});
const wd = (C, a, b) => (C && C.wdelta ? C.wdelta(a, b) : b - a);
const wr = (C, v) => (C && C.wrap ? C.wrap(v) : v);
// Feed a received position. t = arrival time in seconds (performance.now()/1000).
export function pmSample(p, m, t, C) {
  let s = p.pm;
  if (!s || p.pmReset) { s = p.pm = { h: [], vx: 0, vy: 0, vz: 0, lt: t, lx: m.x, ly: m.y, lz: m.z }; p.pmReset = false; }
  const h = s.h;
  if (h.length && t < h[h.length - 1].t) h.length = 0;   // monotonic guard
  h.push({ t, x: m.x, y: m.y, z: m.z, yaw: Number.isFinite(m.yaw) ? m.yaw : null, pitch: Number.isFinite(m.pitch) ? m.pitch : null });
  while (h.length > PM.HIST || (h.length > 2 && t - h[0].t > PM.VEL_WIN_MAX)) h.shift();
  // newest sample at least VEL_WIN old; else the oldest one if it spans ≥ VEL_MIN_SPAN; else keep previous velocity
  let s0 = null;
  for (let i = h.length - 2; i >= 0; i--) if (t - h[i].t >= PM.VEL_WIN) { s0 = h[i]; break; }
  if (!s0 && h.length > 1 && t - h[0].t >= PM.VEL_MIN_SPAN) s0 = h[0];
  // t2283 smooth: the node's 'pstate' rows carry the SERVER velocity (svx/svy/svz) -> use it directly (no chord estimate, no lag)
  // t3048 (was t2808) bug 2: the server velocity is THE velocity once seen: a per-input 'peer' message (position, no velocity) still feeds the
  // position history but never replaces it with a chord estimate (the two sources alternated -> speed flicker, rubber-band).
  // The chord estimate stays only for a feed that never sends server velocity (old nodes).
  if (Number.isFinite(m.svx) && Number.isFinite(m.svy) && Number.isFinite(m.svz)) {
    let vx = m.svx, vy = m.svy, vz = m.svz; const v = Math.hypot(vx, vy, vz); if (v > PM.VMAX) { vx *= PM.VMAX / v; vy *= PM.VMAX / v; vz *= PM.VMAX / v; }
    s.vx = vx; s.vy = vy; s.vz = vz; s.srv = true; s0 = null;
  } else if (s.srv) s0 = null;
  if (s0) {
    const e = t - s0.t; let vx = wd(C, s0.x, m.x) / e, vy = wd(C, s0.y, m.y) / e, vz = (m.z - s0.z) / e;
    const v = Math.hypot(vx, vy, vz); if (v > PM.VMAX) { vx *= PM.VMAX / v; vy *= PM.VMAX / v; vz *= PM.VMAX / v; }
    s.vx = vx; s.vy = vy; s.vz = vz;
  }
  s.lt = t; s.lx = m.x; s.ly = m.y; s.lz = m.z;
  return s;
}
// t3048 (was t2808) bug 2: shortest-arc angle helpers (heading comes from the SAME delayed sample as the position)
const TAU = Math.PI * 2;
export const angDelta = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
const angLerp = (a, b, f) => a == null ? b : b == null ? a : a + angDelta(a, b) * f;
const lastAng = (h, k) => { for (let i = h.length - 1; i >= 0; i--) if (h[i][k] != null) return h[i][k]; return null; };
// Predicted pose at time t (bounded extrapolation from the last sample). yaw/pitch: of the same (delayed) instant as x/y/z, null if never sent.
export function pmPredict(s, t, C) {
  const tt = t - PM.BUF, h = s.h;
  if (h && h.length >= 2 && tt < h[h.length - 1].t) {   // t2350: inside the sample history -> interpolate
    if (tt <= h[0].t) return { x: h[0].x, y: h[0].y, z: h[0].z, yaw: h[0].yaw, pitch: h[0].pitch, moving: true };
    for (let i = h.length - 2; i >= 0; i--) if (h[i].t <= tt) { const a = h[i], b = h[i + 1], f = (tt - a.t) / Math.max(1e-6, b.t - a.t);
      return { x: wr(C, a.x + wd(C, a.x, b.x) * f), y: wr(C, a.y + wd(C, a.y, b.y) * f), z: a.z + (b.z - a.z) * f, yaw: angLerp(a.yaw, b.yaw, f), pitch: angLerp(a.pitch, b.pitch, f), moving: true }; }
  }
  const e = Math.max(0, Math.min(PM.EXTRAP_MAX, tt - s.lt));
  return { x: wr(C, s.lx + s.vx * e), y: wr(C, s.ly + s.vy * e), z: s.lz + s.vz * e, yaw: h ? lastAng(h, 'yaw') : null, pitch: h ? lastAng(h, 'pitch') : null, moving: tt - s.lt < PM.EXTRAP_MAX };
}
// Advance the rendered pose p.x/y/z by dt toward the prediction. Returns true if it snapped.
export function pmStep(p, dt, t, C) {
  const s = p.pm; if (!s) return false;
  const T = pmPredict(s, t, C);
  p.pmYaw = T.yaw; p.pmPitch = T.pitch;   // t3048 (was t2808) bug 2: heading of the shown (delayed) instant; updatePeers turns toward it
  let ex = wd(C, p.x, T.x), ey = wd(C, p.y, T.y), ez = T.z - p.z;
  if (Math.hypot(ex, ey, ez) > PM.SNAP) { p.x = T.x; p.y = T.y; p.z = T.z; return true; }
  if (T.moving) { p.x += s.vx * dt; p.y += s.vy * dt; p.z += s.vz * dt; ex -= s.vx * dt; ey -= s.vy * dt; ez -= s.vz * dt; }   // feed-forward: no lag, no halt
  // pulling BACK against the motion (prediction overshot during a gap) is done gently, so the ship eases instead of braking
  const back = T.moving && ex * s.vx + ey * s.vy + ez * s.vz < 0, k = 1 - Math.exp(-(back ? PM.CORR_BACK : PM.CORR) * dt);
  p.x = wr(C, p.x + ex * k); p.y = wr(C, p.y + ey * k); p.z += ez * k;
  return false;
}
