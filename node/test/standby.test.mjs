// t2067u/t2068u: HOT STANDBY in the node ops (lease v3 MXN 7, roster v5 standby slots). Offline: in-process mesh, fake chain, fake relayer.
import { createHash, generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Net } from '../src/net.mjs';
import { LeaseOps, rosterDigest, standbyDigest, edPubKeyObject } from '../src/lease-ops.mjs';
import { mainnetKind } from '../src/relayer.mjs';
import { NodeFunder, rosterVia } from '../src/node-funder.mjs';
import * as BL from '../src/bootstrap-lease.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', P20 = accountIdOf(POOL);
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [mk(), mk(), mk(), mk(), mk(), mk(), mk()];   // 5 roster + 2 extra peers (ids 5, 6)
const uri = () => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); return Buffer.from(b.toString('base64')).toString('hex'); };
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase();
const NOW = 848_000_000;
function world(o = {}) {
  const st = { now: NOW, E: 7, T: NOW - 100, C: 0, U: 0, standby: [], activated: [], exists: new Set(),
    roster: KEYS.slice(0, 5).map((k, i) => ({ slot: i, pubHex: k.pubHex })),
    rows: [0, 1, 2, 3, 4].map(i => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i })), ...o };
  const chain = () => ({ now: async () => st.now, roster: async () => ({ keys: st.roster, M: 3, N: st.roster.length, E: st.E, T: st.T, RLT: 21600, standby: st.standby, C: st.C, U: st.U, RLB: 3600, SBA: 3600 }),
    table: async () => st.rows, prepaid: async () => NOW + 5000, token: async () => ({ Owner: POOL, URI: uri() }), spentToday: async () => 0,
    hookParams: async () => ({ PPC: 0.011, DCP: 3, MXM: 2, MSZ: 3600, AHD: 7200 }), messageKey: async () => null, accountExists: async a => st.exists.has(a) });
  return { st, chain };
}
const SETTINGS = () => ({ v: 9, peers: KEYS.map((k, id) => ({ id, host: 'h' + id, port: 4000 + id, pub: k.pubHex })), candidates: [] });
function cluster({ deadMs = 1e9, policy = {}, w0 = {} } = {}) {
  const net = new Net({ latency: 2 }), w = world(w0), sent = [];
  const peers = KEYS.map((k, id) => ({ id, pub: k.pubHex }));
  const nodes = KEYS.map((key, id) => {
    const view = { join: (i, h) => net.join(i, h), send: (f, t, m) => net.send(f, t, m), broadcast: (f, m) => net.broadcast(f, m), connected: () => [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id)) };
    const relayer = { address: addressOfPub(key.pubHex), prepare: async inv => ({ tx: inv, hash: 'H' + sent.length }), submit: async s => { sent.push({ by: id, inv: s.tx }); return { submitted: false, refused: 'test' }; },
      activate: async dest => { w.st.activated.push({ by: id, dest }); return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: 'P' }; } };
    return new LeaseOps({ id, key, net: view, peers, chain: w.chain(), relayer, pool: POOL, policy: { deadMs, loopMs: 1e9, extend: false, acquire: false, rotate: false, ...policy },
      settings: SETTINGS(), probe: async () => null, push: async () => 'ok', onEnvelope: () => {} });
  });
  return { net, w, nodes, sent };
}
const params = inv => Object.fromEntries(inv.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString(), p.HookParameter.HookParameterValue]));
function sigsValid(inv, digest, roster) { const p = params(inv), used = new Set(); let good = 0;
  for (let i = 0; i < 5; i++) { const s = p['S' + i]; if (!s) continue; const b = Buffer.from(s, 'hex'), ki = b[0]; if (used.has(ki)) return -1; used.add(ki);
    const k = roster.find(r => r.slot === ki); if (!k || !edVerify(null, digest, edPubKeyObject(k.pubHex), b.subarray(1))) return -1; good++; } return good; }
const nsl = s => params(s.inv).NSL;
// 1. standby off (default) = exactly the old behaviour: no standby op
{ const c = cluster(); await c.nodes[0].tick(); await sleep(50); ok('standby off: no standby registration / promotion', c.sent.length === 0, JSON.stringify(c.sent.map(nsl))); }
// 2. standby 2: leader registers the highest live non-roster peer (id 6) into standby slot 0x10, 3+ valid sigs over the roster-v5 digest
{ const c = cluster({ policy: { standby: 2 } }); await c.nodes[0].tick(); await sleep(60);
  const b = c.sent.filter(s => nsl(s) === '10'); const p = b[0] && params(b[0].inv);
  ok('standby 2: one standby set (OP N, NSL 0x10, NKY = peer 6, NEP = counter 0)', b.length === 1 && p.OP === '4E' && p.NKY === KEYS[6].pubHex && p.NEP === '00000000', JSON.stringify(c.sent.map(nsl)));
  ok('standby set carries >= 3 valid roster signatures over sha512h(SHEVR-STBY1|pool|0x10|key|ctr)', b[0] && sigsValid(b[0].inv, standbyDigest(P20, 0, KEYS[6].pubHex, 0), c.w.st.roster) >= 3);
  ok('relayer mainnet policy: standby set is an allowed N kind (autoReplace)', b[0] && mainnetKind({ ...b[0].inv, Fee: '190000', NetworkID: 21337 }, { url: 'https://xahau.network', pool: POOL, autoReplace: true }) === 'N'); }
