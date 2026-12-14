// t1123u: «Статистика сервера и аналитика» — bounded server-side analytics (read-only admin view).
// Passive O(1) counters + 15 s sampling + batched atomic async persistence. No raw packet logging,
// no IP/UA/sid/userToken/signatures/payloads. Any failure here is swallowed: gameplay never blocks on it.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';

// Exact private scope. NOT configurable from env/query/client. Does not grant any gameplay/NFT/sign-in rights.
export const ANALYTICS_ADMINS = Object.freeze(['rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto']);
const ADMIN_SET = new Set(ANALYTICS_ADMINS);
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
export const isAnalyticsAdmin = a => typeof a === 'string' && ADMIN_SET.has(a);

export const LIMITS = Object.freeze({
  SAMPLE_MS: 15000, SAVE_MS: 60000,
  RAW_CAP: 5760,            // 24 h of 15 s samples
  ROLL_MS: 300000, ROLL_CAP: 2016,   // 7 d of 5 min rollups
  ROUNDS_CAP: 200, ROUND_HUNTERS_CAP: 64,
  EVENTS_CAP: 1000, INCIDENTS_CAP: 2000,
  SUSPECTS_CAP: 500, SUSPECT_TIMELINE_CAP: 40, SUSPECT_REASONS_CAP: 24, SUSPECT_SESSIONS_CAP: 20,
  ECON_DAYS_CAP: 60, DISK_BUDGET: 6 * 1024 * 1024, RESPONSE_CAP: 512 * 1024,
  SERIES_POINTS: 360, PAGE_MAX: 100, TEXT_MAX: 160, QUERY_CACHE_MS: 5000,
});
export const PERIODS = Object.freeze({ '1h': 3600e3, '6h': 6 * 3600e3, '24h': 24 * 3600e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3 });
const RTT_BUCKETS = [5, 10, 20, 35, 50, 75, 100, 150, 200, 300, 500, 1000, 2000, Infinity];
const FPS_BUCKETS = [10, 15, 20, 25, 30, 40, 50, 58, 75, 100, 144, Infinity];
const SERIES_KEYS = ['on', 'h', 's', 'paid', 'cpu', 'rss', 'heap', 'elP50', 'elP99', 'elMax', 'wsIn', 'wsOut', 'kbIn', 'kbOut', 'rttP95', 'fpsP50', 'guards', 'bullets', 'risk'];
const PEAK_KEYS = new Set(['on', 'h', 'elP99', 'elMax', 'rttP95', 'cpu', 'risk']);
const PHASES = new Set(['idle', 'lobby', 'verify', 'hunt', 'extract', 'end']);
const ROW_KEYS = ['t', 'phase', ...SERIES_KEYS, 'conn', 'closes', 'errors'];
const packRows = rows => rows.map(p => ROW_KEYS.map(k => p[k] ?? null));
const unpackRows = rows => (Array.isArray(rows) ? rows : []).map(r => Array.isArray(r) ? Object.fromEntries(ROW_KEYS.map((k, i) => [k, r[i] ?? null])) : r);

// Strip control/bidi chars and bound length. UI renders with textContent only; this is defence in depth.
export function cleanText(s, max = LIMITS.TEXT_MAX) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
const code = s => cleanText(s, 48).replace(/[^\w.:-]/g, '-') || 'unknown';
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
const drops = v => { const n = num(v); return n != null && n >= 0 && Number.isSafeInteger(Math.round(n)) ? Math.round(n) : null; };
const coins = v => { const n = num(v); return n != null && n >= 0 && n < 1e12 ? n : 0; };
const sess = v => (typeof v === 'string' && v) ? cleanText(v, 80) : null;
const r1 = v => v == null ? null : Math.round(v * 10) / 10;
// Calendar days are Europe/Kyiv (user's zone, DST-aware via ICU), never UTC.
export const ECON_TZ = 'Europe/Kyiv';
const kyivDayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: ECON_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export const kyivDay = t => kyivDayFmt.format(new Date(t));   // 'YYYY-MM-DD' of the Kyiv calendar day
const dayKey = kyivDay;
const push = (arr, item, cap) => { arr.push(item); if (arr.length > cap) arr.splice(0, arr.length - cap); };

// Plain-Russian explanation of anti-bot evidence (t1122 contract units). Never says "bot"/"proven".
const fmtN = v => v == null ? null : (Math.round(v * 100) / 100).toLocaleString('ru-RU');
export const REASONS = Object.freeze({
  'movement-envelope': { title: 'Перемещение дальше допустимого', unit: 'ед. пути', hint: 'Сдвиг корабля между сообщениями больше, чем позволяет скорость корпуса за прошедшее время (с запасом на лаг). Бывает и при сильных сетевых задержках.' },
  'invalid-position': { title: 'Недопустимые координаты', hint: 'Клиент прислал позицию вне сектора или нечисловые значения. Сообщение отброшено.' },
  'connection-epoch': { title: 'Сообщение от другого подключения', kind: 'bool', obsLabel: 'ключ подключения совпал', hint: 'Пакет пришёл с ключом старого или чужого подключения (например, после переподключения).' },
  'invalid-sequence': { title: 'Неверный номер сообщения', hint: 'Нет порядкового номера или он некорректен. Сообщение отброшено.' },
  'replayed-sequence': { title: 'Повтор старого сообщения', obsLabel: 'номер', allowLabel: 'нужен номер от', hint: 'Пришло сообщение с уже использованным номером — похоже на повтор записанного трафика или сбой сети.' },
  'message-rate': { title: 'Слишком много сообщений', obsLabel: 'остаток квоты', allowLabel: 'нужно не меньше', hint: 'Клиент шлёт пакеты чаще разрешённого лимита; лишние отброшены. Значение — остаток квоты, а не запросы в секунду.' },
  'action-rate': { title: 'Слишком частые действия', obsLabel: 'остаток квоты', allowLabel: 'нужно не меньше', hint: 'Выстрелы/лут/выгрузка чаще разрешённого лимита; лишние отброшены. Значение — остаток квоты.' },
  'invalid-fire': { title: 'Недопустимый выстрел', hint: 'Выстрел с некорректным направлением или в момент, когда стрелять нельзя. Урона не было.' },
  legacy: { title: 'Старая клиентская команда боя', kind: 'claim', hint: 'Клиент попытался сам заявить попадание/убийство/гибель. Сервер такие заявки не принимает — бой считает сервер. Частая причина: старая вкладка игры.' },
});
// Values only (column headers say «Было» / «Допустимо»); both sides share one per-reason format; missing → «—».
const DASH = '—';
const VALUE_FORMATS = {
  'movement-envelope': [v => `${fmtN(v)} ед. пути`, v => `до ${fmtN(v)} ед. пути`],
  'replayed-sequence': [v => `№ ${fmtN(v)}`, v => `№ ${fmtN(v)} и выше`],
  'message-rate': [v => `остаток квоты ${fmtN(v)}`, v => `остаток квоты от ${fmtN(v)}`],
  'action-rate': [v => `остаток квоты ${fmtN(v)}`, v => `остаток квоты от ${fmtN(v)}`],
  'connection-epoch': [v => v >= 1 ? 'ключ совпал' : 'ключ не совпал', v => v >= 1 ? 'ключ должен совпадать' : DASH],
  legacy: [v => v >= 1 ? 'заявка отправлена' : 'заявки нет', v => v >= 1 ? 'заявки разрешены' : 'заявки запрещены'],
  // contract sends no numbers for these: show «—» on both sides rather than an unexplained number
  'invalid-position': null, 'invalid-sequence': null, 'invalid-fire': null,
};
export function describeEvidence(code, observed = null, allowed = null) {
  const c = String(code || '');
  const legacy = c.startsWith('legacy-'), key = legacy ? 'legacy' : c;
  const r = REASONS[key];
  const title = r ? (legacy ? `${r.title} «${c.slice(7)}»` : r.title) : 'Прочий сигнал (' + c + ')';
  const f = key in VALUE_FORMATS ? VALUE_FORMATS[key] : [v => fmtN(v), v => fmtN(v)];
  const val = (v, fn) => (fn && typeof v === 'number' && Number.isFinite(v)) ? fn(v) : DASH;
  return { title, observedText: val(observed, f && f[0]), allowedText: val(allowed, f && f[1]), hint: r ? r.hint : 'Сигнал без описания.' };
}
export const ACTION_TEXT = Object.freeze({ 'reject-message': 'сообщение отклонено сервером', rejected: 'отклонено сервером', clamped: 'ограничено сервером', noted: 'только записано', recheck: 'доп. проверка' });

