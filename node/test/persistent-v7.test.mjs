import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { SessionManager } from '../src/session.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
import { PersistentRuntime } from '../src/persistent-runtime.mjs';
import { PerExitPayouts } from '../src/persistent-payout.mjs';
import { accountIdOf } from '../src/xahau.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const STARMAP = require('../game/live/3d/fixtures/starmap-active.json');
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';

function fakeWs() {
  const w = new EventEmitter();
  w.readyState = 1;
  w.sent = [];
  w.send = s => w.sent.push(JSON.parse(s));
  w.close = (code, why) => { w.readyState = 3; w.closed = { code, why }; };
  w.ping = () => {};
  return w;
}

test('SessionManager persistentMode=true suppresses legacy bank ops and hunts while keeping PS channel + tlsok', async () => {
  const sent = [];
  const psMsgs = [];
  const net = {
    connected: () => [20, 27, 28],
    join: () => {},
    send: (...a) => sent.push(a),
    broadcast: (...a) => sent.push(a),
  };
  const mgr = new SessionManager({
    id: 20, ids: [20, 27, 28], key: { priv: Buffer.alloc(32), pubHex: 'AA'.repeat(32) },
    roster: [], net, tickets: { async opsView() { return { ledger: 100, lastSid: 132, last: { status: 1, cap: 1, seats: 1, deadline: 500 } }; } },
    relayer: { address: 'rRelayer' }, engine: {}, autoOpen: true, observe: false, persistentMode: true, keyIndex: 0,
  });
  mgr.psChannel = { onMsg: (from, m) => psMsgs.push([from, m]) };

  assert.equal(await mgr.propose('O', 133, Buffer.alloc(0)), null);
  await mgr.kTick();
  await mgr.poll();
  assert.equal(mgr.sessions.size, 0, 'legacy sessions never created in persistentMode');

  await mgr.onMsg(27, { t: 's', sid: 'PS', m: { t: 'ps-op?', op: 'O', sid: 133 } });
  assert.equal(psMsgs.length, 1);

  await mgr.onMsg(27, { t: 'tlsok', ok: true });
  assert.equal(mgr.LV().ok(27), true);

  const before = sent.length;
  await mgr.onMsg(27, { t: 'op?', op: 'K', sid: 132, body: '' });
  await mgr.onMsg(27, { t: 'start?', sid: 132, cfgHash: 'abc' });
  assert.equal(sent.length, before, 'legacy op? and start? ignored in persistentMode');
});

test('node-main.mjs: no duplicate standalone psRuntime, persistentMode passed, /api/persistent uses psCluster.rt', () => {
  const src = readFileSync(new URL('../scripts/node-main.mjs', import.meta.url), 'utf8');
  assert.ok(!/let psRuntimes*=/.test(src), 'duplicate psRuntime removed');
  assert.ok(src.includes('persistentMode: psEnabled'));
  assert.ok(src.includes('autoOpen: !psEnabled'));
  assert.ok(src.includes('salesSid: bp ? bp.salesSid : null'));
  assert.ok(src.includes('quorumOk'));
  assert.ok(src.includes('if (psCluster) { const psb = setInterval'));
});

test('gateway keysFor(sid) resolves concurrent CAP=1 sessions without mgr.sessions', async () => {
  const net = { connected: () => [20, 27, 28] };
  const mgr = { id: 20, sessions: new Map(), tickets: {
    async session(sid) { return sid === 133 ? { seats: 1, opened: 10, cap: 1 } : null; },
    async seats() { return [{ address: 'rPlayerB' }]; },
    async poolTxs() { return []; },
    async sessionKeys() { return { rPlayerB: 'BB'.repeat(32) }; },
  } };
  const rt = new PersistentRuntime({ starmap: STARMAP, payouts: new PerExitPayouts({ pool: accountIdOf(POOL), poolAddress: POOL }) });
  const gw = new PlayerGateway({ mgr, net, persistent: rt });
  gw.psCluster = {
    isLeader: () => true,
    node: { leaderId: 20 },
    ledgerView: { keysOf: new Map([[132, { rPlayerA: 'AA'.repeat(32) }]]) },
    confirmed: new Map(),
  };

  const k132 = await gw.keysFor(132);
  const k133 = await gw.keysFor(133);
  assert.equal(k132.rPlayerA, 'AA'.repeat(32));
  assert.equal(k133.rPlayerB, 'BB'.repeat(32));
  gw.close();
});

test('gateway persistent spectator connects read-only without ticket and cannot send inputs', async () => {
  const net = { connected: () => [20, 27, 28] };
  const mgr = { id: 20, sessions: new Map() };
  const rt = new PersistentRuntime({ starmap: STARMAP, payouts: new PerExitPayouts({ pool: accountIdOf(POOL), poolAddress: POOL }) });
  const gw = new PlayerGateway({ mgr, net, persistent: rt });
  gw.psCluster = { isLeader: () => true, node: { leaderId: 20 }, pushInput: () => { throw new Error('spectator must not push input'); } };

  const ws = fakeWs();
  const c = { ws, nonce: 'abc', authed: false, seenAt: Date.now(), at0: Date.now() };
  await gw.onMsg(c, { t: 'spectate', address: 'rWatcher' });
  assert.equal(c.authed, true);
  assert.equal(c.spectator, true);
  assert.equal(c.live, true);
  const welcome = ws.sent.find(m => m.t === 'ps-welcome');
  assert.ok(welcome, 'spectator received ps-welcome');
  assert.equal(welcome.spectator, true);
  assert.equal(welcome.me, null);

  // Spectator input ignored without error
  await gw.onMsg(c, { t: 'in', ops: [['rWatcher', { t: 'ps', k: 'move', x: 1, y: 2 }, '00']] });
  gw.psBroadcast();
  assert.ok(ws.sent.some(m => m.t === 'ps-state'), 'spectator receives ps-state');
  assert.ok(!ws.sent.some(m => m.t === 'ps-exit'), 'spectator never receives ps-exit');
  gw.close();
});

test('gateway psBroadcast matches ps-exit by sid, not stale address', () => {
  const net = { connected: () => [20, 27, 28] };
  const mgr = { id: 20, sessions: new Map() };
  const rt = new PersistentRuntime({ starmap: STARMAP, payouts: new PerExitPayouts({ pool: accountIdOf(POOL), poolAddress: POOL }) });
  const addr = STARMAP.nodes.find(n => n.type === 'raven')?.address || 'rRaven1';
  rt.apply(['ticket', addr, 132, '10000000']);
  rt.apply(['input', addr, 'exit']);
  assert.equal(rt.sector.results.length, 1);

  const gw = new PlayerGateway({ mgr, net, persistent: rt });
  const wsNew = fakeWs();
  const cNew = { ws: wsNew, authed: true, live: true, spectator: false, sid: 133, address: addr, psEnded: false };
  gw.players.add(cNew);
  gw.psBroadcast();
  assert.ok(!wsNew.sent.some(m => m.t === 'ps-exit'), 'socket for sid 133 must NOT receive stale exit from sid 132');

  const wsOld = fakeWs();
  const cOld = { ws: wsOld, authed: true, live: true, spectator: false, sid: 132, address: addr, psEnded: false };
  gw.players.add(cOld);
  gw.psBroadcast();
  const ex = wsOld.sent.find(m => m.t === 'ps-exit');
  assert.ok(ex && ex.sid === 132, 'socket for sid 132 receives its own ps-exit');
  gw.close();
});
