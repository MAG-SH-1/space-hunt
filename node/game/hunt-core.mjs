// SH-EVR v2 — deterministic hunt core (Phase 2, task 1).
// A tick-driven port of the live hunt-room.mjs session rules (t1926). The rule modules themselves are vendored
// byte-identical from the live game (game/live/*, sha256 in game/live/SHA256SUMS); only the glue is ported:
//   clocks  : now = tick * TICK_MS (no Date.now / performance.now / timers anywhere in the sim)
//   random  : two seeded streams (combat = live `random`, roam = live Math.random inside RM.step) from sha512(sid|ledgerHash)
//   ids     : authority epoch/ref derived from the seed (live uses randomBytes; values are only connection labels)
// Rules kept as live: ticket price 10, repair = C.sessionRepairCost(10) = 5 once per session from balance at a dock,
// treasure placement C.placeTicketPool(split, seed|hookG|n) (v0.5) or seed|tickets|n (stub), jackpot 20 % if pool >= 100,
// guards (combat.step projectiles), roamers (RM.step), plasma (combat.fire), loot (guards 0, radius, not extract),
// unload at C.unloadDock, death loses held cargo to the bank, timeout/cleared sweep, payouts = peers with balance > 0.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { createCombat, weaponStats } from './live/hunt-combat.mjs';
import { protocol, newAuthority, resetVelocity, spawnPosition } from './live/hunt-authority.mjs';
import { movement } from './hunt-movement.mjs';   // t2370: longer burst allowance (new file, live hunt-authority.mjs untouched)
import { applyTempDocks } from './temp-docks.mjs';   // t2835: temporary raven docks (one session)
const require = createRequire(import.meta.url);
export const C = require('./live/3d/cosmos.js');
export const RM = require('./live/3d/roamers.js');
const CAT = require('./live/nft-ships/catalog.json');

export const CORR_MIN_MS = 200;
export const TICK_MS = 50, ROAM_EVERY = 5, CLOCK_EVERY = 20;          // live: combat 50 ms, roam 250 ms, clock 1 s
export const TICKET_PRICE = C.TICKET_PRICE || 10;
// t833u / t1331u H2+H6 / t834u / t1378 / t1791 (stage 2 port): live hunt-room defaults (RESUME_GRACE_MS, RECONNECT_GRACE_MS, STALE_MS)
export const RESUME_GRACE_MS = 60000, RECONNECT_GRACE_MS = 20000, STALE_MS = 5000;
export const REPAIR_COST = C.sessionRepairCost(TICKET_PRICE);
const JACKPOT_SHARE = 0.2, JACKPOT_MIN_POOL = C.JACKPOT_MIN_POOL || 100, JACKPOT_GUARD_HP_X = C.JACKPOT_GUARD_HP_X || 10;
const HITS_PER_SEC = 8, FIRES_PER_SEC = 10, GUARD_FIRES_PER_SEC = 40, LOOT_SLACK = 80, UNLOAD_SLACK = LOOT_SLACK, R_HIT = C.R_HIT, HIT_SLACK = 80;   // t2840 zs: UNLOAD_SLACK = LOOT_SLACK (dock check at unload/repair had no slack, loot had 80)   // = live hunt-room constants
export function ticketPoolSplit(pool) { pool = Math.max(0, +pool || 0); const jackpot = pool >= JACKPOT_MIN_POOL ? Math.floor(pool * JACKPOT_SHARE) : 0; return { small: pool - jackpot, jackpot, reserve: 0 }; }
const SHIP_CATALOG = CAT.ships || [];
const BASE_HP = (() => { try { return Math.max(1, Math.round(+CAT.base.armor)) || 0; } catch { return 0; } })();
export function nftShipHp(id) { id = Math.floor(+id || 0); const s = id > 0 && SHIP_CATALOG.find(x => x.id === id); return s ? Math.max(1, Math.round(+s.armor || 0)) : 0; }
export function baseShipHp(env = process.env) { return String(env.BASE_SHIP_HP || '').trim() === 'legacy' ? 0 : BASE_HP; }
export const hullMaxFor = (address, nft) => nftShipHp(nft) || baseShipHp() || C.shipMaxHp(C.PLAYER_MAX_HP, address, C.CAPTAIN_SHIP_ADDR);

// ---- seeded randomness ----
export function seedFor(sid, ledgerHash) { return 'rnd:' + createHash('sha256').update('SHEVR-SEED|' + sid + '|' + ledgerHash).digest('hex').slice(0, 16); }
export function sfc32State(tag, seed) { const h = createHash('sha512').update(tag + '|' + seed).digest(); return [h.readUInt32LE(0), h.readUInt32LE(4), h.readUInt32LE(8), h.readUInt32LE(12)]; }
export function makeRng(s) {   // sfc32: state is 4 uint32 kept in the room → part of the state hash
  const f = () => { let [a, b, c, d] = s; a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0; const t = (a + b | 0) + d | 0; d = d + 1 | 0; s[0] = b ^ b >>> 9; s[1] = c + (c << 3) | 0; c = c << 21 | c >>> 11; s[2] = c + t | 0; s[3] = d; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 12; i++) f();
  return f;
}

