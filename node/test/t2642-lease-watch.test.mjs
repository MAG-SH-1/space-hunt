// t2642: lease-watch verdicts (pure) + LeaseWatch with a stub chain/ops. Read-only module: never signs or submits.
import assert from 'node:assert/strict';
import { leaseVerdict, LeaseWatch } from '../src/lease-watch.mjs';
let ok = 0; const t = async (n, f) => { await f(); ok++; console.log('ok', n); };
const H = 3600, now = 800000000;
await t('fresh lease: no alert', () => { const v = leaseVerdict({ rows: [{ row: 1, lid: 'AA'.repeat(32), hz: now + 20 * H }], now }); assert.deepEqual(v.alerts, []); assert.equal(v.minLeftH, 20); });
await t('inside renew slot but within grace: no alert', () => { const v = leaseVerdict({ rows: [{ row: 1, lid: 'AA'.repeat(32), hz: now + 12 * H - 60 }], now }); assert.deepEqual(v.alerts, []); });
await t('missed slot (11 h left): EXTEND_OVERDUE', () => { const v = leaseVerdict({ rows: [{ row: 1, lid: 'AB'.repeat(32), hz: now + 11 * H }], now }); assert.deepEqual(v.alerts, ['EXTEND_OVERDUE:ABABABAB']); assert.equal(v.leases[0].overdue, true); });
await t('< 6 h left: LEASE_LOW + overdue', () => { const v = leaseVerdict({ rows: [{ row: 2, lid: 'CD'.repeat(32), hz: now + 5 * H }], now }); assert.deepEqual(v.alerts.sort(), ['EXTEND_OVERDUE:CDCDCDCD', 'LEASE_LOW:CDCDCDCD']); });
await t('unknown prepaid: no alert, no crash', () => { const v = leaseVerdict({ rows: [{ row: 3, lid: 'EE'.repeat(32), hz: 0 }], now }); assert.deepEqual(v.alerts, []); assert.equal(v.minLeftH, null); });
const logs = [];
const chain = { now: async () => now, table: async () => [{ row: 0, lid: '11'.repeat(32) }, { row: 1, lid: '22'.repeat(32) }],
  prepaid: async lid => lid.startsWith('11') ? now + 20 * H : now + 4 * H };
const ops = { coordId: async () => 18, walletDrops: async () => 2_000_000 };
const lw = new LeaseWatch({ chain, ops, policy: { renewAtS: 43200, aheadS: 3600, coordMinDrops: 3_000_000 }, log: (...a) => logs.push(a.join(' ')) });
const s1 = await lw.update();
await t('watch: alerts + coordinator funding', () => { assert.deepEqual(s1.alerts.sort(), ['EXTEND_OVERDUE:22222222', 'LEASE_LOW:22222222', 'NO_FUNDED_COORD:18']); assert.equal(s1.coordinator, 18); assert.equal(s1.coordXah, 2); });
await t('watch: each alert logged once', () => { const n = logs.length; return lw.update().then(() => assert.equal(logs.length, n)); });
await lw.update(); assert.equal(logs.filter(l => l.startsWith('LEASE ALERT')).length, 3);
chain.prepaid = async () => now + 20 * H; ops.walletDrops = async () => 5_000_000; const s3 = await lw.update();
await t('watch: cleared', () => { assert.deepEqual(s3.alerts, []); assert.equal(logs.filter(l => l.startsWith('lease alert cleared')).length, 3); });
chain.table = async () => { throw new Error('rpc down'); }; const s4 = await lw.update();
await t('watch: rpc error kept, last view kept', () => { assert.match(s4.error, /rpc down/); assert.equal(s4.coordinator, 18); });
await t('module never submits', async () => { const src = (await import('node:fs')).readFileSync(new URL('../src/lease-watch.mjs', import.meta.url), 'utf8'); assert.ok(!/submit|\bsign\(|relayer|Invoke/.test(src.replace(/\/\/.*$/gm, ''))); });
console.log(`t2642-lease-watch: ${ok} ok`);
