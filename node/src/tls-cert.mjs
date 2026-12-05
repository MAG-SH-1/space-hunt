// Self-signed Ed25519 X.509 certificate in pure JS (no openssl binary needed on the host). The TLS certificate only gives the
// encrypted channel; peer identity is proven by the node key over the TLS exporter (see transport-ws.mjs), so the TLS key is
// ephemeral (new on every start, memory only).
import { generateKeyPairSync, sign, randomBytes } from 'node:crypto';
const len = n => n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]);
const tlv = (tag, body) => Buffer.concat([Buffer.from([tag]), len(body.length), body]);
const seq = (...a) => tlv(0x30, Buffer.concat(a));
const oidEd = Buffer.from('06032b6570', 'hex');
const utc = d => tlv(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const name = cn => seq(tlv(0x31, seq(Buffer.from('0603550403', 'hex'), tlv(0x0c, Buffer.from(cn)))));
export function selfSignedEd25519(cn = 'shevr-node', days = 3650) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const spki = publicKey.export({ format: 'der', type: 'spki' });
  const serial = tlv(0x02, Buffer.concat([Buffer.from([0x01]), randomBytes(8)]));
  const now = new Date(Date.now() - 3600e3), until = new Date(Date.now() + days * 86400e3);
  const tbs = seq(tlv(0xa0, tlv(0x02, Buffer.from([2]))), serial, seq(oidEd), name(cn), seq(utc(now), utc(until)), name(cn), spki);
  const sig = sign(null, tbs, privateKey);
  const der = seq(tbs, seq(oidEd), tlv(0x03, Buffer.concat([Buffer.from([0]), sig])));
  const pem = '-----BEGIN CERTIFICATE-----\n' + der.toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END CERTIFICATE-----\n';
  return { cert: pem, key: privateKey.export({ format: 'pem', type: 'pkcs8' }) };
}
