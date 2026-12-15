# Curated PAML AI Assistant Q&A. Answers are written for this app; PAML facts follow the PAML 4.10.8 manual.
import json
Q = []
def add(id, cat, q, a, alt=(), kw=(), see=()):
    Q.append({"src": "studio", "id": id, "cat": cat, "q": q, "alt": list(alt), "kw": list(kw), "a": a.strip(), "see": list(see)})

# ---------------- getting started ----------------
add("what", "Getting started", "What does PAML AI Assistant do?", """
PAML AI Assistant is a GUI for PAML codeml and MCMCtree (4.10.9). The desktop app runs the native PAML programs at full speed; the web version runs them compiled to WebAssembly inside the browser.

- **Prepare**: build the codon alignment from a protein alignment + CDS (built-in pal2nal), clean the tree, mark the foreground branch, and write the control files.
- **Run**: run branch models, branch-site models, site models and clade model C in parallel.
- **Results**: branch-site and site-model viewers (LRT, ω distribution, BEB sites on the alignment and on a 3D structure).
- **MCMCtree**: divergence-time estimation with calibrations set by clicking nodes (fossil bounds, or secondary calibrations looked up on timetree.org), two MCMC chains and a prior-only run, and a time tree with 95% HPD bars.
- **Multi-gene summary**: one table with LRTs, BH q-values, ω and BEB sites for many genes.
""", alt=["how do I use this app", "workflow", "getting started", "overview"], kw=["사용법", "어떻게 써", "기능", "뭐하는"])

add("paml", "Basics", "What is PAML, and what is codeml?", """
**PAML** (Phylogenetic Analysis by Maximum Likelihood, by Ziheng Yang) is a package of programs for analysing DNA and protein sequences by maximum likelihood.

- **codeml** fits codon models (and amino-acid models) and is the program used to estimate dN/dS (ω) and test for positive selection: branch models, site models (M0–M8), branch-site models and clade models.
- **baseml** fits nucleotide models; **mcmctree** estimates divergence times by Bayesian dating; **evolver** simulates sequences; **yn00** estimates dN and dS between pairs of sequences by counting methods.

PAML AI Assistant runs codeml (version 4.10.9) for branch-site model A, the site models and clade model C, and mcmctree (with baseml or codeml for its Hessian step) on the MCMCtree tab. Cite PAML as Yang (2007) *Mol Biol Evol* 24:1586–1591.
""", alt=["what is paml", "what is codeml", "definition overview", "phylogenetic analysis by maximum likelihood"], kw=["paml이 뭐", "paml 뭐", "paml이란", "codeml이 뭐", "codeml 뭐", "codeml이란", "코드엠엘", "파믈"], see=["manual:What PAML programs can do"])

add("omega", "Basics", "What is dN/dS (ω)?", """
ω = dN/dS is the ratio of the nonsynonymous substitution rate (per nonsynonymous site) to the synonymous rate (per synonymous site).

- **ω < 1**: purifying (negative) selection — amino-acid changes are removed; most genes and most sites.
- **ω = 1**: neutral evolution.
- **ω > 1**: positive (diversifying) selection — amino-acid changes are favoured.

Averaged over a whole gene and tree, ω is rarely above 1, because most sites are conserved. That is why codeml uses models in which ω varies among sites (site models) or among sites and branches (branch-site models).
""", alt=["what is omega", "how is omega estimated", "dN/dS ratio definition overview", "nonsynonymous synonymous rate ratio", "omega meaning"], kw=["오메가가 뭐", "dn/ds가 뭐", "dnds", "비동의", "동의 치환", "오메가 의미"])

add("possel", "Basics", "What is positive selection, and how does codeml test for it?", """
Positive selection means that amino-acid changes increased fitness, so they spread faster than neutral changes: ω > 1 at the affected sites.

codeml compares a model that allows a class of sites with ω > 1 with a nested model that does not, using a likelihood ratio test:

- **Site models** (M1a vs M2a, M7 vs M8): sites under positive selection across the whole tree.
- **Branch-site model A** vs its null (ω₂ = 1): sites under positive selection on chosen foreground branches.

If the test is significant, BEB posterior probabilities point to the sites.
""", alt=["what is positive selection", "positive selection definition overview", "how to detect positive selection", "adaptive evolution"], kw=["양성선택이 뭐", "양성 선택이 뭐", "양성선택 뜻", "적응 진화"])

add("lrtdef", "Basics", "What is a likelihood ratio test (LRT)?", """
An LRT compares two nested models: the null (simpler) model is a special case of the alternative. The statistic 2ΔlnL = 2 × (lnL_alternative − lnL_null) is compared with a χ² distribution whose degrees of freedom equal the difference in the number of parameters (np). A large 2ΔlnL (small p) means the extra parameters — here, sites with ω > 1 — improve the fit more than expected by chance.
""", alt=["what is LRT", "likelihood ratio test definition overview", "2ΔlnL meaning"], kw=["lrt가 뭐", "우도비 검정", "우도비검정이 뭐", "2δlnl"])

add("howrun", "Getting started", "How do I run a branch-site or site-model analysis here, step by step?", """
1. Open **Prepare** (step 1). Load a codon alignment (**I have a codon alignment**) or build one with **Build with pal2nal** from a protein alignment and the CDS, then load the tree (Newick or NEXUS). Names are matched and codons checked automatically.
2. Under **Analyses**, tick what you want: **Branch-site (Model A)**, **Site models** (M0, M1a, M2a, M3, M7, M8 and optionally M8a), **Branch models** or **Clade model C**.
3. For branch-site, branch and clade models, click the foreground branch on the tree to mark it #1 (**Clade $** marks a whole clade). Site models use the tree without marks.
4. Check **Settings** (CodonFreq, icode for the genetic code, cleandata) and the starting ω values; the defaults follow the PAML manual.
5. Press the run button at the bottom of Prepare. The **Run** tab shows the progress of each model; the runs go in parallel, one per CPU core. You can also **Download ZIP** to run the same control files on a server.
6. When the runs finish, open **Branch-site**, **Site**, **Branch** or **Clade** for the LRTs, p-values, ω and BEB sites.
""", alt=["how do I run the branch-site models", "how to run site models", "how do I run a branch-site test in this app", "steps to run codeml here", "start an analysis", "run codeml workflow"],
kw=["어떻게 돌려", "실행 방법", "돌리는 방법", "분석 방법", "브랜치 사이트 실행", "사이트 모델 실행", "순서"], see=["studio:mark", "studio:what"])

add("mypdfs", "Getting started", "Can I add my own papers (PDFs) to the Q&A?", """
Yes. In **Ask PAML**, press **My PDFs → Add PDF…** and choose one or more PDF files. Their text is extracted on this computer, split into passages by page (running heads, page numbers and the reference list are left out) and searched together with the built-in knowledge base; answers from them show the file name and page.

- The text is stored only in this browser's or this app's storage on this computer; the PDF file itself is not kept. Nothing is uploaded, shared or included in run exports. **Remove** deletes a document's text.
- AI answers: local AI may use the passages. Cloud services (Claude, Gemini, OpenAI) receive them only if you tick **Let AI answers from cloud services use my PDFs**, and then only the matching passages, not whole files.
- Scanned PDFs without a text layer cannot be read: run OCR on them first. Only add documents you are allowed to use.
""", alt=["add my own pdf", "upload papers to the q&a", "my pdfs", "search my own documents", "use my papers in ai answers"],
kw=["내 PDF", "PDF 추가", "논문 추가", "내 논문", "PDF 넣"], see=["studio:aiassist"])

add("examples", "Getting started", "Which example data are built in?", """
The examples come from the PAML tutorials on GitHub (github.com/abacus-gene/paml-tutorial), so you can compare your results with the tutorial's.

- **codeml** (Home → *Example: Mx genes*, or **Load example** on Prepare): the myxovirus resistance (Mx) gene of 10 mammals and 2 birds (data of Hou et al. 2007) from the positive-selection tutorial (Álvarez-Carretero, Kapli & Yang 2023, *Mol Biol Evol* 40:msad041). The duck and chicken branches are marked #1, CodonFreq = 7 (FMutSel) with observed frequencies, as in the tutorial; the protein alignment is loaded too, for site positions in the viewer. The tutorial's branch-site test for this foreground: lnL −11929.074 (model A) vs −11934.040 (null).
- **pal2nal** (switch Prepare to *Build with pal2nal*, then **Load example**): the tutorial's protein alignment (MAFFT) and the unaligned CDS of the same genes. Without filters the built-in pal2nal gives exactly the tutorial's pal2nal output.
- **Branch models and clade model C**: the **Example** button on the Branch and Clade result pages shows finished results for the Mx genes (computed beforehand with native codeml 4.10.9), and *Set up this example on Prepare* loads the same input so you can run it yourself. On Prepare, ticking only *Clade model C* (or only *Branch models*) and pressing **Load example** does the same. Branch example: duck and chicken #1; two-ratio ω₀ = 0.287, ω₁ = 0.711, lnL −12223.886 (as in the tutorial), significant against M0, and ω₁ is significantly below 1. Clade example: the primate clade marked $1 (stem branch and all branches below it); clade model C lnL −11932.143 vs M2a_rel −11939.877, p = 8.4 × 10⁻⁵, the divergent site class (40% of sites) has ω = 0.458 in the other branches and 0.140 in primates. Starting ω 1.5 and 3 reach a lower likelihood peak (−11967.0), a good illustration of why several starting values are run.
- The example trees are **rooted** between mammals and birds, as most tree files are; Prepare unroots them automatically for codeml (clock = 0), which keeps the marks and gives the tutorial's unrooted tree.
- **Result viewers** (*Load example* in Branch-site and Site): the tutorial's own codeml results for the same Mx genes — branch-site model A and its null for the duck and chicken branches, and the site models M0, M1a, M2a, M7 and M8 — with the codon alignment, the protein alignment (Zappo colours) and the tree.
- **MCMCtree** (**Load example** on the MCMCtree tab): 12 mitochondrial proteins of 7 apes from the tutorial on amino-acid data, LG+F+Γ, autocorrelated rates (clock = 3), calibrations B(6, 8) Ma, B(12, 16) Ma and a root of at most 100 Ma. The tutorial's posterior root age is about 16.9 Ma.
""", alt=["example data", "load example", "what is the example", "tutorial example mx gene", "sample data to try", "clade model example", "branch model example", "is there an example for clade model C"],
kw=["예시", "예제", "예제 데이터", "샘플"], see=["studio:howrun"])

add("antivirus", "Getting started", "Antivirus alarm (AhnLab V3, Microsoft Defender) on mcmctree.exe, codeml.exe or baseml.exe", """
codeml.exe, baseml.exe and mcmctree.exe in the desktop app are new, unsigned files that antivirus software does not know yet, so it may block or quarantine one, most often when MCMCtree runs its first step. This is a false alarm: they are compiled from the unmodified PAML 4.10.9 sources.

- Since December 2026, mcmctree.exe starts baseml.exe or codeml.exe from its own folder directly, without cmd.exe, and nothing is copied to or run from the temporary folder — the two patterns antivirus software most often flags. Install the current version first.
- If the app cannot use them, it says so in an orange bar at the top, with the reason and their folder, and runs PAML with the slower WebAssembly engine instead (same results).
- In the antivirus software, restore the file if it was quarantined and add that folder (shown in the orange bar; usually `%LOCALAPPDATA%\\Programs\\PAML AI Assistant\\resources\\app\\bin`) to its exceptions, then press **Check again**.
- AhnLab V3: the exceptions are under *Settings → Scan → Scan exceptions* (the exact names depend on the version); false alarms can be reported to AhnLab's customer support (ask.ahnlab.com).
""", alt=["V3 blocks mcmctree", "antivirus false positive", "Windows Defender quarantined codeml.exe", "native programs blocked", "app uses WebAssembly instead of native"],
kw=["V3", "백신", "안랩", "바이러스", "차단", "오진", "디펜더", "네이티브가 안"], see=["studio:same"])

