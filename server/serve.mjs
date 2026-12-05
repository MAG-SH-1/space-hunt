import { createFaqPreferenceRoute } from './faq-preference.mjs';
import { createLanguageRoutes } from './language-policy.mjs';
// node serve.mjs [port] — Космическая охота: статика (2D, 3D, карта) + прокси /api/starmap (+краска воронов из /api/licenses) и /api/ledger + WebSocket /ws/hunt (PvP воронов).
// HOST=0.0.0.0 node serve.mjs — пустить игроков из локальной сети.
// Прокси нужен: odinseyes.io не отдаёт CORS-заголовки (cross-origin-resource-policy: same-origin), браузер напрямую не прочтёт.
import http from 'node:http';
import {createServerAnalytics,huntProbe,payoutQueueFileAdapter,ANALYTICS_ADMINS} from './analytics/server-analytics.mjs';
import {createAnalyticsRoutes, authorizeAnalytics} from './analytics/analytics-http.mjs';
import {createReviewAcks} from './analytics/review-acks.mjs';   // t1568u: staff review acknowledgements (not a financial journal)
import {createSuspectReviews} from './analytics/suspect-review.mjs';   // t1631u: Suspicious-tab review marks
import {createWalletEvents} from './analytics/wallet-events.mjs';
import {createWalletStats} from './analytics/wallet-stats.mjs';
import { readPublicVersion } from './analytics/public-version.mjs';   // t1282u: public /api/version
import {readJournal as readReviewJournal} from './xahau/durable-json.mjs';
// t1274u: crew view of unmatched incoming bank payments (read-only file view; the desk is the only writer)
const receiptReviewView=(file,acks=null)=>()=>{const j=readReviewJournal(file)||{items:{}};const all=Object.values(j.items||{}).sort((a,b)=>(b.at||0)-(a.at||0));const acked=h=>!!(acks&&acks.has(h));const held=all.filter(x=>x.status==='held'&&!acked(x.hash));return{held:held.length,heldDrops:String(held.reduce((n,x)=>n+BigInt(x.drops||0),0n)),total:all.length,items:all.slice(0,50).map(x=>({hash:x.hash,from:x.from,drops:x.drops,tag:x.tag,ledger:x.ledger,reason:x.reason,status:x.status,at:x.at,refundTx:x.refund?.hash||null,note:x.note||null,reviewed:acked(x.hash)}))};};  // t1568u: held counts skip acknowledged rows; journal stays read-only
import {analyticsAuditTap} from './analytics-audit-adapter.mjs';
import net from 'node:net';
import { readFile, stat, writeFile, rename, mkdir } from 'node:fs/promises';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, dirname, resolve, relative, sep } from 'node:path';
import { clientIp, createLimiter, createConnCap, publicFile } from './http-guard.mjs';   // t1301u: real client IP, limits, static allow-list
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { attachHunt } from './hunt-room.mjs';
import { createLeaders } from './leaders.mjs';
import { createSessionMaps } from './session-maps.mjs';   // t1626u: per-round 2D session maps
   // t842u: таблица лидеров   // онлайн-охота воронов: WebSocket /ws/hunt
import { startLedgerFeed } from './ledger-feed.mjs'; // кометы = платежи Xahau между узлами карты + пульс банка
import { createBank } from './cosmic-bank.mjs';      // космический банк: трюмы погибших + остаток кладов → клады следующей сессии
import { loadDotEnv, ledgerRpcList, ticketConfig, publicTicketInfo } from './xahau/config.mjs';
import { createRavenStats } from './xahau/history.mjs';   // пожизненная статистика ворона из account_tx (testnet)
import { createFairPlayPublic, publicTicketsForFairPlay } from './xahau/fair-play-public.mjs';   // t1572u: public Fair Play ledger snapshot; t1908: SHEVR_POOL
import { createShipNfts } from './xahau/ship-nfts.mjs';   // NFT-корпуса: URIToken spacehunt:ship:v1:NNNN на кошельке
import { createXumm } from './xahau/xumm.mjs';
import { createAudit } from './audit.mjs';   // t1028u
import { createXamanAuth, mockSignInXumm, isAddr } from './xahau/auth.mjs';   // вход через Xaman SignIn → главное меню
import { shevrConfig, salesPaused } from './xahau/shevr-desk.mjs';
import { createLedgerSignIn } from './xahau/shevr-login.mjs';   // t1738 SH+Evr: keyless login (1-drop payment, bank hook v0.4)
import {createMintPriceGate} from './xahau/ship-mint-price.mjs';
import { createShipMint } from './xahau/ship-mint-offer.mjs';
import { createShipMintWatch } from './xahau/ship-mint-watch.mjs';
import { createShipMintSupply } from './xahau/ship-mint-supply.mjs';
import { createAlerts } from './alerts.mjs';   // t1246u: e-mail оповещения (fire-and-forget, финансы — только чтение)
import { createMail } from './mail.mjs';   // t1527u: outbound mail via Resend HTTPS API
import { createComms } from './comms-server.mjs';   // t926: «Чат» — /comms/, /api/comms/*, /ws/comms, data/comms.db
import { createDockNames } from './dock-names.mjs';   // t1521u: dock display names (nick > explorer > wallet; captain dock = MAG)
import { createPlayerProfiles } from './player-profiles.mjs';   // t1115u: имя профиля на сервере по адресу
import { createNameRegistry } from './name-registry.mjs';   // t1265u
import { NAME_TAKEN, reservedNorms } from './name-norm.mjs';
import { overlayDocks, snapshotDock, dockState } from './dock-state.mjs';
import { createDockRegistry, applyBetweenHunts, activateOnAuthenticatedLogin } from './dock-registry.mjs';   // t1233u: persistent dock registry + hidden licence templates
import { DOCK_BASELINE } from './dock-baseline.mjs';   // t1233u: EXACT pinned initial dock set (41 + Eye)
import { createMaintenance } from './maintenance.mjs';   // t1193u: off/draining/maintenance — private file + local CLI (maint.mjs)
const dir = fileURLToPath(new URL('.', import.meta.url));
loadDotEnv(join(dir, '.env'));
// Node 24 happy-eyeballs: 250 мс на попытку IPv6/IPv4 мало для xahau-test.net (Cloudflare) на Mag → «fetch failed ETIMEDOUT»,
// сервер не видел пул на леджере. 2500 мс (NET_FAMILY_TIMEOUT_MS) — fetch проходит. 2026-10-30.
try { net.setDefaultAutoSelectFamilyAttemptTimeout(Math.max(10, Number(process.env.NET_FAMILY_TIMEOUT_MS) || 2500)); } catch (e) { console.warn('autoSelectFamily timeout:', e.message); }
const port = Number(process.env.PORT || process.argv[2] || 8080);
const STARMAP = 'https://odinseyes.io/api/registry/starmap';
const LICENSES = 'https://odinseyes.io/api/registry/licenses';   // NFT-лицензии воронов: eyeHex + bgFamily → краска планет
const C = createRequire(import.meta.url)('./3d/cosmos.js');
const ledgerRpc = () => ledgerRpcList();
const ravenStats = createRavenStats({ cfg: ticketConfig() });
const fairPlayPublic = createFairPlayPublic({
  getPublicTickets: () => publicTicketsForFairPlay(publicTicketInfo(ticketConfig()), shevrConfig(process.env)),
});   // t1908: Fair Play bank is SHEVR_POOL (legacy POOL_ADDRESS is empty on SH+Evr)
const shipNfts = createShipNfts({ cfg: ticketConfig() });
const shipMintWatch = createShipMintWatch({ cfg: ticketConfig() });
const shipMintSupply = createShipMintSupply({ cfg: ticketConfig(), autoStart: true });
const OFFLINE = process.env.OFFLINE === '1';
// t1738 SH+Evr: keyless login. SHEVR=1 → sign-in = a 1-drop Payment to the bank pool tagged (5<<29)|one-time code; the bank hook
// checks the raven licence and keeps the permanent player tag. No Xaman API keys. SHEVR_LOGIN=off restores the old path.
const SHEVR_CFG = shevrConfig(process.env);
const shevrLogin = SHEVR_CFG.enabled && SHEVR_CFG.pool && process.env.SHEVR_LOGIN !== 'off'
  ? createLedgerSignIn({ pool: SHEVR_CFG.pool, rpc: SHEVR_CFG.rpc, loginDrops: BigInt(process.env.SHEVR_LOGIN_DROPS || '1'), network: SHEVR_CFG.xamanNetwork, networkId: SHEVR_CFG.networkId, xaman: (() => { const c = ticketConfig(); if (!c.xummKey || !c.xummSecret) return null; try { return createXumm({ key: c.xummKey, secret: c.xummSecret }); } catch (e) { console.warn('[shevr-login] Xumm: ' + e.message); return null; } })(), log: console.log })   /* t1762: XAHAU on mainnet; t1790: Xaman payload with force_network */
  : null;
