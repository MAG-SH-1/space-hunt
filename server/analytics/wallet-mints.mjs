// t1693u: read-only mint history for admin wallet cards.
// Source: issuer account_tx (payments + Remit URIToken mints + refunds) and the wallet's
// current official URITokens. Never signs. Failures are swallowed so the rest of the card still loads.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ticketConfig } from '../xahau/config.mjs';
import { TESTNET_SHIP_ISSUER, shipIssuers, shipIdFromUri, fetchUriTokens } from '../xahau/ship-nfts.mjs';
import { SHIP_MINT_DROPS } from '../xahau/ship-mint-price.mjs';
import { isAddr } from './wallet-events.mjs';

const RIPPLE_EPOCH_MS = 946684800000;
const PAGE_LIMIT = 100;
const PAGE_CAP = 20;
const CACHE_MS = 60_000;
const OWNED_CACHE_MS = 60_000;
const HIST_DROPS = new Set([String(SHIP_MINT_DROPS), '10000000', '1000000000']); // current 10 XAH + historical 1000 XAH
const FAIL_AFTER_MS = 90_000;

const hexToUtf8 = h => { try { return Buffer.from(String(h || '').replace(/^0x/i, ''), 'hex').toString('utf8'); } catch { return ''; } };
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
const dropsOf = v => { const n = num(v); return n != null && n >= 0 ? Math.round(n) : 0; };
const hex64 = v => (typeof v === 'string' && /^[0-9A-Fa-f]{16,64}$/.test(v) ? v.toUpperCase() : null);
const txAt = tx => (tx && tx.date != null) ? tx.date * 1000 + RIPPLE_EPOCH_MS : 0;

function loadCatalog(file) {
  if (!file || !existsSync(file)) return new Map();
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    const ships = Array.isArray(j && j.ships) ? j.ships : [];
    const map = new Map();
    for (const s of ships) {
      const id = num(s && s.id);
      if (id == null || id < 1) continue;
      map.set(id, {
        id,
        name: String(s.name || '').slice(0, 48) || ('#' + id),
        nameRu: String(s.name_ru || s.name || '').slice(0, 48) || ('#' + id),
        rarity: String(s.rarity || '').toLowerCase().slice(0, 24) || null,
      });
    }
    return map;
  } catch { return new Map(); }
}

export function defaultCatalogPath() {
  try { return join(dirname(fileURLToPath(import.meta.url)), '..', 'nft-ships', 'catalog.json'); }
  catch { return null; }
}

function tokenIdFromMeta(meta) {
  for (const n of (meta && meta.AffectedNodes) || []) {
    const c = n && n.CreatedNode;
    if (c && c.LedgerEntryType === 'URIToken' && c.LedgerIndex) return hex64(c.LedgerIndex);
  }
  return null;
}

/** Parse issuer account_tx entries → payments, mints, refunds (newest not required). */
export function parseMintIssuerTxs(entries, { issuer = TESTNET_SHIP_ISSUER, amounts = HIST_DROPS } = {}) {
  const payments = [], mints = [], refunds = [];
  const allow = amounts instanceof Set ? amounts : new Set([String(amounts || SHIP_MINT_DROPS)]);
  for (const e of entries || []) {
    const tx = e.tx || e.tx_json || e.transaction || {};
    const meta = e.meta || e.metaData || {};
    if (e.validated === false || (meta.TransactionResult && meta.TransactionResult !== 'tesSUCCESS')) continue;
    const hash = hex64(tx.hash || e.hash);
    const at = txAt(tx);
    const ledger = tx.ledger_index || e.ledger_index || null;
    if (tx.TransactionType === 'Payment' && tx.Destination === issuer && tx.Account !== issuer) {
      const drops = dropsOf(tx.Amount);
      if (!allow.has(String(tx.Amount)) && !allow.has(String(drops))) continue;
      if (!isAddr(tx.Account) || !hash) continue;
      payments.push({ txid: hash, account: tx.Account, drops, at, ledger });
    } else if (tx.TransactionType === 'Payment' && tx.Account === issuer && tx.Destination !== issuer) {
      const drops = dropsOf(tx.Amount);
      if (!isAddr(tx.Destination) || !hash) continue;
      refunds.push({ txid: hash, account: tx.Destination, drops, at, ledger, why: 'refund' });
    } else if (tx.TransactionType === 'Remit' && tx.Account === issuer && tx.MintURIToken) {
      if (!isAddr(tx.Destination) || !hash) continue;
      const uri = hexToUtf8(tx.MintURIToken.URI);
      mints.push({
        txid: hash,
        account: tx.Destination,
        parent: hex64((tx.EmitDetails && tx.EmitDetails.EmitParentTxnID) || null),
        serial: tx.DestinationTag ?? null,
        uri,
        shipId: shipIdFromUri(uri),
        tokenId: tokenIdFromMeta(meta),
        at, ledger,
      });
    }
  }
  return { payments, mints, refunds };
}

