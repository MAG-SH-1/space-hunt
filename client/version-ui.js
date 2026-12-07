// t1287u: lobby version badge (variant A) + What's new panel using the FAQ overlay/classes.
const $ = id => document.getElementById(id);
let cache = null;

function lang() {
  try { return globalThis.SpaceHuntI18n?.locale?.() === 'ru' ? 'ru' : 'en'; } catch { return 'en'; }
}
function tr(id, args) {
  try { return globalThis.SpaceHuntI18n?.t?.(id, args) || id; } catch { return id; }
}
function netLabel(n) {
  const s = typeof n === 'string' ? n.trim() : '';
  return s;
}
function formatDate(iso) {
  if (!iso) return '';
  let loc = 'en-GB';
  try { loc = globalThis.SpaceHuntI18n?.localeTag?.() || loc; } catch {}
  const d = new Date(String(iso) + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
  } catch { return String(iso); }
}
function descOf(r) {
  const d = r && r.description;
  if (!d || typeof d !== 'object') return '';
  return String(d[lang()] || d.en || '').trim();
}
function overlayOpen() {
  const wn = $('whatsNewBox'), faq = $('faqBox');
  return !!(wn && !wn.hidden) || !!(faq && !faq.hidden);
}
function hideBadge() {
  const b = $('verBadge');
  if (b) b.hidden = true;
}
function inHunt() {
  return document.body.classList.contains('inhunt');
}
function renderBadge() {
  const b = $('verBadge');
  if (!b || !cache || !cache.version || inHunt() || overlayOpen()) { hideBadge(); return; }
  const net = netLabel(cache.network);
  const label = net ? ('v' + cache.version + ' · ' + net) : ('v' + cache.version);
  // t2615u: variant F amber BETA tag inside the pill. Safe DOM, no innerHTML.
  const tag = document.createElement('span');
  tag.className = 'verBadgeBeta';
  tag.textContent = 'BETA';
  b.replaceChildren(document.createTextNode(label), tag);
  b.hidden = false;
  b.setAttribute('aria-label', tr('version.badgeAria', { p0: cache.version, p1: net }));
  b.title = tr('version.badgeTitle');
}
function renderPanel() {
  if (!cache) return;
  const title = $('whatsNewTitleText') || $('whatsNewTitle');
  const intro = $('whatsNewIntro');
  const close = $('whatsNewCloseText') || $('whatsNewClose');
  const body = $('whatsNewBody');
  const net = netLabel(cache.network);
  if (title) title.textContent = tr('version.whatsnew');
  if (intro) intro.textContent = tr('version.intro', { p0: net || cache.version });
  if (close) close.textContent = tr('faq.close');
  if (!body) return;
  body.replaceChildren(...(cache.releases || []).map((r, i) => {
    const det = document.createElement('details');
    if (i === 0) det.open = true;
    const sum = document.createElement('summary');
    sum.textContent = 'v' + r.version;
    det.append(sum);
    if (r.date) {
      const time = document.createElement('p');
      const released = tr('changelog.released');
      const t = document.createElement('time');
      t.dateTime = r.date;
      t.textContent = released + ' ' + formatDate(r.date);
      time.append(t);
      det.append(time);
    }
    const p = document.createElement('p');
    p.textContent = descOf(r);
    det.append(p);
    return det;
  }));
}
function openPanel() {
  if (!cache) return;
  renderPanel();
  const box = $('whatsNewBox');
  if (box) box.hidden = false;
  hideBadge();
  $('whatsNewTitle')?.focus();
}
function closePanel() {
  const box = $('whatsNewBox');
  if (box) box.hidden = true;
  renderBadge();
  if (!$('verBadge')?.hidden) $('verBadge').focus();
}
export async function refreshVersionBadge() {
  try {
    const r = await fetch('/api/version', { cache: 'no-store' });
    if (!r.ok) throw Error('bad');
    const j = await r.json();
    if (!j || typeof j.version !== 'string' || !Array.isArray(j.releases)) throw Error('shape');
    cache = j;
    renderBadge();
    const box = $('whatsNewBox');
    if (box && !box.hidden) renderPanel();
  } catch {
    cache = null;
    hideBadge();
    const box = $('whatsNewBox');
    if (box) box.hidden = true;
  }
}
export function initVersionBadge() {
  if (initVersionBadge._on) return;
  initVersionBadge._on = true;
  $('verBadge')?.addEventListener('click', ev => { ev.preventDefault(); openPanel(); });
  $('whatsNewClose')?.addEventListener('click', ev => { ev.preventDefault(); closePanel(); });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    const box = $('whatsNewBox');
    if (!box || box.hidden) return;
    ev.preventDefault();
    closePanel();
  });
  window.addEventListener('spacehunt-language', () => {
    renderBadge();
    const box = $('whatsNewBox');
    if (box && !box.hidden) renderPanel();
  });
  try {
    new MutationObserver(() => renderBadge()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const faq = $('faqBox');
    if (faq) new MutationObserver(() => renderBadge()).observe(faq, { attributes: true, attributeFilter: ['hidden'] });
  } catch {}
  refreshVersionBadge();
}
