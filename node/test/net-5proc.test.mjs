// 5 node PROCESSES over real WebSocket/TLS on localhost with simulated latency/jitter/loss and production timings
// (tick 50 ms, heartbeat 1 s, election 4 s, resume 2 s, batch 4 ticks). The leader runs the live-rules hunt from a recorded
// bot journal; it is SIGKILLed mid-hunt; the others elect a new leader over the network, resume and finish; ≥3 nodes sign
// the result; the result equals the uninterrupted single-machine reference. Also: unknown key / impersonation are refused.
import { fork } from 'node:child_process';
import { writeFileSync, mkdtempSync, statSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
import { recordSession } from '../game/bots.mjs';
import { C, replay } from '../game/hunt-core.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { WsNet } from '../src/transport-ws.mjs';
import { resultDigest } from '../src/result.mjs';
import { reservePorts } from './free-ports.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(step); } return false; };

const IMPAIR = { latencyMs: Number(process.env.LAT || 40), jitterMs: Number(process.env.JIT || 30), loss: Number(process.env.LOSS || 0.03) };
const TIMING = { hbMs: 1000, electMs: 4000, resumeDelayMs: 2000, batchTicks: 4 };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const players = ravens.slice(20, 25);   // seed picked so the 60 s session ends with real payouts
const game = { sid: 'net-22', ledgerHash: '5EED', players, treasureXah: 60, mode: 'hookG', huntMs: Number(process.env.HUNT_MS || 45000), extractMs: 15000 };
const rec = recordSession({ ...game, starmap: sm });
const engine = makeHuntEngine({ starmap: sm });
const pool = Buffer.alloc(20, 0xAA);
const hunt = { sid: 777, game, seats: players.map((a, i) => ({ idx: i, address: a })), cap: 60 * 1e6, pool: pool.toString('hex'), poolAddress: 'rshuntDAo3451etRiKw18juAknirjTtsnL', relayer: 'rG9iDYFzD6exJU8VsL9McjQmcDke11UGMS' };
const ref = replay({ ...game, starmap: sm }, rec.journal);
const refRows = engine.payouts({ h: ref.hunt }, hunt.seats, hunt.cap);
const refDigest = resultDigest(pool, hunt.sid, refRows).toString('hex');
console.log(`reference: ${ref.hashes.length} ticks, end ${ref.result.reason}, rows ${JSON.stringify(refRows.map(r => [r[0], String(r[1])]))}`);

const dir = mkdtempSync(join(tmpdir(), 'net5-'));
const job = join(dir, 'job.json'); writeFileSync(job, JSON.stringify({ hunt, journal: rec.journal }));
const base = await reservePorts(51);  // nodes 0-4 plus the impersonator at base+50
const st = new Map(), pubs = new Map(), kids = [];
for (let i = 0; i < 5; i++) {
  const cf = join(dir, `n${i}.json`);
  writeFileSync(cf, JSON.stringify({ id: i, port: base + i, keyDir: join(dir, 'keys' + i), job, timing: TIMING, impair: IMPAIR }));
  const k = fork(new URL('../scripts/run-node.mjs', import.meta.url).pathname, [cf], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  k.on('message', m => { if (m.t === 'pub') pubs.set(m.id, m.pub); if (m.t === 'st') st.set(m.id, m); });
  kids.push(k);
}
try {
  await until(() => pubs.size === 5, 10000);
  const roster = [...pubs].map(([id, pub]) => ({ id, pub, port: base + id })).sort((a, b) => a.id - b.id);
  ok('5 node processes generated their own keys; only public keys exported', pubs.size === 5 && [...pubs.values()].every(p => /^ED[0-9A-F]{64}$/.test(p)));
  const modes = [0, 1, 2, 3, 4].map(i => (statSync(join(dir, 'keys' + i, 'node-key.pem')).mode & 0o777).toString(8));
  ok('private key files are 0600 in 0700 dirs on each node', modes.every(m => m === '600') && [0, 1, 2, 3, 4].every(i => (statSync(join(dir, 'keys' + i)).mode & 0o777) === 0o700), modes.join(','));
  for (const k of kids) k.send({ t: 'go', roster, startDelay: 1500 });
  const mesh = await until(() => [...st.values()].length === 5 && [...st.values()].every(s => s.links.length === 4), 8000);
  ok('full TLS mesh: every node authenticated the other 4', mesh, [...st.values()].map(s => s.id + ':' + s.links.join('')).join(' '));

  // intruders against node 2: unknown key, and impersonation of node 1 with a wrong key
  const mk = () => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pub: Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]) }; };
  const before = st.get(2).stats.authFail;
  const evil = mk();
  const fake = new WsNet({ id: 1, port: base + 50, host: '127.0.0.1', key: evil, peers: [{ id: 1, host: '127.0.0.1', port: base + 50, pub: evil.pub }, { id: 2, host: '127.0.0.1', port: base + 2, pub: Buffer.from(pubs.get(2), 'hex') }], hbMs: 1000 });
  let gotFrame = false; fake.join(1, () => { gotFrame = true; });
  await fake.listen();
  await sleep(1500);
  ok('impersonating node 1 with a wrong key is refused (no frames delivered)', st.get(2).stats.authFail > before && !gotFrame && st.get(2).links.includes(1), `node2 authFail ${before} -> ${st.get(2).stats.authFail}`);
  fake.close();

  // run, then kill the leader mid-hunt
  await until(() => st.get(0) && st.get(0).tick >= 300, 30000);
  const s0 = st.get(0);
  ok('leader 0 runs the hunt in real time (50 ms ticks) and streams the journal', s0.role === 'leader' && [1, 2, 3, 4].every(i => st.get(i).seq > 20), `leader tick ${s0.tick}, follower seqs ${[1, 2, 3, 4].map(i => st.get(i).seq).join(',')}`);
  kids[0].kill('SIGKILL'); const killedAt = Date.now(); const deadTick = s0.tick;
  const elected = await until(() => [1, 2, 3, 4].some(i => st.get(i).role === 'leader'), 15000);
  const L = [1, 2, 3, 4].map(i => st.get(i)).find(s => s.role === 'leader');
  ok('new leader elected over the network after the leader process died', elected && L.id === 1 && L.term >= 2, L ? `node ${L.id} term ${L.term} after ${Date.now() - killedAt} ms` : 'none');
  const resumed = await until(() => { const s = st.get(L.id); return s && !s.paused && s.tick > deadTick - 20; }, 10000);
  ok('world resumed by the new leader from the last replicated tick', resumed, `dead leader tick ${deadTick}, resumed at ${st.get(L.id).tick}`);
  const fin = await until(() => [1, 2, 3, 4].every(i => st.get(i).finished) && st.get(L.id).invoke, (game.huntMs + game.extractMs) + 60000, 250);
  const live = [1, 2, 3, 4].map(i => st.get(i));
  ok('hunt finished on all 4 live nodes with the same final state hash', fin && live.every(s => s.result && s.result.hash === live[0].result.hash), live.map(s => s.result && s.result.hash.slice(0, 10)).join(' '));
  ok('failover run over the network == uninterrupted reference (same R digest / payouts)', fin && live.every(s => s.result.digest === refDigest), refDigest.slice(0, 16));
  ok('new leader collected >= 3 node signatures and built the Invoke (not submitted)', fin && st.get(L.id).invoke.sigs >= 3, fin ? `${st.get(L.id).invoke.sigs} sigs` : '');
  const sent = live.reduce((a, s) => a + s.stats.sent, 0), dropped = live.reduce((a, s) => a + s.stats.dropped, 0);
  ok('ran under simulated impairment', dropped > 0, `latency ${IMPAIR.latencyMs}±${IMPAIR.jitterMs} ms, loss ${IMPAIR.loss * 100}%: ${dropped} of ${sent + dropped} frames dropped`);
  writeFileSync(new URL('./results-net-5proc' + (process.env.TAG ? '-' + process.env.TAG : '') + '.json', import.meta.url), JSON.stringify({ fails, impair: IMPAIR, timing: TIMING, refDigest, refRows: refRows.map(r => [r[0], String(r[1])]), results, final: live }, null, 1));
} finally { for (const k of kids) try { k.kill('SIGKILL'); } catch {} }
console.log(fails ? `\n${fails} FAIL` : '\nall OK'); process.exit(fails ? 1 : 0);
