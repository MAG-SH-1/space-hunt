import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sign as edSign } from 'node:crypto';
import { Net } from '../src/net.mjs';
import { PersistentCluster } from '../src/persistent-cluster.mjs';
import { PerExitPayouts } from '../src/persistent-payout.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
import { ledgerCheck } from '../src/game-relayer.mjs';
import { ST } from '../src/tickets.mjs';
import { huntInputDigest } from '../src/engine-hunt.mjs';
import { accountIdOf } from '../src/xahau.mjs';
import { mkKey, until } from './harness.mjs';

const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const ravens = sm.nodes.filter(n => n.type === 'raven').map(n => n.address);
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const POOL_BUF = accountIdOf(POOL);
const RELAYER_ADDR = 'rRelayer11111111111111111111111111';
const T = { tickMs: 5, hbMs: 20, electMs: 150, resumeDelayMs: 100, batchTicks: 2 };

const hpVal = (tx, name) => {
  const hexName = Buffer.from(name).toString('hex').toUpperCase();
  const h = (tx.HookParameters || []).find(x => x.HookParameter.HookParameterName.toUpperCase() === hexName);
  return h ? h.HookParameter.HookParameterValue : null;
};

// Mock Xahau ledger + mock relayer (no real network, no mainnet signing)
function mkMockLedger({ startLedger = 1000, lastSid = 10 } = {}) {
  const state = {
    ledger: startLedger,
    lastSid,
    sessions: new Map(),   // sid -> { status, cap, seats, mode, deadline, bank, bonus }
    seats: new Map(),      // sid -> [{ idx, address, drops }]
    keys: new Map(),       // sid -> { [addr]: pubHex }
    txs: [],               // validated txs for poolTxs()
    submitted: [],
    failMode: null,        // null | 'always-fail'
  };
  let txSeq = 1;
  const tickets = {
    pool: POOL_BUF,
    poolAddress: POOL,
    async opsView() {
      const last = state.sessions.get(state.lastSid) || null;
      return { ledger: state.ledger, lastSid: state.lastSid, last, G: 100_000_000n, winHook: true };
    },
    async session(sid) { return state.sessions.get(sid) || null; },
    async seats(sid) { return state.seats.get(sid) || []; },
    async poolTxs() { return state.txs.slice(); },
    async sessionKeys(sid) { return state.keys.get(sid) || {}; },
  };
  const relayer = {
    address: RELAYER_ADDR,
    async prepare(inv) {
      const hash = ('TX' + String(txSeq++).padStart(62, '0')).toUpperCase();
      return { inv, hash, blob: 'MOCK' };
    },
    async submit(signed) {
      state.submitted.push(signed);
      if (state.failMode === 'always-fail') {
        return { submitted: false, ok: false, refused: 'mock-relayer-refused', hash: signed.hash };
      }
      const inv = signed.inv;
      const op = Buffer.from(hpVal(inv, 'OP'), 'hex').toString('latin1');
      const sid = parseInt(hpVal(inv, 'SID'), 16);
      const sigs = (inv.HookParameters || []).filter(x => /^S[0-4]$/.test(Buffer.from(x.HookParameter.HookParameterName, 'hex').toString('latin1')));
      if (op === 'O') {
        assert.ok(sigs.length >= 2, 'O must carry >= quorum signatures');
        state.lastSid = sid;
        state.sessions.set(sid, { status: ST.OPEN, cap: 1, seats: 0, mode: 1, deadline: null, bank: 0n, bonus: 0n });
        return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: signed.hash };
      }
      if (op === 'R') {
        assert.ok(sigs.length >= 2, 'R must carry >= quorum signatures');
        const sess = state.sessions.get(sid);
        if (!sess) return { submitted: false, ok: false, refused: 'no-session', hash: signed.hash };
        if (sess.deadline != null && state.ledger > sess.deadline) {
          return { submitted: true, ok: false, engine_result: 'tecHOOK_REJECTED', hash: signed.hash };
        }
        const payHex = hpVal(inv, 'PAY');
        const rows = [];
        if (payHex) {
          const b = Buffer.from(payHex, 'hex');
          for (let i = 0; i < b.length; i += 9) rows.push([b[i], b.readBigUInt64BE(i + 1)]);
        }
        const seatList = state.seats.get(sid) || [];
        state.sessions.delete(sid);
        state.txs.push({ TransactionType: 'Invoke', Account: RELAYER_ADDR, Destination: POOL, HookParameters: inv.HookParameters, hash: signed.hash, ledger_index: state.ledger });
        for (const [idx, drops] of rows) {
          const seat = seatList.find(x => x.idx === idx);
          if (seat && drops > 0n) {
            const payHash = ('PAY' + String(txSeq++).padStart(61, '0')).toUpperCase();
            state.txs.push({ TransactionType: 'Payment', Account: POOL, Destination: seat.address, Amount: drops.toString(), EmitDetails: { EmitParentTxnID: signed.hash }, hash: payHash, ledger_index: state.ledger });
          }
        }
        return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: signed.hash };
      }
      if (op === 'F') {
        assert.equal(sigs.length, 0, 'F must be unsigned');
        const sess = state.sessions.get(sid);
        if (!sess) return { submitted: false, ok: false, refused: 'no-session', hash: signed.hash };
        state.sessions.delete(sid);
        state.txs.push({ TransactionType: 'Invoke', Account: RELAYER_ADDR, Destination: POOL, HookParameters: inv.HookParameters, hash: signed.hash, ledger_index: state.ledger });
        return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: signed.hash };
      }
      return { submitted: false, ok: false, refused: 'unknown-op', hash: signed.hash };
    },
  };
  const buyTicket = (sid, address, pubHex, drops = 10_000_000n, deadline = state.ledger + 600) => {
    const s = state.sessions.get(sid);
    assert.ok(s && s.status === ST.OPEN && s.cap === 1 && s.seats === 0, 'CAP=1 session must be open & empty');
    s.seats = 1; s.bank = drops; s.deadline = deadline;
    state.seats.set(sid, [{ idx: 0, address, drops: drops.toString() }]);
    state.keys.set(sid, { [address]: pubHex });
  };
  return { state, tickets, relayer, buyTicket };
}

