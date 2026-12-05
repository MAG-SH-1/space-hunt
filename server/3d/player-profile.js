// t1115u: профиль игрока — канон на сервере (/api/player-profile) по адресу кошелька.
// localStorage hunt.profile.<r…> — только кэш своего адреса; _local больше НЕ наследует имя на чужой кошелёк.
export const NAME_MAX = 24;
export function cleanName(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX); }
const KEY = a => 'hunt.profile.' + (a || '_local');
function read(k) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (_) { return null; } }
function shipOf(p) {
  return Number.isFinite(+p.ship) && p.ship !== null && p.ship !== '' ? Math.max(0, Math.floor(+p.ship)) : null;
}
export function emptyProfile(account) {
  return { name: '', ship: null, account: account || null, inherited: false, server: false };
}
// Только ключ этого адреса. Без фолбэка на hunt.profile._local (утечка между аккаунтами).
export function loadProfile(account) {
  if (!account) return emptyProfile(null);
  const own = read(KEY(account));
  if (!own) return emptyProfile(account);
  return { name: cleanName(own.name), ship: shipOf(own), account, inherited: false, server: !!own.server };
}
export function saveProfile(account, patch) {
  if (!account) return emptyProfile(null);   // без адреса — не пишем имя в браузер
  const cur = loadProfile(account), next = { name: cur.name, ship: cur.ship };
  if ('name' in patch) next.name = cleanName(patch.name);
  if ('ship' in patch) next.ship = patch.ship == null || patch.ship === '' ? null : Math.max(0, Math.floor(+patch.ship) || 0);
  if ('server' in patch) next.server = !!patch.server;
  else if (cur.server) next.server = true;
  next.at = Date.now();
  try { localStorage.setItem(KEY(account), JSON.stringify(next)); } catch (_) {}
  // t1115u: больше не зеркалим в _local — иначе следующий кошелёк подхватывал чужое имя
  return loadProfile(account);
}
// Одноразовая миграция: локальный кэш ЭТОГО адреса (не _local) → сервер, если сервер пуст.
export function legacyLocalName(account) {
  if (!account) return '';
  const own = read(KEY(account));
  return own && !own.server ? cleanName(own.name) : '';
}
export function clearLocalCache(account) {
  if (!account) return;
  try { localStorage.removeItem(KEY(account)); } catch (_) {}
}
