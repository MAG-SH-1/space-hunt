// t1509u: touch-only soft aim cone, lead-lock helpers, and the server nose-angle clamp.
// Pure math — safe to import from hunt-combat and from the browser. Never trusts a client platform flag.

export const ASSIST_CONE = 8 * Math.PI / 180;
export const ASSIST_BLEND = 0.75;
export const LOCK_CONE = 25 * Math.PI / 180;
export const LOCK_BREAK = (90 + 45) * Math.PI / 180; // nose angle > 135° = more than 45° behind
export const TURN_ASSIST = 15 * Math.PI / 180;       // was ~0.55 rad (~31.5°) in t1056u
export const R_HIT_DEFAULT = 1200;

// Measured (CROSS_Y=0.38, fov 65°): typical idle 6.5°, move 8.5°, boost 12.3°,
// boost+strafe lag up to ~17.5°. 12° would reject normal mouse boost shots — use 20°.
export const BASE_SLACK = 20 * Math.PI / 180;
// Eligible touch without a lock is covered by slack+8° (=28°). Lock lead at the
// edge of the 25° cone plus cruise ~25° is ~50°; 30° would clip those shots.
export const TOUCH_FIRE_MAX = BASE_SLACK + ASSIST_CONE;
export const TOUCH_LOCK_MAX = 50 * Math.PI / 180;

export function hypot3(x, y, z) { return Math.hypot(x, y, z); }

export function norm3(x, y, z) {
  const L = hypot3(x, y, z);
  if (!L) return { x: 0, y: 0, z: 0, L: 0 };
  return { x: x / L, y: y / L, z: z / L, L };
}

export function noseFwd(yaw, pitch) {
  const cp = Math.cos(pitch || 0);
  return { x: Math.cos(yaw || 0) * cp, y: -Math.sin(yaw || 0) * cp, z: Math.sin(pitch || 0) };
}

export function angleBetween(a, b) {
  const da = hypot3(a.x, a.y, a.z), db = hypot3(b.x, b.y, b.z);
  if (da < 1e-9 || db < 1e-9) return Math.PI;
  const c = Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y + a.z * b.z) / (da * db)));
  return Math.acos(c);
}

function rotateToward(from, to, maxAngle) {
  const a = norm3(from.x, from.y, from.z), b = norm3(to.x, to.y, to.z);
  if (!a.L || !b.L) return { x: a.x, y: a.y, z: a.z };
  const ang = angleBetween(a, b);
  if (ang <= 1e-6) return { x: a.x, y: a.y, z: a.z };
  if (ang <= maxAngle) return { x: b.x, y: b.y, z: b.z };
  // 180°: slerp is undefined (sin π = 0); step off the nose on a stable perpendicular.
  if (ang > Math.PI - 1e-6) {
    const px = Math.abs(a.x) < 0.9 ? 1 : 0, py = Math.abs(a.x) < 0.9 ? 0 : 1;
    const p = norm3(a.y * 0 - a.z * py, a.z * px - a.x * 0, a.x * py - a.y * px);
    const c = Math.cos(maxAngle), s = Math.sin(maxAngle);
    return norm3(a.x * c + p.x * s, a.y * c + p.y * s, a.z * c + p.z * s);
  }
  const t = maxAngle / ang;
  const s0 = Math.sin((1 - t) * ang) / Math.sin(ang), s1 = Math.sin(t * ang) / Math.sin(ang);
  return norm3(a.x * s0 + b.x * s1, a.y * s0 + b.y * s1, a.z * s0 + b.z * s1);
}

/** Soft nudge of a shot dir toward a target dir if the target is inside the cone. */
export function nudgeDir(dir, targetDir, cone = ASSIST_CONE, blend = ASSIST_BLEND) {
  const a = norm3(dir.x, dir.y, dir.z), b = norm3(targetDir.x, targetDir.y, targetDir.z);
  if (!a.L || !b.L) return { x: a.x, y: a.y, z: a.z };
  const ang = angleBetween(a, b);
  if (ang > cone || ang < 1e-6) return { x: a.x, y: a.y, z: a.z };
  return rotateToward(a, b, ang * Math.max(0, Math.min(1, blend)));
}

