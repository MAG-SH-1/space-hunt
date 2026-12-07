// t1351u: lobby «Космический банк» badge (variant A). Display only — reads stats already served by /api/hunt-room
// (hub poll fetchRoomClock, every 5 s) and the in-sector WebSocket {t:'stats'}; no own requests, no bank logic.
// t1362u: variant B «Count» — when a new pool value arrives the number counts through intermediate whole values
// (ease-out, 0.45 s for ±1 … ≤0.9 s for big jumps) with a short pop; font scale and width glide so XAH never jumps.
// render() stays the source of truth for the settled text/unit/caption/--fs; the animation only plays between two
// finite values of the same unit. Instant swap: prefers-reduced-motion, hidden tab, badge not visible, first paint/«—»,
// language change, resize.
// t1403u: hidden badge / background tab no longer swaps silently — the old digits stay and count to the new value once visible.
// A missing bank (server between sessions) is held by main.js (feedBankBadge) instead of flashing «—».
// t1414u: two prize lines — gold «In this hunt» (stats.placed) and cyan «Next hunt pool» (stats.nextHunt). t1362 count
// animation runs on both amounts independently. stats.bank is still accepted as a fallback for the gold line.
// t1416u: CSS centered both amounts in the 296–726 band (superseded by t1420).
// t1418u: hide «in 0 treasures» while loot is still pending (post-hunt / idle before re-seed).
// t1432u: drop the «next hunt» / «следующая охота» caption beside the reserve row;
// reserve label, number and t1420 layout stay. stats.nextHunt (the amount) is unchanged.
// t1420u: amounts left-aligned in one column just after the label column; captions in a second
// column after the wider amount. layout() measures EN/RU labels and 0 / 12,345 so nothing
// clips or overlaps inside the widened 5-slice frame. layout() no longer recenters.
// t1921u: path 1 — gold line stays tickets + leftover; hint «Treasure forms from tickets» /
// «Клад соберётся из билетов» only while that gold value is 0. Frame design 1480×400 so
// EN/RU strings sit inside the rails with padding at desktop and narrow widths.
// t1922u: labels and reserve stay clear of the rails and diamond; title is padded
// inside the widened crown plate; vault icon is centred in the left bay.
// t1925u: frame 1680×340 and --bw 680 so 12,345 + treasure captions fit; vault is
// centred in the measured left bay (outer left rail to inner divider, body rails).
// t1926b: width back to 1480 / 600px; height 400u so EN/RU text clears the rails;
// vault re-centred in the measured left bay at the new height.
// t1927u: vault is large again (full inner height) and shifted right of the left rail;
// labels and amounts shift right so the bank numbers sit in the middle of the frame.
// t1928u: text block dropped below the inner top border; frame height 440u; vault and width unchanged.
const TXT = {
  ru: { title: 'Космический банк', live: 'онлайн', inHunt: 'В этой охоте', carried: 'перенесено с прошлой охоты', reserve: 'Пул следующей охоты', aria: 'Космический банк',
        ticketHint: 'Клад соберётся из билетов',
        treasures: n => n === 1 ? 'в 1 кладе' : 'в ' + n + ' кладах' },
  en: { title: 'Cosmic bank', live: 'online', inHunt: 'In this hunt', carried: 'carried over from last hunt', reserve: 'Next hunt pool', aria: 'Cosmic bank',
        ticketHint: 'Treasure forms from tickets',
        treasures: n => n === 1 ? 'in 1 treasure' : 'in ' + n + ' treasures' },
};
let el = null, last = null;
const lang = () => (document.documentElement.lang === 'ru' ? 'ru' : 'en');
const tag = () => { try { return globalThis.SpaceHuntI18n.localeTag(); } catch (_) { return lang() === 'ru' ? 'ru-RU' : 'en-US'; } };
function set(node, v) { if (node && node.textContent !== v) node.textContent = v; }
// ---- t1362u count animation state ----
const POP_MS = 380, POP_SCALE = 0.035, POP_BRIGHT = 0.25, W_TAU = 70;
let shown = null;   // gold line: { x, unit, lang, num }
let rShown = null;  // cyan line: { x, unit, lang, num }
let anim = null, rAnim = null;    // running count animations
let meas = null; const mcache = new Map();
const now = () => (globalThis.performance && performance.now ? performance.now() : Date.now());
const raf = f => (globalThis.requestAnimationFrame ? requestAnimationFrame(f) : setTimeout(() => f(now()), 16));
const caf = id => (globalThis.cancelAnimationFrame ? cancelAnimationFrame(id) : clearTimeout(id));
const reduced = () => { try { return !!(globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; } };
const visible = () => { try { return !document.hidden && el.getClientRects().length > 0; } catch (_) { return false; } };
const easeOut = t => 1 - Math.pow(1 - t, 4);
function fmtAmt(v, xah) {
  if (!Number.isFinite(v)) return { num: '—', unit: '', x: NaN };
  if (xah) { const x = Math.round(v * 100) / 100; return { num: x.toLocaleString(tag(), { maximumFractionDigits: 2, minimumFractionDigits: 0 }), unit: 'XAH', x }; }
  const x = Math.max(0, Math.round(v)); return { num: x.toLocaleString(tag()), unit: '◉', x };
}
const DESIGN_H = 440;   // t1928u: must match CSS height: calc(var(--u) * 440); width 1480
function thisHuntPlaced(st) {   // t1921 path 1: gold = tickets + leftover, even if the server empty-gap parked leftover on nextHunt
  const p = st && st.placed != null ? Number(st.placed) : (st ? Number(st.bank) : NaN);
  const live = st && (st.phase === 'hunt' || st.phase === 'extract');
  if (live || !st || st.hookV05 !== true) return p;
  if (Number.isFinite(p) && p > 0) return p;
  const tickets = Math.max(0, Number(st.tickets) || 0);
  const next = st.nextHunt != null ? Number(st.nextHunt) : NaN;
  const leftover = Number.isFinite(Number(st.nextHuntPool)) ? Number(st.nextHuntPool)
    : (Number.isFinite(next) ? next : 0);
  if (leftover > 0) return Math.max(0, Math.floor(leftover + tickets));
  return p;
}
function target(st) {   // settled text for both prize lines + the numeric values they represent
  const xah = !!(st && (st.bankUnit === 'xah' || st.bankSource === 'ledger'));
  const live = !!(st && (st.phase === 'hunt' || st.phase === 'extract'));
  const next0 = st && st.nextHunt != null ? Number(st.nextHunt) : NaN;
  let p = thisHuntPlaced(st);
  // t2560 bug5: before the hunt the big value is the whole pool that becomes treasure = session bank (tickets) + game pool G (stats.nextHunt;
  // bonus B moves G into the session bank after K). In the hunt the session bank already holds it. The separate 'Next hunt pool' row is gone.
  // t2655 (captain 06.12): cluster stats carry potXah -> 'In this hunt' is the pot this hunt holds now (tickets, + house share B once moved), never G.
  // t2700u (captain 07.12): the pot shown = tickets + the carried free game pool. Bank hook v0.7.6: R puts bank - payouts (unwon pot) back
  // into G; after K the cluster moves ALL of G in whole XAH into the session (op B, ops-policy bonusAmount). treasuryXah (sh-cluster.js) is
  // floor(gameXah) before B and bankXah - tickets after B, so tickets + treasuryXah never counts G twice. Same ledger data for every player.
  let carry = 0;
  if (st && Number.isFinite(Number(st.potXah)) && Number.isFinite(Number(st.ticketsXah)) && Number.isFinite(Number(st.treasuryXah))) {
    const tk = Math.max(0, Number(st.ticketsXah)), tr = Math.max(0, Number(st.treasuryXah));
    p = Math.round((tk + tr) * 1e6) / 1e6; carry = tr;
  }
  else if (st && Number.isFinite(Number(st.potXah))) p = Number(st.potXah);
  else if (!live && st && st.hookV05 !== true && Number.isFinite(next0) && next0 > 0) p = (Number.isFinite(p) ? p : 0) + next0;
  const H = fmtAmt(p, xah);
  let meta = '';
  const rawPlaced = st && st.placed != null ? Number(st.placed) : NaN;
  const countForMeta = Number.isFinite(rawPlaced) && rawPlaced > 0 ? Number(st.placedCount) : NaN;
  if (st && Number.isFinite(p) && Number.isFinite(countForMeta) && Math.round(countForMeta) > 0) meta = TXT[lang()].treasures(Math.max(0, Math.round(countForMeta)));
  let y = NaN;   // t2560 bug5: reserve row removed (value folded into the main amount before the hunt)
  // if we moved empty-gap leftover onto the gold line, do not also show it as the reserve
  const R = fmtAmt(y, xah || (st && st.bankUnit === 'xah'));
  return { num: H.num, unit: H.unit, x: H.x, meta, rnum: R.num, runit: R.unit, rx: R.x, carry };
}
function natW(s) {   // text width at --fs:1 (px); scales linearly with --fs
  if (mcache.has(s)) return mcache.get(s);
  if (!meas) { meas = document.createElement('span'); meas.className = 'bbNum'; meas.setAttribute('aria-hidden', 'true'); meas.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;--fs:1'; el.appendChild(meas); }
  meas.textContent = s; const w = meas.getBoundingClientRect().width || 0;
  if (mcache.size > 300) mcache.clear(); mcache.set(s, w); return w;
}
function clearFx(n) { n.style.removeProperty('width'); n.style.removeProperty('transform'); n.style.removeProperty('transform-origin'); n.style.removeProperty('filter'); }
function stopAnim() {
  if (!anim) return;
  caf(anim.id); const n = el && el.querySelector('.bbNum'); anim = null;
  if (n) { clearFx(n); n.dataset.fit = ''; }   // force the settled --fs to be recomputed
}
function stopRanim() {
  if (!rAnim) return;
  caf(rAnim.id); const n = el && el.querySelector('.bbResNum'); rAnim = null;
  if (n) { n.style.removeProperty('transform'); n.style.removeProperty('filter'); }
}
function fit(n, a, num) {   // t1351 length rule; t1420 no longer clips to a fixed band — layout() shrinks further
  const len = num.replace(/[\s,. ]/g, '').length;
  const fs = len <= 4 ? '1' : len <= 6 ? '.86' : len <= 8 ? '.7' : '.58';
  if (n && (n.dataset.fit !== num + '|' + innerWidth + 'x' + innerHeight)) {
    n.style.setProperty('--fs', fs);
    n.dataset.fit = num + '|' + innerWidth + 'x' + innerHeight;
  }
}
function ensureFrame() {
  if (!el || el.querySelector('.bbFrameL')) return;
  const frag = document.createDocumentFragment();
  for (const c of ['bbFrameMid', 'bbFrameL', 'bbFrameR', 'bbFrameC']) {
    const s = document.createElement('span'); s.className = c; s.setAttribute('aria-hidden', 'true'); frag.appendChild(s);
  }
  el.insertBefore(frag, el.firstChild);
}
function ensureHint() {
  if (!el || el.querySelector('.bbHint')) return;
  const s = document.createElement('span'); s.className = 'bbHint'; s.hidden = true;
  const rule = el.querySelector('.bbRule');
  el.insertBefore(s, rule || null);
}
function layout() {   // t1420u: one number column after the labels, one caption column after the wider amount
  if (!el) return;
  const box = el.getBoundingClientRect();
  if (box.width < 20 || box.height < 10) return;
  const u = box.height / DESIGN_H;
  const gap = Math.max(5, u * 14);
  const padR = Math.max(12, u * 161);
  const contentL = u * 400;
  const q = s => el.querySelector(s);
  const title = q('.bbTitle'), plate = q('.bbFrameC');
  el.style.setProperty('--tfs', '1');
  if (title && plate && title.textContent) {
    const pad = Math.max(8, u * 36);
    let tfs = 1;
    for (let i = 0; i < 14; i++) {
      const limit = plate.getBoundingClientRect().width - 2 * pad;
      if (limit < 8 || title.getBoundingClientRect().width <= limit + 0.5) break;
      tfs = Math.round((tfs - 0.05) * 100) / 100;
      if (tfs < 0.55) { tfs = 0.55; el.style.setProperty('--tfs', String(tfs)); break; }
      el.style.setProperty('--tfs', String(tfs));
    }
  }
  const labH = q('.bbHuntLab'), labR = q('.bbResLab');
  const amt = q('.bbAmt'), ram = q('.bbResAmt');
  const n = q('.bbNum'), rn = q('.bbResNum');
  const meta = q('.bbHuntMeta'), cap = q('.bbResCap'), live = q('.bbLive'), hint = q('.bbHint');
  const relRight = node => node && node.getClientRects().length ? node.getBoundingClientRect().right - box.left : contentL;
  const relLeft = node => node && node.getClientRects().length ? node.getBoundingClientRect().left - box.left : contentL;
  const relW = node => node && node.getClientRects().length ? node.getBoundingClientRect().width : 0;
  const labEdge = Math.max(relRight(labH), relRight(labR), contentL);
  const minNumX = Math.max(contentL, labEdge + gap);
  const placeNums = () => {
    const col = Math.max(relW(amt), relW(ram), u * 60);
    // t1927u: sit the gold amount as close as possible to the horizontal middle of the frame
    let x = box.width / 2 - (relW(amt) || col) / 2;
    if (x < minNumX) x = minNumX;
    el.style.setProperty('--numX', x.toFixed(2) + 'px');
    el.style.setProperty('--capX', (x + col + gap).toFixed(2) + 'px');
    return x;
  };
  if (meta) { meta.style.removeProperty('top'); meta.style.removeProperty('left'); }
  let numX = placeNums();
  const innerR = box.width - padR;
  const capRightLimit = () => {
    let lim = innerR;
    if (live) {
      // if a text row would share vertical space with «online», stay left of it
      const lb = live.getBoundingClientRect();
      const tops = [];
      if (amt) tops.push(amt.getBoundingClientRect().top);
      if (meta && meta.textContent) tops.push(meta.getBoundingClientRect().top);
      if (cap && cap.textContent) tops.push(cap.getBoundingClientRect().top);
      if (hint && !hint.hidden && hint.textContent) tops.push(hint.getBoundingClientRect().top);
      if (tops.length && lb.bottom + 1.5 > Math.min(...tops)) {
        lim = Math.min(lim, relLeft(live) - Math.max(4, u * 8));
      }
    }
    return lim;
  };
  const overflow = () => {
    const caps = Math.max(
      meta && meta.textContent ? relRight(meta) : 0,
      cap && cap.textContent ? relRight(cap) : 0,
      hint && !hint.hidden && hint.textContent ? relRight(hint) : 0,
      relRight(amt), relRight(ram), relRight(labH), relRight(labR)
    );
    return caps - capRightLimit();
  };
  // t1927u: on a narrow row, drop «in N treasures» under the gold amount so it never hits «online»
  if (meta && meta.textContent && overflow() > 0.5) {
    meta.style.top = 'calc(var(--u) * 290)';
    meta.style.left = 'var(--numX)';
    numX = placeNums();
  }
  // shrink captions, then hint, then gold --fs, then cyan --rfs, until everything fits or we hit the floor
  if (!anim) {
    let cfs = 1, rfs = 1, hfs = 1;
    el.style.setProperty('--cfs', '1');
    el.style.setProperty('--hfs', '1');
    if (rn && !rAnim) ram && ram.style.removeProperty('--rfs');
    for (let i = 0; i < 14 && overflow() > 0.5; i++) {
      if (cfs > 0.72) {
        cfs = Math.round((cfs - 0.06) * 100) / 100;
        el.style.setProperty('--cfs', String(cfs));
        continue;
      }
      if (hfs > 0.72 && hint && !hint.hidden && hint.textContent) {
        hfs = Math.round((hfs - 0.06) * 100) / 100;
        el.style.setProperty('--hfs', String(hfs));
        continue;
      }
      if (n && !anim) {
        const cur = parseFloat(n.style.getPropertyValue('--fs')) || 1;
        if (cur > 0.42) {
          n.style.setProperty('--fs', String(Math.round((cur - 0.06) * 1000) / 1000));
          numX = placeNums();
          continue;
        }
      }
      if (ram && !rAnim && rfs > 0.5) {
        rfs = Math.round((rfs - 0.06) * 100) / 100;
        ram.style.setProperty('--rfs', String(rfs));
        numX = placeNums();
        continue;
      }
      break;
    }
  } else {
    // during the gold count, only slide the caption column with the live amount width
    numX = placeNums();
  }
  // keep «online» from running into the hunt label
  if (live && labH) {
    live.style.removeProperty('right'); live.style.removeProperty('left');
    const ov = relRight(labH) + Math.max(4, u * 10) - relLeft(live);
    if (ov > 0.5) {
      const room = innerR - (relRight(labH) + Math.max(4, u * 10));
      if (room > relW(live) - 0.5) {
        live.style.left = 'auto';
        live.style.right = padR.toFixed(2) + 'px';
      } else {
        live.style.left = (relRight(labH) + Math.max(4, u * 10)).toFixed(2) + 'px';
        live.style.right = 'auto';
      }
    }
  }
}
function startCount(kind, n, a, fromX, T, text0, fs0, w0, t0, unit, toNum, toX, popColor) {
  clearFx(n); if (kind === 'gold') n.dataset.fit = '';
  set(n, toNum);
  if (kind === 'gold') fit(n, a, toNum);
  const fs1 = kind === 'gold' ? (parseFloat(n.style.getPropertyValue('--fs')) || 1) : 1, w1 = n.offsetWidth;
  n.textContent = text0;
  if (kind === 'gold') { n.style.setProperty('--fs', String(fs0)); n.style.width = w0 + 'px'; }
  const d = Math.abs(toX - fromX), popOnly = Math.abs(Math.round(toX) - Math.round(fromX)) <= 1;
  const D = popOnly ? 450 : Math.min(900, 600 + 150 * Math.log10(Math.max(d, 1)));
  const A = { id: 0, kind, from: fromX, to: toX, toNum, unit, popOnly, D, t0, last: t0, fs0, fs1, fs: fs0, w: w0, w1, cur: fromX, popColor };
  if (kind === 'gold') { shown = { x: toX, unit, lang: lang(), num: toNum }; anim = A; }
  else { rShown = { x: toX, unit, lang: lang(), num: toNum }; rAnim = A; }
  const step = ts => {
    const cur = kind === 'gold' ? anim : rAnim; if (!cur || !el) return;
    const tnow = typeof ts === 'number' ? Math.max(ts, cur.last) : now();
    const el_ms = tnow - cur.t0, dt = Math.max(0, tnow - cur.last); cur.last = tnow;
    const k = Math.min(1, el_ms / cur.D), p = easeOut(k);
    const v = cur.from + (cur.to - cur.from) * p;
    const text = (k >= 1 || cur.popOnly) ? cur.toNum : Math.round(v).toLocaleString(tag());
    cur.cur = k >= 1 ? cur.to : v;
    if (kind === 'gold') {
      const fsL = cur.fs0 + (cur.fs1 - cur.fs0) * p;
      const tw = k >= 1 ? cur.w1 : natW(text) * fsL;
      cur.w += (tw - cur.w) * (1 - Math.exp(-dt / W_TAU));
      const nw = natW(text);
      const fs = nw * fsL > cur.w + 0.5 && nw > 0 ? Math.max(0.3, cur.w / nw) : fsL;
      cur.fs = fs;
      set(n, text); n.style.setProperty('--fs', String(Math.round(fs * 1000) / 1000)); n.style.width = cur.w.toFixed(2) + 'px'; layout();
    } else {
      set(n, text); layout();
    }
    const pop = el_ms < POP_MS ? Math.sin(Math.PI * el_ms / POP_MS) : 0;
    if (pop > 0) {
      n.style.transformOrigin = '50% 60%'; n.style.transform = `scale(${(1 + POP_SCALE * pop).toFixed(4)})`;
      n.style.filter = cur.popColor === 'cyan'
        ? `drop-shadow(0 0 calc(var(--u) * ${(6 + 3 * pop).toFixed(2)}) rgba(0,196,232,.55)) brightness(${(1 + POP_BRIGHT * pop).toFixed(3)})`
        : `drop-shadow(0 0 calc(var(--u) * ${(8 + 3 * pop).toFixed(2)}) rgba(255,150,30,.55)) drop-shadow(0 1px 0 rgba(70,40,8,.9)) brightness(${(1 + POP_BRIGHT * pop).toFixed(3)})`;
    } else { n.style.removeProperty('transform'); n.style.removeProperty('filter'); }
    if (k >= 1 && el_ms >= POP_MS && (kind !== 'gold' || Math.abs(cur.w - cur.w1) < 0.5)) {
      if (kind === 'gold') { anim = null; clearFx(n); set(n, cur.toNum); n.style.setProperty('--fs', String(cur.fs1)); layout(); }
      else { rAnim = null; n.style.removeProperty('transform'); n.style.removeProperty('filter'); set(n, cur.toNum); layout(); }
      return;
    }
    cur.id = raf(step);
  };
  A.id = raf(step);
}
function render(animate) {
  if (!el) return;
  ensureFrame(); ensureHint();
  const t = TXT[lang()], st = last;
  set(el.querySelector('.bbTitle'), t.title); set(el.querySelector('.bbLive'), t.live);
  set(el.querySelector('.bbHuntLab'), t.inHunt); set(el.querySelector('.bbResLab'), t.reserve); set(el.querySelector('.bbResCap'), '');  // t1432u: no next-hunt caption
  const T = target(st), num = T.num, unit = T.unit;
  const n = el.querySelector('.bbNum'), a = el.querySelector('.bbAmt');
  const rn = el.querySelector('.bbResNum');
  const hint = el.querySelector('.bbHint');
  const showHint = Number.isFinite(T.x) && T.x === 0;
  const showCarry = !showHint && T.carry > 0 && num !== '—';   // t2700u: carried pot from the earlier hunt(s)
  if (hint) { set(hint, showHint ? t.ticketHint : showCarry ? t.carried : ''); hint.hidden = !(showHint || showCarry); }
  el.classList.toggle('hasHint', showHint); el.classList.toggle('hasCarry', showCarry);
  const goldMissing = num === '—' && T.rnum === '—';
  el.classList.toggle('stale', goldMissing);
  const ariaBits = [t.aria];
  if (num !== '—') ariaBits.push(t.inHunt + (showCarry ? ' · ' + t.carried : '') + ' ' + num + (unit ? ' ' + unit : '') + (T.meta ? ' ' + T.meta : ''));
  if (showHint) ariaBits.push(t.ticketHint);
  if (T.rnum !== '—') ariaBits.push(t.reserve + ' ' + T.rnum + (T.runit ? ' ' + T.runit : ''));
  el.setAttribute('aria-label', ariaBits.join('. '));

  // labels + meta always follow the settled target (count only changes digits)
  set(el.querySelector('.bbHuntMeta'), T.meta);
  set(el.querySelector('.bbUnit'), unit);
  set(el.querySelector('.bbResUnit'), T.runit);

  const heading = anim ? anim.toNum : shown && shown.num;
  if (animate === true && anim && num === anim.toNum && unit === anim.unit && T.rnum === (rAnim ? rAnim.toNum : rShown && rShown.num) && T.runit === (rAnim ? rAnim.unit : rShown && rShown.unit)) return;
  const fromX = anim ? anim.cur : shown && shown.x;
  const countable = animate === true && n && a && shown && num !== heading && unit === shown.unit && shown.lang === lang()
    && Number.isFinite(fromX) && Number.isFinite(T.x) && fromX !== T.x && !reduced();
  // t1403u: badge hidden (menu closed / tab in background) → keep the old digits and count when it shows again
  const hideDefer = (countable || (animate === true && rShown && Number.isFinite(rShown.x) && Number.isFinite(T.rx) && rShown.x !== T.rx)) && !visible();
  if (hideDefer) return;

  const canGold = countable;
  if (!canGold) {
    stopAnim();
    set(n, num); set(el.querySelector('.bbUnit'), unit);
    fit(n, a, num);
    shown = { x: T.x, unit, lang: lang(), num };
  } else {
    const fs0 = anim ? anim.fs : (parseFloat(n.style.getPropertyValue('--fs')) || 1);
    const w0 = n.offsetWidth, text0 = n.textContent, t0 = now();
    if (anim) caf(anim.id);
    startCount('gold', n, a, fromX, T, text0, fs0, w0, t0, unit, num, T.x, 'gold');
  }

  const rHeading = rAnim ? rAnim.toNum : rShown && rShown.num;
  const rFrom = rAnim ? rAnim.cur : rShown && rShown.x;
  const canRes = animate === true && rn && rShown && T.rnum !== rHeading && T.runit === rShown.unit && rShown.lang === lang()
    && Number.isFinite(rFrom) && Number.isFinite(T.rx) && rFrom !== T.rx && !reduced();
  if (!canRes) {
    stopRanim();
    set(rn, T.rnum); set(el.querySelector('.bbResUnit'), T.runit);
    rShown = { x: T.rx, unit: T.runit, lang: lang(), num: T.rnum };
  } else {
    const text0 = rn.textContent, t0 = now();
    if (rAnim) caf(rAnim.id);
    startCount('cyan', rn, el.querySelector('.bbResAmt'), rFrom, T, text0, 1, rn.offsetWidth || 0, t0, T.runit, T.rnum, T.rx, 'cyan');
  }
  layout();
}
export function initBankBadge() {
  el = document.getElementById('bankBadge'); if (!el) return;
  ensureFrame(); ensureHint();
  addEventListener('spacehunt-language', () => render(false)); addEventListener('resize', () => { mcache.clear(); render(false); });
  try { document.addEventListener('visibilitychange', () => { if (!document.hidden) render(true); }); } catch (_) {}
  try { if (globalThis.IntersectionObserver) new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) render(true); }).observe(el); } catch (_) {}
  render(false);
}
// stats: object from /api/hunt-room (info.stats) or the WS {t:'stats'} message; null → «—»
export function setBankBadge(stats) {
  const ok = stats && typeof stats === 'object' && (stats.placed != null || stats.nextHunt != null || stats.bank != null);
  last = ok ? stats : null;
  render(true);
}

export { target as bankBadgeTarget };   // t2560: for the unit test
