// t2120b: dead roster key that was REMOVED from settings peers + live standby key registered >= SBA ago -> N promotion now (no RLT)
import { LeaseOps } from '../src/lease-ops.mjs';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const K = n => 'ED' + String(n).repeat(64).slice(0, 64);
const OLD = K('A'), DE = K('7'), N9 = K('9'), peers = [1, 4, 5, 6, 7, 9].map(id => ({ id, host: 'h' + id, port: 1, pub: id === 7 ? DE : id === 9 ? N9 : K(id) }));
const T = 848767731, keys = [{ slot: 0, pubHex: K(5) }, { slot: 1, pubHex: K(1) }, { slot: 2, pubHex: K(6) }, { slot: 3, pubHex: OLD }, { slot: 4, pubHex: K(4) }];
const mk = (now, at) => { const props = [];
  const o = new LeaseOps({ id: 4, peers, net: { join() {}, broadcast() {}, send() {}, connected: () => [1, 5, 6, 7, 9] }, pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL',
    policy: { rotate: true, activate: true, extend: false, acquire: false, autoReplace: true, deadMs: 600000, standby: 2 },
    chain: { roster: async () => ({ M: 3, E: 6, T, RLT: 21600, C: 1, U: at, RLB: 3600, SBA: 3600, keys, standby: [{ sslot: 0, pubHex: DE, at }] }), now: async () => now } });
  o.isCoord = async () => true; o.propose = async (k, b) => { props.push([k, b]); return { k }; }; return { o, props }; };
let a = mk(T + 15000, T + 10000); await a.o.tick(); const n = a.props.find(p => p[0] === 'N');
ok(n && n[1].slot === 3 && n[1].newKey === DE, 'promotion: N slot 3 -> standby DE before RLT ' + JSON.stringify(a.props.map(p => p[0] + ':' + (p[1].slot ?? ''))));
const c = await a.o.check('N', { slot: 3, newKey: DE, epoch: 6 }); ok(c && c.digest, 'signer accepts promotion ' + JSON.stringify(c).slice(0, 60));
a = mk(T + 12000, T + 10000); await a.o.tick(); ok(!a.props.some(p => p[0] === 'N'), 'standby younger than SBA: no N before RLT');
console.log(fail ? `promote-removed: ${fail} FAILED` : `promote-removed: ${pass}/${pass} passed`); process.exit(fail ? 1 : 0);
