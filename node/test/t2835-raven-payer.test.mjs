// t2835 (Lexx 00:36 12.12): a payer whose wallet is not a raven dock on the starmap (licence holder RVG=1/REG=1 missing from starmap-active.json,
// or a non-raven node) made createHunt THROW ('not a raven on this map') -> no hunt for any player. Now the payer gets no seat (noDock), the others play,
// R refunds the ticket, every node gets the same state. Fails on the pre-fix core, passes after.
import { createRequire } from 'node:module';
import { createHunt, C, TICK_MS } from '../game/hunt-core.mjs';
import { makeHuntEngine } from '../src/engine-hunt.mjs';
import { XahauTickets, ST } from '../src/tickets.mjs';
import { ledgerDockProof, ODIN_REGISTRY, LICENCE_URI_PREFIX } from '../src/dock-proof.mjs';
import { addressOfId } from '../src/xahau.mjs';
const require = createRequire(import.meta.url);
const sm = require('../game/live/3d/fixtures/starmap-active.json');
let fail = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) fail++; };
const world = C.buildWorld(structuredClone(sm), { seed: 'rnd:0000000000000000' }), [A, B, D] = world.ravens.map(r => r.address);
const GHOST = 'rGhostNewDockPayer123456789abcdef', NOTRAVEN = sm.nodes.find(x => x.type === 'unchecked').address;   // GHOST: base58 (no 0 O I l), temp-docks drops non-address strings
ok(!C.isRaven(world, GHOST) && !C.isRaven(world, NOTRAVEN), '0 setup: GHOST is absent from the map, NOTRAVEN is a non-raven node');
const T = ms => Math.round(ms / TICK_MS);
const mk = (players, extra = {}) => createHunt({ sid: 'S1', ledgerHash: 'AB12', starmap: sm, players, treasureXah: 100, mode: 'hookG', huntMs: 20000, extractMs: 5000, requireJoin: true, keepEvents: true, ...extra });
const drive = (h, joiners, ms) => { h.step(joiners.map(a => [a, { t: '_join', c: 'c0' }])); for (let i = 0; i < T(ms) && h.room.phase !== 'end'; i++) h.step(i % 10 === 0 ? joiners.map(a => [a, { t: 'noop' }]) : []); return h; };
// 1. no throw, others seated, ghost listed
for (const [name, bad] of [['absent wallet', GHOST], ['non-raven node', NOTRAVEN]]) {
  let h = null, err = null; try { h = mk([A, bad, B]); } catch (e) { err = e; }
  ok(!err && h, '1 ' + name + ': createHunt does not throw for the whole session', err ? String(err.message) : '');
  if (!h) continue;
  const r = h.room;
  ok(r.phase === 'hunt' && r.seats.has(A) && r.seats.has(B) && !r.seats.has(bad) && r.noDock.has(bad) && r.noDock.size === 1, '1 ' + name + ': A and B seated, the payer has no seat and is listed in room.noDock');
  ok(r.seats.get(A).i === 0 && r.seats.get(B).i === 2 && r.latePaid.size === 2 && !r.latePaid.has(bad), '1 ' + name + ': seat indices still follow the payer order (idx 0 and 2), noDock is not in latePaid');
}
// 2. every payer unplaceable: still no throw, hunt ends empty
{ let h = null, err = null; try { h = mk([GHOST, NOTRAVEN]); drive(h, [], 30000); } catch (e) { err = e; }
  ok(!err && h.room.phase === 'end', '2 all payers without a dock: no throw, hunt ends', err ? String(err.message) : h.room.endReason); }
// 3. the ghost cannot enter; the others play to the end
{ const h = mk([A, GHOST, B]); h.step([[GHOST, { t: '_join', c: 'g' }], [A, { t: '_join', c: 'a' }], [B, { t: '_join', c: 'b' }]]);
  ok(h.room.peers.has(A) && h.room.peers.has(B) && !h.room.peers.has(GHOST), '3 GHOST _join is ignored (no seat), A and B join');
  drive(h, [A, B], 40000); ok(h.room.phase === 'end', '3 hunt reaches its end with two seats', h.room.endReason); }
