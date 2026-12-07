// t2570r: EVR spend scan on a rate-limited RPC: failover list, backoff (retry in ~N ms), checkpointed incremental scan, cache across restart, every-node totals, /health fields, fail-open.
// Offline: fake RPC endpoints and a fake clock/sleep. Nothing touches a network.
import { writeFileSync, mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EvrCaps, RpcFailover, failoverFromUrls, isRateLimit, retryAfterMs, spendRows, EVR_ISSUER } from '../src/evr-caps.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', RE = 946684800, DAYMS = 86400_000, T0 = Date.UTC(2026, 11, 5, 0, 0, 0);
const etx = ({ evr, at, ledger, hash }) => { const b = v => ({ currency: 'EVR', issuer: 'rrrrrrrrrrrrrrrrrrrrBZbvji', value: String(v) });
  return { tx: { Account: POOL, TransactionType: 'URITokenBuy', date: Math.floor(at / 1000) - RE, hash: hash || ('T' + ledger + '_' + evr), ledger_index: ledger },
    meta: { TransactionResult: 'tesSUCCESS', AffectedNodes: [{ ModifiedNode: { LedgerEntryType: 'RippleState', PreviousFields: { Balance: b(200) }, FinalFields: { Balance: b(200 - evr), LowLimit: { issuer: POOL }, HighLimit: { issuer: EVR_ISSUER } } } }] } }; };
const clock = () => { const c = { t: T0, now: () => c.t, sleep: async ms => { c.slept = (c.slept || 0) + ms; c.t += ms; } }; return c; };
const QUOTA = ms => new Error('rate limit: units quota (50000 per 10s) exhausted, retry in ~' + ms + 'ms');
// fake server: ledger / account_lines / account_tx with paging by marker; `rule(method, n, params)` may throw per call
function server({ txs = [], cur = 1000, bal = 261.8, pageSize = 2, rule = null, name = 's' } = {}) {
  const st = { calls: [], n: 0, txs, cur, bal, name };
  st.call = async (m, p) => { st.n++; st.calls.push([m, p]); if (rule) rule(m, st.n, p, st);
    if (m === 'account_lines') return { lines: [{ account: EVR_ISSUER, currency: 'EVR', balance: String(st.bal) }] };
    if (m === 'ledger') return { ledger: { ledger_index: st.cur } };
    if (m === 'account_tx') { const all = st.txs.filter(e => e.tx.ledger_index >= p.ledger_index_min && e.tx.ledger_index <= p.ledger_index_max).sort((a, b) => a.tx.ledger_index - b.tx.ledger_index);
      const off = p.marker || 0, page = all.slice(off, off + Math.min(p.limit, pageSize)); return { transactions: page, ...(off + page.length < all.length ? { marker: off + page.length } : {}) }; }
    throw new Error('unexpected ' + m); };
  return st;
}
const mkTxs = (n, evr = 0.1, at = T0 - 3600_000) => Array.from({ length: n }, (_, i) => etx({ evr, at: at - i * 60_000, ledger: 100 + i * 3 }));

// ---- 1 error helpers ----
ok('isRateLimit: units quota / 429 / slowDown', isRateLimit(QUOTA(100)) && isRateLimit(new Error('HTTP 429')) && isRateLimit(Object.assign(new Error('x'), { rpc: 'slowDown' })) && !isRateLimit(new Error('fetch failed')));
ok('retryAfterMs parses "retry in ~5158ms"', retryAfterMs(QUOTA(5158)) === 5158 && retryAfterMs(new Error('x')) === null);

// ---- 2 failover: rate-limited primary -> secondary answers at once, primary cools for its own retry time, then is used again ----
{ const c = clock(); let limitedUntil = T0 + 5000;
  const a = server({ name: 'a', rule: () => { if (c.t < limitedUntil) throw QUOTA(limitedUntil - c.t); } }), b = server({ name: 'b' });
  const fo = new RpcFailover({ endpoints: [{ name: 'a', call: a.call }, { name: 'b', call: b.call }], now: c.now, sleep: c.sleep });
  const r = await fo.call('ledger', {}); ok('primary limited -> secondary answers in the same call, no sleep', r.ledger.ledger_index === 1000 && a.n === 1 && b.n === 1 && !c.slept, JSON.stringify(fo.stats().endpoints.map(e => [e.name, e.calls, e.limited])));
  await fo.call('ledger', {}); ok('primary is skipped while cooling (not hammered)', a.n === 1 && b.n === 2);
  c.t += 6000; await fo.call('ledger', {}); ok('after its retry time the primary is used again', a.n === 2 && fo.stats().active === 'a' && fo.stats().failovers === 2); }

