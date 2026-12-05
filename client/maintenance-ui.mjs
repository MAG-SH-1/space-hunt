// t1193u · Maintenance banner/redirect for the game page. Read-only: polls the public status, never mutates.
//  draining    → small banner «Готовится обновление. Новые охоты временно не запускаются» (EN for non-RU wallets)
//  maintenance → open the light /maintenance page (the server only closes when no hunt/participant/obligation exists)
// Errors/500/offline never redirect or block: the game keeps its own connection handling.
function crewHunt() {   // t2320: same rule as cluster/sh-cluster.js crewFlag(): a live QR sign-in session (only allowlisted wallets get one)
  try { const s = JSON.parse(globalThis.localStorage.getItem('sh-qr-session') || 'null'); return !!(s && typeof s.token === 'string' && s.address && Number(s.exp) > Date.now()); } catch { return false; }
}
// t2320 (DO parity, t1027u): while the game is closed, a visitor without a session sees the Xaman QR sign-in on the game page (not the
// /maintenance page); wallets outside the allowlist get "Space Hunt is closed for a mainnet test" from the sign-in itself.
// false = old behaviour (redirect to /maintenance) - open question for the captain, see PLAN.md.
export const SIGNIN_FIRST = true;
export function createMaintenanceUI({ document = globalThis.document, fetchImpl = globalThis.fetch?.bind(globalThis), location = globalThis.location, pollMs = 20000, setTimer = globalThis.setInterval?.bind(globalThis) } = {}) {
  const win = document.defaultView || globalThis;
  let mode = 'off', el = null, gone = false, sales = false;   // t2026: sales = paid hunts paused
  const t = k => (win.SpaceHuntI18n ? win.SpaceHuntI18n.t(k) : k);
  // Placement (t1193 visual review): never cover the HUD, radar/minimap or other top controls. Measures the visible top
  // controls and puts the banner in the free gap between them, or right below them on narrow screens. No HUD changes.
  const AVOID = ['#hud', '#hudLite', '#radarbox', '#mapbox', '#menuBtn', '#target', '#banner', '#pvpWarn', '#hullWarn', '#dock', '#legend', '#keys'];
  function obstacles() {
    const vh = win.innerHeight || 800, out = [];
    for (const sel of AVOID) { let n; try { n = document.querySelector(sel); } catch { n = null; } if (!n || n === el || !n.getBoundingClientRect) continue;
      const cs = win.getComputedStyle ? win.getComputedStyle(n) : null; if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || (cs.opacity !== '' && Number(cs.opacity) === 0))) continue;
      const r = n.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.top > vh * 0.45 || r.bottom < 0) continue; out.push(r); }
    return out;
  }
  function place() {
    if (!el || el.hidden) return;
    const vw = win.innerWidth || 1024, obs = obstacles(), M = 8; el.style.right = 'auto';
    const L = obs.filter(r => r.left + r.width / 2 < vw / 2), R = obs.filter(r => r.left + r.width / 2 >= vw / 2);
    const gapL = L.length ? Math.max(...L.map(r => r.right)) + M : M, gapR = R.length ? Math.min(...R.map(r => r.left)) - M : vw - M;
    el.style.fontSize = vw < 520 ? '12px' : '14px';
    const want = Math.min(640, vw - 2 * M);
    el.style.left = '0px'; el.style.transform = 'none'; el.style.maxWidth = want + 'px'; el.style.top = M + 'px';
    const w0 = Math.min(want, el.scrollWidth + 2);
    if (gapR - gapL >= Math.min(w0, 240)) {   // fits in the gap between left HUD and right radar
      const w = Math.min(w0, gapR - gapL); el.style.maxWidth = w + 'px';
      el.style.left = Math.round(gapL + (gapR - gapL - Math.min(w, el.getBoundingClientRect().width || w)) / 2) + 'px';
      const b = el.getBoundingClientRect(); if (!obs.some(r => !(b.right <= r.left || b.left >= r.right || b.bottom <= r.top || b.top >= r.bottom))) return;
    }
    // narrow: full-width strip directly below the lowest top control
    const below = obs.length ? Math.max(...obs.map(r => r.bottom)) + 6 : M;
    el.style.maxWidth = (vw - 2 * M) + 'px'; el.style.left = M + 'px'; el.style.right = M + 'px'; el.style.top = Math.round(below) + 'px';
  }
  function banner() {
    if (el) return el;
    el = document.createElement('div');
    el.id = 'maintBanner'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.hidden = true;
    el.style.cssText = 'position:fixed;top:8px;left:8px;z-index:9000;box-sizing:border-box;max-width:min(92vw,640px);padding:6px 12px;border-radius:10px;border:1px solid #c9a227;background:rgba(28,22,4,.92);color:#ffe9a8;font:600 14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center;pointer-events:none;box-shadow:0 4px 18px rgba(0,0,0,.45)';
    document.body.appendChild(el);
    win.addEventListener('resize', () => place()); win.addEventListener('orientationchange', () => place());
    if (setTimer) setTimer(() => place(), 1500);   // HUD may appear/resize after the lobby → re-measure (read-only)
    return el;
  }
  function render() { const b = banner(); b.textContent = '⚠ ' + t(mode === 'draining' ? 'maintenance.warning' : 'sales.paused'); b.hidden = !(mode === 'draining' || sales); place(); }
  function apply(s) {
    if (!s || typeof s.mode !== 'string' || gone) return mode;
    // t2321: the nodes' /api/maintenance is only their built-in default stub (reason 'migration', DEFAULT_MAINTENANCE) - the DO-era migration text.
    // The cluster runs hunts (settings openSales true); real gating stays in main.js (ticket gate) + the Function + the bank hook. A real
    // maintenance state set by the owner (any other reason) is still honoured.
    if (s && s.reason === 'migration' && s.mode === 'maintenance') s = { ...s, mode: 'off', gameOpen: true, newHunts: true, salesPaused: false };
    if (crewHunt()) s = { ...s, mode: 'off', gameOpen: true, newHunts: true, salesPaused: false };   // t2320: signed-in allowlisted wallet passes the maintenance gate
    else if (SIGNIN_FIRST && s.mode === 'maintenance' && s.gameOpen === false) s = { ...s, mode: 'draining', gameOpen: true };   // t2320: show the sign-in, not /maintenance
    if (typeof s.salesPaused === 'boolean' && s.salesPaused !== sales) { sales = s.salesPaused; win.__shSalesPaused = sales; try { win.dispatchEvent(new win.CustomEvent('spacehunt-sales', { detail: { salesPaused: sales } })); } catch {} }   // t2026
    if (s.mode === 'maintenance' && s.gameOpen === false) { gone = true; mode = 'maintenance'; try { location.replace('/maintenance'); } catch {} return mode; }
    mode = s.mode === 'draining' || s.newHunts === false ? 'draining' : 'off'; render(); return mode;
  }
  async function poll() {
    try { const r = await fetchImpl('/api/maintenance', { cache: 'no-store' }); if (!r.ok) return mode; return apply(await r.json()); }
    catch { return mode; }   // offline/500: keep the current view, no redirect loop
  }
  win.addEventListener('spacehunt-maintenance', ev => apply(ev.detail));
  win.addEventListener('spacehunt-language', () => { if (el) render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  if (setTimer) setTimer(() => { if (!document.hidden) poll(); }, pollMs);
  poll();
  return { apply, poll, get mode() { return mode; } };
}
if (globalThis.document && !globalThis.__SPACEHUNT_MAINT_TEST__) {
  const start = () => { try { globalThis.SpaceHuntMaintenance = createMaintenanceUI(); } catch (e) { console.warn('maintenance ui', e); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}
