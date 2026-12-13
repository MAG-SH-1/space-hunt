// t2147 autonomy option 1: node lease policy (pure helpers, used by lease-ops.mjs / autolease.mjs).
//  - host BRAND diversity: at most one lease per brand (registrable domain, e.g. host125.evrnode.fun -> evrnode.fun)
//  - long leases renewed EARLY: extend as many moments as the hook allows (AHD / MXM) once prepaid-until < renewAtS
//  - the FIRST tecHOOK_REJECTED on an extend = lease dead: never re-sent, replacement starts at once (own cap maxReplacePerDay)
//  - host PENALTY: a host whose lease died early (or whose new instance never answered) is skipped for cooldownS, twice = 30 days
//  - DEGRADED mode (lease v4 / roster v6): ledger liveness 'L''V'..ki; fewer than M live roster keys -> 1 signature is enough
import { readFileSync, writeFileSync } from 'node:fs';
const TWO_LEVEL = new Set(['co.uk', 'org.uk', 'com.au', 'net.au', 'co.jp', 'com.br', 'co.nz', 'co.za', 'com.tr', 'com.cn', 'com.sg', 'co.in', 'eu.org']);
export function brandOf(domain) {
  const d = String(domain || '').toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[:/].*$/, '').replace(/\.$/, '');
  if (!d || /^\d+\.\d+\.\d+\.\d+$/.test(d)) return d || null;   // bare IPs: the IP is the brand
  const p = d.split('.'); if (p.length <= 2) return d;
  const last2 = p.slice(-2).join('.'); return TWO_LEVEL.has(last2) ? p.slice(-3).join('.') : last2;
}
// extend size: fill the prepaid window up to AHD (hook bound), at most MXM and policy momMax moments; 0 = not due / no room
export function extendPlan({ hz, now, msz = 3600, ahd = 7200, mxm = 1, renewAtS = 43200, momMax = 24 }) {
  const left = Math.max(0, hz - now); if (hz && left > renewAtS) return { due: false, mom: 0, why: 'not due yet' };
  const room = Math.floor((ahd - left) / msz), mom = Math.max(0, Math.min(room, mxm, momMax));
  return mom >= 1 ? { due: true, mom } : { due: false, mom: 0, why: 'no room under AHD' };
}
// relay result of an extend: the first hook rejection means the lease is gone or the hook will keep refusing it
export function extendVerdict(r) { const e = String((r && (r.engine_result || r.result)) || '');
  if (e === 'tecHOOK_REJECTED') return 'dead'; if (/^tes/.test(e)) return 'ok'; return 'retry'; }
