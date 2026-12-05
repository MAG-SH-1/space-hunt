// t1022u+t1027u+t1047u: любой новый вход / endSession выбивает прочие окна (SSE + WS);
// старый sid не пускают; allowlist; drop watch → re-watch; WS-кик без SSE; toNo clears pending
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('./3d/cosmos.js');
const W = C.buildWorld(require('./3d/fixtures/starmap-funding.json'));
const A = W.ravens[3].address;
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const up = (port, env) => { const tmp = mkdtempSync(join(tmpdir(), 'k-')); let out = ''; const x = spawn(process.execPath, ['serve.mjs', String(port)], { cwd: new URL('.', import.meta.url).pathname, env: { ...process.env, OFFLINE: '1', LEDGER_FEED: '0', LIVE_TICKETS: '0', MOCK_TICKETS: '1', MOCK_AUTH: '1', MOCK_AUTH_ACCOUNT: A, BANK_FILE: join(tmp, 'b.json'), AUTH_SESSIONS_FILE: join(tmp, 'a.json'), ...env } }); x.stdout.on('data', d => out += d); x.stderr.on('data', d => out += d); x.log = () => out; return x; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = async (port, path, m = 'GET') => (await fetch(`http://127.0.0.1:${port}${path}`, { method: m })).json();
const signIn = async port => { const s = await J(port, '/api/xaman-auth', 'POST'); await sleep(50); return (await fetch(`http://127.0.0.1:${port}/api/xaman-auth?uuid=${encodeURIComponent(s.uuid)}`, { headers: { 'x-auth-key': String(s.pollKey || '') } })).json(); };   // t1301u H3: starting browser polls with its pollKey
const sse = (port, sid) => { const ev = []; const req = http.get(`http://127.0.0.1:${port}/api/xaman-auth/watch?address=${A}&sid=${sid}`, res => { res.setEncoding('utf8'); res.on('data', d => { for (const m of d.matchAll(/event: (\w+)/g)) ev.push([m[1], Date.now()]); }); res.on('end', () => ev.push(['end', Date.now()])); }); return { ev, close: () => req.destroy() }; };
const P = 8600 + Math.floor(Math.random() * 50);
const s1 = up(P, {}); await sleep(1500);
try {
  const pc = await signIn(P); ok(pc.status === 'signed' && pc.sid, 'ПК: SignIn → sid');
  const pcSse = sse(P, pc.sid); await sleep(2100);
  // ПК в секторе по WS
  const ws = new WebSocket(`ws://127.0.0.1:${P}/ws/hunt`); const wsIn = []; ws.on('message', d => wsIn.push(JSON.parse(d)));
  await new Promise(r => ws.on('open', r)); ws.send(JSON.stringify({ t: 'join', address: A, authAddress: A, sid: pc.sid, seed: null })); await sleep(800);
  ok(pcSse.ev.some(e => e[0] === 'ok') && !pcSse.ev.some(e => e[0] === 'revoked'), 'ПК: канал отзыва открыт');
  await sleep(1500); const t0 = Date.now(); const tab = await signIn(P); ok(tab.sid && tab.sid !== pc.sid, 'планшет: SignIn → новый sid');
  await sleep(400);
  const r = pcSse.ev.find(e => e[0] === 'revoked'); ok(!!r && r[1] - t0 < 1000, `ПК: SSE revoked за ${r ? r[1] - t0 : '—'} мс`);
  ok(wsIn.some(m => m.t === 'authRevoked'), 'ПК: WS authRevoked');
  ok((await J(P, `/api/xaman-auth/session?address=${A}&sid=${pc.sid}`)).ok === false, 'ПК: опрос старого sid → false');
  ok((await J(P, `/api/xaman-auth/session?address=${A}&sid=${tab.sid}`)).ok === true, 'планшет: sid жив');
  const old = sse(P, pc.sid); await sleep(300); ok(old.ev[0] && old.ev[0][0] === 'revoked', 'старый sid: канал сразу revoked');
  const tabSse = sse(P, tab.sid); await sleep(300);
  // старый sid в сектор не пускают
  const ws2 = new WebSocket(`ws://127.0.0.1:${P}/ws/hunt`); const in2 = []; ws2.on('message', d => in2.push(JSON.parse(d)));
  await new Promise(r => ws2.on('open', r)); ws2.send(JSON.stringify({ t: 'join', address: A, authAddress: A, sid: pc.sid })); await sleep(600);
  ok(in2.some(m => m.t === 'authRevoked'), 'join со старым sid → authRevoked');
  // ПК снова SignIn → планшет выбит, сам ПК (новый sid) — нет
  await sleep(2100); const pc2 = await signIn(P); await sleep(400);
  ok(tabSse.ev.some(e => e[0] === 'revoked'), 'ПК вошёл снова → планшет выбит (SSE)');
  const pc2Sse = sse(P, pc2.sid); await sleep(300); ok(!pc2Sse.ev.some(e => e[0] === 'revoked'), 'новое устройство не выбито собой');

  // t1047u (a): watcher drop before 2nd SignIn → kick on re-watch (как visibility/authWatch после фона)
  pc2Sse.close(); await sleep(2100);   // minGapMs между SignIn
  const tab2 = await signIn(P); ok(tab2.status === 'signed' && tab2.sid && tab2.sid !== pc2.sid, 't1047: SignIn при мёртвом watch → новый sid');
  await sleep(200);
  const re = sse(P, pc2.sid); await sleep(400);
  ok(re.ev.some(e => e[0] === 'revoked'), 't1047: re-watch старого sid → сразу revoked');
  re.close();

  // t1047u: endSession шлёт revoke по SSE (как SignIn)
  await sleep(2100);
  const live = await signIn(P); ok(live.status === 'signed' && live.sid, 't1047: live SignIn');
  const liveSse = sse(P, live.sid); await sleep(300);
  await sleep(2100);
  const other = await signIn(P); ok(other.status === 'signed' && other.sid, 't1047: other SignIn'); // выбивает live
  await sleep(400);
  ok(liveSse.ev.some(e => e[0] === 'revoked'), 't1047: prep endSession — live выбит новым SignIn');
  liveSse.close();
  const hold = sse(P, other.sid); await sleep(300);
  const end = await J(P, `/api/xaman-auth/end?address=${encodeURIComponent(A)}&sid=${encodeURIComponent(other.sid)}`, 'POST');
  await sleep(400);
  ok(end && end.ok === true, 't1047: endSession → ok (' + JSON.stringify(end) + ')');
  ok(hold.ev.some(e => e[0] === 'revoked'), 't1047: endSession → SSE revoked у текущего sid');
  hold.close();

  // t1047u: WS-кик без SSE — join со sid, чужой SignIn (onNewSession→WS) + authIv fallback
  await sleep(2100);
  const wOwner = await signIn(P); ok(wOwner.status === 'signed' && wOwner.sid, 't1047: WS owner SignIn');
  const wss = new WebSocket(`ws://127.0.0.1:${P}/ws/hunt`); const win = [];
  wss.on('message', d => { try { win.push(JSON.parse(d)); } catch {} });
  await new Promise(r => wss.on('open', r));
  wss.send(JSON.stringify({ t: 'join', address: A, authAddress: A, sid: wOwner.sid, seed: null }));
  await sleep(1000);
  ok(win.some(m => m.t === 'welcome' || m.t === 'stats' || m.t === 'peer' || m.t === 'phase'), 't1047: WS join ok без SSE (' + win.map(m => m.t).slice(0, 8).join(',') + ')');
  await sleep(2100);
  const tKick = Date.now();
  const attacker = await signIn(P); ok(attacker.status === 'signed', 't1047: attacker SignIn (нет SSE у жертвы)');
  for (let i = 0; i < 20 && !win.some(m => m.t === 'authRevoked'); i++) await sleep(200);
  ok(win.some(m => m.t === 'authRevoked'), `t1047: WS authRevoked без SSE за ${Date.now() - tKick} мс`);
  wss.close();

  for (const x of [pcSse, old, tabSse]) try { x.close(); } catch {}
  try { ws.close(); } catch {} try { ws2.close(); } catch {}
  console.log(s1.log().split('\n').filter(l => /\[auth\]/.test(l)).join('\n'));
} catch (e) { ok(false, 'ERR ' + e.message + '\n' + e.stack); }
s1.kill();

// allowlist
const s2 = up(P + 1, { AUTH_ALLOWLIST: 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' }); await sleep(1500);
try {
  const d = await signIn(P + 1); ok(d.status === 'denied' && /только тестовый/.test(d.reason) && !d.sid, 'allowlist: чужой кошелёк → «Вход закрыт»');
  const ws = new WebSocket(`ws://127.0.0.1:${P + 1}/ws/hunt`); const inn = []; ws.on('message', x => inn.push(JSON.parse(x)));
  await new Promise(r => ws.on('open', r)); ws.send(JSON.stringify({ t: 'join', address: A })); await sleep(600);
  ok(inn.some(m => m.t === 'reject' && m.code === 'auth-closed'), 'allowlist: join без входа → reject'); ws.close();
} catch (e) { ok(false, 'ERR ' + e.message); }
s2.kill();

// t1047u (b): toNo clears takeOverPending (исходник клиента)
{
  const src = readFileSync(new URL('./3d/main.js', import.meta.url), 'utf8');
  const toNo = src.match(/\$\('toNo'\)\.onclick\s*=\s*\(\)\s*=>\s*\{[^}]+\}/);
  ok(!!toNo && /takeOverPending\s*=\s*0/.test(toNo[0]) && /authWatch\s*\(/.test(toNo[0]), 't1047: toNo → takeOverPending=0 + authWatch()');
  ok(/readyState\s*===\s*2/.test(src) && /authWatchStop\(\);\s*setTimeout\(authWatch/.test(src), 't1047: authWatch onerror CLOSED → re-open');
}
// cache-control no-store for auth-critical static
{
  const s3 = up(P + 2, {}); await sleep(1500);
  try {
    const r = await fetch(`http://127.0.0.1:${P + 2}/3d/main.js`);
    const cc = (r.headers.get('cache-control') || '').toLowerCase();
    ok(r.ok && cc.includes('no-store'), 't1047: /3d/main.js Cache-Control: no-store');
    const r2 = await fetch(`http://127.0.0.1:${P + 2}/3d/`);
    const cc2 = (r2.headers.get('cache-control') || '').toLowerCase();
    ok(r2.ok && cc2.includes('no-store'), 't1047: /3d/index.html Cache-Control: no-store');
  } catch (e) { ok(false, 'ERR cache ' + e.message); }
  s3.kill();
}

console.log(fail ? `FAIL ${fail}` : 'auth kick OK'); process.exit(fail ? 1 : 0);
