// t2123: settings catch-up. A member that was restarting while a new settings envelope was broadcast ('lset', one shot in
// lease-ops) stays on the old v forever. Every node announces its running v ('_sv'); a node with a newer signed envelope on
// disk sends it to the lagging peer as a normal 'lset' (the receiver's lease-ops verifies it against the on-ledger roster and
// adopts only a valid, newer one). At most one send per peer per resendMs. lease-ops itself is unchanged.
export function attachSettingsCatchup({ net, myId, v, readEnv, everyMs = 60_000, resendMs = 10 * 60_000, now = () => Date.now(), log = () => {} }) {
  const sentAt = new Map(), stats = { announced: 0, sent: 0 };
  net.tap('_sv', (from, m) => {
    const pv = Number(m && m.v); if (!Number.isFinite(pv) || pv >= v) return;
    if (sentAt.has(from) && now() - sentAt.get(from) < resendMs) return;
    let env = null; try { env = readEnv(); } catch { env = null; }
    if (!env || !env.settings || env.settings.v !== v || !Array.isArray(env.sigs)) return;
    sentAt.set(from, now()); stats.sent++; log('settings catch-up: node', from, 'runs v' + pv + ', sent envelope v' + v);
    net.send(myId, from, { t: 'lset', env });
  });
  const tick = () => { stats.announced++; net.broadcast(myId, { t: '_sv', v }); };
  const timer = setInterval(tick, everyMs); if (timer.unref) timer.unref();
  const first = setTimeout(tick, Math.min(15_000, everyMs)); if (first.unref) first.unref();
  return { stats, tick, stop() { clearInterval(timer); clearTimeout(first); } };
}
