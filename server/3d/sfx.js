// Космическая охота · звук. Web Audio, ленивая загрузка sfx/*.wav, громкость из localStorage 'hunt.sound'
// ({ master, music, sfx: 0–100, mute }). Ошибки (нет файла, автоплей, нет AudioContext) молча гасятся — игра не ломается.
(function () {
  const KEY = 'hunt.sound';
  const DEF = { master: 80, music: 35, sfx: 80, mute: false };
  const MUSIC_VER = 1;          // v1: музыка появилась — старое сохранённое music (60 «на будущее») сбрасываем на тихое 35
  const MUSIC_TRIM = 0.6;       // фон тише SFX даже на 100%: ползунок 35% ≈ −13 дБ от шины
  // фоновая музыка: OGG (1.3 МБ, стык без щелчка) → MP3 (если OGG не декодируется, напр. старый Safari) → WAV (20 МБ)
  const MUSIC_FILES = ['space-calm-loop.ogg', 'space-calm-loop.mp3', 'space-calm-loop.wav'];
  // t815u: музыка меню — вариант C «Глубина» (свой синт по реф. zvukogram 103931, только на слух; /workspace/t813/synth.py), бесшовная 24.000 с
  const MENU_MUSIC_FILES = ['menu-glubina-loop.ogg', 'menu-glubina-loop.mp3', 'menu-glubina-loop.wav'];
  const FILES = {
    hull: '01-hull-drone', vacuum: '02-vacuum-hiss', sector: '03-sector-hum', thrust: '04-thrust', boost: '05-boost-click',
    dock: '06-dock', plasma: '07-plasma', guardBolt: '08-guard-bolt', hit: '09-hit', lowHp: '10-low-hp', death: '11-death',
    loot: '12-loot', unload: '13-unload', ticketOk: '14-ticket-ok', ticketRefund: '15-ticket-refund', warn5: '16-warn-5m',
    warn1: '17-warn-1m', comet: '18-comet', safe: '19-safe-zone', click: '21-ui-click', hover: '22-ui-hover',
    // t789u: 05-boost-click = форсаж-взрыв (свой синт, gen: sfx/preview/gen-05-boost-t789.py; не сэмпл)
    // t798u: 07-plasma = «световой клинок рассекает воздух», глубокий вжууум 150→48 Гц, 0.72 с (свой синт после реф. zvukogram 103958, только на слух/анализ; gen: sfx/preview/gen-07-plasma-t798.py; не сэмпл)
    // t794u: 04-thrust = двигатель на холостом, бесшовный луп 3 с (свой синт после реф. zvukogram 103924, только на слух; gen: sfx/preview/gen-04-thrust-t794.py; не сэмпл)
    mintReveal: '23-mint-reveal',  // t782u: вскрытие рубашки минта (CC0, SFXMint reveal-impact-01)
    // t797u: 24-eye-drone = жуткий «голос»+тёмный дрон у планеты Eye, бесшовный луп 12 с (свой синт после реф. zvukogram 77519,
    // только на слух/анализ; gen: sfx/preview/gen-24-eye-drone-t797.py вариант A; не сэмпл). Громкость = f(дистанция) в main.js.
    // t799u: −2 полутона; t800u: голос в бас (VS=−14, ~78–117 Гц, форманты ×0.85), gen: sfx/preview/gen-24-eye-drone-t800.py
    // t801u: ещё баса (саб 39 Гц + рокот) и голос = тихое бормотание «молитвы» (речитатив ~80 Гц, слоги без слов + шёпот), gen: sfx/preview/gen-24-eye-drone-t801.py
    // t802u: + FX по реф. 77519: октавер −12 (саб-голос, форманты ×0.72), вибрато/тремоло 5.7 Гц, хорус ×3, тёмный холл RT60≈4.5 с, LP 1.6 кГц; gen: sfx/preview/gen-24-eye-drone-t802.py
    eyeAmb: '24-eye-drone',
    // t868u: 25-roamer-radar = ритмичный сонар бродячего стража Wardspike, вариант B t866 (выбор капитана): пинг ~565 Гц + рябь эха
    // как в реф. zvukogram 130748 (пример только измерен; свой синт, gen: sfx/preview/gen-roamer-radar-t866.py, не сэмпл),
    // бесшовный луп 2.52 с. Громкость = f(дистанция до ближайшего живого бродяги) в main.js.
    roamRadar: '25-roamer-radar'
  };
  // громкость относительно SFX-шины, мин. интервал повтора (с), макс. одновременных голосов
  const OPT = {
    plasma: [0.275, 0.06, 3], guardBolt: [0.35, 0.05, 3], hit: [0.6, 0.05, 3], lowHp: [0.7, 4, 1], death: [0.9, 1, 1],
    loot: [0.8, 0.1, 2], unload: [0.8, 0.2, 1], ticketOk: [0.8, 0.3, 1], ticketRefund: [0.8, 0.3, 1], warn5: [0.8, 1, 1], warn1: [0.9, 1, 1],
    dock: [0.6, 0.5, 1], safe: [0.5, 0.8, 1], boost: [0.45, 0.25, 1], comet: [0.07, 5.5, 1],
    click: [0.5, 0.03, 2], hover: [0.25, 0.06, 1], mintReveal: [0.55, 0.8, 1]
  };
  const BASE = (document.currentScript && document.currentScript.src) ? new URL('sfx/', document.currentScript.src).href : 'sfx/';
  const SFX_VER = { hit: 't1675-hullboom-v1' };   // t1675u: кэш-бастинг для заменённых sfx/*.wav (09-hit = полный удар 2 с, свой синт /workspace/t1673/synth.py)
  const MBASE = (document.currentScript && document.currentScript.src) ? new URL('music/', document.currentScript.src).href : 'music/';
  let ctx = null, master = null, bus = null, musicBus = null;
  const buf = {}, loading = {}, voices = {}, lastAt = {}, loops = {}, played = {};   // played — счётчик для тестов
  let set = load();

  function load() {
    let s; try { s = Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { s = Object.assign({}, DEF); }
    if ((s.mv || 0) < MUSIC_VER) { s.music = DEF.music; s.mv = MUSIC_VER; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} }
    return s;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch (_) {} }
  function clamp(v) { v = +v; return isFinite(v) ? Math.max(0, Math.min(100, v)) : 0; }
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try {
      ctx = new AC(); master = ctx.createGain(); bus = ctx.createGain(); musicBus = ctx.createGain();
      bus.connect(master); musicBus.connect(master); master.connect(ctx.destination); apply();
    } catch (_) { ctx = null; }
    return ctx;
  }
  function apply() {
    if (!ctx) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(set.mute ? 0 : clamp(set.master) / 100, t, 0.02);
    bus.gain.setTargetAtTime(clamp(set.sfx) / 100, t, 0.02);
    musicBus.gain.setTargetAtTime(clamp(set.music) / 100 * MUSIC_TRIM, t, 0.02);
  }
  function fetchBuf(name) {
    if (buf[name] || loading[name] || !FILES[name] || !ensure()) return loading[name] || Promise.resolve(buf[name] || null);
    loading[name] = fetch(BASE + FILES[name] + '.wav' + (SFX_VER[name] ? '?v=' + SFX_VER[name] : '')).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
      .then(a => new Promise((ok, no) => ctx.decodeAudioData(a, ok, no)))
      .then(b => (buf[name] = b)).catch(() => null);
    return loading[name];
  }
  // t841u: музыка меню стартует сразу. Раньше трек даже не скачивался до первого жеста (fetch только при ctx 'running'),
  // а жест ловился лишь на pointerdown/keydown/touchstart — на тач-экранах это не «активация» (Chrome/iOS ждут touchend/pointerup/click),
  // так что музыка ждала случайного клика по меню. Теперь: ctx + предзагрузка «Глубины» на загрузке страницы, попытка resume()
  // без жеста (если браузер разрешает автоплей — играет сразу), иначе — на первом любом жесте; onstatechange включает трек мгновенно.
  function kickMusic() { for (const k in TR) if (TR[k].want > 0) setTrack(TR[k], TR[k].want); }
  let hooked = false;
  function hook() {
    if (hooked || !ctx) return; hooked = true;
    try { ctx.addEventListener('statechange', () => { if (ctx.state === 'running') { if (away) { goAway(); return; } kickMusic(); } }); } catch (_) {}
  }
  // t843u: ушёл со страницы (вкладка скрыта, окно без фокуса, pagehide/bfcache) — весь звук стоп (ctx.suspend: музыка меню/охоты,
  // петли и SFX замирают на месте); вернулся — resume() и треки продолжают с того же места (уровни меню/охоты задаёт main.js).
  // resume() после нашего suspend() жеста не требует (sticky activation уже есть); если звук ещё не был разблокирован — ждём жест, как раньше.
  let away = false;
  function isAway() { return document.visibilityState === 'hidden' || (typeof document.hasFocus === 'function' && !document.hasFocus()); }
  function goAway() { away = true; try { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); } catch (_) {} }
  function comeBack() {
    if (!away) return; if (isAway()) return; away = false;
    try { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().then(kickMusic).catch(() => {}); } catch (_) {}
  }
  function tryResume() { if (!away && ctx.state !== 'running') ctx.resume().then(() => { if (away) goAway(); else kickMusic(); }).catch(() => {}); }
  document.addEventListener('visibilitychange', () => { document.visibilityState === 'hidden' ? goAway() : comeBack(); });
  addEventListener('pagehide', goAway);
  addEventListener('blur', () => { setTimeout(() => { if (isAway()) goAway(); }, 0); });   // фокус ушёл в другое окно/приложение (не в iframe внутри)
  addEventListener('focus', comeBack);
  addEventListener('freeze', goAway); addEventListener('resume', comeBack);   // Page Lifecycle (Chrome)
  function unlock() {
    if (!ensure()) return; hook();
    if (document.visibilityState !== 'hidden') away = false;   // жест на странице = мы тут
    tryResume();
    for (const n of Object.keys(FILES)) fetchBuf(n);   // фоном подгружаем всё (~600 КБ)
    fetchMusic(); kickMusic();
  }
  ['pointerdown', 'pointerup', 'mousedown', 'click', 'keydown', 'touchstart', 'touchend'].forEach(ev => addEventListener(ev, unlock, { capture: true, passive: true }));
  // на загрузке: контекст + меню-трек в декод заранее; resume() без жеста — где автоплей разрешён (вовлечённость сайта, PWA, настройки) звучит сразу
  function boot() {
    try {
      if (!ensure()) return; hook();
      // t853u: «Глубина» первой, следом (через 1.5 с) — трек охоты, чтобы к старту охоты после билета он был уже декодирован и кроссфейд шёл сразу
      fetchTrack(TR.menu).then(() => setTimeout(() => fetchTrack(TR.hunt), 1500));
      if (document.visibilityState === 'hidden') { away = true; return; }   // открыли в фоновой вкладке — молчим до показа
      tryResume();
      // t843u: автоплей — resume() сразу на загрузке, ctx.onstatechange включает «Глубину» мгновенно (повторные resume() без жеста
      // ничего не дают — проверено в Chrome). Обходов политики нет: muted-<audio> нельзя «размьютить» без жеста
      // (Chrome ставит его на паузу), так что на холодном визите Chrome/Firefox/Safari всё равно ждут первый клик/клавишу/тап.
      // Сразу играет: установленный PWA (в scope манифеста), высокий MEI сайта (Web Audio его тоже копит: частые визиты с
      // музыкой >7 с), переход по ссылке с той же страницы-источника после клика, разрешение сайта «Автовоспроизведение: разрешить»
      // (Firefox/Edge/Safari), Chrome-политика AutoplayAllowlist / флаг --autoplay-policy=no-user-gesture-required.
    } catch (_) {}
  }
  addEventListener('pageshow', () => { if (isAway()) return goAway(); away = false; if (ctx && ctx.state !== 'running') unlock(); });   // bfcache / возврат на вкладку

  function audible() { return ctx && ctx.state === 'running' && !set.mute && set.master > 0 && set.sfx > 0; }
  function start(name, vol, rate) {
    const b = buf[name]; if (!b) return;
    const o = OPT[name] || [0.6, 0.05, 2], list = voices[name] || (voices[name] = []);
    while (list.length >= o[2]) { const v = list.shift(); try { v.stop(); } catch (_) {} }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; if (rate) src.playbackRate.value = rate;
    g.gain.value = o[0] * (vol == null ? 1 : vol);
    src.connect(g); g.connect(bus);
    src.onended = () => { const i = list.indexOf(src); if (i >= 0) list.splice(i, 1); };
    list.push(src); src.start(); played[name] = (played[name] || 0) + 1;
  }
  // одноразовый звук; vol 0..1 (множитель), rate — высота
  function play(name, vol, rate) {
    try {
      if (!FILES[name] || !ensure()) return;
      if (!audible()) return;
      const now = ctx.currentTime, o = OPT[name] || [0.6, 0.05, 2];
      if (lastAt[name] != null && now - lastAt[name] < o[1]) return;
      lastAt[name] = now;
      if (buf[name]) start(name, vol, rate); else fetchBuf(name).then(b => { if (b && ctx.currentTime - now < 0.25) start(name, vol, rate); });
    } catch (_) {}
  }
  // петля (гул, тяга): level 0..1 — плавно; 0 = тишина. Источник создаётся один раз и крутится.
  // t870u: pan −1..1 (лево..право, StereoPannerNode = равномощная панорама) — для звуков с положением в пространстве (roamRadar).
  function loop(name, level, pan) {
    try {
      if (!FILES[name] || !ensure()) return;
      let L = loops[name];
      if (!L) {
        if (!(level > 0)) return;
        if (!buf[name]) { fetchBuf(name); return; }
        if (ctx.state !== 'running') return;
        const src = ctx.createBufferSource(), g = ctx.createGain();
        const p = pan != null && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        src.buffer = buf[name]; src.loop = true; g.gain.value = 0; src.connect(g);
        if (p) { p.pan.value = Math.max(-1, Math.min(1, +pan || 0)); g.connect(p); p.connect(bus); } else g.connect(bus);
        src.start();
        L = loops[name] = { src, g, p, lvl: 0, pan: p ? p.pan.value : 0 };
      }
      if (L.p && pan != null) { const pv = Math.max(-1, Math.min(1, +pan || 0)); if (Math.abs(pv - L.pan) >= 0.01) { L.pan = pv; L.p.pan.setTargetAtTime(pv, ctx.currentTime, 0.05); } }
      level = Math.max(0, Math.min(1, level || 0));
      if (Math.abs(level - L.lvl) < 0.01 && !(level === 0 && L.lvl > 0)) return;   // t797: 0 всегда доходит (без «хвоста» 0.009)
      L.lvl = level; L.g.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
    } catch (_) {}
  }
  // ---- фоновая музыка: две бесшовные петли на musicBus — «охота» (space-calm-loop) и «меню» (t815u: menu-glubina-loop, вариант C «Глубина»).
  // Каждая крутится своим источником; переключение = кроссфейд гейнов (вход τ 1.2 с, уход τ 0.6 с). Файл грузится лениво, при первом level > 0.
  function track(files) { return { files, buf: null, loading: null, src: null, gain: null, duck: null, duckLvl: 1, lvl: 0, want: 0, file: null, failed: false }; }
  const TR = { hunt: track(MUSIC_FILES), menu: track(MENU_MUSIC_FILES) };
  function fetchTrack(T) {
    if (T.buf || T.loading || T.failed || !ensure()) return T.loading || Promise.resolve(T.buf);
    const tryAt = i => i >= T.files.length ? Promise.reject('no music')
      : fetch(MBASE + T.files[i]).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
        .then(a => new Promise((ok, no) => ctx.decodeAudioData(a, ok, no))).then(b => { T.file = T.files[i]; return b; })
        .catch(() => tryAt(i + 1));
    T.loading = tryAt(0).then(b => { T.buf = b; T.loading = null; setTrack(T, T.want); return b; })
      .catch(() => { T.failed = true; T.loading = null; return null; });   // нет файла — играем без этой музыки
    return T.loading;
  }
  function setTrack(T, level) {
    try {
      T.want = level = Math.max(0, Math.min(1, +level || 0));
      if (!ensure()) return;
      if (!T.buf) { if (level > 0) fetchTrack(T); return; }   // t841u: качаем/декодируем и до жеста (decodeAudioData работает в suspended)
      if (!T.src) {
        if (!(level > 0) || ctx.state !== 'running') return;
        T.src = ctx.createBufferSource(); T.gain = ctx.createGain();
        T.src.buffer = T.buf; T.src.loop = true; T.gain.gain.value = 0; T.src.connect(T.gain);
        // t900u: отдельный duck-гейн (у Eye охота тише) — поверх кроссфейда меню↔охота, свои быстрые τ
        T.duck = ctx.createGain(); T.duck.gain.value = T.duckLvl; T.gain.connect(T.duck); T.duck.connect(musicBus); T.src.start(); T.lvl = 0;
      }
      if (Math.abs(level - T.lvl) < 0.01 && !(level === 0 && T.lvl > 0)) return;
      // t841u: самый первый вход из тишины — быстро (τ 0.25 ≈ 0.8 с), без «тишины» после жеста.
      // t853u: но если в этот момент звучит другой трек (меню → охота после билета) — это кроссфейд, а не «первый вход»: мягко.
      const other = Object.keys(TR).some(k => TR[k] !== T && TR[k].lvl > 0);
      const first = T.lvl === 0 && level > 0 && !T.heard && !other;
      if (level > 0) T.heard = true;
      T.lvl = level;
      if (first) T.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.25);
      else fade(T.gain.gain, level, level > 0 ? XF_IN : XF_OUT);
    } catch (_) {}
  }
  // t853u: мягкий кроссфейд меню ↔ охота — линейные рампы гейна (вход XF_IN, уход XF_OUT; уход чуть длиннее входа — без «ямы» посередине).
  // Старт рампы — с текущего значения (если прошлая ещё идёт — продолжаем с места, без щелчка). Нет рамп — старое setTargetAtTime.
  const XF_IN = 2.2, XF_OUT = 2.8;
  function fade(p, to, dur) {
    const t = ctx.currentTime, cur = p.value;
    try { p.cancelScheduledValues(t); p.setValueAtTime(cur, t); p.linearRampToValueAtTime(to, t + dur); }
    catch (_) { try { p.setTargetAtTime(to, t, dur / 3); } catch (_) {} }
  }
  function fetchMusic() { for (const k in TR) if (TR[k].want > 0) fetchTrack(TR[k]); }
  // level 0..1 — множитель поверх ползунка «Музыка» (0 = затухание). music — охота, menuMusic — меню/хаб/гибель.
  function music(level) { setTrack(TR.hunt, level); }
  function menuMusic(level) { setTrack(TR.menu, level); }
  // t900u: приглушение трека охоты 0..1 (1 = без приглушения) у Eye. Плавно τ 0.2 с — каждый кадр, без длинных рамп XF_IN/XF_OUT.
  const DUCK_TAU = 0.2;
  function musicDuck(level) {
    const T = TR.hunt; level = Math.max(0, Math.min(1, level == null ? 1 : +level || 0));
    if (Math.abs(level - T.duckLvl) < 0.005 && !((level === 0 || level === 1) && level !== T.duckLvl)) return;
    T.duckLvl = level;
    try { if (T.duck && ctx) T.duck.gain.setTargetAtTime(level, ctx.currentTime, DUCK_TAU); } catch (_) {}
  }
  function trState(T) { return { file: T.file, loaded: !!T.buf, playing: !!T.src, level: T.lvl, gain: T.gain ? +T.gain.gain.value.toFixed(3) : 0, want: T.want, duck: T.duckLvl, duckGain: T.duck ? +T.duck.gain.value.toFixed(3) : null, failed: T.failed, bus: musicBus ? musicBus.gain.value : null }; }
  function stopLoops() { for (const n of Object.keys(loops)) loop(n, 0); }
  function setVol(k, v) {
    if (k === 'mute') set.mute = !!v; else if (k in DEF) set[k] = clamp(v);
    save(); apply();
  }
  boot();
  window.Sfx = { play, loop, stopLoops, unlock, setVol, music, menuMusic, musicDuck, get musicState() { return trState(TR.hunt); }, get menuMusicState() { return trState(TR.menu); }, get settings() { return Object.assign({}, set); }, reload() { set = load(); apply(); },
    get state() { return ctx ? ctx.state : 'none'; }, get away() { return away; }, get played() { return Object.assign({}, played); }, get loops() { const o = {}; for (const k in loops) o[k] = loops[k].lvl; return o; }, get pans() { const o = {}; for (const k in loops) if (loops[k].p) o[k] = loops[k].pan; return o; }, FILES };
})();
