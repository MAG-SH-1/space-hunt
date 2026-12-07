// t2653: roster-auto (v8 node ops) unit tests on an in-memory ledger model served through the real v8Chain RPC reader.
// No network. Covers DEATH (burned / transferred / expired, standby), TIDY, BIND, TAKEOVER, lone survivor, duplicate-submitter race,
// epoch-bump deferral (in-flight N / live session), fee guard, in-flight dedupe, relayer mainnet kinds D/T/L/O.
import { createHash, verify as edVerify } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { RosterAuto, v8Chain, planOps, bindKey, bindDigest, deathInvoke, tidyInvoke, bindInvoke, takeoverInvoke } from '../src/roster-auto.mjs';
import { mainnetKind } from '../src/relayer.mjs';
import { rosterDigest, edPubKeyObject } from '../src/lease-ops.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import * as BL from '../src/bootstrap-lease.mjs';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
const results = []; let fails = 0; const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', POOL20 = accountIdOf(POOL), H = 3600, LNS = BL.LEASE_NS;
const hexU = b => Buffer.from(b).toString('hex').toUpperCase(), u32h = v => (v >>> 0).toString(16).padStart(8, '0').toUpperCase();
const kH = (c, i = 0) => { const b = Buffer.alloc(32); b[0] = 0x4B; b[1] = c.charCodeAt(0); b[31] = i; return hexU(b); };
const dir = mkdtempSync(join(tmpdir(), 't2653-')), K = [0, 1, 2, 3, 4, 5, 6, 7].map(i => loadOrCreateNodeKey(join(dir, 'k' + i)));
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase(), HOST = i => hexU(createHash('sha256').update('host' + i).digest().subarray(0, 20));
// ---------- ledger model ----------
function model() {
  const m = { now: 800_000_000, li: 1000, bank: new Map(), lease: new Map(), params: {}, tokens: new Map(), acct: new Map(), txs: new Map(), submits: [], rpcFail: null };
  m.setRoster = (keys) => { for (let i = 0; i < 5; i++) m.bank.delete(kH('k', i)); keys.forEach(([s, k]) => m.bank.set(kH('k', s), k.pubHex)); const n = keys.length; m.bank.set(kH('N'), n.toString(16).padStart(2, '0')); m.bank.set(kH('M'), Math.max(Math.floor(n / 2) + 1, 1).toString(16).padStart(2, '0')); };
  m.E = () => parseInt(m.bank.get(kH('E')) || '0', 16); m.setE = e => m.bank.set(kH('E'), u32h(e));
  m.lv = (i, t) => m.lease.set('4C56' + '00'.repeat(29) + i.toString(16).padStart(2, '0').toUpperCase(), u32h(t));
  m.hz = (lid, t) => m.lease.set(BL.prepaidKey(lid), u32h(t));
  m.row = (r, lid, h20) => m.lease.set('4C53' + '00'.repeat(29) + r.toString(16).padStart(2, '0').toUpperCase(), lid + h20 + '5553');
  m.rpc = async (method, p) => { if (m.rpcFail && m.rpcFail(method, p)) { const e = new Error('rpc down'); e.rpc = 'noNetwork'; throw e; }
    const err = c => { const e = new Error(c); e.rpc = c; throw e; };
    if (method === 'ledger') return { ledger: { close_time: m.now, ledger_index: m.li } };
    if (method === 'account_namespace') { const src = p.namespace_id === BL.BANK_NS ? m.bank : p.namespace_id === LNS ? m.lease : null; if (!src || !src.size) err('namespaceNotFound'); return { namespace_entries: [...src].map(([k, v]) => ({ HookStateKey: k, HookStateData: v })) }; }
    if (method === 'ledger_entry' && p.hook) return { node: { Hooks: [{}, {}, {}, { Hook: { HookHash: 'AB'.repeat(32), HookParameters: [] } }] } };
    if (method === 'ledger_entry' && p.hook_definition) return { node: { HookParameters: Object.entries(m.params).map(([n, v]) => ({ HookParameter: { HookParameterName: hexU(Buffer.from(n)), HookParameterValue: v } })) } };
    if (method === 'ledger_entry' && p.uri_token) { const t = m.tokens.get(p.uri_token); if (!t) err('entryNotFound'); return { node: t }; }
    if (method === 'account_info') { const a = m.acct.get(p.account); if (!a) err('actNotFound'); return { account_data: a }; }
    if (method === 'tx') { const t = m.txs.get(p.transaction); if (!t) err('txnNotFound'); return t; }
    err('unknownCmd'); };
  // fake relayer of one node: prepare = autofill-like, submit = the v8 rules applied to the model (enough for the node-side logic)
  m.relayer = (key, fee = 150_000) => ({ address: addressOfPub(key.pubHex), prepare: async inv => { const tx = { ...inv, Account: addressOfPub(key.pubHex), Fee: String(fee), LastLedgerSequence: m.li + 20 }; const h = createHash('sha256').update(JSON.stringify(tx) + Math.random()).digest('hex').toUpperCase(); return { tx, hash: h }; },
    submit: async sg => { const r = m.apply(sg.tx); m.submits.push({ from: sg.tx.Account, ps: sg.tx.HookParameters, r }); m.txs.set(sg.hash, { validated: true, meta: { TransactionResult: r }, ledger_index: m.li }); const a = m.acct.get(sg.tx.Account); if (a) a.Balance = String(Number(a.Balance) - Number(sg.tx.Fee)); return { submitted: true, engine_result: r, hash: sg.hash }; } });
  m.apply = tx => { const g = n => (tx.HookParameters.find(q => Buffer.from(q.HookParameter.HookParameterName, 'hex').toString() === n) || {}).HookParameter?.HookParameterValue; const nsl = parseInt(g('NSL'), 16), REJ = 'tecHOOK_REJECTED';
    if (nsl >= 0x40 && nsl < 0x45) { const s = nsl - 0x40; if (!m.bank.has(kH('k', s))) return REJ; if (parseInt(g('NEP'), 16) !== m.E()) return REJ; const keys = []; for (let i = 0; i < 5; i++) if (m.bank.has(kH('k', i))) keys.push(i); if (keys.length < 2) return REJ;
      const pk = m.bank.get(kH('k', s)); m.bank.set(bindKey(pk), '00'.repeat(32)); const rest = keys.filter(i => i !== s).map(i => [i, { pubHex: m.bank.get(kH('k', i)) }]); m.setRoster(rest); m.setE(m.E() + 1); return 'tesSUCCESS'; }
    if (nsl >= 0x50 && nsl < 0x52) { const j = nsl - 0x50; if (!m.bank.has(kH('s', j))) return REJ; m.bank.delete(kH('s', j)); m.bank.delete(kH('t', j)); return 'tesSUCCESS'; }
    if (nsl >= 0x60 && nsl < 0x65) { const s = nsl - 0x60; if (!m.bank.has(kH('q', s))) return REJ; m.bank.delete(kH('q', s)); m.bank.delete(kH('r', s)); return 'tesSUCCESS'; }
    if (nsl === 0x20) { const c = parseInt(m.bank.get(kH('b')) || '0', 16); if (parseInt(g('NEP'), 16) !== c) return REJ;
      const okSig = edVerify(null, bindDigest(POOL20, g('NKY'), g('NLD'), c), edPubKeyObject(g('NKY')), Buffer.from(g('SG'), 'hex')); if (!okSig) return REJ; m.bank.set(bindKey(g('NKY')), g('NLD')); m.bank.set(kH('b'), u32h(c + 1)); return 'tesSUCCESS'; }
    if (nsl < 5) { const j = parseInt(g('S0').slice(0, 2), 16) - 0x20; if (parseInt(g('NEP'), 16) !== m.E()) return REJ;
      const okSig = edVerify(null, rosterDigest(POOL20, nsl, g('NKY'), m.E()), edPubKeyObject(g('NKY')), Buffer.from(g('S0').slice(2), 'hex')); if (!okSig || m.bank.get(kH('s', j)) !== g('NKY')) return REJ;
      m.setRoster([[nsl, { pubHex: g('NKY') }]]); m.bank.delete(kH('s', j)); m.bank.delete(kH('t', j)); m.setE(m.E() + 1); return 'tesSUCCESS'; }
    return REJ; };
  return m;
}
const DTH = (grc = 21600, flg = 3) => u32h(grc) + u32h(flg), DGR = (liv = 21600, dst = 43200) => LNS + u32h(liv) + u32h(dst) + u32h(86400) + u32h(1800);
// live-like world: 5 roster keys K0..K4 bound by KLB seeds to leases 0..4 (live, ours), standbys K5/K6 by KLS to leases 5/6
function world() { const m = model(); m.params = { DTH: DTH(), DGR: DGR(), SBA: u32h(3600), MNM: '01',
    KLB: [0, 1, 2, 3, 4].map(i => K[i].pubHex.slice(2, 26) + LID(i)).join(''), KLS: [5, 6].map(i => K[i].pubHex.slice(2, 26) + LID(i)).join('') };
  m.setRoster([0, 1, 2, 3, 4].map(i => [i, K[i]])); m.setE(22);
  [5, 6].forEach((i, j) => { m.bank.set(kH('s', j), K[i].pubHex); m.bank.set(kH('t', j), u32h(m.now - 10 * H)); });
  for (let i = 0; i < 8; i++) { m.tokens.set(LID(i), { Owner: POOL, index: LID(i) }); m.row(i, LID(i), HOST(i)); m.hz(LID(i), m.now + 20 * H); m.acct.set(BL_addr(HOST(i)), { Balance: '1', Domain: hexU(Buffer.from('node' + i + '.example')) }); }
  for (let i = 0; i < 5; i++) m.lv(i, m.now - 600);
  for (let i = 0; i < 8; i++) m.acct.set(addressOfPub(K[i].pubHex), { Balance: '9770000' });
  return m; }
