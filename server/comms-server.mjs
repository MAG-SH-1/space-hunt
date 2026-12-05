// t926 · «Чат» (Space Hunt) — сервер: SQLite data/comms.db, HMAC comms-токен, REST /api/comms/*, WebSocket /ws/comms.
// Структура: docs/chat-t923-structure.md. Без внешних сервисов. Каналы MVP: tickets (приватные), general, ideas (+голоса).
// Права: без ворона — только чтение; стафф (COMMS_STAFF) — пишет везде, отвечает на тикеты, удаляет, мьютит, принимает идеи.
// Рейтинг LS — только из игровых событий (rating.award), не из сообщений.
import { DatabaseSync } from 'node:sqlite';
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync, renameSync, chmodSync, readdirSync, statSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { NAME_TAKEN } from './name-norm.mjs';
import { emitMention } from './evergram-emit.mjs';   // t1865: Evergram mention if the player is not in chat
// t1240u: картинки (PNG/JPEG/WebP), новые каналы, закрепы, ответы, @упоминания, реакции, непрочитанное, медленный режим, жалобы.
// t1244u: аватар профиля (PNG/JPEG/WebP ≤5 МБ → квадрат по центру, без EXIF/GPS, WebP 256 и 64 q80; data/comms-media/avatars, выдача /api/comms/av/<hash>-<size>.webp; 5 смен/сутки; экипаж может убрать).
// t1243u: @-подсказки имён (GET /api/comms/suggest, только публичные имя/ранг/глаз; без адресов), упоминания имён с пробелами.
// Миграции только аддитивные (CREATE IF NOT EXISTS / ADD COLUMN). Файлы картинок — data/comms-media (не статика), выдача только через /api/comms/img с проверкой прав.

const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
const DAY = 86400000;
export const DEFAULT_STAFF = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN,rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto';
export const RANKS = [   // LS → ранг (глиф у имени)
  { min: 5000, id: 'legend', glyph: '☄', name: 'Легенда' },
  { min: 1000, id: 'commander', glyph: '✶', name: 'Командор' },
  { min: 250, id: 'ace', glyph: '✦', name: 'Ас' },
  { min: 50, id: 'pilot', glyph: '◆', name: 'Пилот' },
  { min: 0, id: 'cadet', glyph: '◇', name: 'Кадет' },
];
export const rankOf = ls => RANKS.find(r => (ls || 0) >= r.min);
export const CHANNELS = [   // t1240u: kind chat|tickets|ideas; write staff|raven|any; images — вложения; votes — ▲ «у меня тоже»; faq — кнопка FAQ
  { id: 'news', icon: '📢', name: 'Новости', desc: 'обновления и техработы · пишет только экипаж', kind: 'chat', write: 'staff' },
  { id: 'general', icon: '💬', name: 'Общий эфир', desc: 'все пилоты сектора', kind: 'chat', write: 'raven' },
  { id: 'bugs', icon: '🐞', name: 'Баги', desc: 'публичные баги со скриншотами · ▲ «у меня тоже»', kind: 'chat', write: 'raven', images: true, votes: true },
  { id: 'ideas', icon: '💡', name: 'Идеи', desc: 'предложения и голоса ▲', kind: 'ideas', write: 'raven' },
  { id: 'trophies', icon: '🏆', name: 'Охоты и трофеи', desc: 'клады, победы и корабли · скриншоты', kind: 'chat', write: 'raven', images: true },
  { id: 'ships', icon: '🚀', name: 'Корабли и NFT', desc: 'корабли, минт, обмен, Raven License', kind: 'chat', write: 'raven' },
  { id: 'help', icon: '❓', name: 'Помощь новичкам', desc: 'вопросы новых пилотов · FAQ', kind: 'chat', write: 'raven', faq: true },
  { id: 'tickets', icon: '🎫', name: 'Тикеты', desc: 'поддержка · видят только ты и экипаж', kind: 'tickets', write: 'any', images: true },  // t1262u: в конец списка
];
const CHAT = new Set(CHANNELS.filter(c => c.kind === 'chat').map(c => c.id));
const chOf = id => CHANNELS.find(c => c.id === id) || null;
export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '🎯', '🚀'];
const VOTE = '▲';
export const AV = { maxBytes: 5 * 1024 * 1024, sizes: [256, 64], quality: 80, perDay: 5, minSide: 32, maxPixels: 50e6 };
export const UPL = { ipPer10m: Number(process.env.COMMS_UPLOAD_IP_PER10M) || 30, addrPer10m: Number(process.env.COMMS_UPLOAD_ADDR_PER10M) || 20, readTimeoutMs: 60000, drainMax: 12 * 1024 * 1024, encWaitMax: 4, encWaitMs: 20000, quotaBytes: Number(process.env.COMMS_MEDIA_QUOTA_BYTES) || 2 * 1024 ** 3, minFreeBytes: 1024 ** 3 };   // t1248u
export const IMG = { types: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 5 * 1024 * 1024, perMsg: 3, perDay: 10, maxSide: 2560, thumb: 360, keepDays: 90, pendingMs: 24 * 3600 * 1000, maxPixels: 50e6 };
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// настоящий тип — только по первым байтам (имя/Content-Type клиента не учитываются)
export function sniffImage(b) {
  if (!Buffer.isBuffer(b) || b.length < 16) return null;
  if (b.subarray(0, 8).equals(PNG_SIG)) return { fmt: 'png', mime: 'image/png', ext: 'png' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { fmt: 'jpeg', mime: 'image/jpeg', ext: 'jpg' };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { fmt: 'webp', mime: 'image/webp', ext: 'webp' };
  return null;
}
let sharpLib;   // undefined — не загружали; null — нет (вложения выключены, сервер работает)
function loadSharp(log) {
  if (sharpLib !== undefined) return sharpLib;
  const d = process.env.COMMS_SHARP_DIR || '/opt/space-hunt-vendor/media';
  try { const s = createRequire(join(d, 'package.json'))('sharp'); s.cache(false); s.concurrency(1);
    try { s.block({ operation: ['VipsForeignLoad'] }); s.unblock({ operation: ['VipsForeignLoadJpegBuffer', 'VipsForeignLoadPngBuffer', 'VipsForeignLoadWebpBuffer'] }); } catch (e) { log('[comms] sharp.block ' + e.message); }   // t1248u: только PNG/JPEG/WebP-декодеры
    sharpLib = s; log('[comms] картинки: sharp ' + (s.versions && s.versions.sharp) + ' (' + d + ')'); }
  catch (e) { sharpLib = null; log('[comms] картинки выключены: нет sharp в ' + d + ' (' + String(e.message).slice(0, 80) + ')'); }
  return sharpLib;
}
const TICKET_CATS = { pay: 'Оплата / билет', nft: 'NFT-корабль', bug: 'Баг', other: 'Другое' };
const TICKET_ST = ['open', 'waiting_staff', 'answered', 'closed'];
const MAX_LEN = 500, GAP_MS = 2000, TOKEN_TTL = 12 * 3600 * 1000;
const EDIT_MS = 24 * 3600 * 1000, EDIT_PER_MIN = 10, MAX_LEN_STAFF = 4000;   // t1260u+t1261u: экипаж — без окна 24ч, до 4000 символов
const HIST_DAYS = Number(process.env.COMMS_HISTORY_DAYS) || 365;

const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const b64u = b => Buffer.from(b).toString('base64url');

function loadSecret(file) {
  if (process.env.COMMS_HMAC_SECRET) return process.env.COMMS_HMAC_SECRET;
  // нет явного секрета: производный от ключа Xumm (одностороннее HMAC), иначе — случайный в data/comms.secret
  if (process.env.XUMM_API_SECRET) return createHmac('sha256', process.env.XUMM_API_SECRET).update('space-hunt:comms:v1').digest('hex');
  try { if (existsSync(file)) return readFileSync(file, 'utf8').trim(); } catch {}
  const s = randomBytes(32).toString('hex');
  try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, s, { mode: 0o600 }); } catch {}
  return s;
}

