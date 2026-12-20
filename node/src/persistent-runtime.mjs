// Persistent sector runtime for a cluster node (local copy). OFF unless settings game.persistentSector === true.
// Wraps game/persistent-sector.mjs (sector rules, personal timers, ticket treasure, temporary docks, exits, Lost rule).
// Deterministic: every node applies the same journal of confirmed events in ledger order, so all nodes hold the same sector.
//   journal ops: ['ticket', address, bankSid, ledger, coins]  confirmed ticket payment -> entry at once (no lobby / verify / common start)
//                ['input', address, kind, ...args]            move | loot | unload | exit | dock
//                ['time', nowMs]                              clock step (personal timers, extract, warnings)
// Nothing here signs, submits or pays: exits only create payout PLANS (persistent-payout.mjs) for the existing >= M signed 'R' path.
import { PersistentSector } from '../game/persistent-sector.mjs';
import { PerExitPayouts } from './persistent-payout.mjs';

export const PS_PROTOCOL = 'shevr-persistent-1';

export function persistentEnabled(settings) {
  return !!(settings && settings.game && settings.game.persistentSector === true);
}

export class PersistentRuntime {
  constructor({ starmap, cfg = {}, leaders = null, payouts = null, onEvent = null, log = () => {} }) {
    this.sector = new PersistentSector(starmap, cfg);
    this.leaders = leaders;             // cluster leaders table (crew statistics) — recordExit per player exit
    this.payouts = payouts || new PerExitPayouts({});
    this.onEvent = typeof onEvent === 'function' ? onEvent : null;
    this.log = log;
    this.journal = [];
    this.tickets = new Map();           // address#ticket -> { sid, seatIdx, bankDrops }
    this.bySid = new Map();             // bankSid -> address#ticket
    this.sentEvents = 0;
    this.sentCombat = 0;
    this.exits = [];
  }

  emitEvent(ev) { if (!this.onEvent) return; try { this.onEvent(ev); } catch (e) { this.log('ps onEvent', e && e.message); } }
  sidOf(address) { const p = this.sector.players.get(address); const t = p ? this.tickets.get(address + '#' + p.ticket) : null; return t ? t.sid : null; }

  apply(op) {
    this.journal.push(op);
    const [kind, a, b, c, d] = op;
    if (kind === 'time') { this.sector.tick(a); return this.afterExits(); }
    if (kind === 'ticket') {
      const sid = b;
      if (this.bySid.has(sid)) return { ok: false, why: 'ticket-already-applied' };
      const r = this.sector.buyTicket(a, this.sector.now, { paymentConfirmed: true, ...(d != null ? { coins: d } : {}) });
      if (r.ok) { const p = this.sector.players.get(a); const k = a + '#' + p.ticket; this.tickets.set(k, { sid, seatIdx: 0, bankDrops: c }); this.bySid.set(sid, k);
        this.emitEvent({ kind: 'ps-join', sid, address: a, coins: d != null ? d : null, drops: c != null ? String(c) : null, key: 'ps|' + sid + '|join|' + a }); }
      return r;
    }
    if (kind === 'expire') {   // ['expire', sid, address, bankDrops]: on-chain deadline passed without R -> F refund plan, seat ends
      const sid = a; let k = this.bySid.get(sid);
      if (!k) { k = b + '#expired'; this.tickets.set(k, { sid, seatIdx: 0, bankDrops: c }); this.bySid.set(sid, k); }   // never-applied ticket: blocks late entry
      const t = this.tickets.get(k), addr = k.slice(0, k.indexOf('#'));
      const plan = this.payouts.planRefund(t, addr);
      this.emitEvent({ kind: 'ps-expire', sid, address: addr, drops: c != null ? String(c) : null, key: 'ps|' + sid + '|expire|' + addr });
      const p = this.sector.players.get(addr);
      if (p && addr + '#' + p.ticket === k) { this.sector.finish(p, 'expired'); this.afterExits(); }
      return plan;
    }
    if (kind === 'input') {
      const s = this.sector;
      if (b === 'move') return { ok: s.move(a, c, d, op[5] || 0, op[6], op[7]) };
      if (b === 'fire') return s.fire(a, c || {});
      if (b === 'loot') { const r = s.loot(a, c); if (r && r.ok) this.emitEvent({ kind: 'ps-loot', sid: this.sidOf(a), address: a, coins: r.coins || 0, key: 'ps|' + (this.sidOf(a) ?? '-') + '|loot|' + a + '|' + this.journal.length }); return r; }
      if (b === 'unload') { const r = s.unload(a); if (r && r.ok) this.emitEvent({ kind: 'ps-unload', sid: this.sidOf(a), address: a, coins: r.coins || 0, bal: r.balance || 0, key: 'ps|' + (this.sidOf(a) ?? '-') + '|unload|' + a + '|' + this.journal.length }); return r; }
      if (b === 'dock') return { ok: s.goToDock(a) };
      if (b === 'exit') { s.exit(a, s.now); return this.afterExits(); }
      if (b === 'guard-hit' && typeof c === 'string') return s.hitTreasureGuard(a, c, d);
      if (b === 'roam-hit' && Number.isInteger(c)) return s.killRoamer(c, d);   // player shot a roaming Wardspike (kill -> 90 s, then elsewhere)
      if (b === 'death') { s.die(a, s.now); return this.afterExits(); }
      return { ok: false, why: 'unknown-input' };
    }
    return { ok: false, why: 'unknown-op' };
  }

