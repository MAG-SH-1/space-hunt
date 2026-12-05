// real pinned public key (SH_SESSION_PUB.txt) baked into the built player-auth; token signed with the matching real private key (read from /dev/shm, never printed)
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { XamanAuth, SH_SESSION_KEYS, SH_SESSION_ISS, SH_SESSION_AUD } from '../src/player-auth.pinnedtest.mjs';
let n = 0, fail = 0; const ok = (name, c) => { n++; if (!c) fail++; console.log((c ? 'OK   ' : 'FAIL ') + name); };
const b64u = b => Buffer.from(b).toString('base64url');
const PUB = readFileSync('/workspace/t2320-xaman-signin/SH_SESSION_PUB.txt', 'utf8').trim();
const priv = createPrivateKey({ key: readFileSync('/dev/shm/shk-t2320/priv.der'), format: 'der', type: 'pkcs8' });
const CAP = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', OTHERW = 'rHb9CJAWyB4rj91VRWn96DbukG4bwdtyTh';
const mint = ({ sub = CAP, kid = 'shp1', iss = SH_SESSION_ISS, aud = SH_SESSION_AUD, exp = Math.floor(Date.now() / 1000) + 3600, key = priv } = {}) => {
  const h = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid })), p = b64u(JSON.stringify({ iss, aud, sub, sid: 'a'.repeat(32), iat: Math.floor(Date.now() / 1000), exp }));
  return h + '.' + p + '.' + b64u(sign(null, Buffer.from(h + '.' + p), key)); };
let fetched = 0; const bomb = async () => { fetched++; throw new Error('no Xaman'); };
const a = new XamanAuth({ fetchImpl: bomb });
ok('baked SH_SESSION_KEYS = [{kid shp1, x = SH_SESSION_PUB.txt}]', SH_SESSION_KEYS.length === 1 && SH_SESSION_KEYS[0].kid === 'shp1' && SH_SESSION_KEYS[0].x === PUB);
const v = await a.verify(mint()); ok('token signed by real private key accepted (address = sub, via sh-session)', v && v.address === CAP && v.via === 'sh-session');
const v2 = await a.verify(mint({ sub: OTHERW })); ok('same key, other wallet sub accepted as that wallet (gating is server-side)', v2 && v2.address === OTHERW);
const other = generateKeyPairSync('ed25519').privateKey;
for (const [nm, t] of [['other signing key', mint({ key: other })], ['unknown kid', mint({ kid: 'shp9' })], ['expired', mint({ exp: Math.floor(Date.now() / 1000) - 10 })], ['wrong aud', mint({ aud: 'x' })], ['wrong iss', mint({ iss: 'x' })],
  ['tampered payload', (() => { const [h, , s] = mint().split('.'); return h + '.' + b64u(JSON.stringify({ iss: SH_SESSION_ISS, aud: SH_SESSION_AUD, sub: OTHERW, exp: 9999999999 })) + '.' + s; })()], ['garbage', 'abc.def.ghi']])
  { let r = null; try { r = await a.verify(t); } catch { r = null; } ok('rejected - ' + nm, !r); }
ok('no Xaman call', fetched === 0);
console.log(`sh-session-pinned: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
