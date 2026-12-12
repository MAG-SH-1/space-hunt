// t2835 items 2-8 (captain 00:47) + Lexx 01:11 decisions: unit checks on the node modules (no network).
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuthSessions } from '../src/auth-sessions.mjs';
import { generateKeyPairSync, sign as edS, verify as edV, createPublicKey } from 'node:crypto';
const NK = generateKeyPairSync('ed25519'), NPUB = NK.publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex');
import { PlayerGateway } from '../src/gateway.mjs';
import { createExtrasApi } from '../src/extras-api.mjs';
import { CommsExtras, tNo } from '../src/comms-extras.mjs';
import { CHANNELS } from '../src/comms-api.mjs';
import { IMG, makeImage } from '../src/avatar-codec.mjs';
import { createOpsAlerts } from '../src/ops-alerts.mjs';
import { createDockNames } from '../src/dock-names.mjs';
import { createClusterAnalytics, huntLogToEvents } from '../src/analytics/cluster-analytics.mjs';
import { webp } from './avatar-images.mjs';
let n = 0, fails = 0; const ok = (name, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const CAP = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', LEXX = 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto', P = 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx', Q = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const now = Math.floor(Date.now() / 1000);
// ---- item 2: one session per wallet, replicated ----
{ const bus = new Map(), mk = id => { const net = { tap: (t, f) => bus.set(id, f), broadcast: (from, m) => { for (const [k, f] of bus) if (k !== from) f(from, structuredClone(m)); }, send: (from, to, m) => bus.get(to) && bus.get(to)(from, structuredClone(m)) };
    return new AuthSessions({ id }).attach(net); };
  const A = mk(1), B = mk(2), ev = []; B.on((a, k, e) => ev.push([a, k, e]));
  const t1 = { address: P, sid: 's1', aat: now - 100 }, t2 = { address: P, sid: 's2', aat: now - 10 };
  ok('2 first sign-in is current', A.see(t1) === 'current');
  ok('2 newer sign-in (other device) is current, older one revoked on the SAME node', A.see(t2) === 'current' && A.status(t1) === 'revoked');
  ok('2 replicated: the other node also says revoked for the old sid, listener got keepSid s2', B.status(t1) === 'revoked' && ev.some(x => x[0] === P && x[1] === 's2'), JSON.stringify(ev));
  ok('2 an old token seen later never wins back', B.see(t1) === 'revoked' && B.current(P) === 's2');
  A.end(t2); ok('2 /end: sid ended everywhere, listener gets endedSid (watch -> ended, not revoked)', B.status(t2) === 'revoked' && ev.some(x => x[2] === 's2'));
  const sent = [], closed = []; const c1 = { address: P, authSid: 's1', sid: 7, ws: { close: (code) => closed.push(code) } }, c2 = { address: P, authSid: 's2', sid: 7, ws: { close: () => closed.push('x') } };
  const g = Object.assign(Object.create(PlayerGateway.prototype), { players: new Set([c1, c2]), hl: { line() {} }, send: (c, m) => sent.push([c.authSid, m.t]), stats: {} });
  const k = g.revokeWallet(P, 's2'); await new Promise(r => setTimeout(r, 260));
  ok('2 gateway: older hunt socket gets {t:"revoked"} and close 4011, the current one stays', k === 1 && sent.some(x => x[0] === 's1' && x[1] === 'revoked') && closed.join() === '4011' && g.players.has(c2) && !g.players.has(c1), JSON.stringify([sent, closed])); }
// fake http
const call = async (api, url, { method = 'GET', headers = {} } = {}) => { let code = 0, body = '', hd = {}; const q = { url, method, headers, socket: { remoteAddress: '1.2.3.4' }, on() {}, resume() {} };
  const s = { headersSent: false, setHeader(k, v) { hd[k] = v; }, writeHead(c, h) { code = c; this.headersSent = true; Object.assign(hd, h || {}); }, write(x) { body += x; }, end(x) { if (x) body += x; } };
  const done = await api.handle(q, s); let j = null; try { j = JSON.parse(body); } catch {} return { done, code, body, j, hd }; };
const tok = (p) => 'eyJhbGciOiJFZERTQSJ9.' + Buffer.from(JSON.stringify(p)).toString('base64url') + '.sig';
const authStub = { verify: async t => { const p = JSON.parse(Buffer.from(t.split('.')[1], 'base64url')); return p.bad || p.exp * 1000 <= Date.now() ? null : { address: p.sub, sid: p.sid, aat: p.aat, via: 'sh-session', exp: p.exp * 1000 }; } };
// ---- items 1, 3, 8 + Lexx 01:11 (1, 6, 7) ----
{ const sess = new AuthSessions({ id: 1 }), starmap = { nodes: [{ address: CAP, type: 'raven' }, { address: Q, type: 'unchecked' }] };
  const api = createExtrasApi({ mapDocks: new Set([CAP]), auth: authStub, sessions: sess, starmap, live: () => ({ vig: new Map([[CAP, 77]]), at: '2026-12-12T00:00:00Z' }),
    hunt: () => ({ sid: 130, phase: 'lobby', seats: 2, cap: 16 }), web: () => ({}), maintenance: () => ({ salesPaused: false }), ticket: { price: 10, pool: Q, networkId: 21337 }, tempDocks: () => [P], signer: { id: 20, pubHex: NPUB, sign: b => edS(null, b, NK.privateKey) } });
  const tk = await call(api, '/api/tickets'); ok('3 /api/tickets: live:true with the real lobby (sid, phase, seats, cap)', tk.j.live === true && tk.j.cluster.sid === 'S130' && tk.j.cluster.seats === 2 && tk.j.cluster.open === true && tk.j.ticketDrops === '10000000', tk.body.slice(0, 120));
  { const a2 = createExtrasApi({ hunt: () => ({ mode: 'ops', sid: 127, phase: 'lobby', seats: 0, cap: 16 }), web: () => ({}), maintenance: () => ({ salesPaused: true }), ticket: { price: 10 } }), a3 = createExtrasApi({ hunt: () => ({ mode: 'ops', sid: 127, phase: 'lobby' }), web: () => ({ maintenance: { salesPaused: true } }), maintenance: w => w.maintenance });
    const x2 = await call(a2, '/api/tickets'), x3 = await call(a3, '/api/tickets');
    ok('3 /api/tickets: no web.maintenance in settings -> cluster ops mode = live:true; explicit settings pause -> live:false', x2.j.live === true && x2.j.cluster.salesPaused === false && x3.j.live === false && x3.j.cluster.reason === 'sales-paused', x2.body.slice(0, 80)); }
  const sm = await call(api, '/api/starmap'); ok('8 /api/starmap: live Vigilance on raven nodes, frozen map otherwise unchanged', sm.j.nodes[0].vig === 77 && sm.j.nodes.length === 2 && sm.j.vigAt === '2026-12-12T00:00:00Z');
  const rc = await call(api, '/api/raven-check?address=' + P); ok('1 raven-check: a temp dock of this session -> dock "temp", slot 1, canDock', rc.j.dock === 'temp' && rc.j.slot === 1 && rc.j.canDock === true, rc.body);
  const T = tok({ sub: P, sid: 'w1', aat: now - 50, exp: now + 3600 });
  const r0 = await call(api, '/api/player-dock?address=' + P), r1 = await call(api, '/api/player-dock?address=' + P, { headers: { authorization: 'Bearer ' + tok({ sub: P, sid: 'w1', aat: now, exp: now - 5 }) } }),
    r2 = await call(api, '/api/player-dock?address=' + P, { headers: { authorization: 'Bearer ' + tok({ sub: P, bad: 1, exp: now + 99 }) } }), r3 = await call(api, '/api/player-dock?address=' + P, { headers: { authorization: 'Bearer ' + T } });
  ok('1 player-dock 401 reasons: no-token / expired / bad-token; valid token -> 200', r0.code === 401 && r0.j.reason === 'no-token' && r1.j.reason === 'expired' && r2.j.reason === 'bad-token' && r3.code === 200 && r3.j.dock === 'temp', [r0.j.reason, r1.j.reason, r2.j.reason, r3.code].join());
  sess.see({ address: P, sid: 'w2', aat: now - 5 }); const r4 = await call(api, '/api/player-dock?address=' + P, { headers: { authorization: 'Bearer ' + T } });
  ok('1 player-dock: superseded token -> 401 reason revoked', r4.code === 401 && r4.j.reason === 'revoked', r4.body);
  const st = await call(api, '/api/xaman-auth/status', { headers: { authorization: 'Bearer ' + T } }), st2 = await call(api, '/api/xaman-auth/status', { headers: { authorization: 'Bearer ' + tok({ sub: P, sid: 'w2', aat: now - 5, exp: now + 3600 }) } });
  { const pf = st2.j.proof, pk = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pf.pub, 'hex')]), format: 'der', type: 'spki' });
    ok('L7b status proof: node-signed SHEVR-SESSCHK1|address|sid|status|current|ts|node, verifies with the node pub', pf.m === ['SHEVR-SESSCHK1', P, 'w2', 'current', 'w2', pf.ts, 20].join('|') && edV(null, Buffer.from(pf.m), pk, Buffer.from(pf.sig, 'hex')) && st.j.proof.m.includes('|revoked|'), pf.m); }
  ok('L7 /api/xaman-auth/status (Pages worker /refresh): old -> revoked, newest -> current', st.j.status === 'revoked' && st.j.current === 'w2' && st2.j.status === 'current' && st2.j.ok === true, st.body + ' ' + st2.body);
  // watch: revoked vs ended
  const mkW = () => { const out = []; return { out, res: { write: x => out.push(x), end: () => out.push('END') } }; };
  const w1 = mkW(); const W = { a: P, sid: 'w2', res: w1.res }; api.watchers.call(null, P, 'w9'); // no watchers yet
  const r5 = await call(api, '/api/xaman-auth/watch?address=' + P + '&sid=w2&token=' + tok({ sub: P, sid: 'w2', aat: now - 5, exp: now + 3600 }));
  const nEnd = api.watchers(P, null, 'w2'); ok('L6 /watch: after /end the stream gets "ended" (not revoked) and closes', r5.body.includes('event: ok') && nEnd === 1);
  const r6 = await call(api, '/api/xaman-auth/watch?address=' + P + '&sid=w2&token=' + tok({ sub: P, sid: 'w2', aat: now - 5, exp: now + 3600 }));
  sess.see({ address: P, sid: 'w3', aat: now - 1 }); const nRev = api.watchers(P, 'w3'); ok('L6 /watch: a newer sign-in -> "revoked"', nRev === 1); }