add("privacy", "Getting started", "Are my sequences uploaded to a server?", """
No. Everything (pal2nal, codeml, plotting) runs in your own browser. Files are not sent anywhere. Run history is kept in this browser's storage (IndexedDB) only, so clearing browser data deletes it — download important results with **Results ZIP**.

The only network requests are the optional **Fetch from RCSB / AlphaFold** buttons in the 3D panel and web fonts.
""", alt=["is my data private", "upload data server", "where is my data stored"], kw=["업로드", "서버", "보안", "개인정보", "데이터 저장"])

add("same", "Getting started", "Is the browser version of codeml the same as native codeml?", """
Yes. The unmodified `codeml.c` and `tools.c` from PAML 4.10.9 are compiled to WebAssembly, so the same input gives the same lnL and estimates as native codeml (checked on test data and on PAML's lysozyme example). Speed is about 0.8× native in the web version; the desktop app runs native PAML executables (the same 4.10.9 sources) at full speed.
""", alt=["webassembly native difference", "accuracy of browser codeml", "same result as command line"], kw=["같은 결과", "네이티브", "정확", "웹어셈블리"])

add("time", "Getting started", "How long does a run take, and what about large data sets?", """
It depends mostly on the number of sequences and codons. A 19-sequence, 130-codon data set takes 1–3 minutes per model; 30–40 sequences with a few hundred codons take several minutes per model. M8 and the branch-site alternative are usually the slowest.

- Runs go in parallel, one per CPU core; set how many with **Parallel runs** next to **Run in browser** on the Prepare tab.
- Keep the tab (or the desktop app's window) open; closing it stops the runs. The desktop app keeps the computer awake while runs are active and runs native PAML, about 25% faster than the web version.
- For dozens of sequences or many genes, use **Download ZIP (to run on a server)** on the Prepare tab and run `run_codeml.sh` on a server, then load the mlc files into the viewers or the multi-gene summary.
""", alt=["runtime too slow", "how long will it take", "large dataset many sequences", "it is taking forever"], kw=["시간", "오래", "느려", "속도", "언제 끝나", "큰 데이터", "서버에서"], see=["faq:My data set is too large. Can I still analyze them?"])

add("stopped", "Getting started", "My run stopped or shows “Stopped”. What happened?", """
Runs live in the open page. If the tab was closed or reloaded, the computer slept, or the browser discarded the tab to save memory, running jobs are marked **Stopped**. Use **Retry failed runs** on the job card; finished runs are kept.

If a run shows **Error**, open it to see the last lines of codeml output. Common causes are a tree whose names do not match the alignment, a stop codon inside a sequence, or a malformed tree.
""", alt=["run failed error", "interrupted run", "retry"], kw=["멈췄", "중단", "에러", "오류", "실패", "다시 실행"])

add("delhist", "Getting started", "How do I delete run history?", """
- **One job**: on the **Run** tab, press **Delete** on the job card, then **Really delete** within 3 seconds. (A running job shows **Stop** instead; stop it first.)
- **Everything finished**: on the **Run** tab, press **Delete finished runs**, then confirm. Running or queued jobs are kept.
- **All data of this page**: clearing the site data for this page in the browser settings also removes the history (and the saved viewer state).

History is stored only in this browser (IndexedDB), so deleting it cannot be undone — download anything you need with **Results ZIP** first.
""", alt=["clear run history", "remove old runs", "delete job"], kw=["삭제", "지우기", "기록 삭제", "히스토리", "실행 기록"])

add("save", "Getting started", "How do I save or share results?", """
- **Results ZIP** (job card): ctl, tree, alignment, mlc/rst files and a summary text for every run.
- **Save results (HTML)** in a viewer: one HTML file with the inputs and settings; opening it restores the view, including a loaded 3D structure. You can send it to someone.
- **Save summary (TXT)**, **Copy/Save TSV** and **Save SVG/PNG** for tables and figures.
- Multi-gene summary: **Copy TSV** or **Save TSV**.
""", alt=["export results", "share with colleague", "download figure"], kw=["저장", "공유", "내보내기", "다운로드", "그림"])

# ---------------- inputs ----------------
add("formats", "Inputs", "Which alignment formats can I use?", """
FASTA, PHYLIP (sequential or interleaved), Clustal, MEGA (`.meg`) and NEXUS (DATA or CHARACTERS block, interleaved or sequential). MEGA "identical" dots and NEXUS `matchchar` are expanded, NEXUS comments are ignored, and names with spaces become underscores. Whatever the input, PAML AI Assistant writes the alignment for codeml as a PAML (PHYLIP-style) file, `gene.phy`, shown under **Files to be written** and included in the ZIP. Trees can be Newick or NEXUS (TREES block, with translate tables).
""", alt=["input file formats", "MEGA NEXUS alignment", "convert alignment to PAML format", "phylip format for paml"], kw=["형식", "포맷", "메가", "넥서스", "변환", "paml 형식"])

add("pal2nal", "Inputs", "What do pal2nal -nogap and -nomismatch do?", """
pal2nal builds a codon alignment by threading each CDS onto its aligned protein.

- **-nogap** removes every column that has a gap in any sequence. codeml then sees only complete codon columns, so site numbers in the mlc refer to this reduced alignment.
- **-nomismatch** removes codons whose translation does not match the protein (sequencing errors, frame problems, non-standard codes).

The viewers map PAML site numbers back to protein-alignment columns. With -nomismatch, add the codon alignment too so the mapping accounts for the extra removed columns.
""", alt=["codon alignment from protein alignment", "nogap nomismatch meaning", "how to build codon alignment"], kw=["팔투날", "코돈 정렬", "갭 제거", "미스매치"], see=["faq:Alignment of protein-coding DNA sequences (for codeml)"])

add("gaps", "Inputs", "Should I remove alignment gaps (cleandata)?", """
Either is acceptable. `cleandata = 0` (default here) keeps columns with gaps and ambiguities and treats them as missing data; `cleandata = 1` removes every column with a gap or ambiguity in any sequence. If you already used pal2nal `-nogap`, there are no gap columns left and the two settings are equivalent.

Removing gaps loses information but avoids poorly aligned regions; badly aligned regions are a known cause of false positives in positive-selection tests, so trimming them (or checking BEB sites by eye) is wise.
""", alt=["cleandata 0 or 1", "missing data ambiguity", "remove gaps"], kw=["갭", "클린데이터", "결측"], see=["faq:Should I remove alignment gaps and ambiguity characters in my analysis?", "faq:How does baseml/codeml deal with ambiguity characters and alignment gaps?"])

add("stop", "Inputs", "My sequences contain stop codons.", """
codeml does not accept stop codons inside sequences under the codon models. A terminal stop codon is removed automatically before running. A stop codon inside a sequence usually means a frame shift, a pseudogene or a wrong genetic code (**icode**). Fix the sequence or choose the correct icode (e.g. 1 for vertebrate mitochondria).
""", alt=["stop codon error", "internal stop codon"], kw=["정지 코돈", "스톱 코돈", "종결 코돈"])

add("names", "Inputs", "Sequence names do not match the tree.", """
Every name in the tree must match one sequence name exactly. PAML AI Assistant pairs names automatically and replaces characters codeml cannot handle; mismatches are listed on the Prepare tab. Keep names unique, and avoid spaces and the characters `( ) : , ; [ ] #  $` because they have meaning in Newick trees.
""", alt=["name mismatch", "species names", "tree labels not found"], kw=["이름", "안 맞", "불일치", "서열 이름"])

add("tree", "Inputs", "What tree format does codeml need?", """
A Newick topology. PAML AI Assistant strips branch lengths and support values automatically (unless fix_blength needs them) and writes the tree file with a header line `nseq  1` (number of sequences, number of trees). PAML 4.10.9 needs that header: without it codeml finishes the calculation and then stops with “end of tree file”. NEXUS tree blocks are also read.
""", alt=["newick", "branch lengths in tree", "tree file header", "end of tree file error"], kw=["트리", "계통수", "뉴익", "트리 형식", "가지 길이"], see=["manual:Tree file format and representations of tree topology"])

add("rooted", "Inputs", "Should the tree be rooted or unrooted?", """
Unrooted. Without a molecular clock (`clock = 0`, used here) the root cannot be identified, so codeml expects an unrooted tree — a trifurcation at the base, e.g. `((a,b),c,d)` rather than `(((a,b),c),d)`. A rooted tree gives the warning “This is a rooted tree, without clock. Check.” PAML AI Assistant unroots the tree for you (Prepare → **Unroot rooted trees automatically**, on by default).

When unrooting, the two branches at the root are merged. If one of them was your foreground branch, check that the mark ended up where you intended.
""", alt=["unroot tree", "This is a rooted tree without clock", "rooted tree warning"], kw=["루트", "뿌리", "언루트", "unrooted", "rooted"], see=["faq:How do I prepare an unrooted tree?"])

add("mark", "Inputs", "How do I mark the foreground branch?", """
Click the branch in the tree on the Prepare tab. A branch gets `#1`; a clade mark `$1` labels every branch in that clade. Only the foreground needs a mark — unmarked branches are the background (#0).

Several branches can carry `#1`; they then share the same foreground ω₂. Labels `#2` and higher are not allowed in branch-site model A (it has exactly two branch types). To test different lineages, run one analysis per foreground.
""", alt=["foreground branch #1", "label branch", "how to specify foreground", "clade label $1", "multiple foreground branches"], kw=["전경", "포그라운드", "표시", "마크", "#1", "가지 선택", "브랜치 지정"], see=["manual:Tree file format and representations of tree topology"])

add("aa", "Inputs", "Can I run branch-site or site models on amino acid sequences?", """
No. Branch-site and site models (`NSsites`, `CodonFreq`, branch-site `model = 2`) are codon models: they need protein-coding DNA (`seqtype = 1`), because ω compares nonsynonymous with synonymous changes. Use the CDS: give PAML AI Assistant the protein alignment and the unaligned CDS and its built-in pal2nal builds the codon alignment.
""", alt=["amino acid sequences branch-site", "protein sequences instead of codons", "seqtype 2 NSsites"], kw=["아미노산 서열로", "단백질 서열로", "아미노산으로 돌려"], see=[])

add("icode", "Inputs", "Which genetic code (icode) should I use?", """
`icode = 0` is the universal code. Use 1 for vertebrate mitochondrial genes, 4 for invertebrate mitochondria, and so on (the menu lists PAML's codes 0–11). The same table is used for pal2nal translation and the stop-codon check, so a wrong code shows up as stop codons or translation mismatches.
""", alt=["genetic code mitochondrial", "icode"], kw=["유전 암호", "미토콘드리아", "코드표"])

