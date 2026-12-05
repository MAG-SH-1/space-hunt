// Stage 2: live leave/return rules in the deterministic hunt core (t833u park/resume + owed, t1331u H6 reconnect grace,
// t1331u H2 / t1328 / t1378 paid seat enters late from the hub, t834u one window per player, unsigned leader '_drop' guard).
// Balances/cargo are set directly on peers where a test needs them (the unload/loot paths are covered by hunt-live-diff).
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHunt, C, TICK_MS, RESUME_GRACE_MS, RECONNECT_GRACE_MS, STALE_MS, REPAIR_COST } from '../game/hunt-core.mjs';
import { recordSession } from '../game/bots.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const ravens = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens.map(r => r.address);
const [A, B, D] = ravens;
const T = ms => Math.round(ms / TICK_MS);
const mk = (extra = {}) => createHunt({ sid: 'p2', ledgerHash: 'AB12', starmap: sm, players: [A, B, D], treasureXah: 100, mode: 'hookG', huntMs: 600000, extractMs: 30000, requireJoin: true, keepEvents: true, ...extra });
const run = (h, ticks, ops = []) => { h.step(ops); for (let i = 1; i < ticks && h.room.phase !== 'end'; i++) h.step([]); };
const keep = (h, a, ticks) => { for (let i = 0; i < ticks && h.room.phase !== 'end'; i++) h.step([[a, { t: 'noop' }]]); };   // signed keep-alive (any input refreshes lastIn)
const ev = (h, to, t) => h.events.filter(([, x, m]) => x === to && m.t === t);

// 1. t1378 / t1328: seats start outside; a signed _join enters as hunter at its dock with a full hull; a non-seat cannot join
{ const h = mk();
  ok(h.room.peers.size === 0 && h.room.latePaid.size === 3, 'requireJoin: 3 paid seats, nobody in the sector before _join');
  run(h, 1, [[A, { t: '_join', c: 'a1' }], [B, { t: '_join', c: 'b1' }], [ravens[9], { t: '_join' }]]);
  const p = h.peer(A);
  ok(p && p.role === 'hunter' && p.alive && p.hp === p.max && p.conn === 'a1', 'A entered from the hub as hunter, full hull');
  ok(!h.peer(ravens[9]), 'a raven without a seat is not admitted');
  ok(ev(h, A, 'welcome').some(([, , m]) => m.lateAdmit), 'A got welcome {lateAdmit}');
  // D never came: wipe of A and B must wait for D (t1331u H2) until the end of the hunt
  for (const a of [A, B]) { const q = h.peer(a); q.hp = 1; }
  h.peer(A).alive = h.peer(B).alive = true;
  for (const a of [A, B]) { const q = h.peer(a); q.sessionDead = true; q.alive = false; q.dead = true; q.role = 'spectator'; h.room.dead.add(a); }
  run(h, T(5000));
  ok(h.room.phase === 'hunt', 'all present hunters out, paid D not yet in → no wipe (waits until end of hunt)');
  run(h, 1, [[D, { t: '_join', c: 'd1' }]]);
  const d = h.peer(D);
  ok(d && d.role === 'hunter' && d.alive && d.hp === d.max, 'late payer D enters mid-hunt as full hunter');
  run(h, 1, [[A, { t: '_join', c: 'a2' }]]);
  ok(ev(h, A, 'reject').some(([, , m]) => m.code === 'session-dead'), 'dead A rejoining → reject session-dead');
}

// 2. leader _drop is ignored while the seat still sends signed input (STALE_MS guard)
{ const h = mk(); run(h, 1, [[A, { t: '_join', c: 'a1' }], [B, { t: '_join', c: 'b1' }]]);
  keep(h, A, T(2000)); h.step([['', { t: '_drop', a: A }]]);
  ok(!h.peer(A).blip, `_drop after ${2000} ms of input → ignored (needs ${STALE_MS} ms silence)`);
  run(h, T(STALE_MS)); h.step([['', { t: '_drop', a: A }]]);
  ok(h.peer(A).blip > 0, `_drop after ${STALE_MS} ms silence → reconnect grace (blip)`);
}

// 3. t1331u H6: drop + rejoin inside RECONNECT_GRACE → same ship (position, hold, HP); blip ship still in the sector
{ const h = mk(); run(h, 1, [[A, { t: '_join', c: 'a1' }], [B, { t: '_join', c: 'b1' }]]);
  const p = h.peer(A); p.held = p.cargo = 7; p.hp = p.max - 3; p.x += 40; const x = p.x;
  run(h, T(STALE_MS) + 1); h.step([['', { t: '_drop', a: A }]]);
  run(h, T(RECONNECT_GRACE_MS) - 40);
  ok(h.peer(A) === p && p.alive && p.held === 7, 'inside grace the ship stays in the sector with its hold');
  h.step([[A, { t: '_join', c: 'a2' }]]);
  ok(h.peer(A) === p && !p.blip && p.held === 7 && p.hp === p.max - 3 && p.x === x && p.conn === 'a2', 'rejoin in grace → same hunter, hold/HP/position kept');
  ok(ev(h, A, 'welcome').some(([, , m]) => m.handover && m.handover.reconnect), 'welcome carries handover {reconnect:true}');
}

