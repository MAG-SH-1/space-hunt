#!/usr/bin/env node
// t1530u: daily support-ticket digest for the captain (07:00 Europe/Kyiv, systemd timer).
// Read-only on data/comms.db. Sends via mail.mjs / Resend. Never prints MAIL_API_KEY.
// Does not touch or restart space-hunt.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const DB_FILE = process.env.COMMS_DB || join(ROOT, 'data/comms.db');
const STATE_FILE = process.env.TICKET_DIGEST_STATE || join(ROOT, 'data/ticket-digest-state.json');
const TO = process.env.TICKET_DIGEST_TO || 'admin@spacehunt.space';
const SNIPPET = 200;
const CATS = { pay: 'Payment / ticket', nft: 'NFT ship', bug: 'Bug', other: 'Other' };
const argv = new Set(process.argv.slice(2));
const DRY = argv.has('--dry-run');
const INIT = argv.has('--init');

const tNo = id => '#ST-' + String(id).padStart(4, '0');
const shortAddr = a => typeof a === 'string' && a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : String(a || '—');
const catName = c => CATS[c] || String(c || 'other');
function fmtKyiv(ms) {
  if (!(typeof ms === 'number' && Number.isFinite(ms)) || ms <= 0) return '—';
  try { return new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/Kyiv', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) + ' Kyiv'; }
  catch { return new Date(ms).toISOString(); }
}
function cleanName(v, max = 40) {
  const n = String(v || '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return n && n.length <= max ? n : (n ? n.slice(0, max) : '');
}
function snippet(s, n = SNIPPET) {
  let t = String(s == null ? '' : s).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/Bearer\s+\S+/gi, 'Bearer ***').replace(/\bre_[A-Za-z0-9_]{6,}/g, 're_***').replace(/MAIL_API_KEY\s*[=:]\s*\S+/gi, 'MAIL_API_KEY=***');
  t = t.replace(/\bs[A-Fa-f0-9]{28,}/g, 's***');   // seed-like
  return t.length <= n ? t : t.slice(0, n) + '…';
}
function who(address, name) { const n = cleanName(name); return n ? n + ' · ' + shortAddr(address) : shortAddr(address); }

export function loadState(file = STATE_FILE) {
  try {
    const s = JSON.parse(readFileSync(file, 'utf8'));
    if (!s || typeof s !== 'object') return null;
    return { v: 1, lastCheckAt: Number(s.lastCheckAt) || 0, lastTicketId: Number(s.lastTicketId) || 0, lastMsgId: Number(s.lastMsgId) || 0, lastRunAt: Number(s.lastRunAt) || 0, lastSentAt: Number(s.lastSentAt) || 0 };
  } catch { return null; }
}
export function saveState(s, file = STATE_FILE) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  const body = JSON.stringify({ v: 1, lastCheckAt: s.lastCheckAt, lastTicketId: s.lastTicketId, lastMsgId: s.lastMsgId, lastRunAt: s.lastRunAt || 0, lastSentAt: s.lastSentAt || 0, savedAt: Date.now() }) + '\n';
  writeFileSync(tmp, body, { mode: 0o600 });
  renameSync(tmp, file);
}

export function inventory(db) {
  const tickets = db.prepare('SELECT COUNT(*) n FROM tickets').get().n;
  const byStatus = {};
  for (const r of db.prepare('SELECT status, COUNT(*) n FROM tickets GROUP BY status').all()) byStatus[r.status] = r.n;
  const waiting = byStatus.waiting_staff || 0;
  const active = tickets - (byStatus.closed || 0);
  const msgs = db.prepare('SELECT COUNT(*) n FROM ticket_msgs').get().n;
  const playerMsgs = db.prepare('SELECT COUNT(*) n FROM ticket_msgs WHERE COALESCE(staff,0)=0 AND COALESCE(deleted,0)=0').get().n;
  const staffMsgs = db.prepare('SELECT COUNT(*) n FROM ticket_msgs WHERE COALESCE(staff,0)!=0 AND COALESCE(deleted,0)=0').get().n;
  const deletedMsgs = db.prepare('SELECT COUNT(*) n FROM ticket_msgs WHERE COALESCE(deleted,0)!=0').get().n;
  const tmax = db.prepare('SELECT COALESCE(MAX(id),0) id FROM tickets').get().id;
  const mmax = db.prepare('SELECT COALESCE(MAX(id),0) id FROM ticket_msgs').get().id;
  return { tickets, byStatus, waiting, active, msgs, playerMsgs, staffMsgs, deletedMsgs, maxTicketId: tmax, maxMsgId: mmax };
}

