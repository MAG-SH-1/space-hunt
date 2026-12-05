// Phase 4: the cluster's own session ops (O open, B treasure, K close, R result, F timeout refund) built EXACTLY as the nodes build
// them (ops-policy.mjs proposals -> >= 3 node signatures -> buildOpInvoke -> Relayer.prepare, local sign -> decoded blob) and run
// through the REAL bank hook v0.6 wasm (emulator) with live rshunt parameters (LCK=1, TKN=0, TKT=10 XAH, MXD=20000).
// Also: every node refuses a proposal that does not match its own ledger view, and the wasm refuses < M signatures.
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { Relayer } from '../src/relayer.mjs';
import { buildOpInvoke, buildInvoke, resultDigest, opDigest, signResult } from '../src/result.mjs';
import { decode, accountIdOf, rpcClient, strOf, keypairs, addressOfPub } from '../src/xahau.mjs';
import { parseSession, ST } from '../src/tickets.mjs';
import { DEFAULT_OPS, proposeOpen, proposeBonus, checkOpen, checkBonus, checkClose, needsRefund, opParams, openBody, bonusBody } from '../src/ops-policy.mjs';
import { MockXahau } from './mock-xahau.mjs';
import { loadHook, makeLedger, run, SF, TT, amt8, u32, u64 } from '../../hooks/test/emu2.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const XAH = 1_000_000n, POOL_ADDR = 'rshuntDAo3451etRiKw18juAknirjTtsnL', POOL = accountIdOf(POOL_ADDR);
const dir = mkdtempSync(join(tmpdir(), 'ops-'));
const keys = [0, 1, 2, 3, 4].map(i => loadOrCreateNodeKey(join(dir, 'k' + i)));
const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
const players = [0, 1, 2].map(() => addressOfPub(keypairs.deriveKeypair(keypairs.generateSeed({ algorithm: 'ed25519' })).publicKey));
const mock = await new MockXahau({ poolAddress: POOL_ADDR, closeMs: 200 }).listen();   // autofill only (Sequence/Fee/LLS); nothing submitted here
const rel = new Relayer({ key: keys[2], rpc: rpcClient(mock.url) });
const mod = await loadHook(new URL('../../hooks/build/bank-hook-v06.wasm', import.meta.url).pathname);
const k = (c, f) => { const b = Buffer.alloc(32); b[0] = c.charCodeAt(0); f(b); return b.toString('hex'); };
const kS = sid => k('S', b => b.writeUInt32BE(sid, 28)), kG = n => k('G', b => { b[31] = n.charCodeAt(0); });
const L = makeLedger({ pool: POOL, poolBalance: 1100n * XAH });
L.params = new Map([['TKT', u64(10n * XAH)], ['OKM', Buffer.from([1])], ['MXD', u32(20000)], ['RVG', Buffer.from([0])], ['LCK', Buffer.from([1])], ['TKN', Buffer.from([0])], ['TIN', u64(1000n * XAH)], ['REG', Buffer.from([1])], ['LGD', u64(1)]]);
roster.forEach(r => L.state.set(k('K', b => { b[1] = 'k'.charCodeAt(0); b[31] = r.keyIndex; }), r.pub));
L.state.set(k('K', b => { b[1] = 'M'.charCodeAt(0); }), Buffer.from([3]));
L.state.set(kG('G'), u64(25_334_920n)); L.state.set(kG('L'), u32(30));   // live-like: G 25.33 XAH, last settled session 30
players.forEach(a => L.setAccount(accountIdOf(a), 100n * XAH));
// a node's read-only view of the emulated ledger (what XahauTickets.opsView() returns on the real one)
const view = () => { const l = L.state.get(kG('L')), lastSid = l ? l.readUInt32BE(0) : 0, s = L.state.get(kS(lastSid)); return { ledger: L.now, lastSid, last: s ? parseSession(s.toString('hex')) : null, G: L.state.get(kG('G')).readBigUInt64BE(0) }; };
const sessOf = sid => { const s = L.state.get(kS(sid)); return s ? parseSession(s.toString('hex')) : null; };
const asEmu = t => ({ type: TT.INVOKE, fields: new Map([[SF.Account, accountIdOf(t.Account)], [SF.Destination, accountIdOf(t.Destination)], [SF.Fee, amt8(t.Fee)]]), params: new Map((t.HookParameters || []).map(p => [strOf(p.HookParameter.HookParameterName), Buffer.from(p.HookParameter.HookParameterValue, 'hex')])) });
const payTx = (from, drops, tag) => ({ type: TT.PAYMENT, fields: new Map([[SF.Account, accountIdOf(from)], [SF.Destination, POOL], [SF.Amount, amt8(drops)], [SF.Fee, amt8(12)], [SF.DestinationTag, u32(tag)]]), params: new Map(), drops: BigInt(drops) });
// the node path: proposal -> every signer re-checks on its own view -> sign -> relayer builds + signs locally -> decoded -> wasm
async function relayed(op, sid, body, signers = [0, 3, 4]) {
  const d = opDigest(POOL, op, sid, body), sigs = signers.map(i => signResult(keys[i].priv, i, d));
  const signed = await rel.prepare(buildOpInvoke({ relayer: rel.address, poolAddress: POOL_ADDR, op, sid, extra: opParams(op, body), sigs, networkId: 21338 }));
  const t = decode(signed.blob), snap = new Map(L.state), r = await run(mod, L, asEmu(t));
  if (r.kind !== 'accept') L.state = snap;
  return { ...r, tx: t };
}
const R = r => r.kind + ': ' + r.msg;
try {
  // ---- O ----
  let v = view(), p = proposeOpen(v, DEFAULT_OPS);
  ok('O proposal from the ledger view: sid = last + 1 = 31, CAP 16, DLN = ledger + 1200', p && p.sid === 31 && p.body[0] === 16 && p.body.readUInt32BE(1) === L.now + 1200, p && p.body.toString('hex'));
  ok('every node accepts the same O within +-30 ledgers, refuses wrong sid / cap / far deadline', checkOpen(v, 31, p.body) === null && checkOpen({ ...v, ledger: v.ledger + 25 }, 31, p.body) === null &&
    !!checkOpen(v, 32, p.body) && !!checkOpen(v, 31, openBody(8, v.ledger + 1200)) && !!checkOpen(v, 31, openBody(16, v.ledger + 5000)) && !!checkOpen({ ...v, ledger: v.ledger + 40 }, 31, p.body));
  let r = await relayed('O', 31, p.body, [0, 1]);
  ok('wasm refuses O with only 2 node signatures (M = 3)', r.kind === 'rollback' && !sessOf(31), R(r));
  r = await relayed('O', 31, p.body);
  ok('wasm accepts the cluster-built O (3 node sigs, relayer = node key, local sign): session 31 open', r.kind === 'accept' && sessOf(31) && sessOf(31).status === ST.OPEN && sessOf(31).deadline === L.now + 1200 && r.tx.Account === rel.address, R(r));
  v = view();
  ok('a second O is refused by every node while a session exists', !proposeOpen(v) && /already exists/.test(checkOpen(v, 32, openBody(16, v.ledger + 1200))));
  // ---- tickets ----
  for (const a of players) await run(mod, L, payTx(a, 1n, ((5 << 29) >>> 0) + 7));   // REG=1: register (login) first
  for (const a of players) { const t = await run(mod, L, payTx(a, 10n * XAH, ((1 << 29) >>> 0) + 31)); if (t.kind !== 'accept') console.log('ticket', R(t)); }
  ok('3 tickets bought (wasm, 10 XAH each)', sessOf(31).seats === 3 && sessOf(31).bank === 30n * XAH, `bank ${sessOf(31).bank}`);
  // ---- B before K: refused ----
  ok('nodes refuse B while sales are open (B comes after K, as on the live desk)', !proposeBonus(view(), 31, sessOf(31)) && /not closed/.test(checkBonus(view(), 31, bonusBody(25n * XAH, 0n), sessOf(31))));
  // ---- K ----
  ok('nodes refuse K before the lobby time is over / with no seats', /lobby time/.test(checkClose(sessOf(31), false)) && /no seats/.test(checkClose({ ...sessOf(31), seats: 0 }, true)) && checkClose(sessOf(31), true) === null);
  r = await relayed('K', 31, Buffer.alloc(0), [1, 2, 4]);
  ok('wasm accepts the cluster K: sales closed', r.kind === 'accept' && sessOf(31).status === ST.CLOSED, R(r));
  // ---- B ----
  v = view(); p = proposeBonus(v, 31, sessOf(31));
  ok('B proposal: AMT = all of G in whole XAH (25), PRV = 0', p && p.body.readBigUInt64BE(0) === 25n * XAH && p.body.readBigUInt64BE(8) === 0n, p && p.body.toString('hex'));
  ok('nodes refuse a B with another AMT or PRV', !!checkBonus(v, 31, bonusBody(26n * XAH, 0n), sessOf(31)) && !!checkBonus(v, 31, bonusBody(24n * XAH, 0n), sessOf(31)) && !!checkBonus(v, 31, bonusBody(25n * XAH, 1n), sessOf(31)));
  r = await relayed('B', 31, bonusBody(30n * XAH, 0n));
  ok('wasm refuses a B above free G even with 3 signatures', r.kind === 'rollback', R(r));
  r = await relayed('B', 31, p.body);
  const s31 = sessOf(31), gAfter = view().G;
  ok('wasm accepts the cluster B: bank 30 -> 55 XAH, bonus 25, G 25.33 -> 0.33', r.kind === 'accept' && s31.bank === 55n * XAH && s31.bonus === 25n * XAH && gAfter === 334_920n, `${R(r)} bank ${s31.bank} G ${gAfter}`);
  ok('a second B is refused by the nodes (bonus already added / G < 1 XAH)', !proposeBonus(view(), 31, s31) && !!checkBonus(view(), 31, bonusBody(0n, 25n * XAH), s31));
  // ---- R ----
  const rows = [[0, 40n * XAH], [2, 15n * XAH]], d = resultDigest(POOL, 31, rows), sigs = [0, 1, 3].map(i => signResult(keys[i].priv, i, d));
  const sr = await rel.prepare(buildInvoke({ relayer: rel.address, poolAddress: POOL_ADDR, sid: 31, rows, sigs, networkId: 21338 }));
  r = await run(mod, L, asEmu(decode(sr.blob)));
  ok('wasm accepts R for the whole 55 XAH treasure (tickets + cluster bonus) and emits 2 payouts; session settled', r.kind === 'accept' && r.emits.length === 2 && !sessOf(31), `${R(r)} emits ${r.emits.map(e => e.drops).join(',')}`);
  v = view(); p = proposeOpen(v);
  ok('after settlement the cluster proposes the next session 32', p && p.sid === 32 && checkOpen(v, 32, p.body) === null);
  // ---- F (timeout refund, unsigned) ----
  r = await relayed('O', 32, p.body); await run(mod, L, payTx(players[1], 10n * XAH, ((1 << 29) >>> 0) + 32));
  const dl = sessOf(32).deadline;
  ok('needsRefund is false before the deadline, the hook refuses an early F', !needsRefund(view(), sessOf(32)) && (await run(mod, L, asEmu(decode((await rel.prepare(buildOpInvoke({ relayer: rel.address, poolAddress: POOL_ADDR, op: 'F', sid: 32, sigs: [], networkId: 21338 }))).blob)))).kind === 'rollback');
  L.now = dl + 1;
  ok('after the deadline every node sees needsRefund', needsRefund(view(), sessOf(32)));
  const sf = await rel.prepare(buildOpInvoke({ relayer: rel.address, poolAddress: POOL_ADDR, op: 'F', sid: 32, sigs: [], networkId: 21338 }));
  r = await run(mod, L, asEmu(decode(sf.blob)));
  ok('unsigned F relayed by a node: wasm refunds the seat (10 XAH) and drops the session', r.kind === 'accept' && r.emits.length === 1 && r.emits[0].drops === 10n * XAH, `${R(r)} emits ${r.emits.map(e => e.drops).join(',')}`);
  // ---- relayer funding RF (phase 4 plan): multisigned Payment rshunt -> new node account, paid from tech budget T ----
  const rf = (drops, spk = Buffer.alloc(0)) => ({ type: TT.PAYMENT, fields: new Map([[SF.Account, POOL], [SF.Destination, Buffer.alloc(20, 0x4E)], [SF.Amount, amt8(drops)], [SF.Fee, amt8(60)], [SF.SigningPubKey, spk]]), params: new Map(), drops: BigInt(drops) });
  const rfOk = await run(mod, L, rf(6n * XAH)), rfSingle = await run(mod, L, rf(6n * XAH, Buffer.concat([Buffer.from([0xED]), Buffer.alloc(32, 7)]))), rfBig = await run(mod, L, rf(5000n * XAH));
  ok('bank wasm: multisigned RF Payment (6 XAH to a node account) accepted from T; single-signed refused (LCK=1); more than T refused', rfOk.kind === 'accept' && /paid from T/.test(rfOk.msg) && rfSingle.kind === 'rollback' && rfBig.kind === 'rollback', `${R(rfOk)} | ${R(rfSingle)} | ${R(rfBig)}`);
  // ---- mock parity (used by the 5-process test) ----
  mock.setRoster(roster, 3); mock.state.set((await import('../src/tickets.mjs')).keyLastSid(), '0000001E'); mock.setG(25_334_920n);
  const relT = new Relayer({ key: keys[2], rpc: rpcClient(mock.url), submitUrl: mock.url });
  const mv = { ledger: mock.ledger, lastSid: 30, last: null, G: mock.G() }, mp = proposeOpen(mv);
  const send = async (op, sid, body, s = [0, 3, 4]) => relT.submit(await relT.prepare(buildOpInvoke({ relayer: relT.address, poolAddress: POOL_ADDR, op, sid, extra: opParams(op, body), sigs: s.map(i => signResult(keys[i].priv, i, opDigest(POOL, op, sid, body))), networkId: 21338 })));
  const o1 = await send('O', 31, mp.body); players.forEach(a => mock.buyTicket(31, a, null)); const k1 = await send('K', 31, Buffer.alloc(0)); const b1 = await send('B', 31, bonusBody(25n * XAH, 0n));
  ok('loopback mock applies the same O -> K -> B semantics (bank 55, G 0.33)', [o1, k1, b1].every(x => x.engine_result === 'tesSUCCESS') && mock.session(31).bank === 55n * XAH && mock.G() === 334_920n, [o1, k1, b1].map(x => x.engine_result).join(','));
} finally { mock.stop(); }
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-ops.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nops: ${pass}/${results.length} passed`); process.exitCode = fails ? 1 : 0;
