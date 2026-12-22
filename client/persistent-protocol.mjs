// Persistent sector client protocol (shevr-persistent-1) & canonical PS_MODE lifecycle controller.
// Loaded by main.js; inert until persistent mode is enabled on the cluster or ps-* messages arrive.
//   node -> client: ps-welcome, ps-state, ps-appear-list (variant 2 appearance events), ps-exit, ps-refused
//   client -> node: {t:'in', ops:[[address, {t:'ps', k:'move'|'loot'|'unload'|'dock'|'exit', ...}, sig]]}
export const PS_PROTOCOL = 'shevr-persistent-1';

export function createPersistentClient({ onAppear, onExit, onRefused, onWait, hud, hooks } = {}) {
  const st = { active: false, spectator: false, sid: null, state: null, you: null, timers: null, exit: null, refused: null, waiting: null, drawn: { treasures: new Map(), docks: '' } };
  const H = hooks || null;
  function reset() {
    st.active = false; st.spectator = false; st.sid = null; st.state = null; st.you = null;
    st.timers = null; st.exit = null; st.refused = null; st.waiting = null;
    st.drawn.treasures.clear(); st.drawn.docks = '';
  }
  function draw(m) {
    if (!H || !m) return;
    try {
      const seen = new Set();
      for (const t of m.treasures || []) {
        seen.add(t.address);
        const prev = st.drawn.treasures.get(t.address);
        if (prev && prev.coins === t.coins && prev.guards === t.guards && !!prev.jackpot === !!t.jackpot) continue;
        if (H.setTreasure(t) !== false) st.drawn.treasures.set(t.address, { coins: t.coins, guards: t.guards, jackpot: !!t.jackpot });   // t3051: a treasure the map could not place yet is retried on the next ps-state (never marked drawn)
      }
      for (const a of [...st.drawn.treasures.keys()]) if (!seen.has(a)) { H.clearTreasure(a); st.drawn.treasures.delete(a); }
      const dk = JSON.stringify([m.seed || null, (m.tempDocks || []).map(d => [d.address, d.x, d.y]).sort()]);
      if (dk !== st.drawn.docks && H.setMap) { st.drawn.docks = dk; st.drawn.treasures.clear(); void Promise.resolve(H.setMap(m.seed, m.tempDocks || [])).then(() => { st.drawn.treasures.clear(); if (st.state) draw(st.state); }); return; }
      if (dk !== st.drawn.docks) { st.drawn.docks = dk; H.setTempDocks(m.tempDocks || []); }
      const me = H.me();
      const others = new Set();
      for (const p of m.players || []) { if (p.address === me) continue; others.add(p.address); H.peer(p); }
      H.peersGone(others);
      if (Array.isArray(m.roamers)) H.roamers(m.roamers);
      if (m.you) H.you(m.you, st.timers, timerText(m.you));
    } catch (e) { try { console.warn('[ps] draw', e); } catch (_) {} }
  }
  function handle(m) {
    if (!m || typeof m.t !== 'string' || !m.t.startsWith('ps-')) return false;
    if (m.t === 'ps-welcome') { st.active = true; st.spectator = !!m.spectator; st.waiting = null; st.sid = m.sid ?? null; st.timers = m.timers || null; st.you = m.you || m.me || null; st.state = { ...m, you: st.you }; st.exit = null; st.drawn.treasures.clear(); st.drawn.docks = ''; if (H) H.welcome(m); draw(st.state); }
    else if (m.t === 'ps-state') { if (!st.active) return true; st.state = m; st.you = m.you || null; draw(m); if (hud && st.you) try { hud(st.you, st.timers); } catch (_) {} }
    else if (m.t === 'ps-appear') { try { onAppear && onAppear(m); } catch (_) {} if (H) try { H.appear(m); } catch (_) {} }
    else if (m.t === 'ps-appear-list') { for (const e of m.list || []) { try { onAppear && onAppear(e); } catch (_) {} if (H) try { H.appear(e); } catch (_) {} } }
    else if (m.t === 'ps-wait') { st.waiting = m; try { onWait && onWait(m); } catch (_) {} }
    else if (m.t === 'ps-exit') { st.exit = m; st.active = false; st.spectator = false; st.waiting = null; try { onExit && onExit(m); } catch (_) {} if (H) try { H.exit(m); } catch (_) {} }
    else if (m.t === 'ps-refused') { st.waiting = null; st.refused = m; try { onRefused && onRefused(m); } catch (_) {} }
    return true;
  }
  const input = (k, extra = {}) => ({ t: 'ps', k, ...extra });
  function translate(m) {
    if (!st.active || !m || typeof m.t !== 'string' || m.t === 'ps') return m;
    if (m.t === 'state') return Number.isFinite(m.x) ? input('move', { x: m.x, y: m.y, z: Number.isFinite(m.z) ? m.z : 0, ...(Number.isFinite(m.yaw) ? { yaw: m.yaw } : {}), ...(Number.isFinite(m.pitch) ? { pitch: m.pitch } : {}) }) : null;
    if (m.t === 'fire') return input('fire', { dx: m.dx, dy: m.dy, dz: m.dz, volleyIndex: m.volleyIndex, seq: m.seq });
    if (m.t === 'loot') return input('loot', { a: m.address });
    if (m.t === 'unload') return input('unload');
    if (m.t === 'dock') return input('dock');
    if (m.t === 'leave') return m.final ? input('exit') : null;
    if (m.t === 'guard-hit') return input('guard-hit', { a: m.address, i: Math.floor(+m.i) });
    if (m.t === 'roam-hit') return input('roam-hit', { i: Math.floor(+m.k), dmg: m.dmg });
    if (['clock', 'noop', 'guard-aggro'].includes(m.t)) return null;
    return m;
  }
  function timerText(you = st.you) {
    if (!you) return '';
    const s = Math.max(0, Math.ceil((you.leftMs || 0) / 1000)), mm = String(Math.floor(s / 60)).padStart(2, '0'), ss = String(s % 60).padStart(2, '0');
    return (you.state === 'extract' ? 'EXTRACT ' : '') + mm + ':' + ss;
  }
  return { state: st, handle, input, translate, timerText, reset };
}