export function findNew(db, state) {
  const lastTid = Number(state && state.lastTicketId) || 0;
  const lastMid = Number(state && state.lastMsgId) || 0;
  const lastAt = Number(state && state.lastCheckAt) || 0;
  const tickets = db.prepare(
    `SELECT t.id, t.address, t.category, t.subject, t.status, t.created_at, t.updated_at,
            (SELECT p.name FROM profiles p WHERE p.address=t.address) name,
            (SELECT m.body FROM ticket_msgs m WHERE m.ticket_id=t.id AND COALESCE(m.deleted,0)=0 ORDER BY m.id LIMIT 1) body
     FROM tickets t
     WHERE t.id > ? OR t.created_at > ?
     ORDER BY t.id`
  ).all(lastTid, lastAt);
  const newTicketIds = new Set(tickets.map(t => t.id));
  const replies = db.prepare(
    `SELECT m.id, m.ticket_id, m.address, m.body, m.staff, m.created_at,
            t.subject, t.status, t.category, t.address AS ticket_address,
            (SELECT p.name FROM profiles p WHERE p.address=t.address) name
     FROM ticket_msgs m
     JOIN tickets t ON t.id = m.ticket_id
     WHERE (m.id > ? OR m.created_at > ?)
       AND COALESCE(m.staff,0)=0
       AND COALESCE(m.deleted,0)=0
     ORDER BY m.id`
  ).all(lastMid, lastAt);
  const replyItems = replies.filter(m => !newTicketIds.has(m.ticket_id));
  return { tickets, replies: replyItems, allPlayerMsgs: replies };
}

export function summarizeItem(row, kind) {
  const ticketId = kind === 'reply' ? row.ticket_id : row.id;
  return {
    kind,
    no: tNo(ticketId),
    ticketId,
    msgId: kind === 'reply' ? row.id : null,
    category: row.category,
    catName: catName(row.category),
    status: row.status,
    subject: snippet(row.subject, 120),
    subjectLen: String(row.subject || '').length,
    who: who(row.ticket_address || row.address, row.name),
    at: row.created_at,
    snippet: snippet(row.body),
    snippetLen: snippet(row.body).length,
  };
}

export function buildEmail(found, { now = Date.now() } = {}) {
  const items = [
    ...found.tickets.map(t => summarizeItem(t, 'ticket')),
    ...found.replies.map(m => summarizeItem(m, 'reply')),
  ];
  const n = items.length;
  const subject = n === 1 ? 'Space Hunt: 1 new support message' : `Space Hunt: ${n} new support messages`;
  const lines = [
    `Space Hunt support digest — ${fmtKyiv(now)}.`,
    '',
    n === 1 ? '1 new item since the last check.' : `${n} new items since the last check.`,
    '',
  ];
  const tickets = items.filter(x => x.kind === 'ticket');
  const replies = items.filter(x => x.kind === 'reply');
  if (tickets.length) {
    lines.push(tickets.length === 1 ? 'New tickets (1):' : `New tickets (${tickets.length}):`, '');
    for (const it of tickets) {
      lines.push(`${it.no} [${it.catName}] ${it.subject || '(no subject)'}`);
      lines.push(`Status: ${it.status} · ${it.who} · ${fmtKyiv(it.at)}`);
      if (it.snippet) lines.push(it.snippet);
      lines.push('');
    }
  }
  if (replies.length) {
    lines.push(replies.length === 1 ? 'New replies (1):' : `New replies (${replies.length}):`, '');
    for (const it of replies) {
      lines.push(`${it.no} [${it.catName}] ${it.subject || '(no subject)'}`);
      lines.push(`Status: ${it.status} · ${it.who} · ${fmtKyiv(it.at)}`);
      if (it.snippet) lines.push(it.snippet);
      lines.push('');
    }
  }
  lines.push('Open the tickets in COMMS (the chat window).', '', '— Space Hunt');
  const text = lines.join('\n');
  return { subject, text, items, count: n };
}

