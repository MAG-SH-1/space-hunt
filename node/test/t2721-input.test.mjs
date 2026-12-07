// t2721: input trace + label-drop reply. Same scripted hunt on the OLD tree (cwqehrzd) and this tree: state hash identical on every tick (the notes are log-only);
// the notes/lines/replies exist: 'pos' ~1/s with node vs client pos and k=ok/rej/label/proto, label-drop with BOTH labels, input-dropped reply to the client
// (view message, not an event), protocol/movement reasons, rate limit, no secrets.
import { createRequire } from 'node:module';
import { PlayerGateway } from '../src/gateway.mjs';
const OLD = process.env.OLD_TREE || '/workspace/t2720-logfix/tree';
const NEW = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
async function run(dir, notes) {
  const E = await import(dir + '/src/engine-hunt.mjs'), K = await import(dir + '/game/hunt-core.mjs'), eng = E.makeHuntEngine({ starmap: sm }), C = K.C;
  const A = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }).ravens[0].address;
  const w = eng.create({ game: { sid: 'S120', ledgerHash: 'AB12', players: [A], treasureXah: 91, mode: 'hookG', huntMs: 600000, extractMs: 30000 }, _onNote: notes ? (k, f) => notes.push([k, f]) : undefined });
  const hashes = [], step = o => { eng.step(w, o); hashes.push(w.h.stateHash()); };
  step([[A, { t: '_join', c: 'c1' }]]); const P = w.h.room.peers.get(A); let seq = 0;
  const st = (dx, extra = {}) => [A, { t: 'state', x: P.x + dx, y: P.y, z: P.z, yaw: 0, pitch: 0, seq: ++seq, epoch: P.authority ? P.authority.epoch : 'x', c: 'c1', ...extra }];
  for (let i = 0; i < 60; i++) {
    const ops = [];
    if (i === 0) step([]);
    if (i % 2 === 0) ops.push(st(1));                    // applied
    if (i % 5 === 1) ops.push(st(0, { c: 'OLD-LABEL' }));// label mismatch (the replaced window)
    if (i % 7 === 2) ops.push(st(99999));                // movement envelope -> rejected
    if (i % 11 === 3) ops.push(st(0, { epoch: 'stale' }));// protocol: connection-epoch
    if (i % 13 === 4) ops.push([A, { t: 'fire', seq: 1, dx: 1, dy: 0, dz: 0, volleyIndex: 0, epoch: P.authority ? P.authority.epoch : 'x', c: 'c1' }]); // replayed sequence
    step(ops);
  }
  return { hashes, w, A };
}
const nn = []; const o = await run(OLD, null), a = await run(NEW, nn);
ok(o.hashes.length === a.hashes.length && o.hashes.every((h, i) => h === a.hashes[i]), `H1 state hash identical old vs new on all ${o.hashes.length} ticks (label/protocol/movement drops traced)`);
const kinds = nn.reduce((m, [k]) => (m[k] = (m[k] || 0) + 1, m), {}); console.log('INFO ' + JSON.stringify(kinds));
ok(kinds['state-ok'] > 10 && kinds['in-label'] > 5 && kinds['state-rej'] > 3 && kinds['in-proto'] > 3, 'N1 core notes: state-ok / in-label / state-rej / in-proto all fire');
const lb = nn.find(([k]) => k === 'in-label'); ok(lb && lb[1].have === 'c1' && lb[1].got === 'OLD-LABEL' && lb[1].t === 'state', 'N2 in-label carries old (node) and new (client) label + message type', JSON.stringify(lb && lb[1]));
const sr = nn.find(([k]) => k === 'state-rej'); ok(sr && /movement|invalid/.test(sr[1].why) && sr[1].node.length === 3 && sr[1].client.length === 3, 'N3 state-rej carries the reason + node pos + client pos', JSON.stringify(sr && sr[1]));
const ip = nn.filter(([k]) => k === 'in-proto').map(x => x[1].why); ok(ip.includes('connection-epoch') && ip.includes('replayed-sequence'), 'N4 in-proto carries protocol reasons', [...new Set(ip)].join(','));
// ---- gateway level: 1 line/s, reply to the client, no secrets
let T = 1000000; const realNow = Date.now; Date.now = () => T;
const lines = []; const gw = new PlayerGateway({ mgr: { sessions: new Map(), id: 20, timing: {} }, net: {}, log: (...x) => lines.push(x.join(' ')) }); clearInterval(gw.watch); clearInterval(gw.hbTimer);
const sent = []; const cl = { sid: 120, address: o.A, live: true, view: true, ws: { readyState: 1, send: x => sent.push(x) } }; gw.send = (c, m) => sent.push(JSON.stringify(m)); gw.players.add(cl);
const s = { sid: 120 };
for (let i = 0; i < 100; i++) { T += 50; for (const [k, f] of nn.slice(0, 200)) gw.inNote(s, k, { ...f, a: o.A }); }   // 100 x 200 notes over 5 s of wall clock
const L = lines.join('\n'); const pos = lines.filter(x => / pos /.test(x)), ld = lines.filter(x => /label-drop/.test(x));
ok(pos.length >= 4 && pos.length <= 6, 'G1 pos lines: about 1 per second per player', 'n=' + pos.length + ' in 5 s');
ok(/ pos a=\S+ node=\[-?\d+,-?\d+,-?\d+\] client=\[-?\d+,-?\d+,-?\d+\] d=\d+ st=\w+ k=\d+\/\d+\/\d+\/\d+/.test(L), 'G2 pos line format (node vs client, d, status, applied/rej/label/proto counts)', pos[1]);
ok(ld.length >= 4 && ld.length <= 6 && /label-drop a=\S+ msg=state have=c1 got=OLD-LABEL n=\d+/.test(ld[0]), 'G3 label-drop line with old/new label, <= 1/s', ld[0]);
const rp = sent.map(x => { try { return JSON.parse(x); } catch { return {}; } }).filter(m => m.t === 'input-dropped');
ok(rp.length >= 5 && rp.some(m => m.why === 'label' && m.have === 'c1' && m.got === 'OLD-LABEL') && rp.some(m => m.why === 'proto' && m.code), 'G4 client gets input-dropped (label with both labels / proto with code), rate-limited', 'n=' + rp.length);
ok(!/sig|seed|secret|token|-----|nonce/i.test(L), 'G5 no secrets in the new lines');
Date.now = realNow;
// bytes per hunt-minute for one player at these rates (measured on the real lines)
const avg = a => a.reduce((x, y) => x + y.length + 32, 0) / Math.max(1, a.length);   // +32 = 'YYYY-MM-DD hh:mm:ss.mmm [node] ' prefix
console.log(`INFO bytes/line: pos=${Math.round(avg(pos))} label-drop=${Math.round(avg(ld))}; pos 60/min -> ${Math.round(avg(pos) * 60 / 1024)} KiB/player-min`);
console.log(`${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
