// Unit tests for v0.7.5 rvn-inflow (mock RPC only). No network, no submit to mainnet.
import { buildRvnInvoke, nextDailyAt, utcWindow, dayKey, rotateOrder, myFallbackDelay, resolveLiveIds, RvnInflow, POOL_DEFAULT, FOLLOW_UP_MS, FALLBACK_MS, GRACE_MS, RETRY_LATE_MS, SLIP_DEFAULT, T0_DEFAULT, EPLEN_DEFAULT, MARGIN_LEDGERS_DEFAULT } from '../src/rvn-inflow.mjs';
import { quoteLegs, minoutMicro, cpOutMicro, parsePoolState, POOL_KEY, AMM_FEE_BPS, VTX_FEE_BPS } from '../src/quote.mjs';

const res = []; let fails = 0;
const ok = (n, c, x = '') => { res.push({ n, pass: !!c, x: String(x) }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const DAY = 24 * 60 * 60_000;

const invV = buildRvnInvoke({ relayer: 'rNODE', pool: POOL_DEFAULT, networkId: 21337, op: 'V' });
ok('invoke default is OP V to the bank', invV.TransactionType === 'Invoke' && invV.Destination === POOL_DEFAULT && Buffer.from(invV.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'V');
const invU = buildRvnInvoke({ relayer: 'rNODE', pool: POOL_DEFAULT, networkId: 21337, op: 'U' });
ok('invoke OP U is sweep-only', Buffer.from(invU.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'U');

const tOpen = Date.UTC(2026, 10, 28, 0, 30, 0);
ok('before the Eye window, next is today 00:30 UTC', nextDailyAt(tOpen - 10 * 60_000, {}) === tOpen);
ok('after a send today, next is tomorrow 00:30', nextDailyAt(tOpen + 3600_000, { alreadyToday: true }) === tOpen + DAY);
const paid = tOpen + 18 * 3600_000;
ok('after a paid claim, wait 24h + 15 min', nextDailyAt(paid + 60_000, { lastPaidAt: paid, alreadyToday: true }) === paid + DAY + GRACE_MS);

const order1 = rotateOrder({ coordOrder: [1, 2, 3, 4, 5], dayKey: 1 });
ok('day 1 primary rotates to node 2', order1[0] === 2 && myFallbackDelay(order1, 2) === 0 && myFallbackDelay(order1, 3) === FALLBACK_MS);
ok('node not in the order does not send', myFallbackDelay(order1, 7) === null);

// Quote math vs the 2.12 first-V numbers and SLIP 300
const amm = [190283367362n, 75366611237n];
const vtx = [0n, 0n, 31879220341n, 17516031404n];
const q = quoteLegs({ amm, vtx, rvn: 72, slip: 300 });
ok('72 RVN quote ok, mins match hook tests', q.ok && q.minx === 87242066n && q.mine === 18590819n, JSON.stringify(q, (_, v) => typeof v === 'bigint' ? v.toString() : v));
ok('zero reserve is not quotable', !quoteLegs({ amm, vtx: [0n,0n,0n,1n], rvn: 72, slip: 300 }).ok);
ok('missing state is not quotable', !quoteLegs({ amm: null, vtx, rvn: 72, slip: 300 }).ok);
ok('below floor is not quotable', !quoteLegs({ amm, vtx, rvn: 1, slip: 300 }).ok);
const half = quoteLegs({ amm: [amm[0] * 50n / 100n, amm[1]], vtx: [0n,0n,vtx[2], vtx[3] * 50n / 100n], rvn: 72, slip: 300 });
ok('±50% down still quotes (no band)', half.ok && half.minx === 43621032n, String(half.minx));

function nsEntries(u64s, bytes) {
  const b = Buffer.alloc(bytes);
  u64s.forEach((v, i) => b.writeBigUInt64BE(BigInt(v), i * 8));
  return [{ HookStateKey: POOL_KEY, HookStateData: b.toString('hex') }];
}
ok('parsePoolState reads key 01', parsePoolState(nsEntries(amm, 72), 72)[0] === amm[0]);

function rippleDate(ms) { return Math.floor(ms / 1000) - 946684800; }
function hookTx({ op = 'V', dateMs, result = 'tesSUCCESS', account = 'rNODE', ledger = null } = {}) {
  return {
    date: rippleDate(dateMs),
    ledger_index: ledger,
    tx: {
      TransactionType: 'Invoke', Account: account, Destination: POOL_DEFAULT, hash: 'H' + op + dateMs, ledger_index: ledger,
      HookParameters: [{ HookParameter: { HookParameterName: Buffer.from('OP').toString('hex'), HookParameterValue: Buffer.from(op).toString('hex') } }],
    },
    meta: { TransactionResult: result },
  };
}
function eyeRemit(dateMs) {
  return { date: rippleDate(dateMs), tx: { TransactionType: 'Remit', Account: 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb', Destination: POOL_DEFAULT, hash: 'EYE' + dateMs }, meta: { TransactionResult: 'tesSUCCESS' } };
}

function withNow(ts, fn) {
  const orig = Date.now; Date.now = () => ts;
  return Promise.resolve().then(fn).finally(() => { Date.now = orig; });
}

const DEFAULT_LEDGER = T0_DEFAULT + 153 * EPLEN_DEFAULT + 100; // epoch 153, past +5
const DEFAULT_LAST_EPOCH = 152; // not yet claimed this epoch

function mock({ selfId, drops = 8_000_000, rvn = 54, txs = [], quoteOk = true, quoteThrow = false, planThrow = false, ledgerIndex = DEFAULT_LEDGER, lastEpoch = DEFAULT_LAST_EPOCH, hookStateThrow = false, ledgerThrow = false, hookStateMut = null } = {}) {
  const submitted = [];
  const relayer = {
    address: 'rNODE',
    async prepare(tx) { return { tx, hash: 'H' + submitted.length, blob: '00' }; },
    async submit(sg) { submitted.push(sg); return { submitted: true, engine_result: 'tesSUCCESS', ok: true, hash: sg.hash }; },
  };
  const rpc = async (method) => {
    if (method === 'account_info') return { account_data: { Balance: String(drops) } };
    if (method === 'account_lines') return { lines: rvn ? [{ currency: 'RVN', account: 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb', balance: String(rvn) }] : [] };
    if (method === 'account_tx') {
      if (planThrow) throw new Error('rpc down');
      return { transactions: txs };
    }
    if (method === 'account_namespace') {
      if (quoteThrow) throw new Error('ns down');
      if (!quoteOk) return { namespace_entries: [] };
      const acc = arguments[1]?.account;
      // both pools
      return { namespace_entries: nsEntries(amm, 72).concat(nsEntries(vtx, 128)) };
    }
    return {};
  };
  // fix account_namespace to return the right pool
  const rpc2 = async (method, params) => {
    if (method === 'ledger') {
      if (ledgerThrow) throw new Error('ledger down');
      return { ledger: { ledger_index: typeof ledgerIndex === 'function' ? ledgerIndex() : ledgerIndex } };
    }
    if (method === 'ledger_entry') {
      if (params && params.hook_definition) return {}; // use baked T0/EPLEN defaults
      if (params && params.hook_state) {
        if (hookStateThrow) throw new Error('hookstate down');
        const ep = hookStateMut ? hookStateMut() : lastEpoch;
        if (ep == null) throw new Error('hookstate down');
        const data = ep.toString(16).toUpperCase().padStart(8, '0') + '000000000000001E';
        return { node: { HookStateData: data } };
      }
      return {};
    }
    if (method === 'account_namespace') {
      if (quoteThrow) throw new Error('ns down');
      if (!quoteOk) return { namespace_entries: [] };
      if ((params.namespace_id || '').toUpperCase().startsWith('6691371A')) return { namespace_entries: nsEntries(amm, 72) };
      return { namespace_entries: nsEntries(vtx, 128) };
    }
    return rpc(method, params);
  };
  const inflow = new RvnInflow({
    relayer, rpc: rpc2, selfId, coordOrder: [1, 2, 3, 4, 5],
    minDrops: 3_000_000, floorRvn: 2, followUpMs: 8 * 60_000, retryLateMs: RETRY_LATE_MS, fallbackMs: 3 * 60_000,
    hourUtc: 0, minuteUtc: 30, slip: 300, log: () => {},
  });
  return { inflow, submitted };
}

const day0Open = Date.UTC(2026, 11, 2, 0, 30, 0); // 2 Dec 2026 00:30 UTC
const rot = rotateOrder({ coordOrder: [1, 2, 3, 4, 5], dayKey: dayKey(day0Open) });
const primaryId = rot[0], backupId = rot[1];

await withNow(day0Open + 1000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [] });
  const t = await a.inflow.tick();
  ok('daily V fires for the primary (claim even if leftover will be swept)', t?.ran?.submitted && t.ran.op === 'V' && t.ran.why === 'daily' && a.submitted.length === 1, JSON.stringify(t?.ran));
});

await withNow(day0Open + 1000, async () => {
  const a = mock({ selfId: backupId, rvn: 54, txs: [] });
  const t = await a.inflow.tick();
  ok('backup does not fire daily before fallback delay', !t?.ran && a.submitted.length === 0, JSON.stringify({ delay: t?.delay, next: t?.nextAt }));
});

await withNow(day0Open + 1000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [], planThrow: true });
  const t = await a.inflow.tick();
  ok('RPC error on plan means no-fire', t == null && a.submitted.length === 0);
});

const dailyTx = hookTx({ op: 'V', dateMs: day0Open, ledger: DEFAULT_LEDGER - 10 });
await withNow(day0Open + FOLLOW_UP_MS + 5_000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [dailyTx], quoteOk: true });
  const t = await a.inflow.tick();
  ok('follow-up at +8 min uses OP U when quote passes', t?.ran?.submitted && t.ran.op === 'U' && t.ran.why === 'follow-up' && a.submitted[0].tx.HookParameters[0].HookParameter.HookParameterValue === Buffer.from('U').toString('hex').toUpperCase(), JSON.stringify(t?.ran));
});

