// Node key store. The ed25519 node key is generated ON THE HOST and never leaves it: private key as PKCS#8 PEM, file mode 0600,
// in a 0700 directory OUTSIDE the HotPocket contract state (state/ is consensus-synced to the other instances).
// Only the public key (33 bytes, ED-prefixed, the format of the bank roster K-keys) is ever exported.
import { generateKeyPairSync, createPrivateKey, createPublicKey } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync, statSync, chmodSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
export const defaultKeyDir = () => process.env.SHEVR_KEY_DIR || join(homedir(), '.shevr-node');
const pub33 = pubKey => Buffer.concat([Buffer.from([0xED]), Buffer.from(pubKey.export({ format: 'jwk' }).x, 'base64url')]);
export function loadOrCreateNodeKey(dir = defaultKeyDir()) {
  mkdirSync(dir, { recursive: true, mode: 0o700 }); chmodSync(dir, 0o700);
  const f = join(dir, 'node-key.pem');
  let priv, created = false;
  if (existsSync(f)) {
    const st = statSync(f); if ((st.mode & 0o077) !== 0) chmodSync(f, 0o600);
    priv = createPrivateKey(readFileSync(f));
    if (priv.asymmetricKeyType !== 'ed25519') throw new Error('node key is not ed25519');
  } else {
    const k = generateKeyPairSync('ed25519'); priv = k.privateKey; created = true;
    const tmp = f + '.tmp'; writeFileSync(tmp, priv.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 }); renameSync(tmp, f);
  }
  const pub = pub33(createPublicKey(priv));
  writeFileSync(join(dir, 'node-pub.hex'), pub.toString('hex').toUpperCase() + '\n', { mode: 0o644 });
  return { priv, pub, pubHex: pub.toString('hex').toUpperCase(), created, file: f };
}
