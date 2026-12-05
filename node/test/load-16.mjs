// t2283 load test: 16 bot hunters + roamers in the live hunt core (t2249 game/), entries of 4 ticks (200 ms) like node.mjs batchTicks,
// view feed bytes: old gateway (ev + roamer objects every 10 entries) vs new (ev + DO roamer rows + pstate at most every 200 ms).
import { createRequire } from 'node:module';
import { C, createHunt, TICK_MS } from '../game/hunt-core.mjs';
import { makeBots } from '../game/bots.mjs';
import { PlayerGateway } from '../src/gateway.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
const N = +(process.env.N || 16), HUNT_MS = +(process.env.HUNT_MS || 180000);
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address).slice(0, N);
let entryEv = [];
const h = createHunt({ sid: 'load16', ledgerHash: 'BEEF', starmap: sm, players: ravens, treasureXah: 400, mode: 'hookG', huntMs: HUNT_MS, extractMs: 30000,
  onEvent: (tick, to, s) => entryEv.push([to, s]) });
const { bots, think } = makeBots(h, { style: 'mixed' });
const gw = Object.create(PlayerGateway.prototype); gw.snapMs = 200;
const sess = { node: { world: { h } } };
const me = ravens[0];
let ticks = 0, stepNs = 0n, maxStepMs = 0, entries = 0, evBytesClient = 0, evMsgsClient = 0, oldRoamBytes = 0, oldRoamMsgs = 0, newSnapBytes = 0, newSnapMsgs = 0, snapNs = 0n;
let roamRowLen = 0, pstateLen = 0, maxRoamers = 0, maxLive = 0;
const t0 = process.hrtime.bigint();
while (h.room.phase !== 'end') {
  const ops = []; for (const b of bots) ops.push(...think(b, h.room.tick));
  const a = process.hrtime.bigint(); h.step(ops); const d = process.hrtime.bigint() - a; stepNs += d; maxStepMs = Math.max(maxStepMs, Number(d) / 1e6); ticks++;
  if (ticks % 4 === 0) {   // one journal entry
    entries++;
    const mine = entryEv.filter(([to]) => to === '*' || to === me || (to[0] === '!' && to.slice(1) !== me)).map(x => x[1]); entryEv = [];
    if (mine.length) { evBytesClient += ('{"t":"ev","seq":' + entries + ',"list":[' + mine.join(',') + ']}').length; evMsgsClient++; }
    const rs = h.room.roamers;
    if (rs) { maxRoamers = Math.max(maxRoamers, rs.length); if (entries % 10 === 0) { oldRoamBytes += JSON.stringify({ t: 'roamers', at: Date.now(), list: rs.map(r => ({ k: r.k, x: r.x, y: r.y, z: r.z, hp: r.hp, deadUntil: r.deadUntil || 0, target: r.target || null })) }).length; oldRoamMsgs++; } }
    const s0 = process.hrtime.bigint(); const snap = gw.viewSnap(sess, entries * 200); snapNs += process.hrtime.bigint() - s0;   // once per entry = every 200 ms
    for (const str of snap) { newSnapBytes += str.length; newSnapMsgs++; const m = JSON.parse(str); if (m.t === 'roamers') roamRowLen = m.list[0].length; else { pstateLen = m.list[0].length; maxLive = Math.max(maxLive, m.list.length); } }
  }
}
const wall = Number(process.hrtime.bigint() - t0) / 1e9, gameS = ticks * TICK_MS / 1000;
const r = {
  hunters: N, gameSeconds: gameS, ticks, entries, wallSeconds: +wall.toFixed(2), maxRoamers, maxLiveShips: maxLive, roamRowLen, pstateRowLen: pstateLen,
  cpuPerTickMs: +(Number(stepNs) / 1e6 / ticks).toFixed(3), maxTickMs: +maxStepMs.toFixed(2), tickBudgetMs: TICK_MS,
  viewSnapCpuMsPerSnap: +(Number(snapNs) / 1e6 / entries).toFixed(3),
  perClient: {
    evMsgsPerS: +(evMsgsClient / gameS).toFixed(2), evBytesPerS: Math.round(evBytesClient / gameS),
    oldRoamMsgsPerS: +(oldRoamMsgs / gameS).toFixed(2), oldRoamBytesPerS: Math.round(oldRoamBytes / gameS), oldRoamBytesPerMsg: Math.round(oldRoamBytes / Math.max(1, oldRoamMsgs)),
    newSnapMsgsPerS: +(newSnapMsgs / gameS).toFixed(2), newSnapBytesPerS: Math.round(newSnapBytes / gameS), newSnapBytesPerMsg: Math.round(newSnapBytes / Math.max(1, newSnapMsgs)),
  },
};
r.perNodeLeaderEgressKBps = { old: +((r.perClient.evBytesPerS + r.perClient.oldRoamBytesPerS) * N / 1024).toFixed(1), new: +((r.perClient.evBytesPerS + r.perClient.newSnapBytesPerS) * N / 1024).toFixed(1) };
r.result = h.result ? { endReason: h.room.endReason, payouts: h.result.payouts.length } : null;
console.log(JSON.stringify(r, null, 1));
