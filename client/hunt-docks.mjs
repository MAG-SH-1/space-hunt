// t2802 v3: temporary raven docks on the client. temp-docks.mjs is the node's own game/temp-docks.mjs (byte copy: one source, same map as the core).
// This file only reads the welcome and decides the role; main.js builds the world with applyTempDocks (the single owner of the map).
import { tempDockList } from './temp-docks.mjs?v=t2802v5';
// welcome (view: top level; player frame: game.docks) -> {list, key}; null = this message carries no docks field (old node / not a welcome): leave the world as it is.
export function welcomeDocks(m) {
  const raw = m && Array.isArray(m.docks) ? m.docks : m && m.game && Array.isArray(m.game.docks) ? m.game.docks : null;
  if (!raw) return null;
  const list = tempDockList(raw);
  return { list, key: list.join(',') };
}
// Node role -> local role. 'no-dock' (paid, no dock to sit at) is a spectator ONLY while the wallet has no temp dock; a wallet in docks keeps the role it has.
export function roleFor(role, address, docks, prev) {
  if (role !== 'no-dock') return role;
  return docks && Array.isArray(docks.list) && docks.list.includes(address) ? prev : 'spectator';
}
