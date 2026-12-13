import '../locales/runtime.js';
import { XAHAU_RPCS, ANCHOR_ACCOUNT, ANCHOR_TIMEOUT_MS } from './node-keys.mjs?v=t2802v5';   // t2803: rule-B constants (public Xahau RPCs, rshunt) - the bank card reads only
// t1123u: in-game «Статистика сервера и аналитика» (read-only). Visible only after the SERVER grants the
// capability for the live Xaman session; every data call re-sends address+sid in headers and the server
// re-checks. All data is rendered with textContent / SVG attributes only (no innerHTML) — XSS-safe.
export const BUTTON_LABEL = globalThis.SpaceHuntI18n.t("m0790");
// Client hint only (avoids pinging the private API from ordinary players). Server allowlist is the authority.
export const ANALYTICS_ADMIN_HINT = Object.freeze(['rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto']);
export const TABS = Object.freeze([['overview', globalThis.SpaceHuntI18n.t("m0791")], ['server', globalThis.SpaceHuntI18n.t("m0792")], ['rounds', globalThis.SpaceHuntI18n.t("m0793")], ['economy', globalThis.SpaceHuntI18n.t("m0794")], ['suspicious', globalThis.SpaceHuntI18n.t("m0795")], ['events', globalThis.SpaceHuntI18n.t("m0796")], ['changelog', globalThis.SpaceHuntI18n.t("changelog.title")], ['wallets', globalThis.SpaceHuntI18n.t("wallets.tab")]]);
export const PERIOD_LABELS = Object.freeze([['1h', globalThis.SpaceHuntI18n.t("m0797")], ['6h', globalThis.SpaceHuntI18n.t("m0798")], ['24h', globalThis.SpaceHuntI18n.t("m0799")], ['7d', globalThis.SpaceHuntI18n.t("m0800")], ['30d', globalThis.SpaceHuntI18n.t("m0801")]]);
// Fallback only; the server sends plain-Russian titles/explanations (describeEvidence) with every reason.
export const REASON_LABELS = Object.freeze({
  'movement-envelope': globalThis.SpaceHuntI18n.t("m0802"), 'invalid-position': globalThis.SpaceHuntI18n.t("m0803"), 'connection-epoch': globalThis.SpaceHuntI18n.t("m0804"),
  'invalid-sequence': globalThis.SpaceHuntI18n.t("m0805"), 'replayed-sequence': globalThis.SpaceHuntI18n.t("m0806"), 'message-rate': globalThis.SpaceHuntI18n.t("m0807"),
  'action-rate': globalThis.SpaceHuntI18n.t("m0808"), 'invalid-fire': globalThis.SpaceHuntI18n.t("m0809"), other: globalThis.SpaceHuntI18n.t("m0810"),
});
export const ACTION_LABELS = Object.freeze({ 'reject-message': globalThis.SpaceHuntI18n.t("m0811"), rejected: globalThis.SpaceHuntI18n.t("m0812"), clamped: globalThis.SpaceHuntI18n.t("m0813"), noted: globalThis.SpaceHuntI18n.t("m0814"), recheck: globalThis.SpaceHuntI18n.t("m0815") });
const LEVEL_LABELS = { high: globalThis.SpaceHuntI18n.t("m0816"), watch: globalThis.SpaceHuntI18n.t("m0817"), low: globalThis.SpaceHuntI18n.t("m0818") };
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
// t1807u: Xahau mainnet explorer.
const EXPLORER_ORIGIN = 'https://xahauexplorer.com';
const explorerAccountUrl = addr => EXPLORER_ORIGIN + '/account/' + encodeURIComponent(addr);
const explorerNftUrl = id => EXPLORER_ORIGIN + '/nft/' + encodeURIComponent(id);
const explorerTxUrl = id => EXPLORER_ORIGIN + '/tx/' + encodeURIComponent(id);
const shortHex = h => { const s = String(h || ''); return s.length > 12 ? s.slice(0, 6) + '…' + s.slice(-4) : s; };
const explorerLink = (doc, href, text) => mk(doc, 'a', { cls: 'saExplorer', href, target: '_blank', rel: 'noopener', text: text || '↗' });
// t1467u: explorer username as shown on xahauexplorer (Bithomp / xrplexplorer.com registry), via public Xumm meta (CORS *).
const EXPLORER_META_URL = addr => 'https://xumm.app/api/v1/platform/account-meta/' + encodeURIComponent(addr);
const EXPLORER_NAME_TTL = 10 * 60 * 1000;
const explorerNameCache = new Map();
function cleanName(v, max = 40) {
  const n = String(v || '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return n && n.length <= max ? n : (n ? n.slice(0, max) : '');
}
function pickExplorerName(j) {
  const list = Array.isArray(j && j.thirdPartyProfiles) ? j.thirdPartyProfiles : [];
  const pref = list.find(p => /xrplexplorer|xahauexplorer|bithomp/i.test(String(p && p.source || '')));
  const alias = (pref && pref.accountAlias)
    || (j && j.xummProfile && (j.xummProfile.accountAlias || j.xummProfile.ownerAlias))
    || (list.find(p => p && p.accountAlias) || {}).accountAlias;
  return cleanName(alias);
}
async function fetchExplorerName(addr) {
  const hit = explorerNameCache.get(addr);
  if (hit && (Date.now() - hit.t) < EXPLORER_NAME_TTL) return hit.name;
  const r = await fetch(EXPLORER_META_URL(addr), { method: 'GET', cache: 'no-store' });
  if (!r.ok) { explorerNameCache.set(addr, { t: Date.now(), name: '' }); return ''; }
  const name = pickExplorerName(await r.json());
  explorerNameCache.set(addr, { t: Date.now(), name });
  return name;
}
function nameLine(doc, label, value) {
  const n = cleanName(value);
  if (!n) return null;
  return mk(doc, 'div', { cls: 'saNameLine' }, [
    mk(doc, 'span', { cls: 'dim', text: label }),
    mk(doc, 'span', { cls: 'saNameVal', text: n, 'data-user-content': true }),
  ]);
}
const SVGNS = 'http://www.w3.org/2000/svg';
const REFRESH_MS = 15000;

// ---------- pure formatting / chart helpers (unit-tested) ----------
export const fmtNum = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v)) ? v.toLocaleString(globalThis.SpaceHuntI18n.localeTag(), { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '—';
export const fmtXah = dropsV => (typeof dropsV === 'number' && Number.isFinite(dropsV)) ? (dropsV / 1e6).toLocaleString(globalThis.SpaceHuntI18n.localeTag(), { maximumFractionDigits: 6 }) + ' XAH' : '—';
export function fmtDur(ms) {
  if (!(typeof ms === 'number' && Number.isFinite(ms)) || ms < 0) return '—';
  const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return h ? globalThis.SpaceHuntI18n.t("m0819",{p0:(h),p1:(m)}) : m ? globalThis.SpaceHuntI18n.t("m0820",{p0:(m),p1:(ss)}) : globalThis.SpaceHuntI18n.t("m0821",{p0:(ss)});
}
export function fmtTime(t, withDate = true) {
  if (!(typeof t === 'number' && Number.isFinite(t))) return '—';
  try { return new Date(t).toLocaleString(globalThis.SpaceHuntI18n.localeTag(), { timeZone: 'Europe/Kyiv', ...(withDate ? { day: '2-digit', month: '2-digit' } : {}), hour: '2-digit', minute: '2-digit' }); } catch (_) { return new Date(t).toISOString(); }
}
export const shortAddr = a => typeof a === 'string' && a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : String(a || '—');
export const reasonLabel = (c, info) => (info && info[c]) || REASON_LABELS[c] || (String(c || '').startsWith('legacy-') ? globalThis.SpaceHuntI18n.t("m1508",{p0:(String(c).slice(7))}) : String(c || '—'));
export const whoLabel = (address, name) => String(address || '').startsWith('guest:') ? globalThis.SpaceHuntI18n.t("m1509",{p0:(String(address).slice(6))}) : (name ? name + ' · ' : '') + shortAddr(address);
export const riskLevel = r => r >= 12 ? 'high' : r >= 6 ? 'watch' : 'low';

// Line chart geometry: nulls break the line (missing ≠ zero). Returns SVG path strings in a w×h box.
export function chartModel(points, keys, { w = 600, h = 150, pad = 6 } = {}) {
  const pts = Array.isArray(points) ? points.filter(p => p && typeof p.t === 'number') : [];
  let min = Infinity, max = -Infinity;
  for (const p of pts) for (const k of keys) { const v = p[k]; if (typeof v === 'number' && Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; } }
  if (!pts.length || min === Infinity) return { empty: true, paths: {}, min: null, max: null, t0: null, t1: null };
  if (min > 0) min = 0;
  if (max === min) max = min + 1;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t, span = Math.max(1, t1 - t0);
  const x = t => pad + (pts.length === 1 ? (w - 2 * pad) / 2 : (t - t0) / span * (w - 2 * pad));
  const y = v => h - pad - (v - min) / (max - min) * (h - 2 * pad);
  const paths = {};
  for (const k of keys) {
    let d = '', pen = false;
    for (const p of pts) {
      const v = p[k];
      if (typeof v === 'number' && Number.isFinite(v)) { d += (pen ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; }
      else pen = false;
    }
    paths[k] = d;
  }
  return { empty: false, paths, min, max, t0, t1 };
}
// Stacked bars: [{label, values:{k:v}}] → rects in w×h box.
export function barModel(rows, keys, { w = 600, h = 150, gap = 2 } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const tot = list.map(r => keys.reduce((a, k) => a + (Number.isFinite(r.values?.[k]) ? Math.max(0, r.values[k]) : 0), 0));
  const max = Math.max(0, ...tot);
  if (!list.length || max <= 0) return { empty: true, rects: [], max: 0 };
  const bw = w / list.length, rects = [];
  list.forEach((r, i) => {
    let acc = 0;
    for (const k of keys) {
      const v = Number.isFinite(r.values?.[k]) ? Math.max(0, r.values[k]) : 0; if (!v) continue;
      const hh = v / max * h; rects.push({ key: k, i, x: i * bw + gap / 2, y: h - acc - hh, w: Math.max(1, bw - gap), h: hh, v, label: r.label }); acc += hh;
    }
  });
  return { empty: false, rects, max };
}

// ---------- DOM helpers (textContent only) ----------
function mk(doc, tag, props = {}, kids = []) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = props['data-user-content']?String(v):globalThis.SpaceHuntI18n.localizeText(v);
    else if (k === 'cls') e.className = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.appendChild(c);
  return e;
}
function svg(doc, tag, attrs = {}, kids = []) {
  const e = doc.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, String(v));
  for (const c of kids) if (c) e.appendChild(c);
  return e;
}
const icon = (doc, id) => svg(doc, 'svg', { class: 'ico', 'aria-hidden': 'true', focusable: 'false' }, [svg(doc, 'use', { href: '#' + id })]);
const clear = e => { while (e.firstChild) e.removeChild(e.firstChild); };

function lineChart(doc, { title, unit, points, series, note }) {
  const m = chartModel(points, series.map(s => s.key));
  const fig = mk(doc, 'figure', { cls: 'saChart' });
  fig.appendChild(mk(doc, 'figcaption', {}, [mk(doc, 'b', { text: title }), mk(doc, 'span', { cls: 'dim', text: unit ? ' · ' + unit : '' }), note ? mk(doc, 'span', { cls: 'saNote', text: ' ' + note }) : null]));
  if (m.empty) { fig.appendChild(mk(doc, 'p', { cls: 'saEmpty dim', text: globalThis.SpaceHuntI18n.t("m0824") })); return fig; }
  const g = svg(doc, 'svg', { viewBox: '0 0 600 150', preserveAspectRatio: 'none', role: 'img', 'aria-label': globalThis.SpaceHuntI18n.t("m0825",{p0:(title),p1:(fmtNum(m.min, 1)),p2:(fmtNum(m.max, 1)),p3:(unit || '')}).trim(), class: 'saSvg' });
  for (const f of [0.25, 0.5, 0.75]) g.appendChild(svg(doc, 'line', { x1: 0, x2: 600, y1: 150 * f, y2: 150 * f, class: 'saGrid' }));
  series.forEach((s, i) => { if (m.paths[s.key]) g.appendChild(svg(doc, 'path', { d: m.paths[s.key], class: 'saLine saC' + (s.c ?? i) })); });
  fig.appendChild(mk(doc, 'div', { cls: 'saPlot' }, [mk(doc, 'span', { cls: 'saAxis saMax', text: fmtNum(m.max, 1) }), g, mk(doc, 'span', { cls: 'saAxis saMin', text: fmtNum(m.min, 1) })]));
  fig.appendChild(mk(doc, 'div', { cls: 'saXAxis dim' }, [mk(doc, 'span', { text: fmtTime(m.t0) }), mk(doc, 'span', { text: globalThis.SpaceHuntI18n.t("m0826") }), mk(doc, 'span', { text: fmtTime(m.t1) })]));
  fig.appendChild(legend(doc, series));
  return fig;
}
function barChart(doc, { title, unit, rows, series, note }) {
  const m = barModel(rows, series.map(s => s.key));
  const fig = mk(doc, 'figure', { cls: 'saChart' });
  fig.appendChild(mk(doc, 'figcaption', {}, [mk(doc, 'b', { text: title }), mk(doc, 'span', { cls: 'dim', text: unit ? ' · ' + unit : '' }), note ? mk(doc, 'span', { cls: 'saNote', text: ' ' + note }) : null]));
  if (m.empty) { fig.appendChild(mk(doc, 'p', { cls: 'saEmpty dim', text: globalThis.SpaceHuntI18n.t("m0827") })); return fig; }
  const g = svg(doc, 'svg', { viewBox: '0 0 600 150', preserveAspectRatio: 'none', role: 'img', 'aria-label': globalThis.SpaceHuntI18n.t("m0828",{p0:(title),p1:(fmtNum(m.max, 1)),p2:(unit || '')}).trim(), class: 'saSvg' });
  for (const r of m.rects) {
    const s = series.find(x => x.key === r.key), idx = series.indexOf(s);
    g.appendChild(svg(doc, 'rect', { x: r.x.toFixed(1), y: r.y.toFixed(1), width: r.w.toFixed(1), height: r.h.toFixed(1), class: 'saBar saF' + (s.c ?? idx) }, [svg(doc, 'title', {})]));
    g.lastChild.firstChild.textContent = `${r.label}: ${s.label} ${fmtNum(r.v, 1)} ${unit || ''}`.trim();
  }
  fig.appendChild(mk(doc, 'div', { cls: 'saPlot' }, [mk(doc, 'span', { cls: 'saAxis saMax', text: fmtNum(m.max, 1) }), g, mk(doc, 'span', { cls: 'saAxis saMin', text: '0' })]));
  fig.appendChild(mk(doc, 'div', { cls: 'saXAxis dim' }, [mk(doc, 'span', { text: rows[0].label }), mk(doc, 'span', { text: rows[rows.length - 1].label })]));
  fig.appendChild(legend(doc, series));
  return fig;
}
function legend(doc, series) { return mk(doc, 'div', { cls: 'saLegend' }, series.map((s, i) => mk(doc, 'span', {}, [mk(doc, 'i', { cls: 'saSw saF' + (s.c ?? i), 'aria-hidden': 'true' }), mk(doc, 'span', { text: s.label })]))); }
function cards(doc, items) { return mk(doc, 'div', { cls: 'saCards' }, items.map(([k, v, sub, cls]) => mk(doc, 'div', { cls: 'saCard' + (cls ? ' ' + cls : '') }, [mk(doc, 'span', { cls: 'saK dim', text: k }), mk(doc, 'b', { cls: 'saV', text: v }), sub ? mk(doc, 'small', { cls: 'dim', text: sub }) : null]))); }
// minWidth: tables wider than the panel scroll horizontally (cue + hint); nowrap: column indexes that must not break (IDs, times).
function table(doc, head, rows, { caption, onRow, minWidth = 0, nowrap = [], rowCls = null, userContent = [] } = {}) {
  const t = mk(doc, 'table', { cls: 'saTable' + (minWidth ? ' saWide' : '') });
  if (minWidth) t.style.minWidth = minWidth + 'px';
  if (caption) t.appendChild(mk(doc, 'caption', { text: caption }));
  t.appendChild(mk(doc, 'thead', {}, [mk(doc, 'tr', {}, head.map((h, j) => mk(doc, 'th', { scope: 'col', cls: nowrap.includes(j) ? 'saNw' : null, text: h })))]));
  const tb = mk(doc, 'tbody');
  rows.forEach((r, i) => {
    const tr = mk(doc, 'tr', onRow ? { tabindex: '0', cls: 'saRowLink', 'aria-label': globalThis.SpaceHuntI18n.t("m1510",{p0:(String(r[0]))}) } : {});
    r.forEach((c, j) => {
      const node = c && typeof c === 'object' && c.nodeType === 1;
      const td = node
        ? mk(doc, 'td', { 'data-h': head[j], cls: (nowrap.includes(j) ? 'saNw' : '') + (c.classList && (c.classList.contains('saAck') || c.classList.contains('saSuspectAck')) ? ' saAckCell' : '') })
        : mk(doc, 'td', { 'data-h': head[j], cls: nowrap.includes(j) ? 'saNw' : null, text: c == null || c === '' ? '—' : c, 'data-user-content': userContent.includes(j) || null });
      if (node) td.appendChild(c);
      tr.appendChild(td);
    });
    if (rowCls) { const c = rowCls(i); if (c) tr.className = (tr.className ? tr.className + ' ' : '') + c; }   // t1449u
    if (onRow) { tr.addEventListener('click', () => onRow(i)); tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault?.(); onRow(i); } }); }
    tb.appendChild(tr);
  });
  t.appendChild(tb);
  const hint = mk(doc, 'p', { cls: 'saScrollHint', 'aria-hidden': 'true', text: globalThis.SpaceHuntI18n.t("m0830") });
  hint.hidden = true;
  const wrap = mk(doc, 'div', { cls: 'saTableWrap', tabindex: minWidth ? '0' : null, role: minWidth ? 'region' : null, 'aria-label': minWidth ? globalThis.SpaceHuntI18n.t("m1511",{p0:(caption || globalThis.SpaceHuntI18n.t("m0831"))}) : null }, [t]);
  const box = mk(doc, 'div', { cls: 'saTableBox' }, [hint, wrap]);
  const check = () => { try { hint.hidden = !(wrap.scrollWidth > wrap.clientWidth + 2); } catch (_) {} };
  if (minWidth && typeof requestAnimationFrame === 'function') requestAnimationFrame(check);
  box._check = check;
  return box;
}
const section = (doc, title, kids, iconId,userContent=false) => mk(doc, 'section', { cls: 'saSec' }, [mk(doc, 'h3', {}, [iconId ? icon(doc, iconId) : null, mk(doc, 'span', { text: title, 'data-user-content':userContent })]), ...kids]);

