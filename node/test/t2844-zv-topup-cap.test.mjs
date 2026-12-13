// t2844 zv: non-roster top-up cap NON_ROSTER_TOPUP_CAP_XAH (harness copied from t2651-nodefix).
import { createHash, generateKeyPairSync } from 'node:crypto';
import { Net } from '../src/net.mjs';
import { LeaseOps } from '../src/lease-ops.mjs';
import { LeaseWatch } from '../src/lease-watch.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [mk(), mk(), mk(), mk(), mk()];
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const uri = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex'); };
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase();
const NOW = 848_000_000, H = 3600;
const POL = { collectMs: 60, renewAtS: 43200, momMax: 24, maxReplacePerDay: 6, degraded: true, liv: 3600, dst: 7200, prb: 86400, deadMs: 1e9, loopMs: 1e9, bridgeDelayMs: 1e9, resendMs: 1e9, acquire: false, rotate: false };
// fake ledger: hz per lease; a submitted E whose digest hz equals the ledger hz APPLIES (hz += MOM h), otherwise the hook rejects it.
function cluster({ policy = {}, left = { 2: 11 * H }, bal = null, engineOf = null, rep = null, txResult = null, rosterIdx = [0, 1, 2, 3, 4] } = {}) {
  const st0 = { rep, txResult };
  const st = { now: NOW, E: 7, T: NOW - 90_000, roster: rosterIdx.map((i, s) => ({ slot: s, pubHex: KEYS[i].pubHex })), pending: [],
    rows: [0, 1, 2, 3, 4].map(i => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i })),
    hz: Object.fromEntries([0, 1, 2, 3, 4].map(i => [LID(i), NOW + (left[i] ?? 20 * H)])) };
  const balances = Object.fromEntries(KEYS.map((k, i) => [addressOfPub(k.pubHex), (bal ? bal[i] : 9) * 1e6]));
  const chain = { now: async () => st.now, roster: async () => ({ keys: st.roster, M: 3, N: 5, E: st.E, T: st.T, RLT: 86400, pending: st.pending, P: 0, u: 0 }), table: async () => st.rows,
    prepaid: async lid => st.hz[lid] ?? 0, token: async () => ({ Owner: POOL, URI: uri(0.001) }), spentToday: async () => 0,
    hookParams: async () => ({ PPC: 0.011, DCP: 3, MXM: 24, MSZ: 3600, AHD: 86400 }), messageKey: async () => null, hostCheck: async () => ({ why: 'mock' }),
    hostDomain: async h20 => 'h' + (parseInt(String(h20).slice(0, 2), 16) - 0x70), ...(st0.rep ? { hostRep: async h20 => st0.rep(parseInt(String(h20).slice(0, 2), 16) - 0x70) } : {}), ...(st0.txResult ? { txResult: async h => st0.txResult(h) } : {}), xahBalance: async a => balances[a] ?? 0,
    liveness: async () => st.vt };
  st.vt = Object.fromEntries([0, 1, 2, 3, 4].map(i => [i, NOW - 60]));
  const net = new Net({ latency: 2 }), sent = [], cut = new Set();   // cut: 'a-b' pairs that cannot talk (split)
  const peers = KEYS.map((k, id) => ({ id, pub: k.pubHex }));
  const P = inv => Object.fromEntries(inv.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString(), p.HookParameter.HookParameterValue]));
  const nodes = KEYS.map((key, id) => {
    const can = (a, b) => !net.down.has(a) && !net.down.has(b) && !cut.has(a + '-' + b) && !cut.has(b + '-' + a);
    const view = { join: (i, h) => net.join(i, h), send: (f, t, m) => { if (can(f, t)) net.send(f, t, m); }, broadcast: (f, m) => { for (const t of net.nodes.keys()) if (t !== f && can(f, t)) net.send(f, t, m); },
      connected: () => [...net.nodes.keys()].filter(x => x !== id && can(id, x)) };
    const relayer = { address: addressOfPub(key.pubHex), prepare: async inv => ({ tx: inv, hash: 'H' + id + '-' + sent.length }),
      submit: async s => { const p = P(s.tx); let engine = 'tesSUCCESS';
        if (p.LOP === '45') { const lid = p.LID, hzWas = st.hz[lid];
          if (engineOf) engine = engineOf(id, p) || engine;
          if (engine === 'tesSUCCESS') { if (s.tx.hzSeen !== undefined && s.tx.hzSeen !== hzWas) engine = 'tecHOOK_REJECTED'; else st.hz[lid] = hzWas + parseInt(p.MOM, 16) * H; } }
        if ((balances[addressOfPub(key.pubHex)] ?? 0) < 1e5) engine = 'tecUNFUNDED';
        sent.push({ by: id, p, engine }); return { submitted: true, ok: /^tes/.test(engine), engine_result: engine }; } };
    return new LeaseOps({ id, key, net: view, peers, chain, relayer, pool: POOL, policy: { ...POL, ...policy },
      settings: { v: 3, peers: KEYS.map((k, i) => ({ id: i, host: 'h' + i, port: 4000 + i, pub: k.pubHex })), candidates: [] }, probe: async () => null, push: async () => 'ok', onEnvelope: () => {} });
  });
  return { st, nodes, sent, net, cut, balances };
}
const tickAll = async c => { for (const n of c.nodes) if (!c.net.down.has(n.id)) await n.tick(); await sleep(250); };

import { NON_ROSTER_TOPUP_CAP_XAH, topUpAmount } from '../src/lease-ops.mjs';
const CAP = NON_ROSTER_TOPUP_CAP_XAH;
ok('C0 NON_ROSTER_TOPUP_CAP_XAH is one of 2 / 5 / 20', [2, 5, 20].includes(CAP), 'cap ' + CAP);
async function run(extra = {}) {
  const c = cluster({ policy: { autoReplace: true, acquire: false, rotate: false, activate: false, coordMinDrops: 3e6, topUpFile: null, topUpToDrops: 20e6, topUpBelowDrops: 6e6, ...extra }, rosterIdx: [0, 1, 2, 3], bal: [30, 30, 30, 30, 0] });
  const acts = []; for (const n of c.nodes) n.relayer.activate = async (d, amt) => { acts.push({ by: n.id, d, xah: amt === undefined ? 2 : Number(amt) / 1e6 }); return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: 'P' }; };
  for (const n of c.nodes) n.liveSince = new Map(n.live().map(i => [i, Date.now() - 3600_000]));
  await tickAll(c); await tickAll(c);
  return acts;
}
{ const a = await run();
  ok('C1 non-roster node at 0 XAH: ONE top-up, amount = min(20, cap) = ' + Math.min(20, CAP) + ' XAH', a.length === 1 && a[0].xah === Math.min(20, CAP), JSON.stringify(a)); }
{ const a = await run({ topUpToDrops: 4e6 });
  ok('C2 settings target 4 XAH: amount = min(4, cap)', a.length === 1 && a[0].xah === Math.min(4, CAP), JSON.stringify(a)); }
ok('C3 topUpAmount itself unchanged (other callers keep old rule)', topUpAmount({ topUpToDrops: 20e6 }, 0) === 20e6);
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + results.length);
process.exit(fails ? 1 : 0);
