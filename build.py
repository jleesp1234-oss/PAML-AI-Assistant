import base64, gzip, json, re, sys, pathlib
S = pathlib.Path(__file__).parent / "src"
D = pathlib.Path(__file__).parent / "dist"
rd = lambda n: (S/n).read_text(encoding="utf-8")

def js_str(s):  # safe inside <script>
    return json.dumps(s, ensure_ascii=False).replace("</", "<\\/").replace("<!--", "<\\!--")

# Inside PAML AI Assistant the viewers start from the example and do not auto-save to this browser:
# results come from run history instead (a saved standalone copy keeps the normal behaviour).
IN_STUDIO = """const IN_STUDIO = (()=>{ try{ return window.parent!==window && !!window.parent.PAML_STUDIO; }catch(_){ return false; } })();
"""
EXPDB_HOOK = r"""
/* example structure (AlphaFold model of duck Mx) loaded with the example, P >= 0.95, rainbow */
async function exPdb(){ const el=document.getElementById("ex-pdb"); if(!el || !window.PDB3D || !document.getElementById("pdbPanel")) return false;
  try{ const bin=Uint8Array.from(atob(el.textContent.trim()),c=>c.charCodeAt(0));
    const txt=await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    if(S.example) window.PDB3D.loadWith(txt, el.dataset.name, {minPP:0.95, color:"rainbow", example:true}); }catch(e){ console.error(e); }
  return true; }
function exPdbLater(n){ n=n||0; setTimeout(async()=>{ if(!(await exPdb()) && n<20) exPdbLater(n+1); }, 50); }
function exPdbOff(){ if(window.PDB3D && window.PDB3D.isExample()) window.PDB3D.clear(); }
document.getElementById("btnExample").addEventListener("click", ()=>exPdbLater());
document.getElementById("btnClear").addEventListener("click", exPdbOff);
(function(){ const L=window.PAMLStudio.load; window.PAMLStudio.load=function(...a){ exPdbOff(); return L.apply(this,a); }; })();
"""
def patch_viewer(html, kind):
    # 1) drop any embedded saved state
    html = re.sub(r'(<script id="embedded-data" type="application/json">)(.*?)(</script>)', r'\1null\3', html, flags=re.S)
    html = re.sub(r'(<script type="application/json" id="savedState">)(.*?)(</script>)', r'\1\3', html, flags=re.S)
    # 2) studio hook, inserted right before the viewer's init code
    if kind == "bs":
        hook = """
/* ---- PAML AI Assistant hook ---- */
window.PAMLStudio = { load(texts, srcs, note){ S.text={...texts}; S.src={...srcs}; S.example=false; S.restored=note||null; S.fgUser=new Map(); S.selSite=null; update(); window.scrollTo(0,0); } };
""" + IN_STUDIO
        anchor = "(function init(){"
        hook += EXPDB_HOOK
    else:
        hook = """
/* ---- PAML AI Assistant hook ---- */
window.PAMLStudio = { load(texts, srcs, note){ S.text={...texts}; S.src={...srcs}; S.example=false; S.shared=null; S.restored=note||null; S.selSite=null; S.model=null; S.treeModel=null; update(); window.scrollTo(0,0); } };
""" + IN_STUDIO
        anchor = "if(!loadEmbedded() && !loadLocal()) loadExample();"
        m8fix = """  /* M8 vs M8a: M8a is M8 with ω fixed at 1, so it has one parameter fewer (decided by np, not by ω̂ = 1) */
  (function(){ const e=[]; parsed.forEach((r,fi)=>r.blocks.forEach(b=>{ if(b.num===8 && b.beta){ b.key="8"; e.push({b,fi,solo:r.blocks.length===1}); } }));
    const w1=x=>Math.abs(x.b.beta.w-1)<1e-9;
    if(e.length>=2){ const lo=Math.min(...e.map(x=>x.b.np)), hi=Math.max(...e.map(x=>x.b.np)); if(lo<hi) e.forEach(x=>{ if(x.b.np===lo) x.b.key="8a"; }); else e.forEach(x=>{ if(w1(x) && x.fi>0) x.b.key="8a"; }); }
    else if(e.length===1 && w1(e[0]) && (e[0].fi>0 || (e[0].solo && parsed.length>1))) e[0].b.key="8a";
  })();
"""
        a2 = "  parsed.forEach(r=>r.blocks.forEach(b=>{\n    if(b.lnL==null) return;"
        assert html.count(a2)==1, "m8 anchor"
        html = html.replace(a2, m8fix + a2)
    if kind != "bs": hook += EXPDB_HOOK + "loadExample = (f => function(...a){ const r=f.apply(this,a); exPdbLater(); return r; })(loadExample);\n"
    assert html.count(anchor) == 1, (kind, html.count(anchor))
    html = html.replace(anchor, hook + anchor)
    auto = "    if(S.example || !Object.keys(S.text).length) return;   // never overwrite real work with the example"
    assert html.count(auto) == 1, (kind, "autosave")
    html = html.replace(auto, "    if(S.example || !Object.keys(S.text).length || (typeof IN_STUDIO!==\"undefined\" && IN_STUDIO)) return;   // never overwrite real work with the example")
    if kind == "bs":
        a = "  try{ const t=localStorage.getItem(LS_KEY); if(t) st=JSON.parse(t); }catch(_){ st=null; }"
        assert html.count(a) == 1, "bs local"
        html = html.replace(a, "  if(!IN_STUDIO){ try{ const t=localStorage.getItem(LS_KEY); if(t) st=JSON.parse(t); }catch(_){ st=null; } }")
    else:
        a = "if(!loadEmbedded() && !loadLocal()) loadExample();"
        assert html.count(a) == 1, "sm local"
        html = html.replace(a, "if(!loadEmbedded() && (IN_STUDIO || !loadLocal())) loadExample();")
    # 3D structure panel (shared by both viewers). It goes right before the viewer's main script so the
    # page copy each viewer takes for "save as HTML" (PRISTINE / PAGE_SRC) already contains it.
    mark = "const PRISTINE" if kind == "bs" else "const PAGE_SRC"
    i = html.index(mark); j = html.rindex("<script>", 0, i)
    lib = base64.b64encode(gzip.compress((S/"vendor"/"3Dmol.min.js").read_bytes(), 9, mtime=0)).decode()
    # example structure: AlphaFold DB model of duck Mx (AF-P33238-F1, CC BY 4.0), shown with the viewer's example
    expdb = base64.b64encode(gzip.compress((S/"examples"/"AF-P33238-F1-model_v6.pdb").read_bytes(), 9, mtime=0)).decode()
    html = (html[:j] + '<script type="text/plain" id="ex-pdb" data-name="AF-P33238-F1-model_v6.pdb">' + expdb + "</script>\n"
            + '<script type="text/plain" id="lib-3dmol">' + lib + "</script>\n"
            + "<script>\n" + rd("pdb3d.js") + "\n</script>\n" + "<script>\n" + rd("alnformats.js") + "\n</script>\n" + html[j:])
    # the viewers read MEGA / NEXUS alignments through the same converter
    pa = "function parseAlignment(text){"
    assert html.count(pa) == 1, (kind, "parseAlignment")
    html = html.replace(pa, pa + ' { const c=(typeof otherToFasta==="function")?otherToFasta(text):null; if(c) text=c; }')
    html = html.replace('hint:"FASTA/PHYLIP/Clustal"', 'hint:"FASTA/PHYLIP/Clustal/MEGA/NEXUS"')
    html = html.replace("Only FASTA, PHYLIP and Clustal formats can be read", "Only FASTA, PHYLIP, Clustal, MEGA and NEXUS alignments can be read")
    return html

