// t926/t972/t1240 · «Чат» Space Hunt. t1298u: своего входа у чата нет — только живая сессия игры в этом браузере (hunt.auth / cookie sh_sess → game-token, затем окно игры). Xaman чат не вызывает никогда.
// Весь пользовательский текст — только через textContent (без HTML). Картинки — только через /api/comms/img с токеном (blob), не прямыми ссылками.
import { icEl, icBtn, icLabeled, mountIcon } from './icons.js?v=t1867-chaticons-v1'; // t1255u icons A+Б · t1867 cache-bust
const $ = id => document.getElementById(id);
const I = globalThis.SpaceHuntI18n, T = (k, a) => I.t(k, a), L = s => I.localizeText(s);
const EXPL = 'https://xahauexplorer.com';
const TK = 'comms.token';
let TOKEN = null, ME = null, INFO = null, CH = 'general', ws = null, wsTry = 0, curTicket = null, ideaSort = 'top', REPORTS = 0;
const unread = {};
let PRES = null;   // t1264u: last presence payload
const PRES_KEY = 'comms.presOpen';
const MACS = [];   // t1243u: открытые @-подсказки (закрыть при смене канала)
const lastSeen = {};   // ch → максимальный id, показанный пользователю
const chInfo = id => INFO.channels.find(c => c.id === id) || null;
const HIDDEN_CH = new Set(['trophies', 'ships']); // t1531: hide unused COMMS sections; server channels unchanged
const chHidden = id => HIDDEN_CH.has(id);
// t2802 item 4: chat extras (reports, mute, slow mode, ideas, tickets, images; CONTRACTS §4) only where the node serves them.
//   One switch: /api/comms/info extras:true (cwqehrzo). Nodes before it send no flag -> off -> no buttons that answer 501.
const extrasOn = info => !!(info && info.extras === true);
// t2802 v2: tickets show as #ST-<id> (node 'no'; ids are long, shown whole)
const ticketNo = t => (t && typeof t.no === 'string' && t.no) ? t.no : '#ST-' + String(t && t.id != null ? t.id : '?');
const imagesOn = info => !!(extrasOn(info) && info.img && info.img.enabled === true);

// t1255u: channel / action icons (SVG). Rank glyphs + reaction emoji unchanged.
const canEditMsg = m => !!(ME && m && !m.deleted && !m.kind && m.from && m.from.address === ME.address && (ME.staff || (Date.now() - m.at) <= ((INFO && INFO.editWindowMs) || 86400000)));
const canEditTicketMsg = m => !!(ME && m && !m.deleted && m.from && m.from.address === ME.address && (ME.staff || (Date.now() - m.at) <= ((INFO && INFO.editWindowMs) || 86400000)));
const editMaxLen = () => (ME && ME.staff && INFO && INFO.editMaxLenStaff) ? INFO.editMaxLenStaff : ((INFO && INFO.maxLen) || 500);
const chLabel = (c, size = 20) => { const f = document.createDocumentFragment(); f.append(icEl(c.id, size), document.createTextNode(' ' + L(c.name))); return f; };
const setChTitle = c => { const h = $('chTitle'); h.textContent = ''; h.append(icEl(c.id, 22), document.createTextNode(' ' + L(c.name))); };


// ---- сессия игры (t1298u) ----
// Личность чата = живая сессия игры в этом браузере: localStorage['hunt.auth'] {address, sid} (то же, что у окна игры) или
// HttpOnly-cookie sh_sess. Токен v2 {a,sid,exp} — только через /api/comms/game-token. Ни ?s= в URL, ни своего Xaman.
const AK = 'hunt.auth', R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
let WANT_NICK = null, NICK_FOR = null, IDENT = '', ME_ADDR = null, LAST_ADDR = null;
function gameAuth() {
  try { const a = JSON.parse(localStorage.getItem(AK) || 'null'); return a && R_ADDR.test(a.address || '') && typeof a.sid === 'string' && a.sid && !a.sid.startsWith('ended-') ? { address: a.address, sid: a.sid } : null; } catch (_) { return null; }
}
const gameKey = () => { const g = gameAuth(); return g ? g.address + '|' + g.sid : ''; };
function tokBody(t) { try { return JSON.parse(atob(String(t).split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))); } catch (_) { return null; } }
function tokenExp(t) { const b = tokBody(t); return (b && b.exp) || 0; }
function setNick(n, addr) { WANT_NICK = n || null; NICK_FOR = n ? addr || null : null; try { if (n) sessionStorage.setItem('comms.nick', JSON.stringify({ a: NICK_FOR, n })); else sessionStorage.removeItem('comms.nick'); } catch (_) {} }
{
  const qs = new URLSearchParams(location.search);
  qs.delete('s');   // t1298u: токен в URL больше не принимаем (старые ссылки)
  try { sessionStorage.removeItem(TK); } catch (_) {}
  const qn = (qs.get('nick') || '').trim();
  if (qn) { const g = gameAuth(); setNick(qn, g && g.address); qs.delete('nick'); }
  else { try { const o = JSON.parse(sessionStorage.getItem('comms.nick') || 'null'); if (o && o.n && o.a) { WANT_NICK = o.n; NICK_FOR = o.a; } } catch (_) {} }
  if (qs.get('ch')) CH = qs.get('ch');
  if (chHidden(CH)) CH = 'general';
  history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash);
}

async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api/comms' + path, { method, cache: 'no-store', headers: { authorization: 'Bearer ' + TOKEN, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (_) {}
  if (r.status === 401) { logout(); throw new Error('401'); }
  if (!r.ok || !j || j.error) throw new Error(L((j && j.error) || 'HTTP ' + r.status));
  return j;
}
let toastT = 0;
function toast(t, err = false) { const e = $('toast'); e.textContent = t; e.className = 'toast' + (err ? ' err' : ''); e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 3600); }
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const userEl = (tag, cls, txt) => { const n = el(tag, cls, txt); n.dataset.userContent = ''; return n; };
const btn = (cls, txt, title, fn) => { const b = el('button', cls, txt); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } if (fn) b.onclick = fn; return b; };
const tm = at => { const d = new Date(at), n = new Date(); return d.toDateString() === n.toDateString() ? d.toTimeString().slice(0, 5) : d.toLocaleDateString(I.localeTag(), { day: '2-digit', month: '2-digit' }) + ' ' + d.toTimeString().slice(0, 5); };

