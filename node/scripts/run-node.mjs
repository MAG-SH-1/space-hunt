// One cluster node process: hunt engine (live rules) + WebSocket/TLS transport + node key from the local key store.
// Local test mode: driven over IPC by test/net-5proc.test.mjs. Production entry is bundle/node-main.mjs (same pieces).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ClusterNode } from '../src/node.mjs';
import { WsNet } from '../src/transport-ws.mjs';
import { makeHuntEngine, JournalClients } from '../src/engine-hunt.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
const require = createRequire(import.meta.url);
const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const key = loadOrCreateNodeKey(cfg.keyDir);
process.send({ t: 'pub', id: cfg.id, pub: key.pubHex });   // only the public key leaves the process
process.on('message', async m => {
  if (m.t !== 'go') return;
  const starmap = require('../game/live/3d/fixtures/starmap-active.json');
  const job = JSON.parse(readFileSync(cfg.job, 'utf8'));
  const roster = m.roster.map(r => ({ keyIndex: r.id, pub: Buffer.from(r.pub, 'hex') }));
  const peers = m.roster.map(r => ({ id: r.id, host: '127.0.0.1', port: r.port, pub: Buffer.from(r.pub, 'hex') }));
  const net = new WsNet({ id: cfg.id, port: cfg.port, host: '127.0.0.1', key, peers, hbMs: cfg.timing.hbMs, impair: cfg.impair });
  await net.listen();
  const hunt = { ...job.hunt, pool: Buffer.from(job.hunt.pool, 'hex') };
  const engine = makeHuntEngine({ starmap });
  const node = new ClusterNode({ id: cfg.id, keyIndex: cfg.id, key, roster, net, ids: m.roster.map(r => r.id), hunt, engine, clients: new JournalClients(job.journal), ...cfg.timing });
  const report = () => process.send({ t: 'st', id: cfg.id, role: node.role, term: node.term, leader: node.leaderId, tick: node.world.tick, seq: node.journal.length, paused: node.world.paused,
    hash: node.world.tick ? engine.hash(node.world) : null, finished: !!node.finished, result: node.result && { digest: node.result.digest, hash: node.result.hash, rows: node.result.rows.map(r => [r[0], String(r[1])]) },
    invoke: node.invoke ? { sigs: node.sigs.size } : null, faulty: [...node.faulty], links: net.connected(), stats: net.stats, events: node.events.slice(-6).map(e => e.slice(1).join(' ')) });
  setInterval(report, 200);
  await new Promise(r => setTimeout(r, m.startDelay || 1500));   // links up
  node.start({ leader: cfg.id === 0 });
});
