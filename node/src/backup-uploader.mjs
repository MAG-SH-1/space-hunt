// t2400: automatic Filecoin backup uploader (separate module; node-main only wires it). Never prints secrets.
// Coordinator-only, idle-only job: every 12 h and after each hunt -> archive (code + player/hunt/chat/stats data, secrets excluded)
// -> openssl AES-256-CBC (PBKDF2 600000, cluster passphrase from the sealed session file) -> Synapse upload with the SESSION key
// (the root key never goes on a node) -> writes filecoin/filecoin-propose.json -> the existing FilecoinPin tick collects OP P (3/5).
// Caps (settings ops.*, defaults, Lexx 03.12 10:06 Kyiv): 0.5 USDFC per run, 2 USDFC per rolling 30 days. Cost is estimated BEFORE the upload; over a cap = refuse. Configurable via ops.backupCapRunUsdfc / ops.backupCap30dUsdfc.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, mkdtempSync, chmodSync, statSync, symlinkSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSession, contentCid36, encryptArgs, EXCLUDES } from './filecoin-pin.mjs';

const H = 3600_000, D = 24 * H;
export function policy(ops = {}) {
  const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  return { on: ops.filecoinPin === true && ops.backupUpload !== false,
    everyMs: n(ops.backupEveryMs, 12 * H), afterHuntMs: n(ops.backupAfterHuntMs, 2 * 60_000), minGapMs: n(ops.backupMinGapMs, 30 * 60_000),
    retryMs: n(ops.backupRetryMs, 30 * 60_000), capRun: n(ops.backupCapRunUsdfc, 0.5), cap30d: n(ops.backupCap30dUsdfc, 2), windowMs: 30 * D };
}
export const cidToB32 = cid36 => { const A = 'abcdefghijklmnopqrstuvwxyz234567'; let bits = '', o = 'b'; for (const b of cid36) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) o += A[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return o; };

