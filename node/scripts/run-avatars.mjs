// t2300c test child: one node process = mesh (WsNet, TLS, node keys) + chat store + avatar store + the real CommsApi on the node's
// HTTPS port (same wiring as scripts/node-main.mjs, without the hunt). Driven over IPC by test/avatars-7x.test.mjs.
// Test-only auth: Xaman bearers are not used; the test asks a node for a comms token (CommsTokens, signed by that node's key) over IPC.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WsNet } from '../src/transport-ws.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { CommsStore } from '../src/comms-store.mjs';
import { CommsApi, CommsTokens } from '../src/comms-api.mjs';
import { AvatarStore } from '../src/avatar-store.mjs';
import { makeAvatar } from '../src/avatar-codec.mjs';
import { STAFF } from '../src/player-store.mjs';
const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const key = loadOrCreateNodeKey(cfg.keyDir);
process.send({ t: 'pub', id: cfg.id, pub: key.pubHex });
process.on('message', async m => {
  if (m.t === 'token') return process.send({ t: 'token', rid: m.rid, token: api.tokens.issue(m.address, 'test') });
  if (m.t !== 'go') return;
  const peers = m.roster.map(r => ({ id: r.id, host: '127.0.0.1', port: r.port, pub: Buffer.from(r.pub, 'hex') }));
  const net = new WsNet({ id: cfg.id, port: cfg.port, host: '127.0.0.1', key, peers, hbMs: 500 });
  await net.listen();
  const comms = new CommsStore({ file: join(cfg.keyDir, 'comms.json'), id: cfg.id });
  const avatars = new AvatarStore({ dir: join(cfg.keyDir, 'avatars'), id: cfg.id, staff: STAFF, seed: JSON.parse(readFileSync(new URL('../src/avatars-seed/avatars-map.json', import.meta.url), 'utf8')), seedDir: fileURLToPath(new URL('../src/avatars-seed/', import.meta.url)) });
  globalThis.api = new CommsApi({ store: comms, tokens: new CommsTokens({ id: cfg.id, priv: key.priv, roster: peers.map(p => ({ id: p.id, pub: p.pub })) }), auth: { verify: async () => null },
    licenses: async () => ({ licenses: (cfg.ravens || []).map((owner, i) => ({ owner, licenseNo: i + 1, tier: 'raven', eyeHex: null })) }), avatars, makeAvatar });
  net.https.on('request', (q, s) => { s.setHeader('content-type', 'application/json'); s.setHeader('cache-control', 'no-store');
    if ((q.url || '').startsWith('/api/comms/')) return void api.handle(q, s).then(done => { if (!done) { s.writeHead(404); s.end('{}'); } }, () => { s.writeHead(500); s.end('{}'); });
    s.writeHead(404); s.end('{}'); });
  comms.attach(net); avatars.attach(net);
  setInterval(() => avatars.tick(), cfg.tickMs || 1000).unref();
  setInterval(() => process.send({ t: 'st', id: cfg.id, links: net.connected(), av: avatars.info(), a: Object.fromEntries([...avatars.assign].map(([k, v]) => [k, v.h])) }), 250);
});