function mkCluster({ net, tickets, relayer, rMaxTries = 6 }) {
  const ids = [0, 1, 2];
  const keys = ids.map(() => mkKey());
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  const cs = ids.map((id, i) => {
    const payouts = new PerExitPayouts({ pool: POOL_BUF, poolAddress: POOL, relayer: RELAYER_ADDR });
    const c = new PersistentCluster({
      id, ids, key: keys[i], keyIndex: i, slotOf: peerId => peerId, roster, quorum: 2, mesh: net,
      starmap: sm, payouts, tickets, relayer, pool: POOL_BUF, poolAddress: POOL,
      fromSid: 1, resendMs: 10, settleMs: 40, rMaxTries, timing: T,
    });
    net.join(id, (from, m) => { if (m.t === 's' && m.sid === 'PS') c.onMsg(from, m.m); });
    return c;
  });
  return { cs, keys, roster };
}

function mkFakeGateway(psCluster) {
  const sent = [];
  const fakeMgr = { onLaunch: null, timing: {}, sessions: new Map(), tickets: psCluster.tickets };
  const gw = new PlayerGateway({ mgr: fakeMgr, net: { connected: () => [] }, persistent: psCluster.rt });
  gw.psCluster = psCluster;
  psCluster.onPayout = m => gw.psPayoutNotice(m);
  const attachSocket = (sid, address) => {
    const msgs = [];
    const sock = {
      ws: { readyState: 1, send: raw => { const m = JSON.parse(raw); msgs.push(m); sent.push({ sid, address, m }); } },
      authed: true, live: true, sid, address,
    };
    gw.players.add(sock);
    return { sock, msgs };
  };
  return { gw, sent, attachSocket };
}


