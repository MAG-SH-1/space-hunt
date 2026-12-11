// t2497: post-payment waiting block. Own HUD-style layout (NOT the site splash): the hunt sector is being prepared,
// the sector itself is not rendered behind it. main.js supplies getInfo(); this file only draws.
// info = { active, n, phase, ms, frac, steps:{map,treasure,sync}, treasure, bank, pilot, ship }
const CSS = `
#huntWait{display:none;position:fixed;inset:0;z-index:19;align-items:center;justify-content:center;box-sizing:border-box;padding:max(16px,env(safe-area-inset-top,0px)) 16px max(16px,env(safe-area-inset-bottom,0px));color:#eafcff;
  background:radial-gradient(ellipse at 50% 38%,rgba(0,196,232,.10),rgba(2,8,16,0) 60%),linear-gradient(180deg,#040c16,#02060d);font-family:"Manrope",sans-serif}
#huntWait.on{display:flex}
#huntWait::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.5;
  background-image:linear-gradient(rgba(0,196,232,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(0,196,232,.07) 1px,transparent 1px);background-size:48px 48px;
  -webkit-mask-image:radial-gradient(ellipse at center,#000 20%,transparent 75%);mask-image:radial-gradient(ellipse at center,#000 20%,transparent 75%)}
#huntWait .hw{position:relative;width:min(560px,100%);padding:22px 26px 20px;border-radius:14px;border:1px solid rgba(0,196,232,.55);
  background:linear-gradient(180deg,rgba(0,196,232,.12),rgba(4,12,24,.82));box-shadow:0 0 0 1px rgba(0,0,0,.45) inset,0 0 28px rgba(0,196,232,.20);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
#huntWait .hwTitle{font:700 13px/1.3 var(--font-display,"Manrope"),sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#7fe9ff;display:flex;align-items:center;justify-content:center;gap:10px}
#huntWait .hwTitle i{width:9px;height:9px;border-radius:50%;background:#00c4e8;box-shadow:0 0 10px #00c4e8;animation:hwPulse 1.6s ease-in-out infinite;flex:none}
@keyframes hwPulse{50%{opacity:.25}}
#huntWait .hwClock{margin:16px 0 4px;text-align:center;min-height:96px}
#huntWait .hwClock .lb{font:600 11px/1 var(--font-display,"Manrope"),sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#b7c6cc;display:flex;align-items:center}
#huntWait .hwClock .labelBand{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 12px;min-height:22px}
#huntWait .hwChip{display:inline-flex;align-items:center;margin:0;padding:5px 10px;border-radius:999px;border:1px solid rgba(59,240,174,.45);background:rgba(59,240,174,.10);color:#3bf0ae;font:600 11px/1 var(--font-display,"Manrope"),sans-serif;letter-spacing:.18em;text-transform:uppercase;box-sizing:border-box}
#huntWait .hwChip.warn{border-color:rgba(255,215,90,.5);background:rgba(255,215,90,.10);color:#ffd75a}
#huntWait .hwChip[hidden]{display:none}
#huntWait .hwClock .tm{margin:8px auto 0;display:block;box-sizing:content-box;width:5.4ch;min-width:5.4ch;white-space:nowrap;overflow:visible;text-align:center;font:800 52px/1 var(--font-mono,monospace);font-variant-numeric:tabular-nums lining-nums;letter-spacing:.04em;color:#eafcff;text-shadow:0 0 14px rgba(0,196,232,.55)}
#huntWait .hwClock .tm[hidden]{display:none}
#huntWait .hwClock.red .tm{color:#ffb4bc;text-shadow:0 0 14px rgba(255,90,106,.6)}
#huntWait .hwBar{height:3px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;margin:12px 0 14px}
#huntWait .hwBar i{display:block;height:100%;width:0;background:#00c4e8;box-shadow:0 0 6px #00c4e8;transition:width .5s linear}
#huntWait .hwSteps{display:flex;flex-direction:column;gap:6px;margin:0 0 14px;min-height:72px;font:600 13px/1.2 "Manrope",sans-serif;color:#8aa0a8}
#huntWait .hwSteps div{display:flex;align-items:center;gap:8px}
#huntWait .hwSteps b{width:14px;height:14px;border-radius:50%;border:1.5px solid #3a5560;box-sizing:border-box;flex:none}
#huntWait .hwSteps .ok{color:#3bf0ae}#huntWait .hwSteps .ok b{border-color:#3bf0ae;background:#3bf0ae;box-shadow:0 0 8px #3bf0ae}
#huntWait .hwSteps .cur{color:#eafcff}#huntWait .hwSteps .cur b{border-color:#00c4e8;animation:hwPulse 1s ease-in-out infinite}
#huntWait .hwGrid{display:grid;grid-template-columns:1fr 1fr;gap:8px 18px;padding-top:12px;border-top:1px solid rgba(0,196,232,.25)}
#huntWait .hwGrid div{display:flex;flex-direction:column;gap:3px;min-width:0}
#huntWait .hwGrid .k{font:600 11px/1 "Manrope",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#8aa0a8}
#huntWait .hwGrid .v{font:700 16px/1.2 var(--font-mono,"Space Mono",ui-monospace,monospace);font-variant-numeric:tabular-nums;color:#eafcff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#huntWait .hwGrid .gold{color:#ffd75a;min-width:9ch}
#huntWait .hwNote{margin-top:12px;font:500 12px/1.4 "Manrope",sans-serif;color:#8aa0a8;text-align:center;min-height:2.8em;color:#b7c6cc}
#huntWait .hwHull{min-height:0;margin-top:10px;color:#ffd75a}#huntWait .hwHull[hidden]{display:none}
body.huntwait #sessionClock,body.huntwait #hullWarn,body.huntwait #flash,body.huntwait #banner{visibility:hidden!important}
body.huntwait #ticketBox{display:none!important}
body.huntwait-boot #loadScreen,body.huntwait #loadScreen{display:none!important;opacity:0!important;pointer-events:none!important}
body.huntwait-boot canvas#gl,body.huntwait canvas#gl{visibility:hidden!important;pointer-events:none!important}
@media (max-width:520px){#huntWait .hwClock .tm{font-size:40px}}
@media (prefers-reduced-motion:reduce){#huntWait .hwTitle i,#huntWait .hwSteps .cur b{animation:none}#huntWait .hwBar i{transition:none}}
`;
const HTML = '<div class="hw"><div class="hwTitle"><i></i><span id="hwTitle"></span></div>'
  + '<div class="hwClock" id="hwClock"><div class="labelBand"><div class="lb" id="hwLb"></div><span class="hwChip" id="hwChip" hidden></span></div><div class="tm" id="hwTm">––:––</div></div>'
  + '<div class="hwBar"><i id="hwBar"></i></div>'
  + '<div class="hwSteps"><div id="hwS1"><b></b><span id="hwS1t"></span></div><div id="hwS2"><b></b><span id="hwS2t"></span></div><div id="hwS3"><b></b><span id="hwS3t"></span></div></div>'
  + '<div class="hwGrid"><div><span class="k" id="hwKt"></span><span class="v gold" id="hwVt"></span></div><div><span class="k" id="hwKb"></span><span class="v gold" id="hwVb"></span></div>'
  + '<div><span class="k" id="hwKp"></span><span class="v" id="hwVp" data-user-content></span></div><div><span class="k" id="hwKs"></span><span class="v" id="hwVs"></span></div></div>'
  + '<div class="hwNote hwHull" id="hwHull" hidden></div><div class="hwNote" id="hwNote"></div></div>';

