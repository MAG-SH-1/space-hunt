// t2430: reproduce the 3.12 U miss — follow-up builds OP U, but the relayer mainnet
// policy only allowed OP V (hex 56). No network. The unpatched predicate is inlined
// so this test fails if someone reverts the allowlist.
import { Relayer, mainnetKind } from '../src/relayer.mjs';
import { buildRvnInvoke, POOL_DEFAULT } from '../src/rvn-inflow.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { hexOf } from '../src/xahau.mjs';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';

const res = []; let fails = 0;
const ok = (n, c, x = '') => { res.push(n); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };

const POOL = POOL_DEFAULT;
const pol = { url: 'https://xahau.network', pool: POOL, maxFeeDrops: 250000 };
const key = loadOrCreateNodeKey(join(mkdtempSync(join(tmpdir(), 'uallow-')), 'k'));
const base = t => ({ ...t, NetworkID: 21337, Fee: '190000', Sequence: 1, LastLedgerSequence: 27622000, SigningPubKey: key.pubHex });

function t2410Kind(tx, policy) {
  // Exact t2410/t2420 predicate: only OP V (56). Inlined so the bug stays visible if U is dropped again.
  if (!policy || tx.TransactionType !== 'Invoke' || tx.Destination !== policy.pool) return null;
  if (Number(tx.NetworkID) !== 21337 || tx.Amount !== undefined || tx.Memos !== undefined) return null;
  const ps = (tx.HookParameters || []).map(q => [
    Buffer.from(q.HookParameter.HookParameterName, 'hex').toString('latin1'),
    q.HookParameter.HookParameterValue || '',
  ]);
  const names = ps.map(x => x[0]), get = n => (ps.find(x => x[0] === n) || [])[1];
  if (names.length === 1 && names[0] === 'OP' && get('OP') === '56') return 'V';
  return null;
}

const invV = base(buildRvnInvoke({ relayer: 'rX', pool: POOL, op: 'V' }));
const invU = base(buildRvnInvoke({ relayer: 'rX', pool: POOL, op: 'U' }));
ok('buildRvnInvoke U is a single OP=U parameter', invU.HookParameters.length === 1
  && Buffer.from(invU.HookParameters[0].HookParameter.HookParameterName, 'hex').toString() === 'OP'
  && Buffer.from(invU.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'U');
ok('t2410/t2420 policy: V allowed, U refused (the 3.12 bug)', t2410Kind(invV, pol) === 'V' && t2410Kind(invU, pol) === null);
ok('t2430 policy: V still allowed', mainnetKind(invV, pol) === 'V');
ok('t2430 policy: U allowed (fix)', mainnetKind(invU, pol) === 'U');
ok('U with a second parameter still refused', mainnetKind({
  ...invU,
  HookParameters: [...invU.HookParameters, { HookParameter: { HookParameterName: hexOf('X'), HookParameterValue: '00' } }],
}, pol) === null);

let called = 0;
const of = globalThis.fetch;
globalThis.fetch = async () => { called++; return { json: async () => ({ result: { engine_result: 'tesSUCCESS' } }) }; };
const rl = new Relayer({ key, rpc: async () => ({}), mainnet: pol });
const sign = t => rl.sign({ ...t, Account: rl.address });

let r = await rl.submit(sign({ ...invU, Account: rl.address }));
ok('Relayer.submit sends OP U (t2410 would refuse with no fetch)', r.submitted && r.ok && r.kind === 'U' && called === 1, r.refused || '');

// follow-up does not depend on the node's own lastDailyAt: chain-seen V is enough.
ok('follow-up is OP U, not a second V', Buffer.from(invU.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'U'
  && Buffer.from(invV.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'V');

globalThis.fetch = of;
console.log(`\nrvn-u-allow: ${res.length - fails}/${res.length} passed`);
process.exit(fails ? 1 : 0);
