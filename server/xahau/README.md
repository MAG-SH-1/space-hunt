# Билеты testnet (Lexx / капитан)

Xahau **testnet**, network id **21338**, RPC `https://xahau-test.net`. Игровые ◉ и test XAH совпадают по числу: билет по умолчанию **10 XAH** = `10000000` drops. Выгруженный баланс ◉N выплачивается как N × (drops билета / цена). `TICKET_DROPS` меняет только сумму в леджере.

Подпись билета — Xaman SignRequest на один пул (`POOL_ADDRESS`). В ответ приходят одна и та же ссылка, deep link `xumm://xumm.app/sign/<uuid>` и QR `refs.qr_png`. Сервер опрашивает payload и проверяет Payment на testnet RPC: validated, сумма, пул, Account и `DestinationTag = destinationTag(kind, сессия, адрес)`. **Мемо нет** ни в билете, ни в возврате, ни в выплате. Игровой вход использует **открытый** билет (тег от адреса `*`): ворон = аккаунт, подписавший Payment; аккаунт без ворона на карте — возврат и отказ «У этого аккаунта нет ворона — вход запрещён». Отклонил/истёк в Xaman — «Оплатить снова» создаёт новый payload.

Возврат и выплата — **Payment с пула** (`POOL_SEED`, комиссия `xahauFee`, очередь `data/pending-payouts.json`). **Адрес выплаты и возврата = Account платежа-билета** (плательщик из леджера, `desk.payerOf`); строку выплаты без оплаченного билета live-касса не платит. Хук пула (`hooks/README.md`) эти исходящие Payment пропускает; его гейт воронов выключен до mainnet. Evernode нет. Загрузка клиента из аккаунта (AppLoader) — **TODO**, не в этом шаге.

Возврат: ушёл из лобби или проверки до старта; оплата подтвердилась, когда охота уже идёт. Нет возврата, если билет уже допущен (`beginHunt`) и охотник вышел посреди охоты.

**Вход через Xaman (SignIn).** С живыми билетами страница `3d/` после загрузки сначала показывает окно `#authBox`: QR + «Открыть в Xaman» на SignIn-payload (`TransactionType: SignIn`, `submit: false` — ничего не списывает). Сервер: `POST /api/xaman-auth` → `{ uuid, web, qr, deeplink }`, `GET /api/xaman-auth?uuid=` → `signed` + `address` + `hasRaven` (та же карта, что у кассы: мир идущей комнаты, иначе starmap), `GET /api/raven-check?address=r…` → `{ hasRaven }`. После подписи — главное меню, ворон = подписант. **Нет ворона** — «Игрок» и «Войти игроком и оплатить билет» погашены (disabled, без подсветки), «Оплатить снова» / билет на следующую не создают запрос; доступен только наблюдатель. Отказ/истёк — «Войти снова», меню не открывается. Без живых билетов (`/api/xaman-auth` → `live:false`) — меню сразу, как раньше. Обходы для тестов: `?start=1` (берёт прошлый вход `hunt.auth`), `?menu=0`, `?solo=1`. Серверный возврат «нет ворона» остаётся страховкой.

`SKIP_LOBBY=1` и тесты без `LIVE_TICKETS` остаются заглушкой: охотник сразу, Xaman не нужен.

## Lexx (box) — тесты без секретов

```
cd pwa-space-hunt
npm install
node 3d/test-xahau-tickets.mjs
node 3d/test-xaman-auth.mjs
PW=/tmp/pw/node_modules/playwright-core node 3d/test-auth-e2e.mjs   # браузер: SignIn → меню, гашение билета
node 3d/test-raven-stats.mjs
node 3d/test-payout-queue.mjs
node 3d/test-pool-hook.mjs
node 3d/test-session-rules.mjs
node 3d/test-session-wipe.mjs
node 3d/test-cosmic-bank.mjs
node 3d/test-cosmos.js
node 3d/test-hunt-ws.mjs
node xahau/live-smoke.mjs
```

Последняя команда без `.env` печатает `SKIP` и выходит 0. Секреты в репозиторий не класть.

## Капитан (mag PC) — игра с Xaman

1. В Xaman включи сеть **Xahau Testnet** (не mainnet). Аккаунт ворона и аккаунт пула пополни test XAH краном testnet.
2. На https://apps.xumm.dev заведи приложение и возьми API key + secret.
3. В каталоге `pwa-space-hunt`:

```
cp .env.example .env
```

Заполни `XUMM_API_KEY`, `XUMM_API_SECRET`, `POOL_ADDRESS`, `POOL_SEED`. Поставь `LIVE_TICKETS=1`. Файл `.env` не коммить.

4. Проверка сети и что Xaman отдаёт payload (игрок может отклонить запрос):

```
node xahau/live-smoke.mjs
```

Платёж в 1 drop с пула — только осознанно: `SMOKE_PAY=1 SMOKE_TO=r... node xahau/live-smoke.mjs`.

5. Сервер на машине, телефон в той же сети:

```
HOST=0.0.0.0 OFFLINE=1 LIVE_TICKETS=1 node serve.mjs 43123
```

`OFFLINE=1` — карта из фикстуры, без odinseyes. Открой `http://<ip-mag>:43123/3d/` (Ctrl+F5) — сначала вход Xaman (SignIn), потом меню. Ворон в игре и аккаунт в Xaman — **один r-адрес**. Кнопка «Оплатить билет» показывает QR и ссылку. После `tesSUCCESS` роль становится `pending`, на старте охоты — охотник.

Часы лобби 90 с + проверка 20 с. Чтобы не ждать, но всё равно требовать билет: `SKIP_LOBBY=1` вместе с `LIVE_TICKETS=1`.

Книга starmap по-прежнему с mainnet (`XAHAU_LEDGER_RPC`, по умолчанию `https://xahau.network`), чтобы testnet RPC не подменял сид карты.

## Хук

Сборка, проверка и установка — `hooks/README.md`. `node hooks/sethook.mjs` печатает план и ничего не шлёт; `--submit` ставит `hooks/build/pool-hook-gate0.wasm` (гейт воронов ВЫКЛ) только на testnet. На пул игры пока не ставился.
