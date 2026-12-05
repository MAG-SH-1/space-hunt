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
const TIMING = process.env.TIMING === 'old' ? { hbMs: 1000, electMs: 4000, resumeDelayMs: 2000, batchTicks: 4 } : { ...TIMING_RT };
const KILL = process.env.KILL === 'stop' ? 'stop' : 'kill', OUTDIR = process.env.OUT || '/tmp', RUN = process.env.RUN || '1';
const GAME = { huntMs: Number(process.env.HUNT_MS || 45000), extractMs: 15000 };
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
  ok('players were redirected to the leader (node 0) and welcomed there', clients.every(c => c.st.leaders.has(0)) && clients.some(c => c.st.redirects > 0), clients.map(c => `r${c.st.redirects}`).join(' '));
  await until(() => sess(0).node.tick >= (GAME.huntMs / 50) * 0.4, GAME.huntMs);
  const opsBefore = st.get(0).gw.opsIn;
  ok('leader receives signed player inputs; forged ones are dropped at the gateway', opsBefore > 50 && st.get(0).gw.opsRejected > 0, `accepted ${opsBefore}, rejected ${st.get(0).gw.opsRejected}`);
  const deadTick = sess(0).node.tick;
  // --- LOCAL-KILL instrumentation ---
  SAMP.length = 0; sampler = setInterval(() => { const r = { t: Date.now(), nodes: {}, cl: clients.reduce((a, c) => a + c.st.entries, 0), ad: ad.st.evs }; for (const i of IDS) { const s = sess(i); if (s && s.node) r.nodes[i] = [s.node.role, s.node.leader, s.node.term, s.node.tick, s.node.seq, s.node.paused ? 1 : 0, (st.get(i).links || []).length]; } SAMP.push(r); }, 20);
  const pre = JSON.stringify(IDS.map(i => sess(i) && sess(i).node && [i, sess(i).node.role, sess(i).node.leader]));
  const killedAt = Date.now(); kids[0].kill(KILL === 'stop' ? 'SIGSTOP' : 'SIGKILL'); if (KILL === 'stop') setTimeout(() => { try { kids[0].kill('SIGKILL'); } catch {} }, Number(process.env.STOP_MS || 8000)); console.log('KILL_AT', new Date(killedAt).toISOString(), 'kyiv', new Date(killedAt).toLocaleString('en-GB', { timeZone: 'Europe/Kyiv' }), 'mode', KILL, 'timing', JSON.stringify(TIMING), 'pid', kids[0].pid, 'tick', deadTick, 'pre', pre);
  const metrics = () => {   // t2360: failover times from the 20 ms samples (ms after the kill)
    const S = SAMP.filter(r => r.t >= killedAt), preTerm = Math.max(...SAMP.filter(r => r.t < killedAt).flatMap(r => Object.values(r.nodes).map(n => n[2])), 0);
    const e = S.find(r => LIVE.some(i => r.nodes[i] && r.nodes[i][0] === 'leader' && r.nodes[i][2] > preTerm)); if (!e) return null;
    const nl = LIVE.find(i => e.nodes[i] && e.nodes[i][0] === 'leader' && e.nodes[i][2] > preTerm), tk0 = e.nodes[nl][3];
    const tk = S.find(r => r.t >= e.t && r.nodes[nl] && r.nodes[nl][3] > tk0);
    const cl = S.find(r => r.t >= e.t && r.cl > e.cl), adr = S.find(r => r.t >= e.t && r.ad > e.ad);
    let gap = 0, last = null; for (const r of SAMP.filter(r => r.t >= killedAt - 3000)) { if (last && r.cl > last.cl) { gap = Math.max(gap, r.t - (last.lastInc || last.t)); r.lastInc = r.t; } else if (last) r.lastInc = last.lastInc || last.t; else r.lastInc = r.t; last = r; }
    const pausedFirst = S.find(r => LIVE.some(i => r.nodes[i] && r.nodes[i][5] === 1));
    return { mode: KILL, timing: TIMING, newLeader: nl, electedMs: e.t - killedAt, firstTickMs: tk ? tk.t - killedAt : null, journalClientsResumeMs: cl ? cl.t - killedAt : null, adapterResumeMs: adr ? adr.t - killedAt : null, clientMaxGapMs: gap, followersPausedMs: pausedFirst ? pausedFirst.t - killedAt : null, deadTick };
  };
  const elected = await until(() => LIVE.some(i => sess(i).node.role === 'leader'), 15000);
  const L = LIVE.map(i => sess(i)).find(s => s.node.role === 'leader'), Lid = L ? LIVE.find(i => sess(i) === L) : null;
  ok('leader killed mid-hunt, new leader elected', elected && Lid === 1, `dead at tick ${deadTick}, leader ${Lid} after ${Date.now() - killedAt} ms`);
  const evBefore = ad.st.evs;
  const back = await until(() => clients.every(c => c.st.leaders.has(Lid)) && ad.st.nodes.has(Lid), 15000);
  await until(() => ad.st.evs > evBefore + 10, 5000);
  ok('browser adapter reconnected by itself to the new leader (redirect/retry), new welcome, events continue', ad.st.nodes.has(Lid) && ad.st.welcomes >= 2 && ad.st.evs > evBefore + 10, `welcomes ${ad.st.welcomes} statuses ${[...new Set(ad.st.statuses)].join(',')}`);
  ok('all players reconnected to the new leader and kept playing from their last entry', back && clients.every(c => c.st.hashBad === 0), clients.map(c => `${c.st.connects}c/${c.st.entries}e/${c.st.hashBad}bad/L${[...c.st.leaders].join('')}`).join(' ') + ` adapter nodes ${[...ad.st.nodes].join('')} conn ${ad.sock.stats.connects}`);
  const fin = await until(() => LIVE.every(i => sess(i).node.finished) && sess(Lid).rTx && !sess(Lid).rTx.pending, GAME.huntMs + GAME.extractMs + 60000, 250);
  if (!fin) for (const i of LIVE) { const x = sess(i); console.log('DUMP node', i, JSON.stringify({ phase: x.phase, rTx: x.rTx, node: { ...x.node, result: !!x.node.result } }), 'ev', JSON.stringify(st.get(i).events)); }
  const live = LIVE.map(i => sess(i).node);
  ok('hunt finished on the ' + LIVE.length + ' live nodes with the same final state hash and R digest', fin && live.every(n => n.result && n.result.hash === live[0].result.hash && n.result.digest === live[0].result.digest), live.map(n => n.result && n.result.hash.slice(0, 10)).join(' '));
  await until(() => clients.every(c => c.hash === live[0].result.hash), 3000);
  ok("every player's mirror world == the nodes' final state (journal feed verified by hash)", clients.every(c => c.hash === live[0].result.hash), clients.map(c => (c.hash || '').slice(0, 8)).join(' '));
  ok('only followers stepped inputs the players signed (no forged-input faults)', live.every(n => n.faulty.length === 0));
  const adOps = Math.max(...clients.map(c => c.st.opsBy[players[AD]] || 0));
  ok('browser adapter inputs (re-sequenced to the cluster authority, WebCrypto-signed) are in the verified journal; fire-rejected mapped back to main.js seq', adOps > 20 && ad.st.fireRejectedOk >= 1, `journal ops ${adOps}, fire-rejected ${ad.st.fireRejectedOk}`);
  const rTx = sess(Lid).rTx, paid = mock.paid && mock.paid[SID];
  ok('new leader relayed the R Invoke (>= 3 sigs, local sign) and the mock bank settled it with the nodes\' payout rows', rTx && rTx.engine_result === 'tesSUCCESS' && JSON.stringify(paid) === JSON.stringify(live[0].result.rows), `rows ${JSON.stringify(paid)} sigs ${sess(Lid).node.invoke && sess(Lid).node.invoke.sigs}`);
  const subs = mock.submits.map(s => s.tx);
  ok('every submitted tx used the test NetworkID and was signed by a node key (relayer address = node key)', subs.length >= 4 && ['O', 'K', 'B', 'R'].every(op => subs.some(t => Buffer.from(t.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString() === op)) && subs.every(t => t.NetworkID === NET_ID) && subs.every(t => [...st.values()].some(s => s.relayer === t.Account)), subs.map(t => t.TransactionType + ':' + Buffer.from(t.HookParameters[0].HookParameter.HookParameterValue, 'hex').toString()).join(','));
  // ---- t2290 DO-protocol parity (display-only layer + journal-safe volley plan) ----
  await until(() => par.st.payout, 5000);
  const P = par.st;
  ok('parity: welcome carries a REAL volley plan from the node (drawn at the journaled _join), not the client placeholder', P.realPlan >= 1, `real ${P.realPlan} placeholder ${P.placeholderPlan} welcomes ${P.welcomes}`);
  if (process.env.DBG_PEERS) console.log('DBG leader peer PAR', JSON.stringify((sess(Lid).node.peers || []).find(r => r[0] === players[PAR].slice(0, 6))), 'adapter conn', par.sock.conn, 'auth', JSON.stringify(par.sock.auth));
  console.log('INFO fire-rejected (ms after leader kill)', JSON.stringify(P.rejAt.map(t => t - killedAt)), 'log', JSON.stringify(P.rejLog.slice(0, 40)));
  ok('parity: fire works with the plan index (main.js prediction), rejections carry {plan} to resync', P.fires >= 15 && P.fireRejected <= (process.env.VPJ === '0' ? Math.ceil(P.fires * 0.25) : 3) && (P.fireRejected === 0 || P.rejWithPlan === P.fireRejected), `fires ${P.fires} rejected ${P.fireRejected} withPlan ${P.rejWithPlan}${P.killedAt ? ' (ship destroyed ' + Math.round((P.killedAt - killedAt) / 1000) + ' s after the leader kill; no fire after that)' : ''}`);
  ok('parity: clock -> clock-sync (serverTime = tick clock) on the cluster', P.clockSync >= 3, `clock-sync ${P.clockSync}, median rtt ${P.clockRtt.sort((a, b) => a - b)[P.clockRtt.length >> 1]} ms`);
  ok('parity: spend -> spendDenied {why:disabled} like DO', P.spendDenied >= 1);
  ok("parity: 'stats' feed (bank badge: placed/bank = hunt-start treasure, collected, ravens) + periodic 'clock' + 'hull'", P.statsN >= 3 && P.stats && P.stats.bankSource === 'hunt-start' && P.stats.placed > 0 && P.clockN >= 1 && P.hull >= 1,
    P.stats ? `stats ${P.statsN} placed ${P.stats.placed} collected ${P.stats.collected} ravens ${P.stats.ravens} clock ${P.clockN} hull ${P.hull}` : 'no stats');
  const endRows = P.sessionEnd ? P.sessionEnd.payouts : null;
  ok("parity: 'cluster-payout' = session-end payouts = the R rows the bank paid (XAH)", P.payout && endRows && JSON.stringify(P.payout.rows) === JSON.stringify(endRows.map(r => ({ address: r.address, balance: r.balance })))
    && P.payout.rows.reduce((a, r) => a + Math.round(r.balance * 1e6), 0) === (paid || []).reduce((a, r) => a + Number(r[1]), 0), P.payout ? `rows ${P.payout.rows.length} paid ${P.payout.paid} XAH` : 'none');
  await until(() => LIVE.every(i => st.get(i).leaders && st.get(i).leaders.rows.some(r => r.sessions > 0 && r.address !== 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN' && r.name !== 'mag-test')), 5000);
  const lbs = LIVE.map(i => JSON.stringify(st.get(i).leaders.rows.map(r => [r.address, r.unloaded, r.collected, r.lost, r.sessions])));
  const lb = st.get(LIVE[0]).leaders, fresh = lb.rows.filter(r => players.includes(r.address));
  ok('leaders: every live node computed the same table from its own replayed world (no mesh traffic)', new Set(lbs).size === 1, `total ${lb.total}`);
  ok('leaders: DO seed rows kept (MAG first-season row) + this hunt added once per hunter', lb.rows.some(r => r.name === 'MAG' && r.unloaded >= 975) && fresh.length === NP && fresh.every(r => r.sessions === 1),
    `seed ${lb.rows.filter(r => !players.includes(r.address)).length}, hunters ${fresh.length}`);
  ok('leaders: unloaded == paid balance per hunter (floor XAH)', fresh.every(r => r.unloaded === Math.floor((endRows.find(x => x.address === r.address) || { balance: 0 }).balance)), JSON.stringify(fresh.slice(0, 4).map(r => [r.address.slice(0, 6), r.unloaded, r.collected, r.lost])));
  writeFileSync(new URL('./results-play-7x16.json', import.meta.url), JSON.stringify({ fails, impair: IMPAIR, results, parity: { ...par.st, nodes: [...par.st.nodes], clockRtt: undefined }, players: clients.map(c => ({ ...c.st, leaders: [...c.st.leaders] })), nodes: LIVE.map(i => st.get(i)) }, null, 1));
  const next = await until(() => mock.session(SID + 1), 15000);
  ok('after settlement the cluster opened the next session 32 by itself (O)', next && mock.session(SID + 1).status === 1);
  // t2300: session maps on every live node + leaders/maps repair of a node that missed the hunt (node 0 was killed mid-hunt;
  // it comes back as a 'replacement': same key, leaders.json and session-maps.json deleted -> seed only)
  await until(() => LIVE.every(i => st.get(i).maps && st.get(i).maps['S' + SID]), 8000);
  const msh = LIVE.map(i => st.get(i).maps['S' + SID]), mt = LIVE.map(i => JSON.stringify(st.get(i).mapTimes['S' + SID]));
  ok('t2300 session map: all live nodes built the same S' + SID + ' record (sha) with the same close-ledger times', msh.every(x => x && x === msh[0]) && new Set(mt).size === 1 && !JSON.parse(mt[0])[2], msh[0] && msh[0].slice(0, 12) + ' ' + mt[0]);
  const lsh = LIVE.map(i => st.get(i).lsha);
  ok('t2300 leaders: same canonical sha on all live nodes (with S' + SID + ' delta)', new Set(lsh).size === 1 && st.get(LIVE[0]).lsids.includes('S' + SID), lsh[0].slice(0, 12));
  const { rmSync, existsSync: ex, readdirSync: rd } = await import('node:fs');
  ok('t2300: node 0 (killed mid-hunt) has no S' + SID + ' in its leaders file', !ex(join(dir, 'keys0', 'leaders.json')) || !JSON.parse((await import('node:fs')).readFileSync(join(dir, 'keys0', 'leaders.json'), 'utf8')).sids.includes('S' + SID));
  rmSync(join(dir, 'keys0', 'leaders.json'), { force: true }); rmSync(join(dir, 'keys0', 'session-maps.json'), { force: true });
  st.delete(0);
  const kr0 = fork(new URL('../scripts/run-cluster.mjs', import.meta.url).pathname, [join(dir, 'n0.json')], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  kr0.on("message", m => { if (m.t === "st") st.set(m.id, m); }); kids.push(kr0);
  await sleep(500); kr0.send({ t: 'go', roster, startDelay: 1500 });
  const t0 = Date.now();
  const synced = await until(() => st.get(0) && st.get(0).lsha === lsh[0] && st.get(0).maps && st.get(0).maps['S' + SID] === msh[0], 45000, 200);
  ok('t2300 repair: restarted node 0 (seed only) took the majority leaders table and the S' + SID + ' map over the mesh', synced, st.get(0) ? `after ${((Date.now() - t0) / 1000).toFixed(1)} s, sync ${JSON.stringify(st.get(0).sync)}` : 'no state');
  ok('t2300 repair: /api/leaders rows on node 0 == live nodes', st.get(0) && JSON.stringify(st.get(0).leaders.rows.map(r => [r.address, r.unloaded, r.collected, r.lost, r.sessions])) === lbs[0]);
  { const DOK = Object.keys(JSON.parse(readFileSync(new URL('../src/session-maps-seed.json', import.meta.url), 'utf8')).maps);
    const all = [0, ...LIVE].map(i => st.get(i) && st.get(i).maps || {}), ref = JSON.stringify(Object.fromEntries(DOK.map(k => [k, all[1][k]])));
    ok('t2300b: all 7 nodes (incl. restarted node 0) serve the 8 migrated DO maps with the same record shas', DOK.length === 8 && all.every(m => DOK.every(k => /^[0-9a-f]{64}$/.test(m[k] || '')) && JSON.stringify(Object.fromEntries(DOK.map(k => [k, m[k]]))) === ref), 'maps/node ' + all.map(m => Object.keys(m).length).join(',')); }
  ok('t2300 repair: healthy nodes changed nothing (no backups)', LIVE.every(i => !rd(join(dir, 'keys' + i)).some(f => f.includes('.bak-'))));
  const M = metrics(); console.log('FAILOVER', JSON.stringify(M));
  writeFileSync(join(OUTDIR, `rt-${KILL}-${process.env.TIMING || 'rt'}-run${RUN}.json`), JSON.stringify({ metrics: M, fails, results, killedAt, SAMP }));
} finally { clearInterval(sampler); clients.forEach(c => c.stop()); ad && ad.stop(); par && par.stop(); for (const k of kids) try { k.kill('SIGKILL'); } catch {} mock.stop(); }
const pass = results.filter(x => x.pass).length;
console.log(`\nplay-7x16: ${pass}/${results.length} passed`); process.exit(fails ? 1 : 0);
