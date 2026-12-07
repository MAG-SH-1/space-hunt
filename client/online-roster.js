// t1499u + t1500/t1501/t1502 + t1505u: game online roster — on phones, counts live in #sessionClock (variant C).
// Builds all dynamic DOM with textContent / createElement (no innerHTML from external data).

const AWAY_MS = 3 * 60 * 1000;
const THROTTLE_MS = 15000;
const EXPL = 'https://xahauexplorer.com';
const SHIP_NAMES = {
  1: 'Bonewing', 2: 'Raven Needle', 3: 'Scarab', 4: 'Twinfin', 5: 'Drift Manta',
  6: 'Odin Spike', 7: 'Amber Beetle', 8: 'Ghost Trireme', 9: 'Hook Fang', 10: 'Crystal Lance',
  11: 'Ring Diver', 12: 'Ember Wasp', 13: 'Void Catamaran', 14: 'Stalker Ray', 15: 'Iron Chrysalis',
  16: 'Plasma Arrow', 17: 'Moon Barnacle', 18: 'Forked Spear', 19: 'Softshell', 20: 'Orbit Disc',
};
const SHIP_RARITY = {
  1: ['uncommon', '#22C55E'], 2: ['rare', '#3B82F6'], 3: ['uncommon', '#22C55E'], 4: ['common', '#9CA3AF'],
  5: ['uncommon', '#22C55E'], 6: ['epic', '#A855F7'], 7: ['common', '#9CA3AF'], 8: ['rare', '#3B82F6'],
  9: ['legendary', '#F59E0B'], 10: ['uncommon', '#22C55E'], 11: ['rare', '#3B82F6'], 12: ['common', '#9CA3AF'],
  13: ['rare', '#3B82F6'], 14: ['epic', '#A855F7'], 15: ['legendary', '#F59E0B'], 16: ['common', '#9CA3AF'],
  17: ['common', '#9CA3AF'], 18: ['rare', '#3B82F6'], 19: ['common', '#9CA3AF'], 20: ['epic', '#A855F7'],
};
const RARITY_KEY = { common: 'm1340', uncommon: 'm1341', rare: 'm1342', epic: 'm1343', legendary: 'm1344' };
const RANK_KEY = {
  Legend: 'm1297', 'Легенда': 'm1297',
  Commander: 'm1298', 'Командор': 'm1298',
  Ace: 'm1299', 'Ас': 'm1299',
  Pilot: 'm0683', 'Пилот': 'm0683',
  Cadet: 'm1300', 'Кадет': 'm1300',
  Crew: 'roster.crew', 'Экипаж': 'roster.crew',
};
const LS_KIND = {
  hunt_session: 'roster.hunts',
  unload: 'roster.unloaded',
  top10_week: 'roster.top10',
  idea_accepted: 'roster.ideas',
  bug_confirmed: 'roster.bugs',
};

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null && text !== '') n.textContent = text;
  return n;
};
const shortAddr = a => {
  const s = String(a || '');
  return s.length > 10 ? s.slice(0, 6) + '…' + s.slice(-4) : s || '—';
};
const isAddr = a => typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
const pad4 = n => String(n).padStart(4, '0');
const tr = (id, args) => {
  try {
    const s = globalThis.SpaceHuntI18n && globalThis.SpaceHuntI18n.t(id, args);
    return (s != null && s !== '') ? s : id;
  } catch (_) { return id; }
};
const loc = () => {
  try {
    if (globalThis.SpaceHuntI18n && typeof globalThis.SpaceHuntI18n.locale === 'function') {
      return globalThis.SpaceHuntI18n.locale() === 'ru' ? 'ru' : 'en';
    }
  } catch (_) {}
  return (document.documentElement.lang || 'en').slice(0, 2) === 'ru' ? 'ru' : 'en';
};
const avUrl = raw => {
  if (typeof raw !== 'string' || !/^\/api\/comms\/av\/[0-9a-f]/.test(raw)) return '';
  return raw.endsWith('.webp') ? raw : raw + '-256.webp';
};

