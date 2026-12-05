import { ALERT_TYPES, MESSAGE_MAX_CHARS } from './constants.mjs';

function clip(text) {
  const s = String(text ?? '');
  if (s.length <= MESSAGE_MAX_CHARS) return s;
  return s.slice(0, MESSAGE_MAX_CHARS - 1) + '…';
}


const EXCERPT = 120;

function excerpt(text) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= EXCERPT) return s;
  return s.slice(0, EXCERPT - 1) + '…';
}

function formatMentionLine(p = {}, ru = false) {
  const from = p.from || (ru ? 'игрока' : 'a hunter');
  const bit = excerpt(p.text);
  if (ru) {
    return bit
      ? `Тебя упомянули в чате Space Hunt, написал ${from}: ${bit}. Открой spacehunt.space`
      : `Тебя упомянули в чате Space Hunt, написал ${from}. Открой spacehunt.space`;
  }
  return bit
    ? `You were mentioned in Space Hunt chat by ${from}: ${bit}. Open spacehunt.space`
    : `You were mentioned in Space Hunt chat by ${from}. Open spacehunt.space`;
}

/** One Evergram message for one or more queued mentions to the same player. */
export function formatMentions(items = [], { ru = false } = {}) {
  const rows = Array.isArray(items) ? items : [items];
  if (rows.length <= 1) {
    const p = (rows[0] && (rows[0].params || rows[0])) || {};
    return clip(formatMentionLine(p, ru));
  }
  const lines = rows.map((r) => {
    const p = r.params || r;
    const from = p.from || (ru ? 'игрока' : 'a hunter');
    const bit = excerpt(p.text);
    return ru
      ? (bit ? `• ${from}: ${bit}` : `• ${from}`)
      : (bit ? `• by ${from}: ${bit}` : `• by ${from}`);
  });
  if (ru) {
    return clip(`Тебя упомянули в чате Space Hunt:\n${lines.join('\n')}\nОткрой spacehunt.space`);
  }
  return clip(`You were mentioned in Space Hunt chat:\n${lines.join('\n')}\nOpen spacehunt.space`);
}

/** English text sent over Evergram (game-facing). */
export function formatAlert(type, p = {}) {
  switch (type) {
    case ALERT_TYPES.TECH_LOW:
      return clip('Bank tech budget is below 300 XAH. Top up with memo tech.');
    case ALERT_TYPES.TECH_RESTORED:
      return clip('Bank tech budget has been topped up.');
    case ALERT_TYPES.PAYMENT_REVIEW:
      return clip(`Payment held for review${p.who ? ': ' + p.who : ''}${p.why ? '. ' + p.why : ''}.`);
    case ALERT_TYPES.PAYOUT_FAIL:
      return clip(`Payout failed${p.who ? ': ' + p.who : ''}${p.why ? '. ' + p.why : ''}.`);
    case ALERT_TYPES.SESSION_CANCEL:
      return clip(`Session${p.sid != null ? ' ' + p.sid : ''} was cancelled${p.why ? ': ' + p.why : ''}.`);
    case ALERT_TYPES.CRASH:
      return clip(`Space Hunt server restarted${p.what ? ': ' + p.what : ''}.`);
    case ALERT_TYPES.MENTION:
      return clip(formatMentionLine(p, false));
    case ALERT_TYPES.HEARTBEAT:
      return clip('Space Hunt is online.');
    case ALERT_TYPES.HEARTBEAT_MISSED:
      return clip(missedHeartbeatText(p.hourId || p.id, p.reason));
    case ALERT_TYPES.DIGEST: {
      const head = `Space Hunt daily digest (${p.day || ''}${p.until ? ', to ' + p.until + ' Kyiv' : ''}):`;
      const body = (p.lines || []).map(([k, v]) => `• ${k}: ${v}`).join('\n');
      return clip(body ? `${head}\n${body}` : head);
    }
    default:
      throw new Error('unknown alert type: ' + type);
  }
}

/** Russian equivalent for MAG/Lexx. Not sent on the wire. */
export function formatAlertRu(type, p = {}) {
  switch (type) {
    case ALERT_TYPES.TECH_LOW:
      return clip('Техническая корзина меньше 300 XAH. Пополни с пометкой tech.');
    case ALERT_TYPES.TECH_RESTORED:
      return clip('Техническая корзина снова пополнилась.');
    case ALERT_TYPES.PAYMENT_REVIEW:
      return clip(`Платёж на проверку${p.who ? ': ' + p.who : ''}${p.why ? '. ' + p.why : ''}.`);
    case ALERT_TYPES.PAYOUT_FAIL:
      return clip(`Сбой выплаты${p.who ? ': ' + p.who : ''}${p.why ? '. ' + p.why : ''}.`);
    case ALERT_TYPES.SESSION_CANCEL:
      return clip(`Отмена сессии${p.sid != null ? ' ' + p.sid : ''}${p.why ? ': ' + p.why : ''}.`);
    case ALERT_TYPES.CRASH:
      return clip(`Сервер игры перезапущен${p.what ? ': ' + p.what : ''}.`);
    case ALERT_TYPES.MENTION:
      return clip(formatMentionLine(p, true));
    case ALERT_TYPES.HEARTBEAT:
      return clip('Space Hunt на связи.');
    case ALERT_TYPES.HEARTBEAT_MISSED:
      return clip(missedHeartbeatText(p.hourId || p.id, p.reason));
    case ALERT_TYPES.DIGEST: {
      const head = `Сводка Space Hunt за сутки (${p.day || ''}${p.until ? ', до ' + p.until + ' по Киеву' : ''}):`;
      const body = (p.lines || []).map(([k, v]) => `• ${k}: ${v}`).join('\n');
      return clip(body ? `${head}\n${body}` : head);
    }
    default:
      throw new Error('unknown alert type: ' + type);
  }
}

export function heartbeatId(now) {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const h = String(d.getUTCHours()).padStart(2, '0');
  return `heartbeat-${y}${m}${day}${h}`;
}

/** Late notice id for a UTC-hour heartbeat, stable so it is sent once. */
export function missedHeartbeatId(hourId) {
  return 'heartbeat-missed-' + String(hourId || '').replace(/^heartbeat-/, '');
}

/** HH:00 in Europe/Kyiv for a heartbeat-YYYYMMDDHH id. */
export function kyivHourLabel(hourId) {
  const m = /^heartbeat-(\d{4})(\d{2})(\d{2})(\d{2})$/.exec(String(hourId || ''));
  if (!m) return '??:00';
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], 0, 0);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Kyiv',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(utc));
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '??';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return hh + ':' + mm;
}

export function missedHeartbeatText(hourId, reason) {
  const code = String(reason || 'UNKNOWN_ERROR').replace(/\s+/g, ' ').trim().slice(0, 80) || 'UNKNOWN_ERROR';
  return 'Пропущен отчёт ' + kyivHourLabel(hourId) + ' (причина: ' + code + ')';
}

export { ALERT_TYPES };
