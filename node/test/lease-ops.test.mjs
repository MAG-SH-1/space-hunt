// Local multi-node test of cluster lease/roster ops (src/lease-ops.mjs): 5 nodes, on-ledger threshold M=3, node loss, tampering.
// Offline: in-process mesh, fake read-only chain, fake relayer (records the Invoke; nothing is submitted anywhere).
import { createHash, generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Net } from '../src/net.mjs';
import { LeaseOps, rosterDigest, edPubKeyObject } from '../src/lease-ops.mjs';
import * as BL from '../src/bootstrap-lease.mjs';
import { verifyEnvelope, loadSettings, writeEnvelope, settingsWhy } from '../src/cluster-settings.mjs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountIdOf, addressOfPub } from '../src/xahau.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', P20 = accountIdOf(POOL);
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [mk(), mk(), mk(), mk(), mk(), mk()];   // 5 members + 1 standby spare (id 5)
const uri = per => { const b = Buffer.alloc(60); b.write('evrleaseL', 0, 'latin1'); b.writeBigUInt64BE(BigInt('0x' + xfl(per)), 31); return Buffer.from(b.toString('base64')).toString('hex'); };
function xfl(v) { let m = BigInt(Math.round(v * 1e15)), e = -15; while (m >= 10n ** 16n) { m /= 10n; e++; } while (m < 10n ** 15n) { m *= 10n; e--; } return ((1n << 62n) | (BigInt(e + 97) << 54n) | m).toString(16); }
const LID = i => createHash('sha256').update('lid' + i).digest('hex').toUpperCase();
const NOW = 848_000_000;
function world() {
  const st = { now: NOW, E: 7, T: NOW - 90_000, roster: KEYS.slice(0, 5).map((k, i) => ({ slot: i, pubHex: k.pubHex })),
    rows: [0, 1, 2, 3, 4].map(i => ({ row: i, lid: LID(i), host20: Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), country: 'C' + i })),
    hz: Object.fromEntries([0, 1, 2, 3, 4].map(i => [LID(i), NOW + (i === 2 ? 600 : 3000)])) };   // only lease 2 is due
  const chain = (over = {}) => ({ now: async () => st.now, roster: async () => ({ keys: st.roster, M: 3, N: st.roster.length, E: st.E, T: st.T, RLT: 86400 }), table: async () => st.rows,
    prepaid: async lid => (over.hz && over.hz[lid]) ?? st.hz[lid] ?? 0, token: async lid => ({ Owner: POOL, URI: uri(0.001) }), spentToday: async () => 0,
    hookParams: async () => ({ PPC: 0.011, DCP: 2, MXM: 1, MSZ: 3600, AHD: 7200 }), messageKey: async () => null, hostWhy: async () => null });
  return { st, chain };
}
class TNet extends Net { connected() { return []; } }
const SETTINGS = () => ({ v: 3, peers: KEYS.slice(0, 5).map((k, id) => ({ id, host: 'h' + id, port: 4000 + id, pub: k.pubHex })), candidates: [{ host: 'h5', port: 4005 }], timing: { hbMs: 1000 } });
function cluster({ deadMs = 1e9, tamper = {}, probes = {} } = {}) {
  const net = new Net({ latency: 2 }), w = world(), sent = [], pushes = [], adopted = [];
  const peers = KEYS.map((k, id) => ({ id, pub: k.pubHex }));
  const nodes = KEYS.map((key, id) => {
    const view = { join: (i, h) => net.join(i, h), send: (f, t, m) => net.send(f, t, m), broadcast: (f, m) => net.broadcast(f, m), connected: () => [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id)) };
    const relayer = { address: addressOfPub(key.pubHex), prepare: async inv => ({ tx: inv, hash: 'H' + sent.length }), submit: async s => { sent.push({ by: id, inv: s.tx }); return { submitted: false, refused: 'test: no submit' }; } };
    const probe = async (h, p) => (probes[id] || probes.all || (() => null))(h, p);
    return new LeaseOps({ id, key, net: view, peers, chain: w.chain(tamper[id] || {}), relayer, pool: POOL, policy: { deadMs, loopMs: 1e9 },
      settings: id < 5 ? SETTINGS() : null, probe, push: async (h, p, env) => { pushes.push({ by: id, h, p, env }); return 'ok'; }, onEnvelope: env => adopted.push({ id, v: env.settings.v }) });
  });
  return { net, w, nodes, sent, pushes, adopted };
}
const params = inv => Object.fromEntries(inv.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString(), p.HookParameter.HookParameterValue]));
function sigsValid(inv, digest, roster) {
  const p = params(inv), used = new Set(); let good = 0;
  for (let i = 0; i < 5; i++) { const s = p['S' + i]; if (!s) continue; const b = Buffer.from(s, 'hex'), ki = b[0]; if (used.has(ki)) return -1; used.add(ki);
    const k = roster.find(r => r.slot === ki); if (!k || !edVerify(null, digest, edPubKeyObject(k.pubHex), b.subarray(1))) return -1; good++; }
  return good;
}
// 1. all 5 up: leader (id 0) extends only the due lease, >= 3 valid roster signatures, digest = hook formula
{ const c = cluster(); await c.nodes[0].tick(); await sleep(60);
  const e = c.sent.filter(s => params(s.inv).LOP === '45');
  ok('5 up: exactly one extend Invoke, by the leader', e.length === 1 && e[0].by === 0, JSON.stringify(c.sent.map(s => s.by)));
  const p = params(e[0].inv), lxp = parseInt(p.LXP, 16);
  ok('extend targets the due lease (2), MOM 1', p.LID === LID(2) && p.MOM === '01');
  const d = createHash('sha512').update(Buffer.concat([Buffer.from('SHEVR-LEASE1'), P20, Buffer.from('E'), Buffer.from(LID(2), 'hex'), Buffer.from([1]), Buffer.from(p.LXP, 'hex'), Buffer.from((NOW + 600).toString(16).padStart(8, '0'), 'hex')])).digest().subarray(0, 32);
  ok('>= 3 valid distinct roster signatures over the hook digest', sigsValid(e[0].inv, d, c.w.st.roster) >= 3, 'lxp-now=' + (lxp - NOW));
  ok('Destination = pool, Account = leader relayer', e[0].inv.Destination === POOL && e[0].inv.Account === addressOfPub(KEYS[0].pubHex));
  await c.nodes[0].tick(); await sleep(30); ok('no duplicate extend on the next tick (dedupe by prepaid-until)', c.sent.length === 1);
  ok('followers never relay', c.nodes.slice(1).every(n => !n.events.some(x => x[1] === 'relayed'))); }
