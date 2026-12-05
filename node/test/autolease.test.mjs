import { createECDH as __e } from 'node:crypto'; globalThis.__ecdh = __e;
// t1998u option A, local: 5 roster nodes (M=3) with CLUSTER-ONLY test keys. Covers: key distribution over the mesh (sealed, roster only,
// 0600), autonomous acquire (evernode.app list -> HostPicker -> majority-signed LOP A), host reply decrypted with the cluster MessageKey,
// bundle upload with the cluster owner key (zip + payload chunks; fake HotPocket), standby -> member via majority-signed settings (/join),
// rotation of a dead slot to the new node. Offline: in-process mesh, fake ledger + relayer; test keys only, in a temp dir.
import { createHash, generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, symlinkSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Net } from '../src/net.mjs';
import { LeaseOps, edPubKeyObject } from '../src/lease-ops.mjs';
import { newClusterSecrets, publicOf, saveSecrets, SecretsSync, secretsFile, secretsDir, sealTo } from '../src/cluster-secrets.mjs';
import { pickHostVia, EVT_KEY } from '../src/autolease.mjs';
import { verifyEnvelope } from '../src/cluster-settings.mjs';
import { encryptSecp256k1, leaseAcquireDigest } from '../src/lease-crypto.mjs';
import { HostPicker } from '../picker/host-picker.mjs';
import { accountIdOf, addressOfPub, addressOfId } from '../src/xahau.mjs';
const results = []; let fails = 0;
const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', P20 = accountIdOf(POOL), NOW = 848_000_000;
const mk = () => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pubHex: ('ED' + Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex')).toUpperCase() }; };
const K = [mk(), mk(), mk(), mk(), mk(), mk(), mk()];   // 0..4 roster, 5 = the node born on the new host, 6 = mesh peer NOT in the roster
const SEC = newClusterSecrets(), PUBS = publicOf(SEC);
const T = mkdtempSync(join(tmpdir(), 'shauto-')), keyDir = i => join(T, 'node' + i, 'key');
// contract dir = the built bundle (dist/contract + dist/payload)
const DIST = new URL('../../bundle/dist/', import.meta.url).pathname, CD = join(T, 'contract');
mkdirSync(CD); for (const n of readdirSync(join(DIST, 'contract'))) if (n !== 'node_modules') copyFileSync(join(DIST, 'contract', n), join(CD, n));
symlinkSync(join(DIST, 'contract', 'node_modules'), join(CD, 'node_modules')); symlinkSync(join(DIST, 'payload'), join(CD, 'payload'));
const MAN = JSON.parse(readFileSync(join(CD, 'payload-manifest.json'))); const CHUNKS = Object.values(MAN.files).reduce((a, f) => a + f.chunks.length, 0);
// ---- fake ledger ----
const HOSTS = ['DE', 'FR', 'PL', 'US', 'FI', 'SE'].map((cc, i) => ({ address: addressOfId(Buffer.alloc(20, 0x70 + i)), cc, msgKey: (() => { const { createECDH } = require_ecdh(); const e = createECDH('secp256k1'); e.generateKeys(); return e.getPublicKey('hex', 'compressed').toUpperCase(); })(), ltk: createHash('sha256').update('ltk' + i).digest('hex').toUpperCase() }));
function require_ecdh() { return { createECDH: (...a) => globalThis.__ecdh(...a) }; }
const L = { now: NOW, roster: K.slice(0, 5).map((k, i) => ({ slot: i, pubHex: k.pubHex })), E: 3, T: NOW - 100000,
  rows: HOSTS.slice(0, 4).map((h, i) => ({ row: i, lid: createHash('sha256').update('lid' + i).digest('hex').toUpperCase(), host20: accountIdOf(h.address).toString('hex').toUpperCase(), country: h.cc })),
  txs: new Map(), acquires: [] };
const chain = { now: async () => L.now, roster: async () => ({ keys: L.roster, M: 3, N: L.roster.length, E: L.E, T: L.T, RLT: 86400 }), table: async () => L.rows,
  prepaid: async () => L.now + 5000, token: async () => null, spentToday: async () => 0, hookParams: async () => ({ PPC: 0.011, DCP: 2, MXM: 1, MSZ: 3600, AHD: 7200 }),
  messageKey: async a => HOSTS.find(h => h.address === a)?.msgKey || null,
  hostCheck: async a => { const h = HOSTS.find(x => x.address === a); return h ? { messageKey: h.msgKey, ltk: h.ltk, offers: [h.ltk], country: h.cc } : { why: 'not registered' }; },
  replyFor: async req => [...L.txs.values()].find(t => t.HookParameters.some(p => p.HookParameter.HookParameterName === EVT_KEY && p.HookParameter.HookParameterValue === req)) || null,
  replyTx: async h => L.txs.get(h) || null };
const params = inv => Object.fromEntries(inv.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString(), p.HookParameter.HookParameterValue]));
// the "lease hook + host": checks >= 3 roster sigs over the acquire digest, adds the row, the host answers encrypted to the CLUSTER MessageKey
async function ledgerSim(inv, hash) {
  const p = params(inv), memoHash = createHash('sha512').update(Buffer.from(JSON.stringify(inv.Memos[0]))).digest();
  L.acquires.push({ inv, hash });
  const host = addressOfId(Buffer.from(p.HST, 'hex')), hrec = HOSTS.find(h => h.address === host);
  const sigs = Object.keys(p).filter(k => /^S\d$/.test(k)).map(k => Buffer.from(p[k], 'hex'));
  inv.__sigs = sigs; if (sigs.length < 3) return;
  L.rows.push({ row: L.rows.length, lid: p.LTK, host20: p.HST, country: hrec.cc });
  const info = { name: 'i1', pubkey: 'ed' + 'ab'.repeat(32), contract_id: 'x', peer_port: '22861', user_port: '26201', gp_tcp_port: '36525', domain: 'new-' + hrec.cc.toLowerCase() + '.example' };
  const { randomBytes } = await import('node:crypto');
  const enc = encryptSecp256k1(PUBS.messageKey, Buffer.from(JSON.stringify(info)), { iv: randomBytes(16), ephemPrivateKey: randomBytes(32) });
  const data = Buffer.concat([Buffer.from([1]), enc]).toString('base64'), rh = createHash('sha256').update('reply' + hash).digest('hex').toUpperCase();
  L.txs.set(rh, { Account: host, Destination: POOL, hash: rh, Memos: [{ Memo: { MemoType: Buffer.from('evnAcquireSuccess').toString('hex'), MemoData: Buffer.from(data).toString('hex') } }], HookParameters: [{ HookParameter: { HookParameterName: EVT_KEY, HookParameterValue: hash } }] });
}
// ---- fake HotPocket + the new instance ----
const uploads = []; let born = null;
const hp = { connect: async (url, ownerPriv) => { const u = { url, owner: publicOf({ ...SEC, ownerPriv }).owner, frames: [] }; uploads.push(u);
  return { serialize: o => Buffer.concat([Buffer.from('BSON'), Buffer.from(o.type), Buffer.from([0]), o.content]), submit: async b => { u.frames.push(b); return 'accepted'; }, close: async () => { u.closed = true; if (u.frames.length === CHUNKS + 2) born = { host: new URL(url).hostname, key: K[5] }; } }; } };