export class BackupUploader {
  // isCoord(): am I the coordinator; idle(): strict idle (no hunt/seats/hunters); buildArchive(pass) -> {path,size,cleanup}; upload({archive,session,ops}) -> {pieceCid,size,costUsdfc}; estimate(size,{session,ops}) -> USDFC number
  constructor({ ops = {}, keyDir, proposeFile, stateFile, isCoord, idle, buildArchive, upload, estimate, now = () => Date.now(), log = () => {}, readArchive = p => readFileSync(p) } = {}) {
    Object.assign(this, { ops, keyDir, proposeFile, stateFile, isCoord, idle, buildArchive, upload, estimate, now, log, readArchive });
    this.busy = false; this.pendingHuntAt = 0; this.timer = null; this.lastErr = null; this.lastErrAt = 0; this.lastAttemptAt = 0;
    this.st = this.load();
  }
  load() { try { const j = JSON.parse(readFileSync(this.stateFile, 'utf8')); return { lastPlainSha: j.lastPlainSha || null, lastCost: +j.lastCost || 0, lastOkAt: +j.lastOkAt || 0, lastCid: j.lastCid || null, lastSha: j.lastSha || null, lastPiece: j.lastPiece || null, lastSize: +j.lastSize || 0, spend: Array.isArray(j.spend) ? j.spend.filter(s => s && +s.at > 0 && +s.usdfc >= 0) : [] }; } catch { return { lastOkAt: 0, lastCid: null, lastSha: null, lastPiece: null, lastSize: 0, spend: [] }; } }
  save() { try { mkdirSync(join(this.stateFile, '..'), { recursive: true, mode: 0o700 }); const t = this.stateFile + '.tmp'; writeFileSync(t, JSON.stringify(this.st), { mode: 0o600 }); renameSync(t, this.stateFile); } catch (e) { this.log('backup state not saved: ' + e.message); } }
  spent30d() { const p = policy(this.ops), t = this.now(); return this.st.spend.filter(s => t - s.at < p.windowMs).reduce((a, s) => a + s.usdfc, 0); }
  sessionReady() { const s = this.keyDir ? loadSession(this.keyDir) : null; return !!(s && s.sessionKey && s.passphrase && s.authorizedOnChain !== false); }
  onHuntEnd() { this.pendingHuntAt = this.now(); }   // hook from mgr.onHuntEnd; the upload itself waits for idle + afterHuntMs
  due() {
    const p = policy(this.ops), t = this.now();
    if (t - this.lastAttemptAt < p.minGapMs && this.lastAttemptAt) return null;
    if (this.lastErrAt && t - this.lastErrAt < p.retryMs) return null;
    if (this.pendingHuntAt && t - this.pendingHuntAt >= p.afterHuntMs) return 'after-hunt';
    if (t - this.st.lastOkAt >= p.everyMs) return 'timer';
    return null;
  }
  async tick() {
    try { await this.repairZeroSpend(); } catch {}
    const p = policy(this.ops);
    if (!p.on) return { skipped: 'off' };
    if (this.busy) return { skipped: 'busy' };
    const why = this.due(); if (!why) return { skipped: 'not due' };
    if (!this.isCoord()) return { skipped: 'not coordinator' };
    if (!this.idle()) return { skipped: 'not idle' };
    if (!this.sessionReady()) { this.lastErr = 'session key/passphrase missing'; return { skipped: 'no session' }; }
    this.busy = true; this.lastAttemptAt = this.now();
    let arch = null;
    try {
      const sess = loadSession(this.keyDir);
      arch = await this.buildArchive(sess.passphrase);
      if (arch.plainSha && arch.plainSha === this.st.lastPlainSha) {   // nothing changed since the last upload: no fee, timer restarts
        this.st.lastOkAt = this.now(); this.save(); if (why === 'after-hunt') this.pendingHuntAt = 0; this.lastErr = null; this.lastErrAt = 0;
        return { ok: true, unchanged: true, why, cid: this.st.lastCid };
      }
      const est = await this.estimate(arch.size, { session: sess, ops: this.ops });
      if (!(est >= 0)) throw new Error('cost estimate unavailable');
      if (est > p.capRun) throw new Error('refused: estimate ' + est + ' USDFC > cap per run ' + p.capRun);
      if (this.spent30d() + est > p.cap30d) throw new Error('refused: 30-day cap ' + p.cap30d + ' USDFC would be exceeded (spent ' + this.spent30d().toFixed(4) + ')');
      if (!this.idle()) throw new Error('game became busy, upload postponed');   // idle again right before the money moves
      const buf = this.readArchive(arch.path), sha = createHash('sha256').update(buf).digest('hex'), cid36 = contentCid36(buf);
      const r = await this.upload({ buf, sha256: sha, session: sess, ops: this.ops });
      const cost = (r.costUsdfc == null || !Number.isFinite(+r.costUsdfc)) ? est : +r.costUsdfc;   // t2400c: SDK returns null — do not coerce to 0
      this.st.spend.push({ at: this.now(), usdfc: cost }); this.st.spend = this.st.spend.filter(s => this.now() - s.at < p.windowMs);
      Object.assign(this.st, { lastOkAt: this.now(), lastCid: cidToB32(cid36), lastSha: sha, lastPiece: r.pieceCid ? String(r.pieceCid) : null, lastSize: buf.length, lastPlainSha: arch.plainSha || null, lastCost: cost });
      this.save();
      mkdirSync(join(this.proposeFile, '..'), { recursive: true, mode: 0o700 });
      const t = this.proposeFile + '.tmp';
      writeFileSync(t, JSON.stringify({ sha256: sha, contentCid: this.st.lastCid, contentCidHex: cid36.toString('hex'), pieceCid: this.st.lastPiece, at: new Date(this.now()).toISOString(), reason: why }), { mode: 0o600 }); renameSync(t, this.proposeFile);
      if (why === 'after-hunt') this.pendingHuntAt = 0;
      this.lastErr = null; this.lastErrAt = 0;
      this.log('backup uploaded (' + why + ') ' + this.st.lastCid + ' ' + buf.length + ' B, ' + cost + ' USDFC');
      return { ok: true, why, cid: this.st.lastCid, sha256: sha, cost };
    } catch (e) {
      this.lastErr = String(e && e.message || e).replace(/0x[0-9a-fA-F]{40,}/g, '<hex>').slice(0, 200); this.lastErrAt = this.now();
      this.log('backup failed: ' + this.lastErr); return { ok: false, error: this.lastErr };
    } finally { this.busy = false; try { if (arch && arch.cleanup) arch.cleanup(); } catch {} }
  }
  // t2400c: a recorded 0-USDFC upload (SDK returned null, coerced to 0) is rewritten once from the estimate for lastSize. lastCost>0 afterwards, so a restart does not double-count.
  async repairZeroSpend() {
    if (this._repairedZero) return false;
    if (!(this.st.lastSize > 0) || +this.st.lastCost > 0) { if (+this.st.lastCost > 0) this._repairedZero = true; return false; }
    if (!this.estimate || !this.sessionReady()) return false;
    const sess = loadSession(this.keyDir);
    const est = await this.estimate(this.st.lastSize, { session: sess, ops: this.ops });
    if (!(est > 0)) return false;
    let n = 0;
    for (const s of this.st.spend || []) { if (!(+s.usdfc > 0) && (!this.st.lastOkAt || +s.at === +this.st.lastOkAt)) { s.usdfc = est; n++; } }
    if (n === 0 && this.st.lastOkAt) this.st.spend.push({ at: this.st.lastOkAt, usdfc: est });
    this.st.lastCost = est; this.save(); this._repairedZero = true;
    this.log('backup repaired zero-cost spend to ' + est + ' USDFC (' + this.st.lastSize + ' B)');
    return true;
  }
  start(everyMs = 60_000) { if (this.timer) return this; this.timer = setInterval(() => this.tick().catch(e => this.log('backup tick: ' + e.message)), everyMs); if (this.timer.unref) this.timer.unref(); this.repairZeroSpend().catch(e => this.log('backup repair: ' + e.message)); return this; }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  health() { const p = policy(this.ops), t = this.now(); let sr = false; try { sr = this.sessionReady(); } catch {}
    return { on: p.on, sessionReady: sr, coordinator: !!(() => { try { return this.isCoord(); } catch { return false; } })(), lastUpload: this.st.lastOkAt ? new Date(this.st.lastOkAt).toISOString() : null, lastCid: this.st.lastCid, lastPiece: this.st.lastPiece, lastCostUsdfc: this.st.lastCost || 0, lastSize: this.st.lastSize,
      nextDueInMs: Math.max(0, p.everyMs - (t - this.st.lastOkAt)), huntPending: !!this.pendingHuntAt, spent30dUsdfc: +this.spent30d().toFixed(6), capRunUsdfc: p.capRun, cap30dUsdfc: p.cap30d, lastError: this.lastErr, busy: this.busy }; }
}

