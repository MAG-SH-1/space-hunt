// t3043 Item 4 (node v11): comprehensive unit & integration tests for all 4 fixes + settings v102 draft
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { Net } from '../src/net.mjs';
import { PersistentCluster } from '../src/persistent-cluster.mjs';
import { PerExitPayouts } from '../src/persistent-payout.mjs';
import { LeaseOps, ACTIVATE_DROPS, NON_ROSTER_TOPUP_CAP_XAH } from '../src/lease-ops.mjs';
import { RosterAuto } from '../src/roster-auto.mjs';
import { ST } from '../src/tickets.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
import { mkKey, until } from './harness.mjs';

const sm = JSON.parse(readFileSync(new URL('../game/live/3d/fixtures/starmap-active.json', import.meta.url)));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const POOL_BUF = accountIdOf(POOL);
const RELAYER_ADDR = 'rRelayer11111111111111111111111111';

const hpVal = (tx, name) => {
  const hexName = Buffer.from(name).toString('hex').toUpperCase();
  const h = (tx.HookParameters || []).find(x => x.HookParameter.HookParameterName.toUpperCase() === hexName);
  return h ? h.HookParameter.HookParameterValue : null;
};

const mkEdKey = () => {
  const k = generateKeyPairSync('ed25519');
  const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]);
  return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() };
};

function mkPsMock({ startLedger = 2000, lastSid = 140, keepSessionOnF = false } = {}) {
  const state = {
    ledger: startLedger,
    lastSid,
    sessions: new Map(),
    seats: new Map(),
    keys: new Map(),
    txs: [],
    submitted: [],
    failF: false,
  };
  let seq = 1;
  const tickets = {
    pool: POOL_BUF,
    poolAddress: POOL,
    async opsView() {
      return { ledger: state.ledger, lastSid: state.lastSid, last: state.sessions.get(state.lastSid) || null, G: 100_000_000n, winHook: true };
    },
    async session(sid) { return state.sessions.get(sid) || null; },
    async seats(sid) { return state.seats.get(sid) || []; },
    async poolTxs() { return state.txs.slice(); },
    async sessionKeys(sid) { return state.keys.get(sid) || {}; },
  };
  const makeRelayer = (tag = 'R') => ({
    address: RELAYER_ADDR,
    async prepare(inv) {
      const hash = (tag + String(seq++).padStart(63, '0')).toUpperCase().slice(0, 64);
      return { inv, hash, blob: 'MOCK' };
    },
    async submit(signed) {
      const inv = signed.inv;
      const op = Buffer.from(hpVal(inv, 'OP'), 'hex').toString('latin1');
      const sid = parseInt(hpVal(inv, 'SID'), 16);
      const sigs = (inv.HookParameters || []).filter(x => /^S[0-4]$/.test(Buffer.from(x.HookParameter.HookParameterName, 'hex').toString('latin1')));
      state.submitted.push({ tag, op, sid, sigs: sigs.length, hash: signed.hash });
      if (op === 'F') {
        assert.equal(sigs.length, 0, 'F must be unsigned');
        if (state.failF) return { submitted: false, ok: false, refused: 'mock-f-fail', hash: signed.hash };
        if (!state.sessions.has(sid)) return { submitted: false, ok: false, refused: 'no-session', hash: signed.hash };
        if (!keepSessionOnF) state.sessions.delete(sid);
        state.txs.push({ TransactionType: 'Invoke', Account: RELAYER_ADDR, Destination: POOL, HookParameters: inv.HookParameters, hash: signed.hash, ledger_index: state.ledger });
        return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: signed.hash };
      }
      return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: signed.hash };
    },
  });
  const addPaidSession = (sid, addr, deadline, drops = 10_000_000n) => {
    state.sessions.set(sid, { status: ST.OPEN, cap: 1, seats: 1, mode: 1, deadline, bank: drops, bonus: 0n });
    state.seats.set(sid, [{ idx: 0, address: addr, drops: drops.toString() }]);
    state.keys.set(sid, { [addr]: 'ED' + '11'.repeat(32) });
    if (sid > state.lastSid) state.lastSid = sid;
  };
  return { state, tickets, makeRelayer, addPaidSession };
}

