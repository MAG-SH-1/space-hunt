// Конфиг Xahau testnet. Секреты только из process.env или локального .env (не из репозитория).
import { readFileSync } from 'node:fs';

export const TESTNET_ID = 21338;
export const MAINNET_ID = 21337;
export const DROPS_PER_XAH = 1_000_000n;

export function loadDotEnv(file = '.env') {
  let text;
  try { text = readFileSync(file, 'utf8'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; return false; }
  for (const line of text.split('\n')) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i < 1) continue;
    const k = s.slice(0, i).trim();
    if (!/^[A-Z0-9_]+$/.test(k) || process.env[k] != null && process.env[k] !== '') continue;
    let v = s.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[k] = v;
  }
  return true;
}

export function wholePrice(env = process.env) {
  const n = Number(env.TICKET_PRICE);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 10;
}

// TICKET_PRICE — целые test XAH (как ◉ в игре). TICKET_DROPS, если задан, подменяет только сумму в леджере.
export function ticketDropsOf(env = process.env) {
  const price = wholePrice(env);
  if (env.TICKET_DROPS != null && String(env.TICKET_DROPS).trim() !== '') {
    const d = BigInt(String(env.TICKET_DROPS).trim());
    if (d < 0n) throw new Error('TICKET_DROPS < 0');
    return d;
  }
  return BigInt(price) * DROPS_PER_XAH;
}

export function dropsPerCoinOf(env = process.env) {
  const price = wholePrice(env);
  const drops = ticketDropsOf(env);
  if (price <= 0) return DROPS_PER_XAH;
  return drops / BigInt(price);
}

export function coinDrops(coins, env = process.env) {
  const n = BigInt(Math.max(0, Math.floor(Number(coins) || 0)));
  return (n * dropsPerCoinOf(env)).toString();
}

// Книга starmap / кометы — mainnet, даже когда билеты ходят в testnet.
export function ledgerRpcList(env = process.env) {
  if (env.XAHAU_LEDGER_RPC) return env.XAHAU_LEDGER_RPC.split(',').map(s => s.trim()).filter(Boolean);
  const net = String(env.XAHAU_NETWORK || '').toLowerCase();
  if (net === 'testnet' || env.LIVE_TICKETS === '1') return ['https://xahau.network'];
  return (env.XAHAU_RPC || 'https://xahau.network').split(',').map(s => s.trim()).filter(Boolean);
}

export function ticketConfig(env = process.env) {
  const network = String(env.XAHAU_NETWORK || 'testnet').toLowerCase();
  const networkId = network === 'mainnet' ? MAINNET_ID : TESTNET_ID;
  const rpc = env.XAHAU_RPC || (network === 'testnet' ? 'https://xahau-test.net' : 'https://xahau.network');
  const wss = env.XAHAU_WSS || rpc.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
  // SH+Evr: the legacy POOL_SEED desk is removed. LIVE_TICKETS=1 can never become live here; use SHEVR=1 (hook bank).
  const liveWanted = env.LIVE_TICKETS === '1';
  const missing = liveWanted ? ['legacy POOL_SEED desk removed in SH+Evr — use SHEVR=1'] : [];
  if (liveWanted) {
    if (network !== 'testnet') missing.push('XAHAU_NETWORK=testnet');
    if (!env.XUMM_API_KEY) missing.push('XUMM_API_KEY');
    if (!env.XUMM_API_SECRET) missing.push('XUMM_API_SECRET');
    if (!env.POOL_ADDRESS) missing.push('POOL_ADDRESS');
  }
  const price = wholePrice(env);
  const ticketDrops = ticketDropsOf(env);
  return {
    live: liveWanted && missing.length === 0,
    liveWanted,
    missing,
    network,
    networkId,
    rpc,
    wss,
    pool: env.POOL_ADDRESS || '',
    seed: '',   // SH+Evr: POOL_SEED is never read
    xummKey: env.XUMM_API_KEY || '',
    xummSecret: env.XUMM_API_SECRET || '',
    price,
    ticketDrops: ticketDrops.toString(),
    dropsPerCoin: dropsPerCoinOf(env).toString(),
    settlement: 'payment',
  };
}

export function publicTicketInfo(cfg) {
  return {
    live: !!cfg.live,
    liveWanted: !!cfg.liveWanted,
    missing: cfg.missing || [],
    network: cfg.network,
    networkId: cfg.networkId,
    rpc: cfg.rpc,
    pool: cfg.pool || null,
    price: cfg.price,
    ticketDrops: cfg.ticketDrops,
    dropsPerCoin: cfg.dropsPerCoin,
    xumm: !!(cfg.xummKey && cfg.xummSecret),
    settlement: cfg.settlement || 'payment',
    hook: 'выплата/возврат — Payment с пула на адрес плательщика; хук: hooks/README.md (гейт воронов выкл до mainnet)',
    memo: false,
    apploader: 'TODO: публикация клиента в аккаунт (AppLoader) — позже, не в этом шаге',
    evernode: false,
  };
}
