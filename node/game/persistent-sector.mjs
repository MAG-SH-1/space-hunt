// Space Hunt persistent sector — prototype rules (captain idea 14.12, order «Начинай строить» 18.12 17:06 Kyiv).
// One always-running sector. A player enters whenever by a paid ticket; no lobby, no waiting for other players.
// Pure deterministic logic on top of the live cosmos.js rules (same module the live node core and client use).
// Time is injected (nowMs) so tests and replays are deterministic. No ledger, no hook, no network here.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
export const C = require('./live/3d/cosmos.js');
const RM = require('./live/3d/roamers.js');
import { createCombat, weaponStats } from './persistent-combat.mjs';   // live server-authority combat (shots, guard fire, damage)
import { makeRng } from './hunt-core.mjs';   // seeded deterministic rng (state kept in the sector)   // roaming Wardspike guards: the live shared logic (grid, patrol, aggro, fire timing, 90 s)

// "two screens": one screen ~= horizontal span seen at the default chase camera. Not measured in the game; configurable.
export const DEFAULTS = Object.freeze({
  playMs: C.HUNT_MS,            // personal play time from entry; default = current hunt duration (25 min). Captain did not confirm 10–12 min.
  extractMs: C.EXTRACT_MS,      // personal extract window after the personal timer hits zero (as the current hunt: 60 s, dock + unload only)
  ticketPrice: C.TICKET_PRICE,  // coins added to the sector per ticket
  playerLimit: 16,              // current session seat cap (ops cap 16). Real limit unknown until a bot load test.
  warnMs: [C.CLOCK_WARN_5_MS || 300000, 60000],   // warnings before the end of the PERSONAL timer (old hunt: 5 min and 1 min)
  screenUnits: 2000,            // ASSUMPTION, configurable
  screens: 2,
  dockSep: C.DOCK_SEP || 900,
  minEyeDock: C.MIN_EYE_DOCK || 3500,
  seed: 'persistent-1',
});

