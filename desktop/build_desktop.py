"""Build the PAML AI Assistant desktop app (Electron) from dist/paml_ai_assistant.html.

  python3 desktop/build_desktop.py --electron-win  electron-vX-win32-x64.zip  [--nsis DIR] [--linux electron-vX-linux-x64.zip]

Outputs in dist/desktop/:
  PAML AI Assistant Setup <version>.exe      Windows installer (NSIS, per-user)
  PAML AI Assistant <version> win-x64.zip    portable Windows folder
  PAML-AI-Assistant-<version>-mac-arm64.zip  macOS app, Apple silicon   (--mac-arm64 electron-vX-darwin-arm64.zip)
  PAML-AI-Assistant-<version>-mac-x64.zip    macOS app, Intel Macs      (--mac-x64 electron-vX-darwin-x64.zip)
  linux-x64/                              unpacked Linux build (used for testing)

macOS builds carry native PAML programs too (build/native/mac-arm64: the PAML authors' release binaries;
build/native/mac-x64: built with zig cc; see build_native.sh); without them the WebAssembly engine is used. The app
also falls back to WebAssembly when a native program does not pass its start-up check (main.js). Every Mach-O file and
the bundle are signed ad hoc with rcodesign (apple-codesign; --rcodesign PATH); the app is not notarised: on first
launch users right-click → Open.

With build/llama/<platform> present (desktop/fetch_llama.py for macOS and Linux, desktop/build_llama_win.sh for
Windows), the llama.cpp server is copied to resources/app/bin/llama for the built-in local AI (Gemma 4, downloaded
by the app on first use; not bundled).

Needs: llvm-rc (icon + version resource), makensis (NSIS 3 for Linux, with its Contrib/Include/Stubs).
"""
import argparse, json, os, pathlib, re, shutil, subprocess, sys, zipfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import pe_resources

APP = "PAML AI Assistant"
SLUG = "PAML-AI-Assistant"   # file names without spaces
VERSION = json.loads((HERE / "package.json").read_text())["version"]
KEEP_LOCALES = {"en-US.pak", "ko.pak"}
LICENSE_TXT = f"""{APP} {VERSION}

{APP} — a desktop GUI for PAML codeml and MCMCtree.
It runs PAML 4.10.9 (codeml, baseml, mcmctree; Ziheng Yang,
https://github.com/abacus-gene/paml), compiled from the unmodified sources as
native programs (resources/app/bin), with a graphical interface for preparing
inputs, running analyses and viewing results.

This program is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License version 3 or later (GPL-3.0), the license of
PAML. It is distributed WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.

Included components:
- PAML 4.10.9 (GPL-3.0). Cite: Yang Z. (2007) Mol Biol Evol 24:1586-1591.
- 3Dmol.js 2.5.5 (BSD-3-Clause).
- IBM Plex fonts (SIL Open Font License 1.1).
- llama.cpp (MIT; bin/llama, with its LICENSE) for the optional built-in local AI.
  The AI model (Google Gemma 4, Apache 2.0) is not included: the app downloads it on request.
- Electron and Chromium (MIT and the licenses in LICENSES.chromium.html).

Run history and settings are stored per user in %APPDATA%\\{APP}.
"""


LLAMA = ROOT / "build" / "llama"


def stage_llama(out, plat):
    """bin/llama: llama-server and its libraries, if staged for this platform (symlinks kept)."""
    src = LLAMA / plat
    if not (src.exists() and any(src.glob("llama-server*"))): print(f"note: no llama.cpp for {plat} (built-in local AI left out)"); return None
    dst = out / "bin" / "llama"; dst.mkdir(parents=True, exist_ok=True)
    for f in sorted(src.iterdir()):
        if f.is_symlink(): os.symlink(os.readlink(f), dst / f.name)
        else: shutil.copy2(f, dst / f.name); os.chmod(dst / f.name, 0o755 if not f.name.endswith(".txt") and f.name != "LICENSE" else 0o644)
    return dst


