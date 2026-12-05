// Space Hunt — хук минта кораблей (ship NFT = URIToken) на Xahau.
// Основа: Ekiserrepe/auto_nft_factory_xahau (Remit + MintURIToken), переработано под Space Hunt.
//
// Ставится на ТОТ ЖЕ аккаунт, где лежит AppLoader (PWA-страница) — AppLoader отдельный ledger-объект,
// хук его не трогает, а AccountSet(AppLoader) хук не триггерит (HookOn = только Payment).
//
// v2 (правила как у ворона): случайная редкость, картинку до минта никто не видит (склада нет).
// Поведение:
//   входящий Payment ровно AMOUNT drops XAH → emit Remit(Destination = плательщик,
//       MintURIToken.URI = URI + LLLL + SEP + SSSS [+ EXT])   SEP по умолчанию ':' (legacy spacehunt:ship:v2:0009:0005)
//       v3 (2026-10-31, капитан t679u — картинка в Xaman): URI = ipfs://<metaDirCID>/ + LLLL + SEP '.json#' + SSSS
//       → ipfs://…/0017.json#0014: Xaman/bithomp тянут XLS-35 JSON по URI, #SSSS (fragment) держит URI уникальным.
//   LLLL = облик корабля (catalog id 1..L), выпадает случайно: редкость по весам WGT, облик — равновероятно в редкости
//   SSSS = порядковый серийный номер (уникальность URI у issuer), ширина = max(цифр NUM, 4)
//   энтропия = sha512h(ledger_nonce ‖ otxn_id ‖ serial) — без dice (dice в Xahau нет); mainnet-план в SHIP-MINT.md
//   картинку (Remarks xahau-nft-remark/v1, IPFS-мета) ставит САМ хук (v3, капитан 2026-10-30): когда эмитнутый Remit
//       исполняется, хук срабатывает на свой исходящий Remit и эмитит SetRemarks на уже известный URITokenID
//       (= sha512h(0x0055 ‖ issuer ‖ URI)). SetRemarks попадает в следующий леджер → токен к тому моменту есть.
//       Remarks = ship-remarks-blob.h (gen-ship-remarks-blob.mjs; JSON ≡ hooks/ship-ipfs-meta.mjs shipMeta, serial-числа добиты пробелами). Внешний fulfill — только страховка/backfill.
//   state CNT (uint32 BE) = последний сминченный номер; при next > NUM → rollback (платёж отклонён, деньги у игрока)
//   MintURIToken.Flags = tfBurnable (0x1, с 2026-10-31 t669u): issuer (хук) может сжечь; владелец может всегда.
//   неверная сумма / IOU / DisallowIncomingRemit у отправителя → rollback
//   исходящие / self платежи → accept (хук не мешает выводу средств с аккаунта)
// Никакого RNG: номер последовательный, игра связывает URI spacehunt:ship:v1:NNNN → корабль #N.
// Параметры: AMOUNT (8 байт BE, drops), URI (ASCII база), NUM (4 байта BE, тираж), EXT (опц., 0..16 байт), SEP (опц., 1..8 байт, дефолт ':'),
//   RAR (L байт: редкость облика i+1, 0=common..4=legendary), WGT (5 байт: веса редкостей, напр. 40 28 18 10 4).
#define MAX_LOOKS 64
#include "hookapi.h"
#define SRT_INLINE inline __attribute__((always_inline))
#include "ship-remarks-build.h"

#define lsfDisallowIncomingRemit 0x80000000UL
#define MAX_URI_LEN       200
#define MAX_FINAL_URI_LEN 240
#define MAX_EXT_LEN       16
#define MAX_SEP_LEN       8
#define MIN_WIDTH         4      // URI всегда минимум 4 цифры: spacehunt:ship:v1:0001

#define ACCOUNT_TO_BUF(buf_raw, i)\
{\
    unsigned char* buf = (unsigned char*)buf_raw;\
    *(uint64_t*)(buf + 0) = *(uint64_t*)(i +  0);\
    *(uint64_t*)(buf + 8) = *(uint64_t*)(i +  8);\
    *(uint32_t*)(buf + 16) = *(uint32_t*)(i + 16);\
}