if (shevrLogin) {
  const refreshReg = () => shevrLogin.refreshRegistered().then(m => m.size && console.log('[shevr-login] registered players in hook state: ' + m.size)).catch(e => console.warn('[shevr-login] registered ' + e.message));
  void refreshReg(); const t = setInterval(refreshReg, 60000); if (t.unref) t.unref();
}
const DOCK_TEST = OFFLINE && process.env.DOCK_REGISTRY_TEST === '1';   // t1233u: tests only (mock RPC/registry/baseline/upstream map)
// t1028u: OFFLINE (e2e/фикстура) не пишет в боевой data/ — иначе тестовые вороны фикстуры попадают в таблицу лидеров (r9gv… lost 165 — из test-hunt-ws)
const dataDir = OFFLINE && process.env.OFFLINE_DATA !== 'real' ? mkdtempSync(join(tmpdir(), 'space-hunt-offline-')) : join(dir, 'data');
const types = { '.mjs': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.md': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const cache = new Map();

async function getJSON(url, init = {}, ms = 12000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { ...init, signal: ac.signal, headers: { 'user-agent': 'space-hunt-mvp', ...(init.headers || {}) } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
// хеш закрытой книги Xahau по номеру (для сида клада)
// t1301u M3: bounded cache (was: every ledger ever asked for, forever) and only sane indexes reach the RPC
const ledgerCache = new Map(), LEDGER_CACHE_MAX = 2000;
const ledgerIndexOf = v => { const s = String(v == null ? '' : v).trim(); if (!s || s === 'validated') return 'validated'; if (!/^[0-9]{1,10}$/.test(s)) return null; const n = Number(s); return n >= 1 && n <= 4294967295 ? n : null; };
async function ledgerHash(index) {
  const idx = ledgerIndexOf(index); if (idx == null) return null;
  const key = 'L' + idx; if (ledgerCache.has(key)) return ledgerCache.get(key);
  for (const rpc of ledgerRpc()) {
    try {
      const j = await getJSON(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'ledger', params: [{ ledger_index: idx }] }) }, 6000);
      const l = j.result && j.result.ledger;
      if (l && l.ledger_hash && (l.closed || j.result.validated)) { const v = { index: Number(l.ledger_index), hash: l.ledger_hash, closeTime: l.close_time_iso || l.close_time_human }; if (idx !== 'validated') { ledgerCache.set(key, v); while (ledgerCache.size > LEDGER_CACHE_MAX) ledgerCache.delete(ledgerCache.keys().next().value); } return v; }
    } catch {}
  }
  return null;
}
const STARMAP_TTL = 5 * 60 * 1000;       // свежий кэш 5 мин
const STARMAP_STALE = 60 * 60 * 1000;    // устаревший ещё час отдаём сразу, обновляем в фоне
const refreshing = new Set();
const STARMAP_NEG = 60 * 1000;           // t1296u: failed cold fetch → fallback for 60 s (no 8 s wait on every refresh)
const STARMAP_BG_MS = 45000;             // t1837: give Odin more time on background refresh (was 20 s)
const STARMAP_BOOT_MS = 45000;           // t1837: boot warm may wait this long per attempt
const STARMAP_BOOT_TRIES = 3;            // t1837: one try + two retries
const STARMAP_ADOPT_MS = 15000;          // t1837: retry adopting a live map while the room stays idle
const starmapFailAt = new Map();         // mode → time of the last failed foreground fetch with no cache

async function fetchStarmapLive(mode, ms = 8000) {
  // одна попытка; ms укорочен для join (t1116u), чтобы QR билета не ждал hung odinseyes
  const sm = await getJSON(`${STARMAP}?mode=${mode}`, {}, ms);
  if (!sm.ok || !Array.isArray(sm.nodes)) throw new Error('bad starmap');
  cache.set('S' + mode, { t: Date.now(), v: structuredClone(sm) });
  return sm;
}
async function fetchStarmapLiveTries(mode, ms, tries) {
  const n = Math.max(1, Math.min(5, Number(tries) || 1));
  const wait = Number.isFinite(+ms) && +ms > 0 ? +ms : 8000;
  let last;
  for (let i = 0; i < n; i++) {
    try { return await fetchStarmapLive(mode, wait); }
    catch (e) {
      last = e;
      console.warn(`starmap live ${mode} try ${i + 1}/${n}:`, e && e.message || e);
    }
  }
  throw last;
}
function refreshStarmapBg(mode) {
  if (OFFLINE || refreshing.has(mode)) return;
  refreshing.add(mode);
  fetchStarmapLive(mode, STARMAP_BG_MS).then(() => starmapFailAt.delete(mode)).catch(e => console.warn('starmap bg', mode, e.message)).finally(() => refreshing.delete(mode));
}

// лицензии Odin: кэш как у starmap (5 мин свежий, час устаревший с фоновым обновлением); fresh — новая сессия охоты
let licRefreshing = false;
const txt = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>"`]/g, '').slice(0, 128) : v;
async function fetchLicensesLive() {
  const j = await getJSON(LICENSES, {}, 6000);
  if (!j || !Array.isArray(j.licenses)) throw new Error('bad licenses');
  const v = { ok: true, count: j.licenses.length, _fetchedAt: new Date().toISOString(), licenses: j.licenses.map(l => ({ licenseNo: l.licenseNo, eye: txt(l.eye), eyeHex: txt(l.eyeHex), bg: txt(l.bg), bgFamily: txt(l.bgFamily), tier: txt(l.tier), owner: txt(l.owner), mintLedger: l.mintLedger })) };   // t1301u M7: upstream strings = plain text
  cache.set('LIC', { t: Date.now(), v });
  return v;
}
async function licenses(opts = {}) {
  const hit = cache.get('LIC'), age = hit ? Date.now() - hit.t : Infinity;
  if (!OFFLINE && (opts.fresh || age >= STARMAP_STALE)) {
    try { return { ...(await fetchLicensesLive()), _source: 'live' }; } catch (e) { console.warn('licenses', e.message); }
  } else if (hit && age < STARMAP_TTL) return { ...hit.v, _source: 'live' };
  else if (hit) {
    if (!OFFLINE && !licRefreshing) { licRefreshing = true; fetchLicensesLive().catch(e => console.warn('licenses bg', e.message)).finally(() => { licRefreshing = false; }); }
    return { ...hit.v, _source: 'live' };
  }
  if (hit) return { ...hit.v, _source: 'live' };
  try { return { ...JSON.parse(await readFile(join(dir, '3d/fixtures/licenses.json'), 'utf8')), _source: 'fixture' }; } catch { return null; }
}

