// t2856 zz: staff analytics survive a restart / update (analytics.json in <plDir>/analytics is LOADED before the first save), ledger economy not
// double counted after reload (ledgerPart persisted), online = mesh-wide presence, sign-in/sign-out events from the mesh-replicated AuthSessions. Offline.
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createClusterAnalytics, clusterProbe, AUTH_EVENT_MAX_AGE_MS } from '../src/analytics/cluster-analytics.mjs';
let fails = 0, n = 0; const ok = (m, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); };
const A = 'rH4CeUxd8GGsMHb7J2YHKtzUMvuiohE2UY', B = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
const H1 = 'A'.repeat(64), H2 = 'B'.repeat(64);
const T0 = 1797200000000; let clock = T0; const now = () => clock;
const dir = mkdtempSync(join(tmpdir(), 't2856-'));
const recs = [{ kind: 'ticket', address: A, drops: '10000000', hash: H1, at: T0 + 1000, sid: 130 }, { kind: 'payout', address: A, drops: '30000000', hash: H2, at: T0 + 2000, sid: 130 }];
const room = { peers: new Map([[A, { role: 'hunter' }]]) };
const q = (an, s, extra = {}) => an.analytics.query(s, { section: s, period: '24h', limit: 200, ...extra }, {});
const day = an => { const e = an.analytics._state().econ; const k = Object.keys(e).sort().pop(); return e[k]; };
// ---- first process
const an1 = createClusterAnalytics({ dir, now, room: () => room, summary: () => ({ phase: 'lobby', sid: 130, seats: 0, cap: 16, bankXah: 0 }) });
const st1 = await an1.start();
ok('P0 first start on an empty dir: load state fresh, node-start event', st1 === 'fresh' && q(an1, 'events').events.some(e => e.kind === 'node-start'), st1);
clock = T0 + 15000; an1.analytics.sample(); clock = T0 + 30000; an1.analytics.sample();
an1.ledger(recs, 20); an1.flush();
const d1 = { ...day(an1) };
ok('P1 ledger economy counted once (1 ticket 10 XAH, 1 payout 30 XAH)', d1.ticketsAdmitted === 1 && d1.admittedDrops === 10e6 && d1.payoutsOk === 1 && d1.payoutDrops === 30e6, JSON.stringify(d1));
an1.analytics.event('round-end', { session: 'S130', msg: 'timeout' });
await an1.analytics.stop();
ok('P2 analytics.json written under the data dir (outside the code dir)', existsSync(join(dir, 'analytics.json')));
const saved = JSON.parse(readFileSync(join(dir, 'analytics.json'), 'utf8'));
ok('P2b ledgerPart is in the saved file', saved.ledgerPart && Object.keys(saved.ledgerPart).length === 1);
// ---- restart (update / install): new process, same data dir
clock = T0 + 3600_000;
const an2 = createClusterAnalytics({ dir, now, room: () => room, presence: () => 2, summary: () => ({ phase: 'lobby', sid: 130, seats: 0, cap: 16, bankXah: 0 }) });
const st2 = await an2.start();
ok('R1 restart: history loaded (loadState loaded)', st2 === 'loaded' && an2.info().load === 'loaded', st2);
const ov = q(an2, 'overview');
ok('R2 collectingSince = first process start, not the restart time', ov.collectingSince === T0 && ov.processStartedAt === T0 + 3600_000, ov.collectingSince + ' ' + ov.processStartedAt);
ok('R3 samples of the previous process kept', an2.analytics.stats().raw >= 2, String(an2.analytics.stats().raw));
const ev = q(an2, 'events').events;
ok('R4 events of the previous process kept + restart events (analytics-store, node-start)', ev.some(e => e.kind === 'round-end' && e.session === 'S130') && ev.some(e => e.kind === 'analytics-store') && ev.some(e => e.kind === 'node-start'), ev.map(e => e.kind).join(','));
an2.ledger(recs, 20); an2.flush(); const d2 = day(an2);
ok('R5 ledger sync after reload does not double count the day', d2.ticketsAdmitted === 1 && d2.admittedDrops === 10e6 && d2.payoutsOk === 1 && d2.payoutDrops === 30e6, JSON.stringify(d2));
ok('R6 ledger events not duplicated after reload', q(an2, 'events', { period: '7d' }).events.filter(e => e.kind === 'payout').length === 1);
// ---- online = mesh presence
clock += 15000; an2.analytics.sample();
ok('O1 overview online = mesh presence (2) not this node room peers (1)', q(an2, 'overview').current.online === 2, String(q(an2, 'overview').current.online));
ok('O2 no presence fn -> old room peer count', clusterProbe(null, () => room)().online === 1 && clusterProbe(null, () => room, () => 3)().online === 3 && clusterProbe(null, () => room, () => { throw new Error('x'); })().online === 1);
// ---- sign-in events from AuthSessions (mesh-replicated)
const fl = new Set(), recsM = new Map(); const sessions = { recs: recsM, on: f => { fl.add(f); return () => fl.delete(f); } }; const fire = (...a) => { for (const f of fl) f(...a); };
const an3 = createClusterAnalytics({ dir: mkdtempSync(join(tmpdir(), 't2856b-')), now, sessions });
await an3.start();
recsM.set(B, { a: B, sid: 's1', aat: Math.floor(clock / 1000) - 5, ended: false }); fire(B, 's1', null); fire(B, 's1', null);
recsM.set(A, { a: A, sid: 's9', aat: Math.floor((clock - AUTH_EVENT_MAX_AGE_MS - 60_000) / 1000), ended: false }); fire(A, 's9', null);
recsM.set(B, { a: B, sid: 's1', aat: Math.floor(clock / 1000) - 5, ended: true }); fire(B, null, 's1');
const e3 = q(an3, 'events').events;
ok('S1 fresh sign-in -> one signin event (dedup)', e3.filter(e => e.kind === 'signin' && e.address === B).length === 1);
ok('S2 old sign-in arriving in a peer dump -> not logged', !e3.some(e => e.kind === 'signin' && e.address === A));
ok('S3 sign-out -> signout event', e3.some(e => e.kind === 'signout' && e.address === B));
ok('S4 no sid / token in the event', e3.every(e => !JSON.stringify(e).includes('s1"')));
// ---- corrupt file: honest warn, new collection
const dc = mkdtempSync(join(tmpdir(), 't2856c-')); (await import('node:fs')).writeFileSync(join(dc, 'analytics.json'), '{bad');
const an4 = createClusterAnalytics({ dir: dc, now }); const st4 = await an4.start();
ok('C1 corrupt file -> loadState corrupt, warn node-start event, new collection', st4 === 'corrupt' && q(an4, 'events').events.some(e => e.kind === 'node-start' && e.level === 'warn'), st4);
for (const a of [an2, an3, an4]) await a.analytics.stop();
console.log(fails ? 'FAILED ' + fails : 'ALL OK ' + n); process.exit(fails ? 1 : 0);
