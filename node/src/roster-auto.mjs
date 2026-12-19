// t2653 (captain 22:19 Kyiv via Lexx): the nodes themselves use roster hook v8 (rshunt slot 3, 39598FA5…) — DESIGN.md §8 "optional node work".
//   D  DEATH   OP N, NSL 0x40+i (roster key i) / 0x50+j (standby j): permissionless, no signature. Submitted ONLY when THIS node's ledger read
//              proves the hook's DEAD(key): bound LID (state 'K''L'|key, else KLB/KLS seed) AND (URIToken entryNotFound OR owner != pool OR
//              ('L''H'|LID + GRC < now AND (standby OR 'L''V'..i + DST < now))). Reachability is never used. n >= 2 kept (hook rule).
//   T  TIDY    OP N, NSL 0x60+s: pending key s is moot by the hook's exact formula (slot key signed within LIV, or the pending key silent
//              > DST and older than DST).
//   L  BIND    OP N, NSL 0x20, NKY = MY key, NLD = MY lease (the one live lease-table row whose host Domain = my settings host), NEP =
//              bind counter 'K''b', SG = my signature over sha512h("SHEVR-LBIND1"|pool|NKY|NLD|NEP). Only when my binding differs.
//   O  TAKEOVER  OP N, NSL = slot of the LAST roster key (n == 1) that is DEAD, NKY = MY standby key j (registered >= SBA ago, FLG bit1),
//              S0 = 0x20+j | my signature over the roster digest (epoch). Standby 0 first, standby 1 after fallbackMs.
// One submitter per op: D/T use the shared payer order of lease-ops (coordSeq: live mesh ids, roster holders first, doomed dropped,
// funded first); rank r submits only after the op has been continuously provable on its OWN reads for r * fallbackMs, and a node that sees
// only a minority of the settings peers adds minorityDelayMs * (its index among all settings ids) (a partition does not double-submit).
// L/O are self ops (only the key holder can sign). Every submit re-reads the ledger first (dedupe); an in-flight tx blocks its op until
// validated or past LastLedgerSequence. No aloneMin gate: a lone survivor (order = [me]) acts alone; M is the hook's.
// Epoch-bumping ops (roster D, O) wait for strict session idle and no in-flight lease-ops proposal (N/S/E/... signatures over the old epoch
// are never broken; an expired proposal is re-collected by lease-ops with the new roster).
// Fee guard (own wallet): balance - fee >= minBalanceDrops, fee <= maxFeeDrops, >= minGapMs between submits of one kind, <= maxPerDay per
// kind and maxTotalPerDay overall, a rejected op key backs off rejectBackoffMs. Kill switch: cluster.ops.rosterAuto === false (or per op:
// rosterAutoOps { death, tidy, bind, takeover }). The hook re-checks everything; the worst case of a wrong node view is one fee.
import { createHash } from 'node:crypto';
import { readFileSync as rdF, writeFileSync as wrF, renameSync as mvF } from 'node:fs';
import { sign as edSign } from 'node:crypto';
import * as BL from './bootstrap-lease.mjs';
import { accountIdOf, addressOfId } from './xahau.mjs';
import { rosterDigest } from './lease-ops.mjs';

export const RA_DEFAULTS = { loopMs: 5 * 60_000, firstMs: 90_000, confirmReads: 2, fallbackMs: 10 * 60_000, minorityDelayMs: 15 * 60_000, liveHoldMs: 30 * 60_000,
  minBalanceDrops: 4_000_000, maxFeeDrops: 250_000, minGapMs: 10 * 60_000, maxPerDay: 6, maxTotalPerDay: 12, rejectBackoffMs: 6 * 3600_000, counterBackoffMs: 3 * 60_000,
  inflightGraceMs: 3 * 60_000, death: true, tidy: true, bind: true, takeover: true, file: null };
const sha512h = b => createHash('sha512').update(b).digest().subarray(0, 32);
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const hexU = b => Buffer.from(b).toString('hex').toUpperCase();
const P = (n, v) => ({ HookParameter: { HookParameterName: hexU(Buffer.from(n)), HookParameterValue: String(v).toUpperCase() } });
const kHex = (c, i = 0) => { const b = Buffer.alloc(32); b[0] = 0x4B; b[1] = c.charCodeAt(0); b[31] = i; return hexU(b); };
export const bindKey = pubHex => hexU(Buffer.concat([Buffer.from([0x4B, 0x4C]), Buffer.from(pubHex, 'hex').subarray(1, 31)]));
export const bindDigest = (pool20, pubHex, lidHex, ctr) => sha512h(Buffer.concat([Buffer.from('SHEVR-LBIND1'), pool20, Buffer.from(pubHex, 'hex'), Buffer.from(lidHex, 'hex'), u32(ctr)]));
const ZERO32 = '00'.repeat(32);

