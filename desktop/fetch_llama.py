#!/usr/bin/env python3
"""Stage the llama.cpp server (MIT) for the desktop app's built-in local AI.

Downloads the official release archives of llama.cpp from GitHub (or takes them from a folder) and keeps only
what llama-server needs, one folder per platform:

    build/llama/win          only with --win-official: the official Windows build needs the Microsoft Visual C++
                             runtime (MSVCP140.dll …), which is not on every PC and needs administrator rights to
                             install, so the app's Windows engine is built with llvm-mingw instead (build_llama_win.sh)
    build/llama/mac-arm64    llama-server + dylibs (Metal)
    build/llama/mac-x64      llama-server + dylibs
    build/llama/linux        llama-server + shared libraries (CPU)

    python3 desktop/fetch_llama.py b13093 [--from DIR]

build_desktop.py copies these into resources/app/bin/llama. The model itself is not bundled: the app downloads it
on first use (Gemma 4, Apache 2.0) after asking the user.
"""
import argparse, io, pathlib, re, shutil, tarfile, urllib.request, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = {"win": "bin-win-vulkan-x64.zip", "mac-arm64": "bin-macos-arm64.tar.gz",
          "mac-x64": "bin-macos-x64.tar.gz", "linux": "bin-ubuntu-x64.tar.gz"}
# llama-server and the libraries it loads (the ggml backends are loaded at run time: keep them all)
KEEP = re.compile(r"^(llama-server(\.exe)?|(lib)?llama-server-impl\.(dll|dylib|so)|(lib)?llama-common[.\d]*\.(dll|dylib|so)[.\d]*"
                  r"|(lib)?llama[.\d]*\.(dll|dylib|so)[.\d]*|(lib)?mtmd[.\d]*\.(dll|dylib|so)[.\d]*|(lib)?ggml[-\w]*[.\d]*\.(dll|dylib|so)[.\d]*"
                  r"|libomp\.dll|LICENSE.*)$")


def get(tag, asset, src):
    name = f"llama-{tag}-{asset}"
    if src: return (pathlib.Path(src) / name).read_bytes()
    url = f"https://github.com/ggml-org/llama.cpp/releases/download/{tag}/{name}"
    print("download", url)
    with urllib.request.urlopen(url) as r: return r.read()


def stage(tag, plat, data, out):
    d = out / plat
    if d.exists(): shutil.rmtree(d)
    d.mkdir(parents=True)
    if plat == "win":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for i in z.infolist():
                n = pathlib.PurePosixPath(i.filename).name
                if n and KEEP.match(n): (d / n).write_bytes(z.read(i))
    else:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as t:
            for m in t.getmembers():
                n = pathlib.PurePosixPath(m.name).name
                if not n or not KEEP.match(n) or not (m.isfile() or m.issym()): continue
                m.name = n
                t.extract(m, d, filter="data")   # symlinks (libggml.dylib -> libggml.1.dylib) stay links inside d
    if not any(d.glob("llama-server*")): raise SystemExit(f"llama-server not found in {plat} archive")
    return d


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("tag"); ap.add_argument("--from", dest="src"); ap.add_argument("--out", default=str(ROOT / "build" / "llama"))
    ap.add_argument("--win-official", action="store_true")
    a = ap.parse_args(); out = pathlib.Path(a.out)
    if not a.win_official: ASSETS.pop("win")
    lic = None
    for plat, asset in ASSETS.items():
        d = stage(a.tag, plat, get(a.tag, asset, a.src), out)
        if (d / "LICENSE").exists(): lic = (d / "LICENSE").read_bytes()
    for plat in ASSETS:   # the Windows archive has no llama.cpp LICENSE file of its own
        if lic and not (out / plat / "LICENSE").exists(): (out / plat / "LICENSE").write_bytes(lic)
        (out / plat / "VERSION.txt").write_text(f"llama.cpp {a.tag} (https://github.com/ggml-org/llama.cpp/releases/tag/{a.tag}), MIT license\n")
        size = sum(f.stat().st_size for f in (out / plat).iterdir() if f.is_file() and not f.is_symlink())
        print(plat, len(list((out / plat).iterdir())), "files", f"{size / 1e6:.0f} MB")
