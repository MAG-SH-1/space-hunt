import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter, canSend, recordSend, canCreateChat, recordCreateChat } from '../src/rate-limit.mjs';

test('send allows 5 per 10 seconds then blocks', () => {
  const lim = createLimiter();
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i++) {
    assert.equal(canSend(lim, t0 + i), true);
    recordSend(lim, t0 + i);
  }
  assert.equal(canSend(lim, t0 + 9), false);
  assert.equal(canSend(lim, t0 + 10_001), true);
});

test('createChat allows 3 per hour', () => {
  const lim = createLimiter();
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) {
    assert.equal(canCreateChat(lim, t0), true);
    recordCreateChat(lim, t0 + i);
  }
  assert.equal(canCreateChat(lim, t0 + 1000), false);
  assert.equal(canCreateChat(lim, t0 + 3_600_001), true);
});
