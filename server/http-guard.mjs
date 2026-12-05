// t1301u: server-only HTTP hardening helpers (never web-served: the static allow-list below does not include server files).
//   clientIp   — the real client behind Caddy (last X-Forwarded-For entry, trusted ONLY when the TCP peer is loopback)
//   createLimiter — fixed-window per-key counters with bounded memory
//   createConnCap — concurrent long-lived connections per key + total
//   publicFile — static allow-list: only files the browser client needs (game, chat, chart, loader CSS, NFT cards/thumbs)
const LOOP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
export function clientIp(req) {
  const peer = String((req && req.socket && req.socket.remoteAddress) || '');
  if (LOOP.has(peer)) {
    const xff = String((req.headers && req.headers['x-forwarded-for']) || '');
    if (xff) { const last = xff.split(',').map(s => s.trim()).filter(Boolean).pop() || ''; if (last && last.length <= 64 && /^[0-9a-fA-F:.]+$/.test(last)) return last; }
  }
  return peer || 'unknown';
}
export function createLimiter({ windowMs = 60000, max = 60, maxKeys = 50000 } = {}) {
  const m = new Map();
  return {
    hit(key, now = Date.now()) {
      let e = m.get(key);
      if (!e || now - e.at >= windowMs) { e = { at: now, n: 0 }; m.delete(key); m.set(key, e); }
      e.n++;
      if (m.size > maxKeys) { for (const [k, v] of m) { if (now - v.at >= windowMs || m.size > maxKeys) m.delete(k); if (m.size <= maxKeys * 0.9) break; } }
      return e.n <= max;
    },
    size: () => m.size,
  };
}
export function createConnCap({ perKey = 12, total = 3000 } = {}) {
  const m = new Map(); let all = 0;
  return {
    acquire(key) {
      const n = m.get(key) || 0;
      if (n >= perKey || all >= total) return null;
      m.set(key, n + 1); all++;
      let done = false;
      return () => { if (done) return; done = true; all--; const k = (m.get(key) || 1) - 1; if (k <= 0) m.delete(key); else m.set(key, k); };
    },
    count: key => key == null ? all : (m.get(key) || 0),
  };
}
// rel = path relative to the app root, '/'-separated, no leading slash (after the 3d/ fallback and index.html resolution)
const EXT = /\.(?:html|js|mjs|css|png|jpe?g|webp|ico|svg|woff2|glb|ogg|mp3|wav|webmanifest|json)$/i;
const RULES = [
  /^3d\/(?:index|maintenance)\.html$/,
  /^3d\/[^/]+\.(?:js|mjs|css|webmanifest)$/,
  /^3d\/(?:icons|fonts|mint)\/[^/]+$/,
  /^3d\/music\/[^/]+\.(?:ogg|mp3|wav)$/,
  /^3d\/sfx\/[^/]+\.(?:wav|ogg|mp3)$/,
  /^3d\/models\/bio-ship\.glb$/,
  /^3d\/vendor\/(?:[^/]+\/)*[^/]+\.js$/,
  /^3d\/fixtures\/[^/]+\.json$/,
  /^comms\/[^/]+\.(?:html|js|css)$/,
  /^locales\/runtime\.js$/,
  /^chart\/index\.html$/,
  /^nft-ships\/thumbs\/[^/]+\.(?:jpg|webp|png)$/,
  /^nft-ships\/cards\/(?:sm\/)?[^/]+\.(?:png|webp|jpg)$/,
  /^pwa\/(?:spacehunt-loader\.html|loader-[^/]+\.css)$/,
  /^shevr-admin\.(?:html|js|css)$/,                // SH+Evr read-only bank view (data from /api/shevr/status, local only)
];
const DENY = [
  /(^|\/)[._]/,                                    // dotfiles, _bak*, _pre-*, __pycache__
  /\.bak|\.tmp|\.corrupt/i,
  /^3d\/(?:test-[^/]*|shot\.mjs|duel\.mjs|cargo\.mjs|serve\.mjs)$/,   // tests / screenshot / dev server scripts
];
export function publicFile(rel) {
  rel = String(rel || '').replace(/\\/g, '/');
  if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) return false;
  if (!EXT.test(rel)) return false;
  if (DENY.some(r => r.test(rel))) return false;
  return RULES.some(r => r.test(rel));
}
