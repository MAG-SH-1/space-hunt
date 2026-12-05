// Phase 4 browser side (no browser needed: Node has the same WebCrypto + the adapter takes an injected WebSocket):
// game key (non-extractable Ed25519), ticket Payment = what the nodes read, ClusterSocket control/seq/redirect logic,
// EN+RU texts, staged Xaman ticket endpoint, main.js one-line patch on the live copy, TLS option A (per-host cert on WsNet).
import { writeFileSync, readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import tls from 'node:tls';
import { gameKey, memoryStore } from '../client/game-key.js';
import { ticketTxjson, rekeyTxjson } from '../client/ticket.js';
import { ClusterSocket, STATUS } from '../client/cluster-socket.js';
import { makeTicketEndpoint } from '../client/xaman-ticket-endpoint.mjs';
import { patchMain, ANCHOR } from '../client/patch-main.mjs';
import { XahauTickets } from '../src/tickets.mjs';
import { WsNet } from '../src/transport-ws.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { playAuthMsg } from '../src/gateway.mjs';
import { huntInputDigest } from '../src/engine-hunt.mjs';
import { createPublicKey, verify } from 'node:crypto';
import { reservePorts } from './free-ports.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', A = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
const edPub = hex => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(hex.slice(2), 'hex')]), format: 'der', type: 'spki' });
// ---- game key ----
const store = memoryStore(), k1 = await gameKey(A, { store }), k1b = await gameKey(A, { store });
let exportable = true; try { await crypto.subtle.exportKey('pkcs8', k1.privateKey); } catch { exportable = false; }
ok('game key: WebCrypto Ed25519, ED + 32-byte pub, private key NOT extractable, same key reloaded from the store', /^ED[0-9A-F]{64}$/.test(k1.pubHex) && !exportable && k1b.pubHex === k1.pubHex && !k1.privateKey.extractable);
const msg = Buffer.from('x'); ok('game key signatures verify with node:crypto (what the gateway uses)', verify(null, msg, edPub(k1.pubHex), Buffer.from(await k1.sign(msg), 'hex')));
// ---- ticket ----
const tj = ticketTxjson({ sid: 31, pubHex: k1.pubHex });
const tk = new XahauTickets({ rpc: async () => ({}), poolAddress: POOL });
const keys = await tk.sessionKeys(31, [A], [{ ...tj, Account: A }]);
ok('ticket Payment: rshunt, 10 XAH, tag (1<<29)|31, memo parsed back by the nodes (tickets.sessionKeys) to this game key', tj.Destination === POOL && tj.Amount === '10000000' && tj.DestinationTag === ((1 << 29) | 31) && keys[A] === k1.pubHex);
const rk = rekeyTxjson({ sid: 31, pubHex: k1.pubHex });
ok('re-key Payment (1 drop, kind 5) is accepted by the nodes too; bad sid / key refused', rk.Amount === '1' && (rk.DestinationTag >>> 29) === 5 && (await tk.sessionKeys(31, [A], [{ ...rk, Account: A }]))[A] === k1.pubHex && (() => { try { ticketTxjson({ sid: 0, pubHex: k1.pubHex }); return false; } catch { try { ticketTxjson({ sid: 3, pubHex: 'ED00' }); return false; } catch { return true; } } })());
// ---- ClusterSocket with a fake node ----
const sockets = [];
class FakeWS { constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); setTimeout(() => { this.readyState = 1; }, 0); } send(s) { this.sent.push(JSON.parse(s)); } close() { this.readyState = 3; setTimeout(() => this.onclose && this.onclose({}), 0); } push(m) { this.onmessage && this.onmessage({ data: JSON.stringify(m) }); } }
const got = [], statuses = [], controls = [];
const cs = new ClusterSocket({ nodes: ['wss://n0/play', 'wss://n1/play', 'wss://n2/play'], address: A, key: k1, WebSocketImpl: FakeWS, rnd: () => 0, backoffMs: 20, onStatus: s => statuses.push(s), onControl: m => controls.push(m.t) });
cs.onmessage = ev => got.push(JSON.parse(ev.data)); let opened = 0; cs.onopen = () => opened++;
await sleep(5); const w0 = sockets[0];
w0.push({ t: 'hello', node: 0, nonce: 'aa', sessions: [{ sid: 30, phase: 'done' }, { sid: 31, phase: 'lobby' }] }); await sleep(20);
const au = w0.sent.find(m => m.t === 'auth');
ok('adapter: picks the newest session from hello, auth signed with the game key over SHEVR-PLAY1, view feed', au && au.sid === 31 && au.feed === 'view' && verify(null, playAuthMsg(31, 0, 'aa', A), edPub(k1.pubHex), Buffer.from(au.sig, 'hex')));
w0.push({ t: 'redirect', leader: 2, url: 'wss://n2/play' }); await sleep(120);
ok('adapter: redirect -> connects straight to the leader URL', sockets.length === 2 && sockets[1].url === 'wss://n2/play' && statuses.includes('leader-changed'), sockets.map(s => s.url).join(','));
const w2 = sockets[1]; w2.push({ t: 'hello', node: 2, nonce: 'bb' }); await sleep(20);
w2.push({ t: 'welcome', cluster: true, node: 2, sid: 31, epoch: 7, authSeq: 40, seq: 12, you: { address: A, x: 1, y: 2, z: 3 } }); await sleep(5);
cs.send(JSON.stringify({ t: 'join', protocol: 2 })); cs.send(JSON.stringify({ t: 'ticket-request', sid: 31 }));
cs.send(JSON.stringify({ t: 'state', x: 1, epoch: 1, seq: 1 })); cs.send(JSON.stringify({ t: 'fire', dx: 1, dy: 0, dz: 0, epoch: 1, seq: 2 })); await sleep(30);
const ins0 = w2.sent.filter(m => m.t === 'in').map(m => m.ops[0]);
const joinOp = ins0.find(op => op[1].t === '_join'), ins = ins0.filter(op => op[1].t !== '_join');
ok('adapter: after welcome sends one signed _join with this window id (stage 2: enter/reconnect/take over)', !!joinOp && joinOp[1].c === cs.conn && /^[0-9a-f]{16}$/.test(cs.conn) && verify(null, huntInputDigest(31, joinOp), edPub(k1.pubHex), Buffer.from(joinOp[2], 'hex')));
ok('adapter: every game op carries the window id c (t834u)', ins.length > 0 && ins.every(op => op[1].c === cs.conn));
ok('adapter: join/ticket-request stay local (onControl), never sent to a node', !w2.sent.some(m => m.t === 'join' || m.t === 'ticket-request') && controls.includes('ticket-request') && opened === 1);
ok('adapter: inputs re-sequenced to the cluster authority (epoch 7, seq 41, 42) and signed (SHEVR-IN2 digest)', ins.length === 2 && ins[0][1].epoch === 7 && ins[0][1].seq === 41 && ins[1][1].seq === 42 && ins.every(op => verify(null, huntInputDigest(31, op), edPub(k1.pubHex), Buffer.from(op[2], 'hex'))));
w2.push({ t: 'ev', seq: 13, list: [{ t: 'peer', address: 'rX' }, { t: 'fire-rejected', requestSeq: 42 }] }); await sleep(5);
ok('adapter: ev list delivered one by one in the live format; fire-rejected.requestSeq mapped back to main.js seq 2', got.some(m => m.t === 'welcome' && m.cluster) && got.some(m => m.t === 'peer') && got.find(m => m.t === 'fire-rejected').requestSeq === 2);
w2.close(); await sleep(150);
ok('adapter: link lost -> backoff and another node, resumes from its feed seq', sockets.length === 3 && statuses.includes('reconnecting'), sockets.map(s => s.url).join(','));
sockets[2].push({ t: 'hello', node: 1, nonce: 'cc' }); await sleep(20);
ok('adapter: resume auth carries fromSeq = last feed seq (13)', sockets[2].sent.find(m => m.t === 'auth').fromSeq === 13);
cs.close();
// ---- texts ----
const T = JSON.parse(readFileSync(new URL('../client/i18n-cluster.json', import.meta.url)));
const en = Object.keys(T.en), ru = Object.keys(T.ru);
ok('UI texts EN + RU: same keys, every adapter status has a text, placeholders match', en.length >= 12 && en.join() === ru.join() && STATUS.every(s => T.status[s] && T.en[T.status[s]] && T.ru[T.status[s]]) && en.every(key => JSON.stringify(T.en[key].match(/\{\w+\}/g)) === JSON.stringify(T.ru[key].match(/\{\w+\}/g))), `${en.length} keys`);
// ---- staged Xaman endpoint ----
const fakeTickets = { session: async sid => sid === 31 ? { status: 1, seats: 3, cap: 16, deadline: 5000 } : sid === 32 ? { status: 2, seats: 3, cap: 16, deadline: 5000 } : null, validatedLedger: async () => 4000 };
let posted = null; const fakeFetch = async (url, o) => { posted = { url, headers: o.headers, body: JSON.parse(o.body) }; return { ok: true, json: async () => ({ uuid: 'u-1', next: { always: 'https://xumm.app/sign/u-1' }, refs: { qr_png: 'q' } }) }; };
const ep = makeTicketEndpoint({ tickets: fakeTickets, fetchImpl: fakeFetch, env: { XAMAN_API_KEY: 'k-test', XAMAN_API_SECRET: 's-test' } });
const e1 = await ep({ sid: 31, pubHex: k1.pubHex }), e2 = await ep({ sid: 32, pubHex: k1.pubHex }), e3 = await ep({ sid: 31, pubHex: 'zz' });
ok('Xaman ticket endpoint: payload = ticket.js txjson for an open session; closed session / bad key refused; API secret only in the server request headers', e1.status === 200 && JSON.stringify(posted.body.txjson) === JSON.stringify(tj) && e2.status === 409 && e3.status === 400 && !JSON.stringify(e1.json).includes('s-test'), `${e1.status}/${e2.status}/${e3.status}`);
// ---- main.js patch on the live copy ----
const live = '/tmp/live3d/main.js';
if (existsSync(live)) { const src = readFileSync(live, 'utf8'), out = patchMain(src); ok('main.js one-line patch applies to the live copy exactly once (WebSocket -> SH_CLUSTER.socket when enabled)', out.length - src.length === 'window.SH_CLUSTER ? window.SH_CLUSTER.socket(url) : '.length && out.includes('window.SH_CLUSTER.socket(url)')); }
else ok('main.js patch: anchor check works on a sample (live copy not on this box)', patchMain('a ' + ANCHOR + ' b').includes('SH_CLUSTER'));
// ---- TLS option A: a provided per-host cert on WsNet ----
const dir = mkdtempSync(join(tmpdir(), 'tls-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=n1.test', '-addext', 'subjectAltName=DNS:n1.test', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' });
const cert = readFileSync(join(dir, 'c.pem'), 'utf8'), tkey = readFileSync(join(dir, 'k.pem'), 'utf8');
const nk = [0, 1].map(i => loadOrCreateNodeKey(join(dir, 'n' + i))), base = await reservePorts(2);
const peers = nk.map((k, i) => ({ id: i, host: '127.0.0.1', port: base + i, pub: k.pub }));
const n0 = new WsNet({ id: 0, port: base, host: '127.0.0.1', key: nk[0], peers, tls: { cert, key: tkey }, hbMs: 300 }), n1 = new WsNet({ id: 1, port: base + 1, host: '127.0.0.1', key: nk[1], peers, hbMs: 300 });
n0.join(0, () => {}); n1.join(1, () => {}); await n0.listen(); await n1.listen();
const peerCert = await new Promise((res, rej) => { const c = tls.connect({ host: '127.0.0.1', port: base, servername: 'n1.test', ca: cert, checkServerIdentity: () => undefined }, () => { res(c.authorized ? c.getPeerCertificate() : null); c.end(); }); c.on('error', rej); });
ok('TLS option A: WsNet serves the provided per-host cert (a browser trusting the CA can connect); health shows public cert facts only', peerCert && /n1\.test/.test(peerCert.subject.CN) && n0.tlsInfo.source === 'provided' && /n1\.test/.test(n0.tlsInfo.subjectAltName) && !JSON.stringify(n0.tlsInfo).includes('PRIVATE'), n0.tlsInfo.fingerprint256.slice(0, 20));
// was a fixed sleep(1500): flaky when n1.listen() / the TLS probe run late under load and n0's redial backoff (250 ms -> 4 s) has grown; poll up to 6 s instead (cap 4 s + handshake)
const meshT0 = Date.now(); while (Date.now() - meshT0 < 6000 && !(n0.connected().includes(1) && n1.connected().includes(0))) await sleep(25);
ok('mesh still authenticates by node key between a provided-cert node and an ephemeral-cert node', n0.connected().includes(1) && n1.connected().includes(0));
n0.close(); n1.close();
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-client.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nclient: ${pass}/${results.length} passed`); process.exit(fails ? 1 : 0);