async function earnAndUnload(cs, sid, addr, pk) {
  const sendPs = msg => {
    const sig = edSign(null, huntInputDigest(sid, [addr, msg]), pk.priv).toString('hex');
    assert.equal(cs[0].pushInput([addr, msg, sig]), true, 'pushInput ' + msg.k);
  };
  const tr = [...cs[0].rt.sector.treasures.values()].find(x => x.coins > 0);
  assert.ok(tr, 'a ticket treasure exists');
  // Clear guards via signed guard-hit (Wait: kill all guards, or pick a treasure and hit each guard 3x)
  // Wait for variant 2 treasure appearance (3.4 s sim time) while still safely at dock
  assert.ok(await until(() => cs.every(c => c.rt.sector.now >= (tr.bornAt || 0) + 3500), 3000), 'treasure appeared');
  const n = cs[0].rt.sector.world.byAddr[tr.address];
  sendPs({ t: 'ps', k: 'move', x: n.x, y: n.y, z: n.z || 0 });
  assert.ok(await until(() => cs.every(c => Math.hypot(c.rt.sector.players.get(addr).x - n.x, c.rt.sector.players.get(addr).y - n.y) < 5), 3000), 'moved to treasure');
  // Hit each guard until guards === 0
  for (let g = 0; g < tr.guards; g++) {
    for (let h = 0; h < 5; h++) sendPs({ t: 'ps', k: 'guard-hit', a: tr.address, i: 0 });
  }
  assert.ok(await until(() => cs.every(c => { const x = c.rt.sector.treasures.get(tr.address); return !x || x.guards === 0; }), 3000), 'guards cleared');
  sendPs({ t: 'ps', k: 'loot', a: tr.address });
  assert.ok(await until(() => cs.every(c => c.rt.sector.players.get(addr).cargo > 0), 3000), 'looted treasure');
  const dockAddr = cs[0].rt.sector.players.get(addr).dock;
  const dn = cs[0].rt.sector.world.byAddr[dockAddr];
  sendPs({ t: 'ps', k: 'move', x: dn.x, y: dn.y, z: dn.z || 0 });
  assert.ok(await until(() => cs.every(c => Math.hypot(c.rt.sector.players.get(addr).x - dn.x, c.rt.sector.players.get(addr).y - dn.y) < 5), 3000), 'moved to dock');
  sendPs({ t: 'ps', k: 'unload' });
  assert.ok(await until(() => cs.every(c => c.rt.sector.players.get(addr).balance > 0), 3000), 'unloaded at dock');
  return cs[0].rt.sector.players.get(addr).balance;
}