// 3. RLB pre-check: last standby change 10 min ago -> nothing (saves the fee)
{ const c = cluster({ policy: { standby: 2 }, w0: { U: NOW - 600 } }); await c.nodes[0].tick(); await sleep(50); ok('standby change inside RLB: not proposed', c.sent.length === 0); }
// 4. slot 0 holds peer 6 -> peer 5 goes to slot 0x11
{ const c = cluster({ policy: { standby: 2 }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 5000 }], C: 1, U: NOW - 5000 } }); await c.nodes[0].tick(); await sleep(60);
  const b = c.sent.filter(s => nsl(s) === '11'); ok('second standby: peer 5 -> slot 0x11 with counter 1', b.length === 1 && params(b[0].inv).NKY === KEYS[5].pubHex && params(b[0].inv).NEP === '00000001', JSON.stringify(c.sent.map(nsl))); }
// 5. both standby slots live -> nothing; standby 1 only -> slot 0x11 never used
{ const c = cluster({ policy: { standby: 1 }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 5000 }], C: 1, U: NOW - 5000 } }); await c.nodes[0].tick(); await sleep(50);
  ok('standby 1 with slot 0x10 live: no further standby set', c.sent.length === 0, JSON.stringify(c.sent.map(nsl))); }
// 6. PROMOTION: roster node 3 dead, standby (peer 6, registered > SBA ago) live, RLT NOT passed -> instant N slot 3 -> peer 6
const deadSetup = c => { c.net.kill(3); for (const n of c.nodes) n.seenAt.set(3, Date.now() - 1000); };
{ const c = cluster({ deadMs: 20, policy: { standby: 2 }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 4000 }], C: 1, U: NOW - 4000 } }); deadSetup(c);
  await c.nodes[0].tick(); await sleep(80);
  const n = c.sent.filter(s => nsl(s) === '03'); const p = n[0] && params(n[0].inv);
  ok('PROMOTION: dead slot 3 gets standby peer 6 at once (RLT 6 h not passed), NEP = epoch 7', n.length === 1 && p.NKY === KEYS[6].pubHex && p.NEP === '00000007', JSON.stringify(c.sent.map(nsl)));
  ok('promotion signed by >= 3 live roster nodes over the normal rotation digest', n[0] && sigsValid(n[0].inv, rosterDigest(P20, 3, KEYS[6].pubHex, 7), c.w.st.roster) >= 3); }
// 7. young standby (< SBA) -> no promotion (the hook would apply RLT)
{ const c = cluster({ deadMs: 20, policy: { standby: 2 }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 600 }], C: 1, U: NOW - 600 } }); deadSetup(c);
  await c.nodes[0].tick(); await sleep(60); ok('standby registered 10 min ago (< SBA 1 h): no promotion', !c.sent.some(s => nsl(s) === '03'), JSON.stringify(c.sent.map(nsl))); }
// 8. followers refuse a promotion of a key that is NOT a standby key while RLT runs (rotate off)
{ const c = cluster({ deadMs: 20, policy: { standby: 2 } }); deadSetup(c);
  const why = (await c.nodes[1].check('N', { slot: 3, newKey: KEYS[5].pubHex, epoch: 7 })).why;
  ok('follower: N to a non-standby key with rotate off -> refused', /rotate disabled/.test(why || ''), why); }
// 9. followers refuse a standby set over a LIVE standby, a roster key, or a wrong counter
{ const c = cluster({ policy: { standby: 2 }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 5000 }], C: 1, U: NOW - 5000 } });
  const a = (await c.nodes[1].check('B', { slot: 0x10, newKey: KEYS[5].pubHex, epoch: 1 })).why, b = (await c.nodes[1].check('B', { slot: 0x11, newKey: KEYS[2].pubHex, epoch: 1 })).why,
    d = (await c.nodes[1].check('B', { slot: 0x11, newKey: KEYS[5].pubHex, epoch: 0 })).why, e = (await c.nodes[1].check('B', { slot: 0x12, newKey: KEYS[5].pubHex, epoch: 1 })).why;
  ok('follower refuses: overwrite of a live standby / roster key / stale counter / slot 0x12', /alive/.test(a) && /already/.test(b) && /counter/.test(d) && /range/.test(e), [a, b, d, e].join(' | ')); }
// 10. dead standby: its slot may be overwritten by a new live peer
{ const c = cluster({ deadMs: 20, policy: { standby: 1 }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 5000 }], C: 1, U: NOW - 5000 } });
  c.net.kill(6); for (const n of c.nodes) n.seenAt.set(6, Date.now() - 1000); await c.nodes[0].tick(); await sleep(60);
  const b = c.sent.filter(s => nsl(s) === '10'); ok('dead standby (peer 6): slot 0x10 re-registered with live peer 5', b.length === 1 && params(b[0].inv).NKY === KEYS[5].pubHex, JSON.stringify(c.sent.map(nsl))); }
