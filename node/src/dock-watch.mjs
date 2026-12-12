// t2300 (display only): background dock poll on the cluster nodes (DO dock-registry poll, observer part only).
// Every pollMs (default 5 min, only while no hunt runs) it reads the public Odin starmap (mode=funding) and compares its ravens with
// the docks of the CLUSTER hunt map. Result goes to /health (api.docks) and /api/dock-watch. It never changes the hunt map:
// the map is part of every node's deterministic world (state hash); a new dock on the cluster needs a signed map/payload change.
export const ODIN_STARMAP = 'https://odinseyes.io/api/registry/starmap?mode=funding';
export function createDockWatch({ mapDocks, url = ODIN_STARMAP, fetchImpl = globalThis.fetch, pollMs = 5 * 60_000, bootMs = 15_000, idle = () => true, now = () => Date.now(), log = () => {} }) {
  const st = { ok: false, at: null, mapDocks: 0, upstreamRavens: 0, notOnMap: [], onMapNotUpstream: 0, polls: 0, fails: 0, err: null };
  let timer = null, stopped = true, live = { vig: new Map(), names: new Map(), at: null };
  async function pollOnce() {
    const docks = mapDocks(); st.mapDocks = docks.size;
    try {
      const r = await fetchImpl(url, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'space-hunt-cluster' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); const up = new Set((j.nodes || []).filter(n => n && n.type === 'raven' && typeof n.address === 'string').map(n => n.address));
      { const vig = new Map(), names = new Map(); for (const n of j.nodes || []) if (n && n.type === 'raven' && typeof n.address === 'string') { if (Number.isFinite(+n.vig)) vig.set(n.address, Math.max(0, Math.round(+n.vig))); if (typeof n.name === 'string' && n.name) names.set(n.address, n.name.slice(0, 64)); }
        live = { vig, names, at: new Date(now()).toISOString() }; }   // t2835 items 7+8: live Vigilance + registry names (display only)
      st.upstreamRavens = up.size; st.notOnMap = [...up].filter(a => !docks.has(a)).sort().slice(0, 100); st.onMapNotUpstream = [...docks].filter(a => !up.has(a)).length;
      st.ok = true; st.err = null; st.at = new Date(now()).toISOString(); st.polls++;
    } catch (e) { st.fails++; st.ok = false; st.err = String((e && e.message) || e).slice(0, 80); }
    return st;
  }
  const schedule = ms => { if (stopped) return; timer = setTimeout(async () => { if (idle()) await pollOnce(); schedule(st.fails && !st.ok ? Math.min(pollMs * 4, pollMs * 2 ** Math.min(st.fails, 2)) : pollMs); }, ms); timer.unref && timer.unref(); };
  return { pollOnce, start() { if (!stopped) return this; stopped = false; schedule(bootMs); return this; }, stop() { stopped = true; clearTimeout(timer); },
    status: () => ({ ...st, notOnMapCount: st.notOnMap.length }), live: () => live, isUpstream: a => st.notOnMap.includes(a) };
}
