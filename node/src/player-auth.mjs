// t2120 stage 2: player identity on the node = the Xaman OAuth2 (PKCE) token the browser got from Xaman itself.
// The node never signs anything for the player and holds no Xaman secret. Verification:
//   1) RS256 token whose kid is in Xaman's public JWKS (https://oauth2.xumm.app/certs) -> verified offline;
//   2) any other token -> asked to Xaman: GET https://xumm.app/api/v1/jwt/ping with the token as Bearer (Xaman says valid or not).
// Then: issuer/app must be OUR Xaman app (public API key), not expired, and the account (sub) must be a classic r-address.
// Results are cached by sha256(token) (never the token itself); tokens are never logged.
// t2320: 0) EdDSA token whose kid is in SH_SESSION_KEYS / cluster.web.shSessionKeys = the Space Hunt QR sign-in session issued by the
//    Cloudflare Pages Function (spacehunt.space) after a Xaman SignIn payload. Verified OFFLINE with the pinned PUBLIC key (raw Ed25519,
//    base64url); iss/aud/exp/sub checked. The node holds no secret. Unknown kid -> falls through to the Xaman checks below.
import { createHash, createPublicKey, createVerify, verify as edVerify } from 'node:crypto';
// t2320: public half(s) of the Pages Function session key. Filled at package build (t2300c) after the key is generated; [] = off.
export const SH_SESSION_KEYS = [{"kid":"shp1","x":"8DhsXyyWGmJOiMxwHoSwGKcRsQjFPn7k73vOYjLXrak"}];
export const SH_SESSION_ISS = 'https://spacehunt.space/xaman-auth', SH_SESSION_AUD = 'sh-nodes';
export const XAMAN_APP_KEY = 'c97969f7-785f-46d6-8efc-5020ddff0b16';   // public API key of the Space Hunt Xaman app (in the site build too)
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
const b64j = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
export class XamanAuth {
  constructor({ appKey = XAMAN_APP_KEY, fetchImpl = globalThis.fetch, jwksUrl = 'https://oauth2.xumm.app/certs', pingUrl = 'https://xumm.app/api/v1/jwt/ping',
    now = () => Date.now(), recheckMs = 10 * 60_000, log = () => {}, shSessionKeys = SH_SESSION_KEYS } = {}) {
    Object.assign(this, { appKey, fetchImpl, jwksUrl, pingUrl, now, recheckMs, log });
    this.shKeys = new Map((Array.isArray(shSessionKeys) ? shSessionKeys : []).filter(k => k && typeof k.kid === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k.x || '')).map(k => [k.kid, createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: k.x }, format: 'jwk' })]));
    this.cache = new Map(); this.jwks = null; this.jwksAt = 0; this.stats = { ok: 0, bad: 0, offline: 0, ping: 0, pingErr: 0 };
  }
  appOk(p) { if (!this.appKey) return true; return [p.aud, p.client_id, p.app_uuidv4, p.azp].flat().filter(Boolean).includes(this.appKey); }
  async keys() {
    if (this.jwks && this.now() - this.jwksAt < 3600_000) return this.jwks;
    try { const r = await this.fetchImpl(this.jwksUrl, { signal: AbortSignal.timeout(6000) }); const j = await r.json(); if (Array.isArray(j.keys)) { this.jwks = j.keys; this.jwksAt = this.now(); } }
    catch (e) { this.log('jwks fetch failed', e.message); }
    return this.jwks || [];
  }
  // -> { address, exp, via } or null
  async verify(token) {
    if (typeof token !== 'string' || token.length > 8192 || token.split('.').length !== 3) return null;
    const h = createHash('sha256').update(token).digest('hex'), t = this.now(), c = this.cache.get(h);
    if (c && c.until > t) return c.v;
    let v = null;
    try { v = await this.check(token); } catch (e) { this.log('verify error', e.message); v = null; }
    if (v) this.stats.ok++; else this.stats.bad++;
    if (this.cache.size > 5000) this.cache.clear();
    this.cache.set(h, { v, until: v ? Math.min(v.exp, t + this.recheckMs) : t + 30_000 });
    return v;
  }
  async check(token) {
    const [hs, ps, ss] = token.split('.'); let hdr, p;
    try { hdr = b64j(hs); p = b64j(ps); } catch { return null; }
    const t = this.now(), expMs = p && Number.isFinite(+p.exp) ? +p.exp * 1000 : t + this.recheckMs;
    if (expMs <= t) return null;
    if (hdr.alg === 'EdDSA') {   // t2320: Space Hunt QR session (never sent to Xaman: it is not a Xaman token)
      const key = this.shKeys.get(hdr.kid); if (!key) return null;
      if (!edVerify(null, Buffer.from(hs + '.' + ps), key, Buffer.from(ss, 'base64url'))) return null;
      if (p.iss !== SH_SESSION_ISS || p.aud !== SH_SESSION_AUD || !isAddr(p.sub) || !Number.isFinite(+p.exp)) return null;
      this.stats.sh = (this.stats.sh || 0) + 1; return { address: p.sub, sid: typeof p.sid === 'string' ? p.sid : '', exp: expMs, via: 'sh-session', aat: Number.isFinite(+p.aat) && +p.aat > 0 ? Math.floor(+p.aat) : (Number.isFinite(+p.iat) ? Math.floor(+p.iat) : 0) };   // t2835: aat = original sign-in (single-session order)
    }
    if (hdr.alg === 'RS256' && hdr.kid) {
      const k = (await this.keys()).find(x => x.kid === hdr.kid && x.kty === 'RSA');
      if (k) {
        const ver = createVerify('RSA-SHA256'); ver.update(hs + '.' + ps);
        if (!ver.verify(createPublicKey({ key: k, format: 'jwk' }), Buffer.from(ss, 'base64url'))) return null;
        if (p.iss && p.iss !== 'https://oauth2.xumm.app') return null;
        if (!this.appOk(p)) return null;
        const address = isAddr(p.sub) ? p.sub : isAddr(p.account) ? p.account : null;
        if (!address) return null;
        this.stats.offline++; return { address, exp: expMs, via: 'jwks' };
      }
    }
    // online: Xaman decides
    let j;
    try { const r = await this.fetchImpl(this.pingUrl, { headers: { authorization: 'Bearer ' + token, accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
      this.stats.ping++; if (!r.ok) return null; j = await r.json(); }
    catch (e) { this.stats.pingErr++; throw e; }
    if (!j || j.pong !== true) return null;
    const q = { ...p, ...(j.jwtData || {}), ...j };
    if (!this.appOk(q)) return null;
    const address = isAddr(q.sub) ? q.sub : isAddr(q.account) ? q.account : null;
    if (!address) return null;
    return { address, exp: Number.isFinite(+q.exp) ? +q.exp * 1000 : expMs, via: 'ping' };
  }
}
export function bearerOf(req) { const a = String(req.headers.authorization || ''); return /^Bearer [A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]*$/.test(a) ? a.slice(7) : null; }