const PHONE_MQ = '(max-width: 500px), (max-height: 500px)';
function isPhone() {
  try { return window.matchMedia(PHONE_MQ).matches; } catch (_) { return false; }
}
function isClockOn() {
  const el = $('sessionClock');
  if (!el) return false;
  if (el.style.display === 'none') return false;
  if (el.style.display === 'flex') return true;
  try { return getComputedStyle(el).display !== 'none'; } catch (_) { return false; }
}
function isAuthedRoot() {
  const root = $('onlineRoster');
  return !!(root && !root.hasAttribute('hidden'));
}
function isRosterChrome(t) {
  const root = $('onlineRoster'), card = $('orCard');
  const clock = $('sessionClock'), solo = $('orClockSolo');
  return !!(t && ((root && root.contains(t)) || (card && card.contains(t))
    || (clock && clock.contains(t)) || (solo && solo.contains(t))));
}
function fillCounts(on, aw) {
  const n = $('orNOn'), a = $('orNAw');
  if (n) n.textContent = on;
  if (a) a.textContent = aw;
  const cOn = $('orClkOn'), cAw = $('orClkAw');
  if (cOn) cOn.textContent = on;
  if (cAw) cAw.textContent = aw;
  const sOn = $('orSoloOn'), sAw = $('orSoloAw');
  if (sOn) sOn.textContent = on;
  if (sAw) sAw.textContent = aw;
}
function syncExpanded() {
  const open = dropOpen ? 'true' : 'false';
  for (const id of ['orChip', 'sessionClock', 'orClockIn', 'orClockSolo']) {
    const n = $(id);
    if (n) n.setAttribute('aria-expanded', open);
  }
}
function syncPhoneHost() {
  const inn = $('orClockIn');
  if (inn) inn.classList.toggle('is-off', !isAuthedRoot());
  const solo = $('orClockSolo');
  if (solo) {
    const show = isPhone() && isAuthedRoot() && !isClockOn();
    if (show) solo.removeAttribute('hidden');
    else solo.setAttribute('hidden', '');
  }
  const clock = $('sessionClock');
  if (clock) {
    if (isPhone() && isAuthedRoot() && isClockOn()) clock.setAttribute('aria-controls', 'orDrop');
    else clock.removeAttribute('aria-controls');
  }
  syncExpanded();
}

function getAuth() {
  try {
    const a = JSON.parse(localStorage.getItem('hunt.auth') || 'null');
    if (a && typeof a.address === 'string' && a.address && typeof a.sid === 'string' && a.sid) return a;
  } catch (_) {}
  return null;
}

function fmtLastSeen(ts) {
  const t = Number(ts) || 0;
  if (!t) return tr('roster.lastUnknown');
  const d = Date.now() - t;
  if (d < 45000) return tr('roster.lastJust');
  if (d < 90 * 1000) return tr('roster.lastMin', { p0: 1 });
  if (d < 60 * 60 * 1000) return tr('roster.lastMin', { p0: Math.floor(d / 60000) });
  if (d < 24 * 60 * 60 * 1000) return tr('roster.lastHour', { p0: Math.max(1, Math.floor(d / 3600000)) });
  const when = new Date(t);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const hh = String(when.getHours()).padStart(2, '0');
  const mm = String(when.getMinutes()).padStart(2, '0');
  if (t >= startToday - 86400000 && t < startToday) return tr('roster.lastYday', { p0: hh + ':' + mm });
  if (d < 7 * 86400000) return tr('roster.lastDays', { p0: Math.max(1, Math.floor(d / 86400000)) });
  const mon = when.toLocaleString(loc() === 'ru' ? 'ru' : 'en', { month: 'short' });
  return mon + ' ' + when.getDate() + ', ' + hh + ':' + mm;
}

function rankText(p) {
  if (p && p.staff) {
    const glyph = (p.rank && p.rank.glyph) || '◆';
    return (glyph + ' ' + tr('roster.crew')).trim();
  }
  if (!(p && p.rank && typeof p.rank === 'object')) return '';
  const glyph = p.rank.glyph || '';
  const key = RANK_KEY[p.rank.name] || '';
  const name = key ? tr(key) : (p.rank.name || '');
  return [glyph, name].filter(Boolean).join(' ');
}

function rarityLabel(rar) {
  const key = RARITY_KEY[rar];
  return key ? tr(key) : rar;
}

let ws = null, wsKey = '', want = false, retryT = 0, retryMs = 1000;
let lastActSent = 0, roster = [], counts = { online: 0, away: 0 }, presenceSeen = false;
let dropOpen = false, cardOpen = false, cardAddr = '', cardName = '';

function visible() { return typeof document.hidden === 'boolean' ? !document.hidden : true; }

