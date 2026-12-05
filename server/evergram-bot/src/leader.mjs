import { NODE_ALIVE_MS } from './constants.mjs';

/**
 * Deterministic leader from contract/cluster state:
 * the lexicographically lowest public key among nodes that are
 * alive and in consensus. An isolated node must not send.
 */
export function electLeader(state, now, aliveMs = NODE_ALIVE_MS) {
  const nodes = state?.nodes || {};
  const alive = Object.entries(nodes)
    .filter(([, n]) => n && n.inConsensus !== false && now - Number(n.lastSeen || 0) <= aliveMs)
    .map(([pub, n]) => ({ pub, lastSeen: n.lastSeen }))
    .sort((a, b) => (a.pub < b.pub ? -1 : a.pub > b.pub ? 1 : 0));
  return {
    leaderPub: alive.length ? alive[0].pub : null,
    alivePubs: alive.map((x) => x.pub),
  };
}

export function isLeader(myPub, state, now, aliveMs = NODE_ALIVE_MS) {
  const { leaderPub } = electLeader(state, now, aliveMs);
  return !!myPub && leaderPub === myPub;
}

export function touchNode(state, pub, now, { inConsensus = true } = {}) {
  if (!state.nodes) state.nodes = {};
  state.nodes[pub] = { lastSeen: now, inConsensus: !!inConsensus };
  return state;
}
