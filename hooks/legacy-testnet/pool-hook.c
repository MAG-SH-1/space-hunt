/**
 * Space-hunt pool hook (Xahau). Ставится SetHook на аккаунт пула.
 *
 * ЧТО ДЕЛАЕТ
 *  1. Исходящие tx пула (возврат / выплата Payment, подписанные сервером POOL_SEED) — accept, без проверок.
 *     Выплата и возврат всегда идут на Account платежа билета (это держит сервер: xahau/desk.mjs payerOf).
 *  2. Invoke С АККАУНТА ПУЛА — обновление реестра воронов в hook state (server → hook sync,
 *     hooks/sync-ravens.mjs). Параметры:  OP = "A" (добавить) | "D" (удалить),  R0..R7 = 20-байтные AccountID.
 *     Invoke от кого-то другого — accept без изменений state.
 *  3. Входящий Payment-БИЛЕТ (DestinationTag со старшими битами kind = ticket(1) или next(2), см. xahau/memo.mjs):
 *       RAVEN_GATE == 0 (ПО УМОЛЧАНИЮ, testnet) — accept всегда (гейт выключен по решению капитана до mainnet);
 *       RAVEN_GATE == 1 — accept, если плательщик в реестре воронов (state[AccountID] == 1), иначе rollback:
 *                         платёж не проходит, деньги остаются у игрока.
 *     Входящий Payment без тега билета (пополнение пула, faucet) — accept.
 *  Мемо хук не читает и не требует.
 *
 * СБОРКА: hooks/README.md (clang --target=wasm32, -DRAVEN_GATE=1 только для mainnet-сборки).
 */
#include <stdint.h>
#include "hookapi/hookapi.h"

#ifndef RAVEN_GATE
#define RAVEN_GATE 0
#endif

#define TAG_KIND_TICKET 1
#define TAG_KIND_NEXT   2
#define MAX_RAVENS_PER_INVOKE 8

/* key = 12 нулевых байт + 20 байт AccountID. Без циклов: счётчики _g общие на всё исполнение,
   а raven_key зовётся до 8 раз за один Invoke. */
static inline void raven_key(uint8_t* key, uint8_t* acc) {
    *(uint64_t*)(key + 0)  = 0;
    *(uint32_t*)(key + 8)  = 0;
    *(uint64_t*)(key + 12) = *(uint64_t*)(acc + 0);
    *(uint64_t*)(key + 20) = *(uint64_t*)(acc + 8);
    *(uint32_t*)(key + 28) = *(uint32_t*)(acc + 16);
}

int64_t hook(uint32_t reserved) {
    (void)reserved;
    _g(1, 1);

    uint8_t pool[20];
    uint8_t from[20];
    if (hook_account(SBUF(pool)) != 20)
        rollback(SBUF("space-hunt: hook_account"), 1);
    if (otxn_field(SBUF(from), sfAccount) != 20)
        rollback(SBUF("space-hunt: otxn account"), 2);
    int outgoing = BUFFER_EQUAL_20(pool, from);
    int64_t tt = otxn_type();

    /* --- синхронизация реестра воронов: только Invoke самого пула --- */
    if (tt == ttINVOKE) {
        if (!outgoing)
            accept(SBUF("space-hunt: foreign invoke ignored"), 0);
        uint8_t op[1];
        uint8_t opname[2] = { 'O', 'P' };
        if (otxn_param(SBUF(op), SBUF(opname)) != 1 || (op[0] != 'A' && op[0] != 'D'))
            accept(SBUF("space-hunt: invoke without OP"), 0);
        uint8_t name[2] = { 'R', '0' };
        uint8_t acc[20];
        uint8_t key[32];
        uint8_t one[1] = { 1 };
        int64_t n = 0;
        for (int i = 0; GUARD(MAX_RAVENS_PER_INVOKE), i < MAX_RAVENS_PER_INVOKE; ++i) {
            name[1] = '0' + i;
            if (otxn_param(SBUF(acc), SBUF(name)) != 20) continue;
            raven_key(key, acc);
            int64_t r = (op[0] == 'A') ? state_set(SBUF(one), SBUF(key)) : state_set(0, 0, SBUF(key));
            if (r < 0 && !(op[0] == 'D' && r == DOESNT_EXIST))
                rollback(SBUF("space-hunt: state_set failed"), 3);
            n++;
        }
        accept(SBUF("space-hunt: raven registry updated"), n);
    }

    if (tt != ttPAYMENT)
        accept(SBUF("space-hunt: not a payment"), 0);

    /* возврат / выплата с пула — не трогаем */
    if (outgoing)
        accept(SBUF("space-hunt: pool outgoing payment"), 0);

    /* входящий: билет ли это? вид — в старших 3 битах DestinationTag */
    uint8_t tagb[4];
    if (otxn_field(SBUF(tagb), sfDestinationTag) != 4)
        accept(SBUF("space-hunt: inbound without tag (top-up)"), 0);
    uint32_t tag = ((uint32_t)tagb[0] << 24) | ((uint32_t)tagb[1] << 16) | ((uint32_t)tagb[2] << 8) | (uint32_t)tagb[3];
    uint32_t kind = tag >> 29;
    if (kind != TAG_KIND_TICKET && kind != TAG_KIND_NEXT)
        accept(SBUF("space-hunt: inbound non-ticket"), 0);

#if RAVEN_GATE
    {
        uint8_t key[32];
        uint8_t v[1] = { 0 };
        raven_key(key, from);
        if (state(SBUF(v), SBUF(key)) == 1 && v[0] == 1)
            accept(SBUF("space-hunt: raven ticket accepted"), 0);
        rollback(SBUF("space-hunt: no raven license - payment rejected"), 4);
    }
#endif
    accept(SBUF("space-hunt: ticket accepted (raven gate off)"), 0);
    return 0;
}