// 4. determinism: two independent nodes, same journal -> same state hash and events
{ const run = () => { const h = mk([A, GHOST, B]); drive(h, [A, B], 12000); return h; };
  const x = run(), y = run(); ok(x.stateHash() === y.stateHash() && JSON.stringify(x.events) === JSON.stringify(y.events), '4 two nodes: identical state hash and event stream'); }
// 5. neutral for normal sessions: the payer list without unplaceable wallets gives the same hash whether or not the new set exists
{ const a = drive(mk([A, B, D]), [A, B, D], 8000), b = drive(mk([A, B, D]), [A, B, D], 8000);
  ok(a.stateHash() === b.stateHash() && a.room.noDock.size === 0, '5 all payers have a dock: noDock empty, hash stable'); }
// 6. engine R rows: the ticket of the dockless payer comes back (requireJoin sessions), winners are paid, nothing throws
{ const eng = makeHuntEngine({ starmap: sm }), seats = [A, GHOST, B].map((a, i) => ({ idx: i, address: a }));
  let w = null, err = null; try { w = eng.create({ game: { sid: 'S1', ledgerHash: 'AB12', players: [A, GHOST, B], treasureXah: 130, mode: 'hookG', huntMs: 20000, extractMs: 5000, requireJoin: true, refundNoJoinDrops: 10_000_000, lateWaitMs: 3000 } }); } catch (e) { err = e; }
  ok(!err && w, '6 engine.create does not throw', err ? err.message : '');
  if (w) { eng.step(w, [[A, { t: '_join', c: 'a' }], [B, { t: '_join', c: 'b' }]]); for (let i = 0; i < T(40000) && w.h.room.phase !== 'end'; i++) eng.step(w, i % 10 === 0 ? [[A, { t: 'noop' }], [B, { t: 'noop' }]] : []);
    const rows = eng.payouts(w, seats, 130_000_000n);
    ok(w.h.room.phase === 'end' && rows.some(r => r[0] === 1 && r[1] === 10_000_000n), '6 R rows: seat 1 (no dock) gets its 10 XAH ticket back', JSON.stringify(rows.map(r => [r[0], String(r[1])])));
    ok(!rows.some(r => r[0] === 0 || r[0] === 2) || rows.every(r => r[1] !== 10_000_000n || r[0] === 1), '6 seats that joined (A, B) are not refunded as no-shows'); }
  const w2 = eng.create({ game: { sid: 'S1', ledgerHash: 'AB12', players: [A, GHOST, B], treasureXah: 130, mode: 'hookG', huntMs: 20000, extractMs: 5000, lateWaitMs: 3000 } });
  eng.step(w2, [[A, { t: '_join', c: 'a' }], [B, { t: '_join', c: 'b' }]]); for (let i = 0; i < T(40000) && w2.h.room.phase !== 'end'; i++) eng.step(w2, []);
  ok(!eng.payouts(w2, seats, 130_000_000n).some(r => r[0] === 1), '6 switch OFF (no refundNoJoinDrops): no refund row, no throw'); }
// 7. an unplaceable payer does not hold the hunt open as a late arrival
{ const h = mk([A, GHOST], { lateWaitMs: 0 }); h.step([[A, { t: '_join', c: 'a' }]]); h.step([[A, { t: '_leave', final: true }]]); for (let i = 0; i < 40 && h.room.phase !== 'end'; i++) h.step([]);
  ok(h.room.phase === 'end', '7 A leaves: hunt ends at once, not held open for the dockless payer', h.room.endReason); }

