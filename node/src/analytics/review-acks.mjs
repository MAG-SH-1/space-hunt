// t1568u: staff acknowledgement flags for unmatched bank payments
// (analytics → Economy → "Payments to review").
// Separate from the receipt-review journal and all financial files:
// never refunds, never credits, never edits ledger/accounting/journals.
import { openSync, writeFileSync, fsyncSync, closeSync, renameSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const HASH = /^[A-F0-9]{64}$/;

function readAcks(file) {
  if (!file) return { v: 1, items: {} };
  let raw;
  try { raw = readFileSync(file, 'utf8'); }
  catch (e) { if (e && e.code === 'ENOENT') return { v: 1, items: {} }; throw e; }
  const s = JSON.parse(raw);
  if (!s || s.v !== 1 || !s.items || typeof s.items !== 'object' || Array.isArray(s.items)) throw Error('review-acks corrupt');
  for (const [h, x] of Object.entries(s.items)) {
    if (!HASH.test(h) || !x || x.hash !== h) throw Error('review-acks corrupt');
  }
  if (s.tomb != null && (typeof s.tomb !== 'object' || Array.isArray(s.tomb))) throw Error('review-acks corrupt');
  return s;
}

function writeAcks(file, value) {
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + '.tmp';
  let fd;
  try {
    fd = openSync(temp, 'w', 0o600);
    writeFileSync(fd, JSON.stringify(value));
    fsyncSync(fd);
  } finally { if (fd != null) closeSync(fd); }
  renameSync(temp, file);
  const d = openSync(dirname(file), 'r');
  try { fsyncSync(d); } finally { closeSync(d); }
}

// t2851 zx: the file keeps `tomb` (hash -> time of the last "un-tick") next to `items`, so that a tick / un-tick replicates over the mesh with
// last-writer-wins by time (ack-sync.mjs). Old files without `tomb` load as before. Display flags only; no consensus, no settings.
export function createReviewAcks({ file = null, now = Date.now } = {}) {
  let s, loadErr = null; const subs = [];
  try { s = readAcks(file); }
  catch (e) { loadErr = e; s = { v: 1, items: {} }; }
  if (!s.tomb || typeof s.tomb !== 'object' || Array.isArray(s.tomb)) s = { ...s, tomb: {} };
  const up = h => String(h || '').toUpperCase();
  const tomb = () => s.tomb || {};
  function has(hash) { if (loadErr) return false; const h = up(hash); return HASH.test(h) && !!s.items[h]; }
  function emit(entry) { for (const f of subs) { try { f(entry); } catch (_) {} } }
  function set(hash, reviewed, by = null) {
    if (loadErr) throw loadErr;
    const h = up(hash);
    if (!HASH.test(h)) throw Object.assign(new Error('bad-hash'), { code: 'bad-hash' });
    const want = !!reviewed;
    if (want === has(h)) return { hash: h, reviewed: want };
    const t = now(), c = { v: 1, items: { ...s.items }, tomb: { ...tomb() } };
    if (want) { c.items[h] = { hash: h, at: t, by: by ? String(by).slice(0, 64) : null }; delete c.tomb[h]; }
    else { delete c.items[h]; c.tomb[h] = t; }
    writeAcks(file, c);
    s = c;
    emit(want ? { hash: h, at: t, by: c.items[h].by, on: true } : { hash: h, at: t, on: false });
    return { hash: h, reviewed: want };
  }
  // newest-wins merge of replicated entries [{hash, at, by?, on}] (ack-sync). Returns how many entries changed this node. Never re-emits.
  function merge(entries, { maxAhead = 5 * 60_000 } = {}) {
    if (loadErr || !Array.isArray(entries)) return 0;
    const t0 = now(), c = { v: 1, items: { ...s.items }, tomb: { ...tomb() } }; let n = 0;
    for (const e of entries.slice(0, 1000)) {
      if (!e || typeof e !== 'object') continue;
      const h = up(e.hash), at = Number(e.at);
      if (!HASH.test(h) || !Number.isFinite(at) || at <= 0 || at > t0 + maxAhead) continue;
      const cur = c.items[h] ? c.items[h].at : (c.tomb[h] || 0);
      if (at <= cur) continue;
      if (e.on === true) { c.items[h] = { hash: h, at, by: e.by ? String(e.by).slice(0, 64) : null }; delete c.tomb[h]; }
      else if (e.on === false) { delete c.items[h]; c.tomb[h] = at; }
      else continue;
      n++;
    }
    if (n) { const ks = Object.keys(c.tomb); if (ks.length > 2000) for (const k of ks.sort((a, b) => c.tomb[a] - c.tomb[b]).slice(0, ks.length - 2000)) delete c.tomb[k]; writeAcks(file, c); s = c; }
    return n;
  }
  const exportAll = () => [...Object.values(s.items).map(x => ({ hash: x.hash, at: x.at, by: x.by || null, on: true })), ...Object.entries(tomb()).map(([hash, at]) => ({ hash, at, on: false }))];
  return { file, has, set, merge, exportAll, subscribe: f => { if (typeof f === 'function') subs.push(f); }, ok: () => !loadErr, error: () => loadErr };
}

// Read-only view of the receipt-review journal plus ack flags.
// Does not write the journal. Held counts exclude acknowledged rows.
export function applyReviewAcks(data, acks) {
  if (!data || data.error) return data;
  const has = h => { try { return !!(acks && acks.has(h)); } catch { return false; } };
  const items = (data.items || []).map(x => ({ ...x, reviewed: has(x.hash) }));
  // If the view already computed held from the full journal, recompute only when we
  // also received a full `heldItems` list; otherwise subtract acked held rows in `items`
  // and, when a raw `allHeld` snapshot is provided, use that.
  if (data._heldAll) {
    const open = data._heldAll.filter(x => !has(x.hash));
    const { _heldAll, ...rest } = data;
    return { ...rest, items, held: open.length, heldDrops: String(open.reduce((n, x) => n + BigInt(x.drops || 0), 0n)) };
  }
  return { ...data, items };
}
