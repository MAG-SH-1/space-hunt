// t2000: lease table rows are live only while the URIToken exists and is owned by the pool (same rule as the lease hook).
import { writeFileSync } from 'node:fs';
import * as BL from '../src/bootstrap-lease.mjs';
import { ledgerChain } from '../src/lease-ops.mjs';
const results = []; let fails = 0; const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', HOST = 'r4QE6mVGu7Gn9ThUhYvnrmeKtYG9FagEzu';
const lid = c => c.repeat(64), row = (i, c, cc) => ({ HookStateKey: '4C53' + '00'.repeat(29) + i.toString(16).padStart(2, '0'), HookStateData: lid(c) + 'AB'.repeat(20) + Buffer.from(cc).toString('hex') });
const tokens = { [lid('A')]: { Owner: POOL }, [lid('B')]: null, [lid('C')]: { Owner: HOST } };   // live / burned / failed acquire
const rpc = async (m, p) => {
  if (m === 'account_namespace') return { namespace_entries: [row(0, 'A', 'PL'), row(1, 'B', 'DE'), row(2, 'C', 'JP')] };
  if (m === 'ledger_entry' && p.uri_token) { const t = tokens[p.uri_token]; if (!t) { const e = new Error('entryNotFound'); e.rpc = 'entryNotFound'; throw e; } return { node: t }; }
  throw new Error('unexpected ' + m);
};
const all = BL.leaseTable((await rpc('account_namespace')).namespace_entries);
ok('raw table has 3 rows', all.length === 3);
const live = await BL.liveRows(all, POOL, async l => tokens[l] || null);
ok('liveRows keeps only the row whose token is owned by the pool', live.length === 1 && live[0].country === 'PL', JSON.stringify(live.map(r => r.country)));
ok('tokenOf throwing counts as not live', (await BL.liveRows(all, POOL, async () => { throw new Error('x'); })).length === 0);
const ch = ledgerChain(rpc, POOL);
const t = await ch.table(), ta = await ch.tableAll();
ok('ledgerChain.table() = live rows only (burned DE and failed JP dropped)', t.length === 1 && t[0].country === 'PL');
ok('ledgerChain.tableAll() keeps every row', ta.length === 3);
writeFileSync(new URL('./results-live-rows.json', import.meta.url), JSON.stringify({ when: new Date().toISOString(), fails, results }, null, 1));
console.log(fails ? `\n${fails} FAILED` : `\nall ${results.length} passed`); process.exit(fails ? 1 : 0);
