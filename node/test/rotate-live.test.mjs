// t2098u: live shape — roster slot 3 holds a key that is no longer a settings peer (old DE), new DE id7 is a live peer outside the roster.
// rotate:true must propose N slot 3 -> DE only after RLT, and signers must accept it; nothing when no spare.
import { LeaseOps } from '../src/lease-ops.mjs';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const K = n => 'ED' + String(n).repeat(64).slice(0, 64);
const OLD = K('A'), DE = K('7'), peers = [1, 4, 5, 6, 7].map(id => ({ id, host: 'h' + id, port: 1, pub: id === 7 ? DE : K(id) }));
const mk = (now, T, rosterKeys) => { const props = [];
  const o = new LeaseOps({ id: 4, peers, net: { join() {}, broadcast() {}, send() {}, connected: () => [1, 5, 6, 7] }, pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL',
    policy: { rotate: true, activate: true, extend: false, acquire: false, autoReplace: true, deadMs: 600000 },
    chain: { roster: async () => ({ M: 3, E: 6, T, RLT: 21600, keys: rosterKeys }), now: async () => now } });
  o.isCoord = async () => true; o.propose = async (k, b) => { props.push([k, b]); return { k }; }; return { o, props }; };
const keys = [{ slot: 0, pubHex: K(5) }, { slot: 1, pubHex: K(1) }, { slot: 2, pubHex: K(6) }, { slot: 3, pubHex: OLD }, { slot: 4, pubHex: K(4) }];
const T = 848767731;
let a = mk(T + 21600 - 60, T, keys); await a.o.tick(); ok(!a.props.some(p => p[0] === 'N'), 'before RLT: no N');
a = mk(T + 21600 + 5, T, keys); await a.o.tick(); const n = a.props.find(p => p[0] === 'N');
ok(n && n[1].slot === 3 && n[1].newKey === DE && n[1].epoch === 6, 'after RLT: N slot 3 -> DE at epoch 6');
const c = await a.o.check('N', { slot: 3, newKey: DE, epoch: 6 }); ok(c && c.digest, 'signer accepts N: ' + JSON.stringify(c).slice(0, 80));
const c2 = await mk(T + 100, T, keys).o.check('N', { slot: 3, newKey: DE, epoch: 6 }); ok(c2.why && /RLT/.test(c2.why), 'signer refuses before RLT');
const full = keys.map(k => k.slot === 3 ? { slot: 3, pubHex: DE } : k);
a = mk(T + 99999, T, full); await a.o.tick(); ok(!a.props.some(p => p[0] === 'N'), 'no spare -> no N');
const c3 = await mk(T + 99999, T, keys).o.check('N', { slot: 0, newKey: DE, epoch: 6 }); ok(c3.why, 'live slot node -> refused: ' + c3.why);
console.log(fail ? `rotate-live: ${fail} FAILED` : `rotate-live: ${pass}/${pass} passed`); process.exit(fail ? 1 : 0);
