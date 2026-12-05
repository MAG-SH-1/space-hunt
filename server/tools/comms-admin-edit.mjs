#!/usr/bin/env node
// t1261u · Lexx admin edit of any chat message (history + live broadcast).
// Usage (on the game host, as root):
//   node /opt/space-hunt/tools/comms-admin-edit.mjs <msgId> --file /path/to/body.txt
//   node /opt/space-hunt/tools/comms-admin-edit.mjs <msgId> --stdin < body.txt
// Uses staff address rLexx… + COMMS_HMAC_SECRET from /opt/space-hunt/.env (never printed).
// Calls POST /api/comms/mod/edit on 127.0.0.1:8093. Requires captain's explicit order.
import fs from 'node:fs';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
const ROOT = process.env.SPACE_HUNT_ROOT || '/opt/space-hunt';
const API = process.env.COMMS_API || 'http://127.0.0.1:8093';
const STAFF = process.env.COMMS_ADMIN_EDIT_AS || 'rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto';
const id = Number(process.argv[2]);
if (!id) { console.error('usage: comms-admin-edit.mjs <msgId> --file <path> | --stdin'); process.exit(2); }
let body;
const fi = process.argv.indexOf('--file');
if (fi >= 0) body = fs.readFileSync(process.argv[fi + 1], 'utf8');
else if (process.argv.includes('--stdin')) body = fs.readFileSync(0, 'utf8');
else { console.error('need --file or --stdin'); process.exit(2); }
body = body.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
if (body.endsWith('\n') && !body.endsWith('\n\n')) body = body.slice(0, -1); // keep intentional trailing newlines only if double

function loadSecret() {
  if (process.env.COMMS_HMAC_SECRET) return process.env.COMMS_HMAC_SECRET;
  const env = fs.readFileSync(ROOT + '/.env', 'utf8');
  const m = env.match(/^\s*COMMS_HMAC_SECRET\s*=\s*(.*)$/m);
  if (!m) throw new Error('COMMS_HMAC_SECRET missing');
  let v = m[1].trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v;
}
const secret = loadSecret();
const b64u = s => Buffer.from(s).toString('base64url');
const sign = s => createHmac('sha256', secret).update(s).digest('base64url');
const payload = b64u(JSON.stringify({ a: STAFF, exp: Date.now() + 3600_000, v: 1 }));
const tok = payload + '.' + sign(payload);
const r = await fetch(API + '/api/comms/mod/edit', {
  method: 'POST', cache: 'no-store',
  headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' },
  body: JSON.stringify({ id, body }),
});
const j = await r.json().catch(() => ({}));
if (!r.ok || j.error) { console.error('FAIL', r.status, j.error || j); process.exit(1); }
console.log(JSON.stringify({ ok: true, id: j.m && j.m.id, editedAt: j.m && j.m.editedAt, editCount: j.m && j.m.editCount, len: j.m && (j.m.body || '').length, unchanged: !!j.unchanged }, null, 2));
