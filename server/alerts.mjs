// t1246u/t1247u · оповещения Space Hunt. t1862: почта (Proton SMTP) отключена, канал только Evergram. .env не трогаем, SMTP_* не используются.
// Принципы: fire-and-forget (ошибки почты никогда не влияют на игру/финансы), финансы — только ЧТЕНИЕ файлов/журналов (наблюдатель),
// очередь в data/alerts-state.json (переживает рестарт), склейка однотипных событий за 5 мин, лимит 30 писем/час (излишек — одной сводкой).
// В письмах: имя пилота, канал, короткий текст, ссылка на https://spacehunt.space/comms/; без секретов/токенов, адреса — только короткие.
import { readFileSync, writeFileSync, renameSync, mkdirSync, statSync, openSync, readSync, closeSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { emitFromNotify, emitDigest } from './evergram-emit.mjs';   // t1861/t1862: Evergram spool only; mail disabled

export const CFG = { batchMs: 5 * 60e3, capPerHour: 30, tickMs: 15e3, watchMs: 60e3, rpcSustainMs: 5 * 60e3, perCat: 50, maxAgeMs: 24 * 3600e3, digestHour: 9, sendTimeoutMs: 30e3 };
const SITE = 'https://spacehunt.space';
export const CATS = {
  ticket_new: { t: 'Новый тикет', link: '/comms/?ch=tickets' },
  ticket_reply: { t: 'Ответ игрока в тикете', link: '/comms/?ch=tickets' },
  bug: { t: 'Новое сообщение в «Баги»', link: '/comms/?ch=bugs' },
  report: { t: 'Новая жалоба', link: '/comms/' },
  crew_mention: { t: 'Упоминание экипажа', link: '/comms/' },
  idea: { t: 'Новая идея', link: '/comms/?ch=ideas' },
  payout_fail: { t: 'Сбой выплаты', link: null },
  pay_fail: { t: 'Сбой оплаты / возврат билета', link: null },
  crash: { t: 'Сбой / перезапуск сервера', link: null },
  rpc: { t: 'Accounting RPC недоступен', link: null },
  digest: { t: 'Сводка за сутки', link: '/comms/' },
  test: { t: 'тест оповещений', link: '/comms/' },
  overflow: { t: 'Сводка оповещений (лимит писем)', link: '/comms/' },
  tech_budget: { t: 'Технический бюджет банка / Bank tech budget', link: null },
};
const CH_RU = { general: 'Общий эфир', bugs: 'Баги', trophies: 'Охоты и трофеи', ships: 'Корабли и NFT', help: 'Помощь новичкам', news: 'Новости', ideas: 'Идеи', tickets: 'Тикеты' };
const B58 = '[1-9A-HJ-NP-Za-km-z]';
const shortAddr = a => a.slice(0, 4) + '…' + a.slice(-3);
// убрать из пользовательского текста всё похожее на секреты/токены; адреса — в короткую форму
export function redact(s, max = 220) {
  let t = String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ');
  t = t.replace(new RegExp(`\\bs${B58}{25,34}\\b`, 'g'), '[скрыто]')                                   // seed (family seed)
    .replace(/\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g, '[скрыто]')                                 // токены вида base64url.sig
    .replace(/([?&](?:s|token|key|secret|sig)=)[^\s&]+/gi, '$1[скрыто]')
    .replace(/\b(?:[a-z]+\s+){11,23}[a-z]+\b/g, m => /^(?:[a-z]{3,8}\s+){11,23}[a-z]{3,8}$/.test(m) ? '[скрыто]' : m)   // мнемоника 12–24 слов
    .replace(new RegExp(`\\br${B58}{24,34}\\b`, 'g'), shortAddr)
    .replace(/\b([0-9A-Fa-f]{8})[0-9A-Fa-f]{48,}([0-9A-Fa-f]{6})\b/g, '$1…$2')
    .replace(/[0-9A-Fa-f]{40,}/g, m => m.slice(0, 8) + '…');
  t = t.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kyivParts = ms => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms)).map(p => [p.type, p.value]));
