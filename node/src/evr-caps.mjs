// t2570: EVR spend caps and alarms from cluster.ops (captain's numbers via Lexx, 05.12.2026).
// Fields (all optional; an absent or non-numeric field takes the approved default below; 0 switches that limit off):
//   leaseAlarmEvrPerDay 1, leaseAlarmEvr30d 25   -> alarm only (log + /health), never blocks
//   rshuntAlarmEvr 100                            -> alarm only
//   rshuntFloorEvr 50                             -> every signer refuses A (acquire) while the pool EVR < floor; E (extend) stays allowed (Lexx 02:37)
//   restorerMaxLeases 9                           -> signer refuses A when the pool already owns >= this many lease tokens
//   restorerCapEvrPerRun 3, restorerCapEvr30d 90  -> enforced by the captain's restorer (restorer-a q2); nodes only show them
// The balance is read by every node (account_lines, cheap). EVR spend (outflows of the pool EVR line in txs the pool sends,
// i.e. lease buys/extends paid by the hook) is scanned by the coordinator only, incrementally, persisted to a small file.
// An unknown balance (no read yet / RPC error) never blocks: a lease guard must not kill a live cluster because the RPC is down.
// t2570r (Lexx 06:06 05.12): the spend scan used to be all-or-nothing (one 'units quota exhausted' from xahau.network threw away every page read,
// so a 30-day backfill of ~15 pages never finished and the totals stayed null) and only the coordinator scanned. Now:
//  - RpcFailover: an endpoint list (xahau.network, xahau.org), a rate-limited endpoint cools down for its own 'retry in ~N ms' and the call moves to the next one;
//  - the scan checkpoints after EVERY page (rows + ledger cursor, persisted), paces pages, resumes next cycle, retries sooner while behind;
//  - every node keeps its own totals (coordinator every cycle, the others every 3rd cycle, staggered), so a coordinator change loses nothing;
//  - partial totals are shown as lower bounds (spendComplete:false); errors and RPC stats are shown in /health; fail-open is unchanged.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

export const EVR_ISSUER = 'rEvernodee8dJLaFsujS6q1EiXvZYmHXr8';
export const CAP_DEFAULTS = Object.freeze({ leaseAlarmEvrPerDay: 1, leaseAlarmEvr30d: 25, restorerCapEvrPerRun: 3, restorerMaxLeases: 9, restorerCapEvr30d: 90, rshuntFloorEvr: 50, rshuntAlarmEvr: 100 });
const DAY = 86400_000, D30 = 30 * DAY;

