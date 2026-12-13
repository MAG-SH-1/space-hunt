// t2804 v1: browser state that belongs to ONE wallet but is stored without the address in its key. ONE owner: which keys, and when they go.
// SCOPE_KEY records the wallet that state belongs to. A different wallet (or an unknown owner at sign-in) starts clean; sign-out clears everything.
// State that carries the address inside its own key (hunt.profile.<r..>, hunt.life.<r..>, game-key:<r..> in IndexedDB, hunt.adoptReload.<r..>) is not listed here.
export const SCOPE_KEY = 'hunt.scope';
export const LOCAL_KEYS = ['hunt.home', 'hunt.resume', 'hunt.nftShip'];   // hunt.nftShip: a pre-t2804 global hull choice, nothing reads it any more
export const SESSION_KEYS = ['hunt.waitSeat', 'hunt.buyTicket', 'hunt.resuming', 'hunt.roomSeed', 'hunt.hubChosen', 'sh.paidSeat.v1', 'sh.flowSeat.v1'];
const st = (o, k) => { try { return o && o[k] || globalThis[k] || null; } catch { return null; } };
const del = (s, ks) => { for (const k of ks) { try { s && s.removeItem(k); } catch {} } };
// scopeTo(address): the wallet is about to be (or already is) the signed-in one.
//   adopt: boot with a stored sign-in - state of an unknown owner is taken over, a KNOWN other owner is cleared.
//   strict (default): a new sign-in - state of an unknown owner is cleared too (that is how a pre-t2804 browser holds the previous wallet's state).
// returns true when state was cleared.
export function scopeTo(address, { adopt = false, local, session } = {}) {
  const L = st({ localStorage: local }, 'localStorage'), S = st({ sessionStorage: session }, 'sessionStorage');
  if (!address) return clear({ local: L, session: S });
  let prev = null; try { prev = L && L.getItem(SCOPE_KEY); } catch {}
  if (prev === address) return false;
  const wipe = !(adopt && !prev);
  if (wipe) { del(L, LOCAL_KEYS); del(S, SESSION_KEYS); }
  try { L && L.setItem(SCOPE_KEY, address); } catch {}
  return wipe;
}
// sign-out / revoked sign-in: nothing of the wallet stays (hunt.auth is the sign-in itself)
export function clear({ local, session } = {}) {
  const L = local || st({}, 'localStorage'), S = session || st({}, 'sessionStorage');
  del(L, [...LOCAL_KEYS, 'hunt.auth', SCOPE_KEY]); del(S, SESSION_KEYS); return true;
}
// at load (main.js imports this module first): a stored sign-in adopts / clears the state before any module reads it
export const booted = (() => { try { const a = JSON.parse(globalThis.localStorage.getItem('hunt.auth') || 'null'); return a && typeof a.address === 'string' ? scopeTo(a.address, { adopt: true }) : false; } catch { return false; } })();
// t2805: per-wallet preferences that must SURVIVE a wallet switch and never leak to another wallet: the address is part of the key.
// One of them: "Don't show again" on the temporary-dock message (dockWaitBox, state temp).
export const prefKey = (name, address) => 'hunt.pref.' + name + '.' + address;
export function prefGet(name, address, local) {
  const L = local || st({}, 'localStorage'); if (!address || !L) return false;
  try { return L.getItem(prefKey(name, address)) === '1'; } catch { return false; }
}
export function prefSet(name, address, on, local) {
  const L = local || st({}, 'localStorage'); if (!address || !L) return false;
  try { if (on) L.setItem(prefKey(name, address), '1'); else L.removeItem(prefKey(name, address)); } catch {}
  return !!on;
}