function ensureCss(doc) {
  if (doc.getElementById('huntWaitCss')) return;
  const st = doc.createElement('style'); st.id = 'huntWaitCss'; st.textContent = CSS; doc.head.appendChild(st);
}
function tt(id, a) { return (globalThis.SpaceHuntI18n && SpaceHuntI18n.t(id, a)) || id; }

export function mountShell(doc = document, t) {
  t = t || tt;
  ensureCss(doc);
  doc.body.classList.add('huntwait-boot', 'huntwait');
  const ls = doc.getElementById('loadScreen'); if (ls) { ls.style.display = 'none'; ls.classList.remove('in'); }
  let el = doc.getElementById('huntWait');
  if (!el) { el = doc.createElement('div'); el.id = 'huntWait'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.innerHTML = HTML; doc.body.appendChild(el); }
  el.classList.add('on');
  const set = (id, v) => { const e = el.querySelector('#' + id); if (e && e.textContent !== v) e.textContent = v; };
  let n = ''; try { const v = JSON.parse(sessionStorage.getItem('hunt.waitSeat') || 'null'); n = String((v && v.session) || '').replace(/\D/g, ''); } catch (_) {}   // t2515: the reload shell already carries the hunt number
  set('hwTitle', n ? t('hunt.wait.title', { p0: n }) : t('hunt.wait.titleNoN')); set('hwLb', t('hunt.wait.launch'));
  const s1 = el.querySelector('#hwS1'); if (s1 && !s1.className) s1.className = 'cur';
  set('hwS1t', t('hunt.wait.stepMap')); set('hwS2t', t('hunt.wait.stepTreasure')); set('hwS3t', t('hunt.wait.stepSync'));
  set('hwKt', t('hunt.wait.treasure')); set('hwKb', t('hunt.wait.bank')); set('hwKp', t('hunt.wait.pilot')); set('hwKs', t('hunt.wait.ship'));
  set('hwNote', t('hunt.wait.note'));
  return el;
}

