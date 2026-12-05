#!/usr/bin/env bash
# Сборка pool-hook.c → wasm. Нужен clang с target wasm32 (wasi-sdk: https://github.com/WebAssembly/wasi-sdk/releases).
#   WASI_SDK=/путь/к/wasi-sdk  hooks/build.sh        → build/pool-hook-gate0.wasm (гейт ВЫКЛ, testnet) и gate1 (ВКЛ, mainnet позже)
set -euo pipefail
cd "$(dirname "$0")"
CC="${WASI_SDK:+$WASI_SDK/bin/}clang"
mkdir -p build
FLAGS="--target=wasm32 -O2 -fno-unroll-loops -fno-vectorize -fno-slp-vectorize -nostdlib -Wall -Werror \
  -Wl,--no-entry -Wl,--allow-undefined -Wl,--export=hook -Wl,--strip-all"
for g in 0 1; do
  "$CC" $FLAGS -DRAVEN_GATE=$g -o build/pool-hook-gate$g.wasm pool-hook.c
done
ls -la build/*.wasm
sha256sum build/*.wasm 2>/dev/null || shasum -a 256 build/*.wasm
