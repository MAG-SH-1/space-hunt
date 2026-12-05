// t1427u + t1506u: read-only commander query — wallet list + per-wallet action log.
// Assembles public/game journals; strips IP/sid/UA/cid/uuid/tokens. Sign-in UA is parsed into
// {device,os,browser,xaman} only — raw UA is never returned. Never writes financial files.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isAddr, rotatedPaths } from './wallet-events.mjs';
import { createWalletMintHistory, publicMintRow } from './wallet-mints.mjs';
import { parseSigninUa } from '../xahau/signin-ua.mjs';
export { parseSigninUa };

const FORBIDDEN = /^(sid|sessionId|ip|ua|user-agent|userAgent|cid|uuid|userToken|token|cookie|prevSid|authorization|proof|secret|seed)$/i;
const PAGE_MAX = 100;
const FILE_CAP = 8 * 1024 * 1024;
const TEXT_MAX = 160;
const SORTS = new Set(['unloaded', 'collected', 'lost', 'sessions', 'tickets', 'payouts', 'lastAt', 'name']);
const LOG_KINDS = new Set(['ticket', 'loot', 'payout', 'refund', 'join', 'leave', 'signin', 'signout', 'mint', 'kill', 'death', 'hull', 'dock', 'combat', 'transfer', 'noraven']);

const cleanText = (s, max = TEXT_MAX) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
const nat = v => { const n = num(v); return n != null && n >= 0 && Number.isSafeInteger(Math.round(n)) ? Math.round(n) : 0; };
const drops = v => { const n = num(v); return n != null && n >= 0 ? Math.round(n) : 0; };
const tsOf = o => { const n = num(o && (o.t || Date.parse(o.ts) || Date.parse(o.at) || o.created || o.paidAt)); return Number.isFinite(n) ? n : 0; };
const shortAddr = a => typeof a === 'string' && a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : String(a || '');
const SIGNIN_RECENT = 8;
const DEVICES = new Set(['phone', 'tablet', 'desktop', 'unknown']);

function platformOf(raw, action) {
  if (!raw || typeof raw !== 'object') return null;
  const a = String(action || raw.action || '');
  if (a !== 'signin' && a !== 'signin-denied' && a !== 'signin-rejected' && a !== 'signin-noraven') return null;
  return parseSigninUa(raw.ua);
}

function attachSigninSummary(map, logs) {
  const by = new Map();
  for (const e of logs) {
    if (!e || !e.platform || !e.address) continue;
    if (e.action !== 'signin' && e.action !== 'signin-noraven' && e.action !== 'signin-denied') continue;
    if (!by.has(e.address)) by.set(e.address, []);
    by.get(e.address).push(e);
  }
  for (const [addr, evs] of by) {
    const w = map.get(addr);
    if (!w) continue;
    evs.sort((a, b) => (b.t || 0) - (a.t || 0));
    const devices = { phone: 0, tablet: 0, desktop: 0, unknown: 0 };
    let xaman = 0;
    for (const e of evs) {
      const d = DEVICES.has(e.platform.device) ? e.platform.device : 'unknown';
      devices[d]++;
      if (e.platform.xaman) xaman++;
    }
    const pack = e => ({ t: e.t, device: e.platform.device, os: e.platform.os, browser: e.platform.browser, xaman: !!e.platform.xaman });
    const mode = arr => {
      const c = new Map();
      let best = 'unknown', n = 0;
      for (const v of arr) {
        const k = String(v || 'unknown');
        const x = (c.get(k) || 0) + 1;
        c.set(k, x);
        if (x > n) { n = x; best = k; }
      }
      return best;
    };
    w.signins = {
      n: evs.length,
      xaman,
      devices,
      last: pack(evs[0]),
      often: { device: mode(evs.map(e => e.platform.device)), os: mode(evs.map(e => e.platform.os)), browser: mode(evs.map(e => e.platform.browser)) },
      recent: evs.slice(0, SIGNIN_RECENT).map(pack),
    };
  }
}

