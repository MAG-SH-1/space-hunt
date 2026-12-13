// t2835: ported to the cluster nodes from DO analytics/ (creds from req._shAuth, see below).
// t1123u: HTTP surface for «Статистика сервера и аналитика». Server-enforced: live Xaman session (address+sid)
// AND exact two-wallet allowlist. 401 = no/invalid/revoked/stale session, 403 = live session but not allowed.
// Credentials travel in headers (x-hunt-address / x-hunt-sid), never in URLs. No CORS, no-store, read-only.
import { readReleaseHistory } from './release-history.mjs';
import { isAddr, isAnalyticsAdmin, tokenBucket, take, LIMITS } from './server-analytics.mjs';
import { isCaseAddress } from './suspect-review.mjs';   // t1631u

export const ANALYTICS_PREFIX = '/api/admin-analytics/';
export const TELEMETRY_PATH = '/api/game-telemetry';
export const SECTIONS = Object.freeze(['overview', 'server', 'rounds', 'economy', 'suspicious', 'suspect', 'events', 'changelog', 'wallets', 'wallet']);
const SEC_HEADERS = {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store, max-age=0', pragma: 'no-cache',
  'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', 'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY', vary: 'authorization',
};
const QUERY_KEYS = new Set(['section', 'period', 'limit', 'offset', 'address', 'session', 'reason', 'minRisk', 'level', 'kind', 'before', 'q', 'sort']);

// sessionLive(address, sid) → boolean — pass xamanAuth.sessionLive (strict: live sid only, ended-*/stale/foreign fail).
export function authorizeAnalytics({ address, sid } = {}, sessionLive) {
  if (typeof sessionLive !== 'function') return { status: 401, error: 'auth-required' };
  if (!isAddr(address) || typeof sid !== 'string' || !sid || sid.length > 128 || sid.startsWith('ended-')) return { status: 401, error: 'auth-required' };
  let live = false; try { live = !!sessionLive(address, sid); } catch (_) { live = false; }
  if (!live) return { status: 401, error: 'auth-required' };
  if (!isAnalyticsAdmin(address)) return { status: 403, error: 'forbidden' };
  return { status: 200, address };
}

// t2851 zx: besides the node's own origin, the staff page's two site origins (the page on spacehunt.space calls the node cross-origin; the node-wide CORS policy
// already echoes them) may POST. Exact match only; any other cross-site / foreign origin is refused as before.
export const CSRF_ORIGINS = ['https://spacehunt.space', 'https://www.spacehunt.space'];
function isSameOrigin(req, allow = CSRF_ORIGINS) {
  const origin = String(req.headers.origin || '').trim();
  if (origin && allow.includes(origin.toLowerCase())) return true;
  const site = String(req.headers['sec-fetch-site'] || '');
  if (site === 'cross-site') return false;
  if (!origin) return true;
  try { return new URL(origin).host === String(req.headers.host || ''); } catch { return false; }
}

