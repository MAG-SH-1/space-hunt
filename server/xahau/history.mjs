// Пожизненная статистика ворона из леджера Xahau (testnet по умолчанию).
// Источник — account_tx адреса ворона. Учитываются только успешные Payment между вороном и пулом.
// Мемо больше НЕ ставим: вид платежа берём из старших бит DestinationTag (kindOfTag в memo.mjs):
//   ticket / next  — ворон → пул (траты на вход)
//   refund         — пул → ворон (возврат билета)
//   payout         — пул → ворон (вывод выгруженного клада, ◉ = drops / dropsPerCoin)
// Старые tx (до отказа от мемо) по-прежнему читаются по мемо hunt (legacy, только чтение).
// Ничего не выдумываем: нет tx — нули. Клад, ушедший в космический банк, в леджер не попадает.
import { huntMemo, kindOfTag, isClassicAddress } from './memo.mjs';
import { ledgerRpcList } from './config.mjs';
import { ledgerStatsError, rpcUrlList, createRpcGuard, callWithQuotaFallback } from './rpc-guard.mjs';

export const RAVEN_STATS_TTL_MS = 5 * 60 * 1000;        // t1839: longer success cache
export const RAVEN_STATS_ERROR_TTL_MS = 15 * 1000;      // t1839: brief error cache so retries do not slam the node
export const RAVEN_STATS_PAGE_SIZE = 100;               // t1839: fewer units per page
export const RAVEN_STATS_MAX_PAGES = 6;                 // t1839: was 15 × 200
const rpcGuard = createRpcGuard();

const body = row => (row && (row.tx_json || row.tx)) || row || {};
const metaOf = row => (row && (row.meta || row.metaData)) || {};
const dropsOf = v => {
  if (typeof v === 'string' && /^\d+$/.test(v)) return BigInt(v);
  return 0n;   // IOU / пусто — не XAH
};

export function summarizeRavenTxs(rows, { address, pool = '', dropsPerCoin = '1000000' } = {}) {
  const per = BigInt(dropsPerCoin || '1000000') || 1000000n;
  const z = () => ({ count: 0, drops: 0n, coins: 0 });
  const out = { tickets: z(), next: z(), refunds: z(), payouts: z(), sessions: new Set(), first: null, last: null, txs: [] };
  const seen = new Set();
  for (const row of rows || []) {
    const tx = body(row); const meta = metaOf(row);
    const hash = tx.hash || row.hash; if (hash && seen.has(hash)) continue; if (hash) seen.add(hash);
    if (tx.TransactionType !== 'Payment') continue;
    const res = meta.TransactionResult; if (res && res !== 'tesSUCCESS') continue;
    if (row.validated === false) continue;
    const legacy = huntMemo(tx.Memos);
    const tagKind = legacy ? null : kindOfTag(tx.DestinationTag);
    const m = legacy || (tagKind && { kind: tagKind, session: (tagKind === 'ticket' || tagKind === 'next') ? 'tag:' + tx.DestinationTag : '', extra: '' });
    if (!m) continue;
    const amt = dropsOf(meta.delivered_amount ?? meta.DeliveredAmount ?? tx.DeliverMax ?? tx.Amount);
    const outgoing = tx.Account === address, incoming = tx.Destination === address;
    let bucket = null;
    if ((m.kind === 'ticket' || m.kind === 'next') && outgoing && (!pool || tx.Destination === pool)) bucket = m.kind === 'next' ? out.next : out.tickets;
    else if (m.kind === 'refund' && incoming && (!pool || tx.Account === pool)) bucket = out.refunds;
    else if (m.kind === 'payout' && incoming && (!pool || tx.Account === pool)) bucket = out.payouts;
    if (!bucket) continue;
    bucket.count++; bucket.drops += amt;
    const coins = m.kind === 'payout' && /^\d+$/.test(m.extra) ? Number(m.extra) : Number(amt / per);
    bucket.coins += coins;
    if (m.session) out.sessions.add(m.session);
    const date = tx.date != null ? new Date((Number(tx.date) + 946684800) * 1000).toISOString() : (row.close_time_iso || null);
    if (date) { if (!out.first || date < out.first) out.first = date; if (!out.last || date > out.last) out.last = date; }
    out.txs.push({ hash: hash || null, kind: m.kind, session: m.session, drops: amt.toString(), coins, date, ledger: tx.ledger_index ?? row.ledger_index ?? null });
  }
  const xah = d => Number(d) / 1e6;
  const pack = b => ({ count: b.count, drops: b.drops.toString(), xah: xah(b.drops), coins: b.coins });
  const spent = out.tickets.drops + out.next.drops;
  const back = out.refunds.drops + out.payouts.drops;
  out.txs.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return {
    tickets: pack(out.tickets), next: pack(out.next), refunds: pack(out.refunds), payouts: pack(out.payouts),
    spentDrops: spent.toString(), spentXah: xah(spent),
    netDrops: (back - spent).toString(), netXah: xah(back) - xah(spent),
    lootWithdrawnCoins: out.payouts.coins,
    sessions: out.sessions.size, first: out.first, last: out.last,
    recent: out.txs.slice(0, 12),
  };
}

