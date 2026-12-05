/* t1255u · Space Hunt chat icons — variant A (neon line) + Б semantic fills.
   Original inline SVG. No CDN. Rank glyphs & reaction emoji stay in app.js. */
const SEM = { bugs: '#36e38f', ideas: '#ffc83d', trophies: '#ffc83d', crew: '#ff6a2a', report: '#ff6e78', unread: '#ff6e78', slow: '#ffc83d', pin: '#ffc83d', delete: '#ff6e78', unpin: '#ffc83d' };
const CTA = '#00c4e8';

const P = {
  general:  `<path d="M5 8.5h10a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H11l-3.5 2.5V16.5H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z"/><path d="M18 7.5c1.4.9 2.2 2.2 2.2 3.7S19.4 13.9 18 14.8"/><path d="M19.6 5.2c2 1.4 3.2 3.4 3.2 5.8s-1.2 4.4-3.2 5.8"/>`,
  news:     `<path d="M4 10.5v4h2.5l4 3V7.5l-4 3z"/><path d="M14 8.5v7c2.2-.8 3.8-2.2 3.8-3.5S16.2 9.3 14 8.5z"/><path d="M19 9.2c1.2.8 1.9 1.8 1.9 2.8s-.7 2-1.9 2.8"/>`,
  tickets:  `<path d="M5 8.5h14v3a1.6 1.6 0 0 0 0 3.2v3H5v-3a1.6 1.6 0 0 0 0-3.2z"/><path d="M9 8.5v11" stroke-dasharray="1.6 1.8"/>`,
  bugs:     `<ellipse cx="12" cy="13" rx="4.2" ry="5"/><path d="M12 8v10M8.2 11.2H4.5M15.8 11.2h3.7M8.5 15H5.2M15.5 15h3.3M9.2 8.5 6.5 6.2M14.8 8.5l2.7-2.3"/>`,
  ideas:    `<path d="M12 3.5a5.2 5.2 0 0 1 3.2 9.3c-.7.6-1.2 1.4-1.2 2.3v.4H10v-.4c0-.9-.5-1.7-1.2-2.3A5.2 5.2 0 0 1 12 3.5z"/><path d="M10 17.5h4M10.5 19.5h3"/>`,
  trophies: `<path d="M8.5 5.5h7v4.5a3.5 3.5 0 0 1-7 0z"/><path d="M8.5 7H5.8a2.2 2.2 0 0 0 2.2 3.8M15.5 7h2.7a2.2 2.2 0 0 1-2.2 3.8"/><path d="M12 13.5V16M9.5 19.5h5M10.5 16.5h3v3h-3z"/>`,
  ships:    `<path d="M12 3.5 18.5 17.5H5.5z"/><path d="M9.5 12.5h5M8 15.5h8"/>`,
  help:     `<circle cx="12" cy="12" r="8.2"/><path d="M9.6 9.4a2.6 2.6 0 1 1 3.4 2.4c-.7.4-1.2 1-1.2 1.9"/><circle cx="12" cy="16.6" r=".7" fill="currentColor" stroke="none"/>`,
  attach:   `<path d="M15.2 7.8 8.6 14.4a2.4 2.4 0 0 0 3.4 3.4l7.4-7.4a3.6 3.6 0 0 0-5.1-5.1L6.6 12.6a4.8 4.8 0 0 0 6.8 6.8l5.6-5.6"/>`,
  send:     `<path d="M5 12h12.5"/><path d="M13 7l6 5-6 5"/><path d="M5 9.5v5"/>`,
  reply:    `<path d="M9 8.5 5 12.5l4 4"/><path d="M5 12.5h9a4.5 4.5 0 0 1 4.5 4.5"/>`,
  react:    `<circle cx="12" cy="12" r="8"/><path d="M8.5 14.2c1.1 1.4 2.7 2.1 3.5 2.1s2.4-.7 3.5-2.1"/><circle cx="9.2" cy="10" r=".8" fill="currentColor" stroke="none"/><circle cx="14.8" cy="10" r=".8" fill="currentColor" stroke="none"/>`,
  pin:      `<path d="M10 14.5 7 20"/><path d="M8.5 9.5 15.5 5l3 4.5-7.5 4z"/><path d="M11.5 7.5l3.5 5"/>`,
  report:   `<path d="M6 4.5v15"/><path d="M6 5.5h9.5l-2 3.2 2 3.2H6"/>`,
  mention:  `<circle cx="12" cy="12" r="7.5"/><path d="M15.2 15.5V11a3.2 3.2 0 1 0 .4 3.6"/><path d="M15.2 15.5h1.6"/>`,
  unread:   `<circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="7.5" opacity=".45"/>`,
  slow:     `<circle cx="12" cy="12" r="8"/><path d="M12 7.5v5l3.2 2"/><path d="M16.8 5.5l1.6-1.6M18.8 7.5l1.6-.3"/>`,
  delete:   `<path d="M7 8.5h10"/><path d="M9.5 8.5V6.8a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2v1.7"/><path d="M9 8.5v9.2a1.2 1.2 0 0 0 1.2 1.2h3.6a1.2 1.2 0 0 0 1.2-1.2V8.5"/><path d="M11 11.2v5M13 11.2v5"/>`,
  mute:     `<path d="M5 10.5h2.5L12 7v10l-4.5-3.5H5z"/><path d="M15.5 9.5 20 14.5M20 9.5l-4.5 5"/>`,
  profile:  `<circle cx="12" cy="9" r="3.4"/><path d="M5.5 19c1.4-3.2 3.6-4.8 6.5-4.8S16.1 15.8 17.5 19"/>`,
  crew:     `<path d="M6 5v14"/><path d="M6 5.5h8.5l-1.8 3 1.8 3H6"/><circle cx="16.5" cy="16.5" r="3"/><path d="M15.3 16.5h2.4M16.5 15.3v2.4"/>`,
  faq:      `<path d="M6 5.5h12v13H6z"/><path d="M9 9.5h6M9 12.5h6M9 15.5h4"/>`,
  edit:     `<path d="M14.5 5.5 18.5 9.5"/><path d="M5.5 17.5 15.2 7.8l3 3L8.5 20.5H5.5z"/>`,
  history:  `<path d="M5.5 12a6.5 6.5 0 1 0 1.9-4.6"/><path d="M5.5 5.5v3.2h3.2"/><path d="M12 8.5V12l2.5 1.5"/>`,
  unpin:    `<path d="M10 14.5 7 20"/><path d="M8.5 9.5 15.5 5l3 4.5-7.5 4z"/><path d="M6 6l12 12"/>`,
};

