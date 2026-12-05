// t2091 (PLAN §19.4): who may talk to a node from a browser. The game page lives on https://spacehunt.space (GitHub Pages) and
// calls nodes on other origins (wss://host:port, https://host:port).
//  - WebSocket has no CORS: the gateway checks Origin itself on '/play' (and any player socket). A request WITHOUT Origin is a
//    non-browser client (bots, tests, the DO panel) and is allowed: Origin only stops other web sites from using a player's browser.
//  - HTTP: Access-Control-Allow-Origin echoes an allowed origin only (never '*'), no credentials (nodes use no cookies),
//    preflight OPTIONS answered with the methods/headers the client uses.
export const DEFAULT_ORIGINS = ['https://spacehunt.space', 'https://www.spacehunt.space'];
export function originList(cfg) {
  const extra = (cfg && Array.isArray(cfg.origins)) ? cfg.origins : [];
  return [...new Set([...DEFAULT_ORIGINS, ...extra].map(o => String(o).replace(/\/+$/, '').toLowerCase()))];
}
// patterns: exact origins, or 'https://*.ipfs.dweb.link' style wildcards for one label (IPFS gateway mirror)
export function originAllowed(origin, list = DEFAULT_ORIGINS) {
  if (origin === undefined || origin === null || origin === '') return true;   // non-browser client
  const o = String(origin).toLowerCase();
  if (o === 'null') return false;
  for (const p of list) {
    if (p === o) return true;
    const i = p.indexOf('://*.'); if (i > 0) { const scheme = p.slice(0, i + 3), suffix = p.slice(i + 4);
      if (o.startsWith(scheme) && o.endsWith(suffix) && !o.slice(scheme.length, o.length - suffix.length).includes('.') && o.length > scheme.length + suffix.length) return true; }
  }
  return false;
}
export function corsHeaders(origin, list) {
  if (!origin || !originAllowed(origin, list)) return {};
  return { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-shevr-sig, x-shevr-addr, authorization, x-hunt-address, x-hunt-sid', 'access-control-max-age': '600' };
}
// returns true when the request was fully answered (preflight or refused)
export function applyCors(req, res, list) {
  const origin = req.headers.origin;
  if (origin && !originAllowed(origin, list)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end('{"error":"origin"}'); return true; }
  for (const [k, v] of Object.entries(corsHeaders(origin, list))) res.setHeader(k, v);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
  return false;
}
