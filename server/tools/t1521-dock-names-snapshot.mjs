// t1521u: one-shot snapshot of dock names → 3d/dock-names-snapshot.mjs (frontend fallback until /api/dock-names is live).
// Read-only: local /api/starmap, data/player-profiles.json (names only), public Xaman account-meta.
import { readFileSync, writeFileSync } from 'node:fs';
import { createDockNames } from '../dock-names.mjs';
const root = new URL('..', import.meta.url).pathname;
const HIDE = (process.env.DOCK_NAMES_HIDE || '').split(',').filter(Boolean);
const prof = JSON.parse(readFileSync(root + 'data/player-profiles.json', 'utf8'));
const sm = await (await fetch('http://127.0.0.1:8093/api/starmap?mode=funding', { headers: { host: 'spacehunt.space' } })).json();
const dn = createDockNames({ starmap: async () => sm, profileNameOf: a => (prof[a] && prof[a].name) || null, gapMs: 500, hideExplorer: HIDE });
await dn.refreshRavens();
for (let i = 0; i < 240; i++) { await new Promise(r => setTimeout(r, 500)); const pending = [...dn._ravens().keys()].filter(a => !dn._cache.has(a)).length; if (!pending) break; }
const out = dn.names(); dn.stop();
const body = '// t1521u: generated snapshot of dock display names (fallback; live source is /api/dock-names). Display only.\n'
  + 'export default Object.freeze(' + JSON.stringify(out).replace(/\u2028|\u2029/g, '') + ');\n';
writeFileSync(root + '3d/dock-names-snapshot.mjs', body);
console.log(JSON.stringify(out.names, null, 1));