// 2. node loss: 0 and 4 down (3 live) -> new leader id 1 extends with exactly the 3 live signatures
{ const c = cluster(); c.net.kill(0); c.net.kill(4);
  const r0 = await c.nodes[0].tick(); await c.nodes[2].tick(); await c.nodes[1].tick(); await sleep(60);
  ok('2 of 5 down: id 2 is not coordinator, id 1 is', c.sent.length === 1 && c.sent[0].by === 1);
  const p = params(c.sent[0].inv), idx = Object.keys(p).filter(k => /^S\d$/.test(k)).map(k => parseInt(p[k].slice(0, 2), 16)).sort();
  ok('signatures from live slots 1,2,3 only', JSON.stringify(idx) === '[1,2,3]', JSON.stringify(idx)); }
// 3. 3 of 5 down -> no quorum, nothing relayed
{ const c = cluster(); [0, 1, 4].forEach(i => c.net.kill(i)); await c.nodes[2].tick(); await c.nodes[3].tick(); await sleep(60);
  ok('3 of 5 down: no Invoke (below M=3)', c.sent.length === 0); }
// 4. tampering / disagreement: two followers see a different prepaid-until -> they refuse; with 3 honest still OK; with 3 refusing -> nothing
{ const bad = { hz: { [LID(2)]: NOW + 601 } };
  let c = cluster({ tamper: { 1: bad, 2: bad } }); await c.nodes[0].tick(); await sleep(60);
  ok('2 followers refuse (other ledger view), 3 agree -> extend goes', c.sent.length === 1 && sigsValid(c.sent[0].inv, BL.extendDigest(P20, LID(2), 1, parseInt(params(c.sent[0].inv).LXP, 16), NOW + 600), c.w.st.roster) === 3);
  ok('refusal reason logged', c.nodes[1].events.some(e => e[1] === 'refuse' && /prepaid/.test(e[3])));
  c = cluster({ tamper: { 1: bad, 2: bad, 3: bad } }); await c.nodes[0].tick(); await sleep(60);
  ok('3 followers refuse -> no Invoke', c.sent.length === 0);
  // a forged proposal (lease not due) sent straight to followers is refused by every node
  c = cluster(); c.net.broadcast(0, { t: 'lops?', kind: 'E', b: { lid: LID(1), mom: 1, lxp: NOW + 600, hz: NOW + 3000 } }); await sleep(40);
  ok('forged "extend a lease not due" -> all followers refuse', [1, 2, 3, 4].every(i => c.nodes[i].events.some(e => e[1] === 'refuse' && /not due/.test(e[3]))));
  c = cluster(); c.net.broadcast(0, { t: 'lops?', kind: 'E', b: { lid: LID(9), mom: 1, lxp: NOW + 600, hz: 0 } }); await sleep(40);
  ok('forged "unknown LID" -> refused', c.nodes[3].events.some(e => e[1] === 'refuse' && /not in the lease table/.test(e[3])));
  c = cluster(); c.net.broadcast(0, { t: 'lops?', kind: 'E', b: { lid: LID(2), mom: 2, lxp: NOW + 600, hz: NOW + 600 } }); await sleep(40);
  ok('forged "MOM 2 > MXM 1" -> refused', c.nodes[3].events.some(e => e[1] === 'refuse' && /MOM/.test(e[3])));
  // a bad signature from a follower is not counted
  c = cluster(); c.nodes[1].sign = () => '00'.repeat(64); await c.nodes[0].tick(); await sleep(60);
  const ps = c.sent[0] && params(c.sent[0].inv), ix = ps ? Object.keys(ps).filter(k => /^S\d$/.test(k)).map(k => ps[k].slice(0, 2)) : [];
  ok('bad signature from a follower is rejected and not used', c.sent.length === 1 && !ix.includes('01') && c.nodes[0].events.some(e => e[1] === 'bad signature from slot'), ix.join(',')); }