// t2802 item 6: default staff token = the sh-session bearer held by sh-xaman-qr.js (via sh-boot)
function sessionBearer() { try { const p = globalThis.SHBoot && globalThis.SHBoot.state && globalThis.SHBoot.state.pkce; return p && p.bearer ? p.bearer() : null; } catch (_) { return null; } }
// ---------- t2803: Cluster section (read-only) ----------
// Sources: same-origin /cluster/status.json (worker), the answering node's /health, /api/fair-play (node), rshunt balances from public Xahau RPC.
// adaptClusterStats is the ONE place that reads their fields; anything missing becomes null and renders as '—' (field names: node package zr/zs /health).
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
const str = v => (typeof v === 'string' && v) ? v : null;
const arr = v => Array.isArray(v) ? v : [];
const shortWhy = v => { const s = str(v); return s ? s.split('(')[0].trim().slice(0, 32) : null; };
const tms = v => num(v) ?? (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null);   // ms number or date string -> ms
const certOrg = v => { const t = str(v); if (!t) return null; const m = t.match(/(?:^|\n)O=([^\n]+)/) || t.match(/(?:^|\n)CN=([^\n]+)/); return m ? m[1].trim().slice(0, 32) : null; };
export function adaptClusterStats({ status = null, health = null, fair = null, bank = null, served = null } = {}) {
  const st = status && typeof status === 'object' ? status : {}, h = health && typeof health === 'object' ? health : {}, f = fair && typeof fair === 'object' ? fair : {};
  const lead = h.lead || {}, hunt = (h.api && h.api.hunt) || {}, lw = h.leaseWatch || {}, keys = h.nodeKeys || {}, si = h.settingsInfo || {}, tls = h.tls || {};
  const leases = new Map(arr(lw.leases).filter(l => l && str(l.lid)).map(l => [l.lid, l]));
  const nodes = arr(st.nodes).filter(n => n && str(n.id)).map(n => { const l = leases.get(n.lease);
    return { id: n.id, region: str(n.region), role: str(n.role), up: typeof n.up === 'boolean' ? n.up : null, leftH: l ? num(l.leftH) : null }; });
  const dv = arr(st.processes).find(p => p && p.id === 'dailyV') || null, fc = f.cluster || {}, mesh = st.mesh || {};
  const sv = h.survivor;   // top level only (selfheal.survivor is the same object)
  return {
    served: str(served),
    live: nodes.length ? nodes.filter(n => n.up === true).length : num(mesh.online), roster: nodes.length || null, voting: num(mesh.voting), signers: num(mesh.signers),
    leader: num(lead.coordinator) ?? num(hunt.coordinator), leaderOk: typeof lead.leaderOk === 'boolean' ? lead.leaderOk : null, nextLeader: num(lead.gate && lead.gate.nextLeader) ?? num(hunt.nextLeader),
    phase: str(hunt.phase), hunters: num(hunt.hunters), seats: num(hunt.seats), cap: num(hunt.cap), online: num(h.api && h.api.comms && h.api.comms.online), sid: num(hunt.sid),
    keysSeq: num(keys.seq), settingsV: num(si.v) ?? num(h.v), rev: str(si.rev), stage: str(h.api && h.api.parity && h.api.parity.stage),
    minLeftH: num(lw.minLeftH), nodes,
    doomed: Array.isArray(lw.doomedNodes) ? lw.doomedNodes.filter(d => d && typeof d === 'object').map(d => ({ id: num(d.id), why: (str(d.why) || '').slice(0, 80) })) : null,
    tls: h.tls && typeof h.tls === 'object' ? { publicOk: typeof tls.publicOk === 'boolean' ? tls.publicOk : null, issuer: certOrg(tls.issuer), validTo: tms(tls.validTo) } : null,   // this node's own certificate
    bankXah: bank ? num(bank.xah) : null, bankEvr: bank ? num(bank.evr) : null,
    lastV: dv ? { state: str(dv.state), at: tms(dv.at), detail: str(dv.detail) } : null,
    hunts: num(fc.hunts), huntsSince: tms(fc.huntsSince), paidXah: num(fc.paidXah),
    survivor: sv && typeof sv === 'object' ? { on: sv.on === true, since: tms(sv.since), reason: str(sv.reason) } : null,   // zs: {on, since (ms|null), reason: hook-degraded | roster-shrunk | disabled | null}; absent -> no card
  };
}
// t2805-v2 C2: does this node's analytics section carry hunt results? Field reads of the analytics sections live here too (single owner).
// -> { rounds, recorded }: rounds = rounds this section lists; recorded = any of joins / hunters / loot / tickets / payouts is non-zero.
const n0 = v => (typeof v === 'number' && Number.isFinite(v)) ? v : 0;
const sumObj = o => (o && typeof o === 'object') ? Object.values(o).reduce((a, v) => a + n0(v), 0) : n0(o);
export function adaptHuntResults(d) {
  if (!d || typeof d !== 'object') return { rounds: 0, recorded: false };
  let rounds = 0, c = 0;
  if (d.section === 'rounds') {
    const list = arr(d.rounds), sm = d.summary || {};
    rounds = num(d.total) ?? list.length;
    c += n0(sm.joins) + sumObj(sm.loot);
    for (const r of list) if (r && typeof r === 'object') c += n0(r.joins) + n0(r.hunters) + n0(r.peakHunters) + sumObj(r.loot) + n0(r.tickets) + sumObj(r.payouts);
  } else if (d.section === 'overview') {
    const t = d.totals || {}; rounds = n0(t.rounds); c += n0(t.joins);
  } else if (d.section === 'wallets') {
    const list = arr(d.wallets); rounds = num(d.total) ?? list.length;
    for (const w of list) if (w && typeof w === 'object') c += n0(w.sessions) + n0(w.collected) + n0(w.unloaded) + n0(w.lost) + n0(w.tickets) + n0(w.payouts);
  }
  return { rounds, recorded: c > 0 };
}
export function huntResultsNotRecorded(d) { const h = adaptHuntResults(d); return h.rounds > 0 && !h.recorded; }
async function getJson(fetcher, url, init = {}, ms = 4000) {   // init is passed as given: the cross-origin /health call sends no credentials, headers or cache option (node CORS: origin spacehunt.space only)
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null, t = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
  try { const r = await fetcher(url, { ...init, signal: ctrl ? ctrl.signal : undefined }); return r && r.ok ? await r.json() : null; } catch (_) { return null; } finally { if (t) clearTimeout(t); }
}
// rshunt XAH + EVR, read-only (account_info / account_lines), first RPC that answers.
export async function readBank(fetcher, { rpcs = XAHAU_RPCS, account = ANCHOR_ACCOUNT, ms = ANCHOR_TIMEOUT_MS } = {}) {
  const rpc = async (method, params) => { for (const u of rpcs) { const j = await getJson(fetcher, u, { method: 'POST', cache: 'no-store', credentials: 'omit', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }) }, ms); if (j && j.result && j.result.status === 'success') return j.result; } return null; };
  const [info, lines] = await Promise.all([rpc('account_info', { account, ledger_index: 'validated' }), rpc('account_lines', { account, ledger_index: 'validated' })]);
  const drops = info && info.account_data ? Number(info.account_data.Balance) : NaN, evr = lines ? arr(lines.lines).find(l => l && l.currency === 'EVR') : null;
  return { xah: Number.isFinite(drops) ? drops / 1e6 : null, evr: evr && Number.isFinite(Number(evr.balance)) ? Number(evr.balance) : null };
}
export async function fetchClusterStats({ fetcher, healthBase = null, served = null } = {}) {
  const [status, health, fair, bank] = await Promise.all([
    getJson(fetcher, '/cluster/status.json', { cache: 'no-store', credentials: 'same-origin' }),
    healthBase ? getJson(fetcher, healthBase + '/health', { credentials: 'omit' }) : null,
    getJson(fetcher, '/api/fair-play', { cache: 'no-store', credentials: 'same-origin' }),
    readBank(fetcher).catch(() => null),
  ]);
  return adaptClusterStats({ status, health, fair, bank, served });
}
// The node that answered a node-routed fetch (sh-boot shim: r.url = node base + path) -> its discovery id; never a hostname on screen.
function servedNode(url) {
  try { const o = new URL(url).origin; const n = ((globalThis.SHBoot && globalThis.SHBoot.state && globalThis.SHBoot.state.nodes) || []).find(x => x && x.base && new URL(x.base).origin === o);
    return n ? { id: n.id != null ? String(n.id) : null, base: n.base } : null; } catch (_) { return null; }
}
function firstNodeBase() { try { const n = ((globalThis.SHBoot && globalThis.SHBoot.state && globalThis.SHBoot.state.nodes) || []).find(x => x && x.base); return n ? n.base : null; } catch (_) { return null; } }
const T = (k, p) => globalThis.SpaceHuntI18n.t(k, p);
const dash = v => v == null ? '—' : String(v);
const SV_REASONS = new Set(['hook-degraded', 'roster-shrunk', 'disabled']);
const svReason = r => r == null ? '' : SV_REASONS.has(r) ? T('cstat.sv.' + r) : r.slice(0, 40);
export function clusterSection(doc, c) {
  const nodeCell = id => id == null ? '—' : '#' + id;
  const kids = [cards(doc, [
    [T('cstat.live'), c.live == null ? '—' : fmtNum(c.live) + ' / ' + (c.roster == null ? '—' : fmtNum(c.roster)), T('cstat.voting', { p0: fmtNum(c.voting), p1: fmtNum(c.signers) }), c.live != null && c.roster != null && c.live < c.roster ? 'saWarn' : ''],
    [T('cstat.leader'), nodeCell(c.leader), T('cstat.next', { p0: nodeCell(c.nextLeader) }), c.leaderOk === false ? 'saBad' : ''],
    [T('cstat.hunt'), dash(c.phase), T('cstat.seats', { p0: fmtNum(c.hunters), p1: fmtNum(c.seats), p2: fmtNum(c.cap), p3: fmtNum(c.online) })],
    [T('cstat.keys'), fmtNum(c.keysSeq), T('cstat.settings', { p0: fmtNum(c.settingsV), p1: dash(c.rev), p2: dash(c.stage) })],
    [T('cstat.lease'), c.minLeftH == null ? '—' : fmtNum(c.minLeftH, 1) + ' h', T('cstat.leaseSub'), c.minLeftH != null && c.minLeftH < 10 ? 'saWarn' : ''],
    [T('cstat.tls'), !c.tls || c.tls.publicOk == null ? '—' : c.tls.publicOk ? T('cstat.tlsOk') : T('cstat.tlsBad'), c.tls ? dash(c.tls.issuer) + ' · ' + T('cstat.tlsUntil', { p0: c.tls.validTo == null ? '—' : fmtTime(c.tls.validTo) }) : T('cstat.tlsSub'), c.tls && c.tls.publicOk === false ? 'saBad' : ''],
    [T('cstat.doomed'), c.doomed ? fmtNum(c.doomed.length) : '—', T('cstat.doomedSub'), c.doomed && c.doomed.length ? 'saWarn' : ''],
    [T('cstat.bank'), (c.bankXah == null ? '—' : fmtNum(c.bankXah, 2)) + ' XAH', (c.bankEvr == null ? '—' : fmtNum(c.bankEvr, 2)) + ' EVR · ' + T('cstat.bankSub')],
    [T('cstat.lastV'), c.lastV ? dash(c.lastV.state) : '—', c.lastV ? (c.lastV.at == null ? '—' : fmtTime(c.lastV.at)) : '—', c.lastV && c.lastV.state && c.lastV.state !== 'ok' ? 'saWarn' : ''],
    [T('cstat.hunts'), fmtNum(c.hunts), T('cstat.huntsSub', { p0: c.huntsSince == null ? '—' : fmtTime(c.huntsSince), p1: fmtNum(c.paidXah, 2) })],
    c.survivor ? [T('cstat.survivor'), c.survivor.on ? T('cstat.on') : T('cstat.off'), (c.survivor.since == null ? '—' : fmtTime(c.survivor.since)) + (c.survivor.reason ? ' · ' + svReason(c.survivor.reason) : ''), c.survivor.on ? 'saWarn' : ''] : null,
  ].filter(Boolean))];
  if (c.doomed && c.doomed.length) kids.push(table(doc, [T('cstat.node'), T('cstat.why')], c.doomed.map(d => [nodeCell(d.id), d.why || '—']), { caption: T('cstat.doomedCap'), userContent: [0, 1] }));
  if (c.nodes.length) kids.push(table(doc, [T('cstat.node'), T('cstat.region'), T('cstat.role'), T('cstat.up'), T('cstat.leftH')],
    c.nodes.map(n => [n.id, dash(n.region), dash(n.role), n.up == null ? '—' : (n.up ? '✓' : '✗'), n.leftH == null ? '—' : fmtNum(n.leftH, 1)]), { caption: T('cstat.nodesCap'), userContent: [0] }));
  kids.push(mk(doc, 'p', { cls: 'saNote', text: T('cstat.note', { p0: dash(c.served) }) }));
  return section(doc, T('cstat.title'), kids, 'i-hunter');
}
// ---------- controller ----------
export function createServerAnalyticsUI({
  doc = globalThis.document, getAuth, fetcher = (...a) => globalThis.fetch(...a), mount = null, host = null, getToken = sessionBearer,
  onOpen = null, onClose = null, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = id => clearTimeout(id), refreshMs = REFRESH_MS,
} = {}) {
  const st = { req: 0, gen: 0, key: '', capable: false, reviewAck: false, hideReviewed: false, lastSuspicious: null, open: false, tab: 'overview', period: '24h', filters: {}, detail: null, wallet: null, timer: null, ctrl: null, loading: false, eventsMore: [] };
  const mountEl = mount || doc.querySelector('#mainMenu .items');
  const btn = mk(doc, 'button', { id: 'mmServerAnalytics', type: 'button', cls: 'mmLobby saOpenBtn', hidden: true, 'aria-haspopup': 'dialog' }, [icon(doc, 'i-stats'), mk(doc, 'span', { text: BUTTON_LABEL })]);
  btn.style.display = 'none';
  if (mountEl) mountEl.appendChild(btn);
  // modal
  const status = mk(doc, 'p', { cls: 'saStatus dim', role: 'status', 'aria-live': 'polite' });
  const sub = mk(doc, 'p', { cls: 'saSub dim' });
  const tabs = mk(doc, 'div', { cls: 'saTabs', role: 'tablist', 'aria-label': globalThis.SpaceHuntI18n.t("m0833") });
  const filters = mk(doc, 'div', { cls: 'saFilters' });
  const body = mk(doc, 'div', { cls: 'saBody', role: 'tabpanel', id: 'saPanel', tabindex: '0' });
  const refreshBtn = mk(doc, 'button', { type: 'button', id: 'saRefresh' }, [icon(doc, 'i-retry'), mk(doc, 'span', { text: " "+globalThis.SpaceHuntI18n.t("m0192") })]);
  const closeBtn = mk(doc, 'button', { type: 'button', id: 'saClose' }, [icon(doc, 'i-back'), mk(doc, 'span', { text: " "+globalThis.SpaceHuntI18n.t("m0682") })]);
  const box = mk(doc, 'div', { id: 'saBox', cls: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'saTitle' }, [mk(doc, 'div', { cls: 'box' }, [
    mk(doc, 'h2', { id: 'saTitle' }, [icon(doc, 'i-stats'), mk(doc, 'span', { text: BUTTON_LABEL })]),
    sub, tabs, filters, status, body,
    mk(doc, 'div', { cls: 'saActions' }, [refreshBtn, closeBtn]),
  ])]);
  box.style.display = 'none';
  (host || doc.body).appendChild(box);
  const tabBtns = new Map();
  for (const [id, label] of TABS) {
    const b = mk(doc, 'button', { type: 'button', role: 'tab', id: 'saTab-' + id, 'aria-controls': 'saPanel', 'aria-selected': 'false', text: label });
    b.addEventListener('click', () => selectTab(id));
    tabBtns.set(id, b); tabs.appendChild(b);
  }
  // Switching tabs drops drill-down/filters and wipes the old panel at once (no stale content under a new tab).
  function selectTab(id) {
    st.tab = id; st.detail = null; st.wallet = null; st.filters = {}; st.eventsMore = [];
    clear(body); clear(filters); renderTabs(); load();
  }
  btn.addEventListener('click', () => open());
  closeBtn.addEventListener('click', () => close());
  refreshBtn.addEventListener('click', () => load());
  box.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  const authNow = () => { let a = null; try { a = getAuth && getAuth(); } catch (_) {} return a && typeof a.address === 'string' && typeof a.sid === 'string' && a.sid && !a.sid.startsWith('ended-') ? a : null; };
  const keyOf = a => a ? a.address + '|' + a.sid : '';
  // t2802 item 6: staff auth = the player's sh-session token (CONTRACTS §6: Authorization Bearer; replaces x-hunt-address/x-hunt-sid)
  const authHdr = (extra = {}) => { let t = null; try { t = getToken(); } catch (_) {} return t ? { ...extra, authorization: 'Bearer ' + t } : { ...extra }; };
  const setBtn = on => { st.capable = on; btn.hidden = !on; btn.style.display = on ? '' : 'none'; };
  function stopTimer() { if (st.timer != null) clearTimer(st.timer); st.timer = null; }
  function abort() { try { st.ctrl && st.ctrl.abort(); } catch (_) {} st.ctrl = null; }
  // Wipes every rendered datum. Called on logout / revoke / account switch / 401 / 403.
  function reset(why = '') {
    st.gen++; stopTimer(); abort(); setBtn(false); st.reviewAck = false;
    marks = {}; marksLoaded = false; marksSource = 'local'; st.hideReviewed = false; st.lastSuspicious = null;
    st.open = false; st.detail = null; st.wallet = null; st.filters = {}; st.tab = 'overview'; st.eventsMore = [];
    box.style.display = 'none'; clear(body); clear(filters); clear(sub); status.textContent = why ? String(why) : '';
  }
  async function call(path, a, gen) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null; abort(); st.ctrl = ctrl;
    const r = await fetcher(path, { method: 'GET', cache: 'no-store', credentials: 'same-origin', signal: ctrl ? ctrl.signal : undefined, headers: authHdr() });
    if (gen !== st.gen || keyOf(authNow()) !== keyOf(a)) return { stale: true };
    if (r.status === 401 || r.status === 403) { reset(); return { denied: r.status }; }
    if (r.status === 429) return { rate: true };
    if (!r.ok) return { error: r.status };
    const j = await r.json();
    if (gen !== st.gen || keyOf(authNow()) !== keyOf(a)) return { stale: true };
    return { data: j, node: servedNode(r.url) };   // t2803: which node answered
  }
  // t1568u: acknowledgement only — does not refund or move money
  async function setReviewAck(hash, reviewed, inp) {
    const a = authNow(); if (!a) return;
    const prev = !reviewed;
    try {
      const r = await fetcher('/api/admin-analytics/review-ack', {
        method: 'POST', cache: 'no-store', credentials: 'same-origin',
        headers: authHdr({ 'content-type': 'application/json' }),
        body: JSON.stringify({ hash, reviewed: !!reviewed }),
      });
      if (r.status === 401 || r.status === 403) { reset(); return; }
      let j = {}; try { j = await r.json(); } catch { j = {}; }
      if (!r.ok || !j.ok) {
        if (inp) inp.checked = prev;
        status.textContent = globalThis.SpaceHuntI18n.t('review.ackFail');
        return;
      }
      load();
    } catch (_) {
      if (inp) inp.checked = prev;
      status.textContent = globalThis.SpaceHuntI18n.t('review.ackFail');
    }
  }
  function reviewAckCell(x) {
    if (!st.reviewAck) return '';
    const flag = x && (x.status === 'held' || x.status === 'unmatched');
    if (!flag) return '';
    const inp = mk(doc, 'input', {
      type: 'checkbox', cls: 'saAck',
      'aria-label': globalThis.SpaceHuntI18n.t('review.ackAria'),
    });
    inp.checked = !!x.reviewed;
    inp.addEventListener('click', ev => ev.stopPropagation());
    inp.addEventListener('change', () => setReviewAck(x.hash, inp.checked, inp));
    return inp;
  }
  const reviewFlag = x => !!(x && (x.status === 'held' || x.status === 'unmatched') && !x.reviewed);


  // t1631u: reviewed marks for Suspicious cases (key = wallet + lastSeen).
  // Server endpoint is used when live; until the next space-hunt restart it 404/405s and we keep marks in localStorage.
  const SR_LS = 'hunt.suspectReview.v1';
  let marks = {}, marksSource = 'local', marksLoaded = false;
  const caseKey = (address, lastSeen) => String(address || '') + '|' + String(lastSeen);
  const markOf = s => (s && marks[caseKey(s.address, s.lastSeen)]) || null;
  function lsRead() {
    try {
      const s = JSON.parse(localStorage.getItem(SR_LS) || 'null');
      if (s && s.v === 1 && s.items && typeof s.items === 'object' && !Array.isArray(s.items)) return s.items;
    } catch (_) {}
    return {};
  }
  function lsWrite(items) {
    try { localStorage.setItem(SR_LS, JSON.stringify({ v: 1, items })); } catch (_) {}
  }
  async function loadMarks() {
    const a = authNow();
    if (!a) { marks = {}; marksLoaded = true; marksSource = 'local'; return; }
    try {
      const r = await fetcher('/api/admin-analytics/suspect-review', {
        method: 'GET', cache: 'no-store', credentials: 'same-origin',
        headers: authHdr(),
      });
      if (r.status === 404 || r.status === 405) { marksSource = 'local'; marks = lsRead(); marksLoaded = true; return; }
      if (r.status === 401 || r.status === 403) { reset(); marksLoaded = true; return; }
      if (!r.ok) { marksSource = 'local'; marks = lsRead(); marksLoaded = true; return; }
      const j = await r.json();
      if (j && j.ok && j.items && typeof j.items === 'object') { marksSource = 'server'; marks = j.items; marksLoaded = true; return; }
    } catch (_) {}
    marksSource = 'local'; marks = lsRead(); marksLoaded = true;
  }
  async function ensureMarks() { if (!marksLoaded) await loadMarks(); }
  async function setSuspectMark(address, lastSeen, reviewed) {
    const key = caseKey(address, lastSeen);
    const prev = marks[key] || null;
    if (reviewed) marks[key] = { address, lastSeen, at: Date.now() };
    else delete marks[key];
    const revert = () => { if (prev) marks[key] = prev; else delete marks[key]; };
    if (marksSource !== 'server') { lsWrite(marks); return true; }
    const a = authNow(); if (!a) { revert(); return false; }
    try {
      const r = await fetcher('/api/admin-analytics/suspect-review', {
        method: 'POST', cache: 'no-store', credentials: 'same-origin',
        headers: authHdr({ 'content-type': 'application/json' }),
        body: JSON.stringify({ address, lastSeen, reviewed: !!reviewed }),
      });
      if (r.status === 404 || r.status === 405) { marksSource = 'local'; lsWrite(marks); return true; }
      if (r.status === 401 || r.status === 403) { reset(); return false; }
      let j = {}; try { j = await r.json(); } catch (_) {}
      if (!r.ok || !j.ok) { revert(); return false; }
      if (reviewed) marks[key] = { address, lastSeen, at: j.at || Date.now() };
      else delete marks[key];
      return true;
    } catch (_) { revert(); return false; }
  }
  function suspectAckCell(s) {
    const wrap = mk(doc, 'div', { cls: 'saSuspectAck' });
    const inp = mk(doc, 'input', { type: 'checkbox', cls: 'saAck', 'aria-label': globalThis.SpaceHuntI18n.t('suspectReview.ackAria') });
    const m = markOf(s);
    inp.checked = !!m;
    const stop = ev => ev.stopPropagation();
    wrap.addEventListener('click', stop);
    wrap.addEventListener('pointerdown', stop);
    wrap.addEventListener('keydown', stop);
    inp.addEventListener('click', stop);
    inp.addEventListener('pointerdown', stop);
    inp.addEventListener('keydown', stop);
    inp.addEventListener('change', async () => {
      const ok = await setSuspectMark(s.address, s.lastSeen, inp.checked);
      if (!ok) {
        inp.checked = !inp.checked;
        status.textContent = globalThis.SpaceHuntI18n.t('suspectReview.fail');
        return;
      }
      if (st.lastSuspicious) { clear(body); suspicious(st.lastSuspicious); }
    });
    wrap.appendChild(inp);
    if (m && m.at) wrap.appendChild(mk(doc, 'span', { cls: 'saReviewedAt', text: globalThis.SpaceHuntI18n.t('suspectReview.stamp', { p0: fmtTime(m.at, false) }) }));
    return wrap;
  }

  // Call on every auth change (sign-in, revoke, sign-out, account switch) and from the existing 2 s session check.
  async function syncAuth() {
    const a = authNow(), k = keyOf(a);
    // t1629u: if reset() hid the button but left st.key set (onAuthSigned does reset then syncAuth),
    // the old early-return skipped the capability re-check and the admin button stayed gone.
    if (k === st.key && st.capable) return true;
    if (k === st.key && !k) return false;
    const same = k === st.key;
    if (!same) { st.key = k; reset(); }
    if (!a || !ANALYTICS_ADMIN_HINT.includes(a.address)) { setBtn(false); return false; }
    if (same && st.ctrl) return st.capable;   // capability fetch already in flight
    const gen = st.gen;
    try { const r = await call('/api/admin-analytics/capability', a, gen); if (r.data && r.data.analytics === true && gen === st.gen) { setBtn(true); st.reviewAck = !!r.data.reviewAck; } }
    catch (_) { /* network: stay hidden */ }
    return st.capable;
  }
  function open() {
    if (!st.capable || !authNow()) return;
    st.open = true; box.style.display = 'flex';
    if (onOpen) { try { onOpen(); } catch (_) {} } else { const mm = doc.getElementById('mainMenu'); if (mm) mm.style.display = 'none'; }
    renderTabs(); load();
    try { tabBtns.get(st.tab).focus(); } catch (_) {}
  }
  function close() {
    stopTimer(); abort(); st.req++; st.open = false; st.detail = null; st.wallet = null; box.style.display = 'none'; clear(body);
    if (onClose) { try { onClose(); } catch (_) {} } else { const mm = doc.getElementById('mainMenu'); if (mm && authNow()) mm.style.display = 'flex'; }
  }
  // For the host's hideMenus(): hide without calling onClose (no menu re-open loop), stop refresh, drop rendered data.
  function hide() { stopTimer(); abort(); st.req++; st.open = false; st.detail = null; st.wallet = null; box.style.display = 'none'; clear(body); }
  function renderTabs() {
    for (const [id, b] of tabBtns) { b.setAttribute('aria-selected', id === st.tab ? 'true' : 'false'); b.setAttribute('tabindex', id === st.tab ? '0' : '-1'); b.className = id === st.tab ? 'on' : ''; }
    body.setAttribute('aria-labelledby', 'saTab-' + st.tab); body.setAttribute('data-view', st.wallet ? 'wallet' : (st.detail ? 'suspect' : st.tab));
  }
  function viewSection() { return st.wallet ? 'wallet' : (st.detail ? 'suspect' : st.tab); }
  function qs() {
    const p = [['section', viewSection()], ['period', st.period]];
    if (st.wallet) p.push(['address', st.wallet]);
    else if (st.detail) p.push(['address', st.detail]);
    for (const [k, v] of Object.entries(st.filters)) if (v !== '' && v != null) p.push([k, String(v)]);
    return '/api/admin-analytics/data?' + p.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v).slice(0, 96))).join('&');   // t2802: node keys take <= 96 chars
  }
  async function load(append = false) {
    const a = authNow(); if (!st.open || !a) return;
    stopTimer(); const gen = st.gen, req = ++st.req, view = (st.wallet ? 'wallet:' + st.wallet : (st.detail ? 'suspect:' + st.detail : st.tab)); st.loading = true; status.textContent = globalThis.SpaceHuntI18n.t("m0834"); refreshBtn.disabled = true;
    body.setAttribute('aria-busy', 'true');
    let r; try { r = await call(qs(), a, gen); } catch (e) { r = { error: 'network' }; }
    if (gen !== st.gen || !st.open || req !== st.req) return;   // superseded by a newer request/tab/drill-down
    body.setAttribute('aria-busy', 'false'); st.loading = false; refreshBtn.disabled = false;
    if (r.data && r.data.section && r.data.section !== (view.startsWith('wallet:') ? 'wallet' : view.startsWith('suspect:') ? 'suspect' : view)) return;
    if (r.stale || r.denied) return;
    if (r.rate) status.textContent = globalThis.SpaceHuntI18n.t("m0835");
    else if (r.error) status.textContent = globalThis.SpaceHuntI18n.t("m1512",{p0:(String(r.error))});
    else { status.textContent = globalThis.SpaceHuntI18n.t("m1513",{p0:(fmtTime(r.data.generatedAt, false))});
      let data = r.data;
      if (data && data.section === 'wallet') {
        if (!st.filters.before) st.walletLog = data.log || [];
        else st.walletLog = (st.walletLog || []).concat(data.log || []);
        data = { ...data, log: st.walletLog };
      }
      if (data && data.section === 'suspicious') await ensureMarks();   // t1631u
      if (data && data.section === 'overview') {   // t1636u: exclude reviewed cases from suspicion tiles, like held-amount acks
        await ensureMarks();
        try {
          const r2 = await call('/api/admin-analytics/data?section=suspicious&period=' + encodeURIComponent(st.period) + '&limit=500', a, gen);
          if (gen === st.gen && r2 && r2.data && Array.isArray(r2.data.suspects)) data = { ...data, _suspectCases: r2.data.suspects };
        } catch (_) {}
      }
      if (data && typeof data === 'object') data = { ...data, _node: r.node || null };
      render(data, append); }
    if (!doc.hidden) st.timer = setTimer(() => load(), refreshMs);
  }
  // ---------- filters ----------
  function select(label, key, options, value) {
    const s = mk(doc, 'select', { 'aria-label': label });
    for (const [v, t] of options) { const o = mk(doc, 'option', { value: v, text: t }); if (v === (value ?? '')) o.setAttribute('selected', ''); s.appendChild(o); }
    s.value = value ?? '';
    s.addEventListener('change', () => { if (key === 'period') st.period = s.value; else st.filters[key] = s.value; delete st.filters.before; delete st.filters.offset; st.eventsMore = []; load(); });
    return mk(doc, 'label', { cls: 'saF' }, [mk(doc, 'span', { cls: 'dim', text: label }), s]);
  }
  function addrInput() {
    const i = mk(doc, 'input', { type: 'search', inputmode: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '35', placeholder: globalThis.SpaceHuntI18n.t("m0840"), 'aria-label': globalThis.SpaceHuntI18n.t("m0841") });
    i.value = st.filters.address || '';
    i.addEventListener('change', () => { const v = String(i.value || '').trim(); if (v && !R_ADDR.test(v)) { status.textContent = globalThis.SpaceHuntI18n.t("m0842"); return; } st.filters.address = v; delete st.filters.offset; delete st.filters.before; st.eventsMore = []; load(); });
    return mk(doc, 'label', { cls: 'saF saFAddr' }, [mk(doc, 'span', { cls: 'dim', text: globalThis.SpaceHuntI18n.t("m0843") }), i]);
  }
  function renderFilters(d) {
    clear(filters);
    if (st.detail || st.wallet || st.tab === 'changelog' || st.tab === 'wallets') return;
    filters.appendChild(select(globalThis.SpaceHuntI18n.t("m0844"), 'period', PERIOD_LABELS, st.period));
    if (st.tab === 'rounds') { filters.appendChild(select(globalThis.SpaceHuntI18n.t("m0845"), 'session', [['', globalThis.SpaceHuntI18n.t("m0846")], ...(d.sessions || []).map(s => [s, s])], st.filters.session)); filters.appendChild(addrInput()); }
    if (st.tab === 'suspicious') {
      filters.appendChild(select(globalThis.SpaceHuntI18n.t("m0847"), 'reason', [['', globalThis.SpaceHuntI18n.t("m0848")], ...Object.keys(d.reasonCounts || {}).map(c => [c, reasonLabel(c, d.reasonInfo)])], st.filters.reason));
      filters.appendChild(select(globalThis.SpaceHuntI18n.t("m0849"), 'minRisk', [['', globalThis.SpaceHuntI18n.t("m0850")], ['6', globalThis.SpaceHuntI18n.t("m0851")], ['12', globalThis.SpaceHuntI18n.t("m0852")]], st.filters.minRisk));
      filters.appendChild(addrInput());
      const hideSel = mk(doc, 'select', { 'aria-label': globalThis.SpaceHuntI18n.t('suspectReview.hideFilter') });
      for (const [v, lab] of [['', globalThis.SpaceHuntI18n.t('suspectReview.showAll')], ['1', globalThis.SpaceHuntI18n.t('suspectReview.hideYes')]]) {
        const o = mk(doc, 'option', { value: v, text: lab }); if (v === (st.hideReviewed ? '1' : '')) o.setAttribute('selected', ''); hideSel.appendChild(o);
      }
      hideSel.value = st.hideReviewed ? '1' : '';
      hideSel.addEventListener('change', () => { st.hideReviewed = hideSel.value === '1'; if (st.lastSuspicious) { clear(body); suspicious(st.lastSuspicious); } });
      filters.appendChild(mk(doc, 'label', { cls: 'saF' }, [mk(doc, 'span', { cls: 'dim', text: globalThis.SpaceHuntI18n.t('suspectReview.hideFilter') }), hideSel]));
    }
    if (st.tab === 'events') {
      filters.appendChild(select(globalThis.SpaceHuntI18n.t("m0853"), 'level', [['', globalThis.SpaceHuntI18n.t("m0854")], ['error', globalThis.SpaceHuntI18n.t("m0855")], ['warn', globalThis.SpaceHuntI18n.t("m0856")], ['info', globalThis.SpaceHuntI18n.t("m0857")]], st.filters.level));
      filters.appendChild(select(globalThis.SpaceHuntI18n.t("m0858"), 'kind', [['', globalThis.SpaceHuntI18n.t("m0859")], ...Object.keys(d.kinds || {}).sort().map(k => [k, k])], st.filters.kind));
      filters.appendChild(addrInput());
    }
  }
  // t2805-v2 C2: rounds exist but every hunt counter is 0 -> say so; rows stay visible.
  function notRecordedNote(d) { if (huntResultsNotRecorded(d)) body.appendChild(mk(doc, 'p', { cls: 'saNote saNotRecorded', text: T('cstat.notRecorded') })); }
  // ---------- sections ----------
  function render(d, append) {
    clear(sub);
    if (d.section !== 'changelog') sub.appendChild(mk(doc, 'span', { text: globalThis.SpaceHuntI18n.t("m1514",{p0:(fmtTime(d.collectingSince))}) }));
    if (d.label && d.label !== 'live') sub.appendChild(mk(doc, 'b', { cls: 'saSample', text: ' ' + d.label }));
    if (d.partial === true) sub.appendChild(mk(doc, 'b', { cls: 'saSample saPartial', text: ' ' + globalThis.SpaceHuntI18n.t('analytics.partial') }));   // t2802: this node has no logs for part of the section
    renderFilters(d);
    if (!append) clear(body);
    const f = { overview, server, rounds, economy, suspicious, suspect, events, changelog, wallets, wallet }[d.section];
    if (f) f(d, append); else body.appendChild(mk(doc, 'p', { cls: 'dim', text: globalThis.SpaceHuntI18n.t("m0862") }));
    body.setAttribute('data-view', d.section);
  }

  const fmtXahDrops = d => (typeof d === 'number' && Number.isFinite(d)) ? fmtXah(d) : '—';
  const WALLET_SORTS = [['lastAt', globalThis.SpaceHuntI18n.t('wallets.sortLast')], ['unloaded', globalThis.SpaceHuntI18n.t('wallets.sortUnloaded')], ['collected', globalThis.SpaceHuntI18n.t('wallets.sortCollected')], ['sessions', globalThis.SpaceHuntI18n.t('wallets.sortHunts')], ['tickets', globalThis.SpaceHuntI18n.t('wallets.sortTickets')], ['payouts', globalThis.SpaceHuntI18n.t('wallets.sortPayouts')], ['name', globalThis.SpaceHuntI18n.t('wallets.sortName')]];
  const WALLET_KINDS = [['', globalThis.SpaceHuntI18n.t('wallets.filterAll')], ['ticket', globalThis.SpaceHuntI18n.t('wallets.filterTickets')], ['loot', globalThis.SpaceHuntI18n.t('wallets.filterLoot')], ['payout', globalThis.SpaceHuntI18n.t('wallets.filterPayouts')], ['refund', globalThis.SpaceHuntI18n.t('wallets.filterRefunds')], ['join', globalThis.SpaceHuntI18n.t('wallets.filterSessions')], ['signin', globalThis.SpaceHuntI18n.t('wallets.filterSignin')], ['signout', globalThis.SpaceHuntI18n.t('wallets.filterSignout')], ['mint', globalThis.SpaceHuntI18n.t('wallets.filterMint')], ['kill', globalThis.SpaceHuntI18n.t('wallets.filterKills')], ['death', globalThis.SpaceHuntI18n.t('wallets.filterDeaths')], ['hull', globalThis.SpaceHuntI18n.t('wallets.filterHull')], ['dock', globalThis.SpaceHuntI18n.t('wallets.filterDock')], ['combat', globalThis.SpaceHuntI18n.t('wallets.filterCombat')], ['transfer', globalThis.SpaceHuntI18n.t('wallets.filterTransfer')], ['noraven', NR_TXT().filter]];
  // t1449u: sign-ins without a raven licence (dock access denied) — visible marker in the commander Wallets view
  function NR_TXT() { const ru = globalThis.SpaceHuntI18n.locale() === 'ru'; return ru ? { kind: '⚠ Нет лицензии ворона', filter: 'Без лицензии ворона', card: 'Входы без лицензии ворона', sub: 'вход есть, доступа к доку нет', list: n => ' · ⚠ без лицензии ×' + n } : { kind: '⚠ No raven licence', filter: 'No raven licence', card: 'Sign-ins without raven licence', sub: 'signed in, no dock access', list: n => ' · ⚠ no licence ×' + n }; }
  function openWallet(address) { st.wallet = address; st.detail = null; st.filters = {}; st.eventsMore = []; st.walletLog = []; clear(body); clear(filters); renderTabs(); load(); }
  function closeWallet() { st.wallet = null; st.filters = {}; st.eventsMore = []; clear(body); clear(filters); renderTabs(); load(); }
  function wallets(d) {
    notRecordedNote(d);
    const tools = mk(doc, 'div', { cls: 'saTools' });
    const search = mk(doc, 'input', { type: 'search', autocomplete: 'off', spellcheck: 'false', maxlength: '48', placeholder: globalThis.SpaceHuntI18n.t('wallets.search'), 'aria-label': globalThis.SpaceHuntI18n.t('wallets.search') });
    search.value = st.filters.q || '';
    const applyQ = () => { st.filters.q = String(search.value || '').trim(); st.filters.offset = 0; load(); };
    search.addEventListener('change', applyQ);
    search.addEventListener('keydown', e => { if (e.key === 'Enter') applyQ(); });
    tools.appendChild(search);
    tools.appendChild(select(globalThis.SpaceHuntI18n.t('wallets.sort'), 'sort', WALLET_SORTS, st.filters.sort || 'lastAt'));
    tools.appendChild(mk(doc, 'span', { cls: 'dim', text: globalThis.SpaceHuntI18n.t('wallets.count', { p0: fmtNum(d.total) }) }));
    body.appendChild(tools);
    const rows = (d.wallets || []).map(w => [
      (w.name ? w.name + ' · ' : '') + (w.short || shortAddr(w.address)) + (w.noRaven ? NR_TXT().list(fmtNum(w.noRaven)) : ''),
      fmtNum(w.sessions), fmtNum(w.collected), fmtNum(w.unloaded), fmtNum(w.lost),
      w.tickets ? (fmtNum(w.tickets) + ' · ' + fmtXah(w.ticketDrops)) : '—',
      w.payouts ? (fmtNum(w.payouts) + ' · ' + fmtXah(w.payoutDrops)) : '—',
      w.refunds ? (fmtNum(w.refunds) + ' · ' + fmtXah(w.refundDrops)) : '—',
      w.lastAt ? fmtTime(w.lastAt) : '—',
    ]);
    const box = table(doc, [globalThis.SpaceHuntI18n.t('wallets.colHunter'), globalThis.SpaceHuntI18n.t('wallets.colHunts'), globalThis.SpaceHuntI18n.t('wallets.colCollected'), globalThis.SpaceHuntI18n.t('wallets.colUnloaded'), globalThis.SpaceHuntI18n.t('wallets.colLost'), globalThis.SpaceHuntI18n.t('wallets.colTickets'), globalThis.SpaceHuntI18n.t('wallets.colPayouts'), globalThis.SpaceHuntI18n.t('wallets.colRefunds'), globalThis.SpaceHuntI18n.t('wallets.colLast')], rows, {
      caption: globalThis.SpaceHuntI18n.t('wallets.tab'), onRow: i => openWallet((d.wallets || [])[i].address), minWidth: 920, nowrap: [1, 2, 3, 4, 8], rowCls: i => ((d.wallets || [])[i] || {}).noRaven ? 'saNoRaven' : null,
    });
    body.appendChild(section(doc, globalThis.SpaceHuntI18n.t('wallets.tab'), [mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.listNote') }), box]));
    const from = (d.offset || 0) + 1, to = (d.offset || 0) + (d.wallets || []).length;
    const pager = mk(doc, 'div', { cls: 'saPager' });
    pager.appendChild(mk(doc, 'span', { cls: 'dim', text: d.total ? globalThis.SpaceHuntI18n.t('wallets.page', { p0: String(from), p1: String(to), p2: fmtNum(d.total) }) : globalThis.SpaceHuntI18n.t('wallets.empty') }));
    if ((d.offset || 0) > 0) { const b = mk(doc, 'button', { type: 'button', text: globalThis.SpaceHuntI18n.t('wallets.prev') }); b.addEventListener('click', () => { st.filters.offset = Math.max(0, (d.offset || 0) - (d.limit || 50)); load(); }); pager.appendChild(b); }
    if (to < (d.total || 0)) { const b = mk(doc, 'button', { type: 'button', text: globalThis.SpaceHuntI18n.t('wallets.next') }); b.addEventListener('click', () => { st.filters.offset = (d.offset || 0) + (d.limit || 50); load(); }); pager.appendChild(b); }
    body.appendChild(pager);
  }
  function accPct(b) {
    if (!b || !b.shots) return null;
    if (b.acc != null) return b.acc;
    return Math.round(1000 * (b.hits || 0) / b.shots) / 10;
  }
  function accLine(b) {
    const shots = (b && b.shots) || 0, hits = (b && b.hits) || 0, pct = accPct(b);
    if (pct == null) return globalThis.SpaceHuntI18n.t('wallets.accEmpty', { p0: fmtNum(hits), p1: fmtNum(shots) });
    return globalThis.SpaceHuntI18n.t('wallets.accLine', { p0: fmtNum(hits), p1: fmtNum(shots), p2: String(pct) });
  }
  function accuracyBlock(doc, acc) {
    if (!acc || typeof acc !== 'object') return null;
    const touch = acc.touch || {}, mouse = acc.mouse || {}, unk = acc.unknown || {};
    const any = (touch.shots || 0) + (mouse.shots || 0) + (unk.shots || 0);
    const kids = [];
    if (acc.sessions) kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.accSessions', { p0: fmtNum(acc.sessions) }) }));
    if (!any) {
      kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.accNone') }));
      return section(doc, globalThis.SpaceHuntI18n.t('wallets.accuracy'), kids);
    }
    const rows = [
      [globalThis.SpaceHuntI18n.t('wallets.accTouch'), accLine(touch)],
      [globalThis.SpaceHuntI18n.t('wallets.accMouse'), accLine(mouse)],
    ];
    if (unk.shots) rows.push([globalThis.SpaceHuntI18n.t('wallets.accUnknown'), accLine(unk)]);
    kids.push(table(doc, [globalThis.SpaceHuntI18n.t('wallets.colDevice'), globalThis.SpaceHuntI18n.t('wallets.accuracy')], rows, { caption: globalThis.SpaceHuntI18n.t('wallets.accuracy') }));
    return section(doc, globalThis.SpaceHuntI18n.t('wallets.accuracy'), kids);
  }
  function platLabel(dev) {
    const k = (dev === 'phone' || dev === 'tablet' || dev === 'desktop') ? dev : 'unknown';
    return globalThis.SpaceHuntI18n.t('wallets.device.' + k);
  }
  function platformsBlock(doc, w) {
    const s = w && w.signins;
    if (!s || typeof s !== 'object') return null;   // t1506u: hide until the API is live
    const kids = [];
    const n = Number(s.n) || 0;
    kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.platformsNote', { p0: fmtNum(n) }) }));
    if (!n) {
      kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.platNone') }));
      return section(doc, globalThis.SpaceHuntI18n.t('wallets.platforms'), kids);
    }
    const devs = s.devices || {};
    kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.platDevices', { p0: fmtNum(devs.phone || 0), p1: fmtNum(devs.tablet || 0), p2: fmtNum(devs.desktop || 0), p3: fmtNum(devs.unknown || 0) }) }));
    const oft = s.often || s.last || {};
    kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.platOften', { p0: platLabel(oft.device), p1: oft.os || '—', p2: oft.browser || '—' }), 'data-user-content': true }));
    kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.platXaman', { p0: fmtNum(s.xaman || 0) }) }));
    const recent = Array.isArray(s.recent) ? s.recent.slice(0, 8) : [];
    if (recent.length) {
      const rows = recent.map(e => [
        fmtTime(e.t),
        platLabel(e.device),
        e.os || '—',
        e.browser || '—',
        e.xaman ? globalThis.SpaceHuntI18n.t('wallets.xamanYes') : globalThis.SpaceHuntI18n.t('wallets.xamanNo'),
      ]);
      kids.push(table(doc, [
        globalThis.SpaceHuntI18n.t('wallets.colWhen'),
        globalThis.SpaceHuntI18n.t('wallets.colDevice'),
        globalThis.SpaceHuntI18n.t('wallets.colOs'),
        globalThis.SpaceHuntI18n.t('wallets.colBrowser'),
        globalThis.SpaceHuntI18n.t('wallets.colXaman'),
      ], rows, { caption: globalThis.SpaceHuntI18n.t('wallets.platforms'), minWidth: 640, nowrap: [0, 1, 4], userContent: [2, 3], rowCls: i => recent[i] && recent[i].xaman ? 'saPlatXaman' : null }));
    }
    return section(doc, globalThis.SpaceHuntI18n.t('wallets.platforms'), kids);
  }
  function logKindLabel(e) {
    if (!e) return '—';
    if (e.noRaven) return NR_TXT().kind;
    const a = String(e.action || '');
    if (a === 'session-end' || a === 'signout' || a === 'revoke' || e.kind === 'signout') return 'signout';
    return e.kind || e.action || '—';
  }
  function rarityLabel(r) {
    const k = String(r || '').toLowerCase();
    if (!k) return '';
    const id = 'rarity.' + k;
    const t = globalThis.SpaceHuntI18n.t(id);
    return t && t !== id ? t : k;
  }
  function hullLabel(it) {
    // t1694u: hull names stay English (catalog), rarity may be Russian in admin.
    const name = (it && (it.hull || it.hullRu)) || (it && it.shipId != null ? '#' + it.shipId : '');
    const rare = rarityLabel(it && it.rarity);
    if (name && rare) return name + ' · ' + rare;
    return name || rare || '—';
  }
  function mintStatusLabel(st) {
    if (st === 'refunded') return globalThis.SpaceHuntI18n.t('wallets.mintStatusRefunded');
    if (st === 'failed') return globalThis.SpaceHuntI18n.t('wallets.mintStatusFailed');
    return globalThis.SpaceHuntI18n.t('wallets.mintStatusOk');
  }
  function mintStatusCls(st) {
    if (st === 'refunded') return 'saMintRefund';
    if (st === 'failed') return 'saMintFail';
    return 'saMintOk';
  }
  function mintBlock(doc, w) {
    if (!w || (w.mintItems == null && w.mints == null && !w.mintError)) return null;
    const kids = [];
    if (w.mintError) kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.mintError') }));
    const items = Array.isArray(w.mintItems) ? w.mintItems : [];
    if (!items.length) {
      kids.push(mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.mintEmpty') }));
      return section(doc, globalThis.SpaceHuntI18n.t('wallets.mintTable'), kids);
    }
    const rows = items.map(it => {
      const nft = it.tokenId
        ? explorerLink(doc, explorerNftUrl(it.tokenId), shortHex(it.tokenId))
        : '—';
      const tx = it.txid
        ? explorerLink(doc, explorerTxUrl(it.txid), shortHex(it.txid))
        : '—';
      const st = mk(doc, 'span', { cls: mintStatusCls(it.status), text: mintStatusLabel(it.status) });
      return [fmtTime(it.t), hullLabel(it), nft, it.drops ? fmtXah(it.drops) : '—', st, tx];
    });
    kids.push(table(doc, [
      globalThis.SpaceHuntI18n.t('wallets.colWhen'),
      globalThis.SpaceHuntI18n.t('wallets.colHull'),
      globalThis.SpaceHuntI18n.t('wallets.colNft'),
      globalThis.SpaceHuntI18n.t('wallets.colAmt'),
      globalThis.SpaceHuntI18n.t('wallets.colStatus'),
      globalThis.SpaceHuntI18n.t('wallets.colTx'),
    ], rows, { caption: globalThis.SpaceHuntI18n.t('wallets.mintTable'), minWidth: 800, nowrap: [0, 3, 4] }));
    return section(doc, globalThis.SpaceHuntI18n.t('wallets.mintTable'), kids);
  }
    function wallet(d) {
    const w = d.wallet || {};
    const head = mk(doc, 'div', { cls: 'saWalletHead' });
    const who = mk(doc, 'div', { cls: 'saWho' });
    who.appendChild(mk(doc, 'div', { cls: 'saName', text: w.name || globalThis.SpaceHuntI18n.t('m0680'), 'data-user-content': true }));
    const addrRow = mk(doc, 'div', { cls: 'saAddrRow' });
    addrRow.appendChild(mk(doc, 'div', { cls: 'saAddr', text: w.address || '—' }));
    if (R_ADDR.test(w.address || '')) {
      addrRow.appendChild(mk(doc, 'a', { cls: 'saExplorer', href: explorerAccountUrl(w.address), target: '_blank', rel: 'noopener', text: 'Обозреватель ↗' }));
    }
    who.appendChild(addrRow);
    const nameLines = mk(doc, 'div', { cls: 'saNameLines' });
    const explorerSlot = mk(doc, 'div', { cls: 'saExplorerName' });
    nameLines.appendChild(explorerSlot);
    const inGame = nameLine(doc, 'В игре: ', w.name);
    if (inGame) nameLines.appendChild(inGame);
    who.appendChild(nameLines);
    if (R_ADDR.test(w.address || '')) {
      const addr = w.address, req = st.req;
      Promise.resolve(fetchExplorerName(addr)).then(n => {
        if (st.req !== req || st.wallet !== addr || !n) return;
        const line = nameLine(doc, 'В обозревателе: ', n);
        if (line) explorerSlot.appendChild(line);
      }).catch(() => {});
    }
    if (w.lastAt) who.appendChild(mk(doc, 'div', { cls: 'dim', text: globalThis.SpaceHuntI18n.t('wallets.lastAt', { p0: fmtTime(w.lastAt) }) }));
    const back = mk(doc, 'button', { type: 'button', cls: 'saBack', text: globalThis.SpaceHuntI18n.t('wallets.back') });
    back.addEventListener('click', () => closeWallet());
    head.appendChild(who); head.appendChild(back);
    body.appendChild(head);
    const summaryCards = [
      [globalThis.SpaceHuntI18n.t('wallets.colHunts'), fmtNum(w.sessions)],
      [globalThis.SpaceHuntI18n.t('wallets.colCollected'), '◉ ' + fmtNum(w.collected)],
      [globalThis.SpaceHuntI18n.t('wallets.colUnloaded'), '◉ ' + fmtNum(w.unloaded)],
      [globalThis.SpaceHuntI18n.t('wallets.colLost'), '◉ ' + fmtNum(w.lost)],
      [globalThis.SpaceHuntI18n.t('wallets.colTickets'), fmtNum(w.tickets), w.ticketDrops ? fmtXah(w.ticketDrops) : ''],
      [globalThis.SpaceHuntI18n.t('wallets.colPayouts'), w.payoutDrops ? fmtXah(w.payoutDrops) : '—', w.payouts ? globalThis.SpaceHuntI18n.t('wallets.transfers', { p0: fmtNum(w.payouts) }) : ''],
      [globalThis.SpaceHuntI18n.t('wallets.colRefunds'), w.refundDrops ? fmtXah(w.refundDrops) : '—', w.refunds ? fmtNum(w.refunds) : ''],
      [globalThis.SpaceHuntI18n.t('wallets.killsDeaths'), fmtNum(w.kills) + ' / ' + fmtNum(w.deaths), globalThis.SpaceHuntI18n.t('wallets.fromNow')],
      [globalThis.SpaceHuntI18n.t('wallets.hullNow'), w.ship != null ? '#' + w.ship : '—', globalThis.SpaceHuntI18n.t('wallets.hullHint')],
      [NR_TXT().card, fmtNum(w.noRaven || 0), NR_TXT().sub, w.noRaven ? 'saWarn' : ''],
    ];
    if (w.mintItems != null || w.mints || w.mintError) {
      summaryCards.push(
        [globalThis.SpaceHuntI18n.t('wallets.mintCount'), fmtNum(w.mints || 0)],
        [globalThis.SpaceHuntI18n.t('wallets.mintPaid'), w.mintDrops ? fmtXah(w.mintDrops) : '—'],
        [globalThis.SpaceHuntI18n.t('wallets.mintOwned'), fmtNum(w.ownedHulls || 0)],
      );
    }
    body.appendChild(section(doc, globalThis.SpaceHuntI18n.t('wallets.summary'), [cards(doc, summaryCards)]));
    const mint = mintBlock(doc, w);
    if (mint) body.appendChild(mint);
    const plat = platformsBlock(doc, w);
    if (plat) body.appendChild(plat);
    const acc = accuracyBlock(doc, w.accuracy);
    if (acc) body.appendChild(acc);
    const note = mk(doc, 'p', { cls: 'dim saNote', text: globalThis.SpaceHuntI18n.t('wallets.logNote', { p0: fmtNum(d.total) }) });
    const kindSel = select(globalThis.SpaceHuntI18n.t('wallets.filter'), 'kind', WALLET_KINDS, st.filters.kind || '');
    const logRows = (d.log || []).map(e => [fmtTime(e.t), logKindLabel(e), e.text || '—', e.drops ? fmtXah(e.drops) : (e.coins != null ? '◉ ' + fmtNum(e.coins) : '—')]);
    const logBox = table(doc, [globalThis.SpaceHuntI18n.t('wallets.colWhen'), globalThis.SpaceHuntI18n.t('wallets.colKind'), globalThis.SpaceHuntI18n.t('wallets.colWhat'), globalThis.SpaceHuntI18n.t('wallets.colAmt')], logRows, { caption: globalThis.SpaceHuntI18n.t('wallets.log'), minWidth: 720, nowrap: [0, 1], rowCls: i => ((d.log || [])[i] || {}).noRaven ? 'saNoRaven' : null });
    body.appendChild(section(doc, globalThis.SpaceHuntI18n.t('wallets.log'), [note, kindSel, logBox]));
    if (d.nextBefore) {
      const more = mk(doc, 'button', { type: 'button', text: globalThis.SpaceHuntI18n.t('wallets.more') });
      more.addEventListener('click', () => { st.filters.before = d.nextBefore; load(); });
      body.appendChild(mk(doc, 'div', { cls: 'saPager' }, [more]));
    }
  }
  function changelog(d) {
    const language = globalThis.SpaceHuntI18n.locale() === 'ru' ? 'ru' : 'en';
    const list = mk(doc, 'div', { cls: 'saReleaseList' });
    for (const r of d.releases || []) {
      if (!['baseline', 'released'].includes(r.status)) continue;
      const date = String(r.date || '').split('-').reverse().join('.');
      list.appendChild(mk(doc, 'article', { cls: 'saRelease' }, [
        mk(doc, 'h3', { text: r.version }),
        mk(doc, 'p', { cls: 'dim' }, [mk(doc, 'time', { datetime: r.date, text: date }), mk(doc, 'span', { text: ' · ' + globalThis.SpaceHuntI18n.t('changelog.' + r.status) })]),
        mk(doc, 'p', { text: r.description?.[language] || r.description?.en || '', 'data-user-content': true }),
      ]));
    }
    body.appendChild(list);
  }
  function overview(d) {
    notRecordedNote(d);
    const c = d.current || {}, t = d.totals || {}, b = c.bank;
    body.appendChild(section(doc, globalThis.SpaceHuntI18n.t("m0863"), [cards(doc, [
      [globalThis.SpaceHuntI18n.t("m0864"), c.phase || '—', c.session ? globalThis.SpaceHuntI18n.t("m1515",{p0:(c.session)}) : globalThis.SpaceHuntI18n.t("m0866")],
      [globalThis.SpaceHuntI18n.t("m0867"), fmtNum(c.online), globalThis.SpaceHuntI18n.t("m0868",{p0:(fmtNum(c.hunters)),p1:(fmtNum(c.spectators))})],
      [globalThis.SpaceHuntI18n.t("m0869"), fmtNum(c.paidTickets), globalThis.SpaceHuntI18n.t("m0870")],
      [globalThis.SpaceHuntI18n.t("m0871"), c.seatLimit == null ? globalThis.SpaceHuntI18n.t("m0872") : fmtNum(c.seatLimit), c.seatLimit == null ? globalThis.SpaceHuntI18n.t("m0873") : globalThis.SpaceHuntI18n.t("m0874")],
      [globalThis.SpaceHuntI18n.t("m0875"), b && b.value != null ? fmtNum(b.value, 2) + ' ' + (b.unit === 'XAH' ? 'XAH' : '◉') : '—', b ? globalThis.SpaceHuntI18n.t("m1516",{p0:(b.source || '—')}) : globalThis.SpaceHuntI18n.t("m0877")],
      [globalThis.SpaceHuntI18n.t("m0878"), c.freshnessMs == null ? globalThis.SpaceHuntI18n.t("m0879") : globalThis.SpaceHuntI18n.t("m1517",{p0:(fmtDur(c.freshnessMs))}), T('cstat.nodeUptime',{p0:(d._node && d._node.id) || '—',p1:(d.uptimeSec == null ? '—' : fmtDur(d.uptimeSec * 1000))})],
    ])], 'i-hunter'));
    const susp = (function () {   // t1636u: reviewed cases (wallet+lastSeen) do not raise overview tiles
      const cases = d._suspectCases || [];
      const open = cases.filter(s => !markOf(s));
      const reviewedN = cases.length - open.length;
      const allReviewed = cases.length && reviewedN === cases.length && (t.suspects || 0) <= cases.length;
      const suspects = cases.length ? (allReviewed || (t.suspects || 0) <= cases.length ? open.length : Math.max(0, (t.suspects || 0) - reviewedN)) : (t.suspects || 0);
      const incidents = allReviewed ? 0 : (t.incidents || 0);
      const note = reviewedN ? globalThis.SpaceHuntI18n.t('suspectReview.overviewNote', { p0: reviewedN }) : null;
      return { incidents, suspects, note };
    })();
    body.appendChild(section(doc, globalThis.SpaceHuntI18n.t("m0882"), [cards(doc, [
      [globalThis.SpaceHuntI18n.t("m0793"), fmtNum(t.rounds)], [globalThis.SpaceHuntI18n.t("m0883"), fmtNum(t.joins)], [globalThis.SpaceHuntI18n.t("m0884"), fmtNum(t.deaths)],
      [globalThis.SpaceHuntI18n.t("m0885"), fmtNum(susp.incidents), susp.note, susp.incidents ? 'saWarn' : ''], [globalThis.SpaceHuntI18n.t("m0886"), fmtNum(susp.suspects), susp.note, susp.suspects ? 'saWarn' : ''], [globalThis.SpaceHuntI18n.t("m0887"), fmtNum(t.errors), null, t.errors ? 'saBad' : ''],
    ])]));
    const acc = accuracyBlock(doc, d.accuracy);
    if (acc) body.appendChild(acc);
    body.appendChild(lineChart(doc, { title: globalThis.SpaceHuntI18n.t("m0867"), unit: globalThis.SpaceHuntI18n.t("m0888"), points: d.series?.points, series: [{ key: 'h', label: globalThis.SpaceHuntI18n.t("m0889") }, { key: 's', label: globalThis.SpaceHuntI18n.t("m0890") }, { key: 'paid', label: globalThis.SpaceHuntI18n.t("m0891"), c: 3 }] }));
  }
  function server(d) {   // t2803: only node-measured fields (CPU, event loop, memory, overhead, storage); WS/hunt traffic/ping/FPS/sim/ingest were never wired on the cluster -> removed
    const grid = mk(doc, 'div', { cls: 'saChartGrid' });
    const pts = d.series?.points, o = d.overhead || {}, node = d._node || null;
    const slot = mk(doc, 'div', { cls: 'saClusterSlot' });
    body.appendChild(slot);
    body.appendChild(mk(doc, 'p', { cls: 'saNote', text: T('cstat.served', { p0: (node && node.id) || '—' }) }));
    body.appendChild(grid);
    grid.appendChild(lineChart(doc, { title: globalThis.SpaceHuntI18n.t("m0895"), unit: globalThis.SpaceHuntI18n.t("m0896"), points: pts, series: [{ key: 'cpu', label: 'CPU' }] }));
    grid.appendChild(lineChart(doc, { title: globalThis.SpaceHuntI18n.t("m0897"), unit: globalThis.SpaceHuntI18n.t("m0898"), points: pts, series: [{ key: 'elP50', label: 'p50' }, { key: 'elP99', label: 'p99', c: 2 }, { key: 'elMax', label: globalThis.SpaceHuntI18n.t("m0899"), c: 4 }], note: globalThis.SpaceHuntI18n.t("m0900") }));
    grid.appendChild(lineChart(doc, { title: globalThis.SpaceHuntI18n.t("m0901"), unit: globalThis.SpaceHuntI18n.t("m0902"), points: pts, series: [{ key: 'rss', label: 'RSS' }, { key: 'heap', label: 'Heap', c: 1 }] }));
    body.appendChild(section(doc, globalThis.SpaceHuntI18n.t("m0921"), [
      mk(doc, 'p', { cls: 'saNote', text: o.note || globalThis.SpaceHuntI18n.t("m0922") }),
      cards(doc, [
        [globalThis.SpaceHuntI18n.t("m0923"), globalThis.SpaceHuntI18n.t("m1519",{p0:(fmtNum(o.lastSampleMs, 3))}), globalThis.SpaceHuntI18n.t("m1520",{p0:(fmtNum(o.maxSampleMs, 3))})],
        [globalThis.SpaceHuntI18n.t("m0924"), globalThis.SpaceHuntI18n.t("m1519",{p0:(fmtNum(o.lastSerializeMs, 2))}), globalThis.SpaceHuntI18n.t("m1521",{p0:(fmtNum(o.maxSerializeMs, 2)),p1:(fmtNum((o.lastSaveBytes || 0) / 1024, 0))})],
        [globalThis.SpaceHuntI18n.t("m0927"), globalThis.SpaceHuntI18n.t("m1519",{p0:(fmtNum(o.lastSaveMs, 1))}), globalThis.SpaceHuntI18n.t("m1522",{p0:(fmtNum(o.saves)),p1:(fmtNum(o.saveErrors))}), o.saveErrors ? 'saBad' : ''],
        [globalThis.SpaceHuntI18n.t("m0930"), globalThis.SpaceHuntI18n.t("m1519",{p0:(fmtNum(o.lastQueryMs, 2))}), globalThis.SpaceHuntI18n.t("m1523",{p0:(fmtNum(o.maxQueryMs, 2)),p1:(fmtNum(o.cacheHits)),p2:(fmtNum((o.queries || 0) + (o.cacheHits || 0)))})],
        [globalThis.SpaceHuntI18n.t("m0936"), String(o.store || '—')],
      ])]));
    const gen = st.gen, req = st.req;
    fetchClusterStats({ fetcher, healthBase: (node && node.base) || firstNodeBase(), served: node && node.id }).then(c => {
      if (gen !== st.gen || req !== st.req || !st.open) return;
      clear(slot); slot.appendChild(clusterSection(doc, c));
    }).catch(() => {});
  }
  function rounds(d) {
    const grid = mk(doc, 'div', { cls: 'saChartGrid' });
    const s = d.summary || {}, list = d.rounds || [];
    notRecordedNote(d);
    body.appendChild(cards(doc, [[globalThis.SpaceHuntI18n.t("m0937"), fmtNum(d.total)], [globalThis.SpaceHuntI18n.t("m0938"), fmtDur(s.avgHuntMs)], [globalThis.SpaceHuntI18n.t("m0883"), fmtNum(s.joins)], [globalThis.SpaceHuntI18n.t("m0884"), fmtNum(s.deaths)],
      [globalThis.SpaceHuntI18n.t("m0200"), fmtNum(s.loot?.collected) + ' ◉'], [globalThis.SpaceHuntI18n.t("m0199"), fmtNum(s.loot?.unloaded) + ' ◉'], [globalThis.SpaceHuntI18n.t("m0201"), fmtNum(s.loot?.lost) + ' ◉']]));
    const rows = list.slice(0, 30).reverse();
    body.appendChild(grid);
    grid.appendChild(barChart(doc, { title: globalThis.SpaceHuntI18n.t("m0939"), unit: globalThis.SpaceHuntI18n.t("m0940"), rows: rows.map(r => ({ label: fmtTime(r.startedAt), values: { m: r.huntMs == null ? 0 : r.huntMs / 60000 } })), series: [{ key: 'm', label: globalThis.SpaceHuntI18n.t("m0941") }] }));
    grid.appendChild(barChart(doc, { title: globalThis.SpaceHuntI18n.t("m0942"), unit: '◉', rows: rows.map(r => ({ label: fmtTime(r.startedAt), values: r.loot })), series: [{ key: 'unloaded', label: globalThis.SpaceHuntI18n.t("m0943"), c: 1 }, { key: 'collected', label: globalThis.SpaceHuntI18n.t("m0944"), c: 0 }, { key: 'lost', label: globalThis.SpaceHuntI18n.t("m0934"), c: 2 }], note: globalThis.SpaceHuntI18n.t("m0945") }));
    body.appendChild(table(doc, [globalThis.SpaceHuntI18n.t("m0845"), globalThis.SpaceHuntI18n.t("m0946"), globalThis.SpaceHuntI18n.t("m0535"), globalThis.SpaceHuntI18n.t("m0947"), globalThis.SpaceHuntI18n.t("m0948"), globalThis.SpaceHuntI18n.t("m0949"), globalThis.SpaceHuntI18n.t("m0950"), globalThis.SpaceHuntI18n.t("m0951"), globalThis.SpaceHuntI18n.t("m0952"), globalThis.SpaceHuntI18n.t("m0953"), globalThis.SpaceHuntI18n.t("m0954")],
      list.map(r => [r.session, fmtTime(r.startedAt), fmtDur(r.huntMs), r.active ? globalThis.SpaceHuntI18n.t("m0955") : (r.endReason || '—'), `${fmtNum(r.hunters)} / ${fmtNum(r.peakOnline)}`, `${r.joins} / ${r.leaves}`, `${r.deaths.pve} / ${r.deaths.pvp}`, `${r.kills.guard} / ${r.kills.roamer}`,
        `${fmtNum(r.loot.collected)} / ${fmtNum(r.loot.unloaded)} / ${fmtNum(r.loot.lost)}`, `${fmtNum(r.tickets)} · ${r.payouts.ok} / ${r.payouts.queued} / ${r.payouts.failed}`, fmtNum(r.incidents)]),
      { caption: globalThis.SpaceHuntI18n.t("m0956"), minWidth: 1180, nowrap: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }));
    pager(d);
  }
  function economy(d) {
    const grid = mk(doc, 'div', { cls: 'saChartGrid' });
    const t = d.totals || {}, q = d.queue;
    body.appendChild(mk(doc, 'p', { cls: 'saNote', text: globalThis.SpaceHuntI18n.t("m1525",{p0:(d.units?.drops || '')}) }));
    body.appendChild(cards(doc, [
      [globalThis.SpaceHuntI18n.t("m0959"), fmtNum(t.ticketsSigned), globalThis.SpaceHuntI18n.t("m1526",{p0:(fmtNum(t.ticketsCancelled))})], [globalThis.SpaceHuntI18n.t("m0961"), fmtNum(t.ticketsAdmitted), fmtXah(t.admittedDrops)],
      [globalThis.SpaceHuntI18n.t("m0962"), fmtNum(t.refundsOk), globalThis.SpaceHuntI18n.t("m1527",{p0:(fmtNum(t.refundsFailed)),p1:(fmtXah(t.refundDrops))}), t.refundsFailed ? 'saBad' : ''],
      [globalThis.SpaceHuntI18n.t("m0964"), fmtNum(t.payoutsOk), globalThis.SpaceHuntI18n.t("m1528",{p0:(fmtNum(t.payoutsQueued)),p1:(fmtNum(t.payoutsFailed))}), t.payoutsFailed ? 'saBad' : ''], [globalThis.SpaceHuntI18n.t("m0966"), fmtXah(t.payoutDrops)],
      [globalThis.SpaceHuntI18n.t("m0967"), fmtNum(t.coinsCollected), globalThis.SpaceHuntI18n.t("m0968",{p0:(fmtNum(t.coinsUnloaded)),p1:(fmtNum(t.coinsLost))})],
    ]));
    const days = d.days || [];
    body.appendChild(mk(doc, 'p', { cls: 'saNote', text: d.dayNote || globalThis.SpaceHuntI18n.t("m0969") }));
    body.appendChild(grid);
    grid.appendChild(barChart(doc, { title: globalThis.SpaceHuntI18n.t("m0970"), unit: globalThis.SpaceHuntI18n.t("m0971"), rows: days.map(x => ({ label: x.day, values: x })), series: [{ key: 'ticketsAdmitted', label: globalThis.SpaceHuntI18n.t("m0972") }, { key: 'refundsOk', label: globalThis.SpaceHuntI18n.t("m0973"), c: 2 }] }));
    grid.appendChild(barChart(doc, { title: globalThis.SpaceHuntI18n.t("m0974"), unit: globalThis.SpaceHuntI18n.t("m0971"), rows: days.map(x => ({ label: x.day, values: x })), series: [{ key: 'payoutsOk', label: globalThis.SpaceHuntI18n.t("m0975"), c: 1 }, { key: 'payoutsQueued', label: globalThis.SpaceHuntI18n.t("m0965"), c: 3 }, { key: 'payoutsFailed', label: globalThis.SpaceHuntI18n.t("m0976"), c: 2 }] }));
    const qs2 = q && !q.error ? Object.entries(q.statuses || {}).map(([k, v]) => [k, fmtNum(v)]) : [];
    body.appendChild(section(doc, globalThis.SpaceHuntI18n.t("m0977"), q && !q.error
      ? [cards(doc, [[globalThis.SpaceHuntI18n.t("m0978"), fmtNum(q.total)], [globalThis.SpaceHuntI18n.t("m0979"), fmtXah(q.openDrops)], [globalThis.SpaceHuntI18n.t("m0966"), fmtXah(q.doneDrops)]]), table(doc, [globalThis.SpaceHuntI18n.t("m0980"), globalThis.SpaceHuntI18n.t("m0981")], qs2)]
      : [mk(doc, 'p', { cls: 'dim', text: globalThis.SpaceHuntI18n.t("m1529",{p0:(q && q.error ? q.error : globalThis.SpaceHuntI18n.t("m0983"))}) })]));
    // t1274u: unmatched incoming bank payments held for crew review
    const rv = d.review;
    if (rv) body.appendChild(section(doc, globalThis.SpaceHuntI18n.t('review.title'), rv.error ? [mk(doc, 'p', { cls: 'dim', text: rv.error })] : [
      mk(doc, 'p', { cls: 'saNote', text: globalThis.SpaceHuntI18n.t('review.note') }),
      cards(doc, [[globalThis.SpaceHuntI18n.t('review.held'), fmtNum(rv.held), fmtXah(Number(rv.heldDrops)), rv.held ? 'saWarn' : '']]),
      (rv.items || []).length ? table(doc, [globalThis.SpaceHuntI18n.t('review.time'), globalThis.SpaceHuntI18n.t('review.from'), globalThis.SpaceHuntI18n.t('review.amount'), globalThis.SpaceHuntI18n.t('review.tag'), globalThis.SpaceHuntI18n.t('review.reason'), globalThis.SpaceHuntI18n.t('review.status'), globalThis.SpaceHuntI18n.t('review.tx')].concat(st.reviewAck ? [globalThis.SpaceHuntI18n.t('review.ack')] : []),
        rv.items.map(x => [fmtTime(x.at), x.from || '', fmtXah(Number(x.drops)), x.tag == null ? '' : String(x.tag), x.reason || '', x.status + (x.refundTx ? ' · ' + String(x.refundTx).slice(0, 10) + '…' : ''), String(x.hash).slice(0, 12) + '…'].concat(st.reviewAck ? [reviewAckCell(x)] : [])), { minWidth: st.reviewAck ? 960 : 900, nowrap: st.reviewAck ? [0, 2, 3, 5, 6, 7] : [0, 2, 3, 5, 6], rowCls: i => reviewFlag(rv.items[i]) ? 'saReviewHeld' : '' })
        : mk(doc, 'p', { cls: 'saEmpty dim', text: globalThis.SpaceHuntI18n.t('review.empty') }),
    ]));
  }
  function suspicious(d) {
    st.lastSuspicious = d;   // t1631u
    body.appendChild(mk(doc, 'p', { cls: 'saWarnNote', role: 'note', text: d.note || globalThis.SpaceHuntI18n.t("m0984") }));
    if (d.scoreNote) body.appendChild(mk(doc, 'p', { cls: 'saNote', text: d.scoreNote }));
    const lv = d.levels || {};
    body.appendChild(cards(doc, [[globalThis.SpaceHuntI18n.t("m0985"), fmtNum(lv.high), globalThis.SpaceHuntI18n.t("m0986"), lv.high ? 'saBad' : ''], [globalThis.SpaceHuntI18n.t("m0987"), fmtNum(lv.watch), '6–12', lv.watch ? 'saWarn' : ''], [globalThis.SpaceHuntI18n.t("m0988"), fmtNum(lv.low), globalThis.SpaceHuntI18n.t("m0989")]]));
    const rc = Object.entries(d.reasonCounts || {}).sort((a, b) => b[1] - a[1]).slice(0, 12);
    body.appendChild(barChart(doc, { title: globalThis.SpaceHuntI18n.t("m0990"), unit: globalThis.SpaceHuntI18n.t("m0991"), rows: rc.map(([c, n]) => ({ label: reasonLabel(c, d.reasonInfo), values: { n } })), series: [{ key: 'n', label: globalThis.SpaceHuntI18n.t("m0992"), c: 2 }] }));
    if (rc.length) body.appendChild(table(doc, [globalThis.SpaceHuntI18n.t("m0847"), globalThis.SpaceHuntI18n.t("m0993")], rc.map(([c, n]) => [reasonLabel(c, d.reasonInfo), fmtNum(n)])));
    const all = d.suspects || [];
    const list = st.hideReviewed ? all.filter(s => !markOf(s)) : all;
    if (!all.length) { body.appendChild(mk(doc, 'p', { cls: 'saEmpty dim', text: globalThis.SpaceHuntI18n.t("m0994") })); return; }
    if (!list.length) { body.appendChild(mk(doc, 'p', { cls: 'saEmpty dim', text: globalThis.SpaceHuntI18n.t('suspectReview.hideYes') })); return; }
    body.appendChild(table(doc, [globalThis.SpaceHuntI18n.t('suspectReview.ack'), globalThis.SpaceHuntI18n.t("m0680"), globalThis.SpaceHuntI18n.t("m0853"), globalThis.SpaceHuntI18n.t("m0995"), globalThis.SpaceHuntI18n.t("m0954"), globalThis.SpaceHuntI18n.t("m0996"), globalThis.SpaceHuntI18n.t("m0997"), globalThis.SpaceHuntI18n.t("m0998")],
      list.map(s => [suspectAckCell(s), whoLabel(s.address, s.name), LEVEL_LABELS[s.level] || s.level, `${fmtNum(s.maxRisk, 1)} / ${fmtNum(s.lastRisk, 1)}`, fmtNum(s.incidents),
        (s.topReasons || []).map(r => `${globalThis.SpaceHuntI18n.localizeText(r.title || reasonLabel(r.code))} ×${r.count}`).join('; '), fmtTime(s.firstSeen), fmtTime(s.lastSeen)]),
      { caption: globalThis.SpaceHuntI18n.t("m0999"), minWidth: 1080, nowrap: [0, 1, 2, 3, 4, 6, 7], rowCls: i => markOf(list[i]) ? 'saReviewed' : '', onRow: i => { st.detail = list[i].address; clear(body); clear(filters); renderTabs(); load(); } }));
    pager(d);
  }
  function suspect(d) {
    const back = mk(doc, 'button', { type: 'button', cls: 'saBack' }, [icon(doc, 'i-back'), mk(doc, 'span', { text: " "+globalThis.SpaceHuntI18n.t("m1000") })]);
    back.addEventListener('click', () => { st.detail = null; clear(body); renderTabs(); load(); });
    body.appendChild(back);
    if (!d.found) { body.appendChild(mk(doc, 'p', { cls: 'dim', text: globalThis.SpaceHuntI18n.t("m1001") })); return; }
    const s = d.suspect;
    body.appendChild(mk(doc, 'p', { cls: 'saWarnNote', role: 'note', text: d.note || globalThis.SpaceHuntI18n.t("m1002") }));
    body.appendChild(section(doc, s.guest ? globalThis.SpaceHuntI18n.t("m1003") : (s.name || globalThis.SpaceHuntI18n.t("m0680")), [mk(doc, 'p', { cls: 'saAddr', text: s.guest ? String(s.address).slice(6) : s.address }), cards(doc, [
      [globalThis.SpaceHuntI18n.t("m0853"), LEVEL_LABELS[s.level] || s.level, globalThis.SpaceHuntI18n.t("m1530",{p0:(fmtNum(s.maxRisk, 1)),p1:(fmtNum(s.lastRisk, 1))})], [globalThis.SpaceHuntI18n.t("m0993"), fmtNum(s.incidents)], [globalThis.SpaceHuntI18n.t("m0937"), fmtNum((s.sessions || []).length)],
      [globalThis.SpaceHuntI18n.t("m1006"), fmtNum((s.refs || []).length)], [globalThis.SpaceHuntI18n.t("m1007"), fmtTime(s.firstSeen)], [globalThis.SpaceHuntI18n.t("m1008"), fmtTime(s.lastSeen)],
    ])], 'i-hunter',!!s.name));
    const reasons = Array.isArray(s.reasons) ? s.reasons : Object.entries(s.reasons || {}).map(([code, count]) => ({ code, count }));
    body.appendChild(table(doc, [globalThis.SpaceHuntI18n.t("m0847"), globalThis.SpaceHuntI18n.t("m0993"), globalThis.SpaceHuntI18n.t("m1009")], reasons.map(r => [r.title || reasonLabel(r.code), fmtNum(r.count), r.hint || '—'])));
    body.appendChild(table(doc, [globalThis.SpaceHuntI18n.t("m1010"), globalThis.SpaceHuntI18n.t("m1011"), globalThis.SpaceHuntI18n.t("m1012"), globalThis.SpaceHuntI18n.t("m1013"), globalThis.SpaceHuntI18n.t("m1014"), globalThis.SpaceHuntI18n.t("m1015"), globalThis.SpaceHuntI18n.t("m0849"), globalThis.SpaceHuntI18n.t("m0845")],
      (s.timeline || []).map(e => [fmtTime(e.t), e.title || reasonLabel(e.code), fmtNum(e.count),
        e.observedText || '—', e.allowedText || '—',
        e.actionText || ACTION_LABELS[e.action] || e.action || '—', fmtNum(e.risk, 1), e.session || '—']), { caption: globalThis.SpaceHuntI18n.t("m1016"), minWidth: 1060, nowrap: [0, 2, 6, 7] }));
  }
  function events(d, append) {
    const list = d.events || [];
    if (!append && !list.length) { body.appendChild(mk(doc, 'p', { cls: 'saEmpty dim', text: globalThis.SpaceHuntI18n.t("m1017") })); return; }
    body.appendChild(table(doc, [globalThis.SpaceHuntI18n.t("m1010"), globalThis.SpaceHuntI18n.t("m0853"), globalThis.SpaceHuntI18n.t("m0858"), globalThis.SpaceHuntI18n.t("m1018"), globalThis.SpaceHuntI18n.t("m0843"), globalThis.SpaceHuntI18n.t("m0845")], list.map(e => [fmtTime(e.t),globalThis.SpaceHuntI18n.displayCode(e.level),globalThis.SpaceHuntI18n.displayCode(e.kind), e.msg || '—', e.address ? shortAddr(e.address) : '—', e.session || '—']), { minWidth: 820, nowrap: [0, 1, 2, 4, 5] }));
    if (d.nextBefore) {
      const more = mk(doc, 'button', { type: 'button', cls: 'saMore', text: globalThis.SpaceHuntI18n.t("m1019") });
      more.addEventListener('click', () => { more.remove?.(); st.filters.before = d.nextBefore; load(true); delete st.filters.before; });
      body.appendChild(mk(doc, 'div', { cls: 'saActions' }, [more]));
    }
  }
  function pager(d) {
    if (!(d.total > (d.offset || 0) + (d.limit || 0)) && !(d.offset > 0)) return;
    const prev = mk(doc, 'button', { type: 'button', text: globalThis.SpaceHuntI18n.t("m1020") }), next = mk(doc, 'button', { type: 'button', text: globalThis.SpaceHuntI18n.t("m1021") });
    prev.disabled = !(d.offset > 0); next.disabled = !(d.total > d.offset + d.limit);
    prev.addEventListener('click', () => { st.filters.offset = Math.max(0, d.offset - d.limit); load(); });
    next.addEventListener('click', () => { st.filters.offset = d.offset + d.limit; load(); });
    body.appendChild(mk(doc, 'div', { cls: 'saActions' }, [prev, mk(doc, 'span', { cls: 'dim', text: globalThis.SpaceHuntI18n.t("m1022",{p0:(d.offset + 1),p1:(Math.min(d.total, d.offset + d.limit)),p2:(d.total)}) }), next]));
  }
  if (typeof addEventListener === 'function') addEventListener('resize', () => { if (!st.open) return; for (const n of body.querySelectorAll ? body.querySelectorAll('.saTableBox') : []) n._check && n._check(); });
  if (doc.addEventListener) doc.addEventListener('visibilitychange', () => { if (doc.hidden) stopTimer(); else if (st.open) load(); });
  const onLanguage = () => { if (st.open && st.tab === 'changelog') load(); };
  globalThis.addEventListener?.('spacehunt-language', onLanguage);
  function destroy() { globalThis.removeEventListener?.('spacehunt-language', onLanguage); reset(); try { btn.remove?.() ?? btn.parentNode?.removeChild(btn); } catch (_) {} try { box.remove?.() ?? box.parentNode?.removeChild(box); } catch (_) {} }
  return { syncAuth, reset, open, close, hide, destroy, state: st, button: btn, box };
}