// ---- 3 failover: both limited -> waits the shorter retry time (backoff), then succeeds; never exceeds the budget ----
{ const c = clock(); const mk = (name, until) => server({ name, rule: () => { if (c.t < until) throw QUOTA(until - c.t); } });
  const a = mk('a', T0 + 3000), b = mk('b', T0 + 1500);
  const fo = new RpcFailover({ endpoints: [{ name: 'a', call: a.call }, { name: 'b', call: b.call }], now: c.now, sleep: c.sleep });
  const r = await fo.call('ledger', {}); ok('both limited -> one backoff sleep (~1.6 s, the earlier retry-in), then answered by b', r.ledger && c.slept >= 1500 && c.slept < 2500 && b.n === 2, 'slept ' + c.slept);
  const c2 = clock(); const x = server({ rule: () => { throw QUOTA(30000); } }); const fo2 = new RpcFailover({ endpoints: [{ name: 'x', call: x.call }], now: c2.now, sleep: c2.sleep, budgetMs: 10_000 });
  let err = null; try { await fo2.call('ledger', {}); } catch (e) { err = e; } ok('permanently limited -> throws the rate-limit error, total wait within budget (no endless loop)', err && isRateLimit(err) && (c2.slept || 0) <= 10_000 && x.n <= 8, 'slept ' + (c2.slept || 0) + ' calls ' + x.n); }

// ---- 4 failover: network error -> short cool-down + other endpoint; NO_RETRY (actNotFound) is thrown at once ----
{ const c = clock(); const a = server({ rule: () => { throw new Error('fetch failed'); } }), b = server({});
  const fo = new RpcFailover({ endpoints: [{ name: 'a', call: a.call }, { name: 'b', call: b.call }], now: c.now, sleep: c.sleep });
  await fo.call('ledger', {}); ok('transport error -> next endpoint, error counted (not rate-limit)', b.n === 1 && fo.stats().endpoints[0].errors === 1 && fo.stats().endpoints[0].limited === 0);
  const nf = server({ rule: () => { throw Object.assign(new Error('Account not found.'), { rpc: 'actNotFound' }); } }); const fo2 = new RpcFailover({ endpoints: [{ name: 'a', call: nf.call }, { name: 'b', call: b.call }], now: c.now, sleep: c.sleep });
  let e2 = null; try { await fo2.call('account_lines', {}); } catch (e) { e2 = e; } ok('actNotFound is not retried on another endpoint', e2 && e2.rpc === 'actNotFound' && nf.n === 1); }
ok('failoverFromUrls de-duplicates and names by host', failoverFromUrls(['https://xahau.network', 'https://xahau.network', 'https://xahau.org', ''], u => async () => ({ u })).stats().endpoints.map(e => e.name).join() === 'xahau.network,xahau.org');

