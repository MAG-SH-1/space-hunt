// t2836: TLS check (src/host-tls.mjs tlsVerify / healthTlsBad) + self-heal TLS doom in lease-ops (one at a time, un-doom, penalty) + S/candidate gate.
import https from 'node:https'; import { EventEmitter } from 'node:events'; import { generateKeyPairSync } from 'node:crypto';
import { tlsVerify, healthTlsBad } from '../src/host-tls.mjs';
import { selfSignedEd25519 } from '../src/tls-cert.mjs';
import { LeaseOps } from '../src/lease-ops.mjs';
import { addressOfId } from '../src/xahau.mjs';
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
// 1. healthTlsBad
ok('health: EACCES self-signed -> bad', /EACCES/.test(healthTlsBad({ tls: { publicOk: false, why: '/contract/cfg/tlscert.pem: EACCES' } }) || ''));
ok('health: public cert -> ok', healthTlsBad({ tls: { publicOk: true } }) === null);
ok('health: no tls field (old node) -> unknown, not bad', healthTlsBad({}) === null && healthTlsBad(null) === null);
// 2. tlsVerify on a real local self-signed server (what n23/n24/n30 serve today)
{ const c = selfSignedEd25519('shevr-node-23'); const srv = https.createServer({ cert: c.cert, key: c.key }, (q, s) => s.end('x'));
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const v = await tlsVerify('127.0.0.1', port); ok('self-signed server: ok false', v.ok === false && !!v.code, v.code + ' issuer ' + v.issuer);
  srv.close(); const v2 = await tlsVerify('127.0.0.1', port, { timeoutMs: 2000 }); ok('closed port: ok null (network, not a TLS verdict)', v2.ok === null, v2.code); }
