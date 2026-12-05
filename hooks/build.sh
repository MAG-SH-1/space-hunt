#!/usr/bin/env bash
# Build a live hook: ./build.sh live/bank-hook-v076   ->  build/bank-hook-v076.wasm + HookHash
# Needs wasi-sdk (https://github.com/WebAssembly/wasi-sdk/releases, v25). Set WASI_SDK=/path/to/wasi-sdk.
# The HookHash printed (first 32 bytes of SHA-512 of the wasm, upper-case hex) is what rshunt slots carry.
# bank-hook-v076 = 3E95B719B641F131FD7744821676A11C2D1651B03321FB30179EC2FE16DF8850 (rshunt slot 2, default -Os).
# lease-hook-v5q  = 23247060... (slot 1) and roster-hook-v7 = 49F5A418... (slot 3): build with  OPT=-O2 ./build.sh live/<name>
set -euo pipefail
cd "$(dirname "$0")"
src=${1:?usage: build.sh live/<name> (without .c)}; n=$(basename "$src")
CC="${WASI_SDK:+$WASI_SDK/bin/}clang"
mkdir -p build
"$CC" --target=wasm32 ${OPT:--Os} -fno-unroll-loops -fno-vectorize -fno-slp-vectorize -nostdlib -Wall -Werror \
  -Wno-int-conversion -Wno-pointer-sign -Ihookapi -Wl,--no-entry -Wl,--allow-undefined \
  -Wl,--export=hook -Wl,--export=cbak -Wl,--strip-all -o "build/$n.wasm" "$src.c"
python3 -c "import hashlib,sys;d=open('build/$n.wasm','rb').read();print('$n','bytes',len(d),'HookHash',hashlib.sha512(d).hexdigest()[:64].upper())"