async function starmap(mode, ledgerOverride, opts = {}) {
  mode = mode === 'active' ? 'active' : 'funding';
  const fresh = !!(opts && opts.fresh);   // новая сессия охоты: без кэша, чтобы новый NFT-ворон попал на карту
  const licP = licenses({ fresh }).catch(e => { console.warn('licenses', e.message); return null; });   // параллельно со starmap
  let sm, source = 'live';
  const hit = cache.get('S' + mode);
  const age = hit ? Date.now() - hit.t : Infinity;
  if (fresh && !OFFLINE) {
    // t1116u joinFast: отдать тёплый кэш сразу (фон обновит) — иначе hung odinseyes = до 8с до JOIN/QR
    const freshMs = Number.isFinite(+opts.freshMs) && +opts.freshMs > 0 ? +opts.freshMs : (opts.joinFast ? 2000 : 8000);
    const tries = Number.isFinite(+opts.starmapTries) && +opts.starmapTries > 0 ? Math.min(5, +opts.starmapTries) : 1;
    if (opts.joinFast && hit && age < STARMAP_STALE) {
      sm = structuredClone(hit.v);
      refreshStarmapBg(mode);
    } else {
      try { sm = await fetchStarmapLiveTries(mode, freshMs, tries); }
      catch (e) {
        console.warn(`starmap fresh ${mode}:`, e.message);
        if (hit) { sm = structuredClone(hit.v); source = 'live'; }
      }
    }
  } else if (hit && age < STARMAP_TTL) {
    sm = structuredClone(hit.v);
  } else if (hit && age < STARMAP_STALE) {
    // устарел, но есть — отдать сразу, обновить в фоне
    sm = structuredClone(hit.v);
    refreshStarmapBg(mode);
  } else if (!OFFLINE && !hit && Date.now() - (starmapFailAt.get(mode) || 0) < STARMAP_NEG) {
    refreshStarmapBg(mode);   // t1296u: recent cold failure → fixture now, live map refreshes in the background
  } else if (!OFFLINE) {
    try { sm = await fetchStarmapLive(mode); starmapFailAt.delete(mode); }
    catch (e) {
      console.warn(`starmap ${mode}:`, e.message);
      if (hit) { sm = structuredClone(hit.v); source = 'live'; }
      else { starmapFailAt.set(mode, Date.now()); refreshStarmapBg(mode); }
    }
  }
  if (!sm) { sm = JSON.parse(await readFile(join(DOCK_TEST && process.env.DOCK_TEST_STARMAP_DIR ? process.env.DOCK_TEST_STARMAP_DIR : join(dir, '3d/fixtures'), 'starmap-' + mode + '.json'), 'utf8')); source = 'fixture'; }   // t1233u: test-only upstream override
  if (ledgerOverride != null && ledgerOverride !== '' && typeof ledgerIndexOf(ledgerOverride) !== 'number') ledgerOverride = null;   // t1301u: junk ?ledger= is ignored
  const idx = ledgerOverride ? Number(ledgerOverride) : sm.nowLedger;
  // ledger hash — только если уже в кэше или быстрый RPC; иначе не блокируем загрузку
  if ((source === 'live' || ledgerOverride) && !OFFLINE) {
    const key = 'L' + idx;
    let lh = ledgerCache.get(key) || null;
    if (!lh) {
      try { lh = await Promise.race([ledgerHash(idx), new Promise(r => setTimeout(() => r(null), 1500))]); } catch { lh = null; }
    }
    if (lh) { sm._ledgerHash = lh.hash; sm._ledgerCloseTime = lh.closeTime; }
    else if (ledgerOverride) delete sm._ledgerHash;
    if (ledgerOverride) sm.nowLedger = idx;
  }
  sm._source = source;
  // Always overlay persistent docks, including warm joinFast and stale external maps.
  overlayDocks(sm, newRavens);
  if (dockReg) dockReg.overlay(sm);   // t1233u: existing docks never vanish; any other upstream raven hidden until owner activation; activated docks keep permanent late slots
  // краска воронов: лицензии (fresh → свежие, как starmap новой сессии), склейка owner → address
  try {
    const lic = await licP;
    if (lic) { C.mergeLicenses(sm, lic); sm._licensesSource = lic._source; sm._licensesAt = lic._fetchedAt || null; }
  } catch (e) { console.warn('licenses merge', e.message); }
  // EXTRA_RAVENS=rAddr1,rAddr2 — тестовые вороны (testnet), планеты на следующей сессии
  const extra = String(process.env.EXTRA_RAVENS || '').split(/[\s,]+/).map(s => s.trim()).filter(Boolean)
    .concat(shevrLogin ? shevrLogin.registered() : []);   // t1738 SH+Evr: hook-registered players (testnet) fly as ravens
  if (extra.length) {
    if (!Array.isArray(sm.nodes)) sm.nodes = [];
    const have = new Set(sm.nodes.map(n => n && n.address).filter(Boolean));
    for (const address of extra) {
      if (have.has(address)) continue;
      sm.nodes.push({
        address, type: 'raven', size: 2, status: 4, name: 'TEST',
        rep: 0, vig: 50, stake: 0, backed: 0, classLabel: 'test', guard: 'v5'
      });
      have.add(address);
    }
    sm._extraRavens = extra;
  }
  cleanNodeNames(sm);   // t1301u H2/M7: third-party / persisted node names are display text only — no markup characters
  return sm;
}
function cleanNodeNames(sm) {
  if (!sm || !Array.isArray(sm.nodes)) return;
  for (const n of sm.nodes) if (n && typeof n.name === 'string' && /[\u0000-\u001f\u007f<>"`]/.test(n.name)) n.name = n.name.replace(/[\u0000-\u001f\u007f<>"`]/g, '').slice(0, 64);
}

// t1089: реестр новых воронов (держатели NFT Odin без ворона на карте) — переживает рестарт
const newRavensFile = process.env.NEW_RAVENS_FILE || join(dataDir, 'new-ravens.json');
const newRavens = new Map(Object.entries((() => { try { return JSON.parse(readFileSync(newRavensFile, 'utf8')); } catch { return {}; } })()));
// Serialize atomic saves: overlapping account logins must not truncate/overwrite each other.
let ravenSave = Promise.resolve();
function saveRavens() {
  const json = JSON.stringify(Object.fromEntries(newRavens), null, 1);
  const write = ravenSave.catch(() => {}).then(async () => {
    await mkdir(dirname(newRavensFile), { recursive: true });
    const tmp = newRavensFile + '.tmp';
    await writeFile(tmp, json); await rename(tmp, newRavensFile);
  });
  ravenSave = write; return write;
}
// t1233u: ONE persistent server registry (no browser poller). OFFLINE only with DOCK_REGISTRY_TEST=1 (tests point RPC/registry/baseline at mocks).
const dockRegFile = resolve(process.env.DOCK_REGISTRY_FILE || join(dataDir, 'dock-registry.json'));   // private server state: never served (see privateFinancialFiles)
const dockReg = (!OFFLINE || DOCK_TEST) ? createDockRegistry({ file: dockRegFile,
  baseline: DOCK_TEST && process.env.DOCK_BASELINE_FILE ? JSON.parse(readFileSync(process.env.DOCK_BASELINE_FILE, 'utf8')) : DOCK_BASELINE,
  rpc: (process.env.ODIN_NFT_RPC || 'https://xahau.network').split(',').map(s => s.trim()).filter(Boolean), fetchJson: getJSON, log: console.log,
  licencesUrl: process.env.DOCK_LICENCES_URL || LICENSES, pollMs: +process.env.DOCK_POLL_MS || 5 * 60e3,
  onActivated: () => applyBetweenHunts(hunt) }) : null;
if (dockReg) dockReg.load();
const ravenRegistrations = new Map();
async function registerNewRaven(address) {
  if (ravenRegistrations.has(address)) return ravenRegistrations.get(address);
  const task = (async () => {
    if (newRavens.has(address)) return false;
    // Missing external data is not permission to forget an existing dock.
    const sm = await starmap('funding');
    if (newRavens.has(address)) return false;
    const n = sm?.nodes?.find(x => x?.address === address && x.type === 'raven');
    const created = !n;
    newRavens.set(address, { at: new Date().toISOString(), ...(n ? { node: snapshotDock(n) } : {}) });
    try { await saveRavens(); }
    catch (e) { newRavens.delete(address); throw e; }
    if (created) console.log('[raven] new persistent dock registered');
    // Includes existing external docks missing from a stale lobby snapshot. Never rebuild a hunt.
    try { if (hunt?.reloadWorld) await hunt.reloadWorld(created ? 'new-raven' : 'known-dock'); }
    catch (e) { console.warn('[raven] reload', e.message); }
    return created;
  })();
  ravenRegistrations.set(address, task);
  try { return await task; } finally { if (ravenRegistrations.get(address) === task) ravenRegistrations.delete(address); }
}
let dockSync = null;
// t1296u: answer from the room world + saved docks first, so a page refresh is not blocked on a cold external starmap.
async function playerDock(address, mode) {
  if (ravenRegistrations.has(address)) await ravenRegistrations.get(address);
  const rw = hunt?.room?.world, wn = rw?.byAddr?.[address];
  if (wn && wn.type === 'raven' && (!dockReg || dockReg.isVisible(address))) {
    if (!newRavens.has(address)) playerDockSlow(address, mode).catch(e => console.warn('[dock] snapshot', e.message));   // keep the persistent snapshot, off the critical path
    return dockState(address, { nodes: [{ address, type: 'raven', ...snapshotDock(wn) }] }, hunt.room);
  }
  return playerDockSlow(address, mode);
}
async function playerDockSlow(address, mode) {
  const sm = await starmap(mode);
  const node = sm.nodes?.find(n => n?.address === address && n.type === 'raven');
  if (node) {
    // Called only for a live verified session. Snapshot identity/palette for cold restart/fallback.
    const old = newRavens.get(address);
    const next = { ...(old || { at: new Date().toISOString() }), node: snapshotDock(node) };
    if (JSON.stringify(old) !== JSON.stringify(next)) {
      newRavens.set(address, next);
      try { await saveRavens(); }
      catch (e) { if (old) newRavens.set(address, old); else newRavens.delete(address); throw e; }
    }
    if (dockReg && hunt?.room?.world && hunt.room.world.byAddr[address]?.type !== 'raven') applyBetweenHunts(hunt);   // t1233u: same between-hunts rule as activation
    else if (hunt?.room?.world && hunt.room.phase !== 'hunt' && hunt.room.world.byAddr[address]?.type !== 'raven') {
      if (!dockSync) dockSync = hunt.reloadWorld('known-dock-sync').finally(() => { dockSync = null; });
      await dockSync;
    }
  }
  return dockState(address, sm, hunt?.room);
}
let hunt = null;   // комната онлайн-охоты (attachHunt)
// ворон ли адрес — та же карта, что у кассы: мир идущей комнаты; иначе starmap (кэш, затем свежий — новый NFT-ворон)
// t1082: пускаем и держателя любого URIToken от эмитента Odin (Xahau mainnet account_objects uri_token)
const ODIN_ISSUER = process.env.ODIN_NFT_ISSUER || 'rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb';
const ODIN_RPC = (process.env.ODIN_NFT_RPC || 'https://xahau.network').split(',').map(s => s.trim()).filter(Boolean);
const odinCache = new Map();   // addr → { v, at }
async function odinNftOf(address) {
  const c = odinCache.get(address); if (c && Date.now() - c.at < 5 * 60000) return c.v;
  for (const rpc of ODIN_RPC) {
    try {
      let marker, v = false;
      for (let i = 0; i < 10 && !v; i++) {
        const j = await getJSON(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'account_objects', params: [{ account: address, type: 'uri_token', limit: 400, ...(marker ? { marker } : {}) }] }) }, 8000);
        const r = j && j.result; if (!r) break;
        if (r.error === 'actNotFound') break;
        if (r.error) throw new Error(r.error);
        v = (r.account_objects || []).some(o => o && o.Issuer === ODIN_ISSUER);
        marker = r.marker; if (!marker) break;
      }
      odinCache.set(address, { v, at: Date.now() }); return v;
    } catch {}
  }
  return c ? c.v : false;
}
const odinHolderSync = a => { const c = odinCache.get(a); return !!(c && c.v); };
async function ravenOf(address, mode) {
  if (!isAddr(address)) return false;
  // t1233u: READ-ONLY (public /api/raven-check, chat, auth all call this). Never registers/persists/reloads anything. With the registry
  // the answer is ONLY "is a dock" (pinned existing set + authenticated activations); hidden upstream ravens are false on every path.
  if (dockReg) return dockReg.isVisible(address);
  const rw = hunt && hunt.room && hunt.room.peers.size ? hunt.room.world : null;
  if (rw) return C.isRaven(rw, address);
  const has = sm => !!(sm && Array.isArray(sm.nodes) && C.isRaven({ byAddr: { [address]: sm.nodes.find(n => n && n.address === address) } }, address));
  if (has(await starmap(mode))) return true;
  return OFFLINE ? false : has(await starmap(mode, null, { fresh: true }));
}
// Xaman SignIn: только при живых билетах (без них — прежний офлайн-вход в меню). OFFLINE+MOCK_TICKETS+MOCK_AUTH=1 — фальшивый Xaman (e2e;
// MOCK_AUTH_ACCOUNT=r… подписант, пусто — ждёт; MOCK_AUTH_REJECT=1 — отказ).
const authXumm = (() => {
  const cfg = ticketConfig();
  if (OFFLINE && process.env.MOCK_TICKETS === '1' && process.env.MOCK_AUTH === '1') {
    const f = process.env.MOCK_AUTH_ACCOUNT_FILE;   // t1298u: OFFLINE e2e only — signer can switch between SignIns
    if (f) { const m0 = mockSignInXumm({}); return { createSignIn: o => m0.createSignIn(o), getPayload: u => mockSignInXumm({ account: (() => { try { return readFileSync(f, 'utf8').trim(); } catch { return ''; } })() }).getPayload(u) }; }
    return mockSignInXumm({ account: process.env.MOCK_AUTH_ACCOUNT || '', reject: process.env.MOCK_AUTH_REJECT === '1' });
  }
  if (shevrLogin) return shevrLogin;   // t1738 SH+Evr: keyless login (no Xaman API)
  if (!cfg.live) return null;
  try { return createXumm({ key: cfg.xummKey, secret: cfg.xummSecret }); } catch (e) { console.warn('[auth] Xumm: ' + e.message); return null; }
})();
// t1027u: временно вход только тестовым кошельком капитана. AUTH_ALLOWLIST=r…,r… — свой список; AUTH_ALLOWLIST=off — все (откат). OFFLINE (e2e) — без списка.
const analyticsFile=resolve(process.env.ANALYTICS_FILE||join(dataDir,'server-analytics.json'));
const privateFinancialFiles=[analyticsFile,process.env.TICKET_SEATS_FILE,process.env.TICKET_ACCOUNTING_FILE,process.env.TICKET_PENDING_FILE,process.env.PAYOUT_QUEUE,process.env.AUTH_SESSIONS_FILE,dockRegFile].filter(Boolean).map(p=>resolve(p));   // t1233u: + dock registry (and its .tmp)
const analytics=createServerAnalytics({file:analyticsFile,probe:huntProbe(()=>hunt),log:console.warn,label:OFFLINE?'OFFLINE':'live'});
await analytics.load();analytics.start();
const authAudit=analyticsAuditTap(analytics,'auth',createAudit(process.env.AUTH_AUDIT_FILE||join(dataDir,'auth-audit.jsonl')));
const opsAudit=analyticsAuditTap(analytics,'ops',createAudit(process.env.OPS_AUDIT_FILE||join(dataDir,'ops-audit.jsonl')));
const sessAudit=analyticsAuditTap(analytics,'session',createAudit(process.env.SESSIONS_AUDIT_FILE||join(dataDir,'sessions-audit.jsonl')));
const AUTH_ALLOW = (() => { const v = process.env.AUTH_ALLOWLIST ?? (OFFLINE ? 'off' : 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN,rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx'); if (!v || v === 'off' || v === '0') return null; const s = new Set(v.split(/[\s,]+/).filter(isAddr)); return s.size ? s : null; })();
if (AUTH_ALLOW) console.log('[auth] allowlist: вход только ' + [...AUTH_ALLOW].map(a => a.slice(0, 6) + '…').join(', '));
const gameAllowed=a=>!AUTH_ALLOW||AUTH_ALLOW.has(a);
const analyticsOnly=a=>ANALYTICS_ADMINS.includes(a)&&!gameAllowed(a);
const signinAllow=AUTH_ALLOW?new Set([...AUTH_ALLOW,...ANALYTICS_ADMINS]):null;
// t1233u: the ONLY activation path: a completed Xaman SignIn (auth.mjs calls this after meta.signed) → fresh validated-ledger licence check.
// t1449u: journal-only note of WHY a completed sign-in has no raven licence (read by the commander Wallets log). Never changes access.
const ravenDeniedAudit=createAudit(join(dataDir,'raven-denials.jsonl'));
const ravenDenied=(a,state,reason)=>{try{ravenDeniedAudit('raven-denied',{address:a,state:state?String(state).slice(0,40):null,reason:reason?String(reason).slice(0,60):null});}catch(_){}};
async function signedInRaven(a) {
  const r = await activateOnAuthenticatedLogin(dockReg, a, { log: console.log, label: 'sign-in' });
  let v; try { v = await ravenOf(a, 'funding'); } catch (e) { ravenDenied(a, 'check-error', null); throw e; }
  if (!v) ravenDenied(a, r ? r.state : 'not-visible', r ? r.reason : null); return v;
}
// t1839: bank 1-drop login still opens the dock the same way as a Xaman sign-in (idle rebuild via onActivated).
async function shevrLoginRaven(a) {
  const ok = !!(shevrLogin && shevrLogin.playerTagOf(a));
  if (ok) await activateOnAuthenticatedLogin(dockReg, a, { log: console.log, label: 'shevr-login' });
  return ok;
}
const xamanAuth = createXamanAuth({ xumm: authXumm, ravenOf: a => analyticsOnly(a)?(ravenDenied(a,'analytics-only',null),false):(shevrLogin&&authXumm===shevrLogin?shevrLoginRaven(a):signedInRaven(a)),   /* t1738: hook accepted the login = raven gate; t1839 also activates the dock */ log: console.log, allow: signinAllow, audit: authAudit, sessionsFile: process.env.AUTH_SESSIONS_FILE || join(dataDir, 'auth-sessions.json'), auditFile: join(dataDir, 'auth-audit.jsonl') });
try { const n = xamanAuth.hydratePlats(); if (n) console.log('[auth] hydrated ' + n + ' session platform(s) from sign-in journal'); } catch (e) { console.warn('[auth] hydrate plats ' + (e && e.message)); }
// минт корабля: тот же Xumm, что у билетов (только live с ключами); QR = готовый Payment, игрок лишь подтверждает
const mintPriceGate=createMintPriceGate({cfg:ticketConfig(),issuer:process.env.SHIP_MINT_ISSUER});
// t1762: under SH+Evr the legacy desk is off (ticketConfig().live is never true) and sign-in is keyless, so the Forge gets its own Xaman
// client from the Space Hunt app keys when SHIP_MINT_XUMM=1 (mint SignRequests only; no ticket/pool use).
const forgeXumm = (() => { if (OFFLINE || process.env.SHIP_MINT_XUMM !== '1') return null; const c = ticketConfig(); if (!c.xummKey || !c.xummSecret) return null; try { return createXumm({ key: c.xummKey, secret: c.xummSecret }); } catch (e) { console.warn('[ship-mint] Xumm: ' + e.message); return null; } })();
const shipMint = createShipMint({priceCheck:opts=>OFFLINE?Promise.resolve({ready:false,error:'offline'}):mintPriceGate.inspect(opts), xumm: forgeXumm || (ticketConfig().live && authXumm && authXumm.createPayload ? authXumm : null), tokenOf: a => gameAllowed(a)?xamanAuth.tokenOf(a):null, log: console.log });
const leadersRaw = createLeaders({ file: process.env.LEADERS_FILE || join(dataDir, 'leaders.json') });
const sessionMaps = createSessionMaps({
  file: process.env.SESSION_MAPS_FILE || join(dataDir, 'session-maps.json'),
  analyticsFile,
  opsFile: process.env.OPS_AUDIT_FILE || join(dataDir, 'ops-audit.jsonl'),
  log: console.warn,
});   // t1626u

// t1265u: shared nickname registry (game + chat). Seeded from both stores; existing collisions grandfathered.
const STAFF_ADDRS = new Set(String(process.env.COMMS_STAFF || 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN,rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto').split(/[\s,]+/).filter(a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a)));
const nameRegistry = createNameRegistry({
  file: process.env.NAME_REGISTRY_FILE || join(dataDir, 'name-registry.db'),
  isStaff: a => STAFF_ADDRS.has(a),
  log: console.log,
});
// t1115u: профили (имя/корпус) — data/player-profiles.json, OFFLINE → temp dataDir
const playerProfiles = createPlayerProfiles({ file: process.env.PLAYER_PROFILES_FILE || join(dataDir, 'player-profiles.json'), log: console.warn, nameRegistry });
const dockNames = createDockNames({ file: join(dataDir, 'dock-names-cache.json'), starmap: m => starmap(m), profileNameOf: a => { try { return playerProfiles.get(a)?.name || null; } catch { return null; } }, hideExplorer: (process.env.DOCK_NAMES_HIDE || '').split(',').filter(Boolean), log: console.warn });   // t1521u
// seed registry from game + chat (chat profiles read via temporary SQLite)
{
  const entries = playerProfiles.entries().filter(e => e.name);
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const cdb = new DatabaseSync(process.env.COMMS_DB || join(dir, 'data/comms.db'), { readOnly: true });
    for (const r of cdb.prepare('SELECT address, name, name_at FROM profiles WHERE name IS NOT NULL AND trim(name) != \'\'').all()) {
      entries.push({ address: r.address, name: r.name, at: r.name_at || 0, source: 'chat' });
    }
    cdb.close();
  } catch (e) { console.warn('[name-registry] chat seed', e.message); }
  // crew display names become reserved
  const crewNicks = entries.filter(e => STAFF_ADDRS.has(e.address) && e.name).map(e => e.name);
  nameRegistry.refreshReserved(crewNicks);
  const seeded = nameRegistry.seed(entries);
  if (seeded.collisions.length) console.warn('[name-registry] grandfathered collisions:', seeded.collisions.length);
}
// t926: «Чат». Ворон — тот же ravenOf, что у входа; цвет/лицензия — из /api/licenses (owner). LS — из событий leaders (обёртка).
let alerts = null; try { alerts = createAlerts({ root: dir, dataDir, stateFile: process.env.ALERTS_STATE_FILE || join(dataDir, 'alerts-state.json'), commsStats: since => comms.stats(since), log: console.log }); } catch (e) { console.warn('[alerts] init', e.message); }
process.on('uncaughtExceptionMonitor', (e, origin) => { try { alerts && alerts.onCrash(e, origin); } catch {} });
// t1301u C1: a stray rejected promise (one bad request, one failed upstream call) is logged; the game keeps serving.
// Real uncaught exceptions still exit and systemd restarts (state after an arbitrary throw is not trusted).
let unhandledN = 0;
process.on('unhandledRejection', e => { unhandledN++; if (unhandledN <= 50 || unhandledN % 100 === 0) console.warn(`[guard] unhandledRejection #${unhandledN}: ${e && e.stack ? String(e.stack).split('\n').slice(0, 3).join(' | ') : e}`); });   // только наблюдение: поведение при сбое не меняется
const comms = createComms({
  notify: (t, p) => { try { alerts && alerts.notify(t, p); } catch {} },
  languageOf: address => {const p=playerProfiles.get(address);return {language:p?.language||'en',canChooseLanguage:!!p?.canChooseLanguage};},
  dbFile: process.env.COMMS_DB || join(dir, 'data/comms.db'), secretFile: join(dir, 'data/comms.secret'),
  ravenOf: a => ravenOf(a, 'funding'),
  ravenInfo: async a => { const l = await licenses().catch(() => null); const x = l && Array.isArray(l.licenses) ? l.licenses.find(v => v && v.owner === a) : null; return x ? { eyeHex: x.eyeHex || null, licenseNo: x.licenseNo || null, tier: x.tier || null } : null; },
  log: console.log,
  nameRegistry,
  huntPresence: () => (hunt && typeof hunt.presenceSnapshot === 'function') ? hunt.presenceSnapshot() : { phase: null, leftMs: 0, peers: [] },
  sessionLive: (a, s) => xamanAuth.sessionLive(a, s) && !analyticsOnly(a),   // t1298u: chat = live game session only
});
const leaders = comms.wrapLeaders(leadersRaw);
const bank = createBank({ file: process.env.BANK_FILE || join(dir, 'data/cosmic-bank.json') });   // выпуск — только на старте новой сессии
const faqPreferenceRoute=createFaqPreferenceRoute({profiles:playerProfiles,sessionLive:(a,s)=>xamanAuth.sessionLive(a,s)});
const languageRoutes=createLanguageRoutes({profiles:playerProfiles,sessionLive:(a,s)=>xamanAuth.sessionLive(a,s)});
const walletEvents=createWalletEvents({file:join(dataDir,'wallet-events.jsonl'),log:console.warn});
const walletStats=createWalletStats({dataDir,reviewFile:OFFLINE?null:resolve(dir,process.env.TICKET_REVIEW_FILE||'.data/receipt-review.json'),nameOf:a=>{try{return playerProfiles.get(a)?.name||null;}catch{return null;}},log:console.warn});
const reviewAcks=OFFLINE?null:createReviewAcks({file:process.env.REVIEW_ACKS_FILE||join(dataDir,'review-acks.json')});   // t1568u: ack file only, never receipt-review.json
const suspectReviews=OFFLINE?null:createSuspectReviews({file:process.env.SUSPECT_REVIEWS_FILE||join(dataDir,'suspect-reviews.json'),audit:(action,data)=>{try{opsAudit(action,data);}catch(_){}}});   // t1631u
const analyticsRoutes=createAnalyticsRoutes({analytics,sessionLive:(a,s)=>xamanAuth.sessionLive(a,s),nameOf:a=>playerProfiles.get(a)?.name||null,queue:OFFLINE?null:payoutQueueFileAdapter(process.env.PAYOUT_QUEUE||join(dir,'data/pending-payouts.json')),review:OFFLINE?null:receiptReviewView(resolve(dir,process.env.TICKET_REVIEW_FILE||'.data/receipt-review.json'),reviewAcks),reviewAcks,suspectReviews,walletQuery:(section,q)=>walletStats.query(section,q)});
const mail = createMail({ log: console.log });   // t1527u
const authWatchers = new Set();   // t1022u: SSE /api/xaman-auth/watch
// t1301u M3: limits are per REAL client (clientIp: last X-Forwarded-For from Caddy on loopback), not one shared 127.0.0.1 bucket.
const RL = {
  api: createLimiter({ windowMs: 60000, max: Number(process.env.RL_API_PER_MIN) || 900 }),        // any /api/* (tx-feed, presence, polls…)
  rpc: createLimiter({ windowMs: 60000, max: Number(process.env.RL_RPC_PER_MIN) || 60 }),         // endpoints that cost an outbound RPC/upstream call
  start: createLimiter({ windowMs: 60000, max: Number(process.env.RL_START_PER_MIN) || 12 }),     // new Xaman payloads (SignIn / mint)
  csp: createLimiter({ windowMs: 60000, max: 20 }),
};
const SSE_CAP = createConnCap({ perKey: Number(process.env.SSE_PER_IP) || 16, total: Number(process.env.SSE_TOTAL) || 4000 });
function rateOk(req, res, p, u) {
  if (!p.startsWith('/api/')) return true;
  const ip = clientIp(req);
  const deny = () => { res.writeHead(429, { 'content-type': types['.json'], 'cache-control': 'no-store', 'retry-after': '10' }); res.end(JSON.stringify({ error: 'slow-down' })); return false; };
  if (!RL.api.hit(ip)) return deny();
  const q = k => u.searchParams.get(k);
  const rpc = p === '/api/ledger' || (p === '/api/starmap' && q('ledger')) || p === '/api/raven-stats' || p === '/api/raven-check' || p === '/api/ship-mint-watch'
    || (p === '/api/ship-nfts' && q('fresh') === '1') || (p === '/api/ship-mint-supply' && q('fresh') === '1') || (p === '/api/ship-mint' && req.method === 'GET' && !q('uuid'));
  if (rpc && !RL.rpc.hit(ip)) return deny();
  if (req.method === 'POST' && (p === '/api/xaman-auth' || p === '/api/ship-mint') && !RL.start.hit(ip)) return deny();
  if (p === '/api/csp-report' && !RL.csp.hit(ip)) { res.writeHead(204); res.end(); return false; }
  return true;
}
// t1301u: CSP report-only collector (count + short summary in the journal; body capped, nothing stored)
let cspSeen = 0;
async function cspReport(req, res) {
  let t = ''; try { await new Promise((ok, no) => { req.setEncoding('utf8'); req.on('data', d => { t += d; if (t.length > 8192) { req.destroy(); no(new Error('big')); } }); req.on('end', ok); req.on('error', no); }); } catch { t = ''; }
  try { const j = JSON.parse(t || '{}'); const r = j['csp-report'] || (Array.isArray(j) ? (j[0] && j[0].body) : j.body) || j; cspSeen++;
    if (cspSeen <= 200 || cspSeen % 100 === 0) console.log(`[csp] #${cspSeen} ${String(r['effective-directive'] || r.effectiveDirective || r['violated-directive'] || '?').slice(0, 40)} blocked=${String(r['blocked-uri'] || r.blockedURL || '?').slice(0, 120)} page=${String(r['document-uri'] || r.documentURL || '?').replace(/[?#].*$/, '').slice(0, 80)}`); } catch {}
  res.writeHead(204, { 'cache-control': 'no-store' }); res.end();
}
// t1193u: maintenance mode. Operator-only (data/maintenance.json via maint.mjs); the web can only READ the status.
const maintenance = createMaintenance({ file: resolve(process.env.MAINTENANCE_FILE || join(dataDir, 'maintenance.json')), log: console.log });
const MAINT_PAGE = join(dir, '3d', 'maintenance.html');
const serveMaintenancePage = async res => { const b = await readFile(MAINT_PAGE); res.writeHead(200, { 'content-type': types['.html'], 'cache-control': 'no-store', 'x-space-hunt-maintenance': maintenance.mode }); res.end(b); };
const server = http.createServer(async (req, res) => {
  // t1301u C1: a malformed request-target / percent-encoding must answer 400, never reject the handler (Node 24 exits on that)
  let u, p;
  try { u = new URL(req.url, 'http://x'); p = decodeURIComponent(u.pathname); }
  catch { try { res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); res.end('400'); } catch {} return; }
  try {
    if (!rateOk(req, res, p, u)) return;   // t1301u M3: per-client limits on expensive unauthenticated endpoints
    if (p === '/api/csp-report' && req.method === 'POST') return await cspReport(req, res);
    if(await faqPreferenceRoute(req,res,u))return;
    if(await languageRoutes(req,res,u))return;
    if (p === '/api/maintenance') {   // t1193u: public read-only status; no mutation over HTTP, ever
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { 'content-type': types['.json'], allow: 'GET, HEAD', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'method' })); }
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); return res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ ...maintenance.publicStatus(), salesPaused: salesPaused() /* t2026 */ }));
    }
    if(p==='/api/game-telemetry'){res.writeHead(404);return res.end('404');} // optional telemetry deferred: awaiting owner's post-await session check
    if(await analyticsRoutes.handle(req,res,u))return;
    if (p === '/api/admin/mail-test') {   // t1527u: admin-only test email (live Xaman session + analytics allowlist)
      const h = { 'content-type': types['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (req.method !== 'POST') { res.writeHead(405, { ...h, allow: 'POST' }); return res.end(JSON.stringify({ error: 'method' })); }
      const address = String(req.headers['x-hunt-address'] || '').trim(), sid = String(req.headers['x-hunt-sid'] || '');
      const auth = authorizeAnalytics({ address, sid }, (a, s) => xamanAuth.sessionLive(a, s));
      if (auth.status !== 200) { res.writeHead(auth.status, h); return res.end(JSON.stringify({ error: auth.error })); }
      let body = {};
      try {
        body = await new Promise((ok, no) => {
          let t = ''; req.setEncoding('utf8');
          req.on('data', d => { t += d; if (t.length > 2048) { req.destroy(); no(Object.assign(new Error('big'), { status: 413 })); } });
          req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { no(Object.assign(new Error('bad-json'), { status: 400 })); } });
          req.on('error', no);
        });
      } catch (e) { res.writeHead(e.status || 400, h); return res.end(JSON.stringify({ error: e.status === 413 ? 'too-large' : 'bad-body' })); }
      const again = authorizeAnalytics({ address, sid }, (a, s) => xamanAuth.sessionLive(a, s));
      if (again.status !== 200) { res.writeHead(again.status, h); return res.end(JSON.stringify({ error: again.error })); }
      const to = (body && body.to != null && String(body.to).trim()) ? String(body.to).trim() : 'admin@spacehunt.space';
      const r = await mail.sendMail({ to, subject: 'Space Hunt test', text: 'This is a test email from Space Hunt.' });
      if (!r.ok) {
        const status = r.error === 'disabled' ? 503 : r.error === 'rate' ? 429 : r.error === 'bad-to' ? 400 : 502;
        res.writeHead(status, h); return res.end(JSON.stringify({ ok: false, error: r.error }));
      }
      res.writeHead(200, h); return res.end(JSON.stringify({ ok: true, id: r.id || null }));
    }
    if (p === '/api/starmap') { const sm = await starmap(u.searchParams.get('mode'), u.searchParams.get('ledger')); res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify(sm)); }
    if (p === '/api/dock-names') { res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); return res.end(JSON.stringify(dockNames.names())); }   // t1521u: public display names of raven docks
    if (p === '/api/licenses') { const l = await licenses(); res.writeHead(l ? 200 : 502, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify(l || { ok: false, error: 'no licenses' })); }
    // t1227u: exact starmap bytes the current room world was built from (same public data as /api/starmap + public room seed).
    // No arbitrary URL/ledger input; optional ?id is only compared. 404 = no kept room world yet (next join builds one).
    if (p === '/api/hunt-map') {
      const h = { 'content-type': types['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...h, allow: 'GET, HEAD' }); return res.end(JSON.stringify({ ok: false, code: 'method' })); }
      const pin = hunt && typeof hunt.roomMap === 'function' ? hunt.roomMap() : null;
      const id = u.searchParams.get('id');
      if (id != null && !/^[0-9a-f]{32}$/.test(id)) { res.writeHead(400, h); return res.end(JSON.stringify({ ok: false, code: 'bad-id' })); }
      if (!pin) { res.writeHead(404, h); return res.end(JSON.stringify({ ok: false, code: 'no-room-map' })); }
      if (id != null && id !== pin.mapId) { res.writeHead(409, h); return res.end(JSON.stringify({ ok: false, code: 'map-changed', mapId: pin.mapId })); }
      res.writeHead(200, { ...h, 'x-room-map': pin.mapId }); return res.end(req.method === 'HEAD' ? undefined : pin.body);
    }
    if (p === '/api/shevr/status') {   // t1813 M1: MAG/Lexx only (live Xaman session + analytics allowlist). Not public via Caddy.
      const h = { 'content-type': types['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...h, allow: 'GET, HEAD' }); return res.end(JSON.stringify({ error: 'method' })); }
      const address = String(req.headers['x-hunt-address'] || '').trim(), sid = String(req.headers['x-hunt-sid'] || '');
      const auth = authorizeAnalytics({ address, sid }, (a, s) => xamanAuth.sessionLive(a, s));
      if (auth.status !== 200) { res.writeHead(auth.status, h); return res.end(JSON.stringify({ error: auth.error })); }
      Promise.resolve(hunt && hunt.shevrStatus ? hunt.shevrStatus() : null).then(j => { res.writeHead(200, h); res.end(JSON.stringify(j || { variant: 'SH+Evr', enabled: false })); })
        .catch(e => { res.writeHead(500, h); res.end(JSON.stringify({ error: String(e && e.message) })); });
      return;
    }
    if (p === '/api/hunt-room') { res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ ...(hunt ? hunt.info({ resume: u.searchParams.get('resume') || '', address: u.searchParams.get('address') || '', sid: String(req.headers['x-hunt-sid'] || '') /* t1331u H1: own seat only, live Xaman session */ }) : { seed: null, online: 0 }), salesPaused: salesPaused() /* t2026 */ })); }
    if (p === '/api/bank') { res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify(hunt ? hunt.bankStatus() : bank.status())); }
    if (p === '/api/version') {   // t1282u: public version + changelog; no auth
      const h = { 'content-type': types['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...h, allow: 'GET, HEAD' }); return res.end(JSON.stringify({ error: 'method' })); }
      let body;
      try { body = JSON.stringify(await readPublicVersion(publicTicketInfo(ticketConfig()).network)); }
      catch (_) { res.writeHead(500, h); return res.end(JSON.stringify({ error: 'release-history-unavailable' })); }
      res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : body);
    }
    if (p === '/api/tickets') { res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify(Object.assign(publicTicketInfo(ticketConfig()), OFFLINE && process.env.MOCK_TICKETS === '1' ? { live: true, mock: true } : {}))); }
    if (p === '/api/fair-play') {   // t1572u: public read-only bank/payouts/rules; no auth, no secrets
      const h = { 'content-type': types['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...h, allow: 'GET, HEAD' }); return res.end(JSON.stringify({ error: 'method' })); }
      try { const body = JSON.stringify(OFFLINE ? { ok: false, error: 'offline' } : await fairPlayPublic.snapshot()); res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : body); }
      catch (_) { res.writeHead(500, h); return res.end(JSON.stringify({ ok: false, error: 'fair-play-unavailable' })); }
    }
    // t1019u: жив ли вход этого устройства (новый SignIn того же кошелька на другом устройстве → false)
    if (p === '/api/xaman-auth/session') {
      const a = String(u.searchParams.get('address') || ''), sid = u.searchParams.get('sid') || '';
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ ok: process.env.SINGLE_SESSION === '0' ? true : xamanAuth.sessionOk(a, sid),analyticsOnly:analyticsOnly(a) }));
    }
    // t1120: authoritative dock readiness for THIS verified wallet. No public creation/mock path.
    if (p === '/api/player-dock' && req.method === 'GET') {
      const address = String(u.searchParams.get('address') || ''), sid = u.searchParams.get('sid') || '';
      const headers = { 'content-type': types['.json'], 'cache-control': 'no-store' };
      if (!xamanAuth.sessionLive(address, sid)) { res.writeHead(401, headers); return res.end(JSON.stringify({ error: 'auth-required' })); }
      if(analyticsOnly(address)){res.writeHead(403,headers);return res.end(JSON.stringify({error:'analytics-only'}));}
      const v = await playerDock(address, u.searchParams.get('mode') === 'active' ? 'active' : 'funding');
      if (!xamanAuth.sessionLive(address, sid)) { res.writeHead(401, headers); return res.end(JSON.stringify({ error: 'auth-required' })); }
      res.writeHead(200, headers); return res.end(JSON.stringify(v));
    }
    // t1022u: живой канал отзыва (SSE) — окно с hunt.auth держит его всегда (хаб, меню, сектор, фон); новый SignIn → revoked сразу
    if (p === '/api/xaman-auth/end' && req.method === 'POST') {   // t1028u: «Завершить сессию Xaman» — sid гаснет и на сервере
      const ok = xamanAuth.endSession(String(u.searchParams.get('address') || ''), u.searchParams.get('sid') || '', { ip: clientIp(req), cid: u.searchParams.get('cid') || null });
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store', 'set-cookie': comms.sessCookieClear() }); return res.end(JSON.stringify({ ok }));   // t1298u: chat cookie gone too
    }
    if (p === '/api/xaman-auth/watch') {
      const a = String(u.searchParams.get('address') || ''), sid = u.searchParams.get('sid') || '';
      const release = SSE_CAP.acquire(clientIp(req));   // t1301u M3: bounded long-lived connections per client
      if (!release) { res.writeHead(429, { 'content-type': types['.json'], 'cache-control': 'no-store', 'retry-after': '30' }); return res.end(JSON.stringify({ error: 'slow-down' })); }
      res.on('close', release);
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      if (process.env.SINGLE_SESSION !== '0' && !xamanAuth.sessionOk(a, sid)) { res.write('event: revoked\ndata: {}\n\n'); return res.end(); }
      res.write('retry: 2000\nevent: ok\ndata: {}\n\n');
      const w = { a, sid, res }; authWatchers.add(w);
      const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (_) {} }, 15000);
      req.on('close', () => { clearInterval(hb); authWatchers.delete(w); });
      return;
    }
    if (p === '/api/xaman-auth') {
      // POST — новый SignIn (QR/ссылка); GET ?uuid= — статус (signed → address + hasRaven); GET без uuid — { live }
      const uuid = u.searchParams.get('uuid');
      // t1298u: the chat has no sign-in of its own. Old open chat windows (pre-t1298 «Backup Xaman sign-in») get a clear refusal.
      if (req.method === 'POST' && /^\/comms(\/|$)/.test((() => { try { return new URL(String(req.headers.referer || ''), 'http://x').pathname; } catch { return ''; } })())) { res.writeHead(403, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'Chat uses your game sign-in now — reload this window (F5)', code: 'comms-no-signin' })); }
      // t1301u H3: the poll result is released only with the pollKey the starting browser got from POST (x-auth-key header)
      const v = req.method === 'POST' ? await xamanAuth.start({ ip: clientIp(req), purpose: u.searchParams.get('purpose') || '', cid: u.searchParams.get('cid') || '', ua: req.headers['user-agent'] || '', prevUuid: String(req.headers['x-auth-prev-uuid'] || ''), prevKey: String(req.headers['x-auth-prev-key'] || '') })   // t1879u: New QR invalidates the previous login tag
        : uuid ? await xamanAuth.poll(uuid, String(req.headers['x-auth-key'] || '')) : { live: xamanAuth.live };
      let ck = null;
      if(v&&v.status==='signed'&&v.address){v.analyticsOnly=analyticsOnly(v.address);if(v.analyticsOnly)delete v.takeOver;else ck=comms.sessCookieHeader(v.address,v.sid);}   // t1298u: no chat token here; chat gets it only via game-token (live sid). Shared cookie for /comms/.
      res.writeHead(v.error === 'slow-down' ? 429 : 200, { 'content-type': types['.json'], 'cache-control': 'no-store', ...(ck ? { 'set-cookie': ck } : {}) });
      return res.end(JSON.stringify(v));
    }
    // t1298u: chat token ONLY for the game's live Xaman session on this browser: {address, sid} (hunt.auth), or a still-live
    // old v2 token (refresh), or the shared sh_sess cookie. No address-only / userToken path (closed hole: anyone → any wallet).
    if (p === '/api/comms/game-token' && req.method === 'POST') {
      const H = { 'content-type': types['.json'], 'cache-control': 'no-store' };
      let body = {}; try { body = await new Promise((ok, no) => { let t = ''; req.setEncoding('utf8'); req.on('data', d => { t += d; if (t.length > 4096) { no(new Error('big')); req.destroy(); } }); req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { ok({}); } }); req.on('error', no); }); } catch { body = {}; }
      if (!body || typeof body !== 'object') body = {};
      const addr = typeof body.address === 'string' ? body.address.trim() : '';
      const sid = typeof body.sid === 'string' ? body.sid : '';
      const refresh = typeof body.refresh === 'string' ? body.refresh : '';
      let who = null;
      if (addr || sid) {
        if (!isAddr(addr)) { res.writeHead(400, H); return res.end(JSON.stringify({ error: 'bad-address' })); }
        if (analyticsOnly(addr)) { res.writeHead(403, H); return res.end(JSON.stringify({ error: 'analytics-only' })); }
        if (sid && xamanAuth.sessionLive(addr, sid)) who = { address: addr, sid };
      } else if (refresh) {
        const r = comms.verifyToken(refresh);   // v2 only, and its sid must still be live
        if (r) who = { address: r.address, sid: r.sid };
      } else {
        const c = comms.readSessCookie(req);
        if (c) who = { address: c.address, sid: c.sid };
      }
      const tok = who ? comms.issueToken(who.address, who.sid) : null;
      if (!tok) { res.writeHead(401, H); return res.end(JSON.stringify({ error: 'Нужен вход из лобби игры', code: 401 })); }
      const ck = comms.sessCookieHeader(who.address, who.sid);
      res.writeHead(200, { ...H, ...(ck ? { 'set-cookie': ck } : {}) });
      return res.end(JSON.stringify({ ok: true, commsToken: tok, address: who.address }));
    }
    if (p.startsWith('/api/comms/')) return await comms.handle(req, res, u);   // t926
    // t1115u: профиль игрока (имя + корпус) — канон на сервере по адресу; запись только при sessionLive
    if (p === '/api/player-profile') {
      const readBody = () => new Promise((ok, no) => { let t = ''; req.setEncoding('utf8'); req.on('data', d => { t += d; if (t.length > 4096) { no(new Error('big')); req.destroy(); } }); req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { ok({}); } }); req.on('error', no); });
      if (req.method === 'GET') {
        const addr = String(u.searchParams.get('address') || '').trim();
        const sid = u.searchParams.get('sid') || '';
        if (!isAddr(addr)) { res.writeHead(400, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'bad-address' })); }
        if (!xamanAuth.sessionLive(addr, sid)) { res.writeHead(401, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'auth-required' })); }
        if(analyticsOnly(addr)){res.writeHead(403,{'content-type':types['.json']});return res.end(JSON.stringify({error:'analytics-only'}));}
        res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
        return res.end(JSON.stringify({ ok: true, profile: playerProfiles.get(addr) }));
      }
      if (req.method === 'POST') {
        let body = {}; try { body = await readBody(); } catch { body = {}; }
        const addr = String(body.address || '').trim();
        const sid = String(body.sid != null ? body.sid : '');
        if (!isAddr(addr)) { res.writeHead(400, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'bad-address' })); }
        if (!xamanAuth.sessionLive(addr, sid)) { res.writeHead(401, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'auth-required' })); }
        if(analyticsOnly(addr)){res.writeHead(403,{'content-type':types['.json']});return res.end(JSON.stringify({error:'analytics-only'}));}
        const patch = {};
        if ('name' in body) patch.name = body.name;
        if ('ship' in body) patch.ship = body.ship;
        if (!('name' in patch) && !('ship' in patch)) { res.writeHead(400, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'empty-patch' })); }
        const out = playerProfiles.set(addr, patch);
        const code = out && out.code === 'name-taken' ? 409 : (out && out.error ? 400 : 200);
        res.writeHead(code, { 'content-type': types['.json'], 'cache-control': 'no-store' });
        return res.end(JSON.stringify(out.error && out.code === 'name-taken' ? { error: NAME_TAKEN, code: 'name-taken' } : out));
      }
      res.writeHead(405, { 'content-type': types['.json'] }); return res.end(JSON.stringify({ error: 'method' }));
    }
    if (p === '/api/ship-mint') {
      // POST [?address=r…] — новый SignRequest минта (QR/ссылка/пуш); GET ?uuid= — статус; GET без uuid — { live, issuer, drops }.
      // CORS: страницу минта на pwa.exposed (AppLoader) можно направить на этот сервер.
      // t1301u H4: no private-network CORS grant; a push to a wallet's phone only for that wallet's own live session (x-hunt-sid)
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'x-hunt-sid, x-mint-prev-uuid' };
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      const uuid = u.searchParams.get('uuid');
      if (req.method === 'POST' && maintenance.closed()) { res.writeHead(503, { 'content-type': types['.json'], 'cache-control': 'no-store', ...cors }); return res.end(JSON.stringify({ error: 'maintenance', maintenance: maintenance.publicStatus() })); }   // t1193u: no new mint payload while closed; status/poll stay readable
      if(req.method==='POST'&&analyticsOnly(String(u.searchParams.get('address')||''))){res.writeHead(403,{'content-type':types['.json']});return res.end(JSON.stringify({error:'analytics-only'}));}
      const mAddr = String(u.searchParams.get('address') || '').trim(), mLive = isAddr(mAddr) && xamanAuth.sessionLive(mAddr, String(req.headers['x-hunt-sid'] || ''));
      const prevUuid = String(req.headers['x-mint-prev-uuid'] || '');
      const v = req.method === 'POST' ? await shipMint.start({ ip: clientIp(req), address: mLive ? mAddr : '', language: mLive ? playerProfiles.get(mAddr).language : 'en', prevUuid })
        : uuid ? await shipMint.poll(uuid) : await shipMint.readiness();
      res.writeHead(v.error === 'slow-down' ? 429 : 200, { 'content-type': types['.json'], 'cache-control': 'no-store', ...cors });
      return res.end(JSON.stringify(v));
    }
    if (p === '/api/ship-mint-watch') {
      // t744u: GET ?address=r…&since=<ms> → { paid:{txid,account,at}|null, minted:{txid,shipId,tokenId,uri}|null } по account_tx хука
      const v = OFFLINE ? { ok: false, error: 'offline' } : await shipMintWatch({ address: u.searchParams.get('address') || '', since: u.searchParams.get('since') });
      res.writeHead(v.error === 'bad-address' ? 400 : 200, { 'content-type': types['.json'], 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      return res.end(JSON.stringify(v));
    }
    if (p === '/api/ship-mint-supply') {
      // t1117u: { minted, max } from hook CNT + NUM (not holdings). ?fresh=1 forces refresh.
      const cors = { 'access-control-allow-origin': '*' };
      if (OFFLINE) { res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store', ...cors }); return res.end(JSON.stringify({ ok: false, minted: null, max: null, error: 'offline' })); }
      const v = u.searchParams.get('fresh') === '1' ? await shipMintSupply.refresh() : (shipMintSupply.get().ok ? shipMintSupply.get() : await shipMintSupply.refresh());
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store', ...cors });
      return res.end(JSON.stringify(v));
    }
    if (p === '/api/ship-mint-supply/watch') {
      // t1118u: SSE — shared backend poller pushes supply events to all viewers (no per-client RPC).
      const cors = { 'access-control-allow-origin': '*', 'cache-control': 'no-store', 'content-type': 'text/event-stream; charset=utf-8', connection: 'keep-alive', 'x-accel-buffering': 'no' };
      if (OFFLINE) { res.writeHead(200, cors); res.write('event: supply\ndata: {"ok":false,"error":"offline","minted":null,"max":null}\n\n'); return res.end(); }
      const release = SSE_CAP.acquire(clientIp(req));   // t1301u M3
      if (!release) { res.writeHead(429, { 'content-type': types['.json'], 'cache-control': 'no-store', 'retry-after': '30' }); return res.end(JSON.stringify({ error: 'slow-down' })); }
      res.on('close', release);
      res.writeHead(200, cors);
      res.write('retry: 3000\n');
      const unsub = shipMintSupply.attachSse(res);
      const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (_) {} }, 15000);
      req.on('close', () => { clearInterval(hb); unsub(); });
      return;
    }
    if (p === '/api/raven-check') {
      const addr = String(u.searchParams.get('address') || '').trim();
      if (!isAddr(addr)) { res.writeHead(400, { 'content-type': types['.json'] }); return res.end(JSON.stringify({ address: addr, error: 'bad-address' })); }
      const v = { address: addr, hasRaven: await ravenOf(addr, u.searchParams.get('mode') === 'active' ? 'active' : 'funding') };
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify(v));
    }
    if (p === '/api/raven-sessions' || p === '/api/raven-session-map') {   // t1626u: own session list / 2D map, live auth like /api/player-profile
      const addr = String(u.searchParams.get('address') || '').trim();
      const sid = String(u.searchParams.get('sid') || '');
      const SH = { 'content-type': types['.json'], 'cache-control': 'no-store' };
      if (req.method !== 'GET') { res.writeHead(405, SH); return res.end(JSON.stringify({ error: 'method' })); }
      if (!isAddr(addr)) { res.writeHead(400, SH); return res.end(JSON.stringify({ error: 'bad-address' })); }
      if (!xamanAuth.sessionLive(addr, sid)) { res.writeHead(401, SH); return res.end(JSON.stringify({ error: 'auth-required' })); }
      if (analyticsOnly(addr)) { res.writeHead(403, SH); return res.end(JSON.stringify({ error: 'analytics-only' })); }
      if (p === '/api/raven-sessions') {
        res.writeHead(200, SH);
        return res.end(JSON.stringify({ ok: true, sessions: sessionMaps.listFor(addr) }));
      }
      const session = String(u.searchParams.get('session') || '').trim();
      if (!session || session.length > 96) { res.writeHead(400, SH); return res.end(JSON.stringify({ error: 'bad-session' })); }
      const view = sessionMaps.mapFor(addr, session);
      const code = view.error === 'forbidden' ? 403 : view.error === 'not-found' ? 404 : 200;
      res.writeHead(code, SH);
      return res.end(JSON.stringify(view.error ? { ok: false, error: view.error } : view));
    }
    if (p === '/api/leaders') {   // t842u: топ воронов по выгруженному кладу (публичные агрегаты)
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify(leaders.top(u.searchParams.get('limit') || 20)));
    }
    if (p === '/api/raven-stats') {
      const addr = String(u.searchParams.get('address') || '').trim();
      const v = OFFLINE ? { ok: false, address: addr, error: 'offline', source: 'none' } : await ravenStats(addr);
      res.writeHead(v.error === 'bad-address' ? 400 : 200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify(v));
    }
    if (p === '/api/ship-nfts') {
      const addr = String(u.searchParams.get('address') || '').trim();
      const v = OFFLINE
        ? { ok: false, address: addr, error: 'offline', ships: [], ids: [], source: 'none' }
        : await shipNfts(addr, { fresh: u.searchParams.get('fresh') === '1' });
      res.writeHead(v.error === 'bad-address' ? 400 : 200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify(v));
    }
    if (p === '/api/ledger') { const ix = ledgerIndexOf(u.searchParams.get('index') || 'validated'); if (ix == null) { res.writeHead(400, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'bad-index' })); } const l = await ledgerHash(ix); res.writeHead(l ? 200 : 502, { 'content-type': types['.json'] }); return res.end(JSON.stringify(l || { error: 'no ledger' })); }
    if (p === '/api/tx-feed') {
      const since = Number(u.searchParams.get('since') || 0) || 0;
      const txs = txFeed.since(since);
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, since, txs, status: txFeed.status() }));
    }
  } catch (e) {   // t1301u M4: no internal error text to clients; details stay in the journal under a short id
    const id = Math.random().toString(36).slice(2, 10);
    console.warn(`[http] 500 ${id} ${p}: ${e && e.stack ? String(e.stack).split('\n').slice(0, 3).join(' | ') : e}`);
    try { if (!res.headersSent) res.writeHead(500, { 'content-type': types['.json'], 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'server-error', id })); } catch { return; }
  }
  // t1014: 2D Elite в корне убрана — корень ведёт в 3D
  // t1071: чистый URL — корень отдаёт 3D без /3d/ в адресе; старые /3d/ ссылки → /
  if (p === '/3d' || p === '/3d/' || p === '/3d/index.html') { res.writeHead(302, { location: '/' + u.search }); return res.end(); }
  if (p === '/index.html') p = '/';
  // t1193u: light maintenance page — always at /maintenance; the game entry (/) shows it only while effectively closed
  if (p === '/maintenance' || p === '/maintenance/' || p === '/maintenance.html') { try { return await serveMaintenancePage(res); } catch { res.writeHead(500); return res.end('500'); } }
  if (p === '/' && maintenance.closed()) { try { return await serveMaintenancePage(res); } catch { res.writeHead(500); return res.end('500'); } }
  // t926: не отдавать секреты/базы статикой (.env, data/comms.db, *.secret, бэкапы, серверный код чата)
  if (/(^|\/)\.|^\/(?:3d\/)?analytics\/|^\/(?:3d\/)?analytics-audit-adapter\.mjs$|\.corrupt(?:-|\.|$)|\.tmp(?:-|\.|$)|^\/data\/|^\/_bak|\.bak|\.(db|db-wal|db-shm|secret|jsonl)$|^\/(?:comms-server|language-policy|player-profiles|faq-preference|maintenance|maint|alerts)\.mjs$|^\/locales\/server\.mjs$|^\/xahau\/ship-mint-price\.mjs$/i.test(p)) { res.writeHead(404); return res.end('404'); }
  if (p === '/chart' || p === '/comms') { res.writeHead(302, { location: p + '/' + u.search }); return res.end(); }
  let f = normalize(join(dir, p));
  if (!f.startsWith(dir)) { res.writeHead(403); return res.end(); }
  // t1071: статика 3D с корня (icons/, fonts/, main.js…) — сперва 3d/, потом корень
  if (!p.startsWith('/3d/')) { const g = normalize(join(dir, '3d', p)); if (g.startsWith(join(dir, '3d'))) { try { await stat(p.endsWith('/') ? join(g, 'index.html') : g); f = g; } catch {} } }
  if(privateFinancialFiles.some(p=>f===p||f.startsWith(p+'.'))){res.writeHead(404);return res.end('404');}
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html');
    if (!publicFile(relative(dir, f).split(sep).join('/'))) { res.writeHead(404); return res.end('404'); }   // t1301u M2: allow-list of client files only
    const b = await readFile(f); const ext = extname(f); const hdr = { 'content-type': types[ext] || 'application/octet-stream' }; if (ext === '.html' || ext === '.js' || ext === '.mjs') hdr['cache-control'] = 'no-store'; res.writeHead(200, hdr); res.end(b); }
  catch { res.writeHead(404); res.end('404'); }
});
await comms.attachWs(server);   // t926: /ws/comms (до hunt — hunt-room пропускает /ws/comms)
hunt = await attachHunt(server, {notify: (t, p) => { try { alerts && alerts.notify(t, p); } catch {} }, maintenance, instructionLanguageOf:(a,s)=>xamanAuth.sessionLive(a,s)?playerProfiles.get(a).language:'en', odinNft: a => dockReg ? false : odinHolderSync(a) /* t1233u: with the registry, only docks of the CURRENT world may pay */, starmap, bank, userTokenOf: a => xamanAuth.tokenOf(a), rememberUserToken: (a, t) => xamanAuth.remember(a, t), authLive: (a, sid) => xamanAuth.sessionLive(a, sid) && !analyticsOnly(a) /* t1301u H1: identity = live Xaman session */, profileNameOf: a => { try { return playerProfiles.get(a)?.name || null; } catch { return null; } }, takeOverOk: process.env.TAKEOVER_SIGNIN === '0' ? null : (a, t) => xamanAuth.consumeTakeOver(a, t), leaders, authOk: process.env.SINGLE_SESSION === '0' ? null : (a, sid) => xamanAuth.sessionOk(a, sid) , sessionPlat: (a, s) => { try { return xamanAuth.sessionPlat(a, s); } catch { return null; } }, authGate: AUTH_ALLOW ? a => AUTH_ALLOW.has(a) : null, audit: sessAudit, ops: opsAudit,analytics,integrity:e=>analytics.integrity(e), wallet:(action,data)=>walletEvents.record(action,data), sessionMaps });   // t1626u