wasm = (S/"codeml.wasm").read_bytes()
wasm_b64 = base64.b64encode(gzip.compress(wasm, 9, mtime=0)).decode()
# MCMCtree: mcmctree.wasm, and baseml.wasm for its Hessian step (loaded only when the MCMCtree tab is used)
mc_b64 = base64.b64encode(gzip.compress((S/"mcmctree.wasm").read_bytes(), 9, mtime=0)).decode()
bm_b64 = base64.b64encode(gzip.compress((S/"baseml.wasm").read_bytes(), 9, mtime=0)).decode()
wag = (pathlib.Path(__file__).parent / "src" / "wag.dat").read_text()
worker_src = rd("wasi-mini.js") + "\n" + rd("worker_glue.js")
# Examples from the PAML tutorials on GitHub (abacus-gene/paml-tutorial, GPL-3.0; src/examples/README.md):
# codeml: Mx genes of 10 mammals and 2 birds (Álvarez-Carretero, Kapli & Yang 2023), duck and chicken branches #1;
# pal2nal: the same genes as a protein alignment (MAFFT) and unaligned CDS;
# MCMCtree: 12 mitochondrial proteins of 7 apes, LG+F+Γ (mcmctree-approxlnL-aa)
# trees are rooted between mammals and birds (the app unroots them for codeml; the drawing keeps the root)
_mxprot = rd("examples/Mx_protein_mafft.fasta"); _mxtree = rd("examples/Mx_duckchicken_rooted.tree")
example = {"codon": rd("examples/Mx_aln.phy"), "tree": _mxtree,
           "prot": re.sub(r"^>(\S+)", r">\1_Mx", _mxprot, flags=re.M),
           "p2n_prot": _mxprot, "p2n_cds": rd("examples/Mx_cds_unaligned.fasta"), "p2n_tree": _mxtree.replace("_Mx", ""),
           "clade_tree": rd("examples/Mx_primates_clade_rooted.tree")}
