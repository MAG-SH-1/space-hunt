(function () {
  const ls = document.getElementById('loadScreen'), img = ls.querySelector('.lsLogo');
  let paidWait = false;
  try { const v = JSON.parse(sessionStorage.getItem('hunt.waitSeat') || 'null'); paidWait = !!(v && v.at && v.session && v.address && Date.now() - v.at < 40 * 60 * 1000); if (paidWait) { const au = JSON.parse(localStorage.getItem('hunt.auth') || 'null'); if (au && au.address && au.address !== v.address) paidWait = false; } } catch (_) {}   // t2511: seat must carry session + this player's address
  if (paidWait) {
    document.body.classList.add('huntwait-boot', 'huntwait');
    if (ls) { ls.style.display = 'none'; ls.classList.remove('in'); }
    import('./hunt-wait-block.mjs?v=t2497-wait-v7-t2625-hud-v1-t2627-timer-v1-t2721u-s121-v3-t2800-v4-t2801v3').then(m => { try { m.mountShell(); } catch (_) {} }).catch(() => {});
  }
  const show = () => { if (!paidWait) ls.classList.add('in'); };
  if (img.complete) requestAnimationFrame(show); else { img.onload = show; img.onerror = show; }
  let gone = false;
  window.__loadMsg = t => { const m = document.getElementById('lsMsg'); if (m && !gone) m.textContent = t; };

  // t1926: do not open the ticket pending window or hide the load screen until main.js is ready.
  // A leftover hunt.buyTicket flag only keeps the lobby background; main.js starts the pending watch.
  try {
    const v = +sessionStorage.getItem('hunt.buyTicket');
    if (v > 1e12 && Date.now() - v < 120000) document.body.classList.add('hubbg');
    else sessionStorage.removeItem('hunt.buyTicket');
  } catch (_) {}

  // t1875: as soon as the game is ready, the lobby is usable. No 0.9 s hold and no 0.75 s wait
  // before removing body.loading (that hid every menu). The logo may still fade via CSS.
  window.__loadDone = function () {
    if (gone) return; gone = true;
    ls.classList.add('out');
    const b = document.body; b.classList.add('lsReveal'); b.classList.remove('loading');
    setTimeout(() => b.classList.remove('lsReveal'), 450);
    setTimeout(() => { ls.style.display = 'none'; }, 700);
  };
  // t761u (капитан): «Выход» из сессии — тот же экран загрузки (фон хаба + логотип), без старой CRT-заставки и кнопки «В меню»; через ~0.7 с сам уходит в хаб
  window.__loadReplay = function (text, then) {
    ls.style.display = ''; ls.classList.remove('out'); ls.classList.add('in');
    const m = document.getElementById('lsMsg'); if (m) m.textContent = text || globalThis.SpaceHuntI18n.t("m0326");
    document.body.classList.add('loading');
    setTimeout(() => { try { then && then(); } catch (_) { location.reload(); } }, 700);
  };
  // страховка: модуль упал / сеть висит — не держать экран вечно
  setTimeout(() => { if (!gone) { window.__loadMsg(globalThis.SpaceHuntI18n.t("m0758")); } }, 30000);
  setTimeout(() => window.__loadDone(), 60000);
})();
