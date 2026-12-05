// Hook API emulator v2 for SH+Evr v2 hooks (unit tests only). Superset of hooks/v05/emu.mjs:
// + state_foreign, ledger_last_time, XFL floats (float_set/compare/sum/negate/sign/mulratio/int/sto, slot_float), KEYLET_LINE,
// + otxn_slot, raw emitted tx bytes (decoded by the tests with ripple-binary-codec + live Xahau definitions).
import { readFileSync } from 'node:fs';
import { createRequire as _cr } from 'node:module';
const _decAcc = _cr(import.meta.url)('ripple-address-codec').decodeAccountID;
import { createHash, createPublicKey, verify as edVerify } from 'node:crypto';
export const E = { TOO_BIG: -3, TOO_SMALL: -4, DOESNT_EXIST: -5, ALREADY_SET: -8, INVALID_ARGUMENT: -7, PREREQ: -9, EMISSION_FAILURE: -11, TOO_MANY_EMIT: -13, INVALID_FLOAT: -10024 };

/** Official Xahau emit window (HookAPI.cpp): LLS >= current+1, LLS <= current+5, FLS present and FLS <= LLS.
 *  Docs / prepare() also set FLS = current+1. v0.7.2 uses FLS=current+1, LLS=FLS+4 (= current+5). */
export function emitWindow(raw) {
  const b = Buffer.from(raw || []);
  let fls, lls;
  for (let i = 0; i + 5 < b.length; i++) {
    if (b[i] === 0x20 && b[i + 1] === 0x1A) fls = b.readUInt32BE(i + 2);
    if (b[i] === 0x20 && b[i + 1] === 0x1B) lls = b.readUInt32BE(i + 2);
  }
  return { fls, lls };
}
export function emitRuleError(raw, ledgerSeq) {
  const { fls, lls } = emitWindow(raw);
  if (lls == null) return 'sfLastLedgerSequence missing';
  if (lls < ledgerSeq + 1) return 'sfLastLedgerSequence invalid (less than next ledger)';
  if (lls > ledgerSeq + 5) return 'sfLastLedgerSequence cannot be greater than current seq + 5';
  if (fls == null || fls > lls) return 'sfFirstLedgerSequence must be present and <= LastLedgerSequence';
  return null;
}

export const SF = { Account: 0x80001, Owner: 0x80002, Destination: 0x80003, Issuer: 0x80004, Amount: 0x60001, Balance: 0x60002,
  Flags: 0x20002, DestinationTag: 0x2000e, InvoiceID: 0x50011, SigningPubKey: 0x70003, EmitDetails: 0xe000d, IndexNext: 0x30001,
  Indexes: 0x130001, TransactionResult: 0x100003, Fee: 0x60008, SendMax: 0x60009, Memos: 0xf0009, URI: 0x70005, URITokenID: 0x50024 };
export const TT = { PAYMENT: 0, ACCOUNT_SET: 3, ACCOUNT_DELETE: 21, URITOKEN_BUY: 47, INVOKE: 99 };
const sha256 = b => createHash('sha256').update(b).digest();
export const amt8 = drops => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(drops)); b[0] = 0x40 | (b[0] & 0x3f); return b; };
export const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
export const u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt.asUintN(64, BigInt(v))); return b; };
const idx = (tag, ...parts) => sha256(Buffer.concat([Buffer.from(tag), ...parts]));
export const accIndex = acc => idx('A', acc);
export const dirIndex = acc => idx('D', acc);
export const lineIndex = (a, b, cur) => { const [x, y] = Buffer.compare(a, b) < 0 ? [a, b] : [b, a]; return idx('L', x, y, cur); };