import { addressOfId } from '../src/xahau.mjs'; const BL_addr = h => addressOfId(Buffer.from(h, 'hex'));
let CLK = 1_000_000; const clock = () => CLK;
function node(m, i, o = {}) { return new RosterAuto({ id: 20 + i, key: K[i], pool: POOL, relayer: m.relayer(K[i], o.fee), chain: v8Chain(m.rpc, POOL), networkId: 21337, myHost: 'node' + i + '.example', clock,
  order: async () => o.order || [20, 21, 22, 23, 24, 25, 26, 27], allIds: () => [20, 21, 22, 23, 24, 25, 26, 27], live: () => o.live || [20, 21, 22, 23, 24, 25, 26, 27], idle: o.idle || (() => true), busy: o.busy || (() => false), livePub: o.livePub, policy: o.policy || {} }); }
const adv = ms => { CLK += ms; };
const subs = (m, f) => m.submits.filter(f || (() => true));
const nslOf = s => parseInt((s.ps.find(q => Buffer.from(q.HookParameter.HookParameterName, 'hex').toString() === 'NSL') || {}).HookParameter.HookParameterValue, 16);

// ===== 0: healthy live-like cluster: nothing to do, nobody submits =====
{ const m = world(), ns = [0, 1, 2, 3, 4, 5, 6, 7].map(i => node(m, i)); for (let t = 0; t < 4; t++) { for (const n of ns) await n.tick(); adv(5 * 60_000); }
  ok('healthy cluster (live-like seeds, leases ahead, keys signing): no op planned, 0 submits', m.submits.length === 0 && ns.every(n => n.lastPlan.length === 0)); }
