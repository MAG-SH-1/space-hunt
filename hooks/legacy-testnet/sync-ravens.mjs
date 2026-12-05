// Синхронизация реестра воронов: сервер → hook state пула (Invoke OP=A/D, R0..R7).
// Источник — тот же, что у isRaven в комнате: /api/starmap запущенного serve (Odin starmap + лицензии + EXTRA_RAVENS),
// ворон = узел type 'raven'. Сравнивает с текущим state (account_namespace) и шлёт только разницу.
//   node hooks/sync-ravens.mjs [--serve http://127.0.0.1:8080] [--mode funding]     — dry run: что добавить / удалить
//   node hooks/sync-ravens.mjs --submit                                              — Invoke с пула (только testnet)
// Пока хук собран с RAVEN_GATE=0, реестр ни на что не влияет (только подготовлен к mainnet).
import { loadDotEnv, ticketConfig, TESTNET_ID } from '../xahau/config.mjs';
import { ravenInvokes, ravenStateKey, readHookState, submitXahauTx } from '../xahau/hook-tx.mjs';
import { isClassicAddress } from '../xahau/memo.mjs';

loadDotEnv(new URL('../.env', import.meta.url));
const cfg = ticketConfig();
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const serve = arg('--serve', process.env.SERVE_URL || 'http://127.0.0.1:' + (process.env.PORT || 8080));
const mode = arg('--mode', 'funding');
const submit = process.argv.includes('--submit');

export function ravensOf(sm) {
  return [...new Set((sm && sm.nodes || []).filter(n => n && n.type === 'raven' && isClassicAddress(n.address)).map(n => n.address))].sort();
}

const r = await fetch(`${serve}/api/starmap?mode=${encodeURIComponent(mode)}`);
if (!r.ok) { console.error('starmap HTTP ' + r.status); process.exit(1); }
const sm = await r.json();
const want = ravensOf(sm);
if (!cfg.pool) { console.error('Нет POOL_ADDRESS'); process.exit(2); }
const have = await readHookState({ rpc: cfg.rpc, pool: cfg.pool });
const wantKeys = new Map(want.map(a => [ravenStateKey(a), a]));
const add = want.filter(a => !have.has(ravenStateKey(a)));
const delKeys = [...have].filter(k => !wantKeys.has(k) && /^0{24}[0-9A-F]{40}$/.test(k));
const { encodeAccountID } = await import('ripple-address-codec');
const del = delKeys.map(k => encodeAccountID(Buffer.from(k.slice(24), 'hex')));
const txs = ravenInvokes({ pool: cfg.pool, networkId: cfg.networkId, add, del });
console.log(JSON.stringify({ source: `${serve}/api/starmap?mode=${mode}`, starmap: sm._source, licenses: sm._licensesSource || null, ravens: want.length, inState: have.size, add: add.length, del: del.length, invokes: txs.length, network: cfg.network }, null, 1));
if (!submit) { console.log('Invoke не отправлялись (нет --submit).'); process.exit(0); }
if (cfg.network !== 'testnet' || cfg.networkId !== TESTNET_ID) { console.error('Синхронизация разрешена только на testnet в этой поставке'); process.exit(2); }
let bad = 0;
for (const tx of txs) {
  const res = await submitXahauTx({ wss: cfg.wss, seed: cfg.seed, tx });
  console.log(`${tx._op} ${tx._ravens.length}: ${res.ok ? 'ok' : 'FAIL'} ${res.txid} ${res.result}`);
  if (!res.ok) bad++;
}
process.exit(bad ? 1 : 0);
