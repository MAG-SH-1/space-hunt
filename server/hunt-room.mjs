// Онлайн-охота воронов: WebSocket-комната /ws/hunt поверх HTTP-сервера serve.mjs.
// Войти могут только аккаунты-вороны (type === 'raven' на текущей карте Odin). Один общий сектор:
// клады комнаты — от книги первого вошедшего; сервер авторитетен по кладам (кто забрал), охране (только убывает) и PvP-урону.
import { monoNow, newAuthority, protocol, movement, noteRisk, spawnPosition, budget, resetVelocity } from './hunt-authority.mjs';
import { createCombat, weaponStats } from './hunt-combat.mjs';
import { firePlatFromDevice } from './3d/aim-assist.mjs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { refundDecision, NOT_RAVEN_RU } from './xahau/policy.mjs';
import { ticketConfig, publicTicketInfo } from './xahau/config.mjs';
import { createLiveDesk } from './xahau/desk.mjs';
import { createShevrDesk, shevrConfig, maybePreOpenHuntSession, salesPaused } from './xahau/shevr-desk.mjs';   // SH+Evr: hook-controlled bank
import { feeReserveXah, accountReserveXah, spendableBankXah } from './xahau/shevr-reserve.mjs';   // t1803: 1000 XAH tech fee reserve + account reserve never go into treasures/payouts
import { fetchAccountBalance } from './xahau/history.mjs';
import { createShipNfts } from './xahau/ship-nfts.mjs';   // владение NFT-корпусом — проверка по леджеру (как ворон)
const require = createRequire(import.meta.url);
const C = require('./3d/cosmos.js');
const RM = require('./3d/roamers.js');   // бродячие Wardspike: сервер авторитетен (капитан t659u)
export const ROAM_TICK_MS = 250;            // шаг симуляции и рассылки бродячих (4 Гц)

export const PVP_DMG = C.PVP_DMG;            // 10 — сервер режет урон заряда до этого
export const R_HIT = C.R_HIT;                // дальность PvP = исчезновение плазмы (t1381u: 1200)
// t1800: keep the published world for a paid lobby/verify even when the old ticket-seats journal is unused
// (SHEVR mainnet: tickets.seats is null, so `seats&&room.paid.size` was always false).
export function shouldKeepPublishedWorld({ hasWorld, peerCount = 0, phase = null, paidCount = 0, holdingEmpty = false } = {}) {
  // t1875: an empty phase (null/'') is the inter-session state, same as idle — keep the world for lobby boot.
  const idlePhase = !phase || phase === 'idle';
  return !!(hasWorld && (peerCount || holdingEmpty || idlePhase || phase === 'lobby' || phase === 'verify' || paidCount));
}
// t1837: swap a boot fixture for a live starmap only while the room is truly idle.
// Spectators are treated as not-idle so a mid-watch pin change cannot cause world-mismatch.
export function liveWorldAdoptOk({ source = null, phase = null, peerCount = 0, paidCount = 0, nextPaidCount = 0, hunterCount = 0, lockedXah = 0 } = {}) {
  if (source && source !== 'fixture') return { ok: false, reason: 'already-live' };
  const idlePhase = !phase || phase === 'idle';
  if (!idlePhase) return { ok: false, reason: 'not-idle' };
  if ((Number(peerCount) || 0) > 0) return { ok: false, reason: 'not-idle' };
  if ((Number(paidCount) || 0) > 0 || (Number(nextPaidCount) || 0) > 0 || (Number(hunterCount) || 0) > 0) return { ok: false, reason: 'not-idle' };
  if ((Number(lockedXah) || 0) > 0) return { ok: false, reason: 'not-idle' };
  return { ok: true };
}
const CAPTAIN_ADDR = process.env.CAPTAIN_SHIP || C.CAPTAIN_SHIP_ADDR;   // био-корабль капитана: визуал ×C.CAPTAIN_SIZE; HP как у всех на этом корпусе (t1360u)
// NFT-корпус: HP корпуса = «Броня» карточки NFT (nft-ships/catalog.json), как на витрине (капитан, 2026-10-30)
const SHIP_CATALOG = (() => { try { return require('./nft-ships/catalog.json').ships || []; } catch { return []; } })();
export function nftShipHp(id) { id = Math.floor(+id || 0); const s = id > 0 && SHIP_CATALOG.find(x => x.id === id); return s ? Math.max(1, Math.round(+s.armor || 0)) : 0; }
// Владение NFT-корпусом проверяет СЕРВЕР по леджеру (капитан, 2026-10-30): клиент присылает только желаемый id,
// сервер сверяет его со списком URIToken кошелька (xahau/ship-nfts.mjs, Issuer = хук минта SHIP_ISSUER).
// Нет NFT / ошибка леджера / гость → корпус 0 (обычный / био), HP и броня — с серверной карточки.
// Dev/e2e: SHIP_OWN_STUB=all | 1,4,12 — сервер считает эти корпуса своими у любого ворона (клиентские ?ownShips / ?nftStub
// на сервер НЕ действуют — без SHIP_OWN_STUB сервер их отклонит и клиент вернётся на обычный корабль).
export function shipOwnStub(env = process.env) {
  const v = String(env.SHIP_OWN_STUB || '').trim();
  if (!v) return null;
  if (v === 'all' || v === '*') return SHIP_CATALOG.map(s => s.id);
  return v.split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
}
const isClassic = a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(String(a || ''));
// Без NFT — базовый корабль Needlefly (catalog.base, капитан 2026-10-31): HP = его броня 86 у всех, включая капитана.
// BASE_SHIP_HP=legacy — прежний корпус (150 у всех; t1360u: CAPTAIN_HP_MULT больше не увеличивает HP капитана) для старых тестов/отката.
const BASE_HP = (() => { try { return Math.max(1, Math.round(+require('./nft-ships/catalog.json').base.armor)) || 0; } catch { return 0; } })();
export function baseShipHp(env = process.env) { return String(env.BASE_SHIP_HP || '').trim() === 'legacy' ? 0 : BASE_HP; }
export function hullMaxFor(address, nft) { return nftShipHp(nft) || baseShipHp() || C.shipMaxHp(C.PLAYER_MAX_HP, address, CAPTAIN_ADDR); }
const HIT_SLACK = 80;                         // запас на задержку сети при проверке дальности
const LOOT_SLACK = 80;                        // запас к SHOP_RADIUS (уже 280) при проверке «у звезды»
const HITS_PER_SEC = 8, FIRES_PER_SEC = 10;   // антиспам
const GUARD_FIRES_PER_SEC = 40;              // ретрансляция выстрелов стражей клада (до ~18 стражей × 1/0.45 с)
const GUARD_MAX_HIT = C.DMG_PLAYER * 2;      // урон одного заряда по стражу клада (как по бродячему)
const GUARD_HIT_RANGE = 6000;                // ворон дальше от звезды клада — его попадания/заряды стражей не принимаем
// t833u: возврат после обрыва
const envMs = (k, d) => { const v = Number(process.env[k]); return Number.isFinite(v) && v >= 0 ? v : d; };
export const RESUME_GRACE_MS = envMs('RESUME_GRACE_MS', 60000);   // сколько сектор ждёт оборвавшегося охотника (wipe / пустой сектор)
export const STALE_MS = envMs('STALE_MS', 5000);                  // старое соединение молчит дольше — считаем обрывом
// t1328u: оплативший ушёл в Xaman (вкладка в фоне, WS оборван) — лобби/проверка ждут его возвращения в браузер до
// PAYER_RETURN_MS от принятия билета (не дольше PAYER_RETURN_MS сверх обычного лобби); вернулся — лобби ещё PAYER_BACK_LOBBY_MS, затем проверка.
export const PAYER_RETURN_MS = envMs('PAYER_RETURN_MS', 180000);
export const PAYER_BACK_LOBBY_MS = envMs('PAYER_BACK_LOBBY_MS', 10000);
// t1331u H6: короткий обрыв живого охотника посреди охоты (звонок, переход в Xaman, смена Wi-Fi/LTE) — корабль, трюм, позиция и HP
// держим RECONNECT_GRACE_MS; вернулся с тем же resumeKey (или новым sid этого кошелька) — тот же охотник. Истекло — правило t833u (трюм → банк, парковка).
export const RECONNECT_GRACE_MS = envMs('RECONNECT_GRACE_MS', 20000);

const short = a => C.short(a);
function num(v) { v = +v; return Number.isFinite(v) ? v : null; }
function bucket(rate, now=monoNow()) { return { rate, tokens: rate, at: now }; }
function takeToken(b, now=monoNow()) { b.tokens = Math.min(b.rate, b.tokens + (now - b.at) / 1000 * b.rate); b.at = now; if (b.tokens < 1) return false; b.tokens--; return true; }

// Комната — чистая логика (без сокетов), чтобы гонять тестами. send(peer, msg) доставляет сообщение.
// Правила сессии (капитан MAG, 2026-10-27):
//  • Фазы: idle (зрители, без таймера) → lobby (30 с оплата, с 1-го билета) → verify → hunt → extract → end.
//  • t1079u: зрители одни НЕ стартуют сессию/таймер и НЕ крутят recycle. Сессия/лобби вооружается с покупки
//    первого билета; nopaid при зрителях → idle (сектор жив, без нового отсчёта). nextPaid по-прежнему открывает лобби.
//  • SKIP_LOBBY=1 или createRoom({ skipLobby:true }) или join.skipLobby (если TICKET_REQUIRED≠1 и SKIP_LOBBY≠0)
//    сразу открывает охоту и пускает опоздавших охотниками — для MVP и тестов. ?skipLobby=1 на клиенте шлёт skipLobby.
//  • Гибель = выбыл до конца сессии (room.dead). Повторный вход тем же вороном в ЭТУ охоту — отказ session-dead.
//    Пока сокет жив, выбывший остаётся зрителем (роль spectator, скорость ×3 на клиенте).
//  • Вход в уже идущую охоту (и неоплата к старту) — зритель: нет корабля, нельзя стрелять / лутать / PvP.
//    Билет на СЛЕДУЮЩУЮ сессию: {t:'pay-next'}. В режиме skipLobby вход с билетом-заглушкой всё ещё охотник.
//  • Все живые охотники погибли — endSession('wipe'): клады карты → банк. Последний вышел и сектор пуст (охота/экстракт) —
//    t831u: остаток кладов → банк (те же правила, что wipe/timeout), owed выплачивается, комната сбрасывается.
//  • Ноль охоты — extract, затем endSession('timeout'): остаток кладов → банк, трюм в руках → банк,
//    выгруженный баланс → payouts. При LIVE_TICKETS=1 это Payment test XAH с пула (иначе заглушка).
//  • Ранний уход (закрыл вкладку, leave, кик дубля с выплатой, любая причина до конца сессии):
//    уже выгруженный игровой баланс (p.balance) сохраняется в room.owed и в конце сессии хуком/Payment
//    уходит на кошелёк ворона. Билет mid-hunt не возвращается.
//  • t833u (дыры 1/3/4): уход живого оплаченного охотника в охоте/экстракте (обрыв, закрыл вкладку, меню, выход в доке):
//    трюм → банк (как при гибели), баланс → owed, охотник «паркуется» (room.parked: hp, ремонт, собрано, ключ resumeKey).
//    Повторный вход с тем же resumeKey (клиент хранит в localStorage) до конца сессии — снова ОХОТНИК: баланс из owed
//    возвращается в p.balance, HP/ремонт как были, трюм 0 (он уже в банке). Без ключа — как раньше (зритель).
//    Обрыв (не final) держит сектор RESUME_GRACE_MS (60 с): wipe и «сектор пуст» ждут возврата. Выход в доке (leave final) — без ожидания.
//    Старое соединение молчит ≥ STALE_MS (5 с) при новом входе того же ворона — это обрыв, а не «второе окно». Живое второе окно — t834u: перехват (takeOver), см. join.
// ticketGate({ address, ticket, session }) → true | строка-причина отказа. По умолчанию заглушка.
// С кассой xahau/desk.mjs билет — SignRequest Xaman и проверка tx на testnet.
export const stubTicketGate = ({ ticket }) => (process.env.TICKET_REQUIRED === '1' && !(ticket && ticket.tx)) ? 'Нужен билет на сессию (оплата XAH — TODO)' : true;
// Токеномика (капитан, 2026-10-27): весь пул билетов на карту, резерва нет. 80% — много мелких кладов, 20% — один джекпот с охраной ×10 HP.
// t916u (рычаг 2): пул < JACKPOT_MIN_POOL (100◉) — джекпота нет, всё в мелкие; выше — корпус стража джекпота ×clamp(2..10, ◉/10).
export const JACKPOT_SHARE = 0.2, JACKPOT_GUARD_HP_X = C.JACKPOT_GUARD_HP_X || 10, JACKPOT_MIN_POOL = C.JACKPOT_MIN_POOL || 100;
export function ticketPrice() {
  const n = Number(process.env.TICKET_PRICE);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : C.TICKET_PRICE;
}
export function repairPrice() { return C.sessionRepairCost(ticketPrice()); }
export function ticketPoolSplit(pool) { pool = Math.max(0, +pool || 0); const jackpot = pool >= JACKPOT_MIN_POOL ? Math.floor(pool * JACKPOT_SHARE) : 0; return { small: pool - jackpot, jackpot, reserve: 0 }; }

function timingsOf(opts) {
  const envN = (k, d) => { const v = Number(process.env[k]); return Number.isFinite(v) && v >= 0 ? v : d; };
  const d = {
    lobbyMs: envN('LOBBY_MS', C.LOBBY_MS),
    verifyMs: envN('VERIFY_MS', C.VERIFY_MS),
    huntMs: envN('HUNT_MS', C.HUNT_MS),
    extractMs: envN('EXTRACT_MS', C.EXTRACT_MS),
  };
  if (opts && opts.timings) Object.assign(d, opts.timings);
  return d;
}

// t1227u: authoritative room map. The exact starmap JSON the room world was built from is pinned on the world
// (non-enumerable, frozen string) together with mapId = sha256(json)[0..32) and worldSig = C.worldSig(world).
// Browsers fetch the SAME bytes from /api/hunt-map and must present {mapId, worldSig} at join; mismatch → reject
// 'world-mismatch' before any registration (no seat/ticket/combat state touched).
export const ROOM_MAP_ID_RE = /^[0-9a-f]{32}$/;
export const WORLD_SIG_RE = /^[0-9a-f]{16}$/;
export function roomMapId(json) { return createHash('sha256').update(String(json)).digest('hex').slice(0, 32); }
export function pinRoomMap(w, json) {
  if (!w || typeof json !== 'string') return w;
  const mapId = roomMapId(json), worldSig = C.worldSig(w);
  const body = '{"ok":true,"v":1,"mapId":' + JSON.stringify(mapId) + ',"worldSig":' + JSON.stringify(worldSig) + ',"seed":' + JSON.stringify(String(w.seed)) + ',"mode":' + JSON.stringify(w.mode || null) + ',"map":' + json + '}';
  Object.defineProperty(w, 'roomMap', { value: Object.freeze({ mapId, worldSig, seed: String(w.seed), mode: w.mode || null, json, body }), enumerable: false, writable: false, configurable: false });
  return w;
}
// Build a world from a starmap object through a JSON round-trip: the server world is then exactly what a browser builds from the served bytes.
export function buildPinnedWorld(sm, seed) {
  const json = JSON.stringify(sm);
  const w = C.buildWorld(JSON.parse(json), seed ? { seed: String(seed) } : {});
  return pinRoomMap(w, json);
}
// Untrusted client identity: exact shape/size only; compared by equality with the server's own values.
export function worldIdentityOk(pin, cw) {
  if (!pin) return true;   // world without a pin (tests / legacy loadWorld) — no identity contract
  return !!(cw && typeof cw === 'object' && typeof cw.mapId === 'string' && typeof cw.worldSig === 'string' && ROOM_MAP_ID_RE.test(cw.mapId) && WORLD_SIG_RE.test(cw.worldSig)
    && cw.mapId === pin.mapId && cw.worldSig === pin.worldSig);
}

const odinTypes = new Map();
const payoutClients = new Map();
function rememberOdinTypes(world) {
  if (!world || !world.byAddr) return;
  for (const [addr, n] of Object.entries(world.byAddr)) {
    if (n && n.type) odinTypes.set(addr, String(n.type).toLowerCase());
  }
}