function hullOf(shipId, catalog) {
  const h = catalog && catalog.get(shipId);
  return h || (shipId ? { id: shipId, name: '#' + shipId, nameRu: '#' + shipId, rarity: null } : null);
}

/** Join payments, remits and refunds into per-wallet mint rows. */
export function assembleMintRows({ payments = [], mints = [], refunds = [], catalog = new Map(), now = Date.now() } = {}) {
  const usedPay = new Set();
  const usedMint = new Set();
  const rows = [];

  const payByHash = new Map(payments.map(p => [p.txid, p]));
  const refundsByAcct = new Map();
  for (const r of refunds) {
    if (!refundsByAcct.has(r.account)) refundsByAcct.set(r.account, []);
    refundsByAcct.get(r.account).push(r);
  }
  const takeRefund = (account, drops, after) => {
    const list = refundsByAcct.get(account) || [];
    const i = list.findIndex(r => (!drops || r.drops === drops) && r.at >= after - 15000 && !r._used);
    if (i < 0) return null;
    list[i]._used = true;
    return list[i];
  };

  for (const m of mints) {
    usedMint.add(m.txid);
    const pay = (m.parent && payByHash.get(m.parent)) || payments.find(p => p.account === m.account && !usedPay.has(p.txid) && p.at <= m.at + 15000 && m.at - p.at < 30 * 60 * 1000) || null;
    if (pay) usedPay.add(pay.txid);
    const hull = hullOf(m.shipId, catalog);
    rows.push({
      t: m.at || (pay && pay.at) || 0,
      status: 'ok',
      account: m.account,
      drops: pay ? pay.drops : 0,
      txid: m.txid,
      payTxid: pay ? pay.txid : null,
      tokenId: m.tokenId || null,
      shipId: m.shipId || null,
      hull: hull ? hull.name : null,
      hullRu: hull ? hull.nameRu : null,
      rarity: hull ? hull.rarity : null,
      serial: m.serial,
      uri: m.uri || null,
    });
  }

  for (const p of payments) {
    if (usedPay.has(p.txid)) continue;
    const refund = takeRefund(p.account, p.drops, p.at);
    const age = now - (p.at || 0);
    const status = refund ? 'refunded' : (age < FAIL_AFTER_MS ? 'failed' : 'failed');
    rows.push({
      t: (refund && refund.at) || p.at || 0,
      status,
      account: p.account,
      drops: p.drops,
      txid: (refund && refund.txid) || p.txid,
      payTxid: p.txid,
      refundTxid: refund ? refund.txid : null,
      tokenId: null,
      shipId: null,
      hull: null,
      hullRu: null,
      rarity: null,
      serial: null,
      uri: null,
    });
  }

  rows.sort((a, b) => (b.t || 0) - (a.t || 0) || String(b.txid || '').localeCompare(String(a.txid || '')));
  return rows;
}

export function summarizeMintRows(rows, ownedCount = 0) {
  let mints = 0, paidDrops = 0, failed = 0, refunded = 0;
  for (const r of rows || []) {
    if (r.status === 'ok') { mints++; paidDrops += r.drops || 0; }
    else if (r.status === 'refunded') refunded++;
    else failed++;
  }
  return { mints, paidDrops, ownedHulls: ownedCount, failed, refunded };
}