// ---- invokes (exact v8 parameter sets; relayer.mainnetKind accepts exactly these shapes as D / T / L / O) ----
export const deathInvoke = (pool, nsl, epoch) => ({ TransactionType: 'Invoke', Destination: pool, HookParameters: [P('OP', '4E'), P('NSL', nsl.toString(16).padStart(2, '0')), ...(nsl < 0x50 ? [P('NEP', hexU(u32(epoch)))] : [])] });
export const tidyInvoke = (pool, s) => ({ TransactionType: 'Invoke', Destination: pool, HookParameters: [P('OP', '4E'), P('NSL', (0x60 + s).toString(16))] });
export const bindInvoke = (pool, pubHex, lidHex, ctr, sigHex) => ({ TransactionType: 'Invoke', Destination: pool, HookParameters: [P('OP', '4E'), P('NSL', '20'), P('NKY', pubHex), P('NLD', lidHex), P('NEP', hexU(u32(ctr))), P('SG', sigHex)] });
export const takeoverInvoke = (pool, slot, pubHex, epoch, j, sigHex) => ({ TransactionType: 'Invoke', Destination: pool, HookParameters: [P('OP', '4E'), P('NSL', slot.toString(16).padStart(2, '0')), P('NKY', pubHex), P('NEP', hexU(u32(epoch))), P('S0', (0x20 + j).toString(16) + sigHex)] });

