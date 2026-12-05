import { RvnInflow } from '../src/rvn-inflow.mjs';
let calls = 0, alone = true;
const r = new RvnInflow({ relayer: { address: 'rX' }, rpc: async () => { calls++; return { transactions: [], lines: [] }; }, selfId: 1, coordOrder: [1], guard: () => !alone });
await r.tick(); console.log(calls === 0 ? 'OK   alone: tick does nothing (no ledger reads, no V)' : 'FAIL alone: tick ran');
alone = false; await r.tick(); console.log(calls > 0 ? 'OK   not alone: tick runs' : 'FAIL not alone: tick skipped');
