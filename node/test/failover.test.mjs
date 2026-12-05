// Local cluster test: 5 nodes, leader killed in the middle of a fight (plasma in flight), new leader elected by majority,
// world paused during reconnect, state preserved, hunt finishes identical to an uninterrupted run, result signed by >= 3
// nodes and accepted by the REAL bank hook v0.6 wasm (emulator) with the 5 node keys in the roster.
import { writeFileSync } from 'node:fs';
import { setup, until, sleep } from './harness.mjs';
import { stateHash } from '../src/sim.mjs';
import { loadHook, makeLedger, run, SF, TT, amt8, u32, u64 } from '../../hooks/test/emu2.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };

const S = setup();
const { nodes, net, signals, sent } = S;
const committed = new Map(); nodes.forEach(n => { n.onCommit = e => committed.set(e.seq, { hash: e.hash, by: n.id }); });   // what players may see
nodes.forEach((n, i) => n.start({ leader: i === 0 }));
await until(() => nodes[0].world.tick >= 100 && nodes[0].world.plasma.length > 0 && nodes[1].journal.length > 20, 8000);
// freeze the moment: kill the leader (process gone, socket gone)
net.kill(0); nodes[0].stop();
const deadTick = nodes[0].world.tick;
await sleep(5);
const lastRep = Math.max(...nodes.slice(1).map(n => n.journal.length));
const snapNode = nodes.slice(1).find(n => n.journal.length === lastRep);
const snap = JSON.parse(JSON.stringify(snapNode.world));
ok('leader 0 killed mid-fight', deadTick >= 100 && snap.plasma.length > 0, `leader tick ${deadTick}, last replicated tick ${snap.tick}, plasma in flight ${snap.plasma.length}, guardians ${snap.guardians.length}`);
const elected = await until(() => nodes.slice(1).some(n => n.isLeader()), 3000);
const L1 = nodes.slice(1).find(n => n.isLeader());
ok('new leader elected by majority (lowest live id, term 2)', elected && L1 && L1.id === 1 && L1.term >= 2, L1 ? `node ${L1.id} term ${L1.term}` : 'none');
const takeover = JSON.parse(JSON.stringify(L1.world));
ok('new leader starts from the last replicated tick (nothing reset, nothing invented)', stateHash(takeover) === stateHash(snap) && takeover.tick === snap.tick, `tick ${takeover.tick}`);
ok('ships, guardians (hp, targets, cooldowns) and every plasma bolt preserved at takeover', JSON.stringify(takeover.ships) === JSON.stringify(snap.ships) && JSON.stringify(takeover.guardians) === JSON.stringify(snap.guardians) && JSON.stringify(takeover.plasma) === JSON.stringify(snap.plasma), `plasma ids ${takeover.plasma.map(p => p.id).join(',')}`);
await sleep(50);
ok('world paused while players reconnect (no tick advances before resume)', L1.world.paused && L1.world.tick === takeover.tick, `paused=${L1.world.paused} tick ${L1.world.tick}`);
await until(() => !L1.world.paused, 2000);
await sleep(30);
const movedPlasma = L1.world.plasma.filter(p => takeover.plasma.some(q => q.id === p.id && (q.x !== p.x || q.y !== p.y)));
ok('after resume the same plasma bolts keep flying from where they were', L1.world.tick > takeover.tick && (movedPlasma.length > 0 || takeover.plasma.every(q => q.ttl <= L1.world.tick - takeover.tick)), `moved ${movedPlasma.length}`);
ok('LEADER_CHANGE signal sent once, by the new leader only', sent.filter(m => m.kind === 'LEADER_CHANGE').length === 1 && sent.find(m => m.kind === 'LEADER_CHANGE').from === 1, JSON.stringify(sent.map(m => m.kind + '@' + m.from)));
const done = await until(() => L1.invoke, 8000);
const lostCommitted = [...committed].filter(([seq, c]) => !L1.journal[seq - 1] || L1.journal[seq - 1].hash !== c.hash);
ok('players see only committed entries: every entry streamed by either leader is in the final journal unchanged; the new leader keeps committing', committed.size > 20 && lostCommitted.length === 0 && [...committed.values()].some(c => c.by === 1) && Math.max(...committed.keys()) <= L1.journal.length, `committed ${committed.size}, lost ${lostCommitted.length}, by leader 1 ${[...committed.values()].filter(c => c.by === 1).length}`);
const live = nodes.slice(1);
ok('hunt finished on all 4 live nodes with the same state hash', live.every(n => n.finished && n.result && n.result.hash === live[0].result.hash), live.map(n => n.result && n.result.hash.slice(0, 10)).join(' '));
ok('failover run == uninterrupted reference run (same final state, same payouts)', live[0].result.hash === S.refHash && JSON.stringify(live[0].result.rows.map(r => [r[0], String(r[1])])) === JSON.stringify(S.refRows.map(r => [r[0], String(r[1])])), `rows ${JSON.stringify(S.refRows.map(r => [r[0], String(r[1])]))}`);
ok('leader collected >= 3 node signatures and built the bank Invoke (not submitted)', done && L1.invoke.HookParameters.filter(p => Buffer.from(p.HookParameter.HookParameterName, 'hex').toString().startsWith('S')).length - 1 >= 3, done ? `${L1.sigs.size} sigs` : 'no invoke');

