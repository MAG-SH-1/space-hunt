// t2124 stage 5 (captain t2123s10281 «Да, разрешаю игровые операции и выплаты»): mainnet submission of the cluster's GAME ops on
// the bank hook v0.6 (O open, K close sales, B bonus to bank, F timeout refund, R result/payouts) from this node's OWN wallet.
// relayer.mjs is unchanged (it still refuses game ops); this wrapper uses it only to build + sign, and submits itself after:
//   1. shape whitelist: Invoke to the pool, no Amount/Memos/Flags, NetworkID = network, fee <= cap, exact HookParameter names per OP,
//      >= M distinct 65-byte signatures for O/K/B/R (none for F)
//   2. kill switch (enabled flag, live-read), per (op,sid) attempt limit + min gap, global hourly cap
//   3. fresh ledger re-check right before sending (read-only): O only with no session; K only OPEN; B only CLOSED with bonus 0 and
//      AMT <= G; R only while the session exists and sum(PAY) <= session bank; F only after the deadline
// The bank hook re-checks everything again (roster signatures >= KM, states); it pays or books "owed" (can_receive) itself.
import { decode, MAINNET_ID } from './xahau.mjs';
import { LOOPBACK, MAINNET_URLS } from './relayer.mjs';
import { ST } from './tickets.mjs';
import { lapsedEmpty } from './ops-policy.mjs';   // t2538
const pname = q => Buffer.from(q.HookParameter.HookParameterName, 'hex').toString('latin1');
const EXTRA = { O: ['CAP', 'DLN', 'WIN'], K: [], B: ['AMT'], R: ['PAY'], F: [] };   // t2538: O carries DLN (legacy) OR WIN (bank v0.7.6), never both
export function gameKind(tx, { pool, networkId = MAINNET_ID, maxFeeDrops = 1000000, minSigs = 3 } = {}) {
  if (!tx || tx.TransactionType !== 'Invoke' || tx.Destination !== pool || Number(tx.NetworkID) !== networkId) return null;
  if (tx.Amount !== undefined || tx.Memos !== undefined || (tx.Flags !== undefined && Number(tx.Flags) !== 0)) return null;
  if (!(BigInt(tx.Fee || 0) > 0n && BigInt(tx.Fee) <= BigInt(maxFeeDrops))) return null;
  const ps = (tx.HookParameters || []).map(q => [pname(q), String(q.HookParameter.HookParameterValue || '')]), names = ps.map(x => x[0]);
  if (new Set(names).size !== names.length) return null;
  const get = n => (ps.find(x => x[0] === n) || [])[1];
  const op = Buffer.from(get('OP') || '', 'hex').toString('latin1'); if (!(op in EXTRA)) return null;
  if (!/^[0-9A-F]{8}$/i.test(get('SID') || '')) return null;
  const sigs = names.filter(n => /^S[0-4]$/.test(n));
  if (!names.every(n => n === 'OP' || n === 'SID' || EXTRA[op].includes(n) || /^S[0-4]$/.test(n))) return null;
  if (op === 'F') { if (sigs.length) return null; }
  else { if (sigs.length < minSigs || !sigs.every(n => /^[0-9A-F]{130}$/i.test(get(n)))) return null;
    const idx = sigs.map(n => parseInt(get(n).slice(0, 2), 16)); if (new Set(idx).size !== idx.length || idx.some(i => i > 4)) return null; }
  if (op === 'O' && !(/^[0-9A-F]{2}$/i.test(get('CAP') || '') && ((get('DLN') !== undefined) !== (get('WIN') !== undefined)) && /^[0-9A-F]{8}$/i.test(get('DLN') || get('WIN') || ''))) return null;
  if (op === 'B' && !/^[0-9A-F]{16}$/i.test(get('AMT') || '')) return null;
  if (op === 'R' && get('PAY') !== undefined && !(get('PAY').length % 18 === 0 && get('PAY').length > 0)) return null;
  return { op, sid: parseInt(get('SID'), 16), amt: get('AMT') ? BigInt('0x' + get('AMT')) : null,
    pay: get('PAY') ? [...Buffer.from(get('PAY'), 'hex').reduce((a, _, i, b) => (i % 9 === 0 ? a.push(b.readBigUInt64BE(i + 1)) : 0, a), [])] : [] };
}
// ledger re-check (read-only) -> null = OK, else why not
export async function ledgerCheck(k, tickets, { persistent = false } = {}) {
  const v = await tickets.opsView(), s = k.sid === v.lastSid ? v.last : await tickets.session(k.sid);
  if (k.op === 'O') return persistent ? (v.last && v.last.status === ST.OPEN && v.last.cap === 1 && v.last.seats === 0 ? 'empty CAP 1 session already open' : k.sid === v.lastSid + 1 ? null : 'sid not last+1') : (v.last && !lapsedEmpty(v, v.last) ? 'a session exists' : k.sid === v.lastSid + 1 ? null : 'sid not last+1');   // t2538 + persistent CAP 1 coexistence
  if (!s) return 'no such session on the ledger (already settled?)';
  if (k.op === 'K') return s.status === ST.OPEN ? null : 'sales not open';
  if (k.op === 'B') return s.status !== ST.CLOSED ? 'sales not closed' : s.bonus !== 0n ? 'bonus already added' : k.amt > v.G ? 'AMT above G' : null;
  if (k.op === 'R') { const sum = k.pay.reduce((a, d) => a + d, 0n); const closedOk = s.status === ST.CLOSED || (persistent && s.cap === 1 && s.seats >= 1); return !closedOk ? 'sales not closed' : sum > s.bank ? 'payouts ' + sum + ' above the session bank ' + s.bank : null; }
  if (k.op === 'F') return !Number.isInteger(s.deadline) ? 'no deadline yet (WIN session without tickets)' : !(s.seats > 0) ? 'no seats (never F an empty session)' : v.ledger > s.deadline ? null : 'deadline not passed';   // t2538
  return 'op';
}
export class GameRelayer {
  // relayer: Relayer (sign only); tickets: XahauTickets (read-only); enabled: () => bool (kill switch, read on every submit)
  // t2771 (Lexx 23:14 Kyiv 11.12, sid 126 K stuck on 'ledger read failed: rate limit'): rpcs = RpcFailover (evr-caps pattern) for the ledger re-check;
  // submitUrls = submit endpoints in order (url first). K/F whose ledger re-check cannot be read on ANY rpc are submitted anyway: the bank hook validates.
  constructor({ relayer, tickets, pool, url = 'https://xahau.network', rpcs = null, submitUrls = null, networkId = MAINNET_ID, enabled = () => true, maxFeeDrops = 1000000, minSigs = 3,
    perOpSid = 6, perOpSidR = 500, minGapMs = 45_000, perHour = 40, persistent = false, now = () => Date.now(), fetchImpl = globalThis.fetch, log = () => {} }) {
    Object.assign(this, { relayer, tickets, pool, url, networkId, enabled, maxFeeDrops, minSigs, perOpSid, perOpSidR, minGapMs, perHour, persistent, now, fetchImpl, log });
    this.rpcs = rpcs; this.submitUrls = [...new Set([url, ...(Array.isArray(submitUrls) ? submitUrls : [])])].filter(x => networkId !== MAINNET_ID || MAINNET_URLS.has(x));
    this.address = relayer.address; this.sent = new Map(); this.hour = []; this.stats = { submitted: 0, refused: 0, ok: 0, failed: 0, last: null };
    let u; try { u = new URL(url); } catch { throw new Error('bad url'); }
    if (networkId === MAINNET_ID ? !MAINNET_URLS.has(url) : !LOOPBACK.has(u.hostname)) throw new Error('game relayer: url not allowed for network ' + networkId);
  }
  prepare(inv) { return this.relayer.prepare(inv); }
  refuse(why, hash) { this.stats.refused++; this.log('game submit refused:', why); return { submitted: false, refused: why, hash }; }
  async submit(signed) {
    let tx; try { tx = decode(signed.blob); } catch { return this.refuse('undecodable', signed.hash); }
    if (tx.Account !== this.address) return this.refuse('not my wallet', signed.hash);
    const k = gameKind(tx, { pool: this.pool, networkId: this.networkId, maxFeeDrops: this.maxFeeDrops, minSigs: this.minSigs });
    if (!k) return this.refuse('not an allowed game op shape', signed.hash);
    if (!this.enabled()) return this.refuse('kill switch: game submission off', signed.hash);
    const t = this.now(), key = k.op + ':' + k.sid, e = this.sent.get(key) || { n: 0, at: 0, hashes: [] };
    if (e.hashes.includes(signed.hash)) return this.refuse('same tx already submitted', signed.hash);
    if (t - e.at < this.minGapMs) return this.refuse(key + ' sent ' + Math.round((t - e.at) / 1000) + ' s ago', signed.hash);
    const cap = k.op === 'R' ? this.perOpSidR : this.perOpSid;   // t2641 audit #1: R is retried until the DLN (the session loop backs off + stops at DLN / once settled); hourly cap + min gap still apply
    if (e.n >= cap) return this.refuse(key + ' attempt limit ' + cap, signed.hash);
    this.hour = this.hour.filter(x => t - x < 3600_000); if (this.hour.length >= this.perHour) return this.refuse('hourly cap ' + this.perHour, signed.hash);
    let why, unread = false;
    try { why = await ledgerCheck(k, this.rpcs ? Object.create(this.tickets, { rpc: { value: (m, p) => this.rpcs.call(m, p) } }) : this.tickets, { persistent: this.persistent }); }
    catch (er) { why = 'ledger read failed: ' + er.message; unread = true; }
    if (why && unread && (k.op === 'K' || k.op === 'F')) { this.log('game submit', key, 'ledger unreadable on every rpc -> submit anyway, the hook validates:', why); this.stats.unreadSubmits = (this.stats.unreadSubmits || 0) + 1; why = null; }
    if (why) return this.refuse(key + ': ' + why, signed.hash);
    e.n++; e.at = t; e.hashes.push(signed.hash); this.sent.set(key, e); this.hour.push(t);
    if (this.sent.size > 500) this.sent.delete(this.sent.keys().next().value);
    this.log('game submit', key, signed.hash, 'fee', tx.Fee, 'attempt', e.n);
    let j = {};
    // t2771: submit to the first endpoint; a transport error, HTTP 429/5xx or a rate-limit answer moves the SAME signed blob to the next endpoint
    for (let i = 0; i < this.submitUrls.length; i++) {
      const u = this.submitUrls[i];
      try { const r = await this.fetchImpl(u, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'submit', params: [{ tx_blob: signed.blob }] }) });
        j = (await r.json()).result || {}; if (r.status === 429 || r.status >= 500) j = { ...j, engine_result: j.engine_result || 'httpError', error: 'HTTP ' + r.status }; }
      catch (er) { j = { engine_result: 'netError', error: er.message }; }
      const transient = /^(netError|httpError)$/.test(j.engine_result || '') || /rate ?limit|slow ?down|too ?busy|quota/i.test(String(j.error_message || j.error || ''));
      if (!transient || i === this.submitUrls.length - 1) break;
      this.log('game submit', key, 'endpoint', u, 'failed:', j.engine_result || j.error, '-> next endpoint'); this.stats.submitFailovers = (this.stats.submitFailovers || 0) + 1;
    }
    const ok = /^(tes|terQUEUED)/.test(j.engine_result || ''); this.stats.submitted++; ok ? this.stats.ok++ : this.stats.failed++;
    this.stats.last = { key, hash: signed.hash, result: j.engine_result || null, at: new Date(t).toISOString() };
    return { submitted: true, kind: 'game-' + k.op, engine_result: j.engine_result, ok, hash: signed.hash };
  }
}
