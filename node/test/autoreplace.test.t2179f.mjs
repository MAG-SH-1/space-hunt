// t2017u/t2021u: autolease REPLACEMENT (dead node only) — offline, no network. Covers relayer kinds A/N/P, dead detection (mesh + probe),
// not extending a dead node's lease, acquire gating (dead / max 5 / price / 1 per 24h), activation Payment exactly 2 XAH.
import { generateKeyPairSync, createHash } from 'node:crypto';
import { Net } from '../src/net.mjs';
import { LeaseOps, rotateInvoke } from '../src/lease-ops.mjs';
import { Relayer, mainnetKind } from '../src/relayer.mjs';
import { extendInvoke, acquireInvoke } from '../src/bootstrap-lease.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { hexOf, addressOfPub } from '../src/xahau.mjs';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const res = []; let fails = 0; const ok = (n, c, x = '') => { res.push(n); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
// ---------- 1. relayer mainnet policy with autoReplace ----------
const key = loadOrCreateNodeKey(join(mkdtempSync(join(tmpdir(), 'ar-')), 'k'));
const NEWK = 'ED' + 'C3'.repeat(32), DEST = addressOfPub(NEWK);
const off = { url: 'https://xahau.network', pool: POOL, maxFeeDrops: 250000 }, on = { ...off, autoReplace: true, maxPayFeeDrops: 20000, activateTo: new Set([DEST]) };
const sigs3 = [0, 1, 2].map(i => ({ index: i, sigHex: 'AB'.repeat(64) })), sigs2 = sigs3.slice(0, 2);
const base = t => ({ ...t, NetworkID: 21337, Fee: '190000', Sequence: 1, LastLedgerSequence: 27400000, SigningPubKey: key.pubHex });
const memo = { Memo: { MemoType: '00', MemoData: 'AA' } };
const A = base(acquireInvoke({ pool: POOL, relayer: 'rX', host20: Buffer.alloc(20, 7), ltk: 'BB'.repeat(32), lxp: 812345678, memo, sigs: sigs3 }));
const N = base(rotateInvoke({ pool: POOL, slot: 4, newKey: NEWK, epoch: 9, sigs: sigs3 }));
const Nrm = base(rotateInvoke({ pool: POOL, slot: 4, newKey: null, epoch: 9, sigs: sigs3 }));
const P = { TransactionType: 'Payment', Account: 'rAcc', Destination: DEST, Amount: '2000000', NetworkID: 21337, Fee: '15', Sequence: 5, LastLedgerSequence: 27400000, SigningPubKey: key.pubHex };
const E = base(extendInvoke({ pool: POOL, relayer: 'rX', lid: 'AA'.repeat(32), mom: 1, lxp: 812345678, sigs: sigs3 }));
ok('autoReplace OFF: acquire refused', mainnetKind(A, off) === null);
ok('autoReplace OFF: rotation refused', mainnetKind(N, off) === null);
ok('autoReplace OFF: 2 XAH activation refused', mainnetKind(P, { ...off, activateTo: new Set([DEST]) }) === null);
ok('autoReplace ON: acquire -> A', mainnetKind(A, on) === 'A');
ok('autoReplace ON: acquire with 2 signatures refused', mainnetKind(base(acquireInvoke({ pool: POOL, relayer: 'rX', host20: Buffer.alloc(20, 7), ltk: 'BB'.repeat(32), lxp: 812345678, memo, sigs: sigs2 })), on) === null);
ok('autoReplace ON: acquire without memo refused', mainnetKind({ ...A, Memos: undefined }, on) === null);
ok('autoReplace ON: acquire fee > 0.25 XAH refused', mainnetKind({ ...A, Fee: '250001' }, on) === null);
ok('autoReplace ON: acquire with Amount refused', mainnetKind({ ...A, Amount: '1' }, on) === null);
ok('autoReplace ON: rotation to new key -> N', mainnetKind(N, on) === 'N');
ok('autoReplace ON: rotation REMOVAL (no new key) refused', mainnetKind(Nrm, on) === null);
ok('autoReplace ON: activation exactly 2 XAH -> P', mainnetKind(P, on) === 'P');
ok('activation 2000001 drops refused', mainnetKind({ ...P, Amount: '2000001' }, on) === null);
ok('activation 1999999 drops refused', mainnetKind({ ...P, Amount: '1999999' }, on) === null);
ok('activation IOU amount refused', mainnetKind({ ...P, Amount: { currency: 'EVR', issuer: 'rX', value: '2' } }, on) === null);
ok('activation to unregistered destination refused', mainnetKind({ ...P, Destination: 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS' }, on) === null);
ok('activation to the pool refused', mainnetKind({ ...P, Destination: POOL }, { ...on, activateTo: new Set([POOL]) }) === null);
ok('activation with DestinationTag / Memos / SendMax refused', ['DestinationTag', 'Memos', 'SendMax'].every(f => mainnetKind({ ...P, [f]: f === 'Memos' ? [memo] : 1 }, on) === null));
ok('activation fee > 20000 drops refused', mainnetKind({ ...P, Fee: '20001' }, on) === null);
ok('E still allowed with autoReplace on', mainnetKind(E, on) === 'E');
// Relayer.activate: exactly one Payment of 2 XAH, destination registered only for that call
{ let bodies = []; const of = globalThis.fetch; globalThis.fetch = async (u, o) => { bodies.push(JSON.parse(o.body)); return { json: async () => ({ result: { engine_result: 'tesSUCCESS' } }) }; };
  const rpc = async m => m === 'account_info' ? { account_data: { Sequence: 77 } } : m === 'ledger_current' ? { ledger_current_index: 100 } : m === 'fee' ? { drops: { base_fee: '12', open_ledger_fee: '12' } } : {};
  const rOff = new Relayer({ key, rpc, mainnet: off }); let r = await rOff.activate(DEST); ok('Relayer.activate with autoReplace off: nothing sent', !r.submitted && bodies.length === 0);
  const pol = { ...off, autoReplace: true, maxPayFeeDrops: 20000 }, rl = new Relayer({ key, rpc, mainnet: pol });
  r = await rl.activate(DEST); const { decode } = await import('../src/xahau.mjs'); const tx = bodies[0] && decode(bodies[0].params[0].tx_blob);
  ok('Relayer.activate: one Payment, Amount 2000000, to the new wallet, from own wallet', r.submitted && r.kind === 'P' && bodies.length === 1 && tx.Amount === '2000000' && tx.Destination === DEST && tx.Account === rl.address, tx && tx.Fee);
  ok('Relayer.activate: destination unregistered afterwards', pol.activateTo.size === 0);
  const s2 = await rl.prepare({ TransactionType: 'Payment', Destination: DEST, Amount: '2000000', NetworkID: 21337 }); r = await rl.submit(s2);
  ok('plain submit of the same Payment outside activate(): refused', !r.submitted && bodies.length === 1);
  globalThis.fetch = of; }
// ---------- 2. lease-ops with autoReplace ----------
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [mk(), mk(), mk(), mk(), mk(), mk()];
const uri = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex'); };
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase();
const NOW = 848_000_000, H20 = i => Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase();
function setup({ auto = true, rows = 5, ppc = 0.011, probeAlive = false, deadMs = 50, rosterKeys = KEYS.slice(0, 5), exists = () => true, acqPerDay, rep = null, doomMs = 0, othersSee4 = false } = {}) {
  const net = new Net({ latency: 1 }), sent = [], picks = [], acts = [];
  const st = { roster: rosterKeys.map((k, i) => ({ slot: i, pubHex: k.pubHex })), rows: [0, 1, 2, 3, 4].slice(0, rows).map(i => ({ row: i, lid: LID(i), host20: H20(i), country: 'C' + i })) };
  const chain = { now: async () => NOW, roster: async () => ({ keys: st.roster, M: 3, N: 5, E: 7, T: NOW - 90_000, RLT: 86400 }), table: async () => st.rows,
    prepaid: async () => NOW + 600, token: async () => ({ Owner: POOL, URI: uri(0.001) }), spentToday: async () => 0, hookParams: async () => ({ PPC: ppc, DCP: 2, MXM: 1, MSZ: 3600, AHD: 7200 }),
    hostDomain: async h20 => 'h' + (parseInt(h20.slice(0, 2), 16) - 0x70), accountExists: async a => exists(a), hostCheck: async () => ({ why: 'mock: host check reached' }), messageKey: async () => null, ...(rep ? { hostRep: async h20 => rep(h20) } : {}) };
  const peers = KEYS.map((k, id) => ({ id, pub: k.pubHex })), settings = { v: 3, peers: KEYS.slice(0, 5).map((k, id) => ({ id, host: 'h' + id, port: 4000 + id, pub: k.pubHex })) };
  const nodes = KEYS.slice(0, 5).map((k, id) => {
    const view = { join: (i, h) => net.join(i, h), send: (f, t, m) => net.send(f, t, m), broadcast: (f, m) => net.broadcast(f, m), connected: () => [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id)) };
    const relayer = { address: addressOfPub(k.pubHex), prepare: async inv => ({ tx: inv, hash: 'H' }), submit: async s => { sent.push({ by: id, inv: s.tx }); return { submitted: false, refused: 'test' }; },
      activate: async d => { acts.push({ by: id, d }); return { submitted: true, ok: true, engine_result: 'tesSUCCESS', hash: 'P' }; } };
    return new LeaseOps({ id, key: k, net: view, peers, chain, relayer, pool: POOL, settings: JSON.parse(JSON.stringify(settings)),
      probe: async (h) => { if (probeAlive && h === 'h4') return { pub: KEYS[4].pubHex }; const q = Number(h.slice(1)); if (q < 4 && !net.down.has(q)) return { pub: KEYS[q].pubHex, id: q, links: [0, 1, 2, 3, 4].filter(x => x !== q && !net.down.has(x) || (x === 4 && othersSee4 && x !== q)) }; return null; }, secrets: { has: () => true, sec: {} }, pickHost: async () => { picks.push(id); return null; },
      policy: { deadMs, loopMs: 1e9, autoReplace: auto, hardCap: 0.011, rotate: false, doomMs, doomChecks: 3, repHoldMs: 0, repExitReads: 1, repCheckGapMs: 0, ...(acqPerDay ? { maxAcquirePerDay: acqPerDay } : {}) } });
  });
  for (const n of nodes) n.tick = n.tick.bind(n);
  return { net, nodes, sent, picks, acts, st };
}
const lops = s => s.sent.map(x => Object.fromEntries(x.inv.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString(), p.HookParameter.HookParameterValue])));
{ const s = setup({ auto: false }); s.net.down.add(4); await sleep(80); await s.nodes[0].tick(); await sleep(60);
  ok('autoReplace off: dead node 4 lease is still extended (today\'s behaviour)', lops(s).filter(p => p.LOP === '45' && p.LID === LID(4)).length === 1);
  ok('autoReplace off: no acquire attempt', s.picks.length === 0); }
{ const s = setup(); s.net.down.add(4); await sleep(80); await s.nodes[0].tick(); await sleep(60);
  const e = lops(s).filter(p => p.LOP === '45');
  ok('autoReplace on: dead node 4 lease NOT extended, the 4 live ones are', e.length === 4 && !e.some(p => p.LID === LID(4)), e.map(p => p.LID.slice(0, 4)).join(','));
  ok('table still 5 (dead lease not expired yet): no acquire', s.picks.length === 0); }
{ const s = setup({ probeAlive: true }); s.net.down.add(4); await sleep(80); await s.nodes[0].tick(); await sleep(60);
  ok('off my mesh but /health answers with its key: not dead, lease extended', lops(s).filter(p => p.LOP === '45').length === 5); }
{ const s = setup({ deadMs: 60_000 }); s.net.down.add(4); await sleep(20); await s.nodes[0].tick(); await sleep(60);
  ok('down for less than deadMs: not dead, lease extended', lops(s).filter(p => p.LOP === '45').length === 5); }
{ const s = setup({ rows: 4 }); s.net.down.add(4); await sleep(80); await s.nodes[0].tick();
  ok('dead roster node + 4 live leases: coordinator asks the host picker', s.picks.length === 1); }
{ const s = setup({ rows: 4 }); await sleep(80); await s.nodes[0].tick();
  ok('4 leases but NO dead node: no acquire (no growth, only replacement)', s.picks.length === 0); }
{ const s = setup({ rows: 4, auto: false }); s.net.down.add(4); await sleep(80); await s.nodes[0].tick();
  ok('autoReplace off: no acquire even with a dead node', s.picks.length === 0); }
