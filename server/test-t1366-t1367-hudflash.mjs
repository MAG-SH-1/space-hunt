#!/usr/bin/env node
// t1366u/t1367u: focused checks for HUD typography/icons and the Online flash chip.
// Reads the repo (or SPACEHUNT_ROOT / argv) without touching live data.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.SPACEHUNT_ROOT
  || (existsSync(resolve(here, '3d/index.html')) ? here
    : existsSync(resolve(here, '../3d/index.html')) ? resolve(here, '..')
    : existsSync('/opt/space-hunt/3d/index.html') ? '/opt/space-hunt'
    : here);

const read = (p) => readFileSync(resolve(root, p), 'utf8');
const must = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else console.log('ok:', msg); };

const ru = JSON.parse(read('locales/ru.json'));
const en = JSON.parse(read('locales/en.json'));
const expect = {
  m0603: { ru: 'Банк', en: 'Bank' },
  m0604: { ru: 'Трюм', en: 'Hold' },
  m0509: { ru: 'зритель', en: 'spectator' },
  m0511: { ru: 'безопасно · {p0}', en: 'safe · {p0}' },
  m0379: { ru: 'Онлайн · {p0}', en: 'Online · {p0}' },
  m0378: { ru: 'Зритель', en: 'Spectator' },
  m0371: { ru: 'Синхронизация с вселенной сектора…', en: 'Synchronizing with the sector universe…' },
};
for (const [k, v] of Object.entries(expect)) {
  must(ru[k] === v.ru, `ru.json ${k} === ${JSON.stringify(v.ru)} (got ${JSON.stringify(ru[k])})`);
  must(en[k] === v.en, `en.json ${k} === ${JSON.stringify(v.en)} (got ${JSON.stringify(en[k])})`);
  must(!/[🏦📦👁🛡📡]/.test(ru[k] + en[k]), `${k} has no target emoji`);
}
must(ru.m0058.includes('🏦'), 'other RU 🏦 strings left intact (m0058)');
must(en.m0436.includes('🏦 Bank'), 'other EN 🏦 Bank string left intact (m0436)');
must(ru.m0336.includes('📡'), 'other RU 📡 strings left intact (m0336)');

const catalog = read('locales/catalog.mjs');
const runtime = read('locales/runtime.js');
for (const [label, t] of [['catalog.mjs', catalog], ['runtime.js', runtime]]) {
  must(t.includes('"m0603":"Bank"') && t.includes('"m0603":"Банк"'), `${label} m0603 stripped`);
  must(t.includes('"m0379":"Online · {p0}"') && t.includes('"m0379":"Онлайн · {p0}"'), `${label} m0379 stripped`);
  must(t.includes('"m0371":"Synchronizing with the sector universe…"'), `${label} m0371 EN stripped`);
  must(!t.includes('"m0378":"📡 Spectator"') && !t.includes('"m0378":"📡 Зритель"'), `${label} m0378 stripped`);
}

const html = read('3d/index.html');
const liveLock = '<symbol id="i-lock" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><rect fill="currentColor" fill-opacity=".25" height="9" rx="2" width="12" x="6" y="11"></rect><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"></path><path d="M12 14.5v2"></path></g></symbol>';
must(html.includes(liveLock), 'i-lock symbol unchanged');
for (const id of ['i-bank', 'i-hold', 'i-hp', 'i-coin', 'i-safe', 'i-online']) {
  must(html.includes(`id="${id}"`), `#icoSprite has #${id}`);
}
must(html.includes('href="#i-bank"') && html.includes('id="ssBankUnit"'), '#hudLite markup uses bank icon + unit');
must(!html.includes('🏦 Bank') && !html.includes('♥ <b'), 'HUD markup has no bank emoji or heart');
must(html.includes('t1366u: #hudLite typography'), 'HUD CSS present');
must(!/t1366u:[\s\S]{0,1800}border-image/.test(html), 'no ornamental frame in the t1366 HUD CSS block');
must(html.includes('--fb:15.75px') && html.includes('--fi:-3.5px') && html.includes('--gw:12.5px'), 'flash frame thickness A (×0.5)');
must(html.includes('#flash .flashOnl') && html.includes('height:34px'), 'flash chip 34px / radius panel');
const flashBlock = html.slice(html.indexOf('t1367u:'), html.indexOf('#flash .flashOnl.st-sync') + 80);
must(!flashBlock.includes('31.5px') && !flashBlock.includes('--fb:31.5'), 'flash chip is not thickness B');
must(html.includes('overflow:visible') && html.includes('#flash .flashOnl .gem') && html.includes("--fi:-3.5px"), 'flash gems unclipped (overflow visible + gem slots, overhang 3.5px)');
must(html.includes('runtime.js?v=') && html.includes('t1366-hudstyle-v1') && html.includes('t1367-online-v1'), 'cache-bust tags on runtime/main');
must(/src="\.\/main\.js\?v=[^"]*t1366-hudstyle-v1-t1367-online-v1"/.test(html), 'main.js cache-bust includes both tags');

const js = read('3d/main.js');
must(js.includes('function showFlashChip'), 'showFlashChip helper');
must(js.includes("showFlashChip(S.role === 'spectator'"), 'welcome uses showFlashChip');
must(js.includes("showFlashChip('sync')"), 'sync uses showFlashChip');
must(js.includes('classList.remove(\'flashChip\')'), 'plain showFlash drops the chip class (other toasts stay gold)');
must(js.includes('fmtHudCoins') && js.includes("ico('coin')"), 'HUD coins use i-coin');
must(js.includes("const fmtCoins = v => '◉'"), 'fmtCoins still uses ◉ for tables');
must(js.includes("ico('hp')") && js.includes("ico('safe')") && !js.includes('♥ <b class='), 'HP/safe use sprites, no heart glyph in hud lite');
must(js.includes('class="gem t"') && js.includes('class="gem b"'), 'flash chip injects top/bottom gems');
must(js.includes('flashT = 2') && js.includes('flash.style.opacity = 0'), 'flash fade timing kept');
must(js.includes('setBankHud') && js.includes('styleHlPct'), 'bank number / percent typography helpers');

if (process.exitCode) { console.error('t1366/t1367 checks failed'); process.exit(1); }
console.log('t1366/t1367 hud+flash checks passed @', root);
