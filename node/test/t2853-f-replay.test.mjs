// t2853: F while a hunt is stalled past DLN (fRunOk) + /health fOverdue watchdog field. Full 5-node replay on real sid 124 rows: ../../replay-f.mjs
import { SessionManager } from '../src/session.mjs';
import { ST } from '../src/tickets.mjs';
let n = 0, fails = 0; const ok = (name, c, x = '') => { n++; if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const P = SessionManager.prototype, mk = (ops = {}) => Object.assign(Object.create(P), { ops, events: [], log() {} });
const v = L => ({ ledger: L, lastSid: 124 }), last = o => ({ status: ST.OPEN, seats: 1, cap: 16, mode: 2, deadline: 27776804, ...o });
ok('fRunOk: not running -> true', mk().fRunOk({ phase: 'lobby' }, v(27776805), last()) === true);
ok('fRunOk: running, finished -> true', mk().fRunOk({ phase: 'running', node: { finished: true } }, v(27776805), last()) === true);
ok('fRunOk: running, not finished, DLN+4 -> false', mk().fRunOk({ phase: 'running', node: { finished: false } }, v(27776808), last()) === false);
ok('fRunOk: running, not finished, DLN+5 -> true (R is refused by the hook after DLN)', mk().fRunOk({ phase: 'running', node: { finished: false } }, v(27776809), last()) === true);
ok('fRunOk: bad ops.fRunGraceLedgers ignored (default 4)', mk({ fRunGraceLedgers: 999 }).fRunGraceLedgers() === 4 && mk({ fRunGraceLedgers: 1 }).fRunGraceLedgers() === 4);
ok('fOverdue absent before DLN+150', !mk().dlnInfo(v(27776804 + 149), last()).fOverdue);
const fo = mk().dlnInfo(v(27776804 + 150), last(), { FTx: { submitted: false, refused: 'F:124: no such session' } }).fOverdue;
ok('fOverdue at DLN+150 (OPEN, 1 seat) with the last F attempt', fo && fo.sid === 124 && fo.ledgersPast === 150 && fo.fSent === false && /no such session/.test(fo.fResult), JSON.stringify(fo));
ok('fOverdue also for CLOSED (dlnAlert kept)', (() => { const o = mk().dlnInfo(v(27776804 + 200), last({ status: ST.CLOSED })); return o.fOverdue && o.dlnAlert; })());
ok('no fOverdue: empty session / WIN unanchored', !mk().dlnInfo(v(27776804 + 500), last({ seats: 0 })).fOverdue && !mk().dlnInfo(v(27776804 + 500), last({ mode: 1, deadline: null })).fOverdue);
ok('ops.fOverdueLedgers 60 honoured', !!mk({ fOverdueLedgers: 60 }).dlnInfo(v(27776804 + 60), last()).fOverdue);
console.log('t2853-f-replay: ' + (n - fails) + '/' + n + ' passed'); process.exit(fails ? 1 : 0);