// текст → узлы: ссылки http(s), tx-хэши (64 hex), @упоминания — остальное textContent
// t1243u: names — известные имена (упомянутые в сообщении / участники тикета), чтобы подсветить и имена с пробелами
const NMC = /[\p{L}\p{N}_]/u;
function nameAt(s, at, names) {   // самое длинное известное имя с позиции at (без учёта регистра) + граница слова
  let best = null; const lo = s.slice(at, at + 16).toLowerCase();
  for (const n of names) { const nl = String(n).toLowerCase(); if (!nl || !lo.startsWith(nl) || (best && best.length >= n.length)) continue; const c0 = s.charAt(at + n.length), c1 = s.charAt(at + n.length + 1); if (c0 && NMC.test(c0)) continue; if (c0 && /[.\-]/.test(c0) && c1 && NMC.test(c1)) continue; best = s.slice(at, at + n.length); }
  return best;
}
function richText(s, names = []) {
  const f = document.createElement('span'); f.dataset.userContent = ''; const re = /(https?:\/\/[^\s<>"']+)|\b([0-9A-Fa-f]{64})\b|(^|[^\p{L}\p{N}_])(@[\p{L}\p{N}_.\-]{3,16})/gu; let i = 0, m;
  const meName = ME && ME.custom !== false ? String(ME.name || '') : '', known = names.concat(meName ? [meName] : []);
  while ((m = re.exec(s))) {
    if (m[4]) {
      const at = m.index + m[3].length;
      if (at > i) f.append(s.slice(i, at));
      const full = nameAt(s, at + 1, known);
      const nm = full || m[4].slice(1).replace(/[.\-]+$/, ''), tail = full ? '' : m[4].slice(1 + nm.length);
      f.append(el('span', 'mention' + (ME && nm.toLowerCase() === String(ME.name).toLowerCase() ? ' me' : ''), '@' + nm)); if (tail) f.append(tail);
      i = full ? at + 1 + full.length : m.index + m[0].length; re.lastIndex = i; continue;
    }
    if (m.index > i) f.append(s.slice(i, m.index));
    const a = el('a', null, m[1] ? m[1] : m[2].slice(0, 8) + '…' + m[2].slice(-6));
    a.href = m[1] ? m[1] : EXPL + '/tx/' + m[2]; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow';
    f.append(a); i = m.index + m[0].length;
  }
  if (i < s.length) f.append(s.slice(i));
  return f;
}
// t1244u: подсветка ранга (вариант Г): цвет ника + свечение, светящийся значок ранга перед ником, светящееся кольцо аватара. Экипаж — оранжевый ⚑.
const rkCls = p => 'r-' + (p && p.staff ? 'crew' : (p && p.rank && p.rank.id) || 'cadet');
const rkGlyph = p => p && p.staff ? '⚑' : (p && p.rank && p.rank.glyph) || '◇';
const rkTitle = p => p && p.staff ? T('m1094') : p && p.rank ? p.rank.glyph + ' ' + L(p.rank.name) : '';
const AVS = new Map();   // address → актуальный URL аватара (после WS «avatar»)
function avatar(p, cls = 'av') {
  const d = el('span', cls + ' avx ' + rkCls(p)), c = p.eyeHex ? '#' + String(p.eyeHex).replace('#', '').slice(0, 6) : null;
  if (c && /^#[0-9a-fA-F]{6}$/.test(c)) d.style.background = `radial-gradient(circle at 50% 45%, #fff 0 9%, ${c} 10% 38%, #071016 40%)`;
  else d.style.background = 'radial-gradient(circle at 50% 40%, #2b3a44 0 30%, #0b141a 32%)';   // силуэт без ворона
  if (p.address) d.dataset.addr = p.address;
  d.dataset.size = cls === 'bigAv' ? '256' : '64';
  setAvImg(d, AVS.has(p.address) ? AVS.get(p.address) : p.avatar);
  return d;
}
function setAvImg(d, url) {   // картинка поверх глаза ворона; ошибка загрузки → снова глаз
  const old = d.querySelector('img'); if (old) old.remove();
  if (!url || !/^\/api\/comms\/av\/[0-9a-f]{32}$/.test(url)) return;
  const im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.loading = 'lazy'; im.draggable = false;
  im.src = url + '-' + d.dataset.size + '.webp'; im.onerror = () => im.remove(); d.append(im);
}
function nameEl(p, tag = 'span', cls = '') {   // ✦ Ник — цвет/свечение по рангу
  const w = el(tag, 'rname ' + rkCls(p) + (cls ? ' ' + cls : '')); w.title = rkTitle(p);
  w.append(el('span', 'rglyph', rkGlyph(p)), userEl('span', 'nm', p.name));
  return w;
}
function whoBtn(p) {
  const b = el('button', 'who'); b.type = 'button';
  b.append(avatar(p), nameEl(p));
  if (p.staff) b.append(el('span', 'rk crew', T("m1094")));
  b.onclick = () => openCard(p.address);
  return b;
}
function avatarChanged(address, url) {
  AVS.set(address, url);
  document.querySelectorAll('.avx').forEach(d => { if (d.dataset.addr === address) setAvImg(d, url); });
  if (ME && ME.address === address) ME.avatar = url;
}

// ---- картинки: загрузка с токеном → blob URL (кэш) ----
const imgCache = new Map();
function imgUrl(id, thumb) {
  const k = id + (thumb ? ':t' : '');
  const u = '/api/comms/img?id=' + encodeURIComponent(id) + (thumb ? '&thumb=1' : '');
  const load = attempt => fetch(u, { cache: 'no-store', headers: { authorization: 'Bearer ' + TOKEN } })
    .then(r => {
      if ((r.status === 503 || r.status === 404) && attempt < 1) return new Promise(res => setTimeout(res, 1200)).then(() => load(attempt + 1));
      if (!r.ok) throw new Error('img ' + r.status);
      return r.blob();
    }).then(b => URL.createObjectURL(b));
  if (!imgCache.has(k)) imgCache.set(k, load(0).catch(e => { imgCache.delete(k); throw e; }));
  return imgCache.get(k);
}
function attGrid(atts) {
  const g = el('div', 'atts n' + Math.min(3, atts.length));
  for (const a of atts) {
    const b = el('button', 'att'); b.type = 'button'; b.title = T('chat.imgOpen'); b.setAttribute('aria-label', T('chat.imgOpen'));
    const im = el('img'); im.alt = T('chat.imgAlt'); im.decoding = 'async'; if (a.tw && a.th) { im.width = a.tw; im.height = a.th; }
    imgUrl(a.id, true).then(u => { im.src = u; }).catch(() => { b.classList.add('bad'); b.textContent = '⚠'; });
    b.append(im); b.onclick = () => lightbox(a); g.append(b);
  }
  return g;
}
async function lightbox(a) {
  const lb = $('lightbox'), im = $('lbImg'); im.removeAttribute('src'); $('lbMsg').textContent = '…'; lb.hidden = false;
  try { im.src = await imgUrl(a.id, false); $('lbMsg').textContent = (a.w && a.h ? a.w + '×' + a.h : ''); } catch (_) { $('lbMsg').textContent = T('chat.imgFail'); }
}
$('lightbox').onclick = e => { if (e.target.id !== 'lbImg') $('lightbox').hidden = true; };

// ---- t1248u: подготовка и загрузка картинок (общие для аватара и скриншотов) ----
// Байты файла читаются СРАЗУ после выбора (на Android файл из галереи/облака может стать недоступен позже) → проверка формата по сигнатуре →
// декодирование в браузере (предпросмотр из готового Blob) → при необходимости сжатие canvas → WebP/JPEG ≤ 5 МБ → XHR с прогрессом.
const UPL = { maxBytes: 5 * 1024 * 1024, side: { avatar: 1024, img: 2560 }, recompress: { avatar: 1.5 * 1024 * 1024, img: 5 * 1024 * 1024 }, minSide: { avatar: 32, img: 1 }, timeoutMs: 120000 };
function upErr(kind, p) { const e = new Error(kind); e.kind = kind; e.p = p; return e; }
function sniffFmt(b) {
  const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length >= 8 && b[0] === 0x89 && s(1, 3) === 'PNG') return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 12 && s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp';
  if (b.length >= 12 && s(4, 4) === 'ftyp') { const br = s(8, 4); return /^(avif|avis)$/.test(br) ? 'avif' : 'heic'; }
  if (b.length >= 6 && s(0, 3) === 'GIF') return 'gif';
  if (b.length >= 2 && s(0, 2) === 'BM') return 'bmp';
  return null;
}
async function readBytes(f) { try { const b = new Uint8Array(await f.arrayBuffer()); return b; } catch (e) { throw upErr('read'); } }
async function decodeImg(blob) {
  if (globalThis.createImageBitmap) { try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (_) {} }
  const url = URL.createObjectURL(blob);
  try { const im = new Image(); im.src = url; await im.decode(); if (!im.naturalWidth) throw 0; return im; } catch (_) { throw upErr('decode'); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
const toBlobQ = (c, type, q) => new Promise(ok => c.toBlob(b => ok(b), type, q));
async function prepImage(f, kind, stage) {
  stage('read');
  const bytes = await readBytes(f); if (!bytes.length) throw upErr('empty');
  const fmt = sniffFmt(bytes), native = ['png', 'jpeg', 'webp'].includes(fmt);
  const src = new Blob([bytes], { type: native ? 'image/' + fmt : (f.type || 'application/octet-stream') });
  let bmp; try { bmp = await decodeImg(src); } catch (_) { throw upErr('decode'); }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, min = UPL.minSide[kind];
  if (!w || !h) throw upErr('decode');
  if (Math.min(w, h) < min) throw upErr('small', min);
  const side = UPL.side[kind];
  if (native && bytes.length <= UPL.recompress[kind] && Math.max(w, h) <= side * 2) { bmp.close && bmp.close(); return { blob: src, w, h, converted: false }; }
  stage('compress'); await new Promise(r => setTimeout(r, 30));
  let k = Math.min(1, side / Math.max(w, h)), out = null;
  for (let pass = 0; pass < 4 && !out; pass++, k *= 0.75) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); g.fillStyle = '#000'; if (fmt === 'jpeg') g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.88, 0.8, 0.7]) {
      let b = await toBlobQ(c, 'image/webp', q); if (!b || b.type !== 'image/webp') b = await toBlobQ(c, 'image/jpeg', q);   // старые браузеры без WebP-кодера → JPEG
      if (b && b.size <= UPL.maxBytes) { out = { blob: b, w: c.width, h: c.height, converted: true }; break; }
    }
    c.width = c.height = 0;
  }
  bmp.close && bmp.close();
  if (!out) throw upErr('big');
  if (Math.min(out.w, out.h) < min) throw upErr('small', min);
  return out;
}
// XHR вместо fetch: процент отправки, таймаут, понятные ошибки
function xhrUpload(url, blob, onPct, onSent) {
  return new Promise(resolve => {
    const x = new XMLHttpRequest(); x.open('POST', url); x.timeout = UPL.timeoutMs; x.responseType = 'text';
    x.setRequestHeader('authorization', 'Bearer ' + TOKEN); x.setRequestHeader('content-type', 'application/octet-stream');
    x.upload.onprogress = e => { if (e.lengthComputable) onPct(Math.min(100, Math.round(e.loaded * 100 / e.total))); };
    x.upload.onload = () => { onPct(100); onSent && onSent(); };
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch (_) {} resolve({ status: x.status, j }); };
    x.onerror = () => resolve({ status: 0, j: null, net: true }); x.ontimeout = () => resolve({ status: 0, j: null, timeout: true }); x.onabort = () => resolve({ status: 0, j: null, net: true });
    x.send(blob);
  });
}
function upMsg(e) {   // ошибка → понятный текст (RU/EN)
  if (e && e.kind) {
    if (e.kind === 'read') return T('chat.up.eRead'); if (e.kind === 'decode') return T('chat.up.eDecode'); if (e.kind === 'empty') return T('chat.up.eEmpty');
    if (e.kind === 'small') return T('chat.up.eSmall', { p0: e.p }); if (e.kind === 'big') return T('chat.up.eBig');
  }
  const r = e && e.res; if (!r) return String(e && e.message || e);
  const srv = r.j && r.j.error ? L(r.j.error) : '';
  if (r.timeout) return T('chat.up.eTimeout'); if (r.status === 0) return T('chat.up.eNet');
  if (r.status === 401) return T('chat.up.eAuth'); if (r.status === 413) return T('chat.up.e413'); if (r.status === 415) return T('chat.up.e415');
  if (r.status === 429) return srv || T('chat.up.e429', { p0: 'HTTP 429' }); if (r.status === 403) return T('chat.up.e403', { p0: srv || 'HTTP 403' });
  if (r.status === 503) return T('chat.up.eBusy'); if (r.status === 507) return T('chat.up.eFull');
  if (r.status >= 500) return T('chat.up.eServer', { p0: r.status });
  return srv || T('chat.up.eServer', { p0: r.status });
}
async function sendImage(url, blob, ui) {   // → j | throw {res}
  ui.stage('upload', 0);
  const r = await xhrUpload(url, blob, pct => ui.stage('upload', pct), () => ui.stage('server'));
  if (r.status === 200 && r.j && !r.j.error) { ui.stage('done'); return r.j; }
  if (r.status === 401) { const e = new Error('401'); e.res = r; setTimeout(() => logout(), 1500); throw e; }
  const e = new Error('upload'); e.res = r; throw e;
}
// строка прогресса: «чтение файла → сжатие → загрузка N% → обработка на сервере → готово», ошибка + «Повторить»
function upBox(compact = false) {
  const box = el('div', 'upBox' + (compact ? ' compact' : '')), lab = el('div', 'upLab'), bar = el('div', 'upBar'), fill = el('i'), act = el('div', 'upAct');
  bar.append(fill); box.append(lab, bar, act); box.hidden = true;
  const W = { read: 8, compress: 20, upload: 25, server: 95, done: 100 };
  box.stage = (st, pct) => { box.hidden = false; box.classList.remove('err', 'ok'); act.textContent = ''; box.dataset.stage = st; lab.textContent = st === 'upload' ? T('chat.up.upload', { p0: pct || 0 }) : T('chat.up.' + st);
    fill.style.width = (st === 'upload' ? 25 + Math.round((pct || 0) * 0.7) : W[st]) + '%'; if (st === 'done') box.classList.add('ok'); };
  box.fail = (msg, retry) => { box.hidden = false; box.dataset.stage = 'error'; box.classList.add('err'); box.classList.remove('ok'); lab.textContent = msg; fill.style.width = '100%'; act.textContent = '';
    if (retry) act.append(btn('btn sm', '↻ ' + T('chat.up.retry'), null, retry)); };
  box.hide = () => { box.hidden = true; };
  return box;
}

