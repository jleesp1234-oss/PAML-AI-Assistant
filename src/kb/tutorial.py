"""MCMCtree tutorials (dos Reis, Álvarez-Carretero & Yang, 2017; doc/MCMCtree.Tutorials.pdf in the PAML
distribution, GPL-3.0) → tutorial.json, one entry per step of each tutorial.

    pdftotext MCMCtree.Tutorials.pdf tutorial_raw.txt      # plain mode (no -layout)
    python3 tutorial.py tutorial_raw.txt

The tutorials were written for PAML 4.9e; the app says so next to every entry.
"""
import json, pathlib, re, sys

raw = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "tutorial_raw.txt").read_text()
raw = raw.replace("\f", "\n")
lines = [l for l in raw.split("\n") if not re.fullmatch(r"\s*\d{1,2}\s*", l)]          # page numbers
text = "\n".join(lines)
text = re.sub(r"(\w)-\n([a-z])", r"\1\2", text)                                        # hyphenated line ends
text = text.split("\nReferences\n")[0]

# (start anchor, category, title, alternative phrasings, keywords)
PARTS = [
    ("MCMCTree performs Bayesian estimation", "Introduction", "What the MCMCtree tutorials cover and what you need before starting",
     ["MCMCtree tutorial", "how to start with MCMCtree", "getting started with divergence time estimation"], ["tutorial", "mcmctree", "installation", "path"]),
    ("Tutorial 1: Divergence time of apes", "Tutorial 1: Divergence time of apes", "Tree file with fossil calibrations for MCMCtree",
     ["how to write calibrations in the tree file", "soft bounds in the tree file", "time unit of 100 million years", "root age calibration"], ["calibration", "fossil", "soft bound", "tree file", "RootAge", "time unit"]),
    ("The control file “mcmctree.ctl” contains", "Tutorial 1: Divergence time of apes", "The mcmctree.ctl control file: seed, data, usedata, clock, RootAge and model",
     ["what does usedata mean", "which clock model to use in MCMCtree", "independent rates vs correlated rates", "random seed in MCMCtree"], ["mcmctree.ctl", "seed", "ndata", "usedata", "clock", "RootAge", "model", "alpha"]),
    ("cleandata = 0 means", "Tutorial 1: Divergence time of apes", "The mcmctree.ctl control file: cleandata, BDparas, rate priors, finetune and chain length",
     ["how to set rgene_gamma", "how to set sigma2_gamma", "how long should the MCMC run", "burnin sampfreq nsample", "birth-death process prior"], ["cleandata", "BDparas", "rgene_gamma", "sigma2_gamma", "finetune", "burnin", "sampfreq", "nsample"]),
    ("We are now ready to run the program", "Tutorial 1: Divergence time of apes", "Running MCMCtree: auto-finetune and acceptance proportions",
     ["how to run mcmctree", "what do the acceptance proportions mean", "finetune step sizes", "screen output of MCMCtree"], ["run", "acceptance", "finetune", "nsteps", "screen output"]),
    ("Once the MCMC has finished", "Tutorial 1: Divergence time of apes", "MCMCtree output files and checking convergence between two runs",
     ["how to check convergence in MCMCtree", "compare two MCMC runs", "out.txt mcmc.txt FigTree.tre", "plot posterior times of run 1 against run 2", "infinite-sites plot"], ["out.txt", "mcmc.txt", "FigTree", "convergence", "posterior", "HPD", "infinite sites"]),
    ("Now, open the “mcmctree.ctl” file and change the usedata variable", "Tutorial 1: Divergence time of apes", "Running MCMCtree without data to check the time prior (usedata = 0)",
     ["how to check the prior in MCMCtree", "effective prior", "the prior does not match the calibrations", "sampling from the prior"], ["prior", "usedata 0", "effective prior", "calibration", "time prior"]),
    ("Tutorial 2: Divergence time of apes with approximate likelihood", "Tutorial 2: Approximate likelihood", "Approximate likelihood, step 1: branch lengths, gradient and Hessian (usedata = 3)",
     ["how to compute the Hessian for MCMCtree", "what is out.BV", "approximate likelihood calculation", "usedata = 3"], ["approximate likelihood", "Hessian", "gradient", "out.BV", "rst2", "usedata 3", "baseml"]),
    ("Return to the parent directory", "Tutorial 2: Approximate likelihood", "Approximate likelihood, step 2: MCMC with in.BV (usedata = 2)",
     ["how to use in.BV", "rename out.BV to in.BV", "usedata = 2", "approximate method with the strict clock"], ["in.BV", "usedata 2", "approximate likelihood", "strict clock"]),
    ("Tutorial 3: Changing the time scale", "Tutorial 3: Changing the time scale", "Changing the time scale: how the rate priors must change",
     ["time unit 1 Myr or 100 Myr", "how to change the time unit in MCMCtree", "rescale rgene_gamma when the time unit changes"], ["time scale", "time unit", "rgene_gamma", "sigma2_gamma", "rate prior"]),
    ("The sample proportion in the birth-death prior", "Tutorial 3: Changing the time scale", "Changing the time scale: control files for clock = 2 and clock = 3",
     ["sigma2 prior under the correlated rates model", "time scale with correlated rates"], ["clock 3", "correlated rates", "sigma2_gamma", "time scale"]),
    ("Tutorial 4: Approximate likelihood with protein data", "Tutorial 4: Protein data", "Approximate likelihood with protein data (WAG+Gamma Hessian with codeml)",
     ["MCMCtree with amino acid data", "protein alignment in MCMCtree", "wag.dat for the Hessian", "codeml Hessian for MCMCtree"], ["protein", "amino acid", "WAG", "wag.dat", "codeml", "Hessian", "in.BV"]),
    ("Tutorial 5: MCMC estimation of times with infinitely many sites", "Tutorial 5: Infinite sites", "Infinite-sites analysis under the clock (Infinitesites program)",
     ["what is the infinite-sites limit", "Infinitesites program", "uncertainty from fossil calibrations"], ["infinite sites", "Infinitesites", "clock", "FixedDsClock1"]),
    ("(2) Estimation with relaxed clocks", "Tutorial 5: Infinite sites", "Infinite-sites analysis with relaxed clocks and several loci",
     ["infinite sites with relaxed clock", "infinitely many loci"], ["infinite sites", "relaxed clock", "loci", "Infinitesites"]),
]

