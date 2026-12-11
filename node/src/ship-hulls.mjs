// t2758: NFT hull ownership for the cluster hunt (port of droplet server/xahau/ship-nfts.mjs, same URI rules and Issuer filter).
// READ-ONLY RPC: account_objects type uri_token PINNED to the K ledger of the session (ledger_index = close.ledgerIndex), so every node reads the
// same ledger and gets the same answer; the result goes into the session config (cfgHash). No keys, no signing, never fetches the URI.
// Only OFFICIAL ships count: URIToken.Issuer must be the ship-mint hook account (default mainnet rMint; settings game.shipIssuers overrides).
export const MAINNET_SHIP_ISSUER = 'rMintN287Tm38htZAV9Xn1Hkzqu1no1g49';
const URI_RE = /^spacehunt:ship:v(\d+):(\d{1,4})(?::(\d{1,8}))?$/i;
const IPFS_URI_RE = /^ipfs:\/\/b[a-z2-7]{40,100}\/(\d{4})\.json#(\d{4,8})$/;
const V6_HOST = 'violet-defeated-hoverfly-501.mypinata.cloud';
const V6_META_CID = 'bafybeibqxio2s33lv74j4mtwkqxln2fvi4yt5x723heuexlshxepemysky';
const V6_URI_RE = new RegExp('^https://' + V6_HOST.replace(/\./g, '\\.') + '/ipfs/' + V6_META_CID + '/(\\d{4})\\.json\\?s=(\\d{4,8})$');
const hexToUtf8 = hex => { try { return hex ? Buffer.from(String(hex).replace(/^0x/i, ''), 'hex').toString('utf8') : ''; } catch { return ''; } };
export function shipIdFromUri(uri) {
  const s = String(uri || '').trim(); if (s.length > 256) return null;
  const m = s.match(URI_RE), v3 = m ? null : (s.match(IPFS_URI_RE) || s.match(V6_URI_RE)); if (!m && !v3) return null;
  const id = Number(m ? m[2] : v3[1]); return Number.isFinite(id) && id >= 1 && id <= 99 ? id : null;
}
export function hullIdsFromUriTokens(objects, issuers = [MAINNET_SHIP_ISSUER]) {
  const allow = new Set(issuers || []), ids = new Set();
  for (const o of objects || []) { if (!o || !allow.has(o.Issuer)) continue; const id = shipIdFromUri(hexToUtf8(o.URI)); if (id) ids.add(id); }
  return [...ids].sort((a, b) => a - b);
}
// rpc(method, params) -> result (throws on error; e.rpc = error code). -> { [address]: [ids] } (only addresses that own >= 1 official hull)
export async function hullsAt(rpc, addresses, ledgerIndex, { issuers = [MAINNET_SHIP_ISSUER], maxPages = 10 } = {}) {
  if (!Number.isInteger(ledgerIndex) || ledgerIndex < 1) throw new Error('hulls: K ledger index required');
  const out = {};
  for (const account of [...new Set(addresses)].sort()) {
    const objects = []; let marker;
    for (let page = 0; page < maxPages; page++) {
      let r; try { r = await rpc('account_objects', { account, type: 'uri_token', ledger_index: ledgerIndex, limit: 200, ...(marker ? { marker } : {}) }); }
      catch (e) { if (e && e.rpc === 'actNotFound') break; throw e; }
      objects.push(...((r && r.account_objects) || [])); marker = r && r.marker; if (!marker) break;
      if (page === maxPages - 1) throw new Error('hulls: too many URITokens for ' + account);   // never a partial (node-dependent) answer
    }
    const ids = hullIdsFromUriTokens(objects, issuers); if (ids.length) out[account] = ids;
  }
  return out;
}