// acquire budgets: growth (fill target) and replacement (a lease died) are counted apart
// t2843 zu (Lexx 03:31 13.12): the daily repl count (maxReplacePerDay) must never stop the refill of a roster slot that is really LOST (planned lease end,
//   dead lease, dead node). allowedFor() = allowed() OR the lost-slot path: lost > 0 (live lease tokens < roster slots, from the ledger table), at most
//   hardCap such A per 24 h (= roster slots, never above maxLeases) and at most 'lost' replacement A per replCoverMs (one A per lost slot, no double A for the same slot).
//   Price ceiling 0.022, hook MXN / PPC / DCP, host filters and the signers' own checks are NOT touched.
export class AcqBudget {
  constructor({ maxAcquirePerDay = 2, maxReplacePerDay = 6, replCoverMs = 20 * 60_000 } = {}) { Object.assign(this, { maxAcquirePerDay, maxReplacePerDay, replCoverMs }); this.log = { grow: [], repl: [], exempt: [] }; }
  count(kind, now = Date.now()) { const d = now - 86400_000; this.log[kind] = (this.log[kind] || []).filter(t => t > d); return this.log[kind].length; }
  k(kind) { return kind === 'repl' && this.maxReplacePerDay > 0 ? 'repl' : 'grow'; }   // maxReplacePerDay 0 = legacy: one shared budget
  allowed(kind, now = Date.now()) { const k = this.k(kind); return this.count(k, now) < (k === 'repl' ? this.maxReplacePerDay : this.maxAcquirePerDay); }
  note(kind, now = Date.now(), { exempt = false } = {}) { this.log[this.k(kind)].push(now); if (exempt) (this.log.exempt ||= []).push(now); }
  // t2843 zu: { ok, via: 'daily' | 'lost-slot', why }
  allowedFor(kind, { lost = 0, hardCap = 0, now = Date.now() } = {}) {
    const k = this.k(kind), n = this.count(k, now), max = k === 'repl' ? this.maxReplacePerDay : this.maxAcquirePerDay;
    if (n < max) return { ok: true, via: 'daily', why: '' };
    if (kind !== 'repl') return { ok: false, via: null, why: 'grow budget ' + n + '/' + max + ' per 24 h (growth never uses the lost-slot path)' };
    const lostN = Math.max(0, Math.floor(Number(lost) || 0)), cap = Math.max(0, Math.floor(Number(hardCap) || 0));
    if (lostN < 1) return { ok: false, via: null, why: 'repl budget ' + n + '/' + max + ' per 24 h and no lost roster slot' };
    const ex = this.count('exempt', now);
    if (ex >= cap) return { ok: false, via: null, why: 'lost-slot hard cap ' + ex + '/' + cap + ' per 24 h (repl budget ' + n + '/' + max + ')' };
    const cov = this.log[k].filter(t => t > now - this.replCoverMs).length;
    if (cov >= lostN) return { ok: false, via: null, why: 'lost slot(s) ' + lostN + ' already covered by ' + cov + ' replacement A in the last ' + Math.round(this.replCoverMs / 60_000) + ' min' };
    return { ok: true, via: 'lost-slot', why: 'repl budget ' + n + '/' + max + ' spent, but ' + lostN + ' roster slot(s) lost (lost-slot A ' + (ex + 1) + '/' + cap + ' per 24 h)' };
  }
}
// host penalties, persisted (survives restarts); a burn = lease lost before minLifeS or a new instance that never came up
export class HostPenalty {
  constructor({ file = null, minLifeS = 7 * 86400, cooldownS = 3 * 86400, banS = 30 * 86400 } = {}) {
    Object.assign(this, { file, minLifeS, cooldownS, banS }); this.m = {};
    if (file) try { this.m = JSON.parse(readFileSync(file, 'utf8')) || {}; } catch {} }
  save() { if (this.file) try { writeFileSync(this.file, JSON.stringify(this.m)); } catch {} }
  noteLoss(host, { leasedAtS = null, nowS = Date.now() / 1000, why = 'lease lost' } = {}) {
    if (leasedAtS !== null && nowS - leasedAtS >= this.minLifeS) return false;   // a long-lived lease that ended is not a burn
    const e = this.m[host] || { burns: [], why: '' }; e.burns = e.burns.filter(t => nowS - t < this.banS); e.burns.push(nowS); e.why = why; this.m[host] = e; this.save(); return true; }
  undoLoss(host) { const e = this.m[host]; if (!e || !e.burns.length) return false; e.burns.pop(); if (!e.burns.length) delete this.m[host]; this.save(); return true; }   // t2651: a dead mark that was undone
  blocked(host, nowS = Date.now() / 1000) { const e = this.m[host]; if (!e) return false; const b = e.burns.filter(t => nowS - t < this.banS);
    return b.length >= 2 || (b.length === 1 && nowS - b[0] < this.cooldownS); }
  score(host, nowS = Date.now() / 1000) { const e = this.m[host]; return e ? e.burns.filter(t => nowS - t < this.banS).length : 0; }
}
// candidate filter for pickHostVia: no second lease on a brand, no blocked host, fewer burns first (stable)
export function hostFilter(hosts, { leasedBrands = [], penalty = null, nowS = Date.now() / 1000 } = {}) {
  const used = new Set(leasedBrands.map(brandOf).filter(Boolean));
  return hosts.filter(h => { const b = brandOf(h.domain || h.host); return !(b && used.has(b)) && !(penalty && penalty.blocked(h.address, nowS)); })
    .map((h, i) => ({ h, i, s: penalty ? penalty.score(h.address, nowS) : 0 })).sort((a, b) => a.s - b.s || a.i - b.i).map(x => x.h);
}
// lease v4 liveness from the ledger: vt = { ki: lastSeenRippleTime } ('L''V'..ki), roster keys, M, LIV
export function degradedState({ vt = {}, roster, now, liv = 3600 }) {
  const live = (roster.keys || []).filter(k => (vt[k.slot] || 0) + liv >= now).map(k => k.slot);
  return { liveK: live.length, live, degraded: live.length < Math.max(1, roster.M || 1), need: live.length < Math.max(1, roster.M || 1) ? 1 : roster.M };
}
// roster v6 pending install target: a dead roster slot (no lease signature for >= DST) without a live pending key
export function pendingTarget({ vt = {}, roster, now, liv = 3600, dst = 7200 }) {
  for (let s = 0; s < 5; s++) {
    const k = (roster.keys || []).find(x => x.slot === s); if (k && (vt[s] || 0) + dst >= now) continue;
    const q = (roster.pending || []).find(x => x.slot === s); if (q && ((vt[0x10 + s] || 0) + liv >= now || q.at + liv >= now)) continue;
    return s; }
  return null;
}
// a freshly installed node counts only after its /health answers with the expected key (else: penalty + replace)
export function standbyVerdict(c, health, { nowMs = Date.now(), verifyMs = 20 * 60_000 } = {}) {
  if (health && c.pub && String(health.pub || '').toUpperCase() === String(c.pub).toUpperCase()) return 'ok';
  if (health && !c.pub && health.pub) return 'ok';
  return nowMs - c.at > verifyMs ? 'failed' : 'wait';
}
