// t2094u: a NON-coordinator node without cluster keys must ask the mesh for them every tick; a node with keys must not ask
import { LeaseOps } from '../src/lease-ops.mjs';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const mk = (has) => { let asked = 0; const secrets = { has: () => has, ask: () => { asked++; }, onMsg: async () => {} };
  const net = { join() {}, broadcast() {}, send() {}, links: () => [], connected: () => [4] };
  const o = new LeaseOps({ id: 5, peers: [{ id: 4, pub: 'ED' + '1'.repeat(64) }, { id: 5, pub: 'ED' + '2'.repeat(64) }], net, secrets,
    pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL', chain: { roster: async () => ({ M: 3, keys: [] }), now: async () => 0 } });
  o.isCoord = async () => false; return { o, n: () => asked }; };
const a = mk(false); const r = await a.o.tick(); ok(Array.isArray(r) && r.length === 0, 'non-coord tick returns []'); ok(a.n() === 1, 'non-coord without keys asks once per tick');
await a.o.tick(); ok(a.n() === 2, 'asks again next tick');
const b = mk(true); await b.o.tick(); ok(b.n() === 0, 'node with keys does not ask');
console.log(fail ? `secrets-ask: ${fail} FAILED` : `secrets-ask: ${pass}/${pass} passed`); process.exit(fail ? 1 : 0);