// Remit-скелет. В отличие от фабрики DestinationTag есть всегда (= номер корабля), без плейсхолдера 0x99.
uint8_t txn[MAX_FINAL_URI_LEN + 260] =
{
/*   3,   0 */ 0x12U, 0x00U, 0x5FU,                         // TransactionType = Remit (95)
/*   5,   3 */ 0x22U, 0x80U, 0x00U, 0x00U, 0x00U,           // Flags = tfFullyCanonicalSig
/*   5,   8 */ 0x24U, 0x00U, 0x00U, 0x00U, 0x00U,           // Sequence = 0
/*   5,  13 */ 0x2EU, 0x00U, 0x00U, 0x00U, 0x00U,           // DestinationTag = номер корабля
/*   6,  18 */ 0x20U, 0x1AU, 0x00U, 0x00U, 0x00U, 0x00U,    // FirstLedgerSequence
/*   6,  24 */ 0x20U, 0x1BU, 0x00U, 0x00U, 0x00U, 0x00U,    // LastLedgerSequence
/*   9,  30 */ 0x68U, 0x40U, 0,0,0,0,0,0,0,                // Fee
/*  35,  39 */ 0x73U, 0x21U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
/*  22,  74 */ 0x81U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   // Account = хук
/*  22,  96 */ 0x83U, 0x14U, 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,   // Destination = плательщик
/* 116, 118 */ 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
               0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
               0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,  // EmitDetails
/*   2, 234 */ 0xE0U, 0x5CU,                                // MintURIToken {
/*   5, 236 */ 0x22U, 0x00U, 0x00U, 0x00U, 0x01U,           //   Flags = tfBurnable (issuer может сжечь; капитан t669u)
/*   1, 241 */ 0x75U,                                       //   URI
/* 242 */      0xE1U                                        // len + uri + 0xE1 пишутся ниже
};
#define BYTES_LEN 243U
#define DTAG_OUT  (txn + 14U)
#define FLS_OUT   (txn + 20U)
#define LLS_OUT   (txn + 26U)
#define FEE_OUT   (txn + 31U)
#define HOOK_ACC  (txn + 76U)
#define OTX_ACC   (txn + 98U)
#define EMIT_OUT  (txn + 118U)
#define URI_OUT   (txn + 242U)

// v3: pre = 0x0055 ‖ issuer ‖ URI для URITokenID
#define SRT_URI_Q ((SRT_URI_LEN + 7) / 8)   // URI в pre копируется словами u64
static uint8_t pre[2 + 20 + 8 * SRT_URI_Q];

static uint32_t be32(const uint8_t *b)
{
    return ((uint32_t)b[0] << 24) | ((uint32_t)b[1] << 16) | ((uint32_t)b[2] << 8) | (uint32_t)b[3];
}

// v3: свой исходящий (эмитнутый) Remit → эмит SetRemarks с метой. Отдельная функция: глубина блоков ≤32 (GuardCheck).