// 5. rotation: node 4 dead for > deadMs, standby spare (id 5) is live -> OP N slot 4 -> spare key, epoch 7, >= 3 sigs, hook digest
{ const c = cluster({ deadMs: 20 }); c.net.kill(4);
  for (const n of c.nodes) n.seenAt.set(4, Date.now() - 1000);
  c.nodes.forEach(n => n.policy.extend = false); await c.nodes[0].tick(); await sleep(60);
  const r = c.sent.filter(s => params(s.inv).OP === '4E');
  ok('rotation Invoke built (OP N)', r.length === 1);
  const p = params(r[0]?.inv || { HookParameters: [] });
  ok('slot 4 -> standby key, NEP = epoch 7', p.NSL === '04' && p.NKY === KEYS[5].pubHex && p.NEP === '00000007');
  const d = createHash('sha512').update(Buffer.concat([Buffer.from('SHEVR-ROSTER1'), P20, Buffer.from([4]), Buffer.from(KEYS[5].pubHex, 'hex'), Buffer.from('00000007', 'hex')])).digest().subarray(0, 32);
  ok('rosterDigest = roster hook formula; >= 3 valid sigs of CURRENT roster keys', rosterDigest(P20, 4, KEYS[5].pubHex, 7).equals(d) && sigsValid(r[0].inv, d, c.w.st.roster) >= 3);
  ok('spare (not in roster) did not sign', !Object.keys(p).some(k => /^S\d$/.test(k) && p[k].startsWith('05'))); }
{ const c = cluster({ deadMs: 1e9 }); c.net.kill(4); c.nodes.forEach(n => n.policy.extend = false); await c.nodes[0].tick(); await sleep(40);
  ok('rotation waits until the node is dead >= deadMs', c.sent.length === 0); }
{ const c = cluster({ deadMs: 20 }); c.w.st.T = NOW - 100; c.net.kill(4); for (const n of c.nodes) n.seenAt.set(4, 0); c.nodes.forEach(n => n.policy.extend = false); await c.nodes[0].tick(); await sleep(40);
  ok('rotation respects RLT (1 change / 24 h)', c.sent.length === 0 && c.nodes[0].events.some(e => /RLT/.test(e[3] || ''))); }
{ const c = cluster({ deadMs: 20 }); c.nodes.forEach(n => n.policy.extend = false);
  c.net.broadcast(0, { t: 'lops?', kind: 'N', b: { slot: 3, newKey: KEYS[5].pubHex, epoch: 7 } }); await sleep(40);
  ok('forged "replace a live node" -> refused', c.nodes[1].events.some(e => e[1] === 'refuse' && /alive/.test(e[3])));
  const out = mk(); c.net.broadcast(0, { t: 'lops?', kind: 'N', b: { slot: 4, newKey: out.pubHex, epoch: 7 } }); await sleep(40);
  ok('forged "put an outside key in" -> refused', c.nodes[1].events.some(e => e[1] === 'refuse' && /not a cluster peer/.test(e[3]))); }
