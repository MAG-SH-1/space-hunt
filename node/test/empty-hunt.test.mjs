// t2360 RT variant of play-7x16 (leader-kill timing): TIMING=old|rt (default rt = node.mjs TIMING_RT), KILL=kill|stop, OUT=dir, RUN=n.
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
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
import { C } from '../game/hunt-core.mjs';
import { MockXahau } from './mock-xahau.mjs';
import { keyLastSid } from '../src/tickets.mjs';
import { PlayerClient } from './player-client.mjs';
import { AdapterPlayer } from './adapter-player.mjs';
import { ParityPlayer } from './adapter-parity.mjs';
import { gameKey, memoryStore } from '../client/game-key.js';
import { ticketTxjson } from '../client/ticket.js';
import WebSocket from 'ws';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(step); } return false; };
const IMPAIR = { latencyMs: Number(process.env.LAT || 30), jitterMs: Number(process.env.JIT || 20), loss: Number(process.env.LOSS || 0.02) };
import { TIMING_RT } from '../src/node.mjs';
import { reservePorts } from './free-ports.mjs';
// t2632: idleDropMs = open-but-silent seat limit (hunt time). Production default 90 s; the scaled FAST runs use IDLE_MS (default 60000 for 'menu' so its 30 s menu pause still keeps the hunt, 8000 for 'menuidle').
const IDLE_MS = Number(process.env.IDLE_MS || ((process.env.EMPTY || 'leave') === 'menuidle' ? 8000 : (process.env.EMPTY === 'menu' ? 60000 : 0)));
const TIMING = { ...(process.env.TIMING === 'old' ? { hbMs: 1000, electMs: 4000, resumeDelayMs: 2000, batchTicks: 4 } : { ...TIMING_RT }), ...(IDLE_MS ? { idleDropMs: IDLE_MS } : {}) };
const KILL = 'kill', OUTDIR = process.env.OUT || '/tmp', RUN = process.env.RUN || '1';
const EMPTY = process.env.EMPTY || 'leave';   // leave | close | menu | menuidle (t2632: silent open sockets -> idle drop -> grace -> end) | do (default DO timings, leave)
const FAST = EMPTY !== 'do' && EMPTY !== 'closedo';
const GAME = { huntMs: Number(process.env.HUNT_MS || (FAST ? 120000 : 240000)), extractMs: 15000, ...(FAST ? { reconnectGraceMs: 2000, resumeGraceMs: 6000, staleMs: 1500 } : {}) };
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL', SID = 31, NET_ID = 21338;
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const N = Number(process.env.NODES || 7), NP = 16, IDS = [...Array(N).keys()], LIVE = IDS.slice(1);   // t2290: 7 nodes, 16 hunters
const players = ravens.slice(34 - NP, 34);   // starmap fixture has 34 docks
const pkeys = players.map(() => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pubHex: 'ED' + k.publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('hex').toUpperCase() }; });
const AD = 3, PAR = 5;   // player 3 = the browser adapter (client/cluster-socket.js, WebCrypto key, view feed) instead of a journal bot
const webKey = await gameKey(players[AD], { store: memoryStore() });
const parKey = await gameKey(players[PAR], { store: memoryStore() });
const mock = await new MockXahau({ poolAddress: POOL, networkId: NET_ID, closeMs: 500, hashSalt: process.env.SALT || 's3' }).listen();
const dir = mkdtempSync(join(tmpdir(), 'play7x16-'));
const base = await reservePorts(7);
const st = new Map(), pubs = new Map(), kids = []; let clients = [], ad = null, par = null;
const SAMP = []; let sampler = null;
const sess = i => { const s = st.get(i); return s && s.sessions.find(x => x.sid === SID); };
try {
  for (let i = 0; i < N; i++) {
    const cf = join(dir, `n${i}.json`);
    writeFileSync(cf, JSON.stringify({ id: i, port: base + i, keyDir: join(dir, 'keys' + i), timing: TIMING, meshHbMs: 1000, impair: IMPAIR, rpc: mock.url, submitUrl: mock.url, poolAddress: POOL, game: GAME, volleyPlanFromSid: process.env.VPJ === '0' ? null : SID, lobbyMs: 9000, ops: { restMs: 1000 }, networkId: NET_ID }));
    const k = fork(new URL('../scripts/run-cluster.mjs', import.meta.url).pathname, [cf], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    k.on('message', m => { if (m.t === 'pub') pubs.set(m.id, m.pub); if (m.t === 'st') st.set(m.id, m); });
    kids.push(k);
  }
  await until(() => pubs.size === N, 10000);
  const roster = [...pubs].map(([id, pub]) => ({ id, pub, port: base + id }));
  mock.setRoster(roster.map(r => ({ keyIndex: r.id, pub: Buffer.from(r.pub, 'hex') })), 3);
  mock.state.set(keyLastSid(), Buffer.from([0, 0, 0, SID - 1]).toString('hex').toUpperCase()); mock.setG(10_400_000n);   // last settled session = 30, G = 10.4 XAH
  kids.forEach(k => k.send({ t: 'go', roster, startDelay: 1500 }));
  const opened = await until(() => mock.session(SID), 20000);
  const oTx = mock.submits.find(x => x.tx.TransactionType === 'Invoke' && Buffer.from(x.tx.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === 'O');
  ok('cluster opened session 31 itself (O: >= 3 node signatures, sid = last + 1, deadline = ledger + 1200)', opened && oTx && mock.session(SID).cap === 16 && Math.abs(mock.session(SID).deadline - mock.ledger - 1200) < 40, opened ? `deadline ${mock.session(SID).deadline} @ledger ${mock.ledger}` : 'not opened');
  if (!opened) { for (const [i, x] of st) console.log('node', i, x.events.join(' | ')); console.log('submits', JSON.stringify(mock.submits.map(x => x.result || x.engine_result || Object.keys(x))), 'calls', mock.calls.slice(-12).join(',')); throw new Error('session not opened'); }
  players.forEach((a, i) => mock.buyTicket(SID, a, i === AD ? webKey.pubHex : i === PAR ? parKey.pubHex : pkeys[i].pubHex)); mock.close();
  const tj = ticketTxjson({ sid: SID, pubHex: webKey.pubHex, pool: POOL }), memoOk = tj.DestinationTag === mock.txs.find(t => t.Account === players[AD]).DestinationTag && tj.Memos[0].Memo.MemoData === mock.txs.find(t => t.Account === players[AD]).Memos[0].Memo.MemoData;
  ok('browser ticket (client/ticket.js) = the Payment the nodes read: tag (1<<29)|sid, memo SHEVR-SESS1|sid|<WebCrypto game key>', memoOk, tj.Memos[0].Memo.MemoData.slice(0, 24) + '...');
  ok(NP + ' tickets sold on the (mock) bank hook, session keys in the ticket memos', mock.session(SID).seats === NP && mock.txs.filter(t => t.Memos && t.Memos.length).length === NP, `bank ${Number(mock.session(SID).bank) / 1e6} XAH`);
  const urls = roster.map(r => `wss://127.0.0.1:${r.port}/play`);
  await until(() => IDS.every(i => st.get(i) && st.get(i).links.length === N - 1), 10000);
  // an intruder without a ticket, and a player with a wrong key: both refused
  const probe = async (address, keyPriv) => new Promise(res => { const ws = new WebSocket(urls[2], { rejectUnauthorized: false }); let out = 'none'; ws.on('message', raw => { const m = JSON.parse(raw); if (m.t === 'hello') { const { sign } = require('node:crypto'); ws.send(JSON.stringify({ t: 'auth', sid: SID, address, fromSeq: 0, sig: sign(null, Buffer.from(`SHEVR-PLAY1|${SID}|${m.node}|${m.nonce}|${address}`), keyPriv).toString('hex') })); } else out = m.t + (m.why ? ':' + m.why : ''); }); ws.on('close', () => res(out)); ws.on('error', () => {}); setTimeout(() => { try { ws.terminate(); } catch {} }, 4000); });
  await until(() => IDS.every(i => sess(i)), 8000);
  const intr = await probe(ravens[0], generateKeyPairSync('ed25519').privateKey), wrong = await probe(players[0], generateKeyPairSync('ed25519').privateKey);
  ok('gateway refuses a wallet without a ticket and a player with the wrong session key', intr === 'error:auth' && wrong === 'error:auth', `${intr} / ${wrong}`);
  players.forEach((a, i) => { if (i !== AD && i !== PAR) clients.push(new PlayerClient({ address: a, key: pkeys[i], sid: SID, urls, starmap: sm, start: i, forge: i === 4 }).start()); });
  ad = new AdapterPlayer({ address: players[AD], key: webKey, urls });
  par = new ParityPlayer({ address: players[PAR], key: parKey, urls });   // no sid: learns it from hello.sessions
  await until(() => clients.every(c => c.st.lobby > 0) && ad.st.statuses.includes('lobby'), 8000);
  ok('browser adapter authenticated with the WebCrypto game key, learned sid from hello, waits in the lobby; join/ticket-request kept local', ad.sock.sid === SID && ad.st.statuses.includes('lobby') && ad.st.controls.includes('ticket-request'), ad.st.statuses.join(','));
  ok('all ' + clients.length + ' bot players connected to random nodes and wait in the lobby (authenticated from the ledger by any node)', clients.every(c => c.st.lobby > 0), clients.map(c => c.st.connects).join(','));
  const closed = await until(() => mock.session(SID) && mock.session(SID).status === 2, 20000);
  await until(() => sess(0) && sess(0).KTx && sess(0).KTx.engine_result, 3000);
  const k0 = sess(0);
  ok('lobby closed by the cluster: >= 3 node K signatures, relayed and validated', closed && k0 && k0.KTx && k0.KTx.engine_result === 'tesSUCCESS', JSON.stringify(k0 && k0.KTx));
  const bonused = await until(() => mock.session(SID) && mock.session(SID).bonus === 10_000_000n, 15000);
  ok('treasure added by the cluster: B = all of G in whole XAH (10 XAH), PRV = 0, G left 0.4 XAH', bonused && mock.G() === 400_000n && mock.session(SID).bank === BigInt(NP * 10 + 10) * 1_000_000n, `bank ${mock.session(SID) && Number(mock.session(SID).bank) / 1e6} G ${Number(mock.G()) / 1e6}`);
  const started = await until(() => IDS.every(i => sess(i) && sess(i).node) && clients.every(c => c.st.welcomes > 0), 20000);
  const cfgs = new Set(IDS.map(i => sess(i) && sess(i).cfgHash));
  ok('all ' + N + ' nodes built the same hunt config from their own ledger view (seed = K ledger hash)', started && cfgs.size === 1, [...cfgs].map(x => x && x.slice(0, 12)).join(','));
  await until(() => ad.st.welcomes > 0 && ad.st.evs > 20, 10000);
  ok('browser adapter: redirected to the leader, live-protocol welcome (cluster:true, you), then live events (ev feed)', ad.st.clusterWelcome && ad.st.nodes.has(0) && ad.st.evs > 20, `evs ${ad.st.evs} types ${[...ad.st.types].slice(0, 8).join(',')}`);
  const fin0 = () => LIVE.concat([0]).every(i => sess(i) && sess(i).node && sess(i).node.finished);
  const tickNow = () => sess(0).node.tick, endTick = (GAME.huntMs + GAME.extractMs) / 50;
  const bank0 = mock.session(SID) && mock.session(SID).bank;
  const mon = { drops: 0 }; const gwDrops = () => st.get(0).gw.drops || 0;
  const waitTick = Number(process.env.WAIT_TICK || 100);
  ok('still mid-hunt at the wait tick (session bank still on the mock)', await until(() => tickNow() >= waitTick, 200000, 250) && tickNow() >= waitTick && bank0 != null, `tick ${tickNow()} want ${waitTick} bank ${bank0}`);
  const t0 = Date.now(), tk0 = tickNow();
  if (EMPTY === 'menu') {
    // everybody closes the tab except the browser adapter, which only opens the menu: socket stays up, no inputs
    clients.forEach(c => c.stop()); par.stop(); clearInterval(ad.timer);
    await sleep(Number(process.env.MENU_MS || 30000));
    ok('menu only: the last player keeps its socket but sends no input for ' + Math.round((Date.now() - t0) / 1000) + ' s (< idle limit ' + Math.round(IDLE_MS / 1000) + ' s, t2632) -> the hunt is NOT ended', !fin0() && sess(0).node.role === 'leader' && sess(0).node.tick > tk0 + 200 && LIVE.every(i => sess(i).node.faulty.length === 0), `finished ${fin0()} tick ${tickNow()} (+${tickNow() - tk0}) gw.drops ${gwDrops()}`);
    ad.timer = setInterval(() => ad.tick(), 250);
    await sleep(2000);
    ok('menu only: closing the menu, the player plays on (still alive, inputs flow)', !fin0(), `finished ${fin0()}`);
    const t1 = Date.now(); ad.sock.send(JSON.stringify({ t: 'leave', final: true }));
    const ended = await until(fin0, 60000, 250);
    ok('menu then leave to lobby: the hunt ends', ended, `ended ${ended} after ${Date.now() - t1} ms`);
  } else {
    const tL = Date.now();
    const smp = setInterval(() => { try { const L = IDS.find(i => sess(i) && sess(i).node && sess(i).node.role === 'leader'); const r = L != null && sess(L).node.world && sess(L).node.world.h && sess(L).node.world.h.room; console.log('SAMPLE t+' + Math.round((Date.now() - tL) / 1000) + 's leader ' + L + ' term ' + (L != null ? sess(L).node.term : '-') + ' tick ' + (L != null ? sess(L).node.tick : '-') + ' peers ' + (r ? r.peers.size : '-') + ' parked ' + (r ? r.parked.size : '-') + ' gwdrops ' + IDS.map(i => (st.get(i).gw.stats && st.get(i).gw.stats.drops) || st.get(i).gw.drops || 0).join('/')); } catch (e) { console.log('SAMPLE err', e.message); } }, 10000);
    if (EMPTY === 'close' || EMPTY === 'closedo') { clients.forEach(c => c.stop()); ad.stop(); par.stop(); }
    else if (EMPTY === 'menuidle') { clients.forEach(c => c.stop()); par.stop(); clearInterval(ad.timer); }   // t2632: the browser adapter keeps its socket open and sends nothing (menu / lost Q leave / sign-out reload)
    else { clients.forEach(c => c.leaveFinal()); ad.sock.send(JSON.stringify({ t: 'leave', final: true })); par.sock.send(JSON.stringify({ t: 'leave', final: true })); await sleep(700); clients.forEach(c => c.stop()); }
    const ended = await until(fin0, Math.max(30000, (GAME.reconnectGraceMs ?? 20000) + (GAME.resumeGraceMs ?? 60000) + 40000), 250);
    clearInterval(smp);
    const dt = Date.now() - tL, ticks = tickNow();
    const lim = FAST ? GAME.reconnectGraceMs + GAME.resumeGraceMs + 6000 + 4000 + (EMPTY === 'menuidle' ? IDLE_MS + 3000 : 0) : 20000 + 60000 + 6000 + 8000;
    ok(`${EMPTY}: all 16 players gone -> the hunt ended on every node ${Math.round(dt / 1000)} s later (DO rule: ${FAST ? 'scaled grace' : '20 s reconnect + 60 s resume'}), not at the hunt end (tick ${ticks} of ${endTick})`, ended && dt <= lim && ticks < endTick - 100, `ended ${ended} dt ${dt} ms limit ${lim} gw.drops ${gwDrops()}`);
  }
  const live = IDS.map(i => sess(i).node), Lid2 = IDS.find(i => sess(i).node.role === 'leader');
  await until(() => sess(Lid2).rTx && !sess(Lid2).rTx.pending, 30000, 250);
  ok('all nodes finished with the same final state hash and R digest, nobody faulty', live.every(n => n.result && n.result.hash === live[0].result.hash && n.result.digest === live[0].result.digest && n.faulty.length === 0), live.map(n => n.result && n.result.hash.slice(0, 8)).join(' '));
  const rTx = sess(Lid2).rTx, paid = mock.paid && mock.paid[SID];
  ok('the bank settled the R Invoke with the nodes\' payout rows (>= 3 sigs)', rTx && rTx.engine_result === 'tesSUCCESS' && JSON.stringify(paid) === JSON.stringify(live[0].result.rows), `rows ${JSON.stringify(paid)}`);
  const sum = (paid || []).reduce((a, r) => a + BigInt(r[1]), 0n), cap = bank0;
  console.log('INFO payout sum', String(sum), 'bank cap', String(cap), 'rows', (paid || []).length, 'ended tick', tickNow());
  ok('money: payouts never exceed the session bank (leftover treasure stays in the bank/pool = the hook\'s remainder)', sum <= BigInt(cap), `paid ${sum} of bank ${cap}`);
  ok('no node faulty, no forged-input fault from the leader\'s _drop op', live.every(n => n.faulty.length === 0));
  // t2632: the lobby then starts the next hunt normally (the cluster opens SID+1 itself after the early settle; no restart, nobody stuck behind the empty session)
  const nextOpen = await until(() => mock.session(SID + 1), 40000, 250);
  ok('next lobby: the cluster opened session ' + (SID + 1) + ' after the early settle (O, cap 16, fresh deadline)', nextOpen && mock.session(SID + 1).cap === 16 && mock.session(SID + 1).deadline > mock.ledger, nextOpen ? `deadline ${mock.session(SID + 1).deadline} @ledger ${mock.ledger}` : 'not opened');
} finally { clients.forEach(c => c.stop()); ad && ad.stop(); par && par.stop(); for (const k of kids) try { k.kill('SIGKILL'); } catch {} mock.stop(); }
const pass = results.filter(x => x.pass).length;
console.log(`\nempty-hunt ${EMPTY}: ${pass}/${results.length} passed`); process.exit(fails ? 1 : 0);