// ---- вложения перед отправкой (кнопка «Прикрепить» на ПК и телефоне, Ctrl+V, перетаскивание) ----
function attacher(strip, ctxFn) {
  const st = { items: [], strip };
  st.busy = () => st.items.some(x => !x.id && !x.err);
  st.failed = () => st.items.some(x => x.err);
  st.ids = () => st.items.filter(x => x.id).map(x => x.id);
  st.clear = () => { for (const x of st.items) if (x.url) URL.revokeObjectURL(x.url); st.items = []; draw(); };
  function draw() {
    strip.textContent = ''; strip.hidden = !st.items.length;
    for (const x of st.items) {
      const t = el('div', 'pv' + (x.id ? '' : x.err ? ' err' : ' up'));
      if (x.url) { const im = el('img'); im.src = x.url; im.alt = ''; t.append(im); }
      if (!x.id) { const u = x.ui; u.classList.add('compact'); t.append(u); }
      t.append(btn('rm', '×', T('chat.attRemove'), () => { st.items = st.items.filter(y => y !== x); if (x.url) URL.revokeObjectURL(x.url); draw(); }));
      if (x.err) t.title = x.err;
      strip.append(t);
    }
  }
  async function go(x) {
    x.err = null; draw();
    try {
      if (!x.blob) { const r = await prepImage(x.f, 'img', st2 => x.ui.stage(st2)); x.blob = r.blob; x.f = null; x.url = URL.createObjectURL(r.blob); draw(); }
      const c = x.ctx, q = new URLSearchParams({ ctx: c.ctx }); if (c.ch) q.set('ch', c.ch); if (c.ticket) q.set('ticket', c.ticket);
      const j = await sendImage('/api/comms/upload?' + q, x.blob, x.ui); x.id = j.att.id;
    } catch (e) { x.err = upMsg(e); x.ui.fail(x.err, x.blob ? () => go(x) : null); toast(x.err, true); }
    draw();
  }
  st.add = files => {
    const lim = INFO.img || {};
    if (lim.enabled === false) return toast(T('chat.imgOff'), true);
    for (const f of files) {
      if (st.items.length >= (lim.perMsg || 3)) { toast(T('chat.attMax', { p0: lim.perMsg || 3 }), true); break; }
      const x = { f, blob: null, url: null, id: null, err: null, ui: upBox(true), ctx: ctxFn() }; st.items.push(x); go(x);
    }
  };
  return st;
}
const imgFiles = list => [...(list || [])].filter(f => f && f.kind !== 'string').map(f => f.getAsFile ? f.getAsFile() : f).filter(f => f && (!f.type || /^image\//.test(f.type)));
function wireDrop(zone, can, st) {
  zone.addEventListener('dragover', e => { if (!can() || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); zone.classList.add('drop'); });
  zone.addEventListener('dragleave', e => { if (e.target === zone) zone.classList.remove('drop'); });
  zone.addEventListener('drop', e => { zone.classList.remove('drop'); if (!can()) return; e.preventDefault(); const f = imgFiles(e.dataTransfer.files); if (f.length) st.add(f); else toast(T('chat.attType'), true); });
}
function wirePaste(inpEl, can, st) { inpEl.addEventListener('paste', e => { if (!can()) return; const f = imgFiles(e.clipboardData && e.clipboardData.items); if (f.length) { e.preventDefault(); st.add(f); } }); }
function wirePick(button, input, st) { button.onclick = () => input.click(); input.onchange = () => { st.add(imgFiles(input.files)); input.value = ''; }; }

// ---- вход: только сессия игры (t1298u) ----
// gate(kind): 'attaching' — тихо подключаемся; 'none'/'ended' — панель «Войди в игру через Xaman в лобби и открой СВЯЗЬ оттуда» + «Открыть игру».
function gate(kind, extra = '') {
  $('login').hidden = false; $('app').hidden = true; $('meChip').hidden = true;
  const att = kind === 'attaching';
  $('gateBody').hidden = att; $('gateOpen').hidden = att;
  $('loginMsg').textContent = att ? T('chat.gate.attaching') : (kind === 'ended' ? T('chat.gate.ended') : T('chat.gate.none')) + (extra ? ' ' + extra : '');
}
function showLogin(msg = '') { gate('none'); if (msg) $('loginMsg').textContent = msg; }
function dropSession() { TOKEN = null; IDENT = ''; const w = ws; ws = null; try { w && w.close(); } catch (_) {} $('link').classList.add('off'); }
function endChat(kind = 'none') { I.clearAuth(); dropSession(); ME = null; ME_ADDR = null; try { setOnlineCount(0); } catch (_) {} gate(kind); }
$('gateOpen').onclick = () => {
  try { if (window.opener && !window.opener.closed) { window.opener.focus(); return; } } catch (_) {}
  const w = window.open('/', 'sh-game'); try { w && w.focus(); } catch (_) {}
};
// токен от сервера/окна игры: только v2 и только та же сессия, что в hunt.auth этого браузера
function acceptToken(t) {
  const b = tokBody(t); if (!b || b.v !== 2 || !R_ADDR.test(b.a || '') || !b.sid || !(b.exp > Date.now())) return false;
  const g = gameAuth(); if (g && (g.address !== b.a || g.sid !== b.sid)) return false;
  if (g) gameWasSource = true;
  TOKEN = t; IDENT = b.a + '|' + b.sid; return true;
}
async function fetchGameToken(body) {
  try {
    const r = await fetch('/api/comms/game-token', { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => null);
    if (r.ok && j && j.commsToken) return { t: j.commsToken };
    return { none: true };
  } catch (_) { return { net: true }; }
}
let tokWait = null;   // ответ окна игры на need-token
function askOpener(ms = 2500) {
  let op = null; try { op = window.opener && !window.opener.closed ? window.opener : null; } catch (_) {}
  if (!op) return Promise.resolve(null);
  return new Promise(res => { const tm = setTimeout(() => { tokWait = null; res(null); }, ms); tokWait = t => { clearTimeout(tm); tokWait = null; res(t); }; try { op.postMessage({ comms: 'need-token' }, location.origin); } catch (_) { clearTimeout(tm); tokWait = null; res(null); } });
}
let attachP = null, lastAttach = 0;
function attach() {
  if (attachP) return attachP;
  attachP = (async () => {
    const wait = 1500 - (Date.now() - lastAttach); if (wait > 0) await new Promise(r => setTimeout(r, wait));   // не долбить сервер при повторных 401
    lastAttach = Date.now();
    if ($('app').hidden) gate('attaching');
    const g = gameAuth();
    // 1) сессия игры из hunt.auth (тот же браузер)  2) только если hunt.auth нет — cookie sh_sess  3) окно игры (need-token)
    let r = await fetchGameToken(g ? { address: g.address, sid: g.sid } : {});
    if (r.t && acceptToken(r.t)) { failedKey = ''; return start(); }
    if (r.net) { dropSession(); gate('none', '⚠'); setTimeout(() => attach(), 5000); return false; }
    const t = await askOpener();
    if (t && acceptToken(t)) { failedKey = ''; return start(); }
    failedKey = g ? g.address + '|' + g.sid : '';   // мёртвая сессия в hunt.auth — не опрашивать, ждём смены в окне игры
    endChat(g ? 'ended' : 'none');
    return false;
  })().finally(() => { attachP = null; });
  return attachP;
}
function logout() { attach(); }   // 401 / истёк токен → тихо заново из сессии игры (не Xaman)

// ---- каналы ----
function rail() {
  const r = $('rail'); r.textContent = '';
  for (const c of INFO.channels) {
    if (chHidden(c.id)) continue;
    const b = el('button'); b.type = 'button'; b.dataset.ch = c.id; b.title = L(c.name); b.setAttribute('aria-label', L(c.name)); b.className = c.id === CH ? 'on' : '';
    b.append(icEl(c.id, 20), el('small', null, L(c.name)));
    if (unread[c.id]) b.append(el('span', 'badge', unread[c.id] > 99 ? '99+' : String(unread[c.id])));
    b.onclick = () => open(c.id); r.append(b);
  }
  const total = Object.entries(unread).reduce((a, [id, n]) => a + (chHidden(id) ? 0 : (n || 0)), 0);
  document.title = (total ? `(${total}) ` : '') + baseTitle;
}
let readT = {};
function seen(ch, id) {   // отметить прочитанным до id (с задержкой, без лишних запросов)
  if (!id || (lastSeen[ch] || 0) >= id) return; lastSeen[ch] = id;
  clearTimeout(readT[ch]); readT[ch] = setTimeout(() => api('/read', { method: 'POST', body: { ch, last: lastSeen[ch] } }).catch(() => {}), 600);
}
function open(ch) {
  if (!chInfo(ch) || chHidden(ch)) ch = 'general';
  CH = ch; unread[ch] = 0; rail(); cancelReply(); MACS.forEach(m => m.reset());
  const c = chInfo(ch);
  setChTitle(c); $('chDesc').textContent = L(c.desc);
  $('vChat').hidden = c.kind !== 'chat'; $('vIdeas').hidden = ch !== 'ideas'; $('vTickets').hidden = ch !== 'tickets';
  const tools = $('chTools'); tools.textContent = '';
  if (ME.staff && extrasOn(INFO)) { const rb = icLabeled('btn sm ghost' + (REPORTS ? ' warn' : ''), 'report', String(REPORTS), T('chat.reportsTitle'), openReports, 18); rb.id = 'repBtn'; tools.append(rb); }
  if (c.kind === 'chat') {
    if (c.faq) tools.append(icLabeled('btn sm', 'faq', T('faq.menu'), T('faq.menu-aria'), openFaq, 18));
    if (ME.staff && extrasOn(INFO)) {
      const sel = el('select', 'btn sm ghost'); sel.title = T('chat.slowTitle'); sel.setAttribute('aria-label', T('chat.slowTitle'));
      for (const s of [0, 5, 10, 30, 60, 300]) { const o = el('option', null, s ? '🐢 ' + T('chat.slowSec', { p0: s }) : '🐢 ' + T('chat.slowOff')); o.value = s; sel.append(o); }
      sel.value = String([0, 5, 10, 30, 60, 300].includes(c.slow || 0) ? c.slow || 0 : 0);
      sel.onchange = async () => { try { await api('/mod/slow', { method: 'POST', body: { ch, sec: +sel.value } }); toast(T('chat.slowSet')); } catch (e) { toast(e.message, true); } };
      tools.append(sel);
    }
    $('faqBanner').hidden = !c.faq;
    applyPerms(); loadHistory(); loadPins();
  }
  if (ch === 'ideas') {
    for (const [k, t] of [['top', T("m1100")], ['new', T("m1101")]]) tools.append(btn('btn sm' + (ideaSort === k ? '' : ' ghost'), t, null, () => { ideaSort = k; open('ideas'); }));
    loadIdeas();
  }
  if (ch === 'tickets') {
    tools.append(btn('btn sm', T("m1102"), null, newTicket));
    if (ME.staff) { const sel = el('select', 'btn sm ghost'); sel.id = 'tFilter'; for (const [v, t] of [['active', T("m1103")], ['waiting_staff', T("m1104")], ['answered', T("m1105")], ['closed', T("m1106")], ['', T("m1107")]]) { const o = el('option', null, t); o.value = v; sel.append(o); } sel.value = tFilter; sel.onchange = () => { tFilter = sel.value; loadTickets(); }; tools.append(sel); }
    curTicket ? openTicket(curTicket) : loadTickets();
  }
}
function canWrite(c) { if (!c) return false; if (ME.staff) return true; if (c.write === 'staff') return false; return !!ME.canPost; }
function applyPerms() {
  const c = chInfo(CH) || chInfo('general');
  const w = canWrite(c); $('composer').hidden = !w; $('roNote').hidden = w;
  $('roNote').textContent = ME.mutedUntil ? T("m1550", { p0: (tm(ME.mutedUntil)) }) : c.write === 'staff' ? T('chat.roNews') : T('m1170');
  $('attBtn').hidden = !(c.images && imagesOn(INFO));
  $('slowNote').hidden = !(c.slow > 2 && !ME.staff); if (c.slow > 2) { const sn = $('slowNote'); sn.textContent = ''; sn.append(icEl('slow', 18), document.createTextNode(' ' + T('chat.slowNote', { p0: c.slow }))); }
  $('inp').placeholder = c.id === 'general' ? T('m1179') : c.images && !matchMedia('(pointer:coarse)').matches ? T('chat.phImg') : T('chat.ph');
  $('ideaForm').hidden = !ME.canPost; $('ideaRo').hidden = ME.canPost;
}

// ---- каналы-чаты (эфир, новости, баги, трофеи, корабли, помощь) ----
let replyTo = null;
function setReply(m) { replyTo = m; $('replyBar').hidden = false; const t = $('replyTxt'); t.textContent = ''; t.append(icEl('reply', 18), document.createTextNode(' '), userEl('span', 'nm', m.from.name), ' ', userEl('span', 'dim', (m.body || (m.atts.length ? '🖼' : '')).slice(0, 80))); $('inp').focus(); }
function cancelReply() { replyTo = null; $('replyBar').hidden = true; }
$('replyX').onclick = cancelReply;
function reactRow(m, d) {
  const c = chInfo(m.ch), r = el('div', 'reacts');
  const map = new Map((m.reactions || []).map(x => [x.e, x]));
  if (c && c.votes) { const v = map.get('▲') || { e: '▲', n: 0, mine: false }; const b = btn('rc vote2' + (v.mine ? ' on' : ''), '▲ ' + v.n + ' · ' + T('chat.metoo'), T('chat.metooTitle'), () => toggleReact(m, '▲', d)); b.disabled = !ME.canPost && !ME.staff; r.append(b); }
  for (const x of m.reactions || []) { if (x.e === '▲' || !x.n) continue; r.append(btn('rc' + (x.mine ? ' on' : ''), x.e + ' ' + x.n, null, () => toggleReact(m, x.e, d))); }
  return r;
}
async function toggleReact(m, e, d) {
  const cur = (m.reactions || []).find(x => x.e === e);
  try { const j = await api('/react', { method: 'POST', body: { id: m.id, emoji: e, on: !(cur && cur.mine) } }); m.reactions = j.reactions; d.querySelector('.reacts').replaceWith(reactRow(m, d)); } catch (er) { toast(er.message, true); }
}
function pickEmoji(m, d, anchor) {
  const p = $('emojiPick'); p.textContent = '';
  for (const e of INFO.reactions || []) p.append(btn('ep', e, null, () => { p.hidden = true; toggleReact(m, e, d); }));
  p.style.left = '0px'; p.style.top = '0px'; p.hidden = false;
  const r = anchor.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px'; p.style.top = (r.top - h - 6 > 6 ? r.top - h - 6 : r.bottom + 6) + 'px';
}
document.addEventListener('click', e => { const p = $('emojiPick'); if (!p.hidden && !p.contains(e.target) && !e.target.closest('.acReact')) p.hidden = true; });   // t1841: icon/SVG click is still on the smile button
function msgNode(m) {
  const mentioned = (m.mentions || []).includes(ME.address) && m.from.address !== ME.address;
  const d = el('div', 'msg' + (m.from.address === ME.address ? ' mine' : '') + (m.from.staff ? ' staff' : '') + (mentioned ? ' mentioned' : '') + (m.pinned ? ' pinned' : '') + (m.kind ? ' auto' : '')); d.dataset.id = m.id; d._m = m;
  const meta = el('div', 'meta'); meta.append(whoBtn(m.from));
  if (m.pinned) { const pt = el('span', 'pinTag'); pt.append(icEl('pin', 12)); meta.append(pt); }
  if (m.editedAt) { const et = el('span', 'editTag'); et.title = T('chat.editedTitle', { p0: tm(m.editedAt) }); et.append(document.createTextNode(T('chat.edited'))); meta.append(et); }
  meta.append(el('time', null, tm(m.at)));
  const acts = el('span', 'acts');
  const c = chInfo(m.ch);
  if (canWrite(c) && !m.kind) acts.append(icBtn('ac', 'reply', T('chat.reply'), () => setReply(m)));
  if (ME.canPost || ME.staff) { const rb = icBtn('ac acReact', 'react', T('chat.react'), null); rb.onclick = ev => { ev.stopPropagation(); pickEmoji(m, d, rb); }; acts.append(rb); }
  if (canEditMsg(m)) acts.append(icBtn('ac', 'edit', T('chat.edit'), () => startEdit(m, d)));
  if (ME.staff && m.editCount) acts.append(icBtn('ac', 'history', T('chat.editHistory'), () => showEditHistory(m.id, false)));
  if (m.from.address !== ME.address && extrasOn(INFO)) acts.append(icBtn('ac', 'report', T('chat.report'), () => reportMsg(m)));
  if (ME.staff) {
    acts.append(icBtn('ac', m.pinned ? 'unpin' : 'pin', m.pinned ? T('chat.unpin') : T('chat.pin'), async () => { try { await api('/pin', { method: 'POST', body: { id: m.id, on: !m.pinned } }); } catch (e) { toast(e.message, true); } }));
    // t1263u: экипаж удаляет любое сообщение (в т.ч. чужие / с картинками) — на PC и mobile
    acts.append(icBtn('ac mod', 'delete', T("m1109"), async () => { if (!confirm(T("m1110"))) return; try { await api('/mod/delete?id=' + encodeURIComponent(m.id), { method: 'POST', body: {} }); } catch (e) { toast(e.message, true); } }));
  }
  meta.append(acts); d.append(meta);
  if (m.reply) {
    const q = el('button', 'quote'); q.type = 'button';
    q.append(icEl('reply', 12), document.createTextNode(' '), userEl('span', 'nm', m.reply.name), ' ', m.reply.deleted ? el('i', 'dim', T('chat.replyDeleted')) : userEl('span', 'dim', (m.reply.snippet || '') + (m.reply.atts ? ' 🖼' : '')));
    q.onclick = () => jumpTo(m.reply.id); d.append(q);
  }
  const b = el('div', 'body');
  if (m.kind === 'auto_unload') { const at = el('span', 'autoTxt'); at.append(icEl('trophies', 14), document.createTextNode(' ' + T('chat.autoUnload', { p0: m.body }))); b.append(at); }
  else if (m.body) b.append(richText(m.body, m.mnames || []));
  d.append(b);
  if (m.atts && m.atts.length) d.append(attGrid(m.atts));
  d.append(reactRow(m, d));
  return d;
}
function jumpTo(id) { const n = document.querySelector(`#msgs [data-id="${id}"]`); if (n) { n.scrollIntoView({ block: 'center', behavior: 'smooth' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1500); } else toast(T('chat.notLoaded')); }
async function loadHistory(before = 0) {
  const list = $('msgs'), ch = CH;
  let j; try { j = await api('/history?ch=' + encodeURIComponent(ch) + (before ? '&before=' + before : '')); } catch (e) { return toast(e.message, true); }
  if (ch !== CH) return;
  const c = chInfo(ch); if (c && typeof j.slow === 'number') { c.slow = j.slow; applyPerms(); }
  if (!before) list.textContent = '';
  const prevH = list.scrollHeight;
  const frag = document.createDocumentFragment();
  if (j.msgs.length >= 60) { const mb = btn('btn sm ghost more', T("m1111"), null, () => { mb.remove(); loadHistory(j.msgs[0].id); }); frag.append(mb); }
  j.msgs.forEach(m => frag.append(msgNode(m)));
  if (!j.msgs.length && !before) frag.append(el('div', 'msg sys', T(ch === 'general' ? "m1112" : 'chat.empty')));
  list.prepend(frag);
  if (!before) { list.scrollTop = list.scrollHeight; if (j.msgs.length) seen(ch, j.msgs[j.msgs.length - 1].id); } else list.scrollTop = list.scrollHeight - prevH;
}
async function loadPins() {
  const bar = $('pinBar'), ch = CH; let j; try { j = await api('/pins?ch=' + encodeURIComponent(ch)); } catch (_) { bar.hidden = true; return; }
  if (ch !== CH) return;
  bar.textContent = ''; bar.hidden = !j.pins.length; if (!j.pins.length) return;
  const head = icLabeled('pinHead', 'pin', T('chat.pinned', { p0: j.pins.length }) + ' ▾', null, () => { lst.hidden = !lst.hidden; }, 18);
  const lst = el('div', 'pinList'); lst.hidden = j.pins.length > 1;
  for (const m of j.pins) {
    const it = el('button', 'pinItem'); it.type = 'button';
    it.append(userEl('b', 'nm', m.from.name), ' ', userEl('span', null, m.kind === 'auto_unload' ? '🏆 ' + T('chat.autoUnload', { p0: m.body }) : (m.body || '').slice(0, 140) + (m.atts.length ? ' 🖼' : '')));
    it.onclick = () => jumpTo(m.id); lst.append(it);
  }
  bar.append(head, lst);
}
// ---- t1243u: @-подсказки как в Discord: «@» + первые буквы → список пилотов; ↑/↓, Enter/Tab — вставить, Esc — закрыть; клик/тап ----
const TOUCH = matchMedia('(pointer:coarse)').matches;
function mentionAC(ta, ctxFn) {
  const host = ta.closest('form'); host.classList.add('macHost');
  const box = el('div', 'mac'); box.hidden = true; box.id = ta.id + 'Mac'; box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', T('chat.macAria')); host.append(box);
  ta.setAttribute('aria-autocomplete', 'list'); ta.setAttribute('aria-controls', box.id);
  let items = [], sel = 0, tok = null, seq = 0, timer = 0, empty = new Set();
  const cache = new Map();
  const ctxKey = c => c ? (c.ticket ? 't' + c.ticket : 'c' + c.ch) : '';
  function token() {   // «@часть» прямо перед курсором (имя может содержать пробелы)
    if (ta.selectionStart !== ta.selectionEnd) return null;
    const pos = ta.selectionStart, before = ta.value.slice(Math.max(0, pos - 18), pos);
    const m = before.match(/(?:^|[^\p{L}\p{N}_])@([\p{L}\p{N}_][\p{L}\p{N}_ .\-]{0,15}|)$/u);
    if (!m) return null;
    const q = m[1]; if (/\s{2}|^\s/.test(q)) return null;
    return { q, start: pos - q.length - 1, end: pos };
  }
  function close() { box.hidden = true; items = []; tok = null; ta.removeAttribute('aria-activedescendant'); clearTimeout(timer); }
  function draw() {
    box.textContent = '';
    if (!items.length || !tok) return close();
    box.append(el('div', 'macHead', T('chat.macHead') + (tok.q ? ' · @' + tok.q : '')));
    items.forEach((p, i) => {
      const it = el('div', 'macIt' + (i === sel ? ' on' : '')); it.id = box.id + '-' + i; it.setAttribute('role', 'option'); it.setAttribute('aria-selected', i === sel ? 'true' : 'false');
      const nm = userEl('span', 'nm'), k = Math.min(tok.q.length, p.name.length);
      if (k && p.name.toLowerCase().startsWith(tok.q.toLowerCase())) nm.append(el('b', null, p.name.slice(0, k)), p.name.slice(k)); else nm.textContent = p.name;
      const rn = el('span', 'rname ' + rkCls(p)); rn.title = rkTitle(p); rn.append(el('span', 'rglyph', rkGlyph(p)), nm);
      it.append(avatar(p), rn, p.staff ? el('span', 'rk crew', T('m1094')) : el('span', 'rk ' + p.rank.id, p.rank.glyph + ' ' + L(p.rank.name)));
      if (p.recent) it.append(el('span', 'macTag', T('chat.macRecent')));
      it.addEventListener('pointerdown', e => e.preventDefault());   // фокус остаётся в поле (клавиатура на телефоне не прячется)
      it.addEventListener('mousedown', e => e.preventDefault());
      it.addEventListener('click', e => { e.preventDefault(); pick(i); });
      it.addEventListener('mousemove', () => { if (sel !== i) { sel = i; mark(); } });
      box.append(it);
    });
    if (!TOUCH) box.append(el('div', 'macHint', T('chat.macHint')));
    box.hidden = false; mark();
  }
  function mark() { [...box.querySelectorAll('.macIt')].forEach((n, i) => { n.classList.toggle('on', i === sel); n.setAttribute('aria-selected', i === sel ? 'true' : 'false'); }); const on = box.querySelector('.macIt.on'); if (on) { ta.setAttribute('aria-activedescendant', on.id); on.scrollIntoView({ block: 'nearest' }); } }
  function pick(i) {
    const p = items[i], t = token(); if (!p || !t) return close();
    const ins = '@' + p.name + ' ', after = ta.value.slice(t.end).replace(/^ /, '');
    ta.value = (ta.value.slice(0, t.start) + ins + after).slice(0, 500);
    const c = Math.min(500, t.start + ins.length); ta.setSelectionRange(c, c);
    close(); if (ta.oninput) ta.oninput(); ta.focus();
  }
  async function fetchFor(t) {
    const c = ctxFn(); if (!c) return close();
    const key = ctxKey(c) + '|' + t.q.toLowerCase();
    if (cache.has(key)) { items = cache.get(key); sel = 0; return draw(); }
    for (const e of empty) if (e.startsWith(ctxKey(c) + '|') && key.startsWith(e) && e.split('|')[1]) { items = []; return close(); }   // нет совпадений для более короткого префикса
    const my = ++seq;
    try {
      const j = await api('/suggest?q=' + encodeURIComponent(t.q) + (c.ticket ? '&ticket=' + c.ticket : '&ch=' + encodeURIComponent(c.ch)));
      if (my !== seq) return;
      cache.set(key, j.items); if (cache.size > 200) cache.delete(cache.keys().next().value);
      if (!j.items.length) empty.add(key);
      const t2 = token(); if (!t2 || t2.q !== t.q) return;
      tok = t2; items = j.items; sel = 0; draw();
    } catch (_) { if (my === seq) close(); }
  }
  function update() {
    const t = token(); if (!t) return close();
    tok = t; clearTimeout(timer);
    const c = ctxFn(), key = c ? ctxKey(c) + '|' + t.q.toLowerCase() : '';
    if (cache.has(key)) { items = cache.get(key); sel = 0; return draw(); }
    timer = setTimeout(() => fetchFor(t), 120);
  }
  ta.addEventListener('input', update);
  ta.addEventListener('click', update);
  ta.addEventListener('keyup', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') update(); });
  ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta) close(); }, 150));
  host.addEventListener('keydown', e => {   // capture: раньше Enter=отправить и глобального Esc
    if (e.target !== ta || box.hidden || !items.length || e.isComposing) return;
    let done = true;
    if (e.key === 'ArrowDown') { sel = (sel + 1) % items.length; mark(); }
    else if (e.key === 'ArrowUp') { sel = (sel - 1 + items.length) % items.length; mark(); }
    else if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) pick(sel);
    else if (e.key === 'Escape') close();
    else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  const api_ = { close, reset: () => { cache.clear(); empty.clear(); close(); } }; MACS.push(api_); return api_;
}
const comp = attacher($('attStrip'), () => ({ ctx: 'msg', ch: CH }));
wirePick($('attBtn'), $('fileInp'), comp);
wirePaste($('inp'), () => !$('attBtn').hidden, comp);
wireDrop($('vChat'), () => !$('attBtn').hidden && !$('composer').hidden, comp);
const inp = $('inp');
inp.oninput = () => { $('cnt').textContent = inp.value.length + '/500'; inp.style.height = 'auto'; inp.style.height = Math.min(120, inp.scrollHeight) + 'px'; };
inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('composer').requestSubmit(); } if (e.key === 'Escape') cancelReply(); };
const macChat = mentionAC($('inp'), () => { const c = chInfo(CH); return c && c.kind === 'chat' ? { ch: CH } : null; });
$('composer').onsubmit = async e => {
  e.preventDefault(); const t = inp.value.trim(), ids = comp.ids();
  if (comp.busy()) return toast(T('chat.attWait'));
  if (!t && !ids.length) return;
  const c = chInfo(CH);
  $('sendBtn').disabled = true;
  try { const j = await api('/send', { method: 'POST', body: { ch: CH, body: t, replyTo: replyTo ? replyTo.id : null, atts: ids.length ? ids : null } }); inp.value = ''; inp.oninput(); comp.clear(); cancelReply(); addMsg(j.m); }
  catch (er) { toast(er.message, true); }
  setTimeout(() => $('sendBtn').disabled = false, ME.staff ? 2000 : Math.max(2000, ((c && c.slow) || 0) * 1000));
};
function addMsg(m) {
  if (m.ch !== CH) return;
  const list = $('msgs'); if (list.querySelector(`[data-id="${m.id}"]`)) return;
  list.querySelector('.msg.sys')?.remove();
  const near = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  list.append(msgNode(m)); if (near || m.from.address === ME.address) list.scrollTop = list.scrollHeight;
  if (!document.hidden) seen(m.ch, m.id);
}
async function reportMsg(m) {
  const reason = prompt(T('chat.reportAsk'), ''); if (reason === null) return;
  try { const j = await api('/report?id=' + encodeURIComponent(m.id), { method: 'POST', body: { reason } }); toast(j.already ? T('chat.reportAlready') : T('chat.reportSent')); } catch (e) { toast(e.message, true); }
}

