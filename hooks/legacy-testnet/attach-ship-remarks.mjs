// Attach Remarks (xahau-nft-remark/v1) to an EXISTING hook-minted ship URIToken. Does NOT mint.
// Only the issuer (hook account) can SetRemarks; works after the token was Remitted to a player.
// Default (IPFS, XahauCards-style): schema + meta.N only, meta.image = ipfs://<CID> of the full card PNG
//   from nft-ships/ipfs-cards-manifest.json (no img.* parts):
//   node hooks/attach-ship-remarks.mjs --token=<URITokenID> [--manifest=<json>] [--wallet=…] [--dry]
// Legacy on-ledger WebP (27 img.* parts, v1 tokens 0001–0005 used this):
//   node hooks/attach-ship-remarks.mjs --token=<URITokenID> --package=<dir with package.json> [--batch=32] [--dry]
// TESTNET ONLY (NetworkID 21338). Seed is read from the wallet file and NEVER printed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(new URL('../nft-ships/package.json', import.meta.url));
const { Client, Wallet, encode } = require('xahau');

const arg = (k, d) => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const DRY = process.argv.includes('--dry');
const WSS = process.env.WSS || 'wss://xahau-test.net';
const TOKEN = (arg('token') || '').toUpperCase();
const LEGACY = !!arg('package');
const DIR = LEGACY ? path.resolve(arg('package')) : null;
const WALLET_FILE = arg('wallet', '/workspace/secrets/xahau-testnet-spacehunt-pwa-wallet.json');
const BATCH = Number(arg('batch', '32'));
if (!/^[0-9A-F]{64}$/.test(TOKEN)) throw new Error('--token=<64 hex URITokenID> required');
if (/mainnet|captain/i.test(WALLET_FILE) || /xahau-network|xahau\.network/i.test(WSS)) throw new Error('refusing: testnet only');

import { shipRemarks, loadManifest } from './ship-ipfs-meta.mjs';
const MAN = LEGACY ? null : loadManifest(arg('manifest'));
const pkg = LEGACY ? JSON.parse(readFileSync(path.join(DIR, 'package.json'), 'utf8')) : { uri: '(ipfs manifest)', remarks: [] };
import { parseShipUri } from './ship-ipfs-meta.mjs';   // passport v1/v2 + v3 ipfs://…/LLLL.json#SSSS
const s2h = x => Buffer.from(x, 'utf8').toString('hex').toUpperCase();
// v2 (random look): ledger URI spacehunt:ship:v2:LLLL:SSSS uses the look's framed package (pkg.uri = v1:LLLL);
// image remarks stay identical, meta is regenerated with the real URI + serial (split on UTF-8 char boundaries).
function remarksForUri(ledgerUri) {
  if (!LEGACY) return shipRemarks(ledgerUri, MAN).remarks;
  if (ledgerUri === pkg.uri) return pkg.remarks;
  const L = parseShipUri(ledgerUri), P = parseShipUri(pkg.uri);
  if (!L || !P || L.v < 2 || L.serial == null || L.look !== P.look) throw new Error(`URI mismatch: ledger "${ledgerUri}" vs package "${pkg.uri}"`);
  const nm = r => Buffer.from(r.Remark.RemarkName, 'hex').toString('utf8');
  const metaStr = pkg.remarks.filter(r => nm(r).startsWith('meta.')).sort((a, b) => +nm(a).split('.')[1] - +nm(b).split('.')[1])
    .map(r => Buffer.from(r.Remark.RemarkValue, 'hex')).reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0)).toString('utf8');
  const meta = JSON.parse(metaStr);
  const ser = ledgerUri.split(':').pop();
  meta.name = `${meta.name} · #${ser}`;
  meta.attributes = [...(meta.attributes || []), { trait_type: 'Serial', value: L.serial }];
  meta.onchain = { ...(meta.onchain || {}), uri: ledgerUri, serial: L.serial, look: L.look };
  const parts = []; let cur = '';
  for (const ch of JSON.stringify(meta)) { if (Buffer.byteLength(cur + ch) > 249) { parts.push(cur); cur = ''; } cur += ch; }
  if (cur) parts.push(cur);
  const schemaRow = pkg.remarks.find(r => nm(r) === 'schema');
  const schema = JSON.parse(Buffer.from(schemaRow.Remark.RemarkValue, 'hex').toString('utf8'));
  schema.meta.parts = parts.length;
  const out = [{ Remark: { RemarkName: s2h('schema'), RemarkValue: s2h(JSON.stringify(schema)), Flags: 1 } },
    ...parts.map((v, i) => ({ Remark: { RemarkName: s2h('meta.' + i), RemarkValue: s2h(v), Flags: 1 } })),
    ...pkg.remarks.filter(r => nm(r).startsWith('img.'))];
  if (out.length > 32) throw new Error('> 32 remarks after meta rebuild');
  return out;
}
if (pkg.remarks.length > 32) throw new Error('> 32 remarks');
const w = JSON.parse(readFileSync(WALLET_FILE, 'utf8'));
let wallet = Wallet.fromSeed(w.seed, w.algorithm ? { algorithm: w.algorithm } : undefined);
if (wallet.address !== w.address) wallet = Wallet.fromSeed(w.seed, { algorithm: 'secp256k1' });
if (wallet.address !== w.address) throw new Error('seed does not match address in wallet file');