await withNow(day0Open + FOLLOW_UP_MS + 5_000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [dailyTx], quoteOk: false });
  const t = await a.inflow.tick();
  ok('quote gate skips the +8 min extra (waits, no submit)', !t?.ran && t?.skipped === 'quote gate, wait' && a.submitted.length === 0, JSON.stringify({ skipped: t?.skipped, why: t?.quote?.why }));
});

await withNow(day0Open + RETRY_LATE_MS + 5_000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [dailyTx], quoteOk: true });
  const t = await a.inflow.tick();
  ok('at +2 h a passing quote fires one retry OP U', t?.ran?.submitted && t.ran.op === 'U' && t.ran.why === 'retry', JSON.stringify(t?.ran));
});

await withNow(day0Open + RETRY_LATE_MS + 5_000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [dailyTx], quoteOk: false });
  const t = await a.inflow.tick();
  ok('at +2 h a failed quote does not fire', !t?.ran && t?.skipped === 'quote gate at +2h' && a.submitted.length === 0, JSON.stringify({ skipped: t?.skipped, why: t?.quote?.why }));
});

await withNow(day0Open + RETRY_LATE_MS + 5_000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [dailyTx], quoteThrow: true });
  const t = await a.inflow.tick();
  ok('quote RPC error means no-fire', !t?.ran && t?.skipped === 'quote error' && a.submitted.length === 0, JSON.stringify({ skipped: t?.skipped, why: t?.quote?.why }));
});

