import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { LeaseOps } from '../src/lease-ops.mjs';
import { LeaseWatch } from '../src/lease-watch.mjs';
import { healthRpcBad, rpcDoomPolicy, acqCap } from '../src/selfheal-policy.mjs';
import * as BL from '../src/bootstrap-lease.mjs';
import { addressOfId, addressOfPub } from '../src/xahau.mjs';

const H = 3600;
const POOL_HEX = '11'.repeat(20);
const POOL_ADDR = addressOfId(Buffer.from(POOL_HEX, 'hex'));
const LID = i => (0xB0 + i).toString(16).toUpperCase().padStart(2, '0') + '00'.repeat(31);
const H20 = i => (0x20 + i).toString(16).toUpperCase().padStart(2, '0') + 'AA'.repeat(19);
const URI_OK = Buffer.from('evrleaseL' + '0'.repeat(50), 'utf8').toString('base64');

function mkKey() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pubHex = Buffer.concat([Buffer.from([0xED]), Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url')]).toString('hex').toUpperCase();
  return { priv: privateKey, pubHex };
}
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const evrUriHex = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex').toUpperCase(); };

class FakeMesh {
  constructor() { this.h = new Map(); this.down = new Set(); }
  onMessage(id, fn) { this.h.set(id, fn); }
  connected(id) { return [...this.h.keys()].filter(x => x !== id && !this.down.has(x)); }
  broadcast(from, m) {
    if (this.down.has(from)) return;
    for (const [id, fn] of this.h) if (id !== from && !this.down.has(id)) queueMicrotask(() => fn(from, m));
  }
  send(from, to, m) {
    if (this.down.has(from) || this.down.has(to)) return;
    const fn = this.h.get(to); if (fn) queueMicrotask(() => fn(from, m));
  }
}

function makeCluster({ n = 7, now = 800_000_000, left = {}, policy = {}, healthByNode = {}, repFn = () => 255, balFn = () => 10_000_000, relayerFail = new Set(), mxn = 9 } = {}) {
  const mesh = new FakeMesh();
  const keys = Array.from({ length: n }, () => mkKey());
  const peers = keys.map((k, i) => ({ id: i, host: 'n' + i + '.example', port: 4430 + i, pub: k.pubHex }));
  const roster = { E: 1, M: 3, N: n, SBA: 3600, keys: keys.map((k, i) => ({ slot: i, pubHex: k.pubHex })), standby: [], pending: [] };
  const table = peers.map((p, i) => ({ row: i, lid: LID(i), host20: H20(i), country: 'DE', at: now - 10 * H }));
  const hz = new Map(table.map((r, i) => [r.lid, now + (left[i] ?? 20 * H)]));
  const domByHost = new Map(table.map((r, i) => [r.host20, peers[i].host]));
  const balByAddr = new Map(peers.map((p, i) => [addressOfPub(p.pub), balFn(i)]));
  const submitted = [];

  const chain = {
    now: async () => now,
    roster: async () => roster,
    table: async () => table.slice(),
    prepaid: async lid => hz.get(lid) || 0,
    hostDomain: async h20 => domByHost.get(h20) || null,
    hostRep: async h20 => repFn(table.findIndex(r => r.host20 === h20)),
    xahBalance: async addr => balByAddr.get(addr) ?? 10_000_000,
    hookParams: async () => ({ MSZ: 3600, AHD: 24 * 3600, MXM: 24, PPC: 0.011, DCP: 50, MXN: mxn }),
    spentToday: async () => 0,
    token: async lid => ({ Owner: POOL_ADDR, URI: Buffer.from('ZXZybGVhc2VM' + 'A'.repeat(68), 'utf8').toString('hex') }),
  };

  chain.token = async () => ({ Owner: POOL_ADDR, URI: evrUriHex(0.001) });

  const probe = async (host, _port) => {
    const p = peers.find(x => x.host === host);
    if (!p) return null;
    const custom = typeof healthByNode === 'function' ? healthByNode(p.id, p) : healthByNode[p.id];
    if (custom === undefined) return { pub: p.pub, rpc: { ok: true, ledger: 20_000_000 } };
    return custom ? { pub: p.pub, ...custom } : null;
  };

  const nodes = peers.map((p, i) => {
    const net = {
      connected: () => mesh.connected(i),
      broadcast: (from, m) => mesh.broadcast(from, m),
      send: (from, to, m) => mesh.send(from, to, m),
      join: (_id, fn) => mesh.onMessage(i, fn),
    };
    const relayer = {
      address: addressOfPub(p.pub),
      prepare: async tx => ({ hash: 'HASH_' + i + '_' + submitted.length, tx }),
      submit: async sg => {
        if (relayerFail.has(i)) return { submitted: false, ok: false, refused: 'relayer: RPC timeout' };
        const lidParam = sg.tx.HookParameters.find(x => x.HookParameter.HookParameterName === '4C4944');
        const momParam = sg.tx.HookParameters.find(x => x.HookParameter.HookParameterName === '4D4F4D');
        const lid = lidParam.HookParameter.HookParameterValue;
        const mom = parseInt(momParam.HookParameter.HookParameterValue, 16);
        hz.set(lid, Math.max(hz.get(lid), now) + mom * 3600);
        submitted.push({ by: i, lid, mom });
        return { submitted: true, ok: true, engine_result: 'tesSUCCESS' };
      },
    };
    const ops = new LeaseOps({
      id: i, key: keys[i], net, peers: peers.map(x => ({ id: x.id, pub: x.pub })), chain, pool: POOL_ADDR,
      relayer, settings: { v: 101, peers }, probe,
      policy: {
        autoReplace: true, renewAtS: 12 * H, momMax: 24, coordMinDrops: 3_000_000,
        degradedCollectMs: 10, collectMs: 10, staleCacheMs: 0, passiveMs: 0, tlsDoom: false,
        rpcProbeMs: 0, rpcDoomChecks: 6, rpcDoomMs: 2 * 3600_000, rpcExitReads: 3, rpcCoordDropChecks: 2,
        ...policy,
      },
      log: () => {},
    });
    return ops;
  });

  async function tickAll() {
    for (const o of nodes) if (!mesh.down.has(o.id)) await o.tick();
    await new Promise(r => setTimeout(r, 40));
  }

  return { mesh, peers, table, hz, chain, nodes, submitted, tickAll, setNow: v => { now = v; } };
}

test('healthRpcBad classifies healthy, n21 broken RPC, n35 brief lag, and unknown payloads', () => {
  assert.equal(healthRpcBad(null), undefined);
  assert.equal(healthRpcBad({ pub: 'AA' }), undefined); // old node without RPC fields -> unknown
  assert.equal(healthRpcBad({ rpc: { ok: true, ledger: 20_000_000 } }, { refLedger: 20_000_026 }), null); // n35: 26 ledgers lag -> healthy
  assert.match(healthRpcBad({ rpc: { ok: true, ledger: 19_999_800 } }, { refLedger: 20_000_000, maxLagLedgers: 100 }), /ledger lag 200/);
  assert.equal(healthRpcBad({ rpc: { ok: false, why: 'ledger stale or null' } }), 'ledger stale or null');
  assert.equal(healthRpcBad({ api: { hunt: { ledger: null } } }), 'hunt ledger null'); // n21 on v9 /health
  assert.equal(healthRpcBad({ api: { hunt: { ledger: 20_000_000 } } }, { refLedger: 20_000_026 }), null);
  assert.match(healthRpcBad({ leaseWatch: { ledgerNow: null, error: 'ETIMEDOUT' } }), /leaseWatch rpc error/);
});

test('E-watchdog: normal healthy coordinator submits E with shift=0 and no takeover', async () => {
  const c = makeCluster({ left: { 2: 11 * H } }); // 1 h past 12 h renewAtS (< 2 h)
  await c.tickAll();
  assert.equal(c.submitted.length, 1);
  assert.equal(c.submitted[0].by, 0);
  assert.equal(c.nodes[0].lastShift, 0);
  assert.equal(c.nodes[0].extWatchdogStatus().takeover, false);
});

test('E-watchdog: >2 h overdue triggers deterministic backup takeover even if renewStaleS=0, no double submit', async () => {
  // Primary node 0 has renewStaleS=0 (disabled), lease 2 is 2.5 h past 12 h mark (left = 9.5 h)
  const c = makeCluster({ left: { 2: 9.5 * H }, policy: { renewStaleS: 0, extWatchdogS: 2 * H } });
  const renewers = await Promise.all(c.nodes.map(o => o.extCoordId()));
  assert.deepEqual(renewers, [1, 1, 1, 1, 1, 1, 1], 'all 7 nodes deterministically agree on backup node 1');
  const wd = c.nodes[1].extWatchdogStatus();
  assert.equal(wd.takeover, true);
  assert.equal(wd.overdue.length, 1);
  assert.equal(wd.overdue[0].lid, LID(2).slice(0, 8));

  // LeaseWatch emits EXTEND_WATCHDOG alert
  const lw = new LeaseWatch({ chain: c.chain, ops: c.nodes[1], policy: { renewAtS: 12 * H } });
  const st = await lw.update();
  assert.ok(st.alerts.includes('EXTEND_WATCHDOG:' + LID(2).slice(0, 8)), 'EXTEND_WATCHDOG alert emitted');

  // Tick all nodes: backup node 1 submits E exactly ONCE (no duplicate from node 0 or others)
  await c.tickAll();
  assert.equal(c.submitted.length, 1);
  assert.equal(c.submitted[0].by, 1);
  assert.equal(c.submitted[0].lid, LID(2));
});

test('E-watchdog: broken-RPC primary (n21-class) is dropped from coordSeq after 2 probes, healthy backup takes over immediately', async () => {
  let probeN = 0;
  const c = makeCluster({
    left: { 3: 11.5 * H },
    healthByNode: id => id === 0 ? { api: { hunt: { ledger: null } } } : { api: { hunt: { ledger: 20_000_000 } } },
  });
  // Run 2 rpcScans (simulating 2 probes spaced by probeMs)
  const realNow = Date.now;
  let fakeMs = realNow();
  Date.now = () => fakeMs;
  try {
    for (let k = 0; k < 2; k++) {
      fakeMs += 6 * 60_000;
      for (const o of c.nodes) { o.rpcCache = null; await o.rpcScan(); }
      probeN++;
    }
    const coords = await Promise.all(c.nodes.slice(1).map(o => o.extCoordId()));
    assert.deepEqual(coords, [1, 1, 1, 1, 1, 1], 'all healthy nodes bypass RPC-broken node 0 -> node 1');
    await c.tickAll();
    assert.equal(c.submitted.length, 1);
    assert.equal(c.submitted[0].by, 1);
  } finally {
    Date.now = realNow;
  }
});

test('Sick-RPC auto-quarantine (n21-class): sustained >= 2 h broken RPC dooms node, stops E, signers refuse E, LeaseWatch alerts, recovery un-dooms', async () => {
  let n21Broken = true;
  const c = makeCluster({
    left: { 4: 11 * H }, // node 4 = n21-class: due for extend, online on mesh, rep 255
    healthByNode: id => (id === 4 && n21Broken)
      ? { api: { hunt: { ledger: null } } }
      : { api: { hunt: { ledger: 20_000_000 } } },
  });

  const realNow = Date.now;
  let fakeMs = realNow();
  Date.now = () => fakeMs;
  try {
    // 5 probes over 25 min -> NOT doomed yet (< 6 checks and < 2 h)
    for (let k = 0; k < 5; k++) {
      fakeMs += 5 * 60_000;
      for (const o of c.nodes) { o.rpcCache = null; await o.rpcScan(); }
    }
    assert.equal(c.nodes[0].doomedLids(false).has(LID(4)), false, 'not doomed before 2 h holdMs');

    // Advance past 2 h and run 6th probe -> ARMED as RPC-doomed!
    fakeMs += 2 * 3600_000;
    for (const o of c.nodes) { o.rpcCache = null; await o.rpcScan(); }
    assert.equal(c.nodes[0].doomedLids(false).has(LID(4)), true, 'armed as RPC-doomed after 6 reads over >= 2 h');

    // staleShift ignores RPC-doomed lease (no renewer thrash)
    c.hz.set(LID(4), 800_000_000 + 8 * H); // 4 h past renewAtS
    assert.equal(await c.nodes[0].staleShift(), 0, 'staleShift ignores RPC-doomed lease');

    // Coordinator does NOT extend LID(4), and signers refuse E for LID(4)
    await c.tickAll();
    assert.equal(c.submitted.filter(x => x.lid === LID(4)).length, 0, 'RPC-doomed node 4 is NOT extended');
    const chk = await c.nodes[1].check('E', { lid: LID(4), mom: 12, lxp: 800_000_300, hz: c.hz.get(LID(4)) });
    assert.match(chk.why, /doomed/, 'signer refuses E for RPC-doomed lease');

    // LeaseWatch emits NODE_RPC_DOOMED:4 and selfhealStatus exposes rpc
    const lw = new LeaseWatch({ chain: c.chain, ops: c.nodes[0], policy: { renewAtS: 12 * H } });
    const st = await lw.update();
    assert.ok(st.alerts.includes('NODE_RPC_DOOMED:4'));
    assert.equal(c.nodes[0].selfhealStatus().rpc.find(x => x.node === 4).doomed, true);

    // Recovery before lapse: 2 healthy reads still doomed, 3rd healthy read clears doom!
    n21Broken = false;
    for (let k = 0; k < 2; k++) {
      fakeMs += 6 * 60_000;
      for (const o of c.nodes) { o.rpcCache = null; await o.rpcScan(); }
    }
    assert.equal(c.nodes[0].doomedLids(false).has(LID(4)), true, '2 healthy reads: still doomed (hysteresis)');
    fakeMs += 6 * 60_000;
    for (const o of c.nodes) { o.rpcCache = null; await o.rpcScan(); }
    assert.equal(c.nodes[0].doomedLids(false).has(LID(4)), false, '3rd healthy read: un-doomed, extends resume');
  } finally {
    Date.now = realNow;
  }
});

test('Transient RPC glitch & brief lag (n35-class): NEVER falsely abandoned', async () => {
  let mode = 'lag'; // first 26-ledger lag, then brief null glitch, then healthy
  const c = makeCluster({
    healthByNode: id => {
      if (id !== 5) return { rpc: { ok: true, ledger: 20_000_000 } };
      if (mode === 'lag') return { rpc: { ok: true, ledger: 20_000_000 - 26 } };
      if (mode === 'null') return { rpc: { ok: false, ledger: null, why: 'brief timeout' } };
      return { rpc: { ok: true, ledger: 20_000_000 } };
    },
  });
  const realNow = Date.now;
  let fakeMs = realNow();
  Date.now = () => fakeMs;
  try {
    // 10 probes over 3 h with 26-ledger lag -> never even enters rpcLow
    for (let k = 0; k < 10; k++) {
      fakeMs += 20 * 60_000;
      c.nodes[0].rpcCache = null; await c.nodes[0].rpcScan();
    }
    assert.equal(c.nodes[0].rpcStatus().length, 0, '26-ledger lag is healthy');

    // Brief 4 null probes over 20 min, then 1 healthy probe -> streak resets cleanly
    mode = 'null';
    for (let k = 0; k < 4; k++) {
      fakeMs += 5 * 60_000;
      c.nodes[0].rpcCache = null; await c.nodes[0].rpcScan();
    }
    assert.equal(c.nodes[0].rpcStatus()[0].reads, 4);
    assert.equal(c.nodes[0].rpcStatus()[0].doomed, false);

    mode = 'ok';
    fakeMs += 5 * 60_000;
    c.nodes[0].rpcCache = null; await c.nodes[0].rpcScan();
    assert.equal(c.nodes[0].rpcStatus().length, 0, 'healthy probe resets transient streak');
    assert.equal(c.nodes[0].doomedLids(false).has(LID(5)), false);
  } finally {
    Date.now = realNow;
  }
});

test('Spare preservation & MXN=9 safety: one-at-a-time, minLive guard, alone guard, and overlap seat math', async () => {
  // 2 broken RPC nodes (nodes 5 and 6) -> only ONE armed at a time
  const c = makeCluster({
    n: 7,
    policy: { rpcDoomMinLive: 5 },
    healthByNode: id => (id === 5 || id === 6) ? { rpc: { ok: false, ledger: null } } : { rpc: { ok: true, ledger: 20_000_000 } },
  });
  const realNow = Date.now;
  let fakeMs = realNow();
  Date.now = () => fakeMs;
  try {
    for (let k = 0; k < 7; k++) {
      fakeMs += 25 * 60_000;
      c.nodes[0].rpcCache = null; await c.nodes[0].rpcScan();
    }
    const armed = c.nodes[0].rpcStatus().filter(x => x.doomed);
    assert.equal(armed.length, 1, 'at most ONE RPC-doomed lease armed at a time');
    assert.equal(armed[0].node, 5);
  } finally {
    Date.now = realNow;
  }

  // minLive guard: 5-node cluster with minLive=5 -> refuses to doom even after 2 h
  const cMin = makeCluster({
    n: 5,
    policy: { rpcDoomMinLive: 5 },
    healthByNode: id => id === 4 ? { rpc: { ok: false, ledger: null } } : { rpc: { ok: true, ledger: 20_000_000 } },
  });
  let fakeMs2 = Date.now();
  const realNow2 = Date.now;
  Date.now = () => fakeMs2;
  try {
    for (let k = 0; k < 7; k++) {
      fakeMs2 += 25 * 60_000;
      cMin.nodes[0].rpcCache = null; await cMin.nodes[0].rpcScan();
    }
    assert.equal(cMin.nodes[0].doomedLids(false).size, 0, 'minLive=5 prevents dooming 5th healthy node');
  } finally {
    Date.now = realNow2;
  }

  // MXN=9 overlap math:
  // (a) 7+2=9 tokens on MXN=9 -> no free row until lapse (SetHook needed for 10th row)
  assert.equal(acqCap({ tokens: 9, doomed: 1, mxn: 9, maxLeases: 9, spare: 2, leaseRows: 9 }).free, false);
  // (b) 7+1=8 tokens on MXN=9 with 1 reserved swap seat -> instant overlap A allowed (no SetHook)
  assert.equal(acqCap({ tokens: 8, doomed: 1, mxn: 9, maxLeases: 8, spare: 1, leaseRows: 9 }).free, true);
});
