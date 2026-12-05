import { writeFileSync } from 'node:fs';
import { decodeRosterSignal, rosterAlert, noticeRosterChange, MAIN_WALLET } from '../src/roster-notice.mjs';
import { emptyQueueState, unsent } from '../../../evergram-bot/src/queue.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const hex = s => Buffer.from(s).toString('hex').toUpperCase();
const sig = (o = {}) => ({ TransactionType: 'Payment', Account: 'rshuntDAo3451etRiKw18juAknirjTtsnL', Destination: MAIN_WALLET, Amount: '1', hash: 'AB12CD34EF56AB12CD34',
  DestinationTag: ((6 << 29) | (5 << 24) | (4 << 20) | 3) >>> 0, Memos: [{ Memo: { MemoType: hex('sh-evr/roster'), MemoData: hex('swap slot 4 epoch 3 n=5 M=3') } }], ...o });
const ev = decodeRosterSignal(sig());
ok('on-chain signal to the MAIN wallet rGCGLNV decoded: slot 4, epoch 3, n 5, M 3', ev && ev.slot === 4 && ev.epoch === 3 && ev.n === 5 && ev.m === 3 && !ev.cold, JSON.stringify(ev));
ok('a payment to another wallet (e.g. rMAG) is not taken as a roster signal', decodeRosterSignal(sig({ Destination: 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx' })) === null);
ok('a payment from another account is ignored (spoof)', decodeRosterSignal(sig({ Account: 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS' })) === null);
const cold = decodeRosterSignal(sig({ DestinationTag: ((6 << 29) | (1 << 28) | (5 << 24) | 2) >>> 0 }));
ok('cold X flag decoded', cold && cold.cold && cold.epoch === 2);
const a = rosterAlert(ev, 1);
ok('Evergram row in the sidecar format: type roster_change, to rGCGLNV, id roster-e3, EN + RU text', a.type === 'roster_change' && a.to === 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' && a.id === 'roster-e3' && /roster changed/.test(a.text) && /Сменился состав/.test(a.textRu), a.text);
const q = emptyQueueState(); const leader = { isLeader: () => true }, follower = { isLeader: () => false };
ok('follower does not enqueue', noticeRosterChange(follower, q, ev) === null && unsent(q).length === 0);
noticeRosterChange(leader, q, ev, 2); noticeRosterChange(leader, q, ev, 3);   // new leader after failover re-reads the same tx
ok('leader enqueues once; a new leader after failover does not duplicate it', unsent(q).length === 1 && unsent(q)[0].to === MAIN_WALLET);
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-roster-notice.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\nroster notice: ${pass}/${results.length} passed`); process.exitCode = fails ? 1 : 0;
