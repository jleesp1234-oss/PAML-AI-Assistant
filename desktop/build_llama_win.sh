#!/bin/sh
# Build llama.cpp's llama-server for Windows x64 with llvm-mingw (UCRT), for the app's built-in local AI.
# The official Windows release needs the Microsoft Visual C++ runtime, which is not on every PC; this build needs only
# Windows 10/11 itself (UCRT) plus libc++.dll and libunwind.dll from llvm-mingw, which are copied next to it.
# Targets Windows 10 or later (_WIN32_WINNT 0x0A00; cpp-httplib needs CreateFile2).
# CPU backends for all x86-64 levels (SSE4.2 … AVX-512) are built and the best one is picked at run time.
#   sh desktop/build_llama_win.sh <llama.cpp source, tag bNNNN> <llvm-mingw folder>     → build/llama/win
set -e
SRC=$(cd "$1" && pwd); TC=$(cd "$2" && pwd)
ROOT=$(cd "$(dirname "$0")/.." && pwd); B="$ROOT/build/llama-win-build"; OUT="$ROOT/build/llama/win"
mkdir -p "$B"
cat > "$B/mingw.cmake" <<TCF
set(CMAKE_SYSTEM_NAME Windows)
set(CMAKE_SYSTEM_PROCESSOR x86_64)
set(CMAKE_C_COMPILER $TC/bin/x86_64-w64-mingw32-clang)
set(CMAKE_CXX_COMPILER $TC/bin/x86_64-w64-mingw32-clang++)
set(CMAKE_RC_COMPILER $TC/bin/x86_64-w64-mingw32-windres)
set(CMAKE_FIND_ROOT_PATH $TC/x86_64-w64-mingw32)
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
TCF
cmake -S "$SRC" -B "$B" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$B/mingw.cmake" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_C_FLAGS="-D_WIN32_WINNT=0x0A00" -DCMAKE_CXX_FLAGS="-D_WIN32_WINNT=0x0A00" \
  -DBUILD_SHARED_LIBS=ON -DGGML_NATIVE=OFF -DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON -DGGML_OPENMP=OFF \
  -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TOOLS=ON -DLLAMA_BUILD_SERVER=ON
cmake --build "$B" --target llama-server -j"$(nproc)"
for v in x64 sse42 sandybridge ivybridge piledriver haswell skylakex cannonlake cascadelake icelake cooperlake zen4 alderlake sapphirerapids; do
  cmake --build "$B" --target ggml-cpu-$v -j"$(nproc)"; done
rm -rf "$OUT"; mkdir -p "$OUT"
cp "$B"/bin/llama-server.exe "$B"/bin/*.dll "$OUT"/
cp "$TC"/x86_64-w64-mingw32/bin/libc++.dll "$TC"/x86_64-w64-mingw32/bin/libunwind.dll "$OUT"/
cp "$SRC"/LICENSE "$OUT"/LICENSE
TAG=$(cd "$SRC" && git describe --tags 2>/dev/null || echo unknown)
printf 'llama.cpp %s (https://github.com/ggml-org/llama.cpp), MIT license; built with llvm-mingw (libc++/libunwind: Apache-2.0 WITH LLVM-exception)\n' "$TAG" > "$OUT"/VERSION.txt
ls -la "$OUT"
