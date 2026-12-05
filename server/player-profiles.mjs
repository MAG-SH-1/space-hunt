// t1115u: профили игроков (имя + выбранный корпус) — сервер, ключ = адрес кошелька.
// Файл data/player-profiles.json. Запись только при живой auth-сессии (sessionLive).
// t1265u: уникальность имени через nameRegistry (общая с чатом).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { NAME_TAKEN } from './name-norm.mjs';

export const NAME_MAX = 24;
export function cleanName(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const isAddr = a => typeof a === 'string' && R_ADDR.test(a);

export function createPlayerProfiles({ file, log = () => {}, nameRegistry = null } = {}) {
  const map = new Map(); // address → { name, ship, at, language?, faqHidden?, canChooseLanguage? }
  if (file) {
    try {
      const o = JSON.parse(readFileSync(file, 'utf8'));
      for (const [a, v] of Object.entries(o || {})) {
        if (!isAddr(a) || !v || typeof v !== 'object') continue;
        const name = cleanName(v.name);
        const ship = Number.isFinite(+v.ship) && v.ship !== null && v.ship !== '' ? Math.max(0, Math.floor(+v.ship)) : null;
        const row = { name, ship, at: Number(v.at) || 0 };
        if (v.language != null) row.language = v.language;
        if (v.faqHidden != null) row.faqHidden = v.faqHidden;
        if (v.canChooseLanguage != null) row.canChooseLanguage = v.canChooseLanguage;
        map.set(a, row);
      }
    } catch (_) {}
  }
  const flush = () => {
    if (!file) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(Object.fromEntries(map)));
    } catch (e) { log('[profile] save ' + e.message); }
  };
  function get(address) {
    if (!isAddr(address)) return null;
    const cur = map.get(address);
    return {
      address,
      name: cur ? cur.name : '',
      ship: cur ? cur.ship : null,
      at: cur ? cur.at : 0,
      language: cur && cur.language != null ? cur.language : undefined,
      faqHidden: cur && cur.faqHidden != null ? cur.faqHidden : undefined,
      canChooseLanguage: cur && cur.canChooseLanguage != null ? cur.canChooseLanguage : undefined,
    };
  }
  function set(address, patch = {}) {
    if (!isAddr(address)) return { error: 'bad-address' };
    const cur = map.get(address) || { name: '', ship: null, at: 0 };
    const next = { ...cur, at: Date.now() };
    if ('name' in patch) {
      const name = cleanName(patch.name);
      if (name !== cur.name) {
        if (nameRegistry) {
          // release old claim when renaming / clearing
          if (cur.name) nameRegistry.release(address, cur.name, { source: 'game' });
          if (name) {
            const r = nameRegistry.claim(address, name, { source: 'game', at: next.at });
            if (r.error) {
              // restore old claim if we released
              if (cur.name) nameRegistry.claim(address, cur.name, { source: 'game', at: cur.at || next.at });
              return { error: r.error === NAME_TAKEN || r.code === 'name-taken' ? NAME_TAKEN : r.error, code: r.code || 'name-taken' };
            }
          }
        }
        next.name = name;
      }
    }
    if ('ship' in patch) next.ship = patch.ship == null || patch.ship === '' ? null : Math.max(0, Math.floor(+patch.ship) || 0);
    if ('language' in patch) next.language = patch.language;
    if ('faqHidden' in patch) next.faqHidden = patch.faqHidden;
    if ('canChooseLanguage' in patch) next.canChooseLanguage = patch.canChooseLanguage;
    map.set(address, next);
    flush();
    return { ok: true, profile: get(address) };
  }
  /** Read-only dump for seeding / audit */
  function entries() {
    return [...map.entries()].map(([address, v]) => ({ address, name: v.name || '', at: v.at || 0, source: 'game' }));
  }
  return { get, set, flush, size: () => map.size, entries };
}
