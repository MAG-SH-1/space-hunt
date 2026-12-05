// Relayer: the cluster-signed bank Invoke is autofilled (read-only RPC), signed LOCALLY with the node key, decoded back with the
// live Xahau definitions, checked by signature, run through the REAL bank hook v0.6 wasm (emulator), and submitted ONLY to a
// loopback mock with a test NetworkID. Mainnet NetworkID 21337 and non-loopback endpoints are refused before any network call.
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { Relayer, submitGuard, verifySignedBlob } from '../src/relayer.mjs';
import { buildInvoke, buildOpInvoke, resultDigest, opDigest, signResult } from '../src/result.mjs';
import { decode, encode, accountIdOf, rpcClient, strOf, keypairs, addressOfPub } from '../src/xahau.mjs';
import { MockXahau } from './mock-xahau.mjs';
import { loadHook, makeLedger, run, SF, TT, amt8, u32, u64 } from '../../hooks/test/emu2.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const POOL_ADDR = 'rshuntDAo3451etRiKw18juAknirjTtsnL', POOL = accountIdOf(POOL_ADDR);
const dir = mkdtempSync(join(tmpdir(), 'relayer-'));
const keys = [0, 1, 2, 3, 4].map(i => loadOrCreateNodeKey(join(dir, 'k' + i)));
const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
const players = [0, 1, 2].map(() => addressOfPub(keypairs.deriveKeypair(keypairs.generateSeed({ algorithm: 'ed25519' })).publicKey));
const sid = 41, rows = [[0, 12_500_000n], [2, 7_250_000n]];
const d = resultDigest(POOL, sid, rows), sigs = [0, 2, 4].map(i => signResult(keys[i].priv, i, d));
const mock = await new MockXahau({ poolAddress: POOL_ADDR, closeMs: 200 }).listen();
const rpc = rpcClient(mock.url);
const rel = new Relayer({ key: keys[1], rpc, submitUrl: mock.url });
ok('relayer account = address of the node key (no extra secret)', rel.address === addressOfPub(keys[1].pubHex) && rel.address.startsWith('r'), rel.address);
try {
  // --- mainnet-format Invoke: sign locally, never submit ---
  const invMain = buildInvoke({ relayer: rel.address, poolAddress: POOL_ADDR, sid, rows, sigs });
  const calls0 = mock.calls.length;
  const sm = await rel.prepare(invMain);
  const dm = decode(sm.blob);
  ok('mainnet-format Invoke autofilled (read-only) and signed locally', dm.TransactionType === 'Invoke' && dm.NetworkID === 21337 && dm.Sequence === 5 && Number(dm.Fee) >= 120 && dm.LastLedgerSequence > mock.ledger && !!dm.TxnSignature, `seq ${dm.Sequence} fee ${dm.Fee} lls ${dm.LastLedgerSequence} hash ${sm.hash.slice(0, 16)}`);
  ok('decoded blob keeps OP/SID/PAY/S0..S2 exactly', JSON.stringify(dm.HookParameters) === JSON.stringify(invMain.HookParameters) && dm.Destination === POOL_ADDR);
  ok('signature verifies; a flipped byte does not', verifySignedBlob(sm.blob) && !verifySignedBlob(sm.blob.slice(0, 40) + (sm.blob[40] === 'A' ? 'B' : 'A') + sm.blob.slice(41)));
  const callsBefore = mock.calls.length;
  const rs = await rel.submit(sm);
  ok('submit of a NetworkID 21337 tx is refused before any network call', !rs.submitted && /21337/.test(rs.refused) && mock.calls.length === callsBefore, rs.refused);
  const relRemote = new Relayer({ key: keys[1], rpc, submitUrl: 'https://xahau.network' });
  const rr = await relRemote.submit({ ...sm, blob: encode({ ...dm, NetworkID: 21338 }) });
  ok('submit to a non-loopback endpoint is refused (even with a test NetworkID)', !rr.submitted && /not loopback/.test(rr.refused), rr.refused);
  ok('guard: no endpoint configured -> refused', !(await new Relayer({ key: keys[1], rpc }).submit(sm)).submitted && submitGuard('http://127.0.0.1:1/', { NetworkID: 21337 }) !== null && submitGuard('http://127.0.0.1:1/', { NetworkID: 21338 }) === null);
  ok('only read-only RPC methods were called while preparing', mock.calls.slice(calls0).every(m => ['account_info', 'ledger_current', 'fee'].includes(m)), [...new Set(mock.calls.slice(calls0))].join(','));
  // --- the signed blob through the REAL bank hook v0.6 wasm ---
  const mod = await loadHook(new URL('../../hooks/build/bank-hook-v06.wasm', import.meta.url).pathname);
  const mkL = status => {
    const L = makeLedger({ pool: POOL, poolBalance: 1100n * 1000000n });
    L.params = new Map([['TKT', u64(10000000n)], ['OKM', Buffer.from([1])], ['MXD', u32(20000)], ['RVG', Buffer.from([0])], ['LCK', Buffer.from([1])], ['TKN', Buffer.from([0])], ['TIN', u64(1000000000n)]]);
    const k = (c, f) => { const b = Buffer.alloc(32); b[0] = c.charCodeAt(0); f(b); return b.toString('hex'); };
    roster.forEach(r => L.state.set(k('K', b => { b[1] = 'k'.charCodeAt(0); b[31] = r.keyIndex; }), r.pub));
    L.state.set(k('K', b => { b[1] = 'M'.charCodeAt(0); }), Buffer.from([3]));
    L.state.set(k('G', b => { b[31] = 'G'.charCodeAt(0); }), u64(25000000n));
    const sv = Buffer.alloc(28); sv[0] = status; sv[1] = 16; sv[2] = 3; sv.writeUInt32BE(L.now + 500, 4); sv.writeBigUInt64BE(30000000n, 8);
    L.state.set(k('S', b => b.writeUInt32BE(sid, 28)), sv);
    players.forEach((a, i) => { const v = Buffer.alloc(28); accountIdOf(a).copy(v); v.writeBigUInt64BE(10000000n, 20); L.state.set(k('E', b => { b.writeUInt32BE(sid, 27); b[31] = i; }), v); L.setAccount(accountIdOf(a), 100n * 1000000n); });
    L.state.set(k('G', b => { b[31] = 'B'.charCodeAt(0); }), u64(30000000n));
    return L;
  };
  const asEmu = t => ({ type: TT.INVOKE, fields: new Map([[SF.Account, accountIdOf(t.Account)], [SF.Destination, accountIdOf(t.Destination)], [SF.Fee, amt8(t.Fee)]]), params: new Map(t.HookParameters.map(p => [strOf(p.HookParameter.HookParameterName), Buffer.from(p.HookParameter.HookParameterValue, 'hex')])) });
  const L = mkL(2), r1 = await run(mod, L, asEmu(dm));
  ok('bank hook v0.6 wasm accepts the relayed, locally signed R Invoke and emits the payouts', r1.kind === 'accept' && r1.emits.length === rows.length, `${r1.kind}: ${r1.msg} emits ${r1.emits.length}`);
  const kd = opDigest(POOL, 'K', sid), ksigs = [1, 3, 4].map(i => signResult(keys[i].priv, i, kd));
  const sk = await rel.prepare(buildOpInvoke({ relayer: rel.address, poolAddress: POOL_ADDR, op: 'K', sid, sigs: ksigs }));
  const r2 = await run(mod, mkL(1), asEmu(decode(sk.blob)));
  ok('bank hook v0.6 wasm accepts the cluster-signed K (close sales) Invoke', r2.kind === 'accept' && /sales closed/.test(r2.msg), `${r2.kind}: ${r2.msg}`);
  const r3 = await run(mod, mkL(1), asEmu(decode((await rel.prepare(buildOpInvoke({ relayer: rel.address, poolAddress: POOL_ADDR, op: 'K', sid, sigs: ksigs.slice(0, 2) }))).blob)));
  ok('K with only 2 node signatures is rejected by the wasm (M = 3)', r3.kind === 'rollback', `${r3.kind}: ${r3.msg}`);
  // --- test network: submit to the loopback mock ---
  mock.setRoster(roster, 3); mock.openSession(sid); players.forEach(a => mock.buyTicket(sid, a, null)); mock.close();
  const relT = new Relayer({ key: keys[1], rpc, submitUrl: mock.url });
  const kT = await relT.prepare(buildOpInvoke({ relayer: relT.address, poolAddress: POOL_ADDR, op: 'K', sid, sigs: ksigs, networkId: 21338 }));
  const s1 = await relT.submit(kT);
  ok('test-network K submitted to the loopback mock: tesSUCCESS, sales closed', s1.submitted && s1.engine_result === 'tesSUCCESS' && mock.session(sid).status === 2, JSON.stringify(s1));
  const s2 = await relT.submit(kT);
  ok('the same signed blob again: tefPAST_SEQ (no double apply)', s2.engine_result === 'tefPAST_SEQ', s2.engine_result);
} finally { mock.stop(); }
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-relayer.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nrelayer: ${pass}/${results.length} passed`); process.exitCode = fails ? 1 : 0;