// Canonical persistent-sector mode controller: single owner of persistent lifecycle transitions
// (enter -> sync -> leave -> reset) and legacy round suppression (no huntWait, no legacy 1-min all-cleared extract).
export function createPersistentModeController({ getClient, getClusterPs, hooks = {} } = {}) {
  const client = () => (typeof getClient === 'function' ? getClient() : null);
  const clusterPs = () => (typeof getClusterPs === 'function' ? getClusterPs() : null);
  const isActive = () => { const c = client(); return !!(c && c.state && c.state.active); };
  const isEnabled = () => { const ps = clusterPs(); return !!(ps && ps.enabled === true) || isActive(); };
  const isSpectator = () => { const c = client(); return !!(c && c.state && c.state.active && c.state.spectator); };
  const isHunter = () => { const c = client(); return !!(c && c.state && c.state.active && !c.state.spectator); };
  const suppressesLegacyRound = () => isEnabled();
  const isPaidHunter = (ended = false) => isHunter() && !ended;

  function enter(m) {
    const spectator = !!(m && m.spectator);
    const base = (m && (m.me || m.you)) || null, me = hooks && typeof hooks.me === 'function' ? hooks.me() : null;
    const row = base && me && Array.isArray(m.players) ? m.players.find(p => p && p.address === me) : null;   // t3049: view() carries no position; the player's own row of the snapshot does
    const you = row ? { x: row.x, y: row.y, z: row.z, hp: row.hp, max: row.max, ...base } : base;
    const role = spectator ? 'spectator' : 'hunter';
    // Personal extract only when the server's personal timer explicitly reached 'extract' (never from all-treasure-cleared)
    const phase = (!spectator && you && you.state === 'extract') ? 'extract' : 'hunt';
    if (hooks.applyEnter) hooks.applyEnter({ m, spectator, you, role, phase });
    return { role, phase, spectator, you };
  }
  function sync(you, timers, text) {
    // Only the player's own personal timer drives 'extract'; collecting all sector treasure NEVER triggers extract
    const phase = (you && you.state === 'extract') ? 'extract' : 'hunt';
    if (hooks.applySync) hooks.applySync({ you, timers, text, phase });
    return { phase };
  }
  function leave(m) {
    if (hooks.applyLeave) hooks.applyLeave(m);
  }
  function reset() {
    const c = client();
    if (c && typeof c.reset === 'function') c.reset();
    if (hooks.applyReset) hooks.applyReset();
  }
  return { isEnabled, isActive, isHunter, isSpectator, suppressesLegacyRound, isPaidHunter, enter, sync, leave, reset };
}