dating_example = {"seq": rd("examples/mtCDNApri_aa.phy"), "tree": "7 1\n((((human, (chimpanzee, bonobo)), gorilla), (orangutan, sumatran)), gibbon);\n"}
# PAML Q&A knowledge base: PAML AI Assistant notes + PAML FAQ + GitHub issues + PAML manual + MCMCtree tutorials + PAML tutorials on GitHub + PAML Wiki (GPL-3.0)
def build_kb():
    cur = json.loads(rd("kb/curated.json")); faq = json.loads(rd("kb/faq.json")); man = json.loads(rd("kb/manual.json")); gh = json.loads(rd("kb/github.json")); tut = json.loads(rd("kb/tutorial.json")); pt = json.loads(rd("kb/pamltut.json")); wk = json.loads(rd("kb/wiki.json"))
    kb = cur + faq + gh + man + tut + pt + wk
    def find(ref):
        src, title = ref.split(":", 1)
        for i, e in enumerate(kb):
            if src == "studio" and e["src"] == "studio" and e.get("id") == title: return i
            if src == "faq" and e["src"] == "faq" and e["q"] == title: return i
            if src == "manual" and e["src"] == "manual" and title in (e["q"], f"{e['cat']}/{e['q']}"): return i
            if src == "tutorial" and e["src"] == "tutorial" and e["q"] == title: return i
            if src == "pamltut" and e["src"] == "pamltut" and e["q"] == title: return i
            if src == "wiki" and e["src"] == "wiki" and f'{e["cat"]}/{e["q"]}' == title: return i
        raise SystemExit("kb ref not found: " + ref)
    for e in kb:
        e["see"] = [find(r) for r in e.get("see", [])]
        for k in ("alt", "kw", "id"):
            if not e.get(k): e.pop(k, None)
        if not e["see"]: e.pop("see")
    return base64.b64encode(gzip.compress(json.dumps(kb, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0)).decode()
kb_b64 = build_kb()
# pdf.js (Mozilla, Apache-2.0; src/vendor/pdfjs.LICENSE) for "My PDFs": text extraction in the browser, unpacked only when a PDF is added
gz64 = lambda n: base64.b64encode(gzip.compress((S/"vendor"/n).read_bytes(), 9, mtime=0)).decode()
# the worker runs as a classic script: module workers from blob: URLs are refused on file:// pages
_wk = (S/"vendor"/"pdf.worker.min.mjs").read_text(encoding="utf-8")
assert _wk.count("export{WorkerMessageHandler};") == 1 and len(re.findall(r"(?<![\w.$])export\s*[{*]|(?<![\w.$])export\s+(?:const|let|var|function|class|default)\b", _wk)) == 1
_wk = _wk.replace("export{WorkerMessageHandler};", "").replace("import.meta.url", "self.location.href")
pdfjs_lib = gz64("pdf.min.mjs")
# precomputed example jobs for the Branch and Clade result pages (see src/examples/jobs/make_example_jobs.py)
exjobs_b64 = base64.b64encode(gzip.compress(json.dumps({k: json.loads((S/"examples"/"jobs"/f"mx_{k}.json").read_text()) for k in ("branch", "clade")}, separators=(",", ":")).encode(), 9, mtime=0)).decode()
pdfjs_worker = base64.b64encode(gzip.compress(_wk.encode("utf-8"), 9, mtime=0)).decode()
tpl_bs = patch_viewer(rd("viewer_bs.html"), "bs")
tpl_sm = patch_viewer(rd("viewer_sm.html"), "sm")

page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>PAML AI Assistant</title>
<meta name="description" content="PAML AI Assistant — a GUI for PAML codeml (selection analyses) and MCMCtree (divergence times).">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap">
<style>
{rd("base.css")}
{rd("studio.css")}
</style>
</head>
<body>
{rd("body.html")}
<script type="application/octet-stream" id="codeml-wasm">{wasm_b64}</script>
<script type="application/octet-stream" id="mcmctree-wasm">{mc_b64}</script>
<script type="application/octet-stream" id="baseml-wasm">{bm_b64}</script>
<script type="text/plain" id="wag-dat">{wag}</script>
<script type="text/plain" id="aa-lg-dat">{(S/"aa"/"lg.dat").read_text()}</script>
<script type="text/plain" id="aa-jones-dat">{(S/"aa"/"jones.dat").read_text()}</script>
<script type="application/octet-stream" id="kb-data">{kb_b64}</script>
<script type="application/octet-stream" id="example-jobs">{exjobs_b64}</script>
<script type="application/octet-stream" id="pdfjs-lib">{pdfjs_lib}</script>
<script type="application/octet-stream" id="pdfjs-worker">{pdfjs_worker}</script>
<script>
const WORKER_SRC = {js_str(worker_src)};
const TPL_BS = {js_str(tpl_bs)};
const TPL_SM = {js_str(tpl_sm)};
const EXAMPLE = {js_str(json.dumps(example))};
const DATING_EXAMPLE = JSON.parse({js_str(json.dumps(dating_example))});

</script>
<script>
{rd("alnformats.js")}
{rd("app.js").replace("const EXAMPLE_PLACEHOLDER=null;","")}
{rd("dating.js")}
{rd("webai.js")}
{rd("assistant.js")}
</script>
</body>
</html>
"""
page = page.replace("const EXAMPLE = " + js_str(json.dumps(example)) + ";", "const EXAMPLE = JSON.parse(" + js_str(json.dumps(example)) + ");")
D.mkdir(exist_ok=True)
out = D / "paml_ai_assistant.html"
out.write_text(page, encoding="utf-8")
print(out, f"{out.stat().st_size/1024:.0f} KB", f"wasm gz b64 {len(wasm_b64)/1024:.0f} KB")