// check('A') gating on every signer
const bA = { host: 'rattiE73Lp7eCmJkNe5DLVf22xLkeJmNkM', lxp: NOW + 300, p: { ltk: 'BB'.repeat(32), lxp: NOW + 300 } };
{ const s = setup({ rows: 4 }); s.net.down.add(4); await sleep(80);
  let r = await s.nodes[1].check('A', bA); ok('signer: all limits ok -> goes on to the host / price / crypto checks', r.why === 'mock: host check reached', r.why);
  s.nodes[1].acqLog = [Date.now()]; r = await s.nodes[1].check('A', { ...bA, lxp: NOW + 302, p: { ...bA.p, lxp: NOW + 302 } }); ok('signer: 1 acquire in 24h -> a 2nd is still allowed (limit 2)', r.why === 'mock: host check reached', r.why);
  // t2843 zu: this dead node IS a lost roster slot (4 of 5 rows, node 4 dead): 2 signed A no longer stop the replacement (was: refused), the hard cap (= roster slots 5 on top of the 2) still does
  s.nodes[1].acqLog = [Date.now(), Date.now()]; r = await s.nodes[1].check('A', { ...bA, lxp: NOW + 301, p: { ...bA.p, lxp: NOW + 301 } }); ok('signer (zu): 2 acquires per 24h but 1 roster slot lost -> NOT refused by the limit (goes on to the host check)', r.why === 'mock: host check reached', r.why);
  s.nodes[1].acqLog = [...Array(12)].map(() => Date.now()); r = await s.nodes[1].check('A', { ...bA, lxp: NOW + 303, p: { ...bA.p, lxp: NOW + 303 } }); ok('signer (zu+t3043): 12 signed (limit 2 + burst hard cap 10 = 2*5 roster slots) -> refused even with a slot lost', /per 24h/.test(r.why || '') && /hard cap 10/.test(r.why || ''), r.why); }
{ const s = setup({ rows: 5 }); s.net.down.add(4); await sleep(80); const r = await s.nodes[1].check('A', bA); ok('signer: 5 leases -> refused (max 5)', /max nodes/.test(r.why || ''), r.why); }
{ const s = setup({ rows: 4 }); await sleep(80); const r = await s.nodes[1].check('A', bA); ok('signer: no dead node in my view -> refused', /no dead roster node/.test(r.why || ''), r.why); }
{ const s = setup({ rows: 4, ppc: 0.023 }); s.net.down.add(4); await sleep(80); const r = await s.nodes[1].check('A', bA); ok('signer: hook PPC above the escalation max 0.022 -> refused (t2764; was 0.011)', /ceiling/.test(r.why || ''), r.why); }
{ const s = setup({ rows: 4, ppc: 0.012 }); s.net.down.add(4); await sleep(80); const r = await s.nodes[1].check('A', bA); ok('signer: hook PPC 0.012 <= 0.022 -> goes on to the host checks (t2764)', r.why === 'mock: host check reached', r.why); }
{ const s = setup({ rows: 4, auto: false }); s.net.down.add(4); await sleep(80); const r = await s.nodes[1].check('A', bA); ok('signer: autoReplace off -> refused', /autoReplace off/.test(r.why || ''), r.why); }
{ const s = setup({ rows: 4 }); s.nodes[1].policy.maxNodes = 9; s.nodes[1].policy.target = 9; ok('max nodes is hard-capped at 7 whatever the config says (t2651: HARD_MAX_NODES 7 = 7 + 2 standby = 9 seats)', s.nodes[1].maxNodes() === 7); }
// activation: new key in roster slot 4 (node 5 = the replacement), its wallet missing
{ const NEWR = [...KEYS.slice(0, 4), KEYS[5]], newAddr = addressOfPub(KEYS[5].pubHex);
  const s = setup({ rosterKeys: NEWR, exists: a => a !== newAddr });
  s.net.join(5, () => {}); await s.nodes[0].tick(); await s.nodes[0].tick();
  ok('activation: coordinator pays the new roster wallet once (2 XAH via relayer.activate)', s.acts.length === 1 && s.acts[0].d === newAddr && s.acts[0].by === 0, JSON.stringify(s.acts));
  await s.nodes[1].tick(); ok('activation: non-coordinator does not pay', s.acts.length === 1); }
{ const NEWR = [...KEYS.slice(0, 4), KEYS[5]], newAddr = addressOfPub(KEYS[5].pubHex);
  const s = setup({ rosterKeys: NEWR, exists: a => a !== newAddr }); await s.nodes[0].tick();
  ok('activation: new node not live on my mesh -> no payment', s.acts.length === 0); }
{ const s = setup({ exists: () => true }); await s.nodes[0].tick(); ok('activation: all wallets exist -> no payment', s.acts.length === 0); }
{ const NEWR = [...KEYS.slice(0, 4), KEYS[5]], newAddr = addressOfPub(KEYS[5].pubHex);
  const s = setup({ rosterKeys: NEWR, exists: a => a !== newAddr, auto: false }); s.net.join(5, () => {}); await s.nodes[0].tick();
  ok('activation: autoReplace off -> no payment', s.acts.length === 0); }

