// node test-t1362-bank-count.mjs — t1362u: капитан выбрал вариант B «Count» для числа в бейдже «Космический банк».
// Проверяет на фейковом DOM: первая отрисовка/«—» мгновенно; +1 → сразу итог + короткий pop (≤0.38 с) без счёта;
// большой скачок → монотонный счёт через целые, итог ровно тот же текст, что раньше (формат/округление t1351), ≤0.9 с;
// новое значение посреди анимации → продолжает от текущего; reduced-motion / скрытая вкладка / смена языка → мгновенно;
// --fs и ширина плавно, число не вылезает за свою ширину; после анимации инлайн-стили сняты. Плюс кэш-бастинг и неизменность CSS/подписей.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails++; };
const rd = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const sha = p => createHash('sha256').update(readFileSync(new URL(p, import.meta.url))).digest('hex');

// ---------- static ----------
const idx = rd('./3d/index.html'), main = rd('./3d/main.js'), src = rd('./3d/bank-badge.js');
ok(/import \{ initBankBadge, setBankBadge \} from '\.\/bank-badge\.js\?v=t1351-bank-v1-t1362-bankcount-v1'/.test(main), 'main.js импортирует bank-badge.js?v=…-t1362-bankcount-v1');
ok(/main\.js\?v=[^"]*-t1361-captainsize-v1-t1362-bankcount-v1[-a-z0-9]*"/.test(idx), 'index.html: main.js тег сохранил прежние метки и дописал -t1362-bankcount-v1');
ok(idx.includes('./bank-badge.css?v=t1351-bank-v1"'), 'bank-badge.css не менялся → тег прежний');
ok(sha('./3d/bank-badge.css') === '6b90692b25b62743e7f9e025bc502b4874cd33fbd995161963979c265da70867', 'bank-badge.css байт-в-байт как t1351 (рамка/подписи/шрифты)');
ok(src.includes("cap: 'пул на леджере', capHunt: 'банк охоты'") && src.includes("cap: 'ledger pool', capHunt: 'hunt bank'"), 'подписи RU/EN без изменений');
ok(src.includes("v.toLocaleString(tag(), { maximumFractionDigits: 2, minimumFractionDigits: 0 }); unit = 'XAH'"), 'формат итогового числа как t1351 (до 2 знаков, XAH)');
ok(!/fetch\(|setInterval\(/.test(src), 'бейдж не делает своих запросов и не меняет интервал опроса');
ok(/hubClockT = setInterval\(hubClockPoll, 5000\)/.test(main), 'опрос хаба по-прежнему 5 с');

// ---------- fake DOM ----------
let clock = 1000, rq = [], rid = 0, rm = false;
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true, writable: true });
globalThis.requestAnimationFrame = f => { rq.push({ id: ++rid, f }); return rid; };
globalThis.cancelAnimationFrame = id => { rq = rq.filter(r => r.id !== id); };
globalThis.matchMedia = q => ({ matches: rm && /reduce/.test(q) });
globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
const L = {}; globalThis.addEventListener = (t, f) => { (L[t] ||= []).push(f); };
const CH = 40;   // px per char at --fs 1
function mkStyle() { const s = { _p: {} }; s.setProperty = (k, v) => { s._p[k] = String(v); }; s.getPropertyValue = k => s._p[k] ?? ''; s.removeProperty = k => { delete s._p[k]; const c = k.replace(/-(\w)/g, (_, x) => x.toUpperCase()); delete s[c]; }; return s; }
function mk(cls) {
  const e = { className: cls || '', textContent: '', style: mkStyle(), dataset: {}, kids: [], attrs: {}, cls: new Set((cls || '').split(' ')) };
  e.setAttribute = (k, v) => { e.attrs[k] = v; }; e.appendChild = c => { e.kids.push(c); return c; };
  e.getClientRects = () => [1]; e.classList = { toggle: (c, on) => (on ? e.cls.add(c) : e.cls.delete(c)), remove: c => e.cls.delete(c) };
  e.querySelector = sel => { for (const k of e.kids) { if (k.cls.has(sel.slice(1))) return k; const r = k.querySelector(sel); if (r) return r; } return null; };   // document order (DFS)
  e.getBoundingClientRect = () => ({ width: e.textContent.length * CH * (parseFloat(e.style.getPropertyValue('--fs')) || (e.style.cssText && /--fs:1/.test(e.style.cssText) ? 1 : 1)) });
  return e;
}
const badge = mk('bankBadge'); const amt = mk('bbAmt'), num = mk('bbNum'), unitEl = mk('bbUnit');
['bbTitle', 'bbIcon'].forEach(c => badge.appendChild(mk(c))); badge.appendChild(amt); amt.appendChild(num); amt.appendChild(unitEl); badge.appendChild(mk('bbLive')); badge.appendChild(mk('bbCap'));
const natural = () => num.textContent.length * CH * (parseFloat(num.style.getPropertyValue('--fs')) || 1);
Object.defineProperty(num, 'offsetWidth', { get: () => (num.style.width ? parseFloat(num.style.width) : natural()) });
Object.defineProperty(amt, 'clientWidth', { get: () => 600 }); Object.defineProperty(amt, 'scrollWidth', { get: () => natural() + 100 });
globalThis.document = { documentElement: { lang: 'en' }, hidden: false, getElementById: id => (id === 'bankBadge' ? badge : null), createElement: () => mk('') };
globalThis.SpaceHuntI18n = { localeTag: () => (document.documentElement.lang === 'ru' ? 'ru-RU' : 'en-US') };
const frame = () => { clock += 16; const q = rq; rq = []; q.forEach(r => r.f(clock)); };
const run = ms => { const seen = []; const end = clock + ms; while (clock < end) { frame(); seen.push({ t: num.textContent, w: num.style.width, fs: num.style.getPropertyValue('--fs'), tr: num.style.transform || '' }); } return seen; };
const settled = () => !num.style.width && !num.style.transform && !num.style.filter && rq.length === 0;
const S = (bank, extra = {}) => ({ bank, bankUnit: 'xah', bankSource: 'ledger', ...extra });

const { initBankBadge, setBankBadge } = await import('./3d/bank-badge.js');
initBankBadge();
ok(num.textContent === '—' && badge.cls.has('stale'), 'до данных «—»');
setBankBadge(S(188.999573));
ok(num.textContent === '189' && settled() && rq.length === 0, 'первая отрисовка: 188.999573 → «189» мгновенно, без анимации');
ok(unitEl.textContent === 'XAH' && badge.kids.find(k => k.className === 'bbCap').textContent === 'ledger pool', 'единица XAH и подпись «ledger pool»');

// +1: pop only
setBankBadge(S(190));
ok(rq.length === 1, '+1: анимация запущена');
let fr = run(30);
ok(fr.every(f => f.t === '190'), '+1: сразу «190», без промежуточных значений');
ok(fr.some(f => /scale\(1\.0[0-3]/.test(f.tr)), '+1: короткий pop scale ≤1.035');
const maxScale = Math.max(...run(600).concat(fr).map(f => +((f.tr.match(/scale\(([\d.]+)\)/) || [0, 1])[1])));
ok(maxScale <= 1.0351 && maxScale > 1.02, `+1: пик pop ${maxScale}`);
ok(settled() && num.textContent === '190', '+1: через ≤0.63 с всё снято, текст «190»');

// big jump 190 → 203
const t0 = clock; setBankBadge(S(203));
fr = run(1200);
const vals = fr.map(f => +f.t.replace(/,/g, '')); let mono = true; for (let i = 1; i < vals.length; i++) if (vals[i] < vals[i - 1]) mono = false;
const firstFinal = fr.findIndex(f => f.t === '203');
ok(new Set(fr.map(f => f.t)).size > 4 && mono && vals.every(v => v >= 190 && v <= 203), `190→203: монотонный счёт через целые (${[...new Set(fr.map(f => f.t))].join(' ')})`);
ok(firstFinal >= 0 && (firstFinal + 1) * 16 <= 900, `190→203: итог достигнут за ${(firstFinal + 1) * 16} мс (≤0.9 с)`);
ok(settled() && num.textContent === '203', '190→203: после анимации инлайн-стили сняты');

// drop 203 → 189 and restart mid-way
setBankBadge(S(189)); fr = run(160);
const mid = +num.textContent; setBankBadge(S(250)); const nf = run(16)[0];
ok(mid < 203 && mid > 189 && +nf.t >= mid && +nf.t <= mid + Math.ceil((250 - mid) * 0.1), `новое значение посреди счёта: продолжает от текущего (${mid} → ${nf.t} → 250)`);
run(1500); ok(settled() && num.textContent === '250', 'перезапуск: итог «250»');

// growth 999 → 1,000 : --fs glides 1 → .7, width never smaller than text
setBankBadge(S(950)); run(1500); setBankBadge(S(999)); run(1500);
ok(num.textContent === '999' && num.style.getPropertyValue('--fs') === '1', '«999» --fs 1');
setBankBadge(S(1000)); fr = run(1500);
const fsv = fr.map(f => +f.fs);
ok(fsv.some(v => v < 1 && v > 0.7) && num.style.getPropertyValue('--fs') === '0.7' && num.textContent === '1,000', `999→1,000: --fs плавно 1→0.7 (${[...new Set(fsv.map(v => v.toFixed(2)))].slice(0, 6).join(' ')} …), итог «1,000»`);
ok(fr.every(f => !f.w || f.t.length * CH * +f.fs <= parseFloat(f.w) + 0.6), '999→1,000: текст не шире своей ширины (XAH не перекрывается)');
const ws = fr.filter(f => f.w).map(f => parseFloat(f.w)); let jumps = 0; for (let i = 1; i < ws.length; i++) if (Math.abs(ws[i] - ws[i - 1]) > 30) jumps++;
ok(ws.length > 3 && jumps === 0, 'ширина меняется плавно (без скачков >30px/кадр) — XAH скользит');

// fractions keep the t1351 format
setBankBadge(S(1234.567)); run(1500); ok(num.textContent === '1,234.57', 'итог 1234.567 → «1,234.57» (формат t1351)');

// reduced motion → instant
rm = true; setBankBadge(S(1300)); ok(num.textContent === '1,300' && settled(), 'prefers-reduced-motion: мгновенная замена'); rm = false;
// hidden tab → instant
document.hidden = true; setBankBadge(S(1310)); ok(num.textContent === '1,310' && settled(), 'скрытая вкладка: мгновенная замена'); document.hidden = false;
// invisible badge → instant
badge.getClientRects = () => []; setBankBadge(S(1320)); ok(num.textContent === '1,320' && settled(), 'бейдж не виден: мгновенная замена'); badge.getClientRects = () => [1];
// language change mid-animation → instant
setBankBadge(S(1500)); run(100); document.documentElement.lang = 'ru'; L['spacehunt-language'].forEach(f => f());
ok(num.textContent === '1\u00a0500' && settled() && badge.kids.find(k => k.className === 'bbCap').textContent === 'пул на леджере', `смена языка посреди счёта: сразу «${num.textContent}», подпись RU`);
document.documentElement.lang = 'en'; L['spacehunt-language'].forEach(f => f());
// «—» and back → instant
setBankBadge(null); ok(num.textContent === '—' && settled() && badge.cls.has('stale'), '→ «—» мгновенно');
setBankBadge(S(200)); ok(num.textContent === '200' && settled(), '«—» → 200 мгновенно (нечего считать)');
// hunt bank caption untouched
setBankBadge(S(210, { bankSource: 'hunt-start', bankUnit: 'xah' })); run(1500);
ok(badge.kids.find(k => k.className === 'bbCap').textContent === 'hunt bank' && num.textContent === '210', 'банк охоты: подпись «hunt bank», итог «210»');
// same value repeated by the poll → nothing
setBankBadge(S(210, { bankSource: 'hunt-start' })); ok(settled(), 'тот же самый баланс при опросе → без анимации');

console.log(fails ? `FAILED ${fails}` : 'ALL OK'); process.exit(fails ? 1 : 0);