export const kyivDay = ms => { const p = kyivParts(ms); return `${p.year}-${p.month}-${p.day}`; };
const kyivHM = ms => { const p = kyivParts(ms); return `${p.hour === '24' ? '00' : p.hour}:${p.minute}`; };
const kyivHour = ms => Number(kyivParts(ms).hour) % 24;
const hsh = s => createHash('sha256').update(String(s)).digest('hex').slice(0, 16);

// строка события (текст) — только безопасные поля
function line(e) {
  const p = e.p || {}, at = kyivHM(e.at), who = p.from ? redact(p.from, 40) : '';
  switch (e.type) {
    case 'ticket_new': return `${at} · ${who} · ${p.no} [${redact(p.cat, 30)}] «${redact(p.subject, 80)}»: ${redact(p.text)}${p.atts ? ` (+${p.atts} 🖼)` : ''}`;
    case 'ticket_reply': return `${at} · ${who} · ${p.no}: ${redact(p.text)}${p.atts ? ` (+${p.atts} 🖼)` : ''}`;
    case 'bug': return `${at} · ${who} · #${p.id}: ${redact(p.text)}${p.atts ? ` (+${p.atts} 🖼)` : ''}`;
    case 'report': return `${at} · ${who} пожаловался на сообщение #${p.msgId} (${redact(p.author, 40)}, ${CH_RU[p.ch] || redact(p.ch, 20)})${p.reason ? ': «' + redact(p.reason, 120) + '»' : ''} — «${redact(p.snippet, 120)}»`;
    case 'crew_mention': return `${at} · ${who} упомянул ${redact((p.crew || []).join(', '), 60)} в «${CH_RU[p.ch] || redact(p.ch, 20)}» (#${p.id}): ${redact(p.text)}`;
    case 'idea': return `${at} · ${who} · идея #${p.id}: ${redact(p.text)}`;
    case 'payout_fail': return `${at} · ${redact(p.what, 60)} · ${p.addr ? shortAddr(p.addr) + ' · ' : ''}${p.drops != null ? (Number(p.drops) / 1e6).toFixed(6) + ' XAH · ' : ''}${redact(p.why || '', 120)}`;
    case 'pay_fail': return `${at} · ${redact(p.what, 60)} · ${p.addr ? shortAddr(p.addr) + ' · ' : ''}${p.drops != null ? (Number(p.drops) / 1e6).toFixed(6) + ' XAH · ' : ''}${redact(p.why || '', 120)}`;
    case 'crash': return `${at} · ${redact(p.what, 300)}`;
    case 'rpc': return `${at} · ${redact(p.what, 300)}`;
    case 'tech_budget': return `${at} · ${redact(p.what || p.text, 300)}` + (p.whatRu ? `\n${redact(p.whatRu, 300)}` : '');
    default: return `${at} · ${redact(p.text || p.what || e.type, 300)}`;
  }
}
const linkOf = e => { const c = CATS[e.type] || {}; if (e.type === 'crew_mention' || e.type === 'report') return SITE + '/comms/?ch=' + encodeURIComponent((e.p && e.p.ch) || 'general'); return c.link ? SITE + c.link : null; };

export function buildEmail(cat, events, { overflow = null, dropped = 0 } = {}) {
  const title = (CATS[cat] || CATS.overflow).t, n = events.length;
  const subject = `Space Hunt: ${title}${n > 1 ? ` (${n})` : ''}`;
  const rows = events.map(e => ({ s: line(e), l: linkOf(e) }));
  const links = [...new Set(rows.map(r => r.l).filter(Boolean))];
  const text = [title + (n > 1 ? ` — ${n} событий` : ''), '', ...rows.map(r => '• ' + r.s), dropped ? `… и ещё ${dropped} (не показаны)` : '', overflow ? '' : null, ...(links.length ? ['', 'Открыть: ' + links.join(' , ')] : []), '', '— Space Hunt · автоматическое оповещение сервера'].filter(x => x !== null).join('\n');
  const html = `<div style="font:14px/1.45 system-ui,sans-serif;color:#111"><h3 style="margin:0 0 8px">${esc(title)}${n > 1 ? ` <small>(${n})</small>` : ''}</h3><ul style="padding-left:18px;margin:0 0 10px">${rows.map(r => `<li>${esc(r.s)}${r.l ? ` — <a href="${esc(r.l)}">открыть</a>` : ''}</li>`).join('')}</ul>${dropped ? `<p>… и ещё ${dropped} (не показаны)</p>` : ''}<p style="color:#777;font-size:12px">Space Hunt · автоматическое оповещение сервера</p></div>`;
  return { subject, text, html };
}

