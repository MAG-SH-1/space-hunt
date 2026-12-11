// t2714u: ONE client session flow (state machine + clock + pot). Pure module: no DOM, no network.
// Phase and deadline come only from node facts (hunt-room snapshot, node socket lobby/phase/clock/welcome/session-end/finished).
// Every view (ticket window, lobby chip, sync screen, HUD clock, pause clock, results) reads this module; nothing else keeps
// a phase, a countdown or a pot of its own.
//   states: SALE  - sales open, no lobby clock yet (no seat)          LOBBY  - seats > 0, lobby deadline running
//           VERIFY - payments closed (K landing / verify window)       HUNT   - hunt (or extract) running, hunt deadline
//           END    - this tab's hunt for that sid is over (session-end / finished / final leave / room moved on). Terminal per sid.
//           CLOSED - cluster.gate says sales are shut                  NO_LEADER - cluster.gate: no reachable leader
// Clock: serverNow() = Date.now() + offset; offset from node timestamps (clock-sync RTT-compensated, hunt-room serverTime), smoothed.
// Deadlines are kept in server time and every timer renders max(0, deadline - serverNow()).
export const PH = Object.freeze({ SALE: 'SALE', LOBBY: 'LOBBY', VERIFY: 'VERIFY', HUNT: 'HUNT', END: 'END', CLOSED: 'CLOSED', NO_LEADER: 'NO_LEADER' });
const RANK = { SALE: 0, LOBBY: 1, VERIFY: 2, HUNT: 3, END: 4 };
export const FIN_KEY = 'hunt.finishedSids';
const NO_LEADER_RE = /leader|tls|cert|unreach|no[-_ ]?entry/i;
export function sidNum(s) {   // 'S118' | 118 | '118' -> 118; anything else (seed#N, junk) -> 0
  if (typeof s === 'number') return Number.isInteger(s) && s > 0 ? s : 0;
  const m = /^S?(\d{1,9})$/i.exec(String(s == null ? '' : s).trim()); return m ? Number(m[1]) : 0;
}
// ---- clock ----
export function createClock({ now = () => Date.now(), snapMs = 2000, gain = 0.25 } = {}) {
  const c = { offset: null, rtt: null, samples: 0, src: null };
  c.sample = (serverTime, rttMs = 0, src = 'room') => {
    const st = Number(serverTime); if (!Number.isFinite(st) || st <= 0) return false;
    if (Math.abs(st - now()) > 12 * 3600e3) return false;   // not wall-clock ms (e.g. a hunt-tick serverTime in clock-sync/welcome): never moves the clock
    const r = Math.max(0, Math.min(10000, Number(rttMs) || 0)), est = st + r / 2 - now();
    if (c.offset == null || Math.abs(est - c.offset) > snapMs) c.offset = est;
    else { const w = src === 'sync' && (c.rtt == null || r <= c.rtt * 1.5) ? Math.max(gain, 0.5) : gain; c.offset += (est - c.offset) * w; }
    if (src === 'sync' && (c.rtt == null || r < c.rtt)) c.rtt = r;
    c.samples++; c.src = src; return true;
  };
  c.serverNow = () => now() + (c.offset || 0);
  c.latency = () => (c.rtt != null ? c.rtt / 2 : 0);
  return c;
}
// ---- pot (one value) ----
// node ledger view h.cluster: bankXah (session bank: tickets, + B once moved), gameXah (free pool G), seats. Ticket price 10 XAH.
// before B: carried = floor(G) (B moves whole XAH only); after B: carried = bank - tickets. pot = tickets + carried.
export function potModel(c, price = 10) {
  if (!c || typeof c !== 'object') return null;
  const seats = Math.max(0, Number(c.seats) || 0), bank = Number(c.bankXah), g = Number(c.gameXah);
  if (!Number.isFinite(bank) && !Number.isFinite(g)) return null;
  const r6 = x => Math.round(x * 1e6) / 1e6, tickets = r6(seats * price);
  const afterB = Number.isFinite(bank) && bank > tickets + 1e-6;
  const carried = afterB ? r6(bank - tickets) : (Number.isFinite(g) ? Math.floor(g + 1e-9) : 0);
  const next = afterB && Number.isFinite(g) ? Math.floor(g + 1e-9) : 0;   // after B the free pool left in G is the next hunt's carry
  return { ticketsXah: tickets, carriedXah: carried, potXah: r6(tickets + carried), nextXah: next, afterB, seats, unit: 'XAH' };
}
// ---- the authority label (t2721u: ONE owner) ----
// A seat's inputs are signed with (c = this window's conn, epoch, seq). The node checks c against its peer (hunt-core input: label) and epoch/seq
// (hunt-authority protocol). epoch + authSeq come ONLY from the node's welcome (top-level or ev feed: a new / resumed peer gets a NEW epoch).
// S120/S121: the ev-feed welcome was skipped -> the client kept the gateway's old epoch -> every input dropped -> node ship frozen at spawn.
// input-dropped (node cwqehrze+): re-sync from the latest welcome and ask the node for a fresh one (signed _join, same conn = no handover),
// at most once per rejoinMs and never after this window was kicked (another window owns the ship).
export function createLabel({ conn = null, now = () => Date.now(), rejoinMs = 2000 } = {}) {
  const L = { conn, epoch: null, seq: 0, welcome: null, kicked: false, rejoinAt: -Infinity, drops: 0 };
  L.welcomed = m => {
    if (!m || m.epoch == null) return false;
    const s = Number(m.authSeq) || 0; L.welcome = { epoch: m.epoch, authSeq: s, at: now() }; L.kicked = false;
    if (m.epoch === L.epoch) L.seq = Math.max(L.seq, s); else { L.epoch = m.epoch; L.seq = s; }
    return true;
  };
  L.noted = m => { if (m && m.t !== 'welcome' && m.epoch != null && m.epoch !== L.epoch) { L.epoch = m.epoch; L.seq = 0; } };   // a non-welcome node message naming a new epoch
  L.next = () => ({ epoch: L.epoch, seq: ++L.seq });
  L.kick = m => { if (m && m.conn && m.conn !== L.conn) return false; L.kicked = true; return true; };   // false: a kick for another window of this seat
  L.dropped = () => {
    L.drops++; const w = L.welcome;
    if (w) { if (w.epoch !== L.epoch) { L.epoch = w.epoch; L.seq = w.authSeq; } else L.seq = Math.max(L.seq, w.authSeq); }
    if (L.kicked) return false;
    const t = now(); if (t - L.rejoinAt < rejoinMs) return false; L.rejoinAt = t; return true;   // true: send a signed _join -> fresh welcome
  };
  return L;
}
// ---- the state machine ----
const SEAT_KEY = 'sh.flowSeat.v1', SEAT_TTL = 3 * 3600e3;   // t2714u: this tab's paid seat survives a reload (sessionStorage), bound to the signed-in wallet
// t2721u v2: node epoch-ms times (node cwqehrze+: serverNow, lobbyEndsAt, verifyEndsAt, startAt, huntEndsAt, endsAt, phaseEndsAt) are server time.
// Present -> they ARE the deadline / start (the learned K-landing estimate is not used); absent (older node) -> the relative leftMs + learned estimate.
export const VERIFY_RESTART_MS = 1500, VERIFY_MAX_RESTARTS = 2, VERIFY_STUCK_MS = 30000;   // t2800 (f): a later verify end by > 1.5 s = a restart; stuck = > 2 restarts, or 30 s past the first expected end
export const epochMs = (v, ref) => { const n = Number(v); return v != null && Number.isFinite(n) && n > 0 && Math.abs(n - ref) < 12 * 3600e3 ? n : null; };
const authWho = () => { try { const a = JSON.parse(globalThis.localStorage.getItem('hunt.auth') || 'null'); return (a && a.address) || ''; } catch { return ''; } };
// t2800 v3 (node cwqehrzi): while K has not landed the node sends a FIXED kHeld {code:'leader'|'presence'|..., reason, since, stalled, refundAtLedger?} and NO moving startAt (the #154 loop). View only; strings are shown via textContent.
const KHELD_CODES = new Set(['leader', 'presence', 'join-wait-over', 'k-submit']);   // t2800 v4: the node's three kHeld codes (cwqehrzi); t2801: + 'k-submit' (K built but not submitted/landed: RPC rate limit, #126; cwqehrzl: kHeld {code, reason, since, stalled, refundAtLedger?}, stalled = lobby end + 120 s)
// t2801 v3 (sim s6): the startAt guard, ONE rule set, in place of the v1/v2 '> 2 s on 2 polls in a row, clear after 10 s stable'.
// A real countdown has a FIXED deadline: startAt stays put while the remaining time falls with the clock. A looping node recomputes startAt = now + 20 s,
// so the deadline moves LATER, in steps of about the poll gap (1-3 s; the shown 20->18->20 is a step under 2 s).
//   slip      = startAt(this poll) - anchor.  slip > LATE_MS (1000): the deadline moved later = one 'push' (backward jump of the countdown).
//   anchor    = the LOWEST startAt seen since the last push (a push re-anchors on the new value).
//   confirm   = a later startAt by more than BIG_MS (2000) is a push at once; a later startAt by LATE_MS..BIG_MS is a push only if the NEXT poll is still later than anchor + LATE_MS
//               (a one-poll spike that falls back, e.g. +-0.9 s wobble, is not a push).
//   pushes    = pushes inside the last PUSH_WIN_MS (12 s). Held (synthetic kHeld 'start-jump') when pushes >= PUSH_N (2) and the last push is < STEADY_MS (6 s) old.
//   steady    = no push for STEADY_MS: the guard clears (the countdown runs again).
//   reset     = jumps/anchor/pushes cleared when the node's kHeld arrives, when it clears, and when a verify deadline (verifyEndsAt) is present: a real K landing is never 'waiting'.
//   While a verify deadline is present the guard is off (the node counts down to a fixed verifyEndsAt).
export const LATE_MS = 1000, BIG_MS = 2000, PUSH_N = 2, PUSH_WIN_MS = 12000, STEADY_MS = 6000;
const freshJump = () => ({ anchor: null, pushes: [], lastPushAt: 0, cand: null, verifySeen: false });
export function heldOf(v) {
  if (!v || typeof v !== 'object' || !KHELD_CODES.has(v.code)) return null;
  const reason = typeof v.reason === 'string' ? v.reason.replace(/[^\x20-\x7E]/g, '').slice(0, 80) : '';
  const stalled = v.stalled === true;   // t2801 v2 (cwqehrzl): stalled comes ONLY from kHeld.stalled (never inferred from refundAtLedger)
  const ra = stalled && Number.isInteger(v.refundAtLedger) && v.refundAtLedger > 0 ? v.refundAtLedger : null;   // refundAtLedger is only meaningful with stalled=true (session deadline + 1)
  return { code: v.code, reason, since: Number.isFinite(Number(v.since)) ? Number(v.since) : null, stalled, refundAtLedger: ra };
}
export function createFlow({ now = () => Date.now(), storage = null, price = 10, who = authWho } = {}) {
  const clock = createClock({ now });
  const F = { clock, phase: PH.SALE, sid: 0, sub: null, dl: null, dlTarget: null, dlAt: 0, gate: null, sellable: true, pot: null, seats: 0, cap: 16,
    seat: { sid: 0, paid: false, src: null, joined: false, role: null, left: false }, endWhy: null, endSid: 0, listeners: new Set(), lastRoomAt: 0, rev: 0,
    startDl: null, closedAt: null, verifyMs: 20000, kLandMs: 10000,
    ver: { end: null, first: null, restarts: 0, code: '' }, kHeld: null, jump: freshJump() };   // t2800 (f): VERIFY progress facts — the ONE source of 'ticket check is stuck'   // t2721u: ONE hunt-start estimate (lobby end + K landing + verify), server time
  const fin = () => { try { return new Set((JSON.parse(storage && storage.getItem(FIN_KEY) || '[]') || []).map(Number).filter(Boolean)); } catch { return new Set(); } };
  F.isFinished = s => { const n = sidNum(s); return !!n && fin().has(n); };
  F.markFinished = s => { const n = sidNum(s); if (!n) return; const a = fin(); a.add(n); try { storage && storage.setItem(FIN_KEY, JSON.stringify([...a].sort((x, y) => x - y).slice(-40))); } catch {} };
  const emit = why => { F.rev++; for (const f of F.listeners) try { f(F, why); } catch {} };
  F.on = f => { F.listeners.add(f); return () => F.listeners.delete(f); };
  const readSeat = () => { try { return JSON.parse(storage && storage.getItem(SEAT_KEY) || 'null'); } catch { return null; } };
  const saveSeat = sid => { try { storage && storage.setItem(SEAT_KEY, JSON.stringify({ sid, who: who() || '', at: now() })); } catch {} };
  const storedSeat = sid => { const v = readSeat(), w = who(); return !!(v && v.sid === sid && v.who && v.who === w && now() - v.at < SEAT_TTL && !F.isFinished(sid)); };
  const newSid = sid => { F.sid = sid; F.phase = PH.SALE; F.dl = F.dlTarget = null; F.startDl = null; F.closedAt = null; F.sub = null; F.ver = { end: null, first: null, restarts: 0, code: '' }; F.kHeld = null; F.jump = freshJump(); F.endWhy = null; if (F.seat.sid !== sid) F.seat = { sid, paid: storedSeat(sid), src: storedSeat(sid) ? 'stored' : null, joined: false, role: null, left: false }; };   // reload mid-lobby/hunt: the paid seat of this sid is restored, so Play resumes (the node welcome confirms it)
  // deadline: server-time ms. Small corrections slew (no visible jumps), real changes (> 2 s) apply at once.
  const setDeadline = (dl, kind) => {
    if (dl == null || !Number.isFinite(dl)) { F.dl = F.dlTarget = null; return; }
    if (F.dl == null || Math.abs(dl - F.dl) > 2000 || kind === 'phase') { F.dl = F.dlTarget = dl; }
    else F.dlTarget = dl;
    F.dlAt = now();
  };
  // t2721u: lobby closed (K landing, no node verify deadline yet): keep the start estimate running, never blank the clock
  const closeLobby = (sv, st = null) => { if (F.closedAt == null) F.closedAt = sv; if (st != null) F.startDl = st; else if (F.startDl == null) F.startDl = F.closedAt + F.kLandMs + F.verifyMs; F.dl = F.dlTarget = null; };
  // node verify deadline arrived: it is the start time; learn the K landing time for the next estimate
  const verifyDeadline = (dl, ch) => { if (F.phase === PH.VERIFY) { const V = F.ver; if (V.first == null) V.first = dl; else if (V.end != null && dl > V.end + VERIFY_RESTART_MS) V.restarts++; V.end = dl; } if (F.closedAt != null && F.verifyMs > 0) { const k = dl - F.verifyMs - F.closedAt; if (k >= 0 && k <= 60000) F.kLandMs = Math.round(k); } setDeadline(dl, ch ? 'phase' : null); F.startDl = dl; };
  const noteVerifyCode = v => { const c = String(v == null ? '' : v); if (F.phase === PH.VERIFY && /^[A-Za-z0-9_.:-]{1,40}$/.test(c)) F.ver.code = c; };   // t2800 (f): the node's reason code for a stuck verify, when it sends one (proposed fields; absent = '')
  const resetJump = () => { F.jump = freshJump(); };
  const noteStart = (st, ve, sv) => {
    const J = F.jump;
    if (ve != null) { if (!J.verifySeen) { resetJump(); F.jump.verifySeen = true; } return; }   // a verify deadline: the countdown is real; guard off and cleared
    J.verifySeen = false;
    if (st == null || F.phase !== PH.VERIFY) return;
    const t = now();
    if (J.anchor == null) { J.anchor = st; return; }
    if (J.cand != null) {   // previous poll was later: confirm or discard
      if (st - J.anchor > LATE_MS) {   // still later: a real push; this sample may itself start the next candidate
        J.pushes.push(t); J.lastPushAt = t; J.anchor = J.cand;
        J.cand = st - J.anchor > LATE_MS ? st : null;
      } else { J.cand = null; if (st < J.anchor) J.anchor = st; }   // fell back: a one-poll spike, not a push
    } else if (st - J.anchor > BIG_MS) { J.pushes.push(t); J.lastPushAt = t; J.anchor = st; }
    else if (st - J.anchor > LATE_MS) J.cand = st;
    else if (st < J.anchor) J.anchor = st;
    J.pushes = J.pushes.filter(x => t - x <= PUSH_WIN_MS);
  };
  const jumpHeld = () => { const J = F.jump, t = now(); return !J.verifySeen && J.pushes.length >= PUSH_N && t - J.lastPushAt < STEADY_MS ? { code: 'start-jump', reason: '', since: null, stalled: false, refundAtLedger: null } : null; };
  const go = (ph, sid, why) => {
    sid = sidNum(sid) || F.sid;
    if (sid && sid < F.sid) return false;                                   // an older sid never comes back
    if (sid && sid > F.sid) newSid(sid);
    if (F.phase === PH.END && sid === F.endSid && ph !== PH.END) return false;  // terminal for this sid
    if (sid && F.isFinished(sid) && ph !== PH.END && RANK[ph] >= RANK.LOBBY && F.seat.sid === sid && (F.seat.left || F.seat.joined)) ph = PH.END;
    if (RANK[ph] != null && RANK[F.phase] != null && RANK[ph] < RANK[F.phase] && sid === F.sid && F.phase !== PH.SALE) return false;   // monotone per sid
    const changed = F.phase !== ph; F.phase = ph;
    if (ph !== PH.VERIFY) F.ver = { end: null, first: null, restarts: 0, code: '' };   // t2800 (f): progress left VERIFY (or never was there)
    if (ph !== PH.VERIFY && ph !== PH.LOBBY) { F.kHeld = null; F.jump = freshJump(); }   // t2800 v3: a held K is a LOBBY/VERIFY fact
    if (ph === PH.END) { F.endSid = sid; F.endWhy = why || F.endWhy; F.dl = F.dlTarget = null; }
    if (ph === PH.HUNT || ph === PH.END) { F.startDl = null; F.closedAt = null; }
    return changed;
  };
  // ---- inputs ----
  // hunt-room snapshot (raw node JSON). rttMs = fetch duration (for the serverTime sample).
  F.room = (h, { rttMs = 0 } = {}) => {
    if (!h || typeof h !== 'object') return;
    const c = h.cluster && typeof h.cluster === 'object' ? h.cluster : {};
    if (h.serverTime) clock.sample(h.serverTime, rttMs, 'room');
    F.lastRoomAt = now();
    const sid = sidNum(c.sid) || sidNum(h.session), ph = String(h.phase || 'idle'), sv = Number(h.serverTime) || clock.serverNow();
    const T = k => epochMs(c[k] != null ? c[k] : h[k], sv);   // t2721u v2: node absolute times (null on an older node)
    F.gate = c.gate && typeof c.gate === 'object' ? c.gate : null;
    F.sellable = !(c.window && c.window.sellable === false);
    F.seats = Math.max(0, Number(c.seats != null ? c.seats : (h.capacity && h.capacity.paidSeats)) || 0);
    if (h.capacity && Number(h.capacity.seatLimit) > 0) F.cap = Number(h.capacity.seatLimit);
    F.pot = potModel({ seats: F.seats, bankXah: c.bankXah, gameXah: c.gameXah }, price) || F.pot;
    const hk = () => F.kHeld ? F.kHeld.code + (F.kHeld.stalled ? '+s' : '') : '';
    const before = F.phase + '|' + F.sid + '|' + hk();
    // a hunt this tab was in, and the room moved on (newer sid, or idle) -> END for that sid
    if ((F.phase === PH.HUNT || F.phase === PH.VERIFY) && F.sid && ((sid && sid > F.sid) || ph === 'idle') && F.seat.sid === F.sid && (F.seat.joined || F.seat.paid)) {
      F.markFinished(F.sid); go(PH.END, F.sid, 'room');
    }
    if (F.gate && F.gate.ok === false) { const nl = NO_LEADER_RE.test(String(F.gate.code || '') + ' ' + String(F.gate.reason || ''));
      if (!(F.phase === PH.HUNT && sid === F.sid)) { if (sid && sid > F.sid) newSid(sid); F.phase = nl ? PH.NO_LEADER : PH.CLOSED; } }
    else if (F.phase === PH.END && (!sid || sid === F.endSid)) { /* stay on END until a newer sid opens */ }
    else if (ph === 'hunt' || ph === 'extract') {
      const he = T('huntEndsAt'), hdl = he != null ? he : sv + Math.max(0, Number(h.leftMs) || 0);
      if (go(PH.HUNT, sid, 'room') || F.dl == null) setDeadline(hdl, 'phase'); else setDeadline(hdl);
      F.sub = ph;
    } else if (ph === 'closed' || ph === 'verify') {
      const v = Number(c.verifyLeftMs != null ? c.verifyLeftMs : h.leftMs) || 0, ve = T('verifyEndsAt'); const ch = go(PH.VERIFY, sid, 'room');
      noteVerifyCode(c.verifyCode != null ? c.verifyCode : h.verifyCode);
      if (F.phase === PH.VERIFY) { if (ve != null && ve > sv) verifyDeadline(ve, ch); else if (ve == null && v > 0) verifyDeadline(sv + v, ch); else closeLobby(sv, T('startAt')); }
    } else if (ph === 'lobby' && sid) {
      const left = Number(c.leftMs != null ? c.leftMs : h.leftMs) || 0;
      const le = T('lobbyEndsAt'), st = T('startAt'), lend = le != null ? le : sv + left;
      if (F.seats > 0 && lend > sv) { const ch = go(PH.LOBBY, sid, 'room'); setDeadline(lend, ch ? 'phase' : null); if (F.phase === PH.LOBBY) F.startDl = st != null ? st : lend + F.kLandMs + F.verifyMs; }
      else if (F.seats > 0) { if (go(PH.VERIFY, sid, 'room') || F.phase === PH.VERIFY) closeLobby(sv, st); }   // lobby ran out with seats: K is landing (payments closed); the start estimate keeps running (t2721u: no '--:--')
      else { go(PH.SALE, sid, 'room'); if (F.phase === PH.SALE) setDeadline(null); }
    } else { if (sid && sid > F.sid) newSid(sid); if (F.phase !== PH.END) { F.phase = PH.SALE; setDeadline(null); } }
    const nodeHeld = F.phase === PH.LOBBY || F.phase === PH.VERIFY ? heldOf(c.kHeld) : null;
    const wasHeld = F.nodeHeldSeen; F.nodeHeldSeen = !!nodeHeld;
    if (nodeHeld || wasHeld) resetJump();   // v3: kHeld arrived or cleared -> the guard starts fresh (a held K has no startAt)
    noteStart(T('startAt'), T('verifyEndsAt'), sv);
    F.kHeld = F.phase === PH.LOBBY || F.phase === PH.VERIFY ? (nodeHeld || jumpHeld()) : null;   // t2800 v3: the node's fixed 'start held' state (absent = K is on its way / old node)
    if (before !== F.phase + '|' + F.sid + '|' + hk()) emit('room'); else F.rev++;
  };
  // node socket messages (already parsed). latency estimate from clock-sync.
  F.msg = m => {
    if (!m || typeof m !== 'object') return;
    const t = m.t, sid = sidNum(m.sid) || sidNum(m.session) || 0;
    if (t === 'clock-sync' && Number.isFinite(Number(m.serverTime)) && Number.isFinite(Number(m.clientAt))) { clock.sample(m.serverTime, now() - Number(m.clientAt), 'sync'); return; }
    if (t === 'reject' && m.code === 'session-finished') { const s = sidNum(m.session) || F.sid; F.markFinished(s); if (F.seat.sid === s) F.seat.left = true; if (go(PH.END, s, 'finished')) emit('finished'); return; }   // cluster-socket maps node {t:'finished'} to this
    if (t === 'finished') { const s = sid || F.sid; F.markFinished(s); if (F.seat.sid === s) F.seat.left = true; if (go(PH.END, s, 'finished')) emit('finished'); return; }
    if (t === 'session-end') { const s = sid || F.sid; if (s && s < F.sid) return; F.markFinished(s); if (go(PH.END, s, m.reason || 'session-end')) emit('session-end'); return; }
    if (Number.isFinite(Number(m.serverNow)) && clock.samples === 0) clock.sample(m.serverNow, 0, 'msg');   // t2721u v2: first clock fact on a node without clock-sync yet
    if (t === 'lobby' && sid) { if (Number.isFinite(Number(m.seats))) F.seats = Number(m.seats); if (Number(m.cap) > 0) F.cap = Number(m.cap); if (sid > F.sid) { newSid(sid); if (F.phase === PH.END) F.phase = PH.SALE; emit('lobby'); }
      if (sid === F.sid && F.phase === PH.LOBBY) { const r = clock.serverNow(), le = epochMs(m.lobbyEndsAt, r), st = epochMs(m.startAt, r); if (le != null) setDeadline(le); if (st != null) F.startDl = st; }
      return; }
    if ((t === 'welcome' && m.hub) || m.bridge) return;   // the bridge's hub view / room-derived phase are not node socket facts (the room snapshot feeds F.room)
    if (t === 'welcome' || t === 'phase' || t === 'clock') {
      const ph = String(m.phase || ''), s = sid || F.sid, ends = epochMs(m.endsAt != null ? m.endsAt : m.phaseEndsAt, clock.serverNow());   // t2721u v2: node phase end (epoch ms) when present
      if (t === 'welcome' && m.you && m.you.address) { if (F.seat.sid === s || !F.seat.sid) { F.seat.sid = s; F.seat.joined = m.you.role === 'hunter' || F.seat.joined; F.seat.role = m.you.role || F.seat.role; } }
      if (t === 'welcome' && m.seat && m.seat.role) { F.seat.role = m.seat.role; if (m.seat.joined) F.seat.joined = true; }
      if (ph === 'hunt' || ph === 'extract') {
        const ch = go(PH.HUNT, s, t); F.sub = ph;
        if (F.phase === PH.HUNT && (ends != null || Number.isFinite(Number(m.leftMs)))) setDeadline(ends != null ? ends : clock.serverNow() - clock.latency() + Math.max(0, Number(m.leftMs)), ch ? 'phase' : null);   // hunt time: re-anchor on every clock
        if (ch) emit(t); return;
      }
      if (ph === 'verify' || ph === 'closed') { const ch = go(PH.VERIFY, s, t); noteVerifyCode(m.verifyCode); if (F.phase === PH.VERIFY) { if (ends != null && ends > clock.serverNow()) verifyDeadline(ends, ch); else if (ends == null && Number(m.leftMs) > 0) verifyDeadline(clock.serverNow() - clock.latency() + Number(m.leftMs), ch); else closeLobby(clock.serverNow(), epochMs(m.startAt, clock.serverNow())); } if (ch) emit(t); return; }
      if (ph === 'idle' && F.phase === PH.HUNT && F.seat.sid === F.sid && (F.seat.joined || F.seat.paid)) { F.markFinished(F.sid); if (go(PH.END, F.sid, 'idle')) emit(t); }
      return;
    }
    if (t === 'locked') { const s = sid || F.sid; if (F.seat.sid === s) F.seat.role = m.role || 'spectator'; return; }   // t2721u v3: node locked the seat (death) -> no longer a hunter
    if (t === 'ticket-ok' && m.kind !== 'next') { const s = sid || F.sid; if (s && s >= F.sid && !F.isFinished(s)) { if (s > F.sid) newSid(s); F.seat.sid = s; F.seat.paid = true; F.seat.src = F.seat.src || 'ticket-ok'; emit('paid'); } return; }
  };
  F.paid = (sid, src = 'ledger') => { const s = sidNum(sid) || F.sid; if (!s || s < F.sid || F.isFinished(s)) return false; if (s > F.sid) newSid(s); F.seat.sid = s; if (!F.seat.paid) { F.seat.paid = true; F.seat.src = src; emit('paid'); } saveSeat(s); return true; };
  F.leave = (sid, why = 'leave') => { const s = sidNum(sid) || F.sid; if (!s) return; F.markFinished(s); if (F.seat.sid === s) F.seat.left = true; if (go(PH.END, s, why)) emit('leave'); };
  // ---- reads (views) ----
  F.serverNow = () => clock.serverNow();
  F.left = () => {   // ms left on the current deadline, slewing small corrections over ~1 s
    if (F.dl == null) return null;
    if (F.dlTarget != null && F.dlTarget !== F.dl) { const k = Math.min(1, (now() - F.dlAt) / 1000); F.dl += (F.dlTarget - F.dl) * k; F.dlAt = now(); if (Math.abs(F.dlTarget - F.dl) < 5) F.dl = F.dlTarget; }
    return Math.max(0, F.dl - clock.serverNow());
  };
  F.setRules = r => { if (r && Number(r.verifyMs) >= 0) F.verifyMs = Number(r.verifyMs); };
  // ms to the hunt start (lobby + K landing + verify), one monotone estimate; null outside LOBBY/VERIFY
  F.startLeft = () => {
    if (F.phase !== PH.LOBBY && F.phase !== PH.VERIFY) return null;
    if (F.phase === PH.VERIFY && F.dl != null) return F.left();
    return F.startDl == null ? null : Math.max(0, F.startDl - clock.serverNow());
  };
  // t2721u: the ONE owner of "may the page prompt for sign-in / navigate away now?" - never for a paid seat of a starting or running hunt
  F.holdPage = () => F.paidHere() && (F.phase === PH.LOBBY || F.phase === PH.VERIFY || F.phase === PH.HUNT);
  // t2721u v3: the node confirmed this tab's seat as a hunter of the running hunt (welcome you/seat; 'locked' revokes) - a late bridge ticket-ok never downgrades it
  F.seatHunter = sid => { const s = sidNum(sid) || F.sid; return F.phase === PH.HUNT && s === F.sid && F.seat.sid === F.sid && F.seat.joined && F.seat.role === 'hunter' && !F.seat.left; };
  F.paidHere = () => !!(F.seat.paid || F.seat.joined) && F.seat.sid === F.sid && !F.seat.left;
  F.live = () => F.phase === PH.HUNT || F.phase === PH.VERIFY;   // auth UI and sign-out are suppressed here for a seated player
  F.seatLive = () => F.live() && F.paidHere();
  // ticket window mode for THIS tab: 'buy' | 'paid' | 'closed' | 'no-leader' | 'running' (hunt on, no seat) | 'full' | 'over'
  F.ticketMode = () => {
    if (F.paidHere() && F.phase !== PH.END) return 'paid';
    if (F.phase === PH.NO_LEADER) return 'no-leader';
    if (F.phase === PH.CLOSED) return 'closed';
    if (F.phase === PH.END) return 'over';
    if (F.phase === PH.HUNT) return 'running';
    if (F.phase === PH.VERIFY) return 'closed';
    if (!F.sellable) return 'closed';
    if (F.seats >= F.cap) return 'full';
    return 'buy';
  };
  // one clock view for every painter: kind 'idle' (sales open, no clock) | 'start' (lobby) | 'closed' (payments closed) | 'end' (hunt) | 'over'
  F.clockView = () => {
    const ms = F.left();
    if (F.kHeld && (F.phase === PH.LOBBY || F.phase === PH.VERIFY)) return { kind: 'held', ms: 0, sid: F.sid, ...F.kHeld };   // t2800 v3: K held -> no countdown at all
    switch (F.phase) {
      case PH.LOBBY: return { kind: 'start', ms: ms || 0, start: F.startLeft(), sid: F.sid };
      case PH.VERIFY: { const st = F.startLeft(); return st != null && st <= 0 ? { kind: 'launch', ms: 0, sid: F.sid } : { kind: 'closed', ms: ms || 0, start: st, sid: F.sid }; }   // t2721u: verify over, hunt not yet -> 'launch' (never the verify chip at 0)
      case PH.HUNT: return { kind: 'end', ms: ms || 0, sid: F.sid, sub: F.sub };
      case PH.END: return { kind: 'over', ms: 0, sid: F.endSid };
      case PH.CLOSED: case PH.NO_LEADER: return { kind: 'shut', ms: 0, sid: F.sid, code: F.gate && F.gate.code };
      default: return { kind: 'idle', ms: 0, sid: F.sid };
    }
  };
  // t2800 (f): the ONE owner of 'the ticket check is stuck': verify restarted more than VERIFY_MAX_RESTARTS times, or the hunt did not start VERIFY_STUCK_MS after the first expected end.
  // null = fine / not in VERIFY. The wait block shows it (main.js huntWaitInfo -> note); it never changes the phase.
  F.verifyStuck = () => {
    if (F.phase !== PH.VERIFY || F.kHeld) return null;   // a node that reports kHeld has no moving verify: the held state is the message
    const V = F.ver, base = V.first != null ? V.first : F.startDl;
    if (V.restarts > VERIFY_MAX_RESTARTS) return { reason: 'restarts', restarts: V.restarts, code: V.code };
    if (base != null && clock.serverNow() > base + VERIFY_STUCK_MS) return { reason: 'timeout', restarts: V.restarts, code: V.code };
    return null;
  };
  // t2800 v3: the ONE verdict for 'the start is in trouble': the node's kHeld (cwqehrzi+) wins; the client-side restart/timeout check (verifyStuck) is the fallback for older nodes.
  F.startTrouble = () => { if (F.kHeld && (F.phase === PH.LOBBY || F.phase === PH.VERIFY)) return { kind: 'held', ...F.kHeld }; const v = F.verifyStuck(); return v ? { kind: 'stuck', ...v } : null; };
  F.snapshot = () => ({ phase: F.phase, sid: F.sid, sub: F.sub, left: F.left(), seat: { ...F.seat }, seats: F.seats, cap: F.cap, pot: F.pot, gate: F.gate, sellable: F.sellable, endWhy: F.endWhy, endSid: F.endSid, offset: clock.offset, rtt: clock.rtt });
  return F;
}
// one instance per page (main.js and cluster/sh-cluster.js import the same module URL; the global guards a second URL)
const ss = (() => { try { return globalThis.sessionStorage || null; } catch { return null; } })();
export const flow = globalThis.SH_FLOW || (globalThis.SH_FLOW = createFlow({ storage: ss }));