const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export class PersistentSector {
  constructor(starmap, cfg = {}) {
    this.cfg = { ...DEFAULTS, ...cfg };
    this.world = C.buildWorld(structuredClone(starmap), { seed: this.cfg.seed });
    this.baseline = new Set(this.world.nodes.filter(n => n && n.type === 'raven').map(n => n.address));
    this.treasures = new Map();     // star address -> treasure record (stays until taken)
    this.players = new Map();       // address -> active player
    this.tempDocks = new Map();     // address -> dock node
    this.results = [];              // counted at each player's exit
    this.events = [];               // appearance / disappearance events for the client (variant 2 effect)
    this.bank = { lost: 0, lostCargo: 0, unplaced: 0, placed: 0, jackpotReserve: 0 };   // jackpotReserve: captain 18.12 18:42, 20% of each ticket
    this.jackpotN = 0;
    this.ticketN = 0;
    this.now = 0;
    this.payouts = [];          // payout rows for the EXISTING path (R 'PAY' rows: [seatIdx, drops]); never sent from here
    this.payoutKeys = new Set(); // one payout per ticket entry (address#ticket)
    this.leaders = new Map();   // crew statistics rows, same fields as node src/leaders.mjs
    this.counted = new Set();   // stats counted once per exit
    // roaming Wardspike guards (captain 18.12 18:43): live roamers.js rules; killed -> back after the existing 90 s, in a DIFFERENT place
    this.roamers = RM.make(this.cfg.seed, RM.gridFor(0));
    this.roamSeq = 0;
    this.roamAppearMs = 3400;
    // server-authority combat (as the live hunt, authority 2): the server simulates shots, guard fire and damage
    this.rngC = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 0x2545f491];
    this.combatOut = [];   // combat messages for clients (plasma, npc-fire, hurt, guard-snap ...); not hashed, rebuilt by replay
    this.combatSeq = 0;   // variant 2: T0 1.0 s + DUR 2.4 s; a reappearing roamer does not shoot before it ends
  }

  get minSpawnDist() { return this.cfg.screenUnits * this.cfg.screens; }
  activeShips() { return [...this.players.values()].filter(p => p.state !== 'left'); }
  distToNearestShip(pt, except = null) { let m = Infinity; for (const p of this.activeShips()) if (p.address !== except) m = Math.min(m, C.dist(pt, p)); return m; }
  emit(e) { this.events.push({ at: this.now, effect: 'variant2-particles', ...e }); }

  // ---- ticket purchase = entry. Adds the ticket's treasure immediately, while others play. ----
  // Entry is gated ONLY by payment confirmation (a payment check, not a scheduled delay).
  // No lobby window, no verify window, no countdown to a common start: confirmed -> in the sector at once.
  buyTicket(address, nowMs, opts = {}) {
    this.tick(nowMs);
    if (opts.paymentConfirmed === false) return { ok: false, why: 'payment-not-confirmed' };
    if (!ADDR.test(address)) return { ok: false, why: 'bad-address' };
    if (this.players.has(address)) return { ok: false, why: 'already-in' };
    if (this.activeShips().length >= this.cfg.playerLimit) return { ok: false, why: 'sector-full', limit: this.cfg.playerLimit };
    const events = [];
    // dock: permanent baseline dock, or a temporary dock for a raven without one
    let dock = this.world.byAddr[address];
    let temp = false;
    if (!dock || dock.type !== 'raven') {
      const spot = this.placeTempDock(address);
      if (!spot) return { ok: false, why: 'no-dock-spot' };
      dock = spot; temp = true;
      this.tempDocks.set(address, dock);
      this.world.byAddr[address] = dock;
      if (!this.world.nodes.includes(dock)) this.world.nodes.push(dock);
      this.emit({ t: 'dock-appear', address, x: dock.x, y: dock.y, z: dock.z, temp: true });
    }
    const { spawnPosition } = require('./live/hunt-authority.mjs');
    const sp = spawnPosition(C, dock);
    const p = { address, dock: address, tempDock: temp, x: sp.x, y: sp.y, z: sp.z, enteredAt: this.now,
      playEndsAt: this.now + this.cfg.playMs, warned: new Set(), exitAt: this.now + this.cfg.playMs + this.cfg.extractMs,
      state: 'play', cargo: 0, looted: 0, balance: 0, ticket: ++this.ticketN, alive: true,
      hp: C.PLAYER_MAX_HP, max: C.PLAYER_MAX_HP, yaw: 0, pitch: 0, nft: 0, joined: true, role: 'hunter' };
    this.players.set(address, p);
    const treasure = this.addTicketTreasure(p, opts.coins ?? this.cfg.ticketPrice);
    return { ok: true, player: this.view(p), treasure, tempDock: temp };
  }

  // ticket treasure: sites at least minSpawnDist from every ship (the new player included), keeping the game's
  // candidate rules (not a dock, not near Eye/ravens); among allowed sites pick the ones FARTHEST from the buyer's dock.
  // Jackpot (captain 18.12 18:42): 20% of each new ticket's coins go to the reserve, the other 80% are placed at once,
  // split unevenly among this ticket's treasures by the existing splitCoins. At 20 reserved coins one jackpot treasure
  // of 20 coins is placed (stronger guards: old jackpotGuardHpX rule), then the reserve starts again. Coins are conserved:
  // reserve + placed treasures = ticket coins.
  addTicketTreasure(p, coins) {
    coins = Math.max(0, Math.floor(coins));
    if (!coins) return [];
    const reserve = Math.floor(coins * 0.2);
    this.bank.jackpotReserve += reserve;
    const out = this.placeTicketCoins(p, coins - reserve, coins);
    while (this.bank.jackpotReserve >= 20) {
      const j = this.placeJackpot(p);
      if (!j) break;
      this.bank.jackpotReserve -= 20;
    }
    return out;
  }

  placeJackpot(p) {
    const coins = 20;
    const cc = C.treasureCandidates(this.world.nodes, 1, { exclude: n => !!(n.treasure && n.treasure.coins > 0) || this.treasures.has(n.address) || n.tempDock });
    const ships = this.activeShips();
    let pool = cc.list.filter(n => ships.every(s => C.dist(n, s) >= this.minSpawnDist)), relaxed = false;
    if (!pool.length) { relaxed = true; const near = n => Math.min(...ships.map(s => C.dist(n, s))); pool = cc.list.slice().sort((a, b) => near(b) - near(a)).slice(0, 3); }
    const live = [...this.treasures.values()].map(t => this.world.byAddr[t.address]).filter(Boolean);
    const ranked = pool.slice().sort((a, b) => a.address < b.address ? -1 : 1);
    const n = ranked.find(q => !live.some(l => C.dist(q, l) < (C.MIN_GAP || 3800))) || ranked[0];
    if (!n) return null;
    const guards = Math.max(1, Math.min(C.GUARDS_MAX || 8, Math.round(coins / (C.COINS_PER_GUARD || 13))));
    const per = n.type === 'blacklist' ? 5 : n.type === 'softflag' ? 4 : 3;
    const guardHpX = C.jackpotGuardHpX(coins);
    n.treasure = { coins, coins0: coins, share: 1, guards, guards0: guards, perGuard: per + Math.floor(coins / 60), attempts: 0, fromTickets: true,
      jackpot: true, guardHpX, guardHp: C.GUARD_HP * guardHpX };
    if (!this.world.treasures.includes(n)) this.world.treasures.push(n);
    const dock = this.world.byAddr[p.dock];
    const rec = { address: n.address, coins, coins0: coins, guards, jackpot: true, guardHpX, ticket: p.ticket, owner: p.address, bornAt: this.now,
      distOwnDock: dock ? C.dist(n, dock) : null, minShipDist: ships.length ? Math.min(...ships.map(s => C.dist(n, s))) : null, relaxed };
    this.treasures.set(n.address, rec); this.bank.placed += coins; this.jackpotN++;
    this.emit({ t: 'treasure-appear', address: n.address, coins, guards, jackpot: true, ticket: p.ticket });
    return rec;
  }

  placeTicketCoins(p, coins, ticketCoins) {
    if (!coins) return [];
    const dock = this.world.byAddr[p.dock];
    let nSmall = 1;
    if (coins >= 80) nSmall = Math.min(12, Math.max(6, Math.round(coins / 40)));
    else if (coins >= 16) nSmall = Math.min(6, Math.max(3, Math.round(coins / 12)));
    else if (coins >= 8) nSmall = 2;
    nSmall = Math.max(1, Math.min(nSmall, Math.floor(coins / 2) || 1));   // every treasure gets at least 1 coin
    const cc = C.treasureCandidates(this.world.nodes, nSmall, { exclude: n => !!(n.treasure && n.treasure.coins > 0) || this.treasures.has(n.address) || n.tempDock });
    const ships = this.activeShips();
    const away = cc.list.filter(n => ships.every(s => C.dist(n, s) >= this.minSpawnDist));
    let pool = away, relaxed = false;
    if (pool.length < nSmall) {   // crowded sector: fall back to the sites farthest from the nearest ship
      relaxed = true;
      const near = n => Math.min(...ships.map(s => C.dist(n, s)));
      pool = cc.list.slice().sort((a, b) => near(b) - near(a)).slice(0, Math.max(nSmall * 3, nSmall));
    }
    const live = [...this.treasures.values()].map(t => this.world.byAddr[t.address]).filter(Boolean);
    const ranked = pool.slice().sort((a, b) => (C.dist(b, dock) - C.dist(a, dock)) || (a.address < b.address ? -1 : 1));
    const pick = [];
    for (const n of ranked) {
      if (pick.length >= nSmall) break;
      if (live.concat(pick).some(q => C.dist(n, q) < (C.MIN_GAP || 3800)) && ranked.length > nSmall) continue;   // keep treasures apart
      pick.push(n);
    }
    for (const n of ranked) { if (pick.length >= nSmall) break; if (!pick.includes(n)) pick.push(n); }
    if (!pick.length) { this.bank.unplaced += coins; return []; }
    const r = C.rngFor('persistent|' + this.cfg.seed + '|' + p.ticket + '|' + coins);
    const cs = splitCoins(coins, pick.length, r);
    coins = ticketCoins ?? coins;   // share is relative to the whole ticket
    const out = [];
    pick.forEach((n, i) => {
      const guards = Math.max(1, Math.min(C.GUARDS_MAX || 8, Math.round(cs[i] / (C.COINS_PER_GUARD || 13))));
      const per = n.type === 'blacklist' ? 5 : n.type === 'softflag' ? 4 : 3;
      n.treasure = { coins: cs[i], coins0: cs[i], share: cs[i] / coins, guards, guards0: guards, perGuard: per + Math.floor(cs[i] / 60), attempts: 0, fromTickets: true };
      if (!this.world.treasures.includes(n)) this.world.treasures.push(n);
      const rec = { address: n.address, coins: cs[i], coins0: cs[i], guards, ticket: p.ticket, owner: p.address, bornAt: this.now,
        distOwnDock: C.dist(n, dock), minShipDist: Math.min(...ships.map(s => C.dist(n, s))), relaxed };
      this.treasures.set(n.address, rec); this.bank.placed += cs[i];
      this.emit({ t: 'treasure-appear', address: n.address, coins: cs[i], guards, ticket: p.ticket });
      out.push(rec);
    });
    return out;
  }

  // temporary dock: free grid spot, away from every ship (>= minSpawnDist), away from other docks and Eye, in a large gap.
  placeTempDock(address) {
    const G = 48, L = C.L, eye = this.world.eye || { x: L / 2, y: L / 2, z: 0 };
    const docks = this.world.nodes.filter(n => n && (n.type === 'raven' || n.type === 'eye'));
    const ships = this.activeShips();
    let best = null, bestScore = -1, fallback = null, fbScore = -1;
    for (let ix = 0; ix < G; ix++) for (let iy = 0; iy < G; iy++) {
      const c = { x: (ix + 0.5) / G * L, y: (iy + 0.5) / G * L, z: 0 };
      if (C.dist(c, eye) < this.cfg.minEyeDock) continue;
      let dd = Infinity; for (const d of docks) dd = Math.min(dd, C.dist(c, d));
      if (dd < this.cfg.dockSep) continue;
      let ds = Infinity; for (const s of ships) ds = Math.min(ds, C.dist(c, s));
      const score = Math.min(dd, ds === Infinity ? dd : ds);
      if (ds >= this.minSpawnDist) { if (score > bestScore) { bestScore = score; best = c; } }
      else if (ds > fbScore) { fbScore = ds; fallback = c; }
    }
    const at = best || fallback; if (!at) return null;
    return { address, type: 'raven', size: 2, status: 4, classLabel: 'odin-licence', guard: 'v5', odinNft: true, tempDock: true,
      x: at.x, y: at.y, z: 0, relaxed: !best };
  }

  move(address, x, y, z = 0, yaw, pitch) { const p = this.players.get(address); if (!p) return false; p.x = C.wrap(x); p.y = C.wrap(y); p.z = z;
    if (Number.isFinite(yaw)) p.yaw = yaw; if (Number.isFinite(pitch)) p.pitch = pitch; return true; }

  killGuards(treasureAddr) { const t = this.treasures.get(treasureAddr); if (t) t.guards = 0; }

  // Treasure guard hit, server authority (same rules as live hunt-core serverGuardHit): damage is the server's DMG_PLAYER,
  // guard HP list ghp (jackpot guards: guardHp = GUARD_HP * jackpotGuardHpX), a guard at 0 HP is removed, t.guards = remaining.
  ghpOf(t) { const hp0 = t.guardHp || C.GUARD_HP; if (!Array.isArray(t.ghp) || t.ghp.length !== t.guards) t.ghp = Array.from({ length: Math.max(0, t.guards | 0) }, () => hp0); return t.ghp; }
  hitTreasureGuard(address, treasureAddr, i) {
    const p = this.players.get(address);
    const t = this.treasures.get(treasureAddr);
    if (!p || p.state !== 'play' || p.alive === false) return { ok: false, why: 'role' };
    if (!t) return { ok: false, why: 'unknown' };
    if (t.coins <= 0) return { ok: false, why: 'empty' };
    if (t.bornAt != null && this.now < t.bornAt + this.roamAppearMs) return { ok: false, why: 'appearing' };
    const hp = this.ghpOf(t); i = Math.floor(+i);
    if (!(i >= 0 && i < hp.length)) return { ok: false, why: 'index' };
    const dmg = C.DMG_PLAYER;
    hp[i] = Math.max(0, hp[i] - dmg);
    if (hp[i] > 0) { this.events.push({ at: this.now, t: 'guard-hp', address: treasureAddr, i, hp: hp[i], dmg, by: address, ghp: hp.slice() }); return { ok: true, killed: false, hp: hp[i] }; }
    hp.splice(i, 1); t.guards = hp.length; p.guardKills = (p.guardKills || 0) + 1;
    this.events.push({ at: this.now, t: 'guards', address: treasureAddr, guards: t.guards, by: address, ki: i, dmg, ghp: hp.slice() });
    return { ok: true, killed: true, guards: t.guards };
  }

  loot(address, treasureAddr) {
    const p = this.players.get(address); if (!p) return { ok: false, why: 'not-in' };
    if (p.state !== 'play') return { ok: false, why: 'extract' };
    const t = this.treasures.get(treasureAddr); if (!t || t.coins <= 0) return { ok: false, why: 'empty' };
    if (t.guards > 0) return { ok: false, why: 'guarded' };
    if (C.dist(p, this.world.byAddr[treasureAddr]) > C.SHOP_RADIUS + 80) return { ok: false, why: 'far' };
    const c = t.coins; t.coins = 0; this.treasures.delete(treasureAddr);
    const n = this.world.byAddr[treasureAddr]; n.treasure = null;
    this.world.treasures = this.world.treasures.filter(q => q !== n);
    p.cargo += c; p.looted += c; return { ok: true, coins: c, cargo: p.cargo };
  }

  atOwnDock(p) { return !!C.unloadDock(this.world, p, this.world.byAddr[p.dock], C.SHOP_RADIUS + 80); }

  unload(address) {
    const p = this.players.get(address); if (!p) return { ok: false, why: 'not-in' };
    if (!this.atOwnDock(p)) return { ok: false, why: 'dock' };
    if (!p.cargo) return { ok: false, why: 'empty' };
    const c = p.cargo; p.cargo = 0; p.balance += c; return { ok: true, coins: c, balance: p.balance };
  }

  goToDock(address) { const p = this.players.get(address); const d = p && this.world.byAddr[p.dock]; if (!d) return false; p.x = d.x; p.y = d.y; p.z = d.z || 0; return true; }

  die(address, nowMs) { this.tick(nowMs); const p = this.players.get(address); if (!p) return null; p.alive = false; return this.finish(p, 'death'); }
  exit(address, nowMs) { this.tick(nowMs); const p = this.players.get(address); if (!p) return null; return this.finish(p, 'exit'); }

  // Lost rule (t1676u): cargo not unloaded at a dock via «Unload hold» is never credited; it goes to the Cosmic Bank.
  finish(p, reason) {
    const lost = p.cargo; p.cargo = 0;
    this.bank.lost += lost; this.bank.lostCargo += lost;
    const key = p.address + '#' + p.ticket;
    const paid = Math.max(0, Math.floor(p.balance || 0));   // live rule: payout = balance unloaded at a dock
    const res = { address: p.address, ticket: p.ticket, key, reason, enteredAt: p.enteredAt, exitedAt: this.now, collected: p.looted || 0, paid, lost, tempDock: p.tempDock };
    this.results.push(res);
    // payout: one row per exit, only for credited (unloaded) coins; idempotent by key
    if (paid > 0 && !this.payoutKeys.has(key)) { this.payoutKeys.add(key); this.payouts.push({ key, address: p.address, ticket: p.ticket, coins: paid, drops: String(BigInt(paid) * 1000000n), state: 'pending', at: this.now }); }
    this.recordStats(res);
    this.players.delete(p.address);
    if (p.tempDock) this.removeTempDock(p.address);
    return res;
  }

  // crew statistics (leaders) — same counters as live recordHunt: collected = looted into hold,
  // unloaded = paid balance, lost = collected - unloaded (>= 0); sessions = ticket entries. Counted once per exit.
  recordStats(res) {
    if (this.counted.has(res.key)) return false;
    this.counted.add(res.key);
    const r = this.leaders.get(res.address) || { address: res.address, unloaded: 0, collected: 0, lost: 0, sessions: 0, lastTicket: null };
    r.collected += res.collected; r.unloaded += res.paid; r.lost += Math.max(0, res.collected - res.paid); r.sessions++; r.lastTicket = res.ticket;
    this.leaders.set(res.address, r); return true;
  }
  crewStats(limit = 20) {
    return [...this.leaders.values()].sort((a, b) => b.unloaded - a.unloaded || b.collected - a.collected || a.lost - b.lost || b.sessions - a.sessions || a.address.localeCompare(b.address))
      .slice(0, limit).map((r, i) => ({ place: i + 1, ...r }));
  }
  playerStats(address) {   // this sector's part of the player statistics; ledger part (/api/raven-stats) comes from real payout txs
    const r = this.leaders.get(address) || { unloaded: 0, collected: 0, lost: 0, sessions: 0 };
    const rows = this.results.filter(x => x.address === address);
    return { address, ...r, exits: rows.map(x => ({ ticket: x.ticket, reason: x.reason, collected: x.collected, paid: x.paid, lost: x.lost, at: x.exitedAt })) };
  }
  // Existing payout path shape: R 'PAY' rows [seatIdx, drops], capped at the session bank, as engine-hunt payouts().
  // seatOf(address,ticket) maps a ticket entry to its bank seat. Batching per bank session is an OPEN item (hook settles a session once).
  payoutRows(seatOf, capDrops) {
    const rows = [];
    for (const q of this.payouts) { const idx = seatOf(q.address, q.ticket); if (Number.isInteger(idx)) rows.push([idx, BigInt(q.drops)]); }
    rows.sort((a, b) => a[0] - b[0]);
    const sum = rows.reduce((a, r) => a + r[1], 0n);
    if (capDrops != null && sum > BigInt(capDrops)) return rows.map(([i, d]) => [i, d * BigInt(capDrops) / sum]).filter(r => r[1] > 0n);
    return rows;
  }

  removeTempDock(address) {
    const d = this.tempDocks.get(address); if (!d) return;
    this.tempDocks.delete(address);
    this.world.nodes = this.world.nodes.filter(n => n !== d);
    if (this.world.byAddr[address] === d) delete this.world.byAddr[address];
    this.emit({ t: 'dock-disappear', address, temp: true });
  }

  roamSafe(p) {   // same rule as the live hunt: inside a dock / Eye safe zone roamers do not attack
    return !!C.safeFor(this.world, p, p.address, C.SAFE_RADIUS);   // live hunt rule
  }
  stepRoamers(dtMs) {
    if (dtMs <= 0) return;
    const list = this.roamers, due = [];
    for (const o of list) if (o.deadUntil && this.now >= o.deadUntil) due.push(o);
    const hunters = this.activeShips().filter(p => p.alive !== false).map(p => ({ address: p.address, x: p.x, y: p.y, z: p.z || 0 }));
    const rnd = C.rngFor('ps-roam|' + this.cfg.seed + '|' + this.now);
    const ev = RM.step(list, dtMs / 1000, this.now, hunters, p => this.roamSafe(p), rnd);
    for (const o of due) this.relocateRoamer(o);
    for (const e of ev) {
      const o = list[e.k];
      if (e.t === 'spawn') { o.appearUntil = this.now + this.roamAppearMs; this.emit({ t: 'roam-appear', k: o.k, id: o.id, x: o.x, y: o.y, z: o.z }); }
      else if (e.t === 'fire' && o.appearUntil && this.now < o.appearUntil) continue;
      else if (e.t === 'fire') { const tg = this.players.get(e.target); if (tg && !(o.appearUntil && this.now < o.appearUntil)) { try { this.getCombat().enemyFire(o, tg, 'roam', { k: e.k }, e.j, e.in); } catch (_) {} } }
      else this.events.push({ at: this.now, t: 'roam-' + e.t, k: e.k, ...(e.target ? { target: e.target } : {}), ...(e.j ? { j: e.j, in: e.in } : {}) });
    }
  }
  // new patrol centre for a killed roamer: away from where it died, from players, treasures and docks; deterministic
  relocateRoamer(o) {
    const died = o.diedAt || { x: o.x, y: o.y, z: o.z };
    const ships = this.activeShips();
    const treasures = [...this.treasures.values()].map(t => this.world.byAddr[t.address]).filter(Boolean);
    const docks = this.world.nodes.filter(n => n && (n.type === 'raven' || n.type === 'eye'));
    const others = this.roamers.filter(q => q !== o && !q.deadUntil);
    const r = C.rngFor('ps-roam-respawn|' + this.cfg.seed + '|' + o.k + '|' + (++this.roamSeq));
    const minShip = this.minSpawnDist, minDied = this.cfg.screenUnits * 3, minObj = 1500, minRoam = 3000;
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < 240; i++) {
      const c = { x: r() * C.L, y: r() * C.L, z: (r() - 0.5) * 2 * C.Z_SOFT * 0.2 };
      { const sv = { clk: o.clk, cx: o.cx, cy: o.cy, cz: o.cz }; o.cx = c.x; o.cy = c.y; o.cz = c.z; RM.anchor(o); c.x = o.ax; c.y = o.ay; c.z = o.az; o.clk = sv.clk; o.cx = sv.cx; o.cy = sv.cy; o.cz = sv.cz; }   // judge the spot where the guard really appears
      const dDied = C.dist(c, died);
      const dShip = ships.length ? Math.min(...ships.map(s => C.dist(c, s))) : Infinity;
      const dTr = treasures.length ? Math.min(...treasures.map(s => C.dist(c, s))) : Infinity;
      const dDock = Math.min(...docks.map(s => C.dist(c, s)));
      const dRoam = others.length ? Math.min(...others.map(s => C.dist(c, s))) : Infinity;
      const ok = dDied >= minDied && dShip >= minShip && dTr >= minObj && dDock >= minObj && dRoam >= minRoam;
      const score = ok ? 1e9 + Math.min(dShip, dDied) : Math.min(dDied / minDied, dShip / minShip, dTr / minObj, dDock / minObj, dRoam / minRoam);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    o.cx = best.x; o.cy = best.y; o.cz = best.z;
    RM.anchor(o); o.x = o.ax; o.y = o.ay; o.z = o.az;
    o.relocated = (o.relocated || 0) + 1;
    return { x: o.x, y: o.y, z: o.z, died, ok: bestScore >= 1e9 };
  }
  killRoamer(k, dmg = RM.MAX_HIT_DMG) {
    const o = this.roamers[k]; if (!o) return { ok: false, why: 'no-roamer' };
    const at = { x: o.x, y: o.y, z: o.z };
    const res = RM.hit(o, dmg, this.now);
    if (res.killed) { o.diedAt = at; this.events.push({ at: this.now, t: 'roam-kill', k, x: at.x, y: at.y, z: at.z, respawnMs: RM.RESPAWN_MS }); }
    return res;
  }
  roamSnap() { return this.roamers.map(o => ({ k: o.k, id: o.id, x: o.x, y: o.y, z: o.z, hp: o.hp, alive: !o.deadUntil, respawnLeftMs: o.deadUntil ? Math.max(0, o.deadUntil - this.now) : 0,
    target: o.target || null, appearing: !!(o.appearUntil && this.now < o.appearUntil) })); }


  // ---- server-authority combat (live hunt-combat.mjs, same rules as the live hunt) ----
  combatRoom() {
    if (this._room) return this._room;
    const self = this;
    const peers = { get size() { return self.players.size; }, get: a => self.players.get(a), has: a => self.players.has(a),
      values: () => self.players.values(), keys: () => self.players.keys(), entries: () => self.players.entries(), [Symbol.iterator]: () => self.players[Symbol.iterator]() };
    this._room = { session: 'ps', phase: 'hunt', world: this.world, treasures: this.treasures, peers, get roamers() { return self.roamers; } };
    return this._room;
  }
  ensureAuthority(p) {
    if (p.authority) return p.authority;
    const h = createHash('sha256').update(p.address + '#' + p.ticket).digest('hex');
    p.authority = { epoch: 'ps', ref: h.slice(0, 12), seq: 0, at: this.now, vx: 0, vy: 0, vz: 0, track: [{ t: this.now, x: p.x, y: p.y, z: p.z }] };
    return p.authority;
  }
  getCombat() {
    if (this._combat) return this._combat;
    const self = this, rnd = makeRng(this.rngC);
    const out = (m, to = null) => { this.combatOut.push({ ...m, ...(to ? { to } : {}) }); if (this.combatOut.length > 400) this.combatOut.splice(0, this.combatOut.length - 400); };
    this._combat = createCombat({
      room: this.combatRoom(), now: () => this.now, rnd,
      live: p => !!(p && p.alive !== false && p.hp > 0 && (p.state === 'play' || p.state === 'extract')),
      safe: p => !!C.safeFor(this.world, p, p.address, C.SAFE_RADIUS),
      emit: m => out(m), send: (p, m) => out(m, p.address), note: () => {},
      damage: (v, dmg, by, attacker = null) => {
        if (!v || v.alive === false || !(v.hp > 0)) return;
        v.hp = Math.max(0, v.hp - dmg);
        out({ t: 'hurt', target: v.address, hp: v.hp, dmg, by, kind: attacker ? 'pvp' : 'pve' });
        if (v.hp > 0) return;
        const lost = v.cargo || 0; v.alive = false;
        out({ t: 'kill', target: v.address, by, cargo: lost, kind: attacker ? 'pvp' : 'pve' });
        this.die(v.address, this.now);   // player death rules unchanged: cargo lost to the Cosmic Bank
      },
      guardHit: (p, address, i, dmg) => { const r = this.hitTreasureGuard(p.address, address, i); return !!(r && r.killed); },
      roamHit: (p, k, dmg) => { this.killRoamer(k, dmg); },
    });
    this._combat.plan0 = p => this._combat.plan(p);
    return this._combat;
  }
  appearingTreasure(t) { return t.bornAt != null && this.now < t.bornAt + this.roamAppearMs; }
  stepCombat() {
    const c = this.getCombat();
    for (const p of this.players.values()) this.ensureAuthority(p);
    // guards of a treasure still appearing (variant 2) do not shoot and cannot be hit: hide those treasures from combat for this step
    // guards of a treasure still appearing (variant 2) do not shoot and cannot be hit: their guard count reads 0 for combat this step only
    const saved = [];
    for (const t of this.treasures.values()) if (this.appearingTreasure(t) && t.guards > 0) { saved.push([t, t.guards]); t.guards = 0; }
    try { c.step(); } finally { for (const [t, g] of saved) t.guards = g; }
  }
  // combat state for the node hash (guards, bolts, rng, per-player authority)
  combatState() {
    const c = this._combat ? this._combat.state() : null;
    const auth = [...this.players.values()].map(p => [p.address, p.authority ? { ref: p.authority.ref, volleyIndex: p.authority.volleyIndex, volleyCounts: p.authority.volleyCounts } : null]);
    return { c, rngC: this.rngC, auth, seq: this.combatSeq };
  }
  fire(address, m) {
    const p = this.players.get(address);
    if (!p || p.alive === false || !(p.state === 'play')) return { ok: false, why: 'role' };
    const a = this.ensureAuthority(p);
    const c = this.getCombat();
    c.plan(p);
    if (![m.dx, m.dy, m.dz].every(Number.isFinite)) return { ok: false, why: 'dir' };
    if (m.volleyIndex !== a.volleyIndex) { this.combatOut.push({ t: 'fire-rejected', to: address, connectionRef: a.ref, round: 'ps', plan: c.plan(p), requestSeq: m.seq }); return { ok: false, why: 'volley' }; }
    const ok = c.fire(p, { dx: m.dx, dy: m.dy, dz: m.dz, volleyIndex: m.volleyIndex, seq: Number.isSafeInteger(m.seq) ? m.seq : ++this.combatSeq });
    return { ok };
  }
  volleyWelcome(address) {
    const p = this.players.get(address); if (!p) return null;
    const a = this.ensureAuthority(p), c = this.getCombat();
    return { rules: { authority: 2, guardSync: true }, epoch: a.epoch, connectionRef: a.ref, volleyPlan: c.plan(p), session: 'ps', nft: p.nft || 0 };
  }

  // advance time: personal timers. Uncollected treasure is never swept while the sector runs.
  tick(nowMs) {
    if (nowMs == null || nowMs < this.now) return;
    const dtMs = nowMs - this.now;
    this.now = nowMs;
    this.stepRoamers(dtMs);
    if (dtMs > 0) { this.stepCombat(); }
    for (const p of [...this.players.values()]) {
      if (p.state === 'play' && this.now >= p.playEndsAt) p.state = 'extract';
      if (this.now >= p.exitAt) this.finish(p, 'timeout');
    }
  }

  // warnings before the end of this player's own timer
  warningsFor(p) {
    if (p.state !== 'play') return null;
    const left = p.playEndsAt - this.now;
    for (const w of [...this.cfg.warnMs].sort((a, b) => a - b)) if (left <= w && left > 0) return w;
    return null;
  }
  view(p) { return { warn: this.warningsFor(p), address: p.address, state: p.state, leftMs: Math.max(0, (p.state === 'play' ? p.playEndsAt : p.exitAt) - this.now), cargo: p.cargo, balance: p.balance, dock: p.dock, tempDock: p.tempDock }; }
  snapshot() {
    return { now: this.now, players: this.activeShips().map(p => ({ ...this.view(p), x: p.x, y: p.y, z: p.z, hp: p.hp, max: p.max })), treasures: [...this.treasures.values()].map(t => ({ ...t, ghp: this.ghpOf(t).slice(), ...(t.jackpot ? { guardHpX: t.guardHpX } : {}) })),
      tempDocks: [...this.tempDocks.values()].map(d => ({ address: d.address, x: d.x, y: d.y })), roamers: this.roamSnap(), jackpotReserve: this.bank.jackpotReserve, bank: { ...this.bank }, results: this.results.slice() };
  }
}

function splitCoins(pool, n, r) {
  const raw = []; for (let i = 0; i < n; i++) { const x = r(); raw.push(0.15 + x * x * x * 4); }
  const sum = raw.reduce((a, b) => a + b, 0);
  const exact = raw.map(w => w / sum * pool), coins = exact.map(Math.floor);
  let rest = pool - coins.reduce((a, b) => a + b, 0);
  exact.map((e, i) => ({ i, f: e - coins[i] })).sort((a, b) => b.f - a.f).slice(0, rest).forEach(o => coins[o.i]++);
  for (let i = 0; i < n; i++) if (coins[i] === 0) { const j = coins.indexOf(Math.max(...coins)); if (coins[j] > 1) { coins[j]--; coins[i]++; } }   // no empty treasure
  return coins;
}