// 6. standby -> member: candidate h5 probes as standby with KEYS[5] -> settings v4 (+ peer id 5) signed by >= 3, pushed, adopted by members
{ const good = async (h, p) => h === 'h5' ? { pub: KEYS[5].pubHex, state: 'standby' } : null;
  let c = cluster({ probes: { all: good } }); c.nodes.forEach(n => { n.policy.extend = false; n.policy.rotate = false; }); await c.nodes[0].tick(); await sleep(60);
  if (process.env.DBG) console.log(c.nodes[0].events, c.nodes[1].events);
  ok('settings v4 pushed once to the standby (POST /join)', c.pushes.length === 1 && c.pushes[0].h === 'h5' && c.pushes[0].env.settings.v === 4);
  const env = c.pushes[0]?.env, roster = { keys: c.w.st.roster, M: 3 };
  ok('envelope valid against the on-ledger roster (>= 3 sigs)', env && verifyEnvelope(env, roster).ok, env && verifyEnvelope(env, roster).good + ' sigs');
  ok('new peer id 5 = standby key, candidate removed', env && env.settings.peers.some(p => p.id === 5 && p.pub === KEYS[5].pubHex) && env.settings.candidates.length === 0);
  ok('all live members adopt v4', [0, 1, 2, 3, 4].every(i => c.adopted.some(a => a.id === i && a.v === 4)), JSON.stringify(c.adopted.map(a => a.id)));
  ok('standby itself refuses to sign (not in roster)', !env.sigs.some(s => s.slot === 5));
  const forged = { ...env, sigs: env.sigs.slice(0, 2) }; ok('2-signature envelope refused', !verifyEnvelope(forged, roster).ok);
  const tampered = { settings: { ...env.settings, peers: env.settings.peers.map(p => p.id === 5 ? { ...p, host: 'evil' } : p) }, sigs: env.sigs }; ok('edited envelope refused', !verifyEnvelope(tampered, roster).ok);
  const d = mkdtempSync(join(tmpdir(), 'shs-')), cf = join(d, 'cluster.json'), sf = join(d, 'cluster.signed.json');
  writeFileSync(cf, JSON.stringify(SETTINGS())); writeEnvelope(sf, env);
  ok('node start: signed v4 beats owner cluster.json v3', loadSettings(cf, sf).from === 'signed' && loadSettings(cf, sf).settings.v === 4);
  writeFileSync(cf, JSON.stringify({ ...SETTINGS(), v: 9 })); ok('owner cluster.json with higher v wins back', loadSettings(cf, sf).from === 'owner');
  ok('secret-looking field refused in settings', settingsWhy({ ...SETTINGS(), seed: 'x' }) !== null);
  // two members see a different key at h5 -> they refuse; still 3 honest -> goes; 3 disagree -> nothing
  const evil = async () => ({ pub: KEYS[4].pubHex, state: 'standby' });
  c = cluster({ probes: { all: good, 1: evil, 2: evil, 3: evil } }); c.nodes.forEach(n => { n.policy.extend = false; n.policy.rotate = false; }); await c.nodes[0].tick(); await sleep(60);
  ok('3 members cannot confirm the standby key -> no settings change', c.pushes.length === 0 && c.nodes[1].events.some(e => /probe/.test(e[3] || '')));
  // then rotation brings the new member into the roster: id 5 is now a live peer, slot 4 dead >= deadMs
  c = cluster({ deadMs: 20 }); c.net.kill(4); c.nodes.forEach(n => { n.seenAt.set(4, 0); n.policy.extend = false; }); await c.nodes[0].tick(); await sleep(60);
  ok('after join: rotation gives slot 4 to the new member', c.sent.some(s => params(s.inv).OP === '4E' && params(s.inv).NKY === KEYS[5].pubHex)); }
