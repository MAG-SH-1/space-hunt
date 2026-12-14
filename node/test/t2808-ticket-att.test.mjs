// t2808 (in zz t2856) node spec test: a screenshot attached to a NEW ticket must be viewable by its owner and by crew. Usage: node ticket-att.test.mjs <dir with comms-extras.mjs>
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const dir = resolve(process.argv[2] || new URL('../src', import.meta.url).pathname);   // t2856 zz: default = this tree's src/
const { CommsExtras } = await import(pathToFileURL(dir + '/comms-extras.mjs').href);
const OWNER = 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN', CREW = 'rMAGjhTxprnejJyePGVpGWoVayfbCrVZKx', OTHER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const webp = tag => Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBP'), Buffer.from(tag.padEnd(16, '.'))]);
let n = 0; const mk = () => ({ makeImg: async () => ({ out: { full: webp('full' + (n++)), thumb: webp('thumb' + n), w: 800, h: 600, tw: 360, th: 270 } }) });
const X = new CommsExtras({ dir: mkdtempSync(join(tmpdir(), 'cx-')), id: 1, staff: new Set([CREW]), raven: async () => ({ has: true }), ...mk() });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// 1. new ticket with a screenshot (upload before the ticket exists: no ticket id)
const up = await X.upload(OWNER, Buffer.from('x'), { ctx: 'ticket', ticketId: null }); ok(up.ok, 'upload before the ticket exists');
const t = await X.openTicket(OWNER, { category: 'bug', subject: 'No screenshot', text: 'see picture', atts: [up.att.id] }); ok(t.ok, 'openTicket with attachment');
ok(!!X.img(OWNER, up.att.id, true), 'owner sees the thumbnail of a new-ticket screenshot');
ok(!!X.img(OWNER, up.att.id, false), 'owner sees the full picture');
ok(!!X.img(CREW, up.att.id, true), 'crew sees it');
ok(!X.img(OTHER, up.att.id, true), 'a stranger does NOT see it');
// 2. reply flow (ticket id known at upload) keeps working, both sides
const up2 = await X.upload(CREW, Buffer.from('y'), { ctx: 'ticket', ticketId: t.ticket.id }); ok(up2.ok, 'crew upload for the open ticket');
await X._gap?.(); X.lastPost.clear();
const rp = await X.replyTicket(CREW, t.ticket.id, 'answer', [up2.att.id]);
if (rp) { ok(rp.ok, 'crew reply with attachment'); ok(!!X.img(OWNER, up2.att.id, true), 'owner sees the crew reply picture'); ok(!X.img(OTHER, up2.att.id, true), 'stranger does not see the reply picture'); }
// 3. record written by the old code (tid null, used tm<mid>) is readable without a migration
const old = X.get('atts', up.att.id); X.put('atts', up.att.id, { ...old, tid: null }); ok(!!X.img(OWNER, up.att.id, true), 'old record with tid=null is readable (no migration)');
process.exit(fails ? 1 : 0);