// t1264u: refresh chat presence when hunt roster changes (throttle inside bPresence)
setInterval(() => { try { comms.bPresence && comms.bPresence(); } catch {} }, 2000).unref?.();

// t1193u: wire the probe only after the room exists; until then maintenance can never become effective.
maintenance.setProbe(() => hunt && hunt.drainStatus ? hunt.drainStatus() : { safe: false, blockers: ['no-room'] });
// t1836: pin the room world before listen (and again when maintenance turns off) so /api/hunt-map is ready
// and the first JOIN does not hit world-mismatch. Does not open a hook session or sign anything.
async function warmRoomWorld(why) {
  try {
    if (!hunt || typeof hunt.ensureWorld !== 'function') return;
    if (maintenance.closed && maintenance.closed()) { console.log('[hunt] world warm skipped (' + why + ', maintenance)'); return; }
    const already = hunt.roomMap && hunt.roomMap();
    if (already && already.mapId) {
      console.log('[hunt] world already pinned · map ' + String(already.mapId).slice(0, 12) + ' (' + why + ')');
      if ((hunt.worldSource && hunt.worldSource()) === 'fixture') scheduleAdoptLiveWorld(why);
      return;
    }
    // t1837: give Odin up to 45 s, three tries. Ordinary joins still use joinFast (2 s).
    await hunt.ensureWorld({ mode: 'active', joinFast: false, fresh: true, freshMs: STARMAP_BOOT_MS, starmapTries: STARMAP_BOOT_TRIES });
    const pin = hunt.roomMap && hunt.roomMap();
    const src = hunt.worldSource && hunt.worldSource();
    console.log('[hunt] world warmed (' + why + ')' + (pin && pin.mapId ? ' · map ' + String(pin.mapId).slice(0, 12) : '') + (src ? ' · ' + src : ''));
    if (src === 'fixture') scheduleAdoptLiveWorld(why);
  } catch (e) { console.warn('[hunt] world warm (' + why + ') ' + ((e && e.message) || e)); }
}
let adoptLiveScheduled = false;
function scheduleAdoptLiveWorld(why) {
  if (OFFLINE || adoptLiveScheduled) return;
  adoptLiveScheduled = true;
  let n = 0;
  const tick = async () => {
    n++;
    try {
      await fetchStarmapLiveTries('active', STARMAP_BOOT_MS, STARMAP_BOOT_TRIES);
      if (!hunt || typeof hunt.adoptLiveWorld !== 'function') return;
      const r = await hunt.adoptLiveWorld((why || 'boot') + '-adopt');
      if (r && r.ok) return;
      if (r && r.reason === 'already-live') { console.log('[hunt] room already on live starmap (' + why + ')'); return; }
      if (r && r.reason === 'not-idle') {
        console.log('[hunt] live starmap waiting for idle room (' + why + ')');
      } else {
        console.warn('[hunt] live starmap adopt (' + why + ')', (r && r.reason) || 'failed');
      }
    } catch (e) {
      console.warn('[hunt] live starmap adopt (' + why + ')', (e && e.message) || e);
    }
    const t = setTimeout(tick, STARMAP_ADOPT_MS);
    if (t.unref) t.unref();
  };
  void tick();
}
maintenance.onChange((to, from, meta) => { try { opsAudit('maintenance', { from, to, requested: meta.requested, fault: meta.fault || null }); } catch {} try { hunt && hunt.onMaintenance && hunt.onMaintenance(to); } catch (e) { console.warn('[maintenance] notify', e.message); } if (to === 'off') void warmRoomWorld('maintenance-off'); });
maintenance.start(); maintenance.evaluate();
await warmRoomWorld('boot');
// каждая новая закрытая книга Xahau → +1 книга банка (в реальном времени, при любом онлайне, в т.ч. 0)
const onLedger = idx => { if (hunt) hunt.onLedger(idx); else bank.ledger(idx); };   // книги — только отметка, банк ими не дозревает
const txFeed = process.env.LEDGER_FEED === '0' ? { since: () => [], status: () => ({ ok: false, off: true }) } : startLedgerFeed({ starmap, onLedger });
server.listen(port, process.env.HOST || '127.0.0.1', () => {
  try { alerts && alerts.start(); } catch (e) { console.warn('[alerts] start', e.message); }
  console.log(`Космическая охота: 3D-космос http://localhost:${port}/3d/  ·  2D-карта космоса http://localhost:${port}/chart/  ·  старая 2D Elite http://localhost:${port}/` + (OFFLINE ? '  [OFFLINE=1: только фикстура]' : ''));
  // прогрев starmap при старте — первый игрок не ждёт 15 с odinseyes
  if (!OFFLINE) { refreshStarmapBg('funding'); refreshStarmapBg('active'); fetchLicensesLive().catch(e => console.warn('licenses warm', e.message)); }
  if (dockReg && (!OFFLINE || process.env.DOCK_POLL_MS)) dockReg.start(OFFLINE ? 50 : 15000);   // t1233u: bounded background discovery of hidden templates (never touches docks)
});
process.on('exit', () => { try { leadersRaw.flush(); } catch {} try { shipMintSupply.stop(); } catch {} try { maintenance.stop(); } catch {} });   // t842u+t1118u
// t1298u: new SignIn / «Завершить сессию» (sid ended-…) → this wallet's chat sockets on other sids are closed
xamanAuth.onNewSession((a, sid) => { try { const n = comms.revoke(a, sid); if (n) console.log(`[comms] ${a.slice(0, 6)}… сессия сменилась — окон чата закрыто: ${n}`); } catch (e) { console.warn('[comms] revoke', e.message); } });
// t1019u+t1022u: новый SignIn → все прочие окна этого кошелька (SSE-канал + WS охоты) на экран входа; новое устройство (тот же sid) не трогаем
if (process.env.SINGLE_SESSION !== '0') xamanAuth.onNewSession((a, sid) => {
  let n = 0;
  for (const w of [...authWatchers]) if (w.a === a && w.sid !== sid) { try { w.res.write('event: revoked\ndata: {}\n\n'); w.res.end(); } catch (_) {} authWatchers.delete(w); n++; }
  let m = 0; try { m = hunt && hunt.authRevoked ? hunt.authRevoked(a, sid) : 0; } catch (_) {}
  authAudit('revoke', { address: a, sid, sse: n, ws: m || 0 });
  console.log(`[auth] ${a.slice(0, 6)}… новый вход — прочих окон выбито: SSE ${n}, WS ${m || 0}; на связи осталось ${[...authWatchers].filter(w => w.a === a).length}`);
});

for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{const fallback=setTimeout(()=>process.exit(0),2000);fallback.unref();try{await analytics.stop();}finally{process.exit(0);}});
