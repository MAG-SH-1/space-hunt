// t1572u: public read-only Fair Play snapshot from the Xahau ledger (account_info + account_tx on the pool).
// Never reads or returns seeds, API keys, or personal names. Missing values stay null (the client shows "—").
import { fetchAccountBalance, fetchAccountTxs } from './history.mjs';
import { huntMemo, kindOfTag, isClassicAddress } from './memo.mjs';
import { MAINNET_SHIP_ISSUER } from './ship-nfts.mjs';

const RIPPLE_EPOCH = 946684800;
const TX_HASH = /^[A-F0-9]{64}$/i;
const body = row => (row && (row.tx_json || row.tx)) || row || {};
const metaOf = row => (row && (row.meta || row.metaData)) || {};
const dropsOf = v => (typeof v === 'string' && /^\d+$/.test(v) ? BigInt(v) : 0n);
const envN = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const shortAddr = a => (a && a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : a || '');
const xahOf = drops => Number(drops) / 1e6;
const explorerOrigin = network => (network === 'mainnet' ? 'https://xahauexplorer.com' : 'https://test.xahauexplorer.com');

function txDate(tx, row) {
  if (tx && tx.date != null && Number.isFinite(Number(tx.date))) return new Date((Number(tx.date) + RIPPLE_EPOCH) * 1000);
  const iso = row && row.close_time_iso;
  if (iso) { const d = new Date(iso); if (!Number.isNaN(d.getTime())) return d; }
  return null;
}

function classifyPoolPayment(row, pool) {
  const tx = body(row); const meta = metaOf(row);
  if (tx.TransactionType !== 'Payment') return null;
  const res = meta.TransactionResult;
  if (res && res !== 'tesSUCCESS') return null;
  if (row.validated === false) return null;
  if (tx.Account !== pool) return null;
  const legacy = huntMemo(tx.Memos);
  const tagKind = legacy ? null : kindOfTag(tx.DestinationTag);
  const kind = (legacy && legacy.kind) || tagKind;
  if (kind !== 'payout' && kind !== 'refund') return null;
  const dest = tx.Destination;
  if (!isClassicAddress(dest)) return null;
  const hash = String(tx.hash || row.hash || '');
  if (!TX_HASH.test(hash)) return null;
  const amt = dropsOf(meta.delivered_amount ?? meta.DeliveredAmount ?? tx.DeliverMax ?? tx.Amount);
  const at = txDate(tx, row);
  return { kind, address: dest, hash: hash.toUpperCase(), drops: amt, at, ledger: tx.ledger_index ?? row.ledger_index ?? null };
}

export function summarizePoolFairPlay(rows, { pool, now = Date.now(), recentLimit = 20 } = {}) {
  const payouts = []; const refunds = [];
  const seen = new Set();
  for (const row of rows || []) {
    const rec = classifyPoolPayment(row, pool);
    if (!rec) continue;
    if (seen.has(rec.hash)) continue;
    seen.add(rec.hash);
    (rec.kind === 'payout' ? payouts : refunds).push(rec);
  }
  const byTime = (a, b) => (b.at?.getTime() || 0) - (a.at?.getTime() || 0);
  payouts.sort(byTime); refunds.sort(byTime);
  const day = 24 * 3600 * 1000;
  const since24 = now - day;
  const since30 = now - 30 * day;
  const oldest = [...payouts, ...refunds].reduce((m, r) => {
    const t = r.at ? r.at.getTime() : null;
    return t == null ? m : (m == null ? t : Math.min(m, t));
  }, null);
  return { payouts, refunds, oldest, since24, since30 };
}

function packAmount(list, pred) {
  let drops = 0n, count = 0, dated = 0;
  for (const r of list) {
    if (!pred(r)) continue;
    drops += r.drops; count++;
    if (r.at) dated++;
  }
  return { drops: drops.toString(), xah: xahOf(drops), count, dated };
}

function windowComplete(complete, oldest, since) {
  if (complete) return true;
  if (oldest == null) return false;
  return oldest < since;
}

// t1908: Fair Play must use the SH+Evr bank (SHEVR_POOL). publicTicketInfo(ticketConfig())
// still reads legacy POOL_ADDRESS, which is empty after the mainnet hook-bank switch.
export function publicTicketsForFairPlay(legacyPub, shevr) {
  if (shevr && shevr.enabled && isClassicAddress(shevr.pool)) {
    return {
      ...legacyPub,
      network: shevr.network || legacyPub?.network,
      networkId: shevr.networkId ?? legacyPub?.networkId,
      rpc: shevr.rpc || legacyPub?.rpc,
      pool: shevr.pool,
      price: shevr.price ?? legacyPub?.price,
    };
  }
  return legacyPub;
}

