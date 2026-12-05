// unit test: createLedgerHash retry + backoff + coalescing + fresh cache + stale fallback (t2312c). No network.
import { createLedgerHash, closeMsOf } from '../src/ledger-feeds.mjs';
import assert from 'node:assert/strict';
let pass = 0; const ok = (n, c, d) => { try { assert.ok(c); pass++; console.log('OK  ', n, d === undefined ? '' : JSON.stringify(d)); } catch { console.log('FAIL', n, d === undefined ? '' : JSON.stringify(d)); process.exitCode = 1; } };
const L = (i, extra = {}) => ({ ledger: { ledger_index: String(i), ledger_hash: 'H' + i, closed: true, close_time_iso: '2026-12-02T08:00:' + String(i % 60).padStart(2, '0') + 'Z', ...extra }, validated: true });
const rl = () => { const e = new Error('rate limit: units quota (50000 per 10s) exhausted, retry in ~9000ms'); e.rpc = 'slowDown'; return e; };
function mk(script, o = {}) {
  let t = 1_000_000, calls = 0; const sleeps = [];
  const rpc = async (m, p) => { calls++; const s = script.shift(); if (s instanceof Error) throw s; if (typeof s === 'function') return s(p); return s; };
  const f = createLedgerHash({ rpc, now: () => t, sleep: async ms => { sleeps.push(ms); t += ms; }, ...o });
  return { f, adv: ms => { t += ms; }, calls: () => calls, sleeps };
}
// 1. happy path keeps the exact DO shape (no stale fields)
{ const m = mk([L(100)]); const v = await m.f('validated'); ok('fresh answer has exact shape {index,hash,closeTime}', JSON.stringify(Object.keys(v)) === '["index","hash","closeTime"]' && v.index === 100 && v.hash === 'H100', v); ok('1 rpc call', m.calls() === 1); }
// 2. one rate limit then success -> 1 retry with 300ms backoff, no stale
{ const m = mk([rl(), L(101)]); const v = await m.f('validated'); ok('rate limit then ok -> served fresh after retry', v && v.index === 101 && !v.stale, v); ok('backoff 300ms, 2 calls', m.sleeps.join() === '300' && m.calls() === 2, { sleeps: m.sleeps, calls: m.calls() }); }
// 3. two failures then success -> 2 retries (300, 900)
{ const m = mk([rl(), new Error('The operation was aborted due to timeout'), L(102)]); const v = await m.f('validated'); ok('timeout+limit then ok after 2 retries', v && v.index === 102, v); ok('backoff 300,900; 3 calls', m.sleeps.join() === '300,900' && m.calls() === 3); }
// 4. never a good ledger, all fail -> null (-> 502), exactly 1+2 tries
{ const m = mk([rl(), rl(), rl(), rl()]); const v = await m.f('validated'); ok('no good ledger ever -> null (502)', v === null); ok('3 calls only', m.calls() === 3, m.calls()); }
// 5. last good ledger served as stale with age when RPC keeps failing
{ const m = mk([L(200), rl(), rl(), rl()]); const a = await m.f('validated'); m.adv(10_000); const b = await m.f('validated');
  ok('stale served after failures', b && b.stale === true && b.index === 200 && b.hash === 'H200' && b.closeTime === a.closeTime, b); ok('stale carries ageMs >= 10000', b.ageMs >= 10_000, b.ageMs); ok('first answer untouched (no stale)', !a.stale); }
// 6. fresh cache: second call within freshMs does not hit rpc; after it, does
{ const m = mk([L(300), L(301)]); const a = await m.f('validated'); m.adv(1000); const b = await m.f('validated'); ok('within 2.5s -> cached, 1 rpc call', m.calls() === 1 && b.index === 300);
  m.adv(2000); const c = await m.f('validated'); ok('after 2.5s -> new rpc call, new ledger', m.calls() === 2 && c.index === 301 && !c.stale, c); }
// 7. concurrent requests share one rpc call
{ let release; const gate = new Promise(r => { release = r; }); const m = mk([() => gate.then(() => L(400))]); const ps = [m.f('validated'), m.f('validated'), m.f('validated')]; release(); const vs = await Promise.all(ps); ok('3 concurrent -> 1 rpc call', m.calls() === 1 && vs.every(v => v.index === 400), m.calls()); }
// 8. explicit index: cached for good, never answered with a different ledger
{ const m = mk([L(500), rl(), rl(), rl()]); const a = await m.f(500); const b = await m.f(500); ok('explicit index cached (1 call)', m.calls() === 1 && b.index === 500 && !b.stale);
  const c = await m.f(501); ok('explicit uncached index + rpc down -> null, not another ledger', c === null, c); }
// 9. explicit index must not be replaced by a stale validated one
{ const m = mk([L(600), rl(), rl(), rl()]); await m.f('validated'); m.adv(60_000); const v = await m.f(555); ok('index 555 failing does not return validated 600', v === null, v); }
// 10. non-transient rpc error: no retry
{ const e = new Error('ledger not found'); e.rpc = 'lgrNotFound'; const m = mk([e]); const v = await m.f(99999999); ok('lgrNotFound -> null at once, no retry', v === null && m.calls() === 1 && m.sleeps.length === 0); }
// 11. not closed/validated answer: not cached, not retried, null (or stale when validated)
{ const m = mk([{ ledger: { ledger_index: '700', ledger_hash: 'H700', closed: false }, validated: false }]); const v = await m.f(700); ok('open ledger -> null', v === null && m.calls() === 1); }
// 12. total budget bounds retries
{ const m = mk([rl(), rl(), rl()], { budgetMs: 500 }); const v = await m.f('validated'); ok('budget 500ms: second backoff (900) skipped', v === null && m.calls() === 2 && m.sleeps.join() === '300', { calls: m.calls(), sleeps: m.sleeps }); }
// 13. bad index
{ const m = mk([]); ok('bad index -> null, no rpc', (await m.f('abc')) === null && m.calls() === 0); }
// 14. closeMsOf still works through the new cache
{ const m = mk([L(800)]); const ms = await closeMsOf(m.f, 800); ok('closeMsOf parses closeTime', Number.isFinite(ms), ms); }
// 15. recovery after stale: fresh again once rpc ok
{ const m = mk([L(900), rl(), rl(), rl(), L(901)]); await m.f('validated'); m.adv(5000); const s = await m.f('validated'); const c0 = m.calls(); const s2 = await m.f('validated'); ok('cool-down: immediate repeat serves stale, no new rpc', s2.stale === true && m.calls() === c0, { calls: m.calls() }); m.adv(2000); const f = await m.f('validated'); ok('after cool-down -> retried, fresh 901', s.stale === true && f.index === 901 && !f.stale, { s, f }); }
// done
console.log(`ledger-retry: ${pass} checks ok`);
if (process.exitCode) process.exit(process.exitCode);