# ---------------- settings ----------------
add("codonfreq", "Settings", "Which CodonFreq should I use?", """
CodonFreq sets the equilibrium codon frequencies:

- 0 Fequal, 1 F1×4, **2 F3×4** (default here and in most studies), 3 F61 (each codon's observed frequency), 4 F1×4MG, 5 F3×4MG, 6 FMutSel0, 7 FMutSel.

F3×4 is the usual choice. FMutSel (7) models mutation bias and selection on codon usage separately and can fit better, but it has many more parameters and runs slower. If a conclusion matters, check that it holds under another setting (e.g. F3×4 and F61): a result that flips with CodonFreq is fragile.
""", alt=["F3x4 F61 FMutSel", "codon frequency model", "CodonFreq 7"], kw=["코돈 빈도", "코돈프렉", "codonfreq", "F3x4"], see=["manual:Codon sequences (seqtype = 1)"])

add("omega0", "Settings", "Why run the alternative model with several starting ω values?", """
The likelihood surface can have several peaks. Starting the alternative model from different ω values (default 0.5, 1.5 and 3) and keeping the run with the highest lnL protects against reporting a local optimum. If the alternative lnL differs between starts by more than 0.01, the job card warns you.

The null model has ω₂ fixed at 1 (`fix_omega = 1`, `omega = 1`), so it needs only one run.
""", alt=["initial omega", "local optimum", "different starting values give different results", "convergence"], kw=["초기", "초기값", "오메가 초기", "국소", "수렴", "결과가 달라"], see=["faq:How can I make NSsites models 7 and 8 converge?"])

add("fixbl", "Settings", "What does fix_blength do?", """
It controls how branch lengths in the tree file are used:

- **0** ignore them; start from distance-based estimates (default here; branch lengths are stripped from the tree).
- **−1** random starting values.
- **1** use them as starting values.
- **2** fix them (not estimated).
- **3** keep them proportional and estimate one scale factor.

1–3 require branch lengths in the tree, so turn off **Remove branch lengths and support values** on the Prepare tab when you use them. With 2, zero-length terminal branches between different sequences can make codeml abort.
""", alt=["fix_blength", "use branch lengths from tree"], kw=["가지 길이", "고정", "fix_blength"])

add("ncatg", "Settings", "What is ncatG for site models?", """
The number of ω categories in the discrete or beta approximation: 3 for M3, 10 for M7 and M8 (M8 adds one class with ω > 1, giving 11). These match what codeml uses when all NSsites models are run in one batch, so splitting the models into separate runs gives the same models.
""", alt=["ncatG M3 M7 M8 categories"], kw=["카테고리", "ncatG"])

add("smalldiff", "Settings", "What do Small_Diff, method, getSE and RateAncestor do?", """
- **Small_Diff** (default 1e-7): step size for numerical derivatives; keep it between 1e-8 and 1e-5.
- **method**: 0 updates all parameters together (default); 1 updates branch lengths one at a time, which can be faster for large trees.
- **getSE**: 1 prints approximate standard errors.
- **RateAncestor**: 1 does ancestral sequence reconstruction (written to the rst file); slower.
""", alt=["advanced settings", "standard errors", "ancestral sequences"], kw=["고급 설정", "표준오차", "조상 서열"], see=["manual:Codon sequences (seqtype = 1)"])

# ---------------- branch-site ----------------
add("bsmodel", "Branch-site", "What is the branch-site model A and its null model?", """
Branch-site model A (`model = 2, NSsites = 2`) lets ω vary among sites and between foreground and background branches. It has four site classes:

- **0**: 0 < ω₀ < 1 on all branches (conserved).
- **1**: ω₁ = 1 on all branches (neutral).
- **2a**: ω₂ on the foreground, ω₀ on the background.
- **2b**: ω₂ on the foreground, ω₁ = 1 on the background.

The alternative estimates ω₂ ≥ 1; the null fixes ω₂ = 1 (`fix_omega = 1, omega = 1`). Rejecting the null means some sites evolved under positive selection on the foreground branches.
""", alt=["model A site classes 2a 2b", "branch-site test explained", "foreground background omega", "what is the branch-site model", "branch-site model definition overview"], kw=["브랜치 사이트", "브랜치사이트", "모델 A", "사이트 클래스", "2a", "2b"], see=["manual:Codon substitution models"])

add("bstest", "Branch-site", "How is the branch-site test calculated, and which p-value should I report?", """
2ΔlnL = 2 × (lnL₁ − lnL₀), compared with χ² with df = 1.

- The PAML manual recommends **χ²₁** (critical values 3.84 at 5%, 6.63 at 1%). This is the p-value shown in PAML AI Assistant.
- Because ω₂ = 1 lies on the boundary of the parameter space, the correct null distribution is a 50:50 mixture of 0 and χ²₁ (critical value 2.71 at 5%). Its p-value is half the χ²₁ p and is shown for reference; χ²₁ is the conservative choice.

Report 2ΔlnL, df, p and the test used (e.g. “2ΔlnL = 6.55, p = 0.011, χ²₁”).
""", alt=["p value chi square 1 df", "50:50 mixture", "critical value 3.84", "likelihood ratio test"], kw=["p값", "피값", "자유도", "카이제곱", "혼합", "임계값", "LRT", "우도비"], see=["manual:Codon substitution models"])

add("test1", "Branch-site", "What are branch-site Test 1 and Test 2?", """
**Test 2** (the branch-site test of positive selection) compares model A with its null (ω₂ = 1); this is what PAML AI Assistant reports.

**Test 1** compares model A with site model M1a (df = 2). It can be significant because of either positive selection or relaxed constraint on the foreground, so it is not a test of positive selection. Zhang, Nielsen & Yang (2005) recommend Test 2.
""", alt=["Test 1 vs Test 2", "model A vs M1a"], kw=["테스트 1", "테스트 2", "test1"])

add("w2big", "Branch-site", "ω₂ is huge (e.g. 120 or 999). Is that a problem?", """
Not for the test, but do not interpret the size. When only a few sites in a short foreground branch carry nonsynonymous changes and almost no synonymous changes, ω₂ is poorly estimated and can run to the upper limit (999). The LRT is still valid; report the result as “ω₂ > 1” together with the proportion of sites in classes 2a + 2b, rather than quoting the number.
""", alt=["omega 999", "very large omega", "omega2 unrealistic", "infinite dN/dS", "omega2 absurdly high", "foreground omega extremely large"], kw=["오메가 큼", "999", "너무 큰", "w2", "ω₂", "오메가2"], see=["faq:I got strange estimates of ω (dN/dS) like –1, 89. What do they mean?"])

add("lnllow", "Branch-site", "The alternative lnL is lower than the null lnL.", """
That cannot happen at the true maximum, because the null is a special case of the alternative. It means the alternative run stopped at a local optimum. Rerun the alternative from other starting ω values (Prepare → **Starting ω for the alternative**, e.g. `0.5, 1, 2, 4`) and use the highest lnL. PAML AI Assistant sets 2ΔlnL to 0 in this case and shows a warning.
""", alt=["negative LRT", "H1 lower than H0", "2ΔlnL negative"], kw=["음수", "대립가설이 낮", "lnL 낮", "H1 < H0"])

add("beb", "Branch-site", "What are BEB sites and how should I read them?", """
Bayes Empirical Bayes (BEB; Yang, Wong & Nielsen 2005) gives, for each site, the posterior probability that it belongs to the positive-selection class (2a + 2b, or ω > 1 in M2a/M8). Sites with P ≥ 0.95 are usually reported, P ≥ 0.99 marked as strong.

- Interpret BEB sites only when the LRT is significant.
- A significant LRT with no site above 0.95 is common: the signal is spread over many sites with low power each.
- NEB (Naive Empirical Bayes) is also printed by codeml but is unreliable on small data sets; BEB is preferred and is what PAML AI Assistant uses.
""", alt=["what is BEB", "Bayes Empirical Bayes definition overview", "posterior probability sites", "NEB vs BEB", "which sites are under selection", "P 0.95"], kw=["BEB", "사후확률", "선택 사이트", "양성선택 사이트", "NEB", "어느 위치"], see=["faq:Why do the inferred site classes not match the estimated proportions under the NSsites models?"])

add("nobeb", "Branch-site", "The test is significant but no BEB site has P ≥ 0.95 (or the reverse).", """
Both happen. The LRT uses all sites together, while BEB judges each site alone, so a significant test can come with no single confident site. The reverse — BEB sites with high P but a non-significant test — should not be reported as evidence of selection: the site probabilities are conditional on the alternative model being right.
""", alt=["significant but no sites", "sites but not significant"], kw=["유의한데 사이트 없", "사이트는 있는데 유의하지"])

add("multi", "Branch-site", "I tested several foreground branches. Do I need multiple-testing correction?", """
Yes. Each foreground branch is a separate test, so correct the p-values (Anisimova & Yang 2007). The multi-gene summary gives Benjamini–Hochberg q-values across the rows in the table; Bonferroni (p × number of tests) is the more conservative alternative.
""", alt=["multiple testing correction", "several lineages", "FDR q value", "Bonferroni"], kw=["다중검정", "다중 검정", "보정", "여러 가지", "q값", "FDR", "본페로니"])

add("fp", "Branch-site", "Could the branch-site result be a false positive? Should I use HyPhy instead?", """
Simulation studies found the branch-site test (with χ²₁) to be fairly robust (Zhang et al. 2005; Yang & dos Reis 2011), but real data can mislead it:

- **Alignment or sequence errors** — check every BEB site in the alignment (Fletcher & Yang 2010).
- **Multinucleotide mutations** — sites where 2–3 bases of one codon differ at once can look like selection (Venkat, Hahn & Thornton 2018). The site-model viewer flags these when a codon alignment is loaded.
- **GC-biased gene conversion, very short or very long foreground branches, saturation (dS ≫ 3)**.

HyPhy aBSREL or BUSTED is a reasonable complement, not a replacement. The methods use different models, so some disagreement is normal; a result supported by both, with clean alignment around the sites, is the most convincing.
""", alt=["overestimated", "false positive", "hyphy absrel busted comparison", "is my result real", "robustness"], kw=["위양성", "과대", "과대추정", "하이파이", "hyphy", "믿을 수", "신뢰"], see=["faq:Some general notes about use of codon models to detect positive selection"])

add("branchmodel", "Branch-site", "Can I conclude positive selection because ω is higher on my branch?", """
No. A branch model (`model = 2, NSsites = 0`) with a significantly higher ω on the foreground shows a different ω, not ω > 1. Positive selection needs ω > 1, tested e.g. by fixing the foreground ω at 1 as the null. Even then, a branch-wide average ω rarely exceeds 1, which is why the branch-site test looks for a subset of sites.
""", alt=["branch model higher omega", "two ratio model"], kw=["브랜치 모델", "두 비율", "오메가가 높"], see=["faq:Can I conclude positive selection if I found significantly higher dN/dS ratios for my branches of interest than for other branches?"])

