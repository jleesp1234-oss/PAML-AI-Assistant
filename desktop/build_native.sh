#!/usr/bin/env bash
# Native PAML 4.10.9 programs for the desktop app (sources unmodified).
#   bash desktop/build_native.sh <paml/src> <llvm-mingw folder>
# → build/native/win/{codeml,baseml,mcmctree}.exe   x86-64, UCRT, static runtime, 16 MB stack (llvm-mingw)
#   build/native/linux/…                            x86-64 (clang)
#   build/native/mac-arm64/…                        Apple silicon: the PAML authors' own release binaries
#                                                   (paml-4.10.9-mac-arm64.tar.gz, GitHub release v4.10.9, SHA-256 checked)
#   build/native/mac-x64/…                          Intel Macs: built here with zig cc (macOS 13+, 16 MB stack), because
#                                                   PAML publishes no Intel macOS binaries
# The macOS programs are signed ad hoc by build_desktop.py together with the app.
# Skip the macOS part with NO_MAC=1; zig comes from `pip install ziglang` (ziglang==0.17.1; or set ZIG=/path/to/zig).
set -e
SRC=${1:?PAML src folder}; MINGW=${2:?llvm-mingw folder}
OUT=$(cd "$(dirname "$0")/.." && pwd)/build/native
mkdir -p "$OUT/win" "$OUT/linux"
HERE=$(cd "$(dirname "$0")" && pwd)
for p in codeml baseml mcmctree; do
  # Windows mcmctree: its system("baseml tmp0001.ctl") starts baseml.exe/codeml.exe next to mcmctree.exe directly
  # (CreateProcessW, desktop/win_spawn.c) instead of through cmd.exe, which antivirus programs flag
  EXTRA=(); [ "$p" = mcmctree ] && EXTRA=("$HERE/win_spawn.c" -Wl,--wrap=system)
  "$MINGW/bin/x86_64-w64-mingw32-clang" -O3 -w -static -Wl,--stack,16777216 -o "$OUT/win/$p.exe" "$SRC/$p.c" "$SRC/tools.c" "${EXTRA[@]}" -lm
  clang -O3 -w -o "$OUT/linux/$p" "$SRC/$p.c" "$SRC/tools.c" -lm
done

if [ -z "$NO_MAC" ]; then
  MAC_URL=https://github.com/abacus-gene/paml/releases/download/v4.10.9/paml-4.10.9-mac-arm64.tar.gz
  MAC_SHA=15e278147fc018cf30dc81a4e661a5cf4123f7133eb16823a77cef77a8be29b9
  TMP=$(mktemp -d)
  curl -fsSL -o "$TMP/mac.tgz" "$MAC_URL"
  echo "$MAC_SHA  $TMP/mac.tgz" | sha256sum -c -
  tar -xzf "$TMP/mac.tgz" -C "$TMP"
  mkdir -p "$OUT/mac-arm64"
  for p in codeml baseml mcmctree; do install -m 0755 "$TMP/paml-4.10.9-mac-arm64/bin/$p" "$OUT/mac-arm64/$p"; done
  rm -rf "$TMP"

  if [ -n "$ZIG" ]; then ZCC=("$ZIG" cc); else ZCC=(python3 -m ziglang cc); fi
  mkdir -p "$OUT/mac-x64"
  for p in codeml baseml mcmctree; do
    "${ZCC[@]}" -target x86_64-macos.13.0 -O3 -w -Wl,-stack_size,0x1000000 -o "$OUT/mac-x64/$p" "$SRC/$p.c" "$SRC/tools.c" -lm
  done
fi
ls -la "$OUT"/*
