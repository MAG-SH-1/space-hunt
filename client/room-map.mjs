// t1227u: authoritative room map on the client. Pure logic (no DOM) so node tests drive the real code.
// Browser boot: GET /api/hunt-map → the exact starmap bytes + seed the room world was built from (atomic: map and
// seed come from ONE response, no race between /api/hunt-room and /api/starmap). 404 = no kept room world yet.
// t1836: online clients wait for the pin and must not paint a provisional sector (that caused a post-restart reload).
export const MAP_PROTO = 1;
export const MAP_ID_RE = /^[0-9a-f]{32}$/;
export const SIG_RE = /^[0-9a-f]{16}$/;
export const RELOAD_KEY = 'hunt.roomMapReloads';
export const RELOAD_MAX = 3;            // at most 3 automatic reloads …
export const RELOAD_WINDOW_MS = 120000; // … per 2 minutes, then a manual button (no endless loop)

// Validate an untrusted /api/hunt-map JSON body. Returns {mapId, worldSig, seed, map} or null.
export function parseRoomMap(j, isRandomSeed) {
  if (!j || typeof j !== 'object' || j.ok !== true || j.v !== 1) return null;
  if (typeof j.mapId !== 'string' || !MAP_ID_RE.test(j.mapId)) return null;
  if (typeof j.worldSig !== 'string' || !SIG_RE.test(j.worldSig)) return null;
  if (typeof j.seed !== 'string' || j.seed.length > 200 || (isRandomSeed && !isRandomSeed(j.seed) && !j.seed.startsWith('ledger:'))) return null;
  const m = j.map;
  if (!m || typeof m !== 'object' || !Array.isArray(m.nodes) || !m.nodes.length || m.nodes.length > 20000) return null;
  return { mapId: j.mapId, worldSig: j.worldSig, seed: j.seed, map: m };
}

// One fetch with timeout + bounded retry on network/5xx. 404/409/400 are answers, not retried.
export async function fetchRoomMap(fetchFn, { isRandomSeed = null, tries = 2, timeoutMs = 8000, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let last = 'none';
  for (let i = 0; i < tries; i++) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const r = await fetchFn('/api/hunt-map', { cache: 'no-store', ...(ctrl ? { signal: ctrl.signal } : {}) });
      if (r.status === 404) return { ok: false, reason: 'no-room-map' };
      if (!r.ok) { last = 'http-' + r.status; if (r.status < 500) return { ok: false, reason: last }; }
      else {
        const p = parseRoomMap(await r.json(), isRandomSeed);
        if (p) return { ok: true, ...p };
        return { ok: false, reason: 'bad-body' };
      }
    } catch (e) { last = 'network'; }
    finally { if (to) clearTimeout(to); }
    if (i + 1 < tries) await sleep(400 * (i + 1));
  }
  return { ok: false, reason: last };
}

// Identity of the world this browser built. mapId = null when built from the provisional (non-room) path.
export function identityOf(C, world, roomMap) {
  return { mapId: roomMap && roomMap.ok ? roomMap.mapId : null, worldSig: C.worldSig(world) };
}
// Does the server's announced identity (welcome / reject) differ from ours?
export function mismatch(mine, srv) {
  if (!srv || typeof srv.mapId !== 'string' || !MAP_ID_RE.test(srv.mapId)) return false;   // legacy server: no contract
  return srv.mapId !== mine.mapId || srv.worldSig !== mine.worldSig;
}
// Bounded automatic reload. storage = sessionStorage-like. Returns {reload, count}.
export function reloadDecision(storage, now) {
  let list = [];
  try { list = JSON.parse(storage.getItem(RELOAD_KEY) || '[]'); } catch (_) { list = []; }
  if (!Array.isArray(list)) list = [];
  list = list.filter(t => typeof t === 'number' && now - t >= 0 && now - t < RELOAD_WINDOW_MS);
  if (list.length >= RELOAD_MAX) return { reload: false, count: list.length };
  list.push(now);
  try { storage.setItem(RELOAD_KEY, JSON.stringify(list)); } catch (_) { return { reload: false, count: list.length }; }   // no storage → cannot bound → manual
  return { reload: true, count: list.length };
}
// Joined with a matching identity → forget the reload budget.
export function reloadReset(storage) { try { storage.removeItem(RELOAD_KEY); } catch (_) {} }

// t1836: keep the forming overlay and retry until /api/hunt-map is ready. Never fall back to a
// provisional local world on the online path. 404/409/5xx/network are retried; a hard 400 stops.
export async function waitForRoomMap(fetchFn, { isRandomSeed = null, timeoutMs = 30000, retryMs = 400, sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now } = {}) {
  const t0 = now();
  let last = { ok: false, reason: 'none' };
  for (;;) {
    last = await fetchRoomMap(fetchFn, { isRandomSeed, tries: 1, timeoutMs: 8000, sleep });
    if (last && last.ok) return last;
    const why = (last && last.reason) || 'none';
    const hard = why === 'bad-body' || (why.startsWith('http-') && why !== 'http-404' && why !== 'http-409' && !why.startsWith('http-5'));
    if (hard) return last;
    if (timeoutMs >= 0 && now() - t0 >= timeoutMs) return { ok: false, reason: why === 'none' ? 'timeout' : why };
    await sleep(retryMs);
  }
}
