# PAML tutorials on GitHub (abacus-gene/paml-tutorial, GPL-3.0): the README.md files copied into paml-tutorial/
# (commit in paml-tutorial/SOURCE.txt) are split at their headings into knowledge-base entries.
#   python3 pamltut.py   → pamltut.json
import json, pathlib, re

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "paml-tutorial"
REPO = "https://github.com/abacus-gene/paml-tutorial/blob/main/"
DOCS = {  # file → (tutorial title, authors and year as cited by the tutorial)
    "README.md": ("PAML tutorials: overview", "PAML team"),
    "positive-selection/README.md": ("Positive selection with CODEML", "Álvarez-Carretero, Kapli & Yang 2023"),
    "positive-selection/00_data/README.md": ("Positive selection · data (Mx genes)", "Álvarez-Carretero, Kapli & Yang 2023"),
    "positive-selection/01_protocol_analyses/00_homogenous_model/README.md": ("Positive selection · M0", "Álvarez-Carretero, Kapli & Yang 2023"),
    "positive-selection/01_protocol_analyses/01_site_models/README.md": ("Positive selection · site models", "Álvarez-Carretero, Kapli & Yang 2023"),
    "positive-selection/01_protocol_analyses/02_branch_models/README.md": ("Positive selection · branch models", "Álvarez-Carretero, Kapli & Yang 2023"),
    "positive-selection/01_protocol_analyses/03_branchsite_models/README.md": ("Positive selection · branch-site models", "Álvarez-Carretero, Kapli & Yang 2023"),
    "positive-selection/02_extra_analyses/README.md": ("Positive selection · extra analyses", "Álvarez-Carretero, Kapli & Yang 2023"),
    "intro-mcmc/README.md": ("Bayesian inference with MCMC (R tutorial)", "PAML tutorials; based on Nascimento, dos Reis & Yang"),
    "mcmctree-approxlnL-aa/README.md": ("MCMCtree with amino acids and the approximate likelihood", "Álvarez-Carretero 2024"),
    "mcmctree-approxlnL-aa/03_TreeViewer_plots/README.md": ("MCMCtree · TreeViewer plots", "Álvarez-Carretero 2024"),
}
from mdsplit import split_md, slug

entries = []
for rel, (title, who) in DOCS.items():
    text = (SRC / rel).read_text(encoding="utf-8")
    entries += split_md(text, "pamltut", title, who, lambda h, rel=rel: REPO + rel + ("#" + slug(h) if h else ""))
json.dump(entries, open(HERE / "pamltut.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(entries), "paml-tutorial entries,", sum(len(e["a"]) for e in entries), "characters")
