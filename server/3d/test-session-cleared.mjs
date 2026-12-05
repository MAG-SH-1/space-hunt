// node 3d/test-session-cleared.mjs — t829u: весь клад собран → экстракт 'cleared' → расчёт как по времени
import { createRequire } from 'node:module';
import { createRoom } from '../hunt-room.mjs';
import { createBank } from '../cosmic-bank.mjs';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const sm = require('./fixtures/starmap-funding.json');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const loadWorld = async (mode, ledger, seed) => C.buildWorld(structuredClone(sm), { seed });
const peer = () => ({ inbox: [], close() {} });
const last = (p, t) => p.inbox.filter(m => m.t === t).pop();
async function run(unloadAll) {
  const bank = createBank({ log: () => {} });
  const R = createRoom({ loadWorld, bank, log: () => {}, send: (p, m) => p.inbox.push(m), skipLobby: true });
  const seed = C.randomSeed(), w0 = C.buildWorld(structuredClone(sm), { seed }), [ra, rb] = w0.ravens;
  const A = peer(), B = peer();
  await R.join(A, { address: ra.address, seed }); await R.join(B, { address: rb.address, seed });
  ok(R.room.phase === 'hunt', 'охота открыта');
  const trs = [...R.room.treasures.values()].filter(t => !t.local && t.coins > 0);
  let total = 0;
  for (const [i, t] of trs.entries()) {
    const n = R.room.world.byAddr[t.address]; t.guards = 0;
    R.handle(A, { t: 'state', x: n.x + 10, y: n.y, z: n.z, hp: 150, max: 150, cargo: 0, alive: true });
    if (i < trs.length - 1) ok(R.room.phase === 'hunt', `клад ${i + 1}/${trs.length} — охота идёт`) ;
    total += t.coins; R.handle(A, { t: 'loot', address: t.address });
  }
  const ph = A.inbox.filter(m => m.t === 'phase' && m.phase === 'extract').pop();
  ok(ph && ph.warn === 'cleared' && ph.reason === 'cleared', 'последний клад → phase extract warn=cleared');
  ok(R.room.phase === 'extract' && R.room.endReason === 'cleared', 'комната в экстракте, причина cleared');
  const home = R.room.world.byAddr[ra.address];
  if (unloadAll) {
    R.handle(A, { t: 'state', x: home.x, y: home.y, z: home.z, hp: 150, max: 150, cargo: total, alive: true });
    R.handle(A, { t: 'unload' });
    const se = last(A, 'session-end');
    ok(se && se.reason === 'cleared', 'всё выгружено → session-end cleared сразу');
    ok(se && se.payouts.some(p => p.address === ra.address && p.balance === total), `выплата A ◉${total}`);
    ok(se && se.cargoBanked === 0 && se.banked === 0, 'в банк ничего (клад весь собран и выгружен)');
    ok(last(B, 'session-end') && last(B, 'session-end').reason === 'cleared', 'B тоже получил расчёт');
  } else {
    ok(!last(A, 'session-end'), 'трюм ещё везут — ждём экстракт');
    R.handle(A, { t: 'state', x: home.x + 5000, y: home.y, z: home.z, hp: 150, max: 150, cargo: total, alive: true });
    R.tick(Date.now() + 61000 + 1000);
    const se = last(A, 'session-end');
    ok(se && se.reason === 'cleared', 'экстракт истёк → session-end cleared');
    ok(se && se.cargoBanked === total, `невыгруженный трюм ◉${total} → банк (как timeout)`);
  }
  ok(R.room.world === null, 'комната сброшена');
}
await run(true); await run(false);
console.log(fail ? `\n${fail} FAIL` : '\nвсе проверки OK'); process.exit(fail ? 1 : 0);