// ---- part 2 (Lexx 00:39): auto-dock for a licence holder, derived from LEDGER data pinned to the K ledger ----
const LICENSED = 'rLicensedNewRavenPlayer234567890abc', NOLIC = 'rNoLicenceAtAll234567890abcdefghij';
const keyOf = a => { const m = /^r/.test(a) ? Buffer.alloc(20, a.charCodeAt(5)) : null; return m; };
const mkRpc = ({ bound = true, owner = true, uri = LICENCE_URI_PREFIX + '1', fail = false, legacy = false, seen = [] } = {}) => async (m, p) => {
  seen.push([m, p.ledger_index]); if (fail) throw new Error('rate limit');
  const nf = () => Object.assign(new Error('entryNotFound'), { rpc: 'entryNotFound' });
  if (m === 'ledger_entry' && p.hook_state) { if (!p.hook_state.key.startsWith('05') || p.hook_state.account !== ODIN_REGISTRY) throw new Error('bad key'); if (p.hook_state.__no) throw nf(); return { node: { HookStateData: legacy ? '010203040506' : '010203040506' + 'AB'.repeat(32) } }; }
  if (m === 'ledger_entry' && p.uri_token) return { node: { LedgerEntryType: 'URIToken', Issuer: ODIN_REGISTRY, Owner: owner ? VALID : 'rOther', URI: Buffer.from(uri).toString('hex') } };
  throw new Error('rpc ' + m); };
// real r-addresses: derive from raven fixture addresses are fine for accountIdOf; LICENSED must be a valid classic address
const VALID = world.ravens[7].address, VALID2 = world.ravens[8].address;
{ const seen = [];
  const a = await ledgerDockProof(mkRpc({ seen }), VALID, 777), b = await ledgerDockProof(mkRpc({ owner: false }), VALID, 777), c = await ledgerDockProof(mkRpc({ uri: 'x:1' }), VALID, 777), d = await ledgerDockProof(mkRpc({ legacy: true }), VALID, 777);
  ok(a.ok === true && seen.every(x => x[1] === 777) && seen.length === 2, '8 proof: bound licence owned by the payer -> ok, every read pinned to the given ledger index', JSON.stringify(seen));
  ok(!b.ok && b.reason === 'not-owner' && !c.ok && c.reason === 'not-a-raven-licence' && !d.ok && /legacy/.test(d.reason), '8 proof: wrong owner / wrong URI / legacy 6-byte flag -> negative', [b.reason, c.reason, d.reason].join());
  let thrown = null; try { await ledgerDockProof(mkRpc({ fail: true }), VALID, 777); } catch (e) { thrown = e; }
  ok(!!thrown, '8 proof: RPC trouble THROWS (retried), never a negative proof'); }
// huntConfig on a stubbed ledger
const mkT = (seatAddrs, rpc) => { const t = Object.create(XahauTickets.prototype); Object.assign(t, { rpc, poolAddress: 'rshuntDAo3451etRiKw18juAknirjTtsnL', pool: Buffer.alloc(20), ticketDrops: 10_000_000 });
  t.session = async () => ({ status: ST.CLOSED, cap: 16, seats: seatAddrs.length, mode: 2, deadline: 9999, bank: 100_000_000n, opened: 100, bonus: 0n }); t.poolTxs = async () => []; t.closeInfo = async () => ({ ledgerIndex: 5030, ledgerHash: 'AA'.repeat(32), tx: 'T' });
  t.seats = async () => seatAddrs.map((a, i) => ({ idx: i, address: a, drops: 10_000_000n })); t.sessionKeys = async () => ({}); return t; };
