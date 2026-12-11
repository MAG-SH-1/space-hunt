// t2300c unit tests: avatar codec (DO t1244u rules), replicated avatar store (mesh in memory), CommsApi avatar endpoints, DO seed.
import { readFileSync, mkdtempSync, readdirSync, utimesSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { makeAvatar, sniffImage, dimsOf, checkAvatarWebp, jpegOrientation, initCodecs, AV } from '../src/avatar-codec.mjs';
import { AvatarStore, avHash, AVMSG, DAY } from '../src/avatar-store.mjs';
import { CommsStore } from '../src/comms-store.mjs';
import { CommsApi, CommsTokens } from '../src/comms-api.mjs';
import { STAFF } from '../src/player-store.mjs';
import { png, jpeg, webp } from './avatar-images.mjs';
import { generateKeyPairSync } from 'node:crypto';
let n = 0, fail = 0; const results = [];
const ok = (name, cond, info = '') => { n++; if (!cond) fail++; results.push({ name, ok: !!cond, info }); console.log((cond ? 'OK   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const CAP = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', LEXX = 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto', P1 = 'rHb9CJAWyB4rj91VRWn96DbukG4bwdtyTh', P2 = 'rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY', NORAV = 'rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv';
const SEEDDIR = fileURLToPath(new URL('../src/avatars-seed/', import.meta.url)), SEED = JSON.parse(readFileSync(join(SEEDDIR, 'avatars-map.json'), 'utf8')), SH = '0612db1738383377fda2924c84e345a2';
const sha = b => createHash('sha256').update(b).digest('hex');
// ---------- seed ----------
const s256 = readFileSync(join(SEEDDIR, SH + '-256.webp')), s64 = readFileSync(join(SEEDDIR, SH + '-64.webp'));
ok('seed: the two DO files (a37da958 / 6fcb9429) and one mapping rGCGLNV -> 0612db17, at 1794210419524', sha(s256).startsWith('a37da958') && sha(s64).startsWith('6fcb9429') && eq(Object.keys(SEED.avatars), [CAP]) && SEED.avatars[CAP].h === SH && SEED.avatars[CAP].at === 1794210419524);
ok('seed: DO hash rule sha256(256||64)[:32] gives the DO hash', avHash(s256, s64) === SH);
ok('seed: files are 256x256 / 64x64 WebP with image chunks only (no EXIF/XMP)', checkAvatarWebp(s256, 256) && checkAvatarWebp(s64, 64));
ok('seed: mapping file holds only {h, at} per wallet (no profile/money fields)', Object.values(SEED.avatars).every(r => eq(Object.keys(r).sort(), ['at', 'h'])) && eq(Object.keys(SEED).sort(), ['avatars', 'src', 'v']));
// ---------- codec ----------
await initCodecs();
const inP = await png(300, 200, 1), inJ = await jpeg(300, 200, 2), inW = await webp(640, 480, 3);
const rP = await makeAvatar(inP), rJ = await makeAvatar(inJ), rW = await makeAvatar(inW);
ok('codec: PNG, JPEG and WebP inputs -> 256 and 64 WebP (square, RIFF image chunks only)', [rP, rJ, rW].every(r => r.out && checkAvatarWebp(r.out[256], 256) && checkAvatarWebp(r.out[64], 64)), [rP, rJ, rW].map(r => r.out ? r.out[256].length + '/' + r.out[64].length : r.error).join(' '));
ok('codec: deterministic output for the same input (same hash on retry)', avHash((await makeAvatar(inP)).out[256], (await makeAvatar(inP)).out[64]) === avHash(rP.out[256], rP.out[64]));
const exif = await jpeg(300, 200, 2, { orientation: 6 }), rE = await makeAvatar(exif);
ok('codec: JPEG EXIF orientation read and applied (6 = 90°), output has no EXIF', jpegOrientation(exif) === 6 && rE.out && checkAvatarWebp(rE.out[256], 256) && avHash(rE.out[256], rE.out[64]) !== avHash(rJ.out[256], rJ.out[64]));
ok('codec: empty -> 400', (await makeAvatar(Buffer.alloc(0))).code === 400);
ok('codec: > 5 MB -> 413', (await makeAvatar(Buffer.concat([inP, Buffer.alloc(AV.maxBytes)]))).code === 413);
ok('codec: not PNG/JPEG/WebP (GIF, text) -> 415', (await makeAvatar(Buffer.from('GIF89a' + 'x'.repeat(40)))).code === 415 && (await makeAvatar(Buffer.from('hello world, not an image'))).code === 415);
ok('codec: smaller than 32x32 -> 400', (await makeAvatar(await png(31, 100, 4))).code === 400);
const bomb = Buffer.from(inP); bomb.writeUInt32BE(20000, 16); bomb.writeUInt32BE(20000, 20);
ok('codec: header claims 20000x20000 (decompression bomb) -> refused before decoding', (await makeAvatar(bomb)).code === 415 && dimsOf(bomb, 'png').w === 20000);
const trunc = inJ.subarray(0, 300), rT = await makeAvatar(trunc), rX = await makeAvatar(Buffer.concat([inP.subarray(0, 40), Buffer.alloc(200, 7)]));
ok('codec: truncated JPEG / damaged PNG -> no crash (error, or a valid avatar from what decodes, like libvips warnings)', (rT.error ? [415, 400].includes(rT.code) : checkAvatarWebp(rT.out[256], 256)) && rX.code === 415, (rT.error || 'decoded') + ' / ' + rX.error);
const withExif = Buffer.concat([s256.subarray(0, 12), Buffer.from('EXIF'), Buffer.from([4, 0, 0, 0]), Buffer.from('gps!'), s256.subarray(12)]); withExif.writeUInt32LE(withExif.length - 8, 4);
ok('checkAvatarWebp: a WebP with an extra EXIF chunk is refused; wrong size refused', !checkAvatarWebp(withExif, 256) && !checkAvatarWebp(s256, 64) && !checkAvatarWebp(inP, 256));
// ---------- store + mesh (in memory) ----------
function mesh(ids) { const taps = new Map(ids.map(i => [i, new Map()])), q = [], down = new Set();
  const net = i => ({ tap: (t, f) => taps.get(i).set(t, f), send: (from, to, m) => { if (!down.has(from) && !down.has(to)) q.push([from, to, structuredClone(m)]); }, broadcast: (from, m) => { if (down.has(from)) return; for (const j of ids) if (j !== from && !down.has(j)) q.push([from, j, structuredClone(m)]); } });
  const pump = () => { let k = 0; while (q.length && k++ < 100000) { const [from, to, m] = q.shift(); const f = taps.get(to) && taps.get(to).get(m.t); if (f) f(from, m); } };
  return { net, pump, q, down }; }
let T = 1796200000000; const clock = () => T;
const ids = [1, 2, 3, 4, 5, 6, 7], M = mesh(ids), root = mkdtempSync(join(tmpdir(), 'av-'));
const mk = (id, opts = {}) => new AvatarStore({ dir: join(root, 'n' + id), id, staff: STAFF, seed: SEED, seedDir: SEEDDIR, now: clock, ...opts }).attach(M.net(id));
const S = ids.map(i => mk(i));
const round = () => { for (const x of S) x.tick(); M.pump(); M.pump(); };
ok('store: every node loads the DO avatar from the seed (url /api/comms/av/0612db17…)', S.every(x => x.urlOf(CAP) === '/api/comms/av/' + SH && x.read(SH, 256).equals(s256)));
ok('store: same seed -> same digest on all 7 nodes', new Set(S.map(x => x.digest())).size === 1);
ok('store: seed does not count against the daily limit', S[0].changes(CAP) === 0);
const h1 = S[2].set(P1, rP.out); M.pump();
ok('mesh: upload on node 3 -> blob + assignment on all 7 nodes (bytes identical)', S.every(x => x.urlOf(P1) === '/api/comms/av/' + h1 && x.read(h1, 256).equals(rP.out[256])), h1);
ok('mesh: digests equal after the op', new Set(S.map(x => x.digest())).size === 1);
T += 1000; S[4].set(P1, rJ.out); T += 1000; const h3 = S[1].set(P1, rW.out); M.pump();
ok('LWW: three changes from different nodes -> the newest wins everywhere', S.every(x => x.hashOf(P1) === h3));
ok('limit: changes are counted cluster-wide (3 sets from 3 nodes = 3 on every node)', S.every(x => x.changes(P1) === 3));
T += 1000; S[6].remove(P1); M.pump();
ok('remove: replicated; counts as a change like DO avatar_log (4)', S.every(x => x.urlOf(P1) === null && x.changes(P1) === 4));
T += DAY + 1; ok('limit: window is 24 h', S[0].changes(P1) === 0);
// forged / bad peer input
const before = S[0].stats.refused; const fake = Buffer.from(rP.out[256]); fake[fake.length - 5] ^= 0xff;
S[0].onMsg(2, { k: 'op', op: { o: 'set', a: P2, h: avHash(rP.out[256], rP.out[64]).replace(/^./, c => c === 'a' ? 'b' : 'a'), at: T, by: P2 }, f: { 256: fake.toString('base64'), 64: rP.out[64].toString('base64') } });
ok('mesh: a blob whose bytes do not match its hash is refused (not stored, not shown)', S[0].stats.refused > before && S[0].urlOf(P2) === null && !S[0].have.has(S[0].assign.get(P2).h));
ok('mesh: op signed off by another wallet (by != a, not crew) is refused', !S[0].apply({ o: 'set', a: P2, h: null, at: T, by: P1 }) && !S[0].apply({ o: 'set', a: P2, h: SH, at: T + 3600_000, by: P2 }));
ok('mesh: crew may remove someone else\'s avatar, not set it', S[0].validOp({ o: 'set', a: P1, h: null, at: T, by: CAP }) && !S[0].validOp({ o: 'set', a: P1, h: SH, at: T, by: CAP }));
// wiped node recovers (no seed dir copy on disk, empty data dir)
T += 1000; const h4 = S[3].set(P2, rE.out); M.pump();
M.down.add(5); T += 1000; const h5 = S[0].set(LEXX, rJ.out); M.pump();
rmSync(join(root, 'n5'), { recursive: true, force: true }); M.down.delete(5);
S[4] = new AvatarStore({ dir: join(root, 'n5'), id: 5, staff: STAFF, seed: SEED, seedDir: SEEDDIR, now: clock }).attach(M.net(5));
for (let i = 0; i < 4; i++) round();
ok('recovery: wiped node 5 got every assignment + blob over the mesh (anti-entropy dump + get/blob)', S[4].urlOf(P2) === '/api/comms/av/' + h4 && S[4].urlOf(LEXX) === '/api/comms/av/' + h5 && S[4].read(h5, 64).equals(rJ.out[64]) && S[4].digest() === S[0].digest(), JSON.stringify(S[4].info()));
ok('recovery: the change log came back too (limit holds on the wiped node)', S[4].changes(LEXX) === S[0].changes(LEXX) && S[4].changes(P2) === S[0].changes(P2) && S[0].changes(LEXX) === 1, JSON.stringify([S[4].changes(LEXX), S[0].changes(LEXX), S[4].changes(P2), S[0].changes(P2), S[0].hist.get(P2)]));
S[1].save(); const re = new AvatarStore({ dir: join(root, 'n2'), id: 2, staff: STAFF, seed: SEED, seedDir: SEEDDIR, now: clock });
ok('persist: a restarted node reloads assignments + blobs from disk', re.urlOf(P2) === S[1].urlOf(P2) && re.digest() === S[1].digest());
// gc
const dg = join(root, 'n1'); const orphan = h3; const f256 = join(dg, orphan + '-256.webp'); utimesSync(f256, new Date(T - 2 * DAY), new Date(T - 2 * DAY));
ok('gc: unassigned blobs older than a day are deleted, assigned ones kept', S[0].gc() >= 1 && !S[0].have.has(orphan) && S[0].have.has(SH) && S[0].have.has(h5));
// ---------- CommsApi ----------
const kp = generateKeyPairSync('ed25519'), pubHex = 'ED' + kp.publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex');
const tokens = new CommsTokens({ id: 1, priv: kp.privateKey, roster: [{ id: 1, pub: pubHex }] });
const RAV = [CAP, P1, P2, LEXX];
const api = new CommsApi({ store: new CommsStore({ id: 1 }), tokens, auth: { verify: async () => null }, licenses: async () => ({ licenses: RAV.map((owner, i) => ({ owner, licenseNo: i + 1 })) }), avatars: S[0], makeAvatar, now: clock, presMs: 3600_000 });
const sent = []; api.clients.add({ ws: { readyState: 1, send: x => sent.push(JSON.parse(x)) }, address: P1 });
async function call(method, url, { auth, body, raw } = {}) { const res = { code: 0, headers: {}, body: null, raw: null };
  const q = raw !== undefined ? Readable.from(raw.length ? [raw] : []) : Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []); q.url = url; q.method = method; q.headers = { ...(auth ? { authorization: 'Bearer ' + auth } : {}), ...(raw !== undefined ? { 'content-length': String(raw.length) } : {}) }; q.socket = { remoteAddress: '10.0.0.1' };
  const s = { headersSent: false, setHeader: (k, v) => { res.headers[k] = v; }, writeHead: (c, h) => { res.code = c; Object.assign(res.headers, h || {}); s.headersSent = true; }, end: b => { res.raw = b; try { res.body = b && !Buffer.isBuffer(b) ? JSON.parse(b) : null; } catch {} } };
  await api.handle(q, s); return res; }
const tok = a => tokens.issue(a, 'x');
let r = await call('GET', '/api/comms/info');
ok('/info: avatar {types png/jpeg/webp, maxBytes 5 MB, sizes [256,64], perDay 5, enabled true} (DO shape)', r.code === 200 && eq(r.body.avatar, { types: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 5242880, sizes: [256, 64], perDay: 5, enabled: true }) && r.body.img.enabled === false);
r = await call('GET', '/api/comms/av/' + SH + '-256.webp');
ok('/av/<h>-256.webp: the DO avatar bytes, image/webp, immutable cache, nosniff, sandbox CSP, CORP cross-origin', r.code === 200 && Buffer.isBuffer(r.raw) && r.raw.equals(s256) && r.headers['content-type'] === 'image/webp' && r.headers['cache-control'] === 'public, max-age=31536000, immutable' && r.headers['x-content-type-options'] === 'nosniff' && r.headers['etag'] === '"' + SH + '-256"' && r.headers['cross-origin-resource-policy'] === 'cross-origin');
r = await call('HEAD', '/api/comms/av/' + SH + '-64.webp'); ok('/av HEAD: 200, no body', r.code === 200 && r.raw === undefined && r.headers['content-length'] === s64.length);
r = await call('GET', '/api/comms/av/' + orphan + '-256.webp'); const r2 = await call('GET', '/api/comms/av/%2e%2e%2f%2e%2e%2fetc-256.webp'), r3 = await call('GET', '/api/comms/av/' + SH + '-128.webp');
ok('/av: unassigned hash, path tricks, other sizes -> 404 {error, code:404}', r.code === 404 && r2.code === 404 && r3.code === 404 && r.body.code === 404);
r = await call('POST', '/api/comms/avatar', { raw: inP }); ok('upload without a token -> 401', r.code === 401);
r = await call('POST', '/api/comms/avatar', { raw: inP, auth: 'abc.def' }); ok('upload with a forged token -> 401', r.code === 401);
r = await call('POST', '/api/comms/avatar', { raw: inP, auth: tok(NORAV) }); ok('upload by a wallet without a Raven License -> 403 (DO perm raven)', r.code === 403);
r = await call('POST', '/api/comms/avatar', { raw: Buffer.from('not an image at all....'), auth: tok(P2) }); ok('upload of a non-image -> 415', r.code === 415);
r = await call('POST', '/api/comms/avatar', { raw: await png(20, 20, 5), auth: tok(P2) }); ok('upload smaller than 32x32 -> 400', r.code === 400);
const big = { raw: Buffer.alloc(0), auth: tok(P2) }; const rb = await (async () => { const res = await call('POST', '/api/comms/avatar', big); return res; })();
r = await (async () => { const q = Readable.from([]); q.url = '/api/comms/avatar'; q.method = 'POST'; q.headers = { authorization: 'Bearer ' + tok(P2), 'content-length': String(6 * 1024 * 1024) }; q.socket = {}; const res = {}; const s = { headersSent: false, setHeader() {}, writeHead: c => { res.code = c; }, end: b => { res.body = JSON.parse(b); } }; await api.handle(q, s); return res; })();
ok('upload with content-length > 5 MB -> 413 before reading', r.code === 413 && rb.code === 400);
T += 10_000; sent.length = 0;
r = await call('POST', '/api/comms/avatar', { raw: inW, auth: tok(P2) });
const hP2 = r.body && r.body.avatar && r.body.avatar.slice(-32);
ok('upload OK -> {ok, avatar:/api/comms/av/<h>, sizes, left} (DO shape), served at once', r.code === 200 && r.body.ok && /^\/api\/comms\/av\/[0-9a-f]{32}$/.test(r.body.avatar) && eq(r.body.sizes, [256, 64]) && r.body.left === AV.perDay - S[0].changes(P2) && (await call('GET', r.body.avatar + '-64.webp')).code === 200, JSON.stringify(r.body));
ok('upload: WS clients get {t:avatar, address, avatar}', sent.some(m => m.t === 'avatar' && m.address === P2 && m.avatar === r.body.avatar));
M.pump(); ok('upload via the API replicates to all nodes', S.every(x => x.hashOf(P2) === hP2));
r = await call('GET', '/api/comms/profile?address=' + P2, { auth: tok(P1) }); ok('/profile carries the avatar ref', r.code === 200 && r.body.profile.avatar === '/api/comms/av/' + hP2);
r = await call('GET', '/api/comms/profile?address=' + CAP, { auth: tok(P1) }); ok('/profile of rGCGLNV = the migrated DO avatar', r.body.profile.avatar === '/api/comms/av/' + SH);
r = await call('GET', '/api/comms/me', { auth: tok(CAP) }); ok('/me carries the avatar ref', r.body.me.avatar === '/api/comms/av/' + SH);
const c0 = S[0].changes(P2); let oks = 0, last = null;
for (let i = 0; i < 8; i++) { T += 1000; r = await call('POST', '/api/comms/avatar', { raw: await png(64 + i, 64, 10 + i), auth: tok(P2) }); if (r.code === 200) { oks++; last = r; } else break; }
ok('limit: 5 changes per 24 h (DO perDay 5, incl. removes) -> then 429', oks === AV.perDay - c0 && last && last.body.left === 0 && r.code === 429 && /5 avatar changes per day/.test(r.body.error) && S[0].changes(P2) === 5, `before ${c0}, ok ${oks}, then ${r.code} ${r.body.error}`);
T += 1000; r = await call('POST', '/api/comms/avatar', { raw: await png(91, 64, 21), auth: tok(CAP) }); ok('crew (STAFF) is not limited, left = null', r.code === 200 && r.body.left === null);
r = await call('POST', '/api/comms/avatar/remove', { auth: tok(P1) }); ok('remove without an avatar -> {ok, avatar:null, already:true}', r.code === 200 && r.body.already === true);
r = await call('POST', '/api/comms/mod/avatar-remove', { auth: tok(P1), body: { address: P2 } }); ok('mod remove by a non-crew wallet -> 403', r.code === 403);
r = await call('POST', '/api/comms/mod/avatar-remove', { auth: tok(CAP), body: { address: P2 } }); M.pump();
ok('mod remove by crew -> removed on all nodes', r.code === 200 && S.every(x => x.urlOf(P2) === null));
// upload rate limit (DO UPL addrPer10m 20) with a fresh api, many tiny bad uploads
let rl = null; for (let i = 0; i < 21; i++) rl = await call('POST', '/api/comms/avatar', { raw: Buffer.from('x'), auth: tok(NORAV) });
ok('upload burst: > 20 per 10 min per wallet / 30 per IP -> 429 (DO UPL)', rl.code === 429 && /10 minutes/.test(rl.body.error), rl.code + ' ' + JSON.stringify(rl.body));
const off = new CommsApi({ store: new CommsStore({ id: 1 }), tokens, auth: { verify: async () => null } });
const ro = await (async () => { const q = Readable.from([]); q.url = '/api/comms/info'; q.method = 'GET'; q.headers = {}; const res = {}; const s = { headersSent: false, setHeader() {}, writeHead: c => { res.code = c; }, end: b => { res.body = JSON.parse(b); } }; await off.handle(q, s); return res; })();
ok('kill switch (no avatar store): /info avatar.enabled false (t2294 behaviour)', ro.body.avatar.enabled === false); off.close(); api.close();
{ const pins = []; const sp = new AvatarStore({ dir: mkdtempSync(join(tmpdir(), 'avp-')), id: 9, now: clock, pin: async (h, f) => { pins.push([h, f[256].length]); } }); const hp = sp.set(P1, rP.out); await new Promise(r => setTimeout(r, 20));
  const sn = new AvatarStore({ dir: mkdtempSync(join(tmpdir(), 'avq-')), id: 9, now: clock, pin: async () => { throw new Error('pin down'); } });
  ok('pin hook (Filecoin design hook): called once for a local upload with the hash; a failing pin does not affect the upload; off by default', pins.length === 1 && pins[0][0] === hp && !!sn.set(P1, rP.out) && S[0].pin === null); }
writeFileSync(new URL('./results-avatars.json', import.meta.url), JSON.stringify({ fail, results }, null, 1));
console.log(`\navatars: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
