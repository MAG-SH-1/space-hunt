// t1274u: incoming bank payments that could NOT be matched to a player's ticket request.
// They are never silently absorbed and never auto-refunded: they are held here for crew review
// (admin analytics → Economy → "Payments to review") and announced through the alerts queue.
// The same journal is the idempotency record for crew decisions (refunded / credited / dismissed) by tx hash,
// so a replayed ledger row is never credited twice.
import { durableJson, readJournal } from './durable-json.mjs';
const HASH = /^[A-F0-9]{64}$/;
const STATUSES = ['held', 'info', 'refunded', 'credited', 'dismissed'];
export function createReceiptReview({ file = null, now = Date.now, max = 500 } = {}) {
  let s = readJournal(file) || { v: 1, items: {} };
  if (s.v !== 1 || !s.items || typeof s.items !== 'object' || Array.isArray(s.items)) throw Error('Receipt review journal corrupt');
  for (const [h, x] of Object.entries(s.items)) if (!HASH.test(h) || x.hash !== h || !STATUSES.includes(x.status)) throw Error('Receipt review journal corrupt');
  function commit(fn) { const c = structuredClone(s), out = fn(c); durableJson(file, c); s = c; return out; }
  const up = h => String(h || '').toUpperCase();
  function hold({ hash, from, drops, tag = null, ledger = null, reason, note = null, status = 'held', invoice = null }) {
    const h = up(hash); if (!HASH.test(h)) throw Error('review hash');
    if (s.items[h]) return structuredClone(s.items[h]);
    return commit(c => {
      c.items[h] = { hash: h, from: from || null, drops: drops == null ? null : String(drops), tag: tag == null ? null : Number(tag), ledger: ledger == null ? null : Number(ledger), reason: String(reason || 'unmatched').slice(0, 60), note: note ? String(note).slice(0, 240) : null, invoice, status, at: now(), updated: now() };
      // bounded: drop the oldest resolved (never a held one)
      const done = Object.values(c.items).filter(x => x.status !== 'held').sort((a, b) => a.at - b.at);
      while (Object.keys(c.items).length > max && done.length) delete c.items[done.shift().hash];
      return structuredClone(c.items[h]);
    });
  }
  function attempt(hash, a) { const h = up(hash); return commit(c => { const x = c.items[h]; if (!x) throw Error('unknown review item'); x.refund = x.refund || { attempts: [] }; x.refund.attempts.push({ ...a, at: now() }); x.updated = now(); return structuredClone(x); }); }
  function refunded(hash, proof) { const h = up(hash); return commit(c => { const x = c.items[h]; if (!x) throw Error('unknown review item'); x.status = 'refunded'; x.refund = { ...(x.refund || { attempts: [] }), ...proof, at: now() }; x.updated = now(); return structuredClone(x); }); }
  function resolve(hash, status, note = null) { const h = up(hash); if (!['credited', 'dismissed', 'held'].includes(status)) throw Error('status'); return commit(c => { const x = c.items[h]; if (!x) throw Error('unknown review item'); x.status = status; if (note) x.note = String(note).slice(0, 240); x.updated = now(); return structuredClone(x); }); }
  return {
    file, hold, attempt, refunded, resolve,
    get: h => s.items[up(h)] ? structuredClone(s.items[up(h)]) : null,
    // a hash the crew already settled (refunded/credited/dismissed) must never become a ticket again
    settled: h => { const x = s.items[up(h)]; return !!x && ['refunded', 'credited', 'dismissed'].includes(x.status); },
    list: ({ limit = 50 } = {}) => Object.values(s.items).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit).map(x => structuredClone(x)),
    summary: () => { const all = Object.values(s.items); return { held: all.filter(x => x.status === 'held').length, heldDrops: String(all.filter(x => x.status === 'held').reduce((n, x) => n + BigInt(x.drops || 0), 0n)), total: all.length }; },
  };
}
