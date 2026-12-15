# PAML Wiki (github.com/abacus-gene/paml/wiki; © Ziheng Yang, GNU GPL v3): the Markdown pages copied into paml-wiki/
# (commit in paml-wiki/SOURCE.txt) are split at their headings into knowledge-base entries.
#   python3 wiki.py   → wiki.json
import json, pathlib
from mdsplit import split_md, slug

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "paml-wiki"
BASE = "https://github.com/abacus-gene/paml/wiki/"
PAGES = {"HOME": "Home", "Overview": "Overview", "Installation": "Installation", "Data-formatting": "Data formatting",
         "Substitution-models": "Substitution models", "BASEML": "BASEML", "BASEMLG": "BASEMLG", "CODEML": "CODEML",
         "MCMCtree": "MCMCtree", "Infinitesites": "Infinitesites", "Evolver": "Evolver", "yn00": "yn00"}
entries = []
for page, title in PAGES.items():
    text = (SRC / f"{page}.md").read_text(encoding="utf-8")
    entries += split_md(text, "wiki", f"PAML Wiki · {title}", "Z. Yang and the PAML team",
                        lambda h, page=page: BASE + page + ("#" + slug(h) if h else ""))
json.dump(entries, open(HERE / "wiki.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(entries), "PAML Wiki entries,", sum(len(e["a"]) for e in entries), "characters")
