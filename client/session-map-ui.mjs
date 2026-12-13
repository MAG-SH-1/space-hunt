// t1626u: session list + 2D sector map in raven statistics (variant A).
// CSP-safe: DOM via createElement / textContent, canvas fillText. No innerHTML.
import { playerTimeZone } from './player-time.mjs?v=t2806v1';
const CYAN = '#00c4e8';
const GOLD = '#ffd682';
const GREEN = '#40dc8c';
const GREY = '#8e96a4';
const RED = '#ff5c6e';
const TEXT = '#d6e4f5';
const DIM = '#7d8ca6';
const STATUS_COL = { collected: GREEN, left: GREY, bank: RED };

const I = () => globalThis.SpaceHuntI18n;
const t = (k, p) => (I() && I().t) ? I().t(k, p) : k;

function localeTag() {
  try { return (I() && I().localeTag && I().localeTag()) || 'en-GB'; } catch { return 'en-GB'; }
}
function fmtWhen(ms) {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat(localeTag(), { timeZone: playerTimeZone(), day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
  } catch { return new Date(ms).toISOString(); }
}
function fmtDur(ms) {
  if (!ms || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return t('sessmap.durSec', { p0: s });
  return t('sessmap.durMin', { p0: Math.floor(s / 60) });
}
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

async function getJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (r.status === 404) return { _missing: true, status: 404 };
  const typ = r.headers.get('content-type') || '';
  if (!typ.includes('json')) return { _missing: true, status: r.status };
  let j = null;
  try { j = await r.json(); } catch { return { _missing: true, status: r.status }; }
  j._status = r.status;
  return j;
}

function drawCoin(g, x, y, r, col) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = col; g.fill();
  g.beginPath(); g.arc(x, y, r * 0.45, 0, Math.PI * 2); g.strokeStyle = 'rgba(80,60,20,0.55)'; g.lineWidth = 1; g.stroke();
}
function drawDia(g, x, y, s, col) {
  g.beginPath();
  g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath();
  g.fillStyle = col; g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1; g.stroke();
}

