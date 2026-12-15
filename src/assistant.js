/* ---------------- PAML Q&A assistant ----------------
   Offline question answering over three sources: PAML AI Assistant notes (written for this app),
   the PAML FAQ, the PAML manual (both by Ziheng Yang) and the MCMCtree tutorials (dos Reis, Álvarez-Carretero & Yang),
   all distributed with PAML under GPL-3.0.
   Retrieval is BM25 over titles, alternative phrasings and keywords; Korean questions are
   expanded with an English keyword map. "Explain my result" reads the latest finished run. */
(function(){
"use strict";
let KB=null, IDX=null, kbPromise=null;
const SRC_LABEL={studio:"PAML AI Assistant notes", faq:"PAML FAQ (Z. Yang, 2005; some items are dated)", manual:"PAML manual 4.10.8", github:"GitHub issue", tutorial:"MCMCtree tutorials (dos Reis, Álvarez-Carretero & Yang, 2017; written for PAML 4.9e)"};
const SRC_W={studio:1.3, faq:1.0, github:0.95, tutorial:0.9, pamltut:0.9, wiki:0.8, manual:0.8, mypdf:1.0};
SRC_LABEL.wiki="PAML Wiki (github.com/abacus-gene/paml/wiki)";
SRC_LABEL.pamltut="PAML tutorials on GitHub (abacus-gene/paml-tutorial)";
SRC_LABEL.mypdf="My PDF (added by you, kept on this computer only)";
const srcShort=src=>src==="studio"?"notes":src==="mypdf"?"my PDF":src==="pamltut"?"PAML tutorials":src==="wiki"?"PAML Wiki":src;
const STOP=new Set("a an the of to in on for and or is are was were be been do does did i my me we our you your it its this that these those with by at as from can could should would will how what which why when where who whom whose there here than then so if not no yes about into over under also only just any some such very more most much many may might must have has had get got use used using".split(" "));
const KO=[["브랜치 사이트","branchsite"],["브랜치사이트","branchsite"],["가지-사이트","branchsite"],["가지 사이트","branchsite"],["사이트 모델","site model"],["브랜치 모델","branch model"],
 ["양성선택","positive selection"],["베타 분포","beta distribution M7 M8"],["베타","beta M7 M8"],["이산","discrete M3"],["중립","neutral"],["양성 선택","positive selection"],["정화선택","purifying selection"],["선택압","selection pressure"],["귀무가설","null"],["귀무","null"],["대립가설","alternative"],["대립","alternative"],
 ["유의","significant"],["p값","p value"],["피값","p value"],["자유도","df degrees freedom"],["카이제곱","chi square"],["임계값","critical value"],["우도비","likelihood ratio"],["로그우도","lnL log likelihood"],["우도","likelihood"],
 ["계통수","tree"],["계통도","tree"],["트리","tree"],["언루트","unrooted"],["루트","root rooted"],["뿌리","root rooted"],["정렬","alignment"],["서열","sequence"],["갭","gap"],
 ["정지 코돈","stop codon"],["스톱 코돈","stop codon"],["종결 코돈","stop codon"],["비동의","nonsynonymous"],["동의","synonymous"],["코돈 빈도","codon frequency CodonFreq"],["코돈","codon"],["빈도","frequency"],
 ["초기값","initial starting value"],["초깃값","initial starting value"],["초기","initial starting"],["수렴","converge convergence"],["국소","local optimum"],["오메가","omega"],["비율","proportion ratio"],
 ["가지 길이","branch length"],["가지","branch"],["전경","foreground"],["포그라운드","foreground"],["배경","background"],["백그라운드","background"],["표시","mark label"],["마크","mark label"],["라벨","label"],
 ["사후확률","posterior probability"],["위양성","false positive"],["과대","overestimate false positive"],["인용","cite citation"],["단백질 구조","structure pdb"],["구조","structure"],["알파폴드","alphafold"],
 ["오래","time slow"],["느려","slow time"],["시간","time"],["오류","error"],["에러","error"],["실행","run"],["저장","save"],["공유","share"],["유전 암호","genetic code icode"],["유전암호","genetic code icode"],["미토콘드리아","mitochondrial"],
 ["결측","missing"],["모호","ambiguity"],["파라미터","parameter"],["모수","parameter"],["이질성","heterogeneity"],["다중검정","multiple testing"],["다중 검정","multiple testing"],["보정","correction calibration"],["타임트리","timetree calibration"],["분기시간","divergence time mcmctree"],["분기 시간","divergence time mcmctree"],["연대","dating divergence time"],["캘리브레이션","calibration"],["화석","fossil calibration"],["체인","chain mcmc"],["사전분포","prior"],
 ["해석","interpret"],["시뮬레이션","simulation evolver"],["조상 서열","ancestral sequence"],["표준오차","standard error"],["분기 시간","divergence time mcmctree"],["화석","fossil calibration"],["시계","clock"],
 ["아미노산","amino acid"],["단백질","protein"],["염기","nucleotide"],["포화","saturation"],["컨트롤 파일","control file ctl"],["제어 파일","control file ctl"],["설정","setting"],["파일 형식","file format"],
 ["뭐야","definition overview"],["뭔가요","definition overview"],["무엇","definition overview"],["뜻","definition meaning"],["의미","meaning definition"],["완전히 보존","fully conserved"],["보존","conserved"],["다분지","polytomy polytomies multifurcating non-binary"],["폴리토미","polytomy polytomies non-binary"],["다갈래","polytomy polytomies non-binary"],["세 갈래","trifurcation unrooted"],["파일 끝","end of file"],["끝","end"],["세그멘테이션","segmentation fault"],["세그폴트","segmentation fault"],["메모리","memory"],["동일","same identical"],["같은","same"],["버전","version"],["설치","install compile"],["컴파일","compile"],["맥","mac"],["윈도우","windows"],["리눅스","linux"],["헤더","header"],["형식 오류","format error"],["여러 유전자","multiple genes"],["유전자","gene"],["모델","model"],["사이트","site"],["결과","result"],["검정","test"],["입력","input"],["형식","format"],["이름","name"],["길이","length"],["추정","estimate"],["확률","probability"]]
  .sort((a,b)=>b[0].length-a[0].length);

/* ---------- text processing ---------- */
function stem(w){ if(w.length>5 && w.endsWith("ing")) return w.slice(0,-3); if(w.length>4 && w.endsWith("ies")) return w.slice(0,-3)+"y"; if(w.length>4 && w.endsWith("ed")) return w.slice(0,-2);
  if(w.length>3 && w.endsWith("es") && !w.endsWith("ses")) return w.slice(0,-2); if(w.length>3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0,-1); return w; }
function toks(s){
  s=String(s||"").toLowerCase().replace(/ω₂|w2\b|omega2|omega_2/g," omega omega2 ").replace(/ω|dn\/ds|\bw\b/g," omega ").replace(/[₀-₉]/g,c=>String(c.charCodeAt(0)-0x2080))
    .replace(/\b([a-z][a-z_]{2,14})\s*=\s*(-?\d{1,2})(?![\d.])/g,(m,k,v)=>` ${k} ${k.replace(/_/g,"")}${v.replace("-","m")} `).replace(/branch[- ]site/g," branchsite ").replace(/(?:model|모델)\s*([abcd])(?![a-z0-9])/g," model$1 ").replace(/χ²|chi-?square[d]?|chi2/g," chisquare ").replace(/2δlnl|2Δlnl|lrt\b/g," lrt likelihood ratio ").replace(/#1/g," mark1 foreground ").replace(/\baas?\b/g," amino acid ");
  return s.split(/[^a-z0-9]+/).filter(w=>w && w.length>1 && !STOP.has(w)).map(stem);
}
function expandKo(q){ let s=q, add=[]; for(const [k,v] of KO){ if(s.includes(k)){ add.push(v); s=s.split(k).join(" "); } } return add.join(" "); }
function build(){
  const docs=KB.map(e=>{ const tf=new Map(); const put=(t,w)=>toks(t).forEach(x=>tf.set(x,(tf.get(x)||0)+w));
    if(e.src==="mypdf"){ put(e.cat,0.3); put(e.a,1); let len=0; tf.forEach(v=>len+=v); return {tf,len}; }
    put(e.q,3); (e.alt||[]).forEach(a=>put(a,2)); (e.kw||[]).forEach(k=>{ if(!/[가-힣]/.test(k)) put(k,2); }); put(e.cat,0.5); put(e.a,1);
    let len=0; tf.forEach(v=>len+=v); return {tf,len}; });
  const df=new Map(); docs.forEach(d=>d.tf.forEach((_,t)=>df.set(t,(df.get(t)||0)+1)));
  const avg=docs.reduce((s,d)=>s+d.len,0)/docs.length; IDX={docs,df,avg,N:docs.length};
}
/* ---------- semantic layer 1: PAML concept vocabulary ----------
   Everyday words → the PAML terms the entries use (added to the query with weight 0.6). General domain vocabulary,
   not phrases of the test questions. */
const CONCEPTS=[
 [/\b(twice|again|each time|every time|rerun|re-run|run it \w+ times?|not reproducible|different (result|answer|value)s?|change[sd]? (every|each|between))/, "converge local optimum starting initial values lnL"],
 [/\b(lineage|lineages|branch of interest|branches of interest|which branch|clade of interest)\b/, "branch foreground mark label"],
 [/\b(tell the program|specify|indicate|designate|tag|flag)\b.*\b(branch|lineage|clade)/, "mark label foreground #1"],
 [/\b(absurd|huge|enormous|extreme|unrealistic|crazy|very (high|large))\b/, "999 large omega boundary w2"],
 [/\b(phylogeny|phylogenetic tree|topology|newick)\b/, "tree file"],
 [/\b(missing data|indels?|gappy|blank columns?|unknown bases?|n's)\b/, "gaps cleandata ambiguity"],
 [/\b(triplets?|reading frame|divisible by (3|three)|length.*(3|three))\b/, "codon multiple of 3 nucleotides"],
 [/\b(darwinian|adaptive|adaptation|diversifying|accelerated|fast[- ]evolving|rapidly evolving)\b/, "positive selection omega higher"],
 [/\b(fits? worse|worse fit|poorer fit|lower likelihood|more complex model)\b/, "alternative null lnL lower local optimum"],
 [/\b(residues?|codons?|positions?)\b.*\b(supported|significant|identified|detected)\b/, "BEB sites posterior probability"],
 [/\b(p-?values?|adjust|correction|false discovery|fdr|bonferroni|many (tests|branches|lineages|genes))\b/, "multiple testing correction"],
 [/\b(same score|identical (score|lnl|likelihood)|equal (score|lnl|likelihood))\b/, "same lnL identical p = 1"],
 [/\bbeta\b/, "M7 M8"], [/\bdiscrete\b.*\bmodel|\bselection (class|category)\b/, "M1a M2a site class"],
 [/\b(translation table|mitochondri\w*|genetic code)\b/, "icode genetic code"],
 [/\b(keep|fix|fixed|use) (the |my )?branch lengths?\b/, "fix_blength branch lengths"],
 [/\b(taxon|taxa|labels?|names?|ids?)\b.*\b(inconsistent|differ|mismatch|do not match|don't match)\b/, "sequence names match tree"],
 [/\b(saturat\w*|too divergent|very divergent|ds (is )?(large|high|>))\b/, "divergent dS saturation"],
 [/\b(maximum|max|limit|how many)\b.*\b(taxa|sequences|species|seqs)\b/, "limits number of sequences large data"],
 [/\b(peptides?|proteins?|amino[- ]acids?)\b/, "amino acid seqtype"],
 [/\b(divergent selection|different selective pressure|between clades|among clades)\b/, "clade model C"],
 [/\b(private|confidential|privacy|uploaded?|cloud|server)\b/, "uploaded server privacy"],
 [/\b(fossils?|age of|minimum age|maximum age|bounds?)\b/, "calibration fossil"],
 [/\b(dating|divergence times?|time tree|timetree|molecular clock|dated)\b/, "mcmctree divergence time"],
 [/\b(oldest node|root age|upper bound)\b/, "RootAge root calibration"],
 [/\b(mixed|mixing|stationar\w*|burn-?in|ess|effective sample)\b/, "converge convergence chains"],
 [/\b(first|second|third|1st|2nd|3rd) (and|,) .*positions?\b|\bcodon positions?\b/, "partition codon positions"],
 [/\b(hessian|gradient|approximate likelihood|usedata)\b/, "approximate likelihood calculation usedata"],
 [/\b(build|compile|install)\b.*\b(source|mac|macos|linux|unix|windows)\b/, "compiling unix mac"],
 [/\b(simulat\w*|artificial|synthetic|power analysis)\b/, "evolver simulate"],
 [/\b(invariant|conserved|unchanged|identical) (column|site|position)s?\b/, "fully conserved site"],
 [/\b(unresolved|multifurcation|polytom\w*)\b/, "polytomies non-binary"],
 [/\b(manuscript|paper|write[- ]?up|report(ing)? (the|my) (analysis|results))\b/, "methods cite"],
 [/\b(slow|takes? (too )?long|hours|days|speed)\b/, "time large data"]];
const KO_CONCEPTS=[
 [/두 번|다시 돌|돌릴 때마다|매번|결과가 달라|값이 달라/, "converge local optimum starting initial values lnL"],
 [/어느 계통|어떤 계통|계통을 검사|어느 가지|어떤 가지/, "branch foreground mark label"],
 [/더 복잡|적합도가 (더 )?나쁘|적합도가 (더 )?낮/, "alternative null lnL lower local optimum"],
 [/화석|나이를|연대/, "calibration fossil mcmctree"],
 [/우연|잘못된 양성|신뢰할 수/, "false positive"],
 [/너무 커|비정상|말이 안/, "999 large omega boundary"]];
function expandConcepts(q){ const l=q.toLowerCase(); const add=[]; for(const [re,t] of CONCEPTS) if(re.test(l)) add.push(t); for(const [re,t] of KO_CONCEPTS) if(re.test(q)) add.push(t); return add.join(" "); }

/* ---------- semantic layer 2: latent concepts learned from the knowledge base (LSA) ----------
   Entries are TF-IDF vectors; the entry × entry similarity matrix is decomposed (Jacobi) once when the knowledge base
   loads, and questions are folded into the same k-dimensional concept space. Words that occur in the same entries
   end up close, so a question can match an entry that uses other words for the same idea. */
let LSA=null;
function buildLSA(k=QCFG.lsaK){
  const {docs,df,N}=IDX; const idf=t=>Math.log(1+(N-df.get(t)+0.5)/(df.get(t)+0.5));
  const vec=docs.map(d=>{ const m=new Map(); let nn=0; d.tf.forEach((f,t)=>{ const w=(1+Math.log(f))*idf(t); m.set(t,w); nn+=w*w; }); nn=Math.sqrt(nn)||1; m.forEach((w,t)=>m.set(t,w/nn)); return m; });
  const G=new Float64Array(N*N);
  for(let i=0;i<N;i++) for(let j=i;j<N;j++){ let s=0; const a=vec[i], b=vec[j]; const [x,y]=a.size<b.size?[a,b]:[b,a]; x.forEach((w,t)=>{ const v=y.get(t); if(v) s+=w*v; }); G[i*N+j]=G[j*N+i]=s; }
  // Jacobi eigen-decomposition of the symmetric N × N matrix
  const V=new Float64Array(N*N); for(let i=0;i<N;i++) V[i*N+i]=1;
  for(let sweep=0; sweep<12; sweep++){ let off=0;
    for(let p=0;p<N;p++) for(let q=p+1;q<N;q++){ const apq=G[p*N+q]; if(Math.abs(apq)<1e-12) continue; off+=apq*apq;
      const app=G[p*N+p], aqq=G[q*N+q]; const th=(aqq-app)/(2*apq); const t=Math.sign(th||1)/(Math.abs(th)+Math.sqrt(th*th+1)); const c=1/Math.sqrt(t*t+1), s=t*c;
      for(let r=0;r<N;r++){ const grp=G[r*N+p], grq=G[r*N+q]; G[r*N+p]=c*grp-s*grq; G[r*N+q]=s*grp+c*grq; }
      for(let r=0;r<N;r++){ const gpr=G[p*N+r], gqr=G[q*N+r]; G[p*N+r]=c*gpr-s*gqr; G[q*N+r]=s*gpr+c*gqr; }
      for(let r=0;r<N;r++){ const vrp=V[r*N+p], vrq=V[r*N+q]; V[r*N+p]=c*vrp-s*vrq; V[r*N+q]=s*vrp+c*vrq; } }
    if(off<1e-10) break; }
  const ord=[...Array(N).keys()].sort((a,b)=>G[b*N+b]-G[a*N+a]).slice(0,k).filter(c=>G[c*N+c]>1e-9);
  const lam=ord.map(c=>G[c*N+c]);
  const D=vec.map((_,i)=>{ const v=ord.map((c,j)=>V[i*N+c]*Math.sqrt(lam[j])); const n=Math.hypot(...v)||1; return v.map(x=>x/n); });
  LSA={vec, V, ord, lam, D, N, idf};
}
function lsaRank(q){
  if(!LSA) buildLSA(); const {vec,V,ord,lam,D,N,idf}=LSA;
  const qv=new Map(); toks(q+" "+expandKo(q)).forEach(t=>{ if(IDX.df.has(t)) qv.set(t,(qv.get(t)||0)+1); });
  if(!qv.size) return [];
  qv.forEach((f,t)=>qv.set(t,(1+Math.log(f))*idf(t)));
  const s=new Float64Array(N); for(let i=0;i<N;i++){ let x=0; qv.forEach((w,t)=>{ const v=vec[i].get(t); if(v) x+=w*v; }); s[i]=x; }
  const qr=ord.map((c,j)=>{ let x=0; for(let i=0;i<N;i++) x+=V[i*N+c]*s[i]; return x/Math.sqrt(lam[j]); }); const qn=Math.hypot(...qr)||1;
  return D.map((d,i)=>({i, s:d.reduce((a,x,j)=>a+x*qr[j],0)/qn})).filter(r=>r.s>0).sort((a,b)=>b.s-a.s);
}
/* hybrid (benchmark only): reciprocal-rank fusion of BM25 (with the concept vocabulary) and LSA */
const QCFG={lsaK:80, rrfK:20, wLsa:0.6, concept:true, defCap:0.3};
const DEFW=new Set(["definition","overview","meaning"]);
function hybrid(q){
  const a=bm25(q, QCFG.concept), b=lsaRank(q); const sc=new Map();
  a.res.forEach((r,k)=>sc.set(r.i,(sc.get(r.i)||0)+1/(QCFG.rrfK+k+1)));
  b.slice(0,60).forEach((r,k)=>sc.set(r.i,(sc.get(r.i)||0)+QCFG.wLsa/(QCFG.rrfK+k+1)));
  const res=[...sc].map(([i,s])=>({i, s:s*60})).sort((x,y)=>y.s-x.s);
  return {res, qt:a.qt, bm25top:a.res[0]?a.res[0].s:0};
}
const RANKERS={ bm25:q=>bm25(q,false).res, concepts:q=>bm25(q,true).res, lsa:q=>lsaRank(q), hybrid:q=>hybrid(q).res };
// the app uses BM25 + concept vocabulary: LSA did not improve retrieval on the test set (kb/eval/RESULTS.md) and is kept only as a benchmark baseline
function search(q){ return bm25(q, true); }
function bm25(q, concepts=true){
  const ko=expandKo(q); const en=concepts?expandConcepts(q):""; const isDef=/^\s*(what\s+(is|are)|what's|define|meaning of)\b|이란\s*\??\s*$|란\s*\?\s*$/i.test(q);
  const W=new Map(); toks(q+" "+ko).forEach(t=>W.set(t, ["definition","overview","meaning"].includes(t) ? 0.35 : 1)); if(isDef) ["definition","overview"].forEach(t=>{ if(!W.has(t)) W.set(t,0.35); });
  toks(en).forEach(t=>{ if(!W.has(t)) W.set(t,0.6); });
  const qt=[...W.keys()]; const ql=q.toLowerCase();
  const {docs,df,avg,N}=IDX, k1=1.2, b=0.6;
  // "what is …" words (definition, overview, meaning) only re-order entries that match the question's own words: capped at
  // QCFG.defCap × the content score, so general entries tagged "definition" do not win every "what is X" question
  const onlyDef=qt.every(t=>DEFW.has(t));
  const res=KB.map((e,i)=>{ const d=docs[i]; let s=0, sd=0;
    for(const t of qt){ const f=d.tf.get(t); if(!f) continue; const idf=Math.log(1+(N-df.get(t)+0.5)/(df.get(t)+0.5)); const x=W.get(t)*idf*f*(k1+1)/(f+k1*(1-b+b*d.len/avg)); if(DEFW.has(t)) sd+=x; else s+=x; }
    s = onlyDef ? sd : s+Math.min(sd, QCFG.defCap*s);
    (e.kw||[]).forEach(k=>{ if(/[가-힣]/.test(k) && ql.includes(k.toLowerCase())) s+=2.2; });
    return {i, s:s*SRC_W[e.src]}; }).filter(r=>r.s>0).sort((a,b)=>b.s-a.s);
  return {res, qt};
}

/* ---------- rendering ---------- */
const escH=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function inline(s){ return escH(s).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/`([^`]+)`/g,"<code>$1</code>").replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>").replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:]|$)/g,"$1<i>$2</i>"); }
/* AI answers: models often write math as LaTeX ($\omega_2$, $2\Delta\ln L$, $\chi^2_1$); shown as plain text with Unicode
   symbols and sub/superscripts (characters without a Unicode form become <sub>/<sup>) */
const TEX_SYM={alpha:"α",beta:"β",gamma:"γ",Gamma:"Γ",delta:"δ",Delta:"Δ",epsilon:"ε",varepsilon:"ε",zeta:"ζ",eta:"η",theta:"θ",Theta:"Θ",kappa:"κ",lambda:"λ",Lambda:"Λ",mu:"μ",nu:"ν",xi:"ξ",pi:"π",Pi:"Π",rho:"ρ",sigma:"σ",Sigma:"Σ",tau:"τ",phi:"φ",varphi:"φ",Phi:"Φ",chi:"χ",psi:"ψ",omega:"ω",Omega:"Ω",
  times:"×",cdot:"·",leq:"≤",le:"≤",geq:"≥",ge:"≥",neq:"≠",ne:"≠",approx:"≈",sim:"~",pm:"±",to:"→",rightarrow:"→",Rightarrow:"⇒",leftarrow:"←",infty:"∞",ldots:"…",dots:"…",cdots:"…",ln:"ln",log:"log",exp:"exp",max:"max",min:"min",sum:"Σ",prod:"Π",partial:"∂",sqrt:"√",
  quad:" ",qquad:" ",percent:"%",lt:"<",gt:">",mid:"|",vert:"|",hat:"",bar:"",tilde:"",left:"",right:"",big:"",Big:"",displaystyle:"",ell:"ℓ"};
const SUB={"0":"₀","1":"₁","2":"₂","3":"₃","4":"₄","5":"₅","6":"₆","7":"₇","8":"₈","9":"₉","+":"₊","-":"₋","=":"₌","(":"₍",")":"₎",a:"ₐ",e:"ₑ",o:"ₒ",x:"ₓ",h:"ₕ",k:"ₖ",l:"ₗ",m:"ₘ",n:"ₙ",p:"ₚ",s:"ₛ",t:"ₜ",i:"ᵢ",j:"ⱼ",r:"ᵣ",u:"ᵤ",v:"ᵥ"};
const SUP={"0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","+":"⁺","-":"⁻","=":"⁼","(":"⁽",")":"⁾",n:"ⁿ",i:"ⁱ","*":"*","′":"′"};
function texMath(m){
  let t=m.replace(/\\(?:text|mathrm|textrm|mathit|textit|textbf|mathbf|operatorname|mathcal)\s*\{([^{}]*)\}/g,"$1")
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,(a,x,y)=>{ const w=z=>/^[\w.\\]+$/.test(z)?z:`(${z})`; return `${w(x)}/${w(y)}`; }).replace(/\\sqrt\s*\{([^{}]*)\}/g,"√($1)")
    .replace(/\\([%$#&_{}])/g,"$1").replace(/\\[,;:!]|\\ /g," ").replace(/~/g," ")
    .replace(/\\([A-Za-z]+)/g,(a,w)=>TEX_SYM[w]!=null?TEX_SYM[w]:w);
  const scr=(x,map,o,c)=>[...x].every(ch=>map[ch]!=null)?[...x].map(ch=>map[ch]).join(""):`${o}${x}${c}`;
  t=t.replace(/_\{([^{}]*)\}|_([A-Za-z0-9])/g,(a,b,c)=>scr(b??c,SUB,"\u0010","\u0011"))
     .replace(/\^\{([^{}]*)\}|\^([A-Za-z0-9*′])/g,(a,b,c)=>scr(b??c,SUP,"\u0012","\u0013"));
  return t.replace(/[{}]/g,"").replace(/ {2,}/g," ").trim();
}
function texText(s){
  return String(s).replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]{1,120}?)(?<!\s)\$(?!\d)/g,(a,b,c,d,e)=>texMath(b??c??d??e))
    .replace(/\\(alpha|beta|gamma|delta|Delta|kappa|lambda|mu|omega|Omega|sigma|tau|theta|chi|pi|rho|phi)(?![A-Za-z])((?:_\{[^{}]*\}|_[A-Za-z0-9]|\^\{[^{}]*\}|\^[A-Za-z0-9])*)/g,a=>texMath(a));
}
const subSup=h=>h.replace(/\u0010([^\u0011]*)\u0011/g,"<sub>$1</sub>").replace(/\u0012([^\u0013]*)\u0013/g,"<sup>$1</sup>");
function md(text, src){
  if(src!=="studio" && src!=="github"){ // PAML documents: keep their wording, split paragraphs only
    return text.split(/\n\s*\n/).map(p=>`<p>${escH(p).replace(/\n/g, src==="faq"?"<br>":" ")}</p>`).join(""); }
  const out=[]; let list=null;
  text.split("\n").forEach(l=>{ const m=l.match(/^\s*[-•*+]\s+(.*)$/), n=l.match(/^\s*(\d{1,2})[.)]\s+(.*)$/);
    if(m||n){ const ol=!!n; if(!list || list.ol!==ol){ list=[]; list.ol=ol; list.start=ol?+n[1]:1; out.push(list); } list.push(ol?n[2]:m[1]); return; }
    list=null; const h=l.match(/^\s*#{1,6}\s+(.*)$/); if(h){ out.push(""); out.push(`**${h[1].replace(/\*\*/g,"")}**`); out.push(""); return; } if(l.trim()) out.push(l); else out.push(""); });
  let html="", para=[];
  const flush=()=>{ if(para.length){ html+=`<p>${para.map(inline).join(" ")}</p>`; para=[]; } };
  out.forEach(x=>{ if(Array.isArray(x)){ flush(); const items=x.map(li=>`<li>${inline(li)}</li>`).join(""); html+=x.ol?`<ol${x.start!==1?` start="${x.start}"`:""}>${items}</ol>`:`<ul>${items}</ul>`; } else if(x==="") flush(); else para.push(x); });
  flush(); return html;
}
/* ---------- tidy answers from the manual, the FAQ and GitHub ----------
   Text extracted from PDFs breaks at page ends; long entries bury the relevant sentences. Paragraphs split
   mid-sentence are joined, numbered steps become a list, and the 1–3 sentences that best match the question
   are shown first, with the question's words highlighted; the full text stays one click away. */
function docParas(text){
  // PDF text: a short line ending a sentence closes a paragraph (full lines are just wrapped)
  let t=String(text); const ls=t.split("\n"); const W=Math.max(0,...ls.map(l=>l.trim().length));
  if(W>60) t=ls.map((l,k)=>{ const x=l.trim(); return x && k<ls.length-1 && /[.!?:]$/.test(x) && x.length<0.72*W ? l+"\n" : l; }).join("\n");
  const ps=t.split(/\n\s*\n/).map(x=>x.replace(/\s+/g," ").trim()).filter(x=>x && !/^\d+\.$/.test(x));
  const out=[];
  for(const p of ps){ const prev=out.length?out[out.length-1]:null;
    const nf=p.match(/^\d+\.\s+([a-z].*)$/);   // a page break that moved a step number into a word ("lat" / "2. est")
    if(prev && /[a-z]$/.test(prev) && nf){ out[out.length-1]=prev+nf[1]; continue; }
    if(prev && !/[.!?:;)\]”"]$/.test(prev) && /^[a-z(]/.test(p)){ out[out.length-1]=prev+" "+p; continue; }
    out.push(p); }
  return out;
}
function steps(p){   // "1. Do this. 2. Then that." → list items, only when the numbers run 1, 2, 3 …
  const re=/(?:^|(?<=[.:;)]\s))(\d{1,2})\.\s+(?=[A-Z“"])/g; const hits=[...p.matchAll(re)];
  if(hits.length<2 || hits.some((h,k)=>+h[1]!==+hits[0][1]+k)) return null;
  const lead=p.slice(0,hits[0].index).trim(); const items=hits.map((h,k)=>p.slice(h.index+h[0].length, k+1<hits.length?hits[k+1].index:p.length).trim());
  return {lead, start:+hits[0][1], items};
}
function sentences(p){
  const out=[]; let st=0; const re=/[.!?](?=\s+[A-Z(“"#*])/g; let m;
  while((m=re.exec(p))){ const before=p.slice(Math.max(st,m.index-6), m.index+1);
    if(/\b(e\.g|i\.e|et al|cf|vs|Fig|approx|no|eq)\.$/i.test(before) || /\b[A-Z]\.$/.test(before)) continue;
    out.push(p.slice(st,m.index+1).trim()); st=m.index+1; }
  const rest=p.slice(st).trim(); if(rest) out.push(rest); return out;
}
function markHTML(text, qset){   // escape, then highlight words whose stem is a query term
  if(!qset || !qset.size) return inline(text);
  return inline(text).replace(/(<[^>]+>)|([A-Za-z][A-Za-z0-9_]*)/g,(all,tag,w)=>{ if(tag) return tag; const t=stem(w.toLowerCase()); return qset.has(t)&&!STOP.has(w.toLowerCase()) ? `<mark>${w}</mark>` : w; });
}
function docHTML(paras, qset){
  return paras.map(p=>{ const st=steps(p);
    if(st) return `${st.lead?`<p>${markHTML(st.lead,qset)}</p>`:""}<ol start="${st.start}">${st.items.map(x=>`<li>${markHTML(x,qset)}</li>`).join("")}</ol>`;
    return `<p>${markHTML(p,qset)}</p>`; }).join("");
}
function keyPassage(paras, qt){   // best window of ≤ 3 consecutive sentences within one paragraph
  if(!qt || !qt.length) return null;
  const idf=t=>{ const n=IDX.df.get(t)||0; return Math.log(1+(IDX.N-n+0.5)/(n+0.5)); };
  const score=set=>qt.reduce((a,t)=>a+(set.has(t)?idf(t):0),0);
  let best=null;
  paras.forEach((p,pi)=>{ const ss=sentences(p); const one=ss.map(x=>score(new Set(toks(x))));
    for(let k=0;k<ss.length;k++) for(let w=1;w<=3 && k+w<=ss.length;w++){
      let s0=k; const txt0=ss.slice(k,k+w).join(" "); if(txt0.length>560 && w>1) break;
      const uni=score(new Set(toks(txt0))), sum=one.slice(k,k+w).reduce((x,y)=>x+y,0);
      const v=uni + 0.35*(sum-uni) - 0.1*(w-1) - 0.01*pi;
      // a passage that opens with "It", "This", "The model" … needs the sentence before it
      if(k>0 && /^(\(|(It|Its|This|These|They|That|Those|Such|The model|However|But|So|Here)\b)/.test(ss[k]) && txt0.length+ss[k-1].length<640) s0=k-1;
      const txt=ss.slice(s0,k+w).join(" ");
      if(v>0 && (!best || v>best.v+1e-9)) best={v, txt, whole: s0===0 && k+w===ss.length && paras.length===1}; } });
  return best;
}
function ghParts(text){   // "**Question:** … \n\n**Name (PAML team):** …" → [{who, text}]
  return String(text).split(/\n\s*\n(?=\*\*[^*\n]+:\*\*)/).map(b=>{ const m=b.match(/^\*\*([^*\n]+):\*\*\s*([\s\S]*)$/); return m?{who:m[1].trim(), text:m[2]}:{who:"", text:b}; });
}
function srcLine(e){
  if(e.src==="studio") return SRC_LABEL.studio;
  if(e.src==="faq") return "PAML FAQ · Z. Yang, 2005 (some items are dated)";
  if(e.src==="github") return `PAML GitHub issue #${e.num} · ${e.cat}`;
  if(e.src==="pamltut") return `PAML tutorials (GitHub) · ${e.cat} · ${e.who}`;
  if(e.src==="wiki") return `${e.cat} (github.com/abacus-gene/paml/wiki)`;
  if(e.src==="mypdf") return `My PDF · ${e.name} · page ${e.page} (kept on this computer only)`;
  if(e.src==="tutorial") return `MCMCtree tutorials · ${e.cat} (dos Reis, Álvarez-Carretero & Yang, 2017; written for PAML 4.9e)`;
  return `PAML manual 4.10.8 · ${e.cat}${e.part&&e.parts>1?` · part ${e.part} of ${e.parts}`:""}`;
}
function answerCard(i, opts={}){
  const e=KB[i]; const qt=(opts.qt||[]).filter(t=>!["definition","overview","meaning"].includes(t)); const qset=new Set(qt.filter(t=>(IDX.df.get(t)||0) < 0.08*IDX.N));
  let body="", full="";
  if(e.src==="studio"){ body=md(e.a, e.src); }
  else if(e.src==="pamltut" || e.src==="wiki"){   // Markdown of the GitHub tutorials and the PAML Wiki: long sections open with the most relevant passage
    const plainP=docParas(e.a.replace(/\[([^\]]+)\]\([^)]*\)/g,"$1").replace(/[`*_]/g,""));
    const k = e.a.length>1200 ? keyPassage(plainP, qt.length?qt:toks(e.q)) : null;
    if(k && !k.whole){ body=`<div class="qa-key"><span>Most relevant passage</span>${markHTML(k.txt,qset)}</div>`; full=md(e.a,"studio"); }
    else body=md(e.a,"studio"); }
  else if(e.src==="github"){
    const parts=ghParts(e.a); const qn=parts.find(x=>/^question$/i.test(x.who)); const reps=parts.filter(x=>x!==qn);
    const qs=qn?sentences(docParas(qn.text).join(" ")):[]; let qshort=qs.slice(0,2).join(" "); if(qshort.length>260) qshort=qshort.slice(0,250).replace(/\s+\S*$/,"")+" …";
    let pick=null, who="";
    reps.forEach(r=>{ const k=keyPassage(docParas(r.text.replace(/\*\*/g,"")), qt.length?qt:toks(e.q)); if(k && (!pick || k.v>pick.v)){ pick=k; who=r.who; } });
    if(!pick && reps.length){ who=reps[0].who; pick={txt:sentences(docParas(reps[0].text).join(" ")).slice(0,3).join(" ")}; }
    body=`${qshort?`<p class="qa-ask"><span>Question</span>${inline(qshort.replace(/\*\*/g,""))}</p>`:""}${pick?`<div class="qa-key"><span>${escH(who||"Reply")}</span>${markHTML(pick.txt,qset)}</div>`:""}`;
    full=parts.map(x=>`${x.who?`<p class="qa-who">${escH(x.who)}</p>`:""}${docHTML(docParas(x.text.replace(/\*\*/g,"")),qset)}`).join("");
  } else {
    const paras=docParas(e.a); const cont=/^[a-z(]/.test(paras[0]||""); if(cont) paras[0]="… "+paras[0];
    const L=paras.length-1; if(L>=0 && !/[.!?:)\]”"]$/.test(paras[L])) paras[L]+=" …";
    const plain=paras.join(" ").length;
    const k = plain>480 ? keyPassage(paras, qt.length?qt:toks(e.q)) : null;
    if(k && !k.whole){ body=`<div class="qa-key"><span>Most relevant passage</span>${markHTML(k.txt.replace(/^… /,""),qset)}</div>`; full=docHTML(paras,qset); }
    else body=`<div class="qa-doc">${docHTML(paras,qset)}</div>`;
  }
  const see=(e.see||[]).map(j=>`<button type="button" class="qa-link" data-kb="${j}">${escH(KB[j].q)}</button>`);
  const seenQ=new Set([e.q]); const rel=(opts.related||[]).filter(j=>j!==i && !(e.see||[]).includes(j) && !seenQ.has(KB[j].q) && seenQ.add(KB[j].q)).slice(0,3).map(j=>`<button type="button" class="qa-link" data-kb="${j}">${escH(KB[j].q)} <span class="qa-src">${srcShort(KB[j].src)}</span></button>`);
  const acts=[full?`<details class="qa-full"><summary>${e.src==="github"?"Show the whole thread":"Show the full section"}</summary><div class="qa-doc">${full}</div></details>`:"",
              e.url?`<a class="qa-gh" href="${escH(e.url)}" target="_blank" rel="noopener">${e.src==="pamltut"?"Open the tutorial on GitHub":e.src==="wiki"?"Open in the PAML Wiki":"Open on GitHub"} ↗</a>`:""].filter(Boolean);
  return `<div class="qa-card">
    <div class="qa-h"><b>${escH(e.q)}</b><span class="qa-badge ${e.src}">${escH(srcLine(e))}</span></div>
    <div class="qa-body">${body}</div>
    ${acts.length?`<div class="qa-acts">${acts.join("")}</div>`:""}
    ${see.length?`<div class="qa-rel"><span>See also</span>${see.join("")}</div>`:""}
    ${rel.length?`<div class="qa-rel"><span>Related</span>${rel.join("")}</div>`:""}
  </div>`;
}

/* ---------- "explain my result" ---------- */
function latestJob(){
  try{ const jobs=[...JOBS.values()].sort((a,b)=>b.created-a.created);
    for(const j of jobs){ const s=jobSummary(j); if((s.bs&&s.bs.nul)||(s.site&&Object.keys(s.site.models).length)||(s.branch&&s.branch.tests.length)||(s.clade&&Object.values(s.clade).some(c=>c.p!=null))) return {j,s}; } }catch(e){ console.error(e); }
  return null;
}
function explainDating(dj){
  const S=datingSummary(dj); if(!S||!S.ready) return null; const U=S.U, P=S.r1?"p1":S.r2?"p2":"pr"; const f=x=>x==null?"–":fmtMa(x*U);
  const root=S.nodes[0]?.[P]; const conv=S.maxDiff==null?null:S.maxDiff<0.05;
  const cal=S.nodes.filter(n=>n.cal&&n[P]);
  return `<div class="qa-card"><div class="qa-h"><b>Your latest MCMCtree result</b><span class="qa-badge studio">computed from run history</span></div><div class="qa-body">
    <p><b>${escH(dj.name)}</b> <span class="muted">· ${escH(fmtDate(dj.created))}</span></p>
    <p>Root age: <b>${f(root?.mean)} Ma</b> (95% HPD ${f(root?.lo)}–${f(root?.hi)} Ma).</p>
    <p>${S.maxDiff==null?"Only one MCMC chain finished, so convergence cannot be checked.":conv?`The two chains agree (largest difference in node-age means ${(S.maxDiff*100).toFixed(1)}%), which suggests convergence; also check ESS on the Time tree page.`:`<span class="warnc">The two chains differ by up to ${(S.maxDiff*100).toFixed(1)}% in node-age means: run longer chains (larger nsample or sampfreq) before reporting.</span>`}</p>
    ${cal.length?`<p>Calibrated nodes: ${cal.map(n=>`${escH(n.tips[0])} … (${n.tips.length} tips) ${f(n[P].mean)} Ma, calibration ${escH(calShort(n.cal))}`).join("; ")}. ${S.pr?"Compare these posteriors with the prior-only run: if they are nearly the same, the data add little information about those nodes.":""}</p>`:""}
    <p class="muted">All node ages, partition rates and the time tree are on the Time tree tab.</p></div></div>`;
}
function explain(){
  try{ const all=[...JOBS.values()].filter(j=>j.runs.some(r=>r.status==="done")).sort((a,b)=>b.created-a.created);
    if(all[0] && all[0].kind==="dating"){ const h=explainDating(all[0]); if(h) return h; } }catch(e){ console.error(e); }
  const L=latestJob();
  if(!L) return `<div class="qa-card"><div class="qa-body"><p>No finished runs yet. Run an analysis on the <b>Run</b> tab (or try the example on the Home tab), then ask again.</p></div></div>`;
  const {j,s}=L; const P=[]; const sig=x=>x<0.05;
  P.push(`<p><b>${escH(j.name)}</b> <span class="muted">· ${escH(typeof jobWhen==="function"?jobWhen(j):fmtDate(j.created))}</span></p>`);
  if(s.bs){ const b=s.bs;
    if(b.nul){ P.push(`<p><b>Branch-site test</b> (model A vs null, ω₂ = 1): 2ΔlnL = <code>${b.stat.toFixed(3)}</code>, p = <code>${fmtP(b.p)}</code> (χ²₁; 50:50 mixture p = ${fmtP(b.pmix)}).</p>`);
      const sites=parseSites(b.best.outputs.mlc.split("\n"),/Bayes Empirical Bayes \(BEB\)/); const s95=sites.filter(x=>x.pp>=0.95);
      if(sig(b.p)) P.push(`<p>Significant at the 5% level: there is evidence that some sites evolved under positive selection on the foreground branches. The foreground ω₂ is ${b.w2>=100?`very large (${fmtW(b.w2)}) — poorly estimated, so read it only as “ω₂ > 1”`:fmtW(b.w2)}, and ${(b.p2*100).toFixed(1)}% of sites are in classes 2a + 2b.</p>`
        + `<p>${s95.length?`BEB sites with P ≥ 0.95: <b>${s95.map(x=>x.aa+x.site+(x.pp>=0.99?"**":"*")).join(", ")}</b> (** = P ≥ 0.99). Check each of them in the alignment before reporting.`:`No site reaches P ≥ 0.95. That is common: the signal is spread over many sites, each with low power.`}</p>`);
      else P.push(`<p>Not significant: no evidence of positive selection on the foreground branches. ${s95.length?`BEB lists ${s95.length} site(s) with P ≥ 0.95, but these should not be interpreted when the test is not significant.`:""}</p>`);
      if(b.raw<-1e-4) P.push(`<p class="warnc">The alternative lnL is below the null — the alternative stopped at a local optimum. Rerun it from other starting ω values.</p>`);
      if(b.spread>0.01) P.push(`<p class="warnc">The alternative runs from different starting ω differ by ${b.spread.toFixed(3)} lnL units; the highest is used.</p>`);
    } else P.push(`<p>The branch-site null run has not finished, so the test cannot be computed yet.</p>`); }
  if(s.site){ const M=s.site.models, T=s.site.lrts; const rows=[];
    if(M["0"]&&M["3"]){ const st=Math.max(0,2*(M["3"].lnL-M["0"].lnL)), df=(M["3"].np-M["0"].np)||4; rows.push(["M0 vs M3 (ω varies among sites)", st, df, chi2sf(st,df), false]); }
    [["M1a–M2a","M1a vs M2a"],["M7–M8","M7 vs M8"],["M8a–M8","M8a vs M8"]].forEach(([k,n])=>{ if(T[k]) rows.push([n, T[k].stat, k==="M8a–M8"?"50:50":T[k].df, T[k].p, true]); });
    if(rows.length){ P.push(`<p><b>Site models</b></p><ul>${rows.map(([n,st,df,p])=>`<li>${n}: 2ΔlnL = <code>${st.toFixed(3)}</code>, ${df==="50:50"?"50:50 χ²₀/χ²₁":`df = ${df}`}, p = <code>${fmtP(p)}</code>${sig(p)?" — significant":""}</li>`).join("")}</ul>`);
      const pos=rows.filter(r=>r[4]), ps=pos.filter(r=>sig(r[3]));
      if(!pos.length) P.push(`<p>The model pairs needed to test for positive selection (M1a/M2a or M7/M8) are not all present.</p>`);
      else if(ps.length===pos.length) P.push(`<p>All positive-selection tests are significant: evidence of positively selected sites across the tree.</p>`);
      else if(ps.length){ P.push(`<p>Only ${ps.map(r=>r[0]).join(" and ")} ${ps.length>1?"are":"is"} significant — weaker evidence${ps.some(r=>r[0]==="M7 vs M8")&&!ps.some(r=>r[0]==="M1a vs M2a")?"; M7 vs M8 is the less conservative test, so confirm it with M8a vs M8":""}.</p>`); }
      else P.push(`<p>No positive-selection test is significant: no evidence of positively selected sites${T["M1a–M2a"]&&T["M1a–M2a"].stat<1e-6?" (M2a collapsed onto M1a, giving p = 1 — not an error)":""}.</p>`);
      const m=M["8"]||M["2"]; if(m && ps.length){ const s95=(m.beb||[]).filter(x=>x.pp>=0.95); P.push(`<p>${M["8"]?"M8":"M2a"} BEB sites with P ≥ 0.95: ${s95.length?`<b>${s95.map(x=>x.aa+x.site+(x.pp>=0.99?"**":"*")).join(", ")}</b>`:"none"}.</p>`); } } }
  if(s.branch && s.branch.tests.length){ const b=s.branch, w=b.omegas||[];
    P.push(`<p><b>Branch models</b></p><ul>${b.tests.map(t=>`<li>${escH(t.name)}: 2ΔlnL = <code>${t.stat.toFixed(3)}</code>, df = ${t.df}, p = <code>${fmtP(t.p)}</code>${sig(t.p)?" — significant":""}</li>`).join("")}</ul>`);
    const two=b.tests.find(t=>t.name.startsWith("Two-ratio")), one=b.tests.find(t=>t.name.startsWith("ω₁")), free=b.tests.find(t=>t.name.startsWith("Free"));
    if(two) P.push(`<p>${sig(two.p)?`ω differs between the marked branches and the background`:`No evidence that ω on the marked branches differs from the background`}${w.length>1?` (background ω₀ = ${fmtW(w[0])}, ${w.slice(1).map((x,i)=>`ω${String(i+1).replace(/\d/g,d=>"₀₁₂₃₄₅₆₇₈₉"[d])} = ${fmtW(x)}`).join(", ")})`:""}.</p>`);
    if(one && w.length>1) P.push(`<p>${sig(one.p) ? (w[1]>1 ? `ω₁ is significantly above 1: evidence of positive selection on the marked branches, averaged over all codons.` : `ω₁ is significantly below 1: purifying selection on the marked branches, possibly relaxed relative to the background — not positive selection.`) : `ω₁ does not differ significantly from 1${w[1]>1?": the high ω on the marked branches may reflect relaxed constraint rather than positive selection":""}.`}</p>`);
    if(free && sig(free.p)) P.push(`<p>ω varies among branches (free-ratio vs M0). Per-branch ω of the free-ratio model are noisy: use them to look, not to test.</p>`);
    P.push(`<p class="muted">Branch models average ω over all codons, so selection confined to a few sites is easily missed; the branch-site test looks for that.</p>`); }
  if(s.clade) Object.values(s.clade).forEach(c=>{ if(c.p==null) return; const t=(c.classes?.types||[]).map(a=>a[a.length-1]), pr=c.classes?.prop, dv=t.length?t.map((x,i)=>`type ${i}: ω = ${fmtW(x)}`).join(", "):"";
    P.push(`<p><b>${escH(c.name)} vs ${escH(c.nullName)}</b>: 2ΔlnL = <code>${c.stat.toFixed(3)}</code>, df = ${c.df}, p = <code>${fmtP(c.p)}</code>.</p>`);
    P.push(`<p>${sig(c.p)?`Significant: selective pressure on the divergent site class differs among the branch types (divergent selection)`:`Not significant: no evidence that selective pressure differs among the branch types`}${dv?` — divergent class${pr?` (${(pr[pr.length-1]*100).toFixed(1)}% of sites)`:""}: ${dv}`:""}.${sig(c.p)&&t.some(x=>x>1)?" A branch type with ω > 1 suggests positive selection in that clade, but clade model C does not test ω > 1 itself.":""}</p>`);
    if(c.spread>0.01) P.push(`<p class="warnc">Clade model C runs from different starting ω differ by ${c.spread.toFixed(3)} lnL units (several likelihood peaks); the highest is used.</p>`); });
  P.push(`<p class="muted">p-values are not corrected for multiple testing. Open the result pages and viewers for figures and the full site table.</p>`);
  return `<div class="qa-card"><div class="qa-h"><b>Your latest result</b><span class="qa-badge studio">computed from run history</span></div><div class="qa-body">${P.join("")}</div></div>`;
}

/* ---------- optional generative AI (desktop app, the user's own API key) ---------- */
const AIX = { on:false, cfg:null, hist:[], includeResults:true, web:true, lang:"en" };   // lang: "en" (default) or "auto" (language of the question)
// desktop app: window.pamlDesktop.ai (desktop/main.js); web version: window.pamlWebAI (webai.js, API keys only)
const AIB = () => (window.pamlDesktop && window.pamlDesktop.ai) || window.pamlWebAI || null;
const AI_OK = () => !!AIB();
const IS_WEB = () => !window.pamlDesktop;
try{ AIX.on = localStorage.getItem("pamlai.ai.on")==="1"; AIX.includeResults = localStorage.getItem("pamlai.ai.res")!=="0"; AIX.web = localStorage.getItem("pamlai.ai.web")!=="0"; AIX.lang = localStorage.getItem("pamlai.ai.lang")==="auto" ? "auto" : "en"; }catch(_){}
const htmlText = h => { const d=document.createElement("div"); d.innerHTML=h; d.querySelectorAll("p,li,br").forEach(x=>x.append("\n")); return d.textContent.replace(/\n{3,}/g,"\n\n").trim(); };
/* a plain-text summary of the user's latest results (numbers only: no sequences, alignments or trees) */
function resultText(){
  const out=[];
  try{
    const jobs=[...JOBS.values()].filter(j=>j.runs.some(r=>r.status==="done")).sort((a,b)=>b.created-a.created);
    const cj=jobs.find(j=>j.kind!=="dating"), dj=jobs.find(j=>j.kind==="dating");
    if(cj){ const s=jobSummary(cj); out.push(`codeml run “${cj.name}” (${new Date(cj.created).toLocaleString("en-US")}).`);
      if(s.branch){ s.branch.tests.forEach(t=>out.push(`Branch models — ${t.name}: 2ΔlnL = ${t.stat.toFixed(3)}, df = ${t.df}, p = ${fmtP(t.p)}.`)); if(s.branch.omegas) out.push(`Two-ratio model ω: ${s.branch.omegas.map((w,i)=>`ω${i}${i?` (#${i})`:" (background)"} = ${w}`).join(", ")}.`); }
      const L=latestJob(); if(L && L.j===cj) out.push(htmlText(explain()));
      if(s.clade) Object.values(s.clade).forEach(c=>{ if(c.p!=null) out.push(`${c.name} vs ${c.nullName}: 2ΔlnL = ${c.stat.toFixed(3)}, df = ${c.df}, p = ${fmtP(c.p)}${c.classes?`; divergent-class ω by branch type: ${c.classes.types.map((w,i)=>`type ${i} = ${w[w.length-1]}`).join(", ")}`:""}.`); });
    }
    if(dj && typeof datingSummary==="function"){ const S=datingSummary(dj);
      if(S && S.ready){ const U=S.U, P=S.r1?"p1":S.r2?"p2":"pr";
        out.push(`MCMCtree run “${dj.name}” (time unit ${U} Myr; ages below in Ma). Largest difference between the two chains: ${S.maxDiff==null?"n/a":(S.maxDiff*100).toFixed(1)+"%"}.`);
        S.nodes.slice(0,25).forEach(n=>{ const a=n[P]; if(a) out.push(`Node ${n.id} (${n.tips.length} tips: ${n.tips.slice(0,3).join(", ")}${n.tips.length>3?", …":""})${n.cal?` [calibration ${calShort(n.cal)}]`:""}: ${(a.mean*U).toPrecision(4)} Ma (95% HPD ${(a.lo*U).toPrecision(4)}–${(a.hi*U).toPrecision(4)})${n.pr?`; prior ${(n.pr.mean*U).toPrecision(4)}`:""}.`); });
        const post=(S.r1||S.r2)?.post||{}; const mus=Object.keys(post).filter(k=>/^mu\d+$/.test(k));
        if(mus.length) out.push(`Partition rates (substitutions per site per ${U} Myr): ${mus.map((k,i)=>`${(dj.dating?.parts||[])[i]?.name||k} μ = ${post[k].mean}`).join(", ")}.`); } }
  }catch(e){ console.error(e); }
  return out.join("\n");
}
const AI_SYSTEM_T = `You are the help assistant built into PAML AI Assistant, a graphical interface for PAML 4.10.9 (codeml: branch, branch-site, site and clade models; MCMCtree: Bayesian divergence-time estimation with the approximate likelihood).
Answer the user's question about PAML, codeml, MCMCtree, their analysis or this app.
- Base the answer on the numbered reference excerpts provided (PAML AI Assistant notes, the PAML manual, the PAML FAQ, the MCMCtree tutorials, the PAML tutorials on GitHub, the PAML Wiki, answered PAML GitHub issues, and documents the user added as “My PDF”) and, when given, the user's result summary. Cite the excerpts you use as [1], [2] … .
- If the excerpts do not cover the question, answer from your own knowledge and mark that part as general knowledge%WEBHINT%. Never invent numbers, options or menu items; for how to do something in PAML AI Assistant, rely on the PAML AI Assistant notes.
- Interpret the user's numbers carefully and conservatively (p-values, BEB probabilities, convergence) and mention important caveats.
- Write plain text with Markdown only: no LaTeX and no $ signs around math; write symbols directly (ω₂, 2ΔlnL, χ²₁, α = 0.05, p < 0.05).
- Be concise and practical: short paragraphs or bullet points, no more than about 250 words unless the user asks for more.
- Reply in the language named at the end of the user's message, even if earlier messages used another language; keep technical terms such as LRT, BEB, ω, HPD in their usual form.`;
const WEB_HINT = ", or use web search when the answer depends on recent or external information (new PAML releases, other software, published papers, current recommendations) or when you are unsure. Prefer the excerpts for how PAML and this app work, and do not search when they already answer the question. Never put the user's own data (result numbers, gene, species or sequence names from their analysis) into search queries. Say which statements come from the web; the app lists the web pages under the answer";
const aiSystem = web => AI_SYSTEM_T.replace("%WEBHINT%", web ? WEB_HINT : "");
function aiContext(q, res, n=6, len=1800){
  const top=res.slice(0,n).map(r=>r.i);
  const refs=top.map((i,k)=>{ const e=KB[i]; return `[${k+1}] ${e.src==="mypdf"?`My PDF (the user's own document) “${e.name}”, page ${e.page}`:SRC_LABEL[e.src]}${e.src==="github"?` #${e.num}`:""} — ${e.q}\n${e.a.slice(0,len)}`; }).join("\n\n");
  return {top, text:`Reference excerpts:\n\n${refs||"(none found)"}`};
}
const WEB_OK = c => !!c && ["anthropic","gemini","openai"].includes(c.provider);
async function aiAnswer(q, pushFn, forceResults=false){
  let local=false, c=null; try{ c=await AIB().getConfig(); local = c.provider==="ollama" || c.provider==="builtin" || /localhost|127\.0\.0\.1/.test(c.baseUrl||""); }catch(_){}
  const web = AIX.web && WEB_OK(c);
  const sr=search(q), qt=sr.qt; const res=(local||MP.ai)?sr.res:sr.res.filter(r=>KB[r.i].src!=="mypdf");
  const {top,text}=aiContext(q,res, local?3:6, local?1000:1800);
  let rt = (AIX.includeResults || forceResults) ? resultText() : ""; if(local && rt.length>2500) rt=rt.slice(0,2500)+" …";
  // answers are in English unless the user chose "Question's language" (then two or more Hangul syllables = Korean);
  // the language is stated in each message so that earlier turns or a small local model's bias do not decide it
  const lang = (AIX.lang==="auto" && (q.match(/[가-힣]/g)||[]).length>=2) ? "Answer in Korean (한국어로 답하세요)." : "Answer in English, even if the question is in another language.";
  const user = `${text}\n\n${rt?`User's latest results (summary):\n${rt}\n\n`:""}Question: ${q}\n\n${lang}`;
  const t0=Date.now(); const wait=pushFn("qa-bot",`<div class="qa-card"><div class="qa-body"><p class="muted">Thinking…${local?" (local AI on this computer can take a minute)":web?" (may search the web)":""}</p></div></div>`);
  try{
    const msgs=[...AIX.hist.slice(-6), {role:"user", content:user}];
    const r=await AIB().ask({system:aiSystem(web), messages:msgs, web});
    AIX.hist.push({role:"user", content:`Question: ${q}`}, {role:"assistant", content:r.text});
    const used=top.filter((_,k)=>new RegExp(`\\[${k+1}\\]`).test(r.text)); const srcs=(used.length?used:top.slice(0,3));
    const wl=(r.web||[]).slice(0,8); const searched=(r.queries||[]).length>0 || wl.length>0;
    const host=u=>{ try{ const h=new URL(u).hostname.replace(/^www\./,""); return /vertexaisearch|googleapis/.test(h)?"":h; }catch(_){ return ""; } };
    wait.innerHTML=`<div class="qa-card"><div class="qa-h"><b>AI answer</b><span class="qa-badge ai">AI-generated (${escH(r.model||"AI")}${local?", local":""}, ${Math.round((Date.now()-t0)/1000)} s${searched?", web search used":""}) · check the sources</span></div>
      <div class="qa-body">${subSup(md(texText(r.text).replace(/\[(\d+)\]/g,(m,k)=>top[k-1]!=null?`[${k}]`:m),"studio"))}</div>
      ${srcs.length?`<div class="qa-rel"><span>Sources (${srcs.some(i=>KB[i].src==="mypdf")?"knowledge base and my PDFs":"built-in knowledge base"})</span>${srcs.map(i=>`<button type="button" class="qa-link" data-kb="${i}">[${top.indexOf(i)+1}] ${escH(KB[i].q)} <span class="qa-src">${srcShort(KB[i].src)}</span></button>`).join("")}</div>`:""}
      ${wl.length?`<div class="qa-rel"><span>Web sources${(r.queries||[]).length?` · searched: ${escH(r.queries.slice(0,3).join(" · "))}`:""}</span>${wl.map(w=>`<a class="qa-link qa-web" href="${escH(w.url)}" target="_blank" rel="noopener">${escH(w.title)}${host(w.url)&&host(w.url)!==w.title?` <span class="qa-src">${escH(host(w.url))}</span>`:""} ↗</a>`).join("")}</div>`:""}
      ${r.searchHtml?`<iframe class="qa-gsugg" sandbox="allow-popups allow-popups-to-escape-sandbox" title="Google Search suggestions"></iframe>`:""}</div>`;
    if(r.searchHtml){ const f=wait.querySelector(".qa-gsugg"); f.srcdoc=`<base target="_blank">${r.searchHtml}`; }
  }catch(err){
    wait.innerHTML=`<div class="qa-card"><div class="qa-body"><p class="warnc">The AI service could not answer: ${escH((err.message||String(err)).replace(/^Error invoking remote method 'ai-ask': (Error: )?/,""))}</p><p class="muted">The closest entry from the offline knowledge base is shown below.</p></div></div>`;
    if(res.length) pushFn("qa-bot",answerCard(res[0].i,{related:res.slice(1,6).map(r=>r.i), qt}));
  }
}
const PROV={
  anthropic:{label:"Anthropic (Claude) — your API key", models:["claude-sonnet-5-5","claude-haiku-5-5","claude-opus-5-5"], key:true, base:false,
    note:"Key from console.anthropic.com. Usage is billed to your Anthropic account. With “Web search” ticked, Claude may search the web when needed ($10 per 1,000 searches, billed by Anthropic)."},
  gemini:{label:"Google Gemini — your API key", models:["gemini-3.8-flash","gemini-3.5-flash-lite","gemini-4-argon"], key:true, base:false,
    note:"Key from Google AI Studio (aistudio.google.com/apikey); there is a free tier with usage limits. On the free tier Google may use questions and answers to improve its products and human reviewers may read them (Gemini API terms) — keep “Include my results” off for unpublished data, or use a paid key. With “Web search” ticked, Gemini may ground answers with Google Search (monthly free allowance, then billed by Google); Google's search suggestions are shown under such answers."},
  openai:{label:"OpenAI (GPT) — your API key", models:["gpt-6.1-sol","gpt-6-luna","gpt-6-astra"], key:true, base:false,
    note:"Key from platform.openai.com (API keys). Usage is billed to your OpenAI account; a ChatGPT subscription does not include API use. With “Web search” ticked, the model may search the web when needed (billed by OpenAI per search)."},
  compat:{label:"Other OpenAI-compatible server (advanced)", models:[], key:true, base:true, basePh:"e.g. http://localhost:1234/v1 (LM Studio)",
    note:"For other services or local servers with an OpenAI-style /chat/completions endpoint: enter the server address and the model name as listed by the server; a key only if the server needs one. No web search."},
  ollama:{label:"Local AI via Ollama (advanced)", models:["gemma3:4b","gemma3:12b","gemma4:e2b","gemma4:e4b"], key:false, base:true, basePh:"http://127.0.0.1:11434 (default)",
    note:"For computers that already run Ollama: enter a model you have pulled. Runs on this computer; nothing is sent anywhere."},
  builtin:{label:"Local AI built into the app (Gemma 4, free)", models:["e2b","e4b"], key:false, base:false,
    note:"Gemma 4 runs on this computer with the app's own engine (llama.cpp); no account, no key, nothing is sent anywhere. Use “Set up free local AI” above to download the model once (e2b ≈ 2.8 GB, e4b ≈ 4.6 GB)."}};
// the service is recognised from the key: Anthropic sk-ant-…, Google AI Studio AIza…, OpenAI sk-… (sk-proj-…)
function detectProvider(k){ k=String(k||"").trim(); if(/^sk-ant-/.test(k)) return "anthropic"; if(/^AIza[\w-]{20,}$/.test(k)) return "gemini"; if(/^sk-[\w-]{20,}$/.test(k)) return "openai"; return null; }
function provFields(card, prov, c, keepKey){
  const P=PROV[prov], e=(c.all||{})[prov]||{}, q=x=>card.querySelector(x);
  q(".aiModel").value = e.model || (c.defaults||{})[prov] || "";
  q(".aiModel").placeholder = P.models[0] || "model name";
  q(".aiModels").innerHTML = P.models.map(m=>`<option value="${escH(m)}">`).join("");
  q(".aiBaseL").hidden = !P.base; q(".aiBase").value = e.baseUrl || ""; q(".aiBase").placeholder = P.basePh || "";
  q(".aiKeyL").hidden = !P.key; if(!keepKey) q(".aiKey").value = ""; q(".aiKey").placeholder = e.hasKey ? "saved — paste a new key to replace it" : prov==="compat" ? "only if the server needs one" : "paste your Claude, Gemini or OpenAI API key";
  q(".aiDetect").hidden = !P.key || prov==="compat";
  q(".aiForget").hidden = !(P.key && e.hasKey);
  q(".aiProvNote").textContent = P.note;
}
async function aiSettingsCard(){
  const c=await AIB().getConfig(); AIX.cfg=c;
  const uid="ai"+Math.random().toString(36).slice(2,8);
  const d=document.createElement("div");
  d.innerHTML=`<div class="qa-card qa-ai-set"><div class="qa-h"><b>AI assistant settings</b><span class="qa-badge">optional · local AI or your own API key</span></div>
    <div class="qa-body">
      ${IS_WEB()?`<div class="qa-local">Web version: answers with your own <b>Claude, Gemini or OpenAI</b> API key; the browser sends the question directly to that service. Free local AI (Gemma, nothing leaves the computer) needs the <b>desktop app</b>.</div>`:`<div class="qa-local"><b>Free option:</b> run Google's Gemma 4 on this computer with the app's built-in engine — no account, no key, nothing leaves the computer.<div class="toolbar" style="margin-top:6px"><button type="button" class="primary aiLocal">Set up free local AI</button></div></div>`}
      <label class="aiKeyL">API key<input class="aiKey" type="password" autocomplete="off" spellcheck="false"></label>
      <p class="muted aiDetect" style="margin:-3px 0 8px">Paste a key from Anthropic (Claude), Google AI Studio (Gemini) or OpenAI: the service is recognised and connected automatically.</p>
      <label>Service<select class="aiProv">${Object.entries(PROV).filter(([k])=>!IS_WEB()||["anthropic","gemini","openai"].includes(k)).map(([k,P])=>`<option value="${k}" ${c.provider===k?"selected":""}>${escH(P.label)}</option>`).join("")}</select></label>
      <label>Model<input class="aiModel" list="${uid}"></label><datalist class="aiModels" id="${uid}"></datalist>
      <label class="aiBaseL">Server address (base URL)<input class="aiBase"></label>
      <p class="muted aiProvNote" style="margin:0 0 6px"></p>
      ${IS_WEB()?`<label class="aiRemL" style="flex-direction:row;align-items:center;gap:6px;color:var(--ink)"><input type="checkbox" class="aiRemember" ${c.remember?"checked":""}> Remember my keys in this browser</label><p class="muted" style="margin:-4px 0 6px">Off: keys are forgotten when this tab is closed. On: they stay in this browser's storage (not encrypted) — do not use this on a shared computer.</p>`:""}
      <div class="toolbar" style="margin-top:6px"><button type="button" class="primary aiSave">Save</button><button type="button" class="aiTest">Test</button><button type="button" class="aiForget">Remove key</button></div>
      <p class="muted" style="margin-top:8px">What is sent to a cloud provider: your question, up to six reference excerpts from the built-in knowledge base and — if “Include my results” is ticked — a short text summary of your latest results (test statistics, p-values, ω, site numbers, node ages). Sequences, alignments and trees are never sent. ${IS_WEB()?"Keys go only from this browser to the service you chose — no other server is involved":"Keys are stored encrypted in your user profile"}; usage is billed to your account by the provider.</p>
    </div></div>`;
  const card=d.firstElementChild; provFields(card, c.provider, c);
  return card;
}

/* ---------- free local AI set-up (Ollama) ---------- */
const LOCAL_MODELS=[
  {tag:"gemma3:4b", size:"≈3.3 GB", ram:8, label:"Gemma 3 · 4B — most laptops (8–16 GB RAM)"},
  {tag:"gemma3:12b", size:"≈8.1 GB", ram:16, label:"Gemma 3 · 12B — better answers; 16 GB+ RAM, ideally a graphics card or Apple silicon"}];
const LOCAL_MIN_RAM=7.5;   // GB as reported by the system (an "8 GB" computer reports ≈7.6–8)
function recommendModel(info){ const gpu=(info.gpus||[]).some(g=>/nvidia|geforce|rtx|quadro|radeon rx|apple|built-in gpu/i.test(g));
  if(info.ramGB>=32 || (info.ramGB>=16 && gpu)) return "gemma3:12b"; return "gemma3:4b"; }
async function localWizard(card){
  const A=window.pamlDesktop.ai; const $c=sel=>card.querySelector(sel);
  const [info, st]=await Promise.all([A.sysInfo(), A.ollamaStatus()]); const rec=recommendModel(info);
  const gpu=(info.gpus||[]).join(", ")||"not detected";
  const ramTxt=`${Math.round(info.ramGB)} GB RAM`;
  const alternatives=`<ul style="margin:6px 0 6px 18px">
      <li><b>Offline answers</b> (always on, no set-up): the built-in guide answers PAML questions and explains your results with sources.</li>
      <li><b>Cloud AI with an API key</b> (Claude, Gemini or OpenAI): fast and accurate on any computer; usage is billed by the provider. <button type="button" class="lw-api">Open AI settings</button></li></ul>`;
  // option 2: too little memory for a useful local model → explain and offer the alternatives instead of installing
  if(info.ramGB<LOCAL_MIN_RAM && !st.models.some(m=>LOCAL_MODELS.some(x=>x.tag===m))){
    $c(".lw-body").innerHTML=`<p><b>This computer:</b> ${ramTxt} · ${info.cpus} CPU threads · graphics: ${escH(gpu)}</p>
      <p class="warnc">Local AI is not recommended on this computer: it has less than 8 GB of memory, so a local model would answer very slowly, slow down PAML runs and give weak answers.</p>
      <p>Use one of these instead:</p>${alternatives}`;
    card.addEventListener("click",e=>{ if(e.target.closest(".lw-api")) document.getElementById("aiCfg")?.click(); });
    return;
  }
  if(info.macTooOld && !st.running && !st.exe){
    $c(".lw-body").innerHTML=`<p><b>This computer:</b> ${ramTxt} · ${info.cpus} CPU threads</p>
      <p class="warnc">Ollama needs macOS 14 (Sonoma) or later. Update macOS to use free local AI, or use:</p>${alternatives}`;
    card.addEventListener("click",e=>{ if(e.target.closest(".lw-api")) document.getElementById("aiCfg")?.click(); });
    return;
  }
  const render=st=>{ $c(".lw-body").innerHTML=`
    <p><b>This computer:</b> ${ramTxt} · ${info.cpus} CPU threads · graphics: ${escH(gpu)}</p>
    <p><b>1. Ollama</b> (runs AI models locally, free): ${st.running?`<span style="color:var(--ok)">running${st.version?` (v${escH(st.version)})`:""}</span>`:st.exe?`installed but not running <button type="button" class="lw-start">Start Ollama</button>`:`not installed <button type="button" class="primary lw-install">Install Ollama…</button>`}</p>
    <p><b>2. Model</b> — choose one; recommended for this computer: <b>${rec==="gemma3:12b"?"Gemma 3 12B":"Gemma 3 4B"}</b></p>
    <div class="lw-models">${LOCAL_MODELS.map(m=>{ const low=info.ramGB<m.ram-0.5; return `<label class="lw-opt${low?" lw-low":""}"><input type="radio" name="lwModel" value="${m.tag}" ${m.tag===rec?"checked":""}> <span><b>${escH(m.label.split(" — ")[0])}</b> · ${m.size}${st.models.includes(m.tag)?` · <span style="color:var(--ok)">downloaded ✓</span>`:""}${m.tag===rec?` · <i>recommended</i>`:""}<br><span class="muted">${escH(m.label.split(" — ")[1])}${low?" — more memory than this computer has; answers will be very slow":""}</span></span></label>`; }).join("")}</div>
    <div class="toolbar" style="margin-top:8px"><button type="button" class="primary lw-go" ${st.running?"":"disabled"}>Download model and finish set-up…</button></div>
    <div class="lw-prog" hidden><div class="lw-bar"><i></i></div><p class="muted lw-msg"></p></div>
    <p class="muted">Nothing is downloaded without asking: each step shows its size and source and waits for your OK. Downloads come from ollama.com. Answers take from a few seconds (graphics card, Apple silicon) to a minute or two (laptop CPU), and small models are less accurate than cloud AI — the sources are always listed so you can check.</p>`; };
  render(st);
  const prog=(frac,msg)=>{ $c(".lw-prog").hidden=false; $c(".lw-bar i").style.width=`${Math.round((frac||0)*100)}%`; $c(".lw-msg").textContent=msg; };
  const mb=x=>(x/1048576).toFixed(0)+" MB";
  const off=A.onProgress(d=>{ if(d.phase==="install-download") prog(d.total?d.done/d.total:0, `Downloading Ollama… ${mb(d.done)}${d.total?` of ${mb(d.total)}`:""}`);
    if(d.phase==="installer") prog(1, d.mac?"Installing Ollama into Applications and starting it…":"Follow the Ollama installer window; set-up continues when it closes.");
    if(d.phase==="pull") prog(d.total?d.done/d.total:0, `${d.status||"downloading"} ${d.total?`${mb(d.done)} of ${mb(d.total)}`:""}`); });
  card.addEventListener("click", async e=>{ const b=e.target.closest("button"); if(!b) return; const busy=on=>card.querySelectorAll("button").forEach(x=>x.disabled=on);
    try{
      if(b.classList.contains("lw-install")){ busy(true); const r=await A.ollamaInstall();
        if(r.cancelled){ prog(0,"Cancelled — nothing was installed."); return; }
        if(r.tooOld){ prog(0,"Ollama needs macOS 14 (Sonoma) or later."); return; }
        if(r.manual) prog(0,"The Ollama download page opened in your browser. Install it, then press “Check again”.");
        const s2=await A.ollamaStatus(); render(s2); if(!s2.running) $c(".lw-body").insertAdjacentHTML("beforeend",`<p class="warnc">Ollama is not running yet. <button type="button" class="lw-recheck">Check again</button></p>`); }
      if(b.classList.contains("lw-start")){ busy(true); await A.ollamaStart(); render(await A.ollamaStatus()); }
      if(b.classList.contains("lw-recheck")){ render(await A.ollamaStatus()); }
      if(b.classList.contains("lw-go")){ const model=(card.querySelector('input[name="lwModel"]:checked')||{}).value||rec; busy(true);
        const s2=await A.ollamaStatus(); if(!s2.models.includes(model)){ const r=await A.ollamaPull(model); if(r&&r.cancelled){ prog(0,"Cancelled — the model was not downloaded."); return; } }
        prog(1,"Testing the model…"); await A.setConfig({provider:"ollama", model, baseUrl:""});
        const t0=Date.now(); const r=await A.ask({system:"Reply with one short sentence.", messages:[{role:"user", content:"Say hello to a PAML user."}]});
        const sec=Math.round((Date.now()-t0)/1000);
        prog(1,`Ready: ${model} answered in ${sec} s (the first answer includes loading the model). AI answers are now on.`);
        AIX.on=true; window.__aiWebVis?.(); try{ localStorage.setItem("pamlai.ai.on","1"); }catch(_){} const cb=document.getElementById("aiOn"); if(cb) cb.checked=true; window.__qaNote?.();
        toast(`Local AI ready (${model}).`,4000); }
    }catch(err){ prog(0, "Problem: "+String(err.message||err).replace(/^Error invoking remote method '[^']+': (Error: )?/,"")); }
    finally{ busy(false); } });
  card.addEventListener("remove", off);
}
/* ---------- free local AI built into the app (llama.cpp + Gemma 4) ---------- */
const GEMMA4=[{id:"e2b", label:"Gemma 4 E2B", note:"fast; most computers with 8 GB of memory or more"},
              {id:"e4b", label:"Gemma 4 E4B", note:"better answers; 16 GB of memory or more, ideally Apple silicon or a graphics card"}];
function recommendG4(info){ return (info.platform==="darwin" && info.arch==="arm64" && info.ramGB>=15) || info.ramGB>=30 ? "e4b" : "e2b"; }
async function builtinWizard(card){
  const A=window.pamlDesktop.ai; const $c=sel=>card.querySelector(sel);
  const [info, st]=await Promise.all([A.sysInfo(), A.llmStatus()]); const rec=recommendG4(info);
  const gpu=(info.gpus||[]).join(", ")||"not detected";
  const hw=`<p><b>This computer:</b> ${Math.round(info.ramGB)} GB RAM · ${info.cpus} CPU threads · graphics: ${escH(gpu)}</p>`;
  const anyModel=Object.values(st.models).some(m=>m.downloaded) || st.model==="custom";
  if(info.ramGB<LOCAL_MIN_RAM && !anyModel){
    $c(".lw-body").innerHTML=`${hw}<p class="warnc">Local AI is not recommended on this computer: it has less than 8 GB of memory, so a local model would answer very slowly and slow down PAML runs.</p>
      <p>Use one of these instead:</p><ul style="margin:6px 0 6px 18px"><li><b>Offline answers</b> (always on): the built-in guide answers PAML questions with sources.</li>
      <li><b>Cloud AI with an API key</b> (Claude, Gemini or OpenAI). <button type="button" class="lw-api">Open AI settings</button></li></ul>`;
    card.addEventListener("click",e=>{ if(e.target.closest(".lw-api")) document.getElementById("aiCfg")?.click(); }); return;
  }
  const cpuNote = info.platform==="win32" ? `On Windows the built-in engine runs on the processor (CPU): expect roughly half a minute to a minute per answer with E2B.` :
                  info.platform==="darwin" && info.arch==="arm64" ? `On Apple silicon the model runs on the built-in graphics (Metal): answers take a few seconds.` : `Answers take from a few seconds to about a minute, depending on the computer.`;
  const render=st=>{ $c(".lw-body").innerHTML=`${hw}
    <p><b>Model</b> — recommended for this computer: <b>${rec==="e4b"?"Gemma 4 E4B":"Gemma 4 E2B"}</b></p>
    <div class="lw-models">${GEMMA4.map(g=>{ const m=st.models[g.id]; const low=info.ramGB<m.ram-0.5; return `<label class="lw-opt${low?" lw-low":""}"><input type="radio" name="lwModel" value="${g.id}" ${(st.model===g.id||(!st.model&&g.id===rec)||(st.model==="custom"&&g.id===rec))?"checked":""}> <span><b>${g.label}</b> · ${escH(m.approx)}${m.downloaded?` · <span style="color:var(--ok)">downloaded ✓</span> <button type="button" class="linklike lw-del" data-id="${g.id}">delete</button>`:""}${g.id===rec?` · <i>recommended</i>`:""}<br><span class="muted">${escH(g.note)}${low?" — more memory than this computer has; answers will be slow":""}</span></span></label>`; }).join("")}</div>
    ${st.model==="custom"&&st.file?`<p class="muted">In use now: your own model file <code>${escH(st.file)}</code></p>`:""}
    <div class="toolbar" style="margin-top:8px"><button type="button" class="primary lw-go">Download model and finish set-up…</button><button type="button" class="lw-imp">Use a model file I already have…</button><button type="button" class="lw-cancel" hidden>Stop download</button></div>
    <div class="lw-prog" hidden><div class="lw-bar"><i></i></div><p class="muted lw-msg"></p></div>
    <p class="muted">Nothing is downloaded without asking: the download (once, from Hugging Face) shows its size and source first, and the file is checked against its published checksum. Gemma 4 is Google's open model (Apache 2.0); the engine is llama.cpp (MIT). ${cpuNote} Small models are less accurate than cloud AI — the sources are always listed so you can check.</p>
    <details class="lw-adv"><summary>Already use Ollama?</summary><p class="muted">You can connect to Ollama instead of the built-in engine. <button type="button" class="lw-ollama">Set up with Ollama…</button></p></details>`; };
  const goLabel=()=>{ const id=(card.querySelector('input[name="lwModel"]:checked')||{}).value; const b=$c(".lw-go"); if(b && STc.models[id]) b.textContent = STc.models[id].downloaded ? "Use this model" : "Download model and finish set-up…"; };
  let STc=st; const render0=render; const renderX=s2=>{ STc=s2; render0(s2); goLabel(); };
  renderX(st);
  card.addEventListener("change",e=>{ if(e.target.name==="lwModel") goLabel(); });
  const prog=(frac,msg)=>{ $c(".lw-prog").hidden=false; $c(".lw-bar i").style.width=`${Math.round((frac||0)*100)}%`; $c(".lw-msg").textContent=msg; };
  const mb=x=>x>=1e9?(x/1e9).toFixed(2)+" GB":(x/1e6).toFixed(0)+" MB";
  let t0=0;
  const off=A.onProgress(d=>{ if(d.phase==="model"){ if(!t0) t0=Date.now(); const el=(Date.now()-t0)/1000, rate=el>2?d.done/el:0;
      prog(d.total?d.done/d.total:0, `Downloading… ${mb(d.done)} of ${mb(d.total)}${rate&&d.total>d.done?` · about ${Math.max(1,Math.round((d.total-d.done)/rate/60))} min left`:""}`); }
    if(d.phase==="verify") prog(0,"Checking the part downloaded earlier…"); });
  const finish=async(label)=>{
    prog(1,"Starting the local AI engine (loading the model)…"); const s=await A.llmStart();
    prog(1,"Testing the model…"); const t=Date.now();
    await A.ask({system:"Reply with one short sentence.", messages:[{role:"user", content:"Say hello to a PAML user."}]});
    const done=`Ready: ${label} loaded in ${s.sec} s and answered in ${Math.round((Date.now()-t)/1000)} s. AI answers are now on; the engine stops after 20 minutes without questions to free memory.`;
    AIX.on=true; window.__aiWebVis?.(); try{ localStorage.setItem("pamlai.ai.on","1"); }catch(_){} const cb=document.getElementById("aiOn"); if(cb) cb.checked=true; window.__qaNote?.();
    toast(`Local AI ready (${label}).`,4000); return done; };
  card.addEventListener("click", async e=>{ const b=e.target.closest("button"); if(!b) return;
    const busy=on=>card.querySelectorAll("button").forEach(x=>{ if(!x.classList.contains("lw-cancel")) x.disabled=on; });
    try{
      if(b.classList.contains("lw-cancel")){ await A.llmCancel(); return; }
      if(b.classList.contains("lw-ollama")){ off(); const nc=card.cloneNode(false); nc.innerHTML=`<div class="qa-h"><b>Free local AI</b><span class="qa-badge">Ollama · runs on this computer</span></div><div class="qa-body lw-body"><p class="muted">Checking Ollama…</p></div>`; card.replaceWith(nc); await localWizard(nc); return; }
      if(b.classList.contains("lw-del")){ busy(true); await A.llmDelete(b.dataset.id); renderX(await A.llmStatus()); return; }
      if(b.classList.contains("lw-imp")){ busy(true); const r=await A.llmImport(); if(r.cancelled) return;
        await A.setConfig({provider:"builtin"}); const msg=await finish(r.file.split(/[\\/]/).pop()); renderX(await A.llmStatus()); prog(1,msg); return; }
      if(b.classList.contains("lw-go")){ const id=(card.querySelector('input[name="lwModel"]:checked')||{}).value||rec; busy(true);
        const st2=await A.llmStatus();
        if(!st2.models[id].downloaded){ $c(".lw-cancel").hidden=false; t0=0; const r=await A.llmDownload(id); $c(".lw-cancel").hidden=true;
          if(r&&r.cancelled){ prog(0, r.partial?"Download stopped. Press the button again to continue where it stopped.":"Cancelled — nothing was downloaded."); return; } }
        await A.setConfig({provider:"builtin", model:id}); const msg=await finish(id==="e4b"?"Gemma 4 E4B":"Gemma 4 E2B"); renderX(await A.llmStatus()); prog(1,msg); }
    }catch(err){ $c(".lw-cancel")&&($c(".lw-cancel").hidden=true); prog(0, "Problem: "+String(err.message||err).replace(/^Error invoking remote method '[^']+': (Error: )?/,"")); }
    finally{ busy(false); } });
  card.addEventListener("remove", off);
}
async function localWizardCard(push){
  const A=window.pamlDesktop.ai; let builtin=false; try{ builtin=!!(A.llmStatus && (await A.llmStatus()).engine); }catch(_){}
  const d=push("qa-bot",`<div class="qa-card qa-lw"><div class="qa-h"><b>Free local AI</b><span class="qa-badge">${builtin?"Gemma 4 · built in · runs on this computer":"Ollama · runs on this computer"}</span></div><div class="qa-body lw-body"><p class="muted">Checking this computer…</p></div></div>`);
  await (builtin?builtinWizard:localWizard)(d.querySelector(".qa-lw"));
}

/* ---------- UI ---------- */
const SUGGEST=["Explain my latest result","Which p-value should I report?","ω₂ is 999 — is that a problem?","How do I mark the foreground branch?","Could this be a false positive?","Only M7 vs M8 is significant","What does cleandata do?","What should I cite?"];
function chips(list){ return `<div class="qa-chips">${list.map(s=>`<button type="button" class="qa-chip">${escH(s)}</button>`).join("")}</div>`; }
function numberParts(){ for(let i=0;i<KB.length;){ let j=i; while(j+1<KB.length && KB[j+1].src==="manual" && KB[i].src==="manual" && KB[j+1].q===KB[i].q && KB[j+1].cat===KB[i].cat) j++; for(let k=i;k<=j;k++){ KB[k].part=k-i+1; KB[k].parts=j-i+1; } i=j+1; } }
function ensureKB(){
  if(KB) return Promise.resolve();
  if(kbPromise) return kbPromise;
  kbPromise=(async()=>{ const el=document.getElementById("kb-data");
    const bin=Uint8Array.from(atob(el.textContent.trim()),c=>c.charCodeAt(0));
    const txt=await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    KB=JSON.parse(txt); numberParts(); BASE_N=KB.length;
    try{ MP.docs=await MPDB.all(); }catch(e){ console.warn("My PDFs could not be read", e); MP.docs=[]; }
    KB=KB.concat(mpEntries()); build(); document.querySelectorAll(".mp-count").forEach(x=>x.textContent=MP.docs.length?` (${MP.docs.length})`:""); })();
  return kbPromise;
}
/* ---------- My PDFs: documents the user adds (papers, notes), indexed on this computer only ----------
   The text of each page is extracted in the browser with pdf.js (Apache-2.0, bundled, unpacked only when a PDF is added),
   split into passages of about 1,200 characters and kept in IndexedDB ("pamlai-mypdfs"; the PDF itself is not stored).
   Passages are searched together with the built-in knowledge base. They are never uploaded or included in exports;
   AI answers from a cloud service get the matching passages only if the user allows it (local AI always may). */
let BASE_N=0;
const MP={docs:[], ai:false};
try{ MP.ai=localStorage.getItem("pamlai.mypdf.ai")==="1"; }catch(_){}
const MPDB={
  db:null,
  open(){ if(this.db) return Promise.resolve(this.db);
    return new Promise((res,rej)=>{ const r=indexedDB.open("pamlai-mypdfs",1); r.onupgradeneeded=()=>r.result.createObjectStore("docs",{keyPath:"id"});
      r.onsuccess=()=>{ this.db=r.result; res(r.result); }; r.onerror=()=>rej(r.error); }); },
  async tx(mode, fn){ const db=await this.open(); return new Promise((res,rej)=>{ const t=db.transaction("docs",mode); const st=t.objectStore("docs"); const r=fn(st); t.oncomplete=()=>res(r&&r.result); t.onerror=()=>rej(t.error); t.onabort=()=>rej(t.error||new Error("aborted")); }); },
  all(){ return this.tx("readonly", st=>st.getAll()).then(x=>(x||[]).sort((a,b)=>a.added-b.added)); },
  put(d){ return this.tx("readwrite", st=>st.put(d)); },
  del(id){ return this.tx("readwrite", st=>st.delete(id)); }
};
function mpEntries(){ const out=[]; MP.docs.forEach(d=>d.chunks.forEach((c,k)=>out.push({src:"mypdf", doc:d.id, name:d.name, cat:d.title, q:`${d.title} · p. ${c.p}`, a:c.t, page:c.p, part:k}))); return out; }
function mpReindex(){ KB=KB.slice(0,BASE_N).concat(mpEntries()); build(); LSA=null; }

let PDFJS=null;
async function loadPdfjs(){
  if(PDFJS) return PDFJS;
  const unz=async id=>{ const el=document.getElementById(id); if(!el) throw new Error("the PDF reader is not included in this build");
    const bin=Uint8Array.from(atob(el.textContent.trim()),c=>c.charCodeAt(0));
    return await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text(); };
  const [lib, wk]=await Promise.all([unz("pdfjs-lib"), unz("pdfjs-worker")]);
  const url=t=>URL.createObjectURL(new Blob([t],{type:"text/javascript"}));
  const m=await import(url(lib));
  m.GlobalWorkerOptions.workerPort=new Worker(url(wk));   // classic worker (build.py strips its export): module workers from blob: URLs fail on file:// pages
  PDFJS=m; return m;
}
const MP_CHUNK=1200;
function mpSplitLong(p){ // a very long paragraph → pieces at sentence ends
  if(p.length<=MP_CHUNK*1.3) return [p];
  const ss=p.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g)||[p]; const out=[]; let cur="";
  ss.forEach(x=>{ if(cur && (cur+x).length>MP_CHUNK){ out.push(cur.trim()); cur=""; } cur+=x; }); if(cur.trim()) out.push(cur.trim()); return out;
}
async function pdfExtract(buf, name, prog){
  const pdfjs=await loadPdfjs();
  const task=pdfjs.getDocument({data:buf, isEvalSupported:false, disableFontFace:true, stopAtErrors:false, verbosity:0}); const doc=await task.promise;
  const n=doc.numPages; const pages=[]; let titleItems=[];
  for(let p=1;p<=n;p++){
    prog(`Reading page ${p} of ${n}…`, (p-1)/n);
    const pg=await doc.getPage(p); const tc=await pg.getTextContent();
    const lines=[]; let cur="", y0=null, hMax=0;
    const flush=()=>{ const t=cur.replace(/\s+/g," ").trim(); if(t) lines.push({t, y:y0, h:hMax||10}); cur=""; y0=null; hMax=0; };
    for(const it of tc.items){ if(!("str" in it)) continue; const y=it.transform[5], h=Math.hypot(it.transform[2],it.transform[3])||it.height||0;
      if(p===1 && /[A-Za-z]{2}/.test(it.str)) titleItems.push({s:it.str, h});
      if(y0!==null && Math.abs(y-y0)>Math.max(2,0.6*Math.max(h,hMax)) && cur.trim()) flush();
      if(y0===null) y0=y; hMax=Math.max(hMax,h); cur+=it.str; if(it.hasEOL) flush(); else if(it.str && !/\s$/.test(it.str)) cur+=""; }
    flush(); pages.push(lines); pg.cleanup();
  }
  // running heads and feet: lines (digits ignored) that recur on many pages
  const norm=t=>t.replace(/\d+/g,"#").toLowerCase(); const cnt=new Map();
  pages.forEach(ls=>new Set(ls.map(l=>norm(l.t))).forEach(k=>cnt.set(k,(cnt.get(k)||0)+1)));
  const rep=k=>n>=4 && cnt.get(k)>=Math.max(3,0.4*n);
  // title: the largest text on page 1 (else the PDF's metadata title, else the file name)
  let title=""; if(titleItems.length){ const hm=Math.max(...titleItems.map(x=>x.h)); title=titleItems.filter(x=>x.h>=hm-0.5).map(x=>x.s).join(" ").replace(/\s+/g," ").trim(); }
  if(title.length<8 || title.length>220){ try{ const md=await doc.getMetadata(); const t=(md&&md.info&&md.info.Title||"").trim(); if(t.length>=8 && !/^(untitled|microsoft word)/i.test(t) && !/\.(docx?|tex|pdf)$/i.test(t)) title=t; else title=""; }catch(_){ title=""; } }
  if(!title) title=name.replace(/\.pdf$/i,""); if(title.length>160) title=title.slice(0,157).replace(/\s+\S*$/,"")+" …";
  // paragraphs (vertical gaps), hyphenation joined; the reference list is left out
  const chunks=[]; let refs=false, chars=0;
  pages.forEach((ls,pi)=>{ if(refs) return; const paras=[]; let para="", prev=null;
    const end=()=>{ const t=para.trim(); if(t) paras.push(t); para=""; };
    for(const l of ls){ if(rep(norm(l.t))) continue; if(/^\d{1,4}$/.test(l.t)) continue;
      if(/^(references|literature cited|bibliography|references and notes|works cited)\.?$/i.test(l.t) && (pi>0 || n===1)){ end(); refs=true; break; }
      if(prev && (prev.y-l.y>1.7*Math.max(prev.h,l.h) || l.y>prev.y+2*l.h)) end();
      para = /[A-Za-z]-$/.test(para) && /^[a-z]/.test(l.t) ? para.slice(0,-1)+l.t : (para?para+" ":"")+l.t; prev=l; }
    end();
    let cur="";
    paras.flatMap(mpSplitLong).forEach(x=>{ if(cur && (cur.length+x.length)>MP_CHUNK){ chunks.push({p:pi+1, t:cur}); cur=""; } cur+=(cur?"\n\n":"")+x; });
    if(cur) chunks.push({p:pi+1, t:cur}); });
  const keep=chunks.filter(c=>c.t.replace(/\s/g,"").length>=60); keep.forEach(c=>chars+=c.t.length);
  try{ await task.destroy(); }catch(_){}
  return {title, pages:n, chunks:keep, chars, refsSkipped:refs};
}
function mpListHTML(){
  if(!MP.docs.length) return `<p class="muted">No PDFs added yet.</p>`;
  return `<ul class="mp-list">${MP.docs.map(d=>`<li><div><b>${escH(d.title)}</b><div class="muted">${escH(d.name)} · ${d.pages} page${d.pages===1?"":"s"} · ${d.chunks.length} passages${d.refsSkipped?" · reference list left out":""} · added ${escH(new Date(d.added).toLocaleDateString())}</div></div><button type="button" class="mp-del" data-id="${escH(d.id)}" title="Remove this PDF's text from this computer">Remove</button></li>`).join("")}</ul>`;
}
function myPdfCard(){
  const card=document.createElement("div"); card.className="qa-card qa-mp";
  card.innerHTML=`<div class="qa-h"><b>My PDFs</b><span class="qa-badge mypdf">kept on this computer only</span></div><div class="qa-body">
    <p>Add papers or documents you have as PDF files. Their text is searched together with the built-in knowledge base, and answers from them show the file and page.</p>
    <p class="muted">The text is extracted here and stored in this ${window.pamlDesktop?"app's":"browser's"} storage on this computer (the PDF file itself is not kept). It is never uploaded, shared or included in run exports. Only add documents you are allowed to use. Scanned PDFs without a text layer cannot be read.</p>
    <div class="mp-docs">${mpListHTML()}</div>
    <div class="toolbar" style="margin-top:8px"><button type="button" class="primary mp-add">Add PDF…</button><input type="file" class="mp-file" accept="application/pdf,.pdf" multiple hidden></div>
    <div class="mp-prog muted" aria-live="polite"></div>
    ${AI_OK()?`<label class="mp-ai-l"><input type="checkbox" class="mp-ai" ${MP.ai?"checked":""}> Let AI answers from cloud services (Claude, Gemini, OpenAI) use my PDFs. The matching passages, not whole files, are then sent to that service with the question. Local AI on this computer always may use them.</label>`:""}
  </div>`;
  const $c=x=>card.querySelector(x); const prog=$c(".mp-prog");
  const refresh=()=>{ $c(".mp-docs").innerHTML=mpListHTML(); document.querySelectorAll(".mp-count").forEach(x=>x.textContent=MP.docs.length?` (${MP.docs.length})`:""); };
  $c(".mp-add").addEventListener("click",()=>$c(".mp-file").click());
  $c(".mp-file").addEventListener("change",async e=>{ const files=[...e.target.files]; e.target.value=""; if(!files.length) return; await ensureKB();
    $c(".mp-add").disabled=true; let ok=0; const bad=[];
    for(const f of files){
      try{
        if(f.size>200*1024*1024) throw new Error("larger than 200 MB");
        prog.textContent=`${f.name}: loading the PDF reader…`;
        const r=await pdfExtract(new Uint8Array(await f.arrayBuffer()), f.name, (m)=>{ prog.textContent=`${f.name}: ${m}`; });
        if(r.chars<200) throw new Error("no text found — probably a scanned PDF without a text layer (run OCR on it first)");
        const old=MP.docs.find(d=>d.name===f.name && d.size===f.size);
        const d={id:old?old.id:`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`, name:f.name, size:f.size, title:r.title, pages:r.pages, chunks:r.chunks, refsSkipped:r.refsSkipped, added:Date.now()};
        await MPDB.put(d); MP.docs=MP.docs.filter(x=>x.id!==d.id).concat(d); mpReindex(); refresh(); ok++;
        prog.textContent=`✓ ${f.name}: ${r.pages} pages, ${r.chunks.length} passages added${old?" (replaced the earlier copy)":""}.`;
      }catch(err){ console.error(err); bad.push(`${f.name}: could not be added — ${err.message||String(err)}`); prog.innerHTML=`<span class="warnc">${escH(bad[bad.length-1])}</span>`; }
    }
    $c(".mp-add").disabled=false;
    if(files.length>1) prog.innerHTML=`${ok?`✓ ${ok} PDF${ok>1?"s":""} added. Ask a question to search them.`:""}${bad.map(b=>`<div class="warnc">${escH(b)}</div>`).join("")}`; });
  card.addEventListener("click",async e=>{ const b=e.target.closest(".mp-del"); if(!b) return; const d=MP.docs.find(x=>x.id===b.dataset.id); if(!d) return;
    if(!b.classList.contains("armed")){ b.classList.add("armed"); b.textContent="Click again to remove"; setTimeout(()=>{ if(b.isConnected){ b.classList.remove("armed"); b.textContent="Remove"; } },4000); return; }
    await MPDB.del(d.id); MP.docs=MP.docs.filter(x=>x.id!==d.id); mpReindex(); refresh(); prog.textContent=`Removed ${d.name}.`; });
  card.addEventListener("change",e=>{ if(e.target.classList.contains("mp-ai")){ MP.ai=e.target.checked; try{ localStorage.setItem("pamlai.mypdf.ai",MP.ai?"1":"0"); }catch(_){} } });
  return card;
}
/* ---------- retrieval benchmark (kb/eval/retrieval_test.json): recall@1, recall@3 and MRR of the first correct entry ---------- */
function kbKey(e){ return e.src==="studio"?`studio:${e.id}` : e.src==="faq"?`faq:${e.q}` : e.src==="github"?`github:#${e.num}` : e.src==="tutorial"?`tutorial:${e.q}` : e.src==="mypdf"?`mypdf:${e.doc}:${e.page}:${e.part}` : e.src==="pamltut"?`pamltut:${e.q}` : e.src==="wiki"?`wiki:${e.cat}/${e.q}` : `manual:${e.cat}/${e.q}`; }
function rankKeys(q, mode){ const r=(RANKERS[mode]||RANKERS.hybrid)(q); const out=[], seen=new Set();
  for(const x of r){ const k=kbKey(KB[x.i]); if(!seen.has(k)){ seen.add(k); out.push(k); } if(out.length>=20) break; } return out; }
async function bench(set, mode="hybrid"){ await ensureKB(); const qs=(set&&set.questions)||set||[]; let r1=0,r3=0,mrr=0; const miss=[];
  for(const x of qs){ const keys=rankKeys(x.q, mode); const k=keys.findIndex(y=>x.gold.includes(y));
    if(k===0) r1++; if(k>=0 && k<3) r3++; if(k>=0) mrr+=1/(k+1); if(k<0||k>=3) miss.push({q:x.q, got:keys.slice(0,3), rank:k<0?null:k+1}); }
  const n=qs.length||1; return {mode, n:qs.length, recall1:r1/n, recall3:r3/n, mrr:mrr/n, miss}; }
function ui(){
  const css=document.createElement("style"); css.textContent=`
.qa-fab{position:fixed;right:calc(18px + env(safe-area-inset-right,0px));top:var(--qa-top,64px);z-index:70;display:inline-flex;align-items:center;gap:12px;border-radius:999px;padding:15px 24px;background:var(--ink);color:var(--surface);border:0;font:600 20px var(--sans);box-shadow:0 8px 30px rgba(0,0,0,.2);cursor:pointer}
.qa-fab:hover{transform:translateY(-1px);box-shadow:0 10px 34px rgba(0,0,0,.26)}
.qa-fab .q{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--fg);color:#fff;font:700 18px var(--mono)}
.qa-panel{position:fixed;right:calc(18px + env(safe-area-inset-right,0px));top:var(--qa-top,64px);z-index:71;width:min(660px,calc(100vw - 36px));height:min(820px,calc(100vh - var(--qa-top,64px) - 18px));min-width:320px;min-height:280px;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.22);overflow:hidden}
.qa-panel[hidden],.qa-fab[hidden]{display:none}
.qa-panel .qa-top{cursor:move;user-select:none;touch-action:none}.qa-panel .qa-top button{cursor:pointer}
.qa-rs{position:absolute;z-index:2;touch-action:none}
.qa-rs.n,.qa-rs.s{left:10px;right:10px;height:7px;cursor:ns-resize}.qa-rs.n{top:-3px}.qa-rs.s{bottom:-3px}
.qa-rs.e,.qa-rs.w{top:10px;bottom:10px;width:7px;cursor:ew-resize}.qa-rs.e{right:-3px}.qa-rs.w{left:-3px}
.qa-rs.ne,.qa-rs.nw,.qa-rs.se,.qa-rs.sw{width:14px;height:14px}.qa-rs.ne{top:-3px;right:-3px;cursor:nesw-resize}.qa-rs.sw{bottom:-3px;left:-3px;cursor:nesw-resize}.qa-rs.nw{top:-3px;left:-3px;cursor:nwse-resize}.qa-rs.se{bottom:-3px;right:-3px;cursor:nwse-resize}
.qa-rs.se::after{content:"";position:absolute;right:6px;bottom:6px;width:8px;height:8px;border-right:2px solid var(--line);border-bottom:2px solid var(--line)}
.qa-shield{position:fixed;inset:0;z-index:72}
.qa-top .qa-reset{font-size:14px}
@media (max-width:560px){.qa-fab{padding:9px}.qa-fab .lbl{display:none}.qa-fab .q{width:30px;height:30px;font-size:18px}
  .qa-panel{right:8px!important;left:8px!important;top:var(--qa-top,64px)!important;width:auto!important;height:calc(100vh - var(--qa-top,64px) - 8px)!important;min-width:0}
  .qa-panel .qa-top{cursor:default}.qa-rs,.qa-top .qa-reset{display:none}}
.qa-top{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--line)}
.qa-top b{font-size:14px}.qa-top .sub{font-size:11.5px;color:var(--muted)}.qa-top .sp{flex:1}
.qa-top button{border:0;background:transparent;font-size:18px;line-height:1;color:var(--muted);cursor:pointer;padding:4px 6px}
.qa-log{flex:1;overflow:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;background:var(--bg)}
.qa-me{align-self:flex-end;max-width:85%;background:var(--ink);color:var(--surface);padding:7px 11px;border-radius:12px 12px 2px 12px;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}
.qa-bot{align-self:stretch;font-size:13px}
.qa-bot > p{margin:0 0 6px;color:var(--muted);font-size:12.5px}
.qa-card{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.qa-h{display:flex;flex-direction:column;gap:4px;margin-bottom:6px}.qa-h b{font-size:13.5px;line-height:1.35}
.qa-badge{align-self:flex-start;font-size:10.5px;font-family:var(--mono);border-radius:4px;padding:1px 6px;background:var(--surface-2);color:var(--muted)}
.qa-badge.studio{background:var(--fg-tint);color:var(--fg)}
.qa-gh{display:inline-block;margin-top:6px;font-size:12.5px;color:var(--fg)}
.qa-body{font-size:13px;line-height:1.55;overflow-wrap:anywhere}.qa-body p{margin:0 0 7px}.qa-body ul{margin:0 0 7px;padding-left:18px}.qa-body li{margin:2px 0}
.qa-body code{font-family:var(--mono);font-size:12px;background:var(--surface-2);border-radius:4px;padding:0 4px}
.qa-body.clip{max-height:260px;overflow:hidden;-webkit-mask-image:linear-gradient(#000 75%,transparent)}
.qa-body .warnc{color:var(--warn)}.qa-body .muted{color:var(--muted)}
.qa-more{border:0;background:transparent;color:var(--fg);font-size:12.5px;padding:2px 0;cursor:pointer}
.qa-h .qa-badge{font-family:var(--sans);font-size:11px;background:transparent;padding:0;color:var(--muted)}.qa-h .qa-badge.studio{background:transparent;color:var(--fg)}
.qa-key{border-left:3px solid var(--fg);background:var(--fg-tint);border-radius:0 8px 8px 0;padding:8px 11px;margin:2px 0 4px;line-height:1.6}
.qa-key > span,.qa-ask > span{display:block;font-size:10.5px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--muted);margin-bottom:3px}
.qa-ask{margin:0 0 8px!important;color:var(--muted)}
.qa-body mark,.qa-doc mark{background:color-mix(in srgb,var(--warn) 22%,transparent);color:inherit;border-radius:3px;padding:0 1px}
.qa-doc p{margin:0 0 7px}.qa-doc ol{margin:0 0 7px;padding-left:20px}.qa-doc li{margin:3px 0}.qa-who{font-weight:600;font-size:12px;margin:8px 0 3px!important}
.qa-acts{display:flex;flex-wrap:wrap;align-items:flex-start;gap:4px 14px;margin-top:6px}
.qa-full{flex:0 1 auto}.qa-full[open]{flex-basis:100%}.qa-full > summary{cursor:pointer;color:var(--fg);font-size:12.5px;list-style:none;display:inline-block}.qa-full > summary::-webkit-details-marker{display:none}
.qa-full > summary::before{content:"▸ ";}.qa-full[open] > summary::before{content:"▾ ";}
.qa-full .qa-doc{margin-top:6px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;max-height:340px;overflow:auto;font-size:12.5px;line-height:1.55}
.qa-acts .qa-gh{margin-top:0;order:2}.qa-full[open] ~ .qa-gh{order:0}
.qa-rel{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)}
.qa-rel > span{font-size:11px;color:var(--muted);width:100%}
.qa-link{max-width:100%;white-space:normal;overflow-wrap:anywhere;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:8px;padding:3px 8px;font-size:12px;text-align:left;cursor:pointer}
.qa-link:hover{border-color:var(--ink)}.qa-src{white-space:nowrap;font-family:var(--mono);font-size:10px;color:var(--muted)}
.qa-chips{display:flex;flex-wrap:wrap;gap:6px}
.qa-chip{border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:4px 10px;font-size:12px;cursor:pointer;color:var(--ink)}
.qa-chip:hover{border-color:var(--fg);color:var(--fg)}
.qa-in{display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--line);background:var(--surface)}
.qa-in textarea{flex:1;resize:none;font:inherit;font-size:13px;border:1px solid var(--line);border-radius:8px;padding:7px 9px;background:var(--surface);color:var(--ink);height:38px;max-height:120px}
.qa-in button{white-space:nowrap}
.qa-note{font-size:10.5px;color:var(--muted);padding:0 12px 8px;background:var(--surface)}
.qa-badge.ai{background:var(--lab2);color:#fff}
.qa-badge.mypdf{color:#8a5a00}
.mp-list{list-style:none;margin:6px 0;padding:0;display:grid;gap:6px}.mp-list li{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;border:1px solid var(--line);border-radius:8px;padding:7px 9px;font-size:12.5px}.mp-list .muted{font-size:11.5px;color:var(--muted)}
.mp-del{border:1px solid var(--line);background:var(--surface);border-radius:6px;padding:2px 8px;font-size:12px;cursor:pointer;color:var(--ink);white-space:nowrap}.mp-del.armed{border-color:#b42318;color:#b42318}
.mp-ai-l{display:flex;gap:6px;align-items:flex-start;font-size:12px;color:var(--muted);margin-top:8px}.mp-prog{font-size:12px;margin-top:6px;min-height:1em}
.qa-aibar{display:flex;align-items:center;gap:10px;padding:6px 14px;border-bottom:1px solid var(--line);font-size:12px;background:var(--surface)}
.qa-aibar label[hidden]{display:none}.qa-aibar{flex-wrap:wrap}
.qa-gsugg{width:100%;border:0;height:72px;margin-top:8px;background:transparent}.qa-web{text-decoration:none}
.qa-aibar label{display:inline-flex;align-items:center;gap:5px;cursor:pointer}.qa-aibar .sp{flex:1}
.qa-aibar select{border:1px solid var(--line);background:var(--surface);border-radius:6px;padding:1px 4px;font-size:12px;color:var(--ink)}
.qa-aibar button{border:1px solid var(--line);background:var(--surface);border-radius:6px;padding:2px 8px;font-size:12px;cursor:pointer;color:var(--ink)}
.qa-ai-set label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted);margin-bottom:7px}.qa-ai-set label[hidden]{display:none}
.linklike{border:0;background:none;padding:0;color:var(--fg);text-decoration:underline;cursor:pointer;font:inherit;font-size:11.5px}
.lw-adv{margin-top:6px}.qa-lw .lw-cancel[hidden]{display:none}.lw-adv summary{cursor:pointer;font-size:12px;color:var(--muted)}
.qa-local{background:var(--fg-tint);border-radius:8px;padding:8px 10px;margin-bottom:10px;font-size:12.5px}
.lw-models{display:grid;gap:6px}.lw-opt{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--line);border-radius:8px;padding:7px 9px;cursor:pointer;font-size:12.5px}.lw-opt:has(input:checked){border-color:var(--fg);background:var(--fg-tint)}.lw-opt input{margin-top:3px}.lw-low{opacity:.75}
.lw-bar{height:8px;border-radius:4px;background:var(--surface-2);overflow:hidden;margin-top:8px}.lw-bar i{display:block;height:100%;width:0;background:var(--fg);transition:width .3s}
.qa-lw select{font:inherit;font-size:12.5px;padding:5px 7px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink)}
.qa-ai-set .muted{color:var(--muted);font-size:12px}.qa-ai-set [hidden]{display:none!important}
.qa-ai-set select,.qa-ai-set input{font:inherit;font-size:12.5px;padding:5px 7px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink)}`;
  document.head.appendChild(css);
  const fab=document.createElement("button"); fab.type="button"; fab.className="qa-fab"; fab.id="qaFab"; fab.innerHTML=`<span class="q">?</span><span class="lbl">Ask PAML</span>`; fab.title="Ask PAML — questions about PAML and your results";
  const pn=document.createElement("section"); pn.className="qa-panel"; pn.id="qaPanel"; pn.hidden=true; pn.setAttribute("aria-label","PAML Q&A");
  pn.innerHTML=`<div class="qa-top"><div><b>PAML Q&amp;A</b><div class="sub">Answers from the PAML manual and Wiki, the PAML FAQ, the PAML and MCMCtree tutorials, PAML GitHub issues and PAML AI Assistant notes · works offline</div></div><span class="sp"></span><button type="button" class="qa-reset" id="qaReset" title="Back to the default size and position" aria-label="Reset size and position">⤢</button><button type="button" id="qaClose" aria-label="Close">×</button></div>
    ${AI_OK()?`<div class="qa-aibar"><label title="Answer with a generative AI model, grounded in the knowledge base"><input type="checkbox" id="aiOn" ${AIX.on?"checked":""}> AI answers</label><label title="Send a text summary of your latest results with the question"><input type="checkbox" id="aiRes" ${AIX.includeResults?"checked":""}> Include my results</label><label id="aiWebL" hidden title="Claude, Gemini and OpenAI: the AI may search the web when the built-in knowledge base does not cover the question (your question goes to the search engine; your result numbers are not used in searches)"><input type="checkbox" id="aiWeb" ${AIX.web?"checked":""}> Web search</label><label title="Language of AI answers. The built-in entries are in English."><span>Answers in</span> <select id="aiLang"><option value="en" ${AIX.lang==="en"?"selected":""}>English</option><option value="auto" ${AIX.lang==="auto"?"selected":""}>question's language</option></select></label><span class="sp"></span><button type="button" id="qaPdf" title="Add your own PDFs (papers, notes) to search them together with the knowledge base; kept on this computer only">My PDFs<span class="mp-count">${MP.docs.length?` (${MP.docs.length})`:""}</span></button><button type="button" id="aiCfg">AI settings</button></div>`:`<div class="qa-aibar"><span class="sp"></span><button type="button" id="qaPdf" title="Add your own PDFs (papers, notes) to search them together with the knowledge base; kept on this computer only">My PDFs<span class="mp-count">${MP.docs.length?` (${MP.docs.length})`:""}</span></button></div>`}
    <div class="qa-log" id="qaLog" aria-live="polite"></div>
    <form class="qa-in" id="qaForm"><textarea id="qaText" placeholder="Ask a question" rows="1"></textarea><button type="submit" class="primary">Ask</button></form>
    <div class="qa-note" id="qaNote"></div>`;
  document.body.append(fab, pn);
  const log=$("qaLog");
  const note=()=>{ $("qaNote").textContent = AI_OK() && AIX.on ? "AI answers are generated from the knowledge-base entries listed under Sources and can be wrong — check them. Analyses themselves never use AI." : "Answers are looked up, not generated: the closest entries are shown with their source."; };
  note(); window.__qaNote=note;
  const push=(cls,html)=>{ const d=document.createElement("div"); d.className=cls; d.innerHTML=html; log.appendChild(d); d.scrollIntoView({block:"start",behavior:"smooth"}); return d; };
  // ---- top-right placement below the header; the panel can be moved (title bar) and resized (edges and corners)
  const RECT_KEY="pamlai.qa.rect", small=()=>matchMedia("(max-width:560px)").matches;
  const setTop=()=>{ const h=document.querySelector("header.bar"); const t=Math.round((h?h.getBoundingClientRect().bottom:52)+12); document.documentElement.style.setProperty("--qa-top", t+"px"); };
  setTop(); window.addEventListener("resize",setTop); try{ new ResizeObserver(setTop).observe(document.querySelector("header.bar")); }catch(_){}
  ["n","s","e","w","ne","nw","se","sw"].forEach(d=>{ const h=document.createElement("div"); h.className="qa-rs "+d; h.dataset.d=d; pn.appendChild(h); });
  const M=8;   // the whole panel stays inside the window
  const clampRect=r=>{ const W=innerWidth, H=innerHeight; r.w=Math.max(320,Math.min(r.w,W-2*M)); r.h=Math.max(280,Math.min(r.h,H-2*M));
    r.x=Math.min(Math.max(r.x,M), W-M-r.w); r.y=Math.min(Math.max(r.y,M), H-M-r.h); return r; };
  const applyRect=r=>{ Object.assign(pn.style,{left:r.x+"px", top:r.y+"px", width:r.w+"px", height:r.h+"px", right:"auto"}); };
  const clearRect=()=>{ ["left","top","width","height","right"].forEach(k=>pn.style[k]=""); };
  const saveRect=()=>{ const b=pn.getBoundingClientRect(); try{ localStorage.setItem(RECT_KEY, JSON.stringify({x:b.left,y:b.top,w:b.width,h:b.height})); }catch(_){} };
  const restoreRect=()=>{ if(small()){ clearRect(); return; } let r=null; try{ r=JSON.parse(localStorage.getItem(RECT_KEY)||"null"); }catch(_){} if(r) applyRect(clampRect(r)); else clearRect(); };
  window.addEventListener("resize",()=>{ if(pn.hidden) return; if(small()) clearRect(); else if(pn.style.left){ const b=pn.getBoundingClientRect(); applyRect(clampRect({x:b.left,y:b.top,w:b.width,h:b.height})); } });
  const gesture=(e, onMove)=>{ if(small() || e.button!==0) return; e.preventDefault();
    const b=pn.getBoundingClientRect(), x0=e.clientX, y0=e.clientY, r0={x:b.left,y:b.top,w:b.width,h:b.height};
    const shield=document.createElement("div"); shield.className="qa-shield"; shield.style.cursor=getComputedStyle(e.target).cursor; document.body.appendChild(shield);   // keeps pointer events away from iframes underneath
    const mv=ev=>{ applyRect(clampRect(onMove({...r0}, ev.clientX-x0, ev.clientY-y0))); };
    const up=()=>{ removeEventListener("pointermove",mv); removeEventListener("pointerup",up); shield.remove(); saveRect(); };
    addEventListener("pointermove",mv); addEventListener("pointerup",up); };
  pn.querySelector(".qa-top").addEventListener("pointerdown",e=>{ if(e.target.closest("button")) return; gesture(e,(r,dx,dy)=>{ r.x+=dx; r.y+=dy; return r; }); });
  pn.querySelector(".qa-top").addEventListener("dblclick",e=>{ if(e.target.closest("button")||small()) return; try{ localStorage.removeItem(RECT_KEY); }catch(_){} clearRect(); });
  pn.addEventListener("pointerdown",e=>{ const h=e.target.closest(".qa-rs"); if(!h) return; const d=h.dataset.d;
    gesture(e,(r,dx,dy)=>{ const W=innerWidth, H=innerHeight, R=r.x+r.w, B=r.y+r.h;   // the opposite edges stay where they are
      if(d.includes("e")) r.w=Math.max(320, Math.min(r.w+dx, W-M-r.x));
      if(d.includes("s")) r.h=Math.max(280, Math.min(r.h+dy, H-M-r.y));
      if(d.includes("w")){ const x=Math.min(Math.max(r.x+dx, M), R-320); r.w=R-x; r.x=x; }
      if(d.includes("n")){ const y=Math.min(Math.max(r.y+dy, M), B-280); r.h=B-y; r.y=y; } return r; }); });
  $("qaReset")?.addEventListener("click",()=>{ try{ localStorage.removeItem(RECT_KEY); }catch(_){} clearRect(); });
  const open=async()=>{ restoreRect(); pn.hidden=false; fab.hidden=true; if(!log.childElementCount){ push("qa-bot",`<p>Ask a question about PAML/codeml or about your results. For example:</p>${chips(SUGGEST)}`); } await ensureKB(); $("qaText").focus(); };
  fab.addEventListener("click",open);
  $("qaClose").addEventListener("click",()=>{ pn.hidden=true; fab.hidden=false; });
  $("qaPdf").addEventListener("click",async()=>{ await ensureKB(); const d=push("qa-bot",""); const c=myPdfCard(); d.appendChild(c); c.scrollIntoView({block:"start",behavior:"smooth"}); });
  const ask=async q=>{ q=q.trim(); if(!q) return; push("qa-me",escH(q)); await ensureKB();
    const isResultQ=/^(explain|interpret|summari[sz]e)\b.*\b(result|run|analysis)|my (latest |last )?result|내 결과|결과 (해석|설명|요약)|해석해/i.test(q);
    if(AI_OK() && AIX.on){ await aiAnswer(q, push, isResultQ); return; }
    if(isResultQ){ push("qa-bot",explain()+chips(["Which p-value should I report?","How should I read BEB sites?","Could this be a false positive?"])); return; }
    const {res, qt}=search(q);
    if(!res.length || res[0].s<1.2){ push("qa-bot",`<p>I could not find a close match. Try other words (e.g. “branch-site p-value”, “M8a”, “unrooted tree”), or pick one of these:</p>${res.length?`<div class="qa-rel" style="border:0;margin:0;padding:0">${res.slice(0,4).map(r=>`<button type="button" class="qa-link" data-kb="${r.i}">${escH(KB[r.i].q)}</button>`).join("")}</div>`:chips(SUGGEST.slice(0,4))}`); return; }
    const top=res[0].i; push("qa-bot",answerCard(top,{related:res.slice(1,6).map(r=>r.i), qt})); };
  $("qaForm").addEventListener("submit",e=>{ e.preventDefault(); const t=$("qaText"); const v=t.value; t.value=""; ask(v); });
  $("qaText").addEventListener("keydown",e=>{ if(e.key==="Enter" && !e.shiftKey && !e.isComposing){ e.preventDefault(); $("qaForm").requestSubmit(); } });
  log.addEventListener("click",e=>{ const c=e.target.closest(".qa-chip"); if(c){ ask(c.textContent); return; }
    const l=e.target.closest(".qa-link"); if(l){ const i=+l.dataset.kb; push("qa-me",escH(KB[i].q)); const sr=search(KB[i].q); push("qa-bot",answerCard(i,{related:sr.res.slice(0,6).map(r=>r.i), qt:sr.qt})); return; }
    const m=e.target.closest(".qa-more"); if(m){ m.previousElementSibling.classList.remove("clip"); m.remove(); } });
  document.addEventListener("keydown",e=>{ if(e.key==="Escape" && !pn.hidden){ pn.hidden=true; fab.hidden=false; } });
  if(AI_OK()){
    const save=(k,v)=>{ try{ localStorage.setItem(k,v); }catch(_){} };
    const pushCard=(lead,card)=>{ const d=push("qa-bot",lead||""); d.appendChild(card); card.scrollIntoView({block:"start",behavior:"smooth"}); return card; };
    $("aiOn").addEventListener("change",async e=>{ AIX.on=e.target.checked; save("pamlai.ai.on",AIX.on?"1":"0"); note();
      if(AIX.on){ const c=await AIB().getConfig(); if(!c.hasKey && ["anthropic","gemini","openai"].includes(c.provider)) pushCard(`<p>Choose how to answer with AI: the free local option, or paste your own API key (Claude, Gemini or OpenAI) — the service is recognised automatically.</p>`, await aiSettingsCard()); } });
    const webVis=async()=>{ try{ AIX.cfg=await AIB().getConfig(); }catch(_){} $("aiWebL").hidden=!WEB_OK(AIX.cfg); };
    webVis(); window.__aiWebVis=webVis;
    $("aiWeb").addEventListener("change",e=>{ AIX.web=e.target.checked; save("pamlai.ai.web",AIX.web?"1":"0"); });
    $("aiLang").addEventListener("change",e=>{ AIX.lang=e.target.value==="auto"?"auto":"en"; save("pamlai.ai.lang",AIX.lang); });
    $("aiRes").addEventListener("change",e=>{ AIX.includeResults=e.target.checked; save("pamlai.ai.res",AIX.includeResults?"1":"0"); });
    $("aiCfg").addEventListener("click",async()=>{ pushCard("", await aiSettingsCard()); });
    log.addEventListener("click",e=>{ const b=e.target.closest(".aiLocal"); if(b){ b.disabled=true; localWizardCard(push); } });
    let detT=null;
    log.addEventListener("input",e=>{ if(!e.target.classList.contains("aiKey")) return; const card=e.target.closest(".qa-ai-set"), q=x=>card.querySelector(x);
      clearTimeout(detT); const k=e.target.value.trim(); const prov=detectProvider(k), msg=q(".aiDetect");
      if(!k){ msg.textContent="Paste a key from Anthropic (Claude), Google AI Studio (Gemini) or OpenAI: the service is recognised and connected automatically."; return; }
      if(!prov){ if(k.length>12) msg.textContent="Key not recognised — choose the service below, then press Save."; return; }
      if(q(".aiProv").value!==prov){ q(".aiProv").value=prov; provFields(card, prov, AIX.cfg, true); }
      msg.textContent=`Recognised: ${PROV[prov].label.split(" — ")[0]} key. Connecting…`;
      detT=setTimeout(async()=>{ const A=AIB();
        await A.setConfig({provider:prov, model:q(".aiModel").value, apiKey:k}); AIX.cfg=await A.getConfig(); q(".aiKey").value=""; provFields(card, prov, AIX.cfg); $("aiWebL").hidden=!WEB_OK(AIX.cfg);
        q(".aiDetect").textContent=`Recognised: ${PROV[prov].label.split(" — ")[0]} key — saved. Testing the connection…`;
        try{ const r=await A.ask({system:"Reply with one short sentence.", messages:[{role:"user", content:"Say that the connection works."}]});
          q(".aiDetect").textContent=`✓ Connected to ${PROV[prov].label.split(" — ")[0]} (${r.model||"model"}). AI answers are on.`;
          if(!AIX.on){ AIX.on=true; $("aiOn").checked=true; save("pamlai.ai.on","1"); note(); } }
        catch(err){ q(".aiDetect").textContent="Saved, but the test failed: "+(err.message||err).toString().replace(/^Error invoking remote method 'ai-ask': (Error: )?/,""); } }, 500); });
    log.addEventListener("change",async e=>{ if(e.target.classList.contains("aiRemember")){ await AIB().setConfig({remember:e.target.checked}); toast(e.target.checked?"Keys will be remembered in this browser.":"Keys will be forgotten when this tab is closed."); } });
    log.addEventListener("change",e=>{ if(e.target.classList.contains("aiProv")){ const card=e.target.closest(".qa-ai-set"); provFields(card, e.target.value, AIX.cfg); } });
    log.addEventListener("click",async e=>{ const btn=e.target.closest(".aiSave,.aiTest,.aiForget"); if(!btn) return; const card=btn.closest(".qa-ai-set"); const q=x=>card.querySelector(x);
      const A=AIB(); const prov=q(".aiProv").value;
      if(btn.classList.contains("aiForget")){ await A.setConfig({provider:prov, apiKey:""}); AIX.cfg=await A.getConfig(); provFields(card, prov, AIX.cfg); toast("API key removed."); return; }
      const cfg={provider:prov, model:q(".aiModel").value}; if(PROV[prov].base) cfg.baseUrl=q(".aiBase").value; if(q(".aiKey").value) cfg.apiKey=q(".aiKey").value;
      await A.setConfig(cfg); AIX.cfg=await A.getConfig(); provFields(card, prov, AIX.cfg); $("aiWebL").hidden=!WEB_OK(AIX.cfg);
      if(btn.classList.contains("aiSave")){ toast("AI settings saved."); if(!AIX.on){ AIX.on=true; $("aiOn").checked=true; save("pamlai.ai.on","1"); note(); } return; }
      btn.disabled=true; btn.textContent="Testing…";
      try{ const r=await A.ask({system:"Reply with one short sentence.", messages:[{role:"user", content:"Say that the connection works."}]}); toast(`AI works (${r.model||"model"}): ${r.text.slice(0,80)}`, 5000); }
      catch(err){ toast("AI test failed: "+(err.message||err).toString().replace(/^Error invoking remote method 'ai-ask': (Error: )?/,""), 7000); }
      finally{ btn.disabled=false; btn.textContent="Test"; } });
  }
  window.PAMLQA={ask, open, search:q=>{ return KB? search(q).res.slice(0,5).map(r=>({q:KB[r.i].q, src:KB[r.i].src, s:+r.s.toFixed(2)})) : null; }, ready:ensureKB,
    bench:(set, mode)=>bench(set, mode), cfg:QCFG, relsa:()=>{ LSA=null; }, myPdfs:()=>MP.docs.map(d=>({name:d.name, title:d.title, pages:d.pages, passages:d.chunks.length}))};
}
ui();
})();