export function createRoom({ loadWorld, send, log = console.log, bank = null, ticketGate = stubTicketGate, skipLobby = null, timings: timingOpts = null, tickets = null, userTokenOf = null, rememberUserToken = null, instructionLanguageOf = () => 'en', shipOwnership = null, leaders = null, takeOverOk = null, authOk = null, authLive = null, profileNameOf = null, audit = () => {}, ops = () => {}, notify = null, monotonic = monoNow, random = Math.random, integrity = () => {}, analytics = null, maintenance = null, reconnectGraceMs = RECONNECT_GRACE_MS, sessionPlat = null, sessionMaps = null } = {}) {   // t1626u

  // t1301u H1: with authLive (production), a wallet identity on this socket = the address of its LIVE Xaman session (conn._verAddr,
  // set by attachHunt from authAddress+sid at join). A claimed address, a public tx hash or a client push token proves nothing.
  // Without authLive (unit tests / no Xaman) the previous behaviour is kept.
  const idOk = (c, a) => !authLive || (!!a && !!c && c._verAddr === a);
  const verOf = c => authLive ? ((c && c._verAddr) || null) : null;
  const profNick = a => (profileNameOf && a) ? cleanNick(profileNameOf(a)) : null;
  if (typeof odinNft === 'function') odinHolder = odinNft;
  // t842u: таблица лидеров (leaders.mjs) — Собрано / Выгружено / Потеряно / Сессий
  const LB_BOOT = Date.now().toString(36);
  const lbName = p => (p && (p.nick || p.name)) || null;
  const touchHunter = p => {   // t1626u
    if (!p || !p.address) return;
    const st = room.hunterStats.get(p.address) || { a: p.address, n: '', dock: p.address, collected: 0, unloaded: 0, lost: 0 };
    const nm = lbName(p); if (nm) st.n = nm;
    room.hunterStats.set(p.address, st);
    return st;
  };
  const holdLoot = (p, addr) => { if (!p || !addr) return; if (!Array.isArray(p.heldLoot)) p.heldLoot = []; p.heldLoot.push(addr); };
  const markHeld = (p, lost) => {
    const list = (p && p.heldLoot) || [];
    if (p) p.heldLoot = [];
    for (const a of list) { const t = room.treasures.get(a); if (t) t.lost = !!lost; }
  };
  const lbAdd = (p, field, c) => { try { if (c) ops('loot', { kind: field, address: p && p.address, coins: c, session: room.session, role: p && p.role }); } catch (_) {}   // t1037u: collected/unloaded/lost
    if (leaders && p && p.address) try { leaders.add(p.address, field, c, lbName(p)); leaders.session(p.address, LB_BOOT + ':' + room.session, lbName(p)); } catch {}
    if (p && p.address && c) { const st = touchHunter(p); if (field === 'collected') st.collected += c; if (field === 'unloaded') { st.unloaded += c; p.unloaded = (p.unloaded || 0) + c; } if (field === 'lost') { st.lost += c; p.lost = (p.lost || 0) + c; } }   // t1626u
  };
  const lbSession = p => { if (leaders && p && p.address && room.session) try { leaders.session(p.address, LB_BOOT + ':' + room.session, lbName(p)); } catch {} };

  const seats=tickets?.seats||null;
  // t1193u: maintenance (draining/maintenance). null → previous behaviour. Decisions read the mode synchronously at the
  // single place where a new hunt/ticket would be created, so a mode flip and a new-hunt start can never interleave.
  const MAINT_RU = 'Готовится обновление. Новые охоты временно не запускаются', MAINT_CLOSED_RU = 'Обновляем игру. Вход временно закрыт. Попробуйте позже.';
  const newHuntsOpen = () => !maintenance || maintenance.allowsNewHunt();
  const maintClosed = () => !!maintenance && maintenance.closed();
  const maintView = () => maintenance ? { mode: maintenance.mode, newHunts: newHuntsOpen() } : { mode: 'off', newHunts: true };
  // t1193 review: joins/world loads between their awaits. The maintenance probe is never safe while any is in flight, and every
  // await in join() is followed by a closed-recheck before any registration/world mutation (second guard).
  const inflight = { joins: 0, worlds: 0 };
  const maintErr = () => { const e = Error('maintenance'); e.code = 'maintenance'; return e; };
  const rejectMaint = conn => { send(conn, { t: 'reject', code: 'maintenance', maintenance: maintView(), reason: MAINT_CLOSED_RU }); return null; };
  const timings = timingsOf({ timings: timingOpts });
  const take = b => takeToken(b, monotonic());
  const room = {
    seatLimit:16,world: null, seed: null, ledger: null, mode: null, treasures: new Map(), peers: new Map(),
    session: null, sessionN: 0, dead: new Set(), tickets: new Map(), paid: new Map(), nextPaid: new Map(),
    phase: null, phaseUntil: 0, huntStartedAt: 0, warned5: false, lastClock: 0,
    pool: null, poolPlaced: false,
    owed: new Map(), hunterStats: new Map(),   // t1626u

    parked: new Map(),   // t833u: address → { key, hp, max, repairUsed, looted, cargoBanked, at, until } — ушёл посреди охоты, может вернуться
    roamers: null, roamAt: 0,   // 16 бродячих Wardspike (3d/roamers.js) — общие для всех в комнате
    skipLobby: skipLobby != null ? !!skipLobby : process.env.SKIP_LOBBY === '1',
  };
  // билеты, оплаченные зрителями на следующую сессию — переживают resetRoom
  let carriedPaid = new Map();
  const wlog = (action, data = {}) => { try { wallet(action, data); } catch (_) {} };
  const addrOk = a => typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
  function resetCombat(p) {
    if (!p) return;
    p.shotsFired = 0; p.dmgDealt = 0; p.dmgTaken = 0; p.hitsLanded = 0; p.pvpKills = 0; p.guardKills = 0; p.roamKills = 0;
    p.shotsTouch = 0; p.hitsTouch = 0; p.shotsMouse = 0; p.hitsMouse = 0; p._combatFlushed = false; p._inDock = false;
  }
  function noteHit(p, dmg) {
    if (!p || !addrOk(p.address) || p.guest) return;
    p.hitsLanded = (p.hitsLanded || 0) + 1;
    if (dmg) p.dmgDealt = (p.dmgDealt || 0) + dmg;
    if (p.firePlat === 'touch') p.hitsTouch = (p.hitsTouch || 0) + 1;
    else p.hitsMouse = (p.hitsMouse || 0) + 1;
  }
  function noteShot(p) {
    if (!p || !addrOk(p.address) || p.guest) return;
    p.shotsFired = (p.shotsFired || 0) + 1;
    if (p.firePlat === 'touch') p.shotsTouch = (p.shotsTouch || 0) + 1;
    else p.shotsMouse = (p.shotsMouse || 0) + 1;
  }
  function flushCombat(p, why) {
    if (!p || p._combatFlushed || !addrOk(p.address) || p.guest) return;
    const shots = p.shotsFired || 0, dmgDealt = p.dmgDealt || 0, dmgTaken = p.dmgTaken || 0, hits = p.hitsLanded || 0;
    const gk = p.guardKills || 0, rk = p.roamKills || 0, pk = p.pvpKills || 0;
    if (!(shots || dmgDealt || dmgTaken || hits || gk || rk || pk)) return;
    p._combatFlushed = true;
    wlog('session-combat', { address: p.address, session: room.session, why, shots, dmgDealt, dmgTaken, hits, guardKills: gk, roamKills: rk, pvpKills: pk, nft: p.nft || 0, shotsTouch: p.shotsTouch || 0, hitsTouch: p.hitsTouch || 0, shotsMouse: p.shotsMouse || 0, hitsMouse: p.hitsMouse || 0, firePlat: p.firePlat || 'mouse' });
  }
  function noteDock(p) {
    if (!p || !addrOk(p.address) || p.guest || !room.world || !livePeer(p)) return;
    const home = room.world.byAddr[p.address];
    const inDock = !!(home && C.unloadDock(room.world, p, home, C.SHOP_RADIUS));
    if (inDock && !p._inDock) { p._inDock = true; wlog('dock', { address: p.address, session: room.session, kind: 'enter', nft: p.nft || 0 }); }
    else if (!inDock && p._inDock) { p._inDock = false; wlog('dock', { address: p.address, session: room.session, kind: 'leave', nft: p.nft || 0 }); }
  }

  // t1328u: payerWait address → { tx, until } (ждать вернувшегося из Xaman до старта); payerHold { session, from, logged } — лобби продлено;
  // latePaid address → { session, until } — оплативший, которого не было на старте охоты: пустой сектор/wipe ждут его RESUME_GRACE_MS.
  const payerWait = new Map(), latePaid = new Map(); let payerHold = null;
  const liveSeat = t => !!(t && t.tx && !t.stub && tickets && tickets.live);
  let guestN = 0, cidN = 0;
  const byCid = cid => { if (cid == null) return null; for (const p of room.peers.values()) if (p.cid === cid) return p; return null; };
  // ids корпусов кошелька по леджеру (или SHIP_OWN_STUB). null — проверить не удалось (тогда корпус не даём).
  // t1889/t1891: no owner override — every wallet, including the captain, gets only Starter plus minted hulls.
  const hullReads=new Map(); // one in-flight ownership read per wallet; no new TTL or ownership bypass
  async function ownedHullIds(address) {
    const stub = shipOwnStub();
    if (stub) return { ids: stub, source: 'stub:SHIP_OWN_STUB' };
    if (!isClassic(address)) return { ids: [], source: 'no-address' };
    if (typeof shipOwnership !== 'function') return { ids: null, source: 'no-verifier', error: 'проверка NFT не подключена' };
    try {
      let pending=hullReads.get(address);
      if(!pending){pending=Promise.resolve().then(()=>shipOwnership(address));hullReads.set(address,pending);pending.finally(()=>{if(hullReads.get(address)===pending)hullReads.delete(address);}).catch(()=>{});}
      const r = await pending;
      if (r && r.ok) return { ids: (r.ids || []).map(Number).filter(n => n > 0), source: r.source || 'chain' };
      return { ids: null, source: (r && r.source) || 'chain', error: (r && r.error) || 'ошибка леджера' };
    } catch (e) { return { ids: null, source: 'chain', error: String(e && e.message || e) }; }
  }
  // want — корпус, который просит клиент. → { nft (проверенный, 0 = обычный), owned, denied, why }
  async function verifyHull(address, want) {
    want = Math.max(0, Math.min(20, Math.floor(num(want) || 0)));
    if (!want) return { nft: 0, owned: null, denied: 0, why: null };
    if (!nftShipHp(want)) return { nft: 0, owned: null, denied: want, why: 'unknown-hull' };
    const o = await ownedHullIds(address);
    if (o.ids && o.ids.includes(want)) return { nft: want, owned: o.ids, denied: 0, why: null, source: o.source };
    return { nft: 0, owned: o.ids, denied: want, why: o.ids ? 'not-owned' : 'ledger-error', error: o.error || null, source: o.source };
  }
  const hullDeniedRu = v => v.why === 'not-owned' ? `NFT корпуса #${v.denied} нет в кошельке (Issuer хука минта) — обычный корабль`
    : v.why === 'ledger-error' ? `Не удалось проверить NFT корпуса #${v.denied} в леджере — обычный корабль`
    : `Корпус #${v.denied} неизвестен — обычный корабль`;
  // Применить корпус к игроку после проверки владения. В охоте корпус не лечит: hp ≤ новый max.
  async function applyHull(p, want, why = 'state') {
    p.nftWant = Math.max(0, Math.min(20, Math.floor(num(want) || 0)));
    const seq = (p.hullSeq = (p.hullSeq || 0) + 1), addr = p.address;
    const v = (p.guest || !p.nftWant) ? { nft: 0, owned: null, denied: p.guest ? p.nftWant : 0, why: p.guest && p.nftWant ? 'guest' : null } : await verifyHull(addr, p.nftWant);
    if (p.hullSeq !== seq || !p.joined || p.address !== addr) return null;
    if (v.denied && v.why !== 'guest') log(`[hunt] HULL-DENY ${short(addr)} корпус #${v.denied}: ${v.why}${v.error ? ' (' + v.error + ')' : ''} → обычный`);
    else if (v.nft && v.nft !== p.nft) log(`[hunt] HULL ${short(addr)} → NFT #${v.nft} (${v.source || 'chain'}, ${why})`);
    const changed = v.nft !== (p.nft || 0);
    p.nft = v.nft;
    const max = hullMaxFor(p.address, p.nft);
    const combat = p.alive && (room.phase === 'hunt' || room.phase === 'extract');
    p.hp = combat ? Math.min(p.hp, max) : max; p.max = max;
    if (v.denied && v.why !== 'guest') send(p, { t: 'hull', nft: p.nft, max: p.max, hp: p.hp, denied: v.denied, why: v.why, reason: hullDeniedRu(v), owned: v.owned });
    else if (changed) send(p, { t: 'hull', nft: p.nft, max: p.max, hp: p.hp, denied: 0, owned: v.owned });
    if (changed) all({ t: 'peer', ...pub(p) }, p);
    if (changed && addrOk(p.address) && !p.guest) wlog('hull', { address: p.address, session: room.session, nft: p.nft || 0, why });
    return v;
  }
  const capacity=(kind='ticket',address=null)=>seats?seats.view(kind,address):{seatLimit:16,paidSeats:(kind==='next'?room.nextPaid:room.paid).size,available:Math.max(0,16-(kind==='next'?room.nextPaid:room.paid).size),full:(kind==='next'?room.nextPaid:room.paid).size>=16,kind};
  const capacityUpdate=()=>{for(const p of room.peers.values())send(p,{t:'seat-capacity',current:capacity('ticket',p.address),next:capacity('next',p.address)});};
  function refundReceipt(rec,why,who=null){let state={refundStatus:'queued'};if(tickets?.queueRefund){state=tickets.queueRefund(rec,why);rebalancePrestartBacking();if(state.queued)void tickets.refundTicket(rec,why).catch(e=>log('[refund] '+e.message));}else if(tickets?.refundTicket)void Promise.resolve(tickets.refundTicket(rec,why)).catch(e=>log('[refund] '+e.message));if(who)send(who,{t:why==='sector-full'?'sector-full':'ticket-refund',why,txid:rec.tx,drops:rec.drops,kind:rec.kind,...capacity(rec.kind,rec.address),...state});capacityUpdate();return state;}
  if(tickets?.onRefund)tickets.onRefund(state=>{if(state.refundStatus==='validated'){ledgerPool.at=0;ledgerPool.generation++;const rec=tickets.lookup?.(state.originalTx);try{ops('ticket-refund',{address:state.payer,tx:state.originalTx,drops:state.drops,session:rec?.session||state.session,ok:true,refundTx:state.refundTx,why:state.reason});}catch{}}for(const p of room.peers.values()){const rec=tickets.lookup?.(state.originalTx),verified=authLive?p._verAddr===state.payer:(!!authOk&&p._authAddr===state.payer&&authOk(p._authAddr,p._authSid||'')),owned=rec&&p.cid===rec.owner&&p.address===rec.address;if(verified||owned)send(p,{t:'ticket-refund',kind:rec?.kind||'ticket',why:state.reason,...state});}capacityUpdate();});
  const all = (msg, except) => { for (const p of room.peers.values()) if (p !== except) send(p, msg); };
  const pub = p => ({ address: p.address, name: p.name, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, hp: p.hp, max: p.max, cargo: p.cargo, home: p.address, alive: p.alive, role: p.role || 'hunter', guest: !!p.guest, nft: p.nft || 0 , ...(p.eng !== undefined ? { eng: p.eng } : {}) });   // t1131u: eng — только визуал сопел (0/1/2), без влияния на движение/урон
  const self = p => ({ ...pub(p), balance: p.balance || 0, looted: p.looted || 0, repairUsed: !!p.repairUsed });
  // HP стражей клада у сервера (t661u): массив по слотам, общий для всех; длина = t.guards
  const ghpOf = t => { const hp0 = t.guardHp || C.GUARD_HP; if (!Array.isArray(t.ghp) || t.ghp.length !== t.guards) t.ghp = Array.from({ length: Math.max(0, t.guards | 0) }, () => hp0); return t.ghp; };
  const treasureList = () => [...room.treasures.values()].map(t => { if (t.coins > 0) ghpOf(t); return { ...t, ghp: Array.isArray(t.ghp) ? t.ghp.slice() : undefined }; });
  const bankStatus = () => bank ? bank.status() : null;
  const rules = () => ({
    seatLimit:16,authority: 2, plasmaRelease: 1, movementGraceMs: 4000,
    pvpDmg: PVP_DMG, hitRadius: R_HIT, safeRadius: C.SAFE_RADIUS, guardSync: 1,
    ticketPrice: ticketPrice(), repairCost: repairPrice(), spectatorSpeed: C.SPECTATOR_SPEED,
    lobbyMs: timings.lobbyMs, verifyMs: timings.verifyMs, huntMs: timings.huntMs, extractMs: timings.extractMs,
    warn5: C.CLOCK_WARN_5_MS, skipLobby: !!room.skipLobby,
    liveTickets: !!(tickets && tickets.live),
    ticketDrops: tickets && tickets.drops || null,
    pool: tickets && tickets.pool || null,
    network: tickets && tickets.network || null,
    settlement: tickets && tickets.mode || 'stub',
  });
  // Статистика сессии для HUD (слева сверху).
  //  • Банк сессии = нераспределённый баланс аккаунта-пула с леджера Xahau (после билетов и выплат).
  //  • Из билетов / космический банк / собрано — виртуальные ◉ на карте (как раньше).
  //  • Вороны / наблюдатели — как раньше.
  const ledgerPool = { xah: null, drops: null, at: 0, err: null, busy: false, generation:0 };
  async function refreshLedgerPool(force = false) {
    const pool = tickets && tickets.pool;
    const rpc = tickets && tickets.rpc;
    if (!(tickets && tickets.live) || !pool || !rpc) return null;
    const now = Date.now();
    if (!force && ledgerPool.busy) return ledgerPool;
    if (!force && ledgerPool.at && now - ledgerPool.at < 15000) return ledgerPool;   // t1839: stagger away from 3s ticket poll and raven-stats
    ledgerPool.busy = true;const generation=ledgerPool.generation;
    try {
      const known=tickets.ledgerBudget?await tickets.ledgerBudget():null;
      const bal=known?{xah:Number(known.drops)/1e6,drops:known.drops,ledger:known.ledger}:await fetchAccountBalance(rpc,pool);
      if(generation!==ledgerPool.generation)return ledgerPool;
      const floor=tickets.balanceLedgerFloor?.()||0;if(floor&&(!Number.isFinite(Number(bal.ledger))||Number(bal.ledger)<floor)){ledgerPool.at=0;return ledgerPool;}
      ledgerPool.xah = Math.round(bal.xah * 1e6) / 1e6;
      ledgerPool.drops = bal.drops;
      ledgerPool.err = null;
      ledgerPool.at = Date.now();
      if (force && tickets && typeof tickets.refreshBuckets === 'function') await tickets.refreshBuckets().catch(() => {});   // t1839: regular ticks leave buckets to their own 15s timer
      lastStats = '';
      pushStats();
    } catch (e) {
      if(generation!==ledgerPool.generation)return ledgerPool;
      ledgerPool.err = (e && e.message) || String(e);
      ledgerPool.at = Date.now();
      log('[xahau] баланс пула: ' + ledgerPool.err);
    } finally { ledgerPool.busy = false; }
    return ledgerPool;
  }
  // Пул ВСЕГДА с леджера (капитан MAG, 2026-10-30; t1803u): при LIVE_TICKETS на карту выходит не больше,
  // чем реально лежит на аккаунте пула − технический резерв (1000 XAH) − резерв аккаунта − долги очереди выплат.
  // null = леджер сейчас неизвестен (нет связи / устарел) → банк не выпускаем, на карте только билеты.
  // t1803: withhold both the technical fee reserve (SHEVR_FEE_RESERVE_DROPS, default 1000 XAH)
  // and the account reserve (POOL_RESERVE_XAH, default 10 XAH). Never count either into treasures, the pool badge or payouts.
  const POOL_RESERVE_XAH = accountReserveXah();
  const FEE_RESERVE_XAH = feeReserveXah();
  const TOTAL_RESERVE_XAH = FEE_RESERVE_XAH + POOL_RESERVE_XAH;
  // v0.5: treasure and the "next hunt pool" badge are G from hook state. v0.4 keeps the 1000+10 math.
  const hookIsV05 = () => !!(tickets && typeof tickets.hookV05 === 'function' && tickets.hookV05());
  const gamePoolFromHook = () => {
    if (!(tickets && typeof tickets.gamePoolXah === 'function')) return null;
    const n = Number(tickets.gamePoolXah());
    return Number.isFinite(n) ? Math.max(0, n) : null;
  };
  const LEDGER_FRESH_MS = 120000;
  function openOwedCoins() {
    const q = tickets && tickets.queue;
    if (!q || typeof q.open !== 'function') return 0;
    return (typeof q.all==='function'?q.all():q.open()).reduce((a,it)=>a+(it.kind==='refund'?(it.status==='done'||tickets.balanceObligationCovered?.('incoming:'+it.originalTx)?0:Math.ceil(Number(it.drops||0)/1e6)):(!tickets.balanceObligationCovered?.('payout:'+it.id)&&!['done','unfunded','failed','cancelled'].includes(it.status)?Math.max(0,Math.floor(Number(it.balance)||0)):0)),0);
  }
  function ledgerCapacity() {
    if (!(tickets && tickets.live)) return Infinity;
    // Unsigned/unknown invoices are not financial liabilities; only validated receipt accounting reserves funds.
    if (ledgerPool.xah == null || ledgerPool.err || !ledgerPool.at || Date.now() - ledgerPool.at > LEDGER_FRESH_MS) return null;
    if (hookIsV05()) {
      const g = gamePoolFromHook();
      return g == null ? null : Math.max(0, Math.floor(g));
    }
    return spendableBankXah({ ledgerXah: ledgerPool.xah, owed: openOwedCoins(), lockedXah: hookLockedXah() });
  }
  // t1813: XAH locked in unsettled hook sessions must not be placed as the next hunt's treasure.
  function hookLockedXah() {
    if (!(tickets && typeof tickets.lockedXah === 'function')) return 0;
    const n = Number(tickets.lockedXah());
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  // обеспеченные ◉ на карте сейчас (билеты + банк, ещё не собранные) — чтобы не выпустить сверх пула
  function fundedOnMap() {
    let s = 0;
    for (const t of room.treasures.values()) if (!t.local && (t.fromTickets || t.fromBank || t.fromLedger)) s += Math.max(0, t.coins || 0);
    return s;
  }
  // уже выдано в этой сессии (трюмы held + выгруженные балансы + ушедшие с балансом) — это тоже обязательства пула
  function committedCoins() {
    let s = 0;
    for (const p of room.peers.values()) s += Math.max(0, Math.floor(+p.held || 0)) + Math.max(0, Math.floor(+p.balance || 0));
    if (room.owed) for (const v of room.owed.values()) s += Math.max(0, Math.floor(+v || 0));
    return s;
  }
  // Клад из пула леджера (капитан MAG, 2026-10-30, t627u): на карту выходит всё, что реально лежит на пуле
  // (баланс − технический резерв − резерв аккаунта − долги очереди выплат − уже на карте − уже выдано в сессии). Раскладка — по токеномике билетов:
  // 80% мелкие клады, 20% джекпот с охраной ×10. Оплаченный билет пополняет пул на леджере → доливаем клады в лобби/проверке.
  // Леджер неизвестен (нет связи) → ничего не выпускаем (лучше пусто, чем фантом).
  const LEDGER_TOPUP_MIN = 1;
  const fundingFrozen = () => room.phase === 'hunt' || room.phase === 'extract' || room.phase === 'end'; // t1153u: no new funded loot once the hunt started; pool income waits for the next lobby
  function sessionTicketCoins() { return Math.max(0, ((room.paid && room.paid.size) || 0) * ticketPrice()); }
  function placeLedgerLoot(why, quiet, minCoins = LEDGER_TOPUP_MIN) {
    // t1916: in lobby/verify, show this hunt's tickets + leftover G (final map is still set at B / tickets-only start)
    if (hookIsV05()) {
      if (!(tickets && tickets.live) || !room.world || fundingFrozen() || room.poolPlaced) return 0;
      const g = gamePoolFromHook();
      if (g == null) return 0;
      const need = Math.floor(Number(g) + sessionTicketCoins() - fundedOnMap() - committedCoins());
      if (need < Math.max(1, minCoins)) return 0;
      room.ledgerPlacements = (room.ledgerPlacements || 0) + 1;
      const split = ticketPoolSplit(need);
      const placed = C.placeTicketPool(room.world, split, room.seed + '|tickets+G|' + room.sessionN + '|' + room.ledgerPlacements, { guardHpX: JACKPOT_GUARD_HP_X });
      for (const n of placed.small) adopt(n, { fromTickets: true, fromBank: true, fromLedger: true });
      if (placed.jackpot) adopt(placed.jackpot, { fromTickets: true, fromBank: true, fromLedger: true, jackpot: true });
      const onMap = fundedOnMap();
      room.pool = { source: 'tickets+G', pool: onMap, treasure: onMap, hunters: room.paid.size, ticketPrice: ticketPrice(), unplaced: placed.unplaced, jackpotAt: placed.jackpot ? placed.jackpot.address : null, guardHpX: placed.guardHpX || 0 };
      log(`[hunt] клад в лобби (билеты + G, ${why}): +◉${placed.placed} → на карте ◉${onMap}`);
      if (!quiet && room.peers.size) { all({ t: 'clock', phase: room.phase, leftMs: leftMs(), session: room.session, treasures: treasureList(), pool: room.pool, bank: bankStatus() }); lastStats = ''; pushStats(); }
      return placed.placed;
    }
    if (!(tickets && tickets.live) || !room.world || fundingFrozen()) return 0;
    const cap = ledgerCapacity();
    if (cap == null || cap === Infinity) return 0;
    const need = Math.floor(cap - fundedOnMap() - committedCoins());
    if (need < Math.max(1, minCoins)) return 0;
    room.ledgerPlacements = (room.ledgerPlacements || 0) + 1;
    const split = ticketPoolSplit(need);
    const placed = C.placeTicketPool(room.world, split, room.seed + '|ledger|' + room.sessionN + '|' + room.ledgerPlacements, { guardHpX: JACKPOT_GUARD_HP_X });
    for (const n of placed.small) adopt(n, { fromTickets: true, fromLedger: true });
    if (placed.jackpot) adopt(placed.jackpot, { fromTickets: true, fromLedger: true, jackpot: true });
    const onMap = fundedOnMap(), prev = room.pool || {};
    room.pool = { ...prev, source: 'ledger', small: (prev.source === 'ledger' ? prev.small || 0 : 0) + split.small, jackpot: (prev.source === 'ledger' ? prev.jackpot || 0 : 0) + split.jackpot, reserve: TOTAL_RESERVE_XAH, feeReserve: FEE_RESERVE_XAH, accountReserve: POOL_RESERVE_XAH,
      pool: onMap, ledgerXah: ledgerPool.xah, ledgerAvail: cap, hunters: room.paid.size, ticketPrice: ticketPrice(), unplaced: placed.unplaced,
      jackpotAt: placed.jackpot ? placed.jackpot.address : prev.jackpotAt || null, guardHpX: placed.jackpot ? placed.guardHpX : prev.guardHpX || 0 };
    log(`[hunt] клад из пула леджера (${why}): +◉${placed.placed} → ${placed.small.length} мелк. + ${placed.jackpot ? 1 : 0} джекпот · на карте ◉${onMap} · пул ${ledgerPool.xah} XAH (резерв ${FEE_RESERVE_XAH}+${POOL_RESERVE_XAH}, долги ${openOwedCoins()})`);
    if (!quiet && room.peers.size) { all({ t: 'clock', phase: room.phase, leftMs: leftMs(), session: room.session, treasures: treasureList(), pool: room.pool, bank: bankStatus() }); lastStats = ''; pushStats(); }
    return placed.placed;
  }
  // старый клад сессии на узлах вселенной убрать (иначе узлы «заняты» и не берутся под новую раскладку)
  function clearFundedNodes(w) {
    if (!w) return;
    w.treasures = w.treasures.filter(n => { const t = n.treasure; if (t && (t.fromTickets || t.fromBank)) { n.treasure = null; return false; } return true; });
  }
  // LIVE, начало лобби: банк (обеспеченный, в пределах пула) + доливка из пула леджера
  function seedLiveLobby(why) {
    if (hookIsV05()) { if (tickets && tickets.live && !fundingFrozen()) placeLedgerLoot(why, true); return; }   // t1916: lobby shows tickets + G
    if (!(tickets && tickets.live) || fundingFrozen()) return;
    room.poolPlaced = false;
    const cap = ledgerCapacity();
    if (bank && cap != null) {
      const coins = bank.takeForSession();
      if (coins) {
        const give = Math.min(coins, Math.max(0, cap - fundedOnMap() - committedCoins()));
        if (coins > give && bank.drop) bank.drop(coins - give, `нет покрытия в пуле (◉${cap})`);
        if (give) { const out = applyRelease(room.world, give, 'session' + room.sessionN); log(`[bank] выпуск банка (обеспечен пулом): ◉${out.reduce((a, e) => a + e.coins, 0)} → ${out.length} клад(ов)`); }
      }
    }
    placeLedgerLoot(why, true);
  }
  // Before play starts, cancelled reservations must not leave unbacked spendable loot behind.
  // Never remove/reseed objects during hunt/extract; late-full receipts were quarantined before funding.
  function rebalancePrestartBacking(){
    if(!seats||!tickets?.live||!room.world||!['idle','lobby','verify'].includes(room.phase))return;
    const cap=ledgerCapacity(),budget=cap==null?seats.view().paidSeats*ticketPrice():cap;
    if(fundedOnMap()<=budget)return;
    for(const [a,t]of room.treasures)if(!t.local&&(t.fromTickets||t.fromBank||t.fromLedger))room.treasures.delete(a);
    clearFundedNodes(room.world);room.pool=null;room.poolPlaced=false;room.huntBank=null;
    if(cap!=null)placeLedgerLoot('возврат до старта',true);
    all({t:'clock',phase:room.phase,leftMs:leftMs(),session:room.session,treasures:treasureList(),pool:room.pool,bank:bankStatus()});lastStats='';
  }
  function fundedTreasureCount() {
    let n = 0;
    if (room.treasures) for (const tr of room.treasures.values()) if (!tr.local && (tr.fromTickets || tr.fromBank || tr.fromLedger)) n++;
    return n;
  }
  // t1414u: same formula as placeLedgerLoot `need`, clamped >= 0.
  // ledgerCapacity already subtracts the technical fee reserve (default 1000 XAH), the account reserve (default 10 XAH) and the owed payout queue, so neither appears here.
  // In hunt/extract (funding frozen) this is live ledger capacity minus this hunt's funding not yet committed
  // (still on the map or in holds/balances) — mid-hunt donations therefore appear in nextHunt, not in placed.
  function nextHuntCoins() {
    if (hookIsV05()) {
      const g = gamePoolFromHook();
      return g == null ? null : Math.max(0, Math.floor(g));   // lobby badge = next hunt pool = G
    }
    const cap = ledgerCapacity();
    if (cap == null || cap === Infinity) return null;
    return Math.max(0, Math.floor(cap - fundedOnMap() - committedCoins()));
  }
  function sessionStats() {
    const ps = [...room.peers.values()];
    const live = room.phase === 'hunt' || room.phase === 'extract';
    let mapBank = 0, collected = 0, ticketsSum = 0, released = 0;
    if (room.poolPlaced) {
      for (const tr of room.treasures.values()) {
        if (tr.local || !(tr.fromTickets || tr.fromBank)) continue;
        const c0 = Math.max(0, tr.coins0 || 0);
        mapBank += c0; collected += Math.max(0, c0 - Math.max(0, tr.coins || 0));
        if (tr.fromTickets) ticketsSum += c0; else released += c0;
      }
    } else mapBank = ticketsSum = room.paid.size * ticketPrice();
    const hasLedger = ledgerPool.xah != null && !!(tickets && tickets.live);
    // t1152u: during hunt/extract the bank shows only the treasure actually placed at hunt start (server snapshot, bound to session);
    // later pool income/ledger refreshes do not inflate it — they stay on the pool for future rounds under existing rules.
    const unitNow = tickets && tickets.live ? 'xah' : 'coins';
    const hbRaw = live ? room.huntBank : null;
    const hb = hbRaw && hbRaw.session === room.session && hbRaw.unit === unitNow && Number.isFinite(hbRaw.coins) && hbRaw.coins >= 0 ? hbRaw : null;
    // live without a valid snapshot: never the live pool balance — funded map at start (coins0) if placed, else unknown (omitted → client shows «—»)
    const liveFallback = live && !hb ? (room.poolPlaced ? mapBank : undefined) : null;
    const bankTotal = hb ? hb.coins : live ? liveFallback : hasLedger ? ledgerPool.xah : mapBank;
    const isRaven = p => live ? (p.role === 'hunter' && !p.sessionDead)
      : (p.role === 'pending' || p.role === 'hunter' || room.paid.has(p.address) || p.intent === 'hunter');
    const ravens = ps.filter(isRaven).length;
    // t1414u / t1418u: placed = this hunt (or pending to be placed). nextHunt = reserve.
    // Hunt/extract: reserve is only live inflow since hunt start (donations + next-hunt tickets):
    //   max(0, nextHuntCoins() - huntReserveBase). Payouts shrink cap/owed and do not inflate reserve.
    // Lobby/idle/end/gap: reserve is 0; the top line is pool.pool / on-map / else pending capacity
    //   (so the post-hunt 0 / full-wallet flash does not happen — money is already «this hunt», waiting to be seated).
    let placed, placedCount, nextHunt;
    const inflow = () => {
      const n = nextHuntCoins();
      if (n == null) return null;
      const base = Number.isFinite(room.huntReserveBase) ? room.huntReserveBase : 0;
      return Math.max(0, n - base);
    };
    if (live && hb) {
      placed = hb.coins;
      placedCount = Number.isFinite(hb.count) ? Math.max(0, Math.floor(hb.count)) : fundedTreasureCount();
      nextHunt = inflow();
    } else if (live) {
      placed = liveFallback;
      placedCount = fundedTreasureCount();
      nextHunt = inflow();
    } else {
      // t1914: after a hunt, with nothing on the map and no paid seats, leftover G is nextHunt, not "in this hunt"
      const emptyGap = room.phase !== 'lobby' && room.phase !== 'verify' && !(room.paid && room.paid.size) && fundedOnMap() <= 0 && fundedTreasureCount() === 0;
      if (emptyGap && tickets && tickets.live) {
        placed = 0;
        placedCount = 0;
        const g = hookIsV05() ? gamePoolFromHook() : ledgerCapacity();
        nextHunt = g == null || g === Infinity ? 0 : Math.max(0, Number(g));
      } else if (hookIsV05() && (room.phase === 'lobby' || room.phase === 'verify') && !(room.pool && Number.isFinite(Number(room.pool.pool)))) {
        const g = gamePoolFromHook();
        placed = Math.max(0, Math.floor((g == null ? 0 : Number(g)) + sessionTicketCoins()));
        placedCount = fundedTreasureCount();
        nextHunt = 0;
      } else {
        nextHunt = (tickets && tickets.live) ? 0 : null;
        if (room.pool && Number.isFinite(Number(room.pool.pool))) {
          placed = Math.max(0, Math.floor(Number(room.pool.pool)));
          placedCount = fundedTreasureCount();
        } else if (fundedOnMap() > 0) {
          placed = fundedOnMap();
          placedCount = fundedTreasureCount();
        } else if (hasLedger) {
          const cap = ledgerCapacity();
          placed = cap == null || cap === Infinity ? spendableBankXah({ ledgerXah: ledgerPool.xah || 0, owed: openOwedCoins(), lockedXah: hookLockedXah() }) : cap;
          placedCount = fundedTreasureCount();
        } else {
          placed = mapBank;
          placedCount = fundedTreasureCount();
        }
      }
    }
    return {
      session: room.session, phase: room.phase,
      bank: bankTotal, bankUnit: live ? unitNow : hasLedger ? 'xah' : 'coins', bankSource: hb ? 'hunt-start' : live ? (liveFallback === undefined ? 'unknown' : 'map') : hasLedger ? 'ledger' : (room.poolPlaced ? 'map' : 'expected'),
      placed, placedCount, nextHunt,
      mapBank, collected, tickets: ticketsSum, released,
      expected: !hasLedger && !room.poolPlaced, paid: room.paid.size, ravens, spectators: ps.length - ravens, online: ps.length,
      pool: tickets && tickets.pool || null,
      ledgerAvail: hasLedger ? ledgerCapacity() : null, reserve: hasLedger ? TOTAL_RESERVE_XAH : null, feeReserve: hasLedger ? FEE_RESERVE_XAH : null, accountReserve: hasLedger ? POOL_RESERVE_XAH : null, owedQueue: hasLedger ? openOwedCoins() : null,
      nextHuntPool: hookIsV05() ? gamePoolFromHook() : null, hookV05: hookIsV05(),
    };
  }
  let lastStats = '';
  function pushStats() {
    if (!room.world || !room.peers.size) { lastStats = ''; return; }
    const st = sessionStats(); const k = JSON.stringify(st);
    if (k === lastStats) return;
    lastStats = k; all({ t: 'stats', ...st });
  }
  const leftMs = (now) => room.phase ? Math.max(0, room.phaseUntil - (now == null ? Date.now() : now)) : 0;
  // t1103u: бой (плазма / PvP / стражи) и в extract; лут по-прежнему режется отдельной проверкой phase==='extract'
  const huntCombat = p => !!(p && p.role === 'hunter' && !p.sessionDead && (room.phase === 'hunt' || room.phase === 'extract'));
  // LIVE: трюм не больше выданного сервером лута (p.held) — выплата идёт с реального пула; заглушка — как раньше
  const capCargo = (p, v) => { v = Math.max(0, Math.floor(+v || 0)); return Math.min(v, Math.max(0, Math.floor(p.held || 0))); };
  const dockPhase = p => !!(p && p.role === 'hunter' && !p.sessionDead && (room.phase === 'hunt' || room.phase === 'extract'));

  function adopt(n, extra) {
    const t = n.treasure;
    const e = { address: n.address, coins: t.coins, coins0: t.coins0, guards: t.guards, guards0: t.guards0, perGuard: t.perGuard, share: t.share, by: null };
    if (t.guardHp) e.guardHp = t.guardHp;
    if (t.jackpot) e.jackpot = true;
    if (t.fromBank) e.fromBank = true;
    if (t.fromTickets) e.fromTickets = true;
    if (extra) Object.assign(e, extra);
    room.treasures.set(n.address, e);
    return e;
  }

  // ---- космический банк ----
  function applyRelease(w, coins, book) {
    const sites = C.releaseBank(w, coins, w.seed + '|bank|' + book, { maxSites: Math.min(12, Math.max(4, Math.ceil(coins / 100))) });
    const out = [];
    for (const n of sites) out.push(adopt(n, { fromBank: true }));
    const got = out.reduce((a, e) => a + e.coins, 0);
    if (bank) { if (got < coins) bank.hold(coins - got); if (got) bank.released(got); }
    return out;
  }
  function onLedger(index) {
    if (!bank) return null;
    const { added } = bank.ledger(index);
    return added ? { added, due: 0, sites: [] } : null;
  }
  function bankDeposit(coins, why) {
    if (!bank) return 0;
    const c = bank.deposit(coins, why);
    if (c) all({ t: 'bank', ...bankStatus(), deposit: c });
    return c;
  }

  function resetRoom() {
    if (tickets && tickets.shevr && room.session && !room.huntStartedAt) tickets.abandon(room.session);   // SH+Evr: no hunt → on-ledger cancel refunds all seats
    if(seats&&!seats.recovery)seats.advance();
    room.world = null; room.seed = null; room.ledger = null; room.mode = null; room.treasures.clear();
    room.session = null; room.dead.clear(); room.tickets.clear(); room.paid = new Map(); room.nextPaid = new Map();
    room.phase = null; room.phaseUntil = 0; room.huntStartedAt = 0; room.warned5 = false;
    room.pool = null; room.poolPlaced = false; room.huntBank = null; room.huntReserveBase = null; room.lastClock = 0; room.owed = new Map(); room.recycledFrom = null;
    room.roamers = null; room.roamAt = 0; room.endReason = null; room.parked = new Map();
    room.hunterStats = new Map();   // t1626u
    room._huntPrep = null;   // t1897
  }
  // t833u: оборвавшиеся охотники, которых сектор ещё ждёт (не вернулись, grace не истёк)
  // t1331u H2: оплативший и допущенный в эту охоту, не погибший и не парковавшийся — может войти охотником до конца охоты/экстракта
  const latePayerOk = (a, t) => !!(liveSeat(t) && t.admitted && !t.refunded && !room.dead.has(a) && !room.parked.has(a));
  const latePayerWaiting = () => { if (room.phase !== 'hunt' && room.phase !== 'extract') return false; for (const [a, t] of room.paid) if (!room.peers.has(a) && latePayerOk(a, t)) return true; return false; };
  const parkedWaiting = (now = Date.now()) => { for (const [a, r] of room.parked) if (r.until > now && !room.peers.has(a)) return true;
    if (latePayerWaiting()) return true;   // t1331u H2 (было t1328u: только RESUME_GRACE_MS): зритель/wipe не укорачивают окно не вошедшего оплатившего
    return false; };
  // t1331u H3/H5: каждое оплаченное место открывшегося лобби (перенесённое / на следующую / восстановленное после рестарта) ждёт
  // своего игрока так же, как свежая оплата: до PAYER_RETURN_MS. Срок пишется в журнал мест (waitUntil) — рестарт продолжает тот же срок.
  function persistWait(tx, until) { if (!seats || !tx || typeof seats.wait !== 'function') return; try { seats.wait(tx, until); } catch (e) { log('[hunt] срок ожидания оплатившего не записан: ' + (e && e.message)); } }
  function armPayerWaits(now) {
    now = now == null ? Date.now() : now;
    for (const [a, t] of room.paid) {
      if (!liveSeat(t) || t.admitted || t.refunded || payerWait.has(a)) continue;
      const j = seats && seats.lookup ? seats.lookup(t.tx) : null;
      let until = j && Number.isFinite(j.waitUntil) ? j.waitUntil : 0;
      if (!until) { until = now + PAYER_RETURN_MS; persistWait(t.tx, until); }
      if (until > now) payerWait.set(a, { tx: t.tx, until });
    }
  }
  // t1328u: самый поздний срок ожидания оплативших, которых сейчас нет в секторе (0 — ждать некого)
  function absentPayerUntil(now) {
    let until = 0;
    for (const [a, e] of payerWait) {
      const t = room.paid.get(a);
      if (!t || t.tx !== e.tx || e.until <= now || room.dead.has(a)) { payerWait.delete(a); continue; }
      if (!room.peers.has(a)) until = Math.max(until, e.until);
    }
    return until;
  }
  // t1328u: лобби/проверка кончились, а оплативший ещё не вернулся из Xaman — продлеваем ту же фазу (охота стартует не раньше срока ожидания)
  function holdForPayer(now) {
    const until = absentPayerUntil(now);
    if (!until) return false;
    if (!payerHold || payerHold.session !== room.session) payerHold = { session: room.session, from: now, logged: null };
    const end = Math.min(room.phase === 'lobby' ? until - timings.verifyMs : until, payerHold.from + PAYER_RETURN_MS);
    if (end <= now) return false;
    room.phaseUntil = end;
    if (payerHold.logged !== room.phase) { payerHold.logged = room.phase; log(`[hunt] ждём оплатившего из Xaman: ${room.phase} продлено на ${Math.round((end - now) / 1000)} с · онлайн ${room.peers.size}`); }
    broadcastClock(now, null); lastStats = ''; pushStats();
    return true;
  }
  // t1328u: все оплатившие вернулись во время продления — короткое лобби и обычная проверка, без лишнего ожидания
  function payerBack(now) {
    if (!payerHold || payerHold.session !== room.session || absentPayerUntil(now)) return;
    const end = room.phase === 'lobby' ? now + PAYER_BACK_LOBBY_MS : room.phase === 'verify' ? now + timings.verifyMs : 0;
    if (!end || room.phaseUntil <= end) return;
    room.phaseUntil = end; payerHold = null;
    log(`[hunt] оплативший вернулся из Xaman — ${room.phase} ещё ${Math.round((end - now) / 1000)} с`);
    broadcastClock(now, null);
  }
  const holdingEmpty = () => !!room.world && !room.peers.size && (room.phase === 'hunt' || room.phase === 'extract') && parkedWaiting();
  function carryNext() { for (const [a, t] of room.nextPaid) carriedPaid.set(a, t); }

  const payWindowOpen = () => room.phase === 'lobby' || room.phase === 'verify' || room.phase === 'idle' || room.phase == null;
  // t1079u: вооружить лобби/таймер только когда есть хотя бы один оплаченный билет (или перенесённый nextPaid).
  // session id из ensureWorld годится для QR; bump только после goIdle (новая попытка), чтобы DestinationTag совпал с оплатой.
  function armLobby(why, now) {
    now = now == null ? Date.now() : now;
    if (!room.world) return false;
    if (room.phase === 'lobby' || room.phase === 'verify' || room.phase === 'hunt' || room.phase === 'extract' || room.phase === 'end') return false;
    if (!room.paid.size) return false;
    if (!newHuntsOpen()) { drainRelease('maintenance'); return false; }   // t1193u backstop: no new lobby while draining
    const prev = room.session;
    if (room._idleReseat && prev) {
      room.sessionN++; room.session = room.seed + '#' + room.sessionN; room.recycledFrom = prev;
    }
    room._idleReseat = false;
    seats?.bind(room.session,{seed:room.seed,ledger:room.ledger,mode:room.mode});
    try { audit('session-start', { session: room.session, why: why || 'first-ticket' }); } catch (_) {}
    room.phase = 'lobby'; room.phaseUntil = now + timings.lobbyMs; room.lastClock = now;
    room.warned5 = false; room.huntStartedAt = 0; room.endReason = null;
    room.roamers = RM.make(room.seed, RM.gridFor(room.paid.size)); room.roamAt = now;
    armPayerWaits(now);   // t1331u H3
    if (tickets && tickets.live) { try { room.ledgerPlacements = 0; seedLiveLobby('лобби'); } catch (_) {} }
    log(`[hunt] лобби по первому билету (${why || 'ticket'}): ${room.session} · оплат ${room.paid.size} · ${Math.round(timings.lobbyMs / 1000)}с · онлайн ${room.peers.size}`);
    // t1905: hook op K closes ticket sales on-ledger, so it must not be submitted while the lobby still accepts payments.
    // Warm the relayer socket now; submit K only when verify starts, so game and hook close sales together.
    if (hookIsV05() && tickets && typeof tickets.warmRelayer === 'function') {
      void tickets.warmRelayer().catch(e => log('[hunt] relayer warm ' + ((e && e.message) || e)));
    }
    lastStats = '';
    const roles = [];
    for (const p of room.peers.values()) {
      if (room.paid.has(p.address)) {
        p.role = 'pending'; p.sessionDead = false; p.dead = false; p.alive = false; p.hp = p.max;
        room.tickets.set(p.address, room.paid.get(p.address));
      }
      roles.push({ address: p.address, role: p.role });
      send(p, { t: 'phase', phase: 'lobby', leftMs: timings.lobbyMs, session: room.session, reason: why || 'first-ticket', roles });
    }
    pushStats();
    return true;
  }
  // t1079u: зрители остаются в секторе без таймера; сессия не крутится, пока нет билета.
  function goIdle(why, now) {
    now = now == null ? Date.now() : now;
    room._huntPrep = null;   // t1897
    if (!room.world) return null;
    carryNext();
    if (!newHuntsOpen()) drainRelease('maintenance');   // t1193u: carried/next tickets would start a NEW hunt → refund instead
    const keep = new Map(carriedPaid); carriedPaid = new Map();
    room._idleReseat = true;
    if (keep.size) {
      if(seats&&!seats.recovery)seats.advance();
      room.paid = keep; room.nextPaid = new Map(); room.tickets.clear();
      for (const [a, t] of room.paid) room.tickets.set(a, t);
      room.dead.clear(); room.pool = null; room.poolPlaced = false; room.huntBank = null; room.huntReserveBase = null; room.owed = new Map(); room.parked = new Map(); room.endReason = null;
      room.warned5 = false; room.huntStartedAt = 0; room.phase = 'idle'; room.phaseUntil = 0;
      armLobby(why === 'nopaid' ? 'next-tickets' : (why || 'carried'), now);
      return room.phase;
    }
    if (tickets && tickets.shevr && room.session && !room.huntStartedAt) tickets.abandon(room.session);   // SH+Evr
    room.treasures.clear();
    if (!(tickets && tickets.live)) { for (const n of room.world.treasures) adopt(n); }
    else clearFundedNodes(room.world);
    room.dead.clear(); room.tickets.clear(); room.paid = new Map(); room.nextPaid = new Map();
    room.pool = null; room.poolPlaced = false; room.huntBank = null; room.huntReserveBase = null; room.owed = new Map(); room.parked = new Map(); room.endReason = null;
    room.warned5 = false; room.huntStartedAt = 0; room.phase = 'idle'; room.phaseUntil = 0; room.lastClock = now;
    room.roamers = RM.make(room.seed, RM.gridFor(0)); room.roamAt = now;
    for (const p of room.peers.values()) {
      Object.assign(p, { role: 'spectator', alive: false, banked: false, sessionDead: false, dead: false, hpLock: 0, repairLock: 0,
        hp: p.max, cargo: 0, held: 0, balance: 0, looted: 0, repairUsed: false });
    }
    log(`[hunt] idle (${why || 'idle'}): сектор ждёт первый билет · онлайн ${room.peers.size} · сессия ${room.session || '—'}`);
    lastStats = '';
    for (const p of room.peers.values()) {
      send(p, { t: 'phase', phase: 'idle', leftMs: 0, session: room.session, reason: why || 'idle' });
      send(p, welcomeMsg(p, !!(tickets && tickets.live) && p.intent === 'hunter'));
    }
    pushStats();
    return room.phase;
  }
  // t1227u: lastPin = the last built pin + the time its bytes were first fetched from upstream. Reuse (same mapId+seed+mode
  // requested by a browser that already holds those bytes) never refreshes `at`, so one set of bytes is reusable for at most
  // PIN_REUSE_MS after its upstream fetch (new ravens/funding still arrive); a fresh upstream fetch restarts the clock.
  let lastPin = null; const PIN_REUSE_MS = 10 * 60 * 1000;
  // t1227u: single-flight world build. Concurrent joins / reloadWorld never build twice or overwrite a published world:
  // waiters re-evaluate after the in-flight build and get the SAME published world.
  let worldBuild = null;
  async function ensureWorld(msg) {
    while (worldBuild) { try { await worldBuild; } catch (_) {} }
    if (shouldKeepPublishedWorld({ hasWorld: !!room.world, peerCount: room.peers.size, phase: room.phase, paidCount: room.paid.size, holdingEmpty: holdingEmpty() })) return room.world;   // t1800: keep a paid lobby even when seats (old journal) is null
    const job = buildWorldNow(msg); worldBuild = job;
    try { return await job; } finally { if (worldBuild === job) worldBuild = null; }
  }
  async function buildWorldNow(msg) {
    // Startup barrier: no old in-memory hunt survives a process restart. Finalize only the interrupted admission identity before loading/publishing a replacement world. Desk journal recovery has already retained all financial holds; do not run endSession, settle balances, refund consumed tickets, or restore the interrupted hunt's paid set.
    if(!room.world&&seats?.recovery){seats.recoverInterrupted();log('[hunt] interrupted admission round durably closed; next round promoted; financial obligations retained');}
    const restored=seats?.restore();if(restored?.meta&&!room.world)msg={...msg,...restored.meta};
    const seed = C.isRandomSeed(msg.seed) ? String(msg.seed) : C.randomSeed();
    const tWorld = Date.now();
    if (maintClosed()) throw maintErr();   // t1193u: no world build once closed
    const prevPin = lastPin && Date.now() - lastPin.at < PIN_REUSE_MS ? lastPin.pin : null, wantMode = msg.mode === 'active' ? 'active' : 'funding';
    const reusePin = prevPin && msg.world && typeof msg.world === 'object' && msg.world.mapId === prevPin.mapId && String(msg.seed || '') === prevPin.seed && wantMode === prevPin.mode ? prevPin.json : null;   // t1227u: same server-owned bytes, no refetch flap
    let w; inflight.worlds++; try { w = await loadWorld(msg.mode, msg.ledger, seed, reusePin, msg); } finally { inflight.worlds--; }
    if (maintClosed()) throw maintErr();   // t1193u: closed while loading (probe forbids this; second guard) → no room/seat mutation
    log(`[hunt] ensureWorld ${Date.now() - tWorld}ms · source=${w && w.source || '?'}`);
    const keepPaid = new Map(carriedPaid);
    if(restored&&!restored.recovery)for(const rec of restored.current)keepPaid.set(rec.address,rec);
    if (!room.peers.size && room.paid) for (const [a, t] of room.paid) keepPaid.set(a, t);
    carriedPaid = new Map();
    lastPin = w && w.roomMap ? { pin: w.roomMap, at: reusePin && lastPin && lastPin.pin.mapId === w.roomMap.mapId ? lastPin.at : Date.now() } : null;   // t1227u: reuse keeps the ORIGINAL fetch time (hard 10-min bound)
    room.world = w; rememberOdinTypes(w); room.seed = w.seed; room.ledger = w.ledger; room.mode = w.mode; room.treasures.clear();
    room.sessionN++; room.session = w.seed + '#' + room.sessionN; room.recycledFrom = null; room.dead.clear(); room.tickets.clear();
    if(restored?.session)room.session=restored.session;seats?.bind(room.session,{seed:room.seed,ledger:room.ledger,mode:room.mode});
    room.paid = keepPaid; room.nextPaid = new Map((restored?.next||[]).map(r=>[r.address,r])); room.pool = null; room.poolPlaced = false; room.huntBank = null; room.huntReserveBase = null;
    if (!newHuntsOpen() && (room.paid.size || room.nextPaid.size)) drainRelease('maintenance');   // t1193u: no carried lobby while draining
    room.warned5 = false; room.huntStartedAt = 0; room.parked = new Map(); room.endReason = null; room._idleReseat = false;
    // t1079u: без билетов — idle (нет таймера); с перенесёнными/уже оплаченными — сразу лобби
    if (room.paid.size) {
      try { audit('session-start', { session: room.session, why: 'carried-paid' }); } catch (_) {}
      room.phase = 'lobby'; room.phaseUntil = Date.now() + timings.lobbyMs;
      for (const [a, t] of room.paid) room.tickets.set(a, t);
      armPayerWaits(Date.now());   // t1331u H3/H5: перенесённые и восстановленные места — то же ожидание (остаток срока из журнала)
    } else {
      room.phase = 'idle'; room.phaseUntil = 0;
    }
    room.roamers = RM.make(room.seed, RM.gridFor(room.paid.size)); room.roamAt = Date.now();   // бродячие: раскладка от сида комнаты, всем одна (t916u: сетка от числа охотников)
    // LIVE: базовые клады вселенной (C.POOL) никем не оплачены — на карту не берём. Клады = билеты + обеспеченный банк (beginHunt).
    if (!(tickets && tickets.live)) for (const n of w.treasures) adopt(n);
    else {   // LIVE: клад из пула леджера сразу в лобби (капитан t627u) — свежий баланс пула
      try { await refreshLedgerPool(true); } catch (_) {}
      room.ledgerPlacements = 0; seedLiveLobby(room.phase === 'lobby' ? 'лобби' : 'idle');
    }
    // заглушка: пул билетов и выпуск банка — на старте ОХОТЫ (beginHunt). LIVE: билеты уже на леджере → доливка placeLedgerLoot.
    log(`[hunt] ${room.phase === 'lobby' ? 'лобби' : 'idle'}: книга #${w.ledger} · воронов ${w.ravens.length} · кладов ${room.treasures.size} · ${w.source || ''} · фаза ${room.phase}` + (room.phase === 'lobby' ? ` ${Math.round(timings.lobbyMs / 1000)}с` : ' (ждём первый билет)'));
    return w;
  }

  // ---------- бродячие Wardspike (сервер авторитетен) ----------
  // Позиции, HP, смерть/возврат, цель агро — только здесь. t1122: попадания обоих направлений
  // определяет серверная симуляция зарядов; legacy roam-hit/died больше не источник урона.
  const r1 = v => Math.round((+v || 0) * 10) / 10;
  const roamSnap = (now = Date.now()) => room.roamers ? RM.snap(room.roamers, now) : null;
  const roamGrid = () => (room.roamers && room.roamers.grid) || RM.N;
  const roamRules = () => ({ count: room.roamers ? room.roamers.length : RM.COUNT, grid: roamGrid(), step: C.L / roamGrid(), leash: RM.LEASH, respawnMs: RM.RESPAWN_MS, hp: RM.HP, speed: RM.SPEED, aggro: RM.AGGRO, tickMs: ROAM_TICK_MS, loot: 0, fire: RM.FIRE, spread: RM.SPREAD, fireSync: 1 });
  function roamTick(now) {
    now = now == null ? Date.now() : now;
    if (!room.world || !room.roamers) return null;
    const dt = Math.max(0, Math.min(1, (now - (room.roamAt || now)) / 1000)); room.roamAt = now;
    if (!room.peers.size) return null;
    // цели — только живые охотники в фазе охоты/экстракта; зрители и мёртвые невидимы для стражей
    const hunters = [...room.peers.values()].filter(p => dockPhase(p) && p.alive && !p.dead && p.hp > 0);
    const ev = RM.step(room.roamers, dt, now, hunters, safe);
    for (const e of ev) {
      const o = room.roamers[e.k];
      if (e.t === 'aggro') all({ t: 'roam-aggro', k: e.k, target: e.target });
      else if (e.t === 'calm') all({ t: 'roam-calm', k: e.k, target: e.target, why: e.why });
      else if (e.t === 'spawn') { all({ t: 'roam-spawn', k: e.k, x: o.x, y: o.y, z: o.z, hp: o.hp }); log(`[hunt] ROAM ${o.name} вернулся в ячейку`); }
      else if (e.t === 'fire') {   // t661u: выстрел бродячего видят ВСЕ (цель — заряд с уроном, остальные — картинку); in — мс от прихода
        const tg = room.peers.get(e.target); if (!tg) continue;
        combat.enemyFire(o, tg, 'roam', { k: e.k }, e.j, e.in);
        room.roamFires = (room.roamFires || 0) + 1;
      }
    }
    const msg = { t: 'roamers', at: now, grid: roamGrid(), list: roamSnap(now) };
    all(msg);
    return msg;
  }
  function roamHit(p, m) {
    if (!room.roamers) return;
    const k = Math.floor(num(m.k)); const o = Number.isInteger(k) ? room.roamers[k] : null;
    if (!o) return;
    if (!huntCombat(p) || !p.alive || p.dead) return send(p, { t: 'roam-miss', k, why: 'role' });
    if (!take(p.hits)) return;
    if (o.deadUntil) return send(p, { t: 'roam-miss', k, why: 'dead' });
    const d = C.dist(p, o);
    if (d > R_HIT + HIT_SLACK) return send(p, { t: 'roam-miss', k, why: 'range', d: Math.round(d) });
    if (safe(p)) return send(p, { t: 'roam-miss', k, why: 'selfSafe' });
    const now = Date.now(), res = RM.hit(o, m.dmg, now);
    if (!res.ok) return send(p, { t: 'roam-miss', k, why: res.why });
    if (!res.killed) {
      if (!o.target && !o.returning && C.dist(o, p) <= RM.AGGRO * 1.6) { o.target = p.address; all({ t: 'roam-aggro', k, target: p.address, provoked: true }); }   // обстрел злит стража
      all({ t: 'roam-hurt', k, hp: o.hp, dmg: res.dmg, by: p.address });
      noteHit(p, res.dmg);
      return;
    }
    p.roamKills = (p.roamKills || 0) + 1;analytics?.game('roamer-kill',{session:room.session});
    noteHit(p, res.dmg); wlog('kill', { address: p.address, session: room.session, targetType: 'roamer', nft: p.nft || 0 });
    log(`[hunt] ROAM-KILL ${short(p.address)} сбил ${o.name} (без лута, возврат через ${Math.round(res.respawnMs / 1000)}с)`);
    all({ t: 'roam-kill', k, by: p.address, respawnMs: res.respawnMs, x: o.x, y: o.y, z: o.z });
  }

  const welcomeMsg = (p, needTicket) => ({
    t: 'welcome',refundStates:(authLive?!!p._verAddr:!!(authOk&&p._authAddr&&authOk(p._authAddr,p._authSid||'')))?tickets?.refundsFor?.(authLive?p._verAddr:p._authAddr)||[]:[],capacity:capacity('ticket',p.address),nextCapacity:capacity('next',p.address), you: self(p), peers: [...room.peers.values()].filter(o => o !== p).map(pub),
    treasures: treasureList(), ledger: room.ledger, seed: room.seed, mode: room.mode, mapId: room.world?.roomMap?.mapId || null, worldSig: room.world?.roomMap?.worldSig || null, bank: bankStatus(),
    session: room.session, phase: room.phase, leftMs: leftMs(), pool: room.pool, rules: { ...rules(), aimAssist: p.firePlat === 'touch' },
    connectionRef:p.authority?.ref,volleyPlan:combat.plan(p),serverTime:monotonic(),
    youNeedTicket: !!needTicket, stats: sessionStats(), epoch: p.authority?.epoch,
    roamers: roamSnap(), roamRules: roamRules(),
    // t833u дыра 6: вход в экстракт после «весь клад собран» — клиент показывает ту же надпись, что при самом событии
    reason: room.phase === 'extract' ? (room.endReason || 'timeout') : null,
    warn: room.phase === 'extract' && room.endReason === 'cleared' ? 'cleared' : null,
    resumeKey: p.resumeKey || null,
    maintenance: maintView(),   // t1193u
  });

  // Никто не оплатил к концу проверки, но в секторе есть зрители/гости (капитан MAG, 2026-10-27):
  // сессия НЕ закрывается — сразу новое лобби в той же комнате. Сокеты живы, гости остаются гостями,
  // билеты «на следующую» (nextPaid) переходят в paid нового лобби. Раскладка (сид/книга) та же —
  // клиенты строят вселенную по сиду и перестроить её без перезагрузки не могут; клады, сессия, таймер — новые.
  // Новая вселенная (новый сид, свежая карта с новыми воронами) — как и раньше, когда сектор опустеет.
  function recycleLobby(reason, now) {
    now = now == null ? Date.now() : now;
    if (!newHuntsOpen()) return goIdle('maintenance', now);   // t1193u
    const prev = room.session;
    carryNext();
    const keep = new Map(carriedPaid); carriedPaid = new Map();
    const live = !!(tickets && tickets.live);
    room.treasures.clear();
    if (!live) for (const n of room.world.treasures) adopt(n);   // LIVE: базовые (неоплаченные) клады не берём
    else clearFundedNodes(room.world);
    room.sessionN++; room.session = room.seed + '#' + room.sessionN; try { audit('session-start', { session: room.session, recycled: true }); } catch (_) {} room.recycledFrom = prev;
    room.dead.clear(); room.tickets.clear(); room.paid = keep; room.nextPaid = new Map();
    room.pool = null; room.poolPlaced = false; room.huntBank = null; room.huntReserveBase = null; room.owed = new Map(); room.parked = new Map(); room.endReason = null;
    room.warned5 = false; room.huntStartedAt = 0;
    room.phase = 'lobby'; room.phaseUntil = now + timings.lobbyMs; room.lastClock = now;
    armPayerWaits(now);   // t1331u H3
    room.roamers = RM.make(room.seed, RM.gridFor(room.paid.size)); room.roamAt = now;   // новая сессия — все бродячие живы и на местах (t916u: 9 при ≤4 охотниках, иначе 16)
    if (live) { room.ledgerPlacements = 0; seedLiveLobby('новое лобби'); }
    const need = new Map();
    for (const p of room.peers.values()) {
      let role = 'spectator', needTicket = false;
      if (room.paid.has(p.address)) { role = 'pending'; room.tickets.set(p.address, room.paid.get(p.address)); }
      else if (p.intent === 'hunter') {
        if (live) needTicket = true;
        else if (!p.guest && ticketGate({ address: p.address, ticket: null, session: room.session }) === true) {
          const t = { stub: true }; room.paid.set(p.address, t); room.tickets.set(p.address, t); role = 'pending';
        }
      }
      const node = (!p.guest && room.world.byAddr[p.address]) || room.world.eye || room.world.ravens[0];
      Object.assign(p, {
        role, alive: false, banked: false, sessionDead: false, dead: false, hpLock: 0, repairLock: 0,
        hp: p.max, cargo: 0, held: 0, balance: 0, looted: 0, repairUsed: false,
      }); // t1057u: sessionDead/dead сброшены — билет nextPaid → pending с полным HP
      if (node) { Object.assign(p,spawnPosition(C,node)); resetMotion(p); send(p,{t:'correction',...self(p),epoch:p.authority.epoch,reason:'spawn'}); }
      need.set(p, needTicket);
    }
    log(`[hunt] никто не оплатил (${reason}) — новое лобби ${room.session} без закрытия сектора · онлайн ${room.peers.size} · билетов перенесено ${room.paid.size}`);
    lastStats = '';
    for (const p of room.peers.values()) {
      send(p, { t: 'session-recycle', reason, prev, session: room.session, phase: 'lobby', leftMs: timings.lobbyMs });
      send(p, welcomeMsg(p, need.get(p)));
    }
    lastStats = JSON.stringify(sessionStats());
    return room.session;
  }
  // окно оплаты: текущая сессия или только что перезапущенная (QR открыт до рециркла, подписан после)
  const sessionOpen = s => s === room.session || (!!room.recycledFrom && s === room.recycledFrom);

  let beginHuntBusy = false;
  function beginHunt(now) {
    if (room._huntPrep && room._huntPrep.session === room.session && room._huntPrep.result && room._huntPrep.result.failed) return;
    if (beginHuntBusy) return;
    if (!room.world || room.phase === 'hunt' || room.phase === 'extract' || room.phase === 'end') return;
    now = now == null ? Date.now() : now;
    if (!room.paid.size) {
      // t1079u: зрители/гости без билетов → idle (без recycle-таймера); nextPaid → лобби через goIdle/armLobby
      if (room.peers.size) goIdle('nopaid', now);
      else { carryNext(); resetRoom(); log('[hunt] сессия не началась (nopaid), сектор пуст'); }
      return;
    }
    if (hookIsV05() && tickets && tickets.live && typeof tickets.fundTreasure === 'function') {
      beginHuntBusy = true;
      void beginHuntV05(now).finally(() => { beginHuntBusy = false; });
      return;
    }
    beginHuntPlaceLegacy();
    finishBeginHunt(now);
  }
  async function abortFailedStart(now, why, detail) {
    const reason = why || 'hunt-start-failed';
    log('[hunt] hunt did not start (' + reason + ')' + (detail ? ': ' + detail : ''));
    try {
      if (tickets && typeof tickets.abortUnstartedHunt === 'function' && room.session) {
        await tickets.abortUnstartedHunt(room.session, reason);
      } else if (tickets && tickets.shevr && room.session && tickets.abandon) {
        tickets.abandon(room.session);
      }
    } catch (e) { log('[hunt] abort failed start ' + ((e && e.message) || e)); }
    if (room.peers.size) goIdle(reason, now);
    else { carryNext(); resetRoom(); log('[hunt] сессия не началась (' + reason + '), сектор пуст'); }
  }
  function applyFundedTreasure(r) {
    const coins = Number(r.xah != null ? r.xah : Number(r.amt) / 1e6);
    if (room.world) {
      for (const [a, t] of [...(room.treasures || [])]) if (!t.local && (t.fromTickets || t.fromBank || t.fromLedger)) room.treasures.delete(a);
      clearFundedNodes(room.world);
      if (coins > 0) {
        const split = ticketPoolSplit(coins);
        const placed = C.placeTicketPool(room.world, split, room.seed + '|hookG|' + room.sessionN, { guardHpX: JACKPOT_GUARD_HP_X });
        for (const n of placed.small) adopt(n, { fromBank: true, fromLedger: true });
        if (placed.jackpot) adopt(placed.jackpot, { fromBank: true, fromLedger: true, jackpot: true });
        room.pool = { ...split, source: 'hook-G', pool: coins, treasure: coins, tickets: r.ticketXah != null ? r.ticketXah : null, bonus: r.bonusXah != null ? r.bonusXah : null, hunters: room.paid.size, ticketPrice: ticketPrice(), unplaced: placed.unplaced, jackpotAt: placed.jackpot ? placed.jackpot.address : null, guardHpX: placed.guardHpX || 0, bTx: r.txid || null, skippedB: !!r.skippedB };
        log(`[hunt] клад этой охоты: ◉${placed.placed} (билеты ${r.ticketXah != null ? r.ticketXah : '?'} + G ${r.bonusXah != null ? r.bonusXah : (r.skippedB ? 0 : '?')} = ${coins} XAH${r.skippedB ? ', без op B' : ''}) → ${placed.small.length} мелк. + ${placed.jackpot ? 1 : 0} джекпот · охотников ${room.paid.size}`);
      } else {
        room.pool = { source: 'hook-G', pool: 0, treasure: 0, hunters: room.paid.size, ticketPrice: ticketPrice() };
      }
      room.poolPlaced = true;
    }
  }
  // t1905: K still submits at verify start (hook K would reject lobby payments if sent earlier).
  // Place treasures as soon as B validates; at 00:00 only start. If B overruns, start the instant B validates — never on an empty map.
  function publishVerifyTreasures() {
    if (room.phase !== 'verify') return;
    all({ t: 'clock', phase: 'verify', leftMs: leftMs(), session: room.session, pool: room.pool, treasures: treasureList(), bank: bankStatus() });
  }
  function prepareHuntV05(now) {
    if (room._huntPrep && room._huntPrep.session === room.session && room._huntPrep.promise) return room._huntPrep.promise;
    const session = room.session;
    const job = (async () => {
      try {
        if (tickets && tickets.closeSales) {
          const k = await tickets.closeSales(session);
          if (k && k.ok === false) return { failed: true, why: 'close-sales-failed', detail: k.result || k.why || '' };
        }
        const r = await tickets.fundTreasure(session);
        if (!r || !r.ok) {
          const why = (r && r.why === 'empty-G') ? 'treasure-failed-empty-G' : 'treasure-failed-B';
          return { failed: true, why, detail: (r && (r.why || r.result)) || '' };
        }
        return { failed: false, fund: r };
      } catch (e) {
        return { failed: true, why: 'hunt-start-failed', detail: (e && e.message) || e };
      }
    })();
    room._huntPrep = { session, promise: job, result: null };
    void job.then(async (out) => {
      if (!room._huntPrep || room._huntPrep.promise !== job) return;
      room._huntPrep.result = out;
      if (out && out.failed && room.session === session && (room.phase === 'verify' || room.phase === 'lobby')) {
        await abortFailedStart(Date.now(), out.why, out.detail);
        return;
      }
      if (out && !out.failed && room.session === session && room.phase === 'verify' && !room.poolPlaced) {
        applyFundedTreasure(out.fund);
        publishVerifyTreasures();
        log('[hunt] t1905: treasures placed during verify');
      }
    });
    return job;
  }
  async function beginHuntV05(now) {
    try {
      let out = (room._huntPrep && room._huntPrep.session === room.session && room._huntPrep.result) || null;
      if (!out && room._huntPrep && room._huntPrep.session === room.session && room._huntPrep.promise) out = await room._huntPrep.promise;
      if (!out) out = await prepareHuntV05(now);
      if (out && out.failed) {
        if (room.phase !== 'idle' && room.phase !== 'end' && room.phase) await abortFailedStart(Date.now(), out.why, out.detail);
        return;
      }
      if (!room.poolPlaced) applyFundedTreasure(out && out.fund);
      if (!room.poolPlaced) {
        await abortFailedStart(Date.now(), 'treasure-failed-B', 'not placed');
        return;
      }
      finishBeginHunt(Date.now());   // t1905: start instantly when B is ready, even if after 00:00
    } catch (e) {
      log('[hunt] beginHunt v0.5 ' + ((e && e.message) || e));
      await abortFailedStart(Date.now(), 'hunt-start-failed', (e && e.message) || e);
    }
  }
  function beginHuntPlaceLegacy() {
    if (!room.poolPlaced && tickets && tickets.live) {
      // LIVE v0.4: билеты уже лежат на пуле леджера → доливаем клад до (пул − резерв − долги); фантомных ◉ нет
      placeLedgerLoot('старт охоты', true);
      if (ledgerCapacity() == null && room.paid.size && !fundedOnMap()) {   // леджер недоступен: на карту только проверенные билеты
        const paidCoins = room.paid.size * ticketPrice(), split = ticketPoolSplit(paidCoins);
        const placed = C.placeTicketPool(room.world, split, room.seed + '|tickets|' + room.sessionN, { guardHpX: JACKPOT_GUARD_HP_X });
        for (const n of placed.small) adopt(n, { fromTickets: true });
        if (placed.jackpot) adopt(placed.jackpot, { fromTickets: true, jackpot: true });
        room.pool = { ...split, source: 'tickets', pool: placed.placed, hunters: room.paid.size, ticketPrice: ticketPrice(), unplaced: placed.unplaced, jackpotAt: placed.jackpot ? placed.jackpot.address : null, guardHpX: placed.guardHpX || 0 };
        log(`[hunt] леджер пула недоступен — на карте только билеты ◉${placed.placed}`);
      }
      room.poolPlaced = true;
      if (room.pool) room.pool.hunters = room.paid.size;
      log(`[hunt] старт охоты: на карте ◉${fundedOnMap()} из пула леджера ${ledgerPool.xah} XAH · охотников ${room.paid.size}`);
    }
    if (!room.poolPlaced) {
      const price = ticketPrice();
      const live = !!(tickets && tickets.live);
      const cap = ledgerCapacity();   // Infinity (заглушка) | null (леджер неизвестен) | ◉ обеспечено пулом
      const paidCoins = room.paid.size * price;
      // билеты проверены в леджере → уже лежат на пуле; но и они не больше, чем пул покрывает сверх долгов
      const poolCoins = cap == null || cap === Infinity ? paidCoins : Math.min(paidCoins, cap);
      if (poolCoins < paidCoins) log(`[hunt] пул леджера ◉${cap} < билетов ◉${paidCoins} — на карту ◉${poolCoins}`);
      const split = ticketPoolSplit(poolCoins);
      const placed = C.placeTicketPool(room.world, split, room.seed + '|tickets|' + room.sessionN, { guardHpX: JACKPOT_GUARD_HP_X });
      for (const n of placed.small) adopt(n, { fromTickets: true });
      if (placed.jackpot) adopt(placed.jackpot, { fromTickets: true, jackpot: true });
      if (placed.unplaced && bank) bank.hold(placed.unplaced);
      room.pool = { ...split, pool: poolCoins, hunters: room.paid.size, ticketPrice: price, unplaced: placed.unplaced, jackpotAt: placed.jackpot ? placed.jackpot.address : null, guardHpX: placed.guardHpX || 0 };
      room.poolPlaced = true;
      if (bank) {
        const coins = bank.takeForSession();
        // LIVE: банк выпускается только в пределах пула на леджере (− резерв − долги − билеты уже на карте)
        const room4bank = !live ? coins : cap == null ? 0 : Math.max(0, cap - fundedOnMap());
        const give = Math.min(coins, room4bank);
        if (coins > give) {
          if (bank.drop) bank.drop(coins - give, cap == null ? 'леджер пула недоступен' : `нет покрытия в пуле (◉${cap})`);
          log(`[bank] банк ◉${coins}: выпуск ◉${give}, ◉${coins - give} аннулировано — ` + (cap == null ? 'нет связи с леджером пула' : `пул леджера покрывает ◉${cap}, на карте уже ◉${fundedOnMap()}`));
        }
        if (give) {
          const out = applyRelease(room.world, give, 'session' + room.sessionN);
          log(`[bank] выпуск банка на новую сессию: ◉${out.reduce((a, e) => a + e.coins, 0)} из ◉${give} → ${out.length} клад(ов)`);
        }
      }
      log(`[hunt] пул билетов ◉${poolCoins} (${room.paid.size}×${price}) → мелкие ◉${split.small}, джекпот ◉${split.jackpot}` + (room.pool.jackpotAt ? ' @ ' + short(room.pool.jackpotAt) : ''));
    }
  }
  function finishBeginHunt(now) {
    if(seats?.recovery)return;seats?.start();
    for (const t of room.paid.values()) {
      if (tickets && tickets.admit) tickets.admit(t);else if(t)t.admitted=true;
    }
    for (const p of room.peers.values()) {
      // t1057u: оплативший (paid) всегда охотник на старте; sessionDead только без билета
      if (room.paid.has(p.address)) {
        p.sessionDead = false; p.dead = false; room.dead.delete(p.address);
        p.role = 'hunter';
        p.hp = p.max; // t1057u: всегда полный корпус на старте охоты (после гибели hp мог быть 1)
        p.hpLock = 0; p.alive = true;
        const home=room.world.byAddr[p.address]; if(home) Object.assign(p,spawnPosition(C,home));
        resetMotion(p); send(p,{t:'correction',...self(p),epoch:p.authority.epoch,reason:'spawn'});
      } else if (p.sessionDead) p.role = 'spectator';
      else p.role = 'spectator';
      if (p.role !== 'hunter') p.alive = false;
      else { lbSession(p); resetCombat(p); if (addrOk(p.address) && !p.guest) wlog('hull', { address: p.address, session: room.session, nft: p.nft || 0, why: 'hunt-start' }); }
    }
    // t916u рычаг 3: число охотников известно только к старту — сетка бродячих 3×3 (≤4) / 4×4 (больше); сменилась → новая раскладка
    { const g = RM.gridFor(room.paid.size); if (!room.roamers || room.roamers.grid !== g) { room.roamers = RM.make(room.seed, g); room.roamAt = now; log(`[hunt] бродячие: сетка ${g}×${g} (${g * g}) на ${room.paid.size} охотн.`); } }
    { let c = 0, n = 0; for (const tr of room.treasures.values()) if (!tr.local && (tr.fromTickets || tr.fromBank)) { c += Math.max(0, tr.coins0 || 0); n++; }
      room.huntBank = { session: room.session, coins: c, count: n, unit: tickets && tickets.live ? 'xah' : 'coins' };
      const leftover = nextHuntCoins(); room.huntReserveBase = leftover == null ? 0 : leftover; }
    room.phase = 'hunt';
    if (tickets && tickets.shevr && tickets.closeSales) tickets.closeSales(room.session);   // SH+Evr: hook stops ticket sales on-ledger (idempotent if already K)
    room.phaseUntil = now + timings.huntMs;
    room.huntStartedAt = now;
    latePaid.clear(); payerWait.clear(); payerHold = null;   // t1328u: оплатившего нет на старте — вход охотником позже; пустой сектор/wipe ждут его
    for (const [a, t] of room.paid) if (liveSeat(t) && !room.peers.has(a)) { latePaid.set(a, { session: room.session }); log(`[hunt] оплативший ${short(a)} не в секторе на старте — войдёт охотником, когда вернётся (до конца охоты)`); }   // t1331u H2
    room.warned5 = false; room.lastClock = now;
    all({
      t: 'phase', phase: 'hunt', leftMs: timings.huntMs, session: room.session, pool: room.pool,
      treasures: treasureList(), bank: bankStatus(), rules: rules(),
      roles: [...room.peers.values()].map(p => ({ address: p.address, role: p.role })),
    });
    pushStats();
    log(`[hunt] СТАРТ охоты · ${timings.huntMs / 1000}с · охотников ${[...room.peers.values()].filter(p => p.role === 'hunter').length}`);
  }

  function startExtract(now, reason) {
    room.phase = 'extract';
    room.phaseUntil = now + timings.extractMs;
    room.lastClock = now;
    room.endReason = reason || 'timeout';
    const cleared = room.endReason === 'cleared';
    all({ t: 'phase', phase: 'extract', leftMs: timings.extractMs, session: room.session, warn: cleared ? 'cleared' : 'extract', reason: room.endReason });
    log(`[hunt] экстракт ${Math.round(timings.extractMs / 1000)} с — док/выгрузка; бой открыт, клад нельзя` + (cleared ? ' (весь клад собран)' : ''));
  }
  // t829u: весь клад карты собран → охота кончается досрочно: экстракт (выгрузка трюмов), затем тот же расчёт, что по времени
  const lootable = t => !t.local && t.coins > 0 && (!(tickets && tickets.live) || t.fromTickets || t.fromBank);
  const lootLeft = () => { let n = 0; for (const t of room.treasures.values()) if (lootable(t)) n++; return n; };
  const carrying = p => Math.max(Math.floor(p.held || 0), capCargo(p, p.cargo));
  function checkCleared(now) {
    if (!room.world || room.phase !== 'hunt' || lootLeft() > 0) return false;
    log('[hunt] ВЕСЬ КЛАД СОБРАН — охота окончена досрочно, экстракт и расчёт');
    startExtract(now == null ? Date.now() : now, 'cleared');
    checkClearedDone();
    return true;
  }
  // экстракт после «всё собрано»: никто из живых охотников уже не везёт трюм → расчёт сразу, не ждём 60 с
  function checkClearedDone() {
    if (!room.world || room.phase !== 'extract' || room.endReason !== 'cleared') return false;
    if (aliveHunters().some(p => carrying(p) > 0)) return false;
    endSession('cleared');
    return true;
  }

  function advance(now) {
    if ((room.phase === 'lobby' || room.phase === 'verify') && holdForPayer(now)) return;   // t1328u
    if (room.phase === 'lobby') {
      room.phase = 'verify'; room.phaseUntil = now + timings.verifyMs; room.lastClock = now;
      void refreshLedgerPool(true);   // к старту охоты — свежий баланс пула с леджера
      all({ t: 'phase', phase: 'verify', leftMs: timings.verifyMs, session: room.session });
      log(`[hunt] проверка допуска ${Math.round(timings.verifyMs / 1000)} с · продажа билетов закрыта`);
      if (hookIsV05() && tickets && tickets.live && typeof tickets.fundTreasure === 'function') {
        log('[hunt] t1905: close-sales at verify start (hook K blocks payments, so not earlier), then treasure B');
        void prepareHuntV05(now);
      }
      pushStats();
      return;
    }
    if (room.phase === 'verify') { beginHunt(now); return; }
    if (room.phase === 'hunt') { startExtract(now); return; }
    if (room.phase === 'extract') { endSession(room.endReason || 'timeout'); return; }
  }

  function broadcastClock(now, warn) {
    all({ t: 'clock', phase: room.phase, leftMs: leftMs(now), warn: warn || null, session: room.session, reason: room.phase === 'extract' ? (room.endReason || 'timeout') : null });
    room.lastClock = now;
  }

  function tick(now) {
    void refreshLedgerPool();
    now = now == null ? Date.now() : now;
    // t1193u: draining and no session running → held reservations (carried/next) can never start; refund once.
    if (!newHuntsOpen() && (room.phase == null || room.phase === 'idle') && (carriedPaid.size || room.paid.size || room.nextPaid.size || (seats && !seats.recovery && (seats.view().paidSeats || seats.view('next').paidSeats)))) drainRelease('maintenance');
    if (!room.world || !room.phase || room.phase === 'end' || room.phase === 'idle') return room.phase;
    // лобби/проверка: пул на леджере вырос (оплачен билет, пополнение) → доливаем клад; в охоте — нет (выданное ушло в трюмы)
    if ((room.phase === 'lobby' || room.phase === 'verify') && tickets && tickets.live) placeLedgerLoot('пополнение пула', false, Math.max(1, ticketPrice()));
    if (room.phase === 'hunt') {
      const left = room.phaseUntil - now;
      if (timings.huntMs > C.CLOCK_WARN_5_MS && left <= C.CLOCK_WARN_5_MS && left > 0 && !room.warned5) {
        room.warned5 = true; broadcastClock(now, '5m'); log('[hunt] до конца охоты 5 мин');
      }
    }
    if (now < room.phaseUntil && now - room.lastClock >= 15000) { broadcastClock(now, null); lastStats = ''; pushStats(); }
    // t833u: ожидание оборвавшихся истекло → отложенный wipe / «сектор пуст»
    if ((room.phase === 'hunt' || room.phase === 'extract') && room.parked.size && !parkedWaiting(now)) {
      if (!room.peers.size) { emptySector('empty'); return room.phase; }
      checkWipe(now);
      if (!room.world) return room.phase;
    }
    // t1331u H2: не вошедший оплативший ждётся до конца охоты/экстракта (без отложенного wipe через 60 с); latePaid — только учёт
    if (latePaid.size) for (const [a, r] of latePaid) if (r.session !== room.session || room.peers.has(a)) latePaid.delete(a);
    // t1331u H6: срок переподключения оборвавшегося охотника истёк — правило t833u (трюм → банк, парковка)
    if (room.phase === 'hunt' || room.phase === 'extract') {
      for (const p of [...room.peers.values()]) if (p._blip && p._blip <= now && room.peers.get(p.address) === p) { leave(p, false, false, { graceDone: true }); if (!room.world) return room.phase; }
    }
    let guard = 0;
    while (room.world && room.phase && room.phase !== 'end' && now >= room.phaseUntil && guard++ < 8) advance(now);
    return room.phase;
  }

  function clientMaySkip(msg) {
    if (process.env.SKIP_LOBBY === '0') return false;
    if (process.env.TICKET_REQUIRED === '1') return false;
    return !!(msg && msg.skipLobby);
  }

  // t1795: unused hunter pre-open (no QR, no paid seat, no hunter still in the room) is cancelled so an empty
  //   op-O session does not sit until the ledger deadline. A live QR watcher or a paid seat is left alone — the
  //   player may still pay from Xaman. goIdle / resetRoom still abandon the whole unused session as before.
  const UNUSED_PREOPEN_GRACE_MS = (v => Number.isFinite(v) && v >= 0 ? v : 180000)(Number(process.env.SHEVR_UNUSED_OPEN_GRACE_MS ?? 180000));
  let unusedPreopenTimer = null;
  function armUnusedPreopenWatch() {
    if (unusedPreopenTimer) clearTimeout(unusedPreopenTimer);
    unusedPreopenTimer = setTimeout(() => { unusedPreopenTimer = null; maybeAbandonUnusedPreopen('grace'); }, UNUSED_PREOPEN_GRACE_MS);
    if (unusedPreopenTimer.unref) unusedPreopenTimer.unref();
  }
  function maybeAbandonUnusedPreopen(why) {
    if (!tickets || !tickets.abandonIfUnused || !room.session || room.huntStartedAt || room.paid.size) return;
    if ([...room.peers.values()].some(p => p.intent === 'hunter')) return;
    if (tickets.abandonIfUnused(room.session)) {
      if (unusedPreopenTimer) { clearTimeout(unusedPreopenTimer); unusedPreopenTimer = null; }
      log(`[hunt] unused pre-opened session abandoned (${why})`);
    }
  }

  async function join(conn, msg) {
    if (maintClosed()) return rejectMaint(conn);   // t1193u
    inflight.joins++;
    try { return await joinInner(conn, msg); } finally { inflight.joins--; }
  }
  async function joinInner(conn, msg) {
    let address = String(msg.address || '').trim();
    let w; try { w = await ensureWorld(msg); } catch (e) { if (e && e.code === 'maintenance') return rejectMaint(conn); log('[hunt] ensureWorld ' + (e && e.message)); send(conn, { t: 'reject', reason: 'Карта Odin недоступна. Попробуйте позже.' }); return null; }   // t1301u M4: no upstream error text
    if (maintClosed()) return rejectMaint(conn);   // t1193u: recheck after await
    // t1795: hunter-intent pre-open (also when this join will return world-mismatch) so op O overlaps the map reload.
    //   Spectators do not open a session. ensureSession is deduplicated — mismatch + later join + ticket-request share one op O.
    if (maybePreOpenHuntSession(tickets, room.session, msg, log)) armUnusedPreopenWatch();
    // t1227u: browser world must be the room world (same pinned map bytes + same built layout). Before ANY registration.
    const pin = w && w.roomMap;
    if (!worldIdentityOk(pin, msg.world)) {
      const cw = msg.world && typeof msg.world === 'object' ? msg.world : null;
      log(`[hunt] world-mismatch ${short(String(address || '?'))}: client ${cw && typeof cw.mapId === 'string' ? cw.mapId.slice(0, 12) : '-'}/${cw && typeof cw.worldSig === 'string' ? cw.worldSig.slice(0, 16) : '-'} room ${pin.mapId.slice(0, 12)}/${pin.worldSig} · ${room.phase}`);
      send(conn, { t: 'reject', code: 'world-mismatch', mapId: pin.mapId, worldSig: pin.worldSig, seed: pin.seed, session: room.session, reason: 'Карта сектора обновилась — загружаем карту комнаты' });
      return null;
    }
    if (clientMaySkip(msg)) room.skipLobby = true;
    // Живые билеты: ворона НЕ выбирают из списка. Пока нет оплаты — гость (зритель); адрес ворона = Account
    // подписанного Payment (notePayment → claimRaven и для bound после SignIn). Адрес из клиента — только подсказка
    // для повторного входа уже оплатившего ворона этой сессии (или ?ticket=tx).
    const liveNow = !!(tickets && tickets.live);
    const hint = address;
    const hintTicket = liveNow && msg.ticket && msg.ticket.tx && tickets.lookup ? tickets.lookup(msg.ticket.tx) : null;
    const hintPaid = liveNow && !msg.spectate && C.isRaven(w, hint) && idOk(conn, hint) && (room.paid.has(hint) || (hintTicket && hintTicket.address === hint));   // t1301u H1: only the paying wallet's own live session
    const guest = liveNow && !hintPaid;
    if (guest) address = 'guest:' + (++guestN).toString(36) + Math.random().toString(36).slice(2, 8);
    if (!guest && !C.isRaven(w, address)) {
      const n = w.byAddr[address];
      const why = n ? `${short(address)} — ${C.TYPE_RU[n.type] || n.type}, не ворон` : `${short(address)} нет на карте Odin`;
      log(`[hunt] REJECT ${address || '(пусто)'}: ${why}`);
      send(conn, { t: 'reject', reason: 'Онлайн-охота только для аккаунтов-воронов: ' + why });
      return null;
    }
    if (!guest && room.dead.has(address)) {
      log(`[hunt] REJECT ${short(address)}: погиб в текущей сессии`);
      send(conn, { t: 'reject', code: 'session-dead', session: room.session, reason: 'Твой корабль уничтожен в этой сессии. Ждём следующую сессию — нужен новый билет.' });
      return null;
    }
    const nftWant = Math.max(0, Math.min(20, Math.floor(num(msg.nft) || 0)));
    // NFT-корпус: только после проверки владения в леджере (гость — обычный, проверка после оплаты в claimRaven)
    const hullV = guest ? { nft: 0, denied: 0 } : await verifyHull(address, nftWant);
    if (maintClosed()) return rejectMaint(conn);   // t1193u: recheck after await (before takeover/registration)
    // t1227u: the room world may have been replaced while verifyHull awaited (reloadWorld / reset). Registration below is
    // synchronous, so this is the last point to refuse a join whose checked world is no longer the published one.
    if (room.world !== w) { const cur = room.world && room.world.roomMap; log(`[hunt] world-changed ${short(String(address || '?'))} during join · ${room.phase}`);
      send(conn, { t: 'reject', code: 'world-mismatch', mapId: cur ? cur.mapId : null, worldSig: cur ? cur.worldSig : null, seed: cur ? cur.seed : null, session: room.session, reason: 'Карта сектора обновилась — загружаем карту комнаты' }); return null; }
    if (hullV.denied) log(`[hunt] HULL-DENY ${short(address)} корпус #${hullV.denied} при входе: ${hullV.why}${hullV.error ? ' (' + hullV.error + ')' : ''} → обычный`);
    else if (hullV.nft) log(`[hunt] HULL ${short(address)} → NFT #${hullV.nft} (${hullV.source || 'chain'}, вход)`);
    const old = room.peers.get(address);
    // t833u: старое соединение давно молчит (обрыв, сервер ещё не увидел close) — обычный уход с парковкой, не «второе окно»
    // t1331u H6: тот же браузер (resumeKey) или новый вход этого кошелька (sid) — переподключение: корабль, трюм, позиция, HP переходят новому сокету
    const reconnectProof = o => !!o && !msg.spectate && ((typeof msg.resumeKey === 'string' && !!msg.resumeKey && msg.resumeKey === o.resumeKey)
      || (!!authOk && msg.authAddress === address && idOk(conn, address) && typeof msg.sid === 'string' && !!msg.sid && o._authSid !== msg.sid && !!authOk(address, msg.sid)));
    const wasBlip = !!(old && old._blip);
    if (old && (room.phase === 'hunt' || room.phase === 'extract') && Date.now() - (old.lastSeen || 0) >= STALE_MS && !(old.role === 'hunter' && reconnectProof(old))) { log(`[hunt] ${short(address)} — старое соединение молчит, обрыв`); send(old, { t: 'kicked', reason: 'Переподключение: старое соединение закрыто' }); leave(old, true, false, { graceDone: true }); old.close && old.close(); }
    // t834u дыра 2: второе ЖИВОЕ окно того же ворона. Раньше старое уходило с noWipe: баланс не в долг, трюм не в банк,
    // билет лобби сгорал, новое окно — зритель с ◉0. Теперь: доказал, что это тот же игрок (ключ resumeKey из того же
    // браузера / tx оплаченного билета / заглушка без живых билетов) — состояние целиком переходит новому сокету
    // (роль, билет, баланс, трюм, HP, ремонт, позиция). Не доказал (живые билеты, знает только адрес) — старое окно
    // не трогаем, новому отказ: чужой не выкинет охотника.
    let handed = null;
    if (old && room.peers.get(address) === old) {
      const paidTx = (room.paid.get(address) || {}).tx;
      // t1301u H1: a ticket tx hash is public on the ledger — no longer proof (with authLive). Proof = resumeKey of that browser.
      // t1791 fix 2: same browser (cid) with the same LIVE sign-in (sid) as the old window — a second tab of this browser, even before
      //   its first welcome stored the resume key. The sid lives only in this browser's storage, so it is as strong as the key.
      const sameBrowser = !!(idOk(conn, address) && msg.authAddress === address && conn._cid && old._cid === conn._cid && typeof msg.sid === 'string' && msg.sid && old._authSid === msg.sid && liveSid1791(address, msg.sid));
      const proof = !liveNow || (typeof msg.resumeKey === 'string' && msg.resumeKey && msg.resumeKey === old.resumeKey) || sameBrowser || (!authLive && !!(paidTx && msg.ticket && msg.ticket.tx === paidTx));
      const viaSign = !proof && typeof msg.takeOver === 'string' && !!takeOverOk && !!takeOverOk(address, msg.takeOver);   // t1018u: свежий Xaman SignIn тем же адресом
      // t1022u: у нового окна текущий sid входа этого кошелька, у старого — погашенный (или другой) → новое устройство владеет кораблём
      const viaSid = !proof && !viaSign && !!authOk && msg.authAddress === address && idOk(conn, address) && typeof msg.sid === 'string' && !!msg.sid && old._authSid !== msg.sid && !!authOk(address, msg.sid);
      if (!proof && !viaSign && !viaSid) {
        log(`[hunt] DUP-DENY ${short(address)}: второе окно без ключа/билета — старое остаётся`);
        send(conn, { t: 'reject', code: 'dup', takeOver: !!takeOverOk, session: room.session, reason: 'Этот ворон уже в секторе в другом окне. Продолжи там или открой игру в том же браузере — окно перехватит корабль.' });
        return null;
      }
      if (viaSid) log(`[hunt] TAKEOVER-SID ${short(address)}: текущий вход Xaman на этом устройстве — старое выбито`);
      if (viaSign) log(`[hunt] TAKEOVER-SIGNIN ${short(address)}: подпись Xaman — старое устройство выбито`);
      const stale = wasBlip || Date.now() - (old.lastSeen || 0) >= STALE_MS;
      handed = takeOver(old, viaSign || viaSid ? 'Ворон продолжил на другом устройстве (вход Xaman) — корабль, трюм и баланс перешли туда' : 'Этот ворон продолжил в другом окне — корабль, трюм и баланс перешли туда');
      if (stale && (room.phase === 'hunt' || room.phase === 'extract') && handed.role === 'hunter') { handed.reconnect = true; log(`[hunt] ПЕРЕПОДКЛЮЧЕНИЕ ${short(address)} после обрыва — тот же охотник (трюм ◉${Math.max(handed.held, handed.cargo)}, hp ${handed.hp})`); }   // t1331u H6
    }
    if (!room.world || room.world !== w) return join(conn, msg);   // старый ушёл последним и сектор сброшен — вход заново
    const live = !!(tickets && tickets.live);
    const taken = (ticket) => {
      if (live && ticket && ticket.tx && tickets.lookup) {
        const rec = tickets.lookup(ticket.tx);
        if (rec && rec.address === address && !rec.refunded) return rec;
      }
      return ticket || { stub: true };
    };
    const gate = (ticket) => {
      if(!room.paid.has(address)&&capacity('ticket',address).full)return 'Сектор заполнен';
      if (!live) return ticketGate({ address, ticket: ticket || null, session: room.session });
      const t = ticket && ticket.tx && tickets.lookup ? tickets.lookup(ticket.tx) : null;
      if(seats&&t){const d=seats.lookup(t.tx)||seats.claim(t);if(d.status!=='accepted'||d.round!==seats.view().round)return 'Билет не принят в эту охоту';}
      if (!t || t.refunded) return 'Нужен билет Xaman: оплати XAH на пул и дождись проверки';
      if (t.address !== address) return 'Платёж подписан другим аккаунтом';
      if (t.kind === 'next'&&(!seats||t.seatRound!==seats.view().round)) return 'Это билет на следующую сессию, не на текущую';
      if (!(seats&&t.seatRound?t.seatRound===seats.view().round:sessionOpen(t.session))) return 'Платёж от другой сессии';
      return true;
    };
    const denyTicket = (g) => { send(conn, { t: 'reject', code: 'ticket', session: room.session, reason: typeof g === 'string' ? g : 'Нужен билет на сессию' }); return null; };
    let role = 'spectator';
    let needTicket = false;
    const openPay = payWindowOpen();
    const drainNow = !newHuntsOpen();   // t1193u: draining — only already-paid/resume/handover keep their role; others watch
    if (openPay) {
      if (msg.spectate) role = 'spectator';
      else if (room.paid.has(address)) { role = 'pending'; room.tickets.set(address, room.paid.get(address)); }
      else if (drainNow) role = 'spectator';
      else {
        const g = gate(msg.ticket || null);
        if (g !== true) { if (live) { role = 'spectator'; needTicket = true; } else return denyTicket(g); }
        else {
          const ticket = taken(msg.ticket || null);
          room.paid.set(address, ticket); room.tickets.set(address, ticket); role = 'pending';
        }
      }
    } else if (room.skipLobby && !msg.spectate) {
      if (!room.paid.has(address) && drainNow) role = 'spectator';
      else if (!room.paid.has(address)) {
        const g = gate(msg.ticket || null);
        if (g !== true) { if (live) { role = 'spectator'; needTicket = true; } else return denyTicket(g); }
        else {
          const ticket = taken(msg.ticket || null);
          room.paid.set(address, ticket); room.tickets.set(address, ticket);
          role = 'hunter';
        }
      } else role = 'hunter';
    } else {
      role = 'spectator';
      if (!drainNow && !live && (msg.payNext || (msg.ticket && msg.ticket.tx))) {
        const ticket = msg.ticket || { stub: true };
        const g = ticketGate({ address, ticket, session: room.session });
        if (g === true) room.nextPaid.set(address, ticket);
      }
    }
    // t833u дыра 1: возврат оплаченного охотника после обрыва / закрытой вкладки (ключ resumeKey из welcome)
    let resumed = null;
    { const pk = !guest && !msg.spectate && room.parked.get(address);
      const keyOk = typeof msg.resumeKey === 'string' && msg.resumeKey === pk?.key;
      // t1791 fix 3: another device/browser without the old resume key — proof is a LIVE Xaman session of this wallet (the paid
      //   sign-in on the new device: a NEW sid, not the parked one). Only inside the RESUME_GRACE_MS window after parking; the hold stays lost (t1676, unchanged).
      const sidOk = !keyOk && !!pk && pk.until > Date.now() && !!pk.sid && msg.sid !== pk.sid && msg.authAddress === address && idOk(conn, address) && liveSid1791(address, msg.sid);
      if (pk && (room.phase === 'hunt' || room.phase === 'extract') && room.paid.has(address) && !room.dead.has(address) && (keyOk || sidOk)) {
        if (sidOk) log(`[hunt] ВОЗВРАТ-SID ${short(address)}: новый вход этого кошелька, без ключа старого окна (t1791)`);
        resumed = pk; room.parked.delete(address); role = 'hunter'; needTicket = false;
      } }
    if (handed) {   // t834u: билет (paid) не тронут — в лобби роль pending выше; в охоте продолжаем той же ролью
      if (handed.role === 'hunter' && (room.phase === 'hunt' || room.phase === 'extract') && room.paid.has(address)) { role = 'hunter'; needTicket = false; }
      else if (handed.role === 'pending' && room.paid.has(address)) { role = 'pending'; needTicket = false; }
    }
    // t1328u: оплатил (билет допущен в эту охоту), но не был в секторе на старте и не парковался (оплата пришла, пока он был в Xaman) —
    // входит ОХОТНИКОМ без resumeKey: полный корпус, у своего дока, как на beginHunt. Явный зритель, погибший, припаркованный — как раньше.
    let lateAdmit = false;
    if (!resumed && !handed && !guest && !msg.spectate && role === 'spectator' && liveNow && (room.phase === 'hunt' || room.phase === 'extract')) {
      const held = room.paid.get(address);
      if (liveSeat(held) && held.admitted && !held.refunded && !room.dead.has(address) && !room.parked.has(address)) { role = 'hunter'; needTicket = false; lateAdmit = true; }
    }
    const nft0 = hullV.nft || 0;
    // t1097u: гость/зритель — spawn у дока SignIn (authAddress), не у DEFAULT_HOME/MAG из hint клиента
    const authHint = authLive ? (verOf(conn) || '') : (typeof msg.authAddress === 'string' ? msg.authAddress.trim() : '');
    const guestDock = guest
      ? (C.isRaven(w, authHint) ? authHint : (C.isRaven(w, hint) ? hint : null))
      : null;
    const node = guest ? (guestDock ? w.byAddr[guestDock] : w.eye || w.ravens[0]) : w.byAddr[address], maxHp = hullMaxFor(address, nft0);
    const p = Object.assign(conn, {
      // t1301u H2: the shown name is server data — the verified wallet's profile name (or its map name); never client-sent markup/name
      ...(() => { const nick = authLive && profileNameOf ? profNick(guest ? verOf(conn) : address) : cleanNick(msg.nick); return { nick, name: nick || (guest ? null : (cleanNick(String(node.name || '')) || null)) }; })(),
      address, guest, nft: nft0, nftWant, cid: ++cidN,
      ...spawnPosition(C,node), yaw: 0, pitch: 0,
      hp: maxHp, max: maxHp, cargo: 0, held: 0, balance: 0, looted: 0, repairUsed: false,
      role, intent: msg.spectate ? 'spectator' : 'hunter', alive: false, banked: false, sessionDead: false, hpLock: 0, repairLock: 0,
      hits: bucket(HITS_PER_SEC, monotonic()), fires: bucket(FIRES_PER_SEC, monotonic()), gfires: bucket(GUARD_FIRES_PER_SEC, monotonic()), joined: true,
      lastSeen: Date.now(), resumeKey: Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2),
    });
    p.firePlat = 'mouse';
    try {
      const who = (authLive ? verOf(conn) : (p._authAddr || address));
      const plat = typeof sessionPlat === 'function' && p._authSid ? sessionPlat(who, p._authSid) : null;
      if (plat) p.firePlat = firePlatFromDevice(plat.device);
    } catch {}
    if (resumed) {
      p.balance = Math.max(0, Math.floor(room.owed.get(address) || 0)); room.owed.delete(address);
      p.hp = resumed.hp > 0 ? Math.min(p.max, resumed.hp) : p.max; p.repairUsed = !!resumed.repairUsed; p.looted = resumed.looted || 0;
      p.resumed = { cargoBanked: resumed.cargoBanked || 0, balance: p.balance, hp: p.hp };
    }
    if (handed) {
      Object.assign(p, { x: handed.x, y: handed.y, z: handed.z, yaw: handed.yaw, pitch: handed.pitch,
        hp: Math.max(0, Math.min(p.max, handed.hp)), cargo: handed.cargo, held: handed.held, balance: handed.balance, looted: handed.looted,
        repairUsed: handed.repairUsed, alive: p.role === 'hunter' && handed.alive, banked: handed.banked, roamKills: handed.roamKills, guardKills: handed.guardKills,
        hpLock: handed.hpLock, repairLock: handed.repairLock });
      if (!msg.nick && handed.nick) { p.nick = handed.nick; p.name = handed.name; }
      p.handover = { cargo: p.cargo || 0, balance: p.balance || 0, hp: p.hp, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, role: p.role, reconnect: !!handed.reconnect };
    }
    newAuthority(p,monotonic());
    p.authority.onEvent=event=>integrity({...event,address:p.guest?null:p.address,sessionRef:'conn-'+p.authority.ref,round:room.session,timestamp:new Date().toISOString()});
    p.alive = p.role === 'hunter' && !p.sessionDead && p.hp>0 && (room.phase==='hunt'||room.phase==='extract');
    room.peers.set(address, p);
    if (lateAdmit) { latePaid.delete(address); resetMotion(p); lbSession(p); log(`[hunt] ${short(address)} оплатил до старта, вернулся из Xaman в ${room.phase} — допущен охотником`); }   // t1328u
    if (p.role === 'pending' && room.paid.has(address)) payerBack(Date.now());   // t1328u
    // t1079u: первый билет в idle вооружает лобби; skipLobby + билет → сразу охота
    if (room.paid.has(address) && (room.phase === 'idle' || room.phase == null)) armLobby('join-ticket');
    if (room.skipLobby && room.paid.has(address) && (room.phase === 'lobby' || room.phase === 'verify')) beginHunt(Date.now());
    if (!p.joined || !room.world) return p;
    try { audit('join', { address, authAddress: p._authAddr || null, sid: p._authSid || null, cid: p._cid || null, ip: p._ip || null, role: p.role, guest: !!guest, phase: room.phase, session: room.session, resumed: !!resumed, online: room.peers.size }); } catch (_) {}   // t1028u
    log(`[hunt] JOIN ${address}${guest ? ' (гость, ворон по оплате)' : ''}${p.name ? ' (' + p.name + ')' : ''} · ${p.role} · ${room.phase} · онлайн ${room.peers.size}` + (resumed ? ` · ВОЗВРАТ охотника (баланс ◉${p.balance}, hp ${p.hp})` : '') + (handed ? ` · ПЕРЕХВАТ из другого окна (баланс ◉${p.balance}, трюм ◉${p.cargo || 0}, hp ${p.hp})` : ''));
    send(p, { ...welcomeMsg(p, needTicket), resumed: p.resumed || null, handover: p.handover || null });
    p.resumed = null; p.handover = null;
    if (hullV.denied) send(p, { t: 'hull', nft: 0, max: p.max, hp: p.hp, denied: hullV.denied, why: hullV.why, reason: hullDeniedRu(hullV), owned: hullV.owned || null });
    all({ t: 'peer', ...pub(p), joined: true }, p);
    lastStats = JSON.stringify(sessionStats()); all({ t: 'stats', ...sessionStats() }, p);
    return p;
  }

  // t834u дыра 2: снять старое окно БЕЗ последствий ухода (нет leave/noWipe): билет, трюм (held), баланс — снимок
  // переходит новому сокету того же ворона. Сектор не пустеет (новый сразу встаёт на место), «gone» другим не шлём.
  function takeOver(old, reason) {
    const snap = { role: old.role, intent: old.intent, x: old.x, y: old.y, z: old.z, yaw: old.yaw || 0, pitch: old.pitch || 0,
      hp: old.hp, max: old.max, cargo: old.cargo || 0, held: old.held || 0, balance: old.balance || 0, looted: old.looted || 0,
      repairUsed: !!old.repairUsed, alive: !!old.alive, banked: !!old.banked, roamKills: old.roamKills || 0, guardKills: old.guardKills || 0,
      hpLock: old.hpLock || 0, repairLock: old.repairLock || 0, nick: old.nick || null, name: old.name || null };
    log(`[hunt] ПЕРЕХВАТ ${short(old.address)}: второе окно — ${snap.role}, баланс ◉${snap.balance}, трюм ◉${Math.max(snap.held, snap.cargo)} → новому окну`);
    send(old, { t: 'kicked', handover: true, reason });
    if (room.peers.get(old.address) === old) room.peers.delete(old.address);
    old.joined = false;
    old.close && old.close();
    return snap;
  }
  function settleOwed(reason, opts = {}) {
    // выплата выгруженного баланса ушедшим до конца сессии (хук / Payment с пула)
    // t1813: emptySector must pass { final: true } so the hook gets one batch op R (or auto-C if no seats).
    let payouts = [];
    for (const [address, balance] of room.owed) if (balance > 0) payouts.push({ address, balance });
    room.owed = new Map();
    if (tickets && tickets.live && tickets.planPayouts) payouts = tickets.planPayouts(payouts);
    const final = !!opts.final;
    if (!payouts.length && !(final && tickets && tickets.shevr)) return payouts;
    try { ops('payout-plan', { reason, session: room.session, live: !!(tickets && tickets.live), final, rows: payouts.map(r => ({ address: r.address, balance: r.balance ?? null, drops: r.drops ?? null })) }); } catch (_) {}   // t1037u
    if (payouts.length) log(`[hunt] выплата ушедшим (${reason}): ` + payouts.map(r => short(r.address) + ' ◉' + (r.balance || r.drops || '?')).join(', '));
    else if (final) log(`[hunt] финальный расчёт (${reason}): выплат нет, закрываю сессию хука`);
    if (tickets && tickets.live && tickets.payoutAll) {
      const sid = room.session;
      void Promise.resolve(tickets.payoutAll(payouts, sid, final ? { final: true } : undefined)).then(rows => {
        log('[xahau] выплаты ушедшим: ' + (rows || []).map(r => short(r.address) + (r.txid ? ' ' + r.txid : ' fail')).join(', '));
        // t1907: after the previous hunt is settled, pre-open the current idle session so the next QR is not waiting on op O.
        try { maybePreOpenHuntSession(tickets, room.session, { spectate: false }, log); } catch (e) { log('[hunt] shevr pre-open after settle ' + ((e && e.message) || e)); }
      }).catch(e => log('[xahau] payout-owed ' + (e && e.message)));
    }
    return payouts;
  }
  // opts.final — сознательный конец сессии в доке (t833u дыра 4): сектор не ждёт этого охотника
  function leave(p, silent, noWipe, opts = {}) {
    if (!p || !p.joined || room.peers.get(p.address) !== p) return;
    const phase = room.phase;
    if (p._blip && !opts.graceDone) return;   // t1331u H6: уже ждём переподключения (второй close того же сокета)
    // t1331u H6: обрыв/фон/plain leave живого охотника посреди охоты — не сразу в банк: корабль остаётся в секторе (его видно и можно сбить),
    // трюм, позиция, HP целы RECONNECT_GRACE_MS. Явный выход (док final / меню cancel) — без ожидания, как раньше.
    if (!noWipe && !opts.final && !opts.cancel && !opts.graceDone && reconnectGraceMs > 0 && (phase === 'hunt' || phase === 'extract') && p.role === 'hunter' && !p.sessionDead && !p.dead && p.alive) {
      p._blip = Date.now() + reconnectGraceMs; p.lastSeen = 0;
      log(`[hunt] ОБРЫВ охотника ${short(p.address)} — ждём переподключения ${Math.round(reconnectGraceMs / 1000)} с (трюм ◉${carrying(p)}, позиция и HP держим)`);
      try { audit('blip', { address: p.address, sid: p._authSid || null, cid: p._cid || null, role: p.role, phase, session: room.session, graceMs: reconnectGraceMs, online: room.peers.size }); } catch (_) {}
      return;
    }
    if (opts.graceDone) p._blip = 0;
    // t833u дыры 1/3: живой оплаченный охотник ушёл посреди охоты — трюм → банк (как гибель), парковка для возврата
    if (!noWipe && (phase === 'hunt' || phase === 'extract') && p.role === 'hunter' && !p.sessionDead && !p.dead) {
      const c = carrying(p); p.cargo = 0; p.held = 0; p.alive = false;
      if (c) { markHeld(p, true); bankDeposit(c, 'уход ' + short(p.address)); lbAdd(p, 'lost', c); }   // t1626u

      const now = Date.now();
      room.parked.set(p.address, { key: p.resumeKey, sid: p._authSid || null, hp: p.hp, max: p.max, repairUsed: !!p.repairUsed, looted: p.looted || 0, cargoBanked: c, at: now, until: opts.final ? 0 : now + RESUME_GRACE_MS });
      log(`[hunt] УХОД охотника ${short(p.address)}${opts.final ? ' (выход в доке)' : ''}: трюм ◉${c} → банк, баланс ◉${Math.floor(p.balance || 0)} → долг, возврат по ключу`);
    }
    const held = room.paid.get(p.address);
    // t1328u: обрыв WS / фон вкладки (переход в Xaman) до старта не снимает оплаченное место и не возвращает билет; снимает только явный отказ (opts.cancel)
    const keepSeat = !noWipe && !opts.cancel && (phase === 'lobby' || phase === 'verify' || phase === 'idle') && liveSeat(held) && !held.admitted;
    const whyRefund = refundDecision({ phase, admitted: !!(held && held.admitted), holdingForNext: false });
    if (!noWipe && !keepSeat && whyRefund === 'left-before-start' && held && tickets && tickets.live && held.tx && !held.stub) refundReceipt(held,whyRefund,p);
    // любой уход во время охоты/экстракта: выгруженный баланс → owed → выплата в конце сессии (или сразу, если сектор опустел)
    if (!noWipe && (phase === 'hunt' || phase === 'extract') && (p.balance || 0) > 0) room.owed.set(p.address, Math.floor(p.balance));
    flushCombat(p, 'leave');
    room.peers.delete(p.address); p.joined = false;
    if (!keepSeat && (phase === 'lobby' || phase === 'verify' || phase === 'idle')) { room.paid.delete(p.address); room.tickets.delete(p.address); }
    if (keepSeat) log(`[hunt] ${short(p.address)} оборвался в ${phase} (Xaman/фон) — оплаченное место держим, ждём возврата`);   // t1328u
    try { audit('leave', { address: p.address, sid: p._authSid || null, cid: p._cid || null, ip: p._ip || null, role: p.role, phase, session: room.session, noWipe: !!noWipe, online: room.peers.size }); } catch (_) {}   // t1028u
    if (!silent) log(`[hunt] LEAVE ${p.address} · онлайн ${room.peers.size}`);
    all({ t: 'gone', address: p.address });
    if (!room.peers.size) {
      if (noWipe) { log('[hunt] дубль последнего охотника — сектор держим'); return; }
      if (holdingEmpty()) { log(`[hunt] сектор пуст, но ждём возврата оборвавшихся до ${Math.round(RESUME_GRACE_MS / 1000)} с`); return; }   // t833u
      // t1096u: idle пуст — мир/сид/клады держим, чтобы следующий зритель не ждал ensureWorld (~0.7с starmap)
      if (phase === 'idle') {
        carryNext();
        log('[hunt] idle пуст — мир держим для следующего зрителя');
        maybeAbandonUnusedPreopen('idle-empty');
        pushStats();
        return;
      }
      if((seats||keepSeat)&&(phase==='lobby'||phase==='verify')&&room.paid.size){pushStats();return;}   // t1328u: keepSeat — та же бронь без журнала мест // paid but not entered is a reservation, not an empty round
      if (phase === 'lobby' || phase === 'verify') carryNext();
      emptySector('empty'); return;
    }
    // t1079u: в лобби/проверке ушёл последний оплативший — обратно в idle, таймер гасим
    if (!noWipe && (phase === 'lobby' || phase === 'verify') && !room.paid.size) { goIdle('no-hunters'); return; }
    if (!noWipe) checkWipe();
    pushStats();
  }
  // последний ушёл (или истекло ожидание оборвавшихся) — t831u: остаток кладов → банк, долги ушедшим выплатить, сброс
  function emptySector(reason) {
    if (room.phase === 'hunt' || room.phase === 'extract') {
      // t1635u: record the round map before sweep/reset (endSession already does this on timeout/wipe;
      // last hunter leaving via dock previously skipped it, so no session-maps.json was written)
      try { if (sessionMaps && (room.huntStartedAt || (room.paid && room.paid.size) || (room.hunterStats && room.hunterStats.size))) sessionMaps.record(sessionMaps.snapshotFromRoom(room, { reason, now: Date.now(), profileNameOf })); } catch (e) { log('[sessmap] ' + (e && e.message)); }
      try { audit('session-end', { session: room.session, reason, peers: [...room.peers.keys()] }); } catch (_) {}
      const sw = sweepTreasures(reason);
      log(`[hunt] СЕКТОР ПУСТ: клады ◉${sw.left} с ${sw.stars} звёзд → банк`);
      settleOwed(reason, { final: true });   // t1813: last hunter left after a hunt — same final op R as endSession
    }
    resetRoom(); log('[hunt] сектор пуст — следующий вход создаст новую вселенную');
  }
  const aliveHunters = () => [...room.peers.values()].filter(p => p.role === 'hunter' && !p.sessionDead);
  function markDead(p, why) {
    if (p.sessionDead) return;
    p.sessionDead = true; p.alive = false; p.dead = true; p.role = 'spectator'; p.hp = 0; room.dead.add(p.address);
    log(`[hunt] ВЫБЫЛ ${short(p.address)} (${why}) до следующей сессии · живых охотников ${aliveHunters().length}`);
    send(p, { t: 'locked', session: room.session, role: 'spectator', spectatorSpeed: C.SPECTATOR_SPEED, reason: 'Корабль уничтожен — зритель до следующей сессии, нужен новый билет' });
    all({ t: 'peer', ...pub(p) });
    checkWipe();
    pushStats();
  }
  function checkWipe(now) {
    if (room.world && room.peers.size && (room.phase === 'hunt' || room.phase === 'extract') && !aliveHunters().length && !parkedWaiting(now)) { endSession('wipe'); return; }   // t833u: оборвавшегося ждём
    checkClearedDone();   // t829u: последний с трюмом погиб/ушёл в экстракте «всё собрано» — расчёт сразу
  }
  // остаток кладов карты → банк. LIVE: только обеспеченные клады (билеты / выпуск банка); голые клады мира не оплачены и сгорают
  function sweepTreasures(reason) {
    let left = 0, stars = 0;
    if (!room.world) return { left, stars, mapBanked: 0 };
    const liveEnd = !!(tickets && tickets.live);
    for (const t of room.treasures.values()) if (!t.local && t.coins > 0) { if (!liveEnd || t.fromTickets || t.fromBank) { left += t.coins; stars++; } t.coins = 0; t.guards = 0; }
    const mapBanked = left && bank ? bank.carry(left, room.ledger, 'остаток кладов, сессия ' + reason) : 0;
    return { left, stars, mapBanked };
  }
  async function publishNextIdleAfterEnd() {
    // t1926: after payout R, publish the next idle map and pre-open the hook session (same as t1907 settleOwed),
    // so Buy ticket can fetch /api/hunt-map and join without a world-mismatch reload. 180 s unused-open grace stays.
    try {
      await ensureWorld({ mode: 'active', seed: C.randomSeed() });
      if (maybePreOpenHuntSession(tickets, room.session, { spectate: false }, log)) armUnusedPreopenWatch();
      log('[hunt] t1926: next idle map published, session ' + (room.session || '—'));
    } catch (e) {
      log('[hunt] t1926 post-end world/pre-open ' + ((e && e.message) || e));
    }
  }
  function endSession(reason = 'wipe') {
    if (!room.world) return null;
    if (reason === 'timeout' || reason === 'cleared') { for (const p of room.peers.values()) markHeld(p, true); }   // t1626u: remaining hold → bank
    try { if (sessionMaps && (room.huntStartedAt || (room.paid && room.paid.size) || (room.hunterStats && room.hunterStats.size))) sessionMaps.record(sessionMaps.snapshotFromRoom(room, { reason, now: Date.now(), profileNameOf })); } catch (e) { log('[sessmap] ' + (e && e.message)); }
    try { audit('session-end', { session: room.session, reason, peers: [...room.peers.keys()] }); } catch (_) {}   // t1028u
    try { for (const p of room.peers.values()) flushCombat(p, 'session-end'); } catch (_) {}
    let cargoBanked = 0;
    const { left, stars, mapBanked } = sweepTreasures(reason);
    if (reason === 'timeout' || reason === 'cleared') {   // t829u: «весь клад собран» — тот же расчёт, что по времени
      let hold = 0;
      for (const p of room.peers.values()) {
        const c = capCargo(p, p.cargo);
        p.cargo = 0; p.held = 0;
        if (c) { hold += c; lbAdd(p, 'lost', c); }
      }
      cargoBanked = hold;
      if (hold && bank) bank.deposit(hold, 'трюм не выгружен, ' + reason);
    }
    let payouts = [];
    for (const p of room.peers.values()) if ((p.balance || 0) > 0) payouts.push({ address: p.address, balance: p.balance });
    for (const [address, balance] of room.owed) if (balance > 0 && !payouts.some(r => r.address === address)) payouts.push({ address, balance });
    if (tickets && tickets.live && tickets.planPayouts) payouts = tickets.planPayouts(payouts);
    const sessionId = room.session;
    carryNext();
    const msg = { t: 'session-end', reason, banked: mapBanked, cargoBanked, stars, payouts, session: sessionId, bank: bankStatus(), settlement: tickets && tickets.live ? (tickets.mode || 'payment') : 'stub' };
    log(`[hunt] СЕССИЯ ОКОНЧЕНА (${reason}): клады ◉${left} с ${stars} звёзд → банк` + (cargoBanked ? `, трюмы ◉${cargoBanked} → банк` : '') + (payouts.length ? `, к выплате ${payouts.length}` + (tickets && tickets.live ? ' (test XAH)' : ' (заглушка)') : ''));
    const ps = [...room.peers.values()];
    payoutClients.set(sessionId, ps);
    if (tickets && tickets.live && tickets.payoutAll && (payouts.length || tickets.shevr)) {
      void Promise.resolve(tickets.payoutAll(payouts, sessionId, { final: true })).then(rows => {
        log('[xahau] выплаты: ' + (rows || []).map(r => short(r.address) + (r.txid ? ' ' + r.txid : ' fail')).join(', '));
        for (const peer of ps) send(peer, { t: 'payout', session: sessionId, payouts: rows });
        void refreshLedgerPool(true);
        void publishNextIdleAfterEnd();
      }).catch(e => {
        log('[xahau] payout ' + (e && e.message));
        void publishNextIdleAfterEnd();
      });
    } else {
      void publishNextIdleAfterEnd();
    }
    // t1926: drop the ended hunt's pin so /api/hunt-map does not serve it as the next lobby map.
    try { invalidatePin(); } catch (_) {}
    room.peers.clear(); resetRoom();
    for (const p of ps) { send(p, msg); p.joined = false; }
    return msg;
  }
  // t1227u: same predicate as ensureWorld's reuse — the world a joining browser will actually get
  function roomWorldKept() { return shouldKeepPublishedWorld({ hasWorld: !!room.world, peerCount: room.peers.size, phase: room.phase, paidCount: room.paid.size, holdingEmpty: holdingEmpty() }); }   // t1800
  // t1875: always publish a map for lobby boot (current world, else the last pin).
  // ensureWorld still rebuilds when shouldKeepPublishedWorld is false.
  function roomMap() {
    if (room.world && room.world.roomMap) return room.world.roomMap;
    if (lastPin && lastPin.pin) return lastPin.pin;
    return null;
  }
  // t1791 fix 3: own parked hunter, still inside RESUME_GRACE_MS, not dead, ticket held — resumable by the wallet's live session
  function liveSid1791(a, sid) {   // t1791: a LIVE Xaman session of this wallet (strict authLive; else the single-session check)
    if (typeof sid !== 'string' || !sid || sid.startsWith('ended-')) return false;
    return authLive ? !!authLive(a, sid) : (!!authOk && !!authOk(a, sid));
  }
  const parkedSidOk = (a, sid) => { const r = room.parked.get(a); return !!(r && !!r.sid && sid !== r.sid && r.until > Date.now() && room.paid.has(a) && !room.dead.has(a) && !room.peers.has(a)); };
  function info(q = {}) {
    // t833u: ?resume=<ключ> — можно ли вернуться охотником (ключ знает только сам игрок)
    const pk = q && typeof q.resume === 'string' && q.resume ? [...room.parked.entries()].find(([, r]) => r.key === q.resume) : null;
    const bk = !pk && q && typeof q.resume === 'string' && q.resume ? [...room.peers.values()].find(p => p._blip && p.resumeKey === q.resume) : null;   // t1331u H6: перезагрузка во время обрыва
    const resumable = !!((pk && (room.phase === 'hunt' || room.phase === 'extract') && room.paid.has(pk[0]) && !room.dead.has(pk[0])) || (bk && room.paid.has(bk.address) && !room.dead.has(bk.address)));
    // t1331u H1/H3: только про САМОГО вызывающего, по живой сессии Xaman (address + x-hunt-sid): чужие места не раскрываем
    const qa = q && typeof q.address === 'string' ? q.address.trim() : '', qsid = q && typeof q.sid === 'string' ? q.sid : '';
    const mine = qa && qsid && (authLive ? !!authLive(qa, qsid) : (!!authOk && !!authOk(qa, qsid))) ? qa : null;
    const mineHeld = mine ? room.paid.get(mine) : null, liveHunt = room.phase === 'hunt' || room.phase === 'extract';
    const own = !mine ? {} : {
      paidHunter: !!(liveHunt && (!room.peers.has(mine) || !!room.peers.get(mine)._blip) && latePayerOk(mine, mineHeld)),   // H6: свой оборвавшийся корабль — тоже путь охотника (перехват по ключу/sid)
      paidSeat: !!(!liveHunt && mineHeld && liveSeat(mineHeld) && !mineHeld.admitted && !mineHeld.refunded),
      ...(liveHunt && parkedSidOk(mine, qsid) ? { resumable: true } : {}),   // t1791 fix 3: own parked hunter — back as hunter on this device by its live session
    };
    const hunters = [...room.peers.values()].filter(p => p.role === 'hunter').length;
    const spectators = [...room.peers.values()].filter(p => p.role === 'spectator' || p.role === 'pending').length;
    const clock = {capacity:capacity(),nextCapacity:capacity('next'),seatLimit:16, phase: room.phase, leftMs: leftMs(), session: room.session, pool: room.pool, hunters, spectators, stats: sessionStats() };
    if (roomWorldKept()) return { seed: room.seed, ledger: room.ledger, mode: room.mode, mapId: room.world.roomMap?.mapId || null, worldSig: room.world.roomMap?.worldSig || null, online: room.peers.size, bank: bankStatus(), ...clock, resumable, ...own, maintenance: maintView() };
    let gapStats = null; try { const st = sessionStats(); if (st && st.bankSource === 'ledger' && st.bank != null) gapStats = { session: null, phase: null, bank: st.bank, bankUnit: st.bankUnit, bankSource: st.bankSource, paid: 0, online: 0, placed: st.placed, placedCount: st.placedCount, nextHunt: st.nextHunt, nextHuntPool: st.nextHuntPool, hookV05: st.hookV05 }; } catch (_) {}   // t1403u (staged): ledger pool between sessions so the lobby badge counts right after payouts; t1414u: also placed / nextHunt
    return { seed: C.randomSeed(), ledger: null, mode: null, online: 0, hunters: 0, spectators: 0, bank: bankStatus(), phase: null, leftMs: 0, maintenance: maintView(), ...(gapStats ? { stats: gapStats } : {}) };
  }

  const safe = (p) => !!C.safeFor(room.world, p, p.address, C.SAFE_RADIUS);

  // rec приходит ТОЛЬКО из desk.pull: Xaman signed + tx validated в леджере + сумма/пул/аккаунт/DestinationTag сессии (мемо нет).
  // Адрес ворона в комнате = Account платежа (rec.payer). Возврат и выплата идут только на него (desk.payerOf).
  // Сам SignRequest (offer) ничего не даёт. Повторный опрос того же tx — без повторного ticket-ok и без ложного возврата.
  // отказ по открытому билету: деньги назад (если уже ушли), игроку — причина и «Оплатить снова»
  function rejectPayer(who, rec, why, reason) {
    if(tickets&&rec?.tx&&!rec.refunded)refundReceipt(rec,why,who);
    log(`[xahau] ${short(rec && (rec.payer || rec.address) || '?')} — ${reason}${rec && rec.tx ? ' · возврат' : ''}`);
    if (who) send(who, { t: 'ticket-rejected', why, reason, payer: rec && (rec.payer || rec.address), uuid: rec && rec.uuid, kind: rec && rec.kind === 'next' ? 'next' : 'ticket', canRetry: payWindowOpen() || (rec && rec.kind === 'next') });
  }
  // гость (или чужой адрес) оплатил открытый билет → это соединение становится вороном-подписантом
  function claimRaven(who, rec) {
    const a = rec.address;
    if (who.address === a) return true;
    if (!room.world || !C.isRaven(room.world, a)) { rejectPayer(who, rec, 'not-raven', NOT_RAVEN_RU); return false; }
    if (room.dead.has(a)) { rejectPayer(who, rec, 'session-dead', 'Ворон этого аккаунта уже погиб в этой сессии — вход до следующей'); return false; }
    const held = room.paid.get(a);
    if (held && held.tx && held.tx !== rec.tx) { rejectPayer(who, rec, 'already-paid', 'Этот ворон уже оплатил вход в этой сессии'); return false; }
    const old = room.peers.get(a);
    // t834u дыра 2: подпись Xaman доказывает владельца — старое окно отдаёт состояние, билет (paid) остаётся
    const handed = old && old !== who ? takeOver(old, 'Этот ворон вошёл с другого окна (оплата Xaman) — корабль перешёл туда') : null;
    const was = who.address;
    room.peers.delete(was);
    const n = room.world.byAddr[a];
    who.address = a; who.guest = false; if (authLive && profileNameOf) who.nick = profNick(a); who.name = who.nick || (n && cleanNick(String(n.name || ''))) || null;
    who.x = n.x; who.y = n.y; who.z = n.z;
    who.nft = 0; who.hp = who.max = hullMaxFor(a, 0);   // корпус гостя не переносим — проверяем NFT уже у плательщика
    room.peers.set(a, who);
    if (who.nftWant) applyHull(who, who.nftWant, 'оплата');
    if (handed) {
      Object.assign(who, { balance: handed.balance, looted: handed.looted, repairUsed: handed.repairUsed, cargo: handed.cargo, held: handed.held });
      // тот же билет уже принят старому окну — notePayment не пришлёт ticket-ok повторно, роль отдаём здесь
      if (held && held.tx === rec.tx && (handed.role === 'pending' || handed.role === 'hunter')) {
        who.role = handed.role; room.tickets.set(a, held);
        send(who, { t: 'ticket-ok', role: who.role, txid: rec.tx, session: room.session, drops: rec.drops, address: a, you: self(who) });
      }
    }
    all({ t: 'gone', address: was }, who);
    log(`[hunt] ${was} → ворон ${a} (по подписи Xaman)${handed ? ' · перехват из другого окна' : ''}`);
    return true;
  }

  function notePayment(rec) {
    if (!rec || rec.refunded) return;
    // t1227u: a receipt arriving while a world build is in flight (reloadWorld/ensureWorld; room.world may be null) is processed
    // only AFTER the build publishes — never into the paid map that the build is about to replace (no lost/duplicated seat).
    if (worldBuild) { log('[xahau] receipt deferred until world publish ' + (rec.tx || '')); void worldBuild.catch(() => {}).then(() => notePayment(rec)); return; }
    if(rec.cancelled||rec.rejected)return noteCancel(rec);
    try { if(!seats||(rec.validatedTicket&&!seats.lookup(rec.tx)))ops('ticket-signed', { address: rec.address || null, payer: rec.payer || null, tx: rec.tx || null, drops: rec.drops || rec.amount || null, kind: rec.kind || null, session: rec.session || room.session, uuid: rec.uuid || null }); } catch (_) {}   // t1037u
    if(seats){tickets.stageReceipt?.(rec);const d=seats.claim(rec);if(['accepted','consumed'].includes(d.status))tickets.acceptReceipt?.(rec);if(d.status==='legacy-review'){const who=byCid(rec.owner)||room.peers.get(rec.address);if(who)send(who,{t:'ticket-rejected',why:'legacy-review',reason:'Старый платёж требует проверки; повторно платить не нужно.',canRetry:false});return;}if(d.status==='refund-required'||d.status==='refunded'){return refundReceipt(rec,d.reason||'missed-window',byCid(rec.owner)||room.peers.get(rec.address));}if(d.status==='consumed')return;}
    const forNext=rec.kind==='next'&&(!seats||rec.seatRound===seats.view('next').round),sameRound=seats?rec.seatRound===seats.view().round:sessionOpen(rec.session);
    // t1193u: draining — an invoice issued BEFORE the flip may still be signed. Into the already-armed current lobby it is
    // admitted (in-flight, that hunt still runs); anything that would create/hold a NEW hunt is refunded in full (no loss,
    // no second charge: refund is keyed by the original tx). Running hunt/extract keeps the existing missed-window refund.
    if (!newHuntsOpen()) {
      const known = forNext ? room.nextPaid.get(rec.address)?.tx === rec.tx : (rec.admitted || (room.paid.get(rec.address) || {}).tx === rec.tx);
      const armed = !forNext && sameRound && (room.phase === 'lobby' || room.phase === 'verify');
      const running = !forNext && (room.phase === 'hunt' || room.phase === 'extract' || room.phase === 'end');
      if (!known && !armed && !running) {
        const who = byCid(rec.owner) || room.peers.get(rec.address) || [...room.peers.values()].find(p => (authLive ? p._verAddr : p.authAddress) === rec.address || p.address === rec.payer) || null;
        log(`[maintenance] ${short(rec.address || rec.payer || '?')} платёж во время подготовки обновления — полный возврат`);
        return refundReceipt(rec, 'maintenance', who);
      }
    }
    // t975u: после рестарта serve cid владельца мёртв — ищем по адресу / authAddress
    let owner = byCid(rec.owner);
    if (!owner && rec.address) {
      owner = room.peers.get(rec.address) || [...room.peers.values()].find(p => (authLive ? p._verAddr : p.authAddress) === rec.address || p.address === rec.payer) || null;   // t1301u H1: verified session only
    }
    // SignIn → bound-билет (open=false): peer ещё guest:… — claimRaven нужен так же, как для open *, иначе paid на ворона, а игрок остаётся зрителем без ticket-ok.
    if (owner && owner.address !== rec.address) {
      if (forNext) {
        if (!room.world || !C.isRaven(room.world, rec.address)) return rejectPayer(owner, rec, 'not-raven', NOT_RAVEN_RU);
      } else if (payWindowOpen() && sameRound) {
        if (!claimRaven(owner, rec)) return;
      }
    }
    if (!forNext && (rec.admitted || (room.paid.get(rec.address) || {}).tx === rec.tx)) return;
    if (forNext) {
      const previous=room.nextPaid.get(rec.address);if(previous?.tx===rec.tx)return;if(previous&&previous.tx!==rec.tx)return refundReceipt(rec,'already-paid',owner);
      room.nextPaid.set(rec.address, rec);capacityUpdate();
      const who = owner || room.peers.get(rec.address);
      if (who) send(who, { t: 'pay-next-ok', session: room.session, txid: rec.tx, live: true, address: rec.address });
      log(`[xahau] ${short(rec.address)} билет на следующую сессию ${rec.tx}`);
      lastStats = ''; void refreshLedgerPool(true);   // t1418u: next-hunt ticket must appear in reserve during hunt/extract
      // t1079u: next-билет в idle сразу вооружает лобби (как перенос nextPaid)
      if (room.phase === 'idle' || room.phase == null) { seats?.advance();seats?.bind(room.session,{seed:room.seed,ledger:room.ledger,mode:room.mode});room.paid.set(rec.address, rec); room.nextPaid.delete(rec.address); room.tickets.set(rec.address, rec); armLobby('pay-next'); }
      return;
    }
    const open = payWindowOpen() && sameRound;
    // t1791 (money risk 3): SH+Evr seat the hook recorded for THIS hunt before sales closed (found late by the final seat sync) —
    //   the money is already in this session's bank and cannot be refunded alone, so the payer is admitted as a late hunter.
    if (!open && rec.shevr && rec.session === room.session && (room.phase === 'hunt' || room.phase === 'extract') && !room.dead.has(rec.address) && !room.paid.has(rec.address)) {
      if (tickets && tickets.remember) tickets.remember(rec);
      room.paid.set(rec.address, rec); room.tickets.set(rec.address, rec); capacityUpdate();
      if (tickets && tickets.admit) tickets.admit(rec); else rec.admitted = true;
      const who = owner || room.peers.get(rec.address);
      log(`[xahau] ${short(rec.address)} место из леджера (seat sync) в идущей охоте — допущен охотником ${rec.tx}`);
      if (who) send(who, { t: 'ticket-ok', role: who.role || 'spectator', txid: rec.tx, session: room.session, drops: rec.drops, address: rec.address, late: true, you: self(who) });
      return;
    }
    if (!open) {
      refundReceipt(rec,'missed-window',owner||room.peers.get(rec.address));
      const who = owner || room.peers.get(rec.address);

      log(`[xahau] ${short(rec.address)} опоздал с билетом — возврат`);
      return;
    }
    if (tickets && tickets.remember) tickets.remember(rec);
    if(!seats&&room.paid.size>=16&&!room.paid.has(rec.address))return refundReceipt(rec,'sector-full',owner);
    const previous=room.paid.get(rec.address);if(previous&&previous.tx!==rec.tx)return refundReceipt(rec,'already-paid',owner);
    room.paid.set(rec.address, rec);capacityUpdate();
    room.tickets.set(rec.address, rec);
    if (liveSeat(rec)) { const until = Date.now() + PAYER_RETURN_MS; payerWait.set(rec.address, { tx: rec.tx, until }); persistWait(rec.tx, until); }   // t1328u: от принятия билета ждём возврата из Xaman; t1331u H5: срок в журнале мест
    const who = room.peers.get(rec.address);
    if (who) {
      // t1057u: билет в лобби после гибели прошлой охоты — снова pending, не sessionDead-зритель
      who.role = 'pending';
      who.sessionDead = false; who.dead = false; who.alive = false;
      room.dead.delete(who.address);
      who.hp = who.max; who.hpLock = 0;
    }
    // t1079u: первый билет в idle → старт лобби/таймера (до ticket-ok, чтобы session совпал после reseat)
    if (room.phase === 'idle' || room.phase == null) armLobby('first-ticket');
    if (who) {
      send(who, { t: 'ticket-ok', role: 'pending', txid: rec.tx, session: room.session, drops: rec.drops, address: rec.address, you: self(who) });
      all({ t: 'peer', ...pub(who) }, who);
    }
    log(`[xahau] ${short(rec.address)} билет принят ${rec.tx}`);
    pushStats();capacityUpdate(); void refreshLedgerPool(true);
    if (room.skipLobby && (room.phase === 'lobby' || room.phase === 'verify')) beginHunt(Date.now());
  }

  // Xaman: отклонил или истёк без подписи → игроку «Оплатить снова» (новый payload), пока окно открыто
  const cancelSeen = new Set();
  function noteCancel(c) {
    if (!c || !(c.cancelled || c.rejected) || cancelSeen.has(c.uuid)) return;
    cancelSeen.add(c.uuid);try{ops('ticket-cancel',{address:c.address||c.payer||null,uuid:c.uuid||null,tx:c.tx||null,session:c.session||room.session,kind:c.kind||null});}catch{}
    if (c.rejected) return rejectPayer(byCid(c.owner), { uuid: c.uuid, payer: c.payer, address: c.payer, kind: c.kind, refunded: true }, c.why, c.why === 'not-raven' ? NOT_RAVEN_RU : 'Платёж не принят: ' + c.why);
    const who = byCid(c.owner) || room.peers.get(c.address);
    const kind = c.kind === 'next' ? 'next' : 'ticket';
    const open = payWindowOpen();
    const paid = who ? (kind === 'next' ? room.nextPaid.has(who.address) : room.paid.has(who.address)) : false;
    log(`[xahau] ${who ? who.address : c.address} ${c.why === 'expired' ? 'не подписал (истёк)' : 'отклонил'} ${kind === 'next' ? 'билет на след.' : 'билет'} ${c.uuid}`);
    if (!who || paid) return;
    const canRetry = kind === 'next' ? true : open && sessionOpen(c.session);
    send(who, { t: 'ticket-cancelled', why: c.why === 'expired' ? 'expired' : 'cancelled', uuid: c.uuid, kind, phase: room.phase, canRetry });
  }

  const VERIFY_QR_CUTOFF_MS = (v => Number.isFinite(v) && v >= 0 ? v : 10000)(Number(process.env.VERIFY_QR_CUTOFF_MS ?? 10000));
  const isClassic = a => typeof a === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
  function startOffer(p, kind, claimed = null, clientToken = null, fresh = false) {
    if (salesPaused()) return send(p, { t: 'ticket-denied', code: 'sales-paused', salesPaused: true, reason: 'Paid hunts are paused: they are moving to the decentralized node network. Spectating, profiles, chat and hull mint keep working.' });   // t2026
    if (!newHuntsOpen()) return send(p, { t: 'ticket-denied', code: 'maintenance', maintenance: maintView(), cutoff: true, reason: MAINT_RU });   // t1193u: no new invoice at all
    if (kind === 'next' && tickets && tickets.shevr) return send(p, { t: 'ticket-denied', reason: 'Tickets for the next hunt are not available yet. Buy a ticket when the next lobby opens.' });   // t1813
    if(kind!=='next'&&!payWindowOpen())return send(p,{t:'ticket-denied',next:true,reason:'Эта охота уже началась. Для участия выбери билет на следующую сессию.'});
    const cap=capacity(kind,p.authAddress||p.address);if(cap.recovery)return send(p,{t:'sector-full',...cap,kind,refundStatus:'recovery',reason:'Касса восстанавливает незавершённую охоту. Повторная оплата не нужна.'});if(cap.full&&!cap.own)return send(p,{t:'sector-full',...cap,kind,refundStatus:'not-paid'});
    if (!tickets || !tickets.live) return send(p, { t: 'ticket-denied', reason: 'Tickets are not available right now.' });   // t1865: no LIVE_TICKETS/virtual-coins copy
    if (kind !== 'next' && payWindowOpen() && p.intent !== 'hunter') { p.intent = 'hunter'; pushStats(); }
    if (kind !== 'next' && (p.role === 'hunter' || p.role === 'pending') && room.paid.has(p.address)) {
      return send(p, { t: 'ticket-denied', reason: 'Билет этой сессии уже есть' });
    }
    // t989u: последние ~10 с проверки допуска — новый QR на эту сессию не успеет закрыться в леджере
    // t1897: ticket sales close at the start of verify (hook close-sales + treasure run in this window)
    if (kind !== 'next' && room.phase === 'verify') {
      return send(p, { t: 'ticket-denied', code: 'sales-closed', reason: 'Payments closed. Ticket sales for this hunt have ended.', cutoff: true });
    }
    // После SignIn: адрес ворона + user_token → пуш в Xaman. Токен с клиента/сервера; без isRaven-гейта на пуш.
    const want = isClassic(claimed) ? claimed : (isClassic(p.authAddress) && idOk(p, p.authAddress) ? p.authAddress : null);
    if (want) p.authAddress = want;
    if (want && clientToken && typeof rememberUserToken === 'function') rememberUserToken(want, clientToken);
    const userToken = (want && typeof userTokenOf === 'function' && userTokenOf(want))
      || (want && typeof clientToken === 'string' && clientToken) || null;
    const tOffer = Date.now();
    void tickets.offer({
      address: want || p.address, session: room.session, kind, onSigned: (rec) => notePayment(rec), onCancelled: (c) => noteCancel(c),
      open: !want, owner: p.cid, isRaven: (a) => !!((room.world && C.isRaven(room.world, a)) || odinHolder(a)),   // t1082: или NFT Odin
      userToken, instructionLanguage:instructionLanguageOf(p._authAddr,p._authSid||''),
      fresh: !!fresh,   // t1841: explicit «New request» drops the cached Xaman payload
    }).then(offer => {
      try { ops('ticket-offer', { address: want || p.address, kind, session: room.session, uuid: offer && offer.uuid || null, drops: offer && (offer.drops || offer.amount) || null, pushed: !!(offer && offer.pushed), open: !want, ms: Date.now() - tOffer }); } catch (_) {}   // t1037u/t1116u
      log(`[xahau] offer ${kind} want=${want ? want.slice(0, 6) + '…' : 'open'} token=${userToken ? 'yes' : 'no'} pushed=${offer && offer.pushed ? 'yes' : 'no'} ${Date.now() - tOffer}ms`);
      if (!newHuntsOpen()) {   // t1193u: flipped while the provider call was in flight — do not show the QR; ask the provider to cancel it.
        // Still tracked: if it is signed anyway (push/opened elsewhere) the normal pull→notePayment path refunds it (reason maintenance),
        // and drainStatus keeps 'open-invoices' until the provider reports it cancelled/expired/paid.
        if (offer && offer.uuid && typeof tickets.withdraw === 'function') void tickets.withdraw(offer.uuid).then(r => { try { ops('ticket-withdraw', { uuid: offer.uuid, kind, session: room.session, ...r }); } catch (_) {} log(`[xahau] offer withdrawn (maintenance) ${r && r.state}`); }).catch(() => {});
        return send(p, { t: 'ticket-denied', code: 'maintenance', maintenance: maintView(), cutoff: true, reason: MAINT_RU });
      }
      const latest=capacity(kind,want||p.address);if(latest.full&&!latest.own)send(p,{t:'sector-full',...latest,kind,refundStatus:'inflight',uuid:offer.uuid});else send(p, { t: 'ticket-offer', ...offer, session: room.session });
    }).catch(e => {
      log('[xahau] offer ' + (e && e.message) + ` ${Date.now() - tOffer}ms`);
      if(e.code==='sector-full')send(p,{t:'sector-full',...e.capacity,kind,refundStatus:'not-paid'});
      else if(e.code==='shevr-next')send(p,{t:'ticket-denied',reason:e.message||'Tickets for the next hunt are not available yet. Buy a ticket when the next lobby opens.'});
      else if(e.code==='shevr-unsettled')send(p,{t:'ticket-denied',code:'shevr-unsettled',waitMs:15000,reason:e.message||'The previous hunt is still settling. Tickets for a new hunt will open after payout.'});
      else send(p, { t: 'ticket-denied', reason:e.code==='already-paid'?'Билет уже оплачен. Повторно платить не нужно.':'Не удалось создать запрос Xaman. Если запрос появился в Xaman, его результат уточняется кассой.' });
    });
  }

  function resetMotion(p) {
    const a=p.authority || newAuthority(p,monotonic());
    a.anchor={x:p.x,y:p.y,z:p.z};a.at=monotonic();a.credit=100;resetVelocity(a,p,a.at);   // t1229s: velocity track restarts at the authoritative spawn
  }
  const livePeer=p=>!!(p?.joined && p.alive && p.hp>0 && !p.dead && huntCombat(p));
  function serverDamage(v,dmg,by,attacker=null) {
    if(!livePeer(v) || (attacker && !take(attacker.hits)))return;
    v.hp=Math.max(0,v.hp-dmg);
    if (addrOk(v.address) && !v.guest) v.dmgTaken = (v.dmgTaken || 0) + (dmg || 0);
    if (attacker) noteHit(attacker, dmg);
    all({t:'hurt',target:v.address,hp:v.hp,dmg,by,kind:attacker?'pvp':'pve'});
    if(v.hp>0)return;
    analytics?.game('death',{session:room.session,kind:attacker?'pvp':'pve'});
    const lost=capCargo(v,v.held);v.cargo=0;v.held=0;v.banked=true;v.alive=false;v.dead=true;
    markHeld(v, true); bankDeposit(lost,'гибель '+short(v.address));lbAdd(v,'lost',lost);   // t1626u

    all({t:'kill',target:v.address,by,cargo:lost,kind:attacker?'pvp':'pve'});
    const killerType = attacker ? 'player' : (by === 'roam' || by === 'roamer' ? 'roamer' : 'guard');
    if (addrOk(v.address) && !v.guest) wlog('death', { address: v.address, session: room.session, killerType, killer: attacker && addrOk(attacker.address) ? attacker.address : null, nft: v.nft || 0, cargo: lost || 0 });
    if (attacker && addrOk(attacker.address) && !attacker.guest) { attacker.pvpKills = (attacker.pvpKills || 0) + 1; wlog('kill', { address: attacker.address, session: room.session, targetType: 'player', target: v.address, nft: attacker.nft || 0 }); }
    flushCombat(v, 'death');
    markDead(v,attacker?'PvP '+short(attacker.address):'охрана');
  }
  function serverGuardHit(p,address,i,dmg) {
    const t=room.treasures.get(address);if(!livePeer(p)||!t||t.coins<=0||!take(p.hits))return false;
    const hp=ghpOf(t);if(i<0||i>=hp.length)return false;
    hp[i]=Math.max(0,hp[i]-dmg);
    if(hp[i]>0){all({t:'guard-hp',address,i,hp:hp[i],dmg,by:p.address,ghp:hp.slice()});noteHit(p,dmg);return false;}
    hp.splice(i,1);t.guards=hp.length;analytics?.game('guard-kill',{session:room.session});p.guardKills=(p.guardKills||0)+1;
    noteHit(p, dmg); wlog('kill', { address: p.address, session: room.session, targetType: 'guard', nft: p.nft || 0 });
    all({t:'guards',address,guards:t.guards,by:p.address,ki:i,dmg,ghp:hp.slice()});return true;
  }
  const combat=createCombat({room,live:livePeer,safe,emit:all,send,damage:serverDamage,guardHit:serverGuardHit,
    roamHit:(p,k,dmg)=>roamHit(p,{k,dmg}),now:monotonic,rnd:random});
  const gameplay=new Set(['state','fire','loot','unload','repair','guard','guard-hit','guard-fire','guard-aggro','hit','roam-hit','died']);
  function cleanNick(v) { if (typeof v !== 'string') return null; const s = v.replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24); return s || null; }
  function handle(p, m) {
    if (!p || !p.joined || !m || typeof m !== 'object' || Array.isArray(m)) return;
    if(gameplay.has(m.t) && !protocol(p,m,monotonic(),log)) return;
    if(!gameplay.has(m.t) && p.authority && !budget(p.authority.action,30,40,monotonic()))return;
    p.lastSeen = Date.now();
    switch (m.t) {
      case 'state': {
        if(!movement(p,m,{C,stats:weaponStats(p.nft),now:monotonic(),pinned:C.flightMode({...p,started:true,phase:room.phase})==='pinned',log})) {
          if(monotonic()-(p.lastCorrection||-Infinity)>250){p.lastCorrection=monotonic();send(p,{t:'correction',...self(p),epoch:p.authority.epoch,reason:'movement'});}return;
        }
        if (m.eng !== undefined) p.eng = m.eng === 1 || m.eng === 2 ? m.eng : 0;   // t1131u: косметика (тяга/форсаж) для пиров; сервер её не использует
        if (m.nick !== undefined) { const k = authLive && profileNameOf ? profNick(p.guest ? verOf(p) : p.address) : cleanNick(m.nick); if (k !== (p.nick || null)) { p.nick = k; const n = room.world && room.world.byAddr[p.address]; p.name = k || (!p.guest && n && cleanNick(String(n.name || ''))) || null; } }   // имя из профиля игрока (t1301u: server profile, client value is only a "changed" signal)
        if (m.nft !== undefined) {   // клиент просит корпус — НЕ верим: смена только через проверку владения в леджере
          const want = Math.max(0, Math.min(20, Math.floor(num(m.nft) || 0)));
          if (want !== (p.nftWant != null ? p.nftWant : p.nft || 0)) applyHull(p, want, 'смена');
        }
        p.max = hullMaxFor(p.address,p.nft);
        // HP, alive, max, home and cargo are server facts; no client packet may heal/revive/mint cargo.
        p.cargo=capCargo(p,p.held);
        if(monotonic()-(p.lastAck||-Infinity)>1000){p.lastAck=monotonic();send(p,{t:'authority-state',hp:p.hp,max:p.max,cargo:p.cargo,balance:p.balance,alive:p.alive});}
        all({ t: 'peer', ...pub(p) }, p);
        noteDock(p);
        return;
      }
      case 'fire': {
        if(!livePeer(p)||!take(p.fires))return send(p,{t:'fire-rejected',requestSeq:m.seq,connectionRef:p.authority.ref,round:room.session,plan:combat.plan(p)});
        if(![m.dx,m.dy,m.dz].every(v=>typeof v==='number'&&Number.isFinite(v)) || !combat.fire(p,m)){noteRisk(p,'invalid-fire',1,monotonic(),log);send(p,{t:'fire-rejected',requestSeq:m.seq,connectionRef:p.authority.ref,round:room.session,plan:combat.plan(p)});}
        else noteShot(p);
        return;
      }
      case 'hit': case 'guard': case 'guard-hit': case 'guard-aggro': case 'guard-fire': case 'roam-hit': case 'died':
        // No legacy kill/count/HP authority. The server projectile sweep is the sole damage source.
        noteRisk(p,'legacy-'+m.t,.5,monotonic(),log,{observed:1,allowed:0});return;
      case 'loot': {
        const a = String(m.address || '');
        if (room.phase === 'extract') return send(p, { t: 'lootDenied', address: a, why: 'extract' });
        if (!livePeer(p)) return send(p, { t: 'lootDenied', address: a, why: 'role' });
        const t = room.treasures.get(a);
        if(!t || !room.world.byAddr[a])return send(p,{t:'lootDenied',address:a,why:'unknown'});
        if (t.coins <= 0) return send(p, { t: 'lootDenied', address: a, by: t.by, why: 'empty' });
        if (t.guards > 0) return send(p, { t: 'lootDenied', address: a, why: 'guarded', guards: t.guards, ghp: ghpOf(t).slice() });   // t661u: клад под охраной не отдаём
        const node = room.world.byAddr[a];
        if (node && C.dist(p, node) > C.SHOP_RADIUS + LOOT_SLACK) return send(p, { t: 'lootDenied', address: a, why: 'far' });
        if (tickets && tickets.live && !(t.fromTickets || t.fromBank)) return send(p, { t: 'lootDenied', address: a, why: 'unfunded' });
        const c = t.coins; t.coins = 0; t.guards = 0; t.by = p.address; p.looted = (p.looted || 0) + c; p.held = (p.held || 0) + c; p.cargo=p.held; holdLoot(p, a); lbAdd(p, 'collected', c);   // t1626u heldLoot + «собрал» ворона за сессию
        log(`[hunt] LOOT ${short(p.address)} забрал ◉${c} у ${short(a)}`);
        all({ t: 'looted', address: a, by: p.address, coins: c });
        pushStats();
        checkCleared();
        return;
      }
      case 'unload': {
        if (!livePeer(p)) return send(p, { t: 'unloadDenied', why: p.role === 'hunter' ? 'phase' : 'role', balance: p.balance || 0 });
        const home = room.world.byAddr[p.address];
        if (!C.unloadDock(room.world, p, home, C.SHOP_RADIUS)) return send(p, { t: 'unloadDenied', why: 'dock', balance: p.balance || 0 });
        const c = capCargo(p, p.cargo);
        if (!c) return send(p, { t: 'unloadDenied', why: 'empty', balance: p.balance || 0 });
        p.cargo = 0; p.held = Math.max(0, (p.held || 0) - c); p.balance = (p.balance || 0) + c;
        markHeld(p, false); lbAdd(p, 'unloaded', c);   // t1626u

        log(`[hunt] UNLOAD ${short(p.address)} ◉${c} → баланс ◉${p.balance}`);
        send(p, { t: 'unloaded', coins: c, balance: p.balance, cargo: 0 });
        if (addrOk(p.address) && !p.guest) { p._inDock = true; wlog('dock', { address: p.address, session: room.session, kind: 'unload', nft: p.nft || 0 }); }
        checkClearedDone();
        return;
      }
      case 'repair': {
        const cost = repairPrice();
        if (!livePeer(p)) return send(p, { t: 'repairDenied', why: p.role === 'hunter' ? 'phase' : 'role', cost, balance: p.balance || 0, cargo: p.cargo || 0 });
        const home = room.world.byAddr[p.address];
        // ремонт только в родном доке или на Eye (как выгрузка)
        const dk = C.unloadDock(room.world, p, home, C.SHOP_RADIUS);
        if (!dk) return send(p, { t: 'repairDenied', why: 'dock', cost, balance: p.balance || 0, cargo: p.cargo || 0 });
        if (p.repairUsed) return send(p, { t: 'repairDenied', why: 'used', cost, balance: p.balance || 0, cargo: p.cargo || 0 });
        if (p.hp >= p.max) return send(p, { t: 'repairDenied', why: 'full', cost, balance: p.balance || 0, cargo: p.cargo || 0 });
        if ((p.balance || 0) < cost) return send(p, { t: 'repairDenied', why: 'balance', cost, balance: p.balance || 0, cargo: p.cargo || 0 });
        const cargoBefore = p.cargo || 0;
        p.balance -= cost; p.repairUsed = true; p.hp = p.max; p.repairLock = Date.now() + 1500;
        log(`[hunt] REPAIR ${short(p.address)} −◉${cost} с баланса (трюм не тронут ◉${cargoBefore}), один раз за сессию`);
        send(p, { t: 'repaired', cost, balance: p.balance, hp: p.hp, max: p.max, repairUsed: true, cargo: cargoBefore });
        all({ t: 'peer', ...pub(p) }, p);
        if (addrOk(p.address) && !p.guest) { p._inDock = true; wlog('dock', { address: p.address, session: room.session, kind: 'repair', nft: p.nft || 0 }); }
        return;
      }
      case 'spend': {
        // апгрейд корпуса в доке отключён; позже — NFT на аккаунте ворона
        return send(p, { t: 'spendDenied', why: 'disabled', balance: p.balance || 0 });
      }
      case 'clock': if(typeof m.clientAt==='number'&&Number.isFinite(m.clientAt))send(p,{t:'clock-sync',clientAt:m.clientAt,serverTime:monotonic()});return;
      case 'ticket-request': {
        // t1301u H1/H4: the invoice is bound (and pushed) only to the wallet of this socket's live session; otherwise an open QR.
        // A client push token is accepted only from that same verified session (no overwrite of another wallet's token).
        const claimed0 = typeof m.address === 'string' ? m.address.trim() : null;
        const claimed = authLive ? verOf(p) : claimed0;
        const clientToken = claimed && typeof m.userToken === 'string' && m.userToken.length <= 200 ? m.userToken : null;
        if (isClassic(claimed)) p.authAddress = claimed;
        return startOffer(p, m.kind === 'next' ? 'next' : 'ticket', claimed, clientToken, m.refresh === true || m.fresh === true);
      }
      case 'ticket-poll': {
        if (!tickets || !tickets.live || !m.uuid) return;
        void tickets.pull(String(m.uuid)).then(rec => { if (rec && (rec.cancelled || rec.rejected)) noteCancel(rec); else if (rec) notePayment(rec); }).catch(e => log('[xahau] poll ' + (e && e.message)));
        return;
      }
      case 'pay-next': {
        if (tickets && tickets.live) return startOffer(p, 'next');
        if (!newHuntsOpen()) return send(p, { t: 'pay-next-denied', code: 'maintenance', reason: MAINT_RU });   // t1193u
        const ticket = m.ticket || { stub: true };
        const g = ticketGate({ address: p.address, ticket, session: room.session });
        if (g !== true) return send(p, { t: 'pay-next-denied', reason: typeof g === 'string' ? g : 'Нужен билет' });
        if(capacity('next',p.address).full&&!room.nextPaid.has(p.address))return send(p,{t:'sector-full',...capacity('next',p.address),kind:'next',refundStatus:'not-paid'});
        room.nextPaid.set(p.address, ticket);
        log(`[hunt] ${short(p.address)} оплатил билет на следующую сессию (заглушка)`);
        send(p, { t: 'pay-next-ok', session: room.session });
        return;
      }
      case 'leave': leave(p, false, false, { final: !!m.final, cancel: m.cancel === true }); try { p.close && p.close(4005, 'left'); } catch (_) {} return;   // t833u: final — выход в доке после выгрузки; t1328u: cancel — явный выход из лобби (место и возврат как раньше); сокет закрываем — живая вкладка (ложный beforeunload при переходе в Xaman) переподключится
    }
  }
  // ---- t1193u maintenance helpers ----
  // Refund (or for stub tickets just drop) every reservation that could only be used by a NEW hunt. Never admitted
  // (consumed) tickets, never balances/cargo. Idempotent: refunds are keyed by the original tx in the seat/queue journals.
  function drainRelease(why = 'maintenance') {
    // t1193 review: a reservation is removed from memory ONLY after its refund intent is durably recorded (synchronous
    // seats.release + refund-queue enqueue inside tickets.queueRefund), or proven already refunded/released in the seat journal.
    // A throwing/refusing refunder leaves the paid state untouched (drainStatus keeps 'reservations'); the next sweep retries
    // (idempotent, keyed by tx). The async broadcast (refundTicket) can fail later without erasing anything: the queue item stays open → 'refunds'.
    const recs = new Map();
    const add = (rec, addr) => { if (!rec || rec.admitted) return; const k = rec.tx || ('stub:' + addr); if (!recs.has(k)) recs.set(k, { rec, addr }); };
    for (const [a, t] of carriedPaid) add(t, a);
    for (const [a, t] of room.paid) add(t, a);
    for (const [a, t] of room.nextPaid) add(t, a);
    if (seats && !seats.recovery) { try { const r = seats.restore(); for (const x of [...r.current, ...r.next]) if (!x.admitted && seats.lookup(x.tx)?.status === 'accepted') add(x, x.address); } catch (e) { log('[maintenance] seats ' + (e && e.message)); } }
    const durable = (rec, state) => {
      if (seats && rec.tx) { const st = seats.lookup(rec.tx)?.status; const q = tickets?.queue?.get?.('refund:' + rec.tx); return (st === 'refund-required' && !!q) || st === 'refunded'; }
      return !!(state && (state.queued || state.ok || state.refundStatus === 'validated'));
    };
    const drop = (rec, addr) => { for (const m of [carriedPaid, room.paid, room.nextPaid]) for (const [a, t] of [...m]) if (t === rec || (rec.tx && t && t.tx === rec.tx) || (!rec.tx && a === addr)) { m.delete(a); const tk = room.tickets.get(a); if (!tk || tk === t || (rec.tx && tk.tx === rec.tx)) room.tickets.delete(a); } };
    let released = 0, refunds = 0, kept = 0;
    for (const { rec, addr } of recs.values()) {
      const who = byCid(rec.owner) || room.peers.get(addr) || null;
      if (tickets && rec.tx && !rec.stub && !rec.refunded) {
        let state = null, err = null;
        try { state = refundReceipt(rec, why, who); } catch (e) { err = e; }
        if (!durable(rec, state)) { kept++; log(`[maintenance] возврат ${String(rec.tx).slice(0, 8)}… не записан (${err ? err.message : state && (state.why || state.refundStatus)}) — бронь сохранена, повтор позже`); try { ops('maintenance-refund-held', { tx: rec.tx, why: err ? 'error' : (state && (state.why || state.refundStatus)) || 'unknown' }); } catch (_) {} continue; }
        refunds++;
      } else if (who) send(who, { t: 'ticket-denied', code: 'maintenance', maintenance: maintView(), cutoff: true, reason: MAINT_RU });
      if (who && who.role === 'pending') { who.role = 'spectator'; who.alive = false; }
      drop(rec, addr); released++;
    }
    if (recs.size) { log(`[maintenance] новые охоты закрыты — снято броней ${released}, возвратов ${refunds}, сохранено ${kept}`); capacityUpdate(); lastStats = ''; pushStats(); }
    return released;
  }
  // Probe for maintenance: safe only when nothing is running/held/owed/in flight. Manual-review queue items are blockers (t1193 review), never masked.
  function drainStatus() {
    const b = [], warnings = [], add = c => { if (!b.includes(c)) b.push(c); };
    if (room.phase && room.phase !== 'idle') add('session');
    if ([...room.peers.values()].some(p => p.role === 'hunter' || p.role === 'pending')) add('participants');
    if (inflight.joins) add('joins-in-flight');
    if (inflight.worlds) add('world-loading');
    if (room.paid.size || room.nextPaid.size || carriedPaid.size) add('reservations');
    if (seats) { try { if (seats.view().paidSeats || seats.view('next').paidSeats) add('reservations'); if (seats.recovery) add('seat-recovery'); if (seats.poisoned) add('seat-journal'); } catch { add('seats-error'); } }
    if (room.parked.size && parkedWaiting()) add('parked');
    if (room.owed.size) add('owed');
    if (tickets) {
      try { if (tickets.hasUnclassifiedReceipts?.()) add('invoices'); } catch { add('invoices-error'); }
      try { if (typeof tickets.openInvoiceCount === 'function' && tickets.openInvoiceCount() > 0) add('open-invoices'); } catch { add('invoices-error'); }
      const q = tickets.queue;
      try {
        const all = q && typeof q.all === 'function' ? q.all() : [];
        if (q && q.poisoned) add('payout-journal');
        // t1193 review: terminal manual states are NOT masked. Failed/unfunded/cancelled payouts are excluded from openOwedCoins()
        // (i.e. NOT reserved against future loot) and failed/legacy-review refunds need an operator → both HOLD closing.
        const manual = it => it.kind === 'refund' ? ['failed', 'legacy-review'].includes(it.status) : ['unfunded', 'failed', 'cancelled'].includes(it.status);
        for (const it of all) {
          if (it.status === 'done') continue;
          if (manual(it)) { add(it.kind === 'refund' ? 'refund-review' : 'payout-review'); continue; }
          add(it.kind === 'refund' ? 'refunds' : 'payouts');
        }
        if (seats) for (const r of seats.pendingRefunds()) { const it = q && q.get ? q.get('refund:' + r.tx) : null; add(it && manual(it) ? 'refund-review' : 'refunds'); }
      } catch { add('queue-error'); }
    }
    return { safe: !b.length, blockers: b, warnings };
  }
  // Effective mode changed: tell every client; on full maintenance move remaining spectators to the maintenance page.
  // Hunters/pending are never closed here (the probe guarantees none exist; this is a second guard).
  function onMaintenance(mode) {
    const v = maintView();
    for (const p of room.peers.values()) send(p, { t: 'maintenance', ...v, warning: v.newHunts ? null : MAINT_RU });
    if (mode !== 'maintenance') return 0;
    let n = 0;
    for (const p of [...room.peers.values()]) {
      if (p.role === 'hunter' || p.role === 'pending' || room.paid.has(p.address)) continue;
      send(p, { t: 'reject', code: 'maintenance', maintenance: v, reason: MAINT_CLOSED_RU }); n++;
      setTimeout(() => { try { p.close && p.close(4004, 'maintenance'); } catch {} }, 200);
    }
    if (n) log(`[maintenance] зрители переведены на страницу обслуживания: ${n}`);
    return n;
  }
  // t1089/t1094u: новый ворон (NFT Odin) впервые вошёл — пересобрать вселенную с его доком, если охота не идёт.
  // !room.world: нечего пересобирать сейчас; следующий ensureWorld подтянет new-ravens — no-op true, без mid-hunt rebuild.
  async function reloadWorld(why) {
    if (room.phase === 'hunt' || room.phase === 'extract' || room.phase === 'verify') return false;   // t1227u: never swap the world of an admitted/active hunt (was: hunt only)
    if (!room.world) {
      log(`[hunt] reloadWorld (${why || 'new-raven'}): мир ещё null — док подхватит ensureWorld`);
      return true;
    }
    for (const [a, t] of room.paid) carriedPaid.set(a, t);
    const mode = room.mode; room.world = null;
    const w = await ensureWorld({ mode, seed: C.randomSeed() });
    for (const p of room.peers.values()) {
      const node = (!p.guest && w.byAddr[p.address]) || w.eye || w.ravens[0];
      if (node) { Object.assign(p,spawnPosition(C,node)); resetMotion(p); send(p,{t:'correction',...self(p),epoch:p.authority.epoch,reason:'spawn'}); }
      send(p, { t: 'phase', phase: room.phase, leftMs: room.phaseUntil ? Math.max(0, room.phaseUntil - Date.now()) : 0, session: room.session, reason: why || 'new-raven' });
      send(p, welcomeMsg(p, !!(tickets && tickets.live) && p.intent === 'hunter'));
    }
    log(`[hunt] вселенная пересобрана (${why || 'new-raven'}) · воронов ${w.ravens.length} · фаза ${room.phase}`);
    return true;
  }
  function invalidatePin() { lastPin = null; }   // t1233u: registry changed → next world build refetches (never touches the current world)
  // t1264u: internal presence for chat roster — never exposed on public /api/hunt-room
  function presenceSnapshot() {
    const phase = room.phase || null, left = leftMs();
    const peers = [];
    for (const p of room.peers.values()) {
      if (!p || !p.address) continue;
      let status = 'spectator';
      const role = p.role || 'spectator';
      if (role === 'hunter' && !p.sessionDead && (phase === 'hunt' || phase === 'extract')) status = 'hunt';
      else if (role === 'pending' || phase === 'lobby' || phase === 'verify') status = (role === 'hunter' || role === 'pending') ? 'lobby' : 'spectator';
      else if (role === 'hunter' && (phase === 'idle' || !phase)) status = 'lobby';
      else status = 'spectator';
      peers.push({ address: p.address, role, status, leftMs: (status === 'hunt') ? left : 0 });
    }
    return { phase, leftMs: left, peers };
  }
  function worldSource() { return (room.world && room.world.source) || null; }
  function liveWorldAdoptSnap() {
    let hunterCount = 0;
    for (const p of room.peers.values()) if (p && (p.role === 'hunter' || p.role === 'pending')) hunterCount++;
    return {
      source: worldSource(),
      phase: room.phase || null,
      peerCount: room.peers.size,
      paidCount: room.paid ? room.paid.size : 0,
      nextPaidCount: room.nextPaid ? room.nextPaid.size : 0,
      hunterCount,
      lockedXah: hookLockedXah(),
    };
  }
  // t1837: replace a fixture pin with a live starmap. Never mid-hunt, never with tickets, hunters, locked funds, or anyone online.
  async function adoptLiveWorld(why = 'live-starmap') {
    const gate = liveWorldAdoptOk(liveWorldAdoptSnap());
    if (!gate.ok) return gate;
    lastPin = null;
    const mode = room.mode || 'active';
    room.world = null;
    const w = await ensureWorld({ mode, seed: C.randomSeed(), joinFast: false, fresh: false, why: why || 'live-starmap' });
    const src = w && w.source;
    if (src && src !== 'fixture') {
      log(`[hunt] live starmap adopted (${why || 'live-starmap'}) · map ${(w.roomMap && w.roomMap.mapId || '').slice(0, 12)} · ${src}`);
      return { ok: true, reason: 'adopted', source: src, mapId: w.roomMap && w.roomMap.mapId || null };
    }
    return { ok: false, reason: 'still-fixture', source: src || 'fixture', mapId: w && w.roomMap && w.roomMap.mapId || null };
  }
  return { room, roomMap, invalidatePin, presenceSnapshot, drainStatus, onMaintenance, drainRelease, ensureWorld, join, leave, handle, combatTick:combat.step, combatStats:combat.stats, roamTick, roamHit, info, verifyHull, applyHull, sessionStats, onLedger, bankDeposit, bankStatus, endSession, tick, notePayment, noteCancel, refreshLedgerPool, reloadWorld, worldSource, adoptLiveWorld };
}

