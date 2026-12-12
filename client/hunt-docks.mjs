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
// Node role -> local role. 'no-dock' (no dock to sit at) is a spectator ONLY for an unpaid wallet without a temp dock; a wallet in docks keeps the role it has,
// and a PAID seat of this session (paid = the phase machine's paidLatch) stays a hunter: a re-welcome never turns a paying player into a spectator (t2803 v2).
export function roleFor(role, address, docks, prev, paid = false) {
  if (role !== 'no-dock') return role;
  if (docks && Array.isArray(docks.list) && docks.list.includes(address)) return prev;
  return paid ? (prev && prev !== 'spectator' ? prev : 'hunter') : 'spectator';
}