  // after timers / exits: crew stats once per exit, payout plan once per exit
  afterExits() {
    const out = [];
    for (const res of this.sector.results) {
      if (this.exits.includes(res.key)) continue;
      this.exits.push(res.key);
      const t = this.tickets.get(res.key);
      const counted = t && this.leaders && typeof this.leaders.recordExit === 'function' ? this.leaders.recordExit('S' + t.sid, res) : false;
      const plan = t ? this.payouts.plan(t, res) : { ok: false, why: 'no-bank-session' };
      const sid = t ? t.sid : null;
      if (res.reason === 'death') this.emitEvent({ kind: 'ps-death', sid, address: res.address, cargo: res.lost || 0, key: 'ps|' + (sid ?? '-') + '|death|' + res.key });
      this.emitEvent({ kind: 'ps-exit', sid, address: res.address, reason: res.reason, survived: res.reason !== 'death' && res.reason !== 'expired', unloaded: res.paid || 0, collected: res.collected || 0, lost: res.lost || 0, key: 'ps|' + (sid ?? '-') + '|exit|' + res.key });
      out.push({ key: res.key, sid, counted, plan: plan.ok ? plan.plan.drops : plan.why });
    }
    return out;
  }

  // messages for one player (client protocol shevr-persistent-1)
  welcome(address) {
    const p = this.sector.players.get(address);
    return { ...this.snapshotFor(address), t: 'ps-welcome', protocol: PS_PROTOCOL, seed: this.sector.cfg.seed, me: p ? this.sector.view(p) : null,
      ...(this.sector.volleyWelcome(address) || {}),
      timers: { playMs: this.sector.cfg.playMs, extractMs: this.sector.cfg.extractMs, warnMs: this.sector.cfg.warnMs } };
  }
  snapshotFor(address) {
    const snap = this.sector.snapshot();
    return { t: 'ps-state', seed: this.sector.cfg.seed, now: snap.now, players: snap.players, treasures: snap.treasures, tempDocks: snap.tempDocks, roamers: snap.roamers, jackpotReserve: snap.jackpotReserve,
      you: address && this.sector.players.has(address) ? this.sector.view(this.sector.players.get(address)) : null };
  }
  // appearance events (variant 2) not yet sent
  drainEvents() { const ev = this.sector.events.slice(this.sentEvents); this.sentEvents = this.sector.events.length; return ev.map(e => ({ t: 'ps-appear', ...e })); }
  // combat messages (plasma, npc-fire, hurt, guard kills ...) not yet sent; guard-snap is per player and rebuilt on demand
  drainCombat() { const s = this.sector, out = s.combatOut.slice(this.sentCombat); this.sentCombat = s.combatOut.length; return out; }
  guardSnapFor(address) { const p = this.sector.players.get(address); if (!p || !this.sector._combat) return null; return { t: 'guard-snap', list: this.sector._combat.snap(p) }; }
  playerStats(address) { return this.sector.playerStats(address); }
}