// 11. leases: standby 2 -> 7 wanted (no dead node needed); 7 rows -> none
{ const c = cluster({ policy: { standby: 2, autoReplace: true } }); const L0 = c.nodes[0];
  const n5 = await L0.needReplacement([]); c.w.st.rows = [...c.w.st.rows, { lid: LID(5) }, { lid: LID(6) }]; const n7 = await L0.needReplacement([]);
  ok('standby 2: max leases 7; with 5 live leases a standby lease is wanted, with 7 none', L0.maxLeases() === 7 && n5 === true && n7 === false, n5 + '/' + n7);
  const c0 = cluster({ policy: { autoReplace: true } }); ok('standby off: max 5 and no lease without a dead/doomed node (old rule)', c0.nodes[0].maxLeases() === 5 && (await c0.nodes[0].needReplacement([])) === false);
  const c9 = cluster({ policy: { standby: 9 } }); ok('standby is clamped to 2 (lease table 7 rows)', c9.nodes[0].maxLeases() === 7); }
// 12. standby wallets: activation (2 XAH, once) with activateStandby, and own top-up FSL 0x10 via the funder
{ const c = cluster({ policy: { standby: 2, autoReplace: true, activate: false, activateStandby: true }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 5000 }], C: 1, U: NOW - 600 } });
  c.w.st.roster.forEach(k => c.w.st.exists.add(addressOfPub(k.pubHex))); await c.nodes[0].tick(); await sleep(40);
  ok('activateStandby: the payer activates the standby wallet (2 XAH) and no roster wallet', c.w.st.activated.length === 1 && c.w.st.activated[0].dest === addressOfPub(KEYS[6].pubHex), JSON.stringify(c.w.st.activated));
  const c2 = cluster({ policy: { standby: 2, autoReplace: true, activate: false }, w0: { standby: [{ sslot: 0, pubHex: KEYS[6].pubHex, at: NOW - 5000 }], C: 1, U: NOW - 600 } });
  await c2.nodes[0].tick(); await sleep(30); ok('without activateStandby (and activate off): no activation at all', c2.w.st.activated.length === 0); }
{ const k = (c, i) => '4B' + c + '00'.repeat(29) + i.toString(16).padStart(2, '0');
  const rpc = async () => ({ namespace_entries: [{ HookStateKey: k('6B', 0), HookStateData: KEYS[0].pubHex }, { HookStateKey: k('73', 0), HookStateData: KEYS[6].pubHex }, { HookStateKey: k('74', 0), HookStateData: '32950A00' }, { HookStateKey: k('73', 5), HookStateData: KEYS[5].pubHex }] });
  const ro = await rosterVia(rpc, POOL, 'X')(); ok('funder roster: standby key j -> FSL slot 0x10+j (bad index ignored)', ro.length === 2 && ro.some(r => r.slot === 0x10 && r.pubHex === KEYS[6].pubHex), JSON.stringify(ro.map(r => r.slot)));
  const f = new NodeFunder({ pool: POOL, selfPub: KEYS[6].pubHex, roster: ro, balanceOf: async () => 1_000_000 }); const due = await f.due();
  const inv = due[0] && due[0].invoke;
  ok('standby node at 1 XAH: own F with FSL 0x10, allowed by the relayer mainnet policy', due.length === 1 && params(inv).FSL === '10' && mainnetKind({ ...inv, Fee: '190000', NetworkID: 21337 }, { url: 'https://xahau.network', pool: POOL }) === 'F', JSON.stringify(due.map(d => d.slot))); }
// 13. ledger parser: roster v5 standby state
{ const k = (c, i = 0) => '4B' + c + '00'.repeat(29) + i.toString(16).padStart(2, '0');
  const r = BL.rosterOf([{ HookStateKey: k('6B', 0), HookStateData: KEYS[0].pubHex }, { HookStateKey: k('4D'), HookStateData: '01' }, { HookStateKey: k('4E'), HookStateData: '01' },
    { HookStateKey: k('73', 1), HookStateData: KEYS[5].pubHex }, { HookStateKey: k('74', 1), HookStateData: '32950A00' }, { HookStateKey: k('43'), HookStateData: '00000003' }, { HookStateKey: k('55'), HookStateData: '32950A00' }]);
  ok('rosterOf: standby slot 1 + time, counter C 3, U; roster keys unchanged', r.keys.length === 1 && r.standby.length === 1 && r.standby[0].sslot === 1 && r.standby[0].at === 0x32950A00 && r.C === 3 && r.U === 0x32950A00 && r.seeded); }
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./standby-results.json', import.meta.url), JSON.stringify({ suite: 'standby', at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nstandby: ${pass}/${results.length} passed`); process.exit(fails ? 1 : 0);
