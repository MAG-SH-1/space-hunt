// t2800 v3: lobby panel "The game lives on its own on Evernode" (#mainMenu, under #bankBadge). Built in JS (index.html keeps only cache tags).
// Data (node cwqehrzi contract): the live-node count from same-origin /cluster/status.json (nodes[].up = active lease + fresh), everything else from /api/fair-play .cluster
// {complete, autonomousSince (ISO UTC), renewed:{total,d7}, hunts, huntsSince, paidXah, lastSelfHeal:{at,kind}} (null fields until the node's ledger scan is complete).
// The field names are read ONLY in adaptAutonomy() below. Every line hides itself while its field is absent. Text via textContent only.
export const STATUS_URL = '/cluster/status.json', FAIR_URL = '/api/fair-play';
export const STATUS_PAGE_URL = '';   // open dependency: no hosted cluster status page found yet (AppLoader not on the ledger); '' = no link
const DAY = 86400000;
const num = v => (v == null || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
const when = v => { const t = typeof v === 'string' || typeof v === 'number' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

// THE adapter: (status.json, /api/fair-play) -> panel model (null fields = hidden lines)
export function adaptAutonomy(st, fp, now = Date.now()) {
  const c = fp && typeof fp === 'object' && fp.cluster && typeof fp.cluster === 'object' ? fp.cluster : {};
  const since = when(c.autonomousSince), heal = when(c.lastSelfHeal && c.lastSelfHeal.at);
  const nodes = st && typeof st === 'object' && Array.isArray(st.nodes) ? st.nodes : null;
  const paid = num(c.paidXah != null ? c.paidXah : fp && fp.paid && fp.paid.allTimeComplete === true ? fp.paid.allTimeXah : null);
  const model = {
    days: since != null && since <= now ? Math.floor((now - since) / DAY) : null,
    nodesOnline: nodes ? nodes.filter(n => n && n.up === true).length : null,
    renewedWeek: num(c.renewed && c.renewed.d7),
    hunts: num(c.hunts),
    paidXah: paid,
    healAgoMs: heal != null && heal <= now ? now - heal : null,
  };
  return Object.values(model).some(v => v != null) ? model : null;
}

const I = () => globalThis.SpaceHuntI18n;
const tr = (id, args) => { try { const s = I() && I().t(id, args || {}); return s != null && s !== '' ? s : id; } catch (_) { return id; } };
export function fmtAgo(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return tr('auto.agoMin', { p0: m });
  const h = Math.round(m / 60);
  return h < 48 ? tr('auto.agoH', { p0: h }) : tr('auto.agoD', { p0: Math.round(h / 24) });
}
const fmtXah = v => Number(v).toLocaleString(I() && I().localeTag ? I().localeTag() : 'en-GB', { maximumFractionDigits: 2 });

// model -> [{key, text}] in display order; absent fields drop their line
export function autonomyLines(a) {
  if (!a) return [];
  const out = [];
  if (a.days != null) out.push({ key: 'days', text: tr('auto.days', { p0: a.days }) });
  if (a.nodesOnline != null) out.push({ key: 'nodes', text: tr('auto.nodes', { p0: a.nodesOnline }) });
  if (a.renewedWeek != null) out.push({ key: 'leases', text: tr('auto.leases', { p0: a.renewedWeek }) });
  if (a.hunts != null && a.paidXah != null) out.push({ key: 'hunts', text: tr('auto.hunts', { p0: a.hunts, p1: fmtXah(a.paidXah) }) });
  if (a.healAgoMs != null) out.push({ key: 'heal', text: tr('auto.heal', { p0: fmtAgo(a.healAgoMs) }) });
  return out;
}

export function initAutonomyPanel({ document: doc = globalThis.document, fetchImpl = (...a) => globalThis.fetch(...a), now = () => Date.now(), pollMs = 60000, pageUrl = STATUS_PAGE_URL } = {}) {
  const badge = doc.getElementById('bankBadge');
  if (!badge || !badge.parentNode) return null;
  let panel = doc.getElementById('autoPanel');
  if (!panel) {
    panel = doc.createElement(pageUrl ? 'a' : 'div');
    panel.id = 'autoPanel'; panel.className = 'autoPanel'; panel.hidden = true;
    if (pageUrl) { panel.setAttribute('href', pageUrl); panel.setAttribute('target', '_blank'); panel.setAttribute('rel', 'noopener noreferrer'); }
    badge.parentNode.insertBefore(panel, badge.nextSibling);
  }
  let model = null;
  function render() {
    const lines = autonomyLines(model);
    while (panel.firstChild) panel.removeChild(panel.firstChild);
    if (!lines.length) { panel.hidden = true; return; }
    const h = doc.createElement('div'); h.className = 'apTitle'; h.textContent = tr('auto.title'); panel.appendChild(h);
    for (const l of lines) { const d = doc.createElement('div'); d.className = 'apLine'; d.setAttribute('data-k', l.key); d.textContent = l.text; panel.appendChild(d); }
    if (pageUrl) { const o = doc.createElement('div'); o.className = 'apOpen'; o.textContent = tr('auto.open'); panel.appendChild(o); }
    panel.hidden = false;
  }
  const get = async url => { try { const r = await fetchImpl(url, { cache: 'no-store' }); return r && r.ok ? await r.json() : null; } catch (_) { return null; } };
  async function load() {
    const [st, fp] = await Promise.all([get(STATUS_URL), get(FAIR_URL)]);   // each source fails on its own: the other lines stay
    model = adaptAutonomy(st && st.v === 1 ? st : null, fp && fp.ok === true ? fp : null, now());
    render();
  }
  const win = doc.defaultView;
  if (win && win.addEventListener) win.addEventListener('spacehunt-language', render);
  const timer = pollMs > 0 ? setInterval(() => { const mm = doc.getElementById('mainMenu'); if (!mm || !mm.style || mm.style.display !== 'none') load(); }, pollMs) : 0;   // poll only while the lobby menu is shown
  const ready = load();
  return { load, render, ready, stop: () => clearInterval(timer), el: panel };
}
