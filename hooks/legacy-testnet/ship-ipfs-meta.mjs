// Ship URIToken metadata (Space Hunt). English only in anything minted (capt. t680u, 2026-10-31): no name_ru / RU blurbs.
// Two layers:
//  1) Remarks (xahau-nft-remark/v1, for xahauwin): schema + meta.0..N-1 (JSON split ≤249 B), "image":"ipfs://<card CID>".
//  2) URI → XLS-35 JSON (for Xaman/bithomp/explorers, capt. t679u): mint URI v3 = ipfs://<META_DIR_CID>/LLLL.json#SSSS.
//     One JSON per look (20 files; Pinata free plan = 500 files, so 10k per-serial files are impossible). The serial lives in the
//     URL fragment: it keeps the URI unique at the issuer (URITokenID) and is never sent to the gateway (HTTP strips #…).
//     JSON has details.title / details.previewUrl.{thumbnail,regular,highres} + XLS-24-style name/description/image.
// Card CIDs: nft-ships/ipfs-cards-manifest.json. Thumbs + meta dir CIDs: nft-ships/xls35-manifest.json (build-xls35-meta.mjs).
import { readFileSync, existsSync } from 'node:fs';
export const MANIFEST = new URL('../nft-ships/ipfs-cards-manifest.json', import.meta.url).pathname;
export const XLS35_MANIFEST = new URL('../nft-ships/xls35-manifest.json', import.meta.url).pathname;
// Роялти: как XahauCards — 0%. URIToken без TransferFee; капитан 2026-10-29 снял meta royalty.
export const ROYALTY_BPS = Math.max(0, Math.min(10000, Number(process.env.SHIP_ROYALTY_BPS ?? 0) | 0));
export const ROYALTY_RECIPIENT = process.env.SHIP_ROYALTY_RECIPIENT || 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto';
export const GATEWAY = process.env.IPFS_GATEWAY || 'https://violet-defeated-hoverfly-501.mypinata.cloud/ipfs/';
export const ISSUER = 'rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp';
const s2h = x => Buffer.from(x, 'utf8').toString('hex').toUpperCase();
const cap = s => s[0].toUpperCase() + s.slice(1);
const pad4 = n => String(n).padStart(4, '0');
export const loadManifest = (p = MANIFEST) => JSON.parse(readFileSync(p, 'utf8'));
export const loadXls35Manifest = (p = XLS35_MANIFEST) => existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
// Legacy passport: spacehunt:ship:v1:LLLL | spacehunt:ship:v2:LLLL:SSSS.  v3 (2026-10-31): ipfs://<dirCID>/LLLL.json#SSSS
export const PASSPORT_RE = /^spacehunt:ship:v(\d+):(\d{1,4})(?::(\d{1,8}))?$/i;
export const IPFS_URI_RE = /^ipfs:\/\/(b[a-z2-7]{40,100})\/(\d{4})\.json#(\d{4,8})$/;
export const passportOf = (look, serial) => `spacehunt:ship:v2:${pad4(look)}:${pad4(serial)}`;
export const ipfsUriOf = (dirCid, look, serial) => `ipfs://${dirCid}/${pad4(look)}.json#${pad4(serial)}`;
export const parseShipUri = uri => {
  const s = String(uri || '').trim();
  let m = PASSPORT_RE.exec(s);
  if (m) return { v: +m[1], look: +m[2], serial: m[3] ? +m[3] : null, ser: m[3] || null, passport: s };
  m = IPFS_URI_RE.exec(s);
  if (m) return { v: 3, look: +m[2], serial: +m[3], ser: m[3], dirCid: m[1], passport: passportOf(+m[2], +m[3]) };
  return null;
};
const attrsOf = (s, serial) => {
  const a = [['Ship ID', s.look], ['Rarity', cap(s.rarity)], ['Role', s.role], ['Armor', s.armor], ['Weapon', s.weapon], ['Speed', s.speed], ['Shot', s.shot]];
  if (serial != null) a.push(['Serial', serial]);
  return a.map(([trait_type, value]) => ({ trait_type, value }));
};
const THUMBS_CID = (loadXls35Manifest() || {}).thumbs_cid;
export const thumbUrlOf = look => { if (!THUMBS_CID) throw new Error('xls35-manifest.json thumbs_cid missing'); return `${GATEWAY}${THUMBS_CID}/${pad4(look)}.jpg`; };
const descOf = (s, man) => `Space Hunt ship. ${cap(s.rarity)} ${s.role}. Max supply ${man.supply_cap}.`;
// Remarks meta (xahau-nft-remark/v1). EN only. onchain.uri = the real ledger URI (passport v2 again since v5; ipfs v3 = #16-#17).
export function shipMeta(uri, manifest = loadManifest()) {
  const u = parseShipUri(uri); if (!u) throw new Error('not a ship URI: ' + uri);
  const s = manifest.ships.find(x => x.look === u.look); if (!s) throw new Error('look not in IPFS manifest: ' + u.look);
  const tag = u.ser ? ` #${u.ser}` : '';
  return {
    s: 'spacehunt.ship/v2', name: `${s.name}${tag}`,
    description: descOf(s, manifest),
    // v5 (2026-10-31, capt. t681u/t682u, XahauCards pattern): primary image = HTTPS (Cards: https://xahaucards.com/card/….webp).
    // Xaman reads Remarks meta.image; ipfs:// is not rendered there. image = small JPEG thumb (432x576, ~70 KB);
    // image_url + image_sha256 = full card PNG over HTTPS.
    image: thumbUrlOf(s.look), image_url: GATEWAY + s.cid, image_sha256: s.sha256,
    attributes: attrsOf(s, u.serial),
    ...(ROYALTY_BPS ? { seller_fee_basis_points: ROYALTY_BPS, fee_recipient: ROYALTY_RECIPIENT } : {}),
    onchain: { uri, look: s.look, serial: u.serial },
  };
}
// XLS-35 JSON served at the v3 mint URI (one per look; serial = URI fragment, not in the file). Cannot contain its own URI
// (dir CID is a hash of these files). EN only.
export function shipXls35(look, manifest = loadManifest(), x = loadXls35Manifest()) {
  const s = manifest.ships.find(z => z.look === look); if (!s) throw new Error('look not in manifest: ' + look);
  if (!x || !x.thumbs_cid) throw new Error('xls35-manifest.json thumbs_cid missing');
  const card = GATEWAY + s.cid, thumb = `${GATEWAY}${x.thumbs_cid}/${pad4(look)}.jpg`;
  return {
    details: {
      title: s.name,
      publisher: { name: 'Space Hunt', url: `https://pwa.exposed/${ISSUER}` },
      previewUrl: { thumbnail: thumb, regular: card, highres: card },
      group: { code: 'spacehunt-ships', title: 'Space Hunt Ships' },
      attachments: [{ description: `Full card PNG ${s.w}x${s.h}`, filename: s.file, url: `ipfs://${s.cid}` }],
    },
    name: s.name,
    description: descOf(s, manifest) + ' Serial number = the #SSSS fragment of the token URI.',
    image: `ipfs://${s.cid}`, image_url: card, image_sha256: s.sha256, image_mime: s.mime,
    thumbnail: thumb,
    collection: { name: 'Space Hunt Ships', family: 'Space Hunt' },
    attributes: attrsOf(s, null),
    spacehunt: { look, supply_cap: manifest.supply_cap, issuer: ISSUER, network: 'xahau-testnet', uri: 'ipfs://<dir>/LLLL.json#SSSS' },
  };
}
export function shipRemarks(uri, manifest) {
  const meta = shipMeta(uri, manifest), parts = []; let cur = '';
  for (const ch of JSON.stringify(meta)) { if (Buffer.byteLength(cur + ch) > 249) { parts.push(cur); cur = ''; } cur += ch; }
  if (cur) parts.push(cur);
  const schema = { std: 'xahau-nft-remark/v1', meta: { parts: parts.length } };
  return { meta, remarks: [{ Remark: { RemarkName: s2h('schema'), RemarkValue: s2h(JSON.stringify(schema)), Flags: 1 } },
    ...parts.map((v, i) => ({ Remark: { RemarkName: s2h('meta.' + i), RemarkValue: s2h(v), Flags: 1 } }))] };
}