// ================= FIX 1: No-quorum permissionless F fallback =================

test('Fix 1a: lone surviving node (no quorum) submits unsigned F for expired OPEN session', async () => {
  const { state, tickets, makeRelayer, addPaidSession } = mkPsMock({ startLedger: 2500, lastSid: 140 });
  addPaidSession(139, 'rPlayerOne111111111111111111111111', 2400); // overdue (2500 > 2400 + 4)
  const net = new Net();
  const keys = [0, 1, 2, 3, 4].map(() => mkKey());
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  const pc = new PersistentCluster({
    id: 0, ids: [0, 1, 2, 3, 4], key: keys[0], keyIndex: 0, roster, quorum: 3, mesh: net, starmap: sm,
    payouts: new PerExitPayouts({ pool: POOL_BUF, poolAddress: POOL, relayer: RELAYER_ADDR, networkId: 21337 }),
    tickets, relayer: makeRelayer('N0'), pool: POOL_BUF, poolAddress: POOL, resendMs: 500,
    timing: { tickMs: 10, hbMs: 25, electMs: 100, resumeDelayMs: 50, batchTicks: 2 },
  });
  pc.noQuorumGraceMs = 0; // immediate no-quorum check in unit test
  assert.equal(pc.isLeader(), false);
  assert.equal(pc.noQuorum(), true);

  await pc.syncLedger();
  const fTxs = state.submitted.filter(x => x.op === 'F' && x.sid === 139);
  assert.equal(fTxs.length, 1, 'lone survivor submitted unsigned F');
  assert.equal(fTxs[0].sigs, 0, 'F is unsigned');
  assert.equal(state.sessions.has(139), false, 'session removed on ledger');
  pc.stop();
});

test('Fix 1b: idempotency & dedupe prevent duplicate F spam across repeated syncLedger calls', async () => {
  const { state, tickets, makeRelayer, addPaidSession } = mkPsMock({ startLedger: 2500, lastSid: 140, keepSessionOnF: true });
  addPaidSession(139, 'rPlayerOne111111111111111111111111', 2400);
  const net = new Net();
  const keys = [0, 1, 2, 3, 4].map(() => mkKey());
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  const pc = new PersistentCluster({
    id: 0, ids: [0, 1, 2, 3, 4], key: keys[0], keyIndex: 0, roster, quorum: 3, mesh: net, starmap: sm,
    payouts: new PerExitPayouts({ pool: POOL_BUF, poolAddress: POOL, relayer: RELAYER_ADDR, networkId: 21337 }),
    tickets, relayer: makeRelayer('N0'), pool: POOL_BUF, poolAddress: POOL, resendMs: 10_000,
    timing: { tickMs: 10, hbMs: 25, electMs: 100, resumeDelayMs: 50, batchTicks: 2 },
  });
  pc.noQuorumGraceMs = 0;

  await pc.syncLedger();
  await pc.syncLedger();
  await pc.syncLedger();
  const fTxs = state.submitted.filter(x => x.op === 'F' && x.sid === 139);
  assert.equal(fTxs.length, 1, 'only 1 F submitted despite 3 syncLedger calls');
  pc.stop();
});

