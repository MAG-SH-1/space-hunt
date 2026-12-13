// t2851 zx: untagged incoming bank payments -> staff review queue ("Payments to review"), review-ack persistence + mesh replication + CSRF origins.
// Fixture = real mainnet rshunt account_tx rows (read-only, 13.12): the captain's 9 XAH without a tag (15:55:50 Kyiv), the AMM return, a 1-drop dust payment, a 0.67 XAH untagged, a tagged ticket.
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { classifyPoolUntagged, createFairPlay } from '../src/ledger-feeds.mjs';
import { createClusterAnalytics, SERVICE_WALLETS } from '../src/analytics/cluster-analytics.mjs';
import { createReviewAcks } from '../src/analytics/review-acks.mjs';
import { attachAckSync } from '../src/analytics/ack-sync.mjs';
import { createAnalyticsRoutes } from '../src/analytics/analytics-http.mjs';
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', CAPTAIN = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', AMM = 'rRLPRi86xXjq8QmuvcpUfN6dg3etmCNHT';
const TX9 = '732C005F20185B8377201E26A30339B2B1182B2DBB7C43034A30AF8E1E64EFDC';
const rows = JSON.parse(readFileSync(new URL('./fixture-t2851-pool-incoming.json', import.meta.url)));
let bad = 0, n = 0; const t = (m, c, x) => { n++; if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
const rowOf = h => rows.find(r => r.tx.hash === h || r.tx.hash.startsWith(h));
const mkdir = () => mkdtempSync(join(tmpdir(), 'zx-'));
const KYIV = ms => new Date(ms + 2 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');

// ---- U1 classifier
const c9 = classifyPoolUntagged(rowOf(TX9), POOL);
t('U1 captain tx 732C005F is an untagged record: 9 XAH from rGCGLNV, 15:55:50 Kyiv', c9 && c9.address === CAPTAIN && c9.drops === 9000000n && KYIV(c9.at.getTime()) === '2026-12-13 15:55:50' && c9.kind === 'untagged', c9 && [c9.address, String(c9.drops), KYIV(c9.at.getTime())]);
t('U1b 1-drop dust is not queued', classifyPoolUntagged(rowOf('1ACBD17E'), POOL) === null);
t('U1c a tagged ticket payment is not queued', classifyPoolUntagged(rowOf('A15930C3'), POOL) === null);
t('U1d failed / unvalidated / outgoing / IOU rows are not queued', (() => { const r = JSON.parse(JSON.stringify(rowOf(TX9)));
  const a = { ...r, meta: { ...r.meta, TransactionResult: 'tecPATH_DRY' } }, b = { ...r, validated: false }, c = { ...r, tx: { ...r.tx, Account: POOL, Destination: CAPTAIN } }, d = { ...r, tx: { ...r.tx, Amount: { currency: 'EVR', value: '5', issuer: AMM } } };
  return [a, b, c, d].every(x => classifyPoolUntagged(x, POOL) === null); })());
t('U1e the AMM return is classified (filtered later as a service sender)', classifyPoolUntagged(rowOf('10F0D59A'), POOL).address === AMM);

// ---- U2 the real fair-play scan feeds records() with the untagged rows
const rpc = async (m, p) => m === 'account_info' ? { account_data: { Balance: '1100480000' }, ledger_index: 1 } : { transactions: rows, ledger_index_max: 27827076 };
const fp = createFairPlay({ rpc, pool: POOL }); await fp();
const recs = fp.records(), un = recs.filter(r => r.kind === 'untagged');
t('U2 createFairPlay.records(): untagged = captain 9 XAH + AMM + 0.67 XAH (dust and the tagged ticket absent)', un.length === 3 && un.some(r => r.hash === TX9 && r.drops === '9000000') && !un.some(r => r.drops === '1'), un.map(r => [r.hash.slice(0, 8), r.drops]));
t('U2b the ticket row is still a ticket record (zt behaviour unchanged)', recs.some(r => r.kind === 'ticket'));

// ---- U3 review(): pending list, service filter, horizon
const NOW = Date.parse('2026-12-13T14:10:00Z'), SINCE = '2026-11-30T10:27:00Z';
const NODE_W = 'rNodeWalletTest111111111111111111';   // overwritten below with a valid-shaped address
const nodeAddr = 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto', relayer = 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS', aleph = 'rHAEf1KENtwee28yuUaAfGxduzrjoPSVXy';
const extra = (hash, addr, drops, atMs) => ({ kind: 'untagged', address: addr, hash, drops: String(drops), at: atMs, ledger: 1 });
const H = c => c.repeat(64);
const dir = mkdir();
const mk = (o = {}) => createClusterAnalytics({ dir, now: () => NOW, nodeWallets: () => [nodeAddr], reviewSince: () => SINCE, ...o });
let an = mk(); an.start();
an.ledger([...recs, extra(H('A'), nodeAddr, 5e6, NOW - 1000), extra(H('B'), relayer, 5e6, NOW - 1000), extra(H('C'), aleph, 5e6, NOW - 1000), extra(H('D'), 'rhj2R2Ho18ipMeS8euyuMWVgPjXsgnD52q', 5e6, Date.parse('2026-11-20T00:00:00Z'))], 20);
let rv = an.review();
t('U3 captain tx pending: status held, reason no-tag, tag null, 9 XAH', rv.items.some(x => x.hash === TX9 && x.status === 'held' && x.reason === 'no-tag' && x.tag === null && x.drops === '9000000' && x.from === CAPTAIN && x.reviewed === false), rv.items.map(x => [x.hash.slice(0, 8), x.drops, x.reviewed]));
t('U3b service transfers excluded: AMM, node wallet, relayer, aleph', !rv.items.some(x => [AMM, nodeAddr, relayer, aleph].includes(x.from)) && SERVICE_WALLETS.includes(AMM));
t('U3c older than autonomousSince (20.11) excluded; captain 0.67 XAH (05.12) kept', !rv.items.some(x => x.hash === H('D')) && rv.items.some(x => x.drops === '670000'), rv.items.length);
t('U3d held = 2 (9 + 0.67 XAH), heldDrops 9670000, newest first', rv.held === 2 && rv.heldDrops === '9670000' && rv.items[0].hash === TX9, [rv.held, rv.heldDrops]);
t('U3e review() does not touch the economy (ticket/payout counters unchanged by untagged rows)', (() => { const e = an.analytics.query('economy', { period: '30d' }, {}); return !JSON.stringify(e.totals || {}).includes('9000000'); })());

// ---- U4 ack persists across restart / sync
const acks = an.reviewAcks; acks.set(TX9, true, CAPTAIN);
rv = an.review(); t('U4 ack marks it reviewed and held drops to 1', rv.held === 1 && rv.heldDrops === '670000' && rv.items.find(x => x.hash === TX9).reviewed === true);
an.ledger(recs, 20); rv = an.review(); t('U4b ledger re-sync keeps the ack', rv.items.find(x => x.hash === TX9).reviewed === true);
an = mk(); an.start(); an.ledger(recs, 20);
rv = an.review(); t('U4c restart (new instance, same dir) + sync: still reviewed', rv.items.find(x => x.hash === TX9).reviewed === true && rv.held === 1);
an.reviewAcks.set(TX9, false); rv = an.review(); t('U4d un-tick restores pending', rv.items.find(x => x.hash === TX9).reviewed === false && rv.held === 2);
t('U4e ack file has no secrets/other fields, only hash/at/by', (() => { const j = JSON.parse(readFileSync(join(dir, 'review-acks.json'), 'utf8')); return j.v === 1 && Object.values(j.items).every(x => Object.keys(x).sort().join() === 'at,by,hash'); })());
t('U4f an old-format file (no tomb) loads', (() => { const d = mkdir(), f = join(d, 'review-acks.json'); writeFileSync(f, JSON.stringify({ v: 1, items: { [TX9]: { hash: TX9, at: 5, by: 'x' } } })); const a = createReviewAcks({ file: f }); return a.ok() && a.has(TX9); })());

// ---- U5 HTTP: review-ack with the site origins, GET economy carries review
const live = mk({ sessions: null }); live.ledger(recs, 20);
const call = async (method, path, { origin, site, body, host = 'node1.example:443' } = {}) => {
  const req = Readable.from(body ? [JSON.stringify(body)] : []); req.method = method; req.headers = { host, 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(site ? { 'sec-fetch-site': site } : {}) }; req._shAuth = { address: CAPTAIN, sid: 'xaman' };
  let status = 0, out = ''; const res = { writeHead: (s) => { status = s; }, end: d => { out = d; }, setHeader() {} };
  await live.routes.handle(req, res, new URL('https://node1.example' + path)); return { status, json: out ? JSON.parse(out) : null };
};
let r = await call('POST', '/api/admin-analytics/review-ack', { origin: 'https://spacehunt.space', site: 'cross-site', body: { hash: TX9, reviewed: true } });
t('U5 POST review-ack from https://spacehunt.space (cross-site) = 200 reviewed', r.status === 200 && r.json.reviewed === true, r);
r = await call('POST', '/api/admin-analytics/review-ack', { origin: 'https://www.spacehunt.space', site: 'cross-site', body: { hash: TX9, reviewed: false } });
t('U5b POST from https://www.spacehunt.space = 200', r.status === 200 && r.json.reviewed === false, r);
for (const [o, s] of [['https://evil.example', 'cross-site'], ['https://spacehunt.space.evil.example', 'cross-site'], ['http://spacehunt.space', 'cross-site'], ['https://spacehunt-space.pages.dev', 'cross-site']]) { r = await call('POST', '/api/admin-analytics/review-ack', { origin: o, site: s, body: { hash: TX9, reviewed: true } }); t('U5c other origin ' + o + ' = 403 csrf', r.status === 403 && r.json.error === 'csrf', r.status); }
r = await call('POST', '/api/admin-analytics/review-ack', { body: { hash: TX9, reviewed: true } }); t('U5d no Origin header (server-side client) still accepted as before', r.status === 200);
r = await call('POST', '/api/admin-analytics/review-ack', { origin: 'https://node1.example', host: 'node1.example', site: 'same-origin', body: { hash: TX9, reviewed: true } }); t('U5e same-origin still accepted', r.status === 200);
r = await call('POST', '/api/admin-analytics/review-ack', { origin: 'https://spacehunt.space', site: 'cross-site', body: { hash: 'xyz', reviewed: true } }); t('U5f bad hash = 400', r.status === 400);
r = await call('GET', '/api/admin-analytics/data?section=economy&period=30d', { origin: 'https://spacehunt.space', site: 'cross-site' });
t('U5g GET section=economy carries review {held, heldDrops, items[captain tx pending/reviewed flag]}', r.status === 200 && r.json.review && r.json.review.items.some(x => x.hash === TX9) && typeof r.json.review.held === 'number', r.json && r.json.review && [r.json.review.held, r.json.review.heldDrops]);
r = await call('GET', '/api/admin-analytics/capability', {}); t('U5h capability reviewAck true', r.status === 200 && r.json.reviewAck === true);

// ---- U6 mesh replication (in-process net with the same tap/broadcast API as WsNet)
class MiniNet { constructor() { this.nodes = new Map(); this.q = []; }
  join(id) { const taps = new Map(); this.nodes.set(id, taps); const me = this; return { tap: (ty, f) => taps.set(ty, f), broadcast: (from, m) => { for (const [i, tp] of me.nodes) if (i !== from && tp.has(m.t)) me.q.push(() => tp.get(m.t)(from, JSON.parse(JSON.stringify(m)))); }, send: () => {} }; }
  async flush() { while (this.q.length) this.q.shift()(); await new Promise(r => setImmediate(r)); } }
const mnet = new MiniNet(); let clk = 1_000_000;
const nodes = [1, 2, 3].map(id => { const d = mkdir(), a = createReviewAcks({ file: join(d, 'review-acks.json'), now: () => ++clk * 1000 }), net = mnet.join(id); return { id, d, a, sync: attachAckSync({ net, myId: id, acks: a, everyMs: 3600e3, bootMs: 3600e3, now: () => clk }) }; });
nodes[0].a.set(TX9, true, CAPTAIN); await mnet.flush();
t('U6 tick on node 1 replicates to nodes 2 and 3', nodes.every(x => x.a.has(TX9)), nodes.map(x => x.a.has(TX9)));
nodes[2].a.set(TX9, false); await mnet.flush();
t('U6b un-tick on node 3 replicates (tombstone, newest wins)', nodes.every(x => !x.a.has(TX9)));
nodes[1].a.merge([{ hash: TX9, at: 1, on: true }]);
t('U6c an OLDER entry never overrides a newer un-tick', !nodes[1].a.has(TX9));
const lateD = mkdir(), late = createReviewAcks({ file: join(lateD, 'review-acks.json'), now: () => ++clk * 1000 }), lateNet = mnet.join(4); attachAckSync({ net: lateNet, myId: 4, acks: late, everyMs: 3600e3, bootMs: 3600e3 });
nodes[0].a.set(H('E'), true, 'rS'); await mnet.flush(); nodes[0].sync.tick(); await mnet.flush();
t('U6d a node that joined later gets the full list on the periodic sync', late.has(H('E')));
t('U6e replicated ticks are persisted on the receiving node', JSON.parse(readFileSync(join(nodes[1].d, 'review-acks.json'), 'utf8')).items[H('E')] !== undefined);
t('U6f garbage entries are dropped (bad hash, future time, wrong type)', nodes[1].a.merge([{ hash: 'zz', at: 5, on: true }, { hash: H('F'), at: Date.now() + 9e9, on: true }, { hash: H('F'), at: 'x', on: true }, null, 7, { hash: H('F'), at: 5 }]) === 0 && !nodes[1].a.has(H('F')));
console.log(bad ? 'FAILED ' + bad + ' of ' + n : 'ALL OK ' + n); process.exit(bad ? 1 : 0);
