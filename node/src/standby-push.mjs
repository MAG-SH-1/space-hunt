// t2197: members push the majority-signed settings envelope to STANDBY nodes that the settings already list as peers.
// Why: the one-shot push at S-relay time (lease-ops) can miss a standby (it was restarting / unreachable), and the standby then stays on
// the old v forever (host104 stayed standby on v29 while the cluster ran signed v30 with host104 as node 8).
// Rules: known host:port from the settings only (no scanning); only a peer whose /health says state 'standby', pub = the settings pub and
// v < mine; the envelope is public settings + signatures (no secret; settingsWhy refuses secret-looking keys); the standby verifies it
// against the ON-LEDGER roster itself, so a bad push is harmless. Staggered by rank so five members do not all push at once.
export class StandbyPush {
  constructor({ selfId, getEnv, live, probe, push, everyMs = 90_000, staggerMs = 25_000, resendMs = 8 * 60_000, now = () => Date.now(), log = () => {} }) {
    Object.assign(this, { selfId, getEnv, live, probe, push, everyMs, staggerMs, resendMs, now, log });
    this.sentAt = new Map(); this.firstSeen = new Map(); this.stats = { ticks: 0, pushed: 0, last: null };
  }
  start() { const go = () => this.tick().catch(e => this.log('standby-push error', String(e.message || e).slice(0, 120)));
    this.timer = setInterval(go, this.everyMs); if (this.timer.unref) this.timer.unref();
    const f = setTimeout(go, 20_000); if (f.unref) f.unref(); return this; }
  stop() { clearInterval(this.timer); }
  async tick() {
    this.stats.ticks++;
    let env = null; try { env = this.getEnv(); } catch { env = null; }
    if (!env || !env.settings || !Array.isArray(env.sigs) || !Array.isArray(env.settings.peers)) return [];
    const s = env.settings, live = this.live(), out = [];
    const members = s.peers.map(p => p.id).filter(id => live.includes(id)).sort((a, b) => a - b);   // members I can see (incl. me)
    const rank = Math.max(0, members.indexOf(this.selfId));
    for (const p of s.peers) {
      if (p.id === this.selfId || live.includes(p.id)) { this.firstSeen.delete(p.id); continue; }
      const last = this.sentAt.get(p.id); if (last && this.now() - last < this.resendMs) continue;
      let h = null; try { h = await this.probe(p.host, p.port); } catch {}
      if (!h || h.state !== 'standby' || String(h.pub || '').toUpperCase() !== String(p.pub).toUpperCase() || !(Number(h.v || 0) < s.v)) { this.firstSeen.delete(p.id); continue; }
      const t0 = this.firstSeen.get(p.id) ?? this.now(); this.firstSeen.set(p.id, t0);
      if (this.now() - t0 < rank * this.staggerMs) continue;   // lower rank pushes first; the others only if it did not work
      this.sentAt.set(p.id, this.now());
      let r; try { r = await this.push(p.host, p.port, env); } catch (e) { r = { error: String(e.message || e).slice(0, 80) }; }
      this.stats.pushed++; this.stats.last = { id: p.id, v: s.v, at: new Date(this.now()).toISOString(), result: r && (r.result || r.error) };
      this.log('standby-push: node', p.id, 'was standby on v' + h.v + ', sent signed v' + s.v + ':', (r && (r.result || r.error)) || 'no answer');
      out.push({ id: p.id, r });
    }
    return out;
  }
}