function sendActivity(input, force) {
  if (!ws || ws.readyState !== 1) return;
  const now = Date.now();
  if (!force && now - lastActSent < THROTTLE_MS) return;
  lastActSent = now;
  try { ws.send(JSON.stringify({ t: 'activity', visible: visible(), input: !!input })); } catch (_) {}
}

function applyStaticI18n() {
  const onL = $('orLOn'); if (onL) onL.textContent = tr('roster.chipOnline');
  const awL = $('orLAw'); if (awL) awL.textContent = tr('roster.chipAway');
  const ttl = document.querySelector('#orDrop .orTtl'); if (ttl) ttl.textContent = tr('roster.title');
  const drop = $('orDrop'); if (drop) drop.setAttribute('aria-label', tr('roster.title'));
  const cols = document.querySelectorAll('#orDrop .orCols span');
  if (cols[0]) cols[0].textContent = tr('roster.pilotCol');
  if (cols[1]) cols[1].textContent = tr('roster.statusCol');
  if (cols[2]) cols[2].textContent = tr('roster.ratingCol');
  const close = $('orCardClose'); if (close) close.setAttribute('aria-label', tr('faq.close'));
}

function hudOnline() { const v = globalThis.__shHuntOnline; return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : null; }   // t2714u: in a hunt the count is the node room (room.peers), not chat sockets
function setChip() {
  const ho = hudOnline(), on = String(ho != null ? ho : counts.online), aw = String(ho != null ? 0 : counts.away);
  fillCounts(on, aw);
  const offN = roster.filter(r => r.status === 'offline').length;
  const meta = $('orMeta');
  if (meta) meta.textContent = tr('roster.meta', { p0: counts.online, p1: counts.away, p2: offN });
  const aria = tr('roster.chipAria', { p0: counts.online, p1: counts.away });
  for (const id of ['orChip', 'orClockIn', 'orClockSolo']) {
    const n = $(id);
    if (n) n.setAttribute('aria-label', aria);
  }
  syncPhoneHost();
}

function showRoot(on) {
  const root = $('onlineRoster');
  if (!root) return;
  if (on) root.removeAttribute('hidden');
  else { root.setAttribute('hidden', ''); closeDrop(); closeCard(); }
  syncPhoneHost();
}

function closeDrop() {
  dropOpen = false;
  const d = $('orDrop');
  if (d) d.setAttribute('hidden', '');
  syncExpanded();
}
function openDrop() {
  dropOpen = true;
  const d = $('orDrop');
  if (d) d.removeAttribute('hidden');
  syncExpanded();
  renderList();
}
function toggleDrop() { if (dropOpen) closeDrop(); else openDrop(); }

function closeCard() {
  cardOpen = false;
  cardAddr = '';
  cardName = '';
  const c = $('orCard');
  if (c) c.setAttribute('hidden', '');
}

function renderList() {
  const body = $('orList');
  if (!body) return;
  body.textContent = '';
  const groups = [
    { id: 'online', title: tr('roster.online'), cls: 'on', rows: roster.filter(r => r.status === 'online') },
    { id: 'away', title: tr('roster.away'), cls: 'aw', rows: roster.filter(r => r.status === 'away') },
    { id: 'offline', title: tr('roster.offline'), cls: 'off', rows: roster.filter(r => r.status === 'offline') },
  ];
  let any = false;
  for (const g of groups) {
    if (!g.rows.length) continue;
    any = true;
    body.appendChild(el('div', 'orGLab ' + g.cls, g.title));
    for (const p of g.rows) body.appendChild(rowEl(p));
  }
  if (!any) body.appendChild(el('div', 'orEmpty', tr('roster.empty')));
}

function rowEl(p) {
  const st = p.status === 'online' ? 'on' : p.status === 'away' ? 'aw' : 'off';
  const btn = el('button', 'orRow' + (st === 'off' ? ' off' : ''));
  btn.type = 'button';
  const name = (p && p.name) ? String(p.name) : shortAddr(p.address);
  btn.appendChild(el('span', 'orSt ' + st));
  const who = el('span', 'orWho');
  who.appendChild(el('span', 'orNm', name));
  const sub = p.status === 'offline' ? fmtLastSeen(p.lastSeen)
    : p.status === 'away' ? tr('roster.awayHint') : tr('roster.visible');
  who.appendChild(el('span', 'orSub', sub));
  btn.appendChild(who);
  const badgeTxt = p.status === 'online' ? tr('roster.online') : p.status === 'away' ? tr('roster.away') : tr('roster.offline');
  btn.appendChild(el('span', 'orBadge ' + st, badgeTxt));
  const ls = el('span', 'orLs', String(Number(p.rating) || 0));
  ls.appendChild(el('small', '', 'LS'));
  btn.appendChild(ls);
  const addr = p.address;
  btn.addEventListener('click', ev => { ev.stopPropagation(); if (isAddr(addr)) openProfile(addr, name); });
  return btn;
}

