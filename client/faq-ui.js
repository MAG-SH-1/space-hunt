// FAQ is guidance only. Preferences use the native live-session boundary, never localStorage.
export function createFaqUI({ document = globalThis.document, fetchImpl = globalThis.fetch.bind(globalThis), getAuth = () => null, isActiveHunt = () => false, beforeOpen = () => {}, getRules = () => null } = {}) {
  const win = document.defaultView, box = document.getElementById('faqBox'), close = document.getElementById('faqClose'), choice = document.getElementById('faqHide'), status = document.getElementById('faqStatus');
  const once = new Map(); let view = null, generation = 0;
  const t = (key, args) => win.SpaceHuntI18n.t(key, args), keyOf = a => a?.address && a?.sid ? a.address + '|' + a.sid : '';
  async function request(path, auth, patch) {
    const controller = new win.AbortController(), timer = win.setTimeout(() => controller.abort(), 8000);
    try { const r = await fetchImpl(path, { cache: 'no-store', signal: controller.signal, headers: { 'content-type': 'application/json', 'x-hunt-address': auth?.address || '', 'x-hunt-sid': auth?.sid || '' }, ...(patch ? { method: 'POST', body: JSON.stringify(patch) } : {}) }); const j = await r.json(); if (!r.ok) throw Error('faq-request'); return j; } finally { win.clearTimeout(timer); }
  }
  async function preference(auth) { try { const j = await request('/api/player-faq', auth); if (typeof j.faqHidden !== 'boolean') throw Error('faq-schema'); return { hidden: j.faqHidden, ok: true }; } catch { return { hidden: false, ok: false }; } }
  function renderFacts(v) {
    if (view !== v) return;
    const price = document.getElementById('faqMintPrice'), clock = document.getElementById('faqTiming'), rules = getRules();
    for (const [id, key, val] of [['faqTicketPrice','faq.ticket-live',v.economy?.ticket],['faqCoinRate','faq.coin-live',v.economy?.coin]]) { const el=document.getElementById(id); el.hidden=val==null; if (!el.hidden) el.textContent=t(key,{p0:val}); }
    price.textContent = v.facts ? t('faq.mint-live', v.facts) : t('faq.mint-pending');
    clock.hidden = !(Number.isFinite(rules?.huntMs) && Number.isFinite(rules?.extractMs));
    if (!clock.hidden) clock.textContent = t('faq.timings', { p0: rules.huntMs / 60000, p1: rules.extractMs / 1000 });
  }
  async function facts(v) {
    renderFacts(v);
    try { const [m, s, c] = await Promise.all([request('/api/ship-mint', null), request('/api/ship-mint-supply', null), request('/api/tickets', null)]); if (view !== v) return;
      if (m.priceReady === true && m.networkId === 21337 && /^\d+$/.test(m.drops) && m.drops === m.authoritativeDrops && Number(m.drops) > 0 && s.ok === true && Number.isInteger(s.minted) && Number.isInteger(s.max) && s.minted >= 0 && s.max >= s.minted && s.stale === false) v.facts = { p0: Number(m.drops) / 1000000, p1: s.minted, p2: s.max };
      if (c.live === true && c.networkId === 21338 && /^\d+$/.test(c.ticketDrops) && /^\d+$/.test(c.dropsPerCoin) && Number.isSafeInteger(Number(c.ticketDrops)) && Number.isSafeInteger(Number(c.dropsPerCoin))) v.economy = {ticket:Number(c.ticketDrops)/1000000,coin:Number(c.dropsPerCoin)/1000000};
      renderFacts(v);
    } catch { /* Keep honest pending guidance; this never initiates a mint/payment. */ }
  }
  function dismiss(force = false) {
    const v = view; if (!v || (v.saving && !force)) return;
    view = null; box.hidden = true; document.body.style.overflow = v.overflow;
    for (const [el, inert] of v.background) el.inert = inert;
    if (v.focus?.isConnected && !v.focus.closest('[hidden]')) v.focus.focus();
    v.resolve();
  }
  function show(auth, pref = null) {
    if (view) return view.promise;
    beforeOpen();
    const v = { auth, key: keyOf(auth), saved: false, saving: false, overflow: document.body.style.overflow, focus: document.activeElement, background: [], resolve: null, facts: null };
    v.promise = new Promise(resolve => { v.resolve = resolve; }); view = v;
    for (const el of document.body.children) if (el !== box) { v.background.push([el, el.inert]); el.inert = true; }
    document.body.style.overflow = 'hidden'; box.hidden = false; choice.checked = false; choice.disabled = true; close.disabled = false;
    status.textContent = t(v.key ? 'faq.loading' : 'faq.signin-preference'); document.getElementById('faqBody').scrollTop = 0; document.getElementById('faqTitle').focus();
    const apply = p => { if (view !== v || keyOf(getAuth()) !== v.key) return; v.saved = p.hidden; choice.checked = p.hidden; choice.disabled = false; status.textContent = p.ok ? '' : t('faq.load-failed'); };
    if (v.key) { if (pref) apply(pref); else preference(auth).then(apply); }
    facts(v); return v.promise;
  }
  async function save() {
    const v = view; if (!v?.key || choice.disabled || v.saving || v.key !== keyOf(getAuth())) return;
    const desired = choice.checked; v.saving = true; choice.disabled = true; close.disabled = true; status.textContent = t('faq.saving');
    try { const j = await request('/api/player-faq', v.auth, { faqHidden: desired }); if (view !== v || keyOf(getAuth()) !== v.key) return; if (j.faqHidden !== desired) throw Error('faq-save'); v.saved = desired; status.textContent = t('faq.saved'); }
    catch { if (view === v) { choice.checked = v.saved; status.textContent = t('faq.save-failed'); } }
    finally { if (view === v) { v.saving = false; choice.disabled = false; close.disabled = false; } }
  }
  choice.addEventListener('change', save); close.addEventListener('click', () => dismiss());
  const keydown = e => {
    if (!view) return; e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); dismiss(); return; }
    if (e.key === 'Tab') { const els = [...box.querySelectorAll('summary,button:not(:disabled),input:not(:disabled),[tabindex="0"]')].filter(el => !el.hidden); const first = els[0], last = els.at(-1); if (e.shiftKey && (document.activeElement === first || document.activeElement === document.getElementById('faqTitle'))) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
  };
  win.addEventListener('keydown', keydown, true); win.addEventListener('keyup', e => { if (view) e.stopImmediatePropagation(); }, true);
  win.addEventListener('spacehunt-language', () => { if (view) renderFacts(view); });
  return {
    manual() { if (view && view.key !== keyOf(getAuth())) dismiss(true); return show(getAuth() && { ...getAuth() }); },
    afterSignIn(auth) {
      const key = keyOf(auth); if (!key || key !== keyOf(getAuth())) return Promise.resolve();
      if (once.has(key)) return once.get(key);
      if (view && view.key !== key) dismiss(true);
      const gen = generation, task = (async () => { if (isActiveHunt()) return; const pref = await preference(auth); if (gen !== generation || key !== keyOf(getAuth()) || isActiveHunt() || pref.hidden) return; await show({ ...auth }, pref); })();
      once.set(key, task); return task;
    },
    reset() { generation++; dismiss(true); },
    isOpen: () => !!view
  };
}
