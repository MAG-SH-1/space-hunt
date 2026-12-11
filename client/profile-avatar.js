// t1500u: in-game profile avatar picker. Same API, limits, processing and storage as chat.
const AV_MAX = 5 * 1024 * 1024;
const AV_MIN = 32;
const AV_SIDE = 1024;
const PREP_MAX_SIDE = 2048;
const PREP_MAX_BYTES = 1.5 * 1024 * 1024;

const $ = id => document.getElementById(id);
const tr = (id, args) => {
  try {
    const s = globalThis.SpaceHuntI18n && globalThis.SpaceHuntI18n.t(id, args);
    return (s != null && s !== '') ? s : id;
  } catch (_) { return id; }
};

function getAuth() {
  try {
    const a = JSON.parse(localStorage.getItem('hunt.auth') || 'null');
    if (a && typeof a.address === 'string' && a.address && typeof a.sid === 'string' && a.sid) return a;
  } catch (_) {}
  return null;
}

function initials(name) {
  const s = String(name || '').trim();
  if (!s) return '?';
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return s.slice(0, 2).toUpperCase();
}

function avUrl(raw) {
  if (typeof raw !== 'string' || !/^\/api\/comms\/av\/[0-9a-f]/.test(raw)) return '';
  return raw.endsWith('.webp') ? raw : raw + '-256.webp';
}

function sniff(buf) {
  const u = new Uint8Array(buf);
  if (u.length >= 8 && u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return 'image/png';
  if (u.length >= 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return 'image/jpeg';
  if (u.length >= 12 && u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46
      && u[8] === 0x57 && u[9] === 0x45 && u[10] === 0x42 && u[11] === 0x50) return 'image/webp';
  return '';
}

async function loadImg(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('decode')); img.src = url; });
    return img;
  } finally { URL.revokeObjectURL(url); }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

async function prepImage(file, onMsg) {
  if (!file || !file.size) { const e = new Error('empty'); e.code = 'empty'; throw e; }
  if (onMsg) onMsg(tr('chat.up.read'));
  let buf;
  try { buf = await file.arrayBuffer(); }
  catch { const e = new Error('read'); e.code = 'read'; throw e; }
  if (!buf || !buf.byteLength) { const e = new Error('empty'); e.code = 'empty'; throw e; }
  const typ = sniff(buf);
  if (!typ) { const e = new Error('type'); e.code = 'type'; throw e; }
  const blob = new Blob([buf], { type: typ });
  let img;
  try { img = await loadImg(blob); }
  catch { const e = new Error('decode'); e.code = 'decode'; throw e; }
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (Math.min(w, h) < AV_MIN) { const e = new Error('small'); e.code = 'small'; throw e; }
  const needRe = blob.size > PREP_MAX_BYTES || Math.max(w, h) > PREP_MAX_SIDE || blob.size > AV_MAX;
  if (!needRe) return blob;
  if (onMsg) onMsg(tr('chat.up.compress'));
  const side = Math.min(w, h);
  const sx = Math.floor((w - side) / 2), sy = Math.floor((h - side) / 2);
  const out = Math.min(side, AV_SIDE);
  const c = document.createElement('canvas');
  c.width = out; c.height = out;
  const ctx = c.getContext('2d');
  if (!ctx) { const e = new Error('decode'); e.code = 'decode'; throw e; }
  ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
  let q = 0.82;
  let outBlob = await canvasToBlob(c, 'image/webp', q);
  if (!outBlob) outBlob = await canvasToBlob(c, 'image/jpeg', q);
  while (outBlob && outBlob.size > AV_MAX && q > 0.45) {
    q -= 0.08;
    outBlob = await canvasToBlob(c, outBlob.type || 'image/jpeg', q);
  }
  if (!outBlob || outBlob.size > AV_MAX) { const e = new Error('big'); e.code = 'big'; throw e; }
  return outBlob;
}

function upErr(e) {
  if (!e) return tr('chat.up.eNet');
  if (e.code === 'empty') return tr('chat.up.eEmpty');
  if (e.code === 'type') return tr('chat.avType');
  if (e.code === 'decode') return tr('chat.up.eDecode');
  if (e.code === 'small') return tr('chat.up.eSmall', { p0: AV_MIN });
  if (e.code === 'big') return tr('chat.up.eBig');
  if (e.code === 'read') return tr('chat.up.eRead');
  const s = e.status;
  const msg = (e.body && (e.body.error || e.body.message || e.body.limit)) || '';
  if (s === 401) return tr('chat.up.eAuth');
  if (s === 403) return tr('chat.up.e403', { p0: msg || '' });
  if (s === 413) return tr('chat.up.e413');
  if (s === 415) return tr('chat.up.e415');
  if (s === 429) return tr('chat.up.e429', { p0: msg || '' });
  if (s === 503) return tr('chat.up.eBusy');
  if (s >= 500) return tr('chat.up.eServer', { p0: String(s) });
  if (e.message === 'timeout' || e.code === 'timeout') return tr('chat.up.eTimeout');
  if (!s) return tr('chat.up.eNet');
  return tr('chat.up.eServer', { p0: String(s) });
}

