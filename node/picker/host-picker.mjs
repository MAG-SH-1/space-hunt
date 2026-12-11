// Host picker (runs on the cluster LEADER only). Picks Evernode hosts for new leases, then the leader builds a
// majority-signed lease command (LOP 'A') for the lease hook v2, which re-checks everything on chain.
//  - filter: active, registered, free instance slot, version >= MVR, reputation >= MRP, fresh heartbeat
//  - price: live market average of healthy hosts (trimmed mean) x mult, never above the base ceiling hardCap (ops.hardCap 0.011)
//  - t2764 escalation: no healthy host at the base ceiling -> ceiling steps up to min(2 x hardCap, 0.022, hook PPC), cheapest host first
//  - diversity: different countries first, max per country (= lease hook CPC)
//  - cooldown: a host that rejected us is skipped for cooldownMs
//  - reasons: read from the ledger (tx meta HookExecutions[].HookReturnString, TransactionResult, host evnAcquireError memo)
//  - REJECT_STREAK alert after N rejections in a row; auto-reset on the next pick() so search continues (per-host cooldown stays)
const verNum = v => String(v || '0.0.0').split('.').map(x => parseInt(x, 10) || 0).reduce((a, x) => a * 1000 + x, 0);
export const hexToText = h => { try { return Buffer.from(h, 'hex').toString('utf8').replace(/\0+$/, ''); } catch { return ''; } };

