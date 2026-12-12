// t2804 v1: bank-hook player registration, ONE owner. The bank hook (v0.4+, hook parameter REG=1) accepts a ticket only from a wallet whose
// player row P+account exists in the hook state (written by the wallet's first LOGIN Payment: 1 drop, DestinationTag kind 5, returned by the hook).
// A ticket from an unregistered wallet is rolled back on the ledger ("SHEVR: not registered, log in first", tecHOOK_REJECTED, the fee is burned).
// This module reads that row read-only (public Xahau RPC ledger_entry hook_state) so the client asks for the LOGIN payment BEFORE it offers a ticket.
const AL = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';
export const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
export const BANK_NS = '2275C97536C097703093D1C36D13522A684140B56FFD46D8BB2868D4806FF149';   // sha256("sh-evr-bank"), same value as sh-config.json bankNs
export const RPCS = ['https://xahau.network', 'https://xahau.org'];
const hex = u => [...u].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
// r-address -> 20-byte account id (version 0, 4-byte double-sha256 checksum verified); null when it is not a valid classic address
export async function accountId(addr, subtle = globalThis.crypto && globalThis.crypto.subtle) {
  if (typeof addr !== 'string' || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(addr) || !subtle) return null;
  let n = 0n; for (const c of addr) { const v = AL.indexOf(c); if (v < 0) return null; n = n * 58n + BigInt(v); }
  const b = new Uint8Array(25); for (let i = 24; i >= 0; i--) { b[i] = Number(n & 255n); n >>= 8n; }
  if (n !== 0n || b[0] !== 0) return null;
  const d = new Uint8Array(await subtle.digest('SHA-256', new Uint8Array(await subtle.digest('SHA-256', b.slice(0, 21)))));
  return d[0] === b[21] && d[1] === b[22] && d[2] === b[23] && d[3] === b[24] ? b.slice(1, 21) : null;
}
// hook state key of the player row: 'P' + 20-byte account id, zero padded to 32 bytes (bank-hook key_player)
export async function playerKey(addr, subtle) { const id = await accountId(addr, subtle); if (!id) return null; const k = new Uint8Array(32); k[0] = 0x50; k.set(id, 1); return hex(k); }
const rpcOnce = async (fx, url, params, ms) => {
  const ac = typeof AbortController === 'function' ? new AbortController() : null; const to = ac && setTimeout(() => ac.abort(), ms);
  try { const r = await fx(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'ledger_entry', params: [params] }), ...(ac ? { signal: ac.signal } : {}) }); if (!r.ok) return null; const j = await r.json(); return j && j.result || null; }
  catch { return null; } finally { if (to) clearTimeout(to); }
};
// true = row exists, false = validated ledger says no row, null = could not be read (every endpoint failed)
export async function readRegistered(address, { fetchImpl = globalThis.fetch && globalThis.fetch.bind(globalThis), rpcs = RPCS, ns = BANK_NS, pool = POOL, ms = 6000, subtle } = {}) {
  const key = await playerKey(address, subtle); if (!key || !fetchImpl) return null;
  for (const u of rpcs) {
    const r = await rpcOnce(fetchImpl, u, { hook_state: { account: pool, key, namespace_id: ns }, ledger_index: 'validated' }, ms);
    if (!r) continue;
    if (r.error === 'entryNotFound') return false;
    if (r.node && r.node.HookStateData != null) return true;
  }
  return null;
}
// per-address memory: a registered row never goes away, so only `true` is remembered, and only under the address it was read for
export function createPlayerReg(o = {}) {
  const yes = new Set();
  return {
    async check(address, { fresh = false } = {}) {
      if (!address) return null;
      if (!fresh && yes.has(address)) return true;
      const v = await (o.read || readRegistered)(address, o);
      if (v === true) yes.add(address);
      return v;
    },
    forget(address) { if (address) yes.delete(address); else yes.clear(); },
  };
}