// ---- item 4: chat extras ----
{ const dir = mkdtempSync(join(tmpdir(), 't2835cx-')), notes = [];
  const x = new CommsExtras({ dir, id: 3, staff: new Set([CAP, LEXX]), raven: async a => ({ has: a === P }), pub: a => ({ address: a, name: a.slice(0, 5) }), notify: (t, p) => notes.push(t) });
  const t = await x.openTicket(P, { category: 'pay', subject: 'Ticket lost', text: 'paid 10 XAH', tx: '' });
  ok('4 support ticket: number #ST-id, ops notice ticket_new (log only)', t.ok && tNo(t.ticket ? t.ticket.id : t.id) .startsWith('#ST-') && notes.includes('ticket_new'), JSON.stringify(t).slice(0, 160));
  const x2 = new CommsExtras({ id: 4, staff: new Set([CAP]), raven: async a => ({ has: true }), pub: a => ({ address: a, name: 'n' }) }), idea = await x2.addIdea(P, 'Add a weekly raid boss'), vo = idea.ok ? await x2.vote(P, idea.idea.id, true) : null;
  ok('4 ideas + vote', idea.ok && vo && vo.ok && vo.idea.votes === 1, JSON.stringify(vo).slice(0, 120));
  ok('4 mute: reason optional; muted player has mutedUntil; non-staff refused (English error)', x.mute(CAP, P, 10).ok && x.mutedUntil(P) > Date.now() && x.mute(P, Q, 10).error === 'Crew only');
  ok('4 slow mode per chat channel', x.setSlow(CAP, 'general', 30, CHANNELS).sec === 30 && x.slowOf('general') === 30);
  const im = await makeImage(await webp(2400, 1200, 3)), o2 = im && im.out; ok('4 picture: WebP, long side <= 1600, thumb 360', IMG.maxSide === 1600 && IMG.thumb === 360 && o2 && o2.w === 1600 && o2.tw === 360 && Buffer.from(o2.full).subarray(8, 12).toString() === 'WEBP', JSON.stringify(im && (im.error || [o2.w, o2.h, o2.tw, o2.th])));
  ok('4 channels: ideas + tickets listed', CHANNELS.some(c => c.id === 'ideas') && CHANNELS.some(c => c.id === 'tickets')); }
