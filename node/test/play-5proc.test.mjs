// Phase 3+4 end-to-end (full cluster: no server key): 5 node PROCESSES (WebSocket/TLS mesh, simulated latency/jitter/loss) + a loopback mock Xahau ledger.
//   open    : no session on the ledger -> the cluster opens the next one itself ('O', >= 3 node signatures)
//   tickets : 5 players buy tickets on the (mock) bank hook; each ticket memo carries the player's session key
//   lobby   : players connect to RANDOM nodes over wss /play, are authenticated by every node from the ledger, wait in the lobby
//   close   : the coordinator gathers >= 3 node 'K' signatures, its relayer signs locally and submits to the loopback mock
//   bonus   : after K the cluster moves all of G (whole XAH) into the session treasure ('B', >= 3 signatures)
//   start   : every node builds the hunt config from its own ledger view, cfgHash agreed, players redirected to the leader
//   hunt    : players play (bots on a mirror replayed from the streamed journal), inputs signed and checked by every node
//   failover: the leader process is SIGKILLed mid-hunt; players reconnect to the new leader and continue
//   result  : >= 3 signatures, R Invoke signed by the new leader's relayer, accepted by the mock bank; payouts == nodes' rows
import { fork } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
import { C } from '../game/hunt-core.mjs';
import { MockXahau } from './mock-xahau.mjs';
import { keyLastSid } from '../src/tickets.mjs';
import { PlayerClient } from './player-client.mjs';
import { AdapterPlayer } from './adapter-player.mjs';
import { gameKey, memoryStore } from '../client/game-key.js';
import { ticketTxjson } from '../client/ticket.js';
import WebSocket from 'ws';
import { reservePorts } from './free-ports.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(step); } return false; };
const IMPAIR = { latencyMs: Number(process.env.LAT || 30), jitterMs: Number(process.env.JIT || 20), loss: Number(process.env.LOSS || 0.02) };
const TIMING = { hbMs: 1000, electMs: 4000, resumeDelayMs: 2000, batchTicks: 4 };
const GAME = { huntMs: Number(process.env.HUNT_MS || 45000), extractMs: 15000 };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', SID = 31, NET_ID = 21338;
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const players = ravens.slice(20, 25);
const pkeys = players.map(() => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pubHex: 'ED' + k.publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex').toUpperCase() }; });
const AD = 3;   // player 3 = the browser adapter (client/cluster-socket.js, WebCrypto key, view feed) instead of a journal bot
const webKey = await gameKey(players[AD], { store: memoryStore() });
const mock = await new MockXahau({ poolAddress: POOL, networkId: NET_ID, closeMs: 500, hashSalt: process.env.SALT || 's3' }).listen();
const dir = mkdtempSync(join(tmpdir(), 'play5-'));
const base = await reservePorts(5);
const st = new Map(), pubs = new Map(), kids = []; let clients = [], ad = null;
const sess = i => { const s = st.get(i); return s && s.sessions.find(x => x.sid === SID); };
try {
  for (let i = 0; i < 5; i++) {
    const cf = join(dir, `n${i}.json`);
    writeFileSync(cf, JSON.stringify({ id: i, port: base + i, keyDir: join(dir, 'keys' + i), timing: TIMING, impair: IMPAIR, rpc: mock.url, submitUrl: mock.url, poolAddress: POOL, game: GAME, lobbyMs: 9000, ops: { restMs: 1000 }, networkId: NET_ID }));
    const k = fork(new URL('../scripts/run-cluster.mjs', import.meta.url).pathname, [cf], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    k.on('message', m => { if (m.t === 'pub') pubs.set(m.id, m.pub); if (m.t === 'st') st.set(m.id, m); });
    kids.push(k);
  }
  await until(() => pubs.size === 5, 10000);
  const roster = [...pubs].map(([id, pub]) => ({ id, pub, port: base + id }));
  mock.setRoster(roster.map(r => ({ keyIndex: r.id, pub: Buffer.from(r.pub, 'hex') })), 3);
  mock.state.set(keyLastSid(), Buffer.from([0, 0, 0, SID - 1]).toString('hex').toUpperCase()); mock.setG(10_400_000n);   // last settled session = 30, G = 10.4 XAH
  kids.forEach(k => k.send({ t: 'go', roster, startDelay: 1500 }));
  const opened = await until(() => mock.session(SID), 20000);
  const oTx = mock.submits.find(x => x.tx.TransactionType === 'Invoke' && Buffer.from(x.tx.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'O');
  ok('cluster opened session 31 itself (O: >= 3 node signatures, sid = last + 1, deadline = ledger + 1200)', opened && oTx && mock.session(SID).cap === 16 && Math.abs(mock.session(SID).deadline - mock.ledger - 1200) < 40, opened ? `deadline ${mock.session(SID).deadline} @ledger ${mock.ledger}` : 'not opened');
  if (!opened) { for (const [i, x] of st) console.log('node', i, x.events.join(' | ')); console.log('submits', JSON.stringify(mock.submits.map(x => x.result || x.engine_result || Object.keys(x))), 'calls', mock.calls.slice(-12).join(',')); throw new Error('session not opened'); }
  players.forEach((a, i) => mock.buyTicket(SID, a, i === AD ? webKey.pubHex : pkeys[i].pubHex)); mock.close();
  const tj = ticketTxjson({ sid: SID, pubHex: webKey.pubHex, pool: POOL }), memoOk = tj.DestinationTag === mock.txs.find(t => t.Account === players[AD]).DestinationTag && tj.Memos[0].Memo.MemoData === mock.txs.find(t => t.Account === players[AD]).Memos[0].Memo.MemoData;
  ok('browser ticket (client/ticket.js) = the Payment the nodes read: tag (1<<29)|sid, memo SHEVR-SESS1|sid|<WebCrypto game key>', memoOk, tj.Memos[0].Memo.MemoData.slice(0, 24) + '...');
  ok('5 tickets sold on the (mock) bank hook, session keys in the ticket memos', mock.session(SID).seats === 5 && mock.txs.filter(t => t.Memos && t.Memos.length).length === 5, `bank ${Number(mock.session(SID).bank) / 1e6} XAH`);
  const urls = roster.map(r => `wss://127.0.0.1:${r.port}/play`);
  await until(() => [0, 1, 2, 3, 4].every(i => st.get(i) && st.get(i).links.length === 4), 10000);
  // an intruder without a ticket, and a player with a wrong key: both refused
  const probe = async (address, keyPriv) => new Promise(res => { const ws = new WebSocket(urls[2], { rejectUnauthorized: false }); let out = 'none'; ws.on('message', raw => { const m = JSON.parse(raw); if (m.t === 'hello') { const { sign } = require('node:crypto'); ws.send(JSON.stringify({ t: 'auth', sid: SID, address, fromSeq: 0, sig: sign(null, Buffer.from(`SHEVR-PLAY1|${SID}|${m.node}|${m.nonce}|${address}`), keyPriv).toString('hex') })); } else out = m.t + (m.why ? ':' + m.why : ''); }); ws.on('close', () => res(out)); ws.on('error', () => {}); setTimeout(() => { try { ws.terminate(); } catch {} }, 4000); });
  await until(() => [0, 1, 2, 3, 4].every(i => sess(i)), 8000);
  const intr = await probe(ravens[40], generateKeyPairSync('ed25519').privateKey), wrong = await probe(players[0], generateKeyPairSync('ed25519').privateKey);
  ok('gateway refuses a wallet without a ticket and a player with the wrong session key', intr === 'error:auth' && wrong === 'error:auth', `${intr} / ${wrong}`);
  players.forEach((a, i) => { if (i !== AD) clients.push(new PlayerClient({ address: a, key: pkeys[i], sid: SID, urls, starmap: sm, start: i, forge: i === 4 }).start()); });
  ad = new AdapterPlayer({ address: players[AD], key: webKey, urls });   // no sid: learns it from hello.sessions
  await until(() => clients.every(c => c.st.lobby > 0) && ad.st.statuses.includes('lobby'), 8000);
  ok('browser adapter authenticated with the WebCrypto game key, learned sid from hello, waits in the lobby; join/ticket-request kept local', ad.sock.sid === SID && ad.st.statuses.includes('lobby') && ad.st.controls.includes('ticket-request'), ad.st.statuses.join(','));
  ok('all 5 players connected to random nodes and wait in the lobby (authenticated from the ledger by any node)', clients.every(c => c.st.lobby > 0), clients.map(c => c.st.connects).join(','));
  const closed = await until(() => mock.session(SID) && mock.session(SID).status === 2, 20000);
  await until(() => sess(0) && sess(0).KTx && sess(0).KTx.engine_result, 3000);
  const k0 = sess(0);
  ok('lobby closed by the cluster: >= 3 node K signatures, relayed and validated', closed && k0 && k0.KTx && k0.KTx.engine_result === 'tesSUCCESS', JSON.stringify(k0 && k0.KTx));
  const bonused = await until(() => mock.session(SID) && mock.session(SID).bonus === 10_000_000n, 15000);
  ok('treasure added by the cluster: B = all of G in whole XAH (10 XAH), PRV = 0, G left 0.4 XAH', bonused && mock.G() === 400_000n && mock.session(SID).bank === 60_000_000n, `bank ${mock.session(SID) && Number(mock.session(SID).bank) / 1e6} G ${Number(mock.G()) / 1e6}`);
  const started = await until(() => [0, 1, 2, 3, 4].every(i => sess(i) && sess(i).node) && clients.every(c => c.st.welcomes > 0), 20000);
  const cfgs = new Set([0, 1, 2, 3, 4].map(i => sess(i) && sess(i).cfgHash));
  ok('all 5 nodes built the same hunt config from their own ledger view (seed = K ledger hash)', started && cfgs.size === 1, [...cfgs].map(x => x && x.slice(0, 12)).join(','));
  await until(() => ad.st.welcomes > 0 && ad.st.evs > 20, 10000);
  ok('browser adapter: redirected to the leader, live-protocol welcome (cluster:true, you), then live events (ev feed)', ad.st.clusterWelcome && ad.st.nodes.has(0) && ad.st.evs > 20, `evs ${ad.st.evs} types ${[...ad.st.types].slice(0, 8).join(',')}`);
  ok('players were redirected to the leader (node 0) and welcomed there', clients.every(c => c.st.leaders.has(0)) && clients.some(c => c.st.redirects > 0), clients.map(c => `r${c.st.redirects}`).join(' '));
  await until(() => sess(0).node.tick >= (GAME.huntMs / 50) * 0.4, GAME.huntMs);
  const opsBefore = st.get(0).gw.opsIn;
  ok('leader receives signed player inputs; forged ones are dropped at the gateway', opsBefore > 50 && st.get(0).gw.opsRejected > 0, `accepted ${opsBefore}, rejected ${st.get(0).gw.opsRejected}`);
  const deadTick = sess(0).node.tick; kids[0].kill('SIGKILL'); const killedAt = Date.now();
  const elected = await until(() => [1, 2, 3, 4].some(i => sess(i).node.role === 'leader'), 15000);
  const L = [1, 2, 3, 4].map(i => sess(i)).find(s => s.node.role === 'leader'), Lid = L ? [1, 2, 3, 4].find(i => sess(i) === L) : null;
  ok('leader killed mid-hunt, new leader elected', elected && Lid === 1, `dead at tick ${deadTick}, leader ${Lid} after ${Date.now() - killedAt} ms`);
  const evBefore = ad.st.evs;
  const back = await until(() => clients.every(c => c.st.leaders.has(Lid)) && ad.st.nodes.has(Lid), 15000);
  await until(() => ad.st.evs > evBefore + 10, 5000);
  ok('browser adapter reconnected by itself to the new leader (redirect/retry), new welcome, events continue', ad.st.nodes.has(Lid) && ad.st.welcomes >= 2 && ad.st.evs > evBefore + 10, `welcomes ${ad.st.welcomes} statuses ${[...new Set(ad.st.statuses)].join(',')}`);
  ok('all players reconnected to the new leader and kept playing from their last entry', back && clients.every(c => c.st.hashBad === 0), clients.map(c => `${c.st.connects}c/${c.st.entries}e/${c.st.hashBad}bad/L${[...c.st.leaders].join('')}`).join(' ') + ` adapter nodes ${[...ad.st.nodes].join('')} conn ${ad.sock.stats.connects}`);
  const fin = await until(() => [1, 2, 3, 4].every(i => sess(i).node.finished) && sess(Lid).rTx && !sess(Lid).rTx.pending, GAME.huntMs + GAME.extractMs + 60000, 250);
  const live = [1, 2, 3, 4].map(i => sess(i).node);
  ok('hunt finished on the 4 live nodes with the same final state hash and R digest', fin && live.every(n => n.result && n.result.hash === live[0].result.hash && n.result.digest === live[0].result.digest), live.map(n => n.result && n.result.hash.slice(0, 10)).join(' '));
  await until(() => clients.every(c => c.hash === live[0].result.hash), 3000);
  ok("every player's mirror world == the nodes' final state (journal feed verified by hash)", clients.every(c => c.hash === live[0].result.hash), clients.map(c => (c.hash || '').slice(0, 8)).join(' '));
  ok('only followers stepped inputs the players signed (no forged-input faults)', live.every(n => n.faulty.length === 0));
  const adOps = Math.max(...clients.map(c => c.st.opsBy[players[AD]] || 0));
  ok('browser adapter inputs (re-sequenced to the cluster authority, WebCrypto-signed) are in the verified journal; fire-rejected mapped back to main.js seq', adOps > 20 && ad.st.fireRejectedOk >= 1, `journal ops ${adOps}, fire-rejected ${ad.st.fireRejectedOk}`);
  const rTx = sess(Lid).rTx, paid = mock.paid && mock.paid[SID];
  ok('new leader relayed the R Invoke (>= 3 sigs, local sign) and the mock bank settled it with the nodes\' payout rows', rTx && rTx.engine_result === 'tesSUCCESS' && JSON.stringify(paid) === JSON.stringify(live[0].result.rows), `rows ${JSON.stringify(paid)} sigs ${sess(Lid).node.invoke && sess(Lid).node.invoke.sigs}`);
  const subs = mock.submits.map(s => s.tx);
  ok('every submitted tx used the test NetworkID and was signed by a node key (relayer address = node key)', subs.length >= 4 && ['O', 'K', 'B', 'R'].every(op => subs.some(t => Buffer.from(t.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === op)) && subs.every(t => t.NetworkID === NET_ID) && subs.every(t => [...st.values()].some(s => s.relayer === t.Account)), subs.map(t => t.TransactionType + ':' + Buffer.from(t.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString()).join(','));
  writeFileSync(new URL('./results-play-5proc.json', import.meta.url), JSON.stringify({ fails, impair: IMPAIR, results, players: clients.map(c => ({ ...c.st, leaders: [...c.st.leaders] })), nodes: [1, 2, 3, 4].map(i => st.get(i)) }, null, 1));
  const next = await until(() => mock.session(SID + 1), 15000);
  ok('after settlement the cluster opened the next session 32 by itself (O)', next && mock.session(SID + 1).status === 1);
} finally { clients.forEach(c => c.stop()); ad && ad.stop(); for (const k of kids) try { k.kill('SIGKILL'); } catch {} mock.stop(); }
const pass = results.filter(x => x.pass).length;
console.log(`\nplay-5proc: ${pass}/${results.length} passed`); process.exit(fails ? 1 : 0);
