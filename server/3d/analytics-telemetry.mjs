// t1123u (optional): low-frequency client FPS report for server analytics. ~1 POST / 30 s, only while in a hunt,
// only with a live Xaman session. The server treats it as untrusted and never uses it as a ban/risk signal.
export function createFpsTelemetry({ getAuth, isActive = () => true, fetcher = (...a) => globalThis.fetch(...a), raf = f => globalThis.requestAnimationFrame(f), now = () => performance.now(), intervalMs = 30000 } = {}) {
  let frames = 0, since = now(), running = false, sending = false;
  function frame() {
    if (!running) return;
    if (isActive()) frames++; else { frames = 0; since = now(); }
    const t = now();
    if (t - since >= intervalMs) { const fps = frames / ((t - since) / 1000); frames = 0; since = t; void send(fps); }
    raf(frame);
  }
  async function send(fps) {
    const a = getAuth && getAuth();
    if (sending || !a || !a.address || !a.sid || !(fps >= 0 && fps <= 240)) return;
    sending = true;
    try { await fetcher('/api/game-telemetry', { method: 'POST', cache: 'no-store', credentials: 'same-origin', keepalive: false, headers: { 'content-type': 'application/json', 'x-hunt-address': a.address, 'x-hunt-sid': a.sid }, body: JSON.stringify({ fps: Math.round(fps * 10) / 10 }) }); }
    catch (_) {} finally { sending = false; }
  }
  return { start() { if (running) return; running = true; frames = 0; since = now(); raf(frame); }, stop() { running = false; }, _send: send };
}
