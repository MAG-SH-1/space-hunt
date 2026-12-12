// Ticket source = the bank hook on rshunt, read with READ-ONLY RPC. Every node reads it itself (own RPC endpoint), so a lobby
// / session start proposed by the leader is checked independently by each node before it takes part.
//   session  S..sid : [0]status [1]cap [2]seats [4..7]deadline [8..15]bank (tickets + treasure) [16..19]opened [20..27]bonus
//   seat     E..sid,idx : payer AccountID(20) | ... | amount(8 @20)
//   player session key: Memo 'sh-evr/session' = "SHEVR-SESS1|<sid>|<33B ed25519 pub hex>" on the player's ticket Payment
//     (tag (1<<29)|sid) or on a later login Payment (tag (5<<29)|code, 1 drop, returned by the hook). The latest validated wins.
//     The bank hook ignores memos on these payments, so no hook change is needed.
//   seed ledger: the ledger in which the cluster-signed 'K' (close sales) Invoke validated; its hash seeds the hunt.
import { createHash } from 'node:crypto';
import { accountIdOf, addressOfId, strOf } from './xahau.mjs';
import { hullsAt, MAINNET_SHIP_ISSUER } from './ship-hulls.mjs';   // t2758
import { ledgerDockProof } from './dock-proof.mjs';   // t2835
export const BANK_NS = createHash('sha256').update('sh-evr-bank').digest('hex').toUpperCase();
export const ST = { OPEN: 1, CLOSED: 2 };
export const SESSION_MEMO = 'sh-evr/session';
const K = (c, f) => { const b = Buffer.alloc(32); b[0] = c.charCodeAt(0); f(b); return b.toString('hex').toUpperCase(); };
export const keySession = sid => K('S', b => b.writeUInt32BE(sid >>> 0, 28));
export const keySeat = (sid, idx) => K('E', b => { b.writeUInt32BE(sid >>> 0, 27); b[31] = idx; });
export const keyRoster = i => K('K', b => { b[1] = 'k'.charCodeAt(0); b[31] = i; });
export const keyRosterM = () => K('K', b => { b[1] = 'M'.charCodeAt(0); });
export const keyLastSid = () => K('G', b => { b[31] = 'L'.charCodeAt(0); });
export const keyGamePool = () => K('G', b => { b[31] = 'G'.charCodeAt(0); });
export const sessionMemoData = (sid, pubHex) => `SHEVR-SESS1|${sid}|${String(pubHex).toUpperCase()}`;
export function parseSession(hex) {
  const b = Buffer.from(hex, 'hex'); if (b.length < 28) return null;
  // t2538 bank v0.7.6: [3] mode 0 legacy DLN | 1 WIN not anchored ([4..7] = W, no deadline) | 2 anchored at the first ticket ([4..7] = DLN)
  const mode = b[3] <= 2 ? b[3] : 0;
  return { status: b[0], cap: b[1], seats: b[2], mode, deadline: mode === 1 ? null : b.readUInt32BE(4), window: mode === 1 ? b.readUInt32BE(4) : null, bank: b.readBigUInt64BE(8), opened: b.readUInt32BE(16), bonus: b.readBigUInt64BE(20) };
}
export class XahauTickets {
  // rpc: async (method, params) — READ-ONLY calls only (ledger_entry, account_tx, ledger, tx)
  constructor({ rpc, poolAddress, namespace = BANK_NS, scanLimit = 400, winHookHash = null, hookCacheMs = 30_000 }) { Object.assign(this, { rpc, poolAddress, namespace, scanLimit, winHookHash, hookCacheMs }); this.pool = accountIdOf(poolAddress); this.hookSeen = { at: 0, hash: null }; }
  // t2538: rshunt slot 2 (bank) HookHash, read-only account_objects type hook, cached hookCacheMs; any error -> null (= legacy DLN path)
  async bankHookHash() {
    const now = Date.now(); if (this.hookSeen.at && now - this.hookSeen.at < this.hookCacheMs) return this.hookSeen.hash;
    let hash = null;
    try { const r = await this.rpc('account_objects', { account: this.poolAddress, type: 'hook', ledger_index: 'validated' }); const h = r && r.account_objects && r.account_objects[0] && r.account_objects[0].Hooks; hash = h && h[2] && h[2].Hook && typeof h[2].Hook.HookHash === 'string' ? h[2].Hook.HookHash.toUpperCase() : null; } catch { hash = null; }
    this.hookSeen = { at: now, hash }; return hash;
  }
  async state(key, ledger = 'validated') {
    try { const r = await this.rpc('ledger_entry', { hook_state: { account: this.poolAddress, key, namespace_id: this.namespace }, ledger_index: ledger }); return r.node.HookStateData; }
    catch (e) { if (e.rpc === 'entryNotFound') return null; throw e; }
  }
  async lastSid(ledger) { const h = await this.state(keyLastSid(), ledger); return h ? parseInt(h.slice(0, 8), 16) : null; }
  async gamePool(ledger) { const h = await this.state(keyGamePool(), ledger); return h ? BigInt('0x' + h.slice(0, 16)) : 0n; }
  async validatedLedger() { const r = await this.rpc('ledger', { ledger_index: 'validated' }); return Number(r.ledger_index ?? (r.ledger && r.ledger.ledger_index)); }
  // phase 4: everything the session-op policy needs, from this node's own read-only view
  async opsView() {
    const ledger = await this.validatedLedger(), ledgerAt = Date.now(), lastSid = await this.lastSid();   // t2834: ledgerAt = when this node read that validated index (lobby clock estimate)
    const last = lastSid ? await this.session(lastSid) : null;
    const hookHash = this.winHookHash ? await this.bankHookHash() : null;
    return { ledger, ledgerAt, lastSid: lastSid || 0, last, G: await this.gamePool(), hookHash, winHook: !!(hookHash && this.winHookHash && hookHash === String(this.winHookHash).toUpperCase()) };
  }
  async session(sid, ledger) { const h = await this.state(keySession(sid), ledger); return h ? parseSession(h) : null; }
  async seats(sid, n, ledger) {
    const out = [];
    for (let i = 0; i < n; i++) { const h = await this.state(keySeat(sid, i), ledger); if (h) out.push({ idx: i, address: addressOfId(Buffer.from(h, 'hex').subarray(0, 20)), drops: Buffer.from(h, 'hex').readBigUInt64BE(20) }); }
    return out;
  }
  async roster(ledger) {
    const keys = []; for (let i = 0; i < 5; i++) { const h = await this.state(keyRoster(i), ledger); if (h) keys.push({ keyIndex: i, pub: Buffer.from(h, 'hex') }); }
    const m = await this.state(keyRosterM(), ledger); return { keys, m: m ? parseInt(m.slice(0, 2), 16) : null };
  }
  // validated txs to the pool, oldest first, bounded scan (read-only)
  async poolTxs(minLedger = -1, maxLedger = -1) {
    const out = []; let marker;
    while (out.length < this.scanLimit) {
      const r = await this.rpc('account_tx', { account: this.poolAddress, ledger_index_min: minLedger, ledger_index_max: maxLedger, forward: true, limit: 200, ...(marker ? { marker } : {}) });
      for (const t of r.transactions || []) if (t.validated && t.meta && t.meta.TransactionResult === 'tesSUCCESS') out.push({ ...(t.tx || t.tx_json), ledger_index: (t.tx || t.tx_json).ledger_index ?? t.ledger_index, hash: (t.tx || t.tx_json).hash ?? t.hash });
      if (!r.marker) break; marker = r.marker;
    }
    return out;
  }
  // address -> 33B session pub (latest validated ticket/login memo for this sid, from that address)
  async sessionKeys(sid, addresses, txs) {
    const want = new Set(addresses), keys = {};
    for (const t of txs) {
      if (t.TransactionType !== 'Payment' || t.Destination !== this.poolAddress || !want.has(t.Account)) continue;
      const kind = (t.DestinationTag >>> 0) >>> 29; if (!(kind === 1 && ((t.DestinationTag >>> 0) & 0x1FFFFFFF) === sid) && kind !== 5) continue;
      for (const m of t.Memos || []) {
        if (strOf(m.Memo.MemoType) !== SESSION_MEMO) continue;
        const [tag, s, pub] = strOf(m.Memo.MemoData).split('|');
        if (tag === 'SHEVR-SESS1' && Number(s) === sid && /^ED[0-9A-F]{64}$/.test(pub)) keys[t.Account] = pub;
      }
    }
    return keys;
  }
  // the validated 'K' Invoke for this sid (any relayer) -> its ledger index + hash (hunt seed)
  async closeInfo(sid, txs) {
    for (const t of txs) {
      if (t.TransactionType !== 'Invoke' || t.Destination !== this.poolAddress) continue;
      const p = Object.fromEntries((t.HookParameters || []).map(x => [strOf(x.HookParameter.HookParameterName), x.HookParameter.HookParameterValue]));
      if (strOf(p.OP) === 'K' && p.SID && parseInt(p.SID, 16) === sid) {
        const l = await this.rpc('ledger', { ledger_index: t.ledger_index });
        return { ledgerIndex: t.ledger_index, ledgerHash: l.ledger_hash || l.ledger.ledger_hash, tx: t.hash };
      }
    }
    return null;
  }
  // everything a node needs to take part in a session, read on its own; cfgHash must match the leader's proposal
  async huntConfig(sid, { minLedger = -1, game = {}, relayer, networkId = 21337, mapDocks = null } = {}) {
    const s = await this.session(sid); if (!s) return { error: 'no session' };
    if (s.status !== ST.CLOSED) return { error: 'sales not closed', session: s };
    // t2141: rshunt has >> scanLimit (400) historical txs; a default scan from genesis never reaches this sid's K/ticket.
    const from = (s.opened > 0) ? s.opened : (minLedger > 0 ? minLedger : -1);
    const txs = await this.poolTxs(from);
    const close = await this.closeInfo(sid, txs); if (!close) return { error: 'close tx not found' };
    const seats = await this.seats(sid, s.seats);
    // t2641 hole 8/fix 7 (node pkg B): session keys are frozen at the K ledger. A re-key (login) Payment validated AFTER K was seen by some nodes
    // and not others (scan time) -> different keys / cfgHash (stuck start, unverifiable signatures). Bounded by the validated K ledger it is the same on
    // every node. cfgHash is unchanged whenever no post-K key tx exists (the normal case).
    const keys = await this.sessionKeys(sid, seats.map(x => x.address), txs.filter(t => !(Number(t.ledger_index) > Number(close.ledgerIndex))));
    const pub = { sid, ledgerIndex: close.ledgerIndex, ledgerHash: close.ledgerHash, seats: seats.map(x => ({ idx: x.idx, address: x.address })), keys, bank: String(s.bank) };
    // t2758 (settings game.nftHullsFromSid N: sessions sid >= N): owned official hulls of every seat at the K ledger -> pub.hulls (cfgHash) -> core o.hulls.
    //   RPC failure = 'config not ready' (retried next poll); a node whose answer differs refuses the start (cfgHash mismatch), as for keys.
    //   Absent / sid < N -> pub and cfgHash byte-identical to before.
    // t2835: payers that hold a raven licence on the LEDGER but have no dock on the frozen map get one for THIS hunt: proof pinned to the K ledger (same on every
    //   node), result in pub.docks (cfgHash). Only when mapDocks is given (cluster node), game.autoDocks !== false and at least one payer qualifies -> otherwise
    //   pub / cfgHash are byte-identical to before. RPC trouble = 'config not ready' (retried), never a negative proof.
    if (mapDocks && game.autoDocks !== false) {
      const need = [...new Set(seats.map(x => x.address))].filter(a => !mapDocks.has(a)).sort(), docks = [];
      for (const a of need) { try { if ((await ledgerDockProof(this.rpc, a, Number(close.ledgerIndex))).ok) docks.push(a); } catch (e) { return { error: 'dock proof: ' + String((e && e.message) || e).slice(0, 80) }; } }
      if (docks.length) pub.docks = docks;
    }
    const hullsOn = Number.isInteger(game.nftHullsFromSid) && sid >= game.nftHullsFromSid;
    if (hullsOn) { try { pub.hulls = await hullsAt(this.rpc, pub.seats.map(x => x.address), Number(close.ledgerIndex), { issuers: Array.isArray(game.shipIssuers) && game.shipIssuers.length ? game.shipIssuers : [MAINNET_SHIP_ISSUER] }); } catch (e) { return { error: 'hulls not ready: ' + String(e && e.message || e).slice(0, 60) }; } }
    const { nftHullsFromSid: _h, shipIssuers: _i, autoDocks: _ad, ...gameRest } = game;
    const cfgHash = createHash('sha256').update('SHEVR-CFG1|' + JSON.stringify(pub)).digest('hex');
    const hunt = {
      sid, networkId, cfgHash, pool: this.pool, poolAddress: this.poolAddress, relayer, cap: s.bank,
      seats: pub.seats, playerKeys: Object.fromEntries(Object.entries(keys).map(([a, k]) => [a, Buffer.from(k, 'hex')])),
      game: { sid: 'S' + sid, ledgerHash: close.ledgerHash, players: pub.seats.map(x => x.address), treasureXah: Number(s.bank) / 1e6, mode: 'hookG', ...gameRest, ...(hullsOn ? { hulls: pub.hulls } : {}), ...(pub.docks ? { docks: pub.docks } : {}) },
    };
    return { hunt, pub, cfgHash };
  }
}