// ---- ledger snapshot (read-only, validated ledger). Unknown (rpc error) is never "dead": the read throws and the tick does nothing ----
export function v8Chain(rpc, pool) {
  const nsAll = async ns => { let out = [], marker; do { let r; try { r = await rpc('account_namespace', { account: pool, namespace_id: ns, ledger_index: 'validated', ...(marker ? { marker } : {}) }); } catch (e) { if (e.rpc === 'namespaceNotFound') return out; throw e; } out = out.concat(r.namespace_entries || []); marker = r.marker; } while (marker); return out; };
  const token = async lid => { try { return (await rpc('ledger_entry', { uri_token: lid, ledger_index: 'validated' })).node || null; } catch (e) { if (e.rpc === 'entryNotFound') return null; throw e; } };
  const params3 = async () => { const hk = (await rpc('ledger_entry', { hook: { account: pool }, ledger_index: 'validated' })).node, h = hk.Hooks?.[3]?.Hook, lp = {};
    if (h?.HookHash) { const d = (await rpc('ledger_entry', { hook_definition: h.HookHash, ledger_index: 'validated' })).node; for (const q of (d.HookParameters || [])) lp[Buffer.from(q.HookParameter.HookParameterName, 'hex').toString()] = q.HookParameter.HookParameterValue || ''; }
    for (const q of (h?.HookParameters || [])) { const n = Buffer.from(q.HookParameter.HookParameterName, 'hex').toString(); if (q.HookParameter.HookParameterValue === undefined) delete lp[n]; else lp[n] = q.HookParameter.HookParameterValue; }
    return { lp, hash: h?.HookHash || null }; };
  return {
    token,
    domain: async h20 => { try { const d = (await rpc('account_info', { account: addressOfId(Buffer.from(h20, 'hex')), ledger_index: 'validated' })).account_data.Domain; return d ? Buffer.from(d, 'hex').toString().toLowerCase() : null; } catch { return null; } },
    balance: async a => { try { return Number((await rpc('account_info', { account: a, ledger_index: 'validated' })).account_data.Balance); } catch (e) { if (e.rpc === 'actNotFound') return 0; throw e; } },
    txResult: async hash => { try { const t = await rpc('tx', { transaction: hash }); return { validated: !!t.validated, result: t.meta?.TransactionResult || null, ledger: t.ledger_index || null }; } catch (e) { return e.rpc === 'txnNotFound' ? { validated: false, notFound: true } : null; } },
    ledgerIndex: async () => Number((await rpc('ledger', { ledger_index: 'validated' })).ledger.ledger_index),
    async snapshot() {
      const now = Number((await rpc('ledger', { ledger_index: 'validated' })).ledger.close_time);
      const { lp, hash } = await params3(), bank = await nsAll(BL.BANK_NS);
      const ro = BL.rosterOf(bank), bm = new Map(bank.map(e => [e.HookStateKey.toUpperCase(), e.HookStateData.toUpperCase()]));
      const dth = /^[0-9A-F]{16}$/i.test(lp.DTH || '') ? { grc: parseInt(lp.DTH.slice(0, 8), 16), flg: parseInt(lp.DTH.slice(8, 16), 16) } : null;
      const dgr = /^[0-9A-F]{96}$/i.test(lp.DGR || '') ? { lns: lp.DGR.slice(0, 64).toUpperCase(), liv: parseInt(lp.DGR.slice(64, 72), 16), dst: parseInt(lp.DGR.slice(72, 80), 16) } : null;
      const g = h => (h && /^[0-9A-F]{2}$/i.test(h)) ? parseInt(h, 16) : null, sba = /^[0-9A-F]{8}$/i.test(lp.SBA || '') ? parseInt(lp.SBA, 16) : 3600;
      const seeds = []; for (const [nm, max] of [['KLB', 5], ['KLS', 2]]) { const v = String(lp[nm] || '').toUpperCase(); for (let e = 0; e < max && (e + 1) * 88 <= v.length; e++) seeds.push({ pre: v.slice(e * 88, e * 88 + 24), lid: v.slice(e * 88 + 24, e * 88 + 88) }); }
      const lease = dgr ? await nsAll(dgr.lns) : [], lm = new Map(lease.map(e => [e.HookStateKey.toUpperCase(), e.HookStateData.toUpperCase()]));
      const vt = i => { const v = lm.get('4C56' + '00'.repeat(29) + i.toString(16).padStart(2, '0').toUpperCase()); return v ? parseInt(v.slice(0, 8), 16) : 0; };
      const hz = lid => { const v = lm.get(BL.prepaidKey(lid)); return v && v.length >= 8 ? parseInt(v.slice(0, 8), 16) : null; };
      const binding = pubHex => { const s = bm.get(bindKey(pubHex)); if (s && s.length === 64) return s === ZERO32 ? { lid: null, src: 'unbound' } : { lid: s, src: 'state' };
        const e = seeds.find(x => x.pre === pubHex.slice(2, 26).toUpperCase()); return e ? { lid: e.lid, src: 'seed' } : { lid: null, src: 'none' }; };
      const rows = BL.leaseTable(lease), toks = new Map(), tok = async lid => { if (!toks.has(lid)) toks.set(lid, await token(lid)); return toks.get(lid); };
      const qat = s => { const v = bm.get(kHex('r', s)); return v ? parseInt(v.slice(0, 8), 16) : 0; };
      const bctr = (() => { const v = bm.get(kHex('b')); return v ? parseInt(v.slice(0, 8), 16) : 0; })();
      // DEAD(key) exactly as roster-hook-v8.c dead(): ki 0..4 roster slot, 0xFF standby
      const dead = async (pubHex, ki) => { if (!dth || !(dth.flg & 1) || !dgr) return { dead: false, why: 'DTH off' };
        const b = binding(pubHex); if (!b.lid) return { dead: false, why: 'unbound (' + b.src + ')' };
        const t = await tok(b.lid); if (!t) return { dead: true, why: 'lease ' + b.lid.slice(0, 8) + ' URIToken not found (burned)', lid: b.lid, proof: 'burned' };
        if (t.Owner !== pool) return { dead: true, why: 'lease ' + b.lid.slice(0, 8) + ' owned by ' + t.Owner, lid: b.lid, proof: 'transferred' };
        const h = hz(b.lid); if (h === null) return { dead: false, why: 'no horizon' };
        if (h + dth.grc >= now) return { dead: false, why: 'horizon + grace ahead' };
        if (ki !== 0xFF && vt(ki) + dgr.dst >= now) return { dead: false, why: 'key signed within DST' };
        return { dead: true, why: 'lease ' + b.lid.slice(0, 8) + ' expired ' + Math.round((now - h) / 3600) + ' h ago, silent', lid: b.lid, proof: 'expired' }; };
      const roster = [], standby = [], pending = [];
      for (const k of ro.keys) roster.push({ ...k, ...(await dead(k.pubHex, k.slot)) });
      for (const s of ro.standby) standby.push({ ...s, ...(await dead(s.pubHex, 0xFF)) });
      for (const q of ro.pending) { const has = ro.keys.some(k => k.slot === q.slot), at = qat(q.slot);
        const moot = !!dgr && ((has && vt(q.slot) + dgr.liv >= now) || (vt(0x10 + q.slot) + dgr.dst < now && at + dgr.dst < now)); pending.push({ ...q, at, moot }); }
      return { now, hookHash: hash, dth, dgr, sba, mnm: g(lp.MNM) || 1, E: ro.E, M: ro.M, N: ro.N, roster, standby, pending, bctr, rows, tok, binding, hz };
    } };
}