test('full per-exit payout lifecycle: O (CAP=1) -> ticket -> exit -> quorum R -> ledger confirm -> gateway {t:payout, paid}', async () => {
  const net = new Net({ latency: 2 });
  const mock = mkMockLedger({ startLedger: 1000, lastSid: 10 });
  const { cs } = mkCluster({ net, tickets: mock.tickets, relayer: mock.relayer });
  cs.forEach(c => c.start());
  cs[0].node.becomeLeader(1);
  assert.ok(await until(() => cs.every(c => c.node.leaderId === 0), 3000), 'leader 0 elected');

  // 1. Leader opens CAP=1 bank session sid 11 via quorum signing
  await cs[0].syncLedger();
  assert.ok(await until(() => mock.state.sessions.has(11), 3000), 'CAP=1 bank session 11 opened on ledger');
  assert.equal(mock.state.sessions.get(11).cap, 1);

  // 2. Player buys ticket on sid 11; all nodes scan ledger and admit ticket through journal
  const pk = mkKey();
  const addr = ravens[0];
  mock.buyTicket(11, addr, pk.pub.toString('hex'), 10_000_000n);
  await Promise.all(cs.map(c => c.syncLedger()));
  assert.ok(await until(() => cs.every(c => c.rt.bySid.has(11)), 3000), 'ticket 11 journaled on all nodes');
  // Because sid 11 now has 1 seat, leader also opens sid 12 for the next buyer!
  assert.ok(await until(() => mock.state.sessions.has(12), 3000), 'next CAP=1 bank session 12 opened for next buyer');

  // 3. Attach player socket to leader gateway; credit 6 unloaded coins & send signed exit
  const { gw, attachSocket } = mkFakeGateway(cs[0]);
  const { msgs } = attachSocket(11, addr);
  const earned = await earnAndUnload(cs, 11, addr, pk);
  assert.ok(earned > 0, 'earned coins > 0');
  const exitMsg = { t: 'ps', k: 'exit' };
  const exitSig = edSign(null, huntInputDigest(11, [addr, exitMsg]), pk.priv).toString('hex');
  assert.equal(cs[0].pushInput([addr, exitMsg, exitSig]), true);

  // 4. Wait for payout plan -> quorum sign R -> relayer submit -> ledger confirm -> gateway pushes {t:'payout', status:'paid'}
  assert.ok(await until(() => msgs.some(m => m.t === 'payout' && m.status === 'paid'), 4000), 'gateway pushed paid notice');
  const payMsg = msgs.find(m => m.t === 'payout');
  assert.equal(payMsg.sid, 'S11');
  assert.equal(payMsg.address, addr);
  assert.equal(payMsg.status, 'paid');
  assert.equal(payMsg.amount, earned);
  assert.ok(payMsg.tx && payMsg.tx.startsWith('PAY'), 'tx is emitted Payment hash');
  assert.ok(payMsg.rTx && payMsg.rTx.startsWith('TX'), 'rTx is settling R Invoke hash');
  assert.equal(payMsg.op, 'R');
  assert.equal(cs[0].rt.payouts.bySid.get(11).state, 'settled');
  assert.equal(mock.state.sessions.has(11), false, 'session 11 settled & deleted from ledger');

  // 5. Consensus hash remains identical across all 3 nodes after off-journal mark('settled')
  const hs = cs.map(c => c.engine.hash(c.engine.rebuild(null, c.node.journal)));
  assert.equal(hs[0], hs[1]); assert.equal(hs[1], hs[2]);

  // 6. Verify gateway psBroadcast sends ps-exit without duplicate guard-snap
  gw.psBroadcast();
  const exitNote = msgs.find(m => m.t === 'ps-exit');
  assert.ok(exitNote, 'ps-exit sent');
  assert.equal(exitNote.payout.state, 'settled');
  assert.equal(exitNote.payout.tx, payMsg.tx);

  gw.close();
  cs.forEach(c => c.stop());
});

test('0-payout exit: R with empty PAY returns bank to G and pushes {t:payout, status:paid, amount:0}', async () => {
  const net = new Net({ latency: 2 });
  const mock = mkMockLedger({ startLedger: 2000, lastSid: 20 });
  const { cs } = mkCluster({ net, tickets: mock.tickets, relayer: mock.relayer });
  cs.forEach(c => c.start());
  cs[0].node.becomeLeader(1);
  assert.ok(await until(() => cs.every(c => c.node.leaderId === 0), 3000));

  await cs[0].syncLedger();
  assert.ok(await until(() => mock.state.sessions.has(21), 3000));
  const pk = mkKey();
  const addr = ravens[1];
  mock.buyTicket(21, addr, pk.pub.toString('hex'), 10_000_000n);
  await Promise.all(cs.map(c => c.syncLedger()));
  assert.ok(await until(() => cs.every(c => c.rt.bySid.has(21)), 3000));

  const { gw, attachSocket } = mkFakeGateway(cs[0]);
  const { msgs } = attachSocket(21, addr);
  // Balance is 0 -> 0-payout exit
  const exitMsg = { t: 'ps', k: 'exit' };
  const exitSig = edSign(null, huntInputDigest(21, [addr, exitMsg]), pk.priv).toString('hex');
  cs[0].pushInput([addr, exitMsg, exitSig]);

  assert.ok(await until(() => msgs.some(m => m.t === 'payout'), 4000), '0-payout notice pushed');
  const payMsg = msgs.find(m => m.t === 'payout');
  assert.equal(payMsg.sid, 'S21');
  assert.equal(payMsg.status, 'paid');
  assert.equal(payMsg.amount, 0);
  assert.equal(payMsg.tx, null);
  assert.equal(payMsg.op, 'R');
  assert.equal(cs[0].rt.payouts.bySid.get(21).state, 'settled');
  gw.close();
  cs.forEach(c => c.stop());
});

