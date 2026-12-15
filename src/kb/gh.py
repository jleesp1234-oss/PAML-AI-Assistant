# Build Q&A entries from GitHub issues of abacus-gene/paml (downloaded with fetch_paml_issues_v2.py).
# Each entry: short "In short" note (written for PAML AI Assistant, codeml issues), an excerpt of the question,
# excerpts of the replies (maintainers in full up to a limit), and a link to the thread.
import json, re, sys
SRC = sys.argv[1] if len(sys.argv) > 1 else "paml_issues.json"
OUT = sys.argv[2] if len(sys.argv) > 2 else "github.json"
MAINT = {"ziheng-yang": "Ziheng Yang", "sabifo4": "Sandra Álvarez-Carretero"}

SHORT = {
 92: "codeml accepts multifurcating trees (polytomies). The maximum number of descendants per node is MAXNSONS (10) in codeml.c; edit it and recompile if you need more.",
 89: "Every column contained gaps or missing data, so with cleandata = 1 nothing was left. Use cleandata = 0, or check the alignment.",
 85: "The clade model D crash came from a memory request larger than 2 GB (an int overflow), fixed on the dev branch. Branch lengths and bootstrap values in the tree also interfere with branch labels and should be removed.",
 84: "Scripts for running and summarising many genes are in the paml-tutorial `positive-selection` repository and in the FigShare files of the genome-wide dN/dS beginner's guide.",
 79: "Answered in the PAML Google group (link in the thread).",
 67: "“end of tree file” can be ignored if the results look right; put the header line (number of sequences and number of trees, e.g. `13 1`) at the top of the tree file to get rid of it.",
 63: "If the branch-site LRT is not significant, do not interpret the BEB sites: codeml prints BEB output whatever the LRT result.",
 62: "Branch-site and site models (model, NSsites, CodonFreq) work only with codon data (seqtype = 1). Use the CDS / codon alignment, not amino acids.",
 57: "A fully conserved site can receive a high posterior probability when the parameter estimates are extreme (e.g. a class with ω > 1 at a very high proportion). NEB is discouraged; rely on BEB, check the input formats and follow the 2023 beginner's guide.",
 56: "The tree file lacked the header line (`nseq  1`) and contained branch lengths; add the header and remove the lengths.",
 55: "Root or unroot the Newick tree in a text editor or a tree viewer (FigTree, TreeViewer), save it as Newick, remove branch lengths and add the header line. For clock = 0 codeml expects an unrooted tree (a trifurcation at the base).",
 53: "Some versions asked for a tree file with runmode = −2 (a bug). Workaround: point treefile to an empty file.",
 49: "No input files were provided, so it was not resolved in the thread. Identical lnL under model A and its null usually means ω₂ was estimated at 1 or the foreground mark (#1) was missing from the tree.",
 48: "BEB is described in Yang, Wong & Nielsen (2005); how to run and read it is shown in the 2023 beginner's guide (Álvarez-Carretero et al.) and its tutorial repository.",
 40: "“did 253 / 253 patterns” is a progress message, not an error. The real problem was the tree-file header (`9 1293` instead of `9 1`).",
 39: "“Error: EOF?” while reading sequences: the PHYLIP header promises more sequences than the file contains. A later “file rst2 not found” report was linked to an interleaved alignment format.",
 37: "mcmctree needs the header line (number of species, number of trees) in the tree file.",
 36: "“error: end of tree file” after updating to 4.10.7: add the PHYLIP-style header (`6 1` for 6 sequences, 1 tree) to the tree file.",
 35: "codeml M8 crashing on Apple M1 with 4.10.7 was fixed in 4.10.8.",
 34: "codeml's optimiser is not guaranteed to find the global optimum: run analyses several times and keep the highest lnL. cleandata changes the data; method and fix_blength only change the optimisation and should in theory give the same result.",
 30: "“# seqs in tree file does not match. Read as the nexus format.” came from an outdated source archive of 4.10.6; fixed in 4.10.7.",
 28: "Same bug as #30, fixed in 4.10.7.",
 27: "M8 failed to converge in builds from the 4.10.6 source archive because of poor initial branch lengths; current versions are fine. Try Small_Diff and method, and run several times keeping the highest lnL.",
 26: "Answered in the PAML Google group (link in the thread).",
 25: "Segmentation fault with ~500 sequences was fixed in 4.10.7; on clusters you may also need to request more memory.",
 23: "ω = 999 means no synonymous changes on that branch (like zero heads in a few coin tosses). The LRT is fine, but do not interpret the ω value literally.",
 21: "Running several NSsites models in one go printed only M0 because of the 4.10.6 archive bug; fixed in 4.10.7.",
 20: "Likelihood programs treat alignment gaps as ambiguities, so reconstructed ancestors have no gaps; infer gaps separately (e.g. 0/1 coding and parsimony).",
 18: "With runmode = −2 a tree file should not be needed; the wrong error check was fixed.",
 17: "Root-to-tip dN/dS is not provided; branch models give ω per branch.",
 16: "dS is the number of synonymous substitutions per synonymous site, so it can exceed 1; very large values (e.g. 26) indicate saturation or estimation problems.",
 9: "Avoid using numbers as sequence names.",
 8: "The distance matrix printed changes per sequence instead of per site; fixed.",
}