function readCapped(file, cap = FILE_CAP) {
  if (!file || !existsSync(file)) return '';
  try {
    const sz = statSync(file).size;
    if (sz <= cap) return readFileSync(file, 'utf8');
    // keep the newest tail
    const fd = readFileSync(file, { encoding: 'utf8' }); // still too big; slice last cap bytes from string after reading is bad
    return '';
  } catch { return ''; }
}

// Read at most FILE_CAP bytes from the end of a file (newest jsonl lines).
function readTail(file, cap = FILE_CAP) {
  if (!file || !existsSync(file)) return '';
  try {
    const buf = readFileSync(file);
    if (buf.length <= cap) return buf.toString('utf8');
    const slice = buf.subarray(buf.length - cap);
    const s = slice.toString('utf8');
    const i = s.indexOf('\n');
    return i >= 0 ? s.slice(i + 1) : s;
  } catch { return ''; }
}

function parseJsonlFiles(files) {
  const rows = [];
  for (const f of files) {
    const txt = readTail(f);
    if (!txt) continue;
    for (const line of txt.split('\n')) {
      if (!line.trim()) continue;
      try { rows.push(JSON.parse(line)); } catch {}
    }
  }
  return rows;
}

function strip(o) {
  if (!o || typeof o !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (FORBIDDEN.test(k)) continue;
    if (k === 'rows' && Array.isArray(v)) continue; // payout-plan bulk
    out[k] = v;
  }
  return out;
}

