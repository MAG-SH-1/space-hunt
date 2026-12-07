// t1967u: automatic node top-up, cluster side. The roster hook v2 on the bank pays (from T) to the account of a CURRENT roster key
// when its XAH balance < FLO, up to FTG, within FND/FGD daily caps. Anyone may trigger it with an Invoke to the bank WITHOUT "OP"
// and with HookParameter FSL = roster slot. Here the coordinator (leader) checks all roster accounts read-only and builds those
// Invokes; the Relayer signs them with the leader's own node key (it pays only the ~0.15 XAH fee). A node that is at 0 XAH (new or
// replacement) cannot send anything itself, so another node triggers for it. Nothing here submits; Relayer.submit keeps its guards.
import { addressOfPub, hexOf } from './xahau.mjs';
export const FUND_DEFAULTS = { floDrops: 6_000_000, minIntervalMs: 10 * 60_000, rejectBackoffMs: 6 * 3600_000 };   // t2651 (captain 19:44 «пополнение с 6 до 20 XAH»): ask below 6 XAH (was 3); settings ops.funderFloDrops overrides
// roster: [{ slot, pubHex }]; balanceOf: async address -> drops (number) or null when the account does not exist
export class NodeFunder {
  constructor({ pool, selfPub = null, roster = [], rosterSource = null, balanceOf, floDrops = FUND_DEFAULTS.floDrops, minIntervalMs = FUND_DEFAULTS.minIntervalMs, now = () => Date.now(), log = () => {} }) {
    Object.assign(this, { pool, selfPub: selfPub && selfPub.toUpperCase(), roster, rosterSource, balanceOf, floDrops, minIntervalMs, now, log }); this.last = new Map();
  }
  setRoster(roster) { this.roster = roster; }
  // t2651: the hook refused (e.g. live FLO still 3 XAH while the balance is 3..6) -> do not retry that slot for rejectBackoffMs (fee saved)
  refused(d, ms = FUND_DEFAULTS.rejectBackoffMs) { this.last.set(d.slot + ':' + d.address, this.now() + ms - this.minIntervalMs); }
  invokeFor(slot) { return { TransactionType: 'Invoke', Destination: this.pool, HookParameters: [{ HookParameter: { HookParameterName: hexOf('FSL'), HookParameterValue: slot.toString(16).padStart(2, '0').toUpperCase() } }] }; }
  // -> list of { slot, address, balance, invoke } that need a top-up now (at most one per slot per minIntervalMs)
  async due() {
    const out = [], t = this.now();
    for (const { slot, pubHex } of this.roster) {
      // t2014u roster v3: the hook only pays the SENDER signed with the slot's key -> each node triggers only for itself, and only once its wallet exists
      if (this.selfPub && pubHex.toUpperCase() !== this.selfPub) continue;
      const address = addressOfPub(pubHex), k = slot + ':' + address;
      if (this.last.has(k) && t - this.last.get(k) < this.minIntervalMs) continue;
      let bal; try { bal = await this.balanceOf(address); } catch (e) { this.log('balance read failed', address, e.message); continue; }
      if (this.selfPub && bal == null) { this.log('own wallet not activated yet (needs a plain Payment)', address); continue; }
      if (bal == null || bal < this.floDrops) { this.last.set(k, t); out.push({ slot, address, balance: bal, invoke: this.invokeFor(slot) }); }
    }
    return out;
  }
}
// read-only balance helper for a rpcClient: null when actNotFound
export const balanceVia = rpc => async address => {
  try { const r = await rpc('account_info', { account: address, ledger_index: 'validated' }); return r?.account_data ? Number(r.account_data.Balance) : null; }
  catch (e) { if (/actNotFound/.test(e.message)) return null; throw e; }
};
// t1972: roster straight from the bank namespace (read-only), so a rotation is picked up without a restart
export const rosterVia = (rpc, pool, ns) => async () => {
  let r; try { r = await rpc('account_namespace', { account: pool, namespace_id: ns, ledger_index: 'validated' }); } catch (e) { if (/namespaceNotFound/.test(e.message)) return []; throw e; }
  const out = [];
  for (const e of r.namespace_entries || []) { const k = e.HookStateKey.toUpperCase(); if (k.startsWith('4B6B') && /^0+$/.test(k.slice(4, 62)) && e.HookStateData.length === 66) out.push({ slot: parseInt(k.slice(62), 16), pubHex: e.HookStateData.toUpperCase() });
    // t2067u roster v5: hot-standby keys 'K''s'..j are topped up the same way with FSL 0x10+j (the standby node sends F for itself)
    else if (k.startsWith('4B73') && /^0+$/.test(k.slice(4, 62)) && parseInt(k.slice(62), 16) < 2 && e.HookStateData.length === 66) out.push({ slot: 0x10 + parseInt(k.slice(62), 16), pubHex: e.HookStateData.toUpperCase() }); }
  return out.sort((a, b) => a.slot - b.slot);
};