export function normalize(h) {
  return {
    address: h.address, country: (h.countryCode || '').toUpperCase().slice(0, 2), active: h.active !== false,
    max: +h.maxInstances || 0, used: +h.activeInstances || 0, heartbeat: +h.lastHeartbeatIndex || 0,
    version: h.version || '0.0.0', reputation: +h.hostReputation || 0, price: Number(h.leaseAmount),
    registered: !!h.uriTokenId || h.registered === true,
    // t1980u: evernode.app /api/hosts fields; verified = trawler-verified evrPanel (signature + known API/Docker hashes)
    verified: Number(h.verifiedEvrPanel) === 1, domain: h.domain || '', asn: +h.asnNumber || 0,
  };
}
export function marketAverage(hosts, trim = 0.1) {
  const p = hosts.map(h => h.price).filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!p.length) return null;
  const k = Math.floor(p.length * trim), s = p.slice(k, p.length - k || undefined);
  return { mean: s.reduce((a, x) => a + x, 0) / s.length, median: p[Math.floor(p.length / 2)], n: p.length };
}
// t2764: absolute lease price ceiling in code (EVR per moment = 1 h). Not raisable by settings; the lease hook PPC caps it on chain too.
export const HARD_MAX_EVR = 0.022;
export function ceilingSteps(base, max, n = 4) {
  const mu = x => Math.round(x * 1e6), b = mu(Math.min(base, max)), m = mu(Math.min(max, HARD_MAX_EVR)), k = Math.max(1, Math.floor(n) || 1);
  if (!(b > 0)) return []; if (!(m > b)) return [b / 1e6];
  const out = [b / 1e6]; for (let i = 1; i <= k; i++) out.push(mu(b / 1e6 + (m - b) / 1e6 * i / k) / 1e6); out[out.length - 1] = m / 1e6; return out;
}
export class HostPicker {
  constructor(o = {}) {
    Object.assign(this, { minVersion: '1.0.0', minReputation: 200, hbWindowS: 7200, hardCap: 0.011, avgMult: 1.5, maxPerCountry: 1, preferVerified: true, maxPerAsn: 2,
      cooldownMs: 6 * 3600e3, maxStreak: 3, signals: null, node: null, escSteps: 4 }, o);
    // t2764 (captain 22:57 Kyiv 11.12): base ceiling = hardCap (ops.hardCap, 0.011); if no healthy host fits, the ceiling rises in escSteps
    // equal steps up to hardMax = min(2 x hardCap, HARD_MAX_EVR 0.022) and NEVER above (also never above the live lease hook PPC, see pick()).
    this.hardMax = Math.min(HARD_MAX_EVR, 2 * this.hardCap, Number(o.hardMax) > 0 ? Number(o.hardMax) : Infinity); this.hardCap = Math.min(this.hardCap, this.hardMax);
    this.cooldown = new Map(); this.streak = 0; this.stopped = false; this.history = [];
  }
  // t2764: the ceilings tried in order (micro-EVR rounded); cap = min(hardMax, hook PPC) when the PPC is known
  ceilings(ppc) { return ceilingSteps(this.hardCap, Math.min(this.hardMax, Number(ppc) > 0 ? Number(ppc) : Infinity), this.escSteps); }
  why(h, nowS, nowMs, used, cap = this.hardMax) {
    if (!h.registered) return 'not registered'; if (!h.active) return 'inactive';
    if (h.max - h.used <= 0) return 'no free slot';
    if (verNum(h.version) < verNum(this.minVersion)) return 'old version';
    if (h.reputation < this.minReputation) return 'low reputation';
    if (nowS - h.heartbeat > this.hbWindowS) return 'stale heartbeat';
    if (!(h.price > 0)) return 'no price'; if (h.price > cap + 1e-12) return 'above hard cap';
    if ((this.cooldown.get(h.address) || 0) > nowMs) return 'cooldown';
    if (used.has(h.address)) return 'already leased';
    return null;
  }
  pick(rawHosts, { want = 5, nowS = Math.floor(Date.now() / 1000), nowMs = Date.now(), leased = [], ppc = null, minStep = 0 } = {}) {
    if (this.stopped) {   // t2219: do not stay stopped forever; cooldown still skips the rejected hosts
      this.reset();
    }
    const used = new Set(leased.map(l => l.address));
    const hosts = rawHosts.map(normalize);
    const steps = this.ceilings(ppc), top = steps[steps.length - 1], base = steps[0];
    const reasons = {}; const all = [];
    for (const h of hosts) { const r = this.why(h, nowS, nowMs, used, top); if (r) reasons[r] = (reasons[r] || 0) + 1; else all.push(h); }
    const ok = all.filter(h => h.price <= base + 1e-12); if (all.length > ok.length) reasons['above base ceiling'] = all.length - ok.length;
    const perC = new Map(leased.map(l => [l.country, 0])); for (const l of leased) perC.set(l.country, (perC.get(l.country) || 0) + 1);
    const diverse = pool => { const picks = [], pc = new Map(perC), perA = new Map();   // provider (ASN) diversity: evernode.app shows many hosts on a few ASNs (OVH, Hetzner)
      for (const h of pool) { if (picks.length >= want) break; if ((pc.get(h.country) || 0) >= this.maxPerCountry) continue; if (h.asn && (perA.get(h.asn) || 0) >= this.maxPerAsn) continue;
        picks.push(h); pc.set(h.country, (pc.get(h.country) || 0) + 1); if (h.asn) perA.set(h.asn, (perA.get(h.asn) || 0) + 1); }
      return picks; };
    const esc = { ceilings: steps, ppc: Number(ppc) > 0 ? Number(ppc) : null };
    // t2764: escalation. Base step (0) = the original rule below; steps 1.. = every healthy host up to that ceiling, cheapest first.
    if (minStep > 0) for (let i = minStep; i < steps.length; i++) {
      const c = steps[i], pool = all.filter(h => h.price <= c + 1e-12).sort((a, b) => a.price - b.price || (b.verified - a.verified) || b.reputation - a.reputation || a.address.localeCompare(b.address));
      const picks = diverse(pool); if (picks.length) return { picks, limit: c, ceiling: c, step: i, escalated: true, ...esc, market: marketAverage(all), eligible: pool.length, verifiedEligible: pool.filter(h => h.verified).length, verifiedPicked: picks.filter(h => h.verified).length, reasons };
    }
    if (minStep > 0) return { picks: [], limit: top, ceiling: top, step: steps.length - 1, escalated: true, ...esc, market: marketAverage(all), eligible: 0, verifiedEligible: 0, verifiedPicked: 0, reasons };
    const mkt = marketAverage(ok);
    const limit = mkt ? Math.min(base, mkt.mean * this.avgMult) : base;
    // t1980u: verified evrPanel hosts are preferred and only bound by the hard cap (= lease hook PPC); standard hosts keep the market limit
    const pool = ok.filter(h => h.price <= limit || (this.preferVerified && h.verified && h.price <= base));
    reasons['above market limit'] = ok.length - pool.length;
    pool.sort((a, b) => (this.preferVerified ? (b.verified - a.verified) : 0) || b.reputation - a.reputation || a.price - b.price || (b.max - b.used) - (a.max - a.used) || (b.heartbeat - a.heartbeat) || a.address.localeCompare(b.address));
    const picks = diverse(pool);
    if (!picks.length && steps.length > 1) return this.pick(rawHosts, { want, nowS, nowMs, leased, ppc, minStep: 1 });   // t2764: nothing fits at the base ceiling -> escalate
    return { picks, limit, ceiling: base, step: 0, escalated: false, ...esc, market: mkt, eligible: pool.length, verifiedEligible: pool.filter(h => h.verified).length, verifiedPicked: picks.filter(h => h.verified).length, reasons };
  }
  // Ledger tx (with meta) of our acquire attempt -> {ok, reason}
  static readOutcome(tx) {
    const meta = tx.meta || tx.metaData || {};
    const res = meta.TransactionResult || tx.engine_result;
    const execs = (meta.HookExecutions || []).map(x => x.HookExecution || x);
    const rb = execs.find(e => Number(e.HookResult) === 2 || Number(e.HookResult) === 1);   // 1 = rollback, 3 = accept
    const memo = (tx.Memos || []).map(m => m.Memo).find(m => /evnAcquireError|evnAcquireRef/.test(hexToText(m.MemoType || '')));
    if (res && res !== 'tesSUCCESS') return { ok: false, reason: `${res}${rb ? ': ' + hexToText(rb.HookReturnString || '') : ''}`, hook: rb ? rb.HookAccount : null };
    if (memo && /Error/.test(hexToText(memo.MemoType))) return { ok: false, reason: 'host: ' + hexToText(memo.MemoData || '') };
    return { ok: true, reason: 'tesSUCCESS' };
  }
  record(host, outcome, nowMs = Date.now()) {
    this.history.push({ host: host.address || host, ...outcome, at: nowMs });
    if (outcome.ok) { this.streak = 0; return { ok: true }; }
    this.cooldown.set(host.address || host, nowMs + this.cooldownMs); this.streak++;
    if (this.streak >= this.maxStreak && !this.stopped) {
      this.stopped = true;
      if (this.signals && this.node) this.signals.emit(this.node, 'REJECT_STREAK', { n: this.streak, reason: outcome.reason });
      return { ok: false, stopped: true };
    }
    return { ok: false };
  }
  reset() { this.stopped = false; this.streak = 0; }
}

// t1980u: host list source. Prefer evernode.app (has verifiedEvrPanel / domain / ASN); fall back to the standard list (onledger / registry)
// when the site is down or returns nothing. The lease hook re-checks registry, price and slots on chain either way.
export async function fetchHosts({ standard, evernodeApp = 'https://evernode.app/api/hosts', timeoutMs = 15000, fetchImpl = fetch } = {}) {
  try {
    const all = []; let offset = 0;
    for (let page = 0; page < 30; page++) {
      const r = await fetchImpl(`${evernodeApp}?limit=500&offset=${offset}`, { signal: AbortSignal.timeout(timeoutMs) });
      const j = await r.json(); if (!j || !Array.isArray(j.hosts)) throw new Error('bad evernode.app reply');
      all.push(...j.hosts); if (!j.hasMore || !j.hosts.length) break; offset += j.hosts.length;
    }
    if (all.length) return { source: 'evernode.app', hosts: all };
    throw new Error('evernode.app returned no hosts');
  } catch (e) {
    if (!standard) throw e;
    return { source: 'standard', fallbackReason: String(e.message || e), hosts: await standard() };
  }
}
