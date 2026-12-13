// t2851 zx: staff "reviewed" ticks (review-acks.json) replicated over the node mesh, so the checkbox looks the same whichever node answers the staff page.
// Display only: nothing here touches the hunt, the journal, the ledger, the settings or the state hash (new mesh message type '_ra', no consensus).
//   - a tick / un-tick on this node is broadcast at once as one entry {hash, at, by?, on};
//   - every everyMs (and once bootMs after start) the full list is broadcast (anti-entropy: a node that was down or restarted catches up);
//   - a received entry wins only if it is NEWER (at) than what this node knows for that hash (last writer wins; un-ticks are kept as tombstones).
// Mesh messages are authenticated by the transport (node keys); entries are validated again (hash shape, sane time, size caps) by acks.merge().
export const MSG = '_ra', MAX_ENTRIES = 500;
export function attachAckSync({ net, myId, acks, everyMs = 5 * 60_000, bootMs = 30_000, now = () => Date.now(), log = () => {} } = {}) {
  const stats = { sent: 0, recv: 0, merged: 0, refused: 0, last: null };
  if (!net || !acks || typeof acks.merge !== 'function') return { stats, stop() {}, tick() {} };
  const send = entries => { if (!entries.length) return; try { net.broadcast(myId, { t: MSG, e: entries.slice(0, MAX_ENTRIES) }); stats.sent++; } catch (_) {} };
  acks.subscribe(entry => send([entry]));
  net.tap(MSG, (from, m) => {
    if (!m || !Array.isArray(m.e) || m.e.length > MAX_ENTRIES) { stats.refused++; return; }
    stats.recv++;
    const n = acks.merge(m.e.filter(e => e && typeof e === 'object').map(e => ({ hash: e.hash, at: e.at, by: e.by, on: e.on })));
    if (n) { stats.merged += n; stats.last = { from, n, at: now() }; log('[analytics] review acks: ' + n + ' entr' + (n === 1 ? 'y' : 'ies') + ' from node ' + from); }
  });
  const tick = () => send(acks.exportAll().sort((a, b) => b.at - a.at));
  const t0 = setTimeout(tick, bootMs), t1 = setInterval(tick, everyMs); if (t0.unref) t0.unref(); if (t1.unref) t1.unref();
  return { stats, tick, stop() { clearTimeout(t0); clearInterval(t1); } };
}
