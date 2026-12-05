// Xahau helpers shared by the relayer, ticket source and roster watcher: binary codec with the LIVE Xahau definitions
// (Invoke, HookParameters, NetworkID 21337), node-key -> account address, local signing, minimal read-only JSON-RPC client.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
export const codec = require('ripple-binary-codec');
export const keypairs = require('ripple-keypairs');
export const addrCodec = require('ripple-address-codec');
export const DEFS = new codec.XrplDefinitions(JSON.parse(readFileSync(new URL('./xahau-definitions.json', import.meta.url))));
export const MAINNET_ID = 21337, TESTNET_ID = 21338;
export const MAINNET_URLS = [/xahau\.network/i, /xahau\.org/i, /xahau-rpc/i, /xrpl-labs/i, /xrplwin/i, /xahau/i];
export const encode = tx => codec.encode(tx, DEFS);
export const decode = hex => codec.decode(hex, DEFS);
export const encodeForSigning = tx => codec.encodeForSigning(tx, DEFS);
export const txHash = blob => createHash('sha512').update(Buffer.concat([Buffer.from('54584E00', 'hex'), Buffer.from(blob, 'hex')])).digest().subarray(0, 32).toString('hex').toUpperCase();
export const addressOfPub = pubHex => keypairs.deriveAddress(String(pubHex).toUpperCase());
export const accountIdOf = address => Buffer.from(addrCodec.decodeAccountID(address));
export const addressOfId = id20 => addrCodec.encodeAccountID(Buffer.from(id20));
// ed25519 node key (KeyObject) -> ripple-keypairs private key hex 'ED' + 32B seed. Lives only inside the signing call.
export const edPrivHex = priv => 'ED' + Buffer.from(priv.export({ format: 'jwk' }).d, 'base64url').toString('hex').toUpperCase();
export const hexOf = s => Buffer.from(s).toString('hex').toUpperCase();
export const strOf = h => Buffer.from(h || '', 'hex').toString();
// read-only JSON-RPC client (one POST per call; fetch is built into Node >= 18)
export function rpcClient(url, { timeoutMs = 8000 } = {}) {
  return async (method, params = {}) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, params: [params] }), signal: AbortSignal.timeout(timeoutMs) });
    const j = await r.json(); const res = j.result || {};
    if (res.status === 'error' || res.error) { const e = new Error(res.error_message || res.error || 'rpc error'); e.rpc = res.error; throw e; }
    return res;
  };
}
