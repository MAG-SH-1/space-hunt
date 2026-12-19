// t2642 (Lexx 18:43 05.12, captain autonomy rule 23.11): READ-ONLY lease watch on EVERY node (not only the coordinator).
// Why: flow24 (id 15) lost its lease 05.12 18:27 Kyiv after its 06:27 extend slot passed silently; nobody alerted.
// Never signs or submits anything. Extends stay in lease-ops (coordinator = first live, funded node of the shared order, coordMinDrops;
// extendPlan is a threshold, so a missed slot stays due every loop until it lands or the lease is marked dead / doomed / abandoned).
// This module only reports: per live lease the time left, whether it is past its renew slot (overdue), and alerts:
//   LEASE_LOW       a live lease has < lowS (default 6 h) left
//   EXTEND_OVERDUE  a live lease is past its renew slot (renewAtS) by more than graceS (default 30 min) and was not extended
//   NO_FUNDED_COORD the extend payer (coordinator) holds less than coordMinDrops XAH (fees would fail)
//   WALLET_LOW:id   a live node wallet below walletLowDrops (default coordMinDrops, else 3 XAH); ALL_WALLETS_LOW none funded
//   LEASE_MARKED_DEAD a live lease this node will no longer extend (dead mark: hook reject / host refused) - needs a look
//   (t2651) EXTEND_BACKOFF:lid  the hook refused the last E for a transient reason (cap/floor/heartbeat/...), retry pending - look if it repeats
//   (t2651) NODE_LEASE_DOOMED:id a node whose OWN lease is doomed on the ledger (dropped from the payer order)
//   (t2651) LEASE_LOW now fires at < 10 h left (was 6 h; renew slot is 12 h) = one full renewer hop of warning
// New alerts are logged once ('LEASE ALERT ...') and shown in /health.leaseWatch. Pure; no game state, no hash input.
export function leaseVerdict({ rows, now, renewAtS = 43200, lowS = 21600, graceS = 1800 }) {
  const leases = [], alerts = [];
  for (const r of rows) {
    const left = r.hz ? r.hz - now : null, overdue = left != null && left < renewAtS - graceS;
    leases.push({ row: r.row, lid: String(r.lid).slice(0, 8), domain: r.domain || null, leftH: left == null ? null : Math.round(left / 36) / 100, overdue, low: left != null && left < lowS });
    if (left != null && left < lowS) alerts.push('LEASE_LOW:' + String(r.lid).slice(0, 8));
    if (overdue) alerts.push('EXTEND_OVERDUE:' + String(r.lid).slice(0, 8));
  }
  const lefts = leases.map(l => l.leftH).filter(x => x != null);
  return { leases, alerts, minLeftH: lefts.length ? Math.min(...lefts) : null };
}
export class LeaseWatch {
  constructor({ chain, ops, policy = {}, everyMs = 300_000, startDelayMs = 30_000, log = () => {}, nowFn = null } = {}) {
    Object.assign(this, { chain, ops, everyMs, startDelayMs, log });
    this.renewAtS = Math.max(Number(policy.renewAtS) || 0, Number(policy.aheadS) || 0) || 43200;
    this.lowS = Number(policy.leaseLowS) > 0 ? Number(policy.leaseLowS) : 36000;   // t2651 H9: 10 h this.graceS = Number(policy.leaseOverdueGraceS) > 0 ? Number(policy.leaseOverdueGraceS) : 1800;
    this.minDrops = Number(policy.coordMinDrops || 0); this.lowDrops = Number(policy.walletLowDrops) > 0 ? Number(policy.walletLowDrops) : (this.minDrops > 0 ? this.minDrops : 3_000_000); this.nrLowDrops = Number(policy.topUpBelowDrops) > 0 ? Number(policy.topUpBelowDrops) : 1_500_000; this.since = new Map(); this.active = new Set(); this.last = null; this.err = null; this.errAt = null; this.runs = 0;
    this.now = nowFn || (async () => (await this.chain.now()));
  }
  async update() {
    try {
      const now = await this.now(), rows = [];
      for (const r of await this.chain.table()) { let hz = 0; try { hz = await this.chain.prepaid(r.lid); } catch {} rows.push({ row: r.row, lid: r.lid, hz }); }
      const v = leaseVerdict({ rows, now, renewAtS: this.renewAtS, lowS: this.lowS, graceS: this.graceS });
      let coord = null, coordDrops = null, wallets = [], dead = [], extra = {};
      try { if (this.ops) { coord = await this.ops.coordId(); coordDrops = await this.ops.walletDrops(coord);
        let rk = null; try { const ro = this.ops.rosterCached ? await this.ops.rosterCached() : null; if (ro && ro.keys) rk = new Set([...ro.keys, ...(ro.standby || [])].map(k => String(k.pubHex).toUpperCase())); } catch {}
        for (const id of [...this.ops.live()].sort((a, b) => a - b)) { let d = null; try { d = await this.ops.walletDrops(id); } catch {} const isR = rk && this.ops.pubOf ? rk.has(this.ops.pubOf(id) || '') : null;
          wallets.push({ id, xah: d == null ? null : d / 1e6, low: d != null && d < (isR === false ? this.nrLowDrops : this.lowDrops), roster: isR }); }   // t2651: a non-roster wallet is never a payer: low below topUpBelowDrops (1.5 XAH)
        try { if (this.ops.extCoordId) { extra.extendRenewer = await this.ops.extCoordId(); extra.renewerShift = this.ops.lastShift || 0; } } catch {}
        try { if (this.ops.extBackoffStatus) extra.extBackoff = this.ops.extBackoffStatus(); } catch {}
        try { if (this.ops.doomedNodes) extra.doomedNodes = [...(await this.ops.doomedNodes())].map(([id, why]) => ({ id, why })); } catch {}
        try { if (this.ops.extWatchdogStatus) extra.extWatchdog = this.ops.extWatchdogStatus(); } catch {}
        try { if (this.ops.rpcStatus) extra.rpcDegraded = this.ops.rpcStatus(); } catch {}
        dead = [...(this.ops.deadLids || [])].map(l => String(l).slice(0, 8)); } } catch {}
      if (this.minDrops > 0 && coordDrops != null && coordDrops < this.minDrops) v.alerts.push('NO_FUNDED_COORD:' + coord);
      for (const w of wallets) if (w.low) v.alerts.push('WALLET_LOW:' + w.id);
      for (const b of (extra.extBackoff || [])) v.alerts.push('EXTEND_BACKOFF:' + b.lid);
      for (const d of (extra.doomedNodes || [])) v.alerts.push('NODE_LEASE_DOOMED:' + d.id);
      const freshOverdue = new Set(v.leases.filter(l => l.overdue).map(l => l.lid));
      if (extra.extWatchdog && Array.isArray(extra.extWatchdog.overdue)) extra.extWatchdog = { ...extra.extWatchdog, overdue: extra.extWatchdog.overdue.filter(o => freshOverdue.has(o.lid)) };
      for (const o of ((extra.extWatchdog && extra.extWatchdog.overdue) || [])) v.alerts.push('EXTEND_WATCHDOG:' + o.lid);
      for (const r of (extra.rpcDegraded || [])) if (r.doomed) v.alerts.push('NODE_RPC_DOOMED:' + r.node);
      if (wallets.length && wallets.every(w => w.low)) v.alerts.push('ALL_WALLETS_LOW');
      for (const l of v.leases) if (dead.includes(l.lid)) { l.markedDead = true; if (l.leftH != null) v.alerts.push('LEASE_MARKED_DEAD:' + l.lid); }
      const cur = new Set(v.alerts); for (const a of cur) if (!this.since.has(a)) this.since.set(a, new Date().toISOString()); for (const a of [...this.since.keys()]) if (!cur.has(a)) this.since.delete(a);
      for (const a of cur) if (!this.active.has(a)) this.log('LEASE ALERT ' + a + ' (min left ' + v.minLeftH + ' h, coordinator ' + coord + ')');
      for (const a of this.active) if (!cur.has(a)) this.log('lease alert cleared ' + a);
      this.active = cur; this.runs++;
      this.last = { at: new Date().toISOString(), ledgerNow: now, renewAtS: this.renewAtS, lowS: this.lowS, coordinator: coord, coordXah: coordDrops == null ? null : coordDrops / 1e6, wallets, ...extra, ...v, alertsSince: Object.fromEntries([...this.since].filter(([a]) => cur.has(a))), format: 'leaseWatch/2' };
      this.err = null;
    } catch (e) { this.err = String(e && e.message || e).slice(0, 160); this.errAt = new Date().toISOString(); }
    return this.status();
  }
  status() { return { ...(this.last || {}), alerts: this.last ? this.last.alerts : [], runs: this.runs, error: this.err, errorAt: this.errAt }; }
  start() { let stopped = false; this._stop = () => { stopped = true; };
    const go = async () => { if (stopped) return; await this.update(); if (stopped) return; this.timer = setTimeout(go, this.everyMs); this.timer.unref?.(); };
    this.timer = setTimeout(go, this.startDelayMs); this.timer.unref?.(); return this; }
  stop() { if (this._stop) this._stop(); if (this.timer) clearTimeout(this.timer); }
}
