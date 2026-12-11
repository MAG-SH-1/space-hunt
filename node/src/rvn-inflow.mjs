// v0.7.5 companion (node C: OP U, live quote gate, lastPaidEyeAt depth 200, RETRY_LATE_MS 2h).
// t2410: liveIds may be an array or a function; rotation uses live mesh ids when
// coordOrder (still [1,2,3,4,5] in v56) no longer intersects this node's selfId.
// t2420: daily V is scheduled on the Eye T0/EPLEN ledger grid + HookState last_epoch
// (not a 24 h wall clock). Follow-up in a claimed epoch is OP U only.
import { quoteLegs, parsePoolState, AMM_NS, VTX_NS, AMM_DEFAULT, VTX_DEFAULT } from './quote.mjs';

export const POOL_DEFAULT = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
export const EYE_DEFAULT = 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb';
export const FLOOR_DEFAULT = 2;
export const FOLLOW_UP_MS = 8 * 60_000;
export const RETRY_LATE_MS = 2 * 60 * 60_000; // +2 h cap for the single extra U
export const FALLBACK_MS = 3 * 60_000;
export const MIN_DROPS_DEFAULT = 3_000_000;
export const HOUR_UTC_DEFAULT = 0;
export const MINUTE_UTC_DEFAULT = 30;
export const GRACE_MS = 15 * 60_000;
export const TICK_MS = 30_000;
export const SLIP_DEFAULT = 300;
const DAY_MS = 24 * 60 * 60_000;

// Eye HookDefinition 799FDEE1… (verified live 3.12): T0 and EPLEN are the global epoch grid.
export const EPLEN_DEFAULT = 21_600;
export const T0_DEFAULT = 24_304_807;
export const MARGIN_LEDGERS_DEFAULT = 5; // Bank: emit RCLAIM usually lands on parent+1; wait epoch_start+5
export const LEDGER_MS_DEFAULT = 4_100; // 4.1 s/ledger — estimate / sleep only; fire is gated on a re-read ledger
export const EYE_HOOK_HASH = '799FDEE19649874AB6AE8FD049B34666AE6466CD1DB237F973D6EF2C53434B37';
export const EYE_CLAIM_NS = 'B4BAE2E4B562E5BA9CAC764EC393CFBD61F4468D4B553FA538489A001CD4A367';
export const RSHUNT_ACCOUNT_ID20 = '16ACFA2651B9EF858EF52325724F47A553EC68A6';
export const CLAIM_KEY_RSHUNT = '2016ACFA2651B9EF858EF52325724F47A553EC68A60000000000000000000000';

export function buildRvnInvoke({ relayer, pool = POOL_DEFAULT, networkId = 21337, op = 'V' } = {}) {
  const name = Buffer.from('OP').toString('hex').toUpperCase();
  const value = Buffer.from(op).toString('hex').toUpperCase();
  return {
    TransactionType: 'Invoke',
    Account: relayer,
    Destination: pool,
    HookParameters: [{ HookParameter: { HookParameterName: name, HookParameterValue: value } }],
    NetworkID: networkId,
  };
}

export function utcWindow(ts, hourUtc = HOUR_UTC_DEFAULT, minuteUtc = MINUTE_UTC_DEFAULT) {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hourUtc, minuteUtc, 0, 0);
}
export function dayKey(ts, hourUtc = HOUR_UTC_DEFAULT, minuteUtc = MINUTE_UTC_DEFAULT) {
  const open = utcWindow(ts, hourUtc, minuteUtc);
  const start = ts >= open ? open : open - DAY_MS;
  return Math.floor(start / DAY_MS);
}
// Kept as a pure helper (t2410 wall-clock). plan() no longer uses it to schedule daily V.
export function nextDailyAt(now, { lastPaidAt = null, hourUtc = HOUR_UTC_DEFAULT, minuteUtc = MINUTE_UTC_DEFAULT, graceMs = GRACE_MS, alreadyToday = false } = {}) {
  const todayOpen = utcWindow(now, hourUtc, minuteUtc);
  let t = alreadyToday ? todayOpen + DAY_MS : todayOpen;
  if (lastPaidAt) t = Math.max(t, lastPaidAt + DAY_MS + graceMs);
  return t;
}
export function resolveLiveIds(liveIds) {
  const v = typeof liveIds === 'function' ? liveIds() : liveIds;
  return Array.isArray(v) && v.length ? v : null;
}
export function rotateOrder({ coordOrder = [], liveIds = null, dayKey: key = 0 } = {}) {
  const resolved = resolveLiveIds(liveIds);
  const live = resolved && resolved.length ? resolved : coordOrder;
  const seq = [...coordOrder.filter(id => live.includes(id)), ...live.filter(id => !coordOrder.includes(id)).sort((a, b) => a - b)];
  if (!seq.length) return [];
  const n = seq.length, start = ((key % n) + n) % n;
  return [...seq.slice(start), ...seq.slice(0, start)];
}
export function myFallbackDelay(order, selfId, fallbackMs = FALLBACK_MS) {
  const i = order.indexOf(selfId);
  return i < 0 ? null : i * fallbackMs;
}