const net = new Net({ latency: 2 }), nodes = new Map(), log = [];
const live = id => [...net.nodes.keys()].filter(x => x !== id && !net.down.has(x) && !net.down.has(id));
const view = id => ({ join: (i, h) => net.join(i, h), send: (f, t, m) => net.send(f, t, m), broadcast: (f, m) => net.broadcast(f, m), connected: () => live(id) });
let settings = { v: 1, peers: [0, 1, 2, 3, 4, 6].map(id => ({ id, host: 'h' + id, port: 4000 + id, pub: K[id].pubHex })), candidates: [], ops: { enabled: true, owner: PUBS.owner, messageKey: PUBS.messageKey } };
const sent = [];
function makeNode(id, s, { holder = false, picker = true } = {}) {
  if (holder) saveSecrets(keyDir(id), SEC);
  const v = view(id), key = K[id], peers = s.peers.map(p => ({ id: p.id, pub: p.pub }));
  const secrets = new SecretsSync({ id, key, keyDir: keyDir(id), net: v, peers, ops: s.ops, roster: chain.roster, serveGapMs: 0, log: (...a) => log.push([id, ...a]) });
  const relayer = { address: addressOfPub(key.pubHex), prepare: async inv => ({ tx: inv, hash: createHash('sha256').update(JSON.stringify(inv) + Math.random()).digest('hex').toUpperCase() }),
    submit: async sg => { sent.push({ by: id, inv: sg.tx, hash: sg.hash }); if (params(sg.tx).LOP === '41') await ledgerSim(sg.tx, sg.hash); return { submitted: true, engine_result: 'tesSUCCESS' }; } };
  const hp_picker = new HostPicker({ hardCap: 0.011 });
  const n = new LeaseOps({ id, key, net: v, peers, chain, relayer, pool: POOL, owner: s.ops.owner, settings: s, secrets, hp, contractDir: CD,
    policy: { loopMs: 1e9, deadMs: 20, uploadGapMs: 0, extend: false, target: 5, autoReplace: true, hardCap: 0.011 },
    pickHost: picker ? () => pickHostVia({ fetchHosts: async () => HOSTS.map(h => ({ address: h.address, countryCode: h.cc, maxInstances: 3, activeInstances: 1, lastHeartbeatIndex: Math.floor(Date.now() / 1000), version: '1.0.0', hostReputation: 250, leaseAmount: '0.001', registered: true, verifiedEvrPanel: h.cc === 'FI' ? 1 : 0, domain: 'x' })), picker: hp_picker, chain,
      leasedHosts: L.rows.map(r => addressOfId(Buffer.from(r.host20, 'hex'))), leasedCountries: L.rows.map(r => r.country) }) : null,
    probe: async (h, p) => born && h === born.host ? { pub: born.key.pubHex, state: nodes.has(5) ? 'mesh' : 'standby' } : null,
    push: async (h, p, env) => { if (!born || h !== born.host) return 'no such host'; const r = verifyEnvelope(env, await chain.roster()); if (!r.ok || !env.settings.peers.some(x => x.pub === born.key.pubHex)) return 'refused'; joined.push(env.settings.v); return 'adopted v' + env.settings.v; },
    onEnvelope: env => adoptAll.push({ id, v: env.settings.v }) });
  nodes.set(id, n); return n;
}
const joined = [], adoptAll = [];
for (const id of [0, 1, 2, 3, 4, 6]) makeNode(id, settings, { holder: id === 0 });
// 1. key distribution
for (const id of [1, 2, 3, 4, 6]) nodes.get(id).secrets.ask(); await sleep(150);
ok('roster nodes 1-4 received the cluster keys (sealed box, public parts match settings)', [1, 2, 3, 4].every(i => nodes.get(i).secrets.has()));
ok('mesh peer 6 (not in the roster) was refused', !nodes.get(6).secrets.has() && log.some(l => l[0] === 0 && /refused to node 6/.test(l.slice(1).join(' '))));
ok('key files 0600 in a 0700 dir, outside the node key dir', [1, 2, 3, 4].every(i => (statSync(secretsFile(keyDir(i))).mode & 0o777) === 0o600 && (statSync(secretsDir(keyDir(i))).mode & 0o777) === 0o700));
ok('no private key text in any log line', !JSON.stringify(log).includes(SEC.ownerPriv) && !JSON.stringify(log).includes(SEC.msgPriv.slice(2)));
{ const evil = newClusterSecrets(); const box = await sealTo(K[6].pubHex, evil); await nodes.get(6).secrets.onMsg(1, { t: 'sec!', box });
  ok('keys that do not match settings.ops are refused', !nodes.get(6).secrets.has()); }
{ const { seedBody, acceptSeed } = await import('../src/cluster-secrets.mjs');
  const fresh = { id: 9, key: K[6], keyDir: join(T, 'node9', 'key'), ops: settings.ops, sec: null, log: () => {} };
  const other = newClusterSecrets(); const forgedSig = { ...(await seedBody(K[6].pubHex, SEC)), sig: (await seedBody(K[6].pubHex, other)).sig };
  ok('owner seed with a foreign signature -> refused', /not signed/.test(await acceptSeed(fresh, forgedSig)));
  ok('owner seed sealed to another node -> refused', /not for this node/.test(await acceptSeed(fresh, await seedBody(K[1].pubHex, SEC))));
  ok('owner seed (sealed to this node, owner-signed) -> stored 0600', (await acceptSeed(fresh, await seedBody(K[6].pubHex, SEC))) === 'stored' && (statSync(secretsFile(fresh.keyDir)).mode & 0o777) === 0o600); }
