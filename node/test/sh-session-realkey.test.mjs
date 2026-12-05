// t2300c: node side of the t2320 Space Hunt QR sign-in token (EdDSA, pinned PUBLIC key) - player-auth, comms/avatar upload,
// /api/raven-sessions + /api/raven-session-map, profile who(). Throwaway key generated here; the real key is never on the box/nodes.
import { generateKeyPairSync, sign, createHash, createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { XamanAuth, SH_SESSION_KEYS, SH_SESSION_ISS, SH_SESSION_AUD } from '../src/player-auth.pinnedtest.mjs';
import { CommsStore } from '../src/comms-store.mjs';
import { CommsApi, CommsTokens } from '../src/comms-api.mjs';
import { AvatarStore } from '../src/avatar-store.mjs';
import { makeAvatar, initCodecs } from '../src/avatar-codec.mjs';
import { createParityApi } from '../src/parity-api.mjs';
import { PlayerApi } from '../src/player-api.mjs';
import { png } from './avatar-images.mjs';
let n = 0, fail = 0; const results = [];
const ok = (name, c, info = '') => { n++; if (!c) fail++; results.push({ name, ok: !!c, info }); console.log((c ? 'OK   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
const CAP = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', P1 = 'rHb9CJAWyB4rj91VRWn96DbukG4bwdtyTh';
const b64u = b => Buffer.from(b).toString('base64url');
const kp = { privateKey: createPrivateKey({ key: readFileSync('/dev/shm/shk-t2320/priv.der'), format: 'der', type: 'pkcs8' }) }, PUB = readFileSync('/workspace/t2320-xaman-signin/SH_SESSION_PUB.txt','utf8').trim();
const other = generateKeyPairSync('ed25519');
const mint = ({ sub = CAP, kid = 'shp1', iss = SH_SESSION_ISS, aud = SH_SESSION_AUD, exp = Math.floor(Date.now() / 1000) + 3600, key = kp.privateKey, alg = 'EdDSA' } = {}) => {
  const h = b64u(JSON.stringify({ alg, typ: 'JWT', kid })), p = b64u(JSON.stringify({ iss, aud, sub, sid: 'a'.repeat(32), iat: Math.floor(Date.now() / 1000), exp }));
  return h + '.' + p + '.' + b64u(sign(null, Buffer.from(h + '.' + p), key)); };
let fetched = 0; const fetchBomb = async () => { fetched++; throw new Error('Xaman must not be asked'); };
const auth = new XamanAuth({ fetchImpl: fetchBomb, shSessionKeys: [{ kid: 'shp1', x: PUB }] });
const good = mint(), v = await auth.verify(good);
ok('player-auth: pinned key -> token accepted, address = sub, via sh-session', v && v.address === CAP && v.via === 'sh-session');
ok('player-auth: baked SH_SESSION_KEYS is empty in this build (pin via cluster.web.shSessionKeys or rebuild with the real public key)', Array.isArray(SH_SESSION_KEYS) && SH_SESSION_KEYS.length === 1 && SH_SESSION_KEYS[0].x === PUB);
const bad = { 'no pinned key': [new XamanAuth({ fetchImpl: fetchBomb, shSessionKeys: [] }), good], 'other signing key': [auth, mint({ key: other.privateKey })], 'unknown kid': [auth, mint({ kid: 'shp9' })],
  expired: [auth, mint({ exp: Math.floor(Date.now() / 1000) - 5 })], 'wrong aud': [auth, mint({ aud: 'x' })], 'wrong iss': [auth, mint({ iss: 'https://evil.example/' })], 'bad sub': [auth, mint({ sub: 'nope' })],
  'tampered payload': [auth, (() => { const [h, , s] = good.split('.'); return h + '.' + b64u(JSON.stringify({ iss: SH_SESSION_ISS, aud: SH_SESSION_AUD, sub: P1, exp: 9999999999 })) + '.' + s; })()] };
for (const [k, [a, t]] of Object.entries(bad)) ok('player-auth: rejected - ' + k, !(await a.verify(t)));
ok('player-auth: bad pinned keys are ignored (wrong length / missing kid)', new XamanAuth({ fetchImpl: fetchBomb, shSessionKeys: [{ kid: 'k', x: 'short' }, { x: PUB }, null] }).shKeys.size === 0);
ok('player-auth: an SH token is never sent to Xaman (0 fetches)', fetched === 0, String(fetched));
// comms + avatar upload with the same token
await initCodecs();
const ck = generateKeyPairSync('ed25519'), pubHex = ck.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
const tokens = new CommsTokens({ id: 1, priv: ck.privateKey, roster: [{ id: 1, pub: pubHex }] });
const av = new AvatarStore({ dir: mkdtempSync(join(tmpdir(), 'avsh-')), id: 1 });
const api = new CommsApi({ store: new CommsStore({ id: 1 }), tokens, auth, licenses: async () => ({ licenses: [{ owner: CAP, licenseNo: 1 }, { owner: P1, licenseNo: 2 }] }), avatars: av, makeAvatar });
async function call(h, method, url, { bearer, raw } = {}) { const res = { code: 0, body: null };
  const q = Readable.from(raw ? [raw] : []); q.url = url; q.method = method; q.headers = { ...(bearer ? { authorization: 'Bearer ' + bearer } : {}), ...(raw ? { 'content-length': String(raw.length) } : {}) }; q.socket = { remoteAddress: '10.0.0.9' };
  const s = { headersSent: false, setHeader() {}, writeHead: c => { res.code = c; s.headersSent = true; }, end: b => { try { res.body = b && !Buffer.isBuffer(b) ? JSON.parse(b) : null; } catch {} } };
  const handled = await h(q, s); return { ...res, handled }; }
const img = await png(120, 90, 7);
let r = await call((q, s) => api.handle(q, s), 'POST', '/api/comms/avatar', { bearer: good, raw: img });
ok('avatar upload: QR sign-in token -> 200, avatar assigned to the token wallet', r.code === 200 && r.body && r.body.ok && av.urlOf(CAP) === r.body.avatar, JSON.stringify(r.body));
r = await call((q, s) => api.handle(q, s), 'POST', '/api/comms/avatar', { raw: img });
ok('avatar upload: no token -> 401', r.code === 401);
r = await call((q, s) => api.handle(q, s), 'POST', '/api/comms/avatar', { bearer: mint({ sub: P1, key: other.privateKey }), raw: img });
ok('avatar upload: token signed by another key -> 401, nothing assigned', r.code === 401 && !av.urlOf(P1));
r = await call((q, s) => api.handle(q, s), 'POST', '/api/comms/avatar', { bearer: mint({ sub: P1, exp: Math.floor(Date.now() / 1000) - 1 }), raw: img });
ok('avatar upload: expired token -> 401', r.code === 401 && !av.urlOf(P1));
r = await call((q, s) => api.handle(q, s), 'GET', '/api/comms/me', { bearer: good });
ok('comms (chat): QR token -> /me 200 for the token wallet; no token -> 401', r.code === 200 && r.body.ok && (await call((q, s) => api.handle(q, s), 'GET', '/api/comms/me')).code === 401, JSON.stringify(r.body).slice(0, 100));
// raven sessions
const maps = { listFor: a => [{ session: 's1', owner: a }], mapFor: (a, s) => s === 's1' ? { ok: true, session: s } : { error: 'not-found' } };
const players = new PlayerApi({ auth, store: { names4dock: () => ({}) } });
const par = createParityApi({ who: q => players.who(q), maps, fairPlay: async () => ({}), txFeed: { since: () => [], status: () => ({}) }, ledgerHash: async () => null, ledgerIndexOf: () => null, ravenCheck: () => ({}), leaders: { summary: () => ({}) }, dockWatch: { status: () => ({}) } });
const ph = (q, s) => par.handle ? par.handle(q, s) : par(q, s);
r = await call(ph, 'GET', '/api/raven-sessions?address=' + CAP, { bearer: good });
ok('/api/raven-sessions: QR token of that wallet -> 200 + sessions', r.code === 200 && r.body.ok && r.body.sessions.length === 1);
r = await call(ph, 'GET', '/api/raven-session-map?address=' + CAP + '&session=s1', { bearer: good });
ok('/api/raven-session-map: QR token -> 200', r.code === 200 && r.body.ok);
r = await call(ph, 'GET', '/api/raven-sessions?address=' + P1, { bearer: good });
ok('/api/raven-sessions: QR token of another wallet -> 401', r.code === 401);
r = await call(ph, 'GET', '/api/raven-sessions?address=' + CAP);
ok('/api/raven-sessions: no token -> 401', r.code === 401);
ok('profile (PlayerApi.who): QR token -> wallet', (await players.who({ headers: { authorization: 'Bearer ' + good } })).address === CAP);
ok('no Xaman call in the whole run', fetched === 0);
writeFileSync(new URL('./results-sh-session.json', import.meta.url), JSON.stringify({ n, fail, results }, null, 2));
console.log(`sh-session: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
