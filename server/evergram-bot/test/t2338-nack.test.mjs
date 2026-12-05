import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBot, nackBackoffMs } from '../src/bot.mjs';
import { createMockGateway } from '../src/mock-gateway.mjs';
import { emptyQueueState } from '../src/queue.mjs';
import { ALERT_TYPES, NACK_BACKOFF_CAP_MS } from '../src/constants.mjs';
import { heartbeatId, missedHeartbeatId, missedHeartbeatText, kyivHourLabel } from '../src/alerts.mjs';

const captain = 'rTESTCaptain000000000000000000001';

function nackGateway(registered = [captain]) {
  const gw = createMockGateway({ registered });
  const orig = gw.sendMessage;
  gw.sendMessage = async (chatId, text) => {
    const r = await orig(chatId, text);
    return { ...r, accepted: false, delivered: false, acked: true, statusOk: false, statusCode: 'UNKNOWN_ERROR' };
  };
  return gw;
}

test('nack backoff doubles from 5s and caps at 60s', () => {
  assert.equal(nackBackoffMs(1), 5_000);
  assert.equal(nackBackoffMs(2), 10_000);
  assert.equal(nackBackoffMs(3), 20_000);
  assert.equal(nackBackoffMs(4), 40_000);
  assert.equal(nackBackoffMs(5), 60_000);
  assert.equal(nackBackoffMs(8), NACK_BACKOFF_CAP_MS);
});

test('kyiv label for 19:00 UTC in November is 21:00', () => {
  assert.equal(kyivHourLabel('heartbeat-2026113019'), '21:00');
  assert.equal(missedHeartbeatText('heartbeat-2026113019', 'UNKNOWN_ERROR'),
    'Пропущен отчёт 21:00 (причина: UNKNOWN_ERROR)');
});

test('current-hour heartbeat is not dropped after 20 minutes and respects backoff', async () => {
  const t0 = Date.UTC(2026, 10, 30, 19, 0, 5);
  const gw = nackGateway();
  const state = emptyQueueState();
  const bot = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => t0, log: () => {} });
  bot.touch(t0);
  await gw.connect();
  await bot.flush(t0);
  const id = heartbeatId(t0);
  assert.equal(id, 'heartbeat-2026113019');
  assert.equal(state.alerts[id].sent, false);
  assert.equal(state.alerts[id].lastError, 'UNKNOWN_ERROR');
  assert.equal(state.alerts[id].tries, 1);
  assert.equal(state.alerts[id].nextRetryAt, t0 + 5_000);
  assert.equal(gw.messages().length, 1);

  // 1s later: still backing off, no second send
  await bot.flush(t0 + 1_000);
  assert.equal(gw.messages().length, 1);
  assert.equal(state.alerts[id].tries, 1);

  // after 5s: second attempt
  await bot.flush(t0 + 5_000);
  assert.equal(gw.messages().length, 2);
  assert.equal(state.alerts[id].tries, 2);
  assert.equal(state.alerts[id].nextRetryAt, t0 + 5_000 + 10_000);

  // 20+ minutes into the same hour: still pending, not stale-dropped
  const tLate = t0 + 21 * 60_000;
  // jump past backoff
  await bot.flush(tLate);
  assert.equal(state.alerts[id].sent, false);
  assert.equal(state.alerts[id].skipped, null);
  assert.ok(state.alerts[id].tries >= 3);
});

test('reconnect runs after three consecutive heartbeat NACKs', async () => {
  const t0 = Date.UTC(2026, 10, 30, 19, 0, 5);
  const gw = nackGateway();
  const state = emptyQueueState();
  const bot = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => t0, log: () => {} });
  bot.touch(t0);
  await gw.connect();
  await bot.flush(t0);
  await bot.flush(t0 + 5_000);
  assert.equal(gw.reconnectCalls(), 0);
  await bot.flush(t0 + 5_000 + 10_000);
  assert.equal(gw.reconnectCalls(), 1);
  assert.equal(state.alerts[heartbeatId(t0)].tries, 3);
});

test('unsent heartbeat at hour end becomes one late notice, not a stale drop', async () => {
  const t0 = Date.UTC(2026, 10, 30, 19, 0, 5);
  const gw = nackGateway();
  const state = emptyQueueState();
  let now = t0;
  const bot = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => now, log: () => {} });
  bot.touch(t0);
  await gw.connect();
  await bot.flush(t0);
  const oldId = 'heartbeat-2026113019';
  assert.equal(state.alerts[oldId].sent, false);

  // Next UTC hour: switch gateway to success so the late notice and the new heartbeat can send
  const tNext = Date.UTC(2026, 10, 30, 20, 0, 2);
  now = tNext;
  const orig = gw.sendMessage;
  gw.sendMessage = async (chatId, text) => {
    const r = await orig(chatId, text);
    return { ...r, accepted: true, delivered: true, acked: true, statusOk: true, statusCode: 'delivered' };
  };
  const bot2 = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => now, log: () => {} });
  bot2.touch(tNext);
  await bot2.flush(tNext);

  assert.equal(state.alerts[oldId].sent, true);
  assert.equal(state.alerts[oldId].skipped, 'hour-ended');
  const mid = missedHeartbeatId(oldId);
  assert.equal(state.alerts[mid].sent, true);
  assert.match(state.alerts[mid].text, /Пропущен отчёт 21:00 \(причина: UNKNOWN_ERROR\)/);
  assert.equal(state.lastHeartbeatHour, 'heartbeat-2026113020');
  const late = gw.messages().filter((m) => m.text.includes('Пропущен отчёт 21:00'));
  assert.equal(late.length, 1);
  assert.equal(state.alerts['heartbeat-2026113020'].sent, true);
  assert.equal(state.alerts['heartbeat-2026113020'].skipped, null);
  // missed notice is not retried once sent; 22:00 report is not duplicated
  await bot2.flush(tNext + 1_000);
  assert.equal(gw.messages().filter((m) => m.text.includes('Пропущен отчёт 21:00')).length, 1);
  assert.equal(state.alerts['heartbeat-2026113020'].tries, 0);
});

test('other alert types still retry immediately without heartbeat backoff', async () => {
  const t0 = 5_000_000;
  const gw = nackGateway();
  const state = emptyQueueState();
  state.lastHeartbeatAt = t0;
  state.lastHeartbeatHour = heartbeatId(t0);
  const bot = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => t0, log: () => {} });
  bot.touch(t0);
  await gw.connect();
  bot.enqueueAlert({ id: 'crash-1', type: ALERT_TYPES.CRASH, to: captain, params: { what: 'узел' } });
  await bot.flush(t0);
  await bot.flush(t0 + 1_000);
  assert.equal(state.alerts['crash-1'].sent, false);
  assert.equal(state.alerts['crash-1'].tries, 2);
  assert.equal(gw.messages().length, 2);
  assert.equal(gw.reconnectCalls(), 0); // reconnect is heartbeat-only
});