int64_t hook(uint32_t reserved)
{
    _g(1, 1);

    uint8_t hook_acc[20];
    if (hook_account(hook_acc, 20) != 20)
        rollback(SBUF("SHIP :: hook_account failed"), __LINE__);

    int64_t tt = otxn_type();
    if (tt != 0)
        accept(SBUF("SHIP :: not a Payment, pass"), __LINE__);

    uint8_t otx_acc[20];
    if (otxn_field(otx_acc, 20, sfAccount) != 20)
        rollback(SBUF("SHIP :: sfAccount read failed"), __LINE__);

    int equal = 0;
    BUFFER_EQUAL(equal, hook_acc, otx_acc, 20);
    if (equal)
        accept(SBUF("SHIP :: outgoing/self Payment, pass"), __LINE__);

    // Отправитель должен уметь принять Remit
    {
        uint8_t kl[34];
        if (util_keylet(SBUF(kl), KEYLET_ACCOUNT, otx_acc, 20, 0, 0, 0, 0) != 34)
            rollback(SBUF("SHIP :: account keylet failed"), __LINE__);
        int64_t s = slot_set(SBUF(kl), 1);
        if (s < 0)
            rollback(SBUF("SHIP :: sender account root not found"), __LINE__);
        if (slot_subfield(s, sfFlags, 2) < 0)
            rollback(SBUF("SHIP :: sender flags missing"), __LINE__);
        uint8_t fb[4];
        if (slot(SBUF(fb), 2) != 4)
            rollback(SBUF("SHIP :: sender flags read failed"), __LINE__);
        if (be32(fb) & lsfDisallowIncomingRemit)
            rollback(SBUF("SHIP :: sender has DisallowIncomingRemit"), __LINE__);
    }

    // AMOUNT
    uint8_t amt_key[] = {'A','M','O','U','N','T'};
    uint8_t ab[8];
    if (hook_param(SBUF(ab), SBUF(amt_key)) != 8)
        rollback(SBUF("SHIP :: param AMOUNT missing"), __LINE__);
    int64_t required = (int64_t)(((uint64_t)be32(ab) << 32) | (uint64_t)be32(ab + 4));

    uint8_t amount_buf[8];
    if (otxn_field(SBUF(amount_buf), sfAmount) != 8)
        rollback(SBUF("SHIP :: only native XAH accepted"), __LINE__);
    int64_t incoming = AMOUNT_TO_DROPS(amount_buf);
    if (incoming != required)
        rollback(SBUF("SHIP :: wrong amount"), __LINE__);

    // NUM
    uint8_t num_key[] = {'N','U','M'};
    uint8_t nb[4];
    if (hook_param(SBUF(nb), SBUF(num_key)) != 4)
        rollback(SBUF("SHIP :: param NUM missing"), __LINE__);
    uint32_t max_n = be32(nb);

    // EXT (опционально; отсутствует или пусто → без расширения)
    uint8_t ext_key[] = {'E','X','T'};
    uint8_t ext[MAX_EXT_LEN];
    int64_t ext_len = hook_param(SBUF(ext), SBUF(ext_key));
    if (ext_len < 0) ext_len = 0;
    if (ext_len > MAX_EXT_LEN)
        rollback(SBUF("SHIP :: EXT too long"), __LINE__);

    // SEP (опционально; нет → ':' как у legacy-паспорта)
    uint8_t sep_key[] = {'S','E','P'};
    uint8_t sep[MAX_SEP_LEN];
    int64_t sep_len = hook_param(SBUF(sep), SBUF(sep_key));
    if (sep_len <= 0) { sep[0] = ':'; sep_len = 1; }
    if (sep_len > MAX_SEP_LEN)
        rollback(SBUF("SHIP :: SEP too long"), __LINE__);

    // CNT
    uint8_t cnt_key[] = {'C','N','T'};
    uint8_t cb[4] = {0,0,0,0};
    uint32_t cur = 0;
    if (state(SBUF(cb), SBUF(cnt_key)) == 4)
        cur = be32(cb);
    uint32_t next = cur + 1;
    if (next > max_n)
        rollback(SBUF("SHIP :: sold out (NUM reached)"), __LINE__);

    // URI
    uint8_t uri_key[] = {'U','R','I'};
    uint8_t base[MAX_URI_LEN];
    int64_t base_len = hook_param(SBUF(base), SBUF(uri_key));
    if (base_len <= 0)
        rollback(SBUF("SHIP :: param URI missing"), __LINE__);

    // ширина = max(цифр в NUM, 4)
    int width = 0;
    {
        uint32_t t = max_n;
        for (int i = 0; GUARD(10), i < 10 && t > 0; ++i) { width++; t /= 10; }
        if (width < MIN_WIDTH) width = MIN_WIDTH;
    }

    int64_t final_len = base_len + width + ext_len;
    if (final_len > MAX_FINAL_URI_LEN)
        rollback(SBUF("SHIP :: final URI too long"), __LINE__);

    // RAR / WGT
    uint8_t rar_key[] = {'R','A','R'};
    uint8_t rar[MAX_LOOKS];
    int64_t looks = hook_param(SBUF(rar), SBUF(rar_key));
    if (looks <= 0 || looks > MAX_LOOKS)
        rollback(SBUF("SHIP :: param RAR missing"), __LINE__);
    uint8_t wgt_key[] = {'W','G','T'};
    uint8_t wgt[5];
    if (hook_param(SBUF(wgt), SBUF(wgt_key)) != 5)
        rollback(SBUF("SHIP :: param WGT missing"), __LINE__);

    // энтропия: ledger_nonce ‖ otxn_id ‖ serial → sha512h
    uint8_t seed[68];
    if (ledger_nonce(seed, 32) != 32)
        rollback(SBUF("SHIP :: ledger_nonce failed"), __LINE__);
    if (otxn_id(seed + 32, 32, 0) != 32)
        rollback(SBUF("SHIP :: otxn_id failed"), __LINE__);
    seed[64] = (next >> 24) & 0xFFU; seed[65] = (next >> 16) & 0xFFU; seed[66] = (next >> 8) & 0xFFU; seed[67] = next & 0xFFU;
    uint8_t rnd[32];
    if (util_sha512h(SBUF(rnd), SBUF(seed)) != 32)
        rollback(SBUF("SHIP :: sha512h failed"), __LINE__);

    // редкость: только среди тех, где есть облики; r1 ∈ [0, сумма весов)
    uint32_t cntr[5] = {0,0,0,0,0};
    for (int i = 0; GUARD(MAX_LOOKS), i < (int)looks; ++i)
        if (rar[i] < 5) cntr[rar[i]]++;
    uint32_t total = 0;
    for (int k = 0; GUARD(5), k < 5; ++k) if (cntr[k]) total += wgt[k];
    if (total == 0)
        rollback(SBUF("SHIP :: no weights"), __LINE__);
    uint32_t r1 = be32(rnd) % total, r2 = be32(rnd + 4);
    int tier = -1;
    for (int k = 0; GUARD(5), k < 5; ++k) {
        if (!cntr[k] || tier >= 0) continue;
        if (r1 < wgt[k]) tier = k; else r1 -= wgt[k];
    }
    if (tier < 0)
        rollback(SBUF("SHIP :: tier pick failed"), __LINE__);
    uint32_t pick = r2 % cntr[tier], look = 0;
    for (int i = 0; GUARD(MAX_LOOKS), i < (int)looks; ++i) {
        if (rar[i] != tier || look) continue;
        if (pick == 0) look = (uint32_t)i + 1; else pick--;
    }
    if (!look)
        rollback(SBUF("SHIP :: look pick failed"), __LINE__);

    final_len += MIN_WIDTH + sep_len;   // + LLLL SEP
    if (final_len > MAX_FINAL_URI_LEN)
        rollback(SBUF("SHIP :: final URI too long"), __LINE__);

    uint8_t *u = URI_OUT;
    *u++ = (uint8_t)final_len;
    for (int i = 0; GUARD(MAX_URI_LEN), i < (int)base_len; ++i) *u++ = base[i];
    {
        uint32_t n = look;
        for (int i = MIN_WIDTH - 1; GUARD(10), i >= 0; --i) { u[i] = '0' + (uint8_t)(n % 10); n /= 10; }
        u += MIN_WIDTH;
        for (int i = 0; GUARD(MAX_SEP_LEN), i < (int)sep_len; ++i) *u++ = sep[i];
    }
    {
        uint32_t n = next;
        for (int i = width - 1; GUARD(10), i >= 0; --i) { u[i] = '0' + (uint8_t)(n % 10); n /= 10; }
        u += width;
    }
    for (int i = 0; GUARD(MAX_EXT_LEN), i < (int)ext_len; ++i) *u++ = ext[i];
    *u = 0xE1U;

    // v3: два эмита — SetRemarks (мета + картинка IPFS) и Remit (минт), порядок как XahauCards mint.c
    etxn_reserve(2);
    uint32_t fls = (uint32_t)ledger_seq() + 1;
    uint32_t lls = fls + 4;

    // SetRemarks на будущий URIToken: ObjectID = sha512h(0x0055 ‖ issuer ‖ URI). Не фатально: при сбое токен всё равно
    // минтится, мету довешивает страховка (ship-mint-fulfill --backfill). Без циклов (GuardCheck ≤65535).
    if (final_len == SRT_URI_LEN)
    {
        uint32_t rlen = 0;
        uint8_t *rt = rem_tx(look, next, &rlen);
        pre[0] = 0x00U; pre[1] = 0x55U;
        ACCOUNT_TO_BUF(pre + 2, hook_acc);
        {   // URI (SRT_URI_LEN Б) → pre+22 словами u64 (хвост за URI в pre не хешируется)
            uint64_t *d_ = (uint64_t *)(pre + 22); const uint8_t *s_ = URI_OUT + 1;
            for (int i = 0; GUARD(SRT_URI_Q), i < SRT_URI_Q; ++i) d_[i] = *(const uint64_t *)(s_ + 8 * i);
        }
        if (rt && util_sha512h(rt + SRT_OBJ, 32, pre, 22 + SRT_URI_LEN) == 32)
        {
            *((uint32_t *)(rt + SRT_FLS)) = FLIP_ENDIAN_32(fls);
            *((uint32_t *)(rt + SRT_LLS)) = FLIP_ENDIAN_32(lls);
            ACCOUNT_TO_BUF(rt + SRT_ACC, hook_acc);
            if (etxn_details(rt + SRT_EMIT, 116U) == 116)
            {
                int64_t rfee = etxn_fee_base(rt, rlen);
                if (rfee > 0)
                {
                    uint8_t *b = rt + SRT_FEE;
                    *b++ = 0b01000000 + ((rfee >> 56) & 0b00111111);
                    *b++ = (rfee >> 48) & 0xFFU; *b++ = (rfee >> 40) & 0xFFU; *b++ = (rfee >> 32) & 0xFFU;
                    *b++ = (rfee >> 24) & 0xFFU; *b++ = (rfee >> 16) & 0xFFU; *b++ = (rfee >> 8) & 0xFFU; *b++ = rfee & 0xFFU;
                    uint8_t rh[32];
                    emit(SBUF(rh), rt, rlen);
                }
            }
        }
    }

    // Сборка Remit
    *((uint32_t *)DTAG_OUT) = FLIP_ENDIAN_32(next);
    *((uint32_t *)FLS_OUT) = FLIP_ENDIAN_32(fls);
    *((uint32_t *)LLS_OUT) = FLIP_ENDIAN_32(lls);
    ACCOUNT_TO_BUF(HOOK_ACC, hook_acc);
    ACCOUNT_TO_BUF(OTX_ACC, otx_acc);
    if (etxn_details(EMIT_OUT, 116U) != 116)
        rollback(SBUF("SHIP :: etxn_details failed"), __LINE__);

    uint32_t tx_len = BYTES_LEN + (uint32_t)final_len + 1U;
    int64_t fee = etxn_fee_base(txn, tx_len);
    if (fee < 0)
        rollback(SBUF("SHIP :: fee calc failed"), __LINE__);
    {
        uint8_t *b = FEE_OUT;
        *b++ = 0b01000000 + ((fee >> 56) & 0b00111111);
        *b++ = (fee >> 48) & 0xFFU; *b++ = (fee >> 40) & 0xFFU; *b++ = (fee >> 32) & 0xFFU;
        *b++ = (fee >> 24) & 0xFFU; *b++ = (fee >> 16) & 0xFFU; *b++ = (fee >> 8) & 0xFFU; *b++ = fee & 0xFFU;
    }

    uint8_t emithash[32];
    if (emit(SBUF(emithash), txn, tx_len) != 32)
        rollback(SBUF("SHIP :: emit failed"), __LINE__);

    cb[0] = (next >> 24) & 0xFFU; cb[1] = (next >> 16) & 0xFFU; cb[2] = (next >> 8) & 0xFFU; cb[3] = next & 0xFFU;
    if (state_set(SBUF(cb), SBUF(cnt_key)) != 4)
        rollback(SBUF("SHIP :: state_set failed"), __LINE__);

    accept(SBUF("SHIP :: ship URIToken minted (random look)"), look);
    return 0;
}