test('Fix 1c: 2 survivors use deterministic rank stagger (rank-1 defers, then takes over if rank-0 fails)', async () => {
  const { state, tickets, makeRelayer, addPaidSession } = mkPsMock({ startLedger: 2500, lastSid: 140 });
  addPaidSession(139, 'rPlayerOne111111111111111111111111', 2400);
  const net = new Net();
  const keys = [0, 1, 2, 3, 4].map(() => mkKey());
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  const mkNode = (id, tag) => {
    const pc = new PersistentCluster({
      id, ids: [0, 1, 2, 3, 4], key: keys[id], keyIndex: id, roster, quorum: 3, mesh: net, starmap: sm,
      payouts: new PerExitPayouts({ pool: POOL_BUF, poolAddress: POOL, relayer: RELAYER_ADDR, networkId: 21337 }),
      tickets, relayer: makeRelayer(tag), pool: POOL_BUF, poolAddress: POOL, resendMs: 200,
      timing: { tickMs: 10, hbMs: 25, electMs: 200, resumeDelayMs: 50, batchTicks: 2 },
    });
    pc.noQuorumGraceMs = 0;
    return pc;
  };
  const n0 = mkNode(0, 'N0');
  const n1 = mkNode(1, 'N1');
  // Both see each other alive (2 < quorum 3)
  const now = Date.now();
  n0.node.lastSeen.set(1, now);
  n1.node.lastSeen.set(0, now);

  // Rank-1 (n1) checks first: must defer for resendMs
  await n1.syncLedger();
  assert.equal(state.submitted.length, 0, 'rank-1 defers before resendMs');

  // Simulate rank-0 failing, then after resendMs rank-1 takes over
  state.failF = true;
  await n0.syncLedger();
  assert.equal(state.submitted.filter(x => x.tag === 'N0').length, 1, 'rank-0 attempted immediately');
  state.failF = false;
  // Advance first-seen timestamp on n1 past resendMs
  n1.noQuorumSeen.set(139, Date.now() - 250);
  await n1.syncLedger();
  const n1F = state.submitted.filter(x => x.tag === 'N1' && x.op === 'F');
  assert.equal(n1F.length, 1, 'rank-1 took over after resendMs');
  assert.equal(state.sessions.has(139), false);
  n0.stop(); n1.stop();
});

test('Fix 1d: non-overdue OPEN session is NEVER F-refunded in no-quorum mode', async () => {
  const { state, tickets, makeRelayer, addPaidSession } = mkPsMock({ startLedger: 2500, lastSid: 140 });
  addPaidSession(140, 'rPlayerOne111111111111111111111111', 2500); // not past deadline + grace (4)
  const net = new Net();
  const keys = [0, 1, 2, 3, 4].map(() => mkKey());
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  const pc = new PersistentCluster({
    id: 0, ids: [0, 1, 2, 3, 4], key: keys[0], keyIndex: 0, roster, quorum: 3, mesh: net, starmap: sm,
    payouts: new PerExitPayouts({ pool: POOL_BUF, poolAddress: POOL, relayer: RELAYER_ADDR, networkId: 21337 }),
    tickets, relayer: makeRelayer('N0'), pool: POOL_BUF, poolAddress: POOL, resendMs: 500,
    timing: { tickMs: 10, hbMs: 25, electMs: 100, resumeDelayMs: 50, batchTicks: 2 },
  });
  pc.noQuorumGraceMs = 0;
  await pc.syncLedger();
  assert.equal(state.submitted.length, 0, 'non-overdue session untouched');
  assert.equal(state.sessions.has(140), true);
  pc.stop();
});

test('Fix 1e: healthy quorum follower does NOT fire no-quorum fallback', async () => {
  const { state, tickets, makeRelayer, addPaidSession } = mkPsMock({ startLedger: 2500, lastSid: 140 });
  addPaidSession(139, 'rPlayerOne111111111111111111111111', 2400);
  const net = new Net();
  const keys = [0, 1, 2, 3, 4].map(() => mkKey());
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  const follower = new PersistentCluster({
    id: 1, ids: [0, 1, 2, 3, 4], key: keys[1], keyIndex: 1, roster, quorum: 3, mesh: net, starmap: sm,
    payouts: new PerExitPayouts({ pool: POOL_BUF, poolAddress: POOL, relayer: RELAYER_ADDR, networkId: 21337 }),
    tickets, relayer: makeRelayer('N1'), pool: POOL_BUF, poolAddress: POOL, resendMs: 500,
    timing: { tickMs: 10, hbMs: 25, electMs: 500, resumeDelayMs: 50, batchTicks: 2 },
  });
  follower.noQuorumGraceMs = 0;
  // Simulate healthy leader 0 + 3 peers alive
  const now = Date.now();
  follower.node.leaderId = 0;
  follower.node.lastSeen.set(0, now);
  follower.node.lastSeen.set(2, now);
  assert.equal(follower.noQuorum(), false, 'healthy quorum -> noQuorum false');
  await follower.syncLedger();
  assert.equal(state.submitted.length, 0, 'follower never submits F when quorum healthy');
  follower.stop();
});