// createHunt({ sid, ledgerHash, starmap, players:[address], treasureXah?, mode:'hookG'|'tickets', huntMs, extractMs, rnd?, roamRnd? })
export function createHunt(o) {
  const seed = o.seed || seedFor(o.sid, o.ledgerHash);
  const room = { session: null, sessionN: o.sessionN || 1, seed, world: null, phase: null, phaseUntil: 0, treasures: new Map(), peers: new Map(),
    dead: new Set(), seats: new Map(), parked: new Map(), owed: new Map(), latePaid: new Set(), noDock: new Set(), leaveBanked: 0, repairsGone: 0, roamers: null, roamAt: 0, endReason: null, tick: o.startTick || 0, result: null, banked: { death: 0, cargo: 0, sweep: 0 }, pool: null };
  room.rngA = sfc32State('combat', seed); room.rngB = sfc32State('roam', seed);
  const rnd = o.rnd || makeRng(room.rngA), roamRnd = o.roamRnd || makeRng(room.rngB);
  const now = () => room.tick * TICK_MS;
  // t2283 (settings-gated): o.volleyPlanOnJoin === true -> the volley plan is drawn once when the seat's welcome is built (inside the
  // journal step, deterministic) and fire-rejected carries the plan. Absent/false -> byte-identical t2249 behaviour and state hash.
  const VPJ = o.volleyPlanOnJoin === true;
  // t2758 (settings-gated, game.nftHulls): o.hulls = { address: [owned catalog hull ids] } frozen at the K ledger by every node (tickets.huntConfig,
  // part of cfgHash) -> the ownership check is a pure Set lookup inside the journal step (deterministic on every node). Port of droplet hunt-room
  // applyHull/verifyHull (300-314 / 288-295): the client only ASKS for a hull (_join.nft or state.nft); not owned / unknown -> base hull 86.
  // Absent o.hulls -> byte-identical t2249 behaviour and state hash (nft stays 0, no 'hull' events from the core).
  const HULLS = o.hulls && typeof o.hulls === 'object' ? o.hulls : null;
  const wantOf = v => Math.max(0, Math.min(20, Math.floor(Number(v) || 0)));
  function verifyHull(address, want) {   // -> { nft, denied, why } (droplet verifyHull shape, owned list from cfg)
    if (!want) return { nft: 0, denied: 0, why: null };
    if (!nftShipHp(want)) return { nft: 0, denied: want, why: 'unknown-hull' };
    const owned = Array.isArray(HULLS[address]) ? HULLS[address] : [];
    return owned.includes(want) ? { nft: want, denied: 0, why: null } : { nft: 0, denied: want, why: 'not-owned' };
  }
  const hullDeniedEn = v => v.why === 'not-owned' ? `Hull NFT #${v.denied} is not in this wallet (official mint issuer) - base ship` : `Hull #${v.denied} is unknown - base ship`;
  function applyHull(p, want) {   // droplet applyHull: in combat the hull never heals (hp <= new max); outside combat hp = max
    p.nftWant = want; const v = verifyHull(p.address, want), changed = v.nft !== (p.nft || 0);
    p.nft = v.nft; const max = hullMaxFor(p.address, p.nft), combatNow = p.alive && (room.phase === 'hunt' || room.phase === 'extract');
    p.hp = combatNow ? Math.min(p.hp, max) : max; p.max = max;
    if (v.denied) send(p, { t: 'hull', nft: p.nft, max: p.max, hp: p.hp, denied: v.denied, why: v.why, reason: hullDeniedEn(v) });
    else if (changed) send(p, { t: 'hull', nft: p.nft, max: p.max, hp: p.hp, denied: 0 });
    if (changed) all({ t: 'peer', ...pub(p) }, p);
    return v;
  }
  // t2632 (settings-gated, game.lateWaitMs > 0): a paid seat that never entered keeps an EMPTY hunt open only for lateWaitMs of hunt time
  // after the start (it may still enter while others play). Absent -> byte-identical behaviour and state hash (t1331u H2: waits to the end).
  const LATE_WAIT = Number.isFinite(o.lateWaitMs) && o.lateWaitMs > 0 ? o.lateWaitMs : 0, T0 = room.tick * TICK_MS;
  const planOf = p => { const a = p && p.authority; return a && a.volleyCounts ? { start: a.volleyIndex, counts: a.volleyCounts.slice() } : null; };
  const timings = { huntMs: o.huntMs || C.HUNT_MS, extractMs: o.extractMs || C.EXTRACT_MS,
    resumeGraceMs: o.resumeGraceMs ?? RESUME_GRACE_MS, reconnectGraceMs: o.reconnectGraceMs ?? RECONNECT_GRACE_MS, staleMs: o.staleMs ?? STALE_MS };
  // event digest: every broadcast/unicast message is folded into a running sha256 (covers bullets/guard state that live inside createCombat)
  const evh = createHash('sha256'); const events = o.keepEvents ? [] : null;
  const fold = (to, m) => { const s = JSON.stringify(m); evh.update((to || '*') + '>' + s + '\n'); if (events) events.push([room.tick, to, m]); if (o.onEvent) o.onEvent(room.tick, to || '*', s); };   // phase 4: player feed (read-only)
  const all = (m, except) => fold(except ? '!' + except.address : '*', m);
  const send = (p, m) => fold(p && p.address, m);
  // t2721: log-only notes for drops that emit no event (hash-neutral: not folded, not journaled, no state read-modify, no clock/rng). Leader gateway -> hunt-log.
  const note = (kind, f) => { if (o.onNote) try { o.onNote(kind, { ...f, tick: room.tick }); } catch {} };
  const bucket = (rate, t) => ({ rate, tokens: rate, at: t });
  const take = b => { const t = now(); b.tokens = Math.min(b.rate, b.tokens + (t - b.at) / 1000 * b.rate); b.at = t; if (b.tokens < 1) return false; b.tokens--; return true; };
  const ghpOf = t => { const hp0 = t.guardHp || C.GUARD_HP; if (!Array.isArray(t.ghp) || t.ghp.length !== t.guards) t.ghp = Array.from({ length: Math.max(0, t.guards | 0) }, () => hp0); return t.ghp; };
  const safe = p => !!C.safeFor(room.world, p, p.address, C.SAFE_RADIUS);
  const huntCombat = p => !!(p && p.role === 'hunter' && !p.sessionDead && (room.phase === 'hunt' || room.phase === 'extract'));
  const dockPhase = huntCombat;
  const livePeer = p => !!(p?.joined && p.alive && p.hp > 0 && !p.dead && huntCombat(p));
  const capCargo = (p, v) => { v = Math.max(0, Math.floor(+v || 0)); return Math.min(v, Math.max(0, Math.floor(p.held || 0))); };
  const aliveHunters = () => [...room.peers.values()].filter(p => p.role === 'hunter' && !p.sessionDead);
  const lootable = t => !t.local && t.coins > 0 && (o.mode === 'tickets' || t.fromTickets || t.fromBank);
  const lootLeft = () => { let n = 0; for (const t of room.treasures.values()) if (lootable(t)) n++; return n; };
  const carrying = p => Math.max(Math.floor(p.held || 0), capCargo(p, p.cargo));
  const pub = p => ({ address: p.address, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, hp: p.hp, max: p.max, cargo: p.cargo, alive: p.alive, role: p.role, nft: p.nft || 0 });
  function adopt(n, extra) {
    const t = n.treasure;
    const e = { address: n.address, coins: t.coins, coins0: t.coins0, guards: t.guards, guards0: t.guards0, perGuard: t.perGuard, share: t.share, by: null };
    if (t.guardHp) e.guardHp = t.guardHp; if (t.jackpot) e.jackpot = true; if (t.fromBank) e.fromBank = true; if (t.fromTickets) e.fromTickets = true;
    if (extra) Object.assign(e, extra);
    room.treasures.set(n.address, e); return e;
  }
  function serverDamage(v, dmg, by, attacker = null) {
    if (!livePeer(v) || (attacker && !take(attacker.hits))) return;
    v.hp = Math.max(0, v.hp - dmg);
    all({ t: 'hurt', target: v.address, hp: v.hp, dmg, by, kind: attacker ? 'pvp' : 'pve' });
    if (v.hp > 0) return;
    const lost = capCargo(v, v.held); v.cargo = 0; v.held = 0; v.banked = true; v.alive = false; v.dead = true;
    room.banked.death += lost;
    all({ t: 'kill', target: v.address, by, cargo: lost, kind: attacker ? 'pvp' : 'pve' });
    markDead(v);
  }
  function markDead(p) {
    if (p.sessionDead) return;
    p.sessionDead = true; p.alive = false; p.dead = true; p.role = 'spectator'; p.hp = 0; room.dead.add(p.address);
    send(p, { t: 'locked', session: room.session, role: 'spectator' }); all({ t: 'peer', ...pub(p) });
    checkWipe();
  }
  function serverGuardHit(p, address, i, dmg) {
    const t = room.treasures.get(address);
    // t2721: same short-circuit order as before (take() only runs when the earlier checks pass) -> identical token use; only the reason is recorded
    const why = !livePeer(p) ? 'role' : !t ? 'unknown' : t.coins <= 0 ? 'empty' : !take(p.hits) ? 'rate' : null;
    if (why) { note('guard-drop', { a: p.address, chest: address, i, why, dmg, jackpot: !!(t && t.jackpot) }); return false; }
    const hp = ghpOf(t); if (i < 0 || i >= hp.length) { note('guard-drop', { a: p.address, chest: address, i, why: 'index', n: hp.length, dmg, jackpot: !!t.jackpot }); return false; }
    hp[i] = Math.max(0, hp[i] - dmg);
    if (hp[i] > 0) { all({ t: 'guard-hp', address, i, hp: hp[i], dmg, by: p.address, ghp: hp.slice() }); return false; }
    hp.splice(i, 1); t.guards = hp.length; p.guardKills = (p.guardKills || 0) + 1;
    all({ t: 'guards', address, guards: t.guards, by: p.address, ki: i, dmg, ghp: hp.slice() }); return true;
  }
  function roamHit(p, m) {
    if (!room.roamers) return;
    const k = Math.floor(+m.k); const r = Number.isInteger(k) ? room.roamers[k] : null; if (!r) return;
    if (!huntCombat(p) || !p.alive || p.dead) return send(p, { t: 'roam-miss', k, why: 'role' });
    if (!take(p.hits)) { note('roam-drop', { a: p.address, k, why: 'rate' }); return; }
    if (r.deadUntil) return send(p, { t: 'roam-miss', k, why: 'dead' });
    const d = C.dist(p, r); if (d > R_HIT + HIT_SLACK) return send(p, { t: 'roam-miss', k, why: 'range', d: Math.round(d) });
    if (safe(p)) return send(p, { t: 'roam-miss', k, why: 'selfSafe' });
    const res = RM.hit(r, m.dmg, now()); if (!res.ok) return send(p, { t: 'roam-miss', k, why: res.why });
    if (!res.killed) { if (!r.target && !r.returning && C.dist(r, p) <= RM.AGGRO * 1.6) { r.target = p.address; all({ t: 'roam-aggro', k, target: p.address, provoked: true }); } all({ t: 'roam-hurt', k, hp: r.hp, dmg: res.dmg, by: p.address }); return; }
    p.roamKills = (p.roamKills || 0) + 1; all({ t: 'roam-kill', k, by: p.address, respawnMs: res.respawnMs, x: r.x, y: r.y, z: r.z });
  }
  const combat = createCombat({ room, live: livePeer, safe, emit: all, send, note, damage: serverDamage, guardHit: serverGuardHit, roamHit: (p, k, dmg) => roamHit(p, { k, dmg }), now, rnd });

  function startExtract(t, reason) {
    room.phase = 'extract'; room.phaseUntil = t + timings.extractMs; room.endReason = reason || 'timeout';
    all({ t: 'phase', phase: 'extract', leftMs: timings.extractMs, session: room.session, warn: room.endReason === 'cleared' ? 'cleared' : 'extract', reason: room.endReason });
  }
  function checkCleared() { if (!room.world || room.phase !== 'hunt' || lootLeft() > 0) return false; startExtract(now(), 'cleared'); checkClearedDone(); return true; }
  function checkClearedDone() { if (!room.world || room.phase !== 'extract' || room.endReason !== 'cleared') return false; if (aliveHunters().some(p => carrying(p) > 0)) return false; endSession('cleared'); return true; }
  function checkWipe() { if (room.world && room.peers.size && (room.phase === 'hunt' || room.phase === 'extract') && !aliveHunters().length && !parkedWaiting()) { endSession('wipe'); return; } checkClearedDone(); }   // t833u: wait for the dropped
  // t833u: parked hunters still inside RESUME_GRACE; t1331u H2: a paid seat that never entered may enter as hunter until the end of hunt/extract
  function parkedWaiting() {
    const t = now(); for (const [a, r] of room.parked) if (r.until > t && !room.peers.has(a)) return true;
    if ((room.phase === 'hunt' || room.phase === 'extract') && (!LATE_WAIT || t < T0 + LATE_WAIT)) for (const a of room.latePaid) if (!room.dead.has(a) && !room.parked.has(a)) return true;
    return false;
  }
  const holdingEmpty = () => !!room.world && !room.peers.size && (room.phase === 'hunt' || room.phase === 'extract') && parkedWaiting();
  function endSession(reason = 'wipe') {
    if (!room.world || room.phase === 'end') return null;
    let left = 0, stars = 0;
    for (const t of room.treasures.values()) if (!t.local && t.coins > 0) { if (o.mode === 'tickets' || t.fromTickets || t.fromBank) { left += t.coins; stars++; } t.coins = 0; t.guards = 0; }
    let cargoBanked = 0;
    if (reason === 'timeout' || reason === 'cleared') for (const p of room.peers.values()) { const c = capCargo(p, p.cargo); p.cargo = 0; p.held = 0; cargoBanked += c; }
    room.banked.sweep = left; room.banked.cargo = cargoBanked;
    const payouts = []; for (const p of room.peers.values()) if ((p.balance || 0) > 0) payouts.push({ address: p.address, balance: p.balance });
    for (const [address, balance] of room.owed) if (balance > 0 && !payouts.some(r => r.address === address)) payouts.push({ address, balance });   // early leavers (live room.owed)
    const msg = { t: 'session-end', reason, banked: left, cargoBanked, stars, payouts, session: room.session };
    all(msg); room.phase = 'end'; room.endReason = reason;
    const paid = payouts.reduce((a, r) => a + r.balance, 0), placed = room.pool ? room.pool.placed : 0;
    room.result = { reason, endTick: room.tick, payouts, banked: left, cargoBanked, deathBanked: room.banked.death, stars, placed, paid,
      repairs: [...room.peers.values()].filter(p => p.repairUsed).length * REPAIR_COST + room.repairsGone, leaveBanked: room.leaveBanked, toNextHunt: placed - paid };
    return msg;
  }

  // a fresh hunter at its own dock (= live beginHunt / t1328 late admit): full hull, empty hold. Authority ids are derived from the seed.
  function makePeer(address, want = 0) {
    const node = room.world.byAddr[address], seat = room.seats.get(address);
    const nft = HULLS ? verifyHull(address, want).nft : 0, max = hullMaxFor(address, nft);
    const p = { address, nft, cid: seat.i + 1, ...spawnPosition(C, node), yaw: 0, pitch: 0, hp: max, max, cargo: 0, held: 0, balance: 0, looted: 0, repairUsed: false,
      role: 'hunter', alive: true, banked: false, sessionDead: false, dead: false, joined: true, firePlat: 'mouse',
      hits: bucket(HITS_PER_SEC, now()), fires: bucket(FIRES_PER_SEC, now()), gfires: bucket(GUARD_FIRES_PER_SEC, now()),
      conn: null, lastIn: now(), blip: 0 };
    if (HULLS) p.nftWant = want;
    const a = newAuthority(p, now());
    const id = createHash('sha256').update('auth|' + seed + '|' + address + (seat.n ? '|' + seat.n : '')).digest('hex');
    a.epoch = id.slice(0, 24); a.ref = id.slice(24, 36); resetVelocity(a, p, now());
    seat.n = (seat.n || 0) + 1;
    return p;
  }

  // ---- start (= live skipLobby/finishBeginHunt with the paid roster fixed by the journal) ----
  function start() {
    // t2835: o.docks = payers whose raven licence the cluster proved on the K ledger (tickets.huntConfig, part of cfgHash) -> a TEMPORARY dock for THIS hunt
    //   only (game/temp-docks.mjs: laid out last, baseline docks never move). Built once here = between hunts; nothing changes mid-hunt. No docks -> as before.
    room.world = C.buildWorld(applyTempDocks(o.starmap, o.docks), { seed });
    room.session = o.session || (seed + '#' + room.sessionN);
    const players = o.players.slice();
    for (const [i, address] of players.entries()) {
      // t2835 (Lexx 00:36 12.12): a payer whose wallet is not a raven dock on this map (licence holder RVG=1/REG=1 missing from starmap-active.json) used to THROW here
      //   -> createHunt failed on every node -> no hunt for ANY player. Now: no seat, no ship (a ship needs its own dock), listed in room.noDock; R refunds the ticket
      //   (requireJoin sessions: refundRows counts noDock like a never-joined seat). Same result on every node (pure function of cfg.players + the map).
      //   Sessions where every payer has a dock are byte-identical (state hash, events, rng untouched: seat index i, pool, roamer grid still use the full payer list).
      const node = room.world.byAddr[address]; if (!node || !C.isRaven(room.world, address)) { room.noDock.add(address); note('no-dock', { a: address }); continue; }
      room.seats.set(address, { i });
      // o.requireJoin (cluster): every seat enters by its own signed {t:'_join'} (t1378 hub entry / t1328 late payer); else all present at start (bots, live-diff)
      if (o.requireJoin) room.latePaid.add(address); else room.peers.set(address, makePeer(address));
    }
    const coins = o.mode === 'tickets' ? players.length * TICKET_PRICE : Number(o.treasureXah);
    const split = ticketPoolSplit(coins);
    const tag = o.mode === 'tickets' ? '|tickets|' : '|hookG|';
    const placed = C.placeTicketPool(room.world, split, seed + tag + room.sessionN, { guardHpX: JACKPOT_GUARD_HP_X });
    const flag = o.mode === 'tickets' ? { fromTickets: true } : { fromBank: true, fromLedger: true };
    for (const n of placed.small) adopt(n, flag);
    if (placed.jackpot) adopt(placed.jackpot, { ...flag, jackpot: true });
    room.pool = { ...split, pool: coins, placed: placed.placed, unplaced: placed.unplaced, jackpotAt: placed.jackpot ? placed.jackpot.address : null };
    room.roamers = RM.make(seed, RM.gridFor(players.length)); room.roamAt = now();
    room.phase = 'hunt'; room.phaseUntil = now() + timings.huntMs;
    all({ t: 'phase', phase: 'hunt', session: room.session, pool: room.pool });
  }

  // ---- inputs (journal ops), same validation order as live handle() ----
  const gameplay = new Set(['state', 'fire', 'loot', 'unload', 'repair']);
  // ---- stage 2: presence (t833u park/resume, t1331u H6 reconnect grace, t834u one window, t1328/t1378 late paid seat) ----
  // Journal ops are signed by the seat's session key (node.mjs checkInputs), so a '_join' IS the proof that live got from resumeKey/sid.
  // The only unsigned op is the leader's ['', {t:'_drop', a}] (socket closed); the core accepts it only after STALE_MS of silence from
  // that seat, so a faulty leader cannot park a player who is still sending input (it can only withhold inputs, which it can anyway).
  const inHunt = () => room.phase === 'hunt' || room.phase === 'extract';
  function welcomeTo(p, extra) { if (VPJ && p && p.authority) combat.plan(p); send(p, { ...welcome(p.address), ...extra }); all({ t: 'peer', ...pub(p), joined: true }, p); }
  // t2758: right after the welcome of a NEW ship (gated): {t:'hull'} with the verified hull; a refused request also carries denied/why/reason
  function hullHello(p) { if (!HULLS) return; const v = verifyHull(p.address, p.nftWant || 0);
    send(p, v.denied ? { t: 'hull', nft: p.nft, max: p.max, hp: p.hp, denied: v.denied, why: v.why, reason: hullDeniedEn(v) } : { t: 'hull', nft: p.nft, max: p.max, hp: p.hp, denied: 0 }); }
  function join(address, m) {
    const seat = room.seats.get(address); if (!seat) return;                         // not a paid seat of this hunt: viewers use the view feed
    const conn = m.c == null ? null : String(m.c).slice(0, 64);
    if (room.dead.has(address)) return fold(address, { t: 'reject', code: 'session-dead', session: room.session });
    const cur = room.peers.get(address);
    if (cur) {                                                                        // same key = same player: newest window owns the ship
      if (cur.blip) { cur.blip = 0; cur.conn = conn; cur.lastIn = now(); return welcomeTo(cur, { handover: { reconnect: true, cargo: cur.cargo || 0, balance: cur.balance || 0, hp: cur.hp } }); }
      if (cur.conn != null && cur.conn !== conn) fold(address, { t: 'kicked', handover: true, conn: cur.conn, reason: 'This raven continued in another window' });   // t834u takeOver
      cur.conn = conn; cur.lastIn = now();
      return welcomeTo(cur, { handover: { reconnect: false, cargo: cur.cargo || 0, balance: cur.balance || 0, hp: cur.hp } });
    }
    if (!inHunt()) return;
    const pk = room.parked.get(address);
    if (pk && pk.until === 0)   // t2350: a FINAL leave (dock exit / "finish hunt") is final: never resumed, reward is settled at the session end (owed stays)
      return fold(address, { t: 'reject', code: 'session-finished', session: room.session, reason: 'You already finished this hunt. Your reward is paid when the session closes.' });
    if (pk) {                                                                         // t833u: back as the same hunter until the end of the session
      const p = makePeer(address, HULLS ? wantOf(m.nft) : 0); p.conn = conn;
      p.balance = Math.max(0, Math.floor(room.owed.get(address) || 0)); room.owed.delete(address);
      p.hp = pk.hp > 0 ? Math.min(p.max, pk.hp) : p.max; p.repairUsed = !!pk.repairUsed; p.looted = pk.looted || 0;
      if (p.repairUsed) room.repairsGone -= REPAIR_COST;
      room.parked.delete(address); room.peers.set(address, p);
      welcomeTo(p, { resumed: { cargoBanked: pk.cargoBanked || 0, balance: p.balance, hp: p.hp } }); return hullHello(p);
    }
    if (room.latePaid.has(address)) {                                                 // t1378 / t1328: paid seat enters straight from the hub as a hunter
      const p = makePeer(address, HULLS ? wantOf(m.nft) : 0); p.conn = conn; room.latePaid.delete(address); room.peers.set(address, p);
      welcomeTo(p, { lateAdmit: true }); return hullHello(p);
    }
  }
  function leave(p, opts = {}) {
    if (!p || room.peers.get(p.address) !== p || room.phase === 'end') return;
    const hunting = inHunt();
    // t1331u H6: drop of a live hunter — ship, hold, position, HP stay RECONNECT_GRACE (it can still be shot); explicit leave skips the grace
    if (!opts.final && !opts.graceDone && timings.reconnectGraceMs > 0 && hunting && p.role === 'hunter' && !p.sessionDead && !p.dead && p.alive) {
      if (!p.blip) p.blip = now() + timings.reconnectGraceMs; return;
    }
    p.blip = 0;
    if (hunting && p.role === 'hunter' && !p.sessionDead && !p.dead) {               // t833u: hold → bank (as on death), park for resume
      const c = carrying(p); p.cargo = 0; p.held = 0; p.alive = false; room.leaveBanked += c;
      room.parked.set(p.address, { hp: p.hp, max: p.max, repairUsed: !!p.repairUsed, looted: p.looted || 0, cargoBanked: c, at: now(), until: opts.final ? 0 : now() + timings.resumeGraceMs });
    }
    if (hunting && (p.balance || 0) > 0) room.owed.set(p.address, Math.floor(p.balance));   // unloaded balance → paid at the end (live room.owed)
    if (p.repairUsed) room.repairsGone += REPAIR_COST;
    room.peers.delete(p.address); p.joined = false;
    all({ t: 'gone', address: p.address });
    if (!room.peers.size) { if (holdingEmpty()) return; endSession('empty'); return; }   // t831u: last one out — same settlement as wipe
    checkWipe();
  }
  function system(m) {
    if (!m || typeof m !== 'object' || room.phase === 'end') return;
    if (m.t === '_drop') { const p = room.peers.get(String(m.a || '')); if (p && !p.blip && now() - (p.lastIn || 0) >= timings.staleMs) leave(p, {}); }
  }
  function presenceClock() {
    if (!inHunt()) return;
    const t = now();
    for (const p of [...room.peers.values()]) if (p.blip && p.blip <= t) { leave(p, { graceDone: true }); if (room.phase === 'end') return; }
    if (room.parked.size && !parkedWaiting()) { if (!room.peers.size) endSession('empty'); else checkWipe(); }   // grace over → delayed wipe / empty
    else if (LATE_WAIT && room.world && !room.peers.size && !room.parked.size && room.latePaid.size && !parkedWaiting()) endSession('empty');   // t2632: nobody ever entered
  }
  function input(address, m) {
    if (address === '') return system(m);
    if (m && m.t === '_join' && room.phase !== 'end') return join(address, m);
    const p = room.peers.get(address);
    if (!p || !p.joined || !m || typeof m !== 'object' || room.phase === 'end') {   // t2840 zs: an unload here was dropped silently -> explicit reply (seated payers only)
      if (m && typeof m === 'object' && m.t === 'unload' && (p || room.seats.has(address))) { const why = room.phase === 'end' ? 'ended' : 'not-joined'; fold(address, { t: 'unloadDenied', why, balance: p ? p.balance || 0 : 0 }); note('unload-deny', { a: address, why, phase: room.phase }); }
      return;
    }
    if (m.c != null && p.conn != null && String(m.c) !== p.conn) { if (o.onNote) note('in-label', { a: address, t: m.t, have: p.conn, got: String(m.c).slice(0, 64), seq: m.seq }); return; }              // t834u: the replaced window's inputs are ignored (t2721: log-only note with both labels)
    p.lastIn = now();
    if (m.t === '_leave') return leave(p, { final: !!m.final });
    if (gameplay.has(m.t) && !protocol(p, m, now())) { if (o.onNote) { const ev = p.authority && p.authority.evidence, last = ev && ev[ev.length - 1]; const au = p.authority, ep = v => typeof v === 'string' ? v.slice(0, 4) : typeof v; note('in-proto', { a: address, t: m.t, why: last ? last.code : '?', seq: m.seq, haveEp: au ? ep(au.epoch) : null, gotEp: ep(m.epoch), haveSeq: au ? au.seq : null, gotSeq: Number.isSafeInteger(m.seq) ? m.seq : typeof m.seq }); } return; }   // t2721: log-only reason (read of the evidence protocol() just wrote); t2723: + have/got epoch prefix (4 hex of the 24, never the token) and seq (read only; protocol() leaves a.seq unchanged on a reject)
    switch (m.t) {
      case 'state': {
        const px = p.x, py = p.y, pz = p.z; const mv = {}; if (!movement(p, m, { C, stats: weaponStats(p.nft), now: now(), pinned: C.flightMode({ ...p, started: true, phase: room.phase }) === 'pinned', out: mv })) { if (!(now() - (p.corrAt ?? -1e9) < CORR_MIN_MS)) { p.corrAt = now(); send(p, { t: 'correction', x: p.x, y: p.y, z: p.z, reason: 'movement', d: mv.d, allowed: mv.allowed }); } if (o.onNote) { const ev = p.authority && p.authority.evidence, last = ev && ev[ev.length - 1]; note('state-rej', { a: address, why: last ? last.code : '?', node: [p.x, p.y, p.z], client: [m.x, m.y, m.z], seq: m.seq }); } return; }   // t2370: one correction per 200 ms (not one per bunched state) + distance/allowance
        if (o.onNote) note('state-ok', { a: address, node: [px, py, pz], client: [m.x, m.y, m.z], seq: m.seq });
        if (HULLS && m.nft !== undefined) { const want = wantOf(m.nft); if (want !== (p.nftWant != null ? p.nftWant : p.nft || 0)) applyHull(p, want); }   // t2758: droplet 1973-1975 (change only via the ownership check)
        p.max = hullMaxFor(p.address, p.nft); p.cargo = capCargo(p, p.held);
        all({ t: 'peer', ...pub(p) }, p); return;
      }
      case 'fire': {
        const rej = () => VPJ && planOf(p) ? { t: 'fire-rejected', requestSeq: m.seq, plan: planOf(p) } : { t: 'fire-rejected', requestSeq: m.seq };
        if (!livePeer(p)) return send(p, rej());
        if (!take(p.fires)) { note('fire-drop', { a: p.address, why: 'rate', seq: m.seq }); return send(p, rej()); }
        if (![m.dx, m.dy, m.dz].every(v => typeof v === 'number' && Number.isFinite(v)) || !combat.fire(p, m)) { note('fire-drop', { a: p.address, why: 'rejected', seq: m.seq, mvi: m.volleyIndex, svi: p.authority && p.authority.volleyIndex }); send(p, rej()); }
        else p.shotsFired = (p.shotsFired || 0) + 1;
        return;
      }
      case 'loot': {
        const a = String(m.address || '');
        if (room.phase === 'extract') return send(p, { t: 'lootDenied', address: a, why: 'extract' });
        if (!livePeer(p)) return send(p, { t: 'lootDenied', address: a, why: 'role' });
        const t = room.treasures.get(a);
        if (!t || !room.world.byAddr[a]) return send(p, { t: 'lootDenied', address: a, why: 'unknown' });
        if (t.coins <= 0) return send(p, { t: 'lootDenied', address: a, by: t.by, why: 'empty' });
        if (t.guards > 0) return send(p, { t: 'lootDenied', address: a, why: 'guarded', guards: t.guards, ghp: ghpOf(t).slice() });
        const node = room.world.byAddr[a];
        if (node && C.dist(p, node) > C.SHOP_RADIUS + LOOT_SLACK) return send(p, { t: 'lootDenied', address: a, why: 'far' });
        if (o.mode !== 'tickets' && !(t.fromTickets || t.fromBank)) return send(p, { t: 'lootDenied', address: a, why: 'unfunded' });
        const c = t.coins; t.coins = 0; t.guards = 0; t.by = p.address; p.looted = (p.looted || 0) + c; p.held = (p.held || 0) + c; p.cargo = p.held;
        all({ t: 'looted', address: a, by: p.address, coins: c });
        checkCleared(); return;
      }
      case 'unload': {
        if (!livePeer(p)) { const why = p.role === 'hunter' ? 'phase' : 'role'; note('unload-deny', { a: p.address, why }); return send(p, { t: 'unloadDenied', why, balance: p.balance || 0 }); }
        const home = room.world.byAddr[p.address];
        if (!C.unloadDock(room.world, p, home, C.SHOP_RADIUS + UNLOAD_SLACK)) { note('unload-deny', { a: p.address, why: 'dock', d: home ? Math.round(C.dist(p, home)) : null }); return send(p, { t: 'unloadDenied', why: 'dock', balance: p.balance || 0 }); }
        const c = capCargo(p, p.cargo); if (!c) { note('unload-deny', { a: p.address, why: 'empty' }); return send(p, { t: 'unloadDenied', why: 'empty', balance: p.balance || 0 }); }
        p.cargo = 0; p.held = Math.max(0, (p.held || 0) - c); p.balance = (p.balance || 0) + c;
        send(p, { t: 'unloaded', coins: c, balance: p.balance, cargo: 0 }); note('unload-ok', { a: p.address, coins: c, bal: p.balance });
        checkClearedDone(); return;
      }
      case 'repair': {
        const cost = REPAIR_COST;
        if (!livePeer(p)) return send(p, { t: 'repairDenied', why: p.role === 'hunter' ? 'phase' : 'role', cost });
        const home = room.world.byAddr[p.address];
        if (!C.unloadDock(room.world, p, home, C.SHOP_RADIUS + UNLOAD_SLACK)) return send(p, { t: 'repairDenied', why: 'dock', cost });
        if (p.repairUsed) return send(p, { t: 'repairDenied', why: 'used', cost });
        if (p.hp >= p.max) return send(p, { t: 'repairDenied', why: 'full', cost });
        if ((p.balance || 0) < cost) return send(p, { t: 'repairDenied', why: 'balance', cost });
        p.balance -= cost; p.repairUsed = true; p.hp = p.max; p.repairLock = now() + 1500;
        send(p, { t: 'repaired', cost, balance: p.balance, hp: p.hp, max: p.max, repairUsed: true, cargo: p.cargo || 0 });
        all({ t: 'peer', ...pub(p) }, p); return;
      }
    }
  }

  function roamTick() {
    const t = now(); if (!room.world || !room.roamers) return;
    const dt = Math.max(0, Math.min(1, (t - (room.roamAt || t)) / 1000)); room.roamAt = t;
    const hunters = [...room.peers.values()].filter(p => dockPhase(p) && p.alive && !p.dead && p.hp > 0);
    const ev = RM.step(room.roamers, dt, t, hunters, safe, roamRnd);
    for (const e of ev) {
      const r = room.roamers[e.k];
      if (e.t === 'aggro') all({ t: 'roam-aggro', k: e.k, target: e.target });
      else if (e.t === 'calm') all({ t: 'roam-calm', k: e.k, target: e.target, why: e.why });
      else if (e.t === 'spawn') all({ t: 'roam-spawn', k: e.k, x: r.x, y: r.y, z: r.z, hp: r.hp });
      else if (e.t === 'fire') { const tg = room.peers.get(e.target); if (tg) combat.enemyFire(r, tg, 'roam', { k: e.k }, e.j, e.in); }
      if (room.phase === 'end') return;
    }
  }
  function clock() { presenceClock(); if (room.phase === 'end') return; const t = now(); let g = 0; while ((room.phase === 'hunt' || room.phase === 'extract') && t >= room.phaseUntil && g++ < 4) { if (room.phase === 'hunt') startExtract(t); else endSession(room.endReason || 'timeout'); } }

  // one tick: journal inputs for this tick (in journal order), then combat; every 5th tick roamers; every 20th the phase clock
  function step(inputs = []) {
    room.tick++;
    for (const [address, m] of inputs) { input(address, m); if (room.phase === 'end') break; }
    if (room.phase !== 'end') combat.step();
    if (room.phase !== 'end' && room.tick % ROAM_EVERY === 0) roamTick();
    if (room.phase !== 'end' && room.tick % CLOCK_EVERY === 0) clock();
    return room.phase;
  }
  const r1 = v => Math.round(v * 1000) / 1000;
  function stateHash() {
    const h = createHash('sha256');
    h.update(JSON.stringify([room.tick, room.phase, room.phaseUntil, room.endReason, room.rngA, room.rngB, room.banked]));
    for (const p of room.peers.values()) h.update(JSON.stringify([p.address, r1(p.x), r1(p.y), r1(p.z), p.hp, p.max, p.cargo, p.held, p.balance, p.looted, p.repairUsed, p.alive, p.dead, p.role, p.authority.seq, p.authority.volleyIndex ?? null]));
    for (const t of room.treasures.values()) h.update(JSON.stringify([t.address, t.coins, t.guards, t.ghp || null, t.by]));
    for (const r of room.roamers || []) h.update(JSON.stringify([r.k, r1(r.x), r1(r.y), r1(r.z), r.hp, r.deadUntil, r.target, r.cd ?? 0]));
    h.update(JSON.stringify(combat.stats()));
    // stage 2 presence state — folded only once used, so pre-stage-2 journals keep their hashes
    if (o.requireJoin || room.parked.size || room.owed.size || room.leaveBanked || room.repairsGone || [...room.peers.values()].some(p => p.blip || p.conn != null))
      h.update(JSON.stringify(['P2', [...room.seats.keys()].map(a => { const p = room.peers.get(a); return [a, p ? [p.conn, p.blip, p.lastIn] : null, room.parked.get(a) || null, room.owed.get(a) || 0, room.latePaid.has(a)]; }), room.leaveBanked, room.repairsGone]));
    h.update(evh.copy().digest());
    return h.digest('hex');
  }
  // phase 4: live-protocol 'welcome' view for a (re)connecting player. READ-ONLY: never calls combat.plan (that would draw from the rng)
  function welcome(address) {
    const p = room.peers.get(address), a = p && p.authority;
    return { t: 'welcome', cluster: true, tick: room.tick, serverTime: now(), seed, mode: o.mode, session: room.session, phase: room.phase,
      leftMs: room.phaseUntil ? Math.max(0, room.phaseUntil - now()) : 0, pool: room.pool,
      you: p ? { ...pub(p), held: p.held || 0, balance: p.balance || 0, looted: p.looted || 0, repairUsed: !!p.repairUsed, dead: !!p.dead } : null,
      peers: [...room.peers.values()].filter(q => q !== p).map(pub),
      treasures: [...room.treasures.values()].map(t => ({ address: t.address, coins: t.coins, guards: t.guards, ghp: t.ghp ? t.ghp.slice() : null, by: t.by || null, jackpot: !!t.jackpot })),
      guards: p ? combat.snap(p) : [], roamers: (room.roamers || []).map(r => ({ k: r.k, x: r.x, y: r.y, z: r.z, hp: r.hp, deadUntil: r.deadUntil || 0, target: r.target || null })),
      epoch: a ? a.epoch : null, connectionRef: a ? a.ref : null, authSeq: a ? a.seq : 0,
      volleyPlan: a && a.volleyCounts ? { start: a.volleyIndex, counts: a.volleyCounts.slice() } : { start: a && a.volleyIndex || 0, counts: null } };
  }
  start();
  return { room, welcome, rulesView: () => rulesView(room, combat.stats()), step, stateHash, input, combat, events, now, seed, get result() { return room.result; }, timings,
    peer: a => room.peers.get(a), treasures: () => [...room.treasures.values()] };
}