# ---------------- site models ----------------
add("clade", "Clade models", "What is clade model C, and how do I run it?", """
Clade model C lets one class of sites have a **different ω in each branch type**, so you can ask whether selective pressure differs between clades — for example between two paralogs after gene duplication (Bielawski & Yang 2004).

- **Clade model C** (`model = 3, NSsites = 2`): site classes 0 (0 < ω₀ < 1) and 1 (ω₁ = 1) are shared by all branches; class 2 has its own ω in each branch type.
- **Null: M2a_rel** (`model = 0, NSsites = 22`), with one ω₂ for all branches (Weadick & Chang 2012).
- **Test**: 2ΔlnL against χ² with df = number of marked clades ($1, $2, …; branch types other than 0).

In PAML AI Assistant: tick **Clade model C** on the Prepare tab, choose **Clade $** above the tree (ticking only Clade model C selects it) and click only the branch leading to the clade (its stem): `$1` labels that branch and every branch below it, so the branches inside need no further mark (the app removes such duplicate marks). Pick 2 in the **Label** menu only for a second, separate clade with its own ω ($2). Unmarked branches are type 0. Single branches can also be marked #1, #2… with Branch #, but clades are normally marked with $. Results appear on the **Clade-model results** tab. Clade model D is not offered: its fit is less stable and C vs M2a_rel is the recommended test.

**Example**: the **Example** button on the Clade-model results tab shows finished results for the PAML tutorial's Mx genes with the primate clade marked $1 (C lnL −11932.143 vs M2a_rel −11939.877, p = 8.4 × 10⁻⁵; divergent-class ω 0.458 elsewhere, 0.140 in primates). *Set up this example on Prepare* loads the same input to run it yourself.
""", alt=["clade model C definition", "what is M2a_rel", "clade model C example", "CmC M2a_rel", "divergent selection between clades", "gene duplication paralogs selection", "clade model D"], kw=["클레이드 모델", "클레이드", "clade c", "clade d", "분기 선택", "파라로그"], see=[])

add("claderead", "Clade models", "How do I interpret clade model results?", """
- **Significant test** (C vs M2a_rel): the ω of the divergent site class differs among branch types — selective pressure on those sites diverged between the marked clades.
- Look at the divergent-class ω of each type. ω > 1 in one type suggests positive selection there, but the clade test itself does not test ω > 1; use the branch-site test for that.
- **BEB sites** with a high posterior probability for the divergent class are the sites driving the difference; interpret them only when the test is significant.
- Clade models (especially C) often have **several likelihood peaks**: run several starting ω for both the clade model and its null and keep the highest lnL — PAML AI Assistant does this and warns when the starts disagree.
""", alt=["clade model interpretation", "divergent class omega", "clade model BEB sites", "clade model local optima"], kw=["클레이드 해석", "클레이드 결과"], see=[])

add("sitetests", "Site models", "Which site-model comparisons test positive selection?", """
- **M1a vs M2a** (df = 2): the most stringent test.
- **M7 vs M8** (df = 2): more powerful, less conservative.
- **M8a vs M8** (50:50 mixture of 0 and χ²₁, critical value 2.71): M8a fixes the extra class at ω = 1; a good check when only M7–M8 is significant.
- **M0 vs M3** (df = 4 with 3 classes): tests whether ω varies among sites. It is **not** a test of positive selection.

Site models average over all branches, so they detect sites under recurrent selection across the tree.
""", alt=["M1a M2a M7 M8", "site model LRT", "which model comparison", "NSsites tests"], kw=["사이트 모델", "M8", "M7", "M2a", "M1a", "M8a", "모델 비교"], see=["manual:Codon substitution models"])

add("m2ap1", "Site models", "M1a vs M2a gives p = 1 (identical lnL).", """
M2a collapsed onto M1a: the estimated proportion of the ω > 1 class is 0 (or its ω is 1), so both models have the same likelihood and 2ΔlnL = 0. It means no evidence of positively selected sites under M2a. It is not an error.
""", alt=["M2a same lnL as M1a", "p equals 1", "2ΔlnL = 0"], kw=["p=1", "p 1", "같은 lnL", "동일"])

add("m7only", "Site models", "Only M7 vs M8 is significant, not M1a vs M2a.", """
Common, because M7–M8 is the less conservative test. Check it with **M8a vs M8**: if M8 is still significantly better than M8a, the signal is unlikely to come from sites with ω ≈ 1. Treat the evidence as weaker than when both tests agree.
""", alt=["M8 significant M2a not"], kw=["M8만 유의", "M7 M8만"])

add("m0m3", "Site models", "What does M0 vs M3 tell me?", """
Whether ω varies among sites. A significant result (it almost always is) means some sites are more constrained than others; it says nothing about positive selection. Use it as a sanity check and as a reason to use site models instead of one ω for all sites.
""", alt=["heterogeneity test", "M3 discrete"], kw=["이질성", "M0", "M3"])

add("meanw", "Site models", "What is the mean ω, and why is M0 ω so low?", """
M0 estimates one ω averaged over all sites and branches; most proteins are under purifying selection, so it is typically 0.05–0.3 even when a few sites are positively selected. The mean ω of other models is the weighted average of their ω classes. A low mean does not rule out positive selection at a few sites.
""", alt=["average omega", "M0 omega small"], kw=["평균 오메가", "M0 오메가", "낮아"], see=["faq:What does the “mean w” in the rst file mean when I run an NSsites model?"])

add("whichsites", "Site models", "Which model's sites should I report, M2a or M8?", """
Report BEB sites from the model whose test was significant, usually M8 (or both M2a and M8 if both tests are). The models make different assumptions, so their site lists can differ; sites found by both are the most reliable.
""", alt=["M2a vs M8 sites differ", "different models different sites"], kw=["M2a 사이트", "M8 사이트", "어떤 모델"], see=["faq:The different NSsites models identified different sites. Which model should I believe?"])

add("m8conv", "Site models", "M8 gives a different lnL each time or fails to converge.", """
Run it from several starting ω values and keep the highest lnL. In PAML AI Assistant each site model runs separately, which in tests sometimes reached a better M8 optimum than a single batch run. If lnL keeps changing, the data probably carry little information about the extra class; interpret the test with care.
""", alt=["M8 convergence", "M7 M8 converge"], kw=["M8 수렴", "수렴 안"], see=["faq:How can I make NSsites models 7 and 8 converge?"])

# ---------------- results & general ----------------
add("lnl", "Results", "What are lnL, np, 2ΔlnL and AIC?", """
- **lnL**: log-likelihood of the fitted model (higher is better).
- **np**: number of free parameters (branch lengths + κ + ω parameters + proportions).
- **2ΔlnL**: twice the lnL difference between nested models; compared with χ² with df = difference in np.
- **AIC** = 2·np − 2·lnL (lower is better), shown in the site-model table for comparing non-nested models.
""", alt=["log likelihood", "number of parameters", "AIC"], kw=["로그우도", "파라미터 수", "우도"])

add("summary", "Results", "How does the multi-gene summary work?", """
Load mlc files (or pick runs from history). Files are grouped by gene name and analysis; branch-site rows show lnL H1/H0, 2ΔlnL, p, q (BH), ω₂, the proportion of sites in classes 2a + 2b and BEB sites; site-model rows show M1a–M2a, M7–M8 and M8a–M8 p and q. Rename genes in the first column. **Save TSV** for a spreadsheet.
""", alt=["many genes table", "q value", "batch summary"], kw=["여러 유전자", "요약표", "다중 유전자", "q값"])

add("3d", "Results", "How does the 3D structure view work?", """
Load a PDB or mmCIF file, or fetch one by PDB ID or AlphaFold (UniProt ID). Every analysed sequence is aligned to every chain (BLOSUM62); the best pair is used to carry BEB sites from alignment columns to residue numbers. Homologous structures work, but below ~30% identity positions are approximate.

The cartoon is drawn with 3Dmol.js; sites are sticks and Cα spheres coloured by posterior probability. **Colour** shows the cartoon in grey, by secondary structure, as a rainbow from N to C terminus, or by **pLDDT** for AlphaFold models (model confidence stored in the B-factor column, in the AlphaFold DB colours: very high > 90, confident 70–90, low 50–70, very low < 50). Sites in low-confidence regions (yellow, orange) should be interpreted with care. Click a site to select it in the table. The viewers' *Load example* includes the AlphaFold model of duck Mx (AF-P33238-F1), shown with sites of P ≥ 0.95. **PyMOL script** and **ChimeraX script** reproduce the figure for publication.
""", alt=["pdb alphafold structure", "map sites to structure", "pymol", "plddt colour confidence"], kw=["3D", "구조", "단백질 구조", "PDB", "알파폴드", "파이몰"])

add("cite", "Results", "What should I cite?", """
- PAML: Yang Z. (2007) PAML 4. *Mol Biol Evol* 24:1586–1591.
- Branch-site test: Zhang J., Nielsen R. & Yang Z. (2005) *Mol Biol Evol* 22:2472–2479.
- BEB: Yang Z., Wong W.S.W. & Nielsen R. (2005) *Mol Biol Evol* 22:1107–1118.
- Site models: Yang Z. et al. (2000) *Genetics* 155:431–449; M8a: Swanson W.J., Nielsen R. & Yang Q. (2003) *Mol Biol Evol* 20:18–20.
- pal2nal: Suyama M., Torrents D. & Bork P. (2006) *Nucleic Acids Res* 34:W609–W612.
- 3D view: Rego N. & Koes D. (2015) 3Dmol.js. *Bioinformatics* 31:1322–1324.
- AlphaFold models: Jumper J. et al. (2021) *Nature* 596:583–589; AlphaFold DB: Varadi M. et al. (2024) *Nucleic Acids Res* 52:D368–D375.
- Clade models: Bielawski J.P. & Yang Z. (2004) *J Mol Evol* 59:121–132; M2a_rel null: Weadick C.J. & Chang B.S.W. (2012) *Mol Biol Evol* 29:1297–1300.
""", alt=["citation reference paper", "how to cite"], kw=["인용", "논문", "레퍼런스", "참고문헌"])

add("diverge", "Results", "Are my sequences too divergent (or too similar)?", """
Look at dS (or tree length per codon) in the mlc. Very large dS (e.g. > 3 synonymous substitutions per site on some branches) means synonymous sites are saturated and ω can be unreliable; drop very distant sequences. Very similar sequences carry little information, so the tests have low power and estimates of ω can be extreme.
""", alt=["saturation dS", "divergent sequences"], kw=["포화", "분기", "너무 먼", "dS"], see=["faq:Are my sequences too divergent for a sensible ML analysis?"])

add("methods", "Results", "How do I write the methods section?", """
State: the codeml version (PAML 4.10.9), how the codon alignment was made (e.g. pal2nal with -nogap), the tree source and foreground branch, CodonFreq, cleandata, the starting ω values (with the highest-lnL run kept), the test (model A vs null with ω₂ = 1, χ²₁; site models M1a–M2a, M7–M8, M8a–M8), the multiple-testing correction, and that sites are BEB with P ≥ 0.95. The **Save summary (TXT)** file lists the numbers.
""", alt=["methods paragraph", "how to report results"], kw=["방법", "메소드", "논문 작성", "보고"])