export function createAnalyticsRoutes({ csrfOrigins = CSRF_ORIGINS, analytics, sessionLive, nameOf = null, queue = null, review = null, reviewAcks = null, suspectReviews = null, walletQuery = null, now = () => Date.now(), log = () => {}, limits = {} } = {}) {
  const L = { perAdminRate: 0.5, perAdminBurst: 20, anonRate: 10, anonBurst: 30, telemetryBytes: 256, ...limits };
  const admin = new Map();
  const anon = tokenBucket(L.anonRate, L.anonBurst, now());
  const json = (res, status, body, extra = {}) => {
    let txt = JSON.stringify(body);
    if (txt.length > LIMITS.RESPONSE_CAP) { status = 500; txt = JSON.stringify({ error: 'response-too-large' }); }
    res.writeHead(status, { ...SEC_HEADERS, ...extra }); res.end(txt); return true;
  };
  // t2835 (cluster): identity = the bearer token the node verified itself (extras-api sets req._shAuth = {address, sid}); x-hunt-* headers alone are never trusted.
  const creds = req => req && req._shAuth && typeof req._shAuth === 'object' ? { address: String(req._shAuth.address || ''), sid: String(req._shAuth.sid || '') } : { address: '', sid: '' };

  async function readBody(req, max) {
    const len = Number(req.headers['content-length'] || 0);
    if (len > max) throw Object.assign(new Error('big'), { status: 413 });
    return new Promise((ok, no) => {
      let t = ''; req.setEncoding('utf8');
      req.on('data', d => { t += d; if (t.length > max) { no(Object.assign(new Error('big'), { status: 413 })); req.destroy(); } });
      req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { no(Object.assign(new Error('bad-json'), { status: 400 })); } });
      req.on('error', no);
    });
  }

  // Returns true when the request was handled (caller then returns).
  async function handle(req, res, url) {
    const p = url.pathname;
    if (p === TELEMETRY_PATH) return telemetry(req, res);
    if (!p.startsWith(ANALYTICS_PREFIX)) return false;
    const route = p.slice(ANALYTICS_PREFIX.length);
    if (route === 'review-ack') return reviewAck(req, res);
    if (route === 'suspect-review') return suspectReviewRoute(req, res);   // t1631u
    if (req.method !== 'GET') return json(res, 405, { error: 'method' }, { allow: 'GET' });
    const auth = authorizeAnalytics(creds(req), sessionLive);
    if (auth.status !== 200) {
      if (!take(anon, now())) return json(res, 429, { error: 'rate' }, { 'retry-after': '2' });
      return json(res, auth.status, { error: auth.error });
    }
    let b = admin.get(auth.address); if (!b) { b = tokenBucket(L.perAdminRate, L.perAdminBurst, now()); admin.set(auth.address, b); }
    if (!take(b, now())) return json(res, 429, { error: 'rate' }, { 'retry-after': '5' });
    if (route === 'capability') return json(res, 200, { ok: true, analytics: true, readOnly: true, reviewAck: !!reviewAcks, sections: SECTIONS });
    if (route !== 'data') return json(res, 404, { error: 'not-found' });
    const q = {}; for (const [k, v] of url.searchParams) if (QUERY_KEYS.has(k) && v.length <= 96) q[k] = v;
    if (!SECTIONS.includes(q.section)) return json(res, 400, { error: 'bad-section' });
    if (q.section === 'changelog') {
      let releases; try { releases = await readReleaseHistory(); } catch (_) { return json(res, 500, { error: 'release-history-unavailable' }); }
      // Private metadata uses the SAME live-session/allowlist check, including revocation during I/O.
      const again = authorizeAnalytics(creds(req), sessionLive); if (again.status !== 200) return json(res, again.status, { error: again.error });
      return json(res, 200, { ok: true, section: 'changelog', generatedAt: now(), releases });
    }
    if (q.section === 'wallets' || q.section === 'wallet') {
      if (!walletQuery) return json(res, 500, { error: 'query-failed' });
      const again = authorizeAnalytics(creds(req), sessionLive); if (again.status !== 200) return json(res, again.status, { error: again.error });
      let out;
      try { out = await Promise.resolve(walletQuery(q.section, q)); }
      catch (e) { log('[analytics] wallet ' + (e && e.message)); return json(res, 500, { error: 'query-failed' }); }
      const againMint = authorizeAnalytics(creds(req), sessionLive); if (againMint.status !== 200) return json(res, againMint.status, { error: againMint.error });
      return json(res, out && out.ok === false ? 400 : 200, out);
    }
    let ctx = { nameOf };
    if (q.section === 'economy' && queue) { try { ctx.queue = await queue(); } catch (_) { ctx.queue = { error: 'unreadable' }; } }
    // Re-check after any await: a revoke/sign-out during the request must not leak data.
    const again = authorizeAnalytics(creds(req), sessionLive); if (again.status !== 200) return json(res, again.status, { error: again.error });
    let out; try { out = analytics.query(q.section, q, ctx); } catch (e) { log('[analytics] query ' + (e && e.message)); return json(res, 500, { error: 'query-failed' }); }
    if (q.section === 'overview' && walletQuery && out && out.ok !== false) {
      try { const a = await Promise.resolve(walletQuery('accuracy', q)); if (a && a.accuracy) out = { ...out, accuracy: a.accuracy }; } catch (_) {}
    }
    // t1274u: unmatched bank payments held for crew review (read-only, same live-session/allowlist gate)
    if (q.section === 'economy' && review && out && out.ok !== false) { try { out = { ...out, review: review() }; } catch (_) { out = { ...out, review: { error: 'unreadable' } }; } }
    return json(res, out && out.ok === false ? 400 : 200, out);
  }

  // t1568u: staff acknowledgement only — writes data/review-acks.json, never the receipt journal or ledgers.
  async function reviewAck(req, res) {
    if (req.method !== 'POST') return json(res, 405, { error: 'method' }, { allow: 'POST' });
    if (!isSameOrigin(req, csrfOrigins)) return json(res, 403, { error: 'csrf' });
    const auth = authorizeAnalytics(creds(req), sessionLive);
    if (auth.status !== 200) {
      if (!take(anon, now())) return json(res, 429, { error: 'rate' }, { 'retry-after': '2' });
      return json(res, auth.status, { error: auth.error });
    }
    let b = admin.get(auth.address); if (!b) { b = tokenBucket(L.perAdminRate, L.perAdminBurst, now()); admin.set(auth.address, b); }
    if (!take(b, now())) return json(res, 429, { error: 'rate' }, { 'retry-after': '5' });
    if (!reviewAcks) return json(res, 500, { error: 'acks-unavailable' });
    let body;
    try { body = await readBody(req, 512); } catch (e) { return json(res, e.status || 400, { error: e.status === 413 ? 'too-large' : 'bad-body' }); }
    const again = authorizeAnalytics(creds(req), sessionLive); if (again.status !== 200) return json(res, again.status, { error: again.error });
    const hash = String(body && body.hash || '').trim().toUpperCase();
    if (!/^[A-F0-9]{64}$/.test(hash)) return json(res, 400, { error: 'bad-hash' });
    if (!body || typeof body.reviewed !== 'boolean') return json(res, 400, { error: 'bad-reviewed' });
    let out;
    try { out = reviewAcks.set(hash, body.reviewed, again.address); }
    catch (e) { log('[analytics] review-ack ' + (e && e.message)); return json(res, e && e.code === 'bad-hash' ? 400 : 500, { error: e && e.code === 'bad-hash' ? 'bad-hash' : 'ack-failed' }); }
    return json(res, 200, { ok: true, hash: out.hash, reviewed: out.reviewed });
  }

  // t1631u: staff marks for Suspicious cases (wallet + lastSeen). Not a financial write.
  async function suspectReviewRoute(req, res) {
    if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: 'method' }, { allow: 'GET, POST' });
    if (req.method === 'POST' && !isSameOrigin(req, csrfOrigins)) return json(res, 403, { error: 'csrf' });
    const auth = authorizeAnalytics(creds(req), sessionLive);
    if (auth.status !== 200) {
      if (!take(anon, now())) return json(res, 429, { error: 'rate' }, { 'retry-after': '2' });
      return json(res, auth.status, { error: auth.error });
    }
    let b = admin.get(auth.address); if (!b) { b = tokenBucket(L.perAdminRate, L.perAdminBurst, now()); admin.set(auth.address, b); }
    if (!take(b, now())) return json(res, 429, { error: 'rate' }, { 'retry-after': '5' });
    if (!suspectReviews) return json(res, 500, { error: 'acks-unavailable' });
    if (req.method === 'GET') {
      const again = authorizeAnalytics(creds(req), sessionLive); if (again.status !== 200) return json(res, again.status, { error: again.error });
      const out = suspectReviews.list();
      return json(res, 200, { ok: true, items: out.items || {} });
    }
    let body;
    try { body = await readBody(req, 512); } catch (e) { return json(res, e.status || 400, { error: e.status === 413 ? 'too-large' : 'bad-body' }); }
    const again = authorizeAnalytics(creds(req), sessionLive); if (again.status !== 200) return json(res, again.status, { error: again.error });
    const address = String(body && body.address || '').trim();
    if (!isCaseAddress(address)) return json(res, 400, { error: 'bad-address' });
    if (!body || typeof body.reviewed !== 'boolean') return json(res, 400, { error: 'bad-reviewed' });
    let out;
    try { out = suspectReviews.set(address, body.lastSeen, body.reviewed, again.address); }
    catch (e) {
      log('[analytics] suspect-review ' + (e && e.message));
      const code = e && e.code;
      return json(res, (code === 'bad-address' || code === 'bad-lastSeen') ? 400 : 500, { error: code || 'ack-failed' });
    }
    return json(res, 200, { ok: true, address: out.address, lastSeen: out.lastSeen, reviewed: out.reviewed, at: out.at });
  }

  // Optional low-frequency client FPS (any live player). Untrusted, bounded, never a ban/risk signal.
  async function telemetry(req, res) {
    if (req.method !== 'POST') return json(res, 405, { error: 'method' }, { allow: 'POST' });
    const c = creds(req);
    if (!isAddr(c.address) || !c.sid) return json(res, 401, { error: 'auth-required' });
    let live = false; try { live = !!sessionLive(c.address, c.sid); } catch (_) {}
    if (!live) { if (!take(anon, now())) return json(res, 429, { error: 'rate' }); return json(res, 401, { error: 'auth-required' }); }
    let body; try { body = await readBody(req, L.telemetryBytes); } catch (e) { return json(res, e.status || 400, { error: e.status === 413 ? 'too-large' : 'bad-body' }); }
    const r = analytics.clientReport(c.address, body && typeof body === 'object' ? body : {});
    if (!r.ok) return json(res, r.error === 'rate' ? 429 : 400, { error: r.error });
    res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); return true;
  }
  return { handle, authorize: c => authorizeAnalytics(c, sessionLive) };
}