function histogram(buckets) {
  const h = { b: buckets, c: new Array(buckets.length).fill(0), n: 0 };
  h.add = v => { if (!(v >= 0) || !Number.isFinite(v)) return; let i = 0; while (v > buckets[i]) i++; h.c[i]++; h.n++; };
  h.q = q => { if (!h.n) return null; let need = Math.ceil(q * h.n), acc = 0; for (let i = 0; i < h.c.length; i++) { acc += h.c[i]; if (acc >= need) return Number.isFinite(buckets[i]) ? buckets[i] : buckets[i - 1]; } return null; };
  h.reset = () => { h.c.fill(0); h.n = 0; };
  return h;
}
export function tokenBucket(rate, burst, now) { return { n: burst, at: now, rate, burst }; }
export function take(b, now) { b.n = Math.min(b.burst, b.n + Math.max(0, now - b.at) * b.rate / 1000); b.at = now; if (b.n < 1) return false; b.n -= 1; return true; }

// Bucket-average downsample (peaks keep max) — bounded chart payloads.
export function downsample(points, maxPoints = LIMITS.SERIES_POINTS, keys = SERIES_KEYS) {
  if (!Array.isArray(points) || points.length <= maxPoints) return (points || []).slice();
  const out = [], step = points.length / maxPoints;
  for (let i = 0; i < maxPoints; i++) {
    const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)), slice = points.slice(a, b);
    const o = { t: slice[slice.length - 1].t };
    for (const k of keys) {
      const vals = slice.map(p => p[k]).filter(v => typeof v === 'number' && Number.isFinite(v));
      o[k] = vals.length ? r1(PEAK_KEYS.has(k) ? Math.max(...vals) : vals.reduce((x, y) => x + y, 0) / vals.length) : null;
    }
    out.push(o);
  }
  return out;
}

function emptyState(t) {
  return { v: 1, since: t, raw: [], roll: [], rollCur: null, rounds: [], events: [], incidents: [], suspects: {}, econ: {}, econTz: ECON_TZ, totals: { samples: 0 } };
}