add("branchmodels", "Analyses", "How do I run branch models (two-ratio, free-ratio) here?", """
Branch models (Yang 1998; Yang & Nielsen 1998) let ω differ **among branches**, with the same ω at all codons: M0 has one ω for all branches (`model = 0`), the two-ratio model one ω for the marked foreground branches and one for the rest (`model = 2, NSsites = 0`), and the free-ratio model one ω for every branch (`model = 1`).

Pick **Branch models** in Analyses on the Prepare tab and mark the foreground branch(es) on the tree: #1 for one foreground (two-ratio model), #2, #3 … for more ratios; $1 marks a whole clade.

- **Two-ratio vs M0** (model = 2 vs model = 0, NSsites = 0): does ω on the marked branches differ from the background? df = number of marked branch types.
- **ω₁ = 1 vs two-ratio** (option, only with #1 marks): is ω on the foreground significantly different from 1? A significant test with ω₁ > 1 is evidence of positive selection on that lineage, averaged over all codons; ω₁ > 1 without significance may be relaxed constraint.
- **Free-ratio vs M0** (option, model = 1): does ω vary among branches at all? It has one ω per branch, is slow, and its per-branch ω are noisy — use it to look, not to test individual branches.

The **Branch** results tab shows the LRTs, the ω of each branch type, and the tree with ω on every branch (SVG, and TSV with dN and dS per branch). Because ω is averaged over all sites, branch models seldom detect selection acting on a few sites; branch-site model A is the test for that.
""", alt=["branch model two-ratio", "what is the branch model", "two ratio model definition", "free ratio model", "model = 2 NSsites = 0", "omega on foreground lineage", "branch test"], kw=["브랜치 모델", "branch model", "two-ratio", "투레이쇼", "free-ratio", "프리레이쇼", "가지 모델"])

add("aiassist", "Getting started", "Can the Q&A panel answer with generative AI?", """
Yes, as an option. Open **Ask PAML** and press **AI settings**. The desktop app offers all of the choices below; the **web version** offers the API keys (Claude, Gemini, OpenAI) only — there the browser sends the question directly to that service, and keys are forgotten when the tab is closed unless you tick **Remember my keys in this browser**.

- **Free local AI** (desktop app) — press **Set up free local AI** (Windows and macOS). The app has its own AI engine (llama.cpp) built in, so nothing else is installed. It checks the computer's memory and graphics and recommends **Gemma 4 E2B** (≈2.8 GB; fast, 8 GB of memory or more) or **Gemma 4 E4B** (≈4.6 GB; better answers, Apple silicon with 16 GB or computers with 32 GB). The model is downloaded once from Hugging Face after a confirmation that shows its size and source (the download can be stopped and resumed and is checked against its published checksum); a `.gguf` file you already have can be used instead. No account or key, and nothing leaves the computer. On Apple silicon answers take a few seconds; on Windows the engine runs on the processor and an answer can take up to a minute.
- On computers with **less than 8 GB of memory** local AI is not offered, because a local model would be very slow and weak there; use the offline answers or an API key instead.
- Computers that already run **Ollama** can connect to it instead (advanced).
- **Anthropic (Claude)** with your own API key — e.g. `claude-sonnet-5-5` or `claude-haiku-5-5`.
- **Google Gemini** with your own API key from Google AI Studio — e.g. `gemini-3.8-flash`. Gemini has a free tier with usage limits; on the free tier Google may use the questions and answers to improve its products and human reviewers may read them, so keep **Include my results** off for unpublished data or use a paid key.
- **OpenAI** (GPT) with your own API key from platform.openai.com — e.g. `gpt-6.1-sol` (a ChatGPT subscription does not include API use).
- **Other OpenAI-compatible server** (advanced): a server address (base URL), model name and, if needed, a key — e.g. LM Studio.

You do not need to pick the service: paste the key into **API key** and the app recognises it (Anthropic keys start with `sk-ant-`, Google AI Studio keys with `AIza`, OpenAI keys with `sk-`), saves it, tests the connection and switches AI answers on.

Each provider keeps its own key and model. Then tick **AI answers**.

**Web search** (Claude, Gemini and OpenAI, ticked by default; untick it in the Q&A bar): the AI then decides per question whether to search the web — for recent or external information such as new PAML releases, other software or published papers — and otherwise answers from the knowledge-base excerpts or its own knowledge, marked as general knowledge. Web pages it used are listed under the answer (*Web sources*); for Gemini, Google's search suggestions are shown too. The question text goes to the search engine, but the AI is told never to put your own data (result numbers, gene or species names) into search queries. Searches cost extra: Claude $10 per 1,000 searches; Gemini has a monthly free allowance. Local AI (Gemma) and other OpenAI-compatible servers do not search the web. Each question is answered from the closest entries of the built-in knowledge base (PAML manual, MCMCtree tutorials, PAML FAQ, PAML GitHub issues, PAML AI Assistant notes), which are listed under *Sources* and cited as [1], [2] …. With **Include my results** ticked, a short text summary of your latest results (test statistics, p-values, ω, BEB site numbers, node ages, partition rates) is sent too, so you can ask about your own run.

- Sequences, alignments and trees are never sent. Keys are stored encrypted in your user profile, and usage is billed to your account by the provider.
- AI answers can be wrong: check the sources. The analyses themselves never use AI, so results are reproducible with or without it.
- Without AI the panel works offline and shows the closest knowledge-base entries.
""", alt=["ai assistant", "generative ai answer", "chatgpt claude gemini openai api key", "where do i put my api key", "llm chatbot", "ollama local model", "google gemini"], kw=["생성형", "AI", "인공지능", "api 키", "챗지피티", "클로드", "제미나이", "젬마", "어시스턴트"])

add("qapanel", "Getting started", "Can I move or resize the Ask PAML window?", """
Yes. **Ask PAML** is the button at the top right, under the menu bar. In its window:

- **Move** it by dragging the title bar (“PAML Q&A”).
- **Resize** it by dragging any edge or corner.
- **⤢** (or a double-click on the title bar) puts it back at the top right in its default size.

The position and size are remembered for the next time. On a phone-sized screen the window always fills the width.
""", alt=["move the help window", "resize q&a panel", "where is ask paml", "q&a window too small"], kw=["창 이동", "창 크기", "크기 조절", "옮기", "ask paml 위치", "질문 창"])

add("macos", "Getting started", "Is there a Mac version of PAML AI Assistant?", """
Yes. Download **PAML-AI-Assistant-<version>-mac-arm64.zip** for Apple silicon (M1, M2, M3, M4 …) or **…-mac-x64.zip** for Intel Macs, unzip it and drag **PAML AI Assistant.app** to Applications.

- The first time, macOS says the app is from an unidentified developer (it is not notarised by Apple). Right-click (or Control-click) **PAML AI Assistant.app → Open → Open**. On macOS 15 or later, if there is no Open button: try to open it once, then go to **System Settings → Privacy & Security** and press **Open Anyway**.
- On the Mac, PAML runs as native programs at full speed: on Apple silicon the PAML authors' own macOS release programs, on Intel Macs programs built from the same PAML 4.10.9 sources. If macOS does not let them start, the app switches to its built-in WebAssembly engine (identical results, somewhat slower), and Home → About names the engine in use.
- The app needs macOS 13 or later. Free local AI (Gemma 4) runs on the Mac's graphics on Apple silicon (Metal).
""", alt=["mac version", "macos app", "apple silicon", "install on mac", "unidentified developer", "gatekeeper"], kw=["맥", "맥북", "macos", "애플", "맥에서 설치", "확인되지 않은 개발자"])

# ---------------- MCMCtree ----------------
add("mcmctree", "MCMCtree", "How do I estimate divergence times with MCMCtree here?", """
Open the **MCMCtree** tab.

1. Add one or more alignments (each file, or each block of a PAML multi-locus file, is one locus) and a **rooted** tree. To reuse the codon alignment from Prepare, press **Use Prepare tab data** and click a node + **Root here** to root it (codeml trees are unrooted).
2. Click a node to add a **calibration** in Ma: between (B, soft bounds), minimum (L) or maximum (U). Give a maximum **root age** unless the root has an upper bound.
3. Pick the time unit (default 1 = 100 Myr), substitution model, clock (2 = independent rates is the usual choice) and priors.
4. **Run MCMCtree in browser** runs the approximate-likelihood workflow: baseml (codeml for proteins) computes the gradient and Hessian (usedata = 3 → out.BV), then two MCMC chains with different seeds (usedata = 2) and, optionally, a run without data (usedata = 0).
5. The results show the time tree with 95% HPD bars, a table of node ages (prior, run 1, run 2), convergence checks, and TSV / SVG / FigTree.tre downloads.
""", alt=["divergence time", "molecular dating", "time tree", "date the tree", "mcmctree how to", "bayesian dating"], kw=["분기시간", "분기 시간", "연대 추정", "타임트리", "mcmctree 사용법", "엠씨엠씨트리", "시간 추정"], see=["manual:Approximate likelihood calculation"])

add("timetree", "MCMCtree", "Can calibrations come from TimeTree?", """
Yes, as secondary calibrations. Click the node in the MCMCtree set-up tree and use **Open timetree.org**: look up the divergence time of one species from each side of the node (the panel suggests a pair from the tree), then enter the confidence interval — or a wider range — as the minimum and maximum of a B (soft-bound) calibration.

- TimeTree ages summarise earlier molecular estimates, i.e. **secondary calibrations**. Prefer fossil bounds where they exist, keep secondary bounds wide, and say in the methods that they came from TimeTree. Cite Kumar S. et al. (2022) *Mol Biol Evol* 39:msac174.
- The node's age is the divergence of its two sides, so choose species that really sit on opposite sides of that node.
""", alt=["timetree calibration", "secondary calibration", "where do calibrations come from", "fossil calibration source"], kw=["타임트리", "timetree", "보정", "캘리브레이션", "화석 보정", "분기점 가져"], see=["manual:Fossil calibration"])

add("mccal", "MCMCtree", "How are calibrations written for MCMCtree?", """
Calibrations are labels on internal nodes of the tree file, in the time unit of the analysis (1 = 100 Myr by default, so 6–8 Ma is 0.06–0.08):

- **B(min, max, pL, pU)**: soft bounds; pL and pU (default 0.025) are the probabilities that the age is below the minimum or above the maximum. `'>.06<.08'` is the same as `B(.06,.08)`.
- **L(min)**: minimum only (a heavy-tailed truncated Cauchy above it).
- **U(max, pU)**: maximum only.
- **RootAge = <max** in the control file is used when the root has no upper bound.

PAML AI Assistant writes these labels from the ages you enter in Ma. Calibrations already in an imported tree are kept as written, so they must be in the chosen time unit.
""", alt=["calibration syntax", "soft bounds", "B L U calibration", "RootAge", "set fossil calibrations", "enter a calibration", "input fossil ages"], kw=["보정 형식", "소프트 바운드", "루트 나이", "최소 최대 나이", "보정 입력", "보정을 넣", "화석 보정"], see=["manual:Fossil calibration"])