BOILER = re.compile(r"As explained in \[?the PAML Wiki\]?.*?(?:find below some guideli\w+ to answer your ques\w+\.|question\)\.|use the \[?PAML discussion group\]?[^.]*\.)", re.S)
def clean(t, limit):
    t = t or ""
    t = re.split(r"\n-{2,} ?Replied Message|\n发件人|\nFrom: |\n— ?\nReply to this email", t)[0]
    t = re.sub(r"^>.*$", "", t, flags=re.M)                      # quoted replies
    t = BOILER.sub("", t)
    t = re.sub(r"```.*?```", lambda m: " `[code]` " if len(m.group(0)) > 400 else " `" + re.sub(r"\s+", " ", m.group(0).strip("`").strip())[:300] + "` ", t, flags=re.S)
    t = re.sub(r"!\[[^\]]*\]\([^)]*\)|<img[^>]*>", "[image]", t)
    t = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1", t)     # keep link text only
    t = re.sub(r"\*\*\*@\*\*\*\.?\w*", "", t)
    t = re.sub(r"[ \t]+", " ", t); t = re.sub(r"\n\s*\n+", "\n\n", t).strip()
    if len(t) > limit: t = t[:limit].rsplit(" ", 1)[0] + " …"
    return t

def prog(text):
    s = text.lower()
    for k in ("mcmctree", "baseml", "evolver", "pamp", "yn00", "codeml"):
        if k in s: return k
    return "PAML"

issues = json.load(open(SRC, encoding="utf-8"))
out = []
for x in issues:
    if x.get("is_pull_request") or not x.get("comments"): continue
    cs = x["comments"]
    parts = []
    if x["number"] in SHORT: parts.append("**In short:** " + SHORT[x["number"]])
    q = clean(x["body"], 600)
    if q: parts.append("**Question:** " + q)
    # replies: substantive PAML-team answers first (procedural one-liners dropped), community replies otherwise
    cl = [(c, clean(c["body"], 1500 if c["author"] in MAINT else 400)) for c in cs]
    team = [(c, t) for c, t in cl if c["author"] in MAINT and t]
    long_team = [(c, t) for c, t in team if len(t) > 260] or team[-1:]
    pick = long_team[-3:] if long_team else [(c, t) for c, t in cl if t and c["author"] != x.get("author")][:3]
    if not pick: pick = [(c, t) for c, t in cl if t][:2]
    for c, t in pick:
        who = f"{MAINT[c['author']]} (PAML team)" if c["author"] in MAINT else c["author"]
        parts.append(f"**{who}:** {t}")
    if len(cs) > len(pick): parts.append(f"({len(cs)} replies in total — open the thread on GitHub for the full discussion.)")
    out.append({"src": "github", "id": f"issue{x['number']}", "num": x["number"], "url": x["url"],
                "cat": prog(x["title"] + " " + x["body"]), "q": x["title"].strip(), "a": "\n\n".join(parts)})
json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(out), "GitHub entries;", sum(1 for o in out if o["num"] in SHORT), "with short notes;", sum(len(o["a"]) for o in out), "chars")