// ================= FIX 2: DEATH during leaseHold() =================

function mkRosterAutoEnv({ idle = false, leaseHold = false, busy = false, takeover = false } = {}) {
  const keys = [0, 1, 2].map(() => mkEdKey());
  const now = 900_000_000;
  const submitted = [];
  const snap = {
    now, E: 31, bctr: 1, sba: 3600, dth: { grc: 21600, flg: 3 },
    roster: takeover
      ? [{ slot: 0, pubHex: keys[0].pubHex, lv: now - 50000, dead: true, why: 'burned' }]
      : [
          { slot: 0, pubHex: keys[0].pubHex, lv: now - 10, dead: false, why: '' },
          { slot: 1, pubHex: keys[1].pubHex, lv: now - 50000, dead: true, why: 'burned' },
        ],
    standby: takeover ? [{ sslot: 0, pubHex: keys[2].pubHex, at: now - 7200, dead: false }] : [],
    pending: [],
    rows: [],
    binding: () => ({ lid: null, src: 'none' }),
    tok: async () => null,
  };
  const chain = {
    snapshot: async () => snap,
    domain: async () => null,
    txResult: async () => null,
    ledgerIndex: async () => 1000,
    balance: async () => 20_000_000,
  };
  const relayer = {
    address: addressOfPub(keys[takeover ? 2 : 0].pubHex),
    prepare: async inv => ({ tx: { ...inv, Fee: '12', LastLedgerSequence: 1050 }, hash: 'AABB'.repeat(16) }),
    submit: async sg => { submitted.push(sg); return { submitted: true, engine_result: 'tesSUCCESS', hash: sg.hash }; },
  };
  const meKey = keys[takeover ? 2 : 0];
  const ra = new RosterAuto({
    id: takeover ? 2 : 0,
    key: meKey,
    pool: POOL,
    relayer,
    chain,
    order: async () => [0, 1, 2],
    allIds: () => [0, 1, 2],
    live: () => [takeover ? 2 : 0],
    idle: () => idle,
    leaseHold: () => leaseHold,
    busy: () => busy,
    policy: { file: null, confirmReads: 1, fallbackMs: 0, minorityDelayMs: 0, liveHoldMs: 0 },
  });
  return { ra, submitted };
}

test('Fix 2a: normal active hunt (idle=false, leaseHold=false) defers DEATH', async () => {
  const { ra, submitted } = mkRosterAutoEnv({ idle: false, leaseHold: false });
  const r = await ra.step();
  assert.equal(submitted.length, 0, 'DEATH deferred during normal active hunt');
  assert.match(r[0].skip, /epoch bump deferred/);
});

test('Fix 2b: frozen session under leaseHold (idle=false, leaseHold=true) allows DEATH', async () => {
  const { ra, submitted } = mkRosterAutoEnv({ idle: false, leaseHold: true, busy: false });
  const r = await ra.step();
  assert.equal(submitted.length, 1, 'DEATH submitted despite stale non-idle state under leaseHold');
  assert.equal(r[0].op, 'D');
  assert.equal(r[0].submitted, true);
});

test('Fix 2c: busy=true still defers DEATH even under leaseHold', async () => {
  const { ra, submitted } = mkRosterAutoEnv({ idle: false, leaseHold: true, busy: true });
  const r = await ra.step();
  assert.equal(submitted.length, 0, 'busy lease-ops proposal still blocks DEATH');
  assert.match(r[0].skip, /epoch bump deferred/);
});

