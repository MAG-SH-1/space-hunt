// t2120 stage 2: signed-in player endpoints on the node + live public reads.
//   /api/player-profile  GET ?address=  | POST {address, name?, ship?}     (same shapes as the DO server)
//   /api/player-language GET | POST {language}   (address: x-hunt-address)  — RU only for STAFF wallets
//   /api/player-faq      GET | POST {faqHidden}  (address: x-hunt-address)
//   /api/dock-names      public: DO snapshot names + live profile names (profile name first)
//   /api/licenses        public: odinseyes registry, cached 5 min, snapshot fallback
// Auth = Authorization: Bearer <Xaman OAuth2 token> (player-auth.mjs); the claimed address must equal the token's account.
import { readFileSync } from 'node:fs';
import { bearerOf, isAddr } from './player-auth.mjs';
import { STAFF } from './player-store.mjs';
const SNAP = JSON.parse(readFileSync(new URL('./public-api-snapshot.json', import.meta.url), 'utf8'));
const LICENSES = 'https://odinseyes.io/api/registry/licenses';
const txt = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>"`]/g, '').slice(0, 128) : v;
export class PlayerApi {
  constructor({ auth, store, fetchImpl = globalThis.fetch, now = () => Date.now(), licTtlMs = 5 * 60_000, log = () => {}, sessions = null, dockNames = null }) {
    Object.assign(this, { auth, store, fetchImpl, now, licTtlMs, log, sessions, dockNamesSrc: dockNames }); this.lic = null; this.licAt = 0; this.licP = null; this.stats = { authOk: 0, authBad: 0, writes: 0, licLive: 0, licFail: 0 };
  }
  async licenses() {
    if (this.lic && this.now() - this.licAt < this.licTtlMs) return this.lic;
    if (!this.licP) this.licP = (async () => {
      try { const r = await this.fetchImpl(LICENSES, { signal: AbortSignal.timeout(6000) }); const j = await r.json();
        if (!j || !Array.isArray(j.licenses)) throw new Error('bad licenses');
        this.lic = { ok: true, count: j.licenses.length, _fetchedAt: new Date(this.now()).toISOString(), _source: 'live', licenses: j.licenses.map(l => ({ licenseNo: l.licenseNo, eye: txt(l.eye), eyeHex: txt(l.eyeHex), bg: txt(l.bg), bgFamily: txt(l.bgFamily), tier: txt(l.tier), owner: txt(l.owner), mintLedger: l.mintLedger })) };
        this.licAt = this.now(); this.stats.licLive++; }
      catch (e) { this.stats.licFail++; this.log('licenses', e.message); if (!this.lic) { this.lic = { ...SNAP.licenses, _source: 'snapshot' }; this.licAt = this.now() - this.licTtlMs + 60_000; } }
      finally { this.licP = null; }
      return this.lic; })();
    return this.licP;
  }
  dockNames() {
    if (this.dockNamesSrc) { try { const v = this.dockNamesSrc.names(); if (v && v.names) return v; } catch (e) { this.log('dock-names', e.message); } }   // t2835 item 7: live refresh (dock-names.mjs)
    const base = SNAP.dockNames || { v: 1, names: {} }, names = { ...(base.names || {}) };
    for (const [a, n] of Object.entries(this.store.names4dock())) if (names[a]) names[a] = { name: n, src: a === 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' ? 'captain' : 'game' };
    return { v: 1, at: this.now(), names };
  }
  async who(q) { const tok = bearerOf(q); if (!tok) return null; const v = await this.auth.verify(tok); if (v) this.stats.authOk++; else this.stats.authBad++;
    // t2835 item 2: a sh-session token of a wallet that signed in again elsewhere (or ended the session) is refused everywhere (q._revoked -> 401 reason)
    if (v && this.sessions && v.via === 'sh-session' && this.sessions.see(v) === 'revoked') { q._revoked = true; this.stats.revoked = (this.stats.revoked || 0) + 1; return null; }
    return v; }
  // -> true when answered
  async handle(q, s) {
    const u = new URL(q.url || '/', 'https://node.invalid'), p = u.pathname.replace(/\/+$/, '');
    const send = (code, obj) => { s.writeHead(code); s.end(JSON.stringify(obj)); return true; };
    if (p === '/api/dock-names' && q.method === 'GET') return send(200, this.dockNames());
    if (p === '/api/licenses' && q.method === 'GET') return send(200, await this.licenses());
    if (p !== '/api/player-profile' && p !== '/api/player-language' && p !== '/api/player-faq') return false;
    if (q.method !== 'GET' && q.method !== 'POST') return send(405, { error: 'method' });
    let body = {};
    if (q.method === 'POST') {
      try { body = await new Promise((ok, no) => { let t = ''; q.setEncoding('utf8'); q.on('data', d => { t += d; if (t.length > 4096) { no(new Error('big')); q.destroy(); } }); q.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { no(new Error('json')); } }); q.on('error', no); }); }
      catch { return send(400, { error: 'bad-json' }); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400, { error: 'bad-json' });
    }
    const claimed = String((p === '/api/player-profile' ? (q.method === 'GET' ? u.searchParams.get('address') : body.address) : q.headers['x-hunt-address']) || '').trim();
    if (p === '/api/player-profile' && !isAddr(claimed)) return send(400, { error: 'bad-address' });
    const id = await this.who(q);
    if (!id || id.address !== claimed) return send(401, q._revoked ? { error: 'auth-required', reason: 'revoked' } : { error: 'auth-required' });
    const a = id.address;
    if (p === '/api/player-profile') {
      if (q.method === 'GET') return send(200, { ok: true, profile: this.store.get(a) });
      const patch = {}; if ('name' in body) patch.name = body.name; if ('ship' in body) patch.ship = body.ship;
      if (!('name' in patch) && !('ship' in patch)) return send(400, { error: 'empty-patch' });
      const out = this.store.set(a, patch); this.stats.writes++;
      if (out.code === 'name-taken') return send(409, { error: 'Это имя уже занято', code: 'name-taken' });
      return send(out.error ? 400 : 200, out);
    }
    if (p === '/api/player-language') {
      const can = STAFF.has(a), eff = l => can && l === 'ru' ? 'ru' : 'en';
      if (q.method === 'GET') return send(200, { language: eff(this.store.get(a).language), canChooseLanguage: can });
      if (!can) return send(403, { error: 'language-forbidden', language: 'en', canChooseLanguage: false });
      if (Object.keys(body).some(k => k !== 'language') || !['en', 'ru'].includes(body.language)) return send(400, { error: 'bad-language' });
      const out = this.store.set(a, { language: body.language }); this.stats.writes++;
      return send(200, { language: eff(out.profile.language), canChooseLanguage: true });
    }
    // player-faq
    if (q.method === 'GET') return send(200, { faqHidden: this.store.get(a).faqHidden === true });
    if (Object.keys(body).length !== 1 || typeof body.faqHidden !== 'boolean') return send(400, { error: 'bad-preference' });
    const out = this.store.set(a, { faqHidden: body.faqHidden }); this.stats.writes++;
    return send(200, { faqHidden: out.profile.faqHidden === true });
  }
}