// t2321/t2340: fallback only. Real node presence (/ws/comms) always wins once it answers; while the socket is down or cannot open, show just the signed-in player (never an invented count).
function selfFallback() {
  if (presenceSeen) return;
  const a = getAuth(); if (!a || !isAddr(a.address)) return;
  roster = [{ address: a.address, name: shortAddr(a.address), rating: 0, status: 'online', lastSeen: Date.now() }];
  counts.online = 1; counts.away = 0;
  showRoot(true); setChip(); if (dropOpen) renderList();
}

function applyPresence(m) {
  presenceSeen = true;
  const list = Array.isArray(m && m.roster) ? m.roster : [];
  const clean = [];
  for (const r of list) {
    if (!r || !isAddr(r.address)) continue;
    const st = r.status === 'away' || r.status === 'offline' || r.status === 'online' ? r.status : 'offline';
    const name = typeof r.name === 'string' ? r.name.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 32) : shortAddr(r.address);
    clean.push({
      address: r.address,
      name: name || shortAddr(r.address),
      rating: Math.max(0, Math.floor(Number(r.rating) || 0)),
      status: st,
      lastSeen: Number(r.lastSeen) || 0,
    });
  }
  roster = clean;
  counts.online = Number.isFinite(+m.onlineN) ? Math.max(0, Math.floor(+m.onlineN)) : clean.filter(r => r.status === 'online').length;
  counts.away = Number.isFinite(+m.awayN) ? Math.max(0, Math.floor(+m.awayN)) : clean.filter(r => r.status === 'away').length;
  setChip();
  if (dropOpen) renderList();
}

function paintAvatar(av, name, url) {
  av.textContent = '';
  if (url) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = url;
    av.appendChild(img);
  } else {
    av.textContent = initials(name);
  }
}

function updateCardAvatar(raw) {
  const av = document.querySelector('#orCardBody .orBigAv');
  if (!av) return;
  paintAvatar(av, cardName || shortAddr(cardAddr), avUrl(raw));
}

async function openProfile(address, fallbackName) {
  closeDrop();
  const card = $('orCard'), inner = $('orCardBody');
  if (!card || !inner) return;
  cardOpen = true;
  cardAddr = address;
  cardName = fallbackName || shortAddr(address);
  card.removeAttribute('hidden');
  inner.textContent = '';
  inner.appendChild(el('div', 'orDim', '…'));
  let j = null;
  try {
    const r = await fetch('/api/comms/profile?address=' + encodeURIComponent(address), { cache: 'no-store', credentials: 'same-origin' });
    j = r.ok ? await r.json() : null;
  } catch (_) { j = null; }
  if (!cardOpen || cardAddr !== address) return;
  const p = j && j.profile && typeof j.profile === 'object' ? j.profile : null;
  inner.textContent = '';
  const name = (p && typeof p.name === 'string' && p.name) ? p.name : fallbackName || shortAddr(address);
  cardName = name;
  const av = el('div', 'orBigAv');
  paintAvatar(av, name, avUrl(p && p.avatar));
  inner.appendChild(av);
  inner.appendChild(el('h3', '', name));
  const rank = rankText(p);
  if (rank) inner.appendChild(el('div', 'orRank', rank));
  inner.appendChild(el('div', 'orAddr', address));
  const btns = el('div', 'orBtns');
  const copy = el('button', 'orBtn', tr('roster.copy'));
  copy.type = 'button';
  copy.addEventListener('click', () => { try { navigator.clipboard.writeText(address); } catch (_) {} });
  const ex = el('a', 'orBtn', tr('roster.explorer'));
  ex.href = EXPL + '/account/' + encodeURIComponent(address);
  ex.target = '_blank';
  ex.rel = 'noopener noreferrer';
  btns.appendChild(copy);
  btns.appendChild(ex);
  inner.appendChild(btns);
  const kv = el('div', 'orKv');
  const add = (k, v) => { kv.appendChild(el('span', '', k)); kv.appendChild(el('b', '', v)); };
  add(tr('roster.rating'), String(p && p.ls != null ? p.ls : '') + ' LS');
  if (p && p.hasRaven && p.licenseNo) add(tr('roster.license'), '#' + String(p.licenseNo));
  else if (p && p.hasRaven) add(tr('roster.license'), tr('roster.yes'));
  for (const e of (p && Array.isArray(p.lsBy) ? p.lsBy : [])) {
    const key = LS_KIND[e.kind];
    const label = key ? tr(key) : String(e.kind || '');
    add(label, String(e.n || 0) + ' · +' + String(e.pts || 0));
  }
  inner.appendChild(kv);
  const lab = el('div', 'orShipsLab', tr('roster.minted'));
  inner.appendChild(lab);
  const grid = el('div', 'orShips');
  inner.appendChild(grid);
  grid.appendChild(el('div', 'orDim', '…'));
  loadShips(address, grid);
}

