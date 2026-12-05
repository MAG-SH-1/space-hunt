// SetHook хука минта кораблей на testnet-кошелёк (по умолчанию — spacehunt-pwa, тот же аккаунт, где AppLoader).
// URI/SEP по умолчанию — v5 паспорт spacehunt:ship:v2: (как XahauCards; SHIP_URI_MODE=ipfs → v3). NUM по умолчанию 500.
//   node hooks/sethook-ship-mint.mjs [--wallet /workspace/secrets/xahau-testnet-*.json] [--amount 10] [--num 20] [--ext .json] [--submit]
// Без --submit — только план. Сид читается из файла и не печатается. Mainnet и кошелёк капитана — отказ.
import { readFileSync, existsSync } from 'node:fs';
import { submitXahauTx } from '../xahau/hook-tx.mjs';
import { shipSetHookTx, shipNamespace, HOOK_ON_V3, HOOK_CAN_EMIT_V3, shipUriV2, URI_BASE, SEP, rarityParams } from './ship-mint-tx.mjs';

const NET = 21338, WSS = 'wss://xahau-test.net', CAPTAIN = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const wf = arg('--wallet', '/workspace/secrets/xahau-testnet-spacehunt-pwa-wallet.json');
const amountXah = Number(arg('--amount', '10')), num = Number(arg('--num', '500')), ext = arg('--ext', '');
const submit = process.argv.includes('--submit');
if (!wf.startsWith('/workspace/secrets/xahau-testnet-')) throw new Error('только testnet-кошельки /workspace/secrets/xahau-testnet-*');
const W = JSON.parse(readFileSync(wf, 'utf8'));
if (+W.network_id !== NET) throw new Error('кошелёк не testnet');
if (W.address === CAPTAIN) throw new Error('кошелёк капитана — никогда');
const wasmPath = new URL('./build/ship-mint-hook.wasm', import.meta.url).pathname;
if (!existsSync(wasmPath)) { console.log('Нет wasm — собери hooks/build-ship-mint.sh'); process.exit(1); }
const wasm = readFileSync(wasmPath);
const amountDrops = Math.round(amountXah * 1e6);
const tx = shipSetHookTx({ account: W.address, networkId: NET, wasm, amountDrops, num, ext });
console.log(JSON.stringify({ wallet: W.address, wasm: wasmPath, bytes: wasm.length, namespace: shipNamespace(), HookOn: HOOK_ON_V3, HookCanEmit: HOOK_CAN_EMIT_V3,
  AMOUNT_drops: amountDrops, NUM: num, URI: URI_BASE, SEP, EXT: ext || '(нет)', example: shipUriV2(9, 5, num), RAR: rarityParams().rar.join(''), WGT: rarityParams().wgt.join('/'), submit }, null, 1));
if (!submit) { console.log('SetHook не отправлялся (нет --submit).'); process.exit(0); }
const res = await submitXahauTx({ wss: WSS, seed: W.seed, tx, log: console.log });
console.log(JSON.stringify({ ok: res.ok, txid: res.txid, result: res.result, fee: res.fee, ledger: res.ledger || null }));
process.exit(res.ok ? 0 : 1);