// ---- жалобы (экипаж) ----
async function openReports() {
  const box = $('repBody'); box.textContent = ''; box.append(el('div', 'dim', '…')); $('reports').hidden = false;
  let j; try { j = await api('/mod/reports'); } catch (e) { box.textContent = e.message; return; }
  box.textContent = ''; REPORTS = j.n; const rb = $('repBtn'); if (rb) { rb.textContent = ''; rb.append(icEl('report', 18), document.createTextNode(' ' + REPORTS)); rb.classList.toggle('warn', !!REPORTS); }
  if (!j.reports.length) { box.append(el('div', 'empty', T('chat.reportsNone'))); return; }
  for (const r of j.reports) {
    const it = el('div', 'repItem');
    const head = el('div', 'meta'); const ci = r.m && chInfo(r.m.ch); { const hb = el('b', null); hb.append(icEl('report', 12), document.createTextNode(' ' + r.n)); head.append(hb, el('span', 'dim', ci ? L(ci.name) : ''), el('time', 'dim mono', tm(r.last))); } it.append(head);
    if (r.m) { const mm = el('div', 'msg'); const mt = el('div', 'meta'); mt.append(whoBtn(r.m.from), el('time', null, tm(r.m.at))); mm.append(mt); const bb = el('div', 'body'); if (r.m.deleted) bb.append(el('i', 'dim', T('chat.replyDeleted'))); else if (r.m.kind === 'auto_unload') bb.append('🏆 ' + T('chat.autoUnload', { p0: r.m.body })); else bb.append(richText(r.m.body || '')); mm.append(bb); if (r.m.atts && r.m.atts.length) mm.append(attGrid(r.m.atts)); it.append(mm); }
    for (const x of r.by) { const l = el('div', 'repBy'); l.append(userEl('span', 'nm', x.from.name), ': ', userEl('span', null, x.reason || '—')); it.append(l); }
    const row = el('div', 'staffRow');
    const act = a => async () => { try { await api('/mod/report?id=' + encodeURIComponent(r.msgId), { method: 'POST', body: { action: a } }); openReports(); } catch (e) { toast(e.message, true); } };
    if (r.m && !r.m.deleted) row.append(btn('btn sm warn', T('chat.reportDelete'), null, act('delete')));
    row.append(btn('btn sm ghost', T('chat.reportDismiss'), null, act('dismiss')));
    it.append(row); box.append(it);
  }
}
$('reports').onclick = e => { if (e.target.id === 'reports' || e.target.hasAttribute('data-close')) $('reports').hidden = true; };

