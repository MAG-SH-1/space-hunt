// Private source metadata, not player data. The entire analytics/ namespace is statically denied.
// One authoritative bilingual history. Prepared entries are never returned to the UI.
import { readFile } from 'node:fs/promises';
const file = new URL('./releases.json', import.meta.url);
const versionParts = v => v.split('.').map(Number);
const compare = (a, b) => { const x = versionParts(a.version), y = versionParts(b.version); return x[0]-y[0] || x[1]-y[1] || x[2]-y[2]; };
const exactKeys = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join('|') === [...keys].sort().join('|');
export function parseReleaseHistory(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 64000) throw Error('release history size');
  const j = JSON.parse(raw);
  if (!exactKeys(j, ['v', 'releases']) || j.v !== 1 || !Array.isArray(j.releases) || !j.releases.length || j.releases.length > 100) throw Error('release history schema');
  const seen = new Set();
  for (const r of j.releases) {
    if (!exactKeys(r, ['version', 'date', 'status', 'description']) || typeof r.version !== 'string' || !/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(r.version) || seen.has(r.version)) throw Error('release version');
    seen.add(r.version);
    if (!['baseline', 'released', 'prepared'].includes(r.status)) throw Error('release status');
    if (r.status === 'prepared' ? r.date !== null : typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !Number.isFinite(Date.parse(r.date)) || new Date(r.date).toISOString().slice(0,10) !== r.date) throw Error('release date');
    if (!exactKeys(r.description, ['en', 'ru']) || !['en', 'ru'].every(l => typeof r.description[l] === 'string' && r.description[l].trim() && r.description[l].length <= 600)) throw Error('release descriptions');
  }
  return j.releases.filter(r => r.status !== 'prepared').sort((a,b) => compare(b,a));
}
// Read at request time so a separately reviewed post-verification metadata publication needs no second restart.
export async function readReleaseHistory() { return parseReleaseHistory(await readFile(file, 'utf8')); }
