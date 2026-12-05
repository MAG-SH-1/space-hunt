// Roster-change notice, node side (phase 3, t1946u). Two paths, both NOTICE ONLY:
//   1. on chain: the roster hook itself emits a 1-drop memo Payment rshunt -> rGCGLNV (main wallet) — nothing to do here;
//   2. Evergram: every node watches rshunt (read-only account_tx) for that signal; the cluster LEADER posts a node-signed notice to
//      the Evergram sidecar's ingest endpoint (evergram-bot/src/cluster-notice.mjs), which checks the signature against the roster,
//      formats the text itself and writes the standard spool event (id 'roster-e<epoch>', deduped, so a leader change or a retry
//      never produces a second message). Followers watch too but stay silent.
// Config (cluster.json "notice"): { enabled: true, url: "https://<sidecar>/cluster-notice", to: "rGCGLNV…" } — enabled:false turns it off.
import { sign as edSign } from 'node:crypto';
import { decodeRosterSignal, MAIN_WALLET } from './roster-signal.mjs';
export const noticeMsg = body => Buffer.from('SHEVR-NOTICE1|' + JSON.stringify(body));
export function rosterNoticeBody(ev, now = Date.now()) {
  const what = ev.cold ? 'cold 2-of-3 overwrite' : `node slot ${ev.slot} replaced`, whatRu = ev.cold ? 'холодная перезапись 2 из 3' : `заменён узел в слоте ${ev.slot}`;
  return { v: 1, id: `roster-e${ev.epoch}`, type: 'roster_change', params: { what, whatRu, epoch: ev.epoch, n: ev.n, m: ev.m, slot: ev.slot, cold: ev.cold, tx: ev.tx ? ev.tx.slice(0, 16) : undefined }, createdAt: now };
}
export function signNotice(key, keyIndex, body) { return { body, keyIndex, sig: edSign(null, noticeMsg(body), key.priv).toString('hex') }; }
export class NoticeSender {
  // isLeader: () => bool (cluster leader right now). post: optional transport for tests (default fetch POST JSON)
  constructor({ key, keyIndex, url, enabled = true, isLeader, retries = 5, post, log = () => {} }) {
    Object.assign(this, { key, keyIndex, url, enabled, isLeader, retries, log }); this.done = new Set(); this.stats = { posted: 0, silent: 0, failed: 0 };
    this.post = post || (async (u, payload) => { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(8000) }); return { status: r.status, body: await r.json().catch(() => ({})) }; });
  }
  async send(body) {
    if (!this.enabled || !this.url) return { skipped: 'disabled' };
    if (!this.isLeader()) { this.stats.silent++; return { skipped: 'follower' }; }
    if (this.done.has(body.id)) return { skipped: 'already delivered' };
    const payload = signNotice(this.key, this.keyIndex, body);
    for (let i = 0; i < this.retries; i++) {
      try { const r = await this.post(this.url, payload); if (r.status === 200 || r.status === 409) { this.done.add(body.id); this.stats.posted++; return { delivered: true, ...r.body }; } if (r.status >= 400 && r.status < 500) { this.stats.failed++; return { rejected: r.status, ...r.body }; } }
      catch (e) { this.log('notice post failed', e.message); }
      await new Promise(r => setTimeout(r, 200 * 2 ** i));
    }
    this.stats.failed++; return { delivered: false };
  }
}
export class RosterWatcher {
  // rpc: read-only; polls account_tx of the pool for the roster hook's signal to the main wallet; calls onSignal once per epoch
  constructor({ rpc, pool = 'rshuntDAo3451etRiKw18juAknirjTtsnL', to = MAIN_WALLET, onSignal, pollMs = 10000, log = () => {} }) {
    Object.assign(this, { rpc, pool, to, onSignal, pollMs, log }); this.seen = new Set(); this.minLedger = -1;
  }
  async poll() {
    const r = await this.rpc('account_tx', { account: this.pool, ledger_index_min: this.minLedger, ledger_index_max: -1, forward: true, limit: 200 });
    const out = [];
    for (const t of r.transactions || []) {
      const tx = { ...(t.tx || t.tx_json), hash: (t.tx || t.tx_json).hash ?? t.hash };
      if (!t.validated || !t.meta || t.meta.TransactionResult !== 'tesSUCCESS') continue;
      const ev = decodeRosterSignal(tx, { pool: this.pool, to: this.to }); if (!ev || this.seen.has(ev.epoch)) continue;
      this.seen.add(ev.epoch); out.push(ev);
      const li = tx.ledger_index ?? t.ledger_index; if (li) this.minLedger = Math.max(this.minLedger, li);
      try { await this.onSignal(ev); } catch (e) { this.log('onSignal', e.message); }
    }
    return out;
  }
  start() { this.timer = setInterval(() => this.poll().catch(e => this.log('roster watch', e.message)), this.pollMs); return this; }
  stop() { clearInterval(this.timer); }
}