// 2. autonomous acquire by the leader (id 0): t2017u REPLACEMENT only: roster node 4 is dead (off the mesh > deadMs, no /health) and its
//    lease is gone (4 leases) -> one replacement lease; verified evrPanel host (FI) first
net.down.add(4); await sleep(40);
let r = await nodes.get(0).tick().catch(e => console.log('TICKERR', e.stack)); await sleep(120); if (process.env.DBG) console.log(nodes.get(0).events, nodes.get(1).events.slice(-3));
const acq = sent.filter(s => params(s.inv).LOP === '41');
ok('one acquire Invoke relayed by the leader', acq.length === 1 && acq[0].by === 0, JSON.stringify(sent.map(s => params(s.inv).LOP)));
const ap = params(acq[0].inv), ahost = addressOfId(Buffer.from(ap.HST, 'hex'));
ok('picked the verified evrPanel host (FI), not an already-leased country', ahost === HOSTS[4].address);
{ const memoHash = createHash('sha512').update(Buffer.from(JSON.stringify(acq[0].inv.Memos[0].Memo.MemoData ? acq[0].inv.Memos[0] : acq[0].inv.Memos[0]))).digest();
  const sigs = acq[0].inv.__sigs; ok('>= 3 roster signatures on the acquire', sigs.length >= 3, sigs.length + ' sigs'); }
