import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/bot.mjs';
import { createMockGateway } from '../src/mock-gateway.mjs';
import { emptyQueueState } from '../src/queue.mjs';
import { ALERT_TYPES } from '../src/constants.mjs';
import { assertLiveAllowed } from '../src/safety.mjs';

const captain = 'rTESTCaptain000000000000000000001';
const player = 'rTESTPlayer0000000000000000000001';

function world({ nodes = ['node-a', 'node-b'], registered = [captain, player], now = 5_000_000, heartbeatMs = 3_600_000 } = {}) {
  const gw = createMockGateway({ registered });
  const state = emptyQueueState();
  state.lastHeartbeatAt = now; // tests that are not about heartbeat must not emit one
  const bots = {};
  for (const pub of nodes) {
    bots[pub] = createBot({ state, gateway: gw, myPub: pub, captainAddress: captain, now: () => now, heartbeatMs, log: () => {} });
    bots[pub].touch(now);
  }
  return { gw, state, bots, now };
}

test('only the leader sends; follower is silent', async () => {
  const { gw, bots } = world();
  await gw.connect();
  bots['node-a'].enqueueAlert({ id: 'tech-1', type: ALERT_TYPES.TECH_LOW, to: captain });
  const follow = await bots['node-b'].flush();
  assert.equal(follow.skipped, 'not-leader');
  assert.equal(gw.messages().length, 0);
  const lead = await bots['node-a'].flush();
  assert.equal(lead.sent, 1);
  assert.equal(gw.messages().length, 1);
  assert.match(gw.messages()[0].text, /below 300 XAH/);
});

test('when leader goes stale, the next node sends remaining alerts once', async () => {
  const t0 = 5_000_000;
  const { gw, state, bots } = world({ now: t0 });
  await gw.connect();
  bots['node-a'].enqueueAlert({ id: 'pay-1', type: ALERT_TYPES.PAYOUT_FAIL, to: captain, params: { why: 'тест' } });
  const first = await bots['node-a'].flush(t0);
  assert.equal(first.sent, 1);
  bots['node-a'].enqueueAlert({ id: 'pay-2', type: ALERT_TYPES.PAYMENT_REVIEW, to: captain, params: { why: 'удержание' } });
  // leader a goes silent; b is still fresh
  const t1 = t0 + 60_000;
  bots['node-b'].touch(t1);
  const r = await bots['node-b'].flush(t1);
  assert.equal(r.leaderPub, 'node-b');
  assert.equal(r.sent, 1);
  const idsSent = gw.messages().map((m) => m.text);
  assert.equal(idsSent.length, 2);
  // pay-1 must not be sent twice
  assert.equal(state.alerts['pay-1'].sent, true);
  assert.equal(state.alerts['pay-2'].sent, true);
});

test('unregistered mention is tried then cached; registered mention is sent', async () => {
  const stranger = 'rTESTStranger0000000000000000001';
  const { gw, state, bots } = world({ registered: [captain, player] });
  await gw.connect();
  const first = bots['node-a'].queueMention({ id: 'm-1', from: 'Lexx', channel: 'general', text: 'hi', to: stranger });
  assert.equal(first.duplicate, false);
  const ok = bots['node-a'].queueMention({ id: 'm-2', from: 'Lexx', channel: 'general', text: 'hello there', to: player });
  assert.equal(ok.duplicate, false);
  await bots['node-a'].flush();
  assert.equal(state.alerts['m-1'].skipped, 'no-evergram');
  assert.equal(state.alerts['m-2'].sent, true);
  assert.equal(gw.messages().length, 1);
  assert.equal(gw.messages()[0].to, player);
  assert.match(gw.messages()[0].text, /You were mentioned in Space Hunt chat by Lexx: hello there/);
  const calls = gw.ensureChatCalls();
  const again = bots['node-a'].queueMention({ id: 'm-3', from: 'Lexx', channel: 'general', text: 'again', to: stranger });
  assert.equal(again.reason, 'no-evergram');
  await bots['node-a'].flush();
  assert.equal(gw.ensureChatCalls(), calls); // cached, no second createChat
  assert.equal(gw.messages().length, 1);
});

