// t2185: roster hook v7 OP 'P' backup CID (state 'B''K' / counter 'B''C'), chained with bank v0.7.4 (passes P) and a v0.7.3 control (rejects P).
import { createHash, generateKeyPairSync, sign as edSign } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadHook, makeLedger, run, SF, TT, amt8, u32, u64 } from './emu2.mjs';
const require = createRequire(import.meta.url);
const { decodeAccountID } = require('ripple-address-codec');
const here = p => new URL(p, import.meta.url).pathname;
const bank074 = await loadHook(here('../build/bank-hook-v074.wasm'));
const bank073 = await loadHook(here('../build/bank-hook-v073.wasm'));
const rosMod = await loadHook(here('../build/roster-hook-v7.wasm'));
const XAH = 1_000_000n;
const acc = n => Buffer.alloc(20, n);
const POOL = acc(0xAA), RELAYER = acc(0x11);
const ALR = Buffer.from(decodeAccountID('rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN'));
const mkKey = () => { const k = generateKeyPairSync('ed25519'); const x = Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url'); return { priv: k.privateKey, pub: Buffer.concat([Buffer.from([0xED]), x]) }; };
const SERVER = mkKey(), NODES = [mkKey(), mkKey(), mkKey(), mkKey(), mkKey()], SPARE = mkKey();
const sha512h = b => createHash('sha512').update(b).digest().subarray(0, 32);
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const key = (c, tail) => { const k = Buffer.alloc(32); k[0] = c.charCodeAt(0); tail(k); return k.toString('hex'); };
const kR = (sub, i = 0) => key('K', k => { k[1] = sub.charCodeAt(0); k[31] = i; });
const kBK = () => key('B', k => { k[1] = 0x4B; });
const kBC = () => key('B', k => { k[1] = 0x43; });
const kGlob = n => key('G', k => { k[31] = n.charCodeAt(0); });
let L, rosParams;
const liveBank = () => new Map([['TKT', u64(10n * XAH)], ['OKM', Buffer.from([1])], ['OK0', SERVER.pub], ['MXD', u32(20000)], ['RVG', Buffer.from([1])],
  ['LCK', Buffer.from([1])], ['REG', Buffer.from([1])], ['LGD', u64(1)], ['ODN', acc(0x0D)], ['TIN', u64(1000n * XAH)], ['TLO', u64(300n * XAH)],
  ['TA0', acc(0xC1)], ['TA1', acc(0xC2)], ['TA2', acc(0xC3)], ['TKN', Buffer.from([0])]]);
const plannedRos = () => new Map([['RLT', u32(86400)], ['MNM', Buffer.from([1])], ['ALR', ALR], ['RSE', u32(1)], ['RK0', SERVER.pub],
  ['FLO', u64(3n * XAH)], ['FTG', u64(10n * XAH)], ['FND', u64(35n * XAH)], ['FGD', u64(50n * XAH)], ['TLO', u64(300n * XAH)]]);
function fresh() {
  L = makeLedger({ pool: POOL, poolBalance: 990n * XAH }); L.params = liveBank(); rosParams = plannedRos(); L.time = 848650000;
  L.setAccount(RELAYER, 2000n * XAH);
  L.state.set(kGlob('G'), u64(25_333_896n));
}
async function chain(tx, bankMod = bank074) {
  const snap = new Map(L.state), bankParams = L.params;
  const rb = await run(bankMod, L, tx);
  if (rb.kind !== 'accept') { L.state = snap; return { ...rb, by: 'bank' }; }
  L.params = rosParams; const rr = await run(rosMod, L, tx); L.params = bankParams;
  if (rr.kind !== 'accept') { L.state = snap; return { ...rr, by: 'roster', bank: rb }; }
  return { kind: 'accept', msg: rb.msg + ' | ' + rr.msg, bank: rb, ros: rr };
}
const Rs = r => r.kind + (r.by ? '(' + r.by + ')' : '') + ': ' + r.msg;
function coldX(keys) {
  const params = new Map([['OP', Buffer.from('X')]]);
  keys.forEach((k, i) => { if (k) params.set('NK' + i, k); });
  return { type: TT.INVOKE, fields: new Map([[SF.Account, POOL], [SF.Destination, POOL], [SF.Fee, amt8(50)], [SF.SigningPubKey, Buffer.from([0])]]), params };
}
const mkCid = (n = 1) => Buffer.concat([Buffer.from([0x01, 0x55, 0x12, 0x20]), Buffer.alloc(32, n)]);
const mkSha = (n = 9) => Buffer.alloc(32, n);
const bdig = (sha, cid, ep) => sha512h(Buffer.concat([Buffer.from('SHEVR-BKP1'), POOL, sha, cid, u32(ep)]));
function pTx(sha, cid, ep, signers) {
  const params = new Map([['OP', Buffer.from('P')], ['SHA', sha], ['CID', cid], ['NEP', u32(ep)]]);
  const d = bdig(sha, cid, ep);
  signers.forEach(([ki, k], i) => params.set('S' + i, Buffer.concat([Buffer.from([ki]), edSign(null, d, k.priv)])));
  return { type: TT.INVOKE, fields: new Map([[SF.Account, RELAYER], [SF.Destination, POOL], [SF.Fee, amt8(12)]]), params };
}
const rec = () => L.state.get(kBK());
const cnt = () => L.state.get(kBC())?.readUInt32BE(0) || 0;
const epoch = () => L.state.get(kR('E'))?.readUInt32BE(0);

fresh();
let r = await chain(coldX(NODES.map(n => n.pub)));
ok('setup: cold X -> 5 keys, epoch 1, M 3', r.kind === 'accept' && epoch() === 1 && L.state.get(kR('M'))?.[0] === 3, Rs(r));

const sha = mkSha(9), cid = mkCid(1), sha2 = mkSha(10), cid2 = mkCid(2);
r = await chain(pTx(sha, cid, 0, [[0, NODES[0]], [1, NODES[1]]]));
ok('P with 2 of 5 (below M 3) rejected', r.kind === 'rollback' && /not enough signatures/.test(r.msg||''), Rs(r));

r = await chain(pTx(sha, cid, 0, [[0, NODES[0]], [1, NODES[1]], [2, NODES[2]]]));
ok('P with majority records CID, counter 1, ts = ledger time', r.kind === 'accept' && /BK: CID recorded/.test(r.msg||'') && cnt() === 1 && rec()?.length === 76 && rec().readUInt32BE(0) === 0 && rec().readUInt32BE(4) === L.time && rec().subarray(8, 40).equals(sha) && rec().subarray(40, 76).equals(cid), Rs(r) + ' len=' + rec()?.length);

r = await chain(pTx(sha, cid, 0, [[0, NODES[0]], [1, NODES[1]], [2, NODES[2]]]));
ok('P replay with stale NEP rejected', r.kind === 'rollback' && /NEP must equal the backup counter/.test(r.msg||''), Rs(r));

const cBefore = cnt();
r = await chain(pTx(sha, cid, 1, [[0, NODES[0]], [1, NODES[1]], [2, NODES[2]]]));
ok('same CID+SHA is unchanged and does not bump the counter', r.kind === 'accept' && /BK: unchanged/.test(r.msg||'') && cnt() === cBefore, Rs(r) + ' c=' + cnt());

r = await chain(pTx(sha2, cid2, 1, [[0, NODES[0]], [1, NODES[1]], [3, NODES[3]]]));
ok('new CID+SHA with current NEP recorded, counter 2', r.kind === 'accept' && /CID recorded/.test(r.msg||'') && cnt() === 2 && rec().subarray(8, 40).equals(sha2) && rec().subarray(40, 76).equals(cid2), Rs(r));

r = await chain(pTx(sha, cid, 2, [[0, NODES[0]], [1, NODES[1]], [2, SPARE]]));
ok('signature by a non-roster key rejected', r.kind === 'rollback' && /bad signature/.test(r.msg||''), Rs(r));

r = await chain(pTx(sha, cid, 2, [[0, NODES[0]], [1, NODES[1]], [0, NODES[0]]]));
ok('duplicate key index rejected', r.kind === 'rollback' && /duplicate\/unknown key index/.test(r.msg||''), Rs(r));

r = await chain(pTx(Buffer.alloc(31, 1), cid, 2, [[0, NODES[0]], [1, NODES[1]], [2, NODES[2]]]));
ok('SHA not 32 bytes rejected', r.kind === 'rollback' && /SHA must be 32/.test(r.msg||''), Rs(r));

r = await chain(pTx(sha, Buffer.alloc(35, 1), 2, [[0, NODES[0]], [1, NODES[1]], [2, NODES[2]]]));
ok('CID not 36 bytes rejected', r.kind === 'rollback' && /CID must be 36/.test(r.msg||''), Rs(r));

// bank v0.7.3 must still reject P (control)
fresh();
r = await chain(coldX(NODES.map(n => n.pub)), bank074);
r = await chain(pTx(sha, cid, 0, [[0, NODES[0]], [1, NODES[1]], [2, NODES[2]]]), bank073);
ok('bank v0.7.3 still rolls back OP P (SID/unknown, not passed to roster); need v0.7.4 to pass it', r.kind === 'rollback' && r.by === 'bank' && /SID|unknown OP/.test(r.msg||''), Rs(r));

// bank v0.7.4 pass message
fresh();
r = await chain(coldX(NODES.map(n => n.pub)));
r = await chain(pTx(sha, cid, 0, [[0, NODES[0]], [1, NODES[1]], [2, NODES[2]]]));
ok('bank v0.7.4 accepts P as a roster op (no T/G change)', r.kind === 'accept' && /roster op/.test(r.bank?.msg||'') && /CID recorded/.test(r.ros?.msg||''), Rs(r));

const pass = results.filter(x => x.pass).length;
writeFileSync(here('./unit-results-roster-v7-backup.json'), JSON.stringify({ suite: 'roster v7 backup', at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nroster v7 backup: ${pass}/${results.length} passed`);
process.exitCode = fails ? 1 : 0;
