// t2320: Xaman QR-code sign-in exactly as the old DO build (replaces the t2091 browser PKCE module sh-xaman-pkce.js).
// main.js is unchanged: it still calls the DO paths and renders the QR (j.qr), link and deeplink itself. This module only:
//   POST /api/xaman-auth, GET /api/xaman-auth?uuid=  -> forwarded to the Cloudflare Pages Function (same origin; the Xaman secret
//        lives there as an encrypted secret). On 'signed' the Function also returns a session token; it is kept here (localStorage
//        'sh-qr-session') and stripped from what main.js sees.
//   GET  /api/xaman-auth/session  -> answered here: { ok } = this browser still holds an unexpired session for that address+sid
//   POST /api/xaman-auth/end      -> logout (token dropped)
//   EventSource /api/xaman-auth/watch -> 'ok' while the session lives, 'revoked' after logout/expiry (this browser)
// bearer() = the session token that sh-boot.js sends to the cluster nodes and to the Function (mint, ticket) as Authorization.
// No secrets here: the token is the player's own proof of sign-in (Ed25519-signed by the Function, 24 h).
export const SESSION_KEY = 'sh-qr-session';
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
export function readSession(storage = globalThis.localStorage, now = Date.now()) {
  try { const s = JSON.parse(storage.getItem(SESSION_KEY) || 'null'); return s && typeof s.token === 'string' && s.address && s.sid && Number(s.exp) > now ? s : null; } catch { return null; }
}
export function makeQr({ fetchImpl = globalThis.fetch, storage = globalThis.localStorage, now = () => Date.now(), autoRefresh = !!globalThis.document } = {}) {
  const watchers = new Set();
  const sess = () => readSession(storage, now());
  const setSess = v => { try { v ? storage.setItem(SESSION_KEY, JSON.stringify(v)) : storage.removeItem(SESSION_KEY); } catch {} };
  const ok = (address, sid) => { const s = sess(); return !!(s && s.address === address && s.sid === sid); };
  function end() { setSess(null); for (const w of watchers) w.revoke(); }
  // t2716u: sliding refresh (server flag SESSION_REFRESH in _worker.js). 404 = flag off -> stop for this page. Failures never clear the session.
  const R = { off: false, last: 0, busy: false };
  async function refresh(force = false) {
    const s = sess(); if (!s || R.off || R.busy || (!force && now() - R.last < 10 * 60000)) return false;
    R.busy = true; R.last = now();
    try { const r = await fetchImpl('/api/xaman-auth/refresh', { method: 'POST', cache: 'no-store', headers: { authorization: 'Bearer ' + s.token } });
      if (r.status === 404 || r.status === 405) { R.off = true; return false; }
      const j = r.ok ? await r.json() : null; const c = sess();
      if (j && j.ok && j.session && typeof j.session.token === 'string' && c && c.token === s.token && j.address === c.address && j.sid === c.sid && Number(j.session.exp) > Number(c.exp || 0)) { setSess({ ...c, token: j.session.token, exp: Number(j.session.exp) }); try { globalThis.dispatchEvent && globalThis.dispatchEvent(new CustomEvent('sh-session-renewed', { detail: { address: c.address, sid: c.sid, exp: Number(j.session.exp) } })); } catch {} return true; }   // t2718u: sockets authed with the old token (node /ws/comms closes at its exp) re-auth with the new one
      return false;
    } catch { return false; } finally { R.busy = false; }
  }
  if (autoRefresh) { try { setTimeout(() => refresh(true), 3000); setInterval(() => { if (!globalThis.document || !globalThis.document.hidden) refresh(); }, 60000); globalThis.addEventListener && globalThis.addEventListener('focus', () => refresh()); } catch {} }
  return {
    async handle(url, init) {
      const p = url.pathname.replace(/\/+$/, ''), q = url.searchParams, method = String(init.method || 'GET').toUpperCase();
      if (p === '/api/xaman-auth') {
        const r = await fetchImpl(url.pathname + url.search, { method, cache: 'no-store', headers: init.headers || {} });
        let j = null; try { j = await r.json(); } catch { return J({ live: true, error: 'xaman-unavailable' }, 502); }
        if (j && j.status === 'signed' && j.session && typeof j.session.token === 'string') {
          setSess({ address: j.address, sid: j.sid, token: j.session.token, exp: Number(j.session.exp) || 0, userToken: j.userToken || null, at: now() });
          // t2320-xaman: no <html data-sh-cluster> switch (index.html = cache-bust tags only) -> turn the cluster mode on right after sign-in (same module URL as cluster/boot.js)
          try { if (globalThis.document && !globalThis.SH_CLUSTER) import('/cluster/sh-cluster.js?v=t2142-t2283-smooth-autoopen-v1-t2320-qr-v1-t2350-finish-smooth-v1-t2370-s71-v1-t2360c-standby-v1-t2497-wait-v7').then(m => { if (!globalThis.SH_CLUSTER) m.installShCluster(); }).catch(() => {}); } catch {}
        }
        if (j && typeof j === 'object') delete j.session;
        return J(j, r.status);
      }
      if (p === '/api/xaman-auth/session') return J({ ok: ok(q.get('address') || '', q.get('sid') || ''), analyticsOnly: false });
      if (p === '/api/xaman-auth/end' && method === 'POST') { const v = ok(q.get('address') || '', q.get('sid') || ''); end(); return J({ ok: v }); }
      return J({ error: 'not-found' }, 404);
    },
    eventSource(url) {
      const ls = {}, es = { readyState: 1, onopen: null, onmessage: null, onerror: null, url: String(url),
        addEventListener(t, f) { (ls[t] = ls[t] || []).push(f); }, removeEventListener(t, f) { ls[t] = (ls[t] || []).filter(x => x !== f); },
        close() { es.readyState = 2; watchers.delete(w); clearInterval(tm); } };
      const fire = t => (ls[t] || []).forEach(f => { try { f({ type: t, data: '{}' }); } catch {} });
      const a = url.searchParams.get('address') || '', sid = url.searchParams.get('sid') || '';
      const w = { revoke: () => fire('revoked') }; watchers.add(w);
      const tm = setInterval(() => { if (!ok(a, sid)) { clearInterval(tm); fire('revoked'); } }, 30000);   // 24 h expiry -> sign in again
      setTimeout(() => { es.onopen && es.onopen({}); fire(ok(a, sid) ? 'ok' : 'revoked'); }, 0);
      return es;
    },
    bearer() { const s = sess(); return s ? s.token : null; },
    refresh,
    userToken() { const s = sess(); return s && s.userToken || null; },
  };
}
