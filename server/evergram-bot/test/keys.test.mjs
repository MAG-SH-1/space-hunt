import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encryptBundle, decryptBundle, writeBundleFile, readBundleFile, bundleFileLooksEncrypted, wrapKeyFromRelayerSeed } from '../src/keys.mjs';

const sample = {
  address: 'rTESTWalletAddrForBundle0000000001',
  walletSeed: 'sTESTNEVERUSETHISSEEDVALUE0001',
  device: {
    deviceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    devicePubHex: 'pubhex-test-aaaa',
    devicePrivHex: 'privhex-test-SECRET-bbbb',
  },
};
const wrap = 'test-wrap-key-ok';

test('encrypt then decrypt restores fields', () => {
  const file = encryptBundle(sample, wrap);
  const out = decryptBundle(file, wrap);
  assert.equal(out.address, sample.address);
  assert.equal(out.walletSeed, sample.walletSeed);
  assert.equal(out.device.devicePrivHex, sample.device.devicePrivHex);
  assert.ok(bundleFileLooksEncrypted(file, sample));
});

test('wrong wrap key fails', () => {
  const file = encryptBundle(sample, wrap);
  assert.throws(() => decryptBundle(file, 'wrong-wrap-key-xx'), /auth|Unsupported|unable|bad|decrypt|unable to authenticate|GCM/i);
});

test('file roundtrip and no plaintext on disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'eg-bundle-'));
  const path = join(dir, 'keys.bundle');
  writeBundleFile(path, sample, wrap);
  const raw = readFileSync(path, 'utf8');
  assert.ok(!raw.includes(sample.walletSeed));
  assert.ok(!raw.includes(sample.device.devicePrivHex));
  const out = readBundleFile(path, wrap);
  assert.equal(out.address, sample.address);
});

test('wrap key from seed is stable and not the seed itself', () => {
  const seed = 'sTESTFAKESEEDVALUE00000000001';
  const a = wrapKeyFromRelayerSeed(seed);
  const b = wrapKeyFromRelayerSeed(seed);
  assert.equal(a, b);
  assert.equal(a.length, 64);
  assert.ok(!a.includes(seed));
  assert.notEqual(wrapKeyFromRelayerSeed(seed + 'x'), a);
});
