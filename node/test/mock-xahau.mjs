// Loopback mock of the Xahau JSON-RPC subset the cluster uses (tests only). NetworkID 21338-style test network; ledgers close
// every closeMs. The bank hook is modelled semantically for K (close sales) and R (result): >= M node signatures over
// sha512h("SHEVR1"|pool|OP|SID|body) from the roster in hook state, PAY rows <= session bank. (The real v0.6 wasm is run on
// the same signed blobs in relayer.test.mjs.)
import http from 'node:http';
import { createHash } from 'node:crypto';
import { decode, accountIdOf, hexOf, strOf, txHash } from '../src/xahau.mjs';
import { verifySignedBlob } from '../src/relayer.mjs';
import { opDigest, verifySig } from '../src/result.mjs';
import { BANK_NS, keyGamePool, keyLastSid, keySession, keySeat, keyRoster, keyRosterM, parseSession, SESSION_MEMO, sessionMemoData } from '../src/tickets.mjs';
export class MockXahau {
  constructor({ poolAddress, networkId = 21338, closeMs = 400, hashSalt = null }) {
    Object.assign(this, { poolAddress, networkId, closeMs, hashSalt });   // hashSalt: every ledger gets the same hash (test: a seed with real payouts)
    this.ledger = 1000; this.hashes = new Map(); this.state = new Map(); this.txs = []; this.accounts = new Map(); this.pending = []; this.calls = []; this.submits = [];
    this.close();
  }
  lh(i) { if (!this.hashes.has(i)) this.hashes.set(i, createHash('sha256').update('mock-ledger|' + (this.hashSalt ?? i)).digest('hex').toUpperCase()); return this.hashes.get(i); }
  close() {
    this.ledger++;
    for (const t of this.pending.splice(0)) { t.ledger_index = this.ledger; this.txs.push(t); }
    this.lh(this.ledger);
  }
  async listen(port = 0) {
    this.timer = setInterval(() => this.close(), this.closeMs);
    this.srv = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { let res; try { const j = JSON.parse(b); this.calls.push(j.method); res = this.handle(j.method, (j.params || [{}])[0]); } catch (e) { res = { status: 'error', error: 'internal', error_message: e.message }; } s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ result: res })); }); });
    await new Promise(r => this.srv.listen(port, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${this.srv.address().port}/`; return this;
  }
  stop() { clearInterval(this.timer); this.srv && this.srv.close(); }
  acct(a) { if (!this.accounts.has(a)) this.accounts.set(a, { Sequence: 5, Balance: 100_000_000n }); return this.accounts.get(a); }
  // ---- test setup helpers (what the live ledger would hold) ----
  setRoster(roster, m) { roster.forEach(r => this.state.set(keyRoster(r.keyIndex), hexOf(r.pub))); this.state.set(keyRosterM(), Buffer.from([m]).toString('hex').toUpperCase()); }
  openSession(sid, { cap = 16, deadline = 2_000_000_000, bonus = 0n } = {}) {
    const v = Buffer.alloc(28); v[0] = 1; v[1] = cap; v.writeUInt32BE(deadline, 4); v.writeBigUInt64BE(bonus, 8); v.writeBigUInt64BE(bonus, 20);
    this.state.set(keySession(sid), hexOf(v)); const l = Buffer.alloc(4); l.writeUInt32BE(sid); this.state.set(keyLastSid(), hexOf(l));
  }
  setG(drops) { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(drops)); this.state.set(keyGamePool(), hexOf(b)); }
  G() { const h = this.state.get(keyGamePool()); return h ? BigInt('0x' + h) : 0n; }
  session(sid) { const h = this.state.get(keySession(sid)); return h ? parseSession(h) : null; }
  buyTicket(sid, address, sessionPubHex, drops = 10_000_000n) {
    const s = Buffer.from(this.state.get(keySession(sid)), 'hex'); if (s[0] !== 1 || s[2] >= s[1]) throw new Error('sales closed/full');
    const idx = s[2]; s[2]++; s.writeBigUInt64BE(s.readBigUInt64BE(8) + drops, 8); this.state.set(keySession(sid), hexOf(s));
    const v = Buffer.alloc(28); accountIdOf(address).copy(v); v.writeBigUInt64BE(drops, 20); this.state.set(keySeat(sid, idx), hexOf(v));
    const tx = { TransactionType: 'Payment', Account: address, Destination: this.poolAddress, Amount: String(drops), DestinationTag: ((1 << 29) | sid) >>> 0,
      Memos: sessionPubHex ? [{ Memo: { MemoType: hexOf(SESSION_MEMO), MemoData: hexOf(sessionMemoData(sid, sessionPubHex)) } }] : [], hash: createHash('sha256').update('t' + address + sid).digest('hex').toUpperCase(), result: 'tesSUCCESS' };
    this.pending.push(tx); return idx;
  }
  dropSession(sid, seats) { this.state.delete(keySession(sid)); for (let i = 0; i < seats; i++) this.state.delete(keySeat(sid, i)); }
  // ---- JSON-RPC ----
  handle(method, p) {
    switch (method) {
      case 'ledger_current': return { ledger_current_index: this.ledger + 1 };
      case 'ledger': { const i = p.ledger_index === 'validated' || p.ledger_index == null ? this.ledger : Number(p.ledger_index); if (i > this.ledger) return { status: 'error', error: 'lgrNotFound' }; return { ledger_index: i, ledger_hash: this.lh(i), validated: true, ledger: { ledger_index: String(i), ledger_hash: this.lh(i), closed: true, close_time_iso: new Date(Date.UTC(2026, 11, 1, 6) + i * 4000).toISOString() } }; }   // t2300: + ledger object (close time) for session-map times
      case 'account_info': { const a = this.acct(p.account); return { account_data: { Account: p.account, Sequence: a.Sequence, Balance: String(a.Balance) } }; }
      case 'fee': return { drops: { base_fee: '120', open_ledger_fee: '12' } };
      case 'ledger_entry': {
        const hs = p.hook_state; if (!hs || hs.account !== this.poolAddress || String(hs.namespace_id).toUpperCase() !== BANK_NS) return { status: 'error', error: 'entryNotFound' };
        const d = this.state.get(String(hs.key).toUpperCase()); return d ? { node: { HookStateKey: hs.key, HookStateData: d } } : { status: 'error', error: 'entryNotFound' };
      }
      case 'account_tx': {
        const lo = p.ledger_index_min > 0 ? p.ledger_index_min : 0, list = this.txs.filter(t => (t.Destination === p.account || t.Account === p.account) && t.ledger_index >= lo);
        const start = p.marker ? Number(p.marker) : 0, page = list.slice(start, start + (p.limit || 200));
        return { transactions: page.map(t => ({ tx: t, meta: { TransactionResult: t.result }, validated: true })), ...(start + page.length < list.length ? { marker: String(start + page.length) } : {}) };
      }
      case 'submit': return this.submit(p.tx_blob);
      default: return { status: 'error', error: 'unknownCmd' };
    }
  }
  submit(blob) {
    const tx = decode(blob), hash = txHash(blob); this.submits.push({ hash, tx });
    if (!verifySignedBlob(blob)) return { engine_result: 'temBAD_SIGNATURE' };
    if (Number(tx.NetworkID) !== this.networkId) return { engine_result: 'telWRONG_NETWORK' };
    const a = this.acct(tx.Account); if (tx.Sequence !== a.Sequence) return { engine_result: tx.Sequence < a.Sequence ? 'tefPAST_SEQ' : 'terPRE_SEQ' };
    if (tx.LastLedgerSequence <= this.ledger) return { engine_result: 'tefMAX_LEDGER' };
    a.Sequence++; a.Balance -= BigInt(tx.Fee);
    const res = tx.TransactionType === 'Invoke' && tx.Destination === this.poolAddress ? this.bank(tx) : 'tesSUCCESS';
    this.pending.push({ ...tx, hash, result: res });
    return { engine_result: res === 'tesSUCCESS' ? 'tesSUCCESS' : 'tecHOOK_REJECTED', tx_json: { hash } };
  }
  bank(tx) {
    const P = Object.fromEntries((tx.HookParameters || []).map(x => [strOf(x.HookParameter.HookParameterName), Buffer.from(x.HookParameter.HookParameterValue, 'hex')]));
    const op = P.OP && P.OP.toString(), sid = P.SID ? P.SID.readUInt32BE(0) : -1, sh = this.state.get(keySession(sid));
    const pool = accountIdOf(this.poolAddress);
    if (op === 'F') {   // unsigned timeout refund
      if (!sh) return 'reject: no such session'; const s = Buffer.from(sh, 'hex'); if (this.ledger <= s.readUInt32BE(4)) return 'reject: deadline not reached';
      this.refunded = (this.refunded || []).concat(sid); this.setG(this.G() + s.readBigUInt64BE(20)); this.dropSession(sid, s[2]); return 'tesSUCCESS';
    }
    let body = Buffer.alloc(0);
    if (op === 'R') body = P.PAY || Buffer.alloc(0);
    if (op === 'O') { if (sh) return 'reject: exists'; body = Buffer.concat([P.CAP, P.DLN]); }
    if (op === 'B') { if (!sh) return 'reject: no such session'; body = Buffer.concat([P.AMT, Buffer.from(sh, 'hex').subarray(20, 28)]); }
    if (op !== 'O' && !sh) return 'reject: no such session';
    const s = sh ? Buffer.from(sh, 'hex') : null;
    const d = opDigest(pool, op, sid, body), M = parseInt(this.state.get(keyRosterM()), 16), seen = new Set();
    for (let i = 0; i < 5; i++) { const sg = P['S' + i]; if (!sg) continue; const pk = this.state.get(keyRoster(sg[0])); if (pk && !seen.has(sg[0]) && verifySig(Buffer.from(pk, 'hex'), d, sg.subarray(1))) seen.add(sg[0]); }
    if (seen.size < M) return 'reject: signatures';
    if (op === 'O') {
      const L = this.state.get(keyLastSid()), last = L ? parseInt(L, 16) : 0, dl = body.readUInt32BE(1);
      if (sid <= last) return 'reject: SID must increase'; if (dl <= this.ledger || dl - this.ledger > 20000) return 'reject: bad deadline';
      this.openSession(sid, { cap: body[0], deadline: dl }); this.opened = (this.opened || []).concat(sid); return 'tesSUCCESS';
    }
    if (op === 'B') {
      const amt = body.readBigUInt64BE(0); if (amt === 0n || amt > this.G()) return 'reject: not enough free game pool G';
      this.setG(this.G() - amt); s.writeBigUInt64BE(s.readBigUInt64BE(8) + amt, 8); s.writeBigUInt64BE(s.readBigUInt64BE(20) + amt, 20); this.state.set(keySession(sid), hexOf(s)); return 'tesSUCCESS';
    }
    if (op === 'K') { if (s[0] !== 1) return 'reject: not open'; s[0] = 2; this.state.set(keySession(sid), hexOf(s)); return 'tesSUCCESS'; }
    if (op === 'R') {
      const bank = s.readBigUInt64BE(8); let sum = 0n; const rows = [];
      for (let o = 0; o < body.length; o += 9) { rows.push([body[o], body.readBigUInt64BE(o + 1)]); sum += body.readBigUInt64BE(o + 1); }
      if (sum > bank) return 'reject: payouts exceed session treasure';
      this.paid = this.paid || {}; this.paid[sid] = rows.map(r => [r[0], String(r[1])]);
      this.setG(this.G() + bank - sum); this.dropSession(sid, s[2]); return 'tesSUCCESS';
    }
    return 'reject: op';
  }
}
