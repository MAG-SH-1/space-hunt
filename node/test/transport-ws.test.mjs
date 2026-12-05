// t2293 transport-ws unit tests: error redial, zombie cleanup, missed-pong tolerance, caller restart, 3-node mesh, health().
import { generateKeyPairSync } from 'node:crypto';
import { WebSocketServer } from 'ws';
import https from 'node:https';
import { WsNet, TRANSPORT_VERSION } from '../src/transport-ws.mjs';
import { selfSignedEd25519 } from '../src/tls-cert.mjs';
import { reservePorts } from './free-ports.mjs';

const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, step = 25) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(step); } return false; };
const mk = () => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pub: Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]) }; };
const _ports = await reservePorts(80);
let port = _ports - 1;
const nextPort = () => ++port;

function nets(n, extra = {}) {
  const keys = Array.from({ length: n }, mk);
  const base = nextPort();
  const ids = Array.from({ length: n }, (_, i) => i + 1);
  const peers = ids.map((id, i) => ({ id, host: '127.0.0.1', port: base + i, pub: keys[i].pub }));
  const nodes = ids.map((id, i) => new WsNet({
    id, port: base + i, host: '127.0.0.1', key: keys[i], peers,
    hbMs: extra.hbMs ?? 80, hbMissMax: extra.hbMissMax ?? 3,
    backoffMin: extra.backoffMin ?? 40, backoffCap: extra.backoffCap ?? 200,
    log: () => {},
  }));
  return { nodes, peers, keys, base };
}

ok('TRANSPORT_VERSION is t2293', TRANSPORT_VERSION === 't2293');

// --- 1) two nodes mesh, health counters ---
{
  const { nodes: [a, b] } = nets(2);
  await a.listen(); await b.listen();
  const up = await until(() => a.isLive(2) && b.isLive(1), 3000);
  ok('two-node mesh auths both ways', up, `a.links=${a.connected()} b.links=${b.connected()}`);
  const ha = a.health().find(x => x.id === 2);
  ok('health() reports live out-dial with success>=1', ha && ha.live && ha.role === 'out' && ha.success >= 1 && ha.lastConnectAt, JSON.stringify(ha));
  const hb = b.health().find(x => x.id === 1);
  ok('listener health role=in and live', hb && hb.live && hb.role === 'in' && hb.success >= 1);
  a.close(); b.close();
}

// --- 2) redial after connect error (nothing listening, then listener appears) ---
{
  const keys = [mk(), mk()];
  const p1 = nextPort(), p2 = nextPort();
  const peers = [{ id: 1, host: '127.0.0.1', port: p1, pub: keys[0].pub }, { id: 2, host: '127.0.0.1', port: p2, pub: keys[1].pub }];
  const a = new WsNet({ id: 1, port: p1, host: '127.0.0.1', key: keys[0], peers, hbMs: 80, backoffMin: 40, backoffCap: 200, log: () => {} });
  await a.listen(); // dials 2 immediately — port closed → error → redial
  await sleep(250);
  const attemptsBefore = a.peerStat(2).attempts;
  ok('dial attempts increase while peer is down (error redial)', attemptsBefore >= 2, `attempts=${attemptsBefore} lastError=${a.peerStat(2).lastError}`);
  const b = new WsNet({ id: 2, port: p2, host: '127.0.0.1', key: keys[1], peers, hbMs: 80, backoffMin: 40, backoffCap: 200, log: () => {} });
  await b.listen();
  const up = await until(() => a.isLive(2) && b.isLive(1), 3000);
  ok('redial on error connects once the peer starts listening', up, `attempts=${a.peerStat(2).attempts} success=${a.peerStat(2).success} err=${a.peerStat(2).lastError}`);
  a.close(); b.close();
}

// --- 3) zombie link: stale links entry with a dead ws, no close event — watchdog cleans and redials ---
{
  const { nodes: [a, b] } = nets(2, { hbMs: 60, backoffMin: 40 });
  await a.listen(); await b.listen();
  const up = await until(() => a.isLive(2) && b.isLive(1), 3000);
  ok('zombie setup: mesh is up first', up);
  const real = a.links.get(2);
  // swallow close on the real socket so the old retry path would have been stuck
  if (real && real.ws) real.ws.removeAllListeners('close');
  const dummy = { authed: true, ws: { readyState: 3, terminate() {}, ping() {} }, ended: true };
  a.links.set(2, dummy);
  ok('zombie installed: isLive is false but links still has an entry', !a.isLive(2) && a.links.has(2));
  const recovered = await until(() => a.isLive(2) && b.isLive(1) && a.links.get(2) !== dummy, 4000);
  ok('watchdog drops the zombie and redials a live authed link', recovered, `live=${a.isLive(2)} links=${a.connected()} success=${a.peerStat(2).success}`);
  a.close(); b.close();
}