// ravenOf(address) → Promise<bool>; ravenInfo(address) → Promise<{ eyeHex, licenseNo, tier }|null>
export function createComms({ dbFile, secretFile, ravenOf = async () => false, ravenInfo = async () => null, languageOf = () => ({language:'en',canChooseLanguage:false}), log = console.log, now = () => Date.now(), notify = null, nameRegistry = null, huntPresence = () => ({ phase: null, leftMs: 0, peers: [] }), sessionLive = () => false } = {}) {
  // t1298u: chat identity = the game's LIVE Xaman session (address + sid). No sessionLive → no access (secure default).
  const liveSess = (a, s) => { try { return !!sessionLive(a, s); } catch { return false; } };
  // t1246u: оповещения — асинхронно и без влияния на чат (ошибки глотаются)
  const emit = (t, p) => { if (typeof notify !== 'function') return; try { setImmediate(() => { try { notify(t, p); } catch (e) { log('[comms] notify ' + e.message); } }); } catch {} };
  mkdirSync(dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS profiles(address TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, name_at INTEGER, ls INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, seen_at INTEGER);
  CREATE TABLE IF NOT EXISTS channels(id TEXT PRIMARY KEY, icon TEXT, name TEXT, descr TEXT, write TEXT NOT NULL DEFAULT 'raven', sort INTEGER);
  CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, address TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS messages_ch ON messages(channel, id);
  CREATE TABLE IF NOT EXISTS ideas(id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS ideas_votes(idea_id INTEGER NOT NULL REFERENCES ideas(id), address TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(idea_id, address));
  CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT NOT NULL, category TEXT NOT NULL, subject TEXT NOT NULL, tx TEXT, status TEXT NOT NULL DEFAULT 'waiting_staff', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, closed_at INTEGER);
  CREATE INDEX IF NOT EXISTS tickets_addr ON tickets(address, id);
  CREATE TABLE IF NOT EXISTS ticket_msgs(id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL REFERENCES tickets(id), address TEXT NOT NULL, body TEXT NOT NULL, staff INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS rating_events(id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT NOT NULL, kind TEXT NOT NULL, points INTEGER NOT NULL, ref TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(address, kind, ref));
  CREATE TABLE IF NOT EXISTS mutes(address TEXT PRIMARY KEY, until INTEGER NOT NULL, by TEXT, reason TEXT, at INTEGER NOT NULL);`);
  const upCh = db.prepare('INSERT INTO channels(id,icon,name,descr,write,sort) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET icon=excluded.icon,name=excluded.name,descr=excluded.descr,write=excluded.write,sort=excluded.sort');
  CHANNELS.forEach((c, i) => upCh.run(c.id, c.icon, c.name, c.desc, c.write, i));
  // t1240u: аддитивная миграция (новые таблицы + новые NULL-колонки messages; старые строки не меняются)
  db.exec(`CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY, address TEXT NOT NULL, ctx TEXT NOT NULL, channel TEXT, ticket_id INTEGER, msg_id INTEGER, tmsg_id INTEGER, mime TEXT NOT NULL, ext TEXT NOT NULL, w INTEGER, h INTEGER, size INTEGER, tw INTEGER, th INTEGER, created_at INTEGER NOT NULL, bound_at INTEGER, deleted INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS att_msg ON attachments(msg_id);
  CREATE INDEX IF NOT EXISTS att_tmsg ON attachments(tmsg_id);
  CREATE INDEX IF NOT EXISTS att_addr ON attachments(address, created_at);
  CREATE TABLE IF NOT EXISTS reactions(msg_id INTEGER NOT NULL, address TEXT NOT NULL, emoji TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(msg_id, address, emoji));
  CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT, msg_id INTEGER NOT NULL, reporter TEXT NOT NULL, reason TEXT, status TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, resolved_by TEXT, resolved_at INTEGER, UNIQUE(msg_id, reporter));
  CREATE TABLE IF NOT EXISTS reads(address TEXT NOT NULL, channel TEXT NOT NULL, last_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(address, channel));
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, by TEXT, at INTEGER);
  CREATE TABLE IF NOT EXISTS avatars(address TEXT PRIMARY KEY, hash TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS avatar_log(id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT NOT NULL, action TEXT NOT NULL, by TEXT NOT NULL, hash TEXT, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS avatar_log_by ON avatar_log(by, at);`);   // t1244u
  const mcols = new Set(db.prepare('PRAGMA table_info(messages)').all().map(r => r.name));
  for (const [c, t] of [['reply_to', 'INTEGER'], ['pinned_at', 'INTEGER'], ['pinned_by', 'TEXT'], ['kind', 'TEXT'], ['mentions', 'TEXT']]) if (!mcols.has(c)) db.exec(`ALTER TABLE messages ADD COLUMN ${c} ${t}`);
  // t1260u: правки сообщений — аддитивно (NULL-колонки + история; старые строки не трогаем)
  for (const [c, t] of [['edited_at', 'INTEGER'], ['edit_count', 'INTEGER']]) if (!mcols.has(c)) db.exec(`ALTER TABLE messages ADD COLUMN ${c} ${t}`);
  db.exec(`CREATE TABLE IF NOT EXISTS message_edits(id INTEGER PRIMARY KEY AUTOINCREMENT, msg_id INTEGER NOT NULL, address TEXT NOT NULL, body_before TEXT NOT NULL, body_after TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS message_edits_msg ON message_edits(msg_id, id);`);
  const rcols = new Set(db.prepare('PRAGMA table_info(reports)').all().map(r => r.name));
  if (!rcols.has('body_at_report')) db.exec('ALTER TABLE reports ADD COLUMN body_at_report TEXT');
  // t1263u: правки/удаления в тикетах + аудит удалений (аддитивно)
  {
    const tmcols = new Set(db.prepare('PRAGMA table_info(ticket_msgs)').all().map(r => r.name));
    for (const [c, t] of [['edited_at', 'INTEGER'], ['edit_count', 'INTEGER'], ['deleted', 'INTEGER NOT NULL DEFAULT 0'], ['deleted_at', 'INTEGER'], ['deleted_by', 'TEXT']]) {
      if (!tmcols.has(c)) db.exec('ALTER TABLE ticket_msgs ADD COLUMN ' + c + ' ' + t);
    }
  }
  db.exec(`CREATE TABLE IF NOT EXISTS ticket_msg_edits(id INTEGER PRIMARY KEY AUTOINCREMENT, tmsg_id INTEGER NOT NULL, address TEXT NOT NULL, body_before TEXT NOT NULL, body_after TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS ticket_msg_edits_msg ON ticket_msg_edits(tmsg_id, id);
  CREATE TABLE IF NOT EXISTS message_deletes(id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, msg_id INTEGER, tmsg_id INTEGER, channel TEXT, ticket_id INTEGER, author TEXT NOT NULL, deleted_by TEXT NOT NULL, body TEXT, edit_history TEXT, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS message_deletes_at ON message_deletes(at);`);
  const mediaDir = join(dirname(dbFile), 'comms-media');
  try { mkdirSync(mediaDir, { recursive: true, mode: 0o700 }); chmodSync(mediaDir, 0o700); } catch {}
  const avDir = join(mediaDir, 'avatars');
  try { mkdirSync(avDir, { recursive: true, mode: 0o700 }); chmodSync(avDir, 0o700); } catch {}

  const secret = loadSecret(secretFile);
  const staff = new Set(String(process.env.COMMS_STAFF || DEFAULT_STAFF).split(/[\s,]+/).filter(isAddr));
  const isStaff = a => staff.has(a);
  log(`[comms] SQLite ${dbFile} · стафф ${staff.size} · история эфира ${HIST_DAYS} дн.`);

  // ---- токен: base64url({a,sid,exp,v:2}).hmac ----
  // t1298u: token is bound to the game's Xaman session (sid). v1 tokens ({a,exp}) are rejected → open chat windows re-attach once.
  const sign = s => createHmac('sha256', secret).update(s).digest('base64url');
  const macOk = (body, mac) => { const want = Buffer.from(sign(body)), got = Buffer.from(String(mac || '')); return want.length === got.length && timingSafeEqual(want, got); };
  function issueToken(address, sid, ttl = TOKEN_TTL) {
    if (!isAddr(address) || typeof sid !== 'string' || !sid || !liveSess(address, sid)) return null;
    const body = b64u(JSON.stringify({ a: address, sid, exp: now() + ttl, v: 2 }));
    return body + '.' + sign(body);
  }
  function verifyToken(tok) {
    if (typeof tok !== 'string' || tok.length > 400) return null;
    const [body, mac] = tok.split('.');
    if (!body || !mac || !macOk(body, mac)) return null;
    try {
      const j = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (!j || j.v !== 2 || !isAddr(j.a) || typeof j.sid !== 'string' || !j.sid || !(j.exp > now())) return null;
      return liveSess(j.a, j.sid) ? { address: j.a, sid: j.sid, exp: j.exp } : null;
    } catch { return null; }
  }
  // t1298u: shared game session cookie sh_sess = base64url(address|sid).hmac (HttpOnly, Secure, SameSite=Strict, Path=/)
  const SESS_COOKIE = 'sh_sess';
  function sessCookieValue(address, sid) {
    if (!isAddr(address) || typeof sid !== 'string' || !sid || !liveSess(address, sid)) return null;
    const body = b64u(address + '|' + sid);
    return body + '.' + sign('sess:' + body);
  }
  function readSessCookie(req) {
    const raw = String((req && req.headers && req.headers.cookie) || '');
    if (!raw || raw.length > 8192) return null;
    let v = null; for (const part of raw.split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === SESS_COOKIE) { v = part.slice(i + 1).trim(); break; } }
    if (!v || v.length > 400) return null;
    const [body, mac] = v.split('.');
    if (!body || !mac) return null;
    const want = Buffer.from(sign('sess:' + body)), got = Buffer.from(mac);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    let s; try { s = Buffer.from(body, 'base64url').toString('utf8'); } catch { return null; }
    const k = s.indexOf('|'); if (k < 0) return null;
    const address = s.slice(0, k), sid = s.slice(k + 1);
    return isAddr(address) && sid && liveSess(address, sid) ? { address, sid, exp: now() + TOKEN_TTL, cookie: true } : null;
  }
  const sessCookieHeader = (address, sid) => { const v = sessCookieValue(address, sid); return v ? `${SESS_COOKIE}=${v}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(TOKEN_TTL / 1000)}` : null; };
  const sessCookieClear = () => `${SESS_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;

  // ---- ворон (кэш 10 мин) ----
  const rcache = new Map();
  async function raven(address) {
    const hit = rcache.get(address);
    if (hit && now() - hit.at < 10 * 60000) return hit.v;
    let has = false, info = null;
    try { has = !!(await ravenOf(address)); } catch (e) { log('[comms] ravenOf ' + e.message); }
    try { info = await ravenInfo(address); } catch {}
    const v = { has: has || !!info, eyeHex: info && info.eyeHex || null, licenseNo: info && info.licenseNo || null, tier: info && info.tier || null };
    rcache.set(address, { at: now(), v }); if (rcache.size > 5000) rcache.delete(rcache.keys().next().value);
    return v;
  }

  // ---- профили ----
  const qProf = db.prepare('SELECT * FROM profiles WHERE address=?');
  const insProf = db.prepare('INSERT OR IGNORE INTO profiles(address, created_at) VALUES(?,?)');
  const short = a => a.slice(0, 4) + '…' + a.slice(-3);
  function prof(address) { insProf.run(address, now()); return qProf.get(address); }
  const qAv = db.prepare('SELECT hash FROM avatars WHERE address=?');
  const avUrl = h => h ? '/api/comms/av/' + h : null;   // клиент добавляет -256.webp / -64.webp
  const avOf = address => { const r = qAv.get(address); return r ? avUrl(r.hash) : null; };
  function pub(address) {
    const p = qProf.get(address) || { address, name: null, ls: 0 };
    const r = rankOf(p.ls), rv = rcache.get(address);
    return { address, name: p.name || short(address), custom: !!p.name, ls: p.ls || 0, rank: { id: r.id, glyph: r.glyph, name: r.name }, staff: isStaff(address), eyeHex: rv && rv.v.eyeHex || null, avatar: avOf(address) };
  }
  function setName(address, name, { fromGame = false } = {}) {
    // t974u: ручная смена в чате запрещена — имя только из профиля игры (fromGame / sync-name)
    // t1265u: уникальность через nameRegistry (игра + чат)
    if (!fromGame) return { error: 'Имя задаётся в профиле игры, не в чате' };
    name = clean(name).replace(/\s+/g, ' ');
    if (!name) return { error: 'Пустое имя' };
    if (!/^[\p{L}\p{N}_ .\-]{3,16}$/u.test(name)) return { error: 'Имя: 3–16 символов (буквы, цифры, _ . -)' };
    if (/^r[1-9A-HJ-NP-Za-km-z]{5,}/.test(name) && !name.startsWith(address.slice(0, 5))) return { error: 'Имя не должно выглядеть как чужой адрес' };
    prof(address);
    const p = qProf.get(address);
    if (p.name === name) return { ok: true, profile: pub(address), same: true };
    if (nameRegistry) {
      if (p.name) nameRegistry.release(address, p.name, { source: 'chat' });
      const r = nameRegistry.claim(address, name, { source: 'chat', at: now(), allowReserved: isStaff(address) });
      if (r.error) {
        if (p.name) nameRegistry.claim(address, p.name, { source: 'chat', at: p.name_at || now(), allowReserved: isStaff(address) });
        return { error: NAME_TAKEN, code: 'name-taken' };
      }
    }
    try { db.prepare('UPDATE profiles SET name=?, name_at=? WHERE address=?').run(name, now(), address); }
    catch {
      if (nameRegistry) {
        nameRegistry.release(address, name, { source: 'chat' });
        if (p.name) nameRegistry.claim(address, p.name, { source: 'chat', at: p.name_at || now(), allowReserved: isStaff(address) });
      }
      return { error: NAME_TAKEN, code: 'name-taken' };
    }
    return { ok: true, profile: pub(address) };
  }

  // ---- рейтинг LS (только игра) ----
  const insEv = db.prepare('INSERT OR IGNORE INTO rating_events(address,kind,points,ref,at) VALUES(?,?,?,?,?)');
  const addLs = db.prepare('UPDATE profiles SET ls = ls + ? WHERE address=?');
  function award(address, kind, points, ref) {
    points = Math.floor(+points || 0);
    if (!isAddr(address) || !points || !kind || !ref) return false;
    prof(address);
    const r = insEv.run(address, String(kind), points, String(ref), now());
    if (!r.changes) return false;
    addLs.run(points, address);
    return true;
  }
  const LS_PER = Math.max(1, Number(process.env.COMMS_LS_PER_COINS) || 10);
  const rating = {
    award,
    session: (address, key) => award(address, 'hunt_session', 1, key),               // +1 за охоту (раз на сессию)
    unload: (address, coins, ref) => award(address, 'unload', Math.max(1, Math.floor(coins / LS_PER)), ref),   // клад выгружен
    weeklyTop: (address, week) => award(address, 'top10_week', 5, week),             // заглушка: топ-10 недели (крон позже)
    ideaAccepted: (address, ideaId) => award(address, 'idea_accepted', 10, 'idea:' + ideaId),
    bugConfirmed: (address, ticketId) => award(address, 'bug_confirmed', 3, 'ticket:' + ticketId),
  };
  // обёртка над leaders (hunt-room): события игры → LS, сама таблица лидеров не меняется
  function wrapLeaders(leaders) {
    if (!leaders) return leaders;
    let unloadN = 0;
    return Object.assign(Object.create(leaders), {
      add(address, field, coins, name) { const r = leaders.add(address, field, coins, name); try { if (field === 'unloaded' && coins > 0) rating.unload(address, coins, now() + ':' + (++unloadN)); } catch (e) { log('[comms] ls ' + e.message); } try { if (field === 'unloaded' && coins > 0) trophyUnload(address, coins); } catch (e) { log('[comms] trophy ' + e.message); } return r; },
      session(address, key, name) { const r = leaders.session(address, key, name); try { if (key) rating.session(address, key); } catch (e) { log('[comms] ls ' + e.message); } return r; },
      top: (...a) => leaders.top(...a), flush: (...a) => leaders.flush(...a), _rows: (...a) => leaders._rows(...a),
    });
  }

  // ---- права ----
  const qMute = db.prepare('SELECT until FROM mutes WHERE address=?');
  const mutedUntil = a => { const m = qMute.get(a); return m && m.until > now() ? m.until : 0; };
  async function me(address) {
    prof(address); db.prepare('UPDATE profiles SET seen_at=? WHERE address=?').run(now(), address);
    const rv = await raven(address), st = isStaff(address), mu = mutedUntil(address);
    return { ...pub(address), hasRaven: rv.has, language: languageOf(address).language, canChooseLanguage: languageOf(address).canChooseLanguage, canPost: (rv.has || st) && !mu, mutedUntil: mu || null, licenseNo: rv.licenseNo };
  }
  const lastPost = new Map(), lastCh = new Map();
  // t1240u: медленный режим по каналу (сек), задаёт экипаж; базовый лимит 1 сообщение / 2 с остаётся для всех
  const qSet = db.prepare('SELECT value FROM settings WHERE key=?');
  const slowOf = ch => { const r = qSet.get('slow:' + ch); return r ? Math.max(0, Math.min(600, Number(r.value) | 0)) : 0; };
  async function perm(address, need) {   // права без учёта частоты
    if (isStaff(address)) return null;
    if (need === 'staff') return { error: 'Писать сюда может только экипаж', code: 403 };
    const mu = mutedUntil(address); if (mu) return { error: 'Мьют до ' + new Date(mu).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', code: 403 };
    if (need === 'raven' && !(await raven(address)).has) return { error: 'Без ворона — только чтение', code: 403 };
    return null;
  }
  async function gate(address, { need = 'raven', ch = null } = {}) {
    const p = await perm(address, need); if (p) return p;
    const t = lastPost.get(address) || 0;
    if (now() - t < GAP_MS) return { error: 'Не чаще 1 сообщения в 2 с', code: 429 };
    const slow = ch && !isStaff(address) ? slowOf(ch) : 0;
    if (slow * 1000 > GAP_MS) { const k = address + '|' + ch, tc = lastCh.get(k) || 0, left = Math.ceil((slow * 1000 - (now() - tc)) / 1000); if (left > 0) return { error: `Медленный режим: следующее сообщение через ${left} с`, code: 429 }; lastCh.set(k, now()); if (lastCh.size > 20000) lastCh.delete(lastCh.keys().next().value); }
    lastPost.set(address, now()); if (lastPost.size > 10000) lastPost.delete(lastPost.keys().next().value);
    return null;
  }
  function body(text, address, max = MAX_LEN, { allowEmpty = false } = {}) {
    const b = clean(text);
    if (!b) return allowEmpty ? { b: '' } : { error: 'Пустое сообщение' };
    if (b.length > max) return { error: `Не длиннее ${max} символов` };
    if (!isStaff(address) && /(https?:\/\/|www\.)/i.test(b) && rankOf((qProf.get(address) || {}).ls).id === 'cadet') return { error: 'Кадетам ссылки нельзя (tx-хэш можно)' };
    return { b };
  }

  // ---- WS ----
  const clients = new Set();   // { ws, address, staff }
  function inChat(address) { for (const c of clients) if (c.address === address) return true; return false; }
  const send = (c, m) => { try { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(m)); } catch {} };
  const bcast = (m, filter = () => true) => { for (const c of clients) if (filter(c)) send(c, m); };
  const online = () => new Set([...clients].map(c => c.address)).size;
  const bOnline = () => { const n = online(); bcast({ t: 'online', n }); bPresence(); };
  // t1264u: who's online roster (signed-in chat clients only). No full wallets in payload names; address kept for profile/@mention.
  function fmtLeft(ms) { ms = Math.max(0, Math.floor(+ms || 0)); const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  const AWAY_MS = 3 * 60 * 1000, OFFLINE_MS = 60 * 1000, RECENT_MS = 7 * 24 * 60 * 60 * 1000;
  const availRank = { online: 0, away: 1, offline: 2 };
  const shortDisp = a => { const s = String(a || ''); return s.length > 10 ? s.slice(0, 6) + '…' + s.slice(-4) : s; };
  function availOf(c, t0) {
    const lastSeen = Math.max(c.lastSeen || 0, c.lastInput || 0, 0);
    const dead = !c.ws || c.ws.readyState !== 1 || (lastSeen && (t0 - lastSeen) > OFFLINE_MS);
    if (dead) return { status: 'offline', lastSeen };
    if (c.gotActivity && (c.visible === false || (t0 - (c.lastInput || 0)) > AWAY_MS)) return { status: 'away', lastSeen };
    return { status: 'online', lastSeen };
  }
  function rosterList() {
    const t0 = now(), best = new Map(), rows = [], seen = new Set();
    for (const c of clients) {
      const a = availOf(c, t0), cur = best.get(c.address);
      if (!cur || availRank[a.status] < availRank[cur.status] || (a.status === cur.status && a.lastSeen > cur.lastSeen)) best.set(c.address, a);
    }
    const push = (address, st) => {
      if (seen.has(address) || !address) return;
      prof(address);
      const p = pub(address);
      rows.push({ address, name: p.custom ? p.name : shortDisp(address), rating: p.ls || 0, status: st.status, lastSeen: st.lastSeen || null });
      seen.add(address);
    };
    for (const [address, st] of best) if (st.status !== 'offline') push(address, st);
    for (const [address, st] of best) if (st.status === 'offline') push(address, st);
    try {
      const recents = db.prepare('SELECT address, seen_at FROM profiles WHERE seen_at IS NOT NULL AND seen_at >= ?').all(t0 - RECENT_MS);
      for (const r of recents) if (!seen.has(r.address)) push(r.address, { status: 'offline', lastSeen: r.seen_at || null });
    } catch {}
    const order = { online: 0, away: 1, offline: 2 };
    rows.sort((a, b) => (order[a.status] - order[b.status]) || String(a.name).localeCompare(String(b.name), 'en') || ((b.rating || 0) - (a.rating || 0)));
    return { roster: rows, onlineN: rows.filter(r => r.status === 'online').length, awayN: rows.filter(r => r.status === 'away').length };
  }

  // t1499u: roster = online/away/offline for the game chip; players[] stays the t1264 chat shape.
  function presenceList() {
    const hunt = (typeof huntPresence === 'function' ? huntPresence() : null) || { phase: null, leftMs: 0, peers: [] };
    const byHunt = new Map();
    for (const p of hunt.peers || []) if (p && p.address) byHunt.set(p.address, p);
    const addrs = new Set([...clients].map(c => c.address));
    for (const a of byHunt.keys()) addrs.add(a); // show hunters even if chat tab closed? No — only signed-in chat users.
    // Only addresses with an open chat WS (signed-in chat users).
    const chatOnly = new Set([...clients].map(c => c.address));
    const rows = [];
    for (const address of chatOnly) {
      prof(address);
      const p = pub(address);
      const h = byHunt.get(address);
      let status = 'chat', leftMs = 0;
      if (h) {
        if (h.status === 'hunt') { status = 'hunt'; leftMs = h.leftMs || hunt.leftMs || 0; }
        else if (h.status === 'lobby') status = 'lobby';
        else status = 'spectator';
      }
      rows.push({
        address,
        name: p.name,
        custom: !!p.custom,
        rank: p.rank,
        staff: !!p.staff,
        avatar: p.avatar || null,
        eyeHex: p.eyeHex || null,
        status,
        leftMs,
        left: status === 'hunt' ? fmtLeft(leftMs) : null,
      });
    }
    const order = { hunt: 0, lobby: 1, chat: 2, spectator: 3 };
    rows.sort((a, b) => (order[a.status] - order[b.status]) || String(a.name).localeCompare(String(b.name), 'ru'));
    const ro = rosterList();
    return { n: chatOnly.size, phase: hunt.phase || null, players: rows, roster: ro.roster, onlineN: ro.onlineN, awayN: ro.awayN };
  }
  let _presAt = 0;
  function bPresence(force = false) {
    const t0 = now();
    if (!force && t0 - _presAt < 800) return;
    _presAt = t0;
    const payload = { t: 'presence', ...presenceList() };
    bcast(payload); // all signed-in chat WS clients
  }

  // ---- вложения (t1240u) ----
  const attOut = r => ({ id: r.id, mime: r.mime, w: r.w, h: r.h, tw: r.tw, th: r.th, size: r.size });
  const qAttMsg = db.prepare('SELECT * FROM attachments WHERE msg_id=? AND deleted=0 ORDER BY created_at, id');
  const qAttTmsg = db.prepare('SELECT * FROM attachments WHERE tmsg_id=? AND deleted=0 ORDER BY created_at, id');
  const mediaPath = (r, thumb) => join(mediaDir, thumb ? r.id + '.t.webp' : r.id + '.' + r.ext);
  function dropFiles(r) { for (const t of [false, true]) { try { unlinkSync(mediaPath(r, t)); } catch {} } }
  function dropAtt(where, ...args) {
    const rows = db.prepare('SELECT * FROM attachments WHERE deleted=0 AND ' + where).all(...args);
    for (const r of rows) { dropFiles(r); db.prepare('UPDATE attachments SET deleted=1 WHERE id=?').run(r.id); }
    return rows.length;
  }
  let encBusy = 0; const encQ = [];   // t1248u: 1 декодирование за раз (1 vCPU), ≤4 в очереди, ожидание ≤20 с
  const encAcquire = () => { if (encBusy < 1) { encBusy++; return Promise.resolve(true); } if (encQ.length >= UPL.encWaitMax) return Promise.resolve(false);
    return new Promise(ok => { const w = { ok, t: setTimeout(() => { const i = encQ.indexOf(w); if (i >= 0) encQ.splice(i, 1); ok(false); }, UPL.encWaitMs) }; encQ.push(w); }); };
  const encRelease = () => { const w = encQ.shift(); if (w) { clearTimeout(w.t); w.ok(true); } else encBusy--; };
  // t1248u: квота хранилища картинок и свободное место на диске
  function storageFull() {
    try { const u = db.prepare('SELECT COALESCE(SUM(size),0) n, COUNT(*) c FROM attachments WHERE deleted=0').get(); const av = db.prepare('SELECT COUNT(*) c FROM avatars').get().c; if (u.n + u.c * 40000 + av * 40000 > UPL.quotaBytes) return true; } catch {}
    try { const f = statfsSync(mediaDir); if (f.bavail * f.bsize < UPL.minFreeBytes) return true; } catch {}
    return false;
  }
  async function upload(address, buf, { ctx, ch, ticketId } = {}) {
    const sharp = loadSharp(log);
    if (!sharp) return { error: 'Картинки временно недоступны', code: 503 };
    const st = isStaff(address);
    if (ctx === 'msg') {
      const c = chOf(ch); if (!c || c.kind !== 'chat' || !c.images) return { error: 'В этом канале картинки нельзя', code: 400 };
      const p = await perm(address, c.write); if (p) return p;
      ticketId = null;
    } else if (ctx === 'ticket') {
      ch = 'tickets';
      if (ticketId) { const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId); if (!canSee(address, t)) return { error: 'Нет доступа', code: 404 }; }
      else ticketId = null;
      const p = await perm(address, 'any'); if (p) return p;
    } else return { error: 'bad ctx', code: 400 };
    if (!st) { const n = db.prepare('SELECT COUNT(*) n FROM attachments WHERE address=? AND created_at>?').get(address, now() - DAY).n; if (n >= IMG.perDay) return { error: `Лимит: ${IMG.perDay} картинок в сутки`, code: 429 }; }
    if (!buf || !buf.length) return { error: 'Пустой файл', code: 400 };
    if (buf.length > IMG.maxBytes) return { error: 'Картинка больше 5 МБ', code: 413 };
    const kind = sniffImage(buf); if (!kind) return { error: 'Только PNG, JPEG или WebP', code: 415 };
    if (storageFull()) return { error: 'Хранилище картинок заполнено', code: 507 };
    if (!(await encAcquire())) return { error: 'Сервер занят, повтори через пару секунд', code: 503 };
    let full, thumb;
    try {
      const opt = { limitInputPixels: IMG.maxPixels, failOn: 'error', sequentialRead: true };
      const meta = await sharp(buf, opt).metadata();
      if (meta.format !== kind.fmt) return { error: 'Только PNG, JPEG или WebP', code: 415 };
      // пересохранение: поворот по EXIF, ≤2560 px по длинной стороне, БЕЗ метаданных (EXIF/GPS/XMP/ICC-текст не копируются)
      let p = sharp(buf, opt).rotate().resize({ width: IMG.maxSide, height: IMG.maxSide, fit: 'inside', withoutEnlargement: true });
      p = kind.fmt === 'png' ? p.png({ compressionLevel: 9 }) : kind.fmt === 'jpeg' ? p.jpeg({ quality: 85, mozjpeg: true }) : p.webp({ quality: 85 });
      full = await p.toBuffer({ resolveWithObject: true });
      thumb = await sharp(full.data).resize({ width: IMG.thumb, height: IMG.thumb, fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toBuffer({ resolveWithObject: true });
    } catch (e) { log('[comms] img ' + String(e.message).slice(0, 120)); return { error: 'Файл повреждён или не картинка', code: 415 }; }
    finally { encRelease(); }
    const id = randomBytes(16).toString('hex'), r = { id, ext: kind.ext };
    try {
      for (const [t, data] of [[false, full.data], [true, thumb.data]]) { const f = mediaPath(r, t), tmp = f + '.tmp-' + process.pid; writeFileSync(tmp, data, { mode: 0o600 }); renameSync(tmp, f); }
    } catch (e) { dropFiles(r); log('[comms] img write ' + e.message); return { error: 'Не удалось сохранить картинку', code: 500 }; }
    db.prepare('INSERT INTO attachments(id,address,ctx,channel,ticket_id,mime,ext,w,h,size,tw,th,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, address, ctx, ch, ticketId, kind.mime, kind.ext, full.info.width, full.info.height, full.data.length, thumb.info.width, thumb.info.height, now());
    return { ok: true, att: attOut(db.prepare('SELECT * FROM attachments WHERE id=?').get(id)) };
  }
  // проверка списка вложений перед отправкой: свои, не привязанные, тот же канал/тикет, ≤3
  function takeAtts(address, ids, { ctx, ch, ticketId = null }) {
    if (ids == null) return { rows: [] };
    if (!Array.isArray(ids)) return { error: 'bad attachments', code: 400 };
    ids = [...new Set(ids.map(String))];
    if (ids.length > IMG.perMsg) return { error: `Не больше ${IMG.perMsg} картинок в сообщении`, code: 400 };
    const rows = [];
    for (const id of ids) {
      const r = /^[0-9a-f]{32}$/.test(id) ? db.prepare('SELECT * FROM attachments WHERE id=?').get(id) : null;
      if (!r || r.deleted || r.address !== address || r.msg_id != null || r.tmsg_id != null || r.ctx !== ctx || now() - r.created_at > IMG.pendingMs) return { error: 'Картинка не найдена — прикрепи заново', code: 400 };
      if (ctx === 'msg' && r.channel !== ch) return { error: 'Картинка не найдена — прикрепи заново', code: 400 };
      if (ctx === 'ticket' && r.ticket_id != null && r.ticket_id !== ticketId) return { error: 'Картинка не найдена — прикрепи заново', code: 400 };
      rows.push(r);
    }
    return { rows };
  }
  function canSeeAtt(address, r) {
    if (!r || r.deleted) return false;
    if (r.msg_id == null && r.tmsg_id == null) return r.address === address;   // ещё не отправлена — только автор
    if (r.ctx === 'ticket') { const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(r.ticket_id); return canSee(address, t); }
    const m = db.prepare('SELECT deleted FROM messages WHERE id=?').get(r.msg_id); return !!m && !m.deleted;
  }

  // ---- аватар профиля (t1244u) ----
  const avPath = (h, size) => join(avDir, h + '-' + size + '.webp');
  const AV_RE = /^[0-9a-f]{32}$/;
  function avDropIfUnused(h) { if (!h || db.prepare('SELECT 1 FROM avatars WHERE hash=?').get(h)) return; for (const z of AV.sizes) { try { unlinkSync(avPath(h, z)); } catch {} } }
  const avChanges = address => db.prepare("SELECT COUNT(*) n FROM avatar_log WHERE by=? AND address=? AND at>?").get(address, address, now() - DAY).n;
  async function avatarSet(address, buf) {
    const sharp = loadSharp(log); if (!sharp) return { error: 'Картинки временно недоступны', code: 503 };
    const p = await perm(address, 'raven'); if (p) return p;
    if (!isStaff(address) && avChanges(address) >= AV.perDay) return { error: `Лимит: ${AV.perDay} смен аватара в сутки`, code: 429 };
    if (!buf || !buf.length) return { error: 'Пустой файл', code: 400 };
    if (buf.length > AV.maxBytes) return { error: 'Картинка больше 5 МБ', code: 413 };
    const kind = sniffImage(buf); if (!kind) return { error: 'Только PNG, JPEG или WebP', code: 415 };
    if (storageFull()) return { error: 'Хранилище картинок заполнено', code: 507 };
    if (!(await encAcquire())) return { error: 'Сервер занят, повтори через пару секунд', code: 503 };
    const out = {};
    try {
      const opt = { limitInputPixels: AV.maxPixels, failOn: 'error', sequentialRead: true };
      const meta = await sharp(buf, opt).metadata();
      if (meta.format !== kind.fmt) return { error: 'Только PNG, JPEG или WebP', code: 415 };
      if (Math.min(meta.width || 0, meta.height || 0) < AV.minSide) return { error: 'Картинка меньше 32×32', code: 400 };
      // поворот по EXIF → квадрат по центру → WebP q80; метаданные (EXIF/GPS/XMP) не копируются
      for (const z of AV.sizes) out[z] = await sharp(buf, opt).rotate().resize(z, z, { fit: 'cover', position: 'centre' }).webp({ quality: AV.quality, effort: 4 }).toBuffer();
    } catch (e) { log('[comms] avatar ' + String(e.message).slice(0, 120)); return { error: 'Файл повреждён или не картинка', code: 415 }; }
    finally { encRelease(); }
    const h = createHash('sha256').update(out[256]).update(out[64]).digest('hex').slice(0, 32);
    try { for (const z of AV.sizes) { const f = avPath(h, z); if (existsSync(f)) continue; const tmp = f + '.tmp-' + process.pid; writeFileSync(tmp, out[z], { mode: 0o600 }); renameSync(tmp, f); } }
    catch (e) { log('[comms] avatar write ' + e.message); avDropIfUnused(h); return { error: 'Не удалось сохранить картинку', code: 500 }; }
    prof(address);
    const old = qAv.get(address);
    db.prepare('INSERT INTO avatars(address,hash,at) VALUES(?,?,?) ON CONFLICT(address) DO UPDATE SET hash=excluded.hash, at=excluded.at').run(address, h, now());
    db.prepare('INSERT INTO avatar_log(address,action,by,hash,at) VALUES(?,?,?,?,?)').run(address, 'set', address, h, now());
    if (old && old.hash !== h) avDropIfUnused(old.hash);
    bcast({ t: 'avatar', address, avatar: avUrl(h) });
    return { ok: true, avatar: avUrl(h), sizes: AV.sizes, left: isStaff(address) ? null : Math.max(0, AV.perDay - avChanges(address)) };
  }
  function avatarRemove(address, who) {   // своё — всегда можно; чужое — только экипаж
    who = who || address;
    if (who !== address && !isStaff(address)) return { error: 'Только экипаж', code: 403 };
    if (!isAddr(who)) return { error: 'bad address', code: 400 };
    const old = qAv.get(who); if (!old) return { ok: true, avatar: null, already: true };
    db.prepare('DELETE FROM avatars WHERE address=?').run(who);
    db.prepare('INSERT INTO avatar_log(address,action,by,hash,at) VALUES(?,?,?,?,?)').run(who, who === address ? 'remove' : 'mod_remove', address, old.hash, now());
    avDropIfUnused(old.hash);
    bcast({ t: 'avatar', address: who, avatar: null });
    return { ok: true, avatar: null };
  }

  // ---- сообщения ----
  const qMsg = db.prepare('SELECT * FROM messages WHERE id=?');
  const qReact = db.prepare('SELECT emoji, COUNT(*) n, MAX(address=?) mine FROM reactions WHERE msg_id=? GROUP BY emoji');
  const reactsOf = (id, viewer = '') => qReact.all(viewer, id).map(r => ({ e: r.emoji, n: r.n, mine: !!r.mine })).sort((a, b) => (a.e === VOTE ? -1 : b.e === VOTE ? 1 : REACTIONS.indexOf(a.e) - REACTIONS.indexOf(b.e)));
  function replyOut(id) {
    const r = id ? qMsg.get(id) : null; if (!r) return null;
    return { id: r.id, deleted: !!r.deleted, name: pub(r.address).name, snippet: r.deleted ? null : (r.body || '').slice(0, 90), atts: r.deleted ? 0 : qAttMsg.all(r.id).length };
  }
  const msgOut = (r, viewer = '') => ({ id: r.id, ch: r.channel, at: r.created_at, body: r.deleted ? null : r.body, deleted: !!r.deleted, from: pub(r.address),
    kind: r.kind || null, reply: r.reply_to ? replyOut(r.reply_to) : null, pinned: !!r.pinned_at, mentions: r.mentions ? JSON.parse(r.mentions) : [], mnames: r.mentions ? JSON.parse(r.mentions).map(a => (qProf.get(a) || {}).name).filter(Boolean) : [],
    editedAt: r.edited_at || null, editCount: r.edit_count || 0,
    atts: r.deleted ? [] : qAttMsg.all(r.id).map(attOut), reactions: r.deleted ? [] : reactsOf(r.id, viewer) });
  function history(ch, before, limit = 60, viewer = '') {
    limit = Math.max(1, Math.min(200, limit | 0 || 60));
    const rows = before ? db.prepare('SELECT * FROM messages WHERE channel=? AND id<? AND deleted=0 ORDER BY id DESC LIMIT ?').all(ch, before, limit)
      : db.prepare('SELECT * FROM messages WHERE channel=? AND deleted=0 ORDER BY id DESC LIMIT ?').all(ch, limit);
    return rows.reverse().map(r => msgOut(r, viewer));
  }
  // t1243u: индекс имён (только заданные в игре имена). NOCASE в SQLite только ASCII — сравнение в JS (кириллица)
  const qNames = db.prepare('SELECT address, name, ls FROM profiles WHERE name IS NOT NULL LIMIT 20000');
  function nameRows() { return qNames.all().map(r => ({ address: r.address, name: String(r.name), lo: String(r.name).toLowerCase(), ls: r.ls || 0 })); }
  function nameMap() { const m = new Map(); for (const x of nameRows()) { const a = m.get(x.lo); a ? a.push(x) : m.set(x.lo, [x]); } return m; }
  const NMC = /[\p{L}\p{N}_]/u;
  // @Имя — самое длинное совпадение с существующим именем (имена 3–16 символов, можно с пробелами/точкой/дефисом)
  function mentionsIn(text) {
    const s = String(text || ''), out = new Set(); let map = null;
    // t1263u: полный r-адрес после @ тоже резолвится (имена — как раньше)
    for (const m of s.matchAll(/(^|[^\p{L}\p{N}_])@(r[1-9A-HJ-NP-Za-km-z]{24,34})(?![\p{L}\p{N}_])/gu)) {
      if (isAddr(m[2])) out.add(m[2]);
      if (out.size >= 10) return [...out];
    }
    for (const m of s.matchAll(/(^|[^\p{L}\p{N}_])@(?=[\p{L}\p{N}_])/gu)) {
      map = map || nameMap();
      const at = m.index + m[0].length, seg = s.slice(at, at + 34);
      const addrHit = seg.match(/^r[1-9A-HJ-NP-Za-km-z]{24,34}/);
      if (addrHit && isAddr(addrHit[0])) continue; // уже учтён выше
      const nameSeg = seg.slice(0, 16);
      for (let L = nameSeg.length; L >= 3; L--) {
        const cand = nameSeg.slice(0, L); if (/[\s.\-]$/.test(cand)) continue;
        const hit = map.get(cand.toLowerCase()); if (!hit) continue;
        const n0 = s.charAt(at + L), n1 = s.charAt(at + L + 1);
        if (n0 && NMC.test(n0)) continue;
        if (n0 && /[.\-]/.test(n0) && n1 && NMC.test(n1)) continue;
        for (const x of hit) out.add(x.address);
        break;
      }
      if (out.size >= 10) break;
    }
    return [...out];
  }
  // t1243u: подсказки для «@…»: префикс имени (без учёта регистра, кириллица/латиница) или префикс адреса.
  // Порядок: недавние участники канала/тикета → экипаж → остальные (по LS). Ответ — только имя, ранг, глаз ворона, флаг экипажа.
  const sugHits = new Map(), SUG_MAX = 8;
  function suggest(address, { q = '', ch = '', ticketId = 0 } = {}) {
    const t = now(), h = (sugHits.get(address) || []).filter(x => t - x < 10000);
    if (h.length >= 40) return { error: 'Слишком много запросов подсказок', code: 429 };
    h.push(t); sugHits.delete(address); sugHits.set(address, h); if (sugHits.size > 5000) sugHits.delete(sugHits.keys().next().value);
    q = clean(q).replace(/^@/, '').replace(/\s+/g, ' ').slice(0, 16); const lo = q.toLowerCase();
    const addrQ = /^r[1-9A-HJ-NP-Za-km-z]{3,33}$/.test(q) ? q : null;
    let scope = null; const recent = new Map();
    if (ticketId) {
      const tk = db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId); if (!canSee(address, tk)) return { error: 'Нет доступа', code: 404 };
      scope = new Set([tk.address, ...staff]);   // в тикете — только его участники (автор и экипаж)
      db.prepare('SELECT address, MAX(id) mx FROM ticket_msgs WHERE ticket_id=? GROUP BY address ORDER BY mx DESC LIMIT 50').all(ticketId).forEach((r, i) => { recent.set(r.address, i); scope.add(r.address); });
    } else if (ch) {
      if (!CHAT.has(ch)) return { error: 'bad channel', code: 400 };
      db.prepare("SELECT address, MAX(id) mx FROM messages WHERE channel=? AND deleted=0 AND kind IS NULL GROUP BY address ORDER BY mx DESC LIMIT 50").all(ch).forEach((r, i) => recent.set(r.address, i));
    }
    const rows = nameRows().filter(x => x.address !== address && (!scope || scope.has(x.address)) && (x.lo.startsWith(lo) || (addrQ && x.address.startsWith(addrQ))));
    const pri = x => recent.has(x.address) ? recent.get(x.address) : isStaff(x.address) ? 1000 : 2000;
    rows.sort((a, b) => pri(a) - pri(b) || (a.lo.startsWith(lo) ? 0 : 1) - (b.lo.startsWith(lo) ? 0 : 1) || b.ls - a.ls || a.lo.localeCompare(b.lo));
    return { ok: true, q, items: rows.slice(0, SUG_MAX).map(x => { const r = rankOf(x.ls), rv = rcache.get(x.address); return { name: x.name, rank: { id: r.id, glyph: r.glyph, name: r.name }, staff: isStaff(x.address), eyeHex: rv && rv.v.eyeHex || null, avatar: avOf(x.address), recent: recent.has(x.address) }; }) };
  }
  async function post(address, ch, text, { replyTo = null, atts = null } = {}) {
    const c = chOf(ch); if (!c || c.kind !== 'chat') return { error: 'Канал только для чтения', code: 400 };
    if (atts && atts.length && !c.images) return { error: 'В этом канале картинки нельзя', code: 400 };
    const pre = await perm(address, c.write); if (pre) return pre;
    const ta = takeAtts(address, atts, { ctx: 'msg', ch }); if (ta.error) return ta;
    const v = body(text, address, isStaff(address) ? MAX_LEN_STAFF : MAX_LEN, { allowEmpty: ta.rows.length > 0 }); if (v.error) return { ...v, code: 400 };
    let rt = null;
    if (replyTo) { const r = qMsg.get(Number(replyTo) || 0); if (!r || r.deleted || r.channel !== ch) return { error: 'Сообщение для ответа не найдено', code: 400 }; rt = r.id; }
    const g = await gate(address, { need: c.write, ch }); if (g) return g;
    const men = mentionsIn(v.b);
    const n = now();
    const r = db.prepare('INSERT INTO messages(channel,address,body,created_at,reply_to,mentions) VALUES(?,?,?,?,?,?)').run(ch, address, v.b, n, rt, men.length ? JSON.stringify(men) : null);
    for (const a of ta.rows) db.prepare('UPDATE attachments SET msg_id=?, bound_at=? WHERE id=?').run(r.lastInsertRowid, n, a.id);
    const m = msgOut(qMsg.get(r.lastInsertRowid));
    bcast({ t: 'msg', m });
    if (men.length) bcast({ t: 'mention', ch, id: m.id, from: m.from.name }, cl => men.includes(cl.address) && cl.address !== address);
    if (ch === 'bugs') emit('bug', { id: m.id, from: m.from.name, text: v.b, atts: ta.rows.length });
    const crewMen = men.filter(a => isStaff(a) && a !== address); if (crewMen.length) emit('crew_mention', { id: m.id, ch, from: m.from.name, crew: crewMen.map(a => pub(a).name), text: v.b });
    // t1865: Evergram ping if the mentioned player is not connected to chat. Any known nick→wallet; opt-in not required.
    for (const a of men) { if (a !== address) { try { emitMention({ id: m.id, from: m.from.name, channel: ch, text: v.b, to: a, inChat: inChat(a) }); } catch {} } }
    return { ok: true, m };
  }

  // t1260u+t1261u: правка текста. Игрок — только своё, 24ч, MAX_LEN. Экипаж — своё без окна 24ч, до MAX_LEN_STAFF.
  // Чужой текст в UI не правится. /mod/edit — только экипаж (Lexx по приказу капитана): правит любое, история+bcast.
  const editHits = new Map();
  function editRate(address) {
    const t = now(), h = (editHits.get(address) || []).filter(x => t - x < 60000);
    if (h.length >= EDIT_PER_MIN) return { error: 'Слишком много правок', code: 429 };
    h.push(t); editHits.delete(address); editHits.set(address, h); if (editHits.size > 5000) editHits.delete(editHits.keys().next().value);
    return null;
  }
  async function applyEdit(editor, r, text, { asStaffLen = false } = {}) {
    const hasAtt = qAttMsg.all(r.id).length > 0;
    const max = asStaffLen || isStaff(editor) ? MAX_LEN_STAFF : MAX_LEN;
    const v = body(text, editor, max, { allowEmpty: hasAtt }); if (v.error) return { ...v, code: 400 };
    if (v.b === (r.body || '')) return { ok: true, m: msgOut(r, editor), unchanged: true };
    const oldMen = r.mentions ? JSON.parse(r.mentions) : [];
    const men = mentionsIn(v.b);
    const n = now();
    const pinnedAt = r.pinned_at, pinnedBy = r.pinned_by;
    db.prepare('INSERT INTO message_edits(msg_id,address,body_before,body_after,at) VALUES(?,?,?,?,?)').run(r.id, editor, r.body || '', v.b, n);
    db.prepare('UPDATE messages SET body=?, mentions=?, edited_at=?, edit_count=COALESCE(edit_count,0)+1 WHERE id=?').run(v.b, men.length ? JSON.stringify(men) : null, n, r.id);
    // pin columns untouched by UPDATE above — preserved
    if (pinnedAt && !qMsg.get(r.id).pinned_at) db.prepare('UPDATE messages SET pinned_at=?, pinned_by=? WHERE id=?').run(pinnedAt, pinnedBy, r.id);
    const m = msgOut(qMsg.get(r.id), editor);
    bcast({ t: 'edit', m });
    // t1263u: new @ from edit → one WS mention (no crew_mention email)
    const newly = men.filter(a => !oldMen.includes(a) && a !== editor);
    if (newly.length) bcast({ t: 'mention', ch: r.channel, id: m.id, from: m.from.name, edit: true }, cl => newly.includes(cl.address));
    // t1865: new @ from edit — Evergram only if the player is not in chat
    for (const a of newly) { try { emitMention({ id: m.id, from: m.from.name, channel: r.channel, text: v.b, to: a, inChat: inChat(a) }); } catch {} }
    return { ok: true, m };
  }
  async function edit(address, id, text) {
    const r = qMsg.get(Number(id) || 0); if (!r) return { error: 'Нет сообщения', code: 404 };
    if (r.deleted) return { error: 'Удалено', code: 400 };
    if (r.kind) return { error: 'Системное сообщение нельзя править', code: 400 };
    if (r.address !== address) return { error: 'Править может только автор', code: 403 };
    const mu = mutedUntil(address); if (mu) return { error: 'Мьют до ' + new Date(mu).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', code: 403 };
    const staffAuthor = isStaff(address);
    if (!staffAuthor && now() - r.created_at > EDIT_MS) return { error: 'Править можно только 24 часа', code: 400 };
    const c = chOf(r.channel); if (!c || c.kind !== 'chat') return { error: 'Канал только для чтения', code: 400 };
    const pre = await perm(address, c.write); if (pre) return pre;
    const rate = editRate(address); if (rate) return rate;
    return applyEdit(address, r, text, { asStaffLen: staffAuthor });
  }
  async function modEdit(address, id, text) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    const r = qMsg.get(Number(id) || 0); if (!r) return { error: 'Нет сообщения', code: 404 };
    if (r.deleted) return { error: 'Удалено', code: 400 };
    if (r.kind) return { error: 'Системное сообщение нельзя править', code: 400 };
    const rate = editRate(address); if (rate) return rate;
    return applyEdit(address, r, text, { asStaffLen: true });
  }
  function editHistory(address, id) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    const r = qMsg.get(Number(id) || 0); if (!r) return { error: 'Нет сообщения', code: 404 };
    const rows = db.prepare('SELECT id, body_before, body_after, at, address FROM message_edits WHERE msg_id=? ORDER BY id').all(r.id);
    return { ok: true, id: r.id, edits: rows.map(x => ({ id: x.id, at: x.at, from: pub(x.address), before: x.body_before, after: x.body_after })) };
  }

  // реакции (и ▲ «у меня тоже» в «Багах»)
  async function react(address, id, emoji, on) {
    const r = qMsg.get(Number(id) || 0); if (!r || r.deleted) return { error: 'Нет сообщения', code: 404 };
    const c = chOf(r.channel);
    const allowed = emoji === VOTE ? !!(c && c.votes) : REACTIONS.includes(emoji);
    if (!allowed) return { error: 'bad emoji', code: 400 };
    const p = await perm(address, 'raven'); if (p) return emoji === VOTE ? { error: 'Голосовать может только пилот с вороном', code: 403 } : p;
    if (on) db.prepare('INSERT OR IGNORE INTO reactions(msg_id,address,emoji,at) VALUES(?,?,?,?)').run(r.id, address, emoji, now());
    else db.prepare('DELETE FROM reactions WHERE msg_id=? AND address=? AND emoji=?').run(r.id, address, emoji);
    const reactions = reactsOf(r.id, address);
    bcast({ t: 'react', id: r.id, ch: r.channel, reactions: reactions.map(x => ({ e: x.e, n: x.n })), who: address, emoji, on: !!on });
    return { ok: true, id: r.id, reactions };
  }
  // закрепы (экипаж)
  function pin(address, id, on) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    const r = qMsg.get(Number(id) || 0); if (!r || r.deleted || !CHAT.has(r.channel)) return { error: 'Нет сообщения', code: 404 };
    if (on) { const n = db.prepare('SELECT COUNT(*) n FROM messages WHERE channel=? AND pinned_at IS NOT NULL AND deleted=0').get(r.channel).n; if (n >= 20 && !r.pinned_at) return { error: 'Не больше 20 закрепов в канале', code: 400 }; db.prepare('UPDATE messages SET pinned_at=?, pinned_by=? WHERE id=?').run(now(), address, r.id); }
    else db.prepare('UPDATE messages SET pinned_at=NULL, pinned_by=NULL WHERE id=?').run(r.id);
    bcast({ t: 'pin', ch: r.channel, id: r.id, on: !!on });
    return { ok: true };
  }
  const pins = (ch, viewer) => CHAT.has(ch) ? db.prepare('SELECT * FROM messages WHERE channel=? AND pinned_at IS NOT NULL AND deleted=0 ORDER BY pinned_at DESC LIMIT 20').all(ch).map(r => msgOut(r, viewer)) : [];
  // непрочитанное: метка последнего прочитанного id по каналу (первый заход — всё старое прочитано)
  const qRead = db.prepare('SELECT last_id FROM reads WHERE address=? AND channel=?');
  const upRead = db.prepare('INSERT INTO reads(address,channel,last_id) VALUES(?,?,?) ON CONFLICT(address,channel) DO UPDATE SET last_id=MAX(last_id, excluded.last_id)');
  function unread(address) {
    const out = {};
    for (const c of CHANNELS) {
      if (c.kind === 'tickets') { out[c.id] = isStaff(address) ? db.prepare("SELECT COUNT(*) n FROM tickets WHERE status='waiting_staff'").get().n : db.prepare("SELECT COUNT(*) n FROM tickets WHERE address=? AND status='answered'").get(address).n; continue; }
      const tbl = c.kind === 'ideas' ? 'ideas' : 'messages', chq = c.kind === 'ideas' ? '' : ' AND channel=?', a = c.kind === 'ideas' ? [] : [c.id];
      let r = qRead.get(address, c.id);
      if (!r) { const mx = db.prepare(`SELECT COALESCE(MAX(id),0) m FROM ${tbl} WHERE 1=1${chq}`).get(...a).m; upRead.run(address, c.id, mx); r = { last_id: mx }; }
      out[c.id] = Math.min(99, db.prepare(`SELECT COUNT(*) n FROM ${tbl} WHERE id>? AND deleted=0 AND address!=?${chq}`).get(r.last_id, address, ...a).n);
    }
    return out;
  }
  function markRead(address, ch, id) { const c = chOf(ch); if (!c || c.kind === 'tickets') return { error: 'bad channel', code: 400 }; id = Math.max(0, Number(id) | 0); upRead.run(address, ch, id); return { ok: true }; }
  // медленный режим (экипаж)
  function setSlow(address, ch, sec) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    if (!CHAT.has(ch)) return { error: 'bad channel', code: 400 };
    sec = Math.max(0, Math.min(600, Math.floor(+sec || 0)));
    db.prepare('INSERT INTO settings(key,value,by,at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, by=excluded.by, at=excluded.at').run('slow:' + ch, String(sec), address, now());
    bcast({ t: 'slow', ch, sec });
    return { ok: true, ch, sec };
  }
  // жалобы
  async function report(address, id, reason) {
    const r = qMsg.get(Number(id) || 0); if (!r || r.deleted) return { error: 'Нет сообщения', code: 404 };
    if (r.address === address) return { error: 'Нельзя пожаловаться на своё сообщение', code: 400 };
    if (!isStaff(address) && mutedUntil(address)) return { error: 'Мьют', code: 403 };
    if (db.prepare('SELECT COUNT(*) n FROM reports WHERE reporter=? AND at>?').get(address, now() - DAY).n >= 20) return { error: 'Лимит жалоб на сегодня', code: 429 };
    const ins = db.prepare('INSERT OR IGNORE INTO reports(msg_id,reporter,reason,at,body_at_report) VALUES(?,?,?,?,?)').run(r.id, address, clean(reason).replace(/\s+/g, ' ').slice(0, 200) || null, now(), r.deleted ? null : (r.body || null));
    if (ins.changes) { bcast({ t: 'report', n: openReports() }, c => c.staff); emit('report', { msgId: r.id, ch: r.channel, from: pub(address).name, author: pub(r.address).name, reason: clean(reason).slice(0, 200), snippet: r.body || '' }); }
    return { ok: true, already: !ins.changes };
  }
  const openReports = () => db.prepare("SELECT COUNT(DISTINCT msg_id) n FROM reports WHERE status='open'").get().n;
  function reportsList(address) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    const rows = db.prepare("SELECT msg_id, COUNT(*) n, MIN(at) first, MAX(at) last FROM reports WHERE status='open' GROUP BY msg_id ORDER BY last DESC LIMIT 100").all();
    return { ok: true, n: rows.length, reports: rows.map(x => { const m = qMsg.get(x.msg_id); return { msgId: x.msg_id, n: x.n, first: x.first, last: x.last, m: m ? msgOut(m) : null, bodyAtReport: (db.prepare("SELECT body_at_report FROM reports WHERE msg_id=? AND status='open' AND body_at_report IS NOT NULL ORDER BY at LIMIT 1").get(x.msg_id) || {}).body_at_report || null, by: db.prepare("SELECT reporter, reason, at, body_at_report FROM reports WHERE msg_id=? AND status='open' ORDER BY at LIMIT 10").all(x.msg_id).map(y => ({ from: pub(y.reporter), reason: y.reason, at: y.at, bodyAtReport: y.body_at_report || null })) }; }) };
  }
  function resolveReport(address, msgId, action) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    msgId = Number(msgId) || 0;
    if (action === 'delete') { const d = del(address, msgId); if (d.error) return d; }
    else if (action !== 'dismiss') return { error: 'bad action', code: 400 };
    db.prepare("UPDATE reports SET status=?, resolved_by=?, resolved_at=? WHERE msg_id=? AND status='open'").run(action === 'delete' ? 'deleted' : 'dismissed', address, now(), msgId);
    bcast({ t: 'report', n: openReports() }, c => c.staff);
    return { ok: true };
  }
  // авто-итоги в «Охоты и трофеи»: из события «клад выгружен» (только чтение событий таблицы лидеров), склейка за 60 с
  const AUTO_TROPHIES = process.env.COMMS_AUTO_TROPHIES !== '0', trophyBuf = new Map();
  function trophyUnload(address, coins) {
    if (!AUTO_TROPHIES || !isAddr(address) || !(coins > 0)) return;
    const b = trophyBuf.get(address);
    if (b) { b.coins += coins; return; }
    const t = setTimeout(() => {
      const x = trophyBuf.get(address); trophyBuf.delete(address); if (!x) return;
      try { prof(address); const r = db.prepare("INSERT INTO messages(channel,address,body,created_at,kind) VALUES('trophies',?,?,?,'auto_unload')").run(address, String(Math.floor(x.coins)), now()); bcast({ t: 'msg', m: msgOut(qMsg.get(r.lastInsertRowid)) }); }
      catch (e) { log('[comms] trophy ' + e.message); }
    }, 60000);
    t.unref && t.unref();
    trophyBuf.set(address, { coins, t });
  }

  // ---- идеи ----
  const ideaOut = (r, viewer) => ({ id: r.id, at: r.created_at, body: r.body, status: r.status, votes: r.votes || 0, mine: !!r.mine, from: pub(r.address) });
  function ideas(viewer, sort = 'top') {
    const order = sort === 'new' ? 'i.id DESC' : 'votes DESC, i.id DESC';
    return db.prepare(`SELECT i.*, (SELECT COUNT(*) FROM ideas_votes v WHERE v.idea_id=i.id) votes, EXISTS(SELECT 1 FROM ideas_votes v WHERE v.idea_id=i.id AND v.address=?) mine FROM ideas i WHERE i.deleted=0 ORDER BY ${order} LIMIT 200`).all(viewer).map(r => ideaOut(r));
  }
  const oneIdea = (id, viewer) => { const r = db.prepare('SELECT i.*, (SELECT COUNT(*) FROM ideas_votes v WHERE v.idea_id=i.id) votes, EXISTS(SELECT 1 FROM ideas_votes v WHERE v.idea_id=i.id AND v.address=?) mine FROM ideas i WHERE i.id=? AND i.deleted=0').get(viewer, id); return r ? ideaOut(r) : null; };
  async function addIdea(address, text) {
    const g = await gate(address); if (g) return g;
    const v = body(text, address); if (v.error) return { ...v, code: 400 };
    const r = db.prepare('INSERT INTO ideas(address,body,created_at) VALUES(?,?,?)').run(address, v.b, now());
    const idea = oneIdea(r.lastInsertRowid, address);
    bcast({ t: 'idea', idea: { ...idea, mine: false } });
    emit('idea', { id: idea.id, from: idea.from.name, text: v.b });
    return { ok: true, idea };
  }
  async function vote(address, id, on) {
    if (!isStaff(address)) { if (!(await raven(address)).has) return { error: 'Голосовать может только пилот с вороном', code: 403 }; if (mutedUntil(address)) return { error: 'Мьют', code: 403 }; }
    const i = db.prepare('SELECT address FROM ideas WHERE id=? AND deleted=0').get(id); if (!i) return { error: 'Нет идеи', code: 404 };
    if (on) db.prepare('INSERT OR IGNORE INTO ideas_votes(idea_id,address,at) VALUES(?,?,?)').run(id, address, now());
    else db.prepare('DELETE FROM ideas_votes WHERE idea_id=? AND address=?').run(id, address);
    const idea = oneIdea(id, address);
    bcast({ t: 'vote', id, votes: idea.votes });
    return { ok: true, idea };
  }
  function ideaStatus(address, id, status) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    if (!['new', 'accepted', 'rejected', 'done'].includes(status)) return { error: 'bad status', code: 400 };
    const i = db.prepare('SELECT address FROM ideas WHERE id=?').get(id); if (!i) return { error: 'Нет идеи', code: 404 };
    db.prepare('UPDATE ideas SET status=? WHERE id=?').run(status, id);
    if (status === 'accepted') rating.ideaAccepted(i.address, id);
    const idea = oneIdea(id, address); bcast({ t: 'idea', idea: { ...idea, mine: false } });
    return { ok: true, idea };
  }

  // ---- тикеты ----
  const tNo = id => '#ST-' + String(id).padStart(4, '0');
  const tOut = r => ({ id: r.id, no: tNo(r.id), category: r.category, catName: TICKET_CATS[r.category] || r.category, subject: r.subject, tx: r.tx, status: r.status, at: r.created_at, updated: r.updated_at, from: pub(r.address), n: r.n });
  function canSee(address, t) { return t && (t.address === address || isStaff(address)); }
  function tickets(address, { status } = {}) {
    const st = isStaff(address);
    let sql = 'SELECT t.*, (SELECT COUNT(*) FROM ticket_msgs m WHERE m.ticket_id=t.id) n FROM tickets t';
    const where = [], args = [];
    if (!st) { where.push('t.address=?'); args.push(address); }
    if (status === 'active') where.push("t.status!='closed'"); else if (TICKET_ST.includes(status)) { where.push('t.status=?'); args.push(status); }
    if (where.length) sql += ' WHERE ' + where.join(' AND ');
    sql += " ORDER BY CASE t.status WHEN 'waiting_staff' THEN 0 WHEN 'open' THEN 1 WHEN 'answered' THEN 2 ELSE 3 END, t.updated_at DESC LIMIT 300";
    return db.prepare(sql).all(...args).map(tOut);
  }
  function ticket(address, id) {
    const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
    if (!canSee(address, t)) return { error: 'Нет доступа', code: 404 };
    const msgs = db.prepare('SELECT * FROM ticket_msgs WHERE ticket_id=? ORDER BY id').all(id).map(m => ({
      id: m.id, at: m.created_at, body: m.deleted ? null : m.body, deleted: !!m.deleted,
      editedAt: m.edited_at || null, editCount: m.edit_count || 0,
      staff: !!m.staff, from: pub(m.address),
      atts: m.deleted ? [] : qAttTmsg.all(m.id).map(attOut)
    }));
    return { ok: true, ticket: tOut(t), msgs };
  }
  const tNotify = (t, extra = {}) => bcast({ t: 'ticket', id: t.id, status: t.status, no: tNo(t.id), ...extra }, c => c.staff || c.address === t.address);
  async function openTicket(address, { category, subject, text, tx, atts } = {}) {
    const ta = takeAtts(address, atts, { ctx: 'ticket', ticketId: null }); if (ta.error) return ta;
    if (ta.rows.some(r => r.ticket_id != null)) return { error: 'Картинка не найдена — прикрепи заново', code: 400 };
    const g = await gate(address, { need: 'any' }); if (g) return g;   // тикет может открыть и игрок без ворона (оплата/возврат)
    if (!TICKET_CATS[category]) category = 'other';
    subject = clean(subject).replace(/\s+/g, ' ').slice(0, 80);
    if (subject.length < 3) return { error: 'Тема: от 3 символов', code: 400 };
    const v = body(text, address, MAX_LEN, { allowEmpty: ta.rows.length > 0 }); if (v.error) return { ...v, code: 400 };
    tx = clean(tx); if (tx && !/^[0-9A-Fa-f]{64}$/.test(tx)) return { error: 'tx-хэш: 64 hex', code: 400 };
    const n = now();
    const r = db.prepare('INSERT INTO tickets(address,category,subject,tx,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(address, category, subject, tx ? tx.toUpperCase() : null, 'waiting_staff', n, n);
    const tm0 = db.prepare('INSERT INTO ticket_msgs(ticket_id,address,body,staff,created_at) VALUES(?,?,?,?,?)').run(r.lastInsertRowid, address, v.b, isStaff(address) ? 1 : 0, n);
    for (const a of ta.rows) db.prepare('UPDATE attachments SET ticket_id=?, tmsg_id=?, bound_at=? WHERE id=?').run(r.lastInsertRowid, tm0.lastInsertRowid, n, a.id);
    const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(r.lastInsertRowid);
    tNotify(t, { new: true });
    if (!isStaff(address)) emit('ticket_new', { no: tNo(t.id), from: pub(address).name, cat: TICKET_CATS[category] || category, subject, text: v.b, atts: ta.rows.length });
    return { ok: true, ticket: tOut(t) };
  }
  async function replyTicket(address, id, text, atts) {
    const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
    if (!canSee(address, t)) return { error: 'Нет доступа', code: 404 };
    const st = isStaff(address);
    if (t.status === 'closed' && !st) {
      if (now() - (t.closed_at || 0) > 2 * DAY) return { error: 'Тикет закрыт больше 48 ч — открой новый', code: 400 };
    }
    const ta = takeAtts(address, atts, { ctx: 'ticket', ticketId: id }); if (ta.error) return ta;
    const g = await gate(address, { need: 'any' }); if (g) return g;
    const v = body(text, address, MAX_LEN, { allowEmpty: ta.rows.length > 0 }); if (v.error) return { ...v, code: 400 };
    const n = now(), status = st && t.address !== address ? 'answered' : 'waiting_staff';
    const tm1 = db.prepare('INSERT INTO ticket_msgs(ticket_id,address,body,staff,created_at) VALUES(?,?,?,?,?)').run(id, address, v.b, st ? 1 : 0, n);
    for (const a of ta.rows) db.prepare('UPDATE attachments SET ticket_id=?, tmsg_id=?, bound_at=? WHERE id=?').run(id, tm1.lastInsertRowid, n, a.id);
    db.prepare('UPDATE tickets SET status=?, updated_at=?, closed_at=NULL WHERE id=?').run(status, n, id);
    tNotify({ ...t, status }, { reply: true, staff: st });
    if (!st) emit('ticket_reply', { no: tNo(id), from: pub(address).name, text: v.b, atts: ta.rows.length });
    return ticket(address, id);
  }
  function ticketStatus(address, id, status, { bug = false } = {}) {
    const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(id);
    if (!canSee(address, t)) return { error: 'Нет доступа', code: 404 };
    const st = isStaff(address);
    if (status === 'closed') db.prepare('UPDATE tickets SET status=?, updated_at=?, closed_at=? WHERE id=?').run('closed', now(), now(), id);
    else if (status === 'reopen') {
      if (!st && now() - (t.closed_at || 0) > 2 * DAY) return { error: 'Переоткрыть можно 48 ч', code: 400 };
      db.prepare("UPDATE tickets SET status='waiting_staff', updated_at=?, closed_at=NULL WHERE id=?").run(now(), id);
    } else return { error: 'bad status', code: 400 };
    if (bug && st && t.category === 'bug') rating.bugConfirmed(t.address, id);
    const t2 = db.prepare('SELECT * FROM tickets WHERE id=?').get(id); tNotify(t2);
    return ticket(address, id);
  }

  // ---- t1263u: правка сообщений тикета (автор; те же лимиты; статус/email не трогаем) ----
  async function editTicketMsg(address, id, text) {
    const m = db.prepare('SELECT * FROM ticket_msgs WHERE id=?').get(Number(id) || 0);
    if (!m) return { error: 'Нет сообщения', code: 404 };
    if (m.deleted) return { error: 'Удалено', code: 400 };
    const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(m.ticket_id);
    if (!canSee(address, t)) return { error: 'Нет доступа', code: 404 };
    if (m.address !== address) return { error: 'Править может только автор', code: 403 };
    const mu = mutedUntil(address); if (mu) return { error: 'Мьют до ' + new Date(mu).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', code: 403 };
    const staffAuthor = isStaff(address);
    if (!staffAuthor && now() - m.created_at > EDIT_MS) return { error: 'Править можно только 24 часа', code: 400 };
    const rate = editRate(address); if (rate) return rate;
    const hasAtt = qAttTmsg.all(m.id).length > 0;
    const max = staffAuthor ? MAX_LEN_STAFF : MAX_LEN;
    const v = body(text, address, max, { allowEmpty: hasAtt }); if (v.error) return { ...v, code: 400 };
    if (v.b === (m.body || '')) {
      return { ok: true, m: { id: m.id, at: m.created_at, body: m.body, deleted: false, editedAt: m.edited_at || null, editCount: m.edit_count || 0, staff: !!m.staff, from: pub(m.address), atts: qAttTmsg.all(m.id).map(attOut) }, unchanged: true, ticket: tOut(t) };
    }
    const n = now();
    db.prepare('INSERT INTO ticket_msg_edits(tmsg_id,address,body_before,body_after,at) VALUES(?,?,?,?,?)').run(m.id, address, m.body || '', v.b, n);
    db.prepare('UPDATE ticket_msgs SET body=?, edited_at=?, edit_count=COALESCE(edit_count,0)+1 WHERE id=?').run(v.b, n, m.id);
    // status / updated_at / email intentionally untouched
    const m2 = db.prepare('SELECT * FROM ticket_msgs WHERE id=?').get(m.id);
    const out = { id: m2.id, at: m2.created_at, body: m2.body, deleted: false, editedAt: m2.edited_at || null, editCount: m2.edit_count || 0, staff: !!m2.staff, from: pub(m2.address), atts: qAttTmsg.all(m2.id).map(attOut) };
    bcast({ t: 'tedit', ticketId: t.id, m: out }, c => c.staff || c.address === t.address);
    return { ok: true, m: out, ticket: tOut(t) };
  }
  function ticketEditHistory(address, id) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    const m = db.prepare('SELECT * FROM ticket_msgs WHERE id=?').get(Number(id) || 0);
    if (!m) return { error: 'Нет сообщения', code: 404 };
    const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(m.ticket_id);
    if (!canSee(address, t)) return { error: 'Нет доступа', code: 404 };
    const rows = db.prepare('SELECT id, body_before, body_after, at, address FROM ticket_msg_edits WHERE tmsg_id=? ORDER BY id').all(m.id);
    return { ok: true, id: m.id, ticketId: m.ticket_id, edits: rows.map(x => ({ id: x.id, at: x.at, from: pub(x.address), before: x.body_before, after: x.body_after })) };
  }

  // ---- модерация (t1263u: экипаж удаляет любое; аудит; пины снимаются; вложения orphan-safe) ----
  function auditDelete({ scope, msgId = null, tmsgId = null, channel = null, ticketId = null, author, deletedBy, bodyText, edits }) {
    db.prepare('INSERT INTO message_deletes(scope,msg_id,tmsg_id,channel,ticket_id,author,deleted_by,body,edit_history,at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(scope, msgId, tmsgId, channel, ticketId, author, deletedBy, bodyText == null ? null : String(bodyText), edits && edits.length ? JSON.stringify(edits) : null, now());
  }
  function dropAttSafe(where, ...args) {
    // только строки attachments; пути = mediaDir/<id>.ext (без traversal)
    return dropAtt(where, ...args);
  }
  function del(address, id, { ticket = false } = {}) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    id = Number(id) || 0;
    if (ticket) {
      const m = db.prepare('SELECT * FROM ticket_msgs WHERE id=?').get(id);
      if (!m || m.deleted) return { error: 'Нет сообщения', code: 404 };
      const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(m.ticket_id);
      if (!canSee(address, t)) return { error: 'Нет доступа', code: 404 };
      const edits = db.prepare('SELECT body_before, body_after, at, address FROM ticket_msg_edits WHERE tmsg_id=? ORDER BY id').all(m.id)
        .map(x => ({ at: x.at, from: x.address, before: x.body_before, after: x.body_after }));
      auditDelete({ scope: 'tmsg', tmsgId: m.id, ticketId: m.ticket_id, author: m.address, deletedBy: address, bodyText: m.body, edits });
      db.prepare('UPDATE ticket_msgs SET deleted=1, deleted_at=?, deleted_by=? WHERE id=?').run(now(), address, m.id);
      // keep body in audit; clear live body for non-crew viewers via deleted flag (body retained for crew audit table)
      dropAttSafe('tmsg_id=?', m.id);
      bcast({ t: 'tdel', id: m.id, ticketId: m.ticket_id }, c => c.staff || c.address === t.address);
      return { ok: true };
    }
    const m = qMsg.get(id);
    if (!m) return { error: 'Нет сообщения', code: 404 };
    if (m.deleted) return { error: 'Уже удалено', code: 400 };
    const edits = db.prepare('SELECT body_before, body_after, at, address FROM message_edits WHERE msg_id=? ORDER BY id').all(m.id)
      .map(x => ({ at: x.at, from: x.address, before: x.body_before, after: x.body_after }));
    auditDelete({ scope: 'msg', msgId: m.id, channel: m.channel, author: m.address, deletedBy: address, bodyText: m.body, edits });
    db.prepare('UPDATE messages SET deleted=1, pinned_at=NULL, pinned_by=NULL WHERE id=?').run(m.id);
    dropAttSafe('msg_id=?', m.id);
    bcast({ t: 'del', id: m.id, ch: m.channel });
    return { ok: true };
  }
  function deleteAudit(address, { msgId = 0, tmsgId = 0 } = {}) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    let rows;
    if (tmsgId) rows = db.prepare('SELECT * FROM message_deletes WHERE tmsg_id=? ORDER BY id').all(Number(tmsgId) || 0);
    else rows = db.prepare('SELECT * FROM message_deletes WHERE msg_id=? ORDER BY id').all(Number(msgId) || 0);
    return { ok: true, deletes: rows.map(r => ({ id: r.id, scope: r.scope, msgId: r.msg_id, tmsgId: r.tmsg_id, channel: r.channel, ticketId: r.ticket_id, author: pub(r.author), by: pub(r.deleted_by), body: r.body, edits: r.edit_history ? JSON.parse(r.edit_history) : [], at: r.at })) };
  }
  function delIdea(address, id) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    db.prepare('UPDATE ideas SET deleted=1 WHERE id=?').run(id); bcast({ t: 'ideaDel', id }); return { ok: true };
  }
  function mute(address, who, minutes, reason) {
    if (!isStaff(address)) return { error: 'Только экипаж', code: 403 };
    if (!isAddr(who) || isStaff(who)) return { error: 'bad address', code: 400 };
    minutes = Math.max(0, Math.min(60 * 24 * 365, Math.floor(+minutes || 0)));
    if (!minutes) db.prepare('DELETE FROM mutes WHERE address=?').run(who);
    else db.prepare('INSERT INTO mutes(address,until,by,reason,at) VALUES(?,?,?,?,?) ON CONFLICT(address) DO UPDATE SET until=excluded.until, by=excluded.by, reason=excluded.reason, at=excluded.at').run(who, now() + minutes * 60000, address, clean(reason).slice(0, 120), now());
    bcast({ t: 'mute', address: who, until: minutes ? now() + minutes * 60000 : null }, c => c.address === who || c.staff);
    return { ok: true };
  }

  // ---- обслуживание: prune эфира 365 дн., автозакрытие тикетов 7 дн. тишины после ответа ----
  function maintain() {
    try {
      const a = db.prepare("DELETE FROM messages WHERE channel='general' AND created_at < ?").run(now() - HIST_DAYS * DAY).changes;
      const b = db.prepare("UPDATE tickets SET status='closed', closed_at=? WHERE status='answered' AND updated_at < ?").run(now(), now() - 7 * DAY).changes;
      // t1240u: неотправленные картинки — 24 ч; картинки тикетов — пока тикет открыт + 90 дн. после закрытия
      const c = dropAtt('msg_id IS NULL AND tmsg_id IS NULL AND created_at < ?', now() - IMG.pendingMs);
      const d = dropAtt("ctx='ticket' AND ticket_id IN (SELECT id FROM tickets WHERE status='closed' AND closed_at IS NOT NULL AND closed_at < ?)", now() - IMG.keepDays * DAY);
      // t1244u: файлы аватаров без владельца (старше 1 ч)
      let e = 0; try { const used = new Set(db.prepare('SELECT hash FROM avatars').all().map(r => r.hash)); for (const f of readdirSync(avDir)) { const h = f.slice(0, 32); if (used.has(h)) continue; const fp = join(avDir, f); if (now() - statSync(fp).mtimeMs > 3600000) { try { unlinkSync(fp); e++; } catch {} } } } catch {}
      if (a || b || c || d || e) log(`[comms] prune: эфир −${a}, автозакрыто тикетов ${b}, картинок −${c + d}, файлов аватаров −${e}`);
    } catch (e) { log('[comms] maintain ' + e.message); }
  }
  maintain(); const mt = setInterval(maintain, 3600000); mt.unref && mt.unref();

  // ---- HTTP ----
  const J = (res, code, v) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
  const readBody = req => new Promise((ok, no) => { let s = ''; req.setEncoding('utf8'); req.on('data', d => { s += d; if (s.length > 8192) { no(new Error('too big')); req.destroy(); } }); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { ok({}); } }); req.on('error', no); });
  // t1248u: сырое тело ≤max; превышение → 413 (остаток дочитывается не больше drainMax, иначе соединение рвётся); медленная загрузка → 408 через 60 с
  const drain = (req, res) => { let n = 0; req.on('data', d => { n += d.length; if (n > UPL.drainMax) req.destroy(); }); req.resume(); const t = setTimeout(() => req.destroy(), 15000); t.unref && t.unref(); req.on('end', () => clearTimeout(t)); req.on('close', () => clearTimeout(t)); if (res) res.setHeader('connection', 'close'); };
  const readRaw = (req, max) => new Promise((ok, no) => { const parts = []; let n = 0, done = false;
    const t = setTimeout(() => { if (!done) { done = true; const e = new Error('slow'); e.code = 408; no(e); const k = setTimeout(() => req.destroy(), 2000); k.unref && k.unref(); } }, UPL.readTimeoutMs); t.unref && t.unref();
    req.on('data', d => { if (done) return; n += d.length; if (n > max) { done = true; clearTimeout(t); const e = new Error('too big'); e.code = 413; no(e); drain(req); return; } parts.push(d); });
    req.on('end', () => { clearTimeout(t); if (!done) { done = true; ok(Buffer.concat(parts)); } }); req.on('error', e => { clearTimeout(t); if (!done) { done = true; no(e); } }); req.on('close', () => { clearTimeout(t); if (!done) { done = true; no(new Error('aborted')); } }); });
  // t1248u: частота попыток загрузки — на IP (за Caddy: последний X-Forwarded-For) и на адрес, до чтения тела
  const upHits = new Map();
  const clientIp = req => { const ra = req.socket && req.socket.remoteAddress || ''; if (/^(127\.|::1$|::ffff:127\.)/.test(ra)) { const x = String(req.headers['x-forwarded-for'] || '').split(',').map(v => v.trim()).filter(Boolean); if (x.length) return x[x.length - 1]; } return ra; };
  function upLimited(key, max) { const t = now(), a = (upHits.get(key) || []).filter(x => t - x < 600000); if (a.length >= max) { upHits.set(key, a); return true; } a.push(t); upHits.set(key, a); if (upHits.size > 5000) for (const [k, v] of upHits) if (!v.length || t - v[v.length - 1] > 600000) upHits.delete(k); return false; }
  const upErrMsg = e => e.code === 413 ? 'Картинка больше 5 МБ' : e.code === 408 ? 'Загрузка слишком медленная — соединение прервано' : 'Ошибка загрузки';
  const authOf = (req, u) => { const h = req.headers.authorization || ''; if (h.startsWith('Bearer ')) return verifyToken(h.slice(7)); return readSessCookie(req); };   // t1298u: Bearer v2 or the shared game-session cookie; no token in URL
  const out = (res, v) => { let c = 200; if (v && v.error) { c = typeof v.code === 'number' ? v.code : (v.code === 'name-taken' ? 409 : 400); } return J(res, c, v); };

  async function handle(req, res, u) {
    const p = u.pathname.slice('/api/comms'.length) || '/';
    if (p === '/info') return J(res, 200, { ok: true, name: 'Чат', channels: CHANNELS.map(c => ({ ...c, slow: CHAT.has(c.id) ? slowOf(c.id) : 0 })), ranks: RANKS, cats: TICKET_CATS, maxLen: MAX_LEN, editMaxLenStaff: MAX_LEN_STAFF, editWindowMs: EDIT_MS, gapMs: GAP_MS, historyDays: HIST_DAYS, online: online(),
      reactions: REACTIONS, avatar: { types: IMG.types, maxBytes: AV.maxBytes, sizes: AV.sizes, perDay: AV.perDay, enabled: !!loadSharp(log) }, img: { types: IMG.types, maxBytes: IMG.maxBytes, perMsg: IMG.perMsg, perDay: IMG.perDay, maxSide: IMG.maxSide, enabled: !!loadSharp(log) }, presence: true });
    // t1244u: аватар по хэшу содержимого — без токена (<img src>), только назначенные сейчас; неизменяемый URL → долгий кэш
    if (p.startsWith('/av/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const m = /^\/av\/([0-9a-f]{32})-(256|64)\.webp$/.exec(p);
      if (!m || !db.prepare('SELECT 1 FROM avatars WHERE hash=?').get(m[1])) return J(res, 404, { error: 'Нет картинки', code: 404 });
      let data; try { data = readFileSync(avPath(m[1], m[2])); } catch { return J(res, 404, { error: 'Нет картинки', code: 404 }); }
      res.writeHead(200, { 'content-type': 'image/webp', 'content-length': data.length, 'cache-control': 'public, max-age=31536000, immutable', 'etag': '"' + m[1] + '-' + m[2] + '"', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline', 'cross-origin-resource-policy': 'same-origin' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    }
    const a = authOf(req, u);
    if (!a) { if (p === '/upload' || p === '/avatar') drain(req, res); return J(res, 401, { error: 'Нужен вход через Xaman', code: 401 }); }
    const addr = a.address, M = req.method;
    // t1240u: картинка — сырое тело (≤5 МБ), до JSON-разбора
    if (p === '/upload' && M === 'POST') {
      const len = Number(req.headers['content-length'] || 0);
      if (len > IMG.maxBytes) { drain(req, res); return J(res, 413, { error: 'Картинка больше 5 МБ', code: 413 }); }
      if (!isStaff(addr) && (upLimited('ip:' + clientIp(req), UPL.ipPer10m) || upLimited('a:' + addr, UPL.addrPer10m))) { drain(req, res); return J(res, 429, { error: 'Слишком много загрузок, подожди 10 минут', code: 429 }); }
      let buf; try { buf = await readRaw(req, IMG.maxBytes); } catch (e) { if (e.code === 413 || e.code === 408) res.setHeader('connection', 'close'); return J(res, e.code || 400, { error: upErrMsg(e), code: e.code || 400 }); }
      return out(res, await upload(addr, buf, { ctx: u.searchParams.get('ctx'), ch: u.searchParams.get('ch'), ticketId: Number(u.searchParams.get('ticket')) || null }));
    }
    if (p === '/avatar' && M === 'POST') {
      const len = Number(req.headers['content-length'] || 0);
      if (len > AV.maxBytes) { drain(req, res); return J(res, 413, { error: 'Картинка больше 5 МБ', code: 413 }); }
      if (!isStaff(addr) && (upLimited('ip:' + clientIp(req), UPL.ipPer10m) || upLimited('a:' + addr, UPL.addrPer10m))) { drain(req, res); return J(res, 429, { error: 'Слишком много загрузок, подожди 10 минут', code: 429 }); }
      let buf; try { buf = await readRaw(req, AV.maxBytes); } catch (e) { if (e.code === 413 || e.code === 408) res.setHeader('connection', 'close'); return J(res, e.code || 400, { error: upErrMsg(e), code: e.code || 400 }); }
      return out(res, await avatarSet(addr, buf));
    }
    if (p === '/img' && (M === 'GET' || M === 'HEAD')) {
      const iid = String(u.searchParams.get('id') || ''), th = u.searchParams.get('thumb') === '1';
      const r = /^[0-9a-f]{32}$/.test(iid) ? db.prepare('SELECT * FROM attachments WHERE id=?').get(iid) : null;
      if (!canSeeAtt(addr, r)) return J(res, 404, { error: 'Нет картинки', code: 404 });
      let data; try { data = readFileSync(mediaPath(r, th)); } catch { return J(res, 404, { error: 'Нет картинки', code: 404 }); }
      res.writeHead(200, { 'content-type': th ? 'image/webp' : r.mime, 'content-length': data.length, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline', 'cross-origin-resource-policy': 'same-origin' });
      return res.end(M === 'HEAD' ? undefined : data);
    }
    const B = M === 'POST' ? await readBody(req).catch(() => ({})) : {};
    const id = Number(u.searchParams.get('id') || B.id) || 0;
    if (p === '/me' && M === 'GET') return J(res, 200, { ok: true, me: await me(addr), exp: a.exp });
    if (p === '/me/name' && M === 'POST') return out(res, { error: 'Имя задаётся в профиле игры, не в чате' });   // t974u
    if (p === '/me/sync-name' && M === 'POST') return out(res, setName(addr, B.name, { fromGame: true }));   // t972u: ник из профиля игры
    if (p === '/presence') return J(res, 200, { ok: true, ...presenceList() });   // t1264u: signed-in only
    if (p === '/name-check' && M === 'POST') { const r = nameRegistry ? nameRegistry.checkAvailable(addr, B.name) : { ok: true }; return out(res, r.error ? { error: r.error, code: r.code || 'name-taken' } : { ok: true, norm: r.norm }); }
    if (p === '/profile') { const who = u.searchParams.get('address'); if (!isAddr(who)) return J(res, 400, { error: 'bad address' }); prof(who); const rv = await raven(who); const ev = db.prepare('SELECT kind, SUM(points) pts, COUNT(*) n FROM rating_events WHERE address=? GROUP BY kind').all(who); return J(res, 200, { ok: true, profile: { ...pub(who), hasRaven: rv.has, licenseNo: rv.licenseNo, tier: rv.tier, lsBy: ev, mutedUntil: isStaff(addr) ? mutedUntil(who) || null : undefined } }); }
    if (p === '/history') { const ch = u.searchParams.get('ch') || 'general'; if (!CHAT.has(ch)) return J(res, 400, { error: 'bad channel' }); return J(res, 200, { ok: true, ch, slow: slowOf(ch), msgs: history(ch, Number(u.searchParams.get('before')) || 0, Number(u.searchParams.get('limit')) || 60, addr) }); }
    if (p === '/suggest' && M === 'GET') return out(res, suggest(addr, { q: u.searchParams.get('q') || '', ch: u.searchParams.get('ch') || '', ticketId: Number(u.searchParams.get('ticket')) || 0 }));
    if (p === '/send' && M === 'POST') return out(res, await post(addr, B.ch || 'general', B.body, { replyTo: B.replyTo || null, atts: B.atts || null }));
    if (p === '/edit' && M === 'POST') return out(res, await edit(addr, id, B.body));
    if (p === '/mod/edit' && M === 'POST') return out(res, await modEdit(addr, id, B.body));
    if (p === '/mod/edits' && M === 'GET') return out(res, u.searchParams.get('ticket') ? ticketEditHistory(addr, id) : editHistory(addr, id));
    if (p === '/mod/deletes' && M === 'GET') return out(res, deleteAudit(addr, { msgId: id, tmsgId: Number(u.searchParams.get('tmsg') || 0) || 0 }));
    if (p === '/react' && M === 'POST') return out(res, await react(addr, id, String(B.emoji || ''), B.on !== false));
    if (p === '/pins' && M === 'GET') return J(res, 200, { ok: true, pins: pins(u.searchParams.get('ch') || '', addr) });
    if (p === '/pin' && M === 'POST') return out(res, pin(addr, id, B.on !== false));
    if (p === '/unread' && M === 'GET') return J(res, 200, { ok: true, unread: unread(addr), reports: isStaff(addr) ? openReports() : undefined });
    if (p === '/read' && M === 'POST') return out(res, markRead(addr, B.ch, B.last));
    if (p === '/report' && M === 'POST') return out(res, await report(addr, id, B.reason));
    if (p === '/mod/reports' && M === 'GET') return out(res, reportsList(addr));
    if (p === '/mod/report' && M === 'POST') return out(res, resolveReport(addr, id, B.action));
    if (p === '/avatar/remove' && M === 'POST') return out(res, avatarRemove(addr, addr));
    if (p === '/mod/avatar-remove' && M === 'POST') return out(res, isStaff(addr) ? avatarRemove(addr, B.address) : { error: 'Только экипаж', code: 403 });
    if (p === '/mod/slow' && M === 'POST') return out(res, setSlow(addr, B.ch, B.sec));
    if (p === '/ideas' && M === 'GET') return J(res, 200, { ok: true, ideas: ideas(addr, u.searchParams.get('sort')) });
    if (p === '/ideas' && M === 'POST') return out(res, await addIdea(addr, B.body));
    if (p === '/ideas/vote' && M === 'POST') return out(res, await vote(addr, id, B.on !== false));
    if (p === '/ideas/status' && M === 'POST') return out(res, ideaStatus(addr, id, B.status));
    if (p === '/ideas/delete' && M === 'POST') return out(res, delIdea(addr, id));
    if (p === '/tickets' && M === 'GET') return J(res, 200, { ok: true, staff: isStaff(addr), tickets: tickets(addr, { status: u.searchParams.get('status') }) });
    if (p === '/tickets' && M === 'POST') return out(res, await openTicket(addr, { category: B.category, subject: B.subject, text: B.body, tx: B.tx, atts: B.atts || null }));
    if (p === '/ticket' && M === 'GET') return out(res, ticket(addr, id));
    if (p === '/ticket/reply' && M === 'POST') return out(res, await replyTicket(addr, id, B.body, B.atts || null));
    if (p === '/ticket/edit' && M === 'POST') return out(res, await editTicketMsg(addr, id, B.body));
    if (p === '/ticket/status' && M === 'POST') return out(res, ticketStatus(addr, id, B.status, { bug: !!B.bug }));
    if (p === '/mod/delete' && M === 'POST') return out(res, del(addr, id, { ticket: !!B.ticket }));
    if (p === '/mod/mute' && M === 'POST') return out(res, mute(addr, B.address, B.minutes, B.reason));
    return J(res, 404, { error: 'not found' });
  }

  // ---- WS /ws/comms?s=token ----
  async function attachWs(server) {
    let WebSocketServer; try { ({ WebSocketServer } = await import('ws')); } catch { log('[comms] нет ws — только REST'); return; }
    const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
    server.on('upgrade', (req, sock, head) => {
      let u; try { u = new URL(req.url, 'http://x'); } catch { return; }   // t1301u C1: malformed target — hunt-room's listener closes the socket
      if (u.pathname !== '/ws/comms') return;   // остальные пути — hunt-room
      try {
      const h = req.headers.authorization || '';
      const a = h.startsWith('Bearer ') ? verifyToken(h.slice(7)) : readSessCookie(req);   // t1298u: browser WS = same-origin cookie (no ?s=)
      if (!a) { sock.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); sock.destroy(); return; }
      wss.handleUpgrade(req, sock, head, ws => {
        const tjoin = now(); const c = { ws, address: a.address, sid: a.sid, staff: isStaff(a.address), exp: a.exp, visible: true, lastInput: tjoin, lastSeen: tjoin, gotActivity: false }; try { prof(c.address); db.prepare('UPDATE profiles SET seen_at=? WHERE address=?').run(tjoin, c.address); } catch {}
        clients.add(c); ws.isAlive = true;
        ws.on('pong', () => { ws.isAlive = true; c.lastSeen = now(); });
        ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return; c.lastSeen = now();
          if (m.t === 'ping') { send(c, { t: 'pong' }); return; }
          if (m.t === 'activity') { c.gotActivity = true; if (typeof m.visible === 'boolean') c.visible = m.visible; if (m.input === true) c.lastInput = now(); try { db.prepare('UPDATE profiles SET seen_at=? WHERE address=?').run(now(), c.address); } catch {} bPresence(); }
        });
        ws.on('close', () => { clients.delete(c); bOnline(); });
        send(c, { t: 'hello', address: c.address, staff: c.staff, online: online() }); bOnline(); send(c, { t: 'presence', ...presenceList() });
      });
      } catch (e) { log('[comms] upgrade ' + (e && e.message)); try { sock.destroy(); } catch {} }   // t1301u C1: never an uncaught throw
    });
    const hb = setInterval(() => { let dropped = false; for (const c of clients) { if (c.exp < now() || !c.ws.isAlive || !liveSess(c.address, c.sid)) { try { c.ws.terminate(); } catch {} clients.delete(c); dropped = true; continue; } c.ws.isAlive = false; try { c.ws.ping(); } catch {} } if (dropped) bOnline(); else bPresence(); }, 30000);
    hb.unref && hb.unref();
  }

  // t1298u: new SignIn / «Завершить сессию» → close this wallet's chat sockets except the new live sid
  function revoke(address, keepSid) {
    let n = 0;
    for (const c of [...clients]) if (c.address === address && c.sid !== keepSid) { send(c, { t: 'session-ended' }); try { c.ws.close(4401, 'session-ended'); } catch {} clients.delete(c); n++; }
    if (n) { try { bOnline(); } catch {} }
    return n;
  }

  // t1246u: счётчики для суточной сводки (только чтение)
  function stats(since) {
    const n = (sql, ...a) => db.prepare(sql).get(...a).n;
    return { tickets: n('SELECT COUNT(*) n FROM tickets WHERE created_at>=?', since), ticketReplies: n('SELECT COUNT(*) n FROM ticket_msgs m JOIN tickets t ON t.id=m.ticket_id WHERE m.staff=0 AND m.created_at>=? AND m.created_at>t.created_at', since),
      bugs: n("SELECT COUNT(*) n FROM messages WHERE channel='bugs' AND created_at>=?", since), reports: n('SELECT COUNT(*) n FROM reports WHERE at>=?', since), ideas: n('SELECT COUNT(*) n FROM ideas WHERE created_at>=?', since),
      messages: n('SELECT COUNT(*) n FROM messages WHERE created_at>=? AND kind IS NULL', since), chatProfiles: n('SELECT COUNT(*) n FROM profiles WHERE created_at>=?', since) };
  }
  return { stats, handle, attachWs, issueToken, verifyToken, revoke, readSessCookie, sessCookieHeader, sessCookieClear, rating, wrapLeaders, isStaff, db, presenceList, bPresence, setName, _maintain: maintain, _mediaDir: mediaDir, _trophyFlush: () => { for (const [a, x] of trophyBuf) { clearTimeout(x.t); trophyBuf.delete(a); prof(a); const r = db.prepare("INSERT INTO messages(channel,address,body,created_at,kind) VALUES('trophies',?,?,?,'auto_unload')").run(a, String(Math.floor(x.coins)), now()); bcast({ t: 'msg', m: msgOut(qMsg.get(r.lastInsertRowid)) }); } } };
}
