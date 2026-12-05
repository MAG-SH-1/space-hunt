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
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

export const EVR_ISSUER = 'rEvernodee8dJLaFsujS6q1EiXvZYmHXr8';
export const CAP_DEFAULTS = Object.freeze({ leaseAlarmEvrPerDay: 1, leaseAlarmEvr30d: 25, restorerCapEvrPerRun: 3, restorerMaxLeases: 9, restorerCapEvr30d: 90, rshuntFloorEvr: 50, rshuntAlarmEvr: 100 });
const DAY = 86400_000, D30 = 30 * DAY;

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
  constructor({ rpc, pool, ops = {}, isCoord = async () => false, file = null, everyMs = 600_000, backfillPages = 40, log = () => {}, now = () => Date.now() }) {
    this.rpc = rpc; this.pool = pool; this.pol = capsPolicy(ops); this.isCoord = isCoord; this.file = file; this.everyMs = everyMs; this.backfillPages = backfillPages;
    this.log = log; this.now = now; this.balance = null; this.balanceAt = 0; this.rows = []; this.lastLedger = 0; this.spendAt = 0; this.err = null; this.active = new Set(); this.timer = null;
    this.load();
  }
  load() { if (!this.file) return; try { const j = JSON.parse(readFileSync(this.file, 'utf8')); if (Array.isArray(j.rows)) this.rows = j.rows; this.lastLedger = j.lastLedger | 0; this.spendAt = j.at || 0; } catch {} }
  save() { if (!this.file) return; try { writeFileSync(this.file + '.tmp', JSON.stringify({ rows: this.rows, lastLedger: this.lastLedger, at: this.spendAt })); renameSync(this.file + '.tmp', this.file); } catch (e) { this.log('evr-caps: spend file not written', e.message); } }
  async readBalance() {
    const r = await this.rpc('account_lines', { account: this.pool, peer: EVR_ISSUER, ledger_index: 'validated' });
    const l = (r.lines || []).find(x => x.currency === 'EVR' && x.account === EVR_ISSUER); this.balance = l ? Number(l.balance) : 0; this.balanceAt = this.now(); return this.balance;
  }
  async scanSpend() {
    const cur = Number((await this.rpc('ledger', { ledger_index: 'validated' })).ledger.ledger_index);
    let min = this.lastLedger ? this.lastLedger + 1 : -1, pages = 0, marker, seenL = 0, add = [];
    const limitPages = this.lastLedger ? 20 : this.backfillPages; const cutoff = this.now() - D30 - DAY;
    if (!this.lastLedger) min = Math.max(1, cur - Math.ceil((D30 + DAY) / 3500));   // ~3.5 s per ledger
    do { const r = await this.rpc('account_tx', { account: this.pool, ledger_index_min: min, ledger_index_max: cur, forward: true, limit: 200, ...(marker ? { marker } : {}) });
      add = add.concat(spendRows(r.transactions || [], this.pool)); for (const e of r.transactions || []) seenL = Math.max(seenL, Number((e.tx || e.tx_json || {}).ledger_index || e.ledger_index || 0)); marker = r.marker; pages++; } while (marker && pages < limitPages);
    // incomplete page run (more pages left): resume next time from the last FULL ledger seen (seenL - 1 may repeat, rows are de-duplicated by hash)
    const maxL = marker ? Math.max(this.lastLedger, seenL - 1) : cur;
    const seen = new Set(this.rows.map(r => r.hash)); for (const r of add) if (!seen.has(r.hash)) this.rows.push(r);
    this.rows = this.rows.filter(r => r.at >= cutoff); this.lastLedger = maxL; this.complete = !marker; this.spendAt = this.now(); this.save();
  }
  async update() {
    try { await this.readBalance(); this.err = null; } catch (e) { this.err = 'balance: ' + String(e.message || e).slice(0, 100); }
    try { if (await this.isCoord()) await this.scanSpend(); } catch (e) { this.err = (this.err ? this.err + '; ' : '') + 'spend: ' + String(e.message || e).slice(0, 100); }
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
      spendComplete: this.complete !== false, spendRows30d: this.rows.filter(r => r.at >= this.now() - D30).length, alarms: v.alarms, acquireOk: v.acquireOk, extendOk: v.extendOk, leaseOk: v.leaseOk, restorerCaps: 'enforced by restorer-a q2', error: this.err }; }
  start() { const go = () => this.update().catch(e => this.log('evr-caps error', e.message)); setTimeout(go, 15_000).unref?.(); this.timer = setInterval(go, this.everyMs); this.timer.unref?.(); return this; }
  stop() { if (this.timer) clearInterval(this.timer); }
}
