/* t1511u: variant A panel scroll cue.
   t1512u: when a nested scroller is at its edge (or does not overflow),
   pass wheel / touch / drag to the nearest outer t1511 panel.
   t1663u: lerp mouse-wheel notches; trackpad pixel deltas stay native. */
(function () {
  'use strict';

  var SELECTORS = [
    '#profileBox .box',
    '#statsBox .box',
    '#faqBody',
    '#whatsNewBody',
    '#orList',
    '#orCard .orInner',
    '#saBox .saBody',
    '#ravenGateBox .box',
    '#sectorFullBox .box',
    '#mainMenu'
  ];
  var FADE_H = 88;
  var EPS = 12;
  var bound = new Map();

  function t(id, fallback) {
    try {
      if (globalThis.SpaceHuntI18n && typeof SpaceHuntI18n.t === 'function') {
        return SpaceHuntI18n.t(id);
      }
    } catch (e) {}
    return fallback;
  }

  function isShown(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest('[hidden]')) return false;
    var cur = el;
    while (cur && cur.nodeType === 1) {
      var cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      cur = cur.parentElement;
    }
    var r = el.getBoundingClientRect();
    return r.width >= 32 && r.height >= 32;
  }

  function overflows(el) {
    return el.scrollHeight - el.clientHeight > EPS;
  }

  function atBottom(el) {
    return el.scrollTop + el.clientHeight >= el.scrollHeight - EPS;
  }

  function stackZ(el) {
    var z = 0;
    var cur = el;
    while (cur && cur.nodeType === 1) {
      var cs = getComputedStyle(cur);
      if (cs.position !== 'static') {
        var n = parseInt(cs.zIndex, 10);
        if (!isNaN(n) && n > z) z = n;
      }
      cur = cur.parentElement;
    }
    return Math.max(z + 2, 30);
  }

  function buildHint() {
    var wrap = document.createElement('div');
    wrap.className = 'shHint';
    wrap.hidden = true;
    wrap.setAttribute('data-sh-hint', '');

    var fade = document.createElement('div');
    fade.className = 'shHintFade';
    fade.setAttribute('aria-hidden', 'true');

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shHintChip';
    btn.setAttribute('data-i18n-aria-label', 'm1562');
    btn.setAttribute('aria-label', t('m1562', 'Scroll down one page'));

    var chev = document.createElement('span');
    chev.className = 'shHintChev';
    chev.setAttribute('aria-hidden', 'true');

    var label = document.createElement('span');
    label.className = 'shHintLabel';
    label.setAttribute('data-i18n', 'm1561');
    label.textContent = t('m1561', 'Scroll');

    btn.appendChild(chev);
    btn.appendChild(label);
    wrap.appendChild(fade);
    wrap.appendChild(btn);
    return wrap;
  }

  function sync(state) {
    var el = state.el;
    var hint = state.hint;
    if (!el.isConnected) {
      hint.hidden = true;
      return;
    }
    var show = isShown(el) && overflows(el) && !atBottom(el);
    if (!show) {
      hint.hidden = true;
      return;
    }
    var r = el.getBoundingClientRect();
    var h = Math.min(FADE_H, Math.max(56, Math.round(r.height * 0.22)));
    var z = String(stackZ(el));
    var left = Math.round(r.left) + 'px';
    var width = Math.round(r.width) + 'px';
    var top = Math.round(r.bottom - h) + 'px';
    var height = h + 'px';
    if (hint.style.zIndex !== z) hint.style.zIndex = z;
    if (hint.style.left !== left) hint.style.left = left;
    if (hint.style.width !== width) hint.style.width = width;
    if (hint.style.top !== top) hint.style.top = top;
    if (hint.style.height !== height) hint.style.height = height;
    hint.hidden = false;
    if (globalThis.SpaceHuntI18n && typeof SpaceHuntI18n.refresh === 'function') {
      SpaceHuntI18n.refresh(hint);
    }
  }

  function scrollOuterPage(el) {
    var page = Math.max(48, Math.floor(el.clientHeight * 0.92));
    el.scrollBy({ top: page, behavior: 'smooth' });
  }

  function bind(el) {
    if (bound.has(el)) return;
    var hint = buildHint();
    document.body.appendChild(hint);
    var state = { el: el, hint: hint, ro: null };
    bound.set(el, state);
    var update = function () { sync(state); };
    el.addEventListener('scroll', update, { passive: true });
    hint.querySelector('.shHintChip').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      scrollOuterPage(el);
    });
    var ro = new ResizeObserver(update);
    ro.observe(el);
    state.ro = ro;
    el.addEventListener('toggle', update, true);
    update();
  }

  function discover() {
    for (var i = 0; i < SELECTORS.length; i++) {
      var nodes = document.querySelectorAll(SELECTORS[i]);
      for (var j = 0; j < nodes.length; j++) bind(nodes[j]);
    }
    bound.forEach(function (state, el) {
      if (!el.isConnected) {
        if (state.hint && state.hint.parentNode) state.hint.parentNode.removeChild(state.hint);
        if (state.ro) state.ro.disconnect();
        bound.delete(el);
      } else {
        sync(state);
      }
    });
  }

  function closestPanel(node) {
    var el = node;
    if (el && el.nodeType !== 1) el = el.parentElement;
    while (el) {
      for (var i = 0; i < SELECTORS.length; i++) {
        try {
          if (el.matches(SELECTORS[i])) return el;
        } catch (err) {}
      }
      el = el.parentElement;
    }
    return null;
  }

  function panelForHint(node) {
    var hint = node && node.closest && node.closest('.shHint');
    if (!hint) return null;
    var found = null;
    bound.forEach(function (state) {
      if (state.hint === hint) found = state.el;
    });
    return found;
  }

  function overflowY(el) {
    if (!el || el.nodeType !== 1) return false;
    var s = getComputedStyle(el);
    return s.overflowY === 'auto' || s.overflowY === 'scroll';
  }

  function maxScrollY(el) {
    return Math.max(0, el.scrollHeight - el.clientHeight);
  }

  function scrollPosY(el) {
    return (smooth.el === el) ? smooth.target : el.scrollTop;
  }

  function canConsumeY(el, dy) {
    if (!el || !dy) return false;
    var max = maxScrollY(el);
    if (max <= EPS) return false;
    var top = scrollPosY(el);
    if (dy > 0 && top >= max - EPS) return false;
    if (dy < 0 && top <= EPS) return false;
    return true;
  }

  function setScrollY(el, top) {
    var max = maxScrollY(el);
    var next = Math.max(0, Math.min(max, top));
    el.scrollTop = next;
    return next;
  }

  function wheelDeltaY(e) {
    var dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= 800;
    return dy;
  }

  function scrollersToPanel(from, panel) {
    var list = [];
    var el = from && from.nodeType === 1 ? from : from && from.parentElement;
    while (el) {
      if (overflowY(el)) list.push(el);
      if (el === panel) break;
      el = el.parentElement;
    }
    return list;
  }

  // t1663u: mouse-wheel notches jump in a short burst then sit still.
  // Accumulate a target and lerp (~0.18/frame). Trackpad/touch (small
  // pixel deltas) and prefers-reduced-motion keep native / instant motion.
  var LERP = 0.18;
  var PIXEL_FINE = 50;
  var reduceMotion = false;
  try {
    var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq) {
      reduceMotion = !!mq.matches;
      if (mq.addEventListener) mq.addEventListener('change', function (ev) { reduceMotion = ev.matches; });
      else if (mq.addListener) mq.addListener(function (ev) { reduceMotion = ev.matches; });
    }
  } catch (err) {}

  var smooth = { el: null, target: 0, raf: 0 };

  function stopSmooth() {
    if (smooth.raf) cancelAnimationFrame(smooth.raf);
    smooth.raf = 0;
    smooth.el = null;
  }

  function tickSmooth() {
    smooth.raf = 0;
    var el = smooth.el;
    if (!el || !el.isConnected) { smooth.el = null; return; }
    var max = maxScrollY(el);
    if (smooth.target > max) smooth.target = max;
    if (smooth.target < 0) smooth.target = 0;
    var cur = el.scrollTop;
    var diff = smooth.target - cur;
    if (Math.abs(diff) < 0.5) {
      el.scrollTop = smooth.target;
      smooth.el = null;
      return;
    }
    el.scrollTop = cur + diff * LERP;
    smooth.raf = requestAnimationFrame(tickSmooth);
  }

  function applyWheel(el, dy, instant) {
    if (instant) {
      if (smooth.el === el) stopSmooth();
      setScrollY(el, el.scrollTop + dy);
      return;
    }
    if (smooth.el !== el) {
      if (smooth.raf) cancelAnimationFrame(smooth.raf);
      smooth.raf = 0;
      smooth.el = el;
      smooth.target = el.scrollTop;
    }
    var max = maxScrollY(el);
    smooth.target = Math.max(0, Math.min(max, smooth.target + dy));
    if (!smooth.raf) smooth.raf = requestAnimationFrame(tickSmooth);
  }

  function isFinePixelWheel(e, dy) {
    return e.deltaMode === 0 && Math.abs(dy) < PIXEL_FINE;
  }

  function onWheel(e) {
    if (e.ctrlKey || e.defaultPrevented) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    var dy = wheelDeltaY(e);
    if (!dy) return;

    var fromHint = panelForHint(e.target);
    var panel = fromHint || closestPanel(e.target);
    if (!panel) return;

    var target = null;
    var innerMost = null;
    if (fromHint === panel) {
      innerMost = panel;
      if (canConsumeY(panel, dy)) target = panel;
    } else {
      var chain = scrollersToPanel(e.target, panel);
      innerMost = chain[0] || panel;
      if (!chain.length) {
        if (canConsumeY(panel, dy)) target = panel;
      } else {
        for (var i = 0; i < chain.length; i++) {
          if (canConsumeY(chain[i], dy)) { target = chain[i]; break; }
        }
      }
    }
    if (!target) return;

    var fine = isFinePixelWheel(e, dy);
    var instant = reduceMotion || fine;
    // Innermost + trackpad/reduced-motion: let the browser scroll natively.
    // Hint hits and chained outer panels still need preventDefault.
    if (instant && !fromHint && target === innerMost) {
      if (smooth.el === target) stopSmooth();
      return;
    }
    e.preventDefault();
    applyWheel(target, dy, instant);
  }

  var drag = null;

  function onPointerDown(e) {
    if (e.isPrimary === false) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select, .shHintChip')) return;
    stopSmooth();
    var panel = closestPanel(e.target);
    if (!panel) return;
    var chain = scrollersToPanel(e.target, panel);
    var inner = null;
    for (var i = 0; i < chain.length; i++) {
      if (chain[i] !== panel) { inner = chain[i]; break; }
    }
    if (!inner) return;
    drag = {
      id: e.pointerId,
      y0: e.clientY,
      inner: inner,
      panel: panel,
      i0: inner.scrollTop,
      p0: panel.scrollTop
    };
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var wanted = drag.i0 - (e.clientY - drag.y0);
    var max = maxScrollY(drag.inner);
    var clamped = Math.max(0, Math.min(max, wanted));
    var leftover = wanted - clamped;
    setScrollY(drag.panel, drag.p0 + leftover);
  }

  function onPointerUp(e) {
    if (!drag) return;
    if (e && e.pointerId != null && e.pointerId !== drag.id) return;
    drag = null;
  }

  function boot() {
    discover();
    var mo = new MutationObserver(function () {
      if (boot._q) return;
      boot._q = true;
      requestAnimationFrame(function () {
        boot._q = false;
        discover();
      });
    });
    mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    window.addEventListener('resize', discover);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', discover);
    document.addEventListener('spacehunt-language', discover);
    // t1662u: a capturing scroll listener must not run discover() on every event —
    // querySelectorAll + getComputedStyle + getBoundingClientRect made #pfShips stutter.
    window.addEventListener('scroll', function () {
      if (boot._sq) return;
      boot._sq = true;
      requestAnimationFrame(function () {
        boot._sq = false;
        bound.forEach(function (state) { sync(state); });
      });
    }, true);

    document.addEventListener('wheel', onWheel, { capture: true, passive: false });
    document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
    window.addEventListener('pointerup', onPointerUp, { capture: true, passive: true });
    window.addEventListener('pointercancel', onPointerUp, { capture: true, passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
