// t1265u: atomic cross-store nickname registry (SQLite UNIQUE on normalized key).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { normalizeName, reservedNorms, NAME_TAKEN } from './name-norm.mjs';

const R_ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const isAddr = a => typeof a === 'string' && R_ADDR.test(a);
const short = a => a ? a.slice(0, 4) + '…' + a.slice(-3) : '?';

/**
 * @param {{ file: string, isStaff?: (a:string)=>boolean, log?: Function }} opts
 */
export function createNameRegistry({ file, isStaff = () => false, log = () => {} } = {}) {
  if (!file) throw new Error('name-registry: file required');
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS names(
      norm TEXT PRIMARY KEY,
      address TEXT NOT NULL,
      display TEXT NOT NULL,
      source TEXT NOT NULL,
      at INTEGER NOT NULL,
      grandfather INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS names_addr ON names(address);
    CREATE TABLE IF NOT EXISTS collisions(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      norm TEXT NOT NULL,
      address TEXT NOT NULL,
      display TEXT NOT NULL,
      source TEXT NOT NULL,
      at INTEGER NOT NULL,
      owner_address TEXT NOT NULL,
      noted_at INTEGER NOT NULL
    );
  `);

  const qGet = db.prepare('SELECT * FROM names WHERE norm=?');
  const qByAddr = db.prepare('SELECT * FROM names WHERE address=?');
  const qIns = db.prepare('INSERT INTO names(norm,address,display,source,at,grandfather) VALUES(?,?,?,?,?,?)');
  const qUpd = db.prepare('UPDATE names SET display=?, source=?, at=? WHERE norm=? AND address=?');
  const qDel = db.prepare('DELETE FROM names WHERE norm=? AND address=?');
  const qDelSrc = db.prepare('DELETE FROM names WHERE address=? AND source=? AND display=?');
  const qAll = db.prepare('SELECT * FROM names ORDER BY at ASC');
  const qInsCol = db.prepare('INSERT INTO collisions(norm,address,display,source,at,owner_address,noted_at) VALUES(?,?,?,?,?,?,?)');
  const qCols = db.prepare('SELECT * FROM collisions ORDER BY norm, at');

  let reserved = reservedNorms();

  function refreshReserved(extraNames = []) {
    reserved = reservedNorms(extraNames);
  }

  function ownerOf(norm) {
    return qGet.get(norm) || null;
  }

  /**
   * Claim display name for address from source ('game'|'chat'|'seed').
   * Empty name → release previous claim for that source if tracked via display match; returns ok.
   */
  function claim(address, display, { source = 'game', at = Date.now(), allowReserved = null } = {}) {
    if (!isAddr(address)) return { error: 'bad-address', code: 400 };
    const cleaned = String(display == null ? '' : display).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return { ok: true, released: true, profile: null };

    const norm = normalizeName(cleaned);
    if (!norm || norm.length < 2) return { error: 'bad-name', code: 400 };

    const staffOk = allowReserved != null ? !!allowReserved : isStaff(address);
    if (reserved.has(norm) && !staffOk) return { error: NAME_TAKEN, code: 'name-taken', reserved: true };

    const cur = qGet.get(norm);
    if (cur && cur.address !== address) {
      return { error: NAME_TAKEN, code: 'name-taken', owner: short(cur.address) };
    }
    if (cur && cur.address === address) {
      qUpd.run(cleaned, source, at, norm, address);
      return { ok: true, same: true, norm, display: cleaned };
    }
    try {
      qIns.run(norm, address, cleaned, source, at, 0);
      return { ok: true, norm, display: cleaned };
    } catch (e) {
      // race: unique violated
      const again = qGet.get(norm);
      if (again && again.address === address) return { ok: true, same: true, norm, display: cleaned };
      return { error: NAME_TAKEN, code: 'name-taken' };
    }
  }

  function release(address, display, { source } = {}) {
    if (!isAddr(address)) return { error: 'bad-address' };
    const norm = normalizeName(display);
    if (!norm) return { ok: true };
    const cur = qGet.get(norm);
    if (!cur || cur.address !== address) return { ok: true, missing: true };
    qDel.run(norm, address);
    return { ok: true, released: norm };
  }

  /**
   * Seed from existing stores. Does NOT rename anyone.
   * entries: [{ address, name, source, at }]
   * Returns collision groups (same norm, different addresses).
   */
  function seed(entries) {
    const byNorm = new Map(); // norm → [{address,name,source,at}]
    for (const e of entries || []) {
      if (!isAddr(e.address) || !e.name) continue;
      const display = String(e.name).replace(/\s+/g, ' ').trim();
      if (!display) continue;
      const norm = normalizeName(display);
      if (!norm) continue;
      const row = { address: e.address, name: display, source: e.source || 'seed', at: Number(e.at) || 0 };
      const arr = byNorm.get(norm) || [];
      arr.push(row);
      byNorm.set(norm, arr);
    }

    const collisions = [];
    db.exec('BEGIN');
    try {
      for (const [norm, rows] of byNorm) {
        // earliest at wins; tie-break by address
        rows.sort((a, b) => (a.at - b.at) || a.address.localeCompare(b.address));
        const owner = rows[0];
        const existing = qGet.get(norm);
        if (!existing) {
          qIns.run(norm, owner.address, owner.name, owner.source, owner.at || Date.now(), rows.length > 1 ? 1 : 0);
        } else if (existing.address !== owner.address) {
          // keep existing DB owner; note collision
        }
        const ownerAddr = (qGet.get(norm) || owner).address;
        const others = rows.filter(r => r.address !== ownerAddr);
        if (others.length) {
          const group = {
            norm,
            owner: { address: ownerAddr, short: short(ownerAddr), name: (qGet.get(norm) || owner).display || owner.name },
            others: others.map(r => ({ address: r.address, short: short(r.address), name: r.name, source: r.source, at: r.at })),
          };
          collisions.push(group);
          for (const o of others) {
            qInsCol.run(norm, o.address, o.name, o.source, o.at, ownerAddr, Date.now());
          }
          // mark grandfather on owner row
          db.prepare('UPDATE names SET grandfather=1 WHERE norm=?').run(norm);
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch {}
      throw e;
    }
    log(`[name-registry] seeded ${byNorm.size} norms · collisions ${collisions.length}`);
    return { norms: byNorm.size, collisions };
  }

  function list() { return qAll.all(); }
  function collisionList() { return qCols.all(); }

  function checkAvailable(address, display) {
    const cleaned = String(display == null ? '' : display).replace(/\s+/g, ' ').trim();
    if (!cleaned) return { ok: true, empty: true };
    const norm = normalizeName(cleaned);
    if (!norm) return { error: 'bad-name' };
    if (reserved.has(norm) && !isStaff(address)) return { error: NAME_TAKEN, code: 'name-taken', reserved: true };
    const cur = qGet.get(norm);
    if (cur && cur.address !== address) return { error: NAME_TAKEN, code: 'name-taken' };
    return { ok: true, norm };
  }

  return {
    claim, release, seed, ownerOf, list, collisionList, checkAvailable, refreshReserved,
    normalizeName, NAME_TAKEN, close: () => db.close(),
  };
}