function readJson(file) {
  if (!file || !existsSync(file)) return null;
  try {
    const st = statSync(file);
    if (st.size > FILE_CAP) return null;
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch { return null; }
}

function addWallet(map, address, patch = {}) {
  if (!isAddr(address)) return;
  let w = map.get(address);
  if (!w) {
    w = { address, short: shortAddr(address), name: null, sessions: 0, collected: 0, unloaded: 0, lost: 0, tickets: 0, ticketDrops: 0, payouts: 0, payoutDrops: 0, refunds: 0, refundDrops: 0, kills: 0, deaths: 0, lastAt: 0, ship: null };
    map.set(address, w);
  }
  for (const [k, v] of Object.entries(patch)) {
    if (v == null) continue;
    if (k === 'name' && v) w.name = cleanText(v, 24);
    else if (k === 'ship' && w.ship == null) w.ship = nat(v);
    else if (k === 'lastAt') w.lastAt = Math.max(w.lastAt, nat(v));
    else if (k === 'sessions' || k === 'collected' || k === 'unloaded' || k === 'lost' || k === 'tickets' || k === 'ticketDrops' || k === 'payouts' || k === 'payoutDrops' || k === 'refunds' || k === 'refundDrops' || k === 'kills' || k === 'deaths') {
      if (typeof patch._set === 'boolean' && patch._set) w[k] = nat(v);
      else w[k] = (w[k] || 0) + nat(v);
    }
  }
}

function eventKind(action, extra = {}) {
  const a = String(action || '');
  if (a.startsWith('ticket-refund') || a === 'refund') return 'refund';
  if (a.startsWith('ticket')) return 'ticket';
  if (a === 'loot' || a.startsWith('loot-')) return 'loot';
  if (a.startsWith('payout')) return 'payout';
  if (a === 'payment-unmatched' || a === 'transfer' || a === 'pool-transfer') return 'transfer';
  if (a === 'join') return 'join';
  if (a === 'leave' || a === 'blip') return 'leave';
  if (a === 'signin' || a === 'signin-denied' || a === 'signin-rejected' || a === 'signin-noraven') return 'signin';
  if (a === 'signout' || a === 'session-end' || a === 'revoke') return 'signout';
  if (a === 'mint' || a === 'mint-ok' || a === 'mint-failed' || a === 'mint-refunded') return 'mint';
  if (a === 'kill') return 'kill';
  if (a === 'death') return 'death';
  if (a === 'hull') return 'hull';
  if (a === 'dock') return 'dock';
  if (a === 'session-combat') return 'combat';
  return null;
}

// t1449u: why a sign-in had no raven licence (data/raven-denials*.jsonl; older sign-ins → 'reason not recorded').
export function noRavenReason(d) {
  if (!d) return 'reason not recorded';
  const s = String(d.state || ''), r = String(d.reason || '');
  if (r === 'not-activated') return 'not activated';
  if (s === 'denied') return r ? 'licence denied: ' + cleanText(r, 40) : 'licence denied';
  if (s === 'retry-later') return 'licence check failed, retry later';
  if (s.startsWith('registry-')) return 'dock registry not ready';
  if (s === 'analytics-only') return 'analytics access only';
  if (s === 'check-error' || s === 'activate-error') return 'licence check error';
  if (s === 'activated' || s === 'existing' || s === 'not-visible' || !s) return 'not visible as a dock';
  return cleanText(s, 40);
}

function logItem(t, kind, action, text, extra = {}) {
  const item = { t, kind, action, text: cleanText(text, 200) };
  if (extra.noRaven) item.noRaven = true;
  if (extra.session) item.session = cleanText(extra.session, 80);
  if (extra.coins != null) item.coins = nat(extra.coins);
  if (extra.drops != null) item.drops = drops(extra.drops);
  if (extra.ok != null) item.ok = !!extra.ok;
  if (extra.why) item.why = cleanText(extra.why, 80);
  if (extra.nft != null) item.nft = nat(extra.nft);
  if (extra.killerType) item.killerType = extra.killerType;
  if (extra.targetType) item.targetType = extra.targetType;
  if (extra.tx) item.tx = cleanText(extra.tx, 16);
  if (extra.txid && /^[0-9A-Fa-f]{16,64}$/.test(String(extra.txid))) item.txid = String(extra.txid).toUpperCase();
  if (extra.tokenId && /^[0-9A-Fa-f]{16,64}$/.test(String(extra.tokenId))) item.tokenId = String(extra.tokenId).toUpperCase();
  if (extra.status === 'ok' || extra.status === 'failed' || extra.status === 'refunded') item.status = extra.status;
  if (extra.hull) item.hull = cleanText(extra.hull, 48);
  if (extra.hullRu) item.hullRu = cleanText(extra.hullRu, 48);
  if (extra.rarity) item.rarity = cleanText(extra.rarity, 24);
  if (extra.shipId != null) item.shipId = nat(extra.shipId);
  if (extra.platform && typeof extra.platform === 'object') {
    const p = extra.platform;
    item.platform = {
      device: DEVICES.has(p.device) ? p.device : 'unknown',
      os: cleanText(p.os, 40) || 'unknown',
      browser: cleanText(p.browser, 48) || 'unknown',
      xaman: !!p.xaman,
    };
  }
  return item;
}

export function createWalletStats({ dataDir, reviewFile = null, now = () => Date.now(), nameOf = null, log = () => {}, mintHistory } = {}) {
  const path = (...n) => join(dataDir, ...n);
  let mintSrc = mintHistory;
  if (mintSrc === undefined) {
    try { mintSrc = createWalletMintHistory({ log }); } catch { mintSrc = null; }
  } else if (mintSrc === false) mintSrc = null;
  let cache = null, cacheAt = 0;

  function load() {
    const t = now();
    if (cache && t - cacheAt < 5000) return cache;
    const map = new Map();
    const logs = []; // all sanitized log items with address

    // leaders (public aggregates)
    const leaders = readJson(path('leaders.json'));
    const rows = leaders && leaders.rows && typeof leaders.rows === 'object' ? leaders.rows : {};
    for (const [a, r] of Object.entries(rows)) {
      if (!r || typeof r !== 'object') continue;
      addWallet(map, a, { name: r.name, sessions: r.sessions, collected: r.collected, unloaded: r.unloaded, lost: r.lost, lastAt: r.at, _set: true });
      // _set would add incorrectly because addWallet always adds... I used _set flag poorly.
    }

    // Fix: leaders should SET not add. Re-apply properly:
    for (const [a, r] of Object.entries(rows)) {
      if (!isAddr(a) || !r) continue;
      let w = map.get(a);
      if (!w) { addWallet(map, a, {}); w = map.get(a); }
      w.sessions = nat(r.sessions);
      w.collected = nat(r.collected);
      w.unloaded = nat(r.unloaded);
      w.lost = nat(r.lost);
      w.lastAt = Math.max(w.lastAt, nat(r.at));
      if (r.name) w.name = cleanText(r.name, 24);
    }

    const profiles = readJson(path('player-profiles.json')) || {};
    for (const [a, r] of Object.entries(profiles)) {
      if (!r || typeof r !== 'object') continue;
      addWallet(map, a, { name: r.name, ship: r.ship, lastAt: r.at });
    }

    // ops-audit
    for (const raw of parseJsonlFiles([path('ops-audit.jsonl')])) {
      const o = strip(raw);
      const addr = isAddr(o.address) ? o.address : (isAddr(o.payer) ? o.payer : (isAddr(o.from) ? o.from : null));
      if (!addr) continue;
      addWallet(map, addr, { lastAt: tsOf(o) });
      const a = String(o.action || '');
      if (a === 'ticket-admit') addWallet(map, addr, { tickets: 1, ticketDrops: drops(o.drops) });
      else if (a === 'ticket-refund' && o.ok) addWallet(map, addr, { refunds: 1, refundDrops: drops(o.drops) });
      else if (a === 'payout' && o.ok) addWallet(map, addr, { payouts: 1, payoutDrops: drops(o.drops) });
      const kind = eventKind(a);
      if (!kind) continue;
      let text = a;
      if (a === 'loot') text = 'Treasure ' + (o.kind || 'moved');
      else if (a === 'ticket-admit') text = 'Ticket admitted';
      else if (a === 'ticket-signed') text = 'Ticket signed';
      else if (a === 'ticket-offer') text = 'Ticket offered';
      else if (a === 'ticket-cancel') text = 'Ticket cancelled';
      else if (a === 'ticket-refund') text = 'Ticket refunded' + (o.why ? ' · ' + o.why : '');
      else if (a === 'payout') text = o.ok ? 'Payout sent' : (o.queued ? 'Payout queued' : 'Payout failed');
      else if (a === 'payment-unmatched') text = 'Direct pool transfer, no ticket';
      const tx = typeof o.tx === 'string' ? o.tx.slice(0, 12) : (typeof o.txid === 'string' ? o.txid.slice(0, 12) : (typeof o.refundTx === 'string' ? o.refundTx.slice(0, 12) : null));
      logs.push({ address: addr, ...logItem(tsOf(o), kind, a, text, { session: o.session, coins: o.coins, drops: o.drops, ok: o.ok, why: o.why || o.kind, tx }) });
    }

    // sessions-audit (no sid/ip/cid)
    for (const raw of parseJsonlFiles([path('sessions-audit.jsonl')])) {
      const o = strip(raw);
      const addr = isAddr(o.address) ? o.address : (isAddr(o.authAddress) ? o.authAddress : null);
      if (!addr) continue;
      addWallet(map, addr, { lastAt: tsOf(o) });
      const a = String(o.action || '');
      const kind = eventKind(a);
      if (!kind) continue;
      let text = a === 'join' ? ('Joined as ' + (o.role || 'hunter') + (o.resumed ? ' (resumed)' : '')) : a === 'leave' ? 'Left the sector' : a === 'blip' ? 'Connection dropped, waiting to return' : a;
      logs.push({ address: addr, ...logItem(tsOf(o), kind, a, text, { session: o.session, why: o.phase || o.reason }) });
    }

    // t1449u: raven-licence denials at sign-in (live journal + one-off backfill from the service log)
    const denials = new Map();
    for (const raw of parseJsonlFiles([path('raven-denials.jsonl'), path('raven-denials-backfill.jsonl')])) {
      const o = strip(raw);
      if (!isAddr(o.address) || o.action !== 'raven-denied') continue;
      const t0 = tsOf(o); if (!t0) continue;
      if (!denials.has(o.address)) denials.set(o.address, []);
      denials.get(o.address).push({ t: t0, state: o.state || null, reason: o.reason || null });
    }
    const denialFor = (addr, t0) => { let best = null; for (const d of denials.get(addr) || []) { const dt = Math.abs(d.t - t0); if (dt <= 15000 && (!best || dt < best.dt)) best = { ...d, dt }; } return best; };

    // auth-audit (parse UA from the raw line, then strip; never keep the raw UA)
    for (const raw of parseJsonlFiles([path('auth-audit.jsonl')])) {
      const o = strip(raw);
      if (!isAddr(o.address)) continue;
      addWallet(map, o.address, { lastAt: tsOf(o) });
      const a = String(o.action || '');
      const kind = eventKind(a, { auth: true });
      if (!kind) continue;
      const plat = platformOf(raw, a === 'signin' && o.hasRaven === false ? 'signin-noraven' : a);
      if (a === 'signin' && o.hasRaven === false) {
        const why = noRavenReason(denialFor(o.address, tsOf(o)));
        logs.push({ address: o.address, ...logItem(tsOf(o), 'signin', 'signin-noraven', 'Signed in — no raven licence (' + why + ')', { why, noRaven: true, platform: plat }) });
        continue;
      }
      const text = a === 'signin' ? 'Signed in with Xaman' : a === 'session-end' ? 'Signed out' : a === 'signin-denied' ? 'Sign-in denied' : a === 'revoke' ? 'Session revoked' : a;
      logs.push({ address: o.address, ...logItem(tsOf(o), kind, a, text, { why: o.reason || o.purpose, platform: plat }) });
    }

    // pending payouts (read-only)
    const pq = readJson(path('pending-payouts.json'));
    const items = pq && Array.isArray(pq.items) ? pq.items : [];
    for (const it of items) {
      if (!it || !isAddr(it.address)) continue;
      addWallet(map, it.address, { lastAt: tsOf(it) });
      // already counted via ops-audit if present; still add a log line if done
      if (it.status === 'done' && it.txid) {
        logs.push({ address: it.address, ...logItem(tsOf(it) || (it.paidAt ? Date.parse(it.paidAt) : 0), 'payout', 'payout', 'Payout recorded', { session: it.session, drops: it.drops, ok: true, tx: String(it.txid).slice(0, 12) }) });
      }
    }

    // receipt-review (direct transfers)
    const rv = reviewFile ? readJson(reviewFile) : null;
    const revItems = rv && rv.items && typeof rv.items === 'object' ? Object.values(rv.items) : [];
    for (const it of revItems) {
      if (!it || typeof it !== 'object') continue;
      const addr = isAddr(it.from) ? it.from : null;
      if (!addr) continue;
      addWallet(map, addr, { lastAt: tsOf(it) || nat(it.updated) });
      logs.push({ address: addr, ...logItem(tsOf(it) || nat(it.at) || nat(it.updated), 'transfer', 'pool-transfer', 'Direct transfer to the pool wallet, no ticket', { drops: it.drops, why: it.reason || it.status, tx: it.hash ? String(it.hash).slice(0, 12) : null }) });
    }

    // new wallet-events
    for (const raw of parseJsonlFiles(rotatedPaths(path('wallet-events.jsonl'), 2))) {
      const o = strip(raw);
      if (!isAddr(o.address)) continue;
      addWallet(map, o.address, { lastAt: tsOf(o) || nat(o.t) });
      const a = String(o.action || '');
      const kind = eventKind(a);
      if (!kind) continue;
      if (a === 'kill') addWallet(map, o.address, { kills: 1 });
      if (a === 'death') addWallet(map, o.address, { deaths: 1 });
      let text = a;
      if (a === 'death') text = 'Hull destroyed' + (o.killerType === 'player' ? ' by a player' : o.killerType === 'roamer' ? ' by a roamer' : ' by a guard');
      else if (a === 'kill') text = o.targetType === 'player' ? 'Player destroyed' : o.targetType === 'roamer' ? 'Roamer destroyed' : 'Guard destroyed';
      else if (a === 'hull') text = 'Hull in hunt: #' + nat(o.nft) + (o.why && o.why !== 'hunt-start' ? ' · ' + o.why : '');
      else if (a === 'dock') text = o.kind === 'unload' ? 'Unloaded at dock' : o.kind === 'repair' ? 'Repaired at dock' : o.kind === 'leave' ? 'Left dock' : 'Entered dock';
      else if (a === 'session-combat') {
        text = 'Hunt combat totals · shots ' + nat(o.shots) + ' · hits ' + nat(o.hits);
        if (nat(o.shotsTouch) || nat(o.shotsMouse)) text += ' · touch ' + nat(o.hitsTouch) + '/' + nat(o.shotsTouch) + ' · mouse ' + nat(o.hitsMouse) + '/' + nat(o.shotsMouse);
        const w = map.get(o.address);
        if (w) {
          if (!w.accuracy) w.accuracy = { touch: { shots: 0, hits: 0 }, mouse: { shots: 0, hits: 0 }, unknown: { shots: 0, hits: 0 }, sessions: 0 };
          const st = nat(o.shotsTouch), ht = nat(o.hitsTouch), sm = nat(o.shotsMouse), hm = nat(o.hitsMouse);
          w.accuracy.touch.shots += st; w.accuracy.touch.hits += ht;
          w.accuracy.mouse.shots += sm; w.accuracy.mouse.hits += hm;
          w.accuracy.unknown.shots += Math.max(0, nat(o.shots) - st - sm);
          w.accuracy.unknown.hits += Math.max(0, nat(o.hits) - ht - hm);
          w.accuracy.sessions++;
        }
      }
      logs.push({ address: o.address, ...logItem(tsOf(o) || nat(o.t), kind, a, text, { session: o.session, coins: o.cargo, nft: o.nft, why: o.why || o.kind, killerType: o.killerType, targetType: o.targetType }) });
    }

    // t1449u: per-wallet count of sign-ins without a raven licence
    for (const e of logs) if (e.noRaven) { const w = map.get(e.address); if (w) w.noRaven = (w.noRaven || 0) + 1; }
    attachSigninSummary(map, logs);

    // names from callback
    if (typeof nameOf === 'function') {
      for (const w of map.values()) {
        if (w.name) continue;
        try { const n = cleanText(nameOf(w.address) || '', 24); if (n) w.name = n; } catch {}
      }
    }

    const accuracy = { touch: { shots: 0, hits: 0 }, mouse: { shots: 0, hits: 0 }, unknown: { shots: 0, hits: 0 }, sessions: 0 };
    for (const w of map.values()) {
      const a = w.accuracy;
      if (!a) continue;
      accuracy.touch.shots += a.touch.shots; accuracy.touch.hits += a.touch.hits;
      accuracy.mouse.shots += a.mouse.shots; accuracy.mouse.hits += a.mouse.hits;
      accuracy.unknown.shots += a.unknown.shots; accuracy.unknown.hits += a.unknown.hits;
      accuracy.sessions += a.sessions;
    }
    cache = { map, logs, at: t, accuracy };
    cacheAt = t;
    return cache;
  }

  function query(section, q = {}) {
    try { return queryRaw(section, q || {}); }
    catch (e) { try { log('[wallet-stats] ' + (e && e.message)); } catch {} return { ok: false, error: 'query-failed' }; }
  }

  function queryRaw(section, q) {
    const t = now();
    const { map, logs, accuracy } = load();
    const limit = Math.max(1, Math.min(PAGE_MAX, Math.floor(num(q.limit) ?? 50)));
    const offset = Math.max(0, Math.min(100000, Math.floor(num(q.offset) ?? 0)));
    const base = { ok: true, generatedAt: t, readOnly: true, section, label: 'live' };
    if (section === 'wallets') {
      const sort = SORTS.has(q.sort) ? q.sort : 'lastAt';
      const needle = cleanText(q.q || q.search || '', 48).toLowerCase();
      let list = [...map.values()];
      if (needle) list = list.filter(w => (w.address || '').toLowerCase().includes(needle) || (w.short || '').toLowerCase().includes(needle) || (w.name || '').toLowerCase().includes(needle));
      list.sort((a, b) => {
        if (sort === 'name') return String(a.name || '').localeCompare(String(b.name || '')) || a.address.localeCompare(b.address);
        if (sort === 'lastAt' || sort === 'lost') return (b[sort] || 0) - (a[sort] || 0) || (b.unloaded || 0) - (a.unloaded || 0) || a.address.localeCompare(b.address);
        return (b[sort] || 0) - (a[sort] || 0) || (b.lastAt || 0) - (a.lastAt || 0) || a.address.localeCompare(b.address);
      });
      return { ...base, total: list.length, offset, limit, sort, q: needle || '',
        wallets: list.slice(offset, offset + limit).map(w => ({ ...w })) };
    }
    if (section === 'accuracy') {
      const view = b => ({ shots: b.shots, hits: b.hits, acc: b.shots ? Math.round(1000 * b.hits / b.shots) / 10 : null });
      return { ...base, accuracy: { sessions: (accuracy && accuracy.sessions) || 0, touch: view(accuracy?.touch || { shots: 0, hits: 0 }), mouse: view(accuracy?.mouse || { shots: 0, hits: 0 }), unknown: view(accuracy?.unknown || { shots: 0, hits: 0 }) } };
    }
    if (section === 'wallet') {
      const address = isAddr(q.address) ? q.address : null;
      if (!address) return { ok: false, error: 'bad-address' };
      const w = map.get(address) || { address, short: shortAddr(address), name: null, sessions: 0, collected: 0, unloaded: 0, lost: 0, tickets: 0, ticketDrops: 0, payouts: 0, payoutDrops: 0, refunds: 0, refundDrops: 0, kills: 0, deaths: 0, lastAt: 0, ship: null };
      if (typeof nameOf === 'function' && !w.name) { try { w.name = cleanText(nameOf(address) || '', 24) || null; } catch {} }
      const kind = LOG_KINDS.has(q.kind) ? q.kind : null;
      const before = num(q.before);
      const finish = (mint = null) => {
        const extra = [];
        const m = mint && mint.items ? mint : { items: [], mints: 0, paidDrops: 0, ownedHulls: 0, failed: 0, refunded: 0, error: mint && mint.error || null };
        for (const it of m.items) {
          const status = it.status === 'refunded' ? 'refunded' : it.status === 'failed' ? 'failed' : 'ok';
          const action = status === 'ok' ? 'mint-ok' : status === 'refunded' ? 'mint-refunded' : 'mint-failed';
          let text = 'Mint payment, no hull issued';
          if (status === 'refunded') text = 'Mint payment refunded';
          else if (status === 'ok') text = 'NFT minted: ' + (it.hull || (it.shipId ? '#' + it.shipId : 'hull')) + (it.rarity ? ' · ' + it.rarity : '');
          extra.push({ address, ...logItem(it.t || 0, 'mint', action, text, { drops: it.drops, ok: status === 'ok', status, tx: it.txid ? String(it.txid).slice(0, 12) : null, txid: it.txid, tokenId: it.tokenId, hull: it.hull, hullRu: it.hullRu, rarity: it.rarity, shipId: it.shipId }) });
        }
        let ev = logs.concat(extra).filter(e => e.address === address && (!kind || (kind === 'noraven' ? !!e.noRaven : e.kind === kind)) && (before == null || e.t < before));
        ev.sort((a, b) => b.t - a.t);
        const page = ev.slice(0, limit).map(({ address: _a, ...rest }) => rest);
        const wallet = {
          ...w,
          mints: m.mints || 0,
          mintDrops: m.paidDrops || 0,
          ownedHulls: m.ownedHulls || 0,
          mintFailed: m.failed || 0,
          mintRefunded: m.refunded || 0,
          mintError: m.error || null,
          mintItems: (m.items || []).map(publicMintRow),
        };
        return { ...base, found: map.has(address), wallet, kind: kind || '', total: ev.length, limit, log: page, nextBefore: page.length === limit ? page[page.length - 1].t : null };
      };
      if (!mintSrc || typeof mintSrc.forAddress !== 'function') return finish(null);
      return Promise.resolve(mintSrc.forAddress(address)).then(finish, e => { try { log('[wallet-stats] mint ' + (e && e.message)); } catch {} return finish({ items: [], error: 'ledger-unavailable' }); });
    }
    return { ok: false, error: 'unknown-section' };
  }

  return { query, _load: load, _clear: () => { cache = null; cacheAt = 0; } };
}
