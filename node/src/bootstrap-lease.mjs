// t1972: bootstrap first lease (pure helpers, no network, no keys). Mirrors the on-chain checks of lease hook v2 (rshunt slot 1)
// so the tool refuses BEFORE paying a fee for a request the hook would reject. The hook re-checks everything anyway.
import { createHash } from 'node:crypto';
import { leaseAcquireDigest } from './lease-crypto.mjs';
export const RIPPLE_EPOCH = 946684800;
export const LEASE_NS = createHash('sha256').update('sh-evr-lease').digest('hex').toUpperCase();
export const BANK_NS = createHash('sha256').update('sh-evr-bank').digest('hex').toUpperCase();
export const EVR_ISSUER = 'rEvernodee8dJLaFsujS6q1EiXvZYmHXr8';
export const HOOK_DEFAULTS = { MXN: 5, HBW: 7200, MVR: [1, 0, 0], MRP: 200, CXP: 900, CPC: 1, PPC_MICRO: 2700 };
const hexU = b => Buffer.from(b).toString('hex').toUpperCase();
const P = (n, vHex) => ({ HookParameter: { HookParameterName: hexU(Buffer.from(n)), HookParameterValue: String(vHex).toUpperCase() } });
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
// Xahau XFL (int64) -> Number
export function xflToNum(x) {
  x = BigInt.asIntN(64, BigInt(x)); if (x === 0n) return 0;
  const neg = ((x >> 62n) & 1n) === 0n, exp = Number((x >> 54n) & 0xFFn) - 97, man = x & ((1n << 54n) - 1n);
  return (neg ? -1 : 1) * Number(man) * Math.pow(10, exp);
}
// registry key on the governor: 'EVR' 0x03 | 8 x 00 | host accid(20)
export const registryKey = host20 => hexU(Buffer.concat([Buffer.from('EVR'), Buffer.from([3]), Buffer.alloc(8), host20]));
export function parseRegistry(hex) {
  const b = Buffer.from(hex, 'hex');
  if (b.length < 126) return null;
  return { len: b.length, country: b.subarray(32, 34).toString('latin1'), max: b.readUInt32LE(84), active: b.readUInt32LE(88),
    heartbeat: Number(b.readBigUInt64LE(92)), version: [b[100], b[101], b[102]], reputation: b[125],
    leaseAmount: b.length >= 143 ? xflToNum(b.readBigInt64LE(135)) : null };
}
const vnum = v => (v[0] << 16) | (v[1] << 8) | v[2];
// same order and wording as the hook (A path)
export function registryReason(r, { nowUnix, hbw = HOOK_DEFAULTS.HBW, mvr = HOOK_DEFAULTS.MVR, mrp = HOOK_DEFAULTS.MRP, ppcMicro = HOOK_DEFAULTS.PPC_MICRO }) {
  if (!r) return 'host is not registered in the Evernode registry';
  if (r.heartbeat + hbw < nowUnix) return 'host heartbeat too old (inactive)';
  if (vnum(r.version) < vnum(mvr)) return 'host version too old';
  if (r.reputation < mrp) return 'host reputation too low';
  if (r.max <= r.active) return 'host has no free instance slot';
  if (r.leaseAmount != null && r.leaseAmount > 0 && r.leaseAmount > ppcMicro / 1e6 + 1e-12) return 'host registry lease price above cap PPC';
  return null;
}
// lease offers of the host (account_objects type uri_token): issued AND owned by the host, Evernode lease URI, EVR amount <= cap
export function isLeaseUri(uriHex) {
  try { const ascii = Buffer.from(uriHex, 'hex').toString('latin1'); if (ascii.length !== 80) return false; return Buffer.from(ascii, 'base64').subarray(0, 8).toString('latin1') === 'evrlease'; } catch { return false; }
}
export function leaseOffers(objs, host, { ppcMicro = HOOK_DEFAULTS.PPC_MICRO } = {}) {
  return objs.filter(o => o.LedgerEntryType === 'URIToken' && o.Issuer === host && o.Owner === host && o.Amount && typeof o.Amount === 'object' &&
    o.Amount.currency === 'EVR' && o.Amount.issuer === EVR_ISSUER && Number(o.Amount.value) > 0 && Number(o.Amount.value) <= ppcMicro / 1e6 + 1e-12 && isLeaseUri(o.URI || ''))
    .map(o => ({ id: o.index, price: Number(o.Amount.value) })).sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
}
// bank namespace entries -> roster
export function rosterOf(entries) {
  const m = new Map(entries.map(e => [e.HookStateKey.toUpperCase(), e.HookStateData.toUpperCase()]));
  const k = (c, i = 0) => { const b = Buffer.alloc(32); b[0] = 0x4B; b[1] = c.charCodeAt(0); b[31] = i; return hexU(b); };
  const keys = []; for (let i = 0; i < 5; i++) { const v = m.get(k('k', i)); if (v && v.length === 66) keys.push({ slot: i, pubHex: v }); }
  const M = m.has(k('M')) ? parseInt(m.get(k('M')), 16) : 0, N = m.has(k('N')) ? parseInt(m.get(k('N')), 16) : 0;
  const E = m.has(k('E')) ? parseInt(m.get(k('E')), 16) : 0;
  // t2067u roster v5 hot standby: 'K''s'..j key, 'K''t'..j registration time, 'K''C' standby counter, 'K''U' last standby change (absent on v4 = none)
  const standby = []; for (let j = 0; j < 2; j++) { const v = m.get(k('s', j)); if (v && v.length === 66) standby.push({ sslot: j, pubHex: v, at: m.has(k('t', j)) ? parseInt(m.get(k('t', j)).slice(0, 8), 16) : 0 }); }
  const C = m.has(k('C')) ? parseInt(m.get(k('C')).slice(0, 8), 16) : 0, U = m.has(k('U')) ? parseInt(m.get(k('U')).slice(0, 8), 16) : 0;
  // t2147 roster v6 pending keys: 'K''q'..j key, 'K''r'..j install time, 'K''P' counter, 'K''u' last install
  const pending = []; for (let j = 0; j < 5; j++) { const v = m.get(k('q', j)); if (v && v.length === 66) pending.push({ slot: j, pubHex: v, at: m.has(k('r', j)) ? parseInt(m.get(k('r', j)).slice(0, 8), 16) : 0 }); }
  const P = m.has(k('P')) ? parseInt(m.get(k('P')).slice(0, 8), 16) : 0, u = m.has(k('u')) ? parseInt(m.get(k('u')).slice(0, 8), 16) : 0;
  return { keys, M, N, E, standby, C, U, pending, P, u, seeded: keys.length > 0 && M >= 1 && N === keys.length && M <= N };
}
// lease namespace entries -> our lease table rows 'L''S'..i : LID(32) host(20) country(2)
export function leaseTable(entries) {
  const rows = [];
  for (const e of entries) { const k = e.HookStateKey.toUpperCase(); if (!k.startsWith('4C53')) continue; const d = Buffer.from(e.HookStateData, 'hex'); if (d.length < 54) continue;
    rows.push({ row: parseInt(k.slice(62), 16), lid: hexU(d.subarray(0, 32)), host20: hexU(d.subarray(32, 52)), country: d.subarray(52, 54).toString('latin1') }); }
  return rows;
}
// t2000: like the lease hook — a row is LIVE only while its URIToken exists and is owned by the pool (an expired lease is burned by
// the host; a failed acquire leaves the token with the host). tokenOf: async lid -> ledger URIToken node | null.
export async function liveRows(rows, pool, tokenOf) {
  const out = []; for (const r of rows) { let t = null; try { t = await tokenOf(r.lid); } catch {} if (t && t.Owner === pool) out.push(r); } return out;
}
// the Invoke for LOP 'A'. sigs: [{ index, sigHex(64B) }] in any order; memo: buildAcquireMemo(...).memo
export function acquireInvoke({ pool, relayer, host20, ltk, lxp, memo, sigs }) {
  const ps = [P('LOP', hexU(Buffer.from('A'))), P('HST', hexU(host20)), P('LTK', ltk), P('LXP', hexU(u32(lxp)))];
  sigs.forEach((s, i) => ps.push(P('S' + i, hexU(Buffer.concat([Buffer.from([s.index]), Buffer.from(s.sigHex, 'hex')])))));
  return { TransactionType: 'Invoke', Account: relayer, Destination: pool, Memos: [memo], HookParameters: ps };
}
export const acquireDigest = (pool20, host20, ltkHex, lxp, memoHash) => leaseAcquireDigest({ pool: pool20, host20, ltk: Buffer.from(ltkHex, 'hex'), lxp, memoHash });
// ---- t1990: LOP 'E' extend (lease hook v2). D = sha512h("SHEVR-LEASE1" | pool(20) | 'E' | LID(32) | MOM(1) | LXP(4) | prepaid-until(4)) ----
// prepaid-until = state 'L''H'+LID[0..30) (0 if never extended); it binds the signature to the current state, so a replay fails.
export const prepaidKey = lidHex => hexU(Buffer.concat([Buffer.from([0x4C, 0x48]), Buffer.from(lidHex, 'hex').subarray(0, 30)]));
export function extendDigest(pool20, lidHex, mom, lxp, prepaidUntil) {
  if (!Number.isInteger(mom) || mom < 1 || mom > 255) throw new Error('MOM 1..255');
  return createHash('sha512').update(Buffer.concat([Buffer.from('SHEVR-LEASE1'), pool20, Buffer.from('E'), Buffer.from(lidHex, 'hex'), Buffer.from([mom]), u32(lxp), u32(prepaidUntil || 0)])).digest().subarray(0, 32);
}
export function extendInvoke({ pool, relayer, lid, mom, lxp, sigs }) {
  const ps = [P('LOP', hexU(Buffer.from('E'))), P('LID', lid), P('MOM', hexU(Buffer.from([mom]))), P('LXP', hexU(u32(lxp)))];
  sigs.forEach((s, i) => ps.push(P('S' + i, hexU(Buffer.concat([Buffer.from([s.index]), Buffer.from(s.sigHex, 'hex')])))));
  return { TransactionType: 'Invoke', Account: relayer, Destination: pool, HookParameters: ps };
}
// lease URI (base64 "evrleaseL…", 80 chars) -> per-moment EVR price as XFL, decoded exactly like the hook (bytes 40..51 of the URI)
export function leaseUriPerMoment(uriHex) {
  let u = Buffer.from(uriHex, 'hex').toString('latin1'); if (u.length === 81) u = u.slice(1);
  if (u.length !== 80 || !u.startsWith('ZXZybGVhc2VM')) throw new Error('not an Evernode lease URI');
  const dec = Buffer.from(u.slice(40, 52), 'base64'); return xflToNum(dec.readBigInt64BE(1));
}
// mirrors the hook's E-side numeric checks (MOM <= MXM, AHD bound, PPC, DCP) — the hook re-checks everything
export function extendPrecheck({ mom, mxm = 1, nowUnix, prepaidUntilRipple, msz = 3600, ahd = 7200, perMoment, ppcEVR, spentTodayEVR = 0, dcpEVR }) {
  const now = nowUnix - RIPPLE_EPOCH, base = Math.max(prepaidUntilRipple || 0, now);
  if (mom < 1 || mom > mxm) return { why: `MOM ${mom} out of range 1..${mxm}` };
  if ((base - now) + mom * msz > ahd) return { why: 'lease already prepaid ahead (AHD)' };
  if (perMoment > ppcEVR + 1e-12) return { why: 'price per moment above PPC' };
  const amt = perMoment * mom; if (spentTodayEVR + amt > dcpEVR + 1e-12) return { why: 'daily cap DCP exceeded' };
  return { ok: true, amountEVR: amt, newPrepaidUntilRipple: base + mom * msz };
}
