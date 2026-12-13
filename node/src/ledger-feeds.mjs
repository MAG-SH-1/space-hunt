// t2300 (display only, read-only RPC): DO public ledger endpoints on the cluster nodes, same response shapes as DO serve.mjs.
//   /api/ledger?index=      -> {index, hash, closeTime}      (DO ledgerHash; bounded cache)
//   /api/tx-feed?since=     -> {ok, since, txs, status}      (DO ledger-feed.mjs: Payments between two starmap nodes = map comets,
//                                                             status.validated = bank pulse). Runs only while players poll it.
//   /api/fair-play          -> DO xahau/fair-play-public.mjs snapshot of the bank pool (account_info + account_tx); rules = cluster values
//   /api/raven-check        -> {address, hasRaven}  hasRaven = a dock (raven/eye) on the CLUSTER hunt map (the map the nodes hunt on)
// No keys, no signing, no writes. rpc = src/xahau.mjs rpcClient(url).
import { summarizeRavenTxs } from './raven-stats.mjs';
const isAddr = a => typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
export const ledgerIndexOf = v => { const s = String(v == null ? '' : v).trim(); if (!s || s === 'validated') return 'validated'; if (!/^[0-9]{1,10}$/.test(s)) return null; const n = Number(s); return n >= 1 && n <= 4294967295 ? n : null; };
// t2312c: transient RPC failures (public Xahau "units quota" rate limit, timeouts, network) no longer turn into HTTP 502 at once.
//  - up to `retries` more tries with backoff, inside a total `budgetMs` (never longer than the caller waits);
//  - concurrent requests for the same ledger share one RPC call;
//  - 'validated' is cached `freshMs` (ledgers close every ~4s) and, if the RPC still fails, the last good validated ledger is served
//    with {stale:true, ageMs}. A fresh answer keeps the exact DO shape {index,hash,closeTime}. null (-> 502) only if there never was a good one.
//  - after a failed fetch the stale answer is repeated for `coolMs` without new RPC calls (do not hammer a rate-limited RPC);
//  - an explicit ledger index is never answered with another ledger: closed ledgers are cached for good, an uncached one that fails stays null.
const NO_RETRY = new Set(['lgrNotFound', 'invalid_params', 'invalidParams', 'noPermission', 'unknownCmd', 'actNotFound']);
export function createLedgerHash({ rpc, max = 2000, retries = 2, backoffMs = [300, 900], budgetMs = 14_000, freshMs = 2500, coolMs = 1500, now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  const cache = new Map(), inflight = new Map(); let last = null, failAt = 0;   // last = { v, at } good 'validated'; failAt = when the last validated fetch gave up
  async function fetchOnce(idx) {
    const t0 = now();
    for (let n = 0; ; n++) {
      try {
        const res = await rpc('ledger', { ledger_index: idx });
        const l = res && res.ledger;
        if (l && l.ledger_hash && (l.closed || res.validated)) return { index: Number(l.ledger_index), hash: l.ledger_hash, closeTime: l.close_time_iso || l.close_time_human };
        return null;   // answered but not closed/validated: not a transient error
      } catch (e) {
        if (n >= retries || (e && NO_RETRY.has(e.rpc))) return null;
        const wait = backoffMs[Math.min(n, backoffMs.length - 1)];
        if (now() - t0 + wait >= budgetMs) return null;
        await sleep(wait);
      }
    }
  }
  return async function ledgerHash(index) {
    const idx = ledgerIndexOf(index); if (idx == null) return null;
    const key = 'L' + idx;
    if (idx === 'validated') {
      if (last && now() - last.at < freshMs) return last.v;
      if (last && failAt && now() - failAt < coolMs) return { ...last.v, stale: true, ageMs: now() - last.at };   // just failed: do not hammer a rate-limited RPC
    }
    else if (cache.has(key)) return cache.get(key);
    let p = inflight.get(key);
    if (!p) { p = fetchOnce(idx).finally(() => inflight.delete(key)); inflight.set(key, p); }
    const v = await p;
    if (v) {
      if (idx === 'validated') { last = { v, at: now() }; failAt = 0; }
      else { cache.set(key, v); while (cache.size > max) cache.delete(cache.keys().next().value); }
      return v;
    }
    if (idx === 'validated') { failAt = now(); if (last) return { ...last.v, stale: true, ageMs: now() - last.at }; }
    return null;
  };
}
// close time of a ledger in ms (for session-map times), via the same cache
export const closeMsOf = async (ledgerHash, index) => { const l = await ledgerHash(index); const t = l && l.closeTime ? Date.parse(String(l.closeTime).replace(' UTC', 'Z')) : NaN; return Number.isFinite(t) ? t : null; };
function amountStr(a) {
  if (a == null) return null;
  if (typeof a === 'string') return (Number(a) / 1e6).toFixed(6).replace(/\.?0+$/, '') + ' XAH';
  if (typeof a === 'object' && a.value) return a.value + ' ' + (a.currency || '?');
  return String(a);
}
const MAX_BUF = 80;
// addrs = () => Set of starmap addresses (the cluster map). idleMs: the loop sleeps when nobody polled for that long.
export function createTxFeed({ rpc, addrs, pollMs = 2500, idleMs = 90_000, backLedgers = 40, perTick = 8, now = () => Date.now(), sleep = ms => new Promise(r => { const t = setTimeout(r, ms); t.unref && t.unref(); }), log = () => {} }) {
  const buf = [], seen = new Set(); let lastIndex = 0, running = false, stopped = false, touched = 0;
  const status = { ok: false, lastIndex: 0, validated: 0, scanned: 0, matched: 0, err: null };
  let nodes = new Set();
  function pushTx(tx, ledgerIndex) {
    const hash = tx.hash || tx.Hash; if (!hash || seen.has(hash)) return null;
    if (tx.TransactionType !== 'Payment') return null;
    const from = tx.Account, to = tx.Destination; if (!from || !to) return null;
    const fromOn = nodes.has(from), toOn = nodes.has(to); if (!fromOn || !toOn) return null;
    seen.add(hash); if (seen.size > 500) seen.delete(seen.values().next().value);
    const item = { hash, ledger: ledgerIndex, from, to, amount: amountStr(tx.Amount ?? tx.DeliverMax), both: fromOn && toOn, fromOn, toOn, ts: now() };
    buf.push(item); if (buf.length > MAX_BUF) buf.shift(); status.matched++; return item;
  }
  async function scanLedger(index) {
    const res = await rpc('ledger', { ledger_index: index, transactions: true, expand: true });
    const l = res && res.ledger; if (!l) return;
    for (const e of l.transactions || []) pushTx(e.tx_json ? { ...e.tx_json, hash: e.hash || e.tx_json.hash } : (e.tx || e.transaction || e), Number(l.ledger_index));
    status.scanned++; status.lastIndex = Number(l.ledger_index); status.ok = true; status.err = null;
  }
  async function loop() {
    running = true;
    try {
      while (!stopped && now() - touched < idleMs) {
        try {
          nodes = addrs();
          const res = await rpc('ledger', { ledger_index: 'validated' });
          const idx = Number(res && res.ledger && res.ledger.ledger_index);
          if (idx) {
            if (idx > status.validated) status.validated = idx;
            if (!lastIndex || idx - lastIndex > 400) lastIndex = Math.max(1, idx - backLedgers);   // first start or after a long sleep: ~40 ledgers back
            const to = Math.min(idx, lastIndex + perTick);
            for (let i = lastIndex + 1; i <= to; i++) await scanLedger(i);
            lastIndex = Math.max(lastIndex, to);
          }
        } catch (e) { status.ok = false; status.err = String((e && (e.rpc || e.name)) || 'rpc error'); }
        await sleep(pollMs);
      }
    } finally { running = false; }
  }
  return {
    touch() { touched = now(); if (!running && !stopped) loop(); },
    since(sinceLedger = 0) { this.touch(); const s = Number(sinceLedger) || 0; return buf.filter(t => t.ledger > s); },
    status: () => ({ ...status, nodes: nodes.size, buf: buf.length, running }),
    recent: (n = 20) => buf.slice(-n), stop() { stopped = true; }, _push: pushTx,
  };
}
// ---- Fair Play (port of DO xahau/fair-play-public.mjs; same fields) ----
const RIPPLE_EPOCH = 946684800, TX_HASH = /^[A-F0-9]{64}$/i;
const body = row => (row && (row.tx_json || row.tx)) || row || {};
const metaOf = row => (row && (row.meta || row.metaData)) || {};
const dropsOf = v => (typeof v === 'string' && /^\d+$/.test(v) ? BigInt(v) : 0n);
const shortAddr = a => (a && a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : a || '');
const xahOf = drops => Number(drops) / 1e6;
const explorerOrigin = network => (network === 'mainnet' ? 'https://xahauexplorer.com' : 'https://test.xahauexplorer.com');
const KIND = { 3: 'refund', 4: 'payout' };
const kindOfTag = tag => (tag == null || !Number.isFinite(Number(tag))) ? null : KIND[(Number(tag) >>> 29) & 7] || null;
const utf8 = h => { try { return h ? Buffer.from(String(h), 'hex').toString('utf8') : ''; } catch { return ''; } };
function huntMemoKind(memos) { for (const w of memos || []) { const m = w && (w.Memo || w); if (!m) continue; const type = utf8(m.MemoType), p0 = utf8(m.MemoData).split('|')[0]; if (type === 'hunt' || ['ticket', 'next', 'refund', 'payout'].includes(p0)) return p0 || ''; } return null; }
function txDate(tx, row) {
  if (tx && tx.date != null && Number.isFinite(Number(tx.date))) return new Date((Number(tx.date) + RIPPLE_EPOCH) * 1000);
  const iso = row && row.close_time_iso; if (iso) { const d = new Date(iso); if (!Number.isNaN(d.getTime())) return d; } return null;
}
function classifyPoolPayment(row, pool) {
  const tx = body(row), meta = metaOf(row);
  if (tx.TransactionType !== 'Payment') return null;
  const res = meta.TransactionResult; if (res && res !== 'tesSUCCESS') return null;
  if (row.validated === false) return null;
  if (tx.Account !== pool) return null;
  const legacy = huntMemoKind(tx.Memos), kind = legacy != null ? legacy : kindOfTag(tx.DestinationTag);
  if (kind !== 'payout' && kind !== 'refund') return null;
  const dest = tx.Destination; if (!isAddr(dest)) return null;
  const hash = String(tx.hash || row.hash || ''); if (!TX_HASH.test(hash)) return null;
  return { kind, address: dest, hash: hash.toUpperCase(), drops: dropsOf(meta.delivered_amount ?? meta.DeliveredAmount ?? tx.DeliverMax ?? tx.Amount), at: txDate(tx, row), ledger: tx.ledger_index ?? row.ledger_index ?? null };
}
// t2842 zt (crew stats, display only): a validated ticket Payment INTO the pool (DestinationTag (1<<29)|sid, tesSUCCESS). Login payments (5<<29) are not tickets.
function classifyPoolTicket(row, pool) {
  const tx = body(row), meta = metaOf(row);
  if (tx.TransactionType !== 'Payment' || tx.Destination !== pool || !isAddr(tx.Account) || row.validated === false) return null;
  if (meta.TransactionResult && meta.TransactionResult !== 'tesSUCCESS') return null;
  const tag = Number(tx.DestinationTag); if (!Number.isFinite(tag) || ((tag >>> 29) & 7) !== 1) return null;
  const hash = String(tx.hash || row.hash || ''); if (!TX_HASH.test(hash)) return null;
  const at = txDate(tx, row);
  return { kind: 'ticket', address: tx.Account, hash: hash.toUpperCase(), drops: dropsOf(meta.delivered_amount ?? meta.DeliveredAmount ?? tx.DeliverMax ?? tx.Amount), at, sid: tag & 0x1fffffff };
}
// t2851 zx: an UNTAGGED native Payment INTO the pool (no DestinationTag). The bank hook accepts it as a top-up to the game pool G (or T for the AMM / a 'tech' memo);
// the cluster used to ignore it, so staff never saw it. This is a REVIEW-QUEUE record only (display): never a ticket, refund or payout, never credited by the cluster.
// Dust (< UNTAGGED_MIN_DROPS: hosts / bots send 1 drop) is skipped. Service senders (AMM, node wallets, relayer ...) are filtered later by the analytics view.
export const UNTAGGED_MIN_DROPS = 100000n;   // 0.1 XAH
export function classifyPoolUntagged(row, pool) {
  const tx = body(row), meta = metaOf(row);
  if (tx.TransactionType !== 'Payment' || tx.Destination !== pool || !isAddr(tx.Account) || tx.Account === pool || row.validated === false) return null;
  if (meta.TransactionResult && meta.TransactionResult !== 'tesSUCCESS') return null;
  if (tx.DestinationTag != null || typeof tx.Amount !== 'string') return null;
  const drops = dropsOf(meta.delivered_amount ?? meta.DeliveredAmount ?? tx.DeliverMax ?? tx.Amount); if (drops < UNTAGGED_MIN_DROPS) return null;
  const hash = String(tx.hash || row.hash || ''); if (!TX_HASH.test(hash)) return null;
  return { kind: 'untagged', address: tx.Account, hash: hash.toUpperCase(), drops, at: txDate(tx, row), ledger: tx.ledger_index ?? row.ledger_index ?? null };
}
const sidOfTag = tag => { const n = Number(tag); return Number.isFinite(n) && n > 0 ? (n & 0x1fffffff) : null; };
export function summarizePoolFairPlay(rows, { pool, now = Date.now() } = {}) {
  const payouts = [], refunds = [], seen = new Set();
  for (const row of rows || []) { const rec = classifyPoolPayment(row, pool); if (!rec || seen.has(rec.hash)) continue; seen.add(rec.hash); (rec.kind === 'payout' ? payouts : refunds).push(rec); }
  const byTime = (a, b) => (b.at?.getTime() || 0) - (a.at?.getTime() || 0); payouts.sort(byTime); refunds.sort(byTime);
  const day = 24 * 3600 * 1000, since24 = now - day, since30 = now - 30 * day;
  const oldest = [...payouts, ...refunds].reduce((m, r) => { const t = r.at ? r.at.getTime() : null; return t == null ? m : (m == null ? t : Math.min(m, t)); }, null);
  return { payouts, refunds, oldest, since24, since30 };
}
function packAmount(list, pred) { let drops = 0n, count = 0, dated = 0; for (const r of list) { if (!pred(r)) continue; drops += r.drops; count++; if (r.at) dated++; } return { drops: drops.toString(), xah: xahOf(drops), count, dated }; }
const windowComplete = (complete, oldest, since) => complete ? true : oldest == null ? false : oldest < since;
// rules() -> the values the cluster really runs with (ticket price, lobby/verify from settings, hunt/extract from the rules module)
export function createFairPlay({ rpc, pool, network = 'mainnet', networkId = 21337, mint = 'rMintN287Tm38htZAV9Xn1Hkzqu1no1g49', rules = () => ({}), ttlMs = 60_000, pageSize = 200, maxPages = 15, recentLimit = 20, now = () => Date.now(), gameBank = null, autonomousSince = () => null }) {
  // t2560 bug4: 'Bank balance' = the GAME bank only (hook state: game pool G + the current session bank), never the whole rshunt account
  //   (node funding / technical reserve). gameBank() -> { xah } from the session manager's ledger view; unknown -> null ('—'). accountXah keeps the raw balance.
  let cache = null, inflight = null;
  const base = () => ({ ok: true, network, networkId, explorerOrigin: explorerOrigin(network), rules: rules(),
    wallets: { bank: isAddr(pool) ? pool : null, mint: isAddr(mint) ? mint : null, payouts: isAddr(pool) ? pool : null }, source: 'chain:account_info+account_tx' });
  const gameXahNow = () => { if (typeof gameBank !== 'function') return null; try { const g = gameBank(); const x = g && Number(g.xah); return Number.isFinite(x) && x >= 0 ? Math.round(x * 1e6) / 1e6 : null; } catch { return null; } };
  const bankOf = bal => { const g = gameXahNow(); return { address: pool, balanceXah: g, balanceSource: g == null ? null : 'game-bank', accountXah: bal ? xahOf(bal.drops) : null, balanceDrops: bal ? String(bal.drops) : null, ledger: bal && bal.ledger != null ? bal.ledger : null }; };
  async function balance() {
    try { const r = await rpc('account_info', { account: pool, ledger_index: 'validated' }); const d = String((r && r.account_data && r.account_data.Balance) || '0'); return /^\d+$/.test(d) ? { drops: BigInt(d), ledger: r.ledger_current_index || r.ledger_index || null } : null; }
    catch { return null; }
  }
  // t2758 (Игра 11.12): paid.allTimeXah was null on every node: the backward scan stopped at maxPages (15 x 200) while rshunt history is ~3900 rows
  //   (lease E/A invokes, extends, node top-ups, tickets) and grows ~150/day -> complete:false forever. Now ONE incremental scan (same single inflight):
  //   - backfill: backward pages from the newest ledger to the end of the marker, at most maxPages per build, the marker is KEPT between builds
  //     (resumes where it stopped; never restarts from the top, never a second parallel scan); complete once the marker runs out.
  //   - head: every later build reads only ledgers > the newest one already seen (forward, usually 1 page).
  //   Rows are reduced at once to pool payout/refund records (dedup by hash) -> memory = payouts/refunds only, not the whole history.
  const acc = { recs: new Map(), top: null, back: undefined, backFrom: null, complete: false, scanned: 0 };
  // t2758 (lobby panel, Игра 11.12 item 3): cluster counters from the SAME scan (no second scan): validated tesSUCCESS Invokes to the pool
  //   renewed = lease hook LOP 'E' (extend), hunts = bank OP 'R' (hunt settled by the cluster result), selfHeal = LOP 'A' (replacement lease) / OP 'N' (roster rotation)
  const ops = { seen: new Set(), E: [], R: [], heal: null };
  const opOf = row => { const tx = body(row), meta = metaOf(row); if (tx.TransactionType !== 'Invoke' || tx.Destination !== pool || (meta.TransactionResult && meta.TransactionResult !== 'tesSUCCESS') || row.validated === false) return null;
    const p = {}; for (const x of tx.HookParameters || []) { const h = x && x.HookParameter; if (h) p[utf8(h.HookParameterName)] = utf8(h.HookParameterValue); }
    const k = p.LOP ? 'L' + p.LOP : p.OP ? p.OP : null; return k ? { k, hash: String(tx.hash || row.hash || ''), at: txDate(tx, row) } : null; };
  const countOp = row => { const o = opOf(row); if (!o || !o.hash || ops.seen.has(o.hash)) return; ops.seen.add(o.hash); const t = o.at ? o.at.getTime() : null;
    if (o.k === 'LE') ops.E.push(t); else if (o.k === 'R') ops.R.push(t);
    else if ((o.k === 'LA' || o.k === 'N') && t != null && (!ops.heal || t > ops.heal.t)) ops.heal = { t, kind: o.k === 'LA' ? 'lease-replace' : 'roster-rotate' }; };
  const unt = new Map();   // t2851 zx: untagged incoming payments (review queue), hash -> record (bounded)
  const tix = new Map();   // t2842 zt: compact ticket records from the SAME scan (no extra RPC), hash -> {kind,address,hash,drops,at,sid}
  const take = rows => { for (const row of rows || []) { acc.scanned++; const rec = classifyPoolPayment(row, pool); if (rec && !acc.recs.has(rec.hash)) acc.recs.set(rec.hash, row); try { countOp(row); } catch {}
      try { const t = classifyPoolTicket(row, pool); if (t && !tix.has(t.hash)) tix.set(t.hash, t); } catch {} try { const u = classifyPoolUntagged(row, pool); if (u && !unt.has(u.hash) && unt.size < 2000) unt.set(u.hash, u); } catch {} const L = Number((row.tx || row.tx_json || row).ledger_index ?? row.ledger_index); if (Number.isFinite(L) && (acc.top == null || L > acc.top)) acc.top = L; } };
  async function txs() {
    let pages = 0;
    try {
      if (acc.backFrom != null && acc.top != null) {   // head: new ledgers since the last build
        let marker; const min = acc.top;   // same ledger again on purpose (a page cut inside a ledger); dedup by hash
        do { const r = await rpc('account_tx', { account: pool, ledger_index_min: min, ledger_index_max: -1, limit: pageSize, forward: true, ...(marker ? { marker } : {}) });
          take(r.transactions || []); pages++; marker = r.marker; } while (marker && pages < maxPages);
      }
      if (!acc.complete) {   // backfill (resumable)
        let p = 0;
        while (p < maxPages) { const r = await rpc('account_tx', { account: pool, ledger_index_min: -1, ledger_index_max: acc.backFrom != null ? acc.backFrom : -1, limit: pageSize, forward: false, ...(acc.back ? { marker: acc.back } : {}) });
          if (acc.backFrom == null) acc.backFrom = Number(r.ledger_index_max) || -1;   // pin the backfill window: head scans cover everything newer
          take(r.transactions || []); p++; acc.back = r.marker; if (!acc.back) { acc.complete = true; break; } }
      }
      return { rows: [...acc.recs.values()], complete: acc.complete };
    } catch (e) { if (e && e.rpc === 'actNotFound') return { rows: [], complete: true, notFound: true }; return acc.recs.size || acc.scanned ? { rows: [...acc.recs.values()], complete: acc.complete } : null; }
  }
  function clusterStats(complete, paidXah) {   // t2758: null until the scan reached the start of the history (never a partial total)
    let since = null; try { const v = autonomousSince(); since = typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) && Number.isFinite(Date.parse(v)) ? v : null; } catch {}
    if (!complete) return { complete: false, autonomousSince: since, renewed: null, hunts: null, paidXah: null, lastSelfHeal: null };
    const t7 = now() - 7 * 24 * 3600 * 1000, s0 = since ? Date.parse(since) : null;
    return { complete: true, autonomousSince: since, renewed: { total: ops.E.length, d7: ops.E.filter(t => t != null && t >= t7).length }, hunts: ops.R.length, huntsSince: s0 == null ? null : ops.R.filter(t => t != null && t >= s0).length, paidXah,
      lastSelfHeal: ops.heal ? { at: new Date(ops.heal.t).toISOString(), kind: ops.heal.kind } : null };
  }
  async function build() {
    if (!isAddr(pool)) return { ...base(), updatedAt: null, bank: bankOf(null), paid: { allTimeXah: null, hours24Xah: null, allTimeComplete: false, hours24Complete: false }, refunds30d: { count: null, complete: false }, recentPayouts: [], scanned: 0, complete: false };
    const [bal, t] = [await balance(), await txs()], at = new Date(now()).toISOString();
    if (!t) return { ...base(), updatedAt: at, bank: bankOf(bal), paid: { allTimeXah: null, hours24Xah: null, allTimeComplete: false, hours24Complete: false }, refunds30d: { count: null, complete: false }, recentPayouts: [], scanned: 0, complete: false };
    const complete = !!t.complete && !t.notFound, sum = summarizePoolFairPlay(t.rows, { pool, now: now() });
    const h24ok = windowComplete(complete, sum.oldest, sum.since24), d30ok = windowComplete(complete, sum.oldest, sum.since30);
    const all = packAmount(sum.payouts, () => true), h24 = packAmount(sum.payouts, r => r.at && r.at.getTime() >= sum.since24), r30 = packAmount(sum.refunds, r => r.at && r.at.getTime() >= sum.since30);
    const recent = sum.payouts.slice(0, recentLimit).map(r => ({ at: r.at ? r.at.toISOString() : null, address: r.address, short: shortAddr(r.address), xah: xahOf(r.drops), drops: r.drops.toString(), hash: r.hash }));
    return { ...base(), updatedAt: at, bank: bankOf(bal), paid: { allTimeXah: complete ? all.xah : null, hours24Xah: h24ok ? h24.xah : null, allTimeComplete: complete, hours24Complete: h24ok },
      refunds30d: { count: d30ok ? r30.count : null, complete: d30ok }, recentPayouts: recent, scanned: acc.scanned, complete,
      cluster: clusterStats(complete, all.xah) };
  }
  async function snapshot() {
    const t = now(); if (cache && t - cache.t < ttlMs) return cache.v;
    if (!inflight) inflight = build().then(v => { cache = { t: now(), v }; return v; }).finally(() => { inflight = null; });
    return inflight;
  }
  // t2842 zt: per-wallet ledger records for crew stats (analytics wallet rows): tickets in, payouts / refunds out. Ledger facts -> same on every node.
  snapshot.records = () => {
    const out = [];
    for (const row of acc.recs.values()) { const r = classifyPoolPayment(row, pool); if (!r) continue; const tx = body(row);
      out.push({ kind: r.kind, address: r.address, hash: r.hash, drops: r.drops.toString(), at: r.at ? r.at.getTime() : null, sid: sidOfTag(tx.DestinationTag) }); }
    for (const r of tix.values()) out.push({ ...r, drops: r.drops.toString(), at: r.at ? r.at.getTime() : null });
    for (const r of unt.values()) out.push({ ...r, drops: r.drops.toString(), at: r.at ? r.at.getTime() : null });   // t2851 zx: kind 'untagged' (review queue only; every other consumer filters by kind)
    return out.sort((a, b) => (a.at || 0) - (b.at || 0) || (a.hash < b.hash ? -1 : 1));
  };
  snapshot.complete = () => acc.complete;
  return snapshot;
}
// ---- raven-check: a dock on the cluster hunt map (cosmos isRaven on the world the nodes hunt on) ----
export function createRavenCheck({ isDock }) {
  return (address, mode) => isAddr(address) ? { address, hasRaven: !!isDock(address, mode) } : { address, error: 'bad-address' };
}

