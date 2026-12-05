// Same journal on 5 independent node processes → identical state hash on every tick; a single altered journal op → divergence at that tick.
import { execFile } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { recordSession } from '../game/bots.mjs';
import { C, seedFor } from '../game/hunt-core.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const dir = mkdtempSync(join(tmpdir(), 'hunt5-'));
const worker = new URL('../game/replay-worker.mjs', import.meta.url).pathname;
const run = file => new Promise((res, rej) => execFile(process.execPath, [worker, file], { maxBuffer: 1 << 28 }, (e, so) => e ? rej(e) : res(JSON.parse(so))));
const out = {};
for (const [name, cfgx, style] of [
  ['mixed-5', { sid: 'n5-a', ledgerHash: '9F3C', players: ravens.slice(0, 5), treasureXah: 120 }, 'mixed'],
  ['mixed-8', { sid: 'n5-b', ledgerHash: '11AA', players: ravens.slice(8, 16), treasureXah: 260 }, 'mixed'],
]) {
  const cfg = { ...cfgx, mode: 'hookG', huntMs: 240000, extractMs: 60000 };
  const rec = recordSession({ ...cfg, starmap: sm }, { style });
  const f = join(dir, name + '.json'); writeFileSync(f, JSON.stringify({ cfg, journal: rec.journal }));
  const t0 = Date.now();
  const rs = await Promise.all([0, 1, 2, 3, 4].map(() => run(f)));
  const ms = Date.now() - t0;
  ok(new Set(rs.map(r => r.pid)).size === 5, `${name}: 5 separate node processes`);
  const n = rs[0].ticks; let same = true, firstBad = -1;
  for (let t = 0; t < n && same; t++) for (const r of rs) if (r.hashes[t] !== rs[0].hashes[t]) { same = false; firstBad = t + 1; break; }
  ok(same && rs.every(r => r.ticks === n), `${name}: identical state hash on all ${n} ticks across 5 nodes (${ms} ms)`);
  ok(rs.every(r => r.hashes.join() === rec.hashes.join()), `${name}: replays equal the recording (leader) run`);
  ok(rs.every(r => JSON.stringify(r.result) === JSON.stringify(rec.result)), `${name}: same payouts on all nodes ${JSON.stringify(rec.result.payouts.map(p => p.balance))}`);
  // tamper: change one fire direction mid-session on one node only → its hash diverges exactly at that tick
  const mid = rec.journal.find(e => e.tick > n / 3 && e.ops.some(([, m]) => m.t === 'fire'));
  const bad = structuredClone(rec.journal); const be = bad.find(e => e.tick === mid.tick); const op = be.ops.find(([, m]) => m.t === 'fire'); op[1].dx = -op[1].dx; op[1].dy = -op[1].dy;
  const fb = join(dir, name + '-bad.json'); writeFileSync(fb, JSON.stringify({ cfg, journal: bad }));
  const rb = await run(fb); const div = rb.hashes.findIndex((h, i) => h !== rec.hashes[i]) + 1;
  ok(div === mid.tick, `${name}: altered op at tick ${mid.tick} → hash diverges at tick ${div}`);
  out[name] = { ticks: n, chain: rs[0].chain, ms, seed: seedFor(cfg.sid, cfg.ledgerHash), result: rec.result, journalEntries: rec.journal.length, tamperTick: mid.tick, divergedAt: div };
}
writeFileSync(new URL('./results-hunt-5node.json', import.meta.url), JSON.stringify({ fail, out }, null, 1));
console.log(fail ? `\n${fail} FAIL` : '\nall OK'); process.exit(fail ? 1 : 0);