await withNow(day0Open + FOLLOW_UP_MS + 5_000, async () => {
  const a = mock({ selfId: primaryId, rvn: 1, txs: [dailyTx] });
  const t = await a.inflow.tick();
  ok('extra skipped when leftover RVN < 2', !t?.ran && t?.skipped === 'below floor', JSON.stringify({ skipped: t?.skipped, rvn: t?.rvn }));
});

const extraU = hookTx({ op: 'U', dateMs: day0Open + FOLLOW_UP_MS + 4_000, ledger: DEFAULT_LEDGER - 5 });
await withNow(day0Open + RETRY_LATE_MS + 5_000, async () => {
  const a = mock({ selfId: primaryId, rvn: 54, txs: [dailyTx, extraU] });
  const t = await a.inflow.tick();
  ok('max one extra per day: no second retry after OP U', !t?.ran && a.submitted.length === 0 && t?.extraHit, JSON.stringify({ extra: !!t?.extraHit, ran: t?.ran }));
});

// lastPaidEyeAt depth 200: Remit buried under 50 later txs
await withNow(day0Open + 1000, async () => {
  const buried = [eyeRemit(day0Open - DAY + 1000), ...Array.from({ length: 50 }, (_, i) => hookTx({ op: 'N', dateMs: day0Open - 1000 - i * 1000, account: 'rOTHER' }))];
  const a = mock({ selfId: primaryId, txs: buried, rvn: 0 });
  const p = await a.inflow.plan(day0Open + 1000);
  ok('lastPaidEyeAt finds Eye Remit behind >40 later txs (limit 200)', p.lastPaidAt === day0Open - DAY + 1000, String(p.lastPaidAt));
});

await withNow(day0Open + 1000, async () => {
  const a = mock({ selfId: primaryId, drops: 100, txs: [] });
  const t = await a.inflow.tick();
  ok('unfunded relayer does not submit', t?.ran?.skipped && a.submitted.length === 0, JSON.stringify(t?.ran));
});


