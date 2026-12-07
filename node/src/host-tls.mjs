// t2091 (PLAN §19.3): the player gateway serves the HOST's own CA certificate (Evernode keeps it in the instance at
// /contract/cfg/tlscert.pem + tlskey.pem and renews it itself), so browsers on https://spacehunt.space can open wss://host:port.
//  - loadHostTls(): first candidate pair that parses, whose key matches the cert, that is valid now and covers this host name;
//  - HostTlsWatcher: re-reads the files every checkMs (default 1 h) and on fs change; a NEW valid cert is swapped in with
//    server.setSecureContext() (no restart, open sockets keep their session); an invalid/expired file never replaces a good one;
//  - publicOk = false (no file / wrong host / expired) -> the node still runs the mesh (ephemeral cert, node-key auth) but tells
//    players and the signed peer list it is NOT a player entry (health.tls.publicOk).
// The key is read by this process only; it is never logged or reported (info = public certificate facts only).
import { readFileSync, existsSync, watch, statSync, accessSync, constants as fsConstants } from 'node:fs';
import { dirname } from 'node:path';
import { X509Certificate, createPrivateKey, createPublicKey } from 'node:crypto';
export const HOST_TLS_PATHS = [{ cert: '/contract/cfg/tlscert.pem', key: '/contract/cfg/tlskey.pem' }];
const pubDer = k => (k.type === 'public' ? k : createPublicKey(k)).export({ format: 'der', type: 'spki' }).toString('hex');
export function checkPair(certPem, keyPem, { host, now = Date.now() } = {}) {
  let x; try { x = new X509Certificate(certPem); } catch { return { ok: false, why: 'cert does not parse' }; }
  let k; try { k = createPrivateKey(keyPem); } catch { return { ok: false, why: 'key does not parse' }; }
  try { if (pubDer(k) !== pubDer(x.publicKey)) return { ok: false, why: 'key does not match cert' }; } catch { return { ok: false, why: 'key check failed' }; }
  const from = Date.parse(x.validFrom), to = Date.parse(x.validTo);
  const info = { subject: x.subject, subjectAltName: x.subjectAltName || null, issuer: x.issuer, validFrom: x.validFrom, validTo: x.validTo, fingerprint256: x.fingerprint256 };
  if (!(now >= from && now < to)) return { ok: false, why: 'not valid now', info };
  if (host && !x.checkHost(host)) return { ok: false, why: 'cert does not cover ' + host, info };
  const selfSigned = x.checkIssued(x);
  return { ok: true, info: { ...info, selfSigned, daysLeft: Math.floor((to - now) / 86400e3) } };
}
export function loadHostTls({ paths = HOST_TLS_PATHS, host, now, read = f => readFileSync(f, 'utf8'), exists = existsSync } = {}) {
  const tried = [];
  for (const p of paths) {
    if (!p || !p.cert || !p.key) continue;
    if (!exists(p.cert) || !exists(p.key)) { tried.push(p.cert + ': missing'); continue; }
    let cert, key; try { cert = read(p.cert); key = read(p.key); } catch (e) { tried.push(p.cert + ': ' + (e.code || 'unreadable')); continue; }
    const c = checkPair(cert, key, { host, now });
    if (c.ok) return { cert, key, path: p.cert, info: c.info, publicOk: !c.info.selfSigned, why: c.info.selfSigned ? 'self-signed' : null };
    tried.push(p.cert + ': ' + c.why);
  }
  return { cert: null, key: null, info: null, publicOk: false, why: tried.join('; ') || 'no candidate paths' };
}
// t2656: why a node has no public cert (S115/S116: xsh, jino7, n26 'EACCES'). Read-only stat of the cert dir + files and the process uid/gid,
//   shown in /health tls.diag. The fix itself is on the host (instance user must read cfg/tlscert.pem + tlskey.pem: evernode applyssl, or chown/chmod
//   like Sashimono does: cert 644, key 600, owner = the instance user). No secrets: modes/owners/sizes only, never file contents.
export function tlsDiag(paths = HOST_TLS_PATHS, { stat = statSync, access = accessSync } = {}) {
  const one = f => { try { const st = stat(f); let readable = true; try { access(f, fsConstants.R_OK); } catch (e) { readable = e.code || false; }
    return { path: f, uid: st.uid, gid: st.gid, mode: (st.mode & 0o7777).toString(8), size: st.size, mtime: st.mtime && st.mtime.toISOString ? st.mtime.toISOString() : null, readable }; } catch (e) { return { path: f, error: e.code || String(e.message).slice(0, 60) }; } };
  const out = { proc: { uid: typeof process.getuid === 'function' ? process.getuid() : null, gid: typeof process.getgid === 'function' ? process.getgid() : null }, files: [] };
  for (const p of paths) { if (!p || !p.cert) continue; out.files.push(one(dirname(p.cert)), one(p.cert), one(p.key)); }
  return out;
}
export class HostTlsWatcher {
  // o: { server (tls/https Server with setSecureContext), host, paths, current (loadHostTls result), checkMs, onChange(info), log, now }
  constructor(o) { Object.assign(this, { checkMs: 3600e3, paths: HOST_TLS_PATHS, onChange: () => {}, log: () => {}, now: () => Date.now() }, o); this.reloads = 0; this.watchers = []; }
  check() {
    if (this.server == null) return 'no server';
    const n = loadHostTls({ paths: this.paths, host: this.host, now: this.now() });
    const cur = this.current;
    if (!n.cert) { if (cur && cur.cert) this.log('host tls: files now invalid (' + n.why + '); keeping the loaded cert'); return 'kept'; }
    if (cur && cur.info && n.info.fingerprint256 === cur.info.fingerprint256) return 'same';
    try { this.server.setSecureContext({ cert: n.cert, key: n.key, minVersion: 'TLSv1.2' }); } catch (e) { this.log('host tls: setSecureContext failed', e.message); return 'error'; }
    this.current = n; this.reloads++;
    this.log('host tls: loaded', n.info.subject, 'valid to', n.info.validTo);
    try { this.onChange(n); } catch {}
    return 'reloaded';
  }
  start() {
    this.timer = setInterval(() => this.check(), this.checkMs); this.timer.unref?.();
    for (const p of this.paths) { try { const w = watch(p.cert, () => setTimeout(() => this.check(), 2000)); w.on('error', () => {}); this.watchers.push(w); } catch {} }
    return this;
  }
  stop() { clearInterval(this.timer); for (const w of this.watchers) try { w.close(); } catch {} }
}
