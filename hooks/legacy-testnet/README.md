# Хук пула (Xahau) и Payment

## Правила (капитан, 2026-10-27)

1. **Мемо нет.** Ни в билете (SignRequest Xaman), ни в возврате, ни в выплате.
2. **Кто заплатил — тому и выплата.** Адрес выплаты и возврата = `Account` Payment-билета в леджере (плательщик).
   Сервер: `rec.payer` берётся из tx в леджере (не из ответа Xaman); `desk.payerOf(address, session)`;
   в live (`createLiveDesk`, `strictPayer`) строка выплаты без оплаченного билета от этого адреса не платится (`why:'no-ticket'`);
   `buildPoolPayment` не даёт пул → пул.
3. **Гейт воронов в хуке** — код есть, но **ВЫКЛЮЧЕН** (`RAVEN_GATE=0`) до mainnet: на Xahau testnet нет воронов
   (лицензии — URIToken на mainnet, issuer `rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb`; на testnet `entryNotFound`).
   Пока гейт выключен, testnet-платежи хук не отклоняет. Вход в охоту по-прежнему проверяет сервер (`isRaven` по карте Odin).

## Как опознаётся билет без мемо

- Destination = `POOL_ADDRESS`, Amount = drops билета, Account = плательщик (ворон = подписант открытого билета).
- txid берётся из Xaman payload, который создал сервер.
- `DestinationTag = destinationTag(kind, сессия, '*')` (`xahau/memo.mjs`): 32 бита = `[kind:3][fnv1a(kind|сессия|адрес):29]`,
  kind: ticket=1, next=2, refund=3, payout=4. Сессию и вид проверяет `verifyTicketTx`, хук читает только kind.
- Выплаты/возвраты тоже с тегом (`payout`/`refund`) — по нему `checkPaid` находит уже прошедшую выплату, а статистика ворона — вид платежа.
- Старые tx с мемо `hunt` статистика читает как раньше (legacy, только чтение).

## Что делает `pool-hook.c`

| Транзакция | Решение |
|---|---|
| исходящая с пула (возврат / выплата Payment, подписывает сервер `POOL_SEED`) | `accept` |
| `Invoke` с аккаунта пула, `OP`=`A`/`D`, `R0..R7` = AccountID | запись/удаление ворона в hook state (ключ = 12 нулей + AccountID, значение `01`) |
| `Invoke` от чужого аккаунта | `accept`, state не трогает |
| входящий Payment без тега или с тегом не ticket/next (пополнение, faucet) | `accept` |
| входящий Payment-билет (тег kind ticket/next), `RAVEN_GATE=0` | `accept` (testnet, сейчас) |
| входящий Payment-билет, `RAVEN_GATE=1`, плательщик в реестре | `accept` |
| входящий Payment-билет, `RAVEN_GATE=1`, плательщика нет в реестре | `rollback` → `tecHOOK_REJECTED`, деньги остаются у игрока |

Реестр наполняет сервер: `hooks/sync-ravens.mjs` берёт воронов из того же источника, что `isRaven` в комнате
(`/api/starmap` запущенного serve: Odin starmap + лицензии + `EXTRA_RAVENS`, узлы `type:'raven'`), читает текущий state
(`account_namespace`, namespace = sha256(`space-hunt-pool`)) и шлёт Invoke только с разницей (по 8 адресов).

Альтернатива для mainnet (не сделано): передавать в Payment HookParameter `LIC` = nftId лицензии, хук проверяет
URIToken (`slot_set` по keylet) — Owner = плательщик, Issuer = `rodinGM9xiKq7rDDnLPyieREkqGJ6zKyb`. Без синхронизации, но
только на mainnet: на testnet этих URIToken нет.

## Сборка

Нужен clang с target wasm32 — проще всего wasi-sdk (проверено с wasi-sdk 25, clang 19):

```
curl -LO https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-25/wasi-sdk-25.0-x86_64-linux.tar.gz
tar xzf wasi-sdk-25.0-x86_64-linux.tar.gz
WASI_SDK=$PWD/wasi-sdk-25.0-x86_64-linux hooks/build.sh
```

Заголовки Hook API лежат в `hooks/hookapi/` (из `Xahau/xahaud`, ветка dev, каталог `hook/`). Результат:
`hooks/build/pool-hook-gate0.wasm` (гейт выкл — для testnet) и `pool-hook-gate1.wasm` (гейт вкл — mainnet позже).
Циклы с `GUARD`, без memset/memcpy; импортов только Hook API.

Проверки:

```
node 3d/test-pool-hook.mjs     # логика wasm с эмуляцией Hook API (оба варианта гейта)
node hooks/hook-smoke.mjs      # ЖИВОЙ testnet на одноразовых faucet-аккаунтах (пул игры не трогает)
```

`hook-smoke` 2026-10-27 ~22:58 (UTC+2): SetHook gate0 и gate1 — tesSUCCESS; gate0 принял билет от не-ворона;
gate1 отклонил билет не-ворона (`tecHOOK_REJECTED`), принял пополнение без тега, Invoke добавил ворона в state,
после чего билет ворона прошёл; выплата и возврат с пула с хуком через `submitPoolPayment` (комиссия `xahauFee`) — tesSUCCESS.

## Установка на пул игры (testnet)

```
node hooks/sethook.mjs            # план: wasm, namespace, гейт ON/OFF; ничего не шлёт
node hooks/sethook.mjs --submit   # SetHook с POOL_SEED, только XAHAU_NETWORK=testnet (21338)
node hooks/sync-ravens.mjs        # dry run реестра (нужен запущенный serve; --serve http://127.0.0.1:43123)
node hooks/sync-ravens.mjs --submit
```

`sethook.mjs` по умолчанию берёт `build/pool-hook-gate0.wasm`, отказывается ставить на testnet wasm с включённым гейтом
(узнаёт по импорту `state`) и не работает на mainnet. SetHook/Invoke кодируются по `server_definitions` сети
(`xahau/hook-tx.mjs`), т.к. xrpl.js не знает типов Xahau.

**Статус:** на пул игры (`POOL_ADDRESS`) SetHook **не отправлялся** — только на faucet-аккаунты в `hook-smoke`.
Возврат и выплата остаются серверными Payment (`desk.refundTicket` / `desk.payoutAll` + очередь `xahau/payout-queue.mjs`);
хук их пропускает. Evernode не используется. AppLoader — TODO.

## Хук минта кораблей (ship NFT)
Отдельный хук `ship-mint-hook.c` — Payment ровно AMOUNT XAH → Remit с URIToken `spacehunt:ship:v1:NNNN` плательщику.
Живёт на том же аккаунте, что AppLoader-страница (`rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp`, testnet). Подробно: `SHIP-MINT.md`.
