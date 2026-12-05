// SetHook для пула (только Xahau testnet). Без --submit ничего не отправляет.
//   node hooks/sethook.mjs                 — план: какой wasm, namespace, гейт вкл/выкл
//   node hooks/sethook.mjs --submit        — SetHook с пула (POOL_SEED из .env), testnet 21338
// По умолчанию берётся hooks/build/pool-hook-gate0.wasm — ГЕЙТ ВОРОНОВ ВЫКЛЮЧЕН (решение капитана: на testnet воронов нет).
// wasm с включённым гейтом (импортирует state) на testnet скрипт ставить ОТКАЗЫВАЕТСЯ. Mainnet скрипт не ставит вообще.
import { readFileSync, existsSync } from 'node:fs';
import { loadDotEnv, ticketConfig, TESTNET_ID } from '../xahau/config.mjs';
import { setHookTx, wasmGateOn, hookNamespace, submitXahauTx } from '../xahau/hook-tx.mjs';

loadDotEnv(new URL('../.env', import.meta.url));
const cfg = ticketConfig();
const submit = process.argv.includes('--submit');
const wasmPath = process.env.HOOK_WASM || new URL('./build/pool-hook-gate0.wasm', import.meta.url).pathname;

if (!existsSync(wasmPath)) {
  console.log('Нет wasm: ' + wasmPath + '\nСобери: WASI_SDK=/путь hooks/build.sh (см. hooks/README.md). SetHook не отправлялся.');
  process.exit(0);
}
const wasm = readFileSync(wasmPath);
const gateOn = wasmGateOn(wasm);
const plan = {
  wasm: wasmPath, bytes: wasm.length, ravenGate: gateOn ? 'ON' : 'OFF', namespace: hookNamespace(),
  pool: cfg.pool || '(нет POOL_ADDRESS)', network: cfg.network, networkId: cfg.networkId, wss: cfg.wss,
};
console.log(JSON.stringify(plan, null, 1));
if (!submit) { console.log('SetHook не отправлялся (нет --submit).'); process.exit(0); }

if (cfg.network !== 'testnet' || cfg.networkId !== TESTNET_ID) { console.error('SetHook разрешён только для XAHAU_NETWORK=testnet'); process.exit(2); }
if (gateOn) { console.error('Этот wasm собран с RAVEN_GATE=1 — на testnet гейт воронов не включаем (воронов там нет). Возьми pool-hook-gate0.wasm.'); process.exit(2); }
if (!cfg.seed || !cfg.pool) { console.error('Нужны POOL_SEED и POOL_ADDRESS'); process.exit(2); }

const res = await submitXahauTx({ wss: cfg.wss, seed: cfg.seed, tx: setHookTx({ pool: cfg.pool, networkId: cfg.networkId, wasm }), log: console.log });
console.log(JSON.stringify({ ok: res.ok, txid: res.txid, result: res.result, fee: res.fee, ledger: res.ledger || null }));
process.exit(res.ok ? 0 : 1);
