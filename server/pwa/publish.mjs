// Lexx: публикация AppLoader-страницы с НАШЕГО testnet-кошелька (Xahau testnet 21338). Паттерн brickgate/publish.mjs,
// подпись через ../xahau/hook-tx.mjs (xrpl + server_definitions), чтобы не тянуть xrpl-accountlib.
// usage: node pwa/publish.mjs <walletfile в /workspace/secrets> <file.html> [--submit]   (сид из файла, не печатается)
import fs from 'node:fs'; import crypto from 'node:crypto';
import { checkAppLoader } from './validate.mjs';
import { submitXahauTx } from '../xahau/hook-tx.mjs';
const [wf, file, flag] = process.argv.slice(2); const SUBMIT = flag === '--submit';
if (!wf || !wf.startsWith('/workspace/secrets/xahau-testnet-')) throw new Error('testnet wallet file only');
const W = JSON.parse(fs.readFileSync(wf, 'utf8')); const NET = 21338, WS = 'wss://xahau-test.net', RPC = 'https://xahau-test.net';
if (+W.network_id !== NET) throw new Error('wallet is not a testnet wallet');
if (W.address === 'rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN') throw new Error('never the captain wallet');
const html = fs.readFileSync(file); const verdict = checkAppLoader(html); if (verdict !== 'ok') throw new Error('AppLoader format: ' + verdict);
const sha = crypto.createHash('sha256').update(html).digest('hex');
console.log(JSON.stringify({ file, bytes: html.length, sha256: sha, account: W.address, submit: SUBMIT }));
if (!SUBMIT) process.exit(0);
const res = await submitXahauTx({ wss: WS, seed: W.seed, tx: { TransactionType: 'AccountSet', Account: W.address, NetworkID: NET, AppLoader: html.toString('hex').toUpperCase() }, log: console.log });
const rpc = async (method, p) => (await (await fetch(RPC, { method: 'POST', body: JSON.stringify({ method, params: [p] }) })).json()).result;
const le = await rpc('ledger_entry', { app_loader: W.address, ledger_index: 'validated' });
const ai = await rpc('account_info', { account: W.address, ledger_index: 'validated' });
const idx = ai.account_data.AccountIndex != null ? parseInt(ai.account_data.AccountIndex, 16) : null;
const out = { file, account: W.address, sha256: sha, bytes: html.length, txid: res.txid, fee: res.fee, ledger: res.ledger, result: res.result,
  readback_identical: !!(le.node && Buffer.from(le.node.AppLoader, 'hex').equals(html)), AppLoaderSequence: le.node && le.node.AppLoaderSequence,
  AccountIndex: idx, url: 'https://pwa.exposed/' + W.address, url_sub: idx != null ? `https://pwa${idx}.pwa.exposed/${W.address}` : null };
console.log(JSON.stringify(out, null, 1));
const lp = new URL('./publish-log.json', import.meta.url);
const log = fs.existsSync(lp) ? JSON.parse(fs.readFileSync(lp)) : []; log.push({ at: new Date().toISOString(), ...out }); fs.writeFileSync(lp, JSON.stringify(log, null, 1));
process.exit(res.ok ? 0 : 1);