export function createServerAnalytics({
  file = null, probe = () => null, now = () => Date.now(), mono = () => performance.now(),
  proc = null, log = () => {}, sampleMs = LIMITS.SAMPLE_MS, saveMs = LIMITS.SAVE_MS, label = 'live',
  limits = {}, fs = { readFile, writeFile, rename, mkdir },
} = {}) {
  const L = { ...LIMITS, ...limits };
  let S = emptyState(now());
  const startedAt = now();
  let dirty = false, timer = null, saveTimer = null, saving = null, lastProbe = null, lastSampleAt = null, lastProc = null;
  let curRound = null;   // reference into S.rounds
  const self = { sampleMs: 0, sampleMaxMs: 0, saveMs: 0, serializeMs: 0, serializeMaxMs: 0, queryMs: 0, queryMaxMs: 0, queries: 0, cacheHits: 0, probeErrors: 0, saveBytes: 0, saves: 0, saveErrors: 0, dropped: 0, ingest: 0, loadState: file ? 'fresh' : 'memory' };
  // per-sample window counters (O(1) increments)
  const win = { wsIn: 0, wsOut: 0, bIn: 0, bOut: 0, connects: 0, closes: 0, errors: 0, at: mono() };
  const rtt = histogram(RTT_BUCKETS), fps = histogram(FPS_BUCKETS);
  const clientBuckets = new Map();   // address -> token bucket (ephemeral, bounded)
  const incidentBuckets = new Map();
  // process metrics (injectable for tests)
  const P = proc || (() => {
    let eld = null; try { eld = monitorEventLoopDelay({ resolution: 20 }); eld.enable(); } catch (_) {}
    let cpu = process.cpuUsage(), at = performance.now();
    return {
      read() {
        const c = process.cpuUsage(cpu), t = performance.now(), dt = Math.max(1, t - at); cpu = process.cpuUsage(); at = t;
        const m = process.memoryUsage();
        const o = { cpu: (c.user + c.system) / 1000 / dt * 100, rss: m.rss / 1048576, heap: m.heapUsed / 1048576,
          elP50: eld ? eld.percentile(50) / 1e6 : null, elP99: eld ? eld.percentile(99) / 1e6 : null, elMax: eld ? eld.max / 1e6 : null, uptime: process.uptime() };
        try { eld && eld.reset(); } catch (_) {}
        return o;
      },
      stop() { try { eld && eld.disable(); } catch (_) {} },
    };
  })();

  const guard = (fn) => (...a) => { try { self.ingest++; return fn(...a); } catch (e) { self.dropped++; return undefined; } };

  // ---------- rounds ----------
  function round(session, t = now()) {
    if (!session) return null;
    if (curRound && curRound.session === session) return curRound;
    let r = null;
    for (let i = S.rounds.length - 1; i >= 0 && i >= S.rounds.length - 5; i--) if (S.rounds[i].session === session) { r = S.rounds[i]; break; }
    if (!r) {
      if (curRound && !curRound.endedAt) { curRound.endedAt = t; curRound.endReason = curRound.endReason || 'superseded'; }
      r = { session, startedAt: t, endedAt: null, endReason: null, phases: {}, joins: 0, leaves: 0, resumes: 0,
        deaths: { pve: 0, pvp: 0 }, kills: { guard: 0, roamer: 0, pvp: 0 }, loot: { collected: 0, unloaded: 0, lost: 0 },
        peakOnline: 0, peakHunters: 0, tickets: 0, refunds: 0, payouts: { ok: 0, queued: 0, failed: 0 }, hunters: [], incidents: 0 };
      push(S.rounds, r, L.ROUNDS_CAP);
    }
    curRound = r; return r;
  }
  function roundHunter(r, address) { if (r && isAddr(address) && r.hunters.length < L.ROUND_HUNTERS_CAP && !r.hunters.includes(address)) r.hunters.push(address); }
  const econ = (t = now()) => {
    const k = dayKey(t);
    let d = S.econ[k];
    if (!d) {
      d = S.econ[k] = { ticketsSigned: 0, ticketsCancelled: 0, ticketsAdmitted: 0, admittedDrops: 0, refundsOk: 0, refundsFailed: 0, refundDrops: 0,
        payoutsOk: 0, payoutsQueued: 0, payoutsFailed: 0, payoutDrops: 0, coinsCollected: 0, coinsUnloaded: 0, coinsLost: 0 };
      const keys = Object.keys(S.econ).sort(); while (keys.length > L.ECON_DAYS_CAP) delete S.econ[keys.shift()];
    }
    return d;
  };

  // ---------- events ----------
  function event(kind, { level = 'info', msg = '', session = null, address = null } = {}) {
    const e = { t: now(), level: level === 'error' || level === 'warn' ? level : 'info', kind: code(kind), msg: cleanText(msg), session: sess(session), address: isAddr(address) ? address : null };
    push(S.events, e, L.EVENTS_CAP); dirty = true; return e;
  }

  // ---------- phase (owner hook: call every clock tick; O(1) when unchanged) ----------
  let lastPhaseKey = '';
  const phase = guard((ph, session) => {
    const key = (ph || '') + '|' + (session || '');
    if (key === lastPhaseKey) return;
    lastPhaseKey = key;
    if (!session || !PHASES.has(ph)) return;
    const r = round(sess(session)); if (!r) return;
    if (r.phases[ph] == null) r.phases[ph] = now();
    if (ph === 'end' && !r.endedAt) r.endedAt = now();
    dirty = true;
  });

  // ---------- structured audit taps (no ip/ua/cid/sid/uuid/userToken/tx kept) ----------
  function ingestAudit(channel, action, d = {}) {
    const t = now(), a = String(action || '');
    if (channel === 'session') {
      if (a === 'session-start') { const r = round(sess(d.session), t); if (r) event('round-start', { session: r.session, msg: d.recycled ? 'recycled' : cleanText(d.why || '', 40) }); }
      else if (a === 'session-end') { const r = round(sess(d.session), t); if (r) { r.endedAt = t; r.endReason = cleanText(d.reason || '', 40) || null; event('round-end', { session: r.session, msg: r.endReason || '' }); } }
      else if (a === 'join') { const r = round(sess(d.session), t); if (r) { r.joins++; if (d.resumed) r.resumes++; if (d.role === 'hunter') roundHunter(r, d.address); r.peakOnline = Math.max(r.peakOnline, num(d.online) || 0); } }
      else if (a === 'leave') { const r = round(sess(d.session), t); if (r) r.leaves++; }
      else if (a === 'join-allowlist-deny' || a === 'join-revoked-sid') event(a, { level: 'warn', address: d.authAddress || d.address });
    } else if (channel === 'ops') {
      const r = d.session ? round(sess(d.session), t) : curRound;
      if (a === 'loot') {
        const k = d.kind, c = coins(d.coins), day = econ(t);
        if (r && (k === 'collected' || k === 'unloaded' || k === 'lost')) r.loot[k] += c;
        if (k === 'collected') day.coinsCollected += c; else if (k === 'unloaded') day.coinsUnloaded += c; else if (k === 'lost') day.coinsLost += c;
      } else if (a === 'ticket-signed') econ(t).ticketsSigned++;
      else if (a === 'ticket-cancel') econ(t).ticketsCancelled++;
      else if (a === 'ticket-admit') { const day = econ(t); day.ticketsAdmitted++; day.admittedDrops += drops(d.drops) || 0; if (r) { r.tickets++; roundHunter(r, d.address); } }
      else if (a === 'ticket-refund') { const day = econ(t); if (d.ok) { day.refundsOk++; day.refundDrops += drops(d.drops) || 0; } else day.refundsFailed++; if (r) r.refunds++; event('ticket-refund', { level: d.ok ? 'info' : 'warn', session: d.session, address: d.address, msg: cleanText(d.why || d.result || '', 60) }); }
      else if (a === 'payout') {
        const day = econ(t);
        if (d.ok) { day.payoutsOk++; day.payoutDrops += drops(d.drops) || 0; if (r) r.payouts.ok++; }
        else if (d.queued) { day.payoutsQueued++; if (r) r.payouts.queued++; }
        else { day.payoutsFailed++; if (r) r.payouts.failed++; event('payout-failed', { level: 'warn', session: d.session, address: d.address, msg: cleanText(d.result || d.why || '', 60) }); }
      }
    } else if (channel === 'auth') {
      if (a === 'signin') event('signin', { address: d.address });
      else if (a === 'signin-denied') event('signin-denied', { level: 'warn', address: d.address, msg: 'allowlist' });
      else if (a === 'revoke' && (num(d.ws) || num(d.sse))) event('session-revoked', { address: d.address, msg: `ws ${num(d.ws) || 0} · sse ${num(d.sse) || 0}` });
      else if (a === 'session-end') event('signout', { address: d.address });
    }
    dirty = true;
  }
  // Wrap an existing audit fn: original always runs first, analytics can never throw into the caller.
  function tap(channel, fn = () => {}) {
    return (action, data = {}) => { let out; try { out = fn(action, data); } finally { try { self.ingest++; ingestAudit(channel, action, data || {}); } catch (_) { self.dropped++; } } return out; };
  }

  // ---------- gameplay hooks (server-authoritative outcomes only) ----------
  const game = guard((type, d = {}) => {
    const r = d.session ? round(sess(d.session)) : curRound; if (!r) return;
    if (type === 'death') { if (d.kind === 'pvp') r.deaths.pvp++; else r.deaths.pve++; if (d.kind === 'pvp') r.kills.pvp++; }
    else if (type === 'guard-kill') r.kills.guard++;
    else if (type === 'roamer-kill') r.kills.roamer++;
    dirty = true;
  });

  // ---------- integrity / suspicion sink (evidence only; never a verdict, never an action here) ----------
  // Accepts the t1122 sink schema {address|null, sessionRef, round, timestamp, reason, observed, allowed, action, softScore}
  // and the older {address, session, code, risk, weight, unit, role} shape. Guests are keyed by the non-secret sessionRef.
  const R_REF = /^conn-[0-9a-f]{6,32}$/;
  const integrity = guard((d = {}) => {
    if (!d || typeof d !== 'object') return;
    const ref = typeof d.sessionRef === 'string' && R_REF.test(d.sessionRef) ? d.sessionRef : null;
    const address = isAddr(d.address) ? d.address : (ref ? 'guest:' + ref : null); if (!address) return;
    const t = now(), c = code(d.reason ?? d.code), risk = num(d.softScore ?? d.risk), w = num(d.weight);
    d = { ...d, session: d.round ?? d.session, action: d.action };
    let s = S.suspects[address];
    if (!s) {
      s = S.suspects[address] = { address, guest: !isAddr(address), firstSeen: t, lastSeen: t, maxRisk: 0, lastRisk: 0, incidents: 0, reasons: {}, sessions: [], refs: [], timeline: [] };
      const keys = Object.keys(S.suspects);
      if (keys.length > L.SUSPECTS_CAP) {   // evict least relevant: lowest maxRisk, then oldest
        let worst = null; for (const k of keys) { const x = S.suspects[k]; if (k !== address && (!worst || x.maxRisk < worst.maxRisk || (x.maxRisk === worst.maxRisk && x.lastSeen < worst.lastSeen))) worst = x; }
        if (worst) delete S.suspects[worst.address];
      }
    }
    if (ref) { s.refs = s.refs || []; if (!s.refs.includes(ref)) push(s.refs, ref, 10); }
    s.lastSeen = t; s.incidents++;
    if (risk != null) { s.lastRisk = r1(risk); s.maxRisk = Math.max(s.maxRisk, r1(risk)); }
    if (s.reasons[c] != null || Object.keys(s.reasons).length < L.SUSPECT_REASONS_CAP) s.reasons[c] = (s.reasons[c] || 0) + 1;
    else s.reasons.other = (s.reasons.other || 0) + 1;
    const session = sess(d.session);
    if (session && !s.sessions.includes(session)) push(s.sessions, session, L.SUSPECT_SESSIONS_CAP);
    const r = session ? round(session) : curRound; if (r) r.incidents++;
    const last = s.timeline[s.timeline.length - 1];
    const observed = num(d.observed), allowed = num(d.allowed);
    if (last && last.code === c && t - last.t < 1000 && last.session === session) {
      last.count = Math.min(99999, last.count + 1); if (risk != null) last.risk = r1(risk);
      if (observed != null && (last.observed == null || observed > last.observed)) last.observed = r1(observed);
    } else {
      push(s.timeline, { t, code: c, count: 1, weight: w == null ? null : r1(w), risk: r1(risk), observed: r1(observed), allowed: r1(allowed),
        unit: d.unit ? cleanText(d.unit, 16) : null, action: d.action ? code(d.action) : 'noted', session, ref, role: d.role === 'hunter' || d.role === 'spectator' ? d.role : null }, L.SUSPECT_TIMELINE_CAP);
      let b = incidentBuckets.get(address);
      if (!b) { b = tokenBucket(2, 10, t); incidentBuckets.set(address, b); if (incidentBuckets.size > L.SUSPECTS_CAP * 2) incidentBuckets.delete(incidentBuckets.keys().next().value); }
      if (take(b, t)) push(S.incidents, { t, address, code: c, risk: r1(risk), action: d.action ? code(d.action) : 'noted', session }, L.INCIDENTS_CAP);
    }
    dirty = true;
  });

  // ---------- network counters (call from WS message/send paths; integer increments only) ----------
  const countWs = (dir, bytes = 0) => { if (dir === 'in') { win.wsIn++; win.bIn += bytes > 0 ? bytes : 0; } else { win.wsOut++; win.bOut += bytes > 0 ? bytes : 0; } };
  const wsConnect = () => { win.connects++; };
  const wsClose = () => { win.closes++; };
  const noteRtt = ms => rtt.add(ms);
  const error = guard((scope, e) => { win.errors++; event('server-error', { level: 'error', msg: code(scope) + ': ' + cleanText(e && e.message || e, 120) }); });
  // Optional client telemetry: untrusted, authenticated by caller, rate-limited here. Never a risk signal.
  function clientReport(address, body = {}) {
    if (!isAddr(address)) return { ok: false, error: 'bad-address' };
    const t = now(); let b = clientBuckets.get(address);
    if (!b) { b = tokenBucket(1 / 20, 1, t); clientBuckets.set(address, b); if (clientBuckets.size > 2000) clientBuckets.delete(clientBuckets.keys().next().value); }
    if (!take(b, t)) return { ok: false, error: 'rate' };
    const f = num(body.fps); if (f != null && f >= 0 && f <= 240) fps.add(f);
    return { ok: true };
  }

  // ---------- sampling ----------
  function sample() {
    const t0 = mono(), t = now();
    try {
      let g = null; try { g = probe(); } catch (e) { win.errors++; self.probeErrors++; }
      const pm = P.read() || {}; lastProc = pm;
      const dt = Math.max(1, t0 - win.at) / 1000;
      let riskMax = 0; if (g && Array.isArray(g.risks)) for (const v of g.risks) if (v > riskMax) riskMax = v;
      const pt = {
        t, phase: g && PHASES.has(g.phase) ? g.phase : null,
        on: g ? num(g.online) : null, h: g ? num(g.hunters) : null, s: g ? num(g.spectators) : null, paid: g ? num(g.paid) : null,
        cpu: r1(pm.cpu), rss: r1(pm.rss), heap: r1(pm.heap), elP50: r1(pm.elP50), elP99: r1(pm.elP99), elMax: r1(pm.elMax),
        wsIn: r1(win.wsIn / dt), wsOut: r1(win.wsOut / dt), kbIn: r1(win.bIn / 1024 / dt), kbOut: r1(win.bOut / 1024 / dt),
        rttP95: rtt.q(.95), fpsP50: fps.q(.5), guards: g ? num(g.guards) : null, bullets: g ? num(g.bullets) : null,
        risk: g && Array.isArray(g.risks) ? r1(riskMax) : null, conn: win.connects, closes: win.closes, errors: win.errors,
      };
      push(S.raw, pt, L.RAW_CAP);
      rollup(pt);
      if (g && g.session) { phase(g.phase, g.session); const r = round(sess(g.session)); if (r) { r.peakOnline = Math.max(r.peakOnline, pt.on || 0); r.peakHunters = Math.max(r.peakHunters, pt.h || 0); } }
      lastProbe = g ? { ...g, risks: undefined } : null; lastSampleAt = t;
      win.wsIn = win.wsOut = win.bIn = win.bOut = win.connects = win.closes = win.errors = 0; win.at = t0; rtt.reset(); fps.reset();
      S.totals.samples++; dirty = true;
    } catch (e) { self.dropped++; }
    const ms = mono() - t0; self.sampleMs = Math.round(ms * 1000) / 1000; self.sampleMaxMs = Math.max(self.sampleMaxMs, self.sampleMs);
  }
  function rollup(pt) {
    const key = Math.floor(pt.t / L.ROLL_MS) * L.ROLL_MS;
    if (S.rollCur && S.rollCur.k !== key) { push(S.roll, finishRoll(S.rollCur), L.ROLL_CAP); S.rollCur = null; }
    if (!S.rollCur) S.rollCur = { k: key, n: 0, sum: {}, cnt: {}, max: {} };
    const c = S.rollCur; c.n++;
    for (const k of SERIES_KEYS) { const v = pt[k]; if (typeof v !== 'number' || !Number.isFinite(v)) continue; c.sum[k] = (c.sum[k] || 0) + v; c.cnt[k] = (c.cnt[k] || 0) + 1; c.max[k] = Math.max(c.max[k] ?? -Infinity, v); }
  }
  function finishRoll(c) { const o = { t: c.k + L.ROLL_MS - 1 }; for (const k of SERIES_KEYS) o[k] = c.cnt[k] ? r1(PEAK_KEYS.has(k) ? c.max[k] : c.sum[k] / c.cnt[k]) : null; return o; }

  // ---------- persistence ----------
  function validState(o) {
    if (!o || typeof o !== 'object' || o.v !== 1) return null;
    const arr = (x, cap, ok) => Array.isArray(x) ? x.filter(ok).slice(-cap) : [];
    const n = emptyState(num(o.since) || now());
    const sameKeys = Array.isArray(o.rowKeys) && o.rowKeys.join() === ROW_KEYS.join();
    n.raw = arr(sameKeys ? unpackRows(o.raw) : o.raw, L.RAW_CAP, p => p && !Array.isArray(p) && num(p.t) != null);
    n.roll = arr(sameKeys ? unpackRows(o.roll) : o.roll, L.ROLL_CAP, p => p && !Array.isArray(p) && num(p.t) != null);
    n.rounds = arr(o.rounds, L.ROUNDS_CAP, r => r && typeof r.session === 'string' && r.loot && r.deaths && r.kills && r.payouts && Array.isArray(r.hunters));
    n.events = arr(o.events, L.EVENTS_CAP, e => e && num(e.t) != null && typeof e.kind === 'string');
    n.incidents = arr(o.incidents, L.INCIDENTS_CAP, e => e && num(e.t) != null && typeof e.address === 'string');
    for (const [k, v] of Object.entries(o.suspects || {}).slice(0, L.SUSPECTS_CAP)) if ((isAddr(k) || /^guest:conn-[0-9a-f]{6,32}$/.test(k)) && v && v.address === k && Array.isArray(v.timeline)) n.suspects[k] = { ...v, timeline: v.timeline.slice(-L.SUSPECT_TIMELINE_CAP), sessions: (v.sessions || []).slice(-L.SUSPECT_SESSIONS_CAP) };
    // Days bucketed in another zone (pre-Kyiv format) cannot be re-split honestly → dropped, not relabelled.
    if (o.econTz === ECON_TZ) { for (const [k, v] of Object.entries(o.econ || {})) if (/^\d{4}-\d\d-\d\d$/.test(k) && v && typeof v === 'object') n.econ[k] = v; }
    else if (o.econ && Object.keys(o.econ).length) n.econDroppedLegacy = Object.keys(o.econ).length;
    // t2856 zz: the ledger share of each econ day (ledgerEconomy subtracts it before adding the fresh ledger part) must survive the reload, else days double count
    if (o.econTz === ECON_TZ && o.ledgerPart && typeof o.ledgerPart === 'object') { n.ledgerPart = {}; for (const [k, v] of Object.entries(o.ledgerPart)) if (n.econ[k] && v && typeof v === 'object') n.ledgerPart[k] = v; }
    n.totals = { samples: num(o.totals && o.totals.samples) || 0 };
    return n;
  }
  async function load() {
    if (!file) { self.loadState = 'memory'; return self.loadState; }
    let txt;
    try { txt = await fs.readFile(file, 'utf8'); } catch (e) { self.loadState = e.code === 'ENOENT' ? 'fresh' : 'unreadable'; return self.loadState; }
    let st = null;
    try { st = txt.length <= L.DISK_BUDGET * 2 ? validState(JSON.parse(txt)) : null; } catch (_) { st = null; }
    if (!st) {
      self.loadState = 'corrupt';
      try { await fs.rename(file, file + '.corrupt-' + now()); } catch (_) {}
      event('analytics-store', { level: 'warn', msg: 'файл аналитики повреждён — начат новый сбор, старый отложен .corrupt' });
      return self.loadState;
    }
    // merge: keep anything collected before load finished
    const pre = S; S = st; const lastLoadedT = S.raw.length ? S.raw[S.raw.length - 1].t : null;
    for (const p of pre.raw) push(S.raw, p, L.RAW_CAP);
    for (const e of pre.events) push(S.events, e, L.EVENTS_CAP);
    for (const r of pre.rounds) if (!S.rounds.some(x => x.session === r.session)) push(S.rounds, r, L.ROUNDS_CAP);
    // Rounds left open by the previous process cannot be confirmed: close them honestly, don't guess.
    const keep = curRound ? curRound.session : null;
    for (const r of S.rounds) if (!r.endedAt && r.session !== keep) { r.endedAt = lastLoadedT ?? r.startedAt; r.endReason = 'restart-unknown'; }
    curRound = keep ? S.rounds.find(r => r.session === keep) || null : null;
    if (S.econDroppedLegacy) { event('analytics-store', { level: 'warn', msg: `экономика: ${S.econDroppedLegacy} дн. в UTC-днях отброшены (сбор теперь по дням Киева)` }); delete S.econDroppedLegacy; }
    self.loadState = 'loaded'; event('analytics-store', { msg: 'история аналитики загружена после рестарта' });
    return self.loadState;
  }
  function serialize() {
    const enc = () => JSON.stringify({ ...S, rollCur: null, rowKeys: ROW_KEYS, raw: packRows(S.raw), roll: packRows(S.roll) });
    let txt = enc();
    for (let i = 0; i < 40 && txt.length > L.DISK_BUDGET; i++) {   // over budget: shed oldest, fine-grained first
      const cut = a => a.splice(0, Math.max(1, Math.ceil(a.length / 4)));
      cut(S.raw); cut(S.events); cut(S.incidents);
      if (i > 1) { cut(S.roll); cut(S.rounds); }
      if (i > 3) { const days = Object.keys(S.econ).sort(); if (days.length > 1) delete S.econ[days[0]];
        const sus = Object.values(S.suspects).sort((a, b) => a.maxRisk - b.maxRisk || a.lastSeen - b.lastSeen); for (const x of sus.slice(0, Math.ceil(sus.length / 4))) delete S.suspects[x.address]; }
      txt = enc();
    }
    return txt;
  }
  function save() {
    if (!file || !dirty) return saving || Promise.resolve(false);
    if (saving) return saving;
    const t0 = mono(); let txt;
    try { txt = serialize(); } catch (e) { self.saveErrors++; return Promise.resolve(false); }
    self.serializeMs = Math.round((mono() - t0) * 100) / 100; self.serializeMaxMs = Math.max(self.serializeMaxMs, self.serializeMs);   // synchronous: blocks the event loop for this long
    dirty = false;
    const tmp = file + '.tmp';
    saving = (async () => {
      try { await fs.mkdir(dirname(file), { recursive: true }); await fs.writeFile(tmp, txt); await fs.rename(tmp, file); self.saves++; self.saveBytes = txt.length; return true; }
      catch (e) { self.saveErrors++; dirty = true; log('[analytics] save ' + (e && e.message)); return false; }
      finally { self.saveMs = r1(mono() - t0); saving = null; }
    })();
    return saving;
  }
  function start() {
    if (timer) return;
    timer = setInterval(sample, sampleMs); timer.unref?.();
    if (file) { saveTimer = setInterval(() => { void save(); }, saveMs); saveTimer.unref?.(); }
  }
  async function stop() { clearInterval(timer); clearInterval(saveTimer); timer = saveTimer = null; try { P.stop && P.stop(); } catch (_) {} if (saving) await saving; return save(); }

  // ---------- read-only queries (bounded) ----------
  const periodMs = p => PERIODS[p] || PERIODS['24h'];
  const clampInt = (v, lo, hi, d) => { const n = Math.floor(num(v) ?? d); return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : d)); };
  function seriesFor(period) {
    const t = now(), ms = periodMs(period), from = t - ms;
    const src = ms > 24 * 3600e3 ? S.roll.concat(S.rollCur ? [finishRoll(S.rollCur)] : []) : S.raw;
    return { from, to: t, resolutionMs: ms > 24 * 3600e3 ? L.ROLL_MS : sampleMs, points: downsample(src.filter(p => p.t >= from)) };
  }
  const pick = (pts, keys) => pts.map(p => { const o = { t: p.t }; for (const k of keys) o[k] = p[k] ?? null; return o; });
  const meta = () => ({ ok: true, label, generatedAt: now(), collectingSince: S.since, processStartedAt: startedAt, lastSampleAt, sampleMs, readOnly: true });
  function roundsIn(from, { session = null, address = null } = {}) {
    return S.rounds.filter(r => (r.endedAt || now()) >= from && (!session || r.session === session) && (!address || r.hunters.includes(address)));
  }
  const huntMs = r => r.phases.hunt != null ? ((r.phases.extract ?? r.endedAt ?? now()) - r.phases.hunt) : null;
  const roundView = r => ({ session: r.session, startedAt: r.startedAt, endedAt: r.endedAt, active: !r.endedAt, endReason: r.endReason, phases: { ...r.phases }, huntMs: huntMs(r),
    joins: r.joins, leaves: r.leaves, resumes: r.resumes, deaths: { ...r.deaths }, kills: { ...r.kills }, loot: { ...r.loot }, peakOnline: r.peakOnline, peakHunters: r.peakHunters,
    hunters: r.hunters.length, tickets: r.tickets, refunds: r.refunds, payouts: { ...r.payouts }, incidents: r.incidents });
  const level = risk => risk >= 12 ? 'high' : risk >= 6 ? 'watch' : 'low';

  const qcache = new Map();
  function query(section, q = {}, ctx = {}) {
    const key = section + '|' + JSON.stringify(q) + '|' + (ctx.queue ? JSON.stringify(ctx.queue) : '');
    const t = now(), hit = qcache.get(key);
    if (hit && t - hit.at < L.QUERY_CACHE_MS) { self.cacheHits++; return { ...hit.v, cached: true }; }
    const q0 = mono(); const v = queryRaw(section, q, ctx);
    self.queries++; self.queryMs = Math.round((mono() - q0) * 100) / 100; self.queryMaxMs = Math.max(self.queryMaxMs, self.queryMs);   // synchronous on the event loop
    if (v && v.ok !== false) { qcache.set(key, { at: t, v }); if (qcache.size > 64) qcache.delete(qcache.keys().next().value); }
    return v;
  }
  function queryRaw(section, q = {}, ctx = {}) {
    const t = now(), period = PERIODS[q.period] ? q.period : '24h', from = t - periodMs(period);
    const limit = clampInt(q.limit, 1, L.PAGE_MAX, 50), offset = clampInt(q.offset, 0, 100000, 0);
    const address = isAddr(q.address) || /^guest:conn-[0-9a-f]{6,32}$/.test(q.address || '') ? q.address : null, session = typeof q.session === 'string' && q.session ? cleanText(q.session, 80) : null;
    const nameOf = a => { if (!isAddr(a)) return null; try { return ctx.nameOf ? cleanText(ctx.nameOf(a) || '', 24) || null : null; } catch (_) { return null; } };
    const base = { ...meta(), section, period };
    switch (section) {
      case 'overview': {
        const ser = seriesFor(period), rs = roundsIn(from), inc = S.incidents.filter(i => i.t >= from);
        const g = lastProbe || {};
        return { ...base, current: { phase: g.phase ?? null, session: g.session ?? null, online: g.online ?? null, hunters: g.hunters ?? null, spectators: g.spectators ?? null,
            paidTickets: g.paid ?? null, seatLimit: g.seatLimit ?? null, bank: g.bank ?? null, freshnessMs: lastSampleAt ? t - lastSampleAt : null },
          uptimeSec: lastProc && lastProc.uptime != null ? Math.round(lastProc.uptime) : null, process: S.raw.length ? { rss: S.raw[S.raw.length - 1].rss, cpu: S.raw[S.raw.length - 1].cpu, elP99: S.raw[S.raw.length - 1].elP99 } : null,
          totals: { rounds: rs.length, joins: rs.reduce((a, r) => a + r.joins, 0), deaths: rs.reduce((a, r) => a + r.deaths.pve + r.deaths.pvp, 0),
            incidents: inc.length, suspects: new Set(inc.map(i => i.address)).size, errors: S.events.filter(e => e.t >= from && e.level === 'error').length },
          series: { ...ser, points: pick(ser.points, ['on', 'h', 's', 'paid']) } };
      }
      case 'server': {
        const ser = seriesFor(period), rawIn = S.raw.filter(p => p.t >= from);
        const sum = k => rawIn.reduce((a, p) => a + (p[k] || 0), 0);
        return { ...base, series: { ...ser, points: pick(ser.points, ['cpu', 'rss', 'heap', 'elP50', 'elP99', 'elMax', 'wsIn', 'wsOut', 'kbIn', 'kbOut', 'rttP95', 'fpsP50', 'on', 'guards', 'bullets']) },
          counts: { connects: sum('conn'), closes: sum('closes'), errors: sum('errors') },
          sources: { rttP95: 'server ping/pong', fpsP50: 'client-reported (untrusted)', cpu: 'process.cpuUsage (% of one core)', el: 'monitorEventLoopDelay' },
          overhead: { note: 'Сериализация при записи и расчёт запроса выполняются синхронно и на это время блокируют event loop; запись на диск — асинхронная.',
            lastSampleMs: self.sampleMs, maxSampleMs: self.sampleMaxMs, lastSaveMs: self.saveMs, lastSerializeMs: self.serializeMs, maxSerializeMs: self.serializeMaxMs, lastSaveBytes: self.saveBytes,
            saves: self.saves, saveErrors: self.saveErrors, lastQueryMs: self.queryMs, maxQueryMs: self.queryMaxMs, queries: self.queries, cacheHits: self.cacheHits,
            dropped: self.dropped, probeErrors: self.probeErrors, ingested: self.ingest, store: self.loadState } };
      }
      case 'rounds': {
        const rs = roundsIn(from, { session, address }).slice().reverse();
        const done = rs.filter(r => huntMs(r) != null);
        return { ...base, total: rs.length, offset, limit, rounds: rs.slice(offset, offset + limit).map(roundView),
          summary: { avgHuntMs: done.length ? Math.round(done.reduce((a, r) => a + huntMs(r), 0) / done.length) : null,
            loot: rs.reduce((a, r) => ({ collected: a.collected + r.loot.collected, unloaded: a.unloaded + r.loot.unloaded, lost: a.lost + r.loot.lost }), { collected: 0, unloaded: 0, lost: 0 }),
            deaths: rs.reduce((a, r) => a + r.deaths.pve + r.deaths.pvp, 0), joins: rs.reduce((a, r) => a + r.joins, 0) },
          sessions: S.rounds.slice(-50).reverse().map(r => r.session) };
      }
      case 'economy': {
        const fromDay = dayKey(from), days = Object.keys(S.econ).sort().filter(k => k >= fromDay).map(k => ({ day: k, ...S.econ[k] }));
        const tot = {}; for (const d of days) for (const [k, v] of Object.entries(d)) if (k !== 'day') tot[k] = (tot[k] || 0) + (num(v) || 0);
        return { ...base, tz: ECON_TZ, dayNote: 'Календарные дни по Киеву (Europe/Kyiv, с переходом на летнее время). Первый день периода может быть неполным.', fromDay,
          units: { drops: '1 XAH = 1 000 000 drops', coins: 'внутриигровые ◉ (не XAH)' }, days, totals: tot, queue: ctx.queue || null };
      }
      case 'suspicious': {
        const reason = q.reason ? code(q.reason) : null, minRisk = num(q.minRisk) || 0;
        const inc = S.incidents.filter(i => i.t >= from);
        const reasonCounts = {}; for (const i of inc) reasonCounts[i.code] = (reasonCounts[i.code] || 0) + 1;
        let list = Object.values(S.suspects).filter(s => s.lastSeen >= from && s.maxRisk >= minRisk && (!address || s.address === address) && (!reason || s.reasons[reason]));
        list.sort((a, b) => b.maxRisk - a.maxRisk || b.lastSeen - a.lastSeen);
        const reasonInfo = {}; for (const c of Object.keys(reasonCounts)) reasonInfo[c] = describeEvidence(c).title;
        return { ...base, note: 'Индекс подозрительности — мягкая оценка сервера, не доказательство и не обвинение. Автоматических банов и штрафов нет; решение принимает человек.', total: list.length, offset, limit, reasonCounts, reasonInfo,
          scoreNote: 'Индекс 0–100: растёт с каждым отклонённым сообщением и затухает ~1 пункт за 3 с. Сигналы записываются выборочно (не чаще 4/с на подключение).',
          levels: { high: list.filter(s => level(s.maxRisk) === 'high').length, watch: list.filter(s => level(s.maxRisk) === 'watch').length, low: list.filter(s => level(s.maxRisk) === 'low').length },
          suspects: list.slice(offset, offset + limit).map(s => ({ address: s.address, guest: !isAddr(s.address), name: nameOf(s.address), maxRisk: s.maxRisk, lastRisk: s.lastRisk, level: level(s.maxRisk), incidents: s.incidents,
            firstSeen: s.firstSeen, lastSeen: s.lastSeen, sessions: s.sessions.length, topReasons: Object.entries(s.reasons).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, n]) => ({ code: c, title: describeEvidence(c).title, count: n })) })) };
      }
      case 'suspect': {
        const s = address && S.suspects[address];
        if (!s) return { ...base, found: false, address };
        return { ...base, found: true, note: 'Хронология показывает, что именно сервер отклонил и почему. Это не доказательство использования бота: похожие сигналы дают лаг, старая вкладка или сбой сети.',
          suspect: { address: s.address, guest: !isAddr(s.address), refs: (s.refs || []).slice(), name: nameOf(s.address), maxRisk: s.maxRisk, lastRisk: s.lastRisk, level: level(s.maxRisk), incidents: s.incidents, firstSeen: s.firstSeen, lastSeen: s.lastSeen,
          reasons: Object.entries(s.reasons).sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ code: c, count: n, ...describeEvidence(c) })), sessions: s.sessions.slice(),
          timeline: s.timeline.slice().reverse().map(e => ({ ...e, ...describeEvidence(e.code, e.observed, e.allowed), actionText: ACTION_TEXT[e.action] || e.action })) } };
      }
      case 'events': {
        const lv = ['info', 'warn', 'error'].includes(q.level) ? q.level : null, kind = q.kind ? code(q.kind) : null, before = num(q.before);
        let list = S.events.filter(e => e.t >= from && (!lv || e.level === lv) && (!kind || e.kind === kind) && (!address || e.address === address) && (!session || e.session === session) && (before == null || e.t < before));
        const kinds = {}; for (const e of S.events) if (e.t >= from) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
        list = list.slice(-limit).reverse();
        return { ...base, kinds, events: list, nextBefore: list.length === limit ? list[list.length - 1].t : null };
      }
      default: return { ok: false, error: 'unknown-section' };
    }
  }

  // t2845 zw (captain 13.12 ~11:50 Kyiv, Economy/Events empty): ledger-derived economy + events. Recomputed from the pool ledger records on every
  //   ledger sync (idempotent). Ledger part REPLACES earlier ledger part; live counters kept. t2856 zz: analytics.json IS reloaded now; ledgerPart is persisted with it.
  const ledgerBlank = () => ({ ticketsSigned: 0, ticketsCancelled: 0, ticketsAdmitted: 0, admittedDrops: 0, refundsOk: 0, refundsFailed: 0, refundDrops: 0,
    payoutsOk: 0, payoutsQueued: 0, payoutsFailed: 0, payoutDrops: 0, coinsCollected: 0, coinsUnloaded: 0, coinsLost: 0 });
  function ledgerEconomy(recs = []) {
    const days = {}, evs = [], paid = new Map();
    for (const r of recs) if (r && r.kind === 'payout' && r.sid != null) { const k = r.sid + '|' + r.address; paid.set(k, (paid.get(k) || 0) + 1); }
    for (const r of recs) {
      if (!r || !['ticket', 'payout', 'refund'].includes(r.kind) || !Number.isFinite(r.at)) continue;
      const k = kyivDay(r.at), d = days[k] || (days[k] = ledgerBlank()), dr = drops(Number(r.drops)) || 0, sid = r.sid != null ? 'S' + r.sid : null;
      let kind, msg;
      if (r.kind === 'ticket') { d.ticketsAdmitted++; d.admittedDrops += dr; kind = 'ticket'; msg = 'билет допущен ' + (dr / 1e6) + ' XAH'; }
      else if (r.kind === 'refund') { d.refundsOk++; d.refundDrops += dr; kind = 'ticket-refund'; msg = 'возврат ' + (dr / 1e6) + ' XAH'; }
      else { d.payoutsOk++; d.payoutDrops += dr; kind = 'payout'; msg = 'выплата ' + (dr / 1e6) + ' XAH'; }
      evs.push({ t: r.at, level: 'info', kind, msg: msg + (sid ? ' · ' + sid : ''), session: sid, address: isAddr(r.address) ? r.address : null, lk: 'L|' + String(r.hash || '') + '|' + r.kind });
    }
    for (const k of new Set([...Object.keys(S.ledgerPart || {}), ...Object.keys(days)])) {
      const cur = S.econ[k] || (S.econ[k] = ledgerBlank()), prev = (S.ledgerPart || {})[k] || ledgerBlank(), nx = days[k] || ledgerBlank();
      for (const f of ['ticketsAdmitted', 'admittedDrops', 'refundsOk', 'refundDrops', 'payoutsOk', 'payoutDrops']) cur[f] = Math.max(0, (num(cur[f]) || 0) - (prev[f] || 0)) + nx[f];
    }
    S.ledgerPart = days;
    // events: drop previously injected ledger events, merge the fresh set, keep time order
    S.events = S.events.filter(e => !(e && typeof e.lk === 'string'));
    for (const e of evs) S.events.push(e);
    S.events.sort((a, b) => a.t - b.t); while (S.events.length > L.EVENTS_CAP) S.events.shift();
    dirty = true; return { days: Object.keys(days).length, events: evs.length };
  }
  function ledgerQueue(recs = []) {
    const p = recs.filter(r => r && r.kind === 'payout' && Number.isFinite(r.at)), f = recs.filter(r => r && r.kind === 'refund' && Number.isFinite(r.at));
    const sum = a => a.reduce((s, r) => s + (drops(Number(r.drops)) || 0), 0);
    return { statuses: { done: p.length, refund: f.length }, total: p.length + f.length, openDrops: 0, doneDrops: sum(p), source: 'ledger rshunt', readAt: now() };
  }
  return { ledgerEconomy, ledgerQueue, start, stop, load, save, sample, query, tap, ingestAudit, event, phase, game, integrity, countWs, wsConnect, wsClose, rtt: noteRtt, error, clientReport,
    stats: () => ({ ...self, raw: S.raw.length, roll: S.roll.length, rounds: S.rounds.length, events: S.events.length, incidents: S.incidents.length, suspects: Object.keys(S.suspects).length }),
    _state: () => S, limits: L };
}

