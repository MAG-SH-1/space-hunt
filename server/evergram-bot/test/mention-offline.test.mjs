import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/bot.mjs';
import { createMockGateway } from '../src/mock-gateway.mjs';
import { emptyQueueState } from '../src/queue.mjs';
import { formatMentions, heartbeatId } from '../src/alerts.mjs';
import { MENTION_COOLDOWN_MS } from '../src/constants.mjs';

const captain = 'rTESTCaptain000000000000000000001';
const p1 = 'rTESTPlayer0000000000000000000001';
const p2 = 'rTESTPlayer0000000000000000000002';
const p3 = 'rTESTPlayer0000000000000000000003';
const p4 = 'rTESTPlayer0000000000000000000004';

function botAt(t, registered) {
  const gw = createMockGateway({ registered });
  const state = emptyQueueState();
  state.lastHeartbeatAt = t;
  const bot = createBot({ state, gateway: gw, myPub: 'node-a', captainAddress: captain, now: () => t, heartbeatMs: 3_600_000, log: () => {} });
  bot.touch(t);
  return { gw, state, bot, t };
}

test('several mentions to the same player coalesce into one message', async () => {
  const t0 = 5_000_000;
  const { gw, state, bot } = botAt(t0, [captain, p1]);
  await gw.connect();
  bot.queueMention({ id: 'a', from: 'Lexx', text: 'one', to: p1, createdAt: t0 });
  bot.queueMention({ id: 'b', from: 'MAG', text: 'two', to: p1, createdAt: t0 + 1 });
  bot.queueMention({ id: 'c', from: 'Lexx', text: 'three', to: p1, createdAt: t0 + 2 });
  const r = await bot.flush(t0);
  assert.equal(r.sent, 1);
  assert.equal(gw.messages().length, 1);
  const text = gw.messages()[0].text;
  assert.match(text, /You were mentioned in Space Hunt chat/);
  assert.match(text, /by Lexx: one/);
  assert.match(text, /by MAG: two/);
  assert.match(text, /by Lexx: three/);
  assert.match(text, /Open spacehunt\.space/);
  assert.equal(state.alerts.a.sent && state.alerts.b.sent && state.alerts.c.sent, true);
});

test('per-player cooldown holds further mentions then sends them together', async () => {
  const t0 = 5_000_000;
  const { gw, state, bot } = botAt(t0, [captain, p1]);
  await gw.connect();
  bot.queueMention({ id: 'a', from: 'Lexx', text: 'first', to: p1 });
  await bot.flush(t0);
  bot.queueMention({ id: 'b', from: 'MAG', text: 'later', to: p1 });
  const mid = await bot.flush(t0 + 60_000);
  assert.equal(mid.sent, 0);
  assert.equal(state.alerts.b.sent, false);
  assert.equal(gw.messages().length, 1);
  const later = await bot.flush(t0 + MENTION_COOLDOWN_MS);
  assert.equal(later.sent, 1);
  assert.equal(state.alerts.b.sent, true);
  assert.equal(gw.messages().length, 2);
  assert.match(gw.messages()[1].text, /by MAG: later/);
});

test('captain receives Russian mention text; others receive English', async () => {
  const t0 = 5_000_000;
  const { gw, bot } = botAt(t0, [captain, p1]);
  await gw.connect();
  bot.queueMention({ id: 'c1', from: 'Lexx', text: 'ping', to: captain });
  bot.queueMention({ id: 'p1', from: 'Lexx', text: 'ping', to: p1 });
  await bot.flush(t0);
  const msgs = gw.messages();
  assert.equal(msgs.length, 2);
  const toCap = msgs.find((m) => m.to === captain).text;
  const toP = msgs.find((m) => m.to === p1).text;
  assert.match(toCap, /Тебя упомянули в чате Space Hunt, написал Lexx: ping/);
  assert.match(toP, /You were mentioned in Space Hunt chat by Lexx: ping/);
});

test('a fourth new chat in the same hour stays queued', async () => {
  const t0 = 5_000_000;
  const { gw, state, bot } = botAt(t0, [captain, p1, p2, p3, p4]);
  await gw.connect();
  for (const [id, to] of [['m1', p1], ['m2', p2], ['m3', p3], ['m4', p4]]) {
    bot.queueMention({ id, from: 'Lexx', text: 'hi', to });
  }
  const r = await bot.flush(t0);
  assert.equal(r.sent, 3);
  assert.equal(gw.messages().length, 3);
  assert.equal(state.alerts.m4.sent, false);
  assert.match(String(state.alerts.m4.lastError || ''), /create-chat-rate-limit/);
  const t1 = t0 + 60 * 60_000;
  state.lastHeartbeatAt = t1; // do not also emit an hourly heartbeat
  state.lastHeartbeatHour = heartbeatId(t1);
  const later = await bot.flush(t1);
  assert.equal(later.sent, 1);
  assert.equal(state.alerts.m4.sent, true);
  assert.equal(gw.messages().length, 4);
});

test('formatMentions coalesces in Russian for MAG', () => {
  const text = formatMentions([
    { params: { from: 'Lexx', text: 'one' } },
    { params: { from: 'Ada', text: 'two' } },
  ], { ru: true });
  assert.match(text, /Тебя упомянули в чате Space Hunt/);
  assert.match(text, /• Lexx: one/);
  assert.match(text, /• Ada: two/);
  assert.match(text, /Открой spacehunt\.space/);
});
