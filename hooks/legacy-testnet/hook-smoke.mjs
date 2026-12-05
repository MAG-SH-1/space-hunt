// Живая проверка хука на Xahau TESTNET на одноразовых faucet-аккаунтах (пул игры не трогает).
//   node hooks/hook-smoke.mjs
// A0 — хук gate0 (гейт выкл), A1 — хук gate1 (гейт вкл, только чтобы доказать rollback), P — не-ворон, R — «ворон» из реестра A1.
// Секреты faucet-аккаунтов живут только в памяти процесса и не печатаются.
import { readFileSync } from 'node:fs';
import { setHookTx, ravenInvokes, submitXahauTx, readHookState, ravenStateKey } from '../xahau/hook-tx.mjs';
import { submitPoolPayment } from '../xahau/submit.mjs';
import { destinationTag } from '../xahau/memo.mjs';

const RPC = 'https://xahau-test.net', WSS = 'wss://xahau-test.net', NET = 21338;
const faucet = async () => {
  for (let i = 0; i < 8; i++) {
    const j = await (await fetch(RPC + '/accounts', { method: 'POST' })).json().catch(() => ({}));
    if (j && j.account) return { address: j.account.classicAddress, seed: j.account.secret };
    await new Promise(r => setTimeout(r, 5000));   // faucet ограничивает частоту
  }
  throw new Error('faucet недоступен');
};
const wasm = g => readFileSync(new URL(`./build/pool-hook-gate${g}.wasm`, import.meta.url));
const out = []; const step = (name, res, want) => { const pass = want.test(String(res.result)); out.push({ step: name, result: res.result, txid: res.txid, pass }); console.log((pass ? 'OK   ' : 'FAIL ') + name + ' → ' + res.result + ' ' + (res.txid || '')); return pass; };
const pay = (from, to, drops, tag) => submitXahauTx({ wss: WSS, seed: from.seed, tx: { TransactionType: 'Payment', Account: from.address, Destination: to.address, Amount: String(drops), NetworkID: NET, ...(tag != null ? { DestinationTag: tag } : {}) } });

const A0 = await faucet(), A1 = await faucet(), P = await faucet(), R = await faucet();
console.log('accounts', JSON.stringify({ A0: A0.address, A1: A1.address, P: P.address, R: R.address }));
await new Promise(r => setTimeout(r, 6000));   // faucet-платежи закрываются в леджере

step('SetHook gate0 на A0', await submitXahauTx({ wss: WSS, seed: A0.seed, tx: setHookTx({ pool: A0.address, networkId: NET, wasm: wasm(0) }) }), /^tesSUCCESS$/);
step('SetHook gate1 на A1', await submitXahauTx({ wss: WSS, seed: A1.seed, tx: setHookTx({ pool: A1.address, networkId: NET, wasm: wasm(1) }) }), /^tesSUCCESS$/);
const tk = destinationTag('ticket', 'smoke#1', '*');
step('gate0: билет от не-ворона P → принят', await pay(P, A0, 1000000, tk), /^tesSUCCESS$/);
step('gate1: билет от не-ворона P → отклонён хуком', await pay(P, A1, 1000000, tk), /^tecHOOK_REJECTED$/);
step('gate1: пополнение без тега от P → принято', await pay(P, A1, 1000000, null), /^tesSUCCESS$/);
const [inv] = ravenInvokes({ pool: A1.address, networkId: NET, add: [R.address] });
step('Invoke OP=A: R в реестр A1', await submitXahauTx({ wss: WSS, seed: A1.seed, tx: inv }), /^tesSUCCESS$/);
const st = await readHookState({ rpc: RPC, pool: A1.address });
console.log((st.has(ravenStateKey(R.address)) ? 'OK   ' : 'FAIL ') + 'state A1 содержит ключ R (account_namespace), записей ' + st.size);
step('gate1: билет от ворона R → принят', await pay(R, A1, 1000000, tk), /^tesSUCCESS$/);
const po = await submitPoolPayment({ wss: WSS, seed: A1.seed, tx: { TransactionType: 'Payment', Account: A1.address, Destination: R.address, Amount: '1000000', NetworkID: NET, DestinationTag: destinationTag('payout', 'smoke#1', R.address) } });
step('выплата пул(A1)→R через submitPoolPayment (xahauFee, хук на исходящем) → проходит', po, /^tesSUCCESS$/);
const po0 = await submitPoolPayment({ wss: WSS, seed: A0.seed, tx: { TransactionType: 'Payment', Account: A0.address, Destination: P.address, Amount: '1000000', NetworkID: NET, DestinationTag: destinationTag('refund', 'smoke#1', P.address) } });
step('возврат пул(A0)→P через submitPoolPayment → проходит', po0, /^tesSUCCESS$/);
const fails = out.filter(o => !o.pass).length;
console.log(fails ? `\n${fails} FAIL` : '\nхук на testnet: все шаги OK');
process.exit(fails ? 1 : 0);