// 3. reply -> upload -> candidate -> settings -> join
await nodes.get(0).tick(); await sleep(60);
ok('host reply decrypted with the cluster MessageKey', nodes.get(0).events.some(e => e[1] === 'lease reply' && e[2] === 'new-fi.example'));
ok('bundle uploaded with the CLUSTER owner key: zip + all payload chunks + status', uploads.length === 1 && uploads[0].owner === PUBS.owner && uploads[0].frames.length === CHUNKS + 2 && uploads[0].url === 'wss://new-fi.example:26201', `${uploads[0]?.frames.length} frames, chunks ${CHUNKS}`);
{ const z = uploads[0].frames[0].subarray(4 + 'upload'.length + 1); const f = join(T, 'up.zip'); writeFileSync(f, z);
  const out = JSON.parse(execFileSync('python3', ['-c', 'import zipfile,json,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({"names":z.namelist(),"launch":json.loads(z.read("launch.json")),"hp":json.loads(z.read("hp.cfg.override"))}))', f]).toString());
  ok('zip: launch.owner = cluster owner, port = reply gp port, unl = instance pubkey, contract files present', out.launch.owner === PUBS.owner && out.launch.port === 36525 && out.hp.contract.unl[0] === 'ed' + 'ab'.repeat(32) && ['index.js', 'install.sh', 'payload-manifest.json'].every(n => out.names.includes(n)) && out.names.some(n => n.startsWith('node_modules/')), out.names.length + ' files');
  ok('zip carries no secrets', !z.includes(Buffer.from(SEC.ownerPriv.slice(2, 40))) && !z.includes(Buffer.from(SEC.msgPriv.slice(2, 40)))); }