// ---- pure planner: snapshot + who I am -> candidate ops (no I/O except the snapshot's cached token reads) ----
export async function planOps(snap, { pubHex, myLid = null, pol = RA_DEFAULTS }) {
  const out = [], me = String(pubHex).toUpperCase(), onR = snap.roster.find(k => k.pubHex === me), onS = snap.standby.find(s => s.pubHex === me);
  if (!snap.dth || !(snap.dth.flg & 1)) return out;
  const n = snap.roster.length;
  if (pol.death !== false) {
    // a roster DEATH needs n >= 2 (hook); several dead keys: lowest slot first (one epoch bump per tick, the next tick sees the new epoch)
    const dr = snap.roster.filter(k => k.dead && k.pubHex !== me);
    if (n >= 2 && dr.length) { const k = dr[0]; out.push({ kind: 'D', key: 'D:' + (0x40 + k.slot) + ':' + k.pubHex + ':' + snap.E, nsl: 0x40 + k.slot, epoch: snap.E, bump: true, target: k.pubHex, why: k.why, proof: k.proof }); }
    for (const s of snap.standby) if (s.dead && s.pubHex !== me) out.push({ kind: 'D', key: 'D:' + (0x50 + s.sslot) + ':' + s.pubHex, nsl: 0x50 + s.sslot, bump: false, target: s.pubHex, why: s.why, proof: s.proof });
  }
  if (pol.tidy !== false) for (const q of snap.pending) if (q.moot) out.push({ kind: 'T', key: 'T:' + q.slot + ':' + q.pubHex, s: q.slot, bump: false, target: q.pubHex, why: 'pending key moot' });
  if (pol.bind !== false && (onR || onS) && myLid) { const b = snap.binding(me);
    if (b.lid !== myLid) { const t = await snap.tok(myLid); if (t && t.Owner && snap.rows.some(r => r.lid === myLid && r.row < 10)) out.push({ kind: 'L', key: 'L:' + me + ':' + myLid + ':' + snap.bctr, self: true, lid: myLid, ctr: snap.bctr, bump: false, why: 'binding ' + (b.lid ? b.lid.slice(0, 8) : b.src) + ' -> my lease ' + myLid.slice(0, 8) }); } }
  if (pol.takeover !== false && onS && !onR && (snap.dth.flg & 2) && n === 1 && snap.roster[0].dead && snap.now - onS.at >= snap.sba) {
    const last = snap.roster[0]; out.push({ kind: 'O', key: 'O:' + last.slot + ':' + me + ':' + snap.E, self: true, slot: last.slot, j: onS.sslot, epoch: snap.E, bump: true, delayRank: onS.sslot, why: 'last roster key dead (' + last.why + '), standby ' + onS.sslot + ' takes over' }); }
  return out;
}