const client = new Client(WSS);
await client.connect();
const netId = client.networkID ?? 21338;
if (netId !== 21338) { await client.disconnect(); throw new Error('not testnet 21338: ' + netId); }
const h2s = h => Buffer.from(h || '', 'hex').toString('utf8');
const entry = async () => (await client.request({ command: 'ledger_entry', index: TOKEN, ledger_index: 'validated' })).result.node;
const submit = async tx => {
  const prepared = await client.autofill({ ...tx, NetworkID: netId });
  try { // Xahau fee depends on tx size → ask fee(tx_blob), +20%
    const fr = await client.request({ command: 'fee', tx_blob: encode({ ...prepared, Fee: '0', SigningPubKey: wallet.publicKey }) });
    const need = BigInt(fr.result.drops.base_fee || '0'); const f = need + need / 5n + 1n;
    if (f > BigInt(prepared.Fee)) prepared.Fee = f.toString();
  } catch (e) { console.log('fee probe failed:', e.message); }
  console.log(tx.TransactionType, 'fee drops', prepared.Fee, DRY ? '(dry)' : '');
  if (DRY) return { hash: null, result: 'dry', fee: prepared.Fee };
  const res = await client.submitAndWait(wallet.sign(prepared).tx_blob);
  const result = res.result.meta.TransactionResult;
  console.log(' ->', res.result.hash, result);
  if (result !== 'tesSUCCESS') throw new Error(tx.TransactionType + ' failed: ' + result);
  return { hash: res.result.hash, result, fee: prepared.Fee };
};

