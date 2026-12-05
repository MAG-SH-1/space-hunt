// t1364u/t1430u/t1435u: колёсико мыши — масштаб обзора от корабля. 1.0 = дистанция по умолчанию;
// минимум 0.3 = подъехать на 70%; максимум 1.5 = отъехать на 50%. Шаг 0.1 и плавность как в t1364/t1430.
// Ближе 0.3 нельзя. У длинных корпусов камера сама отступает, чтобы near-plane (0.5) не резал сетку.
// Только сессия (без сохранения). Чистые функции — для node-теста.
export const CAM_ZOOM_DEFAULT = 1, CAM_ZOOM_MIN = 0.3, CAM_ZOOM_MAX = 1.5, CAM_ZOOM_NOTCH = 0.1, CAM_ZOOM_RATE = 10;
export const CAM_NEAR = 0.5, CAM_CLEAR_PAD = 0.2, CAM_PUSH_MAX = 8;
export const clampZoom = z => Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, Number.isFinite(+z) ? +z : CAM_ZOOM_DEFAULT));
// deltaY > 0 (колесо на себя) — дальше; < 0 — ближе. Щелчок колеса ≈ 100 px → ±0.1; тачпад — плавно.
export function wheelZoom(z, deltaY, deltaMode = 0) {
  const px = (+deltaY || 0) * (deltaMode === 1 ? 33 : deltaMode === 2 ? 400 : 1);
  const n = Math.max(-3, Math.min(3, px / 100));
  return clampZoom(clampZoom(z) + n * CAM_ZOOM_NOTCH);
}
// плавный подъезд к цели (экспонента, без перелёта)
export function smoothZoom(cur, target, dt) {
  const t = clampZoom(target), c = clampZoom(cur), k = 1 - Math.exp(-CAM_ZOOM_RATE * Math.max(0, +dt || 0));
  const v = c + (t - c) * k; return Math.abs(v - t) < 1e-4 ? t : clampZoom(v);
}

function viewDepth(p, look, v) {
  const dx = look.x - p.x, dy = look.y - p.y, dz = look.z - p.z;
  const L = Math.hypot(dx, dy, dz) || 1;
  return ((v.x - p.x) * dx + (v.y - p.y) * dy + (v.z - p.z) * dz) / L;
}
function insideBox(p, mn, mx) {
  return p.x >= mn.x && p.x <= mx.x && p.y >= mn.y && p.y <= mx.y && p.z >= mn.z && p.z <= mx.z;
}
// расстояние от точки до AABB (0, если внутри). В локальных осях корпуса.
export function distToBox(p, mn, mx) {
  const dx = Math.max(mn.x - p.x, 0, p.x - mx.x);
  const dy = Math.max(mn.y - p.y, 0, p.y - mx.y);
  const dz = Math.max(mn.z - p.z, 0, p.z - mx.z);
  return Math.hypot(dx, dy, dz);
}
export function cameraNeedsClear(p, look, corners, localCam, boxMin, boxMax, near = CAM_NEAR, pad = CAM_CLEAR_PAD) {
  const lim = near + pad;
  // точка камеры должна быть не ближе near+pad к коробке корпуса — иначе near-plane режет крышу/корму, даже если 8 углов уже далеко.
  if (localCam && boxMin && boxMax && distToBox(localCam, boxMin, boxMax) < lim) return true;
  for (let i = 0; i < corners.length; i++) {
    const d = viewDepth(p, look, corners[i]);
    if (d >= 0 && d < lim) return true;
  }
  return false;
}
function scaleFrom(origin, p, s) {
  return { x: origin.x + (p.x - origin.x) * s, y: origin.y + (p.y - origin.y) * s, z: origin.z + (p.z - origin.z) * s };
}
// Если камера внутри корпуса или near-plane режет сетку — отодвинуть вдоль (камера − корабль).
// scale=1 значит двигать не нужно. look здесь не масштабируем: keepCamOutOfHull при scale>1
// сам пересчитывает точку взгляда тем же множителем, чтобы кадр оставался как у follow-камеры.
export function pushCameraClear(p, look, origin, corners, localCam, boxMin, boxMax, near = CAM_NEAR, pad = CAM_CLEAR_PAD, maxScale = CAM_PUSH_MAX) {
  if (!cameraNeedsClear(p, look, corners, localCam, boxMin, boxMax, near, pad)) {
    return { x: p.x, y: p.y, z: p.z, scale: 1 };
  }
  const at = s => {
    const pos = scaleFrom(origin, p, s);
    const loc = localCam ? { x: localCam.x * s, y: localCam.y * s, z: localCam.z * s } : null;
    // look масштабируется вместе с камерой: кадр как у follow-камеры на зуме camZoom*s
    const lookS = scaleFrom(origin, look, s);
    return cameraNeedsClear(pos, lookS, corners, loc, boxMin, boxMax, near, pad);
  };
  if (at(maxScale)) {
    const pos = scaleFrom(origin, p, maxScale);
    return { x: pos.x, y: pos.y, z: pos.z, scale: maxScale };
  }
  let lo = 1, hi = maxScale;
  for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (at(mid)) lo = mid; else hi = mid; }
  const pos = scaleFrom(origin, p, hi);
  return { x: pos.x, y: pos.y, z: pos.z, scale: hi };
}

// Масштаб взгляда тем же множителем, что и камеры (от origin).
export function scaleLook(look, origin, s) {
  return scaleFrom(origin, look, s);
}
