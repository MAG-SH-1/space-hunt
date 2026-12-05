// Smoke v3 (2026-10-30): хук САМ вешает SetRemarks — без ship-mint-fulfill. faucet-покупатель платит 10 XAH →
// хук Remit(MintURIToken) → хук срабатывает на свой Remit → эмитит SetRemarks (schema + meta, image = ipfs://CID).
// Проверка: у токена Remarks, мета ≡ shipMeta(uri), SetRemarks эмитнут хуком (EmitDetails), картинка по gateway = sha256.
//   node hooks/ship-mint-hook-remarks-smoke.mjs   → hooks/ship-mint-hook-remarks-smoke-results.json
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { submitXahauTx } from '../xahau/hook-tx.mjs';
import { hookCounter } from './ship-mint-tx.mjs';
import { shipMeta, parseShipUri, GATEWAY } from './ship-ipfs-meta.mjs';
const RPC = 'https://xahau-test.net', WSS = 'wss://xahau-test.net', NET = 21338, PRICE = 10_000_000;
const HOOK = 'rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rpc = async (method, p) => (await (await fetch(RPC, { method: 'POST', body: JSON.stringify({ method, params: [p] }) })).json()).result;
const faucet = async () => { for (let i = 0; i < 12; i++) { const j = await (await fetch(RPC + '/accounts', { method: 'POST' })).json().catch(() => ({})); if (j?.account) return { address: j.account.classicAddress, seed: j.account.secret }; await sleep(5000); } throw new Error('faucet'); };
const B = await faucet(); console.log('buyer', B.address); await sleep(8000);
const n = (await hookCounter(RPC, HOOK)) + 1;
const pay = await submitXahauTx({ wss: WSS, seed: B.seed, tx: { TransactionType: 'Payment', Account: B.address, Destination: HOOK, Amount: String(PRICE), NetworkID: NET } });
console.log('pay', pay.txid, pay.result); if (pay.result !== 'tesSUCCESS') process.exit(1);
const t0 = Date.now(); let tok = null;
for (let i = 0; i < 30 && !(tok && tok.Remarks?.length); i++) {
  await sleep(3000);
  const o = await rpc('account_objects', { account: B.address, type: 'uri_token', ledger_index: 'validated' });
  tok = (o.account_objects || []).find(x => x.Issuer === HOOK) || null;
}
const uri = tok && Buffer.from(tok.URI, 'hex').toString();
const rem = (tok?.Remarks || []).map(r => ({ name: Buffer.from(r.Remark.RemarkName, 'hex').toString(), value: Buffer.from(r.Remark.RemarkValue, 'hex').toString('utf8'), flags: r.Remark.Flags }));
const parts = rem.filter(r => r.name.startsWith('meta.')).sort((a, b) => +a.name.slice(5) - +b.name.slice(5));
let meta = null; try { meta = JSON.parse(parts.map(r => r.value).join('')); } catch {}
const metaOk = !!(meta && uri && JSON.stringify(meta) === JSON.stringify(shipMeta(uri)));
// кто повесил: ищем SetRemarks по ObjectID в account_tx хука
const atx = await rpc('account_tx', { account: HOOK, limit: 20, ledger_index_min: -1, ledger_index_max: -1 });
const sr = (atx.transactions || []).map(t => t.tx || t.tx_json).find(t => t && t.TransactionType === 'SetRemarks' && t.ObjectID === tok?.index);
const srMeta = (atx.transactions || []).find(t => (t.tx || t.tx_json)?.hash === sr?.hash)?.meta;
let imgSha = null; try { imgSha = createHash('sha256').update(Buffer.from(await (await fetch(meta.image_url)).arrayBuffer())).digest('hex'); } catch {}
// v3: URI → XLS-35 JSON по gateway (то, что тянет Xaman): EN, previewUrl, картинки 200
const pu = parseShipUri(uri); let xls = null, xlsErr = null, thumbCode = null, cardCode = null;
if (pu && pu.v === 3) {
  const httpUrl = GATEWAY + uri.slice('ipfs://'.length);   // fragment #SSSS отрезает fetch сам
  try { const r = await fetch(httpUrl); xls = await r.json(); } catch (e) { xlsErr = String(e.message || e); }
  try { thumbCode = (await fetch(xls.details.previewUrl.thumbnail, { method: 'HEAD' })).status; } catch {}
  try { cardCode = (await fetch(xls.details.previewUrl.regular, { method: 'HEAD' })).status; } catch {}
}
let imageCode = null; try { imageCode = (await fetch(meta.image, { method: 'HEAD' })).status; } catch {}
const xlsAscii = xls ? !/[^\x00-\x7F]/.test(JSON.stringify(xls)) : null;
const res = { date: new Date().toISOString(), buyer: B.address, serial: n, uri, uritoken_id: tok?.index, pay_tx: pay.txid,
  set_remarks_tx: sr?.hash, set_remarks_emitted_by_hook: !!sr?.EmitDetails, set_remarks_result: srMeta?.TransactionResult,
  remark_count: rem.length, all_immutable: rem.every(r => r.flags === 1), schema: rem[0]?.value, meta_matches_shipMeta: metaOk,
  name: meta?.name, image: meta?.image, image_url: meta?.image_url, image_sha256: meta?.image_sha256, image_sha256_fetched: imgSha,
  seconds_to_remarks: Math.round((Date.now() - t0) / 1000), fulfill_used: false,
  uri_version: pu?.v, xls35_title: xls?.details?.title, xls35_preview: xls?.details?.previewUrl, xls35_image: xls?.image, xls35_err: xlsErr,
  xls35_ascii_only: xlsAscii, remarks_ascii_only: meta ? !/[^\x00-\x7F]/.test(JSON.stringify(meta)) : null, thumb_http: thumbCode, image_http: imageCode, card_http: cardCode,
  explorer: tok && `https://xahau-testnet.xrplwin.com/nft/${tok.index}`, explorer_pay: `https://xahau-testnet.xrplwin.com/tx/${pay.txid}` };
res.pass = !!tok && pu?.serial === n && (pu.v !== 3 || (xlsAscii && thumbCode === 200 && cardCode === 200 && xls?.details?.title)) && rem.length >= 2 && metaOk && res.set_remarks_emitted_by_hook && /^https:\/\//.test(res.image || '') && res.image_http === 200 && (pu.v !== 2 || /^spacehunt:ship:v2:\d{4}:\d{4}$/.test(uri)) && imgSha === meta.image_sha256 && res.remarks_ascii_only === true;
writeFileSync(new URL('./ship-mint-hook-remarks-smoke-results.json', import.meta.url), JSON.stringify(res, null, 1) + '\n');
console.log(JSON.stringify(res, null, 1)); process.exit(res.pass ? 0 : 1);