// ---- RPC failover / backoff (pure, injectable clock and sleep) ----
const NO_RETRY = new Set(['actNotFound', 'lgrNotFound', 'invalidParams', 'invalid_params', 'malformedRequest', 'unknownCmd', 'noPermission']);
export const isRateLimit = e => { const m = String((e && e.message) || e || ''); return /rate ?limit|units quota|quota|too ?many|slow ?down|too ?busy|429/i.test(m) || (e && (e.rpc === 'slowDown' || e.rpc === 'tooBusy')); };
export const retryAfterMs = e => { const m = /retry in ~?(\d+) ?ms/i.exec(String((e && e.message) || e || '')); return m ? Number(m[1]) : null; };
const hostOf = u => { try { return new URL(u).host; } catch { return String(u).slice(0, 40); } };
export class RpcFailover {
  // endpoints: [{ name, call(method, params) }] in preference order. A call is answered by the first endpoint that is not cooling down;
  // rate-limit -> that endpoint cools for its 'retry in ~N ms' (clamped 250 ms..maxCoolMs, default 2 s when the message has none) and the NEXT endpoint is tried at once;
  // other transient errors -> 1 s / 2 s / 4 s cool-down; NO_RETRY errors (actNotFound...) are thrown at once. When every endpoint is cooling the call waits (never past budgetMs) and tries again.
  constructor({ endpoints, maxCoolMs = 15_000, budgetMs = 40_000, maxAttempts = 8, now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
    this.eps = endpoints.map(e => ({ name: e.name, call: e.call, coolUntil: 0, calls: 0, ok: 0, limited: 0, errors: 0, streak: 0, lastError: null }));
    this.maxCoolMs = maxCoolMs; this.budgetMs = budgetMs; this.maxAttempts = maxAttempts; this.now = now; this.sleep = sleep; this.active = 0; this.failovers = 0; this.waitedMs = 0;
  }
  async call(method, params) {
    const t0 = this.now(); let lastErr = null;
    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      const t = this.now(); let i = this.eps.findIndex(e => e.coolUntil <= t);
      if (i < 0) { const next = Math.min(...this.eps.map(e => e.coolUntil)), wait = next - t;
        if (this.now() - t0 + wait > this.budgetMs) break;
        this.waitedMs += wait; await this.sleep(wait); continue; }
      const ep = this.eps[i]; ep.calls++;
      try { const r = await ep.call(method, params); ep.ok++; ep.streak = 0; if (this.active !== i) { this.failovers++; this.active = i; } return r; }
      catch (e) { lastErr = e; if (e && NO_RETRY.has(e.rpc)) throw e; ep.lastError = String((e && e.message) || e).slice(0, 80);
        if (isRateLimit(e)) { ep.limited++; ep.coolUntil = this.now() + Math.min(this.maxCoolMs, Math.max(250, (retryAfterMs(e) ?? 2000) + 100)); }
        else { ep.errors++; ep.streak++; ep.coolUntil = this.now() + Math.min(this.maxCoolMs, 1000 * 2 ** Math.min(ep.streak - 1, 3)); } }
    }
    throw lastErr || new Error('rpc: no endpoint answered');
  }
  stats() { const t = this.now(); return { active: this.eps[this.active] && this.eps[this.active].name, failovers: this.failovers,
    endpoints: this.eps.map(e => ({ name: e.name, calls: e.calls, ok: e.ok, limited: e.limited, errors: e.errors, coolMs: Math.max(0, e.coolUntil - t), lastError: e.lastError })) }; }
}
// build the list from URLs (rpcClient factory injected so this file stays pure)
export function failoverFromUrls(urls, mk, opts = {}) { const seen = new Set(), eps = []; for (const u of urls) { if (!u || seen.has(u)) continue; seen.add(u); eps.push({ name: hostOf(u), call: mk(u) }); } return new RpcFailover({ endpoints: eps, ...opts }); }

export function capsPolicy(ops = {}) {
  const out = {}, src = {};
  for (const [k, d] of Object.entries(CAP_DEFAULTS)) { const v = ops ? ops[k] : undefined;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) { out[k] = v; src[k] = 'settings'; } else { out[k] = d; src[k] = 'default'; } }
  return { ...out, source: src };
}

// pool's EVR holding change in one tx meta (RippleState pool <-> issuer), in EVR; null if the line is not touched
export function evrDelta(meta, pool, issuer = EVR_ISSUER) {
  let d = null;
  for (const n of (meta && meta.AffectedNodes) || []) { const x = n.ModifiedNode || n.CreatedNode || n.DeletedNode; if (!x || x.LedgerEntryType !== 'RippleState') continue;
    const f = x.FinalFields || x.NewFields || {}, p = x.PreviousFields || {}; const cur = (f.Balance && f.Balance.currency) || (p.Balance && p.Balance.currency); if (cur !== 'EVR') continue;
    const lo = f.LowLimit && f.LowLimit.issuer, hi = f.HighLimit && f.HighLimit.issuer; let sign = 0;
    if (lo === pool && hi === issuer) sign = 1; else if (hi === pool && lo === issuer) sign = -1; else continue;
    const after = Number((f.Balance || {}).value || 0), before = n.CreatedNode ? 0 : Number(((p.Balance || f.Balance) || {}).value || 0);
    d = (d || 0) + sign * (after - before); }
  return d;
}