// ===== 1: DEATH, burned lease =====
{ const m = world(); m.tokens.delete(LID(4)); const a = node(m, 0), b = node(m, 1);
  await a.tick(); ok('D burned: first read only confirms (confirmReads 2), no submit', m.submits.length === 0 && a.lastPlan.some(p => p.kind === 'D'));
  await b.tick(); adv(60_000); await b.tick(); ok('D burned: rank 1 waits fallbackMs while rank 0 has not acted', m.submits.length === 0);
  await a.tick(); ok('D burned: rank 0 (coordinator) submits DEATH 0x44 with NEP 22', m.submits.length === 1 && nslOf(m.submits[0]) === 0x44 && m.submits[0].r === 'tesSUCCESS' && m.E() === 23, JSON.stringify(m.submits.map(s => s.r)));
  adv(11 * 60_000); await b.tick(); await b.tick(); await a.tick(); ok('D burned: after it landed nobody submits again (dedupe by ledger)', m.submits.length === 1);
  const inv = deathInvoke(POOL, 0x44, 22); ok('D invoke = OP N, NSL 44, NEP (no signature)', JSON.stringify(inv.HookParameters.map(q => Buffer.from(q.HookParameter.HookParameterName, 'hex').toString())) === '["OP","NSL","NEP"]'); }
