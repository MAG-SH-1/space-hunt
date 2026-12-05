import { createRavenStats, summarizeRavenTxs } from '../src/raven-stats.mjs';
import { handlePublicApi } from '../src/public-api.mjs';
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'ok ' : 'FAIL ') + n); };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', ME = 'rGCGNVtestAccountXXXXXXXXXXXXXXX';
const pay = (h, from, to, drops, tag, date, extra = {}) => ({ validated: true, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: drops },
  tx: { hash: h, TransactionType: 'Payment', Account: from, Destination: to, Amount: drops, DestinationTag: tag, date, ledger_index: 1, ...extra } });
const rows = [
  pay('A', ME, POOL, '10000000', ((1 << 29) >>> 0) + 27, 849000000),            // ticket S27
  pay('B', POOL, ME, '35000000', ((4 << 29) >>> 0) + 27, 849000100),            // payout 35 XAH (bank hook TAG_PAYOUT)
  pay('C', ME, POOL, '1', ((5 << 29) >>> 0) + 7, 849000050),                     // login drop: ignored
  pay('D', POOL, ME, '10000000', ((3 << 29) >>> 0) + 26, 848000000),            // refund S26
  { ...pay('E', ME, POOL, '10000000', ((1 << 29) >>> 0) + 28, 849000200), meta: { TransactionResult: 'tecHOOK_REJECTED' } }, // failed: ignored
  pay('A', ME, POOL, '10000000', ((1 << 29) >>> 0) + 27, 849000000),            // duplicate hash: ignored
];
const s = summarizeRavenTxs(rows, { address: ME, pool: POOL });
t('tickets 1 / 10 XAH', s.tickets.count === 1 && s.tickets.xah === 10);
t('payouts 1 / 35 XAH', s.payouts.count === 1 && s.payouts.xah === 35);
t('refunds 1 / 10 XAH', s.refunds.count === 1 && s.refunds.xah === 10);
t('login/failed/dup ignored, net +35', s.netXah === 35 && s.spentXah === 10 && s.sessions === 1);
// RPC mock: 2 pages via marker
let calls = 0;
const rpc = async (m, p) => { calls++; if (p.account !== ME) { const e = new Error('Account not found.'); e.rpc = 'actNotFound'; throw e; }
  return p.marker ? { transactions: rows.slice(3) } : { transactions: rows.slice(0, 3), marker: 'm1' }; };
const rs = createRavenStats({ rpc, pool: POOL });
const v = await rs(ME);
t('shape like DO (ok, network, networkId, pool, complete, scanned, source)', v.ok && v.network === 'mainnet' && v.networkId === 21337 && v.pool === POOL && v.complete && v.scanned === 6 && v.source === 'chain:account_tx');
t('main.js fields present', ['spentXah', 'netXah', 'lootWithdrawnCoins', 'sessions'].every(k => k in v) && v.tickets.xah === 10 && v.next.count === 0);
const c0 = calls; await rs(ME); t('cached (no new RPC)', calls === c0);
t('bad address -> bad-address', (await rs('xyz')).error === 'bad-address');
t('unknown account -> ok, notFound, zeros', await rs('rUnknownAccountXXXXXXXXXXXXXXXXX').then(x => x.ok && x.notFound && x.tickets.count === 0));
const rsErr = createRavenStats({ rpc: async () => { const e = new Error('secret node detail'); throw e; }, pool: POOL });
const ve = await rsErr(ME); t('rpc error -> ledger-unavailable, no raw message', !ve.ok && ve.error === 'ledger-unavailable' && !JSON.stringify(ve).includes('secret'));
const rsBusy = createRavenStats({ rpc: async () => { const e = new Error('slow down'); e.rpc = 'slowDown'; throw e; }, pool: POOL });
t('rpc slowDown -> ledger-busy', (await rsBusy(ME)).error === 'ledger-busy');
// HTTP: handlePublicApi with ravenStats
const res = () => { const r = { code: 0, body: '' }; r.writeHead = c => { r.code = c; }; r.end = b => { r.body = b; r.done && r.done(); }; return r; };
const r1 = res(); const done = new Promise(z => r1.done = z);
t('handled', handlePublicApi({ url: '/api/raven-stats?address=' + ME, method: 'GET' }, r1, { ravenStats: rs }) === true);
await done; const j = JSON.parse(r1.body); t('HTTP 200 + ok json', r1.code === 200 && j.ok && j.payouts.xah === 35);
const r2 = res(); const d2 = new Promise(z => r2.done = z); handlePublicApi({ url: '/api/raven-stats?address=bad', method: 'GET' }, r2, { ravenStats: rs }); await d2;
t('HTTP 400 bad-address', r2.code === 400);
const r3 = res(); handlePublicApi({ url: '/api/raven-stats?address=' + ME, method: 'GET' }, r3, {});
t('without ravenStats -> old 501 (safe default)', r3.code === 501);
console.log(`${ok}/${ok + bad}`); process.exit(bad ? 1 : 0);
