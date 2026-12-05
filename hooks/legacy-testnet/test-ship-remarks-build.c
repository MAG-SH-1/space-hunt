// Нативная сверка C-патча с JS patchBlob(): gcc -I. test-ship-remarks-build.c -o /tmp/tsrb && /tmp/tsrb LOOK SERIAL → hex Remarks (F0 61 … F1)
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include "ship-remarks-build.h"
int main(int c, char **v) {
  uint32_t len = 0; uint8_t *tx = rem_tx(atoi(v[1]), atoi(v[2]), &len); if (!tx) return 2;
  for (uint32_t i = SRT_HDR - 2; i < len; i++) printf("%02X", tx[i]); printf("\n"); return 0;
}