function fitBounds(map) {   // t1642u: crop to this round's treasures, docks, and path — not the full starfield
  const pts = [];
  const add = (x, y) => { if (Number.isFinite(+x) && Number.isFinite(+y)) pts.push([+x, +y]); };
  for (const d of map.docks || []) add(d.x, d.y);
  for (const t of map.treasures || []) add(t.x, t.y);
  for (const p of map.path || map.trail || []) {
    if (Array.isArray(p)) add(p[0], p[1]);
    else if (p) add(p.x, p.y);
  }
  for (const pl of map.players || []) if (pl) add(pl.x, pl.y);
  if (!pts.length) {
    const L = map.L || 48000;
    return { x0: -L / 2, y0: -L / 2, x1: L / 2, y1: L / 2 };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  const pad = Math.max(400, (x1 - x0) * 0.08, (y1 - y0) * 0.08);
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  if (x1 - x0 < 800) { const m = (800 - (x1 - x0)) / 2; x0 -= m; x1 += m; }
  if (y1 - y0 < 800) { const m = (800 - (y1 - y0)) / 2; y0 -= m; y1 += m; }
  return { x0, y0, x1, y1 };
}

function mapAvailHeight(wrap) {   // t1644u: height left in the side column above the legend, inside the visible box
  if (!wrap) return 0;
  wrap.style.height = '';
  const side = wrap.parentElement;
  let used = 0, siblings = 0;
  if (side) {
    for (const el of side.children) {
      if (el === wrap) continue;
      used += el.offsetHeight || 0;
      siblings++;
    }
    const gap = parseFloat((getComputedStyle(side).rowGap || getComputedStyle(side).gap || '0')) || 8;
    used += gap * Math.max(0, siblings);
  }
  let cap = (side && side.clientHeight ? side.clientHeight : 0) - used;
  try {
    const box = document.querySelector('#statsBox .box');
    const footer = box && box.querySelector(':scope > div:last-child');
    if (footer) {
      const top = wrap.getBoundingClientRect().top;
      const foot = footer.getBoundingClientRect().top;
      cap = Math.min(cap, foot - top - 8);
    }
  } catch (_) {}
  return Math.max(0, Math.floor(cap));
}

function drawMap(canvas, map) {
  const wrap = canvas.parentElement;
  const avail = mapAvailHeight(wrap);
  if (wrap && avail > 0) {
    wrap.style.boxSizing = 'border-box';
    wrap.style.height = avail + 'px';
  }
  const cssW = Math.max(160, wrap ? wrap.clientWidth : 640);
  const cssH = Math.max(1, (wrap && wrap.clientHeight) || avail || 200);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#040a14';
  g.fillRect(0, 0, cssW, cssH);
  // grid
  g.strokeStyle = 'rgba(0,196,232,0.08)';
  g.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    const x = cssW * i / 8, y = cssH * i / 6;
    g.beginPath(); g.moveTo(0, y); g.lineTo(cssW, y); g.stroke();
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, cssH); g.stroke();
  }
  const b = fitBounds(map);
  const padX = 18, padTop = 16, padBot = 34;   // t1644u: extra bottom pad for coin labels under the lowest points
  const sx = (cssW - padX * 2) / Math.max(1, b.x1 - b.x0);
  const sy = (cssH - padTop - padBot) / Math.max(1, b.y1 - b.y0);
  const k = Math.min(sx, sy);
  const ox = padX + (cssW - padX * 2 - (b.x1 - b.x0) * k) / 2;
  const oy = padTop + (cssH - padTop - padBot - (b.y1 - b.y0) * k) / 2;
  const X = x => ox + (x - b.x0) * k;
  const Y = y => oy + (y - b.y0) * k;
  // background stars
  for (const s of map.stars || []) {
    const x = X(s[0]), y = Y(s[1]), typ = s[2] | 0;
    g.beginPath();
    g.arc(x, y, typ === 0 ? 1.8 : typ === 2 ? 1.3 : 0.9, 0, Math.PI * 2);
    g.fillStyle = typ === 0 ? 'rgba(255,214,130,0.7)' : typ === 2 ? 'rgba(0,196,232,0.45)' : 'rgba(180,200,220,0.35)';
    g.fill();
  }
  for (const d of map.docks || []) {
    const col = d.home ? GOLD : (d.eye ? GOLD : CYAN);
    const s = d.home ? 7 : 5;
    drawDia(g, X(d.x), Y(d.y), s, col);
    if (d.home) {
      g.font = '600 11px Manrope, sans-serif';
      g.fillStyle = GOLD;
      g.textBaseline = 'middle';
      g.fillText(t('sessmap.homeDock'), X(d.x) + 10, Y(d.y));
    }
  }
  g.font = '600 11px Manrope, sans-serif';
  g.textBaseline = 'top';
  for (const tr of map.treasures || []) {
    const x = X(tr.x), y = Y(tr.y);
    const col = STATUS_COL[tr.s] || GREY;
    g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fillStyle = col + '33'; g.fill();
    g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI * 2); g.fillStyle = col; g.fill();
    g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fill();
    // label: coins only, no name, no address
    const label = String(tr.c | 0);
    const tw = g.measureText(label).width;
    const lx = x - (tw + 16) / 2, ly = y + 10;
    const lw = tw + 16, lh = 16;
    g.fillStyle = 'rgba(6,12,22,0.85)';
    g.strokeStyle = col;
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect ? g.roundRect(lx, ly, lw, lh, 5) : g.rect(lx, ly, lw, lh);
    g.fill(); g.stroke();
    drawCoin(g, lx + 8, ly + 8, 4.4, GOLD);
    g.fillStyle = GOLD;
    g.fillText(label, lx + 14, ly + 2);
  }
}

