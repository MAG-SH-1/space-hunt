// t2380 step-1 self-healing (captain «да» 03.12 09:15 Kyiv via Lexx; design /workspace/peer-cleanup-design/DESIGN.md). NEW overlay file.
// Pure helpers, no I/O except the small cooldown file:
//  - withoutPeer: settings v+1 without ONE peer (op C, dead-peer cleanup). Deterministic: every signer rebuilds the same digest.
//  - cleanupPolicy: defaults (all overridable by cluster.ops; no settings change needed for the first rollout).
//  - sessionIdle: the strict idle gate for adopting a settings envelope (all nodes restart): no hunt, no seats, no hunters.
//  - acqCap: t2250 swap seats (spare 0 / leaseRows 7 by default = exactly the t2370 behaviour on lease hook v4).
//  - CleanupState: per-node record of the last C this node signed (cooldown; any two M-quorums of the roster intersect,
//    so with every signer refusing a DIFFERENT C inside its cooldown, at most one removal per window is possible cluster-wide).
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
export function withoutPeer(cur, id) {
  return { ...cur, v: (cur.v || 0) + 1, peers: cur.peers.filter(p => p.id !== id) };
}
export function cleanupPolicy(ops = {}) {
  const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return { on: ops.peerCleanup !== false,
    goneMs: n(ops.peerCleanupGoneMs, Math.max(30 * 60_000, n(ops.deadMs, 0))),   // path 1: lease token gone + not on my mesh >= 30 min (never shorter; live deadMs is 10 min)
    silenceMs: n(ops.peerCleanupNms, 6 * 3600_000),                    // path 2: not on my mesh >= 6 h (token may still live: zombie host)
    cooldownMs: n(ops.peerCleanupCooldownMs, 6 * 3600_000),            // one removal per window
    minLive: n(ops.peerCleanupMinLive, 5),                             // live mesh peers left in the new list (never below M)
    aloneMin: n(ops.aloneMin, 3),
    outageCooldownMs: n(ops.peerCleanupOutageCooldownMs, 30 * 60_000) };   // t2838 zr (4): ledger outage (survivor mode) -> one removal per 30 min
}
// strict: a settings envelope is adopted (process exit -> every node restarts) only when no game is running and nobody holds a seat
export function sessionIdle(s) {
  if (!s || typeof s !== 'object') return false;
  if (s.phase === 'hunt' || s.huntPhase === 'hunt' || s.huntPhase === 'extract') return false;
  if (!(Number(s.seats || 0) === 0)) return false;
  if (!(Number(s.hunters || 0) === 0)) return false;
  return true;
}
// t2250 (Lexx/captain, prep 30.11): live target stays maxLeases() (5 + 2 standby = 7). spare (0..2, default 0) lets A take an extra
// token ONLY for a doomed lease that still owns its token. Cap also bounded by hook MXN and leaseRows (default 7 = lease hook v4 NL).
export const HARD_MAX_SPARE = 2, HARD_MAX_OVERLAP = 1;   // t2852 zy: never more than ONE overlap token at a time (a 10th row = SetHook MXN, not done)
export function acqCap({ tokens, doomed, mxn, maxLeases, spare = 0, leaseRows = 7 }) {
  const sp = Math.max(0, Math.min(HARD_MAX_SPARE, Math.floor(Number(spare) || 0))), rows = Math.max(1, Math.floor(Number(leaseRows) || 7));
  const cap = Math.min(mxn || maxLeases, rows, maxLeases + Math.min(sp, HARD_MAX_OVERLAP, Math.max(0, doomed)));
  return { cap, live: tokens - doomed, free: tokens < cap && tokens - doomed < maxLeases };
}
export class CleanupState {
  constructor(file = null) { this.file = file; this.s = { signed: null }; if (file) try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && typeof j === 'object') this.s = { signed: j.signed || null }; } catch {} }
  // cooldown applies to a DIFFERENT removal only (the same proposal may be re-signed after a re-propose)
  coolWhy(digestHex, cooldownMs, now = Date.now()) { const x = this.s.signed; if (!x || x.digest === digestHex) return null;
    return now - x.at < cooldownMs ? 'cleanup cooldown: signed a removal ' + Math.round((now - x.at) / 60_000) + ' min ago (node ' + x.id + ', v' + x.v + ')' : null; }
  note(digestHex, id, v, now = Date.now()) { const x = this.s.signed; if (x && x.digest === digestHex) return; this.s.signed = { digest: digestHex, id, v, at: now }; this.save(); }
  save() { if (!this.file) return; try { writeFileSync(this.file + '.tmp', JSON.stringify(this.s)); renameSync(this.file + '.tmp', this.file); } catch {} }
  status() { return this.s.signed ? { id: this.s.signed.id, v: this.s.signed.v, at: new Date(this.s.signed.at).toISOString() } : null; }
}
// t2380: idle-gated adoption. offer(env): check(env) -> { v } | { why }; idle() true -> adopt(env) now; else keep the newest envelope and
// adopt it at the first idle check (every everyMs). Nothing is written to disk while waiting (a restart re-learns it via catch-up 'lset').
export function idleAdopter({ check, adopt, idle, log = () => {}, everyMs = 15_000 }) {
  const st = { env: null, v: null, since: null, timer: null };
  async function offer(env) {
    const c = await check(env); if (c.why) return 'refused: ' + c.why;
    let isIdle = false; try { isIdle = !!idle(); } catch { isIdle = false; }
    if (isIdle) return adopt(env);
    if (!st.env || c.v > st.v) Object.assign(st, { env, v: c.v, since: st.since || new Date().toISOString() });
    if (!st.timer) { st.timer = setInterval(async () => { let ok = false; try { ok = !!idle(); } catch {} if (!st.env || !ok) return;
      const e = st.env; clearInterval(st.timer); st.timer = null; st.env = null; st.since = null;
      try { log(await adopt(e), '(deferred until idle)'); } catch (er) { log('deferred adopt error', er.message); } }, everyMs); st.timer.unref?.(); }
    return 'deferred v' + c.v + ' until the game is idle';
  }
  return { offer, status: () => (st.env ? { v: st.v, since: st.since } : null), stop: () => { clearInterval(st.timer); st.timer = null; } };
}

