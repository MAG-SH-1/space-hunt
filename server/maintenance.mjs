// t1193u · Maintenance mode: off → draining → maintenance (operator-only, private file, no web mutation).
// The operator writes data/maintenance.json with the local CLI (maint.mjs). The server only READS it.
//  • off          — normal game.
//  • draining     — lobby warning; NEW hunts / ticket purchases are refused server-side. Running hunt, extract,
//                   payouts, refunds, reconnect (resumeKey/handover) and in-flight receipts finish normally.
//  • maintenance  — requested by the operator; becomes EFFECTIVE only when the room is safely empty and no
//                   financial obligation is pending (probe). Until then the effective mode stays "draining".
//                   Effective maintenance serves the light maintenance page and refuses game entry.
// Fail-safe: the file is persisted (a restart never clears it). Missing file = off. Unreadable/malformed file =
// keep the last valid state; at boot without one → "draining" with fault=true (never full closed by accident,
// never silently open). Leaving maintenance is ALWAYS an explicit operator "off".
import { readFileSync, writeFileSync, renameSync, openSync, fsyncSync, closeSync, statSync, lstatSync, fstatSync, mkdirSync, unlinkSync, chownSync, constants as FS } from 'node:fs';
import { dirname, join, basename } from 'node:path';

export const MODES = Object.freeze(['off', 'draining', 'maintenance']);
const NOTE_MAX = 200;

export function parseRequest(text) {
  let j; try { j = JSON.parse(text); } catch { return { ok: false, error: 'bad-json' }; }
  if (!j || typeof j !== 'object' || Array.isArray(j) || j.v !== 1 || !MODES.includes(j.mode)) return { ok: false, error: 'bad-shape' };
  const extra = Object.keys(j).filter(k => !['v', 'mode', 'at', 'by', 'note'].includes(k));
  if (extra.length) return { ok: false, error: 'bad-shape' };
  return { ok: true, mode: j.mode, at: typeof j.at === 'string' ? j.at : null, by: typeof j.by === 'string' ? j.by.slice(0, 40) : null, note: typeof j.note === 'string' ? j.note.slice(0, NOTE_MAX) : null };
}

// Trust (t1193 review, t1312u): the control file must be a regular non-symlink file with one link, not group/world-writable,
// owned by root, by the server's own uid, or by the owner of the control directory (the service user after t1311).
// An untrusted file is a FAULT (last valid state kept; boot → draining), never a mode change.
export function serviceOwner(file) {
  try { const st = statSync(dirname(file)); return { uid: st.uid, gid: st.gid }; }
  catch { return null; }
}
export const defaultTrustedUids = (file) => {
  const uids = new Set([0]);
  if (typeof process.geteuid === 'function') uids.add(process.geteuid());
  const owner = file ? serviceOwner(file) : null;
  if (owner) uids.add(owner.uid);
  return [...uids];
};
export function readRequest(file, { trustedUids = defaultTrustedUids(file) } = {}) {
  let st;
  try { st = lstatSync(file); }
  catch (e) { if (e && e.code === 'ENOENT') return { ok: true, mode: 'off', missing: true, at: null, by: null, note: null }; return { ok: false, error: 'read:' + (e && e.code || 'error') }; }
  if (st.isSymbolicLink() || !st.isFile()) return { ok: false, error: 'untrusted-type' };
  let fd, text;
  try {
    fd = openSync(file, FS.O_RDONLY | FS.O_NOFOLLOW);
    const f = fstatSync(fd);
    if (f.ino !== st.ino || f.dev !== st.dev || !f.isFile()) return { ok: false, error: 'untrusted-race' };
    if (f.nlink !== 1) return { ok: false, error: 'untrusted-links' };
    if (f.mode & 0o022) return { ok: false, error: 'untrusted-mode' };
    if (!trustedUids.includes(f.uid)) return { ok: false, error: 'untrusted-owner' };
    if (f.size > 4096) return { ok: false, error: 'too-large' };
    text = readFileSync(fd, 'utf8');
  } catch (e) { return { ok: false, error: 'read:' + (e && e.code || 'error') }; }
  finally { if (fd !== undefined) try { closeSync(fd); } catch {} }
  return parseRequest(text);
}

