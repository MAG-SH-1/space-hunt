// t2721 (Lexx 08:40 07.12): view-only enrichment of the leader's event feed. HASH-NEUTRAL: the core folds the ORIGINAL event string into its digest
// (evh -> state hash) BEFORE the feed callback runs; this only rewrites the COPY that goes to the gateway / players / hunt-log. Nothing here is
// journaled, hashed or read back by the core. Only the leader has a feed (hunt._onEvent), followers never run it.
//  lootDenied  + d (server distance ship->chest node), max (allowed: SHOP_RADIUS + LOOT_SLACK), sp (server ship pos), lp (chest node pos)
//  phase/clock + endsAt (epoch ms of the phase end), serverNow (epoch ms)
//  welcome     + serverNow, phaseEndsAt (epoch ms)  [string append, welcome can be large]
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../game/live/3d/cosmos.js');
export const LOOT_SLACK = 80;   // = hunt-core LOOT_SLACK (the node's loot radius is SHOP_RADIUS + 80)
const r1 = v => Math.round(v);
export function lootGeom(room, to, address) {
  try {
    const p = room && room.peers && room.peers.get(to), n = room && room.world && room.world.byAddr && room.world.byAddr[address];
    if (!p || !n) return null;
    return { d: r1(C.dist(p, n)), max: C.SHOP_RADIUS + LOOT_SLACK, sp: [r1(p.x), r1(p.y), r1(p.z)], lp: [r1(n.x), r1(n.y), r1(n.z)] };
  } catch { return null; }
}
const tail = (s, add) => s.endsWith('}') ? s.slice(0, -1) + ',' + add + '}' : s;
// getRoom: () => room | null ; wall: () => epoch ms (injectable for tests)
export function makeEnrich(getRoom, wall = () => Date.now()) {
  return function enrich(to, s) {
    try {
      if (typeof s !== 'string' || !s.startsWith('{"t":"')) return s;
      if (s.startsWith('{"t":"lootDenied"')) {
        const m = JSON.parse(s), g = lootGeom(getRoom(), to, m.address); if (!g) return s;
        return JSON.stringify({ ...m, ...g });
      }
      if (s.startsWith('{"t":"phase"') || s.startsWith('{"t":"clock"')) {   // phase + the periodic display-only clock message
        const m = JSON.parse(s), now = wall(), room = getRoom();
        const left = Number.isFinite(m.leftMs) ? m.leftMs : room && room.phaseUntil && (room.phase === 'hunt' || room.phase === 'extract') ? Math.max(0, room.phaseUntil - room.tick * 50) : null;
        if (left === null) return s;
        return JSON.stringify({ ...m, endsAt: now + left, serverNow: now });
      }
      if (s.startsWith('{"t":"welcome"')) {
        const now = wall(), room = getRoom(), left = room && room.phaseUntil ? Math.max(0, room.phaseUntil - room.tick * 50) : null;
        return tail(s, '"serverNow":' + now + (left !== null && (room.phase === 'hunt' || room.phase === 'extract') ? ',"phaseEndsAt":' + (now + left) : ''));
      }
    } catch {}
    return s;
  };
}
