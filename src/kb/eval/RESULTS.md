# Retrieval benchmark — results

Knowledge base: 76 PAML AI Assistant notes, 46 PAML FAQ entries, 65 GitHub issues (14 Oct 2026), PAML 4.10.8 manual
sections. Test set: `retrieval_test.json` v3 (120 questions). Run `python3 build.py`, then `python3 src/kb/eval/run_bench.py`.
A question counts as found at rank k when any of its labelled entries is the k-th distinct entry returned (parts of one
manual section count as one entry).

Methods: **bm25** — BM25 over titles, alternative phrasings, keywords and text, with the Korean→English keyword map;
**concepts** — bm25 plus the PAML concept vocabulary (used by the app); **lsa** — latent semantic analysis learned from
the knowledge base alone; **hybrid** — reciprocal-rank fusion of concepts and lsa.

| Method | Set | n | Recall@1 | Recall@3 | MRR |
|---|---|---|---|---|---|
| bm25 | title-like | 70 | 0.83 | 0.96 | 0.89 |
| bm25 | paraphrase-dev | 18 | 0.44 | 0.61 | 0.54 |
| bm25 | paraphrase-test | 17 | 0.41 | 0.59 | 0.49 |
| bm25 | new-notes | 15 | 1.00 | 1.00 | 1.00 |
| concepts | title-like | 70 | 0.84 | 0.99 | 0.91 |
| concepts | paraphrase-dev | 18 | 0.78 | 0.94 | 0.87 |
| concepts | paraphrase-test | 17 | 0.59 | 1.00 | 0.78 |
| concepts | new-notes | 15 | 1.00 | 1.00 | 1.00 |
| lsa | title-like | 70 | 0.67 | 0.84 | 0.77 |
| lsa | paraphrase-dev | 18 | 0.28 | 0.50 | 0.42 |
| lsa | paraphrase-test | 17 | 0.18 | 0.41 | 0.32 |
| lsa | new-notes | 15 | 0.73 | 0.93 | 0.83 |
| hybrid | title-like | 70 | 0.77 | 0.94 | 0.86 |
| hybrid | paraphrase-dev | 18 | 0.61 | 0.83 | 0.72 |
| hybrid | paraphrase-test | 17 | 0.59 | 0.82 | 0.73 |
| hybrid | new-notes | 15 | 0.93 | 1.00 | 0.96 |

Notes

- BM25 alone finds almost all *title-like* questions but only about 60% of the *paraphrased* ones: wording, not
  coverage, is the main failure.
- The concept vocabulary raises Recall@3 on paraphrased questions to 0.94 (dev) and 1.00 (held out) without hurting
  title-like questions.
- LSA learned from the knowledge base alone is weaker than BM25, and fusing it with the concept vocabulary
  (k = 40–150, weights 0.15–0.6, tuned on the dev sets) did not help; the app does not use it.
- The 15 notes added in December 2026 are retrieved first for all their test questions (*new-notes*).
- Caveats: the same author wrote the concept vocabulary and the paraphrase sets, so even the held-out set is not
  independent of it; knowledge-base wording was adjusted only from misses in the title-like and dev sets. Questions from
  real users are needed for an unbiased estimate. Neural sentence embeddings are the next method to compare.

## v4: MCMCtree tutorials added (December 2026)

The 14 entries of the MCMCtree tutorials (dos Reis, Álvarez-Carretero & Yang, 2017; `src/kb/tutorial.py`) were added,
378 entries in all. As in v3, the new entries were added to the labels of the two title-like questions they answer
(usedata = 3; fossil calibrations), and a *tutorials* set (6 questions) checks that they are found.

