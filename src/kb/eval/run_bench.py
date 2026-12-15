#!/usr/bin/env python3
"""Retrieval benchmark of the Ask PAML knowledge base.

Opens the built web app (dist/paml_ai_assistant.html) in headless Chromium (Playwright) and runs
window.PAMLQA.bench() on retrieval_test.json for each retrieval method:

  bm25       BM25 over titles, alternative phrasings, keywords and text (+ Korean→English keyword map)
  concepts   bm25 + the PAML concept vocabulary (everyday words → PAML terms); used by the app
  lsa        latent semantic analysis of the knowledge base alone (baseline)
  hybrid     reciprocal-rank fusion of concepts and lsa (baseline)

    python3 src/kb/eval/run_bench.py [method …] [--misses SET]
"""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = HERE.parent.parent.parent / "dist" / "paml_ai_assistant.html"
T = json.loads((HERE / "retrieval_test.json").read_text(encoding="utf-8"))
args = sys.argv[1:]; show = args[args.index("--misses") + 1] if "--misses" in args else None
methods = [a for a in args if not a.startswith("--") and a != show] or ["bm25", "concepts", "lsa", "hybrid"]
with sync_playwright() as pw:
    pg = pw.chromium.launch().new_page(); pg.goto(APP.as_uri()); pg.wait_for_timeout(1500)
    print("| Method | Set | n | Recall@1 | Recall@3 | MRR |\n|---|---|---|---|---|---|")
    for m in methods:
        for name in ("title-like", "paraphrase-dev", "paraphrase-test", "new-notes", "tutorials", "models", "models-test", "paml-tutorial", "paml-wiki"):
            qs = [x for x in T["questions"] if x["set"] == name]
            r = pg.evaluate("([s,m])=>window.PAMLQA.bench(s,m)", [qs, m])
            print(f"| {m} | {name} | {r['n']} | {r['recall1']:.2f} | {r['recall3']:.2f} | {r['mrr']:.2f} |")
            if name == show:
                for x in r["miss"]: print("    miss:", x["rank"], x["q"], "->", x["got"])
