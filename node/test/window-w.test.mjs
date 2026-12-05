// t2538: node-side WIN (bank v0.7.6: deadline = first ticket + W). WIN only when this node sees the new hook hash in rshunt slot 2.
// Light: pure policy + parse + relayer shape + one emulator run of node-built, node-signed O/K/F Invokes through the v0.7.6 DRAFT wasm.
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_OPS, proposeOpen, checkOpen, checkClose, needsRefund, windowInfo, opParams, openBodyW, isWinBody, lapsedEmpty } from '../src/ops-policy.mjs';
import { ST, parseSession, XahauTickets } from '../src/tickets.mjs';
import { gameKind, ledgerCheck } from '../src/game-relayer.mjs';
import { buildOpInvoke, opDigest, signResult } from '../src/result.mjs';
import { loadOrCreateNodeKey } from '../src/keystore.mjs';
import { accountIdOf, strOf } from '../src/xahau.mjs';
import { loadHook, makeLedger, run, SF, TT, amt8, u32, u64 } from '/workspace/t2538-hook-deadline/proto/emu2-float.mjs';
const results = []; let fails = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (!cond) fails++; console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const NEW = DEFAULT_OPS.winHookHash, OLD = '0108A18B6F0B07336B3C4735E86892C57FABF032115A23CE991167493381E09E';
const POOL_ADDR = 'rshuntDAo3451etRiKw18juAknirjTtsnL', POOL = accountIdOf(POOL_ADDR);
const sv = (o = {}) => { const b = Buffer.alloc(28); b[0] = o.status ?? 1; b[1] = 16; b[2] = o.seats ?? 0; b[3] = o.mode ?? 0; b.writeUInt32BE(o.dl ?? 0, 4); return b.toString('hex'); };

