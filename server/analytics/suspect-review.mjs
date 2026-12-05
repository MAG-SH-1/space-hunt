// t1631u: staff marks for Suspicious-tab cases (wallet + last-signal time).
// Not a financial journal: never refunds, never credits, never edits ledgers.
import { openSync, writeFileSync, fsyncSync, closeSync, renameSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const GUEST = /^guest:conn-[0-9a-f]{6,32}$/;
const MAX = 2000;

export function isCaseAddress(a) {
  const s = String(a || '');
  return ADDR.test(s) || GUEST.test(s);
}
export function caseKey(address, lastSeen) {
  return String(address || '') + '|' + String(lastSeen);
}

function readStore(file) {
  if (!file) return { v: 1, items: {} };
  let raw;
  try { raw = readFileSync(file, 'utf8'); }
  catch (e) { if (e && e.code === 'ENOENT') return { v: 1, items: {} }; throw e; }
  const s = JSON.parse(raw);
  if (!s || s.v !== 1 || !s.items || typeof s.items !== 'object' || Array.isArray(s.items)) throw Error('suspect-reviews corrupt');
  return s;
}

function writeStore(file, value) {
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + '.tmp';
  let fd;
  try {
    fd = openSync(temp, 'w', 0o600);
    writeFileSync(fd, JSON.stringify(value));
    fsyncSync(fd);
  } finally { if (fd != null) closeSync(fd); }
  renameSync(temp, file);
  const d = openSync(dirname(file), 'r');
  try { fsyncSync(d); } finally { closeSync(d); }
}

export function createSuspectReviews({ file = null, now = Date.now, audit = null } = {}) {
  let s, loadErr = null;
  try { s = readStore(file); }
  catch (e) { loadErr = e; s = { v: 1, items: {} }; }

  function list() {
    if (loadErr) return { items: {}, error: 'unreadable' };
    const items = {};
    for (const [k, x] of Object.entries(s.items || {})) {
      if (x && isCaseAddress(x.address) && Number.isFinite(x.lastSeen)) {
        items[k] = { address: x.address, lastSeen: x.lastSeen, at: x.at };
      }
    }
    return { items };
  }

  function set(address, lastSeen, reviewed, by = null) {
    if (loadErr) throw loadErr;
    if (!isCaseAddress(address)) throw Object.assign(new Error('bad-address'), { code: 'bad-address' });
    const ts = Number(lastSeen);
    if (!Number.isFinite(ts) || ts <= 0 || ts > 1e15) throw Object.assign(new Error('bad-lastSeen'), { code: 'bad-lastSeen' });
    const key = caseKey(address, ts);
    const want = !!reviewed;
    const has = !!s.items[key];
    if (want === has) return { address, lastSeen: ts, reviewed: want, at: has ? s.items[key].at : null };
    const c = { v: 1, items: { ...s.items } };
    let at = null;
    if (want) {
      at = now();
      c.items[key] = { address, lastSeen: ts, at, by: by ? String(by).slice(0, 64) : null };
      const keys = Object.keys(c.items);
      if (keys.length > MAX) {
        keys.sort((a, b) => (c.items[a].at || 0) - (c.items[b].at || 0));
        for (const k of keys.slice(0, keys.length - MAX)) delete c.items[k];
      }
    } else delete c.items[key];
    writeStore(file, c);
    s = c;
    if (audit) {
      try { audit('suspect-review', { address, lastSeen: ts, reviewed: want, by: by ? String(by).slice(0, 64) : null }); } catch (_) {}
    }
    return { address, lastSeen: ts, reviewed: want, at };
  }

  return { file, list, set, ok: () => !loadErr, error: () => loadErr };
}
