import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { BUNDLE_VERSION } from './constants.mjs';

const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const WRAP_SALT = Buffer.from('spacehunt-evergram-device-bundle-v1', 'utf8');

/** Derive a wrap key from the relayer seed. Never log the result. */
export function wrapKeyFromRelayerSeed(seed) {
  if (typeof seed !== 'string' || seed.length < 16) throw new Error('invalid relayer seed');
  return scryptSync(seed, WRAP_SALT, 32, SCRYPT_OPTS).toString('hex');
}


function requireWrapKey(wrapKey) {
  if (typeof wrapKey !== 'string' || wrapKey.length < 12) {
    throw new Error('wrap key must be a string of at least 12 characters');
  }
}

function derive(wrapKey, salt) {
  return scryptSync(wrapKey, salt, 32, SCRYPT_OPTS);
}

function assertBundleShape(plain) {
  if (!plain || typeof plain !== 'object') throw new Error('invalid bundle');
  if (typeof plain.address !== 'string' || !plain.address.startsWith('r')) {
    throw new Error('bundle address missing');
  }
  if (typeof plain.walletSeed !== 'string' || !plain.walletSeed) {
    throw new Error('bundle seed missing');
  }
  const d = plain.device;
  if (!d || !d.deviceId || !d.devicePubHex || !d.devicePrivHex) {
    throw new Error('bundle device key missing');
  }
}

/** Encrypt a key bundle. The plaintext object must never be logged. */
export function encryptBundle(plain, wrapKey) {
  assertBundleShape(plain);
  requireWrapKey(wrapKey);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = derive(wrapKey, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const pt = Buffer.from(JSON.stringify({
    address: plain.address,
    walletSeed: plain.walletSeed,
    device: {
      deviceId: plain.device.deviceId,
      devicePubHex: plain.device.devicePubHex,
      devicePrivHex: plain.device.devicePrivHex,
    },
  }), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(pt), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: BUNDLE_VERSION,
    kdf: 'scrypt',
    alg: 'aes-256-gcm',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: ciphertext.toString('hex'),
  };
}

export function decryptBundle(fileObj, wrapKey) {
  requireWrapKey(wrapKey);
  if (!fileObj || fileObj.v !== BUNDLE_VERSION || fileObj.alg !== 'aes-256-gcm') {
    throw new Error('unsupported bundle format');
  }
  const salt = Buffer.from(fileObj.salt, 'hex');
  const iv = Buffer.from(fileObj.iv, 'hex');
  const tag = Buffer.from(fileObj.tag, 'hex');
  const ciphertext = Buffer.from(fileObj.ciphertext, 'hex');
  const key = derive(wrapKey, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  const plain = JSON.parse(pt);
  assertBundleShape(plain);
  return plain;
}

export function writeBundleFile(path, plain, wrapKey) {
  mkdirSync(dirname(path), { recursive: true });
  const obj = encryptBundle(plain, wrapKey);
  writeFileSync(path, JSON.stringify(obj, null, 2) + '\n', { mode: 0o600 });
  return obj;
}

export function readBundleFile(path, wrapKey) {
  const obj = JSON.parse(readFileSync(path, 'utf8'));
  return decryptBundle(obj, wrapKey);
}

/** True if a serialized bundle file contains no obvious plaintext secrets. */
export function bundleFileLooksEncrypted(fileObj, plain) {
  const raw = JSON.stringify(fileObj);
  if (plain.walletSeed && raw.includes(plain.walletSeed)) return false;
  if (plain.device?.devicePrivHex && raw.includes(plain.device.devicePrivHex)) return false;
  return true;
}

export function redactAddress(addr) {
  if (!addr || typeof addr !== 'string') return '';
  if (addr.length <= 8) return addr;
  return addr.slice(0, 6) + '…' + addr.slice(-4);
}
