import '../locales/runtime.js';
// Владение NFT-корпусами — ЕДИНСТВЕННОЕ клиентское место проверки Xahau.
// Профиль (player-profile.js / main.js) зовёт getOwnedShipIds(account, { authAddress }).
// t1889/t1891: no all-hulls override. Every wallet gets only Starter plus official mainnet rMint URITokens via /api/ship-nfts.
// ?ownShips / ?nftStub / STUB — только localhost/dev; на spacehunt.space не открывают чужие корпуса.
import { listShips } from './nft-ships.js';

export const NFT_SHIP_OWNERSHIP_STUB = false;   // t1116u: прод — без глобального unlock
export const NFT_SHIPS_ALL_UNLOCKED = false;
export const NFT_SHIP_STUB_ALLOW = [1, 4, 12, 16];

const qs = (() => { try { return new URLSearchParams(location.search); } catch (_) { return new URLSearchParams(); } })();
const qsOwn = (() => {
  const v = qs.get('ownShips');
  if (v == null) return null;
  if (v === 'all' || v === '*') return listShips().map(s => s.id);
  return v.split(',').map(Number).filter(n => n > 0);
})();
const forceStub = qs.get('nftStub') === '1' || qs.get('nftStub') === 'true';

function isDevHost() {
  try {
    const h = String(location.hostname || '');
    return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h.endsWith('.local');
  } catch (_) { return false; }
}

const cache = { key: '', at: 0, ids: [], counts: {}, fresh: false };
const CACHE_MS = 60_000;

async function fetchOwnedFromApi(account) {
  const r = await fetch('/api/ship-nfts?address=' + encodeURIComponent(account) + (cache.fresh ? '&fresh=1' : ''), { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j || j.ok === false) throw new Error((j && j.error) || ('HTTP ' + r.status));
  const ids = Array.isArray(j.ids) ? j.ids.map(Number).filter(n => n > 0) : [];
  const known = new Set(listShips().map(s => s.id));
  const counts = {};
  if (Array.isArray(j.tokens)) for (const t of j.tokens) { const id = Number(t && t.id); if (known.has(id)) counts[id] = (counts[id] || 0) + 1; }
  for (const id of ids) if (known.has(id) && !counts[id]) counts[id] = 1;
  return { ids: [...new Set(ids.filter(id => known.has(id)))].sort((a, b) => a - b), counts };
}
let lastCounts = {};
export function getOwnedShipCounts() { return Object.assign({}, lastCounts); }
const countsOf = ids => { const c = {}; for (const id of ids) c[id] = (c[id] || 0) + 1; return c; };

/** @param {string|null} account
 *  @param {{ authAddress?: string|null }} [opts] */
export async function getOwnedShipIds(account, opts = {}) {
  const all = listShips().map(s => s.id);
  const dev = isDevHost();
  if (dev && qsOwn) { lastCounts = countsOf(qsOwn.filter(id => all.includes(id))); return all.filter(id => qsOwn.includes(id)); }
  if (dev && (forceStub || NFT_SHIP_OWNERSHIP_STUB)) {
    const ids = NFT_SHIPS_ALL_UNLOCKED ? all : all.filter(id => NFT_SHIP_STUB_ALLOW.includes(id));
    lastCounts = countsOf(ids); return ids;
  }
  if (!account) { lastCounts = {}; return []; }
  const now = Date.now();
  if (cache.key === account && now - cache.at < CACHE_MS) { lastCounts = cache.counts; return cache.ids.slice(); }
  try {
    const { ids, counts } = await fetchOwnedFromApi(account);
    cache.key = account; cache.at = now; cache.ids = ids; cache.counts = counts; cache.fresh = false;
    lastCounts = counts;
    return ids.slice();
  } catch (e) {
    console.warn('ship-nfts', e);
    if (cache.key === account && cache.ids.length) { lastCounts = cache.counts; return cache.ids.slice(); }
    lastCounts = {};
    return [];
  }
}

export function clearOwnedCache() { cache.key = ''; cache.at = 0; cache.ids = []; cache.counts = {}; cache.fresh = true; lastCounts = {}; }

export const ownershipNote = () => {
  if (isDevHost() && qsOwn) return globalThis.SpaceHuntI18n.t("m0771");
  if (isDevHost() && (forceStub || NFT_SHIP_OWNERSHIP_STUB)) {
    return globalThis.SpaceHuntI18n.t("m1507",{p0:(NFT_SHIPS_ALL_UNLOCKED ? globalThis.SpaceHuntI18n.t("m0773") : globalThis.SpaceHuntI18n.t("m0774"))});
  }
  return globalThis.SpaceHuntI18n.t("m0775");
};

// t1889: parse official mainnet rMint v6 URI (look = catalog id). Used if /api/ship-mint-watch still returns shipId null.
const V6_HOST = 'violet-defeated-hoverfly-501.mypinata.cloud';
const V6_META_CID = 'bafybeibqxio2s33lv74j4mtwkqxln2fvi4yt5x723heuexlshxepemysky';
const V6_URI_RE = new RegExp('^https://' + V6_HOST.replace(/\./g, '\\.') + '/ipfs/' + V6_META_CID + '/(\\d{4})\\.json\\?s=(\\d{4,8})$');
export function shipIdFromMintUri(uri) {
  const s = String(uri || '').trim();
  const m = s.match(V6_URI_RE);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isFinite(id) && id >= 1 && id <= 99 ? id : null;
}