// ---- 5 the production bug: quota hit in the MIDDLE of a backfill keeps every page already read, the next cycle resumes ----
{ const txs = mkTxs(12, 0.1); const c = clock(); const dir = mkdtempSync(join(tmpdir(), 'evr-')), file = join(dir, 'spend.json');
  const s = server({ txs, pageSize: 2, rule: (m, n) => { if (m === 'account_tx' && s.n >= 6 && s.n < 9) throw QUOTA(4000); } });   // 3rd page onwards limited for a while (raw rpc, no failover)
  const logs = []; const caps = new EvrCaps({ rpc: s.call, pool: POOL, isCoord: async () => true, file, now: c.now, sleep: c.sleep, pageGapMs: 0, log: (...a) => logs.push(a.join(' ')) });
  const st = await caps.update();
  ok('mid-scan quota error: error surfaced in /health, rows read so far are KEPT (not thrown away)', /spend: rate limit/.test(st.error) && /kept \d+ page/.test(st.error) && st.spendRows30d >= 4 && st.spendComplete === false, st.error);
  ok('partial totals shown as lower bound (not null) with spendComplete:false', st.spend24h > 0 && st.spend24h <= 1.2 + 1e-9 && st.spendComplete === false);
  ok('fail-open: spend error + balance fine -> acquire/extend still allowed, no alarm from partial data', st.acquireOk && st.extendOk && caps.leaseGuard('A').ok && caps.leaseGuard('E').ok);
  ok('cursor persisted to file after the failed run', existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).lastLedger > 0 && JSON.parse(readFileSync(file, 'utf8')).complete === false);
  ok('retry sooner while behind (60 s, not 10 min)', caps.nextDelay() === 60_000, String(caps.nextDelay()));
  c.t += 60_000; const callsBefore = s.calls.filter(([m]) => m === 'account_tx').length; const st2 = await caps.update();
  const mins = s.calls.filter(([m]) => m === 'account_tx').slice(callsBefore).map(([, p]) => p.ledger_index_min);
  ok('next cycle resumes at the cursor (not from 30 days ago) and completes; totals = all 12 rows', st2.error === null && st2.spendComplete === true && st2.spendRows30d === 12 && Math.abs(st2.spend24h - 1.2) < 1e-9 && mins[0] > 100 - 1, 'first min ' + mins[0] + ' ' + JSON.stringify(st2.spend24h));
  ok('no duplicate rows from the repeated ledger (de-dup by hash)', caps.rows.length === 12 && new Set(caps.rows.map(r => r.hash)).size === 12);
  ok('back to the normal 10 min cadence once complete', caps.nextDelay() === 600_000);
  // restart: the file is the cache -> totals visible at once, the first cycle fetches only the new tail
  const s2 = server({ txs: txs.concat([etx({ evr: 0.5, at: T0 - 1000, ledger: 1005, hash: 'NEW' })]), cur: 1010, pageSize: 2 }); const caps2 = new EvrCaps({ rpc: s2.call, pool: POOL, isCoord: async () => true, file, now: c.now, sleep: c.sleep, pageGapMs: 0 });
  ok('restart loads cached totals before any RPC call', s2.n === 0 && caps2.spend().spend24h > 0 && caps2.rows.length === 12);
  const st3 = await caps2.update(); const tx2 = s2.calls.filter(([m]) => m === 'account_tx');
  ok('first cycle after restart is incremental: window starts at the cursor, only the new tx is added', tx2.length === 1 && tx2[0][1].ledger_index_min === 1001, 'min ' + (tx2[0] && tx2[0][1].ledger_index_min) + ' pages ' + tx2.length);
  ok('...and the totals include it (1.2 + 0.5)', st3.spendRows30d === 13 && Math.abs(st3.spend24h - 1.7) < 1e-9, JSON.stringify([st3.spendRows30d, st3.spend24h])); }

// ---- 6 end-to-end with failover: primary returns "units quota exhausted" for every account_tx; the scan finishes on the secondary, error stays null ----
{ const txs = mkTxs(30, 0.05); const c = clock(); let until = T0 + 3_600_000 * 24;   // primary limited for the whole test
  const a = server({ txs, pageSize: 5, rule: m => { if (m === 'account_tx') throw QUOTA(8000); } }), b = server({ txs, pageSize: 5 });
  const fo = new RpcFailover({ endpoints: [{ name: 'xahau.network', call: a.call }, { name: 'xahau.org', call: b.call }], now: c.now, sleep: c.sleep });
  const caps = new EvrCaps({ rpcs: fo, pool: POOL, isCoord: async () => true, now: c.now, sleep: c.sleep, pageGapMs: 0 }); const st = await caps.update();
  ok('primary quota exhausted -> scan completes via secondary; no error; 30 rows; spend 1.5', st.error === null && st.spendComplete && st.spendRows30d === 30 && Math.abs(st.spend30d - 1.5) < 1e-9, JSON.stringify([st.error, st.spendRows30d]));
  ok('/health shows rpc stats: active endpoint, limited count, failovers', st.rpc && st.rpc.active === 'xahau.org' && st.rpc.endpoints[0].limited >= 1 && st.rpc.failovers >= 1, JSON.stringify(st.rpc && st.rpc.endpoints.map(e => [e.name, e.calls, e.limited]))); }