// ---- FAQ (из каталога игры; только справка) ----
function openFaq() {
  const box = $('faqBody'); box.textContent = '';
  const C = globalThis.SpaceHuntCatalog.en, keys = Object.keys(C);
  for (const k of ['faq.intro', 'faq.about1', 'faq.about3']) if (C[k]) box.append(el('p', 'dim', T(k)));
  let det = null;
  for (const k of keys) {
    if (/^faq\.q\d+$/.test(k)) { det = el('details'); det.append(el('summary', null, T(k))); box.append(det); }
    else if (det && /^faq\.a\d+[a-z]?$/.test(k)) det.append(el('p', null, T(k)));
  }
  $('faq').hidden = false;
}
$('faqBannerBtn').onclick = openFaq;
$('faq').onclick = e => { if (e.target.id === 'faq' || e.target.hasAttribute('data-close')) $('faq').hidden = true; };

// ---- идеи ----
const ST_RU = { new: T("m1113"), accepted: T("m1114"), rejected: T("m1115"), done: T("m1116") };
function ideaNode(i) {
  const d = el('div', 'idea'); d.dataset.id = i.id;
  const v = el('button', 'vote' + (i.mine ? ' on' : '')); v.type = 'button'; v.title = ME.canPost ? T("m1117") : T("m1118");
  v.append(el('b', null, '▲'), el('span', 'n', String(i.votes))); v.disabled = !ME.canPost;
  v.onclick = async () => { try { const j = await api('/ideas/vote?id=' + encodeURIComponent(i.id), { method: 'POST', body: { on: !v.classList.contains('on') } }); v.classList.toggle('on', j.idea.mine); v.querySelector('.n').textContent = j.idea.votes; } catch (e) { toast(e.message, true); } };
  const t = el('div', 'txt'); const meta = el('div', 'meta'); meta.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;margin-bottom:3px';
  meta.append(whoBtn(i.from), el('span', 'st ' + i.status, ST_RU[i.status] || i.status), el('time', 'mono dim', tm(i.at)));
  t.append(meta); const b = el('div'); b.append(richText(i.body)); t.append(b);
  if (ME.staff) {
    const r = el('div', 'staffRow');
    for (const [s, l] of [['accepted', T("m1119")], ['done', T("m1120")], ['rejected', T("m1121")], ['new', '↺']]) { if (s === i.status) continue; r.append(btn('btn sm ghost', l, null, async () => { try { await api('/ideas/status?id=' + encodeURIComponent(i.id), { method: 'POST', body: { status: s } }); loadIdeas(); } catch (e) { toast(e.message, true); } })); }
    r.append(btn('btn sm warn', T("m1109"), null, async () => { if (!confirm(T("m1122"))) return; try { await api('/ideas/delete?id=' + encodeURIComponent(i.id), { method: 'POST', body: {} }); d.remove(); } catch (e) { toast(e.message, true); } }));
    t.append(r);
  }
  d.append(v, t); return d;
}
async function loadIdeas() {
  let j; try { j = await api('/ideas?sort=' + ideaSort); } catch (e) { return toast(e.message, true); }
  const l = $('ideas'); l.textContent = '';
  if (!j.ideas.length) l.append(el('div', 'empty', T("m1123")));
  j.ideas.forEach(i => l.append(ideaNode(i)));
  const mx = j.ideas.reduce((a, i) => Math.max(a, i.id), 0); if (mx) seen('ideas', mx);
}
$('ideaForm').onsubmit = async e => {
  e.preventDefault(); const t = $('ideaInp').value.trim(); if (!t) return;
  try { await api('/ideas', { method: 'POST', body: { body: t } }); $('ideaInp').value = ''; ideaSort = 'new'; open('ideas'); toast(T("m1124")); } catch (er) { toast(er.message, true); }
};