// 3. tlsVerify decision with a mocked socket (public CA chain ok + host name)
const fake = (authorized, cert, err = null) => () => { const s = new EventEmitter(); s.setTimeout = () => {}; s.destroy = () => {}; s.authorized = authorized; s.authorizationError = err; s.getPeerCertificate = () => cert; setTimeout(() => s.emit('secureConnect'), 1); return s; };
const LE = { subject: { CN: 'evernd2.everxrpl.com' }, subjectaltname: 'DNS:evernd2.everxrpl.com', issuer: { O: "Let's Encrypt", CN: 'YE2' }, valid_to: 'Feb  2 15:25:39 2027 GMT' };
{ const v = await tlsVerify('evernd2.everxrpl.com', 36527, { connect: fake(true, LE) }); ok('trusted chain + right host: ok true, issuer/validTo reported', v.ok === true && /Let's Encrypt YE2/.test(v.issuer) && /2027/.test(v.validTo)); }
{ const v = await tlsVerify('evernode4.sbnodes.org', 30435, { connect: fake(true, LE) }); ok('trusted chain + wrong host: ok false', v.ok === false, v.code); }
{ const v = await tlsVerify('x.example', 1, { connect: fake(false, { subject: { CN: 'shevr-node-30' }, issuer: { CN: 'shevr-node-30' } }, 'DEPTH_ZERO_SELF_SIGNED_CERT') }); ok('untrusted chain: ok false with the openssl reason', v.ok === false && v.code === 'DEPTH_ZERO_SELF_SIGNED_CERT'); }
// 4. lease-ops TLS doom
const mk = () => { const k = generateKeyPairSync('ed25519'); const pub = Buffer.concat([Buffer.from([0xED]), Buffer.from(k.publicKey.export({ format: 'jwk' }).x, 'base64url')]); return { priv: k.privateKey, pubHex: pub.toString('hex').toUpperCase() }; };
const KEYS = [0, 1, 2, 3, 4, 5].map(mk), H20 = i => Buffer.alloc(20, 0x70 + i).toString('hex').toUpperCase(), LID = i => ('L' + i).padEnd(64, '0').replace(/[^0-9A-F]/g, 'A');
const tls = { 0: true, 1: true, 2: false, 3: false, 4: true, 5: true }; let rows = [0, 1, 2, 3, 4].map(i => ({ row: i, lid: LID(i), host20: H20(i) }));
const health = i => ({ pub: KEYS[i].pubHex, state: i === 5 ? 'standby' : 'mesh', tls: tls[i] ? { publicOk: true } : { publicOk: false, why: '/contract/cfg/tlscert.pem: EACCES' } });
const probe = async (h) => { const i = Number(String(h).slice(1)); return KEYS[i] ? health(i) : null; };
const SET = () => ({ v: 3, peers: [0, 1, 2, 3, 4].map(id => ({ id, host: 'h' + id, port: 4000 + id, pub: KEYS[id].pubHex })), candidates: [{ host: 'h5', port: 4005 }] });
const chain = { table: async () => rows, hostDomain: async h20 => { const r = rows.find(x => x.host20 === h20); return r ? 'h' + r.row : null; }, roster: async () => ({ keys: [0, 1, 2].map(i => ({ slot: i, pubHex: KEYS[i].pubHex })), M: 2 }), now: async () => 1, replyTx: async () => null };
const ops = new LeaseOps({ id: 0, key: KEYS[0], net: { join() {}, connected: () => [1, 2, 3, 4], send() {}, broadcast() {} }, peers: [0, 1, 2, 3, 4].map(id => ({ id, pub: KEYS[id].pubHex })), chain, relayer: {}, pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL',
  policy: { loopMs: 1e9, autoReplace: true, tlsDoomMs: 0, tlsProbeMs: 0, tlsDoomChecks: 3, linkWatch: false }, settings: SET(), probe, push: async () => 'ok', onEnvelope: () => {} });
const addr = i => addressOfId(Buffer.from(H20(i), 'hex'));
for (let k = 0; k < 2; k++) { await ops.tlsScan(); await new Promise(r => setTimeout(r, 2)); }
ok('2 reads: degraded, not doomed yet', ![...ops.doomedLids()].length && ops.tlsStatus().some(x => x.node === 2 && !x.doomed));
await new Promise(r => setTimeout(r, 2)); await ops.tlsScan();
const d1 = [...ops.doomedLids()]; ok('3 reads: exactly ONE TLS-doomed lease (node 2)', d1.length === 1 && d1[0] === LID(2), JSON.stringify(ops.tlsStatus()));
ok('node 3 degraded but waits (one at a time)', ops.tlsStatus().some(x => x.node === 3 && !x.doomed) && ops.events.some(e => /waits/.test(e[1])));
ok('doomed host penalised (never picked again)', ops.penalty.blocked(addr(2)) && !ops.penalty.blocked(addr(3)));
ok('health selfheal.tls lists degraded nodes', ops.selfhealStatus().tls.length === 2);
rows = rows.filter(r => r.row !== 2); await new Promise(r => setTimeout(r, 2)); await ops.tlsScan();
ok('node 2 lease lapsed -> node 3 armed next', [...ops.doomedLids()].join() === LID(3));
tls[3] = true; await new Promise(r => setTimeout(r, 2)); await ops.tlsScan();
ok('host fixed its cert: node 3 un-doomed, penalty undone', ![...ops.doomedLids()].length && !ops.penalty.blocked(addr(3)) && ops.events.some(e => /TLS fixed/.test(e[1])));
// 5. candidate gate + S vote
{ const why = await ops.candTlsWhy({ host: 'h5', port: 4005 }, { pub: KEYS[5].pubHex, tls: { publicOk: false, why: 'EACCES' } }); ok('candidate with self-signed cert: no S', /self-signed/.test(why || '')); }
{ ops.tlsVerify = async () => ({ ok: false, code: 'ERR_TLS_CERT_ALTNAME_INVALID' }); const why = await ops.candTlsWhy({ host: 'h5', port: 4005 }, { pub: KEYS[5].pubHex, tls: { publicOk: true } }); ok('candidate failing browser verify: no S', /ALTNAME/.test(why || '')); }
{ ops.tlsVerify = async () => ({ ok: true }); ok('candidate with trusted cert: allowed', (await ops.candTlsWhy({ host: 'h5', port: 4005 }, { pub: KEYS[5].pubHex, tls: { publicOk: true } })) === null); }
{ tls[5] = false; ops.tlsVerify = null; const r = await ops.check('S', { v: 4, cand: { host: 'h5', port: 4005, pub: KEYS[5].pubHex } }); ok('S vote refused for a self-signed candidate', /TLS/.test(r.why || ''), r.why); }
{ tls[5] = true; const r = await ops.check('S', { v: 4, cand: { host: 'h5', port: 4005, pub: KEYS[5].pubHex } }); ok('S vote not refused for TLS when the candidate cert is public', !/TLS/.test(r.why || ''), r.why || 'digest'); }
{ const o2 = new LeaseOps({ id: 0, key: KEYS[0], net: { join() {}, connected: () => [], send() {}, broadcast() {} }, peers: [], chain, relayer: {}, pool: 'rshuntDAo3451etRiKw18juAknirjTtsnL', policy: { loopMs: 1e9, autoReplace: true, tlsDoomMs: 0, tlsProbeMs: 0, linkWatch: false }, settings: SET(), probe, push: async () => 'ok', onEnvelope: () => {} });
  for (let k = 0; k < 4; k++) await o2.tlsScan(); ok('alone on the mesh: never dooms', ![...o2.doomedLids()].length); }
console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