function initials(name) {
  const s = String(name || '').trim();
  if (!s) return '?';
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return s.slice(0, 2).toUpperCase();
}

async function loadShips(address, grid) {
  let ships = [];
  try {
    const r = await fetch('/api/ship-nfts?address=' + encodeURIComponent(address), { cache: 'no-store' });
    const j = r.ok ? await r.json() : null;
    const raw = (j && Array.isArray(j.ships) ? j.ships : []).concat(Array.isArray(j && j.ids) ? j.ids : []);
    const ids = [];
    for (const x of raw) {
      const id = Number.isInteger(x) ? x : Math.floor(Number(x && (x.id != null ? x.id : x)));
      if (Number.isInteger(id) && id >= 1 && id <= 99 && !ids.includes(id)) ids.push(id);
    }
    ships = ids.sort((a, b) => a - b);
  } catch (_) { ships = []; }
  if (cardAddr !== address) return;
  grid.textContent = '';
  if (!ships.length) { grid.appendChild(el('div', 'orDim', tr('roster.noHulls'))); return; }
  for (const id of ships) {
    const [rar, color] = SHIP_RARITY[id] || ['common', '#9CA3AF'];
    const card = el('div', 'orShip');
    card.style.setProperty('--rc', color);
    const img = document.createElement('img');
    img.alt = '';
    img.src = '/nft-ships/thumbs/' + String(id).padStart(2, '0') + '.jpg';
    card.appendChild(img);
    card.appendChild(el('b', '', SHIP_NAMES[id] || ('Hull #' + pad4(id))));
    card.appendChild(el('small', '', rarityLabel(rar) + ' · #' + pad4(id)));
    grid.appendChild(card);
  }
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

function closeWs() {
  want = false;
  if (retryT) { clearTimeout(retryT); retryT = 0; }
  const old = ws; ws = null; wsKey = '';
  if (old) { try { old.onclose = null; old.onmessage = null; old.close(); } catch (_) {} }
}

function emitAvatar(address, avatar) {
  try { window.dispatchEvent(new CustomEvent('sh-avatar', { detail: { address, avatar: avatar || '' } })); } catch (_) {}
}

function connect() {
  const auth = getAuth();
  if (!auth) { closeWs(); showRoot(false); return; }
  const key = auth.address + '|' + auth.sid;
  if (ws && wsKey === key && (ws.readyState === 0 || ws.readyState === 1)) return;
  closeWs();
  want = true;
  wsKey = key;
  (async () => {
    if (!(await ensureToken(auth))) { if (getAuth()) { showRoot(false); selfFallback(); } return; }
    if (!want || getAuth() && (getAuth().address + '|' + getAuth().sid) !== key) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let sock;
    try { sock = new WebSocket(proto + '//' + location.host + '/ws/comms'); }
    catch (_) { scheduleReconnect(); return; }
    ws = sock;
    sock.onopen = () => {
      retryMs = 1000;
      lastActSent = 0;
      sendActivity(true, true);
      showRoot(true);
    };
    sock.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'presence') applyPresence(m);
      if (m.t === 'avatar' && isAddr(m.address)) {
        emitAvatar(m.address, m.avatar || '');
        if (cardOpen && cardAddr === m.address) updateCardAvatar(m.avatar || '');
      }
    };
    sock.onclose = () => { if (ws === sock) ws = null; if (want) { presenceSeen = false; selfFallback(); scheduleReconnect(); } };   // t2340: a dropped socket never leaves a stale roster; show the signed-in player until presence returns
    sock.onerror = () => { try { sock.close(); } catch (_) {} };
  })();
}