await nodes.get(0).tick(); await sleep(120);
ok('settings v2 (new peer = born node, via decrypted-reply ref) signed by >= 3 and pushed to /join', joined.includes(2));
ok('live members adopted v2', [0, 1, 2, 3].every(i => adoptAll.some(a => a.id === i && a.v === 2)), JSON.stringify(adoptAll));
ok('followers verified the reply themselves', [1, 2, 3].some(i => !nodes.get(i).events.some(e => e[1] === 'refuse' && e[2] === 'S')));
// simulate restarts with v2: born node becomes member id 7
const v2 = nodes.get(0).props.size && [...nodes.get(0).props.values()].find(p => p.kind === 'S').next;
ok('new peer entry = new-fi.example:36525 with the born node key', v2 && v2.peers.some(p => p.host === 'new-fi.example' && p.port === 36525 && p.pub === K[5].pubHex));
// 4. rotation: node 4 dies; new member (id of born node) takes slot 4
net.nodes.clear(); nodes.clear(); const newId = v2.peers.find(p => p.pub === K[5].pubHex).id; K[newId] = K[5];
for (const p of v2.peers) makeNode(p.id, v2, { picker: false });
net.kill(4); for (const n of nodes.values()) n.seenAt.set(4, 0); const sent0 = sent.length;   // (step 2 may already have rotated spare peer 6 into dead slot 4 on the fake ledger view: not applied there)
await nodes.get(0).tick(); await sleep(120);
const rot = sent.slice(sent0).filter(s => params(s.inv).OP === '4E');
ok('rotation: slot 4 -> born node key, >= 3 signatures', rot.length === 1 && params(rot[0].inv).NSL === '04' && params(rot[0].inv).NKY === K[5].pubHex);
ok('new member got the cluster keys only after it is in the roster', !nodes.get(newId).secrets.has());
L.roster = L.roster.map(k => k.slot === 4 ? { slot: 4, pubHex: K[5].pubHex } : k); L.E++;
nodes.get(newId).secrets.ask(); await sleep(100);
ok('after rotation: new roster node receives the cluster keys', nodes.get(newId).secrets.has());
// 5. forged proposals
{ const n1 = nodes.get(1); n1.events.length = 0; n1.deadRosterPeers = async () => [{ id: 4 }]; n1.acqLog = [];   // replacement gate open: test the crypto checks behind it
  const { proposeAcquire } = await import('../src/lease-crypto.mjs');
  const bad = await proposeAcquire({ hostKey: HOSTS[5].msgKey, requirement: { owner_pubkey: 'ed' + '11'.repeat(32), contract_id: 'x', image: 'y', config: {} }, pool: P20, host20: accountIdOf(HOSTS[5].address), ltk: Buffer.from(HOSTS[5].ltk, 'hex'), lxp: NOW + 600 });
  L.rows.pop(); net.broadcast(0, { t: 'lops?', kind: 'A', b: { host: HOSTS[5].address, lxp: NOW + 600, p: bad.proposal } }); await sleep(60);
  ok('forged acquire with a foreign owner key -> refused', n1.events.some(e => e[1] === 'refuse' && /owner/.test(e[3])));
  const c2 = await proposeAcquire({ hostKey: HOSTS[0].msgKey, requirement: { owner_pubkey: PUBS.owner, contract_id: 'x', image: 'y', config: {} }, pool: P20, host20: accountIdOf(HOSTS[0].address), ltk: Buffer.from(HOSTS[0].ltk, 'hex'), lxp: NOW + 600 });
  net.broadcast(0, { t: 'lops?', kind: 'A', b: { host: HOSTS[0].address, lxp: NOW + 600, p: c2.proposal } }); await sleep(60);
  ok('forged acquire of an already-leased host -> refused', n1.events.some(e => e[1] === 'refuse' && /already leased/.test(e[3])));
  net.broadcast(0, { t: 'lops?', kind: 'S', b: { cand: { host: 'evil.example', port: 1, pub: K[6].pubHex, ref: [...L.txs.keys()][0] }, v: v2.v + 1 } }); await sleep(60);
  ok('forged settings change with a reply ref that does not match -> refused', n1.events.some(e => e[1] === 'refuse' && e[2] === 'S')); }