def stage_app(out, native=None):
    """resources/app: the page (fonts made local), the Electron main/preload scripts and the icon."""
    if out.exists(): shutil.rmtree(out)
    out.mkdir(parents=True)
    page = (ROOT / "dist" / "paml_ai_assistant.html").read_text(encoding="utf-8")
    page, n = re.subn(r'<link rel="preconnect"[^>]*>\s*<link rel="stylesheet" href="https://fonts\.googleapis\.com[^"]*">',
                      '<link rel="stylesheet" href="fonts/fonts.css">', page)
    if n != 1: raise SystemExit("font link not found in dist/paml_ai_assistant.html")
    (out / "index.html").write_text(page, encoding="utf-8")
    for f in ("main.js", "preload.js", "package.json", "icon.png"):
        shutil.copy2(HERE / f, out / f)
    shutil.copytree(HERE / "fonts", out / "fonts")
    if native:   # native PAML programs (build_native.sh)
        (out / "bin").mkdir()
        for f in sorted(pathlib.Path(native).iterdir()):
            shutil.copy2(f, out / "bin" / f.name); os.chmod(out / "bin" / f.name, 0o755)
    return out


def unpack_electron(zip_path, dest, exe_from, exe_to):
    if dest.exists(): shutil.rmtree(dest)
    with zipfile.ZipFile(zip_path) as z:
        z.extractall(dest)
        for i in z.infolist():   # keep the executable bits (Linux / macOS builds)
            mode = (i.external_attr >> 16) & 0o777
            if mode: os.chmod(dest / i.filename, mode)
    for p in (dest / "locales").iterdir():
        if p.name not in KEEP_LOCALES: p.unlink()
    da = dest / "resources" / "default_app.asar"
    if da.exists(): da.unlink()
    if exe_from != exe_to: (dest / exe_from).rename(dest / exe_to)
    return dest


