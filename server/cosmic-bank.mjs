// Космический банк — серверный, общий для всех воронов, живёт независимо от онлайна.
// Модель сессий (капитан MAG, 2026-10-27): посреди сессии банк НИЧЕГО не выпускает.
//  • Трюм погибшего корабля → банк (pending).
//  • Сессия кончилась (все охотники погибли) → остаток кладов с карты → банк (releases, carry).
//  • Новая сессия (ensureWorld, новая вселенная) → takeForSession(): ВЕСЬ банк кладами на новую карту
//    (вместе с пулом билетов 80/20/0: мелкие клады + один джекпот, hunt-room на старте охоты).
// Живые книги Xahau больше не «дозревают» банк: ledger(index) только запоминает последнюю книгу (для статуса).
// Состояние в JSON (data/cosmic-bank.json или BANK_FILE) — переживает рестарт сервера и пустые комнаты.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('./3d/cosmos.js');

export function createBank({ file, log = console.log } = {}) {
  const fresh = () => Object.assign(C.newBank(), { releases: [], deposited: 0 });
  let st = fresh();
  if (file) {
    try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && Array.isArray(j.pending)) st = Object.assign(fresh(), j); }
    catch (e) { if (e.code !== 'ENOENT') log('[bank] не прочитан ' + file + ': ' + e.message); }
  }
  if (!Array.isArray(st.releases)) st.releases = [];
  const save = () => {
    if (!file) return;
    try { mkdirSync(dirname(file), { recursive: true }); const tmp = file + '.tmp'; writeFileSync(tmp, JSON.stringify(st, null, 1)); renameSync(tmp, file); }
    catch (e) { log('[bank] не сохранён: ' + e.message); }
  };
  const sum = a => a.reduce((s, p) => s + p.coins, 0);
  return {
    get state() { return st; },
    // трюм погибшего → ждёт следующую сессию
    deposit(coins, why) {
      coins = Math.max(0, Math.min(C.POOL * 10, Math.floor(+coins || 0))); if (!coins) return 0;
      C.bankDeposit(st, coins); st.deposited = (st.deposited || 0) + coins; save();
      log(`[bank] +◉${coins}${why ? ' (' + why + ')' : ''} · в банке ◉${sum(st.pending) + sum(st.releases)} — выпадет в следующей сессии`);
      return coins;
    },
    // остаток кладов закончившейся сессии → в банк, на следующую вселенную
    carry(coins, book, why) {
      coins = Math.max(0, Math.floor(+coins || 0)); if (!coins) return 0;
      st.releases.push({ coins, book: book ?? null, carry: true }); st.deposited = (st.deposited || 0) + coins; save();
      log(`[bank] +◉${coins}${why ? ' (' + why + ')' : ''} → выпадет в следующей сессии · в банке ◉${sum(st.pending) + sum(st.releases)}`);
      return coins;
    },
    // живая книга Xahau — только отметка для статуса; выпуска по книгам больше нет
    ledger(index) { const added = C.bankLedger(st, index); if (added) save(); return { added, due: 0 }; },
    // старт новой сессии: весь банк → { coins, parts } и банк пуст
    takeForSession() {
      const coins = sum(st.pending) + sum(st.releases); if (!coins) return 0;
      st.pending = []; st.releases = []; save(); return coins;
    },
    // LIVE: банк сверх пула на леджере — аннулируется (не обеспечен реальными XAH), не копится фантомом
    drop(coins, why) {
      coins = Math.max(0, Math.floor(+coins || 0)); if (!coins) return 0;
      st.voided = (st.voided || 0) + coins; save();   // deposited = released + voided + в банке
      log(`[bank] −◉${coins} аннулировано${why ? ' (' + why + ')' : ''}`);
      return coins;
    },
    hold(coins) { if (coins > 0) { st.releases.push({ coins, book: null, held: true }); save(); } },   // не влезло на карту — ждёт следующую сессию
    released(coins) { st.released += coins; save(); },
    status() { const held = sum(st.pending), carried = sum(st.releases);
      return { pool: held + carried, dead: held, carried, queued: carried, released: st.released, voided: st.voided || 0, lastLedger: st.lastLedger, nextIn: null, model: 'session' }; },
  };
}
