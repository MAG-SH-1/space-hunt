// t2300c rollback check: after a rollback to t2294 the root is not re-extracted, so the t2300c comms-api.mjs / player-auth.mjs / avatar files stay on disk.
// The t2294 node-main calls them without avatars / shSessionKeys -> must behave exactly like the payload today (avatar disabled, /av 404, upload 501).
import { Readable } from 'node:stream';
import { generateKeyPairSync } from 'node:crypto';
import { CommsStore } from '../src/comms-store.mjs';
import { CommsApi, CommsTokens } from '../src/comms-api.mjs';
import { XamanAuth } from '../src/player-auth.mjs';
const ck = generateKeyPairSync('ed25519'), pub = ck.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
// exactly the t2294 node-main call shape (no avatars / makeAvatar; XamanAuth without shSessionKeys)
const api = new CommsApi({ store: new CommsStore({ id: 1 }), tokens: new CommsTokens({ id: 1, priv: ck.privateKey, roster: [{ id: 1, pub }] }), auth: new XamanAuth({ fetchImpl: async () => { throw 0; } }) });
const call = async (m, url, raw) => { const res = {}; const q = Readable.from(raw ? [raw] : []); q.url = url; q.method = m; q.headers = raw ? { 'content-length': String(raw.length) } : {}; q.socket = {};
  const s = { headersSent: false, setHeader() {}, writeHead: c => { res.code = c; }, end: b => { try { res.body = JSON.parse(b); } catch {} } }; await api.handle(q, s); return res; };
const i = await call('GET', '/api/comms/info'), a = await call('GET', '/api/comms/av/0612db1738383377fda2924c84e345a2-256.webp'), u = await call('POST', '/api/comms/avatar', Buffer.from('x'));
console.log(JSON.stringify({ info: i.code, avatar: i.body.avatar, av: a.code, upload: u.code, uploadBody: u.body }));