add("mcpartition", "MCMCtree", "How should I partition data for MCMCtree (genes, codon positions, supermatrix)?", """
In MCMCtree each partition (locus) gets its own overall rate μ (rgene_gamma prior), its own rate variation among branches σ² (clock = 2 or 3) and its own gradient and Hessian in step 1 (usedata = 3). Partitions should group sites that evolve at clearly different rates.

**Loading data on the MCMCtree Set up tab**
- Several alignment files: one gene each. A PAML multi-locus file: one gene per block.
- One concatenated supermatrix: add a **partition file** — RAxML/IQ-TREE lines such as `DNA, gene1 = 1-1200` (ranges like `1-1200\\3` select every third site) or NEXUS `charset gene1 = 1-1200;` (charsets inside the alignment's NEXUS file are read too).

**Settings → Partitions for MCMCtree**
- *As loaded*: one partition per gene (file, block or partition-file set).
- *All data as one partition*.
- *Codon positions 1st+2nd and 3rd* (2 partitions), *1st, 2nd and 3rd* (3), or *1st+2nd only* (3rd removed). Positions are counted from the start of each gene, so each gene must be a whole number of codons. Genes are concatenated; a species missing from a gene gets "?" for those sites.

**Recommendations**
- A few genes: one partition per gene is fine.
- Many genes (e.g. hundreds of single-copy orthologs): concatenate and use 1–4 partitions, typically codon positions 1st+2nd and 3rd, or genes grouped by rate. Hundreds of partitions make the MCMC slow and convergence hard, and step 1 runs once per partition.
- Deep divergences: 3rd codon positions are often saturated; consider 1st+2nd only.

**Run time**: with the approximate likelihood, the alignment length matters only in step 1 (the Hessian, computed by baseml/codeml for each partition in turn); the MCMC itself depends on the number of species and partitions, not on the number of sites. The results page lists the rate of every partition (μ per site per time unit and ×10⁻⁹ per site per year) and σ².
""", alt=["mcmctree partitions", "partition scheme", "supermatrix mcmctree", "codon positions partition", "ndata loci", "single copy genes dating"], kw=["파티션", "partition", "슈퍼매트릭스", "supermatrix", "코돈 위치", "single copy", "싱글카피", "유전자 여러개"], see=["manual:Approximate likelihood calculation"])

add("mcconv", "MCMCtree", "How do I know the MCMCtree chains converged?", """
Run at least two chains with different seeds (PAML AI Assistant always runs two) and compare them:

- The posterior means of node ages should agree closely (the results page shows the largest difference; under 5% is a reasonable target), and the 95% HPD intervals should overlap almost completely.
- The effective sample size (ESS) of each node age, computed from mcmc.txt of run 1, should be at least about 200.

If not, increase **nsample** or **sampfreq** (Priors and MCMC), or the burn-in, and run again. Also compare the posterior with the **prior-only run** (usedata = 0): if they are nearly the same, the data carry little information about that node and the age mostly reflects the calibrations.
""", alt=["mcmctree converge convergence", "mcmc convergence", "ESS effective sample size", "chains disagree", "run longer"], kw=["수렴", "ess", "체인", "두 번 실행", "수렴 확인"])

add("mcbd", "MCMCtree", "What does the C or M after BDparas mean, and what do the priors mean?", """
In PAML 4.10, the BDparas line needs a fourth value after λ μ ρ: **C** (conditional construction, the time prior of earlier versions) or **M** (multiplicative construction). Without it mcmctree stops with “Flag for birth-death process prior expected”. PAML AI Assistant uses C by default.

- **rgene_gamma = α β [α_Dir]**: gamma prior for the overall substitution rate per site per time unit; its mean is α/β. With 1 = 100 Myr, 2 20 gives a mean of 0.1 substitutions per site per 100 Myr (10⁻⁹ per year). Set it near the rate expected for your data.
- **sigma2_gamma**: prior for the variance of log rates among branches (clock = 2 or 3).
- **clock**: 1 strict clock, 2 independent log-normal rates, 3 autocorrelated rates.
""", alt=["BDparas flag", "birth death prior", "rgene_gamma prior", "sigma2_gamma", "clock model"], kw=["사전분포", "프라이어", "bdparas", "클락", "시계 모델", "rgene"])


# ---------------- interpreting results (added Dec 2026) ----------------
add("alncheck", "Interpreting results", "How do I check that a selected site is not an alignment artefact?", """
Alignment errors are a common source of false positives: misaligned codons look like many nonsynonymous changes at one site (Fletcher & Yang 2010; Jordan & Goldman 2012).

For every BEB site you report:

- Look at the column in the alignment viewer (click the site): is it next to a gap, at the start or end of a sequence, or in a low-complexity or repetitive stretch?
- Check that the residues make sense: one sequence with an odd residue may be a sequencing or annotation error (wrong exon boundary, frame shift, intron read as exon).
- Check orthology: a paralog mixed into the alignment gives many changes on its branch.
- Re-run after removing doubtful sequences or regions (or with a different aligner) and see whether the result holds.

A site that survives these checks, and lies in a plausible place on the protein structure (3D view), is far more convincing.
""", alt=["alignment error false positive", "misaligned codon", "check BEB site alignment", "alignment uncertainty", "paralog in alignment"], kw=["정렬 오류", "정렬 문제", "잘못 정렬", "파라로그", "확인 방법"], see=["studio:fp", "studio:beb"])

add("mnm", "Interpreting results", "What are multinucleotide mutations, and can they cause false positives?", """
A multinucleotide mutation (MNM) changes two or three neighbouring bases at once. Standard codon models allow only one base change per instant, so they explain a codon that differs at 2–3 positions on one branch by several separate nonsynonymous substitutions — which looks like positive selection. Venkat, Hahn & Thornton (2018) showed that MNMs can explain many branch-site results.

What to do:

- Look at each BEB site: if the foreground codon differs from its sister at two or three positions, treat the site with caution.
- The site-model viewer flags such codons when the codon alignment is loaded.
- Report whether the test stays significant when these codons are removed or masked.
""", alt=["multinucleotide mutations", "MNM", "double mutation in one codon", "two changes in one codon", "Venkat Hahn Thornton"], kw=["다중 염기", "다중염기 변이", "한 코돈 두 개"], see=["studio:fp", "studio:alncheck"])

add("relaxed", "Interpreting results", "Is a high ω on a branch positive selection or relaxed constraint?", """
A higher ω on a branch can mean either that some sites were under positive selection or that purifying selection became weaker (relaxed constraint, e.g. a gene losing function). The branch model alone cannot tell them apart.

- The **branch-site test (Test 2)** compares ω₂ estimated against ω₂ fixed at 1, so relaxation alone (ω close to 1) should not make it significant (Zhang et al. 2005).
- The **ω₁ = 1 test** in the branch-model page asks whether the foreground ω is above 1 for the whole gene, which is rare.
- Relaxation is suggested when many sites move towards ω = 1 rather than a few sites going far above 1; HyPhy RELAX (Wertheim et al. 2015) tests this directly.
- Pseudogenes (stop codons, frame shifts in some species) are a typical case of relaxation.
""", alt=["relaxed selection", "relaxation of constraint", "loss of function", "pseudogene", "RELAX"], kw=["완화", "선택 완화", "제약 완화", "가유전자", "기능 상실"], see=["studio:branchmodel", "studio:test1"])

add("recomb", "Interpreting results", "Can recombination cause false positive selection?", """
Yes. Codon models assume one tree for the whole alignment. If parts of the gene have different histories (recombination, gene conversion), the site models — especially M7 vs M8 — can report positive selection falsely (Anisimova, Nielsen & Yang 2003).

- Within species or among close relatives (populations, viruses, bacteria, MHC-like genes) test for recombination first, e.g. with GARD (Kosakovsky Pond et al. 2006).
- If breakpoints are found, analyse the segments separately with their own trees.
- M1a vs M2a is somewhat more robust than M7 vs M8 when recombination is present.
""", alt=["recombination", "gene conversion", "GARD", "breakpoints", "different trees in one gene"], kw=["재조합", "유전자 전환"], see=["studio:sitetests"])

add("power", "Interpreting results", "My test is not significant. Does that mean there was no positive selection?", """
No. A non-significant LRT means the data do not show positive selection, not that it did not happen. Power is low when:

- there are few sequences or they are very similar (few substitutions to work with),
- the foreground branch is short,
- only one or two sites were selected, or selection was weak.

Power grows with the number of sequences and their divergence (Anisimova, Bielawski & Yang 2001); adding more species around the branch of interest often helps more than adding length. Report the result as "no evidence of positive selection" and give the 2ΔlnL and p-value.
""", alt=["not significant", "no positive selection found", "power", "negative result", "too few sequences"], kw=["유의하지 않", "유의하지 않아", "검정력", "샘플 수", "서열 수"], see=["studio:diverge", "studio:lrtdef"])

add("bio", "Interpreting results", "How should I interpret positively selected sites biologically?", """
A BEB site with high posterior probability is a statistical prediction, not proof of adaptive function.

- Place the sites on the protein structure (3D view): sites on surfaces, binding pockets or interfaces are more plausible than buried core residues.
- Check what is known about the region (domains, active sites, ligand or pathogen contacts).
- Compare the amino acids in the foreground and background groups: a consistent change in charge, size or polarity is more telling than a mixture.
- Treat the sites as hypotheses for experiments (mutagenesis, functional assays) and say so in the paper.
""", alt=["biological meaning of selected sites", "function of positively selected sites", "structure of selected sites", "what do the sites mean"], kw=["생물학적 의미", "기능", "해석", "의미가 뭐"], see=["studio:3d", "studio:beb"])

add("whichtree", "Inputs", "Should I use the species tree or the gene tree?", """
codeml uses one fixed topology. Use the tree that best represents the history of the gene:

- For orthologs among species, the accepted species tree is usually best, unless the gene tree is strongly supported and different (incomplete lineage sorting, introgression, gene duplication).
- With paralogs, use the gene tree (built from the same alignment, e.g. with IQ-TREE or RAxML).
- A wrong topology can inflate ω on some branches. If the result depends on the tree, report both analyses.

Branch lengths are estimated by codeml (fix_blength = 0 or −1), so only the topology matters here.
""", alt=["species tree or gene tree", "which topology", "wrong tree", "incomplete lineage sorting"], kw=["종 계통수", "유전자 계통수", "어떤 트리", "트리 선택"], see=["studio:tree", "studio:rooted"])

add("wholeomega", "Interpreting results", "My gene has ω < 1 overall. Can it still have positively selected sites?", """
Yes, that is the usual situation. Most sites of most genes are under purifying selection, so the average ω over the whole gene (M0) is typically 0.05–0.3. Positive selection usually affects a few sites, which is why site and branch-site models allow ω to vary among sites. A gene-wide ω > 1 is rare and usually limited to genes in arms races (immune, reproductive, pathogen genes).
""", alt=["average omega below 1", "whole gene omega", "omega less than one but positive selection", "mean dN/dS low"], kw=["평균 오메가", "오메가가 1보다 작", "전체 오메가"], see=["studio:meanw", "studio:omega"])

# ---------------- MCMCtree practice (added Dec 2026) ----------------
add("mcprior", "MCMCtree", "Why do the node ages of the prior-only run differ from my calibrations?", """
The calibrations you set are not the priors MCMCtree actually uses. The birth–death process for the other nodes and the constraint that a node must be older than its descendants interact with the calibrations, so the joint (effective) prior on a calibrated node can be shifted or narrowed (Inoue, Donoghue & Yang 2010).

That is why the app runs MCMCtree once without data (usedata = 0): compare its node ages with the calibrations you intended. If they differ a lot, adjust the bounds (for example loosen a minimum bound that conflicts with a maximum on a nearby node) before interpreting the posterior.
""", alt=["effective prior", "prior only run", "usedata 0", "calibration truncation", "prior differs from calibration"], kw=["사전분포만", "프라이어만", "유효 사전", "보정과 다르"], see=["studio:mccal", "studio:mcconv"])

