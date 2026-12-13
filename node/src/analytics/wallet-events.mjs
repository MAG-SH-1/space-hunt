// t1427u: append-only per-wallet action log (kills, deaths, hull, dock, session combat totals).
// Never writes IP/sid/UA/cid/uuid/tokens. Failures are swallowed: gameplay must not block on this.
import { appendFileSync, renameSync, statSync, existsSync, unlinkSync, mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';

export const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
export const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
const FORBIDDEN = new Set(['sid', 'sessionId', 'ip', 'ua', 'user-agent', 'userAgent', 'cid', 'uuid', 'userToken', 'token', 'cookie', 'prevSid', 'authorization', 'proof', 'secret', 'seed']);
const ACTIONS = new Set(['kill', 'death', 'hull', 'dock', 'session-combat', 'join', 'unload', 'ticket', 'payout', 'refund', 'session']);   // t2842 zt: + crew-stats rows (join/unload from the hunt event stream, ticket/payout/refund from the ledger, session = per-wallet end summary)
const KILLER_TYPES = new Set(['player', 'guard', 'roamer']);
const TARGET_TYPES = new Set(['player', 'guard', 'roamer']);
const DOCK_KINDS = new Set(['enter', 'leave', 'unload', 'repair']);
const kyivFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
export const kyiv = (t = Date.now()) => kyivFmt.format(new Date(t)) + ' Kyiv';

function cleanText(s, max = 80) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
const nat = v => { const n = num(v); return n != null && n >= 0 && Number.isSafeInteger(Math.round(n)) ? Math.round(n) : 0; };

export function sanitize(obj) {
  if (!obj || typeof obj !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN.has(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) continue; // no nested blobs
    out[k] = v;
  }
  return out;
}

export function shape(action, data = {}, t = Date.now()) {
  if (!ACTIONS.has(action)) return null;
  const d = sanitize(data);
  if (!isAddr(d.address)) return null;
  if (Number.isFinite(d.t) && d.t > 0) t = Math.round(d.t);   // t2842 zt: deterministic time when the source has one (ledger close time)
  const row = { ts: new Date(t).toISOString(), kyiv: kyiv(t), t, action, address: d.address, session: d.session ? cleanText(d.session, 80) : null };
  if (d.nft != null) row.nft = nat(d.nft);
  if (typeof d.k === 'string' && d.k) row.k = cleanText(d.k, 140);   // t2842 zt: idempotency key (dedupe across replays / restarts / backfill)
  if (d.tick != null && num(d.tick) != null) row.tick = nat(d.tick);
  if (d.bf) row.bf = true;
  if (action === 'death') {
    row.killerType = KILLER_TYPES.has(d.killerType) ? d.killerType : 'guard';
    row.killer = isAddr(d.killer) ? d.killer : null;
    row.cargo = nat(d.cargo);
  } else if (action === 'kill') {
    row.targetType = TARGET_TYPES.has(d.targetType) ? d.targetType : 'guard';
    row.target = isAddr(d.target) ? d.target : null;
  } else if (action === 'hull') {
    row.why = cleanText(d.why || 'hunt-start', 40) || 'hunt-start';
  } else if (action === 'dock') {
    row.kind = DOCK_KINDS.has(d.kind) ? d.kind : 'enter';
  } else if (action === 'session-combat') {
    row.why = cleanText(d.why || 'end', 40);
    row.shots = nat(d.shots);
    row.dmgDealt = nat(d.dmgDealt);
    row.dmgTaken = nat(d.dmgTaken);
    row.hits = nat(d.hits);
    row.guardKills = nat(d.guardKills);
    row.roamKills = nat(d.roamKills);
    row.pvpKills = nat(d.pvpKills);
    row.shotsTouch = nat(d.shotsTouch);
    row.hitsTouch = nat(d.hitsTouch);
    row.shotsMouse = nat(d.shotsMouse);
    row.hitsMouse = nat(d.hitsMouse);
    if (d.firePlat === 'touch' || d.firePlat === 'mouse') row.firePlat = d.firePlat;
  } else if (action === 'join') {
    row.kind = cleanText(d.kind || 'welcome', 20) || 'welcome';
  } else if (action === 'unload') {
    row.coins = nat(d.coins); row.bal = nat(d.bal);
  } else if (action === 'ticket' || action === 'payout' || action === 'refund') {
    row.drops = nat(d.drops); row.tx = typeof d.tx === 'string' && /^[A-F0-9]{64}$/i.test(d.tx) ? d.tx.toUpperCase() : null;
  } else if (action === 'session') {
    row.survived = d.survived === true ? true : d.survived === false ? false : null;
    row.joined = d.joined === true ? true : d.joined === false ? false : null;
    row.unloaded = nat(d.unloaded); row.collected = nat(d.collected); row.lost = nat(d.lost);
    row.src = d.src === 'map' ? 'map' : 'live';
  }
  return row;
}

export function createWalletEvents({ file = null, maxBytes = 8 * 1024 * 1024, rotateKeep = 2, now = () => Date.now(), log = () => {} } = {}) {
  const record = (action, data = {}) => {
    try {
      const row = shape(action, data, now());
      if (!row || !file) return false;
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, JSON.stringify(row) + '\n');
      try { chmodSync(file, 0o640); } catch (_) {}
      let sz = 0; try { sz = statSync(file).size; } catch (_) {}
      if (sz >= maxBytes) rotate();
      return true;
    } catch (e) { try { log('[wallet-events] ' + (e && e.message)); } catch (_) {} return false; }
  };
  function rotate() {
    try {
      const last = file + '.' + rotateKeep;
      if (existsSync(last)) unlinkSync(last);
      for (let i = rotateKeep - 1; i >= 1; i--) {
        const src = i === 1 ? file : file + '.' + i, dst = file + '.' + (i + 1);
        if (existsSync(src)) renameSync(src, dst);
      }
    } catch (e) { try { log('[wallet-events] rotate ' + (e && e.message)); } catch (_) {} }
  }
  // t2842 zt: many rows in ONE append (the hunt event stream is batched off the game loop)
  const recordMany = (items = []) => {
    try {
      if (!file) return 0; const out = [];
      for (const [action, data] of items) { const row = shape(action, data, now()); if (row) out.push(JSON.stringify(row)); }
      if (!out.length) return 0;
      mkdirSync(dirname(file), { recursive: true }); appendFileSync(file, out.join('\n') + '\n'); try { chmodSync(file, 0o640); } catch (_) {}
      let sz = 0; try { sz = statSync(file).size; } catch (_) {} if (sz >= maxBytes) rotate();
      return out.length;
    } catch (e) { try { log('[wallet-events] ' + (e && e.message)); } catch (_) {} return 0; }
  };
  return { record, recordMany, rotate, file };
}

export function rotatedPaths(file, keep = 2) {
  const out = [file];
  for (let i = 1; i <= keep; i++) out.push(file + '.' + i);
  return out;
}