function chip(label, value, cls) {
  const n = el('span', 'sessMapChip' + (cls ? ' ' + cls : ''));
  n.appendChild(document.createTextNode(label + ' '));
  const b = el('b', null, String(value));
  n.appendChild(b);
  return n;
}

function renderLegend(ul) {
  clear(ul);
  const items = [
    [GREEN, 'sessmap.legendCollected', false],
    [GREY, 'sessmap.legendLeft', false],
    [RED, 'sessmap.legendBank', false],
    [GOLD, 'sessmap.legendHome', true],
    [CYAN, 'sessmap.legendDock', true],
  ];
  for (const [col, key, dia] of items) {
    const li = el('li');
    const sw = el('span', 'sessMapSwatch' + (dia ? ' dia' : ''));
    sw.style.color = col;
    sw.style.background = col;
    li.appendChild(sw);
    li.appendChild(document.createTextNode(t(key)));
    ul.appendChild(li);
  }
}

export function attachSessionMap({ host, getAddress, getSid, setWide, onLost } = {}) {
  if (!host) return { show() {}, hide() {}, reload() {} };
  clear(host);
  const root = el('div');
  root.id = 'sessMapInner';
  const note = el('p', 'sessMapNote');
  root.appendChild(note);
  const grid = el('div', 'sessMapGrid');
  const left = el('div', 'sessMapLeft');
  const head = el('div', 'sessMapHead');
  head.appendChild(el('h3', 'sessMapTitle', t('sessmap.sessions')));
  head.appendChild(el('p', 'sessMapHint', t('sessmap.click')));
  const list = el('div', 'sessMapList');
  left.appendChild(head);
  left.appendChild(list);
  const side = el('div', 'sessMapSide');
  const chips = el('div', 'sessMapChips');
  const sub = el('p', 'sessMapSub');
  const canvasWrap = el('div', 'sessMapCanvasWrap');
  const canvas = el('canvas');
  canvas.id = 'sessMapCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  const empty = el('div', 'sessMapEmpty');
  canvasWrap.appendChild(canvas);
  canvasWrap.appendChild(empty);
  const legend = el('ul', 'sessMapLegend');
  side.appendChild(chips);
  side.appendChild(sub);
  side.appendChild(canvasWrap);
  side.appendChild(legend);
  grid.appendChild(left);
  grid.appendChild(side);
  root.appendChild(grid);
  host.appendChild(root);
  renderLegend(legend);

  let rows = [];
  let sel = null;
  let lastMap = null;
  let gen = 0;

  function setNote(text, onlyNote) {
    note.textContent = text || '';
    note.hidden = !text;
    grid.hidden = !!onlyNote;
  }
  function paintList() {
    clear(list);
    const hint = head.querySelector('.sessMapHint');
    if (hint) hint.hidden = !rows.length;
    if (!rows.length) return;   // t1635u: empty copy lives only in setNote, not also inside the list

    for (const row of rows) {
      const btn = el('button', 'sessMapRow' + (sel && sel.session === row.session ? ' isOn' : ''));
      btn.type = 'button';
      btn.appendChild(el('span', 'sessMapWhen', fmtWhen(row.at) + (row.endedAt && row.at ? '  ·  ' + fmtDur(row.endedAt - row.at) : '')));
      const meta = el('span', 'sessMapMeta');
      meta.appendChild(el('span', null, String(row.unloaded || 0)));
      if (row.lost) meta.appendChild(el('span', 'lost', t('sessmap.bank') + ' ' + String(row.lost)));
      if (!(row.unloaded || row.collected || row.lost)) meta.appendChild(el('span', 'empty', t('sessmap.emptyHunt')));
      btn.appendChild(meta);
      if (!row.hasMap) btn.appendChild(el('span', 'sessMapNoMap', t('sessmap.noMap')));
      btn.addEventListener('click', () => { sel = row; paintList(); loadMap(row); });
      list.appendChild(btn);
    }
  }
  function showEmptySide(msg) {
    lastMap = null;
    clear(chips);
    sub.textContent = '';
    canvas.style.display = 'none';
    empty.hidden = false;
    empty.textContent = msg || '';
  }
  function showMap(map) {
    lastMap = map;
    canvas.style.display = '';
    empty.hidden = true;
    empty.textContent = '';
    clear(chips);
    const s = map.summary || {};
    chips.appendChild(chip(t('sessmap.collected'), s.collected || 0, ''));
    chips.appendChild(chip(t('sessmap.unloaded'), s.unloaded || 0, 'isGreen'));
    chips.appendChild(chip(t('sessmap.bank'), s.lost || 0, 'isRed'));
    chips.appendChild(chip(t('sessmap.left'), s.left || 0, 'isGrey'));
    const dur = map.startedAt && map.endedAt ? fmtDur(map.endedAt - map.startedAt) : '';
    sub.textContent = [fmtWhen(map.startedAt || map.endedAt), dur, t('sessmap.treasures', { p0: s.treasures || 0 })].filter(Boolean).join('  ·  ');
    drawMap(canvas, map);
    requestAnimationFrame(() => { if (lastMap === map) drawMap(canvas, map); });   // t1644u: fit after flex height is known
  }
  async function loadMap(row) {
    if (!row) return showEmptySide(t('sessmap.click'));
    if (!row.hasMap) return showEmptySide(t('sessmap.noMap'));
    const addr = getAddress && getAddress();
    const sid = getSid && getSid();
    if (!addr || !sid) return showEmptySide(t('sessmap.needAuth'));
    empty.hidden = false; empty.textContent = t('sessmap.loading'); canvas.style.display = 'none';
    const my = ++gen;
    const q = '/api/raven-session-map?address=' + encodeURIComponent(addr) + '&sid=' + encodeURIComponent(sid) + '&session=' + encodeURIComponent(row.session);
    const j = await getJson(q);
    if (my !== gen) return;
    if (j._missing) return showEmptySide(t('sessmap.afterUpdate'));
    if (j.ok && j.hasMap) return showMap(j);
    if (j.ok && j.hasMap === false) return showEmptySide(t('sessmap.noMap'));
    showEmptySide(t('sessmap.error'));
  }

  async function reload() {
    const addr = getAddress && getAddress();
    const sid = getSid && getSid();
    setWide && setWide(true);
    host.hidden = false;
    if (!addr || !sid) { setNote(t('sessmap.needAuth'), true); return; }
    setNote(t('sessmap.loading'), true);
    const my = ++gen;
    const j = await getJson('/api/raven-sessions?address=' + encodeURIComponent(addr) + '&sid=' + encodeURIComponent(sid));
    if (my !== gen) return;
    if (j._missing) { setNote(t('sessmap.afterUpdate'), true); return; }
    if (j._status === 401) { setNote(t('sessmap.needAuth'), true); return; }
    if (!j.ok) { setNote(t('sessmap.error'), true); return; }
    const all = Array.isArray(j.sessions) ? j.sessions : [];
    const lostSum = all.reduce((n, r) => n + Math.max(0, Math.floor(+(r && r.lost) || 0)), 0);   // t1641u
    try { if (typeof onLost === 'function') onLost(lostSum); } catch (_) {}
    rows = all.filter(r => r && r.hasMap);   // t1632u: hide sessions with no recorded world map; data stays on the server
    sel = rows[0] || null;
    setNote('', false);
    if (!rows.length) { setNote(t('sessmap.mapsAfterHunt'), false); showEmptySide(''); paintList(); return; }   // t1635u: single empty line above the title
    paintList();
    loadMap(sel);
  }
  function hide() {
    host.hidden = true;
    setWide && setWide(false);
  }
  function onResize() { if (lastMap && !host.hidden) drawMap(canvas, lastMap); }
  window.addEventListener('resize', onResize);
  window.addEventListener('spacehunt-language', () => { if (!host.hidden) reload(); });
  return { show: reload, hide, reload };
}
