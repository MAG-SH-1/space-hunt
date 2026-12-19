import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { scanLedger, newScanCache, PS_SCAN_LOOKBACK } from '../src/persistent-bank.mjs';
import { PersistentCluster } from '../src/persistent-cluster.mjs';
import { ST } from '../src/tickets.mjs';

function mockTickets(lastSid, { psFrom = 131, delayMs = 0 } = {}) {
  const calls = { session: 0, seats: 0 };
  const sess = sid => sid >= psFrom ? { status: ST.OPEN, cap: 1, seats: 0, deadline: 1e9, bank: 0n } : (sid % 2 ? null : { status: ST.CLOSED, cap: 5, seats: 0, deadline: 1, bank: 0n });
  const wait = () => delayMs ? new Promise(r => setTimeout(r, delayMs)) : null;
  return { calls, t: {
    async opsView() { await wait(); return { ledger: 100, lastSid }; },
    async session(sid) { calls.session++; await wait(); return sess(sid); },
    async seats() { calls.seats++; return []; }, async poolTxs() { return []; }, async sessionKeys() { return {}; } } };
}

test('scanLedger lastSid=131 default: bounded tail, cached steady state', async () => {
  const m = mockTickets(131); const cache = newScanCache();
  const L = await scanLedger(m.t, { cache });
  assert.equal(m.calls.session, PS_SCAN_LOOKBACK); assert.ok(m.calls.session < 131);
  assert.ok(L.sessions.has(131)); assert.equal(L.lastSid, 131);
  m.calls.session = 0; await scanLedger(m.t, { cache });
  assert.ok(m.calls.session <= 3, 'steady-state RPCs ' + m.calls.session);
  m.calls.session = 0; const m2 = mockTickets(131); await scanLedger(m2.t, {});
  assert.equal(m2.calls.session, PS_SCAN_LOOKBACK, 'no cache: still bounded');
  const m3 = mockTickets(5, { psFrom: 1 }); const L3 = await scanLedger(m3.t, { fromSid: 1 });
  assert.equal(m3.calls.session, 5); assert.equal(L3.sessions.size, 5);
});

test('syncLedger inFlight guard skips overlapping calls and resumes', async () => {
  const m = mockTickets(131, { delayMs: 20 });
  const cs = Object.create(PersistentCluster.prototype);
  Object.assign(cs, { tickets: m.t, scanCache: newScanCache(), syncInFlight: false, syncSkipped: 0, fromSid: null });
  let runs = 0; cs._syncLedgerOnce = async function () { runs++; return scanLedger(this.tickets, { cache: this.scanCache }); };
  const a = cs.syncLedger(), b = cs.syncLedger(), c = cs.syncLedger();
  assert.equal(await b, null); assert.equal(await c, null);
  const L = await a; assert.equal(L.lastSid, 131); assert.equal(runs, 1); assert.equal(cs.syncSkipped, 2); assert.equal(cs.syncInFlight, false);
  await cs.syncLedger(); assert.equal(runs, 2);
  cs._syncLedgerOnce = async () => { throw new Error('boom'); };
  await assert.rejects(cs.syncLedger()); assert.equal(cs.syncInFlight, false, 'reset in finally');
});

test('node-main: no await scan() before mgr.start(); background scan with guard', () => {
  const p = new URL('../scripts/node-main.mjs', import.meta.url);
  execFileSync(process.execPath, ['--check', p.pathname]);
  const src = readFileSync(p, 'utf8');
  assert.ok(!/await\s+scan\(\)/.test(src)); assert.ok(!/await\s+psCluster\.syncLedger\(\)\s*;?\s*\}?\s*;?\s*\n?\s*await/.test(src));
  const iStart = src.indexOf('mgr.start();'), iVoid = src.indexOf('void scan();'), iPlay = src.indexOf('health.play = gw.stats');
  assert.ok(iStart > 0 && iPlay > iStart && iVoid > iPlay);
  assert.ok(/if \(psScanInFlight\) return/.test(src) && /finally \{ psScanInFlight = false; \}/.test(src));
});