function openDb(file = DB_FILE) {
  return new DatabaseSync(file, { readOnly: true });
}

function snapshotState(inv, now = Date.now()) {
  return { v: 1, lastCheckAt: now, lastTicketId: inv.maxTicketId, lastMsgId: inv.maxMsgId, lastRunAt: now, lastSentAt: 0 };
}

function dryReport(inv, state, found, email) {
  const st = state
    ? `present lastTicketId=${state.lastTicketId} lastMsgId=${state.lastMsgId} lastCheckAt=${fmtKyiv(state.lastCheckAt)}`
    : 'none (a live run would initialize and not send historical tickets)';
  const lines = [
    'ok dry-run (no send, no state write)',
    `db: ${DB_FILE}`,
    `tickets: ${inv.tickets} total, ${inv.waiting} waiting_staff, ${inv.active} active, ${inv.byStatus.closed || 0} closed`,
    `messages: ${inv.msgs} (player ${inv.playerMsgs}, staff ${inv.staffMsgs}, deleted ${inv.deletedMsgs})`,
    `max ticket id=${inv.maxTicketId} max msg id=${inv.maxMsgId}`,
    `state: ${st}`,
  ];
  if (!state) lines.push('new since state: n/a');
  else {
    lines.push(`new since state: ${found.tickets.length} tickets, ${found.replies.length} player replies`);
    for (const it of (email && email.items) || []) {
      lines.push(`  ${it.kind} ${it.no} ${it.category} ${it.status} subjectLen=${it.subjectLen} snippetLen=${it.snippetLen}`);
    }
    if (email && email.count) lines.push('would send: ' + email.subject);
    else lines.push('would send: no (nothing new)');
  }
  return lines.join('\n');
}

async function main() {
  const { loadDotEnv } = await import('../xahau/config.mjs');
  loadDotEnv(join(ROOT, '.env'));
  const log = (...a) => console.log(...a);
  let db;
  try { db = openDb(); }
  catch (e) { console.error('[ticket-digest] cannot open tickets db (read-only): ' + String(e && e.message || e).slice(0, 160)); process.exitCode = 1; return; }
  let inv, found, state;
  try {
    inv = inventory(db);
    state = loadState();
    found = state ? findNew(db, state) : { tickets: [], replies: [], allPlayerMsgs: [] };
  } finally { try { db.close(); } catch {} }
  const now = Date.now();
  const email = buildEmail(found, { now });

  if (DRY) { log(dryReport(inv, state, found, email)); return; }

  if (INIT || !state) {
    const next = snapshotState(inv, now);
    saveState(next);
    log(`[ticket-digest] initialized state: tickets=${inv.maxTicketId} msgs=${inv.maxMsgId} waiting_staff=${inv.waiting} total=${inv.tickets} (historical not sent)`);
    return;
  }

  if (!email.count) {
    saveState({ ...state, lastCheckAt: now, lastTicketId: Math.max(state.lastTicketId, inv.maxTicketId), lastMsgId: Math.max(state.lastMsgId, inv.maxMsgId), lastRunAt: now, lastSentAt: state.lastSentAt || 0 });
    log(`[ticket-digest] 0 new; waiting_staff=${inv.waiting} total=${inv.tickets}`);
    return;
  }

  const { createMail, maskEmail } = await import('../mail.mjs');
  const mail = createMail({ log: msg => log(String(msg)) });
  const r = await mail.sendMail({ to: TO, subject: email.subject, text: email.text });
  if (!r.ok) {
    console.error('[ticket-digest] send failed: ' + (r.error || 'send') + ' (state unchanged)');
    process.exitCode = 1;
    return;
  }
  saveState({ ...state, lastCheckAt: now, lastTicketId: Math.max(state.lastTicketId, inv.maxTicketId), lastMsgId: Math.max(state.lastMsgId, inv.maxMsgId), lastRunAt: now, lastSentAt: now });
  log(`[ticket-digest] sent ${email.count} new to ${maskEmail(TO)} id=${r.id || '—'}`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().catch(e => { console.error('[ticket-digest] ' + String(e && e.message || e).slice(0, 160)); process.exitCode = 1; });