// 6. t2057 recovery: a live lease of ours whose instance never got the bundle (upload failed / coordinator restarted). The live node's own
//    contract dir has NO install.sh / hp.cfg.override (the host deletes them) -> fallback contents; the reply is re-read from the ledger.
{ const { unlinkSync, existsSync: ex } = await import('node:fs'); for (const n of ['install.sh', 'hp.cfg.override']) if (ex(join(CD, n))) unlinkSync(join(CD, n));
  const { randomBytes } = await import('node:crypto'); const hrec = HOSTS[5];
  const info = { name: 'i2', pubkey: 'ed' + 'cd'.repeat(32), contract_id: 'x', peer_port: '22862', user_port: '26301', gp_tcp_port: '36625', domain: 'new-se.example' };
  const enc = encryptSecp256k1(PUBS.messageKey, Buffer.from(JSON.stringify(info)), { iv: randomBytes(16), ephemPrivateKey: randomBytes(32) });
  const rh = createHash('sha256').update('reply-se').digest('hex').toUpperCase();
  L.txs.set(rh, { Account: hrec.address, Destination: POOL, hash: rh, Memos: [{ Memo: { MemoType: Buffer.from('evnAcquireSuccess').toString('hex'), MemoData: Buffer.from(Buffer.concat([Buffer.from([1]), enc]).toString('base64')).toString('hex') } }], HookParameters: [] });
  L.rows.push({ row: 9, lid: 'EE'.repeat(32), host20: accountIdOf(hrec.address).toString('hex').toUpperCase(), country: hrec.cc });
  chain.hostDomain = async h20 => h20 === accountIdOf(hrec.address).toString('hex').toUpperCase() ? 'new-se.example' : null;
  chain.replyFromHost = async a => [...L.txs.values()].find(t => t.Account === a && t.Memos) || null;
  const n0 = nodes.get(0); n0.pending = null; n0.localCands = []; n0.recoverAt = 0; const before = uploads.length; born = null;
  await n0.tick(); await sleep(60);
  const u = uploads[uploads.length - 1];
  ok('recovery: bundle (re)uploaded to the leased instance that is not a peer', uploads.length === before + 1 && u.url === 'wss://new-se.example:26301', u && u.url);
  const z = u.frames[0].subarray(4 + 'upload'.length + 1); const f = join(T, 'up2.zip'); writeFileSync(f, z);
  const out = JSON.parse(execFileSync('python3', ['-c', 'import zipfile,json,sys;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps({"names":z.namelist(),"hp":json.loads(z.read("hp.cfg.override")),"launch":json.loads(z.read("launch.json"))}))', f]).toString());
  ok('recovery zip: install.sh + hp.cfg.override from fallback, unl = instance key, port = gp port', out.names.includes('install.sh') && out.hp.contract.bin_args === 'index.js' && out.hp.contract.unl[0] === info.pubkey && out.launch.port === 36625);
  ok('recovery: instance queued as candidate with the reply ref', n0.localCands.some(c => c.host === 'new-se.example' && c.ref === rh));
  const b2 = uploads.length; await n0.tick(); await sleep(30); ok('recovery runs at most every recoverMs (no upload storm)', uploads.length === b2); }
writeFileSync(new URL('./results-autolease.json', import.meta.url), JSON.stringify({ when: new Date().toISOString(), fails, results }, null, 1));
console.log(fails ? `\n${fails} FAILED` : `\nall ${results.length} passed`); process.exit(fails ? 1 : 0);