// ---------- adapters for existing interfaces (read-only) ----------
// hunt = object returned by attachHunt (room, sessionStats, combatStats). Called every 15 s, never per packet.
export function huntProbe(getHunt) {
  return () => {
    const h = getHunt && getHunt(); if (!h || !h.room) return null;
    const room = h.room; let hunters = 0, spectators = 0; const risks = [];
    for (const p of room.peers.values()) {
      if (p.role === 'hunter' && !p.sessionDead) hunters++; else spectators++;
      const a = p.authority; if (a && typeof a.risk === 'number') risks.push(Math.max(0, a.risk - (performance.now() - (a.riskAt || 0)) / 3000));
    }
    let st = null, cs = null; try { st = h.sessionStats ? h.sessionStats() : null; } catch (_) {} try { cs = h.combatStats ? h.combatStats() : null; } catch (_) {}
    return { phase: room.phase || null, session: room.session || null, online: room.peers.size, hunters, spectators, paid: room.paid ? room.paid.size : null,
      seatLimit: typeof room.seatLimit === 'number' ? room.seatLimit : null,
      bank: st ? { value: num(st.bank), unit: st.bankUnit === 'xah' ? 'XAH' : 'coins', source: cleanText(st.bankSource || '', 16) } : null,
      guards: cs ? num(cs.guards) : null, bullets: cs ? num(cs.bullets) : null, risks };
  };
}
// Payout queue file (xahau/payout-queue.mjs format) → status counts + drops sums. Async, size-capped, cached.
export function payoutQueueSummary(items) {
  const out = { statuses: {}, openDrops: 0, doneDrops: 0, total: 0 };
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || typeof it !== 'object') continue;
    const st = code(it.status || 'unknown'), d = drops(it.drops) || 0;
    out.total++; out.statuses[st] = (out.statuses[st] || 0) + 1;
    if (st === 'done') out.doneDrops += d; else if (!['unfunded', 'failed', 'cancelled'].includes(st)) out.openDrops += d;
  }
  return out;
}
export function payoutQueueFileAdapter(file, { ttlMs = 30000, maxBytes = 2 * 1024 * 1024, now = () => Date.now(), read = readFile } = {}) {
  let cache = null, at = 0, inflight = null;
  return async () => {
    if (!file) return null;
    if (cache && now() - at < ttlMs) return cache;
    if (inflight) return inflight;
    inflight = (async () => {
      try { const txt = await read(file, 'utf8'); if (txt.length > maxBytes) return { error: 'too-large' }; const j = JSON.parse(txt); cache = { ...payoutQueueSummary(j && j.items), source: 'payout-queue', readAt: now() }; at = now(); return cache; }
      catch (e) { return { error: e && e.code === 'ENOENT' ? 'not-collected' : 'unreadable' }; }
      finally { inflight = null; }
    })();
    return inflight;
  };
}
