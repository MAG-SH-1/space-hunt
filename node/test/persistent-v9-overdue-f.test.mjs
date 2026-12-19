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

async function untilA(fn, ms) { const end = Date.now() + ms; while (Date.now() < end) { try { if (await fn()) return true; } catch {} await new Promise(r => setTimeout(r, 20)); } return false; }
const subs = (mock, op, sid) => mock.state.submitted.filter(s => Buffer.from(hpVal(s.inv, 'OP'), 'hex').toString('latin1') === op && parseInt(hpVal(s.inv, 'SID'), 16) === sid).length;
async function boot(startLedger, lastSid) {
  const net = new Net({ latency: 2 });
  const mock = mkMockLedger({ startLedger, lastSid });
  const { cs } = mkCluster({ net, tickets: mock.tickets, relayer: mock.relayer });
  cs.forEach(c => c.start()); cs[0].node.becomeLeader(1);
  assert.ok(await until(() => cs.every(c => c.node.leaderId === 0), 3000));
  return { mock, cs };
}
const syncAll = cs => Promise.all(cs.map(c => c.syncLedger()));
async function seatPlayer(mock, cs, sid, addr, deadline) {
  mock.state.sessions.set(sid, { status: ST.OPEN, cap: 1, seats: 0, mode: 1, deadline: null, bank: 0n, bonus: 0n });
  mock.state.lastSid = Math.max(mock.state.lastSid, sid);
  const pk = mkKey(); mock.buyTicket(sid, addr, pk.pub.toString('hex'), 10_000_000n, deadline);
  await syncAll(cs);
  assert.ok(await until(() => cs.every(c => c.rt.sector.players.has(addr)), 3000), 'player seated');
  return pk;
}

test('v9 overdue F: older sid (< lastSid) past deadline with a seat still in play is expired and refunded by F (sid 132 case)', async () => {
  const { mock, cs } = await boot(2900, 131);
  try {
    const addr = ravens[3];
    await seatPlayer(mock, cs, 132, addr, 3000);
    mock.state.sessions.set(133, { status: ST.OPEN, cap: 1, seats: 0, mode: 1, deadline: null, bank: 0n, bonus: 0n }); mock.state.lastSid = 133;
    await syncAll(cs);
    assert.equal(subs(mock, 'F', 132), 0, 'no F before deadline');
    mock.state.ledger = 3010;   // +10 past deadline, lastSid already 133
    assert.ok(await untilA(async () => { await syncAll(cs); return !mock.state.sessions.has(132); }, 5000), 'F landed for 132');
    assert.ok(await untilA(async () => { await syncAll(cs); return cs[0].rt.payouts.bySid.get(132).state === 'refunded-F'; }, 4000), 'refunded-F');
    assert.ok(await until(() => cs.every(c => !c.rt.sector.players.has(addr)), 3000), 'seat ended on every node');
    assert.equal(subs(mock, 'F', 132), 1, 'exactly one F'); assert.equal(subs(mock, 'R', 132), 0, 'no R');
    assert.ok(mock.state.sessions.has(133), 'sales session 133 untouched');
    const h = cs.map(c => c.engine.hash(c.node.world)); await until(() => new Set(cs.map(c => c.engine.hash(c.node.world))).size === 1, 2000);
    for (let i = 0; i < 5; i++) await syncAll(cs);
    assert.equal(subs(mock, 'F', 132), 1, 'never retried after refund');
  } finally { cs.forEach(c => c.stop()); }
});

test('v9 overdue F: an active non-overdue seat is never refunded or kicked', async () => {
  const { mock, cs } = await boot(2900, 40);
  try {
    const addr = ravens[4];
    await seatPlayer(mock, cs, 41, addr, 3500);
    for (let l = 2900; l <= 3500; l += 100) { mock.state.ledger = l; await syncAll(cs); }
    await new Promise(r => setTimeout(r, 200));
    assert.equal(subs(mock, 'F', 41), 0); assert.ok(cs.every(c => c.rt.sector.players.has(addr)), 'still playing');
    assert.equal(cs[0].rt.payouts.bySid.has(41), false, 'no plan');
  } finally { cs.forEach(c => c.stop()); }
});

test('v9 overdue F: a session already settled by R is never F-refunded; overdue unseated ticket never enters', async () => {
  const { mock, cs } = await boot(2900, 50);
  try {
    const addr = ravens[5];
    const pk = await seatPlayer(mock, cs, 51, addr, 3000);
    for (const c of cs) c.rt.sector.players.get(addr).balance = 3;
    const exitMsg = { t: 'ps', k: 'exit' };
    cs[0].pushInput([addr, exitMsg, edSign(null, huntInputDigest(51, [addr, exitMsg]), pk.priv).toString('hex')]);
    assert.ok(await untilA(async () => { await syncAll(cs); return cs[0].rt.payouts.bySid.get(51) && cs[0].rt.payouts.bySid.get(51).state === 'settled'; }, 5000), 'R settled');
    mock.state.ledger = 3100; for (let i = 0; i < 5; i++) await syncAll(cs);
    assert.equal(subs(mock, 'F', 51), 0, 'no F after R'); assert.equal(subs(mock, 'R', 51) >= 1, true);
    // ticket bought into a session whose deadline is already long past: never seated, refunded by F
    mock.state.sessions.set(52, { status: ST.OPEN, cap: 1, seats: 0, mode: 1, deadline: null, bank: 0n, bonus: 0n }); mock.state.lastSid = 52;
    mock.buyTicket(52, ravens[6], mkKey().pub.toString('hex'), 10_000_000n, 3050);
    assert.ok(await untilA(async () => { await syncAll(cs); return !mock.state.sessions.has(52); }, 5000), 'F for 52');
    await new Promise(r => setTimeout(r, 200)); assert.ok(cs.every(c => !c.rt.sector.players.has(ravens[6])), 'never entered');
    assert.equal(subs(mock, 'F', 52), 1);
  } finally { cs.forEach(c => c.stop()); }
});
