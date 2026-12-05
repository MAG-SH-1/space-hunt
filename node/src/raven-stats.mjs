// t2283 (DRAFT, not installed): /api/raven-stats on the cluster nodes — port of DO xahau/history.mjs (same response shape,
// so 3d main.js loadRavenStats works unchanged). Read-only: account_tx of the raven over the node's own JSON-RPC client
// (src/xahau.mjs rpcClient, same URL as session/tickets). No keys, no signing, no writes. Pool = cluster.session.poolAddress (rshunt).
// Tag kinds are the same on DO and the bank hook: (kind<<29)|low, ticket 1, next 2, refund 3, payout 4 (login 5 / roster 6 ignored).
export const RAVEN_STATS_TTL_MS = 5 * 60 * 1000, RAVEN_STATS_ERROR_TTL_MS = 15 * 1000, RAVEN_STATS_PAGE_SIZE = 100, RAVEN_STATS_MAX_PAGES = 6;
const CLASSIC = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const isClassicAddress = a => typeof a === 'string' && CLASSIC.test(a);
const KIND = { 1: 'ticket', 2: 'next', 3: 'refund', 4: 'payout' };
export const kindOfTag = tag => (tag == null || !Number.isFinite(Number(tag))) ? null : KIND[(Number(tag) >>> 29) & 7] || null;
const utf8 = h => { try { return h ? Buffer.from(String(h), 'hex').toString('utf8') : ''; } catch { return ''; } };
// legacy DO memo 'hunt' (pre-tag tx) — read only, same rule as DO memo.mjs huntMemo
function huntMemo(memos) {
  for (const w of memos || []) { const m = w && (w.Memo || w); if (!m) continue;
    const type = utf8(m.MemoType), parts = utf8(m.MemoData).split('|');
    if (type === 'hunt' || ['ticket', 'next', 'refund', 'payout'].includes(parts[0])) return { kind: parts[0] || '', session: parts[1] || '', extra: parts.slice(3).join('|') }; }
  return null;
}
const body = row => (row && (row.tx_json || row.tx)) || row || {};
const metaOf = row => (row && (row.meta || row.metaData)) || {};
const dropsOf = v => (typeof v === 'string' && /^\d+$/.test(v)) ? BigInt(v) : 0n;
export function summarizeRavenTxs(rows, { address, pool = '', dropsPerCoin = '1000000' } = {}) {
  const per = BigInt(dropsPerCoin || '1000000') || 1000000n, z = () => ({ count: 0, drops: 0n, coins: 0 });
  const out = { tickets: z(), next: z(), refunds: z(), payouts: z(), sessions: new Set(), first: null, last: null, txs: [] }, seen = new Set();
  for (const row of rows || []) {
    const tx = body(row), meta = metaOf(row), hash = tx.hash || row.hash;
    if (hash && seen.has(hash)) continue; if (hash) seen.add(hash);
    if (tx.TransactionType !== 'Payment') continue;
    const res = meta.TransactionResult; if (res && res !== 'tesSUCCESS') continue;
    if (row.validated === false) continue;
    const legacy = huntMemo(tx.Memos), tagKind = legacy ? null : kindOfTag(tx.DestinationTag);
    const m = legacy || (tagKind && { kind: tagKind, session: (tagKind === 'ticket' || tagKind === 'next') ? 'tag:' + tx.DestinationTag : '', extra: '' });
    if (!m) continue;
    const amt = dropsOf(meta.delivered_amount ?? meta.DeliveredAmount ?? tx.DeliverMax ?? tx.Amount);
    const outgoing = tx.Account === address, incoming = tx.Destination === address;
    let b = null;
    if ((m.kind === 'ticket' || m.kind === 'next') && outgoing && (!pool || tx.Destination === pool)) b = m.kind === 'next' ? out.next : out.tickets;
    else if (m.kind === 'refund' && incoming && (!pool || tx.Account === pool)) b = out.refunds;
    else if (m.kind === 'payout' && incoming && (!pool || tx.Account === pool)) b = out.payouts;
    if (!b) continue;
    b.count++; b.drops += amt;
    const coins = m.kind === 'payout' && /^\d+$/.test(m.extra) ? Number(m.extra) : Number(amt / per); b.coins += coins;
    if (m.session) out.sessions.add(m.session);
    const date = tx.date != null ? new Date((Number(tx.date) + 946684800) * 1000).toISOString() : (row.close_time_iso || null);
    if (date) { if (!out.first || date < out.first) out.first = date; if (!out.last || date > out.last) out.last = date; }
    out.txs.push({ hash: hash || null, kind: m.kind, session: m.session, drops: amt.toString(), coins, date, ledger: tx.ledger_index ?? row.ledger_index ?? null });
  }
  const xah = d => Number(d) / 1e6, pack = b => ({ count: b.count, drops: b.drops.toString(), xah: xah(b.drops), coins: b.coins });
  const spent = out.tickets.drops + out.next.drops, back = out.refunds.drops + out.payouts.drops;
  out.txs.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return { tickets: pack(out.tickets), next: pack(out.next), refunds: pack(out.refunds), payouts: pack(out.payouts),
    spentDrops: spent.toString(), spentXah: xah(spent), netDrops: (back - spent).toString(), netXah: xah(back) - xah(spent),
    lootWithdrawnCoins: out.payouts.coins, sessions: out.sessions.size, first: out.first, last: out.last, recent: out.txs.slice(0, 12) };
}
const BUSY = new Set(['slowDown', 'tooBusy', 'noCurrent', 'noNetwork']);
export const statsError = e => { const busy = !!(e && (BUSY.has(e.rpc) || /429|slow ?down|too ?busy|quota/i.test(String(e.message || '')))); return { error: busy ? 'ledger-busy' : 'ledger-unavailable', quota: busy }; };
export async function fetchAccountTxs(rpc, address, { pageSize = RAVEN_STATS_PAGE_SIZE, maxPages = RAVEN_STATS_MAX_PAGES } = {}) {
  const rows = []; let marker, pages = 0;
  while (pages < maxPages) {
    let res;
    try { res = await rpc('account_tx', { account: address, ledger_index_min: -1, ledger_index_max: -1, limit: pageSize, forward: false, ...(marker ? { marker } : {}) }); }
    catch (e) { if (e && e.rpc === 'actNotFound') return { rows, complete: true, notFound: true }; throw e; }
    rows.push(...(res.transactions || [])); pages++;
    marker = res.marker; if (!marker) return { rows, complete: true, notFound: false };
  }
  return { rows, complete: false, notFound: false };
}
// rpc = src/xahau.mjs rpcClient(url). maxInflight caps parallel scans per node (players' panels must not load the session RPC).
export function createRavenStats({ rpc, pool, network = 'mainnet', networkId = 21337, dropsPerCoin = '1000000', ttlMs = RAVEN_STATS_TTL_MS, errorTtlMs = RAVEN_STATS_ERROR_TTL_MS, maxInflight = 2, maxCache = 500, now = Date.now } = {}) {
  const cache = new Map(), pending = new Map(); let inflight = 0;
  const stats = { calls: 0, hits: 0, scans: 0, busy: 0, errors: 0 };
  async function ravenStats(address) {
    stats.calls++;
    if (!isClassicAddress(address)) return { ok: false, error: 'bad-address' };
    const hit = cache.get(address); if (hit && now() - hit.t < (hit.v.ok ? ttlMs : errorTtlMs)) { stats.hits++; return hit.v; }
    if (pending.has(address)) return pending.get(address);
    const base = { address, network, networkId, pool: pool || null, source: 'chain:account_tx' };
    if (inflight >= maxInflight) { stats.busy++; return { ok: false, ...base, error: 'ledger-busy', quota: true }; }
    const job = (async () => {
      inflight++; stats.scans++; let v;
      try { const { rows, complete, notFound } = await fetchAccountTxs(rpc, address);
        v = { ok: true, ...base, complete, notFound, scanned: rows.length, at: new Date(now()).toISOString(), ...summarizeRavenTxs(rows, { address, pool, dropsPerCoin }) }; }
      catch (e) { stats.errors++; v = { ok: false, ...base, ...statsError(e) }; }   // never the raw RPC message
      finally { inflight--; pending.delete(address); }
      if (cache.size >= maxCache) cache.delete(cache.keys().next().value);
      cache.set(address, { t: now(), v }); return v;
    })();
    pending.set(address, job); return job;
  }
  ravenStats.stats = stats; return ravenStats;
}
