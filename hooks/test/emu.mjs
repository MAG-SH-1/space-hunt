// Minimal Hook API emulator for the SH+Evr bank hook (unit tests only). Models just what bank-hook.c imports.
import { readFileSync } from 'node:fs';
import { createHash, createPublicKey, verify as edVerify } from 'node:crypto';
export const E = { TOO_BIG: -3, TOO_SMALL: -4, DOESNT_EXIST: -5, ALREADY_SET: -8, PREREQ: -9, TOO_MANY_EMIT: -13 };
export const SF = { Account: 0x80001, Owner: 0x80002, Destination: 0x80003, Issuer: 0x80004, Amount: 0x60001, Balance: 0x60002,
  Flags: 0x20002, DestinationTag: 0x2000e, InvoiceID: 0x50011, SigningPubKey: 0x70003, EmitDetails: 0xe000d, IndexNext: 0x30001,
  Indexes: 0x130001, TransactionResult: 0x100003, Fee: 0x60008, SendMax: 0x60009, Memos: 0xf0009 };
export const TT = { PAYMENT: 0, ACCOUNT_SET: 3, ACCOUNT_DELETE: 21, INVOKE: 99 };
const sha256 = b => createHash('sha256').update(b).digest();
export const amt8 = drops => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(drops)); b[0] = 0x40 | (b[0] & 0x3f); return b; };
export const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
export const u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt.asUintN(64, BigInt(v))); return b; };
const idx = (tag, ...parts) => sha256(Buffer.concat([Buffer.from(tag), ...parts]));
export const accIndex = acc => idx('A', acc);
export const dirIndex = acc => idx('D', acc);
class Halt { constructor(kind, msg, code) { this.kind = kind; this.msg = msg; this.code = code; } }

export function makeLedger({ pool, poolBalance }) {
  const L = { pool, hookHash: Buffer.alloc(32, 0xB5), now: 1000, params: new Map(), state: new Map(), objects: new Map() };
  L.setAccount = (acc, balance, flags = 0) => L.objects.set(accIndex(acc).toString('hex'), new Map([[SF.Balance, amt8(balance)], [SF.Flags, u32(flags)]]));
  L.balance = acc => { const o = L.objects.get(accIndex(acc).toString('hex')); if (!o) return null; const b = Buffer.from(o.get(SF.Balance)); b[0] &= 0x3f; return b.readBigUInt64BE(0); };
  L.addBalance = (acc, d) => { const o = L.objects.get(accIndex(acc).toString('hex')); const v = L.balance(acc) + BigInt(d); o.set(SF.Balance, amt8(v)); };
  L.setAccount(pool, poolBalance);
  return L;
}

export async function loadHook(path) { return WebAssembly.compile(readFileSync(path)); }