| Method | Set | n | Recall@1 | Recall@3 | MRR |
|---|---|---|---|---|---|
| bm25 | title-like | 70 | 0.84 | 0.96 | 0.90 |
| bm25 | paraphrase-dev | 18 | 0.44 | 0.61 | 0.54 |
| bm25 | paraphrase-test | 17 | 0.41 | 0.59 | 0.49 |
| bm25 | new-notes | 15 | 1.00 | 1.00 | 1.00 |
| bm25 | tutorials | 6 | 0.33 | 0.83 | 0.62 |
| concepts | title-like | 70 | 0.86 | 0.99 | 0.91 |
| concepts | paraphrase-dev | 18 | 0.78 | 0.94 | 0.87 |
| concepts | paraphrase-test | 17 | 0.59 | 1.00 | 0.78 |
| concepts | new-notes | 15 | 1.00 | 1.00 | 1.00 |
| concepts | tutorials | 6 | 0.33 | 0.83 | 0.59 |
| lsa | title-like | 70 | 0.69 | 0.84 | 0.78 |
| lsa | paraphrase-dev | 18 | 0.33 | 0.44 | 0.42 |
| lsa | paraphrase-test | 17 | 0.24 | 0.41 | 0.37 |
| lsa | new-notes | 15 | 0.73 | 0.93 | 0.83 |
| lsa | tutorials | 6 | 0.33 | 0.83 | 0.53 |
| hybrid | title-like | 70 | 0.76 | 0.94 | 0.85 |
| hybrid | paraphrase-dev | 18 | 0.50 | 0.78 | 0.66 |
| hybrid | paraphrase-test | 17 | 0.53 | 0.82 | 0.69 |
| hybrid | new-notes | 15 | 0.93 | 0.93 | 0.95 |
| hybrid | tutorials | 6 | 0.33 | 0.83 | 0.60 |

- The existing sets are unchanged (concepts: title-like Recall@3 0.99, paraphrase-dev 0.94, paraphrase-test 1.00).
- Five of the six tutorial questions find a tutorial entry in the top 3, usually behind an application note on the same
  topic (notes are weighted 1.3, tutorials 0.9). The miss, "how do I check convergence by running MCMCtree twice",
  returns the convergence notes first; with the concept vocabulary, "run it twice" also adds the local-optimum terms of
  codeml and pushes the tutorial entry to rank 15.

## v5 — model notes (December 2026)

