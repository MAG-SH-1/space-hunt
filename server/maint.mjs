#!/usr/bin/env node
// t1193u / t1312u · Operator CLI for maintenance mode (run ON the server, as root or the service user). No network mutation:
// it writes only the private file data/maintenance.json; the running server picks it up within ~1 s.
//   node maint.mjs status
//   node maint.mjs draining   [--note "text"]   — lobby warning, new hunts/tickets refused, current hunt finishes
//   node maint.mjs maintenance [--note "text"] [--wait 900] — close once empty & no obligations (stays draining until then)
//   node maint.mjs off                           — reopen (explicit; never automatic)
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRequest, writeRequest, MODES, serviceOwner } from './maintenance.mjs';
// t1312u: the service runs as spacehunt. The CLI may run as root or as that service user.
// Root writes are chowned to the owner of data/ so the running service can read the 0600 file.
// MAINTENANCE_CLI_UID remains a test-only override for disposable /tmp runs.
const here = dirname(fileURLToPath(import.meta.url));
const file = process.env.MAINTENANCE_FILE || join(here, 'data', 'maintenance.json');
const owner = serviceOwner(file);
const wantUids = process.env.MAINTENANCE_CLI_UID != null
  ? [Number(process.env.MAINTENANCE_CLI_UID)]
  : [...new Set([0, owner && owner.uid].filter(u => u != null))];
const port = Number(process.env.PORT || 8093);
const args = process.argv.slice(2), cmd = args[0] || 'status';
const opt = k => { const i = args.indexOf(k); return i > 0 ? args[i + 1] : null; };
async function live() {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/maintenance`, { signal: AbortSignal.timeout(3000), cache: 'no-store' }); return r.ok ? await r.json() : { error: 'HTTP ' + r.status }; }
  catch (e) { return { error: 'unreachable: ' + (e && e.cause && e.cause.code || e.message) }; }
}
async function status() { const f = readRequest(file); const s = await live(); console.log(JSON.stringify({ file, request: f, server: s }, null, 1)); return { f, s }; }
if (cmd === 'status') { await status(); process.exit(0); }
if (!MODES.includes(cmd)) { console.error('usage: node maint.mjs status|' + MODES.join('|') + ' [--note text] [--wait seconds]'); process.exit(2); }
if (!wantUids.includes(process.geteuid())) { console.error(`refusing: run as root or as the service user (uid ${owner ? owner.uid : '?'}) so the server can read the file; current uid ${process.geteuid()}`); process.exit(4); }
const before = readRequest(file);
const after = writeRequest(file, cmd, { by: 'cli', note: opt('--note') });
console.log(JSON.stringify({ file, before, after }));
const waitS = Number(opt('--wait') || (cmd === 'maintenance' ? 0 : 5));
const want = cmd === 'maintenance' ? 'maintenance' : cmd;
const until = Date.now() + Math.max(0, waitS) * 1000;
let s = await live();
while (Date.now() < until && s.mode !== want) { await new Promise(r => setTimeout(r, 1000)); s = await live(); }
console.log(JSON.stringify({ server: s }));
if (s.mode !== want) { console.log(cmd === 'maintenance' ? 'requested; server is draining until safe (see blockers). Re-run status.' : 'server has not applied the mode yet'); process.exit(waitS ? 3 : 0); }