export function icColor(id) { return SEM[id] || CTA; }

export function icEl(id, size = 16) {
  const inner = P[id];
  const span = document.createElement('span');
  span.className = 'ic' + (SEM[id] ? ' ic-' + id : '');
  span.dataset.ic = id || '';
  span.setAttribute('aria-hidden', 'true');
  if (!inner) { span.textContent = '·'; return span; }
  const c = icColor(id);
  span.style.color = c;
  span.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  return span;
}

export function icBtn(cls, id, title, fn, size = 18) {  // t1867: 14→18
  const b = document.createElement('button'); b.type = 'button'; if (cls) b.className = cls;
  if (title) { b.title = title; b.setAttribute('aria-label', title); }
  b.append(icEl(id, size)); if (fn) b.onclick = fn; return b;
}

/** button with icon + optional text label (text via textContent for safety) */
export function icLabeled(cls, id, label, title, fn, size = 18) {  // t1867: 14→18
  const b = document.createElement('button'); b.type = 'button'; if (cls) b.className = cls;
  if (title) { b.title = title; b.setAttribute('aria-label', title); }
  b.append(icEl(id, size));
  if (label != null && label !== '') b.append(document.createTextNode(' ' + label));
  if (fn) b.onclick = fn;
  return b;
}

export function mountIcon(host, id, size = 16) {
  if (!host) return;
  const keep = [...host.childNodes].filter(n => n.nodeType === 1 && (n.classList?.contains('attLbl') || n.tagName === 'SPAN' && n.dataset.i18n));
  host.textContent = '';
  host.prepend(icEl(id, size));
  keep.forEach(n => host.append(n));
}
