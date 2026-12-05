# Ship NFT mint hook — Space Hunt (Xahau testnet прототип, v2: случайная редкость, тираж 500, полная карточка в IPFS)

## Сосуществование AppLoader + хук / Coexistence
AppLoader (PWA-страница, ≤4096 байт) — **отдельный ledger-объект** аккаунта; хук — HookDefinition/Hooks аккаунта.
Друг другу не мешают (docs Xahau прямо предлагают «домашнюю страницу на аккаунте самого хука»).
HookOn = только Payment, поэтому `AccountSet(AppLoader)` хук не триггерит.
Проверено вживую: smoke ставит SetHook → AccountSet AppLoader → минты на одном faucet-аккаунте, и на
`rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp` (хук + страница https://pwa.exposed/rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp).

## v3 (2026-10-30): хук сам вешает мету + картинку (SetRemarks), без внешнего fulfill
- На оплату хук эмитит **два** tx: `SetRemarks` (schema + meta.0..3, все Flags=1, `image = ipfs://<CID>` полной карточки) и `Remit(MintURIToken)`,
  порядок эмита как у XahauCards `mint.c`. На testnet Remit применяется первым (idx 4), SetRemarks следом (idx 5) в том же леджере.
- Цепочка «хук срабатывает на свой эмитнутый Remit» **не работает**: эмитнутые tx не триггерят хук своего аккаунта (проверено, serial 9).
- Remarks — готовые tx по 20 обликам в `ship-remarks-blob.h` (генератор `gen-ship-remarks-blob.mjs` из `nft-ships/ipfs-cards-manifest.json`);
  хук только патчит serial (имя `#SSSS`, `onchain.uri`, Serial, `onchain.serial`; числа добиты пробелами — валидный JSON, длина фиксирована),
  ObjectID = `sha512h(0x0055 ‖ issuer ‖ URI)`, FLS/LLS/Fee/EmitDetails. Циклов нет — GuardCheck (≤65535 инстр., глубина ≤32) = 38 843.
  `JSON.parse(meta)` ≡ `shipMeta(uri)` из `ship-ipfs-meta.mjs` (сверка: `test-ship-remarks-build.c`, 220 случаев; генератор сам проверяет 180).
- Сбой SetRemarks не откатывает минт; страховка — `ship-mint-fulfill.mjs --pay=<hash> --submit` (или `--backfill`) вручную.
- HookOn = Payment; HookCanEmit = Remit + SetRemarks (`HOOK_ON_V3`/`HOOK_CAN_EMIT_V3` в `ship-mint-tx.mjs`).
- Проверка guard: `guard-checker` tequdev v0.1.1 (`/tmp/guard-checker build/ship-mint-hook.wasm`). Внутренних функций быть не должно (только `hook`).
- Smoke: `node hooks/ship-mint-hook-remarks-smoke.mjs` → `ship-mint-hook-remarks-smoke-results.json`.
- Деплой testnet (2026-10-31, перебаланс A, новые CID 6/9/14/15/20): SetHook `C7653CE37DA627F72A467A37B884051755875EE06024300F36424B52F3333B43`, HookHash `2B05CD017B676D8F08B308E5A82B47CB6977224E0F39DABCC38E13690D574466` (wasm 31 401 Б, NUM=500); smoke serial 12 pass. **SetHook без `--num 500` поставит NUM=20 (дефолт скрипта)!**
- **tfBurnable (2026-10-31, капитан t669u):** `MintURIToken.Flags = 0x1` → токен `Flags=1` (lsfBurnable): issuer-хук `rP21h…` может сжечь (`URITokenBurn` от issuer), владелец может всегда. Касается только минтов с serial 13+; #1–#12 — Flags=0. SetHook `40737011320F2FB4FE9242D59885B8C479ADFF0A123C721622251AE98C739E99`, HookHash `48FF7E5F105F8936B084A3000FAD21689CCF0E7090C1C7F444695AF3E3AD513E` (wasm sha256 `77cbceef…654b0`, NUM=500). Smoke: `ship-mint-hook-remarks-smoke.mjs` + `ship-mint-burnable-smoke.mjs <id> --burn`.
- Прошлый деплой testnet: SetHook `A2D13BA79411CA7F4C68CCCF89E2511EFCB5413AE9D24386A58F43A5940D70FC` (wasm 31 402 Б, NUM=500); smoke serial 10
  Payment `D3A9FECB…C1F649` → SetRemarks `C1AF7070…E8770B` (эмит хука) за 7 с, 5 remarks, sha256 картинки совпал.

## v4 URI (2026-10-31, капитан t679u + t680u): картинка в Xaman + только английская мета
**Почему:** Xaman/bithomp берут картинку из **URI** (тянут JSON), Remarks `xahau-nft-remark/v1` не рисуют; паспорт
`spacehunt:ship:v2:LLLL:SSSS` не скачивается → пусто. xahauwin рисует из Remarks (они остаются).
- **Новый URI минта:** `ipfs://<META_DIR_CID>/LLLL.json#SSSS`, напр.
  `ipfs://bafybeihnxbbvynuqk4uodmtl5xvrika63e3stzkjayswhuzyj6j5stjo3i/0017.json#0014` (81 Б, длина фиксирована).
  `LLLL.json` — XLS-35 JSON облика (20 файлов, Pinata), `#SSSS` — серийный во **fragment**: делает URI уникальным у issuer
  (URITokenID = sha512h(0x0055‖issuer‖URI)), а HTTP-клиент его не отправляет → гейтвей отдаёт `LLLL.json`.
  10 000 файлов «облик×серийный» на Pinata Free не лезут (лимит 500 файлов, `pin limit`), CAR-загрузка — только платно.
- **JSON (EN, ASCII-only):** `details.title` (= имя корабля), `details.previewUrl.thumbnail` (JPEG 432×576, папка thumbs),
  `regular`/`highres` (полная PNG-карточка), `details.publisher/group/attachments`, плюс XLS-24-поля `name`, `description`,
  `image: ipfs://<card CID>`, `image_url` (https), `attributes`, `collection`. Серийный в JSON не пишется (один файл на облик).
- **CID:** thumbs `bafybeiagptixyzje555v6aj5dyfqdxpfr2qn6rr6rou6jfxqbz7hrtzzaa`, meta dir `bafybeihnxbbvynuqk4uodmtl5xvrika63e3stzkjayswhuzyj6j5stjo3i`
  → `nft-ships/xls35-manifest.json`. Сборка/пин: `node nft-ships/build-xls35-meta.mjs --pin` (`pin-pinata-dir.mjs`, JWT из
  `/workspace/secrets/pinata-spacehunt.jwt`). Гейтвеи: свой Pinata и gateway.pinata.cloud → 200; ipfs.io/dweb.link → 429.
- **Хук:** новый опциональный параметр `SEP` (1..8 Б, по умолчанию `:`) — разделитель LLLL/SSSS; ставим `SEP = ".json#"`,
  `URI = ipfs://<META_DIR_CID>/`. Копия URI в pre для ObjectID теперь `SRT_URI_Q` слов u64 (было жёстко 27 Б).
  `SRT_URI_LEN = 81` (из `gen-ship-remarks-blob.mjs`), `final_len` должен совпадать, иначе хук минтит без Remarks.
  Блоб Remarks: границы частей не режут серию маркеров serial (генератор сдвигает границу).
- **Remarks (xahauwin) тоже EN:** из `shipMeta()` убран `name_ru`; `onchain.uri` = реальный ipfs-URI. Каталог `name_ru` хранит для RU-UI игры.
- **Деплой testnet 2026-10-31:** SetHook `56039AE2320BADFABDC659F6BA2D1D891E4724BAEE19DEC8972B869CBE4F23DD`,
  HookHash `3A265E66B2463EE1E7E87414B21CB2F19CD8674001C611C5B7AC69D9D59F0EA7` (wasm 31 959 Б, sha256 `d1ba9752…a838a`, GuardCheck 38 801),
  NUM=500, tfBurnable, CNT продолжился. Smoke serial 16: оплата `61C7D0D36FE0E138D6E21F9BAEA2B05273CAFC0792560AB11E5E8811096C9F6D` →
  `ipfs://…/0005.json#0016` Drift Manta, token `4B115B519D8A577E465703EADCEA7FCC0A6CA2E3FAB6FA95752D7D9CC9539616` (Flags=1),
  SetRemarks хука `F265A2E7686F18A02171C41BCE44AF37BD0F60F118E3D091B27C24B745516D68` (5 remarks), XLS-35 по гейтвею 200, thumb/card 200,
  test.xahauexplorer.com показывает «Drift Manta» + картинку (og:image = card CID).
- **Старые токены #1–#15** (паспорт `spacehunt:ship:…`) — URI неизменяем, в Xaman останутся без картинки (в xahauwin — с картинкой из Remarks,
  у #5+ с `name_ru` в Remarks: immutable). Перевыпуск возможен только сжечь+сминтить (#13–#15 Flags=1 сжигаемы issuer'ом; #1–#12 — только владельцем).
- **Игра:** `xahau/ship-nfts.mjs` `shipIdFromUri` принимает v1/v2-паспорт и v3 `ipfs://<cid>/LLLL.json#SSSS` (Issuer-фильтр как раньше).
- `Digest` (XLS-35 хеш JSON) не ставится — Remit MintURIToken его допускает, но это ещё одно поле в хуке; обозреватели лишь предупреждают.

## v5 (2026-10-31, капитан t681u + t682u): как XahauCards — паспорт-URI + https-картинка в Remarks
**Почему:** v4 (ipfs-URI) не помог — капитанский #0017 в Xaman без картинки. XahauCards в Xaman видны: URI = паспорт
`xahaucards://XC-01-…`, Remarks `xahau-nft-remark/v1` (schema + meta.N), `meta.image` = **https://…webp**. Xaman берёт картинку
из Remarks `image`, и только по https (`ipfs://` не рисует).
- **URI минта снова** `spacehunt:ship:v2:LLLL:SSSS` (параметр `URI=spacehunt:ship:v2:`, SEP не задан → `:`), `SRT_URI_LEN = 27`.
  v4 ipfs-режим остался в коде: `SHIP_URI_MODE=ipfs` для gen/sethook.
- **Remarks meta (EN, ASCII):** `image` = HTTPS JPEG-превью 432×576 (~70 KB, `<GATEWAY><thumbs_cid>/LLLL.jpg`), `image_url` = HTTPS полная PNG,
  `image_sha256` = sha256 полной PNG (то есть для `image_url`). `image_mime` убран.
- **Деплой testnet:** SetHook `A4635CD0848535BC389665FD8F953033725F61CEA6FEA3ECB64C07A6F49C84D1`, HookHash `655B7A54171DE10A984F9B31766BE8D68608DE4CB3201B4730DFA4CC8ABFB7D6`
  (wasm 31 557 Б, sha256 `7cf799b7…ba4e1328`, GuardCheck 37 751), NUM=500, tfBurnable. Smoke serial 18: `spacehunt:ship:v2:0005:0018` Drift Manta,
  token `E50AF9B0C056882FD408D02468F9C93A2CF67AA897A771AB96C3748B31685777`, SetRemarks хука `C169FC9F96F1266741128493B3953F72FB437FA4295A9B434D84F8D1526276B1`.
- **Старые токены:** #16–#17 — ipfs-URI v4 + `image: ipfs://`; #1–#15 — паспорт + `image: ipfs://`. Remarks immutable, URI неизменяем → фикс только для #18+.
  Переделать старые можно только сжечь+сминтить (без приказа капитана не жжём).

## Правила капитана (как у ворона) / Captain rules
1. Минт даёт **полную NFT**: URI-паспорт + Remarks (`xahau-nft-remark/v1`: мета + `image` = IPFS CID полной карточки). Пустой токен у игрока — баг.
2. **Картинку заранее никто не видит**: склада нет, непроданных NFT на issuer нет. Минт происходит только в момент оплаты.
3. **Редкость выпадает случайно**, а не по порядку: веса из `nft-ships/catalog.json` —
   common 40 / uncommon 28 / rare 18 / epic 10 / legendary 4; внутри редкости облик равновероятно из каталога.
4. Mainnet не трогаем без отдельного решения; testnet 21338 — прототип.

## Поведение / Behavior (`ship-mint-hook.c`, v2)
| Вход | Результат |
|---|---|
| Payment ровно `AMOUNT` drops XAH от другого аккаунта | emit **Remit** → плательщику, `MintURIToken.URI = URI + LLLL + ':' + SSSS [+EXT]`, `DestinationTag = SSSS`; state `CNT = SSSS` |
| неверная сумма / IOU | `rollback` → `tecHOOK_REJECTED` (деньги у игрока) |
| `CNT + 1 > NUM` (тираж исчерпан) | `rollback` |
| у плательщика `lsfDisallowIncomingRemit` | `rollback` |
| исходящий / self Payment | `accept` (вывод средств с аккаунта работает) |
| не Payment | хук не вызывается (HookOn) |

- `LLLL` — облик (catalog id). Сначала редкость: `r1 = u32(rnd[0..4]) mod Σ весов` (только редкости, где есть облики),
  затем облик: `u32(rnd[4..8]) mod (число обликов этой редкости)`, в порядке id.
- `rnd = sha512h(ledger_nonce(32) ‖ otxn_id(32) ‖ serial BE32)`. `dice` не используется (в Xahau его нет).
- `SSSS` — серийный номер = CNT+1, ширина max(цифр NUM, 4). Он делает URI уникальным у issuer
  (повтор URI у того же issuer = `tecDUPLICATE`, поэтому `v1:LLLL` не годится для случайных дропов одного облика).
- `HookOn` = `FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBFFFFE` (Payment)
- `HookCanEmit` = `FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF7FFFFFFFFFFFFFFFFFBFFFFF` (только Remit, tt 95)
- Namespace = sha256(`space-hunt-ship-mint`) = `0C3C7E114BDCF5ED70A6D869207332383E3D59FF26C1539B577DE29D45F7B9F0`
  (тот же, что у v1 → CNT продолжился: v1 сминтил 0001…0004, v2 начал с серийного 0005).

### Случайность на mainnet / RNG plan
Testnet: `ledger_nonce ‖ otxn_id ‖ serial`. Риск: игрок может перебирать поля своей tx (otxn_id) и, зная хеш
последнего леджера, частично предсказывать результат; валидаторы теоретически влияют на ledger_nonce.
Для 10 XAH дропа на testnet приемлемо. Для mainnet варианты (по возрастанию стойкости):
(a) оставить как есть + ограничение «1 минт на аккаунт за N леджеров»; (b) **commit-reveal в 2 леджера**:
оплата фиксирует номер, Remit эмитится на следующем триггере с `ledger_nonce` уже будущего леджера (игрок не знает его
при подписи); (c) внешний VRF/оракул. Рекомендация для mainnet — (b).

## Параметры установки / Install params
| Имя | Формат | PWA-кошелёк |
|---|---|---|
| `AMOUNT` | uint64 BE, drops | 10 XAH = `0000000000989680` |
| `URI` | ASCII | **v4:** `ipfs://<META_DIR_CID>/` (было `spacehunt:ship:v2:`) |
| `NUM` | uint32 BE (тираж серийных) | **500 = `000001F4`** (с 2026-10-28; было 20) |
| `RAR` | L байт: редкость облика id=i+1 (0 common … 4 legendary) | из catalog.json: `12101302412023400203` (20 обликов) |
| `WGT` | 5 байт: веса редкостей | `28 1C 12 0A 04` = 40/28/18/10/4 |
| `EXT` | ASCII 0..16, **опционально** | не задан |
| `SEP` | ASCII 1..8, **опционально** (нет → `:`) | **v4:** `.json#` |

`RAR`/`WGT` собирает `rarityParams()` в `ship-mint-tx.mjs` из каталога — после правки каталога переустановить хук.

## URI-паспорт и привязка в игре / URI scheme
- v2 (текущий): `spacehunt:ship:v2:LLLL:SSSS`, напр. `spacehunt:ship:v2:0017:0005` = облик #17 Moon Barnacle, серийный 5.
- v1 (legacy, 0001…0004 этого прототипа): `spacehunt:ship:v1:LLLL`.
- Игра: `xahau/ship-nfts.mjs` → `shipIdFromUri` принимает оба формата и возвращает LLLL (облик).
**Игра должна проверять `Issuer` = аккаунт хука** — URI может сминтить кто угодно.
На testnet issuer = `rP21hVfFogyNJeAd72oxXeoiEAjT3HLCxp`. `ship-nfts.mjs` фильтрует Issuer (env `SHIP_ISSUER`, по умолчанию этот адрес) — решение капитана 2026-10-30: ворон → вход в игру, NFT корабля от хука → выбор корпуса.

## Картинка NFT (история: on-ledger WebP, до 2026-10-28) / Why Xaman & explorers show a blank NFT
Хук минтит через `Remit.MintURIToken` **только URI-паспорт** (`spacehunt:ship:v1:NNNN` / `v2:LLLL:SSSS`) и **0 Remarks**.
Xaman и обозреватели (test.xahauexplorer.com, xrplwin) рисуют картинку из Remarks по стандарту
`xahau-nft-remark/v1` (`schema` + `meta.N` + `img.N` WebP-части) — у ручных минтов они были, у хук-минтов нет → пусто.
Хук не может положить ~7 KB картинки в один emit (лимит emit-буфера), а `SetRemarks` подписывает только issuer.

**Fix = issuer делает `SetRemarks` (xahau-nft-remark/v1) на уже сминченный токен.** Issuer может ставить Remarks
и после того, как токен ушёл игроку (Owner ≠ Issuer). URI не меняется. Remarks ставятся с Flags=1 (immutable).
```bash
node hooks/attach-ship-remarks.mjs --token=<URITokenID> --package=nft-ships/mint/NN-<name>-framed \
     --wallet=/workspace/secrets/xahau-testnet-spacehunt-pwa-wallet.json [--dry]
```
Скрипт не минтит: проверяет `Issuer` = кошелёк и `URI` на леджере = `package.json.uri`, досылает недостающие
remarks (батч ≤32, fee по размеру tx), затем ledger_entry → пересобирает WebP и сверяет sha256.
Результаты: `hooks/attach-results/<v1-LLLL|v2-LLLL-SSSS>-attach-result.json` (+ `-reconstructed.webp`, `-ledger-entry.json`).

Testnet 2026-10-28, v1-токены (31 remark, all immutable, sha256_match=true, fee 9212 drops ≈ 0.0092 XAH за tx):
| Ship | URITokenID | SetRemarks tx |
|---|---|---|
| 0001 Bonewing | `62ABC249592C0309D6713EBB78BC205C42168AC057A2B00D945DFC02042F1A5F` | `4E180386ED7F535FE4F24D31822CD06E9084183068705BE1A001906AEE53B986` |
| 0002 Raven Needle | `F8D541102BFD74E665F9CC5D389D2BB129EABE380DC7C6EBD5BF050F5C39DBC7` | `CAEA37D3C1EE7CFE54205A6B4BC6043A5DBE71FD5F3107A946615E7C1968910E` |
| 0003 Scarab (капитан) | `A5C62C37B6D1700786E59D28602A729AA996AB2E227077754033B7CEC17560F5` | `6B5502BB869CC249BF988830A33D5AA4B7F9E9CEBCEDA744C499A8273A6B4B34` |
| 0004 Twinfin (smoke v1 fulfill) | `99B45BF4F8A879FB9E95176D353653AEDD4AB948423B1755117EBDEE5086E1D6` | `08818BD7EFE252F509146A7702E25B4A7DD6DA5FDB993D98BC8124C89513B6AC` |

v2 smoke (`hooks/ship-mint-fulfill-smoke-v2-results.json`): SetHook v2 `39D6D99F693D93EFF13B7E6C9B75C5F064CB3ED2CE2E28DA862511906D4F483F`,
оплата `5871B7FDE83A82E4A778B585A21CE30C501D7E1C88DD9AE7409E421568CAC1C7` → `spacehunt:ship:v2:0017:0005` (Moon Barnacle, common),
token `FBD649239DA33E7EB03E529ADC4FBD87B1C9F37B994AC3E9542723BB0EBF2F59`, SetRemarks `38F4398CBF4120B5A543BBC9E65A81109D0080C3656180BB5F4BCF159B695D8B`,
32 remarks, sha256_match=true, 9 с. Faucet-проверка v2 (до PWA): 3 дропа → облики 10, 10, 12; неверная сумма отклонена.

### Правило капитана / Captain rule: игрок получает полную NFT
Минт должен давать **URI-паспорт + Remarks с картинкой**, игрок не должен оставаться с пустым токеном.
**Склада нет**: заранее минтить 0004…0020 на issuer нельзя — непроданные NFT были бы публично видны на аккаунте
(вариант «pre-mint + Remit URITokenIDs» отменён, черновики в `hooks/_superseded/`). Хук остаётся `Remit.MintURIToken`.

Путь доставки / Delivery path:
1. Игрок платит ровно 10 XAH → хук emit `Remit(MintURIToken spacehunt:ship:v2:LLLL:SSSS)` (облик случайный) → токен у игрока (ещё без Remarks).
2. Сразу после валидации Remit issuer-сервис `hooks/ship-mint-fulfill.mjs` берёт id из meta (CreatedNode URIToken),
   облик LLLL из URI, пакет `nft-ships/mint/LL-*-framed/package.json` и запускает `attach-ship-remarks.mjs`
   (1 SetRemarks). Для v2 картинка (img.*) из пакета без изменений, а `meta` пересобирается: имя `… · #SSSS`,
   атрибут Serial, `onchain.uri` = реальный URI. Итого 32 remarks (= лимит Xahau, запаса нет).
3. Картинка видна в Xaman/обозревателе через ~1–2 леджера (smoke: 9–13 с от оплаты).
```bash
node hooks/ship-mint-fulfill.mjs --watch --submit                 # сервис: слушать новые минты и сразу ставить Remarks
node hooks/ship-mint-fulfill.mjs --pay=<PaymentTxHash> --submit   # доставить конкретный минт
node hooks/ship-mint-fulfill.mjs --backfill [--submit]            # догнать прошлые минты без картинки (без --submit — план)
node hooks/ship-mint-fulfill-smoke.mjs                            # живой smoke: faucet-покупатель → оплата → fulfill → проверка
```
Токены с Remarks пропускаются (идемпотентно). Если сервис лежал — `--backfill --submit` всё догоняет.
Для mainnet: issuer-ключ онлайн у сервиса (отдельный сервер / хранение ключа), `--watch` под supervisor'ом.

## Роялти / Royalties (2026-10-29)
**On-ledger роялти на Xahau URIToken невозможно** — проверено по исходникам xahaud (`dev`, `include/xrpl/protocol/detail/*.macro`,
`src/libxrpl/protocol/InnerObjectFormats.cpp`):
- inner object `MintURIToken` (Remit) = только `URI` (req), `Digest`, `Flags`; `ttURITOKEN_MINT` = `URI`, `Digest`, `Amount`, `Destination`;
- ledger-объект `ltURI_TOKEN` = Owner, OwnerNode, Issuer, URI, Digest, Amount, Destination — **поля TransferFee нет**
  (`sfTransferFee` есть только у legacy NFToken/AMM; в hookapi.h он лишь как код поля);
- `WaiveTransferFee::No` в `URIToken.cpp`/`Remit.cpp` — это TransferRate эмитента IOU для суммы покупки, не роялти NFT;
- чужой `URITokenBuy`/`URITokenCreateSellOffer` не затрагивает issuer, поэтому и хук issuer'а не может взять долю.
Добавить `TransferFee` в Remit-blob хука = неизвестное поле в шаблоне inner object → Remit отклоняется → минт ломается. Не делали.

**XahauCards:** живой URIToken (issuer rCardMi9…) — `Flags:0`, без TransferFee; ToS/whitepaper — 0% роялти на вторичке.

**Space Hunt:** роялти **сняты** (капитан 2026-10-29) — как XahauCards, в мете процента нет.
- Генерация: `hooks/ship-ipfs-meta.mjs` → `ROYALTY_BPS` по умолчанию **0** (поля не пишутся); env `SHIP_ROYALTY_BPS` / `SHIP_ROYALTY_RECIPIENT` только если снова включат.
- Мета выросла ~837 → ~920 B, remarks по-прежнему 5 шт (schema + 4 meta).
- Хук (`ship-mint-hook.c`) и SetHook **не менялись**. Действует только для новых минтов после деплоя fulfill;
  уже сминченные токены сохраняют старую мету (remarks immutable, Flags=1).
- Вторичный рынок Xahau (URITokenBuy/Sell) роялти не платит — только маркетплейс по своему желанию.

## IPFS-схема картинки (как XahauCards) / IPFS art scheme — текущая с 2026-10-28
Почему: on-ledger WebP 240×320 (~6.7 KB, 27 `img.*`-частей, 32 remarks = потолок) режет рамку и текст. Полные карточки
`nft-ships/cards/nft-card-NN-*.png` (864×1152, 1.0–1.7 MB) в Remarks не влезают. XahauCards (`XRPLWin/xahaucards-hooks`,
`src/mint.c`) кладёт в Remarks только маленькую JSON-мету (`schema` + `meta.N`), картинка — URL в `image`. У нас `image` = IPFS.

**Remarks нового минта (5 шт., все Flags=1 immutable, 1 SetRemarks ≈ 0.001–0.002 XAH):**
- `schema` = `{"std":"xahau-nft-remark/v1","meta":{"parts":N}}` (без `img` — частей картинки нет)
- `meta.0..N-1` = JSON ≤249 B на часть: `s:"spacehunt.ship/v2"`, `name:"<Ship> #SSSS"`, `name_ru`, `description`,
  `image:"ipfs://<CIDv1>"`, `image_url:"https://ipfs.io/ipfs/<CID>"` (запасной https), `image_sha256`, `image_mime:"image/png"`,
  `attributes` (Ship ID, Rarity, Role, Armor, Weapon, Speed, Shot, Serial),
  `onchain:{uri,look,serial}`.
  Генерация: `hooks/ship-ipfs-meta.mjs` (`shipMeta` / `shipRemarks`).

**Пин / CID process:**
```bash
IPFS_PATH=/workspace/ipfs/repo node nft-ships/build-ipfs-manifest.mjs   # ipfs add --cid-version=1 --pin каждой карточки + папки
```
→ `nft-ships/ipfs-cards-manifest.json`: look → name, rarity, статы, CID, sha256, bytes, gateway-URL; `dir_cid` = папка всех 20.
CID детерминирован (CIDv1, raw-leaves по умолчанию Kubo 0.43, chunk 256 KiB): тот же файл → тот же CID на любом пин-сервисе.
После перерисовки карточки — пересобрать манифест (CID изменится; уже сминченные токены сохранят старый CID — remarks immutable).
Папка (dir_cid): `bafybeibsigzn5raxln3nl7r7gift6wujn44ni6u532pd2kciahfhiyazya`.

**Fulfill по-прежнему обязателен:** хук эмитит только `Remit(MintURIToken)`; remarks ставит issuer
(`ship-mint-fulfill.mjs --watch --submit` → `attach-ship-remarks.mjs` в IPFS-режиме по умолчанию).
Мета теперь маленькая (~820 B), так что в будущем её можно эмитить из хука вторым `SetRemarks` прямо как XahauCards
(HookCanEmit + tt SetRemarks, таблица CID в state/params) — тогда внешний сервис не нужен. Пока не сделано.
Старый режим: `--legacy-webp` у fulfill / `--package=` у attach. Токены 0001–0005 остаются с on-ledger WebP (история, не трогаем).

**Tradeoffs vs on-ledger WebP:**
| | on-ledger WebP (было) | IPFS (сейчас) |
|---|---|---|
| Качество | 240×320, сжато, текст рамки нечитаем | полная карточка 864×1152 PNG |
| Живучесть | навсегда в леджере | пока хоть один узел пинит CID |
| Целостность | sha256 в schema | CID = хеш контента + `image_sha256` в мете |
| Стоимость/remarks | 32 remarks, ~0.009 XAH | 5 remarks, дёшево, запас под лимит |
| Отображение | Xaman/обозреватели из remarks | зависит от IPFS-гейтвея кошелька |

**Риски / доступность (2026-10-28):** пин только на box-Kubo (`/workspace/ipfs`, NAT, relay-only, box спит).
Провайдер-записи в DHT опубликованы (delegated-ipfs.dev видит провайдера), локальный гейтвей отдаёт 200 + sha256 совпадает,
но публичные гейтвеи файл **не отдают**: ipfs.io/dweb.link 429 (они закрываются), filebase 504/таймаут, pinata таймаут.
→ Превью в Xaman/обозревателях появится, когда CID запинят на публичном сервисе (Pinata/Filebase/4EVERLAND — нужен
API-ключ капитана, хранить в Vault) или на Evernode-хосте с публичным IPv4:4001. CID при этом менять не нужно.

Smoke IPFS 2026-10-28 (`hooks/ship-mint-fulfill-smoke-ipfs-results.json`): SetHook NUM=500
`BFFE7A90BE6D6043A992F2DA71D8C7A1F19BA2B8E13AC4A36861BDDE1AE76187` (HookHash `1C31AE6A…D911AC` тот же, NUM — override на Hook),
оплата `BE8625A0F47EF6305A43D27D855DBF865001659038265C2298EEEBD0BA8EF2FE` → `spacehunt:ship:v2:0006:0006` Odin Spike (epic),
token `ABBF372961E276C4DAE206CB8EC339C557D1F4C0AEDB5D8DEB38B3EA99F53808`, SetRemarks `35E36B4540D6F0EB4E956E621FB7DDC587F648AAE743BA3F9F02A47A7141E575`,
5 remarks, image `ipfs://bafybeia5rmrv75dgnn7k25uek2mv7vddqo3j7vyvako3lmt3qih5rhct4m`, sha256_match=true, 10 с.
AppLoader с текстом про IPFS/500: `CD68F63AE1C9E4B1912F78B9F1A7FCA17995ED006B10DCCFBDB86515EE9AE112` (4032 B).

## Сборка и тесты / Build & test
```bash
WASI_SDK=/tmp/wasi-sdk-25.0-x86_64-linux hooks/build-ship-mint.sh     # → hooks/build/ship-mint-hook.wasm
node hooks/sethook-ship-mint.mjs                                      # план (ничего не шлёт)
node hooks/sethook-ship-mint.mjs --submit [--wallet …] [--amount 10] [--num 500] [--ext .json]
node hooks/ship-mint-v2-faucet-check.mjs  # v2: faucet-аккаунт, SetHook NUM=20, неверная сумма + 3 случайных дропа
node hooks/ship-mint-fulfill-smoke.mjs    # v2 на PWA: оплата → случайный облик → SetRemarks → проверка sha256
node hooks/ship-mint-smoke.mjs          # (legacy v1) smoke на одноразовых faucet-аккаунтах (NUM=2: wrong amount, 0001, 0002, sold out, outgoing, AppLoader)
node hooks/ship-mint-smoke.mjs --pwa    # + установка на PWA-кошелёк (если хука нет) и 2 минта faucet-покупателями
node pwa/publish.mjs /workspace/secrets/xahau-testnet-spacehunt-pwa-wallet.json pwa/spacehunt-loader.html --submit
```
Скрипты только testnet 21338; кошелёк капитана и mainnet — отказ; сиды не печатаются.
Результаты прогона 2026-10-28: `hooks/ship-mint-results.json` (v1), `hooks/ship-mint-fulfill-smoke-v2-results.json` (v2).
v1-исходник хука: `hooks/build/ship-mint-hook.mintv1.c.bak` / `.mintv1.wasm`.