test('past-deadline session: unsigned F refunds seat, marks refunded-F, and pushes {t:payout, status:failed, op:F}', async () => {
  const net = new Net({ latency: 2 });
  const mock = mkMockLedger({ startLedger: 3000, lastSid: 30 });
  const { cs } = mkCluster({ net, tickets: mock.tickets, relayer: mock.relayer });
  cs.forEach(c => c.start());
  cs[0].node.becomeLeader(1);
  assert.ok(await until(() => cs.every(c => c.node.leaderId === 0), 3000));

  await cs[0].syncLedger();
  assert.ok(await until(() => mock.state.sessions.has(31), 3000));
  const pk = mkKey();
  const addr = ravens[2];
  // Deadline already passed (2999 < 3000)
  mock.buyTicket(31, addr, pk.pub.toString('hex'), 10_000_000n, 2999);
  await Promise.all(cs.map(c => c.syncLedger()));
  assert.ok(await until(() => cs.every(c => c.rt.bySid.has(31)), 3000));

  const { gw, attachSocket } = mkFakeGateway(cs[0]);
  const { msgs } = attachSocket(31, addr);
  for (const c of cs) c.rt.sector.players.get(addr).balance = 5;
  const exitMsg = { t: 'ps', k: 'exit' };
  const exitSig = edSign(null, huntInputDigest(31, [addr, exitMsg]), pk.priv).toString('hex');
  cs[0].pushInput([addr, exitMsg, exitSig]);

  assert.ok(await until(() => msgs.some(m => m.t === 'payout'), 4000), 'F refund notice pushed');
  const payMsg = msgs.find(m => m.t === 'payout');
  assert.equal(payMsg.sid, 'S31');
  assert.equal(payMsg.status, 'failed');
  assert.equal(payMsg.op, 'F');
  assert.equal(cs[0].rt.payouts.bySid.get(31).state, 'refunded-F');
  assert.equal(mock.state.sessions.has(31), false, 'session 31 deleted by F');
  gw.close();
  cs.forEach(c => c.stop());
});

test('relayer submission failure marks payout failed and pushes {t:payout, status:failed}', async () => {
  const net = new Net({ latency: 2 });
  const mock = mkMockLedger({ startLedger: 4000, lastSid: 40 });
  const { cs } = mkCluster({ net, tickets: mock.tickets, relayer: mock.relayer, rMaxTries: 2 });
  cs.forEach(c => c.start());
  cs[0].node.becomeLeader(1);
  assert.ok(await until(() => cs.every(c => c.node.leaderId === 0), 3000));

  await cs[0].syncLedger();
  assert.ok(await until(() => mock.state.sessions.has(41), 3000));
  const pk = mkKey();
  const addr = ravens[3];
  mock.buyTicket(41, addr, pk.pub.toString('hex'), 10_000_000n);
  await Promise.all(cs.map(c => c.syncLedger()));
  assert.ok(await until(() => cs.every(c => c.rt.bySid.has(41)), 3000));

  mock.state.failMode = 'always-fail';
  const { gw, attachSocket } = mkFakeGateway(cs[0]);
  const { msgs } = attachSocket(41, addr);
  const earned = await earnAndUnload(cs, 41, addr, pk);
  const exitMsg = { t: 'ps', k: 'exit' };
  const exitSig = edSign(null, huntInputDigest(41, [addr, exitMsg]), pk.priv).toString('hex');
  cs[0].pushInput([addr, exitMsg, exitSig]);

  assert.ok(await until(() => msgs.some(m => m.t === 'payout' && m.status === 'failed'), 4000), 'failed payout notice pushed');
  const payMsg = msgs.find(m => m.t === 'payout');
  assert.equal(payMsg.sid, 'S41');
  assert.equal(payMsg.status, 'failed');
  assert.equal(payMsg.amount, earned);
  assert.equal(payMsg.tx, null);
  assert.equal(cs[0].rt.payouts.bySid.get(41).state, 'failed');
  gw.close();
  cs.forEach(c => c.stop());
});