// lease spend rows from account_tx entries: txs SENT by the pool (hook emissions: URITokenBuy / Payment to hosts) that lower its EVR
export function spendRows(txs, pool, issuer = EVR_ISSUER) {
  const rows = [];
  for (const e of txs || []) { const t = e.tx || e.tx_json || {}, m = e.meta || e.metaData || {}; if (m.TransactionResult !== 'tesSUCCESS' || t.Account !== pool) continue;
    const d = evrDelta(m, pool, issuer); if (d === null || !(d < -1e-12)) continue;
    rows.push({ at: ((t.date || 0) + 946684800) * 1000, evr: Math.round(-d * 1e6) / 1e6, type: t.TransactionType, hash: t.hash || e.hash, ledger: t.ledger_index || e.ledger_index }); }
  return rows;
}

export function sumSince(rows, since) { let s = 0; for (const r of rows) if (r.at >= since) s += r.evr; return Math.round(s * 1e6) / 1e6; }

// pure verdict: alarms + whether a new acquire (A) may be signed. Extends (E) are never blocked by the floor.
export function evaluate({ pol, balance, spend24h, spend30d }) {
  const alarms = [];
  if (pol.leaseAlarmEvrPerDay > 0 && spend24h != null && spend24h > pol.leaseAlarmEvrPerDay) alarms.push('LEASE_DAY');
  if (pol.leaseAlarmEvr30d > 0 && spend30d != null && spend30d > pol.leaseAlarmEvr30d) alarms.push('LEASE_30D');
  if (pol.rshuntAlarmEvr > 0 && balance != null && balance < pol.rshuntAlarmEvr) alarms.push('RSHUNT_LOW');
  const floorHit = pol.rshuntFloorEvr > 0 && balance != null && balance < pol.rshuntFloorEvr;
  if (floorHit) alarms.push('RSHUNT_FLOOR');   // separate from RSHUNT_LOW: both fire (and log) when balance < 50
  return { alarms, acquireOk: !floorHit, extendOk: true, leaseOk: !floorHit };
}

