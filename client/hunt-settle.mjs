// t2640 hole 8: read the public Xahau ledger for a hunt's settlement (OP=R) and any payout from rshunt.
export const RSHUNT_POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
export const XAHAU_RPCS = ['https://xahau.network', 'https://xahau.org'];
const OP_R = '52'; // hex('R')
const NAME_OP = '4F50'; // hex('OP')
const NAME_SID = '534944'; // hex('SID')

export function hexToAscii(hex) {
  const h = String(hex || '').replace(/\s+/g, '');
  let s = '';
  for (let i = 0; i + 1 < h.length; i += 2) {
    const c = parseInt(h.slice(i, i + 2), 16);
    if (!Number.isFinite(c)) break;
    if (c >= 32 && c < 127) s += String.fromCharCode(c);
  }
  return s;
}

export function hookParams(tx) {
  const out = Object.create(null);
  for (const row of (tx && tx.HookParameters) || []) {
    const h = row && (row.HookParameter || row);
    if (!h) continue;
    const nameHex = String(h.HookParameterName || '').toUpperCase();
    const val = String(h.HookParameterValue || '').toUpperCase();
    if (!nameHex) continue;
    out[nameHex] = val;
    const ascii = hexToAscii(nameHex);
    if (ascii) out[ascii] = val;
  }
  return out;
}

export function sidFromSession(s) {
  const t = String(s || '').trim();
  const m = t.match(/^S(\d+)$/i);
  if (m) return parseInt(m[1], 10);
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return 0;
}

export function sidHexToNum(hex) {
  const h = String(hex || '').replace(/^0x/i, '');
  if (!h || /[^0-9a-f]/i.test(h)) return 0;
  const n = parseInt(h, 16);
  return Number.isFinite(n) ? n : 0;
}

export function unwrapTx(wrap) {
  if (!wrap || typeof wrap !== 'object') return null;
  const tx = wrap.tx || wrap.tx_json || wrap.transaction || wrap;
  const hash = tx.hash || wrap.hash || (wrap.tx && wrap.tx.hash);
  const meta = wrap.meta || wrap.metaData || tx.meta || null;
  const ledger = tx.ledger_index || wrap.ledger_index || wrap.ledgerIndex;
  return { ...tx, hash, meta, ledger_index: ledger };
}

export function isSettleR(tx, sid) {
  if (!tx || tx.TransactionType !== 'Invoke') return false;
  const dest = tx.Destination || '';
  const acct = tx.Account || '';
  if (dest !== RSHUNT_POOL && acct !== RSHUNT_POOL) return false;
  const p = hookParams(tx);
  const op = String(p.OP || p[NAME_OP] || '').toUpperCase();
  if (op !== OP_R) return false;
  const got = sidHexToNum(p.SID || p[NAME_SID] || '');
  const want = sidFromSession(sid) || Number(sid) || 0;
  return want > 0 && got === want;
}

export function tesSuccess(meta) {
  if (!meta) return true;
  const r = meta.TransactionResult || meta.transaction_result;
  return !r || r === 'tesSUCCESS';
}

