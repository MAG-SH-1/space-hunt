// t1994u/t1995u: cluster LEASE + ROSTER ops signed by the node majority (lease hook v2 LOP 'A'/'E', roster hook v2 OP 'N').
// Every op: the coordinator proposes; EVERY node re-checks it against its OWN ledger view and signs the hook digest with its node key
// (ed25519, the roster key itself); the coordinator collects >= M valid signatures (M = the roster's on-ledger threshold) and its
// relayer builds the Invoke. Submission keeps the Relayer guards (this build refuses mainnet submission; enabling it is a separate
// change that needs the captain's «да»). Top-up (roster hook F) needs no signature and stays in node-funder.mjs.
//   E extend : any lease of our table whose prepaid-until is closer than aheadS -> MOM 1 (<= MXM, AHD, PPC, DCP pre-checked)
//   A acquire: fewer leases than target -> pickHost() (verified evrPanel first) -> encrypted memo, followers rebuild it (verifyAcquire)
//   N rotate : a roster slot whose node has been unreachable >= deadMs (or an empty slot) gets a live cluster peer that is not in the
//              roster; one change per run (the hook rate-limits to 1 per RLT). Never removes the last key, never lowers n below M.
//   S settings: a probed standby from settings.candidates is added as a peer (v+1); >= M signatures make a settings envelope that every
//              member adopts (onEnvelope -> write + restart) and that is pushed to the standby (push -> POST /join).
import { createHash } from 'node:crypto';
import { readFileSync as rdF, writeFileSync as wrF, renameSync as mvF } from 'node:fs';   // t2228: in-flight A survives a settings restart
import { sign as edSign, verify as edVerify, createPublicKey } from 'node:crypto';
import * as BL from './bootstrap-lease.mjs';
import { proposeAcquire, verifyAcquire } from './lease-crypto.mjs';
import { accountIdOf } from './xahau.mjs';
import { settingsDigest, withNewPeer, verifyEnvelope, settingsWhy, peerDropWhy, sGuardWhy } from './cluster-settings.mjs';
import { replyInfo, uploadBundle, newRequirement, EVT_KEY, hostExcluded, EXCLUDE_HOSTS } from './autolease.mjs';
import { HARD_MAX_EVR } from '../picker/host-picker.mjs';   // t2764
import { addressOfId, addressOfPub } from './xahau.mjs';
import { LinkWatch } from './link-watch.mjs';
import { healthTlsBad } from './host-tls.mjs';   // t2836   // t2247 link-stability rule
import { brandOf, extendPlan, extendVerdict, AcqBudget, HostPenalty, hostFilter, degradedState, pendingTarget, standbyVerdict } from './autonomy-policy.mjs';   // t2147 autonomy
import { withoutPeer, cleanupPolicy, acqCap, CleanupState, healthRpcBad, rpcDoomPolicy } from './selfheal-policy.mjs';   // t2380 + t3040 Item 3
export { acqCap, HARD_MAX_SPARE } from './selfheal-policy.mjs';   // t2250 tests import it from here
const GOV = addressOfId(Buffer.from('77C6E707430AC26716121F50539634E4024FB457', 'hex')), GNS = '01EAF09326B4911554384121FF56FA8FECC215FDDE2EC35D9E59F2C53EC665A0';
const sha512h = b => createHash('sha512').update(b).digest().subarray(0, 32);
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const hexU = b => Buffer.from(b).toString('hex').toUpperCase();
const P = (n, v) => ({ HookParameter: { HookParameterName: hexU(Buffer.from(n)), HookParameterValue: String(v).toUpperCase() } });
export function edPubKeyObject(pubHex) { const raw = Buffer.from(String(pubHex).replace(/^ED/i, ''), 'hex'); return createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]), format: 'der', type: 'spki' }); }
export const standbyDigest = (pool20, sslot, newKeyHex, ctr) => sha512h(Buffer.concat([Buffer.from('SHEVR-STBY1'), pool20, Buffer.from([0x10 + sslot]), newKeyHex ? Buffer.from(newKeyHex, 'hex') : Buffer.alloc(33), u32(ctr)]));
export const rosterDigest = (pool20, slot, newKeyHex, epoch) => sha512h(Buffer.concat([Buffer.from('SHEVR-ROSTER1'), pool20, Buffer.from([slot]), newKeyHex ? Buffer.from(newKeyHex, 'hex') : Buffer.alloc(33), u32(epoch)]));
// t2147 roster v6: pending key install digest (degraded mode, 1 signature)
// t2560 mini-B: cancel of a pending restore request Q1 by the live cluster (lease v5q QOP 'C'): >= M roster signatures over this digest
export const qCancelDigest = (pool20, t1) => sha512h(Buffer.concat([Buffer.from('SHEVR-LEASEQC'), pool20, u32(t1)]));
export function qCancelInvoke({ pool, relayer, sigs }) {
  const P = (n, v) => ({ HookParameter: { HookParameterName: Buffer.from(n).toString('hex').toUpperCase(), HookParameterValue: v } });
  const roster = sigs.filter(s => Number.isInteger(s.index) && s.index >= 0 && s.index < 5).slice(0, 5);   // hook counts roster keys 0..4 only
  return { TransactionType: 'Invoke', Account: relayer, Destination: pool,
    HookParameters: [P('LOP', '51'), P('QOP', '43'), ...roster.map((s, i) => P('S' + i, s.index.toString(16).padStart(2, '0').toUpperCase() + String(s.sigHex).toUpperCase()))] };
}
export const pendDigest = (pool20, slot, newKeyHex, ctr) => sha512h(Buffer.concat([Buffer.from('SHEVR-PEND1'), pool20, Buffer.from([slot]), Buffer.from(newKeyHex, 'hex'), u32(ctr)]));
export function rotateInvoke({ pool, slot, newKey, epoch, sigs, pending = false }) {
  const ps = [P('OP', hexU(Buffer.from('N'))), ...(pending ? [P('NPD', '01')] : []), P('NSL', slot.toString(16).padStart(2, '0')), ...(newKey ? [P('NKY', newKey)] : []), P('NEP', hexU(u32(epoch)))];
  sigs.forEach((s, i) => ps.push(P('S' + i, hexU(Buffer.concat([Buffer.from([s.index]), Buffer.from(s.sigHex, 'hex')])))));
  return { TransactionType: 'Invoke', Destination: pool, HookParameters: ps };
}
export const OPS_DEFAULTS = { loopMs: 60_000, aheadS: 1500, cxpS: 900, lxpAheadS: 600, target: 5, deadMs: 30 * 60_000, rotate: true, acquire: true, extend: true, resendMs: 120_000,
  acquireBackoffMs: 15 * 60_000, replyTimeoutMs: 5 * 60_000, uploadGapMs: 2500, image: null,
  // t2228 (captain t2228u: decision delays to the minimum): host replies seen 30-60 s after the URITokenBuy (22.11-29.11, max evnAcquireError ~2.5 min) -> reply wait 5 min;
  // A retry below maxLeases = next tick (60 s); after a hook-rejected A: no pending, host skipped rejSkipMs, next host next tick; fast tick fastMs while an A is in flight;
  // degraded relay waits <= degradedCollectMs for the live roster signers (>= M signatures = normal mode, no DAQ cap); first tick bootTickMs after start.
  acqRetryMs: 60_000, rejSkipMs: 30 * 60_000, fastMs: 15_000, bootTickMs: 10_000, degradedCollectMs: 4000, acqCheckMs: 120_000, propExpireMs: 90_000, recoverMs: 2 * 60_000, pendingFile: null,
  // t2017u replacement rule (captain): new leases ONLY to replace a dead node; max 5 nodes; price <= picker hardCap (lease hook PPC also caps it);
  // tx fees from node wallets. Off unless cluster.ops.autoReplace === true. maxAcquirePerDay: own-view cap per node (signing side too).
  autoReplace: false, maxNodes: 5, maxAcquirePerDay: 2, activateDrops: 2_000_000,
  // t2055u: a live lease whose host registry reputation stays < MRP (the hook would reject its extend) for doomChecks reads over >= doomMs is DOOMED:
  // its extend is not proposed (a rejected extend still costs the fee) and a replacement may start before it expires (same acquire limits).
  mrp: 200, doomChecks: 3, doomMs: 2 * 60_000,   // t2228: 10 -> 2 min (registry rep changes per moment; 3 reads over 2 min)
  // t2852 zy (Lexx/captain 01:58 14.12) reputation hysteresis: DOOMED only after doomChecks counted checks (one per repCheckGapMs) that all stay < MRP over >= max(doomMs, repHoldMs = 2 h);
  //   it clears only after repExitReads (3) counted OK checks in a row. Rep 0 or a failed read is UNKNOWN (counts neither way). tests set repHoldMs 0 / repExitReads 1 / repCheckGapMs 0 = the old rule.
  repHoldMs: 2 * 3600_000, repExitReads: 3, repCheckGapMs: 5 * 60_000,
  // t2852 zy extend watchdog: a lease still not extended with <= wdReplS (6 h) left starts its replacement (counted as doomed for A, still extendable); passive scans (rep / TLS / watchdog) on every node, at most every passiveMs
  wdReplS: 6 * 3600, extWatchdogS: 2 * 3600, passiveMs: 60_000, tlsBlackoutFrom: '21:05', tlsBlackoutTo: '22:15',
  // t3040 Item 3: sustained broken Xahau RPC auto-quarantine/doom (n21-class) with hysteresis & minLive spare preservation
  rpcDoom: true, rpcDoomChecks: 6, rpcDoomMs: 2 * 3600_000, rpcProbeMs: 5 * 60_000, rpcExitReads: 3, rpcCoordDropChecks: 2, rpcMaxLagLedgers: 100,
  // t2147 autonomy (option 1): renew EARLY and LONG (fill up to the hook's AHD, <= MXM/momMax moments) once prepaid-until < renewAtS;
  // first tecHOOK_REJECTED on an extend = dead lease -> replacement at once, from its own budget maxReplacePerDay (not maxAcquirePerDay);
  // one lease per host brand; burned hosts penalised (penaltyFile); a new node must answer /health within verifyMs or it is replaced.
  // (option 2) degraded: lease v4 / roster v6 ledger liveness; < M live roster keys -> coordinator alone may extend/acquire/install pending keys.
  // defaults keep the t2141 behaviour; settings v25 turns them on (renewAtS 43200, momMax 24, maxReplacePerDay 6, degraded true)
  renewAtS: 0, momMax: 1, maxReplacePerDay: 0, verifyMs: 10 * 60_000, penaltyFile: null, degraded: false, collectMs: 0, liv: 3600, dst: 7200, prb: 86400,
  // t2651 (captain 19:31 «Ставь все исправления без подписи», audit t2646 H3/H4/H5/H9): transient E rejects back off (not dead); a node whose OWN lease is
  // doomed (ledger: rep < MRP, abandoned/no-extend, < coordMinLeftS left) is never the payer; one new E per tick (most due first), MOM trimmed so
  // expiries keep >= staggerGapS apart; no funded node -> highest balance pays; live non-roster settings peers below topUpBelowDrops get the existing
  // 2 XAH activation Payment from the coordinator (once per topUpEveryS per wallet, <= topUpMaxPerDay, payer keeps coordMinDrops + 3 XAH).
  extBackoffMs: 15 * 60_000, extBackoffMaxMs: 60 * 60_000, coordMinLeftS: 7200, extPerTick: 0, staggerGapS: 1800, staggerMaxCut: 3,
  topUpNonRoster: true, topUpBelowDrops: 1_500_000, topUpEveryS: 7 * 86400, topUpMaxPerDay: 2, topUpPayerSpareDrops: 3_000_000,
  // t2758 (captain 14:48/14:54 via Lexx): top up TOWARD topUpToDrops (amount = target - balance, >= 2 XAH, <= relayer TOPUP_MAX_DROPS 20 XAH hard cap),
  // <= topUpMaxDropsPerDay in total per rolling 24 h (plus the topUpMaxPerDay count); the payer must hold coordMinDrops + topUpPayerSpareDrops and keeps >= that - 2 XAH after the payment (2 XAH = old rule).
  topUpToDrops: 20_000_000, topUpMaxDropsPerDay: 40_000_000 };
// t2230: hosts whose A the hook refused today (t2228 analysis); never picked again by this release
export const AVOID_T2230 = new Set(['r4erpJvAxQASQGmvcW5Uo23ryEF9NtrmEa', 'rUffVVxfuo2ccyGCnzrYrrrYWXueJ7QByn']);
// t2248 (captain t2248u, 29.11 20:36 Kyiv): NEVER extend these two leases; they run until prepaid ends, then the existing path replaces them
// (A only when tokens < MXN). A lease matches only if its LID prefix AND its host account both match (a typo cannot hit another lease).
// They are NOT dead: still live mesh nodes, still sign, not re-uploaded, not marked dead. Their hosts / brands are never picked again.
export const CAPTAIN_NO_EXTEND_T2248 = [
  { node: 4, lid: 'F7A4F97C77F46933', host: 'rGxiAftATBvdWJ67ZfyexPskA5vWcyDQ6N', domain: 'node15.evernodebyvirtum.xyz' },
  { node: 11, lid: 'F6240768A44AC654', host: 'rJQRAR2ifB6ePdhc5fBsvqpwPazgw8gNok', domain: 'host77.evrnode.fun' },
  // t2249 (captain, relayed by Lexx 30.11 11:37 Kyiv): node 12 takeme2 joins the same list (LID + host read from the ledger lease table 30.11 11:40 Kyiv)
  { node: 12, lid: 'B3C3360FA23DA1DA', host: 'rP9EWDmjjtSdkfG4wZeJTqvuHKYY8nLa3W', domain: 'takeme2.runonevernode.cloud' },
  // t2313 (captain let-lapse 01.12 11:56 Kyiv, relayed by Lexx): node25 FE07D355. Match LID prefix AND host, same as t2248.
  { node: 1, lid: 'FE07D355E418AAB6', host: 'rEVRRskdrtid8xh5eXjJX3hni7XomQuDq4', domain: 'node25.evernode.info' } ];
export const AVOID_T2248 = new Set([...CAPTAIN_NO_EXTEND_T2248.map(x => x.host), 'r4tE21yiiL53tPwkvP8FHvwbXgH38JZxiL' /* flow12 host (dead) */]);
const NOEXT20 = CAPTAIN_NO_EXTEND_T2248.map(x => ({ lid: x.lid, h20: Buffer.from(accountIdOf(x.host)).toString('hex').toUpperCase() }));
export function captainNoExtend(row) { if (!row || !row.lid) return false; const l = String(row.lid).toUpperCase(), h = String(row.host20 || '').toUpperCase();
  return NOEXT20.some(x => l.startsWith(x.lid) && h === x.h20); }
// t2230: answers of ONE host (newest first): its latest acquire success, then only extend errors since it (15 min slack: the error can come first)
export function extendRefused(ans) { const acq = ans.find(a => a.type === 'evnAcquireSuccess'); if (!acq) return null;
  const ext = ans.filter(a => /^evnExtend/.test(a.type) && a.date >= acq.date - 900);
  return ext.length && !ext.some(a => a.type === 'evnExtendSuccess') ? { acqDate: acq.date, errors: ext.length } : null; }
// t2651 H3: lease hook v5q E reject strings that mean the lease itself is gone / not ours / not extendable ever -> dead; anything else is transient
// (caps DCP/DDC, XMN floor, heartbeat, rep, version, AHD, LXP, signatures, degraded arming, emit) -> back off and retry.
export const E_PERMANENT = /URIToken not found|not owned by this account|token issuer|not in our lease table|not an Evernode lease URI|lease URI base64|lease amount|not registered in the Evernode registry/;
export function extRejectKind(hookReturn) { const t = String(hookReturn || ''); if (!t) return null; return E_PERMANENT.test(t) ? 'permanent' : 'transient'; }
export const TOPUP_HARD_MAX_DROPS = 20_000_000;   // t2758: = relayer TOPUP_MAX_DROPS
export const NON_ROSTER_TOPUP_CAP_XAH = 5;   // t2844 zv (Lexx 04:03 13.12): ONE-LINE cap for the non-roster top-up (captain picks 2 / 5 / 20 XAH); 20 = as before
export function topUpAmount(pol, bal) { const to = Number(pol.topUpToDrops ?? 20_000_000), b = Math.max(0, Number(bal) || 0);
  return Math.min(TOPUP_HARD_MAX_DROPS, Math.max(ACTIVATE_DROPS, Number.isFinite(to) ? Math.ceil(to - b) : ACTIVATE_DROPS)); }
