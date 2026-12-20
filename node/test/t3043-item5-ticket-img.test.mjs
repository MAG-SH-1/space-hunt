// t3043 Item 5 (Bug 2): Ticket screenshot sync/503 + client failover/retry (red before fix, green after)
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { generateKeyPairSync } from 'node:crypto';
import vm from 'node:vm';
import { CommsExtras } from '../src/comms-extras.mjs';
import { CommsApi, CommsTokens } from '../src/comms-api.mjs';

const OWNER = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN';
const CREW  = 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx';
const OTHER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const webp = tag => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.from(tag)]);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

const dirA = mkdtempSync(join(tmpdir(), 'cxA-'));
const dirB = mkdtempSync(join(tmpdir(), 'cxB-'));
try {
  let n = 0;
  const mk = () => ({ makeImg: async () => ({ out: { full: webp('full' + (++n)), thumb: webp('thumb' + n), w: 800, h: 600, tw: 360, th: 270 } }) });
  const A = new CommsExtras({ dir: dirA, id: 1, staff: new Set([CREW]), raven: async () => ({ has: true }), ...mk() });
  const B = new CommsExtras({ dir: dirB, id: 2, staff: new Set([CREW]), raven: async () => ({ has: true }), ...mk() });

  // Fake mesh to observe immediate get-blob requests from B
  const sentFromB = [];
  B.net = { connected: () => [1], send: (_from, to, m) => sentFromB.push({ to, m }), broadcast: (_from, m) => sentFromB.push({ to: '*', m }) };

  // 1. Node A uploads screenshot & opens ticket -> att record should carry tid
  const up = await A.upload(OWNER, Buffer.from('img'), { ctx: 'ticket', ticketId: null });
  const t = await A.openTicket(OWNER, { category: 'bug', subject: 'Screenshot', text: 'attached', atts: [up.att.id] });
  ok(t.ok, 'openTicket with screenshot succeeded on Node A');
  const attRecA = A.get('atts', up.att.id);
  ok(attRecA && attRecA.tid === t.ticket.id, 'openTicket bind sets tid on atts record');

  // 2. Node B receives metadata via dump (NO blob on disk yet), and want tries were previously exhausted (>20)
  B.applyDump(A.dump(), false);
  const h = attRecA.h;
  B.want.set(h, 25);

  // Build CommsApi on Node B to test HTTP /api/comms/img status
  const kp = generateKeyPairSync('ed25519');
  const rawPub = kp.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  const pubHex = 'ED' + rawPub.toString('hex').toUpperCase();
  const tokens = new CommsTokens({ id: 2, priv: kp.privateKey, roster: [{ id: 2, pub: pubHex }] });
  const apiB = new CommsApi({ extras: B, tokens, store: { msgs: new Map(), cprof: new Map(), online: () => 0, on: () => {}, info: () => ({}) }, players: { get: () => null } });

  const reqImg = async (addr, id) => {
    const tok = tokens.issue(addr, 'sid1');
    const q = { method: 'GET', url: '/api/comms/img?id=' + id + '&thumb=1', headers: { authorization: 'Bearer ' + tok } };
    let status = 0, headers = {}, body = null;
    const s = {
      headersSent: false,
      writeHead(c, hd = {}) { status = c; headers = hd; this.headersSent = true; },
      end(b) { body = b; }
    };
    await apiB.handle(q, s);
    return { status, headers, body };
  };

  const rOwnerMissing = await reqImg(OWNER, up.att.id);
  ok(rOwnerMissing.status === 503, 'Node B returns 503 (syncing) for authorized att whose blob is missing locally (got ' + rOwnerMissing.status + ')');
  ok(sentFromB.some(x => x.m && x.m.k === 'get' && x.m.h === h), 'Node B immediately requests missing blob from peer instead of waiting 60s');
  ok((B.want.get(h) || 0) <= 1, 'Node B resets exhausted want tries on demand');

  // Stranger must still get 404 (not 503!)
  const rOther = await reqImg(OTHER, up.att.id);
  ok(rOther.status === 404, 'Unauthorized stranger still gets 404 (got ' + rOther.status + ')');

  // Once blob arrives from A, Node B returns 200 image/webp
  const fFull = A.readBlob(h, false), fThumb = A.readBlob(h, true);
  B.onMsg(1, { k: 'blob', h, f: { full: fFull.toString('base64'), thumb: fThumb.toString('base64') } });
  const rOwnerOk = await reqImg(OWNER, up.att.id);
  ok(rOwnerOk.status === 200 && Buffer.isBuffer(rOwnerOk.body), 'Node B returns 200 image/webp once blob arrives');

  // 3. Client sh-boot.js: nodeFetch fails over across nodes on 404/503 for /api/comms/img
  const shBootSrc = readFileSync('/workspace/t3043-item5-fixes/client/sh-boot.js', 'utf8');
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(String(url));
    if (String(url).startsWith('https://nodeB')) return new Response('{"error":"No image"}', { status: 404 });
    if (String(url).startsWith('https://nodeA')) return new Response(webp('ok'), { status: 200, headers: { 'content-type': 'image/webp' } });
    return new Response('{}', { status: 500 });
  };
  const sandbox = {
    window: null, location: { href: 'https://spacehunt.space/comms/', host: 'spacehunt.space' },
    fetch: fakeFetch, Headers, Response, URL, Promise, Date, Math, setTimeout, clearTimeout,
    SH_BOOT_MANUAL: true, addEventListener: () => {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(shBootSrc, sandbox);
  sandbox.SHBoot.install();
  sandbox.SHBoot.setNodes([
    { id: 2, base: 'https://nodeB', ws: 'wss://nodeB', up: true, ms: 10 },
    { id: 1, base: 'https://nodeA', ws: 'wss://nodeA', up: true, ms: 20 }
  ]);
  const res = await sandbox.fetch('/api/comms/img?id=' + up.att.id + '&thumb=1', { headers: { authorization: 'Bearer tok' } });
  ok(res.status === 200 && calls.length === 2, 'sh-boot nodeFetch fails over from 404 Node B to 200 Node A for /api/comms/img (status=' + res.status + ', calls=' + calls.length + ')');
} finally {
  try { rmSync(dirA, { recursive: true, force: true }); rmSync(dirB, { recursive: true, force: true }); } catch {}
}
process.exit(fails ? 1 : 0);