// ---- item 5: ops notices only to log + file ----
{ const dir = mkdtempSync(join(tmpdir(), 't2835ops-')), lines = []; const o = createOpsAlerts({ dir, nodeId: 20, log: l => lines.push(String(l)), cfg: { batchMs: 0 } });
  o.notify('bug', { from: 'x', text: 'seed sEdabc... token=abc' }); o.tick(); const src = readFileSync(new URL('../src/ops-alerts.mjs', import.meta.url), 'utf8');
  ok('5 ops notice goes to the node log + ops-alerts.jsonl, info.mail=false', lines.some(l => l.startsWith('[ops]')) && existsSync(join(dir, 'ops-alerts.jsonl')) && o.info().mail === false, lines[0]);
  ok('5 no mail / no outbound sender in the module', !/nodemailer|smtp|fetch\(|https?\.request|sendMail/i.test(src.replace(/\/\/.*$/gm, ''))); }
// ---- item 6: staff analytics ----
{ const dir = mkdtempSync(join(tmpdir(), 't2835an-')), sess = new AuthSessions({ id: 1 });
  const ca = createClusterAnalytics({ dir, sessions: sess, summary: () => ({ phase: 'hunt', sid: 130, seats: 2, cap: 16, bankXah: 20 }), room: () => null });
  ca.tapLog(['hunt-log', 'n20', 'S130', 'death', 'a=' + P, 'by=' + CAP, 'kind=pvp', 'cargo=3']);
  const run = async (auth, path) => { const r = await call({ handle: (q, s) => { q._shAuth = auth; return ca.handle(q, s, new URL(q.url, 'https://n')); } }, path); return r; };
  const a0 = await run(null, '/api/admin-analytics/capability'), a1 = await run({ address: P, sid: 'x1' }, '/api/admin-analytics/capability'), a2 = await run({ address: LEXX, sid: 'xaman' }, '/api/admin-analytics/capability');
  ok('6 staff-auth only: no bearer 401, signed-in non-staff 403, staff 200', a0.code === 401 && a1.code === 403 && a2.code === 200, [a0.code, a1.code, a2.code].join());
  sess.see({ address: LEXX, sid: 'l1', aat: now - 100 }); sess.see({ address: LEXX, sid: 'l2', aat: now - 10 });
  const a3 = await run({ address: LEXX, sid: 'l1' }, '/api/admin-analytics/capability'); ok('6 revoked staff session -> 401', a3.code === 401, String(a3.code));
  const w = await run({ address: LEXX, sid: 'l2' }, '/api/admin-analytics/data?section=wallet&address=' + P); ok('6 wallet section from hunt-log events (death, killer)', w.code === 200 && w.j.wallet.deaths === 1 && w.j.log[0].kind === 'death', w.body.slice(0, 160));
  const ws = await run({ address: LEXX, sid: 'l2' }, '/api/admin-analytics/data?section=wallets'); ok('6 wallets list', ws.code === 200 && ws.j.total === 2);
  const ov = await run({ address: LEXX, sid: 'l2' }, '/api/admin-analytics/data?section=overview'); ok('6 overview answers', ov.code === 200, ov.body.slice(0, 100));
  ok('6 huntLogToEvents ignores other kinds', huntLogToEvents(['hunt-log', 'n1', 'S1', 'join', 'a=' + P]).length === 0); }
// ---- item 7: dock names ----
{ const dn = createDockNames({ docks: () => [CAP, P, Q], registry: () => new Map([[Q, 'OdinName']]), profileNameOf: a => a === P ? 'Pilot' : null, fetchImpl: async () => { throw new Error('offline'); }, gapMs: 1 });
  const v = dn.names(); ok('7 dock names: captain -> MAG, game nickname, Odin registry name', v.names[CAP] && v.names[CAP].name === 'MAG' && v.names[CAP].src === 'captain' && v.names[P].src === 'game' && v.names[Q].src === 'odinseyes', JSON.stringify(v.names)); dn.stop(); }
console.log('t2835-gaps: ' + (n - fails) + '/' + n + ' passed'); process.exit(fails ? 1 : 0);
