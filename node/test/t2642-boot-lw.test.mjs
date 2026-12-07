// t2570r: real node-main process with ops.enabled and a mock RPC: /health.evrCaps shows balance, rpc failover stats and spend totals; the primary answers 'units quota' to account_tx.
import { spawn } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { reservePorts } from './free-ports.mjs';
import { EVR_ISSUER } from '../src/evr-caps.mjs';
const results = []; let fails = 0; const ok = (n, c, x = '') => { results.push({ name: n, pass: !!c, extra: x }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', mkpub = () => ('ED' + Buffer.from(generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex')).toUpperCase();
const dir = mkdtempSync(join(tmpdir(), 'evrboot-')), keyDir = join(dir, 'key'), me = loadOrCreateNodeKey(keyDir);
let atxCalls = 0;
const rpc = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { const j = JSON.parse(b), m = j.method; let res;
  if (m === 'account_lines') res = { lines: [{ account: EVR_ISSUER, currency: 'EVR', balance: '278.5' }] };
  else if (m === 'ledger') res = { ledger: { ledger_index: 5000, ledger_hash: 'AB'.repeat(32), closed: true }, validated: true };
  else if (m === 'account_tx') { atxCalls++; res = atxCalls === 1 ? { status: 'error', error: 'slowDown', error_message: 'rate limit: units quota (50000 per 10s) exhausted, retry in ~300ms' } : { transactions: [] }; }
  else res = { status: 'error', error: 'actNotFound' };
  s.end(JSON.stringify({ result: res })); }); }).listen(0, '127.0.0.1');
await new Promise(r => rpc.on('listening', r));
const port = await reservePorts(1);
writeFileSync(join(dir, 'cluster.json'), JSON.stringify({ v: 3, peers: [me.pubHex, mkpub(), mkpub()].map((pub, id) => ({ id, host: '127.0.0.1', port: id === 0 ? port : 1 + id, pub })),
  session: { rpc: 'http://127.0.0.1:' + rpc.address().port, networkId: 21338 }, ops: { enabled: true, submit: false, acquire: false } }));
const child = spawn(process.execPath, ['scripts/node-main.mjs'], { env: { ...process.env, HOME: dir, PORT: String(port), HOST: '127.0.0.1', SHEVR_KEY_DIR: keyDir, SHEVR_CLUSTER: join(dir, 'cluster.json') }, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = ''; child.stdout.on('data', d => logs += d); child.stderr.on('data', d => logs += d); let exited = null; child.on('exit', c => exited = c);
const get = () => new Promise((res, rej) => { const r = https.request({ host: '127.0.0.1', port, path: '/health', rejectUnauthorized: false }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }); r.on('error', rej); r.end(); });
let h = null, ec = null; for (let i = 0; i < 90 && !(ec && ec.balanceEvr != null && ec.spendAt); i++) { await sleep(500); try { h = await get(); ec = h.evrCaps; } catch {} }
ok('node-main boots with ops.enabled and the new EvrCaps wiring (process alive)', exited === null && h && ec, exited === null ? '' : logs.slice(-300));
ok('/health.evrCaps: balance read via the failover client', ec && ec.balanceEvr === 278.5);
ok('/health.evrCaps: rpc stats present (testnet id -> only the configured endpoint, no mainnet fallbacks)', ec && ec.rpc && ec.rpc.endpoints.length === 1 && ec.rpc.endpoints[0].name.startsWith('127.0.0.1'), JSON.stringify(ec && ec.rpc));
ok('account_tx hit "units quota" once -> backoff, retried, scan completed on a non-coordinator-id node (scan on every node)', atxCalls >= 2 && ec && ec.spendComplete === true && ec.spend24h === 0 && ec.error === null && ec.rpc.endpoints[0].limited === 1, 'account_tx calls ' + atxCalls + ' ' + JSON.stringify(ec && [ec.spend24h, ec.error]));
ok('stage string is the new version', h && h.parity && h.parity.stage === 't2400c5f2b4cwqehr' || /cwqehr/.test(JSON.stringify(h || {}).slice(0, 20000)), h && h.parity && h.parity.stage);
ok('t2642: /health.leaseWatch present (read-only lease watch wired)', h && h.leaseWatch && Array.isArray(h.leaseWatch.alerts), JSON.stringify(h && h.leaseWatch));
ok('t2656: parity stage string is cwqehrzh', h && h.api && h.api.parity && h.api.parity.stage === 't2400c5f2b4cwqehrzh', h && h.api && h.api.parity && h.api.parity.stage);
if (process.env.DBG) console.log(JSON.stringify(h).slice(0, 600), "\nLOGS", logs.slice(-1500));
child.kill(); rpc.close();
writeFileSync(new URL('./results-t2642-boot-lw.json', import.meta.url), JSON.stringify({ fails, results }, null, 1)); console.log(fails ? fails + ' FAIL' : 'ALL OK ' + results.length); process.exit(fails ? 1 : 0);
