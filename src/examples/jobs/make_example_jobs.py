"""Build the precomputed example jobs (Branch and Clade result pages) from native codeml runs.

1. In the app, load the example on Prepare with the "branch" or "clade" kind (loadPrepExample('branch'|'clade'))
   and save P.plan as JSON: {"branch": {files, runs, gene}, "clade": {...}}.
2. Run every plan with native codeml 4.10.9: for each run, codeml <ctlName> inside <rundir>/<kind>/out/<key>/,
   with the plan's input files in <rundir>/<kind>/.
3. python3 make_example_jobs.py plans.json <rundir>   ->  writes mx_branch.json and mx_clade.json here.
"""
import json, re, sys, pathlib
HERE = pathlib.Path(__file__).parent
plans, rundir = json.load(open(sys.argv[1])), pathlib.Path(sys.argv[2])
SETTINGS = {"CodonFreq": 7, "icode": 0, "cleandata": 0, "fixBL": 0, "split": True, "estFreq": 0, "method": 0}
for kind in ("branch", "clade"):
    pl = plans[kind]; runs = []
    for r in pl["runs"]:
        d = rundir / kind / "out" / r["key"]
        mlc = (d / "mlc").read_text()
        m = re.findall(r"lnL\(ntime:\s*\d+\s+np:\s*(\d+)\):\s*(-?\d+\.\d+)", mlc)
        if not m or "Time used" not in mlc: sys.exit(f"{d}: unfinished run")
        out = {"mlc": mlc}
        if r["role"] == "cl_C": out["rst"] = (d / "rst").read_text()   # BEB for clade model C
        runs.append({**r, "status": "done", "outputs": out, "lnL": float(m[-1][1]), "np": int(m[-1][0]), "exit": 0, "ms": 0})
    job = {"name": pl["gene"], "status": "done", "engine": "4.10.9 (native)",
           "analyses": {"branch": kind == "branch", "bs": False, "site": False, "clade": kind == "clade"},
           "cladeTypes": 1, "files": {k: v for k, v in pl["files"].items() if not k.startswith("ctl/")},
           "prot": None, "protSrc": None, "codonSrc": "Example · Mx genes, 10 mammals + 2 birds (PAML tutorial)",
           "settings": SETTINGS, "runs": runs}
    (HERE / f"mx_{kind}.json").write_text(json.dumps(job, indent=0))
    print(kind, [(r["key"], r["lnL"]) for r in runs])