add("mcchoose", "MCMCtree", "How should I choose calibrations for MCMCtree?", """
- Prefer fossil calibrations with a clear phylogenetic position; a fossil gives a **minimum** age for the clade it belongs to.
- Use **soft bounds** (B or L with tail probabilities), not hard bounds, so that a wrong bound can be overcome by the data (Yang & Rannala 2006).
- Put a sensible **maximum on the root** (RootAge or a B/U calibration on the root): MCMCtree needs it.
- A few well-justified calibrations spread across the tree are better than many weak ones.
- Secondary calibrations (ages from other studies, e.g. TimeTree) carry their uncertainty: use wide bounds and say so.

See dos Reis, Donoghue & Yang (2016) for a review.
""", alt=["choose calibrations", "which calibrations", "fossil minimum maximum", "soft bounds", "how many calibrations"], kw=["보정 선택", "어떤 보정", "화석 선택", "최소 연대", "최대 연대"], see=["studio:mccal", "studio:timetree"])

add("mcrate", "MCMCtree", "How do I set rgene_gamma (the rate prior)?", """
rgene_gamma = α β gives a gamma prior on the overall substitution rate, with mean α/β in substitutions per site per time unit.

A rough guide: estimate the distance from root to tips (substitutions per site, e.g. from a baseml/IQ-TREE tree) and divide by the approximate root age in your time unit. For example, 0.3 substitutions per site over a root age of 1 (= 100 Myr) gives a rate of about 0.3; α = 2, β = 6.7 gives that mean with a wide spread.

- Keep α small (about 2) so the prior is diffuse.
- The time unit matters: if 1 = 100 Myr, a rate per 100 Myr is needed.
- Check the posterior of the rate in the results; a posterior pressed against the prior suggests the prior is too narrow or badly placed.
""", alt=["rgene_gamma", "rate prior", "substitution rate prior", "mu prior"], kw=["치환율", "속도 사전", "rgene"], see=["studio:mcbd"])

add("mcclock", "MCMCtree", "Which clock model should I use: strict, independent or autocorrelated rates?", """
- **clock = 1 (strict)**: one rate for the whole tree; only for closely related species with similar life histories.
- **clock = 2 (independent rates)**: each branch draws its rate from a log-normal distribution; a good default for distantly related taxa.
- **clock = 3 (autocorrelated rates)**: rates of neighbouring branches are similar (geometric Brownian motion; Rannala & Yang 2007).

The time estimates can differ between 2 and 3; running both and reporting how much the conclusions depend on the choice is common practice. sigma2_gamma sets the prior on rate variation among branches.
""", alt=["clock model", "independent rates model", "autocorrelated rates", "correlated rates model", "strict clock global clock", "relaxed clock", "clock = 1 2 3", "lognormal rates geometric Brownian motion"], kw=["시계 모델", "클락 모델", "독립 속도", "자기상관", "엄격 시계", "완화 시계"], see=["studio:mcbd"])

add("mcinf", "MCMCtree", "What is the infinite-sites plot, and why are my HPD intervals so wide?", """
With more and more sequence data, uncertainty in the times does not go to zero: it is limited by the uncertainty in the calibrations (the infinite-sites theory; Yang & Rannala 2006; Rannala & Yang 2007).

The infinite-sites plot shows the width of each node's 95% HPD against its posterior mean age. If the points lie close to a straight line, adding more sequence data will not help much — better or more calibrations will. Wide HPD intervals are therefore often a property of the calibrations, not a sign of a failed run.
""", alt=["infinite sites plot", "wide HPD intervals", "credibility interval too wide", "more data does not help"], kw=["무한 사이트", "신뢰구간이 넓", "HPD가 넓", "구간이 넓"], see=["studio:mcconv", "studio:mcchoose"])

add("mcusedata", "MCMCtree", "What is the difference between usedata = 1, 2 and 3?", """
- **usedata = 1**: the exact likelihood is calculated at every MCMC step — accurate but slow; feasible only for small data sets.
- **usedata = 3**: MCMCtree calls baseml or codeml to compute the gradient and Hessian of the likelihood at the maximum-likelihood branch lengths and writes them to out.BV.
- **usedata = 2**: MCMC with the approximate likelihood built from that file (rename out.BV to in.BV), which is fast enough for genome-scale data (dos Reis & Yang 2011).

The app runs usedata = 3 and then two chains with usedata = 2 automatically, plus a prior-only run (usedata = 0).
""", alt=["usedata", "approximate likelihood", "exact likelihood", "in.BV out.BV", "Hessian"], kw=["근사 우도", "정확한 우도", "헤시안", "usedata"], see=["studio:mcmctree", "manual:mcmctree/Approximate likelihood calculation"])

add("mcfail", "MCMCtree", "The two MCMCtree chains give different ages. What should I do?", """
If the node ages of the two chains differ by more than a few per cent of the age, or the ESS is low (below about 200):

- Run longer: increase nsample (and keep sampfreq), and the burn-in.
- Check the prior-only run: very conflicting calibrations make the posterior hard to sample.
- Check that the approximate likelihood file is sensible (rerun usedata = 3 if the tree or data changed).
- Very wide or bimodal posteriors often point to a calibration problem rather than a sampling problem.

Report the convergence check (the app's table with both chains and the ESS) in the supplementary material.
""", alt=["chains disagree", "different ages between runs", "low ESS", "not converged mcmctree"], kw=["두 체인", "체인이 달라", "수렴 안", "ESS가 낮"], see=["studio:mcconv", "studio:mcprior"])

# ---------------- models: what each model is (added Dec 2026) ----------------
add("models", "Models", "Which models does codeml have? Overview of the codeml codon models", """
codeml's codon models differ in **where ω (dN/dS) may vary**: among branches, among sites, or both. Branches are set with `model`, sites with `NSsites`.

- **One ratio — M0** (`model = 0, NSsites = 0`): one ω for all sites and all branches. The baseline model.
- **Branch models** (`NSsites = 0`): two or more ratios (`model = 2`, branches marked #1, #2 …) or one ω per branch (free-ratio, `model = 1`). ω differs among branches but is the same at all sites. Tested against M0.
- **Site models** (`model = 0`): M1a, M2a, M3, M7, M8, M8a and M2a_rel (`NSsites = 1, 2, 3, 7, 8, 8 with ω fixed at 1, 22`). ω differs among sites but is the same on all branches. Tests: M1a vs M2a, M7 vs M8, M8a vs M8.
- **Branch-site models**: model A (`model = 2, NSsites = 2`) and its null with `fix_omega = 1, omega = 1`. ω differs among sites, and one class of sites may have ω > 1 only on the foreground branches. This is the branch-site test of positive selection (Test 2).
- **Clade models**: C (`model = 3, NSsites = 2`) and D (`model = 3, NSsites = 3`). One class of sites has a different ω in each branch type. C is tested against M2a_rel.

PAML AI Assistant runs M0 and the branch models, the site models M0, M1a, M2a, M3, M7, M8 and M8a, branch-site model A with its null, and clade model C with M2a_rel. The other models can be run with the PAML programs directly.
""", alt=["what are the models in codeml", "list of codeml models", "codon models overview", "types of models site branch branch-site clade", "model and NSsites settings", "which model should I use"],
kw=["모델 종류", "어떤 모델", "모델 목록", "모델들", "모델 설명", "모델이 뭐", "모델 차이"], see=["studio:modelfamilies", "manual:Codon substitution models"])

add("modelfamilies", "Models", "What is the difference between branch, site, branch-site and clade models?", """
They answer different questions about **where** selection acted.

- **Branch models** ask whether ω differs between lineages, averaged over all codons. They rarely find positive selection, because a few sites with ω > 1 are swamped by the many conserved sites.
- **Site models** ask whether some codons have ω > 1, averaged over all branches. They find sites under recurrent (repeated) diversifying selection, such as in immune or reproductive proteins.
- **Branch-site models** ask whether some codons have ω > 1 on the branches you mark (the foreground). This is the usual test for episodic adaptation on one lineage, for example after a gene duplication or a change of habitat. You have to choose the foreground before looking at the results.
- **Clade models** ask whether one class of codons evolves under a different ω in different clades or branch types (divergent selective pressure). ω in that class does not have to exceed 1.

Choose the model from the biological question: a lineage of interest → branch-site model A (and branch models for the lineage as a whole); no prior lineage → site models; two groups such as paralogs → clade model C.
""", alt=["branch model vs branch-site model", "site model vs branch-site model", "difference between site and branch models", "which kind of model answers my question", "branch vs site vs clade"],
kw=["브랜치 모델과 브랜치 사이트", "차이가 뭐", "모델 차이", "어떤 모델을 써", "모델 선택"], see=["studio:models", "studio:bsmodel", "studio:sitetests", "studio:clade"])

add("sitemodels", "Models", "What are the site models, and how do they work?", """
Site models (`model = 0`, chosen with `NSsites`) let ω differ **among codons** while keeping it the same on all branches. Each codon is assumed to belong to one of several **site classes**, each with its own ω; the proportions of the classes and their ω are estimated from the alignment, and the likelihood of each codon is averaged over the classes.

- **Testing**: a model with a class of ω > 1 is compared with a nested model without it by a likelihood ratio test — M1a vs M2a and M7 vs M8 (df = 2), and M8a vs M8 as a check.
- **Finding the sites**: when the test is significant, the Bayes Empirical Bayes (BEB) posterior probability that each codon belongs to the ω > 1 class identifies the candidate sites (for example P > 0.95).
- **What they detect**: selection that acts on the same codons along many branches (recurrent diversifying selection). Selection on one lineage only is better tested with branch-site model A.

The models: M0 (one ω), M1a and M2a, M3 (discrete), M7 and M8 (beta), M8a, and M2a_rel (the null for clade model C). PAML AI Assistant runs them on the Prepare tab under **Site models** and shows the results in the site-model viewer.
""", alt=["explain the site models", "how do site models work", "site model definition overview", "NSsites models", "site classes posterior BEB"],
kw=["사이트 모델이 뭐", "사이트 모델 설명", "사이트 모델은", "NSsites 모델"], see=["studio:sitetests", "studio:m1m2", "studio:m7m8"])

add("m0", "Models", "What is M0 (the one-ratio model)?", """
M0 (`model = 0, NSsites = 0`; Goldman & Yang 1994) assumes **one ω for all codons and all branches**. Its parameters are ω, the transition/transversion ratio κ, the codon frequencies (set by CodonFreq) and the branch lengths.

- ω under M0 is an average over the whole gene and tree. It is almost always well below 1, even when some sites are under positive selection, because most codons are conserved.
- M0 is the null model for the branch models (two-ratio, free-ratio) and for M3 (M0 vs M3 tests whether ω varies among sites).
- Its branch lengths and κ are good starting values for more complex models.

M0 is not a test of positive selection by itself.
""", alt=["one ratio model", "one-ratio model M0", "M0 model definition", "model 0 NSsites 0", "what does M0 mean"],
kw=["M0이 뭐", "M0 뭐", "M0 모델", "원 레이쇼", "one-ratio"], see=["studio:meanw", "studio:m0m3"])