ok('DEFAULT_OPS: windowLedgers 600, win on, winHookHash set (64 hex), legacy values kept', DEFAULT_OPS.windowLedgers === 600 && DEFAULT_OPS.win === true && /^[0-9A-F]{64}$/.test(NEW) && DEFAULT_OPS.sessionLedgers === 1200 && DEFAULT_OPS.dlnSlack === 30 && DEFAULT_OPS.minLedgersLeft === 480);
// --- proposeOpen gate ---
const vOld = { ledger: 27_640_000, lastSid: 93, last: null, G: 0n, winHook: false }, vNew = { ...vOld, winHook: true };
const pOld = proposeOpen(vOld, DEFAULT_OPS), pNew = proposeOpen(vNew, DEFAULT_OPS);
ok('old hook on chain -> legacy DLN body (ledger + 1200), CAP/DLN params', pOld.body.length === 5 && pOld.body.readUInt32BE(1) === vOld.ledger + 1200 && opParams('O', pOld.body).map(x => x[0]).join() === 'CAP,DLN');
ok('new hook on chain -> WIN body CAP|600|W, CAP/WIN params', isWinBody(pNew.body) && pNew.body.readUInt32BE(1) === 600 && pNew.sid === 94 && opParams('O', pNew.body).map(x => x[0]).join() === 'CAP,WIN' && opParams('O', pNew.body)[1][1].length === 4);
ok('win:false kill switch -> legacy even with the new hook', proposeOpen(vNew, { ...DEFAULT_OPS, win: false }).body.length === 5);
ok('settings W (ops.windowLedgers 720) used; out of range (0, 20001) falls back to 600', proposeOpen(vNew, { ...DEFAULT_OPS, windowLedgers: 720 }).body.readUInt32BE(1) === 720 && proposeOpen(vNew, { ...DEFAULT_OPS, windowLedgers: 0 }).body.readUInt32BE(1) === 600 && proposeOpen(vNew, { ...DEFAULT_OPS, windowLedgers: 20001 }).body.readUInt32BE(1) === 600);
ok('a session on the ledger -> no open (no rotation)', proposeOpen({ ...vNew, last: parseSession(sv({ mode: 1, dl: 600 })) }, DEFAULT_OPS) === null);
// --- checkOpen: exact W, no slack, own hash view ---
ok('checkOpen WIN exact 600 ok', checkOpen(vNew, 94, openBodyW(16, 600), DEFAULT_OPS) === null);
ok('checkOpen WIN 601 / 599 refused (no ±30)', /window 601/.test(checkOpen(vNew, 94, openBodyW(16, 601), DEFAULT_OPS)) && /window 599/.test(checkOpen(vNew, 94, openBodyW(16, 599), DEFAULT_OPS)));
ok('checkOpen WIN refused by a node that still sees the old hook', /does not see bank v0.7.6/.test(checkOpen(vOld, 94, openBodyW(16, 600), DEFAULT_OPS)));
ok('checkOpen legacy DLN refused once the new hook is seen; still fine on the old hook (±30)', /open with WIN/.test(checkOpen(vNew, 94, pOld.body, DEFAULT_OPS)) && checkOpen(vOld, 94, pOld.body, DEFAULT_OPS) === null);
ok('checkOpen WIN wrong cap refused', /cap/.test(checkOpen(vNew, 94, openBodyW(10, 600), DEFAULT_OPS)));
// --- parseSession modes ---
const m0 = parseSession(sv({ mode: 0, dl: 1000 })), m1 = parseSession(sv({ mode: 1, dl: 600 })), m2 = parseSession(sv({ mode: 2, dl: 1600, seats: 1 }));
ok('parseSession: mode 0 deadline, mode 1 no deadline + window, mode 2 deadline', m0.mode === 0 && m0.deadline === 1000 && m1.mode === 1 && m1.deadline === null && m1.window === 600 && m2.mode === 2 && m2.deadline === 1600);
ok('live sid 93 bytes (byte3=00) parse as legacy', parseSession('0110000001A5BE73000000000000000001A5B9C80000000000000000').mode === 0 && parseSession('0110000001A5BE73000000000000000001A5B9C80000000000000000').deadline === 27639411);
// --- refunds / K / window ---
ok('needsRefund: mode 1 never (any ledger)', !needsRefund({ ledger: 9e9 }, m1));
ok('needsRefund: mode 2 with seats after DLN yes, at DLN no', needsRefund({ ledger: 1601 }, m2) && !needsRefund({ ledger: 1600 }, m2));
ok('needsRefund: NEVER on an empty session (legacy expired or anchored-like)', !needsRefund({ ledger: 1001 }, m0) && !needsRefund({ ledger: 2000 }, { ...m2, seats: 0 }));
ok('needsRefund: legacy with a ticket after DLN (sid 92 case) -> F', needsRefund({ ledger: 1001 }, { ...m0, seats: 1 }) && !needsRefund({ ledger: 1000 }, { ...m0, seats: 1 }));
{ const s93 = parseSession('0110000001A5BE73000000000000000001A5B9C80000000000000000');
  ok('lapsedEmpty: sid 93 after its DLN yes, at DLN no; WIN mode 1 never; with seats never', lapsedEmpty({ ledger: 27639412 }, s93) && !lapsedEmpty({ ledger: 27639411 }, s93) && !lapsedEmpty({ ledger: 9e9 }, m1) && !lapsedEmpty({ ledger: 9e9 }, { ...m0, seats: 1 }));
  const vL = { ledger: 27639412, lastSid: 93, last: s93, G: 0n };
  ok('lapsed empty legacy sid 93: next O proposed (old hook -> DLN, new hook -> WIN) and accepted, no F', proposeOpen(vL, DEFAULT_OPS)?.sid === 94 && proposeOpen({ ...vL, winHook: true }, DEFAULT_OPS)?.body.length === 6 && checkOpen({ ...vL, winHook: true }, 94, openBodyW(16, 600), DEFAULT_OPS) === null && !needsRefund(vL, s93));
  ok('sid 93 before its DLN still blocks the next O', proposeOpen({ ...vL, ledger: 27639411 }, DEFAULT_OPS) === null && /already exists/.test(checkOpen({ ...vL, ledger: 27639411 }, 94, openBodyW(16, 600), DEFAULT_OPS)));
  ok('relayer ledgerCheck O passes a lapsed empty legacy session', (await ledgerCheck({ op: 'O', sid: 94 }, { opsView: async () => vL, session: async () => s93 })) === null); }