// ---- default archive builder: tar (secrets excluded) + openssl AES-256-CBC. Passphrase goes through a 0600 temp file, deleted after. ----
const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, { maxBuffer: 1 << 20 }, (e, so, se) => e ? rej(new Error(cmd + ' failed: ' + String(se || e.message).slice(0, 120))) : res(so)));
export const CODE_EXCLUDES = ['node_modules', '*.log', '*.log.*', 'filecoin', '.git', '*.tgz', '*.tar', '*.enc'];
export function makeArchiveBuilder({ roots, extraExcludes = CODE_EXCLUDES, tmp = tmpdir(), maxBytes = 300 * 1024 * 1024 } = {}) {   // roots: [{ dir, as }]
  return async pass => {
    const d = mkdtempSync(join(tmp, 'shbk-')); chmodSync(d, 0o700);
    const raw = join(d, 'a.tar'), tar = join(d, 'a.tar.gz'), enc = join(d, 'a.tar.gz.enc'), pf = join(d, 'p');
    try {
      writeFileSync(pf, pass, { mode: 0o600 });
      const st = join(d, 'stage'); mkdirSync(st, { mode: 0o700 });   // symlink staging: one prefix per root, tar -h follows
      for (const r of roots.filter(r => existsSync(r.dir))) symlinkSync(r.dir, join(st, r.as));
      const args = ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '-chf', raw]; for (const x of [...EXCLUDES, ...extraExcludes]) args.push('--exclude=' + x);
      args.push('-C', st, '.');
      await run('tar', args);
      if (statSync(raw).size > maxBytes) throw new Error('archive too large (' + statSync(raw).size + ' B > ' + maxBytes + ')');
      const plainSha = await new Promise((res, rej) => { const h = createHash('sha256'); import('node:fs').then(f => f.createReadStream(raw).on('data', c => h.update(c)).on('end', () => res(h.digest('hex'))).on('error', rej)); });
      await run('sh', ['-c', 'gzip -n -6 -c "$0" > "$1"', raw, tar]); rmSync(raw, { force: true });
      const [c, ...a] = encryptArgs(tar, enc, pf); await run(c, a);
      return { path: enc, size: statSync(enc).size, plainSha, cleanup: () => rmSync(d, { recursive: true, force: true }) };
    } catch (e) { rmSync(d, { recursive: true, force: true }); throw e; }
  };
}