// t3040 Item 3: sustained broken Xahau RPC detector (n21-class: online on mesh, valid TLS, rep >= MRP, yet ledger: null / RPC dead).
// Pure: returns string reason when unhealthy, null when healthy, undefined when unknown (old node / missing fields -> never counted).
export function rpcDoomPolicy(ops = {}) {
  const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return {
    on: ops.rpcDoom !== false,
    checks: Math.max(1, Math.floor(n(ops.rpcDoomChecks, 6))),          // 6 distinct bad probes
    holdMs: n(ops.rpcDoomMs, 2 * 3600_000),                            // sustained >= 2 h continuous bad streak
    probeMs: n(ops.rpcProbeMs, 5 * 60_000),                            // min gap / cache between counted probes (5 min)
    exitReads: Math.max(1, Math.floor(n(ops.rpcExitReads, 3))),        // 3 consecutive healthy probes to clear armed doom
    coordDropChecks: Math.max(1, Math.floor(n(ops.rpcCoordDropChecks, 2))), // 2 bad probes -> drop from coordSeq / extCoordId
    maxLagLedgers: Math.max(10, Math.floor(n(ops.rpcMaxLagLedgers, 100))),  // tolerates brief lag like n35 (~26 ledgers)
    minLive: Math.max(1, Math.floor(n(ops.rpcDoomMinLive, cleanupPolicy(ops).minLive))),
  };
}
export function healthRpcBad(h, opts = {}) {
  if (!h || typeof h !== 'object') return undefined;
  const maxLag = Number.isInteger(opts.maxLagLedgers) && opts.maxLagLedgers > 0 ? opts.maxLagLedgers : 100;
  const ref = Number.isInteger(opts.refLedger) ? opts.refLedger : null;
  const lagWhy = led => (ref !== null && Number.isInteger(led) && ref - led > maxLag ? 'ledger lag ' + (ref - led) + ' > ' + maxLag : null);
  if (h.rpc && typeof h.rpc === 'object') {
    if (h.rpc.ok === false) return String(h.rpc.why || 'rpc unhealthy').slice(0, 80);
    if (h.rpc.ok === true) return lagWhy(h.rpc.ledger);
  }
  const hunt = h.api && h.api.hunt && typeof h.api.hunt === 'object' ? h.api.hunt : null;
  if (hunt && 'ledger' in hunt) {
    if (hunt.ledger == null) return 'hunt ledger null';
    if (Number.isInteger(hunt.ledger)) return lagWhy(hunt.ledger);
  }
  const lw = h.leaseWatch && typeof h.leaseWatch === 'object' ? h.leaseWatch : null;
  if (lw && ('ledgerNow' in lw || 'error' in lw)) {
    if (lw.ledgerNow == null && lw.error) return 'leaseWatch rpc error: ' + String(lw.error).slice(0, 60);
    if (Number.isInteger(lw.ledgerNow)) return null;
  }
  return undefined;
}
