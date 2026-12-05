import '../locales/runtime.js';
// t1120: no client cache may declare a dock ready. Identity includes the session, not address alone.
export async function fetchPlayerDock(auth, mode, fetcher = fetch) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 12000);
  try {
    const q = new URLSearchParams({ address: auth.address, sid: auth.sid || '', mode });
    const r = await fetcher('/api/player-dock?' + q, { cache: 'no-store', signal: ac.signal });
    if (!r.ok) throw new Error(r.status === 401 ? 'auth-required' : 'dock-unavailable');
    const j = await r.json();
    if (j.address !== auth.address || !['ready','pending','next-hunt'].includes(j.state) || (j.state === 'ready' && (j.node?.address !== auth.address || j.node.type !== 'raven')))
      throw new Error('invalid-dock-response');
    return j;
  } finally { clearTimeout(timer); }
}
export const dockView = state => ({
  pending: { title: globalThis.SpaceHuntI18n.t("m0760"), status: globalThis.SpaceHuntI18n.t("m0761"), ready: false },
  ready: { title: globalThis.SpaceHuntI18n.t("m0762"), status: globalThis.SpaceHuntI18n.t("m0763"), ready: true },
  'next-hunt': { title: globalThis.SpaceHuntI18n.t("m0764"), status: globalThis.SpaceHuntI18n.t("m0765"), ready: false },
  error: { title: globalThis.SpaceHuntI18n.t("m0766"), status: globalThis.SpaceHuntI18n.t("m0767"), ready: false },
}[state] || { title: globalThis.SpaceHuntI18n.t("m0725"), status: globalThis.SpaceHuntI18n.t("m0768"), ready: false });

// Small state machine, injectable for isolated tests (no browser/game/auth bypass).
export function watchDock({ read, isCurrent, render, later = setTimeout, cancel = clearTimeout, now = Date.now, limitMs = 20000 }) {
  let timer = null, stopped = false, generation = 0, started = now();
  const active = g => !stopped && g === generation && isCurrent();
  async function poll(g) {
    if (!active(g)) return;
    let result;
    try { result = await read(); }
    catch (_) { if (active(g)) render({ state: 'error' }); return; }
    if (!active(g)) return;
    render(result);
    if (result.state === 'ready') return;
    if (now() - started >= limitMs) {
      if (result.state !== 'next-hunt') render({ state: 'error' });
      return;
    }
    timer = later(() => poll(g), 1200);
  }
  return {
    start() { if (timer != null) cancel(timer); stopped = false; started = now(); render({ state: 'pending' }); void poll(++generation); },
    stop() { stopped = true; generation++; if (timer != null) cancel(timer); },
  };
}