// ---- тикеты ----
let tFilter = 'active';
const TST_RU = { open: T("m1125"), waiting_staff: T("m1126"), answered: T("m1127"), closed: T("m1128") };
const tNewAtt = attacher($('tNewStrip'), () => ({ ctx: 'ticket' }));
const tRepAtt = attacher($('tRepStrip'), () => ({ ctx: 'ticket', ticket: curTicket }));
wirePick($('tNewAttBtn'), $('tNewFile'), tNewAtt); wirePaste($('tBody'), () => true, tNewAtt); wireDrop($('tNew'), () => !$('tNew').hidden, tNewAtt);
wirePick($('tRepAttBtn'), $('tRepFile'), tRepAtt); wirePaste($('tReplyInp'), () => true, tRepAtt); wireDrop($('tView'), () => !$('tView').hidden, tRepAtt);
async function loadTickets() {
  $('tView').hidden = true; $('tNew').hidden = true; $('tList').hidden = false; curTicket = null; tRepAtt.clear();
  let j; try { j = await api('/tickets' + (ME.staff ? '?status=' + encodeURIComponent(tFilter) : '')); } catch (e) { return toast(e.message, true); }
  const l = $('tList'); l.textContent = '';
  if (!j.tickets.length) l.append(el('div', 'empty', ME.staff ? T("m1129") : T("m1130")));
  for (const t of j.tickets) {
    const b = el('button', 'tk'); b.type = 'button';
    const l1 = el('div', 'l1'); l1.append(el('span', 'no', ticketNo(t)), el('span', 'st ' + t.status, TST_RU[t.status] || t.status), el('span', 'dim', L(t.catName)));
    if (ME.staff) l1.append(el('span', 'dim', '·'), nameEl(t.from));
    l1.append(el('time', 'mono dim', tm(t.updated))); l1.lastChild.style.marginLeft = 'auto';
    b.append(l1, userEl('div', 'l2', t.subject)); b.onclick = () => openTicket(t.id); l.append(b);
  }
}
function newTicket() {
  if (CH !== 'tickets') open('tickets');
  $('tList').hidden = true; $('tView').hidden = true; $('tNew').hidden = false;
  const s = $('tCat'); if (!s.options.length) for (const [k, v] of Object.entries(INFO.cats)) { const o = el('option', null, L(v)); o.value = k; s.append(o); }
  $('tNewAttBtn').hidden = !imagesOn(INFO);
  $('tSubj').focus();
}
$('tCancel').onclick = () => { tNewAtt.clear(); loadTickets(); };
$('tSend').onclick = async () => {
  if (tNewAtt.busy()) return toast(T('chat.attWait'));
  try { const ids = tNewAtt.ids(); const j = await api('/tickets', { method: 'POST', body: { category: $('tCat').value, subject: $('tSubj').value, body: $('tBody').value, tx: $('tTx').value, atts: ids.length ? ids : null } });
    $('tSubj').value = $('tBody').value = $('tTx').value = ''; tNewAtt.clear(); toast(T("m1551", { p0: (ticketNo(j.ticket)) })); openTicket(j.ticket.id); } catch (e) { toast(e.message, true); }
};
async function openTicket(id) {
  let j; try { j = await api('/ticket?id=' + encodeURIComponent(id)); } catch (e) { toast(e.message, true); return loadTickets(); }
  if (curTicket !== id) tRepAtt.clear();
  curTicket = id; const t = j.ticket;
  $('tList').hidden = true; $('tNew').hidden = true; $('tView').hidden = false;
  $('tRepAttBtn').hidden = !imagesOn(INFO);
  const inf = $('tInfo'); inf.textContent = ''; inf.append(userEl('b', null, t.subject));
  const sub = el('span', 'mono dim tno', `${ticketNo(t)} · ${L(t.catName)} · `); inf.append(sub, el('span', 'st ' + t.status, TST_RU[t.status]));
  if (t.tx) { const a = el('a', 'mono', ' tx ' + t.tx.slice(0, 8) + '…'); a.href = EXPL + '/tx/' + t.tx; a.target = '_blank'; a.rel = 'noopener'; inf.append(a); }
  const acts = $('tActs'); acts.textContent = '';
  const st = async (status, bug) => { try { await api('/ticket/status?id=' + encodeURIComponent(id), { method: 'POST', body: { status, bug } }); openTicket(id); } catch (e) { toast(e.message, true); } };
  if (t.status !== 'closed') acts.append(btn('btn sm ghost', T("m0734"), null, () => st('closed')));
  else acts.append(btn('btn sm ghost', T("m1133"), null, () => st('reopen')));
  if (ME.staff && t.category === 'bug') acts.append(btn('btn sm ghost', T("m1134"), null, () => st('closed', true)));
  const l = $('tMsgs'); l.textContent = '';
  const tNames = [...new Set(j.msgs.map(m => m.from.custom ? m.from.name : null).filter(Boolean))];
  if (ME.staff) { const w = el('div', 'msg sys'); w.append(T("m1135") + " "); w.append(whoBtn(t.from)); l.append(w); }
  for (const m of j.msgs) {
    const d = el('div', 'msg' + (m.staff ? ' staff' : '') + (m.from.address === ME.address ? ' mine' : '') + (m.deleted ? ' deleted' : ''));
    d.dataset.tid = m.id; d._tm = m;
    const meta = el('div', 'meta'); meta.append(whoBtn(m.from));
    if (m.editedAt) { const et = el('span', 'editTag'); et.title = T('chat.editedTitle', { p0: tm(m.editedAt) }); et.append(document.createTextNode(T('chat.edited'))); meta.append(et); }
    meta.append(el('time', null, tm(m.at)));
    const acts = el('span', 'acts');
    if (canEditTicketMsg(m)) acts.append(icBtn('ac', 'edit', T('chat.edit'), () => startTicketEdit(m, d, tNames)));
    if (ME.staff && m.editCount) acts.append(icBtn('ac', 'history', T('chat.editHistory'), () => showEditHistory(m.id, true)));
    if (ME.staff && !m.deleted) acts.append(icBtn('ac mod', 'delete', T("m1109"), async () => { if (!confirm(T("m1110"))) return; try { await api('/mod/delete?id=' + encodeURIComponent(m.id), { method: 'POST', body: { ticket: true } }); openTicket(curTicket); } catch (e) { toast(e.message, true); } }));
    meta.append(acts); d.append(meta);
    if (m.deleted) { const b = el('div', 'body'); b.append(el('i', 'dim', T('chat.replyDeleted'))); d.append(b); }
    else if (m.body) { const b = el('div', 'body'); b.append(richText(m.body, tNames)); d.append(b); }
    if (m.atts && m.atts.length) d.append(attGrid(m.atts));
    l.append(d);
  }
  l.scrollTop = l.scrollHeight;
  $('tReplyInp').placeholder = ME.staff && t.from.address !== ME.address ? T("m1136") : T("m1137");
}
const macTicket = mentionAC($('tReplyInp'), () => curTicket ? { ticket: curTicket } : null);
$('tBack').onclick = loadTickets;
$('tReplyInp').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('tReply').requestSubmit(); } };
$('tReply').onsubmit = async e => {
  e.preventDefault(); const t = $('tReplyInp').value.trim(), ids = tRepAtt.ids(); if ((!t && !ids.length) || !curTicket) return;
  if (tRepAtt.busy()) return toast(T('chat.attWait'));
  try { await api('/ticket/reply?id=' + encodeURIComponent(curTicket), { method: 'POST', body: { body: t, atts: ids.length ? ids : null } }); $('tReplyInp').value = ''; tRepAtt.clear(); openTicket(curTicket); } catch (er) { toast(er.message, true); }
};

// ---- карточка профиля ----
// t1244u: аватар — выбор файла → предпросмотр квадрата → сохранить; убрать своё; экипаж убирает чужое
function avatarControls(p, big) {
  const w = el('div', 'avCtl'), mine = p.address === ME.address;
  const info = INFO && INFO.avatar || { enabled: false, perDay: 5 };
  if (!mine) { w.append(btn('btn sm warn', T('chat.avModRemove'), null, async () => { if (!confirm(T('chat.avModConfirm'))) return; try { await api('/mod/avatar-remove', { method: 'POST', body: { address: p.address } }); toast(T('chat.avRemoved')); avatarChanged(p.address, null); } catch (e) { toast(e.message, true); } })); return w; }
  if (!info.enabled) { w.append(el('div', 'dim', T('chat.avOff'))); return w; }
  const can = ME.canPost || ME.staff;
  const file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
  const row = el('div', 'row'), pick = btn('btn sm', AVS.get(p.address) || p.avatar ? T('chat.avChange') : T('chat.avSet'), null, () => file.click());
  const rm = btn('btn sm ghost', T('chat.avRemove'), null, async () => { try { await api('/avatar/remove', { method: 'POST' }); toast(T('chat.avRemoved')); avatarChanged(p.address, null); rm.hidden = true; pick.textContent = T('chat.avSet'); } catch (e) { toast(e.message, true); } });
  rm.hidden = !(AVS.has(p.address) ? AVS.get(p.address) : p.avatar);
  pick.disabled = !can; row.append(pick, rm);
  const hint = el('div', 'dim avHint', can ? T('chat.avHint', { p0: info.perDay }) : T('chat.avNeedRaven'));
  const prev = el('div', 'avPrev'); prev.hidden = true;
  const ub = upBox();
  file.onchange = async () => {
    const f = file.files && file.files[0]; if (!f) return;
    prev.textContent = ''; prev.hidden = true; pick.disabled = true;
    let r;
    try { r = await prepImage(f, 'avatar', st => ub.stage(st)); }   // байты читаются сразу, до сброса input
    catch (e) { ub.fail(upMsg(e), null); pick.disabled = !can; file.value = ''; return; }
    finally { file.value = ''; }
    pick.disabled = !can; ub.hide();
    const url = URL.createObjectURL(r.blob);
    const pv = el('span', 'bigAv avx ' + rkCls(p)); const im = document.createElement('img'); im.alt = ''; im.src = url; pv.append(im);
    const save = async () => {
      ok.disabled = true; no.disabled = true;
      try { const j = await sendImage('/api/comms/avatar', r.blob, ub);
        avatarChanged(p.address, j.avatar); toast(T('chat.avSaved')); prev.hidden = true; URL.revokeObjectURL(url); rm.hidden = false; pick.textContent = T('chat.avChange'); row.hidden = false; setTimeout(() => ub.hide(), 1500); }
      catch (e) { ub.fail(upMsg(e), () => save()); ok.disabled = false; no.disabled = false; }
    };
    const ok = btn('btn sm', T('chat.avSave'), null, save);
    const no = btn('btn sm ghost', T('chat.avCancel'), null, () => { prev.hidden = true; row.hidden = false; ub.hide(); URL.revokeObjectURL(url); });
    const r2 = el('div', 'row'); r2.append(ok, no);
    prev.append(el('div', 'dim', T('chat.avPreview')), pv, r2); prev.hidden = false; row.hidden = true;
  };
  w.append(row, prev, ub, hint, file);
  return w;
}
async function openCard(address) {
  const box = $('cardBody'); box.textContent = ''; box.append(el('div', 'dim', '…')); $('card').hidden = false;
  let j; try { j = await api('/profile?address=' + encodeURIComponent(address)); } catch (e) { box.textContent = e.message; return; }
  const p = j.profile; box.textContent = '';
  const big = avatar(p, 'bigAv'); box.append(big, nameEl(p, 'h3'));
  if (p.address === ME.address || (ME.staff && p.avatar)) box.append(avatarControls(p, big));
  const rk = el('div'); rk.style.margin = '6px 0'; rk.append(p.staff ? el('span', 'rk crew', T("m1094")) : el('span', 'rk ' + p.rank.id, p.rank.glyph + ' ' + L(p.rank.name))); if (p.staff) rk.append(' ', el('span', 'rk ' + p.rank.id, p.rank.glyph + ' ' + L(p.rank.name))); box.append(rk);
  const ad = el('div', 'addr', p.address); box.append(ad);
  const r = el('div', 'row');
  r.append(btn('btn sm ghost', T("m1138"), null, () => { navigator.clipboard?.writeText(p.address).then(() => toast(T("m1139"))); }));
  if (p.address !== ME.address && p.custom) r.append(btn('btn sm ghost', '@ ' + T('chat.mention'), null, () => { $('card').hidden = true; const c = chInfo(CH); if (c && c.kind === 'chat' && canWrite(c)) { inp.value = (inp.value ? inp.value.replace(/\s*$/, ' ') : '') + '@' + p.name + ' '; inp.oninput(); inp.focus(); } }));
  const ex = el('a', 'btn sm ghost', T("m1140")); ex.href = EXPL + '/account/' + p.address; ex.target = '_blank'; ex.rel = 'noopener'; r.append(ex); box.append(r);
  const kv = el('div', 'kv');
  const add = (k, v) => kv.append(el('span', 'dim', k), el('b', null, v));
  add(T("m1141"), String(p.ls)); add(T("m0198"), p.hasRaven ? (p.licenseNo ? T("m1552", { p0: (p.licenseNo) }) : T("m1143")) : p.staff ? T("m1144") : T("m1145"));
  for (const e of p.lsBy || []) add({ hunt_session: T("m1146"), unload: T("m1147"), top10_week: T("m1148"), idea_accepted: T("m1149"), bug_confirmed: T("m1150") }[e.kind] || e.kind, `${e.n} · +${e.pts}`);
  box.append(kv);
  const sh = el('div', 'ships'); box.append(el('div', 'dim', T("m1151")), sh); sh.append(el('span', 'dim', '…'));
  fetch('/api/ship-nfts?address=' + encodeURIComponent(p.address)).then(r => r.json()).then(s => { sh.textContent = ''; const ids = (s.ships || []).map(x => x.id).filter(Boolean); if (!ids.length) sh.append(el('span', 'dim', s.error === 'offline' ? T("m1152") : T("m1065"))); ids.slice(0, 24).forEach(id => sh.append(el('span', null, '#' + String(id).padStart(4, '0')))); if (ids.length > 24) sh.append(el('span', 'dim', '+' + (ids.length - 24))); }).catch(() => { sh.textContent = '—'; });
  if (p.address === ME.address) {
    box.append(el('div', 'dim', T("m1153")));
  } else if (ME.staff && !p.staff && extrasOn(INFO)) {
    const f = el('div', 'row'); f.style.marginTop = '10px';
    if (p.mutedUntil) box.append(el('div', 'dim', T("m1553", { p0: (tm(p.mutedUntil)) })));
    for (const [m, l] of [[60, T("m1155")], [1440, T("m0799")], [10080, T("m0800")], [0, T("m1156")]]) f.append(btn('btn sm ' + (m ? 'warn' : 'ghost'), l, null, async () => { try { await api('/mod/mute', { method: 'POST', body: { address: p.address, minutes: m } }); toast(m ? T("m1157") : T("m1158")); openCard(p.address); } catch (e) { toast(e.message, true); } }));
    box.append(f);
  }
}
$('card').onclick = e => { if (e.target.id === 'card' || e.target.hasAttribute('data-close')) $('card').hidden = true; };
addEventListener('keydown', e => { if (e.key === 'Escape') { for (const id of ['card', 'lightbox', 'reports', 'faq', 'emojiPick']) $(id).hidden = true; } });