// ===== 1b: rank 0 silent -> deterministic fallback =====
{ const m = world(); m.tokens.delete(LID(3)); const b = node(m, 1); await b.tick(); adv(5 * 60_000); await b.tick(); ok('fallback: rank 1 does not submit before 10 min', m.submits.length === 0);
  adv(5 * 60_000 + 1000); await b.tick(); ok('fallback: rank 1 submits after 1 x fallbackMs (rank 0 silent)', m.submits.length === 1 && nslOf(m.submits[0]) === 0x43 && m.submits[0].from === addressOfPub(K[1].pubHex)); }
// ===== 1c: transferred + expired + not-dead cases =====
{ const m = world(); m.tokens.set(LID(2), { Owner: 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' }); const s = await v8Chain(m.rpc, POOL).snapshot();
  ok('D transferred: lease owned by another account -> dead (proof transferred)', s.roster.find(k => k.slot === 2).dead && s.roster.find(k => k.slot === 2).proof === 'transferred'); }
{ const m = world(); m.hz(LID(1), m.now - 7 * H); m.lv(1, m.now - 13 * H); let s = await v8Chain(m.rpc, POOL).snapshot(); ok('D expired: horizon + 6 h grace passed and key silent > 12 h -> dead', s.roster.find(k => k.slot === 1).dead && s.roster.find(k => k.slot === 1).proof === 'expired');
  m.lv(1, m.now - 11 * H); s = await v8Chain(m.rpc, POOL).snapshot(); ok('D expired: key signed 11 h ago (< DST) -> NOT dead', !s.roster.find(k => k.slot === 1).dead);
  m.lv(1, m.now - 13 * H); m.hz(LID(1), m.now - 5 * H); s = await v8Chain(m.rpc, POOL).snapshot(); ok('D expired: horizon 5 h ago (< grace) -> NOT dead', !s.roster.find(k => k.slot === 1).dead);
  m.hz(LID(1), m.now - 7 * H); m.bank.set(bindKey(K[1].pubHex), '00'.repeat(32)); s = await v8Chain(m.rpc, POOL).snapshot(); ok('D: unbound marker hides the seed -> NOT dead (hook rule)', !s.roster.find(k => k.slot === 1).dead && /unbound/.test(s.roster.find(k => k.slot === 1).why));
  m.bank.delete(bindKey(K[1].pubHex)); m.tokens.delete(LID(1)); m.rpcFail = (meth, p) => meth === 'ledger_entry' && p.uri_token === LID(1); let thrown = false; try { await v8Chain(m.rpc, POOL).snapshot(); } catch { thrown = true; }
  ok('D: an RPC error on the token read is NOT "burned" (snapshot throws, tick does nothing)', thrown);
  const n0 = node(m, 0); let e = null; try { await n0.tick(); } catch (x) { e = x; } ok('tick with an RPC error: no submit', m.submits.length === 0);
  m.rpcFail = null; delete m.params.DTH; s = await v8Chain(m.rpc, POOL).snapshot(); ok('DTH absent (v7 behaviour): nothing is dead, nothing planned', s.roster.every(k => !k.dead) && (await planOps(s, { pubHex: K[0].pubHex })).length === 0); }
{ const m = world(); m.lv(4, m.now - 30 * H); const s = await v8Chain(m.rpc, POOL).snapshot(); ok('unreachable/silent 30 h but lease alive -> NOT dead', !s.roster.find(k => k.slot === 4).dead); }
// ===== 2: standby DEATH (no L V clause) =====
{ const m = world(); m.hz(LID(6), m.now - 7 * H); const n = node(m, 0); await n.tick(); await n.tick();
  ok('standby D: horizon + grace passed (no L V clause) -> NSL 0x51, no NEP, submitted', m.submits.length === 1 && nslOf(m.submits[0]) === 0x51 && m.submits[0].ps.length === 2 && !m.bank.has(kH('s', 1))); }
// ===== 3: TIDY =====
{ const m = world(); m.bank.set(kH('q', 1), K[7].pubHex); m.bank.set(kH('r', 1), u32h(m.now - 60)); m.bank.set(kH('q', 2), K[6].pubHex); m.bank.set(kH('r', 2), u32h(m.now - 60));
  const s = await v8Chain(m.rpc, POOL).snapshot(); ok('TIDY: pending on slot 1 whose key signed within LIV -> moot', s.pending.find(q => q.slot === 1).moot);
  ok('TIDY: young pending on slot 2 whose slot key is live -> moot (hook formula, first branch)', s.pending.find(q => q.slot === 2).moot);
  m.lv(2, m.now - 7 * H); const s2 = await v8Chain(m.rpc, POOL).snapshot(); ok('TIDY: slot key silent > LIV and pending young -> NOT moot', !s2.pending.find(q => q.slot === 2).moot);
  m.bank.set(kH('r', 2), u32h(m.now - 13 * H)); const s3 = await v8Chain(m.rpc, POOL).snapshot(); ok('TIDY: pending silent > DST and older than DST -> moot', s3.pending.find(q => q.slot === 2).moot);
  const n = node(m, 0, { idle: () => false }); await n.tick(); await n.tick(); adv(11 * 60_000); await n.tick(); await n.tick();
  ok('TIDY: submitted while a session runs (no epoch bump), one per tick, minGap per kind respected', subs(m).length === 2 && subs(m).every(x => nslOf(x) >= 0x61 && x.r === 'tesSUCCESS') && !m.bank.has(kH('q', 1)) && !m.bank.has(kH('q', 2)), subs(m).map(x => nslOf(x).toString(16)).join()); }
// live q1/q2 shape: stale pending keys of no current peer, roster keys signing -> both moot
{ const m = world(); m.bank.set(kH('q', 1), 'ED2D20E1' + '11'.repeat(29)); m.bank.set(kH('r', 1), u32h(m.now - 40 * H)); m.bank.set(kH('q', 2), 'ED7513BD' + '22'.repeat(29)); m.bank.set(kH('r', 2), u32h(m.now - 40 * H));
  const s = await v8Chain(m.rpc, POOL).snapshot(); ok('live q1/q2 shape: both TIDY-able (Банк holds signed TIDYs: whoever lands first wins, the other is a fee-only reject)', s.pending.every(q => q.moot)); }
// ===== 4: BIND =====
{ const m = world(); const k7 = K[7]; m.setRoster([[0, K[0]], [1, K[1]], [2, K[2]], [3, K[3]], [4, k7]]); const n7 = node(m, 7);
  await n7.tick(); await n7.tick(); ok('BIND: new key in slot 4 with no binding -> BIND planned for its own lease (host Domain match)', n7.lastPlan.some(p => p.kind === 'L') && m.submits.length === 1, JSON.stringify(n7.last));
  ok('BIND: hook-equivalent check accepts (self signature over SHEVR-LBIND1, counter 0) -> binding recorded, counter 1', m.submits[0].r === 'tesSUCCESS' && m.bank.get(bindKey(k7.pubHex)) === LID(7) && m.bank.get(kH('b')) === u32h(1));
  await n7.tick(); adv(11 * 60_000); await n7.tick(); ok('BIND: already bound -> nothing more', m.submits.length === 1);
  const n0 = node(m, 0); await n0.tick(); ok('BIND: seeded key whose seed = its lease -> no BIND', !n0.lastPlan.some(p => p.kind === 'L'));
  m.row(8, LID(8), HOST(0)); m.tokens.set(LID(8), { Owner: POOL }); const n0b = node(m, 0); m.bank.set(bindKey(K[0].pubHex), '00'.repeat(32)); await n0b.tick(); await n0b.tick();
  ok('BIND: two live rows on my host (ambiguous) -> no BIND', !n0b.lastPlan.some(p => p.kind === 'L'));
  const inv = bindInvoke(POOL, K[0].pubHex, LID(0), 3, 'AB'.repeat(64)); ok('BIND invoke param set OP/NSL 20/NKY/NLD/NEP/SG', inv.HookParameters.length === 6 && inv.HookParameters[1].HookParameter.HookParameterValue === '20'); }
// ===== 5: TAKEOVER + lone survivor =====
{ const m = world(); for (const i of [1, 2, 3, 4]) m.tokens.delete(LID(i));
  const r0 = node(m, 0, { order: [20], live: [20] });   // LONE roster survivor on its mesh (live 1 of 8)
  for (let t = 0; t < 30 && m.E() < 26; t++) { await r0.tick(); adv(11 * 60_000); }
  ok('LONE SURVIVOR: removes the 4 dead keys alone (order = [me], no aloneMin gate) -> n 1, epoch 26', m.E() === 26 && parseInt(m.bank.get(kH('N')), 16) === 1 && m.bank.get(kH('k', 0)) === K[0].pubHex, 'E ' + m.E() + ' subs ' + m.submits.length);
  ok('LONE SURVIVOR: minority delay applied (all 8 ids, live 1) but it still acts; 4 submits, 0 rejects', m.submits.length === 4 && m.submits.every(s => s.r === 'tesSUCCESS'));
  await r0.tick(); ok('LONE SURVIVOR: the last key is never DEATH-ed (n >= 2 rule)', m.submits.length === 4);
  m.tokens.delete(LID(0)); const s5 = node(m, 5, { order: [25], live: [25] }), s6 = node(m, 6, { order: [26], live: [26] });
  await s5.tick(); await s6.tick(); ok('TAKEOVER: standby 0 (K5) plans takeover of slot 0 (n 1, last key burned, standby 10 h old)', s5.lastPlan.some(p => p.kind === 'O') && s6.lastPlan.some(p => p.kind === 'O'));
  await s6.tick(); ok('TAKEOVER: standby 1 waits fallbackMs (standby 0 first)', !m.submits.some(s => s.from === addressOfPub(K[6].pubHex)));
  await s5.tick(); const tk = m.submits[m.submits.length - 1]; ok('TAKEOVER: standby 0 submits its own promotion (S0 = 0x20 | own sig) -> roster {K5}, n 1, M 1, epoch 27', tk.from === addressOfPub(K[5].pubHex) && tk.r === 'tesSUCCESS' && m.bank.get(kH('k', 0)) === K[5].pubHex && m.E() === 27);
  adv(11 * 60_000); await s6.tick(); await s6.tick(); ok('TAKEOVER: standby 1 sees n 1 with a live key -> no duplicate', m.submits.length === 5); }
{ const m = world(); for (const i of [1, 2, 3, 4]) { m.tokens.delete(LID(i)); } m.setRoster([[0, K[0]]]); m.tokens.delete(LID(0)); m.bank.set(kH('t', 0), u32h(m.now - 1800));
  const s5 = node(m, 5); await s5.tick(); await s5.tick(); ok('TAKEOVER: standby registered 30 min ago (< SBA 1 h) -> not planned', !s5.lastPlan.some(p => p.kind === 'O') && m.submits.length === 0);
  m.bank.set(kH('t', 0), u32h(m.now - 2 * H)); m.params.DTH = DTH(21600, 1); const s5b = node(m, 5); await s5b.tick(); ok('TAKEOVER: FLG bit1 off -> not planned', !s5b.lastPlan.some(p => p.kind === 'O'));
  const inv = takeoverInvoke(POOL, 0, K[5].pubHex, 9, 1, 'CD'.repeat(64)); ok('TAKEOVER invoke: S0 key index 0x21 for standby 1', inv.HookParameters[4].HookParameter.HookParameterValue.startsWith('21')); }
// ===== 6: duplicate-submitter race =====
{ const m = world(); m.tokens.delete(LID(4)); const a = node(m, 0, { order: [20, 21] }), b = node(m, 1, { order: [21, 20] });   // split brain: both think they are rank 0
  await a.tick(); await b.tick(); await a.tick(); await b.tick();
  ok('race (both rank 0, sequential): the second sees the op gone on its fresh read -> exactly 1 submit', m.submits.length === 1 && m.submits[0].r === 'tesSUCCESS'); }
{ const m = world(); m.tokens.delete(LID(4)); const a = node(m, 0, { order: [20] }), b = node(m, 1, { order: [21] });
  await a.tick(); await b.tick(); const pa = a.tick(), pb = b.tick(); await Promise.all([pa, pb]);
  const succ = m.submits.filter(s => s.r === 'tesSUCCESS').length, rej = m.submits.filter(s => s.r !== 'tesSUCCESS').length;
  ok('race (concurrent, both rank 0): at most 1 success, the loser pays at most 1 rejected fee', succ === 1 && rej <= 1 && m.E() === 23, 'succ ' + succ + ' rej ' + rej);
  for (let t = 0; t < 3; t++) { adv(11 * 60_000); await a.tick(); await b.tick(); } ok('race: no further submits after the epoch moved', m.submits.length === succ + rej); }
{ const m = world(); m.tokens.delete(LID(4)); const ns = [0, 1, 2, 3].map(i => node(m, i)); for (let t = 0; t < 8; t++) { for (const n of ns) await n.tick(); adv(4 * 60_000); }
  ok('4 nodes, shared payer order, 32 ticks: exactly 1 DEATH submit cluster-wide', m.submits.length === 1); }
{ const m = world(); m.tokens.delete(LID(4)); const live = [20, 21, 22]; const a = node(m, 0, { order: [20], live: [20] }); await a.tick(); adv(60_000); await a.tick();
  ok('partition minority (I see 1 of 8): rank 0 in my view still waits the minority delay (index 0 -> 0 min)', m.submits.length === 1);
  const m2 = world(); m2.tokens.delete(LID(4)); const c = node(m2, 3, { order: [23], live: [23] }); await c.tick(); adv(60_000); await c.tick(); adv(30 * 60_000); await c.tick();
  ok('partition minority: id 23 (index 3) waits 45 min before acting alone', m2.submits.length === 0); adv(16 * 60_000); await c.tick(); ok('partition minority: id 23 acts after its deterministic delay', m2.submits.length === 1); }
// ===== 7: epoch bump guard =====
{ const m = world(); m.tokens.delete(LID(4)); let idle = false, busy = false; const a = node(m, 0, { idle: () => idle, busy: () => busy });
  await a.tick(); await a.tick(); ok('epoch bump: DEATH deferred while the session is not idle', m.submits.length === 0 && a.last.some(x => /deferred/.test(x.skip || '')));
  idle = true; busy = true; await a.tick(); ok('epoch bump: DEATH deferred while a lease-ops proposal (old-epoch N/E signatures) is in flight', m.submits.length === 0);
  busy = false; await a.tick(); ok('epoch bump: idle + nothing in flight -> DEATH submitted', m.submits.length === 1 && m.E() === 23); }
{ const m = world(); for (const i of [1, 2, 3, 4]) m.tokens.delete(LID(i)); m.setRoster([[0, K[0]]]); m.tokens.delete(LID(0)); const s5 = node(m, 5, { idle: () => false });
  await s5.tick(); await s5.tick(); ok('epoch bump: TAKEOVER deferred while not idle', m.submits.length === 0); }
// ===== 8: fee guard =====
{ const m = world(); m.tokens.delete(LID(4)); m.acct.get(addressOfPub(K[0].pubHex)).Balance = '4100000'; const a = node(m, 0); await a.tick(); await a.tick();
  ok('fee guard: wallet 4.1 XAH - fee 0.15 < min 4 XAH -> no submit', m.submits.length === 0 && a.last.some(x => /wallet/.test(x.skip || '')));
  const b = node(m, 0, { fee: 300000 }); m.acct.get(addressOfPub(K[0].pubHex)).Balance = '20000000'; await b.tick(); await b.tick(); ok('fee guard: fee 0.3 XAH > cap 0.25 -> no submit', m.submits.length === 0 && b.last.some(x => /cap/.test(x.skip || '')));
  const c = node(m, 0, { policy: { maxPerDay: 1 } }); await c.tick(); await c.tick(); ok('fee guard: 1st DEATH allowed', m.submits.length === 1);
  m.tokens.delete(LID(3)); adv(11 * 60_000); await c.tick(); await c.tick(); ok('fee guard: maxPerDay 1 per kind -> 2nd DEATH refused for 24 h', m.submits.length === 1 && c.last.some(x => /\/day/.test(x.skip || '')));
  const d = node(m, 1); m.setE(m.E()); await d.tick(); await d.tick(); adv(11 * 60_000); await d.tick();
  const m3 = world(); m3.tokens.delete(LID(4)); m3.setE(22); const e = node(m3, 0); await e.tick(); m3.apply = () => 'tecHOOK_REJECTED'; await e.tick(); adv(60_000); await e.tick(); adv(11 * 60_000); await e.tick();
  ok('fee guard: a hook-rejected op key backs off 6 h (1 fee, not one per tick)', m3.submits.length === 1 && e.last.some(x => /backoff/.test(x.skip || '')), JSON.stringify(e.last)); }
// ===== 9: in-flight dedupe =====
{ const m = world(); m.tokens.delete(LID(4)); const a = node(m, 0); const rel = a.relayer, sub0 = rel.submit; rel.submit = async sg => ({ submitted: true, engine_result: 'terQUEUED', hash: sg.hash });
  await a.tick(); await a.tick(); adv(11 * 60_000); await a.tick(); await a.tick(); ok('in flight (queued, not validated): op blocked, no second submit', a.st.sub.length === 1 && a.last[0].wait); }
// ===== 10: relayer mainnet kinds =====
{ const pol = { url: 'https://xahau.network', pool: POOL, maxFeeDrops: 250000, rosterAuto: true }, b = t => ({ ...t, NetworkID: 21337, Fee: '150000', Sequence: 1, SigningPubKey: K[0].pubHex });
  const D = b(deathInvoke(POOL, 0x43, 22)), DS = b(deathInvoke(POOL, 0x51)), T = b(tidyInvoke(POOL, 2)), L = b(bindInvoke(POOL, K[0].pubHex, LID(0), 0, 'AB'.repeat(64))), O = b(takeoverInvoke(POOL, 0, K[5].pubHex, 9, 0, 'CD'.repeat(64)));
  ok('relayer: D (roster, NEP) / D (standby) / T / L / O accepted with rosterAuto', mainnetKind(D, pol) === 'D' && mainnetKind(DS, pol) === 'D' && mainnetKind(T, pol) === 'T' && mainnetKind(L, pol) === 'L' && mainnetKind(O, pol) === 'O');
  ok('relayer: all refused without rosterAuto (and no autoReplace)', [D, DS, T, L, O].every(x => mainnetKind(x, { ...pol, rosterAuto: false }) === null));
  ok('relayer: fee above cap refused', mainnetKind({ ...D, Fee: '250001' }, pol) === null);
  ok('relayer: extra param / memo / amount / wrong NSL refused', mainnetKind({ ...T, HookParameters: [...T.HookParameters, { HookParameter: { HookParameterName: '4E4B59', HookParameterValue: '00' } }] }, pol) === null && mainnetKind({ ...D, Memos: [] }, pol) === null && mainnetKind({ ...D, Amount: '1' }, pol) === null && mainnetKind(b(tidyInvoke(POOL, 7)), pol) === null);
  ok('relayer: roster D without NEP refused; standby D with NEP refused', mainnetKind(b({ ...D, HookParameters: D.HookParameters.slice(0, 2) }), pol) === null && mainnetKind(b({ ...DS, HookParameters: [...DS.HookParameters, D.HookParameters[2]] }), pol) === null);
  ok('relayer: takeover with roster key index 00 (not a standby self-signature) refused as O', mainnetKind(b({ ...O, HookParameters: [...O.HookParameters.slice(0, 4), { HookParameter: { HookParameterName: '5330', HookParameterValue: '00' + 'CD'.repeat(64) } }] }), pol) === null);
  ok('relayer: testnet NetworkID / other destination refused', mainnetKind({ ...D, NetworkID: 21338 }, pol) === null && mainnetKind({ ...D, Destination: 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' }, pol) === null); }
writeFileSync(new URL('./results-t2653-roster-auto.json', import.meta.url), JSON.stringify({ fails, results }, null, 1));
console.log(fails ? fails + ' FAIL' : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
