// Owned Space Hunt ship URITokens on Xahau (mainnet rMint by default).
// Match: URI passport `spacehunt:ship:v1:LLLL` (legacy) or `spacehunt:ship:v2:LLLL:SSSS` (random look : serial, mints #5…#13)
//        or v3 (2026-10-31, Xaman image) `ipfs://<metaDirCID>/LLLL.json#SSSS` (XLS-35 JSON; #SSSS fragment = serial)
//        or v6 (2026-11-08, t1216) `https://<gw>/ipfs/<cid>/LLLL.json?s=SSSS` (public JSON, serial in query)
//        → catalog ship id LLLL (1…20). Serial is only for URI uniqueness at the issuer.
// Access model (captain, 2026-10-30): raven → entry to the game; ship NFT → access to hull selection.
// Only OFFICIAL ships count: URIToken.Issuer must equal the ship-mint hook account
// (env SHIP_ISSUER, comma-separated allowed; default mainnet rMint).
// A `spacehunt:ship:…` URI minted by any other wallet is ignored (anyone can mint any URI).
import { ticketConfig } from './config.mjs';

export const MAINNET_SHIP_ISSUER = 'rMintN287Tm38htZAV9Xn1Hkzqu1no1g49';
export const TESTNET_SHIP_ISSUER = 'rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp'; // historical export only; live default is mainnet rMint
/** Allowed ship issuers: SHIP_ISSUER env (comma list) or the mainnet mint hook. */
export function shipIssuers(env = process.env) {
  const raw = String(env.SHIP_ISSUER || '').trim();
  const list = raw ? raw.split(',').map(s => s.trim()).filter(Boolean) : [MAINNET_SHIP_ISSUER];
  return list;
}

const URI_RE = /^spacehunt:ship:v(\d+):(\d{1,4})(?::(\d{1,8}))?$/i;
const IPFS_URI_RE = /^ipfs:\/\/b[a-z2-7]{40,100}\/(\d{4})\.json#(\d{4,8})$/;   // v3: look = group 1
// v6 (t1216): public HTTPS JSON, serial in query: https://<gateway>/ipfs/<v6 meta dir CID>/LLLL.json?s=SSSS (look = group 1).
// Authenticity comes ONLY from the Issuer filter below (ledger), never from the URI. The URI shape is additionally pinned to the exact
// bytes the v6 hook mints (hook params URI base + SEP): one gateway host, one metadata CID, 4-digit look, 4..8-digit serial, nothing else
// (no userinfo/port/path variants/extra query/fragment/upper-case). The server NEVER fetches this URL; it is parsed as a string only.
const V6_HOST = 'violet-defeated-hoverfly-501.mypinata.cloud';
const V6_META_CID = 'bafybeibqxio2s33lv74j4mtwkqxln2fvi4yt5x723heuexlshxepemysky'; // mainnet t1334 / t1762
const V6_URI_RE = new RegExp('^https://' + V6_HOST.replace(/\./g, '\\.') + '/ipfs/' + V6_META_CID + '/(\\d{4})\\.json\\?s=(\\d{4,8})$');
const CACHE_MS = 60_000;
const cache = new Map(); // address → { at, value }

function hexToUtf8(hex) {
  if (!hex) return '';
  try { return Buffer.from(String(hex).replace(/^0x/i, ''), 'hex').toString('utf8'); }
  catch { return ''; }
}

export function shipIdFromUri(uri) {
  const s = String(uri || '').trim();
  if (s.length > 256) return null;   // URIToken URI is at most 256 bytes on ledger
  const m = s.match(URI_RE), v3 = m ? null : (s.match(IPFS_URI_RE) || s.match(V6_URI_RE));
  if (!m && !v3) return null;
  const id = Number(m ? m[2] : v3[1]);
  return Number.isFinite(id) && id >= 1 && id <= 99 ? id : null;
}

async function rpcCall(rpc, method, params, fetchImpl, ms = 10000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetchImpl(rpc, {
      method: 'POST', signal: ac.signal,
      headers: { 'content-type': 'application/json', 'user-agent': 'space-hunt-ships' },
      body: JSON.stringify({ method, params: [params] }),
    });
    if (!r.ok) throw new Error('RPC HTTP ' + r.status);
    const j = await r.json();
    return j.result || j;
  } finally { clearTimeout(t); }
}

/** Paginate account_objects type uri_token. */
export async function fetchUriTokens(rpc, account, { fetchImpl = globalThis.fetch, limit = 200 } = {}) {
  const objects = [];
  let marker;
  for (let page = 0; page < 20; page++) {
    const res = await rpcCall(rpc, 'account_objects', {
      account, type: 'uri_token', ledger_index: 'validated', limit,
      ...(marker ? { marker } : {}),
    }, fetchImpl);
    if (res.error) {
      if (res.error === 'actNotFound') return { objects: [], notFound: true };
      const e = new Error(res.error_message || res.error); e.code = res.error; throw e;
    }
    objects.push(...(res.account_objects || []));
    marker = res.marker;
    if (!marker) break;
  }
  return { objects, notFound: false };
}

export function ownedShipsFromUriTokens(objects, issuers = shipIssuers()) {
  const allow = new Set(issuers || []);
  const byId = new Map();
  for (const o of objects || []) {
    if (!allow.has(o.Issuer)) continue;   // only ships minted by the official hook
    const uri = hexToUtf8(o.URI);
    const id = shipIdFromUri(uri);
    if (!id) continue;
    const prev = byId.get(id);
    if (!prev) byId.set(id, { id, uri, index: o.index, issuer: o.Issuer || null });
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function createShipNfts({ cfg = ticketConfig(), fetchImpl = globalThis.fetch, issuers = shipIssuers() } = {}) {
  return async function shipNfts(address, { fresh = false } = {}) {   // t744u: fresh — мимо 60-с кэша (сразу после минта)
    const addr = String(address || '').trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(addr)) {
      return { ok: false, address: addr, error: 'bad-address', ships: [], ids: [] };
    }
    const hit = cache.get(addr);
    if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    try {
      const { objects, notFound } = await fetchUriTokens(cfg.rpc, addr, { fetchImpl });
      const ships = ownedShipsFromUriTokens(objects, issuers);
      const value = {
        ok: true,
        address: addr,
        network: cfg.network,
        rpc: cfg.rpc,
        source: 'chain:account_objects',
        notFound: !!notFound,
        issuers,
        ships,
        ids: ships.map(s => s.id),
        // t744u: все официальные URIToken (без дедупа по id корпуса) — второй корпус той же модели тоже «новый»
        tokens: (objects || []).filter(o => new Set(issuers).has(o.Issuer)).map(o => ({ id: shipIdFromUri(hexToUtf8(o.URI)), index: o.index })).filter(t => t.id),
      };
      cache.set(addr, { at: Date.now(), value });
      return value;
    } catch (e) {
      return { ok: false, address: addr, error: String(e.message || e), ships: [], ids: [], source: 'chain:account_objects' };
    }
  };
}