function scheduleReconnect() {
  if (!want || retryT) return;
  retryT = setTimeout(() => { retryT = 0; connect(); }, retryMs);
  retryMs = Math.min(15000, retryMs * 2);
}

function onVis() { sendActivity(visible(), true); }
function onInput() { sendActivity(true, false); }

function onDocClick(ev) {
  const root = $('onlineRoster'), card = $('orCard');
  const t = ev.target;
  if (cardOpen && card && !card.hasAttribute('hidden')) {
    if (t === card || (t && t.getAttribute && t.hasAttribute('data-or-close'))) closeCard();
    return;
  }
  if (dropOpen && !isRosterChrome(t)) closeDrop();
}

function onKey(ev) {
  if (ev.key !== 'Escape') return;
  if (cardOpen) { ev.preventDefault(); closeCard(); return; }
  if (dropOpen) { ev.preventDefault(); closeDrop(); }
}

function onLang() {
  applyStaticI18n();
  setChip();
  if (dropOpen) renderList();
  if (cardOpen && cardAddr) openProfile(cardAddr, cardName);
}

function onToggleUi(ev) {
  ev.preventDefault();
  ev.stopPropagation();
  if (cardOpen) closeCard();
  toggleDrop();
}
function onClockClick(ev) {
  if (!isPhone() || !isAuthedRoot()) return;
  onToggleUi(ev);
}

function bind() {
  const chip = $('orChip');
  if (chip) chip.addEventListener('click', onToggleUi);
  const clock = $('sessionClock');
  if (clock) clock.addEventListener('click', onClockClick);
  const solo = $('orClockSolo');
  if (solo) solo.addEventListener('click', ev => { if (!isPhone() || !isAuthedRoot()) return; onToggleUi(ev); });
  const x = $('orCardClose');
  if (x) x.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); closeCard(); });
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('focus', () => sendActivity(true, true));
  window.addEventListener('blur', () => sendActivity(false, true));
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
    document.addEventListener(ev, onInput, { passive: true });
  }
  window.addEventListener('storage', ev => { if (ev.key === 'hunt.auth') connect(); });
  window.addEventListener('sh-avatar', ev => {
    const d = ev && ev.detail;
    if (!d || !cardOpen || d.address !== cardAddr) return;
    updateCardAvatar(d.avatar || '');
  });
  try {
    new MutationObserver(onLang).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  } catch (_) {}
  try {
    window.matchMedia(PHONE_MQ).addEventListener('change', () => { if (dropOpen && !isPhone()) closeDrop(); syncPhoneHost(); });
  } catch (_) {}
  const clockEl = $('sessionClock');
  if (clockEl) {
    try { new MutationObserver(syncPhoneHost).observe(clockEl, { attributes: true, attributeFilter: ['style', 'class'] }); }
    catch (_) {}
  }
}

let pollT = 0;
function start() {
  if (!$('onlineRoster') || !$('orChip')) return;
  applyStaticI18n();
  setChip();
  bind();
  syncPhoneHost();
  connect();
  if (pollT) clearInterval(pollT);
  pollT = setInterval(() => {
    const a = getAuth();
    const k = a ? a.address + '|' + a.sid : '';
    if (k !== wsKey) connect();
    if (!a) showRoot(false);
    syncPhoneHost();
  }, 2000);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
// t2714u: repaint when the hunt-room online count changes
{ let last = null; setInterval(() => { const v = hudOnline(); if (v !== last) { last = v; try { setChip(); } catch {} } }, 1000); }
// t2718u: the node /ws/comms socket closes at the exp of the token it authed with (comms-api.mjs:229-242). After a silent renewal open a new socket
//   (auth frame = the new token) and drop the old one a few seconds later, so the roster never gaps. The hunt socket does not use this token.
addEventListener('sh-session-renewed', () => { if (!want || !ws) return; const old = ws; ws = null; wsKey = ''; try { old.onclose = null; } catch (_) {} connect(); setTimeout(() => { try { old.onmessage = null; old.close(); } catch (_) {} }, 5000); });