// run one transaction through hook() (or cbak(what)); returns { kind: 'accept'|'rollback', msg, code, emits, line }
export async function run(mod, L, tx, { cbak = null } = {}) {
  let mem; const slots = new Map(); const emits = []; let reserve = null;
  const M = () => new Uint8Array(mem.buffer);
  const rd = (p, n) => Buffer.from(M().slice(p, p + n));
  const wr = (p, n, b) => { if (b.length > n) return E.TOO_SMALL; M().set(b, p); return b.length; };
  const fld = id => tx.fields.get(id);
  const imports = { env: {
    _g: () => 1,
    hook_account: (p, n) => BigInt(wr(p, n, L.pool)),
    hook_hash: (p, n, no) => BigInt(wr(p, n, L.hookHash)),
    accept: (p, n, c) => { throw new Halt('accept', rd(p, n).toString().replace(/\0+$/, ''), Number(c)); },
    rollback: (p, n, c) => { throw new Halt('rollback', rd(p, n).toString().replace(/\0+$/, ''), Number(c)); },
    otxn_type: () => BigInt(tx.type),
    otxn_field: (p, n, id) => { const v = fld(id); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    otxn_param: (p, n, kp, kn) => { const v = (tx.params || new Map()).get(rd(kp, kn).toString()); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    hook_param: (p, n, kp, kn) => { const v = L.params.get(rd(kp, kn).toString()); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    otxn_slot: () => BigInt(E.DOESNT_EXIST),
    state: (p, n, kp, kn) => { const v = L.state.get(rd(kp, kn).toString('hex')); if (v == null) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, v)); },
    state_set: (p, n, kp, kn) => { const k = rd(kp, kn).toString('hex'); if (n === 0) { L.state.delete(k); return 0n; } L.state.set(k, rd(p, n)); return BigInt(n); },
    ledger_seq: () => BigInt(L.now),
    util_keylet: (p, n, type, a, b, c, d) => {
      let ix;
      if (type === 3) ix = accIndex(rd(a, 20)); else if (type === 17) ix = rd(a, 32); else if (type === 18) ix = dirIndex(rd(a, 20));
      else if (type === 19) ix = idx('P', rd(a, 32), u32(b >>> 0), u32(c >>> 0)); else return BigInt(E.DOESNT_EXIST);
      return BigInt(wr(p, n, Buffer.concat([Buffer.from([0, 0]), ix])));
    },
    slot_set: (p, n, s) => { const k = rd(p, n).subarray(2).toString('hex'); const o = L.objects.get(k); if (!o) return BigInt(E.DOESNT_EXIST); slots.set(s, { obj: o }); return BigInt(s); },
    slot_subfield: (ps, id, ns) => { const s = slots.get(ps); if (!s || !s.obj) return BigInt(E.DOESNT_EXIST); const v = s.obj.get(id); if (v == null) return BigInt(E.DOESNT_EXIST); slots.set(ns, { val: v }); return BigInt(ns); },
    slot: (p, n, s) => { const x = slots.get(s); if (!x || !x.val) return BigInt(E.DOESNT_EXIST); return BigInt(wr(p, n, x.val)); },
    meta_slot: s => { if (!tx.meta) return BigInt(E.DOESNT_EXIST); slots.set(s, { obj: tx.meta }); return BigInt(s); },
    etxn_reserve: c => { if (reserve != null) return BigInt(E.ALREADY_SET); if (c > 255) return BigInt(E.TOO_BIG); reserve = c; return BigInt(c); },
    etxn_details: (p, n) => { M().fill(0, p, p + 138); return 138n; },
    etxn_fee_base: () => 20n,
    emit: (hp, hn, tp, tn) => {
      if (reserve == null) return BigInt(E.PREREQ); if (emits.length >= reserve) return BigInt(E.TOO_MANY_EMIT);
      const t = rd(tp, tn); const a = Buffer.from(t.subarray(31, 39)); a[0] &= 0x3f;
      emits.push({ tag: t.readUInt32BE(14), drops: a.readBigUInt64BE(0), account: t.subarray(85, 105).toString('hex'), dest: t.subarray(107, 127).toString('hex'), fls: t.readUInt32BE(20), lls: t.readUInt32BE(26) });
      M().fill(7, hp, hp + 32); return 32n;
    },
    util_sha512h: (op, on, ip, inn) => BigInt(wr(op, on, createHash('sha512').update(rd(ip, inn)).digest().subarray(0, 32))),
    util_verify: (dp, dn, sp, sn, kp, kn) => {
      const k = rd(kp, kn); if (k[0] !== 0xED) return 0n;
      const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), k.subarray(1)]), format: 'der', type: 'spki' });
      try { return edVerify(null, rd(dp, dn), key, rd(sp, sn)) ? 1n : 0n; } catch { return 0n; }
    },
  } };
  const snap = new Map(L.state);
  const inst = await WebAssembly.instantiate(mod, imports);
  mem = inst.exports.memory;
  try { cbak != null ? inst.exports.cbak(cbak) : inst.exports.hook(0); return { kind: 'none', emits }; }
  catch (e) {
    if (e instanceof Halt) {
      if (e.kind === 'rollback') { L.state = snap; return { kind: 'rollback', msg: e.msg, code: e.code, emits: [] }; }
      // apply: incoming XAH arrives in the pool, emitted payments leave it (fees ignored)
      return { kind: 'accept', msg: e.msg, code: e.code, emits };
    }
    throw e;
  }
}