def windows(electron_zip, nsis_dir, outdir, work):
    win = unpack_electron(electron_zip, work / APP, "electron.exe", f"{APP}.exe")
    stage_app(win / "resources" / "app", ROOT / "build" / "native" / "win")
    stage_llama(win / "resources" / "app", "win")
    (win / "LICENSE.txt").write_text(LICENSE_TXT.replace("\n", "\r\n"), encoding="utf-8")
    shutil.copy2(HERE / "icon.ico", win / "resources" / "app" / "icon.ico")
    # icon + version information of the executable
    v4 = ",".join((VERSION.split(".") + ["0"] * 4)[:4])
    rc = work / "app.rc"
    rc.write_text(f'''LANGUAGE 0x09, 0x01
1 ICON "{HERE / 'icon.ico'}"
1 VERSIONINFO
FILEVERSION {v4}
PRODUCTVERSION {v4}
FILEFLAGSMASK 0x3f
FILEFLAGS 0
FILEOS 0x40004
FILETYPE 1
FILESUBTYPE 0
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904b0"
    BEGIN
      VALUE "CompanyName", "PAML AI Assistant"
      VALUE "FileDescription", "{APP}"
      VALUE "FileVersion", "{VERSION}"
      VALUE "InternalName", "{APP}"
      VALUE "LegalCopyright", "GPL-3.0; PAML (c) Ziheng Yang"
      VALUE "OriginalFilename", "{APP}.exe"
      VALUE "ProductName", "{APP}"
      VALUE "ProductVersion", "{VERSION}"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x409, 1200
  END
END
''', encoding="utf-8")
    subprocess.run(["llvm-rc", "-no-preprocess", "-fo", str(work / "app.res"), str(rc)], check=True)
    exe = win / f"{APP}.exe"
    pe_resources.patch(exe, work / "app.res", exe)
    # portable zip
    outdir.mkdir(parents=True, exist_ok=True)
    pz = outdir / f"{APP} {VERSION} win-x64.zip"
    if pz.exists(): pz.unlink()
    with zipfile.ZipFile(pz, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for p in sorted(win.rglob("*")):
            if p.is_file(): z.write(p, f"{APP}/{p.relative_to(win)}")
    # installer
    unlist = work / "uninstall_list.nsh"
    lines = []
    for p in sorted(win.rglob("*"), key=lambda p: -len(p.parts)):
        rel = str(p.relative_to(win)).replace("/", "\\")
        lines.append(f'  Delete "$INSTDIR\\{rel}"' if p.is_file() else f'  RMDir "$INSTDIR\\{rel}"')
    unlist.write_text("\n".join(lines) + "\n", encoding="utf-8")
    setup = outdir / f"{APP} Setup {VERSION}.exe"
    env = dict(os.environ, NSISDIR=str(nsis_dir))
    subprocess.run([str(nsis_dir / "linux" / "makensis"), "-V2", "-INPUTCHARSET", "UTF8",
                    f"-DAPPDIR={win}", f"-DOUTFILE={setup}", f"-DVERSION={VERSION}", f"-DICON={HERE / 'icon.ico'}",
                    f"-DUNLIST={unlist}", str(HERE / "installer.nsi")], check=True, env=env)
    return setup, pz


MAC_FIRST_RUN = f"""{APP} for macOS
==================

1. Drag {APP}.app into Applications.
2. First launch: right-click (Control-click) {APP}.app -> Open -> Open.
   macOS asks this once because the app is not notarised by Apple.
   macOS 15 or later: if there is no "Open" button, try to open the app once, then go to
   System Settings -> Privacy & Security and press "Open Anyway".
   (Alternative, in Terminal:  xattr -dr com.apple.quarantine "/Applications/{APP}.app" )

On the Mac, PAML 4.10.9 runs as native programs inside the app (Apple silicon: the PAML authors'
own macOS release; Intel: compiled from the unmodified sources). If macOS does not let them start,
the app uses its built-in WebAssembly engine instead: identical results, somewhat slower.
Run history and settings are stored in ~/Library/Application Support/{APP}.

{APP} is free software under the GNU GPL v3 or later (see LICENSE.txt inside the app:
{APP}.app/Contents/Resources/LICENSE.txt).
"""


def mac(electron_zip, arch, outdir, work, rcodesign):
    import plistlib
    d = work / f"mac-{arch}"
    if d.exists(): shutil.rmtree(d)
    d.mkdir(parents=True)
    subprocess.run(["unzip", "-q", str(electron_zip), "-d", str(d)], check=True)   # unzip keeps the framework symlinks
    app = d / f"{APP}.app"
    (d / "Electron.app").rename(app)
    res = app / "Contents" / "Resources"
    for p in res.glob("*.lproj"):
        if p.name not in ("en.lproj", "ko.lproj"): shutil.rmtree(p)
    (res / "default_app.asar").unlink()
    (res / "electron.icns").unlink()
    shutil.copy2(HERE / "icon.icns", res / "app.icns")
    nat = ROOT / "build" / "native" / f"mac-{arch}"
    if not all((nat / p).exists() for p in ("codeml", "baseml", "mcmctree")):
        print(f"note: no native PAML for mac-{arch} (build_native.sh): the WebAssembly engine is used"); nat = None
    stage_app(res / "app", nat)
    ll = stage_llama(res / "app", f"mac-{arch}")
    # every Mach-O file is signed on its own first (they are not bundles, so the bundle signature only seals them)
    machos = [res / "app" / "bin" / p for p in ("codeml", "baseml", "mcmctree")] if nat else []
    if ll: machos += [f for f in sorted(ll.iterdir()) if not f.is_symlink() and f.name != "LICENSE" and not f.name.endswith(".txt")]
    for f in machos:
        subprocess.run([str(rcodesign), "sign", str(f)], check=True, stdout=subprocess.DEVNULL)
    lic = LICENSE_TXT if nat else LICENSE_TXT.replace("native programs (resources/app/bin)", "WebAssembly (in the page)")
    if nat and arch == "arm64":
        lic = lic.replace("compiled from the unmodified sources as\nnative programs (resources/app/bin)",
                          "as native programs (resources/app/bin; the macOS arm64\nrelease binaries of PAML 4.10.9 from its GitHub release)")
    (res / "LICENSE.txt").write_text(lic.replace("%APPDATA%\\" + APP, "~/Library/Application Support/" + APP), encoding="utf-8")
    shutil.copy2(d / "LICENSES.chromium.html", res / "LICENSES.chromium.html")
    pl = app / "Contents" / "Info.plist"
    info = plistlib.loads(pl.read_bytes())
    info.pop("ElectronAsarIntegrity", None)           # default_app.asar is gone; the app is a plain folder
    info.update(CFBundleDisplayName=APP, CFBundleName=APP, CFBundleIdentifier="org.pamlaiassistant.app",
                CFBundleIconFile="app.icns", CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION,
                LSApplicationCategoryType="public.app-category.education",
                NSHumanReadableCopyright="GPL-3.0 · PAML (c) Ziheng Yang")
    for k in ("NSAudioCaptureUsageDescription", "NSBluetoothAlwaysUsageDescription", "NSBluetoothPeripheralUsageDescription",
              "NSCameraUsageDescription", "NSMicrophoneUsageDescription"):
        info.pop(k, None)                              # the app never asks for these
    pl.write_bytes(plistlib.dumps(info))
    for h in (app / "Contents" / "Frameworks").glob("*.app"):   # helpers: name their executable so the bundle seal includes them
        hp = h / "Contents" / "Info.plist"; hi = plistlib.loads(hp.read_bytes())
        hi.setdefault("CFBundleExecutable", h.stem); hp.write_bytes(plistlib.dumps(hi))
    # ad-hoc signature over the whole bundle (nested frameworks and helpers first); required on Apple silicon
    subprocess.run([str(rcodesign), "sign", str(app)], check=True, stdout=subprocess.DEVNULL)
    outdir.mkdir(parents=True, exist_ok=True)
    (d / "How to open on macOS.txt").write_text(MAC_FIRST_RUN, encoding="utf-8")
    z = outdir / f"{SLUG}-{VERSION}-mac-{arch}.zip"
    if z.exists(): z.unlink()
    subprocess.run(["zip", "-qry9", str(z), f"{APP}.app", "How to open on macOS.txt"], cwd=d, check=True)   # -y: keep symlinks
    return z


def linux(electron_zip, outdir):
    d = unpack_electron(electron_zip, outdir / "linux-x64", "electron", "paml-ai-assistant")
    stage_app(d / "resources" / "app", ROOT / "build" / "native" / "linux")
    stage_llama(d / "resources" / "app", "linux")
    return d


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--electron-win"); ap.add_argument("--linux"); ap.add_argument("--nsis", default=os.environ.get("NSISDIR"))
    ap.add_argument("--mac-arm64"); ap.add_argument("--mac-x64"); ap.add_argument("--rcodesign", default=shutil.which("rcodesign") or "rcodesign")
    a = ap.parse_args()
    outdir = ROOT / "dist" / "desktop"; work = ROOT / "build" / "desktop"; work.mkdir(parents=True, exist_ok=True)
    if a.linux: print("linux:", linux(a.linux, outdir))
    for arch, z in (("arm64", a.mac_arm64), ("x64", a.mac_x64)):
        if z: f = mac(z, arch, outdir, work, a.rcodesign); print(f, f"{f.stat().st_size / 1e6:.1f} MB")
    if a.electron_win:
        setup, pz = windows(a.electron_win, pathlib.Path(a.nsis), outdir, work)
        for f in (setup, pz): print(f, f"{f.stat().st_size / 1e6:.1f} MB")
