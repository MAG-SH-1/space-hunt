// Phase-3/4 test child: one full node process = mesh (WsNet) + session runner (lobby/tickets/start/hunt/result) + player gateway +
// relayer. Talks to the LOOPBACK mock ledger only (cfg.rpc). Driven over IPC by test/play-5proc.test.mjs.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { WsNet } from '../src/transport-ws.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { SessionManager } from '../src/session.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
import { XahauTickets } from '../src/tickets.mjs';
import { Relayer } from '../src/relayer.mjs';
import { rpcClient } from '../src/xahau.mjs';
import { createClusterLeaders } from '../src/leaders.mjs';   // t2290 test wiring (same as node-main)
import { join } from 'node:path';
import { createSessionMaps, recordFromHunt, stampTimes, recordSha } from '../src/session-maps.mjs';   // t2300 test wiring (same as node-main)
import { LeadersSync } from '../src/leaders-sync.mjs';
import { createLedgerHash, closeMsOf } from '../src/ledger-feeds.mjs';
import { TICK_MS } from '../game/hunt-core.mjs';
const require = createRequire(import.meta.url);
const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const key = loadOrCreateNodeKey(cfg.keyDir);
process.send({ t: 'pub', id: cfg.id, pub: key.pubHex });
process.on('message', async m => {
  if (m.t !== 'go') return;
  const starmap = require('../game/live/3d/fixtures/starmap-active.json');
  const roster = m.roster.map(r => ({ keyIndex: r.id, pub: Buffer.from(r.pub, 'hex') }));
  const peers = m.roster.map(r => ({ id: r.id, host: '127.0.0.1', port: r.port, pub: Buffer.from(r.pub, 'hex') }));
  const net = new WsNet({ id: cfg.id, port: cfg.port, host: '127.0.0.1', key, peers, hbMs: cfg.meshHbMs || cfg.timing.hbMs || 1000, impair: cfg.impair });
  await net.listen();
  const rpc = rpcClient(cfg.rpc);
  const tickets = new XahauTickets({ rpc, poolAddress: cfg.poolAddress });
  const relayer = new Relayer({ key, rpc, submitUrl: cfg.submitUrl || null });
  const mgr = new SessionManager({ id: cfg.id, ids: peers.map(p => p.id), key, roster, net, tickets, relayer, engine: makeHuntEngine({ starmap }),
    timing: cfg.timing, game: cfg.game, lobbyMs: cfg.lobbyMs, ops: cfg.ops, log: process.env.DBG ? (...a) => console.error('[n' + cfg.id + ']', ...a) : () => {}, networkId: cfg.networkId, quorum: cfg.quorum || 3, volleyPlanFromSid: cfg.volleyPlanFromSid ?? null });
  const leaders = createClusterLeaders({ file: join(cfg.keyDir, 'leaders.json'), seed: JSON.parse(readFileSync(new URL('../src/leaders-seed.json', import.meta.url), 'utf8')) });
  const maps = createSessionMaps({ file: join(cfg.keyDir, 'session-maps.json'), seed: (() => { try { return JSON.parse(readFileSync(new URL('../src/session-maps-seed.json', import.meta.url), 'utf8')); } catch { return null; } })() }), lh = createLedgerHash({ rpc });
  mgr.onHuntEnd = (sid, world) => { leaders.recordHunt(sid, world.h);
    const ss = mgr.sessions.get(sid), cl = ss && ss.cfg && ss.cfg.pub ? ss.cfg.pub.ledgerIndex : null, rec = recordFromHunt(sid, world.h, { tickMs: TICK_MS, closeLedger: cl });
    if (rec) closeMsOf(lh, cl).then(ms => { if (!maps.has(rec.session)) maps.record(stampTimes(rec, ms, Date.now())); }); };
  const idle = () => { try { return mgr.summary().phase !== 'hunt'; } catch { return true; } };
  const sync = new LeadersSync({ id: cfg.id, net, leaders, maps, idle, settings: cfg.leadersSync || { everyMs: 5000, bootMs: 1000 } }).attach().start();
  const gw = new PlayerGateway({ mgr, net, urls: Object.fromEntries(m.roster.map(r => [r.id, `wss://127.0.0.1:${r.port}/play`])) });
  const report = () => {
    const ss = [...mgr.sessions.values()].map(s => { const n = s.node; return { sid: s.sid, phase: s.phase, cfgHash: s.cfg && s.cfg.cfgHash, KTx: s.KTx || null, OTx: mgr.openTx || null, BTx: s.BTx || null, rTx: s.rTx || null,
      node: n && { role: n.role, term: n.term, leader: n.leaderId, tick: n.world.tick, seq: n.journal.length, paused: n.world.paused, finished: !!n.finished, faulty: [...n.faulty],
        result: n.result && { digest: n.result.digest, hash: n.result.hash, rows: n.result.rows.map(r => [r[0], String(r[1])]) }, invoke: n.invoke ? { sigs: n.sigs.size } : null, log: process.env.NODE_LOG ? n.events.slice(-14).map(e => [e[0] % 100000, ...e.slice(1)].join(' ')) : undefined, commit: n.commitSeq, peers: process.env.DBG_PEERS && n.world.h ? [...n.world.h.room.peers.values()].map(p => [p.address.slice(0, 6), p.joined ? 1 : 0, p.alive ? 1 : 0, p.hp, p.dead ? 1 : 0, p.role, p.blip || 0, p.authority && p.authority.volleyIndex, p.conn, p.authority && p.authority.epoch, p.authority && p.authority.seq]) : undefined } }; });
    process.send({ t: 'st', id: cfg.id, relayer: relayer.address, links: net.connected(), gw: gw.stats, sessions: ss, leaders: leaders.top(30), lsha: leaders.sha(), lsids: leaders.sids(), sync: sync.health(), maps: maps.summary(), mapTimes: Object.fromEntries([...maps._maps()].map(([k, r]) => [k, [r.huntAt, r.endedAt, !!r.tApprox]])), events: mgr.events.slice(-8).map(e => e.slice(1).join(' ')) });
  };
  setInterval(report, 200);
  await new Promise(r => setTimeout(r, m.startDelay || 1500));
  mgr.start();
});
