// Поток закрытых книг Xahau → платежи между аккаунтами starmap (для комет на карте).
import { setTimeout as sleep } from 'node:timers/promises';
import { ledgerRpcList } from './xahau/config.mjs';

const MAX_BUF = 80;

async function rpc(body, ms = 8000) {
  let last;
  for (const url of ledgerRpcList()) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'space-hunt-ledger-feed' },
        body: JSON.stringify(body),
        signal: ac.signal,
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { last = e; }
    finally { clearTimeout(t); }
  }
  throw last || new Error('rpc fail');
}

function txOf(entry) {
  return entry.tx || entry.transaction || entry;
}

function amountStr(a) {
  if (a == null) return null;
  if (typeof a === 'string') return (Number(a) / 1e6).toFixed(6).replace(/\.?0+$/, '') + ' XAH';
  if (typeof a === 'object' && a.value) return a.value + ' ' + (a.currency || '?');
  return String(a);
}

/**
 * @param {{ starmap: (mode:string)=>Promise<object>, onLedger?: (index:number)=>void }} opts
 * onLedger(index) — каждая новая validated-книга Xahau (пульс космического банка).
 */
export function startLedgerFeed(opts) {
  const buf = [];           // newest last
  const seen = new Set();   // hash
  let lastIndex = 0;
  let nodes = new Set();
  let running = true;
  let status = { ok: false, lastIndex: 0, validated: 0, scanned: 0, matched: 0, err: null };

  async function refreshNodes() {
    try {
      const sm = await opts.starmap('funding');
      const set = new Set();
      for (const n of sm.nodes || []) if (n.address) set.add(n.address);
      nodes = set;
    } catch (e) { status.err = String(e.message || e); }
  }

  function pushTx(tx, ledgerIndex) {
    const hash = tx.hash || tx.Hash;
    if (!hash || seen.has(hash)) return null;
    const type = tx.TransactionType;
    if (type !== 'Payment') return null;
    const from = tx.Account, to = tx.Destination;
    if (!from || !to) return null;
    const fromOn = nodes.has(from), toOn = nodes.has(to);
    // комета только если оба конца на starmap (линия планета→планета)
    if (!fromOn || !toOn) return null;
    seen.add(hash);
    if (seen.size > 500) { const first = seen.values().next().value; seen.delete(first); }
    const item = {
      hash, ledger: ledgerIndex, from, to,
      amount: amountStr(tx.Amount),
      both: fromOn && toOn,
      fromOn, toOn,
      ts: Date.now(),
    };
    buf.push(item);
    if (buf.length > MAX_BUF) buf.shift();
    status.matched++;
    return item;
  }

  async function scanLedger(index) {
    const j = await rpc({ method: 'ledger', params: [{ ledger_index: index, transactions: true, expand: true }] });
    const l = j.result && j.result.ledger;
    if (!l) return;
    const txs = l.transactions || [];
    for (const e of txs) pushTx(txOf(e), Number(l.ledger_index));
    status.scanned++;
    status.lastIndex = Number(l.ledger_index);
    status.ok = true;
    status.err = null;
  }

  async function loop() {
    await refreshNodes();
    let nodeAge = Date.now();
    while (running) {
      try {
        if (Date.now() - nodeAge > 60000) { await refreshNodes(); nodeAge = Date.now(); }
        const j = await rpc({ method: 'ledger', params: [{ ledger_index: 'validated' }] });
        const idx = Number(j.result && j.result.ledger && j.result.ledger.ledger_index);
        if (!idx) { await sleep(2000); continue; }
        if (idx > status.validated) { status.validated = idx; if (opts.onLedger) { try { opts.onLedger(idx); } catch (e) { console.warn('onLedger', e.message); } } }
        if (!lastIndex) lastIndex = Math.max(1, idx - 40);   // старт: догон ~40 книг → сразу есть кометы
        // не отставать больше чем на 8 книг за тик
        const from = lastIndex + 1;
        const to = Math.min(idx, lastIndex + 8);
        for (let i = from; i <= to; i++) await scanLedger(i);
        lastIndex = Math.max(lastIndex, to);
      } catch (e) {
        status.ok = false;
        status.err = String(e.message || e);
      }
      await sleep(2500);
    }
  }

  loop();

  return {
    stop() { running = false; },
    status() { return { ...status, nodes: nodes.size, buf: buf.length }; },
    /** @param {number} sinceLedger */
    since(sinceLedger = 0) {
      return buf.filter(t => t.ledger > sinceLedger);
    },
    recent(n = 20) { return buf.slice(-n); },
  };
}
