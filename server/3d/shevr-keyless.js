// t1738 SH+Evr keyless panel: shows the plain payment request behind the QR (pool, amount, destination tag, network) with copy
// buttons and a Xaman link. No Xaman API: the bank hook on Xahau sees the payment and the server reads the ledger.
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const short = a => (a && a.length > 14 ? a.slice(0, 8) + '…' + a.slice(-6) : a || '');
  const netName = n => n === 'XAHAUTESTNET' ? 'Xahau Testnet' : n === 'XAHAU' ? 'Xahau' : (n || 'Xahau');
  function copyBtn(v) { return `<button type="button" class="kpC" data-copy="${esc(v)}">Copy</button>`; }
  // d: { kind:'login'|'ticket', pool, amount, tag, network, web, expiresAt, sid }
  function render(el, d) {
    if (!el) return;
    if (!d) { el.hidden = true; el.innerHTML = ''; return; }
    const login = d.kind === 'login';
    // t1893: sign-in and ticket payment are Xaman only — no “Other wallet (Xahau)” / xrpl: link.
    el.innerHTML =
      `<div class="kpH"><span>${login ? 'Keyless sign-in' : 'Ticket payment'}</span><span class="kpT">${esc(netName(d.network))}</span></div>` +
      `<div class="kpRow"><span class="kpK">Send</span><span class="kpV"><b>${esc(d.amount)}</b> XAH</span>${copyBtn(d.amount)}</div>` +
      `<div class="kpRow"><span class="kpK">To (bank)</span><span class="kpV" title="${esc(d.pool)}">${esc(short(d.pool))}</span>${copyBtn(d.pool)}</div>` +
      `<div class="kpRow"><span class="kpK">Dest. tag</span><span class="kpV"><b>${esc(d.tag)}</b></span>${copyBtn(d.tag)}</div>` +
      `<p class="kpN">${login
        ? 'Scan with <b>Xaman</b> (network ' + esc(netName(d.network)) + ') and send. The bank hook checks your raven licence and returns the drop; this browser signs in as the wallet that paid. The code works once and expires in 5 minutes. Signing in here signs you out on your other devices.'
        : 'Pay <b>only from the wallet you signed in with</b>. The bank hook gives the seat to the wallet that pays: a payment from another wallet seats that wallet, not you. Wrong amount, closed sales or a full sector are rejected on-ledger and nothing leaves your wallet.'}</p>` +
      `<div class="kpA"><a href="${esc(d.web)}" target="_blank" rel="noopener">Open in Xaman</a></div>`;
    el.hidden = false;
    el.querySelectorAll('button.kpC').forEach(b => b.onclick = () => {
      const v = b.getAttribute('data-copy');
      Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(v)).then(() => { b.classList.add('ok'); b.textContent = 'Copied'; setTimeout(() => { b.classList.remove('ok'); b.textContent = 'Copy'; }, 1400); }).catch(() => {});
    });
  }
  window.ShevrKeyless = { render };
})();
