// t1791: one playing tab per browser. A BroadcastChannel + localStorage heartbeat lock. A second tab of the same browser
// shows "Space Hunt is open in another tab" with "Play here"; that button claims the lock and reloads this tab, the other tab
// goes quiet (no input, no reconnect) and the server hands the ship over to the new tab by the same browser's resume key.
(() => {
  'use strict';
  const KEY = 'hunt.tabLock.t1791', CLAIM = 'hunt.tabClaim.t1791', CH = 'hunt-tab-t1791', BEAT = 1500, FRESH = 5000, PING_MS = 700;
  const me = (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
  let owner = false, blocked = false, box = null, claimAt = 0;
  const blockedCbs = [];
  let bc = null; try { if (typeof BroadcastChannel === 'function') bc = new BroadcastChannel(CH); } catch (_) { bc = null; }
  const post = m => { try { bc && bc.postMessage(m); } catch (_) {} };
  const read = () => { try { const l = JSON.parse(localStorage.getItem(KEY) || 'null'); return l && typeof l.id === 'string' ? l : null; } catch (_) { return null; } };
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify({ id: me, at: Date.now() })); } catch (_) {} };
  const fresh = l => !!l && l.id !== me && Date.now() - (Number(l.at) || 0) < FRESH;

  function ui() {
    if (box) return box;
    box = document.createElement('div'); box.id = 'tabLockBox'; box.hidden = true;
    const card = document.createElement('div'); card.className = 'tlCard';
    const h = document.createElement('div'); h.className = 'tlH'; h.textContent = 'Space Hunt is open in another tab';
    const p = document.createElement('p'); p.className = 'tlP'; p.textContent = 'Only one tab can play at a time. Your sign-in, ship and hold move with you to the tab that plays.';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tlBtn'; b.id = 'tabLockPlay'; b.textContent = 'Play here';
    b.onclick = playHere;
    card.append(h, p, b); box.append(card);
    (document.body || document.documentElement).appendChild(box);
    return box;
  }
  function show() {
    const go = () => { ui().hidden = false; document.documentElement.classList.add('tablocked'); try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) {} };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
  }
  function hide() { if (box) box.hidden = true; document.documentElement.classList.remove('tablocked'); }
  function take() { owner = true; blocked = false; claimAt = Date.now(); write(); hide(); post({ t: 'claim', id: me, at: claimAt }); }
  function yieldTo() {
    if (blocked) return;
    owner = false; blocked = true; show();
    for (const f of blockedCbs) { try { f(); } catch (_) {} }
  }
  function playHere() {
    try { sessionStorage.setItem(CLAIM, '1'); } catch (_) {}
    post({ t: 'claim', id: me, at: Date.now() + 1 }); write();
    location.reload();
  }
  if (bc) bc.onmessage = ev => {
    const m = ev && ev.data; if (!m || typeof m !== 'object' || m.id === me) return;
    if (m.t === 'ping' && m.to === me && owner) post({ t: 'pong', id: me });
    else if (m.t === 'claim' && !blocked) {   // the newest claim wins (ties: larger id) — two tabs opened at once never both go quiet
      const at = Number(m.at) || 0;
      if (!owner || at > claimAt || (at === claimAt && String(m.id) > me)) yieldTo();
      else post({ t: 'claim', id: me, at: claimAt });
    }
  };
  function decide() {
    let claimed = false; try { claimed = sessionStorage.getItem(CLAIM) === '1'; sessionStorage.removeItem(CLAIM); } catch (_) {}
    const l = read();
    if (claimed || !fresh(l)) { take(); return; }
    if (!bc) { blocked = true; show(); return; }   // no BroadcastChannel: a fresh heartbeat of another tab = busy
    let answered = false;
    const onPong = ev => { const m = ev && ev.data; if (m && m.t === 'pong' && m.id === l.id) answered = true; };
    bc.addEventListener('message', onPong);
    post({ t: 'ping', id: me, to: l.id });
    setTimeout(() => { bc.removeEventListener('message', onPong); if (owner || blocked) return; if (answered) { blocked = true; show(); } else take(); }, PING_MS);
  }
  setInterval(() => {
    if (owner) { const l = read(); if (fresh(l)) yieldTo(); else write(); }
    else if (blocked && !box) show();
  }, BEAT);
  addEventListener('pagehide', () => { if (owner) { const l = read(); if (l && l.id === me) try { localStorage.removeItem(KEY); } catch (_) {} } });
  addEventListener('pageshow', ev => { if (ev && ev.persisted) { owner = false; blocked = false; decide(); } });
  // A quiet tab takes no game input (the overlay itself stays clickable).
  const guard = e => { if (!blocked) return; if (box && e.target && box.contains(e.target)) return; e.stopImmediatePropagation(); if (e.cancelable && e.type !== 'keyup') e.preventDefault(); };
  for (const t of ['keydown', 'keyup', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu']) addEventListener(t, guard, { capture: true, passive: false });
  window.ShTabLock = { blocked: () => blocked, owner: () => owner, onBlocked: f => { if (typeof f === 'function') { blockedCbs.push(f); if (blocked) try { f(); } catch (_) {} } }, playHere };
  decide();
})();
