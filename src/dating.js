/* ======================================================================
   MCMCtree — divergence-time estimation (PAML 4.10.9 mcmctree.wasm)
   Inputs (alignments + rooted tree), node calibrations (B / L / U, optionally from
   with a pointer to timetree.org for secondary calibrations), approximate-likelihood workflow:
     1. usedata = 3  → baseml/codeml computes gradient & Hessian → out.BV
     2. usedata = 2  → two independent MCMC chains with in.BV
     3. usedata = 0  → MCMC without data (the effective prior)
   ====================================================================== */
const DT = { alns:[], part:null, treeText:null, treeSrc:null, T:null, cal:new Map(), sel:null, plan:null, notes:[], rerooted:false, res:{minESS:200} };
const DT_UNITS = [[1,"1 Myr"],[10,"10 Myr"],[100,"100 Myr"],[1000,"1000 Myr"]];
const dtUnit = () => +$("dUnit").value || 100;          // Myr per time unit
const fmtMa = x => x==null||isNaN(x) ? "–" : x===0 ? "0" : x>=100 ? x.toFixed(1) : x>=1 ? x.toFixed(2) : String(+x.toPrecision(2));
const num6 = x => String(+(+x).toPrecision(6));
const looksCal = l => /^\s*(?:[BLUG]\s*\(|SN\s*\(|ST\s*\(|S2N\s*\(|[<>])/i.test(String(l||""));

/* ---------- reading inputs ---------- */
function splitLoci(text){
  // PAML multi-locus files: several PHYLIP blocks one after another
  const t=String(text||"").replace(/\r/g,"");
  const lines=t.split("\n"); const heads=[];
  lines.forEach((l,i)=>{ if(/^\s*\d+\s+\d+(\s+[A-Za-z]+)?\s*$/.test(l)) heads.push(i); });
  if(heads.length<=1) return [t];
  return heads.map((h,k)=>lines.slice(h, k+1<heads.length?heads[k+1]:lines.length).join("\n"));
}
/* partition files: RAxML / IQ-TREE ("DNA, gene1 = 1-1200", ranges "1-1200\\3") or NEXUS charsets ("charset gene1 = 1-1200;") */
// partition names in RAxML / IQ-TREE files are often file paths (DNA, /data/OG0011306.trim.fa = 1-500): keep "OG0011306"
function shortPartName(n){ let s=String(n).replace(/^['"]|['"]$/g,"").split(/[\\/]/).pop()||String(n);
  for(let i=0;i<4;i++){ const t=s.replace(/\.(fa|fasta|fas|faa|fna|ffn|phy|phylip|aln|nex|nexus|txt|trim|trimal|trimmed|clipkit|mafft|msa|al)$/i,""); if(t===s||!t) break; s=t; }
  return s||String(n); }
function parsePartitions(text){
  const t=String(text||"").replace(/\r/g,"").replace(/\[[^\]]*\]/g,"");
  const rng=str=>{ const out=[]; for(const tok of str.split(/[,\s]+/).filter(Boolean)){ const m=tok.match(/^(\d+)(?:-(\d+|\.))?(?:\\(\d+))?$/); if(!m) return null;
      out.push([+m[1], m[2]==="."?Infinity:(m[2]?+m[2]:+m[1]), m[3]?+m[3]:1]); } return out.length?out:null; };
  const sets=[]; const cs=[...t.matchAll(/charset\s+([^\s=]+)\s*=\s*([^;]+);/gi)];
  const uniq=()=>{ const seen=new Map(); sets.forEach(st=>{ const k=st.name; const c=(seen.get(k)||0)+1; seen.set(k,c); if(c>1) st.name=`${k}_${c}`; }); return sets; };
  if(cs.length){ for(const m of cs){ const r=rng(m[2].trim()); if(!r) return null; sets.push({name:shortPartName(m[1]), ranges:r}); } return uniq(); }
  const lines=t.split("\n").map(l=>l.trim()).filter(Boolean); if(!lines.length) return null;
  for(const l of lines){ const m=l.match(/^(?:[A-Za-z][\w+.\-]*\s*,\s*)?([^=\s,]+)\s*=\s*(.+?);?$/); if(!m) return null; const r=rng(m[2].trim()); if(!r) return null; sets.push({name:shortPartName(m[1]), ranges:r}); }
  return uniq();
}
const PART_SCHEMES={given:"As loaded", one:"All data as one partition", c123:"Codon positions 1st, 2nd, 3rd", c12_3:"Codon positions 1st+2nd and 3rd", c12:"Codon positions 1st+2nd only"};
/* loci (partitions) from the loaded alignments, the partition file and the chosen scheme */
function dtMakeLoci(notes, aa){
  let loci=[];
  DT.alns.forEach(a=>{ const blocks=splitLoci(a.text); const stem=fileStem(a.name).replace(/^Example · /,"").replace(/[^\w.-]+/g,"_").slice(0,40)||"locus";
    blocks.forEach((blk,k)=>{ try{ const x=parseAlignment(blk); loci.push({name: a.names?.[k] || (blocks.length>1?`${stem}_${k+1}`:stem), src: blocks.length>1?`${a.name} · block ${k+1}`:a.name, aln:x}); }catch(e){ notes.push(["err",`${a.name}: ${e.message}`]); } }); });
  if(DT.part && loci.length){
    if(loci.length!==1) notes.push(["err",`The partition file (${DT.part.src}) splits one concatenated alignment, but ${loci.length} alignments or blocks are loaded. Load only the supermatrix, or remove the partition file.`]);
    else { const a=loci[0].aln, L=a.len; const used=new Uint8Array(L); const out=[]; const bad=[]; let overlap=0;
      for(const st of DT.part.sets){ const idx=[];
        for(const [x,y,step] of st.ranges){ const end=y===Infinity?L:y; if(x<1||end>L){ bad.push(`${st.name} (${x}–${y===Infinity?".":y})`); continue; }
          for(let i=x;i<=end;i+=step){ if(used[i-1]) overlap++; used[i-1]=1; idx.push(i-1); } }
        if(idx.length) out.push({name:st.name, src:`${loci[0].src} · ${st.name}`, aln:{names:a.names, seqs:a.seqs.map(q=>{ let o=""; for(const i of idx) o+=q[i]||"-"; return o; }), len:idx.length}}); }
      if(bad.length) notes.push(["err",`Partition ranges go beyond the alignment length (${L} sites): ${bad.slice(0,4).join(", ")}${bad.length>4?" …":""}.`]);
      if(overlap) notes.push(["warn",`${overlap} alignment columns belong to more than one partition.`]);
      const unused=L-used.reduce((x,v)=>x+v,0); if(unused && !bad.length) notes.push(["info",`${unused} of ${L} alignment columns are in no partition and are left out.`]);
      loci=out; }
  }
  const sc=$("dScheme").value;
  if(sc==="given" || !loci.length) return loci;
  if(sc.startsWith("c")){
    if(aa){ notes.push(["err","Codon-position partitions need nucleotide (codon) data; choose “As loaded” or “All data as one partition” for amino acids."]); return loci; }
    const badL=loci.filter(l=>l.aln.len%3);
    if(badL.length){ notes.push(["err",`Codon positions need every gene to be a whole number of codons; not a multiple of 3: ${badL.slice(0,4).map(l=>`${l.name} (${l.aln.len})`).join(", ")}${badL.length>4?" …":""}. If the partition file already separates codon positions (ranges such as 1-1200\\3), choose “As loaded”.`]); return loci; }
  }
  const sub=(l,keep)=>({names:l.aln.names, seqs:l.aln.seqs.map(q=>{ let o=""; for(let i=0;i<q.length;i++) if(keep(i%3)) o+=q[i]; return o; })});
  const concat=alns=>{ const names=[], seen=new Map(); alns.forEach(a=>a.names.forEach(n=>{ if(!seen.has(n)){ seen.set(n,1); names.push(n); } }));
    const idx=alns.map(a=>new Map(a.names.map((n,i)=>[n,i])));
    const seqs=names.map(n=>alns.map((a,k)=>{ const i=idx[k].get(n); return i!=null ? a.seqs[i] : "?".repeat(a.seqs[0]?.length||0); }).join(""));
    return {names, seqs, len:seqs[0]?.length||0}; };
  const all=f=>concat(loci.map(l=>f?sub(l,f):l.aln));
  const n=loci.length, src=n>1?`${n} genes concatenated`:loci[0].src;
  if(sc==="one") return [{name:"all", src, aln:all(null)}];
  if(sc==="c123") return [0,1,2].map(p=>({name:`codon${p+1}`, src:`${src} · codon position ${p+1}`, aln:all(i=>i===p)}));
  if(sc==="c12_3") return [{name:"codon12", src:`${src} · codon positions 1+2`, aln:all(i=>i<2)}, {name:"codon3", src:`${src} · codon position 3`, aln:all(i=>i===2)}];
  if(sc==="c12") return [{name:"codon12", src:`${src} · codon positions 1+2`, aln:all(i=>i<2)}];
  return loci;
}
function dtTips(T){ return tipsOf(T).map(t=>t.name); }
function dtParseTree(text){
  const T=parseNewick(treeLine(text));
  tipsOf(T).forEach(n=>{ n.name=n.name.trim().replace(/\s+/g,"_"); });
  setParents(T);
  // calibrations already in the tree file (e.g. '>.06<.08' or 'B(.06,.08)') are kept as written (time units of that file)
  const imported=[]; walk(T,(n,p)=>{ if(n.children.length && n.support && looksCal(n.support)){ imported.push([n.key, {type:"raw", text:n.support.trim()}]); } n.len=null; n.support=null; });
  return {T, imported};
}

/* ---------- tree helpers ---------- */
function dtReroot(T, u){
  const par=new Map(); walk(T,(n,p)=>{ if(p) par.set(n,p); });
  const p=par.get(u); if(!p) return T;
  p.children=p.children.filter(c=>c!==u);
  const R={children:[u], name:"", len:null, mark:null};
  let node=p, newParent=R;
  while(node){ const up=par.get(node); if(up) up.children=up.children.filter(c=>c!==node); newParent.children.push(node); newParent=node; node=up; }
  const fix=x=>{ x.children=x.children.map(c=>{ while(c.children.length===1) c=c.children[0]; return c; }); x.children.forEach(fix); };
  fix(R); setParents(R); return R;
}
function nodeByKey(key){ let r=null; if(DT.T) walk(DT.T,n=>{ if(n.key===key) r=n; }); return r; }
function nodeTitle(n){ if(!n) return ""; if(!n.parent) return "Root"; const c=n.children; if(!c.length) return pretty(n.name);
  return `${pretty(tipsOf(c[0])[0].name)} – ${pretty(tipsOf(c[c.length-1])[0].name)}`; }
function calText(c, U){ // the calibration as written in the tree file (time unit U Myr)
  if(!c) return null; if(c.type==="raw") return c.text;
  const u=x=>num6(x/U);
  if(c.type==="B") return `B(${u(c.min)},${u(c.max)},${num6(c.pL??0.025)},${num6(c.pU??0.025)})`;
  if(c.type==="L") return `L(${u(c.min)})`;
  if(c.type==="U") return `U(${u(c.max)},${num6(c.pU??0.025)})`;
  return null; }
function calShort(c){ if(!c) return ""; if(c.type==="raw") return c.text; if(c.type==="B") return `${fmtMa(c.min)}–${fmtMa(c.max)} Ma`; if(c.type==="L") return `> ${fmtMa(c.min)} Ma`; if(c.type==="U") return `< ${fmtMa(c.max)} Ma`; return ""; }
function dtNewick(T, U){
  const w=n=>{ if(!n.children.length) return n.name; const c=DT.cal.get(n.key); const lab=calText(c,U); return "("+n.children.map(w).join(",")+")"+(lab?` '${lab}'`:""); };
  return w(T)+";";
}

/* ---------- build: notes + plan ---------- */
function dtBuild(){ dtModelFields();
  const notes=[]; DT.loci=[];
  const aa=$("dSeqtype").value==="2";
  DT.loci=dtMakeLoci(notes, aa);
  { // one note per problem (not one per partition), with the first few names
    const list=a=>a.slice(0,4).map(l=>l.name).join(", ")+(a.length>4?` and ${a.length-4} more`:""), K=DT.loci.length;
    const ntL=[], aaL=[], rag=DT.loci.filter(l=>l.aln.ragged);
    DT.loci.forEach(l=>{ (looksNucleotide(l.aln)?ntL:aaL).push(l); });
    if(!aa && aaL.length) notes.push(["err", aaL.length===K ? `${K>1?`All ${K} partitions look`:"The alignment looks"} like protein sequences; choose “Amino acids” as the data type.` : `${aaL.length} of ${K} partitions look like protein sequences (${list(aaL)}); use one data type for all, or remove them.`, aaL.length===K?{act:"aa", label:"Switch to amino acids"}:null]);
    if(aa && ntL.length) notes.push(["warn", ntL.length===K ? `${K>1?`All ${K} partitions look`:"The alignment looks"} like nucleotides, but amino acids are selected.` : `${ntL.length} of ${K} partitions look like nucleotides (${list(ntL)}), but amino acids are selected.`, ntL.length===K?{act:"nt", label:"Switch to nucleotides"}:null]);
    if(rag.length) notes.push(["err",`Sequences differ in length in ${rag.length===K&&K>1?`all ${K} partitions`:rag.length>1?`${rag.length} partitions (${list(rag)})`:rag[0].name}.`]); }
  if(DT.loci.length){ const K=DT.loci.length, tot=DT.loci.reduce((x,l)=>x+l.aln.len,0);
    notes.push(["ok",`${K} partition${K>1?"s":""} (${aa?"amino acids":"nucleotides"}, ${tot.toLocaleString("en-US")} sites in total): ${DT.loci.slice(0,6).map(l=>`${l.name} ${l.aln.names.length} × ${l.aln.len.toLocaleString("en-US")}`).join(", ")}${K>6?` and ${K-6} more`:""}.`]);
    if(K>10) notes.push(["warn",`${K} partitions: each gets its own rate, which makes the MCMC slow and convergence hard. For many genes, 1–4 partitions are usual (e.g. “Codon positions 1st+2nd and 3rd”, or genes grouped by rate).`]); }
  // tree
  if(DT.T){ const tips=dtTips(DT.T);
    if(DT.T.children.length!==2) notes.push(["err","MCMCtree needs a rooted tree (two branches at the root). Click the node that should be one side of the root and press “Root here”."]);
    if(DT.loci.length){ const A=new Set(DT.loci.flatMap(l=>l.aln.names)), T=new Set(tips);
      const miss=tips.filter(x=>!A.has(x)), extra=[...A].filter(x=>!T.has(x));
      if(miss.length) notes.push(["err",`In the tree but not in any alignment: ${miss.slice(0,5).join(", ")}${miss.length>5?` and ${miss.length-5} more`:""}`]);
      if(extra.length) notes.push(["err",`In an alignment but not in the tree: ${extra.slice(0,5).join(", ")}${extra.length>5?` and ${extra.length-5} more`:""}`]);
      if(!miss.length && !extra.length) notes.push(["ok",`All ${tips.length} names match between tree and alignments.`]); }
    const ncal=[...DT.cal.keys()].filter(k=>nodeByKey(k)).length;
    const rootCal=DT.cal.get(DT.T.key);
    if(!ncal) notes.push(["warn","No calibrations yet. Click a node in the tree to add one (fossil bounds, or a secondary calibration from timetree.org)."]);
    else notes.push(["ok",`${ncal} calibrated node${ncal>1?"s":""}.`]);
    if(!rootCal || rootCal.type==="L"){ const ra=+$("dRootAge").value; if(!(ra>0)) notes.push(["err","Give a maximum root age (Root age ≤ … Ma), or calibrate the root with an upper bound."]); }
    // calibrations must be compatible: a node cannot be older than the maximum age of a node above it (or Root age)
    { const rawMa=c=>{ if(!c||c.type!=="raw") return {}; const t=c.text.replace(/\s/g,""), U=dtUnit(); let m;
        if((m=t.match(/^B\(([\d.eE+-]+),([\d.eE+-]+)/i))) return {min:+m[1]*U, max:+m[2]*U};
        if((m=t.match(/^L\(([\d.eE+-]+)/i))) return {min:+m[1]*U};
        if((m=t.match(/^U\(([\d.eE+-]+)/i))) return {max:+m[1]*U};
        const lo=t.match(/>([\d.eE+-]+)/), hi=t.match(/<([\d.eE+-]+)/); return {min:lo?+lo[1]*U:undefined, max:hi?+hi[1]*U:undefined}; };
      const upper=n=>{ const c=DT.cal.get(n.key); const r=rawMa(c); if(r.max>0) return r.max; if(c&&(c.type==="B"||c.type==="U")&&c.max>0) return c.max; if(!n.parent && (!c||c.type==="L"||(c.type==="raw"&&!(r.max>0)))){ const ra=+$("dRootAge").value; return ra>0?ra:null; } return null; };
      const lower=n=>{ const c=DT.cal.get(n.key); const r=rawMa(c); if(r.min>0) return r.min; return c&&(c.type==="B"||c.type==="L")&&c.min>0 ? c.min : null; };
      walk(DT.T,n=>{ if(!n.children.length) return; const lo=lower(n); if(lo==null) return;
        for(let a=n.parent; a; a=a.parent){ const up=upper(a); if(up!=null && lo>=up){
          notes.push(["err",`Calibrations conflict: “${nodeTitle(n)}” is at least ${fmtMa(lo)} Ma old, but ${a.parent?`the ancestral node “${nodeTitle(a)}”`:"the root"} is at most ${fmtMa(up)} Ma${a.parent?"":(DT.cal.get(a.key)?.type==="B"||DT.cal.get(a.key)?.type==="U"||rawMa(DT.cal.get(a.key)).max>0?"":" (Root age ≤ … Ma)")}. mcmctree stops with “strange calibration”. Raise ${a.parent?"that maximum":"the root age"} or lower the minimum.`]); break; } } }); }
    if([...DT.cal.values()].some(c=>c.type==="raw")) notes.push(["info",`Calibrations imported from the tree file are used as written; they must be in the time unit chosen here (1 = ${dtUnit()} Myr).`]);
  }
  if(!DT.alns.length) notes.push(["info","Add one or more alignments (FASTA, PHYLIP incl. PAML multi-locus files, Clustal, MEGA, NEXUS), or one concatenated supermatrix with a partition file."]);
  if(!DT.T) notes.push(["info","Add a rooted tree (Newick or NEXUS). Branch lengths are ignored."]);
  DT.notes=notes;
  $("dNotes").innerHTML=notes.map(([k,t,a])=>`<div class="note ${k}"><span class="dot"></span><span>${esc(t)}${a?` <button type="button" class="note-act" data-note-act="${a.act}">${esc(a.label)}</button>`:""}</span></div>`).join("");
  dtRenderSlots(); dtRenderTree(); dtRenderNode(); dtPlan(); dtRenderPlan();
}
// empirical amino-acid matrices (PAML dat/ folder, GPL-3.0) for the codeml Hessian step: wag.dat, lg.dat, jones.dat
function aaMatrix(name){ const el=document.getElementById(name==="wag.dat"?"wag-dat":`aa-${name.replace(".dat","")}-dat`); return el?el.textContent:""; }
function dtModelFields(){ const aa=$("dSeqtype").value==="2"; $("dNtField").hidden=aa; $("dAAField").hidden=!aa; }
function dtCtl(o){
  const rows=[["seed",o.seed],["seqfile","dating.txt"],["treefile","dating.tree"],["mcmcfile","mcmc.txt"],["outfile","out"],
    ["ndata",o.ndata],["seqtype",o.seqtype,"0: nucleotides; 2: amino acids"],["usedata",o.usedata,"0: no data (prior); 2: approximate likelihood (in.BV); 3: compute out.BV"],
    ["clock",o.clock,"1: global clock; 2: independent rates; 3: autocorrelated rates"],
    ...(o.rootAge?[["RootAge",`<${o.rootAge}`,"maximum root age, used when the root has no upper-bound calibration"]]:[]),
    ["model",o.model,o.seqtype===2?"2: empirical; 3: empirical+F (matrix in aaRatefile)":"0:JC69 1:K80 2:F81 3:F84 4:HKY85 7:REV"],
    ...(o.seqtype===2?[["aaRatefile",o.aaFile]]:[]),
    ["alpha",o.alpha,"gamma shape for rates among sites (0: one rate)"],["ncatG",o.ncatG],["cleandata",0],
    ["BDparas",o.bd,"birth, death, sampling, and C (conditional) or M (multiplicative) time-prior construction"],
    ["kappa_gamma","6 2"],["alpha_gamma","1 1"],["rgene_gamma",o.rgene,"gamma-Dirichlet prior for the rate (substitutions per site per time unit)"],["sigma2_gamma",o.sigma2,"prior for sigma^2 (clock = 2 or 3)"],
    ["finetune","1: 0.1 0.1 0.1 0.01 .5","1: adjust step lengths automatically during burn-in"],["print",1],["burnin",o.burnin],["sampfreq",o.sampfreq],["nsample",o.nsample]];
  return `* ${o.title}\n* Written by PAML AI Assistant (${new Date().toLocaleString("en-US")}); time unit = ${o.unit} Myr\n\n`+rows.map(([k,v,c])=>`${k.padStart(13)} = ${String(v).padEnd(14)}${c?` * ${c}`:""}`).join("\n")+"\n";
}
function dtPlan(){
  DT.plan=null; if(!DT.T || !DT.loci?.length) return;
  const U=dtUnit(), aa=$("dSeqtype").value==="2", gene=safeName($("dName").value||"dating");
  const ns=new Set(DT.loci.flatMap(l=>l.aln.names)).size;
  const seqfile = DT.loci.map(l=>`  ${l.aln.names.length}  ${l.aln.len}\n\n`+l.aln.names.map((n,i)=>`${n}\n${l.aln.seqs[i].match(/.{1,60}/g).join("\n")}\n`).join("\n")).join("\n\n")+"\n";
  const tree = `  ${ns}  1\n\n${dtNewick(DT.T,U)}\n`;
  const rootCal=DT.cal.get(DT.T.key); const needRA = !rootCal || rootCal.type==="L";
  const base={unit:U, ndata:DT.loci.length, seqtype:aa?2:0, clock:+$("dClock").value, rootAge: needRA ? num6((+$("dRootAge").value||0)/U) : null,
    model: aa ? +$("dAAModel").value.split(":")[1] : +$("dModel").value, aaFile: aa ? $("dAAModel").value.split(":")[0]+".dat" : null, alpha: $("dGamma").checked ? 0.5 : 0, ncatG: 5,
    bd: `${$("dBD").value.trim()||"1 1 0.1"} ${$("dBDflag").value}`, rgene:$("dRgene").value.trim()||"2 20 1", sigma2:$("dSigma2").value.trim()||"1 10 1",
    burnin:+$("dBurnin").value||2000, sampfreq:+$("dSampfreq").value||10, nsample:+$("dNsample").value||20000};
  const seeds=[1,2,3,4].map(()=>1+Math.floor(Math.random()*2147483000));
  const runs=[];
  runs.push({key:"mc_bv", role:"mc_bv", prog:"mcmctree", usedata:3, label:`Hessian · ${aa?"codeml":"baseml"} (usedata = 3)`, ctlName:"mc_bv.ctl", ctl:dtCtl({...base, title:"MCMCtree step 1: gradient and Hessian (usedata = 3)", usedata:3, seed:seeds[3]})});
  ["1","2"].forEach((k,i)=>runs.push({key:`mc_run${k}`, role:"mc_run", prog:"mcmctree", usedata:2, after:"mc_bv", seed:seeds[i], label:`MCMC run ${k} (usedata = 2)`, ctlName:`mc_run${k}.ctl`, ctl:dtCtl({...base, title:`MCMCtree step 2: MCMC run ${k} with the approximate likelihood (in.BV)`, usedata:2, seed:seeds[i]})}));
  if($("dPrior").checked) runs.push({key:"mc_prior", role:"mc_prior", prog:"mcmctree", usedata:0, seed:seeds[2], label:"Prior only (usedata = 0)", ctlName:"mc_prior.ctl", ctl:dtCtl({...base, title:"MCMCtree: sampling from the prior (usedata = 0)", usedata:0, seed:seeds[2]})});
  const files={"dating.txt":seqfile, "dating.tree":tree, "partitions.txt":`# partitions in dating.txt (order = mu1, mu2, … in the MCMCtree output)\n`+DT.loci.map((l,i)=>`${i+1}\t${l.name}\t${l.aln.len} sites\t${l.aln.names.length} sequences\t${l.src}`).join("\n")+"\n"}; if(aa) files[base.aaFile]=aaMatrix(base.aaFile);
  runs.forEach(r=>{ files[`ctl/${r.ctlName}`]=r.ctl; });
  DT.plan={gene, unit:U, files, runs, parts:DT.loci.map(l=>({name:l.name, len:l.aln.len})), cal:[...DT.cal.entries()].filter(([k])=>nodeByKey(k)).map(([k,c])=>({key:k, title:nodeTitle(nodeByKey(k)), ...c}))};
}
function dtRenderPlan(){
  const tabs=$("dFileTabs"), view=$("dFileView"); const errs=DT.notes.filter(n=>n[0]==="err");
  if(!DT.plan){ tabs.innerHTML=""; view.textContent="The MCMCtree input files appear here once alignments and a tree are added."; $("dRun").disabled=true; $("dZip").disabled=true; $("dRunHint").textContent=""; return; }
  const names=Object.keys(DT.plan.files).filter(n=>!n.endsWith(".dat"));
  if(!names.includes(DT.fileSel)) DT.fileSel="dating.tree";
  tabs.innerHTML=names.map(n=>`<button type="button" data-f="${esc(n)}" aria-pressed="${n===DT.fileSel}">${esc(n.replace(/^ctl\//,""))}</button>`).join("");
  const t=DT.plan.files[DT.fileSel]; view.textContent = t.length>20000 ? t.slice(0,20000)+"\n… (truncated in this preview)" : t;
  $("dRun").disabled = !!errs.length; $("dZip").disabled=false;
  $("dRunHint").textContent = errs.length ? "Fix the errors above first." : `${DT.plan.runs.length} mcmctree runs: the Hessian step first, then two MCMC chains${$("dPrior").checked?" and a prior-only run":""}. Each chain: ${(+$("dBurnin").value||0)+(+$("dSampfreq").value||0)*(+$("dNsample").value||0)} iterations.`;
}

/* ---------- UI: input slots ---------- */
function dtRenderSlots(){
  $("dAlnList").innerHTML = DT.alns.length ? DT.alns.map((a,i)=>`<div class="st ok" style="display:flex;gap:6px;align-items:center"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(a.name)}</span><button type="button" data-dal="${i}" aria-label="Remove">×</button></div>`).join("") : `<div class="st">Empty</div>`;
  $("dPartSt").innerHTML = DT.part ? `<div class="st ok" style="display:flex;gap:6px;align-items:center"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(DT.part.src)} · ${DT.part.sets.length} sets</span><button type="button" id="dPartDel" aria-label="Remove">×</button></div>` : `<div class="st">None (optional)</div>`;
  $("dTreeSt").innerHTML = DT.T ? `<div class="st ok" style="display:flex;min-width:0" title="${esc(DT.treeSrc||"tree")}"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(DT.treeSrc||"tree")} · ${dtTips(DT.T).length} tips${DT.rerooted?" · re-rooted":""}</span></div>` : `<div class="st">Empty</div>`;
}
function dtAddText(text, name){
  const t=String(text||"").trim(); if(!t) return;
  const nexus=/^\s*#nexus/i.test(t), matrix=/\bmatrix\b/i.test(t), trees=/begin\s+trees/i.test(t);
  if((nexus && !matrix && !trees && /charset/i.test(t)) || (!nexus && !/^\s*>/m.test(t) && !/^\s*\d+\s+\d+/.test(t) && !/^\s*\(/.test(t) && !/^\s*CLUSTAL/i.test(t) && !/^\s*#mega/i.test(t))){
    const sets=parsePartitions(t); if(sets){ DT.part={src:name, sets}; if($("dScheme").value!=="given" && !$("dScheme").value.startsWith("c")) $("dScheme").value="given"; dtBuild(); toast(`Partition file read: ${sets.length} partitions.`); return; } }
  if(nexus && matrix && /charset/i.test(t)){ const sets=parsePartitions(t); if(sets) DT.part={src:`${name} (charsets)`, sets}; }
  const kind=classifyInput(t);
  if(kind==="tree" || /^\s*\(/.test(t.replace(/^\s*\d+\s+\d+\s*\n/,""))) { try{ const {T,imported}=dtParseTree(t); DT.T=T; DT.treeText=t; DT.treeSrc=name; DT.rerooted=false; DT.cal=new Map(imported); DT.sel=null; }catch(e){ toast("Could not read the tree: "+e.message); } }
  else DT.alns.push({name, text:t});
  dtBuild();
}

/* ---------- UI: tree with clickable nodes ---------- */
function dtRenderTree(){
  const el=$("dTree"); const T=DT.T;
  if(!T){ el.innerHTML=`<div class="empty">The tree appears here once added. Click a node to calibrate it.</div>`; return; }
  const tips=tipsOf(T); walk(T,(n,p)=>{ n.dx = p ? p.dx+1 : 0; }); const md=Math.max(...tips.map(t=>t.dx)); tips.forEach(t=>t.dx=md);
  let k=0; const setY=n=>{ if(!n.children.length){ n.yy=k++; return; } n.children.forEach(setY); n.yy=(n.children[0].yy+n.children[n.children.length-1].yy)/2; }; setY(T);
  const labW=Math.min(240, Math.max(...tips.map(t=>pretty(t.name).length))*7.2+16);
  const W=Math.max(320, el.clientWidth||560), rowH=Math.max(18,Math.min(26,460/tips.length)), H=16+tips.length*rowH+10;
  const sx=d=>16+d/md*(W-16-labW-10), sy=y=>14+y*rowH+rowH/2;
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tree for calibrations">`;
  walk(T,(n,p)=>{
    if(n.children.length) s+=`<line class="br" x1="${sx(n.dx)}" x2="${sx(n.dx)}" y1="${sy(n.children[0].yy)}" y2="${sy(n.children[n.children.length-1].yy)}"/>`;
    if(p) s+=`<line class="br" x1="${sx(p.dx)}" x2="${sx(n.dx)}" y1="${sy(n.yy)}" y2="${sy(n.yy)}"/>`;
    if(!n.children.length) s+=`<text class="tip" x="${sx(n.dx)+6}" y="${sy(n.yy)+4}">${esc(pretty(n.name))}</text>`;
  });
  walk(T,n=>{ if(!n.children.length) return; const c=DT.cal.get(n.key), sel=DT.sel===n.key, x=sx(n.dx), y=sy(n.yy);
    s+=`<g class="dnode${c?" cal":""}${sel?" sel":""}" data-key="${esc(n.key)}"><circle cx="${x}" cy="${y}" r="${c?7:5.5}"/><title>${esc(nodeTitle(n))}${c?` · ${calShort(c)}`:""}</title></g>`;
    if(c){ const lab=calShort(c), right = n===T || x-6-lab.length*6.7 < 2;   // 11px monospace ≈ 6.7px per character
      s+= (right ? `<text class="calt" x="${x+9}" y="${y+(n===T?16:-8)}">` : `<text class="calt" x="${x-6}" y="${y-8}" text-anchor="end">`) + `${esc(lab)}</text>`; } });
  el.innerHTML=s+"</svg>";
}
function dtRenderNode(){
  const box=$("dNode"); const n=DT.sel?nodeByKey(DT.sel):null;
  if(!n){ box.innerHTML=`<p class="hint">Click a node (circle) to add a calibration. Ages are entered in Ma (million years ago); the time unit only affects how they are written for MCMCtree.</p>`; return; }
  const c=DT.cal.get(n.key)||{type:"",min:"",max:"",pL:0.025,pU:0.025};
  const kids=n.children; const A=tipsOf(kids[0]).map(t=>t.name), B=tipsOf(kids[kids.length-1]).map(t=>t.name);
  box.innerHTML=`<div class="panel-h" style="margin-bottom:6px"><h3 style="font-size:14px">${n.parent?`Node: ${esc(nodeTitle(n))}`:"Root of the tree"}</h3><span class="sub">${tipsOf(n).length} sequences</span></div>
    ${c.type==="raw"?`<div class="note info"><span class="dot"></span><span>Imported calibration <span class="mono">${esc(c.text)}</span> (time units of the tree file). Choose a type below to replace it.</span></div>`:""}
    <div class="fields" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))">
      <div class="field"><label for="dcType">Calibration</label><select id="dcType"><option value="">none</option><option value="B" ${c.type==="B"?"selected":""}>between (B, soft bounds)</option><option value="L" ${c.type==="L"?"selected":""}>minimum (L)</option><option value="U" ${c.type==="U"?"selected":""}>maximum (U)</option>${c.type==="raw"?`<option value="raw" selected>as imported</option>`:""}</select></div>
      <div class="field"><label for="dcMin">Minimum (Ma)</label><input type="number" id="dcMin" step="any" min="0" value="${c.min??""}"></div>
      <div class="field"><label for="dcMax">Maximum (Ma)</label><input type="number" id="dcMax" step="any" min="0" value="${c.max??""}"></div>
      <div class="field"><label for="dcTail">Tail probability</label><input type="number" id="dcTail" step="any" min="0.001" max="0.2" value="${c.pU??0.025}" title="Soft bounds: probability that the age is outside the bound (each side)"></div>
    </div>
    <div class="toolbar" style="margin-top:8px"><button type="button" class="primary" id="dcSave">Save calibration</button>${DT.cal.has(n.key)?`<button type="button" id="dcDel">Remove</button>`:""}<span class="sp"></span>${n.parent?`<button type="button" id="dcRoot" title="Put the root on the branch above this node">Root here</button>`:""}</div>
    <div class="tt">
      <div class="panel-h" style="margin:14px 0 6px"><h3 style="font-size:13.5px">No fossil date for this node?</h3><a class="btn" style="font-size:12px" href="https://timetree.org/" target="_blank" rel="noopener">Open timetree.org ↗</a></div>
      <p class="hint" style="margin:0">On TimeTree, look up the divergence time of one species from each side of this node${n.children.length?` — for example <b>${esc(pretty(A[0]))}</b> and <b>${esc(pretty(B[0]))}</b>`:""} — and enter its confidence interval (or a wider range) as the minimum and maximum above. TimeTree ages summarise earlier molecular studies, so they are secondary calibrations: prefer fossil-based bounds where available, keep secondary bounds wide, and cite Kumar et al. (2022) <i>Mol Biol Evol</i> 39:msac174 in the methods.</p>
    </div>`;
}
/* ---------- results ---------- */
function mcParseOut(out){
  // "Species tree for FigTree" numbering and "Posterior mean (95% Equal-tail CI) (95% HPD CI)" table
  const t=String(out||"").replace(/\r/g,""); const res={nodes:[], post:{}};
  const m=t.match(/Species tree for FigTree[^\n]*\n([^\n]*;)/);
  if(m){ try{ const T=parseNewick(m[1].replace(/([(,]\s*)\d+_/g,"$1")); // "1_human" → "human"; internal labels are node numbers
      walk(T,n=>{ if(n.children.length && n.support) res.nodes.push({num:+n.support, tips:tipsOf(n).map(x=>x.name)}); });
      // tip names: strip the "k_" prefixes mcmctree adds
    }catch(_){ } }
  const i=t.indexOf("Posterior mean (95% Equal-tail CI) (95% HPD CI)");
  if(i>=0) t.slice(i).split("\n").slice(1).forEach(l=>{ const x=l.match(/^\s*(\S+)\s+(-?[\d.]+)\s+\(\s*(-?[\d.]+),\s*(-?[\d.]+)\)\s+\(\s*(-?[\d.]+),\s*(-?[\d.]+)\)/); if(x) res.post[x[1]]={mean:+x[2], eqLo:+x[3], eqHi:+x[4], lo:+x[5], hi:+x[6]}; });
  return res;
}
function essOf(xs){
  const n=xs.length; if(n<20) return null; const m=xs.reduce((a,b)=>a+b,0)/n; let v=0; for(const x of xs) v+=(x-m)*(x-m); v/=n; if(!(v>0)) return n;
  let s=0; const maxLag=Math.min(2000, Math.floor(n/3));
  for(let k=1;k<maxLag;k+=2){ let r1=0,r2=0; for(let i=0;i+k<n;i++) r1+=(xs[i]-m)*(xs[i+k]-m); for(let i=0;i+k+1<n;i++) r2+=(xs[i]-m)*(xs[i+k+1]-m); const g=(r1+r2)/(n*v); if(g<=0) break; s+=g; }
  return n/(1+2*s);
}
function mcmcColumns(text, names){
  const L=String(text||"").replace(/\r/g,"").trim().split("\n"); if(L.length<3) return {};
  const head=L[0].trim().split(/\s+/); const idx=names.map(nm=>head.indexOf(nm)); const cols=names.map(()=>[]);
  for(let r=1;r<L.length;r++){ const f=L[r].trim().split(/\s+/); idx.forEach((j,c)=>{ if(j>=0){ const v=+f[j]; if(!isNaN(v)) cols[c].push(v); } }); }
  const o={}; names.forEach((nm,c)=>{ if(idx[c]>=0) o[nm]=cols[c]; }); return o;
}
function datingSummary(job){
  if(job.kind!=="dating") return null;
  const R=k=>job.runs.find(r=>r.key===k); const U=job.dating?.unit||100;
  const parse=r=> r && r.status==="done" && r.outputs?.out ? mcParseOut(r.outputs.out) : null;
  const r1=parse(R("mc_run1")), r2=parse(R("mc_run2")), pr=parse(R("mc_prior"));
  const ref=r1||r2||pr; if(!ref) return {U, ready:false};
  const nodes=ref.nodes.map(nd=>{ const key=[...nd.tips].sort().join("|"); const id=`t_n${nd.num}`;
    const cal=(job.dating?.cal||[]).find(c=>c.key===key);
    return {...nd, key, id, cal, p1:r1?.post[id], p2:r2?.post[id], pr:pr?.post[id]}; }).sort((a,b)=>a.num-b.num);
  let maxDiff=null; if(r1&&r2) maxDiff=Math.max(...nodes.map(n=>n.p1&&n.p2 ? Math.abs(n.p1.mean-n.p2.mean)/Math.max(1e-9,(n.p1.mean+n.p2.mean)/2) : 0));
  return {U, ready:true, nodes, r1, r2, pr, maxDiff, rootAge: nodes[0]?.p1||nodes[0]?.p2};
}
const DTR = { job:null };
function dtRenderResults(){
  const sel=$("dPick"); const jobs=[...JOBS.values()].filter(j=>j.kind==="dating").sort((a,b)=>b.created-a.created);
  const cur=sel.value; sel.innerHTML = `<option value="">${jobs.length?"Choose…":"No MCMCtree runs yet"}</option>`+jobs.map(j=>`<option value="${j.id}">${esc(j.name)} · ${fmtDate(j.created)}</option>`).join("");
  if(jobs.some(j=>j.id===cur)) sel.value=cur; else if(jobs.length) sel.value=jobs[0].id;
  const job=JOBS.get(sel.value); DTR.job=job||null; const box=$("dResults");
  if(!job){ box.innerHTML=`<div class="empty">Results of MCMCtree runs appear here.</div>`; return; }
  const S=datingSummary(job); const U=S.U;
  if(!S.ready){ box.innerHTML=`<div class="empty">${job.runs.some(r=>r.status==="running"||r.status==="queued")?"Runs are still in progress — see the Run tab.":"No finished MCMC run yet."}</div>`; return; }
  // ESS of node ages from run 1
  const ids=S.nodes.map(n=>n.id); const r1=job.runs.find(r=>r.key==="mc_run1"); const cols=r1?.outputs?.["mcmc.txt"]?mcmcColumns(r1.outputs["mcmc.txt"], ids):{};
  S.nodes.forEach(n=>{ n.ess = cols[n.id] ? essOf(cols[n.id]) : null; });
  const minESS=Math.min(...S.nodes.map(n=>n.ess??Infinity));
  const conv = S.maxDiff==null ? null : S.maxDiff<0.05 && (minESS===Infinity || minESS>=200);
  const ma=x=>x==null?null:x*U;
  const rootN=S.nodes[0], rp=rootN?.p1||rootN?.p2;
  const cards=`<div class="cl-cards">
    <div class="cl-card"><div class="eyebrow">Root age</div><div class="v">${fmtMa(ma(rp?.mean))} Ma</div><div class="s">95% HPD ${fmtMa(ma(rp?.lo))}–${fmtMa(ma(rp?.hi))} Ma</div></div>
    <div class="cl-card ${conv===false?"warnb":""}"><div class="eyebrow">Convergence (run 1 vs run 2)</div><div class="v">${S.maxDiff==null?"–":(S.maxDiff*100).toFixed(1)+"%"}</div><div class="s">largest difference in node-age means${minESS<Infinity?` · min ESS ${Math.round(minESS)}`:""}${conv===true?" · looks converged":conv===false?" · run longer chains":""}</div></div>
    <div class="cl-card"><div class="eyebrow">Calibrations</div><div class="v">${(job.dating?.cal||[]).length}</div><div class="s">time unit ${U} Myr · ${S.pr?"prior run available":"no prior run"}</div></div></div>`;
  const tree=dtTimeTreeSVG(job, S);
  const rows=S.nodes.map(n=>{ const p=n.p1||n.p2; const d = n.p1&&n.p2 ? Math.abs(n.p1.mean-n.p2.mean)/((n.p1.mean+n.p2.mean)/2)*100 : null;
    return `<tr><td class="lab" style="text-align:left">${n.num===S.nodes[0].num?"Root":esc(`${pretty(n.tips[0])} – ${pretty(n.tips[n.tips.length-1])}`)}</td><td>${n.tips.length}</td><td class="lab">${n.cal?esc(calShort(n.cal)):""}</td>
      <td>${n.pr?`${fmtMa(ma(n.pr.mean))} <span class="muted">(${fmtMa(ma(n.pr.lo))}–${fmtMa(ma(n.pr.hi))})</span>`:"–"}</td>
      <td><b>${fmtMa(ma(p?.mean))}</b> <span class="muted">(${fmtMa(ma(p?.lo))}–${fmtMa(ma(p?.hi))})</span></td>
      <td>${n.p2&&n.p1?fmtMa(ma(n.p2.mean)):"–"}</td><td class="${d!=null&&d>=5?"warnc":""}">${d==null?"–":d.toFixed(1)+"%"}</td><td class="${n.ess!=null&&n.ess<200?"warnc":""}">${n.ess==null?"–":Math.round(n.ess)}</td></tr>`; }).join("");
  box.innerHTML=`${cards}
    <section class="panel" style="margin-top:14px"><div class="panel-h"><h2>Time tree</h2><div class="figure-tools"><button type="button" data-dt="svg">Save SVG</button><button type="button" data-dt="figtree">Save FigTree.tre</button></div></div>
      <div class="mc-tree" id="dTimeTree">${tree}</div>
      <p class="hint">Node ages are posterior means of run 1 with 95% HPD intervals (bars). Diamonds mark calibrated nodes. Ages in Ma.</p></section>
    <section class="panel" style="margin-top:14px"><div class="panel-h"><h2>Node ages</h2><div class="figure-tools"><button type="button" data-dt="tsv">Save TSV</button></div></div>
      <div class="scroll-x"><table><thead><tr><th style="text-align:left">Node</th><th>Tips</th><th style="text-align:left">Calibration</th><th>Prior (95% HPD)</th><th>Posterior, run 1 (95% HPD)</th><th>Run 2 mean</th><th>Δ run 1–2</th><th>ESS (run 1)</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="hint" style="margin-top:6px">Compare the prior (usedata = 0) with the calibrations you set: the effective prior can differ from the calibrations because of truncation between them. Chains are considered converged when both runs agree (Δ &lt; 5%) and ESS ≥ 200.</p></section>
    ${dtRatesHTML(job, S)}`;
}
function dtRatesHTML(job, S){
  const P=S.r1||S.r2; if(!P) return ""; const U=S.U; const parts=job.dating?.parts||[];
  const mus=Object.keys(P.post).filter(k=>/^mu\d+$/.test(k)).sort((a,b)=>+a.slice(2)-+b.slice(2)); if(!mus.length) return "";
  const yr=x=>x==null?"–":(x*1000/U).toPrecision(3);   // substitutions per site per 10^9 years
  const rows=mus.map((k,i)=>{ const m=P.post[k], s2=P.post[`sigma2_${i+1}`]; const pt=parts[i];
    return `<tr><td>${i+1}</td><td class="lab" style="text-align:left">${esc(pt?.name||"")}</td><td>${pt?pt.len.toLocaleString("en-US"):"–"}</td>
      <td><b>${m.mean.toPrecision(4)}</b> <span class="muted">(${m.lo.toPrecision(3)}–${m.hi.toPrecision(3)})</span></td><td>${yr(m.mean)} <span class="muted">(${yr(m.lo)}–${yr(m.hi)})</span></td>
      <td>${s2?`${s2.mean.toPrecision(3)} <span class="muted">(${s2.lo.toPrecision(2)}–${s2.hi.toPrecision(2)})</span>`:"–"}</td></tr>`; }).join("");
  return `<section class="panel" style="margin-top:14px"><div class="panel-h"><h2>Rates by partition</h2><span class="sub">run ${S.r1?1:2}</span></div>
    <div class="scroll-x"><table><thead><tr><th>#</th><th style="text-align:left">Partition</th><th>Sites</th><th>Mean rate μ, per site per ${U} Myr (95% HPD)</th><th>×10⁻⁹ per site per year</th><th>σ² (rate variation among branches)</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint" style="margin-top:6px">Each partition has its own overall rate μ (rgene_gamma prior) and, with clock = 2 or 3, its own σ². Very different rates (e.g. codon position 3 ≫ 1+2) are what partitioning is meant to capture; a σ² near its prior suggests the data say little about rate variation in that partition.</p></section>`;
}
function dtTimeTreeSVG(job, S){
  const U=S.U; const ref=S.r1||S.r2||S.pr; if(!ref||!ref.nodes.length) return `<div class="empty">No tree.</div>`;
  // rebuild the tree from the numbering line (tips + node numbers) and place nodes by age
  const run=job.runs.find(r=>r.key==="mc_run1"&&r.status==="done")||job.runs.find(r=>r.key==="mc_run2"&&r.status==="done")||job.runs.find(r=>r.key==="mc_prior"&&r.status==="done");
  const m=String(run.outputs.out).match(/Species tree for FigTree[^\n]*\n([^\n]*;)/); if(!m) return "";
  const T=parseNewick(m[1].replace(/([(,]\s*)\d+_/g,"$1")); const P=S.r1?"p1":S.r2?"p2":"pr";
  const age=new Map(S.nodes.map(n=>[String(n.num), n[P]]));
  const tips=tipsOf(T); let k=0; const setY=n=>{ if(!n.children.length){ n.yy=k++; return; } n.children.forEach(setY); n.yy=(n.children[0].yy+n.children[n.children.length-1].yy)/2; }; setY(T);
  walk(T,n=>{ const a=n.children.length ? age.get(String(n.support)) : null; n.age = n.children.length ? (a?a.mean*U:0) : 0; n.lo=a?a.lo*U:null; n.hi=a?a.hi*U:null; });
  const maxA=Math.max(...[T.hi||T.age, T.age].filter(x=>x!=null))*1.04 || 1;
  const labW=Math.min(220, Math.max(...tips.map(t=>pretty(t.name).length))*7.2+16), W=Math.max(520, Math.min(1100, ($("dResults").clientWidth||800)-40)), rowH=Math.max(18,Math.min(28,480/tips.length)), H=20+tips.length*rowH+40;
  const sx=a=>16+(maxA-a)/maxA*(W-16-labW-10), sy=y=>14+y*rowH+rowH/2;
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Time tree">`;
  const calKeys=new Set((job.dating?.cal||[]).map(c=>c.key));
  walk(T,(n,p)=>{
    if(n.children.length){ if(n.lo!=null) s+=`<rect class="hpd" x="${sx(n.hi)}" y="${sy(n.yy)-4}" width="${Math.max(1,sx(n.lo)-sx(n.hi))}" height="8" rx="2"/>`;
      s+=`<line class="br" x1="${sx(n.age)}" x2="${sx(n.age)}" y1="${sy(n.children[0].yy)}" y2="${sy(n.children[n.children.length-1].yy)}"/>`; }
    if(p) s+=`<line class="br" x1="${sx(p.age)}" x2="${sx(n.age)}" y1="${sy(n.yy)}" y2="${sy(n.yy)}"/>`;
    if(!n.children.length) s+=`<text class="tip" x="${sx(0)+6}" y="${sy(n.yy)+4}">${esc(pretty(n.name))}</text>`;
  });
  walk(T,n=>{ if(!n.children.length) return; const key=tipsOf(n).map(t=>t.name).sort().join("|"); const x=sx(n.age), y=sy(n.yy);
    if(calKeys.has(key)) s+=`<path class="calm" d="M${x} ${y-6} L${x+6} ${y} L${x} ${y+6} L${x-6} ${y} Z"/>`;
    s+=`<text class="agel" x="${x-4}" y="${y-7}" text-anchor="end">${fmtMa(n.age)}</text>`; });
  // axis in Ma
  const step=[1,2,5,10,20,25,50,100,200,250,500,1000].find(v=>maxA/v<=8)||Math.ceil(maxA/8); const y0=H-24;
  s+=`<g class="axis"><line x1="${sx(maxA)}" x2="${sx(0)}" y1="${y0}" y2="${y0}"/>`;
  for(let a=0;a<=maxA+1e-9;a+=step) s+=`<line x1="${sx(a)}" x2="${sx(a)}" y1="${y0}" y2="${y0+4}"/><text x="${sx(a)}" y="${y0+16}" text-anchor="middle">${+a.toFixed(3)}</text>`;
  s+=`<text x="${sx(0)+6}" y="${y0+4}">Ma</text></g>`;
  return s+"</svg>";
}
function dtTSV(){
  const job=DTR.job; if(!job) return ""; const S=datingSummary(job); if(!S?.ready) return ""; const U=S.U; const f=x=>x==null?"":+(x*U).toPrecision(6);
  const L=[["node","tips","calibration","prior_mean_Ma","prior_HPD_low","prior_HPD_high","run1_mean_Ma","run1_HPD_low","run1_HPD_high","run2_mean_Ma","run2_HPD_low","run2_HPD_high"].join("\t")];
  S.nodes.forEach(n=>L.push([n.id, n.tips.join(","), n.cal?calShort(n.cal):"", f(n.pr?.mean), f(n.pr?.lo), f(n.pr?.hi), f(n.p1?.mean), f(n.p1?.lo), f(n.p1?.hi), f(n.p2?.mean), f(n.p2?.lo), f(n.p2?.hi)].join("\t")));
  return L.join("\n")+"\n";
}

/* ---------- jobs ---------- */
function dtCreateJob(){
  const pl=DT.plan; if(!pl) return; const id=uid();
  const job={ id, kind:"dating", name:pl.gene, created:Date.now(), status:"queued", analyses:{dating:true},
    files:Object.fromEntries(Object.entries(pl.files).filter(([n])=>!n.startsWith("ctl/"))), prot:null, settings:{},
    dating:{unit:pl.unit, cal:pl.cal, parts:pl.parts}, runs:pl.runs.map(r=>({...r, status:"queued"})) };
  JOBS.set(id, job); DB.put(job); renderRun(); renderHomeJobs(); location.hash="#run"; startQueue();
}
async function dtLoadExample(){
  // PAML tutorial mcmctree-approxlnL-aa (github.com/abacus-gene/paml-tutorial): 12 mitochondrial proteins of 7 apes,
  // LG+F+Γ (model = 3), autocorrelated rates (clock = 3), BDparas 1 1 0.1 m, rgene 2 20, sigma2 1 10, and the tutorial's
  // calibrations in Ma (time unit 100 Myr): B(6, 8), B(12, 16) and root U(100).
  DT.alns=[{name:"Example · 12 mitochondrial proteins, 7 apes (PAML tutorial)", text:DATING_EXAMPLE.seq, names:["mt proteins"]}];
  const {T}=dtParseTree(DATING_EXAMPLE.tree); DT.T=T; DT.treeSrc="Example · 7 apes"; DT.rerooted=false; DT.cal=new Map(); DT.sel=null;
  const find=tips=>{ let r=null; walk(T,n=>{ const t=tipsOf(n).map(x=>x.name); if(t.length===tips.length && tips.every(x=>t.includes(x))) r=n.key; }); return r; };
  DT.cal.set(find(["human","chimpanzee","bonobo"]), {type:"B", min:6, max:8, pL:0.025, pU:0.025});
  DT.cal.set(find(["human","chimpanzee","bonobo","gorilla","orangutan","sumatran"]), {type:"B", min:12, max:16, pL:0.025, pU:0.025});
  DT.cal.set(T.key, {type:"U", max:100, pU:0.025});
  $("dName").value="apes_aa"; $("dUnit").value="100"; $("dRootAge").value="100"; $("dSeqtype").value="2"; $("dAAModel").value="lg:3"; $("dGamma").checked=true; $("dScheme").value="given"; DT.part=null; $("dClock").value="3";
  $("dBD").value="1 1 0.1"; $("dBDflag").value="M"; $("dRgene").value="2 20 1"; $("dSigma2").value="1 10 1";
  $("dBurnin").value="1000"; $("dSampfreq").value="100"; $("dNsample").value="20000";
  dtBuild();
}
function initDating(){
  $("dUnit").innerHTML=DT_UNITS.map(([v,l])=>`<option value="${v}" ${v===100?"selected":""}>1 = ${l}</option>`).join("");
  const inputs=["dName","dUnit","dRootAge","dSeqtype","dScheme","dModel","dAAModel","dGamma","dClock","dBD","dBDflag","dRgene","dSigma2","dBurnin","dSampfreq","dNsample","dPrior"];
  inputs.forEach(id=>$(id).addEventListener("change",()=>{ if(id==="dSeqtype") dtModelFields(); dtBuild(); }));
  $("dNotes").addEventListener("click",e=>{ const b=e.target.closest("[data-note-act]"); if(!b) return; const act=b.dataset.noteAct;   // one-click fixes offered in the notes
    if(act==="aa"||act==="nt"){ $("dSeqtype").value = act==="aa"?"2":"0"; $("dSeqtype").dispatchEvent(new Event("change")); toast(act==="aa"?"Data type: amino acids (codeml; choose the amino-acid model).":"Data type: nucleotides (baseml)."); } });
  $("dAlnFile").addEventListener("change",async e=>{ for(const f of e.target.files) dtAddText(await f.text(), f.name); e.target.value=""; });
  $("dTreeFile").addEventListener("change",async e=>{ const f=e.target.files[0]; e.target.value=""; if(f){ const t=await f.text(); try{ const {T,imported}=dtParseTree(t); DT.T=T; DT.treeSrc=f.name; DT.rerooted=false; DT.cal=new Map(imported); DT.sel=null; dtBuild(); }catch(err){ toast("Could not read the tree: "+err.message); } } });
  $("dPasteGo").addEventListener("click",()=>{ const t=$("dPaste").value; if(t.trim()){ dtAddText(t, "pasted text"); $("dPaste").value=""; } });
  $("dPartFile").addEventListener("change",async e=>{ const f=e.target.files[0]; e.target.value=""; if(!f) return; const sets=parsePartitions(await f.text());
    if(!sets){ toast("Could not read the partition file. Use RAxML/IQ-TREE lines such as “DNA, gene1 = 1-1200” or NEXUS “charset gene1 = 1-1200;”.", 5000); return; }
    DT.part={src:f.name, sets}; dtBuild(); toast(`Partition file read: ${sets.length} partitions.`); });
  $("dPartSt").addEventListener("click",e=>{ if(e.target.id==="dPartDel"){ DT.part=null; dtBuild(); } });
  $("dAlnList").addEventListener("click",e=>{ const b=e.target.closest("button[data-dal]"); if(!b) return; DT.alns.splice(+b.dataset.dal,1); dtBuild(); });
  const drop=$("dDrop");
  ["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,()=>drop.classList.remove("over")));
  drop.addEventListener("drop",async e=>{ e.preventDefault(); for(const f of e.dataTransfer.files) dtAddText(await f.text(), f.name); });
  $("dExample").addEventListener("click",dtLoadExample);
  $("dClear").addEventListener("click",()=>{ Object.assign(DT,{alns:[], part:null, T:null, treeSrc:null, cal:new Map(), sel:null, rerooted:false}); dtBuild(); });
  $("dFromPrep").addEventListener("click",()=>{
    if(!P.aln && !P.text.codon){ toast("The Prepare tab has no codon alignment yet."); return; }
    const al = P.aln ? P.aln.names.map((n,i)=>`>${n}\n${P.aln.seqs[i]}`).join("\n") : P.text.codon;
    DT.alns=[{name:`From Prepare · ${P.src.codon||"codon alignment"}`, text:al}];
    if(P.tree){ const T=JSON.parse(JSON.stringify(P.tree,(k,v)=>k==="parent"?undefined:v)); walk(T,n=>{ n.mark=null; n.len=null; }); setParents(T); DT.T=T; DT.treeSrc="From Prepare (marks removed)"; DT.cal=new Map(); DT.sel=null; }
    if(!$("dName").value.trim()) $("dName").value=$("pGene").value||"";
    DT.part=null; $("dScheme").value="c123"; dtBuild(); });
  $("dTree").addEventListener("click",e=>{ const g=e.target.closest("g.dnode"); if(!g) return; DT.sel=g.dataset.key; dtRenderTree(); dtRenderNode(); });
  $("dNode").addEventListener("click",e=>{ const id=e.target.id;
    if(id==="dcSave"){ const type=$("dcType").value, mn=parseFloat($("dcMin").value), mx=parseFloat($("dcMax").value), tail=parseFloat($("dcTail").value)||0.025;
      if(!type){ DT.cal.delete(DT.sel); }
      else if(type==="raw"){ /* keep */ }
      else if(type==="B" && !(mn>=0 && mx>mn)){ toast("For bounds, give a minimum and a larger maximum (Ma)."); return; }
      else if(type==="L" && !(mn>0)){ toast("Give a minimum age (Ma)."); return; }
      else if(type==="U" && !(mx>0)){ toast("Give a maximum age (Ma)."); return; }
      else DT.cal.set(DT.sel, {type, min:isNaN(mn)?null:mn, max:isNaN(mx)?null:mx, pL:tail, pU:tail});
      dtBuild(); toast("Calibration saved."); }
    if(id==="dcDel"){ DT.cal.delete(DT.sel); dtBuild(); }
    if(id==="dcRoot"){ const n=nodeByKey(DT.sel); if(n){ DT.T=dtReroot(DT.T,n); DT.rerooted=true; DT.sel=null; dtBuild(); } } });
  $("dFileTabs").addEventListener("click",e=>{ const b=e.target.closest("button[data-f]"); if(!b) return; DT.fileSel=b.dataset.f; dtRenderPlan(); });
  $("dRun").addEventListener("click",()=>{ if(DT.plan) dtCreateJob(); });
  $("dZip").addEventListener("click",()=>{ if(!DT.plan) return; const g=DT.plan.gene; const files=Object.entries(DT.plan.files).map(([n,d])=>({name:`${g}/${n}`, data:d}));
    files.push({name:`${g}/run_mcmctree.sh`, data:`#!/usr/bin/env bash\n# MCMCtree runs written by PAML AI Assistant. Needs mcmctree and baseml (or codeml) on the PATH.\nset -e\nmkdir -p bv run1 run2 prior\ncd bv && cp ../dating.txt ../dating.tree . && ${Object.keys(DT.plan.files).filter(n=>n.endsWith(".dat")).map(n=>`cp ../${n} . && `).join("")}mcmctree ../ctl/mc_bv.ctl && cd ..\nfor r in run1 run2; do (cd $r && cp ../dating.txt ../dating.tree . && cp ../bv/out.BV in.BV && mcmctree ../ctl/mc_$r.ctl) & done\n${DT.plan.files["ctl/mc_prior.ctl"]?"(cd prior && cp ../dating.txt ../dating.tree . && mcmctree ../ctl/mc_prior.ctl) &\n":""}wait\necho done\n`});
    saveFile(`${g}_mcmctree.zip`, makeZip(files), "application/zip"); });
  $("dPick").addEventListener("change",dtRenderResults);
  $("dResults").addEventListener("click",e=>{ const b=e.target.closest("button[data-dt]"); if(!b||!DTR.job) return; const a=b.dataset.dt;
    if(a==="tsv") saveFile(`${DTR.job.name}_node_ages.tsv`, dtTSV());
    if(a==="figtree"){ const r=DTR.job.runs.find(x=>x.key==="mc_run1"&&x.outputs?.["FigTree.tre"]); if(r) saveFile(`${DTR.job.name}_FigTree.tre`, r.outputs["FigTree.tre"]); }
    if(a==="svg"){ const svg=$("dTimeTree").querySelector("svg"); if(svg) saveFile(`${DTR.job.name}_timetree.svg`, dtSvgString(svg), "image/svg+xml"); } });
  dtBuild();
}

function dtSvgString(svg){
  const c=svg.cloneNode(true); c.setAttribute("xmlns","http://www.w3.org/2000/svg");
  const st=document.createElementNS("http://www.w3.org/2000/svg","style");
  st.textContent=`.br{stroke:#222;stroke-width:1.6;fill:none}.tip{font:13px Helvetica,Arial,sans-serif;fill:#111}.agel{font:10.5px Helvetica,Arial,sans-serif;fill:#555}.hpd{fill:#4a7bd0;opacity:.35}.calm{fill:#d0563c}.axis line{stroke:#444}.axis text{font:11px Helvetica,Arial,sans-serif;fill:#333}`;
  c.insertBefore(st,c.firstChild); return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(c);
}
function dtRunLine(job){
  const S=datingSummary(job); if(!S?.ready) return ""; const U=S.U; const r=S.nodes[0]; const p=r?.p1||r?.p2||r?.pr; if(!p) return "";
  return `<div class="result-line"><span class="eyebrow">MCMCtree</span><span>root age <span class="v">${fmtMa(p.mean*U)} Ma</span></span><span class="muted">95% HPD ${fmtMa(p.lo*U)}–${fmtMa(p.hi*U)}</span>${S.maxDiff!=null?`<span>run 1 vs 2 <span class="v ${S.maxDiff<0.05?"":"warnc"}">${(S.maxDiff*100).toFixed(1)}%</span></span>`:""}<span class="muted">${S.nodes.length} nodes</span></div>`;
}
window.dtRunLine=dtRunLine;
window.dtOpen=job=>{ location.hash="#timetree"; setTimeout(()=>{ $("dPick").value=job.id; dtRenderResults(); $("dResults").scrollIntoView({behavior:"smooth", block:"start"}); },30); };
window.dtRoute=()=>{ dtRenderTree(); };
window.dtResults=()=>dtRenderResults();
window.dtExample=()=>dtLoadExample();
window.dtRefresh=()=>{ if(!$("v-timetree").hidden) dtRenderResults(); };
initDating();
if(location.hash==="#dating") window.dtRoute();
if(location.hash==="#timetree") window.dtResults();
