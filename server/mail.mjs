// t1527u: outbound mail via Resend HTTPS API (DigitalOcean blocks SMTP ports).
// Never throws to callers. Never logs the API key. Disabled if MAIL_API_KEY is missing.
const RESEND_URL = 'https://api.resend.com/emails';
const HOUR_MS = 3600e3, DAY_MS = 86400e3;
const MAX_HOUR = 60, MAX_DAY = 90;           // under Resend free 100/day
const SEND_TIMEOUT_MS = 10_000;
const DEFAULT_FROM = 'Space Hunt <noreply@spacehunt.space>';
const DEFAULT_REPLY_TO = 'admin@spacehunt.space';
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function validEmail(s) {
  const v = String(s == null ? '' : s).trim();
  if (!v || v.length > 254 || /[\s,;<>\r\n]/.test(v)) return '';
  return EMAIL_RE.test(v) ? v : '';
}

export function scrubMailError(v, key = '') {
  let s = String(v == null ? '' : v);
  s = s.replace(/Bearer\s+\S+/gi, 'Bearer ***');
  s = s.replace(/\bre_[A-Za-z0-9_]{6,}/g, 're_***');
  s = s.replace(/MAIL_API_KEY\s*[=:]\s*\S+/gi, 'MAIL_API_KEY=***');
  const k = String(key || '');
  if (k.length >= 8) s = s.split(k).join('***');
  return s.slice(0, 160);
}

export function maskEmail(s) {
  const v = String(s || '');
  const i = v.indexOf('@');
  if (i < 1) return '***';
  return (v[0] + '…') + v.slice(i);
}

export function createMail({ env = process.env, fetchFn = globalThis.fetch, now = () => Date.now(), log = console.log, maxHour = MAX_HOUR, maxDay = MAX_DAY, timeoutMs = SEND_TIMEOUT_MS } = {}) {
  const sent = [];
  const key = () => String((env && env.MAIL_API_KEY) || '').trim();
  const enabled = () => !!key();
  const fromAddr = () => String((env && env.MAIL_FROM) || DEFAULT_FROM).trim() || DEFAULT_FROM;
  const replyTo = () => String((env && env.MAIL_REPLY_TO) || DEFAULT_REPLY_TO).trim() || DEFAULT_REPLY_TO;
  const prune = t => { while (sent.length && t - sent[0] >= DAY_MS) sent.shift(); };
  if (!enabled()) log('[mail] disabled (no MAIL_API_KEY)');
  else log('[mail] ready (Resend HTTPS)');

  async function sendMail({ to, subject, text, html } = {}) {
    try {
      if (!enabled()) { log('[mail] skipped: disabled'); return { ok: false, error: 'disabled' }; }
      const dest = validEmail(to);
      if (!dest) return { ok: false, error: 'bad-to' };
      const sub = String(subject == null ? '' : subject).replace(/[\r\n]/g, ' ').trim();
      if (!sub || sub.length > 200) return { ok: false, error: 'bad-subject' };
      const txt = text == null ? '' : String(text);
      const htm = html == null ? '' : String(html);
      if (!txt && !htm) return { ok: false, error: 'bad-body' };
      if (txt.length > 20_000 || htm.length > 40_000) return { ok: false, error: 'too-large' };
      const t = now();
      prune(t);
      const hour = sent.filter(x => t - x < HOUR_MS).length;
      if (hour >= maxHour || sent.length >= maxDay) { log('[mail] rate limit'); return { ok: false, error: 'rate' }; }
      const body = { from: fromAddr(), to: [dest], subject: sub, reply_to: replyTo() };
      if (txt) body.text = txt;
      if (htm) body.html = htm;
      const ac = new AbortController();
      let tmo, r, j = {};
      try {
        r = await Promise.race([
          fetchFn(RESEND_URL, {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + key(), 'content-type': 'application/json' },
            body: JSON.stringify(body),
            signal: ac.signal,
          }),
          new Promise((_, no) => { tmo = setTimeout(() => { try { ac.abort(); } catch {} no(Object.assign(new Error('timeout'), { name: 'AbortError' })); }, timeoutMs); }),
        ]);
        try { j = await r.json(); } catch { j = {}; }
      } finally { clearTimeout(tmo); }
      if (!r || !r.ok) {
        const msg = scrubMailError((j && (j.message || j.name)) || (r && r.status) || 'http', key());
        log('[mail] http ' + (r && r.status || 0) + ' ' + msg);
        return { ok: false, error: 'http' };
      }
      sent.push(t);
      const id = j && typeof j.id === 'string' ? j.id.slice(0, 80) : null;
      log('[mail] sent ' + maskEmail(dest) + (id ? ' id=' + id : ''));
      return { ok: true, id };
    } catch (e) {
      const msg = (e && e.name === 'AbortError') ? 'timeout' : scrubMailError(e && e.message || e, key());
      log('[mail] ' + msg);
      return { ok: false, error: (e && e.name === 'AbortError') ? 'timeout' : 'send' };
    }
  }

  return { sendMail, enabled, validEmail };
}

let _default = null;
export function sendMail(opts) {
  if (!_default) _default = createMail();
  return _default.sendMail(opts);
}