// ---------- 3. t2055u: reputation (on-ledger registry) ----------
{ const s = setup(); ok('default maxAcquirePerDay is 2', s.nodes[0].policy.maxAcquirePerDay === 2); }
const lowOf = i => h20 => h20 === H20(i) ? 150 : 250;
{ const s = setup({ rep: lowOf(1) }); await s.nodes[0].tick(); await sleep(60);
  const e = lops(s).filter(p => p.LOP === '45');
  ok('rep < 200: that lease is not extended (hook would reject, fee saved); other 4 are', e.length === 4 && !e.some(p => p.LID === LID(1)), e.length + '');
  ok('one low read: not doomed yet', !s.nodes[0].doomedLids().has(LID(1)));
  await s.nodes[0].tick(); await s.nodes[0].tick(); ok('3 low reads (>= doomMs): lease doomed', s.nodes[0].doomedLids().has(LID(1)));
  ok('doomed but 5 live leases: no acquire (never more than 5)', s.picks.length === 0); }
{ const s = setup({ rows: 4, rep: lowOf(1) }); for (let i = 0; i < 3; i++) await s.nodes[0].tick();
  ok('4 live leases, one doomed, NO dead node: early replacement starts (host picker asked)', s.picks.length >= 1, s.picks.length + ''); }
{ const s = setup({ rows: 4, rep: lowOf(1), doomMs: 60_000 }); for (let i = 0; i < 3; i++) await s.nodes[0].tick();
  ok('doomMs not yet passed: no early replacement', s.picks.length === 0); }
{ const s = setup({ rows: 4, rep: () => 250 }); for (let i = 0; i < 3; i++) await s.nodes[0].tick();
  ok('4 leases, all hosts rep OK, no dead node: no acquire', s.picks.length === 0); }
{ let low = true; const s = setup({ rep: h20 => h20 === H20(1) && low ? 150 : 250 }); for (let i = 0; i < 3; i++) await s.nodes[0].tick();
  low = false; s.sent.length = 0; await s.nodes[0].tick(); await sleep(60);
  ok('rep recovers >= 200: doom cleared and the lease is extended again', !s.nodes[0].doomedLids().has(LID(1)) && lops(s).some(p => p.LOP === '45' && p.LID === LID(1))); }
{ const s = setup({ rows: 4, rep: lowOf(1) }); await sleep(80); let r = await s.nodes[1].check('A', bA);
  ok('signer: no dead node but a live lease host rep < 200 -> goes on to host checks', r.why === 'mock: host check reached', r.why); }
{ const s = setup({ rows: 4, rep: () => 250 }); await sleep(80); const r = await s.nodes[1].check('A', bA);
  ok('signer: no dead node, all reps OK -> refused', /no dead roster node and no doomed/.test(r.why || ''), r.why); }
{ const s = setup({ rows: 4, auto: false, rep: lowOf(1) }); for (let i = 0; i < 3; i++) await s.nodes[0].tick(); await sleep(40);
  ok('autoReplace off: rep check off, lease still proposed (old behaviour)', lops(s).filter(p => p.LOP === '45').length === 4 && s.picks.length === 0); }