// replay a whole journal: [{tick, ops:[[address, msg]]}] → { hashes per tick, result }
export function replay(cfg, journal, { maxTicks = Infinity, onTick } = {}) {
  const h = createHunt(cfg), byTick = new Map();
  for (const e of journal) byTick.set(e.tick, (byTick.get(e.tick) || []).concat(e.ops));
  const hashes = [];
  while (h.room.phase !== 'end' && h.room.tick < maxTicks) { h.step(byTick.get(h.room.tick + 1) || []); const s = h.stateHash(); hashes.push(s); onTick && onTick(h, s); }
  return { hunt: h, hashes, result: h.result };
}

// Rule-level view of a room (works on the live createRoom().room too) — used by the live-vs-sim comparison.
export function rulesView(room, combatStats) {
  const r1 = v => Math.round(v * 1000) / 1000;
  return {
    phase: room.phase === 'end' ? 'end' : room.phase, phaseUntil: room.phaseUntil, endReason: room.endReason || null,
    peers: [...room.peers.values()].map(p => [p.address, r1(p.x), r1(p.y), r1(p.z), p.hp, p.max, p.cargo || 0, p.held || 0, p.balance || 0, p.looted || 0, !!p.repairUsed, !!p.alive, !!p.dead, p.role, p.authority.seq, p.authority.volleyIndex ?? null]),
    treasures: [...room.treasures.values()].map(t => [t.address, t.coins, t.guards, t.ghp ? t.ghp.slice() : null, t.by || null]),
    roamers: (room.roamers || []).map(r => [r.k, r1(r.x), r1(r.y), r1(r.z), r.hp, r.deadUntil, r.target, r1(r.cd || 0)]),
    combat: combatStats,
  };
}
