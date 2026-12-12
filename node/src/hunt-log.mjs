// t2715 (Lexx 01:13 07.12, captain-approved t2714u rebuild 01:01): hunt presence log for node.log. S119 ended at 39.9 s with the player
// alive and nothing in the log said why (no endReason, no per-address join/leave/drop/death, no socket closes).
// HASH-NEUTRAL by construction: it only READS core events (the strings the core already folded into its digest, passed to the gateway feed)
// and the replicated room state; it never writes core state, journal ops, events or the state hash. Lines go to node.log only.
// No secrets: no keys, signatures, nonces, tokens or memos; r-addresses (public ledger data), codes and numbers only.
// Flood guard: per-key and global line budgets; suppressed lines are counted and reported once per window. launch/end lines are never dropped.
const EV = new Set(['welcome', 'session-end', 'kicked', 'reject', 'phase', 'kill', 'locked', 'lootDenied', 'guard-hp', 'guards', 'roam-miss', 'unloaded', 'unloadDenied']);   // t2840 zs: + unloaded / unloadDenied   // t2721: + lootDenied (why/d/pos), guard-hp/guards (jackpot flag), roam-miss
const fmt = v => v === undefined || v === null ? '-' : Array.isArray(v) ? '[' + v.join(',') + ']' : typeof v === 'object' ? JSON.stringify(v) : String(v).replace(/\s+/g, '_').slice(0, 80);
export function createHuntLog({ log = () => {}, id = null, now = () => Date.now(), perKeyMax = 60, perKeyWinMs = 60000, globalMax = 3000, globalWinMs = 600000 } = {}) {
  const keys = new Map(); let gAt = now(), gN = 0, gDrop = 0;
  const state = new Map();   // sid -> Map(address -> last status string), for transition lines
  function allow(key, force) {
    if (force) return true; const t = now();
    if (t - gAt >= globalWinMs) { if (gDrop) log('hunt-log', 'n' + id, 'suppressed', gDrop, 'lines in', globalWinMs, 'ms'); gAt = t; gN = 0; gDrop = 0; }
    if (gN >= globalMax) { gDrop++; return false; }
    let k = keys.get(key); if (!k || t - k.at >= perKeyWinMs) { if (k && k.drop) log('hunt-log', 'n' + id, 'suppressed', k.drop, 'lines for', key); k = { at: t, n: 0, drop: 0 }; keys.set(key, k); if (keys.size > 2000) keys.delete(keys.keys().next().value); }
    if (k.n >= perKeyMax) { k.drop++; gDrop++; return false; }
    k.n++; gN++; return true;
  }
  // line(sid, kind, {a, ...fields}, force) -> "hunt-log n20 S119 <kind> a=r... k=v ..."
  function line(sid, kind, f = {}, force = false) {
    try {
      if (!allow((f.a || '*') + '|' + kind, force)) return;
      const parts = ['hunt-log', 'n' + id, 'S' + sid, kind]; for (const [k, v] of Object.entries(f)) parts.push(k + '=' + fmt(v));
      log(...parts);
    } catch {}
  }
  const tickOf = room => room && Number.isInteger(room.tick) ? room.tick : null;
  const hms = room => room && Number.isInteger(room.tick) ? room.tick * 50 : null;
  // status of one seat in the replicated room (read-only)
  function statusOf(room, a, t) {
    const p = room.peers.get(a), pk = room.parked.get(a);
    if (p) return p.sessionDead || p.dead ? 'dead' : p.blip ? 'grace(' + Math.max(0, p.blip - t) + 'ms)' : 'hunter';
    if (pk) return pk.until === 0 ? 'final' : 'parked(' + Math.max(0, pk.until - t) + 'ms)';
    if (room.dead && room.dead.has(a)) return 'dead';
    if (room.latePaid && room.latePaid.has(a)) return 'notJoined';
    if (room.noDock && room.noDock.has(a)) return 'noDock';
    return 'gone';
  }
  // called by the leader gateway after every streamed entry: logs seat transitions (join, grace on/off, park, final, death, gone)
  function watch(sid, h) {
    try {
      const room = h && h.room; if (!room || !room.seats) return;
      const t = typeof h.now === 'function' ? h.now() : room.tick * 50;
      let m = state.get(sid); if (!m) { m = new Map(); state.set(sid, m); for (const k of [...state.keys()]) if (k < sid - 3) state.delete(k); }
      for (const a of room.seats.keys()) {
        const st = statusOf(room, a, t), base = st.replace(/\(.*\)$/, ''), prev = m.get(a);
        if (prev === base) continue; m.set(a, base);
        const p = room.peers.get(a);
        line(sid, 'seat', { a, from: prev || 'start', to: st, tick: tickOf(room), hms: hms(room), phase: room.phase, ...(p ? { hp: p.hp, cargo: p.cargo || 0, bal: p.balance || 0, lastInAgo: t - (p.lastIn || 0) } : {}) });
      }
    } catch {}
  }
  // core events as the leader feed sees them (already folded = already hashed); only a few types, parsed when small
  function event(sid, h, to, str) {
    try {
      if (typeof str !== 'string' || !str.startsWith('{"t":"')) return;
      const q = str.indexOf('"', 6); if (q < 0) return; const t = str.slice(6, q); if (!EV.has(t)) return;
      const room = h && h.room, base = { tick: tickOf(room), hms: hms(room) };
      if (t === 'welcome') {
        const tail = str.slice(-480), kind = tail.includes('"lateAdmit":true') ? 'lateAdmit' : tail.includes('"resumed":{') ? 'resumed' : tail.includes('"handover":{"reconnect":true') ? 'reconnect' : tail.includes('"handover":{"reconnect":false') ? 'takeover' : 'welcome';
        return line(sid, 'join', { a: to, kind, ...base });
      }
      if (str.length > 4000) return;
      const m = JSON.parse(str);
      if (t === 'session-end') return line(sid, 'session-end', { reason: m.reason, payouts: (m.payouts || []).length, banked: m.banked, cargoBanked: m.cargoBanked, ...base }, true);
      if (t === 'phase') return line(sid, 'phase', { phase: m.phase, reason: m.reason || null, leftMs: m.leftMs ?? null, ...base });
      if (t === 'kill') return line(sid, 'death', { a: m.target, by: m.by || null, kind: m.kind || null, cargo: m.cargo || 0, ...base });
      if (t === 'lootDenied') return line(sid, 'lootDenied', { a: to, why: m.why, chest: m.address, d: m.d ?? null, max: m.max ?? null, sp: m.sp ?? null, lp: m.lp ?? null, guards: m.guards ?? null, ghp: m.ghp ?? null, ...base });
      if (t === 'guard-hp' || t === 'guards') { const tr = room && room.treasures && room.treasures.get(m.address); return line(sid, t === 'guards' ? 'guardKill' : 'guardHit', { a: m.by, chest: m.address, i: m.ki ?? m.i, jackpot: !!(tr && tr.jackpot), hp: m.hp ?? 0, dmg: m.dmg, left: m.guards ?? null, ghp: m.ghp, ...base }); }
      if (t === 'unloaded') return line(sid, 'unload', { a: to, coins: m.coins ?? 0, bal: m.balance ?? 0, ...base });   // t2840 zs
      if (t === 'unloadDenied') return line(sid, 'unloadDenied', { a: to, why: m.why || null, bal: m.balance ?? 0, phase: room ? room.phase : null, ...base });   // t2840 zs
      if (t === 'roam-miss') return line(sid, 'roamMiss', { a: to, k: m.k, why: m.why, d: m.d ?? null, ...base });
      if (t === 'locked') return line(sid, 'locked', { a: to, role: m.role || null, ...base });
      if (t === 'kicked') return line(sid, 'kicked', { a: to, handover: !!m.handover, reason: m.reason || null, ...base });
      if (t === 'reject') return line(sid, 'reject', { a: to, code: m.code || null, ...base });
    } catch {}
  }
  // every node, once per sid, from the replicated result: endReason, tick, who was where, R rows (public: they go on the ledger)
  function end(sid, node) {
    try {
      const w = node && node.world, h = w && w.h, room = h && h.room; if (!room) return;
      const r = room.result || {}, t = room.tick * 50, seats = [...room.seats.keys()];
      const where = seats.map(a => a + ':' + statusOf(room, a, t));
      const rows = node.result && Array.isArray(node.result.rows) ? node.result.rows.map(x => x[0] + ':' + String(x[1])) : null;
      line(sid, 'end', { reason: r.reason || room.endReason || null, endTick: r.endTick ?? room.tick, hms: t, leader: node.leaderId ?? null, me: node.isLeader && node.isLeader() ? 'leader' : 'follower',
        seats: seats.length, where, latePaid: room.latePaid ? room.latePaid.size : 0, parked: room.parked ? room.parked.size : 0, dead: room.dead ? room.dead.size : 0,
        refundNoJoin: w.refundNoJoinDrops || 0, rows, paid: r.paid ?? null, placed: r.placed ?? null, digest: node.result ? String(node.result.digest).slice(0, 16) : null }, true);
    } catch {}
  }
  return { line, watch, event, end, statusOf };
}