add("m1m2", "Models", "What are M1a (nearly neutral) and M2a (positive selection)?", """
Both are site models: ω varies among codons but is the same on all branches.

- **M1a, NearlyNeutral** (`NSsites = 1`): two site classes — a proportion p₀ with 0 < ω₀ < 1 (conserved) and p₁ = 1 − p₀ with ω₁ = 1 (neutral).
- **M2a, PositiveSelection** (`NSsites = 2`): adds a third class, p₂ = 1 − p₀ − p₁, with ω₂ > 1.
- **Test**: M1a vs M2a, 2ΔlnL against χ² with df = 2. It is the more conservative of the site-model tests.
- **Sites**: if the test is significant, the codons with a high Bayes Empirical Bayes (BEB) posterior probability of belonging to the ω₂ class are the candidate sites.

The "a" versions (Wong et al. 2004; Yang et al. 2005) replaced the old M1 and M2, which fixed ω₀ = 0. If ω₂ is estimated at about 1, or p₂ is about 0, the two models have the same lnL and the test is not significant.
""", alt=["M1a M2a definition", "nearly neutral model", "positive selection model M2a", "NSsites 1 2", "M1a vs M2a"],
kw=["M1a가 뭐", "M2a가 뭐", "M1a 모델", "M2a 모델", "M1a M2a"], see=["studio:sitetests", "studio:m2ap1"])

add("m3", "Models", "What is M3 (the discrete model)?", """
M3 (`NSsites = 3`) divides codons into K site classes (ncatG, usually 3), each with its own proportion and its own ω, all estimated freely.

- **M0 vs M3** tests whether ω varies among sites (df = 2K − 2, i.e. 4 with three classes). It is almost always significant and is **not** a test of positive selection: a class with ω > 1 under M3 is not evidence on its own.
- M3 is useful for describing the ω distribution of a gene. With many classes (large ncatG) some classes often end up with the same ω (see the FAQ on duplicated ω estimates).
""", alt=["discrete model M3", "M3 model definition", "NSsites 3", "site classes with free omega"],
kw=["M3가 뭐", "M3 모델", "이산 모델"], see=["studio:m0m3", "faq:Why did I get duplicated ω estimates when I used many categories under M3?"])

add("m7m8", "Models", "What are M7 (beta) and M8 (beta&ω)?", """
Both are site models in which ω varies among codons according to a **beta distribution** between 0 and 1.

- **M7, beta** (`NSsites = 7`): ω follows a beta(p, q) distribution on (0, 1), approximated by ncatG = 10 equal-probability classes. No site can have ω > 1.
- **M8, beta&ω** (`NSsites = 8`): adds one class, proportion p₁, with ωₛ ≥ 1. The beta part has proportion p₀ = 1 − p₁.
- **Test**: M7 vs M8, 2ΔlnL against χ² with df = 2. It is more powerful but less conservative than M1a vs M2a, because the beta distribution may fit nearly neutral sites badly and push them into the extra class.
- **Check**: when only M7 vs M8 is significant, also run **M8a vs M8** (M8a fixes ωₛ = 1).

The shape of the beta distribution (p and q) can be U-shaped, L-shaped or bell-shaped, so M7 is flexible for sites under purifying selection.
""", alt=["beta model M7", "beta and omega model M8", "NSsites 7 8", "M7 vs M8", "beta distribution of omega"],
kw=["M7이 뭐", "M8이 뭐", "M7 모델", "M8 모델", "베타 분포", "M7 M8"], see=["studio:sitetests", "studio:m8a", "studio:m7only"])

add("m8a", "Models", "What is M8a (beta&ωs = 1), and how is it tested?", """
M8a is M8 with the extra class fixed at **ωₛ = 1** (`NSsites = 8, fix_omega = 1, omega = 1`; Swanson et al. 2003; Wong et al. 2004). It allows neutral sites in addition to the beta distribution, but no positive selection.

- **Test**: M8a vs M8. Because ωₛ = 1 lies on the boundary of M8's parameter space (ωₛ ≥ 1), the null distribution is the 50:50 mixture of 0 and χ²₁: critical values 2.71 (5%) and 5.41 (1%). χ²₁ (3.84 and 6.63) is more conservative.
- Use it when M7 vs M8 is significant but M1a vs M2a is not: if M8a vs M8 is also not significant, the M8 result may come from neutral sites rather than positive selection.

In PAML AI Assistant tick **M8a** with the site models; the LRT is shown next to M7 vs M8.
""", alt=["M8a model", "beta and omega = 1", "M8a vs M8 test", "null model for M8"],
kw=["M8a가 뭐", "M8a 모델", "M8a"], see=["studio:sitetests"])

add("modelb", "Models", "What is branch-site model B, and why does the app use model A?", """
Yang & Nielsen (2002) introduced two branch-site models:

- **Model A** (`model = 2, NSsites = 2`): site classes 0 and 1 have ω₀ and ω₁ = 1 on all branches; classes 2a and 2b have ω₂ on the foreground.
- **Model B** (`model = 2, NSsites = 3`): the same structure, but ω₀ and ω₁ of classes 0 and 1 are both free parameters (discrete, like M3). Its null was M3 with two site classes (`model = 0, NSsites = 3, ncatG = 2`).

Simulations showed that the original tests could give false positives (Zhang 2004). Model A was then modified (0 < ω₀ < 1 instead of ω₀ = 0) and tested against the same model with ω₂ = 1 fixed — **Test 2, the branch-site test of positive selection** (Yang et al. 2005; Zhang et al. 2005). The PAML manual recommends this test, uses BEB only with model A and calls the model B test an old test it does not recommend. PAML AI Assistant therefore runs model A and its null only.
""", alt=["model B branch-site", "old branch-site model B", "NSsites 3 model 2", "model A vs model B"],
kw=["모델 B", "모델 B가 뭐", "브랜치 사이트 모델 B"], see=["studio:bsmodel", "studio:test1"])

add("codonmodel", "Models", "What is a codon substitution model (GY94, MG94, CodonFreq)?", """
A codon model describes how one of the 61 sense codons (universal code) changes into another. codeml's basic model is a simplified form of **Goldman & Yang (1994), GY94**: only single-nucleotide changes are allowed, and the rate from codon i to codon j is

- π_j for a synonymous transversion, κπ_j for a synonymous transition,
- ωπ_j for a nonsynonymous transversion, ωκπ_j for a nonsynonymous transition,

where κ is the transition/transversion ratio, ω = dN/dS and π_j the equilibrium frequency of codon j. Under this model ω equals dN/dS.

**Codon frequencies (CodonFreq)**: 0 equal (1/61), 1 F1×4, 2 F3×4 (from the nucleotide frequencies at the three positions; a common choice), 3 F61 (each codon its own frequency), 4 F1×4MG and 5 F3×4MG (the rate depends on the target nucleotide rather than the target codon, as in **Muse & Gaut 1994, MG94**), 6 FMutSel0 and 7 FMutSel (mutation–selection models; Yang & Nielsen 2008).

All of codeml's branch, site, branch-site and clade models are built on this model, with ω allowed to vary.
""", alt=["GY94 model", "MG94 model", "Goldman Yang model", "Muse Gaut", "codon model definition", "F3x4 F61 codon frequencies", "kappa transition transversion codon"],
kw=["코돈 모델", "코돈 치환 모델", "GY94", "MG94", "코돈 빈도"], see=["manual:Codon substitution models"])

add("nucmodels", "Models", "Which nucleotide models are in baseml and MCMCtree (JC69, K80, HKY85, GTR)?", """
baseml (and MCMCtree for nucleotide data) chooses the substitution model with `model`:

- **0 JC69**: equal rates and equal base frequencies.
- **1 K80**: transitions and transversions at different rates (κ).
- **2 F81**: equal rates, unequal base frequencies.
- **3 F84** and **4 HKY85**: κ plus unequal base frequencies.
- **5 T92** (GC content only) and **6 TN93** (two transition rates).
- **7 REV**, also called **GTR**: six exchangeability rates and unequal base frequencies. baseml also has 8 UNREST and the variants 9 REVu and 10 UNRESTu.

Rate variation among sites is added with a gamma distribution (`alpha` > 0, `ncatG` categories, usually 4 or 5), e.g. HKY85+Γ.

On the MCMCtree tab you choose the model and tick gamma rates; with the approximate likelihood (usedata = 3), baseml computes the gradient and Hessian under that model. HKY85+Γ is a usual choice for dating; for codon-position partitions each partition gets its own parameters. Amino-acid data use an empirical model instead (WAG, LG or JTT, ±F, on the MCMCtree tab).
""", alt=["HKY85 model", "GTR model", "JC69 K80 F84 TN93 REV", "nucleotide substitution model", "which substitution model for mcmctree", "baseml model numbers", "gamma rates alpha ncatG"],
kw=["염기 치환 모델", "치환 모델", "HKY", "GTR", "감마"], see=["manual:Nucleotide substitution models"])

add("aamodels", "Models", "Which amino-acid models can I use (WAG, LG, JTT)?", """
For protein sequences (codeml with `seqtype = 2`), `model = 2` (empirical) or `model = 3` (empirical + F, with the amino-acid frequencies of the data) reads an exchangeability matrix from the file named by `aaRatefile`. PAML's `dat/` folder has, among others, **wag.dat** (WAG; Whelan & Goldman 2001), **lg.dat** (LG), **jones.dat** (JTT), **dayhoff.dat**, **mtmam.dat** and **mtREV24.dat**. `model = 0` is the Poisson model (equal rates).

PAML AI Assistant uses amino-acid models only on the MCMCtree tab: with amino-acid alignments, choose **WAG**, **LG** or **JTT**, each with or without **+F** (`model = 2` or `3`); codeml computes the Hessian step under that model. The built-in MCMCtree example uses LG+F+Γ, as in the PAML tutorial on amino-acid data. Selection analyses (ω) need codon data: site, branch-site and clade models cannot run on protein sequences.
""", alt=["amino acid substitution model", "WAG LG JTT", "aaRatefile", "protein model mcmctree", "empirical amino acid model"],
kw=["아미노산 모델", "단백질 모델", "WAG", "LG 모델"], see=["studio:aa", "manual:Amino acid substitution models"])

add("aimodel", "Getting started", "Which AI model answers my questions, and how good is it?", """
That depends on what you chose in **AI settings**; with AI answers switched off, no model is used and the panel shows knowledge-base entries.

- **Free local AI (desktop app)**: Google **Gemma 4 E2B** (≈2.8 GB; fast, for computers with 8 GB of memory or more) or **Gemma 4 E4B** (≈4.6 GB; better answers, recommended on Apple silicon with 16 GB or computers with 32 GB). They run on your computer with the app's built-in engine (llama.cpp). Small local models give shorter, less precise answers and can be wrong on details; they get fewer knowledge-base excerpts so that they stay fast.
- **Cloud AI with your API key**: Claude (Anthropic), Gemini (Google) or GPT (OpenAI), the model you pick in AI settings. These are much larger models and usually give the most accurate explanations.
- **Ollama or another OpenAI-compatible server** (advanced): whichever model you set there.

Every AI answer is built from the closest knowledge-base entries (PAML manual, MCMCtree tutorials, PAML FAQ, PAML GitHub issues, PAML AI Assistant notes), which are listed under *Sources* — check them. AI is used only for answers; analyses never use it.
""", alt=["what AI model does the assistant use", "which llm", "what is gemma", "gemma 4 e2b e4b", "local model quality", "AI answers are poor"],
kw=["AI 모델", "어떤 AI", "젬마", "gemma", "답변 품질", "AI가 답을 못"], see=["studio:aiassist"])

import pathlib
json.dump(Q, open(pathlib.Path(__file__).resolve().parent / "curated.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(Q), "curated entries")