export function createFairPlayPublic({
  getPublicTickets,
  mintIssuer = () => process.env.SHIP_MINT_ISSUER || MAINNET_SHIP_ISSUER,
  ttlMs = 20000,
  pageSize = 200,
  maxPages = 15,
  recentLimit = 20,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
} = {}) {
  let cache = null;
  let inflight = null;

  function rulesOf(pub) {
    return {
      ticketPriceXah: pub && Number.isFinite(Number(pub.price)) ? Number(pub.price) : null,
      lobbyMs: envN('LOBBY_MS', 30000),
      verifyMs: envN('VERIFY_MS', 20000),
      huntMs: envN('HUNT_MS', 25 * 60 * 1000),
      extractMs: envN('EXTRACT_MS', 60000),
      jackpotShare: 0.2, // hunt-room.mjs JACKPOT_SHARE
      jackpotMinPoolXah: envN('JACKPOT_MIN_POOL', 100),
      reserveXah: envN('POOL_RESERVE_XAH', 10),
    };
  }

  function base(pub) {
    const network = pub?.network || 'testnet';
    const mint = mintIssuer() || null;
    const bank = pub?.pool || null;
    return {
      ok: true,
      network,
      networkId: pub?.networkId ?? null,
      explorerOrigin: explorerOrigin(network),
      rules: rulesOf(pub),
      wallets: {
        bank: isClassicAddress(bank) ? bank : null,
        mint: isClassicAddress(mint) ? mint : null,
        payouts: isClassicAddress(bank) ? bank : null,
      },
      source: 'chain:account_info+account_tx',
    };
  }

  function emptyChain(pub, extra = {}) {
    return {
      ...base(pub),
      updatedAt: null,
      bank: { address: base(pub).wallets.bank, balanceXah: null, balanceDrops: null, ledger: null },
      paid: { allTimeXah: null, hours24Xah: null, allTimeComplete: false, hours24Complete: false },
      refunds30d: { count: null, complete: false },
      recentPayouts: [],
      scanned: 0,
      complete: false,
      ...extra,
    };
  }

  async function build() {
    const pub = getPublicTickets ? getPublicTickets() : null;
    const pool = pub?.pool;
    const rpc = pub?.rpc;
    if (!rpc || !isClassicAddress(pool)) return emptyChain(pub);
    let balance = null, txs = null;
    try { balance = await fetchAccountBalance(rpc, pool, { fetchImpl }); }
    catch { balance = null; }
    try { txs = await fetchAccountTxs(rpc, pool, { fetchImpl, pageSize, maxPages }); }
    catch { txs = null; }
    const at = new Date(now()).toISOString();
    if (!txs) {
      return emptyChain(pub, {
        updatedAt: at,
        bank: {
          address: pool,
          balanceXah: balance && !balance.notFound ? balance.xah : null,
          balanceDrops: balance && !balance.notFound ? String(balance.drops) : null,
          ledger: balance && balance.ledger != null ? balance.ledger : null,
        },
      });
    }
    const complete = !!txs.complete && !txs.notFound;
    const sum = summarizePoolFairPlay(txs.rows, { pool, now: now() });
    const h24ok = windowComplete(complete, sum.oldest, sum.since24);
    const d30ok = windowComplete(complete, sum.oldest, sum.since30);
    const all = packAmount(sum.payouts, () => true);
    const h24 = packAmount(sum.payouts, r => r.at && r.at.getTime() >= sum.since24);
    const r30 = packAmount(sum.refunds, r => r.at && r.at.getTime() >= sum.since30);
    const recent = sum.payouts.slice(0, recentLimit).map(r => ({
      at: r.at ? r.at.toISOString() : null,
      address: r.address,
      short: shortAddr(r.address),
      xah: xahOf(r.drops),
      drops: r.drops.toString(),
      hash: r.hash,
    }));
    return {
      ...base(pub),
      updatedAt: at,
      bank: {
        address: pool,
        balanceXah: balance && !balance.notFound ? balance.xah : null,
        balanceDrops: balance && !balance.notFound ? String(balance.drops) : null,
        ledger: balance && balance.ledger != null ? balance.ledger : null,
      },
      paid: {
        allTimeXah: complete ? all.xah : null,
        hours24Xah: h24ok ? h24.xah : null,
        allTimeComplete: complete,
        hours24Complete: h24ok,
      },
      refunds30d: { count: d30ok ? r30.count : null, complete: d30ok },
      recentPayouts: recent,
      scanned: (txs.rows || []).length,
      complete,
    };
  }

  async function snapshot() {
    const t = now();
    if (cache && t - cache.t < ttlMs) return cache.v;
    if (!inflight) {
      inflight = build().then(v => { cache = { t: now(), v }; return v; }).finally(() => { inflight = null; });
    }
    return inflight;
  }

  return { snapshot, summarizePoolFairPlay };
}
