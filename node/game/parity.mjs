// t2290 full parity: DO-protocol messages the cluster core does not produce, as DISPLAY-ONLY events.
// Never touches the room, the rng or the event digest -> stateHash/journal identical with or without this layer.
// Emitted through the same leader feed as core events (hunt._onEvent), so followers compute them and drop them.
//   clock      -> clock-sync {clientAt, serverTime}           (DO hunt-room.mjs 2049)
//   spend      -> spendDenied {why:'disabled', balance}      (DO hunt-room.mjs 2045-2047)
//   every CLOCK_MS: 'clock' {phase,leftMs,session,treasures,pool,bank:null} (DO 447/498) + 'stats' (DO sessionStats 518-602 shape)
//   first sight of a ship: 'hull' {nft,max,hp,denied:0}      (DO 313)
//   end of hunt: 'cluster-payout' (new type, main.js ignores unknown types) {session, rows:[{address,balance}], placed, paid} (cluster: final rows are paid by the bank hook R)
export const CLOCK_MS = 15000, STATS_MS = 1000;
export function attachParity(h, emit, ext = {}) {
  const room = h.room, seen = new Set(); let lastClock = -Infinity, lastStatsAt = -Infinity, lastStats = '', paidOut = false;
  const treasureList = () => [...room.treasures.values()].map(t => ({ address: t.address, coins: t.coins, coins0: t.coins0, guards: t.guards, ghp: Array.isArray(t.ghp) ? t.ghp.slice() : undefined, by: t.by || null, jackpot: !!t.jackpot, fromBank: !!t.fromBank, fromTickets: !!t.fromTickets }));
  const leftMs = () => room.phaseUntil ? Math.max(0, room.phaseUntil - h.now()) : 0;
  function stats() {
    const live = room.phase === 'hunt' || room.phase === 'extract', ps = [...room.peers.values()];
    let mapBank = 0, collected = 0, tickets = 0, released = 0, count = 0;
    for (const t of room.treasures.values()) { if (t.local || !(t.fromTickets || t.fromBank)) continue; const c0 = Math.max(0, t.coins0 || 0); mapBank += c0; collected += Math.max(0, c0 - Math.max(0, t.coins || 0)); if (t.fromTickets) tickets += c0; else released += c0; if (c0 > 0) count++; }
    const placed = room.pool ? room.pool.placed : mapBank, ravens = ps.filter(p => live ? (p.role === 'hunter' && !p.sessionDead) : true).length;
    const nh = ext.nextHunt ? ext.nextHunt() : null;
    return { session: room.session, phase: room.phase, bank: placed, bankUnit: 'xah', bankSource: 'hunt-start', placed, placedCount: count, nextHunt: Number.isFinite(nh) ? nh : null,
      mapBank, collected, tickets, released, expected: false, paid: room.seats ? room.seats.size : ps.length, ravens, spectators: ps.length - ravens, online: ps.length,
      pool: null, ledgerAvail: null, reserve: null, feeReserve: null, accountReserve: null, owedQueue: null, nextHuntPool: Number.isFinite(nh) ? nh : null, hookV05: true, cluster: true };
  }
  return {
    // before the core step: answer the two DO requests the core ignores (journal ops unchanged)
    before(inputs) {
      for (const inp of inputs) { const a = inp && inp[0], m = inp && inp[1]; if (!a || !m || typeof m !== 'object') continue;
        if (m.t === 'clock' && typeof m.clientAt === 'number' && Number.isFinite(m.clientAt)) emit(a, { t: 'clock-sync', clientAt: m.clientAt, serverTime: h.now() });
        else if (m.t === 'spend') { const p = room.peers.get(a); emit(a, { t: 'spendDenied', why: 'disabled', balance: p ? p.balance || 0 : 0 }); } }
    },
    after() {
      const t = h.now();
      for (const p of room.peers.values()) if (!seen.has(p.address)) { seen.add(p.address); emit(p.address, { t: 'hull', nft: p.nft || 0, max: p.max, hp: p.hp, denied: 0 }); }
      if (room.peers.size && room.phase !== 'end' && t - lastClock >= CLOCK_MS) { lastClock = t; lastStats = ''; emit('*', { t: 'clock', phase: room.phase, leftMs: leftMs(), session: room.session, treasures: treasureList(), pool: room.pool, bank: null }); }
      if (room.peers.size && t - lastStatsAt >= STATS_MS) { lastStatsAt = t; const s = stats(), k = JSON.stringify(s); if (k !== lastStats) { lastStats = k; emit('*', { t: 'stats', ...s }); } }
      if (!paidOut && room.phase === 'end' && h.result) { paidOut = true; const r = h.result;
        emit('*', { t: 'cluster-payout', session: room.session, rows: (r.payouts || []).map(p => ({ address: p.address, balance: p.balance })), placed: room.pool ? room.pool.placed : 0, paid: (r.payouts || []).reduce((s, p) => s + (p.balance || 0), 0), via: 'bank-hook-R' }); }
    },
    stats,
  };
}
