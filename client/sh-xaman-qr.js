// t2320: Xaman QR-code sign-in exactly as the old DO build (replaces the t2091 browser PKCE module sh-xaman-pkce.js).
// main.js is unchanged: it still calls the DO paths and renders the QR (j.qr), link and deeplink itself. This module only:
//   POST /api/xaman-auth, GET /api/xaman-auth?uuid=  -> forwarded to the Cloudflare Pages Function (same origin; the Xaman secret
//        lives there as an encrypted secret). On 'signed' the Function also returns a session token; it is kept here (localStorage
//        'sh-qr-session') and stripped from what main.js sees.
//   GET  /api/xaman-auth/session  -> { ok } = this browser holds an unexpired session for that address+sid AND (t2802 item 2) the cluster has
//        not replaced it with a newer sign-in of the same wallet (node GET /api/xaman-auth/status, cached 15 s; a node without the route
//        -> the browser answer alone, as before). Replaced -> { ok:false, reason:'superseded' }, session dropped, marker 'sh-qr-revoked'.
//   POST /api/xaman-auth/end      -> logout (token dropped; t2802: the node is told too, so the other sockets of this sid close)
//   GET  /api/xaman-auth/licence  -> forwarded to the Function with the session bearer: the on-ledger Odin licence of the signed-in wallet (t2802)
//   EventSource /api/xaman-auth/watch -> 'ok' while the session lives, 'revoked' after logout/expiry (this browser) or (t2802) when the node's
//        SSE /api/xaman-auth/watch or the hunt socket ({t:'revoked', reason:'session-superseded'} -> event 'sh-session-revoked') says replaced.
//   t2802: right after sign-in and after each refresh the node is told (POST /api/xaman-auth/announce); a replaced session is never refreshed.
// bearer() = the session token that sh-boot.js sends to the cluster nodes and to the Function (mint, ticket) as Authorization.
// No secrets here: the token is the player's own proof of sign-in (Ed25519-signed by the Function, 24 h).
export const SESSION_KEY = 'sh-qr-session', REVOKED_KEY = 'sh-qr-revoked', PROOF_KEY = 'sh-licence-proof';
const NODE_TTL_MS = 15000, NODE_ABSENT_MS = 10 * 60000;
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
export function readSession(storage = globalThis.localStorage, now = Date.now()) {
  try { const s = JSON.parse(storage.getItem(SESSION_KEY) || 'null'); return s && typeof s.token === 'string' && s.address && s.sid && Number(s.exp) > now ? s : null; } catch { return null; }
}
export function makeQr({ fetchImpl = globalThis.fetch, nodeFetch = null, nodeEventSource = null, storage = globalThis.localStorage, now = () => Date.now(), autoRefresh = !!globalThis.document, events = autoRefresh ? globalThis : null } = {}) {
  const watchers = new Set();
  const sess = () => readSession(storage, now());
  const setSess = v => { try { v ? storage.setItem(SESSION_KEY, JSON.stringify(v)) : storage.removeItem(SESSION_KEY); } catch {} };
  const ok = (address, sid) => { const s = sess(); return !!(s && s.address === address && s.sid === sid); };
  function end() { setSess(null); for (const w of watchers) w.revoke(); }
  // t2802 item 2: the cluster's single-session registry (CONTRACTS 14). N.cap: 'yes' = node answers /status; 'no' = route absent (404/501/401) (asked again after 10 min).
  const N = { cap: 'unknown', at: 0, key: '', ans: null, ansAt: 0 };
  const bearerHdr = s => ({ authorization: 'Bearer ' + s.token });
  function revoke(reason, s = sess()) {
    if (!s) return;
    try { storage.setItem(REVOKED_KEY, JSON.stringify({ address: s.address, sid: s.sid, reason: reason === 'superseded' || reason === 'ended' ? reason : 'invalid', at: now() })); } catch {}
    end();
  }
  // The node's verdict on THIS token: GET /api/xaman-auth/status (Bearer = the token) -> {ok, status:'current'|'revoked'|'ended', proof}. proof = the node's
  //   signed answer; it goes to the Pages Function (which cannot reach the nodes) and is checked there. Cached 15 s (the Function accepts a proof <= 60 s old).
  async function nodeSession(s, force = false) {
    if (!nodeFetch || !s) return null;
    if (N.cap === 'no' && now() - N.at < NODE_ABSENT_MS) return null;
    const key = s.address + '|' + s.sid;
    if (!force && N.key === key && N.ans && now() - N.ansAt < NODE_TTL_MS) return N.ans;
    try {
      const r = await nodeFetch('/api/xaman-auth/status', { method: 'GET', cache: 'no-store', headers: bearerHdr(s) });
      let j = null; if (r.status === 200) { try { j = await r.json(); } catch {} }
      if (!j || typeof j.ok !== 'boolean' || !/^(current|revoked|ended)$/.test(String(j.status))) { N.cap = 'no'; N.at = now(); return null; }   // 501 / 404 / 401 / other: no verdict
      const p = j.proof, proof = p && typeof p === 'object' && ['m', 'ts', 'node', 'pub', 'sig'].every(k => k in p) ? JSON.stringify({ m: p.m, ts: p.ts, node: p.node, pub: p.pub, sig: p.sig }) : null;
      N.cap = 'yes'; N.key = key; N.ans = { ok: j.ok && j.status === 'current', reason: j.status === 'current' ? null : j.status === 'ended' ? 'ended' : 'superseded', proof }; N.ansAt = now();
      return N.ans;
    } catch { return null; }   // network: no verdict
  }
  // ONE rule for what the Function gets (refresh, ticket and mint payloads): the node's signed proof when a node answered; otherwise (route absent on
  //   every node during rollout, or no node reachable) the explicit 'unavailable' marker, which the Function treats as "no node answered" and lets through.
  const checkHeaders = n => n && n.proof ? { 'x-sh-session-proof': n.proof } : { 'x-sh-session-check': 'unavailable' };
  async function sessionCheck() { const s = sess(); if (!s) return {}; const n = await nodeSession(s); if (n && n.ok === false) revoke(n.reason, s); return checkHeaders(n); }
  async function announce(s = sess()) {   // repeats are harmless (contract); only on a node that has the registry
    if (!s || !nodeFetch) return;
    if (N.cap === 'unknown') await nodeSession(s, true);
    if (N.cap !== 'yes') return;
    try { await nodeFetch('/api/xaman-auth/announce', { method: 'POST', cache: 'no-store', headers: { ...bearerHdr(s), 'content-type': 'application/json' }, body: '{}' }); } catch {}
  }
  // t2802 v2 (Lexx a): the Function signs a 24 h licence proof when the ledger shows the Odin licence; kept here, sent with ticket
  //   requests (x-sh-licence-proof). The Function accepts it only when the ledger cannot be read; the ledger answer always wins.
  function keepProof(j) { if (!j || typeof j !== 'object') return; const p = j.licenceProof; delete j.licenceProof;
    if (p && typeof p.token === 'string' && p.token.length < 2048 && j.address && Number(p.exp) > now()) { try { storage.setItem(PROOF_KEY, JSON.stringify({ address: j.address, token: p.token, exp: Number(p.exp) })); } catch {} } }
  function licenceProof() { try { const p = JSON.parse(storage.getItem(PROOF_KEY) || 'null'), s = sess(); return p && s && p.address === s.address && Number(p.exp) > now() ? p.token : null; } catch { return null; } }
  if (events && events.addEventListener) try { events.addEventListener('sh-session-revoked', ev => { const d = ev && ev.detail || {}, s = sess(); if (s && (!d.sid || String(d.sid) === s.sid)) revoke(d.reason || 'superseded', s); }); } catch {}
  // t2716u: sliding refresh (server flag SESSION_REFRESH in _worker.js). 404 = flag off -> stop for this page. Failures never clear the session.
  const R = { off: false, last: 0, busy: false };
  async function refresh(force = false) {
    const s = sess(); if (!s || R.off || R.busy || (!force && now() - R.last < 10 * 60000)) return false;
    R.busy = true; R.last = now();
    try { const n = await nodeSession(s, true); if (n && n.ok === false) { revoke(n.reason, s); return false; }   // t2802: a replaced sign-in is never renewed
      const r = await fetchImpl('/api/xaman-auth/refresh', { method: 'POST', cache: 'no-store', headers: { authorization: 'Bearer ' + s.token, ...checkHeaders(n) } });
      if (r.status === 404 || r.status === 405) { R.off = true; return false; }
      const j = r.ok ? await r.json() : null; const c = sess();
      if (j && j.ok && j.session && typeof j.session.token === 'string' && c && c.token === s.token && j.address === c.address && j.sid === c.sid && Number(j.session.exp) > Number(c.exp || 0)) { setSess({ ...c, token: j.session.token, exp: Number(j.session.exp) }); try { globalThis.dispatchEvent && globalThis.dispatchEvent(new CustomEvent('sh-session-renewed', { detail: { address: c.address, sid: c.sid, exp: Number(j.session.exp) } })); } catch {} announce(); return true; }   // t2718u: sockets authed with the old token (node /ws/comms closes at its exp) re-auth with the new one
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
          try { storage.removeItem(REVOKED_KEY); } catch {}
          keepProof(j);
          announce();   // t2802: tell the cluster at once; older sign-ins of this wallet are revoked there
          // t2320-xaman: no <html data-sh-cluster> switch (index.html = cache-bust tags only) -> turn the cluster mode on right after sign-in (same module URL as cluster/boot.js)
          try { if (globalThis.document && !globalThis.SH_CLUSTER) import('/cluster/sh-cluster.js?v=t2142-t2283-smooth-autoopen-v1-t2320-qr-v1-t2350-finish-smooth-v1-t2370-s71-v1-t2360c-standby-v1-t2497-wait-v7-t2802v4').then(m => { if (!globalThis.SH_CLUSTER) m.installShCluster(); }).catch(() => {}); } catch {}
        }
        if (j && typeof j === 'object') delete j.session;
        return J(j, r.status);
      }
      if (p === '/api/xaman-auth/session') {
        const a = q.get('address') || '', sid = q.get('sid') || '', s = sess();
        if (!ok(a, sid)) { let rv = null; try { rv = JSON.parse(storage.getItem(REVOKED_KEY) || 'null'); } catch {} return J(rv && rv.address === a && rv.sid === sid ? { ok: false, analyticsOnly: false, reason: rv.reason } : { ok: false, analyticsOnly: false }); }
        const n = await nodeSession(s);
        if (n && n.ok === false) { revoke(n.reason, s); return J({ ok: false, analyticsOnly: false, reason: n.reason }); }
        return J({ ok: true, analyticsOnly: false });
      }
      if (p === '/api/xaman-auth/licence' && method === 'GET') {   // t2802: hasRaven is the Function's on-ledger answer, never a browser-side map
        const s = sess(); if (!s) return J({ ok: false, reason: 'no-session' }, 401);
        const r = await fetchImpl('/api/xaman-auth/licence', { method: 'GET', cache: 'no-store', headers: { authorization: 'Bearer ' + s.token } });
        let j = null; try { j = await r.json(); } catch { return J({ ok: false, error: 'licence-unavailable' }, 502); }
        keepProof(j);
        return J(j && typeof j === 'object' ? j : { ok: false }, r.status);
      }
      if (p === '/api/xaman-auth/end' && method === 'POST') { const v = ok(q.get('address') || '', q.get('sid') || ''), s = sess();
        if (v && s && nodeFetch && N.cap === 'yes') { try { await nodeFetch('/api/xaman-auth/end?address=' + encodeURIComponent(s.address) + '&sid=' + encodeURIComponent(s.sid), { method: 'POST', cache: 'no-store', headers: bearerHdr(s) }); } catch {} }
        end(); return J({ ok: v }); }
      return J({ error: 'not-found' }, 404);
    },
    eventSource(url) {
      const ls = {}, es = { readyState: 1, onopen: null, onmessage: null, onerror: null, url: String(url),
        addEventListener(t, f) { (ls[t] = ls[t] || []).push(f); }, removeEventListener(t, f) { ls[t] = (ls[t] || []).filter(x => x !== f); },
        close() { es.readyState = 2; watchers.delete(w); clearInterval(tm); nodeStop(); } };
      const fire = t => (ls[t] || []).forEach(f => { try { f({ type: t, data: '{}' }); } catch {} });
      const a = url.searchParams.get('address') || '', sid = url.searchParams.get('sid') || '';
      const w = { revoke: () => fire('revoked') }; watchers.add(w);
      const tm = setInterval(() => { if (!ok(a, sid)) { clearInterval(tm); fire('revoked'); } }, 30000);   // 24 h expiry -> sign in again
      setTimeout(() => { es.onopen && es.onopen({}); fire(ok(a, sid) ? 'ok' : 'revoked'); }, 0);
      // t2802: the node's long SSE pushes 'revoked' the moment another device signs in. Opened only on a node that answers /status
      //   (an EventSource on a 501 route would log an error); closed -> one retry after 30 s while this watcher lives.
      let nes = null, nt = 0;
      function nodeStop() { clearTimeout(nt); nt = 0; try { nes && nes.close(); } catch {} nes = null; }
      async function nodeOpen() {
        const s = sess(); if (!nodeEventSource || es.readyState === 2 || !s || s.address !== a || s.sid !== sid) return;
        if (N.cap !== 'yes') { await nodeSession(s); if (N.cap !== 'yes' || es.readyState === 2) return; }
        try { nes = nodeEventSource('/api/xaman-auth/watch?address=' + encodeURIComponent(a) + '&sid=' + encodeURIComponent(sid) + '&token=' + encodeURIComponent(s.token)); } catch { nes = null; return; }
        nes.addEventListener('ended', () => { nodeStop(); const c = sess(); if (c && c.address === a && c.sid === sid) revoke('ended', c); else fire('revoked'); });   // t2802 v2: logout elsewhere (/end) = a normal end
        nes.addEventListener('revoked', () => { nodeStop(); const c = sess(); if (c && c.address === a && c.sid === sid) revoke('superseded', c); else fire('revoked'); });
        nes.onerror = () => { if (nes && nes.readyState === 2) { nodeStop(); if (es.readyState !== 2) nt = setTimeout(nodeOpen, 30000); } };
      }
      if (nodeEventSource) setTimeout(nodeOpen, 0);
      return es;
    },
    bearer() { const s = sess(); return s ? s.token : null; },
    refresh, announce, revoke, licenceProof, sessionCheck,
    userToken() { const s = sess(); return s && s.userToken || null; },
  };
}
