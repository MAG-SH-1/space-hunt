// t2219: hookParams/hostCheck merge Hook Definition; account params win; HostPicker auto-resets; doom zeros backoff; budget not noted until submit.
import { ledgerChain, LeaseOps, OPS_DEFAULTS } from '../src/lease-ops.mjs';
import { HostPicker } from '../picker/host-picker.mjs';
import { AcqBudget } from '../src/autonomy-policy.mjs';
import { writeFileSync } from 'node:fs';

const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };

const hexName = n => Buffer.from(n).toString('hex').toUpperCase();
const P = (n, v) => ({ HookParameter: { HookParameterName: hexName(n), HookParameterValue: v } });
const DEF_HASH = 'DA9DB4000CB0D6D4A2B42679F64CA1611E4E9A81E2B0CA1904FC5C94B0E332A0';
const defParams = [
  P('PPC', '0000000000002AF8'), // 11000 micro = 0.011
  P('DCP', '00000000002DC6C0'), // 3 EVR
  P('MXM', '18'),              // 24
  P('AHD', '00015180'),        // 86400
];

function mockRpc({ accountParams = [], def = defParams } = {}) {
  return async (method, params) => {
    if (method === 'ledger' ) return { ledger: { close_time: 849280000 } };
    if (method === 'ledger_entry' && params.hook) {
      return { node: { Hooks: [{ Hook: {} }, { Hook: { HookHash: DEF_HASH, HookParameters: accountParams } }] } };
    }
    if (method === 'ledger_entry' && params.hook_definition) {
      if (params.hook_definition !== DEF_HASH) throw Object.assign(new Error('no def'), { rpc: 'entryNotFound' });
      return { node: { HookParameters: def, HookHash: DEF_HASH } };
    }
    throw new Error('unexpected rpc ' + method + ' ' + JSON.stringify(params));
  };
}

{
  const ch = ledgerChain(mockRpc(), 'rshuntDAo3451etRiKw18juAknirjTtsnL');
  const hp = await ch.hookParams();
  ok('hookParams reads Hook Definition: PPC 0.011 AHD 86400 MXM 24 DCP 3', hp.PPC === 0.011 && hp.AHD === 86400 && hp.MXM === 24 && hp.DCP === 3 && hp.MSZ === 3600, JSON.stringify(hp));
}
{
  const ch = ledgerChain(mockRpc({ accountParams: [P('PPC', '0000000000000A8C')] }), 'rshuntDAo3451etRiKw18juAknirjTtsnL'); // 2700
  const hp = await ch.hookParams();
  ok('account HookParameters override definition (PPC 0.0027 wins)', hp.PPC === 0.0027 && hp.AHD === 86400, JSON.stringify(hp));
}

{
  const P2 = new HostPicker({ maxStreak: 3 });
  const now = 1_800_000_000;
  const H = (a, c) => ({ address: a, countryCode: c, uriTokenId: 'X', active: true, maxInstances: 3, activeInstances: 1, lastHeartbeatIndex: now - 600, version: '1.0.0', hostReputation: 240, leaseAmount: '0.0001' });
  const hosts = [H('rA', 'FR'), H('rB', 'DE'), H('rC', 'US'), H('rD', 'NL'), H('rE', 'JP')];
  P2.record({ address: 'rA' }, { ok: false, reason: 'x' });
  P2.record({ address: 'rB' }, { ok: false, reason: 'x' });
  const last = P2.record({ address: 'rC' }, { ok: false, reason: 'x' });
  ok('third fail sets stopped on record()', last.stopped && P2.stopped);
  const r = P2.pick(hosts, { want: 5, nowS: now, nowMs: Date.now() });
  ok('next pick auto-resets and returns hosts (cooldown skipped)', !P2.stopped && !r.stopped && r.picks.length >= 1 && !r.picks.some(h => ['rA','rB','rC'].includes(h.address)));
}

{
  const ops = new LeaseOps({
    id: 1, key: { priv: null, pubHex: '00' }, net: { handler: null, join() {} }, peers: [],
    chain: { now: async () => 1, table: async () => [] }, pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL',
    policy: { ...OPS_DEFAULTS, doomChecks: 3, doomMs: 0, mrp: 200, repHoldMs: 0, repExitReads: 1, repCheckGapMs: 0 }, log: () => {},
  });
  ops.acqBackoff = Date.now() + 15 * 60_000;
  ok('noteRep first 2 lows do not doom', ops.noteRep('LID1', true) === false && ops.noteRep('LID1', true) === false && ops.acqBackoff > Date.now());
  const doomed = ops.noteRep('LID1', true);
  ok('third low marks DOOMED and zeros acqBackoff', doomed === true && ops.acqBackoff === 0);
  ok('later noteRep stays doomed but does not re-arm (backoff stays 0 here)', ops.noteRep('LID1', true) === true && ops.acqBackoff === 0);
}

{
  const b = new AcqBudget({ maxAcquirePerDay: 2, maxReplacePerDay: 6 });
  ok('budget starts empty', b.allowed('repl') && b.allowed('grow'));
}

{
  const ops = new LeaseOps({
    id: 1, key: { priv: null, pubHex: '00' }, net: { handler: null, join() {} }, peers: [],
    chain: { now: async () => 1, table: async () => [{ lid: 'A' }, { lid: 'B' }, { lid: 'C' }] }, pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL',
    policy: { ...OPS_DEFAULTS, target: 5, standby: 2, acquireBackoffMs: 15 * 60_000 }, log: () => {},
  });
  ops.lastTable = [{}, {}, {}];
  ok('acqBackoffMs is 60 s (t2228, was 3 min) when live < maxLeases (3 < 7)', ops.acqBackoffMs() === 60_000);
  ops.lastTable = [{}, {}, {}, {}, {}, {}, {}];
  ok('acqBackoffMs is 15 min when at maxLeases', ops.acqBackoffMs() === 15 * 60_000);
}

const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-hook-params-t2219.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nhook-params-t2219: ${pass}/${results.length} passed`);
process.exitCode = fails ? 1 : 0;