// --- 4) missed pongs: 1 missed pong does not drop; hbMissMax missed pongs do ---
{
  const { nodes: [a, b] } = nets(2, { hbMs: 70, hbMissMax: 3 });
  await a.listen(); await b.listen();
  const up = await until(() => a.isLive(2) && b.isLive(1), 3000);
  ok('pong test: mesh up', up);
  const l = a.links.get(2);
  // swallow pongs and inbound messages so missed ticks accumulate, then miss exactly 1–2
  l.ws.removeAllListeners('pong');
  const origMsg = l.ws.listeners('message').slice();
  l.alive = false; l.missed = 0;
  await sleep(l ? 70 * 1.6 : 120);
  const stillUpAfterOne = a.isLive(2);
  ok('one missed pong does not drop the link (tolerance 3)', stillUpAfterOne, `missed=${l && l.missed} live=${stillUpAfterOne}`);
  // now force enough misses
  l.alive = false;
  await sleep(70 * 5);
  const dropped = await until(() => !a.isLive(2) || (a.links.get(2) && a.links.get(2) !== l), 2000);
  ok('link drops after hbMissMax missed pongs', dropped || !a.isLive(2), `stillSame=${a.links.get(2)===l} live=${a.isLive(2)}`);
  const back = await until(() => a.isLive(2) && a.links.get(2) !== l, 4000);
  ok('caller redials after a heartbeat drop', back, `success=${a.peerStat(2).success}`);
  a.close(); b.close();
}

// --- 5) caller restart: listener stays up, new caller process/instance reconnects ---
{
  const keys = [mk(), mk()];
  const p1 = nextPort(), p2 = nextPort();
  const peersOf = (k0, k1) => [{ id: 1, host: '127.0.0.1', port: p1, pub: k0.pub }, { id: 2, host: '127.0.0.1', port: p2, pub: k1.pub }];
  const b = new WsNet({ id: 2, port: p2, host: '127.0.0.1', key: keys[1], peers: peersOf(keys[0], keys[1]), hbMs: 80, backoffMin: 40, backoffCap: 200, log: () => {} });
  let a = new WsNet({ id: 1, port: p1, host: '127.0.0.1', key: keys[0], peers: peersOf(keys[0], keys[1]), hbMs: 80, backoffMin: 40, backoffCap: 200, log: () => {} });
  await b.listen(); await a.listen();
  const up = await until(() => a.isLive(2) && b.isLive(1), 3000);
  ok('caller-restart setup: mesh up', up);
  a.close();
  const down = await until(() => !b.isLive(1), 3000);
  ok('listener sees the caller go down', down);
  a = new WsNet({ id: 1, port: p1, host: '127.0.0.1', key: keys[0], peers: peersOf(keys[0], keys[1]), hbMs: 80, backoffMin: 40, backoffCap: 200, log: () => {} });
  await a.listen();
  const back = await until(() => a.isLive(2) && b.isLive(1), 3000);
  ok('restarted caller reconnects to the still-running listener', back, `a=${a.connected()} b=${b.connected()} attempts=${a.peerStat(2).attempts}`);
  a.close(); b.close();
}

// --- 6) 3-node local mesh, then kill the highest id (listener of both); callers redial when it returns ---
{
  const { nodes: [a, b, c], keys, peers, base } = nets(3, { hbMs: 80, backoffMin: 40 });
  await a.listen(); await b.listen(); await c.listen();
  const full = await until(() => a.connected().length === 2 && b.connected().length === 2 && c.connected().length === 2, 4000);
  ok('3-node full mesh', full, `a=${a.connected()} b=${b.connected()} c=${c.connected()}`);
  c.close();
  const sawDown = await until(() => !a.isLive(3) && !b.isLive(3), 3000);
  ok('both callers drop 3 after it closes', sawDown);
  const c2 = new WsNet({ id: 3, port: base + 2, host: '127.0.0.1', key: keys[2], peers, hbMs: 80, backoffMin: 40, backoffCap: 200, log: () => {} });
  await c2.listen();
  const back = await until(() => a.isLive(3) && b.isLive(3) && c2.isLive(1) && c2.isLive(2), 4000);
  ok('callers redial and rebuild the 3-node mesh after the listener restarts', back, `a=${a.connected()} b=${b.connected()} c=${c2.connected()}`);
  a.close(); b.close(); c2.close();
}

// --- 7) backoff jitter is within cap and attempts stay bounded (no tight hammer) ---
{
  const keys = [mk(), mk()];
  const p1 = nextPort(), p2 = nextPort(); // p2 never listens
  const peers = [{ id: 1, host: '127.0.0.1', port: p1, pub: keys[0].pub }, { id: 2, host: '127.0.0.1', port: p2, pub: keys[1].pub }];
  const a = new WsNet({ id: 1, port: p1, host: '127.0.0.1', key: keys[0], peers, hbMs: 80, backoffMin: 80, backoffCap: 200, log: () => {} });
  await a.listen();
  await sleep(700);
  const n = a.peerStat(2).attempts;
  ok('backoff cap keeps a lone caller from hammering a dead peer', n >= 2 && n <= 12, `attempts in 700ms=${n}`);
  a.close();
}

console.log(fails ? `\n${fails} FAIL of ${results.length}` : `\nall OK (${results.length})`);
process.exit(fails ? 1 : 0);
