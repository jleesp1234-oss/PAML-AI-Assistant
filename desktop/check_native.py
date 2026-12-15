"""Check native PAML programs against reference values (used for the macOS builds, which cannot be run where the
app is built; see .github/workflows/macos-check.yml).

  python3 desktop/check_native.py <folder with codeml, baseml, mcmctree> <PAML 4.10.9 examples folder> [--write-ref] [--no-path]

1. Start-up: each program, given a control file that does not exist, prints PAML's version and its file error
   (the same check the desktop app makes before it uses native programs).
2. codeml branch-site test, lysozyme data of the app (colobine lineage #1): H1 and H0 log-likelihoods.
3. MCMCtree approximate likelihood, PAML's DatingSoftBound example: usedata = 3 (mcmctree starts baseml itself,
   found through PATH, as in the app): out.BV; then usedata = 2 with the reference in.BV, a short chain and a fixed
   seed: the posterior mean root age.
Reference values come from the Linux native build (desktop/build_native.sh), written with --write-ref.
"""
import json, os, pathlib, re, shutil, subprocess, sys, tempfile

NO_PATH = "--no-path" in sys.argv
if NO_PATH: sys.argv.remove("--no-path")
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
REF = HERE / "check_native_ref.json"
INBV = HERE / "check_native_inBV.txt"
TOL_LNL = 1e-4          # log-likelihood, absolute
TOL_BV = 2e-3           # in.BV numbers, relative (the Hessian is printed with 4 significant digits, and its last
                        # digit varies between runs of the same program)
TOL_AGE = 0.02          # posterior mean root age of the short chain, relative

BS_CTL = """seqfile = ../lyso.nuc
treefile = ../lyso.trees
outfile = mlc
noisy = 0
verbose = 0
runmode = 0
seqtype = 1
CodonFreq = 2
clock = 0
model = 2
NSsites = 2
icode = 0
fix_kappa = 0
kappa = 2
fix_omega = {fix}
omega = {w}
cleandata = 0
"""


def run(bindir, prog, ctl, cwd, timeout=3600):
    # --no-path: PATH is left alone, so mcmctree must start baseml/codeml from its own folder (the Windows build does,
    # desktop/win_spawn.c); otherwise the programs' folder is put first on PATH, as the app does
    env = dict(os.environ) if NO_PATH else dict(os.environ, PATH=str(bindir) + os.pathsep + os.environ.get("PATH", ""))
    p = subprocess.run([str(pathlib.Path(bindir) / prog), ctl], cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)
    return p.returncode, p.stdout.decode("latin1")


def lnl(mlc):
    m = re.search(r"lnL\(ntime:\s*\d+\s+np:\s*\d+\):\s*(-?\d+\.\d+)", mlc)
    return float(m.group(1)) if m else None


def main():
    if len(sys.argv) < 3: sys.exit(__doc__)
    bindir = pathlib.Path(sys.argv[1]).resolve(); ex = pathlib.Path(sys.argv[2]).resolve()
    write = "--write-ref" in sys.argv
    work = pathlib.Path(tempfile.mkdtemp(prefix="pamlcheck-"))
    got, ok = {}, True
    try:
        # 1 start-up
        for p in ("codeml", "baseml", "mcmctree"):
            code, out = run(bindir, p, "__selftest__.ctl", work, 60)
            good = "__selftest__.ctl" in out
            print(f"start-up {p}: {'ok' if good else 'FAILED'} (exit {code}) {out.strip().splitlines()[0] if out.strip() else ''}")
            ok &= good
        # 2 codeml branch-site
        shutil.copy(ROOT / "src" / "example_lysozymeLarge.nuc", work / "lyso.nuc")
        shutil.copy(ROOT / "src" / "example_lysozymeLarge.trees", work / "lyso.trees")
        for name, fix, w in (("H1", 0, 1.5), ("H0", 1, 1)):
            d = work / name; d.mkdir()
            (d / "bs.ctl").write_text(BS_CTL.format(fix=fix, w=w))
            run(bindir, "codeml", "bs.ctl", d)
            got[f"bs_{name}"] = lnl((d / "mlc").read_text(encoding="latin1")) if (d / "mlc").exists() else None
            print(f"codeml branch-site {name}: lnL = {got[f'bs_{name}']}")
        # 3 mcmctree, usedata 3 then 2
        d = work / "dating"; shutil.copytree(ex / "DatingSoftBound", d)
        ctl = (d / "mcmctree.ctl").read_text()
        def setv(t, k, v): return re.sub(rf"(?m)^(\s*{k}\s*=\s*)[^*\n]*", lambda m: m.group(1) + v + " ", t)
        for k, v in (("seed", "12345"), ("burnin", "2000"), ("sampfreq", "2"), ("nsample", "4000"), ("checkpoint", "0"), ("print", "1")):
            ctl = setv(ctl, k, v)
        (d / "mc3.ctl").write_text(setv(ctl, "usedata", "3"))
        code, out = run(bindir, "mcmctree", "mc3.ctl", d)
        if not (d / "out.BV").exists(): print("mcmctree usedata = 3: no out.BV\n" + out[-2000:]); ok = False
        else:
            got["bv"] = [float(x) for x in re.findall(r"-?\d+\.\d+(?:e[-+]?\d+)?", (d / "out.BV").read_text())[:60]]
            print(f"mcmctree usedata = 3: out.BV with {len(got['bv'])} numbers checked")
            # the chain uses the reference in.BV, so that only mcmctree itself is compared (out.BV varies slightly
            # between runs because baseml's starting values do)
            if write: shutil.copy(d / "out.BV", INBV)
            shutil.copy(INBV, d / "in.BV")
            (d / "mc2.ctl").write_text(setv(ctl, "usedata", "2"))
            code, out = run(bindir, "mcmctree", "mc2.ctl", d)
            m = re.search(r"(?m)^\s*t_n8\s+(\d+\.\d+)", (d / "out.txt").read_text(encoding="latin1")) if (d / "out.txt").exists() else None
            got["root_age"] = float(m.group(1)) if m else None
            print(f"mcmctree usedata = 2: posterior mean root age t_n8 = {got['root_age']}")
        if write:
            REF.write_text(json.dumps(got, indent=1)); print(f"reference written to {REF}"); return 0
        ref = json.loads(REF.read_text())
        for k in ("bs_H1", "bs_H0"):
            good = got.get(k) is not None and abs(got[k] - ref[k]) <= TOL_LNL
            print(f"{k}: {got.get(k)} vs reference {ref[k]}: {'ok' if good else 'DIFFERENT'}"); ok &= good
        bv, rbv = got.get("bv") or [], ref["bv"]
        bad = [i for i, (a, b) in enumerate(zip(bv, rbv)) if abs(a - b) > TOL_BV * abs(b) + 1e-6]
        good = len(bv) == len(rbv) and not bad
        print(f"out.BV: {'ok' if good else f'DIFFERENT at {bad[:10]}'}"); ok &= good
        ra = got.get("root_age")
        good = ra is not None and abs(ra - ref["root_age"]) <= TOL_AGE * ref["root_age"]
        print(f"root age: {ra} vs reference {ref['root_age']}: {'ok' if good else 'DIFFERENT'}"); ok &= good
        print("ALL CHECKS PASSED" if ok else "SOME CHECKS FAILED")
        return 0 if ok else 1
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
