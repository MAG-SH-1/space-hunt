import { createRequire } from 'node:module';
import { C, createHunt } from '../game/hunt-core.mjs';
import { makeBots } from '../game/bots.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
const require = createRequire(import.meta.url), sm = require('../game/live/3d/fixtures/starmap-active.json');
const players = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address).slice(18, 34);
const game = { sid: 'cost', ledgerHash: 'C057', starmap: sm, players, treasureXah: 170, mode: 'hookG', huntMs: 120000, extractMs: 20000, requireJoin: true };
const h = createHunt(game), journal = []; const j1 = players.map(a => [a, { t: '_join' }]); journal.push({ tick: 1, ops: j1 }); h.step(j1);
const { bots, think } = makeBots(h); while (h.room.phase !== 'end') { const ops = []; for (const b of bots) ops.push(...think(b, h.room.tick)); if (ops.length) journal.push({ tick: h.room.tick + 1, ops }); h.step(ops); }
const out = {};
for (const parity of [false, true]) { let best = Infinity, bytes = 0, n = 0;
  for (let k = 0; k < 5; k++) { const E = makeHuntEngine({ starmap: sm, parity }); let b = 0, c = 0; const w = E.create({ game: { ...game, starmap: undefined }, _onEvent: (t, to, s) => { b += s.length; c++; } }); const by = new Map(journal.map(e => [e.tick, e.ops]));
    const t0 = process.hrtime.bigint(); while (w.h.room.phase !== 'end') E.step(w, structuredClone(by.get(w.h.room.tick + 1) || [])); const ms = Number(process.hrtime.bigint() - t0) / 1e6; best = Math.min(best, ms); bytes = b; n = c; }
  out[parity ? 'parityOn' : 'parityOff'] = { ticks: h.room.tick, msPerTick: +(best / h.room.tick).toFixed(4), eventBytes: bytes, events: n, eventBytesPerGameS: Math.round(bytes / (h.room.tick * 0.05)) }; }
out.overheadMsPerTick = +(out.parityOn.msPerTick - out.parityOff.msPerTick).toFixed(4); out.extraBytesPerGameS = out.parityOn.eventBytesPerGameS - out.parityOff.eventBytesPerGameS;
console.log(JSON.stringify(out, null, 1));