// ---- 7 every node keeps totals (not only the coordinator); follower scans every ~3rd cycle; scanAll:false / ops.evrCapsScanAll=false = old behaviour ----
{ const txs = mkTxs(6, 0.2); const c = clock(); const mk = (o = {}) => { const s = server({ txs, pageSize: 50 }); return { s, caps: new EvrCaps({ rpc: s.call, pool: POOL, isCoord: async () => false, now: c.now, sleep: c.sleep, pageGapMs: 0, ...o }) }; };
  const f = mk(); const st = await f.caps.update(); ok('follower (default) fills 24h/30d totals too', st.spendRows30d === 6 && Math.abs(st.spend24h - 1.2) < 1e-9 && st.error === null);
  const n1 = f.s.calls.filter(([m]) => m === 'account_tx').length; c.t += 600_000; f.s.cur += 10; await f.caps.update(); ok('follower does NOT re-scan on the next cycle (10 min), only the balance', f.s.calls.filter(([m]) => m === 'account_tx').length === n1);
  c.t += 1_500_000; f.s.cur += 10; await f.caps.update(); ok('...but scans again after ~2.5 cycles', f.s.calls.filter(([m]) => m === 'account_tx').length > n1);
  const off = mk({ ops: { evrCapsScanAll: false } }); const so = await off.caps.update(); ok('ops.evrCapsScanAll=false -> follower keeps no spend (old mode)', so.spend24h === null && !off.s.calls.some(([m]) => m === 'account_tx'));
  const co = mk({ isCoord: async () => true }); c.t += 5_000_000; await co.caps.update(); const k1 = co.s.calls.filter(([m]) => m === 'account_tx').length; c.t += 600_000; co.s.cur += 10; await co.caps.update(); ok('coordinator scans every cycle', co.s.calls.filter(([m]) => m === 'account_tx').length > k1); }

// ---- 8 fail-open and the A-only floor unchanged with the new scan ----
{ const c = clock(); const s = server({ bal: 40, rule: () => { throw QUOTA(1000); } }); const caps = new EvrCaps({ rpc: s.call, pool: POOL, isCoord: async () => true, now: c.now, sleep: c.sleep, pageGapMs: 0 }); const st = await caps.update();
  ok('everything rate-limited: balance unknown + spend unknown -> nothing blocked (fail-open), error in status', caps.leaseGuard('A').ok && caps.leaseGuard('E').ok && st.balanceEvr === null && /balance: rate limit/.test(st.error));
  const c2 = clock(); const s2 = server({ bal: 40, txs: mkTxs(3, 0.1) }); const k = new EvrCaps({ rpc: s2.call, pool: POOL, isCoord: async () => true, now: c2.now, sleep: c2.sleep, pageGapMs: 0 }); await k.update();
  ok('floor-50 still blocks A only (balance 40), E allowed; RSHUNT_FLOOR + RSHUNT_LOW alarms', !k.leaseGuard('A').ok && k.leaseGuard('E').ok && k.status().alarms.includes('RSHUNT_FLOOR') && k.status().alarms.includes('RSHUNT_LOW'));
  const d = new EvrCaps({ rpc: server({ bal: 300, txs: mkTxs(30, 0.1) }).call, pool: POOL, isCoord: async () => true, now: c2.now, sleep: c2.sleep, pageGapMs: 0 }); const sd = await d.update();
  ok('LEASE_DAY alarm (3 > 1 EVR/day) is alarm-only: A and E still allowed', sd.alarms.includes('LEASE_DAY') && sd.acquireOk && d.leaseGuard('A').ok);
  ok('all 7 caps still present in /health', Object.keys(sd.caps).sort().join() === 'leaseAlarmEvr30d,leaseAlarmEvrPerDay,restorerCapEvr30d,restorerCapEvrPerRun,restorerMaxLeases,rshuntAlarmEvr,rshuntFloorEvr'); }

// ---- 9 start(): timer chain, stop() ----
{ const s = server({}); const caps = new EvrCaps({ rpc: s.call, pool: POOL, startDelayMs: 5, everyMs: 600_000, pageGapMs: 0, isCoord: async () => false }); caps.start(); await new Promise(r => setTimeout(r, 80)); caps.stop();
  ok('start(): first update runs after startDelayMs; stop() clears the chain', s.calls.some(([m]) => m === 'account_lines') && caps.timer !== undefined); }
writeFileSync(new URL('./results-t2570r-evr-rpc.json', import.meta.url), JSON.stringify({ results, fails }, null, 1));
console.log(fails ? fails + ' FAIL' : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