// ---- the Invoke against the real bank hook v0.6 wasm with the node roster in state ----
const mod = await loadHook(new URL('../../hooks/build/bank-hook-v06.wasm', import.meta.url).pathname);
const L = makeLedger({ pool: S.hunt.pool, poolBalance: 1100n * 1000000n });
L.params = new Map([['TKT', u64(10000000n)], ['OKM', Buffer.from([1])], ['MXD', u32(20000)], ['RVG', Buffer.from([0])], ['LCK', Buffer.from([1])], ['TKN', Buffer.from([0])], ['TIN', u64(1000000000n)]]);
const k = (c, f) => { const b = Buffer.alloc(32); b[0] = c.charCodeAt(0); f(b); return b.toString('hex'); };
S.roster.forEach(r => L.state.set(k('K', b => { b[1] = 'k'.charCodeAt(0); b[31] = r.keyIndex; }), r.pub));
L.state.set(k('K', b => { b[1] = 'M'.charCodeAt(0); }), Buffer.from([3]));
L.state.set(k('G', b => { b[31] = 'G'.charCodeAt(0); }), u64(25000000n));
const sv = Buffer.alloc(28); sv[0] = 2; sv[1] = 16; sv[2] = 3; sv.writeUInt32BE(L.now + 500, 4); sv.writeBigUInt64BE(35000000n, 8); sv.writeBigUInt64BE(5000000n, 20);
L.state.set(k('S', b => b.writeUInt32BE(S.hunt.sid, 28)), sv);
S.hunt.seats.forEach(s => { const v = Buffer.alloc(28); Buffer.from(s.address, 'hex').copy(v); v.writeBigUInt64BE(10000000n, 20); L.state.set(k('E', b => { b.writeUInt32BE(S.hunt.sid, 27); b[31] = s.idx; }), v); L.setAccount(Buffer.from(s.address, 'hex'), 100n * 1000000n); });
L.state.set(k('G', b => { b[31] = 'B'.charCodeAt(0); }), u64(35000000n));
const params = new Map(L1.invoke.HookParameters.map(p => [Buffer.from(p.HookParameter.HookParameterName, 'hex').toString('latin1'), Buffer.from(p.HookParameter.HookParameterValue, 'hex')]));
const tx = { type: TT.INVOKE, fields: new Map([[SF.Account, Buffer.alloc(20, 0x11)], [SF.Destination, S.hunt.pool], [SF.Fee, amt8(12)]]), params };
const r = await run(mod, L, tx);
ok('bank hook v0.6 (wasm) accepts the cluster-signed result and emits the payouts', r.kind === 'accept' && r.emits.length === S.refRows.length, r.kind + ': ' + r.msg + ` emits ${r.emits.length}`);
const r2 = await run(mod, L, tx);
ok('the same Invoke again is rejected (each session paid once)', r2.kind === 'rollback' && /no such session/.test(r2.msg), r2.kind + ': ' + r2.msg);

nodes.forEach(n => n.stop());
const pass = results.filter(x => x.pass).length;
writeFileSync(new URL('./results-failover.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\ncluster failover: ${pass}/${results.length} passed`);
process.exitCode = fails ? 1 : 0;
