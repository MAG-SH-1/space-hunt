import '../locales/runtime.js';
// t1120: no client cache may declare a dock ready. Identity includes the session, not address alone.
// t2802 item 1: the node's dock answer (CONTRACTS §Temp-dock: GET /api/player-dock -> {address, hasRaven, dock:'baseline'|'temp'|'temp-eligible'|'none' (zp item 9, + canDock),
//   licence:true|false|null, slot, ledger}) is the dock truth. A node without the route (404 {error:'not-found'} / 501, or today's 401 with
//   no reason) -> the cluster map, exactly as before (mapDock). 401 with a reason never falls back: 'revoked' -> session-revoked, others -> error.
export function dockStateOf(j, address) {
  if (!j || typeof j !== 'object' || j.address !== address) throw new Error('invalid-dock-response');
  const ledger = Number.isInteger(j.ledger) && j.ledger > 0 ? j.ledger : null, licence = j.licence === true || j.licence === false ? j.licence : null;
  if (j.hasRaven === true && (j.dock === 'baseline' || j.dock === undefined)) return { state: 'ready', source: 'node', node: { address, type: 'raven' }, licence, ledger };
  if (j.dock === 'temp' || (j.dock === 'temp-eligible' && j.licence === true)) return { state: 'temp', source: 'node', slot: Number.isInteger(j.slot) && j.slot > 0 ? j.slot : null, licence, ledger };
  if (j.dock === 'none' && j.hasRaven === false) return { state: licence === null ? 'pending' : 'none', source: 'node', licence, ledger };
  throw new Error('invalid-dock-response');
}
export async function fetchPlayerDock(auth, mode, fetcher = fetch, { mapDock = null } = {}) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 12000);
  try {
    const q = new URLSearchParams({ address: auth.address, mode });
    const r = await fetcher('/api/player-dock?' + q, { cache: 'no-store', signal: ac.signal });
    if (r.status === 401) {   // t2802 v2: cwqehrzo 401 reason no-token|bad-token|revoked|expired = the route exists; no reason = today's nodes (no route)
      let j = null; try { j = await r.json(); } catch (_) {}
      const why = j && typeof j.reason === 'string' ? j.reason : null;
      if (why === 'revoked' || why === 'session-revoked') throw new Error('session-revoked');
      if (why) throw new Error('auth-required');
    }
    if (r.status === 401 || r.status === 404 || r.status === 501) {
      if (typeof mapDock === 'function' && mapDock(auth.address)) return { state: 'ready', source: 'map', node: { address: auth.address, type: 'raven' } };
      throw new Error(r.status === 401 ? 'auth-required' : 'dock-unavailable');
    }
    if (!r.ok) throw new Error('dock-unavailable');
    return dockStateOf(await r.json(), auth.address);
  } finally { clearTimeout(timer); }
}
export const dockView = state => ({
  pending: { title: globalThis.SpaceHuntI18n.t("m0760"), status: globalThis.SpaceHuntI18n.t("m0761"), ready: false },
  ready: { title: globalThis.SpaceHuntI18n.t("m0762"), status: globalThis.SpaceHuntI18n.t("m0763"), ready: true },
  temp: { title: globalThis.SpaceHuntI18n.t('dock.temp.title'), status: globalThis.SpaceHuntI18n.t('dock.temp.status'), ready: true },
  none: { title: globalThis.SpaceHuntI18n.t('dock.none.title'), status: globalThis.SpaceHuntI18n.t('dock.none.status'), ready: false },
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
    if (result.state === 'ready' || result.state === 'temp' || result.state === 'none') return;   // t2802: node answers that end the check
    if (now() - started >= limitMs) { render({ state: 'error' }); return; }
    timer = later(() => poll(g), 1200);
  }
  return {
    start() { if (timer != null) cancel(timer); stopped = false; started = now(); render({ state: 'pending' }); void poll(++generation); },
    stop() { stopped = true; generation++; if (timer != null) cancel(timer); },
  };
}