test('GameRelayer ledgerCheck: default OFF unchanged, persistent=true allows CAP=1 coexistence and R on full CAP=1', async () => {
  const mock = mkMockLedger({ startLedger: 5000, lastSid: 50 });
  mock.state.sessions.set(50, { status: ST.OPEN, cap: 1, seats: 1, mode: 1, deadline: 5600, bank: 10_000_000n, bonus: 0n });
  // Default (persistent: false): O refused because session 50 exists; R refused because status is OPEN
  assert.equal(await ledgerCheck({ op: 'O', sid: 51, pay: [] }, mock.tickets), 'a session exists');
  assert.equal(await ledgerCheck({ op: 'R', sid: 50, pay: [4_000_000n] }, mock.tickets), 'sales not closed');
  // Persistent (persistent: true): O allowed for sid 51; R allowed for full CAP=1 sid 50
  assert.equal(await ledgerCheck({ op: 'O', sid: 51, pay: [] }, mock.tickets, { persistent: true }), null);
  assert.equal(await ledgerCheck({ op: 'R', sid: 50, pay: [4_000_000n] }, mock.tickets, { persistent: true }), null);
  assert.match(await ledgerCheck({ op: 'R', sid: 50, pay: [20_000_000n] }, mock.tickets, { persistent: true }), /above the session bank/);
});

test('gateway psBroadcast emits guard-snap only from combatOut (no duplicate guard-snap)', async () => {
  const net = new Net({ latency: 2 });
  const mock = mkMockLedger({ startLedger: 6000, lastSid: 60 });
  const { cs } = mkCluster({ net, tickets: mock.tickets, relayer: mock.relayer });
  cs.forEach(c => c.start());
  cs[0].node.becomeLeader(1);
  assert.ok(await until(() => cs.every(c => c.node.leaderId === 0), 3000));
  await cs[0].syncLedger();
  assert.ok(await until(() => mock.state.sessions.has(61), 3000));
  const pk = mkKey();
  const addr = ravens[0];
  mock.buyTicket(61, addr, pk.pub.toString('hex'), 10_000_000n);
  await Promise.all(cs.map(c => c.syncLedger()));
  assert.ok(await until(() => cs.every(c => c.rt.bySid.has(61)), 3000));
  const { gw, attachSocket } = mkFakeGateway(cs[0]);
  const { msgs } = attachSocket(61, addr);
  // Drain any buffered combat messages, then wait for 1 combat snap cycle (~300 ms sim time) and broadcast once
  cs[0].rt.drainCombat();
  const t0 = cs[0].rt.sector.now;
  assert.ok(await until(() => cs[0].rt.sector.now >= t0 + 300, 3000));
  gw.psBroadcast();
  const snaps = msgs.filter(m => m.t === 'guard-snap');
  assert.ok(snaps.length <= 1, 'at most 1 guard-snap per broadcast (no duplicate), got ' + snaps.length);
  gw.close();
  cs.forEach(c => c.stop());
});