// ---- WebSocket ----
function bumpUnread(ch, mine) { if (mine || ch === CH || chHidden(ch)) return; unread[ch] = (unread[ch] || 0) + 1; rail(); }
function connect() {
  if (!TOKEN) return;
  const id = IDENT;
  // t1298u: без токена в URL — WS того же origin несёт HttpOnly-cookie sh_sess (выставлена game-token для этой же сессии)
  const w = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/comms'); ws = w;
  let opened = false;
  w.addEventListener('reconnecting', () => $('link').classList.add('off'));   // t2807v1: sh-boot's failover is switching node; the page keeps this socket object
  w.onopen = ev => { opened = true; wsTry = 0; $('link').classList.remove('off'); if (ev && ev.reconnect) backfill(); };
  w.onclose = ev => { $('link').classList.add('off'); if (ws !== w || !TOKEN || IDENT !== id) return; ws = null;
    if (ev && ev.code === 4401) return attach();   // сервер: сессия игры сменилась / завершена
    if (!opened || tokenExp(TOKEN) < Date.now()) return attach();   // 401 на апгрейде или истёк токен — заново из сессии игры
    setTimeout(() => { if (!ws && TOKEN && IDENT === id) connect(); }, globalThis.SHBoot ? globalThis.SHBoot.backoff(wsTry++) : 5000); };   // t2807v1: only a final close of the socket gets here (node drops / stalls are handled by sh-boot Link)
  w.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
    if (m.t === 'session-ended') { if (ws === w) { ws = null; try { w.close(); } catch (_) {} attach(); } return; }
    if (m.t === 'hello' && ME && m.address !== ME.address) { if (ws === w) { ws = null; try { w.close(); } catch (_) {} attach(); } return; }   // никогда не оставаться под чужой личностью
    if (m.t === 'online' || m.t === 'hello') setOnlineCount(m.online ?? m.n);
    if (m.t === 'presence') renderPresence(m);
    if (m.t === 'msg') { const mine = m.m.from.address === ME.address; if (!chHidden(m.m.ch)) { if (m.m.ch === CH) addMsg(m.m); else bumpUnread(m.m.ch, mine); if (document.hidden && !mine) bump(); } }
    if (m.t === 'del') { document.querySelector(`#msgs [data-id="${m.id}"]`)?.remove(); if (m.ch === CH) loadPins(); }
    if (m.t === 'tdel' && curTicket === m.ticketId) openTicket(curTicket);
    if (m.t === 'tedit' && m.m && curTicket === m.ticketId) openTicket(curTicket);
    if (m.t === 'react' && m.ch === CH) { const d = document.querySelector(`#msgs [data-id="${m.id}"]`); if (d && d._m) { const old = new Map((d._m.reactions || []).map(x => [x.e, x.mine])); d._m.reactions = m.reactions.map(x => ({ ...x, mine: m.who === ME.address && x.e === m.emoji ? m.on : !!old.get(x.e) })); d.querySelector('.reacts').replaceWith(reactRow(d._m, d)); } }
    if (m.t === 'pin' && m.ch === CH) { const d = document.querySelector(`#msgs [data-id="${m.id}"]`); if (d && d._m) { d._m.pinned = m.on; d.replaceWith(msgNode(d._m)); } loadPins(); }
    if (m.t === 'slow') { const c = chInfo(m.ch); if (c) { c.slow = m.sec; if (m.ch === CH) applyPerms(); } }
    if (m.t === 'edit' && m.m) { if (m.m.ch === CH) applyEditLive(m.m); }
    if (m.t === 'mention' && !chHidden(m.ch)) { const c = chInfo(m.ch); toast('@ ' + T('chat.mentioned', { p0: m.from, p1: c ? L(c.name) : m.ch })); if (document.hidden) bump(); }
    if (m.t === 'report' && ME.staff) { REPORTS = m.n; const rb = $('repBtn'); if (rb) { rb.textContent = ''; rb.append(icEl('report', 18), document.createTextNode(' ' + REPORTS)); rb.classList.toggle('warn', !!REPORTS); } }
    if (m.t === 'idea' || m.t === 'ideaDel') { if (CH === 'ideas') loadIdeas(); else if (m.t === 'idea' && m.idea && m.idea.from.address !== ME.address && m.idea.status === 'new' && m.idea.votes === 0) bumpUnread('ideas', false); }
    if (m.t === 'vote' && CH === 'ideas') { const n = document.querySelector(`#ideas [data-id="${m.id}"] .n`); if (n) n.textContent = m.votes; }
    if (m.t === 'ticket') { if (CH === 'tickets') { curTicket === m.id ? openTicket(m.id) : (!curTicket && $('tNew').hidden && loadTickets()); } else bumpUnread('tickets', false); if (m.reply && m.staff && !ME.staff) toast(T("m1555", { p0: (ticketNo(m)) })); }
    if (m.t === 'mute' && m.address === ME.address) refreshMe();
    if (m.t === 'avatar' && m.address) avatarChanged(m.address, m.avatar || null);
  };
}
// t2807v1: after a reconnect (node switch, stall, dropped link) pull what was missed. The nodes have no resume id on /ws/comms (history has 'before' only),
// so: GET history of the open channel; addMsg() drops rows already on screen (data-id), deleted rows are skipped.
async function backfill() {
  const ch = CH; if (chInfo(ch)?.kind !== 'chat' || tokenExp(TOKEN) < Date.now()) return;   // an expired token: the 4401 path (attach) reloads everything
  let j; try { j = await api('/history?ch=' + encodeURIComponent(ch) + '&limit=100'); } catch (_) { return; }
  if (ch !== CH) return;
  for (const m of j.msgs) if (!m.deleted) addMsg(m);
}
let baseTitle = document.title, hid = 0;
function bump() { hid++; document.title = `(${hid}) ` + baseTitle; }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { hid = 0; rail(); const last = [...document.querySelectorAll('#msgs .msg[data-id]')].pop(); if (last && chInfo(CH)?.kind === 'chat') seen(CH, +last.dataset.id); } });
setInterval(() => { try { ws && ws.readyState === 1 && ws.send('{"t":"ping"}'); } catch (_) {} }, 25000);

// ---- игра ↔ окно (postMessage, тот же origin) ----
addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
  if (e.data.token && typeof e.data.token === 'string') {
    const b = tokBody(e.data.token);
    if (typeof e.data.nick === 'string' && e.data.nick.trim() && b && b.a) setNick(e.data.nick.trim(), b.a);
    if (tokWait) { tokWait(e.data.token); }
    else if (e.data.token !== TOKEN || $('app').hidden) { const was = IDENT; if (acceptToken(e.data.token)) { if (IDENT !== was || $('app').hidden) start(); else syncNickFromGame(); } }
    else if (WANT_NICK) syncNickFromGame();
  }
  if (e.data.open && INFO) open(e.data.open);
});


// ---- t1264u: who's online (variant A panel + counter shortcut) ----
function setOnlineCount(n) {
  const b = $('online'); if (!b) return;
  b.textContent = ''; b.append(document.createTextNode(T('m1554', { p0: n ?? 0 })));
}
function stMark(status) {
  if (status === 'hunt') { const s = el('span', 'st hunt'); s.append(document.createTextNode('◎ ' + T('presence.hunt'))); return s; }
  if (status === 'spectator') { const s = el('span', 'st spec'); s.append(document.createTextNode('◉ ' + T('presence.spec'))); return s; }
  if (status === 'lobby') { const s = el('span', 'st lobby'); s.append(document.createTextNode('◷ ' + T('presence.lobby'))); return s; }
  const s = el('span', 'st chat'); const d = el('span', 'stDot'); s.append(d, document.createTextNode(' ' + T('presence.chat'))); return s;
}
function presenceGroups(players) {
  const g = { hunt: [], lobby: [], chat: [], spectator: [] };
  for (const p of players || []) (g[p.status] || g.chat).push(p);
  return [
    { id: 'hunt', title: T('presence.gHunt'), rows: g.hunt },
    { id: 'lobby', title: T('presence.gLobby'), rows: g.lobby },
    { id: 'chat', title: T('presence.gChat'), rows: g.chat },
    { id: 'spec', title: T('presence.gSpec'), rows: g.spectator },
  ].filter(x => x.rows.length);
}
function renderPresence(m) {
  PRES = m;
  setOnlineCount(m.n);
  const body = $('presBody'), cnt = $('presCount');
  if (!body) return;
  body.textContent = '';
  if (cnt) cnt.textContent = String(m.n ?? 0);
  const groups = presenceGroups(m.players);
  if (!groups.length) { body.append(el('div', 'empty', T('presence.empty'))); return; }
  for (const g of groups) {
    const wrap = el('div', 'presGrp');
    const tit = el('div', 'tit', g.title); tit.append(el('span', 'n', String(g.rows.length))); wrap.append(tit);
    for (const p of g.rows) {
      const row = el('button', 'presRow'); row.type = 'button';
      row.append(avatar(p), el('div', 'info'));
      const info = row.lastChild;
      info.append(nameEl(p));
      if (p.staff) info.append(el('span', 'rk crew', T('m1094')));
      info.append(stMark(p.status));
      if (p.status === 'hunt' && p.left) row.append(el('span', 'time', p.left));
      row.onclick = () => {
        openCard(p.address);
        // @mention insert into composer if visible
        const inp = $('inp'); if (inp && !inp.disabled && p.custom !== false && p.name) {
          const at = '@' + p.name + ' ';
          if (!inp.value.includes(at)) { inp.value = (inp.value ? inp.value.replace(/\s*$/, ' ') : '') + at; inp.focus(); inp.dispatchEvent(new Event('input')); }
        }
      };
      wrap.append(row);
    }
    body.append(wrap);
  }
}
function presWantOpen() { try { return localStorage.getItem(PRES_KEY) !== '0'; } catch { return true; } }
function setPresOpen(on) {
  const pan = $('presPanel'), scr = $('presScrim'), btn = $('online'), tog = $('presToggle');
  if (pan) { pan.hidden = !on; if (on) pan.removeAttribute('hidden'); }
  if (scr) { const hideScr = !on || matchMedia('(min-width:901px)').matches; scr.hidden = hideScr; if (!hideScr) scr.removeAttribute('hidden'); else scr.setAttribute('hidden',''); }
  if ($('app')) $('app').classList.toggle('presOpen', !!on);
  if (btn) btn.classList.toggle('on', !!on);
  if (tog) tog.textContent = on ? T('presence.hide') : T('presence.show');
  try { localStorage.setItem(PRES_KEY, on ? '1' : '0'); } catch {}
}
function togglePres(force) {
  const pan = $('presPanel'); if (!pan) return;
  const next = force != null ? !!force : pan.hidden;
  setPresOpen(next);
  if (next && !PRES) api('/presence').then(renderPresence).catch(() => {});
}
function wirePresence() {
  const onlineBtn = $('online'); if (onlineBtn) onlineBtn.onclick = () => togglePres();
  const close = $('presClose'); if (close) close.onclick = () => setPresOpen(false);
  const scr = $('presScrim'); if (scr) scr.onclick = () => setPresOpen(false);
  // paneHead toggle
  let tog = $('presToggle');
  if (!tog) {
    const tools = $('chTools');
    if (tools) {
      tog = btn('btn sm ghost', '', null, () => togglePres());
      tog.id = 'presToggle';
      tools.prepend(tog);
    }
  }
  // desktop default open; mobile closed unless stored open
  const desktop = matchMedia('(min-width:901px)').matches;
  setPresOpen(desktop ? presWantOpen() : false);
  if (!PRES) api('/presence').then(renderPresence).catch(() => {});
}


