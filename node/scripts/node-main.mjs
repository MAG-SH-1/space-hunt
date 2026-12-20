// Production entry of one SH+Evr cluster node inside its Evernode instance (spawned by the HotPocket contract, bundle/contract).
// env: SHEVR_KEY_DIR (node key, created by the contract on this host, 0600), SHEVR_CLUSTER (cluster.json from the owner),
//      PORT/HOST (lease gp_tcp_port). One port serves both the node mesh (wss, node-key auth) and GET /health (public facts only).
// Without a cluster.json that lists this node's public key the node stays in standby (health only) — it never joins blind.
import { settingsBrief, settingsView, readEnvelope } from '../src/settings-view.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { WsNet } from '../src/transport-ws.mjs';
import { ClusterNode } from '../src/node.mjs';
import { makeHuntEngine, JournalClients } from '../src/engine-hunt.mjs';
const require = createRequire(import.meta.url);
// t2720 (hash-neutral, log files only; no core / journal / state-hash / network change):
//  (1) hunt-log lines are ALSO appended to HOME/hunt.log (same dir as node.log), rotated at HUNT_LOG_MAX (keeps hunt.log.1), so the leader's
//      join / leave / death / seat lines are not pushed out of the 12 KB `log` window by background chatter. node.log still gets them as before.
//  (2) background repeat lines (cluster keys refused, ops lease DOOMED / not extending / A skip / no activation) are printed once per
//      NOISY_WIN_MS per kind, then once more with the number of suppressed repeats. Nothing else is throttled (hunt-log / session / auth / errors untouched).
import { appendFileSync, statSync, renameSync } from 'node:fs';
const HUNT_LOG = join(process.env.HOME || '/tmp', 'hunt.log'), HUNT_LOG_MAX = 24 * 1024 * 1024, NOISY_WIN_MS = 600_000;
let huntLogN = 0;
const huntTee = line => { try { if ((huntLogN++ % 200) === 0) { try { if (statSync(HUNT_LOG).size > HUNT_LOG_MAX) renameSync(HUNT_LOG, HUNT_LOG + '.1'); } catch {} } appendFileSync(HUNT_LOG, line + '\n'); } catch {} };
const NOISY = [[/^keys cluster keys refused to node (\d+)/, m => 'keys-refused-' + m[1]], [/^ops (lease DOOMED|not extending|A skip|no activation)/, (m, t) => 'ops-' + t.replace(/\d+/g, '#').slice(0, 160)]];
const noisy = new Map();
const quiet = text => {   // true = suppress this line
  for (const [re, kf] of NOISY) { const m = re.exec(text); if (!m) continue; const k = kf(m, text), now = Date.now(), e = noisy.get(k);
    if (!e || now - e.at >= NOISY_WIN_MS) { const sup = e ? e.n : 0; noisy.set(k, { at: now, n: 0 }); return sup ? { sup } : false; }
    e.n++; return true; }
  return false;
};
const log = (...a0) => {
  const a = a0.map(x => typeof x === 'string' && x.includes('token=') ? x.replace(/token=[^&\s"']+/g, 'token=***') : x);   // t2835: /watch carries ?token= (EventSource); never log it
  const noisyText = (a[0] === 'keys' || a[0] === 'ops') ? a.join(' ') : null, q = noisyText === null ? false : quiet(noisyText); if (q === true) return;
  if (q && q.sup) console.log(new Date().toISOString(), '[node]', ...a, '(+' + q.sup + ' repeats suppressed in last ' + (NOISY_WIN_MS / 60000) + ' min)');
  else console.log(new Date().toISOString(), '[node]', ...a);   // unchanged for every other line
  if (a[0] === 'hunt-log' || a[1] === 'hunt-log') huntTee(new Date().toISOString() + ' [node] ' + a.join(' '));   // t2842 zt: logTap is now fed by the gateway's all-node event stream (gw.atap), not by the leader's node.log lines (no double count, no flood-cap gaps)
};
let logTap = null;   // t2842 zt: analytics tapLog (crew stats): gateway event stream of every node + ledger tickets/payouts + hunt-end summaries
const key = loadOrCreateNodeKey(process.env.SHEVR_KEY_DIR);
const port = Number(process.env.PORT || 36525), host = process.env.HOST || '0.0.0.0';
// t1995: the running settings = owner cluster.json OR a majority-signed settings envelope with a higher v (cluster-settings.mjs)
const { loadSettings, verifyEnvelope, writeEnvelope } = await import('../src/cluster-settings.mjs');
const cf = process.env.SHEVR_CLUSTER, sf = process.env.SHEVR_SETTINGS || join(process.env.HOME || '/tmp', 'cluster.signed.json');
const { settings: cluster, from: settingsFrom } = loadSettings(cf, sf);
const POOL = (cluster && cluster.session && cluster.session.poolAddress) || 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const RPC = (cluster && cluster.session && cluster.session.rpc) || 'https://xahau.network';
const OPEN_SALES = false;   // t2124 stage 5: true = the cluster opens ticket sessions itself (autoOpen); cluster.session.openSales overrides
// adopt a valid envelope (checked against the ON-LEDGER roster), then exit: the contract restarts node-main at its next round
async function adopt(env, chain) {
  const v = verifyEnvelope(env, await chain.roster()); if (!v.ok) return 'refused: ' + v.why;
  if (cluster && (v.settings.v || 0) <= (cluster.v || 0)) return 'refused: not newer than v' + (cluster.v || 0);
  writeEnvelope(sf, env); log('settings v' + v.settings.v + ' adopted (' + v.good + ' signatures); restarting');
  setTimeout(() => process.exit(0), 500); return 'adopted v' + v.settings.v;
}
// t2380: a mesh member adopts a new settings envelope (= restart of every node) ONLY while the game is idle (strict: no hunt, no seats,
// no hunters; selfheal-policy sessionIdle). Otherwise the newest envelope waits in memory (catch-up 'lset' re-delivers it after a
// restart) and is adopted at the first idle check (every 15 s). A standby (POST /join) has no game and adopts at once, as before.
const { idleAdopter, sessionIdle } = await import('../src/selfheal-policy.mjs');
let settingsIdle = () => true, idleAdopt = null;
const adoptWhenIdle = (env, chain) => (idleAdopt ||= idleAdopter({ idle: () => settingsIdle(), log: (...a) => log('settings', ...a), adopt: e => adopt(e, chain),
  check: async e => { const v = verifyEnvelope(e, await chain.roster()); if (!v.ok) return { why: v.why }; if (cluster && (v.settings.v || 0) <= (cluster.v || 0)) return { why: 'not newer than v' + (cluster.v || 0) }; return { v: v.settings.v }; } })).offer(env);
const me = cluster && cluster.peers.find(p => String(p.pub).toUpperCase() === key.pubHex);
const health = { pub: key.pubHex, state: me ? 'mesh' : 'standby', id: me ? me.id : null, v: cluster ? cluster.v || 0 : null, settings: settingsFrom, startedAt: new Date().toISOString() };
const settingsEnv = settingsFrom === 'signed' ? readEnvelope(sf) : null, settingsInfo = settingsBrief(cluster, { from: settingsFrom, envelope: settingsEnv });   // t2758: read-only, no secrets
health.settingsInfo = settingsInfo;
let net = null, node = null;
if (!me) {
  const http = await import('node:http');
  const { ledgerChain } = await import('../src/lease-ops.mjs'), { rpcClient } = await import('../src/xahau.mjs');
  const chain = ledgerChain(rpcClient(RPC), POOL);
  // standby -> member: POST /join with a majority-signed settings envelope that lists MY key (anyone may deliver it; only signatures count)
  http.createServer((q, s) => {
    s.setHeader('content-type', 'application/json');
    if (q.method !== 'POST' || q.url !== '/join') return s.end(JSON.stringify(health));
    let body = ''; q.on('data', d => { body += d; if (body.length > 20000) q.destroy(); });
    q.on('end', async () => { let r;
      try { const env = JSON.parse(body); r = !env.settings || !env.settings.peers.some(p => String(p.pub).toUpperCase() === key.pubHex) ? 'refused: my key is not in the settings' : await adopt(env, chain); }
      catch (e) { r = 'error ' + e.message; }
      log('join:', r); s.end(JSON.stringify({ result: r })); });
  }).listen(port, host);
  log('standby: no cluster settings with my public key yet; pub', key.pubHex);
} else {
  const peers = cluster.peers.map(p => ({ id: p.id, host: p.host, port: p.port, pub: Buffer.from(p.pub, 'hex') }));
  // TLS plan option A: per-host CA cert for players' browsers. Paths from env SHEVR_TLS_CERT / SHEVR_TLS_KEY or cluster.json peer
  // tlsCert / tlsKey; the key file is read by the node only, never logged or reported (health shows public cert facts only).
  // t2091 (PLAN §19.3): default = the HOST's own CA cert inside the instance (/contract/cfg/tlscert.pem + tlskey.pem), checked
  // (parses, key matches, valid now, covers me.host) and re-read hourly + on file change (setSecureContext, no restart).
  const { loadHostTls, HostTlsWatcher, HOST_TLS_PATHS, tlsDiag, tlsVerify } = await import('../src/host-tls.mjs');   // t2836: + tlsVerify
  const { originAllowed, originList, applyCors } = await import('../src/web-policy.mjs');
  const { handlePublicApi, apiStats } = await import('../src/public-api.mjs');
  // t2283 (draft): /api/raven-stats — read-only account_tx over the node's own RPC client, pool = rshunt
  const { createRavenStats } = await import('../src/raven-stats.mjs'), { rpcClient: rsRpc } = await import('../src/xahau.mjs');
  const ravenStats = createRavenStats({ rpc: rsRpc((cluster.session && cluster.session.rpc) || RPC), pool: POOL, networkId: (cluster.session && cluster.session.networkId) || 21337,
    network: ((cluster.session && cluster.session.networkId) || 21337) === 21337 ? 'mainnet' : 'testnet' });
  // t2120 stage 2: players (Xaman token auth, profiles + names replicated over the mesh, live licenses / dock names)
  const { XamanAuth } = await import('../src/player-auth.mjs'), { PlayerStore } = await import('../src/player-store.mjs'), { PlayerApi } = await import('../src/player-api.mjs');
  const { dirname } = await import('node:path');
  const plDir = process.env.SHEVR_PLAYERS_DIR || join(process.env.SHEVR_KEY_DIR ? dirname(process.env.SHEVR_KEY_DIR) : (process.env.HOME || '/tmp'), '.shevr-players');
  const players = new PlayerStore({ file: join(plDir, 'players.json'), id: me.id, seed: JSON.parse(readFileSync(new URL('../src/players-seed.json', import.meta.url), 'utf8')), log: (...a) => log(...a) });
  // t2290: live leaderboard (seed = DO table src/leaders-seed.json; each node adds finished cluster hunts from its own replayed world)
  const { createClusterLeaders } = await import('../src/leaders.mjs');
  const leaders = createClusterLeaders({ file: join(plDir, 'leaders.json'), seed: (() => { for (const [f, k] of [['../src/leaders-seed.json', null], ['../src/public-api-snapshot.json', 'leaders']]) try { const j = JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')); return k ? j[k] : j; } catch {} return null; })(),
    names: a => { try { const g = players.get(a); return g && g.name || null; } catch { return null; } } });
  // t2300 (display only): DO pages/APIs on the nodes — session maps, fair-play, tx-feed (comets), ledger, raven-check, dock watch,
  // leaders/maps repair over the mesh. Read-only RPC, no keys, never touches the hunt or the state hash.
  const { createSessionMaps, recordFromHunt, stampTimes } = await import('../src/session-maps.mjs');
  const { createLedgerHash, ledgerIndexOf, closeMsOf, createTxFeed, createFairPlay, createRavenCheck } = await import('../src/ledger-feeds.mjs');
  const { createDockWatch } = await import('../src/dock-watch.mjs'), { LeadersSync } = await import('../src/leaders-sync.mjs'), { createParityApi } = await import('../src/parity-api.mjs');
  const { rpcClient: pRpc } = await import('../src/xahau.mjs'), { TICK_MS, TICKET_PRICE } = await import('../game/hunt-core.mjs'), CZ = require('../game/live/3d/cosmos.js');
  const pcs = cluster.session && typeof cluster.session === 'object' ? cluster.session : {}, pNet = pcs.networkId || 21337, prpc = pRpc(pcs.rpc || RPC, { timeoutMs: 10_000 });
  const sessionMaps = createSessionMaps({ file: join(plDir, 'session-maps.json'), seed: (() => { try { return JSON.parse(readFileSync(new URL('../src/session-maps-seed.json', import.meta.url), 'utf8')); } catch { return null; } })(), log: (...a) => log(...a) });
  const ledgerHash = createLedgerHash({ rpc: prpc });
  const mapWorld = CZ.buildWorld(structuredClone(require('../game/live/3d/fixtures/starmap-active.json')), { seed: 'dock-check' });   // the map the nodes hunt on
  const mapAddrs = new Set(mapWorld.nodes.map(n => n.address)), mapDocks = new Set(mapWorld.nodes.filter(n => CZ.isRaven(mapWorld, n.address)).map(n => n.address));
  const txFeed = cluster.web && cluster.web.txFeed === false ? { since: () => [], status: () => ({ ok: false, off: true }) } : createTxFeed({ rpc: prpc, addrs: () => mapAddrs, log: (...a) => log('tx-feed', ...a) });
  let pMgr = null; const pIdle = () => { try { return !pMgr || pMgr.summary().phase !== 'hunt'; } catch { return true; } };
  settingsIdle = () => { try { return !pMgr || sessionIdle(pMgr.summary()); } catch { return false; } };   // t2380: strict idle for settings adoption (fail closed on error)
  const fairPlay = createFairPlay({ rpc: prpc, pool: POOL, network: pNet === 21337 ? 'mainnet' : 'testnet', networkId: pNet, autonomousSince: () => cluster.autonomousSince || null,   // t2758: signed settings cluster.autonomousSince (ISO UTC)
    gameBank: () => { const q = pMgr && pMgr.summary(); if (!q || q.gameXah == null || !Number.isFinite(Number(q.gameXah))) return null; return { xah: Number(q.gameXah) + (q.phase !== 'idle' && Number.isFinite(Number(q.bankXah)) ? Number(q.bankXah) : 0) }; },   // t2560 bug4: game bank = G + session bank (ledger view)
    rules: () => ({ ticketPriceXah: TICKET_PRICE, lobbyMs: pMgr ? pMgr.lobbyMs : (pcs.lobbyMs || 60000), verifyMs: pMgr ? pMgr.verifyMs : (pcs.verifyMs || 0), huntMs: CZ.HUNT_MS || 1500000, extractMs: CZ.EXTRACT_MS || 60000, jackpotShare: 0.2, jackpotMinPoolXah: 100, reserveXah: 10 }) });
  const dockWatch = createDockWatch({ mapDocks: () => mapDocks, idle: pIdle, log: (...a) => log('docks', ...a) });
  if (!(cluster.web && cluster.web.dockWatch === false)) dockWatch.start();
  // t2835 (captain 00:47): items 2 (one session per wallet), 4 (chat extras), 5 (ops notices: log + file only, NO mail / messages), 6 (staff analytics),
  //   7 (dock names refresh), 8 (/api/starmap with live Vigilance) + 1/3 node routes (extras-api). Display/ops only: never part of hunt-core or the state hash.
  const { AuthSessions } = await import('../src/auth-sessions.mjs'), { CommsExtras } = await import('../src/comms-extras.mjs'), { createOpsAlerts } = await import('../src/ops-alerts.mjs');
  const { createDockNames } = await import('../src/dock-names.mjs'), { createExtrasApi } = await import('../src/extras-api.mjs'), { createClusterAnalytics } = await import('../src/analytics/cluster-analytics.mjs');
  const { maintenanceState } = await import('../src/public-api.mjs'), { rankOf: cmRankOf } = await import('../src/comms-api.mjs'), { STAFF: PL_STAFF } = await import('../src/player-store.mjs');
  const { sign: edSignSc } = await import('node:crypto');   // t2835: signed session-status proof for the Pages worker
  const authSessions = new AuthSessions({ file: join(plDir, 'auth-sessions.json'), id: me.id, log: (...a) => log('auth-sessions', ...a) });
  const opsAlerts = createOpsAlerts({ dir: join(plDir, 'ops'), nodeId: me.id, log: (...a) => log(...a), digestStats: () => { try { const q = pMgr && pMgr.summary(); return q ? { lastSid: q.lastSid || null, phase: q.phase } : null; } catch { return null; } } });
  if (!(cluster.web && cluster.web.opsAlerts === false)) { opsAlerts.start(); process.once('exit', () => { try { opsAlerts.stop(); } catch {} }); }
  const dockNames = createDockNames({ file: join(plDir, 'dock-names.json'), docks: () => [...mapDocks], registry: () => { try { return dockWatch.live().names; } catch { return new Map(); } },
    snapshot: (() => { try { return JSON.parse(readFileSync(new URL('../src/public-api-snapshot.json', import.meta.url), 'utf8')).dockNames || null; } catch { return null; } })(),
    profileNameOf: a => { try { const g = players.get(a); return g && g.name || null; } catch { return null; } }, log: (...a) => log('dock-names', ...a) });
  const curSession = () => { try { const v = pMgr && pMgr.view; return v && v.lastSid && pMgr.sessions.has(v.lastSid) ? pMgr.sessions.get(v.lastSid) : null; } catch { return null; } };
  const curRoom = () => { const s = curSession(); try { return s && s.node && s.node.world && s.node.world.h ? s.node.world.h.room : null; } catch { return null; } };
  const playerApi = new PlayerApi({ auth: new XamanAuth({ appKey: (cluster.web && cluster.web.xamanAppKey) || undefined, shSessionKeys: (cluster.web && Array.isArray(cluster.web.shSessionKeys)) ? cluster.web.shSessionKeys : undefined, log: (...a) => log('auth', ...a) }), store: players, sessions: authSessions, dockNames, log: (...a) => log('players', ...a) });
  const leadersSync = new LeadersSync({ id: me.id, net: { tap: (...a) => net.tap(...a), send: (...a) => net.send(...a), broadcast: (...a) => net.broadcast(...a) }, leaders, maps: sessionMaps, idle: pIdle, settings: cluster.leadersSync, log: (...a) => log('leaders-sync', ...a) });
  const parityApi = createParityApi({ who: q => playerApi.who(q), maps: sessionMaps, fairPlay, txFeed, ledgerHash, ledgerIndexOf, ravenCheck: createRavenCheck({ isDock: a => mapDocks.has(a) }), leaders, dockWatch, sync: leadersSync, log: (...a) => log(...a) });
  // t2124 stage 3: chat (/api/comms/*, /ws/comms) on every node, state replicated over the mesh ('_cm')
  const { CommsStore } = await import('../src/comms-store.mjs'), { CommsApi, CommsTokens } = await import('../src/comms-api.mjs');
  const comms = new CommsStore({ file: join(plDir, 'comms.json'), id: me.id, seed: JSON.parse(readFileSync(new URL('../src/comms-seed.json', import.meta.url), 'utf8')), log: (...a) => log(...a) });
  // t2300c (display only): profile avatars, content-addressed WebP blobs + per-wallet assignment replicated over the mesh ('_av');
  // seed = the one DO avatar (src/avatars-seed/, sha-locked by the build). Kill switch: settings cluster.web.avatars === false.
  const { AvatarStore } = await import('../src/avatar-store.mjs'), { makeAvatar } = await import('../src/avatar-codec.mjs'), { STAFF: AV_STAFF } = await import('../src/player-store.mjs');
  const avatars = cluster.web && cluster.web.avatars === false ? null : new AvatarStore({ dir: join(plDir, 'avatars'), id: me.id, staff: AV_STAFF, log: (...a) => log(...a),
    seed: (() => { try { return JSON.parse(readFileSync(new URL('../src/avatars-seed/avatars-map.json', import.meta.url), 'utf8')); } catch { return null; } })(), seedDir: (await import('node:url')).fileURLToPath(new URL('../src/avatars-seed/', import.meta.url)) });
  const commsExtras = new CommsExtras({ dir: join(plDir, 'comms-extras'), id: me.id, staff: PL_STAFF, raven: a => commsApi.raven(a), pub: a => commsApi.pub(a), ls: a => (comms.cprof.get(a) || {}).ls || 0,
    rankOf: cmRankOf, notify: (t, p) => opsAlerts.notify(t, p), log: (...a) => log('comms-extras', ...a) });
  const commsApi = new CommsApi({ sessions: authSessions, extras: commsExtras, notify: (t, p) => opsAlerts.notify(t, p), avatars, makeAvatar: avatars ? makeAvatar : null, store: comms, tokens: new CommsTokens({ id: me.id, priv: key.priv, roster: cluster.peers.map(p => ({ id: p.id, pub: p.pub })) }), auth: playerApi.auth, players, licenses: () => playerApi.licenses(), log: (...a) => log('comms', ...a) });
  // t2851 zx: node wallets (settings peers / candidates = the roster signer keys) are SERVICE senders: their untagged payments to the bank never enter the staff review queue
  const { addressOfPub: aopZx } = await import('../src/xahau.mjs'), { attachAckSync } = await import('../src/analytics/ack-sync.mjs');
  const nodeWalletAddrs = () => [...(cluster.peers || []), ...(cluster.candidates || [])].map(p => { try { return p && p.pub ? aopZx(String(p.pub)) : null; } catch { return null; } }).filter(Boolean);
  const psProbe = () => { if (!psEnabled || !psCluster || !psCluster.rt) return null; const active = psCluster.rt.sector.activeShips().length; const gd = psCluster.ledgerView && psCluster.ledgerView.view && psCluster.ledgerView.view.gameDrops != null ? Number(psCluster.ledgerView.view.gameDrops) / 1e6 : null; return { active, bankXah: Number.isFinite(gd) ? gd : null }; };
  const clusterAnalytics = cluster.web && cluster.web.analytics === false ? null : createClusterAnalytics({ dir: join(plDir, 'analytics'), sessions: authSessions, summary: () => (huntView ? huntView() : null), room: curRoom, presence: () => commsApi.online(), ps: psProbe,   // t2856 zz + t3043: mesh-wide online & live persistent sector
    nameOf: a => { try { const g = players.get(a); return g && g.name || null; } catch { return null; } }, log: (...a) => log(...a), nodeWallets: nodeWalletAddrs, reviewSince: () => cluster.autonomousSince || null });
  if (clusterAnalytics) { clusterAnalytics.start(); logTap = clusterAnalytics.tapLog;
    // t2842 zt (N2/N3 + backfill): ledger tickets/payouts/refunds from the fair-play pool scan (same scan, its own 60 s cache; ledger facts = same on every node)
    //   and session maps (replicated / repaired over the mesh) -> wallet rows. Read-only. First run 90 s after start, then every 5 min.
    const aSync = async () => { try { await fairPlay(); clusterAnalytics.ledger(fairPlay.records(), me.id); } catch (e) { log('[analytics] ledger sync', e && e.message); }
      try { clusterAnalytics.maps([...sessionMaps._maps().values()], me.id); } catch (e) { log('[analytics] maps sync', e && e.message); } };
    { const t0 = setTimeout(aSync, 90_000); t0.unref && t0.unref(); const t1 = setInterval(aSync, 300_000); t1.unref && t1.unref(); } }
  const extrasApi = createExtrasApi({ rpc: prpc, mapDocks, tempDocks: () => { const s = curSession(); return s && s.cfg && s.cfg.pub && Array.isArray(s.cfg.pub.docks) ? s.cfg.pub.docks : []; },
    auth: playerApi.auth, sessions: authSessions, starmap: require('../game/live/3d/fixtures/starmap-active.json'), live: () => dockWatch.live(), hunt: () => (huntView ? huntView() : null),
    web: () => cluster.web || {}, maintenance: maintenanceState, ticket: { price: TICKET_PRICE, pool: POOL, networkId: pNet, rpc: pcs.rpc || RPC }, analytics: clusterAnalytics, ops: opsAlerts, signer: { id: me.id, pubHex: key.pubHex, sign: b => edSignSc(null, b, key.priv) }, log: (...a) => log('extras', ...a) });
  let gwRef = null;   // late binding: the gateway exists only once the session runner started
  authSessions.on((a, keepSid, endedSid) => { let n = 0; try { if (gwRef) n += gwRef.revokeWallet(a, keepSid) || 0; } catch {} try { n += commsApi.revoke(a, keepSid) || 0; } catch {} try { n += extrasApi.watchers(a, keepSid, endedSid) || 0; } catch {}
    log('auth-sessions', 'revoked older session(s) of', a.slice(0, 6) + '…', 'closed', n); });
  const tcp = process.env.SHEVR_TLS_CERT || me.tlsCert, tkp = process.env.SHEVR_TLS_KEY || me.tlsKey;
  const tlsPaths = tcp && tkp ? [{ cert: tcp, key: tkp }, ...HOST_TLS_PATHS] : HOST_TLS_PATHS;
  const ht = cluster.web && cluster.web.hostTls === false ? { cert: null, publicOk: false, why: 'off' } : loadHostTls({ paths: tlsPaths, host: me.host });
  const tls = ht.cert ? { cert: ht.cert, key: ht.key } : null;
  net = new WsNet({ id: me.id, port, host, key, peers, tls, hbMs: (cluster.timing && cluster.timing.hbMs) || 1000, log: (...a) => log(...a) });
  const origins = originList(cluster.web); net.originOk = o => originAllowed(o, origins);
  await net.listen(); health.tls = { ...net.tlsInfo, publicOk: !!ht.publicOk, why: ht.why || null };
  authSessions.attach(net); commsExtras.attach(net); { const t = setInterval(() => { try { authSessions.tick(); } catch {} try { commsExtras.tick(); } catch {} }, 60_000); t.unref?.(); }   // t2835: '_as' + '_cx' mesh sync
  // t2656: the watcher ALWAYS runs (was: only when a host cert loaded at boot). A node that booted with EACCES / missing / self-signed files picks up
  //   the host's fixed cert by itself (setSecureContext, no restart) - checked every 60 s while not public, hourly once public. tls.diag = stat of the
  //   cert dir/files + process uid (no contents). pubOk(): this node may lead / be a player entry only with a valid CA cert for its host right now.
  const tlsDiagNow = () => { try { return tlsDiag(tlsPaths); } catch (e) { return { error: String(e.message).slice(0, 80) }; } };
  if (!ht.publicOk) health.tls.diag = tlsDiagNow();
  const htw = cluster.web && cluster.web.hostTls === false ? null : new HostTlsWatcher({ server: net.https, host: me.host, paths: tlsPaths, current: ht, checkMs: ht.publicOk ? 3600e3 : 60e3, log: (...a) => log(...a),
    onChange: n => { health.tls = { source: 'provided', ...n.info, publicOk: n.publicOk, why: n.why, reloadedAt: new Date().toISOString(), ...(n.publicOk ? {} : { diag: tlsDiagNow() }) }; log('host tls: publicOk', n.publicOk); } });
  if (htw) { htw.start(); if (!ht.publicOk) { const t = setInterval(() => { if (!health.tls || !health.tls.publicOk) { htw.check(); if (!health.tls.publicOk) health.tls.diag = tlsDiagNow(); } }, 60e3); t.unref?.(); } }
  const pubOkNow = () => { const t = health.tls; if (!t || t.publicOk !== true) return false; const to = Date.parse(t.validTo || ''); return !Number.isFinite(to) || to > Date.now(); };
  let peersBook = null, huntView = null, coreView = null, nodeKeys = null;   // t2836: + nodeKeys
  // persistent sector runtime (local copy). Default OFF: with game.persistentSector !== true nothing below runs and the hunt flow is unchanged.
  let psCluster = null;
  const persistentEnabledSafe = c => !!(c && c.game && c.game.persistentSector === true);
  const psEnabled = persistentEnabledSafe(cluster);
  const psProxy = psEnabled ? new Proxy({}, { get: (_, k) => { const rt = psCluster ? psCluster.rt : null; if (!rt) return undefined; const v = rt[k]; return typeof v === 'function' ? v.bind(rt) : v; }, has: (_, k) => !!(psCluster && psCluster.rt && k in psCluster.rt) }) : null;
  if (psEnabled) log('persistent sector ON (settings game.persistentSector)');
  net.https.on('request', (q, s) => {
    if (applyCors(q, s, origins)) return;
    const path = (q.url || '/').split('?')[0]; s.setHeader('content-type', 'application/json'); s.setHeader('cache-control', 'no-store');
    if (path === '/api/settings') return s.end(JSON.stringify(settingsView(cluster, { from: settingsFrom, envelope: settingsEnv })));   // t2758: running settings, redacted
    if (path === '/api/node-keys') { if (!nodeKeys) { s.writeHead(503); return s.end('{"error":"node-keys not ready","reason":"booting"}'); } return nodeKeys.serve(s, q.url); }   // t2836 (?since=<seq>)
    if (path === '/api/persistent' || path.startsWith('/api/persistent/')) {   // persistent sector (OFF unless settings game.persistentSector === true): read-only state from live psCluster.rt
      if (!psEnabled) { s.writeHead(404); return s.end('{"error":"persistent sector off"}'); }
      if (!psCluster || !psCluster.rt) { s.writeHead(503); return s.end('{"error":"persistent sector starting"}'); }
      const rt = psCluster.rt;
      const u = new URL(q.url, 'http://x'), a = u.searchParams.get('address') || '';
      if (path === '/api/persistent/player') return s.end(JSON.stringify(rt.playerStats(a)));
      const bp = psCluster.bankPlan || null;
      const lid = psCluster.node ? psCluster.node.leaderId : null;
      const gateInfo = pMgr ? pMgr.gateNow() : null;
      const quorumOk = !!(gateInfo && gateInfo.gate && gateInfo.gate.ok) && (net.connected().length + 1 >= (psCluster.quorum || 3));
      const lUrl = lid != null && gwRef && gwRef.urls ? (gwRef.urls[lid] || null) : (gateInfo && gateInfo.nextLeaderUrl || null);
      const bankDrops = psCluster.ledgerView && psCluster.ledgerView.view && psCluster.ledgerView.view.gameDrops != null ? String(psCluster.ledgerView.view.gameDrops) : null;
      return s.end(JSON.stringify({ enabled: true, protocol: 'shevr-persistent-1', salesSid: bp ? bp.salesSid : null, lastSid: bp ? bp.lastSid : null, ledger: bp ? bp.ledger : null, leader: lid, leaderUrl: lUrl, quorumOk, gate: gateInfo ? gateInfo.gate : null, playersOnline: rt.sector.activeShips().length, bankDrops, ...rt.snapshotFor(a), payouts: rt.payouts.toJSON(), protocolStage: psCluster.protocolStage || null, eligible: psCluster.selfEligible(), journalLen: psCluster.node ? psCluster.node.jLen() : rt.journal.length }));
    }
    if (path === '/peers') { if (!peersBook) { s.writeHead(503); return s.end('{"error":"peers not ready"}'); } return s.end(JSON.stringify(peersBook.envelope())); }
    if (path.startsWith('/api/')) return void extrasApi.handle(q, s).then(x => x || (path.startsWith('/api/comms/') ? commsApi.handle(q, s) : parityApi.handle(q, s).then(d => d || playerApi.handle(q, s)))).then(done => { if (!done) handlePublicApi(q, s, { web: cluster.web, hunt: huntView, ravenStats, leaders }); },
      e => { log('api error', e.message); try { if (!s.headersSent) s.writeHead(500); s.end('{"error":"internal"}'); } catch {} });   // t2120 stage 2 first, then stage 1 public reads
    s.end(JSON.stringify({ ...health, api: { ...apiStats(), players: players.info(), auth: playerApi.auth.stats, calls: playerApi.stats, comms: commsApi.info(), analytics: clusterAnalytics ? clusterAnalytics.info() : null, hunt: huntView ? huntView() : null, huntCore: coreView ? (() => { try { return coreView(); } catch (e) { return { error: 'core view' }; } })() : null, parity: { stage: 't2400c5f2b4cwqehrzzps12', maps: sessionMaps.size(), txFeed: txFeed.status(), docks: dockWatch.status(), leadersSync: leadersSync.health(), api: parityApi.stats }, sessions: authSessions.info(), extras: extrasApi.info(), commsExtras: commsExtras.info(), ops: opsAlerts.info(), dockNames: dockNames.info(), analytics: clusterAnalytics ? clusterAnalytics.info() : null }, links: net.connected(), mesh: net.health(), role: node ? node.role : null, term: node ? node.term : null, tick: node ? node.world.tick : null })); });
  if (clusterAnalytics) health.reviewAckSync = attachAckSync({ net, myId: me.id, acks: clusterAnalytics.reviewAcks, log: (...a) => log(...a) }).stats;   // t2851 zx: staff review ticks replicated over the mesh (display only; net exists here)
  { const { attachSettingsCatchup } = await import('../src/settings-catchup.mjs');   // t2123: a member that missed a settings broadcast gets the envelope
    health.settingsCatchup = attachSettingsCatchup({ net, myId: me.id, v: cluster.v || 0, readEnv: () => existsSync(sf) ? JSON.parse(readFileSync(sf, 'utf8')) : null, log: (...a) => log(...a) }).stats; }
  { const { NodeKeys } = await import('../src/node-keys.mjs');   // t2836: signed node-key record (quorum chain from genesis seq 84), GET /api/node-keys
    const { ledgerChain: lcNK } = await import('../src/lease-ops.mjs'), { rpcClient: rcNK } = await import('../src/xahau.mjs'); const nkChain = lcNK(rcNK(RPC, { timeoutMs: 10_000 }), POOL);   // rule B anchor: read-only ledger
    const nkRoster = async () => { const ro = await nkChain.roster(), ct = await nkChain.now(); return { keys: ro.keys.map(k => k.pubHex), M: ro.M, closeMs: (Number(ct) + 946684800) * 1000 }; };
    nodeKeys = new NodeKeys({ net, myId: me.id, key, roster: nkRoster, settings: cluster, file: process.env.SHEVR_KEY_DIR ? process.env.SHEVR_KEY_DIR + '/node-keys.json' : null, log: (...a) => log(...a) }).start();
    Object.defineProperty(health, 'nodeKeys', { enumerable: true, get: () => { try { return nodeKeys.status(); } catch { return null; } } }); }
  leadersSync.attach().start();   // t2300
  comms.attach(net); net.onCommsUpgrade = (q, sk, hd) => commsApi.upgrade(q, sk, hd); if (avatars) { avatars.attach(net); setInterval(() => avatars.tick(), 30_000).unref(); setTimeout(() => avatars.tick(), 9_000).unref(); setInterval(() => avatars.gc(), 3600_000).unref(); }
  setInterval(() => comms.tick(), 30_000).unref(); setTimeout(() => comms.tick(), 7_000).unref(); setInterval(() => commsApi.heartbeat(), 30_000).unref();
  players.attach(net, peers.map(p => p.id)); setInterval(() => players.tick(), 30_000).unref(); setTimeout(() => players.tick(), 5_000).unref();
  log('mesh up as node', me.id, 'peers', peers.length - 1, 'pub', key.pubHex);
  // Phase 3 production path (cluster.json "session"): lobby/tickets/start/hunt/result from the bank hook via READ-ONLY RPC, players
  // on wss://<this node>/play, relayer = this node's key. submitUrl is never set here: this build signs locally and does NOT submit
  // (relayer.mjs refuses mainnet anyway); enabling submission is a separate change that needs the captain's «да».
  // t2124 stage 4: the session runner + wss /play run on every node by default in OBSERVE mode (cluster.session absent):
  // tickets / session keys read from the ledger (read-only), hunts follow the ledger, no game op is proposed, signed or sent, no payouts.
  // cluster.session === false turns it off; a cluster.session object keeps observe unless it says observe:false.
  // t2124 stage 5 (captain t2123s10281): game ops + payouts ON by default. Kill switches: cluster.session.observe=true (follow only),
  //   cluster.session.submit=false (sign, never send), cluster.session=false (runner off); rollback = previous tgz. openSales = autoOpen.
  // t2164: until player cutover «да», default OBSERVE + no game-op submit. cluster.session fields still win if set.
  const csOn = cluster.session === false ? null : { observe: true, submit: false, ...(cluster.session || {}) };
  if (csOn && !process.env.SHEVR_JOB) try {
    const { SessionManager } = await import('../src/session.mjs');
    const { PlayerGateway } = await import('../src/gateway.mjs');
    const { XahauTickets } = await import('../src/tickets.mjs');
    const { Relayer } = await import('../src/relayer.mjs');
    const { rpcClient } = await import('../src/xahau.mjs');
    const cs = csOn, rpcOne = rpcClient(cs.rpc || RPC);
    // t2771 (Lexx 23:14): session poll / tickets reads and the game relayer ledger re-check go through RpcFailover (evr-caps pattern): configured RPC first, then xahau.network, xahau.org
    const { failoverFromUrls: foSess } = await import('../src/evr-caps.mjs'), mainSess = (cs.networkId || 21337) === 21337;
    const sessRpcs = foSess([cs.rpc || RPC, ...(mainSess ? ['https://xahau.network', 'https://xahau.org'] : [])], u => rpcClient(u, { timeoutMs: 10_000 }));
    const rpc = (m, p) => sessRpcs.call(m, p);
    const tickets = new XahauTickets({ rpc, poolAddress: cs.poolAddress || 'rshuntDAo3451etRiKw18juAknirjTtsnL' });
    const signer = new Relayer({ key, rpc, submitUrl: null, log: (...a) => log('relayer', ...a) });
    const { GameRelayer } = await import('../src/game-relayer.mjs');
    const relayer = new GameRelayer({ relayer: signer, tickets, pool: tickets.poolAddress, url: (cs.networkId || 21337) === 21337 ? (['https://xahau.network', 'https://xahau.org'].includes(cs.submitUrl) ? cs.submitUrl : 'https://xahau.network') : (cs.submitUrl || cs.rpc), networkId: cs.networkId || 21337, enabled: () => cs.observe !== true && cs.submit !== false, persistent: persistentEnabledSafe(cluster), rpcs: sessRpcs, submitUrls: mainSess ? ['https://xahau.network', 'https://xahau.org'] : null, log: (...a) => log('game-relayer', ...a) });
    // t1972: automatic node top-up (roster hook v2): roster read from the bank state, balances read-only; cluster.funder.enabled=false turns it off
    let funder = null;
    if (cs.sessionFunder === true && (!cluster.funder || cluster.funder.enabled !== false)) {   // t2124: off by default, the ops funder (lease-ops) does top-ups
      const { NodeFunder, balanceVia, rosterVia } = await import('../src/node-funder.mjs');
      const { BANK_NS } = await import('../src/tickets.mjs');
      const pool = cs.poolAddress || 'rshuntDAo3451etRiKw18juAknirjTtsnL';
      funder = new NodeFunder({ pool, selfPub: key.pubHex, rosterSource: rosterVia(rpc, pool, BANK_NS), balanceOf: balanceVia(rpc), ...(cluster.funder || {}), log: (...a) => log('funder', ...a) });
    }
    const mgr = new SessionManager({ funder, fundMs: (cluster.funder && cluster.funder.everyMs) || 60000, id: me.id, ids: peers.map(p => p.id), key, roster: peers.map(p => ({ keyIndex: p.id, pub: p.pub })), net, tickets, relayer,
      engine: makeHuntEngine({ starmap: require('../game/live/3d/fixtures/starmap-active.json') }), timing: cluster.timing || {}, game: cs.game || {}, lobbyMs: cs.lobbyMs || 60000, verifyMs: Number.isInteger(cs.verifyMs) && cs.verifyMs >= 0 && cs.verifyMs <= 120000 ? cs.verifyMs : 0, lobbyFrom: cs.lobbyFrom === 'firstTicket' ? 'firstTicket' : 'open', volleyPlanFromSid: Number.isInteger(cs.volleyPlanFromSid) && cs.volleyPlanFromSid > 0 ? cs.volleyPlanFromSid : null, ops: cs.ops || {}, lead: cs.lead || {}, pubOk: pubOkNow, tlsTo: () => (health.tls && health.tls.publicOk && health.tls.validTo) || null, persistentMode: psEnabled, autoOpen: !psEnabled && cs.observe !== true && (cs.openSales === true || OPEN_SALES), openUntilSid: Number.isInteger(cs.openSalesUntilSid) ? cs.openSalesUntilSid : null, keyIndex: null, slotOf: () => null, rTries: 6, rWaitMs: 90_000, resendMs: 60_000, observe: cs.observe === true, pollMs: cs.pollMs || (cs.observe === true ? 5000 : 2000), networkId: cs.networkId || 21337, log: (...a) => log('session', ...a) });
    mgr.mapDocks = mapDocks;   // t2835: docks of the frozen cluster map; payers outside it are checked for a ledger raven licence (dock-proof.mjs)
    mgr.onHuntEnd = (sid, world) => { if (world && world.h && leaders.recordHunt(sid, world.h)) log('leaders: hunt', sid, 'counted');   // t2290
      if (clusterAnalytics) clusterAnalytics.huntEnd(sid, world, me.id);   // t2842 zt: per-wallet end summary (survived/unloaded/collected) on every node, read-only
      try { const ss = mgr.sessions.get(sid), cl = ss && ss.cfg && ss.cfg.pub ? ss.cfg.pub.ledgerIndex : null;   // t2300: session map (display only)
        const rec = world && world.h ? recordFromHunt(sid, world.h, { tickMs: TICK_MS, closeLedger: cl, profileNameOf: a => { try { const g = players.get(a); return g && g.name || null; } catch { return null; } } }) : null;
        if (rec && !sessionMaps.has(rec.session)) (cl ? closeMsOf(ledgerHash, cl) : Promise.resolve(null)).then(ms => { if (!sessionMaps.has(rec.session) && sessionMaps.record(stampTimes(rec, ms, Date.now()))) log('session map', rec.session, 'saved'); }, () => {});
      } catch (e) { log('session map error', e.message); } };
    pMgr = mgr;
    if (persistentEnabledSafe(cluster)) {
      try {
        const { PersistentCluster } = await import('../src/persistent-cluster.mjs');
        const { PerExitPayouts } = await import('../src/persistent-payout.mjs');
        const { accountIdOf } = await import('../src/xahau.mjs');
        const poolAddr = cs.poolAddress || POOL;
        mgr.psChannel = null;
        const poolBuf = accountIdOf(poolAddr);
        psCluster = new PersistentCluster({ id: me.id, ids: peers.map(p => p.id), key, keyIndex: null, slotOf: () => null, roster: peers.map(p => ({ keyIndex: p.id, pub: p.pub })), quorum: 3, mesh: net,
          onEvent: clusterAnalytics ? ev => clusterAnalytics.psEvent(ev) : null,
          starmap: require('../game/live/3d/fixtures/starmap-active.json'), cfg: (cluster.game && cluster.game.persistent) || {}, leaders,
          payouts: new PerExitPayouts({ pool: poolBuf, poolAddress: poolAddr, relayer: relayer.address, networkId: cs.networkId || 21337 }),
          tickets, relayer, pool: poolBuf, poolAddress: poolAddr, networkId: cs.networkId || 21337, observe: cs.observe === true,
          isEligiblePeer: peerId => mgr.eligible(peerId),
          isSelfEligible: () => mgr.eligible(me.id) && mgr.ledgerHealthy(),
          fromSid: (cluster.game && cluster.game.persistent && cluster.game.persistent.fromSid) || null, lookback: (cluster.game && cluster.game.persistent && cluster.game.persistent.lookback) || undefined,
          timing: cluster.timing || {}, dir: plDir, log: (...a) => log('persistent', ...a) });
        mgr.psChannel = psCluster;
        psCluster.start();
        log('persistent cluster started', JSON.stringify(psCluster.status()));
      } catch (e) { psCluster = null; log('persistent cluster start error', e.message); }
    }
    const gw = new PlayerGateway({ persistent: psProxy, mgr, net, log: (...a) => log(...a), urls: Object.fromEntries(cluster.peers.map(p => [p.id, p.playUrl || `wss://${p.host}:${p.port}/play`])) });
    mgr.presence = () => gw.presence(); mgr.urls = gw.urls;
    if (psCluster) { const psb = setInterval(() => { try { gw.psBroadcast(); } catch (e) { log('persistent broadcast error', e.message); } }, 200); psb.unref?.(); }
    if (psCluster) { gw.psCluster = psCluster; psCluster.onPayout = m => gw.psPayoutNotice(m); }
    gw.auth = playerApi.auth; gw.sessions = authSessions; gwRef = gw;   // t2835 item 2: /play auth frame may carry the sh-session token; revoked -> close 4011
    if (clusterAnalytics) gw.atap = a => { if (logTap) logTap(a); };   // t2842 zt N1/N3: core events of every node -> analytics (never node.log)
    try { Object.defineProperty(health, 'lead', { enumerable: true, configurable: true, get: () => { try { return mgr.leadHealth(); } catch (e) { return { error: String(e.message).slice(0, 80) }; } } }); } catch {}
    try { Object.defineProperty(health, 'rpc', { enumerable: true, configurable: true, get: () => { try { const ok = mgr.ledgerHealthy(); return { ok, ledger: mgr.view && Number.isInteger(mgr.view.ledger) ? mgr.view.ledger : null, why: ok ? null : 'ledger stale or null' }; } catch (e) { return { ok: false, ledger: null, why: String(e.message).slice(0, 80) }; } } }); } catch {}   // t3040 Item 3   // t2656 /health.lead   // t2656: live player sockets per sid -> lead gossip (presence gate)
    // ledger roster -> my slot + every node's slot (by public key) + KM; refreshed every 60 s; until loaded this node signs nothing
    const { ledgerChain } = await import('../src/lease-ops.mjs'); const chainR = ledgerChain(rpc, tickets.poolAddress);
    const slots = async () => { try { const r = await chainR.roster(), bySlot = new Map(r.keys.map(k => [String(k.pubHex).toUpperCase(), k.slot]));
      const idSlot = new Map(cluster.peers.map(p => [p.id, bySlot.has(String(p.pub).toUpperCase()) ? bySlot.get(String(p.pub).toUpperCase()) : null]));
      const slotCfg = { keyIndex: idSlot.get(me.id) ?? null, slotOf: id => idSlot.has(id) ? idSlot.get(id) : null, roster: r.keys.map(k => ({ keyIndex: k.slot, pub: Buffer.from(k.pubHex, 'hex') })), quorum: Math.max(3, Number(r.M) || 3) };
      mgr.setSlots(slotCfg);
      if (psCluster) psCluster.setSlots(slotCfg);
      health.slots = { mine: idSlot.get(me.id) ?? null, M: r.M, at: new Date().toISOString() }; } catch (e) { health.slots = { ...(health.slots || {}), error: String(e.message).slice(0, 120) }; } };
    await slots(); setInterval(slots, 60_000).unref();
    mgr.start(); huntView = () => mgr.summary(); coreView = () => ({ gates: { lobbyMs: mgr.lobbyMs, verifyMs: mgr.verifyMs, lobbyFrom: mgr.lobbyFrom, volleyPlanFromSid: mgr.volleyPlanFromSid }, ...(mgr.coreSummary() || {}) });   // t2283 observability
    health.play = gw.stats; health.gameRelayer = relayer.stats;
    // persistent ledger scan: background only, AFTER mgr.start()/huntView/health.play; inFlight guard, no overlap
    if (psCluster) { let psScanInFlight = false;
      const scan = async () => { if (psScanInFlight) return; psScanInFlight = true;
        try { await psCluster.syncLedger(); } catch (e) { log('persistent ledger scan error', e.message); } finally { psScanInFlight = false; } };
      void scan(); const pst = setInterval(scan, 4000); pst.unref?.(); }
    log('session runner on', cs.observe === true ? '(OBSERVE: no game ops, no payouts)' : '(GAME OPS + PAYOUTS ON, sales ' + (mgr.autoOpen ? 'open' + (mgr.openUntilSid != null ? ' until S' + mgr.openUntilSid : '') : 'paused') + ')', 'relayer', relayer.address);
    if (cluster.notice && cluster.notice.enabled !== false && cluster.notice.url) {
      const { NoticeSender, RosterWatcher, rosterNoticeBody } = await import('../src/notice.mjs');
      const ns = new NoticeSender({ key, keyIndex: me.id, url: cluster.notice.url, isLeader: () => mgr.isCoord(), log: (...a) => log('notice', ...a) });
      new RosterWatcher({ rpc, pool: tickets.poolAddress, to: cluster.notice.to, onSignal: ev => ns.send(rosterNoticeBody(ev)), log: (...a) => log('notice', ...a) }).start();
    }
  } catch (e) { health.session = { error: String(e && e.message || e).slice(0, 200) }; log('session runner failed to start', e && e.message); }
  // t1994/t1995: cluster lease + roster + settings ops by node majority (lease-ops.mjs). Off unless cluster.ops.enabled === true.
  // Relayer keeps its guards: mainnet submission refused in this build (needs the captain's «da» and a separate change).
  if (cluster.ops && cluster.ops.enabled === true && !process.env.SHEVR_JOB) {
    const { LeaseOps, ledgerChain } = await import('../src/lease-ops.mjs');
    const { Relayer } = await import('../src/relayer.mjs'), { rpcClient } = await import('../src/xahau.mjs');
    const http = await import('node:http'), https = await import('node:https');
    const rpc = rpcClient(RPC), chain = ledgerChain(rpc, POOL);
    const req = (mod, opt, body) => new Promise((res, rej) => { const r = mod.request({ ...opt, timeout: 5000, rejectUnauthorized: false }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }); r.on('error', rej); r.on('timeout', () => r.destroy(new Error('timeout'))); if (body) r.write(body); r.end(); });
    const probe = async (h, p) => { try { return await req(http, { host: h, port: p, path: '/health' }); } catch { return req(https, { host: h, port: p, path: '/health' }); } };
    const push = (h, p, env) => req(http, { host: h, port: p, path: '/join', method: 'POST', headers: { 'content-type': 'application/json' } }, JSON.stringify(env));
    // t2197: every member re-delivers the signed settings to a STANDBY node that the settings already list (known host:port only), until it joins
    { const { StandbyPush } = await import('../src/standby-push.mjs');
      health.standbyPush = new StandbyPush({ selfId: me.id, getEnv: () => existsSync(sf) ? JSON.parse(readFileSync(sf, 'utf8')) : null, live: () => [me.id, ...net.connected()],
        probe, push, everyMs: 30_000, staggerMs: 10_000, resendMs: 3 * 60_000, log: (...a) => log(...a) }).start().stats; }   // t2228: 90 s / 25 s / 8 min -> 30 s / 10 s / 3 min
    // t1998u option A: cluster-only keys (owner upload key + cluster MessageKey) next to the node key dir, 0600; shared only with roster nodes
    const { SecretsSync } = await import('../src/cluster-secrets.mjs');
    const { pickHostVia, hotpocketAdapter } = await import('../src/autolease.mjs');
    const { HostPicker, fetchHosts } = await import('../picker/host-picker.mjs');
    const { dirname } = await import('node:path');
    const peersPub = cluster.peers.map(p => ({ id: p.id, pub: p.pub }));
    const secrets = new SecretsSync({ id: me.id, key, keyDir: process.env.SHEVR_KEY_DIR, net, peers: peersPub, ops: cluster.ops, roster: () => chain.roster(), log: (...a) => log('keys', ...a) });
    const picker = new HostPicker({ hardCap: cluster.ops.hardCap || 0.011 });
    const pickHost = async (o = {}) => { const t = await chain.table(); const { addressOfId } = await import('../src/xahau.mjs');   // t2147: o = { leasedBrands, penalty }
      return pickHostVia({ fetchHosts: () => fetchHosts({ evernodeApp: cluster.ops.hostsUrl || 'https://evernode.app/api/hosts' }), picker, chain,
        leasedHosts: t.map(r => addressOfId(Buffer.from(r.host20, 'hex'))), leasedCountries: t.map(r => r.country), exclude: cluster.ops.excludeHosts || [], leasedBrands: o.leasedBrands || [], penalty: o.penalty || null }); };
    // t2015u (captain «да»: nodes submit to mainnet): this node's own wallet submits ONLY lease extends (E) and its own top-up (F),
    // fee <= 0.25 XAH; acquire / rotation / settings / anything else stays refused by the relayer. cluster.ops.submit === false = off.
    // t2017u: cluster.ops.autoReplace === true additionally allows A (acquire to replace a DEAD node), N (rotation to a new key) and
    // P (activation Payment of exactly 2 XAH to a new roster node wallet). Max 5 nodes, price <= hardCap, one acquire / 24h per node view.
    const AUTO = cluster.ops.autoReplace === true;
    const MAINNET = cluster.ops.submit === false ? null : { url: 'https://xahau.network', pool: POOL, maxFeeDrops: 250000, maxPayFeeDrops: 20000, autoReplace: AUTO,
      degradedOk: cluster.ops.degraded === true, maxMom: Math.max(1, Math.min(48, Number(cluster.ops.momMax || 1))) };   // t2147 (lease v4 / roster v6 only)
    const opsRelayer = new Relayer({ key, rpc, submitUrl: null, mainnet: MAINNET, log: (...a) => log('ops relayer', ...a) });
    health.submit = MAINNET ? 'mainnet E/F' + (cluster.ops.rvnInflow === true ? '/V/U' : '') + (cluster.ops.filecoinPin === true ? '/K' : '') + (AUTO ? '/A/N/P2' : '') + ', fee cap 250000' : 'off'; health.wallet = opsRelayer.address;
    // t2015u: own top-up (roster hook v3): every node, for itself only, from its own wallet, when its balance < floDrops (t2651: 6 XAH, ops.funderFloDrops)
    if (MAINNET && cluster.ops.funder !== false) {
      const { NodeFunder, balanceVia, rosterVia } = await import('../src/node-funder.mjs');
      const { BANK_NS } = await import('../src/tickets.mjs');
      const funder = new NodeFunder({ pool: POOL, selfPub: key.pubHex, minIntervalMs: 60 * 60_000, ...(Number(cluster.ops.funderFloDrops) > 0 ? { floDrops: Number(cluster.ops.funderFloDrops) } : {}), rosterSource: rosterVia(rpc, POOL, BANK_NS), balanceOf: balanceVia(rpc), log: (...a) => log('funder', ...a) });
      let busy = false;
      setInterval(async () => { if (busy) return; busy = true; try { funder.setRoster(await funder.rosterSource());
        for (const d of await funder.due()) { const sg = await opsRelayer.prepare({ ...d.invoke, NetworkID: 21337 }), r = await opsRelayer.submit(sg);
          if (r.submitted && /HOOK_REJECTED/.test(String(r.engine_result))) funder.refused(d);   // t2651: hook FLO below our trigger -> 6 h pause
          log('funder', 'own top-up slot', d.slot, 'balance', d.balance, r.submitted ? 'submitted ' + r.engine_result + ' ' + sg.hash : r.refused); } }
        catch (e) { log('funder error', String(e.message || e).slice(0, 160)); } finally { busy = false; } }, 60_000).unref?.();
    }
    // t2570: EVR caps + alarms (cluster.ops leaseAlarm*/rshunt*/restorer*); balance on every node, spend scan on every node (coordinator every cycle)
    const { EvrCaps } = await import('../src/evr-caps.mjs'); let opsRef = null;
    // t2570r: RPC failover (configured RPC first; on mainnet then xahau.network, xahau.org) + backoff on 'units quota' + checkpointed spend scan on every node (see evr-caps.mjs)
    const { failoverFromUrls } = await import('../src/evr-caps.mjs'), mainnetRpc = ((cluster.session && cluster.session.networkId) || 21337) === 21337;
    const evrRpcs = failoverFromUrls([RPC, ...(mainnetRpc ? ['https://xahau.network', 'https://xahau.org'] : [])], u => rpcClient(u, { timeoutMs: 10_000 }));
    const evrCaps = new EvrCaps({ rpcs: evrRpcs, pool: POOL, ops: cluster.ops, isCoord: async () => !!opsRef && (await opsRef.coordId()) === me.id, file: process.env.SHEVR_KEY_DIR ? process.env.SHEVR_KEY_DIR + '/evr-spend.json' : null,
      startDelayMs: 15_000 + ((Number(me.id) || 0) % 10) * 15_000,
      everyMs: Number(cluster.ops.evrCapsEveryMs) > 60_000 ? Number(cluster.ops.evrCapsEveryMs) : 600_000, log: (...a) => log(...a) });
    const ops = new LeaseOps({ id: me.id, key, net, peers: peersPub, chain, pool: POOL, owner: cluster.ops.owner || null, caps: evrCaps, tlsVerify: (h, p) => tlsVerify(h, p),
      secrets, hp: await hotpocketAdapter(), contractDir: process.env.SHEVR_CONTRACT_DIR || dirname(cf), payloadDir: process.env.SHEVR_PAYLOAD_DIR || null, pickHost: cluster.ops.acquire === false ? null : pickHost, picker,
      relayer: opsRelayer, networkId: (cluster.session && cluster.session.networkId) || 21337,
      settings: cluster, probe, push, idle: () => settingsIdle(), onEnvelope: env => adoptWhenIdle(env, chain).then(r => log('settings', r)), policy: { penaltyFile: process.env.SHEVR_KEY_DIR ? process.env.SHEVR_KEY_DIR + '/host-penalty.json' : null, pendingFile: process.env.SHEVR_KEY_DIR ? process.env.SHEVR_KEY_DIR + '/acq-pending.json' : null, deadFile: process.env.SHEVR_KEY_DIR ? process.env.SHEVR_KEY_DIR + '/lease-dead.json' : null, acqFile: process.env.SHEVR_KEY_DIR ? process.env.SHEVR_KEY_DIR + '/acq-budget.json' : null, ...cluster.ops }, log: (...a) => log('ops', ...a) });
    // POST /keys on the mesh port: one-time owner seeding of the cluster keys (sealed to this node, owner-signed); everything else = health
    { const { acceptSeed } = await import('../src/cluster-secrets.mjs'); const hs = net.https.listeners('request'); net.https.removeAllListeners('request');
      net.https.on('request', (q, s) => {
        // t2010: GET /bridge = majority-signed lease-extend bodies (public: LID/MOM/LXP + node signatures) for the owner's server relayer
        if (q.method === 'GET' && q.url === '/bridge') { s.setHeader('content-type', 'application/json'); return s.end(JSON.stringify({ pub: key.pubHex, bodies: ops.bridgeList() })); }
        if (q.method !== 'POST' || (q.url !== '/keys' && q.url !== '/filecoin-session')) return hs.forEach(h => h(q, s));
        const path = q.url;
        let b = ''; q.on('data', d => { b += d; if (b.length > 16000) q.destroy(); });
        q.on('end', async () => { let r; try {
          const body = JSON.parse(b);
          if (path === '/filecoin-session') { const { acceptFilecoinSession } = await import('../src/filecoin-pin.mjs'); r = await acceptFilecoinSession({ key, ops: cluster.ops, keyDir: process.env.SHEVR_KEY_DIR }, body); }
          else r = await acceptSeed(secrets, body);
        } catch (e) { r = 'error'; } log(path === '/filecoin-session' ? 'filecoin-session seed:' : 'keys seed:', r); s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ result: r })); }); }); }
    Object.defineProperty(health, 'selfheal', { enumerable: true, get: () => { try { return { ...ops.selfhealStatus(), pendingSettings: idleAdopt ? idleAdopt.status() : null, idle: settingsIdle() }; } catch { return null; } } });   // t2380
    Object.defineProperty(health, 'survivor', { enumerable: true, get: () => { try { return ops.survivorStatus(); } catch { return null; } } });   // t2840 zs: /health.survivor {on, since, reason} (same object as selfheal.survivor)
    opsRef = ops; Object.defineProperty(health, 'evrCaps', { enumerable: true, get: () => { try { return evrCaps.status(); } catch { return null; } } }); evrCaps.start();   // t2570
    // t2642: read-only lease watch on every node (/health.leaseWatch; LEASE_LOW < 6 h, EXTEND_OVERDUE, NO_FUNDED_COORD); never signs or submits
    { const { LeaseWatch } = await import('../src/lease-watch.mjs');
      const lw = new LeaseWatch({ chain, ops, policy: cluster.ops, startDelayMs: 20_000 + ((Number(me.id) || 0) % 10) * 7_000, log: (...a) => { log('lease-watch', ...a); if (String(a[0]).startsWith('LEASE ALERT')) try { ops.ev(...a); } catch {} } });
      Object.defineProperty(health, 'leaseWatch', { enumerable: true, get: () => { try { return lw.status(); } catch { return null; } } }); lw.start(); }
    // t2653 (captain 22:19 Kyiv via Lexx): roster hook v8 node ops from this node's own wallet (src/roster-auto.mjs): DEATH / TIDY on ledger proof
    // (payer order + deterministic fallback), BIND of my own key to my lease, standby TAKEOVER; no aloneMin gate; epoch bumps only at strict idle.
    // cluster.ops.rosterAuto === false = off; cluster.ops.rosterAutoOps = per-op switches / fee guard overrides. Hook re-checks everything.
    if (MAINNET && cluster.ops.rosterAuto !== false) {
      const { RosterAuto, v8Chain } = await import('../src/roster-auto.mjs');
      MAINNET.rosterAuto = true; health.submit = String(health.submit) + ' +D/T/L/O';
      const idOfPub = new Map(cluster.peers.map(p => [String(p.pub).toUpperCase(), p.id]));
      const ra = new RosterAuto({ id: me.id, key, pool: POOL, relayer: opsRelayer, chain: v8Chain(rpc, POOL), networkId: (cluster.session && cluster.session.networkId) || 21337,
        order: () => ops.coordSeq(), allIds: () => cluster.peers.map(p => p.id), live: () => ops.live(), myHost: me.host,
        livePub: pub => { const id = idOfPub.get(String(pub).toUpperCase()); return id !== undefined && id !== me.id && ops.live().includes(id); },
        idle: () => settingsIdle(),
        leaseHold: () => { try { if (psCluster && psCluster.node && (psCluster.node.leaseHold() || psCluster.noQuorum())) return true; if (pMgr && pMgr.sessions) for (const s of pMgr.sessions.values()) if (s && s.node && typeof s.node.leaseHold === 'function' && s.node.leaseHold()) return true; } catch {} return false; },   // t3043 Item 4 Fix 2
        busy: () => [...ops.props.values()].some(p => !p.relayed && Date.now() - (p.at0 || p.at || 0) < 120_000),
        policy: { file: process.env.SHEVR_KEY_DIR ? process.env.SHEVR_KEY_DIR + '/roster-auto.json' : null, ...(cluster.ops.rosterAutoOps || {}) }, log: (...a) => log('roster-auto', ...a) }).start();
      Object.defineProperty(health, 'rosterAuto', { enumerable: true, get: () => { try { return ra.status(); } catch { return null; } } }); }
    if (pMgr) pMgr.walletOf = id => ops.walletCached(id);   // t2651 audit #1: funded session coordinator (lease-ops balance cache)
    ops.start(); log('cluster ops on (extend/rotate/settings by majority; local sign only), settings v' + (cluster.v || 0), 'from', settingsFrom);
    // t2179u: daily RVN claim+sweep Invoke OP V. On when ops.rvnInflow===true (captain t2172u after a clean live test).
    if (MAINNET && cluster.ops.rvnInflow === true) {
      const { RvnInflow, MIN_DROPS_DEFAULT } = await import('../src/rvn-inflow.mjs');
      const rvn = new RvnInflow({
        relayer: opsRelayer, rpc, rpcs: failoverFromUrls([RPC, ...(mainnetRpc ? ['https://xahau.network', 'https://xahau.org'] : [])], u => rpcClient(u, { timeoutMs: 10_000 })),   // t2768: fallback RPC (same pattern as evr-caps)
        pool: POOL, networkId: (cluster.session && cluster.session.networkId) || 21337,
        selfId: me.id, coordOrder: Array.isArray(cluster.ops.coordOrder) ? cluster.ops.coordOrder : peers.map(p => p.id),
        liveIds: () => ops.live(),   // t2410: includes self; stale coordOrder [1,2,3,4,5] no longer silences every node
        minDrops: Number(cluster.ops.rvnMinDrops || cluster.ops.coordMinDrops || MIN_DROPS_DEFAULT),
        floorRvn: Number(cluster.ops.rvnFloor || 2),
        hourUtc: cluster.ops.rvnHourUtc != null ? Number(cluster.ops.rvnHourUtc) : 0,
        minuteUtc: cluster.ops.rvnMinuteUtc != null ? Number(cluster.ops.rvnMinuteUtc) : 30,
        followUpMs: Number(cluster.ops.rvnFollowUpMs || 8 * 60_000),
        fallbackMs: Number(cluster.ops.rvnFallbackMs || 3 * 60_000),
        log: (...a) => log('rvn', ...a),
        guard: () => ops.live().length >= 3,   // t2179f
      }).start();
      Object.defineProperty(health, 'rvnInflow', { enumerable: true, get: () => { try { return rvn.status(); } catch { return { on: true }; } } });
    }
    // t2192u: Filecoin backup CID (OP P). On when ops.filecoinPin===true. Session key is NOT in settings; POST /filecoin-session (sealed).
    if (MAINNET && cluster.ops.filecoinPin === true) {
      const { FilecoinPin } = await import('../src/filecoin-pin.mjs');
      const { dirname, join } = await import('node:path');
      const proposeFile = join(dirname(cf || '.'), 'filecoin', 'filecoin-propose.json');   // t2197: own folder; never the dir that holds node.log
      new FilecoinPin({
        ops: cluster.ops, key, net, rpc, relayer: opsRelayer, roster: () => chain.roster(),
        pool: POOL, selfId: me.id, coordOrder: cluster.ops.coordOrder || [1, 2, 3, 4, 5],
        liveIds: () => ops.live(),   // t2410: same live-mesh order as RVN; stale coordOrder must not block OP P
        keyDir: process.env.SHEVR_KEY_DIR, proposeFile, fallbackMs: Number(cluster.ops.rvnFallbackMs || 180_000),
        log: (...a) => log('filecoin', ...a),
      }).start();
      // t2400: backup uploader (src/backup-uploader.mjs): coordinator-only, idle-only, every 6 h + after each hunt; /health.filecoinPin.lastUpload/lastCid
      { const { wireBackup } = await import('../src/backup-uploader.mjs'); const { dirname: dn, join: jn } = await import('node:path'); let bk = null;
        wireBackup({ ops: cluster.ops, keyDir: process.env.SHEVR_KEY_DIR, proposeFile, stateFile: jn(dn(proposeFile), 'backup-state.json'), pMgr, idle: () => settingsIdle(), plDir, contractDir: process.env.SHEVR_CONTRACT_DIR || dn(cf || '.'), log: (...a) => log('backup', ...a) }).then(b => { bk = b; }, e => log('backup wire failed', e.message));
        Object.defineProperty(health, 'filecoinPin', { enumerable: true, get: () => ({ on: true, ...(bk ? bk.health() : { pending: true }) }) }); }
    }
  }
  // t2091: signed player-entry list (GET /peers); attached last so it chains after session/ops message handlers
  { const { PeersBook } = await import('../src/peers.mjs'); const { ledgerChain } = await import('../src/lease-ops.mjs'), { rpcClient } = await import('../src/xahau.mjs');
    const ch = ledgerChain(rpcClient(RPC), POOL); let rc = null, rcAt = 0;
    const slotOf = async pub => { if (!rc || Date.now() - rcAt > 10 * 60_000) { rc = await ch.roster(); rcAt = Date.now(); } const k = rc.keys.find(x => x.pubHex === String(pub).toUpperCase()); return k ? k.slot : null; };
    peersBook = new PeersBook({ id: me.id, key, net, settings: cluster, slotOf, log: (...a) => log('peers', ...a) }).attach().start(); }
  if (process.env.SHEVR_JOB) {
    const job = JSON.parse(readFileSync(process.env.SHEVR_JOB, 'utf8'));
    const engine = makeHuntEngine({ starmap: require('../game/live/3d/fixtures/starmap-active.json') });
    node = new ClusterNode({ id: me.id, keyIndex: me.id, key, roster: peers.map(p => ({ keyIndex: p.id, pub: p.pub })), net, ids: peers.map(p => p.id),
      hunt: { ...job.hunt, pool: Buffer.from(job.hunt.pool, 'hex') }, engine, clients: new JournalClients(job.journal), ...(cluster.timing || {}) });
    setTimeout(() => node.start({ leader: me.id === Math.min(...peers.map(p => p.id)) }), 1500);
  }
}
process.on('SIGTERM', () => { try { net && net.close(); } catch {} process.exit(0); });
