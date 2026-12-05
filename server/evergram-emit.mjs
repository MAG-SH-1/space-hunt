// t1861/t1865: fire-and-forget Evergram event spool. Never throws into game paths.
// Mentions go to any known player who is not in chat; the bot skips wallets without Evergram.
import { writeFileSync, renameSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const CAPTAIN_ADDRESS = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
export const MAG_TEST_ADDRESS = 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx';
export const DEFAULT_SPOOL = '/var/lib/space-hunt/evergram/spool';
export const DEFAULT_OPTIN = '/var/lib/space-hunt/evergram/opt-in.json';

const B58 = '[1-9A-HJ-NP-Za-km-z]';
function shortAddr(a) {
  const s = String(a || '');
  if (s.length < 8) return s;
  return s.slice(0, 4) + '…' + s.slice(-3);
}
export function redact(s, max = 220) {
  let t = String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ');
  t = t.replace(new RegExp(`\\bs${B58}{25,34}\\b`, 'g'), '[hidden]')
    .replace(/\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g, '[hidden]')
    .replace(/([?&](?:s|token|key|secret|sig)=)[^\s&]+/gi, '$1[hidden]')
    .replace(new RegExp(`\\br${B58}{24,34}\\b`, 'g'), shortAddr);
  t = t.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

export function defaultOptIn() {
  return {
    captainAddress: CAPTAIN_ADDRESS,
    wallets: {
      [CAPTAIN_ADDRESS]: { nicks: ['MAG'], alerts: true, mentions: true },
    },
    nicks: { mag: CAPTAIN_ADDRESS },
    known: { 'mag-test': MAG_TEST_ADDRESS },
  };
}

export function loadOptIn(path = process.env.EVERGRAM_OPTIN || DEFAULT_OPTIN) {
  try {
    if (path && existsSync(path)) {
      const j = JSON.parse(readFileSync(path, 'utf8'));
      if (j && typeof j === 'object') {
        return {
          captainAddress: j.captainAddress || CAPTAIN_ADDRESS,
          wallets: j.wallets && typeof j.wallets === 'object' ? j.wallets : defaultOptIn().wallets,
          nicks: j.nicks && typeof j.nicks === 'object' ? j.nicks : defaultOptIn().nicks,
          known: j.known && typeof j.known === 'object' ? j.known : defaultOptIn().known,
        };
      }
    }
  } catch {}
  return defaultOptIn();
}

export function optedIn(opt, address, kind = 'alerts') {
  if (!address || !opt?.wallets) return false;
  const row = opt.wallets[address];
  if (!row) return false;
  if (kind === 'mentions') return row.mentions === true;
  return row.alerts === true;
}

function hid(s) {
  return createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
}

export function eventId(type, parts) {
  return `${type}-${hid(JSON.stringify(parts))}`;
}

/** Map a game notify(type, p) into zero or more spool events (English text is applied by the bot). */
export function mapNotify(type, p = {}, { at = Date.now(), opt = defaultOptIn() } = {}) {
  const captain = opt.captainAddress || CAPTAIN_ADDRESS;
  const out = [];
  const base = { createdAt: at, to: captain };
  if (type === 'tech_budget') {
    const what = String(p.what || '');
    const kind = /restored|topped up|снова/i.test(what) ? 'tech_restored' : 'tech_low';
    out.push({ ...base, type: kind, id: eventId(kind, { at, what }), params: { what: redact(what, 200), whatRu: p.whatRu ? redact(p.whatRu, 200) : undefined } });
  } else if (type === 'payout_fail') {
    out.push({
      ...base, type: 'payout_fail',
      id: eventId('payout_fail', { at, addr: p.addr, drops: p.drops, what: p.what, why: p.why }),
      params: { who: p.addr ? shortAddr(p.addr) : '', why: redact([p.what, p.why].filter(Boolean).join('. '), 200), drops: p.drops },
    });
  } else if (type === 'pay_fail') {
    out.push({
      ...base, type: 'payment_review',
      id: eventId('payment_review', { at, addr: p.addr, drops: p.drops, what: p.what, why: p.why }),
      params: { who: p.addr ? shortAddr(p.addr) : '', why: redact([p.what, p.why].filter(Boolean).join('. '), 200), drops: p.drops },
    });
  } else if (type === 'crash') {
    out.push({
      ...base, type: 'crash',
      id: eventId('crash', { at, what: p.what }),
      params: { what: redact(p.what, 300) },
    });
  }
  // crew_mention mail stays staff-only; player mentions use emitMention().
  // digest, session_cancel also have dedicated helpers.
  return out.filter((e) => optedIn(opt, e.to, 'alerts'));
}

export function mapMention({ id, from, channel, text, to, createdAt, inChat = false }, opt = defaultOptIn()) {
  // t1865: any known wallet, not only opted-in. Skip if the player is currently in chat.
  if (!to || inChat) return null;
  return {
    id: `mention-${id || createdAt || Date.now()}-${hid(to)}`,
    type: 'mention',
    to,
    createdAt: createdAt ?? Date.now(),
    params: { from: redact(from, 40), channel: redact(channel, 20), text: redact(text, 200) },
  };
}

export function mapSessionCancel({ sid, why, tx, createdAt }, opt = defaultOptIn()) {
  const captain = opt.captainAddress || CAPTAIN_ADDRESS;
  if (!optedIn(opt, captain, 'alerts')) return null;
  return {
    id: eventId('session_cancel', { sid, tx, why }),
    type: 'session_cancel',
    to: captain,
    createdAt: createdAt ?? Date.now(),
    params: { sid, why: redact(why, 200), tx: tx ? String(tx).slice(0, 16) : undefined },
  };
}

export function mapDigest({ day, until, lines, createdAt }, opt = defaultOptIn()) {
  const captain = opt.captainAddress || CAPTAIN_ADDRESS;
  if (!optedIn(opt, captain, 'alerts')) return null;
  return {
    id: `digest-${day}`,
    type: 'digest',
    to: captain,
    createdAt: createdAt ?? Date.now(),
    params: { day, until, lines: Array.isArray(lines) ? lines.slice(0, 20) : [] },
  };
}

export function writeEvent(event, spoolDir = process.env.EVERGRAM_SPOOL || DEFAULT_SPOOL) {
  if (!event || !event.id || !event.type) return false;
  try {
    mkdirSync(spoolDir, { recursive: true, mode: 0o770 });
    const name = String(event.id).replace(/[^a-zA-Z0-9._-]/g, '_') + '.json';
    const dest = join(spoolDir, name);
    if (existsSync(dest)) return { ok: true, duplicate: true, path: dest };
    const tmp = dest + '.tmp-' + process.pid + '-' + randomBytes(4).toString('hex');
    writeFileSync(tmp, JSON.stringify({ v: 1, ...event }) + '\n', { mode: 0o660 });
    renameSync(tmp, dest);
    return { ok: true, duplicate: false, path: dest };
  } catch {
    return false;
  }
}

function safeWrite(ev, spoolDir) {
  try { if (ev) writeEvent(ev, spoolDir); } catch {}
}

export function emitFromNotify(type, p, at, { spoolDir, opt } = {}) {
  try {
    const o = opt || loadOptIn();
    for (const ev of mapNotify(type, p, { at: at ?? Date.now(), opt: o })) safeWrite(ev, spoolDir);
  } catch {}
}

export function emitMention(args, { spoolDir, opt } = {}) {
  try { safeWrite(mapMention(args, opt || loadOptIn()), spoolDir); } catch {}
}

export function emitSessionCancel(args, { spoolDir, opt } = {}) {
  try { safeWrite(mapSessionCancel(args, opt || loadOptIn()), spoolDir); } catch {}
}

export function emitDigest(args, { spoolDir, opt } = {}) {
  try { safeWrite(mapDigest(args, opt || loadOptIn()), spoolDir); } catch {}
}

export function thisDir() {
  return dirname(fileURLToPath(import.meta.url));
}