function readJson(f) { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }
function tailLines(f, from) {   // новые строки jsonl начиная с байта from → {lines, size}
  let size = 0; try { size = statSync(f).size; } catch { return { lines: [], size: from || 0 }; }
  if (from > size) from = 0;   // файл заменён/обрезан
  if (size === from) return { lines: [], size };
  const len = Math.min(size - from, 2 * 1024 * 1024), buf = Buffer.alloc(len), fd = openSync(f, 'r');
  try { readSync(fd, buf, 0, len, from); } finally { closeSync(fd); }
  const s = buf.toString('utf8'), cut = s.lastIndexOf('\n'); if (cut < 0) return { lines: [], size: from };
  const lines = s.slice(0, cut).split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  return { lines, size: from + Buffer.byteLength(s.slice(0, cut + 1)) };
}

export function createAlerts({ env = process.env, root, dataDir, stateFile, commsStats = () => null, log = console.log, now = () => Date.now(), transport = null, nRestarts = null, cfg = {} } = {}) {
  const C = { ...CFG, ...cfg };
  // t1862: alert events (Evergram) stay on. Mail is hard-off; SMTP_* / ALERT_TO are not read or used.
  const enabled = true;
  const mail = false;
  const files = { ops: env.OPS_AUDIT_FILE || join(dataDir, 'ops-audit.jsonl'), xpay: join(dataDir, 'xahau-payments.jsonl'), sess: env.SESSIONS_AUDIT_FILE || join(dataDir, 'sessions-audit.jsonl'), queue: env.PAYOUT_QUEUE || join(dataDir, 'pending-payouts.json'), accounting: env.TICKET_ACCOUNTING_FILE || join(root, '.data/ticket-accounting.json'), players: env.PLAYER_PROFILES_FILE || join(dataDir, 'player-profiles.json') };
  let S = readJson(stateFile);
  const fresh = !S || S.v !== 1;
  if (fresh) S = { v: 1, pending: {}, dropped: {}, lastSent: {}, sentLog: [], outbox: [], offsets: {}, seenPayouts: {}, knownPlayers: [], rpc: { badSince: null, alerted: false }, lastDigestDay: null, lastNRestarts: null, crash: null, capHit: false, delivered: [], failedDrops: 0, counters: {} };
  let dirty = false, saveT = null, timers = [], sending = false, mailer = transport, stopped = false;
  const save = (sync = false) => {
    dirty = true; if (!sync) { if (!saveT) { saveT = setTimeout(() => { saveT = null; save(true); }, 1000); saveT.unref && saveT.unref(); } return; }
    try { mkdirSync(dirname(stateFile), { recursive: true }); const tmp = stateFile + '.tmp-' + process.pid; writeFileSync(tmp, JSON.stringify(S), { mode: 0o600 }); renameSync(tmp, stateFile); dirty = false; } catch (e) { log('[alerts] state save ' + e.message); }
  };
  const safe = (fn, what) => { try { const r = fn(); if (r && typeof r.catch === 'function') r.catch(e => log('[alerts] ' + what + ' ' + String(e && e.message || e).slice(0, 160))); return r; } catch (e) { log('[alerts] ' + what + ' ' + String(e && e.message || e).slice(0, 160)); } };

  function getMailer() {
    // t1862: never construct a Proton/SMTP transport (avoids timeout logs).
    return null;
  }
  // ---- приём событий (никогда не бросает) ----
  function notify(type, p = {}) {
    try {
      if (stopped || !CATS[type]) return false;
      let pp; try { pp = JSON.parse(JSON.stringify(p ?? {})); } catch { pp = {}; }
      const at = now();
      // t1862: Evergram spool only. Nothing is queued for SMTP.
      try { emitFromNotify(type, pp, at); } catch {}
      return true;
    } catch (e) { log('[alerts] notify ' + e.message); return false; }
  }
  const hourSent = () => { const t = now(); S.sentLog = S.sentLog.filter(x => t - x < 3600e3); return S.sentLog.length; };
  function enqueueMail() { /* t1862: mail disabled, no outbox */ }
  // ---- склейка + лимит ----
  function compose() { /* t1862: mail disabled */ }
  async function sendOne() { /* t1862: never opens SMTP, never retries leftover outbox */ return; }
  // ---- наблюдатели (только чтение) ----
  function watchAudits(baseline = false) {
    for (const k of ['ops', 'xpay']) {
      if (baseline) { S.offsets[k] = existsSync(files[k]) ? statSync(files[k]).size : 0; continue; }
      const { lines, size } = tailLines(files[k], S.offsets[k] || 0); S.offsets[k] = size;
      for (const x of lines) {
        if (k === 'ops') {
          if (x.action === 'payout' && x.ok === false) notify('payout_fail', { what: 'выплата не прошла', addr: x.address, drops: x.drops, why: [x.why, x.result].filter(Boolean).join(' / ') });
          else if (x.action === 'ticket-refund' && x.ok === false) notify('pay_fail', { what: 'возврат за билет не прошёл', addr: x.address, drops: x.drops, why: x.why || x.result });
          else if (x.action === 'ticket-refund' && x.ok !== false) notify('pay_fail', { what: 'оплата билета не засчитана → возврат', addr: x.address, drops: x.drops, why: x.why });
          else if (x.action === 'maintenance-refund-held') notify('pay_fail', { what: 'возврат удержан (техработы)', addr: x.address, why: x.why });
          else if (x.action === 'payment-unmatched') notify('pay_fail', { what: 'платёж в банк не сопоставлен с билетом — удержан для экипажа (Статистика → Экономика)', addr: x.from, drops: x.drops, why: x.reason });   // t1274u
        } else if (x.ok === false) notify(/refund/.test(x.why || '') ? 'pay_fail' : 'payout_fail', { what: 'платёж с пула отклонён', addr: x.to, drops: x.drops, why: [x.why, x.result].filter(Boolean).join(' / ') });
      }
    }
    save();
  }
  function watchQueue(baseline = false) {
    const q = readJson(files.queue); if (!q || !Array.isArray(q.items)) return;
    for (const it of q.items) {
      if (!it || !it.id) continue;
      const k = hsh(it.id), bad = ['unfunded', 'failed', 'cancelled', 'unknown'].includes(it.status) || (it.status === 'pending' && it.tries >= 3);
      const key = it.status + ':' + (it.status === 'pending' ? 'stuck' : '');
      if (bad && S.seenPayouts[k] !== key) { S.seenPayouts[k] = key; if (!baseline) notify('payout_fail', { what: it.status === 'pending' ? `выплата зависла (попыток: ${it.tries})` : `выплата: ${it.status}`, addr: it.address, drops: it.drops, why: it.lastResult }); }
      else if (!bad && S.seenPayouts[k]) delete S.seenPayouts[k];
    }
    save();
  }
  function watchAccounting() {
    const a = readJson(files.accounting); const bad = !a ? 'файл недоступен' : (a.status !== 'ready' || a.lastError) ? `статус ${a.status}${a.lastError ? ', ' + String(a.lastError).slice(0, 80) : ''}` : null;
    const t = now();
    if (bad) { if (!S.rpc.badSince) S.rpc.badSince = t; if (!S.rpc.alerted && t - S.rpc.badSince >= C.rpcSustainMs) { S.rpc.alerted = true; notify('rpc', { what: `Accounting RPC недоступен дольше ${Math.round((t - S.rpc.badSince) / 60e3)} мин (${bad})` }); } }
    else { if (S.rpc.alerted) notify('rpc', { what: `Accounting RPC восстановлен (простой ~${Math.round((t - S.rpc.badSince) / 60e3)} мин)` }); S.rpc = { badSince: null, alerted: false }; }
    save();
  }
  function players() { const j = readJson(files.players) || {}; return Object.keys(j).map(hsh); }
  // ---- суточная сводка ~09:00 Киев ----
  function digest(force = false) {
    const t = now(), day = kyivDay(t);
    if (!force && (S.lastDigestDay === day || kyivHour(t) < C.digestHour)) return false;
    const since = t - 24 * 3600e3, inWin = x => { const ts = Date.parse(x.ts || x.at || ''); return ts >= since && ts <= t; };
    const rd = f => { try { return readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(x => x && inWin(x)); } catch { return []; } };
    const ops = rd(files.ops), sess = rd(files.sess), xp = rd(files.xpay);
    const known = new Set(S.knownPlayers), cur = players(), fresh = cur.filter(h => !known.has(h));
    S.knownPlayers = [...new Set([...S.knownPlayers, ...cur])];
    const unl = ops.filter(x => x.action === 'loot' && x.kind === 'unloaded'), pay = ops.filter(x => x.action === 'payout');
    const cs = safe(() => commsStats(since), 'stats') || {};
    const rows = [
      ['Новые игроки (профили)', fresh.length], ['Охоты (старты сессий)', sess.filter(x => x.action === 'session-start').length], ['Входы в охоту', sess.filter(x => x.action === 'join').length],
      ['Билеты оплачены', ops.filter(x => x.action === 'ticket-signed').length], ['Клад выгружен (раз / монет)', `${unl.length} / ${Math.round(unl.reduce((n, x) => n + (Number(x.coins) || 0), 0))}`],
      ['Выплаты успешно', pay.filter(x => x.ok !== false).length + ' (' + (pay.filter(x => x.ok !== false).reduce((n, x) => n + (Number(x.drops) || 0), 0) / 1e6).toFixed(2) + ' XAH)'], ['Сбои выплат/возвратов', pay.filter(x => x.ok === false).length + ops.filter(x => x.action === 'ticket-refund' && x.ok === false).length + xp.filter(x => x.ok === false).length],
      ['Возвраты за билеты', ops.filter(x => x.action === 'ticket-refund' && x.ok !== false).length],
      ['Тикеты новые / ответы игроков', `${cs.tickets ?? '—'} / ${cs.ticketReplies ?? '—'}`], ['Сообщения в «Баги»', cs.bugs ?? '—'], ['Жалобы', cs.reports ?? '—'], ['Идеи', cs.ideas ?? '—'], ['Сообщения в чате всего', cs.messages ?? '—'],
      ['Писем-оповещений за сутки', S.delivered.filter(x => x.at >= since).length], ['Не доставлено (сброшено)', S.failedDrops || 0],
    ];
    const text = `Сводка Space Hunt за сутки (до ${kyivHM(t)} по Киеву, ${day})\n\n` + rows.map(([k, v]) => `• ${k}: ${v}`).join('\n') + `\n\nЧат: ${SITE}/comms/\n\n— Space Hunt · автоматическое оповещение сервера`;
    const html = `<div style="font:14px/1.45 system-ui,sans-serif;color:#111"><h3 style="margin:0 0 8px">Сводка Space Hunt за сутки</h3><p style="margin:0 0 8px;color:#555">до ${esc(kyivHM(t))} по Киеву, ${esc(day)}</p><table style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table><p><a href="${SITE}/comms/">Открыть чат</a></p><p style="color:#777;font-size:12px">Space Hunt · автоматическое оповещение сервера</p></div>`;
    S.lastDigestDay = day; S.failedDrops = 0;
    // t1862: no digest email; Evergram emitDigest below is the only channel.
    // t1861: English digest event for Evergram; the mail text/html above is unchanged.
    try {
      emitDigest({
        day,
        until: kyivHM(t),
        createdAt: t,
        lines: [
          ['New player profiles', fresh.length],
          ['Hunts started', sess.filter(x => x.action === 'session-start').length],
          ['Hunt joins', sess.filter(x => x.action === 'join').length],
          ['Tickets paid', ops.filter(x => x.action === 'ticket-signed').length],
          ['Loot unloaded (times / coins)', `${unl.length} / ${Math.round(unl.reduce((n, x) => n + (Number(x.coins) || 0), 0))}`],
          ['Payouts succeeded', pay.filter(x => x.ok !== false).length + ' (' + (pay.filter(x => x.ok !== false).reduce((n, x) => n + (Number(x.drops) || 0), 0) / 1e6).toFixed(2) + ' XAH)'],
          ['Payout / refund failures', pay.filter(x => x.ok === false).length + ops.filter(x => x.action === 'ticket-refund' && x.ok === false).length + xp.filter(x => x.ok === false).length],
          ['Ticket refunds', ops.filter(x => x.action === 'ticket-refund' && x.ok !== false).length],
          ['Tickets new / player replies', `${cs.tickets ?? '—'} / ${cs.ticketReplies ?? '—'}`],
          ['Bug reports', cs.bugs ?? '—'],
          ['Complaints', cs.reports ?? '—'],
          ['Ideas', cs.ideas ?? '—'],
          ['Chat messages', cs.messages ?? '—'],
          ['Alert emails sent', S.delivered.filter(x => x.at >= since).length],
          ['Email drops failed', S.failedDrops || 0],
        ],
      });
    } catch {}
    return true;
  }
  // ---- старт: базовая линия при первом запуске, проверка сбоя/неожиданного рестарта ----
  async function boot() {
    const nr = nRestarts ? await safe(() => nRestarts(), 'nrestarts') : await new Promise(ok => execFile('systemctl', ['show', 'space-hunt', '-p', 'NRestarts', '--value'], { timeout: 5000 }, (e, out) => ok(e ? null : Number(String(out).trim()))));
    if (fresh) {
      watchAudits(true); watchQueue(true); S.knownPlayers = players(); S.lastDigestDay = kyivDay(now()); S.lastNRestarts = Number.isFinite(nr) ? nr : null;
      log('[alerts] первый запуск: базовая линия сохранена (без писем)'); save(true); return;
    }
    if (S.crash) { notify('crash', { what: `Сервер упал и перезапущен: ${S.crash.msg} (в ${kyivHM(S.crash.at)})` }); S.crash = null; }
    else if (Number.isFinite(nr) && Number.isFinite(S.lastNRestarts) && nr > S.lastNRestarts) notify('crash', { what: `Неожиданный перезапуск сервера (systemd автоперезапуск, NRestarts ${S.lastNRestarts} → ${nr})` });
    if (Number.isFinite(nr)) S.lastNRestarts = nr;
    save(true);
  }
  // необработанное исключение: только наблюдение (поведение процесса не меняется), запись синхронно — процесс может сразу завершиться
  function onCrash(err, origin) {
    try { S.crash = { at: now(), msg: redact(`${origin || 'uncaughtException'}: ${err && err.message || err}`, 200) }; save(true); } catch {}
  }
  async function tick() { if (stopped) return; safe(digest, 'digest'); }
  function watch() { if (stopped) return; safe(watchAudits, 'audits'); safe(watchQueue, 'queue'); safe(watchAccounting, 'accounting'); }
  function start() {
    // t1862: drop any leftover SMTP outbox so old Proton retries never run.
    if (Array.isArray(S.outbox) && S.outbox.length) { S.outbox = []; save(true); }
    log('[alerts] включено: канал Evergram, почта отключена');
    return safe(async () => { await boot(); const a = setInterval(() => safe(tick, 'tick'), C.tickMs), b = setInterval(watch, C.watchMs); a.unref && a.unref(); b.unref && b.unref(); timers.push(a, b); safe(watch, 'watch'); }, 'start');
  }
  function stop() { stopped = true; timers.forEach(clearInterval); if (dirty) save(true); }
  return { notify, start, stop, onCrash, enabled, state: () => S, _compose: compose, _send: sendOne, _tick: tick, _watch: watch, _digest: digest, _boot: boot, _save: () => save(true),
    testMail: async () => ({ ok: false, error: 'mail disabled' }) };
}
