// t2124 stage 6: the 3D client (main.js, unchanged) plays on the SH+Evr cluster. sh-boot routes '/ws/hunt' to window.SH_CLUSTER.socket().
// HuntBridge = a WebSocket look-alike that speaks the live server protocol to main.js:
//   - before the hunt (idle / lobby / sales closed): hub view built from /api/hunt-room (any node), phase updates every 3 s
//   - ticket-request: the ticket Payment is created IN THE BROWSER via Xaman (PKCE session, public key only), memo = this browser's
//     game key (game-key.js, non-extractable). The player signs in Xaman himself. 'ticket-ok' only after a node sees the seat on the ledger.
//   - seated players: ClusterSocket (cluster-socket.js) authenticates with the game key; when the hunt runs, the leader's welcome/events
//     are forwarded (welcome completed with the live rules/capacity fields main.js expects)
// Enabled by <html data-sh-cluster="on"> (t2320: set in index.html) or a live QR sign-in session. No secrets.
// t2320: the temporary crew flag of the old maintenance-page login is gone; who may play is decided by the Pages Function allowlist
//        (QR sign-in and ticket payloads). Tickets: same-origin Function /api/xaman-pay/ticket (was DO sh-ticketpay).
import { ClusterSocket } from './cluster-socket.js?v=t2283-fire-guard-smooth-v1-t2350-finish-smooth-v1-t2360c-standby-v1';
import { gameKey } from './game-key.js';
import { ageOf, leftAfterAge, roomPhaseLeft, clockPoint, clockMoved } from '../hunt-clock.mjs?v=t2370-s71-v1-t2497-wait-v7';
import { ticketTxjson } from './ticket.js?v=t2129';
import { readSession } from '../sh-xaman-qr.js?v=t2320';
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
export function crewFlag(storage = globalThis.localStorage) {
  const s = readSession(storage); return s ? { address: s.address, at: s.at || 0 } : null;   // t2320: a live QR session = allowlisted wallet
}
const T = {
  en: { wait: 'No open hunt yet: the cluster opens the next session shortly', closed: 'Ticket sales for this session are closed', paid: 'Payment signed. Waiting for the bank to seat you…',
    seatTimeout: 'The payment is signed but no seat appeared on the ledger yet. Check Xaman; a failed ticket is refunded by the bank.', noKey: 'This browser cannot make a game key (WebCrypto Ed25519 is missing). Use a current Chrome, Edge, Safari or Firefox.',
    noXaman: 'Sign in with Xaman first', live: 'Connected to the game cluster', switching: 'Game node lost: switching to the standby node…',
    crewOnly: 'Space Hunt is closed for a mainnet test. No payment was requested.' },   // t2283 auto-open: EN only
  ru: { wait: 'Открытой охоты пока нет: кластер скоро откроет следующую сессию', closed: 'Продажа билетов на эту сессию закрыта', paid: 'Оплата подписана. Ждём, пока банк выдаст место…',
    seatTimeout: 'Оплата подписана, но места в ledger пока нет. Проверьте Xaman; неудачный билет банк вернёт.', noKey: 'Этот браузер не умеет делать игровой ключ (нет WebCrypto Ed25519). Используйте свежий Chrome, Edge, Safari или Firefox.',
    noXaman: 'Сначала войдите через Xaman', live: 'Подключено к игровому кластеру', switching: 'Узел игры потерян: переключаемся на резервный…' } };