// 8. t2063u one-shot rotation: rotate=false + rotateOnce {slot, epoch} -> exactly that slot at that roster epoch, nothing otherwise
const once = async (o, extra = {}) => { const c = cluster({ deadMs: 20 }); c.net.kill(4); c.nodes.forEach(n => { n.seenAt.set(4, Date.now() - 1000); n.policy.extend = false; n.policy.rotate = false; n.policy.rotateOnce = o; Object.assign(n.policy, extra); });
  await c.nodes[0].tick(); await sleep(60); return c.sent.filter(s => params(s.inv).OP === '4E'); };
{ let r = await once({ slot: 4, epoch: 7 }); ok('one-shot: rotate off + rotateOnce slot 4 epoch 7 -> one N into slot 4', r.length === 1 && params(r[0].inv).NSL === '04');
  r = await once({ slot: 4, epoch: 6 }); ok('one-shot: wrong epoch (already rotated) -> no N', r.length === 0);
  r = await once({ slot: 3, epoch: 7 }); ok('one-shot: other slot alive -> no N (dead slot 4 not touched)', r.length === 0);
  r = await once(null); ok('rotate off and no one-shot -> no N', r.length === 0); }
// 9. t2064u payer failover: coordOrder [3,4,0] + coordMinDrops: an unfunded node is skipped, the next funded one coordinates
{ const c = cluster(); const bal = { 3: 1_000_000, 4: 9_000_000, 0: 9_000_000 };
  c.nodes.forEach(n => { n.policy.coordOrder = [3, 4, 0]; n.policy.coordMinDrops = 3_000_000; n.chain = { ...n.chain, xahBalance: async a => { const id = KEYS.findIndex(k => addressOfPub(k.pubHex) === a); return bal[id] ?? 0; } }; });
  const ids = await Promise.all(c.nodes.map(n => n.coordId())); ok('failover: DE-like node 3 below 3 XAH -> every node picks node 4', ids.every(x => x === 4), ids.join(','));
  bal[4] = 100; c.nodes.forEach(n => n.balCache = null); const ids2 = await Promise.all(c.nodes.map(n => n.coordId())); ok('failover: 3 and 4 unfunded -> node 0', ids2.every(x => x === 0), ids2.join(','));
  bal[0] = 0; c.nodes.forEach(n => n.balCache = null); const ids3 = await Promise.all(c.nodes.map(n => n.coordId())); ok('failover: nobody funded -> plain order (node 3)', ids3.every(x => x === 3), ids3.join(','));
  c.nodes.forEach(n => { n.policy.coordMinDrops = 0; n.balCache = null; }); const ids4 = await Promise.all(c.nodes.map(n => n.coordId())); ok('no threshold -> coordOrder as before (node 3)', ids4.every(x => x === 3)); }
// 7. top-up stays unsigned (roster hook F) via NodeFunder; acquire needs pickHost (verified evrPanel) - not run here (needs host data)
writeFileSync(new URL('./results-lease-ops.json', import.meta.url), JSON.stringify({ when: new Date().toISOString(), fails, results }, null, 1));
console.log(fails ? `\n${fails} FAILED` : `\nall ${results.length} passed`); process.exit(fails ? 1 : 0);
