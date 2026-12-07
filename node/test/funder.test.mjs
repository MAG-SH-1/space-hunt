// t1967u: NodeFunder unit test (no network). Run: node cluster/test/funder.test.mjs
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { NodeFunder } from '../src/node-funder.mjs';
import { addressOfPub, encode, decode } from '../src/xahau.mjs';
const res = []; let fails = 0; const ok = (n, c, x = '') => { res.push({ n, pass: !!c }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const pub = () => 'ED' + Buffer.from(generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex').toUpperCase();
const roster = [0, 1, 2, 3, 4].map(slot => ({ slot, pubHex: pub() }));
const bal = new Map([[addressOfPub(roster[0].pubHex), 10_000_000], [addressOfPub(roster[1].pubHex), 2_000_000], [addressOfPub(roster[3].pubHex), 2_999_999], [addressOfPub(roster[4].pubHex), 3_000_000]]);
let t = 1e9; const f = new NodeFunder({ pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL', floDrops: 3_000_000 /* t2651: default is now 6 XAH; this block documents the FLO-3 logic */, roster, balanceOf: async a => bal.has(a) ? bal.get(a) : null, now: () => t });
let d = await f.due();
ok('due: slots below FLO 3 XAH (1 at 2, 3 at 2.999999) and the missing account (2); not 0 (10) nor 4 (exactly 3)', JSON.stringify(d.map(x => x.slot)) === '[1,2,3]', JSON.stringify(d.map(x => [x.slot, x.balance])));
const inv = { ...d[0].invoke, Account: addressOfPub(roster[0].pubHex), Fee: '200000', Sequence: 5, NetworkID: 21337, SigningPubKey: roster[0].pubHex };
const back = decode(encode(inv));
ok('invoke encodes: Invoke to the bank, no OP, FSL = slot byte', back.TransactionType === 'Invoke' && back.Destination === 'rshuntDAo3451etRiKw18juAknirjTtsnL' && back.HookParameters.length === 1 && back.HookParameters[0].HookParameter.HookParameterName === '46534C' && back.HookParameters[0].HookParameter.HookParameterValue === '01');
d = await f.due(); ok('no repeat for the same slot within minInterval (10 min)', d.length === 0);
t += 10 * 60_000; d = await f.due(); ok('after the interval: due again if still low', d.length === 3);
const newPub = pub(); f.setRoster([...roster.slice(0, 4), { slot: 4, pubHex: newPub }]); bal.set(addressOfPub(roster[4].pubHex), 0);
t += 10 * 60_000; d = await f.due(); ok('after a rotation: the NEW key of slot 4 is due (no account yet), the removed key is no longer looked at', d.some(x => x.slot === 4 && x.address === addressOfPub(newPub)) && !d.some(x => x.address === addressOfPub(roster[4].pubHex)));

// ---- t1972: wired into the node loop (SessionManager.fundTick), relayer + coordinator rules, roster from the bank state ----
{
  const { SessionManager } = await import('../src/session.mjs');
  const { rosterVia } = await import('../src/node-funder.mjs');
  const { BANK_NS } = await import('../src/tickets.mjs');
  const sent = [];
  const relayer = { address: 'rRELAY', prepare: async inv => ({ tx: inv, hash: 'H' + sent.length, inv }), submit: async s => { sent.push(s.inv); return { submitted: false, refused: 'refused: mock', hash: s.hash }; } };
  const k = i => '4B6B' + '00'.repeat(29) + i.toString(16).padStart(2, '0').toUpperCase();
  const chain = [{ HookStateKey: k(0), HookStateData: roster[0].pubHex }, { HookStateKey: k(2), HookStateData: roster[2].pubHex }, { HookStateKey: '4B4D' + '00'.repeat(30), HookStateData: '01' }];
  const rpc = async (m, p) => { if (m === 'account_namespace' && p.namespace_id === BANK_NS) return { namespace_entries: chain }; throw new Error('unexpected ' + m); };
  const rs = await rosterVia(rpc, 'rshuntDAo3451etRiKw18juAknirjTtsnL', BANK_NS)();
  ok('rosterVia: roster keys read from bank state (k0, k2), M ignored', rs.length === 2 && rs[0].slot === 0 && rs[1].slot === 2 && rs[1].pubHex === roster[2].pubHex);
  let tt = 2e9; const F = new NodeFunder({ pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL', rosterSource: rosterVia(rpc, 'rshuntDAo3451etRiKw18juAknirjTtsnL', BANK_NS), balanceOf: async a => bal.has(a) ? bal.get(a) : null, now: () => tt });
  let others = [1, 2];
  const mk = id => new SessionManager({ id, ids: [0, 1, 2], key: {}, roster: [], net: { join() {}, connected: () => others, broadcast() {} }, tickets: {}, relayer, funder: F, quorum: 3, networkId: 21337 });
  const follower = mk(1); others = [0, 2];
  ok('fundTick: a non-coordinator node sends nothing', (await follower.fundTick()).length === 0 && sent.length === 0);
  const coord = mk(0); others = [1, 2];
  const r1 = await coord.fundTick();
  ok('fundTick: coordinator sends one Invoke for slot 2 (account missing), none for slot 0 (10 XAH); FSL = 02, NetworkID set', r1.length === 1 && sent.length === 1 && sent[0].HookParameters[0].HookParameter.HookParameterValue === '02' && sent[0].NetworkID === 21337 && sent[0].Destination === 'rshuntDAo3451etRiKw18juAknirjTtsnL', JSON.stringify(r1.map(x => x.slot)));
  ok('fundTick: mainnet submit stays refused by the relayer guard (result logged, no retry loop)', r1[0].submitted === false && /refused/.test(r1[0].refused));
  ok('fundTick: no second Invoke for the same slot within 10 min', (await coord.fundTick()).length === 0 && sent.length === 1);
  others = [1]; tt += 11 * 60_000;
  ok('fundTick: coordinator without quorum (2 of 3 alive needed: only 1 peer) sends nothing', (await coord.fundTick()).length === 0 && sent.length === 1);
  coord.stop(); follower.stop();
}
// ---- t2014u: roster v3 self mode (each node tops up only its own wallet, sender = its own key) ----
{
  const sb = new Map([[addressOfPub(roster[1].pubHex), 2_000_000], [addressOfPub(roster[0].pubHex), 1_000_000]]); let tq = 5e9;
  const f1 = new NodeFunder({ pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL', selfPub: roster[1].pubHex, roster, balanceOf: async a => sb.has(a) ? sb.get(a) : null, now: () => tq });
  let dd = await f1.due(); ok('self mode: node 1 is due only for its own slot 1 (slot 0 also low, slots 2..4 missing: ignored)', JSON.stringify(dd.map(x => x.slot)) === '[1]');
  const f2 = new NodeFunder({ pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL', selfPub: roster[2].pubHex, roster, balanceOf: async a => sb.has(a) ? sb.get(a) : null, now: () => tq });
  ok('self mode: a node whose own wallet does not exist sends nothing (cannot pay a fee)', (await f2.due()).length === 0);
  const { SessionManager } = await import('../src/session.mjs');
  const sent2 = []; const rel = { address: addressOfPub(roster[1].pubHex), prepare: async inv => ({ inv, hash: 'h' }), submit: async s => { sent2.push(s.inv); return { submitted: false, refused: 'refused: mock' }; } };
  const m = new SessionManager({ id: 1, ids: [0, 1, 2], key: {}, roster: [], net: { join() {}, connected: () => [0, 2], broadcast() {} }, tickets: {}, relayer: rel, funder: f1, quorum: 3, networkId: 21337 });
  tq += 11 * 60_000; const r = await m.fundTick();
  ok('self mode: a NON-coordinator node sends its own top-up Invoke (FSL 01) from its own relayer', r.length === 1 && sent2.length === 1 && sent2[0].HookParameters[0].HookParameter.HookParameterValue === '01');
  m.stop();
}
console.log(`\nfunder: ${res.length - fails}/${res.length} passed`);
writeFileSync(new URL('./results-funder.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass: res.length - fails, total: res.length, res }, null, 1));
process.exit(fails ? 1 : 0);
