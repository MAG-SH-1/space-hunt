// Живой smoke хука минта кораблей на Xahau TESTNET (21338).
//   node hooks/ship-mint-smoke.mjs            — только одноразовые faucet-аккаунты (H = хук+AppLoader, B/C = покупатели)
//   node hooks/ship-mint-smoke.mjs --pwa      — после зелёного smoke: SetHook на spacehunt-pwa кошелёк (NUM=20) и 1 минт faucet-покупателем
// Секреты faucet-аккаунтов только в памяти процесса, не печатаются. Сид PWA-кошелька читается из файла, не печатается.
import { readFileSync } from 'node:fs';
import { submitXahauTx } from '../xahau/hook-tx.mjs';
import { shipSetHookTx, uriTokens, hookCounter, emittedFrom, shipUri } from './ship-mint-tx.mjs';
import { hex } from '../xahau/hook-tx.mjs';

const RPC = 'https://xahau-test.net', WSS = 'wss://xahau-test.net', NET = 21338;
const PRICE = 10_000_000;   // 10 XAH testnet
const sleep = ms => new Promise(r => setTimeout(r, ms));
const faucet = async () => {
  for (let i = 0; i < 12; i++) {
    const j = await (await fetch(RPC + '/accounts', { method: 'POST' })).json().catch(() => ({}));
    if (j && j.account) return { address: j.account.classicAddress, seed: j.account.secret };
    await sleep(5000);
  }
  throw new Error('faucet недоступен');
};
const wasm = readFileSync(new URL('./build/ship-mint-hook.wasm', import.meta.url));
const out = [];
const step = (name, res, want) => { const pass = want.test(String(res.result)); out.push({ step: name, result: res.result, txid: res.txid, pass }); console.log((pass ? 'OK   ' : 'FAIL ') + name + ' → ' + res.result + ' ' + (res.txid || '')); return pass; };
const check = (name, pass, info = '') => { out.push({ step: name, pass }); console.log((pass ? 'OK   ' : 'FAIL ') + name + (info ? ' → ' + info : '')); return pass; };
const pay = (from, to, drops) => submitXahauTx({ wss: WSS, seed: from.seed, tx: { TransactionType: 'Payment', Account: from.address, Destination: to.address, Amount: String(drops), NetworkID: NET } });
const waitToken = async (owner, uri, issuer, tries = 20) => { for (let i = 0; i < tries; i++) { const t = (await uriTokens(RPC, owner)).find(x => x.uri === uri && (!issuer || x.issuer === issuer)); if (t) return t; await sleep(2000); } return null; };
const minted = [];
const mint = async (label, buyer, hookAcc, n, num) => {
  const r = await pay(buyer, hookAcc, PRICE);
  if (!step(label + ': оплата ровно 10 XAH', r, /^tesSUCCESS$/)) return null;
  const em = await emittedFrom(RPC, r.txid);
  console.log('     hook:', JSON.stringify(em));
  const uri = shipUri(n, num);
  const t = await waitToken(buyer.address, uri, hookAcc.address);
  check(`${label}: у покупателя URIToken ${uri} (issuer = хук)`, !!t && t.issuer === hookAcc.address, t ? t.id : 'нет');
  if (t) minted.push({ buyer: buyer.address, uri, uriTokenId: t.id, payTx: r.txid, remitTx: em.emitted[0] || null });
  return t;
};

const PWA = process.argv.includes('--pwa');
const H = await faucet(), B = await faucet(), C = await faucet();
console.log('accounts', JSON.stringify({ H: H.address, B: B.address, C: C.address }));
await sleep(8000);

// 1) SetHook (NUM=2 — чтобы проверить sold-out)
step('SetHook ship-mint на H (AMOUNT=10 XAH, NUM=2)', await submitXahauTx({ wss: WSS, seed: H.seed, tx: shipSetHookTx({ account: H.address, networkId: NET, wasm, amountDrops: PRICE, num: 2 }) }), /^tesSUCCESS$/);
// 2) AppLoader на тот же аккаунт (сосуществование)
const page = '<!doctype html><html><head><meta charset=utf-8><title>smoke</title></head><body>Space Hunt ship-mint smoke</body></html>';
step('AccountSet AppLoader на H (тот же аккаунт, где хук)', await submitXahauTx({ wss: WSS, seed: H.seed, tx: { TransactionType: 'AccountSet', Account: H.address, NetworkID: NET, AppLoader: hex(page) } }), /^tesSUCCESS$/);
// 3) неверная сумма
step('B платит 5 XAH (неверная сумма) → отклонено хуком', await pay(B, H, 5_000_000), /^tecHOOK_REJECTED$/);
// 4) верная сумма → минт 0001
await mint('B #1', B, H, 1, 2);
// 5) второй покупатель → 0002
await mint('C #2', C, H, 2, 2);
check('state CNT = 2', (await hookCounter(RPC, H.address)) === 2, String(await hookCounter(RPC, H.address)));
// 6) sold out
step('B платит 10 XAH после NUM → отклонено (sold out)', await pay(B, H, PRICE), /^tecHOOK_REJECTED$/);
// 7) исходящий платёж с аккаунта хука проходит
step('H → B 1 XAH (исходящий) → проходит', await pay(H, B, 1_000_000), /^tesSUCCESS$/);
// 8) AppLoader цел
const le = await (await fetch(RPC, { method: 'POST', body: JSON.stringify({ method: 'ledger_entry', params: [{ app_loader: H.address, ledger_index: 'validated' }] }) })).json();
check('AppLoader на H читается и совпадает', le.result && le.result.node && Buffer.from(le.result.node.AppLoader, 'hex').toString() === page);

let fails = out.filter(o => !o.pass).length;
console.log(fails ? `\nsmoke: ${fails} FAIL` : '\nsmoke: все шаги OK');
if (fails || !PWA) { console.log(JSON.stringify({ minted }, null, 1)); process.exit(fails ? 1 : 0); }

// ── PWA-кошелёк ─────────────────────────────────────────────
const W = JSON.parse(readFileSync('/workspace/secrets/xahau-testnet-spacehunt-pwa-wallet.json', 'utf8'));
if (+W.network_id !== NET) throw new Error('PWA кошелёк не testnet');
const PW = { address: W.address, seed: W.seed };
const NUM = 20;
const before = await hookCounter(RPC, PW.address);
const hs = await (await fetch(RPC, { method: 'POST', body: JSON.stringify({ method: 'account_objects', params: [{ account: PW.address, type: 'hook', ledger_index: 'validated' }] }) })).json();
if (!((hs.result && hs.result.account_objects) || []).length)
  step('SetHook ship-mint на PWA ' + PW.address + ' (AMOUNT=10 XAH, NUM=20)', await submitXahauTx({ wss: WSS, seed: PW.seed, tx: shipSetHookTx({ account: PW.address, networkId: NET, wasm, amountDrops: PRICE, num: NUM }) }), /^tesSUCCESS$/);
else console.log('хук на PWA уже стоит, CNT=' + before);
await mint('PWA: B', B, PW, before + 1, NUM);
await mint('PWA: C', C, PW, before + 2, NUM);
fails = out.filter(o => !o.pass).length;
console.log(fails ? `\n${fails} FAIL` : '\nPWA минт: OK');
console.log(JSON.stringify({ minted }, null, 1));
process.exit(fails ? 1 : 0);
