// t2410: FilecoinPin rotation vs stale coordOrder. No network, no submit.
import { FilecoinPin } from '../src/filecoin-pin.mjs';

const res = []; let fails = 0;
const ok = (n, c, x = '') => { res.push({ n, pass: !!c, x: String(x) }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };

const STALE = [1, 2, 3, 4, 5];
const V56 = [15, 18, 20, 21, 23, 24, 25];
const logs = [];
function pin({ selfId, liveIds = undefined, coordOrder = STALE, fallbackMs = 180_000 }) {
  const o = { ops: { filecoinPin: true }, selfId, coordOrder, fallbackMs, log: (...a) => logs.push(a.map(String).join(' ')) };
  if (liveIds !== undefined) o.liveIds = liveIds;
  return new FilecoinPin(o);
}

ok('bug: id 15 with stale coordOrder and no liveIds has delay null (OP P would never fire)', pin({ selfId: 15 }).delay() == null);
ok('bug: every live id is null without liveIds', V56.every(id => pin({ selfId: id }).delay() == null));

const a15 = pin({ selfId: 15, liveIds: V56 });
ok('fix: id 15 (flow24) is first among sorted live, delay 0', a15.delay() === 0 && a15.order().join() === V56.join(), JSON.stringify(a15.order()));
ok('fix: id 18 waits one fallback', pin({ selfId: 18, liveIds: V56 }).delay() === 180_000);
ok('fix: id 25 is last, delay 6 * 180s', pin({ selfId: 25, liveIds: V56 }).delay() === 6 * 180_000);
ok('fix: every live id has a numeric delay', V56.every(id => pin({ selfId: id, liveIds: V56 }).delay() != null));

let calls = 0;
const fn = () => { calls++; return V56; };
ok('liveIds function is called and id 15 still first', pin({ selfId: 15, liveIds: fn }).delay() === 0 && calls >= 1);

const n1 = pin({ selfId: 1, liveIds: V56 });
const d1 = n1.delay();
ok('id 1 (gone) with liveIds is not in rotation, delay null', d1 == null);
ok('not-in-rotation is logged', logs.some(l => l.includes('not in rotation')), logs.slice(-2).join(' | '));

// If a live member is still listed in coordOrder, it keeps its priority (filter-then-append).
const mixed = pin({ selfId: 18, coordOrder: [18, 1, 2], liveIds: V56 });
ok('coordOrder member still first when it is live, rest are sorted live leftovers', mixed.order()[0] === 18 && mixed.delay() === 0 && mixed.order()[1] === 15, JSON.stringify(mixed.order()));

console.log(fails ? `FAIL ${fails}/${res.length}` : `OK  ${res.length} tests`);
process.exit(fails ? 1 : 0);
