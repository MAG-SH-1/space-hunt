// Ship-mint fulfillment (captain rule: player gets a full NFT, no unsold stock on the issuer):
// after the ship-mint hook emits Remit(MintURIToken) from the hook account, the ISSUER
// attaches compact XahauCards-style remarks (xahau-nft-remark/v1: schema + meta, meta.image = ipfs://<CID> of the
// full card from nft-ships/ipfs-cards-manifest.json) by running attach-ship-remarks.mjs.
// --legacy-webp switches back to the old on-ledger WebP packages nft-ships/mint/NN-*-framed (27 img parts).
//   node hooks/ship-mint-fulfill.mjs [--pay=<Payment tx hash>] [--backfill] [--watch] [--submit] [--wallet=<file>] [--legacy-webp]
//   --pay=H     wait for the Remit emitted by that player Payment and attach its ship (used by smoke)
//   --backfill  scan account_tx of the hook account for past Remit mints
//   --watch     subscribe and handle new validated Remit mints
//   --submit    actually run attach (default: only print the plan)
// TESTNET ONLY. Seed is never read here except by the child attach script (which never prints it).
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { parseShipUri } from './ship-ipfs-meta.mjs';   // v1/v2 passport + v3 ipfs://…/LLLL.json#SSSS
const require = createRequire(new URL('../nft-ships/package.json', import.meta.url));
const { Client } = require('xahau');

const arg = (k, d) => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = k => process.argv.includes(`--${k}`);
const WSS = process.env.WSS || 'wss://xahau-test.net';
const WALLET = arg('wallet', '/workspace/secrets/xahau-testnet-spacehunt-pwa-wallet.json');
const HOOK = arg('account', JSON.parse(readFileSync(WALLET, 'utf8')).address);
const MINT_DIR = new URL('../nft-ships/mint/', import.meta.url).pathname;
const ATTACH = new URL('./attach-ship-remarks.mjs', import.meta.url).pathname;
const h2s = h => Buffer.from(h || '', 'hex').toString('utf8');
const done = new Set();
const MAN = JSON.parse(readFileSync(new URL('../nft-ships/ipfs-cards-manifest.json', import.meta.url), 'utf8'));

const pkgFor = n => {
  const nn = String(n).padStart(2, '0');
  const d = readdirSync(MINT_DIR).find(x => x.startsWith(nn + '-') && x.endsWith('-framed'));
  return d ? MINT_DIR + d : null;
};
// emitted Remit → CreatedNode URIToken in meta gives the token id + URI
const minted = (tx, meta) => {
  if (tx.TransactionType !== 'Remit' || tx.Account !== HOOK || meta?.TransactionResult !== 'tesSUCCESS') return [];
  return (meta.AffectedNodes || []).map(n => n.CreatedNode).filter(c => c?.LedgerEntryType === 'URIToken')
    .map(c => ({ id: c.LedgerIndex, uri: h2s(c.NewFields?.URI), owner: c.NewFields?.Owner }));
};
const handle = async (client, t) => {
  if (done.has(t.id)) return; done.add(t.id);
  const pu = parseShipUri(t.uri); if (!pu) return; const m = [t.uri, String(pu.look)];   // v1:LLLL | v2:LLLL:SSSS | v3 ipfs://…/LLLL.json#SSSS → look
  const le = (await client.request({ command: 'ledger_entry', index: t.id, ledger_index: 'validated' })).result.node;
  if ((le.Remarks || []).length) return console.log(`${t.uri} ${t.id}: already has ${le.Remarks.length} remarks`);
  let argv = [ATTACH, `--token=${t.id}`, `--wallet=${WALLET}`];
  if (has('legacy-webp')) {
    const pkg = pkgFor(+m[1]);
    if (!pkg) return console.log(`${t.uri} ${t.id}: no framed package for look ${m[1]}`);
    argv.push(`--package=${pkg}`);
  } else if (!MAN.ships.some(x => x.look === +m[1])) return console.log(`${t.uri} ${t.id}: look ${m[1]} not in IPFS manifest`);
  console.log(`${t.uri} ${t.id} owner ${t.owner} → ${has('submit') ? 'attach' : 'plan:'} node ${argv.join(' ')}`);
  if (has('submit')) { try { execFileSync(process.execPath, argv, { stdio: 'inherit' }); } catch (e) { done.delete(t.id); console.error(`attach failed for ${t.id}: ${e.message}`); if (!has('watch')) throw e; } }
};

const client = new Client(WSS);
await client.connect();
if ((client.networkID ?? 21338) !== 21338) throw new Error('testnet only');
if (arg('pay')) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const p = (await client.request({ command: 'tx', transaction: arg('pay') })).result;
  const em = (p.meta?.HookEmissions || []).map(h => h.HookEmission.EmittedTxnID);
  if (!em.length) throw new Error('payment has no hook emissions: ' + p.meta?.TransactionResult);
  for (const id of em) {
    let r = null;
    for (let i = 0; i < 30; i++) { try { r = (await client.request({ command: 'tx', transaction: id })).result; } catch {} if (r?.validated) break; await sleep(2000); }
    if (!r?.validated) throw new Error('emitted Remit not validated: ' + id);
    console.log('Remit', id, r.meta.TransactionResult);
    for (const t of minted(r.tx_json || r, r.meta)) await handle(client, t);
  }
}
if (has('backfill')) {
  let marker;
  do {
    const r = (await client.request({ command: 'account_tx', account: HOOK, limit: 200, marker })).result;
    for (const x of r.transactions) for (const t of minted(x.tx || x.tx_json, x.meta)) await handle(client, t);
    marker = r.marker;
  } while (marker);
}
if (has('watch')) {
  await client.request({ command: 'subscribe', accounts: [HOOK] });
  client.on('transaction', ev => { if (ev.validated) for (const t of minted(ev.transaction || ev.tx_json, ev.meta)) handle(client, t).catch(e => console.error(e.message)); });
  console.log('watching', HOOK, '(Ctrl+C to stop)');
} else await client.disconnect();
