import './wallet-scope.mjs?v=t2804v1-t2805v1';   // t2804: FIRST import: at load it adopts / clears the unkeyed per-wallet browser state before anything reads it
import * as WalletScope from './wallet-scope.mjs?v=t2804v1-t2805v1';
import { createFaqUI } from './faq-ui.js';
import { fetchHuntSettlement, sidFromSession, nodePayoutState } from './hunt-settle.mjs?v=t2640-audit-v1-t2800-v4-t2801v3';   // t2640: public ledger settlement
import { inferScreen, applyScreenDom, touchAllowedFor, inHuntClass, HUB_SCREENS } from './screen-state.js?v=t1874-screens-v2-t1875-nodelay-v1-t1876-specfly-v1-t1887-mint-v1';   // t1869u: one screen at a time
import { hullReply, nftFromSid, nftPending, grantText } from './hull-sync.mjs?v=t2800-v4-t2801v3';   // t2800 v3: node 'hull' reply -> client actions (one owner); t2801: + the nftHullsFromSid threshold, the 'applies from hunt #N' verdict, the granted-hull text
import { createFairPlayUI, explorerOriginFor, explorerTxUrl } from './fair-play.js?v=t1572-fairplay-v1-t1578-palette-v1-t1580-gyrohide-v1-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1-t1807-notestnet-v1-t2800-v1-t2806v1';   // t1572u
import { initVersionBadge, refreshVersionBadge } from './version-ui.js?v=t1287-ver-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1-t2615-beta-v1';
import { initBankBadge, setBankBadge } from './bank-badge.js?v=t2700u-carry-v1-t2655-pot-v1-t1351-bank-v1-t1362-bankcount-v1-t1403-bankcount-v1-t1414-banksplit-v1-t1416-bankcenter-v1-t1418-reserve-v1-t1420-bankwide-v1-t1432-nonext-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1-t1813-v05-v1-t1921-zerohint-v1-t1922-framefit-v1-t1925-baywiden-v1-t1926b-frameh-v1-t1927-vaultmid-v1-t1928-rowsdown-v1-t2560-hunt108-v1';   // t1351u: lobby «Космический банк» badge (variant A); t1414u bank split
import { initAutonomyPanel } from './autonomy-panel.mjs?v=t2800-v4-t2801v3';   // t2800: lobby 'lives on its own on Evernode' panel under the bank badge
// Космическая охота · 3D-космос воронов. Мир = starmap Odin's Eye (через прокси serve.mjs) → звёзды-аккаунты на плоском торе.
// Оси: логика (x, y — плоскость тора, z — высота) → Three.js (X = x, Z = y, Y = z). Рендер 3×3 копии сектора, шва нет.
import * as THREE from 'three';
import { pmSample, pmStep } from './peer-motion.mjs?v=t1781-peermotion-v1-t2283-smooth-v1-t2350-finish-smooth-v1-t3048v1';   // t1781u: плавное движение чужих кораблей при рваном приходе пакетов
import { ckLeft, huntShownMs } from './hunt-clock.mjs?v=t2370-s71-v1-t2497-wait-v7';   // t2370: one clock helper for HUD / hub bar / modal
import { createSky } from './sky-bg.js?v=t1399-sky-b-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1';   // t1399u: бесшовное небо
import {createVolleyPlan,predictedVolley,createPlasmaView,createHitBudget} from './plasma-authority-ui.mjs?v=t1229-own-origin-v1-t1381-range1200-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1562-boostplasma-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1-t2721u-s121-v3';   // t1381u: life cap 2→3 s (R_HIT 1200 / 540 = 2.22 s)
import { ASSIST_CONE, ASSIST_BLEND, LOCK_CONE, LOCK_BREAK, TURN_ASSIST, nudgeDir, pickConeTarget, leadDir, lockStillValid } from './aim-assist.mjs?v=t1509-aimassist-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1';   // t1509u: touch aim assist
import { createUnloadAck, unloadDenyText } from './unload-ack.mjs?v=t2803v1-t2803v2';   // t2803
import {createServerAnalyticsUI} from './server-analytics-ui.mjs?v=t1449-ravendenied-v1-t1465-explorerlink-v1-t1467-walletnames-v1-t1506-signinplat-v1-t1509-aimassist-v1-t1527-mail-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1568-reviewack-v1-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1629-adminstats-v1-t1631-suspectack-v1-t1632-sessionsmaponly-v1-t1633-scrollstyle-v1-t1636-suspectackoverview-v1-t1639-ticketclose-v1-t1641-lostbank-v1-t1642-sessmapfit-v1-t1643-statstrim-v1-t1644-sessmapsize-v1-t1644-sessmapsize-v1b-t1644-sessmapsize-v1c-t1645-hitflashB-v1-t1693-walletmint-v1-t1807-notestnet-v1-t2802v5-t2803v1-t2803v2-t2805v2-t2806v1';
import{createSectorFullUI}from'./sector-full-ui.mjs?v=t1578-palette-v1-t1580-gyrohide-v1-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1';
import{createRavenGateUI}from'./raven-gate-ui.mjs?v=t1450-ravengate-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1';
import DOCK_NAMES_SNAPSHOT from './dock-names-snapshot.mjs?v=t1521-docknames-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1-t2802v5';   // t1521u: dock name fallback until /api/dock-names is live   // t1450u: no-raven-licence popup
const ravenGateUI=createRavenGateUI({onSpectate:()=>{clearHubChosen();hideMenus();pickRole('spectator');}});
import * as RMx from './room-map.mjs?v=t1227-room-map-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1-t1836-warmmap-v1';   // t1227u: authoritative room map
var plasmaUI=null,serverAnalytics=null,sectorFullUI=null;
import * as NFT from './nft-ships.js?v=t1319-trireme-nozzle-v1-t1324-chrysalis-v1-t1344-nozzles-v1-t1352-rarity-v1-t1358-guard-v1-t1354-opaque-v1-t1355-softshell-v1-t1356-lanterns-v1-t1357-ring-v1-t1370-hookfang-plate-v1-t1371-chrysalis-pulse-v1-t1377-hookfang-red-v1-t1379-chrysalis-arc-v1-t1380-chrysalis-glow-v1-t1389-hookfang-wave-v1-t1396-hookfang-seamsC-v1-t1406-hookfang-glow2x-v1-t1408-bridges-v1-t1409-boostjet2x-v1-t1412-bridges2-v1-t1417-ringwobble-v1-t1421-ringbob-v1-t1422-catnozzle-v1-t1423-ringeuler-v1-t1433-arrow-fire-v1-t1434-insectbridge-v1-t1436-arrowengines-v1-t1437-chrysalisbridge-v1-t1438-crewloop-v1-t1439-hookfangbridge-v1-t1440-bridgelight-v1-t1443-bridgelod-v1-t1444-hookfanglightD-v1-t1446-waspeyeseal-v1-t1445-domescreens-v1-t1448-wasparmorD-v1-t1452-chrysalislightD-v1-t1513-tailbreath-v1-t1516-tailclear-v1-t1517-corewindow-v1-t1518-petalrest-v1-t1532-petalfix-v1-t1533-coreniche-v1-t1539-hullgap-v2-t1544-petalrelief-c-v1-t1545-twinsym-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1559-trireme-opaque-v1-t1562-boostplasma-v1-t1563-nowraptext-v1-t1564-machflame-v1-t1566-dockstop-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1568-reviewack-v1-t1572-fairplay-v1-t1574-lobbynolabel-v1-t1575-fairplaygold-v1-t1578-palette-v1-t1580-gyrohide-v1-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1611-gyropc-v1-t1610-chrysalisfix-v1-t1612-idlenozzleB-v1-t1613-nozzlevibeC-v1-t1626-sessionmapA-v1-t1629-adminstats-v1-t1631-suspectack-v1-t1632-sessionsmaponly-v1-t1633-scrollstyle-v1-t1635-sessmapempty-v1-t1636-suspectackoverview-v1-t1639-ticketclose-v1-t1641-lostbank-v1-t1642-sessmapfit-v1-t1643-statstrim-v1-t1644-sessmapsize-v1-t1644-sessmapsize-v1b-t1644-sessmapsize-v1c-t1645-hitflashB-v1-t1696-ufolights-v1-t1702-ufoglow-v1';   // 20 NFT-корпусов минта: 3D, выстрелы, статы карточки = статы в игре (nft-ships/README.md)
import { getOwnedShipIds, getOwnedShipCounts, ownershipNote, NFT_SHIP_OWNERSHIP_STUB, clearOwnedCache, shipIdFromMintUri } from './nft-ownership.js?v=t1889-reveal-v1';   // владение корпусами: только mainnet rMint
import { shipCardState, shipPickerBanner, canSelectShip } from './ship-picker-logic.mjs';   // t1117u: база всегда доступна; NFT — по владению
import { fetchPlayerDock, dockView, watchDock } from './dock-wait-ui.mjs?v=t2802v5';   // t2802 item 1: node dock state (contract), map only on nodes without the route
import { applyTempDocks } from './temp-docks.mjs?v=t2802v5';   // t2802 v3: the node's own temp-dock map function (byte copy)
import { welcomeDocks, roleFor } from './hunt-docks.mjs?v=t2802v5-t2803v2';   // t2802 v3: welcome docks + no-dock role
import { createVigSource } from './vig-source.mjs?v=t2802v5';   // t2802 items 7-8: one Vigilance source (live /api/starmap, world vig on old nodes)
import { parseTicketInfo, payNoteFill } from './tickets-info.mjs?v=t2802v5';   // t2802 item 3: /api/tickets checked field by field
const VIG = createVigSource(), vigOf = VIG.vigOf;
import { createHuntWaitBlock } from './hunt-wait-block.mjs?v=t2497-wait-v7-t2625-hud-v1-t2627-timer-v1-t2721u-s121-v3-t2800-v4-t2801v3';
import { flow as FLOW, PH as FPH, sidNum as fSid } from './session-flow.mjs?v=t2714u-flow-v2-t2721u-s121-v3-t2800-v4-t2801v3';   // t2714u: ONE session flow (phase, deadline, clock, pot, finished sids)
import { createIdleCountdown, createIdleUI } from './idle-countdown.mjs?v=t2638-idle-v1';   // t2638: node-owned idle countdown (pause menu + HUD banner <= 30 s)   // t2497: post-payment waiting block, sector not rendered behind it
const HW = { snaps: 0, lastSnap: 0, firstSnap: 0, since: 0, readyFor: null, huntSess: null };   // t2497
import { applyMintSupplyDom } from './mint-supply-ui.mjs';   // t1119u: MINT badge — numbers only, label preserved
import * as Profile from './player-profile.js';   // профиль: имя в игре + выбранный корпус (localStorage по аккаунту)
import { attachSessionMap } from './session-map-ui.mjs?v=t1626-sessionmapA-v1-t1632-sessionsmaponly-v1-t1633-scrollstyle-v1-t1635-sessmapempty-v1-t1639-ticketclose-v1-t1641-lostbank-v1-t1642-sessmapfit-v1-t1643-statstrim-v1-t1644-sessmapsize-v1-t1644-sessmapsize-v1b-t1644-sessmapsize-v1c-t1645-hitflashB-v1-t2806v1';   // t1626u: session list + 2D map in stats

import { guardMesh, GUARD_HIT_R } from './guard-ships.js?v=t1358-guard-v1-t1405-guards-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1610-chrysalisfix-v1-t1612-idlenozzleB-v1-t1613-nozzlevibeC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1';
import { CAM_ZOOM_DEFAULT, CAM_ZOOM_MIN, CAM_ZOOM_MAX, wheelZoom, smoothZoom, pushCameraClear, CAM_NEAR, CAM_CLEAR_PAD, CAM_PUSH_MAX } from './cam-zoom.mjs?v=t1364-camhit-v1-t1430-zoomin-v1-t1435-zoom70-v1-t1546-holonozzle-v1-t1552-seethru-v1-t1554-domerelief-v1-t1550-rodpulse-v1-t1551-glowfade-v1-t1555-noscale-v1-t1558-lancewave-v1-t1556-portdots-v1-t1557-scarabgaps-v1-t1560-lancepingpong-v1-t1565-lancearcs-v1-t1567-lancearcs-v2-t1585-mantaB-v1-t1598-catamaranB-v1-t1599-domeC-v1-t1600-mantaC-v1-t1601-beetleC-v1-t1626-sessionmapA-v1-t1645-hitflashB-v1';   // t1364u/t1430u/t1435u: колёсико — обзор 0.3…1.5, по умолчанию 1.0
import { lootCapsuleMesh, updateLootCapsule, pulseLootCapsules } from './loot-capsule.js';
import { attachAppearance } from './appearance-v2.mjs?v=t2995-persistent-v1';
import { attachGuardAppearance, appearing as psGuardAppearing } from './appearance-guards.mjs?v=t3006-guards-v1';   // captain 18.12 18:43
import { createPersistentClient, createPersistentModeController } from './persistent-protocol.mjs?v=t2995-persistent-v1-t3032v8-t3048v1-t3051v1-t3053v1';   // persistent sector client protocol (inert until the node sends ps-* messages)   // persistent sector: variant 2 appearance for new treasures and temporary docks   // t819u: клад = 3D-капсула B «Кристалл» (процедурно)
import { eyeSurfaceTextures, eyeAtmosphereMaterial } from './eye-planet.js?v=t1697-eyeglow-v1';   // t803u: детальная вращающаяся поверхность Eye (процедурно)   // стражи клада: процедурный 3D-корпус Wardspike (эскиз A)
const C = window.Cosmos, L = C.L;
// t760u: значки UI — SVG из спрайта #icoSprite (index.html) вместо эмодзи; icons(html) меняет глыфы в готовом HTML, setIco(el, text) — для простого текста (экранирует)
const ICO_MAP = { '🔊': 'sound', '📊': 'stats', '⏻': 'exit', '⏏': 'endsession', '👁': 'spectator', '🐦': 'hunter', '🎟': 'ticket', '☰': 'menu', '▶': 'play', '↻': 'retry', '⌂': 'hub', '⏳': 'wait', '☠': 'death', '💀': 'death', '◆': 'forge', '🔒': 'lock', '⚠': 'warn' };
const ICO_RE = /(🔊|📊|⏻|⏏|👁|🐦|🎟|☰|▶|↻|⌂|⏳|☠|💀|◆|🔒|⚠)\uFE0F?/gu;
function ico(n) { return `<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`; }
function icons(h) { return String(h == null ? '' : h).replace(ICO_RE, (m, g) => ico(ICO_MAP[g])); }
function setIco(el, t) { if (el) el.innerHTML = icons(globalThis.SpaceHuntI18n.localizeText(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])); }
const qs = new URLSearchParams(location.search);
// t864u: PR-трейлер — ?trailer=1 = офлайн-соло охотник, сразу в бою у клада со стражами (без сети, билетов и XAH). ?start=0 — через меню.
const TRAILER = qs.get('trailer') === '1';
if (TRAILER) { qs.set('solo', '1'); if (!qs.get('role')) qs.set('role', 'hunter'); if (!qs.get('start')) qs.set('start', '1'); }
// t864u: трейлер — EN-патч UI грузится сам (?en=0 — выключить)
if (TRAILER && qs.get('en') !== '0') { const s = document.createElement('script'); s.src = '/pr-trailer/en-patch.js?v=' + Date.now(); document.head.appendChild(s); }
// t824u F: отладка (связи, TX-кометы, фикстура, радиусы, скорость стражей, полный адрес цели, ?skipLobby) — только ?debug=1 или F3
let DEBUG = qs.get('debug') === '1';
document.body.classList.toggle('dbg', DEBUG);
const qn = (k, d) => { const v = qs.get(k); return v !== null && v !== '' && isFinite(+v) ? +v : d; };
const R_SHOP = Math.max(10, +qs.get('shopRadius') || C.SHOP_RADIUS);
// агро = дальность огня (капитан: «равнозначно»): ОДНО число, меряется до корпуса стража с обеих сторон (?hitRadius= или ?aggroRadius=)
const R_COMBAT = Math.max(20, qn('hitRadius', qn('aggroRadius', C.R_HIT || C.AGGRO_RADIUS || 1200)));
const R_AGGRO = R_COMBAT;
const R_GUARD_DRAW = Math.max(R_AGGRO * 4, +qs.get('guardDraw') || 5000);  // корпуса охотников с этой дистанции
const R_GUARD_FADE = R_GUARD_DRAW * 1.2;
const LOOT_FOG_U = 10000;   // t839u: туман клада — радар, миникарта, 3D-маяк, орбиты стражей клада, Tab-цель (капитан t823/t838/t839)
// страж клада виден, только если он в тумане ≤ LOOT_FOG_U; исключения: страж уже в бою со мной (e.active) и бродяги (n.roam — без клада, ничего не выдают)
function guardSeen(e, d) { return !!(e && (e.active || e.n.roam)) || d <= LOOT_FOG_U; }                                  // деспаун чуть дальше (гистерезис)
const GUARD_SPEED = Math.max(5, +qs.get('guardSpeed') || C.GUARD_SPEED);
const sfx = (n, v, r) => { try { window.Sfx && window.Sfx.play(n, v, r); } catch (_) {} };   // звук: sfx.js, ошибки не ломают игру
const sfxLoop = (n, l) => { try { window.Sfx && window.Sfx.loop(n, l); } catch (_) {} };
// дуэль: корпуса, урон и дальность (меняются ?playerHp= ?guardHp= ?dmgOut= ?dmgIn= ?hitRadius= ?guardFire=)
const R_HIT = R_COMBAT;   // = R_AGGRO
// Будущий апгрейд оружия в магазине: автозахват стражей. Сейчас выкл — только прицел.
var _selfUnlock = 0;   // t763u: программный exitPointerLock (не Esc)
const AUTO_LOCK = false;   // TODO shop: купить автозахват охраны

const PLAYER_HP = Math.max(1, Math.round(qn('playerHp', C.PLAYER_MAX_HP))); C.HULLS[0].hp = PLAYER_HP;
const GUARD_HP = Math.max(1, Math.round(qn('guardHp', C.GUARD_HP)));
const gHp = t => (t && t.guardHp) || GUARD_HP;
const DMG_OUT = Math.max(1, qn('dmgOut', C.DMG_PLAYER));
const DMG_IN = Math.max(0, qn('dmgIn', C.DMG_GUARD));
const GUARD_FIRE = Math.max(0.2, qn('guardFire', C.GUARD_FIRE));
const FOG = +qs.get('fog') || 0.00007;   // мягче — дальние вороны читаются лучше
// безопасная зона у родного ворона / Eye (?safeRadius=) и выпуск космического банка через N книг (?bankBooks=)
const R_SAFE = Math.max(0, qn('safeRadius', C.SAFE_RADIUS));
const BANK_BOOKS = Math.max(1, Math.round(qn('bankBooks', C.BANK_BOOKS)));
let MODE = 'active';  // капитан: связи всегда active (M не переключает на funding)
const $ = id => document.getElementById(id);

// ---------- данные ----------
async function loadStarmap(mode, ledger) {
  ledger = ledger || qs.get('ledger');
  const lq = ledger ? '&ledger=' + encodeURIComponent(ledger) : '';
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const to = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
  try {
    const r = await fetch(`/api/starmap?mode=${mode}${lq}`, ctrl ? { signal: ctrl.signal } : {});
    if (!r.ok) throw 0;
    const j = await r.json(); if (!j.nodes) throw 0;
    return j;
  } catch {
    const j = await (await fetch(`./fixtures/starmap-${mode}.json`)).json(); j._source = 'fixture';
    try { C.mergeLicenses(j, await (await fetch('./fixtures/licenses.json')).json()); } catch (_) {}   // краска воронов офлайн
    return j;
  } finally { if (to) clearTimeout(to); }
}
if ($('hudtxt')) $('hudtxt').textContent = globalThis.SpaceHuntI18n.t("m0001");
// вселенная комнаты онлайн-охоты: в секторе есть вороны → их сид и книга; пусто → сервер выдаёт новый случайный сид
async function loadRoomSeed() {
  if (qs.get('solo') === '1' || qs.get('seed')) return null;
  try { const r = await fetch('/api/hunt-room', { cache: 'no-store' }); if (!r.ok) return null; const j = await r.json(); return j && C.isRandomSeed(j.seed) ? j : null; } catch { return null; }
}
// t1227u: the room's own pinned map bytes + seed (one response). solo / explicit ?seed= keep the local path.
// t1875: no artificial wait. Use /api/hunt-map at once when it answers; otherwise the public star map,
// with no retry timer. A later join still reloads into the official pin when the room publishes one.
if (window.__loadMsg) window.__loadMsg(globalThis.SpaceHuntI18n.t("m0002"));
if ($('hudtxt')) $('hudtxt').textContent = globalThis.SpaceHuntI18n.t("m0003");
const LOCAL_WORLD = qs.get('solo') === '1' || !!qs.get('seed');
const ROOM = await loadRoomSeed();
let RMAP = null;
if (!LOCAL_WORLD) {
  RMAP = await RMx.fetchRoomMap(fetch, { isRandomSeed: C.isRandomSeed, tries: 1, timeoutMs: 8000 });
  if (!RMAP || !RMAP.ok) {
    console.warn('[room-map] no pin:', (RMAP && RMAP.reason) || 'none', '— lobby uses the public star map (t1875)');
    RMAP = null;
  }
}
const ROOM_MAP = RMAP && RMAP.ok ? RMAP : null;
const sm = ROOM_MAP ? ROOM_MAP.map : await loadStarmap(MODE, ROOM && ROOM.online ? ROOM.ledger : null);

if (window.__loadMsg) window.__loadMsg(globalThis.SpaceHuntI18n.t("m0002"));   // t746u
if ($('hudtxt')) $('hudtxt').textContent = globalThis.SpaceHuntI18n.t("m0003");
// вселенная: сид 'rnd:…' → XYZ всех звёзд и клады. Сид — от сервера комнаты (общий, пока в секторе есть вороны;
// пустой сектор → новый), без сервера — локальный случайный. ?seed=rnd:… — повторить конкретную раскладку.
const SEED_Q = qs.get('seed');
let world = C.buildWorld(sm, { seed: ROOM_MAP ? ROOM_MAP.seed : SEED_Q && C.isRandomSeed(SEED_Q) ? SEED_Q : ROOM ? ROOM.seed : C.randomSeed() });
let TEMP = { list: [], key: '' };   // t2802 v3: temp docks the current world was built with (set only where the world is swapped: applyRoomMapInPlace)
let WORLD_ID = RMx.identityOf(C, world, ROOM_MAP);   // computed before any mutation of world
if (ROOM_MAP && WORLD_ID.worldSig !== ROOM_MAP.worldSig) console.warn('[room-map] local build differs from room build', WORLD_ID.worldSig, ROOM_MAP.worldSig);
console.info(globalThis.SpaceHuntI18n.t("m0004"), world.seed, ROOM ? (ROOM.online ? globalThis.SpaceHuntI18n.t("m0005",{p0:(ROOM.online)}) : globalThis.SpaceHuntI18n.t("m0006")) : globalThis.SpaceHuntI18n.t("m0007"));
// t1078u: deep-link qs уже в памяти (qs) — в адресной строке всегда только домен (/), без ?role= / ?gyro= / seed и т.п.
try { if (location.search || location.hash || (location.pathname !== '/' && location.pathname !== '')) history.replaceState(null, '', '/'); } catch (_) {}
for (const n of world.treasures) C.guardList(n.treasure, gHp(n.treasure));
if (world.source === 'fixture') console.info(globalThis.SpaceHuntI18n.t("m0008"), sm._fetchedAt || '?');
if (world.source === 'fixture' && DEBUG) { $('banner').style.display = 'block'; $('banner').textContent = globalThis.SpaceHuntI18n.t("m1382",{p0:((sm._fetchedAt || '?').slice(0, 16).replace('T', ' '))}); }

// ---------- сцена в стиле cosmos ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x040814);
scene.fog = new THREE.FogExp2(0x040814, FOG);
 // far < L/2 — у края не видно ту же планету сквозь шов тора (соседняя копия)
const camera = new THREE.PerspectiveCamera(65, 1, 0.5, Math.min(60000, Math.floor(L * 0.48)));
scene.add(new THREE.AmbientLight(0x8090b0, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.5, 0.8, 0.3); scene.add(sun);

const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
// вытянутое свечение для ленты хвоста кометы
const streakTex = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(240, 32, 2, 128, 32, 120);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.15, 'rgba(255,255,255,0.85)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const matCache = new Map();
function glowMat(color, opacity = 1, fog = true) {
  const k = color + '|' + opacity + '|' + fog; if (matCache.has(k)) return matCache.get(k);
  const m = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog });
  matCache.set(k, m); return m;
}
// t1399u: небо — бесшовная сфера (вариант B): туманность Млечного Пути + чёткие точечные звёзды + ближняя пыль с параллаксом.
// Заменяет два слоя квадратных точек; scene.background/fog не трогаем (купол рисуется поверх цвета, без тумана).
const LOWQ = window.__deviceClass === 'phone' || (navigator.deviceMemory && navigator.deviceMemory <= 4) || renderer.capabilities.maxCubemapSize < 4096;
const SKY_RES = LOWQ ? 2048 : 4096;
const sky = createSky(THREE, { mode: 'cube', exposure: 0.5, pixelRatio: renderer.getPixelRatio(),
    urls: ['px', 'nx', 'py', 'ny', 'pz', 'nz'].map(n => `./icons/sky-b-${SKY_RES}-${n}.jpg`) });
if (LOWQ) { sky.faint.geometry.setDrawRange(0, 40000); }
scene.add(sky.group);
const dust = sky.group;   // прежнее имя: dust.position.copy(camera.position) в кадре остаётся безвредным

const SPR = 11;                          // единиц мира на единицу size из starmap
const SHIP_PAD = 12;                     // зазор корпуса корабля от поверхности планеты
const solids = [];                       // твёрдые планеты воронов / Eye — непроницаемые
function planetR(n) {
  if (!n) return 0;
  // базовый радиус ворона (size из starmap чуть меняет, но в узких пределах)
  const ravenBase = Math.max(150, Math.min(190, (n.size || 2) * SPR * 7));
  if (n.type === 'raven') return ravenBase;
  // Eye — твёрдая планета в 8 раз больше среднего ворона (t980u: ещё ×2; было ×4 ≈616 → ≈1232)
  if (n.type === 'eye') return Math.max(150, Math.min(190, 2 * SPR * 7)) * 8;
  return 0;
}
let HOME = null;                         // родной ворон (с живыми билетами — аккаунт, подписавший оплату в Xaman)
// кто я для сервера сектора: адрес ворона или guest:… до оплаты (живые билеты — ворона не выбирают из списка)
const MY = () => net.me || (HOME && HOME.address);   // зовётся только после загрузки (net ниже)
const copies = [];                       // 3×3 группы
const treasureGroups = new Map();        // address → [Group × 9]
const orbiters = [], ringObjs = [], safeRings = [], bhDisks = [], eyeGasLayers = [], eyeBodies = [];
const orbsByAddr = new Map();             // address → орбиты стражей во всех 9 копиях
const lootCaps = new Map();              // t819u: address → [{ cap, halo, S }] капсулы кладов во всех 9 копиях
const coinMat = glowMat(0xffd34d, 1.0), guardMat = glowMat(0xffe9a0, 0.95);  // t1405u: близкое свечение палитры C (было #ff3344)

// яркость звёзд: далеко — ярче и крупнее; дальность ещё /1.5; мягкий край появления
const STAR_NEAR = 500;
const STAR_FAR = Math.round(16000 / 1.5 / 1.5);       // ~7111; не тянуть к L — иначе планета видна через шов
const STAR_SCL_FAR = 11;                             // обычные планеты (ядро size×25)
const RAVEN_FAR = Math.round(28000 / 1.5 * 0.7 / 1.5); // ~8711; << L/2
const RAVEN_SCL_FAR = 14;
const STAR_FADE_START = 0.62;   // гашение начинается ДО дальнего края (нет резкой границы)
const STAR_FADE_END = 1.55;     // полный ноль далеко за краем — длинный мягкий хвост
const starGlow = [];
// t1391b: ореол/ядро/маяк дока (спрайты в плоскости центра, параллельной экрану) пересекали тело планеты:
// у края кадра часть спрайта оказывалась ПЕРЕД дальним лимбом — светлый серп с резкой границей (линия пересечения).
// Решение: на время отрисовки спрайт масштабируется вокруг камеры так, что лежит ЗА телом (глубина d+R) —
// на экране он тот же (те же лучи, тот же размер), но тело закрывает его целиком; центр спрайта ставим в центр
// видимого диска (эллипс перспективы) — ореол ровно обнимает весь лимб. ?rimfix=0 — прежнее поведение.
const RIM_FIX = qs.get('rimfix') !== '0';
const _rbC = new THREE.Vector3(), _rbV = new THREE.Vector3(), _rbQ = new THREE.Vector3();
const _eyeGlowV = new THREE.Vector3();   // t1697u: камера-пространство для гашения ореола Eye у края кадра
function spriteBehindBody(spr, bodyR) {
  if (!RIM_FIX || !spr || !(bodyR > 0)) return spr;
  const saved = new THREE.Matrix4(), prevB = spr.onBeforeRender, prevA = spr.onAfterRender;
  let on = false;
  spr.onBeforeRender = function (renderer, scene, cam, geo, mat, grp) {
    if (prevB) prevB.call(this, renderer, scene, cam, geo, mat, grp);
    if (on) return;
    const e = this.matrixWorld.elements;
    const sx = this.scale.x ? Math.hypot(e[0], e[1], e[2]) / Math.abs(this.scale.x) : 1;
    const R = bodyR * (sx || 1);
    _rbC.setFromMatrixPosition(cam.matrixWorld);
    _rbV.set(e[12], e[13], e[14]).applyMatrix4(cam.matrixWorldInverse);   // центр в пространстве камеры
    const zc = -_rbV.z, d = _rbV.length();
    if (!(zc > R * 0.05) || d <= R * 1.02) return;                       // камера внутри/вплотную — как было
    let k = (d + R) / zc;
    if (cam.far) k = Math.min(k, (cam.far * 0.995) / zc);
    if (!(k > 1.0001)) return;
    // центр видимого диска: середина по радиусу tan(θ±α), где α — угловой радиус сферы
    const rxy = Math.hypot(_rbV.x, _rbV.y);
    let tx = _rbV.x / zc, ty = _rbV.y / zc;
    if (rxy > 1e-6) {
      const a = Math.asin(Math.min(0.999999, R / d)), t = Math.atan2(rxy, zc);
      // t1697u: tan(t+a) у края кадра взрывался (~π/2) и раздувал ореол Eye на весь экран
      if (t + a < Math.PI / 2 - 0.08) {
        const mid = 0.5 * (Math.tan(t + a) + Math.tan(t - a));
        if (Math.abs(mid) < 3) { tx = mid * _rbV.x / rxy; ty = mid * _rbV.y / rxy; }
      }
    }
    saved.copy(this.matrixWorld); on = true;
    const z = zc * k;                                                     // новая глубина (≥ d+R — за телом)
    _rbQ.set(tx * z, ty * z, -z).applyMatrix4(cam.matrixWorld);
    for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) e[i] *= k;              // размер ×k → на экране тот же
    e[12] = _rbQ.x; e[13] = _rbQ.y; e[14] = _rbQ.z;
  };
  spr.onAfterRender = function (renderer, scene, cam, geo, mat, grp) {
    if (on) { this.matrixWorld.copy(saved); on = false; }
    if (prevA) prevA.call(this, renderer, scene, cam, geo, mat, grp);
  };
  return spr;
}
function smooth01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
function smoothQuint(x) { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); }
function starDistBoost(d, far = STAR_FAR) {
  return smoothQuint((d - STAR_NEAR) / (far - STAR_NEAR));
}
/** Плавный край видимости: 1 внутри → 0 за пределами, без скачка на far. */
function starEdgeFade(d, far) {
  const a = far * STAR_FADE_START, b = far * STAR_FADE_END;
  if (d <= a) return 1;
  if (d >= b) return 0;
  return 1 - smoothQuint((d - a) / (b - a));
}
function updateStarGlow() {
  const dt = Math.min(0.05, 1 / 30);
  const k = 1 - Math.exp(-1.55 * dt);   // медленнее lerp — край не мигает
  for (const v of starGlow) {
    const d = rel(v.n).d;
    const dock = v.n.type === 'raven' || v.n.type === 'eye';
    const far = dock ? RAVEN_FAR : STAR_FAR;
    const fade = starEdgeFade(d, far);
    // boost только пока планета ещё видна; у края гасим вместе с fade
    let target = starDistBoost(d, far) * fade;
    v.sBoost = (v.sBoost == null) ? target : v.sBoost + (target - v.sBoost) * k;
    v.fade = (v.fade == null) ? fade : v.fade + (fade - v.fade) * k;
    const s = v.sBoost, f = v.fade;
    const isEye = v.n.type === 'eye';
    // Eye — маяк сектора: сильнее раздуваем ореол на дистанции (но << L/2)
    const sclFar = isEye ? 13 : dock ? RAVEN_SCL_FAR : STAR_SCL_FAR;  // Eye glow −50%
    const scl = 1 + s * (sclFar - 1);
    // у Eye вблизи гасим additive-корону (диск меша светится сам — без «вспышки»)
    const nearSoft = isEye ? smooth01((d - (planetR(v.n) + 280)) / 900) : 1;
    let eyeSoft = nearSoft;
    if (isEye) {   // t1697u: у края кадра гасим billboard — иначе резкий полный экран бирюзы
      const wp = _eyeGlowV.setFromMatrixPosition(v.core.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const zc = -wp.z, rxy = Math.hypot(wp.x, wp.y);
      const dCam = Math.max(1e-3, wp.length());
      const tAng = Math.atan2(rxy, Math.max(1e-4, zc));
      const aAng = Math.asin(Math.min(0.999, planetR(v.n) / Math.max(dCam, planetR(v.n) + 1)));
      const edgeSoft = 1 - smooth01(((tAng + aAng) - (Math.PI / 2 - 0.40)) / 0.28);
      eyeSoft = nearSoft * edgeSoft;
    }
    v.core.scale.setScalar(v.baseCore * scl * (0.55 + 0.45 * f) * (isEye ? (0.55 + 0.45 * eyeSoft) : 1));
    const gb = v.glowBoost || 1;
    const coreCap = isEye ? 0.45 : Math.min(1, 1 * gb);
    v.core.material.opacity = Math.min(coreCap, v.opCore + s * (coreCap - v.opCore)) * f * (isEye ? (0.4 + 0.6 * eyeSoft) : 1);
    v.core.visible = f > 0.015 && (!isEye || eyeSoft > 0.02);
    if (v.halo) {
      const haloCap = isEye ? 0.36 : dock ? Math.min(1, 0.35 * gb) : Math.min(1, 0.95 * gb);
      const haloScl = isEye ? 1.35 : dock ? 0.45 : 0.9;   // Eye: мягкий ореол растёт далеко как маяк
      v.halo.scale.setScalar(v.baseHalo * (1 + s * (sclFar * haloScl - 1)) * (0.5 + 0.5 * f));
      v.halo.material.opacity = Math.min(haloCap, v.opHalo + s * (haloCap - v.opHalo)) * f * (isEye ? (0.45 + 0.55 * eyeSoft) : 1);
      v.halo.visible = f > 0.015 && (!isEye || eyeSoft > 0.02);
    }
    if (v.beacon) {
      const bSpan = isEye ? Math.round(RAVEN_FAR * 1.15) : Math.round(10000 / 1.5 * 0.7 / 1.5);
      const bRaw = smoothQuint((d - (isEye ? 500 : 800)) / bSpan) * f;
      const bGrow = isEye ? 1.8 : 2.0;
      v.beacon.scale.setScalar(v.baseBeacon * (0.45 + bRaw * bGrow));
      v.beacon.material.opacity = ((isEye ? 0.04 : 0.03) + bRaw * (isEye ? 0.21 : 0.28) * f) * (isEye ? 1 : gb);
      v.beacon.visible = bRaw > 0.015;
    }
  }
  updateVigSpheres();
}
// защитная сфера: плавное проявление издалека + яркость ∝ Vigilance (относительно карты)
// визуальный радиус меньше логического R_SAFE; у каждого ворона масштаб ∝ planetR
const VIG_VIS = 0.48;          // пропорция к R_SAFE — сферы меньше, не белеют пятнами
const VIG_SHOW_FAR = Math.round(9000 / 1.5); // ~6000, в ритме укороченной дальности
const VIG_NEAR = R_SAFE * 1.4; // здесь уже «ближняя» яркость по Vigilance
const vigSpheres = [];         // { n, mesh, mat, wireMat, glowMat, op, baseScl }
const vigSphereGeo = new THREE.SphereGeometry(R_SAFE * VIG_VIS, 48, 32);
const vigGlowGeo = new THREE.SphereGeometry(R_SAFE * VIG_VIS * 1.06, 32, 20);
const VIG_REF_R = Math.max(150, Math.min(190, 2 * SPR * 7)); // типичный ворон для пропорции
function vigRel() {
  let lo = Infinity, hi = -Infinity;
  for (const r of world.ravens) { const v = vigOf(r) || 0; if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (hi <= lo) hi = lo + 1;
  return { lo, hi };
}
function updateVigSpheres() {
  const { lo, hi } = vigRel();
  const dt = Math.min(0.05, 1 / 30);
  for (const v of vigSpheres) {
    const d = rel(v.n).d;
    const vig = vigOf(v.n) || 0;
    const t = (vig - lo) / (hi - lo);
    // щит сильно приглушён — additive-наложение больше не вспыхивает пятнами
    const VIG_DIM = 0.22;   // ~¼ исходного (после серии урезок)
    const nearOp = (0.012 + t * 0.22) * VIG_DIM;
    const farOp = Math.min(0.32 * VIG_DIM, nearOp + (0.04 + t * 0.08) * VIG_DIM);
    let u; // 1 = далеко, 0 = близко
    if (d <= VIG_NEAR) u = 0;
    else if (d >= VIG_SHOW_FAR) u = 1;
    else u = smooth01((d - VIG_NEAR) / (VIG_SHOW_FAR - VIG_NEAR));
    // одна монотонная кривая: farOp → nearOp, пол никогда не ниже nearOp
    let target = nearOp + (farOp - nearOp) * u;
    if (d > VIG_SHOW_FAR) {
      // за пределом видимости — мягко гаснет, но не внутри зоны подлёта
      const fade = 1 - smooth01((d - VIG_SHOW_FAR) / (VIG_SHOW_FAR * 0.35));
      target = farOp * fade;
    }
    v.op = (v.op == null) ? target : v.op + (target - v.op) * Math.min(1, 1 - Math.exp(-4 * dt));
    v.mat.opacity = v.op;
    if (v.wireMat) v.wireMat.opacity = v.op * 0.18;
    if (v.glowMat) v.glowMat.opacity = v.op * (0.08 + t * 0.10);  // мягкий ореол, без второго множителя
    v.mesh.visible = v.op > 0.006;
    const pulse = 1 + (0.01 + t * 0.025) * Math.sin(tt * (0.7 + t * 0.5));
    v.mesh.scale.setScalar((v.baseScl || 1) * pulse);
  }
}
// ---- краска планеты ворона: переходящие пятна из NFT-лицензии (фон bgFamily + глаз eyeHex) ----
// t1515u C: равнопромежуточная развёртка 1024×512 (LOWQ 512×256). Крупные поля масштабируются с шириной
// (тот же рисунок лицензии). Размытие уменьшено и НЕ растёт с разрешением (было blur 10/2). Лёгкое зерно.
// Выпечка порциями ≤8 мс, чтобы не подвешивать главный поток на загрузке.
const paintCache = new Map();
const paintJobs = [];
let ravenPaintYielding = true;
const RAVEN_ANISO = Math.min(LOWQ ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
function makeRavenPaintTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = RAVEN_ANISO;
  return t;
}
function bakeRavenPaint(c, tex, P, key, W, H) {
  const g = c.getContext('2d');
  const rnd = C.rngFor('paint|' + key);
  const pick = a => a[Math.floor(rnd() * a.length) % a.length];
  const rgba = (h, a) => { const v = C.hexToInt(h) || 0; return `rgba(${v >> 16 & 255},${v >> 8 & 255},${v & 255},${a})`; };
  const sc = W / 512;   // масштаб пятен, не размытия
  const blob = (x, y, r, col, a, sq) => {
    for (const ox of [-W, 0, W]) {
      g.save(); g.translate(x + ox, y); g.rotate(rnd() * Math.PI); g.scale(1, sq);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, rgba(col, a)); gr.addColorStop(0.55, rgba(col, a * 0.75)); gr.addColorStop(1, rgba(col, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.restore();
    }
  };
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, P.base[1] || P.base[0]); bg.addColorStop(0.5, P.base[0]); bg.addColorStop(1, P.base[1] || P.base[0]);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const lat = () => H * (0.12 + 0.76 * rnd());
  const fam = P.base.slice(0, 3), famX = P.base.slice(3), eye0 = P.accent[0], eyeX = P.accent.slice(1);
  const baseCol = () => famX.length && rnd() < 0.18 ? pick(famX) : pick(fam);
  const eyeCol = () => eyeX.length && rnd() < 0.15 ? pick(eyeX) : eye0;
  for (let i = 0; i < 26; i++) blob(rnd() * W, lat(), (50 + rnd() * 90) * sc, baseCol(), 0.6, 0.45 + rnd() * 0.5);
  for (let i = 0; i < 12; i++) blob(rnd() * W, lat(), (28 + rnd() * 60) * sc, eyeCol(), 0.55, 0.35 + rnd() * 0.5);
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const g2 = c2.getContext('2d');
  g2.fillStyle = P.base[1] || P.base[0]; g2.fillRect(0, 0, W, H);
  g2.filter = 'blur(6px)'; for (const ox of [-W, 0, W]) g2.drawImage(c, ox, 0); g2.filter = 'none';
  g.drawImage(c2, 0, 0);
  g.filter = 'blur(1px)';
  for (let i = 0; i < 36; i++) blob(rnd() * W, lat(), (5 + rnd() * 16) * sc, rnd() < 0.65 ? eyeCol() : (P.base[2] || P.base[0]), 0.65, 0.5 + rnd() * 0.5);
  g.filter = 'none';
  // лёгкое зерно точками (без getImageData — не тормозит главный поток)
  const nGrain = Math.round((LOWQ ? 1400 : 2800) * (W / 512));
  for (let i = 0; i < nGrain; i++) {
    const v = rnd();
    g.fillStyle = v < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
    g.fillRect((rnd() * W) | 0, (rnd() * H) | 0, 1, 1);
  }
  tex.needsUpdate = true;
}
function ravenPaintTex(n) {
  const P = C.ravenPaint(n);
  const key = n.address + '|' + P.base.join(',') + '|' + P.accent.join(',');
  if (paintCache.has(key)) return paintCache.get(key);
  const W = LOWQ ? 512 : 1024, H = W / 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = P.base[0]; g.fillRect(0, 0, W, H);   // заглушка до выпечки
  const t = makeRavenPaintTexture(c);
  paintCache.set(key, t);
  if (ravenPaintYielding) paintJobs.push(() => bakeRavenPaint(c, t, P, key, W, H));
  else bakeRavenPaint(c, t, P, key, W, H);
  return t;
}
async function drainRavenPaints() {
  const slice = 8;
  while (paintJobs.length) {
    const t0 = performance.now();
    while (paintJobs.length && performance.now() - t0 < slice) paintJobs.shift()();
    if (paintJobs.length) await new Promise(r => setTimeout(r, 0));
  }
  ravenPaintYielding = false;
}
/** Размытый белый/серый газ Eye — одна карта, клоны со своими UV-сдвигами. */
function eyeGasTex() {
  if (eyeGasTex._t) return eyeGasTex._t;
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rnd = C.rngFor('eye-gas');
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(210, 214, 220, 0.06)';
  g.fillRect(0, 0, W, H);
  const blob = (x, y, r, gray, a) => {
    for (const ox of [-W, 0, W]) {
      const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, r);
      gr.addColorStop(0, `rgba(${gray},${gray},${Math.min(255, gray + 8)},${a})`);
      gr.addColorStop(0.45, `rgba(${gray - 12},${gray - 8},${gray},${a * 0.55})`);
      gr.addColorStop(1, `rgba(${gray},${gray},${gray},0)`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x + ox, y, r, 0, Math.PI * 2); g.fill();
    }
  };
  for (let i = 0; i < 70; i++) {
    const gray = 165 + ((rnd() * 90) | 0);           // серый → почти белый
    const a = 0.22 + rnd() * 0.5;
    blob(rnd() * W, rnd() * H, 28 + rnd() * 95, gray, a);
  }
  for (let i = 0; i < 28; i++) {
    const gray = 220 + ((rnd() * 35) | 0);
    blob(rnd() * W, rnd() * H, 12 + rnd() * 36, gray, 0.35 + rnd() * 0.4);
  }
  // сильное размытие — мягкие газовые полосы
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
  const g2 = c2.getContext('2d');
  g2.filter = 'blur(16px)';
  for (const ox of [-W, 0, W]) g2.drawImage(c, ox, 0);
  g2.filter = 'none';
  g.clearRect(0, 0, W, H);
  g.globalAlpha = 1;
  g.drawImage(c2, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  eyeGasTex._t = tex;
  return tex;
}
function typeGlowBoost(type) {
  // капитан: ворон/протокол/мягкий флаг/не проверен +30%; доверенный +60%
  if (type === 'trusted') return 1.6;
  if (type === 'raven' || type === 'protocol' || type === 'softflag' || type === 'unchecked') return 1.3;
  return 1;
}
const EYE_PALS = {
  classic: { sun: 0xffffff, glow: 0xffffff, corona: 0xf2f6ff, body: 0xffffff, emissive: 0xffffff, gas: 0xffffff, atm: 0xbcd2ff, beacon: 0xffffff, ring: 0xffffff },
  odin:    { sun: 0x2fe6cf, glow: 0x2fe6cf, corona: 0x56f2d8, body: 0x40e8d4, emissive: 0x0aa295, gas: 0x1dc2af, atm: 0x2fe6cf, beacon: 0x56f2d8, ring: 0x2fe6cf },
};
const EYE_PAL = EYE_PALS[qs.get('eyePal')] || EYE_PALS.odin;   // t908u: odin по умолчанию (OK капитана); ?eyePal=classic — прежняя белая
// t1515u C: общая сфера ворона 48×32 (масштаб = радиус) + френелевский ободок + шейдерный fbm (albedo/normal).
const ravenBodyGeo = new THREE.SphereGeometry(1, 48, 32);
const ravenAtmGeo = new THREE.SphereGeometry(1.02, 48, 32);
const ravenMatCache = new Map();
const ravenAtmMatCache = new Map();
const RAVEN_DETAIL_GLSL = /* glsl */`
float ravenH(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ravenN(vec3 x){
  vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);
  return mix(mix(mix(ravenH(i),ravenH(i+vec3(1,0,0)),f.x),mix(ravenH(i+vec3(0,1,0)),ravenH(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(ravenH(i+vec3(0,0,1)),ravenH(i+vec3(1,0,1)),f.x),mix(ravenH(i+vec3(0,1,1)),ravenH(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float ravenFbm(vec3 p,int oct){
  float a=0.5,s=0.0,n=0.0;
  for(int i=0;i<6;i++){if(i>=oct)break;s+=a*ravenN(p);n+=a;p=p*2.03+vec3(1.7,9.2,3.1);a*=0.5;}
  return s/max(n,1e-5);
}`;
function patchRavenDetail(mat) {
  const oct = LOWQ ? 3 : 5;
  const amp = LOWQ ? 0.10 : 0.13;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uROct = { value: oct };
    shader.uniforms.uRAmp = { value: amp };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRavenP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRavenP=normalize(position);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + RAVEN_DETAIL_GLSL + '\nvarying vec3 vRavenP;\nuniform float uROct;\nuniform float uRAmp;\n')
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifndef RAVEN_DETAIL_ALBEDO
#define RAVEN_DETAIL_ALBEDO
{
  vec3 rp=normalize(vRavenP);
  float n=ravenFbm(rp*4.0,int(uROct));
  float n2=ravenFbm(rp*14.0,max(int(uROct)-2,1));
  float d=1.0+uRAmp*(n*2.0-1.0)+uRAmp*0.4*(n2*2.0-1.0);
  diffuseColor.rgb*=clamp(d,0.84,1.16);
}
#endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifndef RAVEN_DETAIL_EMISSIVE
#define RAVEN_DETAIL_EMISSIVE
{
  vec3 rp=normalize(vRavenP);
  float n=ravenFbm(rp*4.0,int(uROct));
  float n2=ravenFbm(rp*14.0,max(int(uROct)-2,1));
  float d=1.0+uRAmp*(n*2.0-1.0)+uRAmp*0.4*(n2*2.0-1.0);
  totalEmissiveRadiance*=clamp(d,0.84,1.16);
}
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifndef RAVEN_DETAIL_NORMAL
#define RAVEN_DETAIL_NORMAL
{
  vec3 rp=normalize(vRavenP);
  float e=0.02;
  int oct=int(uROct);
  float n0=ravenFbm(rp*6.0,oct);
  float nx=ravenFbm(normalize(rp+vec3(e,0.0,0.0))*6.0,oct);
  float ny=ravenFbm(normalize(rp+vec3(0.0,e,0.0))*6.0,oct);
  vec3 dpdx=dFdx(rp), dpdy=dFdy(rp);
  normal=normalize(normal+(dpdx*(n0-nx)+dpdy*(n0-ny))*(uRAmp*8.0));
}
#endif`);
  };
  mat.customProgramCacheKey = () => 'raven-detail-t1515-' + oct;
}
function ravenBodyMat(paint, col) {
  const key = paint ? paint.uuid : ('c:' + col);
  if (ravenMatCache.has(key)) return ravenMatCache.get(key);
  const mat = new THREE.MeshStandardMaterial({
    color: paint ? 0xffffff : col,
    map: paint,
    emissive: paint ? 0xffffff : col,
    emissiveMap: paint,
    emissiveIntensity: paint ? 0.32 * 1.3 : 0.28,
    metalness: 0.25,
    roughness: 0.7,
    flatShading: false,
  });
  patchRavenDetail(mat);
  ravenMatCache.set(key, mat);
  return mat;
}
function ravenAtmMat(col) {
  if (ravenAtmMatCache.has(col)) return ravenAtmMatCache.get(col);
  const m = eyeAtmosphereMaterial(THREE, col, 4.2, 0.58);
  ravenAtmMatCache.set(col, m);
  return m;
}
function starSprites(n) {
  const g = new THREE.Group(); g.position.set(n.x, n.z, n.y);
  const isEye = n.type === 'eye', isRaven = n.type === 'raven', isBlack = n.type === 'blacklist';
  const bodyR = planetR(n);
  // чёрный список → чёрная дыра: горизонт + фотонное кольцо + аккреционный диск (огибание света)
  if (isBlack) {
    // горизонт = ½ радиуса ворона (капитан: чёрные дыры вдвое меньше воронов)
    const ravenLike = Math.max(150, Math.min(190, (n.size || 2) * SPR * 7));
    const r = ravenLike * 0.5;
    const hole = new THREE.Mesh(
      new THREE.SphereGeometry(r, 28, 18),
      new THREE.MeshBasicMaterial({ color: 0x000000, fog: false })
    );
    g.add(hole);
    const absorb = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.12, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x030306, transparent: true, opacity: 0.9, depthWrite: false, fog: false })
    );
    g.add(absorb);
    // фотонное кольцо — характерный ободок искривлённого света
    const photon = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.38, r * 0.055, 10, 72),
      new THREE.MeshBasicMaterial({
        color: 0xfff2c8, transparent: true, opacity: 0.92,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
      })
    );
    photon.rotation.x = Math.PI / 2;
    g.add(photon);
    const photonOuter = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.55, r * 0.03, 8, 64),
      new THREE.MeshBasicMaterial({
        color: 0x88ccff, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
      })
    );
    photonOuter.rotation.x = Math.PI / 2;
    g.add(photonOuter);
    // аккреционный диск — оранжево-жёлтое свечение вокруг горизонта
    const diskMat = new THREE.MeshBasicMaterial({
      color: 0xff6a18, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    });
    const disk = new THREE.Mesh(new THREE.RingGeometry(r * 1.55, r * 3.4, 72), diskMat);
    disk.rotation.x = Math.PI / 2.12;
    disk.rotation.z = 0.4;
    g.add(disk);
    const disk2 = new THREE.Mesh(
      new THREE.RingGeometry(r * 1.7, r * 4.0, 72),
      new THREE.MeshBasicMaterial({
        color: 0xffb040, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
      })
    );
    disk2.rotation.x = Math.PI / 2.08;
    disk2.rotation.z = -0.25;
    g.add(disk2);
    // мягкий ореол линзирования (свет огибает дыру)
    const lens = new THREE.Sprite(glowMat(0xff8844, 0.28, false).clone());
    lens.material.fog = false; lens.scale.setScalar(r * 5.5); g.add(lens);
    bhDisks.push({ disk, disk2, photon, photonOuter });
    // дальняя видимость: тёмный «провал» + тёплый ореол
    const opC = 0.12, baseCore = r * 0.45;
    const core = new THREE.Sprite(glowMat(0x1a0a00, opC, false).clone());
    core.material.fog = false; core.scale.setScalar(baseCore); g.add(core);
    const opH = 0.38, baseHalo = r * 4.2;
    const halo = new THREE.Sprite(glowMat(0xff5520, opH, false).clone());
    halo.material.fog = false; halo.scale.setScalar(baseHalo); g.add(halo);
    starGlow.push({ n, core, halo, beacon: null, baseCore, baseHalo, baseBeacon: 0, opCore: opC, opHalo: opH, blackHole: true });
    return g;
  }
  // твёрдое тело планеты (ворон / Eye) — непроницаемый шар
  // Eye: яркое белое солнце (главная планета); без жёлтого; вблизи корона мягче
  // t905u/t908u: палитра Eye в цветах фона odinseyes.io (чёрный + бирюзовое сияние #17c8b4/#2fe6cf/#56f2d8) — по умолчанию. ?eyePal=classic — прежняя белая.
  const EP = EYE_PAL;
  const EYE_SUN = EP.sun, EYE_GLOW = EP.glow, EYE_CORONA = EP.corona;
  if (bodyR > 0) {
    const geo = isEye ? new THREE.SphereGeometry(bodyR, 128, 96) : ravenBodyGeo;   // t1515u: ворон — общая 48×32
    const col = n.color || (isEye ? EYE_SUN : 0x3bf0ae);
    const paint = isRaven ? ravenPaintTex(n) : null;   // ворон: пятна краски из лицензии (или запасная зелёная гамма)
    const eyeSurf = isEye ? eyeSurfaceTextures(THREE) : null;   // t803u: кратеры, лучи, бассейн-«глаз»
    const mat = isEye ? new THREE.MeshStandardMaterial({
      color: EYE_PAL.body, map: eyeSurf.map, bumpMap: eyeSurf.bumpMap, bumpScale: 3,
      emissive: EYE_PAL.emissive, emissiveMap: eyeSurf.map, emissiveIntensity: 0.3,   // светится своей картой — детали видны и в тени
      metalness: 0.05, roughness: 0.9,
    }) : ravenBodyMat(paint, col);
    const body = new THREE.Mesh(geo, mat);
    if (isRaven) body.scale.setScalar(bodyR);
    body.userData.solid = true; g.add(body);
    if (isEye) { body.rotation.z = 0.12; eyeBodies.push(body); }   // наклон оси + вращение в цикле
    if (isEye) {
      // два слоя размытого газа (белый/серый), плывут по поверхности с разной скоростью
      const base = eyeGasTex();
      const addGas = (scale, opacity, speedU, speedV, spin) => {
        const tex = base.clone();
        tex.needsUpdate = true;
        tex.offset.set(Math.random(), Math.random());
        // t1697u: френель + smoothstep на лимбе — без резкого края газовой сферы
        const gasMat = new THREE.ShaderMaterial({
          uniforms: { map: { value: tex }, uColor: { value: new THREE.Color(EYE_PAL.gas) }, uOp: { value: opacity } },
          vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv;
            void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
          fragmentShader: `uniform sampler2D map; uniform vec3 uColor; uniform float uOp; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
            void main(){ float ndv=abs(dot(normalize(vN),normalize(vV))); float fres=pow(1.0-ndv,1.6); float edge=smoothstep(0.0,0.16,ndv); vec4 tex=texture2D(map,vUv); gl_FragColor=vec4(uColor*tex.rgb, tex.a*uOp*(0.35+0.65*fres)*edge); }`,
          transparent: true, depthWrite: false, fog: false, side: THREE.FrontSide, blending: THREE.NormalBlending,
        });
        const shell = new THREE.Mesh(new THREE.SphereGeometry(bodyR * scale, 48, 32), gasMat);
        shell.userData.gas = { tex, speedU, speedV, spin };
        g.add(shell);
        eyeGasLayers.push(shell);
      };
      // t803u: газ тоньше — поверхность видна (было 0.31/0.19/0.11)
      addGas(1.03, 0.07, 0.022, 0.007, 0.035);
      addGas(1.07, 0.045, -0.014, 0.011, -0.022);
      g.add(new THREE.Mesh(new THREE.SphereGeometry(bodyR * 1.012, 96, 64), eyeAtmosphereMaterial(THREE, EYE_PAL.atm, 4.2, 0.9, 0.14)));   // t1697u: френелевский ободок с мягким лимбом
    }
    if (isRaven) {   // t1515u C: френелевский ободок (как у Eye), цвет глаза лицензии
      const atm = new THREE.Mesh(ravenAtmGeo, ravenAtmMat(col));
      atm.scale.setScalar(bodyR);
      g.add(atm);
    }
    solids.push({ n, r: bodyR });
  }
  // обычные планеты (не ворон/Eye): ядро size×44, ореол пропорционально
  // Eye: корона слабее диска — издалека как солнце, вблизи не вспышка
  const glowCol = isEye ? EYE_CORONA : n.color;
  const gb = isEye ? 1 : typeGlowBoost(n.type);
  let opC = isEye ? 0.39 : isRaven ? 0.95 : 1;
  let baseCore = bodyR > 0 ? bodyR * (isEye ? 0.55 : 0.55) : n.size * (isEye ? SPR * 1.6 : 25);
  let halo = null, baseHalo = 0, opH = 0;
  if (isEye || isRaven) {
    // Eye: крупный мягкий ореол — читается как маяк сектора издалека
    opH = isEye ? 0.275 : 0.14; baseHalo = bodyR > 0 ? bodyR * (isEye ? 3.6 : 1.35) : n.size * SPR * (isEye ? 2.25 : 2.2);
  } else {
    opH = 0.55; baseHalo = n.size * 56;   // ~2.25× ядра 25
  }
  if (gb !== 1) {
    opC = Math.min(1, opC * gb);
    opH = Math.min(1, opH * gb);
    baseCore *= gb;
    baseHalo *= gb;
  }
  const core = new THREE.Sprite(glowMat(glowCol, opC, false).clone());
  core.material.fog = false; core.scale.setScalar(baseCore); g.add(core);
  if (isEye || isRaven) {
    halo = new THREE.Sprite(glowMat(isEye ? EYE_GLOW : n.color, opH, false).clone());
  } else {
    halo = new THREE.Sprite(glowMat(n.color, opH, false).clone());
  }
  halo.material.fog = false; halo.scale.setScalar(baseHalo); g.add(halo);
  let beacon = null, baseBeacon = 0;
  if (isRaven || isEye) {
    // дальний маяк: ворон — свой цвет; Eye — белый и крупнее (ориентир сектора)
    baseBeacon = (bodyR || n.size * SPR) * (isEye ? 2.4 : 1.6) * (isEye ? 1 : gb);
    const bOp = (isEye ? 0.11 : 0.1) * (isEye ? 1 : gb);
    beacon = new THREE.Sprite(glowMat(isEye ? EYE_PAL.beacon : (n.color || 0x3bf0ae), Math.min(1, bOp), false).clone());
    beacon.material.fog = false; beacon.material.depthWrite = false;
    beacon.scale.setScalar(baseBeacon); beacon.visible = false; g.add(beacon);
  }
  if (bodyR > 0) { spriteBehindBody(core, bodyR); spriteBehindBody(halo, bodyR); spriteBehindBody(beacon, bodyR); }   // t1391b: свечение дока за телом — без серпа
  starGlow.push({ n, core, halo, beacon, baseCore, baseHalo, baseBeacon, opCore: opC, opHalo: opH, glowBoost: gb });
  if (isEye || isRaven) {   // круг дока (радиус магазина) в плоскости тора
    const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * R_SHOP, 0, Math.sin(a) * R_SHOP)); }
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: isEye ? EYE_PAL.ring : n.color, transparent: true, opacity: isEye ? 0.55 : 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.userData.addr = n.address; g.add(ring); ringObjs.push(ring);
    // круг безопасной зоны R_SAFE (виден у родного ворона и Eye)
    const sp = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2; sp.push(new THREE.Vector3(Math.cos(a) * R_SAFE, 0, Math.sin(a) * R_SAFE)); }
    const sr = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(sp), new THREE.LineDashedMaterial({ color: 0x3bf0ae, dashSize: 10, gapSize: 8, transparent: true, opacity: 0.28, depthWrite: false }));
    sr.computeLineDistances(); sr.userData.addr = n.address; sr.userData.safe = true; sr.visible = isEye; g.add(sr); safeRings.push(sr);
  }
  if (isRaven) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x3bf0ae, transparent: true, opacity: 0, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const shell = new THREE.Mesh(vigSphereGeo, mat);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xa8ffe0, transparent: true, opacity: 0, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending, wireframe: true, side: THREE.DoubleSide,
    });
    const wire = new THREE.Mesh(vigSphereGeo, wireMat);
    // внешнее мягкое свечение щита
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x66ffcc, transparent: true, opacity: 0, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending, side: THREE.BackSide,
    });
    const glow = new THREE.Mesh(vigGlowGeo, glowMat);
    shell.add(wire); shell.add(glow);
    // пропорционально размеру планеты ворона (типичный = 1)
    const baseScl = Math.max(0.7, Math.min(1.35, planetR(n) / VIG_REF_R));
    shell.scale.setScalar(baseScl);
    shell.visible = false; g.add(shell);
    vigSpheres.push({ n, mesh: shell, mat, wireMat, glowMat, op: 0, baseScl });
  }
  return g;
}
// t903u: клад не висит в свечении своей звезды — капсула и орбита стражей вынесены на LOOT_OFF ед. в детерминированном (по адресу) направлении.
// Ореол звезды ≤ ~170 ед. радиусом; LOOT_OFF < R_SHOP (720) — подбор E и серверная проверка 'far' по узлу не меняются (запас ≥ 240 от капсулы).
const LOOT_OFF = Math.max(0, Math.min(R_SHOP - 200, qs.has('lootOff') ? +qs.get('lootOff') : 480));
function lootOff(n) {
  if (n._lo) return n._lo;
  const r = C.rngFor('lootpos|' + n.address), a = r() * Math.PI * 2, el = (r() - 0.5) * 0.6;   // в основном в плоскости, слегка вверх/вниз
  return (n._lo = { x: Math.cos(a) * Math.cos(el) * LOOT_OFF, y: Math.sin(a) * Math.cos(el) * LOOT_OFF, z: Math.sin(el) * LOOT_OFF });
}
const lootPt = n => { const o = lootOff(n); return { x: n.x + o.x, y: n.y + o.y, z: n.z + o.z }; };
// t996u: радар/сонар/подпись/миникарта клада — по капсуле (звезда + lootOff), не по звезде. ?navLoot=0 — старое.
const NAV_LOOT = qs.get('navLoot') !== '0';
const navPt = n => (NAV_LOOT && n && !n.roam && n.treasure && n.treasure.coins > 0) ? lootPt(n) : n;
function buildTreasure(n, holder) {
  holder.clear(); const t = n.treasure; if (!t || t.coins <= 0) return;
  { const o = lootOff(n); holder.position.set(o.x, o.z, o.y); }   // t903u: клад в стороне от звезды
  // t819u: 3D-капсула «Кристалл» (длина ∝ √монет) + золотой ореол: вблизи слабый (видно раму), вдали полный — клад читается издалека
  const sz = (6 + Math.sqrt(t.coins) * 2.2) * 1.6, y0 = 6;
  const halo = new THREE.Sprite(coinMat.clone()); halo.scale.setScalar(sz); halo.position.y = y0; holder.add(halo);
  const cap = lootCapsuleMesh(THREE, { renderer }); cap.scale.setScalar(sz * 0.85); cap.position.y = y0; cap.userData.baseY = y0; cap.userData.bob = sz * 0.04; holder.add(cap);
  if (!lootCaps.has(n.address)) lootCaps.set(n.address, []); lootCaps.get(n.address).push({ cap, halo, sz });
  holder.userData.coins = t.coins; holder.userData.lootKey = lootKeyOf(t);
  buildOrb(n, holder);
}
// t994u: смерть стража меняет только орбиту — капсулу/ореол не пересобираем (раньше: clone капсулы на каждый образ тора
// + dispose ореола до clone → three удалял программу и компилировал заново → рывок кадра при сбитии стража). ?guardLite=0 — старое.
const GUARD_LITE = qs.get('guardLite') !== '0';
const lootKeyOf = t => t.coins + '|' + (t.jackpot ? 1 : 0);
function buildOrb(n, holder) {
  const t = n.treasure;
  const rr = orbitR(n);
  const orb = new THREE.Group(); orb.userData.spin = (C.GUARD_PATROL_SPEED || GUARD_SPEED * 0.55) / rr; orb.userData.isOrb = true;
  for (let i = 0; i < t.guards; i++) { const s = new THREE.Sprite(guardMat); const a = i / t.guards * Math.PI * 2; s.scale.setScalar(4 + t.perGuard * 0.4); s.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr); orb.add(s); }
  holder.add(orb); orbiters.push(orb); orbsByAddr.get(n.address).push(orb);
  if (chase.has(n.address)) orb.visible = false;   // стражи сейчас в погоне — орбита пустая
}
function refreshTreasure(n) {
  const t = n.treasure, hs = treasureGroups.get(n.address) || [];
  const oldOrbs = orbsByAddr.get(n.address) || [];
  for (const o of oldOrbs) { const i = orbiters.indexOf(o); if (i >= 0) orbiters.splice(i, 1); }
  orbsByAddr.set(n.address, []);
  if (GUARD_LITE && t && t.coins > 0 && hs.length && hs.every(h => h.userData.lootKey === lootKeyOf(t))) {
    for (const o of oldOrbs) if (o.parent) o.parent.remove(o);   // только орбита стражей; капсула и ореол остаются
    for (const h of hs) buildOrb(n, h);
    syncChase(n); return;
  }
  const oldCaps = lootCaps.get(n.address) || []; lootCaps.set(n.address, []);
  for (const h of hs) { h.userData.lootKey = null; buildTreasure(n, h); }
  for (const c of oldCaps) c.halo.material.dispose();   // dispose ПОСЛЕ clone: программа шейдера не выгружается и не компилируется заново
  syncChase(n);
}
// ---------- погоня и дуэль стражей ----------
// Логика в торе: смещение стража от его звезды (ox, oy, oz). Рисуем в ближайшем к кораблю образе звезды — шва нет.
// Каждый страж — корпус (C.guardList: { hp, max }), держится на дистанции и стреляет зарядами по кораблю.
const chase = new Map();                  // address → { n, active, guards: [{ s, st, ox, oy, oz, slot, cd, jit }] }
const chaseLayer = new THREE.Group(); scene.add(chaseLayer);
// корпус стража — Wardspike (3d/guard-ships.js): нос → +Z (для lookAt), длина 8.5; шаблон строится один раз, стражи — клоны
const barMat = c => new THREE.SpriteMaterial({ color: c, depthTest: false, depthWrite: false, fog: false, transparent: true, opacity: 0.9 });
const BAR = { bg: barMat(0x2a0608), ok: barMat(0x3bf0ae), mid: barMat(0xffd34d), low: barMat(0xff3344) };
function makeGuard(t) {
  const G = new THREE.Group();
  // ближнее свечение корпуса
  const glow = new THREE.Sprite(guardMat); glow.scale.setScalar(3.5 + t.perGuard * 0.3); G.add(glow);
  // дальний маяк — читается задолго до атаки
  const beacon = new THREE.Sprite(glowMat(0xffe08a, 0.55, false).clone());   // t1405u: дальний маяк палитры C
  beacon.material.fog = false; beacon.material.depthWrite = false;
  beacon.scale.setScalar(18 + t.perGuard * 0.8); G.add(beacon);
  const body = new THREE.Group();
  body.add(guardMesh()); G.add(body);
  const bg = new THREE.Sprite(BAR.bg); bg.scale.set(8.4, 1.1, 1); bg.position.y = 8.8; bg.renderOrder = 5; G.add(bg);   // t1358u: полоска HP над крупным стражем (было 5.5 при ×1)
  const fg = new THREE.Sprite(BAR.ok); fg.scale.set(8, 0.7, 1); fg.position.y = 8.8; fg.renderOrder = 6; G.add(fg);
  G.userData = { body, fg, glow, beacon }; chaseLayer.add(G); return G;
}
function orbitR(n) { return (!n.roam && n.treasure && C.guardPatrolRadius) ? C.guardPatrolRadius(n.treasure) : n.size * SPR * 0.9 + 14; }  // t1426u: патруль вокруг капсулы, радиус от размера клада
// t916u рычаг 4: idle-орбита стражей клада — вокруг КАПСУЛЫ (звезда + lootOff), как и спрайты орбиты в buildTreasure (holder смещён).
// Раньше слоты/погоня/миникарта/guardDist считались от звезды (~434–503 до капсулы при агро 420, t1381u: теперь 1200 → на капсуле висели без агро).
// Бродячие (n.roam) и узлы без клада — без смещения. Сервер (подбор по звезде ≤ SHOP_RADIUS, GUARD_HIT_RANGE) не меняется.
const slotBase = n => (!n.roam && n.treasure && n.treasure.coins > 0) ? lootOff(n) : null;
function slotOf(n, i, cnt) { const orb = (orbsByAddr.get(n.address) || [])[0], rot = orb ? orb.rotation.y : 0, a = i / Math.max(1, cnt) * Math.PI * 2 - rot, rr = orbitR(n), o = slotBase(n);
  return { x: Math.cos(a) * rr + (o ? o.x : 0), y: Math.sin(a) * rr + (o ? o.y : 0), z: (o ? o.z : 0) }; }  // t1426u: плоский круг; поворот орбиты (rotation.y) = сдвиг угла на −rot
function spawnGuards(n, active) {
  // корпуса охотников: появляются с R_GUARD_DRAW, атакуют только с R_AGGRO
  const t = n.treasure, gs = C.guardList(t, gHp(t)), e = { n, active: !!active, guards: [] };
  gs.forEach((st, i) => { const sl = slotOf(n, i, gs.length), rr = C.rngFor(n.address + i);
    e.guards.push({ s: makeGuard(t), st, ox: sl.x, oy: sl.y, oz: sl.z, slot: i, cd: Math.random() * GUARD_FIRE, jit: rr() * Math.PI * 2 }); });  // t1433u B: случайная фаза 0…GUARD_FIRE, без общего старта
  chase.set(n.address, e); for (const o of orbsByAddr.get(n.address) || []) o.visible = false;
  return e;
}
function startChase(n) {
  let e = chase.get(n.address);
  if (!e) e = spawnGuards(n, true);
  else { e.active = true; }   // t1433u B: на агро cd не сбрасываем
  S.aggroCount++; log(globalThis.SpaceHuntI18n.t("m0011",{p0:(nm(n)),p1:(n.treasure.guards),p2:(gHp(n.treasure))}), 'red'); showFlash(globalThis.SpaceHuntI18n.t("m1383",{p0:(n.treasure.guards),p1:(n.treasure.jackpot ? globalThis.SpaceHuntI18n.t("m0013") : '')}));
}
function endChase(addr) { const e = chase.get(addr); if (!e) return; if (e.netOn) { e.netOn = false; netSend({ t: 'guard-aggro', address: addr, on: 0 }); } for (const g of e.guards) { disposeHitFlash(g.s && g.s.userData && g.s.userData.body); chaseLayer.remove(g.s); } chase.delete(addr); for (const o of orbsByAddr.get(addr) || []) o.visible = true; }
function syncChase(n) {   // сбитые стражи (их корпус убран из t.gs) исчезают из погони
  const e = chase.get(n.address); if (!e) return; const t = n.treasure;
  if (!t || t.coins <= 0 || t.guards <= 0) { endChase(n.address); return; }
  const gs = t.gs || [];
  // t901u: t.gs пересоздан (guardList) — корпуса держат старые st; при том же числе перепривязываем по слоту, иначе мёртвые корпуса ловили заряды молча
  if (gs.length && e.guards.length === gs.length && e.guards.some(g => !gs.includes(g.st))) { e.guards.forEach((g, i) => { g.st = gs[i]; g.slot = i; }); return; }
  e.guards = e.guards.filter(g => { if (gs.includes(g.st)) return true; chaseLayer.remove(g.s); return false; });
  e.guards.forEach((g, i) => g.slot = i);
  if (!e.guards.length && !n.roam) endChase(n.address);   // все корпуса устарели — пересоберутся у звезды (spawnGuards)
}
// t901u: корпус ещё жив — его st в t.gs клада (сбитый/устаревший заряд не ловит)
const guardLive = (e, g) => { const t = e.n.treasure; return !!(t && t.gs && t.gs.includes(g.st)); };
function guardRel(e, g) { const r = rel(e.n), dx = r.dx + g.ox, dy = r.dy + g.oy, dz = r.dz + g.oz; return { dx, dy, dz, d: Math.hypot(dx, dy, dz) }; }  // страж относительно корабля
// дистанция до ближайшего стража клада: живые корпуса (если уже в погоне/прорисовке), иначе их слоты на орбите звезды
function guardDist(n, e, r) {
  r = r || rel(n); let best = Infinity;
  if (e && e.guards.length) { for (const g of e.guards) { const d = guardRel(e, g).d; if (d < best) best = d; } return best; }
  const cnt = (n.treasure && n.treasure.guards) || 0;
  for (let i = 0; i < cnt; i++) { const sl = slotOf(n, i, cnt), d = Math.hypot(r.dx + sl.x, r.dy + sl.y, r.dz + sl.z); if (d < best) best = d; }
  return best === Infinity ? r.d : best;
}
const guardAlive = (e, g) => chase.get(e.n.address) === e && e.guards.includes(g);
// ---------- бродячие стражи Wardspike (капитан 2026-10-31) ----------
// Тор L делим сеткой ROAM_N×ROAM_N (4×4 = 16 ячеек, шаг L/4 = 12000). В каждой ячейке — один Wardspike: ровная сетка по XY,
// лёгкий джиттер по Z (±ROAM_ZJ·Z_SOFT). Бродит по своей ячейке (фигура Лиссажу ±ROAM_AMP·шаг), без клада и без лута.
// Заметил игрока ≤ ROAM_SPOT (t865u, ≈1.55×R_AGGRO) — сразу летит к нему, с ≤ R_AGGRO стреляет; атакует как страж клада (GUARD_HP 50 · DMG_GUARD 5 · GUARD_SPEED 42), через тот же chase.
// Поводок ROAM_LEASH от точки патруля (в бою она замирает): дальше не гонится и возвращается; патруль ±3600 + поводок 2500 < ½ шага 6000. Ячейки далеко (12000 ≫ R_GUARD_DRAW 5000) — за раз дерётся один.
// Сбит → пропадает на ROAM_RESPAWN с, потом снова в своей ячейке.
// ОНЛАЙН (капитан t659u): бродячие живут на сервере hunt-room (3d/roamers.js) — позиции, HP, смерть/возврат и цель агро
// приходят снимком 'roamers' (4 Гц) всем игрокам; мои попадания уходят 'roam-hit', сервер рассылает roam-hurt/roam-kill.
// Огонь решает сервер: roam-fire всем (t661u) — по мне заряд с уроном, по другим воронам — картинка; гибель — обычная (died → выбыл до след. сессии, t660u).
// Локальная симуляция ниже — только одиночная игра без сервера. ?roamers=0 выключает их ТОЛЬКО офлайн.
// t916u рычаг 3: сетка от числа охотников — ≤4 охотников 3×3 = 9 (шаг 16000), больше 4×4 = 16 (как 3d/roamers.js gridFor).
// Офлайн (один охотник) — 3×3; ?roamN=3|4 фиксирует. Онлайн сетку задаёт сервер: welcome.roamRules.grid / 'roamers'.grid → rebuildRoamers.
let ROAM_N = Math.max(1, Math.min(8, Math.round(qn('roamN', 3)))), ROAM_STEP = L / ROAM_N;
const ROAM_AMP = 0.3, ROAM_ZJ = 0.2, ROAM_LEASH = 2500, ROAM_RESPAWN = 90, ROAM_WANDER = GUARD_SPEED * 0.45;
// t865u: замечает раньше — ROAM_SPOT ≈1.55×R_AGGRO (?roamSpot=), сразу полным ходом GUARD_SPEED к игроку; огонь только ≤ R_AGGRO.
// Отстаёт дальше ROAM_LOSE (как LOSE сервера 3d/roamers.js) — те же числа, что у сервера.
const ROAM_SPOT = Math.max(R_AGGRO, qn('roamSpot', C.ROAM_SPOT || Math.round(R_AGGRO * 1.55))), ROAM_LOSE = Math.max(R_AGGRO * 1.6, Math.round(ROAM_SPOT * 1.2));
const ROAM_ON = qs.get('roamers') !== '0';
const roamers = [];
function roamPos(o) { const n = o.n, A = o.A;
  const x = C.wrap(o.cx + Math.sin(o.clk * o.wx + o.px) * A), y = C.wrap(o.cy + Math.sin(o.clk * o.wy + o.py) * A), z = o.cz + Math.sin(o.clk * o.wz + o.pz) * A * 0.08;
  n.vx = C.wdelta(n.x, x); n.vy = C.wdelta(n.y, y); n.vz = z - n.z; n.x = x; n.y = y; n.z = z; }
function buildRoamers(N) {
  for (const o of roamers) { try { endChase(o.n.address); } catch (_) {} }
  roamers.length = 0; ROAM_N = N; ROAM_STEP = L / N;
for (let i = 0; i < ROAM_N; i++) for (let j = 0; j < ROAM_N; j++) {
  const k = i * ROAM_N + j, r = C.rngFor('wardspike-roam-' + k), id = 'wardspike#' + String(k + 1).padStart(2, '0');
  const cx = (i + 0.5) * ROAM_STEP, cy = (j + 0.5) * ROAM_STEP, cz = (r() - 0.5) * 2 * C.Z_SOFT * ROAM_ZJ;
  const t = { coins: 0, guards: 1, guards0: 1, perGuard: 5, guardHp: GUARD_HP, roam: true, gs: null };
  const n = { address: id, name: 'Wardspike ' + (k + 1), roam: true, size: 0, x: cx, y: cy, z: cz, vx: 0, vy: 0, vz: 0, treasure: t };
  // частоты Лиссажу: путь ≈ ROAM_WANDER ед/с
  const A = ROAM_AMP * ROAM_STEP, w = ROAM_WANDER / A;
  roamers.push({ n, k, cx, cy, cz, A, wx: w * (0.8 + r() * 0.2), wy: w * (0.55 + r() * 0.2), wz: w * 0.3, px: r() * 6.283, py: r() * 6.283, pz: r() * 6.283, clk: r() * 1000, deadUntil: 0 });
}
for (const o of roamers) { roamPos(o); o.n.vx = o.n.vy = o.n.vz = 0; }
}
buildRoamers(ROAM_N);
// сервер прислал другую сетку (охотников ≤4 → 3, больше → 4) — пересобрать локальный список под индексы k сервера
function rebuildRoamers(grid) { grid = Math.floor(+grid || 0); if (grid >= 1 && grid <= 8 && grid !== ROAM_N) buildRoamers(grid); }
function roamLeashed(o, e) { const g = e && e.guards[0]; if (!g) return false;   // страж ушёл от точки патруля (в бою она стоит) дальше поводка
  return Math.hypot(g.ox, g.oy, g.oz) > ROAM_LEASH; }
const RS = { on: false };   // сервер прислал бродячих (welcome.roamers) — ведёт их он
const roamNet = () => !!(net.ok && RS.on);
const roamOf = n => roamers.find(x => x.n === n);
// снимок сервера: [k, x, y, z, vx, vy, vz, hp, alive, target, respawnLeftMs]
function applyRoamSnap(list, first, grid) {
  if (!Array.isArray(list)) return;
  if (grid) rebuildRoamers(grid); else { const g = Math.round(Math.sqrt(list.length)); if (g * g === list.length && list.length) rebuildRoamers(g); }
  const now = performance.now() / 1000;
  for (const a of list) {
    const o = roamers[a[0]]; if (!o) continue; const n = o.n, t = n.treasure;
    o.sx = a[1]; o.sy = a[2]; o.sz = a[3]; o.svx = a[4]; o.svy = a[5]; o.svz = a[6]; o.sAt = now; o.target = a[9] || null;
    if (first || Math.hypot(C.wdelta(n.x, o.sx), C.wdelta(n.y, o.sy), o.sz - n.z) > 600) { n.x = o.sx; n.y = o.sy; n.z = o.sz; }
    if (!a[8]) { if (!o.deadUntil) { endChase(n.address); } o.deadUntil = now + (a[10] || 0) / 1000 + 0.5; continue; }   // мёртв на сервере
    if (o.deadUntil) { o.deadUntil = 0; t.guards = 1; t.gs = null; }
    const gs = C.guardList(t, GUARD_HP); if (gs[0]) gs[0].hp = Math.max(1, Math.min(gs[0].max, a[7]));
  }
}
function updateRoamersNet(dt) {
  flushRoamFire();
  const live = S.started && !S.ended && huntFlight(), now = performance.now() / 1000, me = MY();
  for (const o of roamers) {
    const n = o.n; let e = chase.get(n.address);
    if (o.deadUntil || o.sAt == null) { if (e) endChase(n.address); continue; }
    // экстраполяция снимка на время с его прихода + мягкая подтяжка (без рывков на 4 Гц)
    const lag = Math.min(0.6, now - o.sAt), px = C.wrap(o.sx + o.svx * lag), py = C.wrap(o.sy + o.svy * lag), pz = o.sz + o.svz * lag, k = Math.min(1, dt * 8);
    const mx = C.wdelta(n.x, px) * k, my = C.wdelta(n.y, py) * k, mz = (pz - n.z) * k;
    n.x = C.wrap(n.x + mx); n.y = C.wrap(n.y + my); n.z += mz; n.vx = mx; n.vy = my; n.vz = mz;
    const r = rel(n);
    if (!e && r.d <= R_GUARD_DRAW) e = spawnGuards(n, false);
    if (!e) continue;
    const aggro = live && !safeNow && !S.dead && S.role === 'hunter' && o.target === me;   // огонь только по цели сервера
    if (aggro && !e.active) { e.active = true; }   // t1433u B: на агро cd не сбрасываем
    else if (!aggro && e.active) e.active = false;
  }
}
// t661u: выстрелы бродячих решает сервер (roam-fire всем: k, target, in мс, j разброс, x..z страж, tx..tz цель).
// Цель — заряд с уроном из своего стража по своему кораблю (общий путь gshots → damagePlayer → die), зрители — тот же заряд картинкой.
const roamFireQ = [];
function onRoamFire(m) { net.roamFires = (net.roamFires || 0) + 1; roamFireQ.push({ at: performance.now() / 1000 + Math.max(0, Math.min(1000, +m.in || 0)) / 1000, m }); }
function flushRoamFire() {
  const now = performance.now() / 1000;
  for (let i = roamFireQ.length - 1; i >= 0; i--) { if (roamFireQ[i].at > now) continue; const q = roamFireQ.splice(i, 1)[0]; roamBolt(q.m); }
}
function roamBolt(m) {
  const o = roamers[m.k]; if (!o || o.deadUntil) return; const n = o.n, e = chase.get(n.address), g = e && e.guards[0];
  const J = Array.isArray(m.j) ? m.j.map(v => +v || 0) : null;
  if (m.target === MY()) {   // по мне: тот же заряд, что раньше стрелял клиент сам, но по команде сервера
    if (!g || !S.started || S.ended || S.dead || safeNow || S.role !== 'hunter' || gshots.length >= MAX_GUARD_BOLTS) return;
    fireGuard(e, g, guardRel(e, g), J); net.roamBoltsMine = (net.roamBoltsMine || 0) + 1; return;
  }
  const p = peers.get(m.target);   // по другому ворону: из моего стража в его корабль (позиция с сервера, если ворона ещё не видно)
  const gx = g ? n.x + g.ox : n.x, gy = g ? n.y + g.oy : n.y, gz = g ? n.z + g.oz : n.z;
  const tx = p && p.seen ? p.x : +m.tx, ty = p && p.seen ? p.y : +m.ty, tz = p && p.seen ? p.z : +m.tz;
  const lx = C.wdelta(gx, tx), ly = C.wdelta(gy, ty), lz = tz - gz, L0 = Math.hypot(lx, ly, lz) || 1;
  const dx = lx / L0 + (J ? J[0] : 0), dy = ly / L0 + (J ? J[1] : 0), dz = lz / L0 + (J ? J[2] : 0), dd = Math.hypot(dx, dy, dz) || 1;
  if (spawnVisBolt(gx, gy, gz, dx / dd * GBOLT_SPEED, dy / dd * GBOLT_SPEED, dz / dd * GBOLT_SPEED, m.target, 'roam')) net.roamBoltsSeen = (net.roamBoltsSeen || 0) + 1;
}
function roamPeerTarget(n) { const o = roamOf(n), p = o && o.target && o.target !== MY() ? peers.get(o.target) : null; return p && p.alive && p.seen ? p : null; }
// охрана клада онлайн: за кем гонится у других (guard-aggro / guard-fire), и рассылка своей погони
const netGuardT = new Map();   // address клада → { target, until }
function netGuardPeer(addr, now) { if (!net.ok) return null; const q = netGuardT.get(addr); if (!q) return null;
  if (q.until < now) { netGuardT.delete(addr); return null; } const p = peers.get(q.target); return p && p.alive && p.seen ? p : null; }
function netGuardAggro(e, now) {
  if(net.ok && net.rules?.authority>=2)return;
  if (!net.ok) return; const on = !!(e.active && !S.dead && S.role === 'hunter');
  if (on !== !!e.netOn || (on && now - (e.netAt || 0) > 1.5)) { e.netOn = on; e.netAt = now; netSend({ t: 'guard-aggro', address: e.n.address, on: on ? 1 : 0 }); }
}
function onRoamNet(m) {
  const o = roamers[m.k]; if (!o) return; const n = o.n, me = MY(), near = rel(n).d <= R_GUARD_DRAW;
  switch (m.t) {
    case 'roam-aggro': o.target = m.target;
      if (m.target === me && S.started && !S.dead) { S.aggroCount++; log(globalThis.SpaceHuntI18n.t("m0014",{p0:(n.name)}), 'red'); showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0015"))+"</span>"); }
      else if (near) log(globalThis.SpaceHuntI18n.t("m0016",{p0:(n.name),p1:(pnm(m.target))}), 'dim');
      return;
    case 'roam-calm': if (o.target === m.target) o.target = null;
      if (m.target === me && !S.dead) { if (m.why === 'leash') log(globalThis.SpaceHuntI18n.t("m0017",{p0:(n.name)}), 'grn'); else if (m.why === 'safe') log(globalThis.SpaceHuntI18n.t("m0018",{p0:(n.name)}), 'grn'); }
      return;
    case 'roam-hurt': { const e = chase.get(n.address), st = e && e.guards[0] && e.guards[0].st; if (st) st.hp = Math.max(1, m.hp);
      if (m.by === me) logMerge('outHit', c => globalThis.SpaceHuntI18n.t("m0019",{p0:(n.name),p1:(c),p2:(m.dmg),p3:(m.hp),p4:(GUARD_HP)}), 'grn');
      return; }
    case 'roam-kill': {
      spawnGuardExplode(n.x, n.y, n.z);   // t875u + t1108u: близко полный бум, далеко жёлтые точки
      endChase(n.address); o.deadUntil = performance.now() / 1000 + (m.respawnMs || ROAM_RESPAWN * 1000) / 1000; o.target = null;
      const sec = Math.round((m.respawnMs || ROAM_RESPAWN * 1000) / 1000);
      if (m.by === me) { S.kills++; sfx('death', 0.45, 1.6); log(globalThis.SpaceHuntI18n.t("m0020",{p0:(n.name),p1:(sec)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m0021")); }
      else log(globalThis.SpaceHuntI18n.t("m0022",{p0:(pnm(m.by)),p1:(n.name),p2:(sec)}), 'dim');
      return; }
    case 'roam-spawn': o.deadUntil = 0; n.treasure.guards = 1; n.treasure.gs = null; o.target = null;
      try { if (m.appear === 'variant2-particles' && PS_GUARDS) PS_GUARDS.startRoamer(o.k); } catch (_) {}   // 18.12 18:43: reappears elsewhere, variant 2 assembly
      if (m.x != null) { o.sx = n.x = m.x; o.sy = n.y = m.y; o.sz = n.z = m.z; o.svx = o.svy = o.svz = 0; o.sAt = performance.now() / 1000; }
      return;
    case 'roam-miss': if (m.why === 'range') logMerge('out', c => globalThis.SpaceHuntI18n.t("m0023",{p0:(R_HIT),p1:(c)}), 'dim'); return;
  }
}
function updateRoamers(dt) {
  if (roamNet()) return updateRoamersNet(dt);   // онлайн — сервер ведёт всех 16 (у всех игроков одни и те же)
  if (!ROAM_ON) return;
  const live = S.started && !S.ended && huntFlight(), now = performance.now() / 1000;
  for (const o of roamers) {
    const n = o.n, t = n.treasure; let e = chase.get(n.address);
    if (o.deadUntil) { if (now < o.deadUntil) continue; o.deadUntil = 0; t.guards = 1; t.gs = null; }
    if (!e || !e.active) { o.clk += dt; roamPos(o); }   // в бою ячейка «стоит» — страж гонится сам
    const r = rel(n);
    if (!e && r.d <= R_GUARD_DRAW) e = spawnGuards(n, false);
    if (!e) continue;
    // t865u: заметил ≤ ROAM_SPOT → e.active (погоня полным ходом); держит цель до ROAM_LOSE; стреляет только ≤ R_AGGRO (e.fireOk)
    const gd = guardDist(n, e, r), leash = roamLeashed(o, e), aggro = live && !safeNow && !S.dead && !leash && gd <= (e.active ? ROAM_LOSE : ROAM_SPOT);
    e.fireOk = gd <= R_AGGRO;   // t1433u B: вне дальности и на агро cd не сбрасываем — каждый страж держит свою фазу
    if (aggro && !e.active) { e.active = true; S.aggroCount++;
      log(globalThis.SpaceHuntI18n.t("m0014",{p0:(n.name)}), 'red'); showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0015"))+"</span>"); }
    else if (!aggro && e.active) { e.active = false;
      if (leash) log(globalThis.SpaceHuntI18n.t("m0017",{p0:(n.name)}), 'grn'); else if (safeNow) log(globalThis.SpaceHuntI18n.t("m0018",{p0:(n.name)}), 'grn'); }
  }
}
function onRoamKilled(n) {
  const o = roamers.find(x => x.n === n); endChase(n.address);
  if (o) o.deadUntil = performance.now() / 1000 + ROAM_RESPAWN;
  log(globalThis.SpaceHuntI18n.t("m0020",{p0:(n.name),p1:(ROAM_RESPAWN)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m0021"));
}
function updateChase(dt) {
  const live = S.started && !S.ended && huntFlight();   // в лобби/проверке и зрителю охрана не нападает
  for (const n of world.treasures) {
    const t = n.treasure; if (!t || t.coins <= 0 || t.guards <= 0) { if (chase.has(n.address)) endChase(n.address); continue; }
    const r = rel(n), e = chase.get(n.address);
    const draw = r.d <= R_GUARD_DRAW;
    // агро меряется до ближайшего корпуса стража — той же мерой, что и моё попадание (guardRel → R_HIT)
    const authOn = net.ok && net.rules?.authority >= 2, snapG = authOn ? net.guardSnap?.get(n.address) : null;
    const aggro = authOn ? !!(live && snapG && snapG.some(g => g && g.target != null && g.target === MY())) : (live && !safeNow && C.shouldAggro(n, guardDist(n, e, r), R_AGGRO));   // t2714u: online = guard-snap target only (no client aggro guess)
    // дальняя прорисовка: корпуса на орбите ещё до атаки
    if (!e && draw) spawnGuards(n, false);
    if (aggro && !e) startChase(n);
    else if (aggro && e && !e.active) { e.active = true; log(globalThis.SpaceHuntI18n.t("m0024",{p0:(nm(n))}), 'red'); showFlash(globalThis.SpaceHuntI18n.t("m1384",{p0:(t.guards)})); S.aggroCount++; }   // t1433u B: на агро cd не сбрасываем
    else if (e) {
      if (!aggro && e.active && safeNow) log(globalThis.SpaceHuntI18n.t("m0025",{p0:(nm(n))}), 'grn');
      if (!aggro) e.active = false;
    }
  }
  const nowS = performance.now() / 1000;
  for (const [addr, e] of chase) {
    const n = e.n, r = rel(n);
    if (!n.roam) netGuardAggro(e, nowS);
    // улетаем далеко — убираем корпуса, остаются красные точки-спрайты
    if (!e.active && r.d > R_GUARD_FADE) { endChase(addr); continue; }
    const px = -r.dx, py = -r.dy, pz = -r.dz;   // корабль относительно звезды
    // t661u: онлайн охрана клада гонится за другим вороном — у меня кружит вокруг него (огонь — его заряды guard-fire)
    const pt = !e.active && !n.roam ? netGuardPeer(addr, nowS) : null, ptx = pt ? C.wdelta(n.x, pt.x) : 0, pty = pt ? C.wdelta(n.y, pt.y) : 0, ptz = pt ? pt.z - n.z : 0;
    // LOD: издалека корпуса крупнее + маяк ярче, вблизи — нормальный размер
    const farBoost = smooth01((r.d - 400) / (R_GUARD_DRAW - 400));
    e.guards.forEach((g, i) => {
      const sl = slotOf(n, g.slot, e.guards.length);
      const authGuard = net.ok && net.rules?.authority>=2 && !n.roam ? net.guardSnap?.get(n.address)?.[i] : null;
      let tx, ty, tz, sp;
      if(authGuard){const age=Math.min(.25,Math.max(0,(performance.now()-(authGuard.at||performance.now()))/1000));tx=C.wdelta(n.x,C.wrap(authGuard.x+(authGuard.vx||0)*age));ty=C.wdelta(n.y,C.wrap(authGuard.y+(authGuard.vy||0)*age));tz=authGuard.z+(authGuard.vz||0)*age-n.z;sp=GUARD_SPEED*3;e.active=authGuard.target===MY();}
      else if (n.roam && roamNet()) { tx = ty = tz = 0; sp = 1e9; }   // онлайн-бродяга: позицию (в т.ч. кружение в бою) ведёт сервер
      else if (e.active) {   // t1407u: кольцо 120–180, слоты 2π·i/N; t1405u зигзаг (как на сервере)
        const p = C.guardChasePose(i, e.guards.length, tt, g.jit, GUARD_SPEED);
        tx = px + p.x; ty = py + p.y; tz = pz + p.z; sp = GUARD_SPEED;
      } else if (pt) {
        const p = C.guardChasePose(i, e.guards.length, tt, g.jit, GUARD_SPEED);
        tx = ptx + p.x; ty = pty + p.y; tz = ptz + p.z; sp = GUARD_SPEED;
      } else { tx = sl.x; ty = sl.y; tz = sl.z; sp = GUARD_SPEED * 0.55; }
      const dx = tx - g.ox, dy = ty - g.oy, dz = tz - g.oz, d = Math.hypot(dx, dy, dz), stepL = Math.min(d, sp * dt);
      if (d > 0.001) { g.ox += dx / d * stepL; g.oy += dy / d * stepL; g.oz += dz / d * stepL; }
      g.s.position.set(S.x + r.dx + g.ox, n.z + g.oz, S.y + r.dy + g.oy);
      g.s.visible = guardSeen(e, Math.hypot(r.dx + g.ox, r.dy + g.oy, r.dz + g.oz));   // t839u: туман клада
      const bodyScl = 1 + farBoost * 2.8;   // издалека охотник читается как корабль, не точка
      g.s.scale.setScalar(bodyScl);
      if (g.s.userData.beacon) {
        const bop = 0.25 + farBoost * 0.55;
        g.s.userData.beacon.material.opacity = bop;
        g.s.userData.beacon.scale.setScalar((18 + farBoost * 28) / bodyScl);
      }
      if (g.s.userData.glow) g.s.userData.glow.scale.setScalar((3.5 + farBoost * 6) / bodyScl);
      g.s.updateMatrixWorld();
      // патруль смотрит по касательной орбиты; в бою — на корабль
      const rp = n.roam && roamNet() && !e.active ? roamPeerTarget(n) : null;   // онлайн-бродяга бьёт другого ворона — смотрит на него
      if (e.active) g.s.userData.body.lookAt(ship.position);
      else if (pt) g.s.userData.body.lookAt(S.x + C.wdelta(S.x, pt.x), pt.z, S.y + C.wdelta(S.y, pt.y));
      else if (rp) g.s.userData.body.lookAt(S.x + C.wdelta(S.x, rp.x), rp.z, S.y + C.wdelta(S.y, rp.y));
      else if (n.roam && Math.hypot(n.vx, n.vy, n.vz) > 1e-4) g.s.userData.body.lookAt(g.s.position.x + n.vx, g.s.position.y + n.vz, g.s.position.z + n.vy);   // бродяга смотрит по ходу
      else {
        const o = slotBase(n) || { x: 0, y: 0, z: 0 }, rx = g.ox - o.x, ry = g.oy - o.y, onR = Math.hypot(rx, ry), rr = orbitR(n);
        if (Math.abs(onR - rr) < 12 && onR > 1) g.s.userData.body.lookAt(g.s.position.x + ry / onR, g.s.position.y, g.s.position.z - rx / onR);   // t1426u: нос по касательной орбиты (направление хода)
        else { const mx = sl.x - g.ox, my = sl.y - g.oy, mz = sl.z - g.oz, ml = Math.hypot(mx, my, mz) || 1;
          g.s.userData.body.lookAt(g.s.position.x + mx / ml, g.s.position.y + mz / ml, g.s.position.z + my / ml); }
      }
      const fr = g.st.hp / g.st.max, fg = g.s.userData.fg;
      fg.scale.x = Math.max(0.05, 8 * fr); fg.material = fr > 0.6 ? BAR.ok : fr > 0.3 ? BAR.mid : BAR.low;
      fg.visible = r.d < 2500; // полоска HP только когда уже близко
      // t1433u B: каденс GUARD_FIRE ±20%, фаза у каждого своя; на агро / вне дальности cd не обнуляем
      // онлайн-бродяга: КОГДА стрелять решает сервер (roam-fire всем) — здесь не стреляем, иначе двойные заряды
      if (!(net.ok && net.rules?.authority>=2) && e.active && live && !S.dead && !safeNow && !(n.roam && roamNet()) && !(n.roam && e.fireOk === false) && !psGuardAppearing(n.roam ? 'R:' + (roamOf(n) || {}).k : 'T:' + n.address)) {   // 18.12 18:43: no guard fire while its appearance runs   // t865u: бродяга с SPOT-дистанции только сближается
        g.cd -= dt;
        if (g.cd <= 0) { const gr = guardRel(e, g);
          if (gshots.length < MAX_GUARD_BOLTS) { const b = fireGuard(e, g, gr); g.cd = GUARD_FIRE * (0.8 + Math.random() * 0.4);
            if (net.ok && !n.roam) netSend({ t: 'guard-fire', address: n.address, i, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz }); }   // t661u: зрители видят этот заряд
          else g.cd = 0.15; }
      }
    });
  }
}
// ---------- плазма: каждый Пробел / «Атаковать» = выброс ----------
// Заряды живут в логике тора (x, y, z) и рисуются относительно корабля через wdelta — шва нет.
const shots = [], bursts = [], gshots = [];
const shotMats = [glowMat(0x66e0ff, 1), glowMat(0xffd34d, 1), glowMat(0xb8f6ff, 1)];
// t1405u палитра C: ядро #FFFAF0 + широкое свечение #D4A84A (скорость плазмы 260 не менялась)
const gshotMats = [glowMat(0xfffaf0, 1), glowMat(0xd4a84a, 0.95)];
function makeGShot() {
  const g = new THREE.Group();
  const glow = new THREE.Sprite(gshotMats[1]); glow.scale.setScalar(12); g.add(glow);
  const core = new THREE.Sprite(gshotMats[0]); core.scale.setScalar(4.5); g.add(core);
  const hot = new THREE.Sprite(glowMat(0xffffff, 0.9)); hot.scale.setScalar(2); g.add(hot);
  g.visible = false; scene.add(g); return g;
}
// t1364u: зона поражения ×2 (линейно) для всех кораблей и стражей — C.HIT_ZONE_MULT, то же число на сервере.
const HIT_ZONE = (C && C.HIT_ZONE_MULT) || 1;
const BOLT_SPEED = 600, BOLT_LIFE = R_HIT / BOLT_SPEED, BOLT_HIT = 15, GUARD_HIT = GUARD_HIT_R * HIT_ZONE;   // мой заряд: попадание в стража ≤ GUARD_HIT_R (14.38, t1358u; было 9) от его центра
const BOLT_RANGE = BOLT_SPEED * BOLT_LIFE;   // = R_HIT (t1381u: 1200) от дула; с кораблём дальше (скорость суммируется)
// t1381u: жизнь заряда = R_HIT / скорость заряда корпуса → каждый корпус (boltSpeedMult 0.9–1.1) долетает до R_HIT; lifeScale стиля только удлиняет (>1), не укорачивает. Так же сервер (hunt-combat weaponStats).
const boltLife = (bs, ls = 1) => R_HIT / (bs || BOLT_SPEED) * Math.max(1, ls || 1);
const PIP_DIST = 252;   // t1381u: точка пиппера на прежних 0.6×420 (вид прицела не меняется вместе с дальностью)
const GBOLT_SPEED = 260, GBOLT_HIT = 6, MAX_GUARD_BOLTS = 40, GUARD_STANDOFF = (C && C.GUARD_STANDOFF_MIN) || 120, GUARD_SPREAD = 0.16;   // t1407u: стойка 120–180 (космос); разброс зарядов стражей не менялся
// t970u: толпа 40 у клада — капы/LOD; полный откат ?crowdPerf=0 (как до t970). Тонкая настройка: ?pshotMax= ?visBoltMul= ?peerLod=0 ?peerLodD= ?peerFarMs=
const CROWD_PERF = qs.get('crowdPerf') !== '0';
const MAX_PSHOTS = Math.max(8, Math.min(512, +qs.get('pshotMax') || (CROWD_PERF ? 48 : 512)));
const VIS_BOLT_MUL = Math.max(1, Math.min(4, +qs.get('visBoltMul') || (CROWD_PERF ? 1 : 2)));
const PEER_LOD_ON = CROWD_PERF && qs.get('peerLod') !== '0';
const PEER_LOD_D = Math.max(400, +qs.get('peerLodD') || 1800);
const PEER_FAR_MS = Math.max(0, +qs.get('peerFarMs') || 0);   // t1781u: по умолчанию каждый пакет (было 180 мс при CROWD_PERF — выкидывало свежие позиции дальних пиров)   // реже принимать state дальних peer (0 = каждый пакет)
const GBOLT_LIFE = (R_AGGRO + 150) / GBOLT_SPEED;   // хватает с дистанции агро + орбита
let volley = null;                        // последний залп — для автотестов
// aim = { kind: 'guard', e, g } | { kind: 'node', n, armed } | null
// прицел CSS top:38% — выше середины экрана; плазма летит в эту точку. Корабль ниже — зазор до прицела.
const CROSS_Y = 0.38;                       // выше середины экрана (= #cross top) — зона плазмы
const CROSS_NDC_Y = 1 - 2 * CROSS_Y;        // NDC: +1 верх, −1 низ
function aimDir(aim) {
  if (AUTO_LOCK && aim && aim.kind === 'guard' && guardAlive(aim.e, aim.g)) { const r = guardRel(aim.e, aim.g); if (r.d > 0.01) return { x: r.dx / r.d, y: r.dy / r.d, z: r.dz / r.d }; }
  if (AUTO_LOCK && aim && aim.kind === 'node') { const r = rel(aim.n); if (r.d > 0.01) return { x: r.dx / r.d, y: r.dy / r.d, z: r.dz / r.d }; }
  // луч через точку прицела на экране → совпадает с #cross во всех режимах (idle / полёт / форсаж)
  _aimNdc.set(0, CROSS_NDC_Y, 0.5).unproject(camera);
  _aimCam.copy(_aimNdc).sub(camera.position);
  const L = Math.hypot(_aimCam.x, _aimCam.z, _aimCam.y) || 1;
  // Three.js: cam (X,Y,Z) = logic (x,z,y)
  return { x: _aimCam.x / L, y: _aimCam.z / L, z: _aimCam.y / L };
}
const _aimCam = new THREE.Vector3(), _aimNdc = new THREE.Vector3();
// старт заряда: кончик носа корпуса; полёт — по лучу прицела (d), чтобы визуально вылетал из носа в крест.
function boltOrigin(d) {
  const f = fwd(), NOSE = 9;   // ~кончик клюва (beak ~−5.6…−7.4 + запас)
  return { x: C.wrap(S.x + f.x * NOSE), y: C.wrap(S.y + f.y * NOSE), z: S.z + f.z * NOSE };
}
const HITS_FIRE_RATE = 8, hitBudget = createHitBudget({ rate: HITS_FIRE_RATE, now: () => performance.now() }); let plasmaCoolAt = 0;   // t2721u v2: = node hunt-core HITS_PER_SEC
function firePlasma(aim) {
  const d = assistAim(aimDir(aim)), rt = right(), press = { aim, n: aim && (aim.n || aim.e.n), armed: !!(aim && (aim.kind === 'guard' || aim.armed)), hits: 0, resolved: false };
  if(net.ok && net.rules?.authority>=2){
    const pk=net.volleyPlan.peek();if(!pk){showFlash(globalThis.SpaceHuntI18n.t("m0026"));return press;}
    {const an0=net.authoritativeNft||0,P0=NFT.shotProfile(an0||NFT.BASE_ID),nb=P0?.countHint||pk.count;if(!hitBudget.take(nb)){const t=performance.now();if(!(plasmaCoolAt>t)){plasmaCoolAt=t+1500;showFlash(globalThis.SpaceHuntI18n.t('hunt.plasmaCool',{p0:HITS_FIRE_RATE}));}return press;}}   // t2721u v2: rate option A (node HITS_PER_SEC)
    const choice=net.volleyPlan.consume();
    sendState(true);const seq=net.seq+1,activeNft=nftActive()?nftDef.id:0,P=NFT.shotProfile(activeNft||NFT.BASE_ID),o=boltOrigin(d);
    // Counts are pre-reserved by the server, never independently rolled in this branch.
    // t1229u: predict with the hull the SERVER fires (authoritativeNft), not only when the displayed hull matches it: during a hull
    // switch / before the server's 'hull' reply the own shot used to be unpredicted (origin from the late echo, behind the nose).
    // Visual only: the server volley (same nft) replaces it; a different echo nft is disposed + respawned by plasmaUI as before.
    {const an=net.authoritativeNft||0,PA=an===activeNft?P:NFT.shotProfile(an||NFT.BASE_ID),bs=an===activeNft?boltSpeed():boltSpeedFor(an);
      const spec={count:PA?.countHint||0,spread:PA?.spread||.9,boltSpeed:bs,life:boltLife(bs,PA?.lifeScale||1),release:net.rules?.plasmaRelease===1};
      plasmaUI.accept({...predictedVolley({ref:net.connectionRef,seq,round:net.session,from:MY(),nft:an,pos:S,velocity:{x:S.vx,y:S.vy,z:S.vz},dir:d,spec,count:choice.count}),own:true},0,true);}
    spawnBurst(o.x,o.y,o.z,P?.color||0x9fe8ff,.12,S.vx,S.vy,S.vz);sfx('plasma',1,.95+Math.random()*.1);
    netSend({t:'fire',volleyIndex:choice.index,dx:d.x,dy:d.y,dz:d.z});volley=press;return press;
  }
  // NFT-корпус: свой вид заряда (NFT.shotProfile) — размер/хвост/текстура/цвет; попадание считается так же.
  // twin_stream / fork / двойные сферы — ровно 2 заряда (в среднем как база 1–3); дальность ×lifeScale (±12%), скорость ±10%.
  const P = nftShotNow(), bs = boltSpeed();
  const N = P && P.countHint ? P.countHint : 1 + Math.floor(Math.random() * 3);   // 1–3 заряда, каждый бьёт отдельно
  // старт с носа; летят по лучу прицела (CROSS_Y) — визуально из клюва в крест
  const o0 = boltOrigin(d), ox = o0.x, oy = o0.y, oz = o0.z;
  for (let i = 0; i < N; i++) {
    let s; if (P) s = NFT.makeBoltFx(P, 4 + Math.random() * 2.5); else { s = new THREE.Sprite(shotMats[i % 3]); s.scale.setScalar(4 + Math.random() * 2.5); } scene.add(s);
    const side = (i - (N - 1) / 2) * (P ? P.spread : 0.9);   // почти без разброса по курсу прицела
    // плазма = дуло BOLT_SPEED + скорость корабля (иначе на форсаже обгоняешь свой залп)
    const b = { s, press, x: ox + rt.x * side, y: oy + rt.y * side, z: oz, spd: bs, col: P ? P.color : 0x66e0ff,
      vx: d.x * bs + S.vx, vy: d.y * bs + S.vy, vz: d.z * bs + S.vz, t: 0, T: boltLife(bs, P ? P.lifeScale : 1), delay: P && P.abreast ? 0 : i * 0.04 };   // t698u: пары (twin/fork/dual) — рядом, без задержки
    if (P && P.link && i === 0 && N > 1) NFT.linkBolt(s, rt.x * P.spread, rt.z * P.spread, rt.y * P.spread);   // катамаран: перемычка к соседу (оси Three)
    s.visible = false; shots.push(b);
  }
  spawnBurst(ox, oy, oz, P ? P.color : 0x9fe8ff, 0.12, S.vx, S.vy, S.vz); sfx('plasma', 1, 0.95 + Math.random() * 0.1);
  sendState(true);
  netSend({ t: 'fire', x: ox, y: oy, z: oz, dx: d.x, dy: d.y, dz: d.z, svx: S.vx, svy: S.vy, svz: S.vz });
  volley = press; return press;
}
function fireGuard(e, g, gr, jit) {   // jit — разброс с сервера (бродячие онлайн: тот же, что у зрителей)
  const n = e.n, ox = C.wrap(S.x + gr.dx), oy = C.wrap(S.y + gr.dy), oz = S.z + gr.dz;
  const tf = gr.d / GBOLT_SPEED, lx = -gr.dx + S.vx * tf * 0.6, ly = -gr.dy + S.vy * tf * 0.6, lz = -gr.dz + S.vz * tf * 0.6;   // небольшое упреждение
  const sp = GUARD_SPREAD, L0 = Math.hypot(lx, ly, lz) || 1, J = jit || [(Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp];
  const dx = lx / L0 + J[0], dy = ly / L0 + J[1], dz = lz / L0 + J[2], dd = Math.hypot(dx, dy, dz) || 1;
  const s = makeGShot();
  sfx('guardBolt', Math.max(0.25, 1 - gr.d / 1200), 0.92 + Math.random() * 0.16);
  const b = { s, e, g, n, d0: gr.d, x: ox, y: oy, z: oz, vx: dx / dd * GBOLT_SPEED, vy: dy / dd * GBOLT_SPEED, vz: dz / dd * GBOLT_SPEED, t: 0 };
  gshots.push(b); return b;
}
// заряд стража по ДРУГОМУ ворону (t661u) — только картинка: тот же спрайт/скорость, урона мне нет; гаснет у цели
function spawnVisBolt(x, y, z, vx, vy, vz, target, kind, delay = 0) {
  if (gshots.length >= MAX_GUARD_BOLTS * VIS_BOLT_MUL) return null;
  const d = Math.hypot(C.wdelta(S.x, x), C.wdelta(S.y, y), z - S.z); if (d > R_GUARD_DRAW) return null;
  const s = makeGShot();
  sfx('guardBolt', Math.max(0.08, 0.6 - d / 2000), 0.92 + Math.random() * 0.16);
  const b = { s, vis: true, target, kind, x, y, z, vx, vy, vz, t: 0, delay }; gshots.push(b);
  net.visBolts = (net.visBolts || 0) + 1; return b;
}
function spawnBurst(x, y, z, color, life = 0.25, vx = 0, vy = 0, vz = 0) {
  const s = new THREE.Sprite(glowMat(color, 1)); s.scale.setScalar(8); scene.add(s);
  // логические x,y,z + скорость: вспышка дула едет с кораблём, удары остаются в мире
  bursts.push({ s, x, y, z, vx, vy, vz, t: 0, life });
}

// t1645u: hit flash B — short fresnel rim + inflated back-face outline in the attacker's plasma colour.
// One merged overlay (2 draw calls) per hull, shared ShaderMaterial uniforms. Hull materials are not tinted.
// Geometry is built lazily on first flash and rebuilt if the visible skin changes. Overlays are fxOnly (hitboxes unchanged).
const HITFLASH_LIFE = 0.30, HITFLASH_ATTACK = 0.16, HITFLASH_MIN_R = 0.12;
const hitFlashes = [];
function plasmaColorOf(P) {
  if (!P) return 0x66e0ff;
  const c = P.color;
  if (typeof c === 'number' && isFinite(c)) return c >>> 0;
  try { return new THREE.Color(c).getHex(); } catch (_) { return 0x66e0ff; }
}
function myPlasmaColor() { try { return plasmaColorOf(typeof nftShotNow === 'function' ? nftShotNow() : null); } catch (_) { return 0x66e0ff; } }
function peerPlasmaColor(p) {
  const u = p && p.g && p.g.userData;
  if (!u) return 0x66e0ff;
  const P = u.nftId > 0 ? NFT.shotProfile(u.nftId) : u.base ? BASE_SHOT : null;
  return plasmaColorOf(P);
}
function localHullRoot() {
  if (localBio && localBio.visible) return localBio;
  if (shipNft && shipNft.visible) return (typeof nftActive === 'function' && nftActive() ? nftMesh : baseMesh) || shipNft;
  return shipDefault;
}
function peerHullRoot(p) { return p && p.g && p.g.userData && p.g.userData.body; }
function canHitFlashMesh(o) {
  if (!o || !o.isMesh || !o.visible || !o.geometry || o.isSprite) return false;
  if (o.userData && (o.userData.hitFlash || o.userData.fxOnly || o.userData.underGlow || o.userData.engineFx === true || o.userData.engineDisc)) return false;
  const m = o.material; if (!m || Array.isArray(m)) return false;
  if (m.transparent && m.opacity < 0.8) return false;
  if (m.blending === THREE.AdditiveBlending) return false;
  const g = o.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (g.boundingSphere && g.boundingSphere.radius < HITFLASH_MIN_R) return false;
  return true;
}
function hitFlashKey(root) {
  let k = '';
  root.traverse(o => { if (canHitFlashMesh(o)) k += o.uuid + ','; });
  return k;
}
function mergeHullGeoms(list) {
  const pos = [], nrm = [], p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const { geometry: g, matrix } of list) {
    const pa = g.attributes.position; if (!pa) continue;
    if (!g.attributes.normal) g.computeVertexNormals();
    const na = g.attributes.normal; nm.getNormalMatrix(matrix);
    const write = i => {
      p.fromBufferAttribute(pa, i).applyMatrix4(matrix);
      n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z);
    };
    if (g.index) { const idx = g.index; for (let i = 0; i < idx.count; i++) write(idx.getX(i)); }
    else { for (let i = 0; i < pa.count; i++) write(i); }
  }
  if (!pos.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}
function disposeHitFlash(root) {
  const rec = root && root.userData && root.userData.hitFlash;
  if (!rec) return;
  rec.overlays.forEach(o => { if (o.parent) o.parent.remove(o); });
  rec.mats.forEach(m => { try { m.dispose(); } catch (_) {} });
  if (rec.geom) try { rec.geom.dispose(); } catch (_) {}
  const i = hitFlashes.indexOf(rec);
  if (i >= 0) hitFlashes.splice(i, 1);
  root.userData.hitFlash = null;
}
function disposeLocalHitFlashes() {
  disposeHitFlash(nftMesh); disposeHitFlash(baseMesh); disposeHitFlash(shipDefault); disposeHitFlash(localBio);
}
function attachHitFlash(root) {
  if (!root) return null;
  const key = hitFlashKey(root);
  if (root.userData.hitFlash && root.userData.hitFlash.key === key) return root.userData.hitFlash;
  if (root.userData.hitFlash) disposeHitFlash(root);
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const list = [];
  root.traverse(o => {
    if (!canHitFlashMesh(o)) return;
    list.push({ geometry: o.geometry, matrix: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) });
  });
  const geom = mergeHullGeoms(list);
  if (!geom) return null;
  const uniforms = {
    uPulse: { value: 0 },
    uColor: { value: new THREE.Color(0x66e0ff) },
    uOut: { value: 0.10 }
  };
  geom.computeBoundingSphere();
  if (geom.boundingSphere) uniforms.uOut.value = Math.max(0.06, Math.min(0.16, geom.boundingSphere.radius * 0.012));
  const fresnelMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec3 vWPos;varying vec3 vN;void main(){vec4 wp=modelMatrix*vec4(position,1.0);vWPos=wp.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*wp;}',
    fragmentShader: 'uniform float uPulse;uniform vec3 uColor;varying vec3 vWPos;varying vec3 vN;void main(){vec3 V=normalize(cameraPosition-vWPos);float ndv=abs(dot(normalize(vN),V));float fres=pow(clamp(1.0-ndv,0.0,1.0),1.25);float rim=pow(clamp(1.0-ndv,0.0,1.0),3.2);float glow=fres*0.42+rim*1.9;float a=clamp(glow*uPulse*1.35,0.0,1.0);if(a<0.02)discard;gl_FragColor=vec4(uColor*(0.7+1.1*a),a);}',
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const outlineMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'uniform float uOut;void main(){vec3 p=position+normal*uOut;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}',
    fragmentShader: 'uniform float uPulse;uniform vec3 uColor;void main(){float a=uPulse*0.62;if(a<0.02)discard;gl_FragColor=vec4(uColor*1.25,a);}',
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.BackSide
  });
  const mk = mat => {
    const m = new THREE.Mesh(geom, mat);
    m.userData.hitFlash = true; m.userData.fxOnly = true; m.frustumCulled = false; m.visible = false; m.renderOrder = 4;
    return m;
  };
  const fres = mk(fresnelMat), outl = mk(outlineMat);
  root.add(fres); root.add(outl);
  const rec = { uniforms, overlays: [fres, outl], mats: [fresnelMat, outlineMat], geom, key, t: 0, life: 0 };
  root.userData.hitFlash = rec;
  return rec;
}
function flashHull(root, color, life = HITFLASH_LIFE) {
  if (!root) return false;
  const rec = attachHitFlash(root);
  if (!rec) return false;
  rec.t = 0; rec.life = life > 0 ? life : HITFLASH_LIFE;
  rec.uniforms.uColor.value.setHex((color >>> 0) & 0xffffff);
  rec.uniforms.uPulse.value = 0;
  rec.overlays.forEach(o => { o.visible = true; });
  if (hitFlashes.indexOf(rec) < 0) hitFlashes.push(rec);
  return true;
}
function updateHitFlashes(dt) {
  for (let i = hitFlashes.length - 1; i >= 0; i--) {
    const rec = hitFlashes[i]; rec.t += dt;
    let p = 0;
    if (rec.t < rec.life) {
      const u = rec.t / rec.life;
      p = u < HITFLASH_ATTACK ? u / HITFLASH_ATTACK : 1 - (u - HITFLASH_ATTACK) / (1 - HITFLASH_ATTACK);
    }
    rec.uniforms.uPulse.value = p;
    if (rec.t >= rec.life) {
      rec.uniforms.uPulse.value = 0;
      rec.overlays.forEach(o => { o.visible = false; });
      hitFlashes.splice(i, 1);
    }
  }
}
// ---------- t875u: взрыв стража Wardspike как в трейлере ----------
// белая звёздная вспышка → раздувающийся жёлто-оранжевый огненный шар с тёмными осколками → искры/угли разлетаются и гаснут (~0.9 с).
// Только Three.js спрайты + LineSegments (как spawnBurst). ?boomScale= (×размер, по умолч. 1), ?boomSparks= (кол-во искр, 22).
const BOOM_K = Math.max(0.2, +qs.get('boomScale') || 1), BOOM_SPARKS = Math.max(4, Math.min(64, +qs.get('boomSparks') || 22));
// t986u: A+C — ?boomFull=1 старые размеры/fire2/×3.5; ?boomFar=0 выкл. «далеко/толпа = точка»
const BOOM_FULL = qs.get('boomFull') !== '0', BOOM_FAR = qs.get('boomFar') === '1';   // t995u: full boom by default
const BOOM_LIFE = 0.95;
const BOOM_SLOW = Math.max(1, +qs.get('boomSlow') || 1), BOOM_DEMO = qs.has('boomDemo');   // превью: ?boomDemo (взрыв перед камерой каждые 2 с) · ?boomSlow=10 (замедление)
let boomDemoT = 0.5;
function boomAhead(dist = 140) { camera.updateMatrixWorld(); const d = new THREE.Vector3(); camera.getWorldDirection(d); const P = camera.position.clone().addScaledVector(d, dist); return spawnGuardExplode(P.x, P.z, P.y); }
const boomFireTex = (() => {   // пушистый огненный шар: белое ядро → жёлтый → оранжевый → красный край + тёмные осколки
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = C.rngFor('boom-fire');
  const blob = (x, y, rad, stops) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); stops.forEach(([o, s]) => gr.addColorStop(o, s)); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill(); };
  for (let i = 0; i < 14; i++) { const a = r() * Math.PI * 2, d = r() * 52, rad = 34 + r() * 40;
    blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, rad, [[0, 'rgba(255,170,60,0.9)'], [0.6, 'rgba(230,80,20,0.55)'], [1, 'rgba(160,30,10,0)']]); }
  for (let i = 0; i < 9; i++) { const a = r() * Math.PI * 2, d = r() * 36, rad = 22 + r() * 30;
    blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, rad, [[0, 'rgba(255,240,140,1)'], [0.55, 'rgba(255,190,60,0.75)'], [1, 'rgba(255,140,40,0)']]); }
  blob(128, 128, 46, [[0, 'rgba(255,255,235,1)'], [0.5, 'rgba(255,240,170,0.8)'], [1, 'rgba(255,220,120,0)']]);
  for (let i = 0; i < 16; i++) { const a = r() * Math.PI * 2, d = 18 + r() * 60, w = 3 + r() * 7, h = 2 + r() * 4;   // осколки корпуса
    g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * Math.PI); g.fillStyle = `rgba(${40 + r() * 40 | 0},${15 + r() * 15 | 0},10,${0.65 + r() * 0.3})`; g.fillRect(-w / 2, -h / 2, w, h); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const boomStarTex = (() => {   // белая звезда-вспышка с лучами (кадр explode-04)
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = C.rngFor('boom-star');
  g.globalCompositeOperation = 'lighter'; g.translate(128, 128);
  for (let i = 0; i < 26; i++) { const a = r() * Math.PI * 2, L = 50 + r() * 76, w = 1.5 + r() * 3;
    const gr = g.createLinearGradient(0, 0, Math.cos(a) * L, Math.sin(a) * L); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,200,170,0)');
    g.strokeStyle = gr; g.lineWidth = w; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.stroke(); }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 60); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,250,230,0.9)'); gr.addColorStop(1, 'rgba(255,220,180,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 60, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const booms = [];
const SPARK_COLS = [0xffffff, 0xffe08a, 0xffa040, 0xff6a2a, 0xff6aa0, 0xff9ad0];   // как в трейлере: белые/оранжевые/розовые лучи
function boomSprite(tex, color, blending, rot = 0) {
  const m = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 1, blending, depthWrite: false, fog: true, rotation: rot });
  const s = new THREE.Sprite(m); s.scale.setScalar(0.01); s.visible = false; scene.add(s); return s;
}
// t902u: пул взрывов. Раньше каждый взрыв создавал 17 спрайтов + 18 материалов + геометрию и диспозил их в конце —
// LineBasicMaterial(vertexColors) уникален → WebGL-программа компилировалась на КАЖДОМ взрыве и удалялась после (рывок кадра).
// Теперь риги создаются один раз (прогрев при загрузке), переиспользуются; одновременно ≤ BOOM_MAX, лишний — забирает самый старый.
const BOOM_MAX = Math.max(1, Math.min(32, +qs.get('boomMax') || (BOOM_FULL ? 5 : 1))), BOOM_EMBERS = BOOM_FULL ? Math.round(BOOM_SPARKS * 0.6) : BOOM_SPARKS;
const BOOM_LOD_D = 2500;   // дальше — половина углей
// t965u/t966u: пачка убийств (клад / 40 игроков) — LOD + квота 2 спавна/кадр + skip дальних при толпе; пул = BOOM_MAX
const boomPool = [];
function makeBoomRig() {
  const parts = [];
  const add = (s, o) => parts.push(Object.assign({ s, vx: 0, vy: 0, vz: 0, x: 0, y: 0, z: 0 }, o));
  add(boomSprite(boomStarTex, 0xffffff, THREE.AdditiveBlending), { kind: 'flash', life: 0.26, s0: 10, s1: 64 });
  add(boomSprite(glowTex, 0xff8a3a, THREE.AdditiveBlending), { kind: 'halo', life: 0.75, s0: 26, s1: 100, h0: BOOM_FULL ? 26 : 14, h1: BOOM_FULL ? 100 : 50 });
  add(boomSprite(boomFireTex, 0xffffff, THREE.NormalBlending), { kind: 'fire', life: 0.9, s0: BOOM_FULL ? 12 : 8, s1: BOOM_FULL ? 52 : 30 });
  add(boomSprite(boomFireTex, 0xffd080, THREE.AdditiveBlending), { kind: 'fire2', life: 0.6, s0: 9, s1: 38 });
  for (let i = 0; i < BOOM_EMBERS; i++) add(boomSprite(glowTex, SPARK_COLS[1], THREE.AdditiveBlending), { kind: 'ember', life: 1, s0: 3, s1: 0 });
  const n = BOOM_SPARKS, lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
  lines.frustumCulled = false; lines.visible = false; scene.add(lines);
  const dirs = []; for (let i = 0; i < n; i++) dirs.push([0, 0, 0, 0]);
  return { parts, lines, dirs, x: 0, y: 0, z: 0, k: 1, t: 0 };
}
function freeBoom(b) { for (const p of b.parts) p.s.visible = false; b.lines.visible = false; boomPool.push(b); }
// t966u: 40 игроков у клада — пачка kill→guards. Не больше BOOM_SPAWN_PER_FRAME новых взрывов за кадр; дальние при уже живой пачке пропускаем.
let _boomSpawnFrame = -1, _boomSpawnLeft = 0;
const BOOM_SPAWN_PER_FRAME = Math.max(1, Math.min(8, +qs.get('boomSpawn') || 2));
const BOOM_CROWD_D = Math.max(400, +qs.get('boomCrowdD') || 1400);   // при ≥2 живых взрывах дальше — skip
// t992u E+F: по умолчанию — одна светящаяся точка ~0.4 с; если взрыв уже жив — новый не рисуем. ?boomFull=1 — прежний A+C.
let boomDot = null;
// t1108u: за R_GUARD_DRAW (зона видимости корпусов) — полный VFX не рисуем; вспышка дальнего боя = маленькие жёлтые точки.
const FAR_BOOM_N = Math.max(3, Math.min(12, +qs.get('farBoomDots') || 6));
const FAR_BOOM_LIFE = Math.max(0.25, Math.min(1.2, +qs.get('farBoomLife') || 0.55));
const FAR_BOOM_MAX_D = R_GUARD_DRAW * Math.max(1.5, Math.min(4, +qs.get('farBoomMul') || 2.5));   // дальше — вообще тишина
const FAR_BOOM_COL = 0xffe050;
const farBooms = [];
const farBoomPool = [];
function makeFarBoomDot() {
  // fog:false — иначе на R_GUARD_DRAW+ точки съедает туман
  const m = new THREE.SpriteMaterial({ map: glowTex, color: FAR_BOOM_COL, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m); s.scale.setScalar(0.01); s.visible = false; scene.add(s);
  return { s, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: FAR_BOOM_LIFE, s0: 2, ph: 0 };
}
function spawnFarBoomDots(x, y, z, d = R_GUARD_DRAW) {
  const R = Math.random;
  // масштаб растёт с дистанцией, чтобы «маленькие» точки всё же читались на экране (полный бум на близкой — ×50–100)
  const distK = 1 + smooth01((d - R_GUARD_DRAW) / Math.max(1, FAR_BOOM_MAX_D - R_GUARD_DRAW)) * 1.8;
  for (let i = 0; i < FAR_BOOM_N; i++) {
    const b = farBoomPool.pop() || makeFarBoomDot();
    const u = R() * 2 - 1, th = R() * Math.PI * 2, q = Math.sqrt(Math.max(0, 1 - u * u)), sp = 12 + R() * 40;
    b.x = x + (R() - 0.5) * 10; b.y = y + (R() - 0.5) * 10; b.z = z + (R() - 0.5) * 10;
    b.vx = q * Math.cos(th) * sp; b.vy = q * Math.sin(th) * sp; b.vz = u * sp;
    b.t = 0; b.life = FAR_BOOM_LIFE * (0.75 + R() * 0.35); b.ph = R() * 6.28;
    b.s0 = (8 + R() * 10) * distK;   // ~8–18 у края видимости, до ~30 дальше
    b.s.material.color.setHex(FAR_BOOM_COL); b.s.material.opacity = 1; b.s.visible = true; b.s.scale.setScalar(b.s0);
    farBooms.push(b);
  }
  if (net) net.booms = (net.booms || 0) + 1;
  return farBooms[farBooms.length - 1] || null;
}
function updateFarBooms(dt) {
  for (let i = farBooms.length - 1; i >= 0; i--) {
    const b = farBooms[i]; b.t += dt; const f = b.t / b.life;
    if (f >= 1) { b.s.visible = false; farBooms.splice(i, 1); farBoomPool.push(b); continue; }
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const dr = Math.exp(-1.8 * dt); b.vx *= dr; b.vy *= dr; b.vz *= dr;
    b.s.position.set(S.x + C.wdelta(S.x, b.x), b.z, S.y + C.wdelta(S.y, b.y));
    const sc = b.s0 * (1 + f * 0.55); b.s.scale.set(sc, sc, 1);
    b.s.material.opacity = (1 - f) * (1 - f) * (0.85 + 0.15 * Math.sin(b.t * 40 + b.ph));
  }
}
function spawnGuardExplode(x, y, z, k = 1) {
  const d = Math.hypot(C.wdelta(S.x, x), C.wdelta(S.y, y), z - S.z);
  // t1108u: вне видимости корпусов — жёлтые точки; слишком далеко — skip
  if (d > R_GUARD_DRAW) return d > FAR_BOOM_MAX_D ? null : spawnFarBoomDots(x, y, z, d);
  if (!BOOM_FULL) {
    if (boomDot && boomDot.on) return null;
    if (!boomDot) return null;
    Object.assign(boomDot, { on: true, t: 0, x, y, z, k: BOOM_K * (1 + smooth01((d - 400) / 4000) * 0.5) * k });
    if (net) net.booms = (net.booms || 0) + 1;
    return boomDot;
  }
  const fr = typeof performance !== 'undefined' ? performance.now() : 0;
  if ((fr | 0) !== _boomSpawnFrame) { _boomSpawnFrame = fr | 0; _boomSpawnLeft = BOOM_SPAWN_PER_FRAME; }
  // t966u: толпа — дальние kill не ставим в очередь, если уже есть живые взрывы (кадр не жрём reset'ом слотов)
  if (booms.length >= 2 && d > BOOM_CROWD_D) return null;
  if (_boomSpawnLeft <= 0) {
    if (booms.length >= BOOM_MAX) return null;   // кап полон и квота кадра кончилась — дроп
    // ещё есть слот, но квота 0: не аллоцируем новый спавн в этом кадре
    return null;
  }
  _boomSpawnLeft--;
  k *= BOOM_K * (1 + smooth01((d - 400) / 4000) * (BOOM_FULL ? 2.5 : 0.5));   // издалека крупнее (как корпус стража) — читается на дистанции
  if (booms.length >= BOOM_MAX) freeBoom(booms.shift());   // кап одновременных: самый старый уступает
  // t965u: у клада 2+ взрыва сразу — lite (½ углей/искр, без fire2); 4+ — только вспышка+шар
  const dot = BOOM_FAR && (d > 1500 || booms.length >= 2);   // t986u C: одна светящаяся точка
  const busy = booms.length, heavy = busy >= 4, lite = heavy || busy >= 2 || d > BOOM_LOD_D;
  const b = boomPool.pop() || makeBoomRig(), R = Math.random;
  const ne = heavy ? 0 : lite ? BOOM_EMBERS >> 1 : BOOM_EMBERS;
  const ns = dot ? 0 : heavy ? Math.max(4, BOOM_SPARKS >> 2) : lite ? BOOM_SPARKS >> 1 : BOOM_SPARKS;
  b.x = x; b.y = y; b.z = z; b.k = k; b.t = 0; b.ns = ns; b.lite = lite; b.dot = dot;
  let ei = 0;
  for (const p of b.parts) {
    const m = p.s.material; p.x = p.y = p.z = 0; p.vx = p.vy = p.vz = 0; m.opacity = 1; p.s.visible = true; p.off = false;
    if (dot && p.kind !== 'halo') { p.s.visible = false; p.off = true; continue; }
    if (p.kind === 'halo') { p.s0 = dot ? 4 : p.h0; p.s1 = dot ? 16 : p.h1; }
    if (p.kind === 'flash') m.rotation = R() * 6.28;
    else if (p.kind === 'fire') { m.rotation = R() * 6.28; p.spin = (R() - 0.5) * 1.2; m.color.setHex(0xffffff); }
    else if (p.kind === 'fire2') {
      if (lite || !BOOM_FULL) { p.s.visible = false; p.off = true; continue; }
      m.rotation = R() * 6.28; p.spin = (R() - 0.5) * 2;
    } else if (p.kind === 'ember') {   // угли: летят наружу, тормозят, мерцают
      if (ei++ >= ne) { p.s.visible = false; p.off = true; continue; }
      const u = R() * 2 - 1, th = R() * Math.PI * 2, q = Math.sqrt(1 - u * u), sp = (60 + R() * 160) * k;
      m.color.setHex(SPARK_COLS[1 + (R() * 4 | 0)]); p.life = 0.55 + R() * 0.45; p.s0 = 3 + R() * 3.5; p.ei = ei;
      p.vx = q * Math.cos(th) * sp; p.vy = q * Math.sin(th) * sp; p.vz = u * sp;
    }
  }
  // лучи-искры: тонкие отрезки от центра наружу (голова быстрее хвоста), розово-оранжевые
  const ca = b.lines.geometry.attributes.color, col = ca.array, cc = _boomC, pa0 = b.lines.geometry.attributes.position.array;
  for (let i = 0; i < b.dirs.length; i++) {
    const dd = b.dirs[i];
    if (i >= ns) { dd[3] = 0; const o = i * 6; pa0[o] = pa0[o + 1] = pa0[o + 2] = pa0[o + 3] = pa0[o + 4] = pa0[o + 5] = 0; continue; }
    const u = R() * 2 - 1, th = R() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    dd[0] = q * Math.cos(th); dd[1] = u; dd[2] = q * Math.sin(th); dd[3] = 100 + R() * 220; cc.setHex(SPARK_COLS[R() * SPARK_COLS.length | 0]);
    const o = i * 6; col[o] = cc.r; col[o + 1] = cc.g; col[o + 2] = cc.b; col[o + 3] = cc.r * 0.3; col[o + 4] = cc.g * 0.15; col[o + 5] = cc.b * 0.15;
  }
  ca.needsUpdate = true; b.lines.geometry.attributes.position.needsUpdate = true; b.lines.visible = ns > 0; b.lines.material.opacity = 1;
  booms.push(b);
  if (net) net.booms = (net.booms || 0) + 1;
  return b;
}
const _boomC = new THREE.Color(), _boomA = new THREE.Color(0xffffff), _boomB = new THREE.Color(0xff7a30), _boomD = new THREE.Color(0x5a1a10);
// t902u: прогрев — 2 рига в пул + компиляция их программ и загрузка текстур до первого боя (первый взрыв без рывка)
if (BOOM_FULL) { for (let i = 0; i < BOOM_MAX; i++) boomPool.push(makeBoomRig());   // t965u: полный пул — без аллока в бою у клада
  try { for (const b of boomPool) { for (const p of b.parts) p.s.visible = true; b.lines.visible = true; }
    renderer.compile(scene, camera); if (renderer.initTexture) { renderer.initTexture(boomFireTex); renderer.initTexture(boomStarTex); }
  } catch (_) {} for (const b of boomPool) { for (const p of b.parts) p.s.visible = false; b.lines.visible = false; } }
if (!BOOM_FULL) boomDot = { s: boomSprite(glowTex, 0xffa050, THREE.AdditiveBlending), on: false, t: 0, x: 0, y: 0, z: 0, k: 1 };   // t992u: заранее, без компиляции в бою
function updateBooms(dt) {
  if (BOOM_DEMO && (boomDemoT -= dt) <= 0) { boomDemoT = 2 * BOOM_SLOW; boomAhead(); }
  updateFarBooms(dt);   // t1108u: жёлтые точки дальних боёв — свой таймер (без boomSlow)
  dt /= BOOM_SLOW;
  if (boomDot && boomDot.on) { const b = boomDot; b.t += dt; const f = b.t / 0.4;
    if (f >= 1) { b.on = false; b.s.visible = false; }
    else { b.s.visible = true; b.s.position.set(S.x + C.wdelta(S.x, b.x), b.z, S.y + C.wdelta(S.y, b.y)); const sc = b.k * (30 + 40 * f); b.s.scale.set(sc, sc, 1); b.s.material.opacity = 1 - f * f; } }
  for (let i = booms.length - 1; i >= 0; i--) {
    const b = booms[i]; b.t += dt; const t = b.t, k = b.k;
    const cx = S.x + C.wdelta(S.x, b.x), cy = b.z, cz = S.y + C.wdelta(S.y, b.y);
    for (const p of b.parts) {
      const s = p.s, m = s.material, f = Math.min(1, t / p.life);
      if (p.off) continue;
      if (f >= 1) { s.visible = false; continue; }
      if (p.kind === 'ember') { const dr = Math.exp(-2.6 * dt); p.vx *= dr; p.vy *= dr; p.vz *= dr; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      s.position.set(cx + p.x, cy + p.z, cz + p.y);
      const e = 1 - Math.pow(1 - f, 3);   // ease-out раздувание
      if (p.kind === 'flash') { s.scale.setScalar((p.s0 + (p.s1 - p.s0) * Math.min(1, f * 3)) * k); m.opacity = f < 0.25 ? 1 : 1 - (f - 0.25) / 0.75; }
      else if (p.kind === 'ember') { s.scale.setScalar(p.s0 * k * (1 - f * 0.6)); m.opacity = (1 - f) * (0.7 + 0.3 * (0.5 + 0.5 * Math.sin(t * 38 + (p.ei || 0)))); }   // t965u: без Math.random/кадр
      else {
        s.scale.setScalar((p.s0 + (p.s1 - p.s0) * e) * k); if (p.spin) m.rotation += p.spin * dt;
        m.opacity = p.kind === 'halo' ? 0.85 * (1 - f) * (1 - f) : f < 0.35 ? 1 : Math.max(0, 1 - (f - 0.35) / 0.65);
        if (p.kind === 'fire') { if (f < 0.3) _boomC.copy(_boomA).lerp(_boomB, f / 0.3 * 0.35); else _boomC.copy(_boomA).lerp(_boomB, 0.35).lerp(_boomD, (f - 0.3) / 0.7); m.color.copy(_boomC); }
      }
    }
    const lf = Math.min(1, t / 0.5), pa = b.lines.geometry.attributes.position, arr = pa.array, nSpark = b.ns != null ? b.ns : b.dirs.length;
    b.lines.position.set(cx, cy, cz); b.lines.visible = lf < 1 && nSpark > 0; b.lines.material.opacity = 1 - lf;
    if (lf < 1 && nSpark > 0) { const e = 1 - Math.pow(1 - lf, 2);
      for (let j = 0; j < nSpark; j++) { const dd = b.dirs[j], dx = dd[0], dy = dd[1], dz = dd[2], sp = dd[3], h = sp * e * k * 0.45, tl = h * (0.25 + lf * 0.5);
        arr[j * 6] = dx * h; arr[j * 6 + 1] = dy * h; arr[j * 6 + 2] = dz * h; arr[j * 6 + 3] = dx * tl; arr[j * 6 + 4] = dy * tl; arr[j * 6 + 5] = dz * tl; }
      pa.needsUpdate = true; }
    if (t >= BOOM_LIFE + 0.1) { booms.splice(i, 1); freeBoom(b); }   // t902u: в пул, без dispose (программа и буферы остаются на GPU)
  }
}
// ---------- хитбоксы по модели (приказ капитана 2026-10-27: для ВСЕХ кораблей) ----------
// Заряд попадает, если его отрезок за кадр пересёк коробку корпуса корабля (Box3 видимых мешей в осях корабля:
// конус+крыло у чужих, Lexx у своего, био-GLB у капитана). Спрайты (пламя, маяк, полоска HP) не в счёт.
// Коробка — в «настоящих» единицах корабля: дальнее увеличение чужих (body.scale до ×4) её не раздувает.
// HB_PAD — полутолщина плазменного сгустка. Нет модели → прежний центр-радиус (PVP_HIT / GBOLT_HIT).
const HB_PAD = 1.5;
const _hbInv = new THREE.Matrix4(), _hbM = new THREE.Matrix4(), _hbBox = new THREE.Box3(), _hbA = new THREE.Vector3(), _hbD = new THREE.Vector3(), _hbQ = new THREE.Quaternion();
function hullBox(root) {
  root.updateWorldMatrix(true, true); _hbInv.copy(root.matrixWorld).invert();
  const box = new THREE.Box3();
  (function walk(o) { for (const c of o.children) { if (!c.visible || c.userData.fxOnly) continue;   // t1131u: факелы сопел — не корпус
    if (c.isMesh && !c.isSprite && c.geometry) { const g = c.geometry; if (!g.boundingBox) g.computeBoundingBox(); _hbBox.copy(g.boundingBox).applyMatrix4(_hbM.multiplyMatrices(_hbInv, c.matrixWorld)); box.union(_hbBox); }
    walk(c); } })(root);
  return box.isEmpty() ? null : box;
}
function shipBox(root) { const u = root.userData; if (!u.hb) u.hb = hullBox(root); return u.hb; }
// отрезок (p → p+m, логика тора) против коробки корабля с центром c и ориентацией root.quaternion
function segHitsShip(root, px, py, pz, mx, my, mz, cx, cy, cz, pad = HB_PAD) {
  const box = shipBox(root);
  if (!box) return segDist(px, py, pz, mx, my, mz, cx, cy, cz) <= (root === ship ? GBOLT_HIT : PVP_HIT) * HIT_ZONE;
  _hbQ.copy(root.quaternion).invert();
  // логика (x, y, z) → Three (x, z, y); в оси корабля
  _hbA.set(C.wdelta(cx, px), pz - cz, C.wdelta(cy, py)).applyQuaternion(_hbQ);
  _hbD.set(mx, mz, my).applyQuaternion(_hbQ);
  let t0 = 0, t1 = 1;
  for (const k of ['x', 'y', 'z']) {
    const lo = (box.min[k] - pad) * HIT_ZONE, hi = (box.max[k] + pad) * HIT_ZONE, a = _hbA[k], d = _hbD[k];   // t1364u: (коробка ± HB_PAD) ×2 от центра корпуса
    if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return false; continue; }
    let ta = (lo - a) / d, tb = (hi - a) / d; if (ta > tb) { const q = ta; ta = tb; tb = q; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return false;
  }
  return true;
}
// ближайшая точка отрезка (prev → cur) к точке q, всё в логике тора (дельты от prev)
function segDist(px, py, pz, mx, my, mz, qx, qy, qz) {
  const ax = C.wdelta(px, qx), ay = C.wdelta(py, qy), az = qz - pz, l2 = mx * mx + my * my + mz * mz;
  const k = l2 > 0 ? Math.max(0, Math.min(1, (ax * mx + ay * my + az * mz) / l2)) : 0;
  return Math.hypot(ax - mx * k, ay - my * k, az - mz * k);
}
function updateShots(dt) {
  plasmaUI?.tick(dt);
  for (let i = shots.length - 1; i >= 0; i--) {
    const b = shots[i], aim = b.press.aim;
    if (b.delay > 0) { b.delay -= dt; if (b.delay > 0) continue; const d = aimDir(aim);   // старт из текущей позиции + актуальная скорость корабля
      const o = boltOrigin(d); b.x = o.x; b.y = o.y; b.z = o.z;
      const bs = b.spd || BOLT_SPEED; b.vx = d.x * bs + S.vx; b.vy = d.y * bs + S.vy; b.vz = d.z * bs + S.vz; }
    // без автозахвата: заряд летит по курсу прицела. Автозахват — будущий апгрейд магазина (AUTO_LOCK).
    if (AUTO_LOCK && aim && aim.kind === 'guard' && guardAlive(aim.e, aim.g)) {
      const hx = aim.e.n.x + aim.g.ox, hy = aim.e.n.y + aim.g.oy, hz = aim.e.n.z + aim.g.oz;
      const dx = C.wdelta(b.x, hx), dy = C.wdelta(b.y, hy), dz = hz - b.z, dd = Math.hypot(dx, dy, dz) || 1, sp = Math.hypot(b.vx, b.vy, b.vz);
      const k = Math.min(1, 10 * dt); b.vx += (dx / dd * sp - b.vx) * k; b.vy += (dy / dd * sp - b.vy) * k; b.vz += (dz / dd * sp - b.vz) * k;
    }
    const px = b.x, py = b.y, pz = b.z, mx = b.vx * dt, my = b.vy * dt, mz = b.vz * dt;
    b.t += dt; b.x = C.wrap(b.x + mx); b.y = C.wrap(b.y + my); b.z += mz;
    b.s.visible = true; b.s.position.set(S.x + C.wdelta(S.x, b.x), b.z, S.y + C.wdelta(S.y, b.y));
    if (b.s.userData.fx) NFT.updateBoltFx(b.s, dt, b.vx, b.vz, b.vy, b.t * (b.spd || BOLT_SPEED));   // хвост NFT-заряда (оси Three: x, z→Y, y→Z)
    // попадание в любого стража на пути заряда
    let hitG = null;
    for (const e of chase.values()) { for (const g of e.guards) if ((e.n.roam || guardLive(e, g)) && segDist(px, py, pz, mx, my, mz, e.n.x + g.ox, e.n.y + g.oy, e.n.z + g.oz) <= GUARD_HIT) { hitG = { e, g }; break; } if (hitG) break; }
    // онлайн: попадание в корабль другого ворона (PvP)
    const hitP = !hitG && net.ok ? peerOnPath(px, py, pz, mx, my, mz) : null;
    if (hitG || hitP || b.t >= b.T) {
      scene.remove(b.s); shots.splice(i, 1);
      if (hitG) onGuardHit(hitG.e, hitG.g, b.press);
      else if (hitP) onPeerHit(hitP, b.press);
      else spawnBurst(b.x, b.y, b.z, b.col || 0x66e0ff, 0.12);
    }
  }
  updatePeerShots(dt);
  const live = S.started && !S.ended && !S.dead;
  for (let i = gshots.length - 1; i >= 0; i--) {
    const b = gshots[i];if(b.delay>0){b.delay-=dt;if(b.delay>0)continue;}
    const px = b.x, py = b.y, pz = b.z, mx = b.vx * dt, my = b.vy * dt, mz = b.vz * dt;
    b.t += dt; b.x = C.wrap(b.x + mx); b.y = C.wrap(b.y + my); b.z += mz;
    b.s.visible = true; b.s.position.set(S.x + C.wdelta(S.x, b.x), b.z, S.y + C.wdelta(S.y, b.y));
    if (b.vis) {   // чужой бой: гаснет у цели (вспышка) или по времени; зритель тоже видит
      const tp = b.target===MY()?{...S,alive:!S.dead}:peers.get(b.target), at = tp && tp.alive && segDist(px, py, pz, mx, my, mz, tp.x, tp.y, tp.z) <= PVP_HIT * HIT_ZONE;
      if (at || b.t >= GBOLT_LIFE) { scene.remove(b.s); gshots.splice(i, 1); if (at) spawnBurst(tp.x, tp.y, tp.z, 0xff5533, 0.14); }
      continue;
    }
    const hit = live && segHitsShip(ship, px, py, pz, mx, my, mz, S.x, S.y, S.z);   // по модели корабля (Box3 корпуса), не по центру
    if (hit || b.t >= GBOLT_LIFE || !live) {
      scene.remove(b.s); gshots.splice(i, 1);
      if (hit) { const d = guardAlive(b.e, b.g) ? guardRel(b.e, b.g).d : b.d0;   // урон стража = та же дальность, что и мой (R_HIT до корпуса)
        if (d <= R_HIT && !safeNow) damagePlayer(DMG_IN, b.n); else flashHull(localHullRoot(), 0xffa070, 0.1);
        if (!S.started) break; }   // гибель → restartSession очистил заряды
    }
  }
  for (let i = bursts.length - 1; i >= 0; i--) {
    const u = bursts[i]; u.t += dt;
    u.x = C.wrap(u.x + u.vx * dt); u.y = C.wrap(u.y + u.vy * dt); u.z += u.vz * dt;
    u.s.position.set(S.x + C.wdelta(S.x, u.x), u.z, S.y + C.wdelta(S.y, u.y));
    u.s.scale.setScalar(8 + u.t * 70); u.s.visible = u.t < u.life;
    if (u.t >= u.life) { scene.remove(u.s); bursts.splice(i, 1); }
  }
  updateHitFlashes(dt);   // t1645u
  updateBooms(dt);   // t875u
}
function onGuardHit(e, g, press) {
  if(net.ok && net.rules?.authority>=2){press.hits++;flashHull(g.s&&g.s.userData&&g.s.userData.body,myPlasmaColor(),.15);return;}
  const n = e.n, t = n.treasure, d = guardRel(e, g).d, gx = n.x + g.ox, gy = n.y + g.oy, gz = n.z + g.oz;
  if (n.roam && roamNet()) {   // онлайн-бродяга: урон и смерть решает сервер (roam-hurt / roam-kill всем)
    if (d > R_HIT) { flashHull(g.s&&g.s.userData&&g.s.userData.body,0x88aacc,0.12); logMerge('out', c => globalThis.SpaceHuntI18n.t("m0023",{p0:(R_HIT),p1:(c)}), 'dim'); return; }
    const o = roamOf(n); if (!o) return;
    press.hits++; S.dealt += dmgOut(); flashHull(g.s&&g.s.userData&&g.s.userData.body,myPlasmaColor(),0.2); sfx('hit', 0.7, 1.15);
    netSend({ t: 'roam-hit', k: o.k, dmg: dmgOut() });
    return;
  }
  if (net.ok && net.rules && net.rules.guardSync && !n.roam) {   // t661u: онлайн — HP стражей клада у сервера (guard-hp / guards всем)
    if (d > R_HIT) { flashHull(g.s&&g.s.userData&&g.s.userData.body,0x88aacc,0.12); logMerge('out', c => globalThis.SpaceHuntI18n.t("m0023",{p0:(R_HIT),p1:(c)}), 'dim'); return; }
    let i = t.gs ? t.gs.indexOf(g.st) : -1;
    if (i < 0) { syncChase(n); i = t.gs ? t.gs.indexOf(g.st) : -1; }   // t901u: рассинхрон корпуса и t.gs — один раз перепривязываем
    if (i < 0) { flashHull(g.s&&g.s.userData&&g.s.userData.body,0x88aacc,0.12); logMerge('gdesync', c => globalThis.SpaceHuntI18n.t("m0027",{p0:(nm(n)),p1:(c)}), 'dim'); return; }
    press.hits++; S.dealt += dmgOut(); flashHull(g.s&&g.s.userData&&g.s.userData.body,myPlasmaColor(),0.2); sfx('hit', 0.7, 1.15);
    netSend({ t: 'guard-hit', address: n.address, i, dmg: dmgOut() });
    return;
  }
  const res = C.hitGuard(t, g.st, dmgOut(), d, R_HIT);
  if (res.out) { flashHull(g.s&&g.s.userData&&g.s.userData.body,0x88aacc,0.12); logMerge('out', c => globalThis.SpaceHuntI18n.t("m0023",{p0:(R_HIT),p1:(c)}), 'dim'); return; }
  press.hits++; S.dealt += res.dmg; flashHull(g.s&&g.s.userData&&g.s.userData.body,myPlasmaColor(),0.2); sfx('hit', 0.7, 1.15);
  if (!res.killed) { logMerge('outHit', c => globalThis.SpaceHuntI18n.t("m0028",{p0:(c),p1:(dmgOut()),p2:(g.st.hp),p3:(g.st.max)}), 'grn'); return; }
  S.kills++; sfx('death', 0.45, 1.6); spawnGuardExplode(gx, gy, gz);   // t875u
  if (n.roam) { onRoamKilled(n); return; }   // офлайн-бродяга (онлайн — ветка roam-hit выше)   // бродячий Wardspike: без клада, без лута, в сеть не шлём
  netSend({ t: 'guard', address: n.address, guards: t.guards });   // другие вороны видят меньше охраны
  log(globalThis.SpaceHuntI18n.t("m0029",{p0:(nm(n)),p1:(t.guards)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m1386",{p0:(t.guards ? " "+globalThis.SpaceHuntI18n.t("m1385",{p0:(t.guards)}) : '')}));
  refreshTreasure(n); dockKey = '';
  if (t.guards <= 0) { log(globalThis.SpaceHuntI18n.t("m0032",{p0:(nm(n)),p1:(R_SHOP),p2:(t.coins)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m1387",{p0:(t.coins)})); }
}
// E: у родного ворона / Eye с полным трюмом — выгрузка; иначе у звезды (≤ R_SHOP) без охраны — клад в трюм
function lootNearest() {
  if (!S.started || S.ended) { log(globalThis.SpaceHuntI18n.t("m0035"), 'dim'); return; }
  if (S.role === 'spectator' || (S.dead && net.ok)) { log(globalThis.SpaceHuntI18n.t("m0036"), 'dim'); return; }
  const ud = C.unloadDock(world, S, HOME, R_SHOP);
  if (ud && S.cargo > 0 && canDockAct()) return unloadCargo(ud);
  if (S.phase === 'extract') { log(globalThis.SpaceHuntI18n.t("m0037"), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m0038")); return; }
  if (!canFightNow()) { log(globalThis.SpaceHuntI18n.t("m0039"), 'dim'); return; }
  let free = null, guarded = null;
  for (const n of world.treasures) { const t = n.treasure; if (t.coins <= 0) continue; const d = rel(n).d; if (d > R_SHOP) continue;
    if (t.guards <= 0) { if (!free || d < free.d) free = { n, d }; } else if (!guarded || d < guarded.d) guarded = { n, d }; }
  if (free) return collectTreasure(free.n);
  if (guarded) { log(globalThis.SpaceHuntI18n.t("m0040",{p0:(nm(guarded.n)),p1:(guarded.n.treasure.guards)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m1388",{p0:(guarded.n.treasure.guards)})); return; }
  if (ud) { log(globalThis.SpaceHuntI18n.t("m0042"), 'dim'); showFlash(globalThis.SpaceHuntI18n.t("m0043")); return; }
  log(globalThis.SpaceHuntI18n.t("m0044",{p0:(R_SHOP)}), 'dim'); showFlash(globalThis.SpaceHuntI18n.t("m0045"));
}
function collectTreasure(n, granted) {
  // онлайн: клад делит сектор — сначала сервер решает, кто успел первым
  if (!granted && net.ok) {
    if (net.lootWait && net.lootWait.address === n.address) return;
    net.lootWait = { address: n.address, at: performance.now() }; netSend({ t: 'loot', address: n.address, coins: n.treasure.coins });
    showFlash(globalThis.SpaceHuntI18n.t("m0046")); return;
  }
  const loot = C.lootFree(n.treasure); if (!loot) return;
  sfx('loot');
  S.cargo += loot; S.looted++; S.wins++; S.lootCoins += loot; lifeAdd('looted', loot);   // «я собрал» за сессию
  log(globalThis.SpaceHuntI18n.t("m0047",{p0:(nm(n)),p1:(loot),p2:(S.cargo)}), 'gold');
  showFlash(globalThis.SpaceHuntI18n.t("m0048",{p0:(loot),p1:(S.cargo)})); refreshTreasure(n); dockKey = '';
  if (!net.ok) localCheckCleared();
}
// t829u соло: весь клад собран → охота окончена досрочно: экстракт 60 с (выгрузка), затем тот же расчёт, что по времени
function localCheckCleared() {
  if (isPsMode() || net.ok || !S.started || S.ended || S.phase !== 'hunt' || !S.clock) return;
  if (world.treasures.some(n => n.treasure && n.treasure.coins > 0)) return;
  S.cleared = true; S.phase = 'extract'; S.clock.left = C.EXTRACT_MS; S.clock.at = performance.now(); sfx('warn1');
  showFlash("<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0049"))+"</span>"); flashT = 5;
  log(globalThis.SpaceHuntI18n.t("m0050"), 'gold');
  if (!(S.cargo > 0)) localTimeoutEnd();
}
// выгрузка трюма в банк корабля (S.balance) — только у родного ворона или Eye
const unloadAck = createUnloadAck({ send: m => netSend(m), onLost: () => { const t = unloadDenyText(null); log(t, 'red'); showFlash(t); } });   // t2803
function unloadCargo(ud) {
  const c = S.cargo; if (!c) return 0;
  if (net.ok) { unloadAck.start(c); showFlash(globalThis.SpaceHuntI18n.t("m0051")); return 0; }   // t2803: acknowledged (unload-ack.mjs), never fire-and-forget
  S.balance += c; S.earned += c; S.unloaded += c; S.cargo = 0; dockKey = ''; lifeAdd('unloaded', c); sfx('unload');
  const where = ud && ud.isEye ? 'Eye' : globalThis.SpaceHuntI18n.t("m1389",{p0:(nm(HOME))});
  log(globalThis.SpaceHuntI18n.t("m0053",{p0:(c),p1:(where),p2:(S.balance)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m0054",{p0:(c),p1:(S.balance)}));
  if (S.cleared && S.phase === 'extract' && !S.ended) setTimeout(() => { if (!S.ended && S.phase === 'extract') localTimeoutEnd(); }, 1200);   // t829u: всё собрано и выгружено — расчёт сразу
  return c;
}
// ---------- корпус игрока ----------
function damagePlayer(dmg, n) {
  if(net.ok && net.rules?.authority>=2)return; // visual collision cannot double-apply server PvE damage
  if (!S.started || S.ended || S.dead || dmg <= 0) return;
  const h = hull(); S.hp = Math.max(0, S.hp - dmg); S.hits++; S.taken += dmg; dockKey = ''; sfx('hit', 1, 0.85);
  flashHull(localHullRoot(), 0xff5533, 0.18);
  if (TRAILER) S.hp = Math.max(S.hp, Math.ceil(h.hp * 0.4));   // t864u трейлер: корабль не гибнет на съёмке
  if (S.hp <= 0) { die(n); return; }
  logMerge('inHit', c => globalThis.SpaceHuntI18n.t("m0055",{p0:(c),p1:(DMG_IN),p2:(S.hp),p3:(h.hp)}), 'red');
  if (C.isLowHp(h, S.hp) && !S.lowWarned) {
    sfx('lowHp');
    S.lowWarned = true; S.lowWarns++;
    log(globalThis.SpaceHuntI18n.t("m0056",{p0:(S.hp),p1:(h.hp)}), 'red');
  }
}
function die(n, killer) {
  if (net.ok) return dieOnline(n, killer);   // онлайн: выбыл до следующей сессии (правило капитана)
  S.dead = true; const deaths = S.deaths + 1; sfx('death');
  log(globalThis.SpaceHuntI18n.t("m0057",{p0:(killer ? " "+globalThis.SpaceHuntI18n.t("m1390",{p0:(killer)}) : n ? " "+globalThis.SpaceHuntI18n.t("m1391",{p0:(nm(n))}) : '')}), 'red');
  sendState(true);
  if (S.cargo > 0) log(globalThis.SpaceHuntI18n.t("m0058",{p0:(S.cargo)}), 'red');
  showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0059"))+"</span>"); flashT = 3;
  restartSession(deaths, !!killer, deathWho(n, killer));
}

// t917u: дуги A+C — лента в экранных px (ядро ~1.5px + ореол ~9px, гаснет у концов);
// t964u: B (бегущие штрихи) снято — мелькало. C: толщина/яркость от weight/count + фокус (пульс 1/с, прочие ×0.2).
// D (голо-лента) — только тонкий акцент на рёбрах к Eye. ?arcs=0 — старые 1px-линии (откат).
const EDGE_LIFT = 0.15;          // было 0.18
const EDGE_SEG = 24;             // точек на дугу
const ARC_CORE_PX = 1.5, ARC_HALO_PX = 9;
const ARC_LEGACY = qs.get('arcs') === '0';
const EDGE_KIND_COL = { fund: 0x3a7bd5, active: 0x3bf0ae, other: 0x9a6fff };
const edgeMats = {
  fund: new THREE.LineBasicMaterial({ color: 0x3a7bd5, transparent: true, opacity: 0.532, blending: THREE.AdditiveBlending, depthWrite: false }),   // +90% затем ×2
  active: new THREE.LineBasicMaterial({ color: 0x3bf0ae, transparent: true, opacity: 0.608, blending: THREE.AdditiveBlending, depthWrite: false }),
  other: new THREE.LineBasicMaterial({ color: 0x9a6fff, transparent: true, opacity: 0.456, blending: THREE.AdditiveBlending, depthWrite: false })
};
const arcMat = new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uRes: { value: new THREE.Vector2(1280, 720) }, uPx: { value: 1 }, uTime: { value: 0 },
    uCore: { value: ARC_CORE_PX }, uHalo: { value: ARC_HALO_PX }, uFocusOn: { value: 0 }, uFocusCol: { value: new THREE.Color(0x8fe4ff) }
  }]),
  vertexShader: `
    uniform vec2 uRes; uniform float uPx, uCore, uHalo, uFocusOn;
    attribute vec3 aPrev, aNext, aColor; attribute float aSide, aU, aFocus; attribute vec4 aEdge;
    varying float vSide, vU, vCoreFrac, vFocus; varying vec3 vColor; varying vec4 vEdge;
    #include <fog_pars_vertex>
    vec2 scr(vec4 c) { return c.xy / max(abs(c.w), 1e-4) * uRes; }
    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vec4 c = projectionMatrix * mvPosition;
      vec4 cp = projectionMatrix * modelViewMatrix * vec4(aPrev, 1.0);
      vec4 cn = projectionMatrix * modelViewMatrix * vec4(aNext, 1.0);
      vec2 d = scr(cn) - scr(cp);
      if (dot(d, d) < 1e-8) d = vec2(1.0, 0.0);
      vec2 dir = normalize(d), nrm = vec2(-dir.y, dir.x);
      float foc = aFocus * uFocusOn;
      float far = mix(1.0, 0.6, smoothstep(2500.0, 14000.0, -mvPosition.z));   // вдали — тоньше
      float hw = 0.5 * uHalo * mix(0.8, 1.35, aEdge.x) * (1.0 + 0.45 * foc) * far * uPx;   // полуширина ореола, px буфера
      float cw = 0.5 * uCore * mix(0.85, 1.5, aEdge.x) * (1.0 + 0.6 * foc) * uPx;
      hw = max(hw, cw * 2.5);
      c.xy += nrm * aSide * hw * 2.0 / uRes * c.w;
      gl_Position = c;
      vSide = aSide; vU = aU; vCoreFrac = cw / hw; vFocus = foc; vColor = aColor; vEdge = aEdge;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    uniform float uTime, uFocusOn; uniform vec3 uFocusCol;
    varying float vSide, vU, vCoreFrac, vFocus; varying vec3 vColor; varying vec4 vEdge;
    #include <fog_pars_fragment>
    void main() {
      float d = abs(vSide);
      float aa = fwidth(vSide) * 1.2 + 1e-3;
      float core = 1.0 - smoothstep(vCoreFrac - aa, vCoreFrac + aa, d);
      float halo = pow(max(0.0, 1.0 - d), 2.4);
      float ends = smoothstep(0.0, 0.1, vU) * smoothstep(1.0, 0.9, vU);
      float str = mix(0.7, 1.2, vEdge.x);
      vec3 tint = vColor, coreCol = mix(vColor, vec3(1.0), 0.65);
      float coreA = 0.85, haloA = 0.15;
      // t964u: B снято (бегущие штрихи на active)
      // D: тонкий голо-акцент только на рёбрах к Eye — teal→фиолет вдоль дуги + лёгкие сканлайны
      if (vEdge.w > 0.5) {
        tint = mix(vec3(0.23, 0.94, 0.68), vec3(0.62, 0.44, 1.0), vU);
        haloA *= 1.0 + 0.35 * (0.5 + 0.5 * sin(vU * 140.0 - uTime * 4.0));
      }
      // C: фокус — ярко-голубой, пульс ~1/с; остальные ×0.2
      float dim = 1.0;
      if (uFocusOn > 0.5) {
        if (vFocus > 0.5) {
          float pulse = 0.75 + 0.25 * sin(uTime * 6.2832);
          tint = mix(tint, uFocusCol, 0.8); coreCol = mix(uFocusCol, vec3(1.0), 0.55);
          coreA = max(coreA, 0.75) * (0.8 + 0.4 * pulse); haloA = 0.24 * (0.7 + 0.6 * pulse); str = 1.25;
        } else dim = 0.2;
      }
      vec3 col = (coreCol * core * coreA + tint * halo * haloA) * str * ends * dim;
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogF = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        col *= 1.0 - fogF;
      #endif
      gl_FragColor = vec4(col, 1.0);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, side: THREE.DoubleSide
});
const _arcRes = new THREE.Vector2();
let arcGeo = null, arcFocusKey = '', arcEdgeCount = 0;
let curves = [];
const curveByKey = new Map();   // "from>to" → { cv, e }
const COMET_SPLATS = 18;        // fluid-шлейф; меньше спрайтов — не вешаем загрузку
const comets = [];
function edgeKey(e) { return e.a.address + '>' + e.b.address; }
function edgeColor(kind) { return kind === 'active' ? 0x7dffc8 : kind === 'fund' ? 0x7ec8ff : 0xd4b3ff; }
function hexRgb(c) { return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]; }
/** Яркий HSV как generateColor() у Win_Fluid (xahauwin), потом ×10 к яркости. */
function fluidColor(seed) {
  const h = (Math.sin(seed * 12.9898) * 43758.5453) % 1;
  const hh = h < 0 ? h + 1 : h;
  const i = (hh * 6) | 0, f = hh * 6 - i;
  const q = 1 - f, t = f;
  let r, g, b;
  switch (i % 6) {
    case 0: r = 1; g = t; b = 0; break;
    case 1: r = q; g = 1; b = 0; break;
    case 2: r = 0; g = 1; b = t; break;
    case 3: r = 0; g = q; b = 1; break;
    case 4: r = t; g = 0; b = 1; break;
    default: r = 1; g = 0; b = q; break;
  }
  // как на сайте: насыщенный неон
  return new THREE.Color(r, g, b);
}
function clearComets() {
  for (const c of comets) {
    for (const h of c.heads) { if (h.parent) h.parent.remove(h); h.material.dispose?.(); }
    for (const core of (c.cores || [])) { if (core.parent) core.parent.remove(core); core.material.dispose?.(); }
    for (const row of (c.splats || [])) for (const s of row) { if (s.parent) s.parent.remove(s); s.material.dispose?.(); }
  }
  comets.length = 0;
}
/** Комета в стиле шапки xahauwin.com: яркий splat + сплошной цветной fluid-хвост. */
function centerCopy() {
  for (const cp of copies) if (cp.position.x === 0 && cp.position.z === 0) return cp;
  return copies[0];
}
function fireComet(ent, boost = 1) {
  if (S.started && !S.ended && !document.hidden) sfx('comet', (boost >= 1.35 ? 0.35 : 0.18) + Math.random() * 0.1, 0.92 + Math.random() * 0.2);
  if (!ent || !copies.length) return;
  const b = Math.min(2.4, 1.0 + boost * 0.55);
  const seed = (ent.e.a?.address || '').length * 17 + (ent.e.b?.address || '').length * 31 + Math.random();
  const col = fluidColor(seed + Math.random());
  const heads = [], cores = [], splats = [];
  // только центральная копия тора — иначе 9× спрайтов и зависание при старте
  const only = [centerCopy()];
  for (const cp of only) {
    const g = cp.userData.edges; if (!g) continue;
    // белое ядро-точка
    const cm = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const core = new THREE.Sprite(cm); core.scale.setScalar(90 * b); g.add(core); cores.push(core);
    // цветной bloom вокруг головы
    const hm = new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const head = new THREE.Sprite(hm); head.scale.setScalar(220 * b); g.add(head); heads.push(head);
    // плотная цепочка overlapping splat'ов = сплошные «чернила»
    const row = [];
    for (let i = 0; i < COMET_SPLATS; i++) {
      const sm = new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const sp = new THREE.Sprite(sm);
      sp.scale.setScalar(1);
      g.add(sp); row.push(sp);
    }
    splats.push(row);
  }
  const len = ent.cv.getLength();
  const v = (0.5 + 0.22 * Math.min(3, ent.e.weight || 1)) * (750 / Math.max(200, len));
  comets.push({
    cv: ent.cv, e: ent.e, t: 0,
    v: Math.min(1.6, Math.max(0.32, v)) * boost,
    heads, cores, splats, flash: 0, boost: b, col, hueSeed: seed
  });
}
function updateComets(dt) {
  const _p = new THREE.Vector3(), _t = new THREE.Vector3();
  for (let i = comets.length - 1; i >= 0; i--) {
    const c = comets[i];
    c.t += c.v * dt;
    c.flash = Math.min(1, c.flash + dt * 5);
    const u = Math.min(1, c.t);
    const fade = u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2;
    const pt = c.cv.getPoint(u);
    // хвост длиннее — как шлейф fluid
    const tailSpan = 0.22 + 0.06 * c.boost;
    for (let ci = 0; ci < c.heads.length; ci++) {
      const h = c.heads[ci], core = c.cores[ci], row = c.splats[ci];
      h.position.copy(pt); core.position.copy(pt);
      const pulse = 0.9 + 0.1 * Math.sin(tt * 18 + c.hueSeed);
      core.material.opacity = fade;
      h.material.opacity = fade * 0.95;
      core.scale.setScalar(70 * c.boost * pulse);
      h.scale.setScalar(200 * c.boost * pulse);
      for (let k = 0; k < COMET_SPLATS; k++) {
        const f = k / (COMET_SPLATS - 1);          // 0 у головы
        const tu = Math.max(0, u - f * tailSpan);
        c.cv.getPoint(tu, _p);
        // лёгкий «curl» вбок — дух fluid
        c.cv.getPoint(Math.min(1, tu + 0.01), _t);
        const tx = _t.x - _p.x, ty = _t.y - _p.y, tz = _t.z - _p.z;
        const side = Math.sin(f * 9 + tt * 3 + c.hueSeed) * (18 + 40 * f);
        const inv = 1 / (Math.hypot(tx, tz) + 1e-6);
        _p.x += -tz * inv * side * 0.15;
        _p.z += tx * inv * side * 0.15;
        const sp = row[k];
        sp.position.copy(_p);
        // denser near head, soft fade like dye dissipation
        const dens = Math.pow(1 - f, 1.35);
        sp.material.opacity = Math.min(1, fade * dens * 0.9);
        const rad = (55 + 160 * dens) * c.boost * (1.05 - 0.35 * f);
        sp.scale.setScalar(rad);
      }
    }
    if (c.t >= 1.08) {
      for (const h of c.heads) { if (h.parent) h.parent.remove(h); h.material.dispose?.(); }
      for (const core of c.cores) { if (core.parent) core.parent.remove(core); core.material.dispose?.(); }
      for (const row of c.splats) for (const sp of row) { if (sp.parent) sp.parent.remove(sp); sp.material.dispose?.(); }
      comets.splice(i, 1);
    }
  }
}

function edgeGeometry(edges) {
  curves = [];
  curveByKey.clear();
  const byKind = {};
  for (const e of edges) {
    const a = new THREE.Vector3(e.a.x, e.a.z, e.a.y);
    const b = new THREE.Vector3(e.a.x + C.wdelta(e.a.x, e.b.x), e.b.z, e.a.y + C.wdelta(e.a.y, e.b.y));
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.y += a.distanceTo(b) * EDGE_LIFT;
    const cv = new THREE.QuadraticBezierCurve3(a, mid, b);
    const ent = { cv, e };
    curves.push(ent);
    curveByKey.set(edgeKey(e), ent);
    const rev = e.b.address + '>' + e.a.address;
    if (!curveByKey.has(rev)) curveByKey.set(rev, ent);
    const k = edgeMats[e.kind] ? e.kind : 'other'; (byKind[k] ||= []);
    const pts = cv.getPoints(20);
    for (let i = 0; i < pts.length - 1; i++) byKind[k].push(pts[i], pts[i + 1]);
  }
  return Object.entries(byKind).map(([k, pts]) => [k, new THREE.BufferGeometry().setFromPoints(pts)]);
}
/** t917u: одна общая геометрия-лента на все рёбра (шарится 9 копиями тора). */
function arcGeometry(ents) {
  const n = ents.length, P = EDGE_SEG + 1, V = n * P * 2;
  const pos = new Float32Array(V * 3), prv = new Float32Array(V * 3), nxt = new Float32Array(V * 3), col = new Float32Array(V * 3);
  const side = new Float32Array(V), uu = new Float32Array(V), foc = new Float32Array(V), ed = new Float32Array(V * 4);
  const idx = []; const lw = x => Math.log1p(Math.max(0, +x || 0));
  let mw = 0, mc = 0; for (const { e } of ents) { mw = Math.max(mw, lw(e.weight)); mc = Math.max(mc, lw(e.count)); }
  const eyeA = world.eye && world.eye.address;
  let v = 0;
  ents.forEach(({ cv, e }) => {
    const pts = cv.getPoints(EDGE_SEG);
    const sw = mw > 0 ? lw(e.weight) / mw : 0, sc = mc > 0 ? lw(e.count) / mc : 0;
    const strength = Math.min(1, Math.max(sw, sc));
    const kind = EDGE_KIND_COL[e.kind] ? e.kind : 'other';
    const eye = eyeA && (e.a.address === eyeA || e.b.address === eyeA) ? 1 : 0;
    const [r, g, b] = hexRgb(EDGE_KIND_COL[kind]);
    const base = v;
    for (let i = 0; i < P; i++) {
      const p = pts[i], pp = pts[Math.max(0, i - 1)], pn = pts[Math.min(P - 1, i + 1)];
      for (const sd of [-1, 1]) {
        pos.set([p.x, p.y, p.z], v * 3); prv.set([pp.x, pp.y, pp.z], v * 3); nxt.set([pn.x, pn.y, pn.z], v * 3);
        col.set([r, g, b], v * 3); side[v] = sd; uu[v] = i / (P - 1); ed.set([strength, 0, 0, eye], v * 4); v++;   // t964u: y/z были B (act/speed)
      }
      if (i < P - 1) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aPrev', new THREE.BufferAttribute(prv, 3));
  geo.setAttribute('aNext', new THREE.BufferAttribute(nxt, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setAttribute('aU', new THREE.BufferAttribute(uu, 1));
  geo.setAttribute('aFocus', new THREE.BufferAttribute(foc, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(ed, 4));
  geo.setIndex(V > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  geo.userData.ents = ents;
  return geo;
}
/** C: какие рёбра в фокусе. Хук: S.edgeFocus = [адреса] (внешний выбор маршрута) — иначе цель автопилота или ручная цель. */
function arcFocusNodes() {
  if (Array.isArray(S.edgeFocus) && S.edgeFocus.length) return S.edgeFocus;
  const n = S.auto || (S.tgtManual && S.target) || null;
  return n && n.address ? [n.address] : [];
}
function updateEdgeFx() {
  pulseEyeArcBlooms();
  if (!arcGeo) return;
  const u = arcMat.uniforms;
  u.uTime.value = tt;
  renderer.getDrawingBufferSize(_arcRes); u.uRes.value.copy(_arcRes); u.uPx.value = renderer.getPixelRatio();
  const nodes = arcFocusNodes(), key = nodes.join(',');
  if (key === arcFocusKey) return;
  arcFocusKey = key;
  const set = new Set(nodes), a = arcGeo.getAttribute('aFocus'), P2 = (EDGE_SEG + 1) * 2;
  let any = 0;
  arcGeo.userData.ents.forEach(({ e }, i) => {
    const f = set.has(e.a.address) || set.has(e.b.address) ? 1 : 0; any |= f;
    a.array.fill(f, i * P2, (i + 1) * P2);
  });
  a.needsUpdate = true;
  u.uFocusOn.value = any ? 1 : 0;   // нет рёбер у цели — ничего не приглушаем
}
// t984u / t983u: мягкий bloom в точке входа дуги на поверхность Eye (эскиз B, цвет дуги)
const ARC_EYE_BLOOM = qs.get('arcEyeBloom') !== '0';
// t991u: точка входа = пересечение САМОЙ дуги (Безье с подъёмом EDGE_LIFT) со сферой Eye,
// в координатах кривой (тот же wrap-кадр, что у меша дуг) — а не прямой луч центр→сосед.
function eyeSurfacePoint(cv, eyeIsA) {
  const eye = world.eye; if (!eye || !cv) return null;
  const R = planetR(eye) * 1.0;
  const C0 = eyeIsA ? cv.v0 : cv.v2;
  const tmp = new THREE.Vector3();
  const d = t => cv.getPoint(eyeIsA ? t : 1 - t, tmp).distanceTo(C0);
  let lo = 0, hi = 1;
  if (d(1) < R) return cv.getPoint(eyeIsA ? 1 : 0, new THREE.Vector3());
  // первый выход из сферы: грубый шаг, затем бисекция
  for (let i = 1; i <= 64; i++) { const t = i / 64; if (d(t) >= R) { hi = t; lo = (i - 1) / 64; break; } }
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (d(m) < R) lo = m; else hi = m; }
  return cv.getPoint(eyeIsA ? hi : 1 - hi, new THREE.Vector3());
}
function clearEyeArcBlooms(g) {
  const old = g && g.userData && g.userData.eyeBlooms; if (!old) return;
  for (const s of old) { if (s.parent) s.parent.remove(s); s.material && s.material.dispose && s.material.dispose(); }
  g.userData.eyeBlooms = null;
}
function buildEyeArcBlooms(g, ents) {
  clearEyeArcBlooms(g);
  if (!ARC_EYE_BLOOM || ARC_LEGACY || !world.eye || !ents || !ents.length) return;
  const eyeA = world.eye.address, seen = new Set(), blooms = [];
  const R = planetR(world.eye);
  for (const { e, cv } of ents) {
    if (!e || !eyeA) continue;
    const other = e.a.address === eyeA ? e.b : e.b.address === eyeA ? e.a : null;
    if (!other) continue;
    const kind = EDGE_KIND_COL[e.kind] ? e.kind : 'other';
    const key = other.address + '|' + kind;
    if (seen.has(key)) continue; seen.add(key);
    const pt = eyeSurfacePoint(cv, e.a.address === eyeA); if (!pt) continue;
    const ctr = (e.a.address === eyeA ? cv.v0 : cv.v2).clone();
    pt.sub(ctr).multiplyScalar(1.01).add(ctr);   // t993u: чуть над поверхностью
    const col = EDGE_KIND_COL[kind];
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: col, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: true
    }));
    halo.renderOrder = 20; halo.userData.eyeCtr = ctr;
    halo.position.copy(pt);
    halo.scale.setScalar(Math.max(140, R * 0.22));   // мягкий bloom B
    g.add(halo); blooms.push(halo);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffffff, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: true
    }));
    core.renderOrder = 21; core.userData.eyeCtr = ctr;
    core.position.copy(pt);
    core.scale.setScalar(Math.max(48, R * 0.07));
    core.material.color.set(col).lerp(new THREE.Color(0xffffff), 0.55);
    g.add(core); blooms.push(core);
  }
  g.userData.eyeBlooms = blooms;
}
const _ebP = new THREE.Vector3(), _ebC = new THREE.Vector3(), _ebN = new THREE.Vector3(), _ebV = new THREE.Vector3();
function pulseEyeArcBlooms() {
  if (!ARC_EYE_BLOOM) return;
  const pulse = 0.88 + 0.12 * Math.sin(tt * 3.1);
  for (const cp of copies) {
    const blooms = cp.userData.edges && cp.userData.edges.userData.eyeBlooms;
    if (!blooms) continue;
    for (let i = 0; i < blooms.length; i++) {
      const s = blooms[i], soft = (i % 2 === 0);
      // t993u: depthTest off (спрайт больше не режется сферой) → гасим, если точка на обратной стороне Eye
      let vis = 1;
      if (s.userData.eyeCtr) {
        s.getWorldPosition(_ebP); _ebC.copy(s.userData.eyeCtr); s.parent.localToWorld(_ebC);
        _ebN.subVectors(_ebP, _ebC).normalize(); _ebV.subVectors(camera.position, _ebP).normalize();
        vis = THREE.MathUtils.clamp((_ebN.dot(_ebV) + 0.05) / 0.25, 0, 1);
      }
      s.visible = vis > 0.001;
      s.material.opacity = (soft ? 0.45 : 0.75) * pulse * vis;
    }
  }
}
function buildEdges(copy, geoms) {
  if (copy.userData.edges) { clearEyeArcBlooms(copy.userData.edges); copy.remove(copy.userData.edges); }
  const g = new THREE.Group();
  if (ARC_LEGACY || !arcGeo) for (const [k, geo] of geoms) g.add(new THREE.LineSegments(geo, edgeMats[k]));
  else { const m = new THREE.Mesh(arcGeo, arcMat); m.name = 'arcs'; g.add(m); }
  buildEyeArcBlooms(g, curves);
  copy.add(g); copy.userData.edges = g;
}
function rebuildAllEdges() {
  clearComets();
  const geoms = edgeGeometry(world.edges);
  if (arcGeo) arcGeo.dispose();
  arcGeo = ARC_LEGACY ? null : arcGeometry(curves); arcEdgeCount = curves.length; arcFocusKey = '\u0000';
  for (const cp of copies) buildEdges(cp, geoms);
  // кометы только из живых TX (/api/tx-feed) — без фонового залпа
}

// живой поток Xahau: /api/tx-feed → кометы по платежам между узлами карты
let txSince = 0, txPollT = 0, txFeedOk = false, txCometCount = 0;
const txSeen = new Set();
function ephemeralCurve(a, b) {
  const A = new THREE.Vector3(a.x, a.z, a.y);
  const B = new THREE.Vector3(a.x + C.wdelta(a.x, b.x), b.z, a.y + C.wdelta(a.y, b.y));
  const mid = A.clone().add(B).multiplyScalar(0.5); mid.y += A.distanceTo(B) * EDGE_LIFT;
  return new THREE.QuadraticBezierCurve3(A, mid, B);
}
function fireTxComet(tx) {
  if (!tx || !tx.hash || txSeen.has(tx.hash)) return;
  txSeen.add(tx.hash);
  if (txSeen.size > 200) txSeen.delete(txSeen.values().next().value);
  const a = world.byAddr[tx.from], b = world.byAddr[tx.to];
  if (!a || !b) return;
  let ent = curveByKey.get(tx.from + '>' + tx.to) || curveByKey.get(tx.to + '>' + tx.from);
  if (!ent) ent = { cv: ephemeralCurve(a, b), e: { a, b, kind: 'active', weight: 2, live: 1 } };
  fireComet(ent, tx.both ? 1.45 : 1.1);
  txCometCount++;
  const amt = tx.amount ? ' · ' + tx.amount : '';
  if (DEBUG) logMerge('txComet', c => globalThis.SpaceHuntI18n.t("m0062",{p0:(tx.ledger),p1:(amt),p2:(c)}), 'grn');
}
async function pollTxFeed() {
  try {
    const r = await fetch('/api/tx-feed?since=' + txSince);
    if (!r.ok) throw 0;
    const j = await r.json();
    txFeedOk = !!(j && j.ok);
    if (j.status && j.status.validated) localBankLedger(j.status.validated);
    if (j.status && j.status.lastIndex) txSince = Math.max(txSince, j.status.lastIndex - 1);
    for (const tx of (j.txs || [])) {
      if (tx.ledger) txSince = Math.max(txSince, tx.ledger);
      fireTxComet(tx);
    }
  } catch (_) { txFeedOk = false; }
}

function fillCopy(i, j, solidSolids) {
  const cp = new THREE.Group(); cp.position.set(i * L, 0, j * L);
  const solidsBefore = solids.length;
  for (const n of world.nodes) {
    const g = starSprites(n); cp.add(g); g.userData.psAddr = n.address;   // persistent sector: appearance lookup
    const h = new THREE.Group(); g.add(h);
    if (!treasureGroups.has(n.address)) treasureGroups.set(n.address, []);
    treasureGroups.get(n.address).push(h);
  }
  if (!solidSolids) solids.length = solidsBefore; // коллизии только у центральной копии
  scene.add(cp); copies.push(cp);
  return cp;
}
// сначала только центр — иначе 9×400 планет вешают вкладку до bootReady
if ($('hudtxt')) $('hudtxt').textContent = globalThis.SpaceHuntI18n.t("m0063");
fillCopy(0, 0, true);
await drainRavenPaints();   // t1515u: дорисовать карты воронов порциями, до показа сектора
for (const n of world.treasures) refreshTreasure(n);
if ($('hudtxt')) $('hudtxt').textContent = globalThis.SpaceHuntI18n.t("m0064");
try { rebuildAllEdges(); }
catch (err) {
  console.error('rebuildAllEdges', err);
  if ($('hudtxt')) $('hudtxt').textContent = globalThis.SpaceHuntI18n.t("m1392",{p0:(err && err.message || err)});
}
if ($('hudtxt')) $('hudtxt').textContent = globalThis.SpaceHuntI18n.t("m0066");
// остальные 8 копий тора — после первого кадра
setTimeout(() => {
  try {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      if (i === 0 && j === 0) continue;
      fillCopy(i, j, false);
    }
    rebuildAllEdges();
  } catch (err) { console.error('torus copies', err); }
}, 0);

// ---------- корабль: Lexx (как аватар) — костяной биомеханоид с синими мембранами ----------
const ship = new THREE.Group();
const shipDefault = new THREE.Group(); ship.add(shipDefault);   // обычный корабль всех воронов (личный био-корабль капитана — ниже)
{
  const bone = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, emissive: 0x2a2830, emissiveIntensity: 0.15, metalness: 0.35, roughness: 0.55 });
  const boneDark = new THREE.MeshStandardMaterial({ color: 0xb8b0a4, emissive: 0x1a1820, emissiveIntensity: 0.1, metalness: 0.45, roughness: 0.65 });
  const membrane = new THREE.MeshStandardMaterial({
    color: 0x4a7dff, emissive: 0x1a3cff, emissiveIntensity: 0.55,
    metalness: 0.1, roughness: 0.35, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
  });
  const vein = new THREE.MeshStandardMaterial({ color: 0x9eb6ff, emissive: 0x4466ff, emissiveIntensity: 0.4, metalness: 0.2, roughness: 0.4 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xffb84a, emissive: 0xff8800, emissiveIntensity: 1.1, metalness: 0.2, roughness: 0.4 });

  // длинное тело (нос → −Z, корма → +Z), как у Lexx
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.35, 7.2, 6, 12), bone);
  body.rotation.x = Math.PI / 2; shipDefault.add(body);
  // клюв / голова
  const beak = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3.6, 8), boneDark);
  beak.rotation.x = -Math.PI / 2; beak.position.z = -5.6; shipDefault.add(beak);
  // «челюсть» снизу
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.2, 6), boneDark);
  jaw.rotation.x = -Math.PI / 2; jaw.position.set(0, -0.55, -4.6); shipDefault.add(jaw);
  // спинной гребень / пластины
  for (let i = 0; i < 5; i++) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.8 - i * 0.15, 0.35, 1.1), bone);
    plate.position.set(0, 1.15, -2.5 + i * 1.55); shipDefault.add(plate);
  }
  // рёбра корпуса
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.12, 6, 16), boneDark);
    rib.rotation.y = Math.PI / 2; rib.position.z = -1.2 + i * 1.7; shipDefault.add(rib);
  }
  // внутреннее янтарное свечение (просветы)
  for (const [x, y, z] of [[0, 0.2, -1], [0, -0.15, 1.2], [0, 0.1, 3]]) {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), amber);
    core.position.set(x, y, z); shipDefault.add(core);
    const glow = new THREE.Sprite(glowMat(0xffaa44, 0.85)); glow.position.set(x, y, z); glow.scale.setScalar(3.2); shipDefault.add(glow);
  }
  // четыре мембраны-крыла (стрекоза Lexx)
  function addWing(sx, sy, z, rotZ, span = 5.5) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(span, 2.2, 1, 1), membrane);
    w.position.set(sx * 1.1, sy, z); w.rotation.z = rotZ; w.rotation.y = sx > 0 ? -0.25 : 0.25; shipDefault.add(w);
    // жилка
    const v = new THREE.Mesh(new THREE.BoxGeometry(span * 0.92, 0.08, 0.08), vein);
    v.position.copy(w.position); v.rotation.copy(w.rotation); shipDefault.add(v);
  }
  addWing(1, 0.35, -0.5, -0.35, 6.2);
  addWing(-1, 0.35, -0.5, 0.35, 6.2);
  addWing(1, -0.15, 2.2, -0.5, 5.0);
  addWing(-1, -0.15, 2.2, 0.5, 5.0);
  // хвостовые лопасти
  const tailL = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), membrane);
  tailL.position.set(1.2, 0.1, 5.2); tailL.rotation.y = -0.4; shipDefault.add(tailL);
  const tailR = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), membrane);
  tailR.position.set(-1.2, 0.1, 5.2); tailR.rotation.y = 0.4; shipDefault.add(tailR);
  // двигательный огонь на корме
  const fl = new THREE.Sprite(glowMat(0x66ccff, 1)); fl.position.z = 6.4; fl.scale.setScalar(5); ship.add(fl); ship.userData.flame = fl;
  const fl2 = new THREE.Sprite(glowMat(0xffaa55, 0.7)); fl2.position.z = 5.9; fl2.scale.setScalar(3.5); ship.add(fl2); ship.userData.flame2 = fl2;
  const flT = new THREE.Sprite(glowMat(0x66ccff, 0.7)); flT.visible = false; ship.add(flT); ship.userData.flameT = flT;   // t1409u: хвост форсажа (спрайтовые корпуса)
}
scene.add(ship);
// t1409u: спрайтовый факел (Lexx/био/конус/дальний LOD) — круглый, поэтому длину форсажа ×2 даёт хвост того же размера за ним, ширина та же
function boostTail(tail, head, k, eng) {
  if (!tail || !head) return; const b = head.visible ? NFT.boostShare(eng) : 0; tail.visible = b > 0.01; if (!tail.visible) return;
  const s = k * eng * b; tail.scale.setScalar(s); tail.position.set(head.position.x, head.position.y, head.position.z + 0.5 * s);
}

// ---------- личный корабль капитана (приказ MAG, 2026-10-27) ----------
// Ворон MAG летает на своём био-корабле (models/bio-ship.glb); t1361u: ×1.5 снят — прежний размер. Хитбокс — по модели (как у всех).
// t1360u: надбавку корпуса сняли — HP как у остальных на этом корпусе. Скорость/урон — как у всех.
// Остальные вороны — прежний корабль (локально) и конусы (чужие). Чужие видят капитана тоже на био-корабле.
// ?captainShip=<адрес> — переназначить для теста (any = любой ворон).
const CAPTAIN_SHIP_ADDR = qs.get('captainShip') || 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
const isCaptainShip = a => C.isCaptainShip(a, CAPTAIN_SHIP_ADDR);
const BIO_SIZE = C.CAPTAIN_SIZE ?? 1;   // t1361u: CAPTAIN_SIZE = 1 — без надбавки размера (было ×1.5)
const BIO_SCALE = 0.75 * BIO_SIZE, BIO_FLAME_Z = 7.3 * BIO_SIZE;   // GLB: нос +X, ~17.8 ед. → нос −Z; 0.75 (~13.3 ед.); t1361u: ×1.5 (1.125, ~20 ед.) снят
let bioShipP = null;
function loadBioShip() {
  if (!bioShipP) bioShipP = import('./vendor/jsm/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new Promise((ok, no) =>
    new GLTFLoader().load('./models/bio-ship.glb', g => {
      const src = g.scene, box = new THREE.Box3().setFromObject(src), c = box.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group();   // центр по длине, нос +X → −Z, масштаб
      src.position.set(-c.x, 0, -c.z); pivot.add(src); pivot.rotation.y = Math.PI / 2; pivot.scale.setScalar(BIO_SCALE);
      pivot.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
      ok(pivot);
    }, undefined, no))).catch(e => { console.warn('bio-ship.glb', e); return null; });
  return bioShipP;
}
const bioClone = () => loadBioShip().then(m => m && m.clone(true));
let localBio = null;
function applyLocalShipSkin() {
  disposeLocalHitFlashes();
  const want = !!(HOME && isCaptainShip(HOME.address)) && !nftDef && LEGACY_BASE;   // био капитана — только ?baseShip=legacy; без NFT у всех Needlefly
  const on = want && !!localBio;
  if (typeof S !== 'undefined') { if (!S.started) S.hp = hull().hp; else S.hp = Math.min(S.hp, hull().hp); }   // до старта: корпус по выбранному ворону (база/NFT; t1360u: капитан без надбавки HP)
  ship.userData.hb = null;   // хитбокс пересчитать по видимой модели
  if (nftDef && !nftMesh) { nftMesh = NFT.buildNftShip(nftDef.id); shipNft.add(nftMesh); }
  if (baseOn() && !baseMesh) { baseMesh = NFT.buildNftShip(NFT.BASE_ID); shipNft.add(baseMesh); }
  if (baseMesh) baseMesh.visible = baseOn();
  const cur = nftActive() ? nftMesh : baseOn() ? baseMesh : null, nv = !!cur;   // NFT-корпус или база Needlefly вместо Lexx / био
  shipDefault.visible = !on && !nv; shipNft.visible = nv; if (localBio) localBio.visible = on;
  const fz = on ? BIO_FLAME_Z : nv ? cur.userData.flameZ : 6.4;
  const fx = nv && !on ? cur.userData.flameX || 0 : 0, fy = nv && !on ? cur.userData.flameY || 0 : 0;   // t737u: факел соосно соплу (Twinfin — ниже центра bbox)
  ship.userData.flame.position.set(fx, fy, fz); ship.userData.flame2.position.set(fx, fy, fz - 0.5);
  const exhaustColor = NFT.engineColorOf(nv && !cur.userData.base ? cur.userData.nftId : NFT.BASE_ID);
  ship.userData.flame.material = glowMat(exhaustColor, 1); ship.userData.flame2.material = glowMat(exhaustColor, 0.7);
  if (ship.userData.flameT) ship.userData.flameT.material = glowMat(exhaustColor, 0.7);
  if (want && !localBio) bioClone().then(m => { if (!m || localBio) return; localBio = m; m.visible = false; ship.add(m); applyLocalShipSkin(); });
}

// ---------- NFT-корпус (минт): ?nftShip=1…20 | имя-слаг (hook-fang) | 0 = обычный Lexx; запоминается в localStorage ----------
// Статы карточки = статы в игре (NFT.statsOf, капитан 2026-10-30): HP корпуса = броня (118 → 118),
//   урон по стражам round(DMG_OUT × мощь/100) · тяга × скорость/100 · скорость заряда ±10% (не стат карточки).
// PvP-урон не трогаем (сервер режет до C.PVP_DMG). Капитан с выбранным NFT летает на NFT (его статы карточки);
// без NFT (nftShip=0) — база Needlefly (или ?baseShip=legacy: био/Lexx), HP как у всех на этом корпусе (t1360u).
let shipOwner = null;   // t2804: the wallet the equipped NFT hull (nftDef) was chosen for; hunt.nftShip (a global, never read) is gone
// приоритет: ?nftShip= (тест, на эту загрузку) → профиль игрока (ship: 0 = без NFT)
const bootAcct = (() => { try { return localStorage.getItem('hunt.home') || null; } catch (_) { return null; } })();
// t1115u: до SignIn имя пустое (не из кэша прошлого входа / hunt.home); корпус можно взять из кэша адреса, если auth ещё не готов
let profile = Profile.emptyProfile(null);
let profileGen = 0;   // t1115u: поколение — устаревшие fetch/save после смены аккаунта игнорируются
{ const bootProf = bootAcct ? Profile.loadProfile(bootAcct) : null; if (bootProf && bootProf.ship != null) profile = { ...Profile.emptyProfile(bootAcct), ship: bootProf.ship }; }
let nftDef = NFT.getShip(qs.has('nftShip') ? qs.get('nftShip') : null);   // t1889: Starter until owned hulls are known — never a cached unowned hull
let nftMesh = null, nftShot = nftDef && NFT.shotProfile(nftDef.id), nftStats = nftDef && NFT.statsOf(nftDef.id);
const shipNft = new THREE.Group(); shipNft.visible = false; ship.add(shipNft);
const nftActive = () => !!nftDef;
let nftFromSidV = null, hullGrant = null;   // t2801: settings game.nftHullsFromSid (null = unknown / old node -> no note); hullGrant = what the node ran for this hunt {nft,max,hp,sid}
const nftPend = () => nftPending({ nftId: nftActive() ? nftDef.id : 0, sid: Number(FLOW.sid) || 0, from: nftFromSidV });   // threshold N while the selected NFT hull will NOT be applied in this hunt, else null
const nftPendText = () => { const n = nftPend(); return n ? globalThis.SpaceHuntI18n.t('hull.nftFromSid', { p0: n }) : ''; };
const grantName = g => g.nft ? ((NFT.getShip(g.nft) || {}).name || '') : NFT.BASE_SHIP.name;
async function nftFromRefresh() {   // t2801: read-only GET /api/settings (same-origin shim -> a live node); a failure keeps the last value
  try { const r = await fetch('/api/settings', { cache: 'no-store' }); if (!r.ok) return; const n = nftFromSid(await r.json()); if (n != null) nftFromSidV = n; } catch (_) {}
}
nftFromRefresh(); setInterval(nftFromRefresh, 300000);
globalThis.SH_NFT_ID = () => nftDef && (qs.has('nftShip') || (shipOwner && AUTH && AUTH.address === shipOwner)) ? nftDef.id : 0;   // t2800 v3: the cluster socket's signed _join carries the selected NFT ship id (0/absent = base ship)
// Без NFT корабля — базовый Needlefly (эскиз C, капитан 2026-10-31): броня 86 → HP 86 · мощь 88 · скорость 88, двойные бледные струи.
// ?baseShip=legacy (lexx|bio) — прежний вид (Lexx / био капитана) только для теста; статы и HP — всё равно базы (сервер считает nft 0 = база).
const LEGACY_BASE = /^(legacy|lexx|bio)$/i.test(qs.get('baseShip') || '');
const BASE_STATS = NFT.statsOf(NFT.BASE_ID), BASE_SHOT = NFT.shotProfile(NFT.BASE_ID);
let baseMesh = null;
const baseOn = () => !nftDef && !LEGACY_BASE;
const hullStats = () => nftDef ? nftStats : BASE_STATS;
const nftShotNow = () => nftActive() ? nftShot : baseOn() ? BASE_SHOT : null;
const dmgOut = () => Math.max(1, Math.round(DMG_OUT * hullStats().dmgMult));
const nftSpeedMult = () => hullStats().speedMult;
const boltSpeed = () => BOLT_SPEED * hullStats().boltSpeedMult;
const boltSpeedFor = id => BOLT_SPEED * (id ? NFT.statsOf(id) : BASE_STATS).boltSpeedMult;   // t1229u: bolt speed of the server-confirmed hull
function applyNftShipSkin(id) {
  const def = NFT.getShip(id);
  disposeLocalHitFlashes();
  if (nftMesh) { shipNft.remove(nftMesh); NFT.disposeShip(nftMesh); nftMesh = null; }
  nftDef = def; nftShot = def ? NFT.shotProfile(def.id) : null; nftStats = def ? NFT.statsOf(def.id) : null;
  if (def) { nftMesh = NFT.buildNftShip(def.id); shipNft.add(nftMesh); }
  shipOwner = def ? (AUTH && AUTH.address) || null : null;
  applyLocalShipSkin(); dockKey = ''; if ($('mmShipName')) $('mmShipName').textContent = def ? def.name : NFT.BASE_SHIP.name; mmHullCard(); if (net.ok) sendState(true);
  return def ? def.id : 0;
}

// ---------- сессия ----------
const camPos = new THREE.Vector3(); let camInit = false;
const camRel = new THREE.Vector3(), camLag = new THREE.Vector3();   // камера = корабль + сглаженный офсет + управляемое «отставание» по скорости
let camBackSmooth = 20;   // плавная дистанция камеры (на форсаже ближе)
let camUpSmooth = 11;     // высота камеры (в движении выше — прицел не на корпусе)
let rmbLook = false;        // ПКМ зажата — орбита камеры (объявлено до spawnAt)
let orbitYaw = 0, orbitPitch = 0;
// корпус: био-корабль капитана крупнее (×1.5); HP без надбавки (t1360u). Остальные — как в C.HULLS / база
// NFT-корпус: HP = «Броня» карточки NFT (Scarab 118 → 118/118), как на витрине и в кошельке (капитан, 2026-10-30)
const shipHull = h => nftActive() ? Object.assign({}, h, { hp: nftStats.hp, name: nftDef.name })
  : Object.assign({}, h, { hp: BASE_STATS.hp, name: NFT.BASE_SHIP.name });   // база Needlefly: HP = броня 86 (био ×HP капитана больше не действует)
const hpCap = v => Math.min(+v, hull().hp);   // t3052: the ONE cap for every hp the node sends (HUD / dock / results never show hp > max)
const hull = () => { const h = shipHull(C.HULLS[S.hull]); return S.psMax > 0 && typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isActive() ? { ...h, hp: S.psMax } : h; };   // t3051: persistent sector: the node's max hp is the hull (HUD never shows hp > max)
const freshS = () => ({ tgtManual: false, tgtHome: false, cleared: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, wraps: 0, hull: 0, hp: shipHull(C.HULLS[0]).hp, balance: 0, earned: 0, spent: 0, cargo: 0, unloaded: 0, lost: 0, lootCoins: 0,
  wins: 0, losses: 0, looted: 0, aggroCount: 0, hits: 0, kills: 0, dealt: 0, taken: 0, lowWarned: false, lowWarns: 0, dead: false, deaths: 0,
  started: false, ended: false, target: null, auto: null, log: [], startedAt: 0, repairUsed: false, role: 'hunter', phase: null, clock: null });
const S = freshS();
// t1301u H2: hoisted text→HTML escape (usable before the later const escH initialises)
function escT(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function drawLog() { $('log').innerHTML = S.log.map(l => `<div class="${l.cls}">${icons(escT(l.m))}</div>`).join(''); }   // t1301u H2: log lines are text (names from the network), never markup
function log(m, cls = '') { m=globalThis.SpaceHuntI18n.localizeText(m); S.log.unshift({ m, cls }); S.log.length = Math.min(S.log.length, 6); drawLog(); }
// частые события (попадания) сливаются в одну строку «×N», пока идут подряд (окно 1.5 с)
function logMerge(tag, fmt, cls = '') {
  const t0 = performance.now(), top = S.log[0];
  if (top && top.tag === tag && t0 - top.at < 1500) { top.c++; top.at = t0; top.m = fmt(top.c); drawLog(); return; }
  log(fmt(1), cls); Object.assign(S.log[0], { tag, at: t0, c: 1 });
}
const flash = $('flash'); let flashT = 0;
function showFlash(t) { flash.classList.remove('flashChip'); flash.innerHTML = icons(t); flash.style.opacity = 1; flashT = 2; }
// t1367u: welcome / spectator / sync chip in #flash (variant A). Fade timing unchanged. Other toasts keep showFlash().
const FLASH_ONLINE_SVG = '<svg class="ico" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><g fill="none" stroke="#00c4e8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.6 16 12l-4 5.4L8 12Z" fill="#00c4e8" fill-opacity=".22"></path><path d="M6.3 8.3a5.6 5.6 0 0 0 0 7.4M17.7 8.3a5.6 5.6 0 0 1 0 7.4"></path><path d="M3.7 5.7a9.3 9.3 0 0 0 0 12.6M20.3 5.7a9.3 9.3 0 0 1 0 12.6" stroke-opacity=".6"></path></g><path class="core" d="M12 9.4 13.95 12 12 14.6 10.05 12Z" fill="currentColor"></path></svg>';
function flashChipState(kind, phase) {
  if (kind === 'spec' || kind === 'sync') return kind;
  const p = String(phase || '');
  if (p === 'hunt') return 'hunt';
  if (p === 'lobby' || p === 'verify' || p === 'extract') return p;
  if (p === 'idle' || p === 'end') return p;
  return 'hunt';
}
function showFlashChip(kind, phase) {
  const st = flashChipState(kind, phase);
  let body;
  if (kind === 'spec') {
    body = FLASH_ONLINE_SVG + '<span class="t1">' + escT(globalThis.SpaceHuntI18n.t("m0378")) + '</span>';
  } else if (kind === 'sync') {
    body = FLASH_ONLINE_SVG + '<span class="t1">' + escT(globalThis.SpaceHuntI18n.t("m0371")) + '</span>';
  } else {
    const ph = phase || globalThis.SpaceHuntI18n.t("m0941");
    const raw = globalThis.SpaceHuntI18n.t("m0379", { p0: ph });
    const parts = String(raw).split(/\s·\s/);
    const label = parts[0] || raw;
    const phaseText = parts.length > 1 ? parts.slice(1).join(' · ') : String(ph);
    body = FLASH_ONLINE_SVG + '<span class="t1">' + escT(label) + '</span><i class="sep"></i><span class="ph">' + escT(phaseText) + '</span>';
  }
  flash.classList.add('flashChip');
  flash.innerHTML = '<div class="flashOnl st-' + st + '">' + body + '<i class="gem t"></i><i class="gem b"></i></div>';
  flash.style.opacity = 1; flashT = 2;
}
const nm = n => n ? (n.name ? `${n.name} · ` : '') + C.short(n.address) : '—';
function rel(n) { const dx = C.wdelta(S.x, n.x), dy = C.wdelta(S.y, n.y), dz = n.z - S.z; return { dx, dy, dz, d: Math.hypot(dx, dy, dz) }; }

// ---------- космический банк ----------
// Модель сессий (капитан MAG, 2026-10-27): посреди сессии банк ничего не выпускает, счётчика книг нет.
// Онлайн: банк СЕРВЕРНЫЙ (cosmic-bank.mjs) — трюм погибшего и остаток кладов после wipe уходят на сервер и выпадают кладами
// на карте СЛЕДУЮЩЕЙ сессии (welcome.treasures fromBank). Здесь — локальный банк одиночной игры: выпуск на старте следующей сессии
// (загрузка страницы / новый заход после гибели).
let bank = (() => { if (qs.get('bankReset') === '1') localStorage.removeItem('hunt.bank');
  try { const b = JSON.parse(localStorage.getItem('hunt.bank') || 'null'); if (b && Array.isArray(b.pending)) return Object.assign(C.newBank(), b); } catch (_) {}
  return C.newBank(); })();
const saveBank = () => { try { localStorage.setItem('hunt.bank', JSON.stringify(bank)); } catch (_) {} };
function releaseDue(why) {
  const due = C.bankPool(bank); bank.pending = []; if (!due) { saveBank(); return []; }
  const sites = C.releaseBank(world, due, world.seed + '|' + (bank.released || 0), { maxSites: Math.min(12, Math.max(4, Math.ceil(due / 100))) });
  for (const n of sites) { C.guardList(n.treasure, gHp(n.treasure)); refreshTreasure(n); }
  const got = sites.reduce((a, n) => a + n.treasure.coins, 0); bank.released += got;
  if (got < due) bank.pending.push({ coins: due - got, atBook: bank.books });   // нет мест — подождёт следующую сессию
  saveBank();
  if (sites.length) log(globalThis.SpaceHuntI18n.t("m0067",{p0:(got),p1:(sites.length),p2:(why ? ' (' + why + ')' : '')}), 'gold');
  return sites;
}
function localBankLedger(idx) {   // живая книга Xahau — только отметка; банк по книгам больше не выпускает
  if (net.ok) return;
  if (C.bankLedger(bank, idx)) saveBank();
}
if (!ROOM || !ROOM.online) releaseDue(globalThis.SpaceHuntI18n.t("m0068"));   // одиночная / новая вселенная — банк на старте сессии (онлайн выпуск делает сервер)
let safeNow = null, safeWas = false;

// выбор родного ворона
// роль, выбранная после загрузки: 'spectator' | 'hunter' | null (ещё не выбрана). ?role= / ?spectate=1 — сразу.
let ROLE = qs.get('role') === 'spectator' || qs.get('spectate') === '1' ? 'spectator' : qs.get('role') === 'hunter' ? 'hunter' : null;
let ticketsLive = false;
// t1650u: «Buy new ticket» after session end must show lobby+ticket immediately and survive a world-map reload.
function buyTicketWanted() { try { const v = +sessionStorage.getItem('hunt.buyTicket'); return v > 1e12 && Date.now() - v < 120000; } catch (_) { return false; } }   // t1678u: timestamp, 2 min — a stale flag never re-opens «Preparing payment…»
function markBuyTicket() {
  try { sessionStorage.setItem('hunt.buyTicket', String(Date.now())); } catch (_) {}   // t1678u
  try { document.body.classList.add('buyticket'); } catch (_) {}
  try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
}
function clearBuyTicket() {
  try { sessionStorage.removeItem('hunt.buyTicket'); } catch (_) {}
  try { document.body.classList.remove('buyticket'); } catch (_) {}
}
// Вход через Xaman (SignIn) до главного меню: { address, hasRaven }. Нет ворона → кнопки билета погашены (без возвратов «нет ворона»).
// hunt.auth в localStorage переживает обновление страницы и «Выход»; сброс только через «Завершить сессию».
function loadStoredAuth() {
  try { const a = JSON.parse(localStorage.getItem('hunt.auth') || 'null'); return a && typeof a.address === 'string' ? a : null; } catch (_) { return null; }
}
let AUTH = loadStoredAuth();
let faqSignInIdentity = '';
const faqUI = createFaqUI({getAuth:()=>AUTH,isActiveHunt:()=>S.started&&!S.ended,getRules:()=>net.rules,beforeOpen:()=>{document.body.classList.remove('showKeys');releaseLookForMenu();}});
initVersionBadge();

$('mmFaq').onclick = () => faqUI.manual();
const fairPlayUI = createFairPlayUI({beforeOpen:()=>{document.body.classList.remove('showKeys');releaseLookForMenu();}});
$('mmFairPlay') && ($('mmFairPlay').onclick = () => fairPlayUI.show());
sectorFullUI=createSectorFullUI({getAuth:()=>AUTH,onOpen:()=>{refundPanelClear();hideTicket();hideMenus();releaseLookForMenu();},onMenu:()=>{refundPanelAck();showMainMenu();},onNext:()=>{refundPanelAck();if(net.ok&&!ticketGated())netSend({t:'ticket-request',kind:'next',address:AUTH?.address||null,userToken:AUTH?.userToken||null});}});
// t1383u: панель «Возврат билета» A+C. A — старый возврат из welcome не накрывает идущую охоту и не всплывает повторно;
//   C — новый возврат (live ticket-refund) показывается один раз, кнопка «Закрыть» только прячет панель (не меню, не билет, сектор не покидаем).
//   Закрытые/показанные возвраты помним в sessionStorage по originalTx/refundTx. Денежные правила возврата не меняются (только клиентский показ).
var refundPanelId=null,refundPanelPrev=null;
var REFUND_SEEN_KEY='hunt.refundSeen.t1383',REFUND_DISMISS_KEY='hunt.refundDismissed.t1383',REFUND_ALERT=new Set(['failed','review-required','recovery']),REFUND_PREV_IDS=['mainMenu','soundBox','statsBox','profileBox','leaveBox'];
function refundIdOf(s){return (s&&(s.originalTx||s.refundTx))||('invoice|'+(s?.kind||'ticket')+'|'+(s?.reason||s?.refundStatus||''));}
function refundStore(k){try{const a=JSON.parse(sessionStorage.getItem(k)||'[]');return new Set(Array.isArray(a)?a:[]);}catch(_){return new Set();}}
function refundStoreAdd(k,v){if(!v)return;try{const st=refundStore(k);st.delete(v);st.add(v);sessionStorage.setItem(k,JSON.stringify([...st].slice(-64)));}catch(_){}}
function refundHuntActive(phase,role){phase=phase||S.phase;role=role||S.role;return (phase==='hunt'||phase==='extract')&&role==='hunter'&&!S.ended;}
function refundPanelClear(){refundPanelId=null;refundPanelPrev=null;const b=$('sectorFullClose');if(b)b.hidden=true;}
function refundPanelAck(){if(refundPanelId)refundStoreAdd(REFUND_DISMISS_KEY,refundPanelId);refundPanelClear();}
function refundPanelDismiss(){const prev=refundPanelPrev||[];refundPanelAck();sectorFullUI?.hide();for(const [i,d] of prev){const e=$(i);if(e)e.style.display=d;}if(!prev.length&&S.started&&!S.ended&&!touchPad.want){try{requestLook();}catch(_){}}}
function refundPanelOpen(view,src,raw,ctx={}){raw=raw||view;const id=refundIdOf(raw),st=raw.refundStatus||'',seenKey=id+'|'+st;
  if(refundHuntActive(ctx.phase,ctx.role)){try{console.info('[t1383] refund panel suppressed during hunt',src,st,id);}catch(_){}return false;}
  const sameOpen=!!(sectorFullUI?.visible&&refundPanelId&&refundPanelId===id);
  if(!sameOpen){if(refundStore(REFUND_SEEN_KEY).has(seenKey))return false;
    if(refundStore(REFUND_DISMISS_KEY).has(id)&&!REFUND_ALERT.has(st))return false;
    if(src==='welcome'&&st==='validated'&&(!raw.session||raw.session!==net.session))return false;}
  const prev=sameOpen?refundPanelPrev:REFUND_PREV_IDS.map(i=>{const e=$(i);try{return e&&getComputedStyle(e).display!=='none'?[i,e.style.display]:null;}catch(_){return null;}}).filter(Boolean);
  sectorFullUI?.open(view);refundPanelId=id;refundPanelPrev=prev||[];const b=$('sectorFullClose');if(b)b.hidden=false;refundStoreAdd(REFUND_SEEN_KEY,seenKey);return true;}
if($('sectorFullClose'))$('sectorFullClose').onclick=refundPanelDismiss;
serverAnalytics=createServerAnalyticsUI({getAuth:()=>AUTH,onOpen:()=>{const host=$('saBox')?.querySelector('.box');if(host&&!$('saAccountingNote')){const n=document.createElement('p');n.id='saAccountingNote';n.className='dim';n.style.cssText='font-size:11px;margin:4px 0;line-height:1.3';n.textContent=globalThis.SpaceHuntI18n.t("m0069");host.appendChild(n);}for(const id of ['mainMenu','soundBox','statsBox','profileBox','leaveBox']){const e=$(id);if(e)e.style.display='none';}releaseLookForMenu();},onClose:()=>showMainMenu()});
serverAnalytics.syncAuth();
// t1028u: id устройства (браузера) — в журнал входов/сессий
const CLIENT_ID = (() => { try { let c = localStorage.getItem('hunt.cid'); if (!c) { c = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)); localStorage.setItem('hunt.cid', c); } return c; } catch (_) { return null; } })();
const GATE_RU = globalThis.SpaceHuntI18n.t("m0070");
const ticketGated = () => !!(AUTH && AUTH.hasRaven === false && (ticketsLive || (() => { try { return net.rules && net.rules.liveTickets; } catch (_) { return false; } })()));   // net объявлен ниже (?start=1 зовёт до него)
// t833u дыра 1: ключ возврата охотника после обрыва / закрытой вкладки (сервер выдаёт в welcome, живёт до конца сессии)
const resumeKeyGet = () => { try { const r = JSON.parse(localStorage.getItem('hunt.resume') || 'null'); return r && typeof r.key === 'string' ? r.key : null; } catch (_) { return null; } };
const resumeKeySet = (key, session) => { try { if (!key && net.handedOver) return; } catch (_) {} try { if (key) localStorage.setItem('hunt.resume', JSON.stringify({ key, session: session || null, at: Date.now() })); else localStorage.removeItem('hunt.resume'); } catch (_) {} };
const ticketAdmissionProofs = { ticket: null, next: null };
let payPending = false;   // окно оплаты открыто в состоянии «готовим оплату…» (ждём ticket-offer)
let sectorDown = false;   // сервер сектора не ответил / отказал (объявлено до старта: startSession зовётся при загрузке с ?start=1)
const picked = C.pickHome(world, qs.get('home'), localStorage.getItem('hunt.home'));
function spawnAt(n) {
  const r = C.rngFor('spawn|' + n.address);
  const pr = planetR(n) + SHIP_PAD + 40 + r() * 30;   // снаружи поверхности планеты, у дока
  const a = r() * Math.PI * 2, elev = (r() - 0.3) * 0.35;
  S.x = C.wrap(n.x + Math.cos(a) * pr * Math.cos(elev));
  S.y = C.wrap(n.y + Math.sin(a) * pr * Math.cos(elev));
  S.z = n.z + Math.sin(elev) * pr;
  const e = rel(world.eye); S.yaw = Math.atan2(-e.dy, e.dx); S.pitch = 0; S.vx = S.vy = S.vz = 0; camInit = false; orbitYaw = 0; orbitPitch = 0; rmbLook = false; lookPendYaw = lookPendPitch = 0;
}
HOME = picked.home; spawnAt(HOME); applyLocalShipSkin();
{
  const sel = $('homeSel');
  sel.innerHTML = world.ravens.slice().sort((a, b) => (vigOf(b) || 0) - (vigOf(a) || 0))
    .map(n => `<option value="${escT(n.address)}">${n.name ? escT(n.name) + ' — ' : ''}${escT(n.address)} · vig ${escT(vigOf(n) ?? '?')}</option>`).join('');   // t1301u H2
  sel.value = HOME.address; sel.onchange = () => { HOME = world.byAddr[sel.value]; spawnAt(HOME); applyLocalShipSkin(); highlightHome(); if (net.ws) netClose(); };
  $('homeMsg').textContent = '';   // списка воронов нет: ворон = аккаунт оплаты (живые билеты) или ?home= / сохранённый (заглушка)
  const cnt = {}; world.nodes.forEach(n => cnt[n.type] = (cnt[n.type] || 0) + 1);
  $('startinfo').innerHTML = `${world.network} · ${world.source === 'live' ? "<span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m0071"))+"</span>" : globalThis.SpaceHuntI18n.t("m1377")}<br>` +
    (globalThis.SpaceHuntI18n.ht("m0073",{p0:(world.nodes.length),p1:(cnt.raven || 0),p2:(cnt.eye || 0),p3:(world.treasures.length),p4:(C.POOL),p5:(R_SHOP),p6:(R_SAFE)})+" ")+"<b>"+(world.nodes.length)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0074",{p0:(world.nodes.length),p1:(cnt.raven || 0),p2:(cnt.eye || 0),p3:(world.treasures.length),p4:(C.POOL),p5:(R_SHOP),p6:(R_SAFE)})+" ")+"<b class=\"grn\">"+(cnt.raven || 0)+"</b> <span style=\"opacity:.75\">"+(globalThis.SpaceHuntI18n.ht("m0075",{p0:(world.nodes.length),p1:(cnt.raven || 0),p2:(cnt.eye || 0),p3:(world.treasures.length),p4:(C.POOL),p5:(R_SHOP),p6:(R_SAFE)}))+"</span> · Eye <b>"+(cnt.eye || 0)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0076",{p0:(world.nodes.length),p1:(cnt.raven || 0),p2:(cnt.eye || 0),p3:(world.treasures.length),p4:(C.POOL),p5:(R_SHOP),p6:(R_SAFE)})+" ")+"<b class=\"gold\">"+(world.treasures.length)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0077",{p0:(world.nodes.length),p1:(cnt.raven || 0),p2:(cnt.eye || 0),p3:(world.treasures.length),p4:(C.POOL),p5:(R_SHOP),p6:(R_SAFE)})+" ")+"<b>"+(R_SHOP)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0078",{p0:(world.nodes.length),p1:(cnt.raven || 0),p2:(cnt.eye || 0),p3:(world.treasures.length),p4:(C.POOL),p5:(R_SHOP),p6:(R_SAFE)}))+"<b>"+(R_SAFE)+"</b><br>" +
    globalThis.SpaceHuntI18n.t("m0079") +
    (C.bankPool(bank) ? (" "+globalThis.SpaceHuntI18n.ht("m0080",{p0:(C.bankPool(bank))})+" ")+"<b class=\"gold\">◉"+(C.bankPool(bank))+"</b>" : '');
  $('startBtn').onclick = () => { if (S.started && !S.ended) return; startSession(); };   // t704u/t707u: «Начать» только для ?menu=0 / блокировки; гибель — экран #deathBox
  fetch('/api/tickets', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(raw => {   // t2802 item 3: strict fields, text nodes only
    const info = parseTicketInfo(raw), note = $('payNote');
    if (!info) return;
    if (!info.live) { if (note && info.reason === 'sales-paused') payNoteFill(note, info, globalThis.SpaceHuntI18n.t); return; }
    ticketsLive = true;
    if (S.started && !S.ended && ROLE === 'hunter' && (S.phase === 'lobby' || S.phase === 'verify') && S.role !== 'pending' && S.role !== 'hunter' && !localHuntAllowed() && !net.autoOffer) showTicketPending();   // ?start=1: вход раньше ответа /api/tickets
    if (note) payNoteFill(note, info, globalThis.SpaceHuntI18n.t);
    startBtnText(); roleInfoText(info);
  }).catch(() => {});
  // t991u: прогрев капсулы клада (PMREM env + PBR/clearcoat шейдеры) и корпуса стража ДО старта охоты —
  // раньше первый показ кладов в beginHunt компилировал всё синхронно → рывок кадра на старте. ?prewarm=0 — выкл.
  if (qs.get('prewarm') !== '0') setTimeout(() => {
    try {
      const pw = new THREE.Group(); pw.position.copy(camera.position);
      const cap = lootCapsuleMesh(THREE, { renderer }); pw.add(cap);
      const gm = guardMesh(); gm.position.x = 4; pw.add(gm);
      const hs = new THREE.Sprite(coinMat.clone()); pw.add(hs); const gs = new THREE.Sprite(guardMat); pw.add(gs);
      scene.add(pw); renderer.compile(scene, camera); scene.remove(pw); hs.material.dispose();
    } catch (err) { console.warn('prewarm', err); }
  }, 300);
  // после загрузки — выбор роли: Наблюдатель / Игрок. Билет предлагается только Игроку (после входа в сектор).
  // затем главное меню (Новая игра / Звук / Статистика). ?role=…&start=1 — сразу в сектор; ?menu=0 — без меню, как раньше.
  const loadDone = () => { if (typeof window.__loadDone === 'function') window.__loadDone(); };   // t746u: экран загрузки (фон + лого) → плавно в хаб / вход
  if (ROLE && qs.get('start') === '1') setTimeout(() => { if (buyTicketWanted() && ROLE === 'hunter') { markBuyTicket(); showTicketPending(globalThis.SpaceHuntI18n.t('m0469')); try { window.__hubBg && window.__hubBg.set(true); } catch (_) {} } startSession(); loadDone(); }, 0);   // t1650u / t1799
  else if (qs.get('menu') === '0') { if (ROLE) showStartModal(); else showRoleModal(); loadDone(); }
  else {
    if (window.__loadMsg) window.__loadMsg(globalThis.SpaceHuntI18n.t("m0084"));
    // t1296u: держим экран загрузки, пока afterAuth не покажет меню / окно дока (раньше loadDone не ждал afterAuth → 8 с вида охоты)
    const authP = requireXamanAuth().then(() => afterAuth()).catch(e => { console.warn('afterAuth', e); try { showMainMenu(); } catch (_) {} }).finally(loadDone);
    // окно входа Xaman (QR) открылось — тоже убираем экран загрузки
    const authWait = setInterval(() => { if ($('authBox').style.display === 'flex') { clearInterval(authWait); loadDone(); } }, 120);
    authP.finally(() => clearInterval(authWait));
  }
}
// ---------- вход через Xaman (SignIn) ----------
let authResolve = null, authPollT = 0;
function applyAuthHome(auth) {
  // t1087u: адрес SignIn — источник истины. Раньше HOME/hunt.home оставались на MAG
  // (DEFAULT_HOME / прошлый вход), если у нового кошелька ещё нет дока type=raven на карте.
  if (!auth || !auth.address) return;
  let prevHome = null; try { prevHome = localStorage.getItem('hunt.home'); } catch (_) {}
  const walletChanged = !!(prevHome && prevHome !== auth.address);
  profileSwitch(auth.address, { freshWallet: walletChanged });
  const n = world.byAddr[auth.address];
  if (n && n.type === 'raven') {
    try { localStorage.setItem('hunt.home', auth.address); } catch (_) {}
    if (HOME !== n) { HOME = n; spawnAt(HOME); applyLocalShipSkin(); try { highlightHome(); } catch (_) {} }
    try { $('homeSel').value = auth.address; } catch (_) {}
  } else {
    // t1094u: hasRaven — адрес уже ворон на сервере (док/NFT), даже если локально unchecked/нет узла.
    // Пишем hunt.home сразу (истина адреса), не чистим; ждём док / reload, не оставляем MAG.
    if (auth.hasRaven) {
      try { localStorage.setItem('hunt.home', auth.address); } catch (_) {}
      return 'wait';
    }
    try { if (prevHome && prevHome !== auth.address) localStorage.removeItem('hunt.home'); } catch (_) {}
    // HOME может остаться на MAG как точка камеры (DEFAULT_HOME) — UI и билет смотрят на AUTH.address
  }
}
// t1120: local map absence is not generation. Server confirms saved identity/current-hunt readiness.
// CONTINUE is enabled only for ready, never by elapsed time; error has retry, temp/none (t2802) have the menu.
let dockWaitOn = false, dockWaitController = null, dockWaitIdentity = '';
// t1097u: HOME/spawn зрителя и join-адрес = док SignIn, не DEFAULT_HOME MAG
function authDockNode() {
  const a = AUTH && AUTH.address; if (!a) return null;
  const n = world.byAddr[a]; return (n && n.type === 'raven') ? n : null;
}
function ensureSignedHome() {
  const n = authDockNode(); if (!n) return false;
  try { localStorage.setItem('hunt.home', n.address); } catch (_) {}
  if (HOME !== n) {
    HOME = n; spawnAt(HOME); applyLocalShipSkin();
    try { highlightHome(); } catch (_) {}
    try { $('homeSel').value = n.address; } catch (_) {}
  }
  return true;
}
function joinHomeAddress() { return (AUTH && AUTH.address) || (HOME && HOME.address) || null; }
async function afterAuth() {
  try { const r = JSON.parse(localStorage.getItem('hunt.authLoss') || 'null'); if (r && !r.recoveredAt) { r.recoveredAt = Date.now(); localStorage.setItem('hunt.authLoss', JSON.stringify(r)); } } catch (_) {}   // t2631
  const auth = AUTH && { ...AUTH };
  let faqLocaleTimer;
  await Promise.race([globalThis.SpaceHuntI18n.syncAuth(auth),new Promise(resolve=>{faqLocaleTimer=setTimeout(resolve,8000);})]).finally(()=>clearTimeout(faqLocaleTimer));
  if (AUTH?.address !== auth?.address || AUTH?.sid !== auth?.sid) return;
  if (!auth?.address) { showMainMenu(); return; }
  if (S.started && !S.ended) return;
  if (faqSignInIdentity === auth.address + '|' + auth.sid) await faqUI.afterSignIn(auth);
  if (AUTH?.address !== auth.address || AUTH?.sid !== auth.sid) return;
  serverAnalytics?.syncAuth();if(auth.analyticsOnly){showMainMenu();return;}
  if (AUTH?.licenceChecked === false) { await recheckLicence(); if (AUTH?.address !== auth.address || AUTH?.sid !== auth.sid) return; auth.hasRaven = !!AUTH.hasRaven; }   // t2802: sign-in came back before the ledger answered
  if (!auth.hasRaven) { applyAuthHome(auth); showMainMenu(); return; }
  if (await autoEnterPaidSeat('auth', null, { loadingOk: true })) return;   // t1378u: оплатил (Xaman/перезагрузка) — сразу в сектор, не в меню
  if (AUTH?.address !== auth.address || AUTH?.sid !== auth.sid || (S.started && !S.ended)) return;
  let status;
  try { if (window.__loadMsg) window.__loadMsg(globalThis.SpaceHuntI18n.t('load.dockCheck')); } catch (_) {}   // t1296u
  try { status = await dockRead(auth); } catch (e) { status = { state: 'error' }; if (e && e.message === 'session-revoked') { try { dispatchEvent(new CustomEvent('sh-session-revoked', { detail: { reason: 'superseded', sid: auth.sid } })); } catch (_) {} return; } }   // t2802 v2: node said revoked -> sh-xaman-qr drops it -> 'Signed in elsewhere.'
  if (AUTH?.address !== auth.address || AUTH?.sid !== auth.sid) return;
  if (status.state === 'ready' && world.byAddr[auth.address]?.type === 'raven') { applyAuthHome(AUTH); showMainMenu(); }
  else if (status.state === 'temp' && WalletScope.prefGet('hideTempDock', auth.address)) { applyAuthHome(AUTH); showMainMenu(); }   // t2805: this wallet ticked "Don't show again" on the temporary-dock message: straight to the menu, same as CONTINUE
  else showDockWait(auth, status);
}
// t2805: "Don't show again" checkbox of the temporary-dock message, built here (index.html keeps its markup); shown only for state temp, stored per wallet address by wallet-scope
function tempDockHideBox(address, temp) {
  const box = $('dockWaitBox'); if (!box) return;
  let lab = $('dockWaitHide');
  if (!lab) {
    lab = document.createElement('label'); lab.id = 'dockWaitHide'; lab.style.cssText = 'display:none;gap:6px;align-items:center;justify-content:center;margin:6px 0';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'dockWaitHideCb';
    const tx = document.createElement('span'); tx.id = 'dockWaitHideTx';
    lab.append(cb, tx); (box.querySelector('.dockWaitActions') || box).append(lab);
    cb.onchange = () => { const a = lab.dataset.addr; if (a) WalletScope.prefSet('hideTempDock', a, cb.checked); };
  }
  lab.dataset.addr = address || '';
  $('dockWaitHideTx').textContent = globalThis.SpaceHuntI18n.t('dock.temp.hideAgain');
  $('dockWaitHideCb').checked = false;
  lab.style.display = temp && address ? 'flex' : 'none';
}
const dockRead = auth => fetchPlayerDock(auth, MODE, fetch, { mapDock: a => world.byAddr[a]?.type === 'raven' });   // t2802: the node's dock answer; the map only when the node has no route
function showDockWait(auth, initial) {
  const address = auth.address, identity = address + ':' + (auth.sid || '');
  if (dockWaitOn && dockWaitIdentity === identity) return;
  dockWaitController?.stop(); dockWaitOn = true; dockWaitIdentity = identity;
  const box = $('dockWaitBox'), btn = $('dockWaitOk'), st = $('dockWaitStatus'), title = $('dockWaitTitle');
  const retry = $('dockWaitRetry'), menu = $('dockWaitMenu');
  if (!box) { dockWaitOn = false; showMainMenu(); return; }
  let ready = false, temp = false;
  const current = () => dockWaitOn && dockWaitIdentity === identity && AUTH?.address === address && AUTH?.sid === auth.sid;
  const render = result => {
    if (!current()) return;
    const v = dockView(result.state); ready = v.ready; temp = result.state === 'temp';
    title.textContent = v.title; st.textContent = v.status; btn.disabled = !ready;
    retry.hidden = result.state !== 'error';
    tempDockHideBox(address, temp);
  };
  const close = () => { dockWaitController?.stop(); box.style.display = 'none'; dockWaitOn = false; dockWaitIdentity = ''; };
  dockWaitController = watchDock({ read: () => dockRead(auth), isCurrent: current, render });
  box.style.display = 'flex'; render(initial || { state: 'pending' });
  if (!initial || initial.state === 'pending') dockWaitController.start();
  retry.onclick = () => { if (current()) dockWaitController.start(); };
  menu.onclick = () => { if (!current()) return; close(); showMainMenu(); };
  btn.onclick = () => {
    if (!current() || btn.disabled || !ready) return;
    close();
    try { localStorage.setItem('hunt.home', address); } catch (_) {}
    // Explicit click only. A stale local world is rebuilt on reload, never patched mid-hunt.
    if (temp) { showMainMenu(); return; }   // t2802 v3: temp dock = the dock comes with the hunt's welcome (adoptTempDocks), no reload
    if (world.byAddr[address]?.type !== 'raven') { pageNav(null, 'user'); return; }
    applyAuthHome(AUTH); showMainMenu();
  };
}
// t2802: hasRaven = the on-ledger Odin licence, asked from the Pages Function (same check as the ticket gate). licenceChecked false = ledger unreachable: keep the saved value.
async function recheckLicence() {
  const a = AUTH && { address: AUTH.address, sid: AUTH.sid };
  if (!a || !a.address || AUTH.analyticsOnly) return;
  let j = null;
  try {
    let to; const r = await Promise.race([fetch('/api/xaman-auth/licence', { cache: 'no-store' }), new Promise(res => { to = setTimeout(() => res(null), 7000); })]); clearTimeout(to);
    j = r && r.ok ? await r.json() : null;
  } catch (_) { return; }
  if (!j || j.ok !== true || j.licenceChecked !== true || j.address !== a.address || !AUTH || AUTH.address !== a.address || AUTH.sid !== a.sid) return;
  const changed = AUTH.hasRaven !== (j.hasRaven === true);
  AUTH.licenceChecked = true; AUTH.hasRaven = j.hasRaven === true;
  try { localStorage.setItem('hunt.auth', JSON.stringify(AUTH)); } catch (_) {}
  if (changed) { try { applyTicketGate(); } catch (_) {} }
}
async function requireXamanAuth() {
  if (AUTH && AUTH.address) {   // t1019u: сохранённый вход проверяем — не погашен ли новым устройством
    const checked={...AUTH};
    try { const r = await fetch('/api/xaman-auth/session?address=' + encodeURIComponent(checked.address) + '&sid=' + encodeURIComponent(checked.sid || ''), { cache: 'no-store' }); const j = r.ok ? await r.json() : null; if (AUTH?.address!==checked.address||AUTH?.sid!==checked.sid)return AUTH; if (j && j.ok === false) { sectorFullUI?.reset();serverAnalytics?.reset(); faqUI.reset(); faqSignInIdentity = ''; AUTH = null; globalThis.SpaceHuntI18n.clearAuth(); try { localStorage.removeItem('hunt.auth'); } catch (_) {} } } catch (_) {}
  }
  await recheckLicence();   // t2802: saved sign-ins take hasRaven from the on-ledger Odin licence (worker), not from a map
  if (AUTH && AUTH.address) {
    try { $('authBox').style.display = 'none'; } catch (_) {}
    authWatch();   // t1022u
    return AUTH;   // сохранённый вход — home/меню после полной загрузки скрипта
  }
  let live = false;
  try { const r = await fetch('/api/xaman-auth', { cache: 'no-store' }); const j = r.ok ? await r.json() : null; live = !!(j && j.live); } catch (_) {}
  if (!live) return null;   // Xaman выключен (заглушка / нет ключей) — прежний вход без авторизации
  return new Promise(res => { authResolve = res; authStart(); });
}
// t2721u: the ONE page navigation (reload / replace) of the game page. A paid seat of a starting/running hunt never reloads by code.
function pageNav(url, why) {
  if (liveHuntHold() && why !== 'user') { try { console.warn('[nav] refused during a live seat:', why); } catch (_) {} return false; }
  try { if (url == null) location.reload(); else location.replace(url); } catch (_) {}
  return true;
}
// t1021u/t1043u: в том же кадре прячем WebGL/HUD и рубим render — без вспышки охоты при выходе/отзыве
var authCloakOn = false;
function cloakHuntView(on = true) {
  authCloakOn = !!on;
  const gl = typeof $ === 'function' ? $('gl') : document.getElementById('gl');
  if (on) {
    document.body.classList.add('authcloak');
    try { if (gl) { gl.style.visibility = 'hidden'; gl.style.opacity = '0'; } } catch (_) {}
    try { if (typeof renderer !== 'undefined' && renderer) { renderer.setClearColor(0x03060c, 1); renderer.clear(); } } catch (_) {}
    try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
    try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); } } catch (_) {}
  } else {
    try { if (gl) { gl.style.visibility = ''; gl.style.opacity = ''; } } catch (_) {}
    try { window.__hubBg && window.__hubBg.set(window.__hubBg.want()); } catch (_) {}
    document.body.classList.remove('authcloak');
  }
}
let authPayloadWs = null;
function closeAuthPayloadWs() { const w = authPayloadWs; authPayloadWs = null; if (w) try { w.close(); } catch (_) {} }
// t1879u: Xaman payload websocket (docs.xaman.dev) — rejected/expired in the wallet, without waiting for the 5-minute code.
function listenAuthPayload(web, { onDeclined, onExpired } = {}) {
  closeAuthPayloadWs();
  const m = String(web || '').match(/^https?:\/\/(?:www\.)?(?:xumm|xaman)\.app\/sign\/([A-Za-z0-9-]{8,})/i);
  if (!m || typeof WebSocket === 'undefined') return;
  try {
    const ws = new WebSocket('wss://xumm.app/sign/' + m[1]);
    authPayloadWs = ws;
    ws.onmessage = ev => {
      let msg = null; try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if (!msg || ws !== authPayloadWs) return;
      if (msg.expired) { try { onExpired && onExpired(); } catch (_) {} }
      else if ('signed' in msg && msg.signed === false) { try { onDeclined && onDeclined(); } catch (_) {} }
    };
    ws.onerror = () => {};
    ws.onclose = () => { if (authPayloadWs === ws) authPayloadWs = null; };
  } catch (_) {}
}
function showAuthRetry(kind, extra) {
  const text = kind === 'declined'
    ? (extra || globalThis.SpaceHuntI18n.t('m1575'))
    : (extra || globalThis.SpaceHuntI18n.t('m1576'));
  authUi(text, { retry: true, qr: null, kpay: null, meta: extra ? '' : (kind === 'declined' ? 'SignIn' : 'SignIn') });
}

function placeAuthRetry(kpayOn) {
  const btn = $('authRetry'); if (!btn) return;
  const home = $('authActions') || btn.parentElement;
  const row = kpayOn && $('authKpay') && $('authKpay').querySelector('.kpA');
  const dest = row || home;
  if (dest && btn.parentElement !== dest) dest.appendChild(btn);
}
function authUi(text, { qr = null, web = null, deep = null, meta = '', retry = false, kpay = null } = {}) {
  if (AUTH && liveHuntHold()) { try { console.warn('[auth] sign-in UI refused: seat/hunt live (flow ' + FLOW.phase + ')'); } catch (_) {} return; }   // t2721u: the ONE auth-overlay opener asks the phase machine
  try { window.ShevrKeyless && window.ShevrKeyless.render($('authKpay'), kpay); $('authBox').classList.toggle('keyless', !!kpay); } catch (_) {}   // t1738 SH+Evr keyless login panel
  cloakHuntView(true);   // t1021u: до hideMenus — иначе кадр с 3D под полупрозрачным оверлеем
  hideMenus(); $('start').style.display = 'none'; $('roleBox').style.display = 'none';
  setIco($('authText'), text);
  try {   // t2631: after a lost sign-in the sign-in screen says why (reason + time), not a bare QR
    let ln = $('authLossNote'); const lt = authLossNote();
    if (!ln && lt) { ln = document.createElement('p'); ln.id = 'authLossNote'; ln.className = 'dim'; ln.style.cssText = 'margin:0 0 8px;color:#ffd27a'; $('authText').parentNode.insertBefore(ln, $('authText')); }
    if (ln) { ln.textContent = lt; ln.style.display = lt ? '' : 'none'; }
  } catch (_) {}
  const img = $('authQr'); if (qr) { img.src = qr; img.style.display = 'block'; } else { img.style.display = 'none'; img.removeAttribute('src'); }
  const w = $('authWeb'); w.href = web || '#'; w.textContent = web ? globalThis.SpaceHuntI18n.t("m0085") : globalThis.SpaceHuntI18n.t("m0086");
  $('authDeep').href = deep || web || '#';
  $('authMeta').textContent = meta;
  // t1881u: «New QR» stays on screen once a code is shown — tablet/mobile often never see reject/expiry.
  const showRetry = !!(retry || qr || kpay || web);
  const retryBtn = $('authRetry');
  if (retryBtn) {
    retryBtn.style.display = showRetry ? '' : 'none';
    retryBtn.disabled = !showRetry;
    placeAuthRetry(!!kpay);
  }
  $('authBox').style.display = 'flex';
  try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); }; } catch (_) {}
}
// t1791: the pending sign-in (uuid + pollKey + tag + QR) survives a reload / closed tab of this browser until the code expires,
//   so a payment sent just before a reload still signs in (same code, same tag; no new tag per reload).
const PENDING_LOGIN_KEY = 'hunt.pendingLogin.t1791';
function pendingLoginGet() { try { const p = JSON.parse(localStorage.getItem(PENDING_LOGIN_KEY) || 'null'); if (!p || typeof p.uuid !== 'string' || typeof p.pollKey !== 'string' || !p.j) return null; if (!(Number(p.exp) > Date.now() + 3000)) { localStorage.removeItem(PENDING_LOGIN_KEY); return null; } return p; } catch (_) { return null; } }
function pendingLoginSet(j) { try { if (!j || !j.uuid || typeof j.pollKey !== 'string' || !j.pollKey) return; const exp = Number(j.expiresAt) > Date.now() ? Number(j.expiresAt) : Date.now() + 4.5 * 60 * 1000; localStorage.setItem(PENDING_LOGIN_KEY, JSON.stringify({ uuid: j.uuid, pollKey: j.pollKey, tag: j.tag ?? null, exp, j })); } catch (_) {} }
function pendingLoginClear(uuid) { try { const p = JSON.parse(localStorage.getItem(PENDING_LOGIN_KEY) || 'null'); if (!uuid || !p || p.uuid === uuid) localStorage.removeItem(PENDING_LOGIN_KEY); } catch (_) {} }
async function authStart(ev) {
  clearInterval(authPollT);
  closeAuthPayloadWs();
  const retryBtn0 = $('authRetry'); if (retryBtn0) retryBtn0.disabled = true;
  const fresh = !!(ev && typeof ev === 'object' && ev.type === 'click');   // t1879u: «New QR» = new code, stop polling the old one
  const prevLogin = fresh ? pendingLoginGet() : null;
  if (fresh) pendingLoginClear();
  let j = null, resumedLogin = false;
  const saved = fresh ? null : pendingLoginGet();
  if (saved) { j = saved.j; resumedLogin = true; }
  else {
  authUi(globalThis.SpaceHuntI18n.t("m0087"));
  try {
    const hdrs = {};
    if (prevLogin && prevLogin.uuid && typeof (prevLogin.pollKey || (prevLogin.j && prevLogin.j.pollKey)) === 'string') {
      hdrs['x-auth-prev-uuid'] = prevLogin.uuid;
      hdrs['x-auth-prev-key'] = prevLogin.pollKey || prevLogin.j.pollKey;
    }
    const r = await fetch('/api/xaman-auth?cid=' + encodeURIComponent(CLIENT_ID || ''), { method: 'POST', cache: 'no-store', headers: hdrs });
    j = await r.json();
  } catch (_) {}
  if (j && j.uuid) pendingLoginSet(j);
  }
  if (!j || !j.uuid) return authUi(globalThis.SpaceHuntI18n.t("m1393",{p0:(j && globalThis.SpaceHuntI18n.localizeText(j.error) ? ' (' + globalThis.SpaceHuntI18n.localizeText(j.error) + ')' : '')}), { retry: true });
  if (j.keyless) authUi('Sign in without passwords or API: send ' + j.amount + ' XAH from your raven wallet to the bank with the tag below — the bank hook sends it straight back. Scan the QR with Xaman or open the link.', { qr: j.qr, web: j.web, deep: j.deeplink, meta: 'Login code · tag ' + j.tag, kpay: { kind: 'login', pool: j.pool, amount: j.amount, tag: j.tag, network: j.network, web: j.web, xrpl: j.xrpl, expiresAt: j.expiresAt } });   // t1738 SH+Evr
  else authUi(globalThis.SpaceHuntI18n.t("m0090"), { qr: j.qr, web: j.web, deep: j.deeplink, meta: 'SignIn · ' + j.uuid });
  let expiredShown = false, retryShown = false;
  const uuid = j.uuid, pollKey = typeof j.pollKey === 'string' ? j.pollKey : '';   // t1301u H3: result only for this browser (key never in the QR)
  const finishAuthRetry = (kind, extra) => {
    if (retryShown && kind === 'expired') return;
    retryShown = true;
    closeAuthPayloadWs();
    pendingLoginClear(uuid);
    showAuthRetry(kind, extra);
  };
  listenAuthPayload(j.web, {
    onDeclined: () => { clearInterval(authPollT); finishAuthRetry('declined'); },
    onExpired: () => { clearInterval(authPollT); finishAuthRetry('expired'); },
  });
  authPollT = setInterval(async () => {
    let s = null;
    try { const r = await fetch('/api/xaman-auth?uuid=' + encodeURIComponent(uuid), { cache: 'no-store', headers: { 'x-auth-key': pollKey } }); s = await r.json(); } catch (_) { return; }
    if (!s || s.uuid !== uuid) return;
    if (resumedLogin && s.status === 'unknown') { clearInterval(authPollT); pendingLoginClear(uuid); resumedLogin = false; authStart(); return; }   // t1791: server no longer knows the saved code (restart) → new code
    if (s.status !== 'pending' && s.status !== 'opened') pendingLoginClear(uuid);
    if (s.status === 'signed' && s.address) { clearInterval(authPollT); onAuthSigned(s); }
    else if (s.status === 'denied') { clearInterval(authPollT); authUi('⛔ ' + (s.reason || globalThis.SpaceHuntI18n.t("m0091")) + (s.address ? ' (' + C.short(s.address) + ')' : '') + '.', { retry: true, meta: 'SignIn · ' + uuid }); }   // t1027u: allowlist
    else if (s.status === 'rejected' || s.status === 'expired' || s.status === 'unknown') {
      const lateWatch = s.status === 'expired' && j.keyless && Date.now() < (Number(j.expiresAt) || 0) + 120000;   // t1791: keep listening 2 min — a payment that lands after expiry gets a clear reason instead of silence
      if (lateWatch && expiredShown) return;
      if (lateWatch) expiredShown = true; else clearInterval(authPollT);
      const kind = s.status === 'rejected' ? 'declined' : 'expired';
      const extra = s.reason ? ('⛔ ' + s.reason) : '';
      closeAuthPayloadWs();
      if (!lateWatch) pendingLoginClear(uuid);
      showAuthRetry(kind, extra);   // t1879u: «Request declined» / «Code expired» + New QR
      retryShown = true;
    }
  }, 2500);
}
$('authRetry') && ($('authRetry').onclick = authStart);
// t1791: another tab of this browser pressed «Play here» — this tab goes quiet: no login polling, no reconnect. Its live socket stays
//   open up to 30 s so the new tab takes the ship over by resume key (server handover, nothing lost); then it closes without «leave».
function tabLockYield() {
  clearInterval(authPollT);
  const ws = net.ws; net.kicked = true;
  if (ws) setTimeout(() => { if (net.ws === ws && ws.readyState <= 1) { net.ws = null; net.ok = false; try { ws.close(); } catch (_) {} } }, 30000);
}
function onAuthSigned(s) {
  closeAuthPayloadWs();   // t2721u (S121): the signed payload's Xaman socket is done - its later {expired} must never reopen the sign-in box
  sectorFullUI?.reset();serverAnalytics?.reset();
  WalletScope.scopeTo(s.address); dropWalletMemory(s.address);   // t2804: a different wallet than the stored state's owner starts clean (hull, resume key, paid seat, home)
  AUTH = { address: s.address, analyticsOnly:!!s.analyticsOnly,hasRaven: !!s.hasRaven, licenceChecked: s.licenceChecked !== false, at: Date.now(), userToken: typeof s.userToken === 'string' && s.userToken ? s.userToken : null, sid: typeof s.sid === 'string' ? s.sid : null };   // t1298u: chat token only via /api/comms/game-token (live sid), not stored in hunt.auth
  try { localStorage.setItem('hunt.auth', JSON.stringify(AUTH)); } catch (_) {}
  serverAnalytics?.syncAuth();authWatch();   // t1022u: живой канал отзыва
  if (typeof s.takeOver === 'string' && s.takeOver) { net.takeOverTok = s.takeOver; setTimeout(() => { if (net.takeOverTok === s.takeOver) net.takeOverTok = null; }, 4 * 60 * 1000); }   // t1019u: вход на новом устройстве → корабль перейдёт сюда
  faqSignInIdentity = AUTH.address + '|' + AUTH.sid;
  if (AUTH.hasRaven && HOME && HOME.address === s.address) log(globalThis.SpaceHuntI18n.t("m1395",{p0:(nm(HOME))}), 'grn');
  else if (AUTH.hasRaven) log(globalThis.SpaceHuntI18n.t("m1396",{p0:(C.short(s.address))}), 'gold');
  else log(globalThis.SpaceHuntI18n.t("m1397",{p0:(C.short(s.address)),p1:(GATE_RU)}), 'red');
  $('authBox').style.display = 'none';
  applyTicketGate();
  const r = authResolve; authResolve = null; if (r) r(AUTH);
}
// сброс входа Xaman — смена кошелька; «Выход» и F5 вход не трогают
// t1019u: один вход на кошелёк. Новый SignIn на другом устройстве → это окно на начальный экран входа Xaman.
let authRevokedNow = false;
var takeOverPending = 0;   // t1022u: идёт «Перехватить» (свой новый SignIn) — свой же отзыв старого sid не выбивает это окно
// t2497 v7: is this window a paid player inside a running/starting hunt? (lobby seat, verify, hunt, extract)
function liveHuntHold() {   // t2721u: the phase machine owns it (session-flow holdPage); the local S.* mirror is gone
  try { return !!AUTH && !NET_OFF && FLOW.holdPage(); } catch (_) { return false; }
}
let authRevokeDeferred = null;
// t2619: hunt #113 — the 24 h Xaman sign-in expired mid-hunt; v7 deferred it, then applied it 1 s after the Q exit: location.replace('/')
//   wiped the results and (with the old synchronous socket close) the final leave never reached the node. Now: wait 3 s after the exit
//   (final leave flushed) and keep the session results on screen; the sign-in screen comes when the player leaves the results.
function authResultsShown() { try { const el = $('summary'); return !!(el && el.style.display === 'flex' && S && S.ended); } catch (_) { return false; } }
function authRevokeDeferredTick() {
  if (!authRevokeDeferred || liveHuntHold()) return;
  if (net.exitAt && Date.now() - net.exitAt < 3000) return;
  if (authResultsShown()) return;
  const r = authRevokeDeferred.reason; authRevokeDeferred = null; authRevoked(r, { now: true });
}
function qrSessionExpired() { try { const s = JSON.parse(localStorage.getItem('sh-qr-session') || 'null'); return !!(s && s.address && Number(s.exp) > 0 && Number(s.exp) <= Date.now()); } catch (_) { return false; } }
function authLostReason() { try { return authLossInfo().text; } catch (_) { return qrSessionExpired() ? globalThis.SpaceHuntI18n.t('auth.expired') : globalThis.SpaceHuntI18n.t("m0102"); } }   // t2631: exact reason
setInterval(authRevokeDeferredTick, 1000);
function authAdoptStored() {   // t2714u: the browser still holds a valid sign-in for this address (another tab / a re-sign) -> adopt it, no revoke, no prompt
  try { const q = JSON.parse(localStorage.getItem('sh-qr-session') || 'null');
    if (AUTH && q && q.token && q.address === AUTH.address && q.sid && Number(q.exp) > Date.now()) { if (AUTH.sid !== q.sid) { AUTH.sid = q.sid; try { localStorage.setItem('hunt.auth', JSON.stringify(AUTH)); } catch (_) {} authWatchStop(); setTimeout(authWatch, 50); } return true; } } catch (_) {}
  return false;
}
function authRevoked(reason, opts) {
  if (authRevokedNow || !AUTH) return;
  if (authAdoptStored()) return;
  if (!(opts && opts.now) && (liveHuntHold() || (net.exitAt && Date.now() - net.exitAt < 3000) || authResultsShown())) {   // t2714u: never mid-hunt: no bar, no leave, no Xaman UI; applied silently between hunts
    if (!authRevokeDeferred) { authRevokeDeferred = { reason, at: Date.now() }; try { authLossRecord(authLossInfo(), { heldAt: Date.now() }); console.warn('[auth] sign-in ended during a seat/hunt: deferred until the hunt ends'); } catch (_) {} }
    return;
  }
  if (takeOverPending && Date.now() - takeOverPending < 6 * 60 * 1000) { authWatchStop(); return; }
  try { authLossRecord(authLossInfo(), { appliedAt: Date.now() }); } catch (_) {}
  try { markHubChosen(); } catch (_) {}
  authRevokedNow = true;
  authWatchStop();
  cloakHuntView(true);
  try { net.kicked = true; netClose(); } catch (_) {}   // non-final 'leave' (never final)
  WalletScope.clear();   // t2804: one owner for the unkeyed per-wallet state (resume key, home, paid seat, sign-in record)
  clearInterval(authPollT); dockWaitController?.stop(); dockWaitOn = false; dockWaitIdentity = ''; if ($('dockWaitBox')) $('dockWaitBox').style.display = 'none'; sectorFullUI?.reset();serverAnalytics?.reset(); faqUI.reset(); faqSignInIdentity = ''; AUTH = null; globalThis.SpaceHuntI18n.clearAuth();
  profileGen++; profile = Profile.emptyProfile(null); try { if ($('pfName')) $('pfName').value = ''; } catch (_) {}
  dropWalletMemory(null);
  try { hideMenus(); } catch (_) {}
  try { log('⏏ ' + (reason || globalThis.SpaceHuntI18n.t("m0100")), 'red'); } catch (_) {}
  try { authUi(globalThis.SpaceHuntI18n.t("m1398",{p0:(reason || globalThis.SpaceHuntI18n.t("m0100"))})); } catch (_) {}
  setTimeout(() => { pageNav('/', 'auth'); }, 300);
}
async function authSessionCheck() {
  sectorFullUI?.syncAuth();serverAnalytics?.syncAuth();
  if (!AUTH || !AUTH.address || authRevokedNow || qs.get('singleSession') === '0') return;
  const sessionAuth={...AUTH};
  try {
    const r = await fetch('/api/xaman-auth/session?address=' + encodeURIComponent(sessionAuth.address) + '&sid=' + encodeURIComponent(sessionAuth.sid || ''), { cache: 'no-store' });
    const j = r.ok ? await r.json() : null;
    if(AUTH?.address!==sessionAuth.address||AUTH?.sid!==sessionAuth.sid)return;
    if(j?.ok===true)AUTH.analyticsOnly=!!j.analyticsOnly;
    if (j && j.ok === false && !authAdoptStored()) authRevoked(authLostReason());   // t2714u: adopt a valid stored sign-in first   // t2619: 'expired' when the 24 h sign-in ran out (not 'another device')
  } catch (_) {}
}
setInterval(authSessionCheck, 2000);   // t1022u: 2 с (было 5) + SSE-пуш ниже
setTimeout(() => { try { mintSupplyWatch(); } catch (_) {} }, 0);   // t1118u: счётчик минта live для всех
document.addEventListener('visibilitychange', () => { if (!document.hidden) { authSessionCheck(); authWatch(); try { mintSupplyFetch(true); } catch (_) {} } });
for (const ev of ['focus', 'pageshow', 'online']) addEventListener(ev, () => { authSessionCheck(); authWatch(); });
// t1022u: SSE /api/xaman-auth/watch — пока в окне есть вход (хаб, меню, сектор, фон), сервер толкает revoked в момент нового SignIn на другом устройстве
var authES = null, authESKey = "";
function authWatch() {
  if (!AUTH || !AUTH.address || authRevokedNow || qs.get('singleSession') === '0' || typeof EventSource !== 'function') return;
  const key = AUTH.address + '|' + (AUTH.sid || '');
  if (authES && authESKey === key && authES.readyState !== 2) return;
  authWatchStop(); authESKey = key;
  try {
    authES = new EventSource('/api/xaman-auth/watch?address=' + encodeURIComponent(AUTH.address) + '&sid=' + encodeURIComponent(AUTH.sid || ''));
    authES.addEventListener('revoked', () => { if(authESKey!==key)return;authWatchStop(); if (AUTH && (AUTH.address + '|' + (AUTH.sid || '')) === key) authRevoked(authLostReason()); });
    authES.onerror = () => { if(authESKey!==key)return;   // t1047u: CLOSED — сами открываем снова (фон/прокси убили канал); CONNECTING — нативный retry
      authSessionCheck();
      if (authES && authES.readyState === 2) { authWatchStop(); setTimeout(authWatch, 500); }
    };
  } catch (_) {}
}
function authWatchStop() { try { authES && authES.close(); } catch (_) {} authES = null; authESKey = ''; }
function endAuthSession() {
  cloakHuntView(true);   // t1043u: первым — до hideMenus/netClose, иначе кадр охоты
  clearInterval(authPollT); authWatchStop();
  try { if (AUTH && AUTH.address && AUTH.sid) fetch('/api/xaman-auth/end?address=' + encodeURIComponent(AUTH.address) + '&sid=' + encodeURIComponent(AUTH.sid) + '&cid=' + encodeURIComponent(CLIENT_ID || ''), { method: 'POST', cache: 'no-store', keepalive: true }).catch(() => {}); } catch (_) {}   // t1028u
  sectorFullUI?.reset();serverAnalytics?.reset(); faqUI.reset(); faqSignInIdentity = ''; AUTH = null; globalThis.SpaceHuntI18n.clearAuth();
  WalletScope.clear();   // t1087u/t2804: nothing of the previous wallet stays (sign-in record, home, resume key, paid seat)
  profileGen++; profile = Profile.emptyProfile(null); try { if ($('pfName')) $('pfName').value = ''; } catch (_) {}   // t1115u: имя прошлого входа не оставлять
  dropWalletMemory(null);
  try { net.kicked = true; sendExplicitLeave(); netClose({ silent: true }); } catch (_) {}   // t2515: explicit exit may be final; do not double-send leave
  try { if (S) { S.started = false; S.ended = true; } } catch (_) {}   // t1021u: hud/inhunt не рисуют охоту
  authUi(globalThis.SpaceHuntI18n.t("m0087"));   // t1020u+t1021u: cloak+auth до любого кадра с кораблём
  log(globalThis.SpaceHuntI18n.t("m0103"), 'gold');
  requireXamanAuth().then(() => { afterAuth(); });
}
// нет ворона у вошедшего аккаунта (и билеты живые) → «Игрок» / «оплатить билет» погашены, без подсветки
// t2497 v7: node session window (t2400c5f2b4c: /api/hunt-room cluster.sellable / window / windowReason). Missing fields (c5f2) = sellable.
// t2714u: SALE_WIN removed - sales verdict = FLOW (cluster.gate -> CLOSED / NO_LEADER, cluster.window.sellable -> closed ticket mode)
const isPsMode = () => (typeof PS_MODE !== 'undefined' && PS_MODE) ? PS_MODE.isEnabled() : (!!(globalThis.__shPersistent && globalThis.__shPersistent.enabled === true) || !!(typeof PS_CLIENT !== 'undefined' && PS_CLIENT && PS_CLIENT.state && PS_CLIENT.state.active));
function saleWindowText() {
  const I = globalThis.SpaceHuntI18n;
  if (isPsMode()) {
    const ps = globalThis.__shPersistent || {};
    const gc = ps.gate && ps.gate.code;
    if (gc === 'no-quorum') return I.t('ticket.gate.no-quorum');
    if (ps.quorumOk === false) return I.t('cluster.note.leaderDown');
    return I.t('sales.windowClosed');
  }
  return FLOW.phase === FPH.NO_LEADER ? I.t('cluster.note.leaderDown') : I.t('sales.windowClosed');
}
setInterval(() => { try { const w = document.getElementById('huntWait'), tb = $('ticketBox'); if (!document.hidden && !isPsMode() && ((w && w.classList.contains('on')) || (tb && tb.style.display === 'flex'))) fetchRoomInfo().catch(() => {}); } catch (_) {} }, 5000);   // window state while the block / ticket window is up (hub poll sleeps in-session)
const flowSalesShut = () => {
  if (isPsMode()) {
    const ps = globalThis.__shPersistent;
    return !!(ps && (ps.quorumOk === false || !ps.salesSid));
  }
  return flowOn() && (FLOW.phase === FPH.CLOSED || FLOW.phase === FPH.NO_LEADER || (!FLOW.sellable && FLOW.phase === FPH.SALE));
};
const salesPaused = () => !!globalThis.__shSalesPaused || flowSalesShut();   // t2026: paid hunts paused (server flag via /api/maintenance); t2497 v7: or the node says not sellable
function syncPsModalCopy() {
  if (!isPsMode()) return;
  try {
    const I = globalThis.SpaceHuntI18n;
    const rb = $('roleBox');
    if (rb) {
      const sub = rb.querySelector('.sub, p');
      if (sub) sub.textContent = I.t('ps.roleSub');
      const hd = $('roleHunter') && $('roleHunter').querySelector('.desc, small, span:last-child');
      if (hd) hd.textContent = I.t('ps.roleHunterDesc');
    }
  } catch (_) {}
}
addEventListener('spacehunt-sales', () => { try { applyTicketGate(); } catch (_) {} });   // t2026
addEventListener('spacehunt-persistent', () => { try { syncPsModalCopy(); applyTicketGate(); } catch (_) {} });
function applyTicketGate() {
  const sp = salesPaused(), g = ticketGated() || sp, gm = sp ? (flowSalesShut() && !globalThis.__shSalesPaused ? saleWindowText() : globalThis.SpaceHuntI18n.t('sales.paused')) : GATE_RU;   // t2026; t2497 v7 window reason
  const rh = $('roleHunter'); if (rh) { rh.disabled = g; rh.classList.toggle('gated', g); rh.title = g ? gm : ''; }
  const sb = $('startBtn'); if (sb) { const off = g && ROLE !== 'spectator'; sb.disabled = off; sb.classList.toggle('gated', off); sb.title = off ? gm : ''; }
  const pn = $('payNext'); if (pn && g) pn.style.display = 'none';
  for (const e of document.querySelectorAll('.gateNote')) {
    e.textContent = sp ? gm : g ? globalThis.SpaceHuntI18n.t("m1399",{p0:(GATE_RU),p1:(AUTH ? ' (' + C.short(AUTH.address) + ')' : '')}) : '';   // t2026
    e.style.display = g ? '' : 'none';
  }
  try { if (g && !sp) ravenGateUI.maybeOpen(AUTH && AUTH.address && (AUTH.address + '|' + (AUTH.sid || '')));   /* t1451u: once per sign-in (address|sid) */ else ravenGateUI.hide(); } catch (_) {}   // t1450u
  const ri = $('roleInfo'); if (ri) ri.style.display = ticketGated() ? 'none' : '';   // t2330: hide "Player ticket 10 XAH" when Player is disabled for a non-raven
}
function startBtnText() {
  const b = $('startBtn'); if (!b) return;
  setIco(b, ROLE === 'spectator' ? globalThis.SpaceHuntI18n.t("m0105") : (ticketsLive ? globalThis.SpaceHuntI18n.t("m0106") : globalThis.SpaceHuntI18n.t("m0107")));
  applyTicketGate();
}
// t704u: экран «Начать» убран с пути: хаб → Играть → роль → (билет). Цена билета — подсказкой прямо в выборе роли.
function roleInfoText(info) {
  const e = $('roleInfo'); if (!e) return;
  e.innerHTML = icons(info && info.live ? (globalThis.SpaceHuntI18n.ht("m0108",{p0:(info.price)})+" ")+"<b>"+(info.price)+" XAH</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0109",{p0:(info.price)})) : globalThis.SpaceHuntI18n.t("m0110"));
}
roleInfoText(null);
function showStartModal() { $('roleBox').style.display = 'none'; startBtnText(); $('start').style.display = 'flex'; }
function showRoleModal() { $('start').style.display = 'none'; syncPsModalCopy(); applyTicketGate(); $('roleBox').style.display = 'flex'; }
function pickRole(r) {
  if (r !== 'spectator' && salesPaused()) { applyTicketGate(); return; }   // t2026: paid hunts paused — Player stays off
  if (r !== 'spectator' && ticketGated()) { applyTicketGate(); try { ravenGateUI.open(); } catch (_) {} return; }   // нет ворона — «Игрок» недоступен
  clearHubChosen();   // t1378u: сам выбрал роль — флаг «ушёл в хаб» снят
  ROLE = r === 'spectator' ? 'spectator' : 'hunter';
  $('roleBox').style.display = 'none';
  // t973u: сразу тёмный оверлей билета — иначе на время fetchRoomClock просвечивает 3D-сектор и слышен мир
  if (ROLE === 'hunter' && !localHuntAllowed()) {   // t1869u: ticket cover even if /api/tickets has not returned yet
    showTicketPending(globalThis.SpaceHuntI18n.t("m0111"));
    try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
    precheckHunt();
    return;
  }
  startSession();   // t704u: без промежуточного «Начать» — игроку сразу билет, наблюдателю сразу сектор
}
// t737u: перед покупкой билета — фаза сектора с сервера (/api/hunt-room, только чтение). Охота уже идёт → окно «до конца сессии»
// + «Перейти в режим зрителя», билет в эту сессию не продаём. Лобби/проверка/пусто → обычный вход (окно билета с таймером до старта).
let ticketClk = null;   // { phase, left, at } — часы сектора до входа (S.clock ещё нет)
// t1331u H1/H3: сервер отвечает про СВОЁ место только по живой сессии Xaman (адрес + x-hunt-sid), чужие места не раскрывает
async function fetchRoomInfo() {
  let info = null;
  const rk = resumeKeyGet(), a = AUTH && AUTH.address, sid = AUTH && AUTH.sid;
  const q = []; if (rk) q.push('resume=' + encodeURIComponent(rk)); if (a && sid) q.push('address=' + encodeURIComponent(a));
  try { const ac = new AbortController(), to = setTimeout(() => ac.abort(), 2500); const r = await fetch('/api/hunt-room' + (q.length ? '?' + q.join('&') : ''), { cache: 'no-store', signal: ac.signal, headers: a && sid ? { 'x-hunt-sid': sid } : {} }); clearTimeout(to); if (r.ok) info = await r.json(); } catch (_) {}
  if (info) try { applyTicketGate(); } catch (_) {}   // t2714u: flow already ingested the room (fetch tap)
  return info;
}
// t1403u: after session end the server has no world for ~2 min (payouts, then a new idle map) and /api/hunt-room carries no stats;
// the live start can also omit bank (unknown). Then the badge showed «—» (a bar) and later swapped without counting. Now the last
// value is held and the badge counts to the next real value (t1362 animation). «—» only if nothing real arrives for 10 min.
var bankHoldAt = 0;   // var: renderStats may run before this line is evaluated
var BANK_HOLD_MS = 10 * 60 * 1000;
function feedBankBadge(st) {
  const finite = v => v != null && Number.isFinite(Number(v));
  if (st && typeof st === 'object' && (finite(st.placed) || finite(st.nextHunt) || finite(st.bank))) { bankHoldAt = 0; setBankBadge(st); return; }
  const t = performance.now(); if (!bankHoldAt) bankHoldAt = t;
  if (t - bankHoldAt > BANK_HOLD_MS) setBankBadge(null);
}
async function fetchPsInfo() {   // t3050: what the node itself says about the persistent sector and my seat (same value the cluster bridge keeps while a socket is open); the hub has no bridge, so a refreshed tab learned nothing
  try { const r = await fetch('/api/persistent', { cache: 'no-store' }); const j = r.ok ? await r.json() : null; globalThis.__shPersistent = j && j.enabled === true ? j : null; } catch (_) {}   // network error: stays as it was (unknown)
}
async function fetchRoomClock() {
  const [info] = await Promise.all([fetchRoomInfo(), fetchPsInfo()]);
  if (info) feedBankBadge(info.stats);
  ticketClk = info ? { phase: info.phase || null, hunt: fSid(info.session) || null, session: info.session || null, stats: info.stats || null, resumable: !!info.resumable, paidHunter: !!info.paidHunter, paidSeat: !!info.paidSeat, lobbyOpen: !!info.lobbyOpen, at: performance.now() } : null;   // t2714u: room facts only; the clock lives in FLOW
  return ticketClk;
}
// t1378u: оплаченный охотник не остаётся на фоне хаба. Сервер (/api/hunt-room по address + x-hunt-sid) говорит «место твоё» →
// клиент сам входит в сектор (enterPaidSeat), без «обнови страницу». Не тянем назад того, кто сам ушёл в хаб; зрителя без билета не трогаем.
const HUB_CHOSEN_KEY = 'hunt.hubChosen', HUB_CHOSEN_TTL = 45 * 60 * 1000;
let paidEnterBusy = false, paidEnterAt = 0;
function markHubChosen() {
  const ps = typeof isPsMode === 'function' ? isPsMode() : !!(globalThis.__shPersistent && globalThis.__shPersistent.enabled);
  const v = { session: (net && net.session) || (ticketClk && ticketClk.session) || null, ps, at: Date.now() };
  try { sessionStorage.setItem(HUB_CHOSEN_KEY, JSON.stringify(v)); } catch (_) {}
}
function clearHubChosen() { try { sessionStorage.removeItem(HUB_CHOSEN_KEY); } catch (_) {} }
function hubChosenFor(session) {
  let v = null; try { v = JSON.parse(sessionStorage.getItem(HUB_CHOSEN_KEY) || 'null'); } catch (_) {}
  if (!v || !(Date.now() - (+v.at || 0) < HUB_CHOSEN_TTL)) return false;
  const ps = typeof isPsMode === 'function' ? isPsMode() : !!(globalThis.__shPersistent && globalThis.__shPersistent.enabled);
  if (v.ps && ps) return true;   // t3053: persistent-mode hub choice survives FLOW.sid advancing
  return !v.session || !session || sessSame(v.session, session);   // t2631
}
// сокет сектора ещё жив (сервер держит нас охотником), а клиент вне сессии — по нашему билету этой сессии
function paidLiveSocket(ck) {
  try { return !!(net.ws && net.ws.readyState <= 1 && net.session && (!ck || !ck.session || ck.session === net.session) && ticketAdmissionMatches('ticket', net.session)); } catch (_) { return false; }
}
// t3047: persistent sector: the node itself lists the seat (/api/persistent players, kept fresh by the cluster bridge). A refreshed tab has no flow seat (the hunt-room
//   of a persistent sector shows no paid seats), so this is the resume proof for «my ship is in the sector».
function psMyRow() {   // t3051: my own row in the node's /api/persistent players (play / extract), else null
  try {
    const ps = globalThis.__shPersistent, me = typeof MY === 'function' ? MY() : '';
    return (ps && ps.enabled === true && me && Array.isArray(ps.players) && ps.players.find(p => p && p.address === me && (p.state === 'play' || p.state === 'extract'))) || null;
  } catch (_) { return null; }
}
function psSeatListed() { return !!psMyRow(); }
var psResumeSince = 0;   // t3050: stamp of a persistent entry that still waits for its ps-welcome
function psLatchOk() { return !isPsMode() && !(globalThis.SH_CLUSTER && globalThis.__shPersistent === undefined); }   // t3050: the local paid-seat latch (flow seat / hunt-room) counts only when the node says there is NO persistent sector; unknown yet = wait
function psDropLatch() {   // t3050: ps-exit / reset / leave: no stale resume flag or dead flow seat survives in this tab
  psResumeSince = 0; S.psMax = 0;   // t3051: the node's max hp ends with the seat
  try { sessionStorage.removeItem('hunt.resuming'); sessionStorage.removeItem('sh.flowSeat.v1'); } catch (_) {}
  try { FLOW.seat.left = true; } catch (_) {}
}
function paidSeatFromRoom() {   // t2714u: the flow decides (paid pending seat or joined seat of THIS sid, never a finished sid); t3047: or the persistent sector lists my seat
  return psSeatListed() || psLatchOk() && FLOW.paidHere() && (FLOW.phase === FPH.LOBBY || FLOW.phase === FPH.VERIFY || FLOW.phase === FPH.HUNT || FLOW.phase === FPH.SALE) && !FLOW.isFinished(FLOW.sid);
}
const paidUiBusy = () => ['authBox', 'takeOverBox', 'summary', 'mintBox', 'mintReveal'].some(id => { const e = $(id); return !!e && e.style.display !== 'none' && e.style.display !== ''; });
// true — вошли охотником. ck — ответ fetchRoomClock (или null → спросим сами).
async function autoEnterPaidSeat(why, ck, opts = {}) {   // t2714u: a paid seat of the CURRENT sid enters by itself (reload with the key, hub, results); a finished sid never
  if (paidEnterBusy || (S.started && !S.ended)) return false;
  if (!AUTH || !AUTH.address || AUTH.analyticsOnly || !AUTH.hasRaven) return false;
  if (qs.get('solo') === '1' || net.updateRequired || takeOverPending) return false;
  if (!opts.loadingOk && document.body.classList.contains('loading')) return false;
  if (paidUiBusy()) return false;
  if (!paidSeatFromRoom()) return false;
  if (why !== 'manual' && hubChosenFor('S' + FLOW.sid)) return false;   // the player went to the menu from this sid: Play resumes, nothing pulls him back
  if (ticketGated()) return false;
  paidEnterBusy = true;
  try {
    if (net.ws) { const w = net.ws; net.ws = null; net.ok = false; try { w.close(); } catch (_) {} }
    try { applyAuthHome(AUTH); } catch (_) {}
    enterPaidSeat(psSeatListed() || FLOW.phase === FPH.HUNT ? 'new-hunt' : 'lobby');
    try { console.info('[t2714u] paid-enter', why, FLOW.phase, FLOW.sid); } catch (_) {}
    return !!(S.started && !S.ended);
  } finally { paidEnterBusy = false; }
}
async function precheckHunt() {
  const ck = await fetchRoomClock();
  if (ROLE !== 'hunter' || (S.started && !S.ended)) return;   // пока ждали ответ — передумал / уже вошёл
  if (ck && (psSeatListed() || psLatchOk() && ((ck.phase === 'hunt' || ck.phase === 'extract') && (ck.resumable || ck.paidHunter || paidLatch(ck.session))) || ((ck.phase === 'lobby' || ck.phase === 'verify') && (ck.paidSeat || paidLatch(ck.session))))) {   // t1378u: оплаченное место лобби — тоже вход охотником без окна оплаты   // t833u: обрыв / закрыл вкладку — билет этой сессии твой, возврат охотником; t1331u H1: оплатил, но не входил (перезагрузка после Xaman) — тоже охотник
    try { sessionStorage.setItem('hunt.resuming', '1'); } catch (_) {}
    hideTicket();   // t973u: возврат охотником — окно оплаты не нужно
    log(globalThis.SpaceHuntI18n.t("m0112"), 'grn'); startSession(); return;
  }
  if (ck && (ck.phase === 'hunt' || ck.phase === 'extract')) { showSessionLive(); return; }
  startSession();
}
$('roleSpectator').onclick = () => pickRole('spectator');
$('roleHunter').onclick = () => pickRole('hunter');
$('roleBack') && ($('roleBack').onclick = () => { if (!net.locked) showRoleModal(); });
// ---------- главное меню: Новая игра / Звук / Статистика ----------
// Локальный учёт этого браузера (не из леджера): игры, собрано в трюм, выгружено, потеряно в банк — по адресу ворона.
function lifeKey(a) { return 'hunt.life.' + (a || (HOME && HOME.address) || '?'); }
function lifeGet(a) { try { return Object.assign({ games: 0, looted: 0, unloaded: 0, lost: 0 }, JSON.parse(localStorage.getItem(lifeKey(a)) || '{}')); } catch (_) { return { games: 0, looted: 0, unloaded: 0, lost: 0 }; } }
function lifeAdd(k, n) { if (!n || !HOME) return; try { const v = lifeGet(); v[k] = (v[k] || 0) + n; v.at = Date.now(); localStorage.setItem(lifeKey(), JSON.stringify(v)); } catch (_) {} }
function lifeNoteLost(n) {   // t1641u: count hold→bank once per session (online death, dock leave, timeout)
  n = Math.max(0, Math.floor(+n || 0)); if (!n) return;
  const sess = (net && net.session) || '';
  if (lifeNoteLost._sess === sess) {
    const prev = lifeNoteLost._n || 0; if (n <= prev) return;
    lifeAdd('lost', n - prev); lifeNoteLost._n = n; return;
  }
  lifeNoteLost._sess = sess; lifeNoteLost._n = n; lifeAdd('lost', n);
}
function hideMenus() { sectorFullUI?.hide();serverAnalytics?.hide(); for (const id of ['mainMenu', 'soundBox', 'statsBox', 'profileBox', 'leaveBox']) { const e = $(id); if (e) e.style.display = 'none'; } }
function showMenu(id) { hideMenus(); const e = $(id); if (e) e.style.display = 'flex'; }
// t784u: карточка корпуса в хабе: NFT → карта (sm webp → полная png → thumb), без NFT → thumb 00 + подпись
function mmHullCard() {
  const img = $('mmCardImg'), base = $('mmCardBase'); if (!img) return;
  const nn = nftDef ? String(nftDef.id).padStart(2, '0') : '00', thumb = `../nft-ships/thumbs/${nn}.jpg`;
  const chain = nftDef ? [`../nft-ships/cards/sm/${nn}.webp`, `../nft-ships/cards/nft-card-${nn}-${NFT.slugOf(nftDef)}.png`, thumb] : [thumb];
  if (img.dataset.k === nn) return; img.dataset.k = nn;
  let i = 0; img.onerror = () => { if (++i < chain.length) img.src = chain[i]; else img.onerror = null; };
  img.src = chain[0]; img.alt = nftDef ? nftDef.name : NFT.BASE_SHIP.name;   // t1323: no catalog id for players
  if (base) base.hidden = !!nftDef;
  const c = $('mmCard'); if (c) c.title = nftDef ? (globalThis.SpaceHuntI18n.t("m1413",{p0:(nftDef.name)})) : (globalThis.SpaceHuntI18n.t("m1401",{p0:(NFT.BASE_SHIP.name)}));
}
// t844u: «Как играть» — окно управления; кнопка под «Играть» и F1; скролл как у корпусов
function updKeysFade() {
  const g = $('kScroll'), w = $('kWrap'); if (!g || !w) return;
  const top = g.scrollTop, can = g.scrollHeight - g.clientHeight > 2;
  const atT = !can || top <= 2, atB = !can || top + g.clientHeight >= g.scrollHeight - 2;
  g.classList.toggle('fT', !atT); g.classList.toggle('fB', !atB);
  w.classList.toggle('up', !atT); w.classList.toggle('dn', !atB);
}
function keysScrollInit() {
  const g = $('kScroll'); if (!g || g._fade) return; g._fade = 1;
  g.addEventListener('scroll', updKeysFade, { passive: true });
  window.addEventListener('resize', updKeysFade);
  const page = d => g.scrollBy({ top: d * Math.max(80, g.clientHeight * 0.8), behavior: 'smooth' });
  $('kMoreUp').onclick = () => page(-1); $('kMoreDn').onclick = () => page(1);
  g.addEventListener('keydown', e => {
    if (e.target !== g) return;
    const k = e.key, h = g.clientHeight;
    const d = k === 'ArrowDown' ? 60 : k === 'ArrowUp' ? -60 : k === 'PageDown' || k === ' ' ? h * 0.85 : k === 'PageUp' ? -h * 0.85 : k === 'Home' ? -1e6 : k === 'End' ? 1e6 : 0;
    if (d) { e.preventDefault(); e.stopPropagation(); g.scrollBy({ top: d, behavior: Math.abs(d) > 1e5 ? 'auto' : 'smooth' }); }
  });
  // колесо работает и при захвате мыши в охоте (pointer lock): пока окно открыто — листаем его
  window.addEventListener('wheel', e => { if (document.body.classList.contains('showKeys') && !g.contains(e.target)) g.scrollBy({ top: e.deltaY }); }, { passive: true });
  let y0 = 0, s0 = 0, on = false, moved = false;
  g.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0) return; on = true; moved = false; y0 = e.clientY; s0 = g.scrollTop; });
  window.addEventListener('pointermove', e => { if (!on) return; const dy = e.clientY - y0; if (!moved && Math.abs(dy) > 6) { moved = true; g.classList.add('drag'); } if (moved) g.scrollTop = s0 - dy; });
  window.addEventListener('pointerup', () => { on = false; g.classList.remove('drag'); });
}
function toggleKeys(on) {
  const show = on === undefined ? !document.body.classList.contains('showKeys') : !!on;
  document.body.classList.toggle('showKeys', show);
  if (show) { keysScrollInit(); const g = $('kScroll'); if (g) g.scrollTop = 0; requestAnimationFrame(updKeysFade); }
}
$('mmHelp') && ($('mmHelp').onclick = () => toggleKeys(true));
$('kClose') && ($('kClose').onclick = () => toggleKeys(false));
// t1024u: передний слой «Как играть» — клики/тапы мимо него не доходят до кнопок под ним (меню, «Завершить сессию Xaman», HUD)
for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'contextmenu']) window.addEventListener(ev, e => {
  if (!document.body.classList.contains('showKeys')) return;
  const k = $('keys'); if (k && e.target instanceof Node && k.contains(e.target)) return;
  e.stopPropagation(); if (e.cancelable && ev !== 'touchstart') e.preventDefault();
}, { capture: true, passive: false });
function showMainMenu() {
  try { const sum = $('summary'); if (sum) sum.style.display = 'none'; } catch (_) {}
  try { refreshVersionBadge(); } catch (_) {}

  refreshMintReadiness();
  sectorFullUI?.syncAuth();serverAnalytics?.syncAuth();
  document.body.classList.remove('showKeys');
  if (!S.started) { $('start').style.display = 'none'; $('roleBox').style.display = 'none'; }
  const inGame = S.started && !S.ended;
  $('mmNew').style.display = inGame ? 'none' : '';
  $('mmResume').style.display = inGame ? '' : 'none';
  setIco($('mmResume'), inGame && S.dead ? globalThis.SpaceHuntI18n.t("m0115") : globalThis.SpaceHuntI18n.t("m0116"));   // t707u: после онлайн-гибели — зритель
  { const lb = $('mmLobby'), spec = inGame && (ROLE === 'spectator' || S.dead); if (lb) { lb.style.display = inGame ? '' : 'none';   // t846u: зритель — в лобби; t859u: живой охотник — «Выйти в лобби» с подтверждением
    const label = lb.querySelector("[data-i18n]");
    if (label) { label.dataset.i18n = spec ? "m0117" : "m0118"; label.textContent = " " + globalThis.SpaceHuntI18n.t(label.dataset.i18n); }
    lb.dataset.i18nTitle = spec ? "m0119" : "m0120";
    lb.title = globalThis.SpaceHuntI18n.t(lb.dataset.i18nTitle); } }
  hideLeaveConfirm();
  // t1087u: Пилот/Ворон из AUTH, не из stale HOME (DEFAULT_HOME=MAG)
  if ($('mmPilot')) {
    const ownHome = AUTH && AUTH.address && HOME && HOME.address === AUTH.address;
    $('mmPilot').textContent = AUTH && AUTH.address ? pilotLabel(AUTH.address) : '—';   // t2655: dock name wins   // t1115u: не подставлять имя ворона со стримапа
  }
  $('mmRaven').textContent = (() => {
    if (AUTH && AUTH.address) {
      if (!AUTH.hasRaven) return globalThis.SpaceHuntI18n.t("m1402",{p0:(C.short(AUTH.address))});
      if (HOME && HOME.address === AUTH.address) return nm(HOME);
      return globalThis.SpaceHuntI18n.t("m1403",{p0:(C.short(AUTH.address))});
    }
    return ticketsLive && (!net.me || S.guest) && !localStorage.getItem('hunt.home') ? globalThis.SpaceHuntI18n.t("m0123") : nm(HOME);
  })();
  applyTicketGate();
  if ($('mmShipName')) $('mmShipName').textContent = nftDef ? nftDef.name : NFT.BASE_SHIP.name;   // t1323: name only
  mmHullCard();   // t784u: корпус — карточкой
  const endBtn = $('mmEndSession'); if (endBtn) endBtn.style.display = AUTH && AUTH.address ? '' : 'none';
  // t738u: пауза в охоте — без «Корпус», «Forge hull» (было «Сминтить корпус»), «Профиль» (смена корпуса/минт/профиль — только в хабе вне охоты)
  // t747u: mmMint навсегда скрыт в хабе (минт — из профиля)
  for (const id of ['mmHull', 'mmProfile']) { const e = $(id); if (e) e.style.display = inGame ? 'none' : ''; }
  if(AUTH?.analyticsOnly)for(const id of ['mmNew','mmResume','mmHull']){const e=$(id);if(e){e.disabled=true;e.title=globalThis.SpaceHuntI18n.t("m0124");}}
  { const e = $('mmMint'); if (e) e.style.display = 'none'; }
  { const pr = $('mmProfile'), sep = pr && pr.nextElementSibling; if (sep && sep.tagName === 'SPAN') sep.style.display = inGame ? 'none' : ''; }
  $('menuSub').textContent = inGame ? (S.dead ? globalThis.SpaceHuntI18n.t("m0125") : globalThis.SpaceHuntI18n.t("m0126")) : globalThis.SpaceHuntI18n.t("m0127");
  try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); }; } catch (_) {}
  showMenu('mainMenu');
  if (document.body.classList.contains('authcloak')) {   // t1021u: с auth → хаб: сначала фон, потом снять cloak
    try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
    cloakHuntView(false);
  }
  try { syncScreen(); } catch (_) {}   // t1869u: lobby never keeps leftover hunt touch/HUD
}
function menuBack() { showMainMenu(); }
$('mmNew').onclick = () => { clearHubChosen(); hideMenus(); showRoleModal(); };   // t704u: «Играть» → роль (профиль не обязателен — ник/корпус запомнены)
$('mmResume').onclick = () => { hideMenus(); try { seatGateTick(true); } catch (_) {} };   // t2631: resume re-checks the node seat at once
$('mmLobby') && ($('mmLobby').onclick = () => { if (S.started && !S.ended && ROLE !== 'spectator' && !S.dead) { showLeaveConfirm(); return; } exitToMainMenu(); });   // t846u: зритель покидает охоту → хаб, без перезагрузки и SignIn
// t859u: живой охотник — «Выйти в лобби» → окно подтверждения (стекло хаба). Да — тот же выход, что у зрителя (leave → сервер: трюм → банк, баланс → выплата в конце сессии).
function leaveConfirmOpen() { const b = $('leaveBox'); return !!(b && b.style.display === 'flex'); }
function hideLeaveConfirm() { const b = $('leaveBox'); if (b) b.style.display = 'none'; }
function showLeaveConfirm() {
  const b = $('leaveBox'); if (!b) { if (confirm(globalThis.SpaceHuntI18n.t("m0128"))) exitToMainMenu(); return; }
  const online = net.ok && net.ws && net.ws.readyState === 1, cg = S.cargo | 0, bal = S.balance | 0;
  $('leaveTxt').innerHTML = online
    ? globalThis.SpaceHuntI18n.t("m0129",{p0:(cg > 0 ? (" "+globalThis.SpaceHuntI18n.ht("m1404",{p0:(cg)})+" ")+"<b class=\"gold\">◉"+(cg)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m1405",{p0:(cg)})) : ''),p1:(bal > 0 ? (" "+globalThis.SpaceHuntI18n.ht("m1406",{p0:(bal)})+" ")+"<b class=\"gold\">◉"+(bal)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m1407",{p0:(bal)})) : '')})
    : globalThis.SpaceHuntI18n.t("m0130",{p0:(cg > 0 ? (globalThis.SpaceHuntI18n.ht("m1408",{p0:(cg)})+" ")+"<b class=\"gold\">◉"+(cg)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m1409",{p0:(cg)})) : '')});
  b.style.display = 'flex'; setTimeout(() => { try { $('leaveNo').focus(); } catch (_) {} }, 0);
}
$('leaveNo') && ($('leaveNo').onclick = () => hideLeaveConfirm());
$('leaveYes') && ($('leaveYes').onclick = () => { hideLeaveConfirm(); if (huntExitLive()) huntExitFinal('menu'); else exitToMainMenu(); });   // t2714u: the hunt menu's exit = explicit final exit
$('leaveBox') && $('leaveBox').addEventListener('click', e => { if (e.target === $('leaveBox')) hideLeaveConfirm(); });
$('mmSound').onclick = () => { renderSound(); showMenu('soundBox'); };
$('mmTouch') && ($('mmTouch').onclick = e => { cycleTouchPref(); try { e.currentTarget.blur(); } catch (_) {} });   // t1169u: blur — W/Space дальше не жмут кнопку
$('mmStats').onclick = () => openStats();
for (const b of document.querySelectorAll('#soundBox [data-back], #statsBox [data-back], #profileBox [data-back]')) b.onclick = menuBack;
// ---------- профиль игрока: имя в игре + выбор корпуса из «своих» NFT ----------
// Владение — getOwnedShipIds (ledger) + MAG all-hulls по AUTH.address. ?nftShip= сильнее профиля на эту загрузку.
function profAcct() { return (AUTH && AUTH.address) || net.me || (() => { try { return localStorage.getItem('hunt.home') || null; } catch (_) { return null; } })(); }   // t1087u: AUTH раньше hunt.home
function myNick() { try { const a = AUTH && AUTH.address, n = dockNameOf(a); if (n) return n; if (a && profile && profile.server && profile.name && (!profile.account || profile.account === a)) return profile.name; } catch (_) {} return ''; }   // t2655 variant A: never a local unconfirmed nick
// t2655: the signed-in wallet's display name everywhere it is shown to the player: 1) dock name of this wallet (/api/dock-names = the node
//   player registry, snapshot as fallback); 2) captain dock label; 3) a SERVER-confirmed profile name of this wallet; 4) short address.
//   A local, unconfirmed name (localStorage hunt.profile.<r…> with server:false, e.g. an old typed nick) is never shown.
function pilotLabel(a) {
  if (!a) return '';
  const n = dockNameOf(a); if (n) return n;
  try { if (a === DOCK_CAPTAIN) return DOCK_CAPTAIN_LABEL; } catch (_) {}
  if (profile && profile.server && profile.name && (!profile.account || profile.account === a)) return profile.name;
  return C.short(a);
}
let owned = null;   // id корпусов аккаунта (null — ещё не загружено)
function equipOwnedShip(want) {   // t1889: only an owned hull, else Starter (Needlefly). Never a cached unowned ship.
  if (qs.has('nftShip')) return;
  if (owned == null) return;
  const id = want && owned.includes(want) ? want : 0;
  if (id) { if (!nftDef || nftDef.id !== id) applyNftShipSkin(id); }
  else if (nftDef) { log(globalThis.SpaceHuntI18n.t("m1410",{p0:(nftDef.name)}), 'dim'); applyNftShipSkin(0); }
}
async function refreshOwned() {
  const a = AUTH && AUTH.address || null;   // t1116u: только вошедший кошелёк (не hunt.home / spoof)
  let ids = [];
  try { ids = await getOwnedShipIds(a, { authAddress: a }); } catch (e) { console.warn('getOwnedShipIds', e); }
  if (a !== (AUTH && AUTH.address || null)) return owned;
  owned = ids;
  equipOwnedShip(profile && profile.ship);
  return owned;
}
async function fetchServerProfile(addr, sid, gen) {
  if (!addr || !sid) return null;
  try {
    const r = await fetch('/api/player-profile?address=' + encodeURIComponent(addr) + '&sid=' + encodeURIComponent(sid), { cache: 'no-store' });
    const j = r.ok ? await r.json() : null;
    if (gen !== profileGen) return null;   // смена аккаунта пока ждали
    if (!AUTH || AUTH.address !== addr) return null;
    if (!j || !j.ok || !j.profile) return null;
    return j.profile;
  } catch (_) { return null; }
}
async function pushServerProfile(addr, sid, patch, gen) {
  if (!addr || !sid) return { error: 'no-auth' };
  try {
    const r = await fetch('/api/player-profile', { method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify(Object.assign({ address: addr, sid }, patch)) });
    const j = await r.json().catch(() => null);
    if (gen !== profileGen || !AUTH || AUTH.address !== addr) return { error: 'stale' };
    if (!r.ok || !j || !j.ok) return { error: (j && j.error) || ('http-' + r.status) };
    return j;
  } catch (e) { return { error: String(e.message || e) }; }
}
function applyProfileData(addr, data) {
  if (!addr || !AUTH || AUTH.address !== addr) return;
  const name = data && data.name != null ? Profile.cleanName(data.name) : '';
  const ship = (data && data.ship != null) ? data.ship : (profile.ship != null ? profile.ship : null);
  profile = Profile.saveProfile(addr, { name, ship, server: true });
  equipOwnedShip(profile.ship);
  try { if ($('pfName') && $('profileBox') && $('profileBox').style.display === 'flex') $('pfName').value = profile.name || ''; } catch (_) {}
  try { if ($('mmPilot') && $('mainMenu') && $('mainMenu').style.display === 'flex') $('mmPilot').textContent = pilotLabel(addr); } catch (_) {}
  try { if (net && net.ok) sendState(true); } catch (_) {}
}
// t2804: in-memory wallet state. The equipped hull, the owned-hull list and the hull cache belong to ONE wallet (shipOwner); another wallet (or none) gets the base ship until its own list is read.
function dropWalletMemory(addr) {
  try { clearOwnedCache(); owned = null; } catch (_) {}
  if (nftDef && !qs.has('nftShip') && shipOwner !== (addr || null)) applyNftShipSkin(0);
}
function profileSwitch(addr, opts) {
  globalThis.SpaceHuntI18n.syncAuth(AUTH);   // t1115u: сразу очистить чужое имя, затем загрузить СВОЙ профиль с сервера
  opts = opts || {};
  const gen = ++profileGen;
  dropWalletMemory(addr);   // t1116u/t2804: the previous wallet's hull list AND equipped hull are not carried over
  // мгновенно сбросить UI/память — никакого flash имени предыдущего входа
  profile = Profile.emptyProfile(addr || null);
  try { if ($('pfName')) $('pfName').value = ''; } catch (_) {}
  try { if ($('mmPilot')) $('mmPilot').textContent = addr ? C.short(addr) : '—'; } catch (_) {}
  if (!addr) { refreshOwned(); return; }
  // локальный кэш только этого адреса (без _local) — корабль можно показать сразу; имя — только после сервера или если cache.server
  const cached = Profile.loadProfile(addr);
  if (cached.ship != null) {
    profile = { ...profile, ship: cached.ship, account: addr };
    equipOwnedShip(cached.ship);
  }
  if (cached.server && cached.name) {
    profile = Profile.saveProfile(addr, { name: cached.name, ship: profile.ship, server: true });
    try { if ($('mmPilot')) $('mmPilot').textContent = pilotLabel(addr); } catch (_) {}
  }
  refreshOwned(); try { if (net && net.ok) sendState(true); } catch (_) {}
  const sid = AUTH && AUTH.address === addr ? AUTH.sid : null;
  if (!sid) return;
  fetchServerProfile(addr, sid, gen).then(async srv => {
    if (gen !== profileGen || !AUTH || AUTH.address !== addr) return;
    if (srv) {
      // сервер пуст + есть локальный кэш ЭТОГО адреса (до t1115) → одноразовая миграция на сервер
      const leg = Profile.legacyLocalName(addr);
      if (!(srv.name) && leg) {
        const up = await pushServerProfile(addr, sid, { name: leg, ship: srv.ship != null ? srv.ship : (cached.ship != null ? cached.ship : null) }, gen);
        if (gen !== profileGen || !AUTH || AUTH.address !== addr) return;
        if (up && up.ok && up.profile) { applyProfileData(addr, up.profile); return; }
      }
      applyProfileData(addr, srv);
      return;
    }
    // нет ответа сервера — не тащим чужое; локальный server-cache уже учтён выше
  });
}
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function syncProfileCopy() {   // t2330: non-raven profile must not say "your raven"
  const no = !!(AUTH && AUTH.address && AUTH.hasRaven === false);
  const name = document.querySelector('#profileBox [data-i18n="m0706"]');
  const ships = document.querySelector('#profileBox [data-i18n="m0707"]');
  if (name) name.textContent = globalThis.SpaceHuntI18n.t(no ? 'profile.nameNonRaven' : 'm0706');
  if (ships) ships.textContent = globalThis.SpaceHuntI18n.t(no ? 'profile.shipsNonRaven' : 'm0707');
}
addEventListener('spacehunt-language', () => { try { syncProfileCopy(); } catch (_) {} });
async function openProfile() {
  showMenu('profileBox');
  refreshMintReadiness();
  globalThis.SpaceHuntI18n.syncAuth(AUTH);
  try { syncProfileCopy(); } catch (_) {}
  $('profileGameSettings').hidden=!!AUTH?.analyticsOnly;
  if(AUTH?.analyticsOnly){$('pfAcct').textContent=C.short(AUTH.address);return;}
  const a = AUTH && AUTH.address || null;   // t1115u: профиль только у вошедшего кошелька
  const gen = profileGen;
  $('pfAcct').textContent = a ? C.short(a) + (HOME && HOME.address === a && HOME.name ? " "+globalThis.SpaceHuntI18n.t("m1411",{p0:(HOME.name)}) : '') : globalThis.SpaceHuntI18n.t("m0133");
  $('pfName').value = (a && profile.account === a) ? (profile.name || '') : '';
  $('pfName').placeholder = globalThis.SpaceHuntI18n.t("m0134");   // t1115u: не подсказывать имя ворона со стримапа
  $('pfName').disabled = !a;
  $('pfNote').textContent = ownershipNote();
  $('pfShips').innerHTML = icons("<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0135"))+"</span>");
  if (a && AUTH && AUTH.sid) {
    const srv = await fetchServerProfile(a, AUTH.sid, gen);
    if (gen === profileGen && AUTH && AUTH.address === a && srv) applyProfileData(a, srv);
    if (gen === profileGen && AUTH && AUTH.address === a) $('pfName').value = profile.name || '';
  }
  await refreshOwned(); renderShipPicker();
  mintSupplyWatch();
  try { if (globalThis.SpaceHuntProfileAvatar) globalThis.SpaceHuntProfileAvatar.refresh(); } catch (_) {}
}
// билет оплачен и ждём старт в лобби/проверке — корпус зафиксирован на билет, выбор NFT неактивен
const shipLocked = () => S.started && !S.ended && (S.phase === 'lobby' || S.phase === 'verify') && (S.role === 'pending' || S.role === 'hunter');
// Доступ (капитан, 2026-10-30 + t1117u): ворон → вход; базовый Needlefly (id=0) всегда доступен;
// NFT-корпус (Issuer = хук минта) → выбор облика. Без NFT — NFT-карточки закрыты, база подсвечена и выбираема.
const MINT_URL = 'https://spacehunt.space/3d/';   // t1889: no testnet PWA issuer; mint is in-game
// t1321u: профиль — корпуса от обычных к легендарным (common→uncommon→rare→epic→legendary), внутри редкости — по id. Номера/каталог не меняются.
const PF_RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
function profileShipOrder(ships) {
  const rk = r => { const i = PF_RARITY_ORDER.indexOf(r); return i < 0 ? PF_RARITY_ORDER.length : i; };
  return ships.slice().sort((a, b) => (rk(a.rarity) - rk(b.rarity)) || (a.id - b.id));
}
function renderShipPicker() {
  const cur = nftDef ? nftDef.id : 0, own = owned || [], noNft = !own.length, lock = shipLocked();
  const cnt = getOwnedShipCounts();   // t752u: несколько NFT одной модели → бейдж ×N в углу карточки
  const card = (id, img, title, sub, color) => {
    const st = shipCardState({ shipLocked: lock, owned: own, cur, id });
    const n = id && st.ownedOk ? (cnt[id] || 0) : 0;
    const style = `--rc:${color}` + (st.dimmed ? ';opacity:.4;filter:grayscale(.8)' : '');
    return `<button type="button" class="${st.className}" data-ship="${id}"${st.disabled ? ' disabled' : ''} style="${style}">` +
    (n > 1 ? "<span class=\"pfCnt\" title=\""+(globalThis.SpaceHuntI18n.ht("m0136",{p0:(n),p1:(n)}))+"\">×"+(n)+"</span>" : '') +
    (img ? `<img src="${img}" alt="" loading="lazy">` : '<div class="noimg">🐦</div>') + `<b>${title}</b><small>${sub}</small></button>`;
  };
  const B = NFT.BASE_SHIP;
  let html = card(0, `../nft-ships/thumbs/00.jpg`, globalThis.SpaceHuntI18n.t("m0137",{p0:(escH(B.name))}), globalThis.SpaceHuntI18n.t("m0138",{p0:(escH(globalThis.SpaceHuntI18n.localizeText(B.rarity_info.label_ru))),p1:(B.armor),p2:(B.weapon),p3:(B.speed)}), B.rarity_info.frame);
  for (const ship of profileShipOrder(NFT.listShips())) {
    const r = NFT.CATALOG.rarity[ship.rarity] || {}, ok = own.includes(ship.id);
    html += card(ship.id, `../nft-ships/thumbs/${String(ship.id).padStart(2, '0')}.jpg`, `${escH(ship.name)}`, globalThis.SpaceHuntI18n.t("m0139",{p0:(escH(globalThis.SpaceHuntI18n.localizeText(r.label_ru || ship.rarity))),p1:(ship.armor),p2:(ship.weapon),p3:(ship.speed),p4:(ok ? '' : " "+globalThis.SpaceHuntI18n.t("m1412"))}), r.frame || '#2c3d62');
  }
  if (noNft && !lock) html = "<div class=\"dim\" style=\"grid-column:1/-1\">"+(globalThis.SpaceHuntI18n.ht("m0140"))+"</div>" + html;
  $('pfShips').innerHTML = icons(html);
  try { delete $('pfShips')._pfM; } catch (_) {}
  shipFadeInit(); requestAnimationFrame(updShipFade);
  const ban = shipPickerBanner({ shipLocked: lock, noNft });
  $('pfMsg').dataset.shipBanner=(ban.kind==='lobby'||ban.kind==='nft-hint')?'1':$('pfMsg').dataset.shipBanner||'';
  if (ban.kind === 'lobby') setIco($('pfMsg'), ban.text);
  else if (ban.kind === 'nft-hint') setIco($('pfMsg'), ban.text);
  else if ($('pfMsg').dataset.shipBanner==='1') $('pfMsg').textContent = '';
  for (const b of document.querySelectorAll('#pfShips [data-ship]')) b.onclick = () => {
    const id = +b.dataset.ship;
    const gate = canSelectShip({ shipLocked: lock, owned: own, id });
    if (!gate.ok) {
      if (gate.why === 'lobby-lock') setIco($('pfMsg'), globalThis.SpaceHuntI18n.t("m0141"));
      else if (gate.why === 'not-owned') setIco($('pfMsg'), globalThis.SpaceHuntI18n.t("m0142"));
      return;
    }
    if (S.started && !S.ended && S.phase !== 'lobby' && S.phase !== 'verify' && S.role === 'hunter') { $('pfMsg').textContent = globalThis.SpaceHuntI18n.t("m0143"); return; }
    applyNftShipSkin(id); const sa = AUTH && AUTH.address; if (sa) { profile = Profile.saveProfile(sa, { ship: id, server: !!profile.server }); const gen = profileGen; pushServerProfile(sa, AUTH.sid, { ship: id }, gen); } else profile = Profile.emptyProfile(null);
    $('pfMsg').textContent = (id ? globalThis.SpaceHuntI18n.t("m1413",{p0:(NFT.getShip(id).name)}) : globalThis.SpaceHuntI18n.t("m0145")) + (nftPendText() ? ' ' + nftPendText() : ''); renderShipPicker();   // t2801: + 'NFT hull applies from hunt #N' while the node would still run the base hull
  };
}


// t1117u+t1118u: «Выпущено X / Y» — CNT/NUM хука; live через SSE (общий бэкенд-поллер ~3 с)
let mintSupplyES = null, mintSupplyPoll = 0, mintSupplyLast = null;
function mintSupplyFmt(v) {
  const el = $('pfMintSupply'); if (!el) return;
  const p = applyMintSupplyDom(el, v);
  if (v && v.ok && v.minted != null && v.max != null) mintSupplyLast = v;
  return p;
}
async function mintSupplyFetch(fresh) {
  try {
    const r = await fetch('/api/ship-mint-supply' + (fresh ? '?fresh=1' : ''), { cache: 'no-store' });
    const j = await r.json().catch(() => null);
    mintSupplyFmt(j);
    return j;
  } catch (e) { mintSupplyFmt({ ok: false, error: String(e && e.message || e) }); return null; }
}
function mintSupplyStop() {
  if (mintSupplyES) { try { mintSupplyES.close(); } catch (_) {} mintSupplyES = null; }
  if (mintSupplyPoll) { clearInterval(mintSupplyPoll); mintSupplyPoll = 0; }
}
function mintSupplyWatch() {
  mintSupplyStop();
  mintSupplyFetch(false);
  if (typeof EventSource === 'function') {
    try {
      const es = new EventSource('/api/ship-mint-supply/watch');
      mintSupplyES = es;
      es.addEventListener('supply', ev => { try { mintSupplyFmt(JSON.parse(ev.data)); } catch (_) {} });
      es.onerror = () => { if (!mintSupplyPoll) mintSupplyPoll = setInterval(() => mintSupplyFetch(false), 5000); };
      es.onopen = () => { if (mintSupplyPoll) { clearInterval(mintSupplyPoll); mintSupplyPoll = 0; } };
      return;
    } catch (_) {}
  }
  mintSupplyPoll = setInterval(() => mintSupplyFetch(false), 5000);
}

// t714u: корпуса без нативного ползунка — затухание краёв + «ещё N ↓/↑»; колесо, тач, клавиши, перетаскивание мышью
// t1662u: do not read offsetTop of every card on each scroll event — that forced layout and made the grid stutter.
// Coalesce to one rAF, cache card tops, write fade/hint DOM only when the values change.
function pfShipMetrics(g) {
  const go = g.offsetTop, rows = [];
  for (const c of g.children) {
    if (!c.classList || !c.classList.contains('pfShip')) continue;
    rows.push({ t: c.offsetTop - go, h: c.offsetHeight });
  }
  g._pfM = rows;
  return rows;
}
function updShipFadeNow() {
  const g = $('pfShips'), w = $('pfShipsWrap'); if (!g || !w) return;
  const top = g.scrollTop, ch = g.clientHeight, sh = g.scrollHeight, bot = top + ch, can = sh - ch > 2;
  let rows = g._pfM;
  if (!rows) rows = pfShipMetrics(g);
  let up = 0, dn = 0;
  if (can) for (const r of rows) {
    const mid = r.t + r.h * 0.5;
    if (mid > bot) dn++; else if (mid < top) up++;
  }
  const atT = !can || top <= 2, atB = !can || bot >= sh - 2;
  g.classList.toggle('fT', !atT); g.classList.toggle('fB', !atB);
  w.classList.toggle('up', !atT); w.classList.toggle('dn', !atB);
  const upEl = $('pfMoreUp'), dnEl = $('pfMoreDn');
  const upTxt = up ? globalThis.SpaceHuntI18n.t("m0146",{p0:(up)}) : globalThis.SpaceHuntI18n.t("m0147");
  const dnTxt = dn ? globalThis.SpaceHuntI18n.t("m0148",{p0:(dn)}) : globalThis.SpaceHuntI18n.t("m0149");
  if (upEl && upEl.textContent !== upTxt) upEl.textContent = upTxt;
  if (dnEl && dnEl.textContent !== dnTxt) dnEl.textContent = dnTxt;
}
function updShipFade() {
  if (updShipFade._raf) return;
  updShipFade._raf = requestAnimationFrame(() => { updShipFade._raf = 0; updShipFadeNow(); });
}
function shipFadeInit() {
  const g = $('pfShips'); if (!g || g._fade) return; g._fade = 1;
  const relayout = () => { try { delete g._pfM; } catch (_) {} updShipFade(); };
  g.addEventListener('scroll', updShipFade, { passive: true });
  window.addEventListener('resize', relayout);
  g.addEventListener('load', relayout, true);   // миниатюры догружаются → высота меняется
  const page = d => g.scrollBy({ top: d * Math.max(80, g.clientHeight * 0.8), behavior: 'smooth' });
  $('pfMoreUp').onclick = () => page(-1); $('pfMoreDn').onclick = () => page(1);
  g.addEventListener('keydown', e => {   // фокус на самой сетке: стрелки/PageUp/PageDown/Home/End
    if (e.target !== g) return;
    const k = e.key, h = g.clientHeight;
    const d = k === 'ArrowDown' ? 60 : k === 'ArrowUp' ? -60 : k === 'PageDown' || k === ' ' ? h * 0.85 : k === 'PageUp' ? -h * 0.85 : k === 'Home' ? -1e6 : k === 'End' ? 1e6 : 0;
    if (d) { e.preventDefault(); g.scrollBy({ top: d, behavior: Math.abs(d) > 1e5 ? 'auto' : 'smooth' }); }
  });
  // тонкое перетаскивание мышью (для мышей без колеса); клик по карточке не теряется, если сдвиг < 6px
  let y0 = 0, s0 = 0, on = false, moved = false;
  g.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0) return; on = true; moved = false; y0 = e.clientY; s0 = g.scrollTop; });
  window.addEventListener('pointermove', e => {
    if (!on) return; const dy = e.clientY - y0;
    if (!moved && Math.abs(dy) > 6) { moved = true; g.classList.add('drag'); }
    if (moved) g.scrollTop = s0 - dy;
  });
  window.addEventListener('pointerup', () => { if (!on) return; on = false; g.classList.remove('drag'); if (moved) setTimeout(() => { moved = false; }, 0); });
  g.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
}
// t755u: имя сохраняется само — пауза 700 мс после ввода, уход с поля (blur), Enter; кнопки «Сохранить» больше нет
let pfNameT = 0, pfOkT = 0;
function pfNameOk(txt) { const e = $('pfNameOk'); if (!e) return; e.textContent = txt; e.classList.add('on'); clearTimeout(pfOkT); pfOkT = setTimeout(() => e.classList.remove('on'), 1600); }
async function savePfName(final) {
  clearTimeout(pfNameT); pfNameT = 0;
  const a = AUTH && AUTH.address;
  if (!a || !AUTH.sid) { pfNameOk(globalThis.SpaceHuntI18n.t("m0150")); if ($('pfName')) $('pfName').value = ''; return; }
  const raw = $('pfName').value, prev = profile.name || '';
  const cleaned = Profile.cleanName(raw);
  if (cleaned === prev) { if (final && raw !== prev) $('pfName').value = prev; return; }
  const gen = profileGen;
  // optimistic UI + local cache этого адреса
  profile = Profile.saveProfile(a, { name: cleaned, ship: profile.ship, server: false });
  if (final) $('pfName').value = profile.name;
  try { if ($('mmPilot')) $('mmPilot').textContent = pilotLabel(a); } catch (_) {}
  if (net.ok) sendState(true);
  const up = await pushServerProfile(a, AUTH.sid, { name: cleaned }, gen);
  if (gen !== profileGen || !AUTH || AUTH.address !== a) return;   // t1115u: ответ A после входа B — отбросить
  if (up && up.ok && up.profile) {
    profile = Profile.saveProfile(a, { name: up.profile.name, ship: up.profile.ship != null ? up.profile.ship : profile.ship, server: true });
    try { if (profile.name && DOCK_NAMES[a] && DOCK_NAMES[a].src !== 'captain') DOCK_NAMES[a] = { name: profile.name, src: 'game' }; if ($('mmPilot')) $('mmPilot').textContent = pilotLabel(a); } catch (_) {}   // t2655
    if (final || $('pfName')) $('pfName').value = profile.name;
    pfNameOk(profile.name ? globalThis.SpaceHuntI18n.t("m0151") : globalThis.SpaceHuntI18n.t("m0152"));
    if (net.ok) sendState(true);   // t2655 A: name is now server-confirmed — send it
  } else {
    // откат optimistic при отказе сервера
    profile = Profile.saveProfile(a, { name: prev, ship: profile.ship, server: !!profile.server });
    if ($('pfName')) $('pfName').value = prev;
    pfNameOk(globalThis.SpaceHuntI18n.t("m1414",{p0:(up && globalThis.SpaceHuntI18n.localizeText(up.error) ? ' · ' + globalThis.SpaceHuntI18n.localizeText(up.error) : '')}));
    if (net.ok) sendState(true);
  }
}
$('pfName') && $('pfName').addEventListener('input', () => { clearTimeout(pfNameT); pfNameT = setTimeout(() => savePfName(false), 700); });
$('pfName') && $('pfName').addEventListener('blur', () => savePfName(true));
$('pfName') && $('pfName').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); savePfName(true); $('pfName').blur(); } });
// ---------- t712u: минт NFT-корпуса прямо в игре (хаб / профиль), без отдельной PWA ----------
// Сервер: POST /api/ship-mint[?address=] → SignRequest Payment <AMOUNT хука, t2330: 250> XAH на issuer хука rMint (QR/web/deeplink/пуш), GET ?uuid= — статус.
// Нет ключей Xumm на сервере (not-live) → тот же запрос, что в PWA минта: xaman.app/detect/request:<issuer>?amount=<цена>&network=XAHAU.
// После подписи — опрос /api/ship-nfts (кэш сброшен), пока не появится новый корпус; затем «Выбрать корпус» → профиль.
// Read-only, mint-specific readiness: never advertise/enable an active price before Hook agreement.
let mintReadyAt=0,mintReadyPending=null;
async function refreshMintReadiness(){
  if(mintReadyPending||Date.now()-mintReadyAt<2500)return;mintReadyAt=Date.now();
  mintReadyPending=(async()=>{let j=null;try{j=await(await fetch('/api/ship-mint',{cache:'no-store'})).json();}catch{}
    const ready=mintPriceOk(j);if(ready)MINT_XAH=Number(j.drops)/1e6;
    for(const id of['mmMint','pfMint']){const b=$(id);if(!b)continue;b.disabled=!ready||!!AUTH?.analyticsOnly;b.dataset.i18nTitle=ready?'mint.forgeAria':'mint.price-pending';b.title=globalThis.SpaceHuntI18n.t(b.dataset.i18nTitle);b.dataset.i18nAriaLabel=ready?'mint.forgeAria':'mint.forge';b.setAttribute('aria-label',globalThis.SpaceHuntI18n.t(b.dataset.i18nAriaLabel));}
    const label=$('mmMintCopy');if(label){label.dataset.i18n=ready?'mint.forgeCost':'mint.forge';label.textContent=mintXahText(globalThis.SpaceHuntI18n.t(label.dataset.i18n));}for(const id of['mmMint','pfMint']){const b=$(id);if(b&&ready){b.title=mintXahText(b.title);b.setAttribute('aria-label',mintXahText(b.getAttribute('aria-label')||''));}}
    const cost=document.querySelector('#pfMint .pfMintCost');if(cost){cost.hidden=!ready;cost.textContent='· '+MINT_XAH+' XAH';}
  })().finally(()=>{mintReadyPending=null;});return mintReadyPending;
}
setInterval(()=>{if($('mainMenu')?.style.display==='flex'||$('profileBox')?.style.display==='flex')refreshMintReadiness();},10000);
// t2330: price = rMint hook AMOUNT from the ledger (server proof, /api/ship-mint), only from the reviewed list; static texts say 250.
const MINT_ISSUER = 'rMintN287Tm38htZAV9Xn1Hkzqu1no1g49', MINT_ALLOWED_DROPS = ['250000000', '1000000000'];
let MINT_XAH = 250;
const mintPriceOk = j => j?.priceReady === true && MINT_ALLOWED_DROPS.includes(String(j.drops)) && String(j.drops) === String(j.authoritativeDrops) && j.issuer === MINT_ISSUER;
const mintXahText = s => String(s).replace(/\b(?:250|1000) XAH\b/g, MINT_XAH + ' XAH');
const mintDetect = (issuer = MINT_ISSUER, xah = MINT_XAH) => `https://xaman.app/detect/request:${issuer}?amount=${xah}&network=XAHAU`;
const mint = { t: 0, w: 0, rv: 0, dl: 0, payTo: 0, ws: null, uuid: null, since: 0, paid: null, paidAt: 0, done: false, tok0: null, from: null, acct: null, gen: 0 };
// t909u: прошлые минты этой вкладки — /api/ship-mint-watch берёт платежи с запасом 15 с до since, и «Forge another» сразу после
// раскрытия ловил ТОТ ЖЕ платёж/Remit → QR прятался, карта того же корабля вскрывалась повторно. Теперь такие tx/токены игнорируем.
const mintSeen = { pay: new Set(), mint: new Set(), tok: new Set(), rev: new Set() };
function mintStop() { clearInterval(mint.t); clearInterval(mint.w); clearTimeout(mint.payTo); mint.t = mint.w = mint.payTo = 0; closeMintWs(); }
function mintStat(txt, cls) { const e = $('mintStat'); e.textContent = txt || ''; e.className = 'mtStat' + (cls ? ' ' + cls : ''); }
function mintSessionAcct() { return (AUTH && AUTH.address) || ''; }
function mintWalletMismatch(account) { const session = mintSessionAcct(); return !!(session && account && account !== session); }
function mintShowRetry(on) { const b = $('mintRetry'); if (!b) return; b.style.display = on ? '' : 'none'; }
function mintSetBox(open) { const box = $('mintBox'); if (!box) return; box.style.display = open ? 'flex' : 'none'; if (open) box.removeAttribute('hidden'); else box.setAttribute('hidden', ''); try { syncScreen(); } catch (_) {} }
function mintQr(src, web, deep) {
  const img = $('mintQr'); if (src) { img.src = src; img.style.display = 'block'; } else { img.removeAttribute('src'); img.style.display = 'none'; }
  $('mintWeb').href = web || '#'; $('mintDeep').href = deep || web || '#';
  if (src || (web && web !== '#')) mintShowRetry(true);
}
function closeMint() { mintStop(); mintRevealHide(); mintSetBox(false); if (mint.from === 'profile') openProfile(); else if (!S.started || S.ended || $('mainMenu').style.display === 'flex') showMainMenu(); }
function mintShowNew(ids) {
  const box = $('mintNew'); if (!ids.length) { box.style.display = 'none'; return; }
  box.innerHTML = ids.map(id => { const sh = NFT.getShip(id), r = (sh && NFT.CATALOG.rarity[sh.rarity]) || {}; return `<div><img src="../nft-ships/thumbs/${String(id).padStart(2, '0')}.jpg" alt=""><br><b>${escH(sh ? sh.name : '?')}</b> <span class="dim">· ${escH(globalThis.SpaceHuntI18n.localizeText(r.label_ru || (sh && sh.rarity) || ''))}</span></div>`; }).join('');
  box.style.display = 'block'; $('mintPick').style.display = '';
}
// t740u: mint reveal — рубашка «SPACE HUNT · SEALED» по центру, ожидание с FX, затем переворот на карточку корпуса (цвет = редкость)
const MRV_CARD = sh => sh ? `../nft-ships/cards/nft-card-${String(sh.id).padStart(2, '0')}-${NFT.slugOf(sh)}.png` : '';
function mrvSparks() {
  const b = $('mrvSparks'); if (!b || b.childElementCount) return;
  let h = ''; for (let i = 0; i < 48; i++) { const a = Math.random() * 6.283, d = 160 + Math.random() * 320; h += `<i style="--sx:${(Math.cos(a) * d).toFixed(0)}px;--sy:${(Math.sin(a) * d).toFixed(0)}px;left:${(40 + Math.random() * 20).toFixed(1)}%;top:${(40 + Math.random() * 20).toFixed(1)}%;animation-delay:${(Math.random() * 3).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 2).toFixed(2)}s"></i>`; }
  b.innerHTML = h;
}
// t771u: объёмные молнии — каждая в своей 3D-плоскости (rotateY/rotateX + translateZ), рвутся из карты в момент переворота
function mrvArcs() {
  const box = $('mrvArcs'); if (!box) return;
  const jag = () => { let x = 0, y = 60, d = `M0 60`; while (x < 500) { x += 25 + Math.random() * 40; y = 60 + (Math.random() - 0.5) * 80; d += ` L${x.toFixed(0)} ${y.toFixed(0)}`; } return d; };
  let h = '';
  for (let i = 0; i < 10; i++) {
    const ry = (i / 10) * 360 + Math.random() * 20, rx = (Math.random() - 0.5) * 110, z = (Math.random() - 0.5) * 160, sc = 0.55 + Math.random() * 0.6, d = jag();
    h += `<div class="mrvArc" style="--d:${(0.04 + Math.random() * 0.12).toFixed(2)}s;transform:translateZ(${z.toFixed(0)}px) rotateY(${ry.toFixed(0)}deg) rotateZ(${rx.toFixed(0)}deg) scale(${sc.toFixed(2)})"><svg viewBox="0 0 520 120"><path class="g" d="${d}"/><path d="${d}"/></svg></div>`;
  }
  box.innerHTML = h;
}
function mintRevealWait(cap) {
  const o = $('mintReveal'); if (!o) return;
  clearTimeout(mint.rv); o.style.setProperty('--mrv', '#00c4e8');
  if (o.style.display !== 'flex' || !o.classList.contains('wait')) { o.className = 'mrv wait'; o.style.display = 'flex'; $('mrvRar').textContent = ''; $('mrvInfo').textContent = ''; $('mrvImg').removeAttribute('src'); mrvSparks(); }
  $('mrvCap').textContent = cap || globalThis.SpaceHuntI18n.t("m0154");
  try { window.__hubBg && window.__hubBg.set(window.__hubBg.want()); } catch (_) {}   // t751u: фон хаба сразу, без окна 150 мс с 3D-сектором
}
function mintRevealHide() { const o = $('mintReveal'); clearTimeout(mint.rv); clearTimeout(mint.dl); clearTimeout(mint.settle); window.__mrvTiltReset && window.__mrvTiltReset(); if (o) { o.style.display = 'none'; o.className = 'mrv'; } }
function mintReveal(ids) {
  const o = $('mintReveal'); if (!o || !ids.length) return;
  const sh = NFT.getShip(ids[0]), r = (sh && NFT.CATALOG.rarity[sh.rarity]) || {}, col = r.frame || '#00c4e8';
  const wasWait = o.style.display === 'flex' && o.classList.contains('wait');
  mintRevealWait(globalThis.SpaceHuntI18n.t("m0155"));
  const img = $('mrvImg'); img.onerror = () => { img.onerror = null; img.src = `../nft-ships/thumbs/${String(ids[0]).padStart(2, '0')}.jpg`; };
  img.src = MRV_CARD(sh) || `../nft-ships/thumbs/${String(ids[0]).padStart(2, '0')}.jpg`;
  const more = ids.length > 1 ? " "+globalThis.SpaceHuntI18n.t("m0156",{p0:(ids.length - 1)})+" " + ids.slice(1).map(id => { const x = NFT.getShip(id); return x ? x.name : '?'; }).join(', ') : '';
  mint.rv = setTimeout(() => {
    o.classList.add('shake');
    mint.rv = setTimeout(() => {
      mrvArcs(); o.style.setProperty('--mrv', col); o.className = 'mrv open';   // t766u: вспышка + ударные кольца + взрыв искр (CSS)
      clearTimeout(mint.settle); mint.settle = setTimeout(() => { if (o.classList.contains('open')) o.classList.add('settled'); }, 1150);   // t1687u: flatten after punch so tilt does not split the card
      $('mrvRar').textContent = `✦ ${globalThis.SpaceHuntI18n.localizeText(r.label_ru || (sh && sh.rarity) || '').toUpperCase()} ✦`;
      $('mrvCap').textContent = sh ? sh.name : globalThis.SpaceHuntI18n.t("m0157");
      $('mrvInfo').textContent = (sh ? globalThis.SpaceHuntI18n.t("m0158",{p0:(sh.armor),p1:(sh.weapon),p2:(sh.speed)}) : '') + more;
      sfx('mintReveal');   // t782u: удар вскрытия — в кадр вспышки/колец
    }, 900);
  }, wasWait ? 600 : 1800);
}
// t741u: открытая карточка слегка наклоняется за указателем (rotateX/rotateY ≤ 14°), отпустил/ушёл — пружиной в ноль
(function mrvTiltWire() {
  const st = document.querySelector('#mintReveal .mrvStage'), t = $('mrvTilt'); if (!st || !t) return;
  const MAX = 14, set = (rx, ry, gx, gy) => { t.style.setProperty('--rx', rx.toFixed(2) + 'deg'); t.style.setProperty('--ry', ry.toFixed(2) + 'deg'); t.style.setProperty('--gx', gx + '%'); t.style.setProperty('--gy', gy + '%'); };
  const reset = () => { t.classList.remove('move'); set(0, 0, 50, 50); };
  st.addEventListener('pointermove', e => {
    if (!$('mintReveal').classList.contains('open')) return;
    const r = $('mrvCard').getBoundingClientRect(); if (!r.width) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2)), ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
    t.classList.add('move'); set(-ny * MAX, nx * MAX, Math.round(50 + nx * 36), Math.round(50 + ny * 36));   // t1687u: keep sheen on the card, not a half-card wash
  });
  st.addEventListener('pointerleave', reset); st.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') reset(); }); st.addEventListener('pointercancel', reset);
  window.__mrvTiltReset = reset;
  const card = $('mrvCard');
  if (card && !card._mrvSettle) {
    card._mrvSettle = 1;
    card.addEventListener('animationend', ev => {   // t1687u
      if (ev.animationName === 'mrvPunch') { const o = $('mintReveal'); if (o && o.classList.contains('open')) o.classList.add('settled'); }
    });
  }
})();
$('mrvPick') && ($('mrvPick').onclick = () => { mintRevealHide(); $('mintPick').click(); });
$('mrvMore') && ($('mrvMore').onclick = () => { mintRevealHide(); openMint(mint.from); });   // t909u: openMint сам режет старое поколение
$('mrvClose') && ($('mrvClose').onclick = () => { mintRevealHide(); closeMint(); });   // t744u: окно QR уже скрыто → назад в хаб/профиль
// ---------- t744u: платёж → рубашка, минт → раскрытие ----------
// Раньше: рубашка включалась только по Xumm 'signed' (живой SignRequest); в запасном пути (detect-QR, сервер not-live)
// платёж вообще не ловился, а раскрытие ждало «новый id корпуса» в /api/ship-nfts — id дедуплицированы (второй корпус
// той же модели = не новый) и закэшированы сервером на 60 с → карта не раскрывалась, через 3 мин рубашку прятали.
// Теперь: /api/ship-mint-watch (account_tx хука) — paid (Payment цены минта после открытия окна) → прячем QR, рубашка;
// minted (Remit хука с EmitParentTxnID = наш платёж) → раскрытие. Резерв: дифф URITokenID через /api/ship-nfts?fresh=1.
// Живой SignRequest: ещё и payload websocket Xaman (opened / signed) — мгновенный триггер (docs.xaman.dev).
const MRV_MIN_WAIT = 2400;   // рубашка висит хотя бы столько, даже если минт пришёл в той же книге
async function mintTokens(acct) {
  if (!acct) return null;
  try { const r = await fetch('/api/ship-nfts?fresh=1&address=' + encodeURIComponent(acct), { cache: 'no-store' }); const j = await r.json(); if (!j || j.ok === false) return null;
    return Array.isArray(j.tokens) ? j.tokens : (j.ships || []).map(x => ({ id: x.id, index: x.index })); } catch (_) { return null; }
}
function mintPaid(p) {
  if (mint.paid || mint.done) return;
  if (p && p.txid && mintSeen.pay.has(p.txid)) return;   // t909u: платёж прошлого минта
  if (p && p.account && mintWalletMismatch(p.account)) { if (p.txid) mintSeen.pay.add(p.txid); mint.paid = p || {}; closeMintWs(); mintQr(null); mintStat(globalThis.SpaceHuntI18n.t('mint.signer-mismatch'), 'bad'); mintShowRetry(true); return; }
  mint.paid = p || {}; mint.paidAt = Date.now();
  if (p && p.account && !mint.acct) mint.acct = p.account;
  closeMintWs();
  mintSetBox(false); mintQr(null);   // окно с QR пропадает сразу после платежа
  mintStat(globalThis.SpaceHuntI18n.t("m1415",{p0:(p && p.txid ? ' · tx ' + p.txid.slice(0, 10) + '…' : '')}), 'ok');
  mintRevealWait(globalThis.SpaceHuntI18n.t("m0161"));
  try { sfx('ticketOk'); } catch (_) {}
  mint.payTo = setTimeout(mintSlow, 180000);
}
function mintSlow() {   // платёж есть, а минта 3 мин нет — возвращаем окно с подсказкой, опрос продолжаем
  if (mint.done) return;
  mintRevealHide(); mintSetBox(true);
  mintStat(globalThis.SpaceHuntI18n.t("m0162"), '');
  $('mintPick').style.display = ''; $('mintPick').textContent = globalThis.SpaceHuntI18n.t("m0163");
}
function mintDone(ids, info) {
  if (mint.done || !ids.length) return;
  info = info || {};
  if ((info.payTx && mintSeen.pay.has(info.payTx)) || (info.mintTx && mintSeen.mint.has(info.mintTx))) return;   // t909u: старый минт
  const rk = info.mintTx || info.payTx || (mint.paid && mint.paid.txid) || mint.uuid || ('g' + mint.gen);
  if (mintSeen.rev.has(rk)) return; mintSeen.rev.add(rk);   // t909u: одно раскрытие на один минт
  if (!mint.paid) mintPaid(info.payTx ? { txid: info.payTx, account: info.account } : {});
  if (info.payTx) mintSeen.pay.add(info.payTx); if (mint.paid && mint.paid.txid) mintSeen.pay.add(mint.paid.txid);
  if (info.mintTx) mintSeen.mint.add(info.mintTx); (info.tokens || []).forEach(x => mintSeen.tok.add(x));
  mint.done = true; mintStop();
  clearOwnedCache(); getOwnedShipIds(mint.acct, { authAddress: AUTH && AUTH.address || null }).then(x => { owned = x; if ($('profileBox').style.display === 'flex') renderShipPicker(); }).catch(() => {});
  try { mintSupplyFetch(true); } catch (_) {}
  mintStat(globalThis.SpaceHuntI18n.t("m0164"), 'ok'); mintShowNew(ids);
  $('mintRetry').style.display = ''; setIco($('mintRetry'), globalThis.SpaceHuntI18n.t("mint.anotherIcon"));
  const wait = Math.max(0, MRV_MIN_WAIT - (Date.now() - (mint.paidAt || 0)));
  const g = mint.gen; mint.dl = setTimeout(() => { if (g !== mint.gen) return; mintRevealWait(globalThis.SpaceHuntI18n.t("m0155")); mintReveal(ids); }, wait);
}
// один цикл слежения на всё окно минта: леджер хука каждые 2.5 с + резервный дифф токенов каждые ~10 с
function mintWatch(maxMs = 15 * 60 * 1000) {
  clearInterval(mint.w); const t0 = Date.now(), g = mint.gen; let n = 0, busy = false;
  const tick = async () => {
    if (busy || mint.done || g !== mint.gen) return; busy = true;
    try {
      const q = '/api/ship-mint-watch?since=' + mint.since + (mint.acct ? '&address=' + encodeURIComponent(mint.acct) : '');
      let v = null; try { const r = await fetch(q, { cache: 'no-store' }); v = await r.json(); } catch (_) {}
      if (mint.done || !mint.w || g !== mint.gen) return;   // t909u: ответ старого цикла после «Forge another»
      if (v && v.ok && v.paid && v.paid.txid && mintSeen.pay.has(v.paid.txid)) v = null;   // t909u: платёж прошлого минта — не наш
      if (v && v.ok && v.minted && v.minted.txid && mintSeen.mint.has(v.minted.txid)) v.minted = null;
      if (v && v.ok && v.paid) mintPaid(v.paid);
      if (v && v.ok && v.minted) { const sid = v.minted.shipId || shipIdFromMintUri(v.minted.uri); if (sid) return mintDone([sid], { payTx: v.paid && v.paid.txid, mintTx: v.minted.txid, tokens: v.minted.tokenId ? [v.minted.tokenId] : [], account: v.minted.account }); }
      if (mint.acct && mint.tok0 && (n++ % 4 === 0 || mint.paid)) {   // резерв: новый URITokenID (не id корпуса!)
        const t = await mintTokens(mint.acct);
        if (t && !mint.done && g === mint.gen) { const fresh = t.filter(x => !mint.tok0.has(x.index) && !mintSeen.tok.has(x.index)); if (fresh.length) return mintDone(fresh.map(x => x.id), { tokens: fresh.map(x => x.index) }); }
      }
      if (Date.now() - t0 > maxMs) { mintStop(); if (!mint.paid) mintStat(globalThis.SpaceHuntI18n.t("m0165"), ''); mintShowRetry(true); }
    } finally { busy = false; }
  };
  mint.w = setInterval(tick, 2500); tick();
}
function closeMintWs() { if (mint.ws) { try { mint.ws.onmessage = mint.ws.onclose = null; mint.ws.close(); } catch (_) {} mint.ws = null; } }
async function mintPollUuid() {   // GET ?uuid= — подтверждение с сервера (websocket — только триггер)
  if (!mint.uuid || mint.paid) return;
  const uuid = mint.uuid; let v = null; try { const r = await fetch('/api/ship-mint?uuid=' + encodeURIComponent(uuid), { cache: 'no-store' }); v = await r.json(); } catch (_) { return; }
  if (!v || !v.status || uuid !== mint.uuid || mint.paid) return;
  if (v.status === 'opened') mintStat(globalThis.SpaceHuntI18n.t("m0166"));
  else if (v.status === 'signed') { clearInterval(mint.t); mint.t = 0; if (v.account && mintWalletMismatch(v.account)) { if (v.txid) mintSeen.pay.add(v.txid); closeMintWs(); mintQr(null); mintStat(globalThis.SpaceHuntI18n.t('mint.signer-mismatch'), 'bad'); mintShowRetry(true); return; } if (v.account && !mint.acct) mint.acct = v.account; mintPaid({ txid: v.txid, account: v.account }); }
  else if (v.status === 'rejected' || v.status === 'expired' || v.status === 'unknown') { clearInterval(mint.t); mint.t = 0; closeMintWs(); mintQr(null); mintStat(v.status === 'expired' ? globalThis.SpaceHuntI18n.t("m0167") : v.status === 'rejected' ? globalThis.SpaceHuntI18n.t("m0168") : globalThis.SpaceHuntI18n.t("m0169"), 'bad'); mintShowRetry(true); }
}
function mintWs(url) {   // docs.xaman.dev: payload websocket → {opened:true}, {signed:true|false, txid}, {expired:true}
  closeMintWs(); if (!url || typeof WebSocket === 'undefined') return;
  try { const ws = new WebSocket(url); mint.ws = ws;
    ws.onmessage = e => { let m = null; try { m = JSON.parse(e.data); } catch (_) { return; }
      if (!m || ws !== mint.ws) return;
      if (m.opened) mintStat(globalThis.SpaceHuntI18n.t("m0166"));
      if ('signed' in m || m.expired) mintPollUuid(); };
    ws.onerror = () => {}; ws.onclose = () => { if (mint.ws === ws) mint.ws = null; };
  } catch (_) {}
}
async function openMint(from) {
  const g = ++mint.gen;   // t909u: поколение окна минта — всё старое (опрос, ws, таймер раскрытия) после этого молчит
  if (mint.paid && mint.paid.txid) mintSeen.pay.add(mint.paid.txid);
  const prevUuid = mint.uuid;
  mintStop(); mintRevealHide(); mint.from = from || 'hub'; mint.uuid = null; mint.acct = (AUTH && AUTH.address) || profAcct();
  mint.since = Date.now(); mint.paid = null; mint.paidAt = 0; mint.done = false; mint.tok0 = null;
  hideMenus(); mintSetBox(true); releaseLookForPay();
  mintShowRetry(false); setIco($('mintRetry'), globalThis.SpaceHuntI18n.t("m0170")); $('mintPick').style.display = 'none'; $('mintPick').textContent = globalThis.SpaceHuntI18n.t("m0171");
  $('mintNew').style.display = 'none'; $('mintNew').innerHTML = ''; mintQr(null); mintStat('');
  setIco($('mintText'), globalThis.SpaceHuntI18n.t("m0172")); $('mintMeta').textContent = '';
  if (!(AUTH && AUTH.address && AUTH.sid)) { setIco($('mintText'), globalThis.SpaceHuntI18n.t('mint.session-required')); mintStat(globalThis.SpaceHuntI18n.t('mint.session-required'), 'bad'); mintShowRetry(true); return; }
  const tokP = mintTokens(mint.acct).then(t => { if (t && g === mint.gen) mint.tok0 = new Set(t.map(x => x.index)); });
  let j = null;
  const mintHeaders = {'x-hunt-sid': AUTH?.sid || ''};
  if (prevUuid) mintHeaders['x-mint-prev-uuid'] = prevUuid;
  try { const r = await fetch('/api/ship-mint' + (mint.acct ? '?address=' + encodeURIComponent(mint.acct) : ''), { method: 'POST', cache: 'no-store', headers: mintHeaders }); j = await r.json().catch(() => null); } catch (_) {}
  await tokP;
  if (g !== mint.gen || $('mintBox').style.display !== 'flex' || mint.paid) return;   // t909u: двойной клик / новое окно
  if(!mintPriceOk(j)){mintQr(null);setIco($('mintText'),globalThis.SpaceHuntI18n.t('mint.price-pending'));mintStat(globalThis.SpaceHuntI18n.t('mint.price-pending'),'bad');mintShowRetry(true);return;}
  MINT_XAH = Number(j.drops) / 1e6; const issuer = j.issuer, xah = MINT_XAH; document.querySelectorAll('[data-i18n="m0735"]').forEach(e => { e.textContent = mintXahText(e.textContent); }); { const q = $('mintQr'); if (q && q.alt) q.alt = mintXahText(q.alt); }
  const who = mint.acct ? C.short(mint.acct) : globalThis.SpaceHuntI18n.t("m0173");
  if (j && j.uuid) {   // живой SignRequest с сервера (как билет)
    mint.uuid = j.uuid;
    $('mintText').textContent = j.pushed ? globalThis.SpaceHuntI18n.t("m0174",{p0:(xah),p1:(who)}) : globalThis.SpaceHuntI18n.t("m0175",{p0:(xah),p1:(who)});
    mintQr(j.qr, j.web, j.deeplink);
    $('mintMeta').textContent = globalThis.SpaceHuntI18n.t("m0176",{p0:(issuer),p1:(j.networkId || 21337),p2:(j.uuid)});
    mintStat(globalThis.SpaceHuntI18n.t("m0177"));
    mintWs(j.ws); mint.t = setInterval(mintPollUuid, 3000);
  } else {
    // запасной путь: тот же платёж, что в PWA минта (detect-ссылка Xaman), QR рисуем через qrserver
    const url = mintDetect(issuer, xah);
    $('mintText').textContent = globalThis.SpaceHuntI18n.t("m0178",{p0:(xah),p1:(who)});
    mintQr('https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=0&data=' + encodeURIComponent(url), url, url);
    $('mintMeta').textContent = `Issuer ${issuer} · Xahau · ${j && j.error === 'slow-down' ? globalThis.SpaceHuntI18n.t("m0179") : globalThis.SpaceHuntI18n.t("m0180")}`;
    if (j && j.error === 'slow-down') mintShowRetry(true);
    mintStat(mint.acct ? globalThis.SpaceHuntI18n.t("m1416",{p0:(xah),p1:(C.short(mint.acct))}) : globalThis.SpaceHuntI18n.t("m1417",{p0:(xah)}));
  }
  mintWatch();   // t744u: в обоих путях — платёж с леджера → рубашка, Remit хука → раскрытие
}
$('mmMint') && ($('mmMint').onclick = () => openMint('hub'));
$('pfMint') && ($('pfMint').onclick = () => openMint('profile'));
$('mintBack') && ($('mintBack').onclick = closeMint);
window.__mintRevealTest = (ids, waitMs = 2500) => { mintRevealWait(); setTimeout(() => mintReveal(ids), waitMs); };   // t740u: превью эффекта (без минта)
$('mintRetry') && ($('mintRetry').onclick = () => openMint(mint.from));
$('mintPick') && ($('mintPick').onclick = () => { mintStop(); mintRevealHide(); mintSetBox(false); openProfile(); });
$('mmProfile') && ($('mmProfile').onclick = () => openProfile());
// t926: «📡 СВЯЗЬ» → «Чат» в отдельном окне (sh-comms: повторный клик — то же окно).
// t1298u: чат = живая сессия игры (address + sid). Токен v2 только через game-token; в URL и hunt.auth не кладём.
let commsTok = null;   // { t, key, exp } — в памяти этого окна
addEventListener('sh-session-renewed', () => { commsTok = null; });   // t2718u: next chat token is minted with the renewed session token
const commsKey = () => AUTH && AUTH.address && AUTH.sid ? AUTH.address + '|' + AUTH.sid : '';
function commsToken() { const k = commsKey(); return k && commsTok && commsTok.key === k && commsTok.exp > Date.now() + 60000 ? commsTok.t : null; }
async function ensureCommsToken() {
  let t = commsToken(); if (t) return t;
  const k = commsKey(); if (!k) return null;
  try {
    const r = await fetch('/api/comms/game-token', { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: AUTH.address, sid: AUTH.sid }) });
    const v = await r.json();
    if (v && v.commsToken && commsKey() === k) {
      let exp = 0; try { exp = JSON.parse(atob(v.commsToken.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).exp || 0; } catch (_) {}
      commsTok = { t: v.commsToken, key: k, exp };
      return v.commsToken;
    }
  } catch (_) {}
  return null;
}
async function openComms(ch) {
  if (!AUTH || !AUTH.address) { try { log(globalThis.SpaceHuntI18n.t("m0184"), 'gold'); } catch (_) {} showFlash(globalThis.SpaceHuntI18n.t("m0185")); return; }
  const t = await ensureCommsToken();
  const q = new URLSearchParams(); if (ch) q.set('ch', ch);
  const nick = myNick(); if (nick) q.set('nick', nick);
  const w = window.open('/comms/' + (q.toString() ? '?' + q : ''), 'sh-comms', 'width=420,height=720');
  if (!w) { try { log(globalThis.SpaceHuntI18n.t("m0186"), 'gold'); } catch (_) {} return; }
  try { w.focus(); } catch (_) {}
  // токен/ник через postMessage (быстрый путь; окно чата и само подключится по hunt.auth / cookie)
  if (t) {
    const payload = { token: t, nick: nick || null, open: ch || null };
    const push = () => { try { w.postMessage(payload, location.origin); } catch (_) {} };
    push(); setTimeout(push, 400); setTimeout(push, 1200);
  }
}
window.openComms = openComms;
$('mmComms') && ($('mmComms').onclick = () => { openComms(); });
addEventListener('message', async ev => {
  if (ev.origin !== location.origin || !ev.data || ev.data.comms !== 'need-token') return;
  const t = await ensureCommsToken(); if (!t || !ev.source) return;
  try { ev.source.postMessage({ token: t, nick: myNick() || null, address: AUTH && AUTH.address || null }, location.origin); } catch (_) {}
});
// t960u: «Другой корпус» и клик по карточке убраны — смена корпуса только через Профиль
setTimeout(refreshOwned, 0);   // net объявлен ниже — после загрузки модуля
$('roleMenu') && ($('roleMenu').onclick = () => { if (!S.started) showMainMenu(); });
$('menuBtn') && ($('menuBtn').onclick = () => showMainMenu());

$('tMenu') && ($('tMenu').onclick = () => {
  const mm = $('mainMenu'), open = mm && getComputedStyle(mm).display !== 'none';
  if (open && S.started && !S.ended) { hideMenus(); try { requestLook(); } catch (_) {} }
  else showMainMenu();
});

// звук: настройки hunt.sound (master / music / sfx 0–100, mute) — sfx.js применяет сразу. Музыка — 3d/music/space-calm-loop.ogg (охота) + menu-glubina-loop.ogg (меню, t815u).
function renderSound() {
  let v; try { v = window.Sfx ? window.Sfx.settings : Object.assign({ master: 80, music: 35, sfx: 80, mute: false }, JSON.parse(localStorage.getItem('hunt.sound') || '{}')); } catch (_) { v = { master: 80, music: 35, sfx: 80, mute: false }; }
  for (const k of ['master', 'music', 'sfx']) { const r = document.querySelector(`#soundBox [data-snd="${k}"]`), t = document.querySelector(`#soundBox [data-sv="${k}"]`); if (r) r.value = v[k]; if (t) t.textContent = v[k] + '%'; }
  if ($('sndMute')) $('sndMute').checked = !!v.mute;
  try { applyGyroUI(); } catch (_) {}
}
for (const r of document.querySelectorAll('#soundBox input[type=range][data-snd]')) {
  r.addEventListener('input', () => {
    const k = r.dataset.snd, t = document.querySelector(`#soundBox [data-sv="${k}"]`); if (t) t.textContent = r.value + '%';
    if (window.Sfx) window.Sfx.setVol(k, +r.value);
    else { try { const v = JSON.parse(localStorage.getItem('hunt.sound') || '{}'); v[k] = +r.value; localStorage.setItem('hunt.sound', JSON.stringify(v)); } catch (_) {} }
  });
  r.addEventListener('change', () => { if (r.dataset.snd === 'sfx' || r.dataset.snd === 'master') sfx('loot'); });
}
$('sndMute') && $('sndMute').addEventListener('change', () => { if (window.Sfx) window.Sfx.setVol('mute', $('sndMute').checked); });
$('sndTest') && ($('sndTest').onclick = () => { sfx('plasma'); setTimeout(() => sfx('hit'), 220); setTimeout(() => sfx('loot'), 480); });
// UI: клик / наведение по кнопкам окон и меню
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button, .modal a, select'); if (b && !b.disabled && b.id !== 'sndTest') sfx('click'); }, true);
document.addEventListener('pointerover', e => { const b = e.target.closest && e.target.closest('.modal button, #dock button, #menuBtn'); if (b && !b.disabled && !(e.relatedTarget && b.contains(e.relatedTarget))) sfx('hover'); }, true);
// статистика ворона за все сессии: /api/raven-stats (account_tx Xahau testnet) + локальный учёт браузера
// t842u: только СВОЙ ворон (вошедший через Xaman / родной) — выбора чужих нет. Третья кнопка — таблица лидеров (/api/leaders).
function statsAddr() { return (AUTH && AUTH.address) || (HOME && HOME.address) || ''; }
function statsWho(addr) {
  if (!addr) return globalThis.SpaceHuntI18n.t("m0187");
  const n = world.byAddr[addr], nick = myNick() || (n && n.name) || '';
  return (nick ? nick + ' — ' : '') + addr;
}
const statsView = { mode: 'me' };
function statsSetMode(mode) {
  statsView.mode = mode;
  const lb = mode === 'leaders';
  const t = $('statsTitle'); if (t) t.innerHTML = lb ? "<svg class=\"ico\" aria-hidden=\"true\" focusable=\"false\"><use href=\"#i-trophy\"/></svg>"+(" "+globalThis.SpaceHuntI18n.ht("m0188")) : "<svg class=\"ico\" aria-hidden=\"true\" focusable=\"false\"><use href=\"#i-stats\"/></svg>"+(" "+globalThis.SpaceHuntI18n.ht("m0189"));
  const w = $('statsWhoRow'), r = $('statsRaven'); if (w) w.style.display = lb ? 'none' : ''; if (r) r.style.display = lb ? 'none' : '';
  const b = $('statsLeaders'); if (b) b.innerHTML = lb ? "<svg class=\"ico\" aria-hidden=\"true\" focusable=\"false\"><use href=\"#i-stats\"/></svg>"+(" "+globalThis.SpaceHuntI18n.ht("m0190")) : "<svg class=\"ico\" aria-hidden=\"true\" focusable=\"false\"><use href=\"#i-trophy\"/></svg>"+(" "+globalThis.SpaceHuntI18n.ht("m0191"));
  const u = $('statsReload'); if (u) u.innerHTML = '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-retry"/></svg> ' + (lb ? globalThis.SpaceHuntI18n.t("m0192") : globalThis.SpaceHuntI18n.t("m0193"));
  const sm = sessMapEnsure(); if (sm) { if (lb) sm.hide(); }   // t1626u: hide map on leaderboard
}

$('statsReload') && ($('statsReload').onclick = () => statsView.mode === 'leaders' ? loadLeaders(true) : loadRavenStats(statsAddr(), true));
$('statsLeaders') && ($('statsLeaders').onclick = () => { if (statsView.mode === 'leaders') { statsSetMode('me'); loadRavenStats(statsAddr()); } else { statsSetMode('leaders'); loadLeaders(); } });
function openStats() {
  const addr = statsAddr(); const r = $('statsRaven'); if (r) r.textContent = statsWho(addr);
  statsSetMode('me'); showMenu('statsBox'); loadRavenStats(addr);
}
async function loadLeaders(fresh) {
  const box = $('statsBody'); if (!box) return;
  box.innerHTML = icons(globalThis.SpaceHuntI18n.t("m0194"));
  let j = null;
  try { const r = await fetch('/api/leaders?limit=20' + (fresh ? '&t=' + Date.now() : ''), { cache: 'no-store' }); j = await r.json(); } catch (e) { j = { ok: false, error: String(e.message || e) }; }
  if (statsView.mode !== 'leaders') return;
  if (!j || !j.ok) { box.innerHTML = "<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0195",{p0:(escH((j && globalThis.SpaceHuntI18n.localizeText(j.error)) || globalThis.SpaceHuntI18n.t("m1418")))}))+"</span>."; return; }
  const me = statsAddr();
  if (!j.rows || !j.rows.length) { box.innerHTML = "<p class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0196"))+"</p><div class=\"src\">"+(globalThis.SpaceHuntI18n.ht("m0197"))+"</div>"; return; }
  box.innerHTML = "<table class=\"lb\"><tr><th>#</th><th class=\"l\">"+(globalThis.SpaceHuntI18n.ht("m0198"))+"</th><th>"+(globalThis.SpaceHuntI18n.ht("m0199"))+"</th><th>"+(globalThis.SpaceHuntI18n.ht("m0200"))+"</th><th>"+(globalThis.SpaceHuntI18n.ht("m0201"))+"</th><th>"+(globalThis.SpaceHuntI18n.ht("m0202"))+"</th></tr>" +
    j.rows.map(r => `<tr${r.address === me ? ' class="me"' : ''}><td class="pl">${r.place}</td><td class="l" title="${escH(r.address)}"><span data-user-content>${escH(r.name || C.short(r.address))}</span>${r.address === me ? " <span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0203"))+"</span>" : ''}</td>` +
      `<td class="n grn">${fmtCoins(r.unloaded)}</td><td class="n">${fmtCoins(r.collected)}</td><td class="n red">${fmtCoins(r.lost)}</td><td class="n">${r.sessions}</td></tr>`).join('') + '</table>' +
    "<div class=\"src\">"+(globalThis.SpaceHuntI18n.ht("m0204",{p0:(j.total)}))+"</div>";
}
const xahFmt = v => (Math.round((+v || 0) * 1e6) / 1e6).toLocaleString(globalThis.SpaceHuntI18n.localeTag(), { maximumFractionDigits: 6 });
const whenFmt = iso => iso ? new Date(iso).toLocaleString(globalThis.SpaceHuntI18n.localeTag(), { dateStyle: 'short', timeStyle: 'short' }) : '—';
const kindRu = { ticket: globalThis.SpaceHuntI18n.t("m0205"), next: globalThis.SpaceHuntI18n.t("m0206"), refund: globalThis.SpaceHuntI18n.t("m0207"), payout: globalThis.SpaceHuntI18n.t("m0208") };
let sessMapUI = null;
function sessMapEnsure() {   // t1626u
  const host = $('sessMapWrap'); if (!host) return null;
  if (sessMapUI) return sessMapUI;
  sessMapUI = attachSessionMap({
    host,
    getAddress: () => (AUTH && AUTH.address) || '',
    getSid: () => (AUTH && AUTH.sid) || '',
    setWide: on => { const b = $('statsBox'); if (b) b.classList.toggle('statsWide', !!on); },
    onLost: sum => {   // t1641u: show at least the session-map bank-loss total (covers rounds missed by the local counter)
      const el = $('lifeLostVal'); if (!el) return;
      const local = (lifeGet(statsAddr()) || {}).lost || 0;
      el.textContent = fmtCoins(Math.max(local, Math.max(0, Math.floor(+sum || 0))));
    },
  });
  return sessMapUI;
}
async function loadRavenStats(addr, fresh) {
  const box = $('statsBody'); if (!box) return;
  const sm0 = sessMapEnsure(); if (sm0) sm0.hide();   // t1626u

  if (!addr) { box.innerHTML = "<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0209"))+"</span>"+(" "+globalThis.SpaceHuntI18n.ht("m0210")); return; }
  const life = lifeGet(addr);
  const local = "<p class=\"dim\" style=\"margin:10px 0 2px\">"+(globalThis.SpaceHuntI18n.ht("m0211"))+"</p><table>" +
    // t1643u: hide «Заходов игроком» (life.games still counted, not shown)
    "<tr><td>"+(globalThis.SpaceHuntI18n.ht("m1420",{p0:(fmtCoins(life.looted))}))+"</td><td class=\"n grn\">"+(fmtCoins(life.looted))+"</td></tr>" +
    "<tr><td>"+(globalThis.SpaceHuntI18n.ht("m1421",{p0:(fmtCoins(life.unloaded))}))+"</td><td class=\"n grn\">"+(fmtCoins(life.unloaded))+"</td></tr>" +
    "<tr><td>"+(globalThis.SpaceHuntI18n.ht("m1422",{p0:(fmtCoins(life.lost))}))+"</td><td class=\"n red\" id=\"lifeLostVal\">"+(fmtCoins(life.lost))+"</td></tr></table>";
  box.innerHTML = icons(globalThis.SpaceHuntI18n.t("m0216")) + local;
  loadRavenStats.cur = addr;
  let j = null;
  try { const r = await fetch('/api/raven-stats?address=' + encodeURIComponent(addr) + (fresh ? '&t=' + Date.now() : '')); j = await r.json(); } catch (e) { j = { ok: false, error: String(e.message || e) }; }
  if (loadRavenStats.cur !== addr) return;
  if (!j || !j.ok) { const busy = j && j.error === 'ledger-busy'; const msg = globalThis.SpaceHuntI18n.t(busy ? "stats.ledgerBusy" : (j && j.error === 'bad-address' ? "m1423" : "stats.ledgerUnavailable")); box.innerHTML = "<span class=\"red\">"+msg+"</span>"+globalThis.SpaceHuntI18n.t("m0218") + local; return; }
  const empty = !j.tickets.count && !j.next.count && !j.refunds.count && !j.payouts.count;
  const net = j.netXah;
  box.innerHTML =
    "<div class=\"src\">"+(globalThis.SpaceHuntI18n.ht("m0219",{p0:(j.network),p1:(j.networkId),p2:(C.short(j.address)),p3:(j.pool ? C.short(j.pool) : globalThis.SpaceHuntI18n.t("m1424")),p4:(j.scanned),p5:(j.complete ? '' : " · <span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m1425"))+"</span>"),p6:(j.notFound ? " · <span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m1426"))+"</span>" : '')}))+"</div>" +
    (empty ? "<p class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0220"))+"</p>" : '') +
    `<table>` +
    "<tr><td>"+(globalThis.SpaceHuntI18n.ht("m1427",{p0:(j.sessions)}))+"</td><td class=\"n\">"+(j.sessions)+"</td></tr>" +
    "<tr><td>"+(globalThis.SpaceHuntI18n.ht("m1428",{p0:(j.tickets.count),p1:(xahFmt(j.tickets.xah))}))+"</td><td class=\"n gold\">"+(j.tickets.count)+" · "+(xahFmt(j.tickets.xah))+" XAH</td></tr>" +
    // t1643u: hide «Билеты на следующую сессию»
    "<tr><td><b>"+(globalThis.SpaceHuntI18n.ht("m0224",{p0:(xahFmt(j.spentXah))}))+"</b></td><td class=\"n gold\">"+(xahFmt(j.spentXah))+" XAH</td></tr>" +
    "<tr><td>"+(globalThis.SpaceHuntI18n.ht("m1430",{p0:(j.refunds.count),p1:(xahFmt(j.refunds.xah))}))+"</td><td class=\"n\">"+(j.refunds.count)+" · "+(xahFmt(j.refunds.xah))+" XAH</td></tr>" +
    "<tr><td><b>"+(globalThis.SpaceHuntI18n.ht("m0226",{p0:(fmtCoins(j.lootWithdrawnCoins)),p1:(j.payouts.count),p2:(xahFmt(j.payouts.xah))}))+"</b></td><td class=\"n grn\">"+(fmtCoins(j.lootWithdrawnCoins))+" · "+(j.payouts.count)+" · "+(xahFmt(j.payouts.xah))+" XAH</td></tr>" +
    "<tr><td>"+(globalThis.SpaceHuntI18n.ht("m1431",{p0:(net >= 0 ? 'grn' : 'red'),p1:(net >= 0 ? '+' : '−'),p2:(xahFmt(Math.abs(net)))}))+"</td><td class=\"n "+(net >= 0 ? 'grn' : 'red')+"\">"+(net >= 0 ? '+' : '−')+(xahFmt(Math.abs(net)))+" XAH</td></tr>" +
    // t1643u: hide «Первый / последний платёж» and the grey «Последние…» / bank-note block
    "</table>" + local;
  const sm = sessMapEnsure(); if (sm && addr && statsView.mode === 'me') sm.show();   // t1626u
}

function highlightHome() { for (const r of safeRings) { const n = world.byAddr[r.userData.addr]; r.visible = n === HOME || n.type === 'eye'; }
  for (const r of ringObjs) { const n = world.byAddr[r.userData.addr]; r.material = r.material.clone(); r.material.opacity = n === HOME ? 0.7 : n.type === 'eye' ? 0.35 : 0.16; } }
highlightHome();
function startSession() {
  if (!ROLE) ROLE = ticketGated() ? 'spectator' : 'hunter';
  if (ROLE === 'hunter' && ticketGated()) { ROLE = 'spectator'; log(globalThis.SpaceHuntI18n.t("m1434",{p0:(GATE_RU)}), 'red'); }
  $('start').style.display = 'none'; $('roleBox').style.display = 'none'; hideMenus(); hideDeathPanel();
  try { clearDeathSpectateUI({ fullHp: true, forceBannerHide: true }); } catch (_) { S.dead = false; } // t1057u
  // t973u: окно билета ДО S.started — иначе кадр(ы) с миром/звуком охоты под пустым экраном
  let resuming = false; try { resuming = sessionStorage.getItem('hunt.resuming') === '1'; } catch (_) {}
  if (resuming && isPsMode() && !PS_MODE.isActive()) { if (psSeatListed()) psResumeSince = performance.now(); else resuming = false; }   // t3050: in the persistent sector the resume flag is valid only with a node-listed seat (a stale flag skipped the ticket cover and left a bare scene)
  const entryPreview = C.sessionEntry({ intent: ROLE, solo: qs.get('solo') === '1', skipLobby: qs.get('skipLobby') === '1', noServer: sectorDown });
  const payNow = !entryPreview.local && ROLE === 'hunter' && !resuming;   // t1869u: unpaid hunter always covers the sector (do not wait for async ticketsLive); t833u resume still skips the ticket
  if (payNow) {
    showTicketPending();
    try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
    cloakHuntView(true);   // t1799: keep the live sector covered until the ticket is paid
  } else {
    cloakHuntView(false);   // t1021u: вход в сектор — показать WebGL
  }
  S.started = true; S.startedAt = performance.now(); if (!ticketsLive) localStorage.setItem('hunt.home', HOME.address);   // живые билеты: дом сохраняется только после оплаты (adoptHome)
  // t847: ☰ в HUD убрана — пауза только Esc
  if (ROLE !== 'spectator') lifeAdd('games', 1);
  S.repairUsed = false; S.vx = S.vy = S.vz = 0; S.auto = null;
  ensureSignedHome();   // t1097u: зритель/игрок у дока SignIn, не MAG
  spawnAt(HOME); S.pin = { x: S.x, y: S.y, z: S.z };
  // Охота стартует ТОЛЬКО по серверу: лобби 30 с (оплата) → проверка 20 с (допуск) → hunt для room.paid.
  // До welcome/phase от сервера игрок стоит в доке (role pending), зритель парит ×SPECTATOR_SPEED. Локальная мгновенная охота —
  // только явный офлайн ?solo=1 (без сети и билетов) или ?skipLobby=1, если сектор так и не ответил.
  const entry = FLOW.seatHunter() ? { ...entryPreview, local: false, phase: FLOW.sub || 'hunt', role: 'hunter' } : entryPreview;   // t2721u v3: a node-confirmed hunter seat (phase machine) enters as hunter; the static preview only for a seat the node has not confirmed
  if (entry.local) { startLocalHunt(); if (TRAILER) trailerPlace(); }
  else {
    S.phase = entry.phase; S.role = entry.role;
    S.clock = { left: entry.clockMs, at: performance.now(), w5: false, wait: true };
    log(globalThis.SpaceHuntI18n.t("m0232",{p0:(nm(HOME))})+" " + (S.role === 'spectator'
      ? globalThis.SpaceHuntI18n.t("m0233")
      : globalThis.SpaceHuntI18n.t("m0234",{p0:(Math.round(C.LOBBY_MS / 1000)),p1:(Math.round(C.VERIFY_MS / 1000))})), 'gold');
  }
  setTimeout(netConnect, 0);   // онлайн-охота воронов (если сервер /ws/hunt есть)
  showFlash(S.phase === 'hunt' ? globalThis.SpaceHuntI18n.t("m1435",{p0:(escT(nm(HOME)))}) : (S.role === 'spectator' ? globalThis.SpaceHuntI18n.t("m0236") : globalThis.SpaceHuntI18n.t("m0237")));
  // Игрок + живые билеты: окно оплаты сразу при входе (не ждём welcome, Xaman и первого движения).
  // Пока билет не пришёл — «готовим оплату…», QR/ссылка заполнятся по ticket-offer. Обзор мышью — кликом по космосу.
  if (!payNow) setTimeout(() => { try { requestLook(); } catch (_) {} }, 50);   // мышь сразу крутит обзор
  try { applyTouchUI(); } catch (_) {}   // t1072u/t1073u: стики сразу при входе (не ждать фазы hunt)
  try { syncScreen(); } catch (_) {}
}
// офлайн-охота без сервера: ?solo=1 всегда; ?skipLobby=1 — только пока сектор не ответил (сервер с SKIP_LOBBY=0 перепишет фазу)
function localHuntAllowed() { return C.sessionEntry({ intent: ROLE, solo: qs.get('solo') === '1', skipLobby: qs.get('skipLobby') === '1', noServer: sectorDown }).local; }
// t864u: трейлер — ставим корабль у ближайшего охраняемого клада (вне безопасных зон), носом на звезду: стражи сразу в агро
function trailerPlace() {
  const want = qs.get('trailerAt');
  const cand = world.treasures.filter(n => n.treasure && n.treasure.coins > 0 && n.treasure.guards > 0);
  const standoff = n => Math.max(planetR(n) + SHIP_PAD + 60, orbitR(n) + 420 * 0.55);   // t1381u: прежнее расстояние (0.55×старых 420), не растёт с R_AGGRO 1200
  const clear = n => { const d = standoff(n) + R_SAFE + 150; return [world.eye, HOME].every(z => !z || z === n ? z !== n : Math.hypot(C.wdelta(n.x, z.x), C.wdelta(n.y, z.y), n.z - z.z) > d); };
  const pool = cand.filter(clear);
  let n = want && world.byAddr[want] && cand.includes(world.byAddr[want]) ? world.byAddr[want] : null;
  if (!n) n = (pool.length ? pool : cand).slice().sort((a, b) => b.treasure.guards - a.treasure.guards || rel(a).d - rel(b).d)[0];
  if (!n) { log('trailer: no guarded treasure in world', 'red'); return; }
  const r = C.rngFor('trailer|' + n.address), a = r() * Math.PI * 2, D = standoff(n) + qn('trailerDist', 0);
  const c = lootPt(n);   // t916u рычаг 4: стражи кружат у капсулы — трейлер ставим у неё
  S.x = C.wrap(c.x + Math.cos(a) * D); S.y = C.wrap(c.y + Math.sin(a) * D); S.z = c.z + 25;
  const q = rel(c); S.yaw = Math.atan2(-q.dy, q.dx); S.pitch = Math.atan2(q.dz, Math.hypot(q.dx, q.dy));
  S.vx = S.vy = S.vz = 0; S.pin = { x: S.x, y: S.y, z: S.z }; camInit = false; orbitYaw = 0; orbitPitch = 0; lookPendYaw = lookPendPitch = 0;
  window.__trailer = { target: n.address, name: n.name || null, guards: n.treasure.guards, coins: n.treasure.coins, dist: Math.round(q.d), aggro: R_AGGRO };
  console.log('[trailer] at', window.__trailer);
}
function startLocalHunt() {
  const e = C.sessionEntry({ intent: ROLE, solo: true });
  S.phase = e.phase; S.role = e.role;
  S.clock = { left: C.HUNT_MS, at: 0, w5: false };
  try { gyroRecenterHorizon(); } catch (_) {}   // t1111u: горизонт при появлении в охоте
  log(globalThis.SpaceHuntI18n.t("m0238",{p0:(nm(HOME)),p1:(Math.round(C.HUNT_MS / 60000))}), 'grn');
}
// свободный полёт охотника — только когда сервер (или офлайн-режим) открыл hunt/extract и роль hunter.
// Зритель парит всегда (×SPECTATOR_SPEED). pending / ещё не принятый игрок в лобби и проверке стоит в доке.
const flightMode = () => C.flightMode({ started: S.started, ended: S.ended, dead: S.dead, role: S.role, phase: S.phase, intent: ROLE });
function huntFlight() { return flightMode() === 'free'; }
function flightPinned() { return flightMode() === 'pinned'; }   // pending / «Игрок» без подтверждённого билета в лобби и проверке
function repairCostNow() { return (net.rules && net.rules.repairCost != null) ? net.rules.repairCost : C.sessionRepairCost(); }
// прицел (#cross) только в активной игре: охота / экстракт — не в меню, лобби и проверке
// t763u: прицел D — фиксированный крест носа + плавающий квадрат «куда летит плазма» (та же формула, что у заряда)
// t857u: пиппер-треугольник — каждый кадр (раньше 10 Гц из hud() → рывки), сглаживание по времени (экспонента, не зависит от FPS)
const _pipV = new THREE.Vector3(); let pipX = null, pipY = null, pipHotT = 0, pipHot = false;
const PIP_SMOOTH = 14;   // 1/с — чем больше, тем плотнее за целью
function syncCrosshair(dt = 0.1) {
  const el = $('cross'), pp = $('pipper'), ln = $('pipLine');
  if (!el) return;
  const menuUp = ['mainMenu', 'leaveBox', 'soundBox', 'statsBox', 'profileBox', 'deathBox', 'authBox', 'dockWaitBox'].some(id => { const m = $(id); return m && m.style.display === 'flex'; });   // t764u: под меню прицел не виден
  const on = !menuUp && S.started && !S.ended && (S.phase === 'hunt' || S.phase === 'extract');
  el.style.display = on ? 'block' : 'none';
  if (!pp || !ln) return;
  if (!on) { pp.style.display = ln.style.display = 'none'; pipX = null; return; }
  const d = aimDir(null), bs = boltSpeed(), o = boltOrigin(d);
  const vx = d.x * bs + S.vx, vy = d.y * bs + S.vy, vz = d.z * bs + S.vz, sp = Math.hypot(vx, vy, vz) || 1;
  const t = PIP_DIST / sp;
  const px = o.x + vx * t, py = o.y + vy * t, pz = o.z + vz * t;
  _pipV.set(S.x + C.wdelta(S.x, px), pz, S.y + C.wdelta(S.y, py)).project(camera);
  if (_pipV.z > 1) { pp.style.display = ln.style.display = 'none'; return; }
  const tx = (_pipV.x + 1) / 2 * innerWidth, ty = (1 - _pipV.y) / 2 * innerHeight;
  if (pipX == null || Math.hypot(tx - pipX, ty - pipY) > innerWidth) { pipX = tx; pipY = ty; }
  else { const k = 1 - Math.exp(-PIP_SMOOTH * Math.max(0, dt)); pipX += (tx - pipX) * k; pipY += (ty - pipY) * k; }
  pp.style.display = ln.style.display = 'block';
  pp.style.transform = `translate3d(${pipX.toFixed(2)}px,${pipY.toFixed(2)}px,0)`;
  // красный, если под квадратом страж (~в радиусе попадания от точки)
  let hot = pipHot;
  if ((pipHotT -= dt) <= 0) { pipHotT = 0.1; hot = false;
  try { for (const e of chase.values()) { for (const g of e.guards) { if (!guardAlive(e, g)) continue; const r = guardRel(e, g); if (r.d > BOLT_RANGE) continue;
    _pipV.set(S.x + r.dx, S.z + r.dz, S.y + r.dy).project(camera);
    if (_pipV.z < 1 && Math.hypot((_pipV.x + 1) / 2 * innerWidth - pipX, (1 - _pipV.y) / 2 * innerHeight - pipY) < 24) { hot = true; break; } } if (hot) break; } } catch (_) {}
  pipHot = hot; }
  pp.classList.toggle('hot', hot);
  const cx = innerWidth / 2, cy = innerHeight * CROSS_Y, dx = pipX - cx, dy = pipY - cy, L = Math.hypot(dx, dy);
  ln.style.display = L > 14 ? 'block' : 'none';
  ln.style.width = L.toFixed(2) + 'px'; ln.style.transform = `translate3d(${cx}px,${cy}px,0) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
}
function canFightNow() {
  // t1103u: плазма/PvP и в extract (клад по-прежнему закрыт в lootNearest)
  if (!S.started || S.ended || S.dead || S.role !== 'hunter') return false;
  return S.phase === 'hunt' || S.phase === 'extract';
}
function canDockAct() {
  if (!S.started || S.ended || S.dead || S.role !== 'hunter') return false;
  return S.phase === 'hunt' || S.phase === 'extract';
}
function fmtDur(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function flowOn() { return !NET_OFF && qs.get('solo') !== '1' && !!globalThis.SH_CLUSTER; }   // t2714u: online cluster session -> the flow owns phase + clock
function clockLeftMs() {
  if (flowOn()) { const f = FLOW.phase; if (f === FPH.LOBBY || f === FPH.VERIFY || f === FPH.HUNT) { const l = FLOW.left(); return l == null ? (f === FPH.VERIFY ? 0 : null) : l; } return S.clock ? 0 : null; }
  if (!S.clock) return null;
  if (S.clock.at) return Math.max(0, S.clock.left - (performance.now() - S.clock.at));
  return Math.max(0, S.clock.left);
}

// ---------- ввод ----------
const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.tagName === 'SELECT') return;
  // t824u B/F: F1 или ? — схема клавиш поверх игры; F3 — отладка
  if (e.code === 'F1' || (e.key === '?' && !/INPUT|TEXTAREA/.test(e.target.tagName))) { e.preventDefault(); toggleKeys(); return; }
  if (e.code === 'F3') { e.preventDefault(); DEBUG = !DEBUG; document.body.classList.toggle('dbg', DEBUG); showFlash(DEBUG ? globalThis.SpaceHuntI18n.t("m0239") : globalThis.SpaceHuntI18n.t("m0240")); return; }
  if (e.code === 'Escape' && document.body.classList.contains('showKeys')) { e.preventDefault(); document.body.classList.remove('showKeys'); return; }
  // t2725u (captain): Q HELD 4 s = final exit (live hunt anywhere, or the dock Exit); keyup / blur / hidden cancels (exitHoldCancel)
  if (e.code === 'KeyQ') { e.preventDefault(); if (!e.repeat) exitHoldStart(); return; }
  keys.add(e.code);
  if (e.code === 'KeyG') ringObjs.forEach(r => r.visible = !r.visible);
  if (e.code === 'KeyX') { S.vx = S.vy = S.vz = 0; S.auto = null; S.tgtManual = false; }
  if (e.code === 'Tab') { e.preventDefault(); selectNearestTreasure(); S.tgtManual = !!S.target; S.tgtHome = S.tgtHome && S.target === HOME; }   // t1228u: Tab found nothing → still the H pin (released with the autopilot)
  if (e.code === 'KeyH') { S.target = HOME; S.auto = HOME; S.tgtManual = true; S.tgtHome = true; }   // автопилот только домой, только H · t1228u: цель «дом» живёт, пока жив автопилот
  if (e.code === 'KeyE' && !e.repeat) lootNearest();
  if (e.code === 'KeyR' && !e.repeat) requestRepair();
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat && S.started && !S.ended) sfx('boost');
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) attack(); }
  if (e.code === 'KeyM') toggleMode();
  if (e.code === 'Escape') {
    const sum = $('summary'); if (sum && sum.style.display === 'flex') return;
    const auth = $('authBox');
    if (!(auth && auth.style.display === 'flex')) {
      e.preventDefault();
      if (leaveConfirmOpen()) { hideLeaveConfirm(); return; }   // t859u: Esc — отмена, остаёмся в паузе
      const mm = $('mainMenu'), open = mm && getComputedStyle(mm).display !== 'none';
      if (open && S.started && !S.ended && $('mmResume').style.display !== 'none') { hideMenus(); requestLook(); }   // t763u: второй Esc — назад в охоту
      else showMainMenu();
    }
  }
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyQ') exitHoldCancel(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) exitHoldCancel(); });
addEventListener('blur', () => { keys.clear(); exitHoldCancel(); });
// t1015u: заглушка до initTouchUI (иначе TDZ на click/pointerdown)
var touchPad = { want: false, on: false, moveX: 0, moveY: 0, lookX: 0, lookY: 0, boost: false, fireHeld: false, ids: new Map() };
// Обзор: pointer lock — мышь крутит курс корабля. ПКМ удержание — свободный обзор вокруг корпуса (курс не трогаем).
// ЛКМ при lock — плазма. Первый клик по canvas захватывает мышь.
const LOOK_SENS = 0.0018;   // чуть мягче — меньше рывок на резком флике
const LOOK_CLAMP = 60;      // px за событие
const LOOK_SPIKE = 200;     // явный глюк OS/lock — выкинуть
const ORBIT_SENS = 0.0035;  // свободный обзор быстрее курса — удобнее осматривать
let lookArmedAt = 0;
// t1677u: мышь в курс — не по событию, а в кадре. События мыши приходят неровно относительно кадров
// (то 2, то 3 пакета за кадр, то ни одного) → шаг поворота камеры скакал от кадра к кадру — «дёргается при повороте».
// Свободный обзор (ПКМ) был гладким, т.к. камера там сглажена. Теперь накопленный поворот отдаём в курс
// экспонентой по dt (τ = 1/LOOK_SMOOTH_K ≈ 25 мс): весь поворот доходит полностью, чувствительность та же,
// прицел/плазма/камера/корпус видят один и тот же курс в кадре.
var lookPendYaw = 0, lookPendPitch = 0;
const LOOK_SMOOTH_K = 40;
function clearLookPend() { lookPendYaw = 0; lookPendPitch = 0; }
function drainLook(dt) {
  if (lookPendYaw === 0 && lookPendPitch === 0) return;
  if (S.auto) { clearLookPend(); return; }
  const k = dt > 0 ? 1 - Math.exp(-LOOK_SMOOTH_K * dt) : 0;
  let ay = lookPendYaw * k, ap = lookPendPitch * k;
  if (Math.abs(lookPendYaw - ay) < 2e-5) ay = lookPendYaw;
  if (Math.abs(lookPendPitch - ap) < 2e-5) ap = lookPendPitch;
  lookPendYaw -= ay; lookPendPitch -= ap;
  S.yaw += ay;
  S.pitch = Math.max(-1.2, Math.min(1.2, S.pitch + ap));
}
function canvasLocked() { return document.pointerLockElement === canvas; }
function requestLook() {
  if (canvasLocked()) return;
  if (touchPad.want) return;   // t1015u: на таче без pointer lock
  // без unadjustedMovement: на Windows raw-delta часто даёт рваный обзор
  canvas.requestPointerLock();
}
canvas.addEventListener('click', e => { if (touchPad.want) return; if (!canvasLocked()) requestLook(); });
canvas.addEventListener('pointerdown', e => {
  if (touchPad.want && e.pointerType !== 'mouse') return;   // t1015u: огонь/обзор — стики и кнопки
  if (e.button === 2) {
    e.preventDefault();
    rmbLook = true;
    if (!canvasLocked()) requestLook();
    return;
  }
  if (e.button !== 0) return;
  if (!canvasLocked()) { requestLook(); return; }
  if (rmbLook) return;   // при свободном обзоре ЛКМ не стреляет — меньше случайных выстрелов
  attack();
});
addEventListener('pointerup', e => { if (e.button === 2) rmbLook = false; });
addEventListener('blur', () => { rmbLook = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (!canvasLocked() || document.hidden) return;
  if (performance.now() < lookArmedAt) return;
  let dx = e.movementX, dy = e.movementY;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  if (dx === 0 && dy === 0) return;
  // одиночный огромный пакет после клавиш/focus — не крутим
  if (Math.abs(dx) > LOOK_SPIKE || Math.abs(dy) > LOOK_SPIKE) return;
  if (dx > LOOK_CLAMP) dx = LOOK_CLAMP; else if (dx < -LOOK_CLAMP) dx = -LOOK_CLAMP;
  if (dy > LOOK_CLAMP) dy = LOOK_CLAMP; else if (dy < -LOOK_CLAMP) dy = -LOOK_CLAMP;
  if (rmbLook) {
    orbitYaw -= dx * ORBIT_SENS;
    orbitPitch -= dy * ORBIT_SENS;
    orbitPitch = Math.max(-1.35, Math.min(1.35, orbitPitch));
    return;
  }
  if (S.auto) S.auto = null;
  lookPendYaw -= dx * LOOK_SENS;     // t1677u: копим, курс поворачивается в кадре (drainLook)
  lookPendPitch -= dy * LOOK_SENS;
});
// меню поверх игры (гибель / итоги / локаут) — сразу отпустить мышь, без Esc (капитан t640u)
function releaseLookForMenu() { rmbLook = false; clearLookPend(); try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); }; } catch (_) {} syncLookCursor(); }
function syncLookCursor() {
  const locked = canvasLocked();
  const touch = !!touchPad.want;
  document.body.classList.toggle('looking', locked || (touch && S && S.started && !S.ended));
  canvas.style.cursor = locked || touch ? 'none' : 'default';
  const cr = $('cross'); if (cr) cr.style.opacity = (locked || touch) ? '1' : '0.55';
}
document.addEventListener('pointerlockchange', () => {
  syncLookCursor();
  // t763u: браузер съедает первый Esc на выход из pointer lock — keydown не приходит. Потеря lock не нами = Esc → сразу пауза.
  if (!canvasLocked() && performance.now() - _selfUnlock > 400 && S.started && !S.ended && !document.hidden) {
    const mm = $('mainMenu'); if (!(mm && getComputedStyle(mm).display !== 'none')) showMainMenu();
  }
  if (canvasLocked()) {
    lookArmedAt = performance.now() + 160;
    showFlash(globalThis.SpaceHuntI18n.t("m0241"));
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) lookArmedAt = performance.now() + 200;
});
// t1328u: вернулся из Xaman/фона, а сокет сектора уже закрыт (ретраи могли кончиться в фоне) — сразу переподключиться тем же вороном
document.addEventListener('visibilitychange', () => {
  if (document.hidden || net.ws || !S.started || S.ended) return;
  if (net.rejected || net.kicked || net.locked || net.sessionOver || net.left || net.updateRequired) return;
  net.retry = 0; try { netConnect(); } catch (_) {}
});
// t1378u: вернулся (Xaman/фон) и вне сессии, а место оплачено — войти охотником
document.addEventListener('visibilitychange', () => { if (!document.hidden && !(S.started && !S.ended)) void autoEnterPaidSeat('visible'); });
syncLookCursor();   // старт без lock — курсор виден для меню

// ---------- t1015u B: twin sticks (touch / coarse) ----------
// Левый MOVE, правый LOOK, FIRE у большого пальца, BOOST hold, LOOT = E.
// Pointer Lock на таче не просим. ?touch=1 принуд. / ?touch=0 выкл.
const TOUCH_FORCE = qs.get('touch');   // '1' | '0' | null
// t1169u: ручной режим стиков (меню). Приоритет: URL ?touch=0/1 > ручной ON/OFF > AUTO (как раньше). Хранится локально на устройстве, без кошелька.
const TOUCH_PREF_KEY = 'sh_touchMode';
// Выбор живёт в памяти (читается из хранилища один раз); запись — best-effort: если хранилище заблокировано, переключатель всё равно работает в этой вкладке.
let _touchPref = (() => { try { const v = localStorage.getItem(TOUCH_PREF_KEY); return v === 'on' || v === 'off' ? v : 'auto'; } catch (_) { return 'auto'; } })();
function touchPref() { return _touchPref; }
function setTouchPref(v) { _touchPref = v === 'on' || v === 'off' ? v : 'auto'; try { if (_touchPref !== 'auto') localStorage.setItem(TOUCH_PREF_KEY, _touchPref); else localStorage.removeItem(TOUCH_PREF_KEY); } catch (_) {} }
function touchAutoAllowed() { return TOUCH_FORCE !== '0' && !(TOUCH_FORCE !== '1' && touchPref() === 'off'); }
Object.assign(touchPad, {
  want: false, on: false,
  moveX: 0, moveY: 0,   // -1..1 (x=strafe A/D, y=thrust W/S; +y = вперёд)
  lookX: 0, lookY: 0,   // -1..1 удержание стика (fallback)
  lookDX: 0, lookDY: 0, // t1056u: relative LOOK drag px
  boost: false, fireHeld: false,
  ids: new Map(),       // pointerId → 'move'|'look'|'fire'|'boost'
});
function detectTouchWant() {
  if (TOUCH_FORCE === '0') return false;
  if (TOUCH_FORCE === '1') return true;
  // t1054: любой тач-capable → стики (Brave «сайт для ПК» / Windows UA / fine pointer больше не прячут)
  try {
    if ((navigator.maxTouchPoints || 0) > 0) return true;
    if ('ontouchstart' in window) return true;
    if (window.matchMedia && (matchMedia('(pointer: coarse)').matches || matchMedia('(any-pointer: coarse)').matches)) return true;
    if (window.matchMedia && matchMedia('(hover: none)').matches) return true;
    if (/Android|iPhone|iPad|iPod|Tablet|Mobile|Silk|Kindle/i.test(navigator.userAgent || '')) return true;
  } catch (_) {}
  try { if (sessionStorage.getItem('sh_touchSeen') === '1') return true; } catch (_) {}
  return false;
}
// t1052: класс устройства phone|tablet|desktop по данным браузера (UA-CH → медиа+экран → UA)
const DEVICE_FORCE = qs.get('device');   // 'phone' | 'tablet' | 'desktop' | null
function detectDeviceClass() {
  if (DEVICE_FORCE === 'phone' || DEVICE_FORCE === 'tablet' || DEVICE_FORCE === 'desktop') return DEVICE_FORCE;
  const ua = navigator.userAgent || '';
  const mtp = navigator.maxTouchPoints || 0;
  const mm = q => { try { return !!(window.matchMedia && matchMedia(q).matches); } catch (_) { return false; } };
  const coarse = mm('(pointer: coarse)') || mm('(any-pointer: coarse)');
  const noHover = mm('(hover: none)');
  const sw = (screen && screen.width) || innerWidth, sh = (screen && screen.height) || innerHeight;
  const shortSide = Math.min(sw, sh), longSide = Math.max(sw, sh);
  // 1) явные UA-признаки
  if (/iPhone|iPod/i.test(ua)) return 'phone';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && mtp > 1)) return 'tablet';   // iPadOS «desktop» UA
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) && shortSide < 600 ? 'phone' : (/Mobile/i.test(ua) ? 'phone' : 'tablet');
  if (/Tablet|PlayBook|Silk|Kindle|SM-T|Tab\b/i.test(ua)) return 'tablet';
  // 2) UA Client Hints (Chromium)
  const uad = navigator.userAgentData;
  if (uad && typeof uad.mobile === 'boolean' && uad.mobile) return shortSide >= 600 ? 'tablet' : 'phone';
  // 3) медиа + физический экран
  if (coarse && (noHover || mtp > 0)) return shortSide >= 600 && longSide >= 900 ? 'tablet' : 'phone';
  if (/Mobile|Opera Mini|IEMobile/i.test(ua)) return 'phone';
  // t1053: тач без Windows (Android/iPad в «версии для ПК», Linux/X11 UA) → планшет/телефон
  if ((mtp > 0 || 'ontouchstart' in window) && !/Windows NT/i.test(ua)) return shortSide >= 600 ? 'tablet' : 'phone';
  return 'desktop';
}
function applyDeviceClass() {
  const d = detectDeviceClass();
  const h = document.documentElement;
  h.dataset.device = d;
  for (const c of ['dev-phone', 'dev-tablet', 'dev-desktop']) h.classList.toggle(c, c === 'dev-' + d);
  window.__deviceClass = d;
  // UA-CH high-entropy: уточнить модель (async, если есть)
  try {
    const uad = navigator.userAgentData;
    if (uad && uad.getHighEntropyValues && !DEVICE_FORCE && !applyDeviceClass._he) {
      applyDeviceClass._he = 1;
      uad.getHighEntropyValues(['formFactors', 'model']).then(v => {
        const ff = (v.formFactors || []).map(x => String(x).toLowerCase());
        let nd = null;
        if (ff.includes('tablet')) nd = 'tablet';
        else if (ff.includes('mobile')) nd = 'phone';
        else if (ff.includes('desktop') && !(navigator.maxTouchPoints > 0)) nd = 'desktop';
        if (nd && nd !== window.__deviceClass) { window.__deviceHE = nd; try { applyTouchUI(); } catch (_) {} }
      }).catch(() => {});
    }
  } catch (_) {}
  if (window.__deviceHE && !DEVICE_FORCE) { h.dataset.device = window.__deviceHE; window.__deviceClass = window.__deviceHE;
    for (const c of ['dev-phone', 'dev-tablet', 'dev-desktop']) h.classList.toggle(c, c === 'dev-' + window.__deviceHE); }
  try { const t = document.getElementById('devTag'); if (t) t.textContent = '· ' + ({ phone: globalThis.SpaceHuntI18n.t("m0242"), tablet: globalThis.SpaceHuntI18n.t("m0243"), desktop: globalThis.SpaceHuntI18n.t("m0244") }[window.__deviceClass] || ''); } catch (_) {}
  return window.__deviceClass;
}
function renderTouchPref() {
  const b = document.getElementById('mmTouch'); if (!b) return;
  const p = touchPref();
  for (const s of b.querySelectorAll('[data-touch-mode]')) s.hidden = s.getAttribute('data-touch-mode') !== p;
  b.setAttribute('aria-pressed', p === 'auto' ? 'mixed' : String(p === 'on'));
}
function cycleTouchPref() { const p = touchPref(); setTouchPref(p === 'auto' ? 'on' : p === 'on' ? 'off' : 'auto'); applyTouchUI(); }
function touchBusy() { return !!touchPad.want; }
function touchThrusting() { return touchBusy() && (Math.abs(touchPad.moveX) > 0.12 || Math.abs(touchPad.moveY) > 0.12); }
function touchBoosting() { return touchBusy() && touchPad.boost; }
// t1064u: BOOST горит/работает только при удержании BOOST И стика MOVE; отпустил MOVE — boost выкл (до нового нажатия)
function touchMoveHeld() { try { for (const k of touchPad.ids.values()) if (k === 'move') return true; } catch (_) {} return false; }
function syncTouchBoost() {
  const was = !!touchPad.boost;
  if (touchPad.boostBtn && !touchMoveHeld()) touchPad.boostBtn = false;   // стоп движения гасит до нового тапа
  touchPad.boost = !!touchPad.boostBtn;
  const el = document.getElementById('tBoost'); if (el) el.classList.toggle('on', touchPad.boost);
  if (touchPad.boost && !was && S && S.started && !S.ended) { try { sfx('boost'); } catch (_) {} if (S.auto) S.auto = null; }
}
function bindBoostBtn(el) {
  if (!el) return;
  const down = e => {
    if (!touchUIActive()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    touchPad.boostBtn = touchMoveHeld() ? !touchPad.boostBtn : false; syncTouchBoost();   // t1065: тап — залип/снять, пока держишь MOVE
  };
  const up = () => {};
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}
function ensureTouchUIDOM() {
  // t1054: если разметку сожрали — собрать стики сами (раньше CSS/JS были, а #touchUI в HTML не было)
  let ui = $('touchUI');
  if (ui) {
    // t1056u: зоны динамических стиков
    if (!$('tMoveZone')) {
      const zl = document.createElement('div'); zl.id = 'tMoveZone'; zl.className = 'tZone tZoneL'; zl.setAttribute('aria-hidden', 'true');
      const zr = document.createElement('div'); zr.id = 'tLookZone'; zr.className = 'tZone tZoneR'; zr.setAttribute('aria-hidden', 'true');
      ui.insertBefore(zr, ui.firstChild); ui.insertBefore(zl, ui.firstChild);
    }
    // t1059/t1060: BOOST = стик вперёд; GYRO = экранный toggle
    try {
      let b = $('tBoost');
      if (b && b.tagName !== 'BUTTON') {   // t1063: BOOST — кнопка (hold), не стик
        const d = document.createElement('button');
        d.type = 'button'; d.id = 'tBoost'; d.className = 'tBtn tBoostBtn'; d.setAttribute('aria-label', globalThis.SpaceHuntI18n.t("controls.boost")); d.textContent = globalThis.SpaceHuntI18n.t("controls.boost");
        b.replaceWith(d);
      }
      if (!$('tGyro')) {
        const g = document.createElement('button');
        g.type = 'button'; g.id = 'tGyro'; g.className = 'tBtn tGyroBtn'; g.setAttribute('aria-label', globalThis.SpaceHuntI18n.t("controls.gyro")); g.setAttribute('aria-pressed', 'false');
        g.textContent = globalThis.SpaceHuntI18n.t("controls.gyro");
        const loot = $('tLoot');
        if (loot) ui.insertBefore(g, loot); else ui.appendChild(g);
      }
    } catch (_) {}
    return ui;
  }
  ui = document.createElement('div');
  ui.id = 'touchUI';
  ui.setAttribute('aria-hidden', 'true');
  ui.innerHTML = '<div id="tMoveZone" class="tZone tZoneL" aria-hidden="true"></div><div id="tLookZone" class="tZone tZoneR" aria-hidden="true"></div>'
    + '<div id="tMove" class="tStick" role="presentation" aria-label="MOVE"><div class="tKnob"></div><span class="tLab">MOVE</span></div>'
    + '<div id="tLook" class="tStick" role="presentation" aria-label="LOOK"><div class="tKnob"></div><span class="tLab">LOOK</span></div>'
    + '<button type="button" id="tFire" class="tBtn" aria-label="FIRE">FIRE</button>'
    + "<button type=\"button\" id=\"tBoost\" class=\"tBtn tBoostBtn\" aria-label=\""+globalThis.SpaceHuntI18n.ht("controls.boost")+"\">"+globalThis.SpaceHuntI18n.ht("controls.boost")+"</button>"
    + "<button type=\"button\" id=\"tGyro\" class=\"tBtn tGyroBtn\" aria-label=\""+globalThis.SpaceHuntI18n.ht("controls.gyro")+"\" aria-pressed=\"false\">"+globalThis.SpaceHuntI18n.ht("controls.gyro")+"</button>"
    + '<button type="button" id="tLoot" class="tBtn" aria-label="LOOT">LOOT</button>';
  document.body.appendChild(ui);
  return ui;
}
function touchUIActive() {
  // t1869u: sticks only on hunt (paid seat) or explicit spectate — never leftover in lobby/paying/result
  if (!touchPad.want) return false;
  try { return touchAllowedFor(document.body.dataset.screen, document.body.dataset.overlay); } catch (_) {}
  if (!S || !S.started || S.ended) return false;
  return false;
}
function applyTouchUI() {
  applyDeviceClass();
  ensureTouchUIDOM();
  // t1054: maxTouchPoints/ontouchstart/tablet/phone/seen → стики; resize не гасит
  const pref = touchPref();
  touchPad.want = TOUCH_FORCE === '0' ? false : TOUCH_FORCE === '1' ? true : pref === 'off' ? false : pref === 'on' ? true
    : (detectTouchWant() || window.__deviceClass === 'tablet' || window.__deviceClass === 'phone' || !!touchPad._seen);
  try { renderTouchPref(); } catch (_) {}
  document.documentElement.classList.toggle('touchui', touchPad.want);
  document.body.classList.toggle('touchui', touchPad.want);
  const show = touchUIActive();
  document.body.classList.toggle('touchpad', show);
  try {
    document.body.dataset.touch = touchPad.want ? '1' : '0';
    document.body.dataset.device = window.__deviceClass || '';
    document.documentElement.dataset.touch = touchPad.want ? '1' : '0';
  } catch (_) {}
  const ui = $('touchUI'); if (ui) ui.setAttribute('aria-hidden', show ? 'false' : 'true');
  // combat: FIRE/BOOST/LOOT — живой охотник; GYRO — любой touch-охота (если не ?gyro=0)
  const combat = show && S.role === 'hunter' && !S.dead;
  for (const id of ['tFire', 'tBoost', 'tLoot']) { const el = $(id); if (el) el.classList.toggle('tHidden', !combat); }
  const gy = $('tGyro'); if (gy) gy.classList.toggle('tHidden', !show || (typeof GYRO_FORCE !== 'undefined' && GYRO_FORCE === '0'));
  if (touchPad.want) {
    try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); } } catch (_) {}
  } else {
    touchPad.moveX = touchPad.moveY = touchPad.lookX = touchPad.lookY = 0;
    touchPad.lookDX = touchPad.lookDY = 0;
    touchPad.boost = touchPad.fireHeld = false;
  }
  syncLookCursor();
  try { applyGyroUI(); } catch (_) {}
}
function stickSetKnob(stickEl, kn, x, y) {
  if (!kn || !stickEl) return;
  const R = stickEl.clientWidth * 0.28;
  kn.style.transform = `translate(${x * R}px,${y * R}px)`;
}
function stickPlace(el, clientX, clientY) {
  if (!el) return;
  const half = el.offsetWidth / 2 || 64;
  const x = Math.max(half, Math.min(innerWidth - half, clientX));
  const y = Math.max(half, Math.min(innerHeight - half, clientY));
  el.style.left = (x - half) + 'px';
  el.style.top = (y - half) + 'px';
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  el.classList.add('active');
}
function stickHome(el, kind) {
  if (!el) return;
  el.classList.remove('active');
  el.style.left = el.style.top = el.style.right = el.style.bottom = '';
  // CSS defaults restore; clear inline so tablet/phone media apply
  el.removeAttribute('style');
  // re-apply only transform-reset via knob
  const kn = el.querySelector('.tKnob'); if (kn) kn.style.transform = '';
}

const GYRO_MOVE_SNAP_DEG = 35;   // t1395u: near-vertical cone — visual snap; value already uses Y only
function gyroMoveLane() { try { return !!(typeof gyroPad !== 'undefined' && gyroPad.want); } catch (_) { return false; } }
const STICK_DEAD = 0.14;
function bindDynamicStick(zoneId, stickId, kind) {
  const zone = $(zoneId), el = $(stickId);
  if (!zone || !el) return;
  const kn = el.querySelector('.tKnob');
  const onDown = e => {
    if (!touchUIActive()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // не перехватывать FIRE/BOOST-стик/GYRO/LOOT
    if (e.target && e.target.closest && e.target.closest('.tBtn, .tBoostStick, #tBoost, #tGyro, #tLoot, #tFire')) return;
    e.preventDefault(); e.stopPropagation();
    zone.setPointerCapture(e.pointerId);
    touchPad.ids.set(e.pointerId, kind);
    stickPlace(el, e.clientX, e.clientY);
    el._ox = e.clientX; el._oy = e.clientY;
    el._lx = e.clientX; el._ly = e.clientY;
    if (kind === 'move') { touchPad.moveX = touchPad.moveY = 0; try { setTimeout(syncTouchBoost, 0); } catch (_) {} }
    else { touchPad.lookX = touchPad.lookY = 0; touchPad.lookDX = touchPad.lookDY = 0; }
    stickSetKnob(el, kn, 0, 0);
  };
  const move = e => {
    if (touchPad.ids.get(e.pointerId) !== kind) return;
    const ox = el._ox, oy = el._oy;
    const half = Math.max(40, el.offsetWidth * 0.5);
    let dx = (e.clientX - ox) / half, dy = (e.clientY - oy) / half;
    const m = Math.hypot(dx, dy);
    // continue outside circle: clamp to unit for value, knob follows clamp
    let kx = dx, ky = dy; if (m > 1) { kx /= m; ky /= m; }
    const dead = STICK_DEAD;
    if (kind === 'move') {
      const dead = STICK_DEAD;
      if (gyroMoveLane()) {
        // t1395u: GYRO on → throttle only. Ignore X (strafe). Near-vertical (±35°) snaps the knob to the lane.
        const vy = Math.abs(ky) < dead ? 0 : ky;
        touchPad.moveX = 0;
        touchPad.moveY = -vy;
        const fromVert = Math.atan2(Math.abs(kx), Math.max(1e-6, Math.abs(ky))) * 180 / Math.PI;
        const knx = (fromVert <= GYRO_MOVE_SNAP_DEG) ? 0 : 0;   // always lane-locked; cone documented for later tweak
        stickSetKnob(el, kn, knx, ky);
        if (S.auto && vy) S.auto = null;
      } else {
        const vx = Math.abs(kx) < dead ? 0 : kx;
        const vy = Math.abs(ky) < dead ? 0 : ky;
        touchPad.moveX = vx; touchPad.moveY = -vy;
        stickSetKnob(el, kn, kx, ky);
        if (S.auto && (vx || vy)) S.auto = null;
      }
    } else {
      // t1056u: LOOK — relative drag (как мышь): дельта пальца → накопленный lookDX/DY
      const rdx = e.clientX - (el._lx || e.clientX), rdy = e.clientY - (el._ly || e.clientY);
      el._lx = e.clientX; el._ly = e.clientY;
      touchPad.lookDX = (touchPad.lookDX || 0) + rdx;
      touchPad.lookDY = (touchPad.lookDY || 0) + rdy;
      // визуал стика — от точки касания (feedback), не rate
      stickSetKnob(el, kn, kx, ky);
      touchPad.lookX = kx; touchPad.lookY = ky; // fallback rate if relative empty
      if (S.auto) S.auto = null;
    }
  };
  const up = e => {
    if (touchPad.ids.get(e.pointerId) !== kind) return;
    touchPad.ids.delete(e.pointerId);
    if (kind === 'move') { touchPad.moveX = touchPad.moveY = 0; try { setTimeout(syncTouchBoost, 0); } catch (_) {} }
    else { touchPad.lookX = touchPad.lookY = 0; touchPad.lookDX = touchPad.lookDY = 0; }
    stickSetKnob(el, kn, 0, 0);
    stickHome(el, kind);
  };
  zone.addEventListener('pointerdown', onDown);
  zone.addEventListener('pointermove', move);
  zone.addEventListener('pointerup', up);
  zone.addEventListener('pointercancel', up);
  zone.addEventListener('lostpointercapture', up);
  // также на самом стике (если палец попал на видимый)
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}
// t1060u: BOOST = стик; форсаж пока толкаешь ВПЕРЁД (knob вверх), подсветка при удержании
function bindBoostStick(el) {
  if (!el) return;
  const kn = el.querySelector('.tKnob');
  const BOOST_FWD = 0.32; // порог «вперёд»
  const down = e => {
    if (!touchUIActive()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('.tBtn')) return;
    e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    el._ox = e.clientX; el._oy = e.clientY;
    el.classList.add('active', 'pressed');
    stickSetKnob(el, kn, 0, 0);
    touchPad.boost = false;
  };
  const move = e => {
    if (el._ox == null) return;
    e.preventDefault();
    const half = Math.max(28, el.offsetWidth * 0.5);
    let dx = (e.clientX - el._ox) / half, dy = (e.clientY - el._oy) / half;
    const m = Math.hypot(dx, dy);
    let kx = dx, ky = dy; if (m > 1) { kx /= m; ky /= m; }
    // экран: вверх = отрицательный dy → вперёд корабля
    const fwd = -ky;
    stickSetKnob(el, kn, kx, ky);
    const was = touchPad.boost;
    touchPad.boost = fwd >= BOOST_FWD;
    el.classList.toggle('on', touchPad.boost);
    if (touchPad.boost && !was && S.started && !S.ended) try { sfx('boost'); } catch (_) {}
    if (S.auto && touchPad.boost) S.auto = null;
  };
  const up = () => {
    el._ox = el._oy = null;
    touchPad.boost = false;
    el.classList.remove('active', 'pressed', 'on');
    stickSetKnob(el, kn, 0, 0);
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}
// t1060u: экранный GYRO — tap toggle (подсветка .on); ?gyro=0 блокирует
function bindGyroPad(el) {   // t1062: GYRO — обычная кнопка, toggle по click; все touch/pointer события глушим тут
  if (!el) return;
  const swallow = e => { try { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } catch (_) {} };
  ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(t => el.addEventListener(t, swallow, { passive: false }));
  let lastAt = 0;
  const tap = e => {
    swallow(e);
    try {
      if (!touchUIActive()) return;
      if (typeof GYRO_FORCE !== 'undefined' && GYRO_FORCE === '0') return;
      const now = performance.now(); if (now - lastAt < 250) return; lastAt = now;
      if (gyroPad.want && !gyroPad.on) gyroPrefSet(true); else gyroPrefSet(!gyroPad.want);   // t1074: «GYRO…» ждёт разрешения → тап = запрос
      try { sfx('click'); } catch (_) {}
    } catch (err) { try { gyroPad.want = false; gyroPad.on = false; applyGyroUI(); } catch (_) {} }
  };
  el.addEventListener('click', tap);
  // touchend без click (preventDefault глушит синтетический click) → toggle тут
  el.addEventListener('touchend', tap, { passive: false });
}

function bindHoldBtn(el, on, off) {
  if (!el) return;
  const down = e => {
    if (!touchUIActive()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    el.classList.add('on'); try { on(e); } catch (_) {}
  };
  const up = e => { el.classList.remove('on'); try { off(e); } catch (_) {} };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}
// ---------- t1056u: гироскоп как ОПЦИЯ (default OFF) — только fine look ----------
const GYRO_FORCE = qs.get('gyro'); // '1' | '0' | null
const gyroPad = { want: false, on: false, perm: null, alpha0: null, beta0: null, gamma0: null, dYaw: 0, dPitch: 0 };
function gyroPrefGet() {
  if (GYRO_FORCE === '0') return false;
  if (GYRO_FORCE === '1') return true;
  try { return localStorage.getItem('hunt.gyro') === '1'; } catch (_) { return false; }
}
function gyroPrefSet(on) {
  if (GYRO_FORCE === '0') on = false;
  else if (GYRO_FORCE === '1') on = true;
  gyroPad.want = !!on;
  try { if (GYRO_FORCE == null) localStorage.setItem('hunt.gyro', on ? '1' : '0'); } catch (_) {}
  applyGyroUI();
  if (on) { try { gyroEnable(true).catch(() => { gyroPad.want = false; gyroPad.on = false; applyGyroUI(); }); } catch (_) {} } else gyroDisable();
}
function gyroSettingsOffered() {
  // t1611u: Sound-panel gyro only on real mobile/tablet, not PC
  // touch laptop / any-pointer:coarse / ontouchstart / maxTouchPoints alone are not enough
  // show: UA mobile, or (pointer:coarse AND hover:none), or iOS requestPermission
  // ?gyro=0/1 still offers the block so the URL param remains usable
  try {
    if (typeof GYRO_FORCE !== 'undefined' && (GYRO_FORCE === '1' || GYRO_FORCE === '0')) return true;
    const ua = navigator.userAgent || '';
    try {
      const uad = navigator.userAgentData;
      if (uad && uad.mobile === true) return true;
    } catch (_) {}
    if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|IEMobile|Opera Mini|webOS|BlackBerry/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true; // iPadOS desktop UA
    const mm = q => { try { return !!(window.matchMedia && matchMedia(q).matches); } catch (_) { return false; } };
    if (mm('(pointer: coarse)') && mm('(hover: none)')) return true;
    if (gyroIsIOS() && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') return true;
  } catch (_) {}
  return false;
}
function applyGyroSettingsVisibility() {
  const box = $('gyroSettings'); if (!box) return;
  box.hidden = !gyroSettingsOffered();
}
function applyGyroUI() {
  applyGyroSettingsVisibility();
  const on = !!gyroPad.want;
  const live = on && !!gyroPad.on;
  const c = $('gyroToggle'); if (c) c.checked = on;
  const t = $('gyroTag'); if (t) t.textContent = on ? (live ? globalThis.SpaceHuntI18n.t("m0245") : globalThis.SpaceHuntI18n.t("m0246")) : '';
  const g = $('tGyro');
  if (g) {
    g.classList.toggle('on', on);
    g.classList.toggle('live', live);
    g.setAttribute('aria-pressed', on ? 'true' : 'false');
    g.textContent = on ? (live ? globalThis.SpaceHuntI18n.t("controls.gyro")+"●" : globalThis.SpaceHuntI18n.t("controls.gyro")+"?") : globalThis.SpaceHuntI18n.t("controls.gyro");
  }
  const mv = $('tMove'); if (mv) mv.classList.toggle('gyroLane', on);
  try { document.body.classList.toggle('gyroLane', on); } catch (_) {}
}
function gyroIsIOS() {
  try { return /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch (_) { return false; }
}
function gyroIsAndroid() {
  try { return /Android/i.test(navigator.userAgent || ''); } catch (_) { return false; }
}
function gyroAndroidSensorsHint() {
  // Chromium/Gecko Android: датчики часто выключены в Site settings (Brave default Block; Ask/Allow в новых сборках)
  return globalThis.SpaceHuntI18n.t("m0247");
}
async function gyroQuerySensorDenied() {
  try {
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') return null;
    let sawDenied = false, sawGranted = false;
    for (const name of ['accelerometer', 'gyroscope', 'magnetometer']) {
      try {
        const r = await navigator.permissions.query({ name });
        if (!r || !r.state) continue;
        if (r.state === 'denied') sawDenied = true;
        if (r.state === 'granted') sawGranted = true;
      } catch (_) {}
    }
    if (sawDenied && !sawGranted) return true;
    if (sawGranted) return false;
  } catch (_) {}
  return null;
}
async function gyroEnable(fromGesture) {   // t1074/t1075/t1076: жест → requestPermission если есть; Android — probe + подсказка Site settings
  if (!gyroPad.want) return;
  const off = (msg, keepPref) => { gyroPad.on = false; gyroPad.want = false; if (!keepPref) { try { if (GYRO_FORCE == null) localStorage.setItem('hunt.gyro', '0'); } catch (_) {} } applyGyroUI(); if (msg) { try { showFlash(msg); } catch (_) {} } };
  const softBlock = (msg) => { gyroPad.on = false; applyGyroUI(); if (msg) { try { showFlash(msg); } catch (_) {} } }; // want остаётся — повторный тап GYRO?
  if (window.isSecureContext === false) return off(globalThis.SpaceHuntI18n.t("m0248"), true);
  if (typeof DeviceOrientationEvent === 'undefined') return off(globalThis.SpaceHuntI18n.t("m0249"), true);
  const DOE = DeviceOrientationEvent, DME = (typeof DeviceMotionEvent !== 'undefined') ? DeviceMotionEvent : null;
  const ios = gyroIsIOS(), android = gyroIsAndroid();
  if (!android && typeof DOE.requestPermission === 'function' && gyroPad.perm !== 'granted') { // t1077: на Android requestPermission НЕ зовём (Brave показывает «сайт не может запросить разрешение»)
    if (!fromGesture) { gyroPad.on = false; applyGyroUI(); return; } // без тапа нельзя — ждём GYRO
    let st;
    try {
      const p = DOE.requestPermission();            // синхронно внутри тапа (iOS / Ask на Android)
      try { if (DME && typeof DME.requestPermission === 'function') DME.requestPermission().catch(() => {}); } catch (_) {}
      st = await p;
    } catch (_) { return softBlock(android ? gyroAndroidSensorsHint() : globalThis.SpaceHuntI18n.t("m0250")); }
    gyroPad.perm = st;
    if (st !== 'granted') {
      if (ios) return softBlock(globalThis.SpaceHuntI18n.t("m0251"));
      if (android) return softBlock(gyroAndroidSensorsHint());
      return softBlock(globalThis.SpaceHuntI18n.t("m0252"));
    }
  } else if (android && fromGesture) {
    const denied = await gyroQuerySensorDenied();
    if (denied === true) return softBlock(gyroAndroidSensorsHint());
  }
  gyroPad.alpha0 = gyroPad.beta0 = gyroPad.gamma0 = null; gyroPad.ang0 = null;
  gyroPad.nullEvt = 0; gyroPad.lastEvt = 0; gyroPad.probeAt = performance.now();
  gyroPad.on = true; applyGyroUI();
  if (fromGesture) { try { showFlash(globalThis.SpaceHuntI18n.t("m0253")); } catch (_) {} }
  const t0 = gyroPad.probeAt;
  setTimeout(() => {
    try {
      if (!gyroPad.want || !gyroPad.on) return;
      if (gyroPad.lastEvt > t0) return; // реальные alpha/beta/gamma пришли
      const blocked = (gyroPad.nullEvt | 0) > 0 || android;
      if (blocked) softBlock(gyroAndroidSensorsHint());
      else softBlock(globalThis.SpaceHuntI18n.t("m0254"));
    } catch (_) {}
  }, 2000);
}
function gyroDisable() {
  gyroPad.on = false; gyroRecenterHorizon(); applyGyroUI();
}
function gyroRecenterHorizon() {   // t1111u: горизонт = поза при появлении в охоте (не лобби)
  gyroPad.alpha0 = gyroPad.beta0 = gyroPad.gamma0 = null; gyroPad.ang0 = null;
  gyroPad.dYaw = gyroPad.dPitch = 0;
}
function onDeviceOrient(e) {
  if (!gyroPad.want || !gyroPad.on) return;
  if (document.hidden) return;
  // Rotate device tilt into screen coordinates before applying yaw/pitch rates.
  const a = e.alpha, b = e.beta, g = e.gamma;
  if (![a, b, g].every(Number.isFinite)) { gyroPad.nullEvt = (gyroPad.nullEvt | 0) + 1; return; } // Brave/Chromium block → один null-event
  gyroPad.lastEvt = performance.now(); // t1076: probe и до старта охоты
  // t1111u: до охоты/экстракта горизонт не фиксируем (лобби/меню держат телефон иначе)
  if (!S || !S.started || S.ended) return;
  if (S.phase !== 'hunt' && S.phase !== 'extract') return;
  // малые дельты от калибровки; не primary move
  // t1065: оси по ориентации экрана (планшет/телефон в landscape: yaw←beta, pitch←gamma)
  const ang = ((screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (typeof window.orientation === 'number' ? window.orientation : 0)) | 0;
  if (gyroPad.alpha0 == null || gyroPad.ang0 !== ang) { gyroPad.ang0 = ang; gyroPad.alpha0 = a; gyroPad.beta0 = b; gyroPad.gamma0 = g; gyroPad.dYaw = gyroPad.dPitch = 0; return; }
  let dg = g - gyroPad.gamma0, db = b - gyroPad.beta0;
  if (ang === 90 || ang === -270) { const t = dg; dg = db; db = -t; }
  else if (ang === -90 || ang === 270) { const t = dg; dg = -db; db = t; }
  else if (ang === 180 || ang === -180) { dg = -dg; db = -db; }
  if (dg > 180) dg -= 360; if (dg < -180) dg += 360;
  if (db > 180) db -= 360; if (db < -180) db += 360;
  // t1111u: deadzone ~3.5°, clamp ±40°, выше rate — мелкий наклон даёт сильный look
  const dz = 3.5, cap = 40;
  if (Math.abs(dg) < dz) dg = 0; if (Math.abs(db) < dz) db = 0;
  dg = Math.max(-cap, Math.min(cap, dg));
  db = Math.max(-cap, Math.min(cap, db));
  gyroPad.dYaw = dg / cap;   // -1..1
  gyroPad.dPitch = db / cap;
}
function applyGyroLook(dt) {
  if (!gyroPad.want || !gyroPad.on) return;
  if (!S.started || S.ended) return;
  if (S.phase !== 'hunt' && S.phase !== 'extract') return;
  if (Math.abs(gyroPad.dYaw) < 0.02 && Math.abs(gyroPad.dPitch) < 0.02) return;
  const GYRO_RATE = 0.85; // t1111u: было 0.55 — чувствительнее к наклону
  S.yaw -= gyroPad.dYaw * GYRO_RATE * dt;
  S.pitch += gyroPad.dPitch * GYRO_RATE * dt;   // t1186u: наклон к себе → вверх, от себя → вниз (оси экрана уже повернуты выше)
}
function initGyro() {
  gyroPad.want = gyroPrefGet();
  applyGyroUI();
  const c = $('gyroToggle');
  if (c) c.addEventListener('change', () => gyroPrefSet(c.checked));
  try {
    const onGyroUi = () => applyGyroSettingsVisibility();
    matchMedia('(pointer: coarse)').addEventListener('change', onGyroUi);
    matchMedia('(any-pointer: coarse)').addEventListener('change', onGyroUi);
    matchMedia('(hover: none)').addEventListener('change', onGyroUi);
  } catch (_) {}
  addEventListener('deviceorientation', onDeviceOrient, true);
  if (gyroPad.want) void gyroEnable();
}

function resetTouchInput() {
  touchPad.ids.clear();
  touchPad.moveX = touchPad.moveY = touchPad.lookX = touchPad.lookY = 0;
  touchPad.lookDX = touchPad.lookDY = 0;
  touchPad.fireHeld = touchPad.boostBtn = touchPad.boost = false;
  for (const [id, kind] of [['tMove', 'move'], ['tLook', 'look']]) stickHome($(id), kind);
  $('tBoost')?.classList.remove('active', 'pressed', 'on');
  gyroRecenterHorizon();
}
function levelIdleTouchPitch(dt) {
  if (!touchUIActive() || S.auto || touchPad.fireHeld || document.hidden) return;
  if (touchPad.ids.size || touchPad.lookDX || touchPad.lookDY || touchPad.moveX || touchPad.moveY || touchPad.lookX || touchPad.lookY) return;
  if (canvasLocked() || rmbLook || keys.has('ArrowUp') || keys.has('ArrowDown')) return;
  if (gyroPad.want && gyroPad.on && Math.abs(gyroPad.dPitch) >= 0.02) return;
  S.pitch *= Math.exp(-4 * Math.max(0, dt));
  if (Math.abs(S.pitch) < 0.0001) S.pitch = 0;
}
function initTouchUI() {
  ensureTouchUIDOM();
  bindDynamicStick('tMoveZone', 'tMove', 'move');
  bindDynamicStick('tLookZone', 'tLook', 'look');
  bindHoldBtn($('tFire'), () => { touchPad.fireHeld = true; _touchFireAt = performance.now(); if (S.started && !S.ended && S.role === 'hunter' && !S.dead) attack(); }, () => { touchPad.fireHeld = false; });
  bindBoostBtn($('tBoost'));   // t1064: BOOST только пока держишь MOVE
  bindGyroPad($('tGyro'));
  bindHoldBtn($('tLoot'), () => { if (S.started && !S.ended) lootNearest(); }, () => {});
  // первый touch/pen на странице → включить схему даже если UA «desktop»
  // t1169u: + touchstart (касание пришло как pointerType=mouse); пассивно, без preventDefault; повтор безопасен; ручной OFF не перебивается
  const touchSeen = () => {
    if (!touchAutoAllowed()) return;
    if (!touchPad._seen) { touchPad._seen = true; try { sessionStorage.setItem('sh_touchSeen', '1'); } catch (_) {} }
    if (!touchPad.want) applyTouchUI();
  };
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.pointerType === 'pen') touchSeen(); }, { capture: true, passive: true });
  addEventListener('touchstart', touchSeen, { capture: true, passive: true });
  // блок pinch/scroll в охоте
  addEventListener('touchmove', e => {
    if (!touchUIActive()) return;
    if (e.target && e.target.closest && e.target.closest('.modal, #kScroll, #pfShips, input, textarea, select, a')) return;
    e.preventDefault();
  }, { passive: false });
  applyTouchUI();
  try {
    matchMedia('(pointer: coarse)').addEventListener('change', applyTouchUI);
    matchMedia('(hover: none)').addEventListener('change', applyTouchUI);
  } catch (_) {}
  addEventListener('resize', () => { applyTouchUI(); });
  addEventListener('blur', resetTouchInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetTouchInput(); });
  initGyro();
}
initTouchUI();
bindAimLockTaps();
function applyTouchLook(dt) {
  if (!S.started || S.ended) { applyGyroLook(dt); return; }
  if (touchBusy()) {
    // relative drag first (pixels → rad)
    const LOOK_PX = 0.0042; // ~как мышь
    if (touchPad.lookDX || touchPad.lookDY) {
      if (S.auto) S.auto = null;
      S.yaw -= (touchPad.lookDX || 0) * LOOK_PX;
      S.pitch -= (touchPad.lookDY || 0) * LOOK_PX;
      touchPad.lookDX = 0; touchPad.lookDY = 0;
    } else if (Math.abs(touchPad.lookX) >= 0.08 || Math.abs(touchPad.lookY) >= 0.08) {
      const LOOK_TOUCH = 2.4;
      if (S.auto) S.auto = null;
      S.yaw -= touchPad.lookX * LOOK_TOUCH * dt;
      S.pitch -= touchPad.lookY * LOOK_TOUCH * dt;
    }
    // t1056u: лёгкий soft-lock к ближайшему стражу в R_HIT при удержании FIRE
    if (touchPad.fireHeld && S.role === 'hunter' && !S.dead) {
      try {
        const tg = pickGuard(S.target, R_HIT);
        if (tg && tg.r && tg.r.d > 1) {
          const wantYaw = Math.atan2(tg.r.dx, tg.r.dy);
          let dy = wantYaw - S.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
          const wantPitch = Math.asin(Math.max(-1, Math.min(1, tg.r.dz / tg.r.d)));
          const pull = 1.1 * dt;
          if (Math.abs(dy) < TURN_ASSIST) S.yaw += dy * Math.min(1, pull);
          S.pitch += (wantPitch - S.pitch) * Math.min(1, pull * 0.8);
        }
      } catch (_) {}
    }
  }
  applyGyroLook(dt);
  levelIdleTouchPitch(dt);
  S.pitch = Math.max(-1.2, Math.min(1.2, S.pitch));
}
let _touchFireAt = 0;
function touchFireTick() {
  // удержание FIRE — автоогонь ~4.5/с (у desktop attack без cd, Space не repeat)
  if (!touchBusy() || !touchPad.fireHeld || !S.started || S.ended || S.role !== 'hunter' || S.dead) return;
  const t = performance.now();
  if (t - _touchFireAt < 220) return;
  _touchFireAt = t;
  attack();
}


function screenOf(n) { const r = rel(n), s = projectScreen(S.x + r.dx, n.z, S.y + r.dy); return { x: s.x, y: s.y, front: s.front, d: r.d }; }
// t1536u: подписи мира каждый кадр после camera.updateMatrixWorld(); раньше 10 Гц из hud() → рывки (как пиппер до t857u).
// Проекция в системе камеры (world − camera.position, только вращение view), без потери точности на координатах тора L=48000.
const _lblV = new THREE.Vector3(), _lblAnchors = [];
function projectScreen(wx, wy, wz) {
  const te = camera.matrixWorldInverse.elements, p = camera.position;
  const x = wx - p.x, y = wy - p.y, z = wz - p.z;
  _lblV.set(te[0] * x + te[4] * y + te[8] * z, te[1] * x + te[5] * y + te[9] * z, te[2] * x + te[6] * y + te[10] * z);
  _lblV.applyMatrix4(camera.projectionMatrix);
  return { x: (_lblV.x + 1) / 2 * innerWidth, y: (1 - _lblV.y) / 2 * innerHeight, front: _lblV.z < 1 };
}
// t1574u: no floating dock/peer labels on the lobby/hub background; show them only in the sector
function worldLabelsOn() {
  if (!S.started || S.ended) return false;
  if (document.body.classList.contains('hubbg') || document.body.classList.contains('authcloak')) return false;
  for (const id of ['start', 'roleBox', 'mainMenu', 'soundBox', 'statsBox', 'profileBox', 'leaveBox', 'deathBox', 'summary', 'authBox', 'ticketBox', 'mintBox', 'fairPlayBox']) {
    const e = $(id); if (!e || e.hidden || e.style.display === 'none') continue;
    if (e.style.display === 'flex' || e.style.display === 'block') return false;
  }
  return true;
}
function placeLabels() {
  const box = $('labels'); if (!box) return;
  if (!worldLabelsOn()) {
    box.style.visibility = 'hidden';
    for (const el of box.children) el.style.visibility = 'hidden';
    return;
  }
  if (box.style.visibility === 'hidden') box.style.visibility = '';
  const kids = box.children, n = Math.min(kids.length, _lblAnchors.length);
  for (let i = 0; i < n; i++) {
    const a = _lblAnchors[i], src = a.src;
    let wx, wy, wz;
    if (a.peer) { const r = peerRel(src); wx = S.x + r.dx; wy = src.z; wz = S.y + r.dy; }
    else { const pt = a.nav && src.treasure && src.treasure.coins > 0 ? navPt(src) : src, r = rel(pt); wx = S.x + r.dx; wy = pt.z; wz = S.y + r.dy; }
    const s = projectScreen(wx, wy, wz), el = kids[i];
    if (!s.front || s.x < -80 || s.x > innerWidth + 80 || s.y < -80 || s.y > innerHeight + 80) { el.style.visibility = 'hidden'; continue; }
    el.style.visibility = 'visible';
    el.style.transform = 'translate(-50%,-100%) translate3d(' + s.x.toFixed(2) + 'px,' + (s.y - a.dy).toFixed(2) + 'px,0)';
  }
}
function selectNearestTreasure() {
  let best = null; for (const n of world.treasures) if (n.treasure.coins > 0) { const d = rel(n).d; if (d <= LOOT_FOG_U && (!best || d < best.d)) best = { n, d }; }   // t839u: Tab не видит клад за туманом
  if (best) S.target = best.n;
}
let modeBusy = false;
async function toggleMode() {
  // M: обновить карту связей, режим всегда active
  if (modeBusy) return; modeBusy = true; MODE = 'active';
  try { const s2 = await loadStarmap(MODE); world.edges = C.buildEdges(s2, world.byAddr); world.mode = MODE; rebuildAllEdges(); showFlash(globalThis.SpaceHuntI18n.t("m1436",{p0:(world.edges.length)})); }
  finally { modeBusy = false; }
}

// ---------- бой и док ----------
// ближайший живой страж в пределах R_HIT (стражи клада-цели — в приоритете)
function pickGuard(prefer, range = R_HIT) {
  let best = null;
  for (const e of chase.values()) for (const g of e.guards) { const r = guardRel(e, g); if (r.d > range) continue;
    const k = r.d - (prefer && e.n === prefer ? 1e4 : 0); if (!best || k < best.k) best = { e, g, r, k }; }
  return best;
}
// t1509u: touch-only soft cone + tap-to-lock with lead. Active only when the server sent rules.aimAssist
// (sign-in platform = phone/tablet). The ship is not auto-turned by the lock.
let aimLock = null, lockTap = null, lockMark = null;
function assistOn() { return !!(net && net.aimAssist); }
function lockRelOf(lock) {
  if (!lock) return null;
  if (lock.kind === 'guard' && lock.e && lock.g) { const r = guardRel(lock.e, lock.g); return { x: r.dx, y: r.dy, z: r.dz, L: r.d }; }
  const n = lock.n || (lock.p && { x: lock.p.x, y: lock.p.y, z: lock.p.z });
  if (!n) return null;
  const r = rel(n); return { x: r.dx, y: r.dy, z: r.dz, L: r.d };
}
function lockWorldPos(lock) {
  if (!lock) return null;
  if (lock.kind === 'guard' && lock.e && lock.g && lock.e.n) {
    const n = lock.e.n; return { x: C.wrap(n.x + (lock.g.ox || 0)), y: C.wrap(n.y + (lock.g.oy || 0)), z: n.z + (lock.g.oz || 0) };
  }
  const n = lock.n || lock.p; if (!n) return null;
  return { x: n.x, y: n.y, z: n.z };
}
function lockVel(lock) {
  if (lock && lock.p) return { x: lock.p.vx || 0, y: lock.p.vy || 0, z: lock.p.vz || 0 };
  const n = lock && (lock.n || (lock.e && lock.e.n));
  return { x: (n && n.vx) || 0, y: (n && n.vy) || 0, z: (n && n.vz) || 0 };
}
function lockAlive(lock) {
  if (!lock) return false;
  if (lock.kind === 'guard') return !!(lock.e && lock.g && typeof guardAlive === 'function' && guardAlive(lock.e, lock.g));
  if (lock.kind === 'roamer') return !!(lock.o && !lock.o.deadUntil && lock.n);
  if (lock.kind === 'peer') return !!(lock.p && lock.p.alive && lock.p.seen);
  return false;
}
function collectAssistTargets() {
  const out = [];
  try {
    for (const e of chase.values()) for (const g of e.guards) {
      if (typeof guardAlive === 'function' && !guardAlive(e, g)) continue;
      const r = guardRel(e, g); if (r.d > R_HIT) continue;
      out.push({ kind: 'guard', e, g, rel: { x: r.dx, y: r.dy, z: r.dz }, x: r.dx, y: r.dy, z: r.dz });
    }
    for (const o of roamers) {
      if (!o || o.deadUntil || !o.n) continue;
      const r = rel(o.n); if (r.d > R_HIT) continue;
      out.push({ kind: 'roamer', o, n: o.n, rel: { x: r.dx, y: r.dy, z: r.dz }, x: r.dx, y: r.dy, z: r.dz });
    }
    for (const p of peers.values()) {
      if (!p || !p.alive || !p.seen || p.address === MY()) continue;
      const r = (typeof peerRel === 'function' ? peerRel(p) : rel(p));
      if (!r || r.d > R_HIT) continue;
      out.push({ kind: 'peer', p, n: p, rel: { x: r.dx, y: r.dy, z: r.dz }, x: r.dx, y: r.dy, z: r.dz });
    }
  } catch (_) {}
  return out;
}
function assistAim(base) {
  if (!assistOn() || !S.started || S.ended || S.role !== 'hunter' || S.dead) return base;
  if (aimLock && lockAlive(aimLock)) {
    const r = lockRelOf(aimLock);
    if (r && lockStillValid({ from: S, target: aimLock, yaw: S.yaw, pitch: S.pitch, range: R_HIT, rel: () => r })) {
      const pos = lockWorldPos(aimLock);
      if (pos) {
        const led = leadDir({ x: S.x, y: S.y, z: S.z }, pos, lockVel(aimLock), boltSpeed(), C.wdelta);
        if (led && led.L) return { x: led.x, y: led.y, z: led.z };
      }
    }
  }
  const hit = pickConeTarget(base, collectAssistTargets(), { cone: ASSIST_CONE, range: R_HIT, rel: t => t.rel });
  if (!hit) return base;
  return nudgeDir(base, hit.dir, ASSIST_CONE, ASSIST_BLEND);
}
function clearAimLock() { aimLock = null; }
function tickAimLock() {
  if (!aimLock) return;
  if (!assistOn() || !lockAlive(aimLock)) { clearAimLock(); return; }
  const r = lockRelOf(aimLock);
  if (!r || !lockStillValid({ from: S, target: aimLock, yaw: S.yaw, pitch: S.pitch, range: R_HIT, rel: () => r })) clearAimLock();
}
function ensureLockMark() {
  if (lockMark) return lockMark;
  try {
    const geo = new THREE.RingGeometry(7.5, 9, 28);
    const mat = new THREE.MeshBasicMaterial({ color: 0x00c4e8, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false });
    lockMark = new THREE.Mesh(geo, mat);
    lockMark.visible = false;
    lockMark.renderOrder = 8;
    scene.add(lockMark);
  } catch (_) { lockMark = { visible: false, position: { set() {} }, lookAt() {} }; }
  return lockMark;
}
function updateLockMark() {
  const m = ensureLockMark();
  if (!assistOn() || !aimLock) { m.visible = false; return; }
  const p = lockWorldPos(aimLock);
  if (!p) { m.visible = false; return; }
  m.visible = true;
  m.position.set(p.x, p.z, p.y);
  try { m.lookAt(camera.position); } catch (_) {}
}
function pickLockFromScreen(cx, cy) {
  const targets = collectAssistTargets();
  const nose = { x: Math.cos(S.yaw) * Math.cos(S.pitch), y: Math.sin(-S.yaw) * Math.cos(S.pitch), z: Math.sin(S.pitch) };
  let best = null;
  for (const t of targets) {
    const n = lockWorldPos(t); if (!n) continue;
    const r = t.rel; if (!r) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (nose.x * r.x + nose.y * r.y + nose.z * r.z) / Math.max(1e-9, Math.hypot(r.x, r.y, r.z)))));
    if (ang > LOCK_CONE) continue;
    const v = new THREE.Vector3(n.x, n.z, n.y).project(camera);
    if (v.z > 1 || v.z < -1) continue;
    const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight;
    const sd = Math.hypot(sx - cx, sy - cy);
    if (sd > 56) continue;
    if (!best || sd < best.sd - 0.5 || (Math.abs(sd - best.sd) < 0.5 && t.rel && best.t.rel && Math.hypot(t.rel.x, t.rel.y, t.rel.z) < Math.hypot(best.t.rel.x, best.t.rel.y, best.t.rel.z))) {
      best = { t, sd };
    }
  }
  return best ? best.t : null;
}
function bindAimLockTaps() {
  const onDown = e => {
    if (!assistOn() || !touchPad.want || e.pointerType === 'mouse') return;
    if (touchPad.ids && touchPad.ids.has(e.pointerId)) return;
    if (e.target && e.target.closest && e.target.closest('#touchUI, #pads, #padMove, #padLook, #touchFire, #touchBoost, .touchBtn, button, a, input, textarea, select, .modal')) return;
    lockTap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onUp = e => {
    if (!lockTap || e.pointerId !== lockTap.id) return;
    const dx = e.clientX - lockTap.x, dy = e.clientY - lockTap.y, dt = performance.now() - lockTap.t;
    lockTap = null;
    if (!assistOn() || !touchPad.want || Math.hypot(dx, dy) > 18 || dt > 450) return;
    const t = pickLockFromScreen(e.clientX, e.clientY);
    aimLock = t || null;
  };
  addEventListener('pointerdown', onDown, { capture: true, passive: true });
  addEventListener('pointerup', onUp, { capture: true, passive: true });
  addEventListener('pointercancel', () => { lockTap = null; }, { capture: true, passive: true });
}

function attack() {
  if (!S.started) { log(globalThis.SpaceHuntI18n.t("m0256"), 'red'); showFlash(globalThis.SpaceHuntI18n.t("m0257")); return; }
  if (S.role === 'spectator' || (S.dead && net.ok)) { log(globalThis.SpaceHuntI18n.t("m0258"), 'dim'); return; }
  if (S.phase === 'lobby' || S.phase === 'verify' || S.role !== 'hunter') { log(globalThis.SpaceHuntI18n.t("m0259"), 'dim'); return; }
  if (S.ended || S.dead) { log(globalThis.SpaceHuntI18n.t("m0260"), 'dim'); return; }
  if (!canFightNow()) { log(globalThis.SpaceHuntI18n.t("m0261"), 'dim'); return; }
  // Плазма по прицелу (курс корабля). Попадание — если заряд прошёл рядом со стражем ≤ R_HIT.
  // Автозахват стража — только если AUTO_LOCK (будущий апгрейд магазина оружия).
  let aim = null;
  if (AUTO_LOCK) { const tg = pickGuard(S.target); if (tg) aim = { kind: 'guard', e: tg.e, g: tg.g }; }
  firePlasma(aim);
  // t855u/t858u: без строки «Плазма по прицелу ×N» в логе и без вспышки-молнии ⚡ по центру при выстреле
}
// корпус разрушен → всё как с начала: та же книга, клад и охрана восстановлены, корпус 150, окно «Начать»
function restartSession(deaths = 0, pvp = false, who = '') {
  for (const a of [...chase.keys()]) endChase(a);
  for (const arr of [shots, gshots]) { for (const b of arr) scene.remove(b.s); arr.length = 0; }
  for (const b of booms) { for (const p of b.parts) scene.remove(p.s); scene.remove(b.lines); } booms.length = 0;   // t875u
  // трюм → космический банк; книга закрыта; выгруженный баланс остаётся
  // онлайн — трюм в серверный банк (PvP-гибель сервер уже записал сам); одиночка — локальный банк
  const lostCargo = S.cargo;
  if (net.ok) { if (!pvp && !(net.rules?.authority>=2)) netSend({ t: 'died', cargo: lostCargo }); }
  else C.bankDeposit(bank, lostCargo);
  // охрана неразграбленных звёзд восстановлена; разграбленные — пусты (их монеты в банке или у тебя)
  // онлайн: охрана общая — у кладов остаётся столько стражей, сколько их в секторе на сервере
  for (const n of world.treasures) { const t = n.treasure, nt = net.ok ? net.treasures.get(n.address) : null;
    if (nt && nt.coins <= 0) t.coins = 0;
    if (t.coins > 0) { t.guards = nt ? Math.min(t.guards0, nt.guards) : t.guards0; t.gs = null; C.guardList(t, gHp(t)); } refreshTreasure(n); }
  const keep = { log: S.log, balance: S.balance, earned: S.earned, spent: S.spent, unloaded: S.unloaded, lost: S.lost + lostCargo, lootCoins: S.lootCoins };
  if (lostCargo) lifeAdd('lost', lostCargo);
  Object.assign(S, freshS(), keep); S.deaths = deaths;
  if (!net.ok) releaseDue(globalThis.SpaceHuntI18n.t("m0262"));   // одиночка: заход после гибели = новая сессия
  spawnAt(HOME); dockKey = ''; volley = null; $('tgt').dataset.k = ''; $('tgt').innerHTML = globalThis.SpaceHuntI18n.t("m0263");
  // t707u: вместо старого #start «вход с родного ворона» — единый экран «Корпус уничтожен» (соло: Заново · В хаб)
  showDeathPanel({ mode: 'solo', who, cargo: lostCargo, balance: S.balance, deaths });
}
// ---------- t707u: экран гибели «☠ Корпус уничтожен» (соло и онлайн, разный низ кнопок) ----------
function deathWho(n, killer) {
  if (killer) return globalThis.SpaceHuntI18n.t("m1437",{p0:(killer)});
  if (n && n.roam) return globalThis.SpaceHuntI18n.t("m0265");
  if (n) return globalThis.SpaceHuntI18n.t("m1438",{p0:(nm(n))});
  return '';
}
var deathWaitT = 0;   // var: hideDeathPanel зовётся из startSession(?start=1) раньше этой строки
function showDeathPanel({ mode, who = '', cargo = 0, balance = 0, deaths = 1 }) {
  const box = $('deathBox'); if (!box) return;
  const online = mode === 'online';
  $('dzKillerRow').style.display = who ? '' : 'none'; setIco($('dzKiller'), who || '—');
  $('dzCargo').textContent = '◉' + (cargo || 0); $('dzBalance').textContent = '◉' + (balance || 0); $('dzDeaths').textContent = String(deaths);
  $('dzAgain').style.display = online ? 'none' : '';
  $('dzWatch').style.display = online ? '' : 'none';
  $('dzWait').style.display = online ? '' : 'none';
  $('dzNote').textContent = online ? globalThis.SpaceHuntI18n.t("m0267")
    : globalThis.SpaceHuntI18n.t("m0268",{p0:(shipHull(C.HULLS[0]).hp),p1:(shipHull(C.HULLS[0]).hp)}) + (cargo ? " "+globalThis.SpaceHuntI18n.t("m0269") : '');
  clearInterval(deathWaitT);
  if (online) { const tick = () => { const b = $('dzWait'); if (!b) return; const tm = ($('sessionClockTime') || {}).textContent || ''; setIco(b, tm ? globalThis.SpaceHuntI18n.t("m1439",{p0:(tm)}) : globalThis.SpaceHuntI18n.t("m0271")); }; tick(); deathWaitT = setInterval(tick, 500); }
  hideMenus(); box.style.display = 'flex'; releaseLookForMenu();
}
function hideDeathPanel() { clearInterval(deathWaitT); const b = $('deathBox'); if (b) b.style.display = 'none'; }
// t1057u: после гибели + новый билет / новое лобби — снять «уничтожен/зритель», вернуть корпус
function clearDeathSpectateUI(opts) {
  opts = opts || {};
  hideDeathPanel();
  S.dead = false;
  net.locked = false;
  if (opts.fullHp !== false) { try { S.hp = hull().hp; S.lowWarned = false; } catch (_) {} }
  if (opts.role) S.role = opts.role;
  const b = $('banner');
  if (b) {
    const t = b.textContent || '';
    if (/уничтожен|зритель до следующей|нужен новый билет/i.test(t) || opts.forceBannerHide) b.style.display = 'none';
  }
}
$('dzAgain') && ($('dzAgain').onclick = () => { hideDeathPanel(); startSession(); });   // соло: сразу в сектор, без «Начать»
$('dzWatch') && ($('dzWatch').onclick = () => { hideDeathPanel(); try { applyTouchUI(); } catch (_) {} });               // онлайн: зритель + стики (t1073u)
$('dzHub') && ($('dzHub').onclick = () => { hideDeathPanel(); exitToMainMenu(); });   // t1869u: death → lobby resets session + hides touch
// ---------- правила онлайн-сессии (капитан MAG, 2026-10-27) ----------
// Онлайн гибель = выбыл до конца сессии: «Начать» в ту же охоту нет, ждём следующую сессию и новый билет.
// Все охотники погибли → сервер шлёт session-end: остаток кладов ушёл в космический банк, следующий вход — новая вселенная.
function clearCombat() {
  plasmaUI?.reset(net?.session,net?.connectionRef);
  for (const a of [...chase.keys()]) endChase(a);
  for (const arr of [shots, gshots]) { for (const b of arr) scene.remove(b.s); arr.length = 0; }
  for (const b of booms) { for (const p of b.parts) scene.remove(p.s); scene.remove(b.lines); } booms.length = 0;   // t875u
}
function dieOnline(n, killer) {
  if (S.dead) return; S.dead = true; S.deaths++; sfx('death');
  const lost = S.cargo; S.lost += lost; S.vx = S.vy = S.vz = 0; S.auto = null;
  log(globalThis.SpaceHuntI18n.t("m0272",{p0:(killer ? " "+globalThis.SpaceHuntI18n.t("m1390",{p0:(killer)}) : n ? " "+globalThis.SpaceHuntI18n.t("m1391",{p0:(nm(n))}) : '')}), 'red');
  const ro = n && n.roam ? roamOf(n) : null;   // бродячий Wardspike — та же гибель, что от стражей клада (t660u)
  if (!killer && !(net.rules?.authority>=2)) netSend(ro ? { t: 'died', cargo: lost, roamer: ro.k } : { t: 'died', cargo: lost });   // PvP-гибель сервер уже записал сам
  S.cargo = 0; sendState(true);
  if (lost > 0) { log(globalThis.SpaceHuntI18n.t("m0058",{p0:(lost)}), 'red'); lifeNoteLost(lost); }   // t1641u
  S.role = 'spectator';
  clearCombat();
  showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0273"))+"</span>"); flashT = 5;
  const b = $('banner');
  if (b) { b.style.display = 'block'; b.textContent = globalThis.SpaceHuntI18n.t("m1440",{p0:(C.SPECTATOR_SPEED || 9)}); }
  log(globalThis.SpaceHuntI18n.t("m0276",{p0:(C.SPECTATOR_SPEED || 9),p1:(S.balance)}), 'dim');
  showDeathPanel({ mode: 'online', who: deathWho(n, killer), cargo: lost, balance: S.balance, deaths: S.deaths });   // t707u
}
function showLockout(text) {
  net.locked = true;
  setIco($('homeMsg'), text);
  $('startBtn').style.display = 'none'; $('homeSel').disabled = true;
  $('start').style.display = 'flex'; releaseLookForMenu();
}
// t1079u: никто не оплатил → сервер уходит в idle (phase), без recycle-таймера. session-recycle остаётся
// для переноса nextPaid → новое лобби. Сокет не закрываем.
function onSessionRecycle(m) {
  const keep = { log: S.log, started: S.started, startedAt: S.startedAt, x: S.x, y: S.y, z: S.z, yaw: S.yaw, pitch: S.pitch, wraps: S.wraps, deaths: S.deaths };
  clearCombat(); retryBtn(false);
  // t973u: не прячем окно оплаты в дыру между recycle и welcome — сразу «готовим…», welcome шлёт новый ticket-request
  const rePay = ROLE === 'hunter' && ticketsLive && !ticketGated();
  if (rePay) {
    clearInterval(showTicketOffer._t); showTicketOffer._uuid = null;
    showTicketPending(globalThis.SpaceHuntI18n.t("m0277"));
    try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
  } else hideTicket();
  Object.assign(S, freshS(), keep, { role: 'spectator', phase: m.phase || 'lobby', clock: null, dead: false, ended: false });
  net.sessionOver = false; net.locked = false; net.autoOffer = null; net.lootWait = null; net.pool = null; net.pendingUpgrade = null; net.session = m.session || null;
  if (m.leftMs != null) S.clock = { left: m.leftMs, at: performance.now(), w5: false };
  $('summary').style.display = 'none';
  clearDeathSpectateUI({ fullHp: true, forceBannerHide: true }); // t1057u: новое лобби — не зритель-труп
  S.hp = hull().hp;
  dockKey = '';
  const why = m.reason === 'nopaid' ? globalThis.SpaceHuntI18n.t("m0278") : globalThis.SpaceHuntI18n.t("m0279");
  // t845u: строку «новое лобби / оплата открыта» в лог HUD не пишем — только вспышка
  showFlash("<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0280",{p0:(why)}))+"</span>"); flashT = 4;
}

let ledgerSettleT = 0, ledgerSettleN = 0;
function stopLedgerSettleWatch() { clearInterval(ledgerSettleT); ledgerSettleT = 0; ledgerSettleN = 0; }
function applyLedgerSettlement(r) {
  const I = globalThis.SpaceHuntI18n;
  const hero = document.querySelector('#summary .sumAmt');
  const ps = typeof $ === 'function' ? $('sumPayState') : document.getElementById('sumPayState');
  const pt = typeof $ === 'function' ? $('sumPayTxt') : document.getElementById('sumPayTxt');
  const xah = r && r.payoutDrops ? (r.payoutDrops / 1e6) : 0;
  const amtStr = String(xah);
  if (hero) hero.textContent = amtStr;
  if (ps) { ps.dataset.state = r && r.payoutDrops > 0 ? 'done' : 'none'; ps.dataset.amt = amtStr; }
  if (pt) {
    pt.textContent = (r && r.payoutDrops > 0)
      ? I.t('results.settlePaid', { p0: amtStr })
      : I.t('results.settleNone');
  }
  const tx = (r && (r.payoutTxid || r.rTxid)) || '';
  try { applyPayoutVerifyLink(tx, { pending: false }); } catch (_) {}
}
// t2800: the ONE renderer of a node-reported payout status (session-end payouts[] row or a later {t:'payout'}): pending -> 'Payout pending', paid -> 'Paid {x} XAH' + verify link
function applyPayoutStatus(p) {
  const I = globalThis.SpaceHuntI18n;
  const hero = document.querySelector('#summary .sumAmt');
  const ps = $('sumPayState'), pt = $('sumPayTxt');
  const amtStr = p.amount != null ? String(p.amount) : '';
  if (hero && amtStr) hero.textContent = amtStr;
  if (ps) { ps.dataset.state = p.status === 'paid' ? 'done' : p.status; if (amtStr) ps.dataset.amt = amtStr; }
  if (pt) pt.textContent = p.status === 'paid' ? I.t('results.settlePaid', { p0: amtStr || '?' }) : p.status === 'failed' ? I.t('results.payFailed') : I.t('results.payPending');
  try { applyPayoutVerifyLink(p.link, { pending: p.status === 'pending' }); } catch (_) {}
}
function onNodePayout(m) {   // t2800 + persistent sector: {t:'payout', sid, address, amount, status, tx} after session-end / ps-exit
  const box = $('summary');
  const psMode = !!(PS_CLIENT && (PS_CLIENT.state.active || PS_CLIENT.state.sid != null));
  if (!m || (m.address != null ? m.address !== MY() : !psMode) || !box || box.style.display === 'none') return;
  const want = sidFromSession(net.session) || FLOW.endSid || (PS_CLIENT && PS_CLIENT.state.sid) || 0, got = sidFromSession(m.sid != null ? m.sid : m.session) || 0;
  if (want && got && want !== got) return;
  const p = nodePayoutState(m); if (!p) return;
  stopLedgerSettleWatch();
  if (psMode && p.status === 'paid' && Number(m.amount) <= 0) {
    const psEl = $('sumPayState'), ptEl = $('sumPayTxt');
    if (psEl) { psEl.dataset.state = 'none'; psEl.dataset.amt = '0'; }
    if (ptEl) ptEl.textContent = globalThis.SpaceHuntI18n.t('results.settleNone');
    try { applyPayoutVerifyLink(p.link, { pending: false }); } catch (_) {}
  } else {
    applyPayoutStatus(p);
  }
  if (p.status !== 'pending') { clearTimeout(sessionEndSockT); try { net.ws && net.ws.close(); } catch (_) {} }
}
function startLedgerSettleWatch({ sid, address }) {
  stopLedgerSettleWatch();
  const nSid = sidFromSession(sid) || Number(sid) || 0;
  if (!nSid) return;
  try {   // mock e2e uses S80 on 127.0.0.1 — do not hit the public ledger or reuse a real sid
    const h = location && location.hostname;
    if ((h === '127.0.0.1' || h === 'localhost') && !globalThis.__t2640LedgerTest) return;
  } catch (_) {}
  const tick = async () => {
    const box = typeof $ === 'function' ? $('summary') : document.getElementById('summary');
    if (!box || box.style.display === 'none') { stopLedgerSettleWatch(); return; }
    try {
      const r = await fetchHuntSettlement({ sid: nSid, address });
      if (r && r.settled) {
        applyLedgerSettlement(r);
        stopLedgerSettleWatch();
        try { net.ws && net.ws.close(); } catch (_) {}
        return;
      }
    } catch (_) {}
    ledgerSettleN += 1;
    if (ledgerSettleN >= 30) {
      try {
        const pt = typeof $ === 'function' ? $('sumPayTxt') : document.getElementById('sumPayTxt');
        const I = globalThis.SpaceHuntI18n;
        if (pt) pt.textContent = I.t('results.settleWait');
      } catch (_) {}
      stopLedgerSettleWatch();
    }
  };
  tick();
  ledgerSettleT = setInterval(tick, 4000);
}

FLOW.on((F, why) => setTimeout(() => {   // t2714u: the flow reached END for the sid this tab plays (node finished / room idle or newer) -> results now, no ghost hunt
  try {
    if (typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.suppressesLegacyRound()) return;
    if (F.phase !== FPH.END || !S.started || S.ended || !net.session || fSid(net.session) !== F.endSid) return;
    if (why === 'session-end' || why === 'leave') return;   // the real session-end / our exit already handles the screen
    onSessionEnd({ t: 'session-end', session: net.session, reason: F.endWhy === 'finished' ? 'finished' : 'ended', payouts: [], cluster: true, flow: true });
  } catch (_) {}
}, 0));
function onSessionEnd(m) {
  ticketClk = null; setTimeout(hubClockPoll, 300);   // t850u: пилюля сразу переходит на часы сектора (новое лобби / пусто), без старого отсчёта
  resumeKeySet(null);   // t833u: сессия кончилась — возвращаться некуда
  try { clearWaitSeat(); } catch (_) {}   // t2515
  net.sessionOver = true; net.locked = false; S.ended = true; S.vx = S.vy = S.vz = 0; clearCombat();
  if (S.cargo > 0 && !S.dead) lifeNoteLost(S.cargo);   // t1641u: timeout/cleared, this hunter still holding
  try { sessionStorage.removeItem('hunt.roomSeed'); } catch (_) {}
  $('start').style.display = 'none'; hideDeathPanel();
  const why = m.reason === 'wipe' ? globalThis.SpaceHuntI18n.t("m0281") : m.reason === 'cleared' ? globalThis.SpaceHuntI18n.t("m0282") : m.reason === 'timeout' ? globalThis.SpaceHuntI18n.t("m0283") : m.reason === 'nopaid' ? globalThis.SpaceHuntI18n.t("m0278") : m.reason === 'expired' ? globalThis.SpaceHuntI18n.t("hunt.sessionExpired") : globalThis.SpaceHuntI18n.t("m0284");   // t2497 v7: cluster session deadline passed (desk F: seats refunded)
  if (m.reason === 'expired') { try { showFlash('<span class="gold">' + escT(globalThis.SpaceHuntI18n.t("hunt.sessionExpired")) + '</span>'); flashT = 6; } catch (_) {} }
  const minePay = (m.payouts || []).find(p => p.address === MY());
  log(globalThis.SpaceHuntI18n.t("m0285",{p0:(why),p1:(m.banked ? globalThis.SpaceHuntI18n.t("m1441",{p0:(m.banked)}) : ''),p2:(m.cargoBanked ? globalThis.SpaceHuntI18n.t("m1442",{p0:(m.cargoBanked)}) : '')}), 'gold');
  // t1106u: итоги + Купить билет / В лобби; если новая охота стартует на фоне — кик в зрители
  const payWhy = minePay && String(minePay.why || '');
  const payHeld = !!(minePay && (payWhy === 'owed' || payWhy === 'blacklist-review' || payWhy === 'pending' || (minePay.pending && !minePay.ok)));
  const payTx = minePay && minePay.txid && !payHeld ? escT(minePay.txid) : '';
  const payLine = minePay
    ? (payWhy === 'blacklist-review' ? escT(globalThis.SpaceHuntI18n.t("payout.blacklist",{p0:(minePay.drops || minePay.balance || 0)}))
      : (payWhy === 'owed' || (minePay.pending && !minePay.ok && payWhy !== 'blacklist-review') ? escT(globalThis.SpaceHuntI18n.t(payWhy === 'pending' ? "payout.pending" : "payout.owed",{p0:(minePay.drops || minePay.balance || 0)}))
      : (payTx ? (globalThis.SpaceHuntI18n.ht("m0286",{p0:(minePay.drops),p1:(payTx)})+" ")+"<span class=\"dim\">"+(payTx)+"</span>."
      : globalThis.SpaceHuntI18n.t("m0287",{p0:(minePay.drops || minePay.balance),p1:(m.settlement === 'payment' ? " "+globalThis.SpaceHuntI18n.t("m1443") : '')}))))
    : ((net.rules && net.rules.liveTickets) ? globalThis.SpaceHuntI18n.t("m0288") : globalThis.SpaceHuntI18n.t("m0289"));
  const bankLine = (m.banked ? (globalThis.SpaceHuntI18n.ht("m0290",{p0:(m.banked),p1:(m.stars || '?')})+" ")+"<b class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0291",{p0:(m.banked),p1:(m.stars || '?')}))+"</b>. " : '') +
    (m.cargoBanked ? globalThis.SpaceHuntI18n.t("m0292",{p0:(m.cargoBanked)})+" " : '');
  const payAmt = minePay && (minePay.drops != null || minePay.balance != null) ? payoutCoinsOf(minePay, S.balance) : S.balance;
  // t1541u: variant A — coin + payout on the face, extra lines under Details
  openSummaryModal(sessionResultsPanelHtml(
    (why ? "<p class=\"dim\">"+escT(why)+"</p>" : "") + bankLine + payLine +
    "<p class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0294",{p0:(DEBUG ? (" "+globalThis.SpaceHuntI18n.ht("m1444")+" ")+"<b>?skipLobby=1</b>." : '')}))+"</p>",
    payAmt));
  const nodePay = nodePayoutState(minePay);   // t2800: the node's payout status (pending/paid/failed + tx/rTx) is the source when present — no ledger scan
  const endTx = nodePay ? nodePay.link : payoutTxidOf(minePay);
  const needLedger = !nodePay && !endTx;   // t2640 hole 8: synthetic expired end and pending payouts — read the public ledger (old node: no status)
  if (nodePay) {
    applyPayoutStatus(nodePay);
    if (nodePay.status === 'pending') releaseSessionEndSocket(PAYOUT_WAIT_MS, () => settleByLedger(m, minePay)); else { try { net.ws && net.ws.close(); } catch (_) {} }   // pending: keep the socket until the node's {t:'payout'} (cleared by onNodePayout) or PAYOUT_WAIT_MS, then read the public ledger
  } else if (needLedger) {
    settleByLedger(m, minePay);
    releaseSessionEndSocket(120000);
  } else {
    applyPayoutVerifyLink(endTx, { pending: false });
    try { net.ws && net.ws.close(); } catch (_) {}
  }
}

const PAYOUT_WAIT_MS = 90000;   // t2800 v3: node: R 5-8 s after the session end + payment +1-9 s, the {t:'payout'} retried every 5 s x12 -> < 80 s
function settleByLedger(m, minePay) {   // t2640 hole 8 (old node without payout status / a node status that never completed): the public account_tx scan — the ONLY caller of startLedgerSettleWatch
  try {
    const I = globalThis.SpaceHuntI18n;
    const pt = $('sumPayTxt'), ps = $('sumPayState'), hero = document.querySelector('#summary .sumAmt');
    if (pt) pt.textContent = I.t('results.settlePending');
    if (ps) ps.dataset.state = 'pending';
    if (hero && !minePay) hero.textContent = '…';
  } catch (_) {}
  applyPayoutVerifyLink('', { pending: true });
  try { startLedgerSettleWatch({ sid: m.session || net.session, address: MY() }); } catch (_) {}
}

let dockKey = '', curDock = null, dockSfxAddr = '';
function requestRepair() {
  if (!canDockAct()) { log(globalThis.SpaceHuntI18n.t("m0295"), 'dim'); return; }
  const at = C.unloadDock(world, S, HOME, R_SHOP);
  if (!at) { log(globalThis.SpaceHuntI18n.t("m0296"), 'dim'); return; }
  if (S.repairUsed) { log(globalThis.SpaceHuntI18n.t("m0297"), 'dim'); return; }
  const cost = repairCostNow();
  if (S.hp >= hull().hp) { log(globalThis.SpaceHuntI18n.t("m0298"), 'dim'); return; }
  if (S.balance < cost) { log(globalThis.SpaceHuntI18n.t("m0299",{p0:(cost),p1:(S.balance),p2:(S.cargo)}), 'red'); return; }
  if (net.ok) { netSend({ t: 'repair' }); showFlash(globalThis.SpaceHuntI18n.t("m0300")); return; }
  S.balance -= cost; S.spent += cost; S.hp = hull().hp; S.repairUsed = true; S.lowWarned = false;
  log(globalThis.SpaceHuntI18n.t("m1445",{p0:(cost)}), 'grn');
}

// t1402u: hold Q 1s to end the session — only while the dock exit button is shown (dk.canExit), hunt live, no menu/modal/chat focus.
const EXIT_HOLD_MS = 4000;   // t2725u (captain): hold Q 4 s = final exit
let exitHoldOn = false, exitHoldAt = 0, exitHoldRaf = 0;
function exitHoldUiBlocked() {
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) return true;
  if (document.body.classList.contains('showKeys')) return true;
  try {
    for (const el of document.querySelectorAll('.modal')) {
      if (el.hasAttribute('hidden')) continue;
      const d = getComputedStyle(el).display;
      if (d && d !== 'none') return true;
    }
  } catch (_) {}
  return false;
}
function exitHoldBtn() { const el = $('dock'); return el && el.querySelector('button[data-a="exit"]'); }
function exitHoldReady() {
  if (exitHoldUiBlocked()) return false;
  if (huntExitLive()) return true;   // t2725u: live hunt - anywhere on the map
  if (!S.started || S.ended || S.dead || S.role !== 'hunter') return false;
  const dk = curDock;
  if (!dk || !dk.canExit) return false;
  const el = $('dock'), wrap = $('dockWrap');
  if (!el || el.style.display === 'none') return false;
  if (wrap && wrap.style.display === 'none') return false;
  const btn = exitHoldBtn();
  if (!btn || btn.disabled) return false;
  if (exitHoldUiBlocked()) return false;
  return true;
}
function exitHoldPaint(p) {
  try {   // t2725u: on-screen hold bar (bottom centre), the dock button fill below stays too
    let bar = $('qHoldBar');
    if (!bar && p > 0) { bar = document.createElement('div'); bar.id = 'qHoldBar'; bar.style.cssText = 'position:fixed;left:50%;bottom:14%;transform:translateX(-50%);width:min(360px,70vw);padding:6px 10px;border:1px solid #ffd27a;border-radius:8px;background:rgba(3,6,12,.82);color:#ffd27a;font:600 12px/1.3 var(--font-ui,sans-serif);text-align:center;z-index:40;pointer-events:none';
      bar.innerHTML = '<div class="qhT"></div><div style="height:6px;margin-top:5px;background:rgba(255,210,122,.18);border-radius:3px"><div class="qhF" style="height:6px;width:0;background:#ffd27a;border-radius:3px"></div></div>'; document.body.appendChild(bar); }
    if (bar) { bar.style.display = p > 0 ? 'block' : 'none'; const f = bar.querySelector('.qhF'); if (f) f.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(1) + '%'; const tx = bar.querySelector('.qhT'); if (tx) tx.textContent = globalThis.SpaceHuntI18n.t('hunt.qHold'); }
  } catch (_) {}
  const btn = exitHoldBtn(); if (!btn || !btn.querySelector) return;
  let fill = btn.querySelector('.exitHoldFill');
  if (!fill) {
    fill = document.createElement('span'); fill.className = 'exitHoldFill'; fill.setAttribute('aria-hidden', 'true');
    const lbl = btn.querySelector('.exitHoldLbl');
    btn.insertBefore(fill, lbl || btn.firstChild);
  }
  const on = p > 0;
  btn.classList.toggle('isHolding', on);
  fill.hidden = !on;
  fill.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(2) + '%';
}
function exitHoldCancel() {
  exitHoldOn = false; exitHoldAt = 0;
  if (exitHoldRaf) { cancelAnimationFrame(exitHoldRaf); exitHoldRaf = 0; }
  exitHoldPaint(0);
}
function exitHoldTick() {
  exitHoldRaf = 0;
  if (!exitHoldOn) return;
  if (!exitHoldReady()) { exitHoldCancel(); return; }
  const p = (performance.now() - exitHoldAt) / EXIT_HOLD_MS;
  exitHoldPaint(p);
  if (p >= 1) {
    exitHoldOn = false; exitHoldAt = 0;
    if (exitHoldRaf) { cancelAnimationFrame(exitHoldRaf); exitHoldRaf = 0; }
    exitHoldPaint(0);
    if (huntExitLive()) { huntExitFinal('q'); return; }   // t2725u: 4 s hold in a live hunt = the explicit final exit
    const btn = exitHoldBtn();
    if (btn && !btn.disabled) btn.click();   // same click path as data-a="exit"
    return;
  }
  exitHoldRaf = requestAnimationFrame(exitHoldTick);
}
function huntExitLive() { return S.started && !S.ended && !S.dead && net.ok && (S.phase === 'hunt' || S.phase === 'extract') && (S.role === 'hunter' || ROLE === 'hunter'); }
function huntExitFinal(why) {   // t2714u: the user's explicit hunt exit -> the ONE final leave, then the exit results
  dockExitArmedUntil = 0;
  if (!S.started || S.ended) return false;
  const online = net.ok && net.ws && net.ws.readyState === 1;
  finishDockExit(online ? 'empty' : 'solo', curDock && curDock.canExit ? curDock : { none: true });
  return true;
}
function exitHoldStart() {
  if (exitHoldOn) return;
  if (!exitHoldReady()) return;
  exitHoldOn = true;
  exitHoldAt = performance.now();
  exitHoldPaint(0.001);
  exitHoldRaf = requestAnimationFrame(exitHoldTick);
}
VIG.start(4000);   // t2802 items 7-8: live Vigilance (vig-source.mjs) for every reader (dock card, spheres, target info, home list)
function renderDock() {
  const dk = canDockAct() ? C.dockAt(world, S, HOME, R_SHOP) : null; curDock = dk;
  const dkAddr = dk ? dk.node.address : ''; if (dkAddr !== dockSfxAddr) { if (dkAddr) sfx('dock'); dockSfxAddr = dkAddr; }
  const h = hull();
  const cost = repairCostNow();
  const key = dk ? [dk.node.address, S.hp, S.balance, S.hull, S.cargo, S.repairUsed ? 1 : 0, cost, S.phase, dk.isEye ? '' : vigOf(dk.node)].join('|') :'-';   // t2560 bug1: '' is the 'force redraw' value set by ~20 events; a no-dock frame must never match it or the panel stays up in flight   // t1534u: + vigilance
  if (key === dockKey) return; dockKey = key;
  const el = $('dock'); const wrap = $('dockWrap'); if (!dk) { el.style.display = 'none'; if (wrap) { wrap.classList.remove('isOn'); wrap.style.display = 'none'; } return; }
  const homeEye = !!(dk.isEye || dk.isHome);
  const canR = homeEye && !S.repairUsed && S.hp < h.hp && cost <= S.balance;
  const title = dk.isEye ? globalThis.SpaceHuntI18n.t("m0303") : dk.isHome ? globalThis.SpaceHuntI18n.t("m1446",{p0:(nm(dk.node))}) : globalThis.SpaceHuntI18n.t("m1447",{p0:(nm(dk.node))});
  const dockCoin = n => "<b class=\"gold dockNum\">"+ico("coin")+Math.max(0, Math.round(+n || 0))+"</b>";   // t1372u: game coin icon, Unbounded number; scoped to this card
  let html = "<b class=\"dockTitle\">"+(title)+"</b><br>";   // t1540u: foreign raven dock = title + Vigilance only (no hull/hold/balance)
  if (dk.isHome || dk.isEye) html += "<span class=\"dockLine\">"+(globalThis.SpaceHuntI18n.ht("m0306",{p0:(title),p1:(h.name),p2:("<span class=\"dockNum\">"+(S.hp)+"</span>"),p3:("<span class=\"dockNum\">"+(h.hp)+"</span>"),p4:(S.cargo),p5:(S.balance)})+" ")+dockCoin(S.cargo)+(" "+globalThis.SpaceHuntI18n.ht("m0307",{p0:(title),p1:(h.name),p2:(S.hp),p3:(h.hp),p4:(S.cargo),p5:(S.balance)})+" ")+dockCoin(S.balance)+"</span><br>";
  { const vg = dk.isEye ? null : vigOf(dk.node); if (vg != null) html += "<span class=\"dockLine\">Vigilance: <b class=\"dockNum\">"+vg+"</b></span><br>"; }   // t1534u: number only, no external text
  if (S.phase === 'extract') html += "<span class=\"dockExtract\">"+(globalThis.SpaceHuntI18n.ht("m0308"))+"</span><br>";
  if (homeEye) html += "<button data-a=\"unload\" "+(S.cargo > 0 ? '' : 'disabled')+">"+(globalThis.SpaceHuntI18n.ht("m0309",{p0:(S.cargo > 0 ? '' : 'disabled'),p1:(S.cargo)}))+"</button>";
  if (homeEye) {
    html += "<button data-a=\"repair\" "+(canR ? '' : 'disabled')+">"+(globalThis.SpaceHuntI18n.ht("m0310",{p0:(canR ? '' : 'disabled'),p1:(cost)}))+"</button>";
    if (S.repairUsed) html += "<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0311"))+"</span><br>";
  }   // t906u: в чужом доке подсказки про ремонт/выход не показываем
  // апгрейд корпуса через NFT на аккаунте ворона — позже; в доке не продаём
  if (dk.canExit && S.cargo > 0) html += "<br><span class=\"dim\">Unload your hold first: on exit, cargo that is not unloaded goes to the cosmic bank and is not paid.</span>";   // t1676u
  if (dk.canExit) html += "<br><button class=\"warn\" data-a=\"exit\"><span class=\"exitHoldFill\" hidden aria-hidden=\"true\"></span><span class=\"exitHoldLbl\">"+(globalThis.SpaceHuntI18n.ht("m0312"))+"</span></button>";
  else if (homeEye) html += "<br><span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0313",{p0:(C.short(HOME.address))}))+"</span>";
  html = html.replace(/◉(\d+(?:\.\d+)?)/g, (_, n) => ico('coin') + '<span class="dockCost">' + n + '</span>');   // t1372u: unload/repair cost glyphs in this card only
  el.innerHTML = icons(html); el.style.display = 'block'; if (wrap) { wrap.classList.add('isOn'); wrap.style.display = 'block'; }
  if (exitHoldOn) exitHoldPaint((performance.now() - exitHoldAt) / EXIT_HOLD_MS);
}
// t2370 item 7: the Exit button sits where the 'Unload your hold first' hint was; after an unload the card re-renders and Exit moves under the pointer
// (double click / next click = session over, 'Сессия завершена'). Exit is ignored for 1.5 s after unload/repair and needs a second press within 4 s.
let dockActAt = -1e9, dockExitArmedUntil = 0;
function dockExitAllowed(now, dk) {
  if (now - dockActAt < 1500) return false;   // t2370: an Exit that moved under the pointer right after unload/repair is still ignored
  dockExitArmedUntil = 0; return true;   // t2619 (captain): no second press — one deliberate Exit ends the session at once
}
$('dock').addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('#dock [data-a]'); const a = b && b.dataset && b.dataset.a; const dk = curDock; if (!a || !dk) return;   // t1372u: click on coin icon still hits the button
  if (a === 'repair') { if (!(dk.isEye || dk.isHome)) { log(globalThis.SpaceHuntI18n.t("m0296"), 'dim'); return; } requestRepair(); }
  if (a === 'upgrade') { log(globalThis.SpaceHuntI18n.t("m0314"), 'dim'); return; }
  if (a === 'unload' && (dk.isEye || dk.isHome)) { dockActAt = performance.now(); unloadCargo(dk); }
  if (a === 'repair') dockActAt = performance.now();
  if (a === 'exit' && dockExitAllowed(performance.now(), dk)) endSession(dk);   // t2619: one press (still ignored 1.5 s right after unload/repair)
  dockKey = '';
});
// «Выход» с итогов сессии → заставка Johnny Mnemonic: плоскость сворачивается в точку на горизонте
// t1106u: итоги AFK/конец сессии — «Купить билет» + «В лобби»; новая охота на фоне → жёсткий кик в зрители у своего дока
function sessionResultsBtnsHtml() {
  return globalThis.SpaceHuntI18n.t("m1448");
}
function exitBtnHtml() { return sessionResultsBtnsHtml(); }   // совместимость со старыми вызовами
function bindExitBtn() { bindSessionResultsBtns(); }
function sessionResultsPanelHtml(extra, amount, opts) {
  const I = globalThis.SpaceHuntI18n;
  const raw = (amount != null && amount !== '') ? amount : S.balance;
  const n = +raw;
  const amtStr = escT(Number.isFinite(n) ? String(n) : String(raw == null ? 0 : raw));
  const mins = S.startedAt ? ((performance.now() - S.startedAt) / 60000).toFixed(1) : '—';
  const pvp = S.pvpKills || 0;
  const h = hull();
  const seed = (world && world.seed) ? String(world.seed).slice(0, 28) : '';
  const lost = S.lost ? (' ' + I.t("m1449", { p0: S.lost })) : '';
  const body = [];
  body.push("<div><span>"+I.t("m1568")+"</span> <b>"+escT(S.earned)+"</b> · <span>"+I.t("m1569")+"</span> <b>"+escT(S.spent)+"</b>"+lost+"</div>");
  body.push("<div><span>"+I.t("m1570")+"</span> <b>"+escT(S.dealt)+"/"+escT(S.taken)+"</b> · <span>"+I.t("m1571")+"</span> <b>"+escT(S.looted)+"</b>"+(pvp ? " · PvP "+escT(pvp) : "")+(S.deaths ? " "+I.t("m0322",{p0:(S.deaths)}) : "")+"</div>");
  body.push("<div><span>"+I.t("m1572")+"</span> <b>"+escT(h.name)+" "+escT(S.hp)+"/"+escT(h.hp)+"</b></div>");
  if (seed || S.wraps) body.push("<div><span>"+I.t("m1573")+"</span> <b>"+escT(seed)+(seed ? "…" : "")+"</b> · <span>"+I.t("m1574")+"</span> <b>"+escT(S.wraps)+"</b></div>");
  if (S.cargo) body.push("<div>"+I.t("m0319",{p0:(S.cargo)})+"</div>");
  if (extra) body.push("<div class=\"full\">"+extra+"</div>");
  return "<div class=\"dim sumBrand\"><img class=\"brandLogo\" src=\"icons/logo-64.png\" alt=\"\" aria-hidden=\"true\">SPACE HUNT</div>" +
    "<h2>"+I.t("hud.results.title")+"</h2>" +
    "<p class=\"sumSub\" id=\"sumSub\">"+((opts && opts.sub) ? escT(opts.sub) : "")+"</p>" +
    "<div class=\"sumHero\" aria-label=\""+amtStr+"\">"+ico("coin")+"<span class=\"sumAmt\">"+amtStr+"</span></div>" +
    "<p class=\"sumPayout sumPayState\" id=\"sumPayState\" data-state=\"pending\" data-amt=\""+amtStr+"\"><span class=\"payIco\" aria-hidden=\"true\"></span><span class=\"payTxt\" id=\"sumPayTxt\">"+escT(I.t("hud.results.payPending",{p0:amtStr}))+"</span></p>" +
    "<a class=\"sumVerify\" id=\"sumVerify\" hidden rel=\"noopener noreferrer\" target=\"_blank\"></a>" +
    "<p class=\"sumMeta\"><span>"+I.t("m1565")+"</span> "+escT(S.kills)+" · "+escT(mins)+" <span>"+I.t("m1566")+"</span></p>" +
    "<details class=\"sumMore\"><summary><i class=\"chev\" aria-hidden=\"true\"></i><span>"+I.t("m1567")+"</span></summary>" +
    "<div class=\"sumMoreBody\">"+body.join("")+"</div></details>" +
    sessionResultsBtnsHtml();
}
function sessionResultsStatsHtml(extra, amount) { return sessionResultsPanelHtml(extra, amount); }   // t1541u: alias
function payoutCoinsOf(row, fallback) {   // t1914: show XAH/coins, never raw drops (959000000)
  if (row && row.balance != null && row.balance !== '') {
    const n = Number(row.balance);
    if (Number.isFinite(n)) return n;
  }
  if (row && row.drops != null && row.drops !== '') {
    const d = Number(row.drops);
    if (Number.isFinite(d)) return d >= 1e6 ? d / 1e6 : d;
  }
  return fallback;
}
function payoutTxidOf(row) {   // t1914: prefer the emitted Payment hash over the Invoke
  if (!row) return '';
  for (const k of ['paymentTxid', 'paymentTx', 'emittedTxnId', 'txid', 'resultTx']) {
    const v = String(row[k] || '');
    if (PAYOUT_TX_RE.test(v)) return v;
  }
  return '';
}
const PAYOUT_TX_RE = /^[A-F0-9]{64}$/i;
let sessionEndSockT = 0;
function explorerOriginLive() {
  try {
    const n = (net && net.rules && net.rules.network) || (globalThis.__ticketNetwork) || 'mainnet';
    return explorerOriginFor(n);
  } catch (_) { return explorerOriginFor('mainnet'); }
}
function applyPayoutVerifyLink(txid, { pending = false } = {}) {
  const a = $('sumVerify'); if (!a) return;
  const I18 = globalThis.SpaceHuntI18n;
  while (a.firstChild) a.removeChild(a.firstChild);
  const hash = String(txid || '');
  if (PAYOUT_TX_RE.test(hash)) {
    const url = explorerTxUrl(explorerOriginLive(), hash);
    if (!url) { a.hidden = true; a.removeAttribute('href'); return; }
    a.hidden = false;
    a.setAttribute('rel', 'noopener noreferrer');
    a.setAttribute('target', '_blank');
    a.setAttribute('href', url);
    a.textContent = I18 ? I18.t('fair.verify') : 'Verify payout ↗';
    try { const ps = $('sumPayState'), pt = $('sumPayTxt'); if (ps && pt && I18) { ps.dataset.state = 'done'; pt.textContent = I18.t('hud.results.payDone', { p0: ps.dataset.amt || '' }); } } catch (_) {}   // t2625
    return;
  }
  a.removeAttribute('href');
  if (pending) {
    a.hidden = false;
    a.textContent = I18 ? I18.t('fair.verifyPending') : 'Verify payout —';
  } else {
    a.hidden = true;
    a.textContent = '';
  }
}
function releaseSessionEndSocket(ms, onTimeout) {   // t2800 v3: onTimeout = what to do when no payout message came (node status 'pending' forever -> ledger read)
  clearTimeout(sessionEndSockT);
  sessionEndSockT = setTimeout(() => { try { net.ws && net.ws.close(); } catch (_) {} if (onTimeout) try { onTimeout(); } catch (_) {} }, ms);
}

let resultsWatchT = 0, resultsShownAt = 0;
function stopResultsHuntWatch() { clearInterval(resultsWatchT); resultsWatchT = 0; }
var exitedSid = null;   // t2707u
function startResultsHuntWatch() {   // t2714u: results stay until the player acts; a paid seat in a NEWER sid (bought from the results) enters by itself
  stopResultsHuntWatch();
  resultsShownAt = performance.now();
  const endSid = FLOW.endSid || fSid(net.session) || 0;
  resultsWatchT = setInterval(() => {
    const box = $('summary');
    if (!box || box.style.display === 'none') { stopResultsHuntWatch(); return; }
    if (performance.now() - resultsShownAt < 2500) return;
    if (FLOW.sid > endSid && FLOW.paidHere() && (FLOW.phase === FPH.LOBBY || FLOW.phase === FPH.VERIFY || FLOW.phase === FPH.HUNT)) { stopResultsHuntWatch(); enterPaidSeat(FLOW.phase === FPH.HUNT ? 'new-hunt' : 'lobby'); }
  }, 1000);
}
// t1331u H3: оплаченное место (билет на следующую / перенесённый / оплатил и ушёл в Xaman) — вход охотником без окна оплаты (t1318: окно билета закрыто)
function enterPaidSeat(why) {
  clearBuyTicket();
  if (S.started && !S.ended && ROLE === 'hunter' && performance.now() - paidEnterAt < 3000) return;   // t1378u: два входа подряд (watch + опрос) — один
  paidEnterAt = performance.now(); clearHubChosen();
  softResetAfterSession();
  if (ticketGated()) { forceSpectatorAtHome(why); return; }
  ROLE = 'hunter';
  try { sessionStorage.setItem('hunt.resuming', '1'); } catch (_) {}
  try { ensureSignedHome(); } catch (_) {}
  hideTicket(); startSession();
  const hunt = why === 'hunt' || why === 'extract' || String(why || '').startsWith('new-');
  const tip = hunt ? globalThis.SpaceHuntI18n.t("m0112") : globalThis.SpaceHuntI18n.t("m0426");
  showFlash('<span class="grn">' + escT(tip) + '</span>'); flashT = 4;
  log(tip + (why ? ' [' + why + ']' : ''), 'grn');
}
function softResetAfterSession() {
  stopResultsHuntWatch();
  try { $('summary').style.display = 'none'; } catch (_) {}
  try { if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify({ t: 'leave' })); } catch (_) {}
  try { net.ws && net.ws.close(); } catch (_) {}
  net.ws = null; net.ok = false; net.sessionOver = false; net.locked = false; net.rejected = false; net.kicked = false; net.left = false; net.exitPending = null; net.huntSnapAt = 0; net.huntSnapOthers = null;
  net.stats = null; net.autoOffer = null; net.lootWait = null; net.treasures = new Map(); net.treasureSig = null; net.pool = null; net.bank = null;
  peers.clear(); clearCombat(); hideTicket(); retryBtn(false);
  const keepLog = S.log;
  Object.assign(S, freshS(), { log: keepLog });
  S.started = false; S.ended = false; ROLE = null;
  hideDeathPanel();
  try { const d = $('dock'); if (d) d.style.display = 'none'; } catch (_) {}
  dockKey = '';
}
async function waitForHuntMap({ wantId = null, untilMs = 25000 } = {}) {
  const t0 = Date.now();
  let last = null;
  showTicketPending._waitingMap = true;
  try {
    while (Date.now() - t0 < untilMs) {
      last = await RMx.fetchRoomMap(fetch, { isRandomSeed: C.isRandomSeed, tries: 1, timeoutMs: 4000 });
      if (last && last.ok && (!wantId || last.mapId === wantId)) return last;
      await new Promise(res => setTimeout(res, 400));
    }
  } finally { showTicketPending._waitingMap = false; }
  return last && last.ok ? last : null;
}
async function applyRoomMapInPlace(rmap) {
  if (!rmap || !rmap.ok) return false;
  const next = C.buildWorld(rmap.map, { seed: rmap.seed });
  for (const n of next.treasures) C.guardList(n.treasure, gHp(n.treasure));
  const id = RMx.identityOf(C, next, rmap), td = welcomeDocks({ docks: rmap.docks || [] });   // t2802 v3: rmap.docks = the temp docks rmap.map was built with
  if (WORLD_ID.mapId === id.mapId && WORLD_ID.worldSig === id.worldSig && world && world.seed === next.seed) { TEMP = td; return true; }
  try { for (const a of [...chase.keys()]) endChase(a); } catch (_) {}
  paintJobs.length = 0; ravenPaintYielding = true;
  for (const cp of copies) { try { scene.remove(cp); } catch (_) {} }
  copies.length = 0; solids.length = 0; treasureGroups.clear(); lootCaps.clear(); orbsByAddr.clear();
  orbiters.length = 0; ringObjs.length = 0; safeRings.length = 0; starGlow.length = 0;
  bhDisks.length = 0; eyeGasLayers.length = 0; eyeBodies.length = 0; vigSpheres.length = 0;
  world = next; WORLD_ID = id; TEMP = td;
  fillCopy(0, 0, true);
  await drainRavenPaints();
  for (const n of world.treasures) refreshTreasure(n);
  try { rebuildAllEdges(); } catch (err) { console.error('rebuildAllEdges', err); }
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (i === 0 && j === 0) continue; fillCopy(i, j, false); }
  try { rebuildAllEdges(); } catch (_) {}
  const addr = (AUTH && AUTH.address) || (HOME && HOME.address);
  HOME = (addr && world.byAddr[addr] && world.byAddr[addr].type === 'raven') ? world.byAddr[addr] : (HOME && world.byAddr[HOME.address]) || HOME;
  try { ensureSignedHome(); } catch (_) {}
  if (HOME) try { spawnAt(HOME); highlightHome(); } catch (_) {}
  return true;
}
// t2802 v3: the node's welcome names the session's temp docks (CONTRACTS temp-dock). A wallet in that list gets its own dock: the world is rebuilt in place from the
//   baseline map + applyTempDocks (the node's function, so the same world the core runs), once per docks list, before this welcome is applied. A list that did not change never rebuilds.
async function adoptTempDocks(td, m) {
  if (adoptTempDocks._busy) { adoptTempDocks._late = m; return; }
  adoptTempDocks._busy = true; TEMP = td;   // set first: one attempt per docks list, never a loop
  try { await applyRoomMapInPlace({ ok: true, map: applyTempDocks(sm, td.list), seed: world.seed, mapId: WORLD_ID.mapId, docks: td.list }); }
  catch (e) { try { console.error('[temp-docks] adopt', e); } catch (_) {} }
  adoptTempDocks._busy = false;
  const late = adoptTempDocks._late; adoptTempDocks._late = null;
  try { onNet(m); } catch (_) {}
  if (late) { try { onNet(late); } catch (_) {} }
}
async function enterAfterHuntMap(wantId) {
  if (enterAfterHuntMap._busy) return;
  enterAfterHuntMap._busy = true;
  try {
    const rmap = await waitForHuntMap({ wantId: wantId || null });
    if (rmap && rmap.ok) {
      try { await applyRoomMapInPlace(rmap); } catch (e) { try { console.error('[room-map] adopt', e); } catch (_) {} }
    } else {
      return;   // t1926: do not join the old map — the pending watch will offer Pay again
    }
    if (ROLE !== 'hunter' || (S.started && !S.ended)) return;
    startSession();
  } finally { enterAfterHuntMap._busy = false; }
}
function forceSpectatorAtHome(why) {
  clearBuyTicket();
  softResetAfterSession();
  ROLE = 'spectator';
  try { ensureSignedHome(); } catch (_) {}
  startSession();
  const tip = why === 'new-hunt' || why === 'new-extract' || (why && String(why).startsWith('new-'))
    ? globalThis.SpaceHuntI18n.t("m0324")
    : globalThis.SpaceHuntI18n.t("m0325");
  showFlash('<span class="gold">👁 ' + tip + '</span>'); flashT = 5;
  log('👁 ' + tip + (why ? ' [' + why + ']' : ''), 'gold');
}
function openSummaryModal(html) {   // t3053: single owner for opening #summary (always hides menus & death panel first)
  $('sumtxt').innerHTML = icons(html);
  try { const d = $('dock'); if (d) d.style.display = 'none'; } catch (_) {}
  dockKey = '';
  hideMenus();
  hideDeathPanel();
  $('summary').style.display = 'flex'; bindSessionResultsBtns(); releaseLookForMenu(); startResultsHuntWatch();
  try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}   // t1650u: lobby bg at once, do not wait for the 150 ms poll
  try { syncScreen(); } catch (_) {}   // t1869u: drop inhunt/touch immediately — hubbg would skip the 3D frame that used to do it
}
function bindSessionResultsBtns() {
  const b = $('exitSessionBtn'); if (b) b.onclick = () => { if (net.session && (S.started || S.ended)) exitToSplash(); else exitToMainMenu(); };   // t2370: the modal 'В лобби' uses the same final-leave + hub-chosen + clean reload path as the menu 'Выйти в лобби'
}
function cleanStartUrl() {
  // t1078u: без query в баре; home уже в localStorage (hunt.home)
  try { return location.origin + '/'; } catch (_) { return '/'; }
}
// выход из сессии/итогов → главное меню без повторного SignIn (AUTH в памяти / hunt.auth)
function exitToMainMenu() {
  try { if (typeof PS_MODE !== 'undefined' && PS_MODE) PS_MODE.reset(); } catch (_) {}
  clearBuyTicket();
  markHubChosen();   // t1378u: сам ушёл в хаб — авто-вход не тянет назад
  stopResultsHuntWatch();
  hideMenus();
  try { $('summary').style.display = 'none'; } catch (_) {}
  try { document.exitPointerLock && (_selfUnlock = performance.now(), document.exitPointerLock()); } catch (_) {}
  try { sendExplicitLeave(); } catch (_) {}   // t2714u: never final here (seat parked, the hunt continues; Play resumes it)
  try { net.ws && net.ws.close(); } catch (_) {}
  net.ws = null; net.ok = false; net.sessionOver = false; net.locked = false; net.rejected = false; net.kicked = false; net.left = false; net.exitPending = null; net.huntSnapAt = 0; net.huntSnapOthers = null;
  net.stats = null; net.autoOffer = null; net.lootWait = null; net.treasures = new Map(); net.treasureSig = null; net.pool = null; net.bank = null;
  peers.clear(); clearCombat(); hideTicket(); retryBtn(false);
  const keepLog = S.log;
  Object.assign(S, freshS(), { log: keepLog });
  S.started = false; S.ended = false; ROLE = null;
  try { $('authBox').style.display = 'none'; } catch (_) {}
  try { $('start').style.display = 'none'; } catch (_) {}
  try { $('roleBox').style.display = 'none'; } catch (_) {}
  hideDeathPanel();
  showMainMenu();
  try { syncScreen(); } catch (_) {}
}
function exitToSplash() {
  if (net.left && typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isActive() && !exitToSplash._waitAt) {   // t3052: after the final exit (Q) the seat closes only on ps-exit: keep the socket and the exit re-send up to 4 s, then leave
    exitToSplash._waitAt = performance.now();
    const tick = () => { if (!(typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isActive()) || performance.now() - exitToSplash._waitAt > 4000) { exitToSplash(); return; } psExitRetry(); setTimeout(tick, 250); };
    tick(); return;
  }
  exitToSplash._waitAt = 0;
  try { if (typeof PS_MODE !== 'undefined' && PS_MODE) PS_MODE.reset(); } catch (_) {}
  try { clearWaitSeat(); } catch (_) {}   // t2497
  clearBuyTicket();
  markHubChosen();   // t1378u
  hideMenus();
  try { hideTicket(); } catch (_) {}
  try { $('summary').style.display = 'none'; } catch (_) {}
  try { const clk = $('sessionClock'); if (clk) clk.style.display = 'none'; } catch (_) {}
  try { document.exitPointerLock && (_selfUnlock = performance.now(), document.exitPointerLock()); } catch (_) {}
  if (!net.left) { try { sendExplicitLeave(); } catch (_) {} }   // t2714u: never final here; t3052: no non-final leave after the final one
  try { net.ws && net.ws.close(); } catch (_) {}
  // t761u: экран загрузки (фон хаба + логотип) и сразу в хаб; t1322u: старая CRT-заставка удалена из кода
  if (window.__loadReplay) window.__loadReplay(globalThis.SpaceHuntI18n.t("m0326"), () => pageNav(cleanStartUrl(), 'user'));
  else pageNav(cleanStartUrl(), 'user');
}
$('mmExit') && ($('mmExit').onclick = () => exitToSplash());   // экран загрузки → хаб (t761u); hunt.auth не трогаем
$('mmEndSession') && ($('mmEndSession').onclick = () => endAuthSession());
// t833u дыра 4 / t1676u: dock exit NEVER auto-unloads. Only the explicit «Unload hold» press credits the hold.
// Leaving with a hold (dock exit, menu, disconnect, timer) → the server sends the hold to the cosmic bank (not paid, counted as lost).
function endSession(dk) {
  if (S.ended || net.exitPending) return;
  const online = net.ok && net.ws && net.ws.readyState === 1;
  finishDockExit(online ? 'empty' : 'solo', dk);
}
function finishDockExit(why, dk0) {
  const ep = net.exitPending; net.exitPending = null;
  if (ep && ep.t) clearTimeout(ep.t);
  const dk = dk0 || (ep && ep.dk) || { none: true }; if (S.ended) return;   // t2714u: explicit exit anywhere on the map (no dock needed)
  net.exitAt = Date.now();
  try { FLOW.leave(net.session || FLOW.sid, 'exit'); } catch (_) {}   // t2619: a deferred sign-in revoke waits until the final leave is out
  try { markHubChosen(); } catch (_) {}   // t2631: after Q the sign-in / boot auto-entry must not re-open a node socket (seat) for this hunt
  try { const fs = exitSidNow(); if (fs) markFinishedSid(fs); exitedSid = fs; } catch (_) {}   // t2707u: this hunt is over for this tab, never re-entered
  try { clearWaitSeat(); HW.paid = null; HW.readyFor = null; HW.idleAt = 0; } catch (_) {}   // t2707u: no paid wait seat / 'launch' hold for a hunt we left
  if (S.cargo > 0) lifeNoteLost(S.cargo);   // t1641u: dock leave banks the hold
  if (net.ws && net.ws.readyState === 1) {
    if (why === 'timeout' && S.cargo > 0) log(globalThis.SpaceHuntI18n.t("m0328",{p0:(S.cargo)}), 'red');
    const psActive = !!(PS_CLIENT && PS_CLIENT.state.active);
    try { if (psActive) netSend({ t: 'leave', final: true, why: dk.none ? 'exit' : 'dock' }, true);   // persistent sector: final leave -> ps exit (same signed socket)
      else net.ws.send(JSON.stringify({ t: 'leave', final: true, why: dk.none ? 'exit' : 'dock' })); } catch (_) {}   // t2714u: the ONE final leave (cluster-socket.js:181 signs _leave {final:true})
    try { console.info('[t2714u] leave final', why); } catch (_) {}
    net.left = true;
    if (psActive) releaseSessionEndSocket(PAYOUT_WAIT_MS); else { try { net.ws.close(); } catch (_) {} }
  }
  resumeKeySet(null);
  S.ended = true; S.vx = S.vy = S.vz = 0;
  // t1106u: те же кнопки, что после таймера — Купить билет / В лобби
  const where = dk.none ? '' : dk.isEye ? globalThis.SpaceHuntI18n.t("m1451") : globalThis.SpaceHuntI18n.t("m1452",{p0:(escT(nm(dk.node)))});
  const note = why === 'solo'
    ? "<p class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0329"))+"</p>"
    : "<p class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0330",{p0:(S.balance),p1:(S.cargo > 0 ? globalThis.SpaceHuntI18n.t("m1450",{p0:(S.cargo)}) : '')}))+"</p>";
  // t1541u: variant A
  openSummaryModal(sessionResultsPanelHtml((where ? "<p class=\"dim\">"+where+"</p>" : '') + note, S.balance, { sub: globalThis.SpaceHuntI18n.t("hud.results.subExit") }));
}

// ---------- онлайн-охота воронов (PvP) ----------
// WebSocket /ws/hunt на том же хосте. Войти могут только аккаунты-вороны (сервер сверяет с картой Odin).
// Нет сервера / отказ — игра остаётся одиночной. ?solo=1 — не подключаться.
const NET_OFF = qs.get('solo') === '1';
const PVP_DMG = Math.max(1, Math.min(C.PVP_DMG || 10, DMG_OUT));   // сервер всё равно режет до 10
const PVP_HIT = C.PVP_HIT || 12;
const WARN_NEAR = Math.max(100, qn('warnNear', C.WARN_NEAR || 1400)), WARN_CLOSE = Math.min(WARN_NEAR, C.WARN_CLOSE || 600);
const net = { connectionRef:null,authoritativeNft:0,volleyPlan:createVolleyPlan(),clockOffset:null,clockRtt:Infinity,clockAt:-Infinity,updateRequired:false,epoch:null,seq:0,guardSnap:new Map(), stats: null, autoOffer: null, ws: null, ok: false, addr: null, rejected: false, kicked: false, locked: false, sessionOver: false, session: null, retry: 0, lootWait: null, treasures: new Map(), lastSent: '', bank: null, rules: null, pool: null, pendingUpgrade: null };
try { window.ShTabLock && window.ShTabLock.onBlocked(() => { try { tabLockYield(); } catch (_) {} }); } catch (_) {}   // t1791 (after net exists)

plasmaUI=createPlasmaView({wrap:C.wrap,wdelta:C.wdelta,
  spawn(b,nft,v){const P=NFT.shotProfile(nft||NFT.BASE_ID),s=NFT.makeBoltFx(P,5);if(P?.link&&v.bolts.length>1&&v.bolts[0].id===b.id){const other=v.bolts[1];NFT.linkBolt(s,C.wdelta(b.x,other.x),other.z-b.z,C.wdelta(b.y,other.y));}s.visible=false;scene.add(s);return s;},
  draw(s,pos,b,visible,dt){s.visible=visible;s.position.set(S.x+C.wdelta(S.x,pos.x),pos.z,S.y+C.wdelta(S.y,pos.y));if(s.userData.fx)NFT.updateBoltFx(s,dt,b.vx,b.vz,b.vy,Math.max(0,b.age-b.delay)*Math.hypot(b.vx,b.vy,b.vz));},
  remove(s){scene.remove(s);try{NFT.disposeBoltFx?.(s);}catch{}},
  impact(m){spawnBurst(m.x,m.y,m.z,0x9fe8ff,.12);},
  // t1181 v3: ORIGIN of a delayed (2nd/3rd) bolt = CURRENT muzzle at its release: own ship from S, a peer from its rendered pose.
  // Only the origin moves; the bolt keeps its velocity. over = s past release (late frame) → back the ship off by its velocity·over.
  // Peer: rendered pose or its latest received state (tx…), whichever nose is further forward — the drawn peer lags its state, and
  // updatePeers() moves it after this tick, so the rendered pose alone could start the bolt behind the drawn nose (no extrapolation).
  // t1229u: lateral slot of bolt i exactly as hunt-combat weaponStats() places it (pairs 2.4/3.2/4.4, else 0.9) — origin only.
  sideOf(v,i){const P=NFT.shotProfile(v.nft||NFT.BASE_ID),n=v.bolts.length,sp=P?.shape==='dual_sphere'?4.4:P?.style==='fork'?3.2:P?.style==='twin_stream'?2.4:.9;return (i-(n-1)/2)*sp;},
  anchor(b,over){const own=b.own&&b.from===MY(),p=own?null:peers.get(b.from);if(!own&&!p)return null;
    const v=own?{x:S.vx,y:S.vy,z:S.vz}:{x:b.vx-b.dx*b.spd,y:b.vy-b.dy*b.spd,z:b.vz-b.dz*b.spd};
    const at=q=>{const cp=Math.cos(q.pitch),f={x:Math.cos(q.yaw)*cp,y:-Math.sin(q.yaw)*cp,z:Math.sin(q.pitch)},rt={x:Math.sin(q.yaw),y:Math.cos(q.yaw)};
      return {x:C.wrap(q.x-v.x*over+f.x*9+rt.x*b.side),y:C.wrap(q.y-v.y*over+f.y*9+rt.y*b.side),z:q.z-v.z*over+f.z*9,f};};
    const a=at(own?S:p);if(own||!Number.isFinite(p.tx))return a;const t=at({x:p.tx,y:p.ty,z:p.tz,yaw:Number.isFinite(p.tyaw)?p.tyaw:p.yaw,pitch:Number.isFinite(p.tpitch)?p.tpitch:p.pitch});
    return C.wdelta(a.x,t.x)*a.f.x+C.wdelta(a.y,t.y)*a.f.y+(t.z-a.z)*a.f.z>0?t:a;}
});
const peers = new Map();                  // address → { address, name, x, y, z, yaw, pitch, tx, ty, tz, hp, max, cargo, alive, color, g }
const peerLayer = new THREE.Group(); scene.add(peerLayer);
const pshots = [];                        // чужие заряды — только картинка, урон считает стрелявший + сервер
const PEER_COLORS = [0x46e8ff, 0xffc84a, 0x9dff6a, 0xff8ad8, 0xb39dff];
function netSend(m, force) { if (PS_CLIENT && PS_CLIENT.state.active) { m = PS_CLIENT.translate(m); if (!m) return; }   // persistent sector: game messages -> ps inputs (signed by the same socket). t3048: force = the final exit goes out even when net.ok dropped (the node seat is only freed by this frame)
  if ((force || net.ok) && net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(net.rules?.authority>=2 ? {...m,epoch:net.epoch,seq:++net.seq} : m)); }

// t2721u safety net: the node's own-ship row. > OWN_POS_TOL (+ 0.5 s of travel) on 2 consecutive rows -> adopt the node position (as on a big correction / resume)
const OWN_POS_TOL = 600; let ownPosMiss = 0;
function ownPosCheck(r) {
  if (!S.started || S.ended || S.dead || S.role !== 'hunter' || ![r[1], r[2], r[3]].every(v => typeof v === 'number' && Number.isFinite(v))) { ownPosMiss = 0; return false; }
  const d = Math.hypot(C.wdelta(S.x, r[1]), C.wdelta(S.y, r[2]), r[3] - S.z), tol = OWN_POS_TOL + 0.5 * Math.hypot(S.vx || 0, S.vy || 0, S.vz || 0);
  if (d <= tol) { ownPosMiss = 0; return false; }
  if (++ownPosMiss < 2) return false;
  ownPosMiss = 0; try { console.warn('[pos] node\u2260client d=' + Math.round(d)); } catch (_) {}
  S.x = r[1]; S.y = r[2]; S.z = r[3]; S.vx = S.vy = S.vz = 0; S.auto = null; if (S.pin) S.pin = { x: r[1], y: r[2], z: r[3] }; camInit = false; S.corr = null;
  return true;
}
function noteHuntSnap(list) {   // t2515: freshest pstate roster; used to decide leave final
  if (!S || (S.phase !== 'hunt' && S.phase !== 'extract')) return;
  const others = new Set();
  if (Array.isArray(list)) for (const r of list) {
    const a = Array.isArray(r) ? r[0] : (r && r.address);
    if (a && a !== MY()) others.add(a);
  }
  net.huntSnapAt = Date.now();
  net.huntSnapOthers = others;
}
function lastLiveHunterKnown() {   // true = last live hunter, false = others present / not in hunt, null = unknown (stay non-final)
  if (!S || !S.started || S.ended) return false;
  if (S.phase !== 'hunt' && S.phase !== 'extract') return false;
  if (S.role === 'spectator' || ROLE === 'spectator') return false;
  if (!net.huntSnapAt) return null;
  if (Date.now() - net.huntSnapAt > 2500) return null;
  for (const a of (net.huntSnapOthers || [])) {
    if (a === MY()) continue;
    const p = peers.get(a);
    if (!p || p.alive !== false) return false;
  }
  for (const p of peers.values()) {
    if (p.address === MY()) continue;
    if (p.role === 'spectator') continue;
    if (p.alive !== false) return false;
  }
  return true;
}
function sendExplicitLeave(opts) {   // t2714u: non-final by default (seat parked, resume grace, hunt continues). final ONLY from huntExitFinal().
  if (!(net.ws && net.ws.readyState === 1)) return { sent: false, final: false };
  const fin = !!(opts && opts.final === true && opts.explicit === true);
  if (fin) {
    if (S.cargo > 0) lifeNoteLost(S.cargo);
    try { resumeKeySet(null); } catch (_) {}
    try {
      const psActive = !!(typeof PS_CLIENT !== 'undefined' && PS_CLIENT && PS_CLIENT.state && PS_CLIENT.state.active);
      if (psActive) netSend({ t: 'leave', final: true, why: opts.why || 'exit' }, true);
      else net.ws.send(JSON.stringify({ t: 'leave', final: true, why: opts.why || 'exit' }));
    } catch (_) {}
    net.left = true;
  } else {
    try { net.ws.send(JSON.stringify({ t: 'leave', cancel: true })); } catch (_) {}
  }
  try { console.info('[t2714u] leave', fin ? 'final' : 'non-final', (opts && opts.why) || ''); } catch (_) {}
  return { sent: true, final: fin };
}
function netClose(opts) { plasmaUI?.reset();net.volleyPlan.clear();const ws = net.ws; net.ws = null; net.ok = false; RS.on = false; clearPeers(); if (ws) { if (!(opts && opts.silent)) { try { ws.send(JSON.stringify({ t: 'leave' })); } catch (_) {} } try { ws.close(); } catch (_) {} } }
function netConnect() {
  if (NET_OFF || !HOME) return;
  try { if (window.ShTabLock && window.ShTabLock.blocked()) return; } catch (_) {}   // t1791: a quiet tab (game open in another tab) never joins
  if (typeof WebSocket === 'undefined') { noSectorFallback(globalThis.SpaceHuntI18n.t("m0334")); return; }
  ensureSignedHome();   // t1097u
  const joinAddr = joinHomeAddress();
  if (!joinAddr) return;
  if (net.ws && net.addr === joinAddr && net.ws.readyState <= 1) return;
  if (net.ws) netClose();
  net.rejected = net.kicked = false; net.left = false;net.updateRequired=false;
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/hunt';
  let ws; try { ws = new WebSocket(url); } catch (_) { noSectorFallback(globalThis.SpaceHuntI18n.t("m0335")); return; }
  net.ws = ws; net.addr = joinAddr; net.ok = false;
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', protocol:2,plasma:2,map:RMx.MAP_PROTO,world:WORLD_ID,address: joinAddr, name: (HOME && HOME.address === joinAddr && HOME.name) || null, nick: myNick() || null, nft: nftActive() ? nftDef.id : 0, seed: world.seed, ledger: world.ledger, mode: world.mode,
    ticket: qs.get('ticket') ? { tx: qs.get('ticket') } : null,
    authAddress: AUTH && AUTH.address || null, sid: AUTH && AUTH.sid || null, cid: CLIENT_ID,   // t1022u: окно помечено входом — сервер выбьет при новом SignIn, старый sid не пустит
    skipLobby: qs.get('skipLobby') === '1',
    spectate: ROLE === 'spectator',
    payNext: qs.get('payNext') === '1',
    resumeKey: ROLE === 'spectator' ? null : resumeKeyGet(),   // t833u: возврат охотника после обрыва
    takeOver: ROLE === 'spectator' ? null : (net.takeOverTok || null),   // t1018u: перехват после Xaman SignIn
  }));
  ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (_) { return; } if (net.ws === ws) onNet(m); };
  ws.onerror = () => {};
  ws.onclose = () => {
    if (net.ws !== ws) return;
    plasmaUI?.reset();net.volleyPlan.clear();
    const was = net.ok; net.ws = null; net.ok = false; RS.on = false; clearPeers();
    if (net.lootWait && !net.updateRequired) { const n = world.byAddr[net.lootWait.address]; net.lootWait = null; if (n && n.treasure) collectTreasure(n, true); }   // сервер пропал — забираем локально
    if (was && !net.sessionOver && !net.left) log(globalThis.SpaceHuntI18n.t("m0336"), 'dim');
    if (!was && !net.updateRequired) noSectorFallback(globalThis.SpaceHuntI18n.t("m0335"));
    if (!net.rejected && !net.kicked && !net.locked && !net.sessionOver && !net.left && (was || net.retry) && net.retry < 6 && S.started) { net.retry++; setTimeout(() => { if (!net.ws) netConnect(); }, 2000 * net.retry); }
  };
}
// клады сектора с сервера: та же раскладка — просто сверка монет/охраны; другая книга — раскладка комнаты
// Онлайн сервер авторитетен: на карте ТОЛЬКО клады из списка сервера (LIVE — билеты + обеспеченный пулом банк).
// Свои 24 клада из сида (C.POOL) клиент онлайн не показывает и не лутает — иначе «клада больше, чем в пуле».
let lootBuildQ = [];
let lootBuildRaf = 0;
function enqueueTreasureBuild(nodes) {
  for (const n of nodes) if (n && !lootBuildQ.includes(n)) lootBuildQ.push(n);
  if (lootBuildRaf) return;
  const step = () => {
    lootBuildRaf = 0;
    const n = lootBuildQ.shift();
    if (!n) return;
    try { refreshTreasure(n); } catch (_) {}
    n._lootPending = false;
    if (lootBuildQ.length) lootBuildRaf = requestAnimationFrame(step);
  };
  lootBuildRaf = requestAnimationFrame(step);
}
// t1905: during the red verify window, compile/upload capsule+halo copies a few per frame so hunt-start is not one long hitch.
function scheduleHuntPrewarm() {
  if (scheduleHuntPrewarm._on || qs.get('prewarm') === '0') return;
  scheduleHuntPrewarm._on = true;
  const hidden = [];
  let i = 0;
  const N = 18;   // two treasures × 9 torus copies
  const step = () => {
    const end = Math.min(i + 3, N);
    for (; i < end; i++) {
      try {
        const cap = lootCapsuleMesh(THREE, { renderer });
        cap.visible = false;
        cap.position.copy(camera.position);
        scene.add(cap);
        hidden.push(cap);
        const hs = new THREE.Sprite(coinMat.clone());
        hs.visible = false;
        cap.add(hs);
      } catch (_) {}
    }
    if (i === end) { try { renderer.compile(scene, camera); } catch (_) {} }
    if (i < N) requestAnimationFrame(step);
    else {
      for (const g of hidden) { try { scene.remove(g); } catch (_) {} }
      scheduleHuntPrewarm._on = false;
    }
  };
  requestAnimationFrame(step);
}
function applyRoomTreasures(list, ledger, opts) {
  net.treasures.clear(); for (const t of list) if (!t.local) net.treasures.set(t.address, { coins: t.coins, guards: t.guards, ghp: Array.isArray(t.ghp) ? t.ghp : null });
  const sig = [...net.treasures.keys()].sort().join(',') + '|' + list.filter(t => !t.local).map(t => t.coins0 || 0).join(',');
  const changed = sig !== net.treasureSig; net.treasureSig = sig;
  if (changed) {
    for (const n of world.treasures) { if (net.treasures.has(n.address)) continue; endChase(n.address); n.treasure = null; n._lootPending = false; refreshTreasure(n); }
    world.treasures = [];
    for (const t of list) { const n = world.byAddr[t.address]; if (!n || t.local) continue;
      const old = n.treasure;
      const same = old && old.coins0 === t.coins0 && old.guards0 === t.guards0;
      if (!same) {
        if (old) endChase(n.address);
        n.treasure = { coins: t.coins, coins0: t.coins0, share: t.share, guards: t.guards, guards0: t.guards0, perGuard: t.perGuard, attempts: 0 };
      }
      if (t.guardHp) n.treasure.guardHp = t.guardHp;
      if (t.jackpot) n.treasure.jackpot = true;
      if (t.fromBank) n.treasure.fromBank = true;
      if (t.fromTickets) n.treasure.fromTickets = true;
      world.treasures.push(n); }
    // t845u: «Карта кладов сектора — книга #…» в лог HUD не пишем
  }
  if (!changed && lootBuildQ.length) { dockKey = ''; return; }   // t1905: a chunked build is already in flight
  const toBuild = [];
  for (const n of world.treasures) { const nt = net.treasures.get(n.address); if (!nt) continue; const t = n.treasure;
    const sig0 = t.coins + '|' + t.guards + '|' + (lootCaps.get(n.address) || []).length;
    if (nt.coins <= 0) { t.coins = 0; t.guards = 0; t.gs = null; } else { t.coins = nt.coins; if (nt.ghp && nt.ghp.length <= t.guards) applyGhp(n, nt.ghp, null, true); else setGuards(n, nt.guards, true); }
    C.guardList(t, gHp(t));
    // t991u: пересборка капсул ×9 копий только при реальном изменении (раньше — все клады на каждом clock → рывок кадра)
    const need = changed || sig0 !== t.coins + '|' + t.guards + '|' + (lootCaps.get(n.address) || []).length;
    if (need && opts && opts.chunk) { n._lootPending = true; toBuild.push(n); }
    else if (need) { refreshTreasure(n); n._lootPending = false; }
    else if (n._lootPending) { /* already queued */ }
    else syncChase(n); }
  dockKey = '';
  if (toBuild.length) enqueueTreasureBuild(toBuild);
}
// t661u: HP стражей клада решает сервер (ghp — массив по слотам, порядок у всех одинаковый). ki — слот сбитого стража.
// Совпадает длина — правим HP на месте (корпуса в погоне не пересоздаются); сбит один — вырезаем его слот; иначе пересобираем.
function applyGhp(n, ghp, ki, quiet) {
  const t = n && n.treasure; if (!t || t.coins <= 0 || !Array.isArray(ghp)) return false;
  const gs = C.guardList(t, gHp(t)); let changed = false;
  if (ki != null && ki >= 0 && ki < gs.length && gs.length === ghp.length + 1) { gs.splice(ki, 1); changed = true; }
  if (gs.length !== ghp.length) { endChase(n.address); t.guards = ghp.length; t.gs = null; C.guardList(t, gHp(t)); changed = true; }
  t.guards = t.gs.length; t.gs.forEach((g, i) => { g.hp = Math.max(1, Math.min(g.max, +ghp[i] || g.max)); });
  if (changed && !quiet) refreshTreasure(n); else syncChase(n);   // t901u: погоня всегда видит актуальный t.gs (сбитые/пересозданные корпуса)
  return changed;
}
// охрана убывает: снимаем самых побитых стражей, остальные корпуса сохраняют HP
function setGuards(n, guards, quiet) {
  const t = n.treasure; if (!t || t.coins <= 0) return;
  guards = Math.max(0, guards | 0); if (guards >= t.guards) return;
  const gs = C.guardList(t, gHp(t)); gs.sort((a, b) => b.hp - a.hp); gs.length = guards; t.guards = guards;
  if (!quiet) refreshTreasure(n);
}
// t1521u: dock labels — captain dock = MAG; 1) profile nickname; 2) public explorer/registry name (server cache); 3) short wallet. Display only.
const DOCK_CAPTAIN = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', DOCK_CAPTAIN_LABEL = 'MAG';
const cleanDn = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim() : '';
let DOCK_NAMES = Object.create(null);
function dockSrcOk(src) { return /^(captain|game|nick)$/.test(String(src || '')); }   // t2655 C: drop explorer aliases (odinseyes, xumm.app, …)
function dockNameOf(a) { try { const d = a && DOCK_NAMES[a]; return (d && d.name && dockSrcOk(d.src)) ? d.name : ''; } catch (_) { return ''; } }
function setDockNames(o) {
  if (!o || !o.names || typeof o.names !== 'object') return false;
  const m = Object.create(null);
  for (const [a, v] of Object.entries(o.names)) { if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a) || !v) continue; const n = cleanDn(v.name), src = String(v.src || '').slice(0, 24); if (n && dockSrcOk(src)) m[a] = { name: n, src }; }
  DOCK_NAMES = m; return true;
}
setDockNames(DOCK_NAMES_SNAPSHOT);
async function loadDockNames() {
  try { const r = await fetch('/api/dock-names', { cache: 'no-store' }); if (r.ok && /json/.test(r.headers.get('content-type') || '')) setDockNames(await r.json()); } catch (_) {}
}
loadDockNames(); setInterval(loadDockNames, 10 * 60 * 1000);
function dockLabel(addr, liveName) {
  if (addr === DOCK_CAPTAIN) return DOCK_CAPTAIN_LABEL;
  const mapped = dockNameOf(addr);
  if (mapped && DOCK_NAMES[addr] && DOCK_NAMES[addr].src === 'game') return mapped;   // t1521u: a game nick beats a live peer label
  const live = cleanDn(liveName || '');
  return live || mapped || C.short(addr);
}
const peerName = v => typeof v === 'string' ? (v.replace(/[\u0000-\u001f\u007f<>"`]/g, '').slice(0, 40) || null) : null;   // t1301u H2
function upsertPeer(m) {
  if (!m.address || m.address === MY()) return null;
  let p = peers.get(m.address), fresh = !p;
  if (!p) { p = { address: m.address, name: peerName(m.name), x: m.x, y: m.y, z: m.z, yaw: 0, pitch: 0, color: PEER_COLORS[C.fnv1a(m.address) % PEER_COLORS.length], g: null }; peers.set(m.address, p); }
  for (const k of ['name', 'hp', 'max', 'cargo', 'alive', 'role', 'nft']) if (m[k] !== undefined) p[k] = k === 'name' ? peerName(m.name) : m[k];
  if (m.eng !== undefined) p.eng = m.eng === 1 || m.eng === 2 ? m.eng : 0;   // t1131u: визуальная тяга пира (старые клиенты/сервер не шлют — эвристика ниже)
  if (Number.isFinite(m.x)) {
    // t970u: дальние peer — реже принимаем state (CPU/lerp); ближние и fresh — каждый пакет
    let take = true;
    if (PEER_FAR_MS > 0 && p.seen && !fresh) {
      const dx = C.wdelta(S.x, m.x), dy = C.wdelta(S.y, m.y), dz = (m.z || 0) - S.z;
      const d = Math.hypot(dx, dy, dz), now = performance.now();
      if (d > PEER_LOD_D && now - (p._posAt || 0) < PEER_FAR_MS) take = false;
      else p._posAt = now;
    }
    if (take) {
      p.tx = m.x; p.ty = m.y; p.tz = m.z; p.tyaw = m.yaw || 0; p.tpitch = m.pitch || 0;
      if (fresh || !p.seen) { p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = p.tyaw; p.pitch = p.tpitch; p.pmReset = true; } p.seen = true;
      pmSample(p, m, performance.now() / 1000, C);   // t1781u: история прихода → скорость для плавного dead reckoning
    } else p.seen = true;
  }
  if (!p.g) p.g = makePeerShip(p);
  applyPeerNft(p);
  return fresh ? p : null;
}
function removePeer(a) { const p = peers.get(a); if (!p) return; if (p.g) { const u = p.g.userData; if (u && u.body) disposeHitFlash(u.body); peerLayer.remove(p.g); if (u && u.nftMesh) { try { NFT.disposeShip(u.nftMesh); } catch (_) {} u.nftMesh = null; } } peers.delete(a); }
function clearPeers() { for (const a of [...peers.keys()]) removePeer(a); }
const pnm = a => { const p = peers.get(a), n = world.byAddr[a]; return (p && p.name) || (n && n.name) || C.short(a); };
// t1331u H4: лобби вооружено после idle → новый room.session; welcome не приходит. Сообщения этого же сокета — текущая сессия сервера.
function adoptNetSession(m) {
  if (!net.ok || !m || typeof m.session !== 'string' || !m.session || m.session === net.session) return;
  net.session = m.session;
  if (net.plasmaRound !== m.session) { try { plasmaUI?.reset(m.session, net.connectionRef); } catch (_) {} net.plasmaRound = m.session; }
}
function applyNetClock(m, quiet) {
  if (typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isActive()) return;   // persistent sector owns phase + personal timer
  if (flowOn() && m && m.phase && S.started && !S.ended && (S.phase === 'hunt' || S.phase === 'extract') && m.phase !== 'hunt' && m.phase !== 'extract' && (!m.session || fSid(m.session) === fSid(net.session))) { m = { ...m }; delete m.phase; delete m.leftMs; }   // t2714u: a stale lobby/verify/idle for the running sid never rewinds the hunt (the flow decides END)
  const prevPhase = S.phase;
  if (m.rules) { net.rules = m.rules; if ('aimAssist' in m.rules) net.aimAssist = !!m.rules.aimAssist; }
  if (m.pool) net.pool = m.pool;
  if (m.bank) net.bank = m.bank;
  if (m.phase) S.phase = m.phase;
  if (Array.isArray(m.roles)) {
    const me = m.roles.find(r => r.address === MY());
    if (me && me.role) S.role = roleFor(me.role, MY(), TEMP, S.role, paidLatch(m.session));   // t2802 v3: 'no-dock' = paid without a provable dock: watch (ticket refunded in R) - unless the wallet has a temp dock in docks
    if (me && me.role === 'no-dock' && roleFor('no-dock', MY(), TEMP, null, paidLatch(m.session)) === 'spectator' && net.noDockFor !== net.session) { net.noDockFor = net.session; log(globalThis.SpaceHuntI18n.t('hunt.noDock'), 'gold'); }
    for (const r of m.roles) { const p = peers.get(r.address); if (p) p.role = r.role; }
  }
  syncTicketAdmission(m);
  closeRetryIfLate();
  // t2560 bug2: a new cluster lobby opened while an unpaid hunter waits on the ticket card -> request the ticket now (welcome only came at idle)
  if (m.phase === 'lobby' && prevPhase !== 'lobby' && ROLE === 'hunter' && S.started && !S.ended && net.ok && !ticketAdmittedHunter()) { try { offerTicketForPlayer({ ...m, rules: m.rules || net.rules || {}, session: m.session || net.session }); } catch (_) {} }
  if ((S.phase === 'hunt' || S.phase === 'extract') && (S.role === 'hunter' || (S.role === 'pending' && ticketAdmissionMatches('ticket', net.session)))) {   // t1318u: охота идёт, охотник допущен — окно билета и фон лобби снять
    const tb = $('ticketBox');
    if (tb && tb.style.display === 'flex' && tb.dataset.kind !== 'next' && tb.dataset.state !== 'paid') hideTicket();
    else { try { window.__hubBg && window.__hubBg.set(window.__hubBg.want()); } catch (_) {} }
  }
  if (m.leftMs != null) S.clock = { left: m.leftMs, at: performance.now(), w5: !!(S.clock && S.clock.w5) };
  try { renderSessionClock(); } catch (_) {}   // t1905: paint the server clock before any heavy loot work so the last red 00:01 frame is not frozen
  if (m.phase === 'verify' && m.phase !== prevPhase) { try { scheduleHuntPrewarm(); } catch (_) {} }
  if (S.phase === 'lobby' || S.phase === 'verify') {   // сервер: охота ещё не идёт — держим док; t961u: не spawnAt каждый clock (сбрасывал yaw/orbit)
    if (S.role === 'hunter') S.role = 'pending';
    // t1057u: новое лобби после гибели — снять death-lock / баннер «уничтожен», вернуть корпус
    {
      const staleDeath = S.dead || /уничтожен|зритель до следующей/i.test(($('banner') && $('banner').textContent) || '');
      if (staleDeath && (S.role === 'pending' || S.role === 'hunter' || ROLE === 'hunter')) {
        clearDeathSpectateUI({ fullHp: true, forceBannerHide: true, role: S.role === 'hunter' ? 'pending' : S.role });
      }
    }
    if (!S.dead && (S.role !== 'spectator' || ROLE === 'hunter')) {
      if (!S.pin) { spawnAt(HOME); S.pin = { x: S.x, y: S.y, z: S.z }; }
      else { S.x = S.pin.x; S.y = S.pin.y; S.z = S.pin.z; }   // позиция дока без сброса обзора
      S.vx = S.vy = S.vz = 0; S.auto = null; clearCombat();
      if (S.role === 'pending' || S.role === 'hunter') { try { if (S.hp < hull().hp * 0.5) S.hp = hull().hp; } catch (_) {} }
    }
  } else if (S.phase === 'hunt' && S.role === 'hunter') {
    if (S.pin) { orbitYaw = 0; orbitPitch = 0; }   // t961u: к старту охоты — камера за корму
    S.pin = null;
  }
  if (m.treasures) {
    const chunk = (m.phase === 'verify' || (m.phase === 'hunt' && prevPhase === 'verify') || (S.phase === 'hunt' && prevPhase !== 'hunt'));
    applyRoomTreasures(m.treasures, m.ledger || world.ledger, chunk ? { chunk: true } : null);
  }
  if (m.warn === '5m') { sfx('warn5'); if (S.clock) S.clock.w5 = true; showFlash(globalThis.SpaceHuntI18n.t("m0337")); log(globalThis.SpaceHuntI18n.t("m0337"), 'gold'); }
  // объявления фаз — только при переходе (clock тикает каждые 15 с с тем же phase и дублировал «Охота началась»)
  const entered = m.phase && m.phase !== prevPhase;
  if (entered && m.phase === 'hunt') { try { gyroRecenterHorizon(); } catch (_) {} }   // t1111u: quiet/resume тоже
  const clearedNow = m.warn === 'cleared' || (m.phase === 'extract' && m.reason === 'cleared');   // t833u дыра 6: и при входе/переподключении в этот экстракт
  if (clearedNow && !S.cleared) {   // t829u: весь клад сектора собран — охота окончена досрочно
    sfx('warn1'); S.cleared = true;
    showFlash("<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0049"))+"</span>"); flashT = 5;
    log(globalThis.SpaceHuntI18n.t("m0338"), 'gold');
  } else if ((m.phase === 'extract' || m.warn === 'extract') && (entered || m.warn === 'extract') && prevPhase !== 'extract') {
    showFlash(globalThis.SpaceHuntI18n.t("m0339"));
    if (!quiet) log(globalThis.SpaceHuntI18n.t("m0340"), 'gold');
  } else if (!quiet && entered && m.phase === 'hunt') {
    // t1106u: залип на итогах прошлого раунда — новая охота → зритель у своего дока (до flash охотника)
    if (net.sessionOver || ($('summary') && $('summary').style.display === 'flex')) {
      stopResultsHuntWatch();   // t1331u H3: держатель билета этой охоты — охотником, остальные — зрителями как раньше
      if (isFinishedSid(m.session) || (exitedSid && finSidNum(m.session) === finSidNum(exitedSid))) return;   // t2712u: the hunt we finished/left, not a new one
      if (FLOW.paidHere() && fSid(m.session) > (FLOW.endSid || 0)) enterPaidSeat('new-hunt');   // t2714u: results stay; only a paid seat of the NEW sid enters (no spectator pull, no re-entry)
      return;
    }
    log(globalThis.SpaceHuntI18n.t("m1453",{p0:(m.pool ? " "+globalThis.SpaceHuntI18n.t("m0342",{p0:(m.pool.pool),p1:(m.pool.small),p2:(m.pool.jackpot)}) : ''),p1:(S.role === 'hunter' ? " "+globalThis.SpaceHuntI18n.t("m0343") : '')}), 'grn');
    if (S.role === 'hunter') {
      clearDeathSpectateUI({ fullHp: S.hp <= 0, forceBannerHide: true }); // t1057u
      showFlash("<span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m0344"))+"</span>"); flashT = 3;
      try { applyTouchUI(); } catch (_) {}
    }
    else if (ROLE === 'hunter' && Array.isArray(m.roles)) { log(globalThis.SpaceHuntI18n.t("m1454",{p0:(C.SPECTATOR_SPEED || 9)}), 'red'); showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0346"))+"</span>"); flashT = 4; }
  } else if (!quiet && entered && m.phase === 'verify') {
    log(globalThis.SpaceHuntI18n.t("m0347"), 'gold');
    const tb = $('ticketBox');
    if (tb && tb.style.display === 'flex' && tb.dataset.kind !== 'next' && tb.dataset.state !== 'paid') showTicketSalesClosed();
  }
  else if (entered && (m.phase === 'lobby' || m.phase === 'idle') && (prevPhase === 'verify' || prevPhase === 'end' || prevPhase === 'extract' || prevPhase === 'hunt')) {
    const tb = $('ticketBox');
    if (tb && tb.style.display === 'flex' && (tb.dataset.state === 'closed-sales' || tb.dataset.state === 'pending' || tb.dataset.state === 'denied') && ROLE === 'hunter') {
      net.autoOffer = null;
      showTicketPending();
    }
  }
  else if (!quiet && entered && m.phase === 'lobby' && (prevPhase === 'idle' || !prevPhase)) {
    log(globalThis.SpaceHuntI18n.t("m0348"), 'gold');
    showFlash("<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0349"))+"</span>"); flashT = 3;
  } else if (!quiet && entered && m.phase === 'idle') {
    log(globalThis.SpaceHuntI18n.t("m0350"), 'dim');
    showFlash("<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0351"))+"</span>"); flashT = 3;
  }
  if (m.phase === 'idle') { S.clock = { left: 0, at: performance.now(), w5: false }; }
  dockKey = '';
}
// сектор не ответил / отказал: без сервера нет ни билетов, ни проверки — охоту не изображаем.
// ?skipLobby=1 (плейтест) → одиночная охота; иначе стоим в лобби с подсказкой.
// t1018u: ворон уже в секторе на другом устройстве → «Перехватить» через Xaman SignIn (доказательство кошелька, не оплата)
let takeOverPollT = 0;
function showTakeOverBox() {
  let b = $('takeOverBox');
  if (!b) {
    b = document.createElement('div'); b.id = 'takeOverBox'; b.className = 'modal'; b.style.zIndex = 9;
    b.innerHTML = "<div class=\"box\" style=\"text-align:center;max-width:420px\"><h3>"+(globalThis.SpaceHuntI18n.ht("m0352"))+"</h3><p id=\"toText\"></p><img id=\"toQr\" alt=\"QR\" style=\"display:none;width:200px;height:200px;margin:8px auto;background:#fff\"><p><a id=\"toWeb\" target=\"_blank\" rel=\"noopener\" style=\"display:none\">"+(globalThis.SpaceHuntI18n.ht("m0085"))+"</a></p><button id=\"toGo\" type=\"button\">"+(globalThis.SpaceHuntI18n.ht("m0353"))+"</button> <button id=\"toNo\" type=\"button\">"+(globalThis.SpaceHuntI18n.ht("m0354"))+"</button></div>";
    document.body.appendChild(b);
    $('toNo').onclick = () => { takeOverPending = 0; clearInterval(takeOverPollT); b.style.display = 'none'; noSectorFallback(globalThis.SpaceHuntI18n.t("m0355")); authWatch(); };   // t1047u: отмена не глушит kick 6 мин
    $('toGo').onclick = takeOverStart;
  }
  $('toText').textContent = globalThis.SpaceHuntI18n.t("m0356");
  $('toQr').style.display = 'none'; $('toWeb').style.display = 'none'; $('toGo').style.display = '';
  b.style.display = 'flex';
  try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); } } catch (_) {}
}
async function takeOverStart() {
  clearInterval(takeOverPollT); takeOverPending = Date.now();
  const addr = HOME && HOME.address;
  $('toText').textContent = globalThis.SpaceHuntI18n.t("m0087"); $('toGo').style.display = 'none';
  let j = null;
  try { const r = await fetch('/api/xaman-auth?purpose=takeover&cid=' + encodeURIComponent(CLIENT_ID || ''), { method: 'POST', cache: 'no-store' }); j = await r.json(); } catch (_) {}
  if (!j || !j.uuid) { takeOverPending = 0; $('toText').textContent = globalThis.SpaceHuntI18n.t("m1455",{p0:(j && globalThis.SpaceHuntI18n.localizeText(j.error) ? ' (' + globalThis.SpaceHuntI18n.localizeText(j.error) + ')' : '')}); $('toGo').style.display = ''; authWatch(); return; }   // t1047u
  $('toText').textContent = globalThis.SpaceHuntI18n.t("m1456",{p0:(C.short(addr))});
  if (j.qr) { $('toQr').src = j.qr; $('toQr').style.display = 'block'; }
  const w = $('toWeb'); w.href = j.deeplink && /Android|iPhone|iPad/i.test(navigator.userAgent) ? j.deeplink : (j.web || '#'); w.style.display = '';
  const uuid = j.uuid, toPollKey = typeof j.pollKey === 'string' ? j.pollKey : '';   // t1301u H3
  takeOverPollT = setInterval(async () => {
    let s = null;
    try { const r = await fetch('/api/xaman-auth?uuid=' + encodeURIComponent(uuid), { cache: 'no-store', headers: { 'x-auth-key': toPollKey } }); s = await r.json(); } catch (_) { return; }
    if (!s || s.uuid !== uuid) return;
    if (s.status === 'signed') {
      clearInterval(takeOverPollT);
      if (s.address !== addr) { takeOverPending = 0; setTimeout(authSessionCheck, 50); }
      if (s.address !== addr || !s.takeOver) { $('toText').textContent = globalThis.SpaceHuntI18n.t("m1457",{p0:(C.short(s.address || '')),p1:(C.short(addr))}); $('toQr').style.display = 'none'; $('toGo').style.display = ''; return; }
      $('takeOverBox').style.display = 'none';
      // t1022u: перехват — тоже новый SignIn (новый sid). Берём его себе, иначе это окно само себя выбьет опросом.
      takeOverPending = 0;
      if (typeof s.sid === 'string' && s.sid) { if (!AUTH || AUTH.address !== s.address) AUTH = { address: s.address, analyticsOnly:!!s.analyticsOnly,hasRaven: !!s.hasRaven, at: Date.now() }; AUTH.sid = s.sid;globalThis.SpaceHuntI18n.syncAuth(AUTH);AUTH.analyticsOnly=!!s.analyticsOnly;serverAnalytics?.syncAuth(); AUTH.at = Date.now(); if (s.userToken) AUTH.userToken = s.userToken; delete AUTH.commsToken; try { localStorage.setItem('hunt.auth', JSON.stringify(AUTH)); } catch (_) {} authWatch(); }
      log(globalThis.SpaceHuntI18n.t("m0361"), 'grn');
      net.takeOverTok = s.takeOver; sectorDown = false;
      if (net.ws) netClose();
      netConnect();
      setTimeout(() => { net.takeOverTok = null; }, 15000);
    } else if (s.status === 'denied') { clearInterval(takeOverPollT); takeOverPending = 0; $('toText').textContent = '⛔ ' + (s.reason || globalThis.SpaceHuntI18n.t("m0091")); $('toGo').style.display = '';
    } else if (s.status === 'rejected' || s.status === 'expired' || s.status === 'unknown') { takeOverPending = 0;
      clearInterval(takeOverPollT);
      $('toText').textContent = s.status === 'rejected' ? globalThis.SpaceHuntI18n.t("m0092") : globalThis.SpaceHuntI18n.t("m0093"); $('toQr').style.display = 'none'; $('toGo').style.display = '';
    }
  }, 2500);
}
// t2707u: finished-hunt guard. Only a cluster sid ('S117' or '117') counts; other session names are ignored, not digit-scraped.
function finSidNum(sid) { const m = /^S?(\d+)$/.exec(String(sid == null ? '' : sid).trim()); return m ? Number(m[1]) : 0; }
function isFinishedSid(sid) { const n = finSidNum(sid); if (!n) return false; try { return (JSON.parse(sessionStorage.getItem('hunt.finishedSids') || '[]') || []).map(Number).includes(n); } catch (_) { return false; } }
function exitSidNow() {   // the cluster sid of the hunt this tab is leaving: bridge seat sid, else hunt-room / wait-seat names in S<sid> form
  const c = []; try { const w = net.ws; if (w && (w.seatSid || w.sid)) c.push('S' + (w.seatSid || w.sid)); } catch (_) {}
  try { c.push(net.session, ticketClk && ticketClk.session, (readWaitSeat() || {}).session, HW.huntSess); } catch (_) {}
  for (const s of c) if (finSidNum(s)) return 'S' + finSidNum(s);
  return null;
}
function markFinishedSid(sid) { if (!finSidNum(sid)) return; const n = finSidNum(sid); if (!n) return; let a = []; try { a = JSON.parse(sessionStorage.getItem('hunt.finishedSids') || '[]') || []; } catch (_) {} if (!a.includes(n)) a.push(n); try { sessionStorage.setItem('hunt.finishedSids', JSON.stringify(a.slice(-8))); } catch (_) {} }   // t2350 (same key as cluster-socket.js)
function noSectorFallback(why) {
  const first = !sectorDown; sectorDown = true;
  if (!first || !S.started || S.ended || (S.phase !== 'lobby' && S.phase !== 'verify')) return;
  if (localHuntAllowed()) { startLocalHunt(); S.pin = null; return; }
  if (S.clock) S.clock.wait = true;
  if (payPending) showTicketPending(globalThis.SpaceHuntI18n.t("m0362"));
  log(globalThis.SpaceHuntI18n.t("m0363",{p0:(why)}), 'red');
  showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0364"))+"</span>"); flashT = 5;
}
function localClock(dt) {
  if (flowOn() || net.ok || !S.started || S.ended || !S.clock || S.clock.wait) return;   // t2714u: online never counts locally
  if (S.phase !== 'hunt' && S.phase !== 'extract') return;   // лобби/проверку ведёт только сервер
  // t1106u: после обрыва WS серверный clock.at замораживал конец — переводим в локальный отсчёт
  if (!S.clock.at) S.clock.at = performance.now();   // t2712u: wall-clock projection, same formula as clockLeftMs()
  const leftNow = clockLeftMs();
  if (S.phase === 'hunt' && leftNow <= C.CLOCK_WARN_5_MS && !S.clock.w5) { sfx('warn5'); S.clock.w5 = true; showFlash(globalThis.SpaceHuntI18n.t("m0337")); log(globalThis.SpaceHuntI18n.t("m0337"), 'gold'); }
  if (leftNow > 0) return;
  if (S.phase === 'hunt') {
    S.phase = 'extract'; S.clock.left = C.EXTRACT_MS; S.clock.at = performance.now();
    showFlash(globalThis.SpaceHuntI18n.t("m0339")); log(globalThis.SpaceHuntI18n.t("m0365"), 'gold'); return;
  }
  if (S.phase === 'extract') localTimeoutEnd();
}
function localTimeoutEnd() {
  let left = 0, stars = 0;
  for (const n of world.treasures) { const t = n.treasure; if (t && t.coins > 0) { left += t.coins; stars++; t.coins = 0; t.guards = 0; refreshTreasure(n); } }
  if (left) C.bankDeposit(bank, left);
  const cargo = S.cargo;
  if (cargo) { C.bankDeposit(bank, cargo); S.lost += cargo; S.cargo = 0; lifeNoteLost(cargo); }   // t1641u
  saveBank();
  S.ended = true; S.phase = 'end'; S.vx = S.vy = S.vz = 0; clearCombat();
  const whyEnd = S.cleared ? globalThis.SpaceHuntI18n.t("m0282") : globalThis.SpaceHuntI18n.t("m0283");
  log(globalThis.SpaceHuntI18n.t("m0366",{p0:(S.cleared ? globalThis.SpaceHuntI18n.t("m1458") : globalThis.SpaceHuntI18n.t("m1459")),p1:(left),p2:(cargo),p3:(S.balance)}), 'gold');
  // t1106u: соло/офлайн конец — те же итоги и кнопки
  // t1541u: variant A
  openSummaryModal(sessionResultsPanelHtml("<p class=\"dim\">"+whyEnd+"</p>" + globalThis.SpaceHuntI18n.t("m0367",{p0:(left),p1:(stars),p2:(cargo)}), S.balance));
}
// t1227u: reload into the room map (bounded: RMx.RELOAD_MAX per RELOAD_WINDOW_MS, then a manual button — never a loop).
function roomMapReload(why, m) {
  if (paidLatch(m && m.session) && (roomMapReload._n = (roomMapReload._n || 0) + 1) <= 3) {   // t2515: paid player — in-place map adoption, no reload
    void (async () => { try { const r = await waitForHuntMap({ wantId: (m && m.mapId) || null }); if (r && r.ok) await applyRoomMapInPlace(r); } catch (e) { try { console.error('[room-map] adopt', e); } catch (_) {} } try { onNet(m); } catch (_) {} })();
    return;
  }
  net.rejected = true; try { net.ws && net.ws.close(); } catch (_) {}
  const tb = $('ticketBox'), st = tb && tb.dataset.state;
  const paying = !!(payPending || buyTicketWanted() || (tb && tb.style.display === 'flex' && (st === 'pending' || st === 'offer')));
  if (paying) {
    // t1926: adopt the new pin in place — location.replace hung the pending window on a blank m0469.
    markBuyTicket();
    try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
    showTicketPending(globalThis.SpaceHuntI18n.t("ticket.pendingMap"));
    net.ok = false; net.ws = null; net.sessionOver = false;
    void enterAfterHuntMap(m && m.mapId).then(() => { try { RMx.reloadReset(sessionStorage); } catch (_) {} });
    return;
  }
  let d = { reload: false }; try { d = RMx.reloadDecision(sessionStorage, Date.now()); } catch (_) {}
  try { console.warn('[room-map]', why, WORLD_ID.mapId, WORLD_ID.worldSig, '→', m && m.mapId, m && m.worldSig, d); } catch (_) {}
  if (!d.reload) { showClientUpdate(globalThis.SpaceHuntI18n.t('roomMap.stuck')); return; }
  clearBuyTicket();
  const u = new URL(location.href); u.searchParams.delete('seed'); u.searchParams.delete('ledger');
  if (HOME && HOME.address) u.searchParams.set('home', HOME.address); u.searchParams.set('start', '1'); u.searchParams.set('room', '1'); u.searchParams.set('role', ROLE || 'hunter');
  showFlashChip('sync'); pageNav(u.toString(), 'room-map');
}
function showClientUpdate(reason){net.updateRequired=true;net.rejected=true;net.lootWait=null;clearCombat();showLockout(reason);let button=$('clientReload');if(!button){button=document.createElement('button');button.id='clientReload';button.className='btn';button.textContent=globalThis.SpaceHuntI18n.t("m0368");$('homeMsg').after(button);}button.onclick=()=>pageNav(null,'user');}   /* t2721u: the one navigation owner */
function onNet(m) {
  if (PS_CLIENT && PS_CLIENT.handle(m)) return;   // persistent sector messages (ps-*)
  try { FLOW.msg(m); } catch (_) {}   // t2714u: node facts -> the one flow
  try { huntSnapCount(m); } catch (_) {}   // sync-screen snapshot counter (3/3 release)
  try { if (m.t === 'idle') idleFeed(m); else if (m.t === 'welcome' && m.idle) idleFeed(m.idle); } catch (_) {}   // t2638: the node's idle deadline (old node: field absent -> nothing is ever shown)
  switch (m.t) {
    case 'hull': {   // t2800 v3: hull-sync.mjs owns the decision (node max/hp applied as sent; a refused / unapplied hull falls back to the base ship with a note)
      if(net.rules?.authority>=2&&m.nft!=null)net.authoritativeNft=m.nft;   // сервер проверил NFT-корпус в леджере (Issuer хука минта): чужой / нет в кошельке → обычный корабль
      const hr = hullReply(m, { nftId: nftActive() ? nftDef.id : 0, hp: S.hp, sid: Number(FLOW.sid) || 0, from: nftFromSidV });
      if (hr.skin != null) {
        const I = globalThis.SpaceHuntI18n, was = nftDef;
        if (hr.note) log('🛡 ' + (hr.note === 'reason' ? I.localizeText(hr.noteArgs.reason).replace('#' + hr.noteArgs.id, was ? was.name : '') : I.t(hr.note, hr.noteArgs || undefined)), 'dim');
        applyNftShipSkin(hr.skin);
      }
      if (hr.grant) { hullGrant = { ...hr.grant, sid: Number(FLOW.sid) || 0 }; const gt = grantText(grantName(hr.grant), hr.grant); if (gt) log('🛡 ' + globalThis.SpaceHuntI18n.t('hull.granted', { p0: grantName(hr.grant), p1: Math.round(hr.grant.hp), p2: Math.round(hr.grant.max) }), 'dim'); }   // t2801: always say which hull the node actually runs
      if (Array.isArray(m.owned)) owned = m.owned.slice();
      if (hr.grant && hr.grant.max > 0 && typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isActive()) S.psMax = hr.grant.max;   // t3052: node v16 real armor (86 base / NFT hull) is the max in the sector
      if (hr.hp != null) S.hp = hpCap(hr.hp); else if (hr.clampToHull) S.hp = Math.min(S.hp, hull().hp);
      return;
    }
    case 'welcome': {
      if(m.maintenance)try{dispatchEvent(new CustomEvent('spacehunt-maintenance',{detail:{mode:m.maintenance.mode,newHunts:m.maintenance.newHunts,gameOpen:true}}));}catch{}   // t1193u
      if(m.rules?.authority!==2||!m.connectionRef||!m.volleyPlan){showClientUpdate(globalThis.SpaceHuntI18n.t("m0370"));try{net.ws?.close();}catch{}return;}
      // t1227u: room world identity (map bytes + built layout) — the only authority for "same universe"
      if (RMx.mismatch(WORLD_ID, m)) { roomMapReload('welcome', m); return; }
      if (m.mapId) RMx.reloadReset(sessionStorage);
      { const td = welcomeDocks(m); if (adoptTempDocks._busy || (td && td.key !== TEMP.key)) { void adoptTempDocks(td || TEMP, m); return; } }   // t2802 v3: temp docks before anything of this welcome is applied
      // в секторе уже есть вороны с другой вселенной — перезаходим в раскладку комнаты (один раз) — legacy server without mapId
      if (!m.mapId && m.seed && m.seed !== world.seed && C.isRandomSeed(m.seed) && sessionStorage.getItem('hunt.roomSeed') !== m.seed) {
        try { sessionStorage.setItem('hunt.roomSeed', m.seed); } catch (_) {}
        if (paidLatch(m.session)) {   // t2515: a paid player never reloads: adopt the room seed in place (the block covers the screen), then handle this welcome again
          void (async () => { try { await applyRoomMapInPlace({ ok: true, map: applyTempDocks(sm, TEMP.list), seed: m.seed, docks: TEMP.list }); } catch (e) { try { console.error('[room-seed] adopt', e); } catch (_) {} } try { onNet(m); } catch (_) {} })();
          return;
        }
        const u = new URL(location.href); u.searchParams.set('seed', m.seed); if (m.ledger) u.searchParams.set('ledger', m.ledger);
        u.searchParams.set('home', HOME.address); u.searchParams.set('start', '1'); u.searchParams.set('room', '1'); u.searchParams.set('role', ROLE || 'hunter');
        try { net.ws && net.ws.close(); } catch (_) {}
        showFlashChip('sync'); pageNav(u.toString(), 'room-seed'); return;
      }
      net.ok = true; if (!m.hub) net.nodeWs = net.ws; net.retry = 0; net.lastSent = ''; net.bank = m.bank || null; net.session = m.session || null; net.you = m.you || null; net.me = (m.you && m.you.address) || null; S.guest = !!(m.you && m.you.guest);
      net.rules = m.rules || null; if (m.rules && 'aimAssist' in m.rules) net.aimAssist = !!m.rules.aimAssist; net.pool = m.pool || null;
      if(m.epoch!==net.epoch){net.epoch=m.epoch;net.seq=0;net.clockOffset=null;net.clockRtt=Infinity;net.volleyPlan.clear();}
      if(net.connectionRef!==m.connectionRef||net.plasmaRound!==m.session)plasmaUI.reset(m.session,m.connectionRef);
      net.seatCapacity={current:m.capacity,next:m.nextCapacity};if(m.refundStates?.length){const receiptSid=AUTH?.sid,lastRefund=m.refundStates.at(-1);setTimeout(()=>{if(net.ok&&net.epoch===m.epoch&&AUTH?.sid===receiptSid&&AUTH?.address===lastRefund.payer)refundPanelOpen({...lastRefund,...m.capacity,nextAvailable:!!m.nextCapacity&&!m.nextCapacity.full&&!m.nextCapacity.own},'welcome',lastRefund,{phase:m.phase,role:m.you?.role});},0);}net.plasmaRound=m.session;net.connectionRef=m.connectionRef;net.authoritativeNft=m.you?.nft||0;net.volleyPlan.merge(m.volleyPlan);net.clockAt=-Infinity;
      net.guardSnap=new Map();
      if(net.rules?.authority>=2 && m.you){const e=[m.you.x,m.you.y,m.you.z].every(v=>typeof v==='number'&&Number.isFinite(v))?Math.hypot(C.wdelta(S.x,m.you.x),C.wdelta(S.y,m.you.y),m.you.z-S.z):Infinity;if(S.started&&!S.ended&&net.welcomeSeen===m.session&&e<CORR_SMALL){S.corr={x:m.you.x,y:m.you.y,z:m.you.z,left:CORR_BLEND_S};}else if(Number.isFinite(e)){S.x=m.you.x;S.y=m.you.y;S.z=m.you.z;S.vx=S.vy=S.vz=0;}net.welcomeSeen=m.session;S.cargo=Math.max(0,Math.floor(+(m.you.held??m.you.cargo)||0));}   // t2714u: re-welcome (failover/resume) blends, no snap
      // t1097u: зритель/гость — камера у дока SignIn (или серверных you.xyz), не у MAG
      const youRole = m.you && m.you.role ? roleFor(m.you.role, MY(), TEMP, S.role, paidLatch(m.session)) : null;   // t2802 v3
      if (ROLE === 'spectator' || (m.you && (m.you.guest || youRole === 'spectator'))) {
        if (ensureSignedHome()) { S.pin = { x: S.x, y: S.y, z: S.z }; S.vx = S.vy = S.vz = 0; }
        else if (m.you && [m.you.x, m.you.y, m.you.z].every(v => typeof v === 'number' && isFinite(v))) {
          S.x = m.you.x; S.y = m.you.y; S.z = m.you.z; S.vx = S.vy = S.vz = 0;
          if (typeof m.you.yaw === 'number') S.yaw = m.you.yaw;
          if (typeof m.you.pitch === 'number') S.pitch = m.you.pitch;
          S.pin = { x: S.x, y: S.y, z: S.z };
        }
      }
      if (youRole) S.role = youRole;
      if (m.you && m.you.balance != null) S.balance = m.you.balance;
      if (m.you && m.you.looted > S.lootCoins) S.lootCoins = m.you.looted;
      if (m.you && m.you.repairUsed) S.repairUsed = true;
      // t1057u: вход в лобби охотником/с билетом после гибели — не оставлять «уничтожен» + hp 1
      if (m.you && (m.you.role === 'pending' || m.you.role === 'hunter')) {
        const lobbyish = m.phase === 'lobby' || m.phase === 'verify' || S.phase === 'lobby' || S.phase === 'verify';
        // в лобби/после билета — всегда полный корпус; в охоте берём серверный hp если >0
        clearDeathSpectateUI({ fullHp: true, forceBannerHide: true, role: m.you.role });
        if (!lobbyish && m.you.hp > 0) {
          try { S.hp = Math.min(hull().hp, m.you.max || hull().hp, m.you.hp); } catch (_) {}
        }
      } else if (m.phase === 'lobby' || m.phase === 'verify') {
        if (S.dead || /уничтожен/i.test(($('banner') && $('banner').textContent) || '')) clearDeathSpectateUI({ fullHp: true, forceBannerHide: true });
      }
      if (m.resumeKey) resumeKeySet(m.resumeKey, m.session);
      try { sessionStorage.removeItem('hunt.resuming'); } catch (_) {}
      if (m.resumed) {   // t833u дыра 1: сервер вернул охотника — трюм ушёл в банк при обрыве, баланс и корпус как были
        const rb = m.resumed.cargoBanked || 0;
        S.cargo = 0; S.dead = false; if (rb) S.lost += rb;
        if (m.resumed.hp > 0) S.hp = Math.min(hull().hp, m.resumed.hp);
        log(globalThis.SpaceHuntI18n.t("m0372",{p0:(S.balance),p1:(rb ? globalThis.SpaceHuntI18n.t("m1460",{p0:(rb)}) : '')}), 'grn');
        showFlash("<span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m0373",{p0:(rb ? " "+globalThis.SpaceHuntI18n.t("m1461",{p0:(rb)}) : '')}))+"</span>"+(rb ? " "+globalThis.SpaceHuntI18n.t("m1461",{p0:(rb)}) : '')); flashT = 4;
      }
      if (m.handover) {   // t834u дыра 2: корабль перехвачен из другого окна этого же ворона — трюм, баланс, HP, позиция как были
        const h = m.handover;
        S.cargo = Math.max(0, h.cargo || 0); S.dead = false;
        if (h.hp > 0) S.hp = Math.min(hull().hp, h.hp);
        if (S.role === 'hunter' && [h.x, h.y, h.z].every(v => typeof v === 'number' && isFinite(v))) { S.x = h.x; S.y = h.y; S.z = h.z; S.vx = S.vy = S.vz = 0; if (typeof h.yaw === 'number') S.yaw = h.yaw; if (typeof h.pitch === 'number') S.pitch = h.pitch; }
        if (h.reconnect) {   // t1331u H6: короткий обрыв — тот же охотник, трюм/позиция/HP как были
          log(globalThis.SpaceHuntI18n.t("m0372",{p0:(S.balance),p1:''}), 'grn');
          showFlash("<span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m0373",{p0:''}))+"</span>"); flashT = 3;
        } else {
        log(globalThis.SpaceHuntI18n.t("m0374",{p0:(S.role === 'hunter' ? globalThis.SpaceHuntI18n.t("m1462") : S.role === 'pending' ? globalThis.SpaceHuntI18n.t("m1463") : globalThis.SpaceHuntI18n.t("m1464",{p0:(S.role)})),p1:(S.balance),p2:(S.cargo)}), 'grn');
        showFlash("<span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m0375",{p0:(S.balance),p1:(S.cargo)}))+"</span>"+(" "+globalThis.SpaceHuntI18n.ht("m0376",{p0:(S.balance),p1:(S.cargo)}))); flashT = 4;
        }
      }
      applyNetClock(m, true);
      applyRoomTreasures(m.treasures || [], m.ledger);
      RS.on = Array.isArray(m.roamers); if (RS.on) { for (const o of roamers) { endChase(o.n.address); o.deadUntil = 0; } applyRoamSnap(m.roamers, true, m.roamRules && m.roamRules.grid); }   // бродячие — с сервера (t916u: сетка сервера)
      for (const p of m.peers || []) upsertPeer(p);
      // t845u: строки наблюдателя / лобби / билета в лог HUD не пишем
      if (S.role !== 'spectator' && S.phase !== 'lobby' && S.phase !== 'verify')
      log(globalThis.SpaceHuntI18n.t("m0377",{p0:(peers.size + 1),p1:(R_HIT)}), 'grn');
      showFlashChip(S.role === 'spectator' ? 'spec' : 'online', S.phase || null);
      if (m.stats) { net.stats = m.stats; renderStats(); }
      offerTicketForPlayer(m);
      if (payPending && !hunterNeedsTicket(m) && !ticketCoverUp()) hideTicket();   // t1799: never drop the ticket cover for an unpaid hunter
      return;
    }
    case 'correction': {
      plasmaUI?.clearPredictions();
      if(m.epoch && m.epoch!==net.epoch){net.epoch=m.epoch;net.seq=0;}
      if([m.x,m.y,m.z].every(v=>typeof v==='number'&&Number.isFinite(v))){
        const err=Math.hypot(C.wdelta(S.x,m.x),C.wdelta(S.y,m.y),m.z-S.z); logCorrection(m,err);
        if(err<CORR_SMALL){S.corr={x:m.x,y:m.y,z:m.z,left:CORR_BLEND_S};if(S.pin)S.pin={x:m.x,y:m.y,z:m.z};}   // t2350: small own-ship error: blend 200 ms, keep velocity and camera (no camInit reset)
        else{S.x=m.x;S.y=m.y;S.z=m.z;S.vx=S.vy=S.vz=0;S.auto=null;if(S.pin)S.pin={x:m.x,y:m.y,z:m.z};camInit=false;S.corr=null;}}
      if(m.hp!=null)S.hp=hpCap(m.hp); if(m.cargo!=null)S.cargo=m.cargo;return;
    }
    case 'authority-state': if(net.rules?.authority>=2){if(m.hp!=null)S.hp=hpCap(m.hp);if(m.cargo!=null)S.cargo=m.cargo;if(m.balance!=null)S.balance=m.balance;}return;
    case 'guard-snap': {
      const at=performance.now(),next=new Map();
      for(const e of m.list||[]){const old=net.guardSnap?.get(e.address);next.set(e.address,(e.guards||[]).map((g,i)=>{
        const prev=old?.[i],dt=prev?Math.max(.05,(at-prev.at)/1000):1,dx=prev?C.wdelta(prev.x,g.x)/dt:0,dy=prev?C.wdelta(prev.y,g.y)/dt:0,dz=prev?(g.z-prev.z)/dt:0,k=Math.min(1,C.GUARD_SPEED/(Math.hypot(dx,dy,dz)||1));
        return {...g,at,vx:dx*k,vy:dy*k,vz:dz*k};}));}
      net.guardSnap=next;return;
    }
    case 'npc-fire': spawnVisBolt(m.x,m.y,m.z,m.vx,m.vy,m.vz,m.target,m.kind,Math.max(0,(m.in||0)/1000));return;
    case 'plasma': {
      const own=m.from===MY();if(own&&m.connectionRef!==net.connectionRef)return;
      const round=(typeof PS_MODE!=='undefined'&&PS_MODE&&PS_MODE.isActive()&&m.round==='ps')?net.session:m.round;
      const age=net.clockOffset==null?0:Math.max(0,Math.min(.25,(performance.now()-net.clockOffset-m.serverAt)/1000));
      plasmaUI.accept({...m,round,own},age);return;
    }
    case 'plasma-rel': {const round=(typeof PS_MODE!=='undefined'&&PS_MODE&&PS_MODE.isActive()&&m.round==='ps')?net.session:m.round;const age=net.clockOffset==null?0:Math.max(0,Math.min(.25,(performance.now()-net.clockOffset-m.serverAt)/1000));plasmaUI.release({...m,round},age);return;}   // t1181 v3 + t3055 ps round
    case 'plasma-end': {const round=(typeof PS_MODE!=='undefined'&&PS_MODE&&PS_MODE.isActive()&&m.round==='ps')?net.session:m.round;plasmaUI.end({...m,round});return;}
    case 'plasma-plan': net.volleyPlan.append(m);return;
    case 'fire-rejected': if(m.connectionRef===net.connectionRef&&(m.round===net.session||(typeof PS_MODE!=='undefined'&&PS_MODE&&PS_MODE.isActive()&&m.round==='ps'))){const rec=net.volleyPlan.recover(m.plan,m.requestSeq,net.seq);if(!rec&&m.plan&&Number.isSafeInteger(m.plan.start)&&m.plan.start!==net.volleyPlan.next){net.volleyPlan.merge(m.plan,true);}if(rec||m.plan)plasmaUI.clearPredictions();net.fireRejects=(net.fireRejects||0)+1;try{console.warn('[fire-rejected]',m.why||'volley',m.requestSeq);}catch{}}return;
    case 'clock-sync': {const now=performance.now(),rtt=now-m.clientAt;if(rtt>=0&&rtt<10000&&rtt<=net.clockRtt){net.clockRtt=rtt;net.clockOffset=(m.clientAt+now)/2-m.serverTime;}return;}
    case 'stats': net.stats = m; renderStats(); return;
    case 'maintenance': try{dispatchEvent(new CustomEvent('spacehunt-maintenance',{detail:{mode:m.mode,newHunts:m.newHunts,gameOpen:true}}));}catch{} return;   // t1193u: drain banner on/off (closing arrives as reject code maintenance)
    case 'roamers': if (RS.on) applyRoamSnap(m.list, false, m.grid); return;
    // t2283 smooth: node view snapshot of live ships [address,x,y,z,vx,vy,vz,yaw,pitch] ~5 Hz -> existing peers only (dead reckoning with server velocity)
    case 'pstate': if (Array.isArray(m.list)) { noteHuntSnap(m.list); for (const r of m.list) { if (!Array.isArray(r)) continue; if (r[0] === MY()) { ownPosCheck(r); continue; } if (!peers.has(r[0])) continue;
      upsertPeer({ address: r[0], x: r[1], y: r[2], z: r[3], svx: r[4], svy: r[5], svz: r[6], yaw: r[7], pitch: r[8] }); } } return;
    case 'roam-aggro': case 'roam-calm': case 'roam-hurt': case 'roam-kill': case 'roam-spawn': case 'roam-miss': if(net.rules?.authority>=2 && m.by===MY() && m.dmg)S.dealt+=m.dmg; if (RS.on) onRoamNet(m); return;
    case 'reject':
      if(m.updateRequired){showClientUpdate(m.reason);return;}
      if(m.code==='world-mismatch'){roomMapReload('join',m);return;}   // t1227u: server refused our world before registration
      if(m.code==='maintenance'){net.rejected=true;pageNav('/maintenance','maintenance');return;}   // t1193u: closed for maintenance → light page
      if (m.code === 'session-finished') { net.rejected = true; try { markFinishedSid(m.session || net.session); exitedSid = exitedSid || (finSidNum(m.session) ? 'S' + finSidNum(m.session) : exitSidNow()); clearWaitSeat(); HW.paid = null; } catch (_) {} log('✔ ' + globalThis.SpaceHuntI18n.t("hunt.alreadyFinished"), 'grn'); noSectorFallback(globalThis.SpaceHuntI18n.t("hunt.alreadyFinished")); return; }   // t2350
      if (m.code === 'session-dead') { net.rejected = true; S.dead = true; clearCombat(); log('⛔ ' + m.reason, 'red'); showLockout(m.reason); return; }
      if (m.code === 'dup') { net.rejected = true; net.takeOverTok = null; log('🪟 ' + m.reason, 'red'); if (m.takeOver && qs.get('takeOverSignIn') !== '0') { showTakeOverBox(); return; } noSectorFallback(globalThis.SpaceHuntI18n.t("m0355")); showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0380"))+"</span>"); flashT = 4; return; }   // t834u · t1018u «Перехватить»
      if (m.code === 'ticket') { net.rejected = true; S.dead = true; log('🎟 ' + m.reason, 'red'); showLockout('🎟 ' + m.reason); return; }
      net.rejected = true; log('⛔ ' + (m.reason || globalThis.SpaceHuntI18n.t("m0381")), 'red'); noSectorFallback(globalThis.SpaceHuntI18n.t("m0382"));
      showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0383"))+"</span>"); flashT = 4; return;
    case 'kicked': net.kicked = true; if (m.handover) net.handedOver = true; log(globalThis.SpaceHuntI18n.t("m1465",{p0:(globalThis.SpaceHuntI18n.localizeText(m.reason) || globalThis.SpaceHuntI18n.t("m0384"))}), 'red'); return;
    case 'peer': { const fresh = upsertPeer(m); if (fresh) { log(globalThis.SpaceHuntI18n.t("m0386",{p0:(pnm(m.address)),p1:(peers.size + 1)}), 'gold'); } return; }
    case 'gone': if (net.huntSnapOthers) net.huntSnapOthers.delete(m.address); if (peers.has(m.address)) { log(globalThis.SpaceHuntI18n.t("m0387",{p0:(pnm(m.address))}), 'dim'); removePeer(m.address); } return;
    case 'fire': spawnPeerBolts(m); return;
    case 'hurt': {
      if(net.rules?.authority>=2 && m.by===MY())S.dealt+=m.dmg||0;
      if (m.target === MY()) {
        if (!S.started || S.dead) return;
        const h = hull(); S.hp = Math.max(0, net.rules?.authority>=2 ? hpCap(m.hp) : Math.min(S.hp,m.hp)); S.hits++; S.taken += m.dmg || 0; dockKey = '';
        { const by = m.kind === 'pve' ? null : peers.get(m.by); flashHull(localHullRoot(), by ? peerPlasmaColor(by) : 0xff5533, 0.2); } sfx('hit', 1, 0.85);
        logMerge('pvpIn', c => globalThis.SpaceHuntI18n.t("m0388",{p0:(m.kind==='pve'?globalThis.SpaceHuntI18n.t("m1063"):globalThis.SpaceHuntI18n.t("m1466",{p0:(pnm(m.by))})),p1:(c),p2:(S.hp),p3:(h.hp)}), 'red');
        if (C.isLowHp(h, S.hp) && !S.lowWarned) { sfx('lowHp'); S.lowWarned = true; S.lowWarns++; }
      } else { const p = peers.get(m.target); if (p) p.hp = m.hp; }
      return;
    }
    case 'kill': {
      if (m.target === MY()) { if (S.started && !S.dead) die(null, m.kind==='pve'?null:pnm(m.by)); return; }
      const p = peers.get(m.target); if (p) { p.alive = false; p.cargo = 0;
        const pd = peerRel(p).d; if (pd <= R_GUARD_DRAW) spawnBurst(p.x, p.y, p.z, 0xff7744, 0.5); else spawnGuardExplode(p.x, p.y, p.z);   // t1108u: дальний корпус → жёлтые точки
        sfx('death', 0.5, 1.3); }
      if (m.by === MY()) { S.pvpKills = (S.pvpKills || 0) + 1; log(globalThis.SpaceHuntI18n.t("m0389",{p0:(pnm(m.target)),p1:(m.cargo ? " "+globalThis.SpaceHuntI18n.t("m1467",{p0:(m.cargo)}) : '')}), 'gold'); showFlash("<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0390"))+"</span>"); }
      else log(globalThis.SpaceHuntI18n.t("m0391",{p0:(pnm(m.target)),p1:(m.kind==='pve'?globalThis.SpaceHuntI18n.t("m1468"):globalThis.SpaceHuntI18n.t("m1469",{p0:(pnm(m.by))}))}), 'dim');
      return;
    }
    case 'looted': {
      const n = world.byAddr[m.address], nt = net.treasures.get(m.address); if (nt) { nt.coins = 0; nt.guards = 0; }
      const waiting = net.lootWait && net.lootWait.address === m.address; if (waiting) net.lootWait = null;
      if (!n || !n.treasure) return;
      if (m.by === MY()) { n.treasure.coins = m.coins; n.treasure.guards = 0; n.treasure.gs = null; collectTreasure(n, true); return; }
      n.treasure.coins = 0; endChase(n.address); refreshTreasure(n); dockKey = '';
      log(globalThis.SpaceHuntI18n.t("m0392",{p0:(pnm(m.by)),p1:(nm(n)),p2:(m.coins)}), 'gold');
      if (waiting || rel(n).d <= R_HIT * 2) { showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0393",{p0:(escT(m.coins)),p1:(escT(pnm(m.by)))}))+"</span>"); flashT = 3; }
      return;
    }
    case 'lootDenied': {
      if (net.lootWait && net.lootWait.address === m.address) net.lootWait = null;
      const n = world.byAddr[m.address];
      if (m.why === 'extract') { showFlash(globalThis.SpaceHuntI18n.t("m0394")); return; }
      if (m.why === 'role') { showFlash(globalThis.SpaceHuntI18n.t("m0395")); return; }
      if (m.why === 'guarded') { if (n && n.treasure && m.ghp) { applyGhp(n, m.ghp); dockKey = ''; } showFlash(globalThis.SpaceHuntI18n.t("m1388",{p0:(m.guards || '?')})); return; }
      if (m.why === 'empty' && n && n.treasure) { n.treasure.coins = 0; refreshTreasure(n); dockKey = ''; showFlash("<span class=\"red\">"+(globalThis.SpaceHuntI18n.ht("m0396",{p0:(m.by ? escT(pnm(m.by)) : '')}))+"</span>"); }
      else if (m.why === 'far') { showFlash(globalThis.SpaceHuntI18n.t("m0397") + (Number.isFinite(+m.d) && Number.isFinite(+m.max) ? ' ' + globalThis.SpaceHuntI18n.t('loot.farD', { p0: Math.round(+m.d), p1: Math.round(+m.max) }) : '')); if (m.sp || m.lp) try { console.warn('[loot] far: node ship', m.sp, 'star', m.lp, 'd', m.d, 'max', m.max, 'client', [Math.round(S.x), Math.round(S.y), Math.round(S.z)]); } catch (_) {} }   // t2721u v2: node cwqehrze+ d/max (older node: plain text)
      else { showFlash(globalThis.SpaceHuntI18n.t('loot.denied', { p0: String(m.why || '?') })); try { console.warn('[loot] denied', m); } catch (_) {} }   // t2721u: never a fake 'fly closer'
      return;
    }
    case 'guards': {
      const n = world.byAddr[m.address], nt = net.treasures.get(m.address); if (nt) { nt.guards = Math.min(nt.guards, m.guards); if (m.ghp) nt.ghp = m.ghp; }
      if (!n || !n.treasure) return;
      if (m.ki != null && m.ghp) {   // t661u: сервер засчитал сбитого стража — одинаково у всех (и у стрелка)
        const e = chase.get(n.address), g = e && n.treasure.gs && e.guards.find(q => q.st === n.treasure.gs[m.ki]);
        if (g) { const gx = n.x + g.ox, gy = n.y + g.oy, gz = n.z + g.oz; spawnGuardExplode(gx, gy, gz); }   // t875u + t1108u (далеко → жёлтые точки)
        else spawnGuardExplode(n.x, n.y, n.z);
        applyGhp(n, m.ghp, m.ki); dockKey = ''; net.guardKills = (net.guardKills || 0) + 1;
        const t = n.treasure;
        if (m.by === MY()) {
          if(net.rules?.authority>=2)S.dealt+=m.dmg||0;
          S.kills++; sfx('death', 0.45, 1.6);
          log(globalThis.SpaceHuntI18n.t("m0029",{p0:(nm(n)),p1:(t.guards)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m1386",{p0:(t.guards ? " "+globalThis.SpaceHuntI18n.t("m1385",{p0:(t.guards)}) : '')}));
          if (t.guards <= 0) { log(globalThis.SpaceHuntI18n.t("m0032",{p0:(nm(n)),p1:(R_SHOP),p2:(t.coins)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m1387",{p0:(t.coins)})); }
        } else if (rel(n).d <= R_GUARD_DRAW) log(globalThis.SpaceHuntI18n.t("m0398",{p0:(pnm(m.by)),p1:(nm(n)),p2:(t.guards)}), 'dim');
        return;
      }
      if (m.guards < n.treasure.guards) { if (m.ghp && m.ghp.length === m.guards) applyGhp(n, m.ghp); else setGuards(n, m.guards); dockKey = '';
        if (rel(n).d <= R_GUARD_DRAW) log(globalThis.SpaceHuntI18n.t("m0398",{p0:(pnm(m.by)),p1:(nm(n)),p2:(n.treasure.guards)}), 'dim'); }
      return;
    }
    case 'guard-hp': {
      if(net.rules?.authority>=2 && m.by===MY())S.dealt+=m.dmg||0;   // попадание по стражу клада (любой ворон) — HP общий
      const n = world.byAddr[m.address], nt = net.treasures.get(m.address); if (nt && m.ghp) nt.ghp = m.ghp;
      if (!n || !n.treasure || !m.ghp) return;
      applyGhp(n, m.ghp);
      if (m.by === MY()) { const g = n.treasure.gs && n.treasure.gs[m.i]; logMerge('outHit', c => globalThis.SpaceHuntI18n.t("m0028",{p0:(c),p1:(m.dmg),p2:(g ? g.hp : m.hp),p3:(g ? g.max : gHp(n.treasure))}), 'grn'); }
      return;
    }
    case 'guard-miss': {
      const n = world.byAddr[m.address];
      if (m.ghp && n && n.treasure) { if (m.ghp.length) applyGhp(n, m.ghp); else if (m.why === 'none') { n.treasure.guards = 0; n.treasure.gs = null; refreshTreasure(n); } dockKey = ''; }
      if (m.why === 'range') logMerge('out', c => globalThis.SpaceHuntI18n.t("m0399",{p0:(c)}), 'dim');
      else if (m.why === 'slot') logMerge('gmSlot', c => globalThis.SpaceHuntI18n.t("m0400",{p0:(c)}), 'dim');
      else if (m.why === 'selfSafe') { logMerge('gmSafe', c => globalThis.SpaceHuntI18n.t("m0401",{p0:(c)}), 'dim'); showFlash(globalThis.SpaceHuntI18n.t("m0402")); }
      else if (m.why === 'role') { logMerge('gmRole', c => globalThis.SpaceHuntI18n.t("m0403",{p0:(c)}), 'dim'); showFlash(globalThis.SpaceHuntI18n.t("m0404")); }
      else if (m.why === 'none') logMerge('gmNone', c => globalThis.SpaceHuntI18n.t("m0405",{p0:(n ? nm(n) : ''),p1:(c)}), 'dim');
      return;
    }
    case 'guard-aggro': {   // охрана клада гонится за другим вороном — видим, за кем
      if (m.target === MY()) return;
      if (m.on) netGuardT.set(m.address, { target: m.target, until: performance.now() / 1000 + 3 }); else { const q = netGuardT.get(m.address); if (q && q.target === m.target) netGuardT.delete(m.address); }
      return;
    }
    case 'guard-fire': {   // выстрел стража клада по другому ворону — только картинка
      if (m.target === MY()) return;
      netGuardT.set(m.address, { target: m.target, until: performance.now() / 1000 + 3 });
      spawnVisBolt(m.x, m.y, m.z, m.vx, m.vy, m.vz, m.target, 'guard');
      return;
    }
    case 'roam-fire': if (RS.on) onRoamFire(m); return;
    case 'locked': S.role = 'spectator'; if (!S.dead) dieOnline(null, null); else net.locked = true; return;
    case 'session-recycle': onSessionRecycle(m); return;
    case 'session-end': onSessionEnd(m); return;
    case 'payout': onNodePayout(m); return;   // t2800: node payout status after the hunt
    case 'phase':
    case 'clock': adoptNetSession(m); applyNetClock(m); return;
    case 'repaired':
      S.hp = hpCap(m.hp); S.balance = m.balance; S.repairUsed = true; S.spent += m.cost || 0; S.lowWarned = false; dockKey = '';
      log(globalThis.SpaceHuntI18n.t("m0406",{p0:(m.cost),p1:(S.hp),p2:(m.max || hull().hp)}), 'grn'); showFlash(globalThis.SpaceHuntI18n.t("m0407")); return;
    case 'repairDenied': {
      const why = m.why === 'used' ? globalThis.SpaceHuntI18n.t("m0408") : m.why === 'balance' ? globalThis.SpaceHuntI18n.t("m0409",{p0:(m.cost),p1:(m.cargo || 0)}) : m.why === 'dock' ? globalThis.SpaceHuntI18n.t("m0410") : m.why === 'full' ? globalThis.SpaceHuntI18n.t("m0411") : m.why === 'phase' ? globalThis.SpaceHuntI18n.t("m0412") : globalThis.SpaceHuntI18n.t("m0413");
      log(why, 'red'); showFlash(why); return;
    }
    case 'unloaded':
      unloadAck.settle(); dockActAt = performance.now();
      S.earned += m.coins || 0; S.unloaded += m.coins || 0; S.cargo = 0; S.balance = m.balance; dockKey = ''; lifeAdd('unloaded', m.coins || 0); sfx('unload');
      log(globalThis.SpaceHuntI18n.t("m0414",{p0:(m.coins),p1:(S.balance)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m0054",{p0:(m.coins),p1:(S.balance)}));
      if (net.exitPending) finishDockExit('unloaded');   // t833u: выход в доке — выгрузили, теперь leave
      return;
    case 'unloadDenied': {   // t2803: the reason is shown on the HUD (unload-ack.mjs maps it); 'empty' after our resend with a higher node balance = the first unload landed, its 'unloaded' was lost
      const ack = unloadAck.settle(), bal = typeof m.balance === 'number' && Number.isFinite(m.balance) ? m.balance : null, gain = bal == null ? 0 : bal - S.balance;
      if (m.why === 'empty' && ack.resent && gain > 0) {
        S.earned += gain; S.unloaded += gain; S.cargo = 0; S.balance = bal; dockKey = ''; lifeAdd('unloaded', gain); sfx('unload');
        log(globalThis.SpaceHuntI18n.t("m0414",{p0:(gain),p1:(S.balance)}), 'gold'); showFlash(globalThis.SpaceHuntI18n.t("m0054",{p0:(gain),p1:(S.balance)}));
        if (net.exitPending) finishDockExit('unloaded');
        return;
      }
      if (bal != null) S.balance = bal;
      if (m.why === 'empty') S.cargo = 0;
      if (net.exitPending) { setTimeout(() => finishDockExit('denied'), 0); }
      if (!ack.pending && m.why === 'empty') return;   // a late duplicate after 'unloaded' already arrived: nothing to tell
      const t = unloadDenyText(m.why); log(t, 'dim'); showFlash(t); return;
    }
    case 'spent':
      S.balance = m.balance; S.spent += m.coins || 0;
      if (m.why === 'upgrade') { net.pendingUpgrade = null; log(globalThis.SpaceHuntI18n.t("m0418"), 'dim'); }
      dockKey = ''; return;
    case 'spendDenied': net.pendingUpgrade = null; log(m.why === 'disabled' ? globalThis.SpaceHuntI18n.t("m0418") : globalThis.SpaceHuntI18n.t("m0419"), m.why === 'disabled' ? 'dim' : 'red'); return;
    case 'pay-next-ok': {
      if (m.session && net.session && m.session !== net.session) return;
      if (m.address) adoptHome(m.address, null, true);
      sfx('ticketOk');
      hideDeathPanel(); // t1057u: панель гибели не нужна — билет уже на следующую
      // остаёшься зрителем этой охоты; баннер смерти → билет next
      const b = $('banner');
      if (b) { b.style.display = 'block'; b.textContent = globalThis.SpaceHuntI18n.t("m0420"); }
      // не clearDeathSpectateUI(fullHp): в этой охоте всё ещё выбыл; S.dead остаётся true до session-recycle
      log(m.live ? globalThis.SpaceHuntI18n.t("m0421") : globalThis.SpaceHuntI18n.t("m0422"), 'grn');
      showFlash(globalThis.SpaceHuntI18n.t("m0423"));
      rememberTicketAdmission('next', m.session || net.session);
      try { applyTouchUI(); } catch (_) {}
      return;
    }
    case 'pay-next-denied': log(m.reason || globalThis.SpaceHuntI18n.t("m0424"), 'red'); return;
    case 'seat-capacity': net.seatCapacity=m;sectorFullUI?.update(m);if(m.current?.full&&!m.current.own&&$('ticketBox')?.style.display==='flex'&&$('ticketBox').dataset.kind!=='next')sectorFullUI.open({...m.current,nextAvailable:!!m.next&&!m.next.full&&!m.next.own,refundStatus:showTicketOffer._uuid?'inflight':'not-paid'});return;
    case 'sector-full': hideTicket();sectorFullUI?.open({...m,nextAvailable:!!net.seatCapacity?.next&&!net.seatCapacity.next.full&&!net.seatCapacity.next.own});return;
    case 'ticket-offer': sectorFullUI?.hide();showTicketOffer(m); return;
    case 'refund-notice': showRefundNotice(m); return;   // t2655 B
    case 'ticket-cancelled': showTicketCancelled(m); return;
    case 'ticket-rejected': showTicketCancelled({ ...m, why: 'rejected' }); return;
    case 'ticket-ok': {
      adoptNetSession(m);   // t1331u H4: билет принят в новое лобби (сессия сменилась после idle) — не терять подтверждение
      if (m.address) adoptHome(m.address, m.you);
      sfx('ticketOk');
      // t1057u: билет в лобби после гибели — снимаем spectator/death UI, полный корпус, роль pending
      const lobby = S.phase === 'lobby' || S.phase === 'verify';
      const nodeHunter = !lobby && (FLOW.seatHunter(m.session || m.sid) || (typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isPaidHunter(S.ended)));   // t2721u v3: the phase machine owns 'node-confirmed hunter' (welcome you/seat incl. ev-feed resumed/handover; 'locked' revokes). The S.*/net.you mirror is gone: after exitToMainMenu it was stale and a late ticket-ok downgraded the rejoined hunter to pendingority; the bridge's ticket-ok says 'pending' for any paid seat
      if (!nodeHunter && (lobby || m.role === 'pending' || m.role === 'hunter')) {
        clearDeathSpectateUI({ fullHp: true, forceBannerHide: true, role: m.role || (lobby ? 'pending' : S.role) });
        if (m.you && m.you.max) { try { S.hp = Math.min(hull().hp, m.you.hp != null && m.you.hp > 0 ? m.you.hp : hull().hp); } catch (_) {} }
        if (!S.pin) { spawnAt(HOME); S.pin = { x: S.x, y: S.y, z: S.z }; }
        else { S.x = S.pin.x; S.y = S.pin.y; S.z = S.pin.z; }
        S.vx = S.vy = S.vz = 0; S.auto = null;
      } else if (S.phase === 'lobby' || S.phase === 'verify') S.role = m.role || 'pending';
      log(globalThis.SpaceHuntI18n.t("m0425",{p0:(m.txid || '')}), 'grn');
      showFlash(lobby || S.role === 'pending' || S.role === 'hunter' ? globalThis.SpaceHuntI18n.t("m0426") : globalThis.SpaceHuntI18n.t("m0427"));
      rememberTicketAdmission('ticket', m.session || net.session, true);   // t1331u H4: окно QR этого билета закрыть даже при старом session в окне
      clearHubChosen();   // t1378u: новый оплаченный билет
      if (!(S.started && !S.ended)) setTimeout(() => { void autoEnterPaidSeat('ticket-ok'); }, 2400);   // t1378u: билет принят, а клиент вне сессии (хаб) — войти охотником
      if ($('profileBox') && $('profileBox').style.display === 'flex') renderShipPicker();
      try { applyTouchUI(); } catch (_) {}
      return;
    }
    case 'ticket-denied': {   // t1895: stop the QR Loading… / preparing… state and offer Pay again
      if (m.code === 'leader-unreachable' || m.code === 'no-entry' || m.code === 'leader' || m.code === 'tls' || m.code === 'cert' || m.code === 'unreach' || m.code === 'playable') { showTicketGated(m); return; }   // t2655 C: per-code gate texts
      if (m.code === 'sales-closed' && clusterIdleNow()) { showTicketPending(); return; }   // t2560 bug2: cluster idle (no session yet) denies 'sales-closed'; wait for the next lobby instead of 'sales ended'
      if (m.code === 'sales-closed') { showTicketSalesClosed(); return; }   // t1897
      const box = $('ticketBox');
      const pending = payPending || (box && box.style.display === 'flex' && box.dataset.state === 'pending');
      if (pending && ticketDeniedIsSettling(m)) {   // t1907: keep the window, show a countdown, retry when the previous hunt has settled
        const waitMs = Math.max(2000, Math.min(20000, Number(m.waitMs) || 15000));
        showTicketPending._settleUntil = Date.now() + waitMs;
        showTicketPending._asked = '';
        showTicketPending._retried = '';
        payPending = true;
        if (box) box.dataset.state = 'pending';
        setIco($('ticketText'), globalThis.SpaceHuntI18n.t("ticket.pendingSettling", { p0: Math.ceil(waitMs / 1000) }));
        ticketQrWait(true); retryBtn(false);
        armTicketPendingWatch();
        try { syncScreen(); } catch (_) {}
        return;
      }
      log(m.reason || globalThis.SpaceHuntI18n.t("m0428"), 'red');
      if (!pending) return;
      if (/уже есть/.test(m.reason || '')) { hideTicket(); return; }
      setIco($('ticketText'), '⚠ ' + (m.reason || globalThis.SpaceHuntI18n.t("m0428")) + (m.cutoff ? '' : " "+globalThis.SpaceHuntI18n.t("m0429")));
      payPending = false;
      ticketQrWait(false);
      const qr = $('ticketQr'); if (qr) { qr.style.display = 'none'; qr.removeAttribute('src'); }
      qrRefreshBtn(false);
      const web = $('ticketWeb'); if (web) { web.href = '#'; web.textContent = globalThis.SpaceHuntI18n.t("m0489"); }
      if ($('ticketDeep')) $('ticketDeep').href = '#';
      try { renderTicketKpay(null); } catch (_) {}
      retryBtn(!m.cutoff);
      if (box) box.dataset.state = 'denied';
      try { syncScreen(); } catch (_) {}
      return; }
    case 'ticket-refund': ticketAdmissionProofs[m.kind === 'next' ? 'next' : 'ticket'] = null;if(m.refundStatus==='validated')sfx('ticketRefund');log(m.refundStatus==='validated'?globalThis.SpaceHuntI18n.t("m0430"):globalThis.SpaceHuntI18n.t("m1470",{p0:(m.refundStatus||globalThis.SpaceHuntI18n.t("m0432"))}),'gold');hideTicket();refundPanelOpen({...(m.kind==='next'?net.seatCapacity?.next:net.seatCapacity?.current),...m,nextAvailable:!!net.seatCapacity?.next&&!net.seatCapacity.next.full&&!net.seatCapacity.next.own},'live',m);return;
    case 'payout': {
      const row = (m.payouts || []).find(p => p.address === MY());
      if (row) {
        const why = String(row.why || '');
        if (row.ok) log(globalThis.SpaceHuntI18n.t("m0433",{p0:(row.drops),p1:(row.txid)}), 'grn');
        else if (why === 'blacklist-review') log(globalThis.SpaceHuntI18n.t("payout.blacklist",{p0:(row.drops || row.balance || 0)}), 'gold');
        else if (why === 'owed' || why === 'pending' || row.pending) log(globalThis.SpaceHuntI18n.t(why === 'pending' ? "payout.pending" : "payout.owed",{p0:(row.drops || row.balance || 0)}), 'gold');
        else log(globalThis.SpaceHuntI18n.t("m1471",{p0:(row.why || row.result || '')}), 'red');
      }
      if (row && (row.ok || payoutTxidOf(row)) && $('summary') && $('summary').style.display !== 'none') {
        const payTx = payoutTxidOf(row);
        applyPayoutVerifyLink(payTx, { pending: !payTx });
        const amtEl = document.querySelector('#summary .sumAmt');
        if (amtEl && (row.balance != null || row.drops != null)) {
          const coins = payoutCoinsOf(row, null);
          if (coins != null && Number.isFinite(Number(coins))) {
            const s = String(Number(coins));
            amtEl.textContent = s;
            const hero = amtEl.closest('.sumHero'); if (hero) hero.setAttribute('aria-label', s);
          }
        }
        if (payTx) releaseSessionEndSocket(400);
      }
      return;
    }
    case 'bank': net.bank = m; return;   // статус серверного банка (взнос / новые книги)
    case 'bank-release': {              // банк сектора выпустил монеты — новые клады у всех онлайн
      let got = 0;
      for (const s of m.sites || []) { const n = world.byAddr[s.address]; if (!n) continue;
        endChase(n.address);
        n.treasure = { coins: s.coins, coins0: s.coins0, share: s.share, guards: s.guards, guards0: s.guards0, perGuard: s.perGuard, attempts: 0, fromBank: true };
        if (!world.treasures.includes(n)) world.treasures.push(n);
        net.treasures.set(n.address, { coins: s.coins, guards: s.guards });
        C.guardList(n.treasure, gHp(n.treasure)); refreshTreasure(n); got += s.coins; }
      dockKey = '';
      if (got) { log(globalThis.SpaceHuntI18n.t("m0435",{p0:(got),p1:(m.sites.length),p2:(m.ledger)}), 'gold'); showFlash("<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0436",{p0:(got)}))+"</span>"); }
      return;
    }
    case 'miss': if (m.why === 'safe') logMerge('pvpSafe', c => globalThis.SpaceHuntI18n.t("m0437",{p0:(c)}), 'dim');
      else if (m.why === 'selfSafe') logMerge('pvpSelfSafe', c => globalThis.SpaceHuntI18n.t("m0438",{p0:(c)}), 'dim');
      return;
  }
}
// t2638 (captain t2638u): idle countdown. Value = the node's remaining idle time (hunt time) from the welcome / {t:'idle'} view message; nothing is shown
// until the node has sent it, and it disappears when the node goes quiet. Any input while it is visible sends one signed 'noop' keep-alive (max 1/s):
// the node resets the deadline and its next message hides the banner. Pause menu: always shown; flight: banner at <= 30 s.
let idleCd = null, idleUi = null;
function idleFeed(m) {
  if (!idleCd) {
    idleCd = createIdleCountdown();
    idleUi = createIdleUI({ doc: document, t: (k, a) => globalThis.SpaceHuntI18n.t(k, a), cd: idleCd,
      active: () => !!(S.started && !S.ended && S.role === 'hunter' && !S.dead && net.ok),
      menuOpen: () => { const e = $('mainMenu'); return !!(e && e.style.display !== 'none' && getComputedStyle(e).display !== 'none'); },
      ka: () => netSend({ t: 'noop' }) });
  }
  idleCd.feed(m);
}
function sendState(force) {
  if (!net.ok) return;
  const m = { t: 'state', x: +S.x.toFixed(1), y: +S.y.toFixed(1), z: +S.z.toFixed(1), yaw: +S.yaw.toFixed(3), pitch: +S.pitch.toFixed(3), hp: S.hp, max: hull().hp, cargo: S.cargo, home: HOME.address, nft: nftActive() ? nftDef.id : 0, nick: myNick() || null, eng: NFT.engineWire(S.engT), alive: S.started && !S.ended && !S.dead && S.role === 'hunter' && (S.phase === 'hunt' || S.phase === 'extract') };
  if(net.rules?.authority>=2&&performance.now()-net.clockAt>5000){net.clockAt=performance.now();netSend({t:'clock',clientAt:net.clockAt});}
  if(net.rules?.authority>=2){delete m.hp;delete m.max;delete m.cargo;delete m.home;delete m.alive;}
  const k = JSON.stringify(m); if (!force && k === net.lastSent && Math.random() > 0.1) return;   // стоим — шлём редко
  net.lastSent = k; netSend(m);
}
function netTick() { if (net.lootWait && performance.now() - net.lootWait.at > 4000) { net.lootWait = null; showFlash(globalThis.SpaceHuntI18n.t("m0439")); } }
// корабль другого ворона: корпус цвета охотника + дальний маяк + полоска HP
function makePeerShip(p) {
  const G = new THREE.Group(), body = new THREE.Group();
  const hullM = new THREE.Mesh(new THREE.ConeGeometry(2.4, 10, 10), new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.3 }));
  hullM.rotation.x = -Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.45, 3.2), new THREE.MeshStandardMaterial({ color: 0x1b2a44, emissive: p.color, emissiveIntensity: 0.12, metalness: 0.5, roughness: 0.4 })); wing.position.z = 2.6;
  const cone = new THREE.Group(); cone.add(hullM, wing); body.add(cone);
  const fl = new THREE.Sprite(glowMat(p.color, 1)); fl.position.z = 6; fl.scale.setScalar(5); body.add(fl);
  const flT = new THREE.Sprite(glowMat(p.color, 0.7)); flT.visible = false; body.add(flT);   // t1409u: хвост форсажа
  if (LEGACY_BASE && isCaptainShip(p.address)) {   // ?baseShip=legacy: капитан на личном био-корабле (пока грузится / не загрузился — конус)
    bioClone().then(m => { if (!m || !G.parent) return; G.userData.bio = m; body.add(m); body.userData.hb = null;
      if (G.userData.nftId > 0) m.visible = false; else { cone.visible = false; fl.position.z = BIO_FLAME_Z; } });
  }
  G.userData.cone = cone; G.userData.nftId = -1;   // −1: корпус ещё не применён (applyPeerNft поставит NFT или базу Needlefly)
  G.add(body);
  const beacon = new THREE.Sprite(glowMat(p.color, 0.6, false).clone()); beacon.material.depthWrite = false; beacon.scale.setScalar(22); G.add(beacon);
  const bg = new THREE.Sprite(BAR.bg); bg.scale.set(10.4, 1.2, 1); bg.position.y = 7; bg.renderOrder = 5; G.add(bg);
  const fg = new THREE.Sprite(BAR.ok); fg.scale.set(10, 0.8, 1); fg.position.y = 7; fg.renderOrder = 6; G.add(fg);
  Object.assign(G.userData, { body, beacon, fg, bg, fl, flT }); G.visible = false; peerLayer.add(G); return G;
}
// чужой ворон прислал nft (1…20) в state → его NFT-корпус вместо конуса (старые клиенты nft не шлют — конус как раньше)
function applyPeerNft(p) {
  const u = p.g && p.g.userData, id = (u && NFT.getShip(p.nft) || {}).id || 0;
  if (!u || u.nftId === id) return;
  if (u.body) disposeHitFlash(u.body);
  if (u.nftMesh) { u.body.remove(u.nftMesh); NFT.disposeShip(u.nftMesh); u.nftMesh = null; }
  u.nftId = id;
  u.fl.material = glowMat(NFT.engineColorOf(id || NFT.BASE_ID), 1); // rarity also for distant LOD/legacy sprite
  if (u.flT) u.flT.material = glowMat(NFT.engineColorOf(id || NFT.BASE_ID), 0.7);
  const base = !id && !LEGACY_BASE; u.base = base;   // без NFT (и старые клиенты без nft) — база Needlefly
  if (id || base) { u.nftMesh = NFT.buildNftShip(id || NFT.BASE_ID); u.body.add(u.nftMesh); u.fl.position.set(u.nftMesh.userData.flameX || 0, u.nftMesh.userData.flameY || 0, u.nftMesh.userData.flameZ); } else u.fl.position.set(0, 0, u.bio ? BIO_FLAME_Z : 6);
  if (u.bio) u.bio.visible = !id && !base; u.cone.visible = !id && !base && !u.bio; u.body.userData.hb = null;
}
const pfwd = p => ({ x: Math.cos(p.yaw) * Math.cos(p.pitch), y: Math.sin(-p.yaw) * Math.cos(p.pitch), z: Math.sin(p.pitch) });
function peerRel(p) { const dx = C.wdelta(S.x, p.x), dy = C.wdelta(S.y, p.y), dz = p.z - S.z; return { dx, dy, dz, d: Math.hypot(dx, dy, dz) }; }
// t2350/t2370: correction handling. CORR_SMALL world units (<1500) are blended into S over CORR_BLEND_S (400 ms); larger ones snap (as before) and are logged with reason+size.
const CORR_SMALL = 1500, CORR_BLEND_S = 0.4; const corrLog = (globalThis.__shCorr = { n: 0, small: 0, big: 0, max: 0, last: [] });
function logCorrection(m, err) {
  corrLog.n++; if (err < CORR_SMALL) corrLog.small++; else corrLog.big++; if (err > corrLog.max) corrLog.max = Math.round(err);
  corrLog.last.push({ at: Math.round(performance.now()), reason: m.reason || null, err: Math.round(err), phase: S.phase || null, d: m.d ?? null, allowed: m.allowed ?? null }); if (corrLog.last.length > 50) corrLog.last.shift();
  if (err >= CORR_SMALL) { try { console.warn('[corr] BIG', m.reason || '?', Math.round(err), 'u'); } catch (_) {} }
}
function applyCorrBlend(dt) {
  const c = S.corr; if (!c) return; const f = Math.min(1, dt / Math.max(dt, c.left));
  S.x = C.wrap(S.x + C.wdelta(S.x, c.x) * f); S.y = C.wrap(S.y + C.wdelta(S.y, c.y) * f); S.z += (c.z - S.z) * f; c.left -= dt; if (c.left <= 1e-6) S.corr = null;
}
function updatePeers(dt) {
  applyCorrBlend(dt);
  const k = 1 - Math.exp(-10 * dt);
  for (const p of peers.values()) {
    if (!p.g) continue;
    const exhaustFrom = { x: p.x, y: p.y, z: p.z };
    if (p.seen && Number.isFinite(p.tx)) {   // t1781u: dead reckoning по скорости + мягкая коррекция (раньше — exp к последней точке: стоп при паузе пакетов, рывок на следующем)
      if (p.pm) pmStep(p, dt, performance.now() / 1000, C);
      else { p.x = C.wrap(p.x + C.wdelta(p.x, p.tx) * k); p.y = C.wrap(p.y + C.wdelta(p.y, p.ty) * k); p.z += (p.tz - p.z) * k; }
      // t3048 (was t2808) bug 2: heading from the same delayed sample as the position (peer-motion pmPredict, shortest arc); was the newest packet's
      // heading on a 110 ms-old position -> nose ahead of the path in turns ("slides sideways / backwards").
      const ty = p.pm && Number.isFinite(p.pmYaw) ? p.pmYaw : p.tyaw, tp = p.pm && Number.isFinite(p.pmPitch) ? p.pmPitch : p.tpitch;
      p.yaw += angWrap(ty - p.yaw) * k; p.pitch += (tp - p.pitch) * k;
    }
    const show = !!(p.seen && p.alive) && peerRel(p).d <= R_GUARD_DRAW; p.g.visible = show; if (!show) continue;
    const r = peerRel(p), G = p.g, u = G.userData;
    G.position.set(S.x + r.dx, p.z, S.y + r.dy);
    const lodFar = PEER_LOD_ON && r.d > PEER_LOD_D;   // t970u: дальние — конус вместо NFT, дешевле draw
    if (lodFar) {
      if (u.nftMesh) u.nftMesh.visible = false;
      if (u.bio) u.bio.visible = false;
      if (u.cone) u.cone.visible = true;
    } else {
      if (u.nftMesh) u.nftMesh.visible = true;
      if (u.bio) u.bio.visible = !u.nftId && !u.base;
      if (u.cone) u.cone.visible = !u.nftId && !u.base && !u.bio;
    }
    const f = pfwd(p); u.body.lookAt(G.position.x - f.x, G.position.y - f.z, G.position.z - f.y);
    const far = smooth01((r.d - 300) / 6000), scl = 1 + far * 3;   // издалека крупнее — видно соперника заранее
    u.body.scale.setScalar(scl); u.beacon.scale.setScalar(16 + far * 60); u.beacon.material.opacity = 0.3 + far * 0.5;
    { const speed = dt > 0 ? Math.hypot(C.wdelta(exhaustFrom.x, p.x), C.wdelta(exhaustFrom.y, p.y), p.z - exhaustFrom.z) / dt : 0;
      const active = S.started && !S.ended && (S.phase === 'hunt' || S.phase === 'extract');
      const eng = NFT.motionEngineTarget(active, speed, p.eng === 2), on = eng > 0; // motion incl. coasting; wire eng only hints boost
      const hullFx = !!u.nftMesh && !lodFar;
      u.fl.visible = on && !hullFx; if (u.fl.visible) u.fl.scale.setScalar((lodFar ? 5 : 4) * eng);
      boostTail(u.flT, u.fl, lodFar ? 5 : 4, eng);
      try { NFT.driveEngines(u.nftMesh, hullFx ? eng : 0, hullFx ? dt : null, performance.now() / 1000); } catch (_) {} }
    const fr = Math.max(0, (p.hp ?? 1) / (p.max || 1)); u.fg.scale.x = Math.max(0.05, 10 * fr); u.fg.material = fr > 0.6 ? BAR.ok : fr > 0.3 ? BAR.mid : BAR.low;
    u.fg.visible = u.bg.visible = r.d < 2500 && !lodFar;
  }
}
// мой заряд прошёл рядом с кораблём ворона?
function peerOnPath(px, py, pz, mx, my, mz) {
  for (const p of peers.values()) {
    if (!p.alive || !p.seen) continue;
    const body = p.g && p.g.userData.body;
    if (body ? segHitsShip(body, px, py, pz, mx, my, mz, p.x, p.y, p.z) : segDist(px, py, pz, mx, my, mz, p.x, p.y, p.z) <= PVP_HIT * HIT_ZONE) return p;
  }
  return null;
}
function onPeerHit(p, press) {
  if(net.ok && net.rules?.authority>=2){flashHull(peerHullRoot(p),myPlasmaColor(),.15);return;}
  const d = peerRel(p).d;
  if (d > R_HIT) { flashHull(peerHullRoot(p), 0x88aacc, 0.12); logMerge('pvpOut', c => globalThis.SpaceHuntI18n.t("m0440",{p0:(R_HIT),p1:(c)}), 'dim'); return; }
  // t1102u: у Eye — взаимно; у своего дока атакующий бьёт; жертва у своего/Eye — щит
  if (safeNow && safeNow.isEye) { flashHull(peerHullRoot(p), 0x3bf0ae, 0.25); logMerge('pvpSelfSafe', c => globalThis.SpaceHuntI18n.t("m0438",{p0:(c)}), 'dim'); return; }
  if (C.safeFor(world, p, p.address, R_SAFE)) { flashHull(peerHullRoot(p), 0x3bf0ae, 0.25); logMerge('pvpSafe', c => globalThis.SpaceHuntI18n.t("m0441",{p0:(pnm(p.address)),p1:(c)}), 'dim'); return; }
  press.hits++; S.dealt += PVP_DMG; flashHull(peerHullRoot(p), myPlasmaColor(), 0.22);
  netSend({ t: 'hit', target: p.address, dmg: PVP_DMG });
  logMerge('pvpHit', c => globalThis.SpaceHuntI18n.t("m0442",{p0:(pnm(p.address)),p1:(c)}), 'grn');
}
function spawnPeerBolts(m) {
  if (m.from === MY()) return;   // t1562u: never draw a lagged net echo of our own shot as a peer bolt
  if (pshots.length >= MAX_PSHOTS) {   // t970u: кап чужих плазм (толпа); старые уступают
    const old = pshots.shift(); if (old) { scene.remove(old.s); try { if (old.s.userData && old.s.userData.fx) NFT.disposeBoltFx && NFT.disposeBoltFx(old.s); } catch (_) {} }
  }
  const p = peers.get(m.from), col = p ? p.color : 0xff66dd, L0 = Math.hypot(m.dx, m.dy, m.dz) || 1;
  const P = p && p.g ? (p.g.userData.nftId > 0 ? NFT.shotProfile(p.g.userData.nftId) : p.g.userData.base ? BASE_SHOT : null) : null;   // заряд чужого NFT-корабля — в его стиле
  let s; if (P) s = NFT.makeBoltFx(P, 5); else { s = new THREE.Sprite(glowMat(col, 1)); s.scale.setScalar(5); } s.visible = false; scene.add(s);
  const svx = +m.svx || 0, svy = +m.svy || 0, svz = +m.svz || 0;
  pshots.push({ s, T: boltLife(BOLT_SPEED, P ? P.lifeScale : 1), x: m.x, y: m.y, z: m.z,
    vx: m.dx / L0 * BOLT_SPEED + svx, vy: m.dy / L0 * BOLT_SPEED + svy, vz: m.dz / L0 * BOLT_SPEED + svz, t: 0 });
}
function updatePeerShots(dt) {
  for (let i = pshots.length - 1; i >= 0; i--) {
    const b = pshots[i]; b.t += dt; b.x = C.wrap(b.x + b.vx * dt); b.y = C.wrap(b.y + b.vy * dt); b.z += b.vz * dt;
    b.s.visible = true; b.s.position.set(S.x + C.wdelta(S.x, b.x), b.z, S.y + C.wdelta(S.y, b.y));
    if (b.s.userData.fx) NFT.updateBoltFx(b.s, dt, b.vx, b.vz, b.vy, b.t * BOLT_SPEED);
    if (b.t >= (b.T || BOLT_LIFE)) { scene.remove(b.s); pshots.splice(i, 1); }
  }
}
function peerLabels() {
  let html = '';
  for (const p of peers.values()) {
    if (!p.alive || !p.seen) continue;
    const r = peerRel(p); if (r.d > R_GUARD_DRAW) continue; const s = projectScreen(S.x + r.dx, p.z, S.y + r.dy);
    if (!s.front) continue; const x = s.x, y = s.y; if (x < -50 || x > innerWidth + 50) continue;
    html += `<div class="lbl" style="transform:translate(-50%,-100%) translate3d(${x.toFixed(2)}px,${(y - 14).toFixed(2)}px,0);color:${hex(p.color)}">${ico('hunter')} <span data-user-content>${escH((p.name && String(p.name).trim()) || C.short(p.address))}</span> <span class="gold">◉${p.cargo || 0}</span>${r.d <= R_HIT ? ' <span class="red">⚡</span>' : ''}</div>`;
    _lblAnchors.push({ src: p, dy: 14, peer: true });
  }
  return html;
}
// ⚠ Ворон рядом: мигающий значок в углу — пока бьёшь стражей, соперник может подкрасться
function updatePvpWarn() {
  const el = $('pvpWarn'); if (!el) return;
  let near = null, cnt = 0;
  if (net.ok && S.started && !S.ended && !S.dead) for (const p of peers.values()) { if (!p.alive || !p.seen) continue; const d = peerRel(p).d; if (d > WARN_NEAR) continue; cnt++; if (!near || d < near.d) near = { p, d }; }
  if (!near) { if (el.dataset.on) { el.style.display = 'none'; el.dataset.on = ''; } return; }
  const close = near.d <= WARN_CLOSE, fire = near.d <= R_HIT;
  el.className = 'pvpwarn' + (close ? ' close' : '') + (fire ? ' fire' : '');
  el.innerHTML = `${ico('warn')} ${fire ? globalThis.SpaceHuntI18n.t("m0443") : close ? globalThis.SpaceHuntI18n.t("m0444") : globalThis.SpaceHuntI18n.t("m0445")}<br><span class="who">${ico('hunter')} ${escT(pnm(near.p.address))}${cnt > 1 ? " "+globalThis.SpaceHuntI18n.t("m1472",{p0:(cnt - 1)}) : ''}</span>`;
  el.style.display = 'block'; el.dataset.on = '1';
}
addEventListener('beforeunload', () => { try { net.ws && net.ws.send(JSON.stringify({ t: 'leave' })); } catch (_) {} });
// Билет — только если после загрузки выбран «Игрок». Наблюдателю окно оплаты само не открывается.
function hunterNeedsTicket(m) {
  if (ROLE !== 'hunter' || ticketGated() || ticketAdmittedHunter()) return false;
  const live = (m && m.rules && 'liveTickets' in m.rules) ? !!m.rules.liveTickets : ticketsLive;
  if (!live) return false;
  const phase = m && m.phase != null ? m.phase : S.phase;
  const lobby = phase === 'lobby' || phase === 'verify' || phase === 'idle' || !phase;
  if (!lobby) return false;
  if (m && m.youNeedTicket === false && m.you && (m.you.role === 'pending' || m.you.role === 'hunter')) return false;
  return true;
}
function ticketCoverUp() {
  try { if (document.body.classList.contains('buyticket')) return true; } catch (_) {}
  if (payPending) return true;
  const b = typeof $ === 'function' ? $('ticketBox') : document.getElementById('ticketBox');
  const st = b && b.dataset.state;
  return !!(b && b.style.display === 'flex' && (st === 'pending' || st === 'offer' || st === 'paid'));
}
function releaseTicketCover(uncloak) {
  clearBuyTicket();
  if (uncloak) { try { cloakHuntView(false); } catch (_) {} }
  try { window.__hubBg && window.__hubBg.set(window.__hubBg.want()); } catch (_) {}
}
function offerTicketForPlayer(m) {
  if (ROLE !== 'hunter' || !net.ok || ticketGated()) return;
  if (flowOn() && FLOW.paidHere() && FLOW.phase !== FPH.END) return;   // t2714u: a paid player never gets a ticket card (no «ticket for next hunt»)
  if (m && m.hub && (psSeatListed() || hubChosenFor(m.session || (FLOW && FLOW.sid ? 'S' + FLOW.sid : null)))) return;   // t3053: never auto-request ticket from hub welcome when seat is listed or lobby was chosen
  const live = !!(m.rules && m.rules.liveTickets);
  const box = $('ticketBox');
  const pending = payPending || (box && box.style.display === 'flex' && (box.dataset.state === 'pending' || box.dataset.state === 'denied' || box.dataset.state === 'closed-sales'));
  if (m.phase === 'verify') {   // t1897: no new QR once payments are closed
    if (pending || (box && box.style.display === 'flex' && box.dataset.kind !== 'next' && box.dataset.state !== 'paid')) showTicketSalesClosed();
    return;
  }
  // t2560 bug2: cluster 'idle' = no session to pay into; the bridge would deny 'sales-closed' and the card said 'sales ended'. Wait for the lobby (applyNetClock re-offers).
  if (m.phase === 'idle' && ((m.rules && m.rules.cluster) || (net.rules && net.rules.cluster))) { if (box && box.style.display === 'flex' && box.dataset.state === 'closed-sales') showTicketPending(); return; }
  const key = (m.session || '') + '|' + HOME.address;
  if (net.autoOffer === key && !pending) return;   // t1898: pending / sales-closed must re-request after a hunt
  if (pending) net.autoOffer = null;
  const lobby = m.phase === 'lobby' || m.phase === 'idle' || !m.phase;
  if (lobby && hunterNeedsTicket(m) && live) {   // t1799: unpaid hunter keeps the ticket request even if youNeedTicket was omitted
    net.autoOffer = key; netSend({ t: 'ticket-request', kind: 'ticket', address: AUTH && AUTH.address || null, userToken: AUTH && AUTH.userToken || null });
    if (!box || box.style.display === 'none' || box.dataset.state !== 'offer') showTicketPending();
  } else if (!lobby && S.role === 'spectator' && (m.phase === 'hunt' || m.phase === 'extract') && !(paidLatch(m.session || net.session) || ticketAdmissionMatches('ticket', m.session || net.session))) {   // t2712u
    net.autoOffer = key;
    // t737u: охота идёт — билет только после конца сессии: окно с таймером до конца + «режим зрителя» (билет на следующую — кнопка внизу слева, вторично)
    if (live) showSessionLive();   // t845u: строки «зритель ×9 / билет» в лог HUD не пишем
  }
}
const fmtCoins = v => '◉' + Math.max(0, Math.round(+v || 0)).toLocaleString(globalThis.SpaceHuntI18n.localeTag());
// t1366u: HUD hold/saved use the i-coin sprite instead of fmtCoins' ◉; tables keep fmtCoins.
const fmtHudCoins = v => ico('coin') + Math.max(0, Math.round(+v || 0)).toLocaleString(globalThis.SpaceHuntI18n.localeTag());
function treasuresMeta(n) {
  if (n == null || !Number.isFinite(Number(n))) return '';
  const c = Math.max(0, Math.round(Number(n)));
  if (c <= 0) return '';
  try { if (document.documentElement.lang === 'ru') return c === 1 ? 'в 1 кладе' : 'в ' + c + ' кладах'; } catch (_) {}
  return c === 1 ? 'in 1 treasure' : 'in ' + c + ' treasures';
}
function setBankHud(num, unit, meta, nextNum, nextUnit) {
  const e = $('ssBank'); if (e && e.textContent !== num) e.textContent = num;
  const u = $('ssBankUnit'); if (u) { if (unit) { if (u.textContent !== unit) u.textContent = unit; u.hidden = false; } else u.hidden = true; }
  const m = $('ssBankMeta'); if (m) { const t = meta || ''; if (m.textContent !== t) m.textContent = t; }
  const n = $('ssNextHunt'); if (n && nextNum != null && n.textContent !== nextNum) n.textContent = nextNum;
  const nu = $('ssNextHuntUnit'); if (nu) { if (nextUnit) { if (nu.textContent !== nextUnit) nu.textContent = nextUnit; nu.hidden = false; } else if (nextNum != null) nu.hidden = true; }
}
function styleHlPct(raw) {
  const s = String(raw || '').trim(); if (!s) return '';
  const body = s.replace(/^·\s*/, '');
  const m = body.match(/^(.+?)\s+(\d+%)$/);
  const inner = m ? '<span class="k">' + escT(m[1]) + '</span> ' + escT(m[2]) : '<span class="k">' + escT(body) + '</span>';
  return '<span class="hlDot">·</span><span class="hlPctVal">' + inner + '</span>';
}
// монеты этого игрока — зелёные строки #sessionStats: собрал за сессию (в трюм), сейчас в трюме, сохранено (выгруженный баланс)
function renderMine() {
  const set = (id, v) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; };
  const spec = S.role === 'spectator' && !S.lootCoins && !S.balance;
  set('ssMine', spec ? globalThis.SpaceHuntI18n.t("m0447") : fmtCoins(S.lootCoins));
  setHtml('ssCargo', spec ? '—' : fmtHudCoins(S.cargo));
  setHtml('ssSaved', spec ? '—' : fmtHudCoins(S.balance));
}
function renderStats() {
  const set = (id, v) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; };
  const st = net.ok ? net.stats : null;
  if (st) feedBankBadge(st);   // t1351u: in-sector WS {t:'stats'} keeps the menu bank badge in sync; t1403u: missing bank → hold
  if (!st) {
    const solo = !net.ws && S.started;
    const left = S.started ? world.treasures.reduce((a, n) => a + (n.treasure.coins > 0 ? n.treasure.coins : 0), 0) : 0;
    const offline = S.started && NET_OFF && !flowOn();   // t2714u: online never shows map coins as the pot (was NET_OFF || sectorDown)   // t2712u: video 117 showed «71 · on map» (cached map coins of the finished hunt) as the pot
    const holdX = !offline && /\d/.test(($('ssBank') || {}).textContent || '') && !(($('ssBankUnit') || {}).hidden);
    if (!holdX) { setBankHud(offline ? Math.max(0, Math.round(+left || 0)).toLocaleString(globalThis.SpaceHuntI18n.localeTag()) : '—', '', '', '—', ''); setHtml('hlPct', offline ? styleHlPct(globalThis.SpaceHuntI18n.t("m0448")) : ''); }   // t824u: соло — банк = клады на карте
    set('ssTickets', '—'); set('ssCollected', '—');
    set('ssRavens', net.ws ? '…' : solo && S.role === 'hunter' ? globalThis.SpaceHuntI18n.t("m0449") : '0');
    set('ssSpectators', net.ws ? '…' : solo && S.role === 'spectator' ? globalThis.SpaceHuntI18n.t("m0449") : '0');
    return;
  }
  // t1414u: HUD bank row shows the split — placed (this hunt) + nextHunt (reserve for the next hunt).
  // stats.bank stays the compatibility total and is only used if placed is missing.
  const xah = st.bankUnit === 'xah' || st.bankSource === 'ledger' || (flowOn() && !!FLOW.pot);
  // t1921 path 1: leftover G belongs in this hunt (tickets + leftover). t1914 remap kept only for pre-v0.5.
  const liveHunt = st.phase === 'hunt' || st.phase === 'extract' || st.phase === 'lobby' || st.phase === 'verify';
  const emptyMap = !liveHunt && !(st.paid > 0) && !(st.placedCount > 0);
  let rawPlaced = st.placed != null ? Number(st.placed) : Number(st.bank);
  let rawNext = st.nextHunt != null ? Number(st.nextHunt) : NaN;
  if (emptyMap) {
    const leftover = Number.isFinite(Number(st.nextHuntPool)) ? Number(st.nextHuntPool)
      : (Number.isFinite(rawNext) && rawNext > 0 ? rawNext : rawPlaced);
    const tickets = Math.max(0, Number(st.tickets) || 0);
    if (st.hookV05) {
      rawPlaced = Math.max(0, Math.floor((Number.isFinite(leftover) ? leftover : 0) + tickets));
      rawNext = 0;
    } else {
      rawPlaced = 0;
      rawNext = Number.isFinite(leftover) ? leftover : 0;
    }
  }
  { const pm = flowOn() ? FLOW.pot : null; if (pm) { rawPlaced = pm.potXah; rawNext = pm.afterB ? pm.nextXah : 0; } }   // t2714u: the ONE pot (tickets + floor(G) before B, bank after B)
  const hold = !Number.isFinite(rawPlaced) && st.placed == null && st.bank == null && /\d/.test(($('ssBank') || {}).textContent || '') && !(($('ssBankUnit') || {}).hidden);   // t1403u: bank omitted → keep last XAH digits, no «—»
  const fmtX = v => v.toLocaleString(globalThis.SpaceHuntI18n.localeTag(), { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  const fmtC = v => Math.max(0, Math.round(+v || 0)).toLocaleString(globalThis.SpaceHuntI18n.localeTag());
  if (!hold) {
    if (xah) setBankHud(Number.isFinite(rawPlaced) ? fmtX(rawPlaced) : '—', 'XAH', treasuresMeta(st.placedCount), Number.isFinite(rawNext) ? fmtX(rawNext) : '—', Number.isFinite(rawNext) ? 'XAH' : '');
    else setBankHud(Number.isFinite(rawPlaced) ? fmtC(rawPlaced) : fmtC(st.bank), '', treasuresMeta(st.placedCount), Number.isFinite(rawNext) ? fmtC(rawNext) : '—', '');
  }
  const mapExpect = st.expected && st.bankSource !== 'ledger';
  set('ssTickets', mapExpect ? globalThis.SpaceHuntI18n.t("m1473",{p0:(fmtCoins(st.tickets || 0))}) : fmtCoins(st.tickets || 0));
  const mapBase = st.mapBank != null ? st.mapBank : (st.bankUnit === 'xah' ? 0 : st.bank);
  const pct = mapBase > 0 ? Math.round(100 * st.collected / mapBase) : 0;
  setHtml('hlPct', mapExpect ? styleHlPct(globalThis.SpaceHuntI18n.t("m0451")) : mapBase > 0 ? styleHlPct(globalThis.SpaceHuntI18n.t("m1474",{p0:(pct)})) : '');
  set('ssCollected', mapExpect ? globalThis.SpaceHuntI18n.t("m0453") : fmtCoins(st.collected) + (mapBase > 0 ? ' · ' + pct + '%' : ''));
  set('ssRavens', String(st.ravens || 0) + ((st.phase === 'lobby' || st.phase === 'verify') && st.paid != null ? " "+globalThis.SpaceHuntI18n.t("m1475",{p0:(st.paid)}) : ''));
  set('ssSpectators', String(st.spectators || 0));
}
// t2714u: HUD online during a live online hunt = the node room: this hunter + the peers the node streams (room.peers); node stats.online wins when present.
//   Outside a hunt: null -> the roster (/ws/comms presence) shows the hub count.
function huntOnlineNow() { try { if (!flowOn() || !net.ok || !S.started || S.ended) return null; const so = net.stats && Number(net.stats.online); if (so > 0) return so; return (ROLE === 'spectator' || S.dead ? 0 : 1) + peers.size; } catch (_) { return null; } }
setInterval(() => { globalThis.__shHuntOnline = huntOnlineNow(); }, 1000);
function ticketAdmissionMatches(kind, session) {
  const proof = ticketAdmissionProofs[kind];
  // t3048 (was t2808 bug 3): a seat in a hunt this tab finished / left (Q exit, dock exit, session-finished) is no admission any more:
  // after the results «Buy ticket» -> «hunt in progress» -> «Close» treated the old seat as paid (hide only) and left an empty hub.
  // Not in the persistent sector: one sid lives on after an exit there, so a re-bought seat of the sid this tab left is a valid admission.
  if (kind === 'ticket' && session && !isPsMode() && (isFinishedSid(session) || (exitedSid && finSidNum(session) === finSidNum(exitedSid)))) return false;
  return !!(proof && session && sessSame(proof.session, session) && proof.address === MY());   // t2631
}
function rememberTicketAdmission(kind, session, accepted) {
  if (!session) return;
  ticketAdmissionProofs[kind] = { session, address: MY() };
  if (kind === 'ticket') try { setWaitSeat(session); } catch (_) {}   // t2497
  net.autoOffer = session + '|' + HOME.address;
  const box = $('ticketBox');
  if (box && (box.dataset.kind === 'next' ? 'next' : 'ticket') === kind && (accepted || !box.dataset.session || box.dataset.session === session)) {
    // t1274u: confirm on the payment screen itself, then close it
    if (box.style.display === 'flex' && box.dataset.state !== 'paid') {
      clearInterval(showTicketOffer._t); showTicketOffer._t = null; showTicketOffer._uuid = null; payPending = false;
      box.dataset.state = 'paid';
      setIco($('ticketText'), globalThis.SpaceHuntI18n.t('ticket.paymentReceived'));
      setTicketPrice(null);
  const qr = $('ticketQr'); if (qr) { qr.style.display = 'none'; qr.removeAttribute('src'); }
      ticketQrWait(false);
      qrRefreshBtn(false); retryBtn(false); const links = $('ticketLinks'); if (links) links.style.display = 'none'; renderTicketKpay(null); $('ticketMeta').textContent = '';
      setTimeout(() => { if (box.dataset.state === 'paid' || (box.dataset.state === 'live' && ticketAdmittedHunter())) { hideTicket(); releaseTicketCover(true); } }, 2200);   // t1318u / t1799
    } else if (box.dataset.state !== 'paid') { hideTicket(); if (ticketAdmittedHunter()) releaseTicketCover(true); }
  }
}
function syncTicketAdmission(m) {
  if (!net.ok || !m.session || m.session !== net.session) return;
  if (m.t === 'welcome' && m.youNeedTicket === true) ticketAdmissionProofs.ticket = null;
  if (m.t === 'welcome' && m.nextCapacity?.own === false) ticketAdmissionProofs.next = null;
  if (m.t === 'welcome' && m.youNeedTicket === false && m.you?.address === MY() && ['pending', 'hunter'].includes(m.you.role)) rememberTicketAdmission('ticket', m.session);
  if ((m.t === 'phase' || m.t === 'clock') && m.roles?.some(r => r.address === MY() && ['pending', 'hunter'].includes(r.role))) rememberTicketAdmission('ticket', m.session);
  if (m.t === 'welcome' && m.nextCapacity?.own === true) rememberTicketAdmission('next', m.session);
}
// t1318u: этот клиент — допущенный охотник текущей сессии (билет принят / роль сервера pending|hunter)
function ticketAdmittedHunter() {
  if (ROLE !== 'hunter' || !net.ok || !net.session) return false;
  // t2560 bug2a: local S.role 'pending' is the sessionEntry default (cluster hub welcome has you:null) -> not proof of a ticket
  return ticketAdmissionMatches('ticket', net.session) || (S.started && !S.ended && S.role === 'hunter' && (S.phase === 'hunt' || S.phase === 'extract'));
}
function setTicketPrice(xah) {
  const el = $('ticketPrice'); if (!el) return;
  const n = xah == null || xah === '' ? NaN : Number(xah);
  if (!Number.isFinite(n)) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.textContent = (Math.abs(n - Math.round(n)) < 1e-9 ? String(Math.round(n)) : String(n)) + ' XAH';
}
function hideTicket() {
  clearTicketPendingWatch();
  clearInterval(showTicketOffer._t); showTicketOffer._t = null; showTicketOffer._uuid = null;
  clearInterval(renderTicketTimer._t); renderTicketTimer._t = null; payPending = false;
  const b = $('ticketBox');
  if (b) { if (b.contains(document.activeElement)) document.activeElement.blur(); b.style.display = 'none'; b.dataset.state = 'closed'; delete b.dataset.kind; delete b.dataset.session; }
  const qr = $('ticketQr'); if (qr) { qr.style.display = 'none'; qr.removeAttribute('src'); }
  ticketQrWait(false);
  for (const id of ['ticketWeb', 'ticketDeep']) { const a = $(id); if (a) a.href = '#'; }
  qrRefreshBtn(false); retryBtn(false);
  const links = $('ticketLinks'); if (links) links.style.display = '';   // t1274u: restored after the «Payment received» state
  renderTicketKpay(null);
  showTicketOffer._live = null;
  try { window.__hubBg && window.__hubBg.set(window.__hubBg.want()); } catch (_) {}   // t1318u: фон лобби снять сразу
  try { syncScreen(); } catch (_) {}
}
// t737u: время сессии в окне билета. В секторе — S.phase/S.clock (сервер: welcome/phase/clock leftMs); до входа — ticketClk (/api/hunt-room).
function lobbyHasSeats() {   // t2712u: one answer for 'this lobby already has paid seats' (bridge seat count, room stats, or this player's own confirmed seat)
  const n = v => Number(v) > 0;
  try { if (ticketClk && (ticketClk.lobbyOpen === false || (ticketClk.stats && n(ticketClk.stats.paid)))) return true; } catch (_) {}
  try { if (net.stats && n(net.stats.paid)) return true; } catch (_) {}
  try { const s = (net.ok && net.session) || (ticketClk && ticketClk.session) || ''; if (s && !isFinishedSid(s) && paidLatch(s)) return true; } catch (_) {}
  return false;
}
function sessTiming() {
  if (flowOn()) {   // t2714u: «sector waits for hunters» (m0461) only in SALE (no seat, no deadline); a lobby that ran out with seats is 'payments closed'
    const v = FLOW.clockView();
    if (v.kind === 'start') return { kind: 'start', ms: v.ms };
    if (v.kind === 'held') return { kind: 'held', ms: 0, stalled: v.stalled };   // t2800 v3: node kHeld, no timer
    if (v.kind === 'closed' || v.kind === 'launch') return { kind: 'closed', ms: v.kind === 'launch' ? 0 : v.ms };   // t2721u
    if (v.kind === 'end') return { kind: 'end', ms: v.sub === 'extract' ? v.ms : huntShownMs(v.ms) };
    return { kind: 'idle', ms: 0 };
  }
  if (!(S.started && !S.ended && S.clock && !S.clock.wait && S.phase)) return null;
  const ph = S.phase, left = clockLeftMs();
  if (ph === 'lobby') return { kind: 'start', ms: left };
  if (ph === 'verify') return { kind: 'closed', ms: left };
  if (ph === 'hunt') return { kind: 'end', ms: huntShownMs(left) };
  if (ph === 'extract') return { kind: 'end', ms: left };
  return { kind: 'idle', ms: 0 };
}
function renderTicketTimer() {
  const el = $('ticketTimer'), box = $('ticketBox'); if (!el) return;
  if (!box || box.style.display === 'none') { clearInterval(renderTicketTimer._t); renderTicketTimer._t = null; return; }
  if (isPsMode()) { el.className = 'ticketTimer gold'; el.textContent = globalThis.SpaceHuntI18n.t('ps.ticketHeader'); const tt = $('ticketTitle'); if (tt) tt.textContent = globalThis.SpaceHuntI18n.t('ps.ticketTitle'); return; }
  const t = sessTiming();
  // t3048 (was t2808 bug 3): the «hunt in progress» box opens from the room's hunt/extract answer; a sale/lobby clock line («waiting for hunters»)
  // under that title contradicts it. Until the clock says the hunt is running, show «synchronizing» and re-read the room (below).
  const sync = !t || (box.dataset.state === 'live' && t.kind !== 'end');
  if (sync) { el.className = 'ticketTimer dim'; el.textContent = globalThis.SpaceHuntI18n.t("m0455"); }
  else {
    el.className = 'ticketTimer ' + (t.kind === 'end' || t.kind === 'closed' || t.kind === 'held' ? 'red' : 'gold');
    if (t.kind === 'held') el.textContent = globalThis.SpaceHuntI18n.t(t.stalled ? 'hunt.wait.heldLbStalled' : 'hunt.wait.heldLb');
    else if (t.kind === 'closed') el.innerHTML = t.ms <= 0
      ? globalThis.SpaceHuntI18n.t("ticket.paymentsClosed")
      : (globalThis.SpaceHuntI18n.t("ticket.paymentsClosed")+" ")+"<b>"+(fmtDur(t.ms))+"</b>";
    else if (t.kind === 'start') el.innerHTML = t.ms <= 0
      ? globalThis.SpaceHuntI18n.t("m0456")
      : (globalThis.SpaceHuntI18n.ht("m0457",{p0:(fmtDur(t.ms))})+" ")+"<b>"+(fmtDur(t.ms))+"</b>";
    else if (t.kind === 'end') el.innerHTML = icons((globalThis.SpaceHuntI18n.ht("m0458",{p0:(fmtDur(t.ms))})+" ")+"<b>"+(fmtDur(t.ms))+"</b>");
    else el.innerHTML = t.ms > 0
      ? (globalThis.SpaceHuntI18n.ht("m0459",{p0:(fmtDur(t.ms))})+" ")+"<b>"+(fmtDur(t.ms))+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0460",{p0:(fmtDur(t.ms))}))
      : globalThis.SpaceHuntI18n.t("m0461");
  }
  if (!t) return;
  // t1897: at verify the ticket window shows sales closed, no Preparing payment spinner
  if ((box.dataset.state === 'offer' || box.dataset.state === 'cancelled' || box.dataset.state === 'pending' || box.dataset.state === 'denied') && t.kind === 'closed' && box.dataset.kind !== 'next') {
    showTicketSalesClosed();
  }
  // окно «охота идёт» до входа: сессия кончилась — перечитать сектор и предложить купить билет
  if (box.dataset.state === 'live' && (sync || (t.kind === 'end' && t.ms <= 0)) && !(S.started && !S.ended) && !renderTicketTimer._busy && !(performance.now() - (renderTicketTimer._at || -1e9) < 3000)) {
    renderTicketTimer._busy = true; renderTicketTimer._at = performance.now();
    fetchRoomClock().then(ck => { renderTicketTimer._busy = false; if (box.dataset.state !== 'live' || box.style.display === 'none') return;
      if (!ck || (ck.phase !== 'hunt' && ck.phase !== 'extract')) { $('ticketText').textContent = globalThis.SpaceHuntI18n.t("m0463"); $('ticketBuy').style.display = ''; } });
  }
}
function ticketTimerOn() { renderTicketTimer(); if (!renderTicketTimer._t) renderTicketTimer._t = setInterval(renderTicketTimer, 500); }
function ticketLiveUi(live) {   // режим «охота идёт»: без ссылок Xaman, с кнопкой зрителя
  const l = $('ticketLinks'); if (l) l.style.display = live ? 'none' : '';
  const sp = $('ticketSpectate'); if (sp) sp.style.display = live ? '' : 'none';
  const bu = $('ticketBuy'); if (bu) bu.style.display = 'none';
}
function showSessionLive() {
  const box = $('ticketBox'); if (!box) return;
  if (ticketAdmittedHunter()) { if (box.dataset.state !== 'paid') hideTicket(); return; }   // t1318u: охотнику с билетом окно «охота идёт» не показываем
  clearInterval(showTicketOffer._t); payPending = false; retryBtn(false); showTicketOffer._uuid = null;
  box.dataset.state = 'live'; box.dataset.kind = 'live';
  $('ticketTitle').textContent = globalThis.SpaceHuntI18n.t("m0464");
  setTicketPrice(null);
  $('ticketText').textContent = globalThis.SpaceHuntI18n.t("m0465");
  $('ticketQr').style.display = 'none'; $('ticketQr').removeAttribute('src'); ticketQrWait(false); qrRefreshBtn(false);
  renderTicketKpay(null);
  $('ticketMeta').textContent = '';
  ticketLiveUi(true);
  box.style.display = 'flex'; releaseLookForPay(); ticketTimerOn();
}
// «Закрыть» без оплаты → главное меню (хаб), как «Выход» с итогов: уйти из сектора, сбросить сессию; вход Xaman (AUTH) не трогаем.
// Наблюдатель, сам открывший билет на следующую (кнопка внизу слева), остаётся смотреть охоту.
function ticketCloseToHub() {
  const box = $('ticketBox');
  const state = box && box.dataset.state;
  const kind = box && box.dataset.kind === 'next' ? 'next' : 'ticket';
  const sess = (box && box.dataset.session) || net.session;
  const paid = state === 'paid' || ticketAdmissionMatches(kind, sess) || ticketAdmittedHunter();   // t1639u
  clearInterval(showTicketOffer._t); hideTicket();
  if (paid) { releaseTicketCover(true); return; }   // confirmed ticket: hide only, stay seated; t1678u / t1799: drop the lobby cover and uncloak the sector
  if (S.started && !S.ended && ROLE === 'spectator') { clearBuyTicket(); return; }
  clearBuyTicket();
  if (S.started) { log(globalThis.SpaceHuntI18n.t("m0466"), 'gold'); exitToMainMenu(); }
  else { ROLE = null; markHubChosen(); showMainMenu(); }   // t1378u; t1877u: abort in-flight precheckHunt so Close is not overwritten by startSession
}
function ticketToSpectator() {
  hideTicket();
  if (S.started && !S.ended) { ROLE = 'spectator'; log(globalThis.SpaceHuntI18n.t("m0467"), 'gold'); try { requestLook(); } catch (_) {} try { applyTouchUI(); } catch (_) {} return; }  // t1073u: стики у зрителя сразу
  pickRole('spectator');
}
function releaseLookForPay() { try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); }; } catch (_) {} }   // курсор нужен для ссылки/QR
// окно оплаты сразу после «Игрок» → вход: заголовок и «готовим оплату…»; payload Xaman придёт отдельно
// t1795: "Loading…" in the QR slot while the ticket payload is prepared (cyan menu style). Hidden when the QR is ready.
function ticketQrWait(on) { const el = $('ticketQrWait'); if (el) el.hidden = !on; }
function clusterIdleNow() {   // t2560: cluster between sessions
  const cl = !!(net.rules && net.rules.cluster);
  return cl && (ticketClk ? ticketClk.phase === 'idle' : S.phase === 'idle') && S.phase !== 'hunt' && S.phase !== 'extract';
}
function salesClosedNow() {
  return S.phase === 'verify' || (ticketClk && ticketClk.phase === 'verify');
}
function clearTicketPendingWatch() {
  clearInterval(showTicketPending._watch);
  showTicketPending._watch = null;
  showTicketPending._started = 0;
  showTicketPending._asked = '';
  showTicketPending._retried = '';
  showTicketPending._settleUntil = 0;
}
function showTicketSalesClosed() {
  const box = $('ticketBox'); if (!box || ticketGated()) return;
  clearTicketPendingWatch();
  payPending = false;
  box.dataset.state = 'closed-sales';
  $('ticketTitle').textContent = globalThis.SpaceHuntI18n.t("m0468");
  setIco($('ticketText'), globalThis.SpaceHuntI18n.t("ticket.paymentsClosedHint"));
  const qr = $('ticketQr'); if (qr) { qr.style.display = 'none'; qr.removeAttribute('src'); }
  ticketQrWait(false); qrRefreshBtn(false); retryBtn(false);
  const web = $('ticketWeb'); if (web) { web.href = '#'; web.textContent = globalThis.SpaceHuntI18n.t("ticket.paymentsClosed"); }
  if ($('ticketDeep')) $('ticketDeep').href = '#';
  $('ticketMeta').textContent = '';
  try { renderTicketKpay(null); } catch (_) {}
  ticketLiveUi(false);
  box.style.display = 'flex';
  releaseLookForPay(); ticketTimerOn();
  try { syncScreen(); } catch (_) {}
}
// t2655: the bridge refused to create a Xaman payload (or withdrew a shown QR) because the hunt leader is unreachable. Keep the window,
//   hide any QR, say why, and re-request after retryMs through the existing pending watch (auto-recover when the gate is green).
function showRefundNotice(m) {   // t2655 B: this player's own paid seat that never joined: refund state with amount, SID and tx hash (node row or public ledger)
  const I = globalThis.SpaceHuntI18n, key = m.state === 'paid' ? 'refund.paid' : m.state === 'none' ? 'refund.none' : m.source === 'node' ? 'refund.pending' : 'refund.check';
  const tx = String(m.txHash || m.ticketTx || ''), txs = tx.length > 20 ? tx.slice(0, 8) + '…' + tx.slice(-6) : tx;
  const txt = I.t(key, { p0: String(m.sid), p1: String(m.amountXah), p2: tx });
  try { net.lastRefund = m; log(txt, m.state === 'paid' ? 'grn' : 'gold'); } catch (_) {}
  try { showFlash('<span class="' + (m.state === 'paid' ? 'grn' : 'gold') + '">' + escT(I.t(key, { p0: String(m.sid), p1: String(m.amountXah), p2: txs })) + '</span>'); flashT = 8; } catch (_) {}
  try { const box = $('ticketBox'); if (box && box.style.display === 'flex') setIco($('ticketText'), txt); } catch (_) {}
}
function ticketGateText(m) {
  const I = globalThis.SpaceHuntI18n, code = m && (m.gateCode || m.code) || '';
  if (code === 'playable' && m && m.reason) return m.reason;   // existing SALE_WIN / windowReason
  try { const k = 'ticket.gate.' + code; const v = I.t(k); if (v && v !== k) return v; } catch (_) {}
  try { return I.t('ticket.leaderDown'); } catch (_) { return ''; }
}
function showTicketGated(m) {
  const box = $('ticketBox'); if (!box || ticketGated()) return;
  const waitMs = Math.max(5000, Math.min(120000, Number(m && m.retryMs) || 10000));   // t2655 B: jittered exponential, cap 60 s (node retryAfterMs up to 120 s)
  if (box.style.display !== 'flex' || box.dataset.state !== 'pending') showTicketPending();
  if (box.dataset.state !== 'pending') return;   // sales closed meanwhile
  showTicketPending._settleUntil = Date.now() + waitMs; showTicketPending._asked = ''; showTicketPending._retried = ''; showTicketPending._gate = true; showTicketPending._gateCode = m && (m.gateCode || m.code); showTicketPending._gateReason = m && m.reason;
  payPending = true;
  const qr = $('ticketQr'); if (qr) { qr.style.display = 'none'; qr.removeAttribute('src'); }
  try { renderTicketKpay(null); } catch (_) {} qrRefreshBtn(false); retryBtn(false); ticketQrWait(false);
  setIco($('ticketText'), ticketGateText(m));
  armTicketPendingWatch();
  try { syncScreen(); } catch (_) {}
}
function ticketSettlingLeft() {
  const until = showTicketPending._settleUntil || 0;
  return until > Date.now() ? Math.max(1, Math.ceil((until - Date.now()) / 1000)) : 0;
}
function ticketDeniedIsSettling(m) {
  if (!m) return false;
  if (m.code === 'shevr-unsettled' || m.code === 'settling') return true;
  return /still settling|рассчитыв|after payout|после выпла/i.test(String(m.reason || ''));
}
function armTicketPendingWatch() {
  // t1907: do not restart the 30 s clock when pending is shown again (Buy ticket → pickRole → startSession).
  const already = !!showTicketPending._watch;
  if (!already) showTicketPending._started = Date.now();
  const tick = () => {
    const box = $('ticketBox');
    if (!box || box.style.display === 'none' || box.dataset.state !== 'pending') { clearTicketPendingWatch(); return; }
    if (salesClosedNow()) { showTicketSalesClosed(); return; }
    const sess = net.session || '';
    const key = sess + '|' + ((HOME && HOME.address) || '');
    const age = Date.now() - (showTicketPending._started || Date.now());
    const settleLeft = ticketSettlingLeft();
    if (settleLeft > 0) {
      setIco($('ticketText'), showTicketPending._gate ? ticketGateText({ code: showTicketPending._gateCode, reason: showTicketPending._gateReason }) : globalThis.SpaceHuntI18n.t("ticket.pendingSettling", { p0: settleLeft }));
    } else if (showTicketPending._waitingMap) {
      setIco($('ticketText'), globalThis.SpaceHuntI18n.t("ticket.pendingMap"));
    } else if (!net.ok) {
      setIco($('ticketText'), globalThis.SpaceHuntI18n.t("ticket.pendingConnecting"));
    } else if (age >= 3000) {
      setIco($('ticketText'), globalThis.SpaceHuntI18n.t("ticket.pendingWait", { p0: Math.max(1, Math.round(age / 1000)) }));
    }
    if (net.ok && ROLE === 'hunter' && !ticketGated() && settleLeft <= 0) {
      if (showTicketPending._asked !== key) {
        showTicketPending._asked = key;
        net.autoOffer = null;
        netSend({ t: 'ticket-request', kind: 'ticket', address: AUTH && AUTH.address || null, userToken: AUTH && AUTH.userToken || null });
      } else if (age >= 8000 && showTicketPending._retried !== key) {
        showTicketPending._retried = key;
        net.autoOffer = null;
        netSend({ t: 'ticket-request', kind: 'ticket', address: AUTH && AUTH.address || null, userToken: AUTH && AUTH.userToken || null });
      }
    }
    if (age >= 30000) {
      clearTicketPendingWatch();
      payPending = false;
      ticketQrWait(false);
      setIco($('ticketText'), '⚠ ' + globalThis.SpaceHuntI18n.t("ticket.pendingTimeout"));
      const web = $('ticketWeb'); if (web) { web.href = '#'; web.textContent = globalThis.SpaceHuntI18n.t("m0489"); }
      retryBtn(true);
      box.dataset.state = 'denied';
      try { syncScreen(); } catch (_) {}
    }
  };
  if (!already) {
    showTicketPending._watch = setInterval(tick, 1000);
    setTimeout(tick, 0);
  }
}

function ensureTicketKeyWarn() {   // t2640 hole 7: session key lives in this browser
  const box = typeof $ === 'function' ? $('ticketBox') : document.getElementById('ticketBox');
  if (!box) return;
  let p = typeof $ === 'function' ? $('ticketKeyWarn') : document.getElementById('ticketKeyWarn');
  if (!p) {
    p = document.createElement('p');
    p.id = 'ticketKeyWarn';
    p.className = 'dim ticketKeyWarn';
    p.setAttribute('role', 'note');
    p.style.cssText = 'margin:10px 0 0;font-size:12px;line-height:1.35;max-width:36em;font-variant-numeric:normal';
    const meta = typeof $ === 'function' ? $('ticketMeta') : document.getElementById('ticketMeta');
    if (meta && meta.parentNode) meta.parentNode.insertBefore(p, meta.nextSibling);
    else {
      const host = (box.querySelector && box.querySelector('.box')) || box;
      host.appendChild(p);
    }
  }
  try { p.textContent = globalThis.SpaceHuntI18n.t('ticket.keyPersist'); }
  catch (_) { p.textContent = 'The game key for this seat is stored only in this browser. Clearing site data, or opening the game on another device or profile, will lose the seat.'; }
}

function showTicketPending(text) {
  const box = $('ticketBox'); if (!box || ticketGated()) return;
  if (salesClosedNow()) { showTicketSalesClosed(); return; }   // t1897
  markBuyTicket();   // t1799: lobby cover + hide 3D/HUD from the first Buy ticket click, including world-mismatch reloads
  payPending = true;
  box.dataset.session = net.session || '';
  $('ticketTitle').textContent = globalThis.SpaceHuntI18n.t("m0468");
  setIco($('ticketText'), text || globalThis.SpaceHuntI18n.t("m0469"));
  $('ticketQr').style.display = 'none'; $('ticketQr').removeAttribute('src'); ticketQrWait(true); qrRefreshBtn(false);
  const web = $('ticketWeb'); web.href = '#'; web.textContent = globalThis.SpaceHuntI18n.t("m0086");
  $('ticketDeep').href = '#';
  showTicketOffer._live = null;
  try { renderTicketKpay(null); } catch (_) {}   // t1906: do not leave the previous Open in Xaman href clickable while the new payload is prepared
  $('ticketMeta').textContent = '';
  retryBtn(false); ticketLiveUi(false);
  box.dataset.state = 'pending';
  box.style.display = 'flex';
  releaseLookForPay(); ticketTimerOn();
  armTicketPendingWatch();   // t1898: wait for settle/new session, request QR, or Pay again — no reload, no endless loader
  try { ensureTicketKeyWarn(); } catch (_) {}
  try { syncScreen(); } catch (_) {}
}
// t2805 step 1 of 2: before the first-time registration QR a short window explains it; Continue reveals the QR of the payload that is already waiting.
// The bridge keeps polling meanwhile, so a payment signed from a push notification still counts. Other offers end the intro.
function loginIntroEnd() {
  const box = $('ticketBox'), go = $('ticketRetry'); if (box) box.dataset.intro = '';
  if (go && go.dataset.intro === '1') { go.dataset.intro = ''; go.onclick = retryTicket; (go.querySelector('span') || go).textContent = globalThis.SpaceHuntI18n.t("m0733"); }
}
function loginIntro(m) {
  const box = $('ticketBox'), go = $('ticketRetry'); if (!box) return;
  const intro = !!(m.login && m.intro) && showTicketOffer._introDone !== m.uuid;
  box.dataset.intro = intro ? '1' : '';
  if (!intro) { if (go && go.dataset.intro === '1') { go.dataset.intro = ''; retryBtn(false); } return; }
  $('ticketQr').style.display = 'none'; ticketQrWait(false); qrRefreshBtn(false);
  const links = $('ticketLinks'); if (links) links.style.display = 'none';
  if (go) { go.dataset.intro = '1'; go.style.display = ''; const sp = go.querySelector('span') || go; sp.textContent = globalThis.SpaceHuntI18n.t('ticket.step1Go');
    go.onclick = () => { if (box.dataset.intro !== '1') return retryTicket(); showTicketOffer._introDone = m.uuid; go.dataset.intro = ''; go.onclick = retryTicket; sp.textContent = globalThis.SpaceHuntI18n.t("m0733"); retryBtn(false);
      if (m.qr) { $('ticketQr').style.display = 'block'; } qrRefreshBtn(!!(m.qr || m.web)); if (links) links.style.display = ''; }; }
}
function showTicketOffer(m) {
  showTicketPending._gate = false;   // t2655
  if (m.session && net.session && m.session !== net.session) {
    const box = $('ticketBox');
    const pending = payPending || (box && box.style.display === 'flex' && box.dataset.state === 'pending');
    if (!pending) return;   // t1898: after a hunt the offer may arrive as the session just changed
  }
  // t1799: keep body.buyticket until payment is confirmed — do not uncover the sector when the QR arrives
  const kind = m.kind === 'next' ? 'next' : 'ticket';
  if (ticketAdmissionMatches(kind, m.session || net.session)) return;
  const box = $('ticketBox'); if (!box) return;
  box.dataset.session = m.session || net.session || '';
  payPending = false; box.dataset.state = 'offer'; box.dataset.kind = m.kind === 'next' ? 'next' : 'ticket'; releaseLookForPay(); retryBtn(false);
  try { ensureTicketKeyWarn(); } catch (_) {}
  showTicketOffer._uuid = m.uuid || null;
  $('ticketTitle').textContent = m.login ? globalThis.SpaceHuntI18n.t('ticket.step1') : m.kind === 'next' ? globalThis.SpaceHuntI18n.t("m0470") : globalThis.SpaceHuntI18n.t("m0468");   // t2805: the login offer IS step 1 of 2 (registration); its title is the step text   // t2804: m.login = the bank registration payment (1 drop), text from the cluster bridge
  setTicketPrice(m.login ? null : m.xah);
  const who = (AUTH && AUTH.address) ? C.short(AUTH.address) : (m.payer ? C.short(m.payer) : globalThis.SpaceHuntI18n.t("m0471"));
  $('ticketText').textContent = m.login ? '' : m.pushed   // t2625: shorter copy
    ? globalThis.SpaceHuntI18n.t("hud.ticket.signPush",{p0:(m.xah),p1:(m.drops),p2:(who)})
    : globalThis.SpaceHuntI18n.t("hud.ticket.sign",{p0:(m.xah),p1:(m.drops),p2:(who)});
  const img = $('ticketQr');
  ticketQrWait(false);
  if (m.qr) { img.src = m.qr; img.style.display = 'block'; } else img.style.display = 'none';
  qrRefreshBtn(!!(m.qr || m.web || m.keyless));   // t1894: New QR stays visible once a code is shown, like sign-in
  { const links = $('ticketLinks'); if (links) links.style.display = ''; }
  showTicketOffer._live = { uuid: m.uuid || null, web: m.web || '', deeplink: m.deeplink || m.web || '', session: m.session || net.session || '' };
  const web = $('ticketWeb'); web.href = m.web || '#'; web.textContent = globalThis.SpaceHuntI18n.t("m0085");
  const deep = $('ticketDeep'); deep.href = m.deeplink || m.web || '#';
  try {   // t1738 SH+Evr keyless ticket: plain payment request (pool, 1 XAH, tag (1<<29)|SID), seat bound to the paying wallet
    renderTicketKpay(m.keyless ? { kind: 'ticket', pool: m.pool, amount: m.amount, tag: m.destinationTag, network: m.network, web: m.web } : null);
    $('ticketBox').classList.toggle('keyless', !!m.keyless);
    if (m.keyless) $('ticketText').textContent = 'Send ' + m.amount + ' XAH from ' + who + ' to the bank with the tag below. Pay only from this wallet: the bank hook seats the wallet that pays.';
    placeTicketRetry(!!m.keyless);
  } catch (_) {}
  { const mid = (v, h, t) => { v = String(v == null ? '' : v); return v.length > h + t + 1 ? v.slice(0, h) + '…' + v.slice(-t) : v; };   // t2625: middle ellipsis for long ids
    const metaTxt = (m.pushed ? globalThis.SpaceHuntI18n.t("m0474")+" " : '') + globalThis.SpaceHuntI18n.t("m0475",{p0:mid(m.destination || '', 8, 5),p1:(m.networkId || ''),p2:mid(m.uuid || '', 8, 5)});
    const mt = $('ticketMeta'); mt.textContent = metaTxt; mt.title = (m.uuid ? String(m.uuid) : ''); }
  if (m.kind === 'next') $('ticketText').textContent = globalThis.SpaceHuntI18n.t("m1476",{p0:($('ticketText').textContent)});
  if (m.step === 2 && !m.login) $('ticketText').textContent = globalThis.SpaceHuntI18n.t('ticket.step2') + ' · ' + $('ticketText').textContent;   // t2805: only after a login in this same flow
  loginIntro(m);
  ticketLiveUi(false); box.style.display = 'flex'; ticketTimerOn();
  if (m.uuid) {
    clearInterval(showTicketOffer._t);
    const poll = () => netSend({ t: 'ticket-poll', uuid: m.uuid });
    poll();   // t975u: сразу, не ждать 3 с
    showTicketOffer._t = setInterval(poll, 2000);
  }
  if (showTicketOffer._openWhenReady) { showTicketOffer._openWhenReady = false; try { openXamanLink(m.deeplink || m.web); } catch (_) {} }
}
// оплата подтверждена: аккаунт-подписант и есть ворон — переносим дом, корабль и скин (капитан — био-корабль)
function adoptHome(addr, you, quiet) {
  net.me = addr; S.guest = false;
  try { localStorage.setItem('hunt.home', addr); } catch (_) {}
  const n = world.byAddr[addr];
  // t1094u: сервер уже знает ворона, а локальная карта ещё unchecked/без узла — не оставлять HOME=MAG.
  // Один soft-reload с hunt.home (sessionStorage-guard), иначе охотник спавнится у чужого дока.
  if (!n || n.type !== 'raven') {
    let once = false;
    try { once = sessionStorage.getItem('hunt.adoptReload.' + addr) === '1'; } catch (_) {}
    if (!once) {
      try { sessionStorage.setItem('hunt.adoptReload.' + addr, '1'); } catch (_) {}
      log(globalThis.SpaceHuntI18n.t("m1477",{p0:(C.short(addr))}), 'gold');
      pageNav(null, 'adopt-home');
      return;
    }
    log(globalThis.SpaceHuntI18n.t("m1478",{p0:(C.short(addr))}), 'red');
    return;
  }
  try { sessionStorage.removeItem('hunt.adoptReload.' + addr); } catch (_) {}
  net.addr = addr;
  if (HOME === n) return;
  HOME = n; applyLocalShipSkin(); highlightHome(); if (!profile.account || profile.account !== addr) profileSwitch(addr);   // t1115u: не сбрасывать имя при том же кошельке
  if (!quiet) { spawnAt(HOME); S.pin = { x: S.x, y: S.y, z: S.z }; S.vx = S.vy = S.vz = 0; }
  if (!quiet && (S.phase === 'lobby' || S.phase === 'verify')) S.hp = hull().hp;   // корпус по ворону (капитан — ×HP)
  log(globalThis.SpaceHuntI18n.t("m1479",{p0:(nm(HOME))}), 'grn');
}
// t1894: ticket «New QR» matches sign-in — 44px, next to Open in Xaman, not the tall box beside the QR.
function parkTicketRetry() {
  const btn = $('ticketQrRefresh');
  const home = $('ticketActions');
  if (btn && home && $('ticketKpay') && $('ticketKpay').contains(btn)) home.appendChild(btn);
}
function placeTicketRetry(kpayOn) {
  const btn = $('ticketQrRefresh'); if (!btn) return;
  const home = $('ticketActions') || btn.parentElement;
  parkTicketRetry();
  const row = kpayOn && $('ticketKpay') && $('ticketKpay').querySelector('.kpA');
  const dest = row || home;
  if (dest && btn.parentElement !== dest) dest.appendChild(btn);
}
function renderTicketKpay(d) {
  parkTicketRetry();
  try { window.ShevrKeyless && window.ShevrKeyless.render($('ticketKpay'), d); } catch (_) {}
  if (d) placeTicketRetry(true);
}
function qrRefreshBtn(on) { const b = $('ticketQrRefresh'); if (b) { b.style.display = on ? '' : 'none'; b.disabled = false; } }
function refreshTicketQr() {
  const b = $('ticketQrRefresh'); if (b) b.disabled = true;
  clearInterval(showTicketOffer._t);
  retryTicket();
}
$('ticketQrRefresh') && ($('ticketQrRefresh').onclick = refreshTicketQr);
// t1906: first «Open in Xaman» tap must use the current live payload, via the app deeplink on a tablet.
// A leftover href in the keyless panel (not cleared while Preparing payment) opened a previous, already resolved request.
// target=_blank also let Xaman/the browser reuse a stale sign tab. Second tap worked because the new href was then in place.
function xamanSignUrls(url) {
  const u = String(url || '');
  const id = (u.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0];
  if (id) return { https: 'https://xumm.app/sign/' + id, deep: 'xumm://xumm.app/sign/' + id, uuid: id };
  return { https: u, deep: u, uuid: null };
}
function openXamanLink(url) {
  if (!url || url === '#') return false;
  const { https, deep } = xamanSignUrls(url);
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) && Math.min(screen.width, screen.height) <= 1100);
  try {
    if (mobile) window.location.href = deep;
    else window.open(https, '_blank', 'noopener');
  } catch (_) { window.location.href = https; }
  return true;
}
function liveTicketOpenUrl() {
  const L = showTicketOffer._live, box = $('ticketBox');
  if (!L || !L.web || !box || box.style.display === 'none' || box.dataset.state !== 'offer') return '';
  if (L.session && box.dataset.session && L.session !== box.dataset.session) return '';
  return L.deeplink || L.web;
}
function onTicketXamanClick(ev) {
  const a = ev.target && ev.target.closest && ev.target.closest('#ticketWeb, #ticketDeep, #ticketKpay a');
  if (!a) return;
  ev.preventDefault();
  ev.stopPropagation();
  const url = liveTicketOpenUrl() || ((a.getAttribute('href') && a.getAttribute('href') !== '#') ? a.getAttribute('href') : '');
  if (url) { openXamanLink(url); return; }
  showTicketOffer._openWhenReady = true;
  if (!payPending) refreshTicketQr();
}
$('ticketBox') && $('ticketBox').addEventListener('click', onTicketXamanClick, true);
function retryBtn(on) { const b = $('ticketRetry'); if (b) b.style.display = on ? '' : 'none'; }
// окно для билета В ЭТУ охоту открыто, пока лобби/проверка и билета ещё нет
const entryWindowOpen = () => (S.phase === 'lobby' || S.phase === 'verify' || S.phase === 'idle' || !S.phase) && S.role !== 'hunter' && S.role !== 'pending';
// Xaman: отклонено / истекло без подписи → текст + «Оплатить снова» (новый payload, новый QR)
function showTicketCancelled(m) {
  loginIntroEnd();   // t2805: a declined / expired registration request ends the step-1 intro; the button is "Pay again" again
  if ($('ticketBox')?.style.display === 'none' || (m.uuid && m.uuid !== showTicketOffer._uuid)) return;   // старый payload, уже есть новый
  clearInterval(showTicketOffer._t); payPending = false;
  const box = $('ticketBox'); if (!box) return;
  const kind = m.kind === 'next' ? 'next' : 'ticket';
  const can = m.canRetry !== false && (kind === 'next' || entryWindowOpen());
  box.dataset.state = 'cancelled'; box.dataset.kind = kind; releaseLookForPay();
  $('ticketTitle').textContent = kind === 'next' ? globalThis.SpaceHuntI18n.t("m0470") : globalThis.SpaceHuntI18n.t("m0468");
  const declined = m.why === 'declined' || m.why === 'rejected';   // t2805: a Xaman reject / cancel is the player's own decline, never the raven text (m0482 stays for a real raven / licence failure)
  const what = declined ? globalThis.SpaceHuntI18n.t('ticket.declined') : m.why === 'expired' ? globalThis.SpaceHuntI18n.t("m0484") : globalThis.SpaceHuntI18n.t("m0168");
  $('ticketText').textContent = can
    ? (declined ? what + ' ' + globalThis.SpaceHuntI18n.t("m0491") : kind === 'next' ? globalThis.SpaceHuntI18n.t("m1482",{p0:(what)}) : globalThis.SpaceHuntI18n.t("m1483",{p0:(what)}))
    : globalThis.SpaceHuntI18n.t("m1484",{p0:(what)});
  $('ticketQr').style.display = 'none'; $('ticketQr').removeAttribute('src'); ticketQrWait(false); qrRefreshBtn(false);
  const web = $('ticketWeb'); web.href = '#'; web.textContent = globalThis.SpaceHuntI18n.t("m0489");
  $('ticketDeep').href = '#';
  $('ticketMeta').textContent = m.uuid ? globalThis.SpaceHuntI18n.t("m1485",{p0:(m.uuid)}) : '';
  retryBtn(can); ticketLiveUi(false);
  box.style.display = 'flex'; ticketTimerOn();
  log('🎟 ' + what + (can ? " "+globalThis.SpaceHuntI18n.t("m0491") : ''), 'gold');
}
// охота стартовала, а билет так и не подписан — «Оплатить снова» для ЭТОЙ сессии гаснет (зритель)
function closeRetryIfLate() {
  const box = $('ticketBox');
  if (!box || box.dataset.state !== 'cancelled' || box.dataset.kind === 'next' || box.style.display === 'none' || entryWindowOpen()) return;
  if (S.role === 'hunter' || S.role === 'pending') return hideTicket();
  retryBtn(false);
  $('ticketText').textContent = globalThis.SpaceHuntI18n.t("m0492");
}
function retryTicket() {
  if (!net.ok || ticketGated()) return;
  const box = $('ticketBox');
  const kind = box && box.dataset.kind === 'next' ? 'next' : 'ticket';
  if (kind === 'ticket' && salesClosedNow()) { showTicketSalesClosed(); return; }
  if (kind === 'ticket' && !entryWindowOpen()) {
    $('ticketText').textContent = globalThis.SpaceHuntI18n.t("m0488"); retryBtn(false); return;
  }
  // ручной повтор: autoOffer не мешает — шлём новый ticket-request сами; ключ держим, чтобы welcome не закрыл «готовим…»
  net.autoOffer = (net.session || '') + '|' + HOME.address;
  showTicketOffer._uuid = null;
  if (box) box.dataset.kind = kind;
  showTicketPending(kind === 'next' ? globalThis.SpaceHuntI18n.t("m0493") : globalThis.SpaceHuntI18n.t("m0494"));
  if (kind === 'next') $('ticketTitle').textContent = globalThis.SpaceHuntI18n.t("m0470");
  netSend({ t: 'ticket-request', kind: kind, address: AUTH && AUTH.address || null, userToken: AUTH && AUTH.userToken || null, refresh: true });   // t1841: drop cached Xaman payload, create a fresh request
  log(globalThis.SpaceHuntI18n.t("m0495"), 'gold');
}
$('ticketRetry') && ($('ticketRetry').onclick = retryTicket);
$('ticketClose') && ($('ticketClose').onclick = ticketCloseToHub); window.__ticketCloseReady = true;   // t1678u: load-screen fallback Close stands down   // t737u: было только hideTicket() — игрок оставался в доке без билета
$('ticketSpectate') && ($('ticketSpectate').onclick = ticketToSpectator);
$('ticketBuy') && ($('ticketBuy').onclick = () => { hideTicket(); if (!(S.started && !S.ended)) pickRole('hunter'); });
const payNextBtn = $('payNext');
if (payNextBtn) payNextBtn.onclick = () => {
  if (!net.ok || ticketGated()) return;
  const live = net.rules && net.rules.liveTickets;
  const entry = live && (S.phase === 'lobby' || S.phase === 'verify') && S.role !== 'hunter' && S.role !== 'pending';
  if (live) netSend({ t: 'ticket-request', kind: entry ? 'ticket' : 'next', address: AUTH && AUTH.address || null, userToken: AUTH && AUTH.userToken || null });
  else netSend({ t: 'pay-next', ticket: { stub: true } });
};

// ---------- полёт ----------
function fwd() { return { x: Math.cos(S.yaw) * Math.cos(S.pitch), y: Math.sin(-S.yaw) * Math.cos(S.pitch), z: Math.sin(S.pitch) }; }
function right() { return { x: Math.sin(S.yaw), y: Math.cos(S.yaw) }; }
function angWrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

function collidePlanets() {
  // непроницаемые планеты воронов и Eye — выталкиваем корабль на поверхность
  for (const s of solids) {
    const n = s.n, need = s.r + SHIP_PAD;
    const d = rel(n); if (d.d >= need || d.d < 1e-4) continue;
    const k = need / d.d;
    S.x = C.wrap(n.x - d.dx * k);
    S.y = C.wrap(n.y - d.dy * k);
    S.z = n.z - d.dz * k;
    const nx = -d.dx / d.d, ny = -d.dy / d.d, nz = -d.dz / d.d;   // нормаль наружу
    const vn = S.vx * nx + S.vy * ny + S.vz * nz;
    if (vn < 0) { S.vx -= vn * nx; S.vy -= vn * ny; S.vz -= vn * nz; }
    S.vx *= 0.85; S.vy *= 0.85; S.vz *= 0.85;
  }
}
function step(dt) {
  S.engT = 0;   // t1131u: визуальная тяга сопел — из фактических входов шага физики ниже (0 вне полёта/в ожидании)
  if (!S.started || S.ended) return;
  try {
    const ov = document.body.dataset.overlay, sc = document.body.dataset.screen;
    if ((ov && ['menu','ticket','login','death','result','keys','faq','profile'].includes(ov)) || (sc && sc !== 'hunt' && sc !== 'spectate')) {
      S.vx = S.vy = S.vz = 0; S.auto = null; return;
    }
  } catch (_) {}
  const exhaustFrom = { x: S.x, y: S.y, z: S.z }; // visual-only motion sample
  if (keys.has('ArrowLeft')) S.yaw += 1.6 * dt;
  if (keys.has('ArrowRight')) S.yaw -= 1.6 * dt;
  if (keys.has('ArrowUp')) S.pitch = Math.min(1.2, S.pitch + 1.2 * dt);
  if (keys.has('ArrowDown')) S.pitch = Math.max(-1.2, S.pitch - 1.2 * dt);
  if (flightPinned()) {   // лобби / проверка / ждём сервер: обзор можно, полёт — нет; корабль у родного дока
    if (!S.pin) { spawnAt(HOME); S.pin = { x: S.x, y: S.y, z: S.z }; }
    S.x = S.pin.x; S.y = S.pin.y; S.z = S.pin.z; S.vx = S.vy = S.vz = 0; S.auto = null;
    try { applyTouchLook(dt); } catch (_) {}   // t1072u: LOOK/GYRO стики в ожидании старта
    if ((keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD') || touchThrusting()) && !(S.pinNote > tt)) {
      S.pinNote = tt + 6; showFlash(S.phase === 'verify' ? globalThis.SpaceHuntI18n.t("m0496") : (S.phase === 'hunt' || S.phase === 'extract') ? globalThis.SpaceHuntI18n.t("hunt.connecting") : globalThis.SpaceHuntI18n.t("m0497"));   // t2370: the hunt has started, the leader welcome is still on its way: not the lobby text
    }
    return;
  }
  applyTouchLook(dt);
  let th = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  let boost = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchBoosting();
  if (touchBusy()) {   // t1015u: левый стик
    const dead = 0.12;
    if (Math.abs(touchPad.moveY) > dead) th = touchPad.moveY;
    // st ниже
  }
  if (S.auto) {   // автопилот: доворот и тяга, торможение у цели
    const r = rel(S.auto.treasure && S.auto.treasure.coins > 0 ? lootPt(S.auto) : S.auto), want = Math.atan2(-r.dy, r.dx), wp = Math.atan2(r.dz, Math.hypot(r.dx, r.dy));
    S.yaw += angWrap(want - S.yaw) * Math.min(1, 3 * dt); S.pitch += (wp - S.pitch) * Math.min(1, 3 * dt);
    const homeBound = S.auto === HOME;   // t1566u: home run stops at the outer edge of the dock safety zone, not at the dock body
    const remain = homeBound ? r.d - R_SAFE : r.d;
    const stop = homeBound ? 0 : Math.min(R_SHOP * 0.55, 140);
    const spdNow = Math.hypot(S.vx, S.vy, S.vz);
    if (homeBound) {
      if (remain <= 0) { th = 0; boost = false; S.vx *= 0.8; S.vy *= 0.8; S.vz *= 0.8; }
      else if (remain <= spdNow / 1.1 + 24) { th = 0; boost = false; }
      else { th = 1; boost = remain > 400; }
      if (remain <= 24 && Math.hypot(S.vx, S.vy, S.vz) < 3) { log(globalThis.SpaceHuntI18n.t("m1486",{p0:(nm(S.auto))}), 'dim'); S.vx = S.vy = S.vz = 0; S.auto = null; }
    } else if (remain > stop) { th = 1; boost = remain > 400; }
    else { S.vx *= 0.8; S.vy *= 0.8; S.vz *= 0.8; if (Math.hypot(S.vx, S.vy, S.vz) < 3) { log(globalThis.SpaceHuntI18n.t("m1486",{p0:(nm(S.auto))}), 'dim'); S.auto = null; } }
    if (th === 1 && (keys.has('KeyS') || keys.has('KeyX') || (touchBusy() && touchPad.moveY < -0.4))) S.auto = null;
  }
  const spd = (S.role === 'spectator' || (S.dead && net.ok)) ? (C.SPECTATOR_SPEED || 9) : 1;
  const f = fwd(), rt = right(), acc = (boost ? 600 : 280) * spd * (spd === 1 ? nftSpeedMult() : 1);   // cruise/turbo x2 under L=48000; NFT-корпус: ×speedMult
  let st = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0); const up = 0;   // подъём/спуск клавишами убраны (капитан t694u)
  if (touchBusy() && !gyroMoveLane() && Math.abs(touchPad.moveX) > 0.12) st = touchPad.moveX;   // t1395u: GYRO on → no stick strafe
  let ax = (f.x * th + rt.x * st) * acc, ay = (f.y * th + rt.y * st) * acc, az = (f.z * th + up) * acc;
  const over = Math.abs(S.z) - C.Z_SOFT; if (over > 0) az -= Math.sign(S.z) * over * 3;
  S.vx += ax * dt; S.vy += ay * dt; S.vz += az * dt;
  const damp = Math.exp(-1.1 * dt); S.vx *= damp; S.vy *= damp; S.vz *= damp;
  const nx = S.x + S.vx * dt, ny = S.y + S.vy * dt; S.z += S.vz * dt;
  const wx = C.wrap(nx), wy = C.wrap(ny), sx = wx - nx, sy = wy - ny;
  if (sx || sy) { S.wraps++; camPos.x += sx; camPos.z += sy; }   // t1563u: wrap remains; no sector-boundary flash
  S.x = wx; S.y = wy;
  collidePlanets();
  touchFireTick();   // t1562u: fire after this frame's pose, so boost shots start at the rendered muzzle
  const exhaustSpeed = dt > 0 ? Math.hypot(C.wdelta(exhaustFrom.x, S.x), C.wdelta(exhaustFrom.y, S.y), S.z - exhaustFrom.z) / dt : 0;
  S.engT = NFT.motionEngineTarget(!S.dead && S.role === 'hunter' && (S.phase === 'hunt' || S.phase === 'extract'), exhaustSpeed, boost && !!(th || st));
}

// ---------- HUD, подписи, карта ----------
const TYPES = ['eye', 'raven', 'protocol', 'trusted', 'softflag', 'blacklist', 'unchecked'];
const hex = c => '#' + c.toString(16).padStart(6, '0');
$('legend').innerHTML = TYPES.map(t => `<div><span class="sw" style="background:${hex(C.COLORS[t])}"></span>${globalThis.SpaceHuntI18n.localizeText(C.TYPE_RU[t])} (${world.nodes.filter(n => n.type === t).length})</div>`).join('') +
  "<div><span class=\"sw\" style=\"background:#ffd34d\"></span>"+(globalThis.SpaceHuntI18n.ht("m0500")+" ")+"<span class=\"sw\" style=\"background:#ff3344\"></span>"+(globalThis.SpaceHuntI18n.ht("m0501"))+"</div>";
const mapC = $('map'), mctx = mapC.getContext('2d');
function drawMap() {
  const W = mapC.width, k = W / L; mctx.fillStyle = '#000'; mctx.fillRect(0, 0, W, W);
  const Rt = RADAR_TREASURE_RANGE(), lootSeen = n => n.treasure && n.treasure.coins > 0 && rel(n).d <= Rt;   // туман: клад виден только в радиусе радара
  for (const n of world.nodes) { mctx.fillStyle = lootSeen(n) ? '#ffd34d' : n.type === 'blacklist' ? '#1a0a08' : hex(n.color); const s = n.type === 'eye' ? 4 : n.type === 'raven' ? 2.5 : n.type === 'blacklist' ? 2.2 : 1.3; mctx.globalAlpha = n.type === 'unchecked' && !lootSeen(n) ? 0.5 : 1; { const q = lootSeen(n) ? navPt(n) : n; mctx.fillRect(C.wrap(q.x) * k - s / 2, C.wrap(q.y) * k - s / 2, s, s); } if (n.type === 'blacklist') { mctx.strokeStyle = '#ff6a22'; mctx.globalAlpha = 0.7; mctx.lineWidth = 1; mctx.beginPath(); mctx.arc(n.x * k, n.y * k, s, 0, 7); mctx.stroke(); } }
  mctx.globalAlpha = 1; mctx.strokeStyle = '#3bf0ae'; mctx.beginPath(); mctx.arc(HOME.x * k, HOME.y * k, Math.max(3, R_SHOP * k), 0, 7); mctx.stroke();
  mctx.strokeStyle = '#fff'; mctx.beginPath(); mctx.arc(world.eye.x * k, world.eye.y * k, Math.max(3, R_SHOP * k), 0, 7); mctx.stroke();
  mctx.setLineDash([3, 3]); mctx.strokeStyle = 'rgba(59,240,174,.6)';
  for (const d of [HOME, world.eye]) { mctx.beginPath(); mctx.arc(d.x * k, d.y * k, R_SAFE * k, 0, 7); mctx.stroke(); }
  mctx.setLineDash([]);
  if (S.target) { mctx.strokeStyle = '#ffd75a'; { const q = navPt(S.target); mctx.strokeRect(C.wrap(q.x) * k - 4, C.wrap(q.y) * k - 4, 8, 8); } }
  for (const p of peers.values()) if (p.alive && p.seen && peerRel(p).d <= R_GUARD_DRAW) { mctx.fillStyle = RADAR_PEER_COLOR; mctx.fillRect(p.x * k - 2.5, p.y * k - 2.5, 5, 5); }
  // охранники на миникарте постоянно: живые в chase + орбиты ещё не прорисованных
  mctx.fillStyle = '#ff3344'; mctx.globalAlpha = 1;
  for (const e of chase.values()) for (const g of e.guards) {
    if (!guardSeen(e, guardRel(e, g).d)) continue;   // t839u: туман клада
    const gx = C.wrap(e.n.x + g.ox) * k, gy = C.wrap(e.n.y + g.oy) * k;
    mctx.beginPath(); mctx.arc(gx, gy, e.active ? 2.6 : 2.0, 0, 7); mctx.fill();
  }
  for (const n of world.treasures) {
    const tr = n.treasure; if (!tr || tr.coins <= 0 || tr.guards <= 0 || chase.has(n.address) || !lootSeen(n)) continue;   // орбиты стражей выдают клад — тот же туман
    const cnt = tr.guards;
    for (let i = 0; i < cnt; i++) {
      const sl = slotOf(n, i, cnt);
      mctx.beginPath(); mctx.arc(C.wrap(n.x + sl.x) * k, C.wrap(n.y + sl.y) * k, 1.8, 0, 7); mctx.fill();
    }
  }
  const f = fwd(); mctx.fillStyle = '#6cf'; mctx.beginPath(); mctx.arc(S.x * k, S.y * k, 3, 0, 7); mctx.fill();
  mctx.strokeStyle = '#6cf'; mctx.beginPath(); mctx.moveTo(S.x * k, S.y * k); mctx.lineTo(S.x * k + f.x * 10, S.y * k + f.y * 10); mctx.stroke();
}
// ---------- путевой радар (авиагоризонт) под миникартой ----------
// Показывает объекты на пути корабля: только в конусе обзора камеры (FOV) и не дальше дальности прорисовки (camera.far).
// Ось X — влево/вправо от курса fwd(), ось Y — выше/ниже курса (pitch). Клад пульсирует кольцом — видно, вверху он или внизу.
const radC = $('radar'), rctx = radC ? radC.getContext('2d') : null;
const RADAR_RANGE = () => camera.far * 0.98;                    // = дальность прорисовки (пиры/стражи)
const RADAR_TREASURE_RANGE_U = LOOT_FOG_U;                           // клад на радаре и миникарте — фикс. 10 000 (капитан t823, баланс 40 воронов)
const RADAR_TREASURE_RANGE = () => RADAR_TREASURE_RANGE_U;
const RADAR_PEER_COLOR = '#f4fbff';                              // t1424u: other hunters — ice-white squares (guards stay red circles)
const RADAR_VFOV = () => camera.fov * Math.PI / 180;             // вертикальный FOV камеры
const RADAR_HFOV = () => 2 * Math.atan(Math.tan(RADAR_VFOV() / 2) * camera.aspect);
const RADAR_PULSE = 1.4;                                         // период пульса клада, с
// t854u: сонар как у подлодки — раз в 10 с волна от центра на ~2 с и эхо-луч к ближайшему кладу (только охота, игрок-охотник).
// Направление — подсказка вне тумана тоже (точки кладов на радаре — по-прежнему только ≤ LOOT_FOG_U).
const SONAR_EVERY = 10, SONAR_DUR = 2;
let sonarT0 = null;
function drawSonar(cx, cyy, RR, X, Y, inCone) {
  const live = S.started && !S.ended && !S.dead && S.role === 'hunter' && (S.phase === 'hunt' || (!S.phase && !net.ok));
  if (!live) { sonarT0 = null; return; }
  const now = performance.now() / 1000;
  if (sonarT0 == null) sonarT0 = now - SONAR_EVERY + 1.5;   // первый пинг через ~1.5 с после старта
  const ph = (now - sonarT0) % SONAR_EVERY; if (ph > SONAR_DUR) return;
  const p = ph / SONAR_DUR, env = Math.sin(Math.PI * Math.min(1, p * 1.15));   // плавно появляется и гаснет
  // волна-кольцо(а) от центра
  for (const lag of [0, 0.22]) { const q = p - lag; if (q <= 0 || q >= 1) continue;
    rctx.strokeStyle = `rgba(120,255,210,${(1 - q) * 0.55})`; rctx.lineWidth = 2 - q; rctx.beginPath(); rctx.arc(cx, cyy, q * RR, 0, 7); rctx.stroke(); }
  // ближайший клад с монетами (любая дальность)
  let best = null;
  for (const n of world.treasures) { const tr = n.treasure; if (!tr || tr.coins <= 0) continue; const r = rel(navPt(n)); if (!best || r.d < best.d) best = { n, d: r.d, r }; }
  if (!best) return;
  if (best.d > RADAR_TREASURE_RANGE_U && typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isActive()) return;   // t3052: beyond the fog in the persistent sector the hot/cold sonar (drawRadar) owns the hint
  const L = shipLocal(best.r.dx, best.r.dy, best.r.dz);
  let ang; if (inCone(L)) ang = Math.atan2(Y(L.v) - cyy, X(L.h) - cx); else ang = Math.atan2(-L.c, L.b);
  if (!isFinite(ang)) return;
  // эхо-луч: мягкий клин из центра по направлению к кладу
  const half = 0.2, g = rctx.createRadialGradient(cx, cyy, 4, cx, cyy, RR);
  g.addColorStop(0, `rgba(255,215,90,${0.05 * env})`); g.addColorStop(0.7, `rgba(255,215,90,${0.22 * env})`); g.addColorStop(1, `rgba(255,215,90,${0.04 * env})`);
  rctx.fillStyle = g; rctx.beginPath(); rctx.moveTo(cx, cyy); rctx.arc(cx, cyy, RR, ang - half, ang + half); rctx.closePath(); rctx.fill();
  rctx.strokeStyle = `rgba(255,225,120,${0.75 * env})`; rctx.lineWidth = 1.4; rctx.beginPath(); rctx.moveTo(cx, cyy); rctx.lineTo(cx + Math.cos(ang) * RR, cyy + Math.sin(ang) * RR); rctx.stroke();
  // эхо-отметка: вспыхивает, когда волна доходит до края
  const er = RR * 0.8, hitP = 0.8;
  if (p >= hitP - 0.05) { const k = Math.max(0, 1 - (p - hitP) / (1 - hitP + 0.05)), ex = cx + Math.cos(ang) * er, ey = cyy + Math.sin(ang) * er;
    rctx.shadowColor = '#ffd75a'; rctx.shadowBlur = 12 * k; rctx.fillStyle = `rgba(255,215,90,${0.95 * k})`; rctx.beginPath(); rctx.arc(ex, ey, 3.5 + (1 - k) * 2, 0, 7); rctx.fill();
    rctx.shadowBlur = 0; rctx.strokeStyle = `rgba(255,215,90,${0.6 * k})`; rctx.lineWidth = 1; rctx.beginPath(); rctx.arc(ex, ey, 6 + (1 - k) * 10, 0, 7); rctx.stroke(); }
}
// локальные координаты корабля: a — вперёд, b — вправо, c — вверх по курсу
function shipLocal(dx, dy, dz) {
  const cy = Math.cos(S.yaw), sy = Math.sin(S.yaw), cp = Math.cos(S.pitch), sp = Math.sin(S.pitch);
  const a = dx * cy * cp - dy * sy * cp + dz * sp;               // · fwd()
  const b = dx * sy + dy * cy;                                   // · right()
  const c = -dx * cy * sp + dy * sy * sp + dz * cp;              // · up
  return { a, b, c, h: Math.atan2(b, a), v: Math.atan2(c, Math.hypot(a, b)) };
}

// t1424u: teal radar sweep (variant A, 3.5 s). Baked wedge sprite; blips flash then hold a floor so contacts stay readable. Hidden when the player prefers reduced motion.
const RADAR_SWEEP_PERIOD = 3.5, RADAR_SWEEP_TRAIL = 58 * Math.PI / 180, RADAR_SWEEP_FLOOR = 0.46;
let radarSweepSprite = null, radarSweepReduce = false;
function radarSweepPrefersReduce() {
  try { return !!(globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
}
radarSweepReduce = radarSweepPrefersReduce();
try {
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  if (mq && mq.addEventListener) mq.addEventListener('change', ev => { radarSweepReduce = ev.matches; });
  else if (mq && mq.addListener) mq.addListener(ev => { radarSweepReduce = ev.matches; });
} catch (_) {}
function makeRadarSweepSprite() {
  if (radarSweepSprite) return radarSweepSprite;
  const size = 256, c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d'), cx = size / 2, cy = size / 2, R = size / 2 - 1;
  ctx.filter = 'blur(3px)';
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps, k = (1 - t0) * (1 - t0);
    ctx.fillStyle = 'rgba(0,196,232,' + (0.36 * k).toFixed(3) + ')';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R - 2, -RADAR_SWEEP_TRAIL * t1, -RADAR_SWEEP_TRAIL * t0); ctx.closePath(); ctx.fill();
  }
  ctx.filter = 'none';
  ctx.strokeStyle = 'rgba(0,196,232,0.55)'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(cx + 6, cy); ctx.lineTo(cx + R - 1, cy); ctx.stroke();
  ctx.strokeStyle = 'rgba(210,255,250,0.96)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + R - 1, cy); ctx.stroke();
  radarSweepSprite = c; return c;
}
function radarSweepAlpha(blipAng, sweepAng) {
  let d = sweepAng - blipAng;
  while (d < 0) d += Math.PI * 2;
  while (d >= Math.PI * 2) d -= Math.PI * 2;
  const age = d / (Math.PI * 2) * RADAR_SWEEP_PERIOD;
  const flash = age < 0.08 ? (1 - age / 0.08) * 0.35 : 0;
  const fade = Math.exp(-age / 0.32);
  return Math.min(1, RADAR_SWEEP_FLOOR + (1 - RADAR_SWEEP_FLOOR) * fade + flash);
}
function paintRadarLegendIcon(draw, w, h) {
  const c = document.createElement('canvas');
  c.width = w * 2; c.height = h * 2; c.className = 'rlIco';
  const ctx = c.getContext('2d'); ctx.scale(2, 2); draw(ctx, w, h); return c;
}
function initRadarLegend() {
  const el = $('radarLegend'); if (!el || el.dataset.ready === '1') return;
  el.replaceChildren();
  const title = document.createElement('div'); title.className = 'rlTitle'; title.textContent = 'Radar'; el.appendChild(title);
  const heading = (ctx, w, h) => { const cx = w / 2, cy = h / 2 + 1; ctx.strokeStyle = '#66ccff'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 9, cy); ctx.lineTo(cx - 2.5, cy); ctx.moveTo(cx + 2.5, cy); ctx.lineTo(cx + 9, cy); ctx.moveTo(cx, cy - 2.5); ctx.lineTo(cx, cy - 8); ctx.stroke(); };
  const treasure = (ctx, w, h) => { const cx = w / 2, cy = h / 2; ctx.strokeStyle = 'rgba(255,215,90,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.stroke(); ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, 7); ctx.fill(); };
  const chevron = (ctx, w, h) => { const cx = w / 2, cy = h / 2; ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.9); ctx.fillStyle = 'rgba(255,215,90,.95)'; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -5); ctx.lineTo(-1, 0); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill(); ctx.restore(); };
  const target = (ctx, w, h) => { const cx = w / 2, cy = h / 2; ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, 7); ctx.fill(); ctx.strokeStyle = '#ffd75a'; ctx.lineWidth = 1; ctx.strokeRect(cx - 6, cy - 6, 12, 12); };
  const hunter = (ctx, w, h) => { const cx = w / 2, cy = h / 2, s = 4.2; ctx.shadowColor = RADAR_PEER_COLOR; ctx.shadowBlur = 6; ctx.fillStyle = RADAR_PEER_COLOR; ctx.fillRect(cx - s, cy - s, s * 2, s * 2); ctx.shadowBlur = 0; };
  const guards = (ctx, w, h) => { ctx.fillStyle = 'rgba(255,51,68,.55)'; ctx.beginPath(); ctx.arc(7, h / 2, 3.3, 0, 7); ctx.fill(); ctx.shadowColor = '#ff3344'; ctx.shadowBlur = 6; ctx.fillStyle = '#ff3344'; ctx.beginPath(); ctx.arc(15.5, h / 2, 3.6, 0, 7); ctx.fill(); ctx.shadowBlur = 0; };
  const rows = [
    { draw: heading, name: 'You', hint: 'your heading' },
    { draw: treasure, name: 'Treasure', hint: 'loot in view' },
    { draw: chevron, name: 'Off view', hint: 'treasure outside the cone' },
    { draw: target, name: 'Target', hint: 'locked treasure' },
    { draw: hunter, name: 'Hunter', hint: 'other player' },
    { draw: guards, name: 'Guard', hint: 'idle / combat' }
  ];
  for (const row of rows) {
    const r = document.createElement('div'); r.className = 'rlRow';
    r.appendChild(paintRadarLegendIcon(row.draw, 22, 18));
    const t = document.createElement('div'); t.className = 'rlTxt';
    const n = document.createElement('span'); n.className = 'rlName'; n.textContent = row.name;
    const h = document.createElement('span'); h.className = 'rlHint'; h.textContent = row.hint;
    t.appendChild(n); t.appendChild(h); r.appendChild(t); el.appendChild(r);
  }
  el.dataset.ready = '1';
}
// t3052: hot/cold sonar for persistent treasure beyond LOOT_FOG_U (captain 21.12): >25k 7.0 s / 3.0 s, 15-25k 4.5 s / 3.0 s, 10-15k 2.5 s / 1.8 s (period / visible)
function psSonarCadence(d) { return d > 25000 ? { period: 7, vis: 3 } : d > 15000 ? { period: 4.5, vis: 3 } : { period: 2.5, vis: 1.8 }; }
let psSonarBand = null, psSonarStart = 0;
function psSonarT0(sc) { if (psSonarBand !== sc.period) { psSonarBand = sc.period; psSonarStart = performance.now() / 1000; } return psSonarStart; }   // a new band starts with a pulse
function drawRadar() {
  if (!rctx) return;
  const W = radC.width, cx = W / 2, cyy = W / 2, RR = W / 2 - 2, RI = RR - 4, t = performance.now() / 1000;
  const hh = RADAR_HFOV() / 2, vh = RADAR_VFOV() / 2, R = RADAR_RANGE(), Rt = RADAR_TREASURE_RANGE();
  // круглый экран: эллипс FOV (±hh по горизонтали, ±vh по вертикали) вписан в круг радиуса RI
  const kx = RI / hh, ky = RI / vh;
  const X = h => cx + h * kx, Y = v => cyy - v * ky;
  rctx.clearRect(0, 0, W, W);
  rctx.save(); rctx.beginPath(); rctx.arc(cx, cyy, RR, 0, Math.PI * 2); rctx.clip();
  rctx.fillStyle = '#02060c'; rctx.fillRect(0, 0, W, W);
  // авиагоризонт: горизонт сектора + лестница тангажа (без цифр)
  const hy = Y(-S.pitch), hc = Math.max(0, Math.min(W, hy));
  rctx.fillStyle = 'rgba(40,90,160,.12)'; rctx.fillRect(0, 0, W, hc);
  rctx.fillStyle = 'rgba(120,80,30,.12)'; rctx.fillRect(0, hc, W, W);
  rctx.strokeStyle = 'rgba(59,240,174,.55)'; rctx.lineWidth = 1; rctx.beginPath(); rctx.moveTo(0, hy); rctx.lineTo(W, hy); rctx.stroke();
  rctx.strokeStyle = 'rgba(59,240,174,.18)';
  for (const deg of [-30, -15, 15, 30]) { const y = Y(deg * Math.PI / 180 - S.pitch), w = Math.abs(deg) === 30 ? 26 : 16;
    rctx.beginPath(); rctx.moveTo(cx - w, y); rctx.lineTo(cx + w, y); rctx.stroke(); }
  // кольца дальности-обзора (визуально)
  rctx.strokeStyle = 'rgba(59,240,174,.10)'; rctx.beginPath(); rctx.arc(cx, cyy, RI * 0.5, 0, 7); rctx.stroke();
  // t1424u: rotating teal sweep under the blips, over the glass. Heading cross stays full brightness.
  let sweepAng = null;
  if (!radarSweepReduce) {
    sweepAng = (t / RADAR_SWEEP_PERIOD) * Math.PI * 2;
    const sprite = makeRadarSweepSprite();
    rctx.save(); rctx.translate(cx, cyy); rctx.rotate(sweepAng);
    rctx.drawImage(sprite, -RR, -RR, RR * 2, RR * 2);
    rctx.restore();
  }
  const alphaAt = (x, y) => sweepAng == null ? 1 : radarSweepAlpha(Math.atan2(y - cyy, x - cx), sweepAng);
  // перекрестье курса (нос корабля)
  rctx.strokeStyle = '#6cf'; rctx.lineWidth = 1.2; rctx.beginPath();
  rctx.moveTo(cx - 12, cyy); rctx.lineTo(cx - 4, cyy); rctx.moveTo(cx + 4, cyy); rctx.lineTo(cx + 12, cyy); rctx.moveTo(cx, cyy - 4); rctx.lineTo(cx, cyy - 9); rctx.stroke();
  const inCone = L => L.a > 0 && (L.h / hh) ** 2 + (L.v / vh) ** 2 <= 1;
  const sz = d => 1.6 + 3.2 * (1 - Math.min(1, d / R));          // ближе — крупнее
  // пиры (другие вороны)
  for (const p of peers.values()) { if (!p.alive || !p.seen) continue; const r = peerRel(p); if (r.d > R || r.d > R_GUARD_DRAW) continue; const L = shipLocal(r.dx, r.dy, r.dz); if (!inCone(L)) continue;
    const x = X(L.h), y = Y(L.v), s = sz(r.d) + 0.6, a = alphaAt(x, y); rctx.globalAlpha = a; rctx.shadowColor = RADAR_PEER_COLOR; rctx.shadowBlur = 8 * (0.6 + 0.4 * a); rctx.fillStyle = RADAR_PEER_COLOR; rctx.fillRect(x - s, y - s, s * 2, s * 2); }
  rctx.shadowBlur = 0; rctx.globalAlpha = 1;
  // стражи (погоня — ярче)
  for (const e of chase.values()) for (const g of e.guards) { const r = guardRel(e, g); if (r.d > R || !guardSeen(e, r.d)) continue; const L = shipLocal(r.dx, r.dy, r.dz); if (!inCone(L)) continue;
    const x = X(L.h), y = Y(L.v), a = alphaAt(x, y); rctx.globalAlpha = a; rctx.shadowColor = '#ff3344'; rctx.shadowBlur = (e.active ? 10 : 4) * (0.6 + 0.4 * a);
    rctx.fillStyle = e.active ? '#ff3344' : 'rgba(255,51,68,.55)'; rctx.beginPath(); rctx.arc(x, y, sz(r.d) * 0.8, 0, 7); rctx.fill(); }
  rctx.shadowBlur = 0; rctx.globalAlpha = 1;
  // клады: в конусе — золотая точка + пульс; вне конуса (но в дальности) — шеврон у края круга
  let best = null;
  let far = null; const psFar = typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isActive();   // t3052: the persistent node spawns treasure 30-35k from every ship (beyond the 10k radar fog): hot/cold sonar to the nearest one
  for (const n of world.treasures) { const tr = n.treasure; if (!tr || tr.coins <= 0) continue; const r = rel(navPt(n)); if (r.d > Rt) { if (psFar && (!far || r.d < far.r.d)) far = { n, r }; continue; }
    const L = shipLocal(r.dx, r.dy, r.dz), on = inCone(L);
    if (!best || r.d < best.r.d) best = { n, r, L, on };
    if (on) { const x = X(L.h), y = Y(L.v), s = sz(r.d) + 0.8, ph = ((t + (C.fnv1a(n.address) % 97) / 97 * 0.3) % RADAR_PULSE) / RADAR_PULSE, a = alphaAt(x, y);
      rctx.globalAlpha = a; rctx.strokeStyle = `rgba(255,215,90,${(1 - ph) * 0.9})`; rctx.lineWidth = 1.5; rctx.beginPath(); rctx.arc(x, y, s + ph * 14, 0, 7); rctx.stroke();
      rctx.fillStyle = '#ffd34d'; rctx.beginPath(); rctx.arc(x, y, s, 0, 7); rctx.fill();
      if (n === S.target) { rctx.strokeStyle = '#ffd75a'; rctx.lineWidth = 1; rctx.strokeRect(x - s - 3, y - s - 3, 2 * s + 6, 2 * s + 6); } rctx.globalAlpha = 1; }
  }
  if (!best && far) {   // t3052: hot/cold sonar beyond the fog (no dot, no permanent chevron): ring wave + chevron, faster when closer
    const sc = psSonarCadence(far.r.d), ph = (t - psSonarT0(sc)) % sc.period;
    if (ph <= sc.vis) { const q = ph / sc.vis;
      for (const lag of [0, 0.25]) { const k = q - lag; if (k <= 0 || k >= 1) continue; rctx.strokeStyle = 'rgba(255,215,90,' + ((1 - k) * 0.9) + ')'; rctx.lineWidth = 2.5 - k; rctx.beginPath(); rctx.arc(cx, cyy, k * RR, 0, 7); rctx.stroke(); }
      best = { n: far.n, r: far.r, L: shipLocal(far.r.dx, far.r.dy, far.r.dz), on: false, sonar: true }; }
  }
  if (best && !best.on) {   // ближайший клад вне конуса — мигающий шеврон по направлению
    const L = best.L, ang = Math.atan2(-L.c, L.b), m = RR - 9;
    const x = cx + Math.cos(ang) * m, y = cyy + Math.sin(ang) * m, aPulse = best.sonar ? 1 : 0.45 + 0.55 * Math.abs(Math.sin(t * Math.PI * 2 / RADAR_PULSE)), a = best.sonar ? 1 : aPulse * (sweepAng == null ? 1 : 0.65 + 0.35 * alphaAt(x, y));
    rctx.save(); rctx.translate(x, y); rctx.rotate(ang); rctx.fillStyle = `rgba(255,215,90,${a})`;
    rctx.beginPath(); rctx.moveTo(6, 0); rctx.lineTo(-4, -5); rctx.lineTo(-1, 0); rctx.lineTo(-4, 5); rctx.closePath(); rctx.fill(); rctx.restore();
  }
  try { drawSonar(cx, cyy, RR, X, Y, inCone); } catch (_) {}   // t854u
  rctx.restore();
  // ободок — ярче, чтобы круг читался на тёмном космосе
  rctx.strokeStyle = 'rgba(120,255,210,.95)'; rctx.lineWidth = 2.5; rctx.beginPath(); rctx.arc(cx, cyy, RR - 0.5, 0, 7); rctx.stroke();
  rctx.strokeStyle = 'rgba(59,240,174,.55)'; rctx.lineWidth = 1; rctx.beginPath(); rctx.arc(cx, cyy, RR - 3.5, 0, 7); rctx.stroke();
}
initRadarLegend();
// цель без мыши: ближайший клад с монетами в пределах 2×R_HIT (пока игрок не закрепил цель Tab/H/O)
// t1228u: H pins target=HOME together with the autopilot. Any end of that autopilot (X/S, manual steer, touch, boost,
// arrival, death, respawn, correction, reconnect) only nulls S.auto — release the HOME pin with it, so the
// «ДОМ · N м» marker does not stay forever. A Tab pick of a treasure clears tgtHome and is kept as before.
// Called every HUD frame, also when not started / ended (death, session end), not only from autoTarget.
function releaseHomePin() { if (S.tgtHome && S.auto !== HOME) { S.tgtHome = false; if (S.target === HOME) { S.tgtManual = false; S.target = null; const e = $('tgt'); if (e) { e.dataset.k = ''; e.innerHTML = globalThis.SpaceHuntI18n.t("m0263"); } } } }   // side panel back to its default text (as on spawn)
function autoTarget() {
  releaseHomePin();
  if (S.tgtManual) return; let best = null;
  for (const n of world.treasures) if (n.treasure.coins > 0) { const d = rel(n).d; if (d <= R_HIT * 2 && (!best || d < best.d)) best = { n, d }; }
  S.target = best ? best.n : null;
}
// t849u: таймер сессии — стеклянная пилюля сверху по центру (мок t848). В секторе — часы сервера (welcome/phase/clock),
// в хабе/лобби — /api/hunt-room (опрос раз в 5 с). Охота: «ДО КОНЦА»; до старта: «ДО СТАРТА»; хаб при живой охоте: «ИДЁТ ОХОТА»; пусто: «СЕКТОР СВОБОДЕН».
const fmtClk = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function clockModel() {
  if (typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isEnabled()) {
    if (PS_MODE.isActive() && !S.ended && PS_CLIENT && PS_CLIENT.state.you) {   // t3048: after the local exit the seat timer is not shown over the results menu (ps-state may still arrive until ps-exit)
      const you = PS_CLIENT.state.you, text = PS_CLIENT.timerText(you), ex = you.state === 'extract';
      const playMs = (PS_CLIENT.state.timers && PS_CLIENT.state.timers.playMs) || C.HUNT_MS;
      const extMs = (PS_CLIENT.state.timers && PS_CLIENT.state.timers.extractMs) || C.EXTRACT_MS;
      const ms = Math.max(0, you.leftMs || 0);
      return { lb: ex ? 'EXTRACT' : globalThis.SpaceHuntI18n.t("m0504"), ms, cls: 'live ' + (ex || you.warn ? 'red' : ''), frac: ms / (ex ? extMs : playMs), psText: (you.warn ? '⚠ ' : '') + text.replace('EXTRACT ', '') };
    }
    const row = S.started && !S.ended ? psMyRow() : null;   // t3051: seated (node lists my row) but no ps-welcome yet: honest «Connecting…» with the node's own time left
    if (row) { const ms = Math.max(0, Number(row.leftMs) || 0); return { lb: globalThis.SpaceHuntI18n.t('ps.connecting'), ms, cls: 'live', frac: ms / C.HUNT_MS, psText: fmtClk(ms) }; }
    return null;   // persistent mode in lobby/hub: no legacy LOBBY/VERIFY countdown chip
  }
  const R = net.rules || {}, huntMs = R.huntMs || C.HUNT_MS, ext = R.extractMs != null ? R.extractMs : C.EXTRACT_MS, lob = R.lobbyMs != null ? R.lobbyMs : C.LOBBY_MS, ver = R.verifyMs != null ? R.verifyMs : C.VERIFY_MS;
  const tone = (left, ph) => ph === 'extract' ? 'red' : left <= C.CLOCK_WARN_5_MS ? 'gold' : '';
  const I = globalThis.SpaceHuntI18n;
  if (flowOn()) {   // t2714u: one source - FLOW.clockView() (deadline - serverNow), same numbers in hub, lobby, HUD and pause
    if (document.body.classList.contains('loading') && !(S.started && !S.ended)) return null;
    const v = FLOW.clockView(), inHunt = S.started && !S.ended;
    if (v.kind === 'start') return { lb: I.t("m0503"), ms: v.ms, cls: 'wait', frac: v.ms / lob };
    if (v.kind === 'closed') return { lb: I.t("ticket.paymentsClosed"), ms: v.start != null ? v.start : v.ms, cls: 'wait red', frac: ver > 0 ? v.ms / ver : 0 };
    if (v.kind === 'launch') return { lb: I.t('hunt.wait.launch'), ms: 0, cls: 'wait red', frac: 0 };   // t2721u
    if (v.kind === 'end') { const ms = v.sub === 'extract' ? v.ms : huntShownMs(v.ms), lb = inHunt ? I.t("m0504") : (v.sid ? I.t("hunt.inProgressN", { p0: v.sid }) : I.t("m0505")); return { lb, ms, cls: 'live ' + tone(v.ms, v.sub || 'hunt'), frac: v.ms / huntMs }; }
    return null;   // SALE / END / CLOSED: no countdown chip (the ticket card says why)
  }
  if (S.started && !S.ended) {
    const left = clockLeftMs();
    const spect = S.role === 'spectator' || (typeof ROLE !== 'undefined' && ROLE === 'spectator');
    if (S.clock && S.clock.wait && (S.phase === 'lobby' || S.phase === 'verify')) return null;
    if (S.phase === 'idle' || !S.phase) return spect ? null : { lb: I.t("m0502"), ms: 0, cls: 'wait idle', idle: true, frac: 0 };
    if (left == null) return null;
    if (S.phase === 'lobby') return { lb: I.t("m0503"), ms: left, cls: 'wait', frac: left / lob };
    if (S.phase === 'verify') return { lb: I.t("ticket.paymentsClosed"), ms: left, cls: 'wait red', frac: left / ver };
    if (S.phase === 'hunt') return { lb: I.t("m0504"), ms: left, cls: 'live ' + tone(left, 'hunt'), frac: left / huntMs };
    if (S.phase === 'extract') return { lb: I.t("m0504"), ms: left, cls: 'live red', frac: left / ext };
  }
  return null;
}
function renderSessionClock() {
  const el = $('sessionClock'); if (!el) return;
  const mm = $('mainMenu'), m = (($('authBox') && $('authBox').style.display === 'flex') || (mm && mm.style.display === 'flex')) ? null : clockModel(), disp = m ? 'flex' : 'none';   // t3052: no timer chip over the main menu (it covered the «game lives on its own» panel)
  if (el.style.display !== disp) el.style.display = disp;
  if (!m) return;
  const cls = m.cls.trim();
  if (el.className !== cls) el.className = cls;
  const t = m.idle ? (m.ms > 0 ? globalThis.SpaceHuntI18n.t("m1487",{p0:(fmtClk(m.ms))}) : '·') : fmtClk(m.ms), a = $('sessionClockLabel'), b = $('sessionClockTime'), bar = $('sessionClockBar');
  if (a.textContent !== m.lb) a.textContent = m.lb;
  if (m.psText != null) { if (b.textContent !== m.psText) b.textContent = m.psText; } else if (b.textContent !== t) b.textContent = t;
  if (bar) { const w = (Math.max(0, Math.min(1, m.frac || 0)) * 100).toFixed(1) + '%'; if (bar.style.width !== w) bar.style.width = w; }
}
// вне сектора (хаб, лобби до входа, после конца сессии) — часы сектора с сервера
let hubClockT = 0;
function hubClockPoll() {
  if (document.hidden || qs.get('solo') === '1') return;
  if (!(S.started && !S.ended) || S.phase === 'hunt' || S.phase === 'extract') fetchRoomClock().then(() => { if (!(S.started && !S.ended)) return autoEnterPaidSeat('hub'); }).catch(() => {});   // t2714u: also in the hunt (5 s) so a node-side end shows at once
}
initBankBadge(); try { initAutonomyPanel(); } catch (_) {} hubClockPoll(); hubClockT = setInterval(hubClockPoll, 5000);   // t2714u: renderSessionClock runs every frame (frame()), no second 500 ms painter
// предупреждение о корпусе ≤25%: под таймером, того же размера, мигает красным в рамке
function renderHullWarn() {
  const el = $('hullWarn'); if (!el) return;
  const h = hull(), on = S.started && !S.ended && !S.dead && S.role === 'hunter' && C.isLowHp(h, S.hp);
  const disp = on ? 'block' : 'none';
  if (el.style.display !== disp) el.style.display = disp;
  if (!on) return;
  const t = globalThis.SpaceHuntI18n.t("m0508",{p0:(S.hp),p1:(h.hp)}), b = $('hullWarnText');
  if (b.textContent !== t) b.textContent = t;
}
// t824u A/D: компактный HUD (банк — в renderStats) + строка цели у прицела + одна контекстная подсказка
function setHtml(id, v) { const e = $(id); if (e && e.innerHTML !== v) e.innerHTML = v; }
function renderHudLite(h, hpCls, homeD, eyeD) {
  try { syncScreen(); } catch (_) {}   // t1869u: screen class is source of truth for inhunt / touch
  const live = inHuntClass(document.body.dataset.screen, document.body.dataset.overlay);   // t1876u: spectate keeps flight sticks (FIRE/loot stay hunter-only in applyTouchUI)
  const hadInhunt = document.body.classList.contains('inhunt');
  document.body.classList.toggle('inhunt', live);
  // t1056u/t1057u: стики только когда фаза/роль/live сменились
  const touchKey = [live ? 1 : 0, S.phase || '', S.role || '', S.dead ? 1 : 0, touchPad.want ? 1 : 0].join('|');
  if (touchKey !== renderHudLite._tk) { renderHudLite._tk = touchKey; try { applyTouchUI(); } catch (_) {} }
  else if (live !== hadInhunt) { try { applyTouchUI(); } catch (_) {} }
  const spec = S.role === 'spectator';
  const hpEl = $('hlHp');
  if (hpEl) { hpEl.classList.remove('grn', 'gold', 'red'); if (!spec) hpEl.classList.add(hpCls); }
  setHtml('hlHp', spec ? ico('spectator') + '<span class="lbl">' + globalThis.SpaceHuntI18n.ht("m0509") + '</span>' : ico('hp') + '<span class="hpv ' + hpCls + '">' + S.hp + '<small>/' + h.hp + '</small></span>');
  setHtml('hlZone', !live ? '' : S.auto ? "<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0510"))+"</span>" : safeNow ? ico('safe') + '<span class="zone">' + globalThis.SpaceHuntI18n.ht("m0511",{p0:(safeNow.isEye ? 'Eye' : globalThis.SpaceHuntI18n.t("m1488"))}) + '</span>' : '');
  let line = '', hint = '', off = false;
  const t = S.target;
  if (live && t && !spec) {
    const r = rel(t), tr = t.treasure, dist = globalThis.SpaceHuntI18n.t("m1489",{p0:(Math.round(tr && tr.coins > 0 ? rel(lootPt(t)).d : r.d))});   // t903u: до капсулы клада
    if (tr && tr.coins > 0 && r.d > LOOT_FOG_U) line = dist;   // t839u: за туманом — без ◉/⚔
    else if (tr && tr.coins > 0) line = `<span class="gold">${tr.jackpot ? '★' : '◉'}${tr.coins}</span> · ${tr.guards ? `<span class="red">⚔${tr.guards}</span>` : '<span class="grn">⚔0</span>'} · ${dist}`;
    else if (tr) line = "<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0513",{p0:(dist)}))+"</span> · "+(dist);
    else if (t.type === 'raven' || t.type === 'eye') line = `${t === HOME ? globalThis.SpaceHuntI18n.t("m0514") : t.type === 'eye' ? '◎ Eye' : nm(t)} · ${dist}`;
    else line = dist;
    if (!S.dead) {
      const atDock = homeD <= R_SHOP || eyeD <= R_SHOP;
      if (S.cargo > 0 && atDock) hint = touchPad.want ? globalThis.SpaceHuntI18n.t("m0515",{p0:(S.cargo)}) : globalThis.SpaceHuntI18n.t("m0516",{p0:(S.cargo)});
      else if (tr && tr.coins > 0 && tr.guards) { hint = r.d <= R_HIT ? (touchPad.want ? globalThis.SpaceHuntI18n.t("m0517") : globalThis.SpaceHuntI18n.t("m0518")) : (touchPad.want ? globalThis.SpaceHuntI18n.t("m0519",{p0:(R_HIT)}) : globalThis.SpaceHuntI18n.t("m0520",{p0:(R_HIT)})); off = r.d > R_HIT; }
      else if (tr && tr.coins > 0) { hint = r.d <= R_SHOP ? (touchPad.want ? globalThis.SpaceHuntI18n.t("m0521") : globalThis.SpaceHuntI18n.t("m0522")) : (touchPad.want ? globalThis.SpaceHuntI18n.t("m0523",{p0:(R_SHOP)}) : globalThis.SpaceHuntI18n.t("m0524",{p0:(R_SHOP)})); off = r.d > R_SHOP; }
      else if (S.cargo > 0 && S.target !== HOME) hint = globalThis.SpaceHuntI18n.t("m0525",{p0:(S.cargo)});
    }
  }
  setHtml('tgtLine', line);
  const he = $('hint'); if (he) { if (he.textContent !== hint) he.textContent = hint; he.classList.toggle('off', off); }
  if (live && !spec && !renderHudLite.tips) showTips();
}
// первый заход: 4 подсказки, гаснут сами (B)
function showTips() {
  renderHudLite.tips = true;
  try { if (localStorage.getItem('hunt.tips.t824')) return; localStorage.setItem('hunt.tips.t824', '1'); } catch (_) {}
  const el = $('tips'); if (!el) return;
  el.innerHTML = (globalThis.SpaceHuntI18n.ht("m0526")+" ")+"<b>LMB</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0527"))+"<br><b>E</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0528"))+"<br><b>H</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0529")+" ")+"<b>Shift</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0530"))+"<br><b>F1</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0531")+" ")+"<b>Esc</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0532"));
  el.style.display = 'block';
  setTimeout(() => el.classList.add('fade'), 9000);
  setTimeout(() => { el.style.display = 'none'; }, 10500);
}
function hud() {
  renderSessionClock(); renderHullWarn();
  releaseHomePin(); if (S.started && !S.ended) autoTarget();
  if (!net.ok) renderStats();
  renderMine();
  const h = hull(), sp = Math.hypot(S.vx, S.vy, S.vz), eyeD = rel(world.eye).d, homeD = rel(HOME).d;
  let near = null; for (const n of world.nodes) { const d = rel(n).d; if (!near || d < near.d) near = { n, d }; }
  const hpCls = C.isLowHp(h, S.hp) ? 'red' : S.hp < h.hp * 0.5 ? 'gold' : 'grn';
  const ng = pickGuard(S.target, 1e9);
  const left = clockLeftMs();
  const phaseRu = { lobby: globalThis.SpaceHuntI18n.t("m0533"), verify: globalThis.SpaceHuntI18n.t("m0534"), hunt: globalThis.SpaceHuntI18n.t("m0535"), extract: S.cleared ? globalThis.SpaceHuntI18n.t("m0536") : globalThis.SpaceHuntI18n.t("m0537"), end: globalThis.SpaceHuntI18n.t("m0538") };
  const clockCls = S.phase === 'extract' || (left != null && left <= 60000) ? 'red' : (left != null && left <= C.CLOCK_WARN_5_MS) ? 'gold' : 'grn';
  const payBtn = $('payNext');
  if (payBtn) {
    const live = !!(net.rules && net.rules.liveTickets);
    const needEntry = live && (S.phase === 'lobby' || S.phase === 'verify' || S.phase === 'idle' || !S.phase) && S.role !== 'hunter' && S.role !== 'pending';
    const needNext = S.role === 'spectator' && !needEntry && !S.ended && !net.sessionOver;
    void needNext; payBtn.style.display = 'none';   // t845u: кнопки оплаты в оверлее охоты нет — билет только в окне Xaman лобби
    payBtn.textContent = needEntry ? globalThis.SpaceHuntI18n.t("m0539") : (live ? globalThis.SpaceHuntI18n.t("m0540") : globalThis.SpaceHuntI18n.t("m0541"));
  }
  $('hudtxt').innerHTML =
    (S.started && left != null && S.phase ? (globalThis.SpaceHuntI18n.ht("m0542",{p0:(clockCls),p1:(phaseRu[S.phase] || S.phase),p2:(clockCls),p3:(fmtDur(left))})+" ")+"<b class=\""+(clockCls)+"\">"+(phaseRu[S.phase] || S.phase)+"</b> · <b class=\""+(clockCls)+"\">"+(fmtDur(left))+"</b>" + (S.role === 'spectator' ? " · <b>"+(globalThis.SpaceHuntI18n.ht("m0543",{p0:(C.SPECTATOR_SPEED || 9)}))+"</b>" : '') + (S.repairUsed ? " "+globalThis.SpaceHuntI18n.t("m0544") : '') + '<br>' : '') +
    (myNick() ? (globalThis.SpaceHuntI18n.ht("m0545",{p0:(myNick())})+" ")+"<b class=\"gold\">"+(myNick())+"</b> · " : '') + (globalThis.SpaceHuntI18n.ht("m0546",{p0:((AUTH && AUTH.address && (!HOME || HOME.address !== AUTH.address)) ? (C.short(AUTH.address) + (AUTH.hasRaven ? " "+globalThis.SpaceHuntI18n.t("m1490") : " "+globalThis.SpaceHuntI18n.t("m0121"))) : nm(HOME)),p1:((HOME && (!AUTH || !AUTH.address || HOME.address === AUTH.address)) ? (homeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : homeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : '') : '')})+" ")+"<b class=\"grn\">"+((AUTH && AUTH.address && (!HOME || HOME.address !== AUTH.address)) ? (C.short(AUTH.address) + (AUTH.hasRaven ? " "+globalThis.SpaceHuntI18n.t("m1490") : " "+globalThis.SpaceHuntI18n.t("m0121"))) : nm(HOME))+"</b>"+((HOME && (!AUTH || !AUTH.address || HOME.address === AUTH.address)) ? (homeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : homeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : '') : '')+"<br>" +
    (globalThis.SpaceHuntI18n.ht("m0547",{p0:(eyeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : eyeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : ''),p1:(R_SHOP),p2:(R_GUARD_DRAW),p3:(R_AGGRO),p4:(ROAM_SPOT),p5:([...chase.values()].filter(e => e.active).reduce((a, e) => a + e.guards.length, 0)),p6:(GUARD_SPEED)})+" ")+"<b>"+(R_SHOP)+"</b><br>"+(globalThis.SpaceHuntI18n.ht("m0548",{p0:(eyeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : eyeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : ''),p1:(R_SHOP),p2:(R_GUARD_DRAW),p3:(R_AGGRO),p4:(ROAM_SPOT),p5:([...chase.values()].filter(e => e.active).reduce((a, e) => a + e.guards.length, 0)),p6:(GUARD_SPEED)})+" ")+"<b>"+(R_GUARD_DRAW)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0549",{p0:(eyeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : eyeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : ''),p1:(R_SHOP),p2:(R_GUARD_DRAW),p3:(R_AGGRO),p4:(ROAM_SPOT),p5:([...chase.values()].filter(e => e.active).reduce((a, e) => a + e.guards.length, 0)),p6:(GUARD_SPEED)})+" ")+"<b>"+(R_AGGRO)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0550",{p0:(eyeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : eyeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : ''),p1:(R_SHOP),p2:(R_GUARD_DRAW),p3:(R_AGGRO),p4:(ROAM_SPOT),p5:([...chase.values()].filter(e => e.active).reduce((a, e) => a + e.guards.length, 0)),p6:(GUARD_SPEED)})+" ")+"<b>"+(ROAM_SPOT)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0551",{p0:(eyeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : eyeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : ''),p1:(R_SHOP),p2:(R_GUARD_DRAW),p3:(R_AGGRO),p4:(ROAM_SPOT),p5:([...chase.values()].filter(e => e.active).reduce((a, e) => a + e.guards.length, 0)),p6:(GUARD_SPEED)})+" ")+"<b class=\"red\">"+([...chase.values()].filter(e => e.active).reduce((a, e) => a + e.guards.length, 0))+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0552",{p0:(eyeD <= R_SHOP ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1491"))+"</span>" : eyeD <= R_SAFE ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1492"))+"</span>" : ''),p1:(R_SHOP),p2:(R_GUARD_DRAW),p3:(R_AGGRO),p4:(ROAM_SPOT),p5:([...chase.values()].filter(e => e.active).reduce((a, e) => a + e.guards.length, 0)),p6:(GUARD_SPEED)}))+"<br>" +
    (globalThis.SpaceHuntI18n.ht("m0553",{p0:(R_HIT),p1:(dmgOut()),p2:(DMG_IN),p3:(GUARD_HP),p4:(S.kills)}))+"<b>"+(R_HIT)+"</b>"+(globalThis.SpaceHuntI18n.ht("m0554",{p0:(R_HIT),p1:(dmgOut()),p2:(DMG_IN),p3:(GUARD_HP),p4:(S.kills)})+" ")+"<b class=\"gold\">"+(S.kills)+"</b><br>" +
    (ng ? (globalThis.SpaceHuntI18n.ht("m0555",{p0:(ng.g.st.hp),p1:(ng.g.st.max),p2:(ng.r.d <= R_HIT ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1493"))+"</span>" : '')})+" ")+"<b class=\"red\">"+(ng.g.st.hp)+"/"+(ng.g.st.max)+"</b>"+(ng.r.d <= R_HIT ? " <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1493"))+"</span>" : '')+"<br>" : '') +
    (globalThis.SpaceHuntI18n.ht("m0556",{p0:(nm(near.n)),p1:(globalThis.SpaceHuntI18n.localizeText(C.TYPE_RU[near.n.type]))})+" ")+"<span class=\"dim\">("+(globalThis.SpaceHuntI18n.localizeText(C.TYPE_RU[near.n.type]))+")</span><br>" +
    (globalThis.SpaceHuntI18n.ht("m0557",{p0:(h.name),p1:(hpCls),p2:(S.hp),p3:(h.hp),p4:(C.isLowHp(h, S.hp) ? ' <span class="red">⚠ ≤25%</span>' : '')})+" ")+"<b class=\""+(hpCls)+"\" style=\"font-size:15px\">"+(S.hp)+"/"+(h.hp)+"</b>"+(C.isLowHp(h, S.hp) ? ' <span class="red">⚠ ≤25%</span>' : '')+"<br>" +
    (!nftActive() ? "<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0558",{p0:(NFT.BASE_SHIP.name),p1:(BASE_STATS.armor),p2:(h.hp),p3:(BASE_STATS.weapon),p4:(dmgOut()),p5:(BASE_STATS.speed),p6:(BASE_STATS.speedMult.toFixed(2))})+" ")+"<b>"+(BASE_STATS.armor)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0559",{p0:(NFT.BASE_SHIP.name),p1:(BASE_STATS.armor),p2:(h.hp),p3:(BASE_STATS.weapon),p4:(dmgOut()),p5:(BASE_STATS.speed),p6:(BASE_STATS.speedMult.toFixed(2))})+" ")+"<b>"+(BASE_STATS.weapon)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0560",{p0:(NFT.BASE_SHIP.name),p1:(BASE_STATS.armor),p2:(h.hp),p3:(BASE_STATS.weapon),p4:(dmgOut()),p5:(BASE_STATS.speed),p6:(BASE_STATS.speedMult.toFixed(2))})+" ")+"<b>"+(BASE_STATS.speed)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0561",{p0:(NFT.BASE_SHIP.name),p1:(BASE_STATS.armor),p2:(h.hp),p3:(BASE_STATS.weapon),p4:(dmgOut()),p5:(BASE_STATS.speed),p6:(BASE_STATS.speedMult.toFixed(2))}))+"</span><br>" : '') +
    (nftActive() ? "<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0562",{p0:(nftDef.id),p1:(nftStats.armor),p2:(h.hp),p3:(nftStats.weapon),p4:(dmgOut()),p5:(nftStats.speed),p6:(nftStats.speedMult.toFixed(2))})+" ")+"<b>"+(nftStats.armor)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0559",{p0:(nftDef.id),p1:(nftStats.armor),p2:(h.hp),p3:(nftStats.weapon),p4:(dmgOut()),p5:(nftStats.speed),p6:(nftStats.speedMult.toFixed(2))})+" ")+"<b>"+(nftStats.weapon)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0560",{p0:(nftDef.id),p1:(nftStats.armor),p2:(h.hp),p3:(nftStats.weapon),p4:(dmgOut()),p5:(nftStats.speed),p6:(nftStats.speedMult.toFixed(2))})+" ")+"<b>"+(nftStats.speed)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0561",{p0:(nftDef.id),p1:(nftStats.armor),p2:(h.hp),p3:(nftStats.weapon),p4:(dmgOut()),p5:(nftStats.speed),p6:(nftStats.speedMult.toFixed(2))}))+"</span><br>" : '') +
    (globalThis.SpaceHuntI18n.ht("m0563",{p0:(S.cargo),p1:(S.cargo ? " <span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m1494"))+"</span>" : ''),p2:(S.balance)})+" ")+"<b class=\"gold\">◉"+(S.cargo)+"</b>"+(globalThis.SpaceHuntI18n.ht("m0564",{p0:(S.cargo),p1:(S.cargo ? " <span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m1494"))+"</span>" : ''),p2:(S.balance)})+" ")+"<b class=\"gold\">◉"+(S.balance)+"</b> <span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0565",{p0:(S.cargo),p1:(S.cargo ? " <span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m1494"))+"</span>" : ''),p2:(S.balance)}))+"</span><br>" +
    (safeNow ? "<span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m0566",{p0:(R_SAFE),p1:(safeNow.isEye ? 'Eye' : globalThis.SpaceHuntI18n.t("m1495"))})) + (safeNow.isEye ? " "+globalThis.SpaceHuntI18n.t("m0567") : " "+globalThis.SpaceHuntI18n.t("m0568")) + `</span><br>` : "<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0569",{p0:(R_SAFE)}))+"</span><br>") +
    (net.ok && net.bank ? (net.bank.pool || net.bank.queued ? (globalThis.SpaceHuntI18n.ht("m0570",{p0:(net.bank.pool),p1:(net.bank.lastLedger || '—')})+" ")+"<span class=\"dim\">(Xahau #"+(net.bank.lastLedger || '—')+")</span><br>" : '')
      : C.bankPool(bank) ? (globalThis.SpaceHuntI18n.ht("m0571",{p0:(C.bankPool(bank))}))+"<br>" : '') +
    (globalThis.SpaceHuntI18n.ht("m0572",{p0:(world.mode),p1:(world.edges.length),p2:(world.source === 'live' ? globalThis.SpaceHuntI18n.t("m0071") : "<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m1496"))+"</span>"),p3:(txFeedOk ? 'grn' : 'dim'),p4:(txFeedOk ? 'Xahau live' : globalThis.SpaceHuntI18n.t("m1497")),p5:(txCometCount)})+" ")+"<b>"+(world.mode)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0573",{p0:(world.mode),p1:(world.edges.length),p2:(world.source === 'live' ? globalThis.SpaceHuntI18n.t("m0071") : "<span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m1496"))+"</span>"),p3:(txFeedOk ? 'grn' : 'dim'),p4:(txFeedOk ? 'Xahau live' : globalThis.SpaceHuntI18n.t("m1497")),p5:(txCometCount)})+" ")+"<b class=\""+(txFeedOk ? 'grn' : 'dim')+"\">"+(txFeedOk ? 'Xahau live' : globalThis.SpaceHuntI18n.t("m1497"))+"</b> ☄"+(txCometCount)+"<br>" +
    globalThis.SpaceHuntI18n.t("m0574",{p0:(world.treasures.filter(n => n.treasure.coins > 0).length),p1:(world.treasures.length),p2:(sp.toFixed(0))}) + (S.auto ? " · <span class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0575"))+"</span>" : '') + '<br>' +
    (net.ok ? (globalThis.SpaceHuntI18n.ht("m0576",{p0:(peers.size + 1),p1:(R_HIT),p2:(PVP_DMG)})+" ")+"<b class=\"gold\">"+(peers.size + 1)+"</b> <span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0577",{p0:(peers.size + 1),p1:(R_HIT),p2:(PVP_DMG)}))+"</span>"
      : `<span class="dim">📡 ${net.rejected ? globalThis.SpaceHuntI18n.t("m0578") : net.ws ? globalThis.SpaceHuntI18n.t("m0579") : globalThis.SpaceHuntI18n.t("m0580")}</span>`);
  renderHudLite(h, hpCls, homeD, eyeD);
  const t = S.target;
  if (t) {
    const r = rel(t), tr = t.treasure, inR = r.d <= R_SHOP;
    let x = "<b>"+(globalThis.SpaceHuntI18n.ht("m0581",{p0:(hex(t.color)),p1:(nm(t)),p2:(t.address),p3:(globalThis.SpaceHuntI18n.localizeText(C.TYPE_RU[t.type])),p4:(inR ? " · <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1498"))+"</span>" : '')}))+"</b> <span style=\"color:"+(hex(t.color))+"\">"+(nm(t))+"</span><br><span class=\"dim\">"+(t.address)+"</span><br>"+(globalThis.SpaceHuntI18n.ht("m0582",{p0:(hex(t.color)),p1:(nm(t)),p2:(t.address),p3:(globalThis.SpaceHuntI18n.localizeText(C.TYPE_RU[t.type])),p4:(inR ? " · <span class=\"grn\">"+(globalThis.SpaceHuntI18n.ht("m1498"))+"</span>" : '')}))+"<br>";
    if (tr && tr.coins > 0) {
      const gs = C.guardList(tr, gHp(tr)), inHit = r.d <= R_HIT;
      if (tr.jackpot) x += "<b class=\"gold\">"+(globalThis.SpaceHuntI18n.ht("m0583",{p0:(gHp(tr))}))+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0584",{p0:(gHp(tr))})+" ")+"<b class=\"red\">"+(gHp(tr))+"</b> HP<br>";
      x += (globalThis.SpaceHuntI18n.ht("m0585",{p0:(tr.coins),p1:((tr.share * 100).toFixed(1)),p2:(tr.guards)})+" ")+"<b class=\"gold\">"+(tr.coins)+"</b>"+(" "+globalThis.SpaceHuntI18n.ht("m0586",{p0:(tr.coins),p1:((tr.share * 100).toFixed(1)),p2:(tr.guards)})+" ")+"<b class=\"red\">"+(tr.guards)+"</b>" +
        (tr.guards ? ` · HP <span class="red">${gs.map(g => g.hp).join(' / ')}</span><br>` : " "+globalThis.SpaceHuntI18n.t("m1499",{p0:(R_SHOP)}));
      x += tr.guards ? "<button id=\"atk\" "+(S.started && !S.ended ? '' : 'disabled')+">"+(globalThis.SpaceHuntI18n.ht("m0588",{p0:(S.started && !S.ended ? '' : 'disabled'),p1:(inHit ? '' : " "+globalThis.SpaceHuntI18n.t("m1500",{p0:(R_HIT)}))}))+"</button>"
        : "<button id=\"loot\" "+(S.started && !S.ended && inR ? '' : 'disabled')+">"+(globalThis.SpaceHuntI18n.ht("m0589",{p0:(S.started && !S.ended && inR ? '' : 'disabled'),p1:(inR ? '' : " "+globalThis.SpaceHuntI18n.t("m1501",{p0:(R_SHOP)}))}))+"</button>";
    } else if (tr) x += "<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0590"))+"</span><br>";
    else if (t.type === 'raven' || t.type === 'eye') {
      const vig = t.type === 'raven' ? (vigOf(t) || 0) : null;
      const { lo, hi } = vigRel();
      const vt = vig != null ? ((vig - lo) / (hi - lo)) : 0;
      x += t === HOME ? globalThis.SpaceHuntI18n.t("m1502",{p0:(R_SAFE)}) : t.type === 'eye' ? globalThis.SpaceHuntI18n.t("m1503",{p0:(R_SAFE)}) : (globalThis.SpaceHuntI18n.ht("m0594"))+"<br>";
      if (vig != null) x += "Vigilance: <b class=\"grn\">"+(vig)+"</b> <span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0595",{p0:(vig),p1:(Math.round(vt * 100)),p2:(lo),p3:(hi)}))+"</span><br>";
    }
    else x += "<span class=\"dim\">"+(globalThis.SpaceHuntI18n.ht("m0596"))+"</span><br>";
    x += "<button id=\"ap\">"+(globalThis.SpaceHuntI18n.ht("m0597"))+"</button>";
    const key = x; if ($('tgt').dataset.k !== key) { $('tgt').innerHTML = x; $('tgt').dataset.k = key; const a = $('atk'); if (a) a.onclick = () => { attack(); a.blur(); }; const lb = $('loot'); if (lb) lb.onclick = () => { lootNearest(); lb.blur(); }; $('ap').onclick = () => { S.target = HOME; S.auto = HOME; S.tgtManual = true; $('ap').blur(); }; }
  }
  // подписи: дом и Eye — всегда; остальные планеты — только ≤500
  // t1574u: hide world labels in the lobby/hub; keep them in the sector
  if (!worldLabelsOn()) {
    _lblAnchors.length = 0;
    const box = $('labels'); if (box) { box.innerHTML = ''; box.style.visibility = 'hidden'; }
    updatePvpWarn();
    renderDock();   // t828: карта сектора скрыта — drawMap() не вызываем
    return;
  }
  const LABEL_DIST = 500;
  const ranked = world.nodes.map(n => ({ n, d: rel(n).d })).sort((a, b) => a.d - b.d);
  const list = [];
  const add = (n) => { if (n && !list.includes(n)) list.push(n); };
  add(HOME); add(world.eye);   // всегда подсвечены
  for (const o of ranked) {
    if (o.n === HOME || o.n === world.eye) continue;
    if (o.d <= LABEL_DIST) add(o.n);
  }
  if (S.target && (S.target === HOME || S.target === world.eye || rel(S.target).d <= LABEL_DIST)) add(S.target);
  let html = '';
  _lblAnchors.length = 0;
  for (const n of list) {
    const s = screenOf(n.treasure && n.treasure.coins > 0 ? navPt(n) : n); if (!s.front || s.x < -50 || s.x > innerWidth + 50) continue;
    const always = n === HOME || n.type === 'eye';
    // t1101u: дом = SVG D (станция), текст = ник профиля или короткий адрес (не «MAG» со стармэпа)
    const tag = n === HOME ? ico('hub') + ' ' : n.type === 'eye' ? '👁 ' : '';
    let lblTxt;
    if (n === HOME) {
      lblTxt = dockLabel((AUTH && AUTH.address) || n.address, myNick());   // t1521u
    } else if (n.type === 'raven') {
      const p = peers.get(n.address);
      lblTxt = dockLabel(n.address, p && p.name);   // t1521u
    } else if (n.treasure && n.treasure.coins > 0) {   // t1627u C: без адреса, только ◉ ⚔ и дистанция до капсулы
      lblTxt = '';
    } else {
      lblTxt = n.name || C.short(n.address);
    }
    const tr = n.treasure && n.treasure.coins > 0 ? ` <span class="gold">◉${n.treasure.coins}</span> <span class="red">⚔${n.treasure.guards}</span> · ${globalThis.SpaceHuntI18n.t("m1489",{p0:(Math.round(rel(lootPt(n)).d))})}` : '';
    const col = n === S.target ? 'color:#ffd75a' : always ? 'color:#3bf0ae;text-shadow:0 0 6px #0f0,0 0 2px #000' : '';
    html += `<div class="lbl" style="transform:translate(-50%,-100%) translate3d(${s.x.toFixed(2)}px,${(s.y - 10).toFixed(2)}px,0);${col}">${tag}${lblTxt ? `<span data-user-content>${escH(lblTxt)}</span>` : ''}${tr}</div>`;   // t1521u: escaped
    _lblAnchors.push({ src: n, dy: 10, nav: !!(n.treasure && n.treasure.coins > 0) });
  }
  html += peerLabels();
  $('labels').innerHTML = html; updatePvpWarn();
  renderDock();   // t828: карта сектора скрыта — drawMap() не вызываем
}

// ---------- цикл ----------
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); sky.setPixelRatio(renderer.getPixelRatio()); }
addEventListener('resize', resize); resize();
let camBackLag = 20;
// t1364u/t1430u/t1435u: колёсико мыши над 3D-видом — масштаб обзора от корабля: 1.0 = прежняя камера, 0.3 = подъехать на 70%, 1.5 = отъехать на 50%. Только сессия.
let camZoom = CAM_ZOOM_DEFAULT, camZoomT = CAM_ZOOM_DEFAULT;
addEventListener('wheel', e => {
  if (e.ctrlKey || e.defaultPrevented) return;   // pinch-zoom браузера / уже обработано
  if (!(e.target === canvas || canvasLocked())) return;   // над меню, бейджами, справкой — колесо не трогаем
  if (document.body.classList.contains('showKeys')) return;
  camZoomT = wheelZoom(camZoomT, e.deltaY, e.deltaMode); e.preventDefault();
}, { passive: false });
const _camWant = new THREE.Vector3(), _camNdc = new THREE.Vector3(), _camLook = new THREE.Vector3();
const _camClearP = new THREE.Vector3(), _camClearC = new THREE.Vector3(), _camClearM = new THREE.Matrix4();
const spdCam = () => (S.role === 'spectator' || (S.dead && net.ok)) ? (C.SPECTATOR_SPEED || 9) : 1;
// страховка «корпус всегда в кадре»: если корабль за камерой или за краем (|NDC| > 0.8) — подтягиваем камеру к оси за кормой
function keepShipInFrame(free) {
  if (!ship.visible) return;
  for (let i = 0; i < 4; i++) {
    camera.updateMatrixWorld(); _camNdc.set(S.x, S.z, S.y).project(camera);
    const behind = _camNdc.z > 1 || _camNdc.z < -1;
    if (!behind && Math.abs(_camNdc.x) <= 0.8 && Math.abs(_camNdc.y) <= 0.8) return;
    camLag.multiplyScalar(0.5);   // убираем боковой снос — камера возвращается за корму
    camPos.set(S.x + (camRel.x + camLag.x) * camZoom, S.z + (camRel.y + camLag.y) * camZoom, S.y + (camRel.z + camLag.z) * camZoom); camera.position.copy(camPos);
    if (free) camera.lookAt(S.x, S.z, S.y); else camera.lookAt(_camLook);
  }
}

// t1430u/t1435u: при зуме 0.3 камера не должна врезаться в корпус и near-plane (0.5) не режет сетку.
// Отодвигаем вдоль (камера − корабль) только если есть пересечение; точка взгляда масштабируется тем же множителем.
// Вид при зуме 1.0 не меняется. У длинных корпусов эффективный минимум больше 0.3.
function keepCamOutOfHull(free) {
  if (!ship.visible) return;
  const box = shipBox(ship);
  if (!box) return;
  ship.updateMatrixWorld(true);
  const mn = box.min, mx = box.max, corners = [];
  for (const x of [mn.x, mx.x]) for (const y of [mn.y, mx.y]) for (const z of [mn.z, mx.z]) {
    _camClearC.set(x, y, z).applyMatrix4(ship.matrixWorld);
    corners.push({ x: _camClearC.x, y: _camClearC.y, z: _camClearC.z });
  }
  _camClearM.copy(ship.matrixWorld).invert();
  _camClearC.copy(camera.position).applyMatrix4(_camClearM);
  const look = free ? { x: S.x, y: S.z, z: S.y } : { x: _camLook.x, y: _camLook.y, z: _camLook.z };
  const origin = { x: ship.position.x, y: ship.position.y, z: ship.position.z };
  const out = pushCameraClear(
    { x: camera.position.x, y: camera.position.y, z: camera.position.z },
    look,
    origin,
    corners,
    { x: _camClearC.x, y: _camClearC.y, z: _camClearC.z },
    { x: mn.x, y: mn.y, z: mn.z },
    { x: mx.x, y: mx.y, z: mx.z },
    CAM_NEAR, CAM_CLEAR_PAD, CAM_PUSH_MAX
  );
  if (out.scale > 1) {
    camera.position.set(out.x, out.y, out.z);
    if (!free) {
      _camLook.set(
        origin.x + (look.x - origin.x) * out.scale,
        origin.y + (look.y - origin.y) * out.scale,
        origin.z + (look.z - origin.z) * out.scale
      );
      camera.lookAt(_camLook);
    }
  }
}
let last = performance.now(), hudT = 0, tt = 0, netT = 0; const _capW = new THREE.Vector3(), _capD = new THREE.Vector3();
let _overlay3dOdd = 0;
const OVERLAY_3D_IDS = ['start', 'roleBox', 'mainMenu', 'soundBox', 'statsBox', 'profileBox', 'leaveBox', 'deathBox', 'summary', 'authBox', 'ticketBox', 'mintBox', 'fairPlayBox'];
function menuOverlayUp() {
  for (const id of OVERLAY_3D_IDS) {
    const e = $(id); if (!e || e.hidden || e.style.display === 'none') continue;
    if (e.style.display === 'flex' || e.style.display === 'block') return true;
  }
  return false;
}

// t1869u: one screen-state controller. Body[data-screen] / [data-overlay] drive CSS blocks.
// Hunt HUD + touch only after the server confirms a paid seat, or the player chose spectate.
function currentOverlay() {
  try {
    if ($('deathBox') && $('deathBox').style.display === 'flex') return 'death';
    if ($('summary') && $('summary').style.display === 'flex') return 'result';
    if ($('ticketBox') && $('ticketBox').style.display === 'flex') {
      let paid = false; try { paid = ticketAdmittedHunter(); } catch (_) {}
      if (!paid) return 'ticket';
    }
    if ($('authBox') && $('authBox').style.display === 'flex') return 'login';
    if ($('mintBox') && $('mintBox').style.display === 'flex') return 'mint';
    if (typeof menuOverlayUp === 'function' && menuOverlayUp()) return 'menu';
    if (document.body.classList.contains('showKeys')) return 'keys';
  } catch (_) {}
  return '';
}
function netNow() { try { return net; } catch (_) { return null; } }   // t1874: const net is below; typeof does not skip the dead zone
function syncScreen() {
  if (syncScreen._busy) return document.body.dataset.screen || 'lobby';
  // t1874: do not drive hub background or screen classes until the load screen has finished
  if (document.body.classList.contains('loading')) return 'boot';
  syncScreen._busy = true;
  try {
    const loading = false;
    const authOpen = !!(typeof $ === 'function' && $('authBox') && $('authBox').style.display === 'flex');
    const summaryOpen = !!(typeof $ === 'function' && (
      ($('summary') && $('summary').style.display === 'flex') ||
      ($('deathBox') && $('deathBox').style.display === 'flex')
    ));
    let paidSeat = false;
    try {
      paidSeat = !!(S && !S.guest && S.started && !S.ended && (   // t2803: no net.ok here - a socket blip keeps the paid seat (HUD) on screen
        (typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.isPaidHunter(S.ended)) ||
        ticketAdmittedHunter() ||
        (S.role === 'hunter' && (S.phase === 'hunt' || S.phase === 'extract'))   // t2560 bug2a: unpaid local 'pending' is not a paid seat
      ));
    } catch (_) {}
    let ticketCover = false;
    try { ticketCover = ticketCoverUp(); } catch (_) {}
    const state = inferScreen({
      loading, authOpen, summaryOpen,
      ticketCover, started: !!(S && S.started), ended: !!(S && S.ended),
      dead: !!(S && S.dead),
      role: S && S.role, intent: (typeof ROLE !== 'undefined' && ROLE) || null,
      phase: S && S.phase, guest: !!(S && S.guest),
      netOk: !!(netNow() && netNow().ok),
      paidSeat, explicitSpectate: typeof ROLE !== 'undefined' && ROLE === 'spectator',
    });
    const overlay = currentOverlay();
    const key = state + '|' + overlay + '|' + (paidSeat ? 1 : 0) + '|' + (ticketCover ? 1 : 0);
    if (syncScreen._key === key) return state;
    syncScreen._key = key;
    applyScreenDom(document.body, state, overlay);
    document.body.classList.toggle('inhunt', inHuntClass(state, overlay));
    if (state !== 'boot' && HUB_SCREENS.includes(state)) {
      try { window.__hubBg && window.__hubBg.set(true); } catch (_) {}
    } else if ((state === 'hunt' || state === 'spectate') && !ticketCover) {
      try { window.__hubBg && window.__hubBg.set(window.__hubBg.want ? window.__hubBg.want() : false); } catch (_) {}
    }
    try { applyTouchUI(); } catch (_) {}
    return state;
  } finally { syncScreen._busy = false; }
}

function frame(now, fixedDt) {
  try { renderSessionClock(); } catch (_) {}   // t2714u: every frame: deadline - serverNow
  const dt = fixedDt ?? Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; tt += dt;   // первый кадр rAF бывает раньше performance.now() — без отрицательного dt
  try { syncScreen(); } catch (_) {}   // t1869u: must run even when hubbg skips the 3D frame (death → lobby leftover sticks)
  // t1043u: под authcloak не красим WebGL — иначе вспышка охоты при «Завершить сессию» / kick
  if (authCloakOn || (typeof document !== 'undefined' && document.body && document.body.classList.contains('authcloak'))) {
    clearLookPend();
    try { updateSfxLoops(); } catch (_) {}
    return;
  }
  // t1663u: body.hubbg hides canvas#gl — skip 3D sim+render so menu scroll can hold 60fps
  if (typeof document !== 'undefined' && document.body && document.body.classList.contains('hubbg')) {
    clearLookPend();
    try { updateSfxLoops(); } catch (_) {}
    return;
  }
  drainLook(dt);   // t1677u
  localClock(dt);
  step(dt);
  for (const o of orbiters) o.rotation.y += o.userData.spin * dt;
  for (const [addr, list] of orbsByAddr) { const n = world.byAddr[addr]; if (!n || !list.length) continue;   // t839u: орбиты стражей клада — тот же туман 10 000
    const vis = !chase.has(addr) && rel(n).d <= LOOT_FOG_U; for (const o of list) o.visible = vis; }
  if (lootCaps.size) { pulseLootCapsules(tt);   // t819u: капсулы кладов — вращение, покачивание, ореол по дистанции
    for (const list of lootCaps.values()) for (const c of list) { updateLootCapsule(c.cap, dt, tt); c.cap.getWorldPosition(_capW);
      const d = _capW.distanceTo(camera.position), k = Math.min(1, Math.max(0, (d / c.sz - 6) / 30));   // 0 — рядом, 1 — далеко
      c.halo.material.opacity = 0.28 + 0.72 * k; c.halo.scale.setScalar(c.sz * (1.3 + 0.3 * k));
      const inFog = d <= RADAR_TREASURE_RANGE_U;   // t838u: 3D-маяк клада — тот же туман, что радар/миникарта (10 000)
      c.halo.visible = inFog; c.cap.visible = inFog && d < c.sz * 90;
      _capD.copy(camera.position).sub(_capW).multiplyScalar(c.sz * 0.75 / Math.max(1e-3, d));   // ореол чуть к камере — корпус не гасит его центр
      c.halo.position.copy(c.cap.position).add(_capD); } }
  { const ft = now * 0.001;   // анимация FX NFT-корпусов (Ring Diver: вращение кольца + молнии)
    if (nftMesh && nftMesh.visible && (nftMesh.userData.fx || nftMesh.userData.bridgeLife)) NFT.updateNftShipFx(nftMesh, dt, ft);   // t1438u: рубки без fx тоже живут
    for (const p of peers.values()) { const m = p.g && p.g.userData && p.g.userData.nftMesh; if (m && (m.userData.fx || m.userData.bridgeLife)) NFT.updateNftShipFx(m, dt, ft); } }
  for (const b of bhDisks) {
    if (b.disk) b.disk.rotation.z += 0.18 * dt;
    if (b.disk2) b.disk2.rotation.z -= 0.11 * dt;
    if (b.photon) b.photon.rotation.z += 0.07 * dt;
  }
  for (const b of eyeBodies) b.rotation.y += 0.2094 * dt;   // t810u: вращение Eye (~30 с оборот)
  for (const shell of eyeGasLayers) {
    const u = shell.userData.gas; if (!u || !u.tex) continue;
    u.tex.offset.x = (u.tex.offset.x + u.speedU * dt) % 1;
    u.tex.offset.y = (u.tex.offset.y + u.speedV * dt) % 1;
    shell.rotation.y += u.spin * dt;
  }
  safeNow = S.started && !S.ended ? C.safeAt(world, S, HOME, R_SAFE) : null;
  if (S.started && !S.ended && !!safeNow !== safeWas) { safeWas = !!safeNow; if (safeNow) { sfx('safe'); showFlash(globalThis.SpaceHuntI18n.t("m1505",{p0:(S.cargo ? " "+globalThis.SpaceHuntI18n.t("m1504",{p0:(S.cargo)}) : '')})); } else showFlash(globalThis.SpaceHuntI18n.t("m0600")); }
  updateRoamers(dt); updateChase(dt); updateShots(dt); updatePeers(dt); updateStarGlow();
  if ((netT -= dt) <= 0) { netT = 0.1; sendState(); netTick(); }
  if (S.lowWarned && S.hp > C.lowHpLine(hull())) S.lowWarned = false;   // ремонт выше 25% — предупреждение снова взведено
  updateComets(dt);
  updateEdgeFx();
  if ((txPollT -= dt) <= 0) { txPollT = 2.2; pollTxFeed(); }
  ship.visible = !((S.role === 'spectator' && !flightPinned()) || (S.dead && net.ok));
  updateSfxLoops();
  ship.position.set(S.x, S.z, S.y);
  const f = fwd(); ship.lookAt(S.x - f.x, S.z - f.z, S.y - f.y);
  { const eng = S.engT || 0, mv = eng > 0;   // t1066u/t1131u: пламя только при фактической тяге шага физики (все корпуса)
    const hullFx = shipNft.visible;   // NFT/база Needlefly: свой факел у каждого сопла — общий спрайт скрыт
    ship.userData.flame.visible = ship.userData.flame2.visible = mv && !hullFx;
    if (mv && !hullFx) { ship.userData.flame.scale.setScalar(6 * eng); ship.userData.flame2.scale.setScalar(3.5 * eng); }
    boostTail(ship.userData.flameT, ship.userData.flame, 6, eng);
    try { NFT.driveEngines(nftMesh, hullFx && nftActive() ? eng : 0, dt, now * 0.001); NFT.driveEngines(baseMesh, hullFx && baseOn() ? eng : 0, dt, now * 0.001); } catch (_) {} }
  // Кадр капитана: камера сзади-сверху под углом; корпус в нижней трети;
  // прицел (#cross / плазма) выше середины экрана (CROSS_Y=0.38) — зазор между носом и прицелом.
  // форсаж: ближе (−50% back), чуть выше — зазор сохраняем, не уходим в «вид сверху».
  const CAM_BACK = 20, CAM_BACK_BOOST = 12;
  const CAM_UP_IDLE = 11, CAM_UP_MOVE = 13, CAM_UP_BOOST = 14, CAM_LOOK = 48;
  const boosting = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchBoosting();
  const thrusting = keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD') || touchThrusting() || !!S.auto || boosting;
  const moving = thrusting || Math.hypot(S.vx, S.vy, S.vz) > 40;
  {
    const k = 1 - Math.exp(-8 * dt);
    camBackSmooth += ((boosting ? CAM_BACK_BOOST : CAM_BACK) - camBackSmooth) * k;
    const upWant = boosting ? CAM_UP_BOOST : (moving ? CAM_UP_MOVE : CAM_UP_IDLE);
    camUpSmooth += (upWant - camUpSmooth) * k;
  }
  // ПКМ отпустили — орбита плавно к нулю (возврат за корму). t961u: в лобби/verify держим угол — осмотр корпуса до старта.
  const dockInspect = S.started && !S.ended && (S.phase === 'lobby' || S.phase === 'verify');
  if (!rmbLook && !dockInspect) {
    const k = 1 - Math.exp(-10 * dt);
    orbitYaw += (0 - orbitYaw) * k;
    orbitPitch += (0 - orbitPitch) * k;
    if (Math.abs(orbitYaw) < 1e-4) orbitYaw = 0;
    if (Math.abs(orbitPitch) < 1e-4) orbitPitch = 0;
  }
  const free = rmbLook || Math.abs(orbitYaw) > 1e-3 || Math.abs(orbitPitch) > 1e-3;
  const oy = S.yaw + orbitYaw, op = Math.max(-1.35, Math.min(1.35, S.pitch + orbitPitch));
  const ox = Math.cos(oy) * Math.cos(op), oy2 = Math.sin(-oy) * Math.cos(op), oz = Math.sin(op);
  // Раньше камера догоняла абсолютную точку (lerp 6/с) → отставала на v/6: круиз ≈+42, форсаж ≈+91 ед., а задним ходом
  // «отставание» уходило ВПЕРЁД корабля — камера оказывалась перед носом и корпус выпадал из кадра (капитан 2026-10-30).
  // Теперь: офсет за кормой сглаживается относительно корабля, а отставание по скорости считается явно:
  //  • вперёд до круиза — как было (v/6); прибавка форсажа (ближе на CAM_BACK_BOOST + разгон сверх круиза) — ×CAM_BOOST_PULL (−40%);
  //  • назад — камера НЕ подъезжает к кораблю: держит CAM_BACK + небольшой отъезд (CAM_REV_PULL), корпус всегда в кадре;
  //  • боковой снос как раньше (v⊥/6), но не больше CAM_SIDE_MAX от оси; финальная страховка — проекция корпуса в кадр.
  const CAM_LAG_K = 6, CAM_BOOST_PULL = 0.6, CAM_REV_PULL = 0.25, CAM_SIDE_MAX = 0.55;
  const vCru = 280 * spdCam() * nftSpeedMult() / 1.1;   // установившаяся крейсерская (тяга 280, damping 1.1)
  const f3x = ox, f3y = oz, f3z = oy2;                    // ось камеры в координатах Three (x, y=z логики, z=y логики)
  const vX = S.vx, vY = S.vz, vZ = S.vy, vF = vX * f3x + vY * f3y + vZ * f3z;
  // CAM_MOVE_PULL: отъезд камеры от скорости (тяга + форсаж + назад) ×0.4 = −60% (капитан 2026-10-30: корабль слишком мелкий в кадре)
  const CAM_MOVE_PULL = 0.4;
  const fwdPull = (vF >= 0 ? Math.min(vF, vCru) / CAM_LAG_K + Math.max(0, vF - vCru) / CAM_LAG_K * CAM_BOOST_PULL
    : -vF / CAM_LAG_K * CAM_REV_PULL) * CAM_MOVE_PULL;    // назад: камера отъезжает чуть дальше, а не наезжает
  const backNow = CAM_BACK + (camBackSmooth - CAM_BACK) * CAM_BOOST_PULL + fwdPull, CAM_UP_NOW = camUpSmooth;
  // боковой снос (стрейф / R-F): v⊥/6, ограничен долей дистанции
  let sX = -(vX - vF * f3x) / CAM_LAG_K, sY = -(vY - vF * f3y) / CAM_LAG_K, sZ = -(vZ - vF * f3z) / CAM_LAG_K;
  const sL = Math.hypot(sX, sY, sZ), sMax = backNow * CAM_SIDE_MAX; if (sL > sMax) { const q = sMax / sL; sX *= q; sY *= q; sZ *= q; }
  const kLag = 1 - Math.exp(-CAM_LAG_K * dt);
  camLag.x += (sX - camLag.x) * kLag; camLag.y += (sY - camLag.y) * kLag; camLag.z += (sZ - camLag.z) * kLag;
  camBackLag += (backNow - camBackLag) * kLag;
  // позиция: сзади по курсу + вверх (угол ~30–35°, не птичий глаз); офсет сглажен относительно корабля (повороты мягкие)
  const want = _camWant.set(-ox * camBackLag, -oz * camBackLag + CAM_UP_NOW, -oy2 * camBackLag);
  if (!camInit) { camRel.copy(want); camLag.set(0, 0, 0); camBackLag = backNow; camInit = true; }
  camRel.lerp(want, kLag);
  camZoom = smoothZoom(camZoom, camZoomT, dt);   // t1364u: весь офсет камеры (назад + вверх + снос) и точка взгляда ×camZoom от корабля — кадр тот же, корабль дальше
  camPos.set(S.x + (camRel.x + camLag.x) * camZoom, S.z + (camRel.y + camLag.y) * camZoom, S.y + (camRel.z + camLag.z) * camZoom); camera.position.copy(camPos);
  if (free) camera.lookAt(S.x, S.z, S.y);
  else {
    // смотрим вперёд и чуть вниз: корпус уезжает вниз кадра, выше середины — чистое небо под прицел
    const lookDrop = boosting ? 9 : (moving ? 8 : 7.5);
    _camLook.set(S.x + f.x * CAM_LOOK * camZoom, S.z + (f.z * CAM_LOOK - lookDrop) * camZoom, S.y + f.y * CAM_LOOK * camZoom); camera.lookAt(_camLook);
  }
  keepShipInFrame(free);
  keepCamOutOfHull(free);
  // t1443u: рубки — свой корабль всегда виден, чужие с гистерезисом; после финальной позиции камеры (включая отъезд у корпуса и форсаж)
  try {
    if (nftMesh && nftMesh.visible) NFT.updateBridgeLod(nftMesh, camera, true);
    for (const p of peers.values()) { const m = p.g && p.g.userData && p.g.userData.nftMesh; if (m) NFT.updateBridgeLod(m, camera, false); }
  } catch (_) {}
  dust.position.copy(camera.position); sky.update(camera);   // t1399u: ближняя пыль — параллакс
  if (flashT > 0 && (flashT -= dt) <= 0) flash.style.opacity = 0;
  if ((hudT -= dt) <= 0 || fixedDt) { hud(); hudT = 0.1; }
  camera.updateMatrixWorld(); tickAimLock(); updateLockMark(); syncCrosshair(dt);   // t857u: пиппер — каждый кадр, по матрице этого кадра
  placeLabels();   // t1536u: подписи Eye/доков каждый кадр, после матрицы камеры (раньше 10 Гц из hud() → рывки)
  drawRadar();
  // t1663u: menu open over a still-visible sector — render at most every other frame
  if (menuOverlayUp()) {
    _overlay3dOdd ^= 1;
    if (_overlay3dOdd) return;
  } else {
    _overlay3dOdd = 0;
  }
  try { PS_APPEAR && PS_APPEAR.update(); } catch (_) {}
  try { PS_GUARDS && PS_GUARDS.update(); } catch (_) {}
  renderer.render(scene, camera);
}
// t797u: эмбиент у Eye. d — до центра Eye (поверхность ≈616, док R_SHOP 720, сейф R_SAFE 780).
// ≤ EYE_AMB_NEAR — полная громкость; дальше — (1 − smoothstep)² до 0 на EYE_AMB_FAR (плавно, без щелчков; Web Audio ещё сглаживает τ=0.12 с). t963u: дефолт 2700/15600 (×3).
// ?eyeAmbNear= / ?eyeAmbFar= / ?eyeAmbMax= — подстройка на слух.
const EYE_AMB_NEAR = qn('eyeAmbNear', 2700), EYE_AMB_FAR = Math.max(EYE_AMB_NEAR + 100, qn('eyeAmbFar', 15600)), EYE_AMB_MAX = Math.max(0, Math.min(1, qn('eyeAmbMax', 0.32)));   // t963u: ×3 (было 900/5200)
function eyeProx(d) {   // t900u: огибающая близости к Eye 0..1 (FAR → 0, NEAR → 1), та же, что у эмбиента
  const u = Math.max(0, Math.min(1, (d - EYE_AMB_NEAR) / (EYE_AMB_FAR - EYE_AMB_NEAR))), g = 1 - u * u * (3 - 2 * u);
  return g * g;
}
function eyeAmbLevel(d) { return EYE_AMB_MAX * eyeProx(d); }
// t900u: кроссфейд у Eye — музыка охоты уходит, когда входит дрон Eye, и наоборот. duck = 1 − EYE_MUSIC_DUCK·prox
// (prox — та же огибающая NEAR/FAR). ?eyeMusicDuck=0 — выкл, 1 — до тишины у NEAR (по умолчанию), 0.9 — оставить 10 %.
const EYE_MUSIC_DUCK = Math.max(0, Math.min(1, qn('eyeMusicDuck', 1)));
const EYE_MIX = { prox: 0, duck: 1, d: null, hunt: 0 };   // последний расчёт (для отладки: __hunt.eyeMix)
// t868u/t870u: радар бродячего стража (25-roamer-radar, вариант B t866). Только бродячие Wardspike (не стража клада), живые.
// t870u (капитан): звук появляется с дистанции ВИЗУАЛЬНОГО обнаружения — корпус бродяги рисуется с R_GUARD_DRAW (5000, ?guardDraw=),
// у бродяг тумана нет (guardSeen). Громкость — по дистанции до корпуса: линейно в дБ от −ROAM_RADAR_DB (на R_GUARD_DRAW) до 0 дБ
// (≤ ROAM_RADAR_NEAR = R_AGGRO, дальность огня) × ROAM_RADAR_MAX; дальше R_GUARD_DRAW — тишина. В погоне за мной — не тише ROAM_RADAR_CHASE.
// Стерео: панорама по пеленгу корпуса относительно корабля — pan = (вектор на стража · вектор «вправо» корабля) / дистанция
// (справа +1, слева −1, спереди/сзади/сверху → 0), StereoPannerNode в sfx.js. Уровень и панорама — от БЛИЖАЙШЕГО живого бродяги (одна петля).
// ?roamRadarNear= / ?roamRadarMax= / ?roamRadarDb= — подстройка на слух.
const ROAM_RADAR_NEAR = Math.min(R_GUARD_DRAW - 100, qn('roamRadarNear', R_AGGRO)), ROAM_RADAR_MAX = Math.max(0, Math.min(1, qn('roamRadarMax', 0.6))), ROAM_RADAR_DB = Math.max(6, qn('roamRadarDb', 30)), ROAM_RADAR_CHASE = 0.8;
const ROAM_RR = { lvl: 0, pan: 0, d: null, k: null };   // последний расчёт (для тестов / отладки)
function roamRadarDb(d) {   // множитель громкости 0..1 по дистанции до корпуса
  if (!(d <= R_GUARD_DRAW)) return 0;
  const u = Math.max(0, Math.min(1, (d - ROAM_RADAR_NEAR) / (R_GUARD_DRAW - ROAM_RADAR_NEAR)));
  return Math.pow(10, -ROAM_RADAR_DB * u / 20);
}
function roamRadar() {
  ROAM_RR.lvl = 0; ROAM_RR.pan = 0; ROAM_RR.d = null; ROAM_RR.k = null;
  if (!ROAM_ON && !roamNet()) return ROAM_RR;
  let best = null;
  for (const o of roamers) {
    if (o.deadUntil) continue;
    const n = o.n, e = chase.get(n.address), g = e && e.guards[0];
    if (!g || !g.s || !g.s.visible) continue;   // корпус не нарисован → не виден → не слышен
    const r = rel(n), dx = r.dx + g.ox, dy = r.dy + g.oy, dz = r.dz + g.oz, d = Math.hypot(dx, dy, dz);
    if (d > R_GUARD_DRAW && !e.active) continue;
    if (!best || d < best.d) best = { d, dx, dy, e, k: o.k };
  }
  if (!best) return ROAM_RR;
  const rt = right(), lvl = Math.max(roamRadarDb(best.d), best.e.active ? ROAM_RADAR_CHASE : 0);
  ROAM_RR.lvl = ROAM_RADAR_MAX * lvl; ROAM_RR.pan = Math.max(-1, Math.min(1, (best.dx * rt.x + best.dy * rt.y) / Math.max(1, best.d))); ROAM_RR.d = best.d; ROAM_RR.k = best.k;
  return ROAM_RR;
}
const roamRadarLevel = () => roamRadar().lvl;
// t815u: окна, где играет музыка меню «Глубина» (C, 24 с петля). MENU_MUSIC_LVL 0.65 ≈ −3.7 дБ: мастер C громче space-calm (−15.3 vs −19.0 LUFS).
const MENU_MUSIC_UI = ['start', 'roleBox', 'mainMenu', 'soundBox', 'statsBox', 'profileBox', 'deathBox', 'summary', 'authBox', 'ticketBox', 'mintBox'];
const MENU_MUSIC_LVL = Math.max(0, Math.min(1, qn('menuMusic', 0.65)));
// петли звука: тяга при движении, тихий гул корпуса/сектора в мире; в меню и вне охоты — тишина
function updateSfxLoops() {
  const menu = payPending || ['mainMenu', 'soundBox', 'statsBox', 'profileBox', 'ticketBox', 'authBox', 'mintBox'].some(id => { const e = $(id); return e && e.style.display === 'flex'; });
  const inWorld = S.started && !S.ended && !menu && !document.hidden;
  const v = Math.hypot(S.vx, S.vy, S.vz), push = keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD') || touchThrusting() || !!S.auto;
  const boostOn = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchBoosting();
  sfxLoop('thrust', inWorld && ship.visible && push ? (boostOn ? 0.55 : 0.35) : inWorld && ship.visible ? Math.min(0.12, v / 600) : 0);
  sfxLoop('hull', inWorld && ship.visible ? 0.16 : 0);
  sfxLoop('sector', inWorld ? (safeNow ? 0.05 : 0.12) : 0);
  const eyeD = world.eye && S.started && !S.ended ? rel(world.eye).d : null, eyeP = eyeD == null ? 0 : eyeProx(eyeD);
  sfxLoop('eyeAmb', inWorld && eyeD != null ? EYE_AMB_MAX * eyeP : 0);   // t797u: жуткий дрон Eye, громче ближе
  { const q = inWorld && !S.dead ? roamRadar() : null; try { window.Sfx && window.Sfx.loop('roamRadar', q ? q.lvl : 0, q ? q.pan : 0); } catch (_) {} }   // t870u: сонар ближайшего видимого бродяги — громкость по дистанции, стерео по пеленгу
  // фоновая музыка (t815u): два трека с кроссфейдом. Любое меню/экран вне полёта — старт, выбор роли, хаб (mainMenu), «Звук», «Статистика»,
  // «Профиль», пауза, панель гибели, билет, минт, вход, итог — и всё вне охоты (до старта / после конца) → «Глубина» (menu-glubina-loop).
  // В полёте/зрителем без открытых окон → space-calm-loop. Вкладка скрыта — тишина. Старт только после первого жеста (как SFX).
  // t973u: payPending / открытый билет — всегда меню (даже если S.started уже true на кадр раньше оверлея)
  const ticketUp = (() => { const e = $('ticketBox'); return !!(e && e.style.display === 'flex'); })();
  const menuUi = !S.started || S.ended || payPending || ticketUp || MENU_MUSIC_UI.some(id => { const e = $(id); return e && e.style.display === 'flex'; });
  const huntLvl = document.hidden || menuUi ? 0 : 1;
  // t853u: билет куплен → startSession → S.started: «Глубина» уходит (линейно 2.8 с), охота входит (2.2 с) — кроссфейд в sfx.js.
  // Если трек охоты ещё качается/декодируется — меню держим, пока он не готов (без провала в тишину); нет файла — как раньше, тишина.
  const hm = (window.Sfx && window.Sfx.musicState) || null, huntPending = huntLvl > 0 && hm && !hm.loaded && !hm.failed;
  const menuLvl = document.hidden || (!menuUi && !huntPending) ? 0 : MENU_MUSIC_LVL;
  try { window.Sfx && window.Sfx.music && window.Sfx.music(huntLvl); } catch (_) {}
  // t900u: duck охоты у Eye — только в полёте; в меню/скрытой вкладке замораживаем (охоту и так уводит кроссфейд 2.8 с, без «всплеска»)
  if (huntLvl > 0) { EYE_MIX.d = eyeD; EYE_MIX.prox = eyeP; EYE_MIX.duck = 1 - EYE_MUSIC_DUCK * eyeP; try { window.Sfx && window.Sfx.musicDuck && window.Sfx.musicDuck(EYE_MIX.duck); } catch (_) {} }
  EYE_MIX.hunt = huntLvl * EYE_MIX.duck;
  try { window.Sfx && window.Sfx.menuMusic && window.Sfx.menuMusic(menuLvl); } catch (_) {}
}
document.addEventListener('visibilitychange', () => { try { updateSfxLoops(); } catch (_) {} });   // rAF спит во фоне — заглушить музыку и петли сразу
function loop(now) { frame(now); requestAnimationFrame(loop); }
requestAnimationFrame(loop);
// для автотестов / скриншотов
// t2497: waiting block after payment (lobby -> verify -> hunt start). The sector (canvas, HUD) stays hidden until the map is built,
// treasures are placed (and their capsules built), and two snapshots have arrived after the hunt phase began. Failsafe 15 s.
// ---- t2631: session names. The hub names a hunt S<sid>; the node core names the same hunt <seed>#N (hunt #114: 'S114' vs '<seed>#1').
//   v7's paidLatch/liveHuntHold compared them with === and dropped the revoke hold mid-hunt. Two names match when equal, or when exactly one of
//   them is a core name (the pair cannot be told apart, the 40 min seat TTL + the hub phase messages retire stale seats). sh-cluster.js now
//   also rewrites every node message to S<sid>.
function sessSame(a, b) {
  if (!a || !b || a === b) return true;
  const ha = /^S\d+$/.test(String(a)), hb = /^S\d+$/.test(String(b));
  return ha !== hb;
}
// ---- t2631: no world without a confirmed seat. Space/flight is shown only while the node welcome of THIS socket confirmed the seat
//   (net.nodeWs === net.ws) and the cluster link is live. Otherwise (parked / denied / dropped / not yet acked) a 'reconnecting' cover
//   hides the sector and the client keeps nudging the bridge. Menu (Esc) and Q stay available; nothing is sent to the node meanwhile.
const SEATGATE = { armAt: 0, on: false, since: 0, nudgeAt: 0, css: false, joinAt: 0, joinBackoff: 2000, refused: null };
// t3047: persistent sector, tab refreshed with a seat: the node's ps-welcome of THIS socket is the seat confirmation. Until it arrives (or is refused) the gate covers the sector
//   (7 s grace, then the honest «connecting» text, nudge + signed _join with backoff). The seat and the personal timer live on the node, the sector keeps running.
const PS_RESUME_GRACE_MS = 7000;
function psResumeWaiting() { try { return !!(PS_MODE && S && S.started && !S.ended && !S.dead && ROLE === 'hunter' && S.role !== 'spectator' && !PS_MODE.isActive() && psSeatListed()); } catch (_) { return false; } }
function seatGateExpected() {
  try {
    if (NET_OFF || !S || !S.started || S.ended || S.dead) return false;
    if (psResumeWaiting()) return true;
    if (S.phase !== 'hunt' && S.phase !== 'extract') return false;
    if (S.role === 'spectator') return false;
    return S.role === 'hunter' || paidLatch(net.session || '');
  } catch (_) { return false; }
}
function seatYouOk(you) {
  if (!you || typeof you !== 'object') return false;
  if (!you.address) return false;
  const mine = (typeof MY === 'function' && MY()) || (AUTH && AUTH.address) || '';
  if (mine && you.address !== mine) return false;
  let want = '';
  try { const v = readWaitSeat(); want = (v && v.session) || ''; } catch (_) {}
  want = want || (net && net.session) || '';
  const got = you.session || (net && net.session) || '';
  return sessSame(want, got);   // t2631b: S<sid> vs '<seed>#N' is the same hunt
}
function seatConfirmed() {
  const ws = net && net.ws;
  if (PS_MODE && PS_MODE.isActive()) return !!(ws && ws.readyState === 1 && ws.live !== false);   // t3047: persistent: ps-welcome of the live socket (ps-exit / refusal clears it)
  return !!(ws && ws.readyState === 1 && net.ok && net.nodeWs === ws && ws.live !== false && seatYouOk(net.you));
}
function seatGateEnsure() {
  if (!SEATGATE.css) {
    SEATGATE.css = true;
    const st = document.createElement('style'); st.id = 'seatGateCss';
    st.textContent = '#seatGate{position:fixed;inset:0;z-index:12;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;background:#03060c;color:#cfefff;font:500 15px/1.4 system-ui,sans-serif;text-align:center}'
      + 'body.seatgate #seatGate{display:flex}body.seatgate canvas#gl{visibility:hidden!important}'
      + '#seatGate .sgT{font-size:18px;font-weight:700;letter-spacing:.04em}#seatGate .sgS{opacity:.78;max-width:440px}'
      + '#seatGate .sgD{width:28px;height:28px;border-radius:50%;border:3px solid rgba(70,232,255,.3);border-top-color:#46e8ff;animation:sgSpin 1s linear infinite}'
      + '@keyframes sgSpin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){#seatGate .sgD{animation:none}}'
      + '#authLossBar{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:9400;max-width:min(94vw,640px);display:none;gap:10px;align-items:center;padding:8px 12px;border-radius:10px;border:1px solid rgba(255,196,90,.7);background:rgba(20,12,3,.94);color:#ffe2a8;font:500 13px/1.35 system-ui,sans-serif}'
      + '#authLossBar.on{display:flex}#authLossBar button{flex:none;cursor:pointer;border:1px solid rgba(255,196,90,.7);background:transparent;color:#ffe2a8;border-radius:6px;padding:2px 10px;font:inherit}';
    document.head.appendChild(st);
  }
  let el = document.getElementById('seatGate');
  if (!el) {
    el = document.createElement('div'); el.id = 'seatGate'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    const d = document.createElement('div'); d.className = 'sgD';
    const t = document.createElement('div'); t.className = 'sgT';
    const s = document.createElement('div'); s.className = 'sgS';
    el.append(d, t, s); document.body.appendChild(el);
  }
  return el;
}
function seatGateSet(noSeat) {
  const el = seatGateEnsure(), I = globalThis.SpaceHuntI18n;
  el.querySelector('.sgT').textContent = I.t('seat.gate.title');
  el.querySelector('.sgS').textContent = SEATGATE.refused ? I.t('ps.resume.refused', { p0: SEATGATE.refused }) : I.t(noSeat ? 'seat.gate.noseat' : 'seat.gate.sub');
}
function seatGateHide() {
  SEATGATE.on = false; SEATGATE.since = 0; SEATGATE.joinAt = 0; SEATGATE.joinBackoff = 2000; SEATGATE.refused = null; try { document.body.classList.remove('seatgate'); } catch (_) {}
}
function seatGateTick(force) {
  try {
    if (psResumeSince && (!S.started || S.ended)) psResumeSince = 0;
    else if (psResumeSince && !PS_MODE.isActive() && !psSeatListed() && performance.now() - psResumeSince >= PS_RESUME_GRACE_MS) { try { console.warn('[ps] entered without a node-confirmed seat: back to the menu'); } catch (_) {} exitToMainMenu(); return; }   // t3050: no welcome and no listed seat after the grace -> menu (psDropLatch via PS_MODE.reset)
    const now = Date.now();
    if (!seatGateExpected()) { if (SEATGATE.on) seatGateHide(); SEATGATE.armAt = 0; return; }
    if (seatConfirmed()) { if (SEATGATE.on) { seatGateHide(); try { log(globalThis.SpaceHuntI18n.t('seat.gate.ok'), 'grn'); } catch (_) {} } SEATGATE.armAt = now; SEATGATE.joinAt = 0; SEATGATE.joinBackoff = 2000; try { releaseTicketCover(true); window.__hubBg && window.__hubBg.set(false); } catch (_) {} return; }
    if (!SEATGATE.armAt || force) SEATGATE.armAt = force ? now - 2500 : now;
    const dead = !!(net.rejected || net.kicked || net.locked || net.sessionOver || net.left);
    const ws = net.ws;
    // t2631b: resend signed _join with 2 s, 4 s, then 8 s cap, even while the wait-block still covers the sector
    if (!dead && ws && ws.readyState === 1 && ws.live !== false) {
      if (!SEATGATE.joinAt) { SEATGATE.joinAt = now; SEATGATE.joinBackoff = SEATGATE.joinBackoff || 2000; }
      else if (now - SEATGATE.joinAt >= (SEATGATE.joinBackoff || 2000)) {
        SEATGATE.joinAt = now;
        SEATGATE.joinBackoff = Math.min(8000, (SEATGATE.joinBackoff || 2000) * 2);
        try { if (typeof ws.send === 'function') ws.send(JSON.stringify({ t: '_join' })); } catch (_) {}
      }
    }
    if (now - SEATGATE.armAt < (psResumeWaiting() ? PS_RESUME_GRACE_MS : 2500)) return;   // grace: node switch / first welcome (t3047: 7 s for a persistent resume)
    const hw = document.getElementById('huntWait');
    if (!SEATGATE.on && !(hw && hw.classList.contains('on'))) {   // the wait block (t2497) already covers the sector and retries itself
      SEATGATE.on = true; SEATGATE.since = now; document.body.classList.add('seatgate');
      try { if (document.pointerLockElement) { _selfUnlock = performance.now(); document.exitPointerLock(); } } catch (_) {}
      try { console.warn('[seat] no confirmed node seat: sector hidden, retrying'); } catch (_) {}
    }
    if (SEATGATE.on) seatGateSet(dead || now - SEATGATE.since > 30000);
    if (!SEATGATE.on) return;
    if (now - SEATGATE.nudgeAt >= 6000 && !dead) {
      SEATGATE.nudgeAt = now;
      try {
        if (!ws) { net.retry = 0; netConnect(); }
        else if (typeof ws.nudge === 'function') ws.nudge();
        else if (ws.readyState === 1 && !net.ok) { net.retry = 0; ws.close(); }
      } catch (_) {}
    }
  } catch (_) {}
}
setInterval(seatGateTick, 500);
// t2631: a node socket that is open while nobody plays (menu / results, player chose the hub or exited) must not hold a seat: close it (the leave went out already)
setInterval(() => { try { if ((!S.started || S.ended) && net.ws && net.ok && net.nodeWs === net.ws && !(net.exitAt && Date.now() - net.exitAt < 8000) && !(typeof PS_CLIENT !== 'undefined' && PS_CLIENT && PS_CLIENT.state.active) && FLOW.isFinished(net.session)) { const w = net.ws; net.ws = null; net.ok = false; try { w.close(); } catch (_) {} try { console.warn('[seat] closed idle node socket (menu)'); } catch (_) {} } } catch (_) {} }, 2000);
// ---- t2631: sign-in loss: reason + timestamps for diagnosis (no tokens), a message instead of a bare QR, hold while a paid seat is live
function authLossInfo() {
  let kind = 'ended', qrExp = 0, qrExpired = false, haveLocal = false;
  try {
    const rv = JSON.parse(localStorage.getItem('sh-qr-revoked') || 'null');   // t2802 item 2: the node said a newer sign-in of this wallet replaced this one
    if (rv && (rv.reason === 'superseded' || rv.reason === 'ended') && AUTH && rv.address === AUTH.address && (!rv.sid || !AUTH.sid || rv.sid === AUTH.sid)) { const k = rv.reason === 'ended' ? 'ended' : 'elsewhere'; return { kind: k, text: globalThis.SpaceHuntI18n.t('auth.loss.' + k), qrExp: 0, qrExpired: false, haveLocal: false }; }   // t2802 v2: node 'ended' (logout) is a normal end, not 'elsewhere'
    const s = JSON.parse(localStorage.getItem('sh-qr-session') || 'null');
    haveLocal = !!(s && s.token);
    qrExp = Number(s && s.exp) || 0; qrExpired = !!(qrExp && qrExp <= Date.now());
    if (!haveLocal) kind = 'missing';
    else if (qrExpired) kind = 'expired';
    else if (AUTH && ((s.address && AUTH.address && s.address !== AUTH.address) || (s.sid && AUTH.sid && s.sid !== AUTH.sid))) kind = 'sid';
    else kind = 'other';
  } catch (_) { kind = 'missing'; }
  return { kind, text: globalThis.SpaceHuntI18n.t('auth.loss.' + kind), qrExp, qrExpired, haveLocal };
}
function authLossRecord(info, patch) {
  try {
    const prev = JSON.parse(localStorage.getItem('hunt.authLoss') || 'null');
    const rec = Object.assign((prev && !prev.recoveredAt && Date.now() - prev.at < 30 * 60 * 1000) ? prev : { at: Date.now() }, {
      kind: info.kind, qrExp: info.qrExp, qrExpired: info.qrExpired, haveLocal: info.haveLocal,
      phase: S && S.phase || null, role: S && S.role || null, session: net && net.session || null, seatLive: !!liveHuntHold(), ua: 'web' }, patch || {});
    localStorage.setItem('hunt.authLoss', JSON.stringify(rec));
    const log = JSON.parse(localStorage.getItem('hunt.authLossLog') || '[]'); log.push({ at: Date.now(), kind: info.kind, held: !!(patch && patch.heldAt), applied: !!(patch && patch.appliedAt) }); localStorage.setItem('hunt.authLossLog', JSON.stringify(log.slice(-8)));
  } catch (_) {}
}
// t2714u: authLossBar removed (no auth UI over a seat/hunt)
function authLossNote() {
  try {
    const r = JSON.parse(localStorage.getItem('hunt.authLoss') || 'null');
    if (!r || r.recoveredAt || AUTH || Date.now() - r.at > 15 * 60 * 1000) return '';
    const d = new Date(r.at), hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return globalThis.SpaceHuntI18n.t('auth.loss.' + r.kind) + ' ' + globalThis.SpaceHuntI18n.t('auth.loss.signin') + ' (' + hh + ')';
  } catch (_) { return ''; }
}
// t2714u: ONE paid-seat source = FLOW.seat (t2704u ledger/auth proof, ticket-ok, node you/seat). No sessionStorage seat, no idle hold, no latch.
function setWaitSeat(session) { try { FLOW.paid(session || net.session || FLOW.sid, 'ticket'); } catch (_) {} }
function clearWaitSeat() { try { document.body.classList.remove('huntwait-boot'); } catch (_) {} }
function readWaitSeat() { return FLOW.paidHere() && FLOW.phase !== FPH.END ? { session: 'S' + FLOW.sid, address: (AUTH && AUTH.address) || '' } : null; }
function waitSeatOn() { return readWaitSeat(); }
function paidLatch(sess) { if (!FLOW.paidHere() || FLOW.phase === FPH.END) return false; const n = fSid(sess); return !n || n === FLOW.sid; }
function huntSnapCount(m) {   // 3/3 sync step: node snapshots of the running hunt
  if (!m || (m.t !== 'pstate' && m.t !== 'roamers' && m.t !== 'welcome') || S.phase !== 'hunt') return;
  const now = performance.now(); if (!HW.firstSnap) HW.firstSnap = now; if (now - HW.lastSnap >= 80) HW.snaps++; HW.lastSnap = now;
}
// Same split and XAH formatting as renderStats / the HUD bank card (placed = this hunt, nextHunt = reserve).
function waitFmtAmounts() {   // t2714u: the one pot (FLOW.pot = potModel of the node ledger view): tickets / carried
  const p = FLOW.pot; if (!p) return { treasure: '', bank: '' };
  const tag = () => { try { return globalThis.SpaceHuntI18n.localeTag(); } catch (_) { return 'en-GB'; } };
  const fx = v => v.toLocaleString(tag(), { maximumFractionDigits: 2, minimumFractionDigits: 0 }) + ' XAH';
  return { treasure: fx(p.ticketsXah), bank: fx(p.carriedXah) };
}
function waitPilot() {
  try { const a = (AUTH && AUTH.address) || (typeof MY === 'function' && MY()) || ''; return a ? pilotLabel(a) : ''; } catch (_) { return ''; }
}
function huntWaitInfo() {   // t2714u: sync screen = pure view of FLOW for a paid seat of the current sid (LOBBY / VERIFY / HUNT until 3/3)
  if (typeof PS_MODE !== 'undefined' && PS_MODE && PS_MODE.suppressesLegacyRound()) { HW.since = 0; return { active: false }; }
  const ph = FLOW.phase, sess = 'S' + FLOW.sid;
  const seat = !S.ended && !S.dead && FLOW.paidHere() && (ph === FPH.LOBBY || ph === FPH.VERIFY || ph === FPH.HUNT) && !FLOW.isFinished(FLOW.sid);
  if (!seat) { HW.since = 0; return { active: false }; }
  if (ph === FPH.HUNT && HW.readyFor === sess) return { active: false };
  const now = performance.now();
  if (ph === FPH.HUNT && !HW.since) HW.since = now;
  const built = net.treasureSig != null && !lootBuildQ.length && !world.treasures.some(n => n._lootPending);
  const steps = { map: !!(S.started && !net.rejected), treasure: (ph === FPH.VERIFY || ph === FPH.HUNT) && built, sync: ph === FPH.HUNT && HW.snaps >= 2 };
  if (ph === FPH.HUNT && steps.map && steps.treasure && steps.sync) { HW.readyFor = sess; return { active: false }; }
  const R = net.rules || {}, lob = R.lobbyMs != null ? R.lobbyMs : C.LOBBY_MS, ver = R.verifyMs != null ? R.verifyMs : C.VERIFY_MS;
  const v = FLOW.clockView();
  let ms = null, frac = 0, phase = 'lobby';
  try { FLOW.setRules({ verifyMs: ver }); } catch (_) {}
  if (v.kind === 'start') { ms = v.start != null ? v.start : v.ms; frac = Math.min(1, ms / (lob + ver)); phase = 'lobby'; }   // t2721u: FLOW.startLeft() (lobby + K landing + verify), was lobby + ver
  else if (v.kind === 'closed') { ms = v.start != null ? v.start : null; frac = ms != null ? Math.min(1, ms / (lob + ver)) : 0; phase = 'verify'; }   // K landing: the estimate keeps counting (was '--:--')
  else if (v.kind === 'held') { ms = null; frac = 0; phase = 'held'; }   // t2800 v3: node kHeld — no countdown
  else if (v.kind === 'launch') { ms = 0; phase = 'launch'; }   // verify over, hunt not yet: «Starting hunt…», not the verify chip
  else if (v.kind === 'end') { ms = null; phase = 'hunt'; }
  const amt = waitFmtAmounts();
  let ship = ''; try { ship = hull().name || ''; } catch (_) {}
  try { if (hullGrant && hullGrant.sid === (Number(FLOW.sid) || 0)) ship = grantText(grantName(hullGrant), hullGrant) || ship; } catch (_) {}   // t2801: the hull the node granted (name hp/max), not the client's guess
  return { active: true, n: String(FLOW.sid || ''), phase, ms, frac, steps, treasure: amt.treasure, bank: amt.bank, pilot: waitPilot(), ship, retry: ph === FPH.HUNT && HW.since > 0 && now - HW.since > HUNT_PREP_STUCK_MS, note: waitTroubleNote(), hullNote: nftPendText(), stalled: !!(v.kind === 'held' && v.stalled) };   // t2800 (f): was retry:false, note:'' (a stuck verify / prep looped silently)
}
const HUNT_PREP_STUCK_MS = 30000;   // t2800 (f): sector prep (map / treasure / sync) not 3/3 this long after the hunt started -> the existing 'still syncing — retrying' note
const HELD_TEXT = { leader: 'hunt.wait.heldLeader', presence: 'hunt.wait.heldPresence', 'k-submit': 'hunt.wait.heldKSubmit', 'start-jump': 'hunt.wait.heldKSubmit' };   // t2801: node kHeld code (or the client's startAt-jump guard) -> text
function waitTroubleNote() {   // t2800 v3: FLOW.startTrouble() is the one owner of the verdict (node kHeld first; the client restart/timeout check only for older nodes); this only words it
  const st = FLOW.startTrouble(); if (!st) return '';
  const I = globalThis.SpaceHuntI18n;
  if (st.kind === 'held') return st.stalled && st.refundAtLedger ? I.t('hunt.wait.heldStalledLedger', { p0: st.refundAtLedger }) : st.stalled ? I.t('hunt.wait.heldStalled')   // t2801 v2: refund line only when stalled && refundAtLedger; stalled without a ledger -> 'will be refunded automatically'
    : I.t(HELD_TEXT[st.code] || 'hunt.wait.heldJoinOver') + (st.reason ? ' (' + st.reason + ')' : '');
  return I.t(st.code ? 'hunt.wait.verifyStuckCode' : 'hunt.wait.verifyStuck', { p0: st.code });
}
function huntWaitReleased() { try { flash.innerHTML = ''; flash.style.opacity = 0; flashT = 0; } catch (_) {} }   // t2515: no stale «waiting for hunters» chip after entry
createHuntWaitBlock({ getInfo: huntWaitInfo, onRelease: huntWaitReleased, t: (k, a) => globalThis.SpaceHuntI18n.t(k, a) });

window.__hunt = { huntExitFinal, psSeatListed, psResumeWaiting, autoEnterPaidSeat, PS_RESUME_GRACE_MS, idleCd: () => idleCd, idleUi: () => idleUi, authRevoked, liveHuntHold, seatGateTick, seatConfirmed, SEATGATE, sessSame, authLossInfo, huntWaitInfo, paidLatch, readWaitSeat, lastLiveHunterKnown, sendExplicitLeave, noteHuntSnap, exitToMainMenu, lifeNoteLost, HW, setWaitSeat, clearWaitSeat, waitFmtAmounts, mintSupplyFetch, mintSupplyWatch, mintSupplyStop, get mintSupply() { return mintSupplyLast; },  lootCaps, guardSeen, LOOT_FOG_U, get AUTH() { return AUTH; }, openMint, closeMint, ticketGated, applyTicketGate, openProfile, get profile() { return profile; }, get ownedShips() { return owned; }, myNick, NFT_SHIP_OWNERSHIP_STUB, ravenPaintTex, camera, scene, renderer, segHitsShip, shipBox, hullBox, shipHull, get hull() { return hull(); }, ship, HB_PAD, BIO_SCALE, HIT_ZONE, get camZoom() { return camZoom; }, get camZoomTarget() { return camZoomT; }, setCamZoom: z => { camZoomT = wheelZoom(z, 0); return camZoomT; }, CAM_ZOOM_DEFAULT, CAM_ZOOM_MIN, CAM_ZOOM_MAX, get myHitBox() { return shipBox(ship); }, peerBox: a => { const p = peers.get(a); return p && p.g ? shipBox(p.g.userData.body) : null; }, get shipSkin() { return { bio: !!(localBio && localBio.visible), def: shipDefault.visible, nft: shipNft.visible && nftDef ? nftDef.id : 0, base: !!(baseMesh && baseMesh.visible && shipNft.visible), captain: CAPTAIN_SHIP_ADDR }; }, get baseShip() { return Object.assign({ active: baseOn(), shot: BASE_SHOT, dmg: dmgOut() }, BASE_STATS); }, get nftShip() { return nftDef ? Object.assign({ active: nftActive(), shot: nftShot, dmg: dmgOut() }, nftStats) : null; }, applyNftShipSkin, buildNftShip: NFT.buildNftShip, nftCatalog: NFT.listShips(), NFT, dmgOut, boltSpeed, makePeerShip, upsertPeer, fireComet, fireTxComet, arcMat, get arcGeo() { return arcGeo; }, get arcEdgeCount() { return arcEdgeCount; }, updateEdgeFx, get txFeedOk() { return txFeedOk; }, get txCometCount() { return txCometCount; },  planetR, solids, collidePlanets,  net, peers, onNet, sendState, get netT() { return netT; }, get bank() { return bank; }, R_SAFE, eyeAmbLevel, eyeProx, EYE_MIX, EYE_MUSIC_DUCK, roamRadarLevel, roamRadar, ROAM_RR, BANK_BOOKS, unloadCargo, releaseDue, get safe() { return safeNow; }, S, C, get world() { return world; }, R_SHOP, R_AGGRO, ROAM_SPOT, ROAM_LOSE, R_HIT, PLAYER_HP, GUARD_HP, DMG_OUT, DMG_IN, GUARD_FIRE, chase, roamers, get roamNet() { return roamNet(); }, applyRoamSnap, roamFireQ, onRoamFire, netGuardT, applyGhp, spawnVisBolt, shots, gshots, booms, farBooms, spawnGuardExplode, spawnFarBoomDots, boomAhead, pickGuard, damagePlayer, restartSession, showDeathPanel, hideDeathPanel, dieOnline, lootNearest, get volley() { return volley; }, get HOME() { return HOME; }, attack, startSession, endSession, showMainMenu, openStats, renderMine, lifeGet, get dock() { return curDock; }, sim(sec, dt = 1 / 60) { for (let t = 0; t < sec; t += dt) frame(0, dt); }, clickDock(a) { const b = document.querySelector(`#dock [data-a="${a}"]`); if (b && !b.disabled) { b.click(); return true; } return false; } };

// t1061: телефон — fullscreen в landscape во время охоты + подсказка «поверни»
(function phoneLandscapeFS() {
  const NOFS = qs.get('nofullscreen') === '1' || qs.get('fs') === '0';
  const NOHINT = qs.get('rothint') === '0';
  const isPhone = () => window.__deviceClass === 'phone';
  const inHunt = () => document.body.classList.contains('inhunt');
  const land = () => (screen.orientation && screen.orientation.type) ? screen.orientation.type.startsWith('landscape') : innerWidth > innerHeight;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  let wasHunt = false, hintShown = false, hintTimer = 0, fsByUs = false;
  function reqFS() {
    if (NOFS || fsEl()) return;
    const d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!f) return;
    try { const p = f.call(d, { navigationUI: 'hide' }); fsByUs = true; if (p && p.catch) p.catch(() => { fsByUs = false; }); } catch (_) { fsByUs = false; }
    try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (_) {}
  }
  function exitFS() {
    if (!fsByUs || !fsEl()) { fsByUs = false; return; }
    fsByUs = false;
    try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (_) {}
  }
  function hint(on) {
    const el = document.getElementById('rotHint'); if (!el) return;
    el.classList.toggle('on', !!on);
    clearTimeout(hintTimer);
    if (on) hintTimer = setTimeout(() => el.classList.remove('on'), 6000);
  }
  function tick() {
    const h = isPhone() && inHunt();
    if (h && !wasHunt) { hintShown = false; if (!land() && !NOHINT) { hint(true); hintShown = true; } else reqFS(); }
    if (!h && wasHunt) { hint(false); exitFS(); }
    wasHunt = h;
  }
  function onRotate() {
    if (!(isPhone() && inHunt())) return;
    if (land()) { hint(false); reqFS(); }
  }
  setInterval(tick, 400);
  try { screen.orientation && screen.orientation.addEventListener('change', () => setTimeout(onRotate, 120)); } catch (_) {}
  addEventListener('orientationchange', () => setTimeout(onRotate, 120));
  addEventListener('resize', () => { if (isPhone() && inHunt() && land()) hint(false); });
  // жест пользователя — браузеры дают FS только из тапа: первый тап в охоте в landscape
  addEventListener('touchend', (e) => { if (e.target && e.target.closest && e.target.closest('#tGyro, #tBoost, .tBtn')) return; if (isPhone() && inHunt() && land() && !fsEl()) reqFS(); }, { passive: true });
  document.addEventListener('click', (e) => { const el = document.getElementById('rotHint'); if (el && el.contains(e.target)) { hint(false); if (land()) reqFS(); } });
  document.addEventListener('touchend', (e) => { const el = document.getElementById('rotHint'); if (el && el.classList.contains('on') && el.contains(e.target)) hint(false); }, { passive: true });
})();

// persistent sector (prototype copy): variant 2 appearance for treasures and temporary docks that appear while playing.
let PS_GUARDS = null;
try {
  PS_GUARDS = attachGuardAppearance(THREE, scene, { treasureGroups, orbsByAddr, chase, roamers });
  window.__psGuards = PS_GUARDS;
  // treasure appeared (holder had no capsule, now has one) -> its guards assemble at the same moment; baseline rules as appearance-v2
  const psGHad = new Map(); let psGCopies = null, psGBaseAt = null, psGBase = true;
  PS_GUARDS.scan = () => {
    const now = performance.now() / 1000, any = [...treasureGroups.values()][0]; if (!any) return;
    if (psGCopies !== any) { psGCopies = any; psGBase = true; psGBaseAt = now; }
    const capOf = h => h.children.find(c => c.userData && c.userData.baseY != null);
    for (const [addr, hs] of treasureGroups) {
      const filled = hs.some(h => !!capOf(h)), was = psGHad.get(addr); psGHad.set(addr, filled);
      if (!psGBase && filled && was === false) PS_GUARDS.startTreasureGuards(addr, now);
    }
    for (const a of [...psGHad.keys()]) if (!treasureGroups.has(a)) psGHad.delete(a);
    if (psGBase && now - psGBaseAt > 3) psGBase = false;
  };
  const psGUpd = PS_GUARDS.update; PS_GUARDS.update = () => { PS_GUARDS.scan(); psGUpd(); };
} catch (e) { PS_GUARDS = null; }
let PS_APPEAR = null;
try {
  PS_APPEAR = attachAppearance(THREE, scene, {
    treasureGroups,
    planetOf: a => copies.map(cp => cp.children.find(g => g.userData && g.userData.psAddr === a)).filter(Boolean),
    tempDockList: () => (TEMP && Array.isArray(TEMP.list)) ? TEMP.list : [],
  });
  window.__psAppear = PS_APPEAR;
  // local preview / recording only (?psPreview=1): keys 7 / 8 replay variant 2 on the game's own nearest treasure / home dock
  if (qs.get('psPreview') === '1') {   // qs is read before the address bar is cleaned to '/'
    window.__psPreview = code => previewKey({ code });
    const previewKey = e => {
      const now = performance.now() / 1000, fx = PS_APPEAR && PS_APPEAR.fx; if (!fx) return;
      if (e.code === 'Digit7') for (const hs of treasureGroups.values()) { if (!hs.some(h => h.children.length)) continue;
        for (const h of hs) { const v = new THREE.Vector3(); h.getWorldPosition(v); const c = h.children.find(o => o.userData && o.userData.baseY != null); if (c) v.y += c.userData.baseY || 0; fx.start('treasure', [h], v, c && c.userData.bob ? c.userData.bob / 0.04 : 25, now); } break; }
      if (e.code === 'Digit9') {   // 18.12 18:43 preview: treasure + its guards appear together (variant 2)
        for (const [addr, hs] of treasureGroups) { if (!hs.some(h => h.children.length)) continue; window.__psPreview('Digit7'); if (PS_GUARDS) PS_GUARDS.startTreasureGuards(addr); break; } }
      if (e.code === 'Digit0' && PS_GUARDS) {   // 18.12 18:43 preview: roaming guard reappears (variant 2)
        const o = roamers.find(x => !x.deadUntil) || roamers[0]; if (o) { const n = o.n; S.x = C.wrap(n.x + 260); S.y = C.wrap(n.y + 200); S.z = n.z; PS_GUARDS.startRoamer(o.k); } }
      if (e.code === 'Digit8' && HOME) for (const cp of copies) { const g = cp.children.find(g => g.userData && g.userData.psAddr === HOME.address); if (g) { const v = new THREE.Vector3(); g.getWorldPosition(v); fx.start('dock', [g], v, 154, now); } }
    };
    addEventListener('keydown', previewKey);
  }
} catch (e) { PS_APPEAR = null; }

// persistent sector client (protocol shevr-persistent-1): state from the node; appearance events are picked up by PS_APPEAR from the scene itself.
var PS_CLIENT = null;
var PS_MODE = null;
// persistent sector hooks: draw ps-state with the game's own objects; inert until a ps-welcome arrives
function psExitRetry() {   // t3048: ONE owner of the exit re-send: after the final exit (net.left) a ps-state that still arrives means the node kept the seat; <= 6 sends, 1.5 s apart, ends with ps-exit (state.active false)
  if (!net.left || psExitRetry._n >= 6) return;
  const now = performance.now(); if (now - (psExitRetry._at || -1e9) < 1500) return;
  psExitRetry._at = now; psExitRetry._n = (psExitRetry._n || 0) + 1;
  try { netSend({ t: 'leave', final: true, why: 'exit' }, true); } catch (_) {}
}
psExitRetry._n = 0;
function psHp(you) {   // t3051: hp + max from the node (ps-welcome / ps-state), hp never above max
  if (!you) return; if (Number.isFinite(you.max) && you.max > 0) S.psMax = you.max;
  if (Number.isFinite(you.hp)) S.hp = hpCap(you.hp);
}
const PS_HUD = (() => { let prev = null; return (text, warn, extract) => { const el = $('sessionClockTime'), box = $('sessionClock'), lb = $('sessionClockLabel');
    if (!el) return;
    if (text) { if (prev == null) prev = el.textContent; el.textContent = text; el.style.color = warn ? '#ff3344' : ''; if (box) box.classList.toggle('ps-warn', !!warn); if (lb && extract != null) lb.textContent = extract ? 'EXTRACT' : (lb.dataset.psKeep ||= lb.textContent); }
    else if (prev != null) { el.textContent = prev; el.style.color = ''; if (box) box.classList.remove('ps-warn'); prev = null; } }; })();   // personal timer in the game's own clock element
PS_MODE = createPersistentModeController({
  getClient: () => PS_CLIENT,
  getClusterPs: () => globalThis.__shPersistent || null,
  hooks: {
    me: () => MY(),
    applyEnter({ m, spectator, you, role, phase }) {
      net.ok = true;
      S.ended = false; S.dead = false; S.cleared = false;
      S.role = role; S.phase = phase;
      ROLE = role;
      // server-authority combat as the live hunt (authority 2): shots, guard fire and damage are decided by the server
      if (m.rules && m.rules.authority >= 2 && m.connectionRef && m.volleyPlan) {
        net.rules = { ...(net.rules || {}), ...m.rules }; net.epoch = m.epoch ?? 'ps'; net.seq = 0;
        net.connectionRef = m.connectionRef; net.authoritativeNft = m.nft || 0; net.session = m.sid != null ? 'S' + m.sid : (m.session || 'ps'); if (m.sid != null) FLOW.endSid = m.sid;
        net.volleyPlan.clear(); net.volleyPlan.merge(m.volleyPlan, true); net.guardSnap = new Map();
        try { plasmaUI.reset(net.session, m.connectionRef); } catch (_) {}
      }
      try { sessionStorage.setItem('hunt.resuming', '1'); } catch (_) {}
      try { if (!S.started && typeof startSession === 'function') startSession(); } catch (_) {}
      psResumeSince = 0; try { sessionStorage.removeItem('hunt.resuming'); } catch (_) {}   // t3050: welcome arrived, the flag is spent
      // t3049: the server's own position/hp/cargo AFTER startSession (its spawnAt(HOME) would overwrite them): a re-attached seat continues where the node has the ship
      if (you && [you.x, you.y, you.z].every(Number.isFinite)) { S.x = you.x; S.y = you.y; S.z = you.z || 0; S.vx = S.vy = S.vz = 0; S.pin = { x: S.x, y: S.y, z: S.z }; camInit = false; }
      psHp(you);
      if (you && Number.isFinite(you.cargo)) S.cargo = you.cargo;
      if (you && Number.isFinite(you.balance)) S.balance = you.balance;
      psExitRetry._n = 0;
      S.role = role; S.phase = phase; S.ended = false; S.dead = false; S.cleared = false;
      net.lastSent = ''; try { sendState(true); } catch (_) {}   // t3053: push current position to the new leader at once
      try { hideTicket(); } catch (_) {}
      try { clearBuyTicket(); } catch (_) {}
      try { hideMenus(); } catch (_) {}
      try { cloakHuntView(false); } catch (_) {}
      try { window.__hubBg && window.__hubBg.set(false); } catch (_) {}
      try { document.body.classList.remove('huntwait', 'huntwait-boot'); } catch (_) {}
      // the persistent sector starts with no treasures: only ticket treasures (ps-state) exist
      for (const n of [...world.treasures]) { if (n.roam) continue; n.treasure = null; endChase(n.address); refreshTreasure(n); }
      world.treasures = world.treasures.filter(n => n.roam);
      try { syncScreen(); } catch (_) {}
    },
    applySync({ you, text, phase }) {
      if (S.ended) { psExitRetry(); PS_HUD('', false); return; }   // t3048: the local exit is done but the node still sends ps-state = the seat is alive (exit frame lost): no live timer over the results menu, send the exit again until ps-exit comes
      S.cleared = false;   // persistent sector: collecting all treasure never starts a legacy 1-min extract timer
      if (S.role === 'hunter' && !S.ended) S.phase = phase;
      if (Number.isFinite(you.cargo)) S.cargo = you.cargo;
      if (Number.isFinite(you.balance)) S.balance = you.balance;
      psHp(you);
      PS_HUD((you.warn ? '⚠ ' : '') + text.replace('EXTRACT ', ''), !!you.warn || you.state === 'extract', you.state === 'extract');
      try { syncScreen(); } catch (_) {}
    },
    applyLeave(m) {
      psDropLatch();
      PS_HUD('', false);
      S.cleared = false;
      if (!m) return;
      if (m.sid != null) FLOW.endSid = m.sid;
      const box = $('summary');
      if (!S.ended && box) {
        S.ended = true; S.phase = 'end'; S.vx = S.vy = S.vz = 0;
        const amt = Number.isFinite(m.paid) ? m.paid : S.balance;
        const note = '<p class="dim">' + globalThis.SpaceHuntI18n.ht("m0330", { p0: amt, p1: (m.lost > 0 ? globalThis.SpaceHuntI18n.t("m1450", { p0: m.lost }) : '') }) + '</p>';
        openSummaryModal(sessionResultsPanelHtml(note, amt, { sub: globalThis.SpaceHuntI18n.t("hud.results.subExit") }));
      }
      const pay = m.payout;
      if (pay && typeof pay === 'object') {
        const drops = Number(pay.drops);
        const amount = Number.isFinite(drops) ? (drops / 1e6) : (Number.isFinite(m.paid) ? m.paid : S.balance);
        const raw = pay.status || (pay.state === 'settled' ? 'paid' : (pay.state === 'failed' || pay.state === 'refunded-F') ? 'failed' : 'pending');
        if (amount <= 0 && raw !== 'failed') {
          const psEl = $('sumPayState'), ptEl = $('sumPayTxt');
          if (psEl) { psEl.dataset.state = 'none'; psEl.dataset.amt = '0'; }
          if (ptEl) ptEl.textContent = globalThis.SpaceHuntI18n.t('results.settleNone');
          clearTimeout(sessionEndSockT); try { net.ws && net.ws.close(); } catch (_) {}
        } else {
          const p = nodePayoutState({ status: raw, amount, tx: pay.tx || null, rTx: pay.rTx || null });
          if (p) {
            stopLedgerSettleWatch(); applyPayoutStatus(p);
            if (p.status === 'pending') releaseSessionEndSocket(PAYOUT_WAIT_MS);
            else { clearTimeout(sessionEndSockT); try { net.ws && net.ws.close(); } catch (_) {} }
          }
        }
      } else if (Number.isFinite(m.paid) && m.paid <= 0) {
        const psEl = $('sumPayState'), ptEl = $('sumPayTxt');
        if (psEl) { psEl.dataset.state = 'none'; psEl.dataset.amt = '0'; }
        if (ptEl) ptEl.textContent = globalThis.SpaceHuntI18n.t('results.settleNone');
      }
    },
    applyReset() {
      psDropLatch();
      PS_HUD('', false);
      psHooks._mapKey = '';
      S.cleared = false;
      try { syncScreen(); } catch (_) {}
    }
  }
});
window.__psMode = PS_MODE;
const psHooks = {
  me: () => MY(),
  welcome(m) { PS_MODE.enter(m); },
  setTreasure(t) {
    const n = world.byAddr[t.address]; if (!n) { psHooks._missT = psHooks._missT || new Set(); if (!psHooks._missT.has(t.address)) { psHooks._missT.add(t.address); try { console.warn('[ps] treasure ' + t.address + ': no such star on this map (seed ' + world.seed + '); shown once the map has it'); } catch (_) {} } return false; }
    if (psHooks._missT) psHooks._missT.delete(t.address);
    const per = n.type === 'blacklist' ? 5 : n.type === 'softflag' ? 4 : 3;
    n.treasure = { coins: t.coins, coins0: t.coins0 ?? t.coins, guards: t.guards, guards0: t.guards, perGuard: per + Math.floor((t.coins0 ?? t.coins) / 60), attempts: 0,
      ...(t.jackpot ? { jackpot: true, guardHp: GUARD_HP * (t.guardHpX || 2) } : {}) };
    if (!world.treasures.includes(n)) world.treasures.push(n);
    refreshTreasure(n);
  },
  clearTreasure(a) { const n = world.byAddr[a]; if (!n || !n.treasure) return; n.treasure = null; world.treasures = world.treasures.filter(q => q !== n); endChase(a); refreshTreasure(n); },
  setTempDocks(list) { void adoptTempDocks({ list: list.map(d => ({ address: d.address, x: d.x, y: d.y, z: d.z || 0 })) }, null); },
  // persistent sector: the client world must be the sector's world (same seed) and carry the sector's temporary docks at the server positions
  async setMap(seed, list) {
    const docks = (list || []).map(d => d.address);
    const want = seed || world.seed;
    const key = JSON.stringify([want, docks.slice().sort()]);
    if (psHooks._mapKey === key) { for (const d of list || []) { const n = world.byAddr[d.address]; if (n && Number.isFinite(d.x)) { n.x = d.x; n.y = d.y; n.z = d.z || 0; } } return; }
    psHooks._mapKey = key;
    const keep = { x: S.x, y: S.y, z: S.z };
    try { await applyRoomMapInPlace({ ok: true, map: applyTempDocks(sm, docks), seed: want, mapId: WORLD_ID.mapId, docks }); } catch (e) { try { console.error('[ps] map', e); } catch (_) {} }
    for (const d of list || []) { const n = world.byAddr[d.address]; if (n && Number.isFinite(d.x)) { n.x = d.x; n.y = d.y; n.z = d.z || 0; } }
    for (const n of [...world.treasures]) { if (n.roam) continue; n.treasure = null; endChase(n.address); refreshTreasure(n); }
    world.treasures = world.treasures.filter(n => n.roam);
    S.x = keep.x; S.y = keep.y; S.z = keep.z;
  },
  peer(p) { upsertPeer({ address: p.address, x: p.x, y: p.y, z: p.z || 0, alive: true, role: 'hunter' }); },
  peersGone(keep) { for (const a of [...peers.keys()]) if (!keep.has(a)) peers.delete(a); },
  roamers(list) {
    RS.on = true;
    const snap = list.map(o => [o.k, o.x, o.y, o.z, 0, 0, 0, o.hp, o.alive ? 1 : 0, o.target || null, o.respawnLeftMs || 0]);
    const wasDead = roamers.map(o => !!o.deadUntil);
    applyRoamSnap(snap, false, Math.round(Math.sqrt(list.length)));
    list.forEach((o, i) => { if (wasDead[i] && o.alive && PS_GUARDS) PS_GUARDS.startRoamer(o.k); });
  },
  you(you, timers, text) {
    PS_MODE.sync(you, timers, text);
    const cl = PS_CLIENT && PS_CLIENT.state && PS_CLIENT.state.state && PS_CLIENT.state.state.cluster;
    const deg = !!(cl && (cl.quorumOk === false || cl.stalled === true));
    if (deg && !psHooks._degShown) { psHooks._degShown = true; try { showFlash('Кластер не синхронизирован — бой остановлен'); } catch (_) {} }
    else if (!deg && psHooks._degShown) { psHooks._degShown = false; }
  },
  appear(e) {
    if (e.t === 'roam-appear' && PS_GUARDS) PS_GUARDS.startRoamer(e.k);
    if (['plasma', 'plasma-rel', 'plasma-end', 'plasma-plan', 'fire-rejected', 'npc-fire', 'hurt', 'kill', 'guard-snap', 'authority-state'].includes(e.t)) { try { onNet({ ...e }); } catch (_) {} return; }   // server combat -> existing handlers
    if (e.t === 'guard-hp' || e.t === 'guards') { try { onNet({ ...e }); } catch (_) {} }   // server guard HP / kills -> existing handlers
    if (typeof e.t === 'string' && e.t.startsWith('roam-') && e.t !== 'roam-appear') { try { onNet({ ...e }); } catch (_) {} }
  },
  exit(m) { PS_MODE.leave(m); }
};
try {
  PS_CLIENT = createPersistentClient({
    hooks: psHooks,
    onWait: () => { try { log(globalThis.SpaceHuntI18n.t('ps.waitingJournal'), 'gold'); } catch (_) {} },
    onRefused: m => { try { const why = (m && m.why) || 'refused'; SEATGATE.refused = why; log(globalThis.SpaceHuntI18n.t('ps.refused', { p0: why }), 'red'); } catch (_) {} },
  });
  window.__psClient = PS_CLIENT;
} catch (_) { PS_CLIENT = null; }