// pickHostVia: on-ledger rep wins over the API; below 200 rejected; highest rep chosen
{ const { pickHostVia } = await import('../src/autolease.mjs');
  const hosts = [{ address: 'rA' }, { address: 'rB' }, { address: 'rC' }], recs = [];
  const picker = { pick: raw => ({ picks: raw }), record: (h, r) => recs.push([h.address, r.reason]) };
  const reps = { rA: 199, rB: 230, rC: 252 };
  const chain = { hostCheck: async a => reps[a] < 200 ? { why: 'host reputation too low', rep: reps[a] } : { messageKey: 'K', ltk: 'L', country: 'X', rep: reps[a] } };
  let p = await pickHostVia({ fetchHosts: async () => hosts, picker, chain });
  ok('picker: host with registry rep 199 rejected, highest rep (252) chosen', p && p.host === 'rC' && p.rep === 252 && recs.some(x => x[0] === 'rA' && /reputation/.test(x[1])), JSON.stringify(p));
  reps.rB = 120; reps.rC = 10; p = await pickHostVia({ fetchHosts: async () => hosts, picker, chain }); ok('picker: all on-ledger reps < 200 -> no host', p === null); }
{ const BL = await import('../src/bootstrap-lease.mjs'); const base = { heartbeat: 2e9, version: [1, 0, 0], max: 3, active: 1, leaseAmount: 0.011 };
  ok('registryReason: rep 199 -> too low, 200 ok, price 0.011 ok with PPC 11000, 0.0111 refused',
    BL.registryReason({ ...base, reputation: 199 }, { nowUnix: 1e9, ppcMicro: 11000 }) === 'host reputation too low' && BL.registryReason({ ...base, reputation: 200 }, { nowUnix: 1e9, ppcMicro: 11000 }) === null &&
    /price/.test(BL.registryReason({ ...base, reputation: 250, leaseAmount: 0.0111 }, { nowUnix: 1e9, ppcMicro: 11000 }) || '')); }
// t2179f: majority-of-voters dead rule + alone guard
{ const s = setup({ othersSee4: true }); s.net.down.add(4); await sleep(80); await s.nodes[0].tick(); await sleep(60);
  ok('t2179f: only the coordinator sees node 4 unreachable (peers still link it): NOT dead, lease extended', lops(s).filter(p => p.LOP === '45').length === 5); }
{ const s = setup(); s.net.down.add(4); await sleep(80); await s.nodes[0].tick(); await sleep(60);
  ok('t2179f: majority (me + 3 peers) report node 4 unreachable: dead, lease not extended', lops(s).filter(p => p.LOP === '45').length === 4); }
{ const s = setup(); s.net.down.add(3); s.net.down.add(4); s.net.down.add(2); await sleep(80); const d = await s.nodes[0].deadPeers(); ok('t2179f: alone (2 of 5 on mesh): deadPeers empty, no replacement', d.length === 0 && s.picks.length === 0, 'dead ' + d.length); }

console.log(`\nautoreplace: ${res.length - fails}/${res.length} passed`); process.exit(fails ? 1 : 0);