export function createHuntWaitBlock({ getInfo, t, doc = document, every = 100, onRelease }) {
  t = t || tt;
  ensureCss(doc);
  let el = doc.getElementById('huntWait');
  if (!el) { el = doc.createElement('div'); el.id = 'huntWait'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.innerHTML = HTML; doc.body.appendChild(el); }
  const $ = id => el.querySelector('#' + id);
  const set = (id, v) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; };
  const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const TM_PLACE = '\u2013\u2013:\u2013\u2013';   // t2627: en-dash placeholder, same advance as a digit in Space Mono; ASCII hyphen placeholder wrapped
  let on = false;
  function draw() {
    let i = null; try { i = getInfo(); } catch (_) { i = null; }
    const want = !!(i && i.active);
    if (want !== on || want !== el.classList.contains('on')) {   // t2511: also drops a boot shell that mountShell() left on for a stale seat
      const was = on || el.classList.contains('on');
      on = want; el.classList.toggle('on', on);
      if (!on && was) {   // t2515: released (3/3) or dropped: never leave a dark screen, bring the splash back while the game is still loading; clear stale chips
        try { if (doc.body.classList.contains('loading')) { const ls = doc.getElementById('loadScreen'); if (ls) { ls.style.display = ''; ls.classList.remove('out'); ls.classList.add('in'); } } } catch (_) {}
        try { onRelease && onRelease(); } catch (_) {}
      }
      doc.body.classList.toggle('huntwait', on);
      if (on) doc.body.classList.add('huntwait-boot');
      else doc.body.classList.remove('huntwait-boot');
    }
    // t2497 v7: enforce the body classes on EVERY draw. huntwait-boot hides canvas#gl; a late writer (seat refresh on a welcome after
    // the 3/3 release) must never leave the sector hidden behind an invisible block.
    if (!on) { if (doc.body.classList.contains('huntwait-boot') || doc.body.classList.contains('huntwait')) doc.body.classList.remove('huntwait-boot', 'huntwait'); return; }
    if (!doc.body.classList.contains('huntwait-boot')) doc.body.classList.add('huntwait-boot');
    if (!doc.body.classList.contains('huntwait')) doc.body.classList.add('huntwait');
    set('hwTitle', i.n ? t('hunt.wait.title', { p0: i.n }) : t('hunt.wait.titleNoN'));
    // t2625: «Hunt starts in» + a separate state chip on one line (the chip text changes, the label and the clock do not jump)
    const held = i.phase === 'held';   // t2800 v3: the node holds K (kHeld): no countdown, no chip — only the state and its reason (the note)
    const chipKey = i.phase === 'lobby' ? 'hunt.wait.chipOpen' : i.phase === 'verify' ? 'hunt.wait.chipVerify' : '';
    set('hwLb', held ? t(i.stalled ? 'hunt.wait.heldLbStalled' : 'hunt.wait.heldLb') : t(chipKey ? 'hunt.wait.startsIn' : 'hunt.wait.launch'));
    { const ch = $('hwChip'); if (ch) { set('hwChip', chipKey ? t(chipKey) : ''); ch.hidden = !chipKey; ch.classList.toggle('warn', i.phase === 'verify'); } }
    { const tm = $('hwTm'); if (tm) tm.hidden = held; }
    set('hwTm', i.ms == null ? TM_PLACE : fmt(i.ms));
    $('hwClock').classList.toggle('red', held || i.phase === 'verify' || i.phase === 'launch' || i.phase === 'hunt');   // t2721u: 'launch' = verify over, hunt not yet (label «Starting hunt…», no verify chip)
    const bar = $('hwBar'); const w = (Math.max(0, Math.min(1, i.frac || 0)) * 100).toFixed(1) + '%'; if (bar.style.width !== w) bar.style.width = w;
    const sts = [['hwS1', i.steps && i.steps.map, 'hunt.wait.stepMap'], ['hwS2', i.steps && i.steps.treasure, 'hunt.wait.stepTreasure'], ['hwS3', i.steps && i.steps.sync, 'hunt.wait.stepSync']];
    let cur = false;
    for (const [id, ok, key] of sts) { const e = $(id); const c = ok ? 'ok' : (!cur ? 'cur' : ''); if (!ok) cur = true; if (e.className !== c) e.className = c; set(id + 't', t(key)); }
    set('hwKt', t('hunt.wait.treasure')); set('hwKb', t('hunt.wait.bank')); set('hwKp', t('hunt.wait.pilot')); set('hwKs', t('hunt.wait.ship'));
    set('hwVt', i.treasure || '—'); set('hwVb', i.bank || '—'); set('hwVp', i.pilot || '—'); set('hwVs', i.ship || '—');
    set('hwHull', i.hullNote || ''); { const hh = $('hwHull'); if (hh) hh.hidden = !i.hullNote; }   // t2801: 'NFT hull applies from hunt #N' (text only)
    set('hwNote', i.note || t(i.retry ? 'hunt.wait.retry' : 'hunt.wait.note'));   // t2497 v7: node window reason wins
  }
  const timer = setInterval(draw, every);
  draw();
  return { draw, destroy() { clearInterval(timer); el.remove(); const st = doc.getElementById('huntWaitCss'); if (st) st.remove(); doc.body.classList.remove('huntwait', 'huntwait-boot'); }, get on() { return on; } };
}
