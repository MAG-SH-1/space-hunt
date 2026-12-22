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
import { ClusterSocket, loadFinished, leaderUnreachable, markLeaderOk, leaderRecentlyOk, LEADER_HEALTH } from './cluster-socket.js?v=t2283-fire-guard-smooth-v1-t2350-finish-smooth-v1-t2360c-standby-v1-t2619-qexit-v1-t2655-gate-v1-t2721u-s121-v3-t2800-v4-t2801v3-t2802v5-t2803v1-t3020v7-t3032v8-t3048v1-t3052v1-t3053v1';
import { gameKey } from './game-key.js';
import { fetchHuntSettlement, xahauRpc } from '../hunt-settle.mjs?v=t2640-audit-v1-t2800-v4-t2801v3';   // t2655 B: same module instance as main.js
import { ageOf, leftAfterAge, roomPhaseLeft, clockPoint, clockMoved } from '../hunt-clock.mjs?v=t2370-s71-v1-t2497-wait-v7';
import { ticketTxjson } from './ticket.js?v=t2129-t2805v1-t3050v1';
import { createPlayerReg } from './player-reg.mjs?v=t2804v1';   // t2804: the bank hook's player row P+account, read before a ticket is offered
import { lobbySeatFromMsg, ticketTxMatches, ledgerSchedule } from './lobby-seat.js?v=t2704u-seat-v1-t3050v1';   // t2704u
import { readSession } from '../sh-xaman-qr.js?v=t2320-t2802v5-t2803v1';
import { flow as FLOW, potModel } from '../session-flow.mjs?v=t2714u-flow-v2-t2721u-s121-v3-t2800-v4-t2801v3';   // t2714u: same instance as main.js
const POOL = 'rshuntDAo3451etRiKw18juAknirjTtsnL';
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
export function crewFlag(storage = globalThis.localStorage) {
  const s = readSession(storage); return s ? { address: s.address, at: s.at || 0 } : null;   // t2320: a live QR session = allowlisted wallet
}
const T = {
  en: { wait: 'No open hunt yet: the cluster opens the next session shortly', closed: 'Ticket sales for this session are closed', paid: 'Payment signed. Waiting for the bank to seat you…',
    seatTimeout: 'The payment is signed but no seat appeared on the ledger yet. Check Xaman; a failed ticket is refunded by the bank.', noKey: 'This browser cannot make a game key (WebCrypto Ed25519 is missing). Use a current Chrome, Edge, Safari or Firefox.',
    noXaman: 'Sign in with Xaman first', live: 'Connected to the game cluster', switching: 'Game node lost: switching to the standby node…',
    crewOnly: 'Space Hunt is closed for a mainnet test. No payment was requested.',
    leaderDown: 'The game server for this hunt is unreachable. Ticket sales are paused (no payment requested); retrying automatically.',
    'no-entry': 'Game servers are unreachable. Ticket sales are paused and will open again by themselves.',
    leader: 'No server can run this hunt. Ticket sales are paused.',
    tls: 'The leading game server is not reachable from a browser. Ticket sales are paused.',
    cert: "The leading game server's certificate is about to expire. Ticket sales are paused.",
    unreach: 'The leading game server is not responding. Ticket sales are paused.',
    'no-quorum': 'Too few game servers are online. Ticket sales are paused and reopen automatically.',
    playable: 'This hunt can no longer start in the time left. Ticket sales are closed.',
    regTitle: 'Register your wallet', regText: 'This wallet is not registered with the bank yet. Sign the registration payment in Xaman: 1 drop, sent straight back by the bank. Your ticket comes next.',
    regUnknown: 'Cannot check your wallet registration on Xahau right now. No payment was requested. Try again in a moment.',
    regTimeout: 'The registration payment is signed but the bank has not registered this wallet yet. Wait a few seconds and press Pay again.',
    ledgerRejected: 'The ledger rejected this payment' },   // t2283 auto-open: EN only
  ru: { wait: 'Открытой охоты пока нет: кластер скоро откроет следующую сессию', closed: 'Продажа билетов на эту сессию закрыта', paid: 'Оплата подписана. Ждём, пока банк выдаст место…',
    seatTimeout: 'Оплата подписана, но места в ledger пока нет. Проверьте Xaman; неудачный билет банк вернёт.', noKey: 'Этот браузер не умеет делать игровой ключ (нет WebCrypto Ed25519). Используйте свежий Chrome, Edge, Safari или Firefox.',
    noXaman: 'Сначала войдите через Xaman', live: 'Подключено к игровому кластеру', switching: 'Узел игры потерян: переключаемся на резервный…',
    leaderDown: 'Игровой сервер этой охоты недоступен. Продажа билетов приостановлена (оплата не запрошена); повтор автоматически.',
    'no-entry': 'Игровые серверы недоступны. Продажа билетов приостановлена и откроется сама.',
    leader: 'Нет сервера, который может провести охоту. Продажа приостановлена.',
    tls: 'Ведущий сервер недоступен для браузера. Продажа приостановлена.',
    cert: 'У ведущего сервера истекает сертификат. Продажа приостановлена.',
    unreach: 'Ведущий сервер не отвечает. Продажа приостановлена.',
    'no-quorum': 'Слишком мало игровых серверов в сети. Продажа билетов приостановлена и откроется сама.',
    playable: 'В оставшемся окне охота уже не успеет начаться. Продажа билетов закрыта.',
    regTitle: 'Регистрация кошелька', regText: 'Этот кошелёк ещё не зарегистрирован в банке. Подпишите в Xaman платёж регистрации: 1 drop, банк сразу вернёт его. Затем будет билет.',
    regUnknown: 'Сейчас не удаётся проверить регистрацию кошелька в Xahau. Оплата не запрошена. Повторите через минуту.',
    regTimeout: 'Платёж регистрации подписан, но банк ещё не зарегистрировал кошелёк. Подождите несколько секунд и нажмите «Оплатить снова».',
    ledgerRejected: 'Леджер отклонил этот платёж' } };
