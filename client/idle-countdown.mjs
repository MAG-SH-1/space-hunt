// t2638 (captain t2638u 18:19): the seat's idle countdown. The NODE owns the value (hunt-time remaining until the idle drop, sent as
// {t:'idle', limitMs, leftMs} about once per second and in the welcome as `idle`). The client only counts down between two node messages and
// hides the display when the node goes quiet (old node, stale link) — it never starts a countdown of its own.
export const IDLE_WARN_MS = 30000, IDLE_STALE_MS = 4000, KEEPALIVE_MS = 1000;
export const fmtIdle = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
export function createIdleCountdown({ now = () => performance.now() } = {}) {
  let st = null;
  return {
    feed(m) { if (!m || !Number.isFinite(m.leftMs) || !Number.isFinite(m.limitMs) || m.limitMs <= 0) return false; st = { left: Math.max(0, m.leftMs), limit: m.limitMs, at: now() }; return true; },
    clear() { st = null; },
    // remaining ms = the node's last value minus the time since it arrived; null when there is no (fresh) node value
    left() { if (!st) return null; const dt = now() - st.at; return dt > IDLE_STALE_MS ? null : Math.max(0, st.left - dt); },
    has() { return !!st; },
  };
}
const CSS = `#idleBanner{position:fixed;top:58px;left:50%;transform:translateX(-50%);z-index:30;box-sizing:border-box;width:min(94vw,56ch);padding:6px 10px;text-align:center;
  font:600 clamp(11px,3.1vw,14px)/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;letter-spacing:.02em;color:#ffd88a;background:rgba(6,11,22,.88);
  border:1px solid #ffb84d;border-radius:8px;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#idleBanner[hidden]{display:none}
#mmIdle{margin:10px auto 0;height:3em;width:min(340px,100%);box-sizing:border-box;display:flex;align-items:center;justify-content:center;font:600 12px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;
  color:#9fe8c9;text-align:center;white-space:normal;overflow:hidden}
#mmIdle.warn{color:#ffd88a}
#mmIdle[hidden]{display:none}`;
// active(): seat is a live hunter in flight/menu; menuOpen(): pause menu visible; ka(): send one signed keep-alive input to the node
export function createIdleUI({ doc, t, cd, active, menuOpen, ka, win = doc.defaultView || globalThis, everyMs = 250 }) {
  const st = doc.createElement('style'); st.id = 'idleCss'; st.textContent = CSS; doc.head.appendChild(st);
  const banner = doc.createElement('div'); banner.id = 'idleBanner'; banner.hidden = true; banner.setAttribute('role', 'status'); banner.setAttribute('aria-live', 'off'); doc.body.appendChild(banner);
  const line = doc.createElement('div'); line.id = 'mmIdle'; line.hidden = true;
  const mountLine = () => { if (line.isConnected) return; const box = doc.querySelector('#mainMenu .box'); if (!box) return; box.insertBefore(line, box.querySelector('.items') || null); };
  let lastKa = -1e9, shown = { banner: false, menu: false };
  const tick = () => {
    const act = !!active(), left = act ? cd.left() : null, menu = act && left != null && !!menuOpen();
    const warn = left != null && left <= IDLE_WARN_MS;
    const showBanner = act && warn && !menu;
    if (showBanner) { const txt = t('idle.banner', { p0: fmtIdle(left) }); if (banner.textContent !== txt) banner.textContent = txt; }
    if (banner.hidden === showBanner) banner.hidden = !showBanner;
    if (menu) { mountLine(); const txt = t('idle.menu', { p0: fmtIdle(left) }); if (line.textContent !== txt) line.textContent = txt; line.classList.toggle('warn', warn); }
    if (line.hidden === menu) line.hidden = !menu;
    shown = { banner: showBanner, menu };
  };
  // any user input while a countdown is visible = a signed keep-alive (the node confirms by sending the reset value; the banner hides on that, not on the click)
  const onInput = () => { if (!(shown.banner || shown.menu)) return; const n = (win.performance || performance).now(); if (n - lastKa < KEEPALIVE_MS) return; lastKa = n; try { ka(); } catch (_) {} };
  for (const ev of ['keydown', 'pointerdown', 'pointermove', 'touchstart', 'wheel']) win.addEventListener(ev, onInput, { capture: true, passive: true });
  const timer = win.setInterval(tick, everyMs); tick();
  return { tick, banner, line, state: () => ({ ...shown }), stop() { win.clearInterval(timer); banner.remove(); line.remove(); st.remove(); } };
}