export function publicMintRow(r) {
  if (!r) return null;
  return {
    t: r.t || 0,
    status: r.status === 'refunded' || r.status === 'failed' ? r.status : 'ok',
    drops: r.drops || 0,
    txid: r.txid || null,
    payTxid: r.payTxid || null,
    tokenId: r.tokenId || null,
    shipId: r.shipId || null,
    hull: r.hull || null,
    hullRu: r.hullRu || null,
    rarity: r.rarity || null,
    serial: r.serial == null ? null : r.serial,
  };
}

export function createWalletMintHistory({
  cfg = null,
  issuer = process.env.SHIP_MINT_ISSUER || TESTNET_SHIP_ISSUER,
  fetchImpl = globalThis.fetch,
  catalogFile = defaultCatalogPath(),
  catalog = null,
  cacheMs = CACHE_MS,
  now = () => Date.now(),
  log = () => {},
} = {}) {
  const catalogMap = catalog instanceof Map ? catalog : loadCatalog(catalogFile);
  const rpc = () => (cfg || ticketConfig()).rpc;
  let hist = null, histAt = 0, histInflight = null;
  const ownedCache = new Map();

  async function rpcCall(method, params, ms = 12000) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetchImpl(rpc(), {
        method: 'POST', signal: ac.signal,
        headers: { 'content-type': 'application/json', 'user-agent': 'space-hunt-wallet-mints' },
        body: JSON.stringify({ method, params: [params] }),
      });
      if (!r.ok) throw new Error('RPC HTTP ' + r.status);
      const j = await r.json();
      const res = j.result || j;
      if (res.error) throw new Error(res.error_message || res.error);
      return res;
    } finally { clearTimeout(t); }
  }

  async function fetchIssuerTxs() {
    const entries = [];
    let marker;
    for (let page = 0; page < PAGE_CAP; page++) {
      const res = await rpcCall('account_tx', {
        account: issuer, limit: PAGE_LIMIT, forward: false,
        ledger_index_min: -1, ledger_index_max: -1,
        ...(marker ? { marker } : {}),
      });
      const txs = res.transactions || [];
      entries.push(...txs);
      marker = res.marker;
      if (!marker || !txs.length) break;
    }
    return parseMintIssuerTxs(entries, { issuer });
  }

  async function history() {
    const t = now();
    if (hist && t - histAt < cacheMs) return hist;
    if (histInflight) return histInflight;
    histInflight = (async () => {
      const parsed = await fetchIssuerTxs();
      const rows = assembleMintRows({ ...parsed, catalog: catalogMap, now: now() });
      hist = { ...parsed, rows };
      histAt = now();
      return hist;
    })();
    histInflight.catch(() => { if (histAt === 0) { hist = null; } histInflight = null; });
    try { return await histInflight; }
    finally { histInflight = null; }
  }

  async function ownedCount(address) {
    const hit = ownedCache.get(address);
    if (hit && now() - hit.at < OWNED_CACHE_MS) return hit.n;
    try {
      const { objects, notFound } = await fetchUriTokens(rpc(), address, { fetchImpl });
      if (notFound) { ownedCache.set(address, { at: now(), n: 0 }); return 0; }
      const allow = new Set(shipIssuers());
      let n = 0;
      for (const o of objects || []) {
        if (!allow.has(o.Issuer)) continue;
        if (shipIdFromUri(hexToUtf8(o.URI))) n++;
      }
      ownedCache.set(address, { at: now(), n });
      return n;
    } catch (e) {
      try { log('[wallet-mints] owned ' + (e && e.message)); } catch {}
      return null;
    }
  }

  async function forAddress(address) {
    const empty = { ok: true, items: [], mints: 0, paidDrops: 0, ownedHulls: 0, failed: 0, refunded: 0, error: null };
    if (!isAddr(address)) return { ...empty, ok: false, error: 'bad-address' };
    let histData = null, error = null;
    try { histData = await history(); }
    catch (e) { error = 'ledger-unavailable'; try { log('[wallet-mints] ' + (e && e.message)); } catch {} }
    const items = histData ? histData.rows.filter(r => r.account === address).map(publicMintRow) : [];
    const owned = await ownedCount(address);
    const sum = summarizeMintRows(items, owned == null ? 0 : owned);
    return { ok: !error, ...sum, ownedHulls: owned == null ? 0 : owned, ownedOk: owned != null, items, error };
  }

  return { forAddress, history, _clear: () => { hist = null; histAt = 0; ownedCache.clear(); } };
}