const out = { network: 'xahau-testnet', networkID: netId, issuer: wallet.address, uritoken_id: TOKEN, package: DIR, package_uri: pkg.uri, txs: [] };
try {
  let le = await entry();
  if (le.LedgerEntryType !== 'URIToken') throw new Error('not a URIToken: ' + le.LedgerEntryType);
  if (le.Issuer !== wallet.address) throw new Error(`issuer mismatch: ledger ${le.Issuer} vs wallet ${wallet.address}`);
  const REMARKS = remarksForUri(h2s(le.URI));   // throws on URI/look mismatch
  out.owner = le.Owner;
  const have = new Set((le.Remarks || []).map(x => (x.Remark || x).RemarkName));
  const todo = REMARKS.filter(r => !have.has(r.Remark.RemarkName));
  console.log(`token ${TOKEN} uri=${pkg.uri} owner=${le.Owner} remarks on ledger=${have.size} to add=${todo.length}`);
  for (let i = 0; i < todo.length; i += BATCH) {
    const r = await submit({ TransactionType: 'SetRemarks', Account: wallet.address, ObjectID: TOKEN, Remarks: todo.slice(i, i + BATCH) });
    out.txs.push({ type: 'SetRemarks', remarks: todo.slice(i, i + BATCH).map(x => h2s(x.Remark.RemarkName)), ...r });
  }
  if (DRY) process.exit(0);
  le = await entry();
  const rows = (le.Remarks || []).map(x => x.Remark || x).map(x => ({ name: h2s(x.RemarkName), v: x.RemarkValue || '', flags: x.Flags ?? 0 }));
  const part = p => rows.filter(x => x.name.startsWith(p + '.')).sort((a, b) => +a.name.split('.')[1] - +b.name.split('.')[1]);
  const schema = JSON.parse(h2s(rows.find(x => x.name === 'schema').v));
  const meta = JSON.parse(Buffer.concat(part('meta').map(x => Buffer.from(x.v, 'hex'))).toString('utf8'));
  const RD = new URL('./attach-results/', import.meta.url).pathname; mkdirSync(RD, { recursive: true });
  const PU = parseShipUri(h2s(le.URI)); const tag = PU ? `v${PU.v}-${String(PU.look).padStart(4, '0')}${PU.ser ? '-' + PU.ser : ''}` : 'unknown';
  writeFileSync(path.join(RD, `${tag}-ledger-entry.json`), JSON.stringify(le, null, 2));
  let check;
  if (LEGACY) {
    const img = Buffer.concat(part('img').map(x => Buffer.from(x.v, 'hex')));
    const sha = createHash('sha256').update(img).digest('hex').toUpperCase();
    writeFileSync(path.join(RD, `${tag}-reconstructed.webp`), img);
    check = { mode: 'onledger-webp', img_bytes: img.length, img_sha256: sha,
      sha256_match: sha === schema.img.sha256.toUpperCase() && sha === pkg.schema.img.sha256.toUpperCase() };
  } else {
    const want = shipRemarks(h2s(le.URI), MAN);
    const ship = MAN.ships.find(x => `ipfs://${x.cid}` === meta.image || (meta.image_url || '').endsWith('/' + x.cid));   // v5: image = https thumb, image_url = card
    const local = ship && createHash('sha256').update(readFileSync(new URL(`../nft-ships/cards/${ship.file}`, import.meta.url))).digest('hex');
    check = { mode: 'ipfs', image: meta.image, image_url: meta.image_url, image_sha256: meta.image_sha256, img_parts_on_ledger: part('img').length,
      sha256_match: !!ship && JSON.stringify(meta) === JSON.stringify(want.meta) && local === meta.image_sha256 && ship.sha256 === meta.image_sha256 && schema.meta.parts === part('meta').length };
  }
  Object.assign(out, {
    uri_on_ledger: h2s(le.URI), flags: le.Flags, remark_count: rows.length, all_immutable: rows.every(x => x.flags & 1),
    meta_name: meta.name, ...check,
    explorer_token: `https://test.xahauexplorer.com/nft/${TOKEN}`,
    explorer_token_xrplwin: `https://xahau-testnet.xrplwin.com/nft/${TOKEN}`,
    explorer_txs: out.txs.filter(t => t.hash).map(t => `https://xahau-testnet.xrplwin.com/tx/${t.hash}`),
    verified_at: new Date().toISOString(),
  });
  writeFileSync(path.join(RD, `${tag}-attach-result.json`), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({ ...out, txs: out.txs.map(t => ({ hash: t.hash, result: t.result, fee: t.fee, n: t.remarks.length })) }, null, 2));
  if (!out.sha256_match) process.exitCode = 2;
} finally { await client.disconnect(); }