export function epochOf(ledger, t0 = T0_DEFAULT, eplen = EPLEN_DEFAULT) {
  const L = Number(ledger), T = Number(t0), E = Number(eplen);
  if (!Number.isFinite(L) || !Number.isFinite(T) || !Number.isFinite(E) || E <= 0 || L < T) return null;
  return Math.floor((L - T) / E);
}
export function epochStartOf(epoch, t0 = T0_DEFAULT, eplen = EPLEN_DEFAULT) {
  const e = Number(epoch), T = Number(t0), E = Number(eplen);
  if (!Number.isFinite(e) || e < 0 || !Number.isFinite(T) || !Number.isFinite(E) || E <= 0) return null;
  return T + e * E;
}
export function parseLastEpoch(hookStateDataHex) {
  const h = String(hookStateDataHex || '').replace(/^0x/i, '');
  if (h.length < 8 || /[^0-9a-fA-F]/.test(h)) return null;
  return parseInt(h.slice(0, 8), 16);
}
export function claimStateKeyFromAccountId(accountId20hex) {
  const id = String(accountId20hex || '').replace(/^0x/i, '').toUpperCase();
  if (!/^[0-9A-F]{40}$/.test(id)) return null;
  return ('20' + id + '0000000000000000000000').toUpperCase();
}
export function nextClaimLedger({ lastEpoch, t0 = T0_DEFAULT, eplen = EPLEN_DEFAULT, margin = MARGIN_LEDGERS_DEFAULT } = {}) {
  if (lastEpoch == null || !Number.isFinite(Number(lastEpoch)) || Number(lastEpoch) < 0) return null;
  const start = epochStartOf(Number(lastEpoch) + 1, t0, eplen);
  if (start == null) return null;
  return start + Number(margin);
}
export function canSendDailyV({ lastEpoch, currentLedger, t0 = T0_DEFAULT, eplen = EPLEN_DEFAULT, margin = MARGIN_LEDGERS_DEFAULT } = {}) {
  if (lastEpoch == null || currentLedger == null) return false;
  const epoch = epochOf(currentLedger, t0, eplen);
  if (epoch == null) return false;
  const start = epochStartOf(epoch, t0, eplen);
  return Number(lastEpoch) < epoch && Number(currentLedger) >= start + Number(margin);
}
export function estimateMsUntilLedger(fromLedger, toLedger, now = Date.now(), ledgerMs = LEDGER_MS_DEFAULT) {
  const d = Number(toLedger) - Number(fromLedger);
  if (!Number.isFinite(d) || !Number.isFinite(Number(ledgerMs))) return null;
  return now + Math.max(0, d) * Number(ledgerMs);
}
export function formatKyiv(ms = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const g = t => (parts.find(p => p.type === t) || {}).value;
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}:${g('second')} Kyiv`;
}
export function invokesInEpoch(rows, { epochStart, epochStartMs, pool = POOL_DEFAULT } = {}) {
  return (rows || []).filter(r => {
    if (r.type !== 'Invoke' || r.dest !== pool || (r.op !== 'V' && r.op !== 'U') || r.result !== 'tesSUCCESS') return false;
    if (r.ledger != null && Number.isFinite(Number(r.ledger))) return Number(r.ledger) >= epochStart;
    return r.dateMs && epochStartMs != null && r.dateMs >= epochStartMs;
  }).sort((a, b) => (Number(a.ledger) || 0) - (Number(b.ledger) || 0) || (a.dateMs || 0) - (b.dateMs || 0));
}

function hookOp(tx) {
  const ps = tx.HookParameters || [];
  for (const q of ps) {
    const n = Buffer.from(q.HookParameter?.HookParameterName || '', 'hex').toString('latin1');
    if (n === 'OP') return Buffer.from(q.HookParameter?.HookParameterValue || '', 'hex').toString('latin1');
  }
  return null;
}
function rippleToMs(d) { return d == null ? null : (d + 946684800) * 1000; }
function hexName(h) {
  try { return Buffer.from(String(h || ''), 'hex').toString('latin1'); } catch { return ''; }
}

export class RvnInflow {
  constructor({
    relayer, rpc = null, rpcs = null, pool = POOL_DEFAULT, eye = EYE_DEFAULT, networkId = 21337,
    selfId = null, coordOrder = [], liveIds = null,
    everyMs = DAY_MS, followUpMs = FOLLOW_UP_MS, retryLateMs = RETRY_LATE_MS, fallbackMs = FALLBACK_MS,
    minDrops = MIN_DROPS_DEFAULT, floorRvn = FLOOR_DEFAULT, slip = SLIP_DEFAULT,
    ammAccount = AMM_DEFAULT, vtxAccount = VTX_DEFAULT,
    hourUtc = HOUR_UTC_DEFAULT, minuteUtc = MINUTE_UTC_DEFAULT, graceMs = GRACE_MS,
    tickMs = TICK_MS, log = () => {}, guard = null,
    t0 = T0_DEFAULT, eplen = EPLEN_DEFAULT, marginLedgers = MARGIN_LEDGERS_DEFAULT,
    ledgerMs = LEDGER_MS_DEFAULT, eyeHookHash = EYE_HOOK_HASH, claimNs = EYE_CLAIM_NS,
    claimKey = null,
  } = {}) {
    Object.assign(this, {
      relayer, rpcs, pool, eye, networkId,
      selfId, coordOrder, liveIds, everyMs, followUpMs, retryLateMs, fallbackMs, minDrops, floorRvn, slip,
      ammAccount, vtxAccount,
      hourUtc, minuteUtc, graceMs, tickMs, log, guard,
      t0, eplen, marginLedgers, ledgerMs, eyeHookHash, claimNs, claimKey,
    });
    // t2768 (Lexx 23:06 Kyiv 11.12): RPC failover like evr-caps. rpcs = RpcFailover (configured RPC first, then xahau.network / xahau.org on mainnet):
    // a rate-limited or timed-out endpoint cools down and the call moves to the next one. Without rpcs the single rpc is used as before.
    const single = rpc || (relayer && relayer.rpc) || null;
    this.rpc = this.rpcs ? (m, p) => this.rpcs.call(m, p) : single;
    this.timer = null; this.busy = false; this.lastDailyAt = null; this.lastFollowAt = null; this.nextAt = null;
    this._eyeParamsLive = null;
    this.lastSkipReason = null; this.lastSkipAt = null; this.lastSkipAtKyiv = null;
    this._snap = null;
  }

  invoke(op = 'V') { return buildRvnInvoke({ relayer: this.relayer.address, pool: this.pool, networkId: this.networkId, op }); }

  async walletDrops() {
    if (!this.rpc || !this.relayer?.address) return null;
    const ai = await this.rpc('account_info', { account: this.relayer.address, ledger_index: 'validated' });
    const d = ai?.account_data?.Balance ?? ai?.Balance;
    return d == null ? null : Number(d);
  }
  async funded() {
    const d = await this.walletDrops();
    if (d == null) { this.log('wallet balance unread, skip'); return false; }
    if (d < this.minDrops) { this.log('wallet low', d, '<', this.minDrops, 'skip'); return false; }
    return true;
  }
  async poolRvn() {
    if (!this.rpc) return 0;
    const lines = await this.rpc('account_lines', { account: this.pool, ledger_index: 'validated' });
    const row = (lines.lines || []).find(l => l.currency === 'RVN' && l.account === this.eye);
    return row ? Number(row.balance) : 0;
  }
  async recentPoolTxs(limit = 40) {
    if (!this.rpc) return [];
    const hist = await this.rpc('account_tx', { account: this.pool, ledger_index_min: -1, ledger_index_max: -1, limit, forward: false });
    return (hist.transactions || []).map(it => {
      const t = it.tx || it.tx_json || it, meta = it.meta || it;
      return {
        hash: t.hash || it.hash, type: t.TransactionType, account: t.Account, dest: t.Destination,
        result: meta.TransactionResult, dateMs: rippleToMs(it.date ?? t.date),
        op: hookOp(t),
        ledger: t.ledger_index ?? t.inLedger ?? it.ledger_index ?? it.ledgerIndex ?? null,
      };
    });
  }
  async invokesSince(sinceMs, rows = null) {
    rows = rows || await this.recentPoolTxs(200);
    return rows.filter(r => r.type === 'Invoke' && r.dest === this.pool && (r.op === 'V' || r.op === 'U') && r.result === 'tesSUCCESS' && r.dateMs && r.dateMs >= sinceMs)
      .sort((a, b) => a.dateMs - b.dateMs);
  }
  async alreadyInvokedSince(sinceMs, rows = null) {
    const vs = await this.invokesSince(sinceMs, rows);
    return vs[0] || null;
  }
  // t2242 / 40→200: last Eye Remit can sit behind many later pool txs; default 40 was too shallow.
  async lastPaidEyeAt() {
    const rows = await this.recentPoolTxs(200);
    const hit = rows.find(r => (r.type === 'Remit' || r.type === 'Payment') && r.account === this.eye && r.dest === this.pool && r.result === 'tesSUCCESS' && r.dateMs);
    return hit ? hit.dateMs : null;
  }

  async readPoolState(account, ns, wantLen) {
    const r = await this.rpc('account_namespace', { account, namespace_id: ns, ledger_index: 'validated' });
    return parsePoolState(r.namespace_entries || r.account_objects || [], wantLen);
  }
  async liveQuote(rvn) {
    if (!this.rpc) return { ok: false, why: 'no rpc' };
    const [amm, vtx] = await Promise.all([
      this.readPoolState(this.ammAccount, AMM_NS, 72),
      this.readPoolState(this.vtxAccount, VTX_NS, 128),
    ]);
    return quoteLegs({ amm, vtx, rvn, slip: this.slip });
  }

  async validatedLedger() {
    if (!this.rpc) throw new Error('ledger unread');
    const r = await this.rpc('ledger', { ledger_index: 'validated' });
    const l = (r && r.ledger) || r;
    const idx = Number(l && (l.ledger_index ?? r.ledger_index));
    if (!Number.isFinite(idx)) throw new Error('ledger unread');
    return idx;
  }
  async readEyeDefinition() {
    if (this._eyeParamsLive) return this._eyeParamsLive;
    if (!this.rpc || !this.eyeHookHash) return null;
    try {
      const r = await this.rpc('ledger_entry', { hook_definition: this.eyeHookHash, ledger_index: 'validated' });
      const hd = r?.node || r?.hook_definition || r;
      const out = {};
      for (const p of hd.HookParameters || []) {
        const hp = p.HookParameter || p;
        const name = hexName(hp.HookParameterName);
        const val = hp.HookParameterValue || '';
        if ((name === 'T0' || name === 'EPLEN') && val) out[name] = parseInt(val, 16);
      }
      if (Number.isFinite(out.T0) && Number.isFinite(out.EPLEN) && out.EPLEN > 0) {
        this._eyeParamsLive = { t0: out.T0, eplen: out.EPLEN };
        return this._eyeParamsLive;
      }
    } catch {}
    return null;
  }
  async eyeGrid() {
    const live = await this.readEyeDefinition();
    return { t0: live?.t0 ?? this.t0 ?? T0_DEFAULT, eplen: live?.eplen ?? this.eplen ?? EPLEN_DEFAULT, live: !!live };
  }
  async resolveClaimKey() {
    if (this.claimKey) return String(this.claimKey).toUpperCase();
    if (this.pool === POOL_DEFAULT) return CLAIM_KEY_RSHUNT;
    try {
      const { accountIdOf } = await import('./xahau.mjs');
      const id = Buffer.from(accountIdOf(this.pool)).toString('hex');
      const key = claimStateKeyFromAccountId(id);
      if (key) return key;
    } catch {}
    throw new Error('claim key unread');
  }
  async lastClaimedEpoch() {
    if (!this.rpc) throw new Error('hookstate unread');
    const key = await this.resolveClaimKey();
    const r = await this.rpc('ledger_entry', {
      hook_state: { account: this.eye, key: key.toLowerCase(), namespace_id: this.claimNs },
      ledger_index: 'validated',
    });
    const data = r?.node?.HookStateData || r?.HookStateData;
    const n = parseLastEpoch(data);
    if (n == null) throw new Error('hookstate parse');
    return n;
  }
  async recheckClaimGate(now = Date.now()) {
    let currentLedger;
    try { currentLedger = await this.validatedLedger(); }
    catch { return { ok: false, why: 'ledger unread' }; }
    const grid = await this.eyeGrid();
    const { t0, eplen } = grid;
    const margin = this.marginLedgers;
    let lastEpoch;
    try { lastEpoch = await this.lastClaimedEpoch(); }
    catch { return { ok: false, why: 'hookstate unread', currentLedger }; }
    const epoch = epochOf(currentLedger, t0, eplen);
    const start = epochStartOf(epoch, t0, eplen);
    const earliest = nextClaimLedger({ lastEpoch, t0, eplen, margin });
    const nextAt = earliest != null ? estimateMsUntilLedger(currentLedger, earliest, now, this.ledgerMs) : null;
    if (!canSendDailyV({ lastEpoch, currentLedger, t0, eplen, margin })) {
      const why = lastEpoch >= epoch ? 'already claimed' : (currentLedger < (start ?? 0) + margin ? 'before margin' : 'not yet');
      return { ok: false, why, currentLedger, lastEpoch, epoch, earliest, nextAt, t0, eplen };
    }
    return { ok: true, currentLedger, lastEpoch, epoch, earliest, nextAt, t0, eplen };
  }

  orderFor(ts) { return rotateOrder({ coordOrder: this.coordOrder, liveIds: this.liveIds, dayKey: dayKey(ts, this.hourUtc, this.minuteUtc) }); }
  delayAt(ts) { return myFallbackDelay(this.orderFor(ts), this.selfId, this.fallbackMs); }
  noteSkip(why, now = Date.now()) {
    this.lastSkipReason = why;
    this.lastSkipAt = new Date(now).toISOString();
    this.lastSkipAtKyiv = formatKyiv(now);
  }
  rememberPlan(p) {
    if (!p) return;
    this._snap = {
      currentLedger: p.currentLedger ?? null,
      epoch: p.epoch ?? null,
      lastEpoch: p.lastEpoch ?? null,
      hookStateOk: !!p.hookStateOk,
      alreadyClaimed: !!p.alreadyClaimed,
      epochStart: p.epochStart ?? null,
      nextStart: p.nextStart ?? null,
      nextVLedger: p.earliestVLedger ?? null,
      t0: p.t0 ?? null,
      eplen: p.eplen ?? null,
    };
  }
  status(now = Date.now()) {
    const live = resolveLiveIds(this.liveIds);
    const order = this.orderFor(now);
    const delay = myFallbackDelay(order, this.selfId, this.fallbackMs);
    return {
      on: true, selfId: this.selfId, coordOrder: this.coordOrder, liveIds: live,
      order, delay, nextAt: this.nextAt, lastDailyAt: this.lastDailyAt, lastFollowAt: this.lastFollowAt,
      lastSkipReason: this.lastSkipReason, lastSkipAt: this.lastSkipAt, lastSkipAtKyiv: this.lastSkipAtKyiv,
      rpc: this.rpcs ? this.rpcs.stats() : 'single',   // t2768
      ...(this._snap || { currentLedger: null, epoch: null, lastEpoch: null, hookStateOk: false, alreadyClaimed: false, epochStart: null, nextStart: null, nextVLedger: null, t0: this.t0, eplen: this.eplen }),
    };
  }

  async plan(now = Date.now()) {
    const currentLedger = await this.validatedLedger(); // throw -> tick skips (never fire blind)
    const grid = await this.eyeGrid();
    const { t0, eplen } = grid;
    const margin = this.marginLedgers;
    const epoch = epochOf(currentLedger, t0, eplen);
    const epochStart = epochStartOf(epoch, t0, eplen);
    const nextStart = epochStartOf((epoch ?? 0) + 1, t0, eplen);
    let lastEpoch = null, hookStateOk = false;
    try { lastEpoch = await this.lastClaimedEpoch(); hookStateOk = lastEpoch != null; }
    catch { lastEpoch = null; hookStateOk = false; }
    const alreadyClaimed = hookStateOk && epoch != null && lastEpoch >= epoch;
    const earliestVLedger = hookStateOk ? nextClaimLedger({ lastEpoch, t0, eplen, margin }) : null;
    const epochStartMs = (epochStart != null) ? now - Math.max(0, currentLedger - epochStart) * this.ledgerMs : null;
    const lastPaidAt = await this.lastPaidEyeAt().catch(() => null);
    const rows = await this.recentPoolTxs(200); // read error -> plan throws -> tick skips
    const vs = invokesInEpoch(rows, { epochStart, epochStartMs, pool: this.pool });
    const dailyHit = vs[0] || null;
    const followStart = dailyHit ? (dailyHit.dateMs + this.followUpMs) : null;
    const extraHit = dailyHit ? (vs.find(r => r !== dailyHit && r.dateMs >= followStart) || null) : null;
    const retryLate = dailyHit ? (dailyHit.dateMs + this.retryLateMs) : null;
    const nextDaily = earliestVLedger != null ? estimateMsUntilLedger(currentLedger, earliestVLedger, now, this.ledgerMs) : null;
    const delay = this.delayAt(dailyHit ? followStart || now : (nextDaily ?? now));
    const out = {
      now, currentLedger, t0, eplen, margin, epoch, epochStart, nextStart, lastEpoch, hookStateOk, alreadyClaimed,
      earliestVLedger, lastPaidAt, dailyHit, followStart, extraHit, retryLate, nextDaily, delay,
      windowStart: epochStartMs, todayOpen: utcWindow(now, this.hourUtc, this.minuteUtc),
    };
    this.rememberPlan(out);
    return out;
  }

  async once(why = 'daily') {
    if (!this.relayer || this.busy) return { skipped: true, why: this.busy ? 'busy' : 'no relayer' };
    this.busy = true;
    try {
      if (!(await this.funded())) { this.noteSkip('unfunded'); return { skipped: true, why: 'unfunded' }; }
      const isExtra = why === 'follow-up' || why === 'retry';
      if (!isExtra) {
        // Re-read ledger + HookState immediately before send. 4.1 s/ledger is never the fire gate.
        const rec = await this.recheckClaimGate();
        if (!rec.ok) { this.log('daily V aborted', rec.why, 'ledger', rec.currentLedger, 'lastEpoch', rec.lastEpoch); this.noteSkip(rec.why); return { skipped: true, why: rec.why, ...rec }; }
      }
      if (isExtra) {
        const rvn = await this.poolRvn();
        if (!(rvn >= this.floorRvn)) { this.log(why, 'skip, RVN', rvn, '< floor', this.floorRvn); this.noteSkip('below floor'); return { skipped: true, why: 'below floor', rvn }; }
        let q;
        try { q = await this.liveQuote(rvn); }
        catch (e) { this.log(why, 'quote error, no-fire', String(e.message || e).slice(0, 120)); this.noteSkip('quote error'); return { skipped: true, why: 'quote error', error: String(e.message || e).slice(0, 120) }; }
        if (!q.ok) { this.log(why, 'quote gate skip', q.why); this.noteSkip('quote gate: ' + (q.why || '')); return { skipped: true, why: 'quote gate', quote: q }; }
      }
      const op = isExtra ? 'U' : 'V'; // extras never RCLAIM
      const tx = this.invoke(op);
      const sg = await this.relayer.prepare({ ...tx });
      const r = await this.relayer.submit(sg);
      this.log('rvn inflow', why, op, r.submitted ? (r.engine_result + ' ' + (sg.hash || r.hash || '')) : (r.refused || r.error || 'not submitted'));
      if (r.submitted && r.ok !== false && /^(tes|terQUEUED)/.test(r.engine_result || '')) {
        if (isExtra) this.lastFollowAt = Date.now(); else this.lastDailyAt = Date.now();
      } else {
        this.noteSkip(r.refused || r.error || 'not submitted');
      }
      return { submitted: !!r.submitted, engine_result: r.engine_result, hash: sg.hash || r.hash, refused: r.refused, why, op };
    } catch (e) {
      this.log('rvn inflow error', String(e.message || e).slice(0, 160));
      return { error: String(e.message || e).slice(0, 160), why };
    } finally { this.busy = false; }
  }

  async tick() {
    if (this.busy) return null;
    if (this.guard && !this.guard()) return null;
    let p;
    try { p = await this.plan(); } catch (e) { const why = 'plan error'; this.log('plan error', String(e.message || e).slice(0, 160)); this.noteSkip(why); return null; }
    if (p.delay == null) {
      this.nextAt = p.nextDaily;
      if (!this._loggedOrphan || Date.now() - this._loggedOrphan > 3600_000) {
        this.log('not in rotation, no-fire', 'selfId', this.selfId, 'order', this.orderFor(p.now));
        this._loggedOrphan = Date.now();
      }
      return p;
    }
    const now = p.now;
    if (!p.dailyHit) {
      if (!p.hookStateOk) {
        this.nextAt = p.nextDaily;
        this.noteSkip('hookstate unread', now); // retry happens every tick; /health shows lastSkipReason+time
        if (!this._loggedHs || now - this._loggedHs > 3600_000) {
          this.log('hookstate unread, no daily V');
          this._loggedHs = now;
        }
        return { ...p, skipped: 'hookstate unread' };
      }
      const fireAt = (p.nextDaily ?? now) + p.delay;
      this.nextAt = fireAt;
      if (p.alreadyClaimed) return p; // wait until next epoch; no V, and no U without a seen daily hit
      if (now < fireAt) return p;
      const rec = await this.recheckClaimGate(now);
      if (!rec.ok) {
        this.nextAt = rec.nextAt ?? fireAt;
        return { ...p, skipped: rec.why, recheck: rec };
      }
      return { ...p, ran: await this.once('daily') };
    }
    if (p.extraHit) { this.nextAt = p.nextDaily + (p.delay || 0); return p; }
    // One extra U: earliest +8 min when the live quote is formable; otherwise wait until +2 h and try once if it is.
    const earliest = p.followStart + p.delay;
    const latest = p.retryLate + p.delay;
    this.nextAt = earliest;
    if (now < earliest) return p;
    let rvn = 0;
    try { rvn = await this.poolRvn(); } catch (e) { this.log('poolRvn error, no-fire', String(e.message || e).slice(0, 120)); this.noteSkip('poolRvn error'); return p; }
    if (!(rvn >= this.floorRvn)) { this.nextAt = p.nextDaily + (p.delay || 0); this.noteSkip('below floor'); return { ...p, skipped: 'below floor', rvn }; }
    let q;
    try { q = await this.liveQuote(rvn); }
    catch (e) {
      this.log('quote error, no-fire', String(e.message || e).slice(0, 120));
      this.noteSkip('quote error');
      return { ...p, skipped: 'quote error' };
    }
    if (q.ok) return { ...p, ran: await this.once(now >= latest ? 'retry' : 'follow-up'), quote: q };
    if (now >= latest) { this.nextAt = p.nextDaily + (p.delay || 0); this.noteSkip('quote gate at +2h'); return { ...p, skipped: 'quote gate at +2h', quote: q }; }
    this.nextAt = Math.min(latest, now + this.tickMs);
    this.noteSkip('quote gate, wait');
    return { ...p, skipped: 'quote gate, wait', quote: q };
  }

  start() {
    const loop = () => this.tick().catch(e => this.log('tick error', String(e.message || e).slice(0, 160)));
    this.timer = setInterval(loop, this.tickMs);
    this.timer.unref?.();
    setTimeout(loop, 5_000).unref?.();
    this.log('rvn inflow scheduler on; no boot fire, next tick in 5s', 'selfId', this.selfId, 'liveIds', typeof this.liveIds === 'function' ? 'fn' : this.liveIds);
    return this;
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}