// ---- default Synapse uploader (lazy). SDK = src/synapse-bundle.mjs in the package, or SHEVR_SYNAPSE_DIR (node_modules with viem + @filoz/*) ----
export async function loadSynapse(dir = process.env.SHEVR_SYNAPSE_DIR) {
  if (!dir) {   // t2400a4: SDK ships in the package as one esbuild file (viem + @filoz/synapse-sdk + session-key), ~0.9 MB
    const b = new URL('./synapse-bundle.mjs', import.meta.url);
    if (!existsSync(fileURLToPath(b))) throw new Error('synapse sdk missing (no src/synapse-bundle.mjs, no SHEVR_SYNAPSE_DIR)');
    const m = await import(b.href); return { viem: m.viem, sdk: m.sdk, SK: m.SK };
  }
  const { createRequire } = await import('node:module'); const rq = createRequire(join(dir, 'x.js'));
  const imp = async n => import(rq.resolve(n));
  const viem = await imp('viem'), sdk = await imp('@filoz/synapse-sdk'), SK = await imp('@filoz/synapse-core/session-key');
  return { viem, sdk, SK };
}
const usd = v => Number(BigInt(v || 0n)) / 1e18;
export function makeSynapseIo({ rpc = 'https://api.node.glif.io/rpc/v1', load = loadSynapse, copies = 2, source = 'spacehunt-t2192' } = {}) {
  // source 'spacehunt-t2192' = metadata of the 2 live data sets (2003 / 2004, made 28.11): new pieces go there, no new data set fee
  let mod = null;
  const mk = async (session, ops, signer = true) => {
    mod ||= await load(); const { viem, sdk, SK } = mod;
    const root = session.rootAddress || ops.filecoinRoot, transport = viem.http(ops.filecoinRpc || rpc), src = ops.filecoinSource || source;
    if (!signer) return sdk.Synapse.create({ account: root, chain: sdk.mainnet, transport, source: src });   // read-only (no key)
    const sk = SK.fromSecp256k1({ privateKey: session.sessionKey, root, chain: sdk.mainnet, transport }); await sk.syncExpirations();
    return sdk.Synapse.create({ account: root, chain: sdk.mainnet, transport, sessionKey: sk, requiredPermissions: [SK.CreateDataSetPermission, SK.AddPiecesPermission], source: src });
  };
  const ourSets = async (s, root, src, n) => { const ds = await s.storage.findDataSets({ address: root }); return (ds || []).filter(d => d.isLive !== false && d.metadata && d.metadata.source === src).slice(0, n); };
  return {
    // one-time cost of this run = fees (add pieces / create set) + extra lockup, summed over the copies. depositNeeded > 0 -> refuse (a session key cannot deposit).
    estimate: async (size, { session, ops }) => {
      const s = await mk(session, ops, false), root = session.rootAddress || ops.filecoinRoot, n = Number(ops.filecoinCopies) || copies;
      const sets = await ourSets(s, root, ops.filecoinSource || source, n); let total = 0;
      for (let i = 0; i < n; i++) {
        const c = await s.storage.getUploadCosts({ pieceSizes: [BigInt(size)], ...(sets[i] ? { dataSetId: BigInt(sets[i].dataSetId ?? sets[i].pdpVerifierDataSetId) } : {}) });
        if (c.depositNeeded > 0n) throw new Error('refused: Filecoin Pay needs a deposit of ' + usd(c.depositNeeded).toFixed(4) + ' USDFC (root wallet must top up)');
        total += usd(c.fees.total) + usd(c.lockups.total);
      }
      return Math.round(total * 1e6) / 1e6;
    },
    upload: async ({ buf, session, ops }) => {
      const s = await mk(session, ops), root = session.rootAddress || ops.filecoinRoot, n = Number(ops.filecoinCopies) || copies;
      const sets = await ourSets(s, root, ops.filecoinSource || source, n);
      const r = await s.storage.upload(buf, { copies: n, ...(sets.length === n ? { dataSetIds: sets.map(d => BigInt(d.dataSetId ?? d.pdpVerifierDataSetId)) } : {}) });
      if (!r.complete && (r.copies || []).length < 1) throw new Error('upload incomplete'); const got = await s.storage.download({ pieceCid: r.pieceCid });
      if (createHash('sha256').update(Buffer.from(got)).digest('hex') !== createHash('sha256').update(buf).digest('hex')) throw new Error('retrieved bytes do not match');
      return { pieceCid: String(r.pieceCid), size: r.size, copies: (r.copies || []).length, costUsdfc: null };
    },
  };
}

// ---- the single call node-main makes. Returns the object for /health (getter, so lastUpload/lastCid are live). ----
export async function wireBackup({ ops, keyDir, proposeFile, stateFile, pMgr, idle, plDir, contractDir, log }) {
  const io = makeSynapseIo();
  const bk = new BackupUploader({ ops, keyDir, proposeFile, stateFile, isCoord: () => !!pMgr && pMgr.isCoord(), idle, log,
    buildArchive: makeArchiveBuilder({ roots: [{ dir: plDir, as: 'data' }, { dir: fileURLToPath(new URL('..', import.meta.url)), as: 'code' }] }), estimate: io.estimate, upload: io.upload });   // code = the running app tree (not the contract dir: it holds node.log)
  if (pMgr) { const prev = pMgr.onHuntEnd; pMgr.onHuntEnd = (...a) => { try { bk.onHuntEnd(); } catch {} return prev ? prev(...a) : undefined; }; }
  return bk.start();
}
