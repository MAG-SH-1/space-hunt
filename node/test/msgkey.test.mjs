// t1974: bank MessageKey: our secp256k1 key works with evernode-js-client EncryptionHelper both ways. Run: node cluster/test/msgkey.test.mjs
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
import * as LC from '../src/lease-crypto.mjs';
const require = createRequire('/workspace/evernode-test/tools/');
const EH = require('evernode-js-client').EncryptionHelper;
const res = []; let fails = 0; const ok = (n, c, x = '') => { res.push({ n, pass: !!c }); if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
for (let i = 0; i < 3; i++) {
  const k = LC.newMessageKey();
  ok('key format: 33-byte compressed secp256k1 (02/03), private 00+64 hex', /^0[23][0-9A-F]{64}$/.test(k.publicKey) && /^00[0-9a-f]{64}$/.test(k.privateKey));
  const info = { name: 'x' + i, pubkey: 'ed' + 'ab'.repeat(32), contract_id: 'cd7baba1-a205-44dc-a0e6-b5aab4433c9f', peer_port: '22861', user_port: '26201', domain: 'h.example' };
  const enc = await EH.encrypt(k.publicKey, info);                               // what the host does in acquireSuccess
  const data = Buffer.concat([Buffer.from([1]), Buffer.from(enc, 'base64')]).toString('base64');
  ok('host reply encrypted by evernode-js-client -> decryptReply gets the instance info', JSON.stringify(LC.decryptReply(k.privateKey, data)) === JSON.stringify(info));
  ok('evernode-js-client decrypt with our private key (format accepted)', JSON.stringify(await EH.decrypt(k.privateKey, enc)) === JSON.stringify(info));
  const other = LC.newMessageKey(); let threw = false; try { LC.decryptReply(other.privateKey, data); } catch { threw = true; }
  ok('a different key cannot decrypt (MAC check)', threw);
}
ok('plain reply (prefix 0x00) parsed', LC.decryptReply('00' + '11'.repeat(32), Buffer.concat([Buffer.from([0]), Buffer.from('{"a":1}')]).toString('base64')).a === 1);
console.log(`\nmsgkey: ${res.length - fails}/${res.length} passed`);
writeFileSync(new URL('./results-msgkey.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), pass: res.length - fails, total: res.length, res }, null, 1));
process.exit(fails ? 1 : 0);
