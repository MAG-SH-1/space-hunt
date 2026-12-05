// t2247 (captain t2247u): link stability between live mesh nodes. Second-scale drops are NOT a reason to replace.
// Observes only the existing mesh peer links (own net.connected() + the 'links' list in live peers' /health on their known mesh port).
// A pair (a,b) is MISSING in a sample when both nodes were observed and a lacks b or b lacks a. A GAP is a run of consecutive
// missing samples; it COUNTS only if its missing samples span >= minGapMs (60 s) - so a 5 s drop never counts.
// UNSTABLE pair: within windowMs (15 min) >= minGaps (3) counted gaps, or counted missing time >= cumMs (5 min).
// WORSE endpoint of an unstable pair: more distinct peers with counted gaps, then more counted gap events; equal -> neither.
// At most ONE marked host at a time (never both of a pair); a tie between candidates -> none (no guessing).
// Marking does NOT make a node dead: callers use it only for replacement when a lease slot is actually free.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
export const LINK_DEFAULTS = { sampleMs: 20_000, minGapMs: 60_000, windowMs: 15 * 60_000, minGaps: 3, cumMs: 5 * 60_000, minNodes: 3 };
export const LINK_VER = 'lw1';
const pk = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
export class LinkWatch {
  constructor(o = {}) {
    Object.assign(this, LINK_DEFAULTS, o.opts || {});
    this.file = o.file || null; this.log = o.log || (() => {}); this.open = new Map(); this.closed = []; this.startedAt = o.now ?? Date.now(); this.samples = 0;
    this.load(this.startedAt);
  }
  // views: Map(id -> Set|Array of linked ids) for nodes observed in this sample
  observe(now, views) {
    const ids = [...views.keys()].map(Number).sort((a, b) => a - b), vs = new Map([...views].map(([k, v]) => [Number(k), new Set([...v].map(Number))]));
    this.samples++;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j], k = pk(a, b), missing = !vs.get(a).has(b) || !vs.get(b).has(a), o = this.open.get(k);
      if (missing) { if (o) o.last = now; else this.open.set(k, { a, b, first: now, last: now }); }
      else if (o) { this.open.delete(k); if (o.last - o.first >= this.minGapMs) this.closed.push(o); }
    }
    this.prune(now);
  }
  prune(now) { const lo = now - this.windowMs; this.closed = this.closed.filter(g => g.last >= lo); }
  counted(now) {
    const lo = now - this.windowMs;
    return [...this.closed, ...this.open.values()].filter(g => g.last - g.first >= this.minGapMs && g.last >= lo)
      .map(g => ({ ...g, inWin: g.last - Math.max(g.first, lo) }));
  }
  verdict(now = Date.now()) {
    const gs = this.counted(now), pairs = new Map(), score = new Map();
    const sc = id => { if (!score.has(id)) score.set(id, { peers: new Set(), events: 0 }); return score.get(id); };
    for (const g of gs) { const k = pk(g.a, g.b), p = pairs.get(k) || { a: Math.min(g.a, g.b), b: Math.max(g.a, g.b), n: 0, cumMs: 0 }; p.n++; p.cumMs += g.inWin; pairs.set(k, p);
      sc(g.a).peers.add(g.b); sc(g.b).peers.add(g.a); sc(g.a).events++; sc(g.b).events++; }
    const S = id => { const s = score.get(id); return s ? { peers: s.peers.size, events: s.events } : { peers: 0, events: 0 }; };
    const cmp = (x, y) => (x.peers - y.peers) || (x.events - y.events);
    const unstable = [...pairs.values()].filter(p => p.n >= this.minGaps || p.cumMs >= this.cumMs);
    const cands = [];
    for (const p of unstable) { const c = cmp(S(p.a), S(p.b)); p.worse = c > 0 ? p.a : c < 0 ? p.b : null; if (p.worse !== null) cands.push(p.worse); }
    let marked = null, why = unstable.length ? 'unstable pair(s), worse endpoint undecided (equal)' : 'no unstable pair';
    const uniq = [...new Set(cands)].sort((x, y) => cmp(S(y), S(x)));
    if (uniq.length === 1 || (uniq.length > 1 && cmp(S(uniq[0]), S(uniq[1])) > 0)) { marked = uniq[0]; why = 'worse endpoint of an unstable pair'; }
    else if (uniq.length > 1) why = 'several candidates with equal score: none marked';
    return { marked, why, unstable: unstable.map(p => ({ a: p.a, b: p.b, n: p.n, cumMs: p.cumMs, worse: p.worse })), scores: Object.fromEntries([...score.keys()].map(id => [id, S(id)])), since: this.startedAt };
  }
  // persistence: CLOSED counted gaps of the last window only (open gaps are dropped: a restart must not invent a long gap)
  save() { if (!this.file) return; try { writeFileSync(this.file + '.tmp', JSON.stringify({ ver: LINK_VER, at: Date.now(), closed: this.closed })); renameSync(this.file + '.tmp', this.file); } catch (e) { this.log('link-watch file not written', e.message); } }
  load(now) { if (!this.file) return; let j = null; try { j = JSON.parse(readFileSync(this.file, 'utf8')); } catch { return; }
    if (!j || j.ver !== LINK_VER || !Array.isArray(j.closed)) return;
    this.closed = j.closed.filter(g => g && Number.isFinite(g.first) && Number.isFinite(g.last) && g.last <= now && g.last - g.first >= this.minGapMs && g.last >= now - this.windowMs); }
}