export class EvrCaps {
  // rpc: (method, params) => result  (single raw function, as before)  OR  rpcs: RpcFailover (has .call/.stats). isCoord: coordinator scans every cycle; scanAll (default true):
  // the other nodes scan too, every 3rd cycle. startDelayMs staggers the nodes so 9 backfills do not start together. pageGapMs paces account_tx pages.
  constructor({ rpc, rpcs = null, pool, ops = {}, isCoord = async () => false, file = null, everyMs = 600_000, backfillPages = 40, log = () => {}, now = () => Date.now(),
    scanAll = true, startDelayMs = 15_000, pageGapMs = 800, retryMs = 60_000, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
    this.fo = rpcs; this.rpc = rpcs ? (m, p) => rpcs.call(m, p) : rpc; this.pool = pool; this.pol = capsPolicy(ops); this.isCoord = isCoord; this.file = file; this.everyMs = everyMs; this.backfillPages = backfillPages;
    this.scanAll = scanAll && !(ops && ops.evrCapsScanAll === false); this.startDelayMs = startDelayMs; this.pageGapMs = pageGapMs; this.retryMs = retryMs; this.sleep = sleep;
    this.log = log; this.now = now; this.balance = null; this.balanceAt = 0; this.rows = []; this.lastLedger = 0; this.spendAt = 0; this.err = null; this.errAt = 0; this.active = new Set(); this.timer = null;
    this.complete = undefined; this.lastScanTry = 0; this.pagesTotal = 0; this.scanning = false; this.hashes = new Set();
    this.load();
  }
  load() { if (!this.file) return; try { const j = JSON.parse(readFileSync(this.file, 'utf8')); if (Array.isArray(j.rows)) this.rows = j.rows; this.lastLedger = j.lastLedger | 0; this.spendAt = j.at || 0; if (j.complete === false) this.complete = false; } catch {} this.hashes = new Set(this.rows.map(r => r.hash)); }
  save() { if (!this.file) return; try { writeFileSync(this.file + '.tmp', JSON.stringify({ rows: this.rows, lastLedger: this.lastLedger, at: this.spendAt, complete: this.complete !== false })); renameSync(this.file + '.tmp', this.file); } catch (e) { this.log('evr-caps: spend file not written', e.message); } }
  async readBalance() {
    const r = await this.rpc('account_lines', { account: this.pool, peer: EVR_ISSUER, ledger_index: 'validated' });
    const l = (r.lines || []).find(x => x.currency === 'EVR' && x.account === EVR_ISSUER); this.balance = l ? Number(l.balance) : 0; this.balanceAt = this.now(); return this.balance;
  }
  // Incremental, forward account_tx scan. Progress is CHECKPOINTED AFTER EVERY PAGE (rows, ledger cursor, file), so a rate limit / timeout in the middle keeps everything read so far
  // and the next cycle resumes at the cursor (a repeated ledger is de-duplicated by tx hash). Returns normally only when the head was reached; throws after saving otherwise.
  async scanSpend() {
    const cur = Number((await this.rpc('ledger', { ledger_index: 'validated' })).ledger.ledger_index);
    const cutoff = this.now() - D30 - DAY, limitPages = this.lastLedger ? 20 : this.backfillPages;
    let min = this.lastLedger ? this.lastLedger + 1 : Math.max(1, cur - Math.ceil((D30 + DAY) / 3500));   // ~3.5 s per ledger
    if (min > cur) { this.complete = true; this.spendAt = this.now(); this.rows = this.rows.filter(r => r.at >= cutoff); this.save(); return; }
    let pages = 0, marker, seenL = 0; this.complete = false;
    try {
      do { const r = await this.rpc('account_tx', { account: this.pool, ledger_index_min: min, ledger_index_max: cur, forward: true, limit: 200, ...(marker ? { marker } : {}) });
        const txs = r.transactions || [];
        for (const x of spendRows(txs, this.pool)) if (!this.hashes.has(x.hash)) { this.hashes.add(x.hash); this.rows.push(x); }
        for (const e of txs) seenL = Math.max(seenL, Number((e.tx || e.tx_json || {}).ledger_index || e.ledger_index || 0));
        marker = r.marker; pages++; this.pagesTotal++;
        // every ledger below the highest one seen is complete (forward order); at the head everything up to cur is
        this.lastLedger = marker ? Math.max(this.lastLedger, seenL - 1) : cur; this.spendAt = this.now(); this.rows = this.rows.filter(x => x.at >= cutoff); this.save();
        if (marker && pages < limitPages && this.pageGapMs > 0) await this.sleep(this.pageGapMs);
      } while (marker && pages < limitPages);
    } catch (e) { e.pages = pages; throw e; }
    this.complete = !marker; this.save();
  }
  async update() {
    this.lastScanTry = this.now(); let hadErr = false;
    try { await this.readBalance(); this.err = null; } catch (e) { this.err = 'balance: ' + String(e.message || e).slice(0, 100); hadErr = true; }
    try { const coord = await this.isCoord();
      const due = coord || (this.scanAll && (!this.spendAt || this.complete === false || this.now() - this.spendAt >= 2.5 * this.everyMs));   // others: every ~3rd cycle, or at once while behind
      if (due) { if (!this.scanning) { this.scanning = true; try { await this.scanSpend(); } finally { this.scanning = false; } } } }
    catch (e) { this.err = (this.err ? this.err + '; ' : '') + 'spend: ' + String(e.message || e).slice(0, 100) + (e.pages ? ' (kept ' + e.pages + ' page(s), resumes at ledger ' + (this.lastLedger + 1) + ')' : ''); hadErr = true; }
    if (hadErr) { this.errAt = this.now(); this.errStreak = (this.errStreak || 0) + 1; } else this.errStreak = 0;
    this.noteAlarms(); return this.status();
  }
  spend() { const n = this.now(), fresh = this.spendAt && n - this.spendAt < Math.max(3 * this.everyMs, 3600_000);
    return fresh ? { spend24h: sumSince(this.rows, n - DAY), spend30d: sumSince(this.rows, n - D30) } : { spend24h: null, spend30d: null }; }
  verdict() { return evaluate({ pol: this.pol, balance: this.balanceFresh() ? this.balance : null, ...this.spend() }); }
  balanceFresh() { return this.balance != null && this.now() - this.balanceAt < Math.max(3 * this.everyMs, 3600_000); }
  noteAlarms() { const v = this.verdict(), s = this.spend(), now = new Set(v.alarms);
    const txt = { LEASE_DAY: () => 'lease spend 24h ' + s.spend24h + ' EVR > ' + this.pol.leaseAlarmEvrPerDay, LEASE_30D: () => 'lease spend 30d ' + s.spend30d + ' EVR > ' + this.pol.leaseAlarmEvr30d,
      RSHUNT_LOW: () => 'pool EVR ' + this.balance + ' < alarm ' + this.pol.rshuntAlarmEvr, RSHUNT_FLOOR: () => 'pool EVR ' + this.balance + ' < floor ' + this.pol.rshuntFloorEvr + ' -> no new lease (A); extends (E) still allowed' };
    for (const a of now) if (!this.active.has(a)) this.log('EVR ALARM ' + a + ': ' + txt[a]());
    for (const a of this.active) if (!now.has(a)) this.log('EVR alarm cleared ' + a);
    this.active = now; }
  // lease-ops guard (sync, cached). Floor blocks A only; E always ok from this path (Lexx 02:37).
  leaseGuard(kind) { const v = this.verdict(); if (kind === 'A' && !v.acquireOk) return { ok: false, why: 'pool EVR ' + this.balance + ' below rshuntFloorEvr ' + this.pol.rshuntFloorEvr + ' (no A)' }; return { ok: true }; }
  maxLeasesGuard(tokens) { const m = this.pol.restorerMaxLeases; if (m > 0 && tokens >= m) return { ok: false, why: 'restorerMaxLeases ' + m + ' reached (' + tokens + ' lease tokens)' }; return { ok: true }; }
  status() { const v = this.verdict(), s = this.spend(), { source, ...caps } = this.pol;
    return { caps, source, balanceEvr: this.balance, balanceAt: this.balanceAt ? new Date(this.balanceAt).toISOString() : null, ...s, spendAt: this.spendAt ? new Date(this.spendAt).toISOString() : null,
      spendComplete: this.complete !== false, spendRows30d: this.rows.filter(r => r.at >= this.now() - D30).length, scanLedger: this.lastLedger || null, alarms: v.alarms, acquireOk: v.acquireOk, extendOk: v.extendOk, leaseOk: v.leaseOk,
      restorerCaps: 'enforced by restorer-a q2', error: this.err, errorAt: this.errAt ? new Date(this.errAt).toISOString() : null, rpc: this.fo ? this.fo.stats() : null }; }
  // next run: soon (retryMs) while the scan is behind or the last cycle failed, otherwise every everyMs; non-coordinator nodes only scan every 3rd cycle (see update)
  nextDelay() { return (this.complete === false || this.err) ? Math.min(this.retryMs * 2 ** Math.min(Math.max((this.errStreak || 1) - 1, 0), 3), this.everyMs) : this.everyMs; }
  start() { let stopped = false; this._stop = () => { stopped = true; };
    const go = async () => { if (stopped) return; try { await this.update(); } catch (e) { this.log('evr-caps error', e.message); } if (stopped) return; this.timer = setTimeout(go, this.nextDelay()); this.timer.unref?.(); };
    this.timer = setTimeout(go, this.startDelayMs); this.timer.unref?.(); return this; }
  stop() { if (this._stop) this._stop(); if (this.timer) clearTimeout(this.timer); }
}
