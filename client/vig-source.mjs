// t2802 items 7-8: ONE Vigilance source for the dock card, the vig spheres, the target info and the home list.
// Live: GET /api/starmap?mode=funding (CONTRACTS §8: nodes[{address,type,vig:int>=0,...}], vigAt, _vigStale). Every value is checked
// (r-address, finite number >= 0) before use. A cluster without the route (501 not-on-cluster-yet / 404) or an unreadable answer keeps the
// world node's own vig, exactly as before, and is asked again only every 30 min (no request storm, no thrown errors).
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const VIG_EVERY_MS = 5 * 60 * 1000, VIG_ABSENT_MS = 30 * 60 * 1000;
export function parseStarmapVig(j) {
  if (!j || typeof j !== 'object' || j.ok === false || !Array.isArray(j.nodes)) return null;
  const vig = new Map();
  for (const n of j.nodes) if (n && n.type === 'raven' && typeof n.address === 'string' && R_ADDR.test(n.address) && typeof n.vig === 'number' && Number.isFinite(n.vig) && n.vig >= 0) vig.set(n.address, Math.round(n.vig));
  return vig.size ? { vig, stale: j._vigStale === true, at: typeof j.vigAt === 'string' ? j.vigAt.slice(0, 40) : null } : null;
}
export function createVigSource({ fetcher = (...a) => globalThis.fetch(...a), later = (f, ms) => setTimeout(f, ms), onChange = null } = {}) {
  let live = null, started = false;
  async function load() {
    try {
      const r = await fetcher('/api/starmap?mode=funding', { cache: 'no-store' });
      if (r.status === 501 || r.status === 404) return 'absent';
      if (!r.ok) return 'error';
      const p = parseStarmapVig(await r.json()); if (!p) return 'error';
      live = p; if (onChange) { try { onChange(); } catch (_) {} } return 'live';
    } catch (_) { return 'error'; }
  }
  const world = n => (n.vig === null || n.vig === undefined || n.vig === '' || !Number.isFinite(+n.vig)) ? null : Math.max(0, Math.round(+n.vig));
  function vigOf(n) { if (!n || n.type === 'eye') return null; const v = live && live.vig.get(n.address); return v != null ? v : world(n); }
  function start(firstMs = 4000) { if (started) return; started = true; const tick = async () => { const s = await load(); later(tick, s === 'absent' ? VIG_ABSENT_MS : VIG_EVERY_MS); }; later(tick, firstMs); }
  return { load, vigOf, start, info: () => live ? { size: live.vig.size, stale: live.stale, at: live.at } : null };
}