test('offline recipient is retried and marked sent after coming online (RFC mailbox)', async () => {
  const { gw, bots, state } = world();
  await gw.connect();
  gw.setOffline(captain, true);
  bots['node-a'].enqueueAlert({ id: 'hb-try', type: ALERT_TYPES.CRASH, to: captain, params: { what: 'узел' } });
  await bots['node-a'].flush();
  assert.equal(state.alerts['hb-try'].sent, false);
  assert.equal(state.alerts['hb-try'].lastError, 'offline');
  gw.setOffline(captain, false);
  await bots['node-a'].flush();
  assert.equal(state.alerts['hb-try'].sent, true);
});

test('hourly heartbeat is queued once per UTC hour and only sent by the leader', async () => {
  const t0 = Date.UTC(2026, 10, 20, 10, 0, 0);
  const gw = createMockGateway({ registered: [captain] });
  const state = emptyQueueState();
  const a = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => t0, heartbeatMs: 3_600_000, log: () => {} });
  const b = createBot({ state, gateway: gw, myPub: 'node-b', captainAddress: captain, now: () => t0, heartbeatMs: 3_600_000, log: () => {} });
  a.touch(t0); b.touch(t0);
  await gw.connect();
  await a.flush(t0);
  await b.flush(t0);
  const beats = gw.messages().filter((m) => m.text.includes('is online'));
  assert.equal(beats.length, 1);
  // same hour: no second heartbeat
  await a.flush(t0 + 10_000);
  assert.equal(gw.messages().filter((m) => m.text.includes('is online')).length, 1);
  // next UTC hour: exactly one more, aligned to the hour key not to last send + 3600s
  const tNext = Date.UTC(2026, 10, 20, 11, 0, 0);
  const a2 = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => tNext, heartbeatMs: 3_600_000, log: () => {} });
  a2.touch(tNext);
  await a2.flush(tNext);
  assert.equal(gw.messages().filter((m) => m.text.includes('is online')).length, 2);
  assert.equal(state.lastHeartbeatHour, 'heartbeat-2026112011');
});

test('restart in the same UTC hour does not resend the online report', async () => {
  const t0 = Date.UTC(2026, 10, 20, 10, 17, 0);
  const gw = createMockGateway({ registered: [captain] });
  const state = emptyQueueState();
  state.lastHeartbeatHour = 'heartbeat-2026112010';
  const a = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => t0, log: () => {} });
  a.touch(t0);
  await gw.connect();
  await a.flush(t0);
  assert.equal(gw.messages().filter((m) => m.text.includes('is online')).length, 0);
});

test('gateway-accepted send with no delivery ack is not retried', async () => {
  const gw = createMockGateway({ registered: [captain] });
  const orig = gw.sendMessage;
  gw.sendMessage = async (chatId, text) => {
    const r = await orig(chatId, text);
    return { ...r, accepted: true, delivered: false, acked: false };
  };
  const state = emptyQueueState();
  state.lastHeartbeatAt = 5_000_000;
  const a = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => 5_000_000, log: () => {} });
  a.touch(5_000_000);
  await gw.connect();
  a.enqueueAlert({ id: 'once-1', type: ALERT_TYPES.CRASH, to: captain, params: { what: 'узел' } });
  await a.flush();
  await a.flush();
  assert.equal(state.alerts['once-1'].sent, true);
  assert.equal(gw.messages().length, 1);
});

test('session cancel and tech restored format as planned', async () => {
  const { gw, bots } = world();
  await gw.connect();
  bots['node-a'].enqueueAlert({ id: 'c1', type: ALERT_TYPES.SESSION_CANCEL, to: captain, params: { sid: 6, why: 'пустая сессия' } });
  bots['node-a'].enqueueAlert({ id: 't2', type: ALERT_TYPES.TECH_RESTORED, to: captain });
  await bots['node-a'].flush();
  const texts = gw.messages().map((m) => m.text).join('\n');
  assert.match(texts, /Session 6 was cancelled/);
  assert.match(texts, /has been topped up/);
});

test('live connect and relayer file are refused', () => {
  assert.throws(
    () => assertLiveAllowed({ url: 'wss://evergram.app/api/ws', allowLive: false }),
    (e) => e.code === 'LIVE_REFUSED',
  );
  assert.throws(
    () => assertLiveAllowed({ url: 'mock://x', relayerFile: '/opt/space-hunt/something' }),
    (e) => e.code === 'RELAYER_FILE_FORBIDDEN',
  );
  assert.doesNotThrow(() => assertLiveAllowed({ url: 'wss://evergram.app/api/ws', allowLive: true }));
  assert.doesNotThrow(() => assertLiveAllowed({ url: 'mock://evergram' }));
});