// Atomic durable write (tmp in same dir → fsync → rename → fsync dir). Mode 0600. CLI only.
export function writeRequest(file, mode, { by = 'cli', note = null, now = () => new Date(), trustedUids = defaultTrustedUids(file) } = {}) {
  if (!MODES.includes(mode)) throw Error('mode must be one of ' + MODES.join('|'));
  try { const cur = lstatSync(file); if (cur.isSymbolicLink() || !cur.isFile()) throw Error('refusing: control path is not a regular file'); } catch (e) { if (!(e && e.code === 'ENOENT')) throw e; }
  const body = JSON.stringify({ v: 1, mode, at: now().toISOString(), by: String(by).slice(0, 40), ...(note ? { note: String(note).slice(0, NOTE_MAX) } : {}) }) + '\n';
  const dir = dirname(file); mkdirSync(dir, { recursive: true });
  const tmp = join(dir, '.' + basename(file) + '.' + process.pid + '.tmp');
  try {
    const fd = openSync(tmp, FS.O_WRONLY | FS.O_CREAT | FS.O_EXCL | FS.O_NOFOLLOW, 0o600);
    try { writeFileSync(fd, body); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp, file);
    try { const d = openSync(dir, 'r'); try { fsyncSync(d); } finally { closeSync(d); } } catch { /* some FS refuse dir fsync */ }
    // t1312u: if the CLI ran as root, the 0600 file would be unreadable by the service user and the game
    // would fault into draining. Hand the file to the control-directory owner (spacehunt in production).
    const owner = serviceOwner(file);
    if (owner && typeof process.geteuid === 'function' && process.geteuid() === 0 && owner.uid !== 0) {
      chownSync(file, owner.uid, owner.gid);
    }
  } catch (e) { try { unlinkSync(tmp); } catch {} throw e; }
  const back = readRequest(file, { trustedUids });
  if (!back.ok || back.mode !== mode) throw Error('write verification failed: ' + (back.error || back.mode));
  return back;
}

export function createMaintenance({ file, log = console.log, pollMs = 1000, now = () => Date.now(), trustedUids = defaultTrustedUids(file) } = {}) {
  if (!file) throw Error('maintenance file required');
  let requested = 'off', fault = null, effective = 'off', since = now(), sig = null, timer = null;
  let probe = () => ({ safe: false, blockers: ['not-ready'] }), lastProbe = { safe: false, blockers: ['not-ready'] };   // never close before the room probe is wired
  const listeners = new Set();
  const signature = () => { try { const s = statSync(file); return s.ino + ':' + s.size + ':' + s.mtimeMs; } catch (e) { return e && e.code === 'ENOENT' ? 'missing' : 'error'; } };
  function load(boot = false) {
    sig = signature();
    const r = readRequest(file, { trustedUids });
    if (r.ok) { if (fault) log('[maintenance] file readable again'); fault = null; requested = r.mode; return; }
    fault = r.error;
    if (boot) { requested = 'draining'; log('[maintenance] FAULT ' + r.error + ' at boot → draining (new hunts refused) until the operator writes a valid mode'); }
    else log('[maintenance] FAULT ' + r.error + ' — keeping last valid request "' + requested + '"');
  }
  function evaluate() {
    const s = signature(); if (s !== sig) load(false);
    let next;
    if (requested === 'off') next = 'off';
    else if (requested === 'draining') next = 'draining';
    else if (effective === 'maintenance') next = 'maintenance';   // sticky: closing never creates new obligations; leave via explicit off/draining
    else {
      try { lastProbe = probe() || { safe: false, blockers: ['probe-empty'] }; } catch { lastProbe = { safe: false, blockers: ['probe-error'] }; }
      next = lastProbe.safe === true ? 'maintenance' : 'draining';
    }
    if (next !== effective) {
      const from = effective; effective = next; since = now();
      log(`[maintenance] ${from} → ${next} (requested ${requested}${fault ? ', fault ' + fault : ''})`);
      for (const fn of listeners) { try { fn(next, from, { requested, fault }); } catch (e) { log('[maintenance] listener ' + (e && e.message)); } }
    }
    return effective;
  }
  load(true); evaluate();
  return {
    file,
    evaluate,
    start() { if (!timer) { timer = setInterval(evaluate, pollMs); if (timer.unref) timer.unref(); } return this; },
    stop() { if (timer) clearInterval(timer); timer = null; },
    setProbe(fn) { probe = fn; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get mode() { return effective; },
    get requested() { return requested; },
    get fault() { return fault; },
    allowsNewHunt: () => requested === 'off' && effective === 'off',
    closed: () => effective === 'maintenance',
    // Public, cache-free, no secrets/amounts/addresses. blockers are generic codes only while waiting to close.
    publicStatus() {
      const out = { mode: effective, newHunts: requested === 'off' && effective === 'off', gameOpen: effective !== 'maintenance', since: new Date(since).toISOString() };
      if (requested === 'maintenance' && effective === 'draining') { out.closing = true; out.blockers = (lastProbe.blockers || []).slice(0, 12); }
      return out;
    },
    operatorStatus() { return { requested, effective, fault, since: new Date(since).toISOString(), probe: lastProbe }; },
  };
}