export function nativeDrops(amount) {
  if (amount == null || amount === '') return 0;
  if (typeof amount === 'object') return 0; // issued currency, not XAH
  const n = Number(amount);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function paymentDrops(tx, meta) {
  if (!tx || tx.TransactionType !== 'Payment') return 0;
  const delivered = (meta && (meta.delivered_amount || meta.DeliveredAmount)) || tx.DeliveredAmount || tx.Amount;
  return nativeDrops(delivered);
}

export function isPoolPayoutTo(tx, address) {
  if (!tx || tx.TransactionType !== 'Payment') return false;
  if (tx.Account !== RSHUNT_POOL) return false;
  if (address && tx.Destination !== address) return false;
  return true;
}

export function findSettleR(transactions, sid) {
  for (const wrap of transactions || []) {
    const tx = unwrapTx(wrap);
    if (tx && isSettleR(tx, sid) && tesSuccess(tx.meta)) return tx;
  }
  return null;
}

export function sumPayouts(transactions, address, minLedger) {
  let drops = 0;
  let txid = '';
  let count = 0;
  const minL = minLedger == null ? -Infinity : Number(minLedger);
  for (const wrap of transactions || []) {
    const tx = unwrapTx(wrap);
    if (!tx || !isPoolPayoutTo(tx, address) || !tesSuccess(tx.meta)) continue;
    const li = Number(tx.ledger_index);
    if (Number.isFinite(minL) && Number.isFinite(li) && li < minL) continue;
    const d = paymentDrops(tx, tx.meta);
    if (d <= 0) continue;
    drops += d;
    count += 1;
    if (!txid && tx.hash) txid = tx.hash;
  }
  return { payoutDrops: drops, payoutTxid: txid, payoutCount: count, payoutXah: drops / 1e6 };
}

export async function xahauRpc(method, params, fetchImpl = fetch, urls = XAHAU_RPCS) {
  let last = null;
  for (const url of urls) {
    try {
      const r = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method, params: [params] }),
        cache: 'no-store'
      });
      if (!r.ok) { last = new Error('rpc http ' + r.status); continue; }
      const j = await r.json();
      if (j && j.error) { last = new Error(j.error_message || j.error); continue; }
      if (j && j.result) return j.result;
      last = new Error('rpc empty');
    } catch (e) { last = e; }
  }
  throw last || new Error('rpc failed');
}

async function accountTxPages({ account, ledgerMin, limit = 80, pages = 4 }, fetchImpl) {
  const all = [];
  let marker;
  for (let i = 0; i < pages; i++) {
    const params = {
      account,
      limit,
      forward: false,
      binary: false,
      ledger_index_min: ledgerMin == null ? -1 : ledgerMin,
      ledger_index_max: -1
    };
    if (marker) params.marker = marker;
    const res = await xahauRpc('account_tx', params, fetchImpl);
    const txs = res && res.transactions ? res.transactions : [];
    all.push(...txs);
    marker = res && res.marker;
    if (!marker) break;
  }
  return all;
}

export async function fetchHuntSettlement({ sid, address, fetchImpl = fetch, pages = 4 } = {}) {
  const n = sidFromSession(sid) || Number(sid) || 0;
  if (!n) return { ok: false, settled: false, pending: true, error: 'bad-sid' };
  const poolTxs = await accountTxPages({ account: RSHUNT_POOL, pages, limit: 80 }, fetchImpl);
  const rTx = findSettleR(poolTxs, n);
  if (!rTx) return { ok: true, settled: false, pending: true, sid: n };
  const minLedger = rTx.ledger_index;
  let pay = { payoutDrops: 0, payoutTxid: '', payoutCount: 0, payoutXah: 0 };
  if (address) {
    const playerTxs = await accountTxPages({ account: address, ledgerMin: minLedger, pages: 3, limit: 80 }, fetchImpl);
    pay = sumPayouts(playerTxs, address, minLedger);
  }
  return {
    ok: true,
    settled: true,
    pending: false,
    sid: n,
    rTxid: rTx.hash || '',
    ledgerIndex: rTx.ledger_index,
    ...pay
  };
}

// t2800 v3 (node cwqehrzi): session-end payouts[i] {address, amount (XAH decimal), status:'pending'} and a later {t:'payout', sid:'S125', address, amount (XAH), status:'paid'|'failed', tx (player Payment hash|null), rTx (R/F hash), op:'R'|'F'}.
// Returns null when the node gives no status (old node) -> the ledger scan stays. 'paid' is shown only with a ledger hash to verify (tx, else rTx); without one it stays 'pending'.
const PAY_STATUS = new Set(['pending', 'paid', 'failed']);
const TX64 = /^[A-F0-9]{64}$/i;
const hash64 = v => TX64.test(String(v || '')) ? String(v).toUpperCase() : '';
export function nodePayoutState(row) {
  if (!row || typeof row !== 'object' || !PAY_STATUS.has(row.status)) return null;
  const a = Number(row.amount != null && row.amount !== '' ? row.amount : row.balance);
  const tx = hash64(row.tx), rTx = hash64(row.rTx), link = tx || rTx;
  return { status: row.status === 'paid' && !link ? 'pending' : row.status, amount: Number.isFinite(a) && a >= 0 ? a : null, tx, rTx, link };
}
