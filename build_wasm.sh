#!/usr/bin/env bash
# Rebuild codeml.wasm, baseml.wasm and mcmctree.wasm (PAML 4.10.9, sources unmodified)
# Requires: clang 18 or later, wasm-ld, wasi-sysroot 24, libclang_rt.builtins-wasm32 (wasi-sdk 24 release)
set -e
git clone --depth 1 --branch v4.10.9 https://github.com/abacus-gene/paml.git paml
curl -sSLO https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-24/wasi-sysroot-24.0.tar.gz
curl -sSLO https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-24/libclang_rt.builtins-wasm32-wasi-24.0.tar.gz
tar xzf wasi-sysroot-24.0.tar.gz && tar xzf libclang_rt.builtins-wasm32-wasi-24.0.tar.gz
mkdir -p rt/lib/wasi && cp libclang_rt.builtins-wasm32-wasi-24.0/libclang_rt.builtins-wasm32.a rt/lib/wasi/
INC=$(clang -print-resource-dir)/include
clang --target=wasm32-wasi --sysroot=wasi-sysroot-24.0 -resource-dir=rt -isystem "$INC" -O3 -w \
  -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_PROCESS_CLOCKS \
  -o src/codeml.wasm paml/src/codeml.c paml/src/tools.c -lm -lwasi-emulated-signal -lwasi-emulated-process-clocks \
  -Wl,-z,stack-size=16777216 -Wl,--initial-memory=67108864 -Wl,--max-memory=2147483648
# baseml (used by mcmctree for the Hessian step, usedata = 3)
clang --target=wasm32-wasi --sysroot=wasi-sysroot-24.0 -resource-dir=rt -isystem "$INC" -O3 -w \
  -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_PROCESS_CLOCKS \
  -o src/baseml.wasm paml/src/baseml.c paml/src/tools.c -lm -lwasi-emulated-signal -lwasi-emulated-process-clocks \
  -Wl,-z,stack-size=16777216 -Wl,--initial-memory=67108864 -Wl,--max-memory=2147483648
# mcmctree: system("baseml tmp0001.ctl") is routed to the browser host (src/wasm/host_system.c), which runs
# baseml.wasm / codeml.wasm on the same in-memory file system
clang --target=wasm32-wasi --sysroot=wasi-sysroot-24.0 -resource-dir=rt -isystem "$INC" -O3 -w \
  -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_PROCESS_CLOCKS -include src/wasm/host_system.h \
  -o src/mcmctree.wasm paml/src/mcmctree.c paml/src/tools.c src/wasm/host_system.c -lm -lwasi-emulated-signal -lwasi-emulated-process-clocks \
  -Wl,-z,stack-size=16777216 -Wl,--initial-memory=201326592 -Wl,--max-memory=2147483648
echo "done: src/codeml.wasm, src/baseml.wasm, src/mcmctree.wasm  ->  python3 build.py"
