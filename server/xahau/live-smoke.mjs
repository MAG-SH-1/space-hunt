// Живой дым testnet. Без секретов выходит 0 и пишет SKIP — обычные тесты его не требуют.
// node xahau/live-smoke.mjs
// SMOKE_PAY=1 и SMOKE_TO=r... — ещё и платёж 1 drop с пула (только testnet).
import { loadDotEnv, ticketConfig, publicTicketInfo } from './config.mjs';
import { buildTicketPayload } from './memo.mjs';
import { createXumm } from './xumm.mjs';

loadDotEnv(new URL('../.env', import.meta.url));
const cfg = ticketConfig();
const pub = publicTicketInfo(cfg);

if (!cfg.liveWanted || cfg.missing.length) {
  console.log('SKIP live smoke: нет секретов (' + (cfg.missing.join(', ') || 'LIVE_TICKETS!=1') + '). Заполни .env — см. xahau/README.md');
  console.log(JSON.stringify({ ...pub, xumm: pub.xumm }));
  process.exit(0);
}
if (cfg.network !== 'testnet' || cfg.networkId !== 21338) {
  console.error('Отказ: живой дым только для Xahau testnet (21338)');
  process.exit(2);
}

const rpcBody = async (method, params) => {
  const res = await fetch(cfg.rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, params: [params] }),
  });
  if (!res.ok) throw new Error('RPC HTTP ' + res.status);
  const json = await res.json();
  if (json.result && json.result.error) throw new Error(json.result.error_message || json.result.error);
  return json.result;
};

const info = await rpcBody('server_info', {});
const id = info.info && (info.info.network_id || info.info.network_ledger);
console.log('RPC', cfg.rpc, 'network_id', id);
if (Number(id) !== 21338) {
  console.error('Сервер не testnet 21338');
  process.exit(2);
}

const acct = await rpcBody('account_info', { account: cfg.pool, ledger_index: 'validated' });
console.log('Пул', cfg.pool, 'баланс drops', acct.account_data && acct.account_data.Balance);

const xrpl = await import('xrpl');
const derived = xrpl.Wallet.fromSeed(cfg.seed).address;
if (derived !== cfg.pool) {
  console.error('POOL_SEED не совпадает с POOL_ADDRESS');
  process.exit(2);
}
console.log('Пул и сид — одна пара адресов');

const xumm = createXumm({ key: cfg.xummKey, secret: cfg.xummSecret });
const txjson = buildTicketPayload({
  pool: cfg.pool,
  drops: cfg.ticketDrops,
  networkId: 21338,
  session: 'smoke#' + Date.now(),
  address: cfg.pool,
  kind: 'ticket',
});
// Дым создаёт payload на сам пул, чтобы не требовать ворона. Игрок его не подписывает.
txjson.DestinationTag = 1;
const payload = await xumm.createPayload(txjson, { instruction: 'Space-hunt smoke (можно отклонить)', expire: 60 });
console.log('Xaman payload', payload.uuid);
console.log('Ссылка', payload.web);
console.log('QR', payload.qr);
console.log('Deep link', payload.deeplink);

if (process.env.SMOKE_PAY === '1') {
  const to = process.env.SMOKE_TO;
  if (!to) { console.error('SMOKE_PAY=1 требует SMOKE_TO'); process.exit(2); }
  const { submitPoolPayment } = await import('./submit.mjs');
  const { buildPoolPayment } = await import('./memo.mjs');
  const tx = buildPoolPayment({
    pool: cfg.pool, to, drops: '1', networkId: 21338,
    kind: 'payout', session: 'smoke', address: to,
  });
  const res = await submitPoolPayment({ wss: cfg.wss, seed: cfg.seed, tx });
  console.log('SMOKE_PAY', JSON.stringify(res));
  if (!res.ok) process.exit(1);
}

console.log('OK live smoke');