const tr = k => { const id = 'cluster.note.' + k; try { const I = globalThis.SpaceHuntI18n; if (I && typeof I.t === 'function') { const v = I.t(id); if (v && v !== id) return v; } } catch {} let loc = 'en'; try { loc = (globalThis.SpaceHuntI18n && SpaceHuntI18n.locale && SpaceHuntI18n.locale()) || 'en'; } catch {} return (T[loc] || T.en)[k] || T.en[k] || k; };   // t2497: chip via I18n.t; T kept as fallback
export function liveRules(C, cfg = {}) {
  const c = C || {}, drops = String(cfg.ticketDrops || '10000000');
  return { seatLimit: 16, authority: 2, plasmaRelease: 1, movementGraceMs: 4000, pvpDmg: c.PVP_DMG, hitRadius: c.R_HIT, safeRadius: c.SAFE_RADIUS, guardSync: 1,
    ticketPrice: Number(drops) / 1e6, repairCost: c.sessionRepairCost ? c.sessionRepairCost(Number(drops) / 1e6) : null, spectatorSpeed: c.SPECTATOR_SPEED,
    lobbyMs: cfg.lobbyMs || 90000, verifyMs: cfg.verifyMs != null ? cfg.verifyMs : 20000, huntMs: cfg.huntMs || c.HUNT_MS, extractMs: cfg.extractMs || c.EXTRACT_MS, warn5: c.CLOCK_WARN_5_MS, skipLobby: false,   // t2497 v7: verifyMs was 0 (comment must not sit mid-line or it swallows huntMs/extractMs)
    liveTickets: true, ticketDrops: drops, pool: POOL, network: 'xahau', settlement: 'cluster', cluster: true };
}
const PHASE = { idle: 'idle', lobby: 'lobby', closed: 'verify', verify: 'verify', hunt: 'hunt', extract: 'extract' };   // t2497 v7: 'extract' was unknown -> 'idle'; 'verify' too: the hub's root.fetch patch (installShCluster) renames node 'closed' to 'verify' BEFORE HuntBridge.room() reads it -> v6 got 'idle' for the whole verify window
// t2129/t2142: cluster lobby has no fixed end (K comes lobbyMs after the first seat); nodes answer leftMs 0.
//   t2129 set a fake 60s 'starts in' before the first seat; after 60s main.js showed m0456 'lobby window closed' while sales were still open (S25, t2139u).
//   t2142: before the first seat, mark lobbyOpen and leave leftMs 0 so the ticket timer shows m0461 (timer starts on first ticket). After the first seat: count down from then.
let seatSeenAt = 0;
export function fixRoom(h, lobbyMs = 60000, now = Date.now()) {
  if (h && (h.phase === 'closed' || h.phase === 'verify')) return { ...h, leftMs: roomPhaseLeft(h) };   // t2497 v7: verify too (already renamed by the fetch patch)   // t2370: verify window ('ОПЛАТА ЗАКРЫТА') had leftMs 0 for its whole 20 s
  if (!h || h.phase !== 'lobby') return h;
  const seats = (h.cluster && h.cluster.seats) || (h.capacity && h.capacity.paidSeats) || 0;
  if (!seats) { seatSeenAt = 0; return { ...h, leftMs: 0, lobbyOpen: true }; }
  // t2283r: nodes with lobbyFrom 'firstTicket' send the real lobby clock in cluster.leftMs (90 s from the first ticket) -> trust it
  if (h.cluster && Number.isFinite(h.cluster.leftMs)) { seatSeenAt = seatSeenAt || now; return { ...h, leftMs: Math.max(0, h.cluster.leftMs), lobbyOpen: false }; }
  if (h.leftMs > 0 && !seatSeenAt) return { ...h, lobbyOpen: false };
  if (!seatSeenAt) seatSeenAt = now;
  return { ...h, leftMs: Math.max(0, lobbyMs - (now - seatSeenAt)), lobbyOpen: false };
}
// t2283 Fix A: nodes' /api/hunt-room 'stats' is a frozen DO snapshot (bank 0 / next 0). Fill the bank row from the live ledger view h.cluster:
//   placed/bank = session bank (bankXah); nextHunt = G on the ledger (gameXah: before B the pool B will add, after B the leftover).
export function clusterStats(h) {
  const c = h && h.cluster; if (!c || typeof c !== 'object' || !Number.isFinite(Number(c.bankXah))) return h;
  const bank = Number(c.bankXah), st = { ...(h.stats || {}), placed: bank, bank, bankUnit: 'xah', bankSource: 'ledger', hookV05: false };
  if (PHASE[h.phase]) st.phase = PHASE[h.phase];   // snapshot says 'idle' -> main.js would treat the lobby as an empty map and zero both lines
  if (Number.isFinite(Number(c.seats))) st.paid = Number(c.seats);
  if (c.gameXah != null && Number.isFinite(Number(c.gameXah))) st.nextHunt = st.nextHuntPool = Number(c.gameXah);
  return { ...h, stats: st };
}
export class HuntBridge {
  // o: fetchImpl, nodes() -> [base https urls], cfg {ticketDrops, xamanKey}, C (Cosmos), xumm() -> Xumm instance (PKCE session), keyStore, WebSocketImpl, pollMs
  constructor(url, o) {
    Object.assign(this, { pollMs: 3000, seatWaitMs: 120000 }, o); this.url = url;
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null; this._ls = {};
    this.closed = false; this.cs = null; this.live = false; this.seated = false; this.hr = null; this.ref = 'cl-' + rnd(6); this.trace = [];
    setTimeout(() => { if (this.closed) return; this.readyState = 1; this.emit('open', {}); }, 0);
  }
  addEventListener(t, f) { (this._ls[t] ||= []).push(f); } removeEventListener(t, f) { this._ls[t] = (this._ls[t] || []).filter(x => x !== f); }
  emit(t, ev) { try { this['on' + t] && this['on' + t](ev); } catch (e) { setTimeout(() => { throw e; }); } for (const f of this._ls[t] || []) try { f(ev); } catch {} }
  tr(d, t) { try { console.debug('[shc] ' + d + t); } catch {} this.trace.push(d + t); if (this.trace.length > 400) this.trace.splice(0, 100); }
  deliver(m) { if (this.closed) return; this.tr('<', m.t + (m.phase ? ':' + m.phase : '')); this.emit('message', { data: JSON.stringify(m) }); }
  note(k, cls) {   // own small status line (EN/RU), main.js has no free-text message
    try { const d = globalThis.document; if (!d) return; let el = d.getElementById('shClusterNote');
      if (!el) { el = d.createElement('div'); el.id = 'shClusterNote'; el.setAttribute('role', 'status'); el.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9500;max-width:min(92vw,560px);padding:6px 12px;border-radius:10px;border:1px solid rgba(70,232,255,.55);background:rgba(3,8,15,.9);color:#cfefff;font:500 13px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none'; d.body.appendChild(el); }
      el.dataset.k = k; el.textContent = tr(k); el.style.color = cls === 'red' ? '#ff8a8a' : cls === 'grn' ? '#7be08f' : '#cfefff'; el.hidden = false; if (!d._shCLang) { d._shCLang = 1; (d.defaultView || globalThis).addEventListener('spacehunt-language', () => { const n = d.getElementById('shClusterNote'); if (n && !n.hidden && n.dataset.k) n.textContent = tr(n.dataset.k); }); } clearTimeout(this._nt); this._nt = setTimeout(() => { el.hidden = true; }, cls === 'red' ? 15000 : 8000); } catch {}
  }
  get sid() { return this.hr && this.hr.cluster && this.hr.cluster.sid || null; }
  send(str) {
    if (this.readyState !== 1) return; let m; try { m = JSON.parse(str); } catch { return; }
    if (m.t !== 'state') this.tr('>', m.t);
    if (m.t === 'join') { this.join = m; this.address = m.authAddress || m.address; this.loop(); return; }
    if (m.t === 'leave') { if (this.cs) this.cs.send(str); return void setTimeout(() => this.close(), 300); }
    if (m.t === 'ticket-request' || m.t === 'pay-next') { this.ticket(m).catch(e => this.deliver({ t: 'ticket-denied', reason: String(e && e.message || e) })); return; }
    if (this.live && this.cs) this.cs.send(str);
  }
  close() { if (this.closed) return; this.closed = true; clearTimeout(this.timer); try { this.cs && this.cs.close(); } catch {} this.readyState = 3; this.emit('close', { code: 1000, reason: '' }); }
  async room() { const r = await this.fetchImpl('/api/hunt-room', { cache: 'no-store' }); if (!r.ok) throw new Error('hunt-room ' + r.status); return fixRoom(await r.json()); }
  async loop() {
    if (this.closed) return;
    try {
      const prev = this.hr, t0 = Date.now(); this.hr = await this.room(); const ph = PHASE[this.hr.phase] || 'idle';
      const age = ageOf(t0, Date.now()), lm = leftAfterAge(this.hr.leftMs, age), pt = clockPoint(ph, this.hr.session, this.hr.leftMs, age, Date.now());   // t2370: server leftMs minus the age of the answer
      // t2283 auto-open: the cluster opens the next sid by itself. A bridge seated/live in an older sid would answer the next ticket
      // with ticket-ok (no payment) and keep a socket bound to the old sid -> drop the seat + socket, show the new phase (HUD not stuck).
      // t2497 v7: the seat's session is gone while main.js still runs it (no session-end came: deadline expired, desk F refunded the seats,
      // the gateway now answers 'auth' errors for that sid). v6 kept retrying auth every 15 s in a dead hunt. -> one session-end 'expired'.
      if (this.seatSid && this.live && this.endSeen !== this.seatSid && ((this.sid && this.sid !== this.seatSid) || (this.authFailLive && this.hr.phase !== 'hunt'))) {
        const old = this.seatSid; this.endSeen = old; this.tr('#', 'session ' + old + ' expired');
        this.deliver({ t: 'session-end', session: 'S' + old, reason: 'expired', refunded: true, cluster: true, payouts: [] });
        this.live = false; this.seated = false; this.authFailLive = false; if (this.sid === old) { this.seatSid = null; const o = this.cs; this.csTok = null; this.cs = null; try { o && o.close(); } catch {} this.retryAt = Date.now() + 60000; } }
      if (this.seatSid && this.sid && this.sid !== this.seatSid) { this.tr('#', 'new sid ' + this.sid + ' (seat was ' + this.seatSid + ')');
        this.seated = false; this.live = false; this.seatSid = null; this.retryAt = 0; const old = this.cs; this.csTok = null; this.cs = null; try { old && old.close(); } catch {}
        this.deliver({ t: 'phase', phase: ph, session: this.hr.session, leftMs: lm, serverTime: Date.now() });
        if (ph === 'lobby') this.deliver({ t: 'seat-capacity', current: this.hr.capacity, next: null }); }
      if (!prev) this.hub();
      else if (!this.live && (prev.phase !== this.hr.phase || prev.session !== this.hr.session)) this.deliver({ t: 'phase', phase: ph, session: this.hr.session, leftMs: lm, serverTime: Date.now() });
      else if (!this.live && clockMoved(this.clk, pt)) this.deliver({ t: 'phase', phase: ph, session: this.hr.session, leftMs: lm, serverTime: Date.now() });   // t2370: lobby/verify clock appeared or moved (first ticket seen after the phase msg) -> client chip counts from the real time
      this.clk = pt;
      if (!this.live && this.hr.capacity) this.deliver({ t: 'seat-capacity', current: this.hr.capacity, next: null });
      if (this.live) { const st = clusterStats(this.hr).stats; if (st && this.hr.cluster) this.deliver({ ...st, t: 'stats' }); }   // t2283: in-hunt bank row
      if (this.sid && this.address && !this.cs && !(this.retryAt && Date.now() < this.retryAt) && (this.hr.phase === 'lobby' || this.hr.phase === 'closed' || this.hr.phase === 'verify' || this.hr.phase === 'hunt')) await this.connectCluster();   // t2497 v7: verify
    } catch (e) { this.tr('!', String(e && e.message || e).slice(0, 80)); /* node blip: keep the view, retry */ }
    if (!this.closed) this.timer = setTimeout(() => this.loop(), this.live ? Math.max(this.pollMs, 5000) : this.pollMs);   // t2283: keep a slow poll in the hunt for stats
  }
  hub() {
    const h = this.hr, ph = PHASE[h.phase] || 'idle', lobby = ph === 'lobby';
    this.deliver({ t: 'welcome', hub: true, cluster: true, epoch: 'hub-' + this.ref, connectionRef: this.ref, volleyPlan: { start: 0, counts: null }, serverTime: Date.now(),
      session: h.session || null, phase: ph, leftMs: h.leftMs || 0, pool: null, bank: null, you: null, peers: [], treasures: [], roamers: null,
      rules: liveRules(this.C, this.cfg), capacity: h.capacity || null, nextCapacity: null, youNeedTicket: lobby && !this.seated, stats: null });
    if (!h.cluster || !h.cluster.sid) this.note('wait');
  }
  key() { return this._key ||= gameKey(this.address, { store: this.keyStore }); }
  nodeUrls() { return (this.nodes() || []).map(b => b.replace(/^http/, 'ws').replace(/\/$/, '') + '/play'); }
  async connectCluster() {
    let key; try { key = await this.key(); } catch { this.note('noKey', 'red'); return; }
    const urls = this.nodeUrls(); if (!urls.length) return;
    const tok = this.csTok = {};   // statuses fire inside the constructor too (before 'cs' exists) -> match by token
    const cs = this.cs = new ClusterSocket({ nodes: urls, address: this.address, key, sid: this.sid, WebSocketImpl: this.WebSocketImpl,
      onStatus: (s, info) => { if (tok === this.csTok) this.onStatus(s, info); }, onControl: () => {} });
    cs.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.t === 'welcome') { m = this.completeWelcome(m); this.wRef = m.connectionRef; this.wSes = m.session; }
      else if (m.t === 'fire-rejected') m = { connectionRef: this.wRef, round: this.wSes, ...m };
      if (m.t === 'session-end') this.endSeen = this.seatSid || this.sid;   // t2497 v7: a real end was delivered -> never a synthetic one   // t2283: node fire-rejected has no ref/round -> main.js would ignore the resync
      this.deliver(m); };
  }
  onStatus(s, info) {
    const cs = this.cs; this.tr('#', s);
    if (s === 'lobby' || s === 'live') this.seatSid = this.seatSid || this.sid;   // t2283 auto-open: remember which sid the seat belongs to
    if (s === 'lobby') { if (!this.seated) { this.seated = true; this.onSeat && this.onSeat(); } return; }
    if (s === 'reconnecting' && this.live) { this.switching = true; this.note('switching'); return; }   // t2360c: HUD note while the hunt link switches node (world keeps moving locally)
    if (s === 'live') { if (!this.seated) { this.seated = true; this.onSeat && this.onSeat(); } if (this.switching) { this.switching = false; this.note('live', 'grn'); } if (!this.live) { this.live = true; this.note('live', 'grn'); }   /* t2283: the hub poll keeps running (slow) for in-hunt stats */ return; }
    if (s === 'closed') { this.csTok = null; this.cs = null; if (this.live && !this.closed) { this.live = false; this.seated = false; clearTimeout(this.timer); this.timer = setTimeout(() => this.loop(), this.pollMs); } return; }   // socket gone: reconnect / back to the hub view
    if (s === 'auth-failed' && this.live) { this.authFailLive = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.loop(), 300); }   // t2497 v7: check the room at once
    if (s === 'auth-failed') { this.seated = false; this.csTok = null; this.cs = null; try { cs && cs.close(); } catch {} this.retryAt = Date.now() + 15000; return; }
  }
  completeWelcome(m) {
    const h = this.hr || {}, sid = this.sid;
    const cst = clusterStats(h).stats;   // t2283: nodes send no stats in the hunt -> HUD bank row from the hunt-room ledger view
    return { ...m, ...(cst && !m.stats ? { stats: cst } : {}), rules: { ...liveRules(this.C, this.cfg), ...(m.rules && Number.isFinite(Number(m.rules.verifyMs)) && Number(m.rules.verifyMs) > 0 ? { verifyMs: Number(m.rules.verifyMs) } : {}) }, capacity: h.capacity || null, nextCapacity: null, youNeedTicket: false, bank: null,   // t2497 v7: keep the node's verify window
      session: m.session || (sid ? 'S' + sid : null), connectionRef: m.connectionRef || this.ref, volleyPlan: m.volleyPlan || { start: 0, counts: null },
      you: m.you ? { role: 'hunter', ...m.you, address: m.you.address || this.address } : m.you };
  }
  async ticket(m) {
    if (!this.hr) this.hr = await this.room();
    // already seated (page reloaded into the room seed after paying, or the hunt started while the seat was being confirmed) -> admitted
    if (this.seated || this.live) { this.deliver({ t: 'ticket-ok', kind: 'ticket', session: 'S' + this.sid, address: this.address, role: 'pending' }); return; }
    if (this.sid && this.address && (this.hr.phase === 'closed' || this.hr.phase === 'verify' || this.hr.phase === 'hunt')) { const ok = await this.waitSeat(12000);   /* t2497 v7: verify */ if (ok) { this.deliver({ t: 'ticket-ok', kind: 'ticket', session: 'S' + this.sid, address: this.address, role: 'pending' }); return; } }
    if (this.hr.phase !== 'lobby' || !this.sid || (this.hr.capacity && this.hr.capacity.full)) { this.deliver({ t: 'ticket-denied', code: 'sales-closed', kind: 'ticket' }); return; }
    if (this.hr.cluster && this.hr.cluster.sellable === false) { this.deliver({ t: 'ticket-denied', code: 'sales-closed', kind: 'ticket', reason: String(this.hr.cluster.windowReason || '') }); return; }   // t2497 v7 [window]: node says not sellable -> no Xaman payload
    if (!this.address) { this.deliver({ t: 'ticket-denied', reason: tr('noXaman'), kind: 'ticket' }); return; }
    if (!(crewFlag() || {}).address || crewFlag().address !== this.address) { this.deliver({ t: 'ticket-denied', code: 'crew-only', reason: tr('crewOnly'), kind: 'ticket' }); return; }   // t2283: sh-ticketpay would answer 400 'bad request'
    let key; try { key = await this.key(); } catch { this.deliver({ t: 'ticket-denied', reason: tr('noKey'), kind: 'ticket' }); return; }
    const sid = this.sid, drops = String(this.cfg.ticketDrops || '10000000'), session = 'S' + sid;
    const txjson = ticketTxjson({ sid, pubHex: key.pubHex, pool: POOL, priceDrops: drops, account: this.address });
    // t2131: the Xaman app accepts payload creation from its backend only (403/630 on /jwt/payload) -> server-side payload (sh-ticketpay)
    const TP = this.cfg.ticketPayUrl || '/api/xaman-pay/ticket', fx = this.fetchImpl || fetch;
    let c; try { const pr = await fx(TP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid, pub: key.pubHex, account: this.address }) }); c = await pr.json(); if (!pr.ok || !c.uuid) throw new Error(c && c.error || ('HTTP ' + pr.status)); }
    catch (e) { this.deliver({ t: 'ticket-denied', kind: 'ticket', reason: 'Xaman payload: ' + String(e && e.message || e) }); return; }
    const link = c.next && c.next.always || '';
    this.deliver({ t: 'ticket-offer', kind: 'ticket', uuid: c.uuid, qr: c.refs && c.refs.qr_png || null, web: link, deeplink: link, pushed: !!c.pushed, xah: Number(drops) / 1e6, drops, session, payer: this.address });
    let r = null; const t0 = Date.now();
    while (Date.now() - t0 < 330000) { await new Promise(z => setTimeout(z, 2000)); try { const q = await (await fx(TP + '/' + c.uuid)).json(); if (q.resolved || q.expired || q.cancelled) { r = q; break; } } catch {} }
    if (!r || r.expired || r.cancelled) return this.deliver({ t: 'ticket-cancelled', uuid: c.uuid, kind: 'ticket', why: 'expired' });
    if (r.signed !== true) return this.deliver({ t: 'ticket-rejected', uuid: c.uuid, kind: 'ticket' });
    const txid = r.txid || null;
    this.note('paid', 'grn'); this.tr('~', 'paid');
    const ok = await this.waitSeat();
    if (ok) this.deliver({ t: 'ticket-ok', kind: 'ticket', txid, session, address: this.address, role: 'pending' });
    else this.deliver({ t: 'ticket-denied', kind: 'ticket', reason: tr('seatTimeout'), uuid: c.uuid });
  }
  waitSeat(maxMs) {
    return new Promise(res => {
      if (this.seated) return res(true);
      const t0 = Date.now(); this.onSeat = () => { this.onSeat = null; res(true); };
      const tick = async () => {
        if (this.seated) return; if (Date.now() - t0 > (maxMs || this.seatWaitMs)) { this.onSeat = null; return res(false); }
        this.tr('~', 'seat?' + (this.cs ? 'cs' : 'none')); if (!this.cs) { this.retryAt = 0; try { this.hr = await this.room(); await this.connectCluster(); } catch {} }
        setTimeout(tick, 2000);
      };
      setTimeout(tick, maxMs ? 0 : 1500);
    });
  }
}
// page glue (sync: runs before main.js). On: <html data-sh-cluster="on"> (public switch, later) or a live QR sign-in session (t2320).
export function installShCluster({ root = globalThis, force = false } = {}) {
  const flag = crewFlag(), doc = root.document, on = force || (doc && doc.documentElement && doc.documentElement.dataset.shCluster === 'on') || !!flag;
  if (!on) return null;
  let cfgP = null, xp = null;
  const cfg = () => cfgP || (cfgP = root.fetch('/sh-config.json', { cache: 'no-store' }).then(r => r.json()).catch(() => ({})));
  const xumm = () => xp || (xp = cfg().then(c => new Promise((res, rej) => {
    const go = () => { try { res(new root.Xumm(c.xaman && c.xaman.apiKey)); } catch (e) { rej(e); } };
    if (root.Xumm) return go(); const s = doc.createElement('script'); s.src = '/vendor/xumm.min.js'; s.onload = go; s.onerror = rej; doc.head.appendChild(s); })));
  const nodes = () => ((root.SH_DISCOVERY && root.SH_DISCOVERY.nodes) || []).map(n => n.base);
  const api = { crew: flag, bridges: [], socket: url => { const b = new HuntBridge(url, { fetchImpl: (...a) => root.fetch(...a), nodes, cfg: { ticketDrops: '10000000' }, C: root.Cosmos, xumm, WebSocketImpl: root.WebSocket }); api.bridges.push(b); return b; } };
  try {   // t2129: main.js reads /api/hunt-room itself for the ticket window clock -> same lobby clock fix
    const f0 = root.fetch.bind(root);
    root.fetch = async (u, o) => { const r = await f0(u, o); try { const s = typeof u === 'string' ? u : (u && u.url) || '';
      if (/^(https?:\/\/[^/]+)?\/api\/hunt-room(\?|$)/.test(s) && r.ok) { const j = await r.clone().json(); let k = fixRoom(j);
        // t2133: nodes' hunt-room has no per-player seat flags; a bridge whose game key is seated (cluster socket lobby/live) -> paidSeat/paidHunter
        api.bridges = api.bridges.filter(x => !x.closed); const b = api.bridges.find(x => !x.closed && (x.seated || x.live)); if (b && k && k.session && b.sid && k.session === 'S' + b.sid)   /* t2560 bug2c: a closed bridge of an ended hunt or a room with no session is never a paid seat */ k = { ...k, paidSeat: true, paidHunter: true, resumable: true };
        k = clusterStats(k);
        if (k && k.phase === 'closed') k = { ...k, phase: 'verify' };   // t2370: main.js reads the verify window as 'verify' (hub bar / ticket modal), same as the bridge's PHASE map
        if (k !== j) return new Response(JSON.stringify(k), { status: r.status, headers: r.headers }); } } catch {} return r; };
  } catch {}
  root.SH_CLUSTER = api; return api;
}