function xhrUpload(blob, onProg) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/comms/avatar');
    x.withCredentials = true;
    x.setRequestHeader('content-type', 'application/octet-stream');
    x.timeout = 120000;
    x.upload.onprogress = ev => {
      if (onProg && ev.lengthComputable) onProg(Math.round(ev.loaded / ev.total * 100));
    };
    x.onload = () => {
      let j = null; try { j = JSON.parse(x.responseText); } catch (_) {}
      if (x.status >= 200 && x.status < 300 && j && j.ok) resolve(j);
      else {
        const err = new Error((j && (j.error || j.message)) || 'http');
        err.status = x.status; err.body = j; reject(err);
      }
    };
    x.onerror = () => { const err = new Error('net'); err.status = 0; reject(err); };
    x.ontimeout = () => { const err = new Error('timeout'); err.code = 'timeout'; err.status = 0; reject(err); };
    x.send(blob);
  });
}

async function ensureToken(auth) {
  if (!auth) return false;
  try {
    const r = await fetch('/api/comms/game-token', {
      method: 'POST', cache: 'no-store', credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: auth.address, sid: auth.sid }),
    });
    if (!r.ok) return false;
    const j = await r.json();
    return !!(j && j.ok);
  } catch (_) { return false; }
}

const state = {
  avatar: '',
  pending: null,
  previewUrl: '',
  busy: false,
  canPost: false,
  enabled: true,
  perDay: 5,
  bound: false,
};

function setUp(msg, kind) {
  const n = $('pfAvUp');
  if (!n) return;
  if (!msg) { n.hidden = true; n.textContent = ''; n.className = 'pfAvUp'; return; }
  n.hidden = false;
  n.textContent = msg;
  n.className = 'pfAvUp' + (kind ? ' ' + kind : '');
}

function showPreview(on, src) {
  const box = $('pfAvPrev');
  if (!box) return;
  if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (_) {} state.previewUrl = ''; }
  const img = $('pfAvPrevImg');
  if (!on || !src) {
    box.hidden = true;
    if (img) img.removeAttribute('src');
    state.pending = null;
    return;
  }
  box.hidden = false;
  if (img) img.src = src;
}

function paintCurrent() {
  const box = $('pfAvPreview');
  if (!box) return;
  const url = avUrl(state.avatar);
  box.textContent = '';
  if (url) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = url;
    box.appendChild(img);
  } else {
    const auth = getAuth();
    const nameEl = $('pfName');
    const name = (nameEl && nameEl.value) || (auth && auth.address) || '?';
    box.textContent = initials(name);
  }
}

function syncButtons() {
  const setBtn = $('pfAvSet');
  const rm = $('pfAvRemove');
  const save = $('pfAvSave');
  const cancel = $('pfAvCancel');
  const file = $('pfAvFile');
  const hint = $('pfAvHint');
  const can = !!(state.canPost && state.enabled && !state.busy);
  if (setBtn) {
    setBtn.textContent = state.avatar ? tr('chat.avChange') : tr('chat.avSet');
    setBtn.disabled = !can;
    setBtn.hidden = !!state.pending;
  }
  if (rm) {
    rm.textContent = tr('chat.avRemove');
    rm.hidden = !(state.avatar && !state.pending);
    rm.disabled = !can;
  }
  if (save) {
    save.textContent = tr('chat.avSave');
    save.disabled = !can || !state.pending;
  }
  if (cancel) {
    cancel.textContent = tr('chat.avCancel');
    cancel.disabled = state.busy;
  }
  const lab = $('pfAvPrevLab');
  if (lab) lab.textContent = tr('chat.avPreview');
  if (file) file.disabled = !can;
  if (hint) {
    if (!state.enabled) hint.textContent = tr('chat.avOff');
    else if (!state.canPost) hint.textContent = tr('chat.avNeedRaven');
    else hint.textContent = tr('chat.avHint', { p0: state.perDay });
  }
}

function emitAvatar(address, avatar) {
  try { window.dispatchEvent(new CustomEvent('sh-avatar', { detail: { address, avatar: avatar || '' } })); } catch (_) {}
}

