// t2835 (Lexx 00:39 12.12, captain's rule "a new raven-licence player gets his dock by himself"): LEDGER-ONLY licence proof, port of the droplet
// dock-registry.mjs verify() (bound format). Every read is pinned to ONE ledger index (the K ledger every node already agrees on), so all nodes derive
// the same dock set -> same cfgHash -> same world. Registry hook state 0x05+accountID(20)+11 zero bytes (namespace ODIN_NS) of the Odin registry account must
// exist with the bound format (>= 38 B: bytes 6..37 = URITokenID); that URIToken: Issuer == registry, URI 'odinseyes:raven:v2:...', Owner == payer.
// Legacy 6-byte flags need the official HTTP list (not a ledger fact, not deterministic across nodes) -> no dock (the ticket is refunded by R).
// Transport/RPC errors THROW (retried next poll, never a negative proof); only entryNotFound / a failed check is negative.
import { accountIdOf } from './xahau.mjs';
export const ODIN_REGISTRY = 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb';
export const ODIN_NS = '344273669F1DD5813CBB3BB508BCE812D13037EEC3E6B17885545DE7ABBA2159';
export const LICENCE_URI_PREFIX = 'odinseyes:raven:v2:';
const uriText = hex => { try { return Buffer.from(String(hex || ''), 'hex').toString('utf8'); } catch { return ''; } };
const notFound = e => e && (e.rpc === 'entryNotFound' || /entryNotFound/.test(String(e.message || e)));
export async function ledgerDockProof(rpc, addr, ledgerIndex) {   // -> { ok, reason }   throws on RPC trouble
  let id; try { id = accountIdOf(addr); } catch { return { ok: false, reason: 'bad-address' }; }
  if (!id || id.length !== 20) return { ok: false, reason: 'bad-address' };
  const key = '05' + Buffer.from(id).toString('hex').toUpperCase() + '00'.repeat(11);
  let h; try { h = await rpc('ledger_entry', { hook_state: { account: ODIN_REGISTRY, key, namespace_id: ODIN_NS }, ledger_index: ledgerIndex }); } catch (e) { if (notFound(e)) return { ok: false, reason: 'not-activated' }; throw e; }
  const hex = h && h.node && h.node.HookStateData; if (typeof hex !== 'string' || !/^([0-9A-Fa-f]{2})+$/.test(hex) || hex.length < 12) return { ok: false, reason: 'flag-malformed' };
  const b = Buffer.from(hex, 'hex'); if (b.length < 38) return { ok: false, reason: 'legacy-format-not-ledger-provable' };
  const tok = b.subarray(6, 38); if (!tok.some(x => x)) return { ok: false, reason: 'legacy-format-not-ledger-provable' };
  let t; try { t = await rpc('ledger_entry', { uri_token: tok.toString('hex').toUpperCase(), ledger_index: ledgerIndex }); } catch (e) { if (notFound(e)) return { ok: false, reason: 'bound-token-not-found' }; throw e; }
  const n = (t && t.node) || {};
  if (n.LedgerEntryType !== 'URIToken' || n.Issuer !== ODIN_REGISTRY || !uriText(n.URI).startsWith(LICENCE_URI_PREFIX)) return { ok: false, reason: 'not-a-raven-licence' };
  if (n.Owner !== addr) return { ok: false, reason: 'not-owner' };
  return { ok: true, reason: null, ledger: Number(t && t.ledger_index) || Number(h && h.ledger_index) || null };
}