// 4. t833u: grace over → hold to bank, balance to owed, parked; resume later as hunter (HP, repair, owed back, hold 0)
let resumeCase;
{ const h = mk(); run(h, 1, [[A, { t: '_join', c: 'a1' }], [B, { t: '_join', c: 'b1' }]]);
  const p = h.peer(A); p.held = p.cargo = 9; p.balance = 25; p.hp = p.max - 4; p.repairUsed = true;
  run(h, T(STALE_MS) + 1); h.step([['', { t: '_drop', a: A }]]);
  run(h, T(RECONNECT_GRACE_MS) + 40);
  const pk = h.room.parked.get(A);
  ok(!h.peer(A) && pk && pk.cargoBanked === 9 && h.room.owed.get(A) === 25 && h.room.leaveBanked === 9, 'grace over → parked, hold 9 → bank, balance 25 → owed');
  ok(h.room.phase === 'hunt', 'sector keeps running for B');
  run(h, T(RESUME_GRACE_MS) * 2);   // past RESUME_GRACE: still resumable (live keyOk has no window), only the wipe-hold expired
  h.step([[A, { t: '_join', c: 'a9' }]]);
  const q = h.peer(A);
  ok(q && q.role === 'hunter' && q.alive && q.balance === 25 && q.held === 0 && q.hp === q.max - 4 && q.repairUsed && !h.room.owed.has(A) && !h.room.parked.has(A),
    'resume with the seat key → hunter again: balance 25 back from owed, hold 0, HP and repair as before');
  ok(ev(h, A, 'welcome').some(([, , m]) => m.resumed && m.resumed.cargoBanked === 9), 'welcome {resumed:{cargoBanked:9}}');
  resumeCase = h;
}

// 5. parked never returns: the other hunter dies → wipe waits RESUME_GRACE, then wipe; owed balance is paid in R
{ const h = mk(); run(h, 1, [[A, { t: '_join', c: 'a1' }], [B, { t: '_join', c: 'b1' }], [D, { t: '_join', c: 'd1' }]]);
  h.peer(A).balance = 12; h.step([[A, { t: '_leave' }]]);   // menu/close: plain leave = blip first
  ok(h.peer(A).blip > 0, 'plain _leave of a live hunter → reconnect grace first');
  run(h, T(RECONNECT_GRACE_MS) + 40);
  ok(h.room.parked.has(A), 'then parked');
  const t0 = h.room.tick;
  for (const a of [B, D]) { const q = h.peer(a); q.sessionDead = true; q.alive = false; q.dead = true; q.role = 'spectator'; h.room.dead.add(a); }
  run(h, T(5000));
  ok(h.room.phase === 'hunt', 'B and D out, parked A inside RESUME_GRACE → no wipe yet');
  run(h, T(RESUME_GRACE_MS));
  ok(h.room.phase === 'end' && h.result.reason === 'wipe', `wipe after RESUME_GRACE (${(h.room.tick - t0) * TICK_MS / 1000} s)`);
  ok(h.result.payouts.some(r => r.address === A && r.balance === 12), 'early leaver A paid 12 in the result (owed)');
  const eng = makeHuntEngine({ starmap: sm });
  const rows = eng.payouts({ h }, [{ idx: 0, address: A }, { idx: 1, address: B }, { idx: 2, address: D }], 100e6);
  ok(rows.length === 1 && rows[0][0] === 0 && rows[0][1] === 12000000n, 'bank R rows include the owed seat: [0, 12 XAH]');
}

// 6. t834u: one window per player — newest window owns the ship, the old window is kicked and its inputs ignored
{ const h = mk(); run(h, 1, [[A, { t: '_join', c: 'w1' }], [B, { t: '_join', c: 'b1' }]]);
  const p = h.peer(A); p.held = p.cargo = 3;
  h.step([[A, { t: '_join', c: 'w2' }]]);
  ok(h.peer(A) === p && p.conn === 'w2' && p.held === 3, 'second window (same seat key) takes the ship over, hold kept');
  ok(ev(h, A, 'kicked').some(([, , m]) => m.conn === 'w1' && m.handover), 'old window w1 gets kicked {handover}');
  run(h, 10); const l0 = p.lastIn; h.step([[A, { t: 'noop', c: 'w1' }]]);
  ok(p.lastIn === l0, 'inputs from the replaced window w1 are ignored');
  h.step([[A, { t: 'noop', c: 'w2' }]]);
  ok(p.lastIn === h.now(), 'inputs from the owning window w2 are processed');
}