const MAPD = new Set(world.ravens.map(r => r.address).filter(a => a !== VALID && a !== VALID2));
{ const seen = [], t = mkT([A, VALID, B], mkRpc({ seen: seen })), t0 = mkT([A, VALID, B], mkRpc());
  // VALID is a real map raven here, so use a licensed payer outside the map: reuse VALID but remove it from the map set
  const c1 = await t.huntConfig(126, { game: {}, relayer: 'rR', mapDocks: MAPD }), c0 = await t0.huntConfig(126, { game: {}, relayer: 'rR' }), c2 = await t0.huntConfig(126, { game: { autoDocks: false }, relayer: 'rR', mapDocks: MAPD });
  ok(!c1.error && JSON.stringify(c1.pub.docks) === JSON.stringify([VALID]) && c1.hunt.game.docks.join() === VALID, '9 huntConfig: licensed payer outside the map -> pub.docks = [payer] (and in hunt.game.docks)', c1.error || JSON.stringify(c1.pub.docks));
  ok(!c0.pub.docks && !c2.pub.docks && c0.cfgHash !== c1.cfgHash, '9 huntConfig: without mapDocks (old behaviour) or autoDocks:false -> no docks, cfgHash differs from the docked one');
  const tn = mkT([A, B], mkRpc()); const cn = await tn.huntConfig(126, { game: {}, relayer: 'rR', mapDocks: MAPD }), cn0 = await tn.huntConfig(126, { game: {}, relayer: 'rR' });
  ok(!('docks' in cn.pub) && cn.cfgHash === cn0.cfgHash, '9 huntConfig: every payer already on the map -> pub and cfgHash byte-identical to before (hash-neutral)');
  const tf = mkT([A, VALID], mkRpc({ fail: true })), cf = await tf.huntConfig(126, { game: {}, relayer: 'rR', mapDocks: MAPD });
  ok(/dock proof/.test(cf.error || ''), '9 huntConfig: proof RPC error -> "config not ready" (retried), no hunt built on a guess', cf.error);
  const tz = mkT([A, VALID], mkRpc({ owner: false })), cz = await tz.huntConfig(126, { game: {}, relayer: 'rR', mapDocks: MAPD });
  ok(!cz.error && !cz.pub.docks, '9 huntConfig: payer without a valid licence -> no dock (stays noDock, ticket refunded in R)'); }
// the core: o.docks gives the payer a dock for this hunt; identical on every node; others keep their docks
{ const eng = makeHuntEngine({ starmap: sm }), g = { sid: 'S126', ledgerHash: 'AB12', players: [A, GHOST, B], treasureXah: 100, mode: 'hookG', requireJoin: true, docks: [GHOST] };
  const w1 = eng.create({ game: g }), w2 = eng.create({ game: structuredClone(g) });
  ok(w1.h.room.seats.has(GHOST) && w1.h.room.noDock.size === 0 && C.isRaven(w1.h.room.world, GHOST) && w1.h.room.world.byAddr[GHOST].dockSlot === 1, '10 core: licensed payer is seated at a new dock (dockSlot 1)');
  const before = C.buildWorld(structuredClone(sm), { seed: w1.h.room.seed }), moved = world.ravens.filter(r => { const a = before.byAddr[r.address], b = w1.h.room.world.byAddr[r.address]; return !b || a.x !== b.x || a.y !== b.y || a.z !== b.z; }).length;
  ok(moved === 0, '10 core: no existing raven dock moved when the new dock was added', 'moved ' + moved);
  for (const w of [w1, w2]) { w.h.step([[A, { t: '_join', c: 'a' }], [GHOST, { t: '_join', c: 'g' }], [B, { t: '_join', c: 'b' }]]); for (let i = 0; i < 300; i++) w.h.step(i % 10 === 0 ? [[GHOST, { t: 'noop' }]] : []); }
  ok(w1.h.stateHash() === w2.h.stateHash() && w1.h.room.peers.has(GHOST) && w1.h.room.peers.size === 3, '10 core: two nodes, same cfg -> same state hash; the new-dock player plays (3 hunters)');
  const wx = eng.create({ game: { ...g, docks: [GHOST], players: [A, GHOST, 'rSecondGhost234567890abcdefghijkl'] } });
  ok(wx.h.room.seats.has(GHOST) && wx.h.room.noDock.has('rSecondGhost234567890abcdefghijkl'), '10 safety net: a payer with no proven dock still goes to noDock (no throw)'); }

console.log(`t2835-raven-payer: ${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
