// Live-vs-sim: the SAME journal drives (a) the live hunt-room createRoom() (t1926, reference copy, see scripts/make-live-ref.sh)
// with a virtual clock and the same seeded random streams, and (b) the deterministic hunt-core. Rule-level state must match
// on every tick, and the session-end (reason, payouts, banked, cargoBanked) must be identical.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createHunt, C, rulesView, makeRng, sfc32State, ROAM_EVERY, CLOCK_EVERY, TICK_MS } from '../game/hunt-core.mjs';
import { recordSession } from '../game/bots.mjs';
const require = createRequire(import.meta.url);
const LIVE = process.env.LIVE_GAME_DIR || '/tmp/shlive';
const { createRoom } = await import(LIVE + '/hunt-room.mjs');
const RMlive = require(LIVE + '/3d/roamers.js');
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);

async function scenario(name, cfg, style) {
  const rec = recordSession(cfg, { style });
  const sim = createHunt(cfg);
  const realNow = Date.now, realRandom = Math.random;
  let VT = (cfg.startTick || 0) * TICK_MS, rA = realRandom;
  Date.now = () => VT;
  const ends = [];
  const R = createRoom({ loadWorld: async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed }), send: (p, m) => { if (m && m.t === 'session-end' && p.address === cfg.players[0]) ends.push(m); },
    log: () => {}, skipLobby: true, timings: { huntMs: sim.timings.huntMs, extractMs: sim.timings.extractMs }, monotonic: () => VT, random: () => rA() });
  const conns = {};
  try {
    for (const a of cfg.players) { conns[a] = { close() {}, readyState: 1 }; await R.join(conns[a], { address: a, seed: sim.seed }); }
    // mirror the sim's start state (same placement call, same roster) into the live room, then run both on the journal
    const L = R.room;
    L.session = sim.room.session; L.treasures.clear(); for (const [a, t] of sim.room.treasures) L.treasures.set(a, structuredClone(t));
    L.roamers = RMlive.make(sim.seed, RMlive.gridFor(cfg.players.length)); L.roamAt = VT;
    L.phase = 'hunt'; L.phaseUntil = sim.room.phaseUntil; L.endReason = null; L.huntStartedAt = VT;
    for (const sp of sim.room.peers.values()) {
      const lp = L.peers.get(sp.address);
      for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'hp', 'max', 'cargo', 'held', 'balance', 'looted', 'repairUsed', 'role', 'alive', 'dead', 'sessionDead', 'nft', 'firePlat']) lp[k] = sp[k];
      lp.authority = structuredClone(sp.authority); lp.hits = { ...sp.hits }; lp.fires = { ...sp.fires }; lp.gfires = { ...sp.gfires };
    }
    rA = makeRng(sfc32State('combat', sim.seed)); Math.random = makeRng(sfc32State('roam', sim.seed));
    const v0s = JSON.stringify(sim.rulesView()), v0l = JSON.stringify(rulesView(L, R.combatStats()));
    ok(v0s === v0l, `${name}: identical start state`);
    const byTick = new Map(rec.journal.map(e => [e.tick, e.ops]));
    let firstDiff = null, ticks = 0;
    while (sim.room.phase !== 'end') {
      const ops = byTick.get(sim.room.tick + 1) || [];
      sim.step(ops); VT = sim.room.tick * TICK_MS; ticks++;
      if (L.world) {
        for (const [a, m] of ops) { R.handle(conns[a], structuredClone(m)); if (!L.world) break; }
        if (L.world) R.combatTick();
        if (L.world && sim.room.tick % ROAM_EVERY === 0) R.roamTick(VT);
        if (L.world && sim.room.tick % CLOCK_EVERY === 0) R.tick(VT);
      }
      if (sim.room.phase !== 'end' && L.world && !firstDiff) {
        const a = JSON.stringify(sim.rulesView()), b = JSON.stringify(rulesView(L, R.combatStats()));
        if (a !== b) firstDiff = { tick: sim.room.tick, sim: sim.rulesView(), live: rulesView(L, R.combatStats()) };
      }
      if (!L.world && sim.room.phase !== 'end' && !firstDiff) firstDiff = { tick: sim.room.tick, why: 'live ended first', live: ends[0] };
      if (ticks > 200000) break;
    }
    ok(!firstDiff, `${name}: rule state equal on every tick (${ticks} ticks)` + (firstDiff ? ' — first diff at tick ' + firstDiff.tick : ''));
    if (firstDiff) writeFileSync(new URL(`./diff-${name}.json`, import.meta.url), JSON.stringify(firstDiff, null, 1));
    const se = ends[0], r = sim.result;
    ok(!!se && se.reason === r.reason, `${name}: end reason live=${se && se.reason} sim=${r.reason}`);
    const norm = ps => JSON.stringify((ps || []).map(p => [p.address, p.balance]).sort());
    ok(!!se && norm(se.payouts) === norm(r.payouts), `${name}: payouts identical ${norm(r.payouts)}`);
    ok(!!se && se.cargoBanked === r.cargoBanked && se.stars === r.stars, `${name}: unclaimed stars ${r.stars} (◉${r.banked}) / cargoBanked ${r.cargoBanked} identical`);   // live 'banked' = bank.carry() result; the reference runs without a bank object
    ok(r.placed === r.paid + r.repairs + r.banked + r.cargoBanked + r.deathBanked, `${name}: accounting placed ${r.placed} = paid ${r.paid} + repairs ${r.repairs} + map ${r.banked} + cargo ${r.cargoBanked} + deaths ${r.deathBanked}; next hunt gets ${r.toNextHunt}`);
    ok(JSON.stringify(rec.result) === JSON.stringify(r), `${name}: recorded run and replay agree`);
    return { name, ticks, result: r, live: se && { reason: se.reason, payouts: se.payouts, banked: se.banked, cargoBanked: se.cargoBanked }, firstDiff: firstDiff && firstDiff.tick };
  } finally { Date.now = realNow; Math.random = realRandom; }
}
const out = [];
out.push(await scenario('hookG-5', { sid: 'diff-1', ledgerHash: 'A1', starmap: sm, players: ravens.slice(0, 5), treasureXah: 120, mode: 'hookG', huntMs: 240000, extractMs: 60000, startTick: 20000 }));
out.push(await scenario('tickets-3', { sid: 'diff-2', ledgerHash: 'B2', starmap: sm, players: ravens.slice(5, 8), mode: 'tickets', huntMs: 180000, extractMs: 60000, startTick: 40000 }));
out.push(await scenario('hookG-8-jackpot', { sid: 'diff-3', ledgerHash: 'C3', starmap: sm, players: ravens.slice(10, 18), treasureXah: 300, mode: 'hookG', huntMs: 300000, extractMs: 60000, startTick: 1000 }));
out.push(await scenario('wipe-kamikaze-3', { sid: 'diff-4', ledgerHash: 'D4', starmap: sm, players: ravens.slice(0, 3), treasureXah: 60, mode: 'hookG', huntMs: 240000, extractMs: 60000, startTick: 5000 }, 'kamikaze'));
out.push(await scenario('timeout-hoarder-4', { sid: 'diff-5', ledgerHash: 'E5', starmap: sm, players: ravens.slice(20, 24), treasureXah: 150, mode: 'hookG', huntMs: 150000, extractMs: 30000, startTick: 7000 }, 'hoarder'));
out.push(await scenario('mixed-8-repairs', { sid: 'S', ledgerHash: 'AB', starmap: sm, players: ravens.slice(0, 8), treasureXah: 300, mode: 'hookG', huntMs: 240000, extractMs: 60000 }, 'mixed'));
writeFileSync(new URL('./results-hunt-live-diff.json', import.meta.url), JSON.stringify({ fail, out }, null, 1));
console.log(fail ? `\n${fail} FAIL` : '\nall OK'); process.exit(fail ? 1 : 0);
