// Вход через Xaman (SignIn) перед главным меню. Сервер создаёт SignIn payload и по опросу отдаёт
// подписанный аккаунт + есть ли у него ворон на карте сектора (тот же C.isRaven, что у кассы билетов).
// Ключи Xumm — только у вызывающего (createXumm); здесь не хранятся и не логируются.
import { readFileSync } from 'node:fs';
const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
import {localeMessage} from '../locales/server.mjs';
import { parseSigninUa, platRecord } from './signin-ua.mjs';
export const AUTH_INSTRUCTION=localeMessage('xaman.signin');

// xumm: { createSignIn, getPayload } | null; ravenOf(address) → Promise<boolean>
export function createXamanAuth({ xumm, ravenOf, log = () => {}, ttlMs = 10 * 60 * 1000, max = 500, minGapMs = 2000, sessionsFile = null, auditFile = null, allow = null, audit = () => {}, perIpPending = 6, deliverGraceMs = 30000 } = {}) {
  // t1027u: временный allowlist — SignIn других кошельков отклоняется (allow: Set адресов | null = все)
  const allowed = a => !allow || allow.has(a);
  // t1019u: одна авторизация на кошелёк — address → sid последнего SignIn; старые sid недействительны
  const sessions = new Map();
  const fsP = sessionsFile ? import('node:fs') : null;
  // t1022u: грузим синхронно до первого запроса — иначе SignIn сразу после рестарта мог быть затёрт старым файлом
  if (sessionsFile) { try { const o = JSON.parse(readFileSync(sessionsFile, 'utf8')); for (const [a, v] of Object.entries(o || {})) if (isAddr(a) && v && typeof v.sid === 'string') sessions.set(a, v); } catch (_) {} }
  const saveSessions = () => { if (sessionsFile) fsP.then(fs => { try { fs.writeFileSync(sessionsFile, JSON.stringify(Object.fromEntries(sessions)), { mode: 0o600 }); try { fs.chmodSync(sessionsFile, 0o600); } catch (_) {} } catch (e) { log('[auth] sessions save ' + e.message); } }); };   // t1301u L1: owner-only
  const rnd = n => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
  const listeners = new Set();
  function newSession(address, plat = null) {
    const sid = rnd(16);
    const rec = { sid, at: Date.now() };
    const p = platRecord(plat);
    if (p) rec.plat = p;
    sessions.set(address, rec); saveSessions();
    for (const f of listeners) { try { f(address, sid); } catch (_) {} }
    return sid;
  }
  // t1509u: platform frozen at SignIn (parsed UA only, never the raw string). Used for touch assist + shot stats.
  function sessionPlat(address, sid) {
    if (!isAddr(address) || typeof sid !== 'string' || !sid || sid.startsWith('ended-')) return null;
    const cur = sessions.get(address);
    if (!cur || cur.sid !== sid) return null;
    return platRecord(cur.plat);
  }
  function hydratePlats(file = auditFile) {
    if (!file) return 0;
    let txt = '';
    try { txt = readFileSync(file, 'utf8'); } catch { return 0; }
    const by = new Map();
    for (const line of txt.split('\n')) {
      if (!line.trim()) continue;
      let o; try { o = JSON.parse(line); } catch { continue; }
      if (o.action !== 'signin' || !isAddr(o.address) || typeof o.sid !== 'string' || !o.sid || !o.ua) continue;
      by.set(o.address + '\n' + o.sid, o.ua);
    }
    let n = 0;
    for (const [addr, cur] of sessions) {
      if (!cur || cur.plat || typeof cur.sid !== 'string' || cur.sid.startsWith('ended-')) continue;
      const ua = by.get(addr + '\n' + cur.sid);
      if (!ua) continue;
      cur.plat = platRecord(parseSigninUa(ua));
      n++;
    }
    if (n) saveSessions();
    return n;
  }

  // sid пуст (старый клиент до t1019) — валиден, только пока у адреса нет ни одной сессии
  function sessionOk(address, sid) { if (!isAddr(address) || !allowed(address)) return false; const cur = sessions.get(address); if (!cur) return true; return typeof sid === 'string' && sid === cur.sid; }
  // t1115u: строгая проверка для записи профиля — нужен живой sid (не «нет сессии» / ended-*)
  function sessionLive(address, sid) {
    if (!isAddr(address) || !allowed(address)) return false;
    if (typeof sid !== 'string' || !sid || sid.startsWith('ended-')) return false;
    const cur = sessions.get(address);
    return !!(cur && cur.sid === sid && !String(cur.sid).startsWith('ended-'));
  }
  function onNewSession(f) { listeners.add(f); return () => listeners.delete(f); }
  const live = !!(xumm && xumm.createSignIn && xumm.getPayload);
  const byUuid = new Map();          // только наши uuid: чужой uuid не опросить
  const byAddress = new Map();       // address → { userToken, at } после SignIn (для пуша билета)
  const lastStart = new Map();       // ip → время (не плодить payload'ы)
  const takeovers = new Map();       // t1018u: одноразовый токен перехвата → { address, at } (только SignIn с purpose=takeover, 5 мин)
  const gc = () => {
    const now = Date.now();
    for (const [k, v] of byUuid) if (now - v.at > ttlMs || (v.deliveredAt && now - v.deliveredAt > deliverGraceMs)) byUuid.delete(k);   // t1301u H3: a delivered result lives only for a short same-browser grace
    while (byUuid.size > max) byUuid.delete(byUuid.keys().next().value);
    for (const [k, v] of byAddress) if (now - v.at > ttlMs) byAddress.delete(k);
    for (const [k, t] of lastStart) if (now - t > 60000) lastStart.delete(k);
    for (const [k, v] of takeovers) if (now - v.at > 5 * 60 * 1000) takeovers.delete(k);
  };
  async function start({ ip = '', purpose = '', cid = '', ua = '', prevUuid = '', prevKey = '' } = {}) {
    if (!live) return { live: false };
    gc();
    const now = Date.now();
    if (ip && now - (lastStart.get(ip) || 0) < minGapMs) return { live: true, error: 'slow-down' };
    // t1301u M3: one client cannot fill the pending table and evict other players' sign-ins
    if (ip) { let n = 0; for (const v of byUuid.values()) if (v.ip === ip && !v.done) n++; if (n >= perIpPending) return { live: true, error: 'slow-down' }; }
    lastStart.set(ip, now);
    const p = await xumm.createSignIn({ instruction: AUTH_INSTRUCTION, expire: 5 });
    // t1301u H3: the QR/deeplink carries only the uuid. The result (address, sid, take-over, push token) is released ONLY to the
    // browser that started this sign-in: it proves itself with pollKey, which is returned here once and never shown in the QR.
    const key = rnd(24);
    byUuid.set(p.uuid, { at: now, done: null, key, purpose: purpose === 'takeover' ? 'takeover' : '', ip, cid: String(cid || '').slice(0, 64), ua: String(ua || '').slice(0, 160) });
    if (prevUuid && prevKey) {   // t1879u: invalidate the previous login code only after the new one is issued
      const prev = byUuid.get(String(prevUuid));
      if (prev && prev !== byUuid.get(p.uuid) && keyOk(prev, prevKey) && !(prev.done && prev.done.status === 'signed')) {
        prev.done = { live: true, uuid: String(prevUuid), status: 'rejected' };
        try { if (xumm && typeof xumm.cancel === 'function') xumm.cancel(prevUuid); } catch (_) {}
      }
    }
    const out = { live: true, uuid: p.uuid, web: p.web, qr: p.qr, deeplink: p.deeplink, pollKey: key };
    // t1738 SH+Evr keyless login (shevr-login.mjs): the browser also shows the plain payment request (pool, amount, tag)
    if (p.keyless) Object.assign(out, { keyless: true, pool: p.pool, amount: p.amount, drops: p.drops, tag: p.tag, network: p.network, xrpl: p.xrpl, expiresAt: p.expiresAt });
    return out;
  }
  const keyOk = (rec, key) => { if (typeof key !== 'string' || typeof rec.key !== 'string' || key.length !== rec.key.length) return false; let d = 0; for (let i = 0; i < key.length; i++) d |= key.charCodeAt(i) ^ rec.key.charCodeAt(i); return d === 0; };
  async function poll(uuid, key = '') {
    if (!live) return { live: false };
    uuid = String(uuid || '');
    gc();
    const rec = byUuid.get(uuid);
    if (!rec || !keyOk(rec, key)) return { live: true, uuid, status: 'unknown' };   // unknown uuid, or not the browser that started it
    if (rec.done) { if (rec.done.status === 'signed' && !rec.deliveredAt) rec.deliveredAt = Date.now(); return rec.done; }
    if (!rec.inflight) rec.inflight = resolveRec(uuid, rec).finally(() => { rec.inflight = null; });   // concurrent polls share one Xaman read (no double session)
    const out = await rec.inflight;
    if (out && out.status === 'signed' && !rec.deliveredAt) rec.deliveredAt = Date.now();
    return out;
  }
  async function resolveRec(uuid, rec) {
    if (rec.done) return rec.done;
    const j = await xumm.getPayload(uuid);
    const meta = (j && j.meta) || {};
    const resp = (j && j.response) || {};
    let out = null;
    if (meta.signed && isAddr(resp.account) && !allowed(resp.account)) {
      out = { live: true, uuid, status: 'denied', address: resp.account, reason: 'Space Hunt is closed for a mainnet test. Back soon.' };
      log(`[auth] Xaman SignIn ${resp.account.slice(0, 6)}… — не в allowlist, вход закрыт`);
      audit('signin-denied', { address: resp.account, uuid, ip: rec.ip, cid: rec.cid, ua: rec.ua, reason: 'allowlist' });
    } else if (meta.signed && isAddr(resp.account)) {
      const address = resp.account;
      const app = (j && j.application) || {};
      const userToken = typeof app.issued_user_token === 'string' && app.issued_user_token ? app.issued_user_token : null;
      if (userToken) byAddress.set(address, { userToken, at: Date.now() });
      let hasRaven = false;
      try { hasRaven = !!(await ravenOf(address)); } catch (e) { log('[auth] raven-check ' + e.message); }
      // userToken отдаём клиенту один раз (тот же, что для пуша билета); в лог не пишем.
      out = { live: true, uuid, status: 'signed', address, hasRaven, pushedReady: !!userToken, userToken };
      const prev = sessions.get(address);
      out.sid = newSession(address, parseSigninUa(rec.ua));
      audit('signin', { address, sid: out.sid, prevSid: prev ? prev.sid : null, uuid, ip: rec.ip, cid: rec.cid, ua: rec.ua, purpose: rec.purpose || null, hasRaven });   // t1019u: новое устройство владеет входом, прежние sid погашены
      { const tk = rnd(24); takeovers.set(tk, { address, at: Date.now() }); out.takeOver = tk; }   // t1019u: любой SignIn = доказательство для перехвата корабля
      log(`[auth] Xaman SignIn ${address.slice(0, 6)}… ворон: ${hasRaven ? 'да' : 'нет'}${userToken ? ' · push-token' : ''}`);
    } else if (meta.signed === false && meta.resolved) out = { live: true, uuid, status: 'rejected', ...(j && typeof j.reason === 'string' ? { reason: j.reason } : {}) };   // t1738: keyless login refused by the hook (reason)
    else if (meta.cancelled) out = { live: true, uuid, status: 'rejected' };
    if (out && out.status === 'rejected') audit('signin-rejected', { uuid, ip: rec.ip, cid: rec.cid });
    else if (meta.expired) out = { live: true, uuid, status: 'expired' };
    if (out && out.status === 'expired' && j && j.lateWatch) return out;   // t1791 fix 4: keyless code just expired — keep watching ~2 min for a late payment (reason, not silence)
    if (out) { rec.done = out; return out; }
    return { live: true, uuid, status: meta.opened ? 'opened' : 'pending' };
  }
  function tokenOf(address) {
    if (!isAddr(address)) return null;
    gc();
    const rec = byAddress.get(address);
    return rec && rec.userToken || null;
  }
  function remember(address, userToken) {
    if (!isAddr(address) || typeof userToken !== 'string' || !userToken) return false;
    byAddress.set(address, { userToken, at: Date.now() });
    return true;
  }
  // t1018u: токен перехвата (свежий SignIn тем же адресом) — одноразовый
  function consumeTakeOver(address, token) {
    gc();
    if (typeof token !== 'string' || !token) return false;
    const r = takeovers.get(token);
    if (!r || r.address !== address) return false;
    takeovers.delete(token); return true;
  }
  // t1028u: «Завершить сессию Xaman» — гасим sid на сервере (только владелец текущего sid)
  // t1047u: после ended-… тот же onNewSession → SSE/WS revoke (как у SignIn), иначе другие окна ждут только опрос
  function endSession(address, sid, info = {}) {
    if (!isAddr(address)) return false; const cur = sessions.get(address);
    if (!cur || cur.sid !== sid) return false;
    const ended = 'ended-' + rnd(8);
    sessions.set(address, { sid: ended, at: Date.now() }); saveSessions();
    audit('session-end', { address, sid, ...info });
    for (const f of listeners) { try { f(address, ended); } catch (_) {} }
    return true;
  }
  return { endSession, live, start, poll, tokenOf, remember, consumeTakeOver, sessionOk, sessionLive, sessionPlat, hydratePlats, onNewSession, newSession, allowed, _pending: () => byUuid.size };
}

// фальшивый Xaman для e2e (OFFLINE=1 MOCK_TICKETS=1): «подписано» аккаунтом account (или ждёт вечно, если пусто)
export function mockSignInXumm({ account = '', reject = false, userToken = 'mock-user-token' } = {}) {
  let n = 0;
  const qr = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#000"/></svg>');
  return {
    createSignIn: async () => { const uuid = 'auth-mock-' + (++n); return { uuid, web: 'https://xumm.app/sign/' + uuid, qr, deeplink: 'xumm://xumm.app/sign/' + uuid }; },
    getPayload: async () => reject ? { meta: { cancelled: true, resolved: true, signed: false } }
      : account ? { meta: { signed: true, resolved: true }, response: { account }, application: { issued_user_token: userToken || null } } : { meta: { signed: false } },
  };
}
