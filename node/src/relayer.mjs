// Relayer: turns the cluster-signed bank Invoke (authority = >= M node signatures inside HookParameters) into a signed Xahau tx.
// The relayer account is the node's own ed25519 key (address = deriveAddress(node pub)), so no extra secret exists anywhere;
// it only pays the fee. Any account may relay: the bank hook checks the node signatures, not the sender.
//
// SAFETY (t1947u): this code can BUILD and SIGN locally. It can NOT submit to Xahau mainnet:
//   submit() refuses any tx with NetworkID 21337 and any endpoint that is not loopback (127.0.0.1 / ::1 / localhost).
//   Enabling real submission is a deliberate code change that needs the captain's explicit «да» for that transaction.
// t2015u (captain «да»: nodes submit to mainnet): ONLY with an explicit `mainnet` policy { url, pool, maxFeeDrops } and these kinds:
//   E = lease extend Invoke to the pool (LOP 'E' + LID/MOM/LXP + S0..S4, MOM 1), F = own top-up Invoke to the pool (FSL only).
//   t2172u/t2179u: V = daily bank RVN claim+sweep Invoke (single HookParameter OP 'V') when ops.rvnInflow is on.
//   t2430: U = same-day sweep-only follow-up (single HookParameter OP 'U'); same shape as V, never RCLAIM.
//   Everything else (acquire = new lease, roster rotation, settings, game ops, payments) stays refused unless autoReplace adds A/N/P. Fee > maxFeeDrops refused.
import { encode, decode, encodeForSigning, keypairs, addressOfPub, edPrivHex, txHash, MAINNET_ID } from './xahau.mjs';
export const LOOPBACK = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);
export function submitGuard(url, tx) {
  let u; try { u = new URL(url); } catch { return 'bad submit url'; }
  if (!LOOPBACK.has(u.hostname)) return 'refused: submit endpoint is not loopback (' + u.hostname + ') — mainnet submission is disabled in this build';
  if (!tx || tx.NetworkID === undefined) return 'refused: NetworkID missing';
  if (Number(tx.NetworkID) === MAINNET_ID) return 'refused: NetworkID 21337 (Xahau mainnet) — mainnet submission is disabled in this build';
  return null;
}
export const MAINNET_URLS = new Set(['https://xahau.network', 'https://xahau.org']);
const pname = q => Buffer.from(q.HookParameter.HookParameterName, 'hex').toString('latin1');
export const ACTIVATE_DROPS = '2000000';   // captain t2021u: exactly 2 XAH (1 base reserve + 1 fee margin)
// t2758 (captain 14:48/14:54 via Lexx, option c): non-roster top-up toward ops.topUpToDrops; a Payment above 2 XAH is only valid for the exact
// amount the ops loop registered for that destination (activateAmt), and never above this HARD cap (settings cannot raise it).
export const TOPUP_MAX_DROPS = 20_000_000;
export function topUpDropsOk(d) { const s = String(d); return /^[1-9][0-9]{0,9}$/.test(s) && BigInt(s) >= BigInt(ACTIVATE_DROPS) && BigInt(s) <= BigInt(TOPUP_MAX_DROPS); }
export function mainnetKind(tx, pol) {
  if (!pol || !MAINNET_URLS.has(pol.url) || !pol.pool) return null;
  // t2017u (only with pol.autoReplace): P = activation Payment of EXACTLY 2 XAH to a destination the ops loop registered (new roster node wallet)
  if (tx.TransactionType === 'Payment') {
    const keys = Object.keys(tx).filter(k => !['TransactionType', 'Account', 'Destination', 'Amount', 'Fee', 'Sequence', 'LastLedgerSequence', 'SigningPubKey', 'TxnSignature', 'NetworkID', 'Flags'].includes(k));
    const amtOk = tx.Amount === ACTIVATE_DROPS || (typeof tx.Amount === 'string' && topUpDropsOk(tx.Amount) && pol.activateAmt instanceof Map && pol.activateAmt.get(tx.Destination) === tx.Amount);
    if (!pol.autoReplace || keys.length || !amtOk || Number(tx.NetworkID) !== MAINNET_ID || tx.Destination === pol.pool || tx.Destination === tx.Account) return null;
    if (tx.Flags !== undefined && Number(tx.Flags) !== 0) return null;
    if (!(pol.activateTo instanceof Set) || !pol.activateTo.has(tx.Destination)) return null;
    if (!(BigInt(tx.Fee || 0) > 0n && BigInt(tx.Fee) <= BigInt(pol.maxPayFeeDrops || 20000))) return null;
    return 'P';
  }
  // t2653 (captain 22:19 Kyiv via Lexx): roster hook v8 node ops, only with pol.rosterAuto (roster-auto.mjs). Exact parameter sets, no memo, no amount:
  //   D = DEATH OP N + NSL 0x40..0x44 + NEP (roster) / NSL 0x50..0x51 (standby), no signature; T = TIDY OP N + NSL 0x60..0x64;
  //   L = BIND OP N + NSL 0x20 + NKY + NLD + NEP + SG (own key, own lease); O = TAKEOVER OP N + NSL 0..4 + NKY + NEP + ONE S0 with key index 0x20/0x21.
  if (pol.rosterAuto && tx.TransactionType === 'Invoke' && tx.Destination === pol.pool && Number(tx.NetworkID) === MAINNET_ID && tx.Amount === undefined && tx.Memos === undefined &&
      BigInt(tx.Fee || 0) > 0n && BigInt(tx.Fee) <= BigInt(pol.maxFeeDrops || 250000)) {
    const ps = (tx.HookParameters || []).map(q => [pname(q), q.HookParameter.HookParameterValue || '']), names = ps.map(x => x[0]), get = n => (ps.find(x => x[0] === n) || [])[1], only = l => names.length === l.length && l.every(n => names.includes(n));
    if (get('OP') === '4E') { const nsl = String(get('NSL') || '').toUpperCase();
      if (/^4[0-4]$/.test(nsl) && only(['OP', 'NSL', 'NEP']) && /^[0-9A-F]{8}$/i.test(get('NEP'))) return 'D';
      if (/^5[01]$/.test(nsl) && only(['OP', 'NSL'])) return 'D';
      if (/^6[0-4]$/.test(nsl) && only(['OP', 'NSL'])) return 'T';
      if (nsl === '20' && only(['OP', 'NSL', 'NKY', 'NLD', 'NEP', 'SG']) && /^ED[0-9A-F]{64}$/i.test(get('NKY')) && /^[0-9A-F]{64}$/i.test(get('NLD')) && /^[0-9A-F]{8}$/i.test(get('NEP')) && /^[0-9A-F]{128}$/i.test(get('SG'))) return 'L';
      if (/^0[0-4]$/.test(nsl) && only(['OP', 'NSL', 'NKY', 'NEP', 'S0']) && /^ED[0-9A-F]{64}$/i.test(get('NKY')) && /^[0-9A-F]{8}$/i.test(get('NEP')) && /^2[01][0-9A-F]{128}$/i.test(get('S0'))) return 'O'; }
  }
  if (pol.autoReplace && tx.TransactionType === 'Invoke' && tx.Destination === pol.pool && Number(tx.NetworkID) === MAINNET_ID && tx.Amount === undefined &&
      BigInt(tx.Fee || 0) > 0n && BigInt(tx.Fee) <= BigInt(pol.maxFeeDrops || 250000)) {
    const ps = (tx.HookParameters || []).map(q => [pname(q), q.HookParameter.HookParameterValue || '']), names = ps.map(x => x[0]), get = n => (ps.find(x => x[0] === n) || [])[1];
    const sigsOk = names.filter(n => /^S[0-4]$/.test(n)).length >= (pol.degradedOk ? 1 : 3) && new Set(names).size === names.length;   // t2147: lease v4 / roster v6 degraded mode = 1 signature (the hooks enforce the real threshold)
    // A = acquire (one Memo = the encrypted host requirement); EVR is paid by the lease hook (PPC/DCP/MXN/CPC caps), the node pays the XAH fee only
    if (get('LOP') === '41' && Array.isArray(tx.Memos) && tx.Memos.length === 1 && /^[0-9A-F]{40}$/i.test(get('HST') || '') && /^[0-9A-F]{64}$/i.test(get('LTK') || '') &&
        /^[0-9A-F]{8}$/i.test(get('LXP') || '') && sigsOk && names.every(n => ['LOP', 'HST', 'LTK', 'LXP'].includes(n) || /^S[0-4]$/.test(n))) return 'A';
    // t2067u: NSL/FSL 0x10..0x11 = roster v5 hot-standby slots (standby set / standby own top-up)
    // N = roster rotation that puts a NEW key in a slot (no removals): OP 'N', NSL, NKY, NEP + >= 3 signatures (hook re-checks M and RLT)
    if (tx.Memos === undefined && get('OP') === '4E' && (get('NPD') === undefined || (pol.degradedOk && get('NPD') === '01')) && /^(0[0-4]|1[01])$/.test(get('NSL') || '') && /^ED[0-9A-F]{64}$/i.test(get('NKY') || '') && /^[0-9A-F]{8}$/i.test(get('NEP') || '') &&
        sigsOk && names.every(n => ['OP', 'NSL', 'NKY', 'NEP', 'NPD'].includes(n) || /^S[0-4]$/.test(n))) return 'N';
  }
  if (tx.TransactionType !== 'Invoke' || tx.Destination !== pol.pool || Number(tx.NetworkID) !== MAINNET_ID || tx.Amount !== undefined || tx.Memos !== undefined) return null;
  if (!(BigInt(tx.Fee || 0) > 0n && BigInt(tx.Fee) <= BigInt(pol.maxFeeDrops || 250000))) return null;
  const ps = (tx.HookParameters || []).map(q => [pname(q), q.HookParameter.HookParameterValue || '']), names = ps.map(x => x[0]), get = n => (ps.find(x => x[0] === n) || [])[1];
  if (names.length === 1 && names[0] === 'FSL' && /^(0[0-4]|1[01])$/.test(get('FSL'))) return 'F';
  // t2560 mini-B: lease v5q restore cancel (LOP 'Q', QOP 'C' + >= 3 roster signatures S0..S4 = keyIndex 00..04 + 64-byte sig). No memo, no amount.
  if (pol.qCancel !== false && get('LOP') === '51' && get('QOP') === '43' && names.every(n => ['LOP', 'QOP'].includes(n) || /^S[0-4]$/.test(n)) && new Set(names).size === names.length &&
      names.filter(n => /^S[0-4]$/.test(n)).length >= 3 && names.filter(n => /^S[0-4]$/.test(n)).every(n => /^0[0-4][0-9A-F]{128}$/i.test(get(n)))) return 'Q';
  // t2179u: bank hook OP V — claim + 50/50 RVN sweep; a single parameter, no node signatures (the hook itself emits RCLAIM/SWAP)
  if (names.length === 1 && names[0] === 'OP' && get('OP') === '56') return 'V';
  // t2430: bank hook OP U — leftover RVN sweep only (no RCLAIM); same single-parameter shape as V
  if (names.length === 1 && names[0] === 'OP' && get('OP') === '55') return 'U';
  // t2192u: roster/bank OP P — backup CID (SHA 32, CID 36, NEP 4 + majority S0..S4). Kind 'K' (Payment kind 'P' is activation).
  const sigsK = names.filter(n => /^S[0-4]$/.test(n)).length >= (pol.degradedOk ? 1 : 3) && new Set(names).size === names.length;
  if (get('OP') === '50' && /^[0-9A-F]{64}$/i.test(get('SHA') || '') && /^[0-9A-F]{72}$/i.test(get('CID') || '') && /^[0-9A-F]{8}$/i.test(get('NEP') || '') &&
      sigsK && names.every(n => ['OP', 'SHA', 'CID', 'NEP'].includes(n) || /^S[0-4]$/.test(n))) return 'K';
  if (get('LOP') === '45' && /^[0-9A-F]{64}$/i.test(get('LID') || '') && /^[0-9A-F]{2}$/i.test(get('MOM') || '') && parseInt(get('MOM'), 16) >= 1 && parseInt(get('MOM'), 16) <= (pol.maxMom || 1) && /^[0-9A-F]{8}$/i.test(get('LXP') || '')   /* t2147: long renew, MOM <= maxMom */ &&
      names.every(n => ['LOP', 'LID', 'MOM', 'LXP'].includes(n) || /^S[0-4]$/.test(n)) && new Set(names).size === names.length) return 'E';
  return null;
}
export class Relayer {
  // key: node key {priv KeyObject, pubHex}; rpc: async (method, params) read-only (account_info / fee / ledger_current); submitUrl: loopback mock only
  constructor({ key, rpc, submitUrl = null, mainnet = null, ledgerWindow = 20, feeFallback = 2000, log = () => {} }) {
    Object.assign(this, { key, rpc, submitUrl, mainnet, ledgerWindow, feeFallback, log });
    this.address = addressOfPub(key.pubHex);
  }
  // read-only: Sequence, Fee (Xahau fee RPC with tx_blob includes the hook execution fee), LastLedgerSequence
  async autofill(tx0) {
    const tx = { ...tx0, Account: this.address, SigningPubKey: this.key.pubHex };
    const ai = await this.rpc('account_info', { account: this.address, ledger_index: 'current' });
    tx.Sequence = ai.account_data.Sequence;
    const cur = await this.rpc('ledger_current', {});
    tx.LastLedgerSequence = cur.ledger_current_index + this.ledgerWindow;
    tx.Fee = '0';
    let fee = this.feeFallback;
    try { const f = await this.rpc('fee', { tx_blob: encode(tx) }); const bf = Number(f.drops.base_fee) || 0, of = Number(f.drops.open_ledger_fee || 0); fee = Math.max(bf, of) || fee; if (bf && of > bf && Math.ceil(of * 1.2) > (this.mainnet?.maxFeeDrops || 250000)) { this.log('open ledger fee spike', of, '-> base fee', bf, '(queued)'); fee = bf; } } catch (e) { this.log('fee rpc failed, fallback', fee, e.message); }
    tx.Fee = String(Math.ceil(fee * 1.2));
    return tx;
  }
  // t2021u: activation Payment, EXACTLY 2 XAH from this node's own wallet; only when mainnet autoReplace is on; fee = open ledger fee (cap 20000)
  // t2758: optional drops (string/number) for the non-roster top-up: 2..20 XAH (TOPUP_MAX_DROPS hard cap); default = the 2 XAH activation
  async activate(dest, drops) {
    if (!this.mainnet || !this.mainnet.autoReplace) return { submitted: false, refused: 'activation off' };
    const amt = drops === undefined || drops === null ? ACTIVATE_DROPS : String(drops);
    if (amt !== ACTIVATE_DROPS && !topUpDropsOk(amt)) return { submitted: false, refused: 'top-up amount out of range (2..' + TOPUP_MAX_DROPS / 1e6 + ' XAH): ' + amt };
    (this.mainnet.activateTo ||= new Set()).add(dest); if (amt !== ACTIVATE_DROPS) (this.mainnet.activateAmt ||= new Map()).set(dest, amt);
    try { const s = await this.prepare({ TransactionType: 'Payment', Destination: dest, Amount: amt, NetworkID: MAINNET_ID }); return await this.submit(s); }
    finally { this.mainnet.activateTo.delete(dest); if (this.mainnet.activateAmt) this.mainnet.activateAmt.delete(dest); }
  }
  sign(tx) {
    if (tx.Account !== this.address || tx.SigningPubKey !== this.key.pubHex) throw new Error('tx not for this relayer');
    const sig = keypairs.sign(encodeForSigning(tx), edPrivHex(this.key.priv));
    const signed = { ...tx, TxnSignature: sig }, blob = encode(signed);
    return { tx: signed, blob, hash: txHash(blob) };
  }
  async prepare(invoke) { return this.sign(await this.autofill(invoke)); }
  async submit(signed) {
    const tx = decode(signed.blob), mk = this.mainnet ? mainnetKind(tx, this.mainnet) : null;
    const why = mk ? null : this.submitUrl ? submitGuard(this.submitUrl, tx) : (this.mainnet ? 'refused: not an allowed mainnet kind (E / F / V / U / K / Q-cancel' + (this.mainnet.autoReplace ? ' / A / N / P 2 XAH' : '') + (this.mainnet.rosterAuto ? ' / D / T / L / O' : '') + ', fee <= cap)' : 'refused: no submit endpoint configured');
    if (why) { this.log(why); return { submitted: false, refused: why, hash: signed.hash }; }
    const url = mk ? this.mainnet.url : this.submitUrl;
    if (mk) this.log('mainnet submit', mk, signed.hash, 'fee', tx.Fee);
    const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'submit', params: [{ tx_blob: signed.blob }] }) });
    const j = (await r.json()).result || {};
    return { submitted: true, kind: mk || 'test', engine_result: j.engine_result, ok: /^(tes|terQUEUED)/.test(j.engine_result || ''), hash: signed.hash };
  }
}
// independent check of a signed blob (used by tests and by the mock ledger): signature over the signing data, account = key
export function verifySignedBlob(blob) {
  let tx; try { tx = decode(blob); } catch { return false; }
  const { TxnSignature, ...unsigned } = tx;
  try { return !!TxnSignature && addressOfPub(tx.SigningPubKey) === tx.Account && keypairs.verify(encodeForSigning(unsigned), TxnSignature, tx.SigningPubKey); } catch { return false; }
}