ok('checkClose: mode 1 without seats -> no seats; mode 2 uses DLN (480 rule)', checkClose(m1, true, { ledger: 1 }, DEFAULT_OPS) === 'no seats' && checkClose(m2, true, { ledger: 1600 - 480 }, DEFAULT_OPS) === null && /too close/.test(checkClose(m2, true, { ledger: 1600 - 479 }, DEFAULT_OPS)));
ok('K right after the anchor (W 600, lobby ~28 ledgers) passes 480', checkClose({ ...m2, deadline: 10_000 + 600 }, true, { ledger: 10_000 + 28 }, DEFAULT_OPS) === null);
const w1 = windowInfo(m1.deadline, 5, DEFAULT_OPS, 90000, 20000, 0, m1.mode);
ok('windowInfo mode 1: sellable, can close, no reason', w1 && w1.sellable && w1.canClose && w1.reason === null && w1.anchored === false);
ok('windowInfo: null deadline without mode 1 is still "no info" (b4c behaviour)', windowInfo(null, 1000) === null);
// --- relayer shape + ledger re-check ---
const hp = (n, v) => ({ HookParameter: { HookParameterName: Buffer.from(n).toString('hex').toUpperCase(), HookParameterValue: Buffer.from(v).toString('hex').toUpperCase() } });
const sig = '00' + 'AB'.repeat(64);
const otx = extra => ({ TransactionType: 'Invoke', Destination: POOL_ADDR, NetworkID: 21337, Fee: '300000', HookParameters: [hp('OP', Buffer.from('O')), hp('SID', u32(94)), ...extra, hp('S0', Buffer.from(sig, 'hex')), hp('S1', Buffer.from('01' + sig.slice(2), 'hex')), hp('S2', Buffer.from('02' + sig.slice(2), 'hex'))] });
ok('gameKind accepts O with CAP+WIN and CAP+DLN', !!gameKind(otx([hp('CAP', Buffer.from([16])), hp('WIN', u32(600))]), { pool: POOL_ADDR }) && !!gameKind(otx([hp('CAP', Buffer.from([16])), hp('DLN', u32(5))]), { pool: POOL_ADDR }));
ok('gameKind refuses O with both DLN and WIN, or neither', !gameKind(otx([hp('CAP', Buffer.from([16])), hp('WIN', u32(600)), hp('DLN', u32(5))]), { pool: POOL_ADDR }) && !gameKind(otx([hp('CAP', Buffer.from([16]))]), { pool: POOL_ADDR }));
const tk = s => ({ opsView: async () => ({ ledger: 5000, lastSid: 94, last: s, G: 0n }), session: async () => s });
ok('ledgerCheck F: mode 1 -> refused (no deadline), mode 2 after DLN -> ok', /no deadline yet/.test(await ledgerCheck({ op: 'F', sid: 94 }, tk(m1))) && (await ledgerCheck({ op: 'F', sid: 94 }, tk(m2))) === null);
ok('ledgerCheck F: empty legacy session after DLN -> refused (never F empty)', /no seats/.test(await ledgerCheck({ op: 'F', sid: 94 }, tk(m0))));
// --- hook-hash read (read-only account_objects), cache, failure -> legacy ---
{ let calls = 0, hash = OLD, fail = false;
  const rpc = async (m, p) => { if (m === 'account_objects') { calls++; if (fail) throw new Error('down'); if (p.type !== 'hook' || p.account !== POOL_ADDR) throw new Error('bad'); return { account_objects: [{ Hooks: [{ Hook: { HookHash: 'A'.repeat(64) } }, { Hook: { HookHash: 'B'.repeat(64) } }, { Hook: { HookHash: hash } }, { Hook: {} }] }] }; }
    if (m === 'ledger') return { ledger_index: 5000 }; if (m === 'ledger_entry') { const e = new Error('nf'); e.rpc = 'entryNotFound'; throw e; } throw new Error('unexpected ' + m); };
  const t = new XahauTickets({ rpc, poolAddress: POOL_ADDR, winHookHash: NEW, hookCacheMs: 0 });
  let v = await t.opsView(); ok('opsView: old hook in slot 2 -> winHook false', v.winHook === false && v.hookHash === OLD);
  hash = NEW.toLowerCase(); v = await t.opsView(); ok('opsView: new hook in slot 2 (any case) -> winHook true', v.winHook === true);
  fail = true; v = await t.opsView(); ok('opsView: RPC error -> winHook false (legacy path)', v.winHook === false && v.hookHash === null);
  const t2 = new XahauTickets({ rpc, poolAddress: POOL_ADDR, winHookHash: NEW, hookCacheMs: 60_000 }); fail = false; const c0 = calls; await t2.opsView(); await t2.opsView(); await t2.opsView();
  ok('hook hash cached (1 account_objects per 60 s)', calls - c0 === 1);
  const t3 = new XahauTickets({ rpc, poolAddress: POOL_ADDR }); const c1 = calls; v = await t3.opsView(); ok('no winHookHash configured -> no extra RPC, winHook false', calls === c1 && v.winHook === false); }
