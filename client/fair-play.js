// t1572u: Fair Play overlay (layout B). API values are applied with textContent / createElement only.
const TX_HASH = /^[A-F0-9]{64}$/i;
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const DASH = '—';

function $(id, root) { return (root || document).getElementById(id); }
function I() { return globalThis.SpaceHuntI18n; }
function t(id, args) { return I() ? I().t(id, args || {}) : id; }
function localeTag() { return I() && I().localeTag ? I().localeTag() : 'en-GB'; }

export function explorerOriginFor(network) {
  return network === 'testnet' ? 'https://test.xahauexplorer.com' : 'https://xahauexplorer.com';
}
export function explorerTxUrl(origin, hash) {
  if (!TX_HASH.test(String(hash || ''))) return null;
  return String(origin || explorerOriginFor('mainnet')).replace(/\/$/, '') + '/tx/' + String(hash).toUpperCase();
}
export function explorerAccountUrl(origin, addr) {
  if (!R_ADDR.test(String(addr || ''))) return null;
  return String(origin || explorerOriginFor('mainnet')).replace(/\/$/, '') + '/account/' + encodeURIComponent(addr);
}

function fmtXah(v) {
  if (v == null || !Number.isFinite(Number(v))) return DASH;
  const n = Number(v);
  const s = n.toLocaleString(localeTag(), { maximumFractionDigits: 6 });
  return s + ' XAH';
}
function fmtTime(iso) {
  if (!iso) return DASH;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleString(localeTag(), { timeZone: 'Europe/Kyiv', dateStyle: 'medium', timeStyle: 'short' }) + ' Europe/Kyiv';
}
function fmtShortTime(iso) {
  if (!iso) return DASH;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleString(localeTag(), { timeZone: 'Europe/Kyiv', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function sec(ms) { return Number.isFinite(Number(ms)) ? String(Math.round(Number(ms) / 1000)) : DASH; }
function min(ms) { return Number.isFinite(Number(ms)) ? String(Math.round(Number(ms) / 60000)) : DASH; }
function pct(share) { return Number.isFinite(Number(share)) ? String(Math.round(Number(share) * 100)) : DASH; }
function num(v) { return v == null || !Number.isFinite(Number(v)) ? DASH : String(v); }

function setText(el, value) {
  if (!el) return;
  el.textContent = value == null || value === '' ? DASH : String(value);
}
function setLink(el, href, label) {
  if (!el) return;
  if (!href) { el.removeAttribute('href'); el.hidden = true; setText(el, ''); return; }
  el.hidden = false;
  el.setAttribute('rel', 'noopener noreferrer');
  el.setAttribute('target', '_blank');
  el.setAttribute('href', href);
  setText(el, label);
}

function fillRules(j) {
  const r = (j && j.rules) || {};
  const split = $('fpRuleSplit'), session = $('fpRuleSession');
  if (split) {
    const ok = [r.jackpotMinPoolXah, r.jackpotShare, r.reserveXah, r.ticketPriceXah].every(v => v != null && Number.isFinite(Number(v)));
    setText(split, ok ? t('fair.ruleSplit', { p0: r.jackpotMinPoolXah, p1: pct(r.jackpotShare), p2: r.reserveXah, p3: r.ticketPriceXah }) : DASH);
  }
  if (session) {
    const ok = [r.lobbyMs, r.verifyMs, r.huntMs, r.extractMs].every(v => v != null && Number.isFinite(Number(v)));
    setText(session, ok ? t('fair.ruleSession', { p0: sec(r.lobbyMs), p1: sec(r.verifyMs), p2: min(r.huntMs), p3: sec(r.extractMs) }) : DASH);
  }
}

function fillWallets(j) {
  const origin = (j && j.explorerOrigin) || explorerOriginFor(j && j.network);
  const w = (j && j.wallets) || {};
  const rows = [['fpWalBank', 'fpWalBankLink', w.bank], ['fpWalMint', 'fpWalMintLink', w.mint], ['fpWalPay', 'fpWalPayLink', w.payouts]];
  for (const [codeId, linkId, addr] of rows) {
    const ok = R_ADDR.test(String(addr || ''));
    setText($(codeId), ok ? addr : DASH);
    setLink($(linkId), ok ? explorerAccountUrl(origin, addr) : null, t('fair.explorer'));
  }
}

function fillBank(j) {
  const origin = (j && j.explorerOrigin) || explorerOriginFor(j && j.network);
  const b = (j && j.bank) || {};
  setText($('fpBal'), fmtXah(b.balanceXah));
  const addrOk = R_ADDR.test(String(b.address || ''));
  setText($('fpBankAddr'), addrOk ? shortOf(b.address) : DASH);
  setLink($('fpBankExpl'), addrOk ? explorerAccountUrl(origin, b.address) : null, t('fair.openExplorer'));
  const paid = (j && j.paid) || {};
  setText($('fpPaidAll'), fmtXah(paid.allTimeXah));
  setText($('fpPaid24'), t('fair.paid24h', { p0: paid.hours24Xah == null ? DASH : fmtXah(paid.hours24Xah).replace(/ XAH$/, '') }));
  const upd = $('fpUpdated');
  if (upd) {
    const net = j && j.network ? String(j.network) : DASH;
    setText(upd, j && j.updatedAt ? fmtTime(j.updatedAt) : DASH);
    setText($('fpUpdatedMeta'), net !== DASH ? net : DASH);
  }
  const c = j && j.refunds30d && j.refunds30d.count;
  setText($('fpRefundCount'), t('fair.refundCount30', { p0: c == null ? DASH : String(c) }));
}

function shortOf(a) { return a && a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : (a || DASH); }

function fillPayouts(j) {
  const body = $('fpPayoutBody');
  if (!body) return;
  body.textContent = '';
  const origin = (j && j.explorerOrigin) || explorerOriginFor(j && j.network);
  const rows = (j && Array.isArray(j.recentPayouts)) ? j.recentPayouts : [];
  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.setAttribute('data-user-content', '');
    td.textContent = t('fair.emptyPayouts');
    tr.appendChild(td);
    body.appendChild(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement('tr');
    const time = document.createElement('td');
    time.setAttribute('data-user-content', '');
    time.textContent = fmtShortTime(row && row.at);
    const pilot = document.createElement('td');
    pilot.setAttribute('data-user-content', '');
    const addr = row && R_ADDR.test(String(row.address || '')) ? row.address : '';
    pilot.textContent = addr ? (row.short || shortOf(addr)) : DASH;
    if (addr) pilot.title = addr;
    const amt = document.createElement('td');
    amt.className = 'amt';
    amt.setAttribute('data-user-content', '');
    amt.textContent = fmtXah(row && row.xah);
    const tx = document.createElement('td');
    tx.setAttribute('data-user-content', '');
    const url = explorerTxUrl(origin, row && row.hash);
    if (url) {
      const a = document.createElement('a');
      a.setAttribute('rel', 'noopener noreferrer');
      a.setAttribute('target', '_blank');
      a.setAttribute('href', url);
      a.textContent = String(row.hash).slice(0, 8) + '…' + String(row.hash).slice(-4) + ' ↗';
      tx.appendChild(a);
    } else tx.textContent = DASH;
    tr.append(time, pilot, amt, tx);
    body.appendChild(tr);
  }
}

function clearDynamic() {
  fillBank(null);
  fillPayouts(null);
  fillRules(null);
  fillWallets(null);
}

export function createFairPlayUI({ document: doc = globalThis.document, fetchImpl = globalThis.fetch.bind(globalThis), beforeOpen = () => {} } = {}) {
  const win = doc.defaultView;
  const box = $('fairPlayBox', doc);
  const close = $('fpClose', doc);
  const status = $('fpStatus', doc);
  let open = false, lastFocus = null, gen = 0;

  function setStatus(msg) { if (status) status.textContent = msg || ''; }

  function dismiss() {
    if (!open || !box) return;
    open = false;
    box.hidden = true;
    setStatus('');
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (_) {}
  }

  async function load() {
    const n = ++gen;
    setStatus(t('fair.loading'));
    let j = null;
    try {
      const r = await fetchImpl('/api/fair-play', { cache: 'no-store' });
      j = await r.json();
    } catch (_) { j = null; }
    if (n !== gen || !open) return;
    if (!j || j.ok !== true) {
      clearDynamic();
      setStatus(t('fair.loadError'));
      return;
    }
    fillBank(j);
    fillPayouts(j);
    fillRules(j);
    fillWallets(j);
    setStatus('');
  }

  async function show() {
    if (!box) return;
    beforeOpen();
    lastFocus = doc.activeElement;
    open = true;
    box.hidden = false;
    if (I() && I().refresh) I().refresh(box);
    try { $('fpTitle', doc)?.focus(); } catch (_) {}
    await load();
  }

  if (close) close.addEventListener('click', dismiss);
  box && box.addEventListener('click', e => { if (e.target === box) dismiss(); });
  win.addEventListener('keydown', e => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); dismiss(); }
  }, true);
  win.addEventListener('spacehunt-language', () => { if (open) { if (I() && I().refresh) I().refresh(box); load(); } });

  return { show, hide: dismiss, isOpen: () => open };
}
