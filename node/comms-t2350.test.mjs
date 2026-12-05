// t2300d E2E: 7 node processes (real WsNet TLS mesh + real CommsApi). Proves /ws/comms upgrades with the same
// origin policy as node-main, a valid token is accepted, a bad token is rejected, presence lists clients on
// different nodes, and a chat message posted by client A on node 0 arrives on client B's /ws/comms on node 6.
import { fork } from 'node:child_process';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import https from 'node:https';
import WebSocket from 'ws';
import { reservePorts } from './test/free-ports.mjs';
let n = 0, fail = 0; const results = [];
const ok = (name, cond, info = '') => { n++; if (!cond) fail++; results.push({ name, ok: !!cond, info }); console.log((cond ? 'OK   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, step = 80) => { const t = Date.now() + ms; while (Date.now() < t) { const v = await f(); if (v) return v; await sleep(step); } return await f(); };
const N = 7, CAP = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', P1 = 'rHb9CJAWyB4rj91VRWn96DbukG4bwdtyTh', P2 = 'rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY';
const ORIGIN = 'https://spacehunt.space';
const dir = mkdtempSync(join(tmpdir(), 'cm7-')), base = await reservePorts(7);
const st = new Map(), pubs = new Map(), kids = [], waiters = new Map(); let rid = 0, roster = null;
const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: false });
function req(i, method, path, { json = null, token = null } = {}) { return new Promise((res) => {
  const body = json ? Buffer.from(JSON.stringify(json)) : null;
  const h = { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json', 'content-length': body.length } : {}) };
  const r = https.request({ host: '127.0.0.1', port: base + i, path, method, headers: h, agent, timeout: 15000 }, s => { const c = []; s.on('data', d => c.push(d)); s.on('end', () => { const b = Buffer.concat(c); let j = null; try { j = JSON.parse(b.toString('utf8')); } catch {} res({ code: s.statusCode, j }); }); });
  r.on('error', e => res({ code: 0, err: e.message })); r.on('timeout', () => r.destroy(new Error('timeout'))); if (body) r.write(body); r.end(); }); }
function spawn(i) { const cf = join(dir, `n${i}.json`);
  writeFileSync(cf, JSON.stringify({ id: i, port: base + i, keyDir: join(dir, 'keys' + i), ravens: [CAP, P1, P2], tickMs: 1000 }));
  const k = fork(new URL('/workspace/t2350-hunt-fixes/full/scripts/run-comms.mjs', import.meta.url).pathname, [cf], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  k.on('message', m => { if (m.t === 'pub') pubs.set(m.id, m.pub); if (m.t === 'st') st.set(m.id, m); if (m.t === 'token') { const w = waiters.get(m.rid); if (w) { waiters.delete(m.rid); w(m.token); } } });
  return k; }
const token = (i, address) => new Promise(r => { const id = ++rid; waiters.set(id, r); kids[i].send({ t: 'token', rid: id, address }); });

function openComms(port, { origin = ORIGIN, token = undefined } = {}) {
  const got = []; let opened = false, http = null, close = null, err = null;
  const w = new WebSocket(`wss://127.0.0.1:${port}/ws/comms`, { rejectUnauthorized: false, origin });
  w.on('open', () => { opened = true; if (token !== undefined) w.send(JSON.stringify({ t: 'auth', token })); });
  w.on('message', d => { try { got.push(JSON.parse(String(d))); } catch {} });
  w.on('close', (c, r) => { close = { c, r: String(r || '') }; });
  w.on('unexpected-response', (_req, resp) => { http = resp.statusCode; resp.resume(); });
  w.on('error', e => { err = e.message; });
  const state = () => ({ opened, got, http, close, err });
  const wait = (pred, ms) => until(() => { const st = state(); return pred(st) ? st : null; }, ms);
  return { w, got, state, wait };
}

// source guard: the packaged node-main must have a live assignment, not only a comment
const nm = readFileSync(new URL('/workspace/t2350-hunt-fixes/full/scripts/node-main.mjs', import.meta.url), 'utf8');
const live = nm.split('\n').some(l => !l.trim().startsWith('//') && l.includes('net.onCommsUpgrade = (q, sk, hd) => commsApi.upgrade(q, sk, hd)'));
ok('node-main.mjs has a live net.onCommsUpgrade = commsApi.upgrade (not inside a comment)', live && !nm.includes('// t2300c net.onCommsUpgrade') && !nm.includes('// t2312') && nm.includes("stage: 't2312c'"));

try {
  for (let i = 0; i < N; i++) kids.push(spawn(i));
  await until(() => pubs.size === N, 15000);
  roster = [...pubs].map(([id, pub]) => ({ id, pub, port: base + id }));
  kids.forEach(k => k.send({ t: 'go', roster }));
  const meshed = await until(() => [...Array(N).keys()].every(i => st.get(i) && st.get(i).links.length === N - 1), 20000);
  ok('7 node processes, full TLS mesh', meshed, [...Array(N).keys()].map(i => st.get(i) ? st.get(i).links.length : '-').join(','));

  const tGood = await token(0, P1);
  const good = openComms(base + 0, { origin: ORIGIN, token: tGood });
  const hello = await good.wait(s => s.got.some(m => m.t === 'hello' && m.address === P1), 5000);
  ok('/ws/comms opens with Origin https://spacehunt.space and a valid token -> hello', !!hello, hello ? JSON.stringify(hello.got.filter(m => m.t === 'hello' || m.t === 'presence').map(m => m.t)) : JSON.stringify(good.state()));

  const www = openComms(base + 1, { origin: 'https://www.spacehunt.space', token: await token(1, P1) });
  ok('/ws/comms also accepts Origin https://www.spacehunt.space', !!(await www.wait(s => s.got.some(m => m.t === 'hello'), 5000)));
  try { www.w.close(); } catch {}

  const noOr = openComms(base + 1, { origin: undefined, token: await token(1, P2) });
  // ws package may omit Origin if undefined; originAllowed('') is true (non-browser)
  const noOrOk = await noOr.wait(s => s.got.some(m => m.t === 'hello') || s.http || s.close, 5000);
  ok('/ws/comms with no Origin (non-browser) is allowed', noOrOk && noOr.state().got.some(m => m.t === 'hello'), JSON.stringify(noOr.state().close || noOr.state().http || 'hello'));
  try { noOr.w.close(); } catch {}

  const evil = openComms(base + 2, { origin: 'https://evil.example', token: tGood });
  const ev = await evil.wait(s => s.http || s.close || s.err, 4000);
  ok('/ws/comms with Origin https://evil.example is refused (no hello)', ev && !evil.state().got.some(m => m.t === 'hello') && (evil.state().http === 403 || !!evil.state().err || !!evil.state().close), JSON.stringify({ http: evil.state().http, err: evil.state().err, close: evil.state().close }));
  try { evil.w.close(); } catch {}

  const bad = openComms(base + 3, { origin: ORIGIN, token: 'bad.token' });
  const bads = await bad.wait(s => s.close && s.close.c, 6000);
  ok('/ws/comms with a valid Origin but a bad token is rejected (close 4401)', bads && bad.state().close && bad.state().close.c === 4401, JSON.stringify(bad.state().close));

  // two clients on different nodes: presence lists both; chat from A reaches B over /ws/comms
  try { good.w.close(); } catch {}
  await sleep(200);
  const tA = await token(0, P1), tB = await token(6, P2);
  const A = openComms(base + 0, { origin: ORIGIN, token: tA });
  const B = openComms(base + 6, { origin: ORIGIN, token: tB });
  await A.wait(s => s.got.some(m => m.t === 'hello'), 5000);
  await B.wait(s => s.got.some(m => m.t === 'hello'), 5000);
  const BODY = 't2300d-e2e ping from A on node 0';
  const both = await until(() => {
    const addrs = new Set();
    for (const c of [A, B]) for (const m of c.got) if (m.t === 'presence' && Array.isArray(m.players)) m.players.forEach(p => addrs.add(p.address));
    // also accept roster-shaped presence
    for (const c of [A, B]) for (const m of c.got) {
      if (m.t === 'presence' && Array.isArray(m.roster)) m.roster.forEach(p => addrs.add(p.address));
      if (m.t === 'online' && typeof m.n === 'number' && m.n >= 2) addrs.add('__n2');
    }
    return addrs.has(P1) && addrs.has(P2) ? addrs : null;
  }, 8000);
  ok('presence lists both clients connected to different nodes (A on node 0, B on node 6)', !!both && both.has(P1) && both.has(P2), both ? [...both].join(',') : JSON.stringify({ A: A.got.filter(m => m.t === 'presence' || m.t === 'online').slice(-2), B: B.got.filter(m => m.t === 'presence' || m.t === 'online').slice(-2) }));

  const before = B.got.length;
  const sent = await req(0, 'POST', '/api/comms/send', { token: tA, json: { ch: 'general', body: BODY } });
  ok('client A POST /api/comms/send on node 0 -> 200', sent.code === 200 && sent.j && sent.j.ok, JSON.stringify(sent.j || sent));
  const arrived = await B.wait(s => s.got.slice(before).some(m => m.t === 'msg' && m.m && m.m.body === BODY && m.m.from && m.m.from.address === P1), 8000);
  ok('chat message from client A arrives at client B over /ws/comms on a different node', !!arrived, arrived ? 'B received msg body exact match' : JSON.stringify({ send: sent.j, Bnew: B.got.slice(before) }));

  try { A.w.close(); B.w.close(); good.w.close(); } catch {}
} catch (e) { ok('no exception', false, e.stack); }
finally { kids.forEach(k => { try { k.kill('SIGKILL'); } catch {} }); }
writeFileSync(new URL('./results-comms-7x.json', import.meta.url), JSON.stringify({ fail, results }, null, 1));
console.log(`\ncomms-7x: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