// ---------- XFL ----------
const MIN_M = 1000000000000000n, MAX_M = 9999999999999999n;
export function xflMake(neg, m, e) {   // value = (neg?-1:1) * m * 10^e
  m = BigInt(m); if (m === 0n) return 0n;
  while (m > MAX_M) { m /= 10n; e++; }
  while (m < MIN_M) { m *= 10n; e--; }
  if (e < -96 || e > 80) throw new Error('xfl range');
  return ((neg ? 0n : 1n) << 62n) | (BigInt(e + 97) << 54n) | m;
}
export function xflParts(x) { x = BigInt.asUintN(64, BigInt(x)); if (x === 0n) return { neg: false, m: 0n, e: 0 }; return { neg: ((x >> 62n) & 1n) === 0n, m: x & ((1n << 54n) - 1n), e: Number((x >> 54n) & 0xffn) - 97 }; }
const SC = 120;   // compare/sum in a common fixed-point scale
const toFix = x => { const p = xflParts(x); const v = p.m * 10n ** BigInt(p.e + SC); return p.neg ? -v : v; };
const fromFix = v => { if (v === 0n) return 0n; const neg = v < 0n; if (neg) v = -v; return xflMake(neg, v, -SC); };
export const xflFromStr = s => { const neg = s.startsWith('-'); s = s.replace('-', ''); const [i, f = ''] = s.split('.'); return xflMake(neg, BigInt(i + f), -f.length); };
export const xflToNum = x => Number(toFix(x)) / 10 ** SC;
export const iouAmt = (xfl, cur, iss) => { const b = Buffer.alloc(48); b.writeBigUInt64BE(xfl === 0n ? 0x8000000000000000n : (BigInt(xfl) | (1n << 63n))); cur.copy(b, 8); iss.copy(b, 28); return b; };
export const curCode = c => { const b = Buffer.alloc(20); Buffer.from(c).copy(b, 12); return b; };

class Halt { constructor(kind, msg, code) { this.kind = kind; this.msg = msg; this.code = code; } }

export function makeLedger({ pool, poolBalance }) {
  const L = { pool, hookHash: Buffer.alloc(32, 0xB5), now: 1000, time: 848600000, params: new Map(), state: new Map(), objects: new Map(), foreign: new Map() };
  L.setAccount = (acc, balance, flags = 0) => L.objects.set(accIndex(acc).toString('hex'), new Map([[SF.Balance, amt8(balance)], [SF.Flags, u32(flags)]]));
  L.balance = acc => { const o = L.objects.get(accIndex(acc).toString('hex')); if (!o) return null; const b = Buffer.from(o.get(SF.Balance)); b[0] &= 0x3f; return b.readBigUInt64BE(0); };
  L.addBalance = (acc, d) => { const o = L.objects.get(accIndex(acc).toString('hex')); const v = L.balance(acc) + BigInt(d); o.set(SF.Balance, amt8(v)); };
  L.setForeign = (acc, ns, key, val) => L.foreign.set(acc.toString('hex') + ns.toString('hex') + key.toString('hex'), val);
  L.setAccount(pool, poolBalance);
  return L;
}
export async function loadHook(path) { return WebAssembly.compile(readFileSync(path)); }