test('Fix 2d: TAKEOVER (O) still respects idle() even when leaseHold=true', async () => {
  const { ra, submitted } = mkRosterAutoEnv({ idle: false, leaseHold: true, takeover: true });
  const r = await ra.step();
  assert.equal(submitted.length, 0, 'TAKEOVER is not bypassed by leaseHold');
  assert.match(r[0].skip, /epoch bump deferred/);
});

test('Fix 2e: node-main.mjs wires leaseHold into RosterAuto', () => {
  const src = readFileSync(new URL('../scripts/node-main.mjs', import.meta.url), 'utf8');
  assert.match(src, /new RosterAuto\(\{[\s\S]*?leaseHold:\s*\(\)\s*=>/, 'node-main wires leaseHold callback');
});

// ================= FIX 3: Emergency top-up settings & 2 XAH mass-outage activation =================

function mkLeaseOpsCluster({ nNodes = 9, rosterIdx = [0, 1, 2, 3, 4], liveIdx = [0, 1, 2, 3, 4, 5], rowsCount = 9, bal = [], policy = {}, degraded = false } = {}) {
  const KEYS = Array.from({ length: nNodes }, () => mkEdKey());
  const net = new Net();
  const balances = Object.fromEntries(KEYS.map((k, i) => [addressOfPub(k.pubHex), (bal[i] ?? 30) * 1e6]));
  const rows = Array.from({ length: rowsCount }, (_, i) => ({
    row: i, lid: createHash('sha256').update('L' + i).digest('hex').toUpperCase(),
    host20: Buffer.from(accountIdOf(addressOfPub(KEYS[i % KEYS.length].pubHex))).toString('hex').toUpperCase(),
    domain: 'h' + i,
  }));
  const roster = {
    N: rosterIdx.length, M: Math.min(3, Math.max(1, Math.floor(rosterIdx.length / 2) + 1)), E: 31,
    keys: rosterIdx.map((idx, slot) => ({ slot, pubHex: KEYS[idx].pubHex })),
    standby: [], pending: [],
  };
  const chain = {
    roster: async () => roster,
    table: async () => rows,
    token: async lid => rows.some(r => r.lid === lid) ? { Owner: POOL } : null,
    xahBalance: async a => balances[a] ?? 0,
    hostDomain: async h20 => (rows.find(r => r.host20 === h20) || {}).domain || null,
    now: async () => Math.floor(Date.now() / 1000) - 946684800,
    hostCheck: async () => ({ why: 'STUB_HOSTCHECK' }),
    hookParams: async () => ({ MXN: 9, PPC: 0.022 }),
  };
  const peers = KEYS.map((k, i) => ({ id: i, host: 'h' + i, port: 4000 + i, pub: k.pubHex }));
  const acts = [];
  const relayer = {
    address: addressOfPub(KEYS[0].pubHex),
    activate: async (d, amt) => {
      const drops = amt === undefined ? ACTIVATE_DROPS : Number(amt);
      acts.push({ d, drops, xah: drops / 1e6 });
      balances[d] = (balances[d] || 0) + drops;
      balances[addressOfPub(KEYS[0].pubHex)] -= drops;
      return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: 'ACT' + acts.length };
    },
  };
  const lo = new LeaseOps({
    id: 0, key: KEYS[0], net, peers, chain, relayer, pool: POOL,
    policy: {
      target: 7, maxNodes: 7, standby: 2, spare: 2, leaseRows: 9, autoReplace: true, maxAcquirePerDay: 4, maxReplacePerDay: 6,
      coordMinDrops: 3e6, topUpPayerSpareDrops: 2.5e6, topUpFile: null,
      topUpToDrops: 20e6, topUpBelowDrops: 6e6, topUpMaxPerDay: 18, topUpMaxDropsPerDay: 80e6,
      ...policy,
    },
    settings: { v: 102, peers, candidates: [] },
  });
  lo.live = () => liveIdx;
  lo.liveSince = new Map(liveIdx.map(i => [i, Date.now() - 3600_000]));
  lo.lastTable = rows;
  if (degraded) lo.degr = { degraded: true };
  return { lo, roster, acts, KEYS, rows, balances };
}

test('Fix 3a: normal operation (not mass outage) uses NON_ROSTER_TOPUP_CAP_XAH (5 XAH)', async () => {
  const { lo, roster, acts } = mkLeaseOpsCluster({
    nNodes: 6, rosterIdx: [0, 1, 2, 3, 4], liveIdx: [0, 1, 2, 3, 4, 5], rowsCount: 9,
    bal: [30, 30, 30, 30, 30, 0], degraded: false,
  });
  await lo.topUpNonRoster(roster);
  assert.equal(acts.length, 1);
  assert.equal(acts[0].xah, NON_ROSTER_TOPUP_CAP_XAH, 'normal non-roster top-up stays 5 XAH');
});

test('Fix 3b: mass-outage survivor mode uses 2 XAH (ACTIVATE_DROPS) non-roster activation', async () => {
  const { lo, roster, acts } = mkLeaseOpsCluster({
    nNodes: 6, rosterIdx: [0], liveIdx: [0, 1, 2, 3, 4, 5], rowsCount: 2,
    bal: [50, 0, 0, 0, 0, 0], degraded: true,
  });
  await lo.topUpNonRoster(roster);
  assert.equal(acts.length, 1);
  assert.equal(acts[0].drops, ACTIVATE_DROPS, 'mass-outage survivor top-up uses 2 XAH');
});

test('Fix 3c: mass-outage via lostSlots >= 3 (even before degraded) uses 2 XAH activation', async () => {
  const { lo, roster, acts } = mkLeaseOpsCluster({
    nNodes: 6, rosterIdx: [0, 1, 2, 3, 4], liveIdx: [0, 1, 2, 3, 4, 5], rowsCount: 5, // 9 - 5 = 4 lost slots >= 3
    bal: [50, 30, 30, 30, 30, 0], degraded: false,
  });
  lo.leaseOk = async () => true;
  await lo.topUpNonRoster(roster);
  assert.equal(acts.length, 1);
  assert.equal(acts[0].drops, ACTIVATE_DROPS, 'lostSlots >= 3 triggers 2 XAH activation');
});

test('Fix 3d: raised daily caps (18/day, 80 XAH/day) allow 16+ activations in 24h', async () => {
  const nNodes = 20;
  const bal = [55, ...Array(nNodes - 1).fill(0)];
  const { lo, roster, acts } = mkLeaseOpsCluster({
    nNodes, rosterIdx: [0], liveIdx: Array.from({ length: nNodes }, (_, i) => i), rowsCount: 1,
    bal, degraded: true,
    policy: { topUpMaxPerDay: 18, topUpMaxDropsPerDay: 80e6 },
  });
  // Make leaseOk pass for all non-roster peers in this unit test
  lo.leaseOk = async () => true;
  for (let i = 0; i < 19; i++) await lo.topUpNonRoster(roster);
  assert.equal(acts.length, 18, 'funded 18 new nodes in 24h (capped at topUpMaxPerDay=18)');
  assert.ok(acts.every(a => a.drops === ACTIVATE_DROPS), 'all 18 activations were 2 XAH (36 XAH total)');
});

test('Fix 3e: settings-v102-item4-draft.json schema & invariants', () => {
  const s = JSON.parse(readFileSync('/workspace/sh-evr/t3043-item4-v11/settings-v102-item4-draft.json', 'utf8'));
  assert.equal(s.v, 102);
  assert.equal(s.game.persistentSector, true);
  assert.equal('winHookHash' in s.ops, false, 'no ops.winHookHash');
  assert.equal(s.peers.length, 8, '8 peers without n34');
  assert.equal(s.peers.some(p => p.id === 34), false, 'n34 not in peers');
  assert.ok(s.ops.abandonLids.includes('FAF417DE'), 'n21 FAF417DE in abandonLids');
  assert.equal(s.ops.topUpMaxPerDay, 18);
  assert.equal(s.ops.topUpMaxDropsPerDay, 80_000_000);
});

// ================= FIX 4: Replacement burst cap (replHardCap) =================

test('Fix 4a/4b/4c: replHardCap returns 9 when lostSlots=0, 18 when lostSlots>0, and respects policy cap', () => {
  const { lo } = mkLeaseOpsCluster({ rowsCount: 9 });
  assert.equal(lo.maxLeases(), 9);
  assert.equal(lo.replHardCap(0), 9, 'normal cap preserved when lostSlots === 0');
  assert.equal(lo.replHardCap(), 9, 'default (0) preserves normal cap');
  assert.equal(lo.replHardCap(1), 18, 'burst cap 2 * maxLeases (18) when lostSlots > 0');
  assert.equal(lo.replHardCap(7), 18, 'burst cap 18 for 7 lost slots');

  lo.policy.replHardCap = 12;
  assert.equal(lo.replHardCap(0), 9, 'policy 12 still bounded by 9 when lost=0');
  assert.equal(lo.replHardCap(2), 12, 'policy 12 caps burst at 12 when lost>0');
  lo.policy.replHardCap = 99;
  assert.equal(lo.replHardCap(2), 18, 'policy 99 clamped to 2 * maxLeases (18)');
});

test('Fix 4d: budget.allowedFor allows 10th-18th lost-slot replacement (2nd mass failure) and stops at 18/18', () => {
  const { lo } = mkLeaseOpsCluster({ rowsCount: 7 });
  const now = Date.now(), H = 3600_000;
  // Exhaust normal daily repl budget (6)
  lo.budget.log.repl = Array.from({ length: 6 }, (_, i) => now - 3 * H - i);
  // Already used 9 lost-slot replacements in 24h (1st mass failure)
  lo.budget.log.exempt = Array.from({ length: 9 }, (_, i) => now - 3 * H - i);

  const ok10 = lo.budget.allowedFor('repl', { lost: 2, hardCap: lo.replHardCap(2), now });
  assert.equal(ok10.ok, true, '10th lost-slot replacement allowed under burst cap 18');
  assert.equal(ok10.via, 'lost-slot');

  // Fill up to 18 exempt replacements
  lo.budget.log.exempt = Array.from({ length: 18 }, (_, i) => now - 3 * H - i);
  const stop19 = lo.budget.allowedFor('repl', { lost: 2, hardCap: lo.replHardCap(2), now });
  assert.equal(stop19.ok, false, '19th lost-slot replacement refused at 18/18');
  assert.match(stop19.why, /hard cap 18\/18/);
});

test('Fix 4e: signer check(A) allows up to 10 + 18 = 28 signed when lostSlots > 0, refuses at 28', async () => {
  const { lo } = mkLeaseOpsCluster({ rowsCount: 7 }); // 2 lost slots
  const now = await lo.chain.now();
  const hostAddr = addressOfPub(mkEdKey().pubHex);
  const mkB = () => ({ host: hostAddr, lxp: now + 600, p: {} });

  // 19 signed (would have been blocked under old cap 9) -> now allowed past limit gate to hostCheck
  lo.acqLog = Array.from({ length: 19 }, (_, i) => Date.now() - 4 * 3600_000 - i);
  const r19 = await lo.check('A', mkB());
  assert.equal(r19.why, 'STUB_HOSTCHECK', '19 signed allowed past burst cap 18');

  // 28 signed (4 + 6 + 18) -> refused with hard cap 18
  lo.acqLog = Array.from({ length: 28 }, (_, i) => Date.now() - 4 * 3600_000 - i);
  const r28 = await lo.check('A', mkB());
  assert.match(r28.why || '', /acquire\+replace limit per 24h reached .*hard cap 18/);
});