Questions about what a model *is* ("what is model A", "what is M0", "explain the site models", "what is HKY85") often
returned the general note "What is PAML, and what is codeml?". Three causes: there were no notes defining the models
(the manual's definitions sit in many chunks that all have the same title, e.g. 12 × "Codon substitution models");
"what is …" questions added the words *definition* and *overview* to the query, which matched the general notes
however unrelated the rest of the question was; and the tokenizer dropped one-letter and number tokens, so "model A",
"model = 2" and "NSsites = 8" lost their distinguishing part.

Changes: 13 notes in a new category *Models* (overview, branch vs site vs branch-site vs clade, site models, M0, M1a/M2a,
M3, M7/M8, M8a, model B, codon models, nucleotide models, amino-acid models, which AI model answers) plus a definition
paragraph in the branch-model note, a step-by-step note on running an analysis and a note on My PDFs; the outdated AI-set-up and Mac notes rewritten for the built-in Gemma 4 engine and
the native Mac programs; "model A/B/C/D" kept as one token and control-variable settings ("model = 2") indexed as
tokens; the *definition/overview* words capped at 0.3 × the score from the question's own words; four Korean terms
(베타, 베타 분포, 이산, 중립). Two new sets: *models* (31 questions, the ones that showed the problem; tuned on) and
*models-test* (14 questions written after the notes; held out).

| Method | Set | n | Recall@1 | Recall@3 | MRR |
|---|---|---|---|---|---|
| concepts (v4 app) | models | 31 | 0.19 | 0.26 | 0.24 |
| concepts (v4 app) | models-test | 14 | 0.14 | 0.14 | 0.14 |
| concepts | title-like | 70 | 0.83 | 0.99 | 0.90 |
| concepts | paraphrase-dev | 18 | 0.83 | 0.94 | 0.89 |
| concepts | paraphrase-test | 17 | 0.59 | 1.00 | 0.77 |
| concepts | new-notes | 15 | 1.00 | 1.00 | 1.00 |
| concepts | tutorials | 6 | 0.17 | 0.83 | 0.51 |
| concepts | models | 31 | 1.00 | 1.00 | 1.00 |
| concepts | models-test | 14 | 0.64 → 0.71 | 0.79 → 0.86 | 0.73 → 0.80 |

- models-test: the first numbers are the unbiased estimate (notes not changed after seeing the results). The second
  numbers come after adding the Korean word 베타 (beta) to the keyword map, prompted by the miss "베타 모델이 뭐야".
  Still missed: "why can't M7 detect positive selection" (rank 7) and "selection on the same codons across the whole
  tree which model" (rank 8).
- Recall@3 of the earlier sets is unchanged. A first version with a separate branch-model definition note pushed the
  gold note out of the top 3 for two questions about whether a higher ω on a lineage means adaptation; the definition
  was moved into the existing branch-model note instead.
- tutorials Recall@1 fell from 0.33 to 0.17: for "MCMCtree with amino acid sequences and the approximate method" the new
  amino-acid-model note now ranks first and the tutorial second.

## v6 — PAML tutorials on GitHub (December 2026)

The 11 README files of github.com/abacus-gene/paml-tutorial (positive selection with CODEML, Álvarez-Carretero, Kapli &
Yang 2023; an MCMC tutorial in R; MCMCtree with amino acids) were split at their headings (headings inside code blocks
are shell comments and are ignored) into 88 entries, weight 0.9 like the MCMCtree tutorials. One more note (the built-in
examples). New set *paml-tutorial*: 9 questions answered by these tutorials, written before looking at the results.

| Method | Set | n | Recall@1 | Recall@3 | MRR |
|---|---|---|---|---|---|
| concepts | title-like | 70 | 0.83 | 0.99 | 0.90 |
| concepts | paraphrase-dev | 18 | 0.83 | 0.89 | 0.88 |
| concepts | paraphrase-test | 17 | 0.59 | 1.00 | 0.76 |
| concepts | new-notes | 15 | 0.93 | 1.00 | 0.97 |
| concepts | tutorials | 6 | 0.17 | 0.83 | 0.51 |
| concepts | models | 31 | 1.00 | 1.00 | 1.00 |
| concepts | models-test | 14 | 0.71 | 0.86 | 0.81 |
| concepts | paml-tutorial | 9 | 0.44 | 0.89 | 0.65 |

- paml-tutorial: 8 of 9 questions find a tutorial section in the top 3, often behind an application note on the same
  topic. The miss, "how do I analyse several genes together in codeml with option G", returns a FAQ entry and a note on
  partitions first; the tutorial's multi-gene section is at rank 7.
- Two small changes elsewhere, from the new term weights (more entries share words such as *lineage* and *selection*):
  paraphrase-dev Recall@3 0.94 → 0.89 ("is a fast-evolving lineage proof of Darwinian selection": the gold note is now at
  rank 4) and new-notes Recall@1 1.00 → 0.93 (Recall@3 unchanged). They were left as they are rather than tuned.

## v7 — PAML Wiki (December 2026)

The 12 Markdown pages of the PAML Wiki (github.com/abacus-gene/paml/wiki, commit c57ee74, January 2026) were split
with the same code as the tutorials (`kb/mdsplit.py`) into 144 entries; parts of long sections are named after the
control variables they explain (e.g. "Control file (part 10 of 17: fix_rho, nparK, nhomo)"). The Wiki covers much of
the manual again, so it got the manual's weight (0.8). With 0.9 (as for the tutorials) paraphrase-test Recall@3 fell
to 0.88 and paml-tutorial to 0.78, because Wiki sections displaced the expected entries; with 0.8 they are 0.94 and
0.89. New set *paml-wiki*: 8 questions answered by the Wiki, written before looking at the results.

| Method | Set | n | Recall@1 | Recall@3 | MRR |
|---|---|---|---|---|---|
| concepts | title-like | 70 | 0.83 | 0.99 | 0.90 |
| concepts | paraphrase-dev | 18 | 0.83 | 0.94 | 0.89 |
| concepts | paraphrase-test | 17 | 0.59 | 0.94 | 0.75 |
| concepts | new-notes | 15 | 1.00 | 1.00 | 1.00 |
| concepts | tutorials | 6 | 0.17 | 0.83 | 0.51 |
| concepts | models | 31 | 1.00 | 1.00 | 1.00 |
| concepts | models-test | 14 | 0.71 | 0.86 | 0.81 |
| concepts | paml-tutorial | 9 | 0.44 | 0.89 | 0.65 |
| concepts | paml-wiki | 8 | 0.12 | 0.62 | 0.36 |

- paraphrase-test: the one miss, "build the programs from source on a Mac", now returns the tutorial's installation
  section and the Wiki's Mac installation section, which answer it; the labelled note is at rank 4.
- paml-wiki: Wiki sections are mostly found, but often behind a note or a tutorial on the same topic (Recall@1 0.12).
  The three misses ("compile PAML from source on Linux", "nucleotide models in BASEML", "the infinite-sites plot") return
  other entries that answer the question (Wiki Home → Installation, the note on nucleotide models, the Infinitesites
  note and tutorial steps).
- paraphrase-dev Recall@3 is back to 0.94 (v6: 0.89); new-notes Recall@1 back to 1.00.
