// t2300 (display only): DO public/auth endpoints that were missing on the cluster nodes. Same paths, status codes and bodies as
// DO serve.mjs. Called by node-main BEFORE public-api.mjs; returns a promise of true when it answered.
//   /api/raven-sessions?address=       auth: Bearer Xaman token of that address (sh-boot.js adds it; DO used address+sid)
//   /api/raven-session-map?address=&session=
//   /api/fair-play  /api/tx-feed?since=  /api/ledger?index=  /api/raven-check?address=&mode=
//   /api/leaders-state (cluster-only, public: table sha + sids; for the Cluster helper's leaders check)  /api/dock-watch (cluster-only)
const isAddr = a => typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
export const PARITY_API_PATHS = ['/api/raven-sessions', '/api/raven-session-map', '/api/fair-play', '/api/tx-feed', '/api/ledger', '/api/raven-check', '/api/leaders-state', '/api/dock-watch'];
export function createParityApi({ who, maps, fairPlay, txFeed, ledgerHash, ledgerIndexOf, ravenCheck, leaders, dockWatch, sync = null, log = () => {} }) {
  const stats = { calls: 0, errors: 0 };
  async function handle(q, s) {
    const u = new URL(q.url || '/', 'https://node.invalid'), p = u.pathname.replace(/\/+$/, '') || '/';
    if (!PARITY_API_PATHS.includes(p)) return false;
    stats.calls++;
    const head = q.method === 'HEAD';
    const send = (code, obj) => { s.writeHead(code); s.end(head ? undefined : JSON.stringify(obj)); return true; };
    try {
      if (p === '/api/raven-sessions' || p === '/api/raven-session-map') {
        const addr = String(u.searchParams.get('address') || '').trim();
        if (q.method !== 'GET') return send(405, { error: 'method' });
        if (!isAddr(addr)) return send(400, { error: 'bad-address' });
        const id = await who(q); if (!id || id.address !== addr) return send(401, { error: 'auth-required' });
        if (p === '/api/raven-sessions') return send(200, { ok: true, sessions: maps.listFor(addr) });
        const session = String(u.searchParams.get('session') || '').trim();
        if (!session || session.length > 96) return send(400, { error: 'bad-session' });
        const view = maps.mapFor(addr, session), code = view.error === 'forbidden' ? 403 : view.error === 'not-found' ? 404 : 200;
        return send(code, view.error ? { ok: false, error: view.error } : view);
      }
      if (p === '/api/fair-play') {
        s.setHeader('x-content-type-options', 'nosniff');
        if (q.method !== 'GET' && !head) { s.setHeader('allow', 'GET, HEAD'); return send(405, { error: 'method' }); }
        try { return send(200, await fairPlay()); } catch { return send(500, { ok: false, error: 'fair-play-unavailable' }); }
      }
      if (p === '/api/tx-feed') { const since = Number(u.searchParams.get('since') || 0) || 0; const txs = txFeed.since(since); return send(200, { ok: true, since, txs, status: txFeed.status() }); }
      if (p === '/api/ledger') { const ix = ledgerIndexOf(u.searchParams.get('index') || 'validated'); if (ix == null) return send(400, { error: 'bad-index' }); const l = await ledgerHash(ix); return send(l ? 200 : 502, l || { error: 'no ledger' }); }
      if (p === '/api/raven-check') { const addr = String(u.searchParams.get('address') || '').trim(); const v = ravenCheck(addr, u.searchParams.get('mode') === 'active' ? 'active' : 'funding'); return send(v.error ? 400 : 200, v); }
      if (p === '/api/leaders-state') return send(200, { ...leaders.summary(), sync: sync ? sync.health() : null });
      if (p === '/api/dock-watch') return send(200, { ok: true, ...dockWatch.status() });
    } catch (e) { stats.errors++; log('parity-api', p, e && e.message); try { if (!s.headersSent) s.writeHead(500); s.end('{"error":"server-error"}'); } catch {} return true; }
    return false;
  }
  return { handle, stats };
}
