// t842u: таблица лидеров охоты — публичные агрегаты по воронам (капитан подтвердил предложение Lexx).
// Учёт ведёт сервер (hunt-room.mjs, авторитетен по кладу): Собрано (клад в трюм), Выгружено (сохранено в доке),
// Потеряно (трюм → космический банк: гибель, PvP, уход, конец сессии), Сессий (охот, где ворон был охотником).
// Хранение — data/leaders.json (запись с задержкой 1 с). Сортировка — по Выгружено ↓.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

const isAddr = a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(a || ''));
const FIELDS = ['unloaded', 'collected', 'lost'];

export function createLeaders({ file = null, now = () => Date.now() } = {}) {
  let rows = {};
  if (file) { try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && j.rows && typeof j.rows === 'object') rows = j.rows; } catch {} }
  let timer = null;
  const save = () => {
    if (!file || timer) return;
    timer = setTimeout(() => { timer = null; flush(); }, 1000);
    if (timer.unref) timer.unref();
  };
  function flush() {
    if (!file) return;
    try { mkdirSync(dirname(file), { recursive: true }); const tmp = file + '.tmp'; writeFileSync(tmp, JSON.stringify({ v: 1, rows }, null, 1)); renameSync(tmp, file); } catch {}
  }
  function row(address, name) {
    if (!isAddr(address)) return null;
    const r = rows[address] || (rows[address] = { address, name: null, unloaded: 0, collected: 0, lost: 0, sessions: 0, lastSession: null, at: 0 });
    if (name) r.name = String(name).slice(0, 24);
    return r;
  }
  return {
    // add('r…', 'unloaded'|'collected'|'lost', coins, name?)
    add(address, field, coins, name) {
      coins = Math.floor(+coins || 0);
      if (!FIELDS.includes(field) || coins <= 0) return;
      const r = row(address, name); if (!r) return;
      r[field] += coins; r.at = now(); save();
    },
    // засчитать охоту один раз на ключ сессии
    session(address, key, name) {
      const r = row(address, name); if (!r || !key || r.lastSession === key) return;
      r.lastSession = key; r.sessions++; r.at = now(); save();
    },
    top(limit = 20) {
      limit = Math.max(1, Math.min(100, Math.floor(+limit || 20)));
      const all = Object.values(rows).filter(r => r.sessions || r.collected || r.unloaded || r.lost)
        .sort((a, b) => b.unloaded - a.unloaded || b.collected - a.collected || a.lost - b.lost || b.sessions - a.sessions || a.address.localeCompare(b.address));
      return { ok: true, source: 'server:hunt-room', total: all.length, sort: 'unloaded',
        rows: all.slice(0, limit).map((r, i) => ({ place: i + 1, address: r.address, name: r.name, unloaded: r.unloaded, collected: r.collected, lost: r.lost, sessions: r.sessions, at: r.at })) };
    },
    flush,
    _rows: () => rows,
  };
}