const tr = k => { const id = 'cluster.note.' + k; try { const I = globalThis.SpaceHuntI18n; if (I && typeof I.t === 'function') { const v = I.t(id); if (v && v !== id) return v; } } catch {} let loc = 'en'; try { loc = (globalThis.SpaceHuntI18n && SpaceHuntI18n.locale && SpaceHuntI18n.locale()) || 'en'; } catch {} return (T[loc] || T.en)[k] || T.en[k] || k; };   // t2497: chip via I18n.t; T kept as fallback
const ledgerFail = d => typeof d === 'string' && /^t(ec|em|ef|el)[A-Z_]/.test(d) ? d : null;   // t2804: Xaman dispatched_result of a signed payload that the ledger did not accept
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
export function fixRoom(h) {   // t2714u: no local lobby timer - the lobby clock is the node's cluster.leftMs (lobbyFrom firstTicket)
  if (h && (h.phase === 'closed' || h.phase === 'verify')) return { ...h, leftMs: roomPhaseLeft(h) };
  if (!h || h.phase !== 'lobby') return h;
  const seats = (h.cluster && h.cluster.seats) || (h.capacity && h.capacity.paidSeats) || 0;
  if (!seats) return { ...h, leftMs: 0, lobbyOpen: true };
  return { ...h, leftMs: h.cluster && Number.isFinite(h.cluster.leftMs) ? Math.max(0, h.cluster.leftMs) : Math.max(0, Number(h.leftMs) || 0), lobbyOpen: false };
}
// t2283 Fix A: nodes' /api/hunt-room 'stats' is a frozen DO snapshot (bank 0 / next 0). Fill the bank row from the live ledger view h.cluster:
//   placed/bank = session bank (bankXah); nextHunt = G on the ledger (gameXah: before B the pool B will add, after B the leftover).
// t2655 honest labels: ticketsXah = seats x ticket price (this hunt's tickets); treasuryXah = the house share of THIS hunt = before B the free
//   pool G that B will move in (gameXah), after B the moved amount (bankXah - tickets). potXah = what this hunt holds now (bankXah: tickets,
//   + B once moved). G is never reported as 'in this hunt'.
export const TICKET_XAH = 10;
export function clusterStats(h, price = TICKET_XAH) {
  const c = h && h.cluster; if (!c || typeof c !== 'object' || !Number.isFinite(Number(c.bankXah))) return h;
  const bank = Number(c.bankXah), st = { ...(h.stats || {}), placed: bank, bank, bankUnit: 'xah', bankSource: 'ledger', hookV05: false };
  const psOn = !!(globalThis.__shPersistent && globalThis.__shPersistent.enabled === true);   // t3051: the persistent sector has no per-slot ticket seats: the pot is the sector pool on the ledger (gameXah), never seats x 10 of the slot that opens next
  { const pm = potModel({ seats: psOn ? 0 : c.seats, bankXah: c.bankXah, gameXah: c.gameXah }, Number(price) || TICKET_XAH);   // t2714u: ONE pot = tickets + floor(G) before B, bank after B
    st.potXah = pm.potXah; st.ticketsXah = pm.ticketsXah; st.treasuryXah = pm.carriedXah; }   // t2655 C: before B, B = floor(gameXah) (hook moves whole XAH only)
  if (PHASE[h.phase]) st.phase = PHASE[h.phase];   // snapshot says 'idle' -> main.js would treat the lobby as an empty map and zero both lines
  if (Number.isFinite(Number(c.seats))) st.paid = Number(c.seats);
  if (c.gameXah != null && Number.isFinite(Number(c.gameXah))) st.nextHunt = st.nextHuntPool = Number(c.gameXah);
  return { ...h, stats: st };
}
// t2619: a hunt this tab finished with a final leave (Q / dock Exit) is never re-joined (no 'Return to hunt' into a finished seat)
// t2655 sales gate. Node fields (tolerant: any one is enough; contract to be fixed with Кластер, see HANDOFF.md):
//   cluster.sellable === false with a leader/TLS reason, cluster.gate.ok === false, cluster.leaderOk / leaderPublicOk / nextLeaderPublicOk /
//   playable === false, cluster.leaderTls.publicOk === false. Plus this tab's own evidence (LEADER_HEALTH: the leader socket never opened).
const LEADER_RE = /leader|tls|cert|unreach|playable|no[-_ ]?entry/i;
export function saleGate(h, { now = Date.now(), bad } = {}) {
  // Кластер's contract (06.12): cluster.gate = {ok, code: leader|tls|cert|unreach|playable|no-entry, reason, retryAfterMs?} is PRIMARY (also in the lobby with leader:null: it describes the
  // leader of the NEXT hunt). nextLeaderUrl / nextLeaderPublicOk are secondary. sellable+windowReason, leaderOk/leaderPublicOk/playable/leaderTls are the legacy fallback,
  // used only while no gate object is present.
  const c = (h && h.cluster) || {}, no = (code, reason, extra) => ({ ok: false, code, reason: reason || '', ...(extra || {}) });
  const g = c.gate || c.saleGate, hasGate = !!g && typeof g === 'object' && typeof g.ok === 'boolean';
  const ra = hasGate ? (Number(g.retryAfterMs) || (Number(g.retryAfter) > 0 ? Number(g.retryAfter) * 1000 : 0)) : 0;
  if (hasGate) { if (g.ok === false) { const c0 = String(g.code || ''); const code = saleGate.CODES.has(c0) ? c0 : 'unreach'; return no(code, String(g.reason || ''), { gateCode: c0 || code, ...(ra ? { retryAfterMs: ra } : {}) }); } }
  else {
    const wr = String(c.windowReason || (c.window && c.window.reason) || '');
    if ((c.sellable === false || (c.window && c.window.sellable === false)) && LEADER_RE.test(wr)) return no('leader-unreachable', wr);
    if (c.nextLeaderPublicOk === false || c.leaderOk === false || c.leaderPublicOk === false || c.leaderPublic === false || c.playable === false || (c.leaderTls && c.leaderTls.publicOk === false)) return no('leader-unreachable', 'node');
  }
  const b = bad !== undefined ? bad : leaderUnreachable(now);
  if (b) return no('leader-unreachable', 'local', { url: b.url, leader: b.leader });
  return { ok: true, viaGate: hasGate };
}
saleGate.CODES = new Set(['no-entry', 'leader', 'tls', 'cert', 'unreach', 'playable', 'no-quorum']);
// t2655: open a socket to a leader URL and wait for 'open' (TLS + upgrade done) - no auth, closed at once. true / false (timeout).
export function probeWs(url, WebSocketImpl = globalThis.WebSocket, ms = 5000) {
  return new Promise(res => { let ws, done = false; const end = v => { if (done) return; done = true; clearTimeout(t); try { ws && ws.close(); } catch {} res(v); };
    const t = setTimeout(() => end(false), ms);
    try { ws = new WebSocketImpl(url); } catch { return end(false); }
    ws.onopen = () => end(true); ws.onerror = () => end(false); ws.onclose = () => end(false); ws.onmessage = () => end(true); });
}
// t2655 B: the probe must not add load. (1) a leader socket that delivered a message lately is reused as proof (no new connection);
//   (2) at most one probe at a time per tab (single flight); (3) across tabs one probe per URL: result + lock in localStorage, results broadcast on a
//   BroadcastChannel; (4) a failed result is cached with a jittered exponential backoff (5 s .. 60 s), so N tabs/browsers asking again do not each open a socket.
export const PROBE_OK_MS = 15000, PROBE_BASE_MS = 5000, PROBE_CAP_MS = 60000;
const PROBE_KEY = 'sh.leaderProbe.v1', PROBE_CH = 'sh-leader-probe';
export const newProbeState = () => ({ flight: null, flightUrl: null, bc: null, last: null, mem: new Map(), stats: { opened: 0, reusedSocket: 0, sharedHit: 0, backoffSkip: 0, waited: 0 }, id: 'p' + Math.random().toString(36).slice(2, 9) });
export const PROBE_TAB = newProbeState();   // one per page (tab)
const memStore = S => ({ getItem: k => S.mem.has(k) ? S.mem.get(k) : null, setItem: (k, v) => void S.mem.set(k, v) });
const pread = (st, url) => { try { const v = JSON.parse(st.getItem(PROBE_KEY) || 'null'); return v && v.url === url ? v : null; } catch { return null; } };
const pwrite = (st, v) => { try { st.setItem(PROBE_KEY, JSON.stringify(v)); } catch {} };
export async function probeLeader(url, o = {}) {
  const S = o.state || PROBE_TAB, now = o.now || Date.now, WS = o.WebSocketImpl || globalThis.WebSocket, ms = o.ms || 5000, rf = o.rand || Math.random, store = o.leaderHealth || LEADER_HEALTH;
  let st = o.storage; if (st === undefined) { try { st = globalThis.localStorage; } catch { st = null; } } if (!st) st = memStore(S);
  const BC = o.BroadcastChannel !== undefined ? o.BroadcastChannel : globalThis.BroadcastChannel;
  if (leaderRecentlyOk(url, o.okAgeMs || PROBE_OK_MS, now(), store)) { S.stats.reusedSocket++; return true; }
  if (BC && !S.bc) { try { S.bc = new BC(PROBE_CH); S.bc.onmessage = ev => { const d = ev && ev.data; if (d && d.url && d.from !== S.id) { S.last = d; pwrite(st, d); } }; } catch { S.bc = null; } }
  if (S.flight && S.flightUrl === url) return S.flight;
  if (S.flight) { try { await S.flight; } catch {} if (S.flight && S.flightUrl === url) return S.flight; }   // one probe at a time in this tab
  S.flightUrl = url;
  const run = async () => {
    let e = pread(st, url);
    if (e && e.ok && now() - e.at < (o.okAgeMs || PROBE_OK_MS)) { S.stats.sharedHit++; if (url) markLeaderOk(url, store, now()); return true; }
    if (e && !e.ok && now() < (e.next || 0)) { S.stats.backoffSkip++; return false; }
    const waitOther = async () => {   // another tab holds the lock: wait for its result (storage poll + BroadcastChannel), at most ms + 1 s
      S.stats.waited++; const t0 = now();
      while (now() - t0 < ms + 1000) { await new Promise(z => setTimeout(z, o.pollMs || 50)); const r = pread(st, url); if (r && !r.lock && r.at >= t0 - 1) return r.ok; if (S.last && S.last.url === url && S.last.at >= t0 - 1) return S.last.ok; }
      return undefined;
    };
    if (e && e.lock && e.lock !== S.id && now() - e.lockAt < ms + 1000) { const r = await waitOther(); if (r !== undefined) return r; }
    pwrite(st, { ...(e || {}), url, lock: S.id, lockAt: now() });
    const back = pread(st, url); if (back && back.lock !== S.id) { const r = await waitOther(); if (r !== undefined) return r; }
    S.stats.opened++; const ok = await probeWs(url, WS, ms), at = now(), fails = ok ? 0 : ((e && e.fails) || 0) + 1;
    const d = Math.min(PROBE_CAP_MS, PROBE_BASE_MS * 2 ** Math.min(6, fails - 1)), entry = ok ? { url, ok: true, at, fails: 0, next: 0 } : { url, ok: false, at, fails, next: at + d / 2 + rf() * d / 2 };
    pwrite(st, entry); S.last = entry; try { S.bc && S.bc.postMessage({ ...entry, from: S.id }); } catch {}
    if (ok) markLeaderOk(url, store, at);
    return ok;
  };
  const p = S.flight = run().finally(() => { if (S.flight === p) S.flight = null; });
  return p;
}
// t2655 B: does THIS wallet own the seat the leader just welcomed? null = the welcome carries no 'you' (hub-style; main.js' seat guard decides), false = someone else's / spectator.
export function youMatches(you, address, sid, seat) {
  // t2655 C (NOTE-FOR-IGRA §9.4): primary = you.address matches this wallet (present only after a real _join).
  // Secondary = seat.joined === true and seat.address matches. you without address (pre-_join) is not confirmation.
  if (you && typeof you === 'object' && you.address) {
    if (you.guest || you.role === 'spectator') return false;
    if (address && you.address !== address) return false;
    const n = Number(String(you.session || '').replace(/^S/i, '')); if (Number.isFinite(n) && n > 0 && sid && Number(sid) !== n) return false;
    return true;
  }
  if (seat && typeof seat === 'object') {
    if (address && seat.address && seat.address !== address) return false;
    if (seat.role === 'spectator' || seat.guest) return false;
    if (seat.joined === true && (!address || !seat.address || seat.address === address)) return true;
    return null;   // seat present but not joined (or joined missing)
  }
  return null;
}
// t2655 B: refund rows published by the node (preferred) - cluster.refunds[] (or top-level refunds[]): { sid, address, amountXah | drops, txHash | txid, state: 'paid' | 'pending', reason }
export function findNodeRefund(h, address, sid) {
  const rows = (h && ((h.cluster && h.cluster.refunds) || h.refunds)) || []; if (!Array.isArray(rows) || !address) return null;
  for (const r of rows) { if (!r || r.address !== address) continue; const rs = Number(String(r.sid || '').replace(/^S/i, '')); if (sid && rs && rs !== Number(sid)) continue;
    const amt = r.amountXah != null ? Number(r.amountXah) : r.drops != null ? Number(r.drops) / 1e6 : NaN;
    const rawTx = r.txHash != null ? r.txHash : (r.txid != null ? r.txid : r.tx), tx = rawTx ? String(rawTx) : '';
    const st = r.state === 'paid' ? 'paid' : r.state === 'pending' || !r.state ? 'pending' : String(r.state);
    return { sid: rs || Number(sid) || 0, amountXah: Number.isFinite(amt) ? amt : null, txHash: tx, state: st, reason: String(r.reason || 'no-join'), source: 'node' }; }
  return null;
}
const finishedSid = sid => { try { return loadFinished().has(Number(sid)); } catch { return false; } };
export class HuntBridge {
  // o: fetchImpl, nodes() -> [base https urls], cfg {ticketDrops, xamanKey}, C (Cosmos), xumm() -> Xumm instance (PKCE session), keyStore, WebSocketImpl, pollMs
  constructor(url, o) {
    Object.assign(this, { pollMs: 3000, seatWaitMs: 120000, rand: Math.random, seatsHint: 0, pollFails: 0, gateDenies: 0 }, o); this.url = url;
    this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null; this._ls = {};
    this.closed = false; this.cs = null; this.live = false; this.seated = false; this.lobbyPaid = null; this.hr = null; this.ref = 'cl-' + rnd(6); this.trace = [];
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
    if (m.t === 'join') { this.join = m; this.scopeTo(m.authAddress || m.address); this.loop(); return; }
    if (m.t === 'leave') { if (this.cs) this.cs.send(str); if (this.ps && this.ps.enabled && m.final) return; return void setTimeout(() => this.close(), 300); }
    if (m.t === 'ticket-request' || m.t === 'pay-next') { this.ticket(m).catch(e => this.deliver({ t: 'ticket-denied', reason: String(e && e.message || e) })); return; }
    if (this.live && this.cs) this.cs.send(str);
  }
  // t2631: main.js' seat gate asks for an immediate retry when the node seat is not confirmed (parked / denied / dropped)
  nudge() { if (this.closed) return; this.tr('#', 'nudge'); this.retryAt = 0; if (this._inLoop) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.loop(), 50); }
  close() { if (this.closed) return; this.closed = true; clearTimeout(this.timer); try { this.cs && this.cs.close(); } catch {} this.readyState = 3; this.emit('close', { code: 1000, reason: '' }); }
  async room() { const r = await this.fetchImpl('/api/hunt-room', { cache: 'no-store' }); if (!r.ok) throw new Error('hunt-room ' + r.status); return fixRoom(await r.json()); }
  async persistentInfo() {
    try {
      const r = await this.fetchImpl('/api/persistent', { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      return j && j.enabled === true ? j : null;
    } catch { return null; }
  }
  async loop() {
    if (this.closed) return;
    this._inLoop = true;
    try {
      const prev = this.hr, t0 = Date.now();
      const [hr, ps] = await Promise.all([this.room(), this.persistentInfo()]);
      this.hr = hr; this.ps = ps;
      try { globalThis.__shPersistent = ps; globalThis.dispatchEvent && globalThis.dispatchEvent(new CustomEvent('spacehunt-persistent', { detail: ps })); } catch {}
      this.pollFails = 0; this.syncHints(); const ph = PHASE[this.hr.phase] || 'idle';
      const age = ageOf(t0, Date.now()), lm = leftAfterAge(this.hr.leftMs, age), pt = clockPoint(ph, this.hr.session, this.hr.leftMs, age, Date.now());   // t2370: server leftMs minus the age of the answer
      // t2283 auto-open: the cluster opens the next sid by itself. A bridge seated/live in an older sid would answer the next ticket
      // with ticket-ok (no payment) and keep a socket bound to the old sid -> drop the seat + socket, show the new phase (HUD not stuck).
      // t2497 v7: the seat's session is gone while main.js still runs it (no session-end came: deadline expired, desk F refunded the seats,
      // the gateway now answers 'auth' errors for that sid). v6 kept retrying auth every 15 s in a dead hunt. -> one session-end 'expired'.
      if (!(this.ps && this.ps.enabled) && this.seatSid && this.live && this.endSeen !== this.seatSid && ((this.sid && this.sid !== this.seatSid) || (this.authFailLive && this.hr.phase !== 'hunt'))) {
        const old = this.seatSid; this.endSeen = old; this.tr('#', 'session ' + old + ' expired');
        this.deliver({ t: 'session-end', session: 'S' + old, reason: 'expired', refunded: true, cluster: true, payouts: [] });
        this.live = false; this.seated = false; this.lobbyPaid = null; this.authFailLive = false; if (this.sid === old) { this.seatSid = null; const o = this.cs; this.csTok = null; this.cs = null; try { o && o.close(); } catch {} this.retryAt = Date.now() + 60000; } }
      if (!(this.ps && this.ps.enabled) && this.seatSid && this.sid && this.sid !== this.seatSid) { this.tr('#', 'new sid ' + this.sid + ' (seat was ' + this.seatSid + ')');
        this.seated = false; this.live = false; this.lobbyPaid = null; this.seatSid = null; this.retryAt = 0; const old = this.cs; this.csTok = null; this.cs = null; try { old && old.close(); } catch {}
        this.deliver({ t: 'phase', phase: ph, session: this.hr.session, leftMs: lm, serverTime: Date.now(), bridge: true });
        if (ph === 'lobby') this.deliver({ t: 'seat-capacity', current: this.hr.capacity, next: null }); }
      if (!prev) this.hub();
      else if (!this.live && (prev.phase !== this.hr.phase || prev.session !== this.hr.session)) this.deliver({ t: 'phase', phase: ph, session: this.hr.session, leftMs: lm, serverTime: Date.now(), bridge: true });
      else if (!this.live && clockMoved(this.clk, pt)) this.deliver({ t: 'phase', phase: ph, session: this.hr.session, leftMs: lm, serverTime: Date.now(), bridge: true });   // t2370: lobby/verify clock appeared or moved (first ticket seen after the phase msg) -> client chip counts from the real time
      this.clk = pt;
      if (!this.live && this.hr.capacity && !(this.ps && this.ps.enabled)) this.deliver({ t: 'seat-capacity', current: this.hr.capacity, next: null });   // t3049: the persistent sector has no classic seat cap (hunt-room 1/1 raised the «Sector full» modal on refresh)
      if (this.live) { const st = clusterStats(this.hr).stats; if (st && this.hr.cluster) this.deliver({ ...st, t: 'stats' }); }   // t2283: in-hunt bank row
      if (this.ps && this.ps.enabled) {
        const isSpec = !!(this.join && (this.join.spectate === true || this.join.role === 'spectator'));
        // t3047: a refreshed tab: this tab's stored paid seat, else the sid the node itself lists my seat under (/api/persistent: my row in players, sales sid)
        const mine = !!(this.address && Array.isArray(this.ps.players) && this.ps.players.some(p => p && p.address === this.address && (p.state === 'play' || p.state === 'extract')));
        const psSid = this.seatSid || (this.paid || (this.paid = this.loadPaid()) || {}).sid || (mine ? (this.ps.salesSid || this.ps.lastSid || null) : null);
        if (!this.cs && !(this.retryAt && Date.now() < this.retryAt)) {
          if (isSpec) await this.connectCluster({ spectator: true });
          else if (psSid && this.address && !finishedSid(psSid)) await this.connectCluster({ sid: psSid });
        }
      } else if (this.sid && this.address && !this.cs && !(this.retryAt && Date.now() < this.retryAt) && !finishedSid(this.sid) && (this.hr.phase === 'lobby' || this.hr.phase === 'closed' || this.hr.phase === 'verify' || this.hr.phase === 'hunt')) await this.connectCluster();   // t2497 v7: verify
    } catch (e) { this.pollFails++; this.tr('!', String(e && e.message || e).slice(0, 80)); /* node blip: keep the view, retry */ }
    this._inLoop = false;
    if (!this.closed) { clearTimeout(this.timer); this.timer = setTimeout(() => this.loop(), this.pollDelay(this.live ? Math.max(this.pollMs, 5000) : this.pollMs)); }   // t2283: keep a slow poll in the hunt for stats
    try { this.refundCheck(); } catch {}
  }
  pollDelay(base) { const d = Math.min(15000, base * 2 ** Math.min(this.pollFails || 0, 3)); return Math.round(d * (0.8 + 0.4 * this.rand())); }   // t2655 B: +-20% jitter, backoff while the room read fails
  syncHints() {   // seat count + the node's own spread hint steer the reconnect spread of the ClusterSocket
    const h = this.hr || {}, c = h.cluster || {}; this.seatsHint = Number(c.seats || (h.capacity && h.capacity.paidSeats) || 0) || 0;
    if (this.cs) { this.cs.setSeatsHint(this.seatsHint); const sp = Number(c.connectSpreadMs != null ? c.connectSpreadMs : c.spreadMs); this.cs.spreadHintMs = Number.isFinite(sp) && sp >= 0 ? sp : null; }
  }
  hub() {
    const h = this.hr, ph = PHASE[h.phase] || 'idle', lobby = ph === 'lobby';
    this.deliver({ t: 'welcome', hub: true, cluster: true, epoch: 'hub-' + this.ref, connectionRef: this.ref, volleyPlan: { start: 0, counts: null }, serverTime: Date.now(),
      session: h.session || null, phase: ph, leftMs: h.leftMs || 0, pool: null, bank: null, you: null, peers: [], treasures: [], roamers: null,
      rules: liveRules(this.C, this.cfg), capacity: h.capacity || null, nextCapacity: null, youNeedTicket: lobby && !this.seatOk(), stats: null });
    if (!h.cluster || !h.cluster.sid) this.note('wait');
  }
  key() { return this._key ||= gameKey(this.address, { store: this.keyStore }); }   // t2804: scopeTo() drops it with the address
  // t2804: every per-wallet field of this bridge belongs to ONE address; a different address starts clean (game key, paid seat, payloads, seat flags, the node socket)
  scopeTo(addr) {
    if (!addr || addr === this.address) return;
    const first = !this.address, old = this.cs; this.address = addr;
    if (first) return;
    this._key = null; this.paid = null; this.tkPend = null; this.lgPend = null; this.seated = false; this.seatConfirmed = null; this.lobbyPaid = null; this.seatSid = null;
    this.live = false; this.csTok = null; this.cs = null; try { old && old.close(); } catch {}
  }
  // t2804: bank hook player row of THIS wallet: true / false / null (not readable). Only `true` is remembered, per address.
  regOf(address, fresh) {
    if (typeof this.regCheck === 'function') return this.regCheck(address, fresh);
    return (this.regStore ||= createPlayerReg({ fetchImpl: (...a) => this.fetchImpl(...a), rpcs: this.cfg && this.cfg.rpcs, ns: this.cfg && this.cfg.bankNs, pool: POOL })).check(address, { fresh });
  }
  // t2655: node verdict first (cluster.gate is primary); then this tab's evidence, re-checked by a deduped probe (probeLeader) so a fixed leader re-opens sales by itself.
  async saleGateNow() {
    const store = this.leaderHealth || LEADER_HEALTH, now = Date.now(), c = (this.hr && this.hr.cluster) || {};
    const g = saleGate(this.hr, { now, bad: null }); if (!g.ok) return g;
    const bad = leaderUnreachable(now, store), urls = [...new Set([bad && bad.url, ...(g.viaGate ? [] : [c.nextLeaderUrl, c.leaderUrl])].filter(u => typeof u === 'string' && /^wss:\/\//.test(u)))];   // a node gate that says ok needs no probe of the published URLs
    for (const u of urls) {
      const ok = await probeLeader(u, { WebSocketImpl: this.WebSocketImpl, ms: this.probeMs || 5000, leaderHealth: store, storage: this.probeStorage, BroadcastChannel: this.probeBC, state: this.probeState, rand: this.rand });
      if (ok) { if (bad && bad.url === u) markLeaderOk(u, store); } else return { ok: false, code: 'leader-unreachable', reason: 'probe', url: u };
    }
    return { ok: true, viaGate: g.viaGate };
  }
  // t2655 B: how long this tab waits before asking again: base x 1.6^n (cap 60 s) with +-25% jitter; the node's retryAfterMs is honoured (+0..25%)
  gateRetry(g) {
    this.gateDenies = (this.gateDenies || 0) + 1; const base = this.gateRetryBaseMs || 10000, cap = this.gateRetryCapMs || 60000;
    let d = Math.min(cap, base * 1.6 ** (this.gateDenies - 1)) * (0.75 + 0.5 * this.rand()); const ra = Number(g && g.retryAfterMs) || 0;
    if (ra > 0) d = Math.max(d, Math.min(120000, ra) * (1 + 0.25 * this.rand()));
    return Math.round(Math.max(5000, d));
  }
  nodeUrls() {
    const play = b => String(b).replace(/^http/, 'ws').replace(/\/$/, '') + (/\/play$/.test(String(b).replace(/\/$/, '')) ? '' : '/play');
    const raw = (this.nodes() || []).map(play), c = (this.hr && this.hr.cluster) || {}, out = [];
    if (c.nextLeaderUrl && /^wss:\/\//.test(c.nextLeaderUrl)) out.push(c.nextLeaderUrl);   // t2655 C: next hunt's public leader first
    for (const u of (c.lead && c.lead.publicUrls) || []) if (u && /^wss:\/\//.test(u)) out.push(u);
    for (const u of raw) if (!out.includes(u)) out.push(u);
    return out;
  }
  async connectCluster(opts = {}) {
    const spectator = !!opts.spectator;
    let key = null;
    if (!spectator) { try { key = await this.key(); } catch { this.note('noKey', 'red'); return; } }
    const urls = this.nodeUrls();
    if (this.ps && this.ps.leaderUrl && /^wss:\/\//.test(this.ps.leaderUrl) && !urls.includes(this.ps.leaderUrl)) urls.unshift(this.ps.leaderUrl);
    if (!urls.length) return;
    const sid = spectator ? 0 : (opts.sid || this.seatSid || this.sid);
    const tok = this.csTok = {};   // statuses fire inside the constructor too (before 'cs' exists) -> match by token
    const cs = this.cs = new ClusterSocket({ nodes: urls, address: this.address || 'spectator', key, sid, spectator, WebSocketImpl: this.WebSocketImpl,
      onStatus: (s, info) => { if (tok === this.csTok) this.onStatus(s, info); }, onControl: () => {}, seatsHint: this.seatsHint, rnd: this.rand });
    cs.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (typeof m.session === 'string' && this.sid && !/^S\d+$/.test(m.session)) m = { ...m, session: 'S' + this.sid };   // t2631: the node core names the hunt <seed>#N, the hub S<sid>: one name (hunt #114 dropped the v7 revoke hold on this mismatch)
      if (m.t === 'welcome') { m = this.completeWelcome(m); this.wRef = m.connectionRef; this.wSes = m.session; this.considerSeat(m); }
      else if (m.t === 'ps-welcome') { this.wRef = m.connectionRef || this.ref; this.wSes = m.sid != null ? 'S' + m.sid : (m.session || 'ps'); }
      else if (m.t === 'fire-rejected') m = { connectionRef: this.wRef, round: this.wSes, ...m };
      if (m.t === 'session-end') this.endSeen = this.seatSid || this.sid;   // t2497 v7: a real end was delivered -> never a synthetic one   // t2283: node fire-rejected has no ref/round -> main.js would ignore the resync
      this.deliver(m); };
  }
  onStatus(s, info) {
    const cs = this.cs; this.tr('#', s);
    if (s === 'lobby' || s === 'live') this.seatSid = this.seatSid || this.sid;   // t2283 auto-open: remember which sid the seat belongs to
    if (s === 'lobby') { this.considerSeat(info || {}); this.considerLobby(info || {}); return; }   // t2655 C: lobby presence is not a _join; t2704u: but it IS a paid pending seat
    if (s === 'reconnecting' && this.live) { this.switching = true; this.note('switching'); return; }   // t2360c: HUD note while the hunt link switches node (world keeps moving locally)
    if (s === 'live') { this.considerSeat(info || {}); if (this.switching) { this.switching = false; this.note('live', 'grn'); } if (!this.live) { this.live = true; this.note('live', 'grn'); } return; }
    if (s === 'closed') { this.csTok = null; this.cs = null; if (this.live && !this.closed) { this.live = false; this.seated = false; clearTimeout(this.timer); this.timer = setTimeout(() => this.loop(), this.pollMs); } return; }   // socket gone: reconnect / back to the hub view
    if (s === 'leader-unreachable') { this.note('leaderDown', 'red'); return; }   // t2655
    if (s === 'auth-failed' && this.live) { this.authFailLive = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.loop(), 300); }   // t2497 v7: check the room at once
    if (s === 'auth-failed') { this.seated = false; if (this.lobbyPaid && this.lobbyPaid.src !== 'ledger') this.lobbyPaid = null; this.csTok = null; this.cs = null; try { cs && cs.close(); } catch {} this.retryAt = Date.now() + 15000; return; }
  }
  completeWelcome(m) {
    const h = this.hr || {}, sid = this.sid;
    const cst = clusterStats(h).stats;   // t2283: nodes send no stats in the hunt -> HUD bank row from the hunt-room ledger view
    return { ...m, ...(cst && !m.stats ? { stats: cst } : {}), rules: { ...liveRules(this.C, this.cfg), ...(m.rules && Number.isFinite(Number(m.rules.verifyMs)) && Number(m.rules.verifyMs) > 0 ? { verifyMs: Number(m.rules.verifyMs) } : {}) }, capacity: h.capacity || null, nextCapacity: null, youNeedTicket: false, bank: null,   // t2497 v7: keep the node's verify window
      session: m.session || (sid ? 'S' + sid : null), connectionRef: m.connectionRef || this.ref, volleyPlan: m.volleyPlan || { start: 0, counts: null },
      you: m.you ? { role: 'hunter', ...m.you, address: m.you.address || this.address } : m.you };
  }
  async ticket(m) {
    if (m && m.address && m.address !== this.address) this.scopeTo(m.address);   // t2804: the request names the signed-in wallet; a different one starts clean
    if (!this.hr) this.hr = await this.room();
    const ps = await this.persistentInfo();
    if (ps) { this.ps = ps; try { globalThis.__shPersistent = ps; } catch {} }
    const psOn = !!(this.ps && this.ps.enabled);
    // already seated (page reloaded into the room seed after paying, or the hunt started while the seat was being confirmed) -> admitted
    if (!psOn && this.seatOk()) { this.deliver({ t: 'ticket-ok', kind: 'ticket', session: 'S' + this.sid, address: this.address, role: 'pending' }); return; }   // t2704u: paid pending seat counts
    if (psOn) {
      if (this.ps.quorumOk === false) {
        const g = this.ps.gate || { ok: false, code: 'no-quorum' };
        const gk = saleGate.CODES.has(g.code) ? g.code : 'no-quorum';
        this.note(gk, 'red'); this.tr('#', 'ps-gate ' + gk);
        this.deliver({ t: 'ticket-denied', code: gk, kind: 'ticket', reason: tr(gk), retryMs: this.gateRetry(g), gateCode: gk });
        return;
      }
      if (!this.ps.salesSid) {
        this.deliver({ t: 'ticket-denied', code: 'sales-closed', kind: 'ticket', reason: 'Preparing ticket session, retrying…', retryMs: 5000 });
        return;
      }
      this.gateDenies = 0;
    } else {
      if (this.sid && this.address && (this.hr.phase === 'closed' || this.hr.phase === 'verify' || this.hr.phase === 'hunt')) { const ok = await this.waitSeat(12000);   /* t2497 v7: verify */ if (ok) { this.deliver({ t: 'ticket-ok', kind: 'ticket', session: 'S' + this.sid, address: this.address, role: 'pending' }); return; } }
      if (this.hr.phase !== 'lobby' || !this.sid || (this.hr.capacity && this.hr.capacity.full)) { this.deliver({ t: 'ticket-denied', code: 'sales-closed', kind: 'ticket' }); return; }
      { const gate = await this.saleGateNow(); if (!gate.ok) { const gk = saleGate.CODES.has(gate.code) ? gate.code : 'leaderDown'; this.note(gk, 'red'); this.tr('#', 'gate ' + gate.code + ' ' + (gate.reason || '')); this.deliver({ t: 'ticket-denied', code: gate.code || 'leader-unreachable', kind: 'ticket', reason: (gate.code === 'playable' && gate.reason) ? gate.reason : tr(gk), retryMs: this.gateRetry(gate), gateCode: gate.gateCode || gate.code, ...(gate.retryAfterMs ? { retryAfterMs: gate.retryAfterMs } : {}) }); return; } this.gateDenies = 0; }   // t2655: no QR while the leader is unreachable (B: jittered exponential re-check)
      if (this.hr.cluster && this.hr.cluster.sellable === false) { this.deliver({ t: 'ticket-denied', code: 'sales-closed', kind: 'ticket', reason: String(this.hr.cluster.windowReason || '') }); return; }   // t2497 v7 [window]: node says not sellable -> no Xaman payload
    }
    if (!this.address) { this.deliver({ t: 'ticket-denied', reason: tr('noXaman'), kind: 'ticket' }); return; }
    if (!(crewFlag() || {}).address || crewFlag().address !== this.address) { this.deliver({ t: 'ticket-denied', code: 'crew-only', reason: tr('crewOnly'), kind: 'ticket' }); return; }   // t2283: sh-ticketpay would answer 400 'bad request'
    {   // t2804: the bank hook accepts a ticket only from a registered wallet (player row P+account). Missing row -> the LOGIN payment first, never a ticket that the ledger would reject
      const rg = await this.regOf(this.address, false);
      if (rg === null) { this.deliver({ t: 'ticket-denied', code: 'reg-unknown', kind: 'ticket', reason: tr('regUnknown') }); return; }
      if (rg === false) { if (await this.login(m)) return this.ticket({ ...m, refresh: true, step2: true }); return; }
    }
    let key; try { key = await this.key(); } catch { this.deliver({ t: 'ticket-denied', reason: tr('noKey'), kind: 'ticket' }); return; }
    const sid = psOn ? this.ps.salesSid : this.sid, drops = String(this.cfg.ticketDrops || '10000000'), session = 'S' + sid;
    if (this.tkPend && this.tkPend.sid === sid && Date.now() - this.tkPend.at < 300000 && !m.refresh) { if (this.tkPend.offer) this.deliver(this.tkPend.offer); return; }   // t2714u: one payload per sid
    const tk = this.tkPend = { sid, at: Date.now(), offer: null };
    const txjson = ticketTxjson({ sid, pubHex: key.pubHex, pool: POOL, priceDrops: drops, account: this.address });
    // t2131: the Xaman app accepts payload creation from its backend only (403/630 on /jwt/payload) -> server-side payload (sh-ticketpay)
    const TP = this.cfg.ticketPayUrl || '/api/xaman-pay/ticket', fx = this.fetchImpl || fetch;
    let c; try { const pr = await fx(TP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid, pub: key.pubHex, account: this.address }) }); c = await pr.json(); if (!pr.ok || !c.uuid) throw new Error(c && c.error || ('HTTP ' + pr.status)); }
    catch (e) { if (this.tkPend === tk) this.tkPend = null; this.deliver({ t: 'ticket-denied', kind: 'ticket', reason: 'Xaman payload: ' + String(e && e.message || e) }); return; }
    const link = c.next && c.next.always || '';
    tk.offer = { t: 'ticket-offer', kind: 'ticket', step: m.step2 ? 2 : 0, uuid: c.uuid, qr: c.refs && c.refs.qr_png || null, web: link, deeplink: link, pushed: !!c.pushed, xah: Number(drops) / 1e6, drops, session, payer: this.address };
    this.deliver(tk.offer);
    let r = null; const t0 = Date.now();
    let gated = false;
    while (Date.now() - t0 < 330000) { await new Promise(z => setTimeout(z, 2000)); if (!gated && !saleGate(this.hr).ok) { const g2 = saleGate(this.hr); gated = true; const gk = saleGate.CODES.has(g2.code) ? g2.code : 'leaderDown'; this.note(gk, 'red'); this.deliver({ t: 'ticket-denied', code: g2.code || 'leader-unreachable', kind: 'ticket', uuid: c.uuid, reason: (g2.code === 'playable' && g2.reason) ? g2.reason : tr(gk), retryMs: this.gateRetry(g2), gateCode: g2.gateCode || g2.code }); } try { const q = await (await fx(TP + '/' + c.uuid)).json(); if (q.resolved || q.expired || q.cancelled) { r = q; break; } } catch {} }
    if (this.tkPend === tk) this.tkPend = null; else if (!(r && r.signed === true)) return;   // superseded by a refreshed QR: the old payload ends silently
    if (r && r.cancelled && !r.expired) return this.deliver({ t: 'ticket-cancelled', uuid: c.uuid, kind: 'ticket', why: 'declined' });   // t2805: cancelled in Xaman = the player declined
    if (!r || r.expired) return this.deliver({ t: 'ticket-cancelled', uuid: c.uuid, kind: 'ticket', why: 'expired' });
    if (r.signed !== true) return this.deliver({ t: 'ticket-rejected', uuid: c.uuid, kind: 'ticket', why: 'declined' });
    { const bad = ledgerFail(r.dispatched); if (bad) return this.deliver({ t: 'ticket-denied', code: 'ledger-rejected', kind: 'ticket', uuid: c.uuid, reason: tr('ledgerRejected') + ' (' + bad + ').' }); }   // t2804: Xaman reports the ledger result (e.g. tecHOOK_REJECTED): no "waiting for a seat"
    const txid = r.txid || null;
    this.note('paid', 'grn'); this.tr('~', 'paid');
    this.paid = { address: this.address, sid, txid: r.txid || null, xah: Number(drops) / 1e6, at: Date.now(), joined: !!(this.seated || this.live) }; this.savePaid();   // t2655 B
    const ok = await this.waitSeat(0, { txid, sid, drops });   // t2704u: lobby auth OR own validated tx (backoff)
    if (ok) { if (psOn) { this.seatSid = sid; if (!this.cs) void this.connectCluster({ sid }); } this.deliver({ t: 'ticket-ok', kind: 'ticket', txid, session, address: this.address, role: 'pending' }); }
    else this.deliver({ t: 'ticket-denied', kind: 'ticket', reason: tr('seatTimeout'), uuid: c.uuid });
  }
  // t2804: the LOGIN payment (1 drop, DestinationTag kind 5; the bank hook returns the drop) registers this wallet. Resolves true only when the bank row exists on the validated ledger.
  async login(m) {
    const address = this.address, TP = this.cfg.ticketPayUrl || '/api/xaman-pay/ticket', fx = this.fetchImpl || fetch, nap = ms => new Promise(z => setTimeout(z, ms));
    if (this.lgPend && this.lgPend.address === address && Date.now() - this.lgPend.at < 300000 && !(m && m.refresh)) { if (this.lgPend.offer) this.deliver(this.lgPend.offer); return false; }
    const lg = this.lgPend = { address, at: Date.now(), offer: null };
    let c; try { const pr = await fx(TP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'login', account: address }) }); c = await pr.json(); if (!pr.ok || !c.uuid) throw new Error(c && c.error || ('HTTP ' + pr.status)); }
    catch (e) { if (this.lgPend === lg) this.lgPend = null; this.deliver({ t: 'ticket-denied', kind: 'ticket', reason: 'Xaman payload: ' + String(e && e.message || e) }); return false; }
    const link = c.next && c.next.always || '';
    lg.offer = { t: 'ticket-offer', kind: 'ticket', login: true, intro: true, step: 1, title: tr('regTitle'), text: tr('regText'), uuid: c.uuid, qr: c.refs && c.refs.qr_png || null, web: link, deeplink: link, pushed: !!c.pushed, xah: null, drops: '1', session: this.sid ? 'S' + this.sid : null, payer: address };
    this.deliver(lg.offer);
    let r = null; const t0 = Date.now();
    while (Date.now() - t0 < 330000) { await nap(this.loginPollMs || 2000); if (this.lgPend !== lg || this.address !== address) return false; try { const q = await (await fx(TP + '/' + c.uuid)).json(); if (q.resolved || q.expired || q.cancelled) { r = q; break; } } catch {} }
    if (this.lgPend === lg) this.lgPend = null; else return false;
    if (r && r.cancelled && !r.expired) { this.deliver({ t: 'ticket-cancelled', uuid: c.uuid, kind: 'ticket', why: 'declined' }); return false; }
    if (!r || r.expired) { this.deliver({ t: 'ticket-cancelled', uuid: c.uuid, kind: 'ticket', why: 'expired' }); return false; }
    if (r.signed !== true) { this.deliver({ t: 'ticket-rejected', uuid: c.uuid, kind: 'ticket', why: 'declined' }); return false; }
    { const bad = ledgerFail(r.dispatched); if (bad) { this.deliver({ t: 'ticket-denied', code: 'ledger-rejected', kind: 'ticket', uuid: c.uuid, reason: tr('ledgerRejected') + ' (' + bad + ').' }); return false; } }
    const t1 = Date.now();
    while (Date.now() - t1 < (this.regWaitMs || 90000)) { if (this.address !== address) return false; if (await this.regOf(address, true) === true) return true; await nap(this.regPollMs || 2500); }
    this.deliver({ t: 'ticket-denied', code: 'reg-timeout', kind: 'ticket', uuid: c.uuid, reason: tr('regTimeout') }); return false;
  }
  // t2655 B: per-player refund notice. A paid seat whose hunt ended without this wallet ever being welcomed gets a clear message (amount, SID, tx hash):
  //   node row first (cluster.refunds[]), else the public ledger (like t2640 hunt-settle: pool -> wallet payment after the hunt's R). Jittered backoff, <= 14 reads, one watch per tab.
  considerSeat(m) {   // t2655 C: confirm THIS wallet only from you.address (primary) or seat.joined (secondary)
    const yc = youMatches(m && m.you, this.address, this.sid, m && m.seat);
    if (yc === true) {
      this.seatConfirmed = true;
      if (!this.seated) { this.seated = true; this.onSeat && this.onSeat(); }
      if (this.paid && this.paid.sid === this.sid && !this.paid.joined) { this.paid.joined = true; this.savePaid(); }
    } else if (yc === false) this.seatConfirmed = false;
    else if (this.seatConfirmed == null) this.seatConfirmed = null;
  }
  savePaid() { try { sessionStorage.setItem('sh.paidSeat.v1', JSON.stringify(this.paid)); } catch {} }
  loadPaid() { try { const v = JSON.parse(sessionStorage.getItem('sh.paidSeat.v1') || 'null'); if (v && v.address === this.address && Date.now() - v.at < 3600000) return v; } catch {} return null; }
  refundCheck() {
    if (this.closed || this._refundBusy || !this.address) return; const p = this.paid || (this.paid = this.loadPaid()); if (!p || p.done || p.joined || !p.sid) return;
    const h = this.hr || {}; const over = (this.sid && this.sid !== p.sid) || h.phase === 'idle'; if (!over) return;
    this._refundBusy = true; this.refundWatch(p).catch(() => {}).finally(() => { this._refundBusy = false; });
  }
  async refundWatch(p) {
    let last = '', none = 0;
    for (let i = 0; i < (this.refundReads || 14) && !this.closed && !p.done; i++) {
      let n = findNodeRefund(this.hr, this.address, p.sid);
      const ticket = p.xah != null ? Number(p.xah) : 10, isTicket = x => Number.isFinite(x) && Math.abs(x - ticket) < 1e-6;
      if (!n || n.state !== 'paid' || !n.txHash) { try { const L = await (this.ledgerFn || fetchHuntSettlement)({ sid: p.sid, address: this.address, fetchImpl: this.ledgerFetch || globalThis.fetch });
        if (L && L.settled && L.payoutXah > 0 && isTicket(L.payoutXah)) {   // t2655 C: ledger refund looks like a normal R PAY row — only label it a refund if this seat never joined AND the amount is the ticket
          if (!n) n = { sid: p.sid, amountXah: L.payoutXah, txHash: L.payoutTxid || '', state: 'paid', source: 'ledger', reason: 'no-join' };
          else if (!n.txHash) n = { ...n, amountXah: n.amountXah != null ? n.amountXah : L.payoutXah, txHash: L.payoutTxid || '', state: n.state === 'pending' ? 'paid' : n.state, source: n.source || 'ledger' };
        } else if (L && L.settled) { none++; if (!n && none >= 3) n = { sid: p.sid, amountXah: p.xah, txHash: '', state: 'none', source: 'ledger', rTx: L.rTxid || '' }; } } catch {} }
      if (!n && i >= 1) n = { sid: p.sid, amountXah: p.xah, txHash: '', state: 'pending', source: 'client' };
      if (n) { const k = n.state + '|' + n.txHash; if (k !== last) { last = k; this.deliver({ t: 'refund-notice', sid: n.sid, state: n.state, amountXah: n.amountXah != null ? n.amountXah : p.xah, txHash: n.txHash || '', ticketTx: p.txid || '', source: n.source, reason: n.reason || '' }); } if (n.state === 'paid') { p.done = 1; this.savePaid(); return; } }
      await new Promise(z => setTimeout(z, Math.round(Math.min(60000, (this.refundBaseMs || 4000) * 1.5 ** i) * (0.7 + 0.6 * this.rand()))));
    }
    if (!p.done && !this.closed && !last.startsWith('none')) this.deliver({ t: 'refund-notice', sid: p.sid, state: 'none', amountXah: p.xah, txHash: '', ticketTx: p.txid || '', source: 'client', reason: 'not-found' });   // no refund seen after the whole watch: say so honestly, with the ticket tx
  }
  // t2704u: a PAID pending seat (lobby / verify) is not a joined seat. seatOk() = joined (seated / live) OR a node-/ledger-proven paid seat of THIS wallet in THIS sid.
  // seated / seatConfirmed / paid.joined stay on you.address / seat.joined only (refund labels).
  lobbyOk() { const p = this.lobbyPaid; return !!(p && (!this.sid || p.sid === this.sid)); }
  seatOk() { return !!(this.seated || this.live || this.lobbyOk()); }
  markLobbyPaid(src, sid) {
    sid = Number(sid) || this.sid; if (!sid || (this.sid && sid !== this.sid)) return false;
    if (this.lobbyPaid && this.lobbyPaid.sid === sid) return true;
    this.lobbyPaid = { sid, src, at: Date.now() }; this.tr('~', 'lobby-paid ' + src);
    try { this.onSeat && this.onSeat(); } catch {} return true;
  }
  considerLobby(m) { const r = lobbySeatFromMsg(m, { address: this.address, sid: this.sid }); if (r.ok) this.markLobbyPaid(r.src, m.sid); }
  // own ticket tx on the public ledger. Reads: ~5 s, then x1.6 (cap 12 s) with +-30% jitter, <= 7 per buyer, only until the seat is proven by the lobby auth.
  ledgerWatch(o, stopped) {
    const max = this.ledgerReads || 7; let n = 0, tm = null;
    const rd = this.txFn || (hash => xahauRpc('tx', { transaction: hash, binary: false }, (...a) => globalThis.fetch(...a)));
    const step = async () => {
      if (stopped() || this.closed) return; let again = true;
      try {
        const key = await this.key(), r = await rd(o.txid), v = ticketTxMatches(r, { address: this.address, sid: o.sid, pubHex: key.pubHex, drops: String(o.drops || '10000000') });
        this.tr('~', 'ledger ' + (v.ok ? 'ok' : v.why));
        if (v.ok) { again = false; if (!stopped()) this.markLobbyPaid('ledger', o.sid); }
        else if (v.why !== 'not-validated' && v.why !== 'no-tx') again = false;   // a validated tx that is not this wallet's ticket never becomes one
      } catch { /* rpc blip: retry */ }
      n++; if (again && n < max && !stopped() && !this.closed) { tm = setTimeout(step, ledgerSchedule(n, this.rand, this.ledgerSched)); this._ltm = tm; }
    };
    tm = this._ltm = setTimeout(step, ledgerSchedule(0, this.rand, this.ledgerSched));
    return () => { clearTimeout(tm); clearTimeout(this._ltm); };
  }
  waitSeat(maxMs, o) {
    return new Promise(res => {
      if (this.seatOk()) return res(true);
      const t0 = Date.now(); let done = false, n = 0, stopL = null;
      const fin = v => { if (done) return; done = true; this.onSeat = null; if (stopL) stopL(); res(v); };
      this.onSeat = () => { if (this.seatOk()) fin(true); };
      if (o && o.txid && o.sid) stopL = this.ledgerWatch(o, () => done);
      const tick = async () => {
        if (done) return; if (this.seatOk()) return fin(true); if (Date.now() - t0 > (maxMs || this.seatWaitMs)) return fin(false);
        this.tr('~', 'seat?' + (this.cs ? 'cs' : 'none')); if (!this.cs) { this.retryAt = 0; try { this.hr = await this.room(); await this.connectCluster(); } catch {} }
        n++; setTimeout(tick, Math.round(Math.min(10000, 2000 * 1.4 ** n) * (0.8 + 0.4 * this.rand())));   // t2704u: backoff (was a flat 2 s x N buyers)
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
    root.fetch = async (u, o) => { const t0 = Date.now(); const r = await f0(u, o); try { const s = typeof u === 'string' ? u : (u && u.url) || '';
      if (/^(https?:\/\/[^/]+)?\/api\/hunt-room(\?|$)/.test(s) && r.ok) { const j = await r.clone().json(); try { FLOW.room(j, { rttMs: Date.now() - t0 }); } catch {} let k = fixRoom(j);   // t2714u: node facts -> the one flow
        // t2133: nodes' hunt-room has no per-player seat flags; a bridge whose game key is seated (cluster socket lobby/live) -> paidSeat/paidHunter
        api.bridges = api.bridges.filter(x => !x.closed); const b = api.bridges.find(x => !x.closed && (x.seated || x.live || x.lobbyOk())); if (b && k && k.session && b.sid && k.session === 'S' + b.sid && !finishedSid(b.sid))   /* t2560 bug2c: a closed bridge of an ended hunt or a room with no session is never a paid seat */ { k = { ...k, paidSeat: true, paidHunter: true, resumable: true }; try { FLOW.paid(b.sid, b.lobbyOk() ? 'lobby-paid' : 'seat'); } catch {} }
        k = clusterStats(k);
        if (k && k.phase === 'closed') k = { ...k, phase: 'verify' };   // t2370: main.js reads the verify window as 'verify' (hub bar / ticket modal), same as the bridge's PHASE map
        if (k !== j) return new Response(JSON.stringify(k), { status: r.status, headers: r.headers }); } } catch {} return r; };
  } catch {}
  root.SH_CLUSTER = api; return api;
}
