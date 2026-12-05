// Быстрая проверка хука v2 на одноразовом faucet-аккаунте (до установки на PWA): SetHook NUM=20, 3 оплаты → 3 URI v2.
import { readFileSync } from 'node:fs';
import { submitXahauTx } from '../xahau/hook-tx.mjs';
import { shipSetHookTx, emittedFrom, uriTokens } from './ship-mint-tx.mjs';
const RPC = 'https://xahau-test.net', WSS = 'wss://xahau-test.net', NET = 21338, PRICE = 10_000_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const faucet = async () => { for (let i = 0; i < 12; i++) { const j = await (await fetch(RPC + '/accounts', { method: 'POST' })).json().catch(() => ({})); if (j?.account) return { address: j.account.classicAddress, seed: j.account.secret }; await sleep(5000); } throw new Error('faucet'); };
const wasm = readFileSync(new URL('./build/ship-mint-hook.wasm', import.meta.url));
const H = await faucet(), B = await faucet(); console.log('H', H.address, 'B', B.address); await sleep(8000);
const r = await submitXahauTx({ wss: WSS, seed: H.seed, tx: shipSetHookTx({ account: H.address, networkId: NET, wasm, amountDrops: PRICE, num: 20 }) });
console.log('SetHook', r.result, r.txid);
const bad = await submitXahauTx({ wss: WSS, seed: B.seed, tx: { TransactionType: 'Payment', Account: B.address, Destination: H.address, Amount: '5000000', NetworkID: NET } });
console.log('wrong amount', bad.result);
for (let i = 0; i < 3; i++) {
  const p = await submitXahauTx({ wss: WSS, seed: B.seed, tx: { TransactionType: 'Payment', Account: B.address, Destination: H.address, Amount: String(PRICE), NetworkID: NET } });
  console.log('pay', p.result, p.txid, JSON.stringify(await emittedFrom(RPC, p.txid)));
}
await sleep(6000);
console.log((await uriTokens(RPC, B.address)).map(t => t.uri + ' ' + t.id).join('\n'));