export class RosterAuto {
  // o: id, key {priv, pubHex}, pool, relayer (prepare/submit, own wallet), chain (v8Chain), networkId, order async () -> ids (payer order),
  //    allIds () -> settings ids, live () -> ids on my mesh, myHost (settings host of this node), idle () -> bool, busy () -> bool (in-flight
  //    lease-ops proposals), policy, log, clock () -> ms
  constructor(o) {
    Object.assign(this, { log: () => {}, idle: () => true, busy: () => false, leaseHold: () => false, clock: () => Date.now(), networkId: 21337, live: () => [o.id], allIds: () => [o.id] }, o);
    this.pol = { ...RA_DEFAULTS, ...(o.policy || {}) }; this.pool20 = accountIdOf(this.pool); this.seen = new Map(); this.events = []; this.lastPlan = []; this.st = this.load();
  }
  load() { const f = this.pol.file; let s = null; if (f) try { s = JSON.parse(rdF(f, 'utf8')); } catch {} return { sub: [], back: {}, done: {}, inflight: null, ...(s || {}) }; }
  save() { const f = this.pol.file; if (!f) return; try { wrF(f + '.tmp', JSON.stringify(this.st)); mvF(f + '.tmp', f); } catch (e) { this.ev('state file not written', e.message); } }
  ev(...a) { this.events.push([this.clock(), ...a]); if (this.events.length > 200) this.events.shift(); this.log(...a); }
  sign(d) { return edSign(null, d, this.key.priv).toString('hex').toUpperCase(); }
  async myLid(snap) { if (!this.myHost) return null; const c = this.lidCache; if (c && this.clock() - c.at < 30 * 60_000 && snap.rows.some(r => r.lid === c.v)) return c.v;
    const host = String(this.myHost).toLowerCase(), hits = [];
    for (const r of snap.rows) { if (!(r.row < 10)) continue; /* hook BIND scans lease rows 0..9 only */ const t = await snap.tok(r.lid); if (!t || t.Owner !== this.pool) continue; if ((await this.chain.domain(r.host20)) === host) hits.push(r.lid); }
    const v = hits.length === 1 ? hits[0] : null; this.lidCache = { v, at: this.clock() }; return v; }
  // fee guard + rate limit for one kind (own wallet)
  feeWhy(kind) { const t = this.clock(), day = t - 86400_000, sub = this.st.sub.filter(x => x.at > day); this.st.sub = sub;
    const k = sub.filter(x => x.kind === kind); if (k.length && t - k[k.length - 1].at < this.pol.minGapMs) return 'rate: last ' + kind + ' ' + Math.round((t - k[k.length - 1].at) / 1000) + ' s ago';
    if (k.length >= this.pol.maxPerDay) return 'rate: ' + kind + ' ' + k.length + '/day'; if (sub.length >= this.pol.maxTotalPerDay) return 'rate: total ' + sub.length + '/day'; return null; }
  // my turn for a shared (non-self) op: rank in the payer order, continuous provability on my own reads
  async turn(op) { const t = this.clock(), s = this.seen.get(op.key) || { first: t, reads: 0 }; s.reads++; s.last = t; this.seen.set(op.key, s);
    if (s.reads < this.pol.confirmReads) return { go: false, why: 'confirm read ' + s.reads + '/' + this.pol.confirmReads };
    let wait = 0, rank = 0;
    if (op.self) { rank = op.delayRank || 0; wait = rank * this.pol.fallbackMs; }
    else { const ord = (await this.order()) || []; rank = ord.indexOf(this.id); if (rank < 0) return { go: false, why: 'not in the payer order' }; wait = rank * this.pol.fallbackMs;
      const all = [...new Set(this.allIds())].sort((a, b) => a - b), lv = new Set(this.live()); if (all.length > 1 && lv.size * 2 <= all.length) wait += this.pol.minorityDelayMs * Math.max(0, all.indexOf(this.id));
      if (op.kind === 'D' && op.target && this.livePub && this.livePub(op.target)) wait += this.pol.liveHoldMs; }   // the dead key's node is still on my mesh: give it time to BIND its new lease
    return t - s.first >= wait ? { go: true, rank } : { go: false, why: 'rank ' + rank + ', wait ' + Math.round((wait - (t - s.first)) / 1000) + ' s' }; }
  async tick() { const r = await this.step(); this.last = r; return r; }
  async step() {
    const out = [];
    if (this.st.inflight) { const f = this.st.inflight, r = await this.chain.txResult(f.hash).catch(() => null), li = await this.chain.ledgerIndex().catch(() => null);
      if (r && r.validated) { this.ev('roster-auto ' + f.kind + ' result ' + r.result, f.hash); if (r.result === 'tesSUCCESS') this.st.done[f.key] = this.clock(); else this.st.back[f.key] = this.clock() + this.pol.rejectBackoffMs; this.st.inflight = null; this.save(); }
      else if (li !== null && f.lls && li > f.lls + 2 && this.clock() - f.at > this.pol.inflightGraceMs) { this.ev('roster-auto ' + f.kind + ' expired unvalidated', f.hash); this.st.inflight = null; this.save(); }
      else return [{ wait: 'in flight ' + f.kind + ' ' + f.hash.slice(0, 8) }]; }
    const snap = await this.chain.snapshot(), myLid = await this.myLid(snap).catch(() => null);
    const ops = await planOps(snap, { pubHex: this.key.pubHex, myLid, pol: this.pol }); this.lastPlan = ops.map(o => ({ kind: o.kind, why: o.why }));
    const keys = new Set(ops.map(o => o.key)); for (const k of [...this.seen.keys()]) if (!keys.has(k)) this.seen.delete(k);   // provability broke -> clock restarts
    for (const op of ops) {
      if (this.st.done[op.key]) continue;
      if (this.st.back[op.key] && this.st.back[op.key] > this.clock()) { out.push({ op: op.kind, skip: 'backoff after reject' }); continue; }
      const tr = await this.turn(op); if (!tr.go) { out.push({ op: op.kind, skip: tr.why }); continue; }
      const holdBypass = op.kind === 'D' && !!this.leaseHold();   // t3043 Item 4 Fix 2: frozen session under leaseHold must not block DEATH
      if (op.bump && !((this.idle() || holdBypass) && !this.busy())) { out.push({ op: op.kind, skip: 'epoch bump deferred: session not idle or lease-ops proposal in flight' }); if (op.key !== this.deferNoted) { this.deferNoted = op.key; this.ev('roster-auto ' + op.kind + ' deferred to idle', op.why); } continue; }
      const fw = this.feeWhy(op.kind); if (fw) { out.push({ op: op.kind, skip: fw }); continue; }
      // dedupe: fresh ledger read right before the submit; the op must still be planned with the same key
      const s2 = await this.chain.snapshot(), again = (await planOps(s2, { pubHex: this.key.pubHex, myLid, pol: this.pol })).find(x => x.key === op.key);
      if (!again) { out.push({ op: op.kind, skip: 'gone on the fresh read (someone else did it)' }); continue; }
      let inv; if (op.kind === 'D') inv = deathInvoke(this.pool, op.nsl, op.epoch); else if (op.kind === 'T') inv = tidyInvoke(this.pool, op.s);
      else if (op.kind === 'L') inv = bindInvoke(this.pool, this.key.pubHex, op.lid, op.ctr, this.sign(bindDigest(this.pool20, this.key.pubHex, op.lid, op.ctr)));
      else inv = takeoverInvoke(this.pool, op.slot, this.key.pubHex, op.epoch, op.j, this.sign(rosterDigest(this.pool20, op.slot, this.key.pubHex, op.epoch)));
      let sg; try { sg = await this.relayer.prepare({ ...inv, NetworkID: this.networkId }); } catch (e) { out.push({ op: op.kind, skip: 'prepare failed ' + e.message }); continue; }
      const fee = Number(sg.tx.Fee), bal = await this.chain.balance(this.relayer.address);
      if (!(fee > 0 && fee <= this.pol.maxFeeDrops)) { out.push({ op: op.kind, skip: 'fee ' + fee + ' > cap ' + this.pol.maxFeeDrops }); continue; }
      if (bal - fee < this.pol.minBalanceDrops) { out.push({ op: op.kind, skip: 'wallet ' + bal + ' - fee < min ' + this.pol.minBalanceDrops }); if (this.lowNoted !== bal) { this.lowNoted = bal; this.ev('roster-auto fee guard: wallet too low', bal); } continue; }
      const r = await this.relayer.submit(sg); this.st.sub.push({ kind: op.kind, at: this.clock(), hash: sg.hash, fee });
      if (r.submitted && /^(tes|terQUEUED|tec)/.test(String(r.engine_result))) { this.st.inflight = { key: op.key, kind: op.kind, hash: sg.hash, lls: sg.tx.LastLedgerSequence, at: this.clock() }; }
      else this.st.back[op.key] = this.clock() + this.pol.counterBackoffMs;
      this.save(); this.ev('roster-auto submit ' + op.kind + ' (' + op.why + ')', r.submitted ? r.engine_result + ' ' + sg.hash : r.refused);
      out.push({ op: op.kind, submitted: !!r.submitted, engine: r.engine_result, refused: r.refused, hash: sg.hash, fee });
      break;   // one submit per tick (epoch / counters move)
    }
    return out;
  }
  start() { const run = async () => { if (this.running) return; this.running = true; try { await this.tick(); } catch (e) { this.ev('roster-auto tick error', String(e.message || e).slice(0, 160)); } finally { this.running = false; } };
    this.t0 = setTimeout(run, this.pol.firstMs); this.t0.unref?.(); this.iv = setInterval(run, this.pol.loopMs); this.iv.unref?.(); return this; }
  stop() { clearTimeout(this.t0); clearInterval(this.iv); }
  status() { return { on: true, plan: this.lastPlan, last: this.last || null, inflight: this.st.inflight, subs24h: this.st.sub.filter(x => x.at > this.clock() - 86400_000).length, events: this.events.slice(-5).map(e => [new Date(e[0]).toISOString(), ...e.slice(1)].join(' ').slice(0, 200)) }; }
}
