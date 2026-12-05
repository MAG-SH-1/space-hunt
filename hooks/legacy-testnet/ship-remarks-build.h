// SetRemarks корабля, который эмитит сам хук (v3). Готовые tx по обликам — hooks/ship-remarks-blob.h (gen-ship-remarks-blob.mjs).
// Без циклов (GuardCheck ≤65535 инструкций): только патч serial (4 места, развёрнуто). Шапку (FLS/LLS/ObjectID/Fee/Account/
// EmitDetails) дописывает хук. Подключается в ship-mint-hook.c и в нативный тест test-ship-remarks-build.c.
#include "ship-remarks-blob.h"
#ifndef SRT_INLINE
#define SRT_INLINE
#endif
// возвращает указатель на tx облика (serial вписан), длину — в *len; 0 при неверных аргументах
static SRT_INLINE uint8_t *rem_tx(uint32_t look, uint32_t serial, uint32_t *len)
{
    if (look < 1 || look > SRT_LOOKS || serial < 1 || serial > 9999) return 0;
    uint8_t *tx = SRT + SRT_OFF[look - 1];
    *len = (uint32_t)SRT_OFF[look] - (uint32_t)SRT_OFF[look - 1];
    uint8_t d0 = '0' + serial / 1000 % 10, d1 = '0' + serial / 100 % 10, d2 = '0' + serial / 10 % 10, d3 = '0' + serial % 10;
    uint8_t *p = tx + SRT_P[look - 1][0];
    p[0] = d0; p[1] = d1; p[2] = d2; p[3] = d3;
    p = tx + SRT_P[look - 1][1];
    p[0] = d0; p[1] = d1; p[2] = d2; p[3] = d3;
    // число без ведущих нулей + пробелы до 5 символов (валидный JSON)
    int ns = serial >= 1000 ? 4 : serial >= 100 ? 3 : serial >= 10 ? 2 : 1;
    uint8_t n0 = ns == 4 ? d0 : ns == 3 ? d1 : ns == 2 ? d2 : d3;
    uint8_t n1 = ns == 4 ? d1 : ns == 3 ? d2 : ns == 2 ? d3 : ' ';
    uint8_t n2 = ns == 4 ? d2 : ns == 3 ? d3 : ' ';
    uint8_t n3 = ns == 4 ? d3 : ' ';
    p = tx + SRT_P[look - 1][2];
    p[0] = n0; p[1] = n1; p[2] = n2; p[3] = n3; p[4] = ' ';
    p = tx + SRT_P[look - 1][3];
    p[0] = n0; p[1] = n1; p[2] = n2; p[3] = n3; p[4] = ' ';
    return tx;
}