export const HARD_MAX_NODES = 7, ACTIVATE_DROPS = 2_000_000, HARD_MAX_STANDBY = 2;   // t2067u: + up to 2 hot standby leases (lease v3 MXN 7, roster v5)   // fixed: 1 XAH base reserve + 1 XAH fee margin (captain t2021u)   // t2651 (captain 19:44 «9 мест», hook MXN 9 live): code ceiling 5 -> 7 (+2 standby = 9); live settings target 5 still caps it
export class LeaseOps {
  // o: id, key {priv, pubHex}, net (send/broadcast/connected; WsNet or test Net), peers [{id, pub hex}], chain (see ledgerChain), relayer,
  //    secrets (SecretsSync), hp (HotPocket adapter), contractDir (own contract files = the bundle for new nodes),
//    settings (running cluster settings), probe async (host,port)->health, push async (host,port,env), onEnvelope (env) adopt,
//    pool (address), owner (instance owner key, for acquire), pickHost async () -> {host, hostKey, ltk} | null, policy (OPS_DEFAULTS), log
  constructor(o) {
    Object.assign(this, { log: () => {}, pickHost: null }, o); this.policy = { ...OPS_DEFAULTS, ...(o.policy || {}) };
    this.pool20 = accountIdOf(this.pool); this.props = new Map(); this.events = []; this.seenAt = new Map(); this.done = new Set(); this.pending = null; this.localCands = []; this.acqBackoff = 0;
    this.budget = new AcqBudget(this.policy); this.penalty = new HostPenalty({ file: this.policy.penaltyFile }); this.deadLids = new Set(); this.degr = null;   // t2147
    this.rejSkip = new Map(); this.acqCheck = null; this.capBlock = null; this.busy = false; this.loadPending(); this.loadDead();   // t2228
    { const n0 = this.budget.note.bind(this.budget); this.budget.note = (k, t, x) => { n0(k, t, x); this.saveAcq(); }; this.loadAcq(); }   // t2838 zr (2): A budget survives restarts
    // t2380: op C cooldown record (file next to deadFile); idle() = strict session idle (node-main); null = always idle (tests)
    { const df = this.policy.deadFile, cf = this.policy.cleanupFile !== undefined ? this.policy.cleanupFile : (df ? df.replace(/[^/]*$/, 'peer-cleanup.json') : null); this.cleanup = new CleanupState(cf); this.cleanupNote = new Map(); }
    // t2247: link watch (own mesh view + live peers' /health links). Never marks dead; used for replacement only when a lease slot is free.
    { const df = this.policy.deadFile, lf = this.policy.linkFile !== undefined ? this.policy.linkFile : (df ? df.replace(/[^/]*$/, 'link-watch.json') : null);
      this.linkWatch = this.policy.linkWatch === false ? null : new LinkWatch({ file: lf, opts: this.policy.linkWatchOpts || {}, log: (...a) => this.ev(...a) }); }
    for (const q of this.peers) this.seenAt.set(q.id, Date.now());   // unknown != dead: the dead clock starts at boot
    const h = (from, m) => { if (m && (m.t === 'sec?' || m.t === 'sec!')) { if (this.secrets) this.secrets.onMsg(from, m).catch(e => this.ev('secrets error', e.message)); }
      else if (m && (m.t === 'lops?' || m.t === 'lops!' || m.t === 'lops-' || m.t === 'lset')) this.onMsg(from, m).catch(e => this.ev('msg error', e.message)); else if (this.prev) this.prev(from, m); };
    if ('handler' in this.net) { this.prev = this.net.handler; this.net.handler = h; } else this.net.join(this.id, h);
  }
  bridgeList() { return [...(this.bridge || new Map()).values()]; }
  ev(...a) { this.events.push([Date.now(), ...a]); this.log(...a); }
  // t2228: one tick at a time (no two A from overlapping ticks); first tick bootTickMs after start; while an A is in flight or its ledger
  // result is unknown, a tick every fastMs (reply / reject seen in <= 15 s instead of <= 60 s)
  runTick() { if (this.busy) return null; this.busy = true; this.lastTickAt = Date.now();
    return this.tick().catch(e => this.ev('tick error', e.message)).finally(() => { this.busy = false; }); }
  start() { const pol = this.policy; this.timer = setInterval(() => this.runTick(), pol.loopMs);
    this.fastTimer = setInterval(() => { if ((this.pending || this.acqCheck) && Date.now() - (this.lastTickAt || 0) >= (pol.fastMs || 15_000)) this.runTick(); }, Math.min(5_000, pol.fastMs || 15_000)); this.fastTimer.unref?.();
    if ((pol.bootTickMs ?? 10_000) < pol.loopMs) { this.bootTimer = setTimeout(() => this.runTick(), pol.bootTickMs ?? 10_000); this.bootTimer.unref?.(); }
    if (this.linkWatch && this.probe) { this.linkTimer = setInterval(() => this.sampleLinks().catch(e => this.ev('link sample error', e.message)), this.linkWatch.sampleMs); this.linkTimer.unref?.(); } }
  stop() { clearInterval(this.timer); clearInterval(this.fastTimer); clearTimeout(this.bootTimer); clearInterval(this.linkTimer); }
  // t2247: one link sample = my own mesh links + the 'links' of my LIVE settings peers' /health (their known mesh port; no other probes)
  async sampleLinks(now = Date.now()) { if (!this.linkWatch || this.linkBusy) return null; this.linkBusy = true;
    try { const live = this.live(), views = new Map([[this.id, new Set(this.net.connected())]]);
      const ps = (this.settings?.peers || []).filter(p => p.id !== this.id && live.includes(p.id));
      await Promise.all(ps.map(async p => { let h = null; try { h = await this.probe(p.host, p.port); } catch {}
        if (h && Array.isArray(h.links) && String(h.pub || '').toUpperCase() === String(p.pub).toUpperCase()) views.set(p.id, new Set(h.links)); }));
      this.linkWatch.observe(now, views); if (now - (this.linkSavedAt || 0) >= 60_000) { this.linkSavedAt = now; this.linkWatch.save(); }
      return views; } finally { this.linkBusy = false; } }
  // t2247: the marked (link-unstable, worse endpoint) settings peer and whether a lease slot is free (owned tokens < hook MXN and < maxLeases)
  async linkState(now = Date.now()) { if (!this.linkWatch || this.policy.linkReplace === false) return null; if (this.live().length < (this.policy.aloneMin || 3)) return null;
    const v = this.linkWatch.verdict(now); if (v.marked === null || v.marked === undefined) return null;
    const peer = (this.settings?.peers || []).find(p => p.id === v.marked); if (!peer) return null;
    const t = await this.chain.table(); let mxn = null; try { mxn = (await this.chain.hookParams()).MXN; } catch {}
    const slotFree = !!mxn && t.length < mxn && t.length < this.maxLeases();   // unknown MXN -> not free (fail closed)
    return { peer, pub: String(peer.pub).toUpperCase(), slotFree, tokens: t.length, mxn, verdict: v }; }
  // t2228: the in-flight A (tesSUCCESS / queued, waiting for the host reply) is kept in a file so a settings restart cannot start a 2nd A
  // t2230: dead leases survive a restart (deadFile, 3 days): a never-joined / refused lease is not re-uploaded, not extended, not counted live
  saveDead(lid, why) { const f = this.policy.deadFile; if (!f) return; const m = (this.deadMeta ||= {}); m[lid] = { why, at: Date.now() };
    try { wrF(f + '.tmp', JSON.stringify(m)); mvF(f + '.tmp', f); } catch (e) { this.ev('dead file not written', e.message); } }
  loadDead() { const f = this.policy.deadFile; if (!f) return; let m = null; try { m = JSON.parse(rdF(f, 'utf8')); } catch { return; }
    this.deadMeta = {}; for (const [l, e] of Object.entries(m || {})) if (e && Date.now() - e.at < 3 * 86400_000) { this.deadMeta[l] = e; this.deadLids.add(l); this.ev('lease DEAD restored after restart (' + e.why + ')', l.slice(0, 8)); } }
  // t2230: a peer whose lease is dead/doomed or already gone (token burned) must not become standby, get a 2 XAH activation or be promoted
  // (19:19-19:21 Kyiv 29.11: dying flow12 got B + P 2 XAH + F 8 XAH). null = unknown (no hostDomain / peer without host) -> no veto.
  async leaseDomains() { const c = this.ldCache; if (c && Date.now() - c.at < 60_000) return c;
    if (!this.chain.hostDomain) return null; const t = await this.chain.table(), bad = this.doomedLids(), live = new Set(), dead = new Set();
    for (const r of t) { const d = String(await this.chain.hostDomain(r.host20) || '').toLowerCase(); if (d) (bad.has(r.lid) ? dead : live).add(d); }
    return (this.ldCache = { at: Date.now(), live, dead, n: t.length }); }
  async leaseOk(peer) { if (!peer || !peer.host) return true; let ld = null; try { ld = await this.leaseDomains(); } catch { return true; } if (!ld || !ld.n) return true;
    const d = String(peer.host).toLowerCase(); return ld.live.has(d) && !ld.dead.has(d); }
  // t2230: what the lease hook counts toward MXN = rows whose URIToken the pool still owns (dead or not); live = those minus dead/doomed
  leaseCounts(t = this.lastTable || []) { const dead = [...this.doomedLids()].filter(l => t.some(r => r.lid === l)); return { tokens: t.length, dead: dead.length, live: t.length - dead.length, deadLids: dead }; }
  setPending(p) { this.pending = p; const f = this.policy.pendingFile; if (!f) return;
    try { wrF(f + '.tmp', JSON.stringify(p || {})); mvF(f + '.tmp', f); } catch (e) { this.ev('pending file not written', e.message); } }
  loadPending() { const f = this.policy.pendingFile; if (!f) return; let p = null; try { p = JSON.parse(rdF(f, 'utf8')); } catch { return; }
    if (p && p.reqHash && p.host && Date.now() - p.at < this.policy.replyTimeoutMs) { this.pending = p; this.ev('in-flight A restored after restart', p.host, String(p.reqHash).slice(0, 12)); } }
  // t2228: a host whose A the hook/ledger refused is skipped for rejSkipMs (the picker would often pick it again); other hosts are tried at once
  skipHost(host, why) { if (!host) return; const until = Date.now() + (this.policy.rejSkipMs ?? 30 * 60_000); this.rejSkip.set(String(host), until);
    try { this.rejSkip.set(hexU(accountIdOf(host)), until); } catch {} this.ev('A host skipped until ' + new Date(until).toISOString(), host, why || ''); }
  skipped(h) { const t = this.rejSkip.get(String(h)) || this.rejSkip.get(String(h).toUpperCase()); return !!(t && t > Date.now()); }
  pickPenalty() { const pen = this.penalty; return { blocked: (a, n) => { if (this.skipped(a) || pen.blocked(a, n) || AVOID_T2230.has(String(a)) || AVOID_T2248.has(String(a))) return true; try { return pen.blocked(hexU(accountIdOf(a)), n); } catch { return false; } }, score: (a, n) => pen.score(a, n), noteLoss: (...x) => pen.noteLoss(...x) }; }
  // t2228: a cluster-wide hook cap (degraded DAQ/DDC per UTC day, DCP per day) blocks A until the next UTC day; a degraded-only cap does not
  // block an A that will carry >= M roster signatures (normal mode)
  capActive(normal = false) { const c = this.capBlock; if (!c || Date.now() >= c.until) return false; return !(c.degradedOnly && normal); }
  liveRosterSigners(roster) { return (roster.keys || []).filter(x => { const q = this.peers.find(y => String(y.pub).toUpperCase() === x.pubHex); return q && this.live().includes(q.id); }).length; }
  onAcqResult(c, res) { const why = res.hookReturn || res.result || '?';
    if (res.result === 'tesSUCCESS') return;
    const day = new Date(); day.setUTCHours(24, 0, 0, 0);
    if (/DAQ|DDC/.test(why)) this.capBlock = { until: day.getTime(), degradedOnly: true, why };
    else if (/daily cap DCP/.test(why)) this.capBlock = { until: day.getTime(), degradedOnly: false, why };
    else if (/degraded mode not armed/.test(why)) this.capBlock = { until: Date.now() + 30 * 60_000, degradedOnly: true, why };
    if (this.capBlock && this.capBlock.why === why) this.ev('A refused by the hook (cluster cap): ' + why + ' -> no A ' + (this.capBlock.degradedOnly ? 'with < M signatures ' : '') + 'until ' + new Date(this.capBlock.until).toISOString());
    else this.ev('A refused on the ledger', res.result, why, '-> host skipped, next host next tick'); }
  live() { return [this.id, ...this.net.connected()]; }
  // t2017u: a node is DEAD only if (1) it is a settings peer, (2) not on my mesh for >= deadMs, and (3) its /health does not answer my probe now
  async deadPeers(roster = null) {
    const pol = this.policy, live = this.live(), out = [], alone = live.length < (pol.aloneMin || 3);
    if (alone && !this.survivorOk(roster || await this.rosterCached())) return out;   // t2179f: alone / minority on the mesh -> never declare anyone dead (no stop-extend, no replacement); t2838: unless the LEDGER shows the outage (survivor mode)
    for (const p of (this.settings?.peers || [])) { if (p.id === this.id || live.includes(p.id)) continue;
      if (Date.now() - (this.seenAt.get(p.id) ?? Date.now()) < pol.deadMs) continue;
      let h = null; try { h = this.probe ? await this.probe(p.host, p.port) : null; } catch {}
      if (h && String(h.pub || '').toUpperCase() === String(p.pub).toUpperCase()) continue;
      if (!(await this.majorityUnreachable(p, live, alone))) continue;   // t2179f (t2838: survivor mode = every live node agrees)
      out.push(p); }
    return out;
  }
  // t2179f: dead only if a majority (>= deadVotes, default 3) of voting nodes report p unreachable: me + live peers whose own /health 'links' lack p.id
  async majorityUnreachable(p, live, relax = false) {
    let votes = 1;
    for (const q of (this.settings?.peers || [])) { if (q.id === this.id || q.id === p.id || !live.includes(q.id)) continue;
      let h = null; try { h = this.probe ? await this.probe(q.host, q.port) : null; } catch {}
      if (h && Array.isArray(h.links) && !h.links.includes(p.id)) votes++; }
    return votes >= (relax ? Math.min(this.policy.deadVotes || 3, live.length) : (this.policy.deadVotes || 3));
  }
  // t2838 zr (1/4/5) survivor mode: the outage is a LEDGER fact, the same on every node, so a minority partition cannot use it:
  //   lease hook degraded (fewer than M roster keys signed an A/E within LIV) OR the roster was shrunk by DEATH-ops (n < 3, hook-proven deaths).
  //   Only the lease / replacement / cleanup path uses it; the game quorum max(3,M) and the zq gateOf 'no-quorum' sales gate are untouched.
  survivorOk(roster) { if (this.policy.survivorMode === false || !roster) return false; if (this.degr && this.degr.degraded) return true;
    const n = Array.isArray(roster.keys) ? roster.keys.length : 5; return n > 0 && n < 3; }
  // t2838 zr: lease hook degraded caps read from the ledger (DGP = LIV|DDC|DAQ, state 'L''d' = day|spent|acquires) - works with DAQ 2/DDC 1 and DAQ 4/DDC 3
  async degrCaps() { if (!this.chain.degradedCaps) return null; const c = this.dcCache; if (c && Date.now() - c.at < 60_000) return c.v;
    let v = null; try { v = await this.chain.degradedCaps(); } catch { return c ? c.v : null; } this.dcCache = { v, at: Date.now() }; return v; }
  async degrCapWhy(kind, roster) { if (!(this.degr && this.degr.degraded) || !roster) return null; if (this.liveRosterSigners(roster) >= Math.max(1, roster.M || 1)) return null;   // >= M signers = normal mode, no degraded cap
    const c = await this.degrCaps(); if (!c || !c.on) return null;
    if (kind === 'A' && c.acq >= c.daq) return 'hook degraded cap DAQ ' + c.daq + '/day reached (' + c.acq + ' today, read from the hook)';
    if (c.spent >= c.ddc - 1e-9) return 'hook degraded cap DDC ' + c.ddc + ' EVR/day used (' + Math.round(c.spent * 1e4) / 1e4 + ' today, read from the hook)';
    return null; }
  // t2838 zr (5): no E for a host whose registry heartbeat is older than the hook's HBW (the hook rejects it; fee saved). Unknown = extend as before.
  async hbStaleWhy(r, hp, now) { if (!this.chain.hostHeartbeat || this.policy.hbSkip === false) return null;
    const c = (this.hbCache ||= new Map()), e = c.get(r.host20); let hb;
    if (e && Date.now() - e.at < 5 * 60_000) hb = e.v; else { try { hb = await this.chain.hostHeartbeat(r.host20); } catch { hb = null; } c.set(r.host20, { v: hb, at: Date.now() }); }
    if (hb === null || hb === undefined || !Number.isFinite(Number(hb))) return null;
    const hbw = Number(hp && hp.HBW) || 7200, age = now + BL.RIPPLE_EPOCH - Number(hb);
    return age > hbw ? 'host heartbeat ' + Math.round(age / 60) + ' min old > HBW ' + Math.round(hbw / 60) + ' min (hook would reject)' : null; }
  // t2838 zr (3): roster kept in sync with the longest-lived live nodes: live non-roster candidates ordered by their own lease prepaid-until (ledger), then highest id
  async byLease(ps) { const out = [];
    for (const p of ps) { let hz = 0; try { const sp = (this.settings?.peers || []).find(x => x.id === p.id), r = sp ? await this.rowOfDomain(sp.host) : null; if (r && this.chain.prepaid) hz = Number(await this.chain.prepaid(r.lid)) || 0; } catch {} out.push({ p, hz }); }
    return out.sort((a, b) => b.hz - a.hz || b.p.id - a.p.id).map(x => x.p); }
  rosterSyncOf(roster) { if (!roster || !Array.isArray(roster.keys)) return null; const keys = new Set([...roster.keys, ...(roster.standby || []), ...(roster.pending || [])].map(k => String(k.pubHex).toUpperCase())), live = this.live();
    const idOf = pub => this.peers.find(x => String(x.pub).toUpperCase() === pub)?.id;
    const deadSlots = [...roster.keys.map(k => ({ slot: k.slot, id: idOf(k.pubHex) })), ...(roster.standby || []).map(s => ({ slot: 0x10 + s.sslot, id: idOf(s.pubHex) }))].filter(x => x.id === undefined || !live.includes(x.id)).map(x => x.slot);
    return { offRosterLive: live.filter(id => !keys.has(this.pubOf(id) || '')), deadSlots, emptyStandby: Math.max(0, this.standbyN() - (roster.standby || []).length), survivor: this.survivorOk(roster) }; }
  // t2067u: a dead standby's lease also stops being extended
  async deadRosterPeers(roster) { const keys = new Set([...roster.keys.map(k => k.pubHex), ...(roster.standby || []).map(s => s.pubHex)]); return (await this.deadPeers(roster)).filter(p => keys.has(String(p.pub).toUpperCase())); }
  acqCount() { const d = Date.now() - 86400_000; this.acqLog = (this.acqLog || []).filter(t => t > d); return this.acqLog.length; }
  // t2843 zu: roster slots really LOST (from the ledger lease table, same on every node): slots (maxLeases = target + standby) minus live tokens (rows - doomed/dead/abandoned).
  //   Planned lease end, dead lease and dead node all show up here; the budget lost-slot path and the signer limit use it. hard cap = roster slots, never more.
  lostSlots(t = this.lastTable || [], dm = null) { const d = dm || this.doomedLids(), dead = t.filter(r => d.has(r.lid)).length; return Math.max(0, this.maxLeases() - (t.length - dead)); }
  // t3043 Item 4 Fix 4: allow replHardCap burst up to 2 * maxLeases (18) when lostSlots > 0 (preserving normal cap when lostSlots === 0)
  replHardCap(lost = 0) { const base = Math.max(1, Math.min(HARD_MAX_NODES + HARD_MAX_STANDBY, this.maxLeases())), burst = Number(lost) > 0 ? 2 * base : base, polCap = Number(this.policy.replHardCap); return Math.max(1, Math.min(burst, Number.isFinite(polCap) && polCap > 0 ? Math.floor(polCap) : burst)); }
  // a lease row that vanished from the table (host burned it after the planned end / lapse) = a lost slot for 24 h even if nobody was flagged dead
  trackLapses(t) { const ids = new Set((t || []).map(r => r.lid)), prev = this.prevLids; this.prevLids = ids; if (!prev) return; let ch = false;
    for (const l of prev) if (!ids.has(l)) { (this.lapseLog ||= []).push(Date.now()); ch = true; this.ev('lease row gone (lapsed / burned)', String(l).slice(0, 8)); }
    if (ch) this.saveAcq(); }
  lapsedRecent() { const d = Date.now() - 86400_000; this.lapseLog = (this.lapseLog || []).filter(t => t > d); return this.lapseLog.length; }
  // t2838 zr (2): coordinator A budget (grow / repl) + signer-side acqLog / tags in one file (next to deadFile, or policy.acqFile); a restart or a
  //   settings adoption no longer resets the 24 h limits. Atomic tmp + rename; unreadable file = empty (as before); future stamps clamp to now.
  acqFileOf() { const df = this.policy.deadFile; return this.policy.acqFile !== undefined ? this.policy.acqFile : (df ? df.replace(/[^/]*$/, 'acq-budget.json') : null); }
  loadAcq() { const f = this.acqFileOf(); if (!f) return; let s = null; try { s = JSON.parse(rdF(f, 'utf8')); } catch { return; } if (!s || typeof s !== 'object') return;
    const now = Date.now(), d = now - 86400_000, ts = a => (Array.isArray(a) ? a : []).map(Number).filter(t => Number.isFinite(t) && t > d).map(t => Math.min(t, now)).slice(-200);
    this.budget.log = { grow: ts(s.grow), repl: ts(s.repl), exempt: ts(s.exempt) }; this.acqLog = ts(s.sign); this.lapseLog = ts(s.lapse);
    this.acqTagT = new Map((Array.isArray(s.tags) ? s.tags : []).filter(x => Array.isArray(x) && Number(x[1]) > d).map(x => [String(x[0]), Math.min(Number(x[1]), now)])); this.acqTags = new Set(this.acqTagT.keys());
    const n = this.budget.log.grow.length + this.budget.log.repl.length + this.acqLog.length; if (n) this.ev('A budget restored after restart: grow ' + this.budget.log.grow.length + ', repl ' + this.budget.log.repl.length + ', signed ' + this.acqLog.length + ' (24 h)'); }
  saveAcq() { const f = this.acqFileOf(); if (!f) return; const d = Date.now() - 86400_000, tt = this.acqTagT || new Map();
    const s = { grow: this.budget.log.grow.filter(t => t > d), repl: this.budget.log.repl.filter(t => t > d), exempt: (this.budget.log.exempt || []).filter(t => t > d), lapse: (this.lapseLog || []).filter(t => t > d), sign: (this.acqLog || []).filter(t => t > d), tags: [...tt].filter(([, t]) => t > d).slice(-200) };
    try { wrF(f + '.tmp', JSON.stringify(s)); mvF(f + '.tmp', f); } catch (e) { this.ev('A budget file not written', e.message); } }
  // own-view: lids of live leases whose host registry rep is < MRP right now (used by signers; the coordinator also needs persistence)
  async lowRepLids(table) { const out = new Set(); if (!this.chain.hostRep) return out;
    for (const r of table) { const rep = await this.chain.hostRep(r.host20); if (rep !== null && rep < (this.policy.mrp || 200)) out.add(r.lid); } return out; }
  // t2852 zy (reputation hysteresis): the extend itself still follows the single read (the hook rejects rep < MRP anyway, fee saved); DOOMED (replacement A, lost slot, TLS 'one at a time') needs
  //   doomChecks counted low checks (one per repCheckGapMs) over >= max(doomMs, repHoldMs); a good check before that resets the streak; an armed lease leaves DOOMED only after repExitReads
  //   counted good checks in a row (a low check resets that count). Unknown (rep 0, null, failed read) never reaches noteRep.
  repDoomedE(e) { const p = this.policy; if (e.armed) return true; return e.n >= (p.doomChecks || 3) && Date.now() - e.first >= Math.max(Number(p.doomMs ?? 600_000), Number(p.repHoldMs || 0)); }
  noteRep(lid, low) { const m = (this.repLow ||= new Map()), p = this.policy, now = Date.now(), gap = Number(p.repCheckGapMs || 0); let e = m.get(lid);
    const tk = this.tickNo || 0;   // one counted check per tick (the passive scan and the extend loop may both look at the same lease)
    if (!low) { if (!e) return false; if (!this.repDoomedE(e)) { m.delete(lid); return false; }
      if (tk && e.okTk === tk) return true; e.okTk = tk;
      if (!e.okAt || now - e.okAt >= gap) { e.ok = (e.ok || 0) + 1; e.okAt = now; }
      if (e.ok >= Math.max(1, Number(p.repExitReads ?? 1))) { m.delete(lid); return false; } return true; }
    e = e || { first: now, n: 0, at: 0 }; e.ok = 0; e.okAt = 0; if (!(tk && e.tk === tk) && (!e.n || now - e.at >= gap)) { e.n++; e.at = now; e.tk = tk; } m.set(lid, e);
    const doomed = this.repDoomedE(e);
    if (doomed && !e.armed) { e.armed = true; this.acqBackoff = 0; }   // t2219: start A at once while the token is still prepaid
    return doomed; }
  doomedLids(wd = true) { const out = new Set([...(this.repLow || new Map())].filter(([, e]) => this.repDoomedE(e)).map(([l]) => l));
    if (wd) for (const l of (this.wdLids || [])) out.add(l);   // t2852 zy: extend watchdog (replacement only; a signer still extends it: check('E') uses doomedLids(false))
    for (const [l, e] of (this.tlsLow || new Map())) if (e.armed) out.add(l);   // t2836: TLS-doomed
    for (const [l, e] of (this.rpcLow || new Map())) if (e.armed) out.add(l);   // t3040 Item 3: sustained broken Xahau RPC doomed
    for (const l of this.abandoned()) out.add(l); for (const l of this.deadLids) out.add(l); return out; }
  // t2836 (captain 08:12 12.12 via Lexx «меняй три узла и добавь проверку сертификата в код»): a live peer whose player TLS is not browser-trusted
  //   (host cert files unreadable -> ephemeral self-signed; tls.why EACCES / missing / wrong host / expired, or a failed browser-equivalent verify) is
  //   DEGRADED. After tlsDoomChecks fresh reads over >= tlsDoomMs its lease is DOOMED like a low-rep lease: no more extends, host penalised (never picked
  //   again), replaced by the normal A/S path (ceiling, blacklist, idle-gated settings adoption) when the row lapses. ONE at a time: a degraded lease is
  //   armed only while no other doomed/dead lease is still in the table. A host that fixes its files (watcher reloads, publicOk) un-dooms it before the lapse.
  async tlsBadOf(p) { const c = (this.tlsCache ||= new Map()), e = c.get(p.id); if (e && Date.now() - e.at < (this.policy.tlsProbeMs ?? 5 * 60_000)) return e;
    let h = null; try { h = this.probe ? await this.probe(p.host, p.port) : null; } catch {}
    let v; if (!h || String(h.pub || '').toUpperCase() !== String(p.pub || '').toUpperCase()) v = undefined;   // not answering = the dead path, not a TLS verdict
    else { v = healthTlsBad(h); if (!v && this.tlsVerify) { let r = null; try { r = await this.tlsVerify(p.host, p.port); } catch {} if (r && r.ok === false) v = 'TLS verify ' + r.code; } }
    const n = { v, at: Date.now() }; c.set(p.id, n); return n; }
  tlsPenal(r, why, undo = false) { let a = null; try { a = addressOfId(Buffer.from(r.host20, 'hex')); } catch { return; }
    for (let i = 0; i < 2; i++) { if (undo) this.penalty.undoLoss(a); else this.penalty.noteLoss(a, { why: 'player TLS not browser-trusted: ' + why }); } }
  async tlsScan() { const pol = this.policy; if (!pol.autoReplace || pol.tlsDoom === false || !this.probe || !this.chain.table || !this.chain.hostDomain) return;
    if (this.live().length < (pol.aloneMin || 3)) return;   // alone / minority: never doom anyone
    const m = (this.tlsLow ||= new Map()), t = await this.chain.table(), lids = new Set(t.map(r => r.lid));
    for (const l of [...m.keys()]) if (!lids.has(l)) m.delete(l);   // lapsed / gone
    const byHost = new Map((this.settings?.peers || []).map(p => [String(p.host || '').toLowerCase(), p]));
    for (const r of t) { const d = String(await this.domainOf(r.host20) || '').toLowerCase(), p = d ? byHost.get(d) : null; if (!p) continue;
      const rd = await this.tlsBadOf(p); if (rd.v === undefined) continue;
      if (!rd.v) { const e = m.get(r.lid); if (e) { if (e.armed) { this.tlsPenal(r, '', true); this.ev('TLS fixed on node ' + p.id + ' (' + d + '): lease no longer doomed, extends resume', r.lid.slice(0, 8)); } m.delete(r.lid); } continue; }
      const e = m.get(r.lid) || { first: Date.now(), n: 0, id: p.id, host: d, seen: 0 }; if (rd.at !== e.seen) { e.n++; e.seen = rd.at; } e.why = rd.v; m.set(r.lid, e);
      if (e.armed || e.n < (pol.tlsDoomChecks ?? 3) || Date.now() - e.first < (pol.tlsDoomMs ?? 30 * 60_000)) continue;
      const busy = [...this.doomedLids()].find(l => l !== r.lid && lids.has(l));
      if (busy) { if (e.waitNoted !== busy) { e.waitNoted = busy; this.ev('TLS degraded node ' + p.id + ' (' + d + ') waits: lease ' + busy.slice(0, 8) + ' is being replaced first (one at a time)'); } continue; }
      e.armed = true; e.armedAt = Date.now(); this.acqBackoff = 0; this.tlsPenal(r, rd.v);
      this.ev('lease DOOMED (node ' + p.id + ' ' + d + ' player TLS not browser-trusted: ' + rd.v + '): no more extends, replaced when it lapses', r.lid.slice(0, 8)); } }
  // t2852 zy: read-only scans on every node, throttled (passiveMs): host reputation (hysteresis counters), TLS degraded leases (tlsScan), extend watchdog (wdLids).
  async passiveScans() { const pol = this.policy; if (!pol.autoReplace || Date.now() < (this.passiveAt || 0)) return; this.passiveAt = Date.now() + (pol.passiveMs ?? 60_000);
    if (this.live().length < (pol.aloneMin || 3)) return;
    const t = await this.chain.table(), now = await this.chain.now(); this.lastTable = this.lastTable || t;
    const slow = Date.now() >= (this.repScanAt || 0); if (slow) this.repScanAt = Date.now() + Number(pol.repCheckGapMs || 0);   // ledger reads for reputation / watchdog: at most once per repCheckGapMs (RPC quota)
    if (slow && this.chain.hostRep) for (const r of t) { if (this.abandoned([r]).length) continue; let rep = null; try { rep = await this.chain.hostRep(r.host20); } catch {} if (rep !== null && rep !== undefined && rep !== 0) this.noteRep(r.lid, rep < (pol.mrp || 200)); }
    { const m = this.repLow; if (m) for (const l of [...m.keys()]) if (!t.some(r => r.lid === l)) m.delete(l); }
    try { await this.tlsScan(); } catch (e) { this.ev('tls scan error', e.message); }
    try { await this.rpcScan(t); } catch (e) { this.ev('rpc scan error', e.message); }
    // extend watchdog (T-6h): ledger-only, same on every node. Still not extended with <= wdReplS left -> counts as doomed for the replacement path; un-armed again once the lease is extended (> wdReplS + 1 h).
    const w = (this.wdSet ||= new Set()), wl = Number(pol.wdReplS ?? 21600); if (slow && this.chain.prepaid && wl > 0 && pol.extend !== false && Number(pol.renewAtS) > 0) for (const r of t) { let hz = 0; try { hz = await this.chain.prepaid(r.lid); } catch {} if (!hz) continue;
      const left = hz - now; if (left > 0 && left <= wl && !w.has(r.lid) && !this.deadLids.has(r.lid)) { w.add(r.lid); this.ev('extend watchdog: lease has only ' + Math.round(left / 60) + ' min left and is not extended -> replacement may start (overlap slot, if the hook has a free row)', r.lid.slice(0, 8)); }
      else if (left > wl + 3600 && w.has(r.lid)) { w.delete(r.lid); this.ev('extend watchdog: lease extended, replacement not needed', r.lid.slice(0, 8)); } }
    for (const l of [...w]) if (!t.some(r => r.lid === l)) w.delete(l);
    this.wdLids = [...w]; }
  // t2852 zy: a replacement that is only caused by TLS-degraded leases (nothing dead, no lapse, no rep doom) waits for strict idle, outside 21:05-22:15 Kyiv, with no V / U / K proposal pending.
  tlsAGateWhy(replRoster = []) { const t = this.lastTable || [], d = [...this.doomedLids()].filter(l => t.some(r => r.lid === l)), tl = new Set([...(this.tlsLow || new Map())].filter(([, e]) => e.armed).map(([l]) => l));
    if (!d.length || !d.every(l => tl.has(l)) || this.deadLids.size || replRoster.length || this.lapsedRecent() > 0) return null;
    if (this.idle && !this.idle()) return 'TLS replacement waits for idle (my view)';
    const k = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now())), f = String(this.policy.tlsBlackoutFrom || '21:05'), to = String(this.policy.tlsBlackoutTo || '22:15');
    if (k >= f && k < to) return 'TLS replacement not in ' + f + '-' + to + ' Kyiv (now ' + k + ')';
    if ([...this.props.values()].some(p => !p.relayed && ['V', 'U', 'K'].includes(p.kind))) return 'TLS replacement waits: V/U/K pending';
    if (this.gamePending && this.gamePending()) return 'TLS replacement waits: game op pending';
    return null; }
  overlapStatus() { const t = this.lastTable || [], tl = new Set([...(this.tlsLow || new Map())].filter(([, e]) => e.armed).map(([l]) => l)); return { max: 1, tokens: t.length, mxn: this.lastMxn ?? null, maxLeases: this.maxLeases(), rows: Number(this.policy.leaseRows || 7), spare: Number(this.policy.spare || 0), freeRow: this.lastMxn ? t.length < Math.min(this.lastMxn, Number(this.policy.leaseRows || 7)) : null, tlsDoomed: tl.size, watchdog: [...(this.wdLids || [])].map(l => l.slice(0, 8)) }; }
  tlsStatus() { return [...(this.tlsLow || new Map())].map(([l, e]) => ({ lid: l.slice(0, 8), node: e.id, host: e.host, why: e.why, reads: e.n, since: new Date(e.first).toISOString(), doomed: !!e.armed })); }
  // t3040 Item 3: sustained broken-RPC peer detection (n21-class). Uses existing /health probe; transient glitches (n35) reset streak.
  async rpcBadOf(p, refLedger = null) { const rp = rpcDoomPolicy(this.policy), c = (this.rpcCache ||= new Map()), e = c.get(p.id);
    if (e && Date.now() - e.at < rp.probeMs) return e;
    let h = null; try { h = this.probe ? await this.probe(p.host, p.port) : null; } catch {}
    let v, led = null;
    if (!h || String(h.pub || '').toUpperCase() !== String(p.pub || '').toUpperCase()) v = undefined;
    else {
      if (h.rpc && Number.isInteger(h.rpc.ledger)) led = h.rpc.ledger;
      else if (h.api && h.api.hunt && Number.isInteger(h.api.hunt.ledger)) led = h.api.hunt.ledger;
      v = healthRpcBad(h, { refLedger, maxLagLedgers: rp.maxLagLedgers });
    }
    const n = { v, led, at: Date.now() }; c.set(p.id, n); return n; }
  async rpcScan(table = null) { const pol = this.policy, rp = rpcDoomPolicy(pol);
    if (!pol.autoReplace || !rp.on || !this.probe || !this.chain.table || !this.chain.hostDomain) return;
    if (this.live().length < (pol.aloneMin || 3)) return;   // alone / minority: never doom anyone
    const m = (this.rpcLow ||= new Map()), t = table || await this.chain.table(), lids = new Set(t.map(r => r.lid));
    for (const l of [...m.keys()]) if (!lids.has(l)) m.delete(l);   // lapsed / gone
    const byHost = new Map((this.settings?.peers || []).map(p => [String(p.host || '').toLowerCase(), p]));
    const rows = [];
    for (const r of t) { const d = String(await this.domainOf(r.host20) || '').toLowerCase(), p = d ? byHost.get(d) : null; if (p) rows.push({ r, d, p }); }
    // First pass: probe peers (respecting rpcProbeMs cache) and derive reference ledger from healthy answers
    const reads = []; let refLedger = null;
    for (const x of rows) { const rd = await this.rpcBadOf(x.p, null); reads.push({ ...x, rd }); if (Number.isInteger(rd.led) && (refLedger === null || rd.led > refLedger)) refLedger = rd.led; }
    for (const { r, d, p, rd } of reads) {
      let v = rd.v;
      if (v === null && refLedger !== null && Number.isInteger(rd.led) && refLedger - rd.led > rp.maxLagLedgers) v = 'ledger lag ' + (refLedger - rd.led) + ' > ' + rp.maxLagLedgers;
      if (v === undefined) continue;
      if (!v) {
        const e = m.get(r.lid); if (!e) continue;
        if (!e.armed) { m.delete(r.lid); continue; }   // transient glitch -> reset streak immediately
        if (rd.at !== e.okSeen) { e.ok = (e.ok || 0) + 1; e.okSeen = rd.at; }
        if (e.ok >= rp.exitReads) { m.delete(r.lid); this.ev('RPC recovered on node ' + p.id + ' (' + d + '): lease no longer doomed, extends resume', r.lid.slice(0, 8)); }
        continue;
      }
      const e = m.get(r.lid) || { first: Date.now(), n: 0, ok: 0, id: p.id, host: d, seen: 0 };
      e.ok = 0; e.okSeen = 0;
      if (rd.at !== e.seen) { e.n++; e.seen = rd.at; }
      e.why = v; m.set(r.lid, e);
      if (e.armed || e.n < rp.checks || Date.now() - e.first < rp.holdMs) continue;
      const dmNow = this.doomedLids(false);
      const busy = [...dmNow].find(l => l !== r.lid && lids.has(l));
      if (busy) { if (e.waitNoted !== busy) { e.waitNoted = busy; this.ev('RPC-sick node ' + p.id + ' (' + d + ') waits: lease ' + busy.slice(0, 8) + ' is being replaced first (one at a time)'); } continue; }
      const doomedInTable = [...dmNow].filter(l => lids.has(l)).length;
      if (t.length - doomedInTable - 1 < rp.minLive) { if (!e.minNoted) { e.minNoted = true; this.ev('RPC-sick node ' + p.id + ' (' + d + ') not doomed: would drop healthy leases below minLive (' + rp.minLive + ')'); } continue; }
      e.armed = true; e.armedAt = Date.now(); this.acqBackoff = 0;
      this.ev('lease DOOMED (node ' + p.id + ' ' + d + ' sustained broken Xahau RPC: ' + v + '): no more extends, replaced on lapse/swap', r.lid.slice(0, 8));
    } }
  rpcBadNodes() { const rp = rpcDoomPolicy(this.policy), out = new Map();
    for (const [, e] of (this.rpcLow || new Map())) if (e.armed || e.n >= rp.coordDropChecks) out.set(e.id, e.why || 'rpc unhealthy');
    return out; }
  rpcStatus() { return [...(this.rpcLow || new Map())].map(([l, e]) => ({ lid: l.slice(0, 8), node: e.id, host: e.host, why: e.why, reads: e.n, since: new Date(e.first).toISOString(), doomed: !!e.armed })); }
  // t2844 zv: a lease marked dead only because its NEW instance failed the (old) bring-up checks is re-checked: reply of the host -> instance -> /health standby + host cert on the user port.
  //   Alive + cert ok -> unmarkDead (host burn undone, extends resume) and the instance becomes a candidate again (S as usual). Bounded: every reviveEveryMs (10 min), reviveMax tries per lease,
  //   only 'new instance ...' / 'instance unreachable ...' dead reasons (never rejected extends / host refusals), only with >= 2 h prepaid left. State in /health selfheal.bringUp.
  async reviveTick() { const pol = this.policy; if (pol.reviveNew === false || !pol.autoReplace || !this.probe || !this.chain.replyFromHost || !(this.secrets && this.secrets.has())) return;
    if (Date.now() < (this.reviveAt || 0)) return; this.reviveAt = Date.now() + (pol.reviveEveryMs ?? 10 * 60_000);
    const meta = this.deadMeta || {}, rv = (this.reviveN ||= new Map()), st = (this.reviveState ||= new Map()), t = await this.chain.table(), now = await this.chain.now();
    for (const r of t) { const dm = meta[r.lid]; if (!dm || !this.deadLids.has(r.lid) || !/^(new instance|instance unreachable)/.test(String(dm.why))) continue;
      const n = rv.get(r.lid) || 0, rec = { lid: r.lid.slice(0, 8), why: String(dm.why).slice(0, 80), tries: n, at: new Date().toISOString(), result: null }; st.set(r.lid, rec);
      if (n >= (pol.reviveMax ?? 6)) { rec.result = 'gave up after ' + n + ' tries'; continue; }
      let left = 0; try { left = (await this.chain.prepaid(r.lid)) - now; } catch {} if (left < 2 * 3600) { rec.result = 'less than 2 h prepaid left: not revived'; continue; }
      rv.set(r.lid, n + 1); rec.tries = n + 1;
      const tx = await this.chain.replyFromHost(addressOfId(Buffer.from(r.host20, 'hex'))); if (!tx) { rec.result = 'no host reply found'; continue; }
      const ri = (this.replyInfoFn || replyInfo)(tx, this.secrets.sec.msgPriv); if (!ri.ok) { rec.result = 'reply not usable: ' + ri.why; continue; }
      let h = null; try { h = await this.probe(ri.instance.domain, ri.instance.gp_tcp_port); } catch {}
      if (!h || !h.pub || h.state !== 'standby') { rec.result = !h ? 'instance does not answer /health' : 'instance state ' + (h.state || 'unknown') + ' (need standby)'; continue; }
      const c = { host: ri.instance.domain, port: ri.instance.gp_tcp_port, uport: ri.instance.user_port, ref: tx.hash, at: Date.now(), revived: true }, tb = await this.candTlsWhy(c, h);
      if (tb) { rec.result = 'still not ok: ' + tb; continue; }
      this.lastTable = t; this.unmarkDead(r.lid, 'revived: instance ' + ri.instance.domain + ' is up (standby), ' + (c.tlsHow || 'cert ok'));
      this.localCands = this.localCands.filter(x => !(x.host === c.host && x.port === c.port)); this.localCands.push(c); rec.result = 'REVIVED'; this.ev('lease REVIVED (instance up, standby, cert ok)', c.host, c.port); }
    for (const l of [...st.keys()]) if (!t.some(r => r.lid === l)) st.delete(l); }
  bringUpStatus() { return { candidates: (this.localCands || []).map(c => ({ host: c.host, port: c.port, uport: c.uport || null, verified: !!c.verified, tlsTries: c.tlsTries || 0, tlsSoft: !!c.tlsSoft, tls: c.tlsHow || null, revived: !!c.revived, ageMin: Math.round((Date.now() - c.at) / 60_000) })),
    revive: [...(this.reviveState || new Map()).values()] }; }
  async rowOfDomain(dom) { const d0 = String(dom || '').toLowerCase(); for (const r of (this.lastTable || [])) { const d = String(r.domain || await this.domainOf(r.host20) || '').toLowerCase(); if (d && d === d0) return r; } return null; }
  // t2844 zv (Lexx 03:44 13.12): a STANDBY candidate serves plain http on its gp port (health + /join only, no TLS until it has joined), so tlsVerify(gp port) could never pass:
  //   every new instance was 'TLS not browser-trusted' after 15 min -> lease marked dead, host penalised, slot burned for 24 h (212D6FBA 12.12 11:05, 0202B4CF 13.12 03:08; both ARE alive, standby, host certs valid).
  //   Now a standby is checked on its HotPocket USER port (that port carries the host's CA cert: the same cert the node reads from cfg/tlscert.pem). ok -> join; a real cert error -> hard;
  //   no answer / reset / timeout on a standby = soft (unverifiable, never a dead mark, after tlsSoftMs it joins and the existing tlsScan dooms a bad cert after the join). No TLS port known -> join.
  async candTlsWhy(c, h) { let why = healthTlsBad(h); if (why || !this.tlsVerify) return why;
    const standby = !!(h && h.state === 'standby'), vport = standby ? c.uport : c.port; c.tlsTries = (c.tlsTries || 0) + 1; c.tlsSoft = false;
    if (!vport) { c.tlsHow = 'no TLS port known: joins, tlsScan checks the cert after the join'; return null; }
    let r = null; try { r = await this.tlsVerify(c.host, vport); } catch {}
    c.tlsHow = (standby ? 'user port ' : 'gp port ') + vport + ': ' + (r ? (r.ok === true ? 'cert ok' : r.code || 'error') : 'no result');
    if (r && r.ok === true) return null;
    if (standby && (!r || r.ok === null)) { c.tlsSoft = true; c.tlsSoftAt ||= Date.now();
      return Date.now() - c.tlsSoftAt >= (this.policy.tlsSoftMs ?? 30 * 60_000) ? null : 'TLS not verifiable now (' + (r ? r.code : 'error') + ')'; }
    return 'TLS verify ' + (r ? r.code : 'error'); }
  // t2061u: owner-listed leases to ABANDON (cluster.ops.abandonLids, LID prefixes >= 8 hex): never extended, counted as doomed -> replaced when it lapses
  abandonedOps(table = null) { const pre = (this.policy.abandonLids || []).map(x => String(x).toUpperCase()).filter(x => /^[0-9A-F]{8,64}$/.test(x)); if (!pre.length) return [];
    const lids = table ? table.map(r => r.lid) : [...(this.lastTable || [])].map(r => r.lid); return lids.filter(l => pre.some(x => String(l).toUpperCase().startsWith(x))); }
  // t2248: owner list (settings) + the captain's hard-coded no-extend list (LID prefix AND host must match)
  abandoned(table = null) { const rows = table || [...(this.lastTable || [])]; const out = new Set(this.abandonedOps(rows)); for (const r of rows) if (captainNoExtend(r)) out.add(r.lid); return [...out]; }
  // replacement only: (a dead roster node OR a doomed live lease) AND live leases < max 5 AND healthy (non-doomed) leases < target
  async needReplacement(deadRoster) { const t = await this.chain.table(), doomed = [...this.doomedLids()].filter(l => t.some(r => r.lid === l)).length;
    let mxn = null; try { mxn = (await this.chain.hookParams()).MXN; } catch {} if (mxn) this.lastMxn = mxn; if (mxn && t.length >= mxn) return false;   // t2230: the hook counts every owned token (dead too): an A now = tecHOOK_REJECTED
    if (this.standbyN() > 0) return acqCap({ tokens: t.length, doomed, mxn, maxLeases: this.maxLeases(), spare: this.policy.spare, leaseRows: this.policy.leaseRows }).free;   // t2250/t2380: live target 7, + spare seats only for doomed leases (spare 0 / leaseRows 7 default = as t2370)
    return t.length < this.maxNodes() && (deadRoster.length > 0 || doomed > 0) && t.length - doomed < Math.min(this.policy.target || 5, this.maxNodes()); }
  // t2067u hot standby: cluster.ops.standby = 0..2 extra pre-leased, pre-installed, full mesh nodes whose keys sit in roster v5 standby slots
  standbyN() { return Math.max(0, Math.min(HARD_MAX_STANDBY, Number(this.policy.standby || 0))); }
  maxLeases() { return this.maxNodes() + this.standbyN(); }
  // t2219: while live leases < target+standby, retry A in 3 min (not 15)
  acqBackoffMs() { return ((this.lastTable || []).length < this.maxLeases()) ? (this.policy.acqRetryMs ?? 60_000) : (this.policy.acquireBackoffMs || 15 * 60_000); }   // t2228: 3 min -> 60 s
  armAcqBackoff() { this.acqBackoff = Date.now() + this.acqBackoffMs(); }
  standbyKey(roster, pubHex) { return (roster.standby || []).find(s => s.pubHex === String(pubHex).toUpperCase()) || null; }
  promotable(roster, pubHex, now) { const s = this.standbyKey(roster, pubHex); return !!(s && this.standbyN() > 0 && now - s.at >= (roster.SBA ?? 3600)); }
  maxNodes() { return Math.min(HARD_MAX_NODES, this.policy.maxNodes || HARD_MAX_NODES, this.policy.target || HARD_MAX_NODES); }
  pubOf(id) { const p = this.peers.find(x => x.id === id); return p ? String(p.pub).toUpperCase() : null; }
  // t2061: cluster.ops.coordOrder (owner list of node ids, e.g. wallets with XAH first): the first LIVE id in it coordinates (it pays relay fees);
  // ids not in the list come after, lowest first (default = lowest live id, as before)
  // t2064u payer failover: with cluster.ops.coordMinDrops, a node whose wallet (on the ledger) holds less is skipped, so the next FUNDED
  // node in coordOrder (then the rest, lowest id first) coordinates and pays. Every node reads the same ledger -> same choice. If no
  // node is funded, the order without the balance filter applies (as before). Balances are cached for coordBalMs (default 2 min).
  async walletDrops(id) { const p = (this.peers || []).find(x => x.id === id); if (!p || !this.chain.xahBalance) return null;
    const c = (this.balCache ||= new Map()), e = c.get(id); if (e && Date.now() - e.at < (this.policy.coordBalMs ?? 120_000)) return e.v;
    let v = null; try { v = await this.chain.xahBalance(addressOfPub(String(p.pub).toUpperCase())); } catch { return e ? e.v : null; }
    c.set(id, { v, at: Date.now() }); return v; }
  // t2651 (audit H3/H4/H5): ONE shared payer order, from the ledger + mesh (same inputs on every node): live ids (coordOrder first, then lowest id),
  // ROSTER key holders before non-roster nodes (a non-roster node gets no cluster keys: it cannot A), nodes whose OWN lease is doomed on the ledger
  // dropped at once (not when the token lapses), then the funded filter (>= coordMinDrops); nobody funded -> highest balance first (was: lowest id).
  async rosterCached() { const c = this.roCache; if (c && Date.now() - c.at < 60_000) return c.v; let v = null; try { v = await this.chain.roster(); } catch { return c ? c.v : null; } this.roCache = { v, at: Date.now() }; return v; }
  walletCached(id, maxAgeMs = 10 * 60_000) { const e = (this.balCache || new Map()).get(id); return e && Date.now() - e.at < maxAgeMs ? e.v : null; }
  async domainOf(h20) { const c = (this.domCache ||= new Map()), e = c.get(h20); if (e && Date.now() - e.at < 10 * 60_000) return e.v; let v = null; try { v = this.chain.hostDomain ? await this.chain.hostDomain(h20) : null; } catch { return e ? e.v : null; } c.set(h20, { v, at: Date.now() }); return v; }
  // t2651 H3: settings peers whose own lease row is doomed by LEDGER evidence only (local dead marks are not used: nodes would disagree)
  async doomedNodes() { const c = this.dnCache; if (c && Date.now() - c.at < (this.policy.staleCacheMs ?? 60_000)) return c.v;
    const out = new Map(), pol = this.policy;
    try { if (this.chain.table && this.chain.hostDomain && this.chain.prepaid) { const now = await this.chain.now(), t = await this.chain.table(), byDom = new Map(), low = new Map(); let healthy = 0;
      for (const r of t) { const d = String(await this.domainOf(r.host20) || '').toLowerCase(); if (d) byDom.set(d, r); }
      for (const p of (this.settings?.peers || [])) { const r = byDom.get(String(p.host || '').toLowerCase()); if (!r) continue;   // no matching row = unknown, never excluded
        let why = null;
        if (this.abandoned([r]).length) why = 'own lease abandoned / no-extend';
        else if (pol.autoReplace && this.chain.hostRep) { const rep = await this.chain.hostRep(r.host20); if (rep !== null && rep !== undefined && rep < (pol.mrp || 200)) why = 'own host reputation ' + rep + ' < MRP'; }
        if (why) { out.set(p.id, why); continue; }
        const hz = await this.chain.prepaid(r.lid), ml = Number(pol.coordMinLeftS ?? 7200); if (hz && ml > 0 && hz - now < ml) low.set(p.id, 'own lease ' + Math.round((hz - now) / 60) + ' min left'); else healthy++; }
      if (healthy > 0) for (const [id, w] of low) out.set(id, w); } } catch { if (c) return c.v; }   // 'little time left' counts only while some node's own lease is healthy (not in a cluster-wide catch-up)
    this.dnCache = { v: out, at: Date.now() }; return out; }
  async coordSeq() { const l = this.live(), ord = Array.isArray(this.policy.coordOrder) ? this.policy.coordOrder : [];
    let seq = [...ord.filter(id => l.includes(id)), ...l.filter(id => !ord.includes(id)).sort((a, b) => a - b)];
    const ro = await this.rosterCached(); if (ro && Array.isArray(ro.keys)) { const rk = new Set(ro.keys.map(k => String(k.pubHex).toUpperCase())), isR = id => rk.has(this.pubOf(id) || ''); seq = [...seq.filter(isR), ...seq.filter(id => !isR(id))]; }
    { const bad = await this.doomedNodes(), rbad = this.rpcBadNodes(); for (const [id, w] of rbad) if (!bad.has(id)) bad.set(id, 'rpc: ' + w);
      const s2 = seq.filter(id => !bad.has(id)); if (s2.length && s2.length < seq.length) { const k = [...bad.keys()].sort((a, b) => a - b).join(','); if (k !== this.doomNoted) { this.doomNoted = k; this.ev('payer order: dropping doomed / RPC-sick node(s)', [...bad].map(([i, w]) => i + ' (' + w + ')').join('; ')); } seq = s2; } }
    const min = Number(this.policy.coordMinDrops || 0);
    if (min > 0) { const f = [], all = []; for (const id of seq) { const v = await this.walletDrops(id); if (v !== null) all.push([id, v]); if (v !== null && v >= min) f.push(id); }
      if (f.length) return f;
      if (all.length) return all.sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(x => x[0]);   // t2651 H5: nobody funded -> highest balance pays
    }
    return seq; }
  // main coordinator (A/S/N/C/B/Q/U/X, top-ups): first of the shared order, NO stale shift (t2651 H4: the shift applies to extends only)
  async coordId() { const f = await this.coordSeq(); this.lastSeq = f; return f[0]; }
  // extend renewer: the shared order shifted by the ledger-derived stale count (t2642 captain t2643u), roster holders first
  async extCoordId() { const f = await this.coordSeq(); const sh = await this.staleShift(); this.lastShift = sh; return f.length ? f[sh % f.length] : undefined; }
  // t2651 H4: overdue of the leases the extend loop WOULD extend (same exclusions, ledger/mesh only): not abandoned / no-extend, host rep >= MRP, its node
  // on my mesh (a dead peer's lease is deliberately not extended), and a lease first seen < 30 min ago with <= 2 h left (a fresh 1-moment A) is not 'overdue'. Every node reads the same ledger -> same shift. renewStaleS 0 = off.
  async staleShift() { const S = Number(this.policy.renewStaleS ?? 5400), W = Number(this.policy.extWatchdogS ?? 7200);
    if ((!(S > 0) && !(W > 0)) || !(Number(this.policy.renewAtS) > 0) || this.policy.extend === false || !this.chain.table || !this.chain.prepaid) { this.lastOverdue = []; return 0; }
    const c = this.staleCache; if (c && Date.now() - c.at < (this.policy.staleCacheMs ?? 60_000)) return c.v;
    let v = 0; const overdue = []; try { const now = await this.chain.now(), renew = Math.max(this.policy.renewAtS || 0, this.policy.aheadS || 0) || 43200, pol = this.policy; let worst = 0;
      const live = new Set(this.live()), peerOfDom = new Map((this.settings?.peers || []).map(p => [String(p.host || '').toLowerCase(), p.id]));
      for (const r of await this.chain.table()) { if (this.abandoned([r]).length) continue;
        if (this.doomedLids(false).has(r.lid)) continue;   // t2852 zy + t3040: TLS / rep / RPC-sick doomed leases are deliberately not extended
        if (pol.autoReplace && this.chain.hostRep) { const rep = await this.chain.hostRep(r.host20); if (rep !== null && rep !== undefined && rep < (pol.mrp || 200)) continue; }
        if (this.chain.hostDomain) { const d = String(await this.domainOf(r.host20) || '').toLowerCase(); if (d && peerOfDom.has(d) && !live.has(peerOfDom.get(d))) continue; }
        const hz = await this.chain.prepaid(r.lid); if (!hz) continue;
        const fs = (this.lidSeen ||= new Map()); if (!fs.has(r.lid)) fs.set(r.lid, { now, ms: Date.now() });   // first sight (ledger time); a NEW 1-moment lease is not 'overdue' for 30 min
        const seen = fs.get(r.lid); if (hz - now <= 7200 && Date.now() - seen.ms < 30 * 60_000 && seen.now > hz - renew) continue;
        const over = now - (hz - Math.min(renew, Number(pol.staleBaseS ?? 43200))); if (over > worst) worst = over;
        if (W > 0 && over >= W) overdue.push({ lid: String(r.lid).slice(0, 8), leftH: Math.round((hz - now) / 36) / 100, overdueMin: Math.round(over / 60) }); }
      let sv = S > 0 ? Math.floor(worst / S) : 0;
      if (W > 0 && worst >= W && sv === 0) sv = Math.max(1, Math.floor(worst / W));   // t3040 Item 3: guaranteed >2 h overdue E takeover
      v = Math.min(64, sv);
      if (v > 0 && v !== (c && c.v)) this.ev('renewer stale: a live lease is ' + Math.round(worst / 60) + ' min past its renew slot -> extend renewer shift ' + v + (W > 0 && worst >= W ? ' (E-watchdog >2h takeover)' : '')); }
    catch { v = c ? c.v : 0; }
    this.lastOverdue = overdue; this.staleCache = { v, at: Date.now() }; return v; }
  extWatchdogStatus() { const W = Number(this.policy.extWatchdogS ?? 7200), overdue = this.lastOverdue || [], sh = this.lastShift || 0;
    return { thresholdS: W, overdue, takeover: overdue.length > 0 && sh > 0, shift: sh, primary: (this.lastSeq && this.lastSeq[0]) ?? null, renewer: this.lastExtCoord ?? null }; }
  async isCoord(roster) { const l = this.live(); if (l.length < Math.max(1, roster.M) && !(this.degr && this.degr.degraded)) return false;   // t2147: degraded -> a lone node coordinates
    const c = await this.coordId(); if (c !== this.lastCoord) { if (this.lastCoord !== undefined) this.ev('coordinator now node', c, c === this.id ? '(me, paying)' : ''); this.lastCoord = c; }
    return c === this.id; }
  async isExtCoord(roster) { const l = this.live(); if (l.length < Math.max(1, roster.M) && !(this.degr && this.degr.degraded)) return false;
    const c = await this.extCoordId(); if (c !== this.lastExtCoord) { if (this.lastExtCoord !== undefined) this.ev('extend renewer now node', c, c === this.id ? '(me, paying E)' : '', 'shift ' + (this.lastShift || 0)); this.lastExtCoord = c; }
    return c === this.id; }
  // t2063u one-shot gate { slot, epoch }: true only while the ON-LEDGER roster epoch equals it (a successful N bumps E, so it cannot repeat)
  onceOk(o, roster) { return !!(o && Number.isInteger(o.slot) && Number.isInteger(o.epoch) && roster && roster.E === o.epoch); }
  mySlot(roster) { const k = roster.keys.find(k => k.pubHex === this.key.pubHex); if (k) return k.slot;
    const q = (roster.pending || []).find(x => x.pubHex === this.key.pubHex); return q && this.degr && this.degr.degraded ? 0x10 + q.slot : null; }   // t2147: pending key signs in degraded mode only
  // t2147: ledger liveness (lease v4 'L''V'..ki) -> degraded state; refreshed every tick
  async refreshDegraded(roster) { if (!this.policy.degraded || !this.chain.liveness) { this.degr = null; return null; }
    try { const vt = await this.chain.liveness(), now = await this.chain.now(); const d = degradedState({ vt, roster, now, liv: this.policy.liv });
      if (d.degraded && !(this.degr && this.degr.degraded)) this.ev('DEGRADED: live roster keys ' + d.liveK + ' < M ' + roster.M + ' -> 1-signer lease mode');
      if (!d.degraded && this.degr && this.degr.degraded) this.ev('quorum back: ' + d.liveK + ' live roster keys');
      this.degr = { ...d, vt }; } catch (e) { this.ev('liveness read failed', e.message); } return this.degr; }
  markDead(lid, why) { if (this.deadLids.has(lid)) return; this.deadLids.add(lid); this.acqBackoff = 0; this.saveDead(lid, why); this.ldCache = null;
    const row = (this.lastTable || []).find(r => r.lid === lid); if (row) { this.penalty.noteLoss(row.host20, { leasedAtS: row.at ?? null, why }); try { this.penalty.noteLoss(addressOfId(Buffer.from(row.host20, 'hex')), { leasedAtS: row.at ?? null, why }); } catch {} }
    this.ev('lease DEAD (' + why + '): no more extends, replacement now', String(lid).slice(0, 8)); }
  // t2642: undo a dead mark that turned out to be a duplicate-extend reject (the lease was extended by another renewer)
  unmarkDead(lid, why) { if (!this.deadLids.has(lid)) return; this.deadLids.delete(lid); this.ldCache = null;
    { const row = (this.lastTable || []).find(r => r.lid === lid); if (row && this.penalty.undoLoss) { this.penalty.undoLoss(row.host20); try { this.penalty.undoLoss(addressOfId(Buffer.from(row.host20, 'hex'))); } catch {} } }   // t2651 H3: a false dead mark no longer burns the host
    if (this.deadMeta && this.deadMeta[lid]) { delete this.deadMeta[lid]; const f = this.policy.deadFile; if (f) try { wrF(f + '.tmp', JSON.stringify(this.deadMeta)); mvF(f + '.tmp', f); } catch (e) { this.ev('dead file not written', e.message); } }
    this.ev('lease NOT dead after all (' + why + '): extends resume', String(lid).slice(0, 8)); }
  sign(d) { return edSign(null, d, this.key.priv).toString('hex').toUpperCase(); }
  // ---------- per-op: digest from a body after the node's own checks (null + why when refused) ----------
  async check(kind, b) {
    const ch = this.chain, now = await ch.now(), pol = this.policy;
    if (kind === 'X') {   // t2560: I am alive and in a live mesh -> sign the cancel of a pending captain restore request (split-brain guard)
      if (pol.qCancel === false) return { why: 'qCancel off' };
      if (!ch.qPending) return { why: 'chain has no Q reader' };
      const qp = await ch.qPending(); if (!qp || !Number.isInteger(b.t1) || qp.t1 !== b.t1) return { why: 'no pending Q1 with this t1 on the ledger' };
      const ro = await ch.roster(); if (this.live().length < Math.max(1, ro.M)) return { why: 'mesh below roster M: not cancelling (restore may be real)' };
      return { digest: qCancelDigest(this.pool20, b.t1) };
    }
    if ((kind === 'A' || kind === 'E') && !(b.lxp > now && b.lxp <= now + pol.cxpS)) return { why: 'LXP not fresh' };
    if ((kind === 'A' || kind === 'E') && this.caps) { const g = this.caps.leaseGuard(kind); if (!g.ok) return { why: g.why }; }   // t2570: rshuntFloorEvr blocks A only (Lexx 02:37)
    if (kind === 'E') {
      if (!pol.extend) return { why: 'extend disabled' };
      const t = await ch.table(); if (!t.find(r => r.lid === b.lid)) return { why: 'LID not in the lease table' };
      if (this.abandoned(t.filter(r => r.lid === b.lid)).length) return { why: 'lease abandoned by owner' };
      // t2313/t2380: a signer refuses an extend of a lease it holds dead / doomed (low rep, let-lapse), and of a host whose rep < MRP now
      if (this.deadLids.has(b.lid) || this.doomedLids(false).has(b.lid)) return { why: 'lease marked dead or doomed (low rep / let-lapse)' };
      if (pol.autoReplace && this.chain.hostRep) { const row = t.find(r => r.lid === b.lid); const rep = row && await this.chain.hostRep(row.host20);
        if (rep !== null && rep !== undefined && rep < (pol.mrp || 200)) return { why: 'host reputation ' + rep + ' < MRP, hook would reject' }; }
      const tok = await ch.token(b.lid); if (!tok || tok.Owner !== this.pool) return { why: 'lease token missing / not ours' };
      const hz = await ch.prepaid(b.lid); if (hz !== b.hz) return { why: 'prepaid-until differs from my view' };
      if (this.deadLids.has(b.lid)) return { why: 'lease marked dead (hook rejected an extend)' };
      const hp = await ch.hookParams(), spent = await ch.spentToday();
      { const pl = extendPlan({ hz, now, msz: hp.MSZ, ahd: hp.AHD, mxm: hp.MXM, renewAtS: Math.max(pol.renewAtS || 0, pol.aheadS || 0), momMax: pol.momMax });
        if (b.keepalive) { const ro = await ch.roster(); await this.refreshDegraded(ro);   // my own ledger view: liveness really getting old?
          if (!this.degr || this.degr.degraded || ro.keys.filter(k => (this.degr.vt[k.slot] || 0) + pol.liv / 2 >= now).length >= Math.max(1, ro.M)) return { why: 'keepalive not needed (my view)' }; }
        if (!pl.due && !b.keepalive) return { why: pl.why };
        if (b.keepalive) { const room = Math.floor((hp.AHD - Math.max(0, hz - now)) / hp.MSZ); if (b.mom < 1 || b.mom > Math.min(room, hp.MXM, pol.momMax)) return { why: 'keepalive MOM out of range' }; }
        else if (b.mom > pl.mom) return { why: 'MOM above my plan' }; }
      const pre = BL.extendPrecheck({ mom: b.mom, mxm: hp.MXM, nowUnix: now + BL.RIPPLE_EPOCH, prepaidUntilRipple: hz, msz: hp.MSZ, ahd: hp.AHD, perMoment: BL.leaseUriPerMoment(tok.URI), ppcEVR: hp.PPC, spentTodayEVR: spent, dcpEVR: hp.DCP });
      if (!pre.ok) return { why: pre.why };
      return { digest: BL.extendDigest(this.pool20, b.lid, b.mom, b.lxp, hz) };
    }
    if (kind === 'A') {
      if (!pol.acquire) return { why: 'acquire disabled' };
      if (!pol.autoReplace) return { why: 'autoReplace off (t2017u: leases only to replace a dead node)' };
      const t = await ch.table(), hpA = await ch.hookParams();
      if (hpA.MXN && t.length >= hpA.MXN) return { why: 'hook MXN ' + hpA.MXN + ' reached (' + t.length + ' owned lease tokens; a dead one frees its row when it lapses)' };   // t2230
      if (this.caps) { const g = this.caps.maxLeasesGuard(t.length); if (!g.ok) return { why: g.why }; }   // t2570: restorerMaxLeases (lease token ceiling)
      let lostS = 0;   // t2843 zu: my own view of the lost roster slots (ledger table)
      { const low = await this.lowRepLids(t), dm = new Set([...low, ...this.abandoned(t), ...[...this.doomedLids(false)].filter(l => t.some(r => r.lid === l))]); lostS = this.lostSlots(t, dm);   // t2250 + t3040: my own view of doomed tokens (rep + abandoned + dead + TLS + RPC-sick)
        const ac = acqCap({ tokens: t.length, doomed: this.standbyN() > 0 ? dm.size : 0, mxn: hpA.MXN, maxLeases: this.maxLeases(), spare: this.standbyN() > 0 ? pol.spare : 0, leaseRows: pol.leaseRows });
        if (t.length >= ac.cap) return { why: 'already at max nodes (' + ac.cap + ' lease tokens: ' + this.maxLeases() + ' live + ' + (ac.cap - this.maxLeases()) + ' swap seat(s))' };
        if (this.standbyN() > 0 && t.length - dm.size >= this.maxLeases()) return { why: 'enough healthy leases incl. standby (my view)' }; }
      if (!(this.standbyN() > 0)) { const low = await this.lowRepLids(t), healthy = t.length - [...low].length;
        if (!(await this.deadRosterPeers(await ch.roster())).length && !low.size) return { why: 'no dead roster node and no doomed lease to replace (my view)' };
        if (healthy >= Math.min(pol.target || 5, this.maxNodes())) return { why: 'enough healthy leases (my view)' }; }
      if (!(this.acqTags || new Set()).has(b.host + ':' + b.lxp) && this.acqCount() >= (pol.maxAcquirePerDay || 2) + (pol.maxReplacePerDay || 0) + (lostS > 0 ? this.replHardCap(lostS) : 0)) return { why: 'acquire+replace limit per 24h reached (my view; lost slots ' + lostS + ', hard cap ' + this.replHardCap(lostS) + ')' };   // t2843 zu + t3043 Item 4 Fix 4
      if (this.penalty.blocked(hexU(accountIdOf(b.host)))) return { why: 'host penalised (burned a lease early)' };
      if (ch.hostDomain) { const nb = brandOf(await ch.hostDomain(hexU(accountIdOf(b.host))));   // t2147: one lease per host brand
        if (nb) for (const r of t) if (brandOf(await ch.hostDomain(r.host20)) === nb) return { why: 'host brand already leased (' + nb + ')' }; }
      { const hp = await ch.hookParams(); if (!(hp.PPC <= Math.min(HARD_MAX_EVR, 2 * (pol.hardCap ?? 0.011)) + 1e-12)) return { why: 'hook PPC above the host-picker ceiling' }; }   // t2764: escalation max = min(2 x hardCap, 0.022)
      if (hostExcluded({ address: b.host }, [...EXCLUDE_HOSTS, ...(Array.isArray(pol.excludeHosts) ? pol.excludeHosts : [])])) return { why: 'host excluded (blacklist)' };   // t2764
      if (t.some(r => r.host20 === hexU(accountIdOf(b.host)))) return { why: 'host already leased' };
      const hc = await ch.hostCheck(b.host); if (hc.why) return { why: hc.why };
      if (!(hc.offers || [hc.ltk]).map(x => String(x).toUpperCase()).includes(String(b.p.ltk).toUpperCase())) return { why: 'LTK is not a current lease offer of that host' };
      if (hc.country && t.some(r => r.country.toUpperCase() === String(hc.country).toUpperCase())) return { why: 'country already leased (CPC)' };
      const v = await verifyAcquire(b.p, { pool: this.pool20, expectOwner: this.owner, hostKeyFromLedger: await ch.messageKey(b.host) });
      if (!v.ok) return { why: v.why };
      if (v.digest && b.p.lxp !== b.lxp) return { why: 'lxp mismatch' };
      this.acqCount(); const tag = b.host + ':' + b.lxp; if (!(this.acqTags ||= new Set()).has(tag)) { this.acqTags.add(tag); this.acqLog.push(Date.now()); (this.acqTagT ||= new Map()).set(tag, Date.now()); this.saveAcq(); }   // t2838: persisted
      return { digest: v.digest, memo: v.memo };
    }
    if (kind === 'Q') {   // t2147 roster v6: pending key into a dead slot (degraded only)
      const r = await ch.roster(); if (!(this.degr && this.degr.degraded)) return { why: 'not degraded' };
      if ((r.P || 0) !== b.epoch) return { why: 'pending counter differs' };
      if (pendingTarget({ vt: this.degr.vt, roster: r, now, liv: pol.liv, dst: pol.dst }) !== b.slot) return { why: 'slot is not a dead slot without live pending key' };
      const p = this.peers.find(x => String(x.pub).toUpperCase() === b.newKey); if (!p || !this.live().includes(p.id)) return { why: 'new key is not a live cluster peer' };
      if (r.keys.some(k => k.pubHex === b.newKey) || (r.pending || []).some(k => k.pubHex === b.newKey)) return { why: 'key already roster/pending' };
      return { digest: pendDigest(this.pool20, b.slot, b.newKey, b.epoch) };
    }
    if (kind === 'U') {   // t2147 roster v6: pending key promotes itself after probation (degraded only)
      const r = await ch.roster(), q = (r.pending || []).find(x => x.slot === b.slot);
      if (!(this.degr && this.degr.degraded) || !q || q.pubHex !== b.newKey || now - q.at < pol.prb || r.E !== b.epoch) return { why: 'no promotable pending key' };
      return { digest: rosterDigest(this.pool20, b.slot, b.newKey, b.epoch) };
    }
    if (kind === 'N') {
      const r = await ch.roster(), once = this.onceOk(pol.rotateOnce, r);   // t2063u: ONE rotation into one slot at one roster epoch
      const promo = !!b.newKey && this.promotable(r, b.newKey, now);   // t2067u: standby key registered >= SBA ago -> instant, no RLT
      if (!pol.rotate && !once && !promo) return { why: 'rotate disabled' };
      if (!pol.rotate && !promo && b.slot !== pol.rotateOnce.slot) return { why: 'one-shot rotation is for slot ' + pol.rotateOnce.slot + ' only' };
      if (r.E !== b.epoch) return { why: 'epoch differs' };
      if (!promo && now - (r.T || 0) < (r.RLT ?? 86400)) return { why: 'rotation rate limit (RLT)' };
      const cur = r.keys.find(k => k.slot === b.slot);
      if (b.newKey) {
        if (r.keys.some(k => k.pubHex === b.newKey)) return { why: 'new key already in the roster' };
        const p = this.peers.find(x => String(x.pub).toUpperCase() === b.newKey); if (!p) return { why: 'new key is not a cluster peer' };
        if (!this.live().includes(p.id)) return { why: 'new node not reachable from me' };
        if (!(await this.leaseOk(this.settings?.peers?.find(x => x.id === p.id) || p))) return { why: 'new node lease is dead or gone (t2230)' };
      } else if (!cur || r.keys.length - 1 < Math.max(1, Math.floor((r.keys.length - 1) / 2) + 1)) return { why: 'removal not allowed' };
      if (cur) { const id = this.peers.find(x => String(x.pub).toUpperCase() === cur.pubHex)?.id;
        if (id !== undefined && this.live().includes(id)) {   // t2247: an alive slot node only via promotion, only if MY link watch marks it and a lease slot is free
          let ls = null; try { ls = promo && pol.autoReplace ? await this.linkState() : null; } catch {}
          if (!(ls && ls.slotFree && ls.peer.id === id)) return { why: 'current slot node is alive' }; }
        else {
        const since = id === undefined ? 0 : (this.seenAt.get(id) ?? Date.now());
        if (id !== undefined && Date.now() - since < this.policy.deadMs) return { why: 'slot node not dead long enough' }; } }
      return { digest: rosterDigest(this.pool20, b.slot, b.newKey, b.epoch) };
    }
    if (kind === 'B') {   // t2067u: register a live non-roster peer as hot standby key j (roster v5: OP N, NSL 0x10+j)
      if (!this.standbyN()) return { why: 'standby off' };
      const r = await ch.roster(), j = b.slot - 0x10;
      if (!(j >= 0 && j < this.standbyN())) return { why: 'standby slot out of range' };
      if (r.C !== b.epoch) return { why: 'standby counter differs' };
      if (now - (r.U || 0) < (r.RLB ?? 3600)) return { why: 'standby rate limit (RLB)' };
      if (!b.newKey || r.keys.some(k => k.pubHex === b.newKey) || (r.standby || []).some(s => s.pubHex === b.newKey)) return { why: 'key already roster/standby' };
      const p = this.peers.find(x => String(x.pub).toUpperCase() === b.newKey); if (!p) return { why: 'new key is not a cluster peer' };
      if (!this.live().includes(p.id)) return { why: 'standby node not reachable from me' };
      if (!(await this.leaseOk(this.settings?.peers?.find(x => x.id === p.id) || p))) return { why: 'standby node lease is dead or gone (t2230)' };
      const cur = (r.standby || []).find(s => s.sslot === j);
      if (cur) { const id = this.peers.find(x => String(x.pub).toUpperCase() === cur.pubHex)?.id;   // overwrite only a DEAD standby
        if (id !== undefined && (this.live().includes(id) || Date.now() - (this.seenAt.get(id) ?? Date.now()) < pol.deadMs)) return { why: 'standby slot node is alive' }; }
      return { digest: standbyDigest(this.pool20, j, b.newKey, b.epoch) };
    }
    if (kind === 'S') {
      const cur = this.settings; if (!cur || !this.probe) return { why: 'no settings / probe' };
      if (b.v !== (cur.v || 0) + 1) return { why: 'settings version differs' };
      const listed = (cur.candidates || []).some(c => c.host === b.cand.host && c.port === b.cand.port);
      if (!listed) {   // autonomous: the candidate comes from a host reply; every node decrypts that reply itself with the cluster MessageKey
        if (!b.cand.ref || !this.secrets || !this.secrets.has()) return { why: 'not a listed candidate (and no reply I can check)' };
        const tx = await ch.replyTx(b.cand.ref), ri = replyInfo(tx, this.secrets.sec.msgPriv); if (!ri.ok) return { why: 'reply: ' + ri.why };
        if (ri.instance.domain !== b.cand.host || ri.instance.gp_tcp_port !== b.cand.port) return { why: 'candidate differs from the decrypted reply' };
        if (!(await ch.table()).some(r => r.host20 === hexU(accountIdOf(ri.host)))) return { why: 'reply host is not in our lease table' };
      }
      if (cur.peers.some(p => p.pub.toUpperCase() === String(b.cand.pub).toUpperCase())) return { why: 'already a peer' };
      let h = null; try { h = await this.probe(b.cand.host, b.cand.port); } catch {}
      if (!h || String(h.pub).toUpperCase() !== String(b.cand.pub).toUpperCase()) return { why: 'candidate key not confirmed by my probe' };
      if (this.policy.tlsDoom !== false) { const tb = healthTlsBad(h); if (tb) return { why: 'candidate player TLS not browser-trusted: ' + tb };   // t2836
        if (this.tlsVerify) { let tv = null; try { tv = await this.tlsVerify(b.cand.host, b.cand.port); } catch {} if (tv && tv.ok === false) return { why: 'candidate TLS verify ' + tv.code }; } }
      const rs = await ch.roster(), table = await ch.table();
      const now = await ch.now(), liv = (this.policy && this.policy.liv) || null;
      for (const r of table) { try { r.domain = String(await ch.hostDomain?.(r.host20) || r.domain || ''); } catch {} }
      const next = withNewPeer(cur, b.cand, null, { table, roster: rs, hostOf: r => r.domain });
      const why = sGuardWhy(next, rs, now, liv); if (why) return { why }; return { digest: settingsDigest(next), next };
    }
    if (kind === 'C') {   // t2380: settings v+1 without ONE dead non-signer peer (no ledger tx; signatures like S)
      const cur = this.settings, d = b && b.drop; if (!cur || !this.probe) return { why: 'no settings / probe' };
      if (!d || b.v !== (cur.v || 0) + 1) return { why: 'settings version differs' };
      const p = cur.peers.find(x => x.id === d.id); if (!p || String(p.pub).toUpperCase() !== String(d.pub).toUpperCase() || p.host !== d.host) return { why: 'not a current settings peer' };
      const r = await this.cleanupCheck(p, { coord: false }); if (r.why) return { why: r.why };
      return { digest: r.digest, next: r.next };
    }
    return { why: 'unknown op' };
  }
  // t2380 op C: my own view. Refuse: self, any roster / standby / pending key (rotation N handles those), peer on my mesh or answering my
  // /health probe with its key, partition (live < aloneMin), not dead long enough (token gone >= goneMs, or silent >= silenceMs),
  // a game running / seats held (my view), live roster signers < M or settings invalid after the drop (sGuardWhy), live peers left
  // < max(M, minLive), and a DIFFERENT removal signed by me inside the cooldown. The coordinator also needs majorityUnreachable.
  async cleanupCheck(p, { coord = false } = {}) {
    const cp = cleanupPolicy(this.policy), ch = this.chain, cur = this.settings;
    if (!cp.on) return { why: 'peer cleanup off' };
    if (p.id === this.id) return { why: 'never remove myself' };
    const roster = await ch.roster(), pub = String(p.pub).toUpperCase();
    if ((roster.keys || []).some(k => String(k.pubHex).toUpperCase() === pub)) return { why: 'roster key (rotation N, not cleanup)' };
    if ((roster.standby || []).some(k => String(k.pubHex).toUpperCase() === pub) || (roster.pending || []).some(k => String(k.pubHex).toUpperCase() === pub)) return { why: 'standby / pending roster key' };
    const live = this.live(), surv = this.survivorOk(roster) && this.liveRosterSigners(roster) >= Math.max(1, roster.M || 1);   // t2838 zr (4): ledger outage + I can still gather M roster signatures
    if (live.length < cp.aloneMin && !surv) return { why: 'minority on my mesh (' + live.length + ' < ' + cp.aloneMin + ')' };
    if (live.includes(p.id)) return { why: 'peer is on my mesh' };
    if (this.idle && !this.idle()) return { why: 'game not idle (my view)' };
    const unseen = Date.now() - (this.seenAt.get(p.id) ?? Date.now());
    const table = []; for (const r of await ch.table()) { let dom = r.domain || ''; try { dom = String(await ch.hostDomain?.(r.host20) || dom || ''); } catch {} table.push({ ...r, domain: dom }); }
    const tokenGone = !peerDropWhy(p, { table, roster, hostOf: r => r.domain });
    if (!((tokenGone && unseen >= cp.goneMs) || unseen >= cp.silenceMs)) return { why: 'not dead long enough (unseen ' + Math.round(unseen / 60_000) + ' min, token ' + (tokenGone ? 'gone' : 'live') + ')' };
    let h = null; try { h = await this.probe(p.host, p.port); } catch {}
    if (h && String(h.pub || '').toUpperCase() === pub) return { why: 'peer answers my /health probe with its key' };
    if (coord && !(await this.majorityUnreachable(p, live, surv && live.length < cp.aloneMin))) return { why: 'no majority reports it unreachable' };
    const next = withoutPeer(cur, p.id), now = await ch.now();
    const g = sGuardWhy(next, roster, now, this.policy.liv || null); if (g) return { why: g };
    const liveLeft = next.peers.filter(x => live.includes(x.id)).length, floor = surv ? Math.max(roster.M || 0, 1) : Math.max(roster.M || 0, cp.minLive);   // t2838 zr (4): minLive no longer blocks clearing dead peers in a ledger outage
    if (liveLeft < floor) return { why: 'live peers left ' + liveLeft + ' < ' + floor };
    const digest = settingsDigest(next), cool = this.cleanup.coolWhy(digest.toString('hex'), surv ? Math.min(cp.cooldownMs, cp.outageCooldownMs) : cp.cooldownMs); if (cool) return { why: cool };
    return { digest, next, path: tokenGone ? 'token gone' : 'silent', unseen };
  }
  // t2380: coordinator side, at most ONE C in flight; lowest eligible id first (deterministic, like the shrink rule)
  async cleanupTick() {
    const cp = cleanupPolicy(this.policy); if (!cp.on || !this.settings || !this.probe) return null;
    if ([...this.props.values()].some(p => !p.relayed && (p.kind === 'S' || p.kind === 'C'))) return null;
    const live = this.live();
    for (const p of [...this.settings.peers].sort((a, b) => a.id - b.id)) { if (p.id === this.id || live.includes(p.id)) continue;
      const r = await this.cleanupCheck(p, { coord: true });
      if (r.why) { const k = p.id + ':' + r.why.replace(/\d+/g, '#'); if (this.cleanupNote.get(p.id) !== k) { this.cleanupNote.set(p.id, k); this.ev('peer cleanup: node ' + p.id + ' ' + p.host + ' kept: ' + r.why); } continue; }
      this.ev('peer cleanup: proposing removal of node ' + p.id + ' ' + p.host + ' (' + r.path + ', unseen ' + Math.round(r.unseen / 60_000) + ' min) -> settings v' + r.next.v);
      return this.propose('C', { drop: { id: p.id, host: p.host, pub: String(p.pub).toUpperCase() }, v: (this.settings.v || 0) + 1 });
    }
    return null;
  }
  // t2380: a peer dropped by a settings envelope whose lease token is still ours: no more extends (dead), replaced by the normal path
  async noteDropped(next) { try { const gone = (this.settings?.peers || []).filter(p => !next.peers.some(q => String(q.pub).toUpperCase() === String(p.pub).toUpperCase())); if (!gone.length) return;
    const t = await this.chain.table();
    for (const p of gone) for (const r of t) { const d = String(await this.chain.hostDomain?.(r.host20) || r.domain || '').toLowerCase(); if (d && d === String(p.host).toLowerCase()) this.markDead(r.lid, 'peer removed from settings v' + next.v + ' (dead node ' + p.id + ')'); } } catch (e) { this.ev('noteDropped error', e.message); } }
  // t2840 zs: survivor mode for /health (display only; survivorOk() decides as before). reason: 'hook-degraded' | 'roster-shrunk' | 'disabled' | null; since = ms epoch of the last change
  survNote(roster) { const off = this.policy.survivorMode === false, on = !off && this.survivorOk(roster), reason = off ? 'disabled' : !on ? null : (this.degr && this.degr.degraded) ? 'hook-degraded' : 'roster-shrunk';
    const p = this.surv; if (!p || p.on !== on || p.reason !== reason) this.surv = { on, since: Date.now(), reason }; }
  survivorStatus() { return this.surv ? { ...this.surv } : { on: false, since: null, reason: null }; }
  selfhealStatus() { const cp = cleanupPolicy(this.policy); return { survivor: this.survivorStatus(), cleanup: cp.on, silenceH: cp.silenceMs / 3600_000, goneMin: cp.goneMs / 60_000, cooldownH: cp.cooldownMs / 3600_000, minLive: cp.minLive, lastSigned: this.cleanup.status(), spare: Number(this.policy.spare || 0), leaseRows: Number(this.policy.leaseRows || 7), tls: this.tlsStatus(), rpc: this.rpcStatus(), extWatchdog: this.extWatchdogStatus(), rosterSync: this.rsync || null, acqBudget: { grow: this.budget.count('grow'), repl: this.budget.count('repl'), signed: this.acqCount(), exempt: this.budget.count('exempt'), lost: this.lastLost ?? null, hardCap: this.replHardCap(this.lastLost || 0), via: this.budgetVia || null, lapsed24h: this.lapsedRecent() }, aSkip: this.lastASkip || null, bringUp: this.bringUpStatus(), overlap: this.overlapStatus() }; }
  pkey(kind, b) { if (kind === 'X') return 'X:' + b.t1; return kind + ':' + (b.lid || b.host || (b.cand && b.cand.pub) || (b.drop && b.drop.pub) || b.slot) + ':' + (b.hz ?? b.epoch ?? b.v ?? b.lxp); }
  async propose(kind, b, akind = null) {
    const roster = await this.chain.roster(), k = this.pkey(kind, b);
    { const old = this.props.get(k); if (old && !old.relayed && Date.now() - (old.at0 || old.at || 0) > (this.policy.propExpireMs ?? Math.min(90_000, (this.policy.resendMs || 120_000) * 2))) { this.props.delete(k); this.ev('proposal expired without quorum, re-proposing', kind); } }   // t2020g: no stuck proposals
    if (this.done.has(k) || this.props.has(k)) return null;
    const c = await this.check(kind, b); if (!c.digest) { this.ev('own check refuses', kind, c.why); return null; }
    const need = (kind === 'Q' || kind === 'U' || ((kind === 'A' || kind === 'E') && this.degr && this.degr.degraded)) ? 1 : roster.M;   // t2147
    const p = { kind, b, digest: c.digest, memo: c.memo, next: c.next, sigs: new Map(), M: need, roster, at: Date.now(), at0: Date.now(), akind, exempt: kind === 'A' && !!this.nextExempt };   // t2843 zu: exempt = lost-slot A
    if (kind === 'A') this.nextExempt = false;
    const s = this.mySlot(roster); if (s !== null) p.sigs.set(s, this.sign(c.digest));
    if (kind === 'C') this.cleanup.note(c.digest.toString('hex'), b.drop.id, b.v);   // t2380 cooldown starts at my proposal/signature
    this.props.set(k, p);
    this.net.broadcast(this.id, { t: 'lops?', kind, b });
    return this.maybeRelay(k);
  }
  async onMsg(from, m) {
    if (m.t === 'lops?') {   // follower: check with my own view, sign, answer the proposer only
      const roster = await this.chain.roster(), s = this.mySlot(roster); if (s === null) return;
      const c = await this.check(m.kind, m.b); if (!c.digest) { this.ev('refuse', m.kind, c.why); this.net.send(this.id, from, { t: 'lops-', k: this.pkey(m.kind, m.b), slot: s }); return; }   // t2230: tell the proposer (it stops waiting for me)
      if (m.kind === 'C') this.cleanup.note(c.digest.toString('hex'), m.b.drop.id, m.b.v);   // t2380
      this.net.send(this.id, from, { t: 'lops!', k: this.pkey(m.kind, m.b), slot: s, sig: this.sign(c.digest) });
    } else if (m.t === 'lset') {
      const v = verifyEnvelope(m.env, await this.chain.roster());
      if (v.ok && (!this.settings || v.settings.v > (this.settings.v || 0))) { this.ev('settings envelope v' + v.settings.v + ' accepted'); await this.noteDropped(v.settings); this.onEnvelope && this.onEnvelope(m.env); }   // t2380: node-main adopts it when idle
      else if (!v.ok) this.ev('settings envelope refused', v.why);
    } else if (m.t === 'lops-') { const p = this.props.get(m.k); if (!p || p.sigs.has(m.slot)) return; (p.refused ||= new Set()).add(m.slot); await this.maybeRelay(m.k);
    } else if (m.t === 'lops!') {
      const p = this.props.get(m.k); if (!p || p.sigs.has(m.slot)) return;
      const rk = m.slot >= 0x10 ? (p.roster.pending || []).find(x => 0x10 + x.slot === m.slot) : p.roster.keys.find(x => x.slot === m.slot); if (!rk) return;
      let ok = false; try { ok = edVerify(null, p.digest, edPubKeyObject(rk.pubHex), Buffer.from(m.sig, 'hex')); } catch {}
      if (!ok) { this.ev('bad signature from slot', m.slot); (p.refused ||= new Set()).add(m.slot); await this.maybeRelay(m.k); return; }
      p.sigs.set(m.slot, m.sig); await this.maybeRelay(m.k);
    }
  }
  async maybeRelay(k) {
    const p = this.props.get(k); if (!p || p.sigs.size < p.M || p.relayed) return null;
    // t2147: wait briefly for every live signer (lease v4 liveness), then relay. t2228: a DEGRADED A/E (1 signature needed) waits up to
    // degradedCollectMs too: with >= M live roster signers the tx carries >= M signatures = normal mode (refreshes 'L''V', no DAQ/DDC cap).
    const degrRelay = (p.kind === 'A' || p.kind === 'E') && p.M < Math.max(1, p.roster.M || 1);
    const win = Math.max(this.policy.collectMs || 0, (degrRelay || p.kind === 'A' || p.kind === 'E') ? (this.policy.degradedCollectMs ?? 4000) : 0);   // t2230: every live roster key signs A/E -> its lease v4 'L''V' stays fresh (slot 1 was stale since 27.11)
    if (win > 0 && Date.now() - p.at < win) {
      const liveSigners = this.liveRosterSigners(p.roster);
      if (p.sigs.size + (p.refused ? p.refused.size : 0) < liveSigners) { if (!p.timer) p.timer = setTimeout(() => { p.timer = null; p.at = 0; this.maybeRelay(k).catch(e => this.ev('relay error', e.message)); }, win - (Date.now() - p.at)); return null; } }
    if (p.kind === 'A' && this.capActive(p.sigs.size >= Math.max(1, p.roster.M || 1))) {   // t2228: the hook would reject it (fee saved)
      this.props.delete(k); this.acqBackoff = Date.now() + 10 * 60_000;   // signers did not answer: do not burn their own-view A count every tick
      this.ev('A not relayed: ' + p.sigs.size + ' signatures and hook cap active (' + this.capBlock.why + '), retry in 10 min'); return null; }
    p.relayed = true; this.done.add(k);
    const sigs = [...p.sigs.entries()].slice(0, 5).map(([index, sigHex]) => ({ index, sigHex }));   // t2147: every collected signature (refreshes lease v4 liveness)
    const b = p.b; let inv;
    if (p.kind === 'S') {
      const env = { settings: p.next, sigs: [...p.sigs.entries()].map(([slot, sig]) => ({ slot, sig })) };
      this.net.broadcast(this.id, { t: 'lset', env });
      let pushed = null; try { pushed = this.push ? await this.push(b.cand.host, b.cand.port, env) : null; } catch (e) { pushed = 'push failed ' + e.message; }
      this.ev('settings v' + p.next.v, 'signed ' + env.sigs.length + '/' + p.M, 'pushed', pushed);
      this.onEnvelope && this.onEnvelope(env);
      return { kind: 'S', k, envelope: env, pushed };
    }
    if (p.kind === 'C') {   // t2380: dead-peer cleanup = settings envelope only (no ledger tx); every node adopts it when idle
      const env = { settings: p.next, sigs: [...p.sigs.entries()].map(([slot, sig]) => ({ slot, sig })) };
      this.net.broadcast(this.id, { t: 'lset', env });
      this.ev('peer cleanup: settings v' + p.next.v + ' without node ' + b.drop.id + ' ' + b.drop.host, 'signed ' + env.sigs.length + '/' + p.M);
      await this.noteDropped(p.next);
      this.onEnvelope && this.onEnvelope(env);
      return { kind: 'C', k, envelope: env };
    }
    if (p.kind === 'X') inv = qCancelInvoke({ pool: this.pool, relayer: this.relayer.address, sigs });
    else if (p.kind === 'E') inv = BL.extendInvoke({ pool: this.pool, relayer: this.relayer.address, lid: b.lid, mom: b.mom, lxp: b.lxp, sigs });
    else if (p.kind === 'A') inv = BL.acquireInvoke({ pool: this.pool, relayer: this.relayer.address, host20: accountIdOf(b.host), ltk: b.p.ltk, lxp: b.lxp, memo: p.memo.memo, sigs });
    else inv = rotateInvoke({ pool: this.pool, slot: b.slot, newKey: b.newKey, epoch: b.epoch, sigs, pending: p.kind === 'Q' });   // N, and B (= OP N with NSL 0x10+j, roster v5)
    // t2005 bridge: node wallets are not funded and mainnet submission stays blocked here, so the majority-signed body is logged (public:
    // LID/MOM/LXP + node signatures, no secret) for the owner's server relayer to submit; the server re-checks everything against the ledger.
    // t2015u: the node now submits its own extend first (relayer mainnet policy: E/F only); the bridge body is published for the server
    // fallback only if that did not work, or if 90 s later the ledger still shows the old prepaid-until (no double extend race).
    const bridgeBody = p.kind === 'E' ? { k, kind: 'E', lid: b.lid, mom: b.mom, lxp: b.lxp, hz: b.hz, params: inv.HookParameters, at: Date.now() } : null;
    const publish = () => { (this.bridge ||= new Map()).set(k, bridgeBody); for (const [bk, bv] of this.bridge) if (Date.now() - bv.at > 3600_000) this.bridge.delete(bk); this.log('BRIDGE ' + JSON.stringify(bridgeBody)); };
    // t2642 (captain t2643u: renewer failover without double pay): right before paying the fee, re-read prepaid-until on the ledger; if another
    // renewer (old coordinator, split side) already extended this lease, the digest is stale (the hook would reject it) -> do not submit.
    if (p.kind === 'E') { let cur = null; try { cur = await this.chain.prepaid(b.lid); } catch {}
      if (cur !== null && cur !== b.hz) { this.ev('E not relayed: prepaid-until already moved on the ledger (extended by another renewer)', String(b.lid).slice(0, 8), b.hz, '->', cur); return { kind: 'E', k, skipped: 'already-extended' }; } }
    let signed, r; try { signed = await this.relayer.prepare({ ...inv, NetworkID: this.networkId || 21337 }); r = await this.relayer.submit(signed); } catch (e) { signed = null; r = { refused: 'relayer: ' + String(e.message || e).slice(0, 120) }; }
    if (p.kind === 'E' && r.submitted && r.ok) { this.lastOverdue = (this.lastOverdue || []).filter(o => o.lid !== String(b.lid).slice(0, 8)); }
    if (bridgeBody) { if (r.submitted && r.ok) setTimeout(async () => { try { if ((await this.chain.prepaid(b.lid)) === b.hz) { publish(); this.done.delete(k); this.props.delete(k); } } catch { publish(); } }, this.policy.bridgeDelayMs || 90_000).unref?.(); else publish(); }
    this.ev('relayed', p.kind, k, sigs.length + '/' + p.M, r.submitted ? 'submitted ' + r.engine_result : r.refused);
    if (p.kind === 'E' && r.submitted && extendVerdict(r) === 'dead') {   // t2147: first reject = dead, no repeats
      // t2642: a reject caused by a DUPLICATE (another renewer's E landed first, so our hz is stale) is not a dead lease: check the ledger now
      // and once more after dupCheckMs (the other E may sit in the same ledger); a lease whose prepaid-until moved is un-marked.
      let cur = null; try { cur = await this.chain.prepaid(b.lid); } catch {}
      if (cur !== null && cur !== b.hz) this.ev('extend rejected as a duplicate (prepaid-until already moved ' + b.hz + ' -> ' + cur + '): lease NOT dead', String(b.lid).slice(0, 8));
      else { const why = await this.extRejectWhy(signed, b.lid);   // t2651 H3: only a 'lease gone / not ours' reject is dead; caps/floor/heartbeat/rep/LXP back off
        if (why.kind !== 'permanent') this.extBackoff(b.lid, b.hz, why.text); else { this.markDead(b.lid, 'extend tecHOOK_REJECTED: ' + String(why.text).slice(0, 80));
        const t = setTimeout(async () => { try { const c2 = await this.chain.prepaid(b.lid); if (c2 && c2 !== b.hz) this.unmarkDead(b.lid, 'prepaid-until moved ' + b.hz + ' -> ' + c2 + ' (duplicate reject, another renewer extended)'); } catch {} }, this.policy.dupCheckMs ?? 20_000); t.unref?.(); } } }
    // t2010: a relay that did not submit (bridge mode: node wallets unfunded / submission blocked) must not block this op forever:
    // forget it after resendMs so the coordinator re-proposes with a FRESH LXP (the server bridge takes whichever body arrives first).
    if (!(r.submitted && r.ok) && p.kind !== 'S') setTimeout(() => { this.done.delete(k); this.props.delete(k); }, this.policy.resendMs || 120_000).unref?.();
    if (p.kind === 'A' && r.submitted) this.budget.note(p.akind || 'grow', undefined, { exempt: !!p.exempt });   // t2228: also for a relay that waited for signatures
    // t2228 (t1758): pending (wait for the host reply) ONLY for an accepted A (tes / terQUEUED). A refused one (e.g. tecHOOK_REJECTED) gets no
    // reply: no pending, the host is skipped, its reason is read from the ledger, the next host is tried on the next tick.
    if (p.kind === 'A') { if (r.submitted && signed && r.ok) this.setPending({ host: b.host, reqHash: signed.hash, at: Date.now(), sent: r.engine_result });
      else if (r.submitted && signed) { this.acqCheck = { host: b.host, hash: signed.hash, at: Date.now(), er: r.engine_result }; this.acqBackoff = 0; this.skipHost(b.host, 'submit ' + r.engine_result); }
      else this.armAcqBackoff(); }
    return { kind: p.kind, k, invoke: inv, signed, result: r };
  }
  // t2651 H9: trim MOM (signers accept any MOM <= their plan) so the new prepaid-until keeps >= staggerGapS from every other lease's; at most staggerMaxCut moments
  staggerMom(d, allHz, now) { const gap = Number(this.policy.staggerGapS ?? 1800), maxCut = Number(this.policy.staggerMaxCut ?? 3); let mom = d.mom, cut = 0;
    if (!(gap > 0)) return mom; const base = Math.max(d.hz, now), tg = this.extTarget || new Map(), others = allHz.filter(o => o.lid !== d.r.lid).map(o => { const t = tg.get(o.lid); return t && t.hz > o.hz && Date.now() - t.at < 900_000 ? t.hz : o.hz; });   // an E in flight counts at its target end
    while (mom > 1 && cut < maxCut && others.some(o => Math.abs(o - (base + mom * d.msz)) < gap)) { mom--; cut++; }
    if (others.some(o => Math.abs(o - (base + mom * d.msz)) < gap)) return d.mom;   // no free spot within maxCut: keep the full fill
    if (cut) this.ev('extend staggered: MOM ' + d.mom + ' -> ' + mom + ' (expiries kept ' + Math.round(gap / 60) + ' min apart)', d.r.lid.slice(0, 8));
    return mom; }
  // t2651 H3: why did the hook reject our E? validated tx hook return string; if unreadable, the token decides (gone / not ours = dead, still ours = transient)
  async extRejectWhy(signed, lid) { let text = '';
    if (signed && signed.hash && this.chain.txResult) for (let i = 0; i < (this.policy.rejReadTries ?? 3); i++) { let res = null; try { res = await this.chain.txResult(signed.hash); } catch {}
      if (res && res.validated) { text = res.hookReturn || res.result || ''; break; } await new Promise(r => setTimeout(r, this.policy.rejReadGapMs ?? 4000)); }
    const k = extRejectKind(text); if (k) return { kind: k, text };
    try { const tok = await this.chain.token(lid), t = await this.chain.table(); if (!tok || tok.Owner !== this.pool || !t.some(r => r.lid === lid)) return { kind: 'permanent', text: 'lease token gone / not ours' }; } catch {}
    return { kind: 'transient', text: text || 'reject reason unknown, token still ours' }; }
  extBackoff(lid, hz, why) { const m = (this.extBack ||= new Map()), p = m.get(lid), n = p && p.hz === hz ? p.n + 1 : 1;
    const ms = Math.min(Number(this.policy.extBackoffMaxMs ?? 3600_000), Number(this.policy.extBackoffMs ?? 900_000) * 2 ** (n - 1));
    m.set(lid, { until: Date.now() + ms, n, hz, why: String(why).slice(0, 100) });
    this.ev('extend refused by the hook (transient: ' + String(why).slice(0, 100) + ') -> lease NOT dead, retry in ' + Math.round(ms / 60_000) + ' min', String(lid).slice(0, 8)); }
  extBackoffStatus() { return [...(this.extBack || new Map())].filter(([, e]) => e.until > Date.now()).map(([l, e]) => ({ lid: String(l).slice(0, 8), until: new Date(e.until).toISOString(), n: e.n, why: e.why })); }
  // t2651 H5: non-roster wallet top-up state (file next to deadFile; survives restarts so a restart cannot pay twice)
  topUpState() { if (this.tuSt) return this.tuSt; const df = this.policy.deadFile, f = this.policy.topUpFile !== undefined ? this.policy.topUpFile : (df ? df.replace(/[^/]*$/, 'topup-nonroster.json') : null);
    let st = null; if (f) try { st = JSON.parse(rdF(f, 'utf8')); } catch {} this.tuFile = f; return (this.tuSt = { paid: (st && st.paid) || {}, log: (st && st.log) || [], amt: (st && Array.isArray(st.amt) ? st.amt : (st && st.log ? st.log.map(t => [t, 2_000_000]) : [])) }); }
  saveTopUp() { const f = this.tuFile; if (!f) return; try { wrF(f + '.tmp', JSON.stringify(this.tuSt)); mvF(f + '.tmp', f); } catch (e) { this.ev('top-up file not written', e.message); } }
  async topUpNonRoster(roster) { const pol = this.policy, now = Date.now(), st = this.topUpState();
    st.log = st.log.filter(t => now - t < 86400_000); if (st.log.length >= Number(pol.topUpMaxPerDay ?? 2)) return null;
    st.amt = (st.amt || []).filter(([t]) => now - t < 86400_000); const dayCap = Number(pol.topUpMaxDropsPerDay ?? 40_000_000), spent = st.amt.reduce((a, [, d]) => a + d, 0);
    const mine = await this.walletDrops(this.id), need = Number(pol.coordMinDrops || 3_000_000) + Number(pol.topUpPayerSpareDrops ?? 3_000_000); if (mine === null || mine < need) return null;
    const keys = new Set([...(roster.keys || []), ...(roster.standby || []), ...(roster.pending || [])].map(k => String(k.pubHex).toUpperCase())), live = this.live(), bad = await this.doomedNodes();
    for (const p of (this.settings?.peers || [])) { if (p.id === this.id || !live.includes(p.id) || keys.has(String(p.pub).toUpperCase()) || bad.has(p.id)) continue;
      if (now - ((this.liveSince && this.liveSince.get(p.id)) ?? now) < 30 * 60_000) continue;   // on my mesh >= 30 min
      const dest = addressOfPub(String(p.pub).toUpperCase()), last = st.paid[dest]; if (last && now - last < Number(pol.topUpEveryS ?? 7 * 86400) * 1000) continue;
      if (!(await this.leaseOk(p))) continue;
      let bal = null; try { bal = await this.chain.xahBalance(dest); } catch { continue; } if (bal === null || bal >= Number(pol.topUpBelowDrops ?? 1_500_000)) continue;
      // t3043 Item 4 Fix 3: during mass-outage recovery (survivor mode or >=3 lost slots), activate non-roster wallets with 2 XAH so 1 survivor can fund up to 25 nodes within FND=35 XAH
      const massOutage = this.survivorOk(roster) || (Array.isArray(this.lastTable) && this.lostSlots(this.lastTable) >= 3);
      const nonRosterCapDrops = massOutage ? ACTIVATE_DROPS : Math.round(NON_ROSTER_TOPUP_CAP_XAH * 1e6);
      let amt = topUpAmount(pol, bal); amt = Math.min(amt, dayCap - spent, mine - need + ACTIVATE_DROPS, nonRosterCapDrops); if (amt < ACTIVATE_DROPS) { this.ev('non-roster top-up skipped (daily XAH cap / payer spare)', 'node ' + p.id); return null; }   // at 2 XAH = the old rule (payer keeps coordMinDrops + spare - 2 XAH)
      amt = Math.floor(amt); st.paid[dest] = now; st.log.push(now); st.amt.push([now, amt]); this.saveTopUp();
      let r; try { r = await this.relayer.activate(dest, amt === ACTIVATE_DROPS ? undefined : String(amt)); } catch (e) { r = { refused: String(e.message || e).slice(0, 120) }; }
      if (!(r && r.submitted && r.ok)) { st.log.pop(); st.amt.pop(); st.paid[dest] = now - Number(pol.topUpEveryS ?? 7 * 86400) * 1000 + 3600_000; this.saveTopUp(); }   // failed: retry in 1 h, not counted
      this.ev('non-roster top-up ' + (amt / 1e6) + ' XAH -> node ' + p.id, dest, 'balance ' + (bal / 1e6) + ' XAH', r && r.submitted ? 'submitted ' + r.engine_result + ' ' + (r.hash || '') : (r && r.refused));
      return { kind: 'P', dest, node: p.id, topUp: true, drops: amt, result: r }; }
    return null; }
  // ---------- leader loop ----------
  async tick() { this.tickNo = (this.tickNo || 0) + 1;
    for (const id of this.live()) this.seenAt.set(id, Date.now());
    { const ls = (this.liveSince ||= new Map()), lv = this.live(); for (const id of lv) if (!ls.has(id)) ls.set(id, Date.now()); for (const id of [...ls.keys()]) if (!lv.includes(id)) ls.delete(id); }   // t2651
    // t2094u: EVERY node (not only the coordinator) asks the mesh for the cluster keys while it has none; a node without them cannot check
    // an unlisted replacement candidate's lease reply and refuses its S vote (IE/US joined after the first seeding and never asked).
    if (this.secrets && !this.secrets.has()) this.secrets.ask();
    const roster = await this.chain.roster(); await this.refreshDegraded(roster);
    try { this.rsync = this.rosterSyncOf(roster); this.survNote(roster); } catch {}   // t2840 zs: EVERY node (display only; was coordinator-only, after the early return below)
    // t2651 H4: main coordinator (everything) and extend renewer (E + keepalive only) may be two nodes; a node that is neither does nothing
    try { await this.passiveScans(); } catch (e) { this.ev('passive scan error', e.message); }   // t2852 zy: rep / TLS / watchdog state on EVERY node (was: only the renewer / coordinator, so a renewer change or restart let a doomed lease through)
    const doMain = await this.isCoord(roster), doExt = await this.isExtCoord(roster); if (!doMain && !doExt) return [];
    try { await this.tlsScan(); } catch (e) { this.ev('tls scan error', e.message); }   // t2836
    try { await this.rpcScan(); } catch (e) { this.ev('rpc scan error', e.message); }   // t3040 Item 3
    const now = await this.chain.now(), pol = this.policy, out = [], lxp = now + pol.lxpAheadS;
    // t2560 mini-B: a captain restore request (lease v5q 'Q''P') while the cluster is alive is cancelled by >= M node signatures (QOP C)
    if (doMain && pol.qCancel !== false && this.chain.qPending) { let qp = null; try { qp = await this.chain.qPending(); } catch (e) { this.ev('Q pending read failed', e.message); }
      if (qp && qp.t1) { this.ev('restore request Q1 pending (t1 ' + qp.t1 + ') while the cluster is alive -> cancel'); const x = await this.propose('X', { t1: qp.t1 }); if (x) out.push(x); } }
    // t2017u: with autoReplace on, the lease of a DEAD roster node is no longer extended, so it expires and frees a slot (MXN 5)
    let deadDomains = new Set(), deadRoster = [];
    if (pol.autoReplace) { const rk = new Set([...roster.keys.map(k => k.pubHex), ...(roster.standby || []).map(s => s.pubHex)]), da = await this.deadPeers(roster);   // t2838 zr (5): no E for ANY dead peer (was: roster / standby only)
      deadRoster = da.filter(p => rk.has(String(p.pub).toUpperCase())); deadDomains = new Set(da.map(p => String(p.host).toLowerCase())); }
    // t2247: a link-unstable host is NOT dead: its lease is still extended (deadDomains unchanged), it still signs E. It is a replacement
    // candidate only while a lease slot is free; at MXN it is only logged (no A, no N, no fee).
    let lnk = null; try { lnk = pol.autoReplace && doMain ? await this.linkState() : null; } catch (e) { this.ev('link state error', e.message); }
    if (lnk && Date.now() - (this.lnkNotedAt || 0) >= 10 * 60_000) { this.lnkNotedAt = Date.now();
      this.ev('link-unstable host: node ' + lnk.peer.id + ' ' + lnk.peer.host + ' ' + JSON.stringify(lnk.verdict.unstable) + (lnk.slotFree ? ' -> replacement candidate (lease slot free ' + lnk.tokens + '/' + lnk.mxn + ')' : ' -> no replacement: no free lease slot (' + lnk.tokens + '/' + lnk.mxn + '), log only')); }
    const replRoster = lnk && lnk.slotFree ? [...deadRoster, lnk.peer] : deadRoster;
    // t2230: a lease whose host answered our extend with evnExtendError (and never with evnExtendSuccess since its acquire) runs only its
    // first paid moment on the host, while the hook's LH says +24 h: it is DEAD (not live, never re-extended/uploaded), replaced when it lapses
    if (this.chain.hostAnswers && Date.now() >= (this.ansAt || 0)) { this.ansAt = Date.now() + (pol.answerScanMs ?? 10 * 60_000);
      try { const t = this.lastTable = await this.chain.table(), ans = await this.chain.hostAnswers();
        for (const r of t) { if (this.deadLids.has(r.lid)) continue; let addr; try { addr = addressOfId(Buffer.from(r.host20, 'hex')); } catch { continue; }
          const v = extendRefused(ans.filter(a => a.host === addr)); if (v) this.markDead(r.lid, 'host refused our extend (evnExtendError), host-side expiry ~' + new Date((v.acqDate + 946684800 + 3600) * 1000).toISOString()); }
      } catch (e) { this.ev('host answer scan failed', e.message); } }
    const dueE = [], allHz = [];   // t2651 H9: collect, then most-due first, extPerTick 0 = unlimited (default, catch-up never throttled; a number caps new E per tick), MOM trimmed to keep expiries apart
    if (pol.extend && doExt) for (const r of (this.lastTable = await this.chain.table())) {
      if (this.abandoned([r]).length) { this.ev('not extending: lease abandoned by owner', r.lid.slice(0, 8)); continue; }
      if (deadDomains.size && this.chain.hostDomain) { const dom = String(await this.chain.hostDomain(r.host20) || '').toLowerCase();
        if (dom && deadDomains.has(dom)) { this.ev('not extending lease of dead node', dom, r.lid.slice(0, 8)); continue; } }
      if (pol.autoReplace && this.chain.hostRep) { const rep = await this.chain.hostRep(r.host20), low = rep !== null && rep !== undefined && rep < (pol.mrp || 200);
        if (rep !== null && rep !== undefined && rep !== 0 && this.noteRep(r.lid, low) && low) this.ev('lease DOOMED (host reputation ' + rep + ' < MRP ' + (pol.mrp || 200) + ')', r.lid.slice(0, 8));   // t2852 zy: rep 0 / failed read = unknown, never counted
        if (low) { this.ev('not extending: host reputation ' + rep + ' < MRP, the hook would reject (fee saved)', r.lid.slice(0, 8)); continue; } }
      if (this.deadLids.has(r.lid)) continue;
      { const te = this.tlsLow && this.tlsLow.get(r.lid); if (te && te.armed) { if (te.extNoted !== r.lid) { te.extNoted = r.lid; this.ev('not extending: node ' + te.id + ' player TLS not browser-trusted (' + te.why + ')', r.lid.slice(0, 8)); } continue; } }   // t2836
      { const re = this.rpcLow && this.rpcLow.get(r.lid); if (re && re.armed) { if (re.extNoted !== r.lid) { re.extNoted = r.lid; this.ev('not extending: node ' + re.id + ' sustained broken Xahau RPC (' + re.why + ')', r.lid.slice(0, 8)); } continue; } }   // t3040 Item 3
      if (this.pending && (() => { try { return hexU(accountIdOf(this.pending.host)) === r.host20; } catch { return false; } })()) { if (this.noExtNoted !== r.lid) { this.noExtNoted = r.lid; this.ev('not extending yet: host has not answered our acquire', r.lid.slice(0, 8)); } continue; }   // t2228b: an extend before evnAcquireSuccess got evnExtendError (16:22, 16:25 UTC): fee only
      { const eb = (this.extBack || new Map()).get(r.lid); if (eb && eb.until > Date.now()) { const hzNow = await this.chain.prepaid(r.lid); if (hzNow === eb.hz) { if (eb.noted !== eb.until) { eb.noted = eb.until; this.ev('not extending yet: hook refused the last E (' + eb.why + '), retry after ' + new Date(eb.until).toISOString(), r.lid.slice(0, 8)); } allHz.push({ lid: r.lid, hz: hzNow }); continue; } this.extBack.delete(r.lid); } }   // t2651 H3
      const hz = await this.chain.prepaid(r.lid), hp = await this.chain.hookParams();   // t2147: early + long renew
      { const hw = await this.hbStaleWhy(r, hp, now); if (hw) { if ((this.hbNoted ||= new Map()).get(r.lid) !== hw.replace(/\d+/g, '#')) { this.hbNoted.set(r.lid, hw.replace(/\d+/g, '#')); this.ev('not extending: ' + hw, r.lid.slice(0, 8)); } continue; } }   // t2838 zr (5)
      const pl = extendPlan({ hz, now, msz: hp.MSZ, ahd: hp.AHD, mxm: hp.MXM, renewAtS: Math.max(pol.renewAtS || 0, pol.aheadS || 0), momMax: pol.momMax });
      if (hz) allHz.push({ lid: r.lid, hz });
      if (hz && pl.due) dueE.push({ r, hz, mom: pl.mom, msz: hp.MSZ || 3600 });
    }
    { const dw = dueE.length ? await this.degrCapWhy('E', roster) : null; if (dw) { if (this.dcNoted !== dw) { this.dcNoted = dw; this.ev('E not proposed: ' + dw + ' -> next UTC day'); } dueE.length = 0; } }   // t2838 zr: fee saved
    if (dueE.length) { dueE.sort((a, b) => a.hz - b.hz); let n = 0;
      for (const d of dueE) { if (Number(pol.extPerTick) > 0 && n >= Number(pol.extPerTick)) break;
        const mom = this.staggerMom(d, allHz, now), sz0 = this.props.size + this.done.size, x = await this.propose('E', { lid: d.r.lid, mom, lxp, hz: d.hz }); if (x) out.push(x); if (x || this.props.size + this.done.size > sz0) { n++; (this.extTarget ||= new Map()).set(d.r.lid, { hz: Math.max(d.hz, now) + mom * d.msz, at: Date.now() }); } } }
    // t2147 KEEPALIVE: lease v4 liveness must see >= M roster signatures at least every LIV, or the 1-signer mode would open in a healthy
    // cluster. If fewer than M roster keys signed within LIV/2 and nothing was extended this tick, extend the most-due lease by what fits.
    if (pol.extend && doExt && this.degr && !this.degr.degraded && !out.some(x => x && x.kind === 'E')) {
      const fresh = roster.keys.filter(k => (this.degr.vt[k.slot] || 0) + pol.liv / 2 >= now).length;
      if (fresh < Math.max(1, roster.M)) { const hp = await this.chain.hookParams(); let best = null;
        for (const r of (this.lastTable || [])) { if (this.deadLids.has(r.lid) || this.abandoned([r]).length) continue; if (this.pending) { try { if (hexU(accountIdOf(this.pending.host)) === r.host20) continue; } catch {} } const hz = await this.chain.prepaid(r.lid); if (hz && (!best || hz < best.hz)) best = { r, hz }; }
        const pl = best && extendPlan({ hz: best.hz, now, msz: hp.MSZ, ahd: hp.AHD, mxm: hp.MXM, renewAtS: 1e12, momMax: pol.momMax });
        if (pl && pl.due) { this.ev('keepalive extend (lease v4 liveness)', best.r.lid.slice(0, 8)); const x = await this.propose('E', { lid: best.r.lid, mom: pl.mom, lxp, hz: best.hz, keepalive: true }); if (x) out.push(x); } } }
    if (!doMain) return out;   // t2651 H4: the extend renewer stops here (acquire, rotation, settings, top-ups stay with the main coordinator)
    // autonomous acquire (t1998u A): needs the cluster keys; one lease in flight at a time; reply -> upload -> candidate
    // t2228: last refused A: read its ledger result (hook reason) before the next A
    if (this.acqCheck && this.chain.txResult) { const c = this.acqCheck, res = await this.chain.txResult(c.hash);
      if (res && res.validated) { this.acqCheck = null; this.onAcqResult(c, res); }
      else if (Date.now() - c.at > (pol.acqCheckMs ?? 120_000)) { this.acqCheck = null; this.ev('A result not on the ledger in time', String(c.hash).slice(0, 12)); } }
    else if (this.acqCheck) this.acqCheck = null;
    // t2228: an accepted A (terQUEUED / tes) that failed on the ledger gets no reply either: clear pending at once
    if (this.pending && this.chain.txResult) { const pd = this.pending, res = await this.chain.txResult(pd.reqHash);
      if (res && res.validated && res.result !== 'tesSUCCESS') { this.setPending(null); this.skipHost(pd.host, res.result); this.acqBackoff = 0; this.onAcqResult(pd, res); }
      else if (res && res.notFound && Date.now() - pd.at > (pol.acqCheckMs ?? 120_000)) { this.setPending(null); this.acqBackoff = 0; this.ev('in-flight A never validated, cleared', String(pd.reqHash).slice(0, 12)); } }
    if (this.pending) {
      const tx = await this.chain.replyFor(this.pending.reqHash);
      if (tx) {
        const ri = replyInfo(tx, this.secrets.sec.msgPriv), pend = this.pending; this.setPending(null);
        if (!ri.ok) { this.ev('lease reply not usable', ri.why); this.armAcqBackoff(); }
        else {
          this.ev('lease reply', ri.instance.domain, 'user port', ri.instance.user_port, 'gp', ri.instance.gp_tcp_port);
          try { const u = await uploadBundle({ hp: this.hp, instance: ri.instance, ownerPriv: this.secrets.sec.ownerPriv, owner: this.owner, contractDir: this.contractDir, payloadDir: this.payloadDir || null, gapMs: pol.uploadGapMs, log: (...a) => this.ev('upload', ...a) });
            this.ev('bundle installed on', ri.instance.domain, u.chunks + ' chunks'); this.localCands.push({ host: ri.instance.domain, port: ri.instance.gp_tcp_port, uport: ri.instance.user_port, ref: tx.hash, at: Date.now() }); out.push({ kind: 'upload', instance: ri.instance }); }
          catch (e) { this.ev('upload failed', ri.instance.domain, e.message); this.localCands.push({ host: ri.instance.domain, port: ri.instance.gp_tcp_port, uport: ri.instance.user_port, ref: tx.hash, at: Date.now(), uploadFailed: true }); }
        }
      } else if (Date.now() - this.pending.at > pol.replyTimeoutMs) { this.ev('no lease reply in time from', this.pending.host); this.skipHost(this.pending.host, 'no reply in ' + Math.round(pol.replyTimeoutMs / 60_000) + ' min'); this.setPending(null); this.armAcqBackoff(); }
    } else {
      // t2219: always log why A is not proposed; note the budget only after a submitted A; 3 min backoff while below maxLeases
      let tA = this.lastTable || []; try { tA = await this.chain.table(); this.trackLapses(tA); } catch {}   // t2843 zu
      const kind = (replRoster.length || this.deadLids.size || [...this.doomedLids()].length || this.lapsedRecent() > 0) ? 'repl' : 'grow';
      const skip = [];
      if (!pol.acquire) skip.push('acquire disabled');
      if (!pol.autoReplace) skip.push('autoReplace off');
      { const lost = this.lostSlots(tA), bv = this.budget.allowedFor(kind, { lost, hardCap: this.replHardCap(lost) }); this.lastLost = lost; this.budgetVia = bv.via;   // t2843 zu + t3043 Item 4 Fix 4
        if (!bv.ok) skip.push('budget.allowed false (' + kind + '): ' + bv.why); else if (bv.via === 'lost-slot') this.ev('A budget: ' + bv.why); this.nextExempt = false; }
      if (!this.pickHost) skip.push('pickHost not wired');
      if (!(this.secrets && this.secrets.has())) skip.push('secrets.has false');
      if (Date.now() < this.acqBackoff) skip.push('backoff until ' + new Date(this.acqBackoff).toISOString());
      if (this.acqCheck) skip.push('waiting for the ledger result of the last A');
      if (this.capActive(this.liveRosterSigners(roster) >= Math.max(1, roster.M || 1))) skip.push('hook cap (' + this.capBlock.why + ') until ' + new Date(this.capBlock.until).toISOString());
      { const dw = await this.degrCapWhy('A', roster); if (dw) skip.push(dw); }   // t2838 zr: degraded DAQ / DDC read from the hook
      if (!this.settings) skip.push('no settings');
      else {
        // t2294: a full list of 9 must not block A only when some settings peer is droppable at the next S
        // (lease token already gone AND not a roster key). Ledger view only — not local mesh links.
        const table = this.lastTable || [];
        const rs = roster;
        const droppable = this.settings.peers.filter(p => !peerDropWhy(p, { table, roster: rs, hostOf: r => r.domain })).length;
        if (this.settings.peers.length >= 9 && droppable === 0) skip.push('peers.length>=9 and none droppable (' + this.settings.peers.length + ')');
      }
      { const g = this.tlsAGateWhy(replRoster); if (g) skip.push(g); }   // t2852 zy
      const need = skip.length ? false : await this.needReplacement(replRoster);
      if (!skip.length && !need) { const lc = this.leaseCounts(); skip.push('needReplacement false (tokens=' + lc.tokens + ' live=' + lc.live + ' dead=' + lc.dead + (lc.dead ? ' [' + lc.deadLids.map(l => l.slice(0, 8)).join(',') + '] waiting for the dead token(s) to lapse' : '') + ' max=' + this.maxLeases() + ')'); }
      this.lastASkip = skip.length ? { at: new Date().toISOString(), why: skip.join('; ').slice(0, 400) } : null;   // t2843 zu: visible in /health selfheal.aSkip
      if (skip.length) this.ev('A skip', skip.join('; '));
      else { this.nextExempt = this.budgetVia === 'lost-slot';
        const leasedBrands = CAPTAIN_NO_EXTEND_T2248.map(x => x.domain); if (this.chain.hostDomain)   // t2248: never the virtum / host77 brand again
        for (const r of (this.lastTable || [])) { if (this.deadLids.has(r.lid)) continue; const d = await this.chain.hostDomain(r.host20); if (d) leasedBrands.push(d); }
        const h0 = await this.pickHost({ leasedBrands, penalty: this.pickPenalty() });   // t2147: brand diversity + penalised hosts out; t2228: + rejected hosts
        const h = h0 && this.skipped(h0.host) ? null : h0; if (h0 && !h) this.ev('A skip', 'picked host is in the reject skip', h0.host);
        if (h) {
          this.ev('A pick', h.host, 'price ' + h.price + ' EVR/h', 'ceiling ' + h.ceiling, h.escalated ? 'ESCALATED (t2764)' : 'base');
          const { proposal } = await proposeAcquire({ hostKey: h.hostKey, requirement: newRequirement(this.owner, pol.image), pool: this.pool20, host20: accountIdOf(h.host), ltk: Buffer.from(h.ltk, 'hex'), lxp });
          const x = await this.propose('A', { host: h.host, lxp, p: proposal }, kind);
          if (x) out.push(x);
        } else {
          const pk = this.picker, lp = pk && pk.lastPick, why = (pk && pk.stopped ? 'picker.stopped' : (lp && lp.stopped ? 'picker.stopped' : (!lp ? 'empty' : ('empty picks=' + (lp.eligible ?? lp.picks ?? '?') + (lp.reasons ? ' reasons=' + JSON.stringify(lp.reasons) : '')))));
          if (h0) this.acqBackoff = 0; else { this.ev('A skip', 'pickHost null', why); this.armAcqBackoff(); }
        }
      }
    }
    // t2057 recovery: a live lease of ours whose instance is not a cluster peer (upload failed, or the coordinator restarted and lost its
    // in-memory candidate): find the host's acquire reply on the ledger, decrypt it, probe; if it does not run our node, (re)upload the bundle.
    if (pol.autoReplace && !this.pending && this.secrets && this.secrets.has() && this.chain.replyFromHost && this.hp && Date.now() >= (this.recoverAt || 0)) {
      this.recoverAt = Date.now() + (pol.recoverMs ?? 2 * 60_000);   // t2228: 10 -> 2 min
      const peerHosts = new Set((this.settings?.peers || []).map(p => String(p.host).toLowerCase()));
      const rf = (this.recoverFail ||= new Map());   // t2020d: an instance that failed last time goes to the back, so one bad host cannot starve the others
      const rows = [...await this.chain.table()].sort((a, b) => (rf.get(a.host20) || 0) - (rf.get(b.host20) || 0));
      for (const r of rows) {
        if (this.deadLids.has(r.lid) || Date.now() - (rf.get(r.host20) || 0) < (pol.recoverFailMs ?? 10 * 60_000)) continue;   // t2228b: a failing instance is retried every 10 min (each try blocks the tick ~2 min)
        const dom = String(await this.chain.hostDomain?.(r.host20) || '').toLowerCase(); if (!dom || peerHosts.has(dom)) continue;
        const tx = await this.chain.replyFromHost(addressOfId(Buffer.from(r.host20, 'hex'))); if (!tx) continue;
        const ri = replyInfo(tx, this.secrets.sec.msgPriv); if (!ri.ok) { this.ev('recover: reply not usable', dom, ri.why); continue; }
        if (this.localCands.some(c => c.host === ri.instance.domain && c.port === ri.instance.gp_tcp_port && !c.uploadFailed)) continue;
        let h = null; try { h = await this.probe(ri.instance.domain, ri.instance.gp_tcp_port); } catch {}
        this.localCands = this.localCands.filter(c => !(c.host === ri.instance.domain && c.port === ri.instance.gp_tcp_port));
        if (h && h.pub) { this.localCands.push({ host: ri.instance.domain, port: ri.instance.gp_tcp_port, uport: ri.instance.user_port, ref: tx.hash, at: Date.now() }); this.ev('recover: candidate already running', ri.instance.domain); continue; }
        try { const u = await uploadBundle({ hp: this.hp, instance: ri.instance, ownerPriv: this.secrets.sec.ownerPriv, owner: this.owner, contractDir: this.contractDir, payloadDir: this.payloadDir || null, gapMs: pol.uploadGapMs, log: (...a) => this.ev('upload', ...a) });
          this.ev('recover: bundle installed on', ri.instance.domain, u.chunks + ' chunks'); this.localCands.push({ host: ri.instance.domain, port: ri.instance.gp_tcp_port, uport: ri.instance.user_port, ref: tx.hash, at: Date.now() }); out.push({ kind: 'upload', instance: ri.instance, recovered: true }); }
        catch (e) { rf.set(r.host20, Date.now()); this.ev('recover: upload failed', ri.instance.domain, e.message);
          // t2230: an instance that never takes our bundle is DEAD after recoverDeadN failed tries (default 2) - not live, host penalised,
          // replaced as soon as the hook allows (its token frees the row when it lapses)
          const rn = (this.recoverFailN ||= new Map()), n = (rn.get(r.lid) || 0) + 1; rn.set(r.lid, n);
          if (n >= (pol.recoverDeadN ?? 2)) this.markDead(r.lid, 'instance unreachable: ' + n + ' uploads failed (' + String(e.message).slice(0, 60) + ')'); }
        break;   // one instance per round
      }
    }
    if (this.settings && this.probe) for (const c of [...(this.settings.candidates || []), ...this.localCands]) {
      let h = null; try { h = await this.probe(c.host, c.port); } catch {}
      if (this.localCands.includes(c) && !c.verified) { const v = standbyVerdict(c, h, { verifyMs: pol.verifyMs });   // t2147: a new node must really come up
        if (v === 'ok') c.verified = true;
        else if (v === 'failed') { this.localCands = this.localCands.filter(x => x !== c); this.penalty.noteLoss(c.host, { why: 'new instance never answered' });
          const row = (this.lastTable || []).find(r => r.domain === c.host); if (row) this.markDead(row.lid, 'new instance never answered');
          this.ev('new node did not come up in time, host penalised, replacing', c.host); continue; } }
      if (h && h.pub && h.state === 'standby' && !this.settings.peers.some(p => p.pub.toUpperCase() === String(h.pub).toUpperCase())) {
        { const tb = pol.tlsDoom === false ? null : await this.candTlsWhy(c, h);   // t2836: a new node joins only with a browser-trusted cert
          if (tb) { c.tlsBadAt ||= Date.now();
            if (this.localCands.includes(c) && !c.tlsSoft && (c.tlsTries || 0) >= (pol.tlsCandTries ?? 3) && Date.now() - c.tlsBadAt >= (pol.tlsCandMs ?? 15 * 60_000)) { this.localCands = this.localCands.filter(x => x !== c);
              const row = await this.rowOfDomain(c.host); if (row) this.markDead(row.lid, 'new instance player TLS not browser-trusted: ' + tb); this.ev('new node TLS not browser-trusted, host penalised, replacing', c.host, tb); }
            else if (c.tlsNoted !== tb) { c.tlsNoted = tb; this.ev('candidate waits for a browser-trusted TLS cert (no S yet)', c.host, tb); }
            continue; } }
        const x = await this.propose('S', { cand: { host: c.host, port: c.port, pub: String(h.pub).toUpperCase(), ...(c.ref ? { ref: c.ref } : {}) }, v: (this.settings.v || 0) + 1 }); if (x) out.push(x); break; }
      else if (this.localCands.includes(c) && !this.settings.peers.some(p => c.host && String(p.host).toLowerCase() === String(c.host).toLowerCase())) {
        const why = !h ? 'no /health' : !h.pub ? 'health has no pub' : this.settings.peers.some(p => p.pub && h.pub && p.pub.toUpperCase() === String(h.pub).toUpperCase()) ? 'pub already a peer' : ('health state ' + (h.state || 'unknown') + ' (need standby to join via S)');
        this.ev('acquire not yet a peer', c.host, why); }
    }
    try { await this.reviveTick(); } catch (e) { this.ev('revive error', e.message); }   // t2844 zv
    // t2380 op C: at most one dead-peer removal proposal per tick (none while an S/C is in flight)
    if (!out.some(x => x && (x.kind === 'S' || x.kind === 'C'))) { try { const x = await this.cleanupTick(); if (x) out.push(x); } catch (e) { this.ev('peer cleanup error', e.message); } }
    if (this.secrets && !this.secrets.has()) this.secrets.ask();
    // t2021u: activation of a NEW roster node's wallet: the coordinator pays EXACTLY 2 XAH from its OWN wallet (no majority needed: own money),
    // only to a roster key whose account does not exist yet and whose node is live on my mesh; once per address.
    const actOnce = this.onceOk(pol.activateOnce, roster);
    const actSb = this.standbyN() > 0 && pol.activateStandby === true;   // t2068u: standby wallets are activated like roster ones (2 XAH, once per address)
    if (pol.autoReplace && (pol.activate !== false || actOnce || actSb) && this.chain.accountExists && this.relayer.activate) for (const k of [...roster.keys, ...(actSb ? (roster.standby || []).map(s => ({ slot: 0x10 + s.sslot, pubHex: s.pubHex, standby: true })) : [])]) {   // cluster.ops.activate=false: off
      if (pol.activate === false && !k.standby && !(actOnce && k.slot === pol.activateOnce.slot)) continue;   // t2063u one-shot: only the key in that slot at that epoch
      const p = this.peers.find(x => String(x.pub).toUpperCase() === k.pubHex); if (!p || p.id === this.id || !this.live().includes(p.id)) continue;
      if (!(await this.leaseOk(this.settings?.peers?.find(x => x.id === p.id) || p))) { this.ev('no activation: lease of node ' + p.id + ' is dead or gone'); continue; }   // t2230
      const dest = addressOfPub(k.pubHex); if ((this.activated ||= new Set()).has(dest) || await this.chain.accountExists(dest)) continue;
      this.activated.add(dest); let r;
      try { const sg = await this.relayer.activate(dest); r = sg; } catch (e) { r = { refused: String(e.message || e).slice(0, 120) }; }
      if (!(r.submitted && r.ok)) setTimeout(() => this.activated.delete(dest), 3600_000).unref?.();
      this.ev('activation 2 XAH ->', dest, r.submitted ? 'submitted ' + r.engine_result + ' ' + r.hash : r.refused); out.push({ kind: 'P', dest, result: r }); break;
    }
    // t2651 H5: live NON-roster settings peers below topUpBelowDrops (e.g. n26 at 0 = no wallet yet) get the same guarded 2 XAH Payment (relayer kind P)
    if (pol.autoReplace && pol.topUpNonRoster !== false && this.relayer && this.relayer.activate && this.chain && this.chain.xahBalance && !out.some(x => x && x.kind === 'P')) { try { const r = await this.topUpNonRoster(roster); if (r) out.push(r); } catch (e) { this.ev('non-roster top-up error', e.message); } }
    // t2067u hot standby: (1) a live peer that is neither roster nor standby goes into a free (or dead) standby slot (one per RLB)
    if (this.standbyN() > 0 && now - (roster.U || 0) >= (roster.RLB ?? 3600)) {
      const used = new Set([...roster.keys.map(k => k.pubHex), ...(roster.standby || []).map(s => s.pubHex)]);
      const okIds = new Set(); for (const p of this.peers) if (await this.leaseOk(this.settings?.peers?.find(x => x.id === p.id) || p)) okIds.add(p.id);   // t2230
      const cand = (await this.byLease(this.peers.filter(p => !used.has(String(p.pub).toUpperCase()) && this.live().includes(p.id) && okIds.has(p.id) && !(lnk && lnk.slotFree && p.id === lnk.peer.id))))[0];   // t2247; t2838 zr (3): longest own lease first
      if (cand) for (let j = 0; j < this.standbyN(); j++) { const cur = (roster.standby || []).find(s => s.sslot === j);
        const curId = cur && this.peers.find(x => String(x.pub).toUpperCase() === cur.pubHex)?.id;
        if (cur && curId !== undefined && (this.live().includes(curId) || Date.now() - (this.seenAt.get(curId) ?? Date.now()) < pol.deadMs)) continue;
        const x = await this.propose('B', { slot: 0x10 + j, newKey: String(cand.pub).toUpperCase(), epoch: roster.C || 0 }); if (x) out.push(x); break; }
    }
    // (2) PROMOTION: a dead roster slot gets a live standby key (registered >= SBA ago) at once, without the RLT wait
    if (this.standbyN() > 0) {
      // t2120b: a roster key that is no longer a settings peer (removed dead node) is dead too, like in the plain rotation below
      const dead = roster.keys.find(k => { const id = this.peers.find(x => String(x.pub).toUpperCase() === k.pubHex)?.id; return id === undefined || !this.live().includes(id) && Date.now() - (this.seenAt.get(id) ?? Date.now()) >= pol.deadMs; });
      const dead2 = dead || (lnk && lnk.slotFree ? roster.keys.find(k => k.pubHex === lnk.pub) : null);   // t2247: link-unstable roster key, only while a slot is free
      let sb = dead2 && (roster.standby || []).filter(s => now - s.at >= (roster.SBA ?? 3600)).map(s => this.peers.find(p => String(p.pub).toUpperCase() === s.pubHex)).find(p => p && this.live().includes(p.id));
      if (sb && !(await this.leaseOk(this.settings?.peers?.find(x => x.id === sb.id) || sb))) { this.ev('no promotion: standby node ' + sb.id + ' lease is dead or gone'); sb = null; }   // t2230
      if (dead2 && sb) { if (!dead) this.ev('promotion: link-unstable roster node ' + lnk.peer.id + ' -> standby node ' + sb.id); const x = await this.propose('N', { slot: dead2.slot, newKey: String(sb.pub).toUpperCase(), epoch: roster.E }); if (x) { out.push(x); return out; } }
    }
    // t2147 roster v6 (degraded only): (1) a live non-roster peer becomes the PENDING key of a dead slot (1 signature, captain alerted);
    // (2) my own pending key promotes itself after PRB probation. Normal rotation below needs M signatures and cannot run now.
    if (this.degr && this.degr.degraded && pol.rotate !== false) {
      const s = pendingTarget({ vt: this.degr.vt, roster, now, liv: pol.liv, dst: pol.dst });
      const used = new Set([...roster.keys.map(k => k.pubHex), ...(roster.pending || []).map(k => k.pubHex), ...(roster.standby || []).map(k => k.pubHex)]);
      const cand = (await this.byLease(this.peers.filter(p => !used.has(String(p.pub).toUpperCase()) && this.live().includes(p.id))))[0];   // t2838 zr (3)
      if (s !== null && cand && now - (roster.u || 0) >= (roster.RLD ?? 1800)) { const x = await this.propose('Q', { slot: s, newKey: String(cand.pub).toUpperCase(), epoch: roster.P || 0 }); if (x) { out.push(x); return out; } }
      const mine = (roster.pending || []).find(q => q.pubHex === this.key.pubHex);
      if (mine && now - mine.at >= pol.prb) { const x = await this.propose('U', { slot: mine.slot, newKey: mine.pubHex, epoch: roster.E }); if (x) { out.push(x); return out; } }
    }
    if (pol.rotate || this.onceOk(pol.rotateOnce, roster)) {
      const inRoster = new Set(roster.keys.map(k => k.pubHex));
      const spare = (await this.byLease(this.peers.filter(p => !inRoster.has(String(p.pub).toUpperCase()) && this.live().includes(p.id))))[0];   // t2838 zr (3)
      if (spare) {
        const dead = roster.keys.find(k => { const id = this.peers.find(x => String(x.pub).toUpperCase() === k.pubHex)?.id; return id === undefined || (!this.live().includes(id) && Date.now() - (this.seenAt.get(id) ?? Date.now()) >= pol.deadMs); });
        const empty = [0, 1, 2, 3, 4].find(s => !roster.keys.some(k => k.slot === s));
        let slot = dead ? dead.slot : empty;
        if (!pol.rotate) { const s1 = pol.rotateOnce.slot, k1 = roster.keys.find(k => k.slot === s1);   // one-shot: only that slot, only if dead/empty
          const id1 = k1 && this.peers.find(x => String(x.pub).toUpperCase() === k1.pubHex)?.id;
          slot = !k1 || id1 === undefined || (!this.live().includes(id1) && Date.now() - (this.seenAt.get(id1) ?? Date.now()) >= pol.deadMs) ? s1 : undefined; }
        if (slot !== undefined && now - (roster.T || 0) < (roster.RLT ?? 86400)) { if (this.rltNoted !== roster.T) { this.rltNoted = roster.T; this.ev('own check refuses', 'N', 'rotation rate limit (RLT): next at ripple ' + ((roster.T || 0) + (roster.RLT ?? 86400))); } slot = undefined; }   // the hook would reject: save the fee
        if (slot !== undefined) { const x = await this.propose('N', { slot, newKey: String(spare.pub).toUpperCase(), epoch: roster.E }); if (x) out.push(x); }
      }
    }
    return out;
  }
}
// read-only ledger adapter (JSON-RPC). Times are Ripple-epoch seconds (ledger close time).
export function ledgerChain(rpc, pool, { govAccount, govNs } = {}) {
  const st = async (ns, key) => { try { return (await rpc('ledger_entry', { hook_state: { account: pool, key, namespace_id: ns }, ledger_index: 'validated' })).node.HookStateData; } catch (e) { if (e.rpc === 'entryNotFound') return null; throw e; } };
  const nsAll = async ns => { let out = [], marker; do { let r; try { r = await rpc('account_namespace', { account: pool, namespace_id: ns, ledger_index: 'validated', ...(marker ? { marker } : {}) }); } catch (e) { if (e.rpc === 'namespaceNotFound') return out; throw e; } out = out.concat(r.namespace_entries || []); marker = r.marker; } while (marker); return out; };
  // t2219: Hook Definition params first, then account HookParameters (account wins if present). Slot 1 is the lease hook.
  const hookParamMap = async slot => {
    const hk = (await rpc('ledger_entry', { hook: { account: pool }, ledger_index: 'validated' })).node;
    const h = hk.Hooks?.[slot]?.Hook;
    const lp = {};
    if (h?.HookHash) {
      try { const d = (await rpc('ledger_entry', { hook_definition: h.HookHash, ledger_index: 'validated' })).node;
        for (const q of (d.HookParameters || [])) lp[Buffer.from(q.HookParameter.HookParameterName, 'hex').toString()] = q.HookParameter.HookParameterValue; } catch {}
    }
    for (const q of (h?.HookParameters || [])) lp[Buffer.from(q.HookParameter.HookParameterName, 'hex').toString()] = q.HookParameter.HookParameterValue;
    return lp;
  };
  return {
    now: async () => Number((await rpc('ledger', { ledger_index: 'validated' })).ledger.close_time),
    roster: async () => { const e = await nsAll(BL.BANK_NS), r = BL.rosterOf(e); const t = e.find(x => x.HookStateKey.toUpperCase() === '4B54' + '00'.repeat(30)); // t2034u: RLT = slot-3 install override if set (TX10: 21600), else the roster v3 definition default 86400
      let RLT = 86400; try { const hk = (await rpc('ledger_entry', { hook: { account: pool }, ledger_index: 'validated' })).node;
        const q = (hk.Hooks?.[3]?.Hook?.HookParameters || []).find(x => Buffer.from(x.HookParameter.HookParameterName, 'hex').toString() === 'RLT');
        let v = q && q.HookParameter.HookParameterValue;
        if (!v && hk.Hooks?.[3]?.Hook?.HookHash) { const d = (await rpc('ledger_entry', { hook_definition: hk.Hooks[3].Hook.HookHash, ledger_index: 'validated' })).node;   // t2063: TX11 puts RLT in the definition
          v = (d.HookParameters || []).find(x => Buffer.from(x.HookParameter.HookParameterName, 'hex').toString() === 'RLT')?.HookParameter.HookParameterValue; }
        if (v && /^[0-9A-F]{8}$/i.test(v)) RLT = Math.max(3600, parseInt(v, 16)); } catch {}
      let RLB = 3600, SBA = 3600; try { const hk = (await rpc('ledger_entry', { hook: { account: pool }, ledger_index: 'validated' })).node, h3 = hk.Hooks?.[3]?.Hook;   // t2067u roster v5 params
        let ps = h3?.HookParameters || []; if (h3?.HookHash) ps = [...ps, ...((await rpc('ledger_entry', { hook_definition: h3.HookHash, ledger_index: 'validated' })).node.HookParameters || [])];
        const g = n => ps.find(x => Buffer.from(x.HookParameter.HookParameterName, 'hex').toString() === n)?.HookParameter.HookParameterValue;
        if (/^[0-9A-F]{8}$/i.test(g('RLB') || '')) RLB = parseInt(g('RLB'), 16); if (/^[0-9A-F]{8}$/i.test(g('SBA') || '')) SBA = parseInt(g('SBA'), 16); } catch {}
      return { ...r, T: t ? parseInt(t.HookStateData.slice(0, 8), 16) : 0, RLT, RLB, SBA }; },
    // live rows only (token exists and is ours), exactly what the lease hook counts; dead rows are reused by the hook
    tableAll: async () => BL.leaseTable(await nsAll(BL.LEASE_NS)),
    // t2560: lease v5q pending restore request 'Q''P' = t1(4) | epoch(4); null when none
    qPending: async () => { const h = await st(BL.LEASE_NS, '5150' + '00'.repeat(30)); return h && h.length >= 16 ? { t1: parseInt(h.slice(0, 8), 16), epoch: parseInt(h.slice(8, 16), 16) } : null; },
    // t2147 lease v4 liveness: 'L''V'..ki -> last valid signature time (ripple seconds)
    liveness: async () => { const vt = {}; for (const e of await nsAll(BL.LEASE_NS)) { const k = e.HookStateKey.toUpperCase();
      if (k.startsWith('4C56') && /^0+$/.test(k.slice(4, 62))) vt[parseInt(k.slice(62), 16)] = parseInt(e.HookStateData.slice(0, 8), 16); } return vt; },
    table: async () => BL.liveRows(BL.leaseTable(await nsAll(BL.LEASE_NS)), pool, async lid => { try { return (await rpc('ledger_entry', { uri_token: lid, ledger_index: 'validated' })).node; } catch { return null; } }),
    prepaid: async lid => { const h = await st(BL.LEASE_NS, BL.prepaidKey(lid)); return h ? parseInt(h.slice(0, 8), 16) : 0; },
    token: async lid => { try { return (await rpc('ledger_entry', { uri_token: lid, ledger_index: 'validated' })).node; } catch { return null; } },
    spentToday: async () => { const h = await st(BL.LEASE_NS, '4C44' + '00'.repeat(30)); const now = Number((await rpc('ledger', { ledger_index: 'validated' })).ledger.close_time); return h && parseInt(h.slice(0, 8), 16) === Math.floor(now / 86400) ? BL.xflToNum(BigInt('0x' + h.slice(8, 24))) : 0; },
    hookParams: async () => { const lp = await hookParamMap(1);
      const n = (k, d) => lp[k] ? parseInt(lp[k], 16) : d; return { PPC: n('PPC', 2700) / 1e6, DCP: n('DCP', 1000000) / 1e6, MXM: n('MXM', 1), MSZ: n('MSZ', 3600), AHD: n('AHD', 7200), MXN: n('MXN', 5), HBW: n('HBW', 7200) }; },
    // t2838 zr: degraded caps from the lease hook itself: DGP = LIV(4) | DDC(8, micro-EVR) | DAQ(1) [| Q block]; state 'L''d' = UTC day(4) | spent XFL(8) | acquires(1)
    degradedCaps: async () => { const dg = String((await hookParamMap(1)).DGP || ''); if (dg.length < 26) return { on: false };
      const liv = parseInt(dg.slice(0, 8), 16), ddc = Number(BigInt('0x' + dg.slice(8, 24))) / 1e6, daq = parseInt(dg.slice(24, 26), 16);
      const h = await st(BL.LEASE_NS, '4C64' + '00'.repeat(30)), now = Number((await rpc('ledger', { ledger_index: 'validated' })).ledger.close_time), day = Math.floor(now / 86400);
      let spent = 0, acq = 0; if (h && h.length >= 26 && parseInt(h.slice(0, 8), 16) === day) { spent = BL.xflToNum(BigInt('0x' + h.slice(8, 24))); acq = parseInt(h.slice(24, 26), 16); }
      return { on: true, liv, ddc, daq, spent, acq, day }; },
    // t2838 zr (5): registry heartbeat (unix seconds) of a host; null = unknown
    hostHeartbeat: async host20 => { try { const r = BL.parseRegistry((await rpc('ledger_entry', { hook_state: { account: govAccount || GOV, key: BL.registryKey(Buffer.from(host20, 'hex')), namespace_id: govNs || GNS }, ledger_index: 'validated' })).node.HookStateData); return r ? r.heartbeat : null; } catch { return null; } },
    hostDomain: async host20 => { try { const d = (await rpc('account_info', { account: addressOfId(Buffer.from(host20, 'hex')), ledger_index: 'validated' })).account_data.Domain; return d ? Buffer.from(d, 'hex').toString() : null; } catch { return null; } },
    xahBalance: async a => { try { return Number((await rpc('account_info', { account: a, ledger_index: 'validated' })).account_data.Balance); } catch (e) { if (e.rpc === 'actNotFound') return 0; throw e; } },
    accountExists: async a => { try { await rpc('account_info', { account: a, ledger_index: 'validated' }); return true; } catch (e) { if (e.rpc === 'actNotFound') return false; throw e; } },
    messageKey: async host => (await rpc('account_info', { account: host, ledger_index: 'validated' })).account_data.MessageKey || null,
    // host checks like the lease hook: registry (governor state), MessageKey, EVR lease offers issued+owned by the host at <= PPC
    // t2055u: on-ledger Evernode registry reputation (byte 125, exactly what lease hook v2 checks against MRP 200); null = not registered / error
    hostRep: async host20 => { try { const r = BL.parseRegistry((await rpc('ledger_entry', { hook_state: { account: govAccount || GOV, key: BL.registryKey(Buffer.from(host20, 'hex')), namespace_id: govNs || GNS }, ledger_index: 'validated' })).node.HookStateData); return r ? r.reputation : null; } catch { return null; } },
    hostCheck: async address => {
      const host20 = accountIdOf(address); let reg = null;
      try { reg = BL.parseRegistry((await rpc('ledger_entry', { hook_state: { account: govAccount || GOV, key: BL.registryKey(host20), namespace_id: govNs || GNS }, ledger_index: 'validated' })).node.HookStateData); } catch (e) { if (e.rpc !== 'entryNotFound') throw e; }
      let ppc0 = 2700; try { const v = (await hookParamMap(1)).PPC; if (v) ppc0 = parseInt(v, 16); } catch {}
      // t2055u: registry reputation from the LEDGER (not evernode.app), MRP 200 like the hook; price cap = hook PPC (0.011 EVR/h)
      const now = Number((await rpc('ledger', { ledger_index: 'validated' })).ledger.close_time) + BL.RIPPLE_EPOCH, why = BL.registryReason(reg, { nowUnix: now, mrp: BL.HOOK_DEFAULTS.MRP, ppcMicro: ppc0 }); if (why) return { why, rep: reg ? reg.reputation : null };
      const ai = (await rpc('account_info', { account: address, ledger_index: 'validated' })).account_data; if (!ai.MessageKey) return { why: 'host has no MessageKey' };
      let objs = [], marker; do { const r = await rpc('account_objects', { account: address, type: 'uri_token', ledger_index: 'validated', limit: 400, ...(marker ? { marker } : {}) }); objs = objs.concat(r.account_objects || []); marker = r.marker; } while (marker);
      let ppc = 2700; try { const v = (await hookParamMap(1)).PPC; if (v) ppc = parseInt(v, 16); } catch {}
      const offers = BL.leaseOffers(objs, address, { ppcMicro: ppc }); if (!offers.length) return { why: 'no lease offer <= PPC' };
      return { messageKey: ai.MessageKey, ltk: offers[0].id, offers: offers.map(o => o.id), country: reg.country.toUpperCase(), rep: reg.reputation };
    },
    // the host reply to our acquire: a tx to the pool whose EVENT_DATA param = our request hash or one of its emitted txs (URITokenBuy)
    replyFor: async reqHash => {
      const want = new Set([String(reqHash).toUpperCase()]);
      try { const q = await rpc('tx', { transaction: reqHash }); for (const e of (q.meta?.HookEmissions || [])) want.add(e.HookEmission.EmittedTxnID.toUpperCase()); } catch { return null; }
      const r = await rpc('account_tx', { account: pool, limit: 200, ledger_index_min: -1, ledger_index_max: -1 });
      return r.transactions.map(x => ({ ...(x.tx || x.tx_json), hash: (x.tx || x.tx_json).hash || x.hash })).find(t => t.Destination === pool && (t.HookParameters || []).some(p => p.HookParameter.HookParameterName === EVT_KEY && want.has(p.HookParameter.HookParameterValue.toUpperCase()))) || null;
    },
    // t2057: latest evnAcquireSuccess reply of one host to the pool (for recovery after a failed upload / coordinator restart)
    replyFromHost: async host => { const r = await rpc('account_tx', { account: pool, limit: 400, ledger_index_min: -1, ledger_index_max: -1 });
      return r.transactions.map(x => ({ ...(x.tx || x.tx_json), hash: (x.tx || x.tx_json).hash || x.hash, ok: (x.meta || {}).TransactionResult === 'tesSUCCESS' }))
        .find(t => t.ok && t.Account === host && t.Destination === pool && Buffer.from(t.Memos?.[0]?.Memo?.MemoType || '', 'hex').toString() === 'evnAcquireSuccess') || null; },
    // t2230: the hosts' answers to OUR extends / acquires (Payments host -> pool with an evn* memo), newest first, from one account_tx page
    hostAnswers: async () => { const r = await rpc('account_tx', { account: pool, limit: 200, ledger_index_min: -1, ledger_index_max: -1 });
      return r.transactions.map(x => ({ ...(x.tx || x.tx_json), ok: (x.meta || {}).TransactionResult === 'tesSUCCESS' })).filter(t => t.ok && t.Destination === pool && t.Account !== pool)
        .map(t => ({ host: t.Account, date: t.date, type: Buffer.from(t.Memos?.[0]?.Memo?.MemoType || '', 'hex').toString() })).filter(a => /^evn(Extend|Acquire)(Success|Error)$/.test(a.type)); },
    replyTx: async hash => { try { const t = await rpc('tx', { transaction: hash }); return t.Destination === pool ? t : null; } catch { return null; } },
    // t2228: ledger result of one of our txs + the hook return strings (reason of a tecHOOK_REJECTED)
    txResult: async hash => { try { const t = await rpc('tx', { transaction: hash }), m = t.meta || {};
      const hr = (m.HookExecutions || []).map(h => { try { return Buffer.from(h.HookExecution.HookReturnString || '', 'hex').toString('utf8').replace(/\0+$/, ''); } catch { return ''; } }).filter(x => x && x !== 'rv: ok');
      return { validated: !!t.validated, result: m.TransactionResult || null, hookReturn: hr.join(' | ') }; } catch (e) { return e.rpc === 'txnNotFound' ? { validated: false, notFound: true } : null; } },
  };
}
