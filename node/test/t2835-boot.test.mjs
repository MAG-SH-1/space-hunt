// t2835: real node-main process (mock RPC): the integrated zo wiring boots; /health shows stage zo + the new fields; new routes answer with the contract codes.
import { spawn } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { reservePorts } from './free-ports.mjs';
let n = 0, fails = 0; const ok = (name, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mkpub = () => ('ED' + Buffer.from(generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex')).toUpperCase();
const dir = mkdtempSync(join(tmpdir(), 't2835boot-')), keyDir = join(dir, 'key'), me = loadOrCreateNodeKey(keyDir);
const rpc = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { const m = JSON.parse(b).method; let res;
  if (m === 'ledger') res = { ledger: { ledger_index: 5000, ledger_hash: 'AB'.repeat(32), closed: true }, validated: true }; else res = { status: 'error', error: 'actNotFound' };
  s.end(JSON.stringify({ result: res })); }); }).listen(0, '127.0.0.1');
await new Promise(r => rpc.on('listening', r));
const port = await reservePorts(1);
writeFileSync(join(dir, 'cluster.json'), JSON.stringify({ v: 3, peers: [me.pubHex, mkpub(), mkpub()].map((pub, id) => ({ id, host: '127.0.0.1', port: id === 0 ? port : 1 + id, pub })),
  session: { rpc: 'http://127.0.0.1:' + rpc.address().port, networkId: 21338 }, web: { dockWatch: false, txFeed: false } }));
const child = spawn(process.execPath, ['scripts/node-main.mjs'], { env: { ...process.env, HOME: dir, PORT: String(port), HOST: '127.0.0.1', SHEVR_KEY_DIR: keyDir, SHEVR_CLUSTER: join(dir, 'cluster.json') }, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = ''; child.stdout.on('data', d => logs += d); child.stderr.on('data', d => logs += d); let exited = null; child.on('exit', c => exited = c);
const req = (path, { method = 'GET', headers = {} } = {}) => new Promise((res, rej) => { const r = https.request({ host: '127.0.0.1', port, path, method, headers, rejectUnauthorized: false }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { let j = null; try { j = JSON.parse(d); } catch {} res({ code: x.statusCode, j, d }); }); }); r.on('error', rej); r.end(); });
let h = null; for (let i = 0; i < 60 && !(h && h.api); i++) { await sleep(500); try { h = (await req('/health')).j; } catch {} }
const A = h && h.api || {};
ok('node-main boots with the zo wiring (process alive, /health.api)', exited === null && !!h && !!h.api, exited === null ? '' : logs.slice(-600));
ok('/health api.parity.stage = t2400c5f2b4cwqehrzp', A.parity && A.parity.stage === 't2400c5f2b4cwqehrzp', A.parity && A.parity.stage);
ok('/health: new fields sessions / extras / commsExtras / ops (mail:false) / dockNames / analytics', A.sessions && A.extras && A.commsExtras && A.ops && A.ops.mail === false && A.dockNames && 'analytics' in A, JSON.stringify(A.ops));
const tk = await req('/api/tickets'); ok('/api/tickets answers 200 with the live tickets shape (cluster block)', tk.code === 200 && tk.j && 'live' in tk.j && tk.j.cluster && 'phase' in tk.j.cluster, tk.d.slice(0, 160));
const sm = await req('/api/starmap'); ok('/api/starmap answers the frozen map (nodes) + vigAt', sm.code === 200 && sm.j && Array.isArray(sm.j.nodes) && sm.j.nodes.length > 0 && 'vigAt' in sm.j, String(sm.code));
const pd = await req('/api/player-dock?address=rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN'); ok('/api/player-dock without a session -> 401 auth-required (not a crash)', pd.code === 401 && pd.j && pd.j.error === 'auth-required', pd.d.slice(0, 100));
const rc = await req('/api/raven-check?address=rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN'); ok('/api/raven-check -> 200 dock info', rc.code === 200 && rc.j && rc.j.address === 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' && 'dock' in rc.j, rc.d.slice(0, 160));
const an = await req('/api/admin-analytics/capability', { headers: { 'x-hunt-address': 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', 'x-hunt-sid': 'abc' } }); ok('/api/admin-analytics: x-hunt-* headers alone -> 401 (staff bearer only)', an.code === 401, an.d.slice(0, 100));
const oa = await req('/api/ops-alerts'); ok('/api/ops-alerts without a session -> 401', oa.code === 401, oa.d.slice(0, 100));
const ci = await req('/api/comms/info'); ok('/api/comms/info answers (chat + extras wired)', ci.code === 200 && ci.j && ci.j.ok === true, ci.d.slice(0, 120));
ok('no wiring error in the log', !/session runner failed|api error|TypeError|ReferenceError/.test(logs), (logs.match(/.*(failed|Error).*/) || [''])[0].slice(0, 200));
child.kill(); rpc.close();
console.log('t2835-boot: ' + (n - fails) + '/' + n + ' passed'); process.exit(fails ? 1 : 0);
