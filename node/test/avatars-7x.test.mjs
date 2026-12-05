// t2300c E2E: 7 node processes (real WsNet TLS mesh + real CommsApi over HTTPS). Upload on one node -> visible on all; migrated DO
// avatar on all; limit enforced cluster-wide; no token -> 401; a wiped node recovers every avatar; remove propagates.
import { fork } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { png, jpeg, webp } from './avatar-images.mjs';
import { reservePorts } from './free-ports.mjs';
let n = 0, fail = 0; const results = [];
const ok = (name, cond, info = '') => { n++; if (!cond) fail++; results.push({ name, ok: !!cond, info }); console.log((cond ? 'OK   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, step = 100) => { const t = Date.now() + ms; while (Date.now() < t) { const v = await f(); if (v) return v; await sleep(step); } return await f(); };
const N = 7, CAP = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', P1 = 'rHb9CJAWyB4rj91VRWn96DbukG4bwdtyTh', P2 = 'rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY', SH = '0612db1738383377fda2924c84e345a2';
const SEED256 = readFileSync(new URL('../src/avatars-seed/' + SH + '-256.webp', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'av7-')), base = await reservePorts(7);
const st = new Map(), pubs = new Map(), kids = [], waiters = new Map(); let rid = 0, roster = null;
const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: false });
function req(i, method, path, { body = null, token = null } = {}) { return new Promise((res) => { const h = { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/octet-stream', 'content-length': body.length } : {}) };
  const r = https.request({ host: '127.0.0.1', port: base + i, path, method, headers: h, agent, timeout: 30000 }, s => { const c = []; s.on('data', d => c.push(d)); s.on('end', () => { const b = Buffer.concat(c); let j = null; try { j = JSON.parse(b.toString('utf8')); } catch {} res({ code: s.statusCode, headers: s.headers, raw: b, j }); }); });
  r.on('error', e => res({ code: 0, err: e.message })); r.on('timeout', () => r.destroy(new Error('timeout'))); if (body) r.write(body); r.end(); }); }
function spawn(i) { const cf = join(dir, `n${i}.json`);
  writeFileSync(cf, JSON.stringify({ id: i, port: base + i, keyDir: join(dir, 'keys' + i), ravens: [CAP, P1, P2], tickMs: 1000 }));
  const k = fork(new URL('../scripts/run-avatars.mjs', import.meta.url).pathname, [cf], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  k.on('message', m => { if (m.t === 'pub') pubs.set(m.id, m.pub); if (m.t === 'st') st.set(m.id, m); if (m.t === 'token') { const w = waiters.get(m.rid); if (w) { waiters.delete(m.rid); w(m.token); } } });
  return k; }
const token = (i, address) => new Promise(r => { const id = ++rid; waiters.set(id, r); kids[i].send({ t: 'token', rid: id, address }); });
const sha = b => createHash('sha256').update(b).digest('hex');
try {
  for (let i = 0; i < N; i++) kids.push(spawn(i));
  await until(() => pubs.size === N, 15000);
  roster = [...pubs].map(([id, pub]) => ({ id, pub, port: base + id }));
  kids.forEach(k => k.send({ t: 'go', roster }));
  const meshed = await until(() => [...Array(N).keys()].every(i => st.get(i) && st.get(i).links.length === N - 1), 20000);
  ok('7 node processes, full TLS mesh', meshed, [...Array(N).keys()].map(i => st.get(i) ? st.get(i).links.length : '-').join(','));
  // migrated DO avatar
  const seedAll = await Promise.all([...Array(N).keys()].map(i => req(i, 'GET', '/api/comms/av/' + SH + '-256.webp')));
  ok('migrated DO avatar (rGCGLNV, 0612db17) served by every node, bytes = DO file a37da958', seedAll.every(r => r.code === 200 && r.raw.equals(SEED256) && r.headers['content-type'] === 'image/webp'), seedAll.map(r => r.code).join(','));
  const info = await req(4, 'GET', '/api/comms/info'); ok('/api/comms/info avatar.enabled true, perDay 5, sizes [256,64]', info.j && info.j.avatar.enabled === true && info.j.avatar.perDay === 5 && JSON.stringify(info.j.avatar.sizes) === '[256,64]');
  // unauthenticated / forged
  const img = await png(400, 300, 7);
  let r = await req(2, 'POST', '/api/comms/avatar', { body: img }); ok('upload without a token -> 401 (body not stored)', r.code === 401 && r.j && r.j.code === 401);
  r = await req(2, 'POST', '/api/comms/avatar', { body: img, token: 'eyJhIjoiciJ9.AAAA' }); ok('upload with a forged token -> 401', r.code === 401);
  // upload on node 2 with a token issued by node 5 (any node accepts any roster node's token)
  const t1 = await token(5, P1); r = await req(2, 'POST', '/api/comms/avatar', { body: img, token: t1 });
  const url = r.j && r.j.avatar, h = url && url.slice(-32);
  ok('upload on node 2 (token from node 5) -> 200 {ok, avatar, sizes, left 4}', r.code === 200 && r.j.ok && /^\/api\/comms\/av\/[0-9a-f]{32}$/.test(url) && r.j.left === 4, JSON.stringify(r.j));
  const t0 = Date.now();
  const seen = await until(async () => { const a = await Promise.all([...Array(N).keys()].map(i => req(i, 'GET', url + '-256.webp'))); return a.every(x => x.code === 200) ? a : null; }, 15000, 200);
  ok('upload visible on all 7 nodes, identical bytes, content hash checks', !!seen && new Set(seen.map(x => sha(x.raw))).size === 1 && createHash('sha256').update(seen[0].raw).update((await req(6, 'GET', url + '-64.webp')).raw).digest('hex').slice(0, 32) === h, seen ? `after ${Date.now() - t0} ms` : 'not everywhere');
  const prof = await Promise.all([...Array(N).keys()].map(async i => (await req(i, 'GET', '/api/comms/profile?address=' + P1, { token: await token(i, P2) })).j));
  ok('/api/comms/profile on every node carries the avatar ref', prof.every(p => p && p.profile && p.profile.avatar === url));
  // daily limit across nodes: 4 more changes spread over nodes, then the 6th anywhere -> 429
  const codes = []; let lastUp = null;
  for (let k = 0; k < 4; k++) { await sleep(300); const x = await req((k + 3) % N, 'POST', '/api/comms/avatar', { body: await (k % 2 ? jpeg : webp)(200 + k * 10, 180, 30 + k), token: await token(k % N, P1) }); codes.push(x.code + ':' + (x.j && x.j.left)); if (x.j && x.j.avatar) lastUp = x.j.avatar.slice(-32); }
  await until(() => [...Array(N).keys()].every(i => st.get(i).av.digest === st.get(0).av.digest), 8000, 200);
  r = await req(6, 'POST', '/api/comms/avatar', { body: await png(128, 128, 99), token: await token(6, P1) });
  ok('daily limit enforced cluster-wide: 5 changes on different nodes, the 6th on another node -> 429', codes.join(' ') === '200:3 200:2 200:1 200:0' && r.code === 429 && /5 avatar changes per day/.test(r.j.error), codes.join(' ') + ' then ' + r.code);
  const lastH = lastUp;
  // wipe node 4: kill, delete its data dir (key kept = same node), restart
  kids[4].kill('SIGKILL'); await sleep(500);
  const t2 = await token(1, P2); r = await req(1, 'POST', '/api/comms/avatar', { body: await png(256, 256, 55), token: t2 }); const h2 = r.j && r.j.avatar && r.j.avatar.slice(-32);
  ok('upload while node 4 is down', r.code === 200 && !!h2);
  rmSync(join(dir, 'keys4', 'avatars'), { recursive: true, force: true }); st.delete(4);
  kids[4] = spawn(4); await until(() => pubs.get(4), 5000); kids[4].send({ t: 'go', roster });
  const t3 = Date.now();
  const rec = await until(async () => { const s = st.get(4); if (!s || s.av.missing || s.a[P2] !== h2 || s.a[P1] !== lastH) return null; const a = await req(4, 'GET', '/api/comms/av/' + h2 + '-64.webp'), b = await req(4, 'GET', '/api/comms/av/' + lastH + '-256.webp'), c = await req(4, 'GET', '/api/comms/av/' + SH + '-256.webp'); return a.code === 200 && b.code === 200 && c.code === 200 ? s : null; }, 30000, 250);
  ok('wiped node 4 recovered every assignment and blob over the mesh (incl. the one uploaded while it was down)', !!rec && rec.av.digest === st.get(0).av.digest, rec ? `after ${Date.now() - t3} ms ${JSON.stringify(rec.av)}` : JSON.stringify({ av: st.get(4) && st.get(4).av, a: st.get(4) && st.get(4).a, h2, lastH, g: await Promise.all([h2 + '-64', lastH + '-256', SH + '-256'].map(async x => (await req(4, 'GET', '/api/comms/av/' + x + '.webp')).code)) }));
  r = await req(4, 'POST', '/api/comms/avatar', { body: await png(100, 100, 77), token: await token(4, P1) });
  ok('limit also holds on the recovered node (change log came back)', r.code === 429);
  // remove on node 6 -> 404 everywhere
  r = await req(6, 'POST', '/api/comms/avatar/remove', { token: await token(6, P2) });
  const gone = await until(async () => { const a = await Promise.all([...Array(N).keys()].map(i => req(i, 'GET', '/api/comms/av/' + h2 + '-256.webp'))); return a.every(x => x.code === 404) ? a : null; }, 10000, 200);
  ok('remove on node 6 -> 404 on every node', r.code === 200 && !!gone);
  const sameDig = await until(() => [...Array(N).keys()].every(i => st.get(i) && st.get(i).av.digest === st.get(0).av.digest), 8000, 200);
  ok('all 7 nodes end with the same avatar digest', !!sameDig, [...Array(N).keys()].map(i => st.get(i) && st.get(i).av.digest.slice(0, 8)).join(','));
} catch (e) { ok('no exception', false, e.stack); }
finally { kids.forEach(k => { try { k.kill('SIGKILL'); } catch {} }); }
writeFileSync(new URL('./results-avatars-7x.json', import.meta.url), JSON.stringify({ fail, results }, null, 1));
console.log(`\navatars-7x: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
