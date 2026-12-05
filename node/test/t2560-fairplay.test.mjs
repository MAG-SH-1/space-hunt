// t2560 bug4: Fair Play bank = game bank only; recent payouts survive a failed later account_tx page. Fixture = real mainnet account_tx page (read-only, 05.12 ~02:20 Kyiv).
import { readFileSync } from 'node:fs';
const src = process.argv[2] || '../full';
const { createFairPlay } = await import(src + '/src/ledger-feeds.mjs');
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', page1 = JSON.parse(readFileSync(new URL('./fixture-rshunt-account_tx-20261205.json', import.meta.url))).result;
let ok = true; const t = (n, c, v) => { ok &&= !!c; console.log(c ? 'ok  ' : 'FAIL', n, v === undefined ? '' : JSON.stringify(v)); };
const rpc = async (m, p) => { if (m === 'account_info') return { account_data: { Balance: '1100480000' }, ledger_index: 1 }; if (!p.marker) return page1; const e = new Error('timeout'); throw e; };
const fp = createFairPlay({ rpc, pool: POOL, gameBank: () => ({ xah: 45.33 }) });
const j = await fp();
t('bank = game bank 45.33 (not 1100.48)', j.bank.balanceXah === 45.33, j.bank.balanceXah);
t('raw account kept apart', j.bank.accountXah === 1100.48, j.bank.accountXah);
t('recent payouts listed after page-2 error', j.recentPayouts.length >= 1, j.recentPayouts.length);
t('captain 10 XAH payout of hunt #108 in table', j.recentPayouts.some(r => r.address === 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' && r.xah === 10));
const fp2 = createFairPlay({ rpc, pool: POOL }); const j2 = await fp2();
t('no game-bank view -> dash, never the full account', j2.bank.balanceXah === null, j2.bank.balanceXah);
console.log(ok ? 'FAIRPLAY PASS' : 'FAIRPLAY FAIL'); process.exit(ok ? 0 : 1);