// Подключить WebSocket /ws/hunt к HTTP-серверу. starmap(mode, ledger) — из serve.mjs.
let odinHolder = () => false;   // t1082: держатель URIToken от rodinGM9… (кэш serve.mjs)
export async function attachHunt(server, { odinNft = null, starmap, bank = null, log = console.log, skipLobby = null, userTokenOf = null, rememberUserToken = null, instructionLanguageOf = () => 'en', leaders = null, takeOverOk = null, authOk = null , authGate = null, authLive = null, profileNameOf = null, origins = null, wsPerIp = Number(process.env.HUNT_WS_PER_IP) || 16, wsTotal = Number(process.env.HUNT_WS_TOTAL) || 3000, audit = () => {}, ops = () => {}, notify = null, integrity = () => {}, analytics = null, maintenance = null, wallet = () => {}, sessionPlat = null, sessionMaps = null } = {}) {   // t1626u

  let WebSocketServer;
  try { ({ WebSocketServer } = await import('ws')); }
  catch { log('[hunt] пакет ws не установлен (npm install) — онлайн-охота выключена, одиночная игра работает'); return null; }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  let lastRavenCount = null;
  const loadWorld = async (mode, ledger, seed, pinnedJson = null, msg = {}) => {
    // t1116u: joinFast — не держать JOIN/QR на hung odinseyes (наблюдали abort ~8с до offer)
    // t1227u: pinnedJson = this room's own previous pinned bytes (same identity rejoining) — no refetch
    // t1837: boot/adopt pass joinFast:false and a long freshMs; ordinary joins keep joinFast (2 s) so a hung Odin cannot block QR.
    const starmapOpts = { fresh: !(msg && msg.fresh === false), joinFast: !(msg && msg.joinFast === false), freshMs: msg && msg.freshMs, starmapTries: msg && msg.starmapTries };
    const sm = typeof pinnedJson === 'string' ? JSON.parse(pinnedJson) : await starmap(mode, ledger, starmapOpts);
    const w = buildPinnedWorld(sm, seed);
    log(`[hunt] room map ${w.roomMap.mapId.slice(0, 12)} · sig ${w.roomMap.worldSig} · ${w.source}${typeof pinnedJson === 'string' ? ' · reused pin' : ''} · ${w.roomMap.json.length}B`);
    const nR = (w.ravens || []).length;
    if (lastRavenCount != null && nR > lastRavenCount) {
      log(`[hunt] новые вороны на карте: было ${lastRavenCount}, стало ${nR} (+${nR - lastRavenCount}) — планеты с этой сессии`);
    } else if (lastRavenCount != null && nR < lastRavenCount) {
      log(`[hunt] воронов на карте меньше: было ${lastRavenCount}, стало ${nR}`);
    }
    lastRavenCount = nR;
    return w;
  };
  const cfg = ticketConfig();
  let tickets = null;
  if (process.env.SHEVR === '1' && !tickets) {   // SH+Evr: hook bank desk, no POOL_SEED anywhere
    tickets = createShevrDesk({ cfg: shevrConfig(process.env), log, notify });
    try { void tickets.refreshBuckets?.(); } catch {}
    log(`[shevr] SH+Evr desk · pool ${tickets.pool} · ticket ${tickets.price} XAH · ${tickets.networkId === 21337 ? 'MAINNET' : 'testnet'} ${tickets.networkId}`);
  }
  if (cfg.liveWanted && !cfg.live) log('[xahau] LIVE_TICKETS=1, но не хватает: ' + cfg.missing.join(', ') + ' — билет остаётся заглушкой');
  if (cfg.live && !tickets) {
    try {
      tickets = createLiveDesk({
        log,
        auditFile: process.env.XAHAU_AUDIT || fileURLToPath(new URL('./data/xahau-payments.jsonl', import.meta.url)),
        queueFile: process.env.PAYOUT_QUEUE || fileURLToPath(new URL('./data/pending-payouts.json', import.meta.url)),
      });
      if(typeof tickets.flushPending==='function'){const flush=tickets.flushPending.bind(tickets);tickets.flushPending=async(...args)=>{const before=tickets.queue.open(),rows=await flush(...args);try{for(const r of rows||[]){if(r.kind==='refund')continue;const item=before.find(it=>it.address===r.address&&Number(it.balance)===Number(r.balance));ops('payout',{session:item?.session||null,address:r.address||null,balance:r.balance??null,drops:r.drops??null,txid:r.txid||null,ok:!!r.ok,why:r.why||null,result:r.result||null,queued:!!r.queued,already:!!r.already});}}catch{}return rows;};}
      log(`[xahau] testnet · пул ${cfg.pool} · билет ${cfg.price} XAH (${cfg.ticketDrops} drops) · расчёт Payment, хук ещё не установлен`);
      // выплаты автоматические: всё, что не дошло до рестарта, шлём сразу при старте и потом каждые 3 мин
      const open = tickets.queue.open();
      if (open.length) log(`[xahau] очередь выплат: ${open.length} не оплачено (◉${open.reduce((a, it) => a + (Number(it.balance) || 0), 0)}) — отправляю автоматически`);
      void tickets.flushPending().then(rows => {
        for (const r of rows || []) if (r.ok) log(`[xahau] очередь: ${r.address} ◉${r.balance} оплачено ${r.txid}`);
      }).catch(e => log('[xahau] очередь выплат: ' + e.message));
      tickets.startAutoFlush();
    } catch (e) { log('[xahau] касса не поднялась: ' + e.message);throw e; }
  }
  // Только для e2e: OFFLINE=1 + MOCK_TICKETS=1 — касса с фальшивым Xaman (QR/ссылка есть, подписи нет → допуска нет).
  if (!tickets && process.env.OFFLINE === '1' && process.env.MOCK_TICKETS === '1') {
    const { createTicketDesk } = await import('./xahau/desk.mjs');
    const mcfg = { ...cfg, live: true, pool: cfg.pool || 'rshuntDAo3451etRiKw18juAknirjTtsnL' };
    let n = 0;
    const qr = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#000"/></svg>');
    const made = new Map();
    const payer = process.env.MOCK_TICKET_PAYER || '';   // e2e: все payload «подписаны» этим аккаунтом (ворон или нет)
    const xumm = {
      createPayload: async (txjson) => { const uuid = 'mock-' + (++n); made.set('TX' + uuid, txjson); return { uuid, web: 'https://xumm.app/sign/' + uuid, qr, deeplink: 'xumm://sign/' + uuid, ws: null }; },
      // MOCK_TICKET_CANCEL=1: первый payload «отклонён в Xaman» — e2e кнопки «Оплатить снова»
      getPayload: async (uuid) => (process.env.MOCK_TICKET_CANCEL === '1' && uuid === 'mock-1') ? { meta: { cancelled: true } }
        : payer ? { meta: { signed: true }, response: { txid: 'TX' + uuid, account: payer } } : { meta: { signed: false } },
    };
    const fetchTx = async (txid) => made.has(txid) ? { ...made.get(txid), Account: payer, hash: txid, validated: true, meta: { TransactionResult: 'tesSUCCESS' } } : null;
    tickets = createTicketDesk({ cfg: mcfg, xumm, fetchTx, submit: async () => ({ ok: false }), log, pollMs: 60000 });
    log('[xahau] MOCK_TICKETS=1 — фальшивая касса (только тесты)');
  }
  const shipOwnership = createShipNfts({ cfg });   // тот же разбор, что /api/ship-nfts (Issuer = хук минта, кэш 60 с)
  // t1037u: журнал операций — каждая выплата / возврат / допуск билета с tx и drops (data/ops-audit.jsonl)
  if (tickets) {
    const pick = r => ({ address: r && r.address || null, balance: r && r.balance != null ? r.balance : null, drops: r && r.drops != null ? r.drops : null, txid: r && r.txid || null, ok: !!(r && r.ok), why: r && r.why || null, result: r && r.result || null, queued: !!(r && r.queued), already: !!(r && r.already) });
    if (typeof tickets.payoutAll === 'function') { const f = tickets.payoutAll.bind(tickets); tickets.payoutAll = async (payouts, session, ...rest) => { try { ops('payout-send', { session, rows: (payouts || []).map(pick) }); } catch (_) {} const rows = await f(payouts, session, ...rest); try { for (const r of rows || []) ops('payout', { session, ...pick(r) }); } catch (_) {} return rows; }; }   // t1813: pass opts.final through
    if (typeof tickets.refundTicket === 'function') { const f = tickets.refundTicket.bind(tickets); tickets.refundTicket = async (rec, why) => { let res; try { res = await f(rec, why); return res; } finally { try { if(!res?.refundStatus||['validated','failed'].includes(res.refundStatus))ops('ticket-refund', { address: rec && (rec.payer || rec.address) || null, tx: rec && rec.tx || null, drops: rec && (rec.drops || rec.amount) || null, session: rec && rec.session || null, why, ok: !!(res && res.ok), refundTx: res && (res.txid || res.tx) || null, result: res && res.result || null,refundStatus:res?.refundStatus||null }); } catch (_) {} } }; }
    // t1274u: unmatched incoming bank payment → ops audit (alerts watcher e-mails crew); held in .data/receipt-review.json
    if (typeof tickets.setUnmatchedHandler === 'function') tickets.setUnmatchedHandler(x => { try { ops('payment-unmatched', { tx: x.hash, from: x.from, drops: x.drops, tag: x.tag, ledger: x.ledger, reason: x.reason }); } catch (_) {} });
    if (typeof tickets.admit === 'function') { const f = tickets.admit.bind(tickets); tickets.admit = rec => { const was=!!rec?.admitted,result=f(rec);if(!was&&rec?.admitted)try { ops('ticket-admit', { address: rec && (rec.address || rec.payer) || null, tx: rec && rec.tx || null, drops: rec && (rec.drops || rec.amount) || null, session: rec && rec.session || null }); } catch (_) {} return result; }; }
  }
  const R = createRoom({ loadWorld, log, bank, skipLobby, tickets, userTokenOf, rememberUserToken, instructionLanguageOf, shipOwnership, leaders, takeOverOk, authOk, authLive, profileNameOf, audit, ops, notify, integrity, analytics, maintenance, sessionPlat, sessionMaps, send: (c, msg) => { if (c.readyState === 1){const text=JSON.stringify(msg);c.send(text);} } });
  rememberOdinTypes(R.room.world);
  const _ensureWorld = R.ensureWorld.bind(R);
  R.ensureWorld = async function (...a) { const r = await _ensureWorld(...a); rememberOdinTypes(R.room.world); return r; };
  function emitPayoutRows(session, rows) {
    const msg = { t: 'payout', session, payouts: rows || [] };
    const sendPeer = (c, m) => { if (c && c.readyState === 1) { try { c.send(JSON.stringify(m)); } catch (_) {} } };
    for (const p of payoutClients.get(session) || []) sendPeer(p, msg);
    try { for (const p of R.room.peers.values()) if ((rows || []).some(r => r && r.address === p.address)) sendPeer(p, msg); } catch (_) {}
  }
  if (tickets?.setBlacklistChecker) tickets.setBlacklistChecker(addr => odinTypes.get(addr) === 'blacklist');
  if (tickets?.setPayoutListener) tickets.setPayoutListener(update => { try { emitPayoutRows(update && update.session, update && update.rows); } catch (e) { log('[xahau] payout-update ' + (e && e.message)); } });
  if(tickets?.setReceiptHandler){tickets.setRavenChecker?.(a=>!!((R.room.world&&C.isRaven(R.room.world,a))||odinHolder(a)));tickets.setReceiptHandler(rec=>R.notePayment(rec),()=>R.ensureWorld({mode:'active'}));void tickets.recoverReceipts().catch(e=>log('[receipt recovery] '+e.message));}
  // t1301u: Origin allow-list for browsers (cross-site pages cannot drive a player's socket); non-browser clients send no Origin.
  const allowOrigin = (() => { const list = origins || String(process.env.HUNT_ORIGINS || 'https://spacehunt.space,https://www.spacehunt.space').split(/[\s,]+/).filter(Boolean); return o => !o || list.includes(o) || (process.env.OFFLINE === '1' && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(o)); })();
  const realIp = req => { const peer = String(req.socket && req.socket.remoteAddress || ''); if (/^(127\.|::1$|::ffff:127\.)/.test(peer)) { const last = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean).pop(); if (last && last.length <= 64 && /^[0-9a-fA-F:.]+$/.test(last)) return last; } return peer || null; };
  const wsCount = new Map(); let wsAll = 0;
  server.on('upgrade', (req, sock, head) => {
    try {   // t1301u C1: a malformed request-target closes this socket, it never throws out of the listener
      let u; try { u = new URL(req.url, 'http://x'); } catch { sock.destroy(); return; }
      if (u.pathname !== '/ws/hunt') { if (u.pathname === '/ws/comms') return; sock.destroy(); return; }   // t926: /ws/comms — comms-server.mjs
      if (!allowOrigin(req.headers.origin)) { try { sock.write('HTTP/1.1 403 Forbidden\r\n\r\n'); } catch {} sock.destroy(); return; }
      const ip = realIp(req) || 'unknown';
      if ((wsCount.get(ip) || 0) >= wsPerIp || wsAll >= wsTotal) { try { sock.write('HTTP/1.1 429 Too Many Requests\r\n\r\n'); } catch {} sock.destroy(); return; }   // t1301u M3
      wss.handleUpgrade(req, sock, head, ws => {
        wsCount.set(ip, (wsCount.get(ip) || 0) + 1); wsAll++; ws._ipKey = ip;
        ws.once('close', () => { wsAll--; const n = (wsCount.get(ip) || 1) - 1; if (n <= 0) wsCount.delete(ip); else wsCount.set(ip, n); });
        wss.emit('connection', ws, req);
      });
    } catch (e) { log('[hunt] upgrade ' + (e && e.message)); try { sock.destroy(); } catch {} }
  });
  wss.on('connection', (ws, req) => {
    const nativeSend=ws.send;ws.send=function(data,...args){analytics?.countWs('out',Buffer.isBuffer(data)?data.length:Buffer.byteLength(String(data)));return nativeSend.call(this,data,...args);};
    ws._ip = (req && realIp(req)) || null;   // t1028u · t1301u: last XFF from Caddy only (first entry is client-controlled)
    analytics?.wsConnect();ws.isAlive=true;ws.on('pong',()=>{ws.isAlive=true;if(ws._pingAt!=null)analytics?.rtt(monoNow()-ws._pingAt);});
    let joining = false; const ingress={n:200,at:monoNow()};
    ws.on('message', async raw => {
      analytics?.countWs('in',raw.length);
      if(!budget(ingress,100,200,monoNow()))return; // pre-parse transport flood bound, no IP/wallet ban
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'join') {
        if (joining || ws.joined) return; joining = true;
        // t1193u: full maintenance — no world build, no admission; any client version gets the reason, new clients open /maintenance
        if(maintenance&&maintenance.closed()){try{ws.send(JSON.stringify({t:'reject',code:'maintenance',maintenance:{mode:'maintenance',newHunts:false},reason:'Обновляем игру. Вход временно закрыт. Попробуйте позже.'}));}catch{}joining=false;setTimeout(()=>{try{ws.close(4004,'maintenance');}catch{}},100);return;}
        // t1181 v3: plasma 2 = client renders the delayed-bolt release; t1227u map 1 = client presents room-map identity. Older cached clients get the existing update-required reload
        if(m.protocol!==2||m.plasma!==2||m.map!==1){ws.send(JSON.stringify({t:'reject',code:'session-dead',updateRequired:true,minProtocol:2,reason:'Нужна новая версия игры. Обнови страницу (Ctrl+F5; на телефоне — перезагрузка вкладки). Новый вход/подпись для обновления не нужны.'}));joining=false;setTimeout(()=>{try{ws.close(4002,'update-required');}catch{}},100);return;}
        // t1022u: окно помечаем кошельком входа (authAddress) и его sid; погашенный sid в сектор не пускаем
        const hasAuth = typeof m.authAddress === 'string' && m.authAddress;
        ws._authAddr = hasAuth ? m.authAddress : (typeof m.address === 'string' ? m.address : null); ws._authSid = typeof m.sid === 'string' ? m.sid : null; ws._cid = typeof m.cid === 'string' ? m.cid.slice(0, 64) : null;
        ws._verAddr = (authLive && hasAuth && ws._authSid && authLive(m.authAddress, ws._authSid)) ? m.authAddress : null;   // t1301u H1: the only trusted wallet of this socket
        if (authGate && !authGate(hasAuth ? m.authAddress : '')) { log(`[auth] join без входа из allowlist отклонён (${short(String(m.authAddress || m.address || '?'))})`); audit('join-allowlist-deny', { address: m.address || null, authAddress: m.authAddress || null, cid: ws._cid, ip: ws._ip }); try { ws.send(JSON.stringify({ t: 'reject', code: 'auth-closed', reason: 'Space Hunt is closed for a mainnet test. Back soon.' })); } catch {} joining = false; setTimeout(() => { try { ws.close(4003, 'allowlist'); } catch {} }, 200); return; }
        if (hasAuth && authOk && !authOk(m.authAddress, ws._authSid || '')) { log(`[auth] ${short(m.authAddress)} — join со старым sid отклонён`); audit('join-revoked-sid', { address: m.authAddress, sid: ws._authSid, cid: ws._cid, ip: ws._ip }); try { ws.send(JSON.stringify({ t: 'authRevoked', reason: 'Вход этим кошельком выполнен на другом устройстве' })); } catch {} joining = false; setTimeout(() => { try { ws.close(4001, 'auth'); } catch {} }, 200); return; }
        await R.join(ws, m); joining = false; return;
      }
      // t1047u: погашенный sid — выбиваем из сектора без SSE (фон убил EventSource)
      if (authOk && ws._authAddr && typeof ws._authSid === 'string' && ws._authSid && !authOk(ws._authAddr, ws._authSid)) {
        try { ws.send(JSON.stringify({ t: 'authRevoked', reason: 'Вход этим кошельком выполнен на другом устройстве' })); } catch {}
        setTimeout(() => { try { ws.close(4001, 'auth'); } catch {} }, 200); return;
      }
      R.handle(ws, m);
    });
    ws.on('close',()=>{analytics?.wsClose();R.leave(ws);});
  });
  const iv = setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws._pingAt=monoNow();ws.ping(); } catch {} } }, 20000);
  const clockIv = setInterval(() => { try { R.tick();analytics?.phase(R.room.phase,R.room.session); } catch (e) { analytics?.error('hunt-tick',e); log('[hunt] tick ' + (e && e.message)); } }, 1000);
  const combatIv = setInterval(() => { try { R.combatTick(); } catch(e) { analytics?.error('combat',e);log('[hunt] combat '+e.message); } }, 50);
  const roamIv = setInterval(() => { try { R.roamTick(); } catch (e) { analytics?.error('roam',e);log('[hunt] roam ' + (e && e.message)); } }, ROAM_TICK_MS);   // бродячие Wardspike — общие для всех
  // t1047u: раз в 2 с проверяем sid у живых WS — сектор-кик без SSE, если вход уже на другом устройстве
  const authIv = setInterval(() => {
    if (!authOk) return;
    for (const ws of wss.clients) {
      if (ws.readyState !== 1 || !ws._authAddr || typeof ws._authSid !== 'string' || !ws._authSid) continue;
      if (authOk(ws._authAddr, ws._authSid)) continue;
      try { ws.send(JSON.stringify({ t: 'authRevoked', reason: 'Вход этим кошельком выполнен на другом устройстве' })); } catch {}
      setTimeout(() => { try { ws.close(4001, 'auth'); } catch {} }, 200);
    }
  }, 2000);
  server.on('close', () => { clearInterval(iv); clearInterval(clockIv); clearInterval(roamIv); clearInterval(combatIv); clearInterval(authIv); });
  log('[hunt] онлайн-охота воронов: ws /ws/hunt' + (R.room.skipLobby ? ' · SKIP_LOBBY' : ' · лобби 30с+20с') + (tickets && tickets.live ? ' · LIVE_TICKETS testnet' : ''));
  // t1019u: новый Xaman SignIn этого кошелька на другом устройстве — старые окна на экран входа
  const authRevoked = (address, keepSid) => { let n = 0; for (const ws of wss.clients) if (ws._authAddr === address && ws.readyState === 1 && !(keepSid && ws._authSid === keepSid)) { try { ws.send(JSON.stringify({ t: 'authRevoked', reason: 'Вход этим кошельком выполнен на другом устройстве' })); n++; } catch {} } if (n) log(`[auth] ${short(address)} — вход на новом устройстве, выбито окон: ${n}`); return n; };
  return Object.assign(R, { ticketStatus: () => publicTicketInfo(ticketConfig()), authRevoked, shevrStatus: () => (tickets && tickets.shevr ? tickets.status() : null) });
}
