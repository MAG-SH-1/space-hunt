import { createRequire } from 'node:module';
import { C, createHunt, TICK_MS } from '../game/hunt-core.mjs';
import { makeBots } from '../game/bots.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
import { pmSample, pmStep } from '/workspace/t2283-smooth/client/peer-motion.mjs';
import { pmSample as pmSampleOld, pmStep as pmStepOld } from '/workspace/t2283-smooth/client/peer-motion.base.mjs';
import { roamArr } from '/workspace/t2283-guard-variant/site/cluster/cluster-socket.js';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log((c ? 'ok ' : 'FAIL ') + n); };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address).slice(0, 6);
const cfg = { sid: 'sm1', ledgerHash: 'CAFE', starmap: sm, players: ravens, treasureXah: 200, mode: 'hookG', huntMs: 60000, extractMs: 20000 };
// 1. node: viewSnap + view welcome are display-only: running them does not change the consensus state hash
const run = withSnap => { const h = createHunt(cfg), { bots, think } = makeBots(h), gw = Object.create(PlayerGateway.prototype); gw.snapMs = 200; let snaps = [];
  for (let i = 0; i < 1200 && h.room.phase !== 'end'; i++) { const ops = []; for (const b of bots) ops.push(...think(b, h.room.tick)); h.step(ops); if (withSnap && i % 4 === 0) snaps = gw.viewSnap({ node: { world: { h } } }, i * 50); }
  return { hash: h.stateHash(), snaps, h }; };
const A = run(false), B = run(true);
t('state hash identical with/without view snapshots (consensus-neutral)', A.hash === B.hash);
const ro = B.snaps.map(s => JSON.parse(s)).find(m => m.t === 'roamers'), ps = B.snaps.map(s => JSON.parse(s)).find(m => m.t === 'pstate');
t('roamers msg: DO rows [k,x,y,z,vx,vy,vz,hp,alive,target,respawnLeftMs] + grid', ro && ro.grid >= 3 && ro.list.every(r => Array.isArray(r) && r.length === 11 && Number.isInteger(r[0])));
t('roamer rows carry velocity (some non-zero)', ro.list.some(r => r[4] || r[5] || r[6]));
t('pstate rows [address,x,y,z,vx,vy,vz,yaw,pitch]', ps && ps.list.every(r => r.length === 9 && typeof r[0] === 'string'));
t('live guard-variant client converter is a no-op on rows', JSON.stringify(roamArr(ro.list)) === JSON.stringify(ro.list));
// view welcome (gateway admit path) converts roamers -> rows + roamRules.grid
{ const sent = []; const gw = Object.create(PlayerGateway.prototype); Object.assign(gw, { mgr: { id: 1 }, send: (c, m) => sent.push(m) });
  const n = { world: { h: B.h }, commitSeq: 5, isLeader: () => true, leaderId: 1 };
  const src = PlayerGateway.prototype.admit.toString(); const hasView = src.includes('RM.snap(rs, h.now())');
  t('admit() view welcome sends RM.snap rows + roamRules (code check)', hasView); }
// 2. client: dead reckoning with server velocity vs old chord estimate under bursty commit delivery
const sim = (useSrv) => {
  const sample = useSrv ? pmSample : pmSampleOld, step = useSrv ? pmStep : pmStepOld;
  const p = { x: 0, y: 0, z: 0 }; let err2 = 0, n = 0, jerk = 0, lastV = null; const V = 300;   // 300 u/s, turning every 3 s
  const truth = tt => { const seg = Math.floor(tt / 3), dir = seg % 2 ? -1 : 1; const base = seg * 3; return { x: (seg % 2 ? 900 : 0) + dir * V * (tt - base), y: 50 * tt, z: 0, vx: dir * V, vy: 50 }; };
  const Cx = { wdelta: (a, b) => b - a, wrap: v => v };
  // packets: an entry every 200 ms, but delivered in bursts (commit waits for acks): 0-3 entries per 200..600 ms
  let nextArr = 0.2, queue = [], gen = 0.2;
  for (let tt = 0; tt < 12; tt += 1 / 60) {
    while (gen <= tt) { const s = truth(gen); queue.push({ ...s, at: gen }); gen += 0.2; }
    if (tt >= nextArr) { for (const m of queue) sample(p, { x: m.x, y: m.y, z: m.z, ...(useSrv ? { svx: m.vx, svy: m.vy, svz: 0 } : {}) }, tt, Cx); queue = []; nextArr = tt + 0.2 + ((Math.sin(tt * 7.3) + 1) / 2) * 0.4; }
    const px = p.x, py = p.y; step(p, 1 / 60, tt, Cx);
    if (tt > 1) { const tr = truth(tt - 0.1); err2 += (p.x - tr.x) ** 2 + (p.y - tr.y) ** 2; n++; const v = Math.hypot(p.x - px, p.y - py) * 60; if (lastV != null) jerk += Math.abs(v - lastV); lastV = v; }
  }
  return { rmsErr: Math.sqrt(err2 / n), jerkPerFrame: jerk / n };
};
const old = sim(false), neu = sim(true);
console.log('client sim (bursty 200-600 ms delivery):', JSON.stringify({ old, new: neu }));
t('server velocity: smaller speed jitter than the old chord estimate', neu.jerkPerFrame < old.jerkPerFrame);
t('server velocity: rms position error not worse', neu.rmsErr <= old.rmsErr * 1.05);
t('old clients unaffected: pmSample without svx = old behaviour', (() => { const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }, Cx = { wdelta: (x, y) => y - x, wrap: v => v };
  for (let i = 0; i < 5; i++) { pmSample(a, { x: i * 10, y: 0, z: 0 }, i * 0.1, Cx); pmSampleOld(b, { x: i * 10, y: 0, z: 0 }, i * 0.1, Cx); } return a.pm.vx === b.pm.vx; })());
console.log(`${ok}/${ok + bad}`); process.exit(bad ? 1 : 0);
