import {SHIP_MINT_DROPS} from './ship-mint-price.mjs';
// t744u: детектор минта корабля по леджеру — account_tx аккаунта хука (issuer).
// Хук: входящий Payment ровно 1000 XAH (плательщик → issuer) → в следующей книге эмит Remit (issuer → плательщик,
// DestinationTag = серийник, MintURIToken.URI = паспорт, EmitDetails.EmitParentTxnID = hash платежа) + SetRemarks.
// Игра опрашивает GET /api/ship-mint-watch?address=r…&since=<ms>: сначала видит paid (→ рубашка), потом minted (→ раскрытие).
// Не зависит ни от Xumm-ключей (detect-QR тоже ловится), ни от 60-с кэша /api/ship-nfts, ни от дедупа корпусов по id.
import { ticketConfig } from './config.mjs';
import { MAINNET_SHIP_ISSUER, shipIdFromUri } from './ship-nfts.mjs';

const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const RIPPLE_EPOCH_MS = 946684800000;
const hexToUtf8 = h => { try { return Buffer.from(String(h || ''), 'hex').toString('utf8'); } catch { return ''; } };

/** Разбор account_tx issuer'а → { payments[], mints[] } (newest first, только validated tesSUCCESS). */
export function parseIssuerTxs(entries, { issuer = MAINNET_SHIP_ISSUER, drops = SHIP_MINT_DROPS } = {}) {
  const payments = [], mints = [];
  for (const e of entries || []) {
    const tx = e.tx || e.tx_json || e.transaction || {}, meta = e.meta || e.metaData || {};
    if (e.validated === false || meta.TransactionResult !== 'tesSUCCESS') continue;
    const hash = tx.hash || e.hash || null, at = tx.date != null ? tx.date * 1000 + RIPPLE_EPOCH_MS : 0, ledger = tx.ledger_index || e.ledger_index || null;
    if (tx.TransactionType === 'Payment' && tx.Destination === issuer && tx.Account !== issuer && String(tx.Amount) === String(drops)) {
      payments.push({ txid: hash, account: tx.Account, at, ledger });
    } else if (tx.TransactionType === 'Remit' && tx.Account === issuer && tx.MintURIToken) {
      const uri = hexToUtf8(tx.MintURIToken.URI);
      let tokenId = null;
      for (const n of meta.AffectedNodes || []) { const c = n.CreatedNode; if (c && c.LedgerEntryType === 'URIToken') { tokenId = c.LedgerIndex; break; } }
      mints.push({ txid: hash, account: tx.Destination, parent: (tx.EmitDetails && tx.EmitDetails.EmitParentTxnID) || null,
        serial: tx.DestinationTag ?? null, uri, shipId: shipIdFromUri(uri), tokenId, at, ledger });
    }
  }
  return { payments, mints };
}

/** Найти платёж (и минт по нему) после since для address (или любой, если address пуст). */
export function matchMint({ payments, mints }, { address = '', since = 0, slackMs = 15000 } = {}) {
  const pay = payments.find(p => p.at >= since - slackMs && (!address || p.account === address));
  if (!pay) return { paid: null, minted: null };
  const minted = mints.find(m => m.parent === pay.txid) || mints.find(m => m.account === pay.account && m.at >= pay.at) || null;
  return { paid: pay, minted };
}

export function createShipMintWatch({ cfg = ticketConfig(), issuer = process.env.SHIP_MINT_ISSUER || MAINNET_SHIP_ISSUER,
  drops = SHIP_MINT_DROPS, fetchImpl = globalThis.fetch, cacheMs = 1500 } = {}) {
  let last = { at: 0, p: null };
  async function issuerTxs() {
    if (last.p && Date.now() - last.at < cacheMs) return last.p;   // общий кэш на все вкладки: 1 RPC на 1.5 с
    last = { at: Date.now(), p: (async () => {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
      try {
        const r = await fetchImpl(cfg.rpc, { method: 'POST', signal: ac.signal, headers: { 'content-type': 'application/json', 'user-agent': 'space-hunt-mint-watch' },
          body: JSON.stringify({ method: 'account_tx', params: [{ account: issuer, limit: 60, forward: false, ledger_index_min: -1, ledger_index_max: -1 }] }) });
        const j = await r.json(); const res = j.result || j;
        if (res.error) throw new Error(res.error_message || res.error);
        return parseIssuerTxs(res.transactions, { issuer, drops });
      } finally { clearTimeout(t); }
    })() };
    last.p.catch(() => { last = { at: 0, p: null }; });
    return last.p;
  }
  return async function watch({ address = '', since = 0 } = {}) {
    address = String(address || '').trim();
    if (address && !R_ADDR.test(address)) return { ok: false, error: 'bad-address' };
    since = Number(since) || 0;
    try {
      const m = matchMint(await issuerTxs(), { address, since });
      return { ok: true, issuer, address: address || null, since, ...m };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  };
}