async function refresh() {
  const root = $('pfAv');
  if (!root) return;
  const auth = getAuth();
  const settings = $('profileGameSettings');
  if (!auth || (settings && settings.hidden)) {
    root.hidden = true;
    return;
  }
  root.hidden = false;
  bind();
  await ensureToken(auth);
  let me = null, info = null, prof = null;
  try {
    const r = await fetch('/api/comms/me', { cache: 'no-store', credentials: 'same-origin' });
    me = r.ok ? await r.json() : null;
  } catch (_) { me = null; }
  try {
    const r = await fetch('/api/comms/info', { cache: 'no-store', credentials: 'same-origin' });
    info = r.ok ? await r.json() : null;
  } catch (_) { info = null; }
  try {
    const r = await fetch('/api/comms/profile?address=' + encodeURIComponent(auth.address), { cache: 'no-store', credentials: 'same-origin' });
    const j = r.ok ? await r.json() : null;
    prof = j && j.profile;
  } catch (_) { prof = null; }
  const m = me && me.me;   // t2800: GET /api/comms/me answers {ok, me:{canPost, staff, ...}} (node comms-api.mjs /me, DO comms-server.mjs) — read the wrapped record
  state.canPost = !!(m && (m.canPost || m.staff));
  const avInfo = info && info.avatar && typeof info.avatar === 'object' ? info.avatar : null;
  state.enabled = !avInfo || avInfo.enabled !== false;
  const per = avInfo && Number(avInfo.perDay);
  state.perDay = Number.isFinite(per) && per > 0 ? per : 5;
  state.avatar = (prof && typeof prof.avatar === 'string') ? prof.avatar : '';
  if (!state.pending) showPreview(false);
  paintCurrent();
  syncButtons();
}

async function onFile(file) {
  if (!file || state.busy) return;
  setUp('');
  try {
    const blob = await prepImage(file, msg => setUp(msg));
    const url = URL.createObjectURL(blob);
    state.pending = blob;
    state.previewUrl = url;
    showPreview(true, url);
    setUp('');
  } catch (e) {
    state.pending = null;
    showPreview(false);
    setUp(upErr(e), 'err');
  }
  syncButtons();
}

async function savePending() {
  if (!state.pending || state.busy) return;
  const auth = getAuth();
  if (!auth) { setUp(tr('chat.up.eAuth'), 'err'); return; }
  state.busy = true;
  syncButtons();
  setUp(tr('chat.up.upload', { p0: 0 }));
  try {
    if (!(await ensureToken(auth))) throw Object.assign(new Error('auth'), { status: 401 });
    const j = await xhrUpload(state.pending, pct => setUp(tr('chat.up.upload', { p0: pct })));
    setUp(tr('chat.up.server'));
    const next = (j && (j.avatar || (j.profile && j.profile.avatar))) || '';
    state.avatar = next || state.avatar;
    showPreview(false);
    setUp(tr('chat.avSaved'), 'ok');
    paintCurrent();
    emitAvatar(auth.address, state.avatar);
  } catch (e) {
    setUp(upErr(e), 'err');
  } finally {
    state.busy = false;
    syncButtons();
  }
}

async function removeAvatar() {
  if (state.busy || !state.avatar) return;
  const auth = getAuth();
  if (!auth) { setUp(tr('chat.up.eAuth'), 'err'); return; }
  state.busy = true;
  syncButtons();
  setUp(tr('chat.up.server'));
  try {
    if (!(await ensureToken(auth))) throw Object.assign(new Error('auth'), { status: 401 });
    const r = await fetch('/api/comms/avatar/remove', { method: 'POST', cache: 'no-store', credentials: 'same-origin' });
    let j = null; try { j = await r.json(); } catch (_) {}
    if (!r.ok || (j && j.ok === false)) {
      const err = new Error((j && (j.error || j.message)) || 'http');
      err.status = r.status; err.body = j; throw err;
    }
    state.avatar = '';
    showPreview(false);
    setUp(tr('chat.avRemoved'), 'ok');
    paintCurrent();
    emitAvatar(auth.address, '');
  } catch (e) {
    setUp(upErr(e), 'err');
  } finally {
    state.busy = false;
    syncButtons();
  }
}

function bind() {
  if (state.bound) return;
  const root = $('pfAv');
  if (!root) return;
  state.bound = true;
  const file = $('pfAvFile');
  const setBtn = $('pfAvSet');
  const rm = $('pfAvRemove');
  const save = $('pfAvSave');
  const cancel = $('pfAvCancel');
  if (setBtn) setBtn.addEventListener('click', () => { if (!setBtn.disabled && file) file.click(); });
  if (file) file.addEventListener('change', ev => {
    const f = ev.target && ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (f) onFile(f);
  });
  if (save) save.addEventListener('click', () => savePending());
  if (cancel) cancel.addEventListener('click', () => { showPreview(false); setUp(''); syncButtons(); });
  if (rm) rm.addEventListener('click', () => removeAvatar());
  window.addEventListener('sh-avatar', ev => {
    const d = ev && ev.detail;
    const auth = getAuth();
    if (!d || !auth || d.address !== auth.address) return;
    state.avatar = d.avatar || '';
    paintCurrent();
    syncButtons();
  });
  try {
    new MutationObserver(() => { syncButtons(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  } catch (_) {}
}

function start() { bind(); }

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();

globalThis.SpaceHuntProfileAvatar = { refresh };