export async function run(mod, L, tx, { cbak = null } = {}) {
  let mem; const slots = new Map(); const emits = []; let reserve = null;
  const M = () => new Uint8Array(mem.buffer);
  const rd = (p, n) => Buffer.from(M().slice(p, p + n));
  const wr = (p, n, b) => { if (b.length > n) return E.TOO_SMALL; M().set(b, p); return b.length; };
  const fld = id => tx.fields.get(id);
  const foreign = L.foreignOf || ((acc, ns, key) => L.foreign.get(acc.toString('hex') + ns.toString('hex') + key.toString('hex')));
  const imports = { env: {
    _g: () => 1,
    hook_account: (p, n) => BigInt(wr(p, n, L.pool)),
    hook_hash: (p, n) => BigInt(wr(p, n, L.hookHash)),
    accept: (p, n, c) => { throw new Halt('accept', rd(p, n).toString().replace(/\0+$/, ''), Number(c)); },
    rollback: (p, n, c) => { throw new Halt('rollback', rd(p, n).toString().replace(/\0+$/, ''), Number(c)); },
    otxn_type: () => BigInt(tx.type),
    otxn_field: (p, n, id) => { const v = fld(id); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    otxn_param: (p, n, kp, kn) => { const v = (tx.params || new Map()).get(rd(kp, kn).toString('latin1')); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    hook_param: (p, n, kp, kn) => { const v = L.params.get(rd(kp, kn).toString('latin1')); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    otxn_slot: s => { slots.set(s, { obj: tx.fields }); return BigInt(s); },
    state: (p, n, kp, kn) => { const v = L.state.get(rd(kp, kn).toString('hex')); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    state_set: (p, n, kp, kn) => { const k = rd(kp, kn).toString('hex'); if (n === 0) { L.state.delete(k); return 0n; } L.state.set(k, rd(p, n)); return BigInt(n); },
    state_foreign: (p, n, kp, kn, nsp, nsn, ap, an) => { const v = foreign(rd(ap, an), rd(nsp, nsn), rd(kp, kn)); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    ledger_seq: () => BigInt(L.now),
    ledger_last_time: () => BigInt(L.time),
    util_keylet: (p, n, type, a, b, c, d, e, f) => {
      let ix;
      if (type === 3) ix = accIndex(rd(a, 20)); else if (type === 17) ix = rd(a, 32); else if (type === 18) ix = dirIndex(rd(a, 20));
      else if (type === 19) ix = idx('P', rd(a, 32), u32(b >>> 0), u32(c >>> 0));
      else if (type === 9) ix = lineIndex(rd(a, 20), rd(c, 20), rd(e, 20)); else return BigInt(E.DOESNT_EXIST);
      return BigInt(wr(p, n, Buffer.concat([Buffer.from([0, 0]), ix])));
    },
    slot_set: (p, n, s) => { const k = rd(p, n).subarray(2).toString('hex'); const o = L.objects.get(k); if (!o) return BigInt(E.DOESNT_EXIST); slots.set(s, { obj: o }); return BigInt(s); },
    slot_subfield: (ps, id, ns) => { const s = slots.get(ps); if (!s || !s.obj) return BigInt(E.DOESNT_EXIST); const v = s.obj.get(id); if (v == null) return BigInt(E.DOESNT_EXIST); slots.set(ns, { val: v }); return BigInt(ns); },
    slot: (p, n, s) => { const x = slots.get(s); if (!x || !x.val) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, x.val)); },
    slot_float: s => { const x = slots.get(s); if (!x || !x.val) return BigInt(E.DOESNT_EXIST); const v = x.val;
      if (v.length === 48) { const r = v.readBigUInt64BE(0) & ~(1n << 63n); return BigInt.asIntN(64, r); }
      if (v.length === 8) { const b = Buffer.from(v); b[0] &= 0x3f; return xflMake(false, b.readBigUInt64BE(0), -6); } return BigInt(E.INVALID_FLOAT); },
    meta_slot: s => { if (!tx.meta) return BigInt(E.DOESNT_EXIST); slots.set(s, { obj: tx.meta }); return BigInt(s); },
    etxn_reserve: c => { if (reserve != null) return BigInt(E.ALREADY_SET); if (c > 255) return BigInt(E.TOO_BIG); reserve = c; return BigInt(c); },
    etxn_details: (p) => { M().fill(0, p, p + 138); return 138n; },
    etxn_fee_base: () => 20n,
    emit: (hp, hn, tp, tn) => {
      if (reserve == null) return BigInt(E.PREREQ); if (emits.length >= reserve) return BigInt(E.TOO_MANY_EMIT);
      const t = rd(tp, tn);
      const rule = emitRuleError(t, L.now);
      if (rule) return BigInt(E.EMISSION_FAILURE);
      const e = { raw: t, ...emitWindow(t) };
      if (t[2] === 0x00 && t[13] === 0x2E) { const a = Buffer.from(t.subarray(31, 39)); a[0] &= 0x3f; Object.assign(e, { tag: t.readUInt32BE(14), drops: a.readBigUInt64BE(0), account: t.subarray(85, 105).toString('hex'), dest: t.subarray(107, 127).toString('hex') }); }
      emits.push(e); M().fill(7, hp, hp + 32); return 32n;
    },
    // t2014u: REAL xahaud semantics: util_accid parses an r-ADDRESS string (not a pubkey). The old fake (sha256+ripemd160 of a pubkey)
    // hid the roster v2 bug that fails on mainnet with "F: util_accid".
    util_accid: (op, on, ip, inn) => { const s = rd(ip, inn).toString('latin1'); let h; try { h = Buffer.from(_decAcc(s)); } catch { return -7n; } return BigInt(wr(op, on, h)); },
    util_sha512h: (op, on, ip, inn) => BigInt(wr(op, on, createHash('sha512').update(rd(ip, inn)).digest().subarray(0, 32))),
    util_verify: (dp, dn, sp, sn, kp, kn) => {
      const k = rd(kp, kn); if (k[0] !== 0xED) return 0n;
      const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), k.subarray(1)]), format: 'der', type: 'spki' });
      try { return edVerify(null, rd(dp, dn), key, rd(sp, sn)) ? 1n : 0n; } catch { return 0n; }
    },
    // ---- XFL ----
    float_set: (e, m) => { m = BigInt(m); if (m === 0n) return 0n; return xflMake(m < 0n, m < 0n ? -m : m, Number(e)); },
    float_compare: (a, b, mode) => { const x = toFix(a), y = toFix(b); const r = (x === y && (mode & 1)) || (x < y && (mode & 2)) || (x > y && (mode & 4)); return r ? 1n : 0n; },
    float_sum: (a, b) => fromFix(toFix(a) + toFix(b)),
    float_negate: a => { if (BigInt(a) === 0n) return 0n; return BigInt.asIntN(64, BigInt.asUintN(64, BigInt(a)) ^ (1n << 62n)); },
    float_sign: a => xflParts(a).neg ? 1n : 0n,
    float_mulratio: (f, up, num, den) => { const v = toFix(f) * BigInt(num >>> 0) / BigInt(den >>> 0); return fromFix(v); },
    float_int: (f, dp, abs) => { let v = toFix(f); if (v < 0n && !abs) return BigInt(E.INVALID_FLOAT); if (v < 0n) v = -v; return v * 10n ** BigInt(dp) / 10n ** BigInt(SC); },
    float_sto: (wp, wl, cp, cl, ip, il, f, fc) => {
      /* HookAPI.cpp: field_code 0 = native XAH; issuer+currency with 0 is INVALID_ARGUMENT. sfAmount = 0x00060001 writes 0x61+48. */
      const field_code = Number(fc) >>> 0;
      const is_xrp = field_code === 0;
      const is_short = field_code === 0xFFFFFFFF;
      const hasCur = Number(cl) > 0, hasIss = Number(il) > 0;
      if ((hasIss && !hasCur) || (!hasIss && hasCur)) return BigInt(E.INVALID_ARGUMENT);
      if (hasIss && (is_xrp || is_short)) return BigInt(E.INVALID_ARGUMENT);
      if (!hasIss && !is_xrp && !is_short) return BigInt(E.INVALID_ARGUMENT);
      let header = Buffer.alloc(0);
      if (!is_xrp && !is_short) {
        const field = field_code & 0xFFFF, type = field_code >>> 16;
        if (field < 16 && type < 16) header = Buffer.from([(type << 4) + field]);
        else if (field >= 16 && type < 16) header = Buffer.from([(type << 4), field]);
        else if (field < 16 && type >= 16) header = Buffer.from([(field << 4), type]);
        else header = Buffer.from([0, type, field]);
      }
      let body;
      if (is_xrp) {
        const xfl = BigInt.asUintN(64, BigInt(f));
        const b = Buffer.alloc(8);
        b.writeBigUInt64BE(xfl === 0n ? 0n : (xfl & ~(1n << 63n) & ~(1n << 62n)) | (0b01000000n << 56n));
        body = b;
      } else {
        body = iouAmt(BigInt.asUintN(64, BigInt(f)), rd(cp, cl), rd(ip, il));
        if (is_short) body = body.subarray(0, 8);
      }
      const out = Buffer.concat([header, body]);
      if (out.length > Number(wl)) return BigInt(E.TOO_SMALL);
      return BigInt(wr(wp, wl, out));
    },
  } };
  const snap = new Map(L.state);
  const inst = await WebAssembly.instantiate(mod, imports);
  mem = inst.exports.memory;
  try { cbak != null ? inst.exports.cbak(cbak) : inst.exports.hook(0); return { kind: 'none', emits }; }
  catch (e) {
    if (e instanceof Halt) {
      if (e.kind === 'rollback') { L.state = snap; return { kind: 'rollback', msg: e.msg, code: e.code, emits: [] }; }
      return { kind: 'accept', msg: e.msg, code: e.code, emits };
    }
    throw e;
  }
}
