// Smoke полной доставки на PWA-кошельке testnet: faucet-покупатель платит 10 XAH → хук Remit(MintURIToken v2: случайный облик)
// → ship-mint-fulfill.mjs --pay=<hash> --submit (issuer SetRemarks: schema + meta, image = ipfs://CID полной карточки)
// → у покупателя NFT с картинкой. Результат: hooks/ship-mint-fulfill-smoke-ipfs-results.json
//   node hooks/ship-mint-fulfill-smoke.mjs   (сид faucet только в памяти, PWA-сид читает дочерний скрипт, не печатается)
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { submitXahauTx } from '../xahau/hook-tx.mjs';
import { hookCounter } from './ship-mint-tx.mjs';
const RPC = 'https://xahau-test.net', WSS = 'wss://xahau-test.net', NET = 21338, PRICE = 10_000_000;
const HOOK = 'rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rpc = async (method, p) => (await (await fetch(RPC, { method: 'POST', body: JSON.stringify({ method, params: [p] }) })).json()).result;
const faucet = async () => { for (let i = 0; i < 12; i++) { const j = await (await fetch(RPC + '/accounts', { method: 'POST' })).json().catch(() => ({})); if (j?.account) return { address: j.account.classicAddress, seed: j.account.secret }; await sleep(5000); } throw new Error('faucet'); };
const B = await faucet(); console.log('buyer', B.address); await sleep(8000);
const cnt = await hookCounter(RPC, HOOK); const n = cnt + 1;
const pay = await submitXahauTx({ wss: WSS, seed: B.seed, tx: { TransactionType: 'Payment', Account: B.address, Destination: HOOK, Amount: String(PRICE), NetworkID: NET } });
console.log('pay', pay.txid, pay.result); if (pay.result !== 'tesSUCCESS') process.exit(1);
const t0 = Date.now();
execFileSync(process.execPath, [new URL('./ship-mint-fulfill.mjs', import.meta.url).pathname, `--pay=${pay.txid}`, '--submit'], { stdio: 'inherit' });
const o = await rpc('account_objects', { account: B.address, type: 'uri_token', ledger_index: 'validated' });
const tok = (o.account_objects || []).find(x => x.Issuer === HOOK);
const uri = tok && Buffer.from(tok.URI, 'hex').toString();
const ar = JSON.parse(readFileSync(new URL(`./attach-results/${uri.replace(/^spacehunt:ship:/, '').replace(/:/g, '-')}-attach-result.json`, import.meta.url), 'utf8'));
const cat = JSON.parse(readFileSync(new URL('../nft-ships/catalog.json', import.meta.url), 'utf8'));
const look = +uri.split(':')[3], ship = cat.ships.find(x => x.id === look);
const res = { date: new Date().toISOString(), buyer: B.address, serial: n, look, ship_name: ship?.name, rarity: ship?.rarity, meta_name: ar.meta_name, uri, uritoken_id: tok?.index,
  pay_tx: pay.txid, set_remarks: ar.txs.map(t => t.hash), remark_count: (tok?.Remarks || []).length, mode: ar.mode, image: ar.image, image_url: ar.image_url, image_sha256: ar.image_sha256, img_parts_on_ledger: ar.img_parts_on_ledger, sha256_match: ar.sha256_match,
  fulfill_seconds: Math.round((Date.now() - t0) / 1000), explorer: tok && `https://test.xahauexplorer.com/nft/${tok.index}`, explorer_xrplwin: tok && `https://xahau-testnet.xrplwin.com/nft/${tok.index}`,
  explorer_pay: `https://xahau-testnet.xrplwin.com/tx/${pay.txid}` };
res.pass = !!tok && /^spacehunt:ship:v2:\d{4}:\d{4}$/.test(uri) && +uri.split(':')[4] === n && res.remark_count > 0 && res.sha256_match && /^ipfs:\/\/baf/.test(res.image || '') && ar.uritoken_id === tok.index;
writeFileSync(new URL('./ship-mint-fulfill-smoke-ipfs-results.json', import.meta.url), JSON.stringify(res, null, 1) + '\n');
console.log(JSON.stringify(res, null, 1)); process.exit(res.pass ? 0 : 1);