// --- end to end: node-built + node-signed WIN O, then a ticket, K, late R refused, F -> through the v0.7.6 DRAFT wasm ---
{ const dir = mkdtempSync(join(tmpdir(), 'winw-')), keys = [0, 1, 2].map(i => loadOrCreateNodeKey(join(dir, 'k' + i)));
  const mod = await loadHook('/workspace/t2538-hook-deadline/proto/bank-hook-v076-draft.wasm');
  const L = makeLedger({ pool: POOL, poolBalance: 1100n * 1000000n }); L.now = 27_640_000;
  L.params = new Map([['TKT', u64(10000000n)], ['OKM', Buffer.from([1])], ['MXD', u32(20000)], ['RVG', Buffer.from([0])], ['LCK', Buffer.from([1])], ['TKN', Buffer.from([0])], ['TIN', u64(1000000000n)], ['REG', Buffer.from([0])]]);
  const k = (c, f) => { const b = Buffer.alloc(32); b[0] = c.charCodeAt(0); f(b); return b.toString('hex'); };
  keys.forEach((kk, i) => L.state.set(k('K', b => { b[1] = 'k'.charCodeAt(0); b[31] = i; }), kk.pub)); L.state.set(k('K', b => { b[1] = 'M'.charCodeAt(0); }), Buffer.from([3]));
  L.state.set(k('G', b => { b[31] = 'G'.charCodeAt(0); }), u64(25000000n)); L.state.set(k('G', b => { b[31] = 'L'.charCodeAt(0); }), u32(93));
  const asEmu = t => ({ type: TT.INVOKE, fields: new Map([[SF.Account, Buffer.alloc(20, 0x11)], [SF.Destination, POOL], [SF.Fee, amt8(300000)]]), params: new Map(t.HookParameters.map(p => [strOf(p.HookParameter.HookParameterName), Buffer.from(p.HookParameter.HookParameterValue, 'hex')])) });
  const signed = (op, sid, body) => buildOpInvoke({ relayer: 'r' + 'x', poolAddress: POOL_ADDR, op, sid, extra: opParams(op, body), sigs: [0, 1, 2].map(i => signResult(keys[i].priv, i, opDigest(POOL, op, sid, body))) });
  const p = proposeOpen({ ...vNew, ledger: L.now }, DEFAULT_OPS);
  let r = await run(mod, L, asEmu(signed('O', p.sid, p.body)));
  const s94 = () => parseSession(L.state.get(k('S', b => b.writeUInt32BE(94, 28))).toString('hex'));
  ok('E2E: node-built, node-signed WIN O accepted by the v0.7.6 draft, session mode 1 / W 600', r.kind === 'accept' && s94().mode === 1 && s94().window === 600, r.msg);
  const legacyBody = proposeOpen({ ...vOld, ledger: L.now }, DEFAULT_OPS).body; L.state.delete(k('S', b => b.writeUInt32BE(95, 28)));
  r = await run(mod, L, asEmu(signed('O', 95, legacyBody))); ok('E2E: legacy DLN O (sid 95) still accepted by v0.7.6 (coexist)', r.kind === 'accept', r.msg);
  const v075 = await loadHook('/workspace/t2538-hook-deadline/proto/bank-hook-v075.wasm');
  r = await run(v075, L, asEmu(signed('O', 96, openBodyW(16, 600)))); ok('E2E: a WIN O sent while v0.7.5 is live is rejected harmlessly (SHEVR: DLN)', r.kind === 'rollback' && /DLN/.test(r.msg), r.msg);
  const player = Buffer.alloc(20, 0x21); L.setAccount(player, 100n * 1000000n); L.now += 3000;
  r = await run(mod, L, { type: TT.PAYMENT, fields: new Map([[SF.Account, player], [SF.Destination, POOL], [SF.Amount, amt8(10000000n)], [SF.Fee, amt8(12)], [SF.DestinationTag, u32(((1 << 29) >>> 0) + 94)]]) });
  ok('E2E: first ticket 3000 ledgers after O anchors DLN = ticket + 600', r.kind === 'accept' && s94().mode === 2 && s94().deadline === L.now + 600, r.msg);
  const kc = checkClose({ ...s94(), status: ST.OPEN }, true, { ledger: L.now + 28 }, DEFAULT_OPS); ok('E2E: node K check 28 ledgers later passes 480', kc === null, String(kc));
  r = await run(mod, L, asEmu(signed('K', 94, Buffer.alloc(0)))); ok('E2E: node-signed K accepted', r.kind === 'accept', r.msg);
  L.now += 601; ok('E2E: needsRefund after DLN', needsRefund({ ledger: L.now }, s94()));
  r = await run(mod, L, asEmu(buildOpInvoke({ relayer: 'rx', poolAddress: POOL_ADDR, op: 'F', sid: 94, sigs: [] }))); ok('E2E: unsigned F after DLN refunds the seat', r.kind === 'accept' && r.emits.length === 1, r.msg); }

const pass = results.filter(x => x.pass).length;
console.log(`window-w: ${pass}/${results.length} ${fails ? 'FAILED' : 'all passed'}`);
writeFileSync(new URL('./results-window-w.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results }, null, 1));
process.exit(fails ? 1 : 0);
