// t2835 item 5: cluster ops notices, ported from DO alerts.mjs (CATS, redact, line, 5-min batching, daily digest).
// Captain rule: NO mail, NO messages. Notices go only to the node log ('[ops] …'), a local jsonl file and a ring buffer
// (staff-only /api/ops-alerts, counters in /health ops.alerts). Never throws into the caller.
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const CFG = { batchMs: 5 * 60e3, tickMs: 15e3, perCat: 50, ring: 300, digestHour: 9, fileMax: 2 * 1024 * 1024 };
export const CATS = {
  ticket_new: { t: 'New ticket' }, ticket_reply: { t: 'Player reply in a ticket' }, bug: { t: 'New message in Bugs' },
  report: { t: 'New report' }, crew_mention: { t: 'Crew mention' }, idea: { t: 'New idea' },
  payout_fail: { t: 'Payout failure' }, pay_fail: { t: 'Payment failure / ticket refund' },
  crash: { t: 'Node crash / restart' }, rpc: { t: 'RPC unavailable' }, digest: { t: 'Daily digest' }, test: { t: 'ops notice test' } };
const B58 = '[1-9A-HJ-NP-Za-km-z]', shortAddr = a => a.slice(0, 4) + '…' + a.slice(-3);
export function redact(s, max = 220) {   // DO redact: anything that looks like a secret is hidden, addresses shortened
  let t = String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ');
  t = t.replace(new RegExp(`\\bs${B58}{25,34}\\b`, 'g'), '[hidden]')
    .replace(/\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g, '[hidden]')
    .replace(/([?&](?:s|token|key|secret|sig)=)[^\s&]+/gi, '$1[hidden]')
    .replace(/\b(?:[a-z]+\s+){11,23}[a-z]+\b/g, m => /^(?:[a-z]{3,8}\s+){11,23}[a-z]{3,8}$/.test(m) ? '[hidden]' : m)
    .replace(new RegExp(`\\br${B58}{24,34}\\b`, 'g'), shortAddr)
    .replace(/\b([0-9A-Fa-f]{8})[0-9A-Fa-f]{48,}([0-9A-Fa-f]{6})\b/g, '$1…$2')
    .replace(/[0-9A-Fa-f]{40,}/g, m => m.slice(0, 8) + '…');
  t = t.replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t;
}
const kp = ms => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms)).map(p => [p.type, p.value]));
export const kyivDay = ms => { const p = kp(ms); return `${p.year}-${p.month}-${p.day}`; };
const kyivHM = ms => { const p = kp(ms); return `${p.hour === '24' ? '00' : p.hour}:${p.minute}`; };
const kyivHour = ms => Number(kp(ms).hour) % 24;
const xah = d => d != null ? (Number(d) / 1e6).toFixed(6) + ' XAH · ' : '';
export function line(e) {
  const p = e.p || {}, at = kyivHM(e.at), who = p.from ? redact(p.from, 40) : '', im = p.atts ? ` (+${p.atts} img)` : '';
  switch (e.type) {
    case 'ticket_new': return `${at} · ${who} · ${p.no} [${redact(p.cat, 30)}] «${redact(p.subject, 80)}»: ${redact(p.text)}${im}`;
    case 'ticket_reply': return `${at} · ${who} · ${p.no}: ${redact(p.text)}${im}`;
    case 'bug': return `${at} · ${who} · #${p.id}: ${redact(p.text)}${im}`;
    case 'report': return `${at} · ${who} reported message #${p.msgId} (${redact(p.author, 40)}, ${redact(p.ch, 20)})${p.reason ? ': «' + redact(p.reason, 120) + '»' : ''} — «${redact(p.snippet, 120)}»`;
    case 'crew_mention': return `${at} · ${who} mentioned ${redact((p.crew || []).join(', '), 60)} in ${redact(p.ch, 20)} (#${p.id}): ${redact(p.text)}`;
    case 'idea': return `${at} · ${who} · idea #${p.id}: ${redact(p.text)}`;
    case 'payout_fail': case 'pay_fail': return `${at} · ${redact(p.what, 60)} · ${p.addr ? shortAddr(String(p.addr)) + ' · ' : ''}${xah(p.drops)}${redact(p.why || '', 120)}`;
    default: return `${at} · ${redact(p.text || p.what || e.type, 300)}`;
  }
}
export function createOpsAlerts({ dir, nodeId = 0, log = console.log, now = () => Date.now(), digestStats = () => null, cfg = {} } = {}) {
  const C = { ...CFG, ...cfg }, file = dir ? join(dir, 'ops-alerts.jsonl') : null, mark = dir ? join(dir, 'ops-alerts.run') : null;
  const pending = {}, dropped = {}, counts = {}, lastFlush = {}, ring = []; let timer = null, stopped = false, lastDigestDay = null, crash = null;
  const safe = (f, w) => { try { return f(); } catch (e) { try { log('[ops] ' + w + ' ' + String(e && e.message || e).slice(0, 120)); } catch {} } };
  const out = rec => { ring.push(rec); if (ring.length > C.ring) ring.shift(); log('[ops] ' + rec.title + (rec.n > 1 ? ` (${rec.n})` : '') + ': ' + rec.lines.join(' | ').slice(0, 1500));
    if (file) safe(() => { mkdirSync(dirname(file), { recursive: true }); try { if (statSync(file).size > C.fileMax) renameSync(file, file + '.1'); } catch {} appendFileSync(file, JSON.stringify(rec) + '\n', { mode: 0o600 }); }, 'file'); };
  function notify(type, p = {}) { return safe(() => {
    if (stopped || !CATS[type]) return false; counts[type] = (counts[type] || 0) + 1;
    const q = pending[type] || (pending[type] = []); if (q.length >= C.perCat) { dropped[type] = (dropped[type] || 0) + 1; return true; }
    let pp; try { pp = JSON.parse(JSON.stringify(p ?? {})); } catch { pp = {}; } q.push({ type, at: now(), p: pp });
    if (type === 'crash' || type === 'test') flush(type, true); return true; }, 'notify') || false; }
  function flush(type, force = false) { const q = pending[type]; if (!q || !q.length) return; const t = now(); if (!force && t - (lastFlush[type] || 0) < C.batchMs) return;
    const d = dropped[type] || 0; pending[type] = []; dropped[type] = 0; lastFlush[type] = t;
    out({ at: t, node: nodeId, cat: type, title: CATS[type].t, n: q.length + d, lines: q.map(line).concat(d ? [`+${d} more (cap ${C.perCat})`] : []) }); }
  function digest() { const t = now(), day = kyivDay(t); if (kyivHour(t) !== C.digestHour || lastDigestDay === day) return; lastDigestDay = day;
    const s = safe(() => digestStats(), 'digest') || {}; const c = Object.entries(counts).filter(([k]) => k !== 'digest').map(([k, v]) => `${k} ${v}`).join(', ') || 'no notices';
    out({ at: t, node: nodeId, cat: 'digest', title: CATS.digest.t, n: 1, lines: [`${kyivHM(t)} · ${day} · since start: ${c}${s && Object.keys(s).length ? ' · ' + redact(Object.entries(s).map(([k, v]) => k + ' ' + v).join(', '), 400) : ''}`] }); }
  function tick() { if (stopped) return; for (const k of Object.keys(pending)) safe(() => flush(k), 'flush'); safe(digest, 'digest'); }
  function start() {   // crash/restart detection: the run marker exists when the previous process did not stop cleanly
    safe(() => { if (mark && existsSync(mark)) { let prev = {}; try { prev = JSON.parse(readFileSync(mark, 'utf8')); } catch {} crash = { prevPid: prev.pid || null, prevStart: prev.at || null };
      notify('crash', { what: `node ${nodeId} restarted without a clean stop (previous pid ${prev.pid || '?'}, started ${prev.at ? kyivDay(prev.at) + ' ' + kyivHM(prev.at) + ' Kyiv' : '?'})` }); }
      if (mark) { mkdirSync(dirname(mark), { recursive: true }); writeFileSync(mark, JSON.stringify({ pid: process.pid, at: now() }), { mode: 0o600 }); } }, 'start');
    timer = setInterval(tick, C.tickMs); if (timer.unref) timer.unref(); return api; }
  function stop() { if (stopped) return; for (const k of Object.keys(pending)) safe(() => flush(k, true), 'flush'); stopped = true; if (timer) clearInterval(timer);
    safe(() => { if (mark && existsSync(mark)) writeFileSync(mark + '.clean', String(now())); if (mark) renameSync(mark, mark + '.last'); }, 'stop'); }
  const info = () => ({ mail: false, sink: 'log+file', counts: { ...counts }, pending: Object.values(pending).reduce((n, q) => n + q.length, 0), lines: ring.length, lastCrash: crash });
  const recent = (n = 50) => ring.slice(-Math.max(1, Math.min(C.ring, n | 0)));
  const api = { notify, start, stop, tick, info, recent, _flush: flush, _digest: digest }; return api;
}
