// node 3d/test-pool-hook.mjs — логика hooks/pool-hook.c на собранном wasm (hooks/build/*.wasm) с эмуляцией Hook API.
// Это НЕ проверка guard-checker'а xahaud и не SetHook: только что код хука решает accept/rollback так, как задумано.
import { readFileSync, existsSync } from 'node:fs';
import { decodeAccountID } from 'ripple-address-codec';
import { Wallet } from 'xrpl';
import { destinationTag } from '../xahau/memo.mjs';
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const SF_ACCOUNT = (8 << 16) + 1, SF_DTAG = (2 << 16) + 14, TT_PAYMENT = 0, TT_INVOKE = 99;
const DOESNT_EXIST = -5n;
const file = g => new URL(`../hooks/build/pool-hook-gate${g}.wasm`, import.meta.url);
if (!existsSync(file(0)) || !existsSync(file(1))) { console.log('SKIP: нет hooks/build/*.wasm (собери: hooks/README.md)'); process.exit(0); }

const pool = Wallet.generate().address, raven = Wallet.generate().address, stranger = Wallet.generate().address;
const id = a => Buffer.from(decodeAccountID(a));
class Exit { constructor(kind, msg, code) { this.kind = kind; this.msg = msg; this.code = code; } }

function run(g, tx, state) {
  const mod = new WebAssembly.Module(readFileSync(file(g)));
  let mem; const guards = new Map();
  const u8 = () => new Uint8Array(mem.buffer);
  const write = (ptr, len, buf) => { if (buf.length > len) return -4n; u8().set(buf, ptr); return BigInt(buf.length); };
  const read = (ptr, len) => Buffer.from(u8().slice(ptr, ptr + len));
  const env = {
    _g: (gid, max) => { const n = (guards.get(gid) || 0) + 1; guards.set(gid, n); if (n > max) throw new Exit('rollback', 'guard', -1n); return 1; },
    hook_account: (p, l) => write(p, l, id(pool)),
    otxn_type: () => BigInt(tx.type),
    otxn_field: (p, l, f) => {
      if (f === SF_ACCOUNT) return write(p, l, id(tx.account));
      if (f === SF_DTAG) { if (tx.tag == null) return DOESNT_EXIST; const b = Buffer.alloc(4); b.writeUInt32BE(tx.tag >>> 0); return write(p, l, b); }
      return DOESNT_EXIST;
    },
    otxn_param: (p, l, np, nl) => { const v = (tx.params || {})[read(np, nl).toString('latin1')]; return v ? write(p, l, v) : DOESNT_EXIST; },
    state: (p, l, kp, kl) => { const v = state.get(read(kp, kl).toString('hex')); return v ? write(p, l, v) : DOESNT_EXIST; },
    state_set: (p, l, kp, kl) => { const k = read(kp, kl).toString('hex'); if (!l) { if (!state.has(k)) return DOESNT_EXIST; state.delete(k); return 0n; } state.set(k, read(p, l)); return BigInt(l); },
    accept: (p, l, c) => { throw new Exit('accept', read(p, l).toString(), c); },
    rollback: (p, l, c) => { throw new Exit('rollback', read(p, l).toString(), c); },
  };
  const inst = new WebAssembly.Instance(mod, { env });
  mem = inst.exports.memory;
  try { inst.exports.hook(0); return { kind: 'none' }; } catch (e) { if (e instanceof Exit) return e; throw e; }
}

const ticket = (acc, kind = 'ticket') => ({ type: TT_PAYMENT, account: acc, tag: destinationTag(kind, 'S1', '*') });
const addRavens = (addrs, op = 'A') => ({ type: TT_INVOKE, account: pool, params: Object.fromEntries([['OP', Buffer.from(op)], ...addrs.map((a, i) => ['R' + i, id(a)])]) });

for (const g of [0, 1]) {
  const st = new Map();
  const tag = `gate${g}:`;
  ok(run(g, { type: TT_PAYMENT, account: pool, tag: destinationTag('payout', 'S1', raven) }, st).kind === 'accept', tag + ' исходящая выплата пула → accept');
  ok(run(g, { type: TT_PAYMENT, account: pool, tag: destinationTag('refund', 'S1', stranger) }, st).kind === 'accept', tag + ' исходящий возврат пула → accept');
  ok(run(g, { type: TT_PAYMENT, account: stranger }, st).kind === 'accept', tag + ' пополнение пула без тега → accept');
  ok(run(g, { type: TT_PAYMENT, account: stranger, tag: 7 }, st).kind === 'accept', tag + ' входящий не-билет → accept');
  ok(run(g, { type: 3, account: stranger }, st).kind === 'accept', tag + ' не Payment → accept');
  ok(run(g, { ...addRavens([stranger]), account: stranger }, st).kind === 'accept' && st.size === 0, tag + ' чужой Invoke реестр не трогает');
  const r = run(g, addRavens([raven, Wallet.generate().address]), st);
  ok(r.kind === 'accept' && r.code === 2n && st.size === 2, tag + ' Invoke пула OP=A: 2 ворона в state');
  const t1 = run(g, ticket(raven), st), t2 = run(g, ticket(stranger), st), t3 = run(g, ticket(stranger, 'next'), st);
  if (g === 0) ok(t1.kind === 'accept' && t2.kind === 'accept' && t3.kind === 'accept', tag + ' ГЕЙТ ВЫКЛ: билет от любого аккаунта принят (testnet)');
  else {
    ok(t1.kind === 'accept', tag + ' билет от ворона → accept');
    ok(t2.kind === 'rollback' && t3.kind === 'rollback' && /no raven/.test(t2.msg), tag + ' билет/next без ворона → rollback (платёж не принят)');
  }
  const big = Array.from({ length: 8 }, () => Wallet.generate().address);
  ok(run(g, addRavens(big), st).code === 8n && st.size === 10, tag + ' 8 воронов за один Invoke (guard не превышен)');
  ok(run(g, addRavens([raven], 'D'), st).kind === 'accept' && st.size === 9, tag + ' OP=D удаляет ворона');
  if (g === 1) ok(run(g, ticket(raven), st).kind === 'rollback', tag + ' после удаления — билет не принят');
}
console.log(fail ? `\n${fail} FAIL` : '\nхук: все проверки OK'); process.exit(fail ? 1 : 0);
