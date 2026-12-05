// t2300 (display only): leaders + session-map repair over the node mesh. A node that missed a hunt (down, lease ended, replacement)
// takes it from its peers. Nothing here touches the hunt, the journal, the ledger or the state hash.
//   '_ld'  summary  {sha, sids, maps:{S<n>: recSha}}          every everyMs (and bootMs after start), only while no hunt is running
//   '_ld?' ask      {want:'leaders'|'map', session?}           to ONE peer that reported the wanted sha
//   '_ld!' answer   {leaders:{rows,sids,bySid}} | {map:rec}     checked against the sha the quorum reported before use
// Rules (Q = quorum, default 3 distinct peers, never counting myself):
//   leaders: if >= Q peers report the SAME sha whose sids are a strict superset of mine -> back up my file, adopt that table.
//            if that table has sids I lack but I also have sids it lacks -> add only the missing sids from its per-sid deltas
//            (when every missing sid has a delta); else report 'conflict' in /health and change nothing.
//   maps:    a session I do not have, reported with the same record sha by >= Q peers -> fetch, check the sha, store.
// Settings: cluster.leadersSync === false -> off; === 'restore' -> restore the newest leaders.json backup at boot and stay off;
//           object {quorum, everyMs, from} -> tuning; from = <peer id>: also take that ONE peer's table when it is a strict superset
//           of mine (manual 'copy from a healthy peer', no quorum; the answer is still checked against the sha that peer reported). Mesh messages are authenticated by the transport (node keys).
import { leadersSha } from './leaders.mjs';
import { recordSha, SESSION_RE } from './session-maps.mjs';
export const MSG = '_ld', ASK = '_ld?', ANS = '_ld!';
const sidOk = s => typeof s === 'string' && SESSION_RE.test(s);
export class LeadersSync {
  constructor({ id, net, leaders, maps = null, idle = () => true, settings = undefined, now = () => Date.now(), log = () => {} }) {
    const cfg = settings && typeof settings === 'object' ? settings : {};
    Object.assign(this, { id, net, leaders, maps, idle, now, log });
    this.quorum = Number.isInteger(cfg.quorum) && cfg.quorum >= 2 ? cfg.quorum : 3;
    this.everyMs = Number.isInteger(cfg.everyMs) && cfg.everyMs >= 5000 ? cfg.everyMs : 60_000;
    this.bootMs = Number.isInteger(cfg.bootMs) && cfg.bootMs >= 0 ? cfg.bootMs : 20_000;
    this.from = Number.isInteger(cfg.from) ? cfg.from : null;
    this.mode = settings === false ? 'off' : settings === 'restore' ? 'restore' : 'on';
    this.peers = new Map();   // id -> {sha, sids:Set, maps:{}, at}
    this.asked = new Map();   // key -> {at, to, sha}
    this.stats = { mode: this.mode, sent: 0, recv: 0, adopted: 0, deltas: 0, maps: 0, refused: 0, conflict: null, last: null, restored: null };
  }
  attach() {
    if (this.mode === 'restore') { this.stats.restored = this.leaders.restoreBackup() || 'no-backup'; return this; }
    if (this.mode === 'off') return this;
    this.net.tap(MSG, (from, m) => this.onSummary(from, m));
    this.net.tap(ASK, (from, m) => this.onAsk(from, m));
    this.net.tap(ANS, (from, m) => this.onAnswer(from, m));
    return this;
  }
  start() {
    if (this.mode !== 'on') return this;
    const t0 = setTimeout(() => this.tick(), this.bootMs); t0.unref && t0.unref();
    this.timer = setInterval(() => this.tick(), this.everyMs); this.timer.unref && this.timer.unref();
    return this;
  }
  stop() { clearInterval(this.timer); }
  mine() { return { t: MSG, sha: this.leaders.sha(), sids: this.leaders.sids(), maps: this.maps ? this.maps.summary() : {} }; }
  tick() {
    if (this.mode !== 'on') return;
    if (!this.idle()) { this.stats.last = 'skip: hunt running'; return; }
    try { this.net.broadcast(this.id, this.mine()); this.stats.sent++; } catch {}
    this.decide();
  }
  onSummary(from, m) {
    if (!m || typeof m.sha !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha) || !Array.isArray(m.sids) || m.sids.length > 600 || !m.sids.every(sidOk)) return;
    const maps = m.maps && typeof m.maps === 'object' && !Array.isArray(m.maps) ? Object.fromEntries(Object.entries(m.maps).filter(([k, v]) => sidOk(k) && /^[0-9a-f]{64}$/.test(String(v))).slice(0, 2000)) : {};
    this.peers.set(from, { sha: m.sha, sids: new Set(m.sids), maps, at: this.now() }); this.stats.recv++;
  }
  fresh() { const t = this.now(), out = []; for (const [id, p] of this.peers) if (t - p.at <= this.everyMs * 3 && id !== this.id) out.push([id, p]); return out; }
  decide() {
    if (!this.idle()) return;
    const peers = this.fresh(), mySha = this.leaders.sha(), mine = new Set(this.leaders.sids());
    // leaders: the sha reported by the most peers (ties: more sids, then sha order)
    const groups = new Map(); for (const [id, p] of peers) { const g = groups.get(p.sha) || { sha: p.sha, ids: [], sids: p.sids }; g.ids.push(id); groups.set(p.sha, g); }
    const best = [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || b.sids.size - a.sids.size || (a.sha < b.sha ? -1 : 1))[0];
    this.stats.conflict = null;
    // a table to take = reported by >= Q peers and holding sids I lack (most reporters first, then most sids)
    const cand = [...groups.values()].filter(g => g.sha !== mySha && g.ids.length >= this.quorum && [...g.sids].some(s => !mine.has(s)))
      .sort((a, b) => b.ids.length - a.ids.length || b.sids.size - a.sids.size || (a.sha < b.sha ? -1 : 1))[0];
    const pin = this.from != null && this.from !== this.id ? peers.find(([id]) => id === this.from) : null;
    const pinOk = pin && pin[1].sha !== mySha && [...mine].every(s => pin[1].sids.has(s)) && pin[1].sids.size > mine.size;
    if (cand) this.ask('leaders', cand.sha, cand.ids, { missing: [...cand.sids].filter(s => !mine.has(s)) });
    else if (pinOk) this.ask('leaders', pin[1].sha, [this.from], { missing: [...pin[1].sids].filter(s => !mine.has(s)), pinned: true });
    else if (best && best.sha !== mySha && best.ids.length >= this.quorum) {
      const extra = [...mine].filter(s => !best.sids.has(s));
      if (extra.length) this.stats.last = 'ahead of majority (' + extra.join(',') + ')';
      else this.stats.conflict = 'same sids, different table (majority ' + best.sha.slice(0, 12) + ')';
    }
    // maps
    if (this.maps) {
      const want = new Map();   // session -> sha -> [ids]
      for (const [id, p] of peers) for (const [s, h] of Object.entries(p.maps)) { if (this.maps.has(s)) continue; const m = want.get(s) || new Map(); m.set(h, [...(m.get(h) || []), id]); want.set(s, m); }
      let n = 0;
      for (const [s, m] of want) { const [h, ids] = [...m.entries()].sort((a, b) => b[1].length - a[1].length)[0]; if (ids.length >= this.quorum && n < 3) { this.ask('map', h, ids, { session: s }); n++; } }
    }
  }
  ask(want, sha, ids, extra) {
    const key = want + ':' + (extra.session || '') + ':' + sha, prev = this.asked.get(key), t = this.now();
    if (prev && t - prev.at < this.everyMs) return;
    const to = ids[(prev ? ids.indexOf(prev.to) + 1 : 0) % ids.length];
    this.asked.set(key, { at: t, to, sha, want, ...extra });
    try { this.net.send(this.id, to, { t: ASK, want, ...(extra.session ? { session: extra.session } : {}) }); } catch {}
  }
  onAsk(from, m) {
    if (!m || !this.idle()) return;
    if (m.want === 'leaders') return void this.net.send(this.id, from, { t: ANS, leaders: this.leaders.state() });
    if (m.want === 'map' && this.maps && sidOk(m.session) && this.maps.has(m.session)) this.net.send(this.id, from, { t: ANS, map: this.maps.get(m.session) });
  }
  onAnswer(from, m) {
    if (!m || !this.idle()) return;
    if (m.leaders) {
      const st = m.leaders, sha = (() => { try { return leadersSha(st); } catch { return null; } })();
      const q = [...this.asked.values()].find(a => a.want === 'leaders' && a.to === from && a.sha === sha);
      if (!q) { this.stats.refused++; return; }
      this.asked.delete('leaders::' + sha);
      const mine = new Set(this.leaders.sids()), theirs = new Set(st.sids || []);
      const superset = [...mine].every(s => theirs.has(s)) && theirs.size > mine.size;
      if (superset) { if (this.leaders.adopt(st, 'majority ' + sha.slice(0, 12) + ' from node ' + from)) { this.stats.adopted++; this.stats.last = 'adopted ' + sha.slice(0, 12) + ' from ' + from; } return; }
      const missing = [...theirs].filter(s => !mine.has(s)), d = st.bySid || {};
      if (missing.length && missing.every(s => d[s] && typeof d[s] === 'object')) { const n = this.leaders.applyDeltas(Object.fromEntries(missing.map(s => [s, d[s]])), 'deltas from node ' + from); this.stats.deltas += n; this.stats.last = 'deltas ' + missing.join(',') + ' from ' + from; return; }
      this.stats.conflict = 'diverged: missing ' + missing.join(',') + ' without deltas'; return;
    }
    if (m.map && this.maps) {
      const rec = m.map, h = (() => { try { return recordSha(rec); } catch { return null; } })();
      const k = 'map:' + (rec && rec.session) + ':' + h, q = this.asked.get(k);
      if (!q || q.to !== from || this.maps.has(rec.session)) { this.stats.refused++; return; }
      this.asked.delete(k);
      if (this.maps.record(rec)) { this.stats.maps++; this.stats.last = 'map ' + rec.session + ' from ' + from; }
    }
  }
  health() { return { ...this.stats, quorum: this.quorum, from: this.from, sha: this.leaders.sha().slice(0, 16), sids: this.leaders.sids().length, peers: this.fresh().length }; }
}
