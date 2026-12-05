import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyQueueState, enqueue, unsent, markSent } from '../src/queue.mjs';

test('duplicate id is not enqueued twice', () => {
  const s = emptyQueueState();
  const a = enqueue(s, { id: 'x', type: 'tech_low', to: 'rA', text: 'a', createdAt: 1 });
  const b = enqueue(s, { id: 'x', type: 'tech_low', to: 'rA', text: 'a', createdAt: 2 });
  assert.equal(a.duplicate, false);
  assert.equal(b.duplicate, true);
  assert.equal(unsent(s).length, 1);
});

test('markSent removes from unsent; leftover stays for failover', () => {
  const s = emptyQueueState();
  enqueue(s, { id: 'one', type: 't', to: 'rA', text: '1', createdAt: 1 });
  enqueue(s, { id: 'two', type: 't', to: 'rA', text: '2', createdAt: 2 });
  markSent(s, 'one', { at: 3, by: 'node-a' });
  const left = unsent(s);
  assert.deepEqual(left.map((x) => x.id), ['two']);
  assert.equal(s.alerts.one.sentBy, 'node-a');
});
