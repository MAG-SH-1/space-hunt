// t2015u: relayer mainnet policy — only own extend (E) and own top-up (F) to the pool, fee <= cap; everything else refused. No network.
import { Relayer, mainnetKind } from '../src/relayer.mjs';
import { extendInvoke, acquireInvoke } from '../src/bootstrap-lease.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { encode, hexOf } from '../src/xahau.mjs';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const res = []; let fails = 0; const ok = (n, c, x = '') => { res.push(n); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', pol = { url: 'https://xahau.network', pool: POOL, maxFeeDrops: 250000 };
const key = loadOrCreateNodeKey(join(mkdtempSync(join(tmpdir(), 'mp-')), 'k'));
const sigs = [0, 1, 2].map(i => ({ index: i, sigHex: 'AB'.repeat(64) }));
const base = t => ({ ...t, NetworkID: 21337, Fee: '190000', Sequence: 1, LastLedgerSequence: 27400000, SigningPubKey: key.pubHex });
const E = base(extendInvoke({ pool: POOL, relayer: 'rX', lid: 'AA'.repeat(32), mom: 1, lxp: 812345678, sigs }));
ok('extend Invoke -> E', mainnetKind(E, pol) === 'E');
const F = base({ TransactionType: 'Invoke', Destination: POOL, HookParameters: [{ HookParameter: { HookParameterName: hexOf('FSL'), HookParameterValue: '02' } }] });
ok('own top-up Invoke -> F', mainnetKind(F, pol) === 'F');
ok('fee above 0.25 XAH refused', mainnetKind({ ...E, Fee: '250001' }, pol) === null && mainnetKind({ ...F, Fee: '250001' }, pol) === null);
ok('fee exactly 0.25 XAH allowed', mainnetKind({ ...E, Fee: '250000' }, pol) === 'E');
ok('other destination refused', mainnetKind({ ...E, Destination: 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS' }, pol) === null);
ok('Payment refused', mainnetKind({ ...F, TransactionType: 'Payment', Amount: '1000000' }, pol) === null);
ok('testnet NetworkID refused by mainnet policy', mainnetKind({ ...E, NetworkID: 21338 }, pol) === null);
ok('MOM 2 refused', mainnetKind(base(extendInvoke({ pool: POOL, relayer: 'rX', lid: 'AA'.repeat(32), mom: 2, lxp: 812345678, sigs })), pol) === null);
let A; try { A = base(acquireInvoke({ pool: POOL, relayer: 'rX', host20: Buffer.alloc(20, 7), ltk: 'BB'.repeat(32), lxp: 812345678, memo: 'aa', sigs })); } catch (e) { A = { ...E, HookParameters: [{ HookParameter: { HookParameterName: hexOf('LOP'), HookParameterValue: '41' } }, ...E.HookParameters.slice(1)] }; }
ok('acquire (new lease, LOP A) refused', mainnetKind(A, pol) === null);
ok('roster rotation (OP N) refused', mainnetKind(base({ TransactionType: 'Invoke', Destination: POOL, HookParameters: [{ HookParameter: { HookParameterName: hexOf('OP'), HookParameterValue: '4E' } }] }), pol) === null);
ok('FSL plus extra param refused', mainnetKind({ ...F, HookParameters: [...F.HookParameters, { HookParameter: { HookParameterName: hexOf('OP'), HookParameterValue: '52' } }] }, pol) === null);
ok('FSL slot 7 refused', mainnetKind({ ...F, HookParameters: [{ HookParameter: { HookParameterName: hexOf('FSL'), HookParameterValue: '07' } }] }, pol) === null);
ok('extend with extra param refused', mainnetKind({ ...E, HookParameters: [...E.HookParameters, { HookParameter: { HookParameterName: hexOf('LTK'), HookParameterValue: '00' } }] }, pol) === null);
ok('unknown endpoint refused', mainnetKind(E, { ...pol, url: 'https://evil.example' }) === null);
// Relayer.submit: refused kinds never reach fetch
let called = 0; const of = globalThis.fetch; globalThis.fetch = async () => { called++; return { json: async () => ({ result: { engine_result: 'tesSUCCESS' } }) }; };
const rl = new Relayer({ key, rpc: async () => ({}), mainnet: pol });
const sign = t => rl.sign({ ...t, Account: rl.address });
const A2 = { ...E, HookParameters: [{ HookParameter: { HookParameterName: hexOf('LOP'), HookParameterValue: '41' } }, ...E.HookParameters.slice(1)] };
let r = await rl.submit(sign({ ...A2, Account: rl.address })); ok('Relayer.submit: acquire refused, no network call', !r.submitted && called === 0, r.refused);
r = await rl.submit(sign({ ...E, Account: rl.address })); ok('Relayer.submit: extend sent to https://xahau.network, ok flag', r.submitted && r.ok && r.kind === 'E' && called === 1);
const rl0 = new Relayer({ key, rpc: async () => ({}) }); r = await rl0.submit(rl0.sign({ ...E, Account: rl0.address })); ok('Relayer without mainnet policy: still refuses', !r.submitted && called === 1);
// t2430: OP U (sweep-only) must be allowed, same single-parameter shape as V
const Vtx = base({ TransactionType: 'Invoke', Destination: POOL, HookParameters: [{ HookParameter: { HookParameterName: hexOf('OP'), HookParameterValue: hexOf('V') } }] });
const Utx = base({ TransactionType: 'Invoke', Destination: POOL, HookParameters: [{ HookParameter: { HookParameterName: hexOf('OP'), HookParameterValue: hexOf('U') } }] });
ok('daily claim OP V -> V', mainnetKind(Vtx, pol) === 'V');
ok('t2430: follow-up OP U -> U (t2410/t2420 returned null and relayer refused submit)', mainnetKind(Utx, pol) === 'U');
ok('OP U with extra param refused', mainnetKind({ ...Utx, HookParameters: [...Utx.HookParameters, { HookParameter: { HookParameterName: hexOf('X'), HookParameterValue: '00' } }] }, pol) === null);
ok('OP U to other destination refused', mainnetKind({ ...Utx, Destination: 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS' }, pol) === null);
globalThis.fetch = async () => { called++; return { json: async () => ({ result: { engine_result: 'tesSUCCESS' } }) }; };
called = 0;
r = await rl.submit(sign({ ...Utx, Account: rl.address })); ok('Relayer.submit: OP U sent to https://xahau.network', r.submitted && r.ok && r.kind === 'U' && called === 1, r.refused);
globalThis.fetch = of;
console.log(`\nmainnet policy: ${res.length - fails}/${res.length} passed`); process.exit(fails ? 1 : 0);