async function rpcCallOnce(rpc, method, params, fetchImpl, ms = 8000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetchImpl(rpc, { method: 'POST', signal: ac.signal, headers: { 'content-type': 'application/json', 'user-agent': 'space-hunt-stats' }, body: JSON.stringify({ method, params: [params] }) });
    if (!r.ok) throw new Error('RPC HTTP ' + r.status);
    const j = await r.json(); return j.result || j;
  } finally { clearTimeout(t); }
}
async function rpcCall(rpc, method, params, fetchImpl, ms = 8000) {
  return callWithQuotaFallback(rpc, async url => {
    const res = await rpcCallOnce(url, method, params, fetchImpl, ms);
    if (res && res.error) {
      const e = new Error(res.error_message || res.error);
      e.code = res.error;
      throw e;
    }
    return res;
  }, { guard: rpcGuard });
}

// Все tx аккаунта постранично (marker). maxPages ограничивает нагрузку; complete=false если упёрлись.

/** Баланс аккаунта (пул игры) с validated ledger: drops + XAH. */
export async function fetchAccountBalance(rpc, account, { fetchImpl = globalThis.fetch } = {}) {
  if (!rpc || !account) throw new Error('rpc/account');
  let res;
  try { res = await rpcCall(rpc, 'account_info', { account, ledger_index: 'validated' }, fetchImpl); }
  catch (e) {
    if (e && e.code === 'actNotFound') return { drops: '0', xah: 0, notFound: true, ledger: null };
    throw e;
  }
  const drops = String((res.account_data && res.account_data.Balance) || '0');
  const xah = Number(drops) / 1e6;
  return { drops, xah, notFound: false, ledger: res.ledger_current_index || res.ledger_index || null };
}
export async function fetchAccountTxs(rpc, address, { fetchImpl = globalThis.fetch, pageSize = RAVEN_STATS_PAGE_SIZE, maxPages = RAVEN_STATS_MAX_PAGES } = {}) {
  const rows = []; let marker, pages = 0;
  while (pages < maxPages) {
    let res;
    try {
      res = await rpcCall(rpc, 'account_tx', { account: address, ledger_index_min: -1, ledger_index_max: -1, limit: pageSize, forward: false, ...(marker ? { marker } : {}) }, fetchImpl);
    } catch (e) {
      if (e && e.code === 'actNotFound') return { rows, complete: true, notFound: true };
      throw e;
    }
    rows.push(...(res.transactions || [])); pages++;
    marker = res.marker; if (!marker) return { rows, complete: true, notFound: false };
  }
  return { rows, complete: false, notFound: false };
}

export function createRavenStats({ cfg, fetchImpl = globalThis.fetch, ttlMs = RAVEN_STATS_TTL_MS, errorTtlMs = RAVEN_STATS_ERROR_TTL_MS } = {}) {
  const cache = new Map();
  return async function ravenStats(address) {
    if (!isClassicAddress(address)) return { ok: false, error: 'bad-address' };
    const hit = cache.get(address); if (hit && Date.now() - hit.t < (hit.v && hit.v.ok ? ttlMs : errorTtlMs)) return hit.v;
    const base = { address, network: cfg.network, networkId: cfg.networkId, pool: cfg.pool || null, source: 'chain:account_tx' };
    let v;
    try {
      const urls = rpcUrlList(cfg.rpc, cfg.rpcList, cfg.useLedgerRpc === false ? [] : ledgerRpcList());
      const { rows, complete, notFound } = await fetchAccountTxs(urls, address, { fetchImpl });
      v = { ok: true, ...base, complete, notFound, scanned: rows.length, at: new Date().toISOString(),
        ...summarizeRavenTxs(rows, { address, pool: cfg.pool, dropsPerCoin: cfg.dropsPerCoin }) };
    } catch (e) { v = { ok: false, ...base, ...ledgerStatsError(e) }; }   // t1839: never return the raw node message
    cache.set(address, { t: Date.now(), v });
    return v;
  };
}
