#!/usr/bin/env bash
# Сборка ship-mint-hook.c → build/ship-mint-hook.wasm.  WASI_SDK=/путь/к/wasi-sdk hooks/build-ship-mint.sh
set -euo pipefail
cd "$(dirname "$0")"
CC="${WASI_SDK:+$WASI_SDK/bin/}clang"
mkdir -p build
"$CC" --target=wasm32 -O2 -fno-unroll-loops -fno-vectorize -fno-slp-vectorize -nostdlib -Wall -Werror -Wno-int-conversion \
  -Ihookapi -Wl,--no-entry -Wl,--allow-undefined -Wl,--export=hook -Wl,--strip-all \
  -o build/ship-mint-hook.wasm ship-mint-hook.c
ls -la build/ship-mint-hook.wasm
sha256sum build/ship-mint-hook.wasm