// t2410: stale coordOrder vs live mesh ids (the 3.12 miss)
const V55 = [15, 18, 19, 20, 21, 22, 23, 24, 25];
const V56 = [15, 18, 20, 21, 23, 24, 25];
const STALE = [1, 2, 3, 4, 5];
const open2 = Date.UTC(2026, 11, 2, 0, 30, 0);
const open3 = Date.UTC(2026, 11, 3, 0, 30, 0);
const k2 = dayKey(open2, 0, 30), k3 = dayKey(open3, 0, 30);

const o2stale = rotateOrder({ coordOrder: STALE, liveIds: null, dayKey: k2 });
ok('2.12 no liveIds: order starts 5 then id 1 (matches live fire at +3 min)', o2stale[0] === 5 && o2stale[1] === 1 && myFallbackDelay(o2stale, 1) === FALLBACK_MS && k2 === 20789, JSON.stringify(o2stale));
ok('2.12 no liveIds: current peer ids have delay null', V56.every(id => myFallbackDelay(o2stale, id) == null));

const o3stale = rotateOrder({ coordOrder: STALE, liveIds: null, dayKey: k3 });
ok('3.12 no liveIds: order is 1,2,3,4,5 and every live id is null (the miss)', o3stale.join() === '1,2,3,4,5' && V55.every(id => myFallbackDelay(o3stale, id) == null) && k3 === 20790, JSON.stringify(o3stale));

const o3fix = rotateOrder({ coordOrder: STALE, liveIds: V56, dayKey: k3 });
ok('3.12 with liveIds: rotates among v56 peers, id 15 fires immediately', o3fix[0] === 15 && myFallbackDelay(o3fix, 15) === 0 && myFallbackDelay(o3fix, 18) === FALLBACK_MS && V56.every(id => myFallbackDelay(o3fix, id) != null), JSON.stringify(o3fix));

const o2fix = rotateOrder({ coordOrder: STALE, liveIds: V56, dayKey: k2 });
ok('2.12 with liveIds would still assign every live id a delay', V56.every(id => myFallbackDelay(o2fix, id) != null));

let calls = 0;
const fnIds = () => { calls++; return V56; };
const ofn = rotateOrder({ coordOrder: STALE, liveIds: fnIds, dayKey: k3 });
ok('rotateOrder accepts liveIds function', calls === 1 && ofn[0] === 15, String(calls));
ok('resolveLiveIds unwraps function', resolveLiveIds(fnIds).join() === V56.join());
ok('resolveLiveIds null/empty falls back', resolveLiveIds(null) == null && resolveLiveIds([]) == null);

await withNow(open3 + 1000, async () => {
  const a = mock({ selfId: 15, rvn: 54, txs: [] });
  // default mock still uses coordOrder [1,2,3,4,5] and no liveIds — reproduces the live bug
  const t = await a.inflow.tick();
  ok('v56 id 15 without liveIds: plan ok, delay null, no submit (3.12 bug)', t && t.delay == null && !t.ran && a.submitted.length === 0, JSON.stringify({ delay: t?.delay, next: t?.nextDaily }));
});

await withNow(open3 + 1000, async () => {
  const a = mock({ selfId: 15, rvn: 54, txs: [] });
  a.inflow.liveIds = () => V56;
  const t = await a.inflow.tick();
  ok('v56 id 15 with liveIds fn: daily V fires at 00:30', t?.ran?.submitted && t.ran.op === 'V' && t.ran.why === 'daily' && a.submitted.length === 1, JSON.stringify(t?.ran));
});

await withNow(open3 + 1000, async () => {
  const a = mock({ selfId: 18, rvn: 54, txs: [] });
  a.inflow.liveIds = V56;
  const t = await a.inflow.tick();
  ok('v56 id 18 with liveIds: waits one fallback, no fire at 00:30', !t?.ran && t?.delay === FALLBACK_MS && a.submitted.length === 0, JSON.stringify({ delay: t?.delay }));
});

await withNow(open3 + 1000, async () => {
  const a = mock({ selfId: 15, rvn: 54, txs: [] });
  a.inflow.liveIds = () => V56;
  const st = a.inflow.status(open3 + 1000);
  ok('status() exposes on/selfId/order/delay/liveIds', st.on === true && st.selfId === 15 && st.delay === 0 && Array.isArray(st.order) && st.order[0] === 15 && st.liveIds.join() === V56.join(), JSON.stringify(st));
});


console.log(fails ? `FAIL ${fails}/${res.length}` : `OK  ${res.length} tests`);
process.exit(fails ? 1 : 0);