/** Closest-in-angle target inside cone and range. rel(t) → {x,y,z} from shooter to target (already wrapped). */
export function pickConeTarget(dir, targets, { cone = ASSIST_CONE, range = R_HIT_DEFAULT, rel } = {}) {
  const d = norm3(dir.x, dir.y, dir.z);
  if (!d.L || !Array.isArray(targets)) return null;
  let best = null;
  for (const t of targets) {
    const r = rel ? rel(t) : t;
    if (!r) continue;
    const n = norm3(r.x, r.y, r.z);
    if (!n.L || n.L > range) continue;
    const ang = angleBetween(d, n);
    if (ang > cone) continue;
    if (!best || ang < best.ang - 1e-9 || (Math.abs(ang - best.ang) < 1e-9 && n.L < best.dist)) {
      best = { target: t, dir: { x: n.x, y: n.y, z: n.z }, ang, dist: n.L };
    }
  }
  return best;
}

/** One-iteration lead: aim at p + v * (dist / boltSpeed). Plasma still flies at boltSpeed. */
export function leadDir(from, target, vel, boltSpeed, wrapDelta) {
  const wd = wrapDelta || ((a, b) => b - a);
  const dx = wd(from.x, target.x), dy = wd(from.y, target.y), dz = (target.z - from.z);
  const dist = hypot3(dx, dy, dz);
  const spd = Number(boltSpeed);
  const t = (spd > 1 && dist > 0) ? dist / spd : 0;
  const vx = vel && Number.isFinite(vel.x) ? vel.x : 0;
  const vy = vel && Number.isFinite(vel.y) ? vel.y : 0;
  const vz = vel && Number.isFinite(vel.z) ? vel.z : 0;
  // refine once with the led distance
  const lx = dx + vx * t, ly = dy + vy * t, lz = dz + vz * t;
  const d2 = hypot3(lx, ly, lz);
  const t2 = (spd > 1 && d2 > 0) ? d2 / spd : t;
  return norm3(dx + vx * t2, dy + vy * t2, dz + vz * t2);
}

export function firePlatFromDevice(device) {
  return (device === 'phone' || device === 'tablet') ? 'touch' : 'mouse';
}

export function maxFireAngle({ eligible = false, locked = false } = {}) {
  if (!eligible) return BASE_SLACK;
  return locked ? TOUCH_LOCK_MAX : TOUCH_FIRE_MAX;
}

/** Clamp a shot direction to maxAngle from the ship's nose. Never rejects — always returns a unit dir. */
export function clampFireDir({ dx, dy, dz, yaw, pitch, maxAngle = BASE_SLACK } = {}) {
  const raw = norm3(Number(dx) || 0, Number(dy) || 0, Number(dz) || 0);
  const nose = noseFwd(yaw, pitch);
  if (!raw.L) return { dir: nose, clamped: true, angle: Math.PI, maxAngle };
  const angle = angleBetween(raw, nose);
  if (angle <= maxAngle + 1e-6) return { dir: { x: raw.x, y: raw.y, z: raw.z }, clamped: false, angle, maxAngle };
  const dir = rotateToward(nose, raw, maxAngle);
  return { dir: { x: dir.x, y: dir.y, z: dir.z }, clamped: true, angle, maxAngle };
}

export function lockStillValid({ from, target, yaw, pitch, range = R_HIT_DEFAULT, rel } = {}) {
  if (!target) return false;
  const r = rel ? rel(target) : { x: target.x - from.x, y: target.y - from.y, z: target.z - from.z };
  const n = norm3(r.x, r.y, r.z);
  if (!n.L || n.L > range) return false;
  const ang = angleBetween(noseFwd(yaw, pitch), n);
  return ang <= LOCK_BREAK;
}