// 7. dock exit (final): no reconnect grace, no wipe hold; last one out → session ends 'empty' with owed paid; accounting closes
{ const h = mk({ players: [A, B] }); run(h, 1, [[A, { t: '_join', c: 'a' }], [B, { t: '_join', c: 'b' }]]);
  const a = h.peer(A), b = h.peer(B); a.balance = 30; a.held = a.cargo = 5; b.balance = 20; b.repairUsed = true; b.balance -= REPAIR_COST;
  h.step([[A, { t: '_leave', final: true }]]);
  ok(!h.peer(A) && h.room.parked.get(A).until === 0 && h.room.owed.get(A) === 30 && h.room.leaveBanked === 5, 'final leave → parked without wait, hold 5 → bank, 30 → owed');
  h.step([[B, { t: '_leave', final: true }]]);
  const r = h.result;
  ok(h.room.phase === 'end' && r.reason === 'empty', 'last hunter out → session end "empty" (t831u)');
  ok(r.payouts.length === 2 && r.paid === 45, `payouts A 30 + B 15 = ${r.paid}`);
  ok(r.repairs === REPAIR_COST, 'repair of the departed B is still counted');
  const sum = r.paid + r.repairs + r.banked + r.cargoBanked + r.deathBanked + r.leaveBanked;
  ok(r.placed >= 45 && r.leaveBanked === 5, `accounting fields present: placed ${r.placed}, paid ${r.paid}, repairs ${r.repairs}, map ${r.banked}, leave ${r.leaveBanked} (sum ${sum}; injected balances are not from the map)`);
}

// 8. determinism: bot journal + presence ops (drop, rejoin, takeover, park, resume) replayed on 3 independent cores → identical hashes
{ const cfg = { sid: 'p2-det', ledgerHash: 'C0DE', starmap: sm, players: ravens.slice(0, 4), treasureXah: 160, mode: 'hookG', huntMs: 180000, extractMs: 30000 };
  const rec = recordSession(cfg, { style: 'mixed' });
  const X = ravens[1], cut = 400;
  const j = rec.journal.map(e => ({ tick: e.tick, ops: e.ops.filter(([a]) => !(a === X && e.tick > cut && e.tick < cut + 2000)) }));
  const add = (tick, op) => { let e = j.find(x => x.tick === tick); if (!e) { e = { tick, ops: [] }; j.push(e); } e.ops.push(op); };
  add(cut + 50, ['', { t: '_drop', a: X }]);                       // too early (inside STALE) → ignored
  add(cut + 150, ['', { t: '_drop', a: X }]);                      // accepted → blip
  add(cut + 150 + T(RECONNECT_GRACE_MS) + 60, [X, { t: '_join', c: 'x2' }]);   // after grace → resume from parked
  add(cut + 2100, [ravens[2], { t: '_join', c: 'z2' }]);           // takeover of a live window
  j.sort((a, b) => a.tick - b.tick);
  const replay = () => { const h = createHunt(cfg), by = new Map(j.map(e => [e.tick, e.ops])), hs = []; while (h.room.phase !== 'end') { h.step(structuredClone(by.get(h.room.tick + 1) || [])); hs.push(h.stateHash()); } return { hs, h }; };
  const rs = [replay(), replay(), replay()];
  ok(rs.every(r => r.hs.join() === rs[0].hs.join()), `3 replays identical on all ${rs[0].hs.length} ticks with presence ops`);
  ok(rs[0].hs.join() !== rec.hashes.join(), 'presence ops change the state (hash chain differs from the bot-only run)');
  const res = rs[0].h.result;
  writeFileSync(new URL('./results-presence.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), tests: n + 1, failed: fail, det: { ticks: rs[0].hs.length, last: rs[0].hs.at(-1), result: res } }, null, 1));
  ok(res && Array.isArray(res.payouts), `session ended (${res.reason}), payouts ${JSON.stringify(res.payouts.map(p => p.balance))}`);
}
// 9. follower check (node.mjs checkInputs): only the exact unsigned leader notice ['', {t:'_drop', a}] passes; anything else unsigned is forged
{ const { ClusterNode } = await import('../src/node.mjs');
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const kp = generateKeyPairSync('ed25519'), pubRaw = kp.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const eng = makeHuntEngine({ starmap: sm });
  const self = { hunt: { sid: 77, playerKeys: { [A]: Buffer.concat([Buffer.from([0xED]), pubRaw]) } }, engine: eng };
  const chk = ops => ClusterNode.prototype.checkInputs.call(self, { ticks: [ops] });
  const signed = (m) => [A, m, sign(null, eng.inputDigest(77, [A, m]), kp.privateKey).toString('hex')];
  ok(chk([signed({ t: '_join', c: 'w1' })]), 'signed _join of a seat passes');
  ok(chk([['', { t: '_drop', a: A }]]), "unsigned ['', {t:'_drop', a}] passes");
  ok(!chk([['', { t: '_drop', a: A, x: 1 }]]) && !chk([['', { t: '_join' }]]) && !chk([[A, { t: '_leave' }]]), 'other unsigned ops are forged-input');
}
console.log(`\npresence: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
