// t2420: Eye epoch ledger schedule for daily V. Mock RPC only. No network, no submit.
import {
  epochOf, epochStartOf, parseLastEpoch, claimStateKeyFromAccountId, nextClaimLedger, canSendDailyV,
  estimateMsUntilLedger, invokesInEpoch, nextDailyAt, RvnInflow, POOL_DEFAULT, T0_DEFAULT, EPLEN_DEFAULT,
  MARGIN_LEDGERS_DEFAULT, LEDGER_MS_DEFAULT, CLAIM_KEY_RSHUNT, RSHUNT_ACCOUNT_ID20, GRACE_MS, FALLBACK_MS,
  FOLLOW_UP_MS, formatKyiv,
} from '../src/rvn-inflow.mjs';
import { POOL_KEY } from '../src/quote.mjs';

const res = []; let fails = 0;
const ok = (n, c, x = '') => { res.push({ n, pass: !!c, x: String(x) }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const DAY = 24 * 60 * 60_000;

// --- pure grid ---
ok('epoch 153 start is L27609607', epochOf(27609607, T0_DEFAULT, EPLEN_DEFAULT) === 153 && epochStartOf(153) === 27609607, String(epochStartOf(153)));
ok('ledger just before 153 is still 152', epochOf(27609606) === 152 && epochStartOf(152) === 27588007);
ok('next epoch 154 starts L27631207', epochStartOf(154) === 27631207);
ok('T0 itself is epoch 0', epochOf(T0_DEFAULT) === 0 && epochStartOf(0) === T0_DEFAULT);
ok('below T0 is null', epochOf(T0_DEFAULT - 1) == null);
ok('Bank last+21600 L27614756 is mid epoch 153, not an open', epochOf(27614756) === 153 && 27614756 !== epochStartOf(153) && 27614756 === 27593156 + 21600);

ok('parseLastEpoch 00000099 = 153', parseLastEpoch('00000099000000000000001E') === 153);
ok('parseLastEpoch rejects short/junk', parseLastEpoch('99') == null && parseLastEpoch('zzzzzzzz') == null && parseLastEpoch('') == null);
ok('claim key for rshunt AccountID matches Bank', claimStateKeyFromAccountId(RSHUNT_ACCOUNT_ID20) === CLAIM_KEY_RSHUNT);

ok('next V after last_epoch 153 is L27631212', nextClaimLedger({ lastEpoch: 153 }) === 27631207 + 5, String(nextClaimLedger({ lastEpoch: 153 })));
ok('margin default is 5', MARGIN_LEDGERS_DEFAULT === 5);
ok('canSend at epoch open is false (need +5)', canSendDailyV({ lastEpoch: 152, currentLedger: 27609607 }) === false);
ok('canSend at open+5 is true if last is 152', canSendDailyV({ lastEpoch: 152, currentLedger: 27609612 }) === true);
ok('canSend false when last_epoch == current', canSendDailyV({ lastEpoch: 153, currentLedger: 27621340 }) === false);
ok('canSend false when hookstate missing', canSendDailyV({ lastEpoch: null, currentLedger: 27609612 }) === false);
ok('canSend false when ledger missing', canSendDailyV({ lastEpoch: 152, currentLedger: null }) === false);

// History points from Bank evidence: global grid fits, last+EPLEN does not (2.12)
const hist = [
  { name: '29.11 Remit', ledger: 27545253, expect: 150, start: 27544807 },
  { name: '30.11 already claimed V', ledger: 27551476, expect: 150, start: 27544807 },
  { name: '1.12 Remit', ledger: 27572395, expect: 151, start: 27566407 },
  { name: '2.12 Remit', ledger: 27593156, expect: 152, start: 27588007 },
  { name: '3.12 Remit 70', ledger: 27621224, expect: 153, start: 27609607 },
];
for (const h of hist) {
  ok(`${h.name} is epoch ${h.expect} starting ${h.start}`, epochOf(h.ledger) === h.expect && epochStartOf(h.expect) === h.start, String(epochOf(h.ledger)));
}
ok('2.12 Remit is 839 ledgers BEFORE last+EPLEN (disproves that model)', 27593156 < 27572395 + 21600 && (27572395 + 21600 - 27593156) === 839);
ok('30.11 V still in epoch 150 so already-claimed (delta 6223 < 21600)', 27551476 - 27545253 === 6223 && epochOf(27551476) === epochOf(27545253));

// --- drift over several epochs: 24h wall clock vs T0 grid ---
// Claim at epoch open + 5, then the t2410 nextDailyAt (max(next 00:30, lastPaid+24h+15min))
// vs the ledger next = next epoch start + 5.
function closeMsFor(ledger, originLedger, originMs, ledgerMs = LEDGER_MS_DEFAULT) {
  return originMs + (ledger - originLedger) * ledgerMs;
}
// Use epoch 153 open as origin: L27609607 at 2026-12-02 19:14:21 UTC (21:14:21 Kyiv)
const originL = 27609607;
const originMs = Date.UTC(2026, 11, 2, 19, 14, 21);
const wallEarly = [];
const gridOk = [];
for (let e = 153; e <= 160; e++) {
  const open = epochStartOf(e);
  const claimL = open + 5;
  const claimMs = closeMsFor(claimL, originL, originMs);
  const nextOpen = epochStartOf(e + 1);
  const nextV = nextOpen + 5;
  const nextVms = closeMsFor(nextV, originL, originMs);
  const wall = nextDailyAt(claimMs + 60_000, { lastPaidAt: claimMs, alreadyToday: true });
  const wallLedger = originL + (wall - originMs) / LEDGER_MS_DEFAULT;
  const early = wallLedger < nextV;
  wallEarly.push(early);
  gridOk.push(nextClaimLedger({ lastEpoch: e }) === nextV);
  if (e === 153 || e === 154 || e === 160) {
    ok(`epoch ${e}: ledger next is exactly nextStart+5`, nextClaimLedger({ lastEpoch: e }) === nextV, String(nextV));
  }
}
ok('over epochs 153..160 the T0 grid next V is always nextStart+5', gridOk.every(Boolean) && gridOk.length === 8);
ok('t2410 wall clock (lastPaid+24h+15min) fires BEFORE the next epoch when claiming at open+5', wallEarly.every(Boolean), wallEarly.map(v => v ? 'early' : 'ok').join(','));
// quantify first-cycle drift
{
  const claimMs = closeMsFor(27609612, originL, originMs);
  const wall = nextDailyAt(claimMs + 60_000, { lastPaidAt: claimMs, alreadyToday: true });
  const wallL = originL + (wall - originMs) / LEDGER_MS_DEFAULT;
  const need = 27631212;
  ok('first cycle after an open+5 claim: wall ~24.25h lands before L27631212', wall === claimMs + DAY + GRACE_MS && wallL < need, `wallL=${wallL.toFixed(1)} need=${need} delta=${(need - wallL).toFixed(1)}`);
}

// Today's late claim (10:34) is why t2410 would still be safe on 4.12, but 02:30 itself is already in epoch 154
{
  const vMs = Date.UTC(2026, 11, 3, 8, 34, 21);
  const vL = 27621222;
  // 02:30 Kyiv 4.12 = 00:30 UTC 4.12
  const t0230 = Date.UTC(2026, 11, 4, 0, 30, 0);
  // period from V to 02:30 at 4.1 s
  const L0230 = vL + (t0230 - vMs) / LEDGER_MS_DEFAULT;
  ok('t2410 02:30 4.12 Kyiv is after L27631207 (already epoch 154) at 4.1s/led', L0230 > 27631207 && epochOf(Math.floor(L0230)) === 154, `L0230=${L0230.toFixed(1)} epoch=${epochOf(Math.floor(L0230))}`);
  const paidMs = Date.UTC(2026, 11, 3, 8, 34, 30);
  const wall = nextDailyAt(t0230, { lastPaidAt: paidMs, alreadyToday: false }); // window has rolled, dailyHit gone
  // nextDailyAt at 02:30 with lastPaid 10:34: max(02:30, 10:49)=10:49 4.12
  const expectWall = paidMs + DAY + GRACE_MS;
  ok('t2410 with lastPaidAt would wait until 10:49 4.12, still epoch 154 (not the 02:30 slot)', wall === expectWall && expectWall > t0230, `wall=${new Date(wall).toISOString()}`);
}

// invokesInEpoch prefers ledger over date
{
  const rows = [
    { type: 'Invoke', dest: POOL_DEFAULT, op: 'V', result: 'tesSUCCESS', ledger: 27609620, dateMs: 1 },
    { type: 'Invoke', dest: POOL_DEFAULT, op: 'U', result: 'tesSUCCESS', ledger: 27609630, dateMs: 2 },
    { type: 'Invoke', dest: POOL_DEFAULT, op: 'V', result: 'tesSUCCESS', ledger: 27609600, dateMs: 0 }, // previous epoch
  ];
  const vs = invokesInEpoch(rows, { epochStart: 27609607, epochStartMs: 0, pool: POOL_DEFAULT });
  ok('invokesInEpoch drops previous-epoch V and keeps V then U', vs.length === 2 && vs[0].op === 'V' && vs[1].op === 'U' && vs[0].ledger === 27609620);
}

// estimate never goes backwards
ok('estimateMsUntilLedger clamps negative delta to now', estimateMsUntilLedger(100, 90, 1000, 4100) === 1000);
ok('estimateMsUntilLedger 10 ledgers * 4.1s', estimateMsUntilLedger(100, 110, 1000, 4100) === 1000 + 10 * 4100);

// --- scheduler ticks (mock RPC) ---
const amm = [190283367362n, 75366611237n];
const vtx = [0n, 0n, 31879220341n, 17516031404n];
function nsEntries(u64s, bytes) {
  const b = Buffer.alloc(bytes);
  u64s.forEach((v, i) => b.writeBigUInt64BE(BigInt(v), i * 8));
  return [{ HookStateKey: POOL_KEY, HookStateData: b.toString('hex') }];
}
function rippleDate(ms) { return Math.floor(ms / 1000) - 946684800; }
function hookTx({ op = 'V', dateMs, ledger = null, result = 'tesSUCCESS' } = {}) {
  return {
    date: rippleDate(dateMs), ledger_index: ledger,
    tx: {
      TransactionType: 'Invoke', Account: 'rNODE', Destination: POOL_DEFAULT, hash: 'H' + op + dateMs, ledger_index: ledger,
      HookParameters: [{ HookParameter: { HookParameterName: Buffer.from('OP').toString('hex'), HookParameterValue: Buffer.from(op).toString('hex') } }],
    },
    meta: { TransactionResult: result },
  };
}
function withNow(ts, fn) {
  const orig = Date.now; Date.now = () => ts;
  return Promise.resolve().then(fn).finally(() => { Date.now = orig; });
}
function mock({ selfId = 15, liveIds = [15, 18, 20], drops = 8_000_000, rvn = 54, txs = [], ledgerIndex = 27609612, lastEpoch = 152, hookStateThrow = false, ledgerThrow = false, hookStateMut = null, ledgerMut = null, quoteOk = true } = {}) {
  const submitted = [];
  const relayer = {
    address: 'rNODE',
    async prepare(tx) { return { tx, hash: 'H' + submitted.length, blob: '00' }; },
    async submit(sg) { submitted.push(sg); return { submitted: true, engine_result: 'tesSUCCESS', ok: true, hash: sg.hash }; },
  };
  const rpc2 = async (method, params) => {
    if (method === 'ledger') {
      if (ledgerThrow) throw new Error('ledger down');
      const idx = ledgerMut ? ledgerMut() : ledgerIndex;
      return { ledger: { ledger_index: idx } };
    }
    if (method === 'ledger_entry') {
      if (params && params.hook_definition) return {};
      if (params && params.hook_state) {
        if (hookStateThrow) throw new Error('hookstate down');
        const ep = hookStateMut ? hookStateMut() : lastEpoch;
        if (ep == null) throw new Error('hookstate down');
        return { node: { HookStateData: ep.toString(16).toUpperCase().padStart(8, '0') + '000000000000001E' } };
      }
      return {};
    }
    if (method === 'account_info') return { account_data: { Balance: String(drops) } };
    if (method === 'account_lines') return { lines: rvn ? [{ currency: 'RVN', account: 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb', balance: String(rvn) }] : [] };
    if (method === 'account_tx') return { transactions: txs };
    if (method === 'account_namespace') {
      if (!quoteOk) return { namespace_entries: [] };
      if ((params.namespace_id || '').toUpperCase().startsWith('6691371A')) return { namespace_entries: nsEntries(amm, 72) };
      return { namespace_entries: nsEntries(vtx, 128) };
    }
    return {};
  };
  const inflow = new RvnInflow({
    relayer, rpc: rpc2, selfId, coordOrder: [1, 2, 3, 4, 5], liveIds,
    minDrops: 3_000_000, floorRvn: 2, followUpMs: FOLLOW_UP_MS, fallbackMs: FALLBACK_MS,
    log: () => {},
  });
  return { inflow, submitted };
}

const tNow = Date.UTC(2026, 11, 3, 8, 40, 0); // 10:40 Kyiv 3.12, mid epoch 153

await withNow(tNow, async () => {
  const a = mock({ lastEpoch: 153, ledgerIndex: 27621340, txs: [] });
  const t = await a.inflow.tick();
  ok('already claimed this epoch: no daily V (even with no txs)', !t?.ran && a.submitted.length === 0 && t?.alreadyClaimed && t.earliestVLedger === 27631212, JSON.stringify({ skipped: t?.skipped, already: t?.alreadyClaimed, next: t?.earliestVLedger }));
});

await withNow(tNow, async () => {
  const a = mock({ hookStateThrow: true, ledgerIndex: 27609612, lastEpoch: 152, txs: [] });
  const t = await a.inflow.tick();
  ok('HookState unreadable: skip V, do not guess last+21600', t?.skipped === 'hookstate unread' && !t?.ran && a.submitted.length === 0 && t.earliestVLedger == null, JSON.stringify({ skipped: t?.skipped, earliest: t?.earliestVLedger }));
});

await withNow(tNow, async () => {
  const a = mock({ lastEpoch: 152, ledgerIndex: 27609607, txs: [] }); // exactly epoch open, need +5
  const t = await a.inflow.tick();
  ok('at epoch open before +5 margin: no V', !t?.ran && a.submitted.length === 0 && (t?.skipped === 'before margin' || t?.earliestVLedger === 27609612), JSON.stringify({ skipped: t?.skipped, earliest: t?.earliestVLedger, next: t?.nextDaily }));
});

await withNow(tNow, async () => {
  const a = mock({ lastEpoch: 152, ledgerIndex: 27609612, txs: [] });
  const t = await a.inflow.tick();
  ok('at open+5 with last_epoch 152: primary sends daily V', t?.ran?.submitted && t.ran.op === 'V' && t.ran.why === 'daily' && a.submitted.length === 1, JSON.stringify(t?.ran));
});

await withNow(tNow, async () => {
  let led = 27609611; // first plan sees 11 (before +5); recheck / later reads can advance
  const a = mock({ lastEpoch: 152, ledgerIndex: 27609611, ledgerMut: () => led, txs: [] });
  const t = await a.inflow.tick();
  ok('plan at open+4 does not fire (margin)', !t?.ran && a.submitted.length === 0, JSON.stringify({ skipped: t?.skipped, earliest: t?.earliestVLedger }));
});

await withNow(tNow, async () => {
  // re-read before send: plan sees ready ledger, once/recheck sees it drop back or last_epoch jumps
  let n = 0;
  const a = mock({
    lastEpoch: 152, ledgerIndex: 27609612,
    hookStateMut: () => { n++; return n >= 2 ? 153 : 152; }, // recheck/once sees claimed
    txs: [],
  });
  const t = await a.inflow.tick();
  ok('re-read HookState before send aborts V if last_epoch caught up', !t?.ran?.submitted && a.submitted.length === 0, JSON.stringify({ ran: t?.ran, skipped: t?.skipped, submitted: a.submitted.length }));
});

await withNow(tNow, async () => {
  const daily = hookTx({ op: 'V', dateMs: tNow - 9 * 60_000, ledger: 27621222 });
  const a = mock({ lastEpoch: 153, ledgerIndex: 27621340, txs: [daily], rvn: 54 });
  const t = await a.inflow.tick();
  ok('already claimed + dailyHit at +9 min: follow-up is OP U only', t?.ran?.submitted && t.ran.op === 'U' && t.ran.why === 'follow-up' && a.submitted.length === 1, JSON.stringify(t?.ran));
});

await withNow(tNow, async () => {
  const daily = hookTx({ op: 'V', dateMs: tNow - 9 * 60_000, ledger: 27621222 });
  const a = mock({ hookStateThrow: true, ledgerIndex: 27621340, txs: [daily], rvn: 54 });
  const t = await a.inflow.tick();
  ok('hookstate unread but dailyHit exists: still only U, never a second V', (!t?.ran || t.ran.op === 'U') && a.submitted.every(sg => Buffer.from(sg.tx.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'U'), JSON.stringify({ ran: t?.ran, skipped: t?.skipped, n: a.submitted.length }));
});

await withNow(tNow, async () => {
  const a = mock({ selfId: 18, liveIds: [15, 18, 20], lastEpoch: 152, ledgerIndex: 27609612, txs: [] });
  const t = await a.inflow.tick();
  ok('liveIds rotation delay is kept: id 18 waits one fallback, no fire at epoch open+5', !t?.ran && t?.delay === FALLBACK_MS && a.submitted.length === 0, JSON.stringify({ delay: t?.delay, next: t?.nextAt }));
});

await withNow(tNow, async () => {
  const a = mock({ lastEpoch: 153, ledgerIndex: 27631211, txs: [] }); // one ledger before 154+5, last still 153
  const t = await a.inflow.tick();
  ok('L27631211 (epoch 154 but before +5): no V', !t?.ran && a.submitted.length === 0 && t?.earliestVLedger === 27631212, JSON.stringify({ epoch: t?.epoch, skipped: t?.skipped, earliest: t?.earliestVLedger }));
});

await withNow(tNow, async () => {
  const a = mock({ lastEpoch: 153, ledgerIndex: 27631212, txs: [] });
  const t = await a.inflow.tick();
  ok('L27631212 with last_epoch 153: first V of epoch 154 fires', t?.ran?.op === 'V' && t?.epoch === 154 && a.submitted.length === 1, JSON.stringify({ ran: t?.ran, epoch: t?.epoch }));
  const st = a.inflow.status(tNow);
  ok('status after plan exposes epoch/lastEpoch/nextVLedger', st.epoch === 154 && st.lastEpoch === 153 && st.nextVLedger === 27631212 && st.hookStateOk === true && st.currentLedger === 27631212, JSON.stringify({ epoch: st.epoch, last: st.lastEpoch, next: st.nextVLedger, ok: st.hookStateOk }));
});

await withNow(tNow, async () => {
  const a = mock({ hookStateThrow: true, ledgerIndex: 27621340, lastEpoch: 152, txs: [] });
  await a.inflow.tick();
  const st = a.inflow.status(tNow);
  ok('status lastSkipReason is hookstate unread', st.lastSkipReason === 'hookstate unread' && typeof st.lastSkipAt === 'string' && st.lastSkipAt.endsWith('Z') && typeof st.lastSkipAtKyiv === 'string' && st.lastSkipAtKyiv.endsWith(' Kyiv'), JSON.stringify({ r: st.lastSkipReason, at: st.lastSkipAt, kyiv: st.lastSkipAtKyiv }));
  ok('formatKyiv label uses Europe/Kyiv', formatKyiv(tNow).endsWith(' Kyiv') && formatKyiv(tNow).startsWith('2026-12-03'), formatKyiv(tNow));
});

await withNow(tNow, async () => {
  let reads = 0;
  let fail = true;
  const submitted = [];
  const relayer = { address: 'rNODE', async prepare(tx) { return { tx, hash: 'H' + submitted.length, blob: '00' }; }, async submit(sg) { submitted.push(sg); return { submitted: true, engine_result: 'tesSUCCESS', ok: true, hash: sg.hash }; } };
  const rpc2 = async (method, params) => {
    if (method === 'ledger') return { ledger: { ledger_index: 27609612 } };
    if (method === 'ledger_entry') {
      if (params && params.hook_definition) return {};
      if (params && params.hook_state) {
        reads++;
        if (fail) throw new Error('hookstate down');
        return { node: { HookStateData: '00000098000000000000001E' } }; // last 152
      }
      return {};
    }
    if (method === 'account_info') return { account_data: { Balance: '8000000' } };
    if (method === 'account_lines') return { lines: [] };
    if (method === 'account_tx') return { transactions: [] };
    if (method === 'account_namespace') return { namespace_entries: [] };
    return {};
  };
  const inflow = new RvnInflow({ relayer, rpc: rpc2, selfId: 15, coordOrder: [1,2,3,4,5], liveIds: [15,18,20], minDrops: 3_000_000, log: () => {} });
  await inflow.tick();
  const firstReads = reads;
  const st1 = inflow.status(tNow);
  await inflow.tick(); // must retry, not cache the failure
  const st2 = inflow.status(tNow);
  fail = false;
  await inflow.tick();
  const st3 = inflow.status(tNow);
  ok('hookstate unread is retried every tick (not cached forever)', firstReads >= 1 && reads > firstReads, String({ firstReads, reads }));
  ok('after HookState recovers, hookStateOk is true and a V can be sent', st1.lastSkipReason === 'hookstate unread' && st2.lastSkipReason === 'hookstate unread' && st3.hookStateOk === true && st3.lastEpoch === 152 && submitted.length === 1 && submitted[0].tx.HookParameters[0].HookParameter.HookParameterValue === Buffer.from('V').toString('hex').toUpperCase(), JSON.stringify({ r1: st1.lastSkipReason, ok3: st3.hookStateOk, last: st3.lastEpoch, n: submitted.length }));
  ok('recovered status keeps lastSkipReason+time so the miss is visible in /health', st3.lastSkipReason === 'hookstate unread' && !!st3.lastSkipAt && !!st3.lastSkipAtKyiv, JSON.stringify({ r: st3.lastSkipReason, at: st3.lastSkipAt, kyiv: st3.lastSkipAtKyiv }));
});

console.log(fails ? `FAIL ${fails}/${res.length}` : `OK  ${res.length} tests`);
process.exit(fails ? 1 : 0);
