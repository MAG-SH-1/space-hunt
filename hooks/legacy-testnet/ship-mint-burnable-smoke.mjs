// Smoke tfBurnable (капитан t669u, 2026-10-31): токен, выпущенный хуком, имеет Flags=1 (lsfBurnable) → issuer (хук-аккаунт) может сжечь.
//   node hooks/ship-mint-burnable-smoke.mjs <URITokenID> [--burn]   (сжигать только тестовые минты faucet-покупателей)
import { readFileSync, writeFileSync } from 'node:fs';
import { submitXahauTx } from '../xahau/hook-tx.mjs';
const RPC = 'https://xahau-test.net', WSS = 'wss://xahau-test.net', NET = 21338;
const id = process.argv[2], burn = process.argv.includes('--burn');
const W = JSON.parse(readFileSync('/workspace/secrets/xahau-testnet-spacehunt-pwa-wallet.json', 'utf8'));
const rpc = async (method, p) => (await (await fetch(RPC, { method: 'POST', body: JSON.stringify({ method, params: [p] }) })).json()).result;
const le = await rpc('ledger_entry', { uri_token: id, ledger_index: 'validated' });
const n = le.node; if (!n) throw new Error('нет токена ' + id);
const res = { date: new Date().toISOString(), uritoken_id: id, uri: Buffer.from(n.URI, 'hex').toString(), owner: n.Owner, issuer: n.Issuer, flags: n.Flags, burnable: (n.Flags & 1) === 1 };
if (burn) {
  if (n.Issuer !== W.address) throw new Error('issuer не хук');
  const b = await submitXahauTx({ wss: WSS, seed: W.seed, tx: { TransactionType: 'URITokenBurn', Account: W.address, URITokenID: id, NetworkID: NET } });
  res.burn_tx = b.txid; res.burn_result = b.result;
  await new Promise(r => setTimeout(r, 8000));
  const after = await rpc('ledger_entry', { uri_token: id, ledger_index: 'validated' });
  res.gone_after_burn = !after.node; res.after_error = after.error || null;
}
res.pass = res.burnable && (!burn || (res.burn_result === 'tesSUCCESS' && res.gone_after_burn));
writeFileSync(new URL('./ship-mint-burnable-smoke-results.json', import.meta.url), JSON.stringify(res, null, 1) + '\n');
console.log(JSON.stringify(res, null, 1)); process.exit(res.pass ? 0 : 1);