function meChip() { const c = $('meChip'); c.textContent = ''; c.append(avatar(ME), nameEl(ME)); c.hidden = false; c.onclick = () => openCard(ME.address); }
async function refreshMe() { const j = await api('/me'); ME = j.me; I.applyVerifiedCommsPreference(ME); meChip(); if (INFO && chInfo(CH)) applyPerms(); }
// t972u/t1298u: имя — только из профиля игры этого кошелька (ник от окна игры для того же адреса, иначе профиль с сервера по сессии)
async function syncNickFromGame() {
  if (!TOKEN || !ME) return;
  let name = WANT_NICK && NICK_FOR === ME.address ? WANT_NICK : null;
  if (!name) {
    const b = tokBody(TOKEN);
    try { const r = await fetch('/api/player-profile?address=' + encodeURIComponent(ME.address) + '&sid=' + encodeURIComponent(b && b.sid || ''), { cache: 'no-store' }); const j = r.ok ? await r.json() : null; name = j && j.profile && typeof j.profile.name === 'string' && j.profile.name.trim() ? j.profile.name.trim() : null; } catch (_) {}
  }
  if (!name || name === ME.name) return;
  try {
    const j = await api('/me/sync-name', { method: 'POST', body: { name } });
    if (j && j.profile) { ME = { ...ME, ...j.profile }; meChip(); }
  } catch (_) {}
}
async function loadUnread() { try { const j = await api('/unread'); Object.assign(unread, j.unread); unread[CH] = 0; if (typeof j.reports === 'number') REPORTS = j.reports; rail(); const rb = $('repBtn'); if (rb) { rb.textContent = ''; rb.append(icEl('report', 18), document.createTextNode(' ' + REPORTS)); rb.classList.toggle('warn', !!REPORTS); } } catch (_) {} }
// start(): токен принят (acceptToken). Другой кошелёк, чем уже показан, — перезагрузка окна (чистое состояние, снова из сессии игры).
async function start() {
  const b = tokBody(TOKEN); if (!b) return attach();
  if (LAST_ADDR && LAST_ADDR !== b.a) { location.reload(); return false; }   // другой кошелёк, чем уже показывали в этом окне — чистое состояние
  const id = IDENT;
  { const w = ws; ws = null; try { w && w.close(); } catch (_) {} }
  try { if (!INFO) INFO = await (await fetch('/api/comms/info', { cache: 'no-store' })).json(); await refreshMe(); } catch (e) { if (e.message === '401') endChat('ended'); else gate('none', '⚠ ' + e.message); return false; }
  if (IDENT !== id) return false;
  ME_ADDR = ME.address; LAST_ADDR = ME.address;
  syncNickFromGame();
  const first = $('app').hidden;
  $('login').hidden = true; $('app').hidden = false;
  if (first) { open(CH); loadUnread(); wirePresence(); }
  connect();
  try { window.opener && window.opener.postMessage({ comms: 'ready' }, location.origin); } catch (_) {}
  return true;
}
async function boot() { return attach(); }
// следим за игрой: смена кошелька / sid / «Завершить сессию» в окне игры (тот же localStorage) → чат за ней
addEventListener('storage', ev => { if (ev.key === AK || ev.key === null) followGame(); });
let gameWasSource = false, failedKey = '';
function followGame() {
  const k = gameKey();
  if (k) { gameWasSource = true; if ((k !== IDENT || !TOKEN) && k !== failedKey) attach(); return; }
  failedKey = '';
  if (IDENT && gameWasSource) { gameWasSource = false; endChat('ended'); }
}
setInterval(followGame, 3000);
// живость сессии (на случай, если её погасили с другого устройства, а окно игры закрыто)
setInterval(async () => {
  if (!TOKEN || document.hidden) return; const b = tokBody(TOKEN); if (!b) return;
  try { const r = await fetch('/api/xaman-auth/session?address=' + encodeURIComponent(b.a) + '&sid=' + encodeURIComponent(b.sid), { cache: 'no-store' }); const j = r.ok ? await r.json() : null; if (j && j.ok === false && IDENT === b.a + '|' + b.sid) attach(); } catch (_) {}
}, 15000);
boot();



// t1263u: ticket inline edit + crew edit-history viewer
async function showEditHistory(id, ticket) {
  try {
    const j = await api('/mod/edits?id=' + encodeURIComponent(id) + (ticket ? '&ticket=1' : ''));
    const box = el('div', 'cardPad');
    box.append(el('div', 'cardTitle', T('chat.editHistory')));
    if (!j.edits || !j.edits.length) box.append(el('div', 'dim', T('chat.editHistoryEmpty')));
    else for (const e of j.edits) {
      const row = el('div', 'histRow');
      row.append(el('div', 'dim', tm(e.at) + ' · ' + (e.from && e.from.name || '')));
      row.append(el('div', 'mono', T('chat.editPrev') + ': ' + (e.before || '').slice(0, 400)));
      row.append(el('div', 'mono', '→ ' + (e.after || '').slice(0, 400)));
      box.append(row);
    }
    const c = $('card'); c.textContent = ''; c.append(box); c.hidden = false;
  } catch (e) { toast(e.message, true); }
}
function startTicketEdit(m, d, tNames) {
  if (!canEditTicketMsg(m)) return toast(T('chat.editDenied'), true);
  if (editBox) cancelEdit();
  const box = el('div', 'msg editMode' + (m.staff ? ' staff' : '')); box.dataset.tid = m.id;
  const meta = el('div', 'meta'); meta.append(whoBtn(m.from), el('span', 'dim', T('chat.edit')));
  const ta = el('textarea', 'editArea'); ta.maxLength = editMaxLen(); ta.value = m.body || ''; ta.rows = Math.min(12, Math.max(3, (m.body || '').split('\\n').length + 1));
  const cnt = el('span', 'mono dim editCnt', (m.body || '').length + '/' + ta.maxLength);
  ta.oninput = () => { cnt.textContent = ta.value.length + '/' + ta.maxLength; };
  const row = el('div', 'editActs');
  const cancel = () => { editBox = null; d.replaceWith(ticketMsgNode(m, tNames)); };
  const save = async () => {
    const text = ta.value;
    try {
      const j = await api('/ticket/edit?id=' + encodeURIComponent(m.id), { method: 'POST', body: { body: text } });
      editBox = null; openTicket(curTicket);
    } catch (e) { toast(e.message, true); }
  };
  row.append(btn('btn sm', T('chat.editSave'), null, save), btn('btn sm ghost', T('chat.editCancel'), null, cancel), cnt);
  box.append(meta, ta, row); d.replaceWith(box); editBox = { d: box, m, ticket: true }; ta.focus();
}
function ticketMsgNode(m, tNames) {
  const d = el('div', 'msg' + (m.staff ? ' staff' : '') + (m.from.address === ME.address ? ' mine' : '') + (m.deleted ? ' deleted' : ''));
  d.dataset.tid = m.id; d._tm = m;
  const meta = el('div', 'meta'); meta.append(whoBtn(m.from));
  if (m.editedAt) { const et = el('span', 'editTag'); et.title = T('chat.editedTitle', { p0: tm(m.editedAt) }); et.append(document.createTextNode(T('chat.edited'))); meta.append(et); }
  meta.append(el('time', null, tm(m.at)));
  const acts = el('span', 'acts');
  if (canEditTicketMsg(m)) acts.append(icBtn('ac', 'edit', T('chat.edit'), () => startTicketEdit(m, d, tNames)));
  if (ME.staff && m.editCount) acts.append(icBtn('ac', 'history', T('chat.editHistory'), () => showEditHistory(m.id, true)));
  if (ME.staff && !m.deleted) acts.append(icBtn('ac mod', 'delete', T("m1109"), async () => { if (!confirm(T("m1110"))) return; try { await api('/mod/delete?id=' + encodeURIComponent(m.id), { method: 'POST', body: { ticket: true } }); openTicket(curTicket); } catch (e) { toast(e.message, true); } }));
  meta.append(acts); d.append(meta);
  if (m.deleted) { const b = el('div', 'body'); b.append(el('i', 'dim', T('chat.replyDeleted'))); d.append(b); }
  else if (m.body) { const b = el('div', 'body'); b.append(richText(m.body, tNames || [])); d.append(b); }
  if (m.atts && m.atts.length) d.append(attGrid(m.atts));
  return d;
}

// t1260u+t1261u: inline edit (author only; staff: no 24h, long max)
let editBox = null;
function cancelEdit() { if (!editBox) return; const { d, m, ticket } = editBox; editBox = null; if (ticket) { openTicket(curTicket); return; } d.replaceWith(msgNode(m)); }
function startEdit(m, d) {
  if (!canEditMsg(m)) return toast(T('chat.editDenied'), true);
  cancelEdit();
  const box = el('div', 'msg editMode' + (m.from.staff ? ' staff' : '') + (m.pinned ? ' pinned' : '')); box.dataset.id = m.id;
  const meta = el('div', 'meta'); meta.append(whoBtn(m.from), el('span', 'dim', T('chat.edit')));
  const ta = el('textarea', 'editArea'); ta.maxLength = editMaxLen(); ta.value = m.body || ''; ta.rows = Math.min(16, Math.max(3, (m.body || '').split('\n').length + 1));
  const cnt = el('span', 'mono dim editCnt', (m.body || '').length + '/' + ta.maxLength);
  ta.oninput = () => { cnt.textContent = ta.value.length + '/' + ta.maxLength; ta.style.height = 'auto'; ta.style.height = Math.min(360, ta.scrollHeight) + 'px'; };
  const row = el('div', 'editActs');
  const save = () => saveEdit(m, d, ta.value);
  row.append(btn('btn sm', T('chat.editSave'), null, save), btn('btn sm ghost', T('chat.editCancel'), null, cancelEdit), cnt);
  ta.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
    if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); save(); }
  });
  box.append(meta, ta, row);
  d.replaceWith(box); editBox = { d: box, m }; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); ta.oninput();
}
async function saveEdit(m, _d, text) {
  try {
    const j = await api('/edit', { method: 'POST', body: { id: m.id, body: text } });
    const node = msgNode(j.m); if (editBox) { editBox.d.replaceWith(node); editBox = null; }
    // refresh quotes pointing at this id
    document.querySelectorAll('#msgs .quote').forEach(q => { /* rebuilt via history if needed */ });
    refreshQuotes(j.m);
  } catch (e) { toast(e.message, true); }
}
function refreshQuotes(m) {
  document.querySelectorAll('#msgs [data-id]').forEach(n => {
    const om = n._m; if (!om || !om.reply || om.reply.id !== m.id) return;
    om.reply = { ...om.reply, snippet: (m.body || '').slice(0, 90), deleted: !!m.deleted, name: m.from.name };
    const q = n.querySelector('.quote'); if (!q || m.deleted) return;
    q.textContent = ''; q.append(icEl('reply', 12), document.createTextNode(' '), userEl('span', 'nm', om.reply.name), ' ', userEl('span', 'dim', (om.reply.snippet || '') + (om.reply.atts ? ' 🖼' : '')));
  });
}
function applyEditLive(m) {
  if (editBox && editBox.m.id === m.id) return; // don't clobber local editor
  const d = document.querySelector('#msgs [data-id="' + m.id + '"]');
  if (d && d._m) { const n = msgNode(m); d.replaceWith(n); }
  refreshQuotes(m);
  // pins bar
  const pinItem = document.querySelector('#pinBar .pinItem'); // reload pins cheaply if open channel
  if (CH === m.ch) loadPins();
}

// t1255u: replace static emoji in HTML composer / ticket / FAQ banner with SVG
function mountStaticIcons() {
  mountIcon($('attBtn'), 'attach', 20);
  mountIcon($('sendBtn'), 'send', 20);
  mountIcon($('tNewAttBtn'), 'attach', 14);
  mountIcon($('tRepAttBtn'), 'attach', 20);
  const tReplySend = $('tReply') && $('tReply').querySelector('button[type=submit]');
  if (tReplySend) mountIcon(tReplySend, 'send', 16);
  const faqB = $('faqBannerBtn'); if (faqB) { const lab = faqB.querySelector('[data-i18n]'); faqB.textContent = ''; faqB.append(icEl('faq', 18), lab || document.createTextNode(' FAQ')); }
}
mountStaticIcons();