starts = []
for anchor, *_ in PARTS:
    i = text.find(anchor)
    if i < 0: raise SystemExit(f"anchor not found: {anchor}")
    starts.append(i)
assert starts == sorted(starts), "anchors out of order"
starts.append(len(text))

# equations that pdftotext cannot render (Tutorial 3), written out in plain text; marked as such
EQ = ("[Equations from the PDF, written out:] Under the independent-rates model (clock = 2) the rate r follows a "
      "log-normal distribution with mean E(r) = µ and variance Var(r) = (exp(σ²) − 1) µ², where σ² is the variance of log(r). "
      "If the time scale changes by a factor k (t′ = kt), the rate becomes r′ = r/k, with E(r′) = µ/k and "
      "Var(r′) = (exp(σ²) − 1) µ²/k², so r′ is log-normally distributed with parameters σ² and µ′ = µ/k.")

out = []
for k, (anchor, cat, q, alt, kw) in enumerate(PARTS):
    a = text[starts[k]:starts[k + 1]].strip()
    if cat.startswith("Tutorial 3") and "In the independent rates model" in a[:200]:
        i = a.index("It is easy to see that r0 is log-normally distributed")
        j = a.index("\n", i)
        a = EQ + a[j:]
    a = a.split("\nFor comments and questions about this tutorial")[0]     # contact address at the end
    a = re.sub(r"^Tutorial \d+:[^\n]*\n(calculation\n)?", "", a)      # the heading itself is the category
    a = re.sub(r"\n{3,}", "\n\n", a)
    out.append({"src": "tutorial", "cat": cat, "q": q, "a": a, "alt": alt, "kw": kw})

dst = pathlib.Path(__file__).parent / "tutorial.json"
dst.write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(f"{len(out)} entries → {dst}", [len(e["a"]) for e in out])
