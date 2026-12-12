// t2835 (captain 00:47, Lexx): node routes that close the droplet->cluster gaps (contracts: t2835-raven-payer/CONTRACTS.md). Read-only toward the ledger,
// no keys, no signing, never part of hunt-core or the state hash. Answered here first; anything else falls through to the older handlers.
//   item 1  GET /api/raven-check (+licence, canDock, dock, ledger)   GET /api/player-dock (Bearer)
//   item 2  /api/xaman-auth/session | /watch (SSE) | /announce | /end   (single sign-in session per wallet, auth-sessions.mjs)
//   item 3  GET /api/tickets  live:true with real data
//   item 6  /api/admin-analytics/*  (staff only, analytics-http.mjs)
//   item 8  GET /api/starmap  cluster map + live Vigilance (vig) from the Odin registry (display only, world hash unchanged)
import { STAFF as STAFF_W } from './player-store.mjs';   // captain + Lexx
import { ledgerDockProof } from './dock-proof.mjs';
import { bearerOf } from './player-auth.mjs';
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, isAddr = a => typeof a === 'string' && R_ADDR.test(a);
const SSE_PER_IP = 6;
export function createExtrasApi({ rpc = null, mapDocks = new Set(), tempDocks = () => [], auth = null, sessions = null, starmap = null, live = () => null, hunt = () => null,
  web = () => ({}), maintenance = null, ticket = {}, analytics = null, ops = null, signer = null, staff = STAFF_W, now = () => Date.now(), log = () => {}, licCacheMs = 60_000 } = {}) {
  const lic = new Map(), sse = new Set(), sseIp = new Map(); const stats = { raven: 0, dock: 0, watch: 0, announce: 0, tickets: 0, starmap: 0, licRpcFail: 0 };
  async function licence(a) {   // -> {licence:true|false|null, ledger}
    const c = lic.get(a); if (c && now() - c.at < licCacheMs) return c.v;
    let v; try { const r = await ledgerDockProof(rpc, a, 'validated'); v = { licence: !!r.ok, ledger: r.ledger || null }; } catch { stats.licRpcFail++; v = { licence: null, ledger: null }; }
    if (lic.size > 5000) lic.clear(); if (v.licence !== null) lic.set(a, { at: now(), v }); return v;
  }
  async function dockInfo(a) {
    const temp = (() => { try { return (tempDocks() || []).slice().sort(); } catch { return []; } })(), base = mapDocks.has(a), ti = temp.indexOf(a);
    const l = base ? { licence: null, ledger: null } : await licence(a);
    const dock = base ? 'baseline' : ti >= 0 ? 'temp' : l.licence ? 'temp-eligible' : 'none';
    return { address: a, hasRaven: base, licence: l.licence, canDock: base || l.licence === true || ti >= 0, dock, slot: ti >= 0 ? ti + 1 : null, ledger: l.ledger };
  }
  // why a bearer was refused (Lexx 01:11): 'no-token' | 'bad-token' | 'expired' | 'revoked'
  function whyNot(q) { const raw = String(q.headers.authorization || ''); if (!raw) return 'no-token'; const tok = bearerOf(q); if (!tok) return 'bad-token';
    try { const p = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString('utf8')); if (Number.isFinite(+p.exp) && +p.exp * 1000 <= now()) return 'expired'; } catch {} return 'bad-token'; }
  async function who(q) {   // verified bearer -> {address, sid, aat, via} | {revoked:true} | null
    const tok = bearerOf(q) || null; if (!tok || !auth) return null; const v = await auth.verify(tok); if (!v) return null;
    if (sessions && v.via === 'sh-session' && sessions.see(v) === 'revoked') return { revoked: true, address: v.address };
    return v;
  }
  // /watch: 'revoked' = ONLY superseded by a newer sign-in of the same wallet; 'ended' = this sid signed out (/end, on any node). Both close the stream.
  function watchers(a, keepSid, endedSid = null) { let n = 0; for (const w of [...sse]) { if (w.a !== a) continue; const ev = endedSid ? (w.sid === endedSid ? 'ended' : null) : (w.sid !== keepSid ? 'revoked' : null);
    if (!ev) continue; try { w.res.write('event: ' + ev + '\ndata: {}\n\n'); w.res.end(); } catch {} sse.delete(w); n++; } return n; }
  function ticketsInfo() {
    const h = (() => { try { return hunt(); } catch { return null; } })(), wb = (() => { try { return web() || {}; } catch { return {}; } })();
    // zp: settings web.maintenance (if the signed settings carry it) decides; otherwise the cluster itself: ops mode = ticket sales live (observe = paused)
    const m = wb.maintenance && typeof wb.maintenance === 'object' && maintenance ? maintenance(wb) : { salesPaused: !h || h.mode === 'observe' };
    const price = Number(ticket.price) || 10, drops = String(BigInt(Math.round(price)) * 1_000_000n), sp = m.salesPaused !== false;
    const live = !sp && !!h, reason = sp ? 'sales-paused' : !h ? 'bank-unreadable' : null;
    return { live, liveWanted: true, missing: [], network: ticket.networkId === 21337 || !ticket.networkId ? 'mainnet' : 'testnet', networkId: ticket.networkId || 21337, rpc: ticket.rpc || 'https://xahau.network',
      pool: ticket.pool || null, price, ticketDrops: drops, dropsPerCoin: '1000000', xumm: true, settlement: 'payment', memo: false, evernode: false,
      cluster: { sid: h && h.sid ? 'S' + h.sid : null, phase: h ? h.phase : 'idle', seats: h ? h.seats || 0 : 0, cap: h ? h.cap || 0 : 0, open: !!(h && h.phase === 'lobby' && h.sellable !== false), salesPaused: sp, ticketDrops: drops, at: now(), ...(reason ? { reason } : {}) } };
  }
  let smCache = null;
  function starmapOut(mode) {
    const L = (() => { try { return live() || {}; } catch { return {}; } })(), key = (L.at || '') + '|' + mode;
    if (smCache && smCache.key === key) return smCache.body;
    const sm = structuredClone(starmap || { nodes: [] }), vig = L.vig instanceof Map ? L.vig : new Map();
    for (const n of sm.nodes || []) if (n && n.type === 'raven' && vig.has(n.address)) n.vig = vig.get(n.address);
    const body = JSON.stringify({ ...sm, mode, vigAt: L.at || null, ...(L.at ? {} : { _vigStale: true }) });
    smCache = { key, body }; return body;
  }
  // Pages worker cannot reach :3xxxx ports -> the client fetches /api/xaman-auth/status and hands {proof} to the worker /refresh. proof = node ed25519 signature
  //   over "SHEVR-SESSCHK1|address|sid|status|current|ts|node" (ts = ms); the worker checks it with the 9 node public keys (signed settings peers[].pub), ts <= 60 s old.
  function proofOf(b) { if (!signer) return null; const ts = now(), m = ['SHEVR-SESSCHK1', b.address, b.sid || '', b.status, b.current || '', ts, signer.id].join('|');
    try { return { m, ts, node: signer.id, pub: signer.pubHex, sig: Buffer.from(signer.sign(Buffer.from(m))).toString('hex') }; } catch { return null; } }
  // -> true when answered
  async function handle(q, s) {
    const u = new URL(q.url || '/', 'https://node.invalid'), p = u.pathname.replace(/\/+$/, '');
    const send = (code, obj, h = {}) => { if (!s.headersSent) { for (const [k, v] of Object.entries(h)) s.setHeader(k, v); s.writeHead(code); } s.end(q.method === 'HEAD' ? undefined : (typeof obj === 'string' ? obj : JSON.stringify(obj))); return true; };
    if (analytics && (p.startsWith('/api/admin-analytics/') || p === '/api/admin-analytics')) {   // item 6: bearer identity is resolved first; headers alone are never enough
      const v = await who(q); q._shAuth = v && !v.revoked ? { address: v.address, sid: v.sid || 'xaman' } : null; if (v && v.revoked) q._revoked = true;
      return analytics.handle(q, s, u);
    }
    if (p === '/api/ops-alerts' && ops) {   // item 5: staff-only read of this node's ops notices (log ring); nothing is ever mailed or sent
      if (q.method !== 'GET') return send(405, { error: 'method' }); const v = await who(q);
      if (!v || v.revoked) return send(401, { error: 'auth-required' }); if (!staff.has(v.address)) return send(403, { error: 'forbidden' });
      return send(200, { ok: true, info: ops.info(), recent: ops.recent(Math.min(300, Number(u.searchParams.get('limit')) || 50)) }); }
    if (p === '/api/raven-check' && (q.method === 'GET' || q.method === 'HEAD')) { stats.raven++; const a = String(u.searchParams.get('address') || '').trim();
      if (!isAddr(a)) return send(400, { address: a, error: 'bad-address' }); return send(200, await dockInfo(a)); }
    if (p === '/api/player-dock') { stats.dock++;
      if (q.method !== 'GET') return send(405, { error: 'method' });
      const a = String(u.searchParams.get('address') || '').trim(), v = await who(q);
      if (!v || v.revoked || v.address !== a) return send(401, { error: 'auth-required', reason: v ? (v.revoked ? 'revoked' : 'bad-token') : whyNot(q) });
      return send(200, await dockInfo(a)); }
    if (p === '/api/xaman-auth/session') {
      const a = String(u.searchParams.get('address') || ''), sid = String(u.searchParams.get('sid') || ''), v = await who(q);
      if (v && v.revoked) return send(200, { ok: false, analyticsOnly: false, reason: 'superseded' });
      return send(200, v && v.address === a && (v.sid || '') === sid ? { ok: true, analyticsOnly: false } : { ok: false, analyticsOnly: false, reason: 'invalid' }); }
    if (p === '/api/xaman-auth/announce') { stats.announce++;
      if (q.method !== 'POST') return send(405, { error: 'method' }); q.resume();
      const v = await who(q); if (!v) return send(401, { error: 'auth-required' }); if (v.revoked) return send(401, { error: 'auth-required', reason: 'revoked' });
      return send(200, { ok: true, current: true, sid: v.sid || null }); }
    if (p === '/api/xaman-auth/status') {   // Pages worker /refresh asks this BEFORE it issues a new token (Bearer = the old sh-session token). Read-only: does not register the token.
      if (q.method !== 'GET') return send(405, { error: 'method' }); const tok = bearerOf(q); const v = tok && auth ? await auth.verify(tok) : null;
      if (!v) return send(401, { error: 'auth-required', reason: whyNot(q) });
      if (!sessions || v.via !== 'sh-session') { const body = { ok: true, status: 'current', address: v.address, sid: v.sid || null, current: v.sid || null }; return send(200, { ...body, proof: proofOf(body) }); }
      const cur = sessions.recs.get(v.address), st = sessions.status(v), status = st === 'current' ? 'current' : cur && cur.sid === v.sid && cur.ended ? 'ended' : 'revoked';
      const body = { ok: status === 'current', status, address: v.address, sid: v.sid || null, current: cur && !cur.ended ? cur.sid : null };
      return send(200, { ...body, proof: proofOf(body) }); }
    if (p === '/api/xaman-auth/end') {
      if (q.method !== 'POST') return send(405, { error: 'method' }); q.resume();
      const v = await who(q); if (v && !v.revoked && sessions && v.via === 'sh-session') sessions.end(v); return send(200, { ok: true }); }
    if (p === '/api/xaman-auth/watch') { stats.watch++;
      const a = String(u.searchParams.get('address') || ''), sid = String(u.searchParams.get('sid') || ''), tok = u.searchParams.get('token');
      if (tok && !q.headers.authorization) q.headers.authorization = 'Bearer ' + tok;
      const ip = String((q.socket && q.socket.remoteAddress) || ''), n = sseIp.get(ip) || 0;
      if (n >= SSE_PER_IP) return send(429, { error: 'slow-down' }, { 'retry-after': '30' });
      const v = await who(q), ok = !!(v && !v.revoked && v.address === a && (v.sid || '') === sid);
      s.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      if (!ok) { s.end('event: revoked\ndata: {}\n\n'); return true; }
      s.write('retry: 2000\nevent: ok\ndata: {}\n\n'); sseIp.set(ip, n + 1);
      const w = { a, sid, res: s }; sse.add(w); const hb = setInterval(() => { try { s.write(': hb\n\n'); } catch {} }, 15000); if (hb.unref) hb.unref();
      const done = () => { clearInterval(hb); if (sse.delete(w) || true) { const k = (sseIp.get(ip) || 1) - 1; if (k > 0) sseIp.set(ip, k); else sseIp.delete(ip); } };
      q.on('close', done); return true; }
    if (p === '/api/tickets' && (q.method === 'GET' || q.method === 'HEAD')) { stats.tickets++; return send(200, ticketsInfo()); }
    if (p === '/api/starmap' && (q.method === 'GET' || q.method === 'HEAD')) { stats.starmap++;
      if (u.searchParams.get('ledger')) return send(400, { error: 'ledger-not-supported' });
      return send(200, starmapOut(u.searchParams.get('mode') === 'active' ? 'active' : 'funding')); }
    return false;
  }
  return { handle, watchers, dockInfo, ticketsInfo, info: () => ({ ...stats, sse: sse.size }) };
}
