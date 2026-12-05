import { generateKeyPairSync } from 'node:crypto';
import { Net } from '../src/net.mjs';
import { ClusterNode } from '../src/node.mjs';
import { Clients, makeScript } from '../src/clients.mjs';
import { SignalBus } from '../src/signals.mjs';
import { createWorld, step, stateHash } from '../src/sim.mjs';
import { computePayouts } from '../src/result.mjs';
export const mkKey = () => { const k = generateKeyPairSync('ed25519'); const x = Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url'); return { priv: k.privateKey, pub: Buffer.concat([Buffer.from([0xED]), x]) }; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function until(cond, ms = 5000, step = 5) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (cond()) return true; await sleep(step); } return false; }
export const XAH = 1_000_000;
export function setup({ ticks = 240, verbose = false, timing = {} } = {}) {
  const players = ['01', '02', '03'].map(b => b.repeat(20));
  const playerKeys = Object.fromEntries(players.map(p => [p, mkKey()]));
  const keys = [0, 1, 2, 3, 4].map(() => mkKey());
  const roster = keys.map((k, i) => ({ keyIndex: i, pub: k.pub }));
  const pool = Buffer.alloc(20, 0xAA);
  const hunt = { sid: 101, seed: 4242, players, guardians: 3, ticks, treasure: 5 * XAH, seats: players.map((p, i) => ({ idx: i, address: p })), cap: 35 * XAH,
    pool, poolAddress: 'rshuntDAo3451etRiKw18juAknirjTtsnL', relayer: 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS',
    playerKeys: Object.fromEntries(players.map(p => [p, playerKeys[p].pub])) };
  const script = makeScript(players, ticks);
  const net = new Net({ latency: 2 });
  const clients = new Clients({ sid: hunt.sid, script, keys: playerKeys });
  const sent = []; const signals = new SignalBus({ sink: m => sent.push(m) });
  const T = { tickMs: 3, hbMs: 10, electMs: 80, resumeDelayMs: 100, batchTicks: 4, ...timing };
  const nodes = keys.map((k, i) => new ClusterNode({ id: i, keyIndex: i, key: k, roster, net, ids: [0, 1, 2, 3, 4], hunt, clients, signals, verbose, ...T }));
  // reference: the same script on one machine, no network, no failover
  const ref = createWorld(hunt); for (let t = 0; t < ticks; t++) step(ref, (script[t] || []).map(i => ({ ...i, t })));
  const refRows = computePayouts(ref, hunt.seats, hunt.cap);
  return { nodes, net, clients, signals, sent, hunt, keys, roster, script, ref, refHash: stateHash(ref), refRows };
}
