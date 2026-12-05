// t2400 backup uploader: mock upload only (no network, no money). Run: node test/backup-uploader.test.mjs
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, chmodSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process';
import { BackupUploader, makeArchiveBuilder, policy, cidToB32, makeSynapseIo, wireBackup } from '../src/backup-uploader.mjs';
import { saveSession, loadProposeFile, decodeCidv1, contentCid36, decryptArgs } from '../src/filecoin-pin.mjs';
let pass = 0, fail = 0; const ok = (n, c, x = '') => { if (c) pass++; else fail++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const H = 3600_000; const root = mkdtempSync(join(tmpdir(), 'bkt-'));
const SECRET = '0x' + 'ab'.repeat(32);
function env({ session = true, ops = { filecoinPin: true } } = {}) {
  const d = mkdtempSync(join(root, 'e-')), keyDir = join(d, 'keys'); mkdirSync(keyDir);
  if (session) saveSession(keyDir, { v: 1, address: '0x' + '11'.repeat(20), sessionKey: SECRET, passphrase: 'pass-phrase-xyz', authorizedOnChain: true });
  const t = { now: 1_800_000_000_000 }, st = { coord: true, idle: true, uploads: [], cost: 0.12, est: 0.12, fail: null };
  const bk = new BackupUploader({ ops, keyDir, proposeFile: join(d, 'filecoin', 'filecoin-propose.json'), stateFile: join(d, 'filecoin', 'backup-state.json'), now: () => t.now, log: () => {},
    isCoord: () => st.coord, idle: () => st.idle,
    buildArchive: async pass => { const p = join(d, 'arch.enc'); writeFileSync(p, 'Salted__' + pass.length + ':' + t.now); return { path: p, size: 4096, cleanup: () => {} }; },
    estimate: async () => st.est, upload: async a => { if (st.fail) throw new Error(st.fail); st.uploads.push(a.sha256); return { pieceCid: 'bafkzmock', costUsdfc: st.cost }; } });
  return { bk, t, st, d, keyDir };
}
const adv = (e, ms) => { e.t.now += ms; };
let e, r;
// --- policy defaults
{ const p = policy({ filecoinPin: true }); ok('policy defaults: 12 h, 0.5 USDFC/run, 2 USDFC/30 d', p.everyMs === 12 * H && p.capRun === 0.5 && p.cap30d === 2, JSON.stringify(p)); }
// --- off / gating
e = env({ ops: {} }); r = await e.bk.tick(); ok('filecoinPin off -> nothing', r.skipped === 'off' && !e.st.uploads.length, JSON.stringify(r));
e = env({ session: false }); r = await e.bk.tick(); ok('no session key/passphrase -> no upload, sessionReady false in health', r.skipped === 'no session' && e.bk.health().sessionReady === false, JSON.stringify(r));
e = env(); e.st.coord = false; r = await e.bk.tick(); ok('not coordinator -> no upload', r.skipped === 'not coordinator' && !e.st.uploads.length, JSON.stringify(r));
e = env(); e.st.idle = false; r = await e.bk.tick(); ok('not idle (hunt/seats) -> no upload', r.skipped === 'not idle' && !e.st.uploads.length, JSON.stringify(r));
// --- first run (nothing ever uploaded = timer due)
e = env(); r = await e.bk.tick(); const h1 = e.bk.health();
ok('coordinator + idle + due: uploads once', r.ok && r.why === 'timer' && e.st.uploads.length === 1, JSON.stringify(r));
{ const p = loadProposeFile(e.bk.proposeFile); ok('propose file written and valid for the existing FilecoinPin/OP P path (sha + CIDv1 36 B)', !!p && p.sha256 === r.sha256 && p.cid36.length === 36 && decodeCidv1(r.cid).equals(p.cid36), r.cid); }
ok('/health: lastUpload ISO, lastCid, sessionReady, caps, no secrets', !!h1.lastUpload && h1.lastCid === r.cid && h1.sessionReady && h1.capRunUsdfc === 0.5 && h1.cap30dUsdfc === 2 && !JSON.stringify(h1).includes('ab'.repeat(8)) && !JSON.stringify(h1).includes('pass-phrase'), JSON.stringify(h1));
// --- simulated 12 h timer
adv(e, 11 * H + 59 * 60_000); r = await e.bk.tick(); ok('timer: 11 h 59 min later -> not due', r.skipped === 'not due' && e.st.uploads.length === 1, JSON.stringify(r));
adv(e, 2 * 60_000); r = await e.bk.tick(); ok('timer: 12 h 01 min later -> second upload', r.ok && r.why === 'timer' && e.st.uploads.length === 2, JSON.stringify(r));
{ const rest = new BackupUploader({ ...e.bk, ops: e.bk.ops, keyDir: e.keyDir, proposeFile: e.bk.proposeFile, stateFile: e.bk.stateFile, now: () => e.t.now, log: () => {}, isCoord: () => true, idle: () => true }); ok('state survives a node restart (lastCid, lastOkAt persisted)', rest.st.lastCid === e.bk.st.lastCid && rest.st.lastOkAt === e.bk.st.lastOkAt && rest.due() === null); }
// --- after-hunt trigger
adv(e, 40 * 60_000); e.bk.onHuntEnd(); r = await e.bk.tick(); ok('after hunt: not before afterHuntMs (2 min) -> postponed', r.skipped === 'not due', JSON.stringify(r));
adv(e, 3 * 60_000); e.st.idle = false; r = await e.bk.tick(); ok('after hunt: players still in game -> waits (hunt flag kept)', r.skipped === 'not idle' && e.bk.health().huntPending, JSON.stringify(r));
e.st.idle = true; r = await e.bk.tick(); ok('after hunt: idle again -> uploads (reason after-hunt), flag cleared', r.ok && r.why === 'after-hunt' && !e.bk.health().huntPending && e.st.uploads.length === 3, JSON.stringify(r));
e.bk.onHuntEnd(); adv(e, 5 * 60_000); r = await e.bk.tick(); ok('hunt storm: another hunt 5 min later -> minGap 30 min blocks', r.skipped === 'not due' && e.st.uploads.length === 3, JSON.stringify(r));
adv(e, 30 * 60_000); r = await e.bk.tick(); ok('hunt storm: after minGap -> uploads', r.ok && e.st.uploads.length === 4, JSON.stringify(r));
// --- failure + retry backoff
e = env(); e.st.fail = 'network down 0x' + 'cd'.repeat(32); r = await e.bk.tick();
ok('upload error: reported in /health.lastError, key-like hex scrubbed, no propose file', !r.ok && /network down/.test(e.bk.health().lastError) && !/cd{8}/.test(e.bk.health().lastError) && !existsSync(e.bk.proposeFile), e.bk.health().lastError);
r = await e.bk.tick(); ok('retry backoff: not retried at once', r.skipped === 'not due', JSON.stringify(r)); e.st.fail = null; adv(e, 31 * 60_000); r = await e.bk.tick(); ok('retry after 30 min works', r.ok && e.bk.health().lastError === null, JSON.stringify(r));
// --- caps
e = env(); e.st.est = 0.51; r = await e.bk.tick(); ok('cap per run: estimate 0.51 USDFC > 0.5 -> refused, nothing uploaded', !r.ok && /cap per run 0\.5/.test(r.error) && !e.st.uploads.length, r.error);
e = env(); e.st.est = 0.5; e.st.cost = 0.5; r = await e.bk.tick(); ok('cap per run: exactly 0.5 USDFC accepted', r.ok, JSON.stringify(r));
e = env(); e.st.est = 0.5; e.st.cost = 0.5; let n = 0;
for (let i = 0; i < 5; i++) { r = await e.bk.tick(); if (r.ok) n++; adv(e, 12 * H + 1000); }
ok('cap 30 days (real defaults 2, runs of 0.5): 4 uploads ok, fifth refused (2.5 > 2)', n === 4 && /30-day cap 2/.test(e.bk.health().lastError || '') && Math.abs(e.bk.health().spent30dUsdfc - 2) < 1e-9, 'n=' + n + ' spent=' + e.bk.health().spent30dUsdfc + ' ' + e.bk.health().lastError);
adv(e, 31 * 24 * H); e.bk.lastErrAt = 0; r = await e.bk.tick(); ok('cap 30 days: rolling window, old spend expires after 30 d', r.ok && Math.abs(e.bk.health().spent30dUsdfc - 0.5) < 1e-9, JSON.stringify(r) + ' spent=' + e.bk.health().spent30dUsdfc);
e = env({ ops: { filecoinPin: true, backupCapRunUsdfc: 1, backupCap30dUsdfc: 1.5 } }); e.st.est = 0.8; e.st.cost = 0.8; n = 0;
for (let i = 0; i < 3; i++) { r = await e.bk.tick(); if (r.ok) n++; adv(e, 12 * H + 1000); }
ok('caps still configurable via ops: cap30d 1.5, runs of 0.8: 1 ok, second refused', n === 1 && /30-day cap 1\.5/.test(e.bk.health().lastError || ''), 'n=' + n + ' ' + e.bk.health().lastError);
e = env(); e.st.est = 0.4; e.st.cost = 1.7; r = await e.bk.tick(); adv(e, 12 * H + 1000); e.st.est = 0.4; r = await e.bk.tick(); ok('actual cost (not estimate) is booked: 1.7 spent + 0.4 > 2 -> next run refused by the 30-day cap', /30-day cap 2/.test(r.error || ''), r.error);
e = env(); e.st.est = NaN; r = await e.bk.tick(); ok('no cost estimate -> refuse (never upload blind)', !r.ok && /estimate unavailable/.test(r.error), r.error);
e = env(); let idleCalls = 0; e.bk.idle = () => ++idleCalls < 2; r = await e.bk.tick(); ok('game becomes busy during archiving -> upload postponed, nothing sent', !r.ok && /became busy/.test(r.error) && !e.st.uploads.length, r.error);
// --- real archive builder: tar + openssl; secrets excluded; decrypts with the passphrase
{ const d = mkdtempSync(join(root, 'ar-')), data = join(d, 'pl'), code = join(d, 'code'); mkdirSync(data); mkdirSync(code);
  writeFileSync(join(data, 'players.json'), '{"p":1}'); writeFileSync(join(data, 'comms.json'), '{"c":1}'); writeFileSync(join(data, 'x.secret'), 'TOPSECRET'); writeFileSync(join(code, 'index.js'), 'console.log(1)'); writeFileSync(join(code, '.env'), 'XUMM=1'); writeFileSync(join(code, 'k.pem'), 'PEM'); writeFileSync(join(code, 'node.log'), 'LOG'); mkdirSync(join(code, 'filecoin')); writeFileSync(join(code, 'filecoin', 'backup-state.json'), '{}'); mkdirSync(join(code, 'node_modules')); writeFileSync(join(code, 'node_modules', 'x.js'), '1');
  const a = await makeArchiveBuilder({ roots: [{ dir: data, as: 'data' }, { dir: code, as: 'code' }] })('pass-phrase-xyz'); const buf = readFileSync(a.path);
  ok('archive: OpenSSL "Salted__" AES-256-CBC container, non-empty', buf.subarray(0, 8).toString() === 'Salted__' && a.size === buf.length && buf.length > 100, a.size + ' B');
  const pf = join(d, 'pw'); writeFileSync(pf, 'pass-phrase-xyz'); const [c, ...ar] = decryptArgs(a.path, join(d, 'dec.tgz'), pf); execFileSync(c, ar);
  const lst = execFileSync('tar', ['-tzf', join(d, 'dec.tgz')]).toString();
  ok('archive decrypts with the passphrase; has data/players.json, data/comms.json, code/index.js', /data\/players\.json/.test(lst) && /data\/comms\.json/.test(lst) && /code\/index\.js/.test(lst), lst.split('\n').filter(x => /\.(json|js)$/.test(x)).join(' '));
  ok('archive excludes *.secret, .env, *.pem, *.log, filecoin/, node_modules/', !/secret|\.env|\.pem|node\.log|filecoin|node_modules/.test(lst), lst.replace(/\n/g, ' ').slice(0, 160));
  const dir = a.path.replace(/\/[^/]+$/, ''); a.cleanup(); ok('temp dir (incl. passphrase file) removed after build', !existsSync(dir)); }
// --- Synapse io: SDK missing -> clean error; with a stub SDK, root is an ADDRESS (no root private key on a node)
e = env(); { const io = makeSynapseIo({ load: async () => { throw new Error('synapse sdk dir not configured (SHEVR_SYNAPSE_DIR)'); } }); e.bk.estimate = io.estimate; r = await e.bk.tick(); ok('SDK not installed on the node -> clear lastError, no crash, no upload', !r.ok && /synapse sdk dir/.test(r.error), r.error); }
{ const seen = []; let upOpts = null, dep = 0n;
  const E = 10n ** 18n, cost = id => ({ rates: { perMonth: 120n * E / 1000n }, fees: { total: id == null ? 36n * E / 1000n : 11n * E / 1000n }, lockups: { total: 107288n * E / 1000000000n }, depositNeeded: dep });
  const mkS = o => { seen.push(o); return { storage: {
    findDataSets: async () => [{ dataSetId: 2003n, isLive: true, metadata: { source: 'spacehunt-t2192' } }, { dataSetId: 2004n, isLive: true, metadata: { source: 'spacehunt-t2192' } }, { dataSetId: 9n, isLive: true, metadata: { source: 'other' } }],
    getUploadCosts: async q => cost(q.dataSetId), upload: async (b, opt) => { upOpts = opt; return { pieceCid: 'bafkzstub', size: b.length, complete: true, copies: [1, 2] }; }, download: async () => Buffer.from('hello') } }; };
  const stub = { viem: { http: () => 'tx' }, sdk: { mainnet: 'main', Synapse: { create: mkS } },
    SK: { CreateDataSetPermission: 'c', AddPiecesPermission: 'a', fromSecp256k1: o => ({ opts: o, syncExpirations: async () => {} }) } };
  const io = makeSynapseIo({ load: async () => stub }); const sess = { sessionKey: SECRET, rootAddress: '0x' + '22'.repeat(20) };
  const est = await io.estimate(45 * 1024 * 1024, { session: sess, ops: {} });
  ok('estimate (measured live 03.12 13:40 Kyiv: add piece 0.011 + lockup 0.000107 per data set) x 2 existing sets = 0.022215 USDFC, estimate uses NO key', Math.abs(est - 0.022215) < 1e-6 && seen[0].sessionKey === undefined, 'est=' + est);
  const up = await io.upload({ buf: Buffer.from('hello'), session: sess, ops: {} }); const signer = seen[seen.length - 1];
  ok('upload: account = root ADDRESS string, session key signs, reuses data sets 2003/2004 (source spacehunt-t2192), retrieval checked', typeof signer.account === 'string' && signer.sessionKey.opts.privateKey === SECRET && signer.source === 'spacehunt-t2192' && upOpts.dataSetIds.map(String).join() === '2003,2004' && upOpts.copies === 2 && up.pieceCid === 'bafkzstub');
  dep = 5n * E / 10n; let er = ''; try { await io.estimate(1000, { session: sess, ops: {} }); } catch (x) { er = x.message; }
  ok('Filecoin Pay needs a deposit -> refuse (session key cannot deposit; root must top up)', /needs a deposit of 0\.5000/.test(er), er); }
// --- the real bundled SDK file loads (no network)
{ const { loadSynapse } = await import('../src/backup-uploader.mjs'); const m = await loadSynapse(); ok('bundled SDK src/synapse-bundle.mjs loads: Synapse.create, SessionKey.fromSecp256k1, viem.http', typeof m.sdk.Synapse.create === 'function' && typeof m.SK.fromSecp256k1 === 'function' && typeof m.viem.http === 'function' && m.SK.AddPiecesPermission != null); }
// --- unchanged data -> no new upload (no fee), timer restarts
{ const e3 = env(); let ps = 'A'; e3.bk.buildArchive = async pass => { const p = join(e3.d, 'a.enc'); writeFileSync(p, 'Salted__' + ps + e3.t.now); return { path: p, size: 10, plainSha: ps, cleanup: () => {} }; };
  let x = await e3.bk.tick(); adv(e3, 12 * H + 1000); let y = await e3.bk.tick(); const n1 = e3.st.uploads.length; adv(e3, 12 * H + 1000); ps = 'B'; let z = await e3.bk.tick();
  ok('same plaintext as last upload -> skipped (no fee, lastOkAt moves); changed data -> uploads', x.ok && y.unchanged && n1 === 1 && z.ok && !z.unchanged && e3.st.uploads.length === 2 && Math.abs(e3.bk.health().spent30dUsdfc - 0.24) < 1e-9, JSON.stringify(y)); }
// --- seeding: POST /filecoin-session path (real filecoin-pin + cluster-secrets): a session stored WITHOUT passphrase can be re-seeded to add it
{ const { generateKeyPairSync } = await import('node:crypto'); const fp = await import('../src/filecoin-pin.mjs');
  const mk = () => { const { privateKey, publicKey } = generateKeyPairSync('ed25519'); return { priv: privateKey, pubHex: 'ED' + publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex').toUpperCase(), seedHex: Buffer.from(privateKey.export({ format: 'jwk' }).d, 'base64url').toString('hex') }; };
  const node = mk(), owner = mk(), other = mk(), kd = join(mkdtempSync(join(tmpdir(), 'fcs-')), 'keys'); const addr = '0x' + '69'.repeat(20);
  const ops = { owner: owner.pubHex, filecoinSession: addr }, base = { address: addr, rootAddress: '0x' + '54'.repeat(20), sessionKey: '0x' + 'ab'.repeat(32), authorizedOnChain: true, validityDays: 365 };
  const r1 = await fp.acceptFilecoinSession({ key: node, ops, keyDir: kd }, await fp.filecoinSessionSeedBody(node.pubHex, owner.seedHex, base));
  const r2 = await fp.acceptFilecoinSession({ key: node, ops, keyDir: kd }, await fp.filecoinSessionSeedBody(node.pubHex, owner.seedHex, { ...base, passphrase: 'pp-test' }));
  const s2 = fp.loadSession(kd), mode2 = statSync(fp.sessionPath(kd)).mode & 0o777; const ready2 = new BackupUploader({ ops: {}, keyDir: kd, isCoord: () => true, idle: () => true }).sessionReady();
  const r3 = await fp.acceptFilecoinSession({ key: node, ops, keyDir: kd }, await fp.filecoinSessionSeedBody(node.pubHex, owner.seedHex, { ...base, passphrase: 'other' }));
  { const raw = fp.loadSession(kd); fp.saveSession(kd, { ...raw, authorizedOnChain: false }); } const rS = await fp.acceptFilecoinSession({ key: node, ops, keyDir: kd }, await fp.filecoinSessionSeedBody(node.pubHex, owner.seedHex, { ...base, passphrase: 'pp-test', authorizedOnChain: true })); const sOk = fp.loadSession(kd).authorizedOnChain === true; { const raw = fp.loadSession(kd); fp.saveSession(kd, { ...raw, authorizedOnChain: false }); } const rN = await fp.acceptFilecoinSession({ key: node, ops, keyDir: kd }, await fp.filecoinSessionSeedBody(node.pubHex, other.seedHex, { ...base, passphrase: 'x', authorizedOnChain: true })); const stillFalse = fp.loadSession(kd).authorizedOnChain === false;
  ok('reseed: session with authorizedOnChain=false accepts an owner-signed reseed (-> true); a non-owner reseed is refused and changes nothing', rS === 'stored' && sOk && /not signed by the cluster owner/.test(rN) && stillFalse, rS + ' | ' + rN);
  rmSync(fp.sessionPath(kd)); const r4 = await fp.acceptFilecoinSession({ key: node, ops, keyDir: kd }, await fp.filecoinSessionSeedBody(node.pubHex, other.seedHex, { ...base, passphrase: 'x' }));
  const r5 = await fp.acceptFilecoinSession({ key: node, ops, keyDir: kd }, await fp.filecoinSessionSeedBody(node.pubHex, owner.seedHex, { ...base, address: '0x' + '11'.repeat(20), passphrase: 'x' }));
  ok('seed: stored -> re-seed adds passphrase (sessionReady) -> then "already"; non-owner sig and wrong address refused; file 0600', r1 === 'stored' && r2 === 'stored' && s2.passphrase === 'pp-test' && ready2 && r3 === 'already have filecoin session' && /not signed by the cluster owner/.test(r4) && /does not match settings/.test(r5) && mode2 === 0o600, [r1, r2, r3, r4, r5].join(' | ') + ' pp=' + (s2.passphrase === 'pp-test') + ' ready=' + ready2 + ' mode=' + mode2.toString(8)); }
// --- t2400c: SDK costUsdfc null/undefined -> estimate; recorded 0-cost is repaired once
{ const e4 = env(); e4.st.cost = null; e4.st.est = 0.022; const r = await e4.bk.tick();
  ok('SDK costUsdfc=null -> recorded estimate 0.022, not 0', r.ok && r.cost === 0.022 && e4.bk.health().lastCostUsdfc === 0.022 && Math.abs(e4.bk.health().spent30dUsdfc - 0.022) < 1e-9, JSON.stringify({r, h: e4.bk.health()})); }
{ const e4 = env(); e4.st.cost = undefined; e4.st.est = 0.022; const r = await e4.bk.tick();
  ok('SDK costUsdfc=undefined -> recorded estimate 0.022, not 0', r.ok && r.cost === 0.022 && Math.abs(e4.bk.health().spent30dUsdfc - 0.022) < 1e-9, JSON.stringify(r)); }
{ const e4 = env(); e4.st.cost = 0.01; e4.st.est = 0.022; const r = await e4.bk.tick();
  ok('SDK costUsdfc=0.01 kept (not replaced by estimate)', r.ok && r.cost === 0.01 && Math.abs(e4.bk.health().spent30dUsdfc - 0.01) < 1e-9, JSON.stringify(r)); }
// repair of a state file written by t2400b (lastCost 0, spend 0, lastSize set) — once, no double-count
{ const e4 = env(); const at = e4.t.now - 60_000;
  e4.bk.st = { lastOkAt: at, lastCid: 'bafkreifix', lastSha: 'ab', lastPiece: 'bafk', lastSize: 997424, lastCost: 0, lastPlainSha: 'p', spend: [{ at, usdfc: 0 }] }; e4.bk.save();
  e4.st.est = 0.022015; e4.bk._repairedZero = false;
  const a = await e4.bk.repairZeroSpend(); const h1 = e4.bk.health(); const spend1 = e4.bk.st.spend.map(s => s.usdfc);
  const b = await e4.bk.repairZeroSpend(); const h2 = e4.bk.health();
  const rest = new BackupUploader({ ...e4.bk, ops: e4.bk.ops, keyDir: e4.keyDir, proposeFile: e4.bk.proposeFile, stateFile: e4.bk.stateFile, now: () => e4.t.now, log: () => {}, isCoord: () => true, idle: () => true, estimate: e4.bk.estimate, upload: e4.bk.upload, buildArchive: e4.bk.buildArchive });
  await rest.repairZeroSpend();
  ok('repair: zero-cost last upload -> estimate 0.022015 once; restart does not double-count', a && !b && Math.abs(h1.spent30dUsdfc - 0.022015) < 1e-9 && h1.lastCostUsdfc === 0.022015 && spend1.length === 1 && Math.abs(h2.spent30dUsdfc - 0.022015) < 1e-9 && Math.abs(rest.health().spent30dUsdfc - 0.022015) < 1e-9, JSON.stringify({a,b,h1,h2,spend1,restart: rest.health().spent30dUsdfc})); }
{ const e4 = env(); e4.bk.st = { lastOkAt: e4.t.now, lastCid: 'x', lastSize: 100, lastCost: 0.5, spend: [{ at: e4.t.now, usdfc: 0.5 }] }; e4.st.est = 0.022;
  const a = await e4.bk.repairZeroSpend();
  ok('repair: already-priced upload left alone', !a && Math.abs(e4.bk.health().spent30dUsdfc - 0.5) < 1e-9, JSON.stringify(e4.bk.health())); }

// --- wiring (what node-main calls): hunt hook chained, coordinator via pMgr
{ const e2 = env(); let called = 0; const pMgr = { isCoord: () => true, onHuntEnd: () => { called++; } };
  const dd = mkdtempSync(join(root, 'w-')); const b = await wireBackup({ ops: { filecoinPin: true }, keyDir: e2.keyDir, proposeFile: join(dd, 'f', 'p.json'), stateFile: join(dd, 'f', 's.json'), pMgr, idle: () => true, plDir: dd, contractDir: dd, log: () => {} }); b.stop();
  pMgr.onHuntEnd('s1', {}); ok('wireBackup chains mgr.onHuntEnd (old handler still runs, backup flagged) and does not throw', called === 1 && b.health().huntPending && b.health().coordinator === true); }
rmSync(root, { recursive: true, force: true });
console.log(`\nbackup-uploader: ${pass}/${pass + fail} passed`); process.exitCode = fail ? 1 : 0;
