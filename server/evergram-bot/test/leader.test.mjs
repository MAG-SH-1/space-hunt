import { test } from 'node:test';
import assert from 'node:assert/strict';
import { electLeader, isLeader, touchNode } from '../src/leader.mjs';

test('lowest pubkey among alive in-consensus nodes wins', () => {
  const now = 1_000_000;
  const state = { nodes: {} };
  touchNode(state, 'node-c', now);
  touchNode(state, 'node-a', now);
  touchNode(state, 'node-b', now);
  const e = electLeader(state, now);
  assert.equal(e.leaderPub, 'node-a');
  assert.equal(isLeader('node-a', state, now), true);
  assert.equal(isLeader('node-b', state, now), false);
});

test('stale leader is dropped and next pubkey takes over', () => {
  const now = 1_000_000;
  const state = { nodes: {} };
  touchNode(state, 'node-a', now - 60_000);
  touchNode(state, 'node-b', now);
  const e = electLeader(state, now, 45_000);
  assert.equal(e.leaderPub, 'node-b');
});

test('node not in consensus cannot be leader even if lowest pubkey', () => {
  const now = 1_000_000;
  const state = { nodes: {} };
  touchNode(state, 'node-a', now, { inConsensus: false });
  touchNode(state, 'node-b', now, { inConsensus: true });
  const e = electLeader(state, now);
  assert.equal(e.leaderPub, 'node-b');
});
