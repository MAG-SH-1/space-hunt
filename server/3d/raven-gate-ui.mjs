// t1450u: "Sector gate locked" popup for a signed-in pilot without an active raven licence (Odin's Eyes defence protocol).
// Frontend only. Auto-opens once per browser session per address; opens again on a click on the locked Player / Start button.
export function createRavenGateUI({ document = globalThis.document, onSpectate = () => {} } = {}) {
  const box = document.getElementById('ravenGateBox');
  if (!box) return { maybeOpen() {}, open() {}, hide() {}, get visible() { return false; } };
  const KEY = 'hunt.ravenGate.shown.';
  let lastFocus = null;
  const visible = () => box.classList.contains('isOn');
  function hide() { if (!visible()) return; box.classList.remove('isOn'); box.setAttribute('aria-hidden', 'true'); try { lastFocus && lastFocus.focus && lastFocus.focus(); } catch (_) {} lastFocus = null; }
  function open() {
    if (visible()) return;
    lastFocus = document.activeElement;
    box.classList.add('isOn'); box.removeAttribute('aria-hidden');
    const f = box.querySelector('.rgPri'); try { f && f.focus({ preventScroll: true }); } catch (_) {}
  }
  function maybeOpen(address) {
    if (!address) return;
    const b = document.body;
    if (b && (b.classList.contains('inhunt') || b.classList.contains('authcloak'))) return;
    let seen = false; try { seen = sessionStorage.getItem(KEY + address) === '1'; sessionStorage.setItem(KEY + address, '1'); } catch (_) {}
    if (!seen) open();
  }
  box.addEventListener('click', e => { if (e.target === box) hide(); });
  box.querySelectorAll('[data-rg="close"]').forEach(el => el.addEventListener('click', hide));
  const spec = box.querySelector('[data-rg="spectate"]');
  if (spec) spec.addEventListener('click', () => { hide(); try { onSpectate(); } catch (_) {} });
  addEventListener('keydown', e => { if (visible() && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); hide(); } }, true);
  // disabled buttons swallow click, pointer events still arrive
  let lastTap = 0;
  const onLocked = e => {
    const t = e.target && e.target.closest && e.target.closest('#roleHunter.gated,#startBtn.gated');
    if (!t || !t.disabled) return;
    const now = Date.now(); if (now - lastTap < 400) return; lastTap = now;
    open();
  };
  document.addEventListener('pointerup', onLocked, true);
  document.addEventListener('click', onLocked, true);
  return { maybeOpen, open, hide, get visible() { return visible(); } };
}
