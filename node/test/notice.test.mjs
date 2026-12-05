// Roster-change notice delivery: roster hook signal on the (mock) ledger -> every node's watcher sees it -> only the LEADER posts a
// node-signed notice over HTTP -> the sidecar ingest (evergram-bot/src/cluster-notice.mjs) verifies it against the roster and
// writes ONE standard spool event to rGCGLNV -> the real ingestSpool() of the sidecar picks it up. Repeats, forgeries, stale
// notices, foreign types and a request-chosen recipient are refused; enabled:false turns the path off.
import http from 'node:http';
import { writeFileSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { NoticeSender, RosterWatcher, rosterNoticeBody, signNotice } from '../src/notice.mjs';
import { MAIN_WALLET } from '../src/roster-signal.mjs';
import { rpcClient, hexOf } from '../src/xahau.mjs';
import { MockXahau } from './mock-xahau.mjs';
import { createNoticeIngest } from '../../../evergram-bot/src/cluster-notice.mjs';
import { ingestSpool } from '../../../evergram-bot/src/ingest.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const dir = mkdtempSync(join(tmpdir(), 'notice-')), spool = join(dir, 'spool');
const keys = [0, 1, 2, 3, 4].map(i => loadOrCreateNodeKey(join(dir, 'k' + i)));
const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
const ing = createNoticeIngest({ spoolDir: spool, roster: async () => roster });
const srv = http.createServer(ing.http); await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/cluster-notice`;
const mock = await new MockXahau({ poolAddress: POOL, closeMs: 100 }).listen();
const rpc = rpcClient(mock.url);
const spoolFiles = () => readdirSync(spool).filter(n => n.endsWith('.json'));
try {
  // the roster hook's on-chain signal: 1 drop rshunt -> rGCGLNV, tag (6<<29)|(n=5<<24)|(slot 2<<20)|epoch 7, memo sh-evr/roster
  mock.pending.push({ TransactionType: 'Payment', Account: POOL, Destination: MAIN_WALLET, Amount: '1', DestinationTag: ((6 << 29) | (5 << 24) | (2 << 20) | 7) >>> 0,
    Memos: [{ Memo: { MemoType: hexOf('sh-evr/roster'), MemoData: hexOf('slot 2 -> ED12AB…') } }], hash: 'AB'.repeat(32), result: 'tesSUCCESS' });
  mock.pending.push({ TransactionType: 'Payment', Account: POOL, Destination: 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx', Amount: '1', DestinationTag: ((6 << 29) | 9) >>> 0, Memos: [{ Memo: { MemoType: hexOf('sh-evr/roster'), MemoData: '' } }], hash: 'CD'.repeat(32), result: 'tesSUCCESS' });
  mock.close();
  let leader = 1;
  const senders = keys.map((k, i) => new NoticeSender({ key: k, keyIndex: i, url, isLeader: () => leader === i }));
  const watchers = keys.map((k, i) => new RosterWatcher({ rpc, pool: POOL, onSignal: ev => senders[i].send(rosterNoticeBody(ev)) }));
  const seen = await Promise.all(watchers.map(w => w.poll()));
  ok('every node decodes the roster hook signal (only the one to the main wallet)', seen.every(s => s.length === 1 && s[0].epoch === 7 && s[0].slot === 2 && s[0].n === 5 && s[0].m === 3), JSON.stringify(seen[0][0]));
  await new Promise(r => setTimeout(r, 100));
  ok('only the leader posted; followers stayed silent', senders[1].stats.posted === 1 && senders.filter((s, i) => i !== 1).every(s => s.stats.posted === 0 && s.stats.silent === 1));
  const files = spoolFiles(), ev = files.length === 1 && JSON.parse(readFileSync(join(spool, files[0]), 'utf8'));
  ok('one standard spool event for rGCGLNV, text formatted by the sidecar', ev && ev.v === 1 && ev.id === 'roster-e7' && ev.type === 'roster_change' && ev.to === MAIN_WALLET && /roster changed: node slot 2 replaced \(epoch 7, 5 nodes, 3 signatures needed\)/.test(ev.text), ev && ev.text);
  ok('spool file mode 0660 (same as evergram-emit writeEvent)', files.length === 1 && (statSync(join(spool, files[0])).mode & 0o777) === 0o660);
  // leader change: the new leader sees the same signal and posts again -> duplicate, no second message
  leader = 2; const w2 = new RosterWatcher({ rpc, pool: POOL, onSignal: ev => senders[2].send(rosterNoticeBody(ev)) }); await w2.poll();
  ok('after a leader change the repeat is a duplicate (409), still one event', spoolFiles().length === 1 && senders[2].done.has('roster-e7'));
  const body = rosterNoticeBody({ epoch: 8, slot: 1, n: 5, m: 3, cold: false });
  const post = async p => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }); return r.status; };
  const bad = signNotice(keys[1], 1, body); bad.sig = signNotice(keys[2], 2, body).sig;
  const stranger = { priv: generateKeyPairSync('ed25519').privateKey };
  const st = [await post(bad), await post(signNotice(stranger, 7, body)), await post(signNotice(keys[1], 1, { ...body, createdAt: Date.now() - 3600e3 })), await post(signNotice(keys[1], 1, { ...body, type: 'payout_fail', id: 'x' })), await post({ ...signNotice(keys[1], 1, body), to: 'rAttacker' })];
  ok('forged signature / unknown node / stale / foreign type refused (403 403 422 422)', st[0] === 403 && st[1] === 403 && st[2] === 422 && st[3] === 422, st.join(' '));
  const e8 = JSON.parse(readFileSync(join(spool, 'cluster-roster-e8.json'), 'utf8'));
  ok('a recipient in the request is ignored: always the configured main wallet', st[4] === 200 && e8.to === MAIN_WALLET);
  // the sidecar's real spool reader
  const got = []; const bot = { enqueueAlert: a => { got.push(a); return { ok: true }; } };
  const r = ingestSpool(bot, spool);
  ok('sidecar ingestSpool() takes both events (format compatible), files moved to done/', r.ingested === 2 && got.map(a => a.id).sort().join() === 'roster-e7,roster-e8' && spoolFiles().length === 0, JSON.stringify(r));
  ok('after ingest a repeat is still a duplicate (done/ is checked)', (await post(signNotice(keys[3], 3, rosterNoticeBody({ epoch: 7, slot: 2, n: 5, m: 3, cold: false })))) === 409);
  const off = new NoticeSender({ key: keys[1], keyIndex: 1, url, enabled: false, isLeader: () => true });
  ok('notice path is configurable: enabled:false sends nothing', (await off.send(body)).skipped === 'disabled');
} finally { srv.close(); mock.stop(); }
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-notice.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nroster notice delivery: ${pass}/${results.length} passed`); process.exitCode = fails ? 1 : 0;
